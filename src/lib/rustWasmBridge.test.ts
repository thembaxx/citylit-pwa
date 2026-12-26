import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RUST_WASM_ABI_VERSION,
  createRustWasmAdapter,
  fbm2Js,
  fillFbm2GridFast,
  fillFbm2GridJs,
  generatePolyDotsFast,
  generatePolyDotsJs,
  getRustWasmBackend,
  mulberry32FillFast,
  mulberry32FillJs,
  resetRustWasmForTests,
  separateCircleAgentsXZFast,
  type RustWasmExports,
} from './rustWasmBridge.ts';
import { mulberry32, latLonToVec3 } from './globeMath.ts';
import { separateCircleAgentsXZ } from './dioramaPhysics.ts';

function createMockExports(): { exports: RustWasmExports; liveAllocations: Map<number, number> } {
  const memory = new WebAssembly.Memory({ initial: 4 });
  let cursor = 16;
  const liveAllocations = new Map<number, number>();

  const alloc = (byteLen: number): number => {
    const aligned = Math.ceil(byteLen / 8) * 8;
    const ptr = cursor;
    cursor += aligned;
    liveAllocations.set(ptr, byteLen);
    return ptr;
  };
  const dealloc = (ptr: number, byteLen: number): void => {
    assert.equal(liveAllocations.get(ptr), byteLen, `mismatched dealloc for ptr=${ptr}`);
    liveAllocations.delete(ptr);
  };

  const exports: RustWasmExports = {
    memory,
    alloc,
    dealloc,
    citylit_wasm_abi_version: () => RUST_WASM_ABI_VERSION,
    separate_circle_agents_xz: (axPtr, azPtr, scalesPtr, count, baseRadius) => {
      const ax = new Float32Array(memory.buffer, axPtr, count);
      const az = new Float32Array(memory.buffer, azPtr, count);
      const scales = new Float32Array(memory.buffer, scalesPtr, count);
      separateCircleAgentsXZ(ax, az, scales, count, baseRadius);
    },
    step_physics_batch: (inPtr, _inLen, outPtr, outCap) => {
      const out = new Float64Array(memory.buffer, outPtr, outCap);
      const input = new Float64Array(memory.buffer, inPtr, 8);
      out[0] = Math.round(input[6]);
      return outCap;
    },
    fill_fbm2_grid: (outPtr, width, height, originX, originY, stepX, stepY) => {
      const grid = fillFbm2GridJs(width, height, originX, originY, stepX, stepY);
      new Float32Array(memory.buffer, outPtr, grid.length).set(grid);
      return grid.length;
    },
    mulberry32_fill: (seed, outPtr, count) => {
      const values = mulberry32FillJs(seed, count);
      new Float32Array(memory.buffer, outPtr, values.length).set(values);
      return values.length;
    },
    generate_poly_dots: (
      polyPtr,
      polyLen,
      exclDataPtr,
      exclDataLen,
      exclOffsetsPtr,
      exclLensPtr,
      exclCount,
      step,
      radius,
      outPtr
    ) => {
      const poly = Array.from(new Float64Array(memory.buffer, polyPtr, polyLen));
      const exclData = exclDataLen
        ? new Float64Array(memory.buffer, exclDataPtr, exclDataLen)
        : new Float64Array(0);
      const offsets = exclCount
        ? new Uint32Array(memory.buffer, exclOffsetsPtr, exclCount)
        : new Uint32Array(0);
      const lens = exclCount
        ? new Uint32Array(memory.buffer, exclLensPtr, exclCount)
        : new Uint32Array(0);
      const exclude: number[][] = [];
      for (let i = 0; i < exclCount; i++) {
        exclude.push(Array.from(exclData.subarray(offsets[i], offsets[i] + lens[i])));
      }
      const dots = generatePolyDotsJs(poly, step, radius, exclude);
      new Float32Array(memory.buffer, outPtr, dots.length).set(dots);
      return dots.length;
    },
  };

  return { exports, liveAllocations };
}

test('js fallback matches globeMath helpers and stays deterministic', () => {
  resetRustWasmForTests();
  assert.equal(getRustWasmBackend(), 'js-fallback');

  const rng = mulberry32(42);
  const batch = mulberry32FillFast(42, 8);
  for (let i = 0; i < batch.length; i++) {
    assert.ok(Math.abs(batch[i] - rng()) < 1e-6);
  }

  const grid = fillFbm2GridFast(4, 3, -1, -2, 0.5, 0.25);
  assert.equal(grid.length, 12);
  assert.ok(Math.abs(grid[0] - fbm2Js(-1, -2)) < 1e-6);

  const square = [0, 0, 10, 0, 10, 10, 0, 10];
  const hole = [4, 4, 6, 4, 6, 6, 4, 6];
  const full = generatePolyDotsFast(square, 2, 5);
  const holed = generatePolyDotsFast(square, 2, 5, [hole]);
  assert.ok(full.length > 0 && full.length % 3 === 0);
  assert.ok(holed.length < full.length);

  const p0 = latLonToVec3(0, 0, 5);
  assert.ok(Math.abs(full[0] - p0.x) < 1e-5);
  assert.ok(Math.abs(full[1] - p0.y) < 1e-5);
  assert.ok(Math.abs(full[2] - p0.z) < 1e-5);

  const ax = new Float32Array([0, 0.1]);
  const az = new Float32Array([0, 0]);
  const scales = new Float32Array([1, 1]);
  separateCircleAgentsXZFast(ax, az, scales, 2, 0.24);
  assert.ok(Math.abs(ax[1] - ax[0]) >= 0.479);
});

test('linear-memory adapter marshals all kernels and frees every allocation', () => {
  const { exports, liveAllocations } = createMockExports();
  const adapter = createRustWasmAdapter(exports);
  assert.equal(adapter.abiVersion, RUST_WASM_ABI_VERSION);

  const ax = new Float32Array([0, 0.05, 1.5]);
  const az = new Float32Array([0, 0, 0]);
  const scales = new Float32Array([1, 1, 1]);
  adapter.separateCircleAgentsXZ(ax, az, scales, 3, 0.24);
  assert.ok(Math.abs(ax[1] - ax[0]) >= 0.479);

  const grid = adapter.fillFbm2Grid(5, 4, 0, 0, 0.5, 0.5);
  assert.equal(grid.length, 20);
  assert.ok(Math.abs(grid[0] - fbm2Js(0, 0)) < 1e-6);

  const prng = adapter.mulberry32Fill(1234, 6);
  assert.equal(prng.length, 6);
  assert.ok(prng.every((v) => v >= 0 && v < 1));

  const outer = [16, -35, 33, -35, 33, -22, 16, -22];
  const excl = [22, -30, 26, -30, 26, -26, 22, -26];
  const dots = adapter.generatePolyDots(outer, 2, 5.015, [excl]);
  assert.ok(dots.length > 0 && dots.length % 3 === 0);

  const physicsIn = new Float64Array([1 / 60, -5, 5, -5, 5, 0, 1, 0]);
  const physicsOut = adapter.stepPhysicsBatch(physicsIn, 1);
  assert.ok(physicsOut && physicsOut[0] === 1);

  assert.equal(liveAllocations.size, 0, 'adapter leaked scratch memory allocations');
});

test('adapter rejects mismatched ABI versions', () => {
  const { exports } = createMockExports();
  const badExports: RustWasmExports = {
    ...exports,
    citylit_wasm_abi_version: () => RUST_WASM_ABI_VERSION + 1,
  };
  assert.throws(() => createRustWasmAdapter(badExports), /ABI mismatch/);
});
