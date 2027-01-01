import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mergeByMaterial } from './builders/geometryMerge';
import type { KitTrackers } from './placesDioramaKit';

function mergeExtrasGroup(kit: KitTrackers, g: THREE.Group): THREE.Group {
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

function tagNoGroundHit(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    o.userData.noGroundHit = true;
  });
}

function makeMat(
  kit: KitTrackers,
  color: string,
  roughness = 0.85,
  metalness = 0
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  kit.localMaterials.push(m);
  return m;
}

/**
 * Protruding 3D sedimentary rock shelves, angular shale chips, and mineral
 * outcrops breaking the flat vertical cutaway soil wall silhouette.
 */
export function buildCutawayStrataOutcrops(
  kit: KitTrackers,
  half: number,
  baseY: number,
  heightAt: (x: number, z: number) => number,
  waterY: number | undefined,
  tintHex = '#9e8462'
): THREE.InstancedMesh | null {
  const ledgeGeo = new THREE.DodecahedronGeometry(0.055, 0);
  kit.localGeometries.push(ledgeGeo);
  const mat = makeMat(kit, tintHex, 0.9, 0.04);
  const wl = waterY ?? -99;

  const samples: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
    col: string;
  }> = [];

  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < 6; i++) {
      const along = -half + 0.34 + i * ((half * 2 - 0.68) / 5);
      const px = side === 0 ? along : side === 1 ? along : side === 2 ? half : -half;
      const pz = side === 0 ? half : side === 1 ? -half : along;
      const topY = heightAt(px * 0.96, pz * 0.96);
      if (topY <= wl + 0.16) continue;
      const seed = side * 31 + i * 17;
      const bandT = 0.24 + ((seed * 13) % 58) / 100;
      const oy = baseY + Math.max(0.08, (topY - baseY) * bandT);
      const isQuartz = i === 3 && side % 2 === 0;
      const jut = isQuartz ? 0.012 : 0.018;
      samples.push({
        x: px + (side === 2 ? jut : side === 3 ? -jut : 0),
        y: oy,
        z: pz + (side === 0 ? jut : side === 1 ? -jut : 0),
        sx: side < 2 ? 1.55 + ((seed * 7) % 10) * 0.14 : 0.42,
        sy: 0.28 + ((seed * 5) % 6) * 0.06,
        sz: side < 2 ? 0.42 : 1.55 + ((seed * 7) % 10) * 0.14,
        ry: ((seed % 7) - 3) * 0.08,
        col: isQuartz ? '#e6decb' : i % 2 === 0 ? tintHex : '#635b52',
      });
    }
  }
  if (!samples.length) return null;

  const mesh = new THREE.InstancedMesh(ledgeGeo, mat, samples.length);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  samples.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.ry, 0);
    dummy.scale.set(p.sx, p.sy, p.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.set(p.col);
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
 * Exposed 3D dangling root tendrils curling beneath the dark humus rim plus
 * stepped concrete foundation footings and conduit bundles on built slices.
 */
export function buildCutawaySubsurfaceDetails(
  kit: KitTrackers,
  half: number,
  baseY: number,
  heightAt: (x: number, z: number) => number,
  waterY: number | undefined,
  withFootings: boolean
): THREE.Group {
  const g = new THREE.Group();
  const rootMat = makeMat(kit, '#695238', 0.96);
  const concreteMat = makeMat(kit, '#8c887d', 0.92);
  const copperMat = makeMat(kit, '#9a6845', 0.42, 0.72);
  const wl = waterY ?? -99;

  // Delicate curved 3D soil roots peeking over the upper edge
  for (let i = 0; i < 10; i++) {
    const along = -half + 0.28 + i * ((half * 2 - 0.56) / 9);
    const faceRight = i % 2 === 1;
    const rx = faceRight ? half + 0.008 : along;
    const rz = faceRight ? along : half + 0.008;
    const topY = heightAt(rx * 0.95, rz * 0.95);
    if (topY <= wl + 0.14) continue;
    const len = 0.09 + ((i * 19) % 7) * 0.022;
    const sway = ((i % 3) - 1) * 0.025;
    const p0 = new THREE.Vector3(rx, topY - 0.01, rz);
    const p1 = new THREE.Vector3(
      rx + (faceRight ? 0.022 : sway),
      topY - len * 0.55,
      rz + (faceRight ? sway : 0.022)
    );
    const p2 = new THREE.Vector3(
      rx + (faceRight ? 0.01 : sway * 1.4),
      topY - len,
      rz + (faceRight ? sway * 1.4 : 0.01)
    );
    const tube = new THREE.TubeGeometry(
      new THREE.QuadraticBezierCurve3(p0, p1, p2),
      6,
      0.0055,
      4,
      false
    );
    kit.localGeometries.push(tube);
    const m = new THREE.Mesh(tube, rootMat);
    m.castShadow = true;
    g.add(m);
  }

  if (withFootings) {
    // Twin stepped concrete foundation piers + triple copper/steel conduit bundle
    for (const along of [-0.92, 0.96]) {
      const topY = heightAt(along, half - 0.06);
      if (topY <= wl + 0.16) continue;
      const pierGeo = new THREE.BoxGeometry(0.18, 0.14, 0.036);
      const footGeo = new THREE.BoxGeometry(0.24, 0.048, 0.048);
      kit.localGeometries.push(pierGeo, footGeo);
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.position.set(along, topY - 0.09, half + 0.012);
      const foot = new THREE.Mesh(footGeo, concreteMat);
      foot.position.set(along, topY - 0.17, half + 0.016);
      pier.castShadow = true;
      foot.castShadow = true;
      g.add(pier, foot);
    }

    const condTop = heightAt(0.12, half - 0.06);
    if (condTop > wl + 0.18) {
      const cy = baseY + Math.max(0.14, (condTop - baseY) * 0.56);
      const cGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.042, 8);
      kit.localGeometries.push(cGeo);
      for (const [dx, dy] of [
        [-0.02, 0],
        [0.02, 0],
        [0, 0.024],
      ]) {
        const pipe = new THREE.Mesh(cGeo, copperMat);
        pipe.position.set(0.12 + dx, cy + dy, half + 0.015);
        pipe.rotation.x = Math.PI / 2;
        g.add(pipe);
      }
    }
  }

  tagNoGroundHit(g);
  return mergeExtrasGroup(kit, g);
}

