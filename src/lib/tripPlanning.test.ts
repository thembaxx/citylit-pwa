import assert from 'node:assert/strict';
import test from 'node:test';
import { LANDMARKS } from '../data/landmarks.ts';
import {
  decodeSharedCollection,
  encodeSharedCollection,
  optimizeItinerary,
  recommendNextLandmarks,
} from './tripPlanning.ts';

test('itinerary ordering preserves the first stop and returns each stop once', () => {
  const input = [0, 18, 7, 12];
  const ordered = optimizeItinerary(input);
  assert.equal(ordered[0], input[0]);
  assert.deepEqual(
    [...ordered].sort((a, b) => a - b),
    [...input].sort((a, b) => a - b)
  );
  assert.deepEqual(optimizeItinerary([0, 0, 1]), [0, 0, 1]);
});

test('shared collection links round-trip UTF-8 names and valid unique landmark indices', () => {
  const encoded = encodeSharedCollection({
    name: 'Coast & culture 🌊',
    indices: [0, 7, 7, -1, 999],
  });
  assert.deepEqual(decodeSharedCollection(encoded), {
    name: 'Coast & culture 🌊',
    indices: [0, 7],
  });
  assert.equal(decodeSharedCollection('not a link'), null);
  assert.equal(decodeSharedCollection('A'.repeat(5000)), null);
  assert.equal(
    decodeSharedCollection(encodeSharedCollection({ name: 'Empty', indices: [] })),
    null
  );
});

test('recommendations omit the active and visited landmarks and prioritize favorites', () => {
  const current = 0;
  const visited = new Set([1, 2, 3]);
  const favorite = 18;
  const results = recommendNextLandmarks(current, visited, new Set([favorite]), 5);
  assert.ok(results.every(({ index }) => index !== current && !visited.has(index)));
  assert.equal(results[0]?.index, favorite);
  assert.ok(results.every(({ index }) => index >= 0 && index < LANDMARKS.length));
});
