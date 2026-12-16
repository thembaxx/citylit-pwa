/**
 * Procedural species library.
 *
 * Every creature is assembled from primitive geometry (lathe, sphere, box,
 * cone, tapered tubes, sculpted blades) into ONE merged geometry per species,
 * carrying the vertex attributes the GPU animation reads (`aBend`, `aPivot`,
 * `aMotion`). No imported models, no textures.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildSculptedBlade, type BladePlanPoint } from '../../lib/animalLoft.ts';
import { taperedTube, type TubePoint } from '../../lib/tubeMath.ts';
import type { CreatureAnimation, SpeciesId } from './habitat';

export const PART = {
  body: 0,
  wingL: 1,
  wingR: 2,
  legL: 3,
  legR: 4,
  head: 5,
  tail: 6,
  eye: 7,
} as const;

export interface PartInput {
  geo: THREE.BufferGeometry;
  color: THREE.ColorRepresentation;
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  part?: number;
  pivot?: readonly [number, number, number];
  axis?: readonly [number, number, number];
  weight?: number;
  freq?: number;
  phase?: number;
}

export interface AssembledGeometry {
  geometry: THREE.BufferGeometry;
  triangles: number;
  height: number;
  length: number;
  zMax: number;
  zSpan: number;
}

export type SpeciesLod = 0 | 1 | 2;

const scratchMatrix = new THREE.Matrix4();
const scratchQuat = new THREE.Quaternion();
const scratchEuler = new THREE.Euler();
const scratchPos = new THREE.Vector3();
const scratchScale = new THREE.Vector3();
const AXIS_DEFAULT: readonly [number, number, number] = [0, 0, 1];
const INK = '#221f1c';
const GLINT = '#fffdf7';

/** 0 = X, 1 = Y, 2 = Z; parts only ever rotate about a cardinal axis. */
function axisId(axis: readonly [number, number, number]): number {
  const x = Math.abs(axis[0]);
  const y = Math.abs(axis[1]);
  const z = Math.abs(axis[2]);
  return x >= y && x >= z ? 0 : y >= z ? 1 : 2;
}

/** Merge parts into one geometry and synthesise the animation attributes. */
export function assembleParts(
  parts: readonly PartInput[],
  spineBounds?: { readonly zMax: number; readonly zSpan: number }
): AssembledGeometry {
  if (parts.length === 0) throw new Error('[creatures] assembleParts needs at least one part');
  const prepared: THREE.BufferGeometry[] = [];
  const counts: number[] = [];

  for (const part of parts) {
    const geo = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    scratchPos.set(part.x ?? 0, part.y ?? 0, part.z ?? 0);
    scratchEuler.set(part.rx ?? 0, part.ry ?? 0, part.rz ?? 0);
    scratchQuat.setFromEuler(scratchEuler);
    scratchScale.set(part.sx ?? 1, part.sy ?? 1, part.sz ?? 1);
    scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
    geo.applyMatrix4(scratchMatrix);
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal') geo.deleteAttribute(name);
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    prepared.push(geo);
    counts.push(geo.attributes.position.count);
  }

  const merged = mergeGeometries(prepared, false);
  if (!merged) throw new Error('[creatures] part merge failed');
  for (const geo of prepared) geo.dispose();

  const total = merged.attributes.position.count;
  const color = new Float32Array(total * 3);
  const bend = new Float32Array(total);
  const pivot = new Float32Array(total * 3);
  const motion = new Float32Array(total * 4);
  const tmpColor = new THREE.Color();

  let offset = 0;
  for (let p = 0; p < parts.length; p++) {
    const part = parts[p];
    const count = counts[p];
    tmpColor.set(part.color);
    const ax = part.axis ?? AXIS_DEFAULT;
    const pv = part.pivot ?? [part.x ?? 0, part.y ?? 0, part.z ?? 0];
    const axIdx = axisId(ax);
    const w = part.weight ?? 0;
    const f = part.freq ?? 1;
    const ph = part.phase ?? 0;
    for (let i = 0; i < count; i++) {
      const v = offset + i;
      const v3 = v * 3;
      const v4 = v * 4;
      color[v3] = tmpColor.r;
      color[v3 + 1] = tmpColor.g;
      color[v3 + 2] = tmpColor.b;
      pivot[v3] = pv[0];
      pivot[v3 + 1] = pv[1];
      pivot[v3 + 2] = pv[2];
      motion[v4] = w;
      motion[v4 + 1] = f;
      motion[v4 + 2] = ph;
      motion[v4 + 3] = axIdx;
    }
    offset += count;
  }

  merged.computeBoundingBox();
  const bbox = merged.boundingBox ?? new THREE.Box3();
  const zMax = spineBounds ? spineBounds.zMax : bbox.max.z;
  const zSpan = spineBounds ? spineBounds.zSpan : Math.max(0.0001, zMax - bbox.min.z);
  const position = merged.attributes.position;
  for (let i = 0; i < total; i++) {
    bend[i] = Math.max(0, Math.min(1, (zMax - position.getZ(i)) / zSpan));
  }

  merged.setAttribute('color', new THREE.BufferAttribute(color, 3));
  merged.setAttribute('aBend', new THREE.BufferAttribute(bend, 1));
  merged.setAttribute('aPivot', new THREE.BufferAttribute(pivot, 3));
  merged.setAttribute('aMotion', new THREE.BufferAttribute(motion, 4));
  merged.computeBoundingSphere();

  return {
    geometry: merged,
    triangles: total / 3,
    height: Math.max(0.02, bbox.max.y - bbox.min.y),
    length: Math.max(0.02, bbox.max.z - bbox.min.z),
    zMax,
    zSpan,
  };
}

export interface SpeciesBuild {
  body: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry | null;
  triangles: number;
  eyeTriangles: number;
  height: number;
  length: number;
  roughness: number;
  metalness: number;
  wet?: boolean;
}

export interface SpeciesDefinition {
  id: SpeciesId;
  label: string;
  animation: CreatureAnimation;
  build: (lod: SpeciesLod) => SpeciesBuild;
}

/* Geometry helpers */

function segFor(base: number, lod: SpeciesLod, min = 4): number {
  if (lod === 0) return base;
  return Math.max(min, Math.round(base * (lod === 1 ? 0.72 : 0.48)));
}

