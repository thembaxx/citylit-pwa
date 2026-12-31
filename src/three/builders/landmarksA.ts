import { drainSteps } from './buildSteps';
import * as THREE from 'three';
import { registerBeacons } from '../beacons';
import {
  add,
  B,
  bird,
  birds,
  boat,
  C,
  cableBatch,
  car,
  catenaryTube,
  CB,
  colonialHouse,
  drift,
  elephant,
  fynbos,
  G,
  gableRoofGeo,
  gondola,
  grassTufts,
  instancedMeshes,
  litWindowMaterial,
  M,
  markNoGroundHit,
  MBark,
  Mc,
  MCascade,
  mergeByMaterial,
  mergeByMaterialSteps,
  mergeDescendantMeshesByMaterial,
  MGlass,
  MPlaster,
  MRoof,
  MStone,
  MT,
  MWater,
  MWet,
  MWood,
  n,
  penguin,
  person,
  protea,
  R,
  railing,
  rock,
  rondavel,
  scatterRocks,
  sea,
  silverTree,
  swayItems,
  surfaceDetail,
  tint,
  train,
  tree,
  weatherVertexColors,
  type InstanceTransform,
} from './primitives';
import {
  addWaterfallPlungeMist,
  createUnderwaterMarineLife,
  createVesselWake,
  createVolumetricBeamMaterial,
} from '../landmarkEffects';
import {
  buildLoftedBody,
  buildSculptedBlade,
  hexToRgbNorm,
  mixRgb,
  smoothstep01,
} from '../../lib/animalLoft';
import { loftToGeo, vertexMat } from './heroAnimals';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { headingYaw, leftLaneOffset } from '../../lib/trafficMath';
import { bridgeStayAnchors, catenaryArchHeight } from '../../lib/landmarkGeometry';
import { getSoftTexture, prepareCanvasTexture } from '../shaders';
import {
  addTunnelPortal,
  createDetailedVehicle,
  createSculptedRoad,
  driveVehicleAlongCurve,
  spinAndBounceVehicle,
} from './roadKit';
import {
  addLighthouseSweep,
  addStreetLampSet,
  corniceBand,
  doorSurround,
  facadeWindow,
  shopfrontBand,
  type StreetLampSpec,
} from './dioramaKit';
import {
  bench,
  bin,
  crateStack,
  flagpole,
  interpretiveSign,
  kraalFence,
  washingLine,
} from './propKit';
import { attachVehicleLights } from './vehicleLightKit';
import { LANDMARKS } from '../../data/landmarks';
import {
  bouldersGroundHeight,
  krugerGroundHeight,
  orlandoGroundHeight,
  PILOT_PLINTH_SPECS,
  smoothstep,
} from '../../lib/plinthProfiles';
import { grassWindy } from '../shaders';
import { rockBeddingTone } from '../rockSurface';
import { attachPilotPlinthToGroup, buildPilotPlinth, terrainSurfaceNoise } from './plinthKit';

const landmarkMetaByKey = new Map(LANDMARKS.map((lm) => [lm.k, lm]));

/** One deep Platteklip notch on the north-facing cliff, shared by cap and cliffs. */
const platteklip = (x: number, z: number): number => {
  if (z <= 0) return 0;
  const across = (x + 0.35) / 0.62;
  return Math.exp(-across * across) * Math.min(1, z / 1.2);
};

const warpTable = <T extends THREE.BufferGeometry>(geo: T, cap: boolean): T => {
  const p = geo.attributes.position;
  // Table Mountain sandstone reads as pale grey-buff in daylight; keep the
  // fynbos palette on the summit rather than tinting the entire cliff green.
  const a1 = new THREE.Color('#887f70');
  const a2 = new THREE.Color('#c0ad91');
  const a3 = new THREE.Color('#777c68');
  const aoDark = new THREE.Color('#514d44');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const gorge = platteklip(x, z);
    const ribs = 0.045 * Math.cos(a * 11) * Math.max(0, (y + 1.2) / 2.4);
    const sandstoneBeds = Math.sin(y * 15 + a * 0.22 + n(x * 0.9, z * 0.9) * 0.8);
    // The plateau outline cuts in further than the cliff shell so the notch
    // reads as one continuous gorge from the summit down the north face.
    const f =
      1 +
      0.09 * n(a * 3, y * 2) +
      ribs +
      sandstoneBeds * 0.008 * Math.max(0, 1 - Math.abs(y) / 1.3) -
      gorge * (cap ? 0.64 : 0.5);
    if (cap) {
      // Very subtle summit undulation — enough to break a perfectly flat disc
      // under raking sun without disturbing the tors, beacon or cableway.
      p.setXYZ(i, x * f, y + 0.018 * n(x * 1.7, z * 1.7), z * f);
    } else {
      const upper = Math.max(0, Math.min(1, (y + 1.2) / 2.4));
      const notch = gorge * 0.52 * upper * upper;
      p.setXYZ(i, x * f, y + 0.045 * n(x * 2, z * 2) - notch, z * f);
    }
  }
  p.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  tint(geo, (k, x, y, z) => {
    if (cap) {
      k.copy(a3);
    } else {
      const t = Math.floor(((y + 1.2) / 2.4) * 10) / 10;
      const beds = 0.5 + 0.5 * Math.sin(y * 15 + Math.atan2(x, 1) * 0.22);
      k.copy(a1).lerp(a2, Math.min(1, Math.max(0, (t - 0.25) * 1.9)));
      k.lerp(a2, THREE.MathUtils.smoothstep(beds, 0.88, 0.99) * 0.1);
      const ao = Math.min(1, Math.max(0, (y + 1.2) / 0.65));
      k.lerp(aoDark, (1 - ao) * 0.45);
      k.multiplyScalar(rockBeddingTone(x, y + 1.45, z));
    }
  });
  return weatherVertexColors(geo, { ao: 0.28, exposure: 0.1, grain: 0.05, aoSpan: 2.4 });
};

let lumpMatCache: THREE.MeshStandardMaterial | null = null;
const getLumpMat = (): THREE.MeshStandardMaterial => {
  if (!lumpMatCache) {
    lumpMatCache = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      ...surfaceDetail('stone', 0.025),
    });
    lumpMatCache.userData.sharedResource = true;
    lumpMatCache.userData.naturalSurface = true;
  }
  return lumpMatCache;
};

const lump = (
  g: THREE.Group,
  r: number,
  x: number,
  z: number,
  sx: number,
  sy: number,
  c1: string,
  c2 = c1,
  segX = 48,
  segY = 24
) => {
  const s = new THREE.SphereGeometry(r, segX, segY);
  const p = s.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i);
    const py = p.getY(i);
    const pz = p.getZ(i);
    const f = 1 + 0.08 * n(px * 3, pz * 3);
    // Compress the lower hemisphere so flanking peaks nest cleanly inside the base slab
    // instead of bulging beneath y = 0.
    const yScaled = py < 0 ? py * 0.16 : py * sy;
    p.setXYZ(i, px * f * sx, yScaled * f, pz * f);
  }
  p.needsUpdate = true;
  s.computeVertexNormals();
  s.computeBoundingBox();
  s.computeBoundingSphere();
  const minY = s.boundingBox ? s.boundingBox.min.y : -r * 0.18;
  const spanY = Math.max(0.01, (s.boundingBox ? s.boundingBox.max.y : r * sy) - minY);
  const ca = new THREE.Color(c1);
  const cb = new THREE.Color(c2);
  tint(s, (k, _X, Y) => k.copy(ca).lerp(cb, Math.min(1, Math.max(0, (Y - minY) / spanY))));
  weatherVertexColors(s, { ao: 0.24, exposure: 0.12, grain: 0.05, aoSpan: spanY });
  return add(g, s, getLumpMat(), x, 0.4, z);
};

export function table(): THREE.Group {
  const g = new THREE.Group();
  const vm = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.02,
    ...surfaceDetail('stone', 0.06),
    side: THREE.DoubleSide,
  });
  add(g, B(12.4, 0.5, 12.4), MStone('#827b68', 0.95), 0, 0.25, 0);
  // One continuous cliff shell with a single deep notch; the cap is one flat plane.
  add(g, warpTable(new THREE.CylinderGeometry(3.6, 5.6, 2.4, 84, 14, true), false), vm, 0, 1.45, 0);
  add(
    g,
    warpTable(new THREE.CircleGeometry(3.6, 84).rotateX(-Math.PI / 2).translate(0, 1.2, 0), true),
    vm,
    0,
    1.45,
    0
  );
  // Lion's Head, Devil's Peak & Signal Hill flanks
  lump(g, 1.5, -4.9, 1.9, 1.0, 1.15, '#797a73', '#aaa394');
  lump(g, 1.6, 4.6, 0.8, 1.3, 1.0, '#797a73', '#c5af8a');
  lump(g, 1.2, -1.5, -4.6, 2.0, 0.4, '#697051', '#9a9a7a');

  // The Twelve Apostles: a chain of lower Peninsula sandstone ribs stepping
  // down the west flank, giving the plateau its recognisable broken silhouette.
  const apostles: ReadonlyArray<readonly [number, number, number, number]> = [
    [-5.5, -2.4, 0.56, 1.1],
    [-5.9, -0.6, 0.62, 1.4],
    [-6.1, 1.0, 0.58, 1.15],
    [-5.8, 2.6, 0.5, 0.95],
  ];
  apostles.forEach(([x, z, r, sy], i) => {
    // Low-poly ribs: a distant silhouette does not resolve 48×24 segments.
    lump(g, r, x, z, 0.82, sy, i % 2 ? '#887f70' : '#9c907b', '#c4b18f', 14, 10);
  });

  // Tablecloth mist cascades gracefully over the windward (north) rim only.
  const cmOuter = MT('#edf3f8', 0.36, 0.96, 0, false);
  const cmInner = MT('#f6f9fc', 0.46, 0.96, 0, false);
  const cloudGeo = new THREE.IcosahedronGeometry(0.52, 2);
  const clothCount = 22;
  const cloudTransforms: Array<InstanceTransform & { index: number }> = [];
  for (let i = 0; i < clothCount; i++) {
    const x = -3.2 + i * (6.4 / (clothCount - 1));
    const z = Math.sqrt(Math.max(0.4, 12.4 - x * x)) * 0.79;
    const cloudScale = 1.25 + R(i) * 0.3;
    cloudTransforms.push({
      index: i,
      x,
      y: 2.75 + (i % 3) * 0.09,
      z,
      sx: cloudScale,
      sy: 0.48 + R(i + 2) * 0.2,
      sz: 0.98,
    });
  }
  [-2.1, -1.0, 0.1, 1.3, 2.2].forEach((x, idx) => {
    cloudTransforms.push({
      index: clothCount + idx,
      x,
      y: 2.3 - idx * 0.07,
      z: 3.5,
      sx: 1.22 * (0.48 / 0.52),
      sy: 0.85 * (0.48 / 0.52),
      sz: 0.62 * (0.48 / 0.52),
    });
  });

  const scratchPosition = new THREE.Vector3();
  const scratchScale = new THREE.Vector3();
  const scratchRotation = new THREE.Quaternion();
  const scratchMatrix = new THREE.Matrix4();
  const cloudBanks = [
    { material: cmOuter, transforms: cloudTransforms.filter((cloud) => cloud.index % 2 === 0) },
    { material: cmInner, transforms: cloudTransforms.filter((cloud) => cloud.index % 2 === 1) },
  ].map(({ material, transforms }) => {
    const mesh = instancedMeshes(g, cloudGeo, material, transforms);
    if (!mesh) return () => {};
    return (t: number) => {
      transforms.forEach((cloud, i) => {
        const phase = cloud.index;
        scratchPosition.set(
          cloud.x + Math.sin(t * 0.4 + phase) * 0.16,
          cloud.y + Math.sin(t * 0.52 + phase * 0.7) * 0.09,
          cloud.z + Math.sin(t * 0.3 + phase * 1.3) * 0.14
        );
        scratchScale.set(
          cloud.sx ?? 1,
          (cloud.sy ?? 1) * (1 + 0.14 * Math.sin(t * 0.6 + phase)),
          cloud.sz ?? 1
        );
        scratchMatrix.compose(scratchPosition, scratchRotation, scratchScale);
        mesh.setMatrixAt(i, scratchMatrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
  });

  // Batched fynbos bushes around lower slopes
  const fynbosTransforms: InstanceTransform[] = [];
  for (let i = 0; i < 85; i++) {
    const a = R(i) * 6.2832;
    const r = 5.75 + R(i + 99) * 0.58;
    fynbosTransforms.push({
      x: r * Math.cos(a),
      y: 0.5,
      z: r * Math.sin(a),
      ry: R(i + 12) * 6.28,
      sx: 0.35 + R(i + 5) * 0.35,
      sy: 0.25 + R(i + 7) * 0.25,
      sz: 0.35 + R(i + 9) * 0.35,
    });
  }
  instancedMeshes(g, new THREE.IcosahedronGeometry(0.45, 1), Mc('#738252'), fynbosTransforms, [
    '#687c4a',
    '#849458',
    '#9ea066',
  ]);

  // Batched summit sandstone tors
  const torTransforms: InstanceTransform[] = [];
  for (let i = 0; i < 28; i++) {
    const a = R(i + 200) * 6.2832;
    const r = Math.sqrt(R(i + 300)) * 3.05;
    torTransforms.push({
      x: r * Math.cos(a),
      y: 2.68,
      z: r * Math.sin(a),
      ry: R(i + 31) * 6.28,
      sx: 0.35 + R(i) * 0.42,
      sy: 0.22 + R(i + 2) * 0.14,
      sz: 0.35 + R(i + 1) * 0.42,
    });
  }
  scatterRocks(g, torTransforms, '#8b806e', '#c0ad91');

  // Shallow sandstone reservoirs: flat dark discs tucked between the tors.
  // They give the plateau a lived-in top surface at macro-camera distance.
  const reservoirWater = MWater('#3f5d5a', 0.06, 0.18);
  const reservoirRim = MStone('#8d8a79', 0.93, 0.02);
  const reservoirs: ReadonlyArray<readonly [number, number, number]> = [
    [-2.15, 0.95, 0.21],
    [-0.8, -1.85, 0.16],
    [0.55, 2.05, 0.18],
    [1.95, -0.55, 0.15],
    [-1.65, -0.35, 0.13],
  ];
  reservoirs.forEach(([x, z, r], i) => {
    add(g, C(r + 0.035, r + 0.035, 0.028, 12), reservoirRim, x, 2.67, z);
    add(g, C(r, r, 0.03, 12), reservoirWater, x, 2.69 + (i % 2) * 0.002, z);
  });

  // Maclear's Beacon stone cairn at the eastern plateau
  const beaconStone = MStone('#aaa394', 0.94, 0.03);
  add(g, C(0.17, 0.21, 0.18, 8), beaconStone, 2.55, 2.74, -0.8);
  add(g, C(0.11, 0.15, 0.16, 8), beaconStone, 2.58, 2.9, -0.8);
  add(g, C(0.05, 0.09, 0.13, 8), beaconStone, 2.52, 3.04, -0.8);
  const trailSign = interpretiveSign('#d8a64a', ['TABLE MOUNTAIN', 'TAFELBERG']);
  trailSign.position.set(3.15, 2.68, 0.35);
  trailSign.scale.setScalar(0.35);
  g.add(trailSign);
  // Lower & Upper Cableway stations with curved steel roof decks + volumetric sagged cables
  const cableMat = M('#2d333b', 0.38, 0.78);
  add(g, CB(0.78, 0.48, 0.66, 0.04), MPlaster('#d4cfc4', 0.72), 1.0, 0.78, 6.4);
  add(g, CB(0.88, 0.09, 0.74, 0.02), M('#3b4248', 0.45, 0.55), 1.0, 1.05, 6.4);
  add(g, CB(0.7, 0.42, 0.64, 0.04), MPlaster('#d8d3c8', 0.72), 1.0, 2.85, 3.3);
  add(g, CB(0.78, 0.08, 0.72, 0.02), M('#3b4248', 0.45, 0.55), 1.0, 3.09, 3.3);
  // Twin volumetric haul + track cables + steel tension gantry saddles
  const gantrySteel = M('#4b535d', 0.42, 0.72);
  add(g, CB(0.56, 0.18, 0.1, 0.015), gantrySteel, 1.2, 1.12, 6.18);
  add(g, CB(0.56, 0.16, 0.1, 0.015), gantrySteel, 1.2, 2.94, 3.56);
  catenaryTube(g, [1.0, 1.08, 6.4], [1.0, 2.92, 3.4], 0.14, 0.016, cableMat, 20);
  catenaryTube(g, [1.4, 1.08, 6.4], [1.4, 2.92, 3.4], 0.14, 0.016, cableMat, 20);
  addStreetLampSet(g, [
    { x: 0.48, y: 0.54, z: 6.18, kind: 'bollard', scale: 0.9, color: '#ffd58a' },
    { x: 1.54, y: 0.54, z: 6.18, kind: 'bollard', scale: 0.9, color: '#ffd58a' },
    { x: 0.52, y: 2.66, z: 3.15, kind: 'bollard', scale: 0.82, color: '#ffd58a' },
    { x: 1.48, y: 2.66, z: 3.15, kind: 'bollard', scale: 0.82, color: '#ffd58a' },
  ]);

  for (let i = 0; i < 8; i++) {
    const a = 3 + i * 0.2;
    lump(
      g,
      0.75 + R(i) * 0.3,
      6.4 * Math.cos(a),
      6.4 * Math.sin(a),
      1,
      1.2,
      i % 2 ? '#797a73' : '#8e937f'
    );
  }
  // Sculpted sandstone cliff buttresses flanking Platteklip Gorge
  rock(g, 0.42, 0.95, 2.15, -0.42, 3.85, '#797a73', '#aaa394', 0.14, 0.35);
  rock(g, 0.38, 0.82, 2.0, 1.65, 3.72, '#797a73', '#aaa394', 0.12, 0.35);
  rock(g, 0.4, 0.88, 2.05, -2.05, 3.55, '#797a73', '#aaa394', 0.12, 0.35);

  // Bullwheel drive sheaves rotating inside upper & lower cableway stations
  const bullwheelGeo = new THREE.TorusGeometry(0.16, 0.024, 8, 20).rotateX(Math.PI / 2);
  const bullwheels = [
    add(g, bullwheelGeo, gantrySteel, 1.2, 1.12, 6.26),
    add(g, bullwheelGeo, gantrySteel, 1.2, 2.94, 3.48),
  ];

  const cab = gondola('#32373d');
  const cab2 = gondola('#32373d');
  g.add(cab, cab2);
  // Peninsula fynbos, not conifers, on the lower slopes (research §3.1 / #11).
  [1.8, 2, 2.2, 2.4, -0.5, -0.8, -1.1].forEach((a, i) => {
    const x = 6.3 * Math.cos(a);
    const z = 6.3 * Math.sin(a);
    const sc = 0.9 + R(i) * 0.35;
    if (i % 3 === 0) silverTree(g, x, 0.5, z, sc, a);
    else if (i % 3 === 1) protea(g, x, 0.5, z, sc, a);
    else fynbos(g, x, 0.5, z, sc, a);
  });
  const gls = [0, 1, 2, 3, 4].map(() => {
    const b = bird();
    g.add(b);
    return b;
  });
  const mistFlow = drift(
    g,
    68,
    '#e4eef8',
    0.16,
    (i, t) => {
      const u = (t * 0.22 + R(i * 5)) % 1;
      return [-2.8 + R(i * 3) * 5.6, 2.78 - u * 0.85 + Math.sin(t + i) * 0.07, 3.15 + u * 1.25];
    },
    0.44
  );

  g.userData.tick = (t: number) => {
    cloudBanks.forEach((updateClouds) => updateClouds(t));
    // Station-deceleration smoothstep easing along the twin catenary span
    const raw = (Math.sin(t * 0.35) + 1) * 0.5;
    const u = raw * raw * (3 - 2 * raw);
    const vel = Math.cos(t * 0.35) * (6 * raw * (1 - raw));
    const sag1 = 0.14 * 4 * u * (1 - u);
    const sag2 = 0.14 * 4 * (1 - u) * u;
    cab.position.set(1, 1.08 + 1.84 * u - sag1, 6.4 - 3 * u);
    cab2.position.set(1.4, 1.08 + 1.84 * (1 - u) - sag2, 6.4 - 3 * (1 - u));
    cab.rotation.z = cab2.rotation.z = Math.sin(t * 1.7) * 0.06;
    bullwheels.forEach((bw, idx) => {
      bw.rotation.y = (idx === 0 ? 1 : -1) * (t * 0.85 + u * 2.4);
    });
    const sway = Math.abs(vel) * 0.015;
    cab.rotation.x = Math.sin(t * 1.4) * sway;
    cab2.rotation.x = -Math.sin(t * 1.4) * sway;
    gls.forEach((b, i) => {
      const a = t * 0.25 + i * 1.3;
      b.position.set(5 * Math.cos(a), 4.2 + Math.sin(t * 0.7 + i) * 0.3, 5 * Math.sin(a));
      b.rotation.y = -a;
      b.children.forEach((w) => {
        const s = w.userData.s as number | undefined;
        if (s) w.rotation.z = s * Math.sin(t * 9 + i) * 0.6;
      });
    });
    mistFlow(t);
  };
  return g;
}

export function union(): THREE.Group {
  return drainSteps(union.steps());
}
union.steps = function* () {
  const g = new THREE.Group();
  const st = MStone('#b9a484', 0.85, 0.022);
  const dk = MStone('#6a635b', 0.88, 0.025, 0.02, THREE.DoubleSide);
  const rf = MPlaster('#8f513c', 0.78);
  const cu = M('#556b60', 0.48, 0.42); // weathered copper patina globe
  const domeStone = MStone('#b9a888', 0.85, 0.022);
  const gr = M('#66704a', 0.94);
  const plaza = MWet('#b9a484', 0.84, 0.16, 0.04, 'stone');
  const wn = G('#ffd58e', 1.1);

  const unionArch = new THREE.Group();
  yield;
  // Meintjieskop hillside & stepped dark-granite terraced lawns
  add(unionArch, CB(12.6, 0.8, 5.4, 0.06), dk, 0, 0.4, -2.5);
  (
    [
      [2.2, 0.2],
      [1.5, 0.4],
      [0.9, 0.6],
    ] as const
  ).forEach(([z, h]) => {
    add(unionArch, CB(12.2, h, 1.0, 0.03), plaza, 0, h / 2, z);
    add(unionArch, CB(11.6, 0.04, 0.7, 0.015), gr, 0, h + 0.015, z);
  });
  add(unionArch, CB(12.0, 0.1, 0.9, 0.03), plaza, 0, 0.05, 2.95);
  add(unionArch, CB(11.5, 0.04, 0.6, 0.015), gr, 0, 0.11, 2.95);
  add(unionArch, CB(12.0, 0.08, 0.7, 0.03), plaza, 0, 0.04, 3.7);
  add(unionArch, CB(11.5, 0.035, 0.5, 0.015), gr, 0, 0.09, 3.7);
  [-1, 1].forEach((s) => {
    add(unionArch, CB(2.6, 0.035, 0.5, 0.015), gr, s * 3.1, 0.14, 2.95);
    add(unionArch, CB(2.6, 0.035, 0.4, 0.015), gr, s * 3.1, 0.115, 3.7);
  });
  const copingT: InstanceTransform[] = [];
  for (let i = -6; i <= 6; i++) copingT.push({ x: i * 0.85, y: 0.16, z: 2.45 });
  instancedMeshes(g, CB(0.12, 0.22, 0.12, 0.02), st, copingT);

  yield;
  // Deeper semicircular Baker colonnade & vaulted loggia
  add(unionArch, C(4.2, 4.2, 1.85, 48, 1, true, Math.PI / 2, Math.PI), dk, 0, 1.725, -1.2);
  const sh = new THREE.Shape();
  sh.absarc(0, 0, 4.38, 0, Math.PI, false);
  sh.absarc(0, 0, 3.4, Math.PI, 0, true);
  add(
    unionArch,
    new THREE.ExtrudeGeometry(sh, {
      depth: 0.32,
      bevelEnabled: true,
      bevelSize: 0.02,
      bevelThickness: 0.02,
      bevelSegments: 2,
      curveSegments: 32,
    }).rotateX(-Math.PI / 2),
    st,
    0,
    2.65,
    -1.2
  );
  yield;
  // Batched colonnade columns & illuminated arched windows
  const colTransforms: InstanceTransform[] = [];
  const winTransforms: InstanceTransform[] = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI;
    colTransforms.push({ x: 3.92 * Math.cos(a), y: 1.725, z: -1.2 - 3.92 * Math.sin(a) });
  }
  for (let i = 0; i < 18; i++) {
    const a = ((i + 0.5) / 18) * Math.PI;
    winTransforms.push({
      x: 4.15 * Math.cos(a),
      y: 1.6,
      z: -1.2 - 4.15 * Math.sin(a),
      ry: Math.atan2(-Math.cos(a), Math.sin(a)),
    });
  }
  instancedMeshes(g, C(0.085, 0.105, 1.85, 12), st, colTransforms);
  instancedMeshes(g, CB(0.28, 0.9, 0.06, 0.02), wn, winTransforms);

  const innerColT: InstanceTransform[] = [];
  const capitalT: InstanceTransform[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI;
    const x = 3.42 * Math.cos(a);
    const z = -1.2 - 3.42 * Math.sin(a);
    innerColT.push({ x, y: 1.725, z });
    capitalT.push({ x, y: 2.63, z });
  }
  instancedMeshes(g, C(0.06, 0.075, 1.85, 10), st, innerColT);
  instancedMeshes(g, CB(0.22, 0.06, 0.22, 0.015), dk, capitalT);

  yield;
  // Central hall linking the two wings
  add(unionArch, CB(2.8, 1.7, 1.4, 0.04), st, 0, 1.65, -3.8);
  add(unionArch, CB(3.0, 0.12, 1.6, 0.03), dk, 0, 2.56, -3.8);
  add(unionArch, gableRoofGeo(3.0, 1.6, 0.38, 0.08), rf, 0, 2.62, -3.8);
  add(unionArch, CB(0.34, 0.8, 0.05, 0.012), wn, 0, 1.3, -3.08);

  // Sculpted classical triangular pediment geometry
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-1.42, 0);
  pedShape.lineTo(0, 0.55);
  pedShape.lineTo(1.42, 0);
  pedShape.closePath();
  const pedGeo = new THREE.ExtrudeGeometry(pedShape, {
    depth: 0.26,
    bevelEnabled: true,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 2,
  }).translate(0, 0, -0.13);

  const fl = M('#dce0e4', 0.35, 0.65);
  const hd = M('#66704a', 0.92);
  const sb = M('#ddd4bf', 0.82);
  const bz = M('#7c5e34', 0.38, 0.72);
  const clockFaceMat = M('#dbd5c6', 0.62);
  const clockHandMat = M('#1b1f24', 0.3, 0.88);
  const flagMat = MT('#007749', 1, 0.6, 0, true);
  const flags: THREE.Mesh[] = [];
  const roofTileT: InstanceTransform[] = [];
  const wingWinT: InstanceTransform[] = [];
  const wingBackingWinT: InstanceTransform[] = [];
  const porticoColT: InstanceTransform[] = [];
  const domeWinT: InstanceTransform[] = [];

  [-1, 1].forEach((s) => {
    add(unionArch, CB(2.65, 2.0, 2.4, 0.04), st, s * 5.1, 1.8, -1.2);
    add(unionArch, CB(2.86, 0.16, 2.6, 0.03), dk, s * 5.1, 2.86, -1.2);
    add(unionArch, gableRoofGeo(2.58, 2.34, 0.52, 0.1), rf, s * 5.1, 2.92, -1.2);

    // Baker Bell / Clock Tower with stone cupola
    add(unionArch, CB(1.3, 3.6, 1.3, 0.04), st, s * 5.8, 2.6, -0.9);
    add(unionArch, C(0.56, 0.66, 0.52, 20), st, s * 5.8, 4.65, -0.9);
    add(
      unionArch,
      new THREE.SphereGeometry(0.7, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      domeStone,
      s * 5.8,
      4.9,
      -0.9
    );
    // Crisp clock face with stone bezel + hour/minute hands
    add(unionArch, C(0.28, 0.28, 0.04, 18), dk, s * 5.8, 3.85, -0.24).rotation.x = Math.PI / 2;
    add(unionArch, C(0.23, 0.23, 0.05, 18), clockFaceMat, s * 5.8, 3.85, -0.22).rotation.x =
      Math.PI / 2;
    add(unionArch, CB(0.024, 0.14, 0.02, 0.004), clockHandMat, s * 5.8, 3.9, -0.19);
    add(unionArch, CB(0.11, 0.022, 0.02, 0.004), clockHandMat, s * 5.8 + 0.05, 3.85, -0.19);

    for (let j = 0; j < 3; j++) {
      for (let r = 0; r < 2; r++) {
        wingBackingWinT.push({
          x: s * 5.1 + (j - 1) * 0.75 - s * 0.2,
          y: 1.4 + r * 0.9,
          z: 0,
        });
      }
    }
    // Portico pillars & authentic ExtrudeGeometry Classical pediment
    for (let j = 0; j < 4; j++) {
      porticoColT.push({ x: s * 5.1 + (j - 1.5) * 0.75, y: 1.8, z: 0.2 });
    }
    add(unionArch, pedGeo, st, s * 5.1, 2.86, 0.18);

    for (let j = -4; j <= 4; j++) {
      const dx = j * 0.3;
      roofTileT.push({
        x: s * 5.1 + dx,
        y: 2.94 + 0.52 * (1 - Math.abs(dx) / 1.39),
        z: -1.2,
      });
    }
    for (let j = 0; j < 3; j++) {
      wingWinT.push({ x: s * 5.1 + (j - 1) * 0.75 - s * 0.2, y: 2.55, z: 0 });
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      domeWinT.push({
        x: s * 5.8 + 0.6 * Math.cos(a),
        y: 4.65,
        z: -0.9 + 0.6 * Math.sin(a),
        ry: -a + Math.PI / 2,
      });
    }
    // Atlas sculpture with bronze globe
    add(unionArch, C(0.08, 0.1, 0.26, 10), bz, s * 5.8, 5.9, -0.9);
    add(unionArch, new THREE.SphereGeometry(0.1, 12, 8), bz, s * 5.8, 6.08, -0.9);
    add(unionArch, new THREE.SphereGeometry(0.13, 14, 10), cu, s * 5.8, 6.24, -0.9);

    add(unionArch, C(0.025, 0.03, 1.4, 8), fl, s * 5.8, 6.3, -1.3);
    const fMesh = add(
      g,
      new THREE.PlaneGeometry(0.45, 0.26, 10, 1),
      flagMat,
      s * 5.8 + 0.26,
      6.8,
      -1.3
    );
    flags.push(fMesh);
  });
  instancedMeshes(g, CB(0.35, 0.55, 0.06, 0.015), wn, wingBackingWinT);
  instancedMeshes(g, C(0.07, 0.08, 2.0, 12), st, porticoColT);
  instancedMeshes(g, CB(0.05, 0.03, 2.5, 0.01), rf, roofTileT);
  instancedMeshes(g, CB(0.18, 0.3, 0.05, 0.012), wn, wingWinT);
  instancedMeshes(g, CB(0.09, 0.18, 0.04, 0.01), wn, domeWinT);

  yield;
  // Recessed sandstone window reveals and string courses
  const unionFacade = new THREE.Group();
  [-1, 1].forEach((s) => {
    for (let j = 0; j < 3; j++) {
      for (let r = 0; r < 2; r++) {
        facadeWindow(unionFacade, {
          x: s * 5.1 + (j - 1) * 0.75 - s * 0.2,
          y: 1.4 + r * 0.9,
          z: 0.025,
          width: 0.44,
          height: 0.62,
          depth: 0.1,
          frame: '#b9a484',
          glass: '#2a2118',
        });
      }
    }
    corniceBand(unionFacade, {
      x: s * 5.1,
      y: 1.0,
      z: 0.02,
      width: 2.8,
      depth: 0.16,
      height: 0.1,
      color: '#6a635b',
    });
    corniceBand(unionFacade, {
      x: s * 5.1,
      y: 2.9,
      z: 0.02,
      width: 2.86,
      depth: 0.18,
      height: 0.12,
      color: '#6a635b',
    });
  });
  facadeWindow(unionFacade, {
    x: 0,
    y: 1.3,
    z: -3.06,
    width: 0.5,
    height: 0.9,
    depth: 0.1,
    frame: '#b9a484',
    glass: '#2a2118',
  });
  corniceBand(unionFacade, {
    x: 0,
    y: 2.5,
    z: -3.05,
    width: 3.0,
    depth: 0.18,
    height: 0.12,
    color: '#6a635b',
  });
  g.add(mergeByMaterial(unionFacade));

  // Batched garden hedges & balustrade posts
  const hedgeTransforms: InstanceTransform[] = [];
  for (let i = -4; i <= 4; i++) {
    hedgeTransforms.push({ x: i * 1.3, y: 0.53, z: 2.25 });
    hedgeTransforms.push({ x: i * 1.3 + 0.65, y: 0.73, z: 1.5 });
  }
  for (let i = -5; i <= 5; i++) {
    hedgeTransforms.push({ x: i * 1.25, y: 0.16, z: 3.25 });
    hedgeTransforms.push({ x: i * 1.25 + 0.6, y: 0.14, z: 3.75 });
  }
  const hedgeIm = instancedMeshes(g, new THREE.ConeGeometry(0.2, 0.65, 10), hd, hedgeTransforms);
  if (hedgeIm) markNoGroundHit(hedgeIm);

  const postTransforms: InstanceTransform[] = [];
  for (let i = 0; i < 28; i++) postTransforms.push({ x: -5.9 + i * 0.44, y: 0.95, z: 0.15 });
  instancedMeshes(g, C(0.03, 0.03, 0.3, 6), st, postTransforms);
  add(unionArch, CB(12.4, 0.06, 0.12, 0.02), st, 0, 1.12, 0.15);

  // Grand central stairways + articulated Nelson Mandela bronze statue (curved outstretched arms)
  (
    [
      [2.2, 0.2],
      [1.5, 0.4],
      [0.9, 0.6],
    ] as const
  ).forEach(([z, h]) => add(unionArch, CB(1.6, h + 0.03, 1, 0.02), sb, 0, (h + 0.03) / 2, z));
  add(unionArch, CB(0.76, 0.5, 0.76, 0.03), st, 0, 1.05, -0.4);
  add(unionArch, C(0.11, 0.15, 0.78, 12), bz, 0, 1.69, -0.4);
  add(unionArch, new THREE.SphereGeometry(0.11, 12, 8), bz, 0, 2.18, -0.4);
  for (const side of [-1, 1]) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.1, 1.98, -0.4),
      new THREE.Vector3(side * 0.36, 2.04, -0.34),
      new THREE.Vector3(side * 0.64, 2.12, -0.24),
    ]);
    add(unionArch, new THREE.TubeGeometry(armCurve, 8, 0.042, 6), bz);
  }
  g.add(mergeByMaterial(unionArch));

  // Sculpted sandstone lions flanking the ceremonial stair — Herbert Baker's garden statuary.
  [-1, 1].forEach((side) => {
    const lion = new THREE.Group();
    lion.position.set(side * 1.15, 0, 1.6);
    add(lion, CB(0.38, 0.14, 0.44, 0.02), dk, 0, 0.07, 0);
    add(lion, CB(0.32, 0.1, 0.38, 0.018), dk, 0, 0.19, 0);
    // Couched sandstone torso, chest, sculpted mane collar, muzzle & extended forepaws
    const torso = add(lion, C(0.115, 0.125, 0.3, 10), st, 0, 0.33, 0.04);
    torso.rotation.x = Math.PI / 2;
    add(lion, new THREE.SphereGeometry(0.138, 12, 9), st, 0, 0.4, -0.09);
    add(lion, new THREE.SphereGeometry(0.105, 12, 8), st, 0, 0.48, -0.14);
    add(lion, CB(0.085, 0.075, 0.09, 0.018), st, 0, 0.455, -0.22);
    for (const ps of [-1, 1]) {
      add(lion, CB(0.065, 0.055, 0.16, 0.014), st, ps * 0.068, 0.265, -0.15);
    }
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.34, 0.18),
      new THREE.Vector3(side * 0.08, 0.28, 0.22),
      new THREE.Vector3(side * 0.11, 0.26, 0.14),
    ]);
    add(lion, new THREE.TubeGeometry(tailCurve, 6, 0.02, 5), st);
    mergeByMaterial(lion);
    g.add(lion);
  });

  // Garden Victorian streetlamps, Mandela statue uplights + promenade bollards
  addStreetLampSet(g, [
    { x: -3.4, y: 0.62, z: 0.9, kind: 'victorian', scale: 0.92, color: '#ffd488' },
    { x: -1.4, y: 0.62, z: 0.9, kind: 'victorian', scale: 0.92, color: '#ffd488' },
    { x: 1.4, y: 0.62, z: 0.9, kind: 'victorian', scale: 0.92, color: '#ffd488' },
    { x: 3.4, y: 0.62, z: 0.9, kind: 'victorian', scale: 0.92, color: '#ffd488' },
    {
      x: -0.62,
      y: 0.78,
      z: -0.36,
      kind: 'uplight',
      scale: 0.95,
      color: '#ffe09c',
      coneHeight: 1.35,
    },
    {
      x: 0.62,
      y: 0.78,
      z: -0.36,
      kind: 'uplight',
      scale: 0.95,
      color: '#ffe09c',
      coneHeight: 1.35,
    },
    { x: -4.2, y: 0.07, z: 3.92, kind: 'victorian', scale: 1.02, color: '#ffd080' },
    { x: -1.9, y: 0.07, z: 3.92, kind: 'victorian', scale: 1.02, color: '#ffd080' },
    { x: 1.9, y: 0.07, z: 3.92, kind: 'victorian', scale: 1.02, color: '#ffd080' },
    { x: 4.2, y: 0.07, z: 3.92, kind: 'victorian', scale: 1.02, color: '#ffd080' },
  ]);
  for (let i = 0; i < 12; i++) {
    tree(g, (i < 6 ? -1 : 1) * (3.6 + (i % 6) * 0.8), 3.2 + (i % 2) * 0.5, 1.15 + R(i) * 0.4, 0);
  }
  for (let i = 0; i < 6; i++) {
    tree(
      g,
      (i < 3 ? -1 : 1) * (2.4 + (i % 3) * 1.3),
      2.0 + (i % 2) * 0.7,
      0.9 + R(i + 40) * 0.25,
      0,
      0.1
    );
  }

  // Human-scale context on the terraced gardens (#10) + SA flagpoles.
  (
    [
      [-0.45, 0.23, 2.18, 0.2],
      [0.35, 0.43, 1.35, 1.4],
      [1.75, 0.24, 2.35, 2.8],
      [-3.85, 0.44, 1.35, 4.3],
      [-2.35, 0.08, 3.92, 1.0],
      [2.35, 0.08, 3.92, 4.0],
    ] as const
  ).forEach(([x, y, z, ry]) => person(g, x, y, z, 0.95, ry));
  flagpole(g, -4.5, 0.18, 3.25, 0.85, 0, '#007749');
  flagpole(g, 4.5, 0.18, 3.25, 0.85, 0, '#007749');

  add(g, CB(13.2, 0.06, 0.96, 0.02), plaza, 0, 0.04, 4.6);
  const laneT: InstanceTransform[] = [];
  for (let i = -7; i <= 7; i++) laneT.push({ x: i * 0.8, y: 0.072, z: 4.6 });
  instancedMeshes(g, CB(0.32, 0.008, 0.03, 0.004), M('#d8d2c4', 0.85), laneT);
  const unionKinds = ['sedan', 'minibus', 'suv', 'bakkie'] as const;
  const cars = ['#8d2f2b', '#f2efe6', '#2a6fd3', '#d8a53a'].map((col, i) => {
    const c = createDetailedVehicle(unionKinds[i], col, 0.62, false);
    const lane = leftLaneOffset(i % 2 ? 1 : -1, 0, 0.23);
    c.position.set(0, 0.07, 4.6 + lane.z);
    c.rotation.y = headingYaw(i % 2 ? 1 : -1, 0);
    g.add(c);
    return c;
  });
  const carLights = attachVehicleLights(g, cars);

  const pet = drift(g, 70, '#b58be0', 0.07, (i, t) => {
    const u = ((R(i) * 3 + t * 0.3) % 3) / 3;
    return [
      (i % 2 ? -1 : 1) * (3.6 + R(i + 9) * 4.4) + Math.sin(t + i) * 0.3,
      2.3 * (1 - u) + 0.05,
      2.6 + R(i + 5) * 1.3 + Math.cos(t * 0.7 + i) * 0.2,
    ];
  });
  g.userData.tick = (t: number, dt = 0.016) => {
    pet(t);
    cars.forEach((c, i) => {
      const d = i % 2 ? 1 : -1;
      c.position.x = ((((t * 0.5 * d + i * 3.2) % 12.4) + 12.4) % 12.4) - 6.2;
      c.position.y = 0.07;
      c.rotation.y = headingYaw(d, 0);
      spinAndBounceVehicle(c, 0.5, t, dt, i * 1.3);
    });
    carLights.sync();
    flags.forEach((f, k) => {
      const p = f.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        p.setZ(i, Math.sin(x * 9 - t * 6 + k) * 0.05 * (x + 0.275) * 2);
      }
      p.needsUpdate = true;
    });
  };
  g.scale.setScalar(0.78);
  return g;
};

