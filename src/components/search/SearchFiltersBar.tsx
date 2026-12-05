import { DownloadSimple, ShareNetwork, Tag, X } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { LANDMARK_TAGS, LANDMARKS, PROVINCES } from '../../data/landmarks';
import { PRESS_SCALE, SPRING } from '../../lib/motion';
import type { LandmarkTag } from '../../types/citylit';
import { BrowseViewToggle } from '../BrowseViewToggle';

export function SearchInstallBanner({
  show,
  isInstallable,
  reducedMotion,
  onInstall,
  onDismiss,
}: {
  show: boolean;
  isInstallable: boolean;
  reducedMotion: boolean;
  onInstall: () => void;
  onDismiss: () => void;
}) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <m.div
          initial={
            reducedMotion ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 0 100% 0)', y: -6 }
          }
          animate={
            reducedMotion ? { opacity: 1 } : { opacity: 1, clipPath: 'inset(0 0 0% 0)', y: 0 }
          }
          exit={
            reducedMotion ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 0 100% 0)', y: -6 }
          }
          className="overflow-hidden"
        >
          <div className="mb-3 px-3.5 py-3 rounded-2xl bg-[#e8b04a]/10 border border-[#e8b04a]/30 flex items-center justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="text-[13px] font-medium text-[#f3efe6]">Install Citylit</div>
              <div className="text-[11.5px] leading-relaxed text-[#a9a69e] flex items-center gap-1 flex-wrap">
                {isInstallable ? (
                  'Add to your home screen for offline 3D landmarks.'
                ) : (
                  <>
                    Tap <ShareNetwork size={13} className="inline text-[#e8b04a]" /> Share then “Add
                    to Home Screen”.
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isInstallable && (
                <m.button
                  type="button"
                  whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
                  onClick={onInstall}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#e8b04a] text-[#1a1405] text-[12px] font-semibold cursor-pointer"
                >
                  <DownloadSimple size={14} weight="bold" />
                  Install
                </m.button>
              )}
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss install banner"
                className="w-7 h-7 rounded-full grid place-items-center text-[#a9a69e] hover:text-[#f3efe6] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}

export function SearchFiltersBar({
  province,
  selectedTag,
  tagCounts,
  filteredCount,
  visitedCount,
  hasActiveFilters,
  view,
  reducedMotion,
  onSelectProvince,
  onSelectTag,
  onResetFilters,
  onSwitchView,
}: {
  province: string;
  selectedTag: LandmarkTag | 'All';
  tagCounts: Record<LandmarkTag, number>;
  filteredCount: number;
  visitedCount: number;
  hasActiveFilters: boolean;
  view: 'grid' | 'eras';
  reducedMotion: boolean;
  onSelectProvince: (pv: string) => void;
  onSelectTag: (tag: LandmarkTag | 'All') => void;
  onResetFilters: () => void;
  onSwitchView: (next: 'grid' | 'eras') => void;
}) {
  return (
    <>
      <div
        role="group"
        aria-label="Filter by region"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2 shrink-0"
      >
        {['All', 'Saved', ...PROVINCES.filter((p) => p !== 'All')].map((pv) => {
          const active = province === pv;
          return (
            <m.button
              key={pv}
              type="button"
              whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
              onClick={() => onSelectProvince(pv)}
              aria-pressed={active}
              transition={SPRING.snappy}
              className={`province-pill relative shrink-0 rounded-full px-3.5 py-1 text-[12.5px] border whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#e8b04a] text-[#e8b04a]'
                  : 'border-white/15 text-[#f3efe6] hover:border-[#e8b04a]'
              }`}
            >
              {active &&
                (reducedMotion ? (
                  <span className="absolute inset-0 rounded-full bg-[#e8b04a]/15" />
                ) : (
                  <m.span
                    layoutId="province-pill"
                    className="absolute inset-0 rounded-full border border-[#e8b04a] bg-[#e8b04a]/15"
                    transition={SPRING.snappy}
                  />
                ))}
              <span className="relative z-10">{pv}</span>
            </m.button>
          );
        })}
      </div>

      <div
        role="group"
        aria-label="Filter by interest"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2.5 shrink-0"
      >
        <span
          aria-hidden="true"
          className="inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.12em] text-[#a9a69e] pr-1 shrink-0"
        >
          <Tag size={12} className="text-[#e8b04a]" />
          Interest
        </span>
        {(['All', ...LANDMARK_TAGS] as const).map((tag) => {
          const active = selectedTag === tag;
          const count = tag === 'All' ? null : tagCounts[tag];
          return (
            <m.button
              key={tag}
              type="button"
              whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
              onClick={() => onSelectTag(active && tag !== 'All' ? 'All' : tag)}
              aria-pressed={active}
              transition={SPRING.snappy}
              className={`relative shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] border whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'border-[#e8b04a] text-[#e8b04a]'
                  : count === 0
                    ? 'border-white/10 text-[#a9a69e]/55 hover:border-white/25 hover:text-[#a9a69e]'
                    : 'border-white/12 bg-white/[0.03] text-[#f3efe6]/85 hover:border-[#e8b04a]/70 hover:text-[#f3efe6]'
              }`}
            >
              {active &&
                (reducedMotion ? (
                  <span className="absolute inset-0 rounded-lg bg-[#e8b04a]/15" />
                ) : (
                  <m.span
                    layoutId="interest-tag-pill"
                    className="absolute inset-0 rounded-lg border border-[#e8b04a] bg-[#e8b04a]/15"
                    transition={SPRING.snappy}
                  />
                ))}
              <span className="relative z-10">{tag}</span>
              {count !== null && (
                <span
                  className={`relative z-10 text-[10.5px] tabular-nums ${
                    active ? 'text-[#e8b04a]/90' : 'text-[#a9a69e]/75'
                  }`}
                >
                  {count}
                </span>
              )}
            </m.button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pb-2.5 shrink-0">
        <span className="min-w-0 truncate text-[12px] text-[#a9a69e] tabular-nums">
          {filteredCount} of {LANDMARKS.length} landmarks · {visitedCount} stamped
        </span>
        <div className="ml-auto flex items-center gap-2">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              aria-label="Reset filters"
              className="text-[11.5px] text-[#e8b04a] hover:underline cursor-pointer shrink-0"
            >
              Reset
            </button>
          )}
          <BrowseViewToggle view={view} reducedMotion={reducedMotion} onChange={onSwitchView} />
        </div>
      </div>
    </>
  );
}