function lathe(
  points: readonly (readonly [number, number])[],
  segments = 9,
  lod: SpeciesLod = 0,
  upright = false
): THREE.BufferGeometry {
  const vectors = points.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
  const geo = new THREE.LatheGeometry(vectors, segFor(segments, lod, 5));
  return upright ? geo : geo.rotateX(Math.PI / 2);
}

function ball(radius: number, segments = 8, lod: SpeciesLod = 0): THREE.BufferGeometry {
  const s = segFor(segments, lod, 4);
  return new THREE.SphereGeometry(radius, s, Math.max(4, Math.round(s * 0.7)));
}

function cone(
  radius: number,
  height: number,
  segments = 6,
  lod: SpeciesLod = 0
): THREE.BufferGeometry {
  return new THREE.ConeGeometry(radius, height, segFor(segments, lod, 4));
}

function bladeGeo(
  plan: readonly BladePlanPoint[],
  axis: 'x' | 'z' = 'x',
  lod: SpeciesLod = 0
): THREE.BufferGeometry {
  const data = buildSculptedBlade(plan, {
    axis,
    spanSegments: segFor(8, lod, 4),
    radialSegments: segFor(8, lod, 5),
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
  return geo;
}

interface TubeGeoOptions {
  readonly tubular?: number;
  readonly radial?: number;
  readonly waist?: number;
  readonly radiusCurve?: (t: number) => number;
}

function tubeGeo(
  points: readonly (readonly [number, number, number])[],
  r0: number,
  r1: number,
  opts: TubeGeoOptions = {}
): THREE.BufferGeometry {
  const tubePoints: TubePoint[] = points.map(([x, y, z]) => ({ x, y, z }));
  const data = taperedTube(tubePoints, {
    radiusStart: r0,
    radiusEnd: r1,
    tubularSegments: opts.tubular ?? 8,
    radialSegments: opts.radial ?? 7,
    waist: opts.waist ?? 1,
    radiusCurve: opts.radiusCurve,
  });
  if (!data) return ball(r0, 8, 0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
  return geo;
}

/** Build [left, right] mirrored parts (side = 1 then -1). */
function mirrored(fn: (side: 1 | -1) => PartInput): PartInput[] {
  return [fn(1), fn(-1)];
}

/** Convert compact `[span, sweep, camber, halfChord, halfThick]` tuples to BladePlanPoints. */
type BladeTuple = readonly [number, number, number, number, number];
function bladePlan(tuples: readonly BladeTuple[], spanSign = 1): BladePlanPoint[] {
  return tuples.map(([span, sweep, camber, halfChord, halfThick]) => ({
    span: span * spanSign,
    sweep,
    camber,
    halfChord,
    halfThick,
  }));
}

interface EyeOptions {
  x: number;
  y: number;
  z: number;
  radius: number;
  pivot?: readonly [number, number, number];
  weight?: number;
  freq?: number;
  blinkPivot?: readonly [number, number, number];
  lod?: SpeciesLod;
}

function eyePair(opts: EyeOptions): PartInput[] {
  const lod = opts.lod ?? 0;
  const parts: PartInput[] = [];
  for (const side of [-1, 1] as const) {
    const pivot = opts.pivot ?? opts.blinkPivot ?? [side * opts.x, opts.y, opts.z];
    parts.push({
      geo: ball(opts.radius, 8, lod),
      color: INK,
      x: side * opts.x,
      y: opts.y,
      z: opts.z,
      part: PART.eye,
      pivot,
      weight: opts.weight ?? 0,
      freq: opts.freq ?? 1,
    });
    if (lod < 2) {
      parts.push({
        geo: ball(opts.radius * 0.34, 6, lod),
        color: GLINT,
        x: side * opts.x + side * opts.radius * 0.3,
        y: opts.y + opts.radius * 0.42,
        z: opts.z + opts.radius * 0.72,
        part: PART.eye,
        pivot,
        weight: opts.weight ?? 0,
        freq: opts.freq ?? 1,
      });
    }
  }
  return parts;
}

function finishSpecies(
  parts: readonly PartInput[],
  eyeOpts: EyeOptions | null,
  lod: SpeciesLod,
  roughness: number,
  metalness = 0,
  wet?: boolean
): SpeciesBuild {
  const assembled = assembleParts(parts);
  const eyes = eyeOpts && lod < 2 ? assembleParts(eyePair({ ...eyeOpts, lod }), assembled) : null;
  return {
    body: assembled.geometry,
    eyes: eyes?.geometry ?? null,
    triangles: assembled.triangles + (eyes?.triangles ?? 0),
    eyeTriangles: eyes?.triangles ?? 0,
    height: assembled.height,
    length: assembled.length,
    roughness,
    metalness,
    ...(wet ? { wet } : {}),
  };
}

/* Species builders */

function buildGull(lod: SpeciesLod): SpeciesBuild {
  const body = '#e9e6dd';
  const headPivot: [number, number, number] = [0, 0.055, 0.06];
  const innerWing: BladeTuple[] = [
    [0, 0, 0, 0.068, 0.01],
    [0.12, -0.01, 0.01, 0.06, 0.008],
    [0.22, -0.03, 0.008, 0.048, 0.006],
  ];
  const outerWing: BladeTuple[] = [
    [0, 0, 0.008, 0.046, 0.005],
    [0.08, -0.02, 0.005, 0.034, 0.004],
    [0.16, -0.055, -0.004, 0.014, 0.002],
  ];
  const parts: PartInput[] = [
    { geo: ball(0.08, 10, lod), color: body, sx: 1, sy: 0.92, sz: 2.4 },
    {
      geo: bladeGeo(
        bladePlan([
          [0, 0, 0, 0.022, 0.008],
          [-0.07, 0, 0.004, 0.044, 0.005],
          [-0.13, 0, 0.008, 0.056, 0.003],
        ]),
        'z',
        lod
      ),
      color: body,
      z: -0.14,
      y: 0.012,
      part: PART.tail,
      pivot: [0, 0.012, -0.14],
      axis: [1, 0, 0],
      weight: 0.18,
      freq: 3.2,
      phase: 0.9,
    },
    {
      geo: ball(0.045, 8, lod),
      color: '#f6f3ea',
      y: 0.055,
      z: 0.185,
      part: PART.head,
      pivot: headPivot,
      axis: [1, 0, 0],
      weight: 0.08,
      freq: 1.4,
    },
    {
      geo: cone(0.018, 0.075, 6, lod),
      color: '#e0b64a',
      y: 0.048,
      z: 0.235,
      rx: Math.PI / 2,
      part: PART.head,
      pivot: headPivot,
      axis: [1, 0, 0],
      weight: 0.08,
      freq: 1.4,
    },
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(innerWing, s), 'x', lod),
      color: '#b9bcc0',
      x: s * 0.04,
      y: 0.035,
      z: 0.02,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [s * 0.045, 0.035, 0.03],
      axis: [0, 0, 1],
      weight: s * 0.95,
      freq: 9.5,
    })),
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(outerWing, s), 'x', lod),
      color: '#34383e',
      x: s * 0.25,
      y: 0.035,
      z: -0.01,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [s * 0.045, 0.035, 0.03],
      axis: [0, 0, 1],
      weight: s * 0.95,
      freq: 9.5,
      phase: -0.32,
    })),
    ...mirrored((s) => ({
      geo: tubeGeo(
        [
          [s * 0.024, -0.042, -0.02],
          [s * 0.026, -0.056, -0.065],
          [s * 0.028, -0.06, -0.095],
        ],
        0.008,
        0.005,
        { tubular: 4, radial: 5 }
      ),
      color: '#c98f4a',
    })),
    ...mirrored((s) => ({
      geo: bladeGeo(
        bladePlan([
          [0, 0, 0, 0.008, 0.004],
          [-0.024, 0, 0.002, 0.016, 0.003],
        ]),
        'z',
        lod
      ),
      color: '#c98f4a',
      x: s * 0.028,
      y: -0.06,
      z: -0.092,
    })),
  ];
  return finishSpecies(
    parts,
    { x: 0.032, y: 0.058, z: 0.2, radius: 0.011, pivot: headPivot },
    lod,
    0.72
  );
}

