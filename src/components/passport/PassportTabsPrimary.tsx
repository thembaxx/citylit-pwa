import { ArrowUpRight, Ruler } from '@phosphor-icons/react';
import { lazy, Suspense } from 'react';
import { m } from 'motion/react';
import type { EasterEgg } from '../../data/easterEggs';
import type { LANDMARKS } from '../../data/landmarks';
import { SPRING, revealItem, revealVariants } from '../../lib/motion';
import type { ProvinceStatRow } from '../PassportStatsChart';

const PassportStatsChart = lazy(() => import('../PassportStatsChart'));

function ProvinceRing({
  ratio,
  label,
  sub,
  reducedMotion,
  index,
}: {
  ratio: number;
  label: string;
  sub: string;
  reducedMotion: boolean;
  index: number;
}) {
  const r = 24;
  const circ = 2 * Math.PI * r;
  return (
    <m.div
      variants={reducedMotion ? undefined : revealItem}
      className="flex flex-col items-center text-center p-3 rounded-xl bg-white/[0.04] border border-white/10"
    >
      <svg viewBox="0 0 60 60" className="w-14 h-14 -rotate-90">
        <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
        <m.circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          stroke="#e8b04a"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: circ * (1 - ratio) }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { ...SPRING.morph, delay: Math.min(index * 0.04, 0.28) }
          }
        />
      </svg>
      <div className="text-[12px] font-medium text-[#f3efe6] mt-2 leading-tight">{label}</div>
      <div className="text-[11px] font-mono tabular-nums text-[#a9a69e] mt-1">{sub}</div>
    </m.div>
  );
}

export function PassportStampsTab({
  provinceStats,
  reducedMotion,
}: {
  provinceStats: ProvinceStatRow[];
  reducedMotion: boolean;
}) {
  return (
    <m.div
      key="stamps-tab"
      variants={reducedMotion ? undefined : revealVariants}
      initial={reducedMotion ? false : 'initial'}
      animate="animate"
      className="grid grid-cols-3 gap-3"
    >
      {provinceStats.map((row, i) => (
        <ProvinceRing
          key={row.province}
          ratio={row.visited / Math.max(1, row.total)}
          label={row.province}
          sub={`${row.visited}/${row.total}`}
          reducedMotion={reducedMotion}
          index={i}
        />
      ))}
    </m.div>
  );
}

export function PassportStatsTab({
  provinceStats,
  unexploredProvinces,
  totalVisited,
  totalCount,
  provinceCount,
  reducedMotion,
  onOpenRuler,
}: {
  provinceStats: ProvinceStatRow[];
  unexploredProvinces: string[];
  totalVisited: number;
  totalCount: number;
  provinceCount: number;
  reducedMotion: boolean;
  onOpenRuler?: () => void;
}) {
  return (
    <div key="stats-tab" className="space-y-3">
      {onOpenRuler && (
        <button
          type="button"
          onClick={onOpenRuler}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#e8b04a]/10 border border-[#e8b04a]/30 text-[12.5px] text-[#f3efe6] hover:border-[#e8b04a] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Ruler size={15} className="text-[#e8b04a]" />
            Compare all landmark heights on a ruler
          </span>
          <ArrowUpRight size={14} className="text-[#e8b04a]" />
        </button>
      )}
      <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5">
        <div className="flex items-center justify-between text-[11px] text-[#a9a69e] mb-2">
          <span>Visited landmarks by province</span>
          <span className="inline-flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-[#f3efe6]">
              <span className="w-2 h-2 rounded-xs bg-[#e8b04a]" />
              Visited
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-xs bg-white/15" />
              Unexplored
            </span>
          </span>
        </div>

        <div className="w-full h-[270px]">
          <Suspense fallback={<div className="w-full h-full shimmer-bg rounded-xl" />}>
            <PassportStatsChart data={provinceStats} reducedMotion={reducedMotion} />
          </Suspense>
        </div>
      </div>

      <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 text-[12px] text-[#a9a69e]">
        {unexploredProvinces.length > 0 ? (
          <>
            <span className="text-[#f3efe6] font-medium">Yet to explore: </span>
            {unexploredProvinces.join(', ')}
          </>
        ) : totalVisited < totalCount ? (
          <>
            <span className="text-[#f3efe6] font-medium">All provinces unlocked! </span>
            {totalCount - totalVisited} landmark
            {totalCount - totalVisited === 1 ? '' : 's'} left to stamp.
          </>
        ) : (
          <span className="text-[#e8b04a] font-medium">
            Every landmark across all {provinceCount} provinces has been stamped.
          </span>
        )}
      </div>
    </div>
  );
}

export function PassportHiddenTab({
  eggRows,
  foundEggs,
  visited,
  onResetEggs,
}: {
  eggRows: Array<{ lm: (typeof LANDMARKS)[number]; index: number; egg: EasterEgg | undefined }>;
  foundEggs: ReadonlySet<string>;
  visited: ReadonlySet<number>;
  onResetEggs?: () => void;
}) {
  return (
    <div key="hidden-tab" className="space-y-3">
      <p className="text-[12px] text-[#a9a69e] leading-relaxed m-0">
        Each diorama hides one tiny prop. Visited sites show their clue; the rest stay a surprise.
        Tap one in the 3D scene to add it to your passport.
      </p>
      <ul className="m-0 p-0 list-none divide-y divide-white/10 max-h-[44vh] overflow-y-auto overscroll-contain rounded-xl border border-white/10 bg-white/[0.02]">
        {eggRows.map(({ lm, index, egg }) => {
          if (!egg) return null;
          const found = foundEggs.has(egg.id);
          return (
            <li key={egg.id} className="px-3.5 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12.5px] text-[#f3efe6]">
                    {lm.k}
                    {found && (
                      <span className="ml-2 text-[11px] text-[#7dffb0]">· {egg.label}</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#a9a69e] mt-0.5">
                    {found
                      ? egg.fact
                      : visited.has(index)
                        ? egg.hint
                        : 'Visit this landmark to unlock its clue.'}
                  </div>
                </div>
                <span
                  className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${found ? 'bg-[#7dffb0]' : 'bg-white/20'}`}
                  aria-hidden="true"
                />
              </div>
            </li>
          );
        })}
      </ul>
      {onResetEggs && (
        <button
          type="button"
          onClick={onResetEggs}
          className="text-[11.5px] text-[#a9a69e] hover:text-[#ff7a8a] transition-colors cursor-pointer"
        >
          Reset hidden details
        </button>
      )}
    </div>
  );
}
