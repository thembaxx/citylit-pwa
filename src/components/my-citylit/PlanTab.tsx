import {
  ArrowDown,
  ArrowUp,
  Compass,
  Copy,
  DownloadSimple,
  Plus,
  ShareNetwork,
  Sparkle,
  X,
} from '@phosphor-icons/react';
import { LANDMARKS } from '../../data/landmarks';
import { optimizeItinerary } from '../../lib/tripPlanning';
import { kmForItinerary } from './myCitylitExport';

export function PlanTab({
  currentIndex,
  itinerary,
  recommendations,
  search,
  matches,
  onChangeSearch,
  onClose,
  onSelectLandmark,
  onAddStop,
  onRemoveStop,
  onMoveStop,
  onSetItinerary,
  onDownloadTripPack,
  onDownloadFieldCard,
  onCopySummary,
  onShareCollection,
}: {
  currentIndex: number;
  itinerary: readonly number[];
  recommendations: Array<{ index: number; distanceKm: number; reason: string }>;
  search: string;
  matches: Array<{ landmark: (typeof LANDMARKS)[number]; index: number }>;
  onChangeSearch: (value: string) => void;
  onClose: () => void;
  onSelectLandmark: (index: number) => void;
  onAddStop: (index: number) => void;
  onRemoveStop: (index: number) => void;
  onMoveStop: (from: number, to: number) => void;
  onSetItinerary: (indices: number[]) => void;
  onDownloadTripPack: () => void;
  onDownloadFieldCard?: () => void;
  onCopySummary?: () => void;
  onShareCollection: (name: string, indices: readonly number[]) => void;
}) {
  return (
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
            <h3 className="m-0 text-[14px] font-semibold text-[#f3efe6]">Day out itinerary</h3>
            <p className="m-0 mt-1 text-[12px] text-[#a9a69e]">
              {itinerary.length} stop{itinerary.length === 1 ? '' : 's'} ·{' '}
              {Math.round(kmForItinerary(itinerary))} km direct distance
            </p>
          </div>
          <button
            type="button"
            onClick={onDownloadTripPack}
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
            {onCopySummary && (
              <button
                type="button"
                onClick={onCopySummary}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[11px] text-[#e9e4d9] cursor-pointer"
              >
                <Copy size={14} /> Copy itinerary
              </button>
            )}
            {onDownloadFieldCard && (
              <button
                type="button"
                onClick={onDownloadFieldCard}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[11px] text-[#e9e4d9] cursor-pointer"
              >
                <DownloadSimple size={14} /> Field card
              </button>
            )}
            <button
              type="button"
              onClick={() => onShareCollection('My day out', itinerary)}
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
            Add stops below to build your personal route. Distances are straight-line estimates, not
            driving directions.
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
          onChange={(event) => onChangeSearch(event.target.value)}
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
                onChangeSearch('');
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
  );
}
