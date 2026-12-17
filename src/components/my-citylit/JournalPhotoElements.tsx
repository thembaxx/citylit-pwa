import { X } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { loadJournalPhoto } from '../../services/journalPhotoService';

function useJournalPhotoUrl(photoId: string | null): string | null {
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    if (!photoId) return;
    let cancelled = false;
    let created: string | null = null;
    void loadJournalPhoto(photoId)
      .then((blob) => {
        if (!blob || cancelled) return;
        created = URL.createObjectURL(blob);
        setLoaded({ id: photoId, url: created });
      })
      .catch(() => {
        // Missing photos should not break the journal entry.
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [photoId]);
  return photoId !== null && loaded?.id === photoId ? loaded.url : null;
}

export function JournalPhotoThumb({
  photoId,
  alt,
  onOpen,
}: {
  photoId: string;
  alt: string;
  onOpen: () => void;
}) {
  const url = useJournalPhotoUrl(photoId);
  if (!url) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mt-2 block w-full overflow-hidden rounded-lg bg-black/20 text-left"
    >
      <img src={url} alt={alt} className="max-h-52 w-full object-cover" loading="lazy" />
    </button>
  );
}

export function JournalPhotoPreview({
  photoId,
  alt,
  onClose,
}: {
  photoId: string;
  alt: string;
  onClose: () => void;
}) {
  const url = useJournalPhotoUrl(photoId);
  if (!url) return null;
  return (
    <div className="absolute inset-0 z-20">
      <button
        type="button"
        aria-label="Close photo preview"
        onClick={onClose}
        className="absolute inset-0 grid cursor-zoom-out place-items-center bg-black/85 p-4"
      >
        <img src={url} alt={alt} className="max-h-full max-w-full rounded-xl object-contain" />
      </button>
      <button
        type="button"
        aria-label="Close photo preview"
        onClick={onClose}
        className="absolute right-5 top-5 w-10 h-10 rounded-full border border-white/20 bg-black/50 grid place-items-center"
      >
        <X size={18} />
      </button>
    </div>
  );
}
