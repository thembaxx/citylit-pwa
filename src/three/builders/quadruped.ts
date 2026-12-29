import * as THREE from 'three';
import {
  buildLoftedBody,
  buildSculptedBlade,
  hexToRgbNorm,
  mixRgb,
  smoothstep01,
  type AnimalColorSampler,
  type AnimalSection,
  type LoftMeshData,
} from '../../lib/animalLoft.ts';
import { gaitPose } from '../../lib/gait.ts';
import { taperedTube, type TubePoint } from '../../lib/tubeMath.ts';
import { add, M, MWood, mergeByMaterial } from './primitives';

function naturalMat(c: string, r: number, bumpScale: number): THREE.MeshStandardMaterial {
  const mat = MWood(c, r, bumpScale);
  mat.userData.naturalSurface = true;
  return mat;
}

/**
 * Pixar-craft anatomy-driven quadruped builder.
 *
 * Every quadruped (gemsbok, impala, kudu, zebra, buffalo, generic) is sculpted
 * as:
 *  - a single seamless lofted torso -> withers -> arched neck skin with baked
 *    per-vertex coat markings (countershading, gemsbok flank stripe & mask,
 *    zebra striping, kudu flank chevrons) — zero protruding marking boxes;
 *  - a sculpted skull -> muzzle head pivot with glossy inset eyes + glints,
 *    species horns, and independently pivoting leaf ears;
 *  - four two-segment articulated legs (shoulder/hip + knee/hock + hoof strictly
 *    grounded at y = 0) driven by the stance/swing walk gait;
 *  - a separate weighted tail pivot with follow-through swish.
 */

const K = 0.44;

export type QuadrupedSpecies = 'generic' | 'gemsbok' | 'impala' | 'kudu' | 'zebra' | 'buffalo';
export type HornStyle = 'none' | 'spear' | 'lyre' | 'spiral' | 'boss';

interface Profile {
  readonly coat: string;
  readonly belly: string;
  readonly accent: string;
  readonly hoof: string;
  readonly len: number;
  readonly bulk: number;
  readonly neck: number;
  readonly head: number;
  readonly horns: HornStyle;
  readonly hornLen: number;
  readonly ears: 'pointed' | 'wide' | 'round';
  readonly mane: boolean;
  readonly markings: 'none' | 'gemsbok' | 'impala' | 'zebra' | 'buffalo' | 'kudu';
}

const PROFILES: Record<QuadrupedSpecies, Profile> = {
  generic: {
    coat: '#8a7a63',
    belly: '#c9bda6',
    accent: '#3a3028',
    hoof: '#241f1b',
    len: 1,
    bulk: 1,
    neck: 1,
    head: 1,
    horns: 'none',
    hornLen: 1,
    ears: 'pointed',
    mane: false,
    markings: 'none',
  },
  gemsbok: {
    coat: '#c4ac8d',
    belly: '#f1ebdd',
    accent: '#1d1a1c',
    hoof: '#1b1719',
    len: 1.02,
    bulk: 0.94,
    neck: 1.06,
    head: 1,
    horns: 'spear',
    hornLen: 1,
    ears: 'pointed',
    mane: false,
    markings: 'gemsbok',
  },
  impala: {
    coat: '#b57b42',
    belly: '#f1e4c9',
    accent: '#2b211a',
    hoof: '#241c16',
    len: 0.95,
    bulk: 0.88,
    neck: 0.96,
    head: 0.95,
    horns: 'lyre',
    hornLen: 1,
    ears: 'pointed',
    mane: false,
    markings: 'impala',
  },
  kudu: {
    coat: '#8c7a66',
    belly: '#d5cab6',
    accent: '#e2d8c5',
    hoof: '#241d18',
    len: 1.04,
    bulk: 0.92,
    neck: 1.04,
    head: 1,
    horns: 'spiral',
    hornLen: 1,
    ears: 'wide',
    mane: false,
    markings: 'kudu',
  },
  zebra: {
    coat: '#ece6da',
    belly: '#f5f1e8',
    accent: '#211f26',
    hoof: '#1c1a1e',
    len: 1,
    bulk: 1.02,
    neck: 1.08,
    head: 1.08,
    horns: 'none',
    hornLen: 1,
    ears: 'pointed',
    mane: true,
    markings: 'zebra',
  },
  buffalo: {
    coat: '#3f3831',
    belly: '#4e453d',
    accent: '#211c19',
    hoof: '#181514',
    len: 0.98,
    bulk: 1.14,
    neck: 0.94,
    head: 1.08,
    horns: 'boss',
    hornLen: 1,
    ears: 'round',
    mane: false,
    markings: 'buffalo',
  },
};

