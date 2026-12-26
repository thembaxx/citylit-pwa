import { separateCircleAgentsXZ } from './dioramaPhysics.ts';

export const RUST_WASM_ABI_VERSION = 1;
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

export type RustWasmBackend = 'rust-wasm' | 'js-fallback';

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
  fillFbm2Grid: (
    width: number,
    height: number,
    originX: number,
    originY: number,
    stepX: number,
    stepY: number
  ) => Float32Array;
  mulberry32Fill: (seed: number, count: number) => Float32Array;
  generatePolyDots: (
    poly: readonly number[],
    step: number,
    radius: number,
    exclude?: readonly (readonly number[])[]
  ) => Float32Array;
  dispose: () => void;
}

const OUTPUT_BODY_DOUBLES = 10;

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

interface ScratchSlot {
  ptr: number;
  capBytes: number;
}

function ensureScratch(exports: RustWasmExports, slot: ScratchSlot, byteLen: number): number {
  if (byteLen <= slot.capBytes && slot.ptr !== 0) {
    return slot.ptr;
  }
  const nextCap = Math.max(byteLen, slot.capBytes * 2, 256);
  const nextPtr = allocBytes(exports, nextCap);
  if (slot.ptr !== 0) {
    freeBytes(exports, slot.ptr, slot.capBytes);
  }
  slot.ptr = nextPtr;
  slot.capBytes = nextCap;
  return nextPtr;
}

function releaseScratch(exports: RustWasmExports, slot: ScratchSlot): void {
  if (slot.ptr !== 0 && slot.capBytes > 0) {
    freeBytes(exports, slot.ptr, slot.capBytes);
    slot.ptr = 0;
    slot.capBytes = 0;
  }
}

/**
 * Wrap raw `citylit-wasm` exports in a safe marshaling adapter that always
 * recreates TypedArray views after allocation/calls (in case linear memory grew)
 * and reuses per-kernel scratch slabs to eliminate per-tick allocator churn.
 */
export function createRustWasmAdapter(exports: RustWasmExports): RustWasmAdapter {
  const abiVersion = exports.citylit_wasm_abi_version();
  if (abiVersion !== RUST_WASM_ABI_VERSION) {
    throw new Error(
      `citylit-wasm ABI mismatch: expected v${RUST_WASM_ABI_VERSION}, got v${abiVersion}`
    );
  }

  const sepAxSlot: ScratchSlot = { ptr: 0, capBytes: 0 };
  const sepAzSlot: ScratchSlot = { ptr: 0, capBytes: 0 };
  const sepScalesSlot: ScratchSlot = { ptr: 0, capBytes: 0 };
  const fbmOutSlot: ScratchSlot = { ptr: 0, capBytes: 0 };
  const rngOutSlot: ScratchSlot = { ptr: 0, capBytes: 0 };

  return {
    abiVersion,

    separateCircleAgentsXZ(ax, az, scales, count, baseRadius) {
      if (count < 2) return;
      const bytes = count * 4;
      const axPtr = ensureScratch(exports, sepAxSlot, bytes);
      const azPtr = ensureScratch(exports, sepAzSlot, bytes);
      const scalesPtr = ensureScratch(exports, sepScalesSlot, bytes);
      new Float32Array(exports.memory.buffer, axPtr, count).set(ax.subarray(0, count));
      new Float32Array(exports.memory.buffer, azPtr, count).set(az.subarray(0, count));
      new Float32Array(exports.memory.buffer, scalesPtr, count).set(scales.subarray(0, count));
      exports.separate_circle_agents_xz(axPtr, azPtr, scalesPtr, count, baseRadius);
      ax.set(new Float32Array(exports.memory.buffer, axPtr, count));
      az.set(new Float32Array(exports.memory.buffer, azPtr, count));
    },

    stepPhysicsBatch(input, bodyCount) {
      const outCap = 1 + bodyCount * OUTPUT_BODY_DOUBLES;
      const inBytes = input.length * 8;
      const outBytes = outCap * 8;
      const inPtr = allocBytes(exports, inBytes);
      const outPtr = allocBytes(exports, outBytes);
      try {
        new Float64Array(exports.memory.buffer, inPtr, input.length).set(input);
        const written = exports.step_physics_batch(inPtr, input.length, outPtr, outCap);
        if (written === 0) return null;
        return new Float64Array(exports.memory.buffer, outPtr, written).slice();
      } finally {
        freeBytes(exports, outPtr, outBytes);
        freeBytes(exports, inPtr, inBytes);
      }
    },

    fillFbm2Grid(width, height, originX, originY, stepX, stepY) {
      const total = Math.max(0, width * height);
      if (total === 0) return new Float32Array(0);
      const outBytes = total * 4;
      const outPtr = ensureScratch(exports, fbmOutSlot, outBytes);
      const written = exports.fill_fbm2_grid(outPtr, width, height, originX, originY, stepX, stepY);
      return new Float32Array(exports.memory.buffer, outPtr, written).slice();
    },

    mulberry32Fill(seed, count) {
      if (count <= 0) return new Float32Array(0);
      const outBytes = count * 4;
      const outPtr = ensureScratch(exports, rngOutSlot, outBytes);
      const written = exports.mulberry32_fill(seed >>> 0, outPtr, count);
      return new Float32Array(exports.memory.buffer, outPtr, written).slice();
    },

    dispose() {
      releaseScratch(exports, sepScalesSlot);
      releaseScratch(exports, sepAzSlot);
      releaseScratch(exports, sepAxSlot);
      releaseScratch(exports, fbmOutSlot);
      releaseScratch(exports, rngOutSlot);
    },

    generatePolyDots(poly, step, radius, exclude) {
      if (poly.length < 6 || !Number.isFinite(step) || step <= 0) {
        return new Float32Array(0);
      }
      const exclRings = exclude ?? [];
      let exclTotal = 0;
      for (let i = 0; i < exclRings.length; i++) exclTotal += exclRings[i].length;

      const polyBytes = poly.length * 8;
      const exclDataBytes = exclTotal * 8;
      const exclMetaBytes = exclRings.length * 4;
      const outCapFloats = estimateMaxDotFloats(poly, step);
      const outBytes = outCapFloats * 4;

      const polyPtr = allocBytes(exports, polyBytes);
      const exclDataPtr = exclDataBytes > 0 ? allocBytes(exports, exclDataBytes) : 0;
      const exclOffsetsPtr = exclMetaBytes > 0 ? allocBytes(exports, exclMetaBytes) : 0;
      const exclLensPtr = exclMetaBytes > 0 ? allocBytes(exports, exclMetaBytes) : 0;
      const outPtr = allocBytes(exports, outBytes);

      try {
        new Float64Array(exports.memory.buffer, polyPtr, poly.length).set(poly);
        if (
          exclRings.length > 0 &&
          exclDataPtr !== 0 &&
          exclOffsetsPtr !== 0 &&
          exclLensPtr !== 0
        ) {
          const exclData = new Float64Array(exports.memory.buffer, exclDataPtr, exclTotal);
          const exclOffsets = new Uint32Array(
            exports.memory.buffer,
            exclOffsetsPtr,
            exclRings.length
          );
          const exclLens = new Uint32Array(exports.memory.buffer, exclLensPtr, exclRings.length);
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
          polyPtr,
          poly.length,
          exclDataPtr,
          exclTotal,
          exclOffsetsPtr,
          exclLensPtr,
          exclRings.length,
          step,
          radius,
          outPtr,
          outCapFloats
        );
        return new Float32Array(exports.memory.buffer, outPtr, written).slice();
      } finally {
        freeBytes(exports, outPtr, outBytes);
        freeBytes(exports, exclLensPtr, exclMetaBytes);
        freeBytes(exports, exclOffsetsPtr, exclMetaBytes);
        freeBytes(exports, exclDataPtr, exclDataBytes);
        freeBytes(exports, polyPtr, polyBytes);
      }
    },
  };
}

