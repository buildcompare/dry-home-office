import assert from "node:assert/strict";
import {
  formatAttachmentSize,
  safeAttachmentName,
  shouldSendAsLinks,
  validateAttachmentRefs,
  isReduciblePhoto,
  EMAIL_ATTACHMENTS_ATTACH_MAX_BYTES,
} from "./email-attachments-shared";

assert.equal(formatAttachmentSize(900), "900 B");
assert.equal(formatAttachmentSize(12 * 1024), "12 KB");
assert.equal(formatAttachmentSize(2.5 * 1024 * 1024), "2.5 MB");
assert.equal(shouldSendAsLinks(EMAIL_ATTACHMENTS_ATTACH_MAX_BYTES), false);
assert.equal(shouldSendAsLinks(EMAIL_ATTACHMENTS_ATTACH_MAX_BYTES + 1), true);
assert.equal(safeAttachmentName("Kitchen wall (1).JPG"), "Kitchen-wall-1.jpg");
assert.equal(isReduciblePhoto({ name: "photo.JPEG", type: "image/jpeg" }), true);
assert.equal(isReduciblePhoto({ name: "notes.pdf", type: "application/pdf" }), false);
assert.equal(validateAttachmentRefs(null), null);
assert.deepEqual(
  validateAttachmentRefs([{ path: "user/a/photo.jpg", name: "photo.jpg", type: "image/jpeg", size: 1200 }]),
  [{ path: "user/a/photo.jpg", name: "photo.jpg", type: "image/jpeg", size: 1200 }]
);
assert.equal(validateAttachmentRefs([{ path: "../secret", name: "x", type: "", size: 1 }]), null);
console.log("email-attachments-shared tests passed");
