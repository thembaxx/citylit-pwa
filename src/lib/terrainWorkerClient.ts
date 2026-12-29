import { fillFbm2GridFast } from './rustWasmBridge.ts';

interface PendingJob {
  resolve: (data: Float32Array) => void;
  reject: (err: unknown) => void;
}

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, PendingJob>();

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
  const active = getWorker();
  if (!active) {
    return Promise.resolve(fillFbm2GridFast(width, height, originX, originY, stepX, stepY));
  }
  const id = nextId++;
  return new Promise<Float32Array>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    active.postMessage({ id, width, height, originX, originY, stepX, stepY });
  });
}

export function disposeTerrainWorker(): void {
  for (const job of pending.values()) {
    job.reject(new Error('Terrain worker disposed'));
  }
  pending.clear();
  worker?.terminate();
  worker = null;
}
