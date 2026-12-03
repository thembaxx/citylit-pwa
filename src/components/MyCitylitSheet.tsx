import {
  ArrowDown,
  ArrowUp,
  CalendarDots,
  Check,
  Compass,
  DownloadSimple,
  FloppyDisk,
  MapPin,
  Path,
  Plus,
  ShareNetwork,
  Sparkle,
  Trash,
  X,
} from '@phosphor-icons/react';
import { useEffect, useMemo, useState } from 'react';
import { LANDMARKS } from '../data/landmarks';
import { LANDMARK_DETAILS } from '../data/landmarkDetails';
import { getBestMonths } from '../data/weatherData';
import { haversineKm } from '../data/routes';
import { loadJournalPhoto } from '../services/journalPhotoService';
import {
  encodeSharedCollection,
  optimizeItinerary,
  recommendNextLandmarks,
  type LandmarkCollection,
} from '../lib/tripPlanning';
import type { LandmarkNote, LandmarkVisitDetails } from '../types/citylit';
import { Sheet } from './ui/Sheet';
import { PillNavigation, type PillOption } from './ui/PillNavigation';

export type MyCitylitTab = 'plan' | 'journal' | 'collections';

interface MyCitylitSheetProps {
  open: boolean;
  initialTab: MyCitylitTab;
  onTabChange: (tab: MyCitylitTab) => void;
  currentIndex: number;
  itinerary: readonly number[];
  visited: ReadonlySet<number>;
  visitedAt: Readonly<Record<number, number>>;
  visitDetails: Readonly<Record<number, LandmarkVisitDetails>>;
  favorites: ReadonlySet<number>;
  notesByLandmark: Readonly<Record<number, readonly LandmarkNote[]>>;
  collections: readonly LandmarkCollection[];
  reducedMotion?: boolean;
  onClose: () => void;
  onSelectLandmark: (index: number) => void;
  onAddStop: (index: number) => void;
  onRemoveStop: (index: number) => void;
  onMoveStop: (from: number, to: number) => void;
  onSetItinerary: (indices: number[]) => void;
  onSaveCollection: (name: string, indices: number[]) => void;
  onSaveVisitDetails: (index: number, details: LandmarkVisitDetails) => void;
  onDeleteCollection: (id: string) => void;
  onUseCollection: (indices: number[]) => void;
  onAddPhotoNote: (file: File, caption: string, index: number) => Promise<void>;
  onShare: (url: string, title: string) => Promise<void>;
  onToast: (text: string) => void;
}

const TABS: PillOption<MyCitylitTab>[] = [
  {
    value: 'plan',
    label: (
      <span className="inline-flex items-center gap-1">
        <Path size={13} />
        Plan
      </span>
    ),
  },
  {
    value: 'journal',
    label: (
      <span className="inline-flex items-center gap-1">
        <CalendarDots size={13} />
        Journal
      </span>
    ),
  },
  {
    value: 'collections',
    label: (
      <span className="inline-flex items-center gap-1">
        <FloppyDisk size={13} />
        Collections
      </span>
    ),
  },
];

function kmForItinerary(indices: readonly number[]): number {
  return indices
    .slice(1)
    .reduce(
      (sum, index, i) => sum + haversineKm(LANDMARKS[indices[i]].coords, LANDMARKS[index].coords),
      0
    );
}

