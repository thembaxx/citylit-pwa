import type { BakeInput } from './occlusionWorker.ts';

type BakeModule = {
  memory: WebAssembly.Memory;
  alloc: (bytes: number) => number;
  dealloc: (ptr: number, bytes: number) => void;
  bake_occlusion_range: (
    params: number,
    words: number,
    length: number,
    points: number,
    count: number,
    first: number
  ) => number;
};

export function runOcclusion(
  exports: WebAssembly.Exports,
  { params, solid, vertices, first = 0 }: BakeInput
) {
  const wasm = exports as unknown as BakeModule;
  const count = vertices.length / 6;
  if (
    params.length !== 551 ||
    !Number.isInteger(count) ||
    count > 1_000_000 ||
    !wasm.bake_occlusion_range
  )
    return null;
  const size = params.byteLength + vertices.byteLength + solid.byteLength;
  const ptr = wasm.alloc(size);
  if (!ptr) return null;
  try {
    const points = ptr + params.byteLength;
    const words = points + vertices.byteLength;
    const buffer = wasm.memory.buffer;
    new Float64Array(buffer, ptr, params.length).set(params);
    const coords = new Float64Array(buffer, points, vertices.length);
    coords.set(vertices);
    new Uint32Array(buffer, words, solid.length).set(solid);
    if (!wasm.bake_occlusion_range(ptr, words, solid.length, points, count, first)) return null;
    const out = new Float64Array(count);
    for (let i = 0; i < count; i++) out[i] = coords[i * 6];
    return out;
  } finally {
    wasm.dealloc(ptr, size);
  }
}
