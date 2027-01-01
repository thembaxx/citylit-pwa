import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mergeByMaterial } from './builders/geometryMerge';
import { getSoftTexture, WU } from './shaders';

function mergeKitGroup(kit: KitTrackers, g: THREE.Group): THREE.Group {
  const shadowByMat = new Map<THREE.Material, { cast: boolean; receive: boolean }>();
  const existingGeos = new Set<THREE.BufferGeometry>();
  for (const child of g.children) {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) continue;
    const mat = child.material as THREE.Material;
    const prev = shadowByMat.get(mat) ?? { cast: false, receive: false };
    prev.cast = prev.cast || child.castShadow;
    prev.receive = prev.receive || child.receiveShadow;
    shadowByMat.set(mat, prev);
    existingGeos.add(child.geometry);
  }
  mergeByMaterial(g);
  for (const child of g.children) {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) continue;
    const mat = child.material as THREE.Material;
    const flags = shadowByMat.get(mat);
    if (flags) {
      child.castShadow = flags.cast;
      child.receiveShadow = flags.receive;
    }
    if (!existingGeos.has(child.geometry)) {
      kit.localGeometries.push(child.geometry);
    }
  }
  return g;
}

export interface KitTrackers {
  boxGeo: THREE.BufferGeometry;
  cylinderGeo: THREE.BufferGeometry;
  coneGeo: THREE.BufferGeometry;
  sphereGeo: THREE.BufferGeometry;
  gableRoofGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  localGeometries: THREE.BufferGeometry[];
  localMaterials: THREE.Material[];
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

let waterfallTexCache: THREE.CanvasTexture | null = null;
/**
 * Procedural scrolling whitewater cascade texture (vertical streaks + foam froth)
 * for Augrabies, Tugela Falls, Sani Pass, and Gariep spillway.
 */
export function getWaterfallTexture(): THREE.CanvasTexture {
  if (waterfallTexCache) return waterfallTexCache;
  const c = makeCanvas(128, 256);
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#cbeeff';
  ctx.fillRect(0, 0, 128, 256);

  // Subtle cyan depth ribs
  for (let i = 0; i < 42; i++) {
    const x = (i * 37) % 128;
    const y = (i * 73) % 256;
    const w = 2 + (i % 5);
    const h = 28 + (i % 5) * 14;
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.35, i % 3 === 0 ? 'rgba(255,255,255,0.92)' : 'rgba(130,214,236,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    if (y + h > 256) ctx.fillRect(x, y - 256, w, h);
  }
  // Crest and bottom froth highlights
  for (let i = 0; i < 64; i++) {
    const x = (i * 53) % 128;
    const y = (i * 89) % 256;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y, 3 + (i % 4), 7 + (i % 6), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Feather left/right & top/bottom edges cleanly so cascade planes never read as hard stripes
  ctx.globalCompositeOperation = 'destination-in';
  const hFade = ctx.createLinearGradient(0, 0, 128, 0);
  hFade.addColorStop(0, 'rgba(255,255,255,0)');
  hFade.addColorStop(0.18, 'rgba(255,255,255,0.92)');
  hFade.addColorStop(0.5, 'rgba(255,255,255,1)');
  hFade.addColorStop(0.82, 'rgba(255,255,255,0.92)');
  hFade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hFade;
  ctx.fillRect(0, 0, 128, 256);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  waterfallTexCache = tex;
  return tex;
}

/**
 * Multi-part cottage / coastal building with stone plinth, overhanging eaves roof,
 * recessed dark daytime windows (warming ONLY at night via nightWindowMat),
 * paneled timber doorway, and optional brick chimney with pot.
 */
export function buildDetailedHouse(
  kit: KitTrackers,
  opts: {
    wallMat: THREE.Material;
    roofMat: THREE.Material;
    trimMat: THREE.Material;
    winMat: THREE.Material;
    w: number;
    h: number;
    d: number;
    x: number;
    y: number;
    z: number;
    rotY?: number;
    chimney?: boolean;
    stoep?: boolean;
    doorMat?: THREE.Material;
  }
): THREE.Group {
  const {
    wallMat,
    roofMat,
    trimMat,
    winMat,
    w,
    h,
    d,
    x,
    y,
    z,
    rotY = 0,
    chimney,
    stoep,
    doorMat,
  } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  // Low stone foundation plinth anchored into terrain
  const plinth = new THREE.Mesh(kit.boxGeo, trimMat);
  plinth.scale.set(w * 1.06, h * 0.22, d * 1.06);
  plinth.position.y = h * 0.04;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Main limewashed/stone wall box
  const body = new THREE.Mesh(kit.boxGeo, wallMat);
  body.scale.set(w, h, d);
  body.position.y = h * 0.54;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Corner quoin pilasters for architectural definition
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const quoin = new THREE.Mesh(kit.boxGeo, trimMat);
      quoin.scale.set(w * 0.09, h * 0.96, d * 0.09);
      quoin.position.set(sx * (w * 0.47), h * 0.52, sz * (d * 0.47));
      g.add(quoin);
    }
  }

  // Overhanging pitched gable roof + ridge beam
  const roof = new THREE.Mesh(kit.gableRoofGeo, roofMat);
  roof.scale.set(d * 1.14, h * 0.72, w * 1.08);
  roof.rotation.y = Math.PI * 0.5;
  roof.position.y = h + h * 0.21;
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  const ridge = new THREE.Mesh(kit.boxGeo, trimMat);
  ridge.scale.set(w * 1.14, h * 0.09, d * 0.1);
  ridge.position.y = h + h * 0.44;
  g.add(ridge);

  // Subtle eaves cornice band separating roof overhang from limewash facade + gable bargeboard trim
  const eaveBand = new THREE.Mesh(kit.boxGeo, trimMat);
  eaveBand.scale.set(w * 1.04, h * 0.06, d * 1.04);
  eaveBand.position.y = h * 0.99;
  g.add(eaveBand);
  for (const sx of [-1, 1]) {
    for (const pitch of [-1, 1]) {
      const barge = new THREE.Mesh(kit.boxGeo, trimMat);
      barge.scale.set(0.012, 0.018, d * 0.62);
      barge.position.set(sx * (w * 0.53), h + h * 0.26, pitch * (d * 0.27));
      barge.rotation.x = pitch * 0.62;
      g.add(barge);
    }
  }

  // Recessed multi-pane front & back windows with cross mullions & stone sills
  const winW = w * 0.2;
  const winH = h * 0.34;
  const paneD = 0.008;
  for (const side of [-1, 1] as const) {
    for (const ox of [-w * 0.28, w * 0.28]) {
      const wz = side * (d * 0.5 + 0.002);
      const frame = new THREE.Mesh(kit.boxGeo, trimMat);
      frame.scale.set(winW * 1.16, winH * 1.14, paneD);
      frame.position.set(ox, h * 0.56, wz);
      const sill = new THREE.Mesh(kit.boxGeo, trimMat);
      sill.scale.set(winW * 1.26, h * 0.048, paneD * 2.4);
      sill.position.set(ox, h * 0.56 - winH * 0.58, side * (d * 0.5 + 0.007));
      const pane = new THREE.Mesh(kit.boxGeo, winMat);
      pane.scale.set(winW, winH, paneD);
      pane.position.set(ox, h * 0.56, side * (d * 0.5 + 0.004));
      const vBar = new THREE.Mesh(kit.boxGeo, trimMat);
      vBar.scale.set(winW * 0.09, winH * 0.96, paneD * 0.65);
      vBar.position.set(ox, h * 0.56, side * (d * 0.5 + 0.006));
      const hBar = new THREE.Mesh(kit.boxGeo, trimMat);
      hBar.scale.set(winW * 0.96, winH * 0.09, paneD * 0.65);
      hBar.position.set(ox, h * 0.56, side * (d * 0.5 + 0.006));
      g.add(frame, sill, pane, vBar, hBar);
    }
  }

  // Timber front doorway with surround frame & threshold step
  const doorSurround = new THREE.Mesh(kit.boxGeo, trimMat);
  doorSurround.scale.set(w * 0.2, h * 0.59, paneD);
  doorSurround.position.set(0, h * 0.33, d * 0.5 + 0.001);
  const door = new THREE.Mesh(kit.boxGeo, doorMat ?? trimMat);
  door.scale.set(w * 0.16, h * 0.54, paneD);
  door.position.set(0, h * 0.31, d * 0.5 + 0.004);
  const step = new THREE.Mesh(kit.boxGeo, trimMat);
  step.scale.set(w * 0.24, h * 0.07, d * 0.12);
  step.position.set(0, h * 0.035, d * 0.5 + d * 0.06);
  g.add(doorSurround, door, step);

