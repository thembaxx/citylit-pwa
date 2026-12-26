import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  RUST_WASM_ABI_VERSION,
  createAgentArena,
  createPhysicsSession,
  createRustWasmAdapter,
  fbm2Js,
  fillFbm2GridFast,
  fillFbm2GridJs,
  generatePolyDotsFast,
  generatePolyDotsJs,
  getRustWasmBackend,
  instantiateRustWasmBytes,
  mulberry32FillFast,
  mulberry32FillJs,
  resetRustWasmForTests,
  separateCircleAgentsXZFast,
  type RustWasmExports,
} from './rustWasmBridge.ts';
import { mulberry32, latLonToVec3 } from './globeMath.ts';
import {
  createPhysicsScratch,
  separateCircleAgentsXZ,
  stepPhysicsConstraints,
  type RigidBodyState,
} from './dioramaPhysics.ts';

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

  adapter.dispose();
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

test('compiled citylit_wasm.wasm matches JS outputs across all kernels', async (t) => {
  const wasmPath = path.resolve(import.meta.dirname, '../../public/wasm/citylit_wasm.wasm');
  if (!fs.existsSync(wasmPath)) {
    t.skip('public/wasm/citylit_wasm.wasm not present');
    return;
  }

  resetRustWasmForTests();
  try {
    const adapter = await instantiateRustWasmBytes(fs.readFileSync(wasmPath));
    assert.equal(adapter.abiVersion, RUST_WASM_ABI_VERSION);

    // 1. fbm2 grid parity
    const fbmJs = fillFbm2GridJs(32, 32, -3, -3, 0.25, 0.25);
    const fbmWasm = adapter.fillFbm2Grid(32, 32, -3, -3, 0.25, 0.25);
    assert.equal(fbmWasm.length, fbmJs.length);
    for (let i = 0; i < fbmJs.length; i++) {
      assert.ok(Math.abs(fbmJs[i] - fbmWasm[i]) < 1e-6, `fbm2 mismatch at ${i}`);
    }

    // 2. mulberry32 parity
    const rngJs = mulberry32FillJs(0x5a17c1, 1024);
    const rngWasm = adapter.mulberry32Fill(0x5a17c1, 1024);
    assert.equal(rngWasm.length, rngJs.length);
    for (let i = 0; i < rngJs.length; i++) {
      assert.equal(rngWasm[i], rngJs[i], `mulberry32 mismatch at ${i}`);
    }

    // 3. globe dot-cloud parity (with exclusion hole)
    const saPoly = [
      16.45, -28.6, 20, -24.8, 22.8, -25.4, 25.4, -25.7, 29.5, -22.1, 31.8, -24, 32.9, -26.8, 31.2,
      -29.8, 27.9, -33, 23, -34.2, 18.4, -34.3, 17.8, -32,
    ];
    const lesotho = [27, -30.6, 29.4, -30.6, 29.4, -28.6, 27, -28.6];
    const dotsJs = generatePolyDotsJs(saPoly, 0.35, 5.015, [lesotho]);
    const dotsWasm = adapter.generatePolyDots(saPoly, 0.35, 5.015, [lesotho]);
    assert.equal(dotsWasm.length, dotsJs.length);
    for (let i = 0; i < dotsJs.length; i++) {
      assert.ok(Math.abs(dotsJs[i] - dotsWasm[i]) < 1e-5, `globeDots mismatch at ${i}`);
    }

    // 4. separateCircleAgentsXZ parity
    const axJs = new Float32Array([0, 0.1, 0.25, 0.26, -0.1]);
    const azJs = new Float32Array([0, 0.05, 0.1, 0.12, -0.05]);
    const axWasm = axJs.slice();
    const azWasm = azJs.slice();
    const scales = new Float32Array([1, 1.2, 0.9, 1.1, 1]);
    separateCircleAgentsXZ(axJs, azJs, scales, 5, 0.24);
    adapter.separateCircleAgentsXZ(axWasm, azWasm, scales, 5, 0.24);
    for (let i = 0; i < 5; i++) {
      assert.ok(Math.abs(axJs[i] - axWasm[i]) < 1e-5, `ax mismatch at ${i}`);
      assert.ok(Math.abs(azJs[i] - azWasm[i]) < 1e-5, `az mismatch at ${i}`);
    }

    // 5. stepPhysicsBatch parity
    const dt = 1 / 60;
    const bodies: RigidBodyState[] = [
      {
        id: 1,
        label: 'a',
        category: 'vehicle',
        x: 0,
        y: 0,
        z: 0,
        prevX: 0,
        prevY: 0,
        prevZ: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        halfX: 0.5,
        halfY: 0.5,
        halfZ: 0.5,
        footOffsetY: 0,
        inverseMass: 1,
        restitution: 0.2,
        grounded: false,
        maxHoverGap: 0.1,
        maxStepUp: 0.1,
        maxSnapDown: 0.1,
        kinematic: false,
        collideStatic: true,
        clampToPlinth: true,
      },
      {
        id: 2,
        label: 'b',
        category: 'vehicle',
        x: 0.4,
        y: 0,
        z: 0,
        prevX: 0.4,
        prevY: 0,
        prevZ: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        halfX: 0.5,
        halfY: 0.5,
        halfZ: 0.5,
        footOffsetY: 0,
        inverseMass: 1,
        restitution: 0.2,
        grounded: false,
        maxHoverGap: 0.1,
        maxStepUp: 0.1,
        maxSnapDown: 0.1,
        kinematic: false,
        collideStatic: true,
        clampToPlinth: true,
      },
    ];
    const physicsInput = new Float64Array([
      dt,
      -5,
      5,
      -5,
      5,
      0,
      2,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0.5,
      0.5,
      0.5,
      0,
      1,
      0.2,
      0.1,
      0.1,
      0.1,
      0,
      6,
      0.4,
      0,
      0,
      0.4,
      0,
      0,
      0,
      0,
      0,
      0.5,
      0.5,
      0.5,
      0,
      1,
      0.2,
      0.1,
      0.1,
      0.1,
      0,
      6,
    ]);
    const jsCorrections = stepPhysicsConstraints(
      bodies,
      [],
      () => 0,
      { minX: -5, maxX: 5, minZ: -5, maxZ: 5, floorY: 0 },
      dt,
      createPhysicsScratch()
    );
    const wasmOut = adapter.stepPhysicsBatch(physicsInput, 2);
    assert.ok(wasmOut !== null);
    assert.equal(wasmOut[0], jsCorrections);
    assert.ok(Math.abs(wasmOut[1] - bodies[0].x) < 1e-9);
    assert.ok(Math.abs(wasmOut[11] - bodies[1].x) < 1e-9);

    // 6. Zero-copy view methods return identical data without extra copy allocations
    const fbmViewA = adapter.fillFbm2GridView(16, 16, 0, 0, 0.25, 0.25);
    const fbmViewB = adapter.fillFbm2GridView(16, 16, 1, 1, 0.25, 0.25);
    assert.equal(fbmViewA, fbmViewB, 'expected cached zero-copy view reuse for identical length');
    assert.ok(Math.abs(fbmViewB[0] - fbm2Js(1, 1)) < 1e-6);

    const rngView = adapter.mulberry32FillView(0x5a17c1, 1024);
    assert.equal(rngView.length, 1024);
    assert.equal(rngView[0], rngJs[0]);

    const dotsView = adapter.generatePolyDotsView(saPoly, 0.35, 5.015, [lesotho]);
    assert.equal(dotsView.length, dotsJs.length);
    assert.ok(Math.abs(dotsView[0] - dotsJs[0]) < 1e-5);

    const physView = adapter.stepPhysicsBatchView(physicsInput, 2);
    assert.ok(physView !== null);
    assert.equal(physView[0], jsCorrections);
    assert.ok(Math.abs(physView[1] - bodies[0].x) < 1e-9);

    // 7. WasmAgentArena operates directly inside linear memory with zero copy
    const arena = createAgentArena(4);
    assert.equal(arena.isWasmBacked, true);
    arena.ax.set([0, 0.1, 2.0, 3.0]);
    arena.az.set([0, 0, 0, 0]);
    arena.scales.set([1, 1, 1, 1]);
    arena.separate(4, 0.24);
    assert.ok(Math.abs(arena.ax[1] - arena.ax[0]) >= 0.479);
    arena.dispose();

    // 8. WasmPhysicsSession executes zero-copy step_physics_batch parity
    const session = createPhysicsSession(2, 0);
    assert.equal(session.isWasmBacked, true);
    session.input.set(physicsInput);
    const written = session.step(2, 0);
    assert.equal(written, 21);
    assert.equal(session.output[0], jsCorrections);
    assert.ok(Math.abs(session.output[1] - bodies[0].x) < 1e-9);
    assert.ok(Math.abs(session.output[11] - bodies[1].x) < 1e-9);
    session.dispose();
  } finally {
    resetRustWasmForTests();
  }
});

