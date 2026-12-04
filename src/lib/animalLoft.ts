/**
 * Pure organic anatomical lofting & procedural coat/plumage color baking.
 *
 * Replaces primitive sphere-stacking and protruding rectangular marking boxes
 * with seamless, watertight Catmull-Rom cross-section lofts (supporting radial
 * asymmetry between dorsum/belly, smooth dome caps, and per-vertex species
 * markings) plus sculpted airfoil / fin / blade meshes. Zero THREE dependency so
 * geometry topology, normals, winding, and bounds are unit-testable under `node --test`.
 */

export interface AnimalSection {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Lateral half-width along cross-section side axis. */
  readonly rx: number;
  /** Dorsal half-height along cross-section up axis. */
  readonly ryTop: number;
  /** Ventral half-height along cross-section down axis. */
  readonly ryBottom: number;
  /** >1 narrows dorsal spine slightly; <1 flattens cross-section. */
  readonly ridge?: number;
}

export type AnimalColorSampler = (
  u: number,
  sinUp: number,
  cosSide: number,
  x: number,
  y: number,
  z: number
) => readonly [number, number, number];

export interface AnimalLoftOptions {
  readonly spineSegments?: number;
  readonly radialSegments?: number;
  /** World-space hint for dorsal "+up" direction before orthogonalization. Default [0,1,0]. */
  readonly upHint?: readonly [number, number, number];
  /** Close start & end rings with smooth domed caps so the shell is manifold/watertight. */
  readonly closed?: boolean;
  /** Optional smooth hemispherical dome extension at start/end (fraction of ring radius). */
  readonly capDomeStart?: number;
  readonly capDomeEnd?: number;
  /** Per-vertex sRGB->linear color function. */
  readonly colorAt?: AnimalColorSampler;
  /** Default uniform sRGB color when colorAt is omitted. */
  readonly baseRgb?: readonly [number, number, number];
}

export interface LoftMeshData {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  readonly vertices: number;
  readonly triangles: number;
}

export interface BladePlanPoint {
  /** Span distance along blade primary axis (+Z or +X mapped cleanly by builder). */
  readonly span: number;
  /** Sweep back offset along chord direction. */
  readonly sweep: number;
  /** Vertical camber / droop offset along thickness normal. */
  readonly camber: number;
  /** Half chord width at this station. */
  readonly halfChord: number;
  /** Half thickness at this station. */
  readonly halfThick: number;
}

const EPS = 1e-6;

