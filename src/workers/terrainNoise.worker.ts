import { fillFbm2GridFast, loadRustWasm } from '../lib/rustWasmBridge';

export interface TerrainNoiseRequest {
  id: number;
  width: number;
  height: number;
  originX: number;
  originY: number;
  stepX: number;
  stepY: number;
}

export interface TerrainNoiseResponse {
  id: number;
  buffer: ArrayBuffer;
  length: number;
}

// Warm Blood/Rust Wasm inside the worker once so subsequent terrain grids run off-thread at native speed.
const wasmWarmup = loadRustWasm();

self.addEventListener('message', (event: MessageEvent<TerrainNoiseRequest>) => {
  const req = event.data;
  void wasmWarmup.then(() => {
    const grid = fillFbm2GridFast(
      req.width,
      req.height,
      req.originX,
      req.originY,
      req.stepX,
      req.stepY
    );
    // Copy into a dedicated transferable buffer so Wasm linear memory is never detached.
    const out = new Float32Array(grid.length);
    out.set(grid);
    const response: TerrainNoiseResponse = {
      id: req.id,
      buffer: out.buffer,
      length: out.length,
    };
    self.postMessage(response, { transfer: [out.buffer] });
  });
});
