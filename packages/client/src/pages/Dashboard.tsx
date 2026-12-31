import { useState, useEffect, useCallback } from 'react';
import { Entry, Tag, EntryType, Collection, CreateAttachmentInput } from '../lib/types';
import { api } from '../lib/api';
import Sidebar from '../components/Sidebar';
import TypeFilter from '../components/TypeFilter';
import SearchBar from '../components/SearchBar';
import EntryCard from '../components/EntryCard';
import EntryForm from '../components/EntryForm';
import EntryDetail from '../components/EntryDetail';
import ChatPanel from '../components/ChatPanel';
import IntelligenceDashboard from './IntelligenceDashboard';
import GraphView from './GraphView';
import { Plus, X, BookOpen, Filter, ArrowUpDown, Menu, Network, Check } from 'lucide-react';

type SortOrder = 'newest' | 'oldest' | 'az' | 'za';

interface DashboardProps {
  user: { email: string };
  onLogout: () => void;
}

const SORT_OPTIONS: { value: SortOrder; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'az',     label: 'A → Z'  },
  { value: 'za',     label: 'Z → A'  },
];

function sortEntries(entries: Entry[], order: SortOrder): Entry[] {
  return [...entries].sort((a, b) => {
    if (a.is_pinned && !b.is_pinned) return -1;
    if (!a.is_pinned && b.is_pinned) return 1;
    switch (order) {
      case 'newest': return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      case 'oldest': return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      case 'az':     return a.title.localeCompare(b.title);
      case 'za':     return b.title.localeCompare(a.title);
    }
  });
}

