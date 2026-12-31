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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="absolute inset-0" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="entry-form-title"
        className="panel relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col border-line-strong shadow-float"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 id="entry-form-title" className="text-base font-medium text-ink">
            {entry ? 'Edit entry' : 'New entry'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close form"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors duration-150 ease-ui hover:bg-raised hover:text-ink"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-5 overflow-y-auto p-6">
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

        <div className="space-y-3 border-t border-line bg-sidebar/60 px-6 py-4">
          {error && (
            <div role="alert" className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger">
              {error}
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary min-h-[40px]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={checkingDuplicate || isSaving}
              className="btn-primary min-h-[40px]"
            >
              {(checkingDuplicate || isSaving) && <Loader2 size={14} strokeWidth={1.5} className="animate-spin" />}
              <span>
                {isSaving
                  ? (type === 'bookmark' || type === 'resource') && url.trim()
                    ? 'Saving and reading the page...'
                    : 'Saving...'
                  : entry
                    ? 'Save changes'
                    : checkingDuplicate
                      ? 'Checking duplicates...'
                      : 'Save entry'}
              </span>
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
