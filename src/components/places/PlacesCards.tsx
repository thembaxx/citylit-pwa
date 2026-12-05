import {
  ArrowSquareOut,
  ArrowUpRight,
  BookmarkSimple,
  CaretLeft,
  CaretRight,
  CheckCircle,
  Stack,
  Tag,
} from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { LANDMARKS } from '../../data/landmarks';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, SPRING } from '../../lib/motion';
import { HIGHLIGHT_COLORS, type PlaceEditorial } from '../../lib/placeEditorial';
import type { PlacesSelectionInfo } from '../../three/placesScene';
import type { WeatherDisplayState } from '../../types/citylit';
import { WeatherIcon, type WeatherIconCondition } from '../WeatherIcon';

function EditorialMarkers({
  editorial,
  onFocusHighlight,
  reducedMotion,
}: {
  editorial: PlaceEditorial | null;
  onFocusHighlight: (index: number) => void;
  reducedMotion: boolean;
}) {
  if (!editorial || editorial.highlights.length === 0) return null;
  return (
    <div role="group" aria-label="Editorial field markers" className="mt-2 flex flex-wrap gap-1.5">
      {editorial.highlights.map((highlight, index) => (
        <m.button
          key={highlight.id}
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          transition={SPRING.snappy}
          onClick={() => onFocusHighlight(index)}
          title={`${highlight.label}: ${highlight.text} — tap to focus the camera`}
          className="inline-flex items-center gap-1.5 max-w-[160px] px-2 py-1 rounded-full border border-white/15 bg-white/[0.05] text-[10.5px] text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full shrink-0"
            style={{ backgroundColor: HIGHLIGHT_COLORS[highlight.category] }}
          />
          <span className="truncate">{highlight.label}</span>
        </m.button>
      ))}
    </div>
  );
}

