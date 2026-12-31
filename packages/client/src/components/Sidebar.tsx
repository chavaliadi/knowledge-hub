import { useState } from 'react';
import { Tag, Entry, Collection } from '../lib/types';
import { BookOpen, LogOut, Plus, Trash2, Hash, Star, Folder, Brain, Network } from 'lucide-react';

interface SidebarProps {
  user: { email: string };
  onLogout: () => void;
  tags: Tag[];
  collections: Collection[];
  entries: Entry[];
  activeTag: string | null;
  activeCollectionId: string | null;
  onSelectTag: (tagName: string | null) => void;
  onSelectCollection: (collectionId: string | null) => void;
  onCreateTag: (name: string) => void;
  onCreateCollection: (name: string) => void;
  onDeleteTag: (id: string) => void;
  onDeleteCollection: (id: string) => void;
  activeFilter: 'all' | 'favorites' | 'intelligence' | 'graph';
  onSelectFilter: (filter: 'all' | 'favorites' | 'intelligence' | 'graph') => void;
}

export default function Sidebar({
  user,
  onLogout,
  tags,
  collections = [],
  entries,
  activeTag,
  activeCollectionId,
  onSelectTag,
  onSelectCollection,
  onCreateTag,
  onCreateCollection,
  onDeleteTag,
  onDeleteCollection,
  activeFilter,
  onSelectFilter
}: SidebarProps) {
  const [newTagName, setNewTagName] = useState('');
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [isAddingCollection, setIsAddingCollection] = useState(false);

  const getTagCount = (tagId: string) => {
    return entries.filter((e) => e.tags.some((t) => t.id === tagId)).length;
  };

  const getCollectionCount = (collectionId: string) => {
    return entries.filter((e) => e.collection_id === collectionId).length;
  };

  const handleAddTagSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newTagName.trim()) {
      onCreateTag(newTagName.trim());
      setNewTagName('');
      setIsAddingTag(false);
    }
  };

  const handleAddCollectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newCollectionName.trim()) {
      onCreateCollection(newCollectionName.trim());
      setNewCollectionName('');
      setIsAddingCollection(false);
    }
  };

  const favoriteCount = entries.filter((e) => e.is_favorite).length;

  const navItemClass = (active: boolean) =>
    `flex h-9 w-full items-center justify-between rounded-lg px-3 text-sm transition-colors duration-150 ease-ui border ${
      active
        ? 'bg-raised border-line-strong text-ink font-medium'
        : 'border-transparent text-ink-secondary hover:bg-raised/60 hover:text-ink'
    }`;

  return (
    <aside className="flex h-full w-full md:w-64 flex-col overflow-hidden border-r border-line bg-sidebar select-none">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-accent-text">
          <BookOpen size={16} strokeWidth={1.5} />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-base font-medium leading-none tracking-tight text-ink">
            KnowledgeHub
          </h1>
          <span className="mt-1 block text-xs leading-none text-ink-muted">
            Personal library
          </span>
        </div>
      </div>

      <nav aria-label="Primary" className="flex flex-col gap-1 border-b border-line p-3">
        <button
          type="button"
          onClick={() => {
            onSelectFilter('all');
            onSelectTag(null);
            onSelectCollection(null);
          }}
          className={navItemClass(activeFilter === 'all' && !activeTag && !activeCollectionId)}
        >
          <span className="flex items-center gap-2.5">
            <BookOpen size={16} strokeWidth={1.5} className="shrink-0 text-ink-muted" />
            <span>All entries</span>
          </span>
          <span className="font-mono text-xs tabular-nums text-ink-muted">
            {entries.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectFilter('favorites');
            onSelectTag(null);
            onSelectCollection(null);
          }}
          className={navItemClass(activeFilter === 'favorites' && !activeTag && !activeCollectionId)}
        >
          <span className="flex items-center gap-2.5">
            <Star
              size={16}
              strokeWidth={1.5}
              className={`shrink-0 ${favoriteCount > 0 ? 'text-accent-text' : 'text-ink-muted'}`}
            />
            <span>Favorites</span>
          </span>
          <span className="font-mono text-xs tabular-nums text-ink-muted">
            {favoriteCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectFilter('intelligence');
            onSelectTag(null);
            onSelectCollection(null);
          }}
          className={navItemClass(activeFilter === 'intelligence' && !activeTag && !activeCollectionId)}
        >
          <span className="flex items-center gap-2.5">
            <Brain
              size={16}
              strokeWidth={1.5}
              className={`shrink-0 ${activeFilter === 'intelligence' ? 'text-accent-text' : 'text-ink-muted'}`}
            />
            <span>Intelligence</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectFilter('graph');
            onSelectTag(null);
            onSelectCollection(null);
          }}
          className={navItemClass(activeFilter === 'graph' && !activeTag && !activeCollectionId)}
        >
          <span className="flex items-center gap-2.5">
            <Network
              size={16}
              strokeWidth={1.5}
              className={`shrink-0 ${activeFilter === 'graph' ? 'text-accent-text' : 'text-ink-muted'}`}
            />
            <span>Concept graph</span>
          </span>
        </button>
      </nav>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
        <div className="flex flex-col">
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-xs font-medium text-ink-muted">Collections</span>
            <button
              type="button"
              onClick={() => setIsAddingCollection(!isAddingCollection)}
              aria-label="Create collection"
              title="Create collection"
              className="flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
            >
              <Plus size={14} strokeWidth={1.5} />
            </button>
          </div>

          {isAddingCollection && (
            <form onSubmit={handleAddCollectionSubmit} className="mb-2 flex gap-1.5 px-1">
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                aria-label="Collection name"
                placeholder="Collection name"
                autoFocus
                className="input-control h-8 flex-1 px-2 py-1 text-xs"
              />
              <button
                type="submit"
                className="h-8 rounded-lg bg-accent px-2.5 text-xs font-medium text-accent-ink transition-colors duration-150 ease-ui hover:bg-accent-hover"
              >
                Add
              </button>
            </form>
          )}

          <div className="flex flex-col gap-0.5">
            {collections.length === 0 ? (
              <p className="px-2 py-1.5 text-xs text-ink-muted">No collections yet</p>
            ) : (
              collections.map((col) => {
                const count = getCollectionCount(col.id);
                const isActive = activeCollectionId === col.id;
                return (
                  <div
                    key={col.id}
                    className={`group flex h-8 items-center justify-between rounded-lg border px-2 text-sm transition-colors duration-150 ease-ui ${
                      isActive
                        ? 'border-line-strong bg-raised text-ink font-medium'
                        : 'border-transparent text-ink-secondary hover:bg-raised/60 hover:text-ink'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCollection(isActive ? null : col.id);
                        onSelectTag(null);
                        onSelectFilter('all');
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <Folder
                        size={14}
                        strokeWidth={1.5}
                        className={`shrink-0 ${isActive ? 'text-accent-text' : 'text-ink-muted'}`}
                      />
                      <span className="truncate">{col.name}</span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1 pl-2">
                      <span className="font-mono text-xs tabular-nums text-ink-muted">
                        {count}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`Delete collection "${col.name}"? Entries in this collection will be unlinked (not deleted).`)) {
                            onDeleteCollection(col.id);
                          }
                        }}
                        aria-label={`Delete collection ${col.name}`}
                        title="Delete collection"
                        className="flex h-6 w-6 items-center justify-center rounded text-ink-muted opacity-0 transition-opacity duration-150 ease-ui hover:bg-surface hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 size={12} strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex flex-col border-t border-line pt-4">
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-xs font-medium text-ink-muted">Tags</span>
            <button
              type="button"
              onClick={() => setIsAddingTag(!isAddingTag)}
              aria-label="Create tag"
              title="Create tag"
              className="flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
            >
              <Plus size={14} strokeWidth={1.5} />
            </button>
          </div>

          {isAddingTag && (
            <form onSubmit={handleAddTagSubmit} className="mb-2 flex gap-1.5 px-1">
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                aria-label="Tag name"
                placeholder="Tag name"
                autoFocus
                className="input-control h-8 flex-1 px-2 py-1 text-xs"
              />
              <button
                type="submit"
                className="h-8 rounded-lg bg-accent px-2.5 text-xs font-medium text-accent-ink transition-colors duration-150 ease-ui hover:bg-accent-hover"
              >
                Add
              </button>
            </form>
          )}

          <div className="flex flex-col gap-0.5">
            {tags.length === 0 ? (
              <p className="px-2 py-1.5 text-xs text-ink-muted">No tags yet</p>
            ) : (
              tags.map((tag) => {
                const count = getTagCount(tag.id);
                const isActive = activeTag === tag.name;
                return (
                  <div
                    key={tag.id}
                    className={`group flex h-8 items-center justify-between rounded-lg border px-2 text-sm transition-colors duration-150 ease-ui ${
                      isActive
                        ? 'border-line-strong bg-raised text-ink font-medium'
                        : 'border-transparent text-ink-secondary hover:bg-raised/60 hover:text-ink'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTag(isActive ? null : tag.name);
                        onSelectCollection(null);
                        onSelectFilter('all');
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <Hash
                        size={14}
                        strokeWidth={1.5}
                        className={`shrink-0 ${isActive ? 'text-accent-text' : 'text-ink-muted'}`}
                      />
                      <span className="truncate">{tag.name}</span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1 pl-2">
                      <span className="font-mono text-xs tabular-nums text-ink-muted">
                        {count}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`Delete tag #${tag.name}? This will remove it from all entries.`)) {
                            onDeleteTag(tag.id);
                          }
                        }}
                        aria-label={`Delete tag ${tag.name}`}
                        title="Delete tag"
                        className="flex h-6 w-6 items-center justify-center rounded text-ink-muted opacity-0 transition-opacity duration-150 ease-ui hover:bg-surface hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 size={12} strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col gap-3 border-t border-line bg-surface/50 p-3">
        <div className="flex items-center gap-2.5 px-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-xs font-medium text-ink">
            {user.email[0]?.toUpperCase() || 'U'}
          </div>
          <p className="min-w-0 flex-1 truncate text-xs text-ink-secondary">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex min-h-[36px] w-full items-center justify-center gap-2 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors duration-150 ease-ui hover:border-danger/40 hover:bg-danger-soft hover:text-danger"
        >
          <LogOut size={14} strokeWidth={1.5} />
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  );
}
