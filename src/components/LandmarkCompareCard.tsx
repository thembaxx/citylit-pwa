import { ArrowsLeftRight } from '@phosphor-icons/react';
import { LANDMARKS } from '../data/landmarks';
import { formatMetres, SCALE_FACTS } from '../data/scaleFacts';
import { getBestMonths } from '../data/weatherData';

interface LandmarkCompareCardProps {
  indexA: number;
  indexB: number;
  visited: ReadonlySet<number>;
  onChangeA: (index: number) => void;
  onChangeB: (index: number) => void;
}

/** Side-by-side comparison card for any two curated landmarks. */
export function LandmarkCompareCard({
  indexA,
  indexB,
  visited,
  onChangeA,
  onChangeB,
}: LandmarkCompareCardProps) {
  const lmA = LANDMARKS[indexA] ?? LANDMARKS[0];
  const lmB = LANDMARKS[indexB] ?? LANDMARKS[1] ?? LANDMARKS[0];
  const magA = SCALE_FACTS[lmA.k]?.magnitudeM ?? 0;
  const magB = SCALE_FACTS[lmB.k]?.magnitudeM ?? 0;
  const ratio =
    magA > 0 && magB > 0
      ? magA >= magB
        ? `${(magA / magB).toFixed(magA / magB >= 10 ? 0 : 1)}× larger`
        : `${(magB / magA).toFixed(magB / magA >= 10 ? 0 : 1)}× larger`
      : '—';
  const largerName = magA >= magB ? lmA.k : lmB.k;

  const renderSlot = (
    label: string,
    idx: number,
    lm: typeof lmA,
    mag: number,
    onChange: (next: number) => void
  ) => (
    <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 space-y-1.5">
      <select
        aria-label={`Select comparison landmark ${label}`}
        value={idx}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-lg border border-white/15 bg-[#121319] px-2 py-1 text-[11.5px] font-medium text-[#f3efe6] focus-visible:outline-2 focus-visible:outline-[#e8b04a]"
      >
        {LANDMARKS.map((item, i) => (
          <option key={item.k} value={i}>
            {item.k}
          </option>
        ))}
      </select>
      <div className="flex items-center justify-between gap-1 text-[11px]">
        <span className="font-mono tabular-nums text-[#e8b04a]">
          {mag > 0 ? formatMetres(mag) : '—'}
        </span>
        <span
          className={`rounded-full px-1.5 py-px text-[9.5px] border ${
            visited.has(idx)
              ? 'border-[#5cd6a9]/50 text-[#7de3bc] bg-[#38c793]/15'
              : 'border-white/10 text-[#a9a69e]'
          }`}
        >
          {visited.has(idx) ? 'Visited' : 'Unvisited'}
        </span>
      </div>
      <div className="text-[10.5px] text-[#a9a69e] capitalize truncate">
        {lm.biome} · {lm.c.split(' · ')[1] ?? lm.c}
      </div>
      <div className="text-[10px] text-[#7f7d77] truncate">Best: {getBestMonths(idx)}</div>
    </div>
  );

  return (
    <div
      data-landmark-compare=""
      className="shrink-0 rounded-2xl border border-[#e8b04a]/25 bg-[#e8b04a]/[0.04] p-2.5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2 text-[10.5px]">
        <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.12em] text-[#e8b04a]">
          <ArrowsLeftRight size={13} /> Compare two
        </span>
        <span className="font-mono tabular-nums text-[#d6d1c6] truncate">
          {magA > 0 && magB > 0 ? `${largerName} is ${ratio}` : 'Select two sites'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {renderSlot('A', indexA, lmA, magA, onChangeA)}
        {renderSlot('B', indexB, lmB, magB, onChangeB)}
      </div>
    </div>
  );
}
