import { separateCircleAgentsXZ } from './dioramaPhysics.ts';

export const RUST_WASM_ABI_VERSION = 1;
export const DEFAULT_BLOOD_WASM_URL = '/wasm/citylit_wasm_blood.wasm';
export const DEFAULT_RUST_WASM_URL = '/wasm/citylit_wasm.wasm';

export interface RustWasmExports {
  readonly memory: WebAssembly.Memory;
  readonly alloc: (byteLen: number) => number;
  readonly dealloc: (ptr: number, byteLen: number) => void;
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

export type RustWasmBackend = 'blood-wasm' | 'rust-wasm' | 'js-fallback';

/** Explicit capability seam (inspired by Blood typed effects) for deterministic tests. */
export interface WasmFetchService {
  readonly fetchBytes: (url: string) => Promise<Response>;
}

export const PHYSICS_HEADER_DOUBLES = 8;
export const PHYSICS_BODY_DOUBLES = 20;
export const PHYSICS_OBSTACLE_DOUBLES = 6;
export const PHYSICS_OUTPUT_BODY_DOUBLES = 10;

export interface WasmAgentArena {
  readonly capacity: number;
  readonly isWasmBacked: boolean;
  ax: Float32Array;
  az: Float32Array;
  scales: Float32Array;
  /** Refresh TypedArray views if Wasm linear memory grew and detached the buffer. */
  sync: () => void;
  /** Run circle separation in place with zero copy when Wasm-backed. */
  separate: (count: number, baseRadius: number) => void;
  dispose: () => void;
}

export interface WasmPhysicsSession {
  readonly isWasmBacked: boolean;
  input: Float64Array;
  output: Float64Array;
  /** Ensure Wasm-backed input/output slabs can hold at least bodyCount & obstacleCount. */
  ensureCapacity: (bodyCount: number, obstacleCount: number) => void;
  /** Refresh TypedArray views if Wasm linear memory grew and detached the buffer. */
  sync: () => void;
  /**
   * Execute `step_physics_batch` directly over the session's `input`/`output` views.
   * Returns the number of `f64` elements written to `output` (0 on invalid input).
   */
  step: (bodyCount: number, obstacleCount: number) => number;
  dispose: () => void;
}

export interface RustWasmAdapter {
  readonly abiVersion: number;
  separateCircleAgentsXZ: (
    ax: Float32Array,
    az: Float32Array,
    scales: Float32Array,
    count: number,
    baseRadius: number
  ) => void;
  stepPhysicsBatch: (input: Float64Array, bodyCount: number) => Float64Array | null;
  /** Zero-copy view into Wasm output slab (valid until next stepPhysicsBatch* call). */
  stepPhysicsBatchView: (input: Float64Array, bodyCount: number) => Float64Array | null;
  fillFbm2Grid: (
    width: number,
    height: number,
    originX: number,
    originY: number,
    stepX: number,
    stepY: number
  ) => Float32Array;
  /** Zero-copy view into Wasm output slab (valid until next fillFbm2Grid* call). */
  fillFbm2GridView: (
    width: number,
    height: number,
    originX: number,
    originY: number,
    stepX: number,
    stepY: number
  ) => Float32Array;
  mulberry32Fill: (seed: number, count: number) => Float32Array;
  /** Zero-copy view into Wasm output slab (valid until next mulberry32Fill* call). */
  mulberry32FillView: (seed: number, count: number) => Float32Array;
  generatePolyDots: (
    poly: readonly number[],
    step: number,
    radius: number,
    exclude?: readonly (readonly number[])[]
  ) => Float32Array;
  /** Zero-copy view into Wasm output slab (valid until next generatePolyDots* call). */
  generatePolyDotsView: (
    poly: readonly number[],
    step: number,
    radius: number,
    exclude?: readonly (readonly number[])[]
  ) => Float32Array;
  createAgentArena: (capacity: number) => WasmAgentArena;
  createPhysicsSession: (maxBodies: number, maxObstacles: number) => WasmPhysicsSession;
  dispose: () => void;
}

const OUTPUT_BODY_DOUBLES = PHYSICS_OUTPUT_BODY_DOUBLES;

function hashSeedJs(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function noise2Js(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hashSeedJs(ix, iy);
  const b = hashSeedJs(ix + 1, iy);
  const c = hashSeedJs(ix, iy + 1);
  const d = hashSeedJs(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2Js(x: number, y: number): number {
  return (
    noise2Js(x, y) * 0.55 +
    noise2Js(x * 2.1 + 7.3, y * 2.1 + 3.7) * 0.3 +
    noise2Js(x * 4.3 + 19.1, y * 4.3 + 11.9) * 0.15
  );
}

export function fillFbm2GridJs(
  width: number,
  height: number,
  originX: number,
  originY: number,
  stepX: number,
  stepY: number
): Float32Array {
  const out = new Float32Array(Math.max(0, width * height));
  let idx = 0;
  for (let row = 0; row < height; row++) {
    const y = originY + row * stepY;
    for (let col = 0; col < width; col++) {
      out[idx++] = fbm2Js(originX + col * stepX, y);
    }
  }
  return out;
}

export function mulberry32FillJs(seed: number, count: number): Float32Array {
  const out = new Float32Array(Math.max(0, count));
  let a = seed >>> 0;
  for (let i = 0; i < out.length; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    out[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return out;
}

function pointInPolyJs(x: number, y: number, poly: readonly number[]): boolean {
  if (poly.length < 6) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function generatePolyDotsJs(
  poly: readonly number[],
  step: number,
  radius: number,
  exclude?: readonly (readonly number[])[]
): Float32Array {
  if (poly.length < 6 || !Number.isFinite(step) || step <= 0) {
    return new Float32Array(0);
  }
  let x0 = 999;
  let x1 = -999;
  let y0 = 999;
  let y1 = -999;
  for (let i = 0; i < poly.length; i += 2) {
    x0 = Math.min(x0, poly[i]);
    x1 = Math.max(x1, poly[i]);
    y0 = Math.min(y0, poly[i + 1]);
    y1 = Math.max(y1, poly[i + 1]);
  }
  const pts: number[] = [];
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      if (
        pointInPolyJs(x, y, poly) &&
        (!exclude || !exclude.some((ex) => pointInPolyJs(x, y, ex)))
      ) {
        const phi = ((90 - y) * Math.PI) / 180;
        const theta = ((x + 180) * Math.PI) / 180;
        const sinPhi = Math.sin(phi);
        pts.push(
          -radius * sinPhi * Math.cos(theta),
          radius * Math.cos(phi),
          radius * sinPhi * Math.sin(theta)
        );
      }
    }
  }
  return new Float32Array(pts);
}

function estimateMaxDotFloats(poly: readonly number[], step: number): number {
  let x0 = 999;
  let x1 = -999;
  let y0 = 999;
  let y1 = -999;
  for (let i = 0; i < poly.length; i += 2) {
    x0 = Math.min(x0, poly[i]);
    x1 = Math.max(x1, poly[i]);
    y0 = Math.min(y0, poly[i + 1]);
    y1 = Math.max(y1, poly[i + 1]);
  }
  const cols = Math.max(1, Math.floor((x1 - x0) / step) + 2);
  const rows = Math.max(1, Math.floor((y1 - y0) / step) + 2);
  return cols * rows * 3;
}

function allocBytes(exports: RustWasmExports, byteLen: number): number {
  if (byteLen <= 0) return 0;
  const ptr = exports.alloc(byteLen);
  if (ptr === 0) {
    throw new Error(`citylit-wasm: alloc(${byteLen}) returned null`);
  }
  return ptr;
}

function freeBytes(exports: RustWasmExports, ptr: number, byteLen: number): void {
  if (ptr !== 0 && byteLen > 0) {
    exports.dealloc(ptr, byteLen);
  }
}

type TypedArrayCtor<T extends Float32Array | Float64Array | Uint32Array> = {
  readonly BYTES_PER_ELEMENT: number;
  new (buffer: ArrayBufferLike, byteOffset: number, length: number): T;
};

interface TypedScratchSlot<T extends Float32Array | Float64Array | Uint32Array> {
  ptr: number;
  capBytes: number;
  buffer: ArrayBufferLike | null;
  fullView: T | null;
  subView: T | null;
  subLen: number;
  readonly Ctor: TypedArrayCtor<T>;
}

function createTypedSlot<T extends Float32Array | Float64Array | Uint32Array>(
  Ctor: TypedArrayCtor<T>
): TypedScratchSlot<T> {
  return { ptr: 0, capBytes: 0, buffer: null, fullView: null, subView: null, subLen: -1, Ctor };
}

function ensureTypedScratch<T extends Float32Array | Float64Array | Uint32Array>(
  exports: RustWasmExports,
  slot: TypedScratchSlot<T>,
  minElements: number
): { ptr: number; view: T } {
  const byteLen = Math.max(0, minElements) * slot.Ctor.BYTES_PER_ELEMENT;
  if (byteLen > slot.capBytes || slot.ptr === 0) {
    const rawCap = Math.max(byteLen, slot.capBytes * 2, 256);
    // Keep slab sizes 8-byte aligned so f64/f32/u32 views remain properly aligned.
    const nextCap = Math.ceil(rawCap / 8) * 8;
    const nextPtr = allocBytes(exports, nextCap);
    if (slot.ptr !== 0) {
      freeBytes(exports, slot.ptr, slot.capBytes);
    }
    slot.ptr = nextPtr;
    slot.capBytes = nextCap;
    slot.buffer = null;
    slot.fullView = null;
    slot.subView = null;
    slot.subLen = -1;
  }
  const memBuf = exports.memory.buffer;
  if (slot.fullView === null || slot.buffer !== memBuf) {
    const fullLen = Math.floor(slot.capBytes / slot.Ctor.BYTES_PER_ELEMENT);
    slot.fullView = new slot.Ctor(memBuf, slot.ptr, fullLen);
    slot.buffer = memBuf;
    slot.subView = null;
    slot.subLen = -1;
  }
  return { ptr: slot.ptr, view: slot.fullView };
}

function sliceCachedView<T extends Float32Array | Float64Array | Uint32Array>(
  exports: RustWasmExports,
  slot: TypedScratchSlot<T>,
  length: number
): T {
  const memBuf = exports.memory.buffer;
  if (slot.fullView === null || slot.buffer !== memBuf) {
    const fullLen = Math.floor(slot.capBytes / slot.Ctor.BYTES_PER_ELEMENT);
    slot.fullView = new slot.Ctor(memBuf, slot.ptr, fullLen);
    slot.buffer = memBuf;
    slot.subView = null;
    slot.subLen = -1;
  }
  if (length === slot.fullView.length) {
    return slot.fullView;
  }
  if (slot.subView !== null && slot.subLen === length) {
    return slot.subView;
  }
  const view = slot.fullView.subarray(0, length) as T;
  slot.subView = view;
  slot.subLen = length;
  return view;
}

function releaseTypedScratch<T extends Float32Array | Float64Array | Uint32Array>(
  exports: RustWasmExports,
  slot: TypedScratchSlot<T>
): void {
  if (slot.ptr !== 0 && slot.capBytes > 0) {
    freeBytes(exports, slot.ptr, slot.capBytes);
    slot.ptr = 0;
    slot.capBytes = 0;
  }
  slot.buffer = null;
  slot.fullView = null;
  slot.subView = null;
  slot.subLen = -1;
}

const EMPTY_F32 = new Float32Array(0);
const EMPTY_F64 = new Float64Array(0);

function createJsAgentArena(capacity: number): WasmAgentArena {
  const cap = Math.max(1, capacity | 0);
  const ax = new Float32Array(cap);
  const az = new Float32Array(cap);
  const scales = new Float32Array(cap);
  return {
    capacity: cap,
    isWasmBacked: false,
    ax,
    az,
    scales,
    sync() {},
    separate(count, baseRadius) {
      if (count < 2) return;
      separateCircleAgentsXZ(ax, az, scales, Math.min(count, cap), baseRadius);
    },
    dispose() {},
  };
}

/**
 * Wrap raw `citylit-wasm` exports in a zero-copy marshaling adapter that caches
 * TypedArray views over linear memory (recreating them only when `memory.grow()`
 * detaches the buffer) and reuses persistent per-kernel scratch slabs to eliminate
 * per-frame allocator churn.
 */
export function createRustWasmAdapter(exports: RustWasmExports): RustWasmAdapter {
  const abiVersion = exports.citylit_wasm_abi_version();
  if (abiVersion !== RUST_WASM_ABI_VERSION) {
    throw new Error(
      `citylit-wasm ABI mismatch: expected v${RUST_WASM_ABI_VERSION}, got v${abiVersion}`
    );
  }

  let adapterDisposed = false;
  const sepAxSlot = createTypedSlot(Float32Array);
  const sepAzSlot = createTypedSlot(Float32Array);
  const sepScalesSlot = createTypedSlot(Float32Array);
  const fbmOutSlot = createTypedSlot(Float32Array);
  const rngOutSlot = createTypedSlot(Float32Array);
  const physInSlot = createTypedSlot(Float64Array);
  const physOutSlot = createTypedSlot(Float64Array);
  const polySlot = createTypedSlot(Float64Array);
  const exclDataSlot = createTypedSlot(Float64Array);
  const exclOffsetsSlot = createTypedSlot(Uint32Array);
  const exclLensSlot = createTypedSlot(Uint32Array);
  const dotsOutSlot = createTypedSlot(Float32Array);
  const activeDisposers = new Set<() => void>();

  function runPhysicsBatch(input: Float64Array, bodyCount: number): Float64Array | null {
    const outCap = 1 + bodyCount * OUTPUT_BODY_DOUBLES;
    const inSlot = ensureTypedScratch(exports, physInSlot, input.length);
    const outSlot = ensureTypedScratch(exports, physOutSlot, outCap);
    // Refresh input view in case ensuring physOutSlot grew linear memory.
    const inView = sliceCachedView(exports, physInSlot, input.length);
    inView.set(input);
    const written = exports.step_physics_batch(inSlot.ptr, input.length, outSlot.ptr, outCap);
    if (written === 0) return null;
    return sliceCachedView(exports, physOutSlot, written);
  }

  function runFillFbm2Grid(
    width: number,
    height: number,
    originX: number,
    originY: number,
    stepX: number,
    stepY: number
  ): Float32Array {
    const total = Math.max(0, width * height);
    if (total === 0) return EMPTY_F32;
    const outSlot = ensureTypedScratch(exports, fbmOutSlot, total);
    const written = exports.fill_fbm2_grid(
      outSlot.ptr,
      width,
      height,
      originX,
      originY,
      stepX,
      stepY
    );
    return sliceCachedView(exports, fbmOutSlot, written);
  }

  function runMulberry32Fill(seed: number, count: number): Float32Array {
    if (count <= 0) return EMPTY_F32;
    const outSlot = ensureTypedScratch(exports, rngOutSlot, count);
    const written = exports.mulberry32_fill(seed >>> 0, outSlot.ptr, count);
    return sliceCachedView(exports, rngOutSlot, written);
  }

  function runGeneratePolyDots(
    poly: readonly number[],
    step: number,
    radius: number,
    exclude?: readonly (readonly number[])[]
  ): Float32Array {
    if (poly.length < 6 || !Number.isFinite(step) || step <= 0) {
      return EMPTY_F32;
    }
    const exclRings = exclude ?? [];
    let exclTotal = 0;
    for (let i = 0; i < exclRings.length; i++) exclTotal += exclRings[i].length;
    const outCapFloats = estimateMaxDotFloats(poly, step);

    const polyAlloc = ensureTypedScratch(exports, polySlot, poly.length);
    const hasExcl = exclRings.length > 0 && exclTotal > 0;
    const exclDataPtr = hasExcl ? ensureTypedScratch(exports, exclDataSlot, exclTotal).ptr : 0;
    const exclOffsetsPtr = hasExcl
      ? ensureTypedScratch(exports, exclOffsetsSlot, exclRings.length).ptr
      : 0;
    const exclLensPtr = hasExcl
      ? ensureTypedScratch(exports, exclLensSlot, exclRings.length).ptr
      : 0;
    const outAlloc = ensureTypedScratch(exports, dotsOutSlot, outCapFloats);

    // Refresh all input views after the last ensureTypedScratch so any memory.grow() is handled.
    sliceCachedView(exports, polySlot, poly.length).set(poly);
    if (hasExcl) {
      const exclData = sliceCachedView(exports, exclDataSlot, exclTotal);
      const exclOffsets = sliceCachedView(exports, exclOffsetsSlot, exclRings.length);
      const exclLens = sliceCachedView(exports, exclLensSlot, exclRings.length);
      let offset = 0;
      for (let i = 0; i < exclRings.length; i++) {
        const ring = exclRings[i];
        exclData.set(ring, offset);
        exclOffsets[i] = offset;
        exclLens[i] = ring.length;
        offset += ring.length;
      }
    }
    const written = exports.generate_poly_dots(
      polyAlloc.ptr,
      poly.length,
      exclDataPtr,
      hasExcl ? exclTotal : 0,
      exclOffsetsPtr,
      exclLensPtr,
      hasExcl ? exclRings.length : 0,
      step,
      radius,
      outAlloc.ptr,
      outCapFloats
    );
    return sliceCachedView(exports, dotsOutSlot, written);
  }

  return {
    abiVersion,

    separateCircleAgentsXZ(ax, az, scales, count, baseRadius) {
      if (count < 2) return;
      const axAlloc = ensureTypedScratch(exports, sepAxSlot, count);
      const azAlloc = ensureTypedScratch(exports, sepAzSlot, count);
      const scalesAlloc = ensureTypedScratch(exports, sepScalesSlot, count);
      sliceCachedView(exports, sepAxSlot, count).set(
        ax.length === count ? ax : ax.subarray(0, count)
      );
      sliceCachedView(exports, sepAzSlot, count).set(
        az.length === count ? az : az.subarray(0, count)
      );
      sliceCachedView(exports, sepScalesSlot, count).set(
        scales.length === count ? scales : scales.subarray(0, count)
      );
      exports.separate_circle_agents_xz(
        axAlloc.ptr,
        azAlloc.ptr,
        scalesAlloc.ptr,
        count,
        baseRadius
      );
      ax.set(sliceCachedView(exports, sepAxSlot, count));
      az.set(sliceCachedView(exports, sepAzSlot, count));
    },

    stepPhysicsBatch(input, bodyCount) {
      const view = runPhysicsBatch(input, bodyCount);
      return view ? view.slice() : null;
    },

    stepPhysicsBatchView: runPhysicsBatch,

    fillFbm2Grid(width, height, originX, originY, stepX, stepY) {
      const view = runFillFbm2Grid(width, height, originX, originY, stepX, stepY);
      return view.length === 0 ? EMPTY_F32 : view.slice();
    },

    fillFbm2GridView: runFillFbm2Grid,

    mulberry32Fill(seed, count) {
      const view = runMulberry32Fill(seed, count);
      return view.length === 0 ? EMPTY_F32 : view.slice();
    },

    mulberry32FillView: runMulberry32Fill,

    generatePolyDots(poly, step, radius, exclude) {
      const view = runGeneratePolyDots(poly, step, radius, exclude);
      return view.length === 0 ? EMPTY_F32 : view.slice();
    },

    generatePolyDotsView: runGeneratePolyDots,

    createAgentArena(capacity) {
      const cap = Math.max(1, capacity | 0);
      const strideBytes = cap * 4;
      const totalBytes = strideBytes * 3;
      const basePtr = allocBytes(exports, totalBytes);
      let arenaDisposed = false;
      let cachedBuf: ArrayBufferLike = exports.memory.buffer;
      let ax = new Float32Array(cachedBuf, basePtr, cap);
      let az = new Float32Array(cachedBuf, basePtr + strideBytes, cap);
      let scales = new Float32Array(cachedBuf, basePtr + strideBytes * 2, cap);

      const arena: WasmAgentArena = {
        capacity: cap,
        isWasmBacked: true,
        ax,
        az,
        scales,
        sync() {
          if (arenaDisposed || adapterDisposed) return;
          const curBuf = exports.memory.buffer;
          if (curBuf !== cachedBuf) {
            cachedBuf = curBuf;
            ax = new Float32Array(curBuf, basePtr, cap);
            az = new Float32Array(curBuf, basePtr + strideBytes, cap);
            scales = new Float32Array(curBuf, basePtr + strideBytes * 2, cap);
            arena.ax = ax;
            arena.az = az;
            arena.scales = scales;
          }
        },
        separate(count, baseRadius) {
          if (arenaDisposed || adapterDisposed || count < 2) return;
          const clamped = Math.min(count, cap);
          exports.separate_circle_agents_xz(
            basePtr,
            basePtr + strideBytes,
            basePtr + strideBytes * 2,
            clamped,
            baseRadius
          );
          arena.sync();
        },
        dispose() {
          if (arenaDisposed || adapterDisposed) return;
          arenaDisposed = true;
          activeDisposers.delete(arena.dispose);
          freeBytes(exports, basePtr, totalBytes);
        },
      };
      activeDisposers.add(arena.dispose);
      return arena;
    },

    createPhysicsSession(maxBodies, maxObstacles) {
      let bodyCap = Math.max(1, maxBodies | 0);
      let obstacleCap = Math.max(0, maxObstacles | 0);
      let sessionDisposed = false;
      const inSlot = createTypedSlot(Float64Array);
      const outSlot = createTypedSlot(Float64Array);

      const initialInLen =
        PHYSICS_HEADER_DOUBLES +
        bodyCap * PHYSICS_BODY_DOUBLES +
        obstacleCap * PHYSICS_OBSTACLE_DOUBLES;
      const initialOutLen = 1 + bodyCap * PHYSICS_OUTPUT_BODY_DOUBLES;
      let inAlloc = ensureTypedScratch(exports, inSlot, initialInLen);
      let outAlloc = ensureTypedScratch(exports, outSlot, initialOutLen);

      const session: WasmPhysicsSession = {
        isWasmBacked: true,
        input: sliceCachedView(exports, inSlot, initialInLen),
        output: sliceCachedView(exports, outSlot, initialOutLen),
        ensureCapacity(bodyCount, obstacleCount) {
          if (sessionDisposed || adapterDisposed) return;
          const needBodies = Math.max(bodyCap, bodyCount | 0);
          const needObs = Math.max(obstacleCap, obstacleCount | 0);
          if (needBodies === bodyCap && needObs === obstacleCap) {
            session.sync();
            return;
          }
          bodyCap = needBodies;
          obstacleCap = needObs;
          const reqIn =
            PHYSICS_HEADER_DOUBLES +
            bodyCap * PHYSICS_BODY_DOUBLES +
            obstacleCap * PHYSICS_OBSTACLE_DOUBLES;
          const reqOut = 1 + bodyCap * PHYSICS_OUTPUT_BODY_DOUBLES;
          inAlloc = ensureTypedScratch(exports, inSlot, reqIn);
          outAlloc = ensureTypedScratch(exports, outSlot, reqOut);
          session.input = sliceCachedView(exports, inSlot, reqIn);
          session.output = sliceCachedView(exports, outSlot, reqOut);
        },
        sync() {
          if (sessionDisposed || adapterDisposed) return;
          const reqIn =
            PHYSICS_HEADER_DOUBLES +
            bodyCap * PHYSICS_BODY_DOUBLES +
            obstacleCap * PHYSICS_OBSTACLE_DOUBLES;
          const reqOut = 1 + bodyCap * PHYSICS_OUTPUT_BODY_DOUBLES;
          session.input = sliceCachedView(exports, inSlot, reqIn);
          session.output = sliceCachedView(exports, outSlot, reqOut);
        },
        step(bodyCount, obstacleCount) {
          if (sessionDisposed || adapterDisposed || bodyCount <= 0) return 0;
          const inLen =
            PHYSICS_HEADER_DOUBLES +
            bodyCount * PHYSICS_BODY_DOUBLES +
            obstacleCount * PHYSICS_OBSTACLE_DOUBLES;
          const outCap = 1 + bodyCount * PHYSICS_OUTPUT_BODY_DOUBLES;
          const written = exports.step_physics_batch(inAlloc.ptr, inLen, outAlloc.ptr, outCap);
          session.sync();
          return written;
        },
        dispose() {
          if (sessionDisposed || adapterDisposed) return;
          sessionDisposed = true;
          activeDisposers.delete(session.dispose);
          releaseTypedScratch(exports, outSlot);
          releaseTypedScratch(exports, inSlot);
          session.input = EMPTY_F64;
          session.output = EMPTY_F64;
        },
      };
      activeDisposers.add(session.dispose);
      return session;
    },

    dispose() {
      if (adapterDisposed) return;
      for (const fn of Array.from(activeDisposers)) {
        fn();
      }
      adapterDisposed = true;
      releaseTypedScratch(exports, sepScalesSlot);
      releaseTypedScratch(exports, sepAzSlot);
      releaseTypedScratch(exports, sepAxSlot);
      releaseTypedScratch(exports, fbmOutSlot);
      releaseTypedScratch(exports, rngOutSlot);
      releaseTypedScratch(exports, physOutSlot);
      releaseTypedScratch(exports, physInSlot);
      releaseTypedScratch(exports, dotsOutSlot);
      releaseTypedScratch(exports, exclLensSlot);
      releaseTypedScratch(exports, exclOffsetsSlot);
      releaseTypedScratch(exports, exclDataSlot);
      releaseTypedScratch(exports, polySlot);
    },
  };
}

let activeAdapter: RustWasmAdapter | null = null;
let activeBackend: RustWasmBackend = 'js-fallback';
let loadPromise: Promise<RustWasmBackend> | null = null;
const readyListeners = new Set<(backend: RustWasmBackend) => void>();

function notifyReady(backend: RustWasmBackend): void {
  if (backend === 'js-fallback') return;
  for (const listener of Array.from(readyListeners)) {
    listener(backend);
  }
}

/**
 * Subscribe to Wasm backend activation. Fires synchronously if a Wasm module is
 * already loaded; returns an unsubscribe callback for clean disposal.
 */
export function onWasmReady(listener: (backend: RustWasmBackend) => void): () => void {
  if (activeAdapter && activeBackend !== 'js-fallback') {
    listener(activeBackend);
    return () => {};
  }
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

function isKernelExportsPresent(value: WebAssembly.Exports): boolean {
  return (
    value.memory instanceof WebAssembly.Memory &&
    typeof value.citylit_wasm_abi_version === 'function' &&
    typeof value.separate_circle_agents_xz === 'function' &&
    typeof value.step_physics_batch === 'function' &&
    typeof value.fill_fbm2_grid === 'function' &&
    typeof value.mulberry32_fill === 'function' &&
    typeof value.generate_poly_dots === 'function'
  );
}

function normalizeWasmInstance(
  instance: WebAssembly.Instance
): { exports: RustWasmExports; kind: 'blood-wasm' | 'rust-wasm' } | null {
  const raw = instance.exports;
  if (!isKernelExportsPresent(raw)) return null;

  if (typeof raw.blood_alloc === 'function' && typeof raw.blood_free === 'function') {
    const initCtors = raw['__wasm_call_ctors'];
    if (typeof initCtors === 'function') {
      (initCtors as () => void)();
    }
    const bloodAlloc = raw.blood_alloc as (byteLen: number, align: number) => number;
    const bloodFree = raw.blood_free as (ptr: number, byteLen: number) => void;
    const abiFn = raw.citylit_wasm_abi_version as () => number;
    const sepFn = raw.separate_circle_agents_xz as RustWasmExports['separate_circle_agents_xz'];
    const physFn = raw.step_physics_batch as RustWasmExports['step_physics_batch'];
    const fbmFn = raw.fill_fbm2_grid as RustWasmExports['fill_fbm2_grid'];
    const rngFn = raw.mulberry32_fill as RustWasmExports['mulberry32_fill'];
    const dotsFn = raw.generate_poly_dots as RustWasmExports['generate_poly_dots'];
    return {
      kind: 'blood-wasm',
      exports: {
        memory: raw.memory as WebAssembly.Memory,
        alloc: (byteLen: number) => bloodAlloc(byteLen, 8) >>> 0,
        dealloc: (ptr: number, byteLen: number) => bloodFree(ptr, byteLen),
        citylit_wasm_abi_version: () => abiFn() >>> 0,
        separate_circle_agents_xz: sepFn,
        step_physics_batch: (inPtr, inLen, outPtr, outCap) =>
          physFn(inPtr, inLen, outPtr, outCap) >>> 0,
        fill_fbm2_grid: (outPtr, w, h, ox, oy, sx, sy) => fbmFn(outPtr, w, h, ox, oy, sx, sy) >>> 0,
        mulberry32_fill: (seed, outPtr, count) => rngFn(seed, outPtr, count) >>> 0,
        generate_poly_dots: (p, pl, ed, edl, eo, el, ec, st, r, out, cap) =>
          dotsFn(p, pl, ed, edl, eo, el, ec, st, r, out, cap) >>> 0,
      },
    };
  }

  if (typeof raw.alloc === 'function' && typeof raw.dealloc === 'function') {
    return {
      kind: 'rust-wasm',
      exports: raw as RustWasmExports & WebAssembly.Exports,
    };
  }

  return null;
}

/** Instantiate raw `.wasm` bytes (Blood or Rust ABI v1) into the active adapter. */
export async function instantiateRustWasmBytes(bytes: BufferSource): Promise<RustWasmAdapter> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const normalized = normalizeWasmInstance(instance);
  if (!normalized) {
    throw new Error('citylit-wasm binary is missing required ABI exports');
  }
  activeAdapter?.dispose();
  const adapter = createRustWasmAdapter(normalized.exports);
  activeAdapter = adapter;
  activeBackend = normalized.kind;
  notifyReady(normalized.kind);
  return adapter;
}

async function fetchAndInstantiate(
  url: string,
  fetchService?: WasmFetchService
): Promise<{ adapter: RustWasmAdapter; kind: 'blood-wasm' | 'rust-wasm' } | null> {
  try {
    const response = fetchService ? await fetchService.fetchBytes(url) : await fetch(url);
    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) {
      return null;
    }
    let instance: WebAssembly.Instance;
    if (
      !fetchService &&
      typeof WebAssembly.instantiateStreaming === 'function' &&
      contentType.includes('wasm')
    ) {
      ({ instance } = await WebAssembly.instantiateStreaming(response, {}));
    } else {
      const buffer = await response.arrayBuffer();
      ({ instance } = await WebAssembly.instantiate(buffer, {}));
    }
    const normalized = normalizeWasmInstance(instance);
    if (!normalized) return null;
    return { adapter: createRustWasmAdapter(normalized.exports), kind: normalized.kind };
  } catch {
    return null;
  }
}

function setActiveAdapter(adapter: RustWasmAdapter, kind: 'blood-wasm' | 'rust-wasm'): void {
  activeAdapter?.dispose();
  activeAdapter = adapter;
  activeBackend = kind;
  notifyReady(kind);
}

/**
 * Load the compiled Blood WebAssembly module directly.
 */
export async function loadBloodWasm(
  url = DEFAULT_BLOOD_WASM_URL,
  fetchService?: WasmFetchService
): Promise<RustWasmBackend> {
  if (activeAdapter) return activeBackend;
  const result = await fetchAndInstantiate(url, fetchService);
  if (!result) return 'js-fallback';
  setActiveAdapter(result.adapter, result.kind);
  return result.kind;
}

/**
 * Attempt to load and cache the compact Blood WebAssembly module first,
 * falling back to the Rust WebAssembly module and then pure JS.
 */
export async function loadRustWasm(
  url?: string,
  fetchService?: WasmFetchService
): Promise<RustWasmBackend> {
  if (activeAdapter) return activeBackend;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    if (typeof WebAssembly === 'undefined' || (!fetchService && typeof fetch === 'undefined')) {
      return 'js-fallback';
    }
    const candidates = url ? [url] : [DEFAULT_BLOOD_WASM_URL, DEFAULT_RUST_WASM_URL];
    for (const candidate of candidates) {
      const result = await fetchAndInstantiate(candidate, fetchService);
      if (result) {
        setActiveAdapter(result.adapter, result.kind);
        return result.kind;
      }
    }
    return 'js-fallback';
  })();
  return loadPromise;
}

export function isRustWasmReady(): boolean {
  return activeAdapter !== null;
}

export function getRustWasmBackend(): RustWasmBackend {
  return activeBackend;
}

export function resetRustWasmForTests(): void {
  activeAdapter?.dispose();
  activeAdapter = null;
  activeBackend = 'js-fallback';
  loadPromise = null;
  readyListeners.clear();
}

export function createAgentArena(capacity: number): WasmAgentArena {
  if (activeAdapter) {
    return activeAdapter.createAgentArena(capacity);
  }
  return createJsAgentArena(capacity);
}

export function createPhysicsSession(maxBodies: number, maxObstacles = 0): WasmPhysicsSession {
  if (activeAdapter) {
    return activeAdapter.createPhysicsSession(maxBodies, maxObstacles);
  }
  return {
    isWasmBacked: false,
    input: EMPTY_F64,
    output: EMPTY_F64,
    ensureCapacity() {},
    sync() {},
    step() {
      return 0;
    },
    dispose() {},
  };
}

export function separateCircleAgentsXZFast(
  ax: Float32Array,
  az: Float32Array,
  scales: Float32Array,
  count: number,
  baseRadius: number
): void {
  if (activeAdapter) {
    activeAdapter.separateCircleAgentsXZ(ax, az, scales, count, baseRadius);
    return;
  }
  separateCircleAgentsXZ(ax, az, scales, count, baseRadius);
}

export function fillFbm2GridFast(
  width: number,
  height: number,
  originX: number,
  originY: number,
  stepX: number,
  stepY: number
): Float32Array {
  if (activeAdapter) {
    return activeAdapter.fillFbm2Grid(width, height, originX, originY, stepX, stepY);
  }
  return fillFbm2GridJs(width, height, originX, originY, stepX, stepY);
}

/**
 * Zero-copy view into the Wasm fBm2 output slab (valid until the next
 * `fillFbm2Grid*` call). Falls back to a freshly allocated JS array.
 */
export function fillFbm2GridViewFast(
  width: number,
  height: number,
  originX: number,
  originY: number,
  stepX: number,
  stepY: number
): Float32Array {
  if (activeAdapter) {
    return activeAdapter.fillFbm2GridView(width, height, originX, originY, stepX, stepY);
  }
  return fillFbm2GridJs(width, height, originX, originY, stepX, stepY);
}

export function mulberry32FillFast(seed: number, count: number): Float32Array {
  if (activeAdapter) {
    return activeAdapter.mulberry32Fill(seed, count);
  }
  return mulberry32FillJs(seed, count);
}

/**
 * Zero-copy view into the Wasm mulberry32 output slab (valid until the next
 * `mulberry32Fill*` call). Falls back to a freshly allocated JS array.
 */
export function mulberry32FillViewFast(seed: number, count: number): Float32Array {
  if (activeAdapter) {
    return activeAdapter.mulberry32FillView(seed, count);
  }
  return mulberry32FillJs(seed, count);
}

export function generatePolyDotsFast(
  poly: readonly number[],
  step: number,
  radius: number,
  exclude?: readonly (readonly number[])[]
): Float32Array {
  if (activeAdapter) {
    return activeAdapter.generatePolyDots(poly, step, radius, exclude);
  }
  return generatePolyDotsJs(poly, step, radius, exclude);
}
