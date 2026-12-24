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
        <Paperclip size={11} className="text-brand-textMuted" />
        <span className="text-[10px] font-bold uppercase tracking-wider text-brand-textMuted">
          Attachments
        </span>
        <div className="h-px flex-1 bg-brand-border/30" />
      </div>

      {imageAttachments.length > 0 && (
        <div className="space-y-2">
          <span className="text-[10px] font-bold text-brand-textMuted/75 uppercase tracking-wider">Images</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {imageAttachments.map((att) => (
              <div
                key={att.id}
                onClick={() => signedUrls[att.id] && onOpenLightbox(signedUrls[att.id])}
                className="relative aspect-video rounded-xl border border-brand-border/40 overflow-hidden cursor-zoom-in bg-brand-card/45 hover:border-brand-accent/50 group transition-all"
              >
                {signedUrls[att.id] ? (
                  <img
                    src={signedUrls[att.id]}
                    alt={att.file_name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Loader2 size={16} className="animate-spin text-brand-textMuted" />
                  </div>
                )}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                  <Eye size={18} className="text-white" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {hasAnyPdf && (
        <div className="space-y-2">
          <span className="text-[10px] font-bold text-brand-textMuted/75 uppercase tracking-wider">Document Preview</span>
          {activePdfUrl ? (
            <div className="relative rounded-xl border border-brand-border/40 overflow-hidden bg-brand-card/25 shadow-inner">
              <iframe
                src={`${activePdfUrl}#toolbar=0`}
                className="w-full h-[400px] border-none bg-brand-dark/50"
                title="PDF document preview"
              />
            </div>
          ) : (
            <div className="flex h-40 items-center justify-center rounded-xl border border-brand-border/40 bg-brand-dark/20 text-brand-textMuted">
              <Loader2 size={24} className="animate-spin" />
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <span className="text-[10px] font-bold text-brand-textMuted/75 uppercase tracking-wider">Files List</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {attachments.map((att) => {
            const isPdf = att.mime_type === 'application/pdf' || att.file_name.endsWith('.pdf');
            const validHref = signedUrls[att.id] ? safeUrl(signedUrls[att.id]) : null;
            return (
              <div
                key={att.id}
                className="flex items-center justify-between p-2.5 rounded-xl bg-brand-dark/40 border border-brand-border/40 text-xs font-semibold hover:border-brand-accent/40 hover:bg-brand-dark/60 transition-all select-none group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText size={14} className="text-brand-textMuted" />
                  <div className="min-w-0">
                    <span className="text-brand-textMain block truncate">{att.file_name}</span>
                    <span className="text-[9px] text-brand-textMuted/65 block font-medium">
                      {(att.file_size / 1024 / 1024).toFixed(2)} MB
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {isPdf && signedUrls[att.id] && (
                    <button
                      type="button"
                      onClick={() => onSelectPdf(signedUrls[att.id])}
                      className={`p-1.5 rounded-lg border text-brand-textMuted transition-colors ${
                        activePdfUrl === signedUrls[att.id]
                          ? 'bg-brand-accent/15 border-brand-accent/40 text-brand-accentLight'
                          : 'border-transparent hover:bg-brand-border/40 hover:text-brand-textMain'
                      }`}
                      title="Preview PDF"
                    >
                      <Eye size={12} />
                    </button>
                  )}
                  {signedUrls[att.id] ? (
                    validHref ? (
                      <a
                        href={validHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg hover:bg-brand-border/40 text-brand-textMuted hover:text-brand-accentLight transition-colors"
                        title="Download file"
                      >
                        <Download size={12} />
                      </a>
                    ) : (
                      <span
                        className="p-1.5 rounded-lg text-brand-textMuted/40"
                        title="Unsafe download link blocked"
                      >
                        <Download size={12} />
                      </span>
                    )
                  ) : (
                    <div className="p-1.5 text-brand-textMuted/30">
                      <Loader2 size={12} className="animate-spin" />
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