  if (stoep) {
    const veranda = new THREE.Mesh(kit.boxGeo, trimMat);
    veranda.scale.set(w * 0.96, h * 0.14, d * 0.34);
    veranda.position.set(0, h * 0.08, d * 0.65);
    veranda.receiveShadow = true;
    const awning = new THREE.Mesh(kit.boxGeo, roofMat);
    awning.scale.set(w * 0.94, h * 0.055, d * 0.36);
    awning.position.set(0, h * 0.72, d * 0.66);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    g.add(veranda, awning);
    for (const px of [-w * 0.42, -w * 0.16, w * 0.16, w * 0.42]) {
      const post = new THREE.Mesh(kit.cylinderGeo, trimMat);
      post.scale.set(w * 0.018, h * 0.58, w * 0.018);
      post.position.set(px, h * 0.41, d * 0.79);
      g.add(post);
    }
  }

  if (chimney) {
    const ch = new THREE.Mesh(kit.boxGeo, wallMat);
    ch.scale.set(w * 0.14, h * 0.72, d * 0.16);
    ch.position.set(w * 0.32, h + h * 0.38, -d * 0.1);
    ch.castShadow = true;
    const chCap = new THREE.Mesh(kit.boxGeo, trimMat);
    chCap.scale.set(w * 0.18, h * 0.06, d * 0.2);
    chCap.position.set(w * 0.32, h + h * 0.72, -d * 0.1);
    const pot = new THREE.Mesh(kit.cylinderGeo, trimMat);
    pot.scale.set(w * 0.045, h * 0.16, w * 0.045);
    pot.position.set(w * 0.32, h + h * 0.81, -d * 0.1);
    g.add(ch, chCap, pot);
  }

  return mergeKitGroup(kit, g);
}

/**
 * Authentic Cape Dutch H-plan manor house for Groot Constantia:
 * whitewashed plaster wings, dark thatched hipped roofs, stepped-scrolled
 * Baroque Anton Anreith central gable, front stoep terrace, and dark shuttered panes.
 */
export function buildCapeDutchManor(
  kit: KitTrackers,
  opts: {
    wallMat: THREE.Material;
    thatchMat: THREE.Material;
    trimMat: THREE.Material;
    shutterMat: THREE.Material;
    winMat: THREE.Material;
    x: number;
    y: number;
    z: number;
    rotY?: number;
    scale?: number;
  }
): THREE.Group {
  const { wallMat, thatchMat, trimMat, shutterMat, winMat, x, y, z, rotY = 0, scale = 1 } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  g.scale.setScalar(scale);

  // Raised stone & slate front stoep terrace
  const stoep = new THREE.Mesh(kit.boxGeo, trimMat);
  stoep.scale.set(0.56, 0.036, 0.44);
  stoep.position.set(0, 0.015, 0.04);
  stoep.receiveShadow = true;
  g.add(stoep);

  // Central cross-hall + forward/rear H-wings
  const mainHall = new THREE.Mesh(kit.boxGeo, wallMat);
  mainHall.scale.set(0.5, 0.145, 0.15);
  mainHall.position.set(0, 0.095, 0);
  mainHall.castShadow = true;
  mainHall.receiveShadow = true;
  g.add(mainHall);

  const mainRoof = new THREE.Mesh(kit.gableRoofGeo, thatchMat);
  mainRoof.scale.set(0.165, 0.125, 0.54);
  mainRoof.rotation.y = Math.PI * 0.5;
  mainRoof.position.set(0, 0.21, 0);
  mainRoof.castShadow = true;
  g.add(mainRoof);

  // Left & right H-wings perpendicular to main facade
  for (const sx of [-0.19, 0.19]) {
    const wing = new THREE.Mesh(kit.boxGeo, wallMat);
    wing.scale.set(0.13, 0.14, 0.34);
    wing.position.set(sx, 0.093, 0);
    wing.castShadow = true;
    const wRoof = new THREE.Mesh(kit.gableRoofGeo, thatchMat);
    wRoof.scale.set(0.145, 0.115, 0.37);
    wRoof.position.set(sx, 0.205, 0);
    wRoof.castShadow = true;
    g.add(wing, wRoof);
  }

  // Ornate Cape Dutch holbol central front gable with dark pediment trim & finial urn
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-0.088, 0);
  gableShape.quadraticCurveTo(-0.082, 0.045, -0.052, 0.068);
  gableShape.quadraticCurveTo(-0.044, 0.115, 0, 0.142);
  gableShape.quadraticCurveTo(0.044, 0.115, 0.052, 0.068);
  gableShape.quadraticCurveTo(0.082, 0.045, 0.088, 0);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.003,
    bevelThickness: 0.003,
  });
  gableGeo.translate(0, 0, -0.012);
  kit.localGeometries.push(gableGeo);

  const centerGable = new THREE.Mesh(gableGeo, wallMat);
  centerGable.position.set(0, 0.155, 0.08);
  centerGable.castShadow = true;
  const coping = new THREE.Mesh(kit.boxGeo, trimMat);
  coping.scale.set(0.048, 0.014, 0.03);
  coping.position.set(0, 0.292, 0.08);
  const finial = new THREE.Mesh(kit.sphereGeo, trimMat);
  finial.scale.setScalar(0.012);
  finial.position.set(0, 0.305, 0.08);
  const backGable = centerGable.clone();
  backGable.position.set(0, 0.155, -0.08);
  const backCoping = coping.clone();
  backCoping.position.set(0, 0.292, -0.08);
  const backFinial = finial.clone();
  backFinial.position.set(0, 0.305, -0.08);
  g.add(centerGable, coping, finial, backGable, backCoping, backFinial);

  // Stepped entry terrace stairs + flanking stoep urns
  const steps = new THREE.Mesh(kit.boxGeo, trimMat);
  steps.scale.set(0.11, 0.024, 0.045);
  steps.position.set(0, 0.012, 0.27);
  g.add(steps);
  for (const sx of [-0.072, 0.072]) {
    const urnBase = new THREE.Mesh(kit.cylinderGeo, wallMat);
    urnBase.scale.set(0.014, 0.024, 0.014);
    urnBase.position.set(sx, 0.044, 0.22);
    const urnCap = new THREE.Mesh(kit.sphereGeo, shutterMat);
    urnCap.scale.setScalar(0.016);
    urnCap.position.set(sx, 0.062, 0.22);
    g.add(urnBase, urnCap);
  }

  // Teak entrance door + arched fanlight transom + flanking dark-shuttered sash windows
  const doorArch = new THREE.Mesh(kit.boxGeo, trimMat);
  doorArch.scale.set(0.046, 0.104, 0.008);
  doorArch.position.set(0, 0.08, 0.075);
  const door = new THREE.Mesh(kit.boxGeo, shutterMat);
  door.scale.set(0.036, 0.088, 0.012);
  door.position.set(0, 0.072, 0.078);
  const fanlight = new THREE.Mesh(kit.boxGeo, winMat);
  fanlight.scale.set(0.032, 0.014, 0.012);
  fanlight.position.set(0, 0.123, 0.079);
  g.add(doorArch, door, fanlight);

  for (const wx of [-0.075, 0.075, -0.19, 0.19]) {
    const wz = Math.abs(wx) > 0.12 ? 0.173 : 0.078;
    const frame = new THREE.Mesh(kit.boxGeo, shutterMat);
    frame.scale.set(0.042, 0.064, 0.01);
    frame.position.set(wx, 0.088, wz);
    const pane = new THREE.Mesh(kit.boxGeo, winMat);
    pane.scale.set(0.026, 0.052, 0.012);
    pane.position.set(wx, 0.088, wz + 0.001);
    const crossV = new THREE.Mesh(kit.boxGeo, wallMat);
    crossV.scale.set(0.004, 0.05, 0.013);
    crossV.position.set(wx, 0.088, wz + 0.0015);
    const crossH = new THREE.Mesh(kit.boxGeo, wallMat);
    crossH.scale.set(0.024, 0.004, 0.013);
    crossH.position.set(wx, 0.088, wz + 0.0015);
    g.add(frame, pane, crossV, crossH);
  }

  // Twin side chimneys + coping caps
  for (const cx of [-0.21, 0.21]) {
    const ch = new THREE.Mesh(kit.boxGeo, wallMat);
    ch.scale.set(0.028, 0.13, 0.028);
    ch.position.set(cx, 0.23, -0.09);
    const chCap = new THREE.Mesh(kit.boxGeo, trimMat);
    chCap.scale.set(0.036, 0.012, 0.036);
    chCap.position.set(cx, 0.298, -0.09);
    g.add(ch, chCap);
  }

  return mergeKitGroup(kit, g);
}

