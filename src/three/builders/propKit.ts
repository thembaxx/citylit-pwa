import * as THREE from 'three';
import { prepareCanvasTexture } from '../shaders';
import {
  add,
  B,
  cableBatch,
  C,
  CB,
  G,
  instancedMeshes,
  M,
  markNoGroundHit,
  MSteel,
  MStone,
  mergeByMaterial,
  type InstanceTransform,
} from './primitives';
import { footprint, markGrounded } from './grounding';

/**
 * Small reusable human-scale props for diorama sites. Every helper returns a
 * self-contained group using the shared material/geometry caches; call sites
 * can place or instance them without bespoke mesh code.
 */

const wood = () => M('#8b6b4a', 0.86);
const darkWood = () => M('#5f4a36', 0.9);
const metal = () => M('#5d6268', 0.52, 0.55);
const paleStone = () => MStone('#c3b69b', 0.9, 0.02);
const canvas = () => M('#cbb99a', 0.95);

export function bench(): THREE.Group {
  const g = new THREE.Group();
  const pl = wood();
  const fr = darkWood();
  // Slatted timber seat & tilted slatted backrest
  for (const sz of [-0.105, 0, 0.105]) {
    add(g, CB(1.34, 0.032, 0.092, 0.009), pl, 0, 0.42, sz);
  }
  add(g, CB(1.34, 0.085, 0.038, 0.009), pl, 0, 0.56, -0.145).rotation.x = -0.14;
  add(g, CB(1.34, 0.085, 0.038, 0.009), pl, 0, 0.665, -0.16).rotation.x = -0.14;

  // Cast-iron / dark-timber A-frame end stanchions, stretchers, and armrests
  for (const x of [-0.55, 0.55]) {
    add(g, B(0.055, 0.44, 0.055), fr, x, 0.21, 0.085).rotation.x = 0.16;
    add(g, B(0.055, 0.44, 0.055), fr, x, 0.21, -0.085).rotation.x = -0.16;
    add(g, B(0.05, 0.045, 0.29), fr, x, 0.39, 0);
    add(g, B(0.05, 0.34, 0.05), fr, x, 0.56, -0.14).rotation.x = -0.14;
    add(g, CB(0.06, 0.032, 0.29, 0.008), fr, x + (x < 0 ? -0.04 : 0.04), 0.535, -0.01);
  }

  const merged = mergeByMaterial(g);
  // All four legs describe where this bench touches the world, so the settle
  // stage can sit it on a kerb instead of guessing from the seat's centre.
  markGrounded(merged, 'bench', footprint(0.6, 0.14));
  return merged;
}

const signMatCache = new Map<string, THREE.Material>();
const propGeoCache = new Map<string, THREE.BufferGeometry>();

function cachedPropGeo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = propGeoCache.get(key);
  if (!g) {
    g = create();
    g.userData.sharedResource = true;
    propGeoCache.set(key, g);
  }
  return g;
}

/**
 * Draws the bilingual wording onto a small canvas so SA sites read as real
 * places (English above, Afrikaans below) instead of blank coloured panels.
 */
function signPanelMaterial(accent: string, lines: readonly string[]): THREE.Material {
  if (typeof document === 'undefined' || lines.length === 0) return M(accent, 0.72, 0.08);
  const key = `${accent}|${lines[0] ?? ''}|${lines[1] ?? ''}`;
  const cached = signMatCache.get(key);
  if (cached) return cached;
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 300;
  const ctx = signCanvas.getContext('2d');
  if (!ctx) return M(accent, 0.72, 0.08);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, signCanvas.width, signCanvas.height);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, signCanvas.width, 16);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f7f1e3';
  ctx.font = '700 46px sans-serif';
  ctx.fillText(lines[0] ?? '', signCanvas.width / 2, 112);
  if (lines[1]) {
    ctx.font = 'italic 40px sans-serif';
    ctx.fillStyle = '#efe3c8';
    ctx.fillText(lines[1], signCanvas.width / 2, 190);
  }
  const tex = prepareCanvasTexture(new THREE.CanvasTexture(signCanvas));
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.04 });
  mat.userData.sharedResource = true;
  signMatCache.set(key, mat);
  return mat;
}

