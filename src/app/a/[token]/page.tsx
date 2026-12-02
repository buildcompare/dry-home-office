import { createClient } from "@/lib/supabase/server";
import { formatAttachmentSize } from "@/lib/email-attachments-shared";

export const dynamic = "force-dynamic";

type ShareFile = { name?: string; size?: number; type?: string; url?: string };

export default async function AttachmentSharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[0-9a-f-]{36}$/i.test(token);

  let files: ShareFile[] = [];
  let expiresAt: string | null = null;
  let missing = !valid;

  if (valid) {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_email_attachment_share", { p_token: token });
    if (error || !data) {
      missing = true;
    } else {
      const body = data as { expires_at?: string; files?: ShareFile[] };
      files = Array.isArray(body.files) ? body.files.filter((file) => typeof file?.url === "string" && file.url) : [];
      expiresAt = typeof body.expires_at === "string" ? body.expires_at : null;
      missing = files.length === 0;
    }
  }

  const expiresLabel = expiresAt
    ? new Date(expiresAt).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Europe/London",
      })
    : null;

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-10">
      <main className="mx-auto max-w-lg rounded-2xl bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Dry Home Damp Proofing Solutions</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Your files</h1>
        {missing ? (
          <p className="mt-4 text-sm leading-6 text-slate-600">
            This download link is missing or has expired. Please ask Dry Home to send the files again.
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              {files.length === 1 ? "Use the button below to download your file." : "Download the files below."}
              {expiresLabel ? ` This link works until ${expiresLabel}.` : " This link is valid for 30 days from when it was sent."}
            </p>
            <ul className="mt-6 space-y-3">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{file.name || "File"}</p>
                    {typeof file.size === "number" && file.size > 0 && (
                      <p className="mt-0.5 text-xs text-slate-500">{formatAttachmentSize(file.size)}</p>
                    )}
                  </div>
                  <a
                    href={file.url}
                    className="shrink-0 rounded-lg bg-[#be1e2d] px-3 py-2 text-sm font-semibold text-white hover:bg-[#a31926]"
                  >
                    Download
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </div>
  );
}
