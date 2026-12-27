import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_BLOOD_WASM_URL,
  DEFAULT_RUST_WASM_URL,
  RUST_WASM_ABI_VERSION,
  createRustWasmAdapter,
  fillFbm2GridJs,
  generatePolyDotsJs,
  getRustWasmBackend,
  loadRustWasm,
  mulberry32FillJs,
  onWasmReady,
  resetRustWasmForTests,
  type RustWasmExports,
  type WasmFetchService,
} from './rustWasmBridge.ts';
import {
  createPhysicsScratch,
  separateCircleAgentsXZ,
  stepPhysicsConstraints,
  type RigidBodyState,
} from './dioramaPhysics.ts';

interface BloodRawExports {
  readonly memory: WebAssembly.Memory;
  readonly blood_alloc: (byteLen: number, align: number) => number;
  readonly blood_free: (ptr: number, byteLen: number) => void;
  readonly citylit_wasm_abi_version: () => number;
  readonly separate_circle_agents_xz: (
    axPtr: number,
    azPtr: number,
    scalesPtr: number,
    count: number,
    baseRadius: number
  ) => void;
  readonly step_physics_batch: (
    inPtr: number,
    inLen: number,
    outPtr: number,
    outCap: number
  ) => number;
  readonly fill_fbm2_grid: (
    outPtr: number,
    width: number,
    height: number,
    originX: number,
    originY: number,
    stepX: number,
    stepY: number
  ) => number;
  readonly mulberry32_fill: (seed: number, outPtr: number, count: number) => number;
  readonly generate_poly_dots: (
    polyPtr: number,
    polyLen: number,
    exclDataPtr: number,
    exclDataLen: number,
    exclOffsetsPtr: number,
    exclLensPtr: number,
    exclCount: number,
    step: number,
    radius: number,
    outXyzPtr: number,
    outCapFloats: number
  ) => number;
}

function wrapBloodExports(raw: BloodRawExports): RustWasmExports {
  return {
    memory: raw.memory,
    alloc: (byteLen: number) => raw.blood_alloc(byteLen, 8) >>> 0,
    dealloc: (ptr: number, byteLen: number) => raw.blood_free(ptr, byteLen),
    citylit_wasm_abi_version: () => raw.citylit_wasm_abi_version() >>> 0,
    separate_circle_agents_xz: raw.separate_circle_agents_xz,
    step_physics_batch: (inPtr, inLen, outPtr, outCap) =>
      raw.step_physics_batch(inPtr, inLen, outPtr, outCap) >>> 0,
    fill_fbm2_grid: (outPtr, width, height, originX, originY, stepX, stepY) =>
      raw.fill_fbm2_grid(outPtr, width, height, originX, originY, stepX, stepY) >>> 0,
    mulberry32_fill: (seed, outPtr, count) => raw.mulberry32_fill(seed, outPtr, count) >>> 0,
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
      outXyzPtr,
      outCapFloats
    ) =>
      raw.generate_poly_dots(
        polyPtr,
        polyLen,
        exclDataPtr,
        exclDataLen,
        exclOffsetsPtr,
        exclLensPtr,
        exclCount,
        step,
        radius,
        outXyzPtr,
        outCapFloats
      ) >>> 0,
  };
}

