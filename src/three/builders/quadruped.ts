import * as THREE from 'three';
import { gaitPose } from '../../lib/gait.ts';
import { add, CB, M, MBark, mergeByMaterial } from './primitives';
import { taperedTube, type TubePoint } from '../../lib/tubeMath.ts';

/**
 * Anatomy-driven quadruped builder.
 *
 * The previous animals were a body ellipsoid, four straight cylinders and a
 * box for a head. This module models the parts that actually make a large
 * mammal read as alive at diorama scale:
 *
 *  - a barrel with a shoulder mass, a rump mass and a tucked, paler belly
 *  - a tapered neck that springs from the withers instead of a stuck-on cone
 *  - a skull + muzzle + jaw + brow + inset eyes + ears, all on one head pivot
 *  - jointed legs (upper, knee/hock, cannon, fetlock, hoof) with the hoof
 *    exactly on y = 0 so nothing ever hovers
 *  - species horns built as tapered tubes along a real curve
 *  - a separate tail pivot for idle swish
 *
 * Every dimension is authored in "withers = 1.0" units and multiplied by
 * `K`, because callers overwrite `group.scale` to place the herd. Baking the
 * size into the geometry (rather than the group scale) keeps that contract.
 */

const K = 0.44;

export type QuadrupedSpecies = 'generic' | 'gemsbok' | 'impala' | 'kudu' | 'zebra' | 'buffalo';
export type HornStyle = 'none' | 'spear' | 'lyre' | 'spiral' | 'boss';

interface Profile {
  readonly coat: string;
  readonly belly: string;
  readonly accent: string;
  readonly hoof: string;
  /** Body length multiplier around the shoulder. */
  readonly len: number;
  /** Flank width multiplier. */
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
    coat: '#c2ab8c',
    belly: '#efe9db',
    accent: '#1e1b1c',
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
    coat: '#b07a43',
    belly: '#efe2c8',
    accent: '#2b211a',
    hoof: '#241c16',
    len: 0.94,
    bulk: 0.88,
    neck: 0.94,
    head: 0.94,
    horns: 'lyre',
    hornLen: 1,
    ears: 'pointed',
    mane: false,
    markings: 'impala',
  },
  kudu: {
    coat: '#8a7864',
    belly: '#cbbca4',
    accent: '#d9cfbc',
    hoof: '#241d18',
    len: 1.04,
    bulk: 0.92,
    neck: 1.02,
    head: 1,
    horns: 'spiral',
    hornLen: 1,
    ears: 'wide',
    mane: false,
    markings: 'kudu',
  },
  zebra: {
    coat: '#e6e1d6',
    belly: '#f4f0e7',
    accent: '#24222a',
    hoof: '#1c1a1e',
    len: 1,
    bulk: 1.02,
    neck: 1.1,
    head: 1.1,
    horns: 'none',
    hornLen: 1,
    ears: 'pointed',
    mane: true,
    markings: 'zebra',
  },
  buffalo: {
    coat: '#3f3831',
    belly: '#4a423a',
    accent: '#241f1b',
    hoof: '#181514',
    len: 0.98,
    bulk: 1.12,
    neck: 0.94,
    head: 1.08,
    horns: 'boss',
    hornLen: 1,
    ears: 'round',
    mane: false,
    markings: 'buffalo',
  },
};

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

/** Place a normalized-unit mesh at a normalized-unit location. */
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

const sphere = (r: number, w = 12, h = 9): THREE.SphereGeometry =>
  new THREE.SphereGeometry(r, w, h);

interface TubeSpec {
  readonly radial?: number;
  readonly tubular?: number;
  readonly waist?: number;
  readonly cap?: boolean;
}

/** Tapered organic tube from normalized-unit control points and radii. */
function tube(
  parent: THREE.Object3D,
  mat: THREE.Material,
  points: readonly TubePoint[],
  r0: number,
  r1: number,
  spec: TubeSpec = {}
): THREE.Mesh | null {
  const scaled = points.map((p) => ({ x: p.x * K, y: p.y * K, z: p.z * K }));
  const data = taperedTube(scaled, {
    radiusStart: r0 * K,
    radiusEnd: r1 * K,
    radialSegments: spec.radial ?? 8,
    tubularSegments: spec.tubular ?? 8,
    waist: spec.waist ?? 1,
  });
  if (!data) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geo.computeBoundingSphere();
  return add(parent, geo, mat);
}

