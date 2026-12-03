/**
 * Pure 3D road geometry and vehicle kinematics math.
 *
 * Keeps curve framing, slope pitch, corner banking, flat-crowned deck extrusion
 * with masonry/earth retaining skirts, and wheel-travel integration free of Three.js
 * scene dependencies so every geometric invariant can be verified directly with node:test.
 */

import { leftLaneOffset, normalizePlanar } from './trafficMath.ts';

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface RoadBasis {
  /** Unit forward tangent along the road direction. */
  readonly forward: Vec3;
  /** Unit lateral vector pointing to the right of forward travel (+Z when forward is +X). */
  readonly right: Vec3;
  /** Unit deck surface normal pointing generally upward. */
  readonly up: Vec3;
  /** Pitch angle in radians (positive = nose tilted uphill). */
  readonly pitch: number;
}

export interface RoadRibbonBuildOptions {
  /** Half-width of the main drivable road surface. Default 0.34. */
  readonly halfWidth?: number;
  /** Crown height at centerline (slight convexity for water drainage). Default 0.014. */
  readonly crownHeight?: number;
  /** Curb/shoulder width on each edge. Default 0.065. */
  readonly shoulderWidth?: number;
  /** Curb vertical lip above outer deck edge. Default 0.025. */
  readonly curbHeight?: number;
  /**
   * Bottom Y level or depth below road deck for retaining wall/embankment skirt.
   * Passing a finite `skirtBottomY` anchors every sample down to that Y plane
   * (e.g. ground slab top `0.18`); otherwise `skirtDepth` extrudes downward below
   * each sample by a fixed depth.
   */
  readonly skirtBottomY?: number;
  readonly skirtDepth?: number;
  /** Extra outward batter (flare) of the retaining skirt base. Default 0.14. */
  readonly batter?: number;
  /** Primary road deck hex color. Default '#4a4e54'. */
  readonly deckColor?: string;
  /** Curb / shoulder hex color. Default '#9d9585'. */
  readonly curbColor?: string;
  /** Retaining wall / embankment skirt hex color. Default '#5d574c'. */
  readonly skirtColor?: string;
  /** Whether to cap start and end faces cleanly. Default true. */
  readonly capEnds?: boolean;
  /** Smoothly taper skirtDepth at start and end when skirtBottomY is unset. Default true. */
  readonly skirtTaperEnds?: boolean;
  /**
   * Optional per-sample twist/bank angle in radians (positive = tilts right edge down).
   * Defaults to 0 (horizon-level cross-sections).
   */
  readonly bankAt?: (u: number) => number;
}

