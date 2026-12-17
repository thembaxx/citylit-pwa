import { BookmarkSimple, CheckCircle, CloudSun, DownloadSimple, Plus } from '@phosphor-icons/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { LANDMARKS } from '../../data/landmarks';
import type {
  LandmarkNote,
  LandmarkPassportStatus,
  LandmarkVisitDetails,
} from '../../types/citylit';
import { JournalPhotoPreview, JournalPhotoThumb } from './JournalPhotoElements';
import { VisitDetailsEditor } from './VisitDetailsEditor';

export { JournalPhotoPreview };

export function JournalTab({
  currentIndex,
  visitDetails,
  visitedAt,
  stampStatus = 'none',
  weatherSummary,
  journalEntries,
  photoTarget,
  photoCaption,
  savingPhoto,
  onChangePhotoTarget,
  onChangePhotoCaption,
  onChangeSavingPhoto,
  onSaveVisitDetails,
  onSetStampStatus,
  onExportJournal,
  onAddPhotoNote,
  onSelectLandmark,
  onClose,
  onPreviewPhoto,
}: {
  currentIndex: number;
  visitDetails: Readonly<Record<number, LandmarkVisitDetails>>;
  visitedAt: Readonly<Record<number, number>>;
  stampStatus?: LandmarkPassportStatus;
  weatherSummary?: string | null;
  journalEntries: Array<{ index: number; note: LandmarkNote }>;
  photoTarget: number;
  photoCaption: string;
  savingPhoto: boolean;
  onChangePhotoTarget: (target: number) => void;
  onChangePhotoCaption: (caption: string) => void;
  onChangeSavingPhoto: (saving: boolean) => void;
  onSaveVisitDetails: (index: number, details: LandmarkVisitDetails) => void;
  onSetStampStatus?: (index: number, next: LandmarkPassportStatus) => void;
  onExportJournal: () => void;
  onAddPhotoNote: (file: File, caption: string, index: number) => Promise<void>;
  onSelectLandmark: (index: number) => void;
  onClose: () => void;
  onPreviewPhoto: (photoId: string) => void;
}) {
  return (
    <>
      {onSetStampStatus && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[12px] font-medium text-[#f3efe6] truncate">
              {LANDMARKS[currentIndex].k}
            </div>
            <div className="text-[10.5px] text-[#a9a69e]">Explorer stamp status</div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next: LandmarkPassportStatus = stampStatus === 'visited' ? 'none' : 'visited';
                ambientAudio.playUi(next === 'visited' ? 'success' : 'toggle');
                onSetStampStatus(currentIndex, next);
              }}
              aria-pressed={stampStatus === 'visited'}
              className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1 border text-[11px] cursor-pointer ${
                stampStatus === 'visited'
                  ? 'bg-[#38c793]/20 border-[#5cd6a9]/70 text-[#7de3bc]'
                  : 'bg-white/[0.04] border-white/12 text-[#d6d1c6]'
              }`}
            >
              <CheckCircle size={12} weight={stampStatus === 'visited' ? 'fill' : 'regular'} />
              Visited
            </button>
            <button
              type="button"
              onClick={() => {
                const next: LandmarkPassportStatus =
                  stampStatus === 'wishlist' ? 'none' : 'wishlist';
                ambientAudio.playUi('toggle');
                onSetStampStatus(currentIndex, next);
              }}
              aria-pressed={stampStatus === 'wishlist'}
              className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1 border text-[11px] cursor-pointer ${
                stampStatus === 'wishlist'
                  ? 'bg-[#e8b04a]/20 border-[#e8b04a]/70 text-[#e8b04a]'
                  : 'bg-white/[0.04] border-white/12 text-[#d6d1c6]'
              }`}
            >
              <BookmarkSimple size={12} weight={stampStatus === 'wishlist' ? 'fill' : 'regular'} />
              Wishlist
            </button>
          </div>
        </section>
      )}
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
        <div className="flex flex-wrap items-center gap-2">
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
          {weatherSummary && (
            <button
              type="button"
              onClick={() => {
                ambientAudio.playUi('tab');
                const next = photoCaption.trim()
                  ? `${photoCaption.trim()} ${weatherSummary}`
                  : weatherSummary;
                onChangePhotoCaption(next.slice(0, 240));
              }}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 px-3 text-[11.5px] text-[#d6d1c6] hover:border-[#e8b04a]/50 hover:text-[#e8b04a]"
            >
              <CloudSun size={14} />
              Pin weather
            </button>
          )}
        </div>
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
