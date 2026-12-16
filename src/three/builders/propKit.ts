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
 * Faceted displaced boulder/slab geometry with subtle mossy top-gradient
 * vertex colors so cairns read as weathered sandstone instead of hexagons.
 */
function createCairnStoneGeo(
  key: string,
  rx: number,
  ry: number,
  rz: number,
  seed: number
): THREE.BufferGeometry {
  return cachedPropGeo(key, () => {
    const g = new THREE.DodecahedronGeometry(1, 1);
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const wobble =
        0.88 +
        0.14 * Math.sin(vx * 3.7 + seed * 2.1 + vz * 2.9) +
        0.08 * Math.cos(vy * 4.3 - vx * 3.1 + seed);
      const flatBot = vy < -0.2 ? 0.65 : 1.0;
      const nx = vx * rx * wobble;
      const ny = vy * ry * flatBot * wobble;
      const nz = vz * rz * wobble;
      pos.setXYZ(i, nx, ny, nz);
      // Warm sandstone base with slightly weathered/lichen upper crest tint
      const topMix = Math.max(0, Math.min(1, (vy + 0.5) * 0.65));
      cols[i * 3] = 0.92 - topMix * 0.08;
      cols[i * 3 + 1] = 0.9 + topMix * 0.05;
      cols[i * 3 + 2] = 0.85 - topMix * 0.1;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  });
}

/**
 * Undulating two-sided South African flag cloth with crisp Y-pall geometry
 * baked cleanly into vertex colors (red, blue, green, gold, black, white).
 */
function createSaFlagBannerGeo(accentHex: string): THREE.BufferGeometry {
  return cachedPropGeo(`sa_flag_banner_${accentHex}`, () => {
    const segX = 18;
    const segY = 10;
    const w = 0.56;
    const h = 0.36;
    const geo = new THREE.BoxGeometry(w, h, 0.012, segX, segY, 1);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cRed = new THREE.Color(accentHex);
    const cBlue = new THREE.Color('#002395');
    const cGreen = new THREE.Color('#007a4d');
    const cWhite = new THREE.Color('#f4f2ea');
    const cGold = new THREE.Color('#ffb612');
    const cBlack = new THREE.Color('#181a1d');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const lz = pos.getZ(i);
      // Normalize coordinates u in [0, 1] along fly, v in [-0.5, 0.5] vertically
      const u = Math.max(0, Math.min(1, (lx + w * 0.5) / w));
      const v = ly / h;
      const wave =
        Math.sin(u * Math.PI * 2.4 + 0.35) * 0.038 * Math.pow(u, 0.85) +
        Math.cos(u * Math.PI * 4.1 + v * 2.2) * 0.012 * u;
      const droop = -u * u * 0.032;
      pos.setXYZ(i, lx + w * 0.5 + 0.015, ly + droop, lz + wave);

      // Authentic South African flag Y-pall geometric mask
      const av = Math.abs(v);
      const yStem = Math.max(0, 0.44 - u); // diagonal hoist wedge reaching u=0.44
      if (u * 1.15 + av < 0.42) {
        tmp.copy(cBlack);
      } else if (u * 1.15 + av < 0.5) {
        tmp.copy(cGold);
      } else if (av < 0.09 || av < yStem + 0.11) {
        tmp.copy(cGreen);
      } else if (av < 0.155 || av < yStem + 0.175) {
        tmp.copy(cWhite);
      } else {
        tmp.copy(v >= 0 ? cRed : cBlue);
      }
      // Subtle cloth fold shading near the hoist and troughs
      const foldShade = 0.88 + 0.12 * Math.cos(u * Math.PI * 2.4 + 0.35);
      cols[i * 3] = tmp.r * foldShade;
      cols[i * 3 + 1] = tmp.g * foldShade;
      cols[i * 3 + 2] = tmp.b * foldShade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  });
}

/**
 * Molded hanging garment geometry (t-shirt with sleeves or draped trouser/towel)
 * with subtle cloth ripple so washing lines don't look like cardboard squares.
 */
