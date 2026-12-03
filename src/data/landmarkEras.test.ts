import assert from 'node:assert/strict';
import test from 'node:test';
import { ERA_CHAPTERS, LANDMARK_ERAS } from './landmarkEras.ts';
import { LANDMARKS } from './landmarks.ts';

test('every landmark has exactly one curated era', () => {
  const keys = LANDMARK_ERAS.map((era) => era.key);
  assert.equal(new Set(keys).size, keys.length, 'era keys must be unique');
  assert.deepEqual(
    [...keys].sort(),
    LANDMARKS.map((landmark) => landmark.k).sort(),
    'era coverage must match the atlas exactly'
  );
});

test('chapter ids are unique and every chapter has entries', () => {
  const ids = ERA_CHAPTERS.map((chapter) => chapter.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const chapter of ERA_CHAPTERS) {
    const count = LANDMARK_ERAS.filter((era) => era.chapter === chapter.id).length;
    assert.ok(count >= 2, chapter.id + ' needs at least two places to read as a chapter');
    assert.ok(chapter.title.length > 3, chapter.id + ' needs a title');
    assert.ok(chapter.blurb.length > 40, chapter.id + ' needs a blurb');
    assert.ok(chapter.span.length > 5, chapter.id + ' needs a span');
  }
});

test('years sit inside their chapter and undated places stay undated', () => {
  const windows: Record<string, readonly [number, number]> = {
    'deep-time': [-2_500_000_000, -2_600_000],
    'first-peoples': [-2_500_000, 1200],
    colonial: [1652, 1910],
    union: [1910, 1948],
    apartheid: [1948, 1994],
    democracy: [1994, 2100],
  };
  for (const era of LANDMARK_ERAS) {
    if (era.year === null) {
      assert.ok(
        era.chapter === 'deep-time' || era.chapter === 'democracy',
        era.key + ' only deep-time or democracy places may be undated'
      );
      continue;
    }
    const [min, max] = windows[era.chapter];
    assert.ok(
      era.year >= min && era.year <= max,
      era.key + ' year ' + era.year + ' is outside ' + era.chapter
    );
    assert.ok(
      era.when.length > 0 && era.when.length <= 13,
      era.key + ' needs a compact rail label'
    );
  }
});

test('deep time starts at the oldest place and the arc ends in the present', () => {
  const datedDeep = LANDMARK_ERAS.filter(
    (era) => era.chapter === 'deep-time' && era.year !== null
  ).map((era) => era.year as number);
  assert.equal(Math.min(...datedDeep), -2_500_000_000);
  const latest = Math.max(
    ...LANDMARK_ERAS.filter((era) => era.year !== null).map((era) => era.year as number)
  );
  assert.ok(latest >= 2009, 'the chronology should reach the modern era');
});