function buildPenguin(lod: SpeciesLod): SpeciesBuild {
  const body = '#20252d';
  const headPivot: [number, number, number] = [0, 0.335, 0];
  const headMotion = {
    part: PART.head,
    pivot: headPivot,
    axis: [1, 0, 0] as const,
    weight: 0.06,
    freq: 1.2,
  };
  const flipperPlan: BladeTuple[] = [
    [0, 0, 0, 0.026, 0.008],
    [0.075, -0.008, 0.004, 0.028, 0.007],
    [0.155, -0.02, 0.002, 0.013, 0.003],
  ];
  const footPlan: BladeTuple[] = [
    [0, 0, 0.01, 0.016, 0.007],
    [0.042, 0, 0.008, 0.024, 0.005],
    [0.075, 0, 0.006, 0.028, 0.003],
  ];
  const tailPlan: BladeTuple[] = [
    [0, 0, 0, 0.024, 0.007],
    [-0.048, -0.012, 0, 0.016, 0.004],
    [-0.082, -0.022, 0, 0.007, 0.002],
  ];
  const parts: PartInput[] = [
    {
      geo: lathe(
        [
          [0.02, 0],
          [0.11, 0.08],
          [0.125, 0.2],
          [0.09, 0.3],
          [0.03, 0.335],
        ],
        10,
        lod,
        true
      ),
      color: body,
    },
    { geo: ball(0.102, 8, lod), color: '#e3ded2', y: 0.18, z: 0.066, sx: 0.88, sy: 1.32, sz: 0.64 },
    { geo: ball(0.095, 8, lod), color: body, y: 0.252, z: 0.055, sx: 0.96, sy: 0.22, sz: 0.72 },
    // Short stiff wedge tail for stance balance
    {
      geo: bladeGeo(bladePlan(tailPlan), 'z', lod),
      color: '#1b1f26',
      y: 0.058,
      z: -0.088,
      rx: -0.22,
    },
    { geo: ball(0.062, 8, lod), color: body, y: 0.35, z: 0.01, ...headMotion },
    // White facial stripe & pink supraorbital gland ridge
    ...mirrored((s) => ({
      geo: ball(0.017, 5, lod),
      color: '#cc767a',
      x: s * 0.027,
      y: 0.357,
      z: 0.05,
      sx: 0.9,
      sy: 0.75,
      sz: 0.6,
      ...headMotion,
    })),
    ...mirrored((s) => ({
      geo: ball(0.016, 6, lod),
      color: '#eae5d8',
      x: s * 0.044,
      y: 0.342,
      z: 0.028,
      sx: 0.55,
      sy: 1.15,
      sz: 1.25,
      ...headMotion,
    })),
    // Tapered penguin beak with pale lower-mandible stripe
    {
      geo: cone(0.016, 0.075, 6, lod),
      color: '#2b2b2b',
      y: 0.34,
      z: 0.085,
      rx: Math.PI / 2,
      ...headMotion,
    },
    {
      geo: ball(0.01, 5, lod),
      color: '#d8c5b6',
      y: 0.334,
      z: 0.072,
      sx: 0.85,
      sy: 0.55,
      sz: 2.1,
      ...headMotion,
    },
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(flipperPlan, s), 'x', lod),
      color: body,
      x: s * 0.095,
      y: 0.262,
      z: 0.005,
      rz: -s * Math.PI * 0.43,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [s * 0.09, 0.265, 0.005],
      axis: [0, 0, 1],
      weight: s * 0.42,
      freq: 4.6,
    })),
    // Ankles fairing cleanly down into webbed flipper-feet
    ...mirrored((s) => ({
      geo: tubeGeo(
        [
          [0, 0.042, -0.005],
          [0, 0.018, 0.002],
          [0, 0.004, 0.006],
        ],
        0.022,
        0.015,
        { tubular: 4, radial: 6 }
      ),
      color: '#23262b',
      x: s * 0.045,
      part: s > 0 ? PART.legL : PART.legR,
      pivot: [s * 0.045, 0.03, 0],
      axis: [1, 0, 0],
      weight: 0.3,
      freq: 5.4,
      ...(s < 0 ? { phase: Math.PI } : {}),
    })),
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(footPlan), 'z', lod),
      color: '#2b2d32',
      x: s * 0.045,
      y: 0.002,
      z: 0.004,
      part: s > 0 ? PART.legL : PART.legR,
      pivot: [s * 0.045, 0.03, 0],
      axis: [1, 0, 0],
      weight: 0.3,
      freq: 5.4,
      ...(s < 0 ? { phase: Math.PI } : {}),
    })),
  ];
  return finishSpecies(
    parts,
    { x: 0.028, y: 0.355, z: 0.052, radius: 0.009, pivot: headPivot, weight: 0.06, freq: 1.2 },
    lod,
    0.62
  );
}

