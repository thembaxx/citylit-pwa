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

/** Build a CSR adjacency graph. Edges are undirected and may repeat. */
function buildAdjacency(vertexCount: number, indices: ArrayLike<number> | null): Adjacency {
  const triangles = triangleCount(indices, vertexCount);
  const offsets = new Int32Array(vertexCount + 1);

  if (indices) {
    for (let t = 0; t < triangles; t++) {
      const base = t * 3;
      const a = indices[base];
      const b = indices[base + 1];
      const c = indices[base + 2];
      if (a >= 0 && a < vertexCount) offsets[a + 1] += 2;
      if (b >= 0 && b < vertexCount) offsets[b + 1] += 2;
      if (c >= 0 && c < vertexCount) offsets[c + 1] += 2;
    }
  } else {
    for (let t = 0; t < triangles; t++) {
      const base = t * 3;
      if (base < vertexCount) offsets[base + 1] += 2;
      if (base + 1 < vertexCount) offsets[base + 2] += 2;
      if (base + 2 < vertexCount) offsets[base + 3] += 2;
    }
  }

  for (let i = 1; i <= vertexCount; i++) {
    offsets[i] += offsets[i - 1];
  }

  const targets = new Int32Array(offsets[vertexCount]);
  const cursor = new Int32Array(vertexCount);
  if (indices) {
    for (let t = 0; t < triangles; t++) {
      const base = t * 3;
      const a = indices[base];
      const b = indices[base + 1];
      const c = indices[base + 2];
      const validA = a >= 0 && a < vertexCount;
      const validB = b >= 0 && b < vertexCount;
      const validC = c >= 0 && c < vertexCount;
      if (validA && validB && a !== b) {
        let s = offsets[a] + cursor[a];
        if (s < offsets[a + 1]) {
          targets[s] = b;
          cursor[a]++;
        }
        s = offsets[b] + cursor[b];
        if (s < offsets[b + 1]) {
          targets[s] = a;
          cursor[b]++;
        }
      }
      if (validA && validC && a !== c) {
        let s = offsets[a] + cursor[a];
        if (s < offsets[a + 1]) {
          targets[s] = c;
          cursor[a]++;
        }
        s = offsets[c] + cursor[c];
        if (s < offsets[c + 1]) {
          targets[s] = a;
          cursor[c]++;
        }
      }
      if (validB && validC && b !== c) {
        let s = offsets[b] + cursor[b];
        if (s < offsets[b + 1]) {
          targets[s] = c;
          cursor[b]++;
        }
        s = offsets[c] + cursor[c];
        if (s < offsets[c + 1]) {
          targets[s] = b;
          cursor[c]++;
        }
      }
    }
  } else {
    for (let t = 0; t < triangles; t++) {
      const a = t * 3;
      const b = a + 1;
      const c = a + 2;
      if (c >= vertexCount) break;
      let s = offsets[a] + cursor[a];
      targets[s] = b;
      targets[s + 1] = c;
      cursor[a] += 2;
      s = offsets[b] + cursor[b];
      targets[s] = a;
      targets[s + 1] = c;
      cursor[b] += 2;
      s = offsets[c] + cursor[c];
      targets[s] = a;
      targets[s + 1] = b;
      cursor[c] += 2;
    }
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
  const cavityStrength = options.cavityStrength ?? DEFAULTS.cavityStrength;
  const edgeLift = options.edgeLift ?? DEFAULTS.edgeLift;
  const skyMix = options.skyMix ?? DEFAULTS.skyMix;
  const smoothPasses = options.smoothPasses ?? DEFAULTS.smoothPasses;
  const floor = options.floor ?? DEFAULTS.floor;
  const ceiling = options.ceiling ?? DEFAULTS.ceiling;
  const { positions, normals } = input;
  const vertexCount = Math.floor(positions.length / 3);
  const result = new Float32Array(vertexCount);
  if (vertexCount === 0) return result;

  const { offsets, targets } = buildAdjacency(vertexCount, input.indices ?? null);
  const clampInline = smoothPasses <= 0;

  // Cavity term: how far the neighbours sit along the normal. Positive means
  // the surface folds away from us (a pocket), negative means it crests.
  for (let i = 0; i < vertexCount; i++) {
    const start = offsets[i];
    const end = offsets[i + 1];
    const i3 = i * 3;
    const ny = normals[i3 + 1];
    const sky = 1 - skyMix * (0.5 - 0.5 * ny);
    let value: number;
    if (start === end) {
      value = sky;
    } else {
      const px = positions[i3];
      const py = positions[i3 + 1];
      const pz = positions[i3 + 2];
      let dx = 0;
      let dy = 0;
      let dz = 0;
      for (let k = start; k < end; k++) {
        const j = targets[k] * 3;
        dx += positions[j] - px;
        dy += positions[j + 1] - py;
        dz += positions[j + 2] - pz;
      }
      const lenSq = dx * dx + dy * dy + dz * dz;
      if (lenSq < 1e-18) {
        value = sky;
      } else {
        const length = Math.sqrt(lenSq);
        const fold = (dx * normals[i3] + dy * ny + dz * normals[i3 + 2]) / length;
        const pocket = fold > 0 ? Math.sqrt(fold * Math.sqrt(fold)) : 0;
        const crest = fold < 0 ? Math.pow(-fold, 0.9) : 0;
        value = (1 - cavityStrength * pocket + edgeLift * crest) * sky;
      }
    }
    result[i] = clampInline ? clamp(value, floor, ceiling) : value;
  }

  if (smoothPasses <= 0) return result;

  // Ping-pong two buffers to avoid copying the field back on every pass, and
  // fuse the final [floor, ceiling] clamp into the last smoothing pass.
  let src = result;
  let dst = new Float32Array(vertexCount);
  for (let pass = 0; pass < smoothPasses; pass++) {
    const isLast = pass === smoothPasses - 1;
    for (let i = 0; i < vertexCount; i++) {
      const start = offsets[i];
      const end = offsets[i + 1];
      let value: number;
      if (start === end) {
        value = src[i];
      } else {
        let sum = src[i] * 2;
        for (let k = start; k < end; k++) sum += src[targets[k]];
        value = sum / (end - start + 2);
      }
      dst[i] = isLast ? clamp(value, floor, ceiling) : value;
    }
    const tmp = src;
    src = dst;
    dst = tmp;
  }

  return src;
}
