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
        <span className="text-xs font-medium text-ink-secondary">Tags</span>
        <button
          type="button"
          onClick={() => setShowAddTag(!showAddTag)}
          className="inline-flex items-center gap-1 text-xs font-medium text-accent-text hover:underline"
        >
          <Plus size={14} strokeWidth={1.5} />
          <span>New tag</span>
        </button>
      </div>

      {showAddTag && (
        <div className="flex gap-2 rounded-lg border border-line bg-code p-2">
          <input
            type="text"
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            aria-label="New tag name"
            placeholder="e.g. backend"
            className="input-control h-8 flex-1 px-2.5 py-1 text-xs"
          />
          <button
            type="button"
            onClick={handleCreateTagSubmit}
            className="h-8 rounded-lg bg-accent px-3 text-xs font-medium text-accent-ink transition-colors duration-150 ease-ui hover:bg-accent-hover"
          >
            Add
          </button>
        </div>
      )}

      <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-line bg-code p-2">
        {tags.length === 0 ? (
          <span className="p-1 text-xs text-ink-muted select-none">
            No tags yet. Create one above.
          </span>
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
