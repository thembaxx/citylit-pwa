import assert from 'node:assert/strict';
import test from 'node:test';
import {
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
