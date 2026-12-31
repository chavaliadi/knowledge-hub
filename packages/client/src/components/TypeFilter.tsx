import React from 'react';
import { EntryType } from '../lib/types';
import { FileText, Bookmark, Code, Lightbulb, Globe, LayoutGrid } from 'lucide-react';

interface TypeFilterProps {
  selectedType: EntryType | 'all';
  onSelectType: (type: EntryType | 'all') => void;
  counts: Record<EntryType | 'all', number>;
}

export default function TypeFilter({ selectedType, onSelectType, counts }: TypeFilterProps) {
  const items: { label: string; value: EntryType | 'all'; icon: React.ReactNode; dotClass: string }[] = [
    { label: 'All', value: 'all', icon: <LayoutGrid size={14} strokeWidth={1.5} />, dotClass: 'text-ink-muted' },
    { label: 'Notes', value: 'note', icon: <FileText size={14} strokeWidth={1.5} />, dotClass: 'text-entry-note' },
    { label: 'Bookmarks', value: 'bookmark', icon: <Bookmark size={14} strokeWidth={1.5} />, dotClass: 'text-entry-bookmark' },
    { label: 'Snippets', value: 'snippet', icon: <Code size={14} strokeWidth={1.5} />, dotClass: 'text-entry-snippet' },
    { label: 'Ideas', value: 'idea', icon: <Lightbulb size={14} strokeWidth={1.5} />, dotClass: 'text-entry-idea' },
    { label: 'Resources', value: 'resource', icon: <Globe size={14} strokeWidth={1.5} />, dotClass: 'text-entry-resource' },
  ];

  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => {
        const isActive = selectedType === item.value;
        return (
          <button
            key={item.value}
            type="button"
            onClick={() => onSelectType(item.value)}
            aria-pressed={isActive}
            className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ease-ui ${
              isActive
                ? 'border-line-strong bg-raised text-ink'
                : 'border-line bg-transparent text-ink-secondary hover:border-line-strong hover:bg-surface hover:text-ink'
            }`}
          >
            <span className={item.value === 'all' ? (isActive ? 'text-accent-text' : 'text-ink-muted') : item.dotClass}>
              {item.icon}
            </span>
            <span>{item.label}</span>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {counts[item.value] || 0}
            </span>
          </button>
        );
      })}
    </div>
  );
}
