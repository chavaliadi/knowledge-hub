import { FileText, Bookmark, Code, Lightbulb, Globe } from 'lucide-react';
import type { Collection, EntryType } from '../../lib/types';

const typesList: { value: EntryType; label: string; icon: React.ReactNode }[] = [
  { value: 'note', label: 'Note', icon: <FileText size={14} /> },
  { value: 'bookmark', label: 'Bookmark', icon: <Bookmark size={14} /> },
  { value: 'snippet', label: 'Snippet', icon: <Code size={14} /> },
  { value: 'idea', label: 'Project Idea', icon: <Lightbulb size={14} /> },
  { value: 'resource', label: 'Resource', icon: <Globe size={14} /> },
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
        <label className="text-xs font-bold text-brand-textMuted uppercase tracking-wider">Title *</label>
        <input
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="e.g. Redis Queue Architecture"
          className="block w-full bg-brand-dark border border-brand-border px-3 py-2.5 rounded-xl text-sm text-brand-textMain placeholder-brand-textMuted/40 focus:outline-none focus:border-brand-accent/50 focus:bg-brand-dark/80 transition-all font-medium"
          autoFocus
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-bold text-brand-textMuted uppercase tracking-wider">Type</label>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {typesList.map((t) => {
            const isSelected = type === t.value;
            return (
              <button
                key={t.value}
                type="button"
                onClick={() => onTypeChange(t.value)}
                className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-1 rounded-xl border text-[11px] font-semibold transition-all select-none
                  ${isSelected
                    ? 'bg-brand-accent/10 border-brand-accent/50 text-brand-accentLight shadow-inner shadow-brand-accent/5'
                    : 'bg-brand-dark/40 border-brand-border/40 text-brand-textMuted hover:border-brand-border hover:bg-brand-dark/80 hover:text-brand-textMain'
                  }
                `}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {(type === 'bookmark' || type === 'resource') && (
        <div className="space-y-1.5 animate-in slide-in-from-top-2 duration-150">
          <label className="text-xs font-bold text-brand-textMuted uppercase tracking-wider">
            {type === 'bookmark' ? 'URL *' : 'URL'}
          </label>
          <input
            type="text"
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            placeholder="https://example.com"
            className="block w-full bg-brand-dark border border-brand-border px-3 py-2.5 rounded-xl text-sm text-brand-textMain placeholder-brand-textMuted/40 focus:outline-none focus:border-brand-accent/50 focus:bg-brand-dark/80 transition-all font-medium"
          />
        </div>
      )}

      <div className="space-y-1.5">
        <label className="text-xs font-bold text-brand-textMuted uppercase tracking-wider">
          {type === 'snippet' ? 'Code Snippet *' : 'Notes / Content'}
        </label>
        <textarea
          value={content}
          onChange={(e) => onContentChange(e.target.value)}
          placeholder={type === 'snippet' ? 'paste code here...' : 'write notes or summary...'}
          rows={type === 'snippet' ? 6 : 4}
          className="block w-full bg-brand-dark border border-brand-border px-3 py-2.5 rounded-xl text-sm text-brand-textMain placeholder-brand-textMuted/40 focus:outline-none focus:border-brand-accent/50 focus:bg-brand-dark/80 transition-all font-mono font-medium"
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-bold text-brand-textMuted uppercase tracking-wider">Collection</label>
        <select
          value={collectionId || ''}
          onChange={(e) => onCollectionChange(e.target.value || null)}
          className="block w-full bg-brand-dark border border-brand-border px-3 py-2.5 rounded-xl text-sm text-brand-textMain placeholder-brand-textMuted/40 focus:outline-none focus:border-brand-accent/50 focus:bg-brand-dark/80 transition-all font-medium"
        >
          <option value="">No Collection</option>
          {collections.map((col) => (
            <option key={col.id} value={col.id}>
              {col.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2.5 py-1 select-none">
        <input
          type="checkbox"
          id="isPinned"
          checked={isPinned}
          onChange={(e) => onPinnedChange(e.target.checked)}
          className="rounded bg-brand-dark border-brand-border text-brand-accent focus:ring-brand-accent/50 h-4 w-4"
        />
        <label
          htmlFor="isPinned"
          className="text-xs font-bold text-brand-textMuted uppercase tracking-wider cursor-pointer"
        >
          Pin to top
        </label>
      </div>
    </>
  );
}
