import { Star, Edit, Trash2, X, Folder, Download, Sparkles } from 'lucide-react';
import { entryTypeConfig } from './entryTypeConfig';
import type { Entry } from '../../lib/types';

interface EntryDetailHeaderProps {
  entry: Entry;
  onExplainWithAI: () => void;
  onExportMarkdown: () => void;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export default function EntryDetailHeader({
  entry,
  onExplainWithAI,
  onExportMarkdown,
  onToggleFavorite,
  onEdit,
  onDelete,
  onClose,
}: EntryDetailHeaderProps) {
  const cfg = entryTypeConfig[entry.type];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
      <div className="flex items-center gap-3">
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg border ${cfg.border} ${cfg.bg}`}>
          {cfg.icon(16)}
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-mono text-xs font-medium ${cfg.color}`}>
              {cfg.label}
            </span>
            {entry.collection_name && (
              <div className="inline-flex items-center gap-1 rounded border border-line bg-raised px-1.5 py-0.5 text-xs text-ink-muted">
                <Folder size={12} strokeWidth={1.5} />
                <span>{entry.collection_name}</span>
              </div>
            )}
          </div>
          {entry.is_favorite && (
            <div className="mt-0.5 flex items-center gap-1 text-xs text-accent-text">
              <Star size={12} strokeWidth={1.5} className="fill-accent-text/20" />
              <span>Favorited</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onExplainWithAI}
          aria-label="Explain with AI"
          title="Explain with AI"
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 ease-ui hover:border-line-strong hover:bg-raised hover:text-ink"
        >
          <Sparkles size={14} strokeWidth={1.5} className="text-accent-text" />
          <span className="hidden sm:inline">Explain</span>
        </button>
        <button
          type="button"
          onClick={onExportMarkdown}
          aria-label="Export as Markdown"
          title="Export as Markdown"
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 ease-ui hover:border-line-strong hover:bg-raised hover:text-ink"
        >
          <Download size={14} strokeWidth={1.5} />
          <span className="hidden sm:inline">Export</span>
        </button>
        <div className="mx-1 h-5 w-px bg-line" />
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={entry.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
          title={entry.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors duration-150 ease-ui ${
            entry.is_favorite
              ? 'border-accent/40 bg-accent-soft text-accent-text'
              : 'border-line text-ink-muted hover:border-line-strong hover:bg-raised hover:text-ink'
          }`}
        >
          <Star size={14} strokeWidth={1.5} className={entry.is_favorite ? 'fill-accent-text/20' : ''} />
        </button>
        <button
          type="button"
          onClick={onEdit}
          aria-label="Edit entry"
          title="Edit entry"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-muted transition-colors duration-150 ease-ui hover:border-line-strong hover:bg-raised hover:text-ink"
        >
          <Edit size={14} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete entry"
          title="Delete entry"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-muted transition-colors duration-150 ease-ui hover:border-danger/40 hover:bg-danger-soft hover:text-danger"
        >
          <Trash2 size={14} strokeWidth={1.5} />
        </button>
        <div className="mx-1 h-5 w-px bg-line" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close detail view"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-muted transition-colors duration-150 ease-ui hover:border-line-strong hover:bg-raised hover:text-ink"
        >
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