function srgbToLinear(c: number): number {
  const s = Math.max(0, Math.min(1, c));
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [0.5, 0.5, 0.5];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

export function smoothstep01(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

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

export function sampleSections(sections: readonly AnimalSection[], count: number): AnimalSection[] {
  if (sections.length === 0) return [];
  if (sections.length === 1) return [{ ...sections[0] }];
  const n = Math.max(2, Math.floor(count));
  const out: AnimalSection[] = [];
  for (let i = 0; i <= n; i++) {
    const progress = (i / n) * (sections.length - 1);
    const seg = Math.min(sections.length - 2, Math.floor(progress));
    const t = progress - seg;
    const s0 = sections[Math.max(0, seg - 1)];
    const s1 = sections[seg];
    const s2 = sections[seg + 1];
    const s3 = sections[Math.min(sections.length - 1, seg + 2)];
    out.push({
      x: catmullRom(s0.x, s1.x, s2.x, s3.x, t),
      y: catmullRom(s0.y, s1.y, s2.y, s3.y, t),
      z: catmullRom(s0.z, s1.z, s2.z, s3.z, t),
      rx: Math.max(0.0002, catmullRom(s0.rx, s1.rx, s2.rx, s3.rx, t)),
      ryTop: Math.max(0.0002, catmullRom(s0.ryTop, s1.ryTop, s2.ryTop, s3.ryTop, t)),
      ryBottom: Math.max(0.0002, catmullRom(s0.ryBottom, s1.ryBottom, s2.ryBottom, s3.ryBottom, t)),
      ridge: catmullRom(s0.ridge ?? 1, s1.ridge ?? 1, s2.ridge ?? 1, s3.ridge ?? 1, t),
    });
  }
  return out;
}

/**
 * Build a smooth, asymmetric, optionally watertight lofted animal body/neck/snout
 * with baked linear vertex colors and computed smooth normals.
 */
export function buildLoftedBody(
  sections: readonly AnimalSection[],
  options: AnimalLoftOptions = {}
): LoftMeshData {
  const closed = options.closed ?? true;
  const radial = Math.max(6, Math.floor(options.radialSegments ?? 14));
  const sampled = sampleSections(sections, options.spineSegments ?? 18);
  const upHint = options.upHint ?? [0, 1, 0];
  const baseRgb = options.baseRgb ?? [0.7, 0.65, 0.58];
  const colorAt = options.colorAt;

  // Build ring sequence, optionally prepending/appending small domed cap rings + pole apexes.
  const capStart = options.capDomeStart ?? 0.35;
  const capEnd = options.capDomeEnd ?? 0.35;

  const rings: Array<{ s: AnimalSection; u: number; tang: [number, number, number] }> = [];
  const totalSampled = sampled.length;
  for (let i = 0; i < totalSampled; i++) {
    const prev = sampled[Math.max(0, i - 1)];
    const next = sampled[Math.min(totalSampled - 1, i + 1)];
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    let tz = next.z - prev.z;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;
    rings.push({
      s: sampled[i],
      u: totalSampled <= 1 ? 0 : i / (totalSampled - 1),
      tang: [tx, ty, tz],
    });
  }

  if (closed && rings.length >= 2) {
    const first = rings[0];
    const last = rings[rings.length - 1];
    const startR = Math.max(first.s.rx, (first.s.ryTop + first.s.ryBottom) * 0.5);
    const endR = Math.max(last.s.rx, (last.s.ryTop + last.s.ryBottom) * 0.5);
    if (capStart > 0 && startR > 0.002) {
      const dome = startR * capStart;
      rings.unshift({
        s: {
          x: first.s.x - first.tang[0] * dome * 0.65,
          y: first.s.y - first.tang[1] * dome * 0.65,
          z: first.s.z - first.tang[2] * dome * 0.65,
          rx: first.s.rx * 0.58,
          ryTop: first.s.ryTop * 0.58,
          ryBottom: first.s.ryBottom * 0.58,
          ridge: first.s.ridge,
        },
        u: 0,
        tang: first.tang,
      });
    }
    if (capEnd > 0 && endR > 0.002) {
      const dome = endR * capEnd;
      rings.push({
        s: {
          x: last.s.x + last.tang[0] * dome * 0.65,
          y: last.s.y + last.tang[1] * dome * 0.65,
          z: last.s.z + last.tang[2] * dome * 0.65,
          rx: last.s.rx * 0.58,
          ryTop: last.s.ryTop * 0.58,
          ryBottom: last.s.ryBottom * 0.58,
          ridge: last.s.ridge,
        },
        u: 1,
        tang: last.tang,
      });
    }
  }

  const ringCount = rings.length;
  const ringStride = radial + 1;
  const extraPoles = closed ? 2 : 0;
  const vertCount = ringCount * ringStride + extraPoles;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);

  const hx = upHint[0];
  const hy = upHint[1];
  const hz = upHint[2];

  // Propagate a smooth dorsal-up + lateral-right orthonormal basis across rings.
  let prevUpX = hx;
  let prevUpY = hy;
  let prevUpZ = hz;

  for (let i = 0; i < ringCount; i++) {
    const { s, u, tang } = rings[i];
    const [tx, ty, tz] = tang;

    // Orthogonalize previous/hint up against tangent.
    const dotU = prevUpX * tx + prevUpY * ty + prevUpZ * tz;
    let ux = prevUpX - tx * dotU;
    let uy = prevUpY - ty * dotU;
    let uz = prevUpZ - tz * dotU;
    let uLen = Math.hypot(ux, uy, uz);
    if (uLen < 1e-4) {
      // Fallback orthogonal vector if spine points straight along upHint.
      ux = 1 - tx * tx;
      uy = -tx * ty;
      uz = -tx * tz;
      uLen = Math.hypot(ux, uy, uz);
      if (uLen < 1e-4) {
        ux = 0;
        uy = 0;
        uz = 1;
        uLen = 1;
      }
    }
    ux /= uLen;
    uy /= uLen;
    uz /= uLen;
    prevUpX = ux;
    prevUpY = uy;
    prevUpZ = uz;

    // Right side vector: side = up x tangent (matches +Z on +X tangent when up=+Y -> wait:
    // Let's make sure Winding matches right-hand rule: tangent × side = up!
    // side = up × tangent: (+Y) × (+X) = -Z; so let side = tangent × upWait: (+X)×(+Y)=+Z!
    // And with theta = 0 along side and +pi/2 along up:
    // dP/dtheta = -sin*side + cos*up, dP/du = tangent.
    // Let's check cross(dP/dtheta, dP/du): if we use winding (a, b, d) vs (a, d, b) we'll verify dot > 0 analytically!)
    let sx = ty * uz - tz * uy;
    let sy = tz * ux - tx * uz;
    let sz = tx * uy - ty * ux;
    const sLen = Math.hypot(sx, sy, sz) || 1;
    sx /= sLen;
    sy /= sLen;
    sz /= sLen;

    const ridge = Math.max(0.65, Math.min(1.5, s.ridge ?? 1));

    for (let j = 0; j <= radial; j++) {
      const vFrac = j / radial;
      const theta = vFrac * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Asymmetric superellipse-like cross section: narrower dorsal ridge when ridge > 1
      const ry = sinT >= 0 ? s.ryTop : s.ryBottom;
      const lateralFactor =
        sinT > 0 ? Math.pow(Math.max(0, 1 - sinT * 0.25 * (ridge - 1)), 0.7) : 1;
      const lx = cosT * s.rx * lateralFactor;
      const ly = sinT * ry;

      const vx = s.x + sx * lx + ux * ly;
      const vy = s.y + sy * lx + uy * ly;
      const vz = s.z + sz * lx + uz * ly;

      const idx = i * ringStride + j;
      positions[idx * 3] = vx;
      positions[idx * 3 + 1] = vy;
      positions[idx * 3 + 2] = vz;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = vFrac;

      const rgb = colorAt ? colorAt(u, sinT, cosT, vx, vy, vz) : baseRgb;
      colors[idx * 3] = srgbToLinear(rgb[0]);
      colors[idx * 3 + 1] = srgbToLinear(rgb[1]);
      colors[idx * 3 + 2] = srgbToLinear(rgb[2]);
    }
  }

  // Add closed pole vertices at start and end so the manifold is 100% closed (0 boundary edges).
  const startPoleIdx = ringCount * ringStride;
  const endPoleIdx = startPoleIdx + 1;
  if (closed) {
    const first = rings[0];
    const startR = Math.max(first.s.rx, (first.s.ryTop + first.s.ryBottom) * 0.5);
    const offsetStart = startR * Math.max(0.2, capStart) * 0.45;
    const sx0 = first.s.x - first.tang[0] * offsetStart;
    const sy0 = first.s.y - first.tang[1] * offsetStart;
    const sz0 = first.s.z - first.tang[2] * offsetStart;
    positions[startPoleIdx * 3] = sx0;
    positions[startPoleIdx * 3 + 1] = sy0;
    positions[startPoleIdx * 3 + 2] = sz0;
    uvs[startPoleIdx * 2] = 0;
    uvs[startPoleIdx * 2 + 1] = 0.5;
    const rgb0 = colorAt ? colorAt(0, 0, 0, sx0, sy0, sz0) : baseRgb;
    colors[startPoleIdx * 3] = srgbToLinear(rgb0[0]);
    colors[startPoleIdx * 3 + 1] = srgbToLinear(rgb0[1]);
    colors[startPoleIdx * 3 + 2] = srgbToLinear(rgb0[2]);

    const last = rings[rings.length - 1];
    const endR = Math.max(last.s.rx, (last.s.ryTop + last.s.ryBottom) * 0.5);
    const offsetEnd = endR * Math.max(0.2, capEnd) * 0.45;
    const sx1 = last.s.x + last.tang[0] * offsetEnd;
    const sy1 = last.s.y + last.tang[1] * offsetEnd;
    const sz1 = last.s.z + last.tang[2] * offsetEnd;
    positions[endPoleIdx * 3] = sx1;
    positions[endPoleIdx * 3 + 1] = sy1;
    positions[endPoleIdx * 3 + 2] = sz1;
    uvs[endPoleIdx * 2] = 1;
    uvs[endPoleIdx * 2 + 1] = 0.5;
    const rgb1 = colorAt ? colorAt(1, 0, 0, sx1, sy1, sz1) : baseRgb;
    colors[endPoleIdx * 3] = srgbToLinear(rgb1[0]);
    colors[endPoleIdx * 3 + 1] = srgbToLinear(rgb1[1]);
    colors[endPoleIdx * 3 + 2] = srgbToLinear(rgb1[2]);
  }

  // Note winding:
  // tang × up = side => (tang, up, side) is right-handed? Check: X × Y = Z => tang=X, side=Z, up=Y.
  // For u increasing along +tang (+X), v increasing along cos(theta)*side (+Z) + sin(theta)*up (+Y):
  // At theta = 0 (+Z), P_b - P_a is along +X, P_d - P_a is along +Y!
  // Outward normal is +Z. Cross((P_d - P_a), (P_b - P_a)) = (+Y) × (+X) = -Z (INWARD!).
  // Cross((P_b - P_a), (P_d - P_a)) = (+X) × (+Y) = +Z (OUTWARD!).
  // Therefore triangles (a, b, d) and (b, c, d) wind OUTWARD!
  const sideTris = (ringCount - 1) * radial * 2;
  const capTris = closed ? radial * 2 : 0;
  const indices = new Uint32Array((sideTris + capTris) * 3);
  let k = 0;

  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = b + 1;
      const d = a + 1;
      indices[k++] = a;
      indices[k++] = b;
      indices[k++] = d;
      indices[k++] = b;
      indices[k++] = c;
      indices[k++] = d;
    }
  }

  if (closed) {
    // Start cap faces -tang; end cap faces +tang.
    for (let j = 0; j < radial; j++) {
      const a0 = j;
      const d0 = j + 1;
      indices[k++] = startPoleIdx;
      indices[k++] = a0;
      indices[k++] = d0;

      const baseLast = (ringCount - 1) * ringStride;
      const a1 = baseLast + j;
      const d1 = baseLast + j + 1;
      indices[k++] = endPoleIdx;
      indices[k++] = d1;
      indices[k++] = a1;
    }
  }

  // Accumulate area-weighted vertex normals + stitch seam j=0 and j=radial.
  computeSmoothNormals(positions, indices, normals, ringCount, ringStride);

  return {
    positions,
    normals,
    uvs,
    colors,
    indices,
    vertices: vertCount,
    triangles: indices.length / 3,
  };
}