export function loftDataToGeometry(data: LoftMeshData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

const coatMatCache = new Map<string, THREE.MeshPhysicalMaterial>();

export function getVertexCoatMaterial(
  key: string,
  roughness = 0.84,
  sheen = 0.28,
  clearcoat = 0
): THREE.MeshPhysicalMaterial {
  const fullKey = `vc_${key}_${roughness.toFixed(2)}_${sheen.toFixed(2)}_${clearcoat.toFixed(2)}`;
  const cached = coatMatCache.get(fullKey);
  if (cached) return cached;
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness,
    metalness: 0.0,
    sheen,
    sheenRoughness: 0.72,
    clearcoat,
    clearcoatRoughness: clearcoat > 0 ? 0.18 : 0.6,
  });
  mat.userData.naturalSurface = true;
  mat.userData.sharedResource = true;
  coatMatCache.set(fullKey, mat);
  return mat;
}

interface PutSpec {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

function put(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  s: PutSpec = {}
): THREE.Mesh {
  const mesh = add(parent, geo, mat);
  mesh.position.set((s.x ?? 0) * K, (s.y ?? 0) * K, (s.z ?? 0) * K);
  mesh.rotation.set(s.rx ?? 0, s.ry ?? 0, s.rz ?? 0);
  mesh.scale.set((s.sx ?? 1) * K, (s.sy ?? 1) * K, (s.sz ?? 1) * K);
  return mesh;
}

const quadGeoCache = new Map<string, THREE.BufferGeometry>();

function cachedQuadGeo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = quadGeoCache.get(key);
  if (!geo) {
    geo = create();
    geo.userData.sharedResource = true;
    quadGeoCache.set(key, geo);
  }
  return geo;
}

const sphere = (r: number, w = 12, h = 9): THREE.BufferGeometry =>
  cachedQuadGeo(`sph_${r.toFixed(4)}_${w}_${h}`, () => new THREE.SphereGeometry(r, w, h));

interface TubeSpec {
  readonly radial?: number;
  readonly tubular?: number;
  readonly waist?: number;
}

function tube(
  parent: THREE.Object3D,
  mat: THREE.Material,
  cacheKey: string,
  points: readonly TubePoint[],
  r0: number,
  r1: number,
  spec: TubeSpec = {}
): THREE.Mesh | null {
  let geo = quadGeoCache.get(cacheKey);
  if (!geo) {
    const scaled = new Array<TubePoint>(points.length);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      scaled[i] = { x: p.x * K, y: p.y * K, z: p.z * K };
    }
    const data = taperedTube(scaled, {
      radiusStart: r0 * K,
      radiusEnd: r1 * K,
      radialSegments: spec.radial ?? 8,
      tubularSegments: spec.tubular ?? 8,
      waist: spec.waist ?? 1,
    });
    if (!data) return null;
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geo.computeBoundingSphere();
    geo.userData.sharedResource = true;
    quadGeoCache.set(cacheKey, geo);
  }
  return add(parent, geo, mat);
}

const v3 = (x: number, y: number, z: number): TubePoint => ({ x, y, z });

/* ------------------------------------------------------------------ */
/* Horns                                                               */
/* ------------------------------------------------------------------ */

function buildHorns(
  head: THREE.Group,
  species: QuadrupedSpecies,
  style: HornStyle,
  len: number,
  mat: THREE.Material
): void {
  if (style === 'none') return;
  for (const s of [-1, 1]) {
    const key = `horn_${species}_${s}_${len.toFixed(3)}`;
    if (style === 'spear') {
      tube(
        head,
        mat,
        key,
        [
          v3(0.015, 0.088, s * 0.032),
          v3(-0.01, 0.34 * len, s * 0.068 * len),
          v3(-0.085, 0.6 * len, s * 0.105 * len),
          v3(-0.175, 0.82 * len, s * 0.135 * len),
        ],
        0.027,
        0.005,
        { radial: 7, tubular: 11 }
      );
    } else if (style === 'lyre') {
      tube(
        head,
        mat,
        key,
        [
          v3(0.015, 0.088, s * 0.03),
          v3(-0.02, 0.2 * len, s * 0.1 * len),
          v3(0.02, 0.31 * len, s * 0.145 * len),
          v3(0.09, 0.4 * len, s * 0.12 * len),
        ],
        0.024,
        0.005,
        { radial: 6, tubular: 9 }
      );
    } else if (style === 'spiral') {
      const pts: TubePoint[] = [];
      const turns = 2.4;
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const a = t * Math.PI * 2 * turns;
        const spread = 0.06 + t * 0.09;
        pts.push(
          v3(
            0.01 - 0.13 * t + Math.sin(a) * spread * 0.5,
            0.08 + 0.92 * len * t,
            s * (0.035 + Math.cos(a) * spread)
          )
        );
      }
      tube(head, mat, key, pts, 0.026, 0.005, { radial: 6, tubular: 14 });
    } else {
      tube(
        head,
        mat,
        key,
        [
          v3(0.0, 0.06, s * 0.035),
          v3(-0.02, 0.08, s * 0.14 * len),
          v3(-0.04, 0.13, s * 0.24 * len),
          v3(-0.06, 0.24, s * 0.25 * len),
          v3(-0.05, 0.32, s * 0.19 * len),
        ],
        0.046,
        0.011,
        { radial: 7, tubular: 10, waist: 1.05 }
      );
    }
  }
}