export function interpretiveSign(accent = '#d8a64a', lines: readonly string[] = []): THREE.Group {
  const g = new THREE.Group();
  const post = darkWood();
  const panel = signPanelMaterial(accent, lines);
  const trim = M('#efe3c8', 0.82);
  const tilt = -0.42;
  const deckY = 1.02;
  const sinT = Math.sin(-tilt);
  const cosT = Math.cos(-tilt);

  // Twin grounded posts with base collars & horizontal cross-brace
  for (const px of [-0.26, 0.26]) {
    add(g, C(0.036, 0.044, 0.96, 8), post, px, 0.48, -0.04);
    add(g, C(0.062, 0.068, 0.06, 8), post, px, 0.03, -0.04);
  }
  add(g, CB(0.56, 0.045, 0.045, 0.01), post, 0, 0.34, -0.04);

  // Sloped timber backing plate & recessed bilingual display plaque
  add(g, CB(0.84, 0.5, 0.042, 0.015), post, 0, deckY, 0).rotation.x = tilt;
  add(g, CB(0.76, 0.42, 0.026, 0.012), panel, 0, deckY + 0.016 * sinT, 0.016 * cosT).rotation.x =
    tilt;
  add(
    g,
    CB(0.62, 0.032, 0.03, 0.008),
    trim,
    0,
    deckY + 0.1 * cosT + 0.018 * sinT,
    0.018 * cosT - 0.1 * sinT
  ).rotation.x = tilt;
  const built = mergeByMaterial(g);
  markNoGroundHit(built);
  return built;
}

/** Municipal street-name blade: bilingual, mounted on a short galvanised pole. */
export function streetNameBlade(
  english: string,
  afrikaans: string,
  accent = '#1f4e79'
): THREE.Group {
  const g = new THREE.Group();
  const post = MSteel('#8d9498', 0.45, 0.6);
  const panel = signPanelMaterial(accent, [english, afrikaans]);
  add(g, C(0.035, 0.04, 1.4, 10), post, 0, 0.7, 0);
  add(g, CB(0.74, 0.3, 0.04, 0.012), panel, 0.24, 1.3, 0);
  const built = mergeByMaterial(g);
  markNoGroundHit(built);
  return built;
}

export function picnicTable(): THREE.Group {
  const g = new THREE.Group();
  const top = wood();
  const legs = darkWood();
  // 3-plank slatted tabletop
  for (const tz of [-0.22, 0, 0.22]) {
    add(g, CB(1.75, 0.055, 0.2, 0.016), top, 0, 0.58, tz);
  }
  // Dual-plank side benches + A-frame crossed legs + under-table stretcher
  for (const sz of [-0.52, 0.52]) {
    add(g, CB(1.65, 0.045, 0.11, 0.012), top, 0, 0.33, sz - 0.065);
    add(g, CB(1.65, 0.045, 0.11, 0.012), top, 0, 0.33, sz + 0.065);
  }
  for (const x of [-0.66, 0.66]) {
    add(g, B(0.06, 0.64, 0.06), legs, x, 0.29, 0.13).rotation.x = -0.44;
    add(g, B(0.06, 0.64, 0.06), legs, x, 0.29, -0.13).rotation.x = 0.44;
    add(g, B(0.06, 0.05, 1.24), legs, x, 0.28, 0);
    add(g, B(0.06, 0.05, 0.66), legs, x, 0.535, 0);
  }
  add(g, B(1.38, 0.045, 0.05), legs, 0, 0.27, 0);
  const built = mergeByMaterial(g);
  markNoGroundHit(built);
  return built;
}