/**
 * Xhosa coastal rondavel with painted lower trim waist, recessed wooden door,
 * arched window, conical overhanging thatched roof, and decorative mud-cap apex.
 */
export function buildXhosaRondavel(
  kit: KitTrackers,
  opts: {
    wallMat: THREE.Material;
    trimBandMat: THREE.Material;
    thatchMat: THREE.Material;
    doorMat: THREE.Material;
    x: number;
    y: number;
    z: number;
    radius?: number;
    rotY?: number;
  }
): THREE.Group {
  const { wallMat, trimBandMat, thatchMat, doorMat, x, y, z, radius = 0.072, rotY = 0 } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  const base = new THREE.Mesh(kit.cylinderGeo, trimBandMat);
  base.scale.set(radius * 1.07, radius * 0.36, radius * 1.07);
  base.position.y = radius * 0.16;
  g.add(base);

  const wall = new THREE.Mesh(kit.cylinderGeo, wallMat);
  wall.scale.set(radius, radius * 0.94, radius);
  wall.position.y = radius * 0.56;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  // Thatch roof cone + lower ring eave skirt + mud-plaster apex cap
  const eaveSkirt = new THREE.Mesh(kit.cylinderGeo, thatchMat);
  eaveSkirt.scale.set(radius * 1.4, radius * 0.14, radius * 1.4);
  eaveSkirt.position.y = radius * 0.95;
  eaveSkirt.castShadow = true;
  const roof = new THREE.Mesh(kit.coneGeo, thatchMat);
  roof.scale.set(radius * 1.38, radius * 1.1, radius * 1.38);
  roof.position.y = radius * 1.44;
  roof.castShadow = true;
  g.add(eaveSkirt, roof);

  const apex = new THREE.Mesh(kit.cylinderGeo, wallMat);
  apex.scale.set(radius * 0.18, radius * 0.16, radius * 0.18);
  apex.position.y = radius * 1.99;
  g.add(apex);

  // Whitewashed doorway jamb surround + wooden plank door + threshold step
  const doorFrame = new THREE.Mesh(kit.boxGeo, trimBandMat);
  doorFrame.scale.set(radius * 0.52, radius * 0.78, 0.008);
  doorFrame.position.set(0, radius * 0.4, radius * 0.96);
  const door = new THREE.Mesh(kit.boxGeo, doorMat);
  door.scale.set(radius * 0.4, radius * 0.72, 0.012);
  door.position.set(0, radius * 0.38, radius * 0.98);
  const threshold = new THREE.Mesh(kit.boxGeo, trimBandMat);
  threshold.scale.set(radius * 0.58, radius * 0.1, 0.022);
  threshold.position.set(0, radius * 0.05, radius * 1.06);
  // Small framed side window
  const winFrame = new THREE.Mesh(kit.boxGeo, trimBandMat);
  winFrame.scale.set(radius * 0.32, radius * 0.32, 0.01);
  winFrame.position.set(radius * 0.72, radius * 0.58, radius * 0.68);
  winFrame.rotation.y = 0.8;
  const winPane = new THREE.Mesh(kit.boxGeo, doorMat);
  winPane.scale.set(radius * 0.22, radius * 0.22, 0.013);
  winPane.position.set(radius * 0.72, radius * 0.58, radius * 0.68);
  winPane.rotation.y = 0.8;
  g.add(doorFrame, door, threshold, winFrame, winPane);

  return mergeKitGroup(kit, g);
}

/**
 * Sculpted Nile Crocodile with snout ridge, eyes, lateral splayed limbs,
 * armored tail, and back scutes (replaces placeholder boxes on iSimangaliso banks).
 */
export function buildNileCrocodile(
  kit: KitTrackers,
  skinMat: THREE.Material,
  ridgeMat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY: number,
  scale = 1
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  g.scale.setScalar(scale);

  // Torso + tapered jaw + sinuous tail
  const torso = new THREE.Mesh(kit.sphereGeo, skinMat);
  torso.scale.set(0.02, 0.011, 0.056);
  torso.position.set(0, 0.012, 0);
  torso.castShadow = true;
  g.add(torso);

  const head = new THREE.Mesh(kit.sphereGeo, skinMat);
  head.scale.set(0.015, 0.01, 0.024);
  head.position.set(0, 0.012, 0.064);
  const snout = new THREE.Mesh(kit.cylinderGeo, skinMat);
  snout.scale.set(0.0085, 0.036, 0.006);
  snout.rotation.x = Math.PI * 0.5;
  snout.position.set(0, 0.01, 0.088);
  g.add(head, snout);

  // Raised brow ridges, nostril bumps & snout tip
  for (const bx of [-0.0085, 0.0085]) {
    const brow = new THREE.Mesh(kit.sphereGeo, ridgeMat);
    brow.scale.set(0.0042, 0.0042, 0.006);
    brow.position.set(bx, 0.02, 0.062);
    const nostril = new THREE.Mesh(kit.sphereGeo, skinMat);
    nostril.scale.set(0.0032, 0.003, 0.004);
    nostril.position.set(bx * 0.52, 0.0135, 0.102);
    g.add(brow, nostril);
  }

  const tail = new THREE.Mesh(kit.coneGeo, skinMat);
  tail.scale.set(0.014, 0.088, 0.009);
  tail.rotation.x = -Math.PI * 0.5;
  tail.rotation.z = 0.14;
  tail.position.set(-0.006, 0.01, -0.075);
  g.add(tail);

  // Double row of pyramidal osteoderm dorsal scutes tapering onto tail
  for (let i = -3; i <= 2; i++) {
    const t = (i + 3) / 5;
    const spread = 0.0065 * (0.65 + 0.35 * Math.sin(t * Math.PI));
    const zPos = i * 0.016 - 0.01;
    for (const sx of [-spread, spread]) {
      const scute = new THREE.Mesh(kit.coneGeo, ridgeMat);
      scute.scale.set(0.0045, 0.007, 0.0055);
      scute.position.set(sx, 0.022, zPos);
      g.add(scute);
    }
  }
  for (let t = 0; t < 3; t++) {
    const crest = new THREE.Mesh(kit.coneGeo, ridgeMat);
    crest.scale.set(0.0035, 0.0065 - t * 0.0012, 0.005);
    crest.position.set(-0.004 - t * 0.002, 0.017 - t * 0.0015, -0.062 - t * 0.016);
    g.add(crest);
  }

  // Articulated upper/lower splayed legs + clawed webbed feet
  for (const lx of [-1, 1]) {
    for (const lz of [-0.028, 0.028]) {
      const upper = new THREE.Mesh(kit.cylinderGeo, skinMat);
      upper.scale.set(0.0055, 0.016, 0.0055);
      upper.position.set(lx * 0.019, 0.009, lz);
      upper.rotation.z = -lx * 0.95;
      upper.rotation.y = lx > 0 ? -0.35 : 0.35;
      const foot = new THREE.Mesh(kit.coneGeo, skinMat);
      foot.scale.set(0.008, 0.011, 0.004);
      foot.position.set(lx * 0.028, 0.004, lz + 0.004);
      foot.rotation.x = Math.PI * 0.5;
      foot.rotation.z = lx > 0 ? -0.35 : 0.35;
      g.add(upper, foot);
    }
  }

  g.userData.animate = (t: number) => {
    tail.rotation.z = 0.14 + Math.sin(t * 1.35) * 0.09;
    torso.scale.y = 0.011 + Math.sin(t * 2.1) * 0.0008;
    head.position.y = 0.012 + Math.sin(t * 1.6) * 0.0009;
  };

  return g;
}

/**
 * Iconic swollen fluted Baobab tree (Mapungubwe Hill & Lowveld) with root buttress flares,
 * crooked splayed crown limbs, and olive-green leaf pads.
 */