test('compiled citylit_wasm_blood.wasm has zero imports and matches JS outputs across all kernels', async (t) => {
  const wasmPath = path.resolve(import.meta.dirname, '../../public/wasm/citylit_wasm_blood.wasm');
  if (!fs.existsSync(wasmPath)) {
    t.skip('public/wasm/citylit_wasm_blood.wasm not present');
    return;
  }

  const bytes = fs.readFileSync(wasmPath);
  const module = await WebAssembly.compile(bytes);
  assert.deepEqual(
    WebAssembly.Module.imports(module),
    [],
    'Blood wasm module must be freestanding with zero host imports'
  );

  const instance = await WebAssembly.instantiate(module, {});
  const initCtors = instance.exports['__wasm_call_ctors'];
  if (typeof initCtors === 'function') {
    (initCtors as () => void)();
  }
  const raw = instance.exports as unknown as BloodRawExports;

  const adapter = createRustWasmAdapter(wrapBloodExports(raw));
  try {
    assert.equal(adapter.abiVersion, RUST_WASM_ABI_VERSION);

    // 1. fbm2 grid parity (small, multi-tile wide > 128, and negative step directions)
    const fbmCases: readonly [number, number, number, number, number, number][] = [
      [32, 32, -3, -3, 0.25, 0.25],
      [256, 17, -4, -4, 8 / 256, 8 / 256],
      [137, 19, 5.25, 3.75, -0.17, -0.23],
    ];
    for (const [w, h, ox, oy, sx, sy] of fbmCases) {
      const fbmJs = fillFbm2GridJs(w, h, ox, oy, sx, sy);
      const fbmBlood = adapter.fillFbm2Grid(w, h, ox, oy, sx, sy);
      assert.equal(fbmBlood.length, fbmJs.length);
      for (let i = 0; i < fbmJs.length; i++) {
        assert.ok(
          Math.abs(fbmJs[i] - fbmBlood[i]) < 1e-6,
          `fbm2 mismatch (${w}x${h}) at ${i}: js=${fbmJs[i]} blood=${fbmBlood[i]}`
        );
      }
    }

    // 2. mulberry32 exact parity
    const rngJs = mulberry32FillJs(0x5a17c1, 1024);
    const rngBlood = adapter.mulberry32Fill(0x5a17c1, 1024);
    assert.equal(rngBlood.length, rngJs.length);
    for (let i = 0; i < rngJs.length; i++) {
      assert.equal(rngBlood[i], rngJs[i], `mulberry32 mismatch at ${i}`);
    }

    // 3. globe dot-cloud parity (exclusion hole + concave U-shape + multiple holes)
    const saPoly = [
      16.45, -28.6, 20, -24.8, 22.8, -25.4, 25.4, -25.7, 29.5, -22.1, 31.8, -24, 32.9, -26.8, 31.2,
      -29.8, 27.9, -33, 23, -34.2, 18.4, -34.3, 17.8, -32,
    ];
    const lesotho = [27, -30.6, 29.4, -30.6, 29.4, -28.6, 27, -28.6];
    const dotsJs = generatePolyDotsJs(saPoly, 0.35, 5.015, [lesotho]);
    const dotsBlood = adapter.generatePolyDots(saPoly, 0.35, 5.015, [lesotho]);
    assert.equal(dotsBlood.length, dotsJs.length);
    for (let i = 0; i < dotsJs.length; i++) {
      assert.ok(Math.abs(dotsJs[i] - dotsBlood[i]) < 1e-5, `globeDots mismatch at ${i}`);
    }

    const uShape = [0, 0, 10, 0, 10, 10, 7, 10, 7, 3, 3, 3, 3, 10, 0, 10];
    const holeA = [0.5, 0.5, 2.5, 0.5, 2.5, 2.5, 0.5, 2.5];
    const holeB = [7.5, 0.5, 9.5, 0.5, 9.5, 2.5, 7.5, 2.5];
    const uDotsJs = generatePolyDotsJs(uShape, 0.4, 5.015, [holeA, holeB]);
    const uDotsBlood = adapter.generatePolyDots(uShape, 0.4, 5.015, [holeA, holeB]);
    assert.equal(uDotsBlood.length, uDotsJs.length);
    for (let i = 0; i < uDotsJs.length; i++) {
      assert.ok(Math.abs(uDotsJs[i] - uDotsBlood[i]) < 1e-5, `uShape dots mismatch at ${i}`);
    }

    // 4. separateCircleAgentsXZ parity (includes coincident pair & min-radius clamp)
    const axJs = new Float32Array([0, 0, 0.1, 0.25, 0.26, -0.1, 5.0, 5.1]);
    const azJs = new Float32Array([0, 0, 0.05, 0.1, 0.12, -0.05, 5.0, 5.0]);
    const axBlood = axJs.slice();
    const azBlood = azJs.slice();
    const scales = new Float32Array([1, 1.2, 0.9, 1.1, 0.1, 1.5, 1.0, 0.2]);
    separateCircleAgentsXZ(axJs, azJs, scales, axJs.length, 0.24);
    adapter.separateCircleAgentsXZ(axBlood, azBlood, scales, axBlood.length, 0.24);
    for (let i = 0; i < axJs.length; i++) {
      assert.ok(Math.abs(axJs[i] - axBlood[i]) < 1e-5, `ax mismatch at ${i}`);
      assert.ok(Math.abs(azJs[i] - azBlood[i]) < 1e-5, `az mismatch at ${i}`);
    }

    // 5. stepPhysicsBatch parity (dynamic pair + grounding)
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
    const bloodOut = adapter.stepPhysicsBatch(physicsInput, 2);
    assert.ok(bloodOut !== null);
    assert.equal(bloodOut[0], jsCorrections);
    assert.ok(Math.abs(bloodOut[1] - bodies[0].x) < 1e-9);
    assert.ok(Math.abs(bloodOut[11] - bodies[1].x) < 1e-9);
    assert.equal(bloodOut[10], 1);
    assert.equal(bloodOut[20], 1);

    // 6. Zero-copy arena and physics session work directly inside Blood linear memory
    const arena = adapter.createAgentArena(4);
    assert.equal(arena.isWasmBacked, true);
    arena.ax.set([0, 0.1, 2, 3]);
    arena.az.set([0, 0, 0, 0]);
    arena.scales.set([1, 1, 1, 1]);
    arena.separate(4, 0.24);
    assert.ok(Math.abs(arena.ax[1] - arena.ax[0]) >= 0.479);
    arena.dispose();

    const session = adapter.createPhysicsSession(2, 0);
    assert.equal(session.isWasmBacked, true);
    session.input.set(physicsInput);
    const written = session.step(2, 0);
    assert.equal(written, 21);
    assert.equal(session.output[0], jsCorrections);
    assert.ok(Math.abs(session.output[1] - bodies[0].x) < 1e-9);
    assert.ok(Math.abs(session.output[11] - bodies[1].x) < 1e-9);
    session.dispose();
  } finally {
    adapter.dispose();
  }
});