let stadiumSeatTexCache: THREE.CanvasTexture | null = null;
function getStadiumSeatTexture(): THREE.CanvasTexture {
  if (stadiumSeatTexCache) return stadiumSeatTexCache;
  // Feathered blue-teal-to-ivory Durban seating bowl gradient (replaces flat bands)
  const seatCv = document.createElement('canvas');
  seatCv.width = 512;
  seatCv.height = 128;
  const sx = seatCv.getContext('2d')!;
  const sg = sx.createLinearGradient(0, 0, 0, 128);
  sg.addColorStop(0.0, '#d6d2c6');
  sg.addColorStop(0.28, '#558c94');
  sg.addColorStop(0.55, '#d0ccc0');
  sg.addColorStop(0.82, '#3a6f7a');
  sg.addColorStop(1.0, '#29545e');
  sx.fillStyle = sg;
  sx.fillRect(0, 0, 512, 128);
  // Crisp radial aisle vomitories + horizontal seating rows
  sx.fillStyle = 'rgba(28,36,42,0.34)';
  for (let i = 0; i < 32; i++) sx.fillRect(i * 16 + 7, 0, 2, 128);
  sx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let r = 0; r < 16; r++) sx.fillRect(0, r * 8, 512, 1);
  const seatTex = prepareCanvasTexture(new THREE.CanvasTexture(seatCv));
  seatTex.colorSpace = THREE.SRGBColorSpace;
  seatTex.userData.sharedResource = true;
  stadiumSeatTexCache = seatTex;
  return seatTex;
}

export function stadium(): THREE.Group {
  const g = new THREE.Group();
  const sh = MPlaster('#dbd6cd', 0.56, 0.012, 0.08, THREE.DoubleSide);
  const st = M('#e6eaef', 0.28, 0.72);
  const cableMat = M('#bfc7d0', 0.35, 0.75);
  const gl = G('#8fd4ff', 1.25);
  const BOWL_SCALE = 0.82;
  const rimY = 2.4 * BOWL_SCALE;
  const bowl = new THREE.Group();
  bowl.scale.y = BOWL_SCALE;
  g.add(bowl);

  const seatMat = new THREE.MeshStandardMaterial({
    map: getStadiumSeatTexture(),
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const pr = [
    [2.3, 0.15],
    [3.2, 1.3],
    [3.9, 2.1],
    [4.4, 2.35],
    [4.4, 1.2],
    [4.2, 0],
  ].map((p) => new THREE.Vector2(...p));
  add(bowl, new THREE.LatheGeometry(pr, 96), sh);
  // Inner seating cone with UV gradient
  add(bowl, new THREE.CylinderGeometry(3.85, 2.34, 1.85, 96, 1, true), seatMat, 0, 1.12, 0);
  add(
    bowl,
    new THREE.CircleGeometry(2.3, 64).rotateX(-Math.PI / 2),
    M('#3b8646', 0.95),
    0,
    0.16,
    0
  );
  add(bowl, new THREE.TorusGeometry(4.35, 0.1, 10, 128).rotateX(Math.PI / 2), gl, 0, 2.35, 0);
  add(bowl, new THREE.TorusGeometry(4.4, 0.05, 8, 128).rotateX(Math.PI / 2), gl, 0, 1.3, 0);

  // Split-Y signature catenary box-girder arch spine. A true inverted catenary
  // flares more naturally than the old parabola; 60 guide points keep the
  // cable-stay anchors smooth without changing the tube's 120 segments.
  const H = 7.2;
  const yFn = (x: number) => catenaryArchHeight(x, 5.6, H);
  const dzFn = (x: number, s: number) =>
    s * (x < -0.7 ? Math.pow((-0.7 - x) / 4.9, 1.25) * 1.45 + 0.08 : 0.08);

  [-1, 1].forEach((s) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 60; i++) {
      const x = -5.6 + i * (11.2 / 60);
      pts.push(new THREE.Vector3(x, yFn(x), dzFn(x, s)));
    }
    add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.135, 10), st);
  });

  // Volumetric cable stays & arch cross-braces (zero 1px WebGL lines!)
  const archSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
  for (let x = -3.6; x <= 3.7; x += 0.34) {
    const zo = Math.sqrt(Math.max(0, 4.42 * 4.42 - x * x));
    [-1, 1].forEach((s) => {
      archSegs.push([
        [x, yFn(x), dzFn(x, s)],
        [x, rimY, s * zo],
      ]);
      if (Math.abs(x) < 3.25) {
        const zi = Math.sqrt(Math.max(0, 3.3 * 3.3 - x * x));
        archSegs.push([
          [x, yFn(x), dzFn(x, s)],
          [x, 2.15 * BOWL_SCALE, s * zi],
        ]);
      }
    });
    archSegs.push([
      [x, yFn(x), dzFn(x, -1)],
      [x, yFn(x), dzFn(x, 1)],
    ]);
  }
  cableBatch(g, archSegs, 0.015, cableMat);

  // 96 instanced curved facade aluminum louvers
  const finTransforms: InstanceTransform[] = [];
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * 6.2832;
    finTransforms.push({ x: 4.38 * Math.cos(a), y: 1.18, z: 4.38 * Math.sin(a), ry: -a });
  }
  instancedMeshes(bowl, CB(0.055, 2.35, 0.14, 0.015), M('#c9cfd6', 0.38, 0.65), finTransforms);

  const stadiumArch = new THREE.Group();
  const bowlDetails = new THREE.Group();
  const fm = M('#c9cfd6', 0.38, 0.65);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + 0.785;
    const x = 4.6 * Math.cos(a);
    const z = 4.6 * Math.sin(a);
    add(stadiumArch, C(0.03, 0.05, 3.2, 8), fm, x, 3.2, z);
    add(stadiumArch, CB(0.5, 0.3, 0.1, 0.02), gl, x, 4.9, z).lookAt(0, 2, 0);
  }
  // Crisp volumetric pitch touchlines, penalty boxes, halfway circle & goal frames
  const pitchLineMat = M('#e3e6e1', 0.85);
  add(bowlDetails, CB(3.0, 0.018, 0.04, 0.005), pitchLineMat, 0, 0.175, -1.0);
  add(bowlDetails, CB(3.0, 0.018, 0.04, 0.005), pitchLineMat, 0, 0.175, 1.0);
  add(bowlDetails, CB(0.04, 0.018, 2.04, 0.005), pitchLineMat, -1.5, 0.175, 0);
  add(bowlDetails, CB(0.04, 0.018, 2.04, 0.005), pitchLineMat, 1.5, 0.175, 0);
  add(bowlDetails, CB(0.04, 0.018, 2.0, 0.005), pitchLineMat, 0, 0.175, 0);
  add(
    bowlDetails,
    new THREE.RingGeometry(0.3, 0.335, 48).rotateX(-Math.PI / 2),
    pitchLineMat,
    0,
    0.18,
    0
  );
  [-1, 1].forEach((side) => {
    const gx = side * 1.49;
    add(bowlDetails, CB(0.42, 0.016, 0.03, 0.004), pitchLineMat, side * 1.29, 0.176, -0.45);
    add(bowlDetails, CB(0.42, 0.016, 0.03, 0.004), pitchLineMat, side * 1.29, 0.176, 0.45);
    add(bowlDetails, CB(0.03, 0.016, 0.9, 0.004), pitchLineMat, side * 1.08, 0.176, 0);
    add(bowlDetails, C(0.012, 0.012, 0.14, 6), pitchLineMat, gx, 0.24, -0.18);
    add(bowlDetails, C(0.012, 0.012, 0.14, 6), pitchLineMat, gx, 0.24, 0.18);
    add(bowlDetails, CB(0.024, 0.02, 0.38, 0.004), pitchLineMat, gx, 0.31, 0);
  });
  bowl.add(mergeByMaterial(bowlDetails));

  // Split-Y concrete & pin-joint steel arch thrust abutments anchoring the catenary spine
  const abutmentMat = MStone('#7f7c73', 0.88);
  const abutmentSpecs: Array<[number, number, number]> = [
    [-5.6, 1.53, 0.36],
    [-5.6, -1.53, 0.36],
    [5.6, 0.08, -0.36],
    [5.6, -0.08, -0.36],
  ];
  abutmentSpecs.forEach(([ax, az, tiltZ]) => {
    const shoe = add(stadiumArch, CB(0.52, 0.42, 0.34, 0.03), abutmentMat, ax, 0.25, az);
    shoe.rotation.z = tiltZ;
  });

  // Apex SkyCar viewing platform collar + safety side rails
  add(stadiumArch, CB(0.76, 0.14, 0.5, 0.02), st, 0, yFn(0) + 0.08, 0);
  add(stadiumArch, CB(0.64, 0.08, 0.4, 0.015), gl, 0, yFn(0) + 0.16, 0);
  [-0.22, 0.22].forEach((rz) =>
    add(stadiumArch, CB(0.74, 0.035, 0.025, 0.006), fm, 0, yFn(0) + 0.24, rz)
  );

  // Translucent PTFE hung roof canopy, inner steel compression ring, & volumetric radial trusses
  const rm = MT('#eceae4', 0.62, 0.44, 0.05, true);
  add(
    bowl,
    new THREE.LatheGeometry([new THREE.Vector2(3.3, 2.15), new THREE.Vector2(4.45, 2.4)], 84),
    rm
  );
  add(
    bowl,
    new THREE.TorusGeometry(3.3, 0.055, 8, 96).rotateX(Math.PI / 2),
    M('#aeb6c0', 0.38, 0.7),
    0,
    2.15,
    0
  );
  const roofTrussSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * 6.2832;
    const c = Math.cos(a);
    const s = Math.sin(a);
    roofTrussSegs.push([
      [3.3 * c, 2.15, 3.3 * s],
      [4.45 * c, 2.4, 4.45 * s],
    ]);
  }
  cableBatch(bowl, roofTrussSegs, 0.018, M('#9ea8b4', 0.4, 0.65));

  // Wettable Durban coastal concourse apron + stepped circular entry plinth ring
  add(g, B(11.4, 0.12, 11.4), MWet('#beb8ac', 0.84, 0.18, 0.05, 'stone'), 0, 0.06, 0);
  add(stadiumArch, C(4.56, 4.72, 0.1, 64), MStone('#cfc9be', 0.84), 0, 0.14, 0);

  // Instanced radial entrance concourse portals around the outer bowl base
  const portalT: InstanceTransform[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    portalT.push({ x: Math.cos(a) * 4.26, y: 0.34, z: Math.sin(a) * 4.26, ry: -a });
  }
  instancedMeshes(g, CB(0.26, 0.44, 0.62, 0.02), MStone('#8e8b82', 0.86), portalT);

  const stadiumLamps: StreetLampSpec[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.16;
    stadiumLamps.push({
      x: Math.cos(a) * 5.05,
      y: 0.12,
      z: Math.sin(a) * 5.05,
      kind: 'bollard',
      scale: 0.96,
      color: '#d8f2ff',
      poolRadius: 0.92,
    });
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + 0.785;
    stadiumLamps.push({
      x: Math.cos(a) * 4.82,
      y: 0.12,
      z: Math.sin(a) * 4.82,
      kind: 'uplight',
      scale: 1.15,
      color: '#bfe8ff',
      coneHeight: 2.35,
      coneRadius: 0.85,
      poolRadius: 1.05,
    });
  }
  addStreetLampSet(g, stadiumLamps);
  [-1, 1].forEach((s) =>
    add(stadiumArch, CB(0.65, 0.5, 0.65, 0.04), MStone('#9e9d98', 0.88), -5.6, 0.25, s * 1.7)
  );
  add(stadiumArch, CB(0.75, 0.5, 0.95, 0.04), MStone('#9e9d98', 0.88), 5.6, 0.25, 0);
  for (let i = 0; i < 5; i++)
    add(
      stadiumArch,
      B(0.3, 0.01, 2.0),
      M(i % 2 ? '#4d9d58' : '#3a8446', 0.95),
      -1.2 + i * 0.6,
      0.17,
      0
    );
  g.add(mergeByMaterial(stadiumArch));
  const sk = gondola('#b94838');
  g.add(sk);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.2832 + 0.2;
    tree(g, 6.9 * Math.cos(a), 6.9 * Math.sin(a), 0.95 + R(i) * 0.25, i % 2 ? 3 : 1);
  }
  g.userData.tick = (t: number) => {
    const raw = Math.sin(t * 0.25) * 0.5 + 0.5;
    const su = raw * raw * (3 - 2 * raw);
    const x = -5.2 + 10.4 * su;
    sk.position.set(x, yFn(x) - 0.1, 0);
    sk.rotation.z = Math.cos(t * 0.25) * 0.12 * (6 * raw * (1 - raw));
    gl.color.setHSL(0.54 + 0.03 * Math.sin(t * 0.55), 0.78, 0.72);
    gl.emissive.copy(gl.color);
  };
  g.scale.setScalar(0.95);
  return g;
}