export function buildBaobabTree(
  kit: KitTrackers,
  barkMat: THREE.Material,
  leafMat: THREE.Material,
  x: number,
  y: number,
  z: number,
  scale = 1
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  // Root buttresses
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.2;
    const rootFlare = new THREE.Mesh(kit.coneGeo, barkMat);
    rootFlare.scale.set(0.075, 0.2, 0.055);
    rootFlare.position.set(Math.cos(a) * 0.072, 0.085, Math.sin(a) * 0.072);
    rootFlare.rotation.y = a;
    g.add(rootFlare);
  }

  // Bulging fluted bottle-shaped trunk (central cylinder + 3 organic longitudinal rib lobes)
  const trunk = new THREE.Mesh(kit.cylinderGeo, barkMat);
  trunk.scale.set(0.105, 0.44, 0.105);
  trunk.position.y = 0.21;
  trunk.castShadow = true;
  g.add(trunk);
  for (let f = 0; f < 3; f++) {
    const a = (f / 3) * Math.PI * 2 + 0.5;
    const lobe = new THREE.Mesh(kit.cylinderGeo, barkMat);
    lobe.scale.set(0.068, 0.38, 0.068);
    lobe.position.set(Math.cos(a) * 0.048, 0.19, Math.sin(a) * 0.048);
    lobe.castShadow = true;
    g.add(lobe);
  }

  const upperTrunk = new THREE.Mesh(kit.cylinderGeo, barkMat);
  upperTrunk.scale.set(0.088, 0.17, 0.088);
  upperTrunk.position.y = 0.41;
  upperTrunk.castShadow = true;
  g.add(upperTrunk);

  // Gnarled candelabra crown branches + secondary twigs + spreading foliage clusters
  const limbs = [
    [0, 0.18, 0.35, 0.18],
    [1.35, 0.2, 0.32, 0.16],
    [2.6, 0.19, 0.34, 0.19],
    [4.1, 0.17, 0.3, 0.15],
    [5.2, 0.19, 0.33, 0.17],
  ];
  for (let i = 0; i < limbs.length; i++) {
    const [ang, reach, limbLen, crownR] = limbs[i];
    const bx = Math.cos(ang) * reach * 0.55;
    const bz = Math.sin(ang) * reach * 0.55;
    const limb = new THREE.Mesh(kit.cylinderGeo, barkMat);
    limb.scale.set(0.032, limbLen, 0.032);
    limb.position.set(bx, 0.48 + (i % 2) * 0.04, bz);
    limb.rotation.set(Math.sin(ang) * 0.65, 0, -Math.cos(ang) * 0.65);
    limb.castShadow = true;
    const twig = new THREE.Mesh(kit.cylinderGeo, barkMat);
    twig.scale.set(0.018, limbLen * 0.5, 0.018);
    twig.position.set(bx * 1.45, 0.54 + (i % 2) * 0.04, bz * 1.45);
    twig.rotation.set(Math.sin(ang + 0.4) * 0.45, 0, -Math.cos(ang + 0.4) * 0.45);
    g.add(limb, twig);

    const tuft = new THREE.Mesh(kit.foliageGeo, leafMat);
    tuft.scale.set(crownR * 1.2, crownR * 0.54, crownR * 1.05);
    tuft.position.set(
      Math.cos(ang) * (reach + 0.04),
      0.56 + (i % 2) * 0.05,
      Math.sin(ang) * (reach + 0.04)
    );
    tuft.castShadow = true;
    g.add(tuft);
  }
  const crownCap = new THREE.Mesh(kit.foliageGeo, leafMat);
  crownCap.scale.set(0.18, 0.09, 0.18);
  crownCap.position.set(0, 0.64, 0);
  crownCap.castShadow = true;
  g.add(crownCap);

  return mergeKitGroup(kit, g);
}

/**
 * Storms River Mouth suspension bridge with twin painted red-oxide steel A-frame pylons,
 * curved catenary main cables, vertical tension hangar rods, timber plank deck & handrails.
 */
export function buildSuspensionBridge(
  kit: KitTrackers,
  opts: {
    steelMat: THREE.Material;
    timberMat: THREE.Material;
    cableMat: THREE.Material;
    x: number;
    y: number;
    z: number;
    span?: number;
    rotY?: number;
  }
): THREE.Group {
  const { steelMat, timberMat, cableMat, x, y, z, span = 1.12, rotY = 0.24 } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  const half = span * 0.5;
  const pylonX = half * 0.78;
  const towerH = 0.25;
  const deckW = 0.076;

  // Planking deck + transverse plank ribs + anchor abutments + side curbs
  const deck = new THREE.Mesh(kit.boxGeo, timberMat);
  deck.scale.set(span, 0.022, deckW);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);
  const plankCount = Math.max(8, Math.floor(span / 0.065));
  for (let p = 0; p <= plankCount; p++) {
    const px = -half + (p / plankCount) * span;
    const rib = new THREE.Mesh(kit.boxGeo, timberMat);
    rib.scale.set(0.016, 0.008, deckW * 1.04);
    rib.position.set(px, 0.011, 0);
    g.add(rib);
  }
  for (const ax of [-half, half]) {
    const anchor = new THREE.Mesh(kit.boxGeo, steelMat);
    anchor.scale.set(0.052, 0.048, deckW * 1.32);
    anchor.position.set(ax, 0.004, 0);
    g.add(anchor);
  }

  for (const sz of [-deckW * 0.48, deckW * 0.48]) {
    const rail = new THREE.Mesh(kit.boxGeo, steelMat);
    rail.scale.set(span * 0.96, 0.008, 0.006);
    rail.position.set(0, 0.036, sz);
    g.add(rail);
  }

  // Twin A-frame red-oxide towers + horizontal crossbeam + wind bracing X-struts + caps
  for (const px of [-pylonX, pylonX]) {
    for (const sz of [-deckW * 0.52, deckW * 0.52]) {
      const leg = new THREE.Mesh(kit.boxGeo, steelMat);
      leg.scale.set(0.022, towerH, 0.02);
      leg.position.set(px, towerH * 0.35, sz);
      leg.rotation.x = sz > 0 ? 0.08 : -0.08;
      leg.castShadow = true;
      g.add(leg);
    }
    const cross = new THREE.Mesh(kit.boxGeo, steelMat);
    cross.scale.set(0.026, 0.02, deckW * 1.12);
    cross.position.set(px, towerH * 0.78, 0);
    const midCross = new THREE.Mesh(kit.boxGeo, steelMat);
    midCross.scale.set(0.016, 0.012, deckW * 1.02);
    midCross.position.set(px, towerH * 0.48, 0);
    const xBraceA = new THREE.Mesh(kit.boxGeo, steelMat);
    xBraceA.scale.set(0.01, 0.008, deckW * 1.15);
    xBraceA.position.set(px, towerH * 0.63, 0);
    xBraceA.rotation.x = 0.62;
    const xBraceB = new THREE.Mesh(kit.boxGeo, steelMat);
    xBraceB.scale.set(0.01, 0.008, deckW * 1.15);
    xBraceB.position.set(px, towerH * 0.63, 0);
    xBraceB.rotation.x = -0.62;
    g.add(cross, midCross, xBraceA, xBraceB);
  }

  // Twin parabolic main catenary cables + vertical hanger rods
  for (const sz of [-deckW * 0.5, deckW * 0.5]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const cx = -half + t * span;
      let cy: number;
      if (Math.abs(cx) <= pylonX) {
        const u = cx / pylonX;
        cy = 0.048 + u * u * (towerH * 0.78 - 0.048);
      } else {
        const tail = (Math.abs(cx) - pylonX) / (half - pylonX);
        cy = towerH * 0.78 * (1 - tail) + 0.015 * tail;
      }
      pts.push(new THREE.Vector3(cx, cy, sz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 24, 0.0045, 5, false);
    kit.localGeometries.push(tube);
    g.add(new THREE.Mesh(tube, cableMat));

    // Vertical suspension hanger rods across main span
    for (let h = -3; h <= 3; h++) {
      const hx = (h / 4) * pylonX;
      const u = hx / pylonX;
      const topY = 0.048 + u * u * (towerH * 0.78 - 0.048);
      const rodH = Math.max(0.02, topY - 0.01);
      const rod = new THREE.Mesh(kit.cylinderGeo, cableMat);
      rod.scale.set(0.0022, rodH, 0.0022);
      rod.position.set(hx, 0.01 + rodH * 0.5, sz);
      g.add(rod);
    }
  }

  return mergeKitGroup(kit, g);
}

/**
 * Animated scrolling waterfall ribbon (Augrabies, Drakensberg Tugela, Sani Pass, Gariep spillway).
 * Automatically marked `isMist = true` so ground raycasts ignore falling water sheets.
 */
