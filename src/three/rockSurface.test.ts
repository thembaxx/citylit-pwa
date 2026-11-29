import assert from 'node:assert/strict';
import test from 'node:test';
import { rockBeddingTone } from './rockSurface.ts';

test('rock bedding tone is deterministic and stays subtle', () => {
  for (let i = -100; i <= 100; i++) {
    const point = [i * 0.137, i * 0.071, i * -0.093] as const;
    const first = rockBeddingTone(...point);
    assert.equal(rockBeddingTone(...point), first);
    assert.ok(first >= 0.93 && first <= 1.01, `tone ${first} must remain a subtle modulation`);
  }
});

test('rock bedding tone darkens seams while varying the spaces between them', () => {
  const nearSeam = rockBeddingTone(0, 0, 0);
  const betweenSeams = rockBeddingTone(0, 0.5 / 2.8, 0);
  assert.ok(nearSeam < betweenSeams - 0.025);
});