function createGarmentGeo(kind: 'shirt' | 'trouser' | 'towel', key: string): THREE.BufferGeometry {
  return cachedPropGeo(key, () => {
    const s = new THREE.Shape();
    if (kind === 'shirt') {
      s.moveTo(-0.11, 0.0);
      s.lineTo(-0.19, -0.08);
      s.lineTo(-0.15, -0.14);
      s.lineTo(-0.1, -0.11);
      s.lineTo(-0.1, -0.32);
      s.lineTo(0.1, -0.32);
      s.lineTo(0.1, -0.11);
      s.lineTo(0.15, -0.14);
      s.lineTo(0.19, -0.08);
      s.lineTo(0.11, 0.0);
      s.lineTo(0.05, 0.015);
      s.lineTo(0.0, -0.018);
      s.lineTo(-0.05, 0.015);
      s.closePath();
    } else if (kind === 'trouser') {
      s.moveTo(-0.1, 0.0);
      s.lineTo(0.1, 0.0);
      s.lineTo(0.11, -0.36);
      s.lineTo(0.025, -0.36);
      s.lineTo(0.0, -0.13);
      s.lineTo(-0.025, -0.36);
      s.lineTo(-0.11, -0.36);
      s.closePath();
    } else {
      s.moveTo(-0.125, 0.0);
      s.lineTo(0.125, 0.0);
      s.lineTo(0.132, -0.31);
      s.lineTo(-0.132, -0.31);
      s.closePath();
    }
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.014,
      bevelEnabled: true,
      bevelSize: 0.003,
      bevelThickness: 0.003,
      bevelSegments: 1,
    });
    geo.translate(0, 0, -0.007);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const sway = Math.sin(px * 22 + py * 7) * 0.012 * Math.min(1, -py * 3.2);
      pos.setZ(i, pz + sway);
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  });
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
  const bolt = MSteel('#8a9198', 0.35, 0.78);
  const tilt = -0.42;
  const deckY = 1.02;
  const sinT = Math.sin(-tilt);
  const cosT = Math.cos(-tilt);

  // Twin grounded posts with chamfered base collars, cap finials & cross-brace
  for (const px of [-0.26, 0.26]) {
    add(g, C(0.036, 0.044, 0.96, 8), post, px, 0.48, -0.04);
    add(g, C(0.062, 0.068, 0.06, 8), post, px, 0.03, -0.04);
    add(g, C(0.045, 0.045, 0.03, 8), bolt, px, 0.96, -0.04);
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

/** Municipal street-name blade: bilingual, mounted on a short galvanised pole with finial & collar. */
export function streetNameBlade(
  english: string,
  afrikaans: string,
  accent = '#1f4e79'
): THREE.Group {
  const g = new THREE.Group();
  const post = MSteel('#8d9498', 0.42, 0.72);
  const iron = MSteel('#2d333b', 0.48, 0.78);
  const panel = signPanelMaterial(accent, [english, afrikaans]);
  add(g, C(0.06, 0.075, 0.12, 10), iron, 0, 0.06, 0);
  add(g, C(0.034, 0.04, 1.42, 10), post, 0, 0.71, 0);
  add(
    g,
    cachedPropGeo('blade_finial', () => new THREE.SphereGeometry(0.046, 10, 8)),
    iron,
    0,
    1.44,
    0
  );
  add(g, CB(0.78, 0.33, 0.034, 0.012), iron, 0.24, 1.3, 0);
  add(g, CB(0.74, 0.29, 0.042, 0.012), panel, 0.24, 1.3, 0);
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
  const frameMat = darkWood();
  const iron = MSteel('#3b4046', 0.46, 0.78);
  const crateGeo = cachedPropGeo('crate_panel_core', () => CB(0.46, 0.29, 0.38, 0.008));
  const transforms: InstanceTransform[] = [];
  for (let i = 0; i < count; i++) {
    const level = i % 2;
    transforms.push({
      x: level === 0 ? -0.18 : 0.18,
      y: 0.17 + i * 0.33,
      z: 0,
      ry: level === 0 ? 0.08 : -0.12,
      sx: 1 - i * 0.04,
      sy: 1,
      sz: 1 - i * 0.03,
    });
  }
  instancedMeshes(g, crateGeo, box, transforms);
  // Corner framing battens + base pallet skid + diagonal crate bracing
  const frameGeo = cachedPropGeo('crate_frame_batten', () => {
    const parts: THREE.BufferGeometry[] = [
      CB(0.5, 0.042, 0.42, 0.008).translate(0, 0.145, 0),
      CB(0.5, 0.042, 0.42, 0.008).translate(0, -0.145, 0),
    ];
    for (const sx of [-0.225, 0.225]) {
      for (const sz of [-0.185, 0.185]) {
        parts.push(CB(0.046, 0.32, 0.046, 0.006).translate(sx, 0, sz));
      }
    }
    const diagF = CB(0.48, 0.032, 0.018, 0.004);
    diagF.rotateZ(0.46);
    diagF.translate(0, 0, 0.195);
    parts.push(diagF);
    const diagB = CB(0.48, 0.032, 0.018, 0.004);
    diagB.rotateZ(-0.46);
    diagB.translate(0, 0, -0.195);
    parts.push(diagB);
    const tmp = new THREE.Group();
    for (const p of parts) tmp.add(new THREE.Mesh(p, frameMat));
    mergeByMaterial(tmp);
    const mesh = tmp.children[0] as THREE.Mesh;
    const res = mesh.geometry;
    for (const p of parts) p.dispose();
    return res;
  });
  instancedMeshes(g, frameGeo, frameMat, transforms);
  instancedMeshes(
    g,
    cachedPropGeo('crate_steel_band', () => CB(0.51, 0.022, 0.43, 0.004)),
    iron,
    transforms.map((t) => ({ ...t, y: t.y - 0.12 }))
  );
  markNoGroundHit(g);
  return g;
}

/** Kraal post-and-rail fence with notched Y-posts and braided leather/rope lashings. */
export function kraalFence(length = 4, posts = 6): THREE.Group {
  const g = new THREE.Group();
  const postMat = darkWood();
  const railMat = M('#9a7a55', 0.92);
  const lashMat = canvas();
  const step = length / Math.max(1, posts - 1);
  const postT: InstanceTransform[] = [];
  const lashT: InstanceTransform[] = [];
  for (let i = 0; i < posts; i++) {
    const px = -length * 0.5 + i * step;
    postT.push({ x: px, y: 0.5, z: 0, ry: (i % 2) * 0.4 });
    lashT.push({ x: px, y: 0.72, z: 0 }, { x: px, y: 0.42, z: 0 });
  }
  instancedMeshes(
    g,
    cachedPropGeo('kraal_post', () => C(0.056, 0.082, 1.02, 8)),
    postMat,
    postT
  );
  instancedMeshes(
    g,
    cachedPropGeo('kraal_lash', () => C(0.072, 0.072, 0.06, 8)),
    lashMat,
    lashT
  );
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
    0.034,
    railMat
  );
  markNoGroundHit(g);
  return g;
}