export function buildAnimatedCascade(
  kit: KitTrackers,
  opts: {
    width: number;
    height: number;
    depthBend?: number;
    tint?: string;
    opacity?: number;
    x: number;
    y: number;
    z: number;
    rotY?: number;
    tiltX?: number;
  }
): { mesh: THREE.Mesh; tick: (elapsed: number) => void } {
  const {
    width,
    height,
    depthBend = 0.09,
    tint = '#e7f8ff',
    opacity = 0.9,
    x,
    y,
    z,
    rotY = 0,
    tiltX = 0.16,
  } = opts;
  const tex = getWaterfallTexture().clone();
  tex.needsUpdate = true;
  tex.repeat.set(Math.max(1, width * 4), Math.max(1, height * 2));

  const texInner = getWaterfallTexture().clone();
  texInner.needsUpdate = true;
  texInner.repeat.set(Math.max(1.2, width * 5.2), Math.max(1.2, height * 2.4));
  texInner.offset.x = 0.37;

  const geo = new THREE.PlaneGeometry(width, height, 6, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i);
    // Curve gently outward at top crest and flare toward plunge pool
    const normT = 0.5 - vy / height; // 0 top .. 1 bottom
    const forward = Math.sin(normT * Math.PI * 0.5) * depthBend;
    pos.setZ(i, forward);
  }
  geo.computeVertexNormals();
  kit.localGeometries.push(geo);

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    color: tint,
    emissive: '#8dd4e8',
    emissiveIntensity: 0.24,
    roughness: 0.18,
    envMapIntensity: 1.38,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  mat.userData.noMicroDetail = true;
  mat.customProgramCacheKey = () => 'places_cascade_v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCasTime = WU.t;
    shader.uniforms.uCasSun = WU.sun;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCasUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCasUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vCasUv;
