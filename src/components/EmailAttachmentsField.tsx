"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import {
  EMAIL_ATTACHMENTS_MAX_BYTES,
  EMAIL_ATTACHMENTS_MAX_FILES,
  formatAttachmentSize,
  shouldSendAsLinks,
} from "@/lib/email-attachments-shared";
import { prepareAttachmentFiles, uploadEmailAttachments, type PreparedAttachment } from "@/lib/email-attachments-client";

export type EmailAttachmentsFieldProps = {
  items: PreparedAttachment[];
  onChange: (items: PreparedAttachment[]) => void;
  reducePhotos: boolean;
  onReducePhotosChange: (value: boolean) => void;
  sendAsLinks: boolean;
  onSendAsLinksChange: (value: boolean) => void;
  disabled?: boolean;
  /** Extra line shown under the heading (e.g. the automatic PDF). */
  notice?: React.ReactNode;
  error?: string | null;
  onError?: (message: string | null) => void;
};

export default function EmailAttachmentsField({
  items,
  onChange,
  reducePhotos,
  onReducePhotosChange,
  sendAsLinks,
  onSendAsLinksChange,
  disabled,
  notice,
  error,
  onError,
}: EmailAttachmentsFieldProps) {
  const [reducing, setReducing] = useState(false);
  const total = items.reduce((sum, item) => sum + item.file.size, 0);
  const originalTotal = items.reduce((sum, item) => sum + item.original.size, 0);
  const forcedLinks = shouldSendAsLinks(total);
  const warnLarge = total > 15 * 1024 * 1024;

  const status = useMemo(() => {
    if (items.length === 0) return "";
    const parts = [`${items.length} file${items.length === 1 ? "" : "s"}`, formatAttachmentSize(total), "combined"];
    if (originalTotal > total) parts.push(`(was ${formatAttachmentSize(originalTotal)} before reducing photos)`);
    return parts.join(", ");
  }, [items.length, originalTotal, total]);

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    if (items.length + files.length > EMAIL_ATTACHMENTS_MAX_FILES) {
      onError?.(`You can add up to ${EMAIL_ATTACHMENTS_MAX_FILES} extra files.`);
      return;
    }
    setReducing(true);
    try {
      const prepared = await prepareAttachmentFiles(files, reducePhotos);
      const combined = [...items, ...prepared];
      const nextTotal = combined.reduce((sum, item) => sum + item.file.size, 0);
      if (nextTotal > EMAIL_ATTACHMENTS_MAX_BYTES) {
        onError?.("Those files would be over 30 MB in total, even after reducing the photos. Please choose fewer or smaller files.");
        return;
      }
      onChange(combined);
      onError?.(null);
      if (shouldSendAsLinks(nextTotal)) onSendAsLinksChange(true);
    } finally {
      setReducing(false);
    }
  }

  async function toggleReduce(value: boolean) {
    onReducePhotosChange(value);
    if (items.length === 0) return;
    setReducing(true);
    try {
      const next = await Promise.all(
        items.map(async (item) => {
          const result = value ? await prepareAttachmentFiles([item.original], true) : null;
          if (!value) return { ...item, file: item.original, reduced: false, reduceFailed: false };
          return { ...item, ...result![0], id: item.id, original: item.original };
        })
      );
      const nextTotal = next.reduce((sum, item) => sum + item.file.size, 0);
      if (nextTotal > EMAIL_ATTACHMENTS_MAX_BYTES) {
        onError?.("Those files would be over 30 MB without reducing the photos. Leave “Reduce photo size” on, or remove some files.");
        onReducePhotosChange(true);
        return;
      }
      onChange(next);
      if (shouldSendAsLinks(nextTotal)) onSendAsLinksChange(true);
    } finally {
      setReducing(false);
    }
  }

  return (
    <div>
      {notice}
      {items.length > 0 && (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-700">{item.file.name}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {formatAttachmentSize(item.file.size)}
                  {item.reduced && item.original.size > item.file.size && (
                    <span className="text-slate-400"> (was {formatAttachmentSize(item.original.size)})</span>
                  )}
                  {item.reduceFailed && <span className="text-amber-700"> · this photo couldn’t be reduced and will be sent at its original size</span>}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChange(items.filter((entry) => entry.id !== item.id))}
                disabled={disabled || reducing}
                className="text-xs font-semibold text-red-600 hover:text-red-800"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4">
        <label className="inline-flex cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          + Add photos or files
          <input type="file" multiple onChange={handleFiles} disabled={disabled || reducing} className="hidden" />
        </label>
        <p className="mt-2 text-xs text-slate-500">
          Up to {EMAIL_ATTACHMENTS_MAX_FILES} files, 30 MB combined. Photos are reduced in your browser first (about 2000px, good quality) so a large set of phone photos usually becomes a few megabytes.
        </p>
        {status && <p className="mt-1 text-xs font-medium text-slate-600">{status}{reducing ? " · reducing photos…" : ""}</p>}
      </div>

      <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 accent-[#252525]"
          checked={reducePhotos}
          disabled={disabled || reducing}
          onChange={(event) => void toggleReduce(event.target.checked)}
        />
        <span>Reduce photo size (recommended). Turns large phone photos into smaller JPEGs before they are sent.</span>
      </label>

      <label className="mt-2 flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 accent-[#252525]"
          checked={sendAsLinks || forcedLinks}
          disabled={disabled || reducing || forcedLinks}
          onChange={(event) => onSendAsLinksChange(event.target.checked)}
        />
        <span>
          Send as download links instead of attachments.
          {forcedLinks
            ? " These files are over 20 MB, so a 30-day download link will be used — most inboxes would reject an email this large."
            : " The customer gets a 30-day link to download the files."}
        </span>
      </label>

      {warnLarge && !forcedLinks && (
        <p className="mt-2 text-xs text-amber-800">
          These files are quite large. Some inboxes (especially Outlook) may reject emails over about 20 MB. You can tick “Send as download links” if you want to be safe.
        </p>
      )}

      {error && <p className="mt-2 text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}


export function useEmailAttachmentState() {
  const [items, setItems] = useState<PreparedAttachment[]>([]);
  const [reducePhotos, setReducePhotos] = useState(true);
  const [sendAsLinks, setSendAsLinks] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setItems([]);
    setSendAsLinks(false);
    setError(null);
  }

  async function prepare() {
    const total = items.reduce((sum, item) => sum + item.file.size, 0);
    const uploaded = await uploadEmailAttachments(items);
    if (!uploaded.ok) {
      setError(uploaded.error);
      return uploaded;
    }
    return { ok: true as const, refs: uploaded.refs, sendAsLinks: sendAsLinks || shouldSendAsLinks(total) };
  }

  const fieldProps = {
    items,
    onChange: setItems,
    reducePhotos,
    onReducePhotosChange: setReducePhotos,
    sendAsLinks,
    onSendAsLinksChange: setSendAsLinks,
    error,
    onError: setError,
  };

  return { items, reset, prepare, fieldProps, error, setError };
}