/* ------------------------------------------------------------------ */
/* Vertex-Baked Color Samplers                                         */
/* ------------------------------------------------------------------ */

function bodyColorSampler(profile: Profile, coatHex: string): AnimalColorSampler {
  const coat = hexToRgbNorm(coatHex);
  const belly = hexToRgbNorm(profile.belly);
  const accent = hexToRgbNorm(profile.accent);

  return (u, sinUp) => {
    let col: [number, number, number] = [...coat];

    // Universal countershading: warm highlight along spine, pale tucked underside.
    const bellyMask = smoothstep01(-0.14, -0.62, sinUp);
    col = mixRgb(col, belly, bellyMask * 0.85);

    if (profile.markings === 'gemsbok') {
      // Iconic black lateral flank band separating tan back from cream belly
      const bandTop = smoothstep01(-0.06, -0.14, sinUp);
      const bandBot = 1 - smoothstep01(-0.33, -0.42, sinUp);
      const along = smoothstep01(0.14, 0.24, u) * (1 - smoothstep01(0.68, 0.78, u));
      const flankStripe = bandTop * bandBot * along;
      col = mixRgb(col, accent, flankStripe * 0.92);

      // Black spinal stripe + dark chest brisket trim
      const spineStripe = smoothstep01(0.84, 0.95, sinUp) * smoothstep01(0.08, 0.16, u);
      const brisket =
        smoothstep01(0.55, 0.68, u) *
        (1 - smoothstep01(0.75, 0.84, u)) *
        smoothstep01(-0.2, -0.75, sinUp);
      col = mixRgb(col, accent, Math.min(1, spineStripe * 0.88 + brisket * 0.85));
    } else if (profile.markings === 'impala') {
      // Rich rufous top with golden tan flank transition band & dark tail-base shadow
      const sideBand = smoothstep01(-0.12, 0.12, sinUp) * (1 - smoothstep01(0.28, 0.52, sinUp));
      col = mixRgb(col, mixRgb(coat, belly, 0.42), sideBand * 0.55);
      const dorsal = smoothstep01(0.86, 0.96, sinUp) * (1 - smoothstep01(0.65, 0.85, u));
      col = mixRgb(col, accent, dorsal * 0.52);
    } else if (profile.markings === 'kudu') {
      // Pale dorsal crest with delicate vertical cream flank chevrons
      const flankZone = smoothstep01(-0.35, 0.05, sinUp) * (1 - smoothstep01(0.6, 0.88, sinUp));
      const midZone = smoothstep01(0.18, 0.28, u) * (1 - smoothstep01(0.62, 0.72, u));
      const wave = Math.sin(u * Math.PI * 26);
      const stripe = smoothstep01(0.76, 0.92, wave) * flankZone * midZone;
      col = mixRgb(col, accent, stripe * 0.88);
      const dorsal = smoothstep01(0.88, 0.97, sinUp);
      col = mixRgb(col, accent, dorsal * 0.55);
    } else if (profile.markings === 'zebra') {
      // Bold wrap-around black & warm-ivory stripes softening under belly
      const flankVisibility = smoothstep01(-0.55, -0.22, sinUp);
      const phase = u * Math.PI * 19 + (1 - Math.abs(sinUp)) * 0.55;
      const stripe = smoothstep01(0.05, 0.32, Math.sin(phase)) * flankVisibility;
      col = mixRgb(col, accent, stripe * 0.94);
    } else if (profile.markings === 'buffalo') {
      // Rugged darker shoulders and slate mud underbelly
      const shoulderDark = smoothstep01(0.35, 0.75, u) * smoothstep01(-0.2, 0.65, sinUp);
      col = mixRgb(col, accent, shoulderDark * 0.35);
    }

    return col;
  };
}

