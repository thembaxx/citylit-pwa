import { ArrowsClockwise, Scissors, Trash, X } from '@phosphor-icons/react';
import { AnimatePresence, m } from 'motion/react';
import { ambientAudio } from '../../audio/ambientAudio';
import { DURATION, EASE_SMOOTH_OUT, PRESS_SCALE, SPRING } from '../../lib/motion';
import {
  type CachePruneMode,
  type OfflineCacheSnapshot,
  formatByteSize,
} from '../../services/assetCacheService';
import { AdaptiveDialog } from '../ui/AdaptiveDialog';
import { StorageBreakdownChart } from './StorageBreakdownChart';

type StorageActivityPhase = CachePruneMode | 'refresh' | null;

function AnimatedStorageLoader({
  phase,
  reducedMotion,
}: {
  phase: Exclude<StorageActivityPhase, null>;
  reducedMotion: boolean;
}) {
  const label =
    phase === 'purge-3d'
      ? 'Purging cached 3D assets & OSM tiles…'
      : phase === 'prune-stale'
        ? 'Pruning expired tiles & older textures…'
        : 'Inspecting IndexedDB & offline tile caches…';

  return (
    <m.div
      key={`loader-${phase}`}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
      transition={
        reducedMotion ? { duration: 0 } : { duration: DURATION.fast, ease: EASE_SMOOTH_OUT }
      }
      role="status"
      aria-live="polite"
      className="rounded-xl border border-[#e8b04a]/30 bg-[#12141c]/95 px-4 py-6 flex flex-col items-center justify-center gap-3.5 text-center"
    >
      <div className="relative h-12 w-12 grid place-items-center">
        <m.svg
          viewBox="0 0 48 48"
          className="h-12 w-12"
          animate={reducedMotion ? undefined : { rotate: 360 }}
          transition={
            reducedMotion ? undefined : { repeat: Infinity, duration: 1.4, ease: 'linear' }
          }
        >
          <circle
            cx="24"
            cy="24"
            r="20"
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="3"
          />
          <circle
            cx="24"
            cy="24"
            r="20"
            fill="none"
            stroke="#e8b04a"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="44 84"
          />
        </m.svg>
        <m.div
          className="absolute h-6 w-6 rounded-full border-2 border-transparent border-t-[#38c793] border-r-[#5ec8ff]/70"
          animate={reducedMotion ? undefined : { rotate: -360 }}
          transition={
            reducedMotion ? undefined : { repeat: Infinity, duration: 0.95, ease: 'linear' }
          }
        />
      </div>

      <div className="space-y-1.5 w-full max-w-[260px]">
        <div className="text-[12.5px] font-medium text-[#f3efe6]">{label}</div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <m.div
            className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#e8b04a] via-[#38c793] to-[#5ec8ff]"
            animate={reducedMotion ? { x: '75%' } : { x: ['-100%', '260%'] }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { repeat: Infinity, duration: 1.15, ease: 'easeInOut' }
            }
          />
        </div>
      </div>
    </m.div>
  );
}

function StorageModalHeader({
  isBusy,
  reducedMotion,
  onRefresh,
  onClose,
}: {
  isBusy: boolean;
  reducedMotion: boolean;
  onRefresh: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 mb-4">
      <div>
        <h3 className="font-serif-display italic text-[22px] text-[#f3efe6] m-0">
          3D & Tile Storage
        </h3>
        <p className="m-0 mt-0.5 text-[11.5px] text-[#a9a69e]">
          Inspect cached map tiles & procedural 3D assets
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          disabled={isBusy}
          onClick={() => {
            ambientAudio.playUi('tap', { intensity: 0.55 });
            onRefresh();
          }}
          aria-label="Rescan storage breakdown"
          className="w-8 h-8 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#a9a69e] hover:border-[#e8b04a] hover:text-[#e8b04a] cursor-pointer disabled:opacity-45"
        >
          <ArrowsClockwise size={14} className={isBusy ? 'animate-spin text-[#e8b04a]' : ''} />
        </m.button>
        <m.button
          type="button"
          whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
          onClick={onClose}
          aria-label="Close storage pruning modal"
          className="w-8 h-8 rounded-full grid place-items-center bg-white/[0.06] border border-white/15 text-[#f3efe6] hover:border-[#e8b04a] cursor-pointer"
        >
          <X size={15} />
        </m.button>
      </div>
    </div>
  );
}