/**
 * Sculpted 3D breaking whitewater foam lip & crest rollers lining coastal
 * ocean cutaway edges so water blocks read like frozen glass & seafoam.
 */
export function buildCoastalSurfBreak(
  kit: KitTrackers,
  half: number,
  waterY: number,
  heightAt: (x: number, z: number) => number
): { mesh: THREE.InstancedMesh; tick: (elapsed: number) => void } | null {
  const geo = new THREE.SphereGeometry(0.036, 7, 5);
  kit.localGeometries.push(geo);
  const mat = new THREE.MeshStandardMaterial({
    color: '#eef8ff',
    roughness: 0.42,
    metalness: 0.02,
    transparent: true,
    opacity: 0.88,
  });
  kit.localMaterials.push(mat);

  const spots: Array<{ x: number; z: number; s: number; phase: number }> = [];
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < 11; i++) {
      const along = -half + 0.14 + i * ((half * 2 - 0.28) / 10);
      const px = side === 0 ? along : side === 1 ? along : side === 2 ? half - 0.04 : -half + 0.04;
      const pz = side === 0 ? half - 0.04 : side === 1 ? -half + 0.04 : along;
      const h = heightAt(px, pz);
      if (h >= waterY - 0.04) continue;
      spots.push({
        x: px,
        z: pz,
        s: 0.72 + ((side * 13 + i * 7) % 9) * 0.11,
        phase: (side * 1.4 + i * 0.65) % (Math.PI * 2),
      });
    }
  }
  if (!spots.length) return null;

  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  mesh.userData.noGroundHit = true;
  mesh.userData.isMist = true;
  const dummy = new THREE.Object3D();

  const update = (elapsed: number) => {
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      const bob = Math.sin(elapsed * 2.1 + s.phase);
      dummy.position.set(s.x, waterY + 0.012 + bob * 0.008, s.z);
      dummy.scale.set(s.s * (1.25 + bob * 0.12), s.s * (0.48 + bob * 0.1), s.s * 0.9);
      dummy.rotation.set(0, s.phase, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  mesh.computeBoundingSphere();
  return { mesh, tick: update };
}

/**
 * Classic South African lattice steel farm windpump with rotating multi-blade
 * turbine wheel, tail vane, and galvanized corrugated reservoir tank.
 */
export function buildKarooWindpump(
  kit: KitTrackers,
  x: number,
  y: number,
  z: number,
  scale = 1
): { group: THREE.Group; tick: (elapsed: number) => void } {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.scale.setScalar(scale);

  const steelMat = makeMat(kit, '#69727a', 0.45, 0.72);
  const zincMat = makeMat(kit, '#9aa5ad', 0.42, 0.65);
  const vaneMat = makeMat(kit, '#b34b3c', 0.62, 0.2);

  const staticG = new THREE.Group();
  const h = 0.52;
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const legGeo = new THREE.CylinderGeometry(0.004, 0.006, h, 4);
    kit.localGeometries.push(legGeo);
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(sx * 0.044, h * 0.48, sz * 0.044);
    leg.rotation.set(sz * -0.11, 0, sx * 0.11);
    leg.castShadow = true;
    staticG.add(leg);
  }
  for (const gy of [0.14, 0.28, 0.4]) {
    const w = 0.11 - gy * 0.12;
    const barGeo = new THREE.BoxGeometry(w, 0.006, w);
    kit.localGeometries.push(barGeo);
    const brace = new THREE.Mesh(barGeo, steelMat);
    brace.position.y = gy;
    staticG.add(brace);
  }
  // Cylindrical galvanized farm tank beside the lattice tower
  const tankGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.072, 16);
  const padGeo = new THREE.CylinderGeometry(0.1, 0.108, 0.018, 16);
  kit.localGeometries.push(tankGeo, padGeo);
  const pad = new THREE.Mesh(padGeo, makeMat(kit, '#877f72', 0.92));
  pad.position.set(0.16, 0.009, 0.02);
  const tank = new THREE.Mesh(tankGeo, zincMat);
  tank.position.set(0.16, 0.054, 0.02);
  tank.castShadow = true;
  tank.receiveShadow = true;
  // Tail vane
  const tailGeo = new THREE.BoxGeometry(0.006, 0.075, 0.12);
  kit.localGeometries.push(tailGeo);
  const tail = new THREE.Mesh(tailGeo, vaneMat);
  tail.position.set(0, h + 0.01, -0.095);
  tail.castShadow = true;
  staticG.add(pad, tank, tail);
  group.add(mergeExtrasGroup(kit, staticG));

  // Animated multi-blade turbine rotor
  const rotor = new THREE.Group();
  rotor.position.set(0, h + 0.01, 0.048);
  const bladeGeo = new THREE.BoxGeometry(0.024, 0.11, 0.003);
  bladeGeo.translate(0, 0.068, 0);
  const hubGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.02, 10);
  hubGeo.rotateX(Math.PI / 2);
  kit.localGeometries.push(bladeGeo, hubGeo);
  rotor.add(new THREE.Mesh(hubGeo, steelMat));
  for (let i = 0; i < 10; i++) {
    const b = new THREE.Mesh(bladeGeo, zincMat);
    b.rotation.z = (i / 10) * Math.PI * 2;
    b.rotation.y = 0.25;
    rotor.add(b);
  }
  rotor.castShadow = true;
  group.add(rotor);
  tagNoGroundHit(group);

  return {
    group,
    tick: (elapsed: number) => {
      rotor.rotation.z = elapsed * 2.1;
    },
  };
}