export function bridge(): THREE.Group {
  const g = new THREE.Group();
  const wh = M('#d4d9d8', 0.34, 0.45);
  const dk = MStone('#31353e', 0.82, 0.018);
  const concPier = MStone('#9b9992', 0.88, 0.02);
  const roadMat = MWet('#41474b', 0.82, 0.14, 0.05, 'plaster');
  const bd = G('#ffd79a', 1.15);
  const staySegs: Array<readonly [[number, number, number], [number, number, number]]> = [];

  const bridgeArch = new THREE.Group();
  // Cantilevered deck + trapezoidal structural steel spine box girder
  add(bridgeArch, CB(15, 0.14, 1.6, 0.03), roadMat, 0, 1.7, 0);
  add(bridgeArch, CB(14.8, 0.16, 1.0, 0.02), dk, 0, 1.56, 0);
  [-7.4, 7.4].forEach((x) => add(bridgeArch, CB(1.25, 1.7, 1.82, 0.05), dk, x, 0.85, 0));

  // Asymmetric 42m north & 27m south twin-pylon towers (concrete pier base + steel H/X upper masts)
  const nightWash = G('#6b9dff', 0.72);
  (
    [
      [-2.3, 7.2, 8.9],
      [2.5, 4.8, 6.5],
    ] as const
  ).forEach(([mx, ph, topY]) => {
    [-0.9, 0.9].forEach((mz) => {
      add(bridgeArch, CB(0.32, 1.7, 0.32, 0.03), concPier, mx, 0.85, mz);
      add(bridgeArch, C(0.068, 0.14, ph, 12), wh, mx, 1.7 + ph / 2, mz);
      add(bridgeArch, new THREE.SphereGeometry(0.08, 10, 8), G('#ff3b3b', 1.9), mx, topY, mz);
      add(bridgeArch, C(0.085, 0.085, 0.14, 12), nightWash, mx, 2.2, mz);
      // 24 semi-fan stays per mast (the real bridge's arrangement); spacing is
      // compressed so the outer cables still land on the authored deck.
      for (const stay of bridgeStayAnchors(mx, topY)) {
        staySegs.push([
          [mx, stay.topY, mz],
          [stay.deckX, 1.82, mz],
        ]);
      }
    });
    // Cross-portal H-beam & diagonal X-bracing trusses
    add(bridgeArch, CB(0.24, 0.2, 1.85, 0.02), wh, mx, topY - 0.8, 0);
    add(bridgeArch, CB(0.22, 0.18, 1.85, 0.02), wh, mx, topY - 2.4, 0);
    staySegs.push([
      [mx, topY - 0.85, -0.88],
      [mx, topY - 2.35, 0.88],
    ]);
    staySegs.push([
      [mx, topY - 0.85, 0.88],
      [mx, topY - 2.35, -0.88],
    ]);
  });
  cableBatch(g, staySegs, 0.015, M('#c2cccf', 0.35, 0.75));

  // Glass pedestrian windscreens along bridge sides
  for (const s of [-0.82, 0.82]) {
    add(bridgeArch, CB(13.8, 0.24, 0.025, 0.005), MGlass('#a8d6e4', 0.45, 0.06), 0, 1.9, s);
  }

  // 42 real rail lines (#15b): one low-poly instanced strip per line. Wider
  // spacing across the yard keeps the deck clearance readable, and a plain box
  // instead of a rounded one keeps the batch cheap (12 tris × 42 = 504).
  const railTransforms: InstanceTransform[] = [];
  for (let k = 0; k < 42; k++) railTransforms.push({ x: 0, y: 0.05, z: -5.8 + k * 0.28 });
  instancedMeshes(g, B(18, 0.035, 0.05), M('#6e6960', 0.4, 0.8), railTransforms);
  for (const gx of [-5.2, 5.2]) {
    add(bridgeArch, CB(0.06, 0.95, 0.06, 0.01), dk, gx, 0.48, -3.5);
    add(bridgeArch, CB(0.06, 0.95, 0.06, 0.01), dk, gx, 0.48, 3.3);
    add(bridgeArch, CB(0.06, 0.06, 6.9, 0.01), dk, gx, 0.95, -0.1);
  }

  const trn = (
    [
      [-4, -1.2, '#b5532f'],
      [3, 1.8, '#3d6fa8'],
      [-0.5, -2.4, '#c8a53a'],
    ] as const
  ).map(([x, z, c], i) => {
    const m = train(c);
    m.position.set(x, 0.068, z);
    m.rotation.y = i % 2 ? Math.PI : 0;
    m.userData.x0 = x;
    g.add(m);
    return m;
  });

  // High-res Braamfontein office towers + Hillbrow + Sentech Tower
  const wt = litWindowMaterial({
    wall: '#343842',
    lit: '#ffd98a',
    dark: '#1f242c',
    cols: 8,
    rows: 16,
    seed: 11,
    chance: 0.56,
    intensity: 0.48,
  });
  // One instanced batch for the tower row, tinted per instance so the repeated
  // blocks do not read as the same building copy-pasted down the street.
  const towerT: InstanceTransform[] = [];
  const towerCols: THREE.Color[] = [];
  for (let i = 0; i < 16; i++) {
    const k = (i * 37) % 7;
    const h = 1.15 + k * 0.55;
    towerT.push({ x: -7.4 + i * 0.98, y: h / 2, z: -5.8 + (i % 3) * 0.55, sy: h });
    const towerTint = 0.88 + (0.22 * ((i * 53) % 7)) / 7;
    towerCols.push(
      new THREE.Color(
        towerTint,
        towerTint * (0.97 + 0.03 * (i % 3)),
        towerTint * (1.02 - 0.04 * (i % 5))
      )
    );
  }
  instancedMeshes(g, CB(0.92, 1, 0.92, 0.03), wt, towerT, towerCols);
  // Braamfontein stepped landmark office tower (replaces fake cylinder)
  add(g, CB(1.5, 3.6, 1.3, 0.04), wt, -5.5, 1.8, -4.1);
  add(g, CB(1.1, 1.4, 0.95, 0.04), wt, -5.5, 4.3, -4.1);
  // Street-level shopfronts: the city stays awake after the offices go dark.
  shopfrontBand(g, {
    x: -0.55,
    y: 0.3,
    z: -4.18,
    width: 13.4,
    height: 0.34,
    lit: '#ffcf86',
    seed: 23,
    chance: 0.82,
  });
  shopfrontBand(g, {
    x: -5.5,
    y: 0.3,
    z: -3.4,
    width: 1.35,
    height: 0.3,
    lit: '#ffe0a6',
    seed: 41,
    chance: 0.7,
  });

  const yl = M('#e8c84a', 0.6);
  const dashT: InstanceTransform[] = [];
  for (let i = 0; i < 20; i++) dashT.push({ x: -7 + i * 0.75, y: 1.79, z: 0 });
  instancedMeshes(g, B(0.4, 0.01, 0.05), yl, dashT);

  const bridgeLamps: StreetLampSpec[] = [];
  [-0.8, 0.8].forEach((z) => {
    add(g, CB(15, 0.1, 0.05, 0.015), wh, 0, 1.82, z);
    const ry = z > 0 ? Math.PI / 2 : -Math.PI / 2;
    for (let i = 0; i < 5; i++) {
      const x = -5.4 + i * 2.7;
      bridgeLamps.push({
        x,
        y: 1.82,
        z,
        kind: 'cobra',
        ry,
        scale: 0.78,
        color: '#ffbc6b',
        poolRadius: 1.05,
      });
    }
  });
  for (const px of [-2.3, 2.5]) {
    for (const pz of [-0.92, 0.92]) {
      bridgeLamps.push({
        x: px,
        y: 1.8,
        z: pz,
        kind: 'uplight',
        scale: 0.9,
        color: '#a8d4ff',
        coneHeight: 2.1,
        coneRadius: 0.62,
      });
    }
  }
  addStreetLampSet(g, bridgeLamps);

  // Commuters on the two narrow sidewalks (#10) — merged, shared-material silhouettes.
  [-6.1, -3.4, 1.3, 5.2].forEach((x, i) =>
    person(g, x, 1.78, i % 2 ? 0.65 : -0.65, 0.84, i % 2 ? 0 : Math.PI)
  );

  const bridgeKinds = ['sedan', 'suv', 'bakkie', 'sedan'] as const;
  const cars = [0, 1, 2, 3].map((i) => {
    // Left-hand traffic: eastbound keeps left (north, -Z), westbound keeps
    // left (south, +Z). Lights are batched below instead of per-car meshes.
    const dirX = i % 2 ? 1 : -1;
    const lane = leftLaneOffset(dirX, 0, 0.31);
    const c = createDetailedVehicle(
      bridgeKinds[i],
      ['#c33', '#dedad2', '#36c', '#fc3'][i],
      0.64,
      false
    );
    c.position.set(0, 1.77, lane.z);
    c.rotation.y = headingYaw(dirX, 0);
    g.add(c);
    return c;
  });
  const carLights = attachVehicleLights(g, cars);

  // Hillbrow & Sentech concrete telecom towers
  add(bridgeArch, C(0.18, 0.24, 5.4, 20), MStone('#9e9b93', 0.86), -6.5, 2.7, -3.5);
  add(bridgeArch, C(0.42, 0.36, 0.42, 20), bd, -6.5, 4.65, -3.5);
  add(bridgeArch, C(0.025, 0.05, 1.1, 8), wh, -6.5, 5.9, -3.5);

  add(bridgeArch, C(0.08, 0.15, 7, 12), wh, 6.5, 3.5, -4.6);
  add(bridgeArch, C(0.36, 0.42, 0.35, 14), bd, 6.5, 6, -4.6);
  add(bridgeArch, C(0.03, 0.03, 1.2, 6), wh, 6.5, 7.4, -4.6);
  g.add(mergeByMaterial(bridgeArch));
  for (let i = 0; i < 9; i++)
    tree(g, -6.5 + i * 1.65, 3.7 + (i % 2) * 0.4, 0.8 + R(i) * 0.3, i % 2 ? 0 : 2);
  g.userData.tick = (t: number, dt = 0.016) => {
    cars.forEach((c, i) => {
      const dir = i % 2 ? 1 : -1;
      const spd = 0.96;
      const span = 13.2;
      const halfSpan = span * 0.5;
      c.position.x = ((((t * spd * dir + i * 3.3) % span) + span) % span) - halfSpan;
      c.position.y = 1.77;
      spinAndBounceVehicle(c, spd, t, dt, i * 1.1);
    });
    trn.forEach((m, i) => {
      m.position.x =
        ((((t * (0.6 + i * 0.25) * (i % 2 ? -1 : 1) + (m.userData.x0 as number)) % 16) + 16) % 16) -
        8;
      m.rotation.z = Math.sin(t * 4.5 + i * 2.1) * 0.015;
    });
    carLights.sync();
  };
  g.scale.setScalar(0.92);
  return g;
}

export function hole(): THREE.Group {
  return drainSteps(hole.steps());
}
hole.steps = function* () {
  const g = new THREE.Group();
  // Broad flat rim, then steep benched kimberlite walls down to a dark pool.
  const pts = [
    new THREE.Vector2(0.01, -3.4),
    new THREE.Vector2(8.2, -3.4),
    new THREE.Vector2(8.2, 0),
    new THREE.Vector2(6.0, 0),
  ];
  let r = 6.0;
  let y = 0;
  for (let i = 0; i < 8; i++) {
    y -= 0.42;
    pts.push(new THREE.Vector2(r - 0.1, y));
    r -= 0.3;
    pts.push(new THREE.Vector2(r, y));
  }
  pts.push(new THREE.Vector2(0.01, y));
  const geo = new THREE.LatheGeometry(pts, 112);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const yy = p.getY(i);
    const z = p.getZ(i);
    if (yy < -0.01 && yy > -3.3 && Math.hypot(x, z) < 6.05) {
      const f = 1 + 0.055 * n(Math.atan2(z, x) * 2.5, yy * 1.4);
      p.setXYZ(i, x * f * 1.03, yy, z * f * 0.9);
    }
  }
  yield;
  // Real Kimberley pipe stratigraphy: red soil -> pale dolerite sill -> dark Ventersdorp shale
  const topSoil = new THREE.Color('#a68b61');
  const dolerite = new THREE.Color('#8a8577'); // grey rock faces below the ochre benches
  const shale = new THREE.Color('#3b3e42');
  tint(geo, (k, _x, yy, z) => {
    if (yy < -3.28) return k.copy(shale);
    if (yy > -0.01) return k.copy(topSoil);
    const ang = Math.atan2(z, _x);
    const depth = -yy / 3.2;
    const band = Math.floor(-yy * 6);
    const strata = 0.85 + 0.18 * (0.5 + 0.5 * Math.sin(band * 1.9 + 0.6));
    const groove = Math.pow(Math.max(0, Math.cos(ang * 18)), 8);
    if (depth < 0.16) k.copy(topSoil).lerp(dolerite, depth / 0.16);
    else if (depth < 0.42) k.copy(dolerite);
    else k.copy(dolerite).lerp(shale, Math.min(1, (depth - 0.42) / 0.52));
    return k.multiplyScalar(strata * (1 - groove * 0.24));
  });
  const vm = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    ...surfaceDetail('stone', 0.034),
    side: THREE.DoubleSide,
  });
  add(g, geo, vm);
  add(
    g,
    new THREE.TorusGeometry(6.02, 0.07, 8, 128).rotateX(Math.PI / 2),
    MStone('#a68b61', 0.92, 0.03),
    0,
    0.07,
    0
  ).scale.set(1.03, 1, 0.9);
  add(
    g,
    new THREE.CircleGeometry(3.45, 64).rotateX(-Math.PI / 2),
    MWater('#0e4044', 0.03, 0.18),
    0,
    -3.16,
    0
  ).scale.set(1.03, 1, 0.9);

  yield;
  // Authentic 4-leg structural steel Kimberley headgear frame + twin sheave wheels + volumetric cable
  const rs = M('#8d4e38', 0.45, 0.65);
  const legSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
  for (const [bx, bz] of [
    [5.85, -1.75],
    [5.85, -1.05],
    [6.75, -1.75],
    [6.75, -1.05],
  ] as const) {
    const tx = 6.3 + (bx - 6.3) * 0.35;
    const tz = -1.4 + (bz + 1.4) * 0.35;
    legSegs.push([
      [bx, 0, bz],
      [tx, 3.55, tz],
    ]);
  }
  for (const h of [0.85, 1.75, 2.65]) {
    const k = 1 - (h / 3.55) * 0.65;
    const x0 = 6.3 - 0.45 * k;
    const x1 = 6.3 + 0.45 * k;
    const z0 = -1.4 - 0.35 * k;
    const z1 = -1.4 + 0.35 * k;
    legSegs.push(
      [
        [x0, h, z0],
        [x1, h, z0],
      ],
      [
        [x0, h, z1],
        [x1, h, z1],
      ],
      [
        [x0, h, z0],
        [x0, h, z1],
      ],
      [
        [x1, h, z0],
        [x1, h, z1],
      ]
    );
  }
  legSegs.push(
    [
      [7.4, 0, -1.6],
      [6.4, 3.5, -1.55],
    ],
    [
      [7.4, 0, -1.2],
      [6.4, 3.5, -1.25],
    ]
  );
  cableBatch(g, legSegs, 0.062, rs);

  const wl = new THREE.Group();
  wl.position.set(6.3, 3.6, -1.4);
  g.add(wl);
  for (const dz of [-0.14, 0.14]) {
    add(wl, new THREE.TorusGeometry(0.38, 0.045, 8, 24), rs, 0, 0, dz);
    add(wl, CB(0.74, 0.036, 0.036, 0.01), rs, 0, 0, dz);
    add(wl, CB(0.036, 0.74, 0.036, 0.01), rs, 0, 0, dz);
  }
  add(wl, new THREE.SphereGeometry(0.055, 8, 6), G('#ffb55c', 1.65), 0, 0.44, 0);

  yield;
  // Cantilevered rim viewing platform & glass balustrade
  add(g, CB(1.85, 0.12, 2.2, 0.02), M('#525862', 0.45, 0.6), 0, 0.1, 5.65);
  add(g, CB(1.85, 0.9, 0.05, 0.01), MT('#b8e6f0', 0.34, 0.08, 0.2, true), 0, 0.58, 4.6);
  const fm = M('#444950', 0.45, 0.7);
  const postT: InstanceTransform[] = [];
  for (let i = 0; i < 44; i++) {
    const ang = (i / 44) * 6.2832;
    postT.push({ x: 6.42 * Math.cos(ang), y: 0.27, z: 5.75 * Math.sin(ang) });
  }
  instancedMeshes(g, C(0.02, 0.02, 0.55, 6), fm, postT);
  add(
    g,
    new THREE.TorusGeometry(6.42, 0.015, 6, 128).rotateX(Math.PI / 2),
    fm,
    0,
    0.5,
    0
  ).scale.set(1, 1, 0.9);
  const hoistCable = add(g, C(0.022, 0.022, 1, 6), M('#2a2e34', 0.4, 0.8), 4.25, 0.8, -1.0);
  const bk = add(g, CB(0.3, 0.25, 0.3, 0.03), rs, 2.2, -2.0, -0.6);

  yield;
  // Batched Karoo scrub bushes & tailings spoil heaps
  const scrubT: InstanceTransform[] = [];
  for (let i = 0; i < 34; i++) {
    const ang = R(i) * 6.2832;
    const rad = 6 + R(i + 50) * 1.4;
    scrubT.push({
      x: rad * Math.cos(ang),
      y: 0.1,
      z: rad * Math.sin(ang),
      sx: 0.5 + R(i) * 0.7,
      sy: 0.35 + R(i + 3) * 0.45,
      sz: 0.5 + R(i + 7) * 0.7,
    });
  }
  instancedMeshes(g, new THREE.IcosahedronGeometry(0.28, 1), Mc('#6b6e3e'), scrubT, [
    '#7a6a40',
    '#5c6e3a',
    '#8c7248',
  ]);

  (
    [
      [-7.4, -3.4, '#6b7f8c'],
      [-6.2, -5.2, '#7a8c97'],
      [6.6, 4.6, '#6b7f8c'],
    ] as const
  ).forEach(([x, z, c]) =>
    add(g, new THREE.ConeGeometry(0.8, 0.55, 16), MStone(c, 0.94), x, 0.27, z)
  );
  yield;
  const tentGeo = new THREE.ConeGeometry(0.28, 0.5, 4);
  const tentLightT: InstanceTransform[] = [];
  const tentTanT: InstanceTransform[] = [];
  for (let i = 0; i < 7; i++) {
    const q = 0.1 + i * 0.14;
    const item: InstanceTransform = {
      x: 6.4 * Math.cos(q),
      y: 0.25,
      z: 6.4 * Math.sin(q),
      ry: 0.785,
    };
    (i % 2 ? tentLightT : tentTanT).push(item);
  }
  instancedMeshes(g, tentGeo, MPlaster('#e8dcc0', 0.88), tentLightT);
  instancedMeshes(g, tentGeo, MPlaster('#c9b48a', 0.88), tentTanT);
  // Historic pitched-roof Kimberley mine museum hall
  colonialHouse(g, {
    x: -2.5,
    y: 0,
    z: 6.45,
    w: 1.3,
    h: 0.48,
    d: 0.84,
    wall: '#ebe4d3',
    roof: '#8d4e38',
  });
  addStreetLampSet(g, [
    { x: -3.2, y: 0, z: 6.45, kind: 'lantern', scale: 0.88, color: '#ffd588', poolRadius: 0.82 },
    { x: -1.8, y: 0, z: 6.45, kind: 'lantern', scale: 0.88, color: '#ffd588', poolRadius: 0.82 },
    {
      x: -0.95,
      y: 0.16,
      z: 4.75,
      kind: 'bollard',
      scale: 0.85,
      color: '#ffe09c',
      poolRadius: 0.72,
    },
    { x: 0.95, y: 0.16, z: 4.75, kind: 'bollard', scale: 0.85, color: '#ffe09c', poolRadius: 0.72 },
    {
      x: -0.95,
      y: 0.16,
      z: 6.45,
      kind: 'bollard',
      scale: 0.85,
      color: '#ffe09c',
      poolRadius: 0.72,
    },
    { x: 0.95, y: 0.16, z: 6.45, kind: 'bollard', scale: 0.85, color: '#ffe09c', poolRadius: 0.72 },
    {
      x: 6.3,
      y: 0,
      z: -1.05,
      kind: 'uplight',
      scale: 1.0,
      color: '#ffb868',
      coneHeight: 1.75,
      coneRadius: 0.62,
    },
  ]);

  const dN = 90;
  const dA: number[] = [];
  const dB: number[] = [];
  const dU: number[] = [];
  const dp = new Float32Array(dN * 3);
  for (let i = 0; i < dN; i++) {
    dA.push(R(i + 400) * 6.2832);
    dB.push(R(i + 500) * 3.2);
    dU.push(Math.sqrt(R(i + 600)));
  }
  const dg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const pt = new THREE.Points(
    dg,
    new THREE.PointsMaterial({
      color: '#ecc99a',
      size: 0.08,
      map: getSoftTexture(),
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    })
  );
  pt.frustumCulled = false;
  g.add(pt);
  const upd = (t: number) => {
    for (let i = 0; i < dN; i++) {
      const yy = -3.2 + ((dB[i] + t * 0.15) % 3.2);
      const rr = dU[i] * (1.4 + (yy + 3.2) * 1.05);
      dp[i * 3] = rr * Math.cos(dA[i]);
      dp[i * 3 + 1] = yy;
      dp[i * 3 + 2] = rr * Math.sin(dA[i]);
    }
    dg.attributes.position.needsUpdate = true;
  };
  upd(0);
  for (let i = 0; i < 6; i++) {
    const q = 4.3 + i * 0.35;
    tree(g, 6.8 * Math.cos(q), 6.8 * Math.sin(q), 0.9 + R(i) * 0.3, 2);
  }
  const rp = [0, 1, 2].map(() =>
    add(
      g,
      new THREE.RingGeometry(0.9, 0.96, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#bff',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      }),
      0,
      -3.22,
      0
    )
  );
  g.position.y = 3.2;
  const w = new THREE.Group();
  w.add(g);
  const hoistDir = new THREE.Vector3();
  const hoistTop = new THREE.Vector3(6.3, 3.6, -1.4);
  const hoistCur = new THREE.Vector3();
  const hoistMid = new THREE.Vector3();
  const hoistUp = new THREE.Vector3(0, 1, 0);
  w.userData.tick = (t: number) => {
    upd(t);
    const u = (Math.sin(t * 0.4) + 1) / 2;
    hoistCur.set(2.2 + 4.1 * u, -2.0 + 5.1 * u, -0.6 - 0.8 * u);
    bk.position.copy(hoistCur);
    const len = Math.max(0.1, hoistTop.distanceTo(hoistCur));
    hoistMid.addVectors(hoistTop, hoistCur).multiplyScalar(0.5);
    hoistDir.subVectors(hoistTop, hoistCur).divideScalar(len);
    hoistCable.position.copy(hoistMid);
    hoistCable.quaternion.setFromUnitVectors(hoistUp, hoistDir);
    hoistCable.scale.set(1, len, 1);
    wl.rotation.z = -u * 12;
    rp.forEach((ring, i) => {
      const k = (t * 0.25 + i / 3) % 1;
      ring.scale.setScalar(0.4 + k * 1.4);
      ring.material.opacity = 0.5 * (1 - k);
    });
  };
  return w;
};

export function voortrekker(): THREE.Group {
  const g = new THREE.Group();
  const gr = MStone('#9c8a80', 0.82, 0.022);
  const dk = MStone('#685f52', 0.88, 0.025);
  const plaza = MWet('#9c8a80', 0.86, 0.18, 0.04, 'stone');
  const bz = M('#4d5548', 0.42, 0.72);
  const gl = G('#b69c55', 1.25);

  const vtArch = new THREE.Group();
  add(vtArch, B(15.1, 0.16, 15.1), plaza, 0, 0.08, 0);
  (
    [
      [7.4, 0.3],
      [6.6, 0.3],
      [5.8, 0.3],
    ] as const
  ).forEach(([w, h], i) => add(vtArch, CB(w, h, w, 0.04), dk, 0, 0.15 + i * 0.3, 0));

  // Chamfered 40m granite cube + Hall of Heroes frieze + recessed vertical lancets
  add(vtArch, CB(4.2, 3.8, 4.2, 0.08), gr, 0, 2.8, 0);
  add(vtArch, CB(4.56, 0.28, 4.56, 0.04), dk, 0, 4.82, 0);
  add(vtArch, CB(3.4, 0.6, 4.32, 0.03), dk, 0, 3.5, 0);
  add(g, CB(1.0, 1.6, 0.06, 0.02), gl, 0, 1.7, 2.12);
  // Side lancet windows
  for (const s of [-1, 1]) {
    add(g, CB(0.06, 1.8, 0.42, 0.015), gl, s * 2.12, 2.5, 0);
  }
  // Granite reveals turn the glowing slits into recessed lancet windows.
  const monumentFacade = new THREE.Group();
  facadeWindow(monumentFacade, {
    x: 0,
    y: 1.7,
    z: 2.14,
    width: 0.55,
    height: 1.5,
    depth: 0.12,
    frame: '#9c8a80',
    glass: '#2c2418',
  });
  for (const s of [-1, 1]) {
    facadeWindow(monumentFacade, {
      x: s * 2.14,
      y: 2.5,
      z: 0,
      width: 0.5,
      height: 1.6,
      depth: 0.12,
      frame: '#9c8a80',
      glass: '#2c2418',
      rotationY: s * (Math.PI / 2),
    });
    facadeWindow(monumentFacade, {
      x: s * 1.2,
      y: 2.5,
      z: 2.14,
      width: 0.42,
      height: 0.7,
      depth: 0.1,
      frame: '#9c8a80',
      glass: '#2c2418',
    });
  }
  corniceBand(monumentFacade, {
    x: 0,
    y: 4.65,
    z: 2.14,
    width: 4.3,
    depth: 0.16,
    height: 0.12,
    color: '#685f52',
  });
  g.add(mergeByMaterial(monumentFacade));
  // Corner Art-Deco granite buttresses housing carved pioneer statues (no turret spheres)
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].forEach(([x, z]) => {
    add(vtArch, CB(0.78, 3.1, 0.78, 0.05), gr, x * 2.35, 2.45, z * 2.35);
    // Stepped Art-Deco relief pillar figure carved inside each corner pilaster
    add(vtArch, CB(0.32, 0.72, 0.32, 0.04), dk, x * 2.44, 4.35, z * 2.44);
    add(vtArch, CB(0.24, 0.24, 0.24, 0.04), dk, x * 2.44, 4.78, z * 2.44);
  });
  // Great Zimbabwe inspired zig-zag chevron stone frieze ringing top parapet
  const chevT: InstanceTransform[] = [];
  for (let side = 0; side < 4; side++) {
    for (let k = -5; k <= 5; k++) {
      const dist = k * 0.4;
      const diag = (k % 2 ? 1 : -1) * 0.46;
      if (side < 2) {
        chevT.push({ x: dist, y: 4.82, z: (side === 0 ? 1 : -1) * 2.28, rz: diag });
      } else {
        chevT.push({
          x: (side === 2 ? 1 : -1) * 2.28,
          y: 4.82,
          z: dist,
          rx: diag,
          ry: Math.PI / 2,
        });
      }
    }
  }
  instancedMeshes(g, CB(0.26, 0.07, 0.06, 0.01), gr, chevT);

  // Assegai gateway flanking the entrance + black-wildebeest frieze (#15b).
  // Both are static instanced/merged silhouettes in the existing dark materials.
  const assegaiT: InstanceTransform[] = [
    { x: -1.05, y: 1.35, z: 2.55, rx: 0.08 },
    { x: 1.05, y: 1.35, z: 2.55, rx: -0.08 },
  ];
  instancedMeshes(g, C(0.028, 0.034, 2.3, 6), dk, assegaiT);
  instancedMeshes(
    g,
    new THREE.ConeGeometry(0.09, 0.36, 5),
    dk,
    assegaiT.map((t) => ({ x: t.x, y: 2.68, z: t.z, rx: t.rx }))
  );
  const frieze = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const x = -1.9 + i * 0.475;
    add(frieze, B(0.24, 0.11, 0.04), bz, x, 4.36, 2.3);
    add(frieze, B(0.08, 0.09, 0.045), bz, x + 0.13, 4.43, 2.3);
    add(frieze, B(0.03, 0.11, 0.03), bz, x + 0.09, 4.52, 2.3);
  }
  g.add(mergeByMaterial(frieze));

  // Interior Hall of Heroes floor + red granite Cenotaph plinth revealed by cutaway/explode peek
  add(vtArch, C(1.75, 1.75, 0.06, 32), MStone('#cfc6b2', 0.55), 0, 1.04, 0);
  add(vtArch, CB(0.62, 0.26, 0.34, 0.018), MStone('#7d2f28', 0.58), 0, 1.2, 0);
  add(vtArch, CB(0.76, 0.06, 0.46, 0.012), dk, 0, 1.08, 0);
  g.add(mergeByMaterial(vtArch));

  // Shallow stepped granite dome with a dark central oculus (lifts during Cutaway Peek)
  const roofCap = new THREE.Group();
  roofCap.userData.explodePart = { dy: 2.15 };
  add(roofCap, C(1.8, 1.94, 0.78, 48), gr, 0, 5.34, 0);
  const dome = add(
    roofCap,
    new THREE.SphereGeometry(1.8, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    dk,
    0,
    5.73,
    0
  );
  dome.scale.y = 0.52;
  add(roofCap, new THREE.TorusGeometry(0.36, 0.08, 10, 32).rotateX(-Math.PI / 2), dk, 0, 6.66, 0);
  add(
    roofCap,
    new THREE.CircleGeometry(0.3, 32).rotateX(-Math.PI / 2),
    M('#17140f', 0.92),
    0,
    6.65,
    0
  );
  g.add(mergeByMaterial(roofCap));

  // Tilted 16 December noon sunbeam shaft striking the Hall of Heroes Cenotaph
  const oculusShaft = add(
    g,
    new THREE.ConeGeometry(0.54, 4.95, 16, 1, true),
    createVolumetricBeamMaterial({
      color: '#ffe5a3',
      opacity: 0.28,
      softBottom: 0.28,
      softTop: 0.22,
      dustStrength: 0.3,
    }),
    -0.08,
    3.92,
    0.05
  );
  oculusShaft.rotation.set(0.06, 0, 0.08);
  oculusShaft.renderOrder = 3;
  oculusShaft.userData.noShadow = true;
  oculusShaft.userData.cannotReceiveAO = true;
  oculusShaft.userData.noGroundHit = true;
  oculusShaft.userData.noPhysicsObstacle = true;

  // Anton van Wouw bronze mother-and-child pedestal & flanking children
  const statue = new THREE.Group();
  statue.position.set(0, 0, 3.4);
  add(statue, CB(0.68, 0.14, 0.68, 0.025), dk, 0, 0.67, 0);
  add(statue, CB(0.56, 0.52, 0.56, 0.03), dk, 0, 0.99, 0);
  add(statue, CB(0.32, 0.16, 0.04, 0.008), bz, 0, 1.02, 0.29);
  // Draped Voortrekker mother figure with kappie bonnet
  add(statue, C(0.11, 0.21, 0.46, 10), bz, 0, 1.48, 0);
  add(statue, C(0.1, 0.115, 0.28, 10), bz, 0, 1.84, 0);
  add(statue, new THREE.SphereGeometry(0.115, 10, 8), bz, 0, 1.98, 0).scale.set(1.2, 0.62, 0.85);
  add(statue, new THREE.SphereGeometry(0.088, 10, 8), bz, 0, 2.1, 0);
  add(statue, CB(0.14, 0.14, 0.16, 0.03), bz, 0, 2.12, -0.015);
  // Flanking Voortrekker children clutching skirt pleats
  for (const s of [-1, 1]) {
    add(statue, C(0.055, 0.085, 0.36, 8), bz, s * 0.15, 1.43, s * 0.04);
    add(statue, new THREE.SphereGeometry(0.058, 8, 6), bz, s * 0.15, 1.66, s * 0.04);
  }
  mergeByMaterial(statue);
  g.add(statue);

  // Ring of ox-wagons with canvas tilts & paired wooden wheels
  const wagonT: InstanceTransform[] = [];
  const noseT: InstanceTransform[] = [];
  const tiltT: InstanceTransform[] = [];
  const wheelT: InstanceTransform[] = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * 6.2832;
    const x = 6.9 * Math.cos(a);
    const z = 6.9 * Math.sin(a);
    wagonT.push({ x, y: 0.3, z, ry: -a });
    noseT.push({ x: 7.28 * Math.cos(a), y: 0.3, z: 7.28 * Math.sin(a), ry: -a });
    tiltT.push({ x, y: 0.53, z, ry: -a });
    const dx = Math.cos(a) * 0.2;
    const dz = Math.sin(a) * 0.2;
    const tx = -Math.sin(a) * 0.15;
    const tz = Math.cos(a) * 0.15;
    wheelT.push({ x: x + dx + tx, y: 0.19, z: z + dz + tz, ry: -a });
    wheelT.push({ x: x - dx - tx, y: 0.19, z: z - dz - tz, ry: -a });
  }
  instancedMeshes(g, CB(0.66, 0.32, 0.26, 0.03), dk, wagonT);
  instancedMeshes(g, new THREE.ConeGeometry(0.19, 0.4, 4).rotateZ(-Math.PI / 2), dk, noseT);
  instancedMeshes(
    g,
    new THREE.CylinderGeometry(0.11, 0.11, 0.56, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2),
    gr,
    tiltT
  );
  instancedMeshes(g, new THREE.TorusGeometry(0.1, 0.018, 5, 12), bz, wheelT);

  addStreetLampSet(g, [
    { x: -0.92, y: 0.2, z: 6.4, kind: 'victorian', scale: 1.02, color: '#ffc970' },
    { x: 0.92, y: 0.2, z: 6.4, kind: 'victorian', scale: 1.02, color: '#ffc970' },
    { x: -0.92, y: 0.2, z: 4.35, kind: 'lantern', scale: 0.95, color: '#ffca72' },
    { x: 0.92, y: 0.2, z: 4.35, kind: 'lantern', scale: 0.95, color: '#ffca72' },
    { x: -2.42, y: 0.8, z: 2.42, kind: 'uplight', scale: 1.05, color: '#ffb95e', coneHeight: 1.85 },
    { x: 2.42, y: 0.8, z: 2.42, kind: 'uplight', scale: 1.05, color: '#ffb95e', coneHeight: 1.85 },
    {
      x: -2.42,
      y: 0.8,
      z: -2.42,
      kind: 'uplight',
      scale: 1.05,
      color: '#ffb95e',
      coneHeight: 1.85,
    },
    { x: 2.42, y: 0.8, z: -2.42, kind: 'uplight', scale: 1.05, color: '#ffb95e', coneHeight: 1.85 },
  ]);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.4;
    tree(g, 7.1 * Math.cos(a), 7.1 * Math.sin(a), 0.82, 2);
  }
  const mo = drift(g, 45, '#ffd88a', 0.06, (i, t) => [
    Math.cos(i * 2.4 + t * 0.1) * (2 + R(i) * 4),
    0.5 + ((R(i + 3) * 4 + t * 0.2) % 4),
    Math.sin(i * 2.4 + t * 0.1) * (2 + R(i) * 4),
  ]);
  g.userData.tick = (t: number) => {
    mo(t);
    gl.color.setHSL(0.1, 0.9, 0.5 + 0.1 * Math.sin(t * 2));
    gl.emissive.copy(gl.color);
  };
  return g;
}

