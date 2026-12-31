import { Tag } from '../lib/types';
import { Hash, X } from 'lucide-react';

interface TagBadgeProps {
  tag: Tag;
  onClick?: () => void;
  onRemove?: () => void;
  active?: boolean;
}

export default function TagBadge({ tag, onClick, onRemove, active }: TagBadgeProps) {
  return (
    <span
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs select-none transition-colors duration-150 ease-ui ${
        onClick ? 'cursor-pointer' : ''
      } ${
        active
          ? 'border-accent/40 bg-accent-soft text-accent-text'
          : 'border-line bg-raised/70 text-ink-secondary hover:border-line-strong hover:text-ink'
      }`}
    >
      <Hash size={12} strokeWidth={1.5} className="text-ink-muted" />
      <span>{tag.name}</span>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove tag ${tag.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="ml-0.5 rounded p-0.5 text-ink-muted transition-colors duration-150 ease-ui hover:bg-surface hover:text-ink"
        >
          <X size={12} strokeWidth={1.5} />
        </button>
      )}
    </span>
  );
}