function headColorSampler(profile: Profile, coatHex: string): AnimalColorSampler {
  const coat = hexToRgbNorm(coatHex);
  const belly = hexToRgbNorm(profile.belly);
  const accent = hexToRgbNorm(profile.accent);

  return (u, sinUp, cosSide) => {
    let col: [number, number, number] = [...coat];
    const chin = smoothstep01(-0.25, -0.68, sinUp);
    col = mixRgb(col, belly, chin * 0.85);

    if (profile.markings === 'gemsbok') {
      // Iconic black cheek/muzzle mask bisected by crisp white frontal blaze
      const topCenter = smoothstep01(0.45, 0.72, sinUp) * smoothstep01(0.28, 0.92, u);
      const sideCheek =
        (1 - topCenter) * smoothstep01(0.24, 0.65, u) * smoothstep01(-0.3, 0.45, sinUp);
      const noseBand = smoothstep01(0.75, 0.94, u);
      col = mixRgb(col, accent, Math.min(1, sideCheek * 0.92 + noseBand * 0.9));
      col = mixRgb(col, belly, topCenter * (1 - noseBand) * 0.95);
    } else if (profile.markings === 'impala') {
      const bridge = smoothstep01(0.5, 0.85, sinUp) * smoothstep01(0.45, 0.9, u);
      col = mixRgb(col, accent, bridge * 0.75);
    } else if (profile.markings === 'zebra') {
      const stripe = smoothstep01(0.2, 0.55, Math.sin(u * Math.PI * 12 + Math.abs(cosSide) * 0.6));
      const muzzle = smoothstep01(0.74, 0.95, u);
      col = mixRgb(col, accent, stripe * (1 - muzzle) * 0.9 + muzzle * 0.85);
    } else if (profile.markings === 'buffalo') {
      const muzzle = smoothstep01(0.62, 0.95, u);
      col = mixRgb(col, accent, muzzle * 0.85);
    }

    return col;
  };
}

/* ------------------------------------------------------------------ */
/* Sculpted Head + Independent Ear Pivots                            */
/* ------------------------------------------------------------------ */

