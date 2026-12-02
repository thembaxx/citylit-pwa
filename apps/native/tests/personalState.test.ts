import assert from 'node:assert/strict';
import test from 'node:test';
import { parseNativePersonalState, serializeNativePersonalState } from '../src/personalState.ts';

test('native personal state round-trips saved places, visits and notes', () => {
  const source = {
    saved: new Set(['Table Mountain']),
    visited: new Set(['Union Buildings']),
    notes: { 'Table Mountain': 'Arrive before sunrise.' },
  };

  const restored = parseNativePersonalState(serializeNativePersonalState(source));

  assert.deepEqual([...restored.saved], ['Table Mountain']);
  assert.deepEqual([...restored.visited], ['Union Buildings']);
  assert.deepEqual(restored.notes, source.notes);
});

test('invalid or incomplete native personal state safely defaults', () => {
  assert.deepEqual(parseNativePersonalState(undefined), {
    saved: new Set(),
    visited: new Set(),
    notes: {},
  });
  assert.deepEqual(parseNativePersonalState('{broken'), {
    saved: new Set(),
    visited: new Set(),
    notes: {},
  });
  assert.deepEqual(
    parseNativePersonalState(JSON.stringify({ saved: [1, 'Table Mountain'] })).saved,
    new Set(['Table Mountain'])
  );
});

test('native personal state ignores values with invalid stored types', () => {
  const restored = parseNativePersonalState(
    JSON.stringify({
      saved: ['Table Mountain', 5],
      visited: 'Union Buildings',
      notes: { 'Table Mountain': 'Great view', 'Union Buildings': false },
    })
  );

  assert.deepEqual([...restored.saved], ['Table Mountain']);
  assert.deepEqual([...restored.visited], []);
  assert.deepEqual(restored.notes, { 'Table Mountain': 'Great view' });
});
