import { CaretRight, CheckCircle, Heart } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { ERA_CHAPTERS, LANDMARK_ERAS, type LandmarkEra } from '../data/landmarkEras';
import { groupLandmarksByEra, type EraTimelineEntry } from '../lib/eraTimeline';
import type { IndexedLandmark } from '../lib/landmarkSearch';
import { SPRING } from '../lib/motion';

interface EraResultsProps {
  results: readonly IndexedLandmark[];
  activeIndex: number;
  favorites: ReadonlySet<number>;
  visited: ReadonlySet<number>;
  thumbnails: Record<number, string>;
  reducedMotion: boolean;
  onPick: (index: number) => void;
}

/**
 * Chronological browse view: the filtered atlas, grouped into curated eras.
 * Deliberately quieter than the grid — a long date rail reads best without
 * card chrome competing for attention.
 */
export function EraResults({
  results,
  activeIndex,
  favorites,
  visited,
  thumbnails,
  reducedMotion,
  onPick,
}: EraResultsProps) {
  const groups = groupLandmarksByEra(results, ERA_CHAPTERS, LANDMARK_ERAS);

  return (
    <m.div
      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING.snappy}
      className="space-y-6 pb-4"
    >
      <p className="text-[11.5px] leading-relaxed text-[#a9a69e] -mt-0.5">
        {results.length} {results.length === 1 ? 'place' : 'places'} from deep time to today —
        ordered by the date each story starts: the land’s formation, or the founding of what stands
        there.
      </p>

      {groups.map(({ chapter, entries }) => (
        <section key={chapter.id} aria-labelledby={`era-${chapter.id}`}>
          <header className="sticky top-0 z-20 bg-[#121319] pb-2 pt-1">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-[#e8b04a]">
                <span className="h-1 w-1 rounded-full bg-current" aria-hidden="true" />
                {chapter.kicker}
              </span>
              <span className="shrink-0 text-[9.5px] uppercase tracking-[0.08em] text-[#a9a69e]/75">
                {chapter.span}
              </span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <h3
                id={`era-${chapter.id}`}
                className="font-serif-display text-[20px] leading-tight text-[#f3efe6]"
              >
                {chapter.title}
              </h3>
              <span className="shrink-0 text-[10px] tabular-nums text-[#a9a69e]/70">
                {entries.length} {entries.length === 1 ? 'place' : 'places'}
              </span>
            </div>
          </header>
          <p className="pb-2 text-[11.5px] leading-relaxed text-[#a9a69e]">{chapter.blurb}</p>
          <ol>
            {entries.map((entry) => (
              <li key={entry.result.lm.k}>
                <EraRow
                  entry={entry}
                  active={entry.result.i === activeIndex}
                  favorite={favorites.has(entry.result.i)}
                  visited={visited.has(entry.result.i)}
                  thumbnail={thumbnails[entry.result.i]}
                  onPick={onPick}
                />
              </li>
            ))}
          </ol>
        </section>
      ))}
    </m.div>
  );
}

interface EraRowProps {
  entry: EraTimelineEntry;
  active: boolean;
  favorite: boolean;
  visited: boolean;
  thumbnail?: string;
  onPick: (index: number) => void;
}

function EraRow({ entry, active, favorite, visited, thumbnail, onPick }: EraRowProps) {
  const { era, result } = entry;
  const { lm, i } = result;

  return (
    <button
      type="button"
      data-prepare-landmark={i}
      onClick={() => onPick(i)}
      aria-current={active ? 'true' : undefined}
      title={`Visit ${lm.k}`}
      className={`group flex w-full cursor-pointer items-center gap-2.5 rounded-xl py-2 pl-0 pr-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#e8b04a] ${
        active ? 'bg-[#e8b04a]/[0.07]' : 'hover:bg-white/[0.045]'
      }`}
    >
      <EraRail era={era} active={active} visited={visited} />
      <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-white/[0.06] bg-[#141721]">
        {thumbnail ? (
          <img
            src={thumbnail}
            alt=""
            loading="lazy"
            decoding="async"
            className="block h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.06]"
          />
        ) : (
          <span className="block h-full w-full shimmer-bg" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-serif-display text-[15px] leading-tight text-[#f3efe6]">
            {lm.k}
          </span>
          {visited && (
            <CheckCircle
              size={12}
              weight="fill"
              className="shrink-0 text-emerald-400"
              aria-hidden="true"
            />
          )}
          {favorite && (
            <Heart size={11} weight="fill" className="shrink-0 text-[#ff6b81]" aria-hidden="true" />
          )}
          {(visited || favorite) && (
            <span className="sr-only">
              {visited ? 'Stamped in Passport. ' : ''}
              {favorite ? 'Saved. ' : ''}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-[10.5px] text-[#a9a69e]">{lm.c}</span>
      </span>
      <span
        aria-hidden="true"
        className="shrink-0 text-[#a9a69e]/35 transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-[#e8b04a]"
      >
        <CaretRight size={12} weight="bold" />
      </span>
    </button>
  );
}

/** Year label, threaded dot and vertical rail shared by every entry. */
function EraRail({
  era,
  active,
  visited,
}: {
  era: LandmarkEra;
  active: boolean;
  visited: boolean;
}) {
  return (
    <span className="relative flex w-[68px] shrink-0 items-center justify-end self-stretch pr-2.5">
      <span aria-hidden="true" className="absolute inset-y-0 right-[6px] w-px bg-white/[0.09]" />
      <span
        aria-hidden="true"
        className={`absolute right-[2.5px] top-1/2 h-[7px] w-[7px] -translate-y-1/2 rounded-full ring-[3px] ring-[#121319] ${
          active ? 'bg-[#e8b04a]' : visited ? 'bg-emerald-400/80' : 'bg-[#e8b04a]/55'
        }`}
      />
      <span className="whitespace-nowrap text-[9.5px] tabular-nums leading-none tracking-[-0.01em] text-[#e8b04a]/90">
        {era.when}
      </span>
    </span>
  );
}