function buildHead(
  species: QuadrupedSpecies,
  profile: Profile,
  coatHex: string,
  head: THREE.Group,
  coatMat: THREE.Material
): { earL: THREE.Group; earR: THREE.Group } {
  const belly = naturalMat(profile.belly, 0.82, 0.018);
  const accent = M(profile.accent, 0.72);
  const glint = M('#fffdf7', 0.2);
  const hornMat = naturalMat(profile.markings === 'gemsbok' ? '#2c2724' : '#332e28', 0.58, 0.025);
  const h = profile.head;
  const variantKey = `${species}_${coatHex}`;

  const headGeo = cachedQuadGeo(`head_${variantKey}`, () => {
    const headSections: AnimalSection[] = [
      {
        x: -0.05 * h,
        y: 0.0,
        z: 0,
        rx: 0.068 * h,
        ryTop: 0.068 * h,
        ryBottom: 0.056 * h,
        ridge: 1.05,
      },
      {
        x: 0.035 * h,
        y: 0.014 * h,
        z: 0,
        rx: 0.098 * h,
        ryTop: 0.108 * h,
        ryBottom: 0.092 * h,
        ridge: 1.1,
      },
      {
        x: 0.125 * h,
        y: -0.01 * h,
        z: 0,
        rx: 0.072 * h,
        ryTop: 0.076 * h,
        ryBottom: 0.078 * h,
        ridge: 1.12,
      },
      {
        x: 0.23 * h,
        y: -0.032 * h,
        z: 0,
        rx: 0.05 * h,
        ryTop: 0.05 * h,
        ryBottom: 0.054 * h,
        ridge: 1.08,
      },
      {
        x: 0.315 * h,
        y: -0.048 * h,
        z: 0,
        rx: 0.036 * h,
        ryTop: 0.034 * h,
        ryBottom: 0.038 * h,
        ridge: 1.0,
      },
    ].map((s) => ({
      x: s.x * K,
      y: s.y * K,
      z: s.z * K,
      rx: s.rx * K,
      ryTop: s.ryTop * K,
      ryBottom: s.ryBottom * K,
      ridge: s.ridge,
    }));

    return loftDataToGeometry(
      buildLoftedBody(headSections, {
        spineSegments: 14,
        radialSegments: 14,
        closed: true,
        capDomeStart: 0.32,
        capDomeEnd: 0.42,
        colorAt: headColorSampler(profile, coatHex),
      })
    );
  });
  add(head, headGeo, coatMat);

  // Subtle glossy dark nose tip + chin/muzzle rim
  put(head, sphere(0.031 * h, 10, 8), accent, {
    x: 0.32 * h,
    y: -0.049 * h,
    z: 0,
    sx: 0.88,
    sy: 0.78,
    sz: 0.94,
  });
  put(head, sphere(0.022 * h, 8, 6), belly, {
    x: 0.292 * h,
    y: -0.068 * h,
    z: 0,
    sx: 1.05,
    sy: 0.52,
    sz: 0.84,
  });

  // Inset eyes + catchlights + subtle brow
  const eyeBallGeo = sphere(0.024 * h, 9, 7);
  const eyeGlintGeo = sphere(0.0088 * h, 6, 5);
  const eyeBallMat = M('#100e0d', 0.42);
  for (const s of [-1, 1]) {
    put(head, eyeBallGeo, eyeBallMat, {
      x: 0.088 * h,
      y: 0.028 * h,
      z: s * 0.074 * h,
    });
    put(head, eyeGlintGeo, glint, {
      x: 0.097 * h,
      y: 0.036 * h,
      z: s * 0.086 * h,
    });
  }

  // Sculpted leaf-blade ears on independent pivots
  const earLen = profile.ears === 'wide' ? 0.165 : profile.ears === 'round' ? 0.13 : 0.155;
  const earGeo = cachedQuadGeo(`ear_${variantKey}`, () => {
    const earCoatRgb = hexToRgbNorm(coatHex);
    const earData = buildSculptedBlade(
      [
        { span: 0, sweep: 0, camber: 0, halfChord: 0.016 * K, halfThick: 0.01 * K },
        {
          span: earLen * 0.42 * K,
          sweep: 0.012 * K,
          camber: 0.01 * K,
          halfChord: 0.042 * K,
          halfThick: 0.009 * K,
        },
        {
          span: earLen * 0.78 * K,
          sweep: 0.005 * K,
          camber: 0.006 * K,
          halfChord: 0.03 * K,
          halfThick: 0.006 * K,
        },
        {
          span: earLen * K,
          sweep: -0.006 * K,
          camber: 0,
          halfChord: 0.008 * K,
          halfThick: 0.003 * K,
        },
      ],
      {
        axis: 'x',
        spanSegments: 8,
        radialSegments: 8,
        baseRgb: earCoatRgb,
        tipRgb: profile.markings === 'impala' ? hexToRgbNorm(profile.accent) : earCoatRgb,
      }
    );
    return loftDataToGeometry(earData);
  });
  const earInnerGeo = sphere(0.025 * K, 7, 5);
  const earL = new THREE.Group();
  const earR = new THREE.Group();
  for (const s of [-1, 1]) {
    const ep = s > 0 ? earL : earR;
    ep.position.set(-0.012 * K, 0.068 * K, s * 0.064 * K);
    const blade = add(ep, earGeo, coatMat);
    blade.rotation.set(s * 0.25, -s * 0.42, 0.95);
    const inner = add(ep, earInnerGeo, belly, 0.01 * K, 0.045 * K, s * 0.018 * K);
    inner.scale.set(0.32, 1.35, 0.55);
    inner.rotation.set(s * 0.25, -s * 0.42, 0.95);
    head.add(ep);
  }

  buildHorns(head, species, profile.horns, profile.hornLen * h, hornMat);
  // Collapse symmetric non-vertex-colored parts (eyes, glints, horns) into one draw call per material.
  mergeByMaterial(head);
  return { earL, earR };
}

/* ------------------------------------------------------------------ */
/* Sculpted Two-Segment Articulated Limb Builder                       */
/* ------------------------------------------------------------------ */

