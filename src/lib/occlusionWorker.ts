export interface BakeInput {
  params: Float64Array;
  solid: Uint32Array;
  vertices: Float64Array;
  first?: number;
}
export type BakeDispatch = (input: BakeInput) => Promise<Float64Array | null>;

const workers: Worker[] = [];
let failed = false;
let sequence = 0;
const pending = new Map<number, (result: Float64Array | null) => void>();

export function stopBakeWorker() {
  for (const worker of workers) worker.terminate();
  workers.length = 0;
  for (const resolve of pending.values()) resolve(null);
  pending.clear();
}
function fail() {
  failed = true;
  stopBakeWorker();
}

export function canDispatchBake() {
  return !failed && typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';
}
function poolCapacity() {
  const cores = navigator.hardwareConcurrency || 2;
  return cores >= 8 ? 3 : cores >= 4 ? 2 : 1;
}
function ensureWorker(lane: number) {
  let worker = workers[lane];
  if (!worker) {
    worker = new Worker(new URL('../workers/occlusion.worker.ts', import.meta.url), {
      type: 'module',
    });
    workers[lane] = worker;
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }) => {
      if (!data.result) {
        fail();
        return;
      }
      pending.get(data.id)?.(data.result);
      pending.delete(data.id);
    };
  }

  return worker;
}
export function warmBakeWorkers() {
  if (!canDispatchBake()) return;
  try {
    for (let lane = 0; lane < poolCapacity(); lane++) ensureWorker(lane);
  } catch {
    fail();
  }
}
function dispatchPart(input: BakeInput, lane: number): Promise<Float64Array | null> {
  if (!canDispatchBake()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const id = ++sequence;
    const timeout = setTimeout(fail, 8000);
    pending.set(id, (result) => {
      clearTimeout(timeout);
      resolve(result);
    });
    try {
      const worker = ensureWorker(lane);
      // The job keeps its own input for a synchronous drain or an unsupported
      // browser. Never transfer the scene's live attribute or voxel buffers.
      worker.postMessage({ id, input }, [input.vertices.buffer]);
    } catch {
      fail();
    }
  });
}

export async function partitionBake(input: BakeInput, lanes: number, send: typeof dispatchPart) {
  const count = input.vertices.length / 6;
  const jobs: Promise<Float64Array | null>[] = [];
  for (let i = 0; i < lanes; i++) {
    const first = Math.floor((i * count) / lanes),
      last = Math.floor(((i + 1) * count) / lanes);
    // The generator retains the original coordinates for synchronous recovery.
    // Slice only the active range, never clone an oversized backing buffer.
    jobs.push(send({ ...input, first, vertices: input.vertices.slice(6 * first, 6 * last) }, i));
  }
  const parts = await Promise.all(jobs);
  if (lanes === 1) return parts[0];
  const result = new Float64Array(count);
  let offset = 0;
  for (const part of parts) {
    if (!part) return null;
    result.set(part, offset);
    offset += part.length;
  }
  return offset === count ? result : null;
}

export const dispatchBake: BakeDispatch = (input) => {
  if (!canDispatchBake()) return Promise.resolve(null);
  const lanes = Math.min(
    poolCapacity(),
    Math.max(1, Math.ceil(input.vertices.length / (6 * 24000)))
  );
  return partitionBake(input, lanes, dispatchPart);
};
