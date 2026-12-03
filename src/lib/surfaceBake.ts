/**
 * Baked surface occlusion.
 *
 * Screen-space AO only knows about what is on screen, so it cannot darken a
 * socket, a window reveal or the underside of a ledge that faces the camera.
 * This pass reads each mesh once and bakes the cues that make geometry read
 * as solid instead of painted:
 *
 *   cavity - concave corners and pockets darken (contact occlusion)
 *   sky    - downward-facing surfaces receive less sky light than upward ones
 *
 * The result is a per-vertex multiplier around 1.0. It is pure, deterministic
 * and cheap (one neighbour walk plus one smoothing pass), so it can run while
 * a landmark is being assembled.
 *
 * Adjacency is stored in compressed sparse row form rather than as one array
 * per vertex: a landmark can push a few hundred thousand vertices through this
 * and per-vertex arrays dominated the cost.
 */

export interface SurfaceBakeInput {
  positions: ArrayLike<number>;
  normals: ArrayLike<number>;
  indices?: ArrayLike<number> | null;
}

export interface SurfaceBakeOptions {
  /** How strongly concave pockets darken, 0..1. */
  cavityStrength?: number;
  /** How strongly convex edges lift, 0..1. */
  edgeLift?: number;
  /** Weight of the up/down sky term, 0..1. */
  skyMix?: number;
  /** Smoothing passes over the baked field. */
  smoothPasses?: number;
  /** Lower clamp so nothing crushes to black. */
  floor?: number;
  /** Upper clamp so edges do not blow out. */
  ceiling?: number;
}

const DEFAULTS = {
  cavityStrength: 0.5,
  edgeLift: 0.12,
  skyMix: 0.42,
  smoothPasses: 1,
  floor: 0.42,
  ceiling: 1.14,
} as const;

interface Adjacency {
  offsets: Int32Array;
  targets: Int32Array;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function triangleCount(indices: ArrayLike<number> | null, vertexCount: number): number {
  return indices ? Math.floor(indices.length / 3) : Math.floor(vertexCount / 3);
}

function vertexAt(indices: ArrayLike<number> | null, triangle: number, corner: number): number {
  return indices ? indices[triangle * 3 + corner] : triangle * 3 + corner;
}

/** Build a CSR adjacency graph. Edges are undirected and may repeat. */
function buildAdjacency(vertexCount: number, indices: ArrayLike<number> | null): Adjacency {
  const triangles = triangleCount(indices, vertexCount);
  const degree = new Int32Array(vertexCount + 1);
  for (let t = 0; t < triangles; t++) {
    const a = vertexAt(indices, t, 0);
    const b = vertexAt(indices, t, 1);
    const c = vertexAt(indices, t, 2);
    if (a >= 0 && a < vertexCount) degree[a] += 2;
    if (b >= 0 && b < vertexCount) degree[b] += 2;
    if (c >= 0 && c < vertexCount) degree[c] += 2;
  }
  const offsets = new Int32Array(vertexCount + 1);
  let running = 0;
  for (let i = 0; i < vertexCount; i++) {
    offsets[i] = running;
    running += degree[i];
  }
  offsets[vertexCount] = running;

  const targets = new Int32Array(running);
  const cursor = new Int32Array(vertexCount);
  const link = (from: number, to: number) => {
    if (from < 0 || from >= vertexCount || to < 0 || to >= vertexCount || from === to) return;
    const slot = offsets[from] + cursor[from];
    if (slot >= offsets[from + 1]) return;
    targets[slot] = to;
    cursor[from]++;
  };
  for (let t = 0; t < triangles; t++) {
    const a = vertexAt(indices, t, 0);
    const b = vertexAt(indices, t, 1);
    const c = vertexAt(indices, t, 2);
    link(a, b);
    link(a, c);
    link(b, a);
    link(b, c);
    link(c, a);
    link(c, b);
  }
  return { offsets, targets };
}

/**
 * Bake a per-vertex occlusion multiplier in [floor, ceiling].
 *
 * 1.0 means the vertex is shaded exactly as authored; below 1.0 means it sits
 * in a pocket that the surrounding surface would hide from the sky.
 */
export function bakeSurface(
  input: SurfaceBakeInput,
  options: SurfaceBakeOptions = {}
): Float32Array {
  const settings = { ...DEFAULTS, ...options };
  const { positions, normals } = input;
  const vertexCount = Math.floor(positions.length / 3);
  const result = new Float32Array(vertexCount);
  if (vertexCount === 0) return result;

  const { offsets, targets } = buildAdjacency(vertexCount, input.indices ?? null);

  // Cavity term: how far the neighbours sit along the normal. Positive means
  // the surface folds away from us (a pocket), negative means it crests.
  const concavity = new Float32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) {
    const start = offsets[i];
    const end = offsets[i + 1];
    if (start === end) continue;
    let dx = 0;
    let dy = 0;
    let dz = 0;
    for (let k = start; k < end; k++) {
      const j = targets[k] * 3;
      dx += positions[j] - positions[i * 3];
      dy += positions[j + 1] - positions[i * 3 + 1];
      dz += positions[j + 2] - positions[i * 3 + 2];
    }
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-9) continue;
    const nx = normals[i * 3];
    const ny = normals[i * 3 + 1];
    const nz = normals[i * 3 + 2];
    concavity[i] = (dx * nx + dy * ny + dz * nz) / length;
  }

  for (let i = 0; i < vertexCount; i++) {
    const fold = concavity[i];
    const pocket = fold > 0 ? Math.pow(fold, 0.75) : 0;
    const crest = fold < 0 ? Math.pow(-fold, 0.9) : 0;
    const sky = 1 - settings.skyMix * (0.5 - 0.5 * normals[i * 3 + 1]);
    result[i] = (1 - settings.cavityStrength * pocket + settings.edgeLift * crest) * sky;
  }

  for (let pass = 0; pass < settings.smoothPasses; pass++) {
    const next = new Float32Array(result);
    for (let i = 0; i < vertexCount; i++) {
      const start = offsets[i];
      const end = offsets[i + 1];
      if (start === end) continue;
      let sum = result[i] * 2;
      for (let k = start; k < end; k++) sum += result[targets[k]];
      next[i] = sum / (end - start + 2);
    }
    result.set(next);
  }

  for (let i = 0; i < vertexCount; i++) {
    result[i] = clamp(result[i], settings.floor, settings.ceiling);
  }
  return result;
}
