import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStorageBreakdown,
  formatByteSize,
  inspectOfflineAssetCache,
  pruneOfflineAssetStorage,
  resolveOfflineCacheStatus,
} from './assetCacheService.ts';

function createStorage(initial: Array<[string, string]> = []): Storage {
  const entries = new Map(initial);
  return {
    get length() {
      return entries.size;
    },
    clear() {
      entries.clear();
    },
    getItem(key) {
      return entries.get(key) ?? null;
    },
    key(index) {
      return [...entries.keys()][index] ?? null;
    },
    removeItem(key) {
      entries.delete(key);
    },
    setItem(key, value) {
      entries.set(key, String(value));
    },
  };
}

test('formatByteSize and resolveOfflineCacheStatus format empty, partial, and offline-ready states', () => {
  assert.equal(formatByteSize(0), '0 B');
  assert.equal(formatByteSize(512), '512 B');
  assert.equal(formatByteSize(2048), '2.0 KB');
  assert.equal(formatByteSize(15 * 1024), '15 KB');
  assert.equal(formatByteSize(2.5 * 1024 * 1024), '2.5 MB');

  assert.equal(
    resolveOfflineCacheStatus({
      shellAssetCount: 0,
      osmEntryCount: 0,
      geocodeTileCount: 0,
      textureCount: 0,
      thumbnailBundleCount: 0,
    }),
    'empty'
  );
  assert.equal(
    resolveOfflineCacheStatus({
      shellAssetCount: 0,
      osmEntryCount: 2,
      geocodeTileCount: 0,
      textureCount: 0,
      thumbnailBundleCount: 0,
    }),
    'cached-partial'
  );
  assert.equal(
    resolveOfflineCacheStatus({
      shellAssetCount: 42,
      osmEntryCount: 0,
      geocodeTileCount: 0,
      textureCount: 0,
      thumbnailBundleCount: 0,
    }),
    'offline-ready'
  );
  assert.equal(
    resolveOfflineCacheStatus({
      shellAssetCount: 0,
      osmEntryCount: 1,
      geocodeTileCount: 0,
      textureCount: 3,
      thumbnailBundleCount: 0,
    }),
    'offline-ready'
  );
});

test('inspectOfflineAssetCache and pruneOfflineAssetStorage prune stale/excess OSM tiles while keeping recent entries and user data', async (t) => {
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const now = Date.now();
  const makeEntry = (storedAt: number, pad = 'x'.repeat(120)) =>
    JSON.stringify({ t: storedAt, v: { source: 'osm', pad } });

  const storage = createStorage([
    ['cl-vs', '[0, 1]'], // User passport visits must remain untouched!
    ['cl-osm-expired', makeEntry(now - 9 * 24 * 60 * 60 * 1000)],
    ['cl-osm-1', makeEntry(now - 50_000)],
    ['cl-osm-2', makeEntry(now - 40_000)],
    ['cl-osm-3', makeEntry(now - 30_000)],
    ['cl-osm-4', makeEntry(now - 20_000)],
    ['cl-osm-5', makeEntry(now - 10_000)],
  ]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const before = await inspectOfflineAssetCache(now);
  assert.equal(before.osm.entryCount, 6);
  assert.equal(before.osm.expiredCount, 1);
  assert.ok(before.totalAssetBytes > 0);

  const pruned = await pruneOfflineAssetStorage('prune-stale', 'dark');
  assert.equal(pruned.removedItems, 3); // 1 expired + 2 oldest valid tiles beyond top 3
  assert.ok(pruned.freedBytes > 0);
  assert.equal(pruned.snapshot.osm.entryCount, 3);
  assert.equal(storage.getItem('cl-vs'), '[0, 1]', 'User passport data must not be pruned');
  assert.ok(storage.getItem('cl-osm-5') !== null, 'Most recent OSM tile is retained');

  const purged = await pruneOfflineAssetStorage('purge-3d', 'dark');
  assert.equal(purged.removedItems, 3);
  assert.equal(purged.snapshot.osm.entryCount, 0);
  assert.equal(purged.snapshot.status, 'empty');
  assert.equal(storage.getItem('cl-vs'), '[0, 1]', 'Purge must never delete user progress');
});

test('buildStorageBreakdown computes proportional share percentages and normalized bar fill ratios', () => {
  const rows = buildStorageBreakdown({
    status: 'offline-ready',
    online: true,
    swActive: true,
    shellAssetCount: 50,
    geocodeTileCount: 4,
    osm: {
      entryCount: 6,
      expiredCount: 1,
      memoryCount: 2,
      bytes: 200_000,
      maxEntries: 20,
      maxBytes: 2_000_000,
      oldestAgeDays: 2,
    },
    textures: {
      memoryCount: 8,
      storedCount: 8,
      staleCount: 0,
      estimatedBytes: 400_000,
    },
    geometries: {
      memoryCount: 12,
      memoryBytes: 150_000,
      storedCount: 12,
      staleCount: 0,
      groupCount: 2,
      estimatedBytes: 150_000,
    },
    thumbnails: {
      bundleCount: 2,
      staleBundleCount: 0,
      thumbnailCount: 110,
      estimatedBytes: 200_000,
      themes: ['dark', 'daylight'],
    },
    totalAssetBytes: 950_000,
    totalCachedItems: 32,
    originUsageBytes: 1_150_000,
    originQuotaBytes: 50_000_000,
    inspectedAt: 0,
  });

  assert.equal(rows.length, 5);
  assert.equal(rows[0].id, 'osm-tiles');
  assert.equal(rows[0].itemCount, 10);
  assert.equal(rows[0].sharePct, 17);
  assert.equal(rows[1].id, '3d-textures');
  assert.equal(rows[1].fillRatio, 1);
  assert.equal(rows[1].sharePct, 35);
  assert.equal(rows[2].id, '3d-geometries');
  assert.equal(rows[2].itemCount, 12);
  assert.equal(rows[2].sharePct, 13);
  assert.equal(rows[4].id, 'app-precache');
  assert.equal(rows[4].bytes, 200_000);
  assert.equal(rows[4].prunable, false);
});