/**
 * Build a sculpted closed blade/wing/fin/ear/fluke along span points.
 * Clean teardrop airfoil cross-section instead of BoxGeometry slabs!
 */
export function buildSculptedBlade(
  plan: readonly BladePlanPoint[],
  options: {
    readonly spanSegments?: number;
    readonly radialSegments?: number;
    readonly axis?: 'z' | 'x';
    readonly baseRgb?: readonly [number, number, number];
    readonly tipRgb?: readonly [number, number, number];
  } = {}
): LoftMeshData {
  const axis = options.axis ?? 'x';
  const baseRgb = options.baseRgb ?? [0.22, 0.24, 0.28];
  const tipRgb = options.tipRgb ?? baseRgb;

  const sections: AnimalSection[] = plan.map((pt) => {
    if (axis === 'z') {
      // Span along +Z, chord sweep along X, thickness along Y.
      return {
        x: pt.sweep,
        y: pt.camber,
        z: pt.span,
        rx: pt.halfChord,
        ryTop: pt.halfThick,
        ryBottom: pt.halfThick * 0.78,
        ridge: 1.05,
      };
    }
    // Span along +X, chord sweep along Z, thickness along Y.
    return {
      x: pt.span,
      y: pt.camber,
      z: pt.sweep,
      rx: pt.halfChord,
      ryTop: pt.halfThick,
      ryBottom: pt.halfThick * 0.78,
      ridge: 1.05,
    };
  });

  return buildLoftedBody(sections, {
    spineSegments: options.spanSegments ?? 10,
    radialSegments: options.radialSegments ?? 10,
    closed: true,
    capDomeStart: 0.18,
    capDomeEnd: 0.25,
    colorAt: (u, sinUp) => {
      const k = smoothstep01(0.3, 0.95, u);
      const topMix = mixRgb(baseRgb, tipRgb, k);
      // Subtle ventral lightening for airfoil underside readability.
      if (sinUp < -0.1) {
        const pale = mixRgb(topMix, [0.85, 0.85, 0.82], 0.18);
        return mixRgb(topMix, pale, Math.min(1, -sinUp));
      }
      return topMix;
    },
  });
}

