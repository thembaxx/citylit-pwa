import {
  inspectGeometryCache,
  pruneGeometryCache,
  type GeometryCacheStats,
} from '../three/geometryCache.ts';
import {
  inspectProceduralTextureCache,
  pruneProceduralTextureCache,
  type TextureCacheStats,
} from '../three/textureCache.ts';
import {
  inspectThumbnailCache,
  pruneThumbnailCache,
  type ThumbnailCacheStats,
} from '../three/thumbnailCache.ts';
import type { ThemeSetting } from '../types/citylit';
import { inspectOsmTileCache, pruneOsmTileCache, type OsmTileCacheStats } from './osmService.ts';

const GEOCODE_CACHE_NAME = 'citylit-geocode';
const MAX_GEOCODE_AFTER_PRUNE = 12;
const KEEP_RECENT_OSM_TILES = 3;
const KEEP_ESSENTIAL_TEXTURES = 6;
const KEEP_RECENT_GEOMETRIES = 160;
const KEEP_GEOMETRY_BYTES_AFTER_PRUNE = 12 * 1024 * 1024;

export type OfflineTileCacheStatus = 'offline-ready' | 'cached-partial' | 'empty';
export type CachePruneMode = 'prune-stale' | 'purge-3d';

export interface OfflineCacheSnapshot {
  readonly status: OfflineTileCacheStatus;
  readonly online: boolean;
  readonly swActive: boolean;
  readonly shellAssetCount: number;
  readonly geocodeTileCount: number;
  readonly osm: OsmTileCacheStats;
  readonly textures: TextureCacheStats;
  readonly geometries: GeometryCacheStats;
  readonly thumbnails: ThumbnailCacheStats;
  readonly totalAssetBytes: number;
  readonly totalCachedItems: number;
  readonly originUsageBytes: number | null;
  readonly originQuotaBytes: number | null;
  readonly inspectedAt: number;
}

export interface PruneAssetCacheResult {
  readonly mode: CachePruneMode;
  readonly removedItems: number;
  readonly freedBytes: number;
  readonly snapshot: OfflineCacheSnapshot;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function inspectBrowserCaches(): Promise<{
  swActive: boolean;
  shellAssetCount: number;
  geocodeTileCount: number;
}> {
  const swActive =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    Boolean(navigator.serviceWorker.controller);

  if (typeof caches === 'undefined') {
    return { swActive, shellAssetCount: 0, geocodeTileCount: 0 };
  }

  let shellAssetCount = 0;
  let geocodeTileCount = 0;
  try {
    const keys = await caches.keys();
    for (const key of keys) {
      if (key.startsWith('workbox-precache')) {
        const cache = await caches.open(key);
        const entries = await cache.keys();
        shellAssetCount += entries.length;
      } else if (key === GEOCODE_CACHE_NAME) {
        const cache = await caches.open(key);
        const entries = await cache.keys();
        geocodeTileCount += entries.length;
      }
    }
  } catch {
    // Ignore restricted cache storage access in sandboxed contexts.
  }

  return { swActive, shellAssetCount, geocodeTileCount };
}

async function inspectOriginQuota(): Promise<{
  usageBytes: number | null;
  quotaBytes: number | null;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usageBytes: null, quotaBytes: null };
  }
  try {
    const est = await navigator.storage.estimate();
    return {
      usageBytes: typeof est.usage === 'number' ? est.usage : null,
      quotaBytes: typeof est.quota === 'number' ? est.quota : null,
    };
  } catch {
    return { usageBytes: null, quotaBytes: null };
  }
}

async function pruneGeocodeCache(mode: CachePruneMode): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  try {
    const has = await caches.has(GEOCODE_CACHE_NAME);
    if (!has) return 0;
    const cache = await caches.open(GEOCODE_CACHE_NAME);
    const reqs = await cache.keys();
    if (mode === 'purge-3d') {
      await caches.delete(GEOCODE_CACHE_NAME);
      return reqs.length;
    }
    if (reqs.length <= MAX_GEOCODE_AFTER_PRUNE) return 0;
    const stale = reqs.slice(0, reqs.length - MAX_GEOCODE_AFTER_PRUNE);
    await Promise.all(stale.map((req) => cache.delete(req)));
    return stale.length;
  } catch {
    return 0;
  }
}

export function resolveOfflineCacheStatus(input: {
  shellAssetCount: number;
  osmEntryCount: number;
  geocodeTileCount: number;
  textureCount: number;
  geometryCount?: number;
  thumbnailBundleCount: number;
}): OfflineTileCacheStatus {
  const hasTiles = input.osmEntryCount > 0 || input.geocodeTileCount > 0;
  const has3DAssets =
    input.textureCount > 0 || (input.geometryCount ?? 0) > 0 || input.thumbnailBundleCount > 0;
  if (input.shellAssetCount > 0 || (hasTiles && has3DAssets)) {
    return 'offline-ready';
  }
  if (hasTiles || has3DAssets) {
    return 'cached-partial';
  }
  return 'empty';
}

