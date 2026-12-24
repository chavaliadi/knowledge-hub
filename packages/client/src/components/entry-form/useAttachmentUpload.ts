import { useState, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { validateUploadFiles } from '../../lib/uploadValidation';
import type { CreateAttachmentInput, Entry } from '../../lib/types';

export interface FormAttachment {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  status: 'uploading' | 'completed' | 'failed';
  file_path?: string;
}

export interface UploadBatchState {
  current: number;
  total: number;
}

interface UseAttachmentUploadOptions {
  onError: (message: string) => void;
}

export function useAttachmentUpload({ onError }: UseAttachmentUploadOptions) {
  const [attachments, setAttachments] = useState<FormAttachment[]>([]);
  const [uploadBatch, setUploadBatch] = useState<UploadBatchState | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);

  const resetForEntry = useCallback((entry?: Entry | null) => {
    if (entry?.attachments) {
      setAttachments(
        entry.attachments.map((att) => ({
          id: att.id,
          name: att.file_name,
          size: att.file_size,
          mimeType: att.mime_type,
          status: 'completed',
          file_path: att.file_path,
        }))
      );
    } else {
      setAttachments([]);
    }
    setUploadBatch(null);
  }, []);

  const handleFiles = async (files: File[]) => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) {
      onError('You must be logged in to upload files.');
      return;
    }

    const { validFiles, errors } = validateUploadFiles(files);
    if (errors.length > 0) {
      onError(errors.join(' '));
    }
    if (validFiles.length === 0) return;

    const total = validFiles.length;
    setUploadBatch({ current: 1, total });

    for (let i = 0; i < validFiles.length; i++) {
      const file = validFiles[i];
      setUploadBatch({ current: i + 1, total });

      const fileId = Math.random().toString(36).substring(7);
      const newAtt: FormAttachment = {
        id: fileId,
        name: file.name,
        size: file.size,
        mimeType: file.type,
        status: 'uploading',
      };
      setAttachments((prev) => [...prev, newAtt]);

      try {
        const fileExt = file.name.split('.').pop();
        const uniqueFileName = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${fileExt}`;
        const filePath = `${userId}/${uniqueFileName}`;

        const { data, error: uploadError } = await supabase.storage
          .from('Knowledge-Hub')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
          });

        if (uploadError) {
          throw uploadError;
        }

        setAttachments((prev) =>
          prev.map((att) =>
            att.id === fileId ? { ...att, status: 'completed', file_path: data.path } : att
          )
        );
      } catch (err: unknown) {
        console.error('File upload failed:', err);
        setAttachments((prev) =>
          prev.map((att) => (att.id === fileId ? { ...att, status: 'failed' } : att))
        );
      }
    }

    setUploadBatch(null);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setIsDragActive(true);
    } else if (e.type === 'dragleave') {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFiles(Array.from(e.target.files));
    }
  };

  const handleRemoveAttachment = (id: string) => {
    onError('');
    setAttachments((prev) => prev.filter((att) => att.id !== id));
  };

  const getCompletedAttachments = (): CreateAttachmentInput[] =>
    attachments
      .filter((att) => att.status === 'completed' && att.file_path)
      .map((att) => ({
        file_name: att.name,
        file_size: att.size,
        mime_type: att.mimeType,
        file_path: att.file_path!,
      }));

  return {
    attachments,
    uploadBatch,
    isDragActive,
    resetForEntry,
    handleDrag,
    handleDrop,
    handleFileInputChange,
    handleRemoveAttachment,
    getCompletedAttachments,
  };
}
