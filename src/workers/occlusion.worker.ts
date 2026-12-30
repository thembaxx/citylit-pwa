import { runOcclusion } from '../lib/occlusionWasm.ts';
import type { BakeInput } from '../lib/occlusionWorker.ts';

const kernel = fetch('/wasm/citylit_wasm.wasm')
  .then((response) => response.arrayBuffer())
  .then((bytes) => WebAssembly.instantiate(bytes))
  .then((module) => module.instance.exports)
  .catch(() => null);

self.onmessage = async ({ data }: MessageEvent<{ id: number; input: BakeInput }>) => {
  const wasm = await kernel;
  const result = wasm && runOcclusion(wasm, data.input);
  self.postMessage({ id: data.id, result }, { transfer: result ? [result.buffer] : [] });
};
