export interface BakeInput {
  params: Float64Array;
  solid: Uint32Array;
  vertices: Float64Array;
}
export type BakeDispatch = (input: BakeInput) => Promise<Float64Array | null>;

let worker: Worker | undefined;
let failed = false;
let sequence = 0;
const pending = new Map<number, (result: Float64Array | null) => void>();

export function stopBakeWorker() {
  worker?.terminate();
  worker = undefined;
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
export const dispatchBake: BakeDispatch = (input) => {
  if (!canDispatchBake()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const id = ++sequence;
    const timeout = setTimeout(fail, 8000);
    pending.set(id, (result) => {
      clearTimeout(timeout);
      resolve(result);
    });
    try {
      if (!worker) {
        worker = new Worker(new URL('../workers/occlusion.worker.ts', import.meta.url), {
          type: 'module',
        });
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
      // The job keeps its own input for a synchronous drain or an unsupported
      // browser. Never transfer the scene's live attribute or voxel buffers.
      worker.postMessage({ id, input });
    } catch {
      fail();
    }
  });
};
