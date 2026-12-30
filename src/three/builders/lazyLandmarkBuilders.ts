import type { GroupBuilder } from './buildSteps';
import type * as THREE from 'three';

export type LandmarkBuilderFn = GroupBuilder;

/**
 * Landmarks whose geometry lives exclusively in `landmarksA.ts` (no dependency
 * on `landmarksB.ts`). Splitting them into a separate dynamic import lets the
 * engine skip downloading ~158 KB of `landmarksB` source on initial boot for
 * flagship landmarks such as Table Mountain.
 *
 * `Orlando Towers` intentionally stays in Group B because `landmarksB.ts` wraps
 * the base builder from `landmarksA.ts`.
 */
const LANDMARK_A_KEYS: Readonly<Record<string, string>> = {
  'Table Mountain': 'table',
  'Union Buildings': 'union',
  'Moses Mabhida Stadium': 'stadium',
  'Nelson Mandela Bridge': 'bridge',
  'The Big Hole': 'hole',
  'Voortrekker Monument': 'voortrekker',
  'Cape Point Lighthouse': 'capePoint',
  'Bo-Kaap': 'bokaap',
  'FNB Stadium (Soccer City)': 'soccer',
  'Three Rondavels': 'rondavels',
  Baobab: 'baobab',
  'Hole in the Wall': 'holewall',
  'Castle of Good Hope': 'castle',
  'Drakensberg Amphitheatre': 'amphi',
  'Palace of the Lost City': 'palace',
  'Golden Gate Highlands': 'golden',
  'Kruger National Park': 'kruger',
  'Ponte City': 'ponte',
  'Boulders Beach': 'boulders',
  'Cape Agulhas Lighthouse': 'agulhas',
  'Bourke’s Luck Potholes': 'bourke',
};

const loadedBuilders = new Map<string, LandmarkBuilderFn>();
let groupALoadPromise: Promise<void> | null = null;
let groupBLoadPromise: Promise<void> | null = null;

function loadGroupA(): Promise<void> {
  if (groupALoadPromise) return groupALoadPromise;
  groupALoadPromise = Promise.all([import('./landmarksA'), import('./dioramaKit')]).then(
    ([modA, kit]) => {
      const exportsA = modA as unknown as Record<string, (() => THREE.Group) | undefined>;
      for (const [name, fnName] of Object.entries(LANDMARK_A_KEYS)) {
        if (loadedBuilders.has(name)) continue;
        const build = exportsA[fnName];
        if (typeof build === 'function') {
          loadedBuilders.set(name, kit.finalizedBuilder(name, build));
        }
      }
    },
    (err) => {
      groupALoadPromise = null;
      throw err;
    }
  );
  return groupALoadPromise;
}

function loadGroupB(): Promise<void> {
  if (groupBLoadPromise) return groupBLoadPromise;
  groupBLoadPromise = import('./landmarksB').then(
    (modB) => {
      for (const [name, fn] of Object.entries(modB.LANDMARK_BUILDERS)) {
        loadedBuilders.set(name, fn);
      }
    },
    (err) => {
      groupBLoadPromise = null;
      throw err;
    }
  );
  return groupBLoadPromise;
}

/** Return the chunk group ('a' | 'b') that provides a landmark builder. */
export function landmarkBuilderChunk(name: string): 'a' | 'b' {
  return Object.hasOwn(LANDMARK_A_KEYS, name) ? 'a' : 'b';
}

/** Whether the underlying JS chunk for `'a'` or `'b'` has finished loading. */
export function isLandmarkChunkLoaded(chunk: 'a' | 'b'): boolean {
  return chunk === 'a'
    ? loadedBuilders.has('Table Mountain')
    : loadedBuilders.has('Orlando Towers');
}

/** Number of landmark builders currently ready for synchronous instantiation. */
export function getLoadedBuilderCount(): number {
  return loadedBuilders.size;
}

/**
 * Returns false on explicit Data Saver or ultra-slow cellular links so idle
 * prefetching never wastes bandwidth or contends with active foreground taps.
 */
export function shouldPrefetchBuilders(): boolean {
  if (typeof navigator === 'undefined') return true;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!conn) return true;
  if (conn.saveData) return false;
  return conn.effectiveType !== 'slow-2g' && conn.effectiveType !== '2g';
}

/** Preload an entire builder chunk (`'a'` or `'b'`) without duplicating in-flight imports. */
export function ensureLandmarkChunk(chunk: 'a' | 'b'): Promise<void> {
  return chunk === 'a' ? loadGroupA() : loadGroupB();
}

/** Synchronous lookup for an already-loaded landmark builder. */
export function getLoadedLandmarkBuilder(name: string): LandmarkBuilderFn | undefined {
  return loadedBuilders.get(name);
}

/** Whether the builder for `name` is already available synchronously. */
export function isLandmarkBuilderLoaded(name: string): boolean {
  return loadedBuilders.has(name);
}

/**
 * Load only the builder chunk required for `name`, caching the resolved builder
 * map so subsequent switches execute synchronously.
 */
export async function loadLandmarkBuilder(name: string): Promise<LandmarkBuilderFn | undefined> {
  const existing = loadedBuilders.get(name);
  if (existing) return existing;
  if (landmarkBuilderChunk(name) === 'a') {
    await loadGroupA();
  } else {
    await loadGroupB();
  }
  return loadedBuilders.get(name);
}

/** Fire-and-forget idle prefetch for an upcoming landmark's chunk. */
export function prefetchLandmarkBuilder(name: string): void {
  if (loadedBuilders.has(name)) return;
  void loadLandmarkBuilder(name).catch(() => {
    // Next explicit switch will retry and surface any real load failure.
  });
}

/**
 * Deduplicated, connection-aware idle prefetch for adjacent carousel landmarks.
 * Only downloads chunks that are not yet loaded and skips Data Saver / 2G links
 * unless `force` is true (e.g. explicit user hover or swipe intent).
 */
export function prefetchAdjacentLandmarks(names: readonly string[], force = false): void {
  if (!force && !shouldPrefetchBuilders()) return;
  const queued = new Set<'a' | 'b'>();
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    if (!name || loadedBuilders.has(name)) continue;
    const chunk = landmarkBuilderChunk(name);
    if (queued.has(chunk) || isLandmarkChunkLoaded(chunk)) continue;
    queued.add(chunk);
    void ensureLandmarkChunk(chunk).catch(() => {
      // Explicit switch will retry and surface any real load failure.
    });
  }
}

/** Load both builder chunks (used only by full-catalog sync export paths). */
export async function ensureAllLandmarkBuilders(): Promise<void> {
  await loadGroupB();
}