export function crateStack(count = 3): THREE.Group {
  const g = new THREE.Group();
  const box = wood();
  const strap = darkWood();
  const transforms: InstanceTransform[] = [];
  for (let i = 0; i < count; i++) {
    const level = i % 2;
    transforms.push({
      x: level === 0 ? -0.18 : 0.18,
      y: 0.17 + i * 0.34,
      z: 0,
      ry: level === 0 ? 0.08 : -0.12,
      sx: 1 - i * 0.04,
      sy: 1,
      sz: 1 - i * 0.03,
    });
  }
  instancedMeshes(g, B(0.5, 0.32, 0.42), box, transforms);
  instancedMeshes(
    g,
    B(0.52, 0.035, 0.44),
    strap,
    transforms.map((t) => ({ ...t, y: t.y - 0.12 }))
  );
  markNoGroundHit(g);
  return g;
}

/** Simple two-rail kraal fence; posts and rails stay in two draw calls. */
export function kraalFence(length = 4, posts = 6): THREE.Group {
  const g = new THREE.Group();
  const postMat = darkWood();
  const railMat = M('#9a7a55', 0.92);
  const step = length / Math.max(1, posts - 1);
  const postT: InstanceTransform[] = [];
  for (let i = 0; i < posts; i++) {
    postT.push({ x: -length * 0.5 + i * step, y: 0.5, z: 0, ry: (i % 2) * 0.06 });
  }
  instancedMeshes(g, C(0.06, 0.075, 1, 8), postMat, postT);
  cableBatch(
    g,
    [
      [
        [-length * 0.5, 0.72, 0],
        [length * 0.5, 0.72, 0],
      ],
      [
        [-length * 0.5, 0.42, 0],
        [length * 0.5, 0.42, 0],
      ],
    ],
    0.035,
    railMat
  );
  markNoGroundHit(g);
  return g;
}

/** Low stone cairn built of stacked flat, angular sandstone slabs. */
export function cairn(height = 0.75): THREE.Group {
  const g = new THREE.Group();
  const stone = paleStone();
  const radii = [0.34, 0.28, 0.22, 0.16, 0.11];
  const count = Math.max(3, Math.min(5, Math.round(height / 0.16)));
  const slabH = (height / count) * 0.94;
  let yCursor = slabH * 0.5;
  for (let i = 0; i < count; i++) {
    const r = radii[i];
    const sides = 6 + (i % 2);
    const slab = add(
      g,
      cachedPropGeo(
        `cairn_slab_${r}_${slabH.toFixed(2)}_${sides}`,
        () => new THREE.CylinderGeometry(r * 0.86, r * 1.04, slabH, sides)
      ),
      stone,
      (i % 2 ? 0.025 : -0.02) * i,
      yCursor,
      (i % 3 === 0 ? 0.02 : -0.022) * i
    );
    slab.rotation.set(
      (i % 2 ? 0.04 : -0.03) * (i > 0 ? 1 : 0),
      i * 0.95,
      (i % 3 ? -0.03 : 0.035) * (i > 0 ? 1 : 0)
    );
    slab.scale.set(1.06 - (i % 2) * 0.12, 1, 0.84 + (i % 2) * 0.16);
    yCursor += slabH * 0.9;
  }
  const built = mergeByMaterial(g);
  markNoGroundHit(built);
  return built;
}

/** Small bridge/notice lamp scaled for paths; never a real PointLight. */
export function pathMarker(): THREE.Group {
  const g = new THREE.Group();
  const pole = metal();
  const lens = G('#ffd9a0', 1.1);
  add(g, C(0.035, 0.045, 0.9, 8), pole, 0, 0.45, 0);
  add(
    g,
    cachedPropGeo('path_lens', () => new THREE.SphereGeometry(0.09, 12, 8)),
    lens,
    0,
    0.93,
    0
  );
  add(g, C(0.11, 0.11, 0.03, 12), pole, 0, 0.02, 0);
  const built = mergeByMaterial(g);
  markNoGroundHit(built);
  return built;
}