/** Low stone cairn built of sculpted angular sandstone boulders with baked lichen tone. */
export function cairn(height = 0.75): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({
    color: '#c3b69b',
    roughness: 0.9,
    vertexColors: true,
  });
  stone.userData.naturalSurface = true;
  stone.userData.sharedResource = true;
  const radii = [0.34, 0.28, 0.22, 0.16, 0.11];
  const count = Math.max(3, Math.min(5, Math.round(height / 0.16)));
  const slabH = (height / count) * 0.94;
  let yCursor = slabH * 0.46;
  for (let i = 0; i < count; i++) {
    const r = radii[i];
    const stoneGeo = createCairnStoneGeo(
      `cairn_rock_${i}_${slabH.toFixed(2)}`,
      r * 1.04,
      slabH * 0.56,
      r * 0.92,
      i * 3.1 + 1.2
    );
    const slab = add(
      g,
      stoneGeo,
      stone,
      (i % 2 ? 0.022 : -0.018) * i,
      yCursor,
      (i % 3 === 0 ? 0.018 : -0.02) * i
    );
    slab.rotation.set(
      (i % 2 ? 0.04 : -0.03) * (i > 0 ? 1 : 0),
      i * 0.95,
      (i % 3 ? -0.03 : 0.035) * (i > 0 ? 1 : 0)
    );
    yCursor += slabH * 0.88;
  }
  const built = mergeByMaterial(g);
  markNoGroundHit(built);
  return built;
}

/** Cast-iron bridge/trail lantern marker with stepped collar, cage bars, glowing bulb & cap finial. */
export function pathMarker(): THREE.Group {
  const g = new THREE.Group();
  const pole = MSteel('#343a42', 0.44, 0.78);
  const lens = G('#ffd9a0', 1.15);
  add(g, C(0.11, 0.13, 0.045, 10), pole, 0, 0.022, 0);
  add(g, C(0.065, 0.085, 0.12, 8), pole, 0, 0.09, 0);
  add(g, C(0.032, 0.044, 0.78, 8), pole, 0, 0.5, 0);
  add(g, C(0.085, 0.055, 0.04, 8), pole, 0, 0.87, 0);
  add(
    g,
    cachedPropGeo('path_lens', () => new THREE.SphereGeometry(0.072, 12, 8)),
    lens,
    0,
    0.945,
    0
  );
  // Four lantern cage ribs & conical rain cap
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    add(g, C(0.008, 0.008, 0.13, 5), pole, Math.cos(a) * 0.078, 0.945, Math.sin(a) * 0.078);
  }
  add(g, C(0.015, 0.115, 0.07, 8), pole, 0, 1.035, 0);
  const built = mergeByMaterial(g);
  markNoGroundHit(built);
  return built;
}