export function capePoint(): THREE.Group {
  const g = new THREE.Group();
  const wh = MPlaster('#d9d5c5', 0.62);
  const dk = M('#343c3d', 0.45, 0.65);
  sea(g, '#28627c', '#3fa3b5');
  // Two distinct sandstone humps: the high old-light peak and a lower shoulder, kept clear of spiral road.
  rock(g, 1.18, 2.18, 3.8, -1.6, -0.2, '#73755d', '#a08f6d', 0.09);
  rock(g, 0.92, 1.48, 2.2, 2.75, -0.95, '#73755d', '#95866a', 0.1);
  rock(g, 0.82, 1.28, 1.5, -0.45, 0.15, '#697051', '#8a8468', 0.1);
  [
    [3.85, 2.15, 0.72],
    [-4.95, -3.15, 0.56],
    [2.6, -3.75, 0.58],
  ].forEach(([x, z, r], i) =>
    rock(g, r * 0.7, r * 1.2, 1.2 + i * 0.3, x, z, '#697051', '#8a8468', 0.11)
  );
  // Extra buttresses and a skirt of weathered scree at the cliff foot (tucked safely inside spiral core).
  rock(g, 0.5, 0.85, 2.2, -0.95, -0.75, '#73755d', '#95866a', 0.1);
  rock(g, 0.48, 0.82, 1.9, -2.15, 0.35, '#73755d', '#95866a', 0.1);
  rock(g, 0.85, 1.4, 1.5, 4.9, -1.9, '#697051', '#8a8468', 0.12);
  const screeT: InstanceTransform[] = [];
  for (let i = 0; i < 26; i++) {
    const a = R(i + 70) * 6.28;
    const r = 3.9 + R(i + 90) * 1.9;
    screeT.push({
      x: -0.4 + r * Math.cos(a),
      y: 0.24,
      z: 0.2 + r * Math.sin(a),
      sx: 0.3 + R(i) * 0.35,
      sy: 0.22 + R(i + 3) * 0.22,
      sz: 0.3 + R(i + 6) * 0.35,
    });
  }
  scatterRocks(g, screeT, '#73755d', '#95866a');
  const capeArch = new THREE.Group();
  // Separate fynbos caps make the two-summit profile legible from any angle.
  add(capeArch, C(1.08, 1.12, 0.1, 48), MStone('#697051', 0.95), -1.6, 3.84, -0.2);
  add(capeArch, C(0.84, 0.9, 0.09, 40), MStone('#5f7639', 0.95), 2.75, 2.24, -0.95);

  // Batched Cape fynbos cushions on both shoulders — scrub only, no trees.
  const bushT: InstanceTransform[] = [];
  for (let i = 0; i < 26; i++) {
    const high = i < 17;
    const a = R(i) * 6.28;
    const r = R(i + 3) * (high ? 0.92 : 0.68);
    bushT.push({
      x: (high ? -1.6 : 2.75) + r * Math.cos(a),
      y: high ? 3.94 : 2.34,
      z: (high ? -0.2 : -0.95) + r * Math.sin(a),
      sx: 0.7 + R(i + 20) * 0.5,
      sy: 0.45 + R(i + 25) * 0.3,
      sz: 0.7 + R(i + 28) * 0.5,
    });
  }
  instancedMeshes(g, new THREE.IcosahedronGeometry(0.18, 1), Mc('#697051'), bushT, [
    '#5f7042',
    '#7a7f4e',
    '#8a8260',
  ]);

  // 1860 Old Cast-Iron Lighthouse on the high peak: black lower, white upper, corbelled gallery & red cupola (NO active beam!)
  const castBlack = M('#262b30', 0.48, 0.6);
  const redDome = M('#9c382c', 0.46, 0.25);
  const museumLantern = G('#ffdb88', 0.45);
  add(capeArch, C(0.46, 0.5, 0.14, 24), dk, -1.6, 3.88, -0.2);
  add(capeArch, C(0.32, 0.4, 0.86, 24), castBlack, -1.6, 4.33, -0.2);
  add(capeArch, C(0.27, 0.32, 0.66, 24), wh, -1.6, 5.09, -0.2);
  add(capeArch, C(0.45, 0.3, 0.1, 24), castBlack, -1.6, 5.4, -0.2);
  add(capeArch, C(0.48, 0.48, 0.07, 24), castBlack, -1.6, 5.48, -0.2);
  railing(capeArch, 0.45, -1.6, 5.51, -0.2, castBlack, 10, 0.14, 0.012);
  add(capeArch, C(0.22, 0.22, 0.3, 16), museumLantern, -1.6, 5.66, -0.2);
  add(
    capeArch,
    new THREE.SphereGeometry(0.28, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    redDome,
    -1.6,
    5.81,
    -0.2
  );
  add(capeArch, new THREE.SphereGeometry(0.055, 10, 8), redDome, -1.6, 6.1, -0.2);
  colonialHouse(g, {
    x: -1.6,
    y: 3.88,
    z: -1.05,
    w: 0.75,
    h: 0.34,
    d: 0.48,
    wall: '#d9d5c5',
    roof: '#343c3d',
  });

  // 1919 Working Dias Point Lighthouse on lower shoulder: square whitewashed masonry carrying the active sweeping beam
  const ltNew = G('#fff0a8', 2.4);
  add(capeArch, CB(0.46, 0.68, 0.46, 0.02), wh, 2.75, 2.62, -0.95);
  add(capeArch, CB(0.56, 0.06, 0.56, 0.01), dk, 2.75, 2.99, -0.95);
  add(capeArch, C(0.15, 0.15, 0.24, 16), ltNew, 2.75, 3.14, -0.95);
  add(
    capeArch,
    new THREE.SphereGeometry(0.19, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    redDome,
    2.75,
    3.26,
    -0.95
  );

  // Winding switchback road snaking cleanly around the cliff face to the old lighthouse
  const roadPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 72; i++) {
    const u = i / 72;
    const a = 0.68 + u * Math.PI * 3.05;
    const rad = 4.28 - u * 2.48;
    roadPts.push(
      new THREE.Vector3(-1.6 + rad * Math.cos(a), 0.22 + u * 3.6, -0.2 + rad * Math.sin(a))
    );
  }
  const roadCurve = new THREE.CatmullRomCurve3(roadPts);
  const roadLen = roadCurve.getLength();
  createSculptedRoad(g, roadCurve, {
    segments: 108,
    halfWidth: 0.48,
    shoulderWidth: 0.05,
    crownHeight: 0.012,
    skirtDepth: 0.76,
    batter: 0.14,
    deckColor: '#565a5e',
    curbColor: '#b5ab94',
    skirtColor: '#76705d',
    centerLineColor: '#e4dec8',
    centerLineDash: [0.18, 0.2],
    guardrailSide: 'outer',
    outerOriginXZ: [-1.6, -0.2],
    retainingPiers: true,
    pierCount: 9,
    pierBottomY: 0.16,
    pierColor: '#6d6759',
  });
  // Anchor base gate apron and summit turnaround plaza so the road never hangs at either end
  const roadStart = roadCurve.getPointAt(0);
  const roadEnd = roadCurve.getPointAt(1);
  add(capeArch, C(0.68, 0.82, 0.22, 24), MStone('#76705d', 0.94), roadStart.x, 0.12, roadStart.z);
  add(
    capeArch,
    C(0.58, 0.72, 0.22, 24),
    MStone('#8f8878', 0.92),
    roadEnd.x,
    roadEnd.y - 0.1,
    roadEnd.z
  );
  addTunnelPortal(g, roadStart, roadCurve.getTangentAt(0).negate(), {
    stoneColor: '#6d6759',
    trimColor: '#b5ab94',
    scale: 0.92,
    roadWidth: 0.72,
  });

  const capeKinds = ['sedan', 'suv', 'bakkie'] as const;
  const roadCars = ['#c33', '#e8c84a', '#e3e1da'].map((col, i) => {
    const c = createDetailedVehicle(capeKinds[i], col, i === 1 ? 0.52 : 0.48, false);
    g.add(c);
    return c;
  });
  const roadLights = attachVehicleLights(g, roadCars);

  // Flying Dutchman Funicular: volumetric TubeGeometry parallel steel rails + instanced timber sleepers
  add(capeArch, C(0.85, 0.95, 0.06, 28), MStone('#8f8878', 0.96), 3.9, 0.3, -2.6);
  const funicularCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(3.9, 0.38, -2.6),
    new THREE.Vector3(2.4, 1.5, -1.8),
    new THREE.Vector3(0.5, 2.7, -0.9),
    new THREE.Vector3(-1.4, 3.55, -0.2),
  ]);
  const railLeftPts: THREE.Vector3[] = [];
  const railRightPts: THREE.Vector3[] = [];
  const sleeperT: InstanceTransform[] = [];
  for (let i = 0; i <= 28; i++) {
    const u = i / 28;
    const p = funicularCurve.getPointAt(u);
    const tg = funicularCurve.getTangentAt(u);
    const perp = new THREE.Vector3(-tg.z, 0, tg.x).normalize().multiplyScalar(0.085);
    railLeftPts.push(p.clone().add(perp));
    railRightPts.push(p.clone().sub(perp));
    if (i % 2 === 0) {
      sleeperT.push({ x: p.x, y: p.y - 0.012, z: p.z, ry: Math.atan2(-tg.z, tg.x) });
    }
  }
  const railMat = M('#555a62', 0.42, 0.72);
  add(
    capeArch,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railLeftPts), 40, 0.018, 6, false),
    railMat
  );
  add(
    capeArch,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railRightPts), 40, 0.018, 6, false),
    railMat
  );
  instancedMeshes(g, CB(0.05, 0.022, 0.24, 0.005), MWood('#5c4632', 0.88), sleeperT);
  const funicularCar = add(g, CB(0.24, 0.16, 0.18, 0.02), M('#d8d2c4', 0.68), 3.9, 0.55, -2.6);
  addStreetLampSet(g, [
    { x: 3.35, y: 0.33, z: -2.15, kind: 'lantern', scale: 0.9, color: '#ffcf80' },
    { x: 4.35, y: 0.33, z: -2.95, kind: 'lantern', scale: 0.9, color: '#ffcf80' },
    { x: 3.65, y: 0.33, z: -3.2, kind: 'bollard', scale: 0.9, color: '#ffcf80' },
    { x: -1.18, y: 3.56, z: -0.42, kind: 'lantern', scale: 0.82, color: '#ffd98e' },
  ]);

  // Sandy cove with turquoise shallows and drifting surf rings.
  const beachX = 4.6;
  const beachZ = 4.0;
  add(capeArch, C(1.45, 1.55, 0.07, 48), MStone('#c8b793', 0.96), beachX, 0.13, beachZ);
  add(capeArch, C(0.95, 1.0, 0.03, 40), MStone('#d9c7a0', 0.96), beachX, 0.18, beachZ);
  add(
    capeArch,
    new THREE.RingGeometry(1.5, 1.85, 48).rotateX(-Math.PI / 2),
    MWater('#378896', 0.08, 0.22),
    beachX,
    0.12,
    beachZ
  );
  const surf = [0, 1, 2].map(() => {
    const ring = add(
      g,
      new THREE.RingGeometry(1.5, 1.6, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#eafaff',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        depthWrite: false,
      }),
      beachX,
      0.15,
      beachZ
    );
    ring.userData.tracksCoastalTide = true;
    return ring;
  });
  const skiff = boat('#d8543c', 0.7);
  const skiffWake = createVesselWake({ length: 1.35, width: 0.62, opacity: 0.54 });
  skiff.add(skiffWake.mesh);
  g.add(skiff);

  // Coastal fynbos scrub on low islets — never trees on the headland.
  const isletBushT: InstanceTransform[] = [];
  [2.0, 3.2, 4.4, 5.6].forEach((a, i) => {
    const r = 4.9 + R(i + 120) * 0.9;
    const x = -0.4 + r * Math.cos(a);
    const z = 0.2 + r * Math.sin(a);
    rock(g, 0.75, 1.25, 0.55, x, z, '#73755d', '#95866a', 0.14);
    add(capeArch, C(0.78, 0.82, 0.06, 24), MStone('#697051', 0.95), x, 0.58, z);
    for (let k = 0; k < 3; k++) {
      const aa = R(i * 7 + k) * 6.28;
      const rr = R(i * 11 + k) * 0.45;
      isletBushT.push({
        x: x + rr * Math.cos(aa),
        y: 0.7,
        z: z + rr * Math.sin(aa),
        sx: 0.9 + R(i + k) * 0.5,
        sy: 0.5 + R(i + 3 + k) * 0.3,
        sz: 0.9 + R(i + 6 + k) * 0.5,
      });
    }
  });
  g.add(mergeByMaterial(capeArch));
  instancedMeshes(g, new THREE.IcosahedronGeometry(0.26, 1), Mc('#697051'), isletBushT, [
    '#5f7042',
    '#7a7f4e',
    '#8a8260',
  ]);

  // Active rotating volumetric beam belongs solely to the 1919 working Dias Point light!
  const bmat = createVolumetricBeamMaterial({ color: '#fff4b8', opacity: 0.28 });
  const bmNew = new THREE.Group();
  bmNew.position.set(2.75, 3.14, -0.95);
  bmNew.userData.noShadow = true;
  bmNew.userData.cannotReceiveAO = true;
  bmNew.userData.noGroundHit = true;
  bmNew.userData.noPhysicsObstacle = true;
  g.add(bmNew);
  [0, Math.PI].forEach((a) => {
    const c = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 4.2, 16, 1, true).rotateZ(Math.PI / 2).translate(2.1, 0, 0),
      bmat
    );
    c.rotation.y = a;
    c.userData.noShadow = true;
    c.userData.cannotReceiveAO = true;
    c.userData.noGroundHit = true;
    c.userData.noPhysicsObstacle = true;
    bmNew.add(c);
  });
  const sweepNew = addLighthouseSweep(g, 2.75, 0.17, -0.95, 6.2, '#ffefb2');
  sweepNew.userData.noGroundHit = true;
  sweepNew.userData.noPhysicsObstacle = true;
  funicularCar.userData.noGroundHit = true;
  funicularCar.userData.noPhysicsObstacle = true;
  const spray = drift(
    g,
    60,
    '#e8f8ff',
    0.1,
    (i, t) => {
      const a = R(i * 3) * 6.28;
      const k = (t * 0.45 + R(i * 7)) % 1;
      const rad = 3.55 + k * 0.75;
      return [
        -0.4 + Math.cos(a) * rad,
        0.15 + Math.sin(k * Math.PI) * 0.55,
        0.2 + Math.sin(a) * rad,
      ];
    },
    0.45
  );
  const bd = birds(g, 4, 4, 6);
  const funUp = new THREE.Vector3();
  const funRight = new THREE.Vector3();
  const funWorldUp = new THREE.Vector3(0, 1, 0);
  const funMat = new THREE.Matrix4();
  g.userData.tick = (t: number, dt = 0.016) => {
    bmNew.rotation.y = -t * 1.5;
    sweepNew.rotation.y = bmNew.rotation.y;
    const fu = 0.5 + 0.46 * Math.sin(t * 0.14);
    const fp = funicularCurve.getPointAt(fu);
    const ftg = funicularCurve.getTangentAt(fu).normalize();
    funRight.crossVectors(ftg, funWorldUp).normalize();
    funUp.crossVectors(funRight, ftg).normalize();
    funMat.makeBasis(ftg, funUp, funRight);
    funicularCar.quaternion.setFromRotationMatrix(funMat);
    funicularCar.position.set(fp.x + funUp.x * 0.09, fp.y + funUp.y * 0.09, fp.z + funUp.z * 0.09);
    spray(t);
    bd(t);
    roadCars.forEach((c, i) => {
      const dir = i % 2 ? -1 : 1;
      const raw = (((t * 0.028 * dir + i / 3) % 1) + 1) % 1;
      const u = 0.045 + raw * 0.91;
      driveVehicleAlongCurve(c, roadCurve, u, {
        laneOffsetLeft: 0.24,
        deckHeightOffset: 0.006,
        dt,
        curveLength: roadLen,
        duPerSec: 0.028 * 0.91 * dir,
        reverse: dir < 0,
        time: t,
        phase: i * 1.5,
      });
    });
    roadLights.sync();
    surf.forEach((r, i) => {
      const k = (t * 0.22 + i / 3) % 1;
      r.scale.setScalar(1 + k * 0.45);
      r.material.opacity = 0.5 * (1 - k);
    });
    const skAng = t * 0.28;
    const skVx = -Math.sin(skAng) * 0.42;
    const skVz = Math.cos(skAng) * 0.34;
    skiff.position.set(
      beachX + 1.05 + Math.cos(skAng) * 0.42,
      0.13,
      beachZ + 0.85 + Math.sin(skAng) * 0.34
    );
    skiff.rotation.y = Math.atan2(-skVz, skVx);
    skiffWake.tick(t);
  };
  return g;
}

export function bokaap(): THREE.Group {
  return drainSteps(bokaap.steps());
}
bokaap.steps = function* () {
  const g = new THREE.Group();
  const wh = MPlaster('#ded9ce', 0.72);
  const cobble = MWet('#7f756a', 0.86, 0.16, 0.04, 'stone');
  // 8 distinct screen-calibrated Cape Malay jewel tones (1 per attached house!)
  const pal = [
    '#cf4f68',
    '#c7922e',
    '#2b8c94',
    '#3863a8',
    '#6f9946',
    '#785296',
    '#c97454',
    '#b56275',
  ];
  const roofs = ['#3d434c', '#7a4534', '#4d5b54', '#5c493e'];
  yield;
  rock(g, 2.6, 3.9, 3.6, 0, -6.4, '#637544', '#988c66', 0.11);

  const benchT: InstanceTransform[] = [];
  const houseRows = new THREE.Group();
  // The 24 houses have three standard heights and one unique gable. Reuse
  // the assembled parts until the final row merge copies their attributes.
  const houses = new Map<
    number,
    { group: THREE.Group; wall: THREE.Material; roof: THREE.Material }
  >();
  const stoepT: InstanceTransform[] = [];
  const corniceT: InstanceTransform[] = [];
  const bokaapArch = new THREE.Group();
  const curbMat = MStone('#8d8374', 0.92);
  const corniceMat = MPlaster('#ddd5c4', 0.8);
  for (let r = 0; r < 4; r++) {
    yield;
    const z = 2.6 - r * 1.55;
    const b0 = 0.3 + r * 0.75;
    add(bokaapArch, CB(10.3, b0, 1.65, 0.04), cobble, 0, b0 / 2, z);
    add(bokaapArch, CB(10.3, 0.12, 0.14, 0.02), curbMat, 0, b0 + 0.04, z + 0.76);
    add(bokaapArch, CB(10.3, 0.04, 0.28, 0.01), cobble, 0, b0 + 0.02, z - 0.85);
    benchT.push({ x: -4.7, y: b0 + 0.1, z: z + 0.55 });
    benchT.push({ x: 4.7, y: b0 + 0.1, z: z + 0.55 });
    for (let j = 0; j < 6; j++) {
      yield;
      const x = -4.1 + j * 1.65;
      const h = 0.95 + ((j * 3 + r * 5) % 3) * 0.24;
      const wall = pal[(j * 5 + r * 3) % 8];
      const roof = roofs[(j + r) % 4];
      const capeDutch = r === 0 && j === 2;
      const template = !capeDutch && houses.get(h);
      if (template) {
        const house = template.group.clone();
        house.position.set(x, b0, z);
        for (const part of house.children) {
          if (!(part instanceof THREE.Mesh)) continue;
          if (part.material === template.wall) part.material = MPlaster(wall, 0.76);
          if (part.material === template.roof)
            part.material = MRoof(roof, 0.82, 0.032, { dirty: true });
        }
        houseRows.add(house);
      } else {
        const group = colonialHouse(houseRows, {
          x,
          y: b0,
          z,
          w: 1.68,
          h,
          d: 1.26,
          wall,
          roof,
          capeDutch,
          thumbnailDetail: true,
        });
        if (!capeDutch)
          houses.set(h, {
            group,
            wall: MPlaster(wall, 0.76),
            roof: MRoof(roof, 0.82, 0.032, { dirty: true }),
          });
      }
      stoepT.push({ x, y: b0 + 0.05, z: z + 0.86 });
      corniceT.push({ x, y: b0 + h + 0.04, z: z + 0.66 });
    }
    if (r === 0) {
      addStreetLampSet(g, [
        { x: -5.0, y: b0, z: z + 0.86, kind: 'victorian', scale: 0.95, color: '#ffd280' },
        { x: -1.65, y: b0, z: z + 0.86, kind: 'victorian', scale: 0.95, color: '#ffd280' },
        { x: 1.65, y: b0, z: z + 0.86, kind: 'victorian', scale: 0.95, color: '#ffd280' },
        { x: 5.0, y: b0, z: z + 0.86, kind: 'victorian', scale: 0.95, color: '#ffd280' },
      ]);
    } else if (r === 1) {
      addStreetLampSet(g, [
        { x: -3.3, y: b0, z: z + 0.86, kind: 'victorian', scale: 0.88, color: '#ffc970' },
        { x: 0.0, y: b0, z: z + 0.86, kind: 'victorian', scale: 0.88, color: '#ffc970' },
        { x: 3.3, y: b0, z: z + 0.86, kind: 'victorian', scale: 0.88, color: '#ffc970' },
      ]);
    }
  }
  yield;
  mergeDescendantMeshesByMaterial(houseRows);
  g.add(houseRows);
  yield;
  instancedMeshes(g, CB(1.68, 0.06, 0.34, 0.02), curbMat, stoepT);
  instancedMeshes(g, CB(1.68, 0.09, 0.14, 0.02), corniceMat, corniceT);
  instancedMeshes(g, CB(0.4, 0.07, 0.16, 0.02), MWood('#6a4a32', 0.86), benchT);

  yield;
  // Lane life (#10): stoep silhouettes, washing lines in side courtyards, wheelie bins.
  person(g, -2.55, 0.38, 3.44, 0.9, 0.6);
  person(g, 1.4, 1.15, 1.81, 0.86, 2.5);
  washingLine(g, -5.45, 0.0, 2.6, 0.36, Math.PI / 2);
  washingLine(g, 5.45, 0.0, 1.05, 0.34, Math.PI / 2);
  bin(g, -3.9, 0.38, 3.44, 0.24);
  bin(g, 3.9, 1.15, 1.81, 0.24);

  yield;
  // Authentic flat-parapet Auwal Mosque (NO dome!) + arched green doors + 3-tier sage/white square minaret
  const sage = MPlaster('#6f8572', 0.78);
  const darkGreen = MWood('#24523a', 0.75);
  const brass = M('#c7a048', 0.3, 0.85);
  add(bokaapArch, CB(1.5, 1.38, 1.48, 0.04), wh, 5.9, 0.99, -1.2);
  add(bokaapArch, CB(1.58, 0.12, 1.56, 0.02), sage, 5.9, 1.72, -1.2);
  add(bokaapArch, CB(0.56, 0.2, 0.12, 0.02), sage, 5.9, 1.84, -0.46);
  // Two arched dark-green prayer hall doors on front face
  for (const dx of [-0.28, 0.28]) {
    add(bokaapArch, CB(0.24, 0.68, 0.06, 0.02), darkGreen, 5.9 + dx, 0.68, -0.45);
  }
  yield;
  addStreetLampSet(g, [
    { x: 5.35, y: 0.3, z: -0.34, kind: 'lantern', scale: 0.92, color: '#ffe094' },
    { x: 6.45, y: 0.3, z: -0.34, kind: 'lantern', scale: 0.92, color: '#ffe094' },
  ]);
  // Slender 3-tier square minaret with sage cornice gallery + octagonal cupola + brass spire
  add(bokaapArch, CB(0.32, 1.6, 0.32, 0.02), wh, 6.65, 1.1, -2.05);
  add(bokaapArch, CB(0.42, 0.08, 0.42, 0.02), sage, 6.65, 1.92, -2.05);
  add(bokaapArch, CB(0.26, 0.65, 0.26, 0.02), wh, 6.65, 2.28, -2.05);
  add(bokaapArch, C(0.14, 0.16, 0.28, 8), wh, 6.65, 2.74, -2.05);
  add(
    bokaapArch,
    new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    sage,
    6.65,
    2.88,
    -2.05
  );
  add(bokaapArch, C(0.012, 0.018, 0.22, 6), brass, 6.65, 3.08, -2.05);
  yield;
  g.add(yield* mergeByMaterialSteps(bokaapArch));

  yield;
  for (let i = 0; i < 5; i++) tree(g, -4 + i * 2, 4.1, 0.8, 1);
  g.userData.tick = birds(g, 6, 3, 6);
  return g;
};

