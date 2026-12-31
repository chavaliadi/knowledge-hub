import { UploadCloud, File, Trash2, Loader2 } from 'lucide-react';
import type { FormAttachment, UploadBatchState } from './useAttachmentUpload';

interface AttachmentSectionProps {
  attachments: FormAttachment[];
  uploadBatch: UploadBatchState | null;
  isDragActive: boolean;
  onDrag: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAttachment: (id: string) => void;
}

export default function AttachmentSection({
  attachments,
  uploadBatch,
  isDragActive,
  onDrag,
  onDrop,
  onFileInputChange,
  onRemoveAttachment,
}: AttachmentSectionProps) {
  return (
    <div className="space-y-2">
      <label htmlFor="entry-attachments" className="block text-xs font-medium text-ink-secondary">
        Attachments
      </label>
      <div
        onDragEnter={onDrag}
        onDragOver={onDrag}
        onDragLeave={onDrag}
        onDrop={onDrop}
        className={`relative flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed bg-code p-6 transition-colors duration-150 ease-ui focus-within:border-accent-text ${
          isDragActive
            ? 'border-accent bg-accent-soft'
            : 'border-line-strong hover:border-accent/60'
        }`}
      >
        <input
          id="entry-attachments"
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
          onChange={onFileInputChange}
          aria-label="Upload attachments"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
        <UploadCloud
          size={20}
          strokeWidth={1.5}
          className={`mb-2 transition-colors duration-150 ease-ui ${
            isDragActive ? 'text-accent-text' : 'text-ink-muted'
          }`}
        />
        <p className="text-center text-xs font-medium text-ink">
          Drop files here or <span className="text-accent-text">browse</span>
        </p>
        <p className="mt-1 text-xs text-ink-muted">PDF, PNG, JPEG, WebP up to 10 MB</p>
      </div>

      {uploadBatch && (
        <div className="flex items-center gap-2 px-1 text-xs text-accent-text">
          <Loader2 size={14} strokeWidth={1.5} className="animate-spin" />
          <span className="tabular-nums">
            Uploading file {uploadBatch.current} of {uploadBatch.total}...
          </span>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="mt-2 max-h-40 space-y-2 overflow-y-auto">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-line bg-code px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <File size={16} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{att.name}</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                    {(att.size / 1024 / 1024).toFixed(2)} MB · {att.status}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {att.status === 'uploading' && (
                  <Loader2 size={14} strokeWidth={1.5} className="animate-spin text-accent-text" />
                )}
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label={`Remove ${att.name}`}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