function buildFish(lod: SpeciesLod): SpeciesBuild {
  const pec: BladeTuple[] = [
    [0, 0, 0, 0.018, 0.003],
    [0.055, -0.016, -0.006, 0.012, 0.002],
  ];
  const pelvic: BladeTuple[] = [
    [0, 0, 0, 0.014, 0.0025],
    [0.034, -0.018, -0.004, 0.008, 0.0018],
  ];
  const parts: PartInput[] = [
    {
      geo: lathe(
        [
          [0.005, -0.19],
          [0.05, -0.1],
          [0.075, 0.02],
          [0.06, 0.12],
          [0.02, 0.19],
        ],
        10,
        lod
      ),
      color: '#7d8f96',
      sx: 0.55,
    },
    // Silvery belly keel highlight
    {
      geo: ball(0.058, 7, lod),
      color: '#b8c6cc',
      y: -0.024,
      z: 0.015,
      sx: 0.48,
      sy: 0.72,
      sz: 2.15,
    },
    // Gill operculum cheek plates
    ...mirrored((s) => ({
      geo: ball(0.024, 6, lod),
      color: '#697b82',
      x: s * 0.026,
      y: -0.002,
      z: 0.092,
      sx: 0.42,
      sy: 1.32,
      sz: 1.05,
    })),
    // Dorsal fin
    {
      geo: bladeGeo(
        bladePlan([
          [0, 0, 0, 0.06, 0.004],
          [-0.06, -0.02, 0.035, 0.042, 0.003],
          [-0.11, -0.04, 0.055, 0.015, 0.002],
        ]),
        'z',
        lod
      ),
      color: '#5d6f76',
      y: 0.04,
      z: 0.03,
      rz: Math.PI * 0.5,
    },
    // Ventral anal fin
    {
      geo: bladeGeo(
        bladePlan([
          [0, 0, 0, 0.026, 0.003],
          [-0.042, 0.015, -0.02, 0.016, 0.002],
          [-0.075, 0.022, -0.032, 0.006, 0.0015],
        ]),
        'z',
        lod
      ),
      color: '#5d6f76',
      y: -0.042,
      z: -0.075,
      rz: Math.PI * 0.5,
    },
    // Forked caudal tail fin
    {
      geo: bladeGeo(
        bladePlan([
          [0, 0, 0, 0.03, 0.005],
          [-0.055, 0, 0.045, 0.02, 0.004],
          [-0.095, 0, 0.085, 0.01, 0.002],
        ]),
        'z',
        lod
      ),
      color: '#68797f',
      z: -0.17,
      rz: Math.PI * 0.5,
      part: PART.tail,
      pivot: [0, 0, -0.17],
      axis: [0, 1, 0],
      weight: 0.45,
      freq: 5.2,
    },
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(pec, s), 'x', lod),
      color: '#6d7f85',
      x: s * 0.03,
      y: -0.01,
      z: 0.06,
      rz: -s * 0.3,
    })),
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(pelvic, s), 'x', lod),
      color: '#687a81',
      x: s * 0.018,
      y: -0.046,
      z: -0.01,
      rz: -s * 0.68,
    })),
  ];
  return finishSpecies(parts, { x: 0.038, y: 0.02, z: 0.14, radius: 0.012 }, lod, 0.34, 0.25, true);
}

function buildDolphin(lod: SpeciesLod): SpeciesBuild {
  const fluke: BladeTuple[] = [
    [0, 0, 0, 0.048, 0.008],
    [0.1, -0.035, 0.003, 0.058, 0.006],
    [0.185, -0.075, 0, 0.018, 0.003],
  ];
  const pec: BladeTuple[] = [
    [0, 0, 0, 0.034, 0.007],
    [0.075, -0.028, -0.015, 0.025, 0.005],
    [0.14, -0.06, -0.028, 0.009, 0.002],
  ];
  const parts: PartInput[] = [
    {
      geo: lathe(
        [
          [0.004, -0.46],
          [0.04, -0.38],
          [0.085, -0.22],
          [0.1, 0],
          [0.075, 0.22],
          [0.03, 0.36],
          [0.012, 0.42],
        ],
        12,
        lod
      ),
      color: '#5a6670',
      sy: 1.05,
    },
    // Pale ventral belly countershading + melon forehead dome
    {
      geo: ball(0.082, 8, lod),
      color: '#c2ccd4',
      y: -0.038,
      z: 0.02,
      sx: 0.86,
      sy: 0.72,
      sz: 3.15,
    },
    {
      geo: ball(0.036, 7, lod),
      color: '#63707b',
      y: 0.024,
      z: 0.325,
      sx: 0.92,
      sy: 0.88,
      sz: 1.35,
    },
    {
      geo: bladeGeo(
        bladePlan([
          [0, 0, 0, 0.075, 0.01],
          [0.06, -0.03, 0.006, 0.055, 0.007],
          [0.125, -0.075, 0.003, 0.018, 0.003],
        ]),
        'x',
        lod
      ),
      color: '#4c5760',
      y: 0.075,
      z: 0.02,
      rz: Math.PI * 0.5,
    },
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(fluke, s), 'x', lod),
      color: '#4c5760',
      z: -0.44,
      part: PART.tail,
      pivot: [0, 0, -0.38],
      axis: [0, 1, 0],
      weight: 0.4,
      freq: 4.4,
    })),
    {
      geo: cone(0.03, 0.12, 7, lod),
      color: '#66727c',
      y: -0.012,
      z: 0.47,
      rx: Math.PI / 2,
      part: PART.head,
      pivot: [0, 0, 0.4],
      axis: [0, 1, 0],
      weight: 0.2,
      freq: 2.4,
    },
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(pec, s), 'x', lod),
      color: '#515d66',
      x: s * 0.068,
      y: -0.045,
      z: 0.14,
    })),
  ];
  return finishSpecies(parts, { x: 0.055, y: 0.01, z: 0.34, radius: 0.011 }, lod, 0.24, 0.18, true);
}

