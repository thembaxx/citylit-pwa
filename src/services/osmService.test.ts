import assert from 'node:assert/strict';
import test from 'node:test';
import { loadOsmPlace } from './osmService.ts';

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