function EditorialSources({ editorial }: { editorial: PlaceEditorial | null }) {
  if (!editorial) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[10px] text-[#a9a69e]">
      <span className="inline-flex items-center gap-1">
        <Tag size={10} /> Marker positions are illustrative, not survey-accurate
      </span>
      {editorial.sources.map((source) => (
        <a
          key={source.label}
          href={source.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[#e8b04a] hover:underline"
        >
          {source.label}
          <ArrowSquareOut size={10} />
        </a>
      ))}
    </div>
  );
}

export function PlacesSliceCard({
  selectedPlace,
  activeLandmark,
  isVisited,
  editorial,
  cardCondition,
  weather,
  currentPosInFilter,
  totalInFilter,
  sectionActive,
  reducedMotion,
  onFocusHighlight,
  onStepSlice,
  onToggleSection,
  onOpenLandmark,
}: {
  selectedPlace: PlacesSelectionInfo | null;
  activeLandmark: (typeof LANDMARKS)[number] | null;
  isVisited: boolean;
  editorial: PlaceEditorial | null;
  cardCondition: WeatherIconCondition;
  weather: WeatherDisplayState;
  currentPosInFilter: number;
  totalInFilter: number;
  sectionActive: boolean;
  reducedMotion: boolean;
  onFocusHighlight: (index: number) => void;
  onStepSlice: (dir: 1 | -1) => void;
  onToggleSection: () => void;
  onOpenLandmark: (landmarkIndex: number) => void;
}) {
  return (
    <AnimatePresence mode="wait">
      {selectedPlace && activeLandmark && (
        <m.div
          key={selectedPlace.sliceIndex}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.985 }}
          transition={{ duration: reducedMotion ? 0 : DURATION.fast, ease: EASE_SMOOTH_OUT }}
          className="absolute left-3.5 bottom-[calc(58px+env(safe-area-inset-bottom,0px))] w-[min(420px,calc(100vw-28px))] md:w-[min(490px,calc(100vw-28px))] lg:w-[min(540px,calc(100vw-28px))] max-h-[70vh] overflow-y-auto overscroll-contain bg-[#121319]/92 border border-white/15 squircle-card px-4 py-3.5 shadow-2xl pointer-events-auto"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 min-w-0 text-[10.5px] uppercase tracking-[0.12em] text-[#e8b04a] truncate">
              <span className="shrink-0 inline-flex items-center justify-center" aria-hidden="true">
                <WeatherIcon
                  condition={cardCondition}
                  night={weather.night}
                  size={15}
                  animated={!reducedMotion}
                />
              </span>
              <span className="truncate">{activeLandmark.c}</span>
            </span>
            {isVisited && (
              <span className="inline-flex items-center gap-1 text-[10.5px] text-[#7dffb0] shrink-0">
                <CheckCircle size={13} weight="fill" />
                <span>Visited</span>
              </span>
            )}
          </div>

          <div className="font-serif-display italic text-[22px] leading-tight text-[#f3efe6] mt-1">
            {activeLandmark.k}
          </div>
          <div className="text-[12px] text-[#a9a69e] mt-1 truncate">{selectedPlace.subtitle}</div>

          {editorial && (
            <>
              <p className="text-[11.5px] leading-snug text-[#d9d5cc]/90 mt-2 mb-0 line-clamp-2">
                {editorial.narrative}
              </p>
              {editorial.tags.length > 0 && (
                <div className="text-[10px] text-[#a9a69e] mt-1.5 truncate">
                  {editorial.tags.join(' · ')}
                </div>
              )}
              <EditorialMarkers
                editorial={editorial}
                onFocusHighlight={onFocusHighlight}
                reducedMotion={reducedMotion}
              />
            </>
          )}

          <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-white/10">
            <div className="flex items-center gap-1.5">
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                onClick={() => onStepSlice(-1)}
                aria-label="Previous slice"
                className="w-8 h-8 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer"
              >
                <CaretLeft size={14} weight="bold" />
              </m.button>
              <span className="text-[11px] font-mono tabular-nums text-[#a9a69e] min-w-[42px] text-center">
                {currentPosInFilter + 1}/{totalInFilter}
              </span>
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                onClick={() => onStepSlice(1)}
                aria-label="Next slice"
                className="w-8 h-8 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer"
              >
                <CaretRight size={14} weight="bold" />
              </m.button>
            </div>

            <div className="flex items-center gap-1.5">
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                transition={SPRING.snappy}
                onClick={onToggleSection}
                aria-pressed={sectionActive}
                aria-label="Section view of the cutaway layers"
                title="Section view of the cutaway layers"
                className={`h-8 px-2.5 rounded-full inline-flex items-center gap-1.5 border text-[12px] transition-colors cursor-pointer ${
                  sectionActive
                    ? 'bg-[#5cd6a9]/18 border-[#5cd6a9] text-[#5cd6a9]'
                    : 'bg-white/[0.06] border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a]'
                }`}
              >
                <Stack size={13} weight={sectionActive ? 'fill' : 'regular'} />
                <span className="hidden sm:inline">Section</span>
              </m.button>
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                transition={SPRING.snappy}
                onClick={() => onOpenLandmark(selectedPlace.landmarkIndex)}
                className="h-8 px-3.5 rounded-full inline-flex items-center gap-1.5 bg-[#e8b04a] text-[#1a1405] text-[12px] font-semibold hover:bg-[#f2be5d] transition-colors cursor-pointer"
              >
                <span>Open diorama</span>
                <ArrowUpRight size={14} weight="bold" />
              </m.button>
            </div>
          </div>

          <EditorialSources editorial={editorial} />
        </m.div>
      )}
    </AnimatePresence>
  );
}

export function PlacesExplorerCard({
  selectedPlace,
  editorial,
  activeExplorerCoords,
  isExplorerSaved,
  reducedMotion,
  onFocusHighlight,
  onToggleSavePlace,
}: {
  selectedPlace: PlacesSelectionInfo | null;
  editorial: PlaceEditorial | null;
  activeExplorerCoords: { lat: number; lon: number } | null;
  isExplorerSaved: boolean;
  reducedMotion: boolean;
  onFocusHighlight: (index: number) => void;
  onToggleSavePlace?: (place: { lat: number; lon: number; label: string; detail: string }) => void;
}) {
  return (
    <AnimatePresence mode="wait">
      {selectedPlace?.explorer && (
        <m.div
          key={`explorer-${selectedPlace.sliceIndex}`}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.985 }}
          className="absolute left-3.5 bottom-[calc(58px+env(safe-area-inset-bottom,0px))] w-[min(420px,calc(100vw-28px))] md:w-[min(490px,calc(100vw-28px))] max-h-[70vh] overflow-y-auto overscroll-contain bg-[#121319]/92 border border-white/15 squircle-card px-4 py-3.5 shadow-2xl pointer-events-auto"
        >
          <div className="text-[10.5px] uppercase tracking-[0.12em] text-[#e8b04a]">
            Coordinate Explorer
          </div>
          <div className="font-serif-display italic text-[20px] leading-tight text-[#f3efe6] mt-1">
            {selectedPlace.explorer.label}
          </div>
          <div className="text-[12px] text-[#a9a69e] mt-1">{selectedPlace.explorer.detail}</div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[11px] text-[#c8c4bc] tabular-nums">
            <span>{selectedPlace.explorer.stats.buildings} buildings</span>
            <span>{selectedPlace.explorer.stats.roads} roads</span>
            <span>{selectedPlace.explorer.stats.elevation} m elevation</span>
          </div>
          {editorial && (
            <>
              <p className="text-[11px] leading-snug text-[#d9d5cc]/80 mt-2 mb-0 line-clamp-2">
                {editorial.narrative}
              </p>
              <EditorialMarkers
                editorial={editorial}
                onFocusHighlight={onFocusHighlight}
                reducedMotion={reducedMotion}
              />
            </>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-white/10">
            <span className="text-[10px] text-[#a9a69e]">© OpenStreetMap contributors</span>
            <div className="flex items-center gap-1.5">
              {activeExplorerCoords && onToggleSavePlace && (
                <button
                  type="button"
                  onClick={() =>
                    onToggleSavePlace({
                      lat: activeExplorerCoords.lat,
                      lon: activeExplorerCoords.lon,
                      label: selectedPlace.explorer!.label,
                      detail: selectedPlace.explorer!.detail,
                    })
                  }
                  className={`h-8 px-3 rounded-full inline-flex items-center gap-1.5 border text-[12px] transition-colors cursor-pointer ${
                    isExplorerSaved
                      ? 'bg-[#38c793]/18 border-[#5cd6a9] text-[#5cd6a9]'
                      : 'border-white/15 bg-white/[0.06] text-[#f3efe6] hover:border-[#5cd6a9] hover:text-[#5cd6a9]'
                  }`}
                >
                  <BookmarkSimple size={14} weight={isExplorerSaved ? 'fill' : 'regular'} />
                  <span>{isExplorerSaved ? 'Saved' : 'Bookmark'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(window.location.href)}
                className="h-8 px-3.5 rounded-full inline-flex items-center gap-1.5 border border-white/15 bg-white/[0.06] text-[12px] text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer"
              >
                Copy link
              </button>
            </div>
          </div>
          <EditorialSources editorial={editorial} />
        </m.div>
      )}
    </AnimatePresence>
  );
}