function downloadJson(name: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function VisitDetailsEditor({
  index,
  details,
  onSave,
}: {
  index: number;
  details: LandmarkVisitDetails;
  onSave: (index: number, details: LandmarkVisitDetails) => void;
}) {
  const [hours, setHours] = useState(details.openingHours ?? '');
  const [access, setAccess] = useState(details.accessNotes ?? '');
  const [officialUrl, setOfficialUrl] = useState(details.officialUrl ?? '');
  return (
    <form
      className="rounded-xl border border-white/10 p-3 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        const url = officialUrl.trim();
        if (url && !/^https:\/\//i.test(url)) return;
        onSave(index, {
          openingHours: hours.trim() || undefined,
          accessNotes: access.trim() || undefined,
          officialUrl: url || undefined,
          verifiedAt: hours.trim() || access.trim() || url ? Date.now() : undefined,
        });
      }}
    >
      <div>
        <h3 className="m-0 text-[12px] font-semibold">Visit details · {LANDMARKS[index].k}</h3>
        <p className="m-0 mt-1 text-[10px] text-[#a9a69e]">
          Add details you verify with the venue. Citylit doesn’t supply current hours or
          accessibility status.
        </p>
      </div>
      <input
        value={hours}
        onChange={(event) => setHours(event.target.value)}
        maxLength={240}
        placeholder="Opening hours (verified by you)"
        aria-label="Verified opening hours"
        className="w-full rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-2 text-[11px]"
      />
      <textarea
        value={access}
        onChange={(event) => setAccess(event.target.value)}
        maxLength={500}
        rows={2}
        placeholder="Access and accessibility notes"
        aria-label="Visit access notes"
        className="w-full resize-y rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-2 text-[11px]"
      />
      <div className="flex gap-2">
        <input
          type="url"
          value={officialUrl}
          onChange={(event) => setOfficialUrl(event.target.value)}
          placeholder="Official venue URL (https://…)"
          aria-label="Official venue URL"
          className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-2 text-[11px]"
        />
        <button
          type="submit"
          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-[#e8b04a]/35 px-3 text-[10px] text-[#e8b04a]"
        >
          <Check size={13} />
          Save
        </button>
      </div>
      {details.officialUrl && (
        <a
          href={details.officialUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[10px] text-[#e8b04a] underline underline-offset-2"
        >
          Open official venue site
        </a>
      )}
      {details.verifiedAt && (
        <p className="m-0 text-[9px] text-[#a9a69e]">
          Your details saved {new Date(details.verifiedAt).toLocaleDateString()}
        </p>
      )}
    </form>
  );
}

/**
 * Journal photo blobs are converted to object URLs inside an effect so the URL
 * is revoked when the photo id changes or the sheet unmounts.
 */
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
        // A missing photo should not break the journal entry.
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

function JournalPhotoPreview({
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
export function MyCitylitSheet({
  open,
  initialTab,
  onTabChange,
  currentIndex,
  itinerary,
  visited,
  visitedAt,
  visitDetails,
  favorites,
  notesByLandmark,
  collections,
  reducedMotion = false,
  onClose,
  onSelectLandmark,
  onAddStop,
  onRemoveStop,
  onMoveStop,
  onSetItinerary,
  onSaveCollection,
  onSaveVisitDetails,
  onDeleteCollection,
  onUseCollection,
  onAddPhotoNote,
  onShare,
  onToast,
}: MyCitylitSheetProps) {
  const [search, setSearch] = useState('');
  const [collectionName, setCollectionName] = useState('');
  const [collectionSearch, setCollectionSearch] = useState('');
  const [collectionSelection, setCollectionSelection] = useState<number[]>(() => [...itinerary]);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoTarget, setPhotoTarget] = useState(currentIndex);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [previewPhotoId, setPreviewPhotoId] = useState<string | null>(null);

  const recommendations = useMemo(
    () => recommendNextLandmarks(currentIndex, visited, favorites, 4),
    [currentIndex, visited, favorites]
  );
  const matches = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const taken = new Set(itinerary);
    return LANDMARKS.map((landmark, index) => ({ landmark, index }))
      .filter(
        ({ landmark, index }) =>
          !taken.has(index) &&
          (!query ||
            `${landmark.k} ${landmark.c} ${landmark.tags.join(' ')}`
              .toLocaleLowerCase()
              .includes(query))
      )
      .slice(0, 7);
  }, [search, itinerary]);
  const journalEntries = useMemo(
    () =>
      Object.entries(notesByLandmark)
        .flatMap(([rawIndex, notes]) => notes.map((note) => ({ index: Number(rawIndex), note })))
        .sort((a, b) => b.note.createdAt - a.note.createdAt),
    [notesByLandmark]
  );
  const collectionChoices = useMemo(() => {
    const query = collectionSearch.trim().toLocaleLowerCase();
    const selected = new Set(collectionSelection);
    return LANDMARKS.map((landmark, index) => ({ landmark, index })).filter(
      ({ landmark, index }) =>
        !query ||
        selected.has(index) ||
        `${landmark.k} ${landmark.c} ${landmark.tags.join(' ')}`.toLocaleLowerCase().includes(query)
    );
  }, [collectionSearch, collectionSelection]);
  const collectionSelectionSet = useMemo(() => new Set(collectionSelection), [collectionSelection]);

  const exportJournal = async () => {
    const entries = await Promise.all(
      journalEntries.map(async ({ index, note }) => {
        let photoDataUrl: string | undefined;
        if (note.photoId) {
          const blob = await loadJournalPhoto(note.photoId).catch(() => null);
          if (blob) {
            photoDataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                typeof reader.result === 'string'
                  ? resolve(reader.result)
                  : reject(new Error('Unable to export journal photo'));
              reader.onerror = () =>
                reject(reader.error ?? new Error('Unable to export journal photo'));
              reader.readAsDataURL(blob);
            });
          }
        }
        return {
          landmark: LANDMARKS[index]?.k,
          coordinates: LANDMARKS[index]?.coords,
          visitedAt: visitedAt[index] ? new Date(visitedAt[index]).toISOString() : null,
          note: {
            ...note,
            photoId: undefined,
            ...(photoDataUrl ? { photoDataUrl } : {}),
            createdAt: new Date(note.createdAt).toISOString(),
          },
        };
      })
    );
    downloadJson('citylit-journal.json', {
      exportedAt: new Date().toISOString(),
      visits: [...visited].map((index) => ({
        landmark: LANDMARKS[index]?.k,
        visitedAt: visitedAt[index] ?? null,
      })),
      entries,
    });
    onToast('Journal and photo memories exported as JSON');
  };

  const downloadTripPack = async () => {
    const stops = itinerary.length ? itinerary : [currentIndex];
    const packedStops = await Promise.all(
      stops.map(async (index, order) => {
        const notes = await Promise.all(
          (notesByLandmark[index] ?? []).map(async (note) => {
            if (!note.photoId) return note;
            const photo = await loadJournalPhoto(note.photoId).catch(() => null);
            if (!photo) return note;
            const photoDataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                typeof reader.result === 'string'
                  ? resolve(reader.result)
                  : reject(new Error('Unable to include photo'));
              reader.onerror = () => reject(reader.error ?? new Error('Unable to include photo'));
              reader.readAsDataURL(photo);
            });
            return { ...note, photoId: undefined, photoDataUrl };
          })
        );
        return {
          order: order + 1,
          name: LANDMARKS[index].k,
          location: LANDMARKS[index].c,
          coordinates: LANDMARKS[index].coords,
          description: LANDMARKS[index].f,
          tags: LANDMARKS[index].tags,
          bestMonths: getBestMonths(index),
          details: LANDMARK_DETAILS[LANDMARKS[index].k] ?? null,
          visitDetails: visitDetails[index] ?? null,
          visitDetailsReminder: 'User-entered details; verify with the venue before travel.',
          notes,
          mapUrl: `https://www.openstreetmap.org/?mlat=${LANDMARKS[index].coords[0]}&mlon=${LANDMARKS[index].coords[1]}#map=12/${LANDMARKS[index].coords[0]}/${LANDMARKS[index].coords[1]}`,
        };
      })
    );
    downloadJson('citylit-offline-trip.json', {
      version: 1,
      exportedAt: new Date().toISOString(),
      title: 'Citylit offline trip guide',
      note: 'This file contains the bundled guide text and your notes for these stops. Opening hours and accessibility details are not supplied by Citylit; verify these with each venue before travelling.',
      stops: packedStops,
    });
    onToast(`${stops.length} stop${stops.length === 1 ? '' : 's'} exported for offline use`);
  };

  const shareCollection = async (name: string, indices: readonly number[]) => {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('collection', encodeSharedCollection({ name, indices: [...indices] }));
    await onShare(url.toString(), name);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      side="bottom"
      reducedMotion={reducedMotion}
      label="My Citylit"
      bottomHeightClass="h-[88%]"
      className="px-4 pt-1 pb-[calc(14px+env(safe-area-inset-bottom,0px))]"
    >
      <div className="flex items-start justify-between gap-3 px-1 pt-2 pb-3">
        <div>
          <div className="text-[10px] uppercase tracking-[0.16em] text-[#e8b04a]">
            Your field guide
          </div>
          <h2 className="m-0 mt-0.5 font-serif-display italic text-[26px] text-[#f3efe6]">
            My Citylit
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close My Citylit"
          className="w-9 h-9 rounded-full grid place-items-center border border-white/15 bg-white/[0.06] text-[#f3efe6]"
        >
          <X size={17} />
        </button>
      </div>
      <div className="pb-3">
        <PillNavigation
          options={TABS}
          value={initialTab}
          onChange={(value) => {
            const nextTab = value as MyCitylitTab;
            onTabChange(nextTab);
            if (nextTab === 'collections' && collectionSelection.length === 0) {
              setCollectionSelection([...itinerary]);
            }
          }}
          layoutId="my-citylit-tab"
          reducedMotion={reducedMotion}
          compact
          className="w-full"
        />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-1 pb-3 space-y-4">
        {initialTab === 'plan' && (
          <>
            <section className="rounded-2xl border border-[#e8b04a]/25 bg-[#e8b04a]/[0.06] p-4">
              {!itinerary.includes(currentIndex) && (
                <button
                  type="button"
                  onClick={() => onAddStop(currentIndex)}
                  className="mb-3 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#e8b04a]/35 px-3 text-[11px] text-[#e8b04a]"
                >
                  <Plus size={14} />
                  Add {LANDMARKS[currentIndex].k} to your day
                </button>
              )}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="m-0 text-[14px] font-semibold text-[#f3efe6]">
                    Day out itinerary
                  </h3>
                  <p className="m-0 mt-1 text-[12px] text-[#a9a69e]">
                    {itinerary.length} stop{itinerary.length === 1 ? '' : 's'} ·{' '}
                    {Math.round(kmForItinerary(itinerary))} km direct distance
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void downloadTripPack()}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-[#e8b04a]/40 px-3 py-2 text-[11px] text-[#e8b04a]"
                >
                  <DownloadSimple size={14} /> Offline guide
                </button>
              </div>
              {itinerary.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {itinerary.length > 2 && (
                    <button
                      type="button"
                      onClick={() => onSetItinerary(optimizeItinerary(itinerary))}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[11px] text-[#e9e4d9]"
                    >
                      <Compass size={14} /> Order by proximity
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void shareCollection('My day out', itinerary)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[11px] text-[#e9e4d9]"
                  >
                    <ShareNetwork size={14} /> Share plan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectLandmark(itinerary[0]);
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#e8b04a]/35 px-3 text-[11px] text-[#e8b04a]"
                  >
                    Start itinerary
                  </button>
                </div>
              )}
              {itinerary.includes(currentIndex) &&
                itinerary.indexOf(currentIndex) < itinerary.length - 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectLandmark(itinerary[itinerary.indexOf(currentIndex) + 1]);
                    }}
                    className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#e8b04a] px-3 text-[11px] font-medium text-[#1a1405]"
                  >
                    Continue to stop {itinerary.indexOf(currentIndex) + 2}
                  </button>
                )}
              {itinerary.length === 0 ? (
                <p className="mb-0 text-[12px] text-[#a9a69e]">
                  Add stops below to build your personal route. Distances are straight-line
                  estimates, not driving directions.
                </p>
              ) : (
                <ol className="mt-3 mb-0 space-y-2 p-0 list-none">
                  {itinerary.map((index, position) => (
                    <li
                      key={`${index}-${position}`}
                      className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/10 p-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectLandmark(index);
                        }}
                        className="flex-1 min-w-0 text-left"
                      >
                        <span className="mr-2 text-[10px] font-mono text-[#e8b04a]">
                          {String(position + 1).padStart(2, '0')}
                        </span>
                        <span className="text-[12px] font-medium text-[#f3efe6]">
                          {LANDMARKS[index].k}
                        </span>
                        <span className="block pl-7 text-[10px] text-[#a9a69e]">
                          {LANDMARKS[index].c}
                        </span>
                      </button>
                      <div className="flex items-center">
                        <button
                          type="button"
                          disabled={position === 0}
                          onClick={() => onMoveStop(position, position - 1)}
                          aria-label="Move stop up"
                          className="w-8 h-8 disabled:opacity-30"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={position === itinerary.length - 1}
                          onClick={() => onMoveStop(position, position + 1)}
                          aria-label="Move stop down"
                          className="w-8 h-8 disabled:opacity-30"
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveStop(index)}
                          aria-label={`Remove ${LANDMARKS[index].k}`}
                          className="w-8 h-8 text-[#ff9aa5]"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section>
              <h3 className="m-0 mb-2 inline-flex items-center gap-2 text-[12px] font-semibold text-[#f3efe6]">
                <Sparkle size={14} className="text-[#e8b04a]" />A good next stop
              </h3>
              <div className="space-y-2">
                {recommendations.map(({ index, distanceKm, reason }) => (
                  <div
                    key={index}
                    className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectLandmark(index);
                      }}
                      className="flex-1 min-w-0 text-left"
                    >
                      <span className="block truncate text-[12px] text-[#f3efe6]">
                        {LANDMARKS[index].k}
                      </span>
                      <span className="block text-[10px] text-[#a9a69e]">
                        {reason} · {distanceKm} km direct
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddStop(index)}
                      aria-label={`Add ${LANDMARKS[index].k} to itinerary`}
                      className="w-9 h-9 rounded-full border border-[#e8b04a]/30 text-[#e8b04a]"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h3 className="m-0 mb-2 text-[12px] font-semibold text-[#f3efe6]">Add a stop</h3>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search landmarks, places, or themes"
                aria-label="Search landmarks, places, or themes"
                className="mb-2 w-full rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-[13px] text-[#f3efe6] placeholder:text-[#a9a69e]"
              />
              <div className="space-y-1">
                {matches.map(({ landmark, index }) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => {
                      onAddStop(index);
                      setSearch('');
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-white/[0.06]"
                  >
                    <Plus size={13} className="text-[#e8b04a]" />
                    <span className="min-w-0 flex-1 truncate text-[12px]">{landmark.k}</span>
                    <span className="text-[10px] text-[#a9a69e]">{landmark.c.split(' · ')[1]}</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
        {initialTab === 'journal' && (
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
                  onClick={() => void exportJournal()}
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
                onChange={(event) => setPhotoTarget(Number(event.target.value))}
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
                onChange={(event) => setPhotoCaption(event.target.value)}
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
                    setSavingPhoto(true);
                    try {
                      await onAddPhotoNote(file, photoCaption.trim(), photoTarget);
                      setPhotoCaption('');
                      event.currentTarget.value = '';
                    } finally {
                      setSavingPhoto(false);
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
                <article
                  key={note.id}
                  className="rounded-xl border border-white/10 bg-white/[0.025] p-3"
                >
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
                      onOpen={() => setPreviewPhotoId(note.photoId ?? null)}
                    />
                  )}
                  <p className="mb-0 mt-2 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-[#e9e4d9]">
                    {note.text}
                  </p>
                </article>
              ))
            )}
          </>
        )}
        {initialTab === 'collections' && (
          <>
            <section className="rounded-2xl border border-white/10 p-4">
              <h3 className="m-0 text-[14px] font-semibold">Make a collection</h3>
              <p className="mb-2 mt-1 text-[11px] text-[#a9a69e]">
                Choose places for a themed list, then share it as a link.
              </p>
              <input
                value={collectionName}
                onChange={(event) => setCollectionName(event.target.value)}
                maxLength={80}
                placeholder="e.g. Art Deco & civic landmarks"
                aria-label="Collection name"
                className="mb-2 w-full rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-[12px]"
              />
              <input
                value={collectionSearch}
                onChange={(event) => setCollectionSearch(event.target.value)}
                placeholder="Find places to add"
                aria-label="Search places for your collection"
                className="mb-2 w-full rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-[11px]"
              />
              <div className="mb-3 max-h-44 overflow-y-auto rounded-lg border border-white/10 p-1">
                {collectionChoices
                  .slice(0, collectionSearch ? 50 : 12)
                  .map(({ landmark, index }) => {
                    const selected = collectionSelectionSet.has(index);
                    return (
                      <button
                        key={index}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          setCollectionSelection((previous) =>
                            selected
                              ? previous.filter((item) => item !== index)
                              : [...previous, index]
                          )
                        }
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-white/[0.06]"
                      >
                        <span
                          className={`grid h-4 w-4 place-items-center rounded border ${selected ? 'border-[#e8b04a] bg-[#e8b04a] text-[#1a1405]' : 'border-white/25'}`}
                        >
                          {selected && <Check size={11} weight="bold" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[11px]">{landmark.k}</span>
                        <span className="text-[9px] text-[#a9a69e]">{landmark.tags[0]}</span>
                      </button>
                    );
                  })}
              </div>
              <button
                type="button"
                disabled={!collectionName.trim() || collectionSelection.length === 0}
                onClick={() => {
                  onSaveCollection(collectionName.trim(), collectionSelection);
                  setCollectionName('');
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#e8b04a] px-3 text-[11px] font-medium text-[#1a1405] disabled:opacity-40"
              >
                <Check size={14} /> Save {collectionSelection.length} place
                {collectionSelection.length === 1 ? '' : 's'}
              </button>
            </section>
            {collections.length === 0 ? (
              <p className="text-[12px] text-[#a9a69e]">Your saved collections will appear here.</p>
            ) : (
              collections.map((collection) => (
                <article
                  key={collection.id}
                  className="rounded-xl border border-white/10 bg-white/[0.025] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="m-0 truncate text-[13px] font-semibold">{collection.name}</h3>
                      <p className="m-0 mt-1 text-[10px] text-[#a9a69e]">
                        {collection.indices.length} places · saved{' '}
                        {new Date(collection.createdAt).toLocaleDateString()}
                      </p>
                      <p className="mb-0 mt-1 line-clamp-2 text-[10px] text-[#a9a69e]">
                        {collection.indices
                          .map((index) => LANDMARKS[index]?.k)
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteCollection(collection.id)}
                      aria-label={`Delete ${collection.name}`}
                      className="w-8 h-8 text-[#ff9aa5]"
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onUseCollection(collection.indices);
                        onTabChange('plan');
                      }}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[10px]"
                    >
                      <Path size={13} />
                      Use as plan
                    </button>
                    <button
                      type="button"
                      onClick={() => void shareCollection(collection.name, collection.indices)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[10px]"
                    >
                      <ShareNetwork size={13} />
                      Share link
                    </button>
                  </div>
                </article>
              ))
            )}
            <section className="rounded-xl border border-white/10 p-3">
              <h3 className="m-0 text-[12px] font-semibold">Visited places</h3>
              <p className="mb-2 mt-1 text-[10px] text-[#a9a69e]">
                {visited.size} of {LANDMARKS.length} landmarks explored
              </p>
              <div className="space-y-1">
                {[...visited]
                  .sort((a, b) => (visitedAt[b] ?? 0) - (visitedAt[a] ?? 0))
                  .slice(0, 8)
                  .map((index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectLandmark(index);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-white/[0.05]"
                    >
                      <MapPin size={13} className="text-[#5cd6a9]" />
                      <span className="flex-1">{LANDMARKS[index].k}</span>
                      <span className="text-[9px] text-[#a9a69e]">
                        {visitedAt[index]
                          ? new Date(visitedAt[index]).toLocaleDateString()
                          : 'Date not recorded'}
                      </span>
                    </button>
                  ))}
              </div>
            </section>
          </>
        )}
      </div>
      {previewPhotoId && (
        <JournalPhotoPreview
          photoId={previewPhotoId}
          alt={
            journalEntries.find(({ note }) => note.photoId === previewPhotoId)?.note.text ||
            'Journal entry attachment'
          }
          onClose={() => setPreviewPhotoId(null)}
        />
      )}
    </Sheet>
  );
}
