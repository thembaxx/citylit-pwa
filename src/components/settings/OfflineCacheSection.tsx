import { ArrowsClockwise, ChartBar, HardDrive } from '@phosphor-icons/react';
import { m } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { ambientAudio } from '../../audio/ambientAudio';
import { PRESS_SCALE } from '../../lib/motion';
import {
  type CachePruneMode,
  type OfflineCacheSnapshot,
  type PruneAssetCacheResult,
  formatByteSize,
  inspectOfflineAssetCache,
  pruneOfflineAssetStorage,
} from '../../services/assetCacheService';
import type { ThemeSetting } from '../../types/citylit';
import { StoragePruningModal } from './StoragePruningModal';

const STATUS_BADGES: Record<
  OfflineCacheSnapshot['status'],
  { label: string; dotClass: string; badgeClass: string }
> = {
  'offline-ready': {
    label: 'Offline ready',
    dotClass: 'bg-[#38c793]',
    badgeClass: 'border-[#5cd6a9]/40 bg-[#38c793]/14 text-[#7de3bc]',
  },
  'cached-partial': {
    label: 'Partially cached',
    dotClass: 'bg-[#e8b04a]',
    badgeClass: 'border-[#e8b04a]/45 bg-[#e8b04a]/14 text-[#f6d58e]',
  },
  empty: {
    label: 'No offline cache',
    dotClass: 'bg-[#8f8d87]',
    badgeClass: 'border-white/15 bg-white/[0.04] text-[#a9a69e]',
  },
};

function CacheStatusBadge({ snapshot }: { snapshot: OfflineCacheSnapshot | null }) {
  if (!snapshot) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-0.5 text-[10.5px] text-[#a9a69e]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#a9a69e] animate-pulse" />
        Scanning…
      </span>
    );
  }
  const style = STATUS_BADGES[snapshot.status];
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium ${style.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
      <span>{style.label}</span>
      {!snapshot.online && <span className="opacity-75">· Offline</span>}
    </span>
  );
}

function CacheBreakdownSummary({ snapshot }: { snapshot: OfflineCacheSnapshot }) {
  const tileRatio =
    snapshot.osm.maxBytes > 0
      ? Math.min(100, Math.round((snapshot.osm.bytes / snapshot.osm.maxBytes) * 100))
      : 0;
  const threeDBytes =
    snapshot.textures.estimatedBytes +
    snapshot.geometries.estimatedBytes +
    snapshot.thumbnails.estimatedBytes;
  const tileCountLabel = `${snapshot.osm.entryCount} patch${snapshot.osm.entryCount === 1 ? '' : 'es'}`;
  const geocodeSuffix =
    snapshot.geocodeTileCount > 0 ? ` · ${snapshot.geocodeTileCount} geocode` : '';
  const shellLabel =
    snapshot.shellAssetCount > 0
      ? `Precached (${snapshot.shellAssetCount} files)`
      : snapshot.swActive
        ? 'Service worker active'
        : 'Runtime cache only';

  return (
    <div className="space-y-2 text-[11.5px]">
      <div>
        <div className="flex items-center justify-between gap-2 text-[#d6d1c6]">
          <span>OSM terrain & building tiles</span>
          <span className="font-mono tabular-nums text-[#a9a69e]">
            {tileCountLabel}
            {geocodeSuffix} · {formatByteSize(snapshot.osm.bytes)}
          </span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full rounded-full bg-[#e8b04a] transition-[width] duration-300"
            style={{ width: `${Math.max(snapshot.osm.bytes > 0 ? 4 : 0, tileRatio)}%` }}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.07] text-[#d6d1c6]">
        <span>Cached 3D surfaces, meshes & thumbs</span>
        <span className="font-mono tabular-nums text-[#a9a69e]">
          {snapshot.textures.storedCount} maps · {snapshot.geometries.storedCount} meshes ·{' '}
          {snapshot.thumbnails.thumbnailCount} thumbs · {formatByteSize(threeDBytes)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.07] text-[#a9a69e]">
        <span>App shell & browser storage</span>
        <span className="font-mono tabular-nums text-[10.5px]">
          {shellLabel}
          {snapshot.originUsageBytes !== null
            ? ` · ${formatByteSize(snapshot.originUsageBytes)} used`
            : ''}
        </span>
      </div>
    </div>
  );
}

const waitLoaderSettled = (reducedMotion: boolean) =>
  reducedMotion
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        window.setTimeout(resolve, 420);
      });