export interface RoadRibbonBuffers {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly colors: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeVec3(x: number, y: number, z: number): Vec3 {
  const len = Math.hypot(x, y, z);
  if (len < 1e-7) return { x: 1, y: 0, z: 0 };
  return { x: x / len, y: y / len, z: z / len };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function parseHexRgb(hex: string): readonly [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.padEnd(6, '0').slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.3,
    Number.isFinite(g) ? g : 0.3,
    Number.isFinite(b) ? b : 0.3,
  ];
}

/**
 * Compute an orthonormal right-handed basis where:
 *   local +X = forward (tangent)
 *   local +Y = road deck up normal (horizon-level laterally unless banked)
 *   local +Z = right side of the road
 *
 * Notice det([forward, up, right]) = +1 (matches Matrix4.makeBasis(forward, up, right)).
 */
export function computeRoadBasis(tangent: Vec3, bankAngle = 0): RoadBasis {
  const forward = normalizeVec3(tangent.x, tangent.y, tangent.z);
  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
  // forward x worldUp = right (+Z when forward is +X)
  let rawRight = cross(forward, worldUp);
  const rightLen = Math.hypot(rawRight.x, rawRight.y, rawRight.z);
  if (rightLen < 1e-5) {
    rawRight = { x: 0, y: 0, z: 1 };
  } else {
    rawRight = {
      x: rawRight.x / rightLen,
      y: rawRight.y / rightLen,
      z: rawRight.z / rightLen,
    };
  }
  const baseUp = normalizeVec3(
    cross(rawRight, forward).x,
    cross(rawRight, forward).y,
    cross(rawRight, forward).z
  );

  if (Math.abs(bankAngle) < 1e-5) {
    const horiz = Math.hypot(forward.x, forward.z);
    return {
      forward,
      right: rawRight,
      up: baseUp,
      pitch: Math.atan2(forward.y, horiz),
    };
  }

  const cb = Math.cos(bankAngle);
  const sb = Math.sin(bankAngle);
  const right: Vec3 = {
    x: rawRight.x * cb - baseUp.x * sb,
    y: rawRight.y * cb - baseUp.y * sb,
    z: rawRight.z * cb - baseUp.z * sb,
  };
  const up: Vec3 = {
    x: baseUp.x * cb + rawRight.x * sb,
    y: baseUp.y * cb + rawRight.y * sb,
    z: baseUp.z * cb + rawRight.z * sb,
  };
  const horiz = Math.hypot(forward.x, forward.z);
  return {
    forward,
    right,
    up,
    pitch: Math.atan2(forward.y, horiz),
  };
}

/**
 * Evaluate exact vehicle position on a road centerline + lane offset + slope deck.
 * Guarantees tires remain flush with the cambered road deck on arbitrary 3D grades.
 */
export function computeVehicleRoadPose(
  centerPoint: Vec3,
  tangent: Vec3,
  laneOffsetLeft: number,
  deckHeightOffset = 0,
  bankAngle = 0
): {
  readonly position: Vec3;
  readonly basis: RoadBasis;
} {
  const basis = computeRoadBasis(tangent, bankAngle);
  const lane = leftLaneOffset(tangent.x, tangent.z, laneOffsetLeft);
  const position: Vec3 = {
    x: centerPoint.x + lane.x + basis.up.x * deckHeightOffset,
    y: centerPoint.y + basis.up.y * deckHeightOffset,
    z: centerPoint.z + lane.z + basis.up.z * deckHeightOffset,
  };
  return { position, basis };
}

/**
 * Compute smooth front-wheel steer and cornering body roll from heading delta.
 */
export function computeCorneringDynamics(
  prevTangent: Vec3,
  nextTangent: Vec3,
  speedNorm: number
): {
  readonly curvature: number;
  readonly bodyRoll: number;
  readonly frontSteer: number;
} {
  const p = normalizePlanar(prevTangent.x, prevTangent.z);
  const n = normalizePlanar(nextTangent.x, nextTangent.z);
  if (!p || !n) return { curvature: 0, bodyRoll: 0, frontSteer: 0 };
  // Signed cross product (p.x * n.z - p.z * n.x): positive = turning right (+Z)
  const turn = clamp(p.x * n.z - p.z * n.x, -0.8, 0.8);
  const speedScale = clamp(speedNorm, 0, 1.5);
  return {
    curvature: turn,
    // Gentle outward lean on the sprung body (authentic Pixar weight transfer)
    bodyRoll: clamp(-turn * 0.14 * speedScale, -0.09, 0.09),
    frontSteer: clamp(-turn * 0.48, -0.34, 0.34),
  };
}

/**
 * Cross-section profile points (left-to-right across road, with closed skirt loop):
 *   0: outer-left skirt bottom
 *   1: outer-left curb outside base
 *   2: outer-left curb top outside
 *   3: outer-left curb top inside / deck edge
 *   4: centerline crown
 *   5: outer-right deck edge / curb top inside
 *   6: outer-right curb top outside
 *   7: outer-right curb outside base
 *   8: outer-right skirt bottom
 */
export function buildRoadRibbonBuffers(
  samples: readonly Vec3[],
  options: RoadRibbonBuildOptions = {}
): RoadRibbonBuffers {
  if (samples.length < 2) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      colors: new Float32Array(0),
      uvs: new Float32Array(0),
      indices: new Uint32Array(0),
      vertexCount: 0,
      triangleCount: 0,
    };
  }

  const hw = options.halfWidth ?? 0.34;
  const crown = options.crownHeight ?? 0.014;
  const sw = options.shoulderWidth ?? 0.065;
  const curbH = options.curbHeight ?? 0.025;
  const skirtBottomY = options.skirtBottomY;
  const skirtDepth = options.skirtDepth ?? 0.48;
  const batter = options.batter ?? 0.14;
  const capEnds = options.capEnds ?? true;

  const deckRgb = parseHexRgb(options.deckColor ?? '#4a4e54');
  const curbRgb = parseHexRgb(options.curbColor ?? '#9d9585');
  const skirtRgb = parseHexRgb(options.skirtColor ?? '#5d574c');

  // Build ring templates per profile node: (lateral s, vertical offset y, color)
  const PROFILE_NODES = 9;
  const ringCount = samples.length;

  // Duplicate vertices per quad face group or compute crisp split corners by keeping
  // hard-shaded profile edges duplicated? For crisp curbs + smooth lengthways shading,
  // 14 profile vertices around the cross-section give crisp curb creases AND smooth travel!
  // Let's keep 9 shared cross-section vertices for compact size and clean computed normals,
  // OR 14 split-normal vertices? With 9 vertices + vertexColors + surfaceDetail micro-normal,
  // the chamfered curb reads cleanly without extra triangle bloat — let's use 11 vertices:
  //   0: left skirt foot
  //   1: left curb outer shoulder
  //   2: left curb outer top
  //   3: left curb inner edge (curb color)
  //   4: left deck edge (deck color)
  //   5: deck center crown (deck color)
  //   6: right deck edge (deck color)
  //   7: right curb inner edge (curb color)
  //   8: right curb outer top
  //   9: right curb outer shoulder
  //  10: right skirt foot
  const STRIDE = 11;
  const ringVerts = ringCount * STRIDE;
  // Cap vertices at start & end (each end cap: 7-point polygon fan from center = 7 verts + indices)
  const capVerts = capEnds ? 2 * STRIDE : 0;
  const totalVerts = ringVerts + capVerts;

  const positions = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  const arcLen = new Float32Array(ringCount);
  for (let i = 1; i < ringCount; i++) {
    arcLen[i] =
      arcLen[i - 1] +
      Math.hypot(
        samples[i].x - samples[i - 1].x,
        samples[i].y - samples[i - 1].y,
        samples[i].z - samples[i - 1].z
      );
  }

  for (let i = 0; i < ringCount; i++) {
    const p = samples[i];
    const pPrev = samples[Math.max(0, i - 1)];
    const pNext = samples[Math.min(ringCount - 1, i + 1)];
    const tangent = normalizeVec3(pNext.x - pPrev.x, pNext.y - pPrev.y, pNext.z - pPrev.z);
    const u = ringCount > 1 ? i / (ringCount - 1) : 0;
    const bank = options.bankAt ? options.bankAt(u) : 0;
    const { right, up } = computeRoadBasis(tangent, bank);

    // Skirt foot Y either drops to explicit ground plane OR fixed depth below road sample
    let footLocalDropL: number;
    if (skirtBottomY !== undefined) {
      footLocalDropL = Math.max(0.08, p.y - skirtBottomY);
    } else if (options.skirtTaperEnds ?? true) {
      const endTaper = Math.min(clamp(u / 0.065, 0, 1), clamp((1 - u) / 0.065, 0, 1));
      const smoothEnd = endTaper * endTaper * (3 - 2 * endTaper);
      footLocalDropL = 0.08 + Math.max(0, skirtDepth - 0.08) * smoothEnd;
    } else {
      footLocalDropL = skirtDepth;
    }
    const footLocalDropR = footLocalDropL;

    const lateralS = [
      -(hw + sw + batter),
      -(hw + sw),
      -(hw + sw * 0.72),
      -hw,
      -hw,
      0,
      hw,
      hw,
      hw + sw * 0.72,
      hw + sw,
      hw + sw + batter,
    ];
    const vertOffY = [
      -footLocalDropL,
      -0.02,
      curbH,
      curbH,
      0,
      crown,
      0,
      curbH,
      curbH,
      -0.02,
      -footLocalDropR,
    ];
    const nodeColors: ReadonlyArray<readonly [number, number, number]> = [
      skirtRgb,
      skirtRgb,
      curbRgb,
      curbRgb,
      deckRgb,
      deckRgb,
      deckRgb,
      curbRgb,
      curbRgb,
      skirtRgb,
      skirtRgb,
    ];

    for (let k = 0; k < STRIDE; k++) {
      const idx = i * STRIDE + k;
      const s = lateralS[k];
      const h = vertOffY[k];
      // Foot sits strictly downward in world Y when anchoring to ground slab;
      // upper road profile uses road up-vector for true banked/pitched deck shape.
      if (k === 0 || k === 10) {
        positions[idx * 3] = p.x + right.x * s;
        positions[idx * 3 + 1] = p.y + h;
        positions[idx * 3 + 2] = p.z + right.z * s;
      } else {
        positions[idx * 3] = p.x + right.x * s + up.x * h;
        positions[idx * 3 + 1] = p.y + right.y * s + up.y * h;
        positions[idx * 3 + 2] = p.z + right.z * s + up.z * h;
      }
      // Subtle center-lane brightness modulation so asphalt reads tactile
      const centerShade = k === 5 ? 0.96 : 1.0;
      colors[idx * 3] = nodeColors[k][0] * centerShade;
      colors[idx * 3 + 1] = nodeColors[k][1] * centerShade;
      colors[idx * 3 + 2] = nodeColors[k][2] * centerShade;

      uvs[idx * 2] = k / (STRIDE - 1);
      uvs[idx * 2 + 1] = arcLen[i] * 0.85;
    }
  }

  // Strip indices connecting adjacent cross-section rings
  const stripQuads = (ringCount - 1) * (STRIDE - 1);
  // End cap triangles (8 tris per cap around perimeter loop 0..10)
  const capTrisPerEnd = STRIDE - 2; // polygon fan of 11 vertices = 9 triangles
  const totalIndices = stripQuads * 6 + (capEnds ? 2 * capTrisPerEnd * 3 : 0);
  const indices = new Uint32Array(totalIndices);
  let ptr = 0;

  for (let i = 0; i < ringCount - 1; i++) {
    const aBase = i * STRIDE;
    const bBase = (i + 1) * STRIDE;
    for (let k = 0; k < STRIDE - 1; k++) {
      const a0 = aBase + k;
      const a1 = aBase + k + 1;
      const b0 = bBase + k;
      const b1 = bBase + k + 1;
      // Counter-clockwise when viewed from above (+Y):
      // cross(b0 - a0 [+forward], a1 - a0 [+right]) = -Y? Wait:
      // forward = +X, right = +Z. (+X) x (+Z) = -Y!
      // So for +Y outward normal, triangle winding must be (a0, a1, b0) & (a1, b1, b0):
      // cross(a1 - a0 [+Z], b0 - a0 [+X]) = +Z x +X = +Y!
      indices[ptr++] = a0;
      indices[ptr++] = a1;
      indices[ptr++] = b0;
      indices[ptr++] = a1;
      indices[ptr++] = b1;
      indices[ptr++] = b0;
    }
  }

  if (capEnds) {
    // Copy start ring and end ring for crisp planar cap normals
    const startCapOffset = ringVerts;
    const endCapOffset = ringVerts + STRIDE;
    for (let k = 0; k < STRIDE; k++) {
      const srcStart = k;
      const dstStart = startCapOffset + k;
      positions[dstStart * 3] = positions[srcStart * 3];
      positions[dstStart * 3 + 1] = positions[srcStart * 3 + 1];
      positions[dstStart * 3 + 2] = positions[srcStart * 3 + 2];
      colors[dstStart * 3] = skirtRgb[0];
      colors[dstStart * 3 + 1] = skirtRgb[1];
      colors[dstStart * 3 + 2] = skirtRgb[2];
      uvs[dstStart * 2] = k / (STRIDE - 1);
      uvs[dstStart * 2 + 1] = 0;

      const srcEnd = (ringCount - 1) * STRIDE + k;
      const dstEnd = endCapOffset + k;
      positions[dstEnd * 3] = positions[srcEnd * 3];
      positions[dstEnd * 3 + 1] = positions[srcEnd * 3 + 1];
      positions[dstEnd * 3 + 2] = positions[srcEnd * 3 + 2];
      colors[dstEnd * 3] = skirtRgb[0];
      colors[dstEnd * 3 + 1] = skirtRgb[1];
      colors[dstEnd * 3 + 2] = skirtRgb[2];
      uvs[dstEnd * 2] = k / (STRIDE - 1);
      uvs[dstEnd * 2 + 1] = 1;
    }
    // Start cap faces backward (-forward): fan from vertex 5 (center crown)
    const hub = 5;
    for (let k = 0; k < STRIDE; k++) {
      const next = (k + 1) % STRIDE;
      if (k === hub || next === hub) continue;
      indices[ptr++] = startCapOffset + hub;
      indices[ptr++] = startCapOffset + next;
      indices[ptr++] = startCapOffset + k;
    }
    // End cap faces forward (+forward)
    for (let k = 0; k < STRIDE; k++) {
      const next = (k + 1) % STRIDE;
      if (k === hub || next === hub) continue;
      indices[ptr++] = endCapOffset + hub;
      indices[ptr++] = endCapOffset + k;
      indices[ptr++] = endCapOffset + next;
    }
  }

  const finalIndices = ptr === indices.length ? indices : indices.subarray(0, ptr);

  // Compute vertex normals from triangle face cross products
  const normals = new Float32Array(totalVerts * 3);
  for (let t = 0; t < finalIndices.length; t += 3) {
    const ia = finalIndices[t];
    const ib = finalIndices[t + 1];
    const ic = finalIndices[t + 2];
    const ax = positions[ia * 3];
    const ay = positions[ia * 3 + 1];
    const az = positions[ia * 3 + 2];
    const bx = positions[ib * 3] - ax;
    const by = positions[ib * 3 + 1] - ay;
    const bz = positions[ib * 3 + 2] - az;
    const cx = positions[ic * 3] - ax;
    const cy = positions[ic * 3 + 1] - ay;
    const cz = positions[ic * 3 + 2] - az;
    const nx = by * cz - bz * cy;
    const ny = bz * cx - bx * cz;
    const nz = bx * cy - by * cx;
    normals[ia * 3] += nx;
    normals[ia * 3 + 1] += ny;
    normals[ia * 3 + 2] += nz;
    normals[ib * 3] += nx;
    normals[ib * 3 + 1] += ny;
    normals[ib * 3 + 2] += nz;
    normals[ic * 3] += nx;
    normals[ic * 3 + 1] += ny;
    normals[ic * 3 + 2] += nz;
  }
  for (let v = 0; v < totalVerts; v++) {
    const nx = normals[v * 3];
    const ny = normals[v * 3 + 1];
    const nz = normals[v * 3 + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-7) {
      normals[v * 3] = nx / len;
      normals[v * 3 + 1] = ny / len;
      normals[v * 3 + 2] = nz / len;
    } else {
      normals[v * 3 + 1] = 1;
    }
  }

  void PROFILE_NODES;
  return {
    positions,
    normals,
    colors,
    uvs,
    indices: finalIndices,
    vertexCount: totalVerts,
    triangleCount: finalIndices.length / 3,
  };
}