const v3 = (x: number, y: number, z: number): TubePoint => ({ x, y, z });

/* ------------------------------------------------------------------ */
/* Horns */
/* ------------------------------------------------------------------ */

function buildHorns(head: THREE.Group, style: HornStyle, len: number, mat: THREE.Material): void {
  if (style === 'none') return;
  for (const s of [-1, 1]) {
    if (style === 'spear') {
      // Oryx horns: long, almost straight, swept back with a subtle recurve.
      tube(
        head,
        mat,
        [
          v3(0.02 * s + 0.01, 0.09, s * 0.032),
          v3(0.0, 0.34 * len, s * 0.07 * len),
          v3(-0.08, 0.6 * len, s * 0.105 * len),
          v3(-0.17, 0.82 * len, s * 0.135 * len),
        ],
        0.028,
        0.005,
        { radial: 7, tubular: 10 }
      );
    } else if (style === 'lyre') {
      tube(
        head,
        mat,
        [
          v3(0.015, 0.09, s * 0.03),
          v3(-0.02, 0.2 * len, s * 0.1 * len),
          v3(0.02, 0.31 * len, s * 0.145 * len),
          v3(0.09, 0.4 * len, s * 0.12 * len),
        ],
        0.025,
        0.005,
        { radial: 6, tubular: 9 }
      );
    } else if (style === 'spiral') {
      // Greater kudu: two and a half open twists up and back.
      const pts: TubePoint[] = [];
      const turns = 2.4;
      for (let i = 0; i <= 9; i++) {
        const t = i / 9;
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
      tube(head, mat, pts, 0.027, 0.005, { radial: 6, tubular: 14 });
    } else {
      // Cape buffalo: heavy boss that sweeps out, down, then hooks up.
      tube(
        head,
        mat,
        [
          v3(0.0, 0.06, s * 0.035),
          v3(-0.02, 0.08, s * 0.14 * len),
          v3(-0.04, 0.13, s * 0.24 * len),
          v3(-0.06, 0.24, s * 0.25 * len),
          v3(-0.05, 0.32, s * 0.19 * len),
        ],
        0.045,
        0.011,
        { radial: 7, tubular: 10, waist: 1.05 }
      );
    }
  }
}

/* ------------------------------------------------------------------ */
/* Head */
/* ------------------------------------------------------------------ */

function buildHead(profile: Profile, head: THREE.Group): void {
  const coat = MBark(profile.coat, 0.86, 0.02);
  const belly = MBark(profile.belly, 0.82, 0.018);
  const accent = M(profile.accent, 0.72);
  const glint = M('#fffdf7', 0.2);
  const horn = MBark(profile.markings === 'gemsbok' ? '#2c2724' : '#332e28', 0.62, 0.03);
  const h = profile.head;

  // Skull tapers into the muzzle: three overlapping masses read as one form.
  put(head, sphere(0.115, 14, 11), coat, { x: 0.015, y: 0.01, z: 0, sx: 1.22, sy: 1.0, sz: 0.9 });
  put(head, sphere(0.09, 12, 9), coat, { x: 0.075, y: -0.012, z: 0, sx: 1.0, sy: 0.86, sz: 0.86 });
  put(head, sphere(0.075, 12, 9), coat, { x: 0.135, y: -0.03, z: 0, sx: 1.05, sy: 0.78, sz: 0.8 });
  // Muzzle bridge.
  tube(head, coat, [v3(0.1, 0.015, 0), v3(0.21, 0.005, 0), v3(0.3, -0.035, 0)], 0.072, 0.05, {
    radial: 8,
    tubular: 6,
    waist: 0.94,
  });
  // Nose pad + nostril dimples.
  put(head, sphere(0.046, 12, 9), accent, {
    x: 0.315,
    y: -0.045,
    z: 0,
    sx: 0.9,
    sy: 0.78,
    sz: 0.95,
  });
  for (const s of [-1, 1]) {
    put(head, sphere(0.013, 6, 5), M('#120f0e', 0.9), { x: 0.338, y: -0.038, z: s * 0.021 });
  }
  // Lower jaw, slightly paler underside.
  put(head, CB(0.19, 0.052, 0.1, 0.022), belly, { x: 0.17, y: -0.088, z: 0, rx: 0.03 });
  // Cheek mass so the skull is not a bare sphere.
  for (const s of [-1, 1]) {
    put(head, sphere(0.062, 10, 8), coat, { x: 0.055, y: -0.03, z: s * 0.052, sy: 0.92, sz: 0.9 });
  }

  // Eyes sit in a socket: dark bead, then a brow ridge above and a glint.
  for (const s of [-1, 1]) {
    put(head, sphere(0.029, 9, 7), M('#100e0d', 0.5), { x: 0.088, y: 0.026, z: s * 0.073 });
    put(head, sphere(0.0105, 6, 5), glint, { x: 0.098, y: 0.036, z: s * 0.086 });
    put(head, sphere(0.038, 8, 6), coat, {
      x: 0.076,
      y: 0.062,
      z: s * 0.068,
      sx: 1.1,
      sy: 0.6,
      sz: 0.9,
    });
  }

  // Ears: real ears are thin blades with a conch; a flattened sphere + a
  // darker inner scoop reads far better than a cone.
  const earLen = profile.ears === 'wide' ? 1.5 : profile.ears === 'round' ? 1.15 : 1.35;
  const earOut = profile.ears === 'wide' ? 1.05 : 0.72;
  for (const s of [-1, 1]) {
    put(head, sphere(0.06, 10, 8), coat, {
      x: -0.025,
      y: 0.085,
      z: s * 0.082,
      rx: s * 0.22,
      ry: s * -0.25,
      rz: s * earOut * 0.5,
      sx: 0.42,
      sy: earLen,
      sz: 0.85,
    });
    put(head, sphere(0.042, 8, 6), belly, {
      x: -0.017,
      y: 0.082,
      z: s * 0.092,
      rx: s * 0.22,
      ry: s * -0.25,
      rz: s * earOut * 0.5,
      sx: 0.3,
      sy: earLen * 0.85,
      sz: 0.6,
    });
  }

  if (profile.markings === 'gemsbok') {
    // Black face mask bisected by a white blaze, exactly the field mark.
    put(head, CB(0.17, 0.075, 0.086, 0.026), accent, { x: 0.2, y: -0.005, z: 0, ry: 0 });
    put(head, CB(0.2, 0.032, 0.032, 0.012), belly, { x: 0.185, y: 0.019, z: 0 });
    for (const s of [-1, 1]) {
      put(head, CB(0.06, 0.05, 0.02, 0.008), accent, {
        x: 0.03,
        y: 0.03,
        z: s * 0.072,
        ry: s * 0.5,
      });
    }
  } else if (profile.markings === 'buffalo') {
    // Broad dark muzzle and heavy brows.
    put(head, sphere(0.055, 10, 8), accent, {
      x: 0.29,
      y: -0.05,
      z: 0,
      sx: 0.95,
      sy: 0.72,
      sz: 1.05,
    });
  } else if (profile.markings === 'zebra') {
    // Pale muzzle and a dark forelock between the ears.
    put(head, sphere(0.05, 10, 8), M('#2a272d', 0.8), {
      x: 0.3,
      y: -0.04,
      z: 0,
      sx: 0.95,
      sy: 0.8,
      sz: 0.95,
    });
    put(head, CB(0.1, 0.03, 0.06, 0.012), accent, { x: -0.02, y: 0.105, z: 0 });
  } else if (profile.markings === 'impala') {
    // Black nose bridge and dark ear tips.
    put(head, CB(0.13, 0.02, 0.05, 0.008), accent, { x: 0.2, y: 0.028, z: 0 });
  }

  buildHorns(head, profile.horns, profile.hornLen * h, horn);
}

/* ------------------------------------------------------------------ */
/* Assembly */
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

  const coat = MBark(coatHex, 0.87, 0.022);
  const belly = MBark(profile.belly, 0.83, 0.016);
  const accent = M(profile.accent, 0.74);
  const hoof = MBark(profile.hoof, 0.5, 0.02);
  const len = profile.len;
  const bulk = profile.bulk;

  const body = new THREE.Group();
  body.name = 'quadruped:body';
  group.add(body);

  // Barrel: chest, mid, rump. The belly sags between the two masses.
  put(body, sphere(0.3, 14, 11), coat, {
    x: 0.02 * len,
    y: 0.62,
    z: 0,
    sx: 1.24 * len,
    sy: 0.84,
    sz: 0.72 * bulk,
  });
  put(body, sphere(0.26, 13, 10), coat, {
    x: 0.26 * len,
    y: 0.6,
    z: 0,
    sx: 0.96,
    sy: 0.94,
    sz: 0.8 * bulk,
  });
  put(body, sphere(0.27, 13, 10), coat, {
    x: -0.3 * len,
    y: 0.63,
    z: 0,
    sx: 0.94,
    sy: 0.86,
    sz: 0.78 * bulk,
  });
  put(body, sphere(0.255, 12, 9), belly, {
    x: 0.0,
    y: 0.48,
    z: 0,
    sx: 1.16 * len,
    sy: 0.5,
    sz: 0.68 * bulk,
  });

  // Topline: withers hump into a slightly dipped back and a rounded croup.
  tube(
    body,
    coat,
    [
      v3(-0.36 * len, 0.7, 0),
      v3(-0.18 * len, 0.755, 0),
      v3(0.05 * len, 0.74, 0),
      v3(0.24 * len, 0.755, 0),
      v3(0.34 * len, 0.71, 0),
    ],
    0.115,
    0.09,
    { radial: 8, tubular: 10 }
  );

  // Neck from the withers to the skull base.
  const neckTop = 0.9 + 0.06 * (profile.neck - 1);
  tube(
    body,
    coat,
    [
      v3(0.3 * len, 0.7, 0),
      v3(0.4 * len, 0.78, 0),
      v3(0.49 * len, 0.85, 0),
      v3(0.55 * len, neckTop, 0),
    ],
    0.15,
    0.088,
    { radial: 9, tubular: 8, waist: 0.92 }
  );
  if (profile.mane) {
    // Zebras carry a stiff upright mane along the whole neck ridge.
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      put(body, CB(0.05, 0.075, 0.03, 0.012), accent, {
        x: (0.31 + 0.22 * t) * len,
        y: 0.75 + 0.16 * t,
        z: 0,
        rz: -0.55 - 0.3 * t,
      });
    }
  }

  // Head on its own pivot, so idle motion can nod it without moving the body.
  const head = new THREE.Group();
  head.name = 'quadruped:head';
  head.position.set(0.56 * len * K, neckTop * 1.0 * K, 0);
  group.add(head);
  buildHead(profile, head);

  // Legs. Front pair sits under the chest, rear pair under the croup.
  const legZ = 0.115 * bulk;
  const legX = 0.26 * len;
  const rearX = -0.3 * len;
  for (const s of [-1, 1]) {
    // Front: shoulder mass, upper arm, knee, cannon, fetlock, hoof.
    put(body, sphere(0.105, 11, 9), coat, {
      x: legX,
      y: 0.6,
      z: s * legZ,
      sx: 0.9,
      sy: 1.0,
      sz: 0.78,
    });
    tube(
      body,
      coat,
      [v3(legX, 0.6, s * legZ), v3(legX + 0.035, 0.46, s * legZ), v3(legX + 0.045, 0.31, s * legZ)],
      0.075,
      0.046,
      { radial: 7, tubular: 6 }
    );
    put(body, sphere(0.05, 8, 7), coat, { x: legX + 0.045, y: 0.31, z: s * legZ });
    tube(
      body,
      coat,
      [
        v3(legX + 0.045, 0.31, s * legZ),
        v3(legX + 0.028, 0.18, s * legZ),
        v3(legX + 0.022, 0.075, s * legZ),
      ],
      0.043,
      0.028,
      { radial: 6, tubular: 5 }
    );
    put(body, sphere(0.032, 7, 6), coat, { x: legX + 0.022, y: 0.072, z: s * legZ });
    tube(
      body,
      hoof,
      [
        v3(legX + 0.022, 0.075, s * legZ),
        v3(legX + 0.026, 0.03, s * legZ),
        v3(legX + 0.03, 0.0, s * legZ),
      ],
      0.031,
      0.036,
      { radial: 6, tubular: 3 }
    );

    // Rear: haunch, thigh, hock, cannon, hoof.
    put(body, sphere(0.118, 11, 9), coat, {
      x: rearX,
      y: 0.61,
      z: s * legZ,
      sx: 1.0,
      sy: 1.02,
      sz: 0.8,
    });
    tube(
      body,
      coat,
      [
        v3(rearX, 0.6, s * legZ),
        v3(rearX + 0.05, 0.45, s * legZ),
        v3(rearX + 0.058, 0.32, s * legZ),
      ],
      0.085,
      0.05,
      { radial: 7, tubular: 6 }
    );
    put(body, sphere(0.052, 8, 7), coat, { x: rearX + 0.058, y: 0.32, z: s * legZ });
    tube(
      body,
      coat,
      [
        v3(rearX + 0.058, 0.32, s * legZ),
        v3(rearX + 0.04, 0.2, s * legZ),
        v3(rearX + 0.03, 0.075, s * legZ),
      ],
      0.046,
      0.029,
      { radial: 6, tubular: 5 }
    );
    put(body, sphere(0.033, 7, 6), coat, { x: rearX + 0.03, y: 0.072, z: s * legZ });
    tube(
      body,
      hoof,
      [
        v3(rearX + 0.03, 0.075, s * legZ),
        v3(rearX + 0.034, 0.03, s * legZ),
        v3(rearX + 0.038, 0.0, s * legZ),
      ],
      0.032,
      0.037,
      { radial: 6, tubular: 3 }
    );
  }

  // Species markings that live on the body.
  if (profile.markings === 'gemsbok') {
    for (const s of [-1, 1]) {
      put(body, CB(0.46 * len, 0.055, 0.02, 0.008), accent, {
        x: -0.02 * len,
        y: 0.5,
        z: s * 0.2 * bulk,
        rx: 0.08,
      });
      put(body, CB(0.1 * len, 0.11, 0.075, 0.02), accent, {
        x: 0.2 * len,
        y: 0.4,
        z: s * 0.185 * bulk,
      });
    }
    put(body, CB(0.055, 0.1, 0.12, 0.02), accent, { x: 0.42 * len, y: 0.55, z: 0 });
    // Black garters on the lower legs.
    for (const s of [-1, 1]) {
      put(body, CB(0.062, 0.1, 0.062, 0.016), accent, { x: legX + 0.03, y: 0.16, z: s * legZ });
      put(body, CB(0.062, 0.1, 0.062, 0.016), accent, { x: rearX + 0.035, y: 0.16, z: s * legZ });
    }
  } else if (profile.markings === 'impala') {
    put(body, CB(0.6 * len, 0.03, 0.03, 0.01), accent, { x: -0.02 * len, y: 0.77, z: 0 });
    for (const s of [-1, 1]) {
      put(body, CB(0.1, 0.09, 0.05, 0.016), accent, { x: legX + 0.03, y: 0.14, z: s * legZ });
      put(body, CB(0.1, 0.09, 0.05, 0.016), accent, { x: rearX + 0.035, y: 0.14, z: s * legZ });
    }
  } else if (profile.markings === 'zebra') {
    // Nine body bands wrap over the barrel; narrow near the spine, widening
    // toward the belly like the real striping pattern.
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const x = (0.32 - 0.66 * t) * len;
      const w = 0.05 + 0.03 * Math.sin(t * Math.PI);
      put(body, CB(w, 0.42, 0.02, 0.006), accent, {
        x,
        y: 0.6,
        z: 0.215 * bulk,
        rz: 0.04,
        rx: 0.1,
      });
      put(body, CB(w, 0.42, 0.02, 0.006), accent, {
        x,
        y: 0.6,
        z: -0.215 * bulk,
        rz: 0.04,
        rx: -0.1,
      });
    }
    for (const s of [-1, 1]) {
      put(body, CB(0.058, 0.11, 0.058, 0.014), accent, {
        x: legX + 0.032,
        y: 0.2,
        z: s * legZ,
        rz: 0.06,
      });
      put(body, CB(0.058, 0.11, 0.058, 0.014), accent, {
        x: rearX + 0.038,
        y: 0.2,
        z: s * legZ,
        rz: 0.06,
      });
    }
  } else if (profile.markings === 'kudu') {
    // Two pale flank chevrons.
    for (const s of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        put(body, CB(0.03, 0.2, 0.02, 0.006), belly, {
          x: (0.12 - i * 0.09) * len,
          y: 0.56,
          z: s * 0.212 * bulk,
          rz: s * 0.5,
        });
      }
      put(body, CB(0.056, 0.1, 0.056, 0.014), belly, { x: legX + 0.03, y: 0.13, z: s * legZ });
      put(body, CB(0.056, 0.1, 0.056, 0.014), belly, { x: rearX + 0.035, y: 0.13, z: s * legZ });
    }
  }

  // Tail on its own pivot.
  const tail = new THREE.Group();
  tail.name = 'quadruped:tail';
  tail.position.set(-0.44 * len * K, 0.73 * K, 0);
  group.add(tail);
  tube(tail, coat, [v3(0, 0, 0), v3(-0.05, -0.14, 0), v3(-0.08, -0.28, 0.01)], 0.028, 0.012, {
    radial: 6,
    tubular: 5,
  });
  put(tail, sphere(0.036, 8, 6), accent, {
    x: -0.085,
    y: -0.33,
    z: 0.01,
    sx: 0.8,
    sy: 1.7,
    sz: 0.8,
  });

  mergeByMaterial(body);
  mergeByMaterial(head);
  mergeByMaterial(tail);

  // Host-side idle animation: breathing, a slow head nod and a tail swish.
  // Everything is relative to the rest pose, so motionScale = 0 leaves the
  // animal exactly as authored.
  const headRest = head.rotation.x;
  const tailRest = tail.rotation.x;
  const bodyRestY = body.position.y;
  // Speed follows the animal's own stride so a slow walk does not bob like a
  // gallop. The gait supplies the heave and pitch; the breath rides on top.
  const GAIT_SPEED = 0.85;
  group.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    const gait = gaitPose('walk', t * 0.42, frozen ? 0 : GAIT_SPEED, {
      duty: 0.62,
      heave: 0.014,
      pitch: 0.03,
    });
    const breath = Math.sin(t * 1.1) * 0.012;
    body.scale.set(1 + breath, 1 + breath * 0.5, 1 + breath);
    // The whole body rides the gait: vertical bob, a nod into each stride and a
    // slight hip roll. Head and tail counter it so the silhouette stays readable.
    body.position.y = bodyRestY + gait.heave;
    body.rotation.x = gait.pitch;
    body.rotation.z = gait.roll;
    head.rotation.x =
      headRest + gait.headCounter + Math.sin(t * 0.53 + 0.6) * 0.045 + Math.sin(t * 0.17) * 0.03;
    head.rotation.y = Math.sin(t * 0.31) * 0.09;
    tail.rotation.x = tailRest + Math.sin(t * 1.7) * 0.13 - gait.pitch * 0.4;
    tail.rotation.z = Math.sin(t * 1.13 + 1.1) * 0.2 + gait.roll * 0.5;
  };

  return { group, height: neckTop * K + 0.09 * K, length: 1.0 * len * K };
}