/**
 * Weathered dressed-stone arch footbridge with raised parapets and keystone rim.
 */
export function buildStoneArchFootbridge(
  kit: KitTrackers,
  x: number,
  y: number,
  z: number,
  length = 0.48,
  width = 0.16,
  rotY = 0
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  const stoneMat = makeMat(kit, '#b3a389', 0.9);
  const capMat = makeMat(kit, '#cec0a8', 0.86);

  const deckParts: THREE.BufferGeometry[] = [];
  const segs = 10;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1) - 0.5;
    const archY = Math.cos(t * Math.PI) * 0.055;
    const slab = new THREE.BoxGeometry(length / segs + 0.012, 0.026, width);
    slab.translate(t * length, archY + 0.036, 0);
    deckParts.push(slab);
    for (const sz of [-1, 1]) {
      const wall = new THREE.BoxGeometry(length / segs + 0.01, 0.048, 0.02);
      wall.translate(t * length, archY + 0.068, sz * (width * 0.44));
      deckParts.push(wall);
    }
  }
  const merged = mergeGeometries(deckParts, false);
  deckParts.forEach((p) => p.dispose());
  if (merged) {
    kit.localGeometries.push(merged);
    const m = new THREE.Mesh(merged, stoneMat);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  const keyGeo = new THREE.BoxGeometry(0.048, 0.062, width * 1.08);
  kit.localGeometries.push(keyGeo);
  const key = new THREE.Mesh(keyGeo, capMat);
  key.position.y = 0.095;
  key.castShadow = true;
  g.add(key);

  tagNoGroundHit(g);
  return mergeExtrasGroup(kit, g);
}

