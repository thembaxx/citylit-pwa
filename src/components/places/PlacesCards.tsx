import { ArrowUpRight, CaretLeft, CaretRight, CheckCircle, Stack } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { LANDMARKS } from '../../data/landmarks';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, SPRING } from '../../lib/motion';
import type { PlaceEditorial } from '../../lib/placeEditorial';
import type { PlacesSelectionInfo } from '../../three/placesScene';
import type { WeatherDisplayState } from '../../types/citylit';
import { WeatherIcon, type WeatherIconCondition } from '../WeatherIcon';
import { EditorialMarkers, EditorialSources } from './editorialBits';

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
  tourActive,
  reducedMotion,
  onFocusHighlight,
  onStepHighlight,
  onToggleTour,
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
  tourActive: boolean;
  reducedMotion: boolean;
  onFocusHighlight: (index: number) => void;
  onStepHighlight: (dir: 1 | -1) => void;
  onToggleTour: () => void;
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
                activeHighlightIndex={selectedPlace.highlightIndex ?? null}
                tourActive={tourActive}
                onFocusHighlight={onFocusHighlight}
                onStepHighlight={onStepHighlight}
                onToggleTour={onToggleTour}
                reducedMotion={reducedMotion}
              />
            </>
          )}

          <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-white/10">
            <div className="flex items-center gap-1.5">
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                transition={SPRING.snappy}
                onClick={() => {
                  ambientAudio.playUi('backward');
                  onStepSlice(-1);
                }}
                aria-label="Previous slice"
                className="hud-lift w-8 h-8 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
              >
                <CaretLeft size={14} weight="bold" />
              </m.button>
              <span className="text-[11px] font-mono tabular-nums text-[#a9a69e] min-w-[42px] text-center">
                {currentPosInFilter + 1}/{totalInFilter}
              </span>
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                transition={SPRING.snappy}
                onClick={() => {
                  ambientAudio.playUi('forward');
                  onStepSlice(1);
                }}
                aria-label="Next slice"
                className="hud-lift w-8 h-8 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
              >
                <CaretRight size={14} weight="bold" />
              </m.button>
            </div>

            <div className="flex items-center gap-1.5">
              <m.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                transition={SPRING.snappy}
                onClick={() => {
                  ambientAudio.playUi('toggle');
                  onToggleSection();
                }}
                aria-pressed={sectionActive}
                aria-label="Section view of the cutaway layers"
                title="Section view of the cutaway layers"
                className={`hud-lift h-8 px-2.5 rounded-full inline-flex items-center gap-1.5 border text-[12px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5cd6a9] ${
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
                onClick={() => {
                  ambientAudio.playUi('confirm');
                  onOpenLandmark(selectedPlace.landmarkIndex);
                }}
                className="hud-lift h-8 px-3.5 rounded-full inline-flex items-center gap-1.5 bg-[#e8b04a] text-[#1a1405] text-[12px] font-semibold hover:bg-[#f2be5d] cursor-pointer shadow-[0_4px_14px_rgba(232,176,74,0.25)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b04a]"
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