/** Gather a live telemetry snapshot of offline tiles, cached 3D assets, and PWA shell precache. */
export async function inspectOfflineAssetCache(now = Date.now()): Promise<OfflineCacheSnapshot> {
  const osm = inspectOsmTileCache(now);
  const [textures, geometries, thumbnails, browserCaches, quota] = await Promise.all([
    inspectProceduralTextureCache(),
    inspectGeometryCache(),
    inspectThumbnailCache(),
    inspectBrowserCaches(),
    inspectOriginQuota(),
  ]);

  const totalAssetBytes =
    osm.bytes + textures.estimatedBytes + geometries.estimatedBytes + thumbnails.estimatedBytes;
  const totalCachedItems =
    osm.entryCount +
    browserCaches.geocodeTileCount +
    textures.storedCount +
    geometries.storedCount +
    thumbnails.bundleCount;

  const status = resolveOfflineCacheStatus({
    shellAssetCount: browserCaches.shellAssetCount,
    osmEntryCount: osm.entryCount,
    geocodeTileCount: browserCaches.geocodeTileCount,
    textureCount: textures.storedCount,
    geometryCount: geometries.storedCount,
    thumbnailBundleCount: thumbnails.bundleCount,
  });

  return {
    status,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    swActive: browserCaches.swActive,
    shellAssetCount: browserCaches.shellAssetCount,
    geocodeTileCount: browserCaches.geocodeTileCount,
    osm,
    textures,
    geometries,
    thumbnails,
    totalAssetBytes,
    totalCachedItems,
    originUsageBytes: quota.usageBytes,
    originQuotaBytes: quota.quotaBytes,
    inspectedAt: now,
  };
}

/** Manually prune cached 3D assets and OSM map tiles without deleting user journal or passport data. */
export async function pruneOfflineAssetStorage(
  mode: CachePruneMode,
  activeTheme?: ThemeSetting
): Promise<PruneAssetCacheResult> {
  const clearAll = mode === 'purge-3d';
  const osmResult = pruneOsmTileCache(
    clearAll ? { clearAll: true } : { keepLatest: KEEP_RECENT_OSM_TILES }
  );
  const [texResult, geoResult, thumbResult, geocodeRemoved] = await Promise.all([
    pruneProceduralTextureCache(
      clearAll ? { clearAll: true } : { maxEntries: KEEP_ESSENTIAL_TEXTURES }
    ),
    pruneGeometryCache(
      clearAll
        ? { clearAll: true }
        : {
            maxEntries: KEEP_RECENT_GEOMETRIES,
            maxBytes: KEEP_GEOMETRY_BYTES_AFTER_PRUNE,
          }
    ),
    pruneThumbnailCache(clearAll ? { clearAll: true } : { keepTheme: activeTheme }),
    pruneGeocodeCache(mode),
  ]);

  const snapshot = await inspectOfflineAssetCache();
  return {
    mode,
    removedItems:
      osmResult.removedCount +
      texResult.removedCount +
      geoResult.removedCount +
      thumbResult.removedCount +
      geocodeRemoved,
    freedBytes:
      osmResult.freedBytes + texResult.freedBytes + geoResult.freedBytes + thumbResult.freedBytes,
    snapshot,
  };
}

export interface StorageBreakdownRow {
  readonly id: 'osm-tiles' | '3d-textures' | '3d-geometries' | '3d-thumbnails' | 'app-precache';
  readonly label: string;
  readonly bytes: number;
  readonly itemCount: number;
  readonly itemUnit: string;
  readonly sharePct: number;
  readonly fillRatio: number;
  readonly color: string;
  readonly prunable: boolean;
}

/** Build ordered category rows with normalized percentages and bar ratios for the storage chart. */
export function buildStorageBreakdown(
  snapshot: OfflineCacheSnapshot
): readonly StorageBreakdownRow[] {
  const otherAppBytes =
    snapshot.originUsageBytes !== null
      ? Math.max(0, snapshot.originUsageBytes - snapshot.totalAssetBytes)
      : 0;

  const rawRows: Array<Omit<StorageBreakdownRow, 'sharePct' | 'fillRatio'>> = [
    {
      id: 'osm-tiles',
      label: 'OSM terrain & building tiles',
      bytes: snapshot.osm.bytes,
      itemCount: snapshot.osm.entryCount + snapshot.geocodeTileCount,
      itemUnit: snapshot.osm.entryCount + snapshot.geocodeTileCount === 1 ? 'tile' : 'tiles',
      color: '#e8b04a',
      prunable: true,
    },
    {
      id: '3d-textures',
      label: '3D procedural textures',
      bytes: snapshot.textures.estimatedBytes,
      itemCount: snapshot.textures.storedCount,
      itemUnit: snapshot.textures.storedCount === 1 ? 'map' : 'maps',
      color: '#38c793',
      prunable: true,
    },
    {
      id: '3d-geometries',
      label: '3D model geometries',
      bytes: snapshot.geometries.estimatedBytes,
      itemCount: snapshot.geometries.storedCount,
      itemUnit: snapshot.geometries.storedCount === 1 ? 'mesh' : 'meshes',
      color: '#f472b6',
      prunable: true,
    },
    {
      id: '3d-thumbnails',
      label: '3D landmark thumbnails',
      bytes: snapshot.thumbnails.estimatedBytes,
      itemCount: snapshot.thumbnails.thumbnailCount,
      itemUnit: snapshot.thumbnails.thumbnailCount === 1 ? 'thumb' : 'thumbs',
      color: '#5ec8ff',
      prunable: true,
    },
    {
      id: 'app-precache',
      label: 'PWA shell & app data',
      bytes: otherAppBytes,
      itemCount: snapshot.shellAssetCount,
      itemUnit: snapshot.shellAssetCount === 1 ? 'asset' : 'assets',
      color: '#a78bfa',
      prunable: false,
    },
  ];

  const totalBytes = rawRows.reduce((sum, row) => sum + row.bytes, 0);
  const maxRowBytes = rawRows.reduce((max, row) => Math.max(max, row.bytes), 0);

  return rawRows.map((row) => ({
    ...row,
    sharePct: totalBytes > 0 ? Math.round((row.bytes / totalBytes) * 100) : 0,
    fillRatio: maxRowBytes > 0 ? row.bytes / maxRowBytes : 0,
  }));
}