/** Reusable folded canvas awning for market/coastal scenes. */
export function awning(width = 1.6): THREE.Group {
  const g = new THREE.Group();
  const cloth = canvas();
  const frame = metal();
  add(
    g,
    cachedPropGeo(`awning_${width.toFixed(2)}`, () =>
      new THREE.BoxGeometry(width, 0.035, 0.9).rotateX(-0.16)
    ),
    cloth,
    0,
    1.05,
    0
  );
  for (const x of [-width * 0.48, width * 0.48]) {
    add(g, C(0.025, 0.03, 1.05, 8), frame, x, 0.52, 0.38);
    add(g, C(0.025, 0.03, 1.05, 8), frame, x, 0.52, -0.38);
  }
  const built = mergeByMaterial(g);
  markNoGroundHit(built);
  return built;
}

/* ------------------------------------------------------------------ */
/* Batch 2 — placed props (parent + transform convention)              */
/*                                                                      */
/* Unlike the original zero-argument kit above, these helpers take the   */
/* parent and placement directly so call sites never build a throwaway   */
/* group. Each finishes with mergeByMaterial and uses only cached        */
/* materials/geometry from primitives.ts — no lights, no per-frame work. */
/* ------------------------------------------------------------------ */

function placedProp(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc: number,
  ry: number
): THREE.Group {
  const holder = new THREE.Group();
  holder.position.set(x, y, z);
  holder.rotation.y = ry;
  holder.scale.setScalar(sc > 0 ? sc : 1);
  g.add(holder);
  return holder;
}

/** Wheelie bin: moulded body, domed lid, axle and two wheels. */
export function bin(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = placedProp(g, x, y, z, sc, ry);
  const shell = M('#3d6b53', 0.86);
  const dark = M('#272c30', 0.9);
  const lid = M('#4c7d61', 0.84);
  add(h, CB(0.46, 0.68, 0.42, 0.055), shell, 0, 0.47, 0);
  add(h, CB(0.5, 0.08, 0.46, 0.03), lid, 0, 0.84, -0.01);
  add(h, CB(0.42, 0.06, 0.05, 0.014), dark, 0, 0.9, -0.2);
  add(h, B(0.3, 0.04, 0.05), dark, 0, 0.7, 0.23);
  add(h, C(0.012, 0.012, 0.36, 6), dark, -0.23, 0.16, 0);
  add(h, C(0.012, 0.012, 0.36, 6), dark, 0.23, 0.16, 0);
  add(h, C(0.075, 0.075, 0.05, 8), dark, -0.26, 0.08, 0).rotation.z = Math.PI / 2;
  add(h, C(0.075, 0.075, 0.05, 8), dark, 0.26, 0.08, 0).rotation.z = Math.PI / 2;
  for (const py of [0.3, 0.5, 0.7]) {
    add(h, B(0.47, 0.025, 0.43), lid, 0, py, 0);
  }
  const built = mergeByMaterial(h);
  markNoGroundHit(built);
  return built;
}

/**
 * Flagpole with a stylised SA-flag tricolour. `colour` overrides the accent
 * band so a site can tint the flag (Union Buildings/Castle use the national
 * palette by default); everything else stays in the shared material cache.
 */
export function flagpole(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0,
  colour: string = '#de3831'
): THREE.Group {
  const h = placedProp(g, x, y, z, sc, ry);
  const pole = MSteel('#b9bec2', 0.4, 0.74);
  const base = MStone('#b7aa92', 0.9, 0.02);
  const accent = M(colour, 0.78, 0.04);
  const blue = M('#002395', 0.78, 0.04);
  const green = M('#007a4d', 0.78, 0.04);
  const white = M('#f2f0e6', 0.82);
  add(h, C(0.18, 0.21, 0.1, 12), base, 0, 0.05, 0);
  add(h, C(0.022, 0.03, 2.1, 8), pole, 0, 1.1, 0);
  add(
    h,
    cachedPropGeo('flagpole_finial', () => new THREE.SphereGeometry(0.045, 8, 6)),
    pole,
    0,
    2.17,
    0
  );
  cableBatch(
    h,
    [
      [
        [0, 0.4, 0],
        [0, 2.05, 0],
      ],
    ],
    0.006,
    pole
  );
  add(h, B(0.5, 0.3, 0.012), accent, 0.26, 1.86, 0);
  add(h, B(0.5, 0.16, 0.012), blue, 0.26, 1.71, 0);
  add(h, B(0.5, 0.16, 0.012), white, 0.26, 1.63, 0);
  add(h, B(0.5, 0.16, 0.012), green, 0.26, 1.55, 0);
  add(h, B(0.28, 0.06, 0.014), white, 0.15, 1.78, 0.008);
  add(h, B(0.28, 0.06, 0.014), accent, 0.15, 1.62, 0.008);
  add(h, C(0.05, 0.06, 0.04, 8), base, 0, 2.02, 0);
  const built = mergeByMaterial(h);
  markNoGroundHit(built);
  return built;
}