function StorageSummaryStats({ snapshot }: { snapshot: OfflineCacheSnapshot }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      <div className="rounded-xl border border-white/10 bg-white/[0.025] px-2.5 py-2">
        <div className="text-[10px] uppercase tracking-[0.1em] text-[#a9a69e]">Prunable 3D</div>
        <div className="mt-0.5 font-mono tabular-nums text-[14px] font-semibold text-[#f3efe6]">
          {formatByteSize(snapshot.totalAssetBytes)}
        </div>
      </div>
      <div className="rounded-xl border border-white/10 bg-white/[0.025] px-2.5 py-2">
        <div className="text-[10px] uppercase tracking-[0.1em] text-[#a9a69e]">Cached items</div>
        <div className="mt-0.5 font-mono tabular-nums text-[14px] font-semibold text-[#e8b04a]">
          {snapshot.totalCachedItems}
        </div>
      </div>
      <div className="rounded-xl border border-white/10 bg-white/[0.025] px-2.5 py-2">
        <div className="text-[10px] uppercase tracking-[0.1em] text-[#a9a69e]">Expired tiles</div>
        <div className="mt-0.5 font-mono tabular-nums text-[14px] font-semibold text-[#38c793]">
          {snapshot.osm.expiredCount}
        </div>
      </div>
    </div>
  );
}

function PruneActionButtons({
  disabled,
  reducedMotion,
  onPrune,
}: {
  disabled: boolean;
  reducedMotion: boolean;
  onPrune: (mode: CachePruneMode) => void;
}) {
  const hoverEffect = disabled || reducedMotion ? undefined : { y: -1 };
  const tapEffect = disabled || reducedMotion ? undefined : { scale: PRESS_SCALE };
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
      <m.button
        type="button"
        whileHover={hoverEffect}
        whileTap={tapEffect}
        transition={SPRING.snappy}
        disabled={disabled}
        onClick={() => onPrune('prune-stale')}
        className="min-h-10 px-3 py-2 rounded-xl border border-[#e8b04a]/45 bg-[#e8b04a]/12 text-[12px] font-medium text-[#f6d58e] hover:bg-[#e8b04a]/20 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Scissors size={14} />
        <span>Prune old tiles & 3D</span>
      </m.button>

      <m.button
        type="button"
        whileHover={hoverEffect}
        whileTap={tapEffect}
        transition={SPRING.snappy}
        disabled={disabled}
        onClick={() => onPrune('purge-3d')}
        className="min-h-10 px-3 py-2 rounded-xl border border-[#ff7a8a]/35 bg-[#ff7a8a]/10 text-[12px] font-medium text-[#ff9da9] hover:bg-[#ff7a8a]/18 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Trash size={14} />
        <span>Purge all 3D & tiles</span>
      </m.button>
    </div>
  );
}

export function StoragePruningModal({
  open,
  snapshot,
  busyMode,
  notice,
  reducedMotion = false,
  onRefresh,
  onPrune,
  onClose,
}: {
  open: boolean;
  snapshot: OfflineCacheSnapshot | null;
  busyMode: StorageActivityPhase;
  notice: string | null;
  reducedMotion?: boolean;
  onRefresh: () => void;
  onPrune: (mode: CachePruneMode) => void;
  onClose: () => void;
}) {
  const isBusy = busyMode !== null || snapshot === null;
  const loaderPhase: Exclude<StorageActivityPhase, null> = busyMode ?? 'refresh';
  const actionsDisabled = isBusy || !snapshot || snapshot.totalCachedItems === 0;

  return (
    <AdaptiveDialog
      open={open}
      onClose={onClose}
      label="Manual offline storage pruning"
      title="Offline Storage & 3D Cache"
      reducedMotion={reducedMotion}
      bottomHeightClass="h-[78%]"
      sheetClassName="px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] overflow-y-auto"
    >
      <StorageModalHeader
        isBusy={isBusy}
        reducedMotion={reducedMotion}
        onRefresh={onRefresh}
        onClose={onClose}
      />

      <div className="space-y-3.5">
        {snapshot && <StorageSummaryStats snapshot={snapshot} />}

        <AnimatePresence mode="wait">
          {isBusy ? (
            <AnimatedStorageLoader phase={loaderPhase} reducedMotion={reducedMotion} />
          ) : (
            <StorageBreakdownChart
              key={`chart-${snapshot.inspectedAt}-${snapshot.totalAssetBytes}`}
              snapshot={snapshot}
              reducedMotion={reducedMotion}
            />
          )}
        </AnimatePresence>

        <PruneActionButtons
          disabled={actionsDisabled}
          reducedMotion={reducedMotion}
          onPrune={onPrune}
        />

        <AnimatePresence mode="wait">
          <m.p
            key={notice ?? 'default-storage-hint'}
            initial={reducedMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: DURATION.fast }}
            className="m-0 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-[#a9a69e] leading-relaxed"
          >
            {notice ??
              'Prune old tiles & 3D keeps your 3 latest map patches, active theme thumbnails, and essential surface maps. Passport stamps and journal photos are never touched.'}
          </m.p>
        </AnimatePresence>
      </div>
    </AdaptiveDialog>
  );
}
