import { useState, useEffect } from 'react';
import { Entry } from '../lib/types';
import { FileText, Bookmark, Code, Lightbulb, Globe, Star, Edit, Trash2, ExternalLink, Pin, Folder, Paperclip, Sparkles, AlertCircle } from 'lucide-react';
import TagBadge from './TagBadge';
import { supabase } from '../lib/supabase';
import { safeUrl } from '../lib/safeUrl';

interface EntryCardProps {
  entry: Entry;
  onViewDetail: (entry: Entry) => void;
  onEdit: (entry: Entry) => void;
  onDelete: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onTogglePin?: (id: string) => void;
  onTagClick?: (tagName: string) => void;
}

export default function EntryCard({
  entry,
  onViewDetail,
  onEdit,
  onDelete,
  onToggleFavorite,
  onTogglePin,
  onTagClick
}: EntryCardProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    const firstImage = entry.attachments?.find((att) => att.mime_type.startsWith('image/'));
    if (firstImage) {
      supabase.storage
        .from('Knowledge-Hub')
        .createSignedUrl(firstImage.file_path, 3600)
        .then(({ data }) => {
          if (data?.signedUrl) {
            setImageUrl(data.signedUrl);
          }
        });
    } else {
      setImageUrl(null);
    }
  }, [entry.attachments]);

  const typeConfig = {
    note: {
      icon: <FileText size={14} strokeWidth={1.5} className="text-entry-note" />,
      label: 'Note',
      accentClass: 'text-entry-note',
    },
    bookmark: {
      icon: <Bookmark size={14} strokeWidth={1.5} className="text-entry-bookmark" />,
      label: 'Bookmark',
      accentClass: 'text-entry-bookmark',
    },
    snippet: {
      icon: <Code size={14} strokeWidth={1.5} className="text-entry-snippet" />,
      label: 'Snippet',
      accentClass: 'text-entry-snippet',
    },
    idea: {
      icon: <Lightbulb size={14} strokeWidth={1.5} className="text-entry-idea" />,
      label: 'Idea',
      accentClass: 'text-entry-idea',
    },
    resource: {
      icon: <Globe size={14} strokeWidth={1.5} className="text-entry-resource" />,
      label: 'Resource',
      accentClass: 'text-entry-resource',
    }
  };

  const { icon, label, accentClass } = typeConfig[entry.type];

  const formatDate = (isoString: string) => {
    const d = new Date(isoString);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  return (
    <article
      className={`panel relative flex cursor-pointer flex-col justify-between overflow-hidden p-5 transition-colors duration-150 ease-ui hover:border-line-strong group ${
        entry.is_pinned ? 'border-accent/40' : ''
      }`}
      onClick={() => onViewDetail(entry)}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className={`inline-flex items-center gap-1.5 font-mono text-xs ${accentClass}`}>
            {icon}
            <span className="text-ink-secondary">{label}</span>
          </div>

          {entry.collection_name && (
            <div className="inline-flex items-center gap-1 rounded border border-line bg-raised/70 px-1.5 py-0.5 text-xs text-ink-muted">
              <Folder size={12} strokeWidth={1.5} />
              <span className="max-w-[96px] truncate">{entry.collection_name}</span>
            </div>
          )}

          {entry.attachments && entry.attachments.length > 0 && (
            <div
              className="inline-flex items-center gap-1 rounded border border-line bg-raised/70 px-1.5 py-0.5 font-mono text-xs tabular-nums text-ink-muted"
              title={`${entry.attachments.length} file attachments`}
            >
              <Paperclip size={12} strokeWidth={1.5} />
              <span>{entry.attachments.length}</span>
            </div>
          )}

          {entry.similarity !== undefined && entry.similarity !== null && (
            <div
              className="inline-flex items-center rounded border border-accent/40 bg-accent-soft px-1.5 py-0.5 font-mono text-xs tabular-nums text-accent-text select-none"
              title="Semantic search similarity"
            >
              <span>{Math.round(entry.similarity * 100)}% match</span>
            </div>
          )}

          {entry.source_status === 'failed' && (
            <span
              className="inline-flex items-center text-danger"
              title="Couldn't fetch page text"
              aria-label="Page fetch failed"
            >
              <AlertCircle size={14} strokeWidth={1.5} />
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {onTogglePin && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onTogglePin(entry.id); }}
              aria-label={entry.is_pinned ? 'Unpin entry' : 'Pin entry'}
              title={entry.is_pinned ? 'Unpin from top' : 'Pin to top'}
              className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
            >
              <Pin
                size={14}
                strokeWidth={1.5}
                className={entry.is_pinned ? 'rotate-45 text-accent-text' : ''}
              />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleFavorite(entry.id); }}
            aria-label={entry.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
            title={entry.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-accent-text"
          >
            <Star
              size={14}
              strokeWidth={1.5}
              className={entry.is_favorite ? 'fill-accent-text/20 text-accent-text' : ''}
            />
          </button>

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onEdit(entry); }}
            aria-label="Edit entry"
            title="Edit entry"
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
          >
            <Edit size={14} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (confirm('Are you sure you want to delete this entry?')) {
                onDelete(entry.id);
              }
            }}
            aria-label="Delete entry"
            title="Delete entry"
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-danger-soft hover:text-danger"
          >
            <Trash2 size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {imageUrl && (
        <div className="mb-3 aspect-video w-full overflow-hidden rounded-lg border border-line bg-code">
          <img src={imageUrl} alt="Attachment thumbnail" className="h-full w-full object-cover" />
        </div>
      )}

      <h3 className="mb-2 pr-2 text-base font-medium leading-snug tracking-tight text-ink transition-colors duration-150 ease-ui group-hover:text-accent-text">
        {entry.title}
      </h3>

      {entry.summary && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-line bg-code/70 px-3 py-2 text-xs leading-relaxed text-ink-secondary">
          <Sparkles size={14} strokeWidth={1.5} className="mt-0.5 shrink-0 text-accent-text" />
          <span>{entry.summary}</span>
        </div>
      )}

      <div className="mb-4 flex-1 text-sm leading-relaxed text-ink-secondary">
        {entry.type === 'snippet' && entry.content ? (
          <pre className="overflow-x-auto whitespace-pre rounded-lg border border-line bg-code p-3 font-mono text-xs leading-relaxed text-ink">
            <code>{entry.content}</code>
          </pre>
        ) : entry.type === 'bookmark' && entry.url ? (
          <div className="flex flex-col gap-2">
            <p className="line-clamp-2">{entry.content}</p>
            {(() => {
              const validHref = safeUrl(entry.url);
              const urlLabel = entry.url.replace(/^https?:\/\/(www\.)?/, '');
              return validHref ? (
                <a
                  href={validHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1 inline-flex w-fit items-center gap-1.5 text-xs font-medium text-accent-text hover:underline"
                >
                  <span className="truncate">{urlLabel}</span>
                  <ExternalLink size={12} strokeWidth={1.5} className="shrink-0" />
                </a>
              ) : (
                <span className="mt-1 inline-flex w-fit items-center gap-1.5 text-xs text-ink-muted">
                  {urlLabel}
                </span>
              );
            })()}
          </div>
        ) : (
          <p className="line-clamp-4 whitespace-pre-wrap">{entry.content}</p>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-3">
        {((entry.tags && entry.tags.length > 0) || (entry.ai_tags && entry.ai_tags.length > 0)) && (
          <div className="flex flex-wrap gap-1.5">
            {entry.tags.map((tag) => (
              <span key={tag.id} onClick={(e) => e.stopPropagation()}>
                <TagBadge
                  tag={tag}
                  onClick={onTagClick ? () => onTagClick(tag.name) : undefined}
                />
              </span>
            ))}
            {entry.ai_tags?.map((aiTag, idx) => (
              <span
                key={`ai-tag-${idx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onTagClick?.(aiTag);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-dashed border-line-strong bg-transparent px-2 py-0.5 font-mono text-xs text-ink-secondary transition-colors duration-150 ease-ui hover:border-accent/50 hover:text-accent-text select-none"
                title="AI-suggested tag"
              >
                <Sparkles size={12} strokeWidth={1.5} className="text-accent-text" />
                <span>{aiTag}</span>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between font-mono text-xs tabular-nums text-ink-muted">
          <span>{formatDate(entry.created_at)}</span>
          {entry.updated_at !== entry.created_at && (
            <span>Edited {formatDate(entry.updated_at)}</span>
          )}
        </div>
      </div>
    </article>
  );
}
