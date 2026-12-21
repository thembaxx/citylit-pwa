import { m } from 'motion/react';
import { useState } from 'react';
import { DURATION, EASE_SMOOTH_OUT } from '../lib/motion';

export interface ProvinceStatRow {
  province: string;
  visited: number;
  remaining: number;
  total: number;
}

interface PassportStatsChartProps {
  data: ProvinceStatRow[];
  reducedMotion: boolean;
}

export default function PassportStatsChart({ data, reducedMotion }: PassportStatsChartProps) {
  const [hoveredProvince, setHoveredProvince] = useState<string | null>(null);
  const maxTotal = Math.max(1, ...data.map((row) => row.total));
  const axisTicks = Array.from({ length: maxTotal + 1 }, (_, i) => i).filter((value) => {
    if (maxTotal <= 6) return true;
    const step = Math.ceil(maxTotal / 5);
    return value === 0 || value === maxTotal || value % step === 0;
  });

  const activeRow = hoveredProvince
    ? (data.find((row) => row.province === hoveredProvince) ?? null)
    : null;

  return (
    <div
      className="relative w-full h-full flex flex-col justify-between select-none"
      role="img"
      aria-label={`Visited landmarks by province: ${data.map((row) => `${row.province} ${row.visited} of ${row.total}`).join(', ')}`}
    >
      <div className="relative flex-1 flex flex-col justify-center gap-2 pr-3">
        {/* Vertical grid lines aligned behind the bar tracks */}
        <div
          className="pointer-events-none absolute inset-y-1 left-[112px] right-3"
          aria-hidden="true"
        >
          {axisTicks.map((tick) => {
            const pct = (tick / maxTotal) * 100;
            return (
              <span
                key={tick}
                style={{ left: `${pct}%` }}
                className="absolute inset-y-0 border-l border-dashed border-white/[0.08]"
              />
            );
          })}
        </div>

        {data.map((row, i) => {
          const isActive = hoveredProvince === row.province;
          const totalPct = (row.total / maxTotal) * 100;
          const visitedPct = row.total > 0 ? (row.visited / row.total) * 100 : 0;
          return (
            <div
              key={row.province}
              onMouseEnter={() => setHoveredProvince(row.province)}
              onMouseLeave={() =>
                setHoveredProvince((prev) => (prev === row.province ? null : prev))
              }
              className={`relative z-10 flex items-center gap-2.5 rounded-md py-0.5 transition-colors ${
                isActive ? 'bg-white/[0.04]' : ''
              }`}
            >
              <span
                className={`w-[102px] shrink-0 text-right text-[11px] truncate transition-colors ${
                  isActive ? 'text-[#f3efe6] font-medium' : 'text-[#d6d1c6]'
                }`}
              >
                {row.province}
              </span>
              <div className="flex-1 h-3.5 flex items-center">
                <div
                  className="h-full rounded-sm bg-white/[0.12] overflow-hidden flex"
                  style={{ width: `${totalPct}%` }}
                >
                  {row.visited > 0 && (
                    <m.div
                      initial={reducedMotion ? false : { scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : {
                              duration: DURATION.emphasis,
                              ease: EASE_SMOOTH_OUT,
                              delay: Math.min(i * 0.03, 0.24),
                            }
                      }
                      style={{ width: `${visitedPct}%` }}
                      className="h-full origin-left bg-[#e8b04a]"
                    />
                  )}
                </div>
              </div>
              <span className="w-8 shrink-0 text-right font-mono tabular-nums text-[10.5px] text-[#a9a69e]">
                {row.visited}/{row.total}
              </span>
            </div>
          );
        })}
      </div>

      {/* Horizontal numeric axis */}
      <div className="relative h-5 mt-1 ml-[112px] mr-11 border-t border-white/[0.12]">
        {axisTicks.map((tick) => {
          const pct = (tick / maxTotal) * 100;
          return (
            <span
              key={tick}
              style={{ left: `${pct}%` }}
              className="absolute top-1 -translate-x-1/2 font-mono tabular-nums text-[10px] text-[#a9a69e]"
            >
              {tick}
            </span>
          );
        })}
      </div>

      {activeRow && (
        <div
          className="pointer-events-none absolute top-1 right-1 rounded-xl bg-[#181a24] border border-white/15 px-3 py-2 shadow-xl text-[12px]"
          aria-hidden="true"
        >
          <div className="font-medium text-[#f3efe6]">{activeRow.province}</div>
          <div className="mt-1 flex items-center gap-3 font-mono tabular-nums text-[11px]">
            <span className="text-[#e8b04a]">{activeRow.visited} visited</span>
            <span className="text-[#a9a69e]">{activeRow.remaining} left</span>
          </div>
        </div>
      )}
    </div>
  );
}
