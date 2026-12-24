import { useState, useEffect } from 'react';
import { Entry, Tag, EntryType, Collection, CreateAttachmentInput } from '../lib/types';
import { X, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { buildEntryPayload } from '../lib/entryPayload';
import { useAttachmentUpload } from './entry-form/useAttachmentUpload';
import EntryFieldsSection from './entry-form/EntryFieldsSection';
import AttachmentSection from './entry-form/AttachmentSection';
import TagPickerSection from './entry-form/TagPickerSection';
import DuplicateWarningModal from './entry-form/DuplicateWarningModal';

interface EntryFormProps {
  entry?: Entry | null;
  tags: Tag[];
  collections: Collection[];
  onSave: (data: {
    title: string;
    content: string;
    type: EntryType;
    url: string;
    tag_ids: string[];
    collection_id?: string | null;
    is_pinned?: boolean;
    attachments?: CreateAttachmentInput[];
  }) => Promise<void> | void;
  onClose: () => void;
  onCreateTag: (name: string) => Promise<Tag>;
  onOpenEntry?: (entry: Entry) => void;
}

export default function EntryForm({
  entry,
  tags,
  collections = [],
  onSave,
  onClose,
  onCreateTag,
  onOpenEntry,
}: EntryFormProps) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<EntryType>('note');
  const [content, setContent] = useState('');
  const [url, setUrl] = useState('');
  const [urlTouched, setUrlTouched] = useState(false);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [isPinned, setIsPinned] = useState(false);
  const [error, setError] = useState('');
  const [checkingDuplicate, setCheckingDuplicate] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<Entry | null>(null);

  const upload = useAttachmentUpload({ onError: setError });
  const { resetForEntry } = upload;

  useEffect(() => {
    if (entry) {
      setTitle(entry.title);
      setType(entry.type);
      setContent(entry.content || '');
      setUrl(entry.url || '');
      setUrlTouched(false);
      setSelectedTagIds(entry.tags.map((t) => t.id));
      setCollectionId(entry.collection_id || null);
      setIsPinned(entry.is_pinned || false);
    } else {
      setTitle('');
      setType('note');
      setContent('');
      setUrl('');
      setUrlTouched(false);
      setSelectedTagIds([]);
      setCollectionId(null);
      setIsPinned(false);
    }
    resetForEntry(entry);
    setError('');
  }, [entry, resetForEntry]);

  const handleToggleTag = (tagId: string) => {
    setError('');
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const executeSave = async () => {
    setError('');
    setIsSaving(true);
    try {
      const payload = buildEntryPayload({
        title,
        content,
        type,
        url,
        urlTouched,
        tag_ids: selectedTagIds,
        collection_id: collectionId,
        is_pinned: isPinned,
        existingEntry: entry,
        attachments: upload.getCompletedAttachments(),
      });
      await onSave({
        ...payload,
        content: payload.content ?? '',
        url: payload.url ?? '',
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save entry.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Title is required.');
      return;
    }

    if (type === 'bookmark' && !url.trim()) {
      setError('URL is required for bookmarks.');
      return;
    }

    if (!entry) {
      setCheckingDuplicate(true);
      try {
        const duplicate = await api.checkDuplicate(title.trim(), content.trim(), type);
        if (duplicate) {
          setDuplicateWarning(duplicate);
          setCheckingDuplicate(false);
          return;
        }
      } catch {
        // Proceed with save when duplicate check is unavailable
      } finally {
        setCheckingDuplicate(false);
      }
    }

    await executeSave();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-dark/80 backdrop-blur-sm">
      <div className="absolute inset-0 cursor-default" onClick={onClose}></div>

      <div className="glass-card w-full max-w-lg relative z-10 flex flex-col max-h-[90vh] shadow-2xl border-brand-border/60 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between p-5 border-b border-brand-border/40">
          <h2 className="text-base font-bold text-brand-textMain">
            {entry ? 'Edit Saved Knowledge' : 'Save New Knowledge'}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-brand-border/40 text-brand-textMuted hover:text-brand-textMain transition-all"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          <EntryFieldsSection
            title={title}
            type={type}
            content={content}
            url={url}
            collectionId={collectionId}
            isPinned={isPinned}
            collections={collections}
            onTitleChange={(v) => { setTitle(v); setError(''); }}
            onTypeChange={(v) => { setType(v); setError(''); }}
            onContentChange={(v) => { setContent(v); setError(''); }}
            onUrlChange={(v) => { setUrl(v); setUrlTouched(true); setError(''); }}
            onCollectionChange={(v) => { setCollectionId(v); setError(''); }}
            onPinnedChange={(v) => { setIsPinned(v); setError(''); }}
          />

          <AttachmentSection
            attachments={upload.attachments}
            uploadBatch={upload.uploadBatch}
            isDragActive={upload.isDragActive}
            onDrag={upload.handleDrag}
            onDrop={upload.handleDrop}
            onFileInputChange={upload.handleFileInputChange}
            onRemoveAttachment={upload.handleRemoveAttachment}
          />

          <TagPickerSection
            tags={tags}
            selectedTagIds={selectedTagIds}
            onToggleTag={handleToggleTag}
            onCreateTag={onCreateTag}
          />
        </form>

        <div className="p-5 border-t border-brand-border/40 bg-brand-card/25 space-y-3">
          {error && (
            <div role="alert" className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400 font-medium">
              {error}
            </div>
          )}
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-brand-border text-sm text-brand-textMuted hover:text-brand-textMain hover:bg-brand-card rounded-xl font-semibold transition-all select-none"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={checkingDuplicate || isSaving}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:pointer-events-none text-sm text-white font-semibold rounded-xl shadow-lg shadow-indigo-600/10 hover:shadow-indigo-600/20 hover:scale-[1.01] transition-all select-none flex items-center gap-1.5"
            >
              {(checkingDuplicate || isSaving) && <Loader2 size={14} className="animate-spin text-white" />}
              <span>{isSaving ? 'Saving...' : entry ? 'Save Changes' : checkingDuplicate ? 'Checking duplicates...' : 'Save Entry'}</span>
            </button>
          </div>
        </div>
      </div>

      {duplicateWarning && (
        <DuplicateWarningModal
          duplicate={duplicateWarning}
          onGoBack={() => setDuplicateWarning(null)}
          onOpenExisting={
            onOpenEntry
              ? (dup) => {
                  onOpenEntry(dup);
                  setDuplicateWarning(null);
                }
              : undefined
          }
          onCreateAnyway={() => {
            setDuplicateWarning(null);
            executeSave();
          }}
        />
      )}
    </div>
  );
}