export function soccer(): THREE.Group {
  const g = new THREE.Group();
  const gl = G('#ffb35a', 1.45);
  // 512x256 staggered GFRC fibreC earth-tone mosaic panels (ash, bone, sand, ochre, terracotta, umber)
  const mosaic = document.createElement('canvas');
  mosaic.width = 512;
  mosaic.height = 256;
  const mx = mosaic.getContext('2d')!;
  mx.fillStyle = '#2d2e30';
  mx.fillRect(0, 0, 512, 256);
  const cols = 32;
  const rows = 16;
  const cw = 512 / cols;
  const ch = 256 / rows;
  const tiles = ['#d8b282', '#cb7b42', '#b24c32', '#e29a50', '#87583a', '#4c3f3a'];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const tx = col * cw + (row % 2 ? cw / 2 : 0);
      mx.fillStyle = tiles[Math.floor(R(row * 31 + col * 7 + 5) * tiles.length)];
      mx.fillRect(tx + 1, row * ch + 1, cw - 2, ch - 2);
    }
  }
  const mosaicTex = prepareCanvasTexture(new THREE.CanvasTexture(mosaic));
  mosaicTex.wrapS = THREE.RepeatWrapping;
  mosaicTex.wrapT = THREE.RepeatWrapping;
  mosaicTex.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.MeshStandardMaterial({
    map: mosaicTex,
    roughness: 0.54,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });

  // 10 distinct calabash shell segments separated by true recessed dark-glass vertical expansion slits!
  const gourd: [number, number][] = [
    [3.2, 0],
    [3.9, 0.5],
    [4.55, 1.2],
    [4.7, 1.8],
    [4.2, 2.5],
    [3.55, 3.0],
    [3.5, 3.3],
    [4.05, 3.75],
    [4.2, 3.9],
  ];
  const pts: THREE.Vector2[] = gourd.map(([rr, yy]) => new THREE.Vector2(rr, yy));
  for (let i = gourd.length - 1; i >= 1; i--) {
    pts.push(new THREE.Vector2(gourd[i][0] - 0.36, gourd[i][1]));
  }
  const petalSpan = (Math.PI * 2) / 10;
  const gapSpan = 0.045;
  const petalGeo = new THREE.LatheGeometry(pts, 12, gapSpan * 0.5, petalSpan - gapSpan);
  const slotMat = MGlass('#182028', 0.85, 0.08);
  const slotGeo = new THREE.LatheGeometry(pts, 4, -gapSpan * 0.55, gapSpan * 1.1);
  const petalT: InstanceTransform[] = Array.from({ length: 10 }, (_, i) => ({
    x: 0,
    y: 0,
    z: 0,
    ry: i * petalSpan,
  }));
  instancedMeshes(g, petalGeo, pm, petalT);
  instancedMeshes(g, slotGeo, slotMat, petalT);

  // Steel spine fins along the 10 African city alignment slits + inner PTFE roof canopy
  const ribT: InstanceTransform[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    ribT.push({ x: 4.55 * Math.cos(a), y: 1.85, z: 4.55 * Math.sin(a), ry: -a });
  }
  instancedMeshes(g, CB(0.08, 3.1, 0.14, 0.02), gl, ribT);

  // Inner cantilevered translucent sand-toned PTFE membrane canopy & compression ring (lifts in Cutaway Peek)
  const canopyGroup = new THREE.Group();
  canopyGroup.userData.explodePart = { dy: 1.85 };
  add(
    canopyGroup,
    new THREE.LatheGeometry([new THREE.Vector2(2.65, 3.45), new THREE.Vector2(4.02, 3.82)], 64),
    MT('#cfc1a4', 0.72, 0.55, 0.05, true)
  );
  add(canopyGroup, new THREE.TorusGeometry(4.15, 0.06, 8, 96).rotateX(Math.PI / 2), gl, 0, 3.9, 0);
  g.add(canopyGroup);
  // Steep tiered inner bowl ring visible when the cantilevered roof lifts in Inspect mode
  add(
    g,
    new THREE.CylinderGeometry(3.82, 3.45, 2.3, 64, 1, true),
    MStone('#3a332d', 0.88),
    0,
    1.62,
    0
  );
  add(g, new THREE.CircleGeometry(3.48, 64).rotateX(-Math.PI / 2), M('#3b8646', 0.95), 0, 0.48, 0);
  add(g, B(11, 0.2, 11), MWet('#7f6043', 0.85, 0.16, 0.04, 'stone'), 0, 0.1, 0);
  [
    [4.6, 1.2],
    [4.2, 2.5],
  ].forEach(([R0, y]) =>
    add(g, new THREE.TorusGeometry(R0, 0.06, 8, 112).rotateX(Math.PI / 2), gl, 0, y, 0)
  );

  // Recessed "fire under the pot" warm amber calabash ember collar + courtyard podium ramps
  const fire = G('#be8655', 1.05);
  add(
    g,
    new THREE.TorusGeometry(4.78, 0.07, 8, 96).rotateX(Math.PI / 2),
    G('#ff8a36', 0.9),
    0,
    0.25,
    0
  );
  const rampMat = MStone('#8e7052', 0.88);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const ramp = add(
      g,
      CB(0.75, 0.14, 1.1, 0.02),
      rampMat,
      4.9 * Math.cos(a),
      0.24,
      4.9 * Math.sin(a)
    );
    ramp.rotation.y = -a + Math.PI / 2;
  }
  add(g, new THREE.TorusGeometry(5.05, 0.045, 8, 128).rotateX(Math.PI / 2), fire, 0, 0.23, 0);
  const lampT: InstanceTransform[] = [];
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * 6.2832;
    lampT.push({ x: 5.05 * Math.cos(a), y: 0.27, z: 5.05 * Math.sin(a) });
  }
  instancedMeshes(g, new THREE.SphereGeometry(0.09, 8, 6), fire, lampT);
  const soccerLamps: StreetLampSpec[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    soccerLamps.push({
      x: 4.74 * Math.cos(a),
      y: 0.2,
      z: 4.74 * Math.sin(a),
      kind: 'uplight',
      scale: 1.05,
      color: '#ffaa55',
      coneHeight: 2.1,
      coneRadius: 0.72,
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    soccerLamps.push({
      x: 5.55 * Math.cos(a),
      y: 0.2,
      z: 5.55 * Math.sin(a),
      kind: 'flood',
      ry: -a + Math.PI,
      scale: 0.95,
      color: '#ffd999',
      poolRadius: 1.45,
    });
  }
  addStreetLampSet(g, soccerLamps);
  for (let i = 0; i < 8; i++) {
    const a = i * 0.785 + 0.3;
    tree(g, 6.9 * Math.cos(a), 6.9 * Math.sin(a), 0.9, 2);
  }
  const fw = drift(g, 60, '#ffd27a', 0.1, (i, t) => {
    const u = (t * 0.35 + (i % 4) * 0.25) % 1;
    const a = R(i) * 6.28;
    const e = R(i + 7) * 3.14 - 1.57;
    const d = u * 2.6;
    return [
      Math.cos(a) * Math.cos(e) * d,
      5.4 + Math.sin(e) * d - u * u * 1.2,
      Math.sin(a) * Math.cos(e) * d,
    ];
  });
  g.userData.tick = (t: number) => {
    gl.color.setHSL(0.07 + 0.03 * Math.sin(t), 0.9, 0.55);
    gl.emissive.copy(gl.color);
    fire.color.setHSL(0.065 + 0.01 * Math.sin(t * 2.1), 0.92, 0.56 + 0.05 * Math.sin(t * 3.1));
    fire.emissive.copy(fire.color);
    fw(t);
  };
  return g;
}

export function rondavels(): THREE.Group {
  const g = new THREE.Group();

  // The estate terrain sheet matches every other landmark, so the canyon lands
  // on the stand's top plate instead of floating over it.
  const TERRAIN_HALF = 8.1;
  // The canyon bed rests just above the stand plate; everything above it is
  // escarpment.
  const FLOOR = 0.12;
  // Where the outer band settles onto the stand's lip.
  const EDGE_Y = 0.03;

  // Continuous displaced Blyde Canyon escarpment terrain sloping down into the jade Blyde Dam
  const terrain = new THREE.PlaneGeometry(TERRAIN_HALF * 2, TERRAIN_HALF * 2, 56, 56).rotateX(
    -Math.PI / 2
  );

  // River centreline, sampled once so the terrain can cut its channel. It runs
  // the length of the canyon and stops on the terrain edge, so the water never
  // reaches past the stand.
  const riverPts: Array<[number, number]> = [
    [-4.65, -7.1],
    [-4.25, -6.1],
    [-3.15, -3.0],
    [-3.85, 0.6],
    [-2.85, 4.1],
    [-3.55, 6.2],
    [-4.05, 7.1],
  ];
  const river = new THREE.CatmullRomCurve3(riverPts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const riverPath = river.getPoints(110);
  const channelDist = (x: number, z: number): number => {
    let best = Infinity;
    for (const p of riverPath) {
      const dx = x - p.x;
      const dz = z - p.z;
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };

  const hAt = (x: number, z: number) => {
    // The eastern plateau climbs out of the gorge in a series of shoulders.
    const ridge = Math.max(0, Math.min(1, (x + 2.4) / 5.6));
    const shelf = Math.pow(ridge, 1.4) * 3.15;
    // The gorge: a wide cleft around x ≈ -3.6 that holds the river.
    const gorge = Math.exp(-Math.pow((x + 3.6) / 2.5, 2));
    const und = 0.22 * Math.sin(x * 0.7 + z * 0.5) + 0.14 * Math.cos(x * 1.3 - z * 0.9);
    // The land rises from the bed; inside the gorge it stays down at the floor.
    let y = FLOOR + (shelf + und * 0.62) * (1 - gorge * 0.85);
    // Cut the river bed: flat along the centreline, easing up into the banks, so
    // the water sits in a gully rather than floating on a shelf.
    const d = channelDist(x, z);
    if (d < 3.3) y = FLOOR + (y - FLOOR) * THREE.MathUtils.smoothstep(d, 1.05, 3.3);
    // Settle the outer band onto the plinth plate. Without this the displaced
    // sheet ends in mid-air, a paper edge floating over the stand.
    const rim = THREE.MathUtils.smoothstep(
      Math.max(Math.abs(x), Math.abs(z)),
      6.5,
      TERRAIN_HALF - 0.06
    );
    // The terrain may never dip below the stand's top plate, or the sheet
    // would sink into the block it is supposed to sit on.
    return Math.max(EDGE_Y, EDGE_Y + (y - EDGE_Y) * (1 - rim));
  };
  const tp = terrain.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    tp.setY(i, hAt(tp.getX(i), tp.getZ(i)));
  }
  tp.needsUpdate = true;
  terrain.computeVertexNormals();
  terrain.computeBoundingBox();
  terrain.computeBoundingSphere();
  const cFloor = new THREE.Color('#4e5b3a');
  const cMid = new THREE.Color('#77774c');
  const cCliff = new THREE.Color('#a16f52');
  const cWet = new THREE.Color('#4a6255');
  tint(terrain, (k, x, y, z) => {
    const steep = Math.abs(hAt(x + 0.25, z) - hAt(x - 0.25, z));
    const elevation = THREE.MathUtils.clamp((y - FLOOR) / 2.6, 0, 1);
    const bedding = Math.pow(
      Math.max(0, Math.sin(y * 7.5 + Math.sin(z * 0.52 + x * 0.18) * 0.6)),
      10
    );
    k.copy(cFloor).lerp(cMid, elevation);
    if (steep > 0.16) k.lerp(cCliff, THREE.MathUtils.clamp((steep - 0.16) * 2.4, 0, 0.7));
    k.lerp(cCliff, bedding * THREE.MathUtils.smoothstep(steep, 0.08, 0.5) * 0.22);
    // Damp margin along the channel, so the water sits in wet ground instead of
    // being cut out of dry lawn.
    const dch = channelDist(x, z);
    if (dch < 2.2) k.lerp(cWet, (1 - dch / 2.2) * 0.55);
  });
  weatherVertexColors(terrain, { ao: 0.28, exposure: 0.12, grain: 0.06 });
  const terrMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    ...surfaceDetail('stone', 0.028),
  });
  terrMat.userData.naturalSurface = true;
  add(g, terrain, terrMat);

  // Winding jade Blyde Dam water plane lying in the carved bed. Squashing the
  // tube's Y also flattens any curve height, so the curve stays at y=0 and the
  // mesh is lifted to the bed instead.
  const rGeo = new THREE.TubeGeometry(river, 72, 1.05, 12, false);
  rGeo.scale(1, 0.09, 1);
  // Ease the surface down onto the stand's lip over the last stretch, so the
  // riverbed meets the cut edge of the diorama instead of ending in mid-air.
  const rp = rGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const t = THREE.MathUtils.smoothstep(Math.abs(rp.getZ(i)), 5.0, 7.1);
    const y = rp.getY(i);
    rp.setY(i, y * (1 - 0.35 * t) + (EDGE_Y - 0.03 - FLOOR) * t);
  }
  add(g, rGeo, MWater('#3f7d74', 0.09, 0.25), 0, FLOOR, 0);

  // Three asymmetric horizontally-banded quartzite Rondavel drum peaks + flat-topped Mapjaneng
  const crest = new THREE.Group();
  g.add(crest);
  const capGeo = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const helmetMat = MStone('#a99a78', 0.94, 0.025);
  const capRimMat = MStone('#c4b18d', 0.92, 0.022);
  [
    [1.9, -2.25, 3.05, 0.96],
    [3.05, 0.05, 3.45, 1.08],
    [2.05, 2.2, 2.85, 0.92],
  ].forEach(([x, z, h, r], idx) => {
    const baseY = hAt(x, z) - 0.18;
    rock(g, r * 0.78, r * 1.18, h, x, z, '#96805f', '#cbbb95', 0.11, baseY);
    // Pale, weathered caprock and a thin overhanging bedding lip give each
    // peak the distinctive table-top silhouette at thumbnail scale.
    add(crest, C(r * 1.12, r * 1.08, 0.12, 18), capRimMat, x, baseY + h + 0.01, z);
    const dome = add(crest, capGeo, helmetMat, x, baseY + h - 0.06, z);
    dome.scale.set(r * 0.96, r * (0.44 + idx * 0.04), r * 0.96);
    const hutTip = add(
      crest,
      new THREE.ConeGeometry(r * 0.18, 0.56, 10),
      helmetMat,
      x,
      baseY + h + 0.18,
      z
    );
    hutTip.rotation.z = (idx - 1) * 0.06;
  });
  // Mapjaneng, the broad flat-topped chief peak
  const mapBase = hAt(-0.15, 0.15) - 0.18;
  rock(g, 1.18, 1.56, 2.75, -0.15, 0.15, '#96805f', '#cbbb95', 0.09, mapBase);
  add(crest, C(1.26, 1.22, 0.14, 24), capRimMat, -0.15, mapBase + 2.8, 0.15);
  add(crest, C(1.14, 1.16, 0.12, 32), helmetMat, -0.15, mapBase + 2.74, 0.15);
  mergeByMaterial(crest);

  // Visible chacma baboon troop on a middle-peak ledge (#15b): four merged,
  // high-contrast silhouettes against the ochre rock — no glow, no marker.
  const troop = new THREE.Group();
  const baboonMat = MStone('#3a322c', 0.95, 0.02);
  const ledgeY = hAt(3.05, 0.05) - 0.18 + 3.45 * 0.72;
  (
    [
      [2.8, 1, 0],
      [3.0, 1.1, 0.5],
      [3.2, 0.9, -0.2],
      [3.4, 1.05, 0.25],
    ] as const
  ).forEach(([x, sc, ry], i) => {
    const z = -0.12 + i * 0.16;
    add(troop, new THREE.IcosahedronGeometry(0.13 * sc, 0), baboonMat, x, ledgeY + 0.14 * sc, z);
    add(
      troop,
      new THREE.IcosahedronGeometry(0.07 * sc, 0),
      baboonMat,
      x + 0.1 * sc,
      ledgeY + 0.27 * sc,
      z
    );
    add(
      troop,
      B(0.02, 0.02, 0.2 * sc),
      baboonMat,
      x - 0.12 * sc,
      ledgeY + 0.12 * sc,
      z
    ).rotation.y = ry;
  });
  g.add(mergeByMaterial(troop));

  // Canyon floor haze & soaring eagles. Soft billboards read as valley air;
  // solid puffs would read as white pills floating on the river.
  const hazeMat = new THREE.SpriteMaterial({
    map: getSoftTexture(),
    color: '#cbd9e4',
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    fog: true,
  });
  const ms: THREE.Sprite[] = [];
  for (let i = 0; i < 6; i++) {
    const mz = -4.4 + R(i + 9) * 8.8;
    const mx = -4.2 + R(i) * 1.8;
    const s = new THREE.Sprite(hazeMat);
    s.position.set(mx, FLOOR + 0.22 + R(i + 4) * 0.26, mz);
    s.scale.set(3.6, 1.0, 1);
    s.userData.x = s.position.x;
    s.userData.phase = R(i + 21) * 6.2832;
    s.userData.noShadow = true;
    g.add(s);
    ms.push(s);
  }
  // Canyon quartzite scree apron flanking riverbed banks
  const gorgeScree: InstanceTransform[] = [];
  for (let i = 0; i < 18; i++) {
    const gz = -5.2 + (i / 17) * 10.4;
    const gx = (i % 2 === 0 ? -1.4 : -2.65) + (R(i * 11) - 0.5) * 0.6;
    gorgeScree.push({
      x: gx,
      y: Math.max(FLOOR + 0.06, hAt(gx, gz)),
      z: gz,
      ry: R(i * 7) * 6.28,
      sx: 0.34 + R(i * 3) * 0.28,
      sy: 0.18 + R(i * 5) * 0.16,
      sz: 0.3 + R(i * 9) * 0.24,
    });
  }
  scatterRocks(g, gorgeScree, '#7a5840', '#a9855e');

  for (let i = 0; i < 12; i++) {
    const tx = -2.2 + R(i) * 3.2;
    const tz = -5.4 + R(i + 30) * 10.8;
    // Keep the gorge bed clear so the river is not hidden by trunks.
    if (channelDist(tx, tz) < 2.3) continue;
    tree(g, tx, tz, 0.68 + R(i + 5) * 0.28, i % 4 ? 1 : 2, hAt(tx, tz));
  }
  const bd = birds(g, 3, 4.4, 6.2);
  g.userData.tick = (t: number) => {
    ms.forEach((o, i) => {
      const phase = (o.userData.phase as number) ?? i;
      o.position.x = (o.userData.x as number) + Math.sin(t * 0.24 + phase) * 0.45;
      o.scale.set(3.6 + Math.sin(t * 0.31 + phase) * 0.3, 1.0, 1);
    });
    bd(t);
  };
  return g;
}

export function baobab(): THREE.Group {
  const g = new THREE.Group();
  const bk = MBark('#8d8882', 0.94, 0.036);
  const podMat = MBark('#6c563d', 0.92, 0.02);
  add(g, B(15.2, 0.2, 15.2), MStone('#9e6847', 0.96), 0, 0.1, 0);

  // Monumental bottle trunk with deep fluted ribs & weathered ash-grey sheen
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const y = (i * 3.1) / 24;
    pts.push(
      new THREE.Vector2(
        1.42 *
          (1 +
            0.52 * Math.sin(Math.PI * Math.min(1, y / 2.25)) +
            0.84 * Math.exp(-y * 3.4) -
            (0.18 * y) / 3.1),
        y
      )
    );
  }
  const tg = new THREE.LatheGeometry(pts, 64);
  const p = tg.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i);
    const Y = p.getY(i);
    const Z = p.getZ(i);
    const a = Math.atan2(Z, X);
    const f = 1 + 0.11 * Math.sin(a * 10 + Y * 2.6) + 0.06 * Math.sin(a * 18 - Y * 4.5);
    p.setXYZ(i, X * f, Y, Z * f);
  }
  tg.computeVertexNormals();
  add(g, tg, bk, 0, 0.2, 0);

  // Massive spreading buttress roots + vertical flutes merged to 1 draw each
  const roots = new THREE.Group();
  g.add(roots);
  for (let i = 0; i < 7; i++) {
    const a = (i * Math.PI * 2) / 7 + 0.25;
    const root = add(
      roots,
      new THREE.SphereGeometry(0.64, 14, 10),
      bk,
      1.78 * Math.cos(a),
      0.38,
      1.78 * Math.sin(a)
    );
    root.scale.set(1.95, 0.56, 0.95);
    root.rotation.y = -a;
  }
  mergeByMaterial(roots);

  const flutes = new THREE.Group();
  g.add(flutes);
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI * 2) / 10;
    const rib = add(
      flutes,
      C(0.055, 0.13, 2.25, 8),
      bk,
      2.02 * Math.cos(a),
      1.38,
      2.02 * Math.sin(a)
    );
    rib.rotation.z = -0.07 * Math.cos(a);
    rib.rotation.x = 0.07 * Math.sin(a);
  }
  mergeByMaterial(flutes);

  // Recursive 2-3 tier upside-down-root branching canopy with palmate clusters & hanging velvet pods
  const twigs = new THREE.Group();
  g.add(twigs);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + R(i) * 0.28;
    const L = 1.65 + R(i + 2) * 0.55;
    const mid = V(Math.cos(a) * 0.85, 3.52 + R(i + 4) * 0.16, Math.sin(a) * 0.85);
    const tip = V(Math.cos(a) * L, 4.02 + R(i + 8) * 0.35, Math.sin(a) * L);
    const cv = new THREE.CatmullRomCurve3([V(0, 2.98, 0), mid, tip]);
    add(twigs, new THREE.TubeGeometry(cv, 10, 0.135, 7), bk);

    // Secondary & tertiary gnarled crooked root-like forks
    for (const s of [-1, 1]) {
      const a2 = a + s * (0.42 + R(i * 3 + s) * 0.24);
      const subTip = V(
        mid.x + Math.cos(a2) * 1.1,
        mid.y + 0.65 + R(i * 5 + s) * 0.25,
        mid.z + Math.sin(a2) * 1.1
      );
      const cv2 = new THREE.CatmullRomCurve3([mid, subTip]);
      add(twigs, new THREE.TubeGeometry(cv2, 6, 0.068, 6), bk);

      // Upright gnarled terminal twiglets
      const twigTip = V(
        subTip.x + Math.cos(a2 + s * 0.35) * 0.45,
        subTip.y + 0.42,
        subTip.z + Math.sin(a2 + s * 0.35) * 0.45
      );
      add(
        twigs,
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([subTip, twigTip]), 4, 0.032, 5),
        bk
      );

      // Palmate leaf tuft + hanging oval velvet baobab seed pod
      const f = new THREE.Group();
      f.position.copy(twigTip);
      g.add(f);
      add(
        f,
        new THREE.IcosahedronGeometry(0.18, 1),
        Mc(i % 2 ? '#61823e' : '#73914b'),
        0,
        0.04,
        0
      ).scale.set(1.15, 0.72, 1.15);
      if (i % 2 === 0 || s > 0) {
        add(f, C(0.005, 0.005, 0.18, 4), bk, 0.04, -0.1, 0);
        add(f, new THREE.SphereGeometry(0.052, 8, 6), podMat, 0.04, -0.22, 0).scale.set(
          0.85,
          1.65,
          0.85
        );
      }
      swayItems.push({ o: f, ph: i * 1.4 + s, a: 0.045, sp: 1.25 });
    }
  }
  mergeByMaterial(twigs);

  // Red Lowveld boulders & dry golden grass tufts
  scatterRocks(
    g,
    [
      { x: 3.1, y: 0.24, z: 2.1, sx: 0.55, sy: 0.32, sz: 0.48 },
      { x: -3.4, y: 0.24, z: 1.8, sx: 0.46, sy: 0.28, sz: 0.44 },
      { x: 2.5, y: 0.24, z: -3.1, sx: 0.62, sy: 0.36, sz: 0.52 },
    ],
    '#7d543c',
    '#9e6847'
  );
  const grassT: InstanceTransform[] = [];
  for (let i = 0; i < 80; i++) {
    const a = R(i) * 6.28;
    const r = 2.9 + R(i + 9) * 4.3;
    grassT.push({
      x: r * Math.cos(a),
      y: 0.2,
      z: r * Math.sin(a),
      ry: R(i * 3) * 6.28,
      sy: 1.15 + R(i + 2) * 0.55,
    });
  }
  grassTufts(g, grassT, ['#b39452', '#9d8348', '#867844']);
  g.userData.tick = drift(g, 50, '#ffe38a', 0.08, (i, t) => [
    Math.cos(i * 2.4 + t * 0.2) * (1.5 + R(i) * 5),
    0.5 + R(i + 2) * 3 + Math.sin(t + i) * 0.2,
    Math.sin(i * 2.4 + t * 0.2) * (1.5 + R(i) * 5),
  ]);
  return g;
}

export function holewall(): THREE.Group {
  const g = new THREE.Group();
  sea(g, '#2e6371', '#5a8f90');

  // Sculpted tilted dark Ecca shale & ochre-sandstone sea-stack wall with asymmetrical wave tunnel
  const s = new THREE.Shape();
  s.moveTo(-2.55, -0.5);
  s.lineTo(-2.35, 2.25);
  s.quadraticCurveTo(-2.1, 3.35, -0.95, 3.3);
  s.lineTo(1.15, 3.48);
  s.quadraticCurveTo(2.25, 3.35, 2.45, 2.05);
  s.lineTo(2.55, -0.5);
  s.closePath();
  const h = new THREE.Path();
  h.moveTo(-0.98, -0.15);
  h.lineTo(-0.95, 0.92);
  h.absarc(0.05, 0.92, 1.0, Math.PI, 0, true);
  h.lineTo(1.05, -0.15);
  h.closePath();
  s.holes.push(h);
  const ge = new THREE.ExtrudeGeometry(s, {
    depth: 1.75,
    bevelEnabled: true,
    bevelSize: 0.12,
    bevelThickness: 0.12,
    bevelSegments: 2,
    curveSegments: 28,
  }).translate(0, 0, -0.875);
  const pos = ge.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const X = pos.getX(i);
    const Y = pos.getY(i);
    const Z = pos.getZ(i);
    const strata = 0.045 * Math.sin(Y * 11 + X * 0.6);
    pos.setXYZ(i, X + strata, Y, Z + 0.08 * Math.sin(X * 2.1 + Y * 1.4));
  }
  const a = new THREE.Color('#54565a');
  const b = new THREE.Color('#7d6a54');
  const c = new THREE.Color('#536d3f');
  const archGeo = tint(ge, (k, x, y) =>
    y > 3.16
      ? k.copy(c)
      : k.copy(a).lerp(b, Math.min(1, Math.max(0, y / 3.15 + 0.14 * Math.sin(y * 16 + x * 0.7))))
  );
  weatherVertexColors(archGeo, { ao: 0.3, exposure: 0.12, grain: 0.06 });
  const stackMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    ...surfaceDetail('stone', 0.034),
  });
  stackMat.userData.naturalSurface = true;
  const stack = add(g, archGeo, stackMat);
  stack.scale.set(1.88, 1.12, 1.28);
  stack.rotation.z = -0.025;

  // Emerald Wild Coast headland with white & pale-blue Xhosa rondavels
  rock(g, 2.7, 4.1, 3.65, 0, -5.2, '#54565a', '#7d6a54', 0.1);
  add(g, C(2.68, 2.74, 0.12, 48), MStone('#536d3f', 0.94), 0, 3.7, -5.2);
  (
    [
      [-0.95, -5.05, '#e6dfd0'],
      [0.05, -4.85, '#c4d8e2'],
      [1.0, -5.0, '#e6dfd0'],
    ] as const
  ).forEach(([x, z, wall]) => {
    rondavel(g, x, z, 3.74, 0.56, wall, '#9e7a3b');
  });
  [
    [-1.45, -4.35],
    [1.55, -4.55],
    [-0.2, -5.9],
  ].forEach(([x, z]) => tree(g, x, z, 0.72, 2, 3.68));
  rock(g, 0.42, 0.72, 1.15, 3.55, 1.45, '#54565a', '#7d6a54', 0.12);
  rock(g, 0.36, 0.62, 0.95, -3.3, 2.55, '#54565a', '#7d6a54', 0.12);

  // Translucent surging wave roller crashing through the arch opening
  const roller = add(
    g,
    C(0.72, 0.92, 2.6, 16, 1, false, 0, Math.PI),
    MT('#d8eef5', 0.55, 0.25, 0.05, true),
    0.05,
    0.16,
    0.4
  );
  roller.rotation.z = Math.PI / 2;

  const spray = drift(
    g,
    65,
    '#e4f2f8',
    0.11,
    (i, t) => {
      const k = (t * 0.55 + R(i * 4)) % 1;
      return [(R(i * 2) - 0.5) * 1.8, 0.16 + Math.sin(k * Math.PI) * 0.88, -0.75 + k * 2.9];
    },
    0.55
  );
  const bd = birds(g, 3, 3.2, 5);
  g.userData.tick = (t: number) => {
    roller.position.z = -0.35 + ((t * 0.55) % 1) * 1.9;
    roller.material.opacity = 0.2 + 0.4 * Math.sin(((t * 0.55) % 1) * Math.PI);
    spray(t);
    bd(t);
  };
  return g;
}

