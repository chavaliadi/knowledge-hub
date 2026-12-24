import { describe, expect, test } from 'bun:test';
import {
  MAX_UPLOAD_BYTES,
  isAllowedUploadFile,
  validateUploadFiles,
} from './uploadValidation';

describe('uploadValidation', () => {
  test('accepts allowed MIME types and extension fallback', () => {
    expect(isAllowedUploadFile({ name: 'a.pdf', size: 10, type: 'application/pdf' })).toBe(true);
    expect(isAllowedUploadFile({ name: 'a.png', size: 10, type: 'image/png' })).toBe(true);
    expect(isAllowedUploadFile({ name: 'a.jpg', size: 10, type: 'image/jpeg' })).toBe(true);
    expect(isAllowedUploadFile({ name: 'a.webp', size: 10, type: 'image/webp' })).toBe(true);
    expect(isAllowedUploadFile({ name: 'a.pdf', size: 10, type: '' })).toBe(true);
    expect(isAllowedUploadFile({ name: 'a.svg', size: 10, type: 'image/svg+xml' })).toBe(false);
    expect(isAllowedUploadFile({ name: 'a.exe', size: 10, type: '' })).toBe(false);
  });

  test('validateUploadFiles separates valid files and collects human-readable errors', () => {
    const result = validateUploadFiles([
      { name: 'ok.pdf', size: 1024, type: 'application/pdf' },
      { name: 'huge.png', size: MAX_UPLOAD_BYTES + 1, type: 'image/png' },
      { name: 'bad.svg', size: 100, type: 'image/svg+xml' },
    ]);
    expect(result.validFiles.map((f) => f.name)).toEqual(['ok.pdf']);
    expect(result.errors.length).toBe(2);
    expect(result.errors[0]).toContain('10 MB limit');
    expect(result.errors[1]).toContain('not an allowed file type');
  });
});