uniform float uCasTime;
uniform float uCasSun;
float pcNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453),b=fract(sin(dot(i+vec2(1.,0.),vec2(127.1,311.7)))*43758.5453),c=fract(sin(dot(i+vec2(0.,1.),vec2(127.1,311.7)))*43758.5453),d=fract(sin(dot(i+vec2(1.,1.),vec2(127.1,311.7)))*43758.5453);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float rX = sin(vCasUv.x * 46.0 + pcNoise(vec2(vCasUv.x * 9.0, vCasUv.y * 14.0 + uCasTime * 3.8)) * 3.2);
  float rY = cos(vCasUv.y * 32.0 + uCasTime * 10.5 + sin(vCasUv.x * 18.0) * 1.6);
  normal = normalize(normal + vec3(rX * 0.14, rY * 0.10, 0.0));
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  float froth = smoothstep(0.42, 0.88, pcNoise(vec2(vCasUv.x * 14.0, vCasUv.y * 9.0 + uCasTime * 3.2)));
  roughnessFactor = mix(0.10, 0.32, froth);
}`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  float sA = 0.5 + 0.5 * sin(vCasUv.x * 38.0 + pcNoise(vec2(vCasUv.x * 6.0, vCasUv.y * 10.0 + uCasTime * 2.4)) * 2.8);
  float sB = 0.5 + 0.5 * sin(vCasUv.x * 74.0 - uCasTime * 1.9);
  float flow = 0.5 + 0.5 * sin(vCasUv.y * 24.0 + uCasTime * 9.5 + sA * 3.0);
  float crest = smoothstep(0.76, 0.98, vCasUv.y);
  float plunge = 1.0 - smoothstep(0.0, 0.32, vCasUv.y);
  outgoingLight = mix(outgoingLight, vec3(0.95, 0.99, 1.0), (flow * 0.40 + sB * 0.14 + crest * 0.30) * mix(0.45, 1.0, uCasSun));
  outgoingLight += vec3(0.14, 0.18, 0.21) * plunge * mix(0.40, 1.0, uCasSun);
}
#include <opaque_fragment>`
      );
  };
  kit.localMaterials.push(mat);

  const veilMat = mat.clone();
  veilMat.map = texInner;
  veilMat.emissiveMap = texInner;
  veilMat.opacity = Math.min(0.72, opacity * 0.65);
  kit.localMaterials.push(veilMat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(tiltX, rotY, 0);
  mesh.renderOrder = 3;
  mesh.userData.isMist = true;
  mesh.userData.noGroundHit = true;

  // Slightly proud frothy curtain adds depth parallax over the core sheet
  const veilMesh = new THREE.Mesh(geo, veilMat);
  veilMesh.position.set(0, 0.005, 0.014);
  veilMesh.scale.set(0.92, 0.98, 1);
  veilMesh.renderOrder = 4;
  veilMesh.userData.isMist = true;
  veilMesh.userData.noGroundHit = true;
  mesh.add(veilMesh);

  // Churning aerated splash crown at the waterfall plunge pool
  const splashGeo = new THREE.RingGeometry(width * 0.28, width * 0.78, 20);
  splashGeo.rotateX(-Math.PI / 2);
  kit.localGeometries.push(splashGeo);
  const splashMat = new THREE.MeshBasicMaterial({
    map: getSoftTexture(),
    color: '#e8f9ff',
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  kit.localMaterials.push(splashMat);
  const splashRing = new THREE.Mesh(splashGeo, splashMat);
  splashRing.position.set(0, -height * 0.47, depthBend * 0.95);
  splashRing.renderOrder = 4;
  splashRing.userData.isMist = true;
  splashRing.userData.noGroundHit = true;
  mesh.add(splashRing);

  // Dual staggered expanding concentric ripple rings radiating from the plunge point
  const rippleGeo = new THREE.RingGeometry(width * 0.42, width * 0.5, 28);
  rippleGeo.rotateX(-Math.PI / 2);
  kit.localGeometries.push(rippleGeo);
  const rippleMatA = new THREE.MeshBasicMaterial({
    color: '#dff7ff',
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rippleMatB = rippleMatA.clone();
  kit.localMaterials.push(rippleMatA, rippleMatB);
  const rippleA = new THREE.Mesh(rippleGeo, rippleMatA);
  const rippleB = new THREE.Mesh(rippleGeo, rippleMatB);
  rippleA.position.set(0, -height * 0.472, depthBend * 0.96);
  rippleB.position.set(0, -height * 0.472, depthBend * 0.96);
  rippleA.renderOrder = 4;
  rippleB.renderOrder = 4;
  rippleA.userData.isMist = true;
  rippleB.userData.isMist = true;
  rippleA.userData.noGroundHit = true;
  rippleB.userData.noGroundHit = true;
  mesh.add(rippleA, rippleB);

  const tick = (elapsed: number) => {
    tex.offset.y = (elapsed * 0.95) % 1;
    texInner.offset.y = (elapsed * 1.28) % 1;
    const pulse = 1 + 0.14 * Math.sin(elapsed * 5.2);
    splashRing.scale.set(pulse, 1, pulse * 0.85);
    splashMat.opacity = 0.46 + 0.18 * Math.sin(elapsed * 4.4);
    const pA = (elapsed * 0.45) % 1;
    const pB = (elapsed * 0.45 + 0.5) % 1;
    const sA = 0.72 + pA * 2.15;
    const sB = 0.72 + pB * 2.15;
    rippleA.scale.set(sA, 1, sA * 0.88);
    rippleB.scale.set(sB, 1, sB * 0.88);
    rippleMatA.opacity = (1 - pA) * (1 - pA) * 0.48;
    rippleMatB.opacity = (1 - pB) * (1 - pB) * 0.48;
  };
  return { mesh, tick };
}

/**
 * Watertight merged slatted timber boardwalk pier deck with individual plank gaps
 * (casting crisp striped shadows onto underlying joists and terrain), twin
 * longitudinal stringers, staggered pier posts, and wooden side rails.
 */
export function buildBoardwalkSection(
  kit: KitTrackers,
  timberMat: THREE.Material,
  x: number,
  y: number,
  z: number,
  length: number,
  width = 0.1,
  rotY = 0
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  const parts: THREE.BufferGeometry[] = [];
  // Individual transverse timber planks with crisp daylight gaps between slats
  const slatPitch = 0.028;
  const slatCount = Math.max(4, Math.floor(length / slatPitch));
  const slatDepth = (length / slatCount) * 0.72;
  for (let i = 0; i < slatCount; i++) {
    const pz = -length * 0.5 + (i + 0.5) * (length / slatCount);
    const plank = new THREE.BoxGeometry(width, 0.011, slatDepth);
    plank.translate(0, 0.042, pz);
    parts.push(plank);
  }
  // Twin longitudinal stringers carrying the slatted deck
  for (const sx of [-width * 0.34, width * 0.34]) {
    const stringer = new THREE.BoxGeometry(0.011, 0.014, length * 0.98);
    stringer.translate(sx, 0.032, 0);
    parts.push(stringer);
  }

  const railSteps = Math.max(2, Math.floor(length / 0.16));
  for (let i = 0; i <= railSteps; i++) {
    const rz = -length * 0.46 + (i / railSteps) * length * 0.92;
    const joist = new THREE.BoxGeometry(width * 1.06, 0.01, 0.012);
    joist.translate(0, 0.022, rz);
    parts.push(joist);
    for (const sx of [-width * 0.45, width * 0.45]) {
      const post = new THREE.BoxGeometry(0.01, 0.088, 0.01);
      post.translate(sx, 0.044, rz);
      parts.push(post);
    }
  }
  for (const sx of [-width * 0.45, width * 0.45]) {
    const midRail = new THREE.BoxGeometry(0.007, 0.007, length * 0.96);
    midRail.translate(sx, 0.064, 0);
    const topRail = new THREE.BoxGeometry(0.01, 0.01, length * 0.96);
    topRail.translate(sx, 0.086, 0);
    parts.push(midRail, topRail);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (merged) {
    kit.localGeometries.push(merged);
    const m = new THREE.Mesh(merged, timberMat);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

/**
 * Instanced grass/fynbos tufts leaning organically over the exposed cutaway rim
 * so turf curls past the sharp edge into the dark humus layer instead of ending
 * in a razor-straight box cut.
 */
export function buildOverhangingRimTufts(
  kit: KitTrackers,
  half: number,
  heightAt: (x: number, z: number) => number,
  waterY: number | undefined,
  colorHex = '#4f6e34'
): THREE.InstancedMesh | null {
  const bladeParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const b = new THREE.ConeGeometry(0.012, 0.062 + (i % 2) * 0.018, 4, 1);
    b.translate(0, 0.031, 0);
    b.rotateZ((i - 1) * 0.28);
    b.rotateX(0.32 + (i % 2) * 0.14);
    b.translate((i - 1) * 0.011, 0, 0);
    bladeParts.push(b);
  }
  const geo = mergeGeometries(bladeParts, false);
  bladeParts.forEach((p) => p.dispose());
  if (!geo) return null;
  kit.localGeometries.push(geo);

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.9,
    metalness: 0,
  });
  mat.userData.naturalSurface = true;
  kit.localMaterials.push(mat);

  const samples: Array<{ x: number; y: number; z: number; ry: number; s: number }> = [];
  const step = 0.22;
  const edge = half - 0.035;
  let idx = 0;
  for (let t = -edge + 0.12; t <= edge - 0.12; t += step) {
    const sides: Array<[number, number, number]> = [
      [t, edge, 0],
      [t, -edge, Math.PI],
      [edge, t, Math.PI * 0.5],
      [-edge, t, -Math.PI * 0.5],
    ];
    for (const [sx, sz, ry] of sides) {
      idx++;
      const jitter = Math.sin(idx * 12.9898) * 0.5;
      const px = sx + (Math.abs(Math.cos(ry)) > 0.5 ? jitter * 0.05 : 0);
      const pz = sz + (Math.abs(Math.sin(ry)) > 0.5 ? jitter * 0.05 : 0);
      const y = heightAt(px, pz);
      if (waterY !== undefined && y <= waterY + 0.025) continue;
      if (idx % 3 === 0) continue; // irregular natural gaps
      samples.push({
        x: px,
        y: y - 0.008,
        z: pz,
        ry: ry + jitter * 0.45,
        s: 0.78 + Math.abs(Math.sin(idx * 7.3)) * 0.65,
      });
    }
  }
  if (!samples.length) return null;

  const mesh = new THREE.InstancedMesh(geo, mat, samples.length);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color(colorHex);
  const tint = new THREE.Color();
  samples.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const v = 0.84 + ((i * 19) % 11) * 0.03;
    tint.copy(c).multiplyScalar(v);
    mesh.setColorAt(i, tint);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.noGroundHit = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Floating notched lily pads with delicate cream/pink lotus blossoms for calm
 * wetland, fountain, and garden water surfaces.
 */
export function buildLilyPadCluster(
  kit: KitTrackers,
  cx: number,
  waterY: number,
  cz: number,
  count = 8,
  spread = 0.24
): THREE.Group {
  const g = new THREE.Group();
  const padGeo = new THREE.CylinderGeometry(
    0.036,
    0.036,
    0.004,
    12,
    1,
    false,
    0.28,
    Math.PI * 1.82
  );
  kit.localGeometries.push(padGeo);
  const padMat = new THREE.MeshStandardMaterial({
    color: '#4e7d3c',
    roughness: 0.62,
    metalness: 0.04,
  });
  const petalMat = new THREE.MeshStandardMaterial({
    color: '#fff4f0',
    roughness: 0.5,
    metalness: 0.02,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: '#f2c14e',
    roughness: 0.65,
    metalness: 0.02,
  });
  kit.localMaterials.push(padMat, petalMat, coreMat);

  const pads = new THREE.InstancedMesh(padGeo, padMat, count);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + 0.5;
    const r = Math.sqrt((i + 0.5) / count) * spread;
    const px = cx + Math.cos(a) * r;
    const pz = cz + Math.sin(a) * r;
    const s = 0.68 + ((i * 13) % 7) * 0.09;
    dummy.position.set(px, waterY + 0.005, pz);
    dummy.rotation.set(0, a * 1.7, 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    pads.setMatrixAt(i, dummy.matrix);
    tint.set(i % 2 === 0 ? '#55843f' : '#3f6e33');
    pads.setColorAt(i, tint);

    if (i % 3 === 0) {
      const blossom = new THREE.Group();
      blossom.position.set(px, waterY + 0.011, pz);
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        const petal = new THREE.Mesh(kit.sphereGeo, petalMat);
        petal.scale.set(0.011, 0.005, 0.018);
        petal.position.set(Math.cos(pa) * 0.012, 0.002, Math.sin(pa) * 0.012);
        petal.rotation.set(-0.25, -pa, 0);
        blossom.add(petal);
      }
      const core = new THREE.Mesh(kit.sphereGeo, coreMat);
      core.scale.setScalar(0.008);
      core.position.y = 0.006;
      blossom.add(core);
      g.add(mergeKitGroup(kit, blossom));
    }
  }
  pads.instanceMatrix.needsUpdate = true;
  if (pads.instanceColor) pads.instanceColor.needsUpdate = true;
  pads.receiveShadow = true;
  pads.userData.noGroundHit = true;
  pads.computeBoundingSphere();
  g.add(pads);
  return g;
}

/**
 * Nestled shoreline stone & damp pebble collar softening land-to-water transitions.
 */
export function buildEdgePebbleCollar(
  kit: KitTrackers,
  half: number,
  heightAt: (x: number, z: number) => number,
  waterY: number,
  count = 26
): THREE.InstancedMesh | null {
  const stoneGeo = new THREE.DodecahedronGeometry(0.036, 0);
  kit.localGeometries.push(stoneGeo);
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#8f8474',
    roughness: 0.72,
    metalness: 0.04,
  });
  kit.localMaterials.push(stoneMat);

  const pts: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
    wet: boolean;
  }> = [];
  for (let i = 0; i < count * 5 && pts.length < count; i++) {
    const a = i * 2.39996;
    const r = (0.18 + ((i * 37) % 100) / 130) * (half * 0.96);
    const px = Math.cos(a) * r;
    const pz = Math.sin(a) * r;
    if (Math.abs(px) > half - 0.08 || Math.abs(pz) > half - 0.08) continue;
    const y = heightAt(px, pz);
    if (y >= waterY - 0.03 && y <= waterY + 0.075) {
      pts.push({
        x: px,
        y: y + 0.002,
        z: pz,
        sx: 0.75 + ((i * 17) % 9) * 0.14,
        sy: 0.36 + ((i * 7) % 5) * 0.06,
        sz: 0.72 + ((i * 23) % 8) * 0.13,
        ry: a * 1.3,
        wet: y <= waterY + 0.025,
      });
    }
  }
  if (!pts.length) return null;
  const mesh = new THREE.InstancedMesh(stoneGeo, stoneMat, pts.length);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  pts.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.set(p.sx, p.sy, p.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    // Darken wet shoreline stones near water level like the reference basin lip
    c.set(p.wet ? '#4e4942' : '#9c907f');
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.noGroundHit = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Exposed storm-drain pipe cross-sections and optional recessed masonry culvert
 * arch embedded flush into the geological cutaway wall.
 */
export function buildCutawayPipesAndCulverts(
  kit: KitTrackers,
  half: number,
  baseY: number,
  heightAt: (x: number, z: number) => number,
  opts: { culvert?: boolean; warmGlow?: boolean; face?: 'front' | 'right' } = {}
): THREE.Group {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#9b968a',
    roughness: 0.9,
    metalness: 0.04,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#5a4d42',
    roughness: 0.72,
    metalness: 0.48,
  });
  const boreMat = new THREE.MeshStandardMaterial({
    color: '#17191d',
    roughness: 0.96,
    metalness: 0.05,
  });
  const glowMat = opts.warmGlow ? new THREE.MeshBasicMaterial({ color: '#ffbe66' }) : null;
  kit.localMaterials.push(concreteMat, ironMat, boreMat);
  if (glowMat) kit.localMaterials.push(glowMat);

  const faceRight = opts.face === 'right';
  const placeOnFace = (m: THREE.Object3D, along: number, y: number, out = 0.014) => {
    if (faceRight) {
      m.position.set(half + out, y, along);
      m.rotation.z = -Math.PI / 2;
    } else {
      m.position.set(along, y, half + out);
      m.rotation.x = Math.PI / 2;
    }
  };

  // Twin parallel underground service mains (one concrete storm pipe, one iron water main)
  const pipeSpecs: Array<{ along: number; r: number; t: number; mat: THREE.Material }> = [
    { along: -0.58, r: 0.058, t: 0.36, mat: concreteMat },
    { along: -0.4, r: 0.036, t: 0.42, mat: ironMat },
  ];
  for (const spec of pipeSpecs) {
    const rimY = faceRight ? heightAt(half - 0.05, spec.along) : heightAt(spec.along, half - 0.05);
    const py = baseY + Math.max(0.12, (rimY - baseY) * spec.t);
    const sleeveGeo = new THREE.CylinderGeometry(spec.r, spec.r, 0.044, 16);
    const flangeGeo = new THREE.CylinderGeometry(spec.r * 1.18, spec.r * 1.18, 0.014, 16);
    const boreGeo = new THREE.CylinderGeometry(spec.r * 0.72, spec.r * 0.72, 0.048, 14);
    kit.localGeometries.push(sleeveGeo, flangeGeo, boreGeo);
    const sleeve = new THREE.Mesh(sleeveGeo, spec.mat);
    const flange = new THREE.Mesh(flangeGeo, spec.mat);
    const bore = new THREE.Mesh(boreGeo, boreMat);
    placeOnFace(sleeve, spec.along, py, 0.014);
    placeOnFace(flange, spec.along, py, 0.022);
    placeOnFace(bore, spec.along, py, 0.017);
    sleeve.castShadow = true;
    flange.castShadow = true;
    sleeve.receiveShadow = true;
    g.add(sleeve, flange, bore);
  }

  // Optional arched masonry culvert / service tunnel portal with subtle interior warmth
  if (opts.culvert) {
    const along = 0.56;
    const rimY = faceRight ? heightAt(half - 0.05, along) : heightAt(along, half - 0.05);
    const cy = baseY + Math.max(0.14, (rimY - baseY) * 0.34);
    const archGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.042, 16, 1, false, 0, Math.PI);
    const boreGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.048, 14, 1, false, 0, Math.PI);
    const sillGeo = new THREE.BoxGeometry(0.26, 0.022, 0.052);
    kit.localGeometries.push(archGeo, boreGeo, sillGeo);

    const arch = new THREE.Mesh(archGeo, concreteMat);
    const bore = new THREE.Mesh(boreGeo, boreMat);
    const sill = new THREE.Mesh(sillGeo, concreteMat);
    if (faceRight) {
      arch.position.set(half + 0.014, cy, along);
      arch.rotation.set(Math.PI / 2, 0, -Math.PI / 2);
      bore.position.set(half + 0.018, cy, along);
      bore.rotation.set(Math.PI / 2, 0, -Math.PI / 2);
      sill.position.set(half + 0.016, cy - 0.008, along);
      sill.rotation.y = Math.PI / 2;
    } else {
      arch.position.set(along, cy, half + 0.014);
      arch.rotation.set(Math.PI / 2, 0, 0);
      bore.position.set(along, cy, half + 0.018);
      bore.rotation.set(Math.PI / 2, 0, 0);
      sill.position.set(along, cy - 0.008, half + 0.016);
    }
    arch.castShadow = true;
    arch.receiveShadow = true;
    sill.castShadow = true;
    g.add(arch, bore, sill);

    if (glowMat) {
      const lampGeo = new THREE.SphereGeometry(0.018, 8, 6);
      kit.localGeometries.push(lampGeo);
      const lamp = new THREE.Mesh(lampGeo, glowMat);
      placeOnFace(lamp, along, cy + 0.036, 0.028);
      g.add(lamp);
    }
  }

  g.traverse((o) => {
    o.userData.noGroundHit = true;
  });
  return mergeKitGroup(kit, g);
}

