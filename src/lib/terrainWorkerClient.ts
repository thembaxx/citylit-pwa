import { fillFbm2GridFast } from './rustWasmBridge.ts';

interface PendingJob {
  resolve: (data: Float32Array) => void;
  reject: (err: unknown) => void;
}

const MAX_CACHE_ENTRIES = 24;
const gridCache = new Map<string, Float32Array>();

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, PendingJob>();

export function fbm2GridKey(
  width: number,
  height: number,
  originX: number,
  originY: number,
  stepX: number,
  stepY: number
): string {
  return `${width}x${height}@${originX.toFixed(4)},${originY.toFixed(4)}:${stepX.toFixed(5)},${stepY.toFixed(5)}`;
}

function storeCachedGrid(key: string, grid: Float32Array): void {
  if (gridCache.has(key)) gridCache.delete(key);
  gridCache.set(key, grid);
  while (gridCache.size > MAX_CACHE_ENTRIES) {
    const oldest = gridCache.keys().next().value;
    if (oldest === undefined) break;
    gridCache.delete(oldest);
  }
}

export function getCachedFbm2Grid(
  width: number,
  height: number,
  originX: number,
  originY: number,
  stepX: number,
  stepY: number
): Float32Array | null {
  const key = fbm2GridKey(width, height, originX, originY, stepX, stepY);
  const hit = gridCache.get(key);
  if (!hit) return null;
  // Refresh LRU order.
  gridCache.delete(key);
  gridCache.set(key, hit);
  return hit;
}

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('../workers/terrainNoise.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.addEventListener(
      'message',
      (event: MessageEvent<{ id: number; buffer: ArrayBuffer; length: number }>) => {
        const job = pending.get(event.data.id);
        if (!job) return;
        pending.delete(event.data.id);
        job.resolve(new Float32Array(event.data.buffer, 0, event.data.length));
      }
    );
    worker.addEventListener('error', (err) => {
      for (const job of pending.values()) job.reject(err);
      pending.clear();
      worker?.terminate();
      worker = null;
    });
    return worker;
  } catch {
    worker = null;
    return null;
  }
}

/**
 * Compute an fBm2 terrain grid off the main thread when module Web Workers are
 * available, falling back seamlessly to the main-thread Wasm/JS implementation.
 */
export function computeFbm2GridAsync(
  width: number,
  height: number,
  originX: number,
  originY: number,
  stepX: number,
  stepY: number
): Promise<Float32Array> {
  const cached = getCachedFbm2Grid(width, height, originX, originY, stepX, stepY);
  if (cached) return Promise.resolve(cached);

  const key = fbm2GridKey(width, height, originX, originY, stepX, stepY);
  const active = getWorker();
  if (!active) {
    const grid = fillFbm2GridFast(width, height, originX, originY, stepX, stepY);
    storeCachedGrid(key, grid);
    return Promise.resolve(grid);
  }
  const id = nextId++;
  return new Promise<Float32Array>((resolve, reject) => {
    pending.set(id, {
      resolve: (grid) => {
        storeCachedGrid(key, grid);
        resolve(grid);
      },
      reject,
    });
    active.postMessage({ id, width, height, originX, originY, stepX, stepY });
  });
}

/** Fire-and-forget off-thread prefetch so synchronous slice builders hit the cache. */
export function prefetchFbm2Grid(
  width: number,
  height: number,
  originX: number,
  originY: number,
  stepX: number,
  stepY: number
): void {
  if (getCachedFbm2Grid(width, height, originX, originY, stepX, stepY)) return;
  void computeFbm2GridAsync(width, height, originX, originY, stepX, stepY).catch(() => {
    // Non-fatal: synchronous builder falls back to direct Wasm/JS computation.
  });
}

export function disposeTerrainWorker(): void {
  for (const job of pending.values()) {
    job.reject(new Error('Terrain worker disposed'));
  }
  pending.clear();
  gridCache.clear();
  worker?.terminate();
  worker = null;
}