function buildWhale(lod: SpeciesLod): SpeciesBuild {
  const fluke: BladeTuple[] = [
    [0, 0, 0, 0.085, 0.014],
    [0.17, -0.07, 0.004, 0.115, 0.01],
    [0.32, -0.15, 0, 0.036, 0.004],
  ];
  const pec: BladeTuple[] = [
    [0, 0, 0, 0.068, 0.012],
    [0.12, -0.025, -0.02, 0.095, 0.01],
    [0.24, -0.06, -0.055, 0.065, 0.006],
  ];
  const parts: PartInput[] = [
    {
      geo: lathe(
        [
          [0.006, -0.95],
          [0.08, -0.8],
          [0.2, -0.5],
          [0.26, -0.1],
          [0.22, 0.34],
          [0.14, 0.66],
          [0.06, 0.82],
        ],
        14,
        lod
      ),
      color: '#3c4550',
      sy: 0.92,
    },
    // Pale throat/belly blaze + arched baleen lower-jaw flare
    {
      geo: ball(0.175, 9, lod),
      color: '#9ca6ad',
      y: -0.105,
      z: 0.28,
      sx: 0.92,
      sy: 0.62,
      sz: 2.35,
    },
    // Ventral pleated throat grooves
    ...([-0.1, -0.05, 0, 0.05, 0.1] as const).map((gx) => ({
      geo: tubeGeo(
        [
          [gx, -0.135, 0.56],
          [gx * 1.15, -0.195, 0.28],
          [gx * 0.95, -0.175, -0.05],
        ],
        0.012,
        0.01,
        { tubular: 6, radial: 5 }
      ),
      color: '#889299',
    })),
    // Iconic Southern Right Whale rostrum bonnet & orbital callosities
    { geo: ball(0.032, 6, lod), color: '#d0cabe', y: 0.056, z: 0.65, sx: 1.4, sy: 0.5, sz: 1.05 },
    {
      geo: ball(0.024, 5, lod),
      color: '#d0cabe',
      y: 0.072,
      z: 0.55,
      x: 0.052,
      sx: 1.2,
      sy: 0.42,
      sz: 1,
    },
    {
      geo: ball(0.022, 5, lod),
      color: '#d0cabe',
      y: 0.072,
      z: 0.55,
      x: -0.052,
      sx: 1.2,
      sy: 0.42,
      sz: 1,
    },
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(fluke, s), 'x', lod),
      color: '#333c45',
      z: -0.93,
      part: PART.tail,
      pivot: [0, 0, -0.82],
      axis: [0, 1, 0],
      weight: 0.36,
      freq: 2.6,
    })),
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(pec, s), 'x', lod),
      color: '#343d47',
      x: s * 0.16,
      y: -0.07,
      z: 0.2,
    })),
  ];
  return finishSpecies(parts, { x: 0.19, y: -0.02, z: 0.55, radius: 0.016 }, lod, 0.28, 0.12, true);
}

