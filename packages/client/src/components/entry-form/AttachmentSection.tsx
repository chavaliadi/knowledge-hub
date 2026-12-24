import { UploadCloud, File, Trash, Loader2 } from 'lucide-react';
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
      <label className="text-xs font-bold text-brand-textMuted uppercase tracking-wider">Attachments</label>
      <div
        onDragEnter={onDrag}
        onDragOver={onDrag}
        onDragLeave={onDrag}
        onDrop={onDrop}
        className={`relative flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-xl transition-all cursor-pointer bg-brand-dark/20
          ${isDragActive
            ? 'border-brand-accent bg-brand-accent/5 scale-[1.01]'
            : 'border-brand-border/60 hover:border-brand-accent/40'
          }
        `}
      >
        <input
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
          onChange={onFileInputChange}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
        <UploadCloud size={28} className={`mb-2 transition-colors ${isDragActive ? 'text-brand-accentLight' : 'text-brand-textMuted'}`} />
        <p className="text-xs font-semibold text-brand-textMain text-center">
          Drag and drop files here, or <span className="text-brand-accentLight hover:underline">browse</span>
        </p>
        <p className="text-[10px] text-brand-textMuted/65 mt-1">PDF, PNG, JPEG, WebP (Max 10 MB)</p>
      </div>

      {uploadBatch && (
        <div className="flex items-center gap-2 text-xs text-brand-accentLight font-semibold px-1">
          <Loader2 size={12} className="animate-spin" />
          <span>Uploading file {uploadBatch.current} of {uploadBatch.total}...</span>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="space-y-2 max-h-40 overflow-y-auto mt-2 p-1">
          {attachments.map((att) => (
            <div key={att.id} className="flex items-center justify-between p-2.5 rounded-xl bg-brand-dark/40 border border-brand-border/40 text-xs font-medium">
              <div className="flex items-center gap-2.5 min-w-0">
                <File size={16} className="text-brand-textMuted shrink-0" />
                <div className="min-w-0">
                  <p className="text-brand-textMain truncate font-semibold">{att.name}</p>
                  <p className="text-[9px] text-brand-textMuted/70 font-semibold mt-0.5">
                    {(att.size / 1024 / 1024).toFixed(2)} MB · {att.status}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {att.status === 'uploading' && (
                  <Loader2 size={12} className="animate-spin text-brand-accentLight" />
                )}
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  className="p-1 rounded hover:bg-brand-border/40 text-brand-textMuted hover:text-red-400 transition-colors"
                >
                  <Trash size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
