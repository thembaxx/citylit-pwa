/**
 * Host loader for the physics Wasm reactor (Phase 3 spike).
 *
 * The reactor is a WASI Preview 1 reactor: the host supplies a WASI adapter
 * (Node's `node:wasi` in the benchmark, a browser shim adapter in a page),
 * instantiation binds the adapter imports plus a `scriptc.panic` handler,
 * `_initialize` runs once via the adapter, then the profile init export.
 *
 * The single export crosses as bytes: the host allocates the input with the
 * module's `scriptc_alloc`, passes pointer+length plus two 4-byte output
 * slots after the params, and must copy the result out before the next call
 * (the next export call resets the result arena). Input and slot allocations
 * are freed after each call; result buffers belong to the module and are
 * never freed by the host. Memory views are recreated after every call
 * because memory growth detaches the previous buffer.
 */

const HEADER_DOUBLES = 8;
const BODY_DOUBLES = 20;
const OBSTACLE_DOUBLES = 6;
const OUTPUT_BODY_DOUBLES = 10;

function bodyFlags(body) {
  return (
    (body.kinematic ? 1 : 0) |
    (body.collideStatic ? 2 : 0) |
    (body.clampToPlinth ? 4 : 0) |
    (body.grounded ? 8 : 0)
  );
}

/**
 * Serialize one solver step. `bodies` are plain objects with the numeric
 * `RigidBodyState` fields the solver reads; `supportY` is one precomputed
 * ground height per body (`NaN` for no support). Returns the f64 bytes.
 */
export function serializeStepInput({ dt, bounds, bodies, obstacles, supportY }) {
  const out = new Float64Array(
    HEADER_DOUBLES + bodies.length * BODY_DOUBLES + obstacles.length * OBSTACLE_DOUBLES
  );
  out[0] = dt;
  out[1] = bounds.minX;
  out[2] = bounds.maxX;
  out[3] = bounds.minZ;
  out[4] = bounds.maxZ;
  out[5] = bounds.floorY;
  out[6] = bodies.length;
  out[7] = obstacles.length;
  bodies.forEach((body, i) => {
    const at = HEADER_DOUBLES + i * BODY_DOUBLES;
    out[at + 0] = body.x;
    out[at + 1] = body.y;
    out[at + 2] = body.z;
    out[at + 3] = body.prevX;
    out[at + 4] = body.prevY;
    out[at + 5] = body.prevZ;
    out[at + 6] = body.vx;
    out[at + 7] = body.vy;
    out[at + 8] = body.vz;
    out[at + 9] = body.halfX;
    out[at + 10] = body.halfY;
    out[at + 11] = body.halfZ;
    out[at + 12] = body.footOffsetY;
    out[at + 13] = body.inverseMass;
    out[at + 14] = body.restitution;
    out[at + 15] = body.maxHoverGap;
    out[at + 16] = body.maxStepUp;
    out[at + 17] = body.maxSnapDown;
    out[at + 18] = supportY[i];
    out[at + 19] = bodyFlags(body);
  });
  const obstacleAt = HEADER_DOUBLES + bodies.length * BODY_DOUBLES;
  obstacles.forEach((obstacle, j) => {
    const at = obstacleAt + j * OBSTACLE_DOUBLES;
    out[at + 0] = obstacle.minX;
    out[at + 1] = obstacle.minY;
    out[at + 2] = obstacle.minZ;
    out[at + 3] = obstacle.maxX;
    out[at + 4] = obstacle.maxY;
    out[at + 5] = obstacle.maxZ;
  });
  return new Uint8Array(out.buffer);
}

