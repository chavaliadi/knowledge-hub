export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

const ALLOWED_UPLOAD_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'] as const;

export interface UploadFileLike {
  name: string;
  size: number;
  type: string;
}

export function isAllowedUploadFile(file: UploadFileLike): boolean {
  const mime = (file.type || '').trim().toLowerCase();
  if (mime) {
    return (ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(mime);
  }
  const lower = file.name.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx === -1 ? '' : lower.slice(dotIdx);
  return (ALLOWED_UPLOAD_EXTENSIONS as readonly string[]).includes(ext);
}

export function validateUploadFiles<T extends UploadFileLike>(
  files: T[]
): { validFiles: T[]; errors: string[] } {
  const errors: string[] = [];
  const validFiles = files.filter((file) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      errors.push(`"${file.name}" exceeds the 10 MB limit.`);
      return false;
    }
    if (!isAllowedUploadFile(file)) {
      errors.push(`"${file.name}" is not an allowed file type (PDF, PNG, JPEG, WebP).`);
      return false;
    }
    return true;
  });
  return { validFiles, errors };
}