function buildArticulatedLimb(
  parent: THREE.Group,
  species: QuadrupedSpecies,
  profile: Profile,
  coatHex: string,
  coatMat: THREE.Material,
  hoofMat: THREE.Material,
  isFront: boolean,
  x: number,
  z: number
): { hip: THREE.Group; knee: THREE.Group } {
  const hipY = isFront ? 0.56 : 0.57;
  const kneeY = isFront ? 0.3 : 0.31;
  const hip = new THREE.Group();
  hip.position.set(x * K, hipY * K, z * K);
  parent.add(hip);

  const upperDy = kneeY - hipY;
  const upperForward = isFront ? 0.028 : 0.045;
  const limbKey = `${species}_${coatHex}_${isFront ? 'f' : 'r'}`;

  const upperGeo = cachedQuadGeo(`limb_up_${limbKey}`, () => {
    const coatRgb = hexToRgbNorm(coatHex);
    const accentRgb = hexToRgbNorm(profile.accent);
    const bellyRgb = hexToRgbNorm(profile.belly);
    const legGarterCol =
      profile.markings === 'gemsbok' ||
      profile.markings === 'impala' ||
      profile.markings === 'zebra'
        ? accentRgb
        : profile.markings === 'kudu'
          ? bellyRgb
          : coatRgb;
    const upperSections: AnimalSection[] = [
      {
        x: 0,
        y: 0.02 * K,
        z: 0,
        rx: (isFront ? 0.072 : 0.088) * K,
        ryTop: (isFront ? 0.085 : 0.1) * K,
        ryBottom: (isFront ? 0.085 : 0.1) * K,
      },
      {
        x: upperForward * 0.55 * K,
        y: upperDy * 0.5 * K,
        z: 0,
        rx: 0.052 * K,
        ryTop: 0.056 * K,
        ryBottom: 0.056 * K,
      },
      {
        x: upperForward * K,
        y: upperDy * K,
        z: 0,
        rx: 0.041 * K,
        ryTop: 0.042 * K,
        ryBottom: 0.042 * K,
      },
    ];
    return loftDataToGeometry(
      buildLoftedBody(upperSections, {
        spineSegments: 8,
        radialSegments: 10,
        upHint: [1, 0, 0],
        closed: true,
        capDomeStart: 0.45,
        capDomeEnd: 0.35,
        colorAt: (u) => {
          if (profile.markings === 'gemsbok' && u > 0.58) {
            return mixRgb(coatRgb, legGarterCol, smoothstep01(0.58, 0.72, u));
          }
          if (profile.markings === 'zebra') {
            const zBand = smoothstep01(0.15, 0.55, Math.sin(u * Math.PI * 6));
            return mixRgb(coatRgb, accentRgb, zBand * 0.85);
          }
          return coatRgb;
        },
      })
    );
  });
  add(hip, upperGeo, coatMat);

  const knee = new THREE.Group();
  knee.position.set(upperForward * K, upperDy * K, 0);
  hip.add(knee);

  const cannonBottom = -kneeY + 0.068;
  const lowerGeo = cachedQuadGeo(`limb_lo_${limbKey}`, () => {
    const coatRgb = hexToRgbNorm(coatHex);
    const accentRgb = hexToRgbNorm(profile.accent);
    const bellyRgb = hexToRgbNorm(profile.belly);
    const legGarterCol =
      profile.markings === 'gemsbok' ||
      profile.markings === 'impala' ||
      profile.markings === 'zebra'
        ? accentRgb
        : profile.markings === 'kudu'
          ? bellyRgb
          : coatRgb;
    const lowerSections: AnimalSection[] = [
      { x: 0, y: 0.015 * K, z: 0, rx: 0.04 * K, ryTop: 0.041 * K, ryBottom: 0.041 * K },
      {
        x: -0.012 * K,
        y: cannonBottom * 0.55 * K,
        z: 0,
        rx: 0.028 * K,
        ryTop: 0.03 * K,
        ryBottom: 0.03 * K,
      },
      {
        x: -0.014 * K,
        y: cannonBottom * K,
        z: 0,
        rx: 0.026 * K,
        ryTop: 0.027 * K,
        ryBottom: 0.027 * K,
      },
    ];
    return loftDataToGeometry(
      buildLoftedBody(lowerSections, {
        spineSegments: 7,
        radialSegments: 9,
        upHint: [1, 0, 0],
        closed: true,
        capDomeStart: 0.35,
        capDomeEnd: 0.25,
        colorAt: (u) => {
          if (profile.markings === 'gemsbok' || profile.markings === 'impala') {
            const whiteLower = smoothstep01(0.35, 0.55, u);
            return mixRgb(legGarterCol, bellyRgb, whiteLower * 0.9);
          }
          if (profile.markings === 'kudu') {
            return mixRgb(coatRgb, bellyRgb, smoothstep01(0.2, 0.5, u) * 0.8);
          }
          if (profile.markings === 'zebra') {
            const zBand = smoothstep01(0.2, 0.55, Math.sin(u * Math.PI * 5));
            return mixRgb(coatRgb, accentRgb, zBand * 0.78);
          }
          return coatRgb;
        },
      })
    );
  });
  add(knee, lowerGeo, coatMat);

  // Fetlock joint articulation above pastern + hoof planted flush at animal local y = 0
  put(knee, sphere(0.028, 7, 5), coatMat, {
    x: -0.013,
    y: -kneeY + 0.072,
    z: 0,
    sx: 0.95,
    sy: 0.92,
    sz: 0.95,
  });
  tube(
    knee,
    hoofMat,
    `hoof_${isFront ? 'f' : 'r'}`,
    [v3(-0.014, -kneeY + 0.072, 0), v3(-0.01, -kneeY + 0.03, 0), v3(-0.006, -kneeY, 0)],
    0.028,
    0.034,
    { radial: 7, tubular: 3 }
  );

  mergeByMaterial(knee);

  return { hip, knee };
}

