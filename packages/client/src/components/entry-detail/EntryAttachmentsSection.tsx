import { Paperclip, FileText, Eye, Download, Loader2 } from 'lucide-react';
import { safeUrl } from '../../lib/safeUrl';
import type { Entry } from '../../lib/types';

interface EntryAttachmentsSectionProps {
  attachments: Entry['attachments'];
  signedUrls: Record<string, string>;
  activePdfUrl: string | null;
  onSelectPdf: (url: string) => void;
  onOpenLightbox: (url: string) => void;
}

export default function EntryAttachmentsSection({
  attachments,
  signedUrls,
  activePdfUrl,
  onSelectPdf,
  onOpenLightbox,
}: EntryAttachmentsSectionProps) {
  if (!attachments || attachments.length === 0) return null;

  const imageAttachments = attachments.filter((att) => att.mime_type.startsWith('image/'));
  const hasAnyPdf = attachments.some(
    (att) => att.mime_type === 'application/pdf' || att.file_name.endsWith('.pdf')
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Paperclip size={14} strokeWidth={1.5} className="text-ink-muted" />
        <span className="text-xs font-medium text-ink-muted">Attachments</span>
        <div className="h-px flex-1 bg-line" />
      </div>

      {imageAttachments.length > 0 && (
        <div className="space-y-2">
          <span className="text-xs font-medium text-ink-muted">Images</span>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {imageAttachments.map((att) => (
              <button
                key={att.id}
                type="button"
                onClick={() => signedUrls[att.id] && onOpenLightbox(signedUrls[att.id])}
                aria-label={`View ${att.file_name}`}
                className="group relative aspect-video overflow-hidden rounded-lg border border-line bg-code transition-colors duration-150 ease-ui hover:border-line-strong"
              >
                {signedUrls[att.id] ? (
                  <img
                    src={signedUrls[att.id]}
                    alt={att.file_name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-ink-muted" />
                  </div>
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity duration-150 ease-ui group-hover:opacity-100">
                  <Eye size={16} strokeWidth={1.5} className="text-ink" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {hasAnyPdf && (
        <div className="space-y-2">
          <span className="text-xs font-medium text-ink-muted">Document preview</span>
          {activePdfUrl ? (
            <div className="overflow-hidden rounded-lg border border-line bg-code">
              <iframe
                src={`${activePdfUrl}#toolbar=0`}
                className="h-[400px] w-full border-none bg-code"
                title="PDF document preview"
              />
            </div>
          ) : (
            <div className="flex h-40 items-center justify-center rounded-lg border border-line bg-code text-ink-muted">
              <Loader2 size={20} strokeWidth={1.5} className="animate-spin" />
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <span className="text-xs font-medium text-ink-muted">Files</span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {attachments.map((att) => {
            const isPdf = att.mime_type === 'application/pdf' || att.file_name.endsWith('.pdf');
            const validHref = signedUrls[att.id] ? safeUrl(signedUrls[att.id]) : null;
            return (
              <div
                key={att.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-code px-3 py-2 text-xs transition-colors duration-150 ease-ui hover:border-line-strong"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText size={14} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
                  <div className="min-w-0">
                    <span className="block truncate font-medium text-ink">{att.file_name}</span>
                    <span className="block font-mono text-xs tabular-nums text-ink-muted">
                      {(att.file_size / 1024 / 1024).toFixed(2)} MB
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {isPdf && signedUrls[att.id] && (
                    <button
                      type="button"
                      onClick={() => onSelectPdf(signedUrls[att.id])}
                      aria-label={`Preview ${att.file_name}`}
                      title="Preview PDF"
                      className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors duration-150 ease-ui ${
                        activePdfUrl === signedUrls[att.id]
                          ? 'border-accent/40 bg-accent-soft text-accent-text'
                          : 'border-transparent text-ink-muted hover:bg-raised hover:text-ink'
                      }`}
                    >
                      <Eye size={14} strokeWidth={1.5} />
                    </button>
                  )}
                  {signedUrls[att.id] ? (
                    validHref ? (
                      <a
                        href={validHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Download ${att.file_name}`}
                        title="Download file"
                        className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-accent-text"
                      >
                        <Download size={14} strokeWidth={1.5} />
                      </a>
                    ) : (
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted/50"
                        title="Unsafe download link blocked"
                      >
                        <Download size={14} strokeWidth={1.5} />
                      </span>
                    )
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center text-ink-muted">
                      <Loader2 size={14} strokeWidth={1.5} className="animate-spin" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
