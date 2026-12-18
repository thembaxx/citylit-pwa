import { ArrowSquareOut, CaretLeft, CaretRight, Pause, Play, Tag } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, SPRING } from '../../lib/motion';
import { HIGHLIGHT_COLORS, type PlaceEditorial } from '../../lib/placeEditorial';

interface EditorialMarkersProps {
  editorial: PlaceEditorial | null;
  activeHighlightIndex?: number | null;
  tourActive?: boolean;
  onFocusHighlight: (index: number) => void;
  onStepHighlight?: (dir: 1 | -1) => void;
  onToggleTour?: () => void;
  reducedMotion: boolean;
}

function MarkerChip({
  highlight,
  selected,
  reducedMotion,
  onSelect,
}: {
  highlight: PlaceEditorial['highlights'][number];
  selected: boolean;
  reducedMotion: boolean;
  onSelect: () => void;
}) {
  const tone = selected
    ? 'border-[#e8b04a] bg-[#e8b04a]/18 text-[#ffe6ae]'
    : 'border-white/15 bg-white/[0.05] text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a]';
  return (
    <m.button
      type="button"
      whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
      transition={SPRING.snappy}
      onClick={onSelect}
      aria-pressed={selected}
      title={`${highlight.label}: ${highlight.text} — tap to focus the camera`}
      className={`inline-flex items-center gap-1.5 max-w-[160px] px-2.5 py-1 rounded-full border text-[10.5px] transition-colors cursor-pointer ${tone}`}
    >
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full shrink-0"
        style={{ backgroundColor: HIGHLIGHT_COLORS[highlight.category] }}
      />
      <span className="truncate">{highlight.label}</span>
    </m.button>
  );
}

function TourStepControls({
  tourActive,
  reducedMotion,
  onStepHighlight,
  onToggleTour,
}: {
  tourActive: boolean;
  reducedMotion: boolean;
  onStepHighlight?: (dir: 1 | -1) => void;
  onToggleTour?: () => void;
}) {
  if (!onToggleTour && !onStepHighlight) return null;
  const tap = reducedMotion ? undefined : { scale: PRESS_SCALE };
  const tourTone = tourActive
    ? 'border-[#5cd6a9] bg-[#5cd6a9]/18 text-[#9cf0cf]'
    : 'border-white/15 bg-white/[0.05] text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a]';
  return (
    <div className="flex items-center gap-1 shrink-0">
      {onStepHighlight && (
        <>
          <m.button
            type="button"
            whileTap={tap}
            transition={SPRING.snappy}
            onClick={() => onStepHighlight(-1)}
            aria-label="Previous hotspot"
            title="Previous hotspot"
            className="w-6 h-6 rounded-full grid place-items-center border border-white/15 bg-white/[0.05] text-[#d9d5cc] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer"
          >
            <CaretLeft size={11} weight="bold" />
          </m.button>
          <m.button
            type="button"
            whileTap={tap}
            transition={SPRING.snappy}
            onClick={() => onStepHighlight(1)}
            aria-label="Next hotspot"
            title="Next hotspot"
            className="w-6 h-6 rounded-full grid place-items-center border border-white/15 bg-white/[0.05] text-[#d9d5cc] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer"
          >
            <CaretRight size={11} weight="bold" />
          </m.button>
        </>
      )}
      {onToggleTour && (
        <m.button
          type="button"
          whileTap={tap}
          transition={SPRING.snappy}
          onClick={onToggleTour}
          aria-pressed={tourActive}
          title="Guided camera tour across hotspots"
          className={`h-6 px-2.5 rounded-full inline-flex items-center gap-1 border text-[10.5px] font-medium transition-colors cursor-pointer ${tourTone}`}
        >
          {tourActive ? <Pause size={10} weight="fill" /> : <Play size={10} weight="fill" />}
          <span>{tourActive ? 'Pause' : 'Tour'}</span>
        </m.button>
      )}
    </div>
  );
}

function ActiveMarkerCaption({
  highlight,
  reducedMotion,
}: {
  highlight: PlaceEditorial['highlights'][number] | null;
  reducedMotion: boolean;
}) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {highlight && (
        <m.div
          key={highlight.id}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
          transition={{ duration: reducedMotion ? 0 : DURATION.quick, ease: EASE_SMOOTH_OUT }}
          className="rounded-xl border border-[#e8b04a]/30 bg-white/[0.04] px-2.5 py-2 text-[11.5px] leading-snug text-[#f3efe6]"
        >
          <span
            className="font-semibold mr-1.5"
            style={{ color: HIGHLIGHT_COLORS[highlight.category] }}
          >
            {highlight.label}:
          </span>
          <span className="text-[#e7e2d8]">{highlight.text}</span>
        </m.div>
      )}
    </AnimatePresence>
  );
}

export function EditorialMarkers({
  editorial,
  activeHighlightIndex = null,
  tourActive = false,
  onFocusHighlight,
  onStepHighlight,
  onToggleTour,
  reducedMotion,
}: EditorialMarkersProps) {
  if (!editorial || editorial.highlights.length === 0) return null;
  const activeHighlight =
    activeHighlightIndex !== null && activeHighlightIndex >= 0
      ? (editorial.highlights[activeHighlightIndex] ?? null)
      : null;

  return (
    <div className="mt-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div role="group" aria-label="Editorial field markers" className="flex flex-wrap gap-1.5">
          {editorial.highlights.map((highlight, index) => (
            <MarkerChip
              key={highlight.id}
              highlight={highlight}
              selected={activeHighlightIndex === index}
              reducedMotion={reducedMotion}
              onSelect={() => onFocusHighlight(index)}
            />
          ))}
        </div>

        <TourStepControls
          tourActive={tourActive}
          reducedMotion={reducedMotion}
          onStepHighlight={onStepHighlight}
          onToggleTour={onToggleTour}
        />
      </div>

      <ActiveMarkerCaption highlight={activeHighlight} reducedMotion={reducedMotion} />
    </div>
  );
}

export function EditorialSources({ editorial }: { editorial: PlaceEditorial | null }) {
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