/** Parse reactor output bytes into `{ corrections, bodies }`. */
export function parseStepOutput(bytes, bodyCount) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const read = (index) => view.getFloat64(index * 8, true);
  const bodies = [];
  for (let i = 0; i < bodyCount; i++) {
    const at = 1 + i * OUTPUT_BODY_DOUBLES;
    bodies.push({
      x: read(at + 0),
      y: read(at + 1),
      z: read(at + 2),
      prevX: read(at + 3),
      prevY: read(at + 4),
      prevZ: read(at + 5),
      vx: read(at + 6),
      vy: read(at + 7),
      vz: read(at + 8),
      grounded: read(at + 9) !== 0,
    });
  }
  return { corrections: read(0), bodies };
}

function findExport(exportsObject, suffixes) {
  for (const name of Object.keys(exportsObject)) {
    if (suffixes.some((suffix) => name === suffix || name.endsWith(`_${suffix}`))) {
      return { name, value: exportsObject[name] };
    }
  }
  return null;
}

/**
 * Instantiate the reactor. `adapter` supplies the WASI Preview 1 imports and
 * initialization for the current host (Node `node:wasi` or a browser shim):
 * either `{ getImportObject(), initialize(instance) }` or an object exposing
 * `wasiImport` (the `@bjorn3/browser_wasi_shim` shape). Returns a `step`
 * function taking serialized input bytes and returning result bytes, plus the
 * raw instance exports for diagnostics.
 */
export async function loadPhysicsReactor(wasmSource, adapter) {
  let instance = null;
  const wasiImports =
    typeof adapter.getImportObject === 'function'
      ? adapter.getImportObject()
      : { wasi_snapshot_preview1: adapter.wasiImport };
  if (!wasiImports || Object.keys(wasiImports).length === 0) {
    throw new Error('physics reactor: host adapter provided no WASI imports');
  }
  const module =
    wasmSource instanceof WebAssembly.Module ? wasmSource : await WebAssembly.compile(wasmSource);
  instance = await WebAssembly.instantiate(module, {
    ...wasiImports,
    scriptc: {
      panic(pointer, length) {
        const memory = instance.exports.memory;
        const bytes = new Uint8Array(memory.buffer, pointer, length);
        throw new Error(`physics reactor panic: ${new TextDecoder().decode(bytes)}`);
      },
    },
  });
  const api = instance.exports;
  if (typeof adapter.initialize === 'function') {
    adapter.initialize(instance);
  } else if (typeof api['_initialize'] === 'function') {
    api['_initialize']();
  }
  const init = findExport(api, ['physics_init', 'init']);
  if (init && typeof init.value === 'function') init.value();

  const allocInfo = findExport(api, ['scriptc_alloc', 'alloc']);
  const freeInfo = findExport(api, ['scriptc_free', 'free']);
  const stepInfo = findExport(api, ['physics_step_world', 'step_world', 'stepWorld']);
  if (!allocInfo || !freeInfo || !stepInfo) {
    throw new Error(
      `physics reactor: missing alloc/free/step exports (got ${Object.keys(api).join(', ')})`
    );
  }
  const alloc = allocInfo.value;
  const free = freeInfo.value;
  const stepWorld = stepInfo.value;

  function step(inputBytes) {
    const inputPtr = alloc(inputBytes.byteLength);
    if (!inputPtr) throw new Error('physics reactor: scriptc_alloc failed for input');
    const slotPtr = alloc(8);
    if (!slotPtr) throw new Error('physics reactor: scriptc_alloc failed for result slots');
    try {
      new Uint8Array(api.memory.buffer).set(inputBytes, inputPtr);
      stepWorld(inputPtr, inputBytes.byteLength, slotPtr, slotPtr + 4);
      const slots = new DataView(api.memory.buffer, slotPtr, 8);
      const resultPtr = slots.getUint32(0, true);
      const resultLength = slots.getUint32(4, true);
      // Copy out before any further call: the next export resets the arena.
      return new Uint8Array(api.memory.buffer, resultPtr, resultLength).slice();
    } finally {
      free(slotPtr);
      free(inputPtr);
    }
  }

  return { step, exports: api, exportNames: Object.keys(api) };
}