let activeAdapter: RustWasmAdapter | null = null;
let loadPromise: Promise<RustWasmBackend> | null = null;

function isRustWasmExports(
  value: WebAssembly.Exports
): value is RustWasmExports & WebAssembly.Exports {
  return (
    value.memory instanceof WebAssembly.Memory &&
    typeof value.alloc === 'function' &&
    typeof value.dealloc === 'function' &&
    typeof value.citylit_wasm_abi_version === 'function' &&
    typeof value.separate_circle_agents_xz === 'function' &&
    typeof value.step_physics_batch === 'function' &&
    typeof value.fill_fbm2_grid === 'function' &&
    typeof value.mulberry32_fill === 'function' &&
    typeof value.generate_poly_dots === 'function'
  );
}

/** Instantiate raw `.wasm` bytes into the active adapter (used by tests and Node scripts). */
export async function instantiateRustWasmBytes(bytes: BufferSource): Promise<RustWasmAdapter> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  if (!isRustWasmExports(instance.exports)) {
    throw new Error('citylit-wasm binary is missing required ABI exports');
  }
  const adapter = createRustWasmAdapter(instance.exports);
  activeAdapter = adapter;
  return adapter;
}

/**
 * Attempt to load and cache the optional compiled Rust WebAssembly module.
 * Falls back silently to JS when the `.wasm` artifact is absent or unsupported.
 */
export async function loadRustWasm(url = DEFAULT_RUST_WASM_URL): Promise<RustWasmBackend> {
  if (activeAdapter) return 'rust-wasm';
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      if (typeof WebAssembly === 'undefined' || typeof fetch === 'undefined') {
        return 'js-fallback';
      }
      const response = await fetch(url);
      if (!response.ok) return 'js-fallback';
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('text/html')) {
        // SPA fallback returned index.html because the optional .wasm isn't deployed.
        return 'js-fallback';
      }
      let instance: WebAssembly.Instance;
      if (typeof WebAssembly.instantiateStreaming === 'function' && contentType.includes('wasm')) {
        ({ instance } = await WebAssembly.instantiateStreaming(response, {}));
      } else {
        const buffer = await response.arrayBuffer();
        ({ instance } = await WebAssembly.instantiate(buffer, {}));
      }
      if (!isRustWasmExports(instance.exports)) return 'js-fallback';
      activeAdapter = createRustWasmAdapter(instance.exports);
      return 'rust-wasm';
    } catch {
      return 'js-fallback';
    }
  })();
  return loadPromise;
}

export function isRustWasmReady(): boolean {
  return activeAdapter !== null;
}

export function getRustWasmBackend(): RustWasmBackend {
  return activeAdapter ? 'rust-wasm' : 'js-fallback';
}

export function resetRustWasmForTests(): void {
  activeAdapter = null;
  loadPromise = null;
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

export function mulberry32FillFast(seed: number, count: number): Float32Array {
  if (activeAdapter) {
    return activeAdapter.mulberry32Fill(seed, count);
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