export function castle(): THREE.Group {
  const g = new THREE.Group();
  const wl = MPlaster('#887c69', 0.84); // weathered rubble-stone outer curtains (research §3.13)
  const och = MPlaster('#bd9648', 0.78); // warm yellow-ochre De Kat plaster, ≤0.75 sRGB
  const deKatWhite = MPlaster('#dcd4c4', 0.74);
  const rf = MPlaster('#8a4932', 0.78);
  const st = MStone('#9a8f77', 0.9);
  const castleArch = new THREE.Group();
  add(castleArch, B(15.2, 0.2, 15.2), MWet('#aca380', 0.86, 0.18, 0.04, 'stone'), 0, 0.1, 0);

  const pent = (r: number) =>
    Array.from(
      { length: 5 },
      (_, i) =>
        new THREE.Vector2(r * Math.cos(-1.5708 + i * 1.2566), r * Math.sin(-1.5708 + i * 1.2566))
    );
  const ring = (ro: number, ri: number, d: number) => {
    const s = new THREE.Shape(pent(ro));
    s.holes.push(new THREE.Path(pent(ri)));
    return new THREE.ExtrudeGeometry(s, {
      depth: d,
      bevelEnabled: true,
      bevelSize: 0.025,
      bevelThickness: 0.025,
      bevelSegments: 1,
    }).rotateX(-Math.PI / 2);
  };
  // Outer wet moat & star glacis embankment
  add(castleArch, ring(6.1, 4.9, 0.06), MWater('#486266', 0.1, 0.22), 0, 0.2, 0);
  add(castleArch, ring(4.55, 3.74, 0.98), wl, 0, 0.2, 0);
  add(castleArch, ring(4.6, 3.68, 0.09), st, 0, 1.18, 0);

  // Five triangular bastions with stone coping & bartizan corner sentry turrets
  const bs = new THREE.Shape();
  bs.moveTo(0, -1.18);
  bs.lineTo(0.76, 0.34);
  bs.lineTo(-0.76, 0.34);
  bs.closePath();
  const bastionGeo = new THREE.ExtrudeGeometry(bs, {
    depth: 0.94,
    bevelEnabled: true,
    bevelSize: 0.06,
    bevelThickness: 0.05,
    bevelSegments: 1,
  }).rotateX(-Math.PI / 2);
  pent(4.36).forEach((v) => {
    const x = v.x;
    const z = -v.y;
    const yaw = Math.atan2(x, z);
    add(castleArch, bastionGeo, wl, x, 0.2, z).rotation.y = yaw;
    const cap = add(castleArch, bastionGeo, st, x, 1.15, z);
    cap.rotation.y = yaw;
    cap.scale.set(0.86, 0.14, 0.86);
    const point = add(castleArch, new THREE.ConeGeometry(0.24, 0.34, 6), rf, x, 1.4, z);
    point.rotation.y = yaw;
  });

  // Kat Cross-Wall bisecting the star courtyard behind De Kat Residence
  add(castleArch, CB(7.1, 0.78, 0.22, 0.03), wl, 0, 0.59, -0.32);
  add(castleArch, CB(7.16, 0.08, 0.28, 0.02), st, 0, 1.0, -0.32);

  // Warm mustard-ochre De Kat Residence anchored against the Kat Cross-Wall
  add(castleArch, CB(2.6, 0.92, 1.45, 0.04), och, 0, 0.66, 0.28);
  add(castleArch, gableRoofGeo(2.6, 1.45, 0.42, 0.1), rf, 0, 1.14, 0.28);
  add(
    g,
    new THREE.PlaneGeometry(2.5, 0.84),
    litWindowMaterial({
      wall: '#bd9648',
      lit: '#ffd58a',
      dark: '#5d4d30',
      cols: 9,
      rows: 3,
      seed: 7,
      chance: 0.48,
      intensity: 0.14,
    }),
    0,
    0.66,
    1.015
  );

  // Ornate 3-arch white plaster De Kat Balcony portico + twin curved baroque stairs & Dolphin Pool
  add(castleArch, CB(0.95, 0.42, 0.34, 0.02), deKatWhite, 0, 0.41, 1.14);
  for (const dx of [-0.36, -0.12, 0.12, 0.36]) {
    add(castleArch, C(0.032, 0.038, 0.46, 8), deKatWhite, dx, 0.82, 1.24);
  }
  add(castleArch, CB(0.96, 0.08, 0.32, 0.02), deKatWhite, 0, 1.04, 1.18);
  add(castleArch, CB(0.45, 0.2, 0.1, 0.02), deKatWhite, 0, 1.16, 1.24);
  for (const s of [-1, 1]) {
    const stair = add(castleArch, CB(0.45, 0.24, 0.2, 0.02), st, s * 0.62, 0.32, 1.16);
    stair.rotation.y = s * 0.28;
  }
  // Octagonal stone Dolphin Pool in front courtyard
  add(castleArch, C(0.42, 0.46, 0.1, 8), st, -1.65, 0.25, 1.75);
  add(castleArch, C(0.35, 0.35, 0.04, 8), MWater('#4d7c7e', 0.08, 0.2), -1.65, 0.29, 1.75);

  const castleFacade = new THREE.Group();
  for (const x of [-0.88, 0.88]) {
    facadeWindow(castleFacade, {
      x,
      y: 0.72,
      z: 1.03,
      width: 0.32,
      height: 0.44,
      depth: 0.09,
      frame: '#dcd4c4',
      glass: '#2b2418',
    });
  }
  doorSurround(castleFacade, {
    x: 0,
    y: 0.68,
    z: 1.04,
    width: 0.62,
    height: 0.84,
    depth: 0.12,
    jamb: '#dcd4c4',
    panel: '#4a3424',
  });
  corniceBand(castleFacade, {
    x: 0,
    y: 1.14,
    z: 1.01,
    width: 2.66,
    depth: 0.16,
    height: 0.1,
    color: '#9a8f77',
  });
  g.add(mergeByMaterial(castleFacade));

  // Pedestrian entrance + Authentic VOC Bell Tower centered directly atop the front Curtain Gateway!
  const gateZ = 3.65;
  add(castleArch, CB(1.32, 0.96, 0.68, 0.03), st, 0, 0.68, gateZ);
  add(castleArch, CB(0.46, 0.62, 0.72, 0.02), MWood('#3b281c', 0.8), 0, 0.51, gateZ);
  add(castleArch, CB(0.84, 0.16, 0.78, 0.02), st, 0, 1.24, gateZ);
  for (const dx of [-0.26, 0.26]) {
    for (const dz of [-0.24, 0.24]) {
      add(castleArch, C(0.035, 0.045, 0.84, 8), deKatWhite, dx, 1.72, gateZ + dz);
    }
  }
  add(castleArch, CB(0.76, 0.09, 0.74, 0.02), st, 0, 2.18, gateZ);
  add(castleArch, new THREE.SphereGeometry(0.1, 12, 8), M('#5a624f', 0.48, 0.6), 0, 1.9, gateZ);
  add(castleArch, new THREE.ConeGeometry(0.56, 0.44, 4), rf, 0, 2.44, gateZ).rotation.y =
    Math.PI / 4;
  g.add(mergeByMaterial(castleArch));

  addStreetLampSet(g, [
    { x: -0.78, y: 0.2, z: 3.92, kind: 'lantern', scale: 0.95, color: '#ffce75' },
    { x: 0.78, y: 0.2, z: 3.92, kind: 'lantern', scale: 0.95, color: '#ffce75' },
    { x: -0.84, y: 0.2, z: 1.48, kind: 'victorian', scale: 0.88, color: '#ffd382' },
    { x: 0.84, y: 0.2, z: 1.48, kind: 'victorian', scale: 0.88, color: '#ffd382' },
    { x: -1.18, y: 0.2, z: 1.88, kind: 'lantern', scale: 0.85, color: '#ffd382' },
    { x: 0, y: 0.2, z: 2.6, kind: 'uplight', scale: 0.9, color: '#ffcb74', coneHeight: 1.35 },
  ]);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.5;
    tree(g, 6.6 * Math.cos(a), 6.6 * Math.sin(a), 0.8, 1);
  }
  g.userData.tick = birds(g, 4, 3.4, 5);
  return g;
}

export function amphi(): THREE.Group {
  const g = new THREE.Group();
  const wm = MCascade('#e6eff4', 0.86);
  const cm = MT('#edf2f6', 0.56, 0.98, 0, false);
  add(g, B(15.2, 0.2, 15.2), MStone('#688a48', 0.95), 0, 0.1, 0);

  // Continuous concave crescent Drakensberg basalt wall with vertical columnar flutes
  // rising above a pale Clarens Sandstone lower bench
  const span = Math.PI * 0.82;
  const wallGeo = new THREE.CylinderGeometry(
    4.45,
    5.25,
    6.1,
    72,
    18,
    false,
    Math.PI - span / 2,
    span
  );
  const wp = wallGeo.attributes.position;
  for (let i = 0; i < wp.count; i++) {
    const X = wp.getX(i);
    const Y = wp.getY(i);
    const Z = wp.getZ(i);
    const ang = Math.atan2(Z, X);
    const flutes = 0.26 * Math.sin(ang * 26) + 0.12 * Math.cos(ang * 43 + Y * 0.6);
    const strata = 0.08 * Math.sin(Y * 6.5);
    const radial = Math.hypot(X, Z);
    if (radial > 0.2) {
      const f = (radial + flutes + strata) / radial;
      wp.setXYZ(i, X * f, Y, Z * f);
    }
  }
  const cLower = new THREE.Color('#a89272'); // Tan Clarens Sandstone lower cliff bench
  const cBasalt = new THREE.Color('#5a625b'); // Grey Drakensberg columnar basalt upper wall
  const cHigh = new THREE.Color('#798178'); // Grey basalt light faces
  const cCrest = new THREE.Color('#688446');
  tint(wallGeo, (k, X, Y, Z) => {
    const h = (Y + 3.05) / 6.1;
    const ang = Math.atan2(Z, X);
    if (h > 0.92) k.copy(cCrest);
    else if (h < 0.24) k.copy(cLower).lerp(cBasalt, Math.max(0, (h - 0.14) / 0.1));
    else k.copy(cBasalt).lerp(cHigh, (h - 0.24) / 0.68 + 0.08 * Math.sin(ang * 26));
  });
  weatherVertexColors(wallGeo, { ao: 0.34, exposure: 0.12, grain: 0.07 });
  const wallMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    ...surfaceDetail('stone', 0.035),
    side: THREE.DoubleSide,
  });
  wallMat.userData.naturalSurface = true;
  add(g, wallGeo, wallMat, 0, 3.25, -0.7);

  // Sentinel Peak (left buttress) and Eastern Buttress (right peak)
  rock(g, 1.35, 2.05, 5.8, -5.2, -1.8, '#5a625b', '#7c8178', 0.15);
  rock(g, 1.3, 2.0, 5.2, 5.25, -2.0, '#5a625b', '#7c8178', 0.15);

  const a = -Math.PI / 2 - 0.18;
  const wx = 4.42 * Math.cos(a);
  const wz = -0.7 + 4.42 * Math.sin(a);
  // 5-step lacy white Tugela Falls leaping from basalt lip into cold slate-green stream
  add(g, CB(0.24, 5.5, 0.09, 0.025), wm, wx, 3.2, wz + 0.12);
  add(g, CB(0.2, 1.5, 0.09, 0.025), wm, wx - 0.1, 5.45, wz + 0.18).rotation.z = 0.1;
  add(g, CB(0.32, 1.9, 0.1, 0.025), wm, wx + 0.14, 3.65, wz + 0.14).rotation.z = -0.09;
  add(g, CB(0.42, 1.6, 0.11, 0.025), wm, wx - 0.04, 1.35, wz + 0.22);
  add(g, CB(2.0, 0.26, 0.9, 0.05), MStone('#565b53', 0.95), wx, 6.22, wz - 0.35);
  const coldStream = MWater('#4f6661', 0.12, 0.2); // Cold slate-green mountain water (NOT neon cyan!)
  const lipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(wx - 0.8, 6.42, wz - 1.1),
    new THREE.Vector3(wx - 0.25, 6.38, wz - 0.55),
    new THREE.Vector3(wx + 0.05, 6.32, wz - 0.12),
  ]);
  add(g, new THREE.TubeGeometry(lipCurve, 24, 0.11, 6), coldStream);
  add(g, C(0.82, 0.92, 0.06, 24), coldStream, wx, 0.23, wz + 0.32);

  addWaterfallPlungeMist(g, {
    x: wx,
    y: 0.24,
    z: wz + 0.35,
    bottomRadius: 0.72,
    topRadius: 1.55,
    height: 2.1,
    opacity: 0.18,
  });
  const amphiTalus: InstanceTransform[] = [];
  for (let i = 0; i < 14; i++) {
    const ang = -Math.PI + 0.35 + (i / 13) * 2.4;
    const rad = 3.6 + (i % 3) * 0.45;
    amphiTalus.push({
      x: rad * Math.cos(ang),
      y: 0.26,
      z: -0.7 + rad * Math.sin(ang),
      ry: R(i * 13) * 6.28,
      sx: 0.42 + R(i + 2) * 0.32,
      sy: 0.22 + R(i + 4) * 0.18,
      sz: 0.36 + R(i + 6) * 0.28,
    });
  }
  scatterRocks(g, amphiTalus, '#5a625b', '#8d8370');
  const ms = Array.from({ length: 10 }, (_, i) => {
    const o = add(
      g,
      new THREE.SphereGeometry(0.55, 12, 10),
      cm,
      wx + (R(i) - 0.5) * 1.4,
      0.5 + R(i + 3) * 0.35,
      wz + 0.3 + (R(i + 5) - 0.5) * 1.3
    );
    o.scale.y = 0.48;
    o.userData.x = o.position.x;
    return o;
  });
  for (let i = 0; i < 16; i++)
    tree(g, -5 + R(i) * 10, -0.2 + R(i + 10) * 5.2, 0.75 + R(i) * 0.35, i % 3 ? 1 : 2, 0.2);

  const tuftT: InstanceTransform[] = [];
  const shrubT: InstanceTransform[] = [];
  for (let i = 0; i < 80; i++) {
    const ang = R(i + 20) * 6.2832;
    const r = 2.5 + R(i + 80) * 3.8;
    tuftT.push({
      x: r * Math.cos(ang),
      y: 0.2,
      z: r * Math.sin(ang),
      ry: R(i * 7) * 6.28,
      sy: 1.1,
    });
    if (i % 3 === 0)
      shrubT.push({
        x: r * Math.cos(ang),
        y: 0.24,
        z: r * Math.sin(ang),
        sx: 0.4 + R(i + 3) * 0.3,
        sy: 0.28 + R(i + 5) * 0.2,
        sz: 0.4 + R(i + 9) * 0.3,
      });
  }
  grassTufts(g, tuftT, ['#4d6e35', '#688240', '#8d8746']);
  instancedMeshes(g, new THREE.IcosahedronGeometry(0.3, 1), Mc('#4d6b3d'), shrubT, [
    '#4d6b3d',
    '#6a8549',
    '#7d8a4a',
  ]);

  const riverCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(wx + 0.1, 0.28, wz + 0.65),
    new THREE.Vector3(-0.9, 0.27, -1.6),
    new THREE.Vector3(0.6, 0.26, -0.4),
    new THREE.Vector3(1.2, 0.25, 1.4),
    new THREE.Vector3(3.0, 0.24, 2.4),
    new THREE.Vector3(4.6, 0.24, 4.0),
  ]);
  add(g, new THREE.TubeGeometry(riverCurve, 80, 0.24, 8), coldStream);
  const foamT: InstanceTransform[] = [];
  for (let i = 1; i < 26; i++) {
    const p = riverCurve.getPointAt(i / 26);
    foamT.push({ x: p.x, y: 0.5, z: p.z, sx: 0.5 + R(i) * 0.4, sz: 0.35 });
  }
  instancedMeshes(
    g,
    new THREE.CircleGeometry(0.14, 12).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#e6eff4',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    }),
    foamT
  );

  const peakMist = Array.from({ length: 8 }, (_, i) => {
    const o = add(
      g,
      new THREE.SphereGeometry(0.7, 12, 10),
      cm,
      -3.4 + R(i) * 6.8,
      6.2 + R(i + 3) * 0.5,
      -4.8 + (R(i + 5) - 0.5) * 1.1
    );
    o.scale.set(1.5, 0.44, 0.9);
    o.userData.x = o.position.x;
    return o;
  });

  const fall = drift(g, 150, '#eef5f8', 0.09, (i, t) => {
    const stage = i % 3;
    const u = (t * 0.85 + R(i)) % 1;
    const top = [6.2, 4.5, 2.5][stage];
    const len = [1.7, 2.1, 2.4][stage];
    const dx = [0.12, -0.06, 0.02][stage];
    return [
      wx + dx + (R(i + 3) - 0.5) * 0.34,
      top - u * len,
      wz + 0.15 + (R(i + 4) - 0.5) * 0.3 + u * 0.12,
    ];
  });
  const riverFoam = drift(
    g,
    60,
    '#eaf2f6',
    0.07,
    (i, t) => {
      const u = (t * 0.06 + R(i)) % 1;
      const p = riverCurve.getPointAt(u);
      return [p.x + (R(i + 3) - 0.5) * 0.3, 0.52, p.z + (R(i + 5) - 0.5) * 0.3];
    },
    0.55
  );
  const eagles = birds(g, 4, 4.2, 6.8);
  g.userData.tick = (t: number) => {
    fall(t);
    riverFoam(t);
    eagles(t);
    ms.forEach((o, i) => {
      o.position.x = (o.userData.x as number) + Math.sin(t * 0.4 + i) * 0.14;
    });
    peakMist.forEach((o, i) => {
      o.position.x = (o.userData.x as number) + Math.sin(t * 0.18 + i) * 0.3;
      o.scale.y = 0.44 + 0.06 * Math.sin(t * 0.5 + i);
    });
  };
  return g;
}

export function palace(): THREE.Group {
  const g = new THREE.Group();
  const palaceArch = new THREE.Group();
  const st = MStone('#b8a581', 0.72, 0.02);
  const darkSt = MStone('#8b7a5e', 0.84, 0.025);
  const bronze = M('#8d6e49', 0.34, 0.82);
  const verdigris = M('#586e67', 0.48, 0.36); // Weathered copper-verdigris, NOT electric teal
  const ivory = M('#e3dccb', 0.44);
  const wn = G('#f6cf84', 1.05);
  add(g, B(15.2, 0.2, 15.2), MStone('#628445', 0.95), 0, 0.1, 0);

  // Palatial stepped travertine plinth, cornice moldings & central hall
  add(palaceArch, CB(8.9, 0.18, 4.9, 0.04), darkSt, 0, 0.29, -0.4);
  add(palaceArch, CB(8.6, 0.34, 4.6, 0.05), st, 0, 0.37, -0.4);
  add(palaceArch, CB(3.4, 2.65, 2.4, 0.06), st, 0, 1.85, -0.65);
  add(palaceArch, CB(3.72, 0.16, 2.72, 0.03), bronze, 0, 3.22, -0.65);
  add(palaceArch, CB(3.54, 0.1, 2.54, 0.02), ivory, 0, 3.08, -0.65);
  // Central arched entrance portico & sculpted pediment frieze
  add(palaceArch, CB(2.15, 0.16, 0.7, 0.03), bronze, 0, 1.78, 0.62);
  add(palaceArch, CB(1.9, 1.24, 0.16, 0.03), darkSt, 0, 1.12, 0.56);
  [-0.86, 0.86].forEach((px) => add(palaceArch, C(0.11, 0.13, 1.24, 10), ivory, px, 1.14, 0.82));

  [-1, 1].forEach((s) => {
    add(palaceArch, CB(2.4, 1.85, 2, 0.05), st, s * 3.25, 1.44, -0.4);
    add(palaceArch, CB(2.58, 0.12, 2.18, 0.025), bronze, s * 3.25, 2.4, -0.4);
    add(palaceArch, C(0.55, 0.65, 3.2, 16), st, s * 4.85, 2.02, -1.35);
    add(palaceArch, C(0.68, 0.68, 0.14, 16), bronze, s * 4.85, 3.64, -1.35);
    add(palaceArch, new THREE.ConeGeometry(0.78, 1.5, 16), verdigris, s * 4.85, 4.35, -1.35);
    add(palaceArch, new THREE.SphereGeometry(0.12, 8, 8), bronze, s * 4.85, 5.2, -1.35);
    add(palaceArch, C(0.35, 0.4, 2.6, 12), st, s * 1.75, 2.62, 0.45);
    add(palaceArch, C(0.45, 0.45, 0.1, 12), bronze, s * 1.75, 3.92, 0.45);
    add(palaceArch, new THREE.ConeGeometry(0.5, 0.9, 12), bronze, s * 1.75, 4.35, 0.45);
    // Flanking garden colonnade pavilions
    add(palaceArch, C(0.58, 0.64, 0.16, 12), darkSt, s * 3.65, 0.28, 3.05);
    add(palaceArch, new THREE.ConeGeometry(0.64, 0.52, 12), verdigris, s * 3.65, 1.38, 3.05);
    add(palaceArch, new THREE.SphereGeometry(0.075, 8, 6), bronze, s * 3.65, 1.66, 3.05);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      add(
        palaceArch,
        C(0.05, 0.055, 0.8, 8),
        ivory,
        s * 3.65 + Math.cos(a) * 0.44,
        0.74,
        3.05 + Math.sin(a) * 0.44
      );
    }
    for (let j = 0; j < 3; j++) {
      const wx = s * 3.25 + (j - 1) * 0.65;
      add(palaceArch, CB(0.3, 0.6, 0.05, 0.015), wn, wx, 1.5, 0.62);
      add(palaceArch, CB(0.4, 0.07, 0.12, 0.012), darkSt, wx, 1.18, 0.63);
    }
  });

  // King's Tower octagonal lantern, ribbed drum & instanced curved ivory elephant-tusk spires
  add(palaceArch, C(0.92, 1.12, 2.05, 24), st, 0, 4.15, -0.75);
  add(palaceArch, C(1.06, 1.06, 0.14, 12), bronze, 0, 5.18, -0.75);
  add(palaceArch, new THREE.ConeGeometry(1.16, 2.15, 24), verdigris, 0, 6.2, -0.75);
  add(palaceArch, C(0.24, 0.28, 0.36, 8), ivory, 0, 7.22, -0.75);
  add(palaceArch, C(0.04, 0.04, 0.95, 6), bronze, 0, 7.6, -0.75);
  add(palaceArch, new THREE.SphereGeometry(0.11, 10, 8), bronze, 0, 7.45, -0.75);
  const tuskCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.85, 5.25, 0),
    new THREE.Vector3(1.12, 6.0, 0),
    new THREE.Vector3(0.45, 6.78, 0),
  ]);
  const tuskGeo = new THREE.TubeGeometry(tuskCurve, 12, 0.056, 6, false);
  const tuskT: InstanceTransform[] = [];
  for (let i = 0; i < 6; i++) {
    tuskT.push({ x: 0, y: 0, z: -0.75, ry: (i / 6) * Math.PI * 2 });
  }
  instancedMeshes(g, tuskGeo, ivory, tuskT);

  for (let j = 0; j < 4; j++) {
    const wx = -0.9 + j * 0.6;
    add(palaceArch, CB(0.3, 0.9, 0.05, 0.015), wn, wx, 2, 0.56);
    add(palaceArch, CB(0.38, 0.06, 0.1, 0.01), darkSt, wx, 1.54, 0.58);
  }

  // Instanced terrace balustrade balusters & wing facade pilasters
  const balusterT: InstanceTransform[] = [];
  for (let i = -9; i <= 9; i++) {
    if (Math.abs(i * 0.42) < 1.1) continue;
    balusterT.push({ x: i * 0.42, y: 0.64, z: 1.78 });
  }
  instancedMeshes(g, C(0.036, 0.045, 0.24, 6), ivory, balusterT);
  add(palaceArch, CB(8.6, 0.05, 0.1, 0.01), darkSt, 0, 0.77, 1.78);

  // Grand Staircase stepped water cascade + sandy crescent Valley of Waves lagoon
  for (let i = 0; i < 4; i++) {
    add(palaceArch, CB(1.5 + i * 0.25, 0.14, 0.55, 0.02), st, 0, 0.72 - i * 0.14, 1.45 + i * 0.52);
    add(
      palaceArch,
      CB(0.75, 0.05, 0.55, 0.01),
      MCascade('#dfeef2', 0.82),
      0,
      0.78 - i * 0.14,
      1.45 + i * 0.52
    );
  }
  add(
    palaceArch,
    C(2.9, 3.05, 0.09, 36, 1, false, -Math.PI / 2, Math.PI),
    MStone('#dbcaa0', 0.92),
    0,
    0.21,
    3.5
  );
  add(
    palaceArch,
    C(2.45, 2.45, 0.07, 36, 1, false, -Math.PI / 2, Math.PI),
    MWater('#4e989c', 0.08, 0.22),
    0,
    0.23,
    3.5
  );
  // Stepping-stone causeway across the lagoon edge
  for (let i = -3; i <= 3; i++) {
    add(palaceArch, C(0.18, 0.2, 0.06, 8), darkSt, i * 0.52, 0.27, 4.18 - Math.abs(i) * 0.08);
  }
  g.add(mergeByMaterial(palaceArch));

  addStreetLampSet(g, [
    { x: -3.6, y: 0.2, z: 4.45, kind: 'lantern', scale: 1.0, color: '#ffd278' },
    { x: -1.65, y: 0.2, z: 4.55, kind: 'lantern', scale: 1.0, color: '#ffd278' },
    { x: 1.65, y: 0.2, z: 4.55, kind: 'lantern', scale: 1.0, color: '#ffd278' },
    { x: 3.6, y: 0.2, z: 4.45, kind: 'lantern', scale: 1.0, color: '#ffd278' },
    { x: -1.28, y: 0.2, z: 2.65, kind: 'bollard', scale: 0.95, color: '#ffe092' },
    { x: 1.28, y: 0.2, z: 2.65, kind: 'bollard', scale: 0.95, color: '#ffe092' },
    {
      x: -4.25,
      y: 0.54,
      z: -1.15,
      kind: 'uplight',
      scale: 1.05,
      color: '#ffd078',
      coneHeight: 2.0,
    },
    { x: 4.25, y: 0.54, z: -1.15, kind: 'uplight', scale: 1.05, color: '#ffd078', coneHeight: 2.0 },
  ]);
  for (let i = 0; i < 8; i++) tree(g, -5.2 + i * 1.5, 5.25, 0.95, 3, 0.2);

  g.userData.tick = drift(g, 50, '#ffe08a', 0.07, (i, t) => [
    (R(i) - 0.5) * 4.6,
    0.35 + ((R(i + 3) * 2 + t * 0.3) % 2) * 0.85,
    3.5 + (R(i + 7) - 0.5) * 1.6,
  ]);
  return g;
}

export function golden(): THREE.Group {
  const g = new THREE.Group();
  add(g, B(15.2, 0.2, 15.2), MStone('#a4a35e', 0.96), 0, 0.1, 0);

  // Iconic Brandwag Buttress: red Elliot Formation mudstone lower slope + overhanging cream/gold Clarens Sandstone cap
  const brandwag = new THREE.Group();
  const buttressGeo = new THREE.CylinderGeometry(1.45, 2.35, 3.85, 48, 14);
  const bp = buttressGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const X = bp.getX(i);
    const Y = bp.getY(i);
    const Z = bp.getZ(i);
    const hNorm = (Y + 1.925) / 3.85;
    // Mushroom overhang lip on upper Clarens sandstone
    const flare = hNorm > 0.55 && hNorm < 0.85 ? 1.18 : 1.0;
    const f = flare * (1 + 0.14 * Math.sin(Math.atan2(Z, X) * 4 + 0.5));
    bp.setXYZ(i, X * f * 1.18, Y, Z * f * 0.82);
  }
  const cElliot = new THREE.Color('#8e544a');
  const cClarens = new THREE.Color('#c7ab7d');
  const cStreak = new THREE.Color('#5a544a');
  tint(buttressGeo, (k, X, Y) => {
    const h = (Y + 1.925) / 3.85;
    k.copy(cElliot).lerp(cClarens, THREE.MathUtils.smoothstep(h, 0.36, 0.56));
    const streak = Math.pow(Math.max(0, Math.sin(X * 5.2 + 0.8)), 8);
    if (h > 0.45) k.lerp(cStreak, streak * 0.55);
  });
  weatherVertexColors(buttressGeo, { ao: 0.28, exposure: 0.14, grain: 0.06 });
  const bwMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    ...surfaceDetail('stone', 0.034),
  });
  bwMat.userData.naturalSurface = true;
  add(brandwag, buttressGeo, bwMat, -2.5, 2.1, -2.55);
  g.add(brandwag);

  (
    [
      [-0.4, -4.0, 1.4, 2.1, 3.2],
      [3.0, -3.1, 1.5, 2.3, 3.7],
      [4.6, -1.25, 1.2, 1.8, 2.6],
      [-5.1, -1.15, 1.2, 1.8, 2.7],
    ] as const
  ).forEach(([x, z, a, b, h]) => rock(g, a, b, h, x, z, '#8e544a', '#c7ab7d', 0.15));

  // R712 Highland Pass curving highway kept cleanly within stand borders & clear of Brandwag cliff apron
  const r712 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-7.38, 0.21, 2.85),
    new THREE.Vector3(-2.8, 0.21, 2.05),
    new THREE.Vector3(1.8, 0.21, 1.95),
    new THREE.Vector3(7.38, 0.21, 2.95),
  ]);
  const r712Len = r712.getLength();
  createSculptedRoad(g, r712, {
    segments: 64,
    halfWidth: 0.38,
    shoulderWidth: 0.06,
    crownHeight: 0.012,
    skirtBottomY: 0.16,
    batter: 0.08,
    deckColor: '#484d52',
    curbColor: '#9d9078',
    skirtColor: '#8d6334',
    centerLineColor: '#f2d982',
    centerLineDash: [0.22, 0.24],
  });
  const rvCars = [0, 1].map((i) => {
    const c = createDetailedVehicle(
      i === 0 ? 'suv' : 'bakkie',
      i === 0 ? '#d8d4c8' : '#3a6289',
      0.58,
      false
    );
    g.add(c);
    return c;
  });
  const rvLights = attachVehicleLights(g, rvCars);

  // Highland Themeda golden grass tufts
  const grassT: InstanceTransform[] = [];
  for (let i = 0; i < 110; i++) {
    const a = R(i) * 6.28;
    const r = 1.1 + R(i + 9) * 5.9;
    grassT.push({
      x: r * Math.cos(a),
      y: 0.2,
      z: r * Math.sin(a),
      ry: R(i * 5) * 6.28,
      sy: 1.3 + R(i + 2) * 0.6,
    });
  }
  grassTufts(g, grassT, ['#b39f54', '#c2aa64', '#8f9154']);

  const cv = new THREE.CatmullRomCurve3(
    [
      [-5, 0.32, 3.8],
      [-1.5, 0.32, 3.1],
      [1.8, 0.32, 3.4],
      [4.5, 0.32, 4.4],
    ].map((p) => new THREE.Vector3(...p))
  );
  add(g, new THREE.TubeGeometry(cv, 40, 0.22, 8), MWater('#648d88', 0.1, 0.2)).scale.y = 0.3;
  for (let i = 0; i < 4; i++) tree(g, -3 + i * 2.3, 4.6 + R(i), 0.9, 2, 0.2);

  // Highland sandstone talus scree along Brandwag Buttress foot + soaring Bearded Vultures
  const goldenScree: InstanceTransform[] = [];
  for (let i = 0; i < 16; i++) {
    const a = R(i * 17) * Math.PI;
    const rad = 2.0 + R(i * 23) * 1.1;
    goldenScree.push({
      x: -2.5 + rad * Math.cos(a),
      y: 0.25,
      z: -2.55 + rad * Math.sin(a) * 0.72,
      ry: R(i * 9) * 6.28,
      sx: 0.36 + R(i + 1) * 0.34,
      sy: 0.2 + R(i + 3) * 0.18,
      sz: 0.32 + R(i + 5) * 0.3,
    });
  }
  scatterRocks(g, goldenScree, '#8e544a', '#c7ab7d');
  const eagles = birds(g, 4, 3.8, 5.2);

  const dd = drift(g, 45, '#ffd88a', 0.06, (i, t) => [
    Math.cos(i * 2.4 + t * 0.1) * (1 + R(i) * 5.5),
    0.6 + ((R(i + 3) * 4 + t * 0.2) % 3.5),
    Math.sin(i * 2.4 + t * 0.1) * (1 + R(i) * 5.5),
  ]);
  g.userData.tick = (t: number, dt = 0.016) => {
    dd(t);
    eagles(t);
    rvCars.forEach((c, i) => {
      const dir = i % 2 ? -1 : 1;
      const raw = (((t * 0.045 * dir + i * 0.45) % 1) + 1) % 1;
      const u = 0.055 + raw * 0.89;
      driveVehicleAlongCurve(c, r712, u, {
        laneOffsetLeft: 0.175,
        deckHeightOffset: 0.006,
        dt,
        curveLength: r712Len,
        duPerSec: 0.045 * 0.89 * dir,
        reverse: dir < 0,
        time: t,
        phase: i * 1.4,
      });
    });
    rvLights.sync();
  };
  return g;
}

