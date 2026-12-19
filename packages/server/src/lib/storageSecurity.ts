export const STORAGE_BUCKET = 'Knowledge-Hub';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const ALLOWED_ATTACHMENT_EXTENSIONS = [
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
] as const;

export interface AttachmentValidationFailure {
  ok: false;
  path: string;
  message: string;
}

export type AttachmentValidationResult = { ok: true } | AttachmentValidationFailure;

function getFileExtension(fileName: string): string {
  const lower = fileName.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  return dotIdx === -1 ? '' : lower.slice(dotIdx);
}

/**
 * Verifies a Supabase Storage object path belongs strictly inside the authenticated user's prefix
 * (`${userId}/...`) with no absolute prefix, backslashes, or `..` traversal segments.
 */
export function isOwnedStoragePath(filePath: string, userId: string): boolean {
  if (!filePath || !userId) return false;
  if (filePath.startsWith('/') || filePath.includes('\\')) return false;

  const segments = filePath.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    return false;
  }

  return segments[0] === userId && segments.length >= 2;
}

/**
 * Checks whether a MIME type and/or filename extension is on the attachment allow-list.
 * If MIME type is provided, it must be in the allow-list; if empty, falls back to extension check.
 */
export function isAllowedAttachmentType(mimeType: string, fileName: string): boolean {
  const normalizedMime = (mimeType || '').trim().toLowerCase();
  const ext = getFileExtension(fileName || '');

  if (normalizedMime) {
    return (ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(normalizedMime);
  }
  return (ALLOWED_ATTACHMENT_EXTENSIONS as readonly string[]).includes(ext);
}

export function isWithinAttachmentSizeLimit(sizeBytes: number): boolean {
  return Number.isFinite(sizeBytes) && sizeBytes >= 0 && sizeBytes <= MAX_ATTACHMENT_BYTES;
}

export interface AttachmentMetadataInput {
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
}

/**
 * Validates attachment path ownership, declared size, and MIME type / extension.
 */
export function validateAttachmentsForUser(
  attachments: AttachmentMetadataInput[] | undefined,
  userId: string
): AttachmentValidationResult {
  if (!attachments || attachments.length === 0) {
    return { ok: true };
  }

  for (let i = 0; i < attachments.length; i++) {
    const att = attachments[i];
    if (!att) continue;
    const prefix = `attachments.${i}`;

    if (!isOwnedStoragePath(att.file_path, userId)) {
      return {
        ok: false,
        path: `${prefix}.file_path`,
        message: 'Attachment path must reside under your own user folder and cannot contain traversal segments.',
      };
    }

    if (!isWithinAttachmentSizeLimit(att.file_size)) {
      return {
        ok: false,
        path: `${prefix}.file_size`,
        message: 'Attachment exceeds the 10 MB maximum size limit.',
      };
    }

    if (!isAllowedAttachmentType(att.mime_type, att.file_name)) {
      return {
        ok: false,
        path: `${prefix}.mime_type`,
        message: 'Unsupported file type. Allowed types: PDF, PNG, JPEG, WebP.',
      };
    }
  }

  return { ok: true };
}
