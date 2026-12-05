import { ArrowSquareOut, Tag } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { PRESS_SCALE, SPRING } from '../../lib/motion';
import { HIGHLIGHT_COLORS, type PlaceEditorial } from '../../lib/placeEditorial';

export function EditorialMarkers({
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