function buildGemsbok(lod: SpeciesLod): SpeciesBuild {
  const tan = '#c2ab8c';
  const white = '#efe9db';
  const dark = '#1e1b1c';
  const headPivot: [number, number, number] = [0, 0.4, 0.24];
  const tailPivot: [number, number, number] = [0, 0.355, -0.245];
  const head = {
    part: PART.head,
    pivot: headPivot,
    axis: [1, 0, 0] as const,
    weight: 0.2,
    freq: 1.1,
  };
  const tail = {
    part: PART.tail,
    pivot: tailPivot,
    axis: [1, 0, 0] as const,
    weight: 0.32,
    freq: 2.4,
  };
  const parts: PartInput[] = [
    {
      geo: tubeGeo(
        [
          [0, 0.338, -0.3],
          [0, 0.302, -0.16],
          [0, 0.296, 0.02],
          [0, 0.318, 0.17],
          [0, 0.334, 0.232],
        ],
        0.058,
        0.066,
        { tubular: 12, radial: 12, radiusCurve: (t) => 0.058 + 0.062 * Math.sin(Math.PI * t) }
      ),
      color: tan,
      sx: 0.95,
    },
    { geo: ball(0.072, 11, lod), color: tan, y: 0.336, z: -0.296, sx: 0.95, sy: 1.0, sz: 1.1 },
    { geo: ball(0.08, 11, lod), color: tan, y: 0.322, z: 0.226, sx: 0.95, sy: 1.05, sz: 0.95 },
    { geo: ball(0.101, 10, lod), color: white, y: 0.214, z: 0.0, sx: 0.87, sy: 0.62, sz: 1.5 },
    { geo: ball(0.078, 10, lod), color: tan, y: 0.262, z: 0.185, sx: 0.82, sy: 1.15, sz: 0.9 },
    {
      geo: tubeGeo(
        [
          [0, 0.3, 0.02],
          [0, 0.35, 0.14],
          [0, 0.42, 0.24],
          [0, 0.49, 0.32],
          [0, 0.522, 0.352],
        ],
        0.104,
        0.045,
        { tubular: 10, radial: 9, waist: 0.92 }
      ),
      color: tan,
    },
    {
      geo: ball(0.056, 12, lod),
      color: tan,
      y: 0.523,
      z: 0.385,
      sx: 0.94,
      sy: 1.0,
      sz: 1.2,
      ...head,
    },
    {
      geo: tubeGeo(
        [
          [0, 0.518, 0.355],
          [0, 0.514, 0.425],
        ],
        0.05,
        0.042,
        { tubular: 5, radial: 9 }
      ),
      color: tan,
      ...head,
    },
    {
      geo: tubeGeo(
        [
          [0, 0.516, 0.412],
          [0, 0.512, 0.45],
          [0, 0.503, 0.51],
          [0, 0.496, 0.552],
        ],
        0.043,
        0.026,
        { tubular: 7, radial: 9, waist: 0.95 }
      ),
      color: white,
      ...head,
    },
    {
      geo: ball(0.014, 9, lod),
      color: dark,
      y: 0.492,
      z: 0.556,
      sx: 1.0,
      sy: 0.85,
      sz: 0.8,
      ...head,
    },
    {
      geo: tubeGeo(
        [
          [0, 0.482, 0.458],
          [0, 0.478, 0.505],
          [0, 0.474, 0.542],
        ],
        0.016,
        0.011,
        { tubular: 4, radial: 6 }
      ),
      color: dark,
      ...head,
    },
    {
      geo: ball(0.03, 9, lod),
      color: '#e2dbcc',
      y: 0.487,
      z: 0.404,
      sx: 0.95,
      sy: 0.7,
      sz: 1.3,
      ...head,
    },
    ...mirrored((s) => ({
      geo: ball(0.024, 9, lod),
      color: tan,
      x: s * 0.032,
      y: 0.508,
      z: 0.4,
      sx: 0.7,
      sy: 0.85,
      sz: 1.2,
      ...head,
    })),
    ...mirrored((s) => ({
      geo: ball(0.0105, 9, lod),
      color: dark,
      x: s * 0.048,
      y: 0.529,
      z: 0.409,
      sx: 0.8,
      sy: 1.0,
      sz: 1.0,
      ...head,
    })),
    ...mirrored((s) => ({
      geo: tubeGeo(
        [
          [s * 0.042, 0.551, 0.39],
          [s * 0.047, 0.554, 0.406],
          [s * 0.044, 0.549, 0.422],
        ],
        0.0085,
        0.006,
        { tubular: 4, radial: 5 }
      ),
      color: dark,
      ...head,
    })),
    ...mirrored((s) => ({
      geo: ball(0.024, 9, lod),
      color: tan,
      x: s * 0.04,
      y: 0.566,
      z: 0.36,
      sx: 0.22,
      sy: 1.55,
      sz: 0.75,
      rz: s * 0.55,
      rx: -0.35,
      ...head,
    })),
    ...mirrored((s) => ({
      geo: ball(0.015, 8, lod),
      color: white,
      x: s * 0.042,
      y: 0.566,
      z: 0.365,
      sx: 0.14,
      sy: 1.3,
      sz: 0.48,
      rz: s * 0.55,
      rx: -0.35,
      ...head,
    })),
    ...mirrored((s) => ({
      geo: tubeGeo(
        [
          [s * 0.017, 0.548, 0.372],
          [s * 0.032, 0.63, 0.345],
          [s * 0.05, 0.71, 0.297],
          [s * 0.066, 0.782, 0.233],
        ],
        0.0135,
        0.0022,
        { tubular: 9, radial: 6 }
      ),
      color: '#2b2724',
      ...head,
    })),
  ];

  const legs: Array<[number, number, number, number, number]> = [
    [0.074, 0.135, 1, 0, 1],
    [-0.074, 0.135, 1, Math.PI, -1],
    [0.08, -0.155, -1, Math.PI, 1],
    [-0.08, -0.155, -1, 0, -1],
  ];
  for (const [hx, hz, front, phase, side] of legs) {
    const leg = {
      part: side > 0 ? PART.legL : PART.legR,
      pivot: [hx, 0.335, hz] as [number, number, number],
      axis: [1, 0, 0] as const,
      weight: 0.3,
      freq: 5.6,
      phase,
    };
    const kneeZ = hz + front * 0.016;
    const hoofZ = hz + front * 0.017;
    parts.push(
      {
        geo: tubeGeo(
          [
            [hx, 0.345, hz],
            [hx * 0.98, 0.245, kneeZ],
            [hx * 0.96, 0.19, kneeZ],
            [hx, 0.1, hoofZ],
            [hx * 0.98, 0.05, hoofZ],
          ],
          0.038,
          0.017,
          { tubular: 9, radial: 7, waist: 0.78 }
        ),
        color: tan,
        ...leg,
      },
      {
        geo: ball(0.023, 7, lod),
        color: tan,
        x: hx * 0.96,
        y: 0.19,
        z: kneeZ,
        sx: 0.9,
        sy: 1.15,
        sz: 1.0,
        ...leg,
      },
      {
        geo: tubeGeo(
          [
            [hx * 0.98, 0.052, hoofZ],
            [hx * 0.98, 0.038, hoofZ],
            [hx * 0.98, 0.0, hoofZ],
          ],
          0.018,
          0.02,
          { tubular: 4, radial: 7 }
        ),
        color: dark,
        ...leg,
      }
    );
  }

  parts.push(
    {
      geo: tubeGeo(
        [
          [0, 0.355, -0.245],
          [0, 0.3, -0.3],
          [0, 0.245, -0.325],
        ],
        0.013,
        0.005,
        { tubular: 6, radial: 6 }
      ),
      color: dark,
      ...tail,
    },
    { geo: ball(0.018, 7, lod), color: dark, y: 0.235, z: -0.33, sy: 1.7, ...tail }
  );

  return finishSpecies(
    parts,
    { x: 0.05, y: 0.527, z: 0.413, radius: 0.0095, pivot: headPivot, weight: 0.2, freq: 1.1 },
    lod,
    0.7
  );
}

function buildMeerkat(lod: SpeciesLod): SpeciesBuild {
  const fur = '#bca483';
  const dark = '#6d5a45';
  const headPivot: [number, number, number] = [0, 0.29, 0.02];
  const head = {
    part: PART.head,
    pivot: headPivot,
    axis: [1, 0, 0] as const,
    weight: 0.22,
    freq: 1.3,
  };
  const parts: PartInput[] = [
    {
      geo: lathe(
        [
          [0.02, 0],
          [0.062, 0.075],
          [0.068, 0.17],
          [0.052, 0.23],
          [0.034, 0.275],
        ],
        10,
        lod,
        true
      ),
      color: fur,
    },
    // Pale belly patch
    {
      geo: ball(0.056, 8, lod),
      color: '#dfd2bb',
      y: 0.135,
      z: 0.022,
      sx: 0.85,
      sy: 1.65,
      sz: 0.72,
    },
    {
      geo: ball(0.054, 9, lod),
      color: fur,
      y: 0.302,
      z: 0.018,
      sx: 0.94,
      sy: 0.9,
      sz: 1.04,
      ...head,
    },
    // Contoured tapered snout + dark wet nose tip
    {
      geo: tubeGeo(
        [
          [0, 0.298, 0.04],
          [0, 0.292, 0.068],
          [0, 0.286, 0.09],
        ],
        0.024,
        0.011,
        { tubular: 5, radial: 7 }
      ),
      color: '#e7dcc9',
      ...head,
    },
    { geo: ball(0.009, 6, lod), color: '#241e1a', y: 0.286, z: 0.095, ...head },
    // Dark bandit eye mask bands
    ...mirrored((s) => ({
      geo: ball(0.018, 7, lod),
      color: dark,
      x: s * 0.028,
      y: 0.312,
      z: 0.052,
      sx: 0.85,
      sy: 0.78,
      sz: 0.7,
      ...head,
    })),
    // Rounded small dark-rimmed ears
    ...mirrored((s) => ({
      geo: ball(0.016, 6, lod),
      color: dark,
      x: s * 0.044,
      y: 0.324,
      z: -0.002,
      sx: 0.45,
      sy: 1.0,
      sz: 0.95,
      ...head,
    })),
    // Tapered upright S-curved balance tail
    {
      geo: tubeGeo(
        [
          [0, 0.02, -0.052],
          [0, 0.06, -0.095],
          [0, 0.14, -0.115],
        ],
        0.015,
        0.006,
        { tubular: 6, radial: 6 }
      ),
      color: dark,
      part: PART.tail,
      pivot: [0, 0.02, -0.05],
      axis: [1, 0, 0],
      weight: 0.3,
      freq: 1.6,
    },
    // Tapered forelimbs tucked at chest + grounded hind limbs & paws
    ...mirrored((s) => ({
      geo: tubeGeo(
        [
          [s * 0.042, 0.235, 0.022],
          [s * 0.048, 0.185, 0.045],
          [s * 0.036, 0.155, 0.062],
        ],
        0.014,
        0.008,
        { tubular: 5, radial: 6 }
      ),
      color: fur,
    })),
    ...mirrored((s) => ({
      geo: tubeGeo(
        [
          [s * 0.038, 0.08, 0.018],
          [s * 0.036, 0.025, 0.032],
          [s * 0.036, 0.006, 0.052],
        ],
        0.022,
        0.01,
        { tubular: 5, radial: 6 }
      ),
      color: fur,
    })),
  ];
  return finishSpecies(
    parts,
    { x: 0.033, y: 0.31, z: 0.058, radius: 0.009, pivot: headPivot, weight: 0.22, freq: 1.3 },
    lod,
    0.82
  );
}

