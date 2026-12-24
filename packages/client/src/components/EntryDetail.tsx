import { X, ExternalLink, Calendar, Clock, Tag, Sparkles } from 'lucide-react';
import { Entry } from '../lib/types';
import TagBadge from './TagBadge';
import { safeUrl } from '../lib/safeUrl';
import { formatEntryMarkdown } from '../lib/entryMarkdown';
import { entryTypeConfig } from './entry-detail/entryTypeConfig';
import { useEntryDetailData } from './entry-detail/useEntryDetailData';
import EntryDetailHeader from './entry-detail/EntryDetailHeader';
import EntryAttachmentsSection from './entry-detail/EntryAttachmentsSection';
import RelatedEntriesSection from './entry-detail/RelatedEntriesSection';

interface EntryDetailProps {
  entry: Entry;
  onClose: () => void;
  onEdit: (entry: Entry) => void;
  onDelete: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onTagClick?: (tagName: string) => void;
  onViewRelated?: (entry: Entry) => void;
}

export default function EntryDetail({
  entry,
  onClose,
  onEdit,
  onDelete,
  onToggleFavorite,
  onTagClick,
  onViewRelated,
}: EntryDetailProps) {
  const cfg = entryTypeConfig[entry.type];
  const {
    signedUrls,
    lightboxImage,
    setLightboxImage,
    activePdfUrl,
    setActivePdfUrl,
    relatedEntries,
    loadingRelated,
  } = useEntryDetailData(entry);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

  const handleDelete = () => {
    if (confirm('Delete this entry? This cannot be undone.')) {
      onDelete(entry.id);
      onClose();
    }
  };

  const handleEdit = () => {
    onClose();
    onEdit(entry);
  };

  const handleExplainWithAI = () => {
    window.dispatchEvent(
      new CustomEvent('trigger-ai-chat', {
        detail: {
          text: `Explain the concept of "${entry.title}" and connect it to my existing notes.`,
          autoSend: true,
        },
      })
    );
    onClose();
  };

  const handleExportMarkdown = () => {
    const markdownContent = formatEntryMarkdown(entry);
    const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${entry.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const validEntryUrl = entry.url ? safeUrl(entry.url) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-dark/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass-card w-full max-w-2xl relative z-10 flex flex-col max-h-[90vh] shadow-2xl border-brand-border/60 animate-in fade-in zoom-in-95 duration-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`h-1 w-full ${cfg.bar} opacity-70`} />

        <EntryDetailHeader
          entry={entry}
          onExplainWithAI={handleExplainWithAI}
          onExportMarkdown={handleExportMarkdown}
          onToggleFavorite={() => onToggleFavorite(entry.id)}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onClose={onClose}
        />

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <h2 className="text-2xl font-bold text-brand-textMain leading-snug tracking-tight">
            {entry.title}
          </h2>

          {entry.url &&
            (validEntryUrl ? (
              <a
                href={validEntryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-brand-dark/60 border border-brand-border/30 text-sm text-brand-accentLight hover:border-brand-accent/50 hover:bg-brand-dark/80 transition-all w-fit max-w-full group"
              >
                <ExternalLink size={14} className="shrink-0 group-hover:scale-110 transition-transform" />
                <span className="truncate font-medium">{entry.url}</span>
              </a>
            ) : (
              <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-brand-dark/60 border border-brand-border/30 text-sm text-brand-textMuted w-fit max-w-full">
                <span className="truncate font-medium">{entry.url}</span>
              </div>
            ))}

          {entry.summary && (
            <div className="p-4 rounded-xl bg-indigo-500/5 border border-indigo-500/15 text-sm leading-relaxed text-brand-textMuted flex gap-2.5 items-start">
              <Sparkles size={16} className="text-brand-accentLight shrink-0 mt-0.5 animate-pulse" />
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accentLight block">AI Generated Summary</span>
                <p className="italic font-medium">{entry.summary}</p>
              </div>
            </div>
          )}

          {entry.content && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-textMuted">
                  {entry.type === 'snippet' ? 'Code' : 'Content'}
                </span>
                <div className="h-px flex-1 bg-brand-border/30" />
              </div>

              {entry.type === 'snippet' ? (
                <div className="relative group">
                  <pre className="p-5 bg-[#0a0f1e] rounded-xl text-sm font-mono text-green-300 border border-brand-border/40 overflow-x-auto whitespace-pre leading-relaxed">
                    <code>{entry.content}</code>
                  </pre>
                  <span className="absolute top-3 right-3 text-[10px] font-bold text-brand-textMuted/40 uppercase tracking-wider">
                    code
                  </span>
                </div>
              ) : (
                <p className="text-brand-textMuted leading-relaxed whitespace-pre-wrap text-sm font-medium">
                  {entry.content}
                </p>
              )}
            </div>
          )}

          <EntryAttachmentsSection
            attachments={entry.attachments}
            signedUrls={signedUrls}
            activePdfUrl={activePdfUrl}
            onSelectPdf={setActivePdfUrl}
            onOpenLightbox={setLightboxImage}
          />

          {((entry.tags && entry.tags.length > 0) || (entry.ai_tags && entry.ai_tags.length > 0)) && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Tag size={11} className="text-brand-textMuted" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-textMuted">
                  Tags
                </span>
                <div className="h-px flex-1 bg-brand-border/30" />
              </div>
              <div className="flex flex-wrap gap-2">
                {entry.tags.map((tag) => (
                  <TagBadge
                    key={tag.id}
                    tag={tag}
                    onClick={
                      onTagClick
                        ? () => {
                            onTagClick(tag.name);
                            onClose();
                          }
                        : undefined
                    }
                  />
                ))}
                {entry.ai_tags?.map((aiTag, idx) => (
                  <span
                    key={`ai-tag-detail-${idx}`}
                    onClick={
                      onTagClick
                        ? () => {
                            onTagClick(aiTag);
                            onClose();
                          }
                        : undefined
                    }
                    className="inline-flex items-center gap-1.5 bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/25 hover:border-purple-500/40 px-3 py-1.5 rounded-xl text-xs font-semibold text-purple-400 cursor-pointer select-none transition-all"
                    title="AI Suggested Tag"
                  >
                    <Sparkles size={10} className="text-purple-400" />
                    <span>{aiTag}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <RelatedEntriesSection
            loading={loadingRelated}
            entries={relatedEntries}
            onViewRelated={onViewRelated}
          />
        </div>

        <div className="px-6 py-4 border-t border-brand-border/40 bg-brand-card/20 flex flex-wrap items-center gap-x-6 gap-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-brand-textMuted/55 font-semibold">
            <Calendar size={11} />
            <span>
              Created {formatDate(entry.created_at)} · {formatTime(entry.created_at)}
            </span>
          </div>
          {entry.updated_at !== entry.created_at && (
            <div className="flex items-center gap-1.5 text-[11px] text-brand-textMuted/55 font-semibold">
              <Clock size={11} />
              <span>Updated {formatDate(entry.updated_at)}</span>
            </div>
          )}
        </div>
      </div>

      {lightboxImage && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-md cursor-zoom-out animate-in fade-in duration-200"
          onClick={() => setLightboxImage(null)}
        >
          <button
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            onClick={() => setLightboxImage(null)}
          >
            <X size={24} />
          </button>
          <img
            src={lightboxImage}
            alt="Enlarged view"
            className="max-w-[95%] max-h-[90vh] object-contain rounded-lg shadow-2xl animate-in zoom-in-95 duration-200"
          />
        </div>
      )}
    </div>
  );
}