export function kruger(): THREE.Group {
  const g = new THREE.Group();
  const meta = landmarkMetaByKey.get('Kruger National Park') ?? LANDMARKS[16];
  const spec = PILOT_PLINTH_SPECS['Kruger National Park'];
  const cLoam = new THREE.Color('#b49959');
  const cRedEarth = new THREE.Color('#985e40');
  const cTrailDust = new THREE.Color('#c5ab76');
  const cMudRim = new THREE.Color('#6b5842');
  const cWetMud = new THREE.Color('#473b2d');
  const cLeafLit = new THREE.Color('#8e7b49');

  const plinth = buildPilotPlinth(spec, meta, krugerGroundHeight, (x, z, y, _slope, out) => {
    const nVal = terrainSurfaceNoise(x, z);
    out.copy(cLoam).lerp(cRedEarth, smoothstep(0.45, 0.85, nVal) * 0.65);

    // Subtle dusty worn elephant game trails converging toward waterhole
    const trailA = Math.exp(-Math.pow(z - (0.45 * x + 1.14), 2) / 0.34);
    const trailB = Math.exp(-Math.pow(x - (0.35 * z + 2.42), 2) / 0.32);
    const trailMask = Math.max(trailA, trailB) * smoothstep(-5.8, 1.5, x) * smoothstep(4.2, 2.0, x);
    out.lerp(cTrailDust, trailMask * 0.52);

    // Leaf litter pools under northern umbrella acacias
    if (z < -2.4) {
      out.lerp(cLeafLit, smoothstep(-2.4, -4.4, z) * 0.42);
    }

    // Cracked dark mudflat shore gradient around the irregular waterhole pan
    const dPond = Math.hypot(x - 3.35, z - 2.65);
    if (dPond < 2.65) {
      const mudT = smoothstep(0.22, 0.08, y);
      out.lerp(cMudRim, smoothstep(2.65, 2.05, dPond) * 0.65);
      out.lerp(cWetMud, mudT * 0.82);
    }
  });
  attachPilotPlinthToGroup(g, plinth);

  // Sculpted irregular Lowveld muddy-edged waterhole nestled in recessed pan
  const pondShape = new THREE.Shape();
  const pondSegs = 44;
  for (let i = 0; i < pondSegs; i++) {
    const a = (i / pondSegs) * Math.PI * 2;
    const rad = 1.78 + Math.sin(a * 3 + 0.7) * 0.2 + Math.cos(a * 5 - 1.1) * 0.12;
    const px = rad * Math.cos(a);
    const py = rad * Math.sin(a);
    if (i === 0) pondShape.moveTo(px, py);
    else pondShape.lineTo(px, py);
  }
  const pondGeo = new THREE.ShapeGeometry(pondShape).rotateX(-Math.PI / 2);
  const pondMesh = add(g, pondGeo, MWater('#648883', 0.12, 0.24), 3.35, 0.148, 2.65);
  pondMesh.userData.noShadow = true;

  // Multi-chimney red-earth Macrotermes termite mound (replaces bare single cone)
  const tmX = 4.65;
  const tmZ = -1.85;
  const tmY = krugerGroundHeight(tmX, tmZ);
  const tmGrp = new THREE.Group();
  tmGrp.position.set(tmX, tmY, tmZ);
  const tmClay = MBark('#9a5b3e', 0.94, 0.04);
  const tmRim = MBark('#874e34', 0.96, 0.05);
  const tmVent = M('#2d1b12', 0.95);
  add(tmGrp, C(0.46, 0.72, 0.42, 16), tmRim, 0, 0.18, 0);
  add(tmGrp, C(0.14, 0.36, 1.38, 12), tmClay, 0, 0.74, 0);
  add(tmGrp, C(0.08, 0.22, 0.92, 10), tmClay, -0.26, 0.5, 0.14);
  add(tmGrp, C(0.07, 0.19, 0.76, 10), tmClay, 0.24, 0.42, -0.18);
  for (let b = 0; b < 5; b++) {
    const ba = (b / 5) * Math.PI * 2 + 0.3;
    const rib = add(
      tmGrp,
      C(0.05, 0.15, 0.84, 7),
      tmRim,
      Math.cos(ba) * 0.25,
      0.44,
      Math.sin(ba) * 0.25
    );
    rib.rotation.z = -Math.cos(ba) * 0.22;
    rib.rotation.x = Math.sin(ba) * 0.22;
  }
  add(tmGrp, C(0.06, 0.07, 0.08, 10), tmVent, 0, 1.44, 0);
  add(tmGrp, C(0.04, 0.05, 0.06, 8), tmVent, -0.26, 0.96, 0.14);
  mergeByMaterial(tmGrp);
  g.add(tmGrp);

  // Bleached fallen acacia driftwood log along west shore + waterhole pebbles + reeds
  const log = add(g, C(0.065, 0.085, 1.15, 8), MBark('#9a896e', 0.92, 0.04), 1.72, 0.2, 3.05);
  log.rotation.set(Math.PI / 2 - 0.08, 0.55, 0.12);
  log.position.y = krugerGroundHeight(1.72, 3.05) + 0.05;

  const waterholeRocks = [
    [4.9, 3.1, 0.45, 0.25, 0.4],
    [2.1, 3.9, 0.38, 0.22, 0.35],
    [4.1, 1.2, 0.42, 0.24, 0.36],
    [1.65, 2.1, 0.24, 0.14, 0.22],
    [5.05, 2.25, 0.28, 0.15, 0.26],
    [-2.4, -2.6, 0.58, 0.32, 0.48],
    [-2.95, -2.25, 0.36, 0.21, 0.34],
  ].map(([rx, rz, sx, sy, sz]) => ({
    x: rx,
    y: krugerGroundHeight(rx, rz) + sy * 0.15,
    z: rz,
    sx,
    sy,
    sz,
  }));
  scatterRocks(g, waterholeRocks, '#7c6c56', '#a38f70');

  // Reeds along waterhole back-east shelf
  const reedT: InstanceTransform[] = [];
  for (let i = 0; i < 24; i++) {
    const a = -0.7 + (i / 24) * 2.1 + (R(i + 71) - 0.5) * 0.12;
    const rad = 1.68 + R(i + 83) * 0.34;
    const rx = 3.35 + Math.cos(a) * rad;
    const rz = 2.65 + Math.sin(a) * rad;
    reedT.push({
      x: rx,
      y: Math.max(0.14, krugerGroundHeight(rx, rz)),
      z: rz,
      ry: R(i * 5) * 6.28,
      rx: (R(i + 3) - 0.5) * 0.14,
      rz: (R(i + 9) - 0.5) * 0.14,
      sx: 0.9,
      sy: 0.75 + R(i + 13) * 0.55,
      sz: 0.9,
    });
  }
  const reedGeo = new THREE.CylinderGeometry(0.014, 0.024, 0.52, 5).translate(0, 0.26, 0);
  instancedMeshes(
    g,
    reedGeo,
    grassWindy(new THREE.MeshStandardMaterial({ color: '#788446', roughness: 0.85 })),
    reedT
  );

  for (let i = 0; i < 6; i++) {
    const tx = -5.2 + i * 2.1;
    const tz = -3.9 + R(i) * 1.4;
    tree(g, tx, tz, 1.15, 2, krugerGroundHeight(tx, tz) - 0.04);
  }

  // Small ranger camp grounded cleanly on terrain pad
  const campFence = kraalFence(3.6, 6);
  campFence.position.set(-5.3, krugerGroundHeight(-5.3, 3.9), 3.9);
  campFence.rotation.y = -0.24;
  g.add(campFence);
  const supplies = crateStack(3);
  supplies.position.set(-4.35, krugerGroundHeight(-4.35, 4.55), 4.55);
  supplies.rotation.y = 0.3;
  g.add(supplies);

  const grassT: InstanceTransform[] = [];
  for (let i = 0; i < 115; i++) {
    const a = R(i) * 6.28;
    const r = 1.6 + R(i + 9) * 5.6;
    const gx = r * Math.cos(a);
    const gz = r * Math.sin(a);
    const gy = krugerGroundHeight(gx, gz);
    if (gy < 0.17) continue; // Keep submerged pond bed grass-free
    grassT.push({
      x: gx,
      y: gy - 0.015,
      z: gz,
      ry: R(i * 3) * 6.28,
      sy: 1.15 + R(i + 21) * 0.45,
    });
  }
  grassTufts(g, grassT, ['#bea861', '#a89a58', '#8f9154']);

  // Articulated Bush Elephant herd drinking & fanning ears on the dry mudflat shore
  const krugerEles = (
    [
      [1.02, 1.32, 1.24, 0.58],
      [1.96, 0.48, 1.02, 1.12],
      [0.62, 2.34, 0.78, 0.36],
    ] as const
  ).map(([ex, ez, sc, ry]) => {
    const ey = Math.max(0.155, krugerGroundHeight(ex, ez)) - 0.008;
    return elephant(g, ex, ey, ez, sc, ry);
  });

  const dd = drift(g, 45, '#e2c88e', 0.07, (i, t) => [
    Math.cos(i * 2.4 + t * 0.15) * (1 + R(i) * 5.5),
    0.45 + ((R(i + 3) * 3 + t * 0.25) % 2.5),
    Math.sin(i * 2.4 + t * 0.15) * (1 + R(i) * 5.5),
  ]);
  g.userData.tick = (t: number, dt = 0.016) => {
    dd(t);
    krugerEles.forEach((el, i) => {
      el.userData.animate?.(t * 0.8 + i * 1.4, dt === 0);
    });
  };
  return g;
}

export function ponte(): THREE.Group {
  return drainSteps(ponte.steps());
}
ponte.steps = function* () {
  const g = new THREE.Group();
  const ponteArch = new THREE.Group();
  const roadMat = MWet('#41474b', 0.84, 0.16, 0.06, 'plaster');
  add(ponteArch, B(15.2, 0.2, 15.2), roadMat, 0, 0.1, 0);

  // Elevated Berea quartzite hillside rock plinth supporting Ponte City
  add(ponteArch, C(2.4, 2.95, 0.65, 32), MStone('#7c705c', 0.95), 0, 0.52, 0);
  // Exposed raw quartzite bedrock visible down inside the truly hollow core floor!
  add(ponteArch, C(0.84, 0.88, 0.42, 24), MStone('#685c4a', 0.96), 0, 0.42, 0);

  yield;
  const wm = litWindowMaterial({
    wall: '#8a8172',
    lit: '#e8ca86',
    dark: '#323844',
    cols: 20,
    rows: 55,
    seed: 1,
    chance: 0.6,
    intensity: 0.18,
  });
  wm.userData.i = 0.85;
  const baseY = 0.72;
  const towerH = 7.15;
  // Open perforated exterior shell + inner dark glass/concrete hollow core wall
  add(ponteArch, C(1.62, 1.62, towerH, 64, 1, true), wm, 0, baseY + towerH / 2, 0);
  add(
    ponteArch,
    C(0.84, 0.84, towerH, 32, 1, true),
    MPlaster('#645e54', 0.88),
    0,
    baseY + towerH / 2,
    0
  );

  yield;
  // Ground-floor shopfront strip facing the Berea street frontage
  shopfrontBand(g, {
    x: 0,
    y: 0.34,
    z: 2.55,
    width: 2.6,
    height: 0.3,
    lit: '#ffd08a',
    seed: 17,
    chance: 0.75,
  });

  yield;
  // 24 structural vertical exterior concrete ribs
  const ribT: InstanceTransform[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ribT.push({ x: 1.64 * Math.cos(a), y: baseY + towerH / 2, z: 1.64 * Math.sin(a), ry: -a });
  }
  instancedMeshes(g, CB(0.06, towerH, 0.09, 0.015), MPlaster('#a29785', 0.82), ribT);

  // 55 exterior AND 55 inner hollow-core balcony gallery rings!
  const outerBandT: InstanceTransform[] = [];
  const innerBandT: InstanceTransform[] = [];
  for (let i = 0; i < 55; i++) {
    const y = baseY + 0.08 + i * (towerH / 55);
    outerBandT.push({ x: 0, y, z: 0, rx: Math.PI / 2 });
    innerBandT.push({ x: 0, y, z: 0, rx: Math.PI / 2 });
  }
  instancedMeshes(
    g,
    new THREE.TorusGeometry(1.645, 0.012, 3, 32),
    MPlaster('#a29785', 0.86),
    outerBandT
  );
  instancedMeshes(
    g,
    new THREE.TorusGeometry(0.845, 0.014, 3, 24),
    MPlaster('#7a7368', 0.88),
    innerBandT
  );

  yield;
  // Sky-ring parapet + red PONTE crown + radial catwalk trusses lift cleanly on Cutaway Peek
  const crownLift = new THREE.Group();
  crownLift.userData.explodePart = { dy: 1.7 };
  g.add(crownLift);
  add(
    crownLift,
    new THREE.RingGeometry(0.84, 1.64, 64).rotateX(-Math.PI / 2),
    M('#9c9281', 0.8, 0, THREE.DoubleSide),
    0,
    baseY + towerH,
    0
  );

  // Crisp red-and-white typographic cellular billboard crown ring + open lattice steel frame
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 64;
  const sctx = signCanvas.getContext('2d')!;
  sctx.fillStyle = '#c82424';
  sctx.fillRect(0, 0, 512, 64);
  sctx.fillStyle = '#f2efe6';
  sctx.font = 'bold 34px system-ui, sans-serif';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  for (let i = 0; i < 3; i++) sctx.fillText('PONTE', 85 + i * 170, 33);
  const signTex = prepareCanvasTexture(new THREE.CanvasTexture(signCanvas));
  signTex.wrapS = THREE.RepeatWrapping;
  signTex.colorSpace = THREE.SRGBColorSpace;
  const crownMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: '#a81c1c',
    emissiveMap: signTex,
    emissiveIntensity: 0.45,
    roughness: 0.4,
    side: THREE.DoubleSide,
  });
  add(crownLift, C(1.56, 1.56, 0.48, 48, 1, true), crownMat, 0, baseY + towerH + 0.42, 0);
  yield;
  // Radial sky-ring steel catwalk trusses spanning the open hollow core + crown lattice frame
  const trussSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const fx = 1.56 * ca;
    const fz = 1.56 * sa;
    trussSegs.push([
      [fx, baseY + towerH, fz],
      [fx, baseY + towerH + 0.7, fz],
    ]);
    trussSegs.push([
      [0.85 * ca, baseY + towerH + 0.02, 0.85 * sa],
      [1.56 * ca, baseY + towerH + 0.02, 1.56 * sa],
    ]);
  }
  cableBatch(crownLift, trussSegs, 0.02, M('#b8bcc2', 0.4, 0.7));

  // Rooftop obstruction beacons on the crown ring, blinking with the skyline.
  registerBeacons(
    g,
    [0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      return {
        x: Math.cos(a) * 1.5,
        y: baseY + towerH + 0.78,
        z: Math.sin(a) * 1.5,
        color: '#ff4a3d',
        size: 0.06,
      };
    })
  );

  yield;
  // Circular Berea avenue tarmac ring & kerbs clear of the surrounding tower blocks
  add(
    ponteArch,
    new THREE.RingGeometry(4.78, 5.72, 64).rotateX(-Math.PI / 2),
    MWet('#353a40', 0.84, 0.15, 0.05, 'plaster'),
    0,
    0.203,
    0
  );
  const ponteKerbMat = MStone('#9b9588', 0.88);
  add(
    ponteArch,
    new THREE.TorusGeometry(4.76, 0.028, 5, 64).rotateX(Math.PI / 2),
    ponteKerbMat,
    0,
    0.205,
    0
  );
  add(
    ponteArch,
    new THREE.TorusGeometry(5.74, 0.028, 5, 64).rotateX(Math.PI / 2),
    ponteKerbMat,
    0,
    0.205,
    0
  );

  const ponteBuildingCoords: Array<[number, number]> = [];
  for (let i = 0; i < 14; i++) {
    yield;
    const a = i * 0.9;
    // Keep surrounding Berea blocks strictly inside or outside the 4.76..5.74 avenue ring
    const r = i % 2 === 0 ? 3.25 + R(i) * 0.85 : 6.2 + R(i) * 0.5;
    const h = 1 + R(i + 4) * 3;
    const bx = r * Math.cos(a);
    const bz = r * Math.sin(a);
    ponteBuildingCoords.push([bx, bz]);
    add(ponteArch, CB(0.92, h, 0.92, 0.04), wm, bx, 0.2 + h / 2, bz);
  }
  yield;
  g.add(yield* mergeByMaterialSteps(ponteArch));
  const ponteLamps: StreetLampSpec[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.14;
    const lx = 4.65 * Math.cos(a);
    const lz = 4.65 * Math.sin(a);
    const blocked = ponteBuildingCoords.some(([bx, bz]) => Math.hypot(bx - lx, bz - lz) < 0.78);
    if (!blocked) {
      ponteLamps.push({
        x: lx,
        y: 0.2,
        z: lz,
        kind: 'cobra',
        ry: -a,
        scale: 0.9,
        color: '#ff9c3c',
        poolRadius: 1.22,
      });
    }
  }
  yield;
  addStreetLampSet(g, ponteLamps);
  yield;
  const ponteKinds = ['sedan', 'minibus', 'suv', 'bakkie'] as const;
  const cs: ReturnType<typeof createDetailedVehicle>[] = [];
  for (let i = 0; i < 8; i++) {
    yield;
    const c = createDetailedVehicle(
      ponteKinds[i % 4],
      ['#c33', '#f4f1e8', '#36c', '#fc3', '#2a9d8f', '#f2efe6', '#e76f51', '#ddd'][i],
      0.62,
      false
    );
    g.add(c);
    cs.push(c);
  }
  const csLights = attachVehicleLights(g, cs);
  g.userData.tick = (t: number, dt = 0.016) => {
    cs.forEach((c, i) => {
      const d = i % 2 ? 1 : -1;
      const a = i * (Math.PI / 4) + t * 0.22 * d;
      const r = i % 2 ? 4.92 : 5.58;
      const tx = d > 0 ? -Math.sin(a) : Math.sin(a);
      const tz = d > 0 ? Math.cos(a) : -Math.cos(a);
      const lane = leftLaneOffset(tx, tz, 0.16);
      c.position.set(r * Math.cos(a) + lane.x, 0.203, r * Math.sin(a) + lane.z);
      c.rotation.y = headingYaw(tx, tz);
      spinAndBounceVehicle(c, r * 0.22, t, dt, i * 0.9, -0.09 * d);
    });
    csLights.sync();
  };
  return g;
};

export function boulders(): THREE.Group {
  const g = new THREE.Group();
  const meta = landmarkMetaByKey.get('Boulders Beach') ?? LANDMARKS[18];
  const spec = PILOT_PLINTH_SPECS['Boulders Beach'];
  const cSandDry = new THREE.Color('#dfd0aa');
  const cSandWet = new THREE.Color('#c4b188');
  const cSeabed = new THREE.Color('#cab890');
  const cReef = new THREE.Color('#6f745c');
  const cBluff = new THREE.Color('#747f56');

  const plinth = buildPilotPlinth(spec, meta, bouldersGroundHeight, (x, z, y, slope, out) => {
    const nVal = terrainSurfaceNoise(x, z);
    if (y < 0.08) {
      out.copy(cSeabed).lerp(cReef, smoothstep(0.55, 0.85, nVal) * 0.55);
    } else if (y < 0.22) {
      out.copy(cSandWet).lerp(cSandDry, smoothstep(0.12, 0.22, y));
    } else if (y > 0.34 || (z < -2.6 && x < 2.8)) {
      const grassMix = smoothstep(0.28, 0.44, y) * (1 - slope * 0.45);
      out.copy(cSandDry).lerp(cBluff, grassMix * 0.85);
    } else {
      out.copy(cSandDry).lerp(cSandWet, (1 - nVal) * 0.18);
    }
  });
  attachPilotPlinthToGroup(g, plinth);

  // Tightly clustered interlocking 540 Ma Cape granite boulders enclosing False Bay cove
  const clusterA: [number, number] = [-2.85, -1.85];
  const clusterB: [number, number] = [2.75, -1.55];
  const clusterC: [number, number] = [-1.15, 2.55];
  const headlands: ReadonlyArray<readonly [number, number, number]> = [
    [clusterA[0], clusterA[1], 1.0],
    [clusterB[0], clusterB[1], 0.95],
    [clusterC[0], clusterC[1], 0.9],
    [-2.05, 0.45, 0.78], // Granite bridge shelf linking A and C along west shore
    [-0.2, -2.55, 0.8], // Sheltered north granite ridge linking A and B
    [4.2, -0.35, 0.72], // Submerged/emergent outer granite breakwater reef
  ];

  const boulderT: InstanceTransform[] = [];
  const wetRingT: InstanceTransform[] = [];
  headlands.forEach(([cx, cz, scaleMult], ci) => {
    const gy = bouldersGroundHeight(cx, cz);
    wetRingT.push({
      x: cx,
      y: Math.min(0.16, gy + 0.04),
      z: cz,
      sx: 1.55 * scaleMult,
      sy: 0.24,
      sz: 1.38 * scaleMult,
    });
    const count = ci < 3 ? 12 : 6;
    for (let i = 0; i < count; i++) {
      const a = R(ci * 31 + i) * 6.28;
      const r = 0.16 + R(ci * 43 + i) * (1.28 * scaleMult);
      const bx = cx + r * Math.cos(a);
      const bz = cz + r * Math.sin(a);
      // Keep the boardwalk corridor (x ≈ 1.2, z ∈ [-3.6, 1.4]) unobstructed
      if (Math.abs(bx - 1.2) < 0.72 && bz > -3.7 && bz < 1.55) continue;
      const by = bouldersGroundHeight(bx, bz);
      const s = (0.72 + R(ci * 53 + i) * 1.12) * scaleMult;
      boulderT.push({
        x: bx,
        y: by + s * 0.14,
        z: bz,
        ry: R(ci * 61 + i) * 6.28,
        sx: s * (1.06 + R(ci * 71 + i) * 0.28),
        sy: s * (0.7 + R(ci * 83 + i) * 0.24),
        sz: s,
      });
    }
  });
  scatterRocks(g, wetRingT, '#3d3c37', '#4b4942');
  scatterRocks(g, boulderT, '#6e6960', '#948b7c');

  const lumpA = lump(g, 1.18, clusterA[0], clusterA[1], 1.35, 0.76, '#6a655d', '#8f8678');
  lumpA.position.y = bouldersGroundHeight(clusterA[0], clusterA[1]) + 0.22;
  const lumpB = lump(g, 1.04, clusterB[0], clusterB[1], 1.3, 0.72, '#6a655d', '#8f8678');
  lumpB.position.y = bouldersGroundHeight(clusterB[0], clusterB[1]) + 0.22;
  const lumpC = lump(g, 0.9, clusterC[0], clusterC[1], 1.24, 0.68, '#6a655d', '#8f8678');
  lumpC.position.y = bouldersGroundHeight(clusterC[0], clusterC[1]) + 0.22;

  // Granitic pebbles & submerged seabed cobbles visible through the glass bay cutaway
  const pebbleT: InstanceTransform[] = [];
  const seabedCobbleT: InstanceTransform[] = [];
  headlands.slice(0, 4).forEach(([cx, cz], ci) => {
    for (let i = 0; i < 8; i++) {
      const a = R(ci * 90 + i + 110) * 6.28;
      const r = 0.55 + R(ci * 100 + i + 130) * 1.15;
      const px = cx + r * Math.cos(a);
      const pz = cz + r * Math.sin(a);
      const py = bouldersGroundHeight(px, pz);
      pebbleT.push({
        x: px,
        y: py + 0.04,
        z: pz,
        sx: 0.26 + R(i + 2) * 0.24,
        sy: 0.15 + R(i + 5) * 0.1,
        sz: 0.26 + R(i + 7) * 0.24,
      });
    }
  });
  for (let i = 0; i < 24; i++) {
    const sx = 2.0 + R(i * 11 + 300) * 5.0;
    const sz = -0.6 + R(i * 17 + 320) * 7.6;
    const sy = bouldersGroundHeight(sx, sz);
    if (sy > 0.06) continue;
    seabedCobbleT.push({
      x: sx,
      y: sy + 0.03,
      z: sz,
      ry: R(i * 19) * 6.28,
      sx: 0.28 + R(i * 3 + 5) * 0.34,
      sy: 0.14 + R(i * 5 + 7) * 0.12,
      sz: 0.26 + R(i * 7 + 9) * 0.28,
    });
  }
  scatterRocks(g, pebbleT, '#6b665d', '#8e8577');
  scatterRocks(g, seabedCobbleT, '#46443e', '#605b52');

  // Submerged swaying Cape kelp fronds anchored safely beneath the False Bay waterline
  const kelpT: InstanceTransform[] = [];
  for (let i = 0; i < 16; i++) {
    const kx = 2.8 + R(i * 13 + 410) * 4.2;
    const kz = -0.2 + R(i * 19 + 430) * 6.8;
    const ky = bouldersGroundHeight(kx, kz);
    if (ky > -0.2) continue;
    const heightMax = Math.max(0.14, Math.min(0.42, 0.01 - ky));
    kelpT.push({
      x: kx,
      y: ky,
      z: kz,
      ry: R(i * 7) * 6.28,
      sx: 0.95,
      sy: heightMax / 0.34,
      sz: 0.95,
    });
  }
  if (kelpT.length > 0) {
    const kelpBlade = new THREE.PlaneGeometry(0.055, 0.34, 2, 6);
    const kp = kelpBlade.attributes.position;
    for (let i = 0; i < kp.count; i++) {
      const px = kp.getX(i);
      const py = kp.getY(i) + 0.17; // 0..0.34
      const t = py / 0.34;
      const taper = (1 - t * 0.85) * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.85 + 0.2);
      const swayBend = Math.sin(t * Math.PI * 1.35) * 0.045;
      const ruffle = Math.sin(t * Math.PI * 4.0) * 0.008;
      kp.setXYZ(i, px * (0.35 + 0.85 * taper) + ruffle, py, swayBend);
    }
    kp.needsUpdate = true;
    kelpBlade.computeVertexNormals();
    const kelpMat = grassWindy(
      new THREE.MeshStandardMaterial({
        color: '#3c4b27',
        roughness: 0.78,
        side: THREE.DoubleSide,
      }),
      'kelp_sway'
    );
    instancedMeshes(g, kelpBlade, kelpMat, kelpT);
  }

  // Intertidal kelp wrack & pale mussel shells hugging high-tide line
  const wrackT: InstanceTransform[] = [];
  const shellT: InstanceTransform[] = [];
  for (let i = 0; i < 38; i++) {
    const wx = -1.2 + R(i * 23 + 510) * 5.2;
    const wz = -3.4 + R(i * 29 + 530) * 6.4;
    const wy = bouldersGroundHeight(wx, wz);
    if (wy < 0.14 || wy > 0.24) continue;
    wrackT.push({
      x: wx,
      y: wy + 0.012,
      z: wz,
      ry: R(i * 11) * 6.28,
      sx: 0.18 + R(i + 2) * 0.18,
      sy: 0.025,
      sz: 0.06 + R(i + 3) * 0.05,
    });
    if (i % 2 === 0) {
      shellT.push({
        x: wx + (R(i + 4) - 0.5) * 0.25,
        y: wy + 0.012,
        z: wz + (R(i + 6) - 0.5) * 0.25,
        ry: R(i * 17) * 6.28,
        sx: 0.06,
        sy: 0.025,
        sz: 0.045,
      });
    }
  }
  if (wrackT.length > 0) {
    instancedMeshes(g, CB(1, 1, 1, 0.2), MBark('#4b5332', 0.88), wrackT);
  }
  if (shellT.length > 0) {
    instancedMeshes(g, new THREE.SphereGeometry(0.5, 6, 4), M('#d8d0bc', 0.65), shellT);
  }

  // Sculpted background African penguin colony seated cleanly on dry sand clear of boulders & boardwalk
  const isValidPenguinSpot = (px: number, pz: number): boolean => {
    if (Math.abs(px) > 6.1 || Math.abs(pz) > 6.1) return false;
    if (Math.abs(px - 1.2) < 1.12 && pz > -3.95 && pz < 1.88) return false;
    const boulderClearances: ReadonlyArray<readonly [number, number, number]> = [
      [clusterA[0], clusterA[1], 1.78],
      [clusterB[0], clusterB[1], 1.7],
      [clusterC[0], clusterC[1], 1.65],
      [-2.05, 0.45, 1.32],
      [-0.2, -2.55, 1.32],
    ];
    for (const [bx, bz, br] of boulderClearances) {
      if (Math.hypot(px - bx, pz - bz) < br) return false;
    }
    const gy = bouldersGroundHeight(px, pz);
    return gy >= 0.175 && gy <= 0.36;
  };
  const penguinSpot = (i: number): [number, number, number] => {
    const c = i % 3 === 0 ? clusterA : i % 3 === 1 ? clusterB : clusterC;
    for (let attempt = 0; attempt < 18; attempt++) {
      const a = R(i + 20 + attempt * 7) * 6.28;
      const r = 1.78 + R(i + 30 + attempt * 11) * 1.15;
      const px = c[0] + r * Math.cos(a);
      const pz = c[1] + r * Math.sin(a);
      if (isValidPenguinSpot(px, pz)) {
        return [px, bouldersGroundHeight(px, pz), pz];
      }
    }
    const fx = -0.55 + ((i % 4) - 1.5) * 0.32;
    const fz = -0.35 + Math.floor(i / 4) * 0.24;
    return [fx, Math.max(0.175, bouldersGroundHeight(fx, fz)), fz];
  };
  const penT: InstanceTransform[] = [];
  for (let i = 0; i < 24; i++) {
    const [px, py, pz] = penguinSpot(i + 100);
    const sc = 0.95 + R(i + 5) * 0.25;
    penT.push({ x: px, y: py, z: pz, ry: R(i + 90) * 6.28, sx: sc, sy: sc, sz: sc });
  }
  const penBlk = hexToRgbNorm('#1d222c');
  const penWht = hexToRgbNorm('#eae6db');
  const colonyBodyGeo = loftToGeo(
    buildLoftedBody(
      [
        { x: 0, y: 0.014, z: -0.004, rx: 0.044, ryTop: 0.043, ryBottom: 0.041 },
        { x: 0, y: 0.085, z: 0.004, rx: 0.06, ryTop: 0.062, ryBottom: 0.056 },
        { x: 0, y: 0.155, z: 0.008, rx: 0.052, ryTop: 0.054, ryBottom: 0.046 },
        { x: 0, y: 0.205, z: 0.01, rx: 0.035, ryTop: 0.037, ryBottom: 0.035 },
      ],
      {
        spineSegments: 9,
        radialSegments: 10,
        upHint: [0, 0, -1],
        closed: true,
        capDomeStart: 0.18,
        capDomeEnd: 0.42,
        colorAt: (u, sinUp) => {
          const inBelly = smoothstep01(-0.08, -0.24, sinUp);
          const belowNeck = 1 - smoothstep01(0.72, 0.78, u);
          const chestBand = smoothstep01(0.54, 0.58, u) * (1 - smoothstep01(0.63, 0.67, u));
          return mixRgb(penBlk, penWht, inBelly * belowNeck * (1 - chestBand));
        },
      }
    )
  );
  const colonyFlip = loftToGeo(
    buildSculptedBlade(
      [
        { span: 0, sweep: 0, camber: 0, halfChord: 0.019, halfThick: 0.006 },
        { span: 0.045, sweep: -0.006, camber: 0.003, halfChord: 0.022, halfThick: 0.005 },
        { span: 0.09, sweep: -0.012, camber: 0.002, halfChord: 0.01, halfThick: 0.0025 },
      ],
      { axis: 'x', spanSegments: 5, radialSegments: 6, baseRgb: penBlk, tipRgb: penBlk }
    )
  );
  const flipLGeo = colonyFlip
    .clone()
    .rotateZ(-Math.PI * 0.44)
    .translate(0.053, 0.155, 0.006);
  const flipRGeo = colonyFlip
    .clone()
    .scale(1, 1, -1)
    .rotateZ(Math.PI * 0.44)
    .translate(-0.053, 0.155, 0.006);
  const mergedColony = mergeGeometries([colonyBodyGeo, flipLGeo, flipRGeo], false);
  colonyBodyGeo.dispose();
  colonyFlip.dispose();
  flipLGeo.dispose();
  flipRGeo.dispose();
  if (mergedColony) {
    mergedColony.computeBoundingSphere();
    instancedMeshes(g, mergedColony, vertexMat('colony_penguin', 0.62, 0.25), penT);
  }

  // Close-up articulated foreground penguins along cove boulders & sandy pockets
  const bouldersHeroes = (
    [
      [-1.52, -1.65, 1.35, 0.7],
      [-1.95, -0.82, 1.25, 1.1],
      [-0.45, 1.38, 1.3, 0.35],
      [2.12, -0.75, 1.2, -1.1],
      [0.25, -2.15, 1.25, 0.2],
      [-2.15, 1.65, 1.2, 0.85],
    ] as const
  ).map(([px, pz, sc, ry]) =>
    penguin(g, px, Math.max(0.165, bouldersGroundHeight(px, pz)), pz, sc, ry)
  );

  const boardBaseY = bouldersGroundHeight(1.2, -1.1);
  const colonySign = interpretiveSign('#d8a64a');
  colonySign.position.set(1.2, boardBaseY + 0.12, -3.2);
  colonySign.rotation.y = -Math.PI / 2;
  colonySign.scale.setScalar(0.36);
  g.add(colonySign);
  const colonyBench = bench();
  colonyBench.position.set(2.0, bouldersGroundHeight(2.0, -2.5) + 0.08, -2.5);
  colonyBench.rotation.y = -Math.PI / 2;
  colonyBench.scale.setScalar(0.44);
  g.add(colonyBench);

  // Foxy Beach timber boardwalk raised on timber piers above sandy cove relief
  const plankT: InstanceTransform[] = [];
  for (let z = -3.6; z <= 1.4; z += 0.24) plankT.push({ x: 1.2, y: 0.32, z });
  instancedMeshes(g, CB(0.9, 0.06, 0.15, 0.02), MWood('#9a7d55', 0.9), plankT);
  const postT: InstanceTransform[] = [];
  for (let z = -3.5; z <= 1.3; z += 0.9) {
    postT.push({ x: 0.72, y: 0.56, z });
    postT.push({ x: 1.68, y: 0.56, z });
  }
  instancedMeshes(g, CB(0.07, 0.68, 0.07, 0.015), MWood('#7d6443', 0.9), postT);
  [-1, 1].forEach((s) => {
    const x = 1.2 + s * 0.48;
    add(g, CB(0.07, 0.07, 5.1, 0.015), MWood('#7d6443', 0.9), x, 0.88, -1.1);
    add(g, CB(0.12, 0.14, 5.1, 0.02), MWood('#8a7050', 0.9), x, 0.25, -1.1);
  });
  addStreetLampSet(g, [
    { x: 0.72, y: 0.35, z: -3.2, kind: 'bollard', scale: 0.76, color: '#ffd482', poolRadius: 0.65 },
    { x: 1.68, y: 0.35, z: -1.6, kind: 'bollard', scale: 0.76, color: '#ffd482', poolRadius: 0.65 },
    { x: 0.72, y: 0.35, z: 0.0, kind: 'bollard', scale: 0.76, color: '#ffd482', poolRadius: 0.65 },
    { x: 1.68, y: 0.35, z: 1.2, kind: 'bollard', scale: 0.76, color: '#ffd482', poolRadius: 0.65 },
  ]);

  // Coastal fynbos scrub & dune grass tufts grounded on dry bluffs
  const shrubT: InstanceTransform[] = [];
  const duneGrassT: InstanceTransform[] = [];
  for (let i = 0; i < 42; i++) {
    const a = Math.PI * 0.78 + R(i + 140) * Math.PI * 1.38;
    const r = 4.2 + R(i + 160) * 2.2;
    const sx = r * Math.cos(a);
    const sz = -0.8 + r * Math.sin(a);
    if (Math.abs(sx) > 7.1 || Math.abs(sz) > 7.1) continue;
    const sy = bouldersGroundHeight(sx, sz);
    if (sy < 0.24) continue;
    shrubT.push({
      x: sx,
      y: sy + 0.04,
      z: sz,
      sx: 0.4 + R(i + 2) * 0.3,
      sy: 0.22 + R(i + 4) * 0.18,
      sz: 0.4 + R(i + 6) * 0.3,
    });
    duneGrassT.push({
      x: sx + (R(i + 10) - 0.5) * 0.45,
      y: sy - 0.01,
      z: sz + (R(i + 12) - 0.5) * 0.45,
      ry: R(i + 15) * 6.28,
      sy: 0.9 + R(i + 17) * 0.4,
    });
  }
  instancedMeshes(g, new THREE.IcosahedronGeometry(0.3, 1), Mc('#73865e'), shrubT, [
    '#73865e',
    '#8d9770',
    '#697b53',
  ]);
  grassTufts(g, duneGrassT, ['#7d8d5e', '#9ba373', '#66754d']);

  // Underwater False Bay schooling reef fish + seabed caustics inside transparent cove cutaway
  const marineLife = createUnderwaterMarineLife({
    count: 16,
    centerX: 4.35,
    centerZ: 3.15,
    radiusX: 1.05,
    radiusZ: 1.15,
    minY: -0.34,
    maxY: 0.01,
    color: '#8fd5df',
    causticY: Math.min(-0.4, bouldersGroundHeight(4.35, 3.15) + 0.04),
    causticRadius: 1.6,
    causticColor: '#7fe5ef',
    causticOpacity: 0.22,
  });
  g.add(marineLife.group);

  // Two swimming penguins patrolling the sheltered shallow turquoise cove
  const swimPenguins = (
    [
      [2.95, 1.65, 1.18, 0.55],
      [3.42, 2.32, 1.12, -1.85],
    ] as const
  ).map(([sx, sz, sc, ry]) => {
    const sw = penguin(g, sx, 0.035, sz, sc, ry);
    delete sw.userData.groundAnchor;
    markNoGroundHit(sw);
    sw.userData.isCoastalMarineEffect = true;
    sw.userData.tracksCoastalTide = true;
    sw.userData.baseX = sx;
    sw.userData.baseZ = sz;
    return sw;
  });

  const bd = birds(g, 3, 3, 5);
  g.userData.tick = (t: number, dt = 0.016) => {
    bd(t);
    marineLife.tick(t);
    bouldersHeroes.forEach((pg, i) => {
      pg.userData.animate?.(t * 0.85 + i * 1.15, dt === 0);
    });
    swimPenguins.forEach((sw, i) => {
      const a = t * 0.45 + i * Math.PI;
      const rx = 0.34;
      const rz = 0.26;
      const bx = sw.userData.baseX as number;
      const bz = sw.userData.baseZ as number;
      sw.position.x = bx + Math.cos(a) * rx;
      sw.position.z = bz + Math.sin(a) * rz;
      sw.position.y = 0.025 + Math.sin(t * 2.1 + i * 1.7) * 0.018;
      sw.rotation.y = Math.atan2(-Math.cos(a) * rz, Math.sin(a) * rx);
      sw.rotation.x = Math.sin(t * 1.8 + i) * 0.08;
      sw.userData.animate?.(t * 1.2 + i * 0.9, dt === 0);
    });
  };
  return g;
}

