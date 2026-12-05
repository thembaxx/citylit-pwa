import { DownloadSimple, Plus, X } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { LANDMARKS } from '../../data/landmarks';
import { loadJournalPhoto } from '../../services/journalPhotoService';
import type { LandmarkNote, LandmarkVisitDetails } from '../../types/citylit';
import { VisitDetailsEditor } from './VisitDetailsEditor';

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

function JournalPhotoThumb({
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

export function JournalTab({
  currentIndex,
  visitDetails,
  visitedAt,
  journalEntries,
  photoTarget,
  photoCaption,
  savingPhoto,
  onChangePhotoTarget,
  onChangePhotoCaption,
  onChangeSavingPhoto,
  onSaveVisitDetails,
  onExportJournal,
  onAddPhotoNote,
  onSelectLandmark,
  onClose,
  onPreviewPhoto,
}: {
  currentIndex: number;
  visitDetails: Readonly<Record<number, LandmarkVisitDetails>>;
  visitedAt: Readonly<Record<number, number>>;
  journalEntries: Array<{ index: number; note: LandmarkNote }>;
  photoTarget: number;
  photoCaption: string;
  savingPhoto: boolean;
  onChangePhotoTarget: (target: number) => void;
  onChangePhotoCaption: (caption: string) => void;
  onChangeSavingPhoto: (saving: boolean) => void;
  onSaveVisitDetails: (index: number, details: LandmarkVisitDetails) => void;
  onExportJournal: () => void;
  onAddPhotoNote: (file: File, caption: string, index: number) => Promise<void>;
  onSelectLandmark: (index: number) => void;
  onClose: () => void;
  onPreviewPhoto: (photoId: string) => void;
}) {
  return (
    <>
      <VisitDetailsEditor
        key={currentIndex}
        index={currentIndex}
        details={visitDetails[currentIndex] ?? {}}
        onSave={onSaveVisitDetails}
      />
      <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="m-0 text-[14px] font-semibold">Field journal</h3>
            <p className="m-0 mt-1 text-[11px] text-[#a9a69e]">
              Private notes and photo memories stay on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={onExportJournal}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[11px] text-[#e8b04a]"
          >
            <DownloadSimple size={14} /> Export
          </button>
        </div>
      </section>
      <section className="rounded-xl border border-white/10 p-3">
        <h3 className="m-0 mb-2 text-[12px] font-medium">Add a photo memory</h3>
        <select
          value={photoTarget}
          onChange={(event) => onChangePhotoTarget(Number(event.target.value))}
          className="mb-2 w-full rounded-lg border border-white/15 bg-[#191a21] px-2.5 py-2 text-[12px]"
        >
          {LANDMARKS.map((landmark, index) => (
            <option key={landmark.k} value={index}>
              {landmark.k}
            </option>
          ))}
        </select>
        <input
          value={photoCaption}
          onChange={(event) => onChangePhotoCaption(event.target.value)}
          maxLength={240}
          aria-label="Photo caption"
          placeholder="Add a caption (optional)"
          className="mb-2 w-full rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-2 text-[12px]"
        />
        <label
          className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-[#e8b04a]/35 px-3 text-[12px] text-[#e8b04a] ${savingPhoto ? 'opacity-50' : ''}`}
        >
          <Plus size={15} />
          {savingPhoto ? 'Saving photo…' : 'Choose photo'}
          <input
            type="file"
            accept="image/*"
            disabled={savingPhoto}
            className="sr-only"
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              if (!file) return;
              onChangeSavingPhoto(true);
              try {
                await onAddPhotoNote(file, photoCaption.trim(), photoTarget);
                onChangePhotoCaption('');
                event.currentTarget.value = '';
              } finally {
                onChangeSavingPhoto(false);
              }
            }}
          />
        </label>
        <p className="m-0 mt-2 text-[10px] text-[#a9a69e]">
          Photos are resized before being saved on this device.
        </p>
      </section>
      {journalEntries.length === 0 ? (
        <p className="text-[12px] text-[#a9a69e]">
          Your landmark notes and photo memories will appear here.
        </p>
      ) : (
        journalEntries.map(({ index, note }) => (
          <article key={note.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectLandmark(index);
                  }}
                  className="truncate text-left text-[12px] font-semibold text-[#e8b04a]"
                >
                  {LANDMARKS[index].k}
                </button>
                <div className="mt-0.5 text-[10px] text-[#a9a69e]">
                  {note.category === 'photo'
                    ? 'Photo memory'
                    : note.category === 'history'
                      ? 'History note'
                      : 'Memory'}{' '}
                  · {new Date(note.createdAt).toLocaleDateString()}
                </div>
              </div>
              {visitedAt[index] && (
                <span className="shrink-0 text-[9px] text-[#a9a69e]">
                  Visited {new Date(visitedAt[index]).toLocaleDateString()}
                </span>
              )}
            </div>
            {note.photoId && (
              <JournalPhotoThumb
                photoId={note.photoId}
                alt={note.text || LANDMARKS[index].k}
                onOpen={() => onPreviewPhoto(note.photoId!)}
              />
            )}
            <p className="mb-0 mt-2 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-[#e9e4d9]">
              {note.text}
            </p>
          </article>
        ))
      )}
    </>
  );
}