/** Washing line with a sagging cord and five pieces of coloured cloth. */
export function washingLine(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = placedProp(g, x, y, z, sc, ry);
  const post = darkWood();
  const cord = metal();
  const cloths = [
    M('#d6c39a', 0.95),
    M('#7fa3b8', 0.95),
    M('#b96a5c', 0.95),
    M('#d9c977', 0.95),
    M('#8ba67d', 0.95),
  ];
  add(h, C(0.035, 0.045, 1.5, 7), post, -1.0, 0.75, 0);
  add(h, C(0.035, 0.045, 1.5, 7), post, 1.0, 0.75, 0);
  add(h, C(0.05, 0.06, 0.06, 7), post, -1.0, 0.03, 0);
  add(h, C(0.05, 0.06, 0.06, 7), post, 1.0, 0.03, 0);
  cableBatch(
    h,
    [
      [
        [-1, 1.44, 0],
        [-0.5, 1.3, 0],
      ],
      [
        [-0.5, 1.3, 0],
        [0, 1.25, 0],
      ],
      [
        [0, 1.25, 0],
        [0.5, 1.3, 0],
      ],
      [
        [0.5, 1.3, 0],
        [1, 1.44, 0],
      ],
    ],
    0.008,
    cord
  );
  for (let i = 0; i < 5; i++) {
    const px = -0.72 + i * 0.36;
    const sag = 1.28 + Math.abs(px) * 0.1;
    const cloth = add(h, B(0.3, 0.34, 0.012), cloths[i], px, sag - 0.18, 0);
    cloth.rotation.z = (i % 2 ? 1 : -1) * 0.06;
  }
  const built = mergeByMaterial(h);
  markNoGroundHit(built);
  return built;
}

/** Taxi-rank shelter: roof, back panel, bench and route board. */
export function taxiShelter(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = placedProp(g, x, y, z, sc, ry);
  const frame = MSteel('#4a5259', 0.44, 0.76);
  const roof = M('#2c6b8c', 0.8, 0.08);
  const panel = M('#c8c2ad', 0.86);
  const seat = darkWood();
  for (const px of [-1.0, 1.0]) {
    for (const pz of [-0.42, 0.42]) {
      add(h, C(0.035, 0.042, 1.85, 7), frame, px, 0.93, pz);
    }
  }
  add(h, CB(2.3, 0.09, 1.1, 0.03), roof, 0, 1.92, 0);
  add(h, CB(2.3, 0.16, 0.06, 0.02), frame, 0, 1.8, 0.52);
  add(h, B(2.1, 0.9, 0.035), panel, 0, 1.2, -0.44);
  add(h, CB(1.8, 0.07, 0.38, 0.02), seat, 0, 0.56, -0.24);
  for (const px of [-0.78, 0.78]) {
    add(h, B(0.06, 0.5, 0.34), frame, px, 0.3, -0.24);
  }
  add(h, CB(0.5, 0.34, 0.03, 0.014), roof, 0, 1.34, -0.41);
  const built = mergeByMaterial(h);
  markNoGroundHit(built);
  return built;
}
