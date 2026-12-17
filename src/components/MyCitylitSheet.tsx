import { CalendarDots, FloppyDisk, Path, X } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { LANDMARKS } from '../data/landmarks';
import {
  encodeSharedCollection,
  recommendNextLandmarks,
  type LandmarkCollection,
} from '../lib/tripPlanning';
import type { LandmarkNote, LandmarkPassportStatus, LandmarkVisitDetails } from '../types/citylit';
import { CollectionsTab } from './my-citylit/CollectionsTab';
import { JournalPhotoPreview, JournalTab } from './my-citylit/JournalTab';
import {
  exportJournalJson,
  exportTripPackJson,
  kmForItinerary,
} from './my-citylit/myCitylitExport';
import { PlanTab } from './my-citylit/PlanTab';
import { PillNavigation, type PillOption } from './ui/PillNavigation';
import { Sheet } from './ui/Sheet';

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
  passportStatuses?: Readonly<Record<number, LandmarkPassportStatus>>;
  weatherSummary?: string | null;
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
  onSetPassportStatus?: (index: number, status: LandmarkPassportStatus) => void;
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
  passportStatuses = {},
  weatherSummary = null,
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
  onSetPassportStatus,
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
    await exportJournalJson(journalEntries, visited, visitedAt);
    onToast('Journal and photo memories exported as JSON');
  };

  const downloadTripPack = async () => {
    const stops = itinerary.length ? itinerary : [currentIndex];
    await exportTripPackJson(stops, notesByLandmark, visitDetails);
    onToast(`${stops.length} stop${stops.length === 1 ? '' : 's'} exported for offline use`);
  };

  const shareCollection = async (name: string, indices: readonly number[]) => {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('collection', encodeSharedCollection({ name, indices: [...indices] }));
    await onShare(url.toString(), name);
  };

  const copyItinerarySummary = async () => {
    const stops = itinerary.length ? itinerary : [currentIndex];
    const lines = stops.map((stopIdx, i) => {
      const lm = LANDMARKS[stopIdx];
      const st = passportStatuses[stopIdx] ?? (visited.has(stopIdx) ? 'visited' : 'none');
      const tag = st === 'visited' ? ' [Visited]' : st === 'wishlist' ? ' [Wishlist]' : '';
      return `${String(i + 1).padStart(2, '0')}. ${lm.k} (${lm.c})${tag}`;
    });
    const text = `Citylit South Africa Itinerary (${stops.length} stops · ~${Math.round(kmForItinerary(stops))} km)\n${lines.join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      onToast('Itinerary summary copied');
    } catch {
      onToast('Could not copy itinerary summary');
    }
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
          <PlanTab
            currentIndex={currentIndex}
            itinerary={itinerary}
            recommendations={recommendations}
            search={search}
            matches={matches}
            onChangeSearch={setSearch}
            onClose={onClose}
            onSelectLandmark={onSelectLandmark}
            onAddStop={onAddStop}
            onRemoveStop={onRemoveStop}
            onMoveStop={onMoveStop}
            onSetItinerary={onSetItinerary}
            onDownloadTripPack={() => void downloadTripPack()}
            onCopySummary={() => void copyItinerarySummary()}
            onShareCollection={(name, indices) => void shareCollection(name, indices)}
          />
        )}
        {initialTab === 'journal' && (
          <JournalTab
            currentIndex={currentIndex}
            visitDetails={visitDetails}
            visitedAt={visitedAt}
            stampStatus={
              passportStatuses[currentIndex] ?? (visited.has(currentIndex) ? 'visited' : 'none')
            }
            weatherSummary={weatherSummary}
            journalEntries={journalEntries}
            photoTarget={photoTarget}
            photoCaption={photoCaption}
            savingPhoto={savingPhoto}
            onChangePhotoTarget={setPhotoTarget}
            onChangePhotoCaption={setPhotoCaption}
            onChangeSavingPhoto={setSavingPhoto}
            onSaveVisitDetails={onSaveVisitDetails}
            onSetStampStatus={onSetPassportStatus}
            onExportJournal={() => void exportJournal()}
            onAddPhotoNote={onAddPhotoNote}
            onSelectLandmark={onSelectLandmark}
            onClose={onClose}
            onPreviewPhoto={setPreviewPhotoId}
          />
        )}
        {initialTab === 'collections' && (
          <CollectionsTab
            collectionName={collectionName}
            collectionSearch={collectionSearch}
            collectionChoices={collectionChoices}
            collectionSelection={collectionSelection}
            collectionSelectionSet={collectionSelectionSet}
            collections={collections}
            visited={visited}
            visitedAt={visitedAt}
            onChangeName={setCollectionName}
            onChangeSearch={setCollectionSearch}
            onToggleIndex={(index) =>
              setCollectionSelection((prev) =>
                collectionSelectionSet.has(index)
                  ? prev.filter((item) => item !== index)
                  : [...prev, index]
              )
            }
            onSaveCollection={onSaveCollection}
            onDeleteCollection={onDeleteCollection}
            onUseCollection={(indices) => {
              onUseCollection(indices);
              onTabChange('plan');
            }}
            onShareCollection={(name, indices) => void shareCollection(name, indices)}
            onClose={onClose}
            onSelectLandmark={onSelectLandmark}
          />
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
