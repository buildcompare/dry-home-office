"use client";

import { createClient } from "@/lib/supabase/client";
import {
  EMAIL_ATTACHMENTS_BUCKET,
  EMAIL_ATTACHMENTS_MAX_BYTES,
  EMAIL_ATTACHMENTS_MAX_FILES,
  EMAIL_ATTACHMENTS_NOT_SET_UP,
  PHOTO_JPEG_QUALITY,
  PHOTO_MAX_EDGE,
  isAttachmentsNotSetUpError,
  isReduciblePhoto,
  safeAttachmentName,
  type EmailAttachmentRef,
} from "@/lib/email-attachments-shared";

export type PreparedAttachment = {
  id: string;
  original: File;
  file: File;
  reduced: boolean;
  reduceFailed: boolean;
};

export async function reducePhotoFile(file: File): Promise<{ file: File; reduced: boolean; reduceFailed: boolean }> {
  if (!isReduciblePhoto(file)) return { file, reduced: false, reduceFailed: false };

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return { file, reduced: false, reduceFailed: true };
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", PHOTO_JPEG_QUALITY));
    if (!blob) return { file, reduced: false, reduceFailed: true };
    if (blob.size >= file.size && scale === 1) return { file, reduced: false, reduceFailed: false };

    const name = file.name.replace(/\.(png|webp|jpe?g)$/i, "") + ".jpg";
    const next = new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
    if (next.size >= file.size) return { file, reduced: false, reduceFailed: false };
    return { file: next, reduced: true, reduceFailed: false };
  } catch {
    return { file, reduced: false, reduceFailed: true };
  }
}

export async function prepareAttachmentFiles(files: File[], reducePhotos: boolean): Promise<PreparedAttachment[]> {
  const prepared: PreparedAttachment[] = [];
  for (const original of files) {
    const result = reducePhotos ? await reducePhotoFile(original) : { file: original, reduced: false, reduceFailed: false };
    prepared.push({
      id: `${original.name}-${original.size}-${original.lastModified}-${Math.random().toString(36).slice(2)}`,
      original,
      file: result.file,
      reduced: result.reduced,
      reduceFailed: result.reduceFailed,
    });
  }
  return prepared;
}

function setupError(message: string) {
  return isAttachmentsNotSetUpError(message) ? EMAIL_ATTACHMENTS_NOT_SET_UP : message;
}

/**
 * Uploads the prepared files to the private email-attachments bucket
 * under the signed-in user's folder. Returns storage refs for the server.
 */
export async function uploadEmailAttachments(items: PreparedAttachment[]): Promise<
  { ok: true; refs: EmailAttachmentRef[] } | { ok: false; error: string }
> {
  if (items.length === 0) return { ok: true, refs: [] };
  if (items.length > EMAIL_ATTACHMENTS_MAX_FILES) {
    return { ok: false, error: `You can add up to ${EMAIL_ATTACHMENTS_MAX_FILES} extra files.` };
  }
  const total = items.reduce((sum, item) => sum + item.file.size, 0);
  if (total > EMAIL_ATTACHMENTS_MAX_BYTES) {
    return { ok: false, error: "Those files are over 30 MB in total, even after reducing the photos. Please remove some, or send them in two emails." };
  }

  const supabase = createClient();
  const { data: sessionData, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !sessionData.user) return { ok: false, error: "Please sign in again, then attach the files." };

  const refs: EmailAttachmentRef[] = [];
  const prefix = `${sessionData.user.id}/${Date.now()}`;

  for (const item of items) {
    const path = `${prefix}/${crypto.randomUUID()}-${safeAttachmentName(item.file.name)}`;
    const { error } = await supabase.storage.from(EMAIL_ATTACHMENTS_BUCKET).upload(path, item.file, {
      contentType: item.file.type || "application/octet-stream",
      upsert: false,
    });
    if (error) return { ok: false, error: setupError(error.message) };
    refs.push({
      path,
      name: item.file.name,
      type: item.file.type || "application/octet-stream",
      size: item.file.size,
    });
  }

  return { ok: true, refs };
}
