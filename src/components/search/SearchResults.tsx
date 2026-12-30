import { CheckCircle, Heart } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import type { IndexedLandmark } from '../../lib/landmarkSearch';
import { PRESS_SCALE, SPRING, revealItem, revealVariants } from '../../lib/motion';

export function SearchResults({
  results,
  activeIndex,
  favorites,
  visited,
  thumbnails,
  reducedMotion,
  query,
  selectedTag,
  province,
  hasActiveFilters,
  onResetFilters,
  onExploreQuery,
  onPick,
  onToggleFavorite,
}: {
  results: IndexedLandmark[];
  activeIndex: number;
  favorites: ReadonlySet<number>;
  visited: ReadonlySet<number>;
  thumbnails: Record<string, string>;
  reducedMotion: boolean;
  query: string;
  selectedTag: string;
  province: string;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onExploreQuery: () => void;
  onPick: (index: number) => void;
  onToggleFavorite: (index: number) => void;
}) {
  return (
    <m.div
      variants={reducedMotion ? undefined : revealVariants}
      initial={reducedMotion ? false : 'initial'}
      animate="animate"
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pb-3"
    >
      <AnimatePresence mode="popLayout">
        {results.map(({ lm, i }) => {
          const isSelected = i === activeIndex;
          const isFav = favorites.has(i);
          const isVisited = visited.has(i);
          return (
            <m.div
              layout={!reducedMotion}
              key={lm.k}
              variants={
                reducedMotion ? undefined : { ...revealItem, exit: { opacity: 0, scale: 0.94 } }
              }
              initial={reducedMotion ? false : 'initial'}
              animate={reducedMotion ? { opacity: 1 } : 'animate'}
              exit={reducedMotion ? { opacity: 0 } : 'exit'}
              transition={SPRING.snappy}
              className={`group relative flex flex-col rounded-xl overflow-hidden bg-white/[0.04] border text-left transition-[transform,border-color] duration-200 hover:-translate-y-0.5 ${
                isSelected ? 'border-[#e8b04a]' : 'border-white/10 hover:border-[#e8b04a]/70'
              }`}
            >
              <button
                type="button"
                data-prepare-landmark={i}
                onClick={() => onPick(i)}
                aria-label={`Visit ${lm.k}`}
                className="absolute inset-0 z-10 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-[#e8b04a]"
              />
              <div className="pointer-events-none relative">
                <div className="relative w-full shrink-0 aspect-[3/2] bg-[#141721] overflow-hidden">
                  {thumbnails[i] ? (
                    <img
                      src={thumbnails[i]}
                      alt={lm.k}
                      loading="lazy"
                      className="w-full h-full object-cover block transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                    />
                  ) : (
                    <div className="w-full h-full shimmer-bg" />
                  )}
                  {isVisited && (
                    <m.span
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={SPRING.pop}
                      title="Stamped in Passport"
                      className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-[#121319]/85 grid place-items-center text-emerald-400"
                    >
                      <CheckCircle size={15} weight="fill" />
                    </m.span>
                  )}
                  <m.button
                    type="button"
                    whileHover={reducedMotion ? undefined : { scale: 1.08 }}
                    whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(i);
                    }}
                    aria-label={isFav ? 'Unsave landmark' : 'Save landmark'}
                    className={`pointer-events-auto absolute top-1.5 right-1.5 z-20 w-7 h-7 rounded-full bg-[#121319]/85 grid place-items-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[#e8b04a] ${
                      isFav ? 'text-[#ff6b81]' : 'text-[#a9a69e] hover:text-[#f3efe6]'
                    }`}
                  >
                    <m.span
                      key={isFav ? 'fav' : 'unfav'}
                      initial={isFav && !reducedMotion ? { scale: 0.65 } : false}
                      animate={{ scale: 1 }}
                      transition={SPRING.pop}
                      className="grid place-items-center"
                    >
                      <Heart size={14} weight={isFav ? 'fill' : 'regular'} />
                    </m.span>
                  </m.button>
                </div>
                <div className="p-3">
                  <div className="text-[13px] font-medium text-[#f3efe6] leading-snug line-clamp-1">
                    {lm.k}
                  </div>
                  <div className="text-[11px] text-[#a9a69e] mt-1 line-clamp-1">{lm.c}</div>
                  <div className="text-[10.5px] text-[#a9a69e]/75 mt-1 line-clamp-1">
                    {lm.tags.map((tag, idx) => (
                      <span key={tag}>
                        {idx > 0 && <span aria-hidden="true"> · </span>}
                        <span className={selectedTag === tag ? 'text-[#e8b04a]' : undefined}>
                          {tag}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </m.div>
          );
        })}
      </AnimatePresence>
      {results.length === 0 && (
        <div className="col-span-full py-10 px-4 text-center space-y-3">
          <p className="text-[13px] text-[#a9a69e] m-0">
            No landmarks match
            {selectedTag !== 'All' ? ` “${selectedTag}”` : ''}
            {province !== 'All' ? ` in ${province}` : ''}
            {query.trim() ? ` for “${query.trim()}”` : ''}.
          </p>
          <div className="flex items-center justify-center gap-2.5 flex-wrap">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="px-3.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.05] text-[12px] text-[#f3efe6] hover:border-[#e8b04a] hover:text-[#e8b04a] transition-colors cursor-pointer"
              >
                Reset filters
              </button>
            )}
            {query.trim() && (
              <button
                type="button"
                onClick={onExploreQuery}
                className="px-3.5 py-1.5 rounded-lg border border-[#e8b04a]/40 bg-[#e8b04a]/10 text-[12px] text-[#e8b04a] hover:bg-[#e8b04a]/20 transition-colors cursor-pointer"
              >
                Explore place on map
              </button>
            )}
          </div>
        </div>
      )}
    </m.div>
  );
}