test('loadRustWasm prefers Blood Wasm, falls back to Rust Wasm, and notifies subscribers', async (t) => {
  const bloodPath = path.resolve(import.meta.dirname, '../../public/wasm/citylit_wasm_blood.wasm');
  const rustPath = path.resolve(import.meta.dirname, '../../public/wasm/citylit_wasm.wasm');
  if (!fs.existsSync(bloodPath) || !fs.existsSync(rustPath)) {
    t.skip('wasm artifacts not present');
    return;
  }

  const bloodBytes = fs.readFileSync(bloodPath);
  const rustBytes = fs.readFileSync(rustPath);

  const makeResponse = (bytes: Buffer) =>
    new Response(new Uint8Array(bytes), {
      status: 200,
      headers: { 'content-type': 'application/wasm' },
    });

  // 1. Primary path picks blood-wasm and fires onWasmReady.
  resetRustWasmForTests();
  try {
    const seen: string[] = [];
    const unsub = onWasmReady((backend) => seen.push(backend));
    const service: WasmFetchService = {
      async fetchBytes(url) {
        if (url === DEFAULT_BLOOD_WASM_URL) return makeResponse(bloodBytes);
        return makeResponse(rustBytes);
      },
    };
    const backend = await loadRustWasm(undefined, service);
    unsub();
    assert.equal(backend, 'blood-wasm');
    assert.equal(getRustWasmBackend(), 'blood-wasm');
    assert.deepEqual(seen, ['blood-wasm']);
  } finally {
    resetRustWasmForTests();
  }

  // 2. When Blood artifact is unavailable, transparently falls back to rust-wasm.
  try {
    const seen: string[] = [];
    onWasmReady((backend) => seen.push(backend));
    const service: WasmFetchService = {
      async fetchBytes(url) {
        if (url === DEFAULT_BLOOD_WASM_URL) {
          return new Response('', { status: 404 });
        }
        assert.equal(url, DEFAULT_RUST_WASM_URL);
        return makeResponse(rustBytes);
      },
    };
    const backend = await loadRustWasm(undefined, service);
    assert.equal(backend, 'rust-wasm');
    assert.equal(getRustWasmBackend(), 'rust-wasm');
    assert.deepEqual(seen, ['rust-wasm']);
  } finally {
    resetRustWasmForTests();
  }
});
