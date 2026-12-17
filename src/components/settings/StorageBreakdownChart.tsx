import { useState } from 'react';
import { m } from 'motion/react';
import { DURATION, EASE_SMOOTH_OUT, SPRING } from '../../lib/motion';
import {
  type OfflineCacheSnapshot,
  type StorageBreakdownRow,
  buildStorageBreakdown,
  formatByteSize,
} from '../../services/assetCacheService';

function CompositionRibbon({
  rows,
  focusedId,
  reducedMotion,
  onSelect,
}: {
  rows: readonly StorageBreakdownRow[];
  focusedId: StorageBreakdownRow['id'] | null;
  reducedMotion: boolean;
  onSelect: (id: StorageBreakdownRow['id'] | null) => void;
}) {
  const activeRows = rows.filter((row) => row.bytes > 0);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[10.5px] text-[#a9a69e]">
        <span>Storage composition</span>
        <span className="font-mono tabular-nums text-[#f3efe6]">
          {formatByteSize(rows.reduce((sum, row) => sum + row.bytes, 0))} tracked
        </span>
      </div>
      <div
        role="img"
        aria-label="Proportional breakdown bar of cached tiles, 3D assets, and app storage"
        className="h-3 w-full rounded-full bg-white/[0.06] overflow-hidden flex gap-0.5 p-0.5 border border-white/10"
      >
        {activeRows.length === 0 ? (
          <div className="h-full w-full rounded-full bg-white/[0.04]" />
        ) : (
          activeRows.map((row) => {
            const dimmed = focusedId !== null && focusedId !== row.id;
            return (
              <m.button
                key={row.id}
                type="button"
                aria-label={`${row.label}: ${formatByteSize(row.bytes)} (${row.sharePct}%)`}
                onMouseEnter={() => onSelect(row.id)}
                onMouseLeave={() => onSelect(null)}
                onFocus={() => onSelect(row.id)}
                onBlur={() => onSelect(null)}
                initial={reducedMotion ? false : { flexGrow: 0.001, opacity: 0.5 }}
                animate={{
                  flexGrow: Math.max(4, row.sharePct),
                  opacity: dimmed ? 0.38 : 1,
                }}
                transition={reducedMotion ? { duration: 0 } : SPRING.morph}
                className="h-full min-w-[6px] rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white"
                style={{ backgroundColor: row.color }}
              />
            );
          })
        )}
      </div>
    </div>
  );
}

function BreakdownBarRow({
  row,
  idx,
  focused,
  reducedMotion,
  onFocus,
}: {
  row: StorageBreakdownRow;
  idx: number;
  focused: boolean;
  reducedMotion: boolean;
  onFocus: (id: StorageBreakdownRow['id'] | null) => void;
}) {
  const pctWidth = row.bytes > 0 ? Math.max(3, Math.round(row.fillRatio * 100)) : 0;
  return (
    <button
      type="button"
      aria-label={`${row.label}: ${formatByteSize(row.bytes)}, ${row.sharePct}% share`}
      onMouseEnter={() => onFocus(row.id)}
      onMouseLeave={() => onFocus(null)}
      onFocus={() => onFocus(row.id)}
      onBlur={() => onFocus(null)}
      className={`w-full text-left rounded-lg px-2 py-1.5 transition-colors cursor-pointer ${
        focused ? 'bg-white/[0.06]' : 'hover:bg-white/[0.035]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11.5px]">
        <span className="inline-flex items-center gap-1.5 min-w-0 text-[#e7e2d8]">
          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: row.color }} />
          <span className="truncate font-medium">{row.label}</span>
          {!row.prunable && (
            <span className="shrink-0 rounded px-1 py-0.2 text-[9px] uppercase tracking-wider border border-white/12 text-[#a9a69e]">
              Protected
            </span>
          )}
        </span>
        <span className="shrink-0 font-mono tabular-nums text-[11px] text-[#d6d1c6]">
          {formatByteSize(row.bytes)}
          <span className="text-[#8f8d87]">
            {' '}
            ({row.itemCount} {row.itemUnit})
          </span>
        </span>
      </div>

      <div className="relative mt-1.5 h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/[0.08]"
        />
        <m.div
          initial={reducedMotion ? false : { width: 0 }}
          animate={{ width: `${pctWidth}%` }}
          transition={reducedMotion ? { duration: 0 } : { ...SPRING.morph, delay: idx * 0.04 }}
          className="h-full rounded-full"
          style={{
            backgroundColor: row.color,
            boxShadow: focused ? `0 0 10px ${row.color}66` : undefined,
          }}
        />
      </div>

      <div className="mt-1 flex items-center justify-between text-[10px] text-[#8f8d87]">
        <span>{row.prunable ? 'Eligible for manual pruning' : 'App shell & runtime'}</span>
        <span className="font-mono tabular-nums">{row.sharePct}% share</span>
      </div>
    </button>
  );
}

export function StorageBreakdownChart({
  snapshot,
  reducedMotion = false,
}: {
  snapshot: OfflineCacheSnapshot;
  reducedMotion?: boolean;
}) {
  const [focusedId, setFocusedId] = useState<StorageBreakdownRow['id'] | null>(null);
  const rows = buildStorageBreakdown(snapshot);

  return (
    <m.div
      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reducedMotion ? { duration: 0 } : { duration: DURATION.fast, ease: EASE_SMOOTH_OUT }
      }
      className="rounded-xl border border-white/10 bg-white/[0.025] p-3 space-y-3"
    >
      <CompositionRibbon
        rows={rows}
        focusedId={focusedId}
        reducedMotion={reducedMotion}
        onSelect={setFocusedId}
      />

      <div role="list" aria-label="Storage breakdown bar chart" className="space-y-1">
        {rows.map((row, idx) => (
          <BreakdownBarRow
            key={row.id}
            row={row}
            idx={idx}
            focused={focusedId === row.id}
            reducedMotion={reducedMotion}
            onFocus={setFocusedId}
          />
        ))}
      </div>
    </m.div>
  );
}
