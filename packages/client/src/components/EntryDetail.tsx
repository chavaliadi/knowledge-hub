import { useState, useEffect } from 'react';
import { X, ExternalLink, Calendar, Clock, Tag, Sparkles } from 'lucide-react';
import { Entry } from '../lib/types';
import { api } from '../lib/api';
import TagBadge from './TagBadge';
import { safeUrl } from '../lib/safeUrl';
import { formatEntryMarkdown } from '../lib/entryMarkdown';
import { entryTypeConfig } from './entry-detail/entryTypeConfig';
import { useEntryDetailData } from './entry-detail/useEntryDetailData';
import EntryDetailHeader from './entry-detail/EntryDetailHeader';
import EntryAttachmentsSection from './entry-detail/EntryAttachmentsSection';
import RelatedEntriesSection from './entry-detail/RelatedEntriesSection';
import SourceStatusSection from './entry-detail/SourceStatusSection';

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
  const [detailEntry, setDetailEntry] = useState<Entry>(entry);
  const [refetching, setRefetching] = useState(false);
  const [refetchFeedback, setRefetchFeedback] = useState<string | null>(null);
  const [refetchError, setRefetchError] = useState<string | null>(null);

  useEffect(() => {
    setDetailEntry((prev) =>
      prev.id === entry.id && entry.source_content === undefined
        ? { ...entry, source_content: prev.source_content, source_hash: prev.source_hash }
        : entry
    );
    setRefetchFeedback(null);
    setRefetchError(null);
    let cancelled = false;
    api
      .getEntryById(entry.id)
      .then((full) => {
        if (!cancelled && full) {
          setDetailEntry(full);
        }
      })
      .catch(() => {
        // Keep the list entry data if the detail fetch fails transiently
      });
    return () => {
      cancelled = true;
    };
  }, [entry]);

  const handleRefetch = async () => {
    setRefetching(true);
    setRefetchFeedback(null);
    setRefetchError(null);
    try {
      const result = await api.refetchEntry(detailEntry.id);
      const updated = await api.getEntryById(detailEntry.id);
      if (updated) {
        setDetailEntry(updated);
      }
      if (result.status === 'failed') {
        setRefetchFeedback(null);
      } else {
        setRefetchFeedback(result.changed ? 'Updated' : 'No changes');
      }
    } catch (err: unknown) {
      setRefetchError(err instanceof Error ? err.message : 'Could not re-fetch this page.');
    } finally {
      setRefetching(false);
    }
  };

  const cfg = entryTypeConfig[detailEntry.type];
  const {
    signedUrls,
    lightboxImage,
    setLightboxImage,
    activePdfUrl,
    setActivePdfUrl,
    relatedEntries,
    loadingRelated,
  } = useEntryDetailData(detailEntry);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="entry-detail-title"
        className="panel relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden border-line-strong shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`h-0.5 w-full ${cfg.bar} opacity-70`} />

        <EntryDetailHeader
          entry={entry}
          onExplainWithAI={handleExplainWithAI}
          onExportMarkdown={handleExportMarkdown}
          onToggleFavorite={() => onToggleFavorite(entry.id)}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onClose={onClose}
        />

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <h2 id="entry-detail-title" className="max-w-[68ch] text-2xl font-medium leading-snug tracking-tight text-ink">
            {entry.title}
          </h2>

          {entry.url &&
            (validEntryUrl ? (
              <a
                href={validEntryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-fit max-w-full items-center gap-2 rounded-lg border border-line bg-code px-3 py-2 text-sm text-accent-text transition-colors duration-150 ease-ui hover:border-line-strong hover:underline"
              >
                <ExternalLink size={14} strokeWidth={1.5} className="shrink-0" />
                <span className="truncate font-medium">{entry.url}</span>
              </a>
            ) : (
              <div className="flex w-fit max-w-full items-center gap-2 rounded-lg border border-line bg-code px-3 py-2 text-sm text-ink-muted">
                <span className="truncate">{entry.url}</span>
              </div>
            ))}

          <SourceStatusSection
            entry={detailEntry}
            refetching={refetching}
            refetchFeedback={refetchFeedback}
            refetchError={refetchError}
            onRefetch={handleRefetch}
          />

          {entry.summary && (
            <div className="flex max-w-[68ch] items-start gap-2.5 rounded-lg border border-line bg-code p-4 text-sm leading-relaxed text-ink-secondary">
              <Sparkles size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-accent-text" />
              <div className="space-y-1">
                <span className="block text-xs font-medium text-accent-text">AI summary</span>
                <p>{entry.summary}</p>
              </div>
            </div>
          )}

          {entry.content && (
            <div>
              <div className="mb-3 flex items-center gap-2">
                <span className="text-xs font-medium text-ink-muted">
                  {entry.type === 'snippet' ? 'Code' : 'Content'}
                </span>
                <div className="h-px flex-1 bg-line" />
              </div>

              {entry.type === 'snippet' ? (
                <pre className="overflow-x-auto whitespace-pre rounded-lg border border-line bg-code p-4 font-mono text-sm leading-relaxed text-ink">
                  <code>{entry.content}</code>
                </pre>
              ) : (
                <p className="max-w-[68ch] whitespace-pre-wrap text-sm leading-7 text-ink-secondary">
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
              <div className="mb-3 flex items-center gap-2">
                <Tag size={14} strokeWidth={1.5} className="text-ink-muted" />
                <span className="text-xs font-medium text-ink-muted">Tags</span>
                <div className="h-px flex-1 bg-line" />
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
                  <button
                    key={`ai-tag-detail-${idx}`}
                    type="button"
                    onClick={
                      onTagClick
                        ? () => {
                            onTagClick(aiTag);
                            onClose();
                          }
                        : undefined
                    }
                    className="inline-flex items-center gap-1 rounded border border-dashed border-line-strong bg-transparent px-2 py-0.5 font-mono text-xs text-ink-secondary transition-colors duration-150 ease-ui hover:border-accent/50 hover:text-accent-text"
                    title="AI-suggested tag"
                  >
                    <Sparkles size={12} strokeWidth={1.5} className="text-accent-text" />
                    <span>{aiTag}</span>
                  </button>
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

        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-line bg-sidebar/60 px-6 py-3 font-mono text-xs tabular-nums text-ink-muted">
          <div className="flex items-center gap-1.5">
            <Calendar size={12} strokeWidth={1.5} />
            <span>
              Created {formatDate(entry.created_at)} · {formatTime(entry.created_at)}
            </span>
          </div>
          {entry.updated_at !== entry.created_at && (
            <div className="flex items-center gap-1.5">
              <Clock size={12} strokeWidth={1.5} />
              <span>Updated {formatDate(entry.updated_at)}</span>
            </div>
          )}
        </div>
      </div>

      {lightboxImage && (
        <div
          className="fixed inset-0 z-[100] flex cursor-zoom-out items-center justify-center bg-black/90 p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            aria-label="Close image preview"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-surface text-ink transition-colors duration-150 ease-ui hover:bg-raised"
            onClick={() => setLightboxImage(null)}
          >
            <X size={20} strokeWidth={1.5} />
          </button>
          <img
            src={lightboxImage}
            alt="Enlarged view"
            className="max-h-[90vh] max-w-[95%] rounded-lg object-contain"
          />
        </div>
      )}
    </div>
  );
}
