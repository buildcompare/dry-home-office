/*
 * Email attachment limits and helpers that are safe in the browser and
 * on the server (no Supabase, no Node APIs).
 *
 * The old 4 MB cap was Vercel's ~4.5 MB request-body limit (files were
 * posted through the send route / server action). Files now go straight
 * to Storage, so the real limits are Resend (40 MB after Base64, about
 * 30 MB raw) and client inboxes (Gmail ~25 MB, Outlook ~20 MB, including
 * encoding).
 */

export const EMAIL_ATTACHMENTS_BUCKET = "email-attachments";

/** Most files James may add to one email (on top of the automatic PDF). */
export const EMAIL_ATTACHMENTS_MAX_FILES = 20;

/** Combined size after photo reduction, for the upload itself. */
export const EMAIL_ATTACHMENTS_MAX_BYTES = 30 * 1024 * 1024;

/**
 * Above this, the email is sent with download links instead of attaching
 * the files. 20 MB raw is already tight for Outlook once encoded.
 */
export const EMAIL_ATTACHMENTS_ATTACH_MAX_BYTES = 20 * 1024 * 1024;

/** How long a customer's download page / signed links stay valid. */
export const EMAIL_ATTACHMENTS_LINK_SECONDS = 30 * 24 * 60 * 60;

export const EMAIL_ATTACHMENTS_NOT_SET_UP =
  "Email attachment storage isn't set up yet. Run supabase/email_attachments.sql in the Supabase SQL editor, then try again.";

export const PHOTO_MAX_EDGE = 2000;
export const PHOTO_JPEG_QUALITY = 0.8;

export type EmailAttachmentRef = {
  path: string;
  name: string;
  type: string;
  size: number;
};

export function formatAttachmentSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function shouldSendAsLinks(totalBytes: number) {
  return totalBytes > EMAIL_ATTACHMENTS_ATTACH_MAX_BYTES;
}

export function isReduciblePhoto(file: { name: string; type?: string | null }) {
  const type = (file.type ?? "").toLowerCase();
  if (type === "image/jpeg" || type === "image/jpg" || type === "image/png" || type === "image/webp") return true;
  return /\.(jpe?g|png|webp)$/i.test(file.name) && (!type || type.startsWith("image/"));
}

/** Storage-safe file name: letters, digits, dot, dash, underscore. */
export function safeAttachmentName(fileName: string) {
  const raw = (fileName.split(/[\\/]/).pop() ?? "file").trim() || "file";
  const dot = raw.lastIndexOf(".");
  const ext = dot > 0 ? raw.slice(dot).slice(0, 12) : "";
  const base = (dot > 0 ? raw.slice(0, dot) : raw)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80)
    .replace(/^[-.]+|[-.]+$/g, "");
  const safeExt = ext.replace(/[^A-Za-z0-9.]/g, "").toLowerCase();
  return `${base || "file"}${safeExt}`;
}

export function isAttachmentsNotSetUpError(message: string | null | undefined) {
  const text = (message ?? "").toLowerCase();
  return (
    text.includes("bucket not found") ||
    text.includes("could not find the table") ||
    text.includes("email_attachment_shares") ||
    text.includes(EMAIL_ATTACHMENTS_BUCKET)
  );
}

export function validateAttachmentRefs(value: unknown): EmailAttachmentRef[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length > EMAIL_ATTACHMENTS_MAX_FILES) return null;
  const refs: EmailAttachmentRef[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const row = item as Record<string, unknown>;
    if (typeof row.path !== "string" || typeof row.name !== "string") return null;
    const path = row.path.trim();
    const name = row.name.trim().slice(0, 200);
    if (!path || path.includes("..") || path.startsWith("/") || path.length > 500) return null;
    const size = Number(row.size ?? 0);
    if (!Number.isFinite(size) || size < 0 || size > EMAIL_ATTACHMENTS_MAX_BYTES) return null;
    refs.push({
      path,
      name: name || "attachment",
      type: typeof row.type === "string" ? row.type.slice(0, 200) : "",
      size,
    });
  }
  const total = refs.reduce((sum, ref) => sum + ref.size, 0);
  if (total > EMAIL_ATTACHMENTS_MAX_BYTES) return null;
  return refs;
}

export function buildAttachmentLinksText(pageUrl: string, files: { name: string; size: number }[]) {
  const list = files.map((file) => `• ${file.name}${file.size ? ` (${formatAttachmentSize(file.size)})` : ""}`).join("\n");
  return [
    "The photos and files for this email were too large to attach, so you can download them securely using the link below (valid for 30 days):",
    "",
    pageUrl,
    "",
    list,
  ].join("\n");
}
