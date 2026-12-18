import { BookmarkSimple } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import type { PlaceEditorial } from '../../lib/placeEditorial';
import type { PlacesSelectionInfo } from '../../three/placesScene';
import { EditorialMarkers, EditorialSources } from './editorialBits';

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
                activeHighlightIndex={selectedPlace.highlightIndex ?? null}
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
                onClick={() => {
                  ambientAudio.playUi('confirm');
                  void navigator.clipboard?.writeText(window.location.href);
                }}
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