export default function Dashboard({ user, onLogout }: DashboardProps) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);

  // Filter states
  const [selectedType, setSelectedType] = useState<EntryType | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<'all' | 'favorites' | 'intelligence' | 'graph'>('all');
  const [aiSearch, setAiSearch] = useState(false);

  // Sort
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [showSortMenu, setShowSortMenu] = useState(false);

  // Form states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);

  // Detail view state
  const [detailEntry, setDetailEntry] = useState<Entry | null>(null);

  // Mobile sidebar state
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Fetch / filter data
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const fetchedTags = await api.getTags();
      setTags(fetchedTags);

      const fetchedCols = await api.getCollections();
      setCollections(fetchedCols);

      const resolvedTag = fetchedTags.find((t) => t.name === activeTag);
      const fetchedEntries = await api.searchEntries(
        searchQuery,
        selectedType === 'all' ? undefined : selectedType,
        resolvedTag?.id,
        activeCollectionId || undefined,
        aiSearch
      );

      const filtered = activeFilter === 'favorites'
        ? fetchedEntries.filter((e) => e.is_favorite)
        : fetchedEntries;

      setEntries(sortEntries(filtered, sortOrder));
    } catch {
      // Leave current entries list unchanged on transient load failure
    } finally {
      setLoading(false);
    }
  }, [searchQuery, selectedType, activeTag, activeFilter, sortOrder, activeCollectionId, aiSearch]);

  useEffect(() => { loadData(); }, [loadData]);

  // Unfiltered counts for sidebar & TypeFilter
  const [allRawEntries, setAllRawEntries] = useState<Entry[]>([]);
  const loadCounts = useCallback(async () => {
    try { setAllRawEntries(await api.searchEntries('')); } catch {}
  }, []);
  useEffect(() => { loadCounts(); }, [entries, loadCounts]);

  const counts: Record<EntryType | 'all', number> = {
    all:      allRawEntries.length,
    note:     allRawEntries.filter((e) => e.type === 'note').length,
    bookmark: allRawEntries.filter((e) => e.type === 'bookmark').length,
    snippet:  allRawEntries.filter((e) => e.type === 'snippet').length,
    idea:     allRawEntries.filter((e) => e.type === 'idea').length,
    resource: allRawEntries.filter((e) => e.type === 'resource').length,
  };

  // Tag management
  const handleCreateTag = async (name: string): Promise<Tag> => {
    const created = await api.createTag(name);
    setTags(await api.getTags());
    return created;
  };

  const handleDeleteTag = async (id: string) => {
    await api.deleteTag(id);
    if (activeTag) {
      const remaining = await api.getTags();
      if (!remaining.some((t) => t.name === activeTag)) setActiveTag(null);
    }
    loadData();
  };

  // Collection management
  const handleCreateCollection = async (name: string) => {
    try {
      await api.createCollection(name);
      const fetchedCols = await api.getCollections();
      setCollections(fetchedCols);
    } catch {
      // Keep existing collections list unchanged
    }
  };

  const handleDeleteCollection = async (id: string) => {
    try {
      await api.deleteCollection(id);
      if (activeCollectionId === id) {
        setActiveCollectionId(null);
      }
      const fetchedCols = await api.getCollections();
      setCollections(fetchedCols);
      loadData();
    } catch {
      // Keep existing collections list unchanged
    }
  };

  // Entry CRUD
  const handleSaveEntry = async (input: { 
    title: string; 
    content: string; 
    type: EntryType; 
    url: string; 
    tag_ids: string[];
    collection_id?: string | null;
    is_pinned?: boolean;
    attachments?: CreateAttachmentInput[];
  }) => {
    if (editingEntry) {
      await api.updateEntry(editingEntry.id, input);
    } else {
      await api.createEntry(input);
    }
    setIsFormOpen(false);
    setEditingEntry(null);
    loadData();
  };

  const handleDeleteEntry = async (id: string) => {
    await api.deleteEntry(id);
    loadData();
  };

  const handleToggleFavorite = async (id: string) => {
    await api.toggleFavorite(id);
    // Update the detailEntry in place if it's open
    setDetailEntry((prev) => prev?.id === id ? { ...prev, is_favorite: !prev.is_favorite } : prev);
    loadData();
  };

  const handleTogglePin = async (id: string) => {
    try {
      await api.togglePin(id);
      // Update the detailEntry in place if it's open
      setDetailEntry((prev) => prev?.id === id ? { ...prev, is_pinned: !prev.is_pinned } : prev);
      loadData();
    } catch {
      // Keep existing pin state unchanged
    }
  };

  const handleEditClick = (entry: Entry) => {
    setEditingEntry(entry);
    setIsFormOpen(true);
  };

  const clearAllFilters = () => {
    setSelectedType('all');
    setSearchQuery('');
    setActiveTag(null);
    setActiveCollectionId(null);
    setActiveFilter('all');
    setAiSearch(false);
  };

  const handleSelectTag = (tagName: string | null) => {
    setActiveTag(tagName);
    setActiveCollectionId(null);
  };

  const handleSelectCollection = (collectionId: string | null) => {
    setActiveCollectionId(collectionId);
    setActiveTag(null);
  };

  const activeSortLabel = SORT_OPTIONS.find((o) => o.value === sortOrder)?.label ?? 'Sort';

  return (
    <div className="flex h-screen overflow-hidden bg-canvas">

      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <div
        className={`
          fixed inset-y-0 left-0 z-40 w-72 md:static md:w-64 md:flex md:flex-col
          transition-transform duration-200 ease-ui
          ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
      >
        <Sidebar
          user={user}
          onLogout={onLogout}
          tags={tags}
          collections={collections}
          entries={allRawEntries}
          activeTag={activeTag}
          activeCollectionId={activeCollectionId}
          onSelectTag={(t) => { handleSelectTag(t); setIsSidebarOpen(false); }}
          onSelectCollection={(c) => { handleSelectCollection(c); setIsSidebarOpen(false); }}
          onCreateTag={handleCreateTag}
          onCreateCollection={handleCreateCollection}
          onDeleteTag={handleDeleteTag}
          onDeleteCollection={handleDeleteCollection}
          activeFilter={activeFilter}
          onSelectFilter={(f) => { setActiveFilter(f); setIsSidebarOpen(false); }}
        />
      </div>

      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {activeFilter === 'intelligence' ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-sidebar px-4 md:hidden">
              <button
                type="button"
                aria-label="Open menu"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-ink-secondary transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
                onClick={() => setIsSidebarOpen(true)}
              >
                <Menu size={16} strokeWidth={1.5} />
              </button>
              <h2 className="text-sm font-medium text-ink">Intelligence</h2>
            </div>
            <div className="flex-1 overflow-y-auto">
              <IntelligenceDashboard />
            </div>
          </div>
        ) : activeFilter === 'graph' ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-sidebar px-4 md:hidden">
              <button
                type="button"
                aria-label="Open menu"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-line text-ink-secondary transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
                onClick={() => setIsSidebarOpen(true)}
              >
                <Menu size={16} strokeWidth={1.5} />
              </button>
              <h2 className="flex items-center gap-2 text-sm font-medium text-ink">
                <Network size={16} strokeWidth={1.5} className="text-accent-text" />
                <span>Concept graph</span>
              </h2>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <GraphView onViewEntry={(id) => {
                const entry = allRawEntries.find((e) => e.id === id);
                if (entry) {
                  setDetailEntry(entry);
                }
              }} />
            </div>
          </div>
        ) : (
          <>
            <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas px-4 md:px-6">
              <button
                type="button"
                aria-label="Open menu"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line text-ink-secondary transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink md:hidden"
                onClick={() => setIsSidebarOpen(true)}
              >
                <Menu size={16} strokeWidth={1.5} />
              </button>

              <div className="max-w-lg flex-1">
                <SearchBar
                  value={searchQuery}
                  onChange={setSearchQuery}
                  aiSearch={aiSearch}
                  onAiToggle={setAiSearch}
                />
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowSortMenu((v) => !v)}
                  aria-label="Sort entries"
                  aria-expanded={showSortMenu}
                  className="btn-secondary hidden min-h-[40px] shrink-0 sm:inline-flex"
                >
                  <ArrowUpDown size={16} strokeWidth={1.5} />
                  <span className="hidden md:inline">{activeSortLabel}</span>
                </button>
                {showSortMenu && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setShowSortMenu(false)} />
                    <div className="absolute right-0 top-full z-20 mt-2 w-40 overflow-hidden rounded-xl border border-line-strong bg-surface py-1 shadow-float">
                      {SORT_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => { setSortOrder(opt.value); setShowSortMenu(false); }}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors duration-150 ease-ui ${
                            sortOrder === opt.value
                              ? 'bg-raised text-ink font-medium'
                              : 'text-ink-secondary hover:bg-raised/60 hover:text-ink'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {sortOrder === opt.value && <Check size={14} strokeWidth={1.5} className="text-accent-text" />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => { setEditingEntry(null); setIsFormOpen(true); }}
                className="btn-primary min-h-[40px] shrink-0"
              >
                <Plus size={16} strokeWidth={1.5} />
                <span className="hidden sm:inline">New entry</span>
                <span className="sm:hidden">New</span>
              </button>
            </header>

            <div className="flex-1 space-y-6 overflow-y-auto p-4 md:p-6">

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-xl font-medium tracking-tight text-ink">
                    {activeFilter === 'favorites'
                      ? 'Favorites'
                      : activeTag
                        ? `#${activeTag}`
                        : activeCollectionId
                          ? collections.find((c) => c.id === activeCollectionId)?.name || 'Collection'
                          : 'All entries'}
                  </h2>
                  {(selectedType !== 'all' || searchQuery || activeTag || activeFilter !== 'all' || activeCollectionId || aiSearch) && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent-text hover:underline"
                    >
                      <X size={14} strokeWidth={1.5} />
                      <span>Clear filters</span>
                    </button>
                  )}
                </div>

                <TypeFilter selectedType={selectedType} onSelectType={setSelectedType} counts={counts} />
              </div>

              {(activeTag || selectedType !== 'all' || activeFilter === 'favorites' || activeCollectionId || (aiSearch && searchQuery)) && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface/60 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 text-ink-muted">
                    <Filter size={14} strokeWidth={1.5} />
                    <span>Filters</span>
                  </span>
                  {activeFilter === 'favorites' && (
                    <span className="rounded border border-line bg-raised px-2 py-0.5 text-ink-secondary">
                      Favorites
                    </span>
                  )}
                  {selectedType !== 'all' && (
                    <span className="rounded border border-line bg-raised px-2 py-0.5 capitalize text-ink-secondary">
                      Type: {selectedType}
                    </span>
                  )}
                  {activeTag && (
                    <span className="rounded border border-line bg-raised px-2 py-0.5 font-mono text-ink-secondary">
                      #{activeTag}
                    </span>
                  )}
                  {activeCollectionId && (
                    <span className="rounded border border-line bg-raised px-2 py-0.5 text-ink-secondary">
                      Collection: {collections.find((c) => c.id === activeCollectionId)?.name || 'Folder'}
                    </span>
                  )}
                  {aiSearch && searchQuery && (
                    <span className="rounded border border-accent/40 bg-accent-soft px-2 py-0.5 text-accent-text">
                      Semantic: &ldquo;{searchQuery}&rdquo;
                    </span>
                  )}
                </div>
              )}

              {loading ? (
                <div className="flex flex-col items-center justify-center py-20 text-ink-muted">
                  <div className="mb-3 h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-accent-text" />
                  <p className="text-sm">Loading entries...</p>
                </div>
              ) : entries.length === 0 ? (
                <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-xl border border-line bg-surface px-6 py-16 text-center">
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-raised text-ink-muted">
                    <BookOpen size={20} strokeWidth={1.5} />
                  </div>
                  <h3 className="mb-1.5 text-base font-medium text-ink">No entries found</h3>
                  <p className="mb-6 text-sm leading-relaxed text-ink-secondary">
                    {searchQuery
                      ? `No entries match "${searchQuery}". Try a different search or clear your filters.`
                      : 'Add a note, bookmark, snippet, idea, or resource to start building your library.'}
                  </p>
                  {!searchQuery && (
                    <button
                      type="button"
                      onClick={() => { setEditingEntry(null); setIsFormOpen(true); }}
                      className="btn-primary min-h-[40px]"
                    >
                      New entry
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {entries.map((entry) => (
                    <EntryCard
                      key={entry.id}
                      entry={entry}
                      onViewDetail={setDetailEntry}
                      onEdit={handleEditClick}
                      onDelete={handleDeleteEntry}
                      onToggleFavorite={handleToggleFavorite}
                      onTogglePin={handleTogglePin}
                      onTagClick={handleSelectTag}
                    />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Entry Detail Modal */}
      {detailEntry && (
        <EntryDetail
          entry={detailEntry}
          onClose={() => setDetailEntry(null)}
          onEdit={handleEditClick}
          onDelete={handleDeleteEntry}
          onToggleFavorite={handleToggleFavorite}
          onTagClick={handleSelectTag}
          onViewRelated={setDetailEntry}
        />
      )}

      {/* Entry Form Modal */}
      {isFormOpen && (
        <EntryForm
          entry={editingEntry}
          tags={tags}
          collections={collections}
          onSave={handleSaveEntry}
          onClose={() => { setIsFormOpen(false); setEditingEntry(null); }}
          onCreateTag={handleCreateTag}
          onOpenEntry={(entry) => {
            setIsFormOpen(false);
            setEditingEntry(null);
            setDetailEntry(entry);
          }}
        />
      )}

      {/* Floating AI Chat Assistant */}
      <ChatPanel onViewEntry={setDetailEntry} />
    </div>
  );
}
