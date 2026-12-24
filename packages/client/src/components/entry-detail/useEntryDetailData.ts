import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { api } from '../../lib/api';
import type { Entry } from '../../lib/types';

export function useEntryDetailData(entry: Entry) {
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [activePdfUrl, setActivePdfUrl] = useState<string | null>(null);
  const [relatedEntries, setRelatedEntries] = useState<Entry[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRelatedEntries([]);
    setLoadingRelated(true);

    const fetchRelated = async () => {
      try {
        const related = await api.getRelatedEntries(entry.id);
        if (!cancelled) {
          setRelatedEntries(related);
        }
      } catch {
        // Related entries are optional secondary context
      } finally {
        if (!cancelled) {
          setLoadingRelated(false);
        }
      }
    };
    fetchRelated();

    return () => {
      cancelled = true;
    };
  }, [entry.id]);

  useEffect(() => {
    let cancelled = false;
    setSignedUrls({});
    setActivePdfUrl(null);
    setLightboxImage(null);

    const fetchSignedUrls = async () => {
      if (!entry.attachments || entry.attachments.length === 0) return;
      const urls: Record<string, string> = {};
      for (const att of entry.attachments) {
        try {
          const { data } = await supabase.storage
            .from('Knowledge-Hub')
            .createSignedUrl(att.file_path, 300);
          if (cancelled) return;
          if (data?.signedUrl) {
            urls[att.id] = data.signedUrl;
          }
        } catch {
          // Leave signed URL unset so UI keeps spinner/fallback
        }
      }
      if (cancelled) return;
      setSignedUrls(urls);

      const firstPdf = entry.attachments.find(
        (att) => att.mime_type === 'application/pdf' || att.file_name.endsWith('.pdf')
      );
      if (firstPdf && urls[firstPdf.id]) {
        setActivePdfUrl(urls[firstPdf.id]);
      }
    };

    fetchSignedUrls();

    return () => {
      cancelled = true;
    };
  }, [entry.id, entry.attachments]);

  return {
    signedUrls,
    lightboxImage,
    setLightboxImage,
    activePdfUrl,
    setActivePdfUrl,
    relatedEntries,
    loadingRelated,
  };
}