/**
 * Weathered slatted timber fishing jetty with pilings, iron mooring bollards,
 * coiled rope, and a bright yellow miniature kayak bobbing gently beside it.
 */
export function buildTimberJettyAndKayak(
  kit: KitTrackers,
  x: number,
  waterY: number,
  z: number,
  rotY = 0
): { group: THREE.Group; tick: (elapsed: number) => void } {
  const group = new THREE.Group();
  group.position.set(x, waterY, z);
  group.rotation.y = rotY;

  const woodMat = makeMat(kit, '#7e6349', 0.88);
  const pilingMat = makeMat(kit, '#473d32', 0.92);
  const ironMat = makeMat(kit, '#2b3036', 0.48, 0.72);
  const ropeMat = makeMat(kit, '#c9ab72', 0.94);
  const kayakMat = makeMat(kit, '#f2b705', 0.34, 0.05);
  const cockpitMat = makeMat(kit, '#262b33', 0.82);

  const staticG = new THREE.Group();
  const plankGeo = new THREE.BoxGeometry(0.16, 0.012, 0.032);
  const pilingGeo = new THREE.CylinderGeometry(0.013, 0.016, 0.24, 6);
  const bollardGeo = new THREE.CylinderGeometry(0.01, 0.013, 0.034, 8);
  const coilGeo = new THREE.TorusGeometry(0.018, 0.005, 5, 12);
  coilGeo.rotateX(Math.PI / 2);
  kit.localGeometries.push(plankGeo, pilingGeo, bollardGeo, coilGeo);

  for (let i = 0; i < 8; i++) {
    const p = new THREE.Mesh(plankGeo, woodMat);
    p.position.set(0, 0.048, -0.15 + i * 0.044);
    p.castShadow = true;
    p.receiveShadow = true;
    staticG.add(p);
  }
  for (const [px, pz] of [
    [-0.068, -0.14],
    [0.068, -0.14],
    [-0.068, 0.14],
    [0.068, 0.14],
  ]) {
    const post = new THREE.Mesh(pilingGeo, pilingMat);
    post.position.set(px, -0.04, pz);
    post.castShadow = true;
    staticG.add(post);
  }
  const b1 = new THREE.Mesh(bollardGeo, ironMat);
  b1.position.set(-0.058, 0.07, 0.14);
  const coil = new THREE.Mesh(coilGeo, ropeMat);
  coil.position.set(0.04, 0.059, 0.1);
  staticG.add(b1, coil);
  group.add(mergeExtrasGroup(kit, staticG));

  // Bright yellow kayak moored right beside the jetty
  const kayak = new THREE.Group();
  kayak.position.set(0.15, 0.014, 0.02);
  kayak.rotation.y = 0.18;
  const hullGeo = new THREE.SphereGeometry(0.048, 12, 8);
  hullGeo.scale(0.62, 0.34, 2.75);
  const seatGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.012, 10);
  const paddleGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.16, 4);
  paddleGeo.rotateZ(Math.PI / 2);
  kit.localGeometries.push(hullGeo, seatGeo, paddleGeo);
  const hull = new THREE.Mesh(hullGeo, kayakMat);
  hull.castShadow = true;
  const seat = new THREE.Mesh(seatGeo, cockpitMat);
  seat.position.y = 0.013;
  const paddle = new THREE.Mesh(paddleGeo, woodMat);
  paddle.position.set(0, 0.02, 0.015);
  paddle.rotation.y = 0.55;
  kayak.add(hull, seat, paddle);
  group.add(kayak);
  tagNoGroundHit(group);

  return {
    group,
    tick: (elapsed: number) => {
      kayak.position.y = 0.014 + Math.sin(elapsed * 2.1 + x * 3) * 0.005;
      kayak.rotation.z = Math.sin(elapsed * 1.7 + z * 2) * 0.045;
    },
  };
}