export function agulhas(): THREE.Group {
  const g = new THREE.Group();
  const lt = G('#fff3b0', 2.6);
  const dk = M('#24272d', 0.45, 0.65);
  const rd = MPlaster('#9c3a2c', 0.64); // Deep oxide red
  const wh = MPlaster('#e6e1d3', 0.68);
  sea(g, '#265c74', '#478f98');
  add(g, C(4.2, 4.6, 0.48, 64), MStone('#9e8864', 0.94), -0.4, 0.24, 0);

  // Jagged dark intertidal Table Mountain sandstone reef ridges around the cape
  const reefT: InstanceTransform[] = [];
  for (let i = 0; i < 20; i++) {
    const a = R(i) * 6.28;
    const r = 3.8 + R(i + 3) * 1.4;
    reefT.push({
      x: -0.4 + r * Math.cos(a),
      y: 0.18,
      z: r * Math.sin(a),
      ry: a + 0.4,
      sx: 0.72 + R(i + 5) * 0.45,
      sy: 0.26 + R(i + 9) * 0.22,
      sz: 0.36 + R(i + 12) * 0.2,
    });
  }
  scatterRocks(g, reefT, '#4e4945', '#6c635a');

  // Red Pharos tower with monotonic flush taper, single broad white band, mullioned lantern & Keeper's wing
  const agulhasArch = new THREE.Group();
  const brass = M('#c9a24b', 0.32, 0.84);
  const stoneTrim = MStone('#686058', 0.92);
  add(agulhasArch, CB(1.5, 0.42, 1.5, 0.04), wh, -0.4, 0.62, 0);
  // Recessed arched tower doorway + stone lintel + brass handle
  add(agulhasArch, CB(0.36, 0.52, 0.08, 0.015), dk, -0.4, 0.68, 0.75);
  add(agulhasArch, CB(0.46, 0.08, 0.14, 0.012), stoneTrim, -0.4, 0.96, 0.76);
  add(agulhasArch, new THREE.SphereGeometry(0.025, 6, 6), brass, -0.28, 0.66, 0.8);
  colonialHouse(g, {
    x: -1.45,
    y: 0.42,
    z: 0.45,
    w: 1.55,
    h: 0.68,
    d: 1.08,
    wall: '#e6e1d3',
    roof: '#9c3a2c',
  });
  add(agulhasArch, CB(0.56, 0.08, 0.24, 0.015), stoneTrim, -1.45, 0.46, 1.06);
  for (let i = 0; i < 6; i++) {
    const rBot = 0.68 - i * 0.038;
    const rTop = 0.68 - (i + 1) * 0.038;
    add(agulhasArch, C(rTop, rBot, 0.62, 32), i === 4 ? wh : rd, -0.4, 0.83 + i * 0.62, 0);
  }
  add(agulhasArch, C(0.52, 0.42, 0.14, 32), dk, -0.4, 4.31, 0);
  // Instanced cast-iron corbel brackets supporting the lantern gallery deck
  const corbelT: InstanceTransform[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    corbelT.push({
      x: -0.4 + Math.cos(a) * 0.44,
      y: 4.19,
      z: Math.sin(a) * 0.44,
      ry: -a,
    });
  }
  instancedMeshes(g, CB(0.14, 0.16, 0.055, 0.008), dk, corbelT);
  railing(g, 0.5, -0.4, 4.38, 0, dk, 10, 0.14, 0.012);
  add(g, C(0.3, 0.3, 0.4, 24), lt, -0.4, 4.57, 0);
  const lanternMullions: Array<readonly [[number, number, number], [number, number, number]]> = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const mx = -0.4 + 0.305 * Math.cos(a);
    const mz = 0.305 * Math.sin(a);
    lanternMullions.push([
      [mx, 4.37, mz],
      [mx, 4.77, mz],
    ]);
  }
  cableBatch(g, lanternMullions, 0.012, dk);
  add(agulhasArch, new THREE.ConeGeometry(0.38, 0.4, 24), rd, -0.4, 4.97, 0);
  add(agulhasArch, new THREE.SphereGeometry(0.065, 8, 6), brass, -0.4, 5.18, 0);
  add(agulhasArch, C(0.014, 0.018, 0.28, 6), dk, -0.4, 5.31, 0);

  // Authentic Cape Agulhas Southernmost Tip cairn + brass compass-rose plaque + coastal boardwalk
  add(agulhasArch, C(0.46, 0.5, 0.08, 16), stoneTrim, 2.35, 0.49, 2.25);
  add(agulhasArch, C(0.4, 0.4, 0.02, 16), brass, 2.35, 0.535, 2.25);
  add(agulhasArch, CB(0.52, 0.14, 0.52, 0.02), stoneTrim, 2.35, 0.56, 2.25);
  add(agulhasArch, C(0.18, 0.26, 0.38, 8), stoneTrim, 2.35, 0.8, 2.25);
  add(agulhasArch, CB(0.24, 0.18, 0.03, 0.005), brass, 2.35, 0.78, 2.46);
  const bwDeck = add(
    agulhasArch,
    CB(1.75, 0.05, 0.44, 0.015),
    MWood('#8a6d48', 0.88),
    1.3,
    0.48,
    1.9
  );
  bwDeck.rotation.y = -0.25;
  // Instanced weathered timber sleepers along the coastal boardwalk
  const sleeperT: InstanceTransform[] = [];
  for (let i = 0; i < 11; i++) {
    const u = (i - 5) * 0.15;
    sleeperT.push({
      x: 1.3 + Math.cos(0.25) * u,
      y: 0.515,
      z: 1.9 + Math.sin(0.25) * u,
      ry: -0.25,
    });
  }
  instancedMeshes(g, CB(0.11, 0.026, 0.46, 0.005), MWood('#6e5536', 0.9), sleeperT);
  g.add(mergeByMaterial(agulhasArch));
  addStreetLampSet(g, [
    { x: -1.45, y: 0.42, z: 1.05, kind: 'lantern', scale: 0.85, color: '#ffd990' },
    { x: 0.55, y: 0.53, z: 1.56, kind: 'bollard', scale: 0.8, color: '#ffcf7d' },
    { x: 1.25, y: 0.53, z: 1.74, kind: 'bollard', scale: 0.8, color: '#ffcf7d' },
    { x: 1.95, y: 0.53, z: 1.92, kind: 'bollard', scale: 0.8, color: '#ffcf7d' },
  ]);

  const bm = new THREE.Group();
  bm.position.set(-0.4, 4.57, 0);
  bm.userData.noShadow = true;
  bm.userData.cannotReceiveAO = true;
  bm.userData.noGroundHit = true;
  bm.userData.noPhysicsObstacle = true;
  g.add(bm);
  const bmat = createVolumetricBeamMaterial({ color: '#fff4b8', opacity: 0.26 });
  [0, Math.PI].forEach((a) => {
    const c = new THREE.Mesh(
      new THREE.ConeGeometry(0.4, 5, 16, 1, true).rotateZ(Math.PI / 2).translate(2.5, 0, 0),
      bmat
    );
    c.rotation.y = a;
    c.userData.noShadow = true;
    c.userData.cannotReceiveAO = true;
    c.userData.noGroundHit = true;
    c.userData.noPhysicsObstacle = true;
    bm.add(c);
  });
  const sweep = addLighthouseSweep(g, -0.4, 0.5, 0, 6.0, '#ffefb2');
  const spray = drift(
    g,
    50,
    '#e4f2f8',
    0.1,
    (i, t) => {
      const a = R(i * 3) * 6.28;
      const k = (t * 0.42 + R(i * 7)) % 1;
      const rad = 4.2 + k * 0.7;
      return [-0.4 + Math.cos(a) * rad, 0.15 + Math.sin(k * Math.PI) * 0.45, Math.sin(a) * rad];
    },
    0.42
  );
  const bd = birds(g, 4, 4, 6);
  g.userData.tick = (t: number) => {
    bm.rotation.y = t * 1.2;
    sweep.rotation.y = bm.rotation.y;
    spray(t);
    bd(t);
  };
  return g;
}

export function orlando(): THREE.Group {
  const g = new THREE.Group();
  const pal = ['#b85e50', '#be8655', '#c9a54b', '#458f96', '#6a7478', '#a4a798'];
  const meta = landmarkMetaByKey.get('Orlando Towers') ?? LANDMARKS[20];
  const spec = PILOT_PLINTH_SPECS['Orlando Towers'];
  const cTurf = new THREE.Color('#7f9458');
  const cGravel = new THREE.Color('#977c5a');
  const cPad = new THREE.Color('#757874');

  const plinth = buildPilotPlinth(spec, meta, orlandoGroundHeight, (x, z, _y, _slope, out) => {
    const nVal = terrainSurfaceNoise(x, z);
    const rad = Math.hypot(x, z);
    const dTower = Math.min(Math.hypot(x + 2.4, z), Math.hypot(x - 2.4, z));
    out.copy(cTurf).lerp(cGravel, smoothstep(0.45, 0.85, nVal) * 0.55);
    if (Math.abs(rad - 4.9) < 0.75) {
      out.lerp(cGravel, smoothstep(0.75, 0.35, Math.abs(rad - 4.9)) * 0.72);
    }
    if (dTower < 2.8) {
      out.lerp(cPad, smoothstep(2.8, 2.35, dTower) * 0.8);
    }
  });
  attachPilotPlinthToGroup(g, plinth);

  const T = (x: number, c1: string, c2: string) => {
    const p: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const y = (i * 6.4) / 24;
      p.push(new THREE.Vector2(1.3 + (y < 3.2 ? 1.4 : 1) * ((y - 3.2) / 3.2) ** 2, y));
    }
    const tower = new THREE.Group();
    tower.position.set(x, orlandoGroundHeight(x, 0), 0);
    tower.scale.setScalar(0.85);
    g.add(tower);
    add(
      tower,
      tint(new THREE.LatheGeometry(p, 72), (k, X, Y, Z) => {
        const q = Math.sin(Math.atan2(Z, X) * 9 + Y * 2.4) + Math.sin(Y * 5);
        k.set(q > 0.6 ? c2 : q < -0.8 ? '#f2f2f2' : c1);
      }),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        ...surfaceDetail('plaster', 0.015),
        side: THREE.DoubleSide,
      })
    );
    add(
      tower,
      new THREE.TorusGeometry(2.7, 0.032, 6, 64).rotateX(Math.PI / 2),
      MStone('#8c8b81', 0.9),
      0,
      0.025,
      0
    );
  };
  T(-2.4, '#a4a798', '#6a7478');
  T(2.4, '#a4a798', '#6a7478');

  // Soweto colorful perimeter homes grounded strictly outside the ring road (r >= 5.75)
  const houseBodyT: InstanceTransform[] = [];
  const houseCols: THREE.ColorRepresentation[] = [];
  const houseRoofT: InstanceTransform[] = [];
  for (let i = 0; i < 16; i++) {
    const a = i * 0.4;
    const r = 5.8 + R(i) * 0.9;
    const x = r * Math.cos(a);
    const z = r * Math.sin(a);
    const gy = orlandoGroundHeight(x, z);
    houseBodyT.push({ x, y: gy + 0.225, z, ry: -a });
    houseCols.push(pal[i % 6]);
    houseRoofT.push({ x, y: gy + 0.45, z, ry: -a });
  }
  instancedMeshes(g, CB(0.7, 0.45, 0.55, 0.02), MPlaster('#ffffff', 0.78), houseBodyT, houseCols);
  instancedMeshes(g, gableRoofGeo(0.72, 0.56, 0.18, 0.04), M('#6a7478', 0.45, 0.55), houseRoofT);
  const jp = add(g, new THREE.SphereGeometry(0.09, 10, 8), M('#ff3b3b', 0.4), 0, 5.1, 0);
  const cd = add(g, B(0.022, 1, 0.022), M('#222'), 0, 5.1, 0);
  const bd = birds(g, 4, 3.5, 7.5);
  add(
    g,
    new THREE.RingGeometry(4.6, 5.2, 64).rotateX(-Math.PI / 2),
    MWet('#3a3b40', 0.85, 0.15, 0.05, 'plaster'),
    0,
    0.205,
    0
  );
  // Concrete road kerbs flanking circular asphalt ring
  const kerbMat = MStone('#9e9b90', 0.88);
  add(g, new THREE.TorusGeometry(4.58, 0.032, 5, 64).rotateX(Math.PI / 2), kerbMat, 0, 0.208, 0);
  add(g, new THREE.TorusGeometry(5.22, 0.032, 5, 64).rotateX(Math.PI / 2), kerbMat, 0, 0.208, 0);

  const oc = [0, 1, 2, 3, 4].map((i) => {
    const c = car(['#b85e50', '#ddd', '#458f96', '#be8655', '#6a7478'][i], 0.58, false);
    g.add(c);
    return c;
  });
  const ocLights = attachVehicleLights(g, oc);
  g.userData.tick = (t: number, dt = 0.016) => {
    const y = 5.0 - 3.6 * Math.abs(Math.sin(t * 1.2));
    jp.position.y = y;
    cd.scale.y = 5.0 - y + 0.01;
    cd.position.y = (5.0 + y) / 2;
    bd(t);
    oc.forEach((c, i) => {
      const a = i * 1.25 + t * 0.2;
      const tx = -Math.sin(a);
      const tz = Math.cos(a);
      const lane = leftLaneOffset(tx, tz, 0.1);
      c.position.set(4.9 * Math.cos(a) + lane.x, 0.205, 4.9 * Math.sin(a) + lane.z);
      c.rotation.y = headingYaw(tx, tz);
      spinAndBounceVehicle(c, 4.9 * 0.2, t, dt, i * 1.1, -0.1);
    });
    ocLights.sync();
  };
  return g;
}

export function bourke(): THREE.Group {
  const g = new THREE.Group();
  const H: Array<[number, number, number]> = [
    [-1.5, 0.8, 0.92],
    [0.6, -0.4, 0.72],
    [2.05, 1.45, 0.56],
    [-0.2, 2.1, 0.52],
    [1.8, -1.8, 0.82],
    [-2.5, -1.4, 0.62],
    [-3.2, 1.8, 0.46],
  ];
  const sh = new THREE.Shape();
  const sw: THREE.Mesh[] = [];
  const rl = M('#4b525c', 0.45, 0.65);
  sh.absarc(0, 0, 5.6, 0, Math.PI * 2, false);
  H.forEach(([x, y, r]) => {
    const h = new THREE.Path();
    h.absarc(x, y, r, 0, Math.PI * 2, true);
    sh.holes.push(h);
  });

  // Dramatic curved mineral sandstone striations (ochre, rust-copper, cream & manganese-black)
  const cRust = new THREE.Color('#9a5436');
  const cOchre = new THREE.Color('#c9a87a');
  const cCream = new THREE.Color('#dfd5be');
  const cMn = new THREE.Color('#3d3531');
  const potGeo = tint(
    new THREE.ExtrudeGeometry(sh, {
      depth: 1.15,
      bevelEnabled: true,
      bevelSize: 0.045,
      bevelThickness: 0.045,
      bevelSegments: 2,
      curveSegments: 36,
    }).rotateX(-Math.PI / 2),
    (k, X, Y, Z) => {
      const band = Math.sin(Y * 18 + Math.sin(X * 0.9 + Z * 0.7) * 2.2);
      const streak = Math.pow(Math.max(0, Math.sin(Math.atan2(Z, X) * 6 + Y * 4)), 6);
      k.copy(band > 0.2 ? cCream : band > -0.35 ? cOchre : cRust);
      k.lerp(cMn, streak * 0.42 + (1 - Math.min(1, Y / 1.15)) * 0.25);
    }
  );
  weatherVertexColors(potGeo, { ao: 0.28, exposure: 0.12, grain: 0.06 });
  const potMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    ...surfaceDetail('stone', 0.032),
    side: THREE.DoubleSide,
  });
  potMat.userData.naturalSurface = true;
  add(g, potGeo, potMat);

  // Stepped tannin plunge pools linked by cascading riffle chutes
  const potholeWater = MWater('#55523d', 0.09, 0.25);
  H.forEach(([x, y, r], idx) => {
    const py = 0.62 + (idx % 3) * 0.08;
    add(g, new THREE.CircleGeometry(r * 0.98, 32).rotateX(-Math.PI / 2), potholeWater, x, py, -y);
    sw.push(
      add(
        g,
        new THREE.RingGeometry(r * 0.35, r * 0.9, 24, 1, 0, 2.2).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: '#dbd6c6',
          transparent: true,
          opacity: 0.46,
          side: THREE.DoubleSide,
          forceSinglePass: true,
          depthWrite: false,
        }),
        x,
        py + 0.02,
        -y
      )
    );
  });

  // Two angled steel-and-timber pedestrian footbridges across the potholes
  const addFootbridge = (cx: number, cy: number, cz: number, len: number, ry: number) => {
    const bg = new THREE.Group();
    bg.position.set(cx, cy, cz);
    bg.rotation.y = ry;
    add(bg, CB(len, 0.09, 0.6, 0.02), MWood('#7a583a', 0.82), 0, 0, 0);
    const posts: InstanceTransform[] = [];
    [-0.28, 0.28].forEach((z) => {
      add(bg, CB(len, 0.045, 0.045, 0.01), rl, 0, 0.3, z);
      for (let i = 0; i < 6; i++)
        posts.push({ x: -len * 0.46 + i * ((len * 0.92) / 5), y: 0.15, z });
    });
    instancedMeshes(bg, CB(0.045, 0.32, 0.045, 0.01), rl, posts);
    [-1, 1].forEach((s) =>
      add(
        bg,
        CB(0.2, cy + 0.1, 0.72, 0.03),
        MStone('#7a5a3c', 0.88),
        s * (len * 0.5 + 0.05),
        -cy / 2,
        0
      )
    );
    g.add(bg);
  };
  addFootbridge(0, 1.38, 0.15, 5.2, 0.12);
  addFootbridge(-0.65, 1.56, -1.65, 3.8, -0.58);
  addStreetLampSet(g, [
    {
      x: -2.55,
      y: 1.43,
      z: -0.15,
      kind: 'bollard',
      scale: 0.78,
      color: '#ffd080',
      poolRadius: 0.68,
    },
    { x: 2.55, y: 1.43, z: 0.45, kind: 'bollard', scale: 0.78, color: '#ffd080', poolRadius: 0.68 },
    { x: -2.2, y: 1.61, z: -0.5, kind: 'bollard', scale: 0.78, color: '#ffd080', poolRadius: 0.68 },
    { x: 0.9, y: 1.61, z: -2.8, kind: 'bollard', scale: 0.78, color: '#ffd080', poolRadius: 0.68 },
  ]);

  rock(g, 1.5, 2.2, 3.2, -5.4, -3, '#8f7a5e', '#c0a078', 0.14);
  rock(g, 1.2, 1.9, 2.6, 5.2, -3.6, '#8f7a5e', '#c0a078', 0.14);
  for (let i = 0; i < 7; i++) {
    const q = i * 0.9 + 0.6;
    tree(g, 6.4 * Math.cos(q), 6.4 * Math.sin(q), 0.82, i % 2 ? 1 : 2);
  }
  addWaterfallPlungeMist(g, {
    x: -1.5,
    y: 0.65,
    z: 0.8,
    bottomRadius: 0.5,
    topRadius: 1.15,
    height: 1.45,
    opacity: 0.16,
  });
  const ms = drift(g, 45, '#e8eef2', 0.08, (i, t) => [
    Math.cos(i * 2.4 + t * 0.1) * (1 + R(i) * 4),
    1 + ((R(i + 3) * 2 + t * 0.15) % 1.6),
    Math.sin(i * 2.4 + t * 0.1) * (1 + R(i) * 4),
  ]);
  g.userData.tick = (t: number) => {
    sw.forEach((o, i) => {
      o.rotation.y = t * (0.8 + i * 0.15) * (i % 2 ? 1 : -1);
    });
    ms(t);
  };
  return g;
}
