import assert from 'node:assert/strict';
import test from 'node:test';
import { loadOsmPlace, prefetchCachedOsmPlace } from './osmService.ts';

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

test('OSM network failures and malformed responses return an uncached fallback', async (t) => {
  const oldFetch = globalThis.fetch;
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = createStorage();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  globalThis.fetch = async () => {
    throw new TypeError('network unavailable');
  };
  t.after(() => {
    globalThis.fetch = oldFetch;
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const center = { lat: -31.95, lon: 115.86 };
  const failed = await loadOsmPlace(center);
  assert.equal(failed.source, 'fallback');
  assert.equal(storage.length, 0, 'network failures must not be cached');

  globalThis.fetch = async () => new Response('{invalid json', { status: 200 });
  const malformed = await loadOsmPlace({ lat: -31.96, lon: 115.86 });
  assert.equal(malformed.source, 'fallback');
  assert.equal(storage.length, 0, 'malformed upstream payloads must not be cached');
});

test('OSM cache evicts old entries and expires persistent records', async (t) => {
  const oldFetch = globalThis.fetch;
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = createStorage();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });

  let requests = 0;
  globalThis.fetch = async (input) => {
    requests++;
    const url = String(input);
    const body = url.includes('/interpreter')
      ? { elements: [] }
      : { elevation: Array.from({ length: 26 }, () => 0) };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  t.after(() => {
    globalThis.fetch = oldFetch;
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const first = { lat: -10, lon: 10 };
  await loadOsmPlace(first);
  for (let i = 1; i < 26; i++) await loadOsmPlace({ lat: -10, lon: 10 + i });
  const callsAfterFill = requests;
  await loadOsmPlace(first);
  assert.equal(requests, callsAfterFill + 2, 'old in-memory and persisted entries are evicted');
  assert.ok(storage.length <= 20, 'the persistent OSM cache has a fixed entry budget');

  const expiredCenter = { lat: -25, lon: -40 };
  const expiredKey = 'cl-osm--25.00000,-40.00000,400';
  storage.setItem(expiredKey, JSON.stringify({ t: Date.now() - 8 * 24 * 60 * 60 * 1000, v: {} }));
  const callsBeforeExpiredRead = requests;
  await loadOsmPlace(expiredCenter);
  assert.equal(requests, callsBeforeExpiredRead + 2, 'expired entries are fetched again');
  const refreshed = JSON.parse(storage.getItem(expiredKey) ?? '{}') as { t?: number };
  assert.ok(typeof refreshed.t === 'number' && Date.now() - refreshed.t < 1000);
});

test('OSM abort signal skips mirror failover, elevation fetch, and caching', async (t) => {
  const oldFetch = globalThis.fetch;
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = createStorage();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });

  let requests = 0;
  const controller = new AbortController();
  globalThis.fetch = async () => {
    requests += 1;
    controller.abort();
    throw new DOMException('Aborted', 'AbortError');
  };
  t.after(() => {
    globalThis.fetch = oldFetch;
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const result = await loadOsmPlace({ lat: 48.85, lon: 2.35 }, 400, controller.signal);
  assert.equal(result.source, 'fallback');
  assert.equal(requests, 1, 'aborted fetch must not retry mirror or fetch elevation');
  assert.equal(storage.length, 0, 'aborted fetch must not populate cache');
});

test('prefetchCachedOsmPlace warms cached localStorage entry without hitting fetch', async (t) => {
  const oldFetch = globalThis.fetch;
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const center = { lat: 35.6762, lon: 139.6503 };
  const key = 'cl-osm-35.67620,139.65030,400';
  const payload = {
    center,
    radiusM: 400,
    elevationM: 10,
    relief: [],
    bounds: { minLat: 35.67, maxLat: 35.68, minLon: 139.64, maxLon: 139.66 },
    buildings: [],
    roads: [],
    water: [],
    green: [],
    source: 'live',
    fetchedAt: Date.now(),
  };
  const storage = createStorage([[key, JSON.stringify({ t: Date.now(), v: payload })]]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });

  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    throw new Error('fetch should not be called');
  };
  t.after(() => {
    globalThis.fetch = oldFetch;
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const prefetched = prefetchCachedOsmPlace(center, 400);
  assert.equal(prefetched?.source, 'live');
  assert.equal(requests, 0);
  const loaded = await loadOsmPlace(center, 400);
  assert.equal(loaded.source, 'live');
  assert.equal(requests, 0);
});