/**
 * Compact urban/industrial rooftop & courtyard clutter: HVAC chiller box with
 * recessed fan grille, skylight lantern, brick chimney stack, and steel mast.
 */
export function buildRooftopMicroClutter(
  kit: KitTrackers,
  x: number,
  y: number,
  z: number,
  scale = 1
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  const acMat = makeMat(kit, '#b8c0c7', 0.65, 0.25);
  const darkMat = makeMat(kit, '#2b3036', 0.82, 0.45);
  const brickMat = makeMat(kit, '#8f5742', 0.9);
  const terraMat = makeMat(kit, '#b86842', 0.84);
  const steelMat = makeMat(kit, '#4a525a', 0.44, 0.72);
  const glassMat = makeMat(kit, '#d6ecfa', 0.16, 0.18);

  const acGeo = new THREE.BoxGeometry(0.11, 0.068, 0.078);
  const fanGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.008, 12);
  const skyGeo = new THREE.BoxGeometry(0.088, 0.024, 0.066);
  const chimGeo = new THREE.BoxGeometry(0.056, 0.14, 0.056);
  const potGeo = new THREE.CylinderGeometry(0.012, 0.015, 0.032, 8);
  const mastGeo = new THREE.CylinderGeometry(0.003, 0.006, 0.24, 5);
  const barGeo = new THREE.BoxGeometry(0.075, 0.004, 0.004);
  kit.localGeometries.push(acGeo, fanGeo, skyGeo, chimGeo, potGeo, mastGeo, barGeo);

  const ac = new THREE.Mesh(acGeo, acMat);
  ac.position.set(-0.07, 0.034, 0);
  ac.castShadow = true;
  const fan = new THREE.Mesh(fanGeo, darkMat);
  fan.position.set(-0.07, 0.069, 0);
  const sky = new THREE.Mesh(skyGeo, glassMat);
  sky.position.set(0.06, 0.012, 0.05);
  const chim = new THREE.Mesh(chimGeo, brickMat);
  chim.position.set(0.08, 0.07, -0.06);
  chim.castShadow = true;
  const pot = new THREE.Mesh(potGeo, terraMat);
  pot.position.set(0.08, 0.155, -0.06);
  const mast = new THREE.Mesh(mastGeo, steelMat);
  mast.position.set(-0.09, 0.12, -0.06);
  const crossbar = new THREE.Mesh(barGeo, steelMat);
  crossbar.position.set(-0.09, 0.22, -0.06);

  g.add(ac, fan, sky, chim, pot, mast, crossbar);
  tagNoGroundHit(g);
  return mergeExtrasGroup(kit, g);
}

/**
 * Street-level lived-in cluster: concrete bollards, cast-iron manhole cover,
 * terracotta olive planter, and a striped canvas market umbrella.
 */
