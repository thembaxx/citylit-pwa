/**
 * Pure tapered-tube tessellation for organic limbs, horns, tails and trunks.
 *
 * Curve sampling and frame propagation live here (no THREE import) so the
 * winding order, radius taper and frame stability are unit-testable. The
 * builders wrap the returned flat arrays in a BufferGeometry.
 */

export interface TubePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface TaperedTubeOptions {
  /** Rings along the curve (>= 2). */
  readonly tubularSegments?: number;
  /** Vertices per ring (>= 3). */
  readonly radialSegments?: number;
  /** Radius at the first control point. */
  readonly radiusStart: number;
  /** Radius at the last control point. */
  readonly radiusEnd: number;
  /** Radius multiplier applied to the middle rings; < 1 pinches the waist. */
  readonly waist?: number;
  /** Override the radial falloff curve (0 = start, 1 = end). */
  readonly radiusCurve?: (t: number) => number;
}

export interface TaperedTubeData {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  readonly vertices: number;
  readonly triangles: number;
}

const EPS = 1e-6;

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/** Sample a centripetal-ish Catmull-Rom spline through every control point. */
export function sampleCurve(points: readonly TubePoint[], segments: number): TubePoint[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [{ x: points[0].x, y: points[0].y, z: points[0].z }];
  const count = Math.max(1, Math.floor(segments));
  const out: TubePoint[] = [];
  for (let i = 0; i <= count; i++) {
    const progress = (i / count) * (points.length - 1);
    const segment = Math.min(points.length - 2, Math.floor(progress));
    const t = progress - segment;
    const p0 = points[Math.max(0, segment - 1)];
    const p1 = points[segment];
    const p2 = points[segment + 1];
    const p3 = points[Math.min(points.length - 1, segment + 2)];
    out.push({
      x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
      y: catmullRom(p0.y, p1.y, p2.y, p3.y, t),
      z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
    });
  }
  return out;
}

/**
 * Tessellate a tapered tube of revolution around a Catmull-Rom spine.
 *
 * Frames are propagated with a parallel-transport (rotation-minimising) step
 * instead of a per-segment Frenet frame, so the tube does not spin when the
 * spine inflects — the classic cause of twisted, faceted horns and tails.
 */
export function taperedTube(
  points: readonly TubePoint[],
  options: TaperedTubeOptions
): TaperedTubeData | null {
  if (points.length < 2) return null;
  const radial = Math.max(3, Math.floor(options.radialSegments ?? 8));
  const spine = sampleCurve(points, Math.max(2, Math.floor(options.tubularSegments ?? 10)));
  const rings = spine.length;
  if (rings < 2) return null;

  // Parallel-transported frames.
  const tx = new Float64Array(rings);
  const ty = new Float64Array(rings);
  const tz = new Float64Array(rings);
  for (let i = 0; i < rings; i++) {
    const a = spine[Math.max(0, i - 1)];
    const b = spine[Math.min(rings - 1, i + 1)];
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < EPS) {
      dx = 0;
      dy = 1;
      dz = 0;
    } else {
      dx /= len;
      dy /= len;
      dz /= len;
    }
    tx[i] = dx;
    ty[i] = dy;
    tz[i] = dz;
  }

  // Pick a seed normal that is not parallel to the first tangent.
  let nx: number;
  let ny: number;
  let nz: number;
  if (Math.abs(ty[0]) < 0.9) {
    // orthogonalise world up against the tangent
    nx = -tx[0] * ty[0];
    ny = 1 - ty[0] * ty[0];
    nz = -tz[0] * ty[0];
  } else {
    nx = 1 - tx[0] * tx[0];
    ny = -tx[0] * ty[0];
    nz = -tx[0] * tz[0];
  }
  let nLen = Math.hypot(nx, ny, nz);
  if (nLen < EPS) {
    nx = 1;
    ny = 0;
    nz = 0;
    nLen = 1;
  }
  nx /= nLen;
  ny /= nLen;
  nz /= nLen;

  const normals = new Float32Array(rings * (radial + 1) * 3);
  const positions = new Float32Array(rings * (radial + 1) * 3);
  const uvs = new Float32Array(rings * (radial + 1) * 2);
  const curve = options.radiusCurve;
  const waist = options.waist ?? 1;

  for (let i = 0; i < rings; i++) {
    if (i > 0) {
      // Rotate the previous normal into the new normal plane.
      const dot = nx * tx[i] + ny * ty[i] + nz * tz[i];
      nx -= tx[i] * dot;
      ny -= ty[i] * dot;
      nz -= tz[i] * dot;
      nLen = Math.hypot(nx, ny, nz);
      if (nLen < EPS) {
        if (Math.abs(tx[i]) < 0.9) {
          nx = 1 - tx[i] * tx[i];
          ny = -tx[i] * ty[i];
          nz = -tx[i] * tz[i];
        } else {
          nx = -tx[i] * ty[i];
          ny = 1 - ty[i] * ty[i];
          nz = -tz[i] * ty[i];
        }
        nLen = Math.hypot(nx, ny, nz) || 1;
      }
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
    }
    // binormal = tangent x normal
    const bx = ty[i] * nz - tz[i] * ny;
    const by = tz[i] * nx - tx[i] * nz;
    const bz = tx[i] * ny - ty[i] * nx;
    const t = rings === 1 ? 0 : i / (rings - 1);
    const base = curve
      ? curve(t)
      : options.radiusStart + (options.radiusEnd - options.radiusStart) * t;
    const r = Math.max(0.0001, base * (1 - (1 - waist) * Math.sin(Math.PI * t)));
    const p = spine[i];
    for (let j = 0; j <= radial; j++) {
      const uFrac = j / radial;
      const a = uFrac * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ux = ca * nx + sa * bx;
      const uy = ca * ny + sa * by;
      const uz = ca * nz + sa * bz;
      const o = (i * (radial + 1) + j) * 3;
      positions[o] = p.x + ux * r;
      positions[o + 1] = p.y + uy * r;
      positions[o + 2] = p.z + uz * r;
      normals[o] = ux;
      normals[o + 1] = uy;
      normals[o + 2] = uz;
      const uvo = (i * (radial + 1) + j) * 2;
      uvs[uvo] = uFrac;
      uvs[uvo + 1] = t;
    }
  }

  const indices = new Uint32Array((rings - 1) * radial * 6);
  let k = 0;
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = (i + 1) * (radial + 1) + j;
      const c = b + 1;
      const d = a + 1;
      // (a, d, b) keeps the winding outward for the frame handedness above.
      indices[k++] = a;
      indices[k++] = d;
      indices[k++] = b;
      indices[k++] = b;
      indices[k++] = d;
      indices[k++] = c;
    }
  }

  return {
    positions,
    normals,
    uvs,
    indices,
    vertices: rings * (radial + 1),
    triangles: (rings - 1) * radial * 2,
  };
}