/** Striped market/coastal canvas awning with scalloped front valance & angled support braces. */
export function awning(width = 1.6): THREE.Group {
  const g = new THREE.Group();
  const cloth = canvas();
  const stripe = M('#9c4a38', 0.9);
  const frame = MSteel('#424850', 0.48, 0.76);
  const segW = width / 5;
  for (let i = 0; i < 5; i++) {
    const sx = -width * 0.5 + segW * (i + 0.5);
    add(g, CB(segW * 0.98, 0.034, 0.94, 0.008), i % 2 ? stripe : cloth, sx, 1.05, 0).rotation.x =
      -0.18;
    // Scalloped front valance tab
    add(g, CB(segW * 0.9, 0.11, 0.018, 0.008), i % 2 ? stripe : cloth, sx, 0.92, 0.445);
  }
  for (const x of [-width * 0.48, width * 0.48]) {
    add(g, C(0.025, 0.03, 1.12, 8), frame, x, 0.56, -0.38);
    add(g, C(0.024, 0.028, 0.97, 8), frame, x, 0.485, 0.38);
    const strut = add(g, C(0.016, 0.016, 0.62, 6), frame, x, 0.78, 0.0);
    strut.rotation.x = 0.92;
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

/** Wheelie bin: moulded ribbed body, domed hinged lid, handle bar, axle and recessed rim wheels. */
export function bin(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = placedProp(g, x, y, z, sc, ry);
  const shell = M('#3d6b53', 0.84);
  const dark = M('#272c30', 0.88);
  const lid = M('#4c7d61', 0.82);
  const hub = M('#7c848a', 0.42, 0.72);
  add(h, CB(0.46, 0.68, 0.42, 0.055), shell, 0, 0.47, 0);
  add(h, CB(0.5, 0.08, 0.46, 0.03), lid, 0, 0.84, -0.01);
  add(h, CB(0.42, 0.055, 0.05, 0.014), dark, 0, 0.9, -0.2);
  // Push-handle bar across rear lid hinge
  add(h, C(0.015, 0.015, 0.44, 6), dark, 0, 0.86, -0.255).rotation.z = Math.PI / 2;
  add(h, B(0.3, 0.04, 0.05), dark, 0, 0.7, 0.23);
  add(h, C(0.014, 0.014, 0.54, 6), hub, 0, 0.08, 0).rotation.z = Math.PI / 2;
  for (const sx of [-1, 1]) {
    add(h, C(0.012, 0.012, 0.36, 6), dark, sx * 0.23, 0.16, 0);
    add(h, C(0.078, 0.078, 0.05, 10), dark, sx * 0.26, 0.08, 0).rotation.z = Math.PI / 2;
    add(h, C(0.042, 0.042, 0.054, 8), hub, sx * 0.26, 0.08, 0).rotation.z = Math.PI / 2;
  }
  for (const py of [0.3, 0.5, 0.7]) {
    add(h, CB(0.47, 0.025, 0.43, 0.008), lid, 0, py, 0);
  }
  const built = mergeByMaterial(h);
  markNoGroundHit(built);
  return built;
}

/**
 * Flagpole with sculpted billowing SA Y-pall flag banner, stone collar plinth, and brass cleat.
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
  const pole = MSteel('#b9bec2', 0.38, 0.78);
  const brass = MSteel('#c8a248', 0.3, 0.85);
  const base = MStone('#b7aa92', 0.9, 0.02);
  const flagMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.02,
  });
  flagMat.userData.sharedResource = true;
  add(h, C(0.18, 0.22, 0.1, 12), base, 0, 0.05, 0);
  add(h, C(0.065, 0.085, 0.08, 10), pole, 0, 0.13, 0);
  add(h, C(0.022, 0.032, 2.1, 8), pole, 0, 1.1, 0);
  add(
    h,
    cachedPropGeo('flagpole_finial', () => new THREE.SphereGeometry(0.048, 10, 8)),
    brass,
    0,
    2.17,
    0
  );
  add(h, CB(0.024, 0.08, 0.022, 0.005), brass, 0.028, 0.56, 0);
  cableBatch(
    h,
    [
      [
        [0.026, 0.56, 0],
        [0.026, 2.02, 0],
      ],
    ],
    0.006,
    pole
  );
  add(h, createSaFlagBannerGeo(colour), flagMat, 0, 1.76, 0);
  add(h, C(0.05, 0.06, 0.04, 8), base, 0, 2.02, 0);
  const built = mergeByMaterial(h);
  markNoGroundHit(built);
  return built;
}

/** Washing line with a sagging cord, wooden pegs, and contoured shirts/trousers/towels. */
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
  const pegMat = wood();
  const cloths = [
    M('#d6c39a', 0.94),
    M('#7fa3b8', 0.94),
    M('#b96a5c', 0.94),
    M('#d9c977', 0.94),
    M('#8ba67d', 0.94),
  ];
  const shirtGeo = createGarmentGeo('shirt', 'wash_shirt_v1');
  const trouserGeo = createGarmentGeo('trouser', 'wash_trouser_v1');
  const towelGeo = createGarmentGeo('towel', 'wash_towel_v1');
  const garmentGeos = [shirtGeo, trouserGeo, towelGeo, shirtGeo, towelGeo];
  const pegGeo = cachedPropGeo('wash_peg', () => CB(0.012, 0.042, 0.022, 0.003));

  for (const sx of [-1.0, 1.0]) {
    add(h, C(0.035, 0.046, 1.52, 8), post, sx, 0.76, 0);
    add(h, C(0.055, 0.068, 0.06, 8), post, sx, 0.03, 0);
    add(h, CB(0.045, 0.045, 0.24, 0.008), post, sx, 1.46, 0);
  }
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
    const sag = 1.25 + px * px * 0.19;
    const garment = add(h, garmentGeos[i], cloths[i], px, sag, 0);
    garment.rotation.z = (i % 2 ? 1 : -1) * 0.04;
    garment.rotation.x = i % 2 ? -0.03 : 0.04;
    for (const po of [-0.07, 0.07]) {
      add(h, pegGeo, pegMat, px + po, sag + 0.015, 0);
    }
  }
  const built = mergeByMaterial(h);
  markNoGroundHit(built);
  return built;
}

