import assert from 'node:assert/strict';
import test from 'node:test';
import { createEphemeralStore } from './ephemeralStore.ts';
import { formatCoordinates } from './formatCoordinates.ts';
import { fillFbm2GridJs } from './rustWasmBridge.ts';
import {
  computeFbm2GridAsync,
  disposeTerrainWorker,
  getCachedFbm2Grid,
  prefetchFbm2Grid,
} from './terrainWorkerClient.ts';

test('createEphemeralStore notifies subscribers only on real changes and cleans up', () => {
  const store = createEphemeralStore(0);
  let calls = 0;
  const unsub = store.subscribe(() => {
    calls += 1;
  });

  store.set(0);
  assert.equal(calls, 0);

  store.set(1);
  assert.equal(store.get(), 1);
  assert.equal(calls, 1);

  store.set((prev) => prev + 2);
  assert.equal(store.get(), 3);
  assert.equal(calls, 2);

  unsub();
  store.set(4);
  assert.equal(calls, 2);
});

test('formatCoordinates formats cardinal hemispheres to 4 decimals', () => {
  assert.equal(formatCoordinates({ lat: -33.9628, lon: 18.4098 }), '33.9628° S, 18.4098° E');
  assert.equal(formatCoordinates({ lat: 40.7128, lon: -74.006 }), '40.7128° N, 74.0060° W');
});

test('computeFbm2GridAsync falls back cleanly in Node, caches hits, and matches fillFbm2GridJs', async () => {
  disposeTerrainWorker();
  assert.equal(getCachedFbm2Grid(4, 4, 0, 0, 0.5, 0.5), null);
  const actual = await computeFbm2GridAsync(4, 4, 0, 0, 0.5, 0.5);
  const expected = fillFbm2GridJs(4, 4, 0, 0, 0.5, 0.5);
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++) {
    assert.equal(actual[i], expected[i]);
  }
  assert.equal(getCachedFbm2Grid(4, 4, 0, 0, 0.5, 0.5), actual);

  prefetchFbm2Grid(3, 3, -1, -1, 0.25, 0.25);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(getCachedFbm2Grid(3, 3, -1, -1, 0.25, 0.25)?.length, 9);

  disposeTerrainWorker();
  assert.equal(getCachedFbm2Grid(4, 4, 0, 0, 0.5, 0.5), null);
});