function buildVulture(lod: SpeciesLod): SpeciesBuild {
  const wing = '#3b332d';
  const headPivot: [number, number, number] = [0, 0.025, 0.125];
  const headMotion = {
    part: PART.head,
    pivot: headPivot,
    axis: [1, 0, 0] as const,
    weight: 0.08,
    freq: 1,
  };
  const inner: BladeTuple[] = [
    [0, 0, 0, 0.11, 0.012],
    [0.3, -0.015, 0.015, 0.105, 0.009],
    [0.56, -0.04, 0.02, 0.092, 0.006],
  ];
  const outer: BladeTuple[] = [
    [0, 0, 0.02, 0.085, 0.006],
    [0.14, -0.035, 0.015, 0.055, 0.004],
    [0.26, -0.095, 0.005, 0.02, 0.002],
  ];
  const talonPlan: BladeTuple[] = [
    [0, 0, 0, 0.009, 0.003],
    [-0.035, -0.008, 0, 0.012, 0.0025],
    [-0.055, -0.016, 0, 0.005, 0.0015],
  ];
  const parts: PartInput[] = [
    { geo: ball(0.1, 9, lod), color: '#4a4038', sx: 1, sy: 0.95, sz: 1.9 },
    // Pale downy neck ruff collar
    {
      geo: lathe(
        [
          [0.042, 0],
          [0.072, 0.02],
          [0.068, 0.045],
          [0.038, 0.06],
        ],
        9,
        lod
      ),
      color: '#e5ddcb',
      y: 0.015,
      z: 0.115,
    },
    // S-curved bare wrinkled neck & skull
    {
      geo: tubeGeo(
        [
          [0, 0.02, 0.125],
          [0, -0.004, 0.168],
          [0, 0.018, 0.21],
        ],
        0.036,
        0.028,
        { tubular: 6, radial: 7 }
      ),
      color: '#b9a08a',
      ...headMotion,
    },
    {
      geo: ball(0.038, 7, lod),
      color: '#b9a08a',
      y: 0.024,
      z: 0.218,
      sx: 0.9,
      sy: 0.92,
      sz: 1.15,
      ...headMotion,
    },
    // Raptor cere + hooked hooked dark beak tip
    {
      geo: ball(0.018, 5, lod),
      color: '#9b8d56',
      y: 0.024,
      z: 0.252,
      sx: 0.85,
      sy: 0.85,
      sz: 1.1,
      ...headMotion,
    },
    {
      geo: tubeGeo(
        [
          [0, 0.022, 0.252],
          [0, 0.017, 0.285],
          [0, -0.008, 0.296],
        ],
        0.016,
        0.003,
        { tubular: 6, radial: 6 }
      ),
      color: '#2c2622',
      ...headMotion,
    },
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(inner, s), 'x', lod),
      color: wing,
      x: s * 0.06,
      y: 0.03,
      z: 0.02,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [s * 0.06, 0.03, 0.02],
      axis: [0, 0, 1],
      weight: s * 0.85,
      freq: 4.4,
    })),
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(outer, s), 'x', lod),
      color: '#332c26',
      x: s * 0.58,
      y: 0.03,
      z: -0.01,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [s * 0.06, 0.03, 0.02],
      axis: [0, 0, 1],
      weight: s * 0.85,
      freq: 4.4,
    })),
    // Tucked soaring legs & taloned feet beneath tail base
    ...mirrored((s) => ({
      geo: tubeGeo(
        [
          [s * 0.036, -0.055, -0.04],
          [s * 0.036, -0.072, -0.115],
        ],
        0.018,
        0.01,
        { tubular: 4, radial: 5 }
      ),
      color: '#55493f',
    })),
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(talonPlan), 'z', lod),
      color: '#7a6c54',
      x: s * 0.036,
      y: -0.072,
      z: -0.115,
    })),
    {
      geo: bladeGeo(
        bladePlan([
          [0, 0, 0, 0.04, 0.007],
          [-0.09, 0, 0.002, 0.075, 0.005],
          [-0.17, 0, 0.004, 0.095, 0.003],
        ]),
        'z',
        lod
      ),
      color: wing,
      z: -0.16,
      part: PART.tail,
      pivot: [0, 0, -0.17],
      axis: [0, 0, 1],
      weight: 0.16,
      freq: 2.6,
    },
  ];
  return finishSpecies(
    parts,
    { x: 0.028, y: 0.035, z: 0.228, radius: 0.009, pivot: headPivot, weight: 0.08 },
    lod,
    0.68
  );
}