/**
 * Slender timber utility pole line with crossarms, ceramic insulators, and
 * sagging catenary wires running cleanly across a diorama.
 */
export function buildPowerPoleLine(
  kit: KitTrackers,
  points: ReadonlyArray<readonly [number, number]>,
  heightAt: (x: number, z: number) => number,
  poleHeight = 0.38
): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#5b4532',
    roughness: 0.9,
    metalness: 0.0,
  });
  const wireMat = new THREE.MeshStandardMaterial({
    color: '#1e2228',
    roughness: 0.52,
    metalness: 0.65,
  });
  const insulatorMat = new THREE.MeshStandardMaterial({
    color: '#cfd8dc',
    roughness: 0.25,
    metalness: 0.08,
  });
  kit.localMaterials.push(woodMat, wireMat, insulatorMat);

  const anchors: Array<{
    base: THREE.Vector3;
    top: THREE.Vector3;
    left: THREE.Vector3;
    right: THREE.Vector3;
  }> = [];
  for (let i = 0; i < points.length; i++) {
    const [px, pz] = points[i];
    const py = heightAt(px, pz);
    const next = points[Math.min(i + 1, points.length - 1)];
    const prev = points[Math.max(i - 1, 0)];
    const dirX = next[0] - prev[0];
    const dirZ = next[1] - prev[1];
    const yaw = Math.atan2(dirX, dirZ);
    const perpX = Math.cos(yaw);
    const perpZ = -Math.sin(yaw);

    const poleGeo = new THREE.CylinderGeometry(0.011, 0.016, poleHeight, 6);
    const armGeo = new THREE.BoxGeometry(0.14, 0.014, 0.014);
    kit.localGeometries.push(poleGeo, armGeo);

    const pole = new THREE.Mesh(poleGeo, woodMat);
    pole.position.set(px, py + poleHeight * 0.5 - 0.02, pz);
    pole.castShadow = true;
    g.add(pole);

    const armY = py + poleHeight - 0.055;
    const arm = new THREE.Mesh(armGeo, woodMat);
    arm.position.set(px, armY, pz);
    arm.rotation.y = yaw;
    arm.castShadow = true;
    g.add(arm);

    const left = new THREE.Vector3(px - perpX * 0.055, armY + 0.014, pz - perpZ * 0.055);
    const right = new THREE.Vector3(px + perpX * 0.055, armY + 0.014, pz + perpZ * 0.055);
    const insGeo = new THREE.CylinderGeometry(0.006, 0.007, 0.016, 6);
    kit.localGeometries.push(insGeo);
    for (const pt of [left, right]) {
      const ins = new THREE.Mesh(insGeo, insulatorMat);
      ins.position.copy(pt);
      g.add(ins);
    }
    anchors.push({
      base: new THREE.Vector3(px, py, pz),
      top: new THREE.Vector3(px, armY + 0.014, pz),
      left,
      right,
    });
  }

  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    for (const pair of [
      [a.left, b.left],
      [a.right, b.right],
    ] as const) {
      const mid = pair[0].clone().lerp(pair[1], 0.5);
      mid.y -= 0.055;
      const curve = new THREE.QuadraticBezierCurve3(pair[0], mid, pair[1]);
      const tubeGeo = new THREE.TubeGeometry(curve, 12, 0.0028, 4, false);
      kit.localGeometries.push(tubeGeo);
      const wire = new THREE.Mesh(tubeGeo, wireMat);
      g.add(wire);
    }
  }

  g.traverse((o) => {
    o.userData.noGroundHit = true;
  });
  return mergeKitGroup(kit, g);
}

