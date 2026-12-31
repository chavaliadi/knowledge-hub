import { FileText, Bookmark, Code, Lightbulb, Globe } from 'lucide-react';
import type { Collection, EntryType } from '../../lib/types';

const typesList: { value: EntryType; label: string; icon: React.ReactNode; colorClass: string }[] = [
  { value: 'note', label: 'Note', icon: <FileText size={16} strokeWidth={1.5} />, colorClass: 'text-entry-note' },
  { value: 'bookmark', label: 'Bookmark', icon: <Bookmark size={16} strokeWidth={1.5} />, colorClass: 'text-entry-bookmark' },
  { value: 'snippet', label: 'Snippet', icon: <Code size={16} strokeWidth={1.5} />, colorClass: 'text-entry-snippet' },
  { value: 'idea', label: 'Idea', icon: <Lightbulb size={16} strokeWidth={1.5} />, colorClass: 'text-entry-idea' },
  { value: 'resource', label: 'Resource', icon: <Globe size={16} strokeWidth={1.5} />, colorClass: 'text-entry-resource' },
];

interface EntryFieldsSectionProps {
  title: string;
  type: EntryType;
  content: string;
  url: string;
  collectionId: string | null;
  isPinned: boolean;
  collections: Collection[];
  onTitleChange: (value: string) => void;
  onTypeChange: (value: EntryType) => void;
  onContentChange: (value: string) => void;
  onUrlChange: (value: string) => void;
  onCollectionChange: (value: string | null) => void;
  onPinnedChange: (value: boolean) => void;
}

export default function EntryFieldsSection({
  title,
  type,
  content,
  url,
  collectionId,
  isPinned,
  collections,
  onTitleChange,
  onTypeChange,
  onContentChange,
  onUrlChange,
  onCollectionChange,
  onPinnedChange,
}: EntryFieldsSectionProps) {
  return (
    <>
      <div className="space-y-1.5">
        <label htmlFor="entry-title" className="block text-xs font-medium text-ink-secondary">
          Title *
        </label>
        <input
          id="entry-title"
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="e.g. Redis queue architecture"
          className="input-control min-h-[40px]"
          autoFocus
        />
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-ink-secondary">Type</span>
        <div role="group" aria-label="Entry type" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {typesList.map((t) => {
            const isSelected = type === t.value;
            return (
              <button
                key={t.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onTypeChange(t.value)}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1.5 rounded-lg border px-1 py-2 text-xs font-medium transition-colors duration-150 ease-ui ${
                  isSelected
                    ? 'border-accent/50 bg-accent-soft text-ink'
                    : 'border-line bg-code text-ink-secondary hover:border-line-strong hover:text-ink'
                }`}
              >
                <span className={t.colorClass}>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {(type === 'bookmark' || type === 'resource') && (
        <div className="space-y-1.5">
          <label htmlFor="entry-url" className="block text-xs font-medium text-ink-secondary">
            {type === 'bookmark' ? 'URL *' : 'URL'}
          </label>
          <input
            id="entry-url"
            type="text"
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            placeholder="https://example.com"
            className="input-control min-h-[40px]"
          />
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="entry-content" className="block text-xs font-medium text-ink-secondary">
          {type === 'snippet' ? 'Code snippet *' : 'Notes'}
        </label>
        <textarea
          id="entry-content"
          value={content}
          onChange={(e) => onContentChange(e.target.value)}
          placeholder={type === 'snippet' ? 'Paste code here' : 'Write notes or summary'}
          rows={type === 'snippet' ? 6 : 4}
          className={`input-control leading-relaxed ${type === 'snippet' ? 'font-mono text-xs' : 'font-sans'}`}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="entry-collection" className="block text-xs font-medium text-ink-secondary">
          Collection
        </label>
        <select
          id="entry-collection"
          value={collectionId || ''}
          onChange={(e) => onCollectionChange(e.target.value || null)}
          className="input-control min-h-[40px]"
        >
          <option value="">No collection</option>
          {collections.map((col) => (
            <option key={col.id} value={col.id}>
              {col.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2.5 py-1">
        <input
          type="checkbox"
          id="isPinned"
          checked={isPinned}
          onChange={(e) => onPinnedChange(e.target.checked)}
          className="h-4 w-4 rounded border-line-strong bg-code accent-[#d4a359]"
        />
        <label
          htmlFor="isPinned"
          className="cursor-pointer text-xs font-medium text-ink-secondary"
        >
          Pin to top
        </label>
      </div>
    </>
  );
}
