import { useState } from 'react';
import { Plus } from 'lucide-react';
import TagBadge from '../TagBadge';
import type { Tag } from '../../lib/types';

interface TagPickerSectionProps {
  tags: Tag[];
  selectedTagIds: string[];
  onToggleTag: (tagId: string) => void;
  onCreateTag: (name: string) => Promise<Tag>;
}

export default function TagPickerSection({
  tags,
  selectedTagIds,
  onToggleTag,
  onCreateTag,
}: TagPickerSectionProps) {
  const [newTagName, setNewTagName] = useState('');
  const [showAddTag, setShowAddTag] = useState(false);

  const handleCreateTagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    try {
      const created = await onCreateTag(newTagName.trim());
      if (!selectedTagIds.includes(created.id)) {
        onToggleTag(created.id);
      }
      setNewTagName('');
      setShowAddTag(false);
    } catch {
      // Tag creation failure is ignored silently in inline picker
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-brand-textMuted uppercase tracking-wider">Tags</label>
        <button
          type="button"
          onClick={() => setShowAddTag(!showAddTag)}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-accentLight hover:underline"
        >
          <Plus size={12} />
          <span>Create Tag</span>
        </button>
      </div>

      {showAddTag && (
        <div className="flex gap-1.5 p-3 rounded-xl bg-brand-dark/50 border border-brand-border/40 animate-in slide-in-from-top-1 duration-150">
          <input
            type="text"
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            placeholder="e.g. backend"
            className="flex-1 bg-brand-dark border border-brand-border px-2.5 py-1.5 rounded-lg text-xs text-brand-textMain focus:outline-none focus:border-brand-accent/50"
          />
          <button
            type="button"
            onClick={handleCreateTagSubmit}
            className="px-3 py-1.5 bg-brand-accent hover:bg-brand-accentLight text-white rounded-lg text-xs font-bold"
          >
            Create
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1 bg-brand-dark/20 border border-brand-border/20 rounded-xl">
        {tags.length === 0 ? (
          <span className="text-xs text-brand-textMuted/40 italic p-1 select-none">No tags available. Create one above!</span>
        ) : (
          tags.map((tag) => (
            <TagBadge
              key={tag.id}
              tag={tag}
              onClick={() => onToggleTag(tag.id)}
              active={selectedTagIds.includes(tag.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}