function buildButterfly(): SpeciesBuild {
  const black = '#33291f';
  const fore: BladeTuple[] = [
    [0, 0, 0, 0.025, 0.0025],
    [0.05, 0.008, 0.003, 0.046, 0.002],
    [0.095, -0.015, 0.001, 0.032, 0.0015],
  ];
  const hind: BladeTuple[] = [
    [0, 0, 0, 0.018, 0.002],
    [0.045, -0.012, -0.001, 0.03, 0.0015],
    [0.08, -0.025, -0.002, 0.016, 0.001],
  ];
  const tipTrim: BladeTuple[] = [
    [0.058, 0.006, 0.004, 0.018, 0.0018],
    [0.09, -0.01, 0.002, 0.022, 0.0015],
  ];
  const wingGeos: PartInput[] = [
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(fore, s), 'x', 0),
      color: '#d9822b',
      x: s * 0.005,
      z: 0.01,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [0, 0, 0],
      axis: [0, 0, 1],
      weight: s * 1.5,
      freq: 13,
    })),
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(tipTrim, s), 'x', 0),
      color: black,
      x: s * 0.008,
      y: 0.001,
      z: 0.014,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [0, 0, 0],
      axis: [0, 0, 1],
      weight: s * 1.5,
      freq: 13,
    })),
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(hind, s), 'x', 0),
      color: black,
      x: s * 0.005,
      z: -0.025,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [0, 0, 0],
      axis: [0, 0, 1],
      weight: s * 1.5,
      freq: 13,
    })),
    // Amber eyespot accents on hind wings
    ...mirrored((s) => ({
      geo: ball(0.012, 5, 0),
      color: '#e5a43b',
      x: s * 0.048,
      y: 0.001,
      z: -0.032,
      sx: 1.15,
      sy: 0.25,
      sz: 0.9,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [0, 0, 0],
      axis: [0, 0, 1],
      weight: s * 1.5,
      freq: 13,
    })),
  ];
  return finishSpecies(
    [
      // Head, thorax & segmented tapered abdomen
      { geo: ball(0.008, 5, 0), color: black, z: 0.028 },
      { geo: ball(0.011, 6, 0), color: '#45382a', z: 0.008, sx: 0.85, sy: 0.9, sz: 1.35 },
      {
        geo: tubeGeo(
          [
            [0, 0, 0.002],
            [0, -0.002, -0.028],
            [0, -0.005, -0.056],
          ],
          0.007,
          0.003,
          { tubular: 5, radial: 5 }
        ),
        color: black,
      },
      // Clubbed antennae pair
      ...mirrored((s) => ({
        geo: tubeGeo(
          [
            [s * 0.004, 0.004, 0.032],
            [s * 0.016, 0.014, 0.054],
            [s * 0.024, 0.019, 0.072],
          ],
          0.0014,
          0.0011,
          { tubular: 4, radial: 4 }
        ),
        color: black,
      })),
      ...mirrored((s) => ({
        geo: ball(0.0024, 4, 0),
        color: black,
        x: s * 0.024,
        y: 0.019,
        z: 0.072,
      })),
      ...wingGeos,
    ],
    null,
    0,
    0.5
  );
}

function buildBat(lod: SpeciesLod): SpeciesBuild {
  const fur = '#3a332c';
  const wingPlan: BladeTuple[] = [
    [0, 0, 0, 0.04, 0.003],
    [0.08, -0.01, 0.008, 0.042, 0.0025],
    [0.16, -0.04, -0.006, 0.016, 0.0015],
  ];
  const earPlan: BladeTuple[] = [
    [0, 0, 0, 0.008, 0.002],
    [0.026, -0.003, 0.003, 0.004, 0.001],
  ];
  const parts: PartInput[] = [
    { geo: ball(0.045, 8, lod), color: fur, sy: 0.9, sz: 1.5 },
    { geo: ball(0.026, 7, lod), color: fur, y: 0.01, z: 0.06 },
    { geo: cone(0.012, 0.025, 6, lod), color: '#2b2420', y: 0.006, z: 0.088, rx: Math.PI / 2 },
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(earPlan, s), 'x', lod),
      color: fur,
      x: s * 0.014,
      y: 0.032,
      z: 0.058,
      rz: s * 1.15,
    })),
    // Webbed wing membranes + leading-edge wing arm spars
    ...mirrored((s) => ({
      geo: bladeGeo(bladePlan(wingPlan, s), 'x', lod),
      color: '#4a3f36',
      x: s * 0.02,
      y: 0.01,
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [0, 0.01, 0],
      axis: [0, 0, 1],
      weight: s * 1.25,
      freq: 12,
    })),
    ...mirrored((s) => ({
      geo: tubeGeo(
        [
          [s * 0.02, 0.012, 0.016],
          [s * 0.095, 0.005, 0.03],
          [s * 0.175, -0.035, 0.005],
        ],
        0.0045,
        0.002,
        { tubular: 4, radial: 5 }
      ),
      color: '#2e2722',
      part: s > 0 ? PART.wingL : PART.wingR,
      pivot: [0, 0.01, 0],
      axis: [0, 0, 1],
      weight: s * 1.25,
      freq: 12,
    })),
  ];
  return finishSpecies(parts, { x: 0.018, y: 0.012, z: 0.082, radius: 0.007 }, lod, 0.7);
}

export const SPECIES: Readonly<Record<SpeciesId, SpeciesDefinition>> = {
  gull: { id: 'gull', label: 'Kelp gull', animation: 'flap', build: buildGull },
  penguin: { id: 'penguin', label: 'African penguin', animation: 'parts', build: buildPenguin },
  fish: { id: 'fish', label: 'Shoal fish', animation: 'spine', build: buildFish },
  dolphin: { id: 'dolphin', label: 'Bottlenose dolphin', animation: 'spine', build: buildDolphin },
  whale: { id: 'whale', label: 'Southern right whale', animation: 'spine', build: buildWhale },
  gemsbok: { id: 'gemsbok', label: 'Gemsbok', animation: 'parts', build: buildGemsbok },
  meerkat: { id: 'meerkat', label: 'Meerkat', animation: 'parts', build: buildMeerkat },
  vulture: { id: 'vulture', label: 'Cape vulture', animation: 'flap', build: buildVulture },
  butterfly: { id: 'butterfly', label: 'Butterfly', animation: 'flap', build: buildButterfly },
  bat: { id: 'bat', label: 'Bat', animation: 'flap', build: buildBat },
};

export const SPECIES_IDS = Object.keys(SPECIES) as SpeciesId[];

const buildCache = new Map<string, SpeciesBuild>();

/** Build (once) and share the geometry for a species at the requested LOD. */
export function getSpeciesBuild(id: SpeciesId, lod: SpeciesLod = 0): SpeciesBuild {
  const key = `${id}:${lod}`;
  let build = buildCache.get(key);
  if (!build) {
    build = SPECIES[id].build(lod);
    buildCache.set(key, build);
  }
  return build;
}
