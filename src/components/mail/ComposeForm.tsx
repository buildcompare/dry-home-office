"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type FormEvent } from "react";
import { sendMailMessage, type SendState } from "@/lib/mail/actions";
import EmailAttachmentsField, { useEmailAttachmentState } from "@/components/EmailAttachmentsField";

export type ComposeDefaults = {
  mode: "new" | "reply" | "replyall" | "forward";
  to: string;
  cc: string;
  subject: string;
  body: string;
  sourceFolder?: string;
  sourceUid?: number;
  inReplyTo?: string;
  references?: string;
  originalAttachments?: number;
};

const field =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#252525] focus:ring-2 focus:ring-[#f29e23]/40";

export default function ComposeForm({ defaults, cancelHref }: { defaults: ComposeDefaults; cancelHref: string }) {
  const [state, action] = useActionState<SendState, FormData>(sendMailMessage, { error: null });
  const [pending, startTransition] = useTransition();
  const [showCc, setShowCc] = useState(Boolean(defaults.cc));
  const [uploading, setUploading] = useState(false);
  const extras = useEmailAttachmentState();
  const title = { new: "New email", reply: "Reply", replyall: "Reply all", forward: "Forward" }[defaults.mode];

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUploading(true);
    try {
      const packed = await extras.prepare();
      if (!packed.ok) return;
      const formData = new FormData(event.currentTarget);
      formData.set("attachment_refs", JSON.stringify(packed.refs));
      formData.set("send_as_links", packed.sendAsLinks ? "1" : "");
      startTransition(() => action(formData));
    } finally {
      setUploading(false);
    }
  }

  const busy = pending || uploading;

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <h2 className="text-lg font-semibold text-[#252525]">{title}</h2>
      {state.error && (
        <p className="rounded-xl border-l-4 border-[#be1e2d] bg-white p-3 text-sm font-medium text-[#be1e2d] shadow-sm" role="alert">
          {state.error}
        </p>
      )}
      <input type="hidden" name="mode" value={defaults.mode} />
      {defaults.sourceFolder && <input type="hidden" name="source_folder" value={defaults.sourceFolder} />}
      {defaults.sourceUid && <input type="hidden" name="source_uid" value={defaults.sourceUid} />}
      {defaults.inReplyTo && <input type="hidden" name="in_reply_to" value={defaults.inReplyTo} />}
      {defaults.references && <input type="hidden" name="references" value={defaults.references} />}

      <label className="block text-sm font-medium text-slate-700">
        To
        <input name="to" required defaultValue={defaults.to} className={field} spellCheck={false} autoComplete="off" autoCapitalize="off" inputMode="email" placeholder="name@example.com, another@example.com" />
      </label>
      {showCc ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Cc
            <input name="cc" defaultValue={defaults.cc} className={field} spellCheck={false} autoComplete="off" autoCapitalize="off" inputMode="email" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Bcc
            <input name="bcc" className={field} spellCheck={false} autoComplete="off" autoCapitalize="off" inputMode="email" />
          </label>
        </div>
      ) : (
        <button type="button" onClick={() => setShowCc(true)} className="text-sm font-semibold text-[#be1e2d] hover:underline">
          Add Cc / Bcc
        </button>
      )}
      <label className="block text-sm font-medium text-slate-700">
        Subject
        <input name="subject" defaultValue={defaults.subject} className={field} spellCheck lang="en-GB" />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Message
        <textarea name="body" rows={12} defaultValue={defaults.body} className={`${field} font-[inherit]`} spellCheck lang="en-GB" />
      </label>

      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        <p className="font-medium text-slate-700">Attachments</p>
        <EmailAttachmentsField {...extras.fieldProps} disabled={busy} />
        {defaults.mode === "forward" && (defaults.originalAttachments ?? 0) > 0 && (
          <label className="mt-2 flex items-center gap-2 text-slate-700">
            <input type="checkbox" name="include_attachments" defaultChecked className="h-4 w-4 accent-[#be1e2d]" />
            Include the original {defaults.originalAttachments} attachment{defaults.originalAttachments === 1 ? "" : "s"}
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          disabled={busy}
          className="rounded-xl bg-[#be1e2d] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#a31926] disabled:opacity-60"
        >
          {uploading ? "Preparing files…" : pending ? "Sending…" : "Send"}
        </button>
        <Link href={cancelHref} className="rounded-lg px-4 py-3 text-sm font-semibold text-[#252525] hover:bg-slate-100">
          Cancel
        </Link>
      </div>
    </form>
  );
}