/** Taxi-rank shelter: corrugated roof canopy, windscreens, slatted bench & route board. */
export function taxiShelter(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = placedProp(g, x, y, z, sc, ry);
  const frame = MSteel('#4a5259', 0.44, 0.78);
  const roof = M('#2c6b8c', 0.72, 0.18);
  const panel = M('#c8c2ad', 0.86);
  const glass = M('#8eb4c7', 0.25, 0.3);
  const seat = darkWood();
  for (const px of [-1.0, 1.0]) {
    for (const pz of [-0.42, 0.42]) {
      add(h, C(0.035, 0.042, 1.85, 8), frame, px, 0.93, pz);
      add(h, CB(0.11, 0.03, 0.11, 0.008), frame, px, 0.015, pz);
    }
    // Side polycarbonate windscreens
    add(h, CB(0.025, 1.22, 0.76, 0.006), glass, px, 1.15, 0);
    add(h, CB(0.045, 0.05, 0.84, 0.008), frame, px, 1.76, 0);
    add(h, CB(0.045, 0.05, 0.84, 0.008), frame, px, 0.54, 0);
  }
  // Ribbed corrugated roof deck
  add(h, CB(2.3, 0.075, 1.1, 0.025), roof, 0, 1.91, 0);
  for (let r = -5; r <= 5; r++) {
    add(h, CB(0.07, 0.024, 1.08, 0.008), roof, r * 0.2, 1.955, 0);
  }
  add(h, CB(2.3, 0.16, 0.06, 0.02), frame, 0, 1.8, 0.52);
  add(h, B(2.04, 0.95, 0.035), panel, 0, 1.2, -0.44);
  // Slatted bench & backrest rail
  for (const sz of [-0.34, -0.24, -0.14]) {
    add(h, CB(1.82, 0.045, 0.085, 0.012), seat, 0, 0.55, sz);
  }
  add(h, CB(1.82, 0.075, 0.035, 0.01), seat, 0, 0.76, -0.39);
  for (const px of [-0.78, 0.78]) {
    add(h, B(0.06, 0.5, 0.34), frame, px, 0.29, -0.24);
  }
  add(h, CB(0.5, 0.34, 0.03, 0.014), roof, 0, 1.34, -0.41);
  const built = mergeByMaterial(h);
  markNoGroundHit(built);
  return built;
}
