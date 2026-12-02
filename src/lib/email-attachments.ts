import { headers } from "next/headers";
/*
 * Server helpers: turn uploaded Storage files into either Resend/SMTP
 * attachments or a customer download page with 30-day signed links.
 */

import { createClient } from "@/lib/supabase/server";
import {
  EMAIL_ATTACHMENTS_ATTACH_MAX_BYTES,
  EMAIL_ATTACHMENTS_BUCKET,
  EMAIL_ATTACHMENTS_LINK_SECONDS,
  EMAIL_ATTACHMENTS_MAX_BYTES,
  EMAIL_ATTACHMENTS_NOT_SET_UP,
  buildAttachmentLinksText,
  isAttachmentsNotSetUpError,
  shouldSendAsLinks,
  validateAttachmentRefs,
  type EmailAttachmentRef,
} from "@/lib/email-attachments-shared";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type PackedEmailAttachments =
  | {
      ok: true;
      attachments: { filename: string; content: Buffer; contentType?: string }[];
      linksText: string | null;
      pageUrl: string | null;
    }
  | { ok: false; error: string };

function setupOr(message: string) {
  return isAttachmentsNotSetUpError(message) ? EMAIL_ATTACHMENTS_NOT_SET_UP : message;
}

export function parseAttachmentRefsField(formData: FormData): { ok: true; refs: EmailAttachmentRef[] } | { ok: false; error: string } {
  const raw = String(formData.get("attachment_refs") ?? "").trim();
  if (!raw) return { ok: true, refs: [] };
  try {
    const parsed = validateAttachmentRefs(JSON.parse(raw));
    if (!parsed) return { ok: false, error: "The attachments could not be read. Please try adding them again." };
    return { ok: true, refs: parsed };
  } catch {
    return { ok: false, error: "The attachments could not be read. Please try adding them again." };
  }
}

export function wantsAttachmentLinks(formData: FormData, totalBytes: number) {
  const flag = String(formData.get("send_as_links") ?? "").toLowerCase();
  return flag === "1" || flag === "true" || flag === "on" || shouldSendAsLinks(totalBytes);
}

async function requireOwnPaths(supabase: SupabaseServerClient, refs: EmailAttachmentRef[]) {
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return "Please sign in again, then send the email.";
  const prefix = `${userId}/`;
  if (refs.some((ref) => !ref.path.startsWith(prefix))) {
    return "An attachment could not be verified. Please add the files again.";
  }
  return null;
}

export async function packEmailAttachments(
  supabase: SupabaseServerClient,
  formData: FormData,
  origin: string
): Promise<PackedEmailAttachments> {
  const parsed = parseAttachmentRefsField(formData);
  if (!parsed.ok) return parsed;
  const refs = parsed.refs;
  if (refs.length === 0) return { ok: true, attachments: [], linksText: null, pageUrl: null };

  const owned = await requireOwnPaths(supabase, refs);
  if (owned) return { ok: false, error: owned };

  const total = refs.reduce((sum, ref) => sum + ref.size, 0);
  if (total > EMAIL_ATTACHMENTS_MAX_BYTES) {
    return { ok: false, error: "Those files are over 30 MB in total. Please remove some, or send them in two emails." };
  }

  if (wantsAttachmentLinks(formData, total)) {
    const share = await createAttachmentShare(supabase, refs, origin);
    if (!share.ok) return share;
    return { ok: true, attachments: [], linksText: share.linksText, pageUrl: share.pageUrl };
  }

  const attachments: { filename: string; content: Buffer; contentType?: string }[] = [];
  for (const ref of refs) {
    const { data, error } = await supabase.storage.from(EMAIL_ATTACHMENTS_BUCKET).download(ref.path);
    if (error || !data) return { ok: false, error: setupOr(error?.message || "An attachment could not be read from storage.") };
    attachments.push({
      filename: ref.name,
      content: Buffer.from(await data.arrayBuffer()),
      contentType: ref.type || undefined,
    });
  }
  return { ok: true, attachments, linksText: null, pageUrl: null };
}

export async function createAttachmentShare(
  supabase: SupabaseServerClient,
  refs: EmailAttachmentRef[],
  origin: string
): Promise<{ ok: true; pageUrl: string; linksText: string } | { ok: false; error: string }> {
  const files: (EmailAttachmentRef & { signed_url: string })[] = [];
  for (const ref of refs) {
    const { data, error } = await supabase.storage
      .from(EMAIL_ATTACHMENTS_BUCKET)
      .createSignedUrl(ref.path, EMAIL_ATTACHMENTS_LINK_SECONDS, { download: ref.name });
    if (error || !data?.signedUrl) return { ok: false, error: setupOr(error?.message || "A download link could not be created.") };
    files.push({ ...ref, signed_url: data.signedUrl });
  }

  const expiresAt = new Date(Date.now() + EMAIL_ATTACHMENTS_LINK_SECONDS * 1000).toISOString();
  const { data: userData } = await supabase.auth.getUser();
  const { data: share, error } = await supabase
    .from("email_attachment_shares")
    .insert({ expires_at: expiresAt, files, created_by: userData.user?.id ?? null })
    .select("public_token")
    .single();

  if (error || !share?.public_token) return { ok: false, error: setupOr(error?.message || "The download page could not be created.") };

  const pageUrl = `${origin.replace(/\/$/, "")}/a/${share.public_token}`;
  return { ok: true, pageUrl, linksText: buildAttachmentLinksText(pageUrl, refs) };
}

/** Soft inbox warning: attachments near Outlook's limit. */
export function attachmentSizeWarning(totalBytes: number) {
  if (totalBytes <= 15 * 1024 * 1024) return null;
  if (shouldSendAsLinks(totalBytes)) {
    return "These files are over 20 MB, so they will be sent as a download link instead of attachments. Most inboxes reject emails this large.";
  }
  return "These files are quite large. Some inboxes (especially Outlook) may reject emails over about 20 MB. You can send a download link instead.";
}

export const EMAIL_ATTACHMENT_LIMITS = {
  attachMax: EMAIL_ATTACHMENTS_ATTACH_MAX_BYTES,
  uploadMax: EMAIL_ATTACHMENTS_MAX_BYTES,
};


export function emailAttachmentsOrigin(request: Request) {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  try {
    return new URL(request.url).origin;
  } catch {
    return "";
  }
}

export function toBase64Attachments(
  files: { filename: string; content: Buffer; contentType?: string }[]
) {
  return files.map((file) => ({
    filename: file.filename,
    content: file.content.toString("base64"),
    ...(file.contentType ? { contentType: file.contentType } : {}),
  }));
}


export async function emailAttachmentsSiteOrigin() {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host");
  const proto = headerList.get("x-forwarded-proto") || "https";
  return host ? `${proto}://${host}` : "";
}
