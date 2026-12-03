import assert from 'node:assert/strict';
import test from 'node:test';
import { ERA_CHAPTERS, LANDMARK_ERAS } from '../data/landmarkEras.ts';
import { LANDMARKS } from '../data/landmarks.ts';
import { compareEraEntries, groupLandmarksByEra, type EraTimelineEntry } from './eraTimeline.ts';
import type { IndexedLandmark } from './landmarkSearch.ts';

const allResults: IndexedLandmark[] = LANDMARKS.map((lm, i) => ({ lm, i }));

function entryOf(key: string): EraTimelineEntry {
  const result = allResults.find((candidate) => candidate.lm.k === key);
  const era = LANDMARK_ERAS.find((candidate) => candidate.key === key);
  assert.ok(result, key + ' should exist in LANDMARKS');
  assert.ok(era, key + ' should exist in LANDMARK_ERAS');
  return { era, result };
}

test('groupLandmarksByEra keeps every landmark exactly once', () => {
  const groups = groupLandmarksByEra(allResults, ERA_CHAPTERS, LANDMARK_ERAS);
  const flat = groups.flatMap((group) => group.entries);
  assert.equal(flat.length, LANDMARKS.length);
  assert.equal(new Set(flat.map((entry) => entry.result.lm.k)).size, LANDMARKS.length);
  for (const landmark of LANDMARKS) {
    assert.ok(
      flat.some((entry) => entry.result.lm.k === landmark.k),
      landmark.k + ' is missing'
    );
  }
});

test('chapters stay in the authored chronological order', () => {
  const groups = groupLandmarksByEra(allResults, ERA_CHAPTERS, LANDMARK_ERAS);
  assert.deepEqual(
    groups.map((group) => group.chapter.id),
    ERA_CHAPTERS.map((chapter) => chapter.id)
  );
});

test('each chapter runs oldest to newest with undated places last', () => {
  const groups = groupLandmarksByEra(allResults, ERA_CHAPTERS, LANDMARK_ERAS);
  for (const group of groups) {
    const years = group.entries
      .map((entry) => entry.era.year)
      .filter((year): year is number => year !== null);
    for (let i = 1; i < years.length; i++) {
      assert.ok(years[i] >= years[i - 1], group.chapter.id + ' should be sorted by year');
    }
    const firstNull = group.entries.findIndex((entry) => entry.era.year === null);
    if (firstNull !== -1) {
      assert.ok(
        group.entries.slice(firstNull).every((entry) => entry.era.year === null),
        group.chapter.id + ' should keep undated places after dated ones'
      );
    }
  }
});

test('ties fall back to the landmark name for a stable order', () => {
  const a = entryOf('Storms River Mouth');
  const b = entryOf('Knysna Heads');
  assert.ok(compareEraEntries(a, b) > 0);
  assert.ok(compareEraEntries(b, a) < 0);
});

test('filtering a single landmark keeps only its chapter', () => {
  const result = allResults.find((candidate) => candidate.lm.k === 'Union Buildings');
  assert.ok(result);
  const groups = groupLandmarksByEra([result], ERA_CHAPTERS, LANDMARK_ERAS);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].chapter.id, 'union');
  assert.equal(groups[0].entries.length, 1);
  assert.equal(groups[0].entries[0].result.i, result.i);
});

test('an empty result set produces no chapters', () => {
  assert.deepEqual(groupLandmarksByEra([], ERA_CHAPTERS, LANDMARK_ERAS), []);
});

test('landmarks without a curated era are skipped rather than misfiled', () => {
  const unknown: IndexedLandmark = {
    lm: { ...LANDMARKS[0], k: 'Unknown Place' },
    i: 999,
  };
  const groups = groupLandmarksByEra([unknown], ERA_CHAPTERS, LANDMARK_ERAS);
  assert.deepEqual(groups, []);
});