/**
 * Classic miniature wooden stave water tower on braced stilts with iron hoops
 * and conical cap for urban, mining, and village skyline detail.
 */
export function buildRooftopWaterTower(
  kit: KitTrackers,
  x: number,
  y: number,
  z: number,
  scale = 1
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  const staveMat = new THREE.MeshStandardMaterial({
    color: '#8c6b4b',
    roughness: 0.88,
    metalness: 0.02,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#5a6066',
    roughness: 0.72,
    metalness: 0.35,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#343a40',
    roughness: 0.48,
    metalness: 0.72,
  });
  kit.localMaterials.push(staveMat, roofMat, steelMat);

  const legGeo = new THREE.CylinderGeometry(0.006, 0.008, 0.14, 5);
  const deckGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.012, 12);
  const tankGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.11, 14);
  const coneGeo = new THREE.ConeGeometry(0.072, 0.058, 14);
  const hoopGeo = new THREE.TorusGeometry(0.063, 0.003, 5, 16);
  hoopGeo.rotateX(Math.PI / 2);
  kit.localGeometries.push(legGeo, deckGeo, tankGeo, coneGeo, hoopGeo);

  for (const [lx, lz] of [
    [-0.044, -0.044],
    [0.044, -0.044],
    [-0.044, 0.044],
    [0.044, 0.044],
  ]) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx, 0.07, lz);
    leg.castShadow = true;
    g.add(leg);
  }
  const deck = new THREE.Mesh(deckGeo, steelMat);
  deck.position.y = 0.142;
  const tank = new THREE.Mesh(tankGeo, staveMat);
  tank.position.y = 0.203;
  tank.castShadow = true;
  tank.receiveShadow = true;
  const cap = new THREE.Mesh(coneGeo, roofMat);
  cap.position.y = 0.285;
  cap.castShadow = true;
  g.add(deck, tank, cap);

  for (const hy of [0.168, 0.202, 0.238]) {
    const hoop = new THREE.Mesh(hoopGeo, steelMat);
    hoop.position.y = hy;
    g.add(hoop);
  }
  return mergeKitGroup(kit, g);
}

/**
 * Multi-branch bare seasonal tree skeleton (optionally lightly frosted) breaking
 * up uniform rounded green canopies in highland and dry-season dioramas.
 */
export function buildBareWinterTree(
  kit: KitTrackers,
  x: number,
  y: number,
  z: number,
  scale = 1,
  frosted = false
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  const barkMat = new THREE.MeshStandardMaterial({
    color: frosted ? '#6c727a' : '#4a3d33',
    roughness: 0.94,
    metalness: 0,
  });
  kit.localMaterials.push(barkMat);

  const trunkGeo = new THREE.CylinderGeometry(0.012, 0.024, 0.22, 6);
  trunkGeo.translate(0, 0.11, 0);
  const bGeo = new THREE.CylinderGeometry(0.004, 0.01, 0.14, 5);
  bGeo.translate(0, 0.07, 0);
  kit.localGeometries.push(trunkGeo, bGeo);

  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = true;
  g.add(trunk);

  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + x * 2.1;
    const h = 0.12 + (i % 3) * 0.038;
    const limb = new THREE.Mesh(bGeo, barkMat);
    limb.position.set(0, h, 0);
    limb.rotation.set(0.45 + (i % 2) * 0.18, a, 0.12);
    limb.scale.setScalar(0.82 + (i % 3) * 0.16);
    limb.castShadow = true;
    g.add(limb);

    const twig = new THREE.Mesh(bGeo, barkMat);
    twig.position.set(Math.sin(a) * 0.06, h + 0.08, Math.cos(a) * 0.06);
    twig.rotation.set(0.65, a + 0.7, -0.2);
    twig.scale.setScalar(0.55);
    g.add(twig);
  }

  if (frosted) {
    const frostMat = new THREE.MeshStandardMaterial({
      color: '#eaf1f7',
      roughness: 0.82,
      metalness: 0,
    });
    kit.localMaterials.push(frostMat);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.25 + 0.4;
      const puff = new THREE.Mesh(kit.foliageGeo, frostMat);
      puff.position.set(Math.cos(a) * 0.065, 0.24 + (i % 2) * 0.05, Math.sin(a) * 0.065);
      puff.scale.setScalar(0.055);
      g.add(puff);
    }
  }
  g.traverse((o) => {
    o.userData.noGroundHit = true;
  });
  return mergeKitGroup(kit, g);
}

/**
 * Stepped dark highland conifer tree with irregular radial tiers and optional
 * pale slope-top frost/snow dusting.
 */
export function buildLayeredConifer(
  kit: KitTrackers,
  x: number,
  y: number,
  z: number,
  scale = 1,
  snowDust = false
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  const barkMat = new THREE.MeshStandardMaterial({ color: '#4d3a2c', roughness: 0.94 });
  const pineMat = new THREE.MeshStandardMaterial({ color: '#27422c', roughness: 0.9 });
  const snowMat = snowDust
    ? new THREE.MeshStandardMaterial({ color: '#e8eff5', roughness: 0.84 })
    : null;
  kit.localMaterials.push(barkMat, pineMat);
  if (snowMat) kit.localMaterials.push(snowMat);

  const trunkGeo = new THREE.CylinderGeometry(0.011, 0.018, 0.14, 6);
  trunkGeo.translate(0, 0.07, 0);
  kit.localGeometries.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = true;
  g.add(trunk);

  const tiers = [
    { y: 0.12, r: 0.095, h: 0.12 },
    { y: 0.19, r: 0.078, h: 0.11 },
    { y: 0.255, r: 0.058, h: 0.1 },
    { y: 0.31, r: 0.038, h: 0.085 },
  ];
  tiers.forEach((tier, idx) => {
    const cg = new THREE.ConeGeometry(tier.r, tier.h, 7);
    kit.localGeometries.push(cg);
    const m = new THREE.Mesh(cg, pineMat);
    m.position.y = tier.y;
    m.rotation.y = idx * 0.65 + x * 1.4;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    if (snowMat) {
      const sg = new THREE.ConeGeometry(tier.r * 0.68, tier.h * 0.42, 7);
      kit.localGeometries.push(sg);
      const sm = new THREE.Mesh(sg, snowMat);
      sm.position.y = tier.y + tier.h * 0.28;
      sm.rotation.y = m.rotation.y;
      g.add(sm);
    }
  });
  g.traverse((o) => {
    o.userData.noGroundHit = true;
  });
  return mergeKitGroup(kit, g);
}

/**
 * Lightweight instanced drifting micro-particles (autumn leaves, sea spray, or
 * warm dust motes) that rise past the rigid diorama cube rim for living motion.
 */
export function buildRimBreezeParticles(
  kit: KitTrackers,
  half: number,
  baseY: number,
  count: number,
  colorHex: string,
  size = 0.022,
  speed = 0.24
): { mesh: THREE.InstancedMesh; tick: (elapsed: number) => void } {
  const geo = new THREE.PlaneGeometry(size, size * 0.72);
  kit.localGeometries.push(geo);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  kit.localMaterials.push(mat);

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.userData.noGroundHit = true;
  mesh.userData.isMist = true;
  mesh.userData.noShadow = true;
  mesh.renderOrder = 5;

  const seeds = Array.from({ length: count }, (_, i) => ({
    ax: Math.sin(i * 12.9898 + 1.1) * (half * 0.86),
    az: Math.cos(i * 78.233 + 2.3) * (half * 0.86),
    phase: (i * 0.37) % 1,
    lift: 0.55 + ((i * 17) % 11) * 0.09,
    spin: 1.2 + ((i * 13) % 7) * 0.35,
  }));
  const dummy = new THREE.Object3D();

  const update = (elapsed: number) => {
    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      const p = (s.phase + elapsed * speed * 0.22) % 1;
      const swayX = Math.sin(elapsed * 0.9 + i * 1.4) * 0.16;
      const swayZ = Math.cos(elapsed * 0.75 + i * 1.9) * 0.14;
      dummy.position.set(
        s.ax + swayX + (p - 0.5) * 0.42,
        baseY + p * s.lift,
        s.az + swayZ + (p - 0.5) * 0.18
      );
      dummy.rotation.set(elapsed * s.spin, elapsed * s.spin * 0.7 + i, i * 0.5);
      const fade = Math.sin(p * Math.PI);
      dummy.scale.setScalar(0.55 + fade * 0.75);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  mesh.computeBoundingSphere();
  return { mesh, tick: update };
}