test('adapter recreates cached views after memory.grow() and frees persistent arenas', () => {
  const { exports, liveAllocations } = createMockExports();
  const adapter = createRustWasmAdapter(exports);

  const arena = adapter.createAgentArena(4);
  arena.ax.set([0, 0.05, 5, 6]);
  arena.az.set([0, 0, 0, 0]);
  arena.scales.set([1, 1, 1, 1]);

  const session = adapter.createPhysicsSession(2, 0);
  session.input.set([1 / 60, -5, 5, -5, 5, 0, 2, 0]);

  const initialBuffer = exports.memory.buffer;
  // Force linear memory growth so every existing TypedArray view becomes detached.
  exports.memory.grow(2);
  assert.notEqual(exports.memory.buffer, initialBuffer);

  arena.sync();
  arena.separate(2, 0.24);
  assert.equal(arena.ax.buffer, exports.memory.buffer);
  assert.ok(Math.abs(arena.ax[1] - arena.ax[0]) >= 0.479);

  session.sync();
  assert.equal(session.input.buffer, exports.memory.buffer);
  assert.equal(session.output.buffer, exports.memory.buffer);
  assert.equal(session.step(2, 0), 21);
  assert.equal(session.output[0], 2);

  // Expanding session capacity keeps views valid and frees old slabs.
  session.ensureCapacity(6, 4);
  assert.equal(session.input.length, 8 + 6 * 20 + 4 * 6);
  assert.equal(session.output.length, 1 + 6 * 10);

  // JS fallback arena works identically without Wasm.
  resetRustWasmForTests();
  const jsArena = createAgentArena(2);
  assert.equal(jsArena.isWasmBacked, false);
  jsArena.ax.set([0, 0.05]);
  jsArena.scales.set([1, 1]);
  jsArena.separate(2, 0.24);
  assert.ok(Math.abs(jsArena.ax[1] - jsArena.ax[0]) >= 0.479);
  jsArena.dispose();

  adapter.dispose();
  assert.equal(liveAllocations.size, 0, 'adapter leaked arena/session/scratch allocations');
});