export function buildStreetMicroProps(
  kit: KitTrackers,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  withUmbrella = true
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  const bollardMat = makeMat(kit, '#c8c3b8', 0.9);
  const bandMat = makeMat(kit, '#e07a2f', 0.55);
  const ironMat = makeMat(kit, '#353a40', 0.62, 0.68);
  const potMat = makeMat(kit, '#b36b43', 0.86);
  const bushMat = makeMat(kit, '#4a6e38', 0.88);
  const clothMat = makeMat(kit, '#d95d39', 0.86);
  const poleMat = makeMat(kit, '#5c4632', 0.88);

  const bGeo = new THREE.CylinderGeometry(0.011, 0.013, 0.056, 8);
  const rGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.01, 8);
  const mhGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.004, 12);
  const pGeo = new THREE.CylinderGeometry(0.026, 0.018, 0.036, 10);
  kit.localGeometries.push(bGeo, rGeo, mhGeo, pGeo);

  for (const bx of [-0.085, 0.085]) {
    const b = new THREE.Mesh(bGeo, bollardMat);
    b.position.set(bx, 0.028, 0.06);
    b.castShadow = true;
    const band = new THREE.Mesh(rGeo, bandMat);
    band.position.set(bx, 0.044, 0.06);
    g.add(b, band);
  }
  const mh = new THREE.Mesh(mhGeo, ironMat);
  mh.position.set(0, 0.002, 0.08);
  const pot = new THREE.Mesh(pGeo, potMat);
  pot.position.set(-0.075, 0.018, -0.04);
  pot.castShadow = true;
  const bush = new THREE.Mesh(kit.foliageGeo, bushMat);
  bush.position.set(-0.075, 0.056, -0.04);
  bush.scale.setScalar(0.036);
  bush.castShadow = true;
  g.add(mh, pot, bush);

  if (withUmbrella) {
    const uPoleGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.145, 5);
    const canopyGeo = new THREE.ConeGeometry(0.095, 0.042, 8);
    kit.localGeometries.push(uPoleGeo, canopyGeo);
    const uPole = new THREE.Mesh(uPoleGeo, poleMat);
    uPole.position.set(0.07, 0.072, -0.04);
    const canopy = new THREE.Mesh(canopyGeo, clothMat);
    canopy.position.set(0.07, 0.146, -0.04);
    canopy.castShadow = true;
    g.add(uPole, canopy);
  }

  tagNoGroundHit(g);
  return mergeExtrasGroup(kit, g);
}

/**
 * Instanced angular talus/scree boulders tumbling below steep cliff faces.
 */
export function buildCliffScreeFan(
  kit: KitTrackers,
  half: number,
  heightAt: (x: number, z: number) => number,
  waterY: number | undefined,
  tintHex = '#8c7d6b',
  count = 24
): THREE.InstancedMesh | null {
  const geo = new THREE.DodecahedronGeometry(0.042, 0);
  kit.localGeometries.push(geo);
  const mat = makeMat(kit, tintHex, 0.92, 0.02);
  const wl = waterY ?? -99;

  const pts: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
    shade: number;
  }> = [];
  for (let i = 0; i < count * 8 && pts.length < count; i++) {
    const a = i * 2.39996;
    const r = (0.12 + ((i * 31) % 100) / 118) * (half * 0.94);
    const px = Math.cos(a) * r;
    const pz = Math.sin(a) * r;
    const y = heightAt(px, pz);
    if (y <= wl + 0.03) continue;
    const eps = 0.06;
    const gx = heightAt(px + eps, pz) - heightAt(px - eps, pz);
    const gz = heightAt(px, pz + eps) - heightAt(px, pz - eps);
    const slope = Math.hypot(gx, gz) / (2 * eps);
    if (slope < 0.34 || slope > 1.85) continue;
    const s = 0.62 + ((i * 19) % 11) * 0.1;
    pts.push({
      x: px,
      y: y - 0.008,
      z: pz,
      sx: s * (0.9 + (i % 3) * 0.22),
      sy: s * 0.56,
      sz: s * (0.88 + ((i + 1) % 3) * 0.2),
      ry: a * 1.4,
      shade: 0.72 + ((i * 17) % 9) * 0.05,
    });
  }
  if (!pts.length) return null;

  const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
  const dummy = new THREE.Object3D();
  const base = new THREE.Color(tintHex);
  const c = new THREE.Color();
  pts.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.ry * 0.3, p.ry, p.ry * 0.2);
    dummy.scale.set(p.sx, p.sy, p.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.copy(base).multiplyScalar(p.shade);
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
 * Soft additive amber ground/portal glow disc highlighting lanterns, beacons,
 * and recessed masonry culverts during dusk and night scenes.
 */
export function buildWarmPortalHalo(
  kit: KitTrackers,
  x: number,
  y: number,
  z: number,
  colorHex = '#ffbe66',
  radius = 0.22
): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 18);
  kit.localGeometries.push(geo);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  kit.localMaterials.push(mat);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.userData.noGroundHit = true;
  m.userData.noShadow = true;
  m.userData.isMist = true;
  m.renderOrder = 3;
  return m;
}
