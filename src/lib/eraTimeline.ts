import type { EraChapter, LandmarkEra } from '../data/landmarkEras';
import type { IndexedLandmark } from './landmarkSearch';

/** One landmark paired with its curated place in time. */
export interface EraTimelineEntry {
  era: LandmarkEra;
  result: IndexedLandmark;
}

/** A chapter that still has at least one landmark after filtering. */
export interface EraTimelineChapter {
  chapter: EraChapter;
  entries: EraTimelineEntry[];
}

/**
 * Group filtered landmarks into the curated era chapters.
 *
 * Chapters keep the order of `chapters`; entries inside a chapter run
 * oldest-first. Undated and seasonal places (year === null) sort last, then
 * alphabetically so the order is stable across renders. Landmarks without a
 * curated era are ignored — the data tests guarantee that never happens for
 * the shipped atlas.
 */
export function groupLandmarksByEra(
  results: readonly IndexedLandmark[],
  chapters: readonly EraChapter[],
  eras: readonly LandmarkEra[]
): EraTimelineChapter[] {
  const eraByKey = new Map<string, LandmarkEra>();
  for (const era of eras) eraByKey.set(era.key, era);

  const buckets = new Map<string, EraTimelineEntry[]>();
  for (const result of results) {
    const era = eraByKey.get(result.lm.k);
    if (!era) continue;
    const bucket = buckets.get(era.chapter);
    if (bucket) bucket.push({ era, result });
    else buckets.set(era.chapter, [{ era, result }]);
  }

  const groups: EraTimelineChapter[] = [];
  for (const chapter of chapters) {
    const entries = buckets.get(chapter.id);
    if (!entries?.length) continue;
    entries.sort(compareEraEntries);
    groups.push({ chapter, entries });
  }
  return groups;
}

/** Oldest first; undated entries last. Exported for the sort contract tests. */
export function compareEraEntries(a: EraTimelineEntry, b: EraTimelineEntry): number {
  if (a.era.year === null && b.era.year === null) {
    return a.result.lm.k.localeCompare(b.result.lm.k);
  }
  if (a.era.year === null) return 1;
  if (b.era.year === null) return -1;
  if (a.era.year !== b.era.year) return a.era.year - b.era.year;
  return a.result.lm.k.localeCompare(b.result.lm.k);
}