/* ------------------------------------------------------------------ */
/* Main Assembly                                                       */
/* ------------------------------------------------------------------ */

export interface QuadrupedBuild {
  readonly group: THREE.Group;
  readonly height: number;
  readonly length: number;
}

export function buildQuadruped(
  species: QuadrupedSpecies = 'generic',
  colour?: string
): QuadrupedBuild {
  const profile = PROFILES[species] ?? PROFILES.generic;
  const coatHex = colour ?? profile.coat;
  const group = new THREE.Group();
  group.name = `quadruped:${species}`;

  const coatMat = getVertexCoatMaterial(`${species}_${coatHex}`, 0.85, 0.26, 0);
  const accent = M(profile.accent, 0.74);
  const hoof = naturalMat(profile.hoof, 0.48, 0.02);
  const len = profile.len;
  const bulk = profile.bulk;
  const neckTop = 0.88 + 0.06 * (profile.neck - 1);

  const body = new THREE.Group();
  body.name = 'quadruped:body';
  group.add(body);

  const variantKey = `${species}_${coatHex}`;
  const bodyGeo = cachedQuadGeo(`body_${variantKey}`, () => {
    const spineSections: AnimalSection[] = [
      { x: -0.43 * len, y: 0.61, z: 0, rx: 0.14 * bulk, ryTop: 0.11, ryBottom: 0.12, ridge: 1.0 },
      { x: -0.29 * len, y: 0.62, z: 0, rx: 0.21 * bulk, ryTop: 0.15, ryBottom: 0.19, ridge: 1.05 },
      { x: -0.06 * len, y: 0.59, z: 0, rx: 0.225 * bulk, ryTop: 0.16, ryBottom: 0.24, ridge: 1.06 },
      { x: 0.19 * len, y: 0.61, z: 0, rx: 0.215 * bulk, ryTop: 0.195, ryBottom: 0.23, ridge: 1.16 },
      { x: 0.34 * len, y: 0.67, z: 0, rx: 0.145 * bulk, ryTop: 0.135, ryBottom: 0.15, ridge: 1.14 },
      { x: 0.45 * len, y: 0.78, z: 0, rx: 0.105 * bulk, ryTop: 0.11, ryBottom: 0.125, ridge: 1.12 },
      {
        x: 0.54 * len,
        y: neckTop,
        z: 0,
        rx: 0.072 * bulk,
        ryTop: 0.082,
        ryBottom: 0.085,
        ridge: 1.05,
      },
    ].map((s) => ({
      x: s.x * K,
      y: s.y * K,
      z: s.z * K,
      rx: s.rx * K,
      ryTop: s.ryTop * K,
      ryBottom: s.ryBottom * K,
      ridge: s.ridge,
    }));

    return loftDataToGeometry(
      buildLoftedBody(spineSections, {
        spineSegments: 22,
        radialSegments: 16,
        closed: true,
        capDomeStart: 0.45,
        capDomeEnd: 0.28,
        colorAt: bodyColorSampler(profile, coatHex),
      })
    );
  });
  add(body, bodyGeo, coatMat);

  if (profile.mane) {
    const maneGeo = cachedQuadGeo(`mane_${species}`, () =>
      loftDataToGeometry(
        buildSculptedBlade(
          [
            {
              span: 0.32 * len * K,
              sweep: 0,
              camber: 0.76 * K,
              halfChord: 0.016 * K,
              halfThick: 0.015 * K,
            },
            {
              span: 0.43 * len * K,
              sweep: 0,
              camber: 0.87 * K,
              halfChord: 0.02 * K,
              halfThick: 0.032 * K,
            },
            {
              span: 0.54 * len * K,
              sweep: 0,
              camber: (neckTop + 0.07) * K,
              halfChord: 0.014 * K,
              halfThick: 0.026 * K,
            },
          ],
          {
            axis: 'x',
            spanSegments: 8,
            radialSegments: 8,
            baseRgb: hexToRgbNorm(profile.accent),
            tipRgb: hexToRgbNorm(profile.accent),
          }
        )
      )
    );
    add(body, maneGeo, accent);
  }

  // Head + ears pivot
  const head = new THREE.Group();
  head.name = 'quadruped:head';
  head.position.set(0.55 * len * K, neckTop * K, 0);
  body.add(head);
  const { earL, earR } = buildHead(species, profile, coatHex, head, coatMat);

  // Articulated legs: FL, FR, BL, BR matching gait.ts LEG_OFFSETS order!
  const legZ = 0.115 * bulk;
  const frontX = 0.24 * len;
  const rearX = -0.29 * len;
  const fl = buildArticulatedLimb(
    group,
    species,
    profile,
    coatHex,
    coatMat,
    hoof,
    true,
    frontX,
    legZ
  );
  const fr = buildArticulatedLimb(
    group,
    species,
    profile,
    coatHex,
    coatMat,
    hoof,
    true,
    frontX,
    -legZ
  );
  const bl = buildArticulatedLimb(
    group,
    species,
    profile,
    coatHex,
    coatMat,
    hoof,
    false,
    rearX,
    legZ
  );
  const br = buildArticulatedLimb(
    group,
    species,
    profile,
    coatHex,
    coatMat,
    hoof,
    false,
    rearX,
    -legZ
  );
  const limbs = [fl, fr, bl, br];

  // Tail pivot mounted on body croup
  const tail = new THREE.Group();
  tail.name = 'quadruped:tail';
  tail.position.set(-0.44 * len * K, 0.69 * K, 0);
  body.add(tail);
  const tailMat = M(coatHex, 0.85);
  tube(
    tail,
    tailMat,
    'quad_tail',
    [v3(0, 0, 0), v3(-0.045, -0.15, 0), v3(-0.075, -0.29, 0.01)],
    0.026,
    0.01,
    { radial: 6, tubular: 5 }
  );
  put(tail, sphere(0.036, 8, 6), accent, {
    x: -0.08,
    y: -0.328,
    z: 0.01,
    sx: 0.84,
    sy: 1.72,
    sz: 0.84,
  });
  put(tail, sphere(0.024, 7, 5), accent, {
    x: -0.085,
    y: -0.375,
    z: 0.011,
    sx: 0.68,
    sy: 1.35,
    sz: 0.68,
  });
  mergeByMaterial(tail);

  const headRestX = head.rotation.x;
  const tailRestX = tail.rotation.x;
  const bodyRestY = body.position.y;
  const earLRestZ = earL.rotation.z;
  const earRRestZ = earR.rotation.z;
  const GAIT_SPEED = 0.85;

  group.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    const gait = gaitPose('walk', t * 0.45, frozen ? 0 : GAIT_SPEED, {
      duty: 0.62,
      heave: 0.012,
      pitch: 0.028,
    });
    const breath = Math.sin(t * 1.15) * 0.011;
    body.scale.set(1 + breath * 0.4, 1 + breath * 0.6, 1 + breath);
    body.position.y = bodyRestY + gait.heave;
    body.rotation.x = gait.roll;
    body.rotation.z = -gait.pitch;

    // Articulated leg stride + knee/hock fold (legs move along local +/-X in quadruped space!)
    for (let i = 0; i < 4; i++) {
      const stride = frozen ? 0 : gait.strides[i];
      const lift = frozen ? 0 : gait.lifts[i];
      limbs[i].hip.rotation.z = stride * 0.24;
      // Front knees flex backward (-); rear hocks flex forward (+)
      limbs[i].knee.rotation.z = (i < 2 ? -1 : 0.7) * lift * 0.38;
    }

    // Counterbalanced head nod + curious scanning gaze
    const grazeDip = frozen ? 0 : Math.max(0, Math.sin(t * 0.22 - 0.6)) * 0.14;
    head.rotation.z = headRestX - gait.headCounter - grazeDip + Math.sin(t * 0.55) * 0.035;
    head.rotation.y = frozen ? 0 : Math.sin(t * 0.31) * 0.11;

    // Discrete asymmetrical ear flicks
    const cycleL = (((t * 0.27) % 1) + 1) % 1;
    const flickL = !frozen && cycleL < 0.12 ? Math.sin((cycleL / 0.12) * Math.PI) * 0.28 : 0;
    const cycleR = (((t * 0.27 + 0.57) % 1) + 1) % 1;
    const flickR = !frozen && cycleR < 0.12 ? Math.sin((cycleR / 0.12) * Math.PI) * 0.28 : 0;
    earL.rotation.z = earLRestZ + flickL;
    earR.rotation.z = earRRestZ - flickR;

    // Tail follow-through swish
    tail.rotation.z = tailRestX + Math.sin(t * 1.65) * 0.12 + gait.pitch * 0.4;
    tail.rotation.x = Math.sin(t * 1.13 + 0.8) * 0.18 - gait.roll * 0.5;
  };

  return { group, height: neckTop * K + 0.12 * K, length: 1.0 * len * K };
}