export function OfflineCacheSection({
  open,
  activeTheme,
  reducedMotion = false,
  onPruned,
}: {
  open: boolean;
  activeTheme?: ThemeSetting;
  reducedMotion?: boolean;
  onPruned?: (result: PruneAssetCacheResult) => void;
}) {
  const [snapshot, setSnapshot] = useState<OfflineCacheSnapshot | null>(null);
  const [busyMode, setBusyMode] = useState<CachePruneMode | 'refresh' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pruneModalOpen, setPruneModalOpen] = useState(false);

  const refresh = useCallback(async () => {
    setBusyMode('refresh');
    try {
      const [next] = await Promise.all([
        inspectOfflineAssetCache(),
        waitLoaderSettled(reducedMotion),
      ]);
      setSnapshot(next);
    } finally {
      setBusyMode(null);
    }
  }, [reducedMotion]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    void inspectOfflineAssetCache().then((next) => {
      if (!cancelled) setSnapshot(next);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handlePrune = async (mode: CachePruneMode) => {
    if (busyMode !== null) return;
    setBusyMode(mode);
    try {
      const [result] = await Promise.all([
        pruneOfflineAssetStorage(mode, activeTheme),
        waitLoaderSettled(reducedMotion),
      ]);
      setSnapshot(result.snapshot);
      if (result.removedItems === 0 && result.freedBytes === 0) {
        ambientAudio.playUi('tick', { intensity: 0.55 });
        setNotice('Nothing older or expired to prune.');
      } else {
        ambientAudio.playUi(mode === 'purge-3d' ? 'toggle' : 'success', { intensity: 0.72 });
        setNotice(
          `Freed ${formatByteSize(result.freedBytes)} (${result.removedItems} cached item${result.removedItems === 1 ? '' : 's'})`
        );
      }
      onPruned?.(result);
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <>
      <section
        aria-label="Offline tile cache and 3D asset storage"
        className="pt-4.5 border-t border-white/10 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[14px] text-[#f3efe6] inline-flex items-center gap-2">
            <HardDrive size={15} className="text-[#e8b04a]" />
            Offline tile & 3D cache
          </span>
          <div className="flex items-center gap-1.5">
            <CacheStatusBadge snapshot={snapshot} />
            <m.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
              disabled={busyMode !== null}
              onClick={() => {
                ambientAudio.playUi('tap', { intensity: 0.55 });
                setNotice(null);
                void refresh();
              }}
              aria-label="Refresh offline cache status"
              title="Refresh cache status"
              className="w-7 h-7 rounded-full grid place-items-center border border-white/12 bg-white/[0.04] text-[#a9a69e] hover:border-[#e8b04a]/50 hover:text-[#e8b04a] cursor-pointer disabled:opacity-45"
            >
              <ArrowsClockwise
                size={13}
                className={busyMode === 'refresh' ? 'animate-spin text-[#e8b04a]' : ''}
              />
            </m.button>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3 space-y-3">
          {snapshot ? (
            <CacheBreakdownSummary snapshot={snapshot} />
          ) : (
            <div className="h-16 rounded-lg bg-white/[0.03] animate-pulse" />
          )}

          <m.button
            type="button"
            whileTap={reducedMotion ? undefined : { scale: PRESS_SCALE }}
            onClick={() => {
              ambientAudio.playUi('open');
              setNotice(null);
              setPruneModalOpen(true);
              void refresh();
            }}
            className="w-full min-h-9 px-3 py-1.5 rounded-lg border border-[#e8b04a]/40 bg-[#e8b04a]/10 text-[12px] font-medium text-[#f6d58e] hover:bg-[#e8b04a]/18 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ChartBar size={14} />
            <span>Storage breakdown & manual pruning</span>
          </m.button>
        </div>
      </section>

      <StoragePruningModal
        open={open && pruneModalOpen}
        snapshot={snapshot}
        busyMode={busyMode}
        notice={notice}
        reducedMotion={reducedMotion}
        onRefresh={() => {
          setNotice(null);
          void refresh();
        }}
        onPrune={(mode) => void handlePrune(mode)}
        onClose={() => {
          ambientAudio.playUi('close');
          setPruneModalOpen(false);
        }}
      />
    </>
  );
}