function computeSmoothNormals(
  positions: Float32Array,
  indices: Uint32Array,
  normals: Float32Array,
  ringCount: number,
  ringStride: number
): void {
  normals.fill(0);
  for (let t = 0; t < indices.length; t += 3) {
    const i0 = indices[t] * 3;
    const i1 = indices[t + 1] * 3;
    const i2 = indices[t + 2] * 3;
    const ax = positions[i0];
    const ay = positions[i0 + 1];
    const az = positions[i0 + 2];
    const abx = positions[i1] - ax;
    const aby = positions[i1 + 1] - ay;
    const abz = positions[i1 + 2] - az;
    const acx = positions[i2] - ax;
    const acy = positions[i2 + 1] - ay;
    const acz = positions[i2 + 2] - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    normals[i0] += nx;
    normals[i0 + 1] += ny;
    normals[i0 + 2] += nz;
    normals[i1] += nx;
    normals[i1 + 1] += ny;
    normals[i1 + 2] += nz;
    normals[i2] += nx;
    normals[i2 + 1] += ny;
    normals[i2 + 2] += nz;
  }

  // Merge normals along seam j=0 and j=radial so there is no shading crease.
  const radial = ringStride - 1;
  for (let i = 0; i < ringCount; i++) {
    const a = i * ringStride * 3;
    const b = (i * ringStride + radial) * 3;
    const nx = normals[a] + normals[b];
    const ny = normals[a + 1] + normals[b + 1];
    const nz = normals[a + 2] + normals[b + 2];
    normals[a] = normals[b] = nx;
    normals[a + 1] = normals[b + 1] = ny;
    normals[a + 2] = normals[b + 2] = nz;
  }

  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > EPS) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i + 1] = 1;
    }
  }
}
