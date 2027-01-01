import { drainSteps } from './buildSteps';
import * as THREE from 'three';
import { orlandoGroundHeight } from '../../lib/plinthProfiles';
import { computeRoadBasis } from '../../lib/roadKinematics';
import { headingYaw, leftLaneOffset } from '../../lib/trafficMath';
import { registerBeacons } from '../beacons';
import {
  addTunnelPortal,
  createDetailedVehicle,
  createSculptedRoad,
  driveVehicleAlongCurve,
  spinAndBounceVehicle,
} from './roadKit';
import {
  agulhas,
  amphi,
  baobab,
  bokaap,
  boulders,
  bourke,
  bridge,
  capePoint,
  castle,
  golden,
  hole,
  holewall,
  kruger,
  orlando as orlandoBase,
  palace,
  ponte,
  rondavels,
  soccer,
  stadium,
  table,
  union,
  voortrekker,
} from './landmarksA';
import {
  add,
  animal,
  B,
  birds,
  boat,
  C,
  cableBatch,
  capeDutchGableGeo,
  catenaryTube,
  CB,
  colonialHouse,
  drift,
  elephant,
  flamingo,
  fynbos,
  G,
  gableRoofGeo,
  gondola,
  gemsbok,
  grassTufts,
  halfmensTree,
  hippo,
  instancedMeshes,
  lilyPadCluster,
  M,
  markNoGroundHit,
  MBark,
  Mc,
  mergeByMaterial,
  MCascade,
  MGlass,
  MPlaster,
  MStone,
  MT,
  MWater,
  MWet,
  MWood,
  person,
  protea,
  quiverTree,
  R,
  railing,
  rock,
  rondavel,
  scatterRocks,
  sea,
  seatedPerson,
  silverTree,
  surfaceDetail,
  tint,
  tree,
  weatherVertexColors,
  whale,
  yellowwood,
  type InstanceTransform,
} from './primitives';
import {
  addWaterfallPlungeMist,
  createVesselWake,
  createVolumetricBeamMaterial,
} from '../landmarkEffects';
import { prepareCanvasTexture } from '../shaders';
import {
  awning,
  bench as benchProp,
  bin,
  interpretiveSign,
  picnicTable,
  taxiShelter,
} from './propKit';
import { attachVehicleLights } from './vehicleLightKit';
import {
  addLighthouseSweep,
  addStreetLampSet,
  finalizedBuilder,
  corniceBand,
  doorSurround,
  facadeWindow,
  type StreetLampSpec,
} from './dioramaKit';

export function augrabies(): THREE.Group {
  return drainSteps(augrabies.steps());
}
augrabies.steps = function* () {
  const g = new THREE.Group();
  const wm = MCascade('#eef4f6', 0.88);
  const cm = MT('#edf2f6', 0.54, 0.98, 0, false);
  // #8 albedo: LANDMARK-RESEARCH 3.21 granite shadow/mid/sun — keep the silt-olive
  // water below (#747664 MWater) untouched; only the near-white rock is corrected.
  const gneissBase = '#796b60';
  const gneissTop = '#9a7660';
  add(g, B(15.2, 0.2, 15.2), MStone('#6f6055', 0.95), 0, 0.1, 0);

  // Exfoliated pink-grey biotite-gneiss ("Moon Rock") dome flanks & sheer granite slot canyon
  add(
    g,
    B(3.6, 0.08, 12.2),
    MWater('#747664', 0.1, 0.22, 1, { x: 0.65, z: 0.76, speed: 1.2 }),
    0.1,
    0.22,
    0.4
  ); // Silt-khaki Orange River slot
  rock(g, 2.2, 2.9, 4.4, -3.7, -2.5, gneissBase, gneissTop, 0.14);
  rock(g, 2.3, 3.0, 4.3, 3.8, -2.3, gneissBase, gneissTop, 0.14);
  rock(g, 1.8, 2.6, 3.4, -3.9, 1.6, gneissBase, gneissTop, 0.16);
  rock(g, 1.9, 2.7, 3.3, 3.9, 1.8, gneissBase, gneissTop, 0.16);
  rock(g, 2.6, 3.4, 4.6, 0.1, -5.6, gneissBase, gneissTop, 0.15);

  yield;
  // Exfoliated smooth Moon Rock granite whaleback domes on the dry Northern Cape rim
  for (const [dx, dz, sx, sy] of [
    [-5.2, -4.1, 1.5, 0.65],
    [5.3, -3.9, 1.4, 0.62],
    [-4.9, 4.2, 1.3, 0.55],
    [5.1, 4.0, 1.35, 0.58],
  ]) {
    const dome = add(
      g,
      new THREE.SphereGeometry(1.1, 20, 12),
      MStone('#8a725d', 0.88, 0.025),
      dx,
      0.35,
      dz
    );
    dome.scale.set(sx, sy, 1.25);
  }

  yield;
  // Broad multi-braided Orange River chute plunging into the sheer granite canyon slot
  add(g, CB(1.42, 4.9, 0.16, 0.03), wm, 0.1, 2.7, -3.95);
  add(g, CB(0.28, 3.4, 0.09, 0.02), wm, -0.88, 1.95, -3.75);
  add(g, CB(0.24, 3.0, 0.08, 0.02), wm, 0.96, 1.75, -3.72);
  add(g, new THREE.SphereGeometry(0.45, 14, 10), cm, 0.1, 5.15, -3.95).scale.set(1.55, 0.34, 0.72);

  // Wet near-black biotite-gneiss plunge apron
  const wetRock = MStone('#3d342c', 0.68, 0.025);
  (
    [
      [0.1, -3.9, 1.55],
      [-0.88, -3.7, 0.7],
      [0.96, -3.65, 0.65],
    ] as const
  ).forEach(([wx, wz, wr]) => {
    add(g, C(wr, wr * 1.12, 0.05, 28), wetRock, wx, 0.245, wz).scale.z = 0.72;
  });

  yield;
  // Winding silt-khaki Orange River flowing down the deep slot gorge
  const riverPts = [
    new THREE.Vector3(0.1, 0, -3.1),
    new THREE.Vector3(-0.35, 0, -1.4),
    new THREE.Vector3(0.4, 0, 0.6),
    new THREE.Vector3(0.1, 0, 2.8),
    new THREE.Vector3(0.75, 0, 5.5),
  ];
  const riverGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(riverPts), 64, 0.72, 10);
  riverGeo.scale(1, 0.16, 1);
  add(g, riverGeo, MWater('#747664', 0.09, 0.22, 1, { x: 0.65, z: 0.76, speed: 1.35 }), 0, 0.26, 0);
  const riverCurve = new THREE.CatmullRomCurve3(riverPts.map((p) => p.clone().setY(0.3)));

  addWaterfallPlungeMist(g, {
    x: 0.1,
    y: 0.26,
    z: -3.25,
    bottomRadius: 0.85,
    topRadius: 1.75,
    height: 2.35,
    opacity: 0.2,
  });
  const ms = Array.from({ length: 9 }, (_, i) => {
    const o = add(
      g,
      new THREE.SphereGeometry(0.5 + R(i) * 0.24, 12, 10),
      cm,
      (R(i) - 0.5) * 1.7,
      0.48 + R(i + 3) * 0.45,
      -3.25 + R(i + 5) * 0.7
    );
    o.scale.y = 0.45;
    o.userData.x = o.position.x;
    return o;
  });
  const wf = drift(g, 130, '#eef4f6', 0.1, (i, t) => {
    const u = (t * 0.9 + R(i)) % 1;
    return [(R(i + 3) - 0.5) * 1.0, 5.05 - u * 4.75, -3.9 + (R(i + 4) - 0.5) * 0.25 + u * 0.3];
  });
  const plume = drift(
    g,
    55,
    '#eef5f8',
    0.14,
    (i, t) => {
      const u = (t * 0.45 + R(i)) % 1;
      const sp = 0.25 + u * 1.1;
      return [(R(i + 3) - 0.5) * sp, 0.35 + u * 2.4, -3.2 + (R(i + 5) - 0.5) * sp];
    },
    0.5
  );
  const foam = drift(
    g,
    60,
    '#e4ebe8',
    0.09,
    (i, t) => {
      const u = (t * 0.1 + R(i)) % 1;
      const p = riverCurve.getPointAt(u);
      const a = R(i + 3) * 6.28 + t;
      const rr = R(i + 5) * 0.45;
      return [p.x + Math.cos(a) * rr, 0.31, p.z + Math.sin(a) * rr];
    },
    0.7
  );

  yield;
  // Dichotomous Northern Cape Quiver Trees on the dry gorge rim
  (
    [
      [-5.6, 0.2, -1.5, 1.05],
      [-6.2, 0.2, -3.3, 1.15],
      [5.5, 0.2, -2.3, 1.1],
      [6.3, 0.2, -0.5, 0.92],
      [-5.0, 0.2, 3.2, 0.95],
      [5.4, 0.2, 2.9, 1.0],
    ] as const
  ).forEach(([x, y, z, s], i) => quiverTree(g, x, y, z, s, i * 1.7));

  yield;
  // Cantilevered wooden gorge rim viewing deck + volumetric 3D steel-rail footbridges (ZERO lines()!)
  const plank = MWood('#9b7a54', 0.9);
  const railMat = M('#4a5058', 0.45, 0.65);
  add(g, CB(1.4, 0.08, 0.85, 0.02), plank, -2.25, 3.62, -1.65);
  cableBatch(
    g,
    [
      [
        [-2.9, 3.66, -2.02],
        [-2.9, 3.98, -2.02],
      ],
      [
        [-1.6, 3.66, -2.02],
        [-1.6, 3.98, -2.02],
      ],
      [
        [-1.6, 3.66, -1.28],
        [-1.6, 3.98, -1.28],
      ],
      [
        [-2.9, 3.98, -2.02],
        [-1.6, 3.98, -2.02],
      ],
      [
        [-1.6, 3.98, -2.02],
        [-1.6, 3.98, -1.28],
      ],
    ],
    0.022,
    railMat
  );
  yield;
  (
    [
      [0.35, 0.8, 0],
      [0.45, 3.0, 0.25],
    ] as const
  ).forEach(([bx, bz, ry]) => {
    const br = new THREE.Group();
    br.position.set(bx, 0, bz);
    br.rotation.y = ry;
    g.add(br);
    add(br, CB(1.9, 0.06, 0.48, 0.02), plank, 0, 0.46, 0);
    const segs: Array<readonly [[number, number, number], [number, number, number]]> = [];
    for (const rz of [-0.2, 0.2]) {
      segs.push([
        [-0.88, 0.84, rz],
        [0.88, 0.84, rz],
      ]);
      for (const px of [-0.88, -0.3, 0.3, 0.88])
        segs.push([
          [px, 0.48, rz],
          [px, 0.84, rz],
        ]);
    }
    cableBatch(br, segs, 0.018, railMat);
  });
  addStreetLampSet(g, [
    {
      x: -2.86,
      y: 3.66,
      z: -1.32,
      kind: 'lantern',
      scale: 0.78,
      color: '#ffd688',
      poolRadius: 0.72,
    },
    {
      x: -1.64,
      y: 3.66,
      z: -1.98,
      kind: 'lantern',
      scale: 0.78,
      color: '#ffd688',
      poolRadius: 0.72,
    },
    { x: -0.5, y: 0.49, z: 0.98, kind: 'bollard', scale: 0.72, color: '#ffd080', poolRadius: 0.6 },
    { x: 1.2, y: 0.49, z: 0.62, kind: 'bollard', scale: 0.72, color: '#ffd080', poolRadius: 0.6 },
    { x: -0.4, y: 0.49, z: 3.18, kind: 'bollard', scale: 0.72, color: '#ffd080', poolRadius: 0.6 },
    { x: 1.3, y: 0.49, z: 2.78, kind: 'bollard', scale: 0.72, color: '#ffd080', poolRadius: 0.6 },
  ]);

  const bd = birds(g, 3, 3.5, 6);
  g.userData.tick = (t: number) => {
    wf(t);
    bd(t);
    plume(t);
    foam(t);
    ms.forEach((o, i) => {
      o.position.x = (o.userData.x as number) + Math.sin(t * 0.5 + i) * 0.12;
      o.scale.y = 0.45 + 0.1 * Math.sin(t * 0.8 + i);
    });
  };
  return g;
};

export function salt(): THREE.Group {
  const g = new THREE.Group();
  const saltArch = new THREE.Group();
  const alu = M('#cfd4d8', 0.3, 0.62);
  const aluFacet = new THREE.MeshStandardMaterial({
    color: '#c9cfd4',
    roughness: 0.32,
    metalness: 0.58,
    flatShading: true,
  });
  const dk = M('#242730', 0.48, 0.58);
  const mir = M('#a5cade', 0.08, 0.94);
  const conc = MStone('#cfc9ba', 0.84);
  add(g, B(15.2, 0.2, 15.2), MStone('#a88462', 0.96), 0, 0.1, 0);
  add(saltArch, C(2.2, 2.4, 0.5, 36), conc, 0, 0.45, 0);
  add(saltArch, C(2.58, 2.72, 0.14, 36), MStone('#9e9788', 0.88), 0, 0.24, 0);
  // Service access steps up the concrete plinth
  for (let i = 0; i < 3; i++) {
    add(saltArch, CB(0.72, 0.14, 0.28, 0.015), conc, 0, 0.26 + i * 0.13, 2.52 - i * 0.22);
  }

  // Rotating faceted geodesic aluminum enclosure + 37-degree open shutter exposing 91-hex mirror & tracker truss
  const en = new THREE.Group();
  en.position.y = 0.7;
  g.add(en);
  add(en, C(1.48, 1.54, 2.25, 20), aluFacet, 0, 1.125, 0);
  // Louvre ventilation collar + instanced vertical acoustic louver fins
  add(en, C(1.52, 1.52, 0.28, 24), dk, 0, 2.25, 0);
  const louverT: InstanceTransform[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    louverT.push({ x: Math.cos(a) * 1.545, y: 2.25, z: Math.sin(a) * 1.545, ry: -a });
  }
  instancedMeshes(en, CB(0.05, 0.22, 0.09, 0.008), alu, louverT);
  // Perimeter steel catwalk collar ring
  add(en, new THREE.TorusGeometry(1.62, 0.032, 6, 36).rotateX(Math.PI / 2), dk, 0, 0.86, 0);
  // Upper rotating dome cap lifts smoothly in Inspect/Cutaway mode to reveal the 91-hex primary mirror
  const domeCap = new THREE.Group();
  domeCap.userData.explodePart = { dy: 1.55 };
  add(
    domeCap,
    new THREE.SphereGeometry(1.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    aluFacet,
    0,
    2.36,
    0
  );
  add(domeCap, C(0.26, 0.26, 0.35, 12), M('#b23a2c', 0.45), 0, 3.88, 0);
  add(domeCap, new THREE.SphereGeometry(0.075, 10, 8), G('#ff4a3a', 2.0), 0, 4.14, 0);
  en.add(domeCap);
  // Open 37-degree tilted shutter slot + widened recessed dark interior bay & aperture rim
  const bay = add(en, CB(0.98, 1.82, 0.36, 0.02), dk, 0, 2.48, 1.24);
  bay.rotation.x = -0.35;
  const shutterFlange = add(en, CB(1.06, 1.88, 0.06, 0.015), alu, 0, 2.48, 1.38);
  shutterFlange.rotation.x = -0.35;
  // 91-segment axial hexagonal primary mirror honeycomb inside the open bay
  const hexT: InstanceTransform[] = [];
  for (let row = -5; row <= 5; row++) {
    for (let col = -5; col <= 5; col++) {
      if (Math.abs(row + col) > 5) continue;
      hexT.push({
        x: (col + row * 0.5) * 0.068,
        y: 2.2 + row * 0.058,
        z: 1.44 - row * 0.02,
        rx: Math.PI / 2 - 0.35,
      });
    }
  }
  instancedMeshes(en, C(0.034, 0.034, 0.018, 6), mir, hexT);
  // Suspended steel tracker payload tripod above primary mirror (oscillates smoothly during sky tracking)
  const trackerHead = new THREE.Group();
  en.add(trackerHead);
  cableBatch(
    trackerHead,
    [
      [
        [0, 2.94, 1.16],
        [-0.36, 2.02, 1.38],
      ],
      [
        [0, 2.94, 1.16],
        [0.36, 2.02, 1.38],
      ],
      [
        [0, 2.94, 1.16],
        [0, 2.58, 1.32],
      ],
    ],
    0.018,
    M('#aeb8bd', 0.35, 0.72)
  );
  add(trackerHead, CB(0.24, 0.12, 0.24, 0.02), alu, 0, 2.97, 1.16);
  // Subtle warm instrument status LEDs inside the tracker bay
  add(trackerHead, new THREE.SphereGeometry(0.028, 8, 6), G('#6ee7ff', 1.25), -0.06, 2.94, 1.26);
  add(trackerHead, new THREE.SphereGeometry(0.028, 8, 6), G('#ffaa4a', 1.35), 0.06, 2.94, 1.26);
  // Iconic slender tall white CCAS calibration tower beside SALT + anchor piers + tensioned guy stays
  add(saltArch, C(0.56, 0.64, 0.2, 16), conc, -4.4, 0.26, -1.2);
  add(saltArch, C(0.26, 0.34, 4.85, 16), alu, -4.4, 2.65, -1.2);
  add(saltArch, C(0.44, 0.44, 0.12, 16), dk, -4.4, 5.14, -1.2);
  add(saltArch, new THREE.SphereGeometry(0.18, 12, 8), mir, -4.4, 5.32, -1.2);
  add(saltArch, new THREE.SphereGeometry(0.06, 8, 6), G('#ff3e30', 1.9), -4.4, 5.54, -1.2);
  const guyAnchors: Array<[number, number]> = [
    [-5.25, -0.45],
    [-5.25, -1.95],
    [-3.55, -1.2],
  ];
  for (const [ax, az] of guyAnchors) {
    add(saltArch, CB(0.24, 0.16, 0.24, 0.02), conc, ax, 0.24, az);
  }
  cableBatch(
    g,
    guyAnchors.map(([ax, az]) => [[-4.4, 4.15, -1.2] as const, [ax, 0.3, az] as const]),
    0.012,
    alu
  );

  // SAAO Sutherland secondary domes with concrete aprons & weather mast
  [
    [-3.4, 2.2],
    [3.5, 1.4],
    [-2.6, -3.2],
  ].forEach(([x, z]) => {
    add(saltArch, C(0.68, 0.72, 0.1, 20), conc, x, 0.22, z);
    add(saltArch, C(0.5, 0.55, 0.5, 20), alu, x, 0.45, z);
    add(
      saltArch,
      new THREE.SphereGeometry(0.55, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      alu,
      x,
      0.7,
      z
    );
    add(saltArch, CB(0.18, 0.52, 0.06, 0.01), dk, x, 0.94, z + 0.44).rotation.x = -0.32;
  });
  // Weather anemometer mast next to operations hall
  add(saltArch, C(0.024, 0.032, 1.55, 6), alu, 2.35, 0.95, -3.35);
  add(saltArch, CB(0.32, 0.025, 0.025, 0.004), dk, 2.35, 1.72, -3.35);
  g.add(mergeByMaterial(saltArch));
  colonialHouse(g, {
    x: 3.6,
    y: 0.16,
    z: -2.8,
    w: 2.0,
    h: 0.65,
    d: 1.2,
    wall: '#d8d2c4',
    roof: '#465260',
  });
  addStreetLampSet(g, [
    {
      x: 2.75,
      y: 0.18,
      z: -2.02,
      kind: 'bollard',
      scale: 0.82,
      color: '#ff7022',
      poolRadius: 0.56,
    },
    {
      x: 4.45,
      y: 0.18,
      z: -2.02,
      kind: 'bollard',
      scale: 0.82,
      color: '#ff7022',
      poolRadius: 0.56,
    },
    { x: 2.15, y: 0.18, z: -1.35, kind: 'bollard', scale: 0.8, color: '#ff7022', poolRadius: 0.54 },
    { x: 1.4, y: 0.18, z: -0.7, kind: 'bollard', scale: 0.8, color: '#ff7022', poolRadius: 0.54 },
    { x: -2.55, y: 0.18, z: 1.85, kind: 'bollard', scale: 0.8, color: '#ff7022', poolRadius: 0.54 },
  ]);

  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.3;
    rock(
      g,
      0.5,
      0.9,
      0.9 + R(i) * 0.6,
      5.6 * Math.cos(a),
      5.6 * Math.sin(a),
      '#827c72',
      '#a59268',
      0.12
    );
  }
  const scrubT: InstanceTransform[] = [];
  for (let i = 0; i < 40; i++) {
    const a = R(i) * 6.28;
    const r = 2.8 + R(i + 9) * 4;
    scrubT.push({
      x: r * Math.cos(a),
      y: 0.25,
      z: r * Math.sin(a),
      sx: 0.45,
      sy: 0.28,
      sz: 0.45,
    });
  }
  instancedMeshes(g, new THREE.IcosahedronGeometry(0.32, 1), Mc('#73795f'), scrubT, [
    '#8a8a6a',
    '#69775f',
  ]);
  g.userData.tick = (t: number) => {
    en.rotation.y = t * 0.15;
    trackerHead.position.y = Math.sin(t * 0.28) * 0.05;
    trackerHead.rotation.x = Math.sin(t * 0.22) * 0.04;
  };
  return g;
}

export function bloukrans(): THREE.Group {
  const g = new THREE.Group();
  const cn = MStone('#aaada6', 0.76, 0.016);
  const roadMat = MWet('#646b66', 0.84, 0.15, 0.05, 'plaster');
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const bloukransArch = new THREE.Group();
  add(bloukransArch, B(15.2, 0.2, 15.2), MStone('#4b6144', 0.95), 0, 0.1, 0);
  // Deep forested V-shaped Tsitsikamma gorge floor & dark river ribbon
  add(bloukransArch, CB(1.75, 0.08, 12.6, 0.02), MWater('#3d6864', 0.09, 0.24), 0, 0.24, 0);
  [-5.25, 5.25].forEach((x) => {
    rock(g, 1.9, 2.5, 4.7, x, 0, '#4b6144', '#6f7f56', 0.11);
    rock(g, 1.5, 2.1, 4.0, x * 1.05, -3.8, '#4b6144', '#6f7f56', 0.11);
    rock(g, 1.5, 2.1, 3.6, x * 1.05, 3.8, '#4b6144', '#6f7f56', 0.11);
  });

  // Twin parallel parabolic concrete arch ribs + spandrel piers
  [-0.26, 0.26].forEach((zOff) => {
    const pt: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const x = -3.1 + i * (6.2 / 24);
      pt.push(V(x, 2.35 + 1.65 * (1 - (x / 3.1) ** 2), zOff));
    }
    add(bloukransArch, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pt), 48, 0.15, 8), cn);
  });
  for (let i = -2; i <= 2; i++) {
    const x = i * 1.2;
    const y = 2.35 + 1.65 * (1 - (x / 3.1) ** 2);
    [-0.26, 0.26].forEach((zOff) =>
      add(bloukransArch, C(0.08, 0.1, 4.65 - y, 8), cn, x, (y + 4.65) / 2, zOff)
    );
  }
  // Reinforced concrete deck spanning cleanly into both cliff abutments
  add(bloukransArch, CB(12.4, 0.2, 1.04, 0.02), roadMat, 0, 4.72, 0);
  [-5.75, 5.75].forEach((ax) => add(bloukransArch, CB(1.1, 0.45, 1.12, 0.04), cn, ax, 4.58, 0));
  [-0.46, 0.46].forEach((z) =>
    add(bloukransArch, CB(11.6, 0.22, 0.05, 0.01), M('#858d86', 0.42, 0.65), 0, 4.92, z)
  );

  // Under-deck suspended steel mesh bungee catwalk & center-crown jump gantry
  add(bloukransArch, CB(3.8, 0.04, 0.36, 0.01), M('#4f575f', 0.4, 0.72), 0, 4.18, 0);
  add(bloukransArch, CB(0.65, 0.14, 0.62, 0.02), M('#2e343a', 0.4, 0.75), 0, 4.16, 0);
  g.add(mergeByMaterial(bloukransArch));
  const catwalkSusp: Array<readonly [[number, number, number], [number, number, number]]> = [];
  for (let i = -3; i <= 3; i++) {
    for (const z of [-0.16, 0.16]) {
      catwalkSusp.push([
        [i * 0.55, 4.62, z],
        [i * 0.55, 4.18, z],
      ]);
    }
  }
  cableBatch(g, catwalkSusp, 0.014, M('#8c949c', 0.4, 0.7));
  const bloukransLamps: StreetLampSpec[] = [];
  for (const x of [-4.2, -1.4, 1.4, 4.2]) {
    bloukransLamps.push({
      x,
      y: 4.82,
      z: -0.46,
      kind: 'cobra',
      ry: -Math.PI / 2,
      scale: 0.68,
      color: '#ffbe6b',
      poolRadius: 0.88,
    });
    bloukransLamps.push({
      x,
      y: 4.82,
      z: 0.46,
      kind: 'cobra',
      ry: Math.PI / 2,
      scale: 0.68,
      color: '#ffbe6b',
      poolRadius: 0.88,
    });
  }
  bloukransLamps.push(
    {
      x: -0.45,
      y: 4.2,
      z: -0.22,
      kind: 'lantern',
      scale: 0.65,
      color: '#e2f2ff',
      poolRadius: 0.65,
    },
    { x: 0.45, y: 4.2, z: 0.22, kind: 'lantern', scale: 0.65, color: '#e2f2ff', poolRadius: 0.65 }
  );
  addStreetLampSet(g, bloukransLamps);

  for (let i = 0; i < 8; i++) {
    tree(g, (i % 2 ? 5.2 : -5.2) + (R(i) - 0.5) * 1.2, (R(i + 5) - 0.5) * 2.4, 1.1, 1, 4.6);
  }
  const jp = add(g, new THREE.SphereGeometry(0.1, 10, 8), M('#b23a2c', 0.4), 0, 4.1, 0);
  const cd = add(g, B(0.02, 1, 0.02), M('#222'), 0, 4.1, 0);
  const bd = birds(g, 3, 4, 7);
  const bridgeKinds = ['sedan', 'suv', 'bakkie', 'sedan'] as const;
  const cr = [0, 1, 2, 3].map((i) => {
    const d = i % 2 ? 1 : -1;
    const lane = leftLaneOffset(d, 0, 0.21);
    const c = createDetailedVehicle(
      bridgeKinds[i],
      ['#c33', '#fff', '#36c', '#222'][i],
      0.6,
      false
    );
    c.position.set(0, 4.82, lane.z);
    c.rotation.y = headingYaw(d, 0);
    g.add(c);
    return c;
  });
  const crLights = attachVehicleLights(g, cr);
  const mist = drift(
    g,
    45,
    '#cfd7ce',
    0.13,
    (i, t) => [
      (R(i * 3) - 0.5) * 2.2,
      0.4 + ((R(i * 5) * 2 + t * 0.2) % 2.4),
      (R(i * 7) - 0.5) * 8,
    ],
    0.42
  );
  g.userData.tick = (t: number, dt = 0.016) => {
    const y = 4.15 - 3.65 * Math.abs(Math.sin(t * 0.9));
    jp.position.y = y;
    cd.scale.y = 4.15 - y + 0.01;
    cd.position.y = (4.15 + y) / 2;
    bd(t);
    mist(t);
    cr.forEach((c, i) => {
      const d = i % 2 ? 1 : -1;
      const spd = 0.96;
      const span = 10.4;
      c.position.x = ((((t * spd * d + i * 2.6) % span) + span) % span) - span * 0.5;
      c.position.y = 4.82;
      spinAndBounceVehicle(c, spd, t, dt, i * 1.2);
    });
    crLights.sync();
  };
  return g;
}

export function pilanesberg(): THREE.Group {
  const g = new THREE.Group();
  const pr = [
    [0.01, 0.04],
    [1.85, 0.06],
    [3.1, 0.42],
    [4.1, 1.55],
    [4.85, 2.48],
    [5.45, 1.72],
    [6.35, 0.58],
    [7.55, 0.12],
  ].map((p) => new THREE.Vector2(...p));
  const ge = new THREE.LatheGeometry(pr, 80);
  const p = ge.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i);
    const Y = p.getY(i);
    const Z = p.getZ(i);
    const a = Math.atan2(Z, X);
    // Concentric eroded alkaline ring complex incised by radial drainage kloofs
    const kloof = Math.pow(Math.abs(Math.sin(a * 5 + 0.4)), 2.2) * 0.34;
    const secondary = 0.18 * Math.sin(a * 9 - 0.6);
    // Sharpen the outer crater crest and let the radial kloofs cut clearly
    // through it, so the ring complex reads at thumbnail scale.
    const rimLift = Y > 1.25 ? 0.12 * THREE.MathUtils.smoothstep(Y, 1.25, 2.2) : 0;
    p.setY(i, Y * (1 + 0.28 * Math.sin(a * 3) + secondary - kloof * 0.55) + rimLift);
  }
  p.needsUpdate = true;
  ge.computeVertexNormals();
  ge.computeBoundingBox();
  ge.computeBoundingSphere();
  const lo = new THREE.Color('#747b54');
  const mid = new THREE.Color('#5f6d4c');
  const hi = new THREE.Color('#9c775c');
  const granite = tint(ge, (k, X, Y, Z) =>
    Y < 0.6
      ? k.copy(lo).lerp(mid, Y / 0.6)
      : k
          .copy(mid)
          .lerp(hi, Math.min(1, (Y - 0.6) / 1.8))
          .multiplyScalar(0.9 + 0.1 * Math.sin(Y * 30 + Math.atan2(Z, X) * 5))
  );
  weatherVertexColors(granite, { ao: 0.28, exposure: 0.1, grain: 0.06 });
  add(
    g,
    new THREE.TorusGeometry(6.35, 0.46, 6, 64, Math.PI * 1.45).rotateX(Math.PI / 2),
    MStone('#9c775c', 0.94),
    0,
    0.2,
    0
  );
  add(
    g,
    new THREE.TorusGeometry(4.15, 0.34, 6, 48, Math.PI * 1.2).rotateX(Math.PI / 2),
    MStone('#747b54', 0.94),
    0,
    0.32,
    0
  );
  const craterMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    ...surfaceDetail('stone', 0.028),
    side: THREE.DoubleSide,
  });
  craterMat.userData.naturalSurface = true;
  add(g, granite, craterMat);

  // Irregular contoured central Mankwe Dam lake
  const lakeGeo = new THREE.CircleGeometry(1.65, 36).rotateX(-Math.PI / 2);
  const lp = lakeGeo.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i);
    const z = lp.getZ(i);
    const a = Math.atan2(z, x);
    const f = 1 + 0.18 * Math.sin(a * 3 + 0.4) + 0.09 * Math.cos(a * 5);
    lp.setXYZ(i, x * f, 0.1, z * f);
  }
  lakeGeo.computeVertexNormals();
  add(g, lakeGeo, MWater('#587670', 0.1, 0.24));

  const craterGroundY = (x: number, z: number): number => {
    const r = Math.hypot(x, z);
    const baseY = 0.06 + Math.max(0, Math.min(1, (r - 1.85) / 1.25)) * 0.36;
    const a = Math.atan2(z, x);
    const kloof = Math.pow(Math.abs(Math.sin(a * 5 + 0.4)), 2.2) * 0.34;
    const secondary = 0.18 * Math.sin(a * 9 - 0.6);
    return baseY * (1 + 0.28 * Math.sin(a * 3) + secondary - kloof * 0.55);
  };
  const an = Array.from({ length: 9 }, (_, i) => {
    const o = animal(i % 3 ? '#777664' : '#8a7f6a');
    g.add(o);
    return o;
  });
  // #11 named species: marula + yellowwood around the rest camp / Mankwe Dam
  // rim instead of the generic flat-canopy tree; the rest stay in the tree()
  // LOD batch finalized by applyDioramaUpgrade().
  for (let i = 0; i < 16; i++) {
    const q = i * 0.39;
    const x = 2.75 * Math.cos(q);
    const z = 2.75 * Math.sin(q);
    tree(g, x, z, 0.75, 2, 0.25);
  }
  // #9 low-count warm camp lanterns at the rest-camp / dam edge. No new
  // PointLights — addStreetLampSet instanced hardware + the shared photocell.
  const dd = drift(g, 40, '#c8b48a', 0.06, (i, t) => [
    Math.cos(i * 2.4 + t * 0.1) * (1 + R(i) * 5.5),
    0.6 + ((R(i + 3) * 4 + t * 0.2) % 3.5),
    Math.sin(i * 2.4 + t * 0.1) * (1 + R(i) * 5.5),
  ]);
  g.userData.tick = (t: number, dt = 0.016) => {
    an.forEach((o, i) => {
      const dir = i % 2 ? 1 : -1;
      const a = t * 0.05 * dir + i * 0.7;
      const r = 2.2 + R(i) * 0.5;
      const px = r * Math.cos(a);
      const pz = r * Math.sin(a);
      o.position.set(px, craterGroundY(px, pz) - 0.008, pz);
      o.rotation.y = -a - (dir * Math.PI) / 2;
      o.userData.animate?.(t * 0.9 + i * 0.95, dt === 0);
    });
    dd(t);
  };
  return g;
}

export function robben(): THREE.Group {
  const g = new THREE.Group();
  const wh = MPlaster('#d8d5c8', 0.72);
  const st = MStone('#aa987a', 0.85);
  const dk = M('#262a31', 0.48, 0.55);
  const red = MPlaster('#9e3a2c', 0.65);
  const rf = MPlaster('#94866c', 0.78);
  const fortMat = MStone('#aa987a', 0.9);
  sea(g, '#306a80', '#5a949a');
  // #8 albedo: low, wind-clipped scrub over buff limestone (LANDMARK-RESEARCH
  // 3.25) — the island base reads near-white in the contact sheet, so pull it
  // toward the 0.60-0.73 sRGB buff/limestone band. The lighthouse whitewash
  // (`wh`, 0.83) stays inside the deliberate physical-white window.
  add(g, C(4.1, 4.5, 0.3, 64), MStone('#a89f84', 0.95), -0.3, 0.15, 0.2);

  const robbenArch = new THREE.Group();
  // Recessed pale Limestone Quarry bench pit
  add(robbenArch, CB(2.1, 0.03, 1.42, 0.01), MStone('#8f8974', 0.96), 1.55, 0.3, 1.5);
  add(robbenArch, CB(1.9, 0.035, 1.22, 0.01), MStone('#c3bba3', 0.97), 1.55, 0.325, 1.5);
  for (let i = 0; i < 3; i++) {
    add(
      robbenArch,
      CB(1.6 - i * 0.16, 0.012, 0.035, 0.004),
      MStone('#b4ab93', 0.95),
      1.55,
      0.35,
      1.12 + i * 0.3
    );
  }

  // 1865 Robben Island Lighthouse: whitewashed masonry cylinder + bold black vertical daymark stripe + red cupola
  add(robbenArch, C(0.2, 0.3, 1.62, 20), wh, -2.2, 1.11, 0.4);
  add(robbenArch, CB(0.055, 1.62, 0.04, 0.005), dk, -2.2, 1.11, 0.63); // Bold black vertical daymark stripe
  add(robbenArch, C(0.32, 0.32, 0.08, 20), dk, -2.2, 1.94, 0.4);
  add(robbenArch, C(0.4, 0.4, 0.045, 20), wh, -2.2, 1.99, 0.4);
  const galleryPosts: InstanceTransform[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    galleryPosts.push({
      x: -2.2 + 0.38 * Math.cos(a),
      y: 2.07,
      z: 0.4 + 0.38 * Math.sin(a),
      sy: 0.16,
    });
  }
  instancedMeshes(g, C(0.018, 0.018, 0.16, 6), dk, galleryPosts);
  add(
    robbenArch,
    new THREE.TorusGeometry(0.38, 0.028, 6, 24).rotateX(Math.PI / 2),
    dk,
    -2.2,
    2.15,
    0.4
  );
  add(robbenArch, C(0.18, 0.18, 0.28, 16), G('#fff3b0', 2.4), -2.2, 2.13, 0.4);
  add(robbenArch, new THREE.ConeGeometry(0.25, 0.26, 16), red, -2.2, 2.4, 0.4); // Iconic red cupola!
  const bm = new THREE.Group();
  bm.position.set(-2.2, 2.13, 0.4);
  bm.userData.noShadow = true;
  bm.userData.cannotReceiveAO = true;
  bm.userData.noGroundHit = true;
  bm.userData.noPhysicsObstacle = true;
  g.add(bm);
  const bmat = createVolumetricBeamMaterial({ color: '#fff4b8', opacity: 0.24 });
  [0, Math.PI].forEach((a) => {
    const c = new THREE.Mesh(
      new THREE.ConeGeometry(0.3, 3.6, 16, 1, true).rotateZ(Math.PI / 2).translate(1.8, 0, 0),
      bmat
    );
    c.rotation.y = a;
    c.userData.noShadow = true;
    c.userData.cannotReceiveAO = true;
    c.userData.noGroundHit = true;
    c.userData.noPhysicsObstacle = true;
    bm.add(c);
  });
  const sweep = addLighthouseSweep(g, -2.2, 0.32, 0.4, 5.4, '#ffefb2');

  // Maximum Security Prison Compound: clean H-block cell wings + perimeter walls + watchtowers
  const fcx = 1.0;
  const hBlocks: Array<[number, number, number]> = [
    [0.2, -1.0, 1.5],
    [1.9, -1.0, 1.5],
    [0.2, 0.7, 1.5],
    [1.9, 0.7, 1.5],
  ];
  hBlocks.forEach(([bx, bz, len]) => {
    add(robbenArch, CB(len, 0.32, 0.3, 0.02), fortMat, bx, 0.47, bz);
    add(robbenArch, CB(len, 0.03, 0.42, 0.01), rf, bx, 0.65, bz);
  });
  add(robbenArch, CB(1.7, 0.32, 0.3, 0.02), fortMat, fcx + 0.9, 0.47, -2.1);
  // 5 watchtowers & perimeter courtyard fences
  [-0.6, 0.8, 2.2].forEach((bx) => {
    add(robbenArch, CB(0.2, 0.2, 0.2, 0.02), st, bx, 0.93, -2.3);
    add(robbenArch, C(0.03, 0.03, 0.9, 6), dk, bx + 0.1, 1.4, -2.3);
  });
  add(robbenArch, CB(3.8, 0.04, 0.04, 0.008), dk, fcx + 0.9, 0.75, 1.55);
  add(robbenArch, CB(3.8, 0.04, 0.04, 0.008), dk, fcx + 0.9, 0.6, 1.55);
  add(robbenArch, C(1.05, 1.05, 0.03, 20), MStone('#bdb39a', 0.95), fcx + 0.9, 0.32, -0.3);

  // Keeper's cottage (distinctly south of the lighthouse with facade details)
  add(robbenArch, CB(0.78, 0.42, 0.52, 0.025), wh, -1.2, 0.51, 1.6);
  add(robbenArch, new THREE.ConeGeometry(0.5, 0.28, 4), red, -1.2, 0.86, 1.6).rotation.y =
    Math.PI / 4;
  const keeperDetail = new THREE.Group();
  keeperDetail.position.set(-1.2, 0.51, 1.6);
  doorSurround(keeperDetail, { x: 0.18, y: -0.02, z: 0.27, width: 0.2, height: 0.3, depth: 0.08 });
  facadeWindow(keeperDetail, {
    x: -0.19,
    y: 0.02,
    z: 0.27,
    width: 0.16,
    height: 0.18,
    depth: 0.07,
  });
  g.add(mergeByMaterial(keeperDetail));

  const shoreRockT: InstanceTransform[] = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * 6.28;
    const rr = 3.7 + R(i) * 0.4;
    shoreRockT.push({
      x: -0.3 + rr * Math.cos(a),
      y: 0.2,
      z: 0.2 + rr * Math.sin(a) * 1.1,
      sx: 0.28 + R(i + 3) * 0.2,
      sy: 0.4 + R(i + 5) * 0.3,
      sz: 0.35 + R(i + 7) * 0.35,
      ry: R(i + 9) * 6.28,
    });
  }
  const offshoreT: InstanceTransform[] = [];
  for (let i = 0; i < 18; i++) {
    const a = R(i) * 6.28;
    const rr = 4.9 + R(i + 6) * 1.6;
    offshoreT.push({
      x: -0.3 + rr * Math.cos(a),
      y: 0.2,
      z: 0.2 + rr * Math.sin(a),
      sx: 0.5 + R(i + 3) * 0.4,
      sy: 0.4,
      sz: 0.5 + R(i + 5) * 0.4,
    });
  }
  scatterRocks(g, [...shoreRockT, ...offshoreT], '#79836a', '#a89a80');

  // Murray's Bay harbour stone breakwater & ferry timber jetty
  add(robbenArch, CB(2.1, 0.22, 0.45, 0.02), st, 4.1, 0.24, 1.15).rotation.y = -0.24;
  g.add(mergeByMaterial(robbenArch));
  const jetty = MWood('#8a6b47', 0.9);
  const robbenLamps: StreetLampSpec[] = [
    { x: -0.25, y: 0.3, z: 1.66, kind: 'flood', ry: Math.PI * 0.5, scale: 0.82, color: '#e6e8d4' },
    { x: 1.4, y: 0.3, z: 1.66, kind: 'flood', ry: Math.PI * 0.5, scale: 0.82, color: '#e6e8d4' },
    { x: 2.75, y: 0.3, z: 1.66, kind: 'flood', ry: Math.PI * 0.5, scale: 0.82, color: '#e6e8d4' },
    { x: -1.02, y: 0.3, z: 1.98, kind: 'lantern', scale: 0.82, color: '#ffd586' },
  ];
  const jettyPlankT: InstanceTransform[] = [];
  const jettyPileT: InstanceTransform[] = [];
  for (let i = 0; i < 12; i++) {
    const u = i / 11;
    const x = 3.2 + u * 2.3;
    const z = 1.6 + u * 0.55;
    jettyPlankT.push({ x, y: 0.34, z, ry: -0.24 });
    if (i % 3 === 0) {
      jettyPileT.push({ x: x - 0.22, y: 0.23, z });
      jettyPileT.push({ x: x + 0.22, y: 0.23, z });
    }
    if (i === 2 || i === 6 || i === 10) {
      robbenLamps.push({
        x,
        y: 0.36,
        z: z - 0.22,
        kind: 'bollard',
        scale: 0.72,
        color: '#ffd07d',
        poolRadius: 0.62,
      });
    }
  }
  instancedMeshes(g, CB(0.34, 0.05, 0.62, 0.01), jetty, jettyPlankT);
  instancedMeshes(g, C(0.05, 0.06, 0.45, 8), jetty, jettyPileT);
  addStreetLampSet(g, robbenLamps);

  // #10 human scale at Murray's Bay harbour: ferry queue silhouettes + a bin.
  person(g, 4.12, 0.37, 1.87, 0.78, -0.24);
  person(g, 4.86, 0.37, 1.99, 0.74, 2.6);
  bin(g, 3.06, 0.25, 1.36, 0.22, 0.5);

  const bushT: InstanceTransform[] = [];
  for (let i = 0; i < 30; i++) {
    const a = R(i) * 6.28;
    const r = 1.2 + R(i + 4) * 2.5;
    bushT.push({
      x: -0.3 + r * Math.cos(a),
      y: 0.35,
      z: 0.2 + r * Math.sin(a),
      sx: 0.45,
      sy: 0.28,
      sz: 0.45,
    });
  }
  const robbenBushIm = instancedMeshes(
    g,
    new THREE.IcosahedronGeometry(0.3, 1),
    Mc('#79836a'),
    bushT,
    ['#79836a', '#9a9a7a', '#6e7f5e']
  );
  if (robbenBushIm) markNoGroundHit(robbenBushIm);
  const tallT: InstanceTransform[] = [];
  for (let i = 0; i < 12; i++) {
    const a = R(i + 20) * 6.28;
    const r = 2.4 + R(i + 30) * 1.2;
    tallT.push({ x: -0.3 + r * Math.cos(a), y: 0.5, z: 0.2 + r * Math.sin(a), sy: 1.5 });
  }
  const robbenTallIm = instancedMeshes(
    g,
    new THREE.ConeGeometry(0.14, 0.5, 5),
    Mc('#6e7f5e'),
    tallT,
    ['#6e7f5e', '#8a8a6a']
  );
  if (robbenTallIm) markNoGroundHit(robbenTallIm);

  const bt = boat('#3d6fa8', 1.0);
  const btWake = createVesselWake({ length: 1.32, width: 0.6, opacity: 0.52 });
  bt.add(btWake.mesh);
  const bt2 = boat('#c8a24a', 0.7);
  g.add(bt, bt2);
  const surf = drift(
    g,
    90,
    '#e4f2f8',
    0.11,
    (i, t) => {
      const a = R(i) * 6.28;
      const k = (t * 0.25 + R(i + 3)) % 1;
      const rr = 3.7 + k * 0.7;
      return [
        -0.3 + rr * Math.cos(a),
        0.14 + Math.sin(k * Math.PI) * 0.12,
        0.2 + rr * Math.sin(a) * 1.1,
      ];
    },
    0.7
  );
  const bd = birds(g, 4, 3.5, 5);
  g.userData.tick = (t: number) => {
    bm.rotation.y = t * 1.1;
    sweep.rotation.y = bm.rotation.y;
    const btA = t * 0.24;
    const btVx = -Math.sin(btA) * 0.45;
    const btVz = Math.cos(btA) * 0.38;
    bt.position.set(
      5.45 + Math.cos(btA) * 0.45,
      0.1 + Math.sin(t * 1.2) * 0.03,
      2.55 + Math.sin(btA) * 0.38
    );
    bt.rotation.y = Math.atan2(-btVz, btVx);
    btWake.tick(t);
    bt2.position.set(4.6, 0.1 + Math.sin(t * 1.0 + 1) * 0.03, 3.45);
    bt2.rotation.y = -0.5 + Math.sin(t * 0.5) * 0.05;
    surf(t);
    bd(t);
  };
  return g;
}

export function chapman(): THREE.Group {
  const g = new THREE.Group();
  sea(g, '#2d6376', '#588d92');

  // Authentic two-tier geological unconformity: dark Cape Granite base + horizontally stratified TMG Sandstone upper cliff!
  const cliffGeo = new THREE.CylinderGeometry(2.95, 4.42, 6.0, 56, 16);
  const cp = cliffGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const X = cp.getX(i);
    const Y = cp.getY(i);
    const Z = cp.getZ(i);
    const a = Math.atan2(Z, X);
    const ledge = Y > -0.3 ? 0.05 * Math.sin(Y * 9) : 0;
    const f = 1 + 0.075 * Math.sin(a * 4 + Y * 0.35) + ledge;
    cp.setXYZ(i, X * f, Y, Z * f);
  }
  // #8 albedo: LANDMARK-RESEARCH 3.26 warm fractured Peninsula sandstone over
  // Cape Granite. Darkened below the 0.75 sRGB ceiling (the contact sheet read
  // near-white) and given thin iron-oxide bedding bands via the existing tint()
  // + weatherVertexColors() helpers — no extra geometry or draw calls.
  const cGranite = new THREE.Color('#5a5751');
  const cTMG = new THREE.Color('#a9794f');
  const cUpper = new THREE.Color('#7c766a');
  const cOxide = new THREE.Color('#8f5f3f');
  tint(cliffGeo, (k, X, Y) => {
    const h = (Y + 3.0) / 6.0;
    if (h < 0.42) k.copy(cGranite).multiplyScalar(0.92 + 0.08 * Math.sin(X * 2));
    else {
      k.copy(cTMG).lerp(cUpper, (h - 0.42) / 0.58 + 0.06 * Math.sin(Y * 14));
      const band = Math.pow(Math.max(0, Math.sin(Y * 4.6 + 0.6)), 6);
      k.lerp(cOxide, band * 0.34);
    }
  });
  weatherVertexColors(cliffGeo, { ao: 0.3, exposure: 0.12, grain: 0.06 });
  const cliffMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    ...surfaceDetail('stone', 0.032),
  });
  cliffMat.userData.naturalSurface = true;
  add(g, cliffGeo, cliffMat, 0, 3.0, -1.8);

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 40; i++) {
    const a = -1.3 + (i * 2.6) / 39;
    const y = 2.4 + 0.46 * Math.sin(i * 0.48);
    // Hug the sandstone shelf contour cleanly outside every cliff bulge
    const r = 5.18 - 0.23 * y + 0.36;
    pts.push(new THREE.Vector3(r * Math.sin(a), y, -1.8 + r * Math.cos(a)));
  }
  const cv = new THREE.CatmullRomCurve3(pts);
  const cvLen = cv.getLength();
  createSculptedRoad(g, cv, {
    segments: 108,
    halfWidth: 0.42,
    shoulderWidth: 0.06,
    crownHeight: 0.014,
    skirtDepth: 0.95,
    batter: 0.16,
    deckColor: '#4b5054',
    curbColor: '#9b917f',
    skirtColor: '#6d6456',
    centerLineColor: '#f0d68a',
    centerLineDash: [0.22, 0.24],
    guardrailSide: 'outer',
    outerOriginXZ: [0, -1.8],
    guardrailColor: '#7a8086',
    retainingPiers: true,
    pierCount: 8,
    pierBottomY: 0.14,
    pierColor: '#645b4f',
  });

  // Two masonry rockfall tunnel portals so Chapman's Peak Drive enters & exits cliff tunnels cleanly
  addTunnelPortal(g, cv.getPointAt(0.01), cv.getTangentAt(0.01), {
    stoneColor: '#6d6456',
    trimColor: '#9b917f',
    scale: 0.92,
    roadWidth: 0.72,
  });
  addTunnelPortal(g, cv.getPointAt(0.99), cv.getTangentAt(0.99).negate(), {
    stoneColor: '#6d6456',
    trimColor: '#9b917f',
    scale: 0.92,
    roadWidth: 0.72,
  });

  // Stone masonry roadside parapet & Cantilevered Half-Tunnel concrete canopy anchored into road curbs
  const canopyP = cv.getPointAt(0.38);
  const canopyT = cv.getTangentAt(0.38);
  const canopyBasis = computeRoadBasis(canopyT, 0);
  const canopyYaw = Math.atan2(-canopyT.z, canopyT.x);
  const canopySlab = add(
    g,
    CB(1.42, 0.12, 0.96, 0.02),
    MStone('#6d695f', 0.92),
    canopyP.x,
    canopyP.y + 0.76,
    canopyP.z
  );
  canopySlab.rotation.y = canopyYaw;
  canopySlab.userData.noGroundHit = true;
  canopySlab.userData.noPhysicsObstacle = true;
  for (const d of [-0.46, 0.46]) {
    const colMesh = add(
      g,
      CB(0.14, 0.76, 0.14, 0.02),
      MStone('#8c8678', 0.9),
      canopyP.x + canopyBasis.forward.x * d + canopyBasis.right.x * 0.37,
      canopyP.y + 0.38,
      canopyP.z + canopyBasis.forward.z * d + canopyBasis.right.z * 0.37
    );
    colMesh.rotation.y = canopyYaw;
  }

  // Radially offset uphill rockfall catch-fence anchored to the inner cliff curb (ZERO fixed +Z drift!)
  const fenceSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
  for (let i = 10; i <= 28; i++) {
    const ua = i / 39;
    const ub = (i + 1) / 39;
    const a = cv.getPointAt(ua);
    const b = cv.getPointAt(ub);
    const ba = computeRoadBasis(cv.getTangentAt(ua), 0);
    const bb = computeRoadBasis(cv.getTangentAt(ub), 0);
    // Negative right = inner cliff edge opposite outer guardrail
    const inOff = -0.37;
    const ax = a.x + ba.right.x * inOff;
    const az = a.z + ba.right.z * inOff;
    const bx = b.x + bb.right.x * inOff;
    const bz = b.z + bb.right.z * inOff;
    fenceSegs.push([
      [ax, a.y + 0.36, az],
      [bx, b.y + 0.36, bz],
    ]);
    fenceSegs.push([
      [ax, a.y + 0.21, az],
      [bx, b.y + 0.21, bz],
    ]);
    fenceSegs.push([
      [ax, a.y + 0.02, az],
      [ax, a.y + 0.4, az],
    ]);
  }
  cableBatch(g, fenceSegs, 0.015, M('#50565c', 0.32, 0.82));
  const chapmanLamps: StreetLampSpec[] = [
    {
      x: canopyP.x - canopyBasis.forward.x * 0.35 + canopyBasis.right.x * 0.36,
      y: canopyP.y + 0.04,
      z: canopyP.z - canopyBasis.forward.z * 0.35 + canopyBasis.right.z * 0.36,
      kind: 'lantern',
      scale: 0.72,
      color: '#ffaa4a',
      poolRadius: 0.72,
    },
    {
      x: canopyP.x + canopyBasis.forward.x * 0.35 + canopyBasis.right.x * 0.36,
      y: canopyP.y + 0.04,
      z: canopyP.z + canopyBasis.forward.z * 0.35 + canopyBasis.right.z * 0.36,
      kind: 'lantern',
      scale: 0.72,
      color: '#ffaa4a',
      poolRadius: 0.72,
    },
  ];
  for (const u of [0.16, 0.56, 0.78]) {
    const pt = cv.getPointAt(u);
    const lb = computeRoadBasis(cv.getTangentAt(u), 0);
    chapmanLamps.push({
      x: pt.x + lb.right.x * 0.36,
      y: pt.y + 0.01,
      z: pt.z + lb.right.z * 0.36,
      kind: 'bollard',
      scale: 0.74,
      color: '#ffc670',
      poolRadius: 0.66,
    });
  }
  addStreetLampSet(g, chapmanLamps);

  const chapKinds = ['sedan', 'suv', 'sedan'] as const;
  const cs = [0, 1, 2].map((i) => {
    const c = createDetailedVehicle(chapKinds[i], ['#c33', '#fff', '#36c'][i], 0.54, false);
    g.add(c);
    return c;
  });
  const csLights = attachVehicleLights(g, cs);
  add(g, C(3.05, 3.15, 0.1, 48), MStone('#74805e', 0.94), 0, 6.02, -1.8);
  // #11 named species: three hero shrubs as merged silhouettes; the rest stay
  // in one instanced bush batch so the call budget is unchanged at this site.
  for (let i = 0; i < 3; i++) {
    const a = R(i * 3) * 6.28;
    const r = 1.2 + R(i + 5) * 1.2;
    const x = r * Math.cos(a);
    const z = -1.8 + r * Math.sin(a);
    if (i === 0) silverTree(g, x, 6.12, z, 0.9, a);
    else if (i === 1) protea(g, x, 6.12, z, 0.9, a);
    else fynbos(g, x, 6.12, z, 0.9, a);
  }
  const bushT: InstanceTransform[] = [];
  for (let i = 0; i < 16; i++) {
    const a = R(i) * 6.28;
    const r = R(i + 5) * 2.5;
    bushT.push({
      x: r * Math.cos(a),
      y: 6.14,
      z: -1.8 + r * Math.sin(a),
      sx: 0.52,
      sy: 0.32,
      sz: 0.52,
    });
  }
  const chapBushIm = instancedMeshes(
    g,
    new THREE.IcosahedronGeometry(0.32, 1),
    Mc('#74805e'),
    bushT,
    ['#74805e', '#8a8260']
  );
  if (chapBushIm) markNoGroundHit(chapBushIm);
  // Intertidal Table Mountain sandstone reef scree along ocean cliff base
  const chapReef: InstanceTransform[] = [];
  for (let i = 0; i < 16; i++) {
    const a = -0.95 + (i / 15) * 1.9;
    const rad = 4.35 + R(i * 11) * 0.45;
    chapReef.push({
      x: Math.sin(a) * rad,
      y: 0.2,
      z: -1.8 + Math.cos(a) * rad,
      ry: R(i * 7) * 6.28,
      sx: 0.34 + R(i + 2) * 0.3,
      sy: 0.18 + R(i + 4) * 0.16,
      sz: 0.3 + R(i + 6) * 0.24,
    });
  }
  scatterRocks(g, chapReef, '#5f5b52', '#8e816b');
  const spray = drift(
    g,
    45,
    '#e4f2f8',
    0.1,
    (i, t) => {
      const a = -1.2 + R(i * 3) * 2.4;
      const k = (t * 0.45 + R(i * 7)) % 1;
      const rad = 4.65 + k * 0.65;
      return [Math.sin(a) * rad, 0.16 + Math.sin(k * Math.PI) * 0.5, -1.8 + Math.cos(a) * rad];
    },
    0.45
  );
  const bd = birds(g, 4, 3.5, 7);
  g.userData.tick = (t: number, dt = 0.016) => {
    cs.forEach((c, i) => {
      const d = i % 2 ? 1 : -1;
      const raw = (((t * 0.025 * d + i / 3) % 1) + 1) % 1;
      const u = 0.045 + raw * 0.91;
      driveVehicleAlongCurve(c, cv, u, {
        laneOffsetLeft: 0.155,
        deckHeightOffset: 0.007,
        dt,
        curveLength: cvLen,
        duPerSec: 0.025 * 0.91 * d,
        reverse: d < 0,
        time: t,
        phase: i * 1.4,
      });
    });
    csLights.sync();
    spray(t);
    bd(t);
  };
  return g;
}

export function isandlwana(): THREE.Group {
  const g = new THREE.Group();
  add(g, B(15.2, 0.2, 15.2), MStone('#b49f68', 0.96), 0, 0.1, 0);

  // Iconic crouched-sphinx silhouette: steep grassy lower talus topped by sheer dark grey-black dolerite caprock sloping toward the southern nek
  const sphinxGeo = new THREE.CylinderGeometry(1.2, 3.2, 4.35, 56, 16);
  const sp = sphinxGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const X = sp.getX(i);
    const Y = sp.getY(i);
    const Z = sp.getZ(i);
    const h = (Y + 2.175) / 4.35;
    // Asymmetric elongation (head peak west-left, long rocky back sloping east-right toward the nek)
    const neckSlope = X > 0.2 && h > 0.52 ? (X - 0.2) * 0.58 * h : 0;
    // The dolerite sill breaks outward as a distinct shelf above the steep talus.
    const capCliff = h > 0.62 ? 1.14 : 1.0;
    sp.setXYZ(i, X * 1.45 * capCliff, Y - neckSlope, Z * 0.72 * capCliff);
  }
  sp.needsUpdate = true;
  sphinxGeo.computeVertexNormals();
  sphinxGeo.computeBoundingBox();
  sphinxGeo.computeBoundingSphere();
  const cTalus = new THREE.Color('#878b5e');
  const cDolerite = new THREE.Color('#4c4c48');
  tint(sphinxGeo, (k, X, Y) => {
    const h = (Y + 2.175) / 4.35;
    k.copy(cTalus).lerp(cDolerite, THREE.MathUtils.smoothstep(h, 0.56, 0.68));
    if (h > 0.62) k.multiplyScalar(0.92 + 0.08 * Math.sin(X * 6));
  });
  weatherVertexColors(sphinxGeo, { ao: 0.3, exposure: 0.14, grain: 0.06 });
  const sphinxMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    ...surfaceDetail('stone', 0.032),
  });
  sphinxMat.userData.naturalSurface = true;
  add(g, sphinxGeo, sphinxMat, -0.3, 2.32, -2.9);

  // Southern rocky nek ridge
  rock(g, 0.95, 1.85, 1.55, 3.6, -2.7, '#7c7560', '#96876c', 0.16);

  // Authentic low hemispherical whitewashed stone-rubble battle cairn domes along the nek & camp site
  const cairnT: InstanceTransform[] = [];
  for (let i = 0; i < 48; i++) {
    cairnT.push({
      x: -2.2 + R(i) * 7.2,
      y: 0.21,
      z: -1.4 + R(i + 9) * 3.4,
      sx: 0.9 + R(i + 4) * 0.35,
      sy: 0.52,
      sz: 0.9 + R(i + 7) * 0.35,
    });
  }
  instancedMeshes(
    g,
    new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    MStone('#dcd9cc', 0.88),
    cairnT
  );

  for (let i = 0; i < 6; i++) tree(g, (R(i + 30) - 0.5) * 9, 0.5 + R(i + 40) * 4, 0.9, 2, 0.2);

  const grassT: InstanceTransform[] = [];
  for (let i = 0; i < 55; i++) {
    const a = R(i + 50) * 6.28;
    const r = 1 + R(i + 60) * 5.5;
    grassT.push({
      x: r * Math.cos(a),
      y: 0.2,
      z: r * Math.sin(a) + 1,
      ry: R(i * 3) * 6.28,
      sy: 1.35,
    });
  }
  grassTufts(g, grassT, ['#858f64', '#b49f68', '#988366']);

  g.userData.tick = drift(g, 60, '#e0c890', 0.08, (i, t) => [
    R(i) * 10 - 5 + Math.sin(t * 0.3 + i) * 0.4,
    0.4 + ((R(i + 3) * 2 + t * 0.25) % 2),
    R(i + 5) * 8 - 3 + Math.cos(t * 0.2 + i) * 0.3,
  ]);
  return g;
}

export function gariep(): THREE.Group {
  const g = new THREE.Group();
  // #8 albedo: weathered grey/tan concrete (LANDMARK-RESEARCH 3.28). The wall
  // reads near-white in the contact sheet, so drop it to the research mid/stain
  // band while keeping the crest and spillway foams as deliberate whites.
  const cn = MStone('#929388', 0.82, 0.016);
  const wm = MCascade('#dfe5e2', 0.86);
  add(g, B(15.2, 0.2, 15.2), MStone('#a0805f', 0.96), 0, 0.1, 0);
  add(g, B(10.8, 1.34, 5.6), MStone('#8c8d83', 0.96), 0, 0.87, -3.3);
  add(g, CB(10.2, 0.1, 5.4, 0.02), MWater('#547e8c', 0.09, 0.24), 0, 1.6, -3.3);
  add(g, CB(3.4, 0.06, 5.2, 0.02), MWater('#547e8c', 0.09, 0.24), 0, 0.24, 3.4);

  // Central double-curvature concrete arch + flanking straight concrete gravity wing walls
  const wallMat = MStone('#8c8d83', 0.82, 0.045, 0.02, THREE.DoubleSide);
  add(g, C(4.2, 4.4, 1.68, 48, 1, true, Math.PI * 0.72, Math.PI * 0.56), wallMat, 0, 1.0, 3.9);
  add(g, C(4.32, 4.32, 0.14, 48, 1, false, Math.PI * 0.72, Math.PI * 0.56), cn, 0, 1.88, 3.9);
  for (const s of [-1, 1]) {
    const wing = add(g, CB(2.35, 1.7, 0.42, 0.02), wallMat, s * 4.35, 1.05, 0.95);
    wing.rotation.y = s * 0.24;
    // Toothed Roberts splitter flood spillway chutes on BOTH wings!
    for (let k = 0; k < 3; k++) {
      const gx = s * (3.65 + k * 0.58);
      add(
        g,
        CB(0.36, 1.05, 0.16, 0.02),
        M('#6c7476', 0.45, 0.65),
        gx,
        1.38,
        1.15 - k * 0.12
      ).rotation.y = s * 0.24;
      add(g, CB(0.28, 1.15, 0.08, 0.02), wm, gx, 0.92, 1.24 - k * 0.12).rotation.y = s * 0.24;
    }
  }
  // Central floodgates + upstream cylindrical concrete intake control tower
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * 0.88 + (i / 3) * (Math.PI * 0.24);
    const sx = Math.sin(a) * 4.28;
    const sz = 3.9 + Math.cos(a) * 4.28;
    const gate = add(g, CB(0.5, 1.0, 0.16, 0.02), M('#6c7476', 0.45, 0.65), sx, 1.38, sz);
    gate.rotation.y = a;
    add(g, CB(0.3, 1.15, 0.08, 0.02), wm, sx, 0.96, sz + 0.12).rotation.y = a;
  }
  add(g, C(0.28, 0.34, 1.85, 16), cn, -1.6, 1.02, -1.15);
  add(g, C(0.38, 0.38, 0.12, 16), M('#4b5258', 0.82, 0.06), -1.6, 2.0, -1.15);
  add(g, CB(0.14, 0.06, 0.95, 0.01), cn, -1.6, 1.92, -0.68);
  const gariepLamps: StreetLampSpec[] = [];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * 0.76 + (i / 5) * (Math.PI * 0.48);
    gariepLamps.push({
      x: Math.sin(a) * 4.28,
      y: 1.95,
      z: 3.9 + Math.cos(a) * 4.28,
      kind: 'cobra',
      ry: a - Math.PI / 2,
      scale: 0.78,
      color: '#ffc36a',
      poolRadius: 0.95,
    });
  }
  gariepLamps.push(
    { x: -3.95, y: 1.9, z: 1.06, kind: 'bollard', scale: 0.82, color: '#ffd07d' },
    { x: 3.95, y: 1.9, z: 1.06, kind: 'bollard', scale: 0.82, color: '#ffd07d' }
  );
  addStreetLampSet(g, gariepLamps);

  rock(g, 1.6, 2.4, 3.1, -5.6, -1.2, '#8d7654', '#a0805f', 0.14);
  rock(g, 1.8, 2.6, 3.4, 5.6, -0.8, '#8d7654', '#a0805f', 0.14);
  for (let i = 0; i < 6; i++) tree(g, -3 + i * 1.2, 5.2 + R(i), 0.9, 2, 0.2);
  addWaterfallPlungeMist(g, {
    x: 0,
    y: 0.24,
    z: 0.65,
    bottomRadius: 1.05,
    topRadius: 2.1,
    height: 1.75,
    opacity: 0.17,
  });
  const bd = birds(g, 3, 3.2, 6);
  const mist = drift(g, 110, '#dde4e2', 0.1, (i, t) => {
    const u = (t * 0.8 + R(i)) % 1;
    const k = i % 6;
    return [-2.4 + k * 0.95 + (R(i + 3) - 0.5) * 0.3, 1.55 - u * 1.35, 0.15 + u * 1.1];
  });
  g.userData.tick = (t: number) => {
    mist(t);
    bd(t);
  };
  return g;
}

export function maropeng(): THREE.Group {
  const g = new THREE.Group();
  const gr = MStone('#7b8252', 0.94);
  const corten = M('#8c4a32', 0.62, 0.42);
  const bn = M('#d4ccb8', 0.58);
  const cs = MWet('#aaa394', 0.84, 0.18, 0.04, 'stone');
  add(g, B(15.2, 0.2, 15.2), MStone('#aca57c', 0.96), 0, 0.1, 0);

  // Iconic Tumulus Mound cleanly sliced at the south face to expose recessed Corten & dark glass entrance!
  add(
    g,
    new THREE.SphereGeometry(3.2, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2),
    gr,
    0,
    0.2,
    -0.55
  ).scale.set(1, 0.46, 0.95);
  add(g, C(0.52, 0.52, 0.05, 24), MGlass('#2b3b44', 0.85, 0.1), 0, 1.66, -0.55);
  // Corten rust-steel & recessed glass front portal slice + reflecting water pool + timber bridge
  add(g, CB(3.35, 1.05, 0.45, 0.04), corten, 0, 0.72, 1.65);
  add(g, CB(2.85, 0.78, 0.48, 0.02), MGlass('#1a2830', 0.85, 0.08), 0, 0.66, 1.68);
  add(g, CB(2.8, 0.06, 1.45, 0.015), MWater('#4d7076', 0.08, 0.24), 0, 0.23, 2.75);
  add(g, CB(0.72, 0.08, 1.65, 0.02), MWood('#856846', 0.86), 0, 0.3, 2.75);
  // Stylized Mrs Ples cranium monument plinth
  add(g, CB(0.52, 0.36, 0.52, 0.03), cs, 1.65, 0.4, 3.6);
  add(g, new THREE.SphereGeometry(0.15, 16, 12), bn, 1.65, 0.74, 3.6).scale.set(1, 0.9, 1.12);

  // Sunken pale-dolomite Sterkfontein Sinkhole Cave + 3D timber/steel walkway + "Beetle" tubular shelter canopy
  add(g, C(1.18, 1.32, 0.22, 24), MStone('#aca592', 0.95), -4.15, 0.16, 1.05);
  add(g, C(0.95, 0.95, 0.12, 20), MStone('#3b3228', 0.96), -4.15, 0.18, 1.05);
  add(g, CB(2.35, 0.06, 0.38, 0.015), MWood('#8a6c49', 0.88), -4.15, 0.34, 1.05).rotation.y = 0.22;
  const digSteel = M('#7a8288', 0.42, 0.68);
  for (const offset of [-0.72, 0, 0.72]) {
    const cx = -4.15 + offset * 0.96;
    const cz = 1.05 - offset * 0.22;
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx - 0.18, 0.2, cz + 0.92),
      new THREE.Vector3(cx - 0.1, 1.18, cz + 0.54),
      new THREE.Vector3(cx, 1.44, cz),
      new THREE.Vector3(cx + 0.1, 1.18, cz - 0.54),
      new THREE.Vector3(cx + 0.18, 0.2, cz - 0.92),
    ]);
    add(g, new THREE.TubeGeometry(ribCurve, 14, 0.022, 6, false), digSteel);
  }
  const archShape = new THREE.Shape();
  const a0 = Math.PI / 2 - 0.95;
  const a1 = Math.PI / 2 + 0.95;
  archShape.absarc(0, 0, 0.955, a0, a1, false);
  archShape.absarc(0, 0, 0.925, a1, a0, true);
  archShape.closePath();
  const canopyGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: 1.66,
    bevelEnabled: false,
    curveSegments: 14,
  });
  canopyGeo.translate(0, 0, -0.83);
  const canopyRoof = add(g, canopyGeo, MGlass('#9db6c4', 0.35, 0.05), -4.15, 0.5, 1.05);
  canopyRoof.rotation.y = 0.22 - Math.PI / 2;
  cableBatch(
    g,
    [
      [
        [-5.2, 0.36, 1.28],
        [-5.2, 0.62, 1.28],
      ],
      [
        [-4.15, 0.36, 1.05],
        [-4.15, 0.62, 1.05],
      ],
      [
        [-3.1, 0.36, 0.82],
        [-3.1, 0.62, 0.82],
      ],
      [
        [-5.2, 0.62, 1.28],
        [-3.1, 0.62, 0.82],
      ],
    ],
    0.015,
    corten
  );

  // Maropeng architectural standing concrete fins
  const finT = Array.from({ length: 6 }, (_, i) => ({
    x: -3.2 + i * 0.7,
    y: 0.7,
    z: -1.6 + (i % 2) * 0.3,
    sy: 0.9 + (i % 3) * 0.25,
  }));
  instancedMeshes(g, CB(0.09, 1, 0.32, 0.02), M('#79786e', 0.9), finT);
  addStreetLampSet(g, [
    {
      x: -1.45,
      y: 0.22,
      z: 2.05,
      kind: 'uplight',
      scale: 0.95,
      color: '#ffb96e',
      coneHeight: 1.55,
      coneRadius: 0.56,
    },
    {
      x: 1.45,
      y: 0.22,
      z: 2.05,
      kind: 'uplight',
      scale: 0.95,
      color: '#ffb96e',
      coneHeight: 1.55,
      coneRadius: 0.56,
    },
    {
      x: -0.42,
      y: 0.34,
      z: 3.45,
      kind: 'bollard',
      scale: 0.82,
      color: '#ffd480',
      poolRadius: 0.72,
    },
    { x: 0.42, y: 0.34, z: 3.45, kind: 'bollard', scale: 0.82, color: '#ffd480', poolRadius: 0.72 },
    {
      x: -3.25,
      y: 0.37,
      z: 0.85,
      kind: 'lantern',
      scale: 0.78,
      color: '#ffd280',
      poolRadius: 0.72,
    },
  ]);
  for (let i = 0; i < 7; i++) tree(g, -5.5 + i * 1.9, -5, 1, 2, 0.2);
  g.userData.tick = drift(g, 50, '#e0c890', 0.07, (i, t) => [
    R(i) * 10 - 5 + Math.sin(t * 0.3 + i) * 0.4,
    0.4 + ((R(i + 3) * 2 + t * 0.25) % 2),
    R(i + 5) * 8 - 4,
  ]);
  return g;
}

export function mapungubwe(): THREE.Group {
  const g = new THREE.Group();
  add(g, B(15.2, 0.2, 15.2), MStone('#b29654', 0.96), 0, 0.1, 0);

  // Authentic ~30m boat-shaped cliff-rimmed sandstone plateau (h ≈ 1.15) with Western Ascent cleft!
  const mesaGeo = new THREE.CylinderGeometry(3.15, 3.4, 1.12, 64, 10);
  const mp = mesaGeo.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const X = mp.getX(i);
    const Y = mp.getY(i);
    const Z = mp.getZ(i);
    const facing = Math.max(0, Math.cos(Math.atan2(Z, X)));
    const cleft = X < -1.8 && Math.abs(Z) < 0.65 ? 0.35 : 0; // Western Ascent rock cleft
    const notch = Math.abs(Y + 0.15) < 0.28 ? Math.pow(facing, 10) * 0.28 : 0;
    const f = 1 - notch - cleft;
    mp.setXYZ(i, X * f * 1.24, Y, Z * f * 0.56); // Distinctly boat-shaped elongated sandstone ridge
  }
  tint(mesaGeo, (k, X, Y) => {
    k.set(Math.floor((Y + 0.6) * 4.5) % 2 ? '#b88f64' : '#c6ab82');
    if (X < -2.1) k.multiplyScalar(0.75);
  });
  weatherVertexColors(mesaGeo, { ao: 0.28, exposure: 0.12, grain: 0.06 });
  const mesaMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    ...surfaceDetail('stone', 0.03),
    side: THREE.DoubleSide,
  });
  mesaMat.userData.naturalSurface = true;
  add(g, mesaGeo, mesaMat, -0.4, 0.76, -0.6);
  add(g, C(3.85, 3.85, 0.09, 48), MStone('#c6ab82', 0.95), -0.4, 1.35, -0.6).scale.set(1, 1, 0.56);

  // Summit dry-stone royal palace terrace walls & tiny Western Ascent rock-cut steps
  add(g, CB(2.6, 0.16, 0.12, 0.02), MStone('#8e7a5a', 0.94), -0.35, 1.46, -0.6);
  add(g, CB(1.6, 0.14, 0.1, 0.02), MStone('#8e7a5a', 0.94), 0.15, 1.45, -0.25);
  for (let i = 0; i < 6; i++) {
    add(
      g,
      CB(0.22, 0.08, 0.36, 0.01),
      MStone('#9e8768', 0.94),
      -4.5 + i * 0.24,
      0.28 + i * 0.18,
      -0.6
    );
  }

  // Sandy braided Limpopo–Shashe riverbed winding below the hill (NO giant golden rhino!)
  const cv = new THREE.CatmullRomCurve3(
    [
      [-7, 0.5, 2.2],
      [-3, 0.5, 3.5],
      [1, 0.5, 4.0],
      [4, 0.5, 2.5],
      [7, 0.5, 3.1],
    ].map((p) => new THREE.Vector3(...p))
  );
  add(g, new THREE.TubeGeometry(cv, 60, 0.38, 8), MWater('#748783', 0.09, 0.24)).scale.y = 0.35;

  // Lowveld baobab & umbrella thorn acacias
  [
    [-4.5, 1.2, 1.2],
    [4.1, -0.5, 1.0],
    [2.8, 2.0, 0.8],
  ].forEach(([x, z, s]) => {
    add(g, C(0.22 * s, 0.32 * s, 1.1 * s, 14), MBark('#8c8171', 0.95), x, 0.2 + 0.55 * s, z);
    for (let k = 0; k < 3; k++) {
      add(
        g,
        new THREE.IcosahedronGeometry(0.28 * s, 1),
        Mc(k % 2 ? '#737d50' : '#8a8a68'),
        x + (k - 1) * 0.25 * s,
        1.35 * s + 0.2 + k * 0.05,
        z
      );
    }
  });
  for (let i = 0; i < 4; i++) tree(g, -5 + i * 3, -4.4, 1, 2, 0.2);

  // #9 warm trail bollards marking the Western Ascent rock-cut steps.
  addStreetLampSet(
    g,
    [
      {
        x: -4.5,
        y: 0.3,
        z: -0.28,
        kind: 'bollard',
        scale: 0.72,
        color: '#ffcf7c',
        poolRadius: 0.6,
      },
      {
        x: -4.02,
        y: 0.66,
        z: -0.3,
        kind: 'bollard',
        scale: 0.72,
        color: '#ffcf7c',
        poolRadius: 0.6,
      },
      {
        x: -3.54,
        y: 1.02,
        z: -0.32,
        kind: 'bollard',
        scale: 0.72,
        color: '#ffcf7c',
        poolRadius: 0.6,
      },
    ],
    { anchors: false }
  );

  // Subtle golden royal heritage shimmer above summit plateau
  const sp = drift(g, 16, '#ffd86a', 0.08, (i, t) => [
    -0.4 + Math.sin(t * 1.4 + i) * 1.4,
    1.55 + Math.cos(t * 1.2 + i) * 0.14,
    -0.6 + Math.cos(t * 0.9 + i) * 0.55,
  ]);
  g.userData.tick = (t: number) => {
    sp(t);
  };
  return g;
}

export function kgalagadi(): THREE.Group {
  const g = new THREE.Group();
  // Broad sunken pale calcareous dry Nossob riverbed + asymmetric sharp-crested red iron-oxide linear dunes
  const hf = (x: number, y: number) => {
    const riverbed = 1 - Math.exp(-Math.pow((x - Math.sin(y * 0.35) * 1.1) / 1.85, 2));
    const phase = x * 0.95 + Math.sin(y * 0.42) * 1.5;
    // Sharp asymmetric dune crest: gentle windward rise, steep slip-face drop
    const tri = Math.pow(0.5 + 0.5 * Math.sin(phase + 0.25 * Math.sin(phase)), 1.45);
    return 0.14 + riverbed * (0.72 * tri + 0.14 * Math.sin(x * 0.38 - y * 0.6));
  };
  const rg = new THREE.RingGeometry(0.01, 7.6, 120, 46);
  const p = rg.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, hf(p.getX(i), p.getY(i)));
  rg.rotateX(-Math.PI / 2);
  const windward = new THREE.Color('#a65036');
  const slipface = new THREE.Color('#6e3222');
  const crest = new THREE.Color('#be6b44');
  const calcrete = new THREE.Color('#cfc6ae');
  const duneGeo = tint(rg, (k, X, Y, Z) => {
    const riverbed = Math.exp(-Math.pow((X - Math.sin(-Z * 0.35) * 1.1) / 1.75, 2));
    const slope = Math.cos(X * 0.95 + Math.sin(-Z * 0.42) * 1.5);
    k.copy(slope > 0 ? windward : slipface).lerp(crest, Math.max(0, Y - 0.52) * 0.85);
    k.lerp(calcrete, riverbed * 0.92);
  });
  const duneMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    ...surfaceDetail('stone', 0.018),
  });
  duneMat.userData.naturalSurface = true;
  add(g, duneGeo, duneMat);

  [
    [-0.2, 1.4],
    [0.6, -2.2],
    [-0.9, -4.1],
    [3.8, 2.4],
  ].forEach(([x, z]) => {
    tree(g, x, z, 1, 2, hf(x, -z));
    add(
      g,
      new THREE.IcosahedronGeometry(0.38, 1),
      Mc('#858764'),
      x + 0.48,
      hf(x, -z) + 0.16,
      z - 0.38
    );
  });

  // Articulated Gemsbok herd grounded cleanly along the pale calcrete riverbed & red dune flanks
  const kgalagadiHerd = (
    [
      [0.12, -0.28, 0.72, 0.45],
      [0.85, 0.42, 0.68, -0.85],
      [-0.48, 0.95, 0.6, 1.15],
    ] as const
  ).map(([gx, gz, sc, ry]) => gemsbok(g, gx, hf(gx, -gz) - 0.006, gz, sc, ry));

  const sn = drift(g, 80, '#e6a870', 0.08, (i, t) => [
    ((((R(i) * 14 - 7 + t * 0.8) % 14) + 14) % 14) - 7,
    0.5 + R(i + 3) * 1.2,
    R(i + 5) * 12 - 6,
  ]);
  g.userData.tick = (t: number, dt = 0.016) => {
    sn(t);
    kgalagadiHerd.forEach((gm, i) => {
      gm.userData.animate?.(t * 0.85 + i * 1.35, dt === 0);
    });
  };
  return g;
}

export function storms(): THREE.Group {
  const g = new THREE.Group();
  const timber = MWood('#7e6547', 0.88);
  const steelMat = M('#7c858b', 0.42, 0.72);
  // Amber-tannin river mouth meeting cold emerald ocean swell
  sea(g, '#2e5d63', '#52807a');
  [-4.65, 4.65].forEach((x) => {
    rock(g, 1.9, 2.6, 3.65, x, 0, '#4b4e52', '#7d7768', 0.13);
    rock(g, 1.5, 2.1, 2.85, x * 1.1, -3.6, '#4b4e52', '#7d7768', 0.13);
    rock(g, 1.5, 2.1, 2.45, x * 1.1, 3.4, '#4b4e52', '#7d7768', 0.13);
  });

  // Volumetric gapped timber suspension planks + A-frame steel towers + parabolic suspension cables (ZERO lines()!)
  const plankT: InstanceTransform[] = [];
  for (let i = 0; i < 24; i++) {
    const x = -2.53 + i * (5.06 / 23);
    plankT.push({ x, y: 1.52, z: 0 });
  }
  instancedMeshes(g, CB(0.16, 0.07, 0.44, 0.015), timber, plankT);
  [-2.6, 2.6].forEach((x) => {
    cableBatch(
      g,
      [
        [
          [x, 1.48, -0.22],
          [x, 2.68, -0.14],
        ],
        [
          [x, 1.48, 0.22],
          [x, 2.68, 0.14],
        ],
        [
          [x, 2.66, -0.18],
          [x, 2.66, 0.18],
        ],
      ],
      0.045,
      M('#88483f', 0.44, 0.6)
    );
  });
  for (const z of [-0.18, 0.18]) {
    catenaryTube(g, [-2.6, 2.66, z], [2.6, 2.66, z], 0.76, 0.022, steelMat, 24, 6);
  }
  const hangerSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
  const yy = (h: number) => 2.66 - 0.76 * (1 - (h / 2.6) ** 2);
  for (let i = 1; i < 20; i++) {
    const x = -2.6 + i * 0.26;
    for (const z of [-0.18, 0.18]) {
      hangerSegs.push([
        [x, yy(x), z],
        [x, 1.54, z],
      ]);
    }
  }
  cableBatch(g, hangerSegs, 0.011, steelMat);
  addStreetLampSet(g, [
    {
      x: -2.6,
      y: 1.54,
      z: -0.26,
      kind: 'lantern',
      scale: 0.74,
      color: '#ffd080',
      poolRadius: 0.66,
    },
    { x: -2.6, y: 1.54, z: 0.26, kind: 'lantern', scale: 0.74, color: '#ffd080', poolRadius: 0.66 },
    { x: 2.6, y: 1.54, z: -0.26, kind: 'lantern', scale: 0.74, color: '#ffd080', poolRadius: 0.66 },
    { x: 2.6, y: 1.54, z: 0.26, kind: 'lantern', scale: 0.74, color: '#ffd080', poolRadius: 0.66 },
  ]);

  // #11 named species: Tsitsikamma yellowwood on the forested gorge rim;
  // remaining trees stay in the finalizeTreeBatch() LOD path.
  for (let i = 0; i < 10; i++) {
    const x = (i % 2 ? 4.6 : -4.6) + (R(i) - 0.5) * 1.2;
    const z = (R(i + 5) - 0.5) * 4;
    if (i % 3 === 0) yellowwood(g, x, 3.6, z, 1.0);
    else tree(g, x, z, 1.1, 1, 3.6);
  }
  for (let i = 0; i < 6; i++) {
    const a = R(i) * 6.28;
    const r = 3 + R(i + 7) * 1.5;
    rock(
      g,
      0.3,
      0.5,
      0.5 + R(i + 3) * 0.4,
      r * Math.cos(a),
      r * Math.sin(a) + 2.5,
      '#4b4e52',
      '#8f7e66',
      0.12
    );
  }
  const spray = drift(
    g,
    45,
    '#e4f2f8',
    0.1,
    (i, t) => {
      const k = (t * 0.5 + R(i * 4)) % 1;
      return [(R(i * 2) - 0.5) * 3.8, 0.16 + Math.sin(k * Math.PI) * 0.52, -1.5 + k * 3.0];
    },
    0.45
  );
  const bd = birds(g, 4, 3.5, 6);
  g.userData.tick = (t: number) => {
    spray(t);
    bd(t);
  };
  return g;
}

export function groot(): THREE.Group {
  const g = new THREE.Group();
  const wh = MPlaster('#e8e4da', 0.72);
  const th = MBark('#443b32', 0.94, 0.036); // Aged dark charcoal dekriet thatch
  const gn = MWood('#254c39', 0.68); // Heritage Cape Dutch forest-green shutters
  const teak = MWood('#3a281d', 0.72);
  const wn = G('#e8ca86', 0.9);
  const trim = MStone('#d8cdb4', 0.88);
  const terracotta = MPlaster('#b86e52', 0.84);

  // Gently rolling Constantia Valley loam & vineyard contours
  const hAt = (x: number, z: number) =>
    0.05 * Math.sin(x * 0.62) * Math.cos(z * 0.58) +
    0.09 * Math.max(0, (z + 3) / 9) * Math.sin(x * 0.34 + 1.1);
  const terrainGeo = new THREE.PlaneGeometry(16.2, 16.2, 32, 32).rotateX(-Math.PI / 2);
  const tp = terrainGeo.attributes.position;
  const tc = new Float32Array(tp.count * 3);
  const grassA = new THREE.Color('#74804e');
  const grassB = new THREE.Color('#5e7f38');
  const gc = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i);
    const z = tp.getZ(i);
    tp.setY(i, 0.2 + hAt(x, z));
    gc.copy(grassA).lerp(grassB, 0.5 + 0.5 * Math.sin(x * 0.8 + z * 0.6));
    tc[i * 3] = gc.r;
    tc[i * 3 + 1] = gc.g;
    tc[i * 3 + 2] = gc.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  terrainGeo.computeVertexNormals();
  const tMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0,
    ...surfaceDetail('stone', 0.015),
  });
  tMat.userData.naturalSurface = true;
  add(g, terrainGeo, tMat);

  const estateArch = new THREE.Group();
  // H-plan Cape Dutch Manor: klompje-brick red stoep, limewashed plaster wings, dark dekriet thatch
  add(estateArch, CB(3.65, 0.11, 1.56, 0.02), MStone('#9e6e58', 0.88), 0, 0.26, 0.16);
  add(estateArch, CB(1.1, 0.06, 0.45, 0.01), MStone('#9e6e58', 0.88), 0, 0.23, 1.05);
  add(estateArch, CB(3.2, 0.9, 1.2, 0.03), wh, 0, 0.68, 0);
  [-1, 1].forEach((s) => {
    add(estateArch, CB(1.0, 0.8, 1.65, 0.03), wh, s * 2.1, 0.63, -0.2);
    add(estateArch, gableRoofGeo(1.0, 1.65, 0.52, 0.08), th, s * 2.1, 1.02, -0.2);
  });
  add(estateArch, gableRoofGeo(3.2, 1.2, 0.82, 0.12), th, 0, 1.13, 0);
  add(estateArch, CB(3.38, 0.06, 0.09, 0.015), trim, 0, 1.95, 0); // Whitewashed thatch ridge cap
  // Anton Anreith Baroque central gable: pilasters, pediment & terracotta niche with bronze figure
  add(estateArch, capeDutchGableGeo(1.28, 1.04, 0.16), wh, 0, 1.13, 0.58);
  [-0.36, 0.36].forEach((px) => add(estateArch, CB(0.08, 0.66, 0.05, 0.01), trim, px, 1.46, 0.67));
  add(estateArch, CB(0.28, 0.34, 0.05, 0.015), terracotta, 0, 1.55, 0.66);
  add(estateArch, C(0.04, 0.05, 0.18, 8), M('#6f5838', 0.42, 0.65), 0, 1.54, 0.69);
  [-1.1, 0, 1.1].forEach((x) => add(estateArch, CB(0.16, 0.22, 0.12, 0.01), trim, x, 1.48, -0.36));
  [-0.85, 0.85].forEach((x) => add(estateArch, C(0.09, 0.11, 0.44, 8), wh, x, 1.55, 0));

  [-1.25, -0.85, 0.85, 1.25, -2.1, 2.1].forEach((x) => {
    add(estateArch, CB(0.24, 0.4, 0.04, 0.01), wn, x, 0.73, 0.62);
    [-1, 1].forEach((s) =>
      add(estateArch, CB(0.095, 0.4, 0.045, 0.01), gn, x + s * 0.2, 0.73, 0.625)
    );
  });
  add(estateArch, CB(0.4, 0.6, 0.04, 0.01), teak, 0, 0.53, 0.62);

  const manorFacade = new THREE.Group();
  [-1.25, -0.85, 0.85, 1.25].forEach((x) => {
    facadeWindow(manorFacade, {
      x,
      y: 0.73,
      z: 0.64,
      width: 0.3,
      height: 0.44,
      depth: 0.09,
      frame: '#3a281d',
      glass: '#26413c',
    });
  });
  [-0.6, 0.6].forEach((dx) => {
    facadeWindow(manorFacade, {
      x: -4.5 + dx,
      y: 0.72,
      z: -2.4,
      width: 0.24,
      height: 0.38,
      depth: 0.08,
      frame: '#3a281d',
      glass: '#26413c',
    });
  });
  doorSurround(manorFacade, {
    x: 0,
    y: 0.55,
    z: 0.64,
    width: 0.5,
    height: 0.7,
    depth: 0.12,
    jamb: '#d8cdb4',
    panel: '#3a281d',
  });
  corniceBand(manorFacade, {
    x: 0,
    y: 1.12,
    z: 0.62,
    width: 3.25,
    depth: 0.2,
    height: 0.1,
    color: '#d8cdb4',
  });
  g.add(mergeByMaterial(manorFacade));

  // Rear Cloete Wine Cellar set cleanly north of the driveway curve
  add(estateArch, CB(2.2, 0.1, 1.5, 0.02), MStone('#9e6e58', 0.88), -4.5, 0.3, -3.1);
  add(estateArch, CB(2.0, 0.72, 1.3, 0.03), wh, -4.5, 0.7, -3.1);
  add(estateArch, gableRoofGeo(2.0, 1.3, 0.62, 0.1), th, -4.5, 1.08, -3.1);
  add(estateArch, capeDutchGableGeo(0.95, 0.76, 0.14), wh, -4.5, 1.08, -2.43);
  add(estateArch, CB(0.55, 0.22, 0.05, 0.01), terracotta, -4.5, 1.24, -2.35);
  [-0.6, 0, 0.6].forEach((dx) => {
    add(estateArch, CB(0.18, 0.34, 0.04, 0.01), wn, -4.5 + dx, 0.72, -2.42);
    [-1, 1].forEach((s) =>
      add(estateArch, CB(0.075, 0.34, 0.04, 0.008), gn, -4.5 + dx + s * 0.15, 0.72, -2.415)
    );
  });
  g.add(mergeByMaterial(estateArch));

  // East lawn reflecting pond with stone curb
  const pondX = 4.7;
  const pondZ = 1.5;
  const pondGeo = new THREE.CircleGeometry(1.3, 48).rotateX(-Math.PI / 2);
  const pp = pondGeo.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i);
    const z = pp.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + 0.12 * Math.sin(a * 3 + 0.6) + 0.07 * Math.cos(a * 5 - 0.3);
    pp.setXYZ(i, x * k, 0.2 + hAt(pondX + x * k, pondZ + z * k), z * k);
  }
  pondGeo.computeVertexNormals();
  add(g, pondGeo, MWater('#608c88', 0.08, 0.22), pondX, 0.02, pondZ);
  add(
    g,
    new THREE.RingGeometry(1.27, 1.42, 48).rotateX(-Math.PI / 2),
    MStone('#b8a98c', 0.95),
    pondX,
    0.24,
    pondZ
  );

  // Contour-following Constantia vineyard trellises
  const vineSegs: InstanceTransform[] = [];
  const stakeT: InstanceTransform[] = [];
  for (let r = 0; r < 13; r++) {
    const zBase = 2.0 + r * 0.43;
    for (let i = 0; i < 20; i++) {
      const x = -4.7 + i * (9.4 / 19);
      const z = zBase + 0.28 * Math.sin((x + 4.7) * 0.5 + r * 0.18);
      if (Math.hypot(x - pondX, z - pondZ) < 1.45) continue;
      const y = 0.2 + hAt(x, z);
      vineSegs.push({
        x,
        y: y + 0.18,
        z,
        ry: -0.14 * Math.cos((x + 4.7) * 0.5 + r * 0.18),
      });
      if (i % 4 === 0) stakeT.push({ x, y: y + 0.16, z });
    }
  }
  instancedMeshes(g, new THREE.BoxGeometry(0.52, 0.22, 0.15), Mc('#74804e'), vineSegs, [
    '#74804e',
    '#7f9160',
    '#5e7f38',
  ]);
  instancedMeshes(g, C(0.02, 0.025, 0.36, 5), MWood('#5c442d', 0.9), stakeT);

  const drivePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    const x = -7.35 + t * 7.1;
    const z = -1.16 - 0.38 * Math.sin((Math.max(0, t - 0.28) / 0.72) * Math.PI * 0.85);
    drivePts.push(new THREE.Vector3(x, 0.215 + hAt(x, z), z));
  }
  const grootCurve = new THREE.CatmullRomCurve3(drivePts);
  const grootLen = grootCurve.getLength();
  createSculptedRoad(g, grootCurve, {
    segments: 48,
    halfWidth: 0.34,
    shoulderWidth: 0.04,
    crownHeight: 0.008,
    skirtBottomY: 0.16,
    batter: 0.08,
    deckColor: '#b8a98c',
    curbColor: '#9b8b6d',
    skirtColor: '#766c55',
    centerLineColor: false,
  });
  const grootLamps: StreetLampSpec[] = [
    { x: -0.62, y: 0.315, z: 0.88, kind: 'lantern', scale: 0.88, color: '#ffd584' },
    { x: 0.62, y: 0.315, z: 0.88, kind: 'lantern', scale: 0.88, color: '#ffd584' },
    { x: -5.22, y: 0.35, z: -2.36, kind: 'lantern', scale: 0.82, color: '#ffd584' },
    { x: -3.78, y: 0.35, z: -2.36, kind: 'lantern', scale: 0.82, color: '#ffd584' },
  ];
  for (const u of [0.26, 0.5, 0.74]) {
    const pt = grootCurve.getPointAt(u);
    const lb = computeRoadBasis(grootCurve.getTangentAt(u), 0);
    const lx = pt.x + lb.right.x * 0.4;
    const lz = pt.z + lb.right.z * 0.4;
    grootLamps.push({
      x: lx,
      y: 0.2 + hAt(lx, lz),
      z: lz,
      kind: 'victorian',
      scale: 0.86,
      color: '#ffcf7c',
    });
  }
  addStreetLampSet(g, grootLamps);

  const truck = createDetailedVehicle('suv', '#8d2f2b', 0.56, false);
  g.add(truck);
  driveVehicleAlongCurve(truck, grootCurve, 0.18, {
    laneOffsetLeft: 0.16,
    deckHeightOffset: 0.004,
    dt: 0,
  });
  const bakkie = createDetailedVehicle('bakkie', '#d8d3c4', 0.52, false);
  g.add(bakkie);
  driveVehicleAlongCurve(bakkie, grootCurve, 0.56, {
    laneOffsetLeft: 0.165,
    deckHeightOffset: 0.004,
    reverse: true,
    dt: 0,
  });
  const grootLights = attachVehicleLights(g, [truck, bakkie]);
  const picnic = picnicTable();
  picnic.position.set(3.2, 0.2 + hAt(3.2, 3.6), 3.6);
  picnic.rotation.y = -0.4;
  picnic.scale.setScalar(0.36);
  g.add(picnic);
  const tastingShade = awning(1.8);
  tastingShade.position.set(4.9, 0.2 + hAt(4.9, 4.3), 4.3);
  tastingShade.rotation.y = -0.4;
  tastingShade.scale.setScalar(0.45);
  g.add(tastingShade);
  const cellarSign = interpretiveSign('#d8a64a');
  cellarSign.position.set(2.4, 0.2 + hAt(2.4, 4.5), 4.5);
  cellarSign.rotation.y = -0.4;
  cellarSign.scale.setScalar(0.35);
  g.add(cellarSign);

  // Constantiaberg grey Table Mountain Sandstone crags
  rock(g, 2.8, 4.2, 3.4, 0.4, -6.4, '#6d7883', '#9aa7b2', 0.18);
  rock(g, 1.6, 2.4, 2.6, -3.4, -6.1, '#75808a', '#a8b3bd', 0.16);
  rock(g, 1.3, 2.0, 2.0, 3.6, -6.2, '#6f7a84', '#a2adb7', 0.16);
  rock(g, 0.7, 1.0, 1.4, -1.4, -6.6, '#8b97a1', '#b4bec6', 0.22, 2.5);
  rock(g, 0.6, 0.9, 1.2, 1.5, -6.7, '#8b97a1', '#b4bec6', 0.2, 2.7);

  [
    [-6.8, -4.6, 1.5, 1],
    [-5.1, -5.6, 1.3, 1],
    [-3.4, -5.9, 1.2, 4],
    [-1.6, -6.1, 1.1, 1],
    [1.8, -6.1, 1.2, 1],
    [3.6, -5.6, 1.3, 4],
    [5.6, -4.8, 1.4, 1],
    [6.8, -2.6, 1.3, 1],
    [-7.0, -2.5, 1.3, 1],
    [-6.9, 1.4, 1.2, 4],
    [-6.6, 4.0, 1.3, 1],
    [-5.6, 6.0, 1.2, 1],
    [6.9, 4.2, 1.2, 1],
    [5.8, 6.0, 1.1, 4],
    [4.2, 6.4, 1.2, 1],
    [2.2, 6.6, 1.1, 1],
    [-2.4, 5.9, 1.0, 4],
    [0.2, 6.5, 1.1, 1],
  ].forEach(([x, z, s, k]) => tree(g, x, z, s, k, 0.2 + hAt(x, z)));

  const tufts: InstanceTransform[] = [];
  const pebbles: InstanceTransform[] = [];
  for (let i = 0; i < 110; i++) {
    const x = -7.6 + R(i * 3 + 1) * 15.2;
    const z = -7.6 + R(i * 5 + 7) * 15.2;
    if (Math.abs(x) < 3 && Math.abs(z) < 1.6) continue;
    if (z > 1.4 && z < 7.4 && Math.abs(x) < 5.2) continue;
    if (Math.hypot(x - pondX, z - pondZ) < 1.5) continue;
    tufts.push({ x, y: 0.2 + hAt(x, z), z });
    const nearDriveOrCellar = x < 0 && z > -3.6 && z < 1.0;
    const nearFrontVisitors =
      Math.hypot(x - 1.62, z - 1.28) < 1.2 || Math.hypot(x - 3.2, z - 3.6) < 1.2;
    if (i % 4 === 0 && !nearDriveOrCellar && !nearFrontVisitors) {
      pebbles.push({ x, y: 0.2 + hAt(x, z), z, sx: 0.24, sy: 0.2, sz: 0.28 });
    }
  }
  grassTufts(g, tufts, ['#74804e', '#8d9770', '#5e7f38']);
  scatterRocks(g, pebbles, '#8c8069', '#b3a68c');

  // #10 human scale on the manor front stoep and east lawn.
  person(g, -0.95, 0.315, 0.72, 0.88, 0.35);
  person(g, 0.85, 0.315, 0.74, 0.84, 2.1);
  person(g, 1.62, 0.25 + hAt(1.62, 1.28), 1.28, 0.86, -0.6);
  bin(g, 2.95, 0.2 + hAt(2.95, 4.2), 4.2, 0.24, -0.4);

  const bd = birds(g, 5, 3.5, 6);
  g.userData.tick = (t: number, dt = 0.016) => {
    bd(t);
    const p = 0.1 + ((0.08 + t * 0.045) % 0.78);
    driveVehicleAlongCurve(truck, grootCurve, p, {
      laneOffsetLeft: 0.16,
      deckHeightOffset: 0.004,
      dt,
      curveLength: grootLen,
      duPerSec: 0.045,
      time: t,
      phase: 0,
    });
    grootLights.sync();
  };
  return g;
}

export function hermanus(): THREE.Group {
  const g = new THREE.Group();
  // Cold Walker Bay Atlantic water & pale Table Mountain Sandstone headlands
  sea(g, '#245e73', '#42828a');
  rock(g, 2.4, 3.8, 3.2, -3.6, -1.2, '#7d7a6c', '#a99b86', 0.12);
  rock(g, 1.8, 2.8, 2.4, -4.2, 2.4, '#7d7a6c', '#9e9a86', 0.12);
  add(g, C(2.3, 2.35, 0.1, 40), MStone('#848272', 0.95), -3.6, 3.22, -1.2);

  // Winding Cliff Path walkway with dry-stone masonry edge wall & timber viewing benches
  const pv: THREE.Vector3[] = [];
  for (let i = 0; i < 30; i++) {
    const a = -1.1 + i * 0.1;
    pv.push(new THREE.Vector3(-3.6 + 2.6 * Math.cos(a) * 0.6, 3.3, -1.2 + 2.6 * Math.sin(a) * 1.4));
  }
  add(
    g,
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pv), 60, 0.055, 5),
    MStone('#d8cfb8', 0.9)
  );
  const wallT: InstanceTransform[] = [];
  for (let i = 0; i < 18; i++) {
    const a = -0.9 + i * 0.13;
    wallT.push({
      x: -3.6 + 2.15 * Math.cos(a),
      y: 3.32,
      z: -1.2 + 2.15 * Math.sin(a),
      ry: -a,
    });
  }
  instancedMeshes(g, CB(0.1, 0.16, 0.28, 0.015), MStone('#928876', 0.95), wallT);
  const wood = MWood('#6f5538', 0.88);
  for (const [bx, bz, ry] of [
    [-2.05, -0.45, 0.45],
    [-2.25, 0.85, 0.25],
  ]) {
    const bench = new THREE.Group();
    bench.position.set(bx, 3.28, bz);
    bench.rotation.y = ry;
    add(bench, CB(0.16, 0.04, 0.42, 0.008), wood, 0, 0.08, 0);
    add(bench, CB(0.03, 0.1, 0.42, 0.006), wood, -0.06, 0.13, 0);
    add(bench, CB(0.04, 0.08, 0.04, 0.005), M('#2a2c30', 0.6), 0, 0.04, -0.15);
    add(bench, CB(0.04, 0.08, 0.04, 0.005), M('#2a2c30', 0.6), 0, 0.04, 0.15);
    g.add(mergeByMaterial(bench));
  }
  addStreetLampSet(g, [
    {
      x: -2.05,
      y: 3.27,
      z: -0.95,
      kind: 'bollard',
      scale: 0.74,
      color: '#ffd080',
      poolRadius: 0.62,
    },
    { x: -2.15, y: 3.27, z: 0.2, kind: 'bollard', scale: 0.74, color: '#ffd080', poolRadius: 0.62 },
    {
      x: -2.45,
      y: 3.27,
      z: 1.35,
      kind: 'bollard',
      scale: 0.74,
      color: '#ffd080',
      poolRadius: 0.62,
    },
  ]);

  // Coastal fynbos & milkwood scrub along cliff crest
  const bushT: InstanceTransform[] = [];
  for (let i = 0; i < 16; i++) {
    const a = R(i) * 6.28;
    const r = R(i + 3) * 1.9;
    bushT.push({
      x: -3.6 + r * Math.cos(a),
      y: 3.35,
      z: -1.2 + r * Math.sin(a),
      sx: 0.5,
      sy: 0.3,
      sz: 0.5,
    });
  }
  instancedMeshes(g, new THREE.IcosahedronGeometry(0.32, 1), Mc('#7a825c'), bushT, [
    '#7a825c',
    '#8f966f',
    '#5e6e48',
  ]);

  // Submerged swaying Ecklonia kelp forest in the shallow rocky cove
  const kelpStipes: InstanceTransform[] = [];
  for (let i = 0; i < 24; i++) {
    const x = -1.6 + R(i * 3) * 2.4;
    const z = -2.2 + R(i * 7) * 4.4;
    kelpStipes.push({
      x,
      y: 0.07,
      z,
      rx: (R(i) - 0.5) * 0.4,
      ry: R(i * 5) * 6.28,
      rz: (R(i + 2) - 0.5) * 0.4,
    });
  }
  instancedMeshes(g, new THREE.ConeGeometry(0.045, 0.34, 5), Mc('#566134'), kelpStipes, [
    '#566134',
    '#6b703a',
  ]);

  // Two signature whales carry the blow spray and breach cycle. The season-
  // gated pod, including the former cove whale, lives in the wildlife layer.
  const wa = whale(1);
  const wb = whale(1.15);
  g.add(wa, wb);
  const rg = add(
    g,
    new THREE.RingGeometry(0.2, 0.26, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#eaf8ff',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
    }),
    2.9,
    0.14,
    -0.4
  );

  // Characteristic V-shaped dual blowhole spray plume
  const blow = drift(
    g,
    36,
    '#eef9ff',
    0.11,
    (i, t) => {
      const k = (t * 0.65 + R(i * 4)) % 1;
      const side = i % 2 === 0 ? 1 : -1;
      const yaw = wa.rotation.y + side * 0.38;
      const fwdX = Math.cos(wa.rotation.y) * 0.42;
      const fwdZ = -Math.sin(wa.rotation.y) * 0.42;
      return [
        wa.position.x + fwdX + Math.sin(yaw) * side * k * 0.48 + (R(i) - 0.5) * 0.08,
        0.18 + Math.sin(k * Math.PI) * 1.15,
        wa.position.z + fwdZ + Math.cos(yaw) * side * k * 0.48 + (R(i + 2) - 0.5) * 0.08,
      ];
    },
    0.58
  );
  const bd = birds(g, 4, 3.4, 6);

  // The seasonal whale pod is supplied by the shared wildlife layer.
  const viewSign = interpretiveSign('#d8a64a');
  viewSign.position.set(3.8, 0.22, -3.4);
  viewSign.rotation.y = -0.5;
  viewSign.scale.setScalar(0.38);
  g.add(viewSign);
  const viewBench = benchProp();
  viewBench.position.set(4.55, 0.22, -2.75);
  viewBench.rotation.y = -0.5;
  viewBench.scale.setScalar(0.46);
  g.add(viewBench);

  g.userData.tick = (t: number, dt = 0.016) => {
    const a = t * 0.12;
    const sn = Math.sin(a);
    const cs = Math.cos(a);
    wa.position.set(2.4 * cs + 0.4, 0.1 + Math.sin(t * 1.1) * 0.03, 2.4 * sn + 0.9);
    wa.rotation.y = -a - Math.PI / 2;
    wa.userData.animate?.(t * 1.1, dt === 0);
    const u = (t % 11) / 11;
    if (u < 0.28) {
      const v = u / 0.28;
      wb.position.set(1.4 + v * 1.5, Math.sin(Math.PI * v) * 1.9 - 0.1, -0.4);
      wb.rotation.z = Math.cos(Math.PI * v) * 0.85;
      wb.rotation.x = Math.sin(Math.PI * v * 2) * 0.42;
      wb.userData.animate?.(t * 1.4 + 1.4, dt === 0);
    } else {
      wb.position.y = -3;
    }
    const w = (u - 0.28) / 0.22;
    rg.material.opacity = w > 0 && w < 1 ? 0.65 * (1 - w) : 0;
    rg.scale.setScalar(1 + Math.max(0, w) * 28);
    blow(t);
    bd(t);
  };
  return g;
}

export function isimangaliso(): THREE.Group {
  const g = new THREE.Group();
  const wood = MWood('#7a6244', 0.88);
  const isimangalisoArch = new THREE.Group();
  add(isimangalisoArch, B(15.2, 0.2, 15.2), MStone('#cbb897', 0.95), 0, 0.1, 0);
  // Deep tea-stained olive-slate St. Lucia estuary lagoon
  add(isimangalisoArch, C(4.6, 4.6, 0.06, 64), MWater('#3f5448', 0.1, 0.24), 0, 0.22, 0.6);
  rock(g, 2.6, 4.6, 2.2, 0, -5.3, '#8e7d6c', '#cbb897', 0.12);
  rock(g, 1.8, 3.2, 1.6, -5.2, -2.4, '#8e7d6c', '#cbb897', 0.12);
  for (let i = 0; i < 8; i++) tree(g, -2 + R(i) * 4, -5.3 + (R(i + 9) - 0.5) * 2, 1, 1, 2.3);

  // Arching mangrove prop-root thickets & swaying estuary papyrus reeds
  const rootT: InstanceTransform[] = [];
  for (let i = 0; i < 36; i++) {
    const a = 0.2 + (i / 36) * Math.PI * 1.3;
    const r = 4.25 + (i % 3) * 0.14;
    rootT.push({
      x: r * Math.cos(a),
      y: 0.34,
      z: 0.6 + r * Math.sin(a),
      ry: -a,
      rz: 0.55,
    });
  }
  instancedMeshes(g, C(0.014, 0.024, 0.36, 5), MBark('#4e3e30', 0.92), rootT);

  const reedT: InstanceTransform[] = [];
  for (let i = 0; i < 70; i++) {
    const a = R(i) * 6.28;
    const r = 4.4 + R(i + 5) * 0.5;
    reedT.push({
      x: r * Math.cos(a),
      y: 0.45,
      z: 0.6 + r * Math.sin(a),
      ry: R(i * 2) * 6.28,
      sy: 0.9 + R(i + 12) * 0.35,
    });
  }
  instancedMeshes(g, new THREE.ConeGeometry(0.032, 0.52, 4), Mc('#879669'), reedT, [
    '#879669',
    '#6f8158',
    '#9a9c76',
  ]);

  // Elevated timber estuary boardwalk & viewing hide projecting from south bank
  add(isimangalisoArch, CB(0.54, 0.06, 2.6, 0.015), wood, -2.6, 0.44, 4.75);
  for (const bz of [3.65, 4.45, 5.25, 5.95]) {
    for (const bx of [-2.82, -2.38]) {
      add(isimangalisoArch, C(0.03, 0.032, 0.44, 6), wood, bx, 0.28, bz);
    }
  }
  add(isimangalisoArch, CB(0.76, 0.42, 0.62, 0.02), wood, -2.6, 0.66, 3.6);
  add(
    isimangalisoArch,
    gableRoofGeo(0.78, 0.64, 0.22, 0.06),
    MBark('#685842', 0.94),
    -2.6,
    0.87,
    3.6
  );
  g.add(mergeByMaterial(isimangalisoArch));
  addStreetLampSet(g, [
    {
      x: -2.6,
      y: 0.47,
      z: 5.95,
      kind: 'bollard',
      scale: 0.74,
      color: '#ffd07d',
      poolRadius: 0.64,
      reflectY: 0.205,
    },
    {
      x: -2.6,
      y: 0.47,
      z: 4.7,
      kind: 'bollard',
      scale: 0.74,
      color: '#ffd07d',
      poolRadius: 0.64,
      reflectY: 0.205,
    },
    {
      x: -2.18,
      y: 0.47,
      z: 3.65,
      kind: 'bollard',
      scale: 0.74,
      color: '#ffd07d',
      poolRadius: 0.64,
      reflectY: 0.205,
    },
  ]);

  // Pod of articulated estuary hippos & wading greater flamingos in St. Lucia shallows
  const lagHippos = (
    [
      [-0.65, 1.35, 1.05, 0.45],
      [0.32, 1.85, 0.92, -0.8],
      [-0.12, 0.58, 0.85, 1.2],
      [0.95, 1.15, 0.72, -1.65],
    ] as const
  ).map(([hx, hz, sc, ry]) => hippo(g, hx, 0.18, hz, sc, ry));

  const lagFlamingos = (
    [
      [1.75, 1.42, 0.95, 0.3],
      [2.12, 1.08, 0.9, -0.75],
      [1.48, 1.85, 0.85, 1.1],
      [2.32, 1.62, 0.88, -0.25],
    ] as const
  ).map(([fx, fz, sc, ry]) => flamingo(g, fx, 0.2, fz, sc, ry));

  const bd = birds(g, 4, 3.5, 5);
  const mist = drift(g, 40, '#eaf6ff', 0.12, (i, t) => [
    Math.cos(i * 2.4 + t * 0.05) * 4,
    0.5 + R(i + 3) * 1.2,
    0.6 + Math.sin(i * 2.4 + t * 0.05) * 4,
  ]);
  g.userData.tick = (t: number, dt = 0.016) => {
    bd(t);
    mist(t);
    lagHippos.forEach((hp, i) => {
      hp.userData.animate?.(t * 0.9 + i * 1.4, dt === 0);
    });
    lagFlamingos.forEach((fl, i) => {
      fl.userData.animate?.(t * 0.85 + i * 1.2, dt === 0);
    });
  };
  return g;
}

export function sani(): THREE.Group {
  const g = new THREE.Group();
  // #8 albedo: grey basalt cap over tan Clarens sandstone (LANDMARK-RESEARCH
  // 3.36). The contact sheet read pale, so the tan/weathered band is pulled
  // down toward 0.42-0.52 sRGB while the summit snow stays a deliberate white.
  const basalt = MStone('#56554e', 0.94, 0.025);
  add(g, B(15.2, 0.2, 15.2), MStone('#7d7e58', 0.95), 0, 0.1, 0);
  rock(g, 2.0, 3.4, 6.2, 0, -2, '#4d4e48', '#6d675b', 0.1);
  // Flanking Drakensberg basalt escarpment ridges & cold alpine slate rock pool
  rock(g, 1.3, 2.4, 4.6, -3.7, -2.7, '#4d4e48', '#6d675b', 0.14);
  rock(g, 1.2, 2.2, 4.1, 3.6, -2.5, '#4d4e48', '#6d675b', 0.14);
  const saniCascade = add(
    g,
    CB(0.48, 3.8, 0.08, 0.02),
    MCascade('#dceef6', 0.84),
    -1.6,
    2.05,
    0.15
  );
  saniCascade.rotation.set(0.45, 0.2, 0.18);
  saniCascade.userData.noGroundHit = true;
  saniCascade.userData.noPhysicsObstacle = true;
  add(g, C(0.95, 0.95, 0.05, 28), MWater('#4d5e59', 0.1, 0.25), -2.0, 0.22, 1.65);

  // Switchback gravel mountain pass with radially separated horseshoe terraces (>= 1.1m step per bend)
  const wp = (r: number, a: number, y: number) =>
    new THREE.Vector3(r * Math.sin(a), y, -2 + r * Math.cos(a));
  const cv = new THREE.CatmullRomCurve3(
    [
      wp(5.5, -0.78, 0.22),
      wp(5.5, -0.25, 0.7),
      wp(5.5, 0.32, 1.2),
      wp(5.45, 0.78, 1.66),
      wp(4.95, 0.98, 2.02),
      wp(4.3, 0.78, 2.4),
      wp(4.3, 0.22, 2.86),
      wp(4.3, -0.34, 3.34),
      wp(4.25, -0.76, 3.78),
      wp(3.72, -0.94, 4.12),
      wp(3.12, -0.74, 4.48),
      wp(3.12, -0.2, 4.94),
      wp(3.12, 0.36, 5.4),
      wp(2.92, 0.68, 5.76),
      wp(2.48, 0.42, 6.06),
      wp(2.15, 0.0, 6.24),
    ],
    false,
    'centripetal',
    0.35
  );
  const cvLen = cv.getLength();
  createSculptedRoad(g, cv, {
    segments: 160,
    halfWidth: 0.42,
    shoulderWidth: 0.055,
    crownHeight: 0.012,
    skirtDepth: 0.9,
    batter: 0.16,
    deckColor: '#a28f6c',
    curbColor: '#786e5a',
    skirtColor: '#56554e',
    centerLineColor: false,
    guardrailSide: 'outer',
    outerOriginXZ: [0, -2],
    guardrailColor: '#767978',
    retainingPiers: true,
    pierCount: 11,
    pierBottomY: 0.18,
    pierColor: '#56554e',
  });
  // Base valley entrance culvert apron & summit border turnaround pad
  const basePt = cv.getPointAt(0);
  const topPt = cv.getPointAt(1);
  add(g, C(0.68, 0.86, 0.14, 20), MStone('#8c7d5e', 0.94), basePt.x, 0.15, basePt.z);
  add(g, C(0.68, 0.82, 0.16, 20), MStone('#8c7d5e', 0.94), topPt.x, topPt.y - 0.07, topPt.z);

  // Gully-drifted snow patches along summit plateau + stone/iron Sani Mountain Lodge + Basotho mokhoro rondavels
  const snowCap = tint(new THREE.CylinderGeometry(2.45, 2.55, 0.12, 36), (k, X, _Y, Z) => {
    const driftMix = 0.5 + 0.5 * Math.sin(X * 2.4 + Z * 1.9);
    k.set(driftMix > 0.42 ? '#eef3fa' : '#6c6a5e');
  });
  add(
    g,
    snowCap,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 }),
    0,
    6.24,
    -2
  );
  add(g, CB(0.58, 0.3, 0.44, 0.02), basalt, 0.3, 6.4, -2.25);
  add(g, gableRoofGeo(0.6, 0.46, 0.18, 0.04), M('#757a7c', 0.55, 0.45), 0.3, 6.55, -2.25);
  add(g, CB(0.06, 0.26, 0.44, 0.01), MPlaster('#9c3c32', 0.78), 0.59, 6.42, -2.25);
  add(g, CB(0.14, 0.12, 0.03, 0.005), G('#ffd58a', 1.1), 0.3, 6.4, -2.02);
  rondavel(g, -0.85, -2.35, 6.28, 0.62, '#6b6962', '#635540');
  rondavel(g, -1.45, -1.85, 6.28, 0.54, '#6b6962', '#635540');
  addStreetLampSet(g, [
    {
      x: 0.05,
      y: 6.26,
      z: -1.92,
      kind: 'lantern',
      scale: 0.72,
      color: '#ffca72',
      poolRadius: 0.65,
    },
    {
      x: 0.55,
      y: 6.26,
      z: -1.92,
      kind: 'lantern',
      scale: 0.72,
      color: '#ffca72',
      poolRadius: 0.65,
    },
    {
      x: -0.55,
      y: 6.28,
      z: -2.05,
      kind: 'lantern',
      scale: 0.7,
      color: '#ffca72',
      poolRadius: 0.62,
    },
  ]);

  const tuftT: InstanceTransform[] = [];
  for (let i = 0; i < 55; i++) {
    const a = R(i + 20) * 6.2832;
    const r = 3.2 + R(i + 80) * 3.8;
    tuftT.push({ x: r * Math.cos(a), y: 0.2, z: r * Math.sin(a), ry: R(i * 7) * 6.28, sy: 1.1 });
  }
  grassTufts(g, tuftT, ['#85855e', '#a79a69', '#8f9154']);
  const saniKinds = ['safari', 'suv', 'bakkie'] as const;
  const cs = [0, 1, 2].map((i) => {
    const c = createDetailedVehicle(
      saniKinds[i],
      ['#a6382e', '#d6d0c0', '#2e5d84'][i],
      0.48,
      false
    );
    g.add(c);
    return c;
  });
  const csLights = attachVehicleLights(g, cs);
  const mist = drift(g, 55, '#eaf2f8', 0.14, (i, t) => [
    Math.cos(i * 2.4 + t * 0.05) * 4,
    2 + R(i + 3) * 4 + Math.sin(t * 0.3 + i) * 0.3,
    -2 + Math.sin(i * 2.4 + t * 0.05) * 4,
  ]);
  g.userData.tick = (t: number, dt = 0.016) => {
    cs.forEach((c, i) => {
      const d = i % 2 ? 1 : -1;
      const raw = (((t * 0.02 * d + i / 3) % 1) + 1) % 1;
      const u = 0.045 + raw * 0.91;
      driveVehicleAlongCurve(c, cv, u, {
        laneOffsetLeft: 0.16,
        deckHeightOffset: 0.006,
        dt,
        curveLength: cvLen,
        duPerSec: 0.02 * 0.91 * d,
        reverse: d < 0,
        time: t,
        phase: i * 1.4,
      });
    });
    csLights.sync();
    mist(t);
  };
  return g;
}

export function richtersveld(): THREE.Group {
  const g = new THREE.Group();
  add(g, B(15.2, 0.2, 15.2), MStone('#b29c7e', 0.96), 0, 0.1, 0);

  // Jagged flat-shaded gneiss & iron-oxide quartzite peaks
  const shardMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    flatShading: true,
    ...surfaceDetail('stone', 0.03),
  });
  const shard = (
    x: number,
    z: number,
    rb: number,
    h: number,
    ry: number,
    top: number,
    leanX: number,
    leanZ: number,
    phase: number
  ) => {
    const ge = new THREE.CylinderGeometry(rb * top, rb, h, 5, 2);
    const p = ge.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i);
      const Y = p.getY(i);
      const Z = p.getZ(i);
      const rise = THREE.MathUtils.clamp((Y + h / 2) / h, 0, 1);
      const a = Math.atan2(Z, X);
      const ragged = 1 + (1 - rise) * 0.12 * Math.sin(a * 2 + phase);
      const radialScale = rb * (1 - rise) + rb * top * rise;
      p.setXYZ(
        i,
        X * radialScale * ragged + leanX * rise,
        Y + 0.035 * h * Math.sin(a * 2 + phase) * rise,
        Z * radialScale * ragged + leanZ * rise
      );
    }
    p.needsUpdate = true;
    ge.computeVertexNormals();
    tint(ge, (k, _X, Y) => k.set(Y > 0 ? '#bc9672' : '#925f49'));
    add(g, ge, shardMat, x, 0.2 + h / 2, z).rotation.y = ry;
  };
  [
    [-4.6, -2.6, 1.5, 2.9, 0.3, 0.018, -0.2, 0.12, 0.2],
    [4.4, -3, 1.3, 2.45, -0.4, 0.09, 0.15, -0.22, 1.4],
    [0, -5, 1.7, 3.35, 0.8, 0.012, 0.28, 0.08, 2.1],
    [-3, 3.6, 0.9, 1.65, 1.2, 0.08, -0.12, 0.08, 0.7],
    [3.2, 2.8, 1.0, 1.95, -0.6, 0.035, 0.08, 0.18, 2.6],
  ].forEach(([x, z, rb, h, ry, top, leanX, leanZ, phase]) =>
    shard(x, z, rb, h, ry, top, leanX, leanZ, phase)
  );

  // Pale white Namaqualand quartz-pebble scree mixed with rusted granite scree
  const screeT: InstanceTransform[] = [];
  const quartzT: InstanceTransform[] = [];
  for (let i = 0; i < 24; i++) {
    const a = R(i) * 6.28;
    const r = 1 + R(i + 9) * 5;
    const s = 0.28 + R(i + 2) * 0.28;
    const item = { x: r * Math.cos(a), y: 0.23, z: r * Math.sin(a), sx: s, sy: s * 0.72, sz: s };
    if (i % 3 === 0) quartzT.push(item);
    else screeT.push(item);
  }
  // #8 albedo: quartz scree darkened out of the contact-sheet white band while
  // staying paler than the ochre/rust rock (LANDMARK-RESEARCH 3.37).
  scatterRocks(g, screeT, '#ac7958', '#bc9672');
  scatterRocks(g, quartzT, '#b8b0a0', '#c2b9a8');

  // True dichotomous branching Quiver Trees + north-leaning Halfmens succulents
  [
    [-1.5, 0.6, 1.25, 0.3],
    [2.0, -0.8, 1.48, 1.6],
    [3.2, 2.2, 1.02, 2.8],
    [-3.6, -0.6, 1.15, 4.1],
  ].forEach(([x, z, s, sd]) => quiverTree(g, x, 0.2, z, s, sd));
  halfmensTree(g, -0.2, 0.2, -1.8, 1.1);
  halfmensTree(g, 1.1, 0.2, -2.6, 0.95);

  // Nama matjieshuis woven-reed dome tucked near shelter boulder
  add(
    g,
    new THREE.SphereGeometry(0.46, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    MBark('#a6946b', 0.94, 0.04),
    -2.2,
    0.18,
    2.5
  );
  add(g, CB(0.18, 0.22, 0.08, 0.01), M('#2a231c', 0.95), -2.2, 0.3, 2.91);

  // #9 warm trail bollards from the matjieshuis to the quiver-tree grove.
  addStreetLampSet(
    g,
    [
      { x: -2.7, y: 0.22, z: 2.9, kind: 'bollard', scale: 0.72, color: '#ffcf7c', poolRadius: 0.6 },
      { x: -1.1, y: 0.22, z: 1.4, kind: 'bollard', scale: 0.72, color: '#ffcf7c', poolRadius: 0.6 },
      { x: 0.6, y: 0.22, z: 0.6, kind: 'bollard', scale: 0.72, color: '#ffcf7c', poolRadius: 0.6 },
    ],
    { anchors: false }
  );

  g.userData.tick = drift(g, 45, '#f0c890', 0.08, (i, t) => [
    ((((R(i) * 12 - 6 + t * 0.4) % 12) + 12) % 12) - 6,
    0.5 + R(i + 3) * 1.5,
    R(i + 5) * 10 - 5,
  ]);
  return g;
}

export function vredefort(): THREE.Group {
  const g = new THREE.Group();
  // Central uplift, eroded impact basin and asymmetric north/west quartzite collar.
  const pr = [
    [0.01, 0.48],
    [0.55, 0.76],
    [1.15, 0.98],
    [1.75, 0.72],
    [2.35, 0.38],
    [2.9, 0.28],
    [3.45, 0.42],
    [3.95, 0.86],
    [4.55, 1.62],
    [5.15, 1.88],
    [5.75, 1.02],
    [6.5, 0.32],
    [7.6, 0.12],
  ].map((p) => new THREE.Vector2(...p));
  const ge = new THREE.LatheGeometry(pr, 112);
  const p = ge.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i);
    const Y = p.getY(i);
    const Z = p.getZ(i);
    const r = Math.hypot(X, Z);
    const a = Math.atan2(Z, X);
    // Concentric collar ridges stand highest on the north & west horseshoe (-x, -z) and open to SE Karoo plain
    const crescent = r > 2.4 ? 0.18 + 1.02 * Math.max(0, Math.cos(a + Math.PI * 0.75)) : 1.0;
    const strata = r > 2.4 ? 1 + 0.22 * Math.sin(r * 4.2 + a * 2) : 1;
    p.setY(i, Y * crescent * strata * (1 + 0.2 * Math.sin(a * 3 + 1)));
  }
  p.needsUpdate = true;
  ge.computeVertexNormals();
  ge.computeBoundingBox();
  ge.computeBoundingSphere();
  // #8 albedo: eroded granite/quartzite over dry pasture (LANDMARK-RESEARCH
  // 3.38). Pull the pale dome collar down into the research grey-brown band.
  const lo = new THREE.Color('#93896a');
  const md = new THREE.Color('#7f8756');
  const hi = new THREE.Color('#6f6a5f');
  add(
    g,
    tint(ge, (k, X, Y, Z) => {
      if (Math.hypot(X, Z) < 3.0)
        k.copy(lo).lerp(md, 0.3 + 0.3 * Math.sin(X * 3) * Math.sin(Z * 3));
      else k.copy(md).lerp(hi, Math.min(1, Y / 1.7));
    }),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      ...surfaceDetail('stone', 0.025),
      side: THREE.DoubleSide,
    })
  );

  // Three broken overturned Witwatersrand quartzite collar arcs along NW crescent
  for (const [rad, tube, arcStart, arcLen, col] of [
    [4.4, 0.22, Math.PI * 0.72, Math.PI * 1.12, '#7c7669'],
    [5.4, 0.2, Math.PI * 0.65, Math.PI * 1.25, '#8a8474'],
    [6.5, 0.16, Math.PI * 0.68, Math.PI * 1.15, '#8d8574'],
  ] as const) {
    add(
      g,
      new THREE.TorusGeometry(rad, tube, 6, 64, arcLen).rotateX(Math.PI / 2).rotateY(arcStart),
      MStone(col, 0.94),
      0,
      0.34,
      0
    );
  }

  // Winding Vaal River S-bend slicing diagonally through the dome with granite boulder rapids
  const vaalCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-7.0, 0.22, 4.4),
    new THREE.Vector3(-3.8, 0.22, 2.2),
    new THREE.Vector3(-0.8, 0.22, 2.9),
    new THREE.Vector3(2.4, 0.22, 0.8),
    new THREE.Vector3(5.2, 0.22, -1.2),
    new THREE.Vector3(7.1, 0.22, -3.4),
  ]);
  const river = add(
    g,
    new THREE.TubeGeometry(vaalCurve, 64, 0.42, 8),
    MWater('#5d776a', 0.09, 0.24)
  );
  river.scale.y = 0.25;
  river.position.y = 0.22;

  const rapidT: InstanceTransform[] = [];
  for (let i = 0; i < 14; i++) {
    const pt = vaalCurve.getPointAt(0.12 + (i / 14) * 0.76);
    rapidT.push({
      x: pt.x + (R(i) - 0.5) * 0.35,
      y: 0.26,
      z: pt.z + (R(i + 4) - 0.5) * 0.35,
      sx: 0.24,
      sy: 0.14,
      sz: 0.24,
    });
  }
  scatterRocks(g, rapidT, '#6c665c', '#989080');

  const rg = add(
    g,
    new THREE.RingGeometry(0.3, 0.4, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#d8d0b8',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
    }),
    0,
    0.66,
    0
  );
  for (let i = 0; i < 8; i++) {
    const a = i * 0.8 + 0.2;
    tree(g, 6.4 * Math.cos(a), 6.4 * Math.sin(a), 0.8, 2, 0.14);
  }
  g.userData.tick = (t: number) => {
    const w = (Math.sin(t * 0.4) + 1) / 2;
    rg.material.opacity = 0.04 + 0.05 * w;
    rg.scale.setScalar(1.2 + 0.2 * w);
  };
  return g;
}

export function harties(): THREE.Group {
  const g = new THREE.Group();
  // #8 albedo: weathered grey concrete (LANDMARK-RESEARCH 3.39). The wall was
  // reading near-white in the contact sheet; drop it to the research mid tone.
  const cn = MStone('#8c8d83', 0.82, 0.015);
  add(g, B(15.2, 0.2, 15.2), MStone('#778878', 0.95), 0, 0.1, 0);
  // Impounded Magaliesberg valley floor beneath murky emerald dam basin & downstream Crocodile River
  add(g, B(10.6, 1.29, 5.6), MStone('#686a48', 0.95), 0, 0.845, -3.3);
  add(g, CB(10, 0.1, 5.4, 0.02), MWater('#5a7c66', 0.09, 0.24), 0, 1.55, -3.3);
  add(g, CB(4, 0.06, 5, 0.02), MWater('#567369', 0.09, 0.24), 0, 0.24, 3.6);
  const wallMat = MStone('#8c8d83', 0.82, 0.045, 0.02, THREE.DoubleSide);
  add(g, C(4.2, 4.2, 1.6, 64, 1, true, Math.PI * 0.6, Math.PI * 0.8), wallMat, 0, 0.95, 4.1);
  add(g, C(4.3, 4.3, 0.12, 64, 1, false, Math.PI * 0.6, Math.PI * 0.8), cn, 0, 1.8, 4.1);

  // 10 recessed spillway sluice piers & crest parapet along dam crest
  const pierT: InstanceTransform[] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI * 0.66 + (i / 9) * Math.PI * 0.68;
    pierT.push({
      x: 4.15 * Math.sin(a),
      y: 1.88,
      z: 4.1 + 4.15 * Math.cos(a),
      ry: a,
    });
  }
  instancedMeshes(g, CB(0.14, 0.22, 0.28, 0.015), cn, pierT);
  add(g, CB(0.85, 1.35, 0.08, 0.02), MCascade('#e4f5fc', 0.85), 0, 0.92, -0.15);

  rock(g, 1.6, 2.8, 3.6, -5, -1, '#787465', '#8f8370', 0.14);
  rock(g, 1.8, 3, 4, 5.2, -1.6, '#787465', '#8f8370', 0.14);

  // 1923 Roman Triumphal Victory Arch on western dam crest road leading into Kommando Nek tunnel portal
  const archX = -2.75;
  const archZ = 1.05;
  add(g, CB(0.75, 0.64, 0.36, 0.02), cn, archX, 2.08, archZ).rotation.y = 0.72;
  add(g, CB(0.86, 0.1, 0.42, 0.015), cn, archX, 2.42, archZ).rotation.y = 0.72;
  add(g, new THREE.TorusGeometry(0.24, 0.06, 8, 18, Math.PI), cn, archX, 1.98, archZ).rotation.y =
    0.72;
  add(g, CB(0.55, 0.48, 0.42, 0.02), M('#181c20', 0.95), -4.15, 1.98, -0.25).rotation.y = 0.65;
  const hartiesLamps: StreetLampSpec[] = [];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * 0.7 + (i / 5) * Math.PI * 0.6;
    hartiesLamps.push({
      x: 4.22 * Math.sin(a),
      y: 1.86,
      z: 4.1 + 4.22 * Math.cos(a),
      kind: 'cobra',
      ry: a - Math.PI / 2,
      scale: 0.78,
      color: '#ffc670',
      poolRadius: 0.96,
    });
  }
  hartiesLamps.push(
    { x: -2.42, y: 1.86, z: 1.38, kind: 'lantern', scale: 0.85, color: '#ffd688' },
    { x: -3.08, y: 1.86, z: 0.72, kind: 'lantern', scale: 0.85, color: '#ffd688' },
    { x: -3.85, y: 0.2, z: 5.2, kind: 'bollard', scale: 0.85, color: '#ffd480' },
    { x: -2.95, y: 0.2, z: 5.2, kind: 'bollard', scale: 0.85, color: '#ffd480' }
  );
  addStreetLampSet(g, hartiesLamps);

  // Emerald floating water-hyacinth mats near upstream face
  const hyT = Array.from({ length: 24 }, (_, i) => ({
    x: -4.4 + (i % 12) * 0.8,
    y: 1.6 + (i % 3) * 0.01,
    z: -3.2 + Math.floor(i / 12) * 1.15,
    sx: 0.52,
    sy: 0.02,
    sz: 0.42,
  }));
  instancedMeshes(g, new THREE.CircleGeometry(0.32, 8), Mc('#4e8836'), hyT, [
    '#4e8836',
    '#629c42',
    '#41782c',
  ]);

  // Volumetric Magaliesberg Aerial Cableway (TubeGeometry — zero lines()!)
  const A = new THREE.Vector3(-3.4, 0.9, 5.2);
  const Bv = new THREE.Vector3(4.6, 4.3, -1.4);
  add(
    g,
    new THREE.TubeGeometry(new THREE.LineCurve3(A, Bv), 12, 0.02, 6, false),
    M('#30353b', 0.45, 0.75)
  );
  add(g, CB(0.72, 0.5, 0.62, 0.03), cn, A.x, 0.4, A.z);
  add(g, CB(0.72, 0.4, 0.62, 0.03), cn, Bv.x, Bv.y - 0.3, Bv.z);
  const g1 = gondola('#4f8c7d');
  const g2 = gondola('#4d6269');
  g.add(g1, g2);

  const sb = [0, 1, 2].map((i) => {
    const b = new THREE.Group();
    const h = new THREE.Shape();
    h.moveTo(-0.25, 0);
    h.lineTo(0.25, 0);
    h.lineTo(0.18, -0.08);
    h.lineTo(-0.2, -0.08);
    h.closePath();
    const hullMat = M('#f4f4f2', 0.24);
    const mastMat = M('#98a2ab', 0.32, 0.85);
    add(
      b,
      new THREE.ExtrudeGeometry(h, { depth: 0.12, bevelEnabled: false }).translate(0, 0.1, -0.06),
      hullMat
    );
    // Low cabin coaming + slim anodized mast grounding the jib sail
    add(b, CB(0.16, 0.045, 0.08, 0.008), hullMat, -0.02, 0.122, 0);
    add(b, C(0.009, 0.012, 0.54, 6), mastMat, 0.0, 0.37, 0);
    const sl = new THREE.Shape();
    sl.moveTo(0, 0);
    sl.lineTo(0, 0.5);
    sl.lineTo(0.22, 0);
    sl.closePath();
    const sm = MT(['#e0dcd0', '#c9c6ba', '#4f8c7d'][i], 1, 0.78, 0, true);
    add(b, new THREE.ShapeGeometry(sl), sm, 0, 0.14, 0);
    g.add(b);
    return b;
  });
  for (let i = 0; i < 6; i++) tree(g, -4.5 + i * 1.9, 4.6 + R(i), 0.9, 1, 0.2);
  const bd = birds(g, 3, 3.4, 6);
  g.userData.tick = (t: number) => {
    const u = (Math.sin(t * 0.3) + 1) / 2;
    g1.position.lerpVectors(A, Bv, u);
    g2.position.lerpVectors(A, Bv, 1 - u);
    g1.rotation.z = g2.rotation.z = Math.sin(t * 1.7) * 0.05;
    sb.forEach((b, i) => {
      b.position.set(
        -3.5 + ((t * 0.12 + i * 2.4) % 7),
        1.62 + Math.sin(t * 1.3 + i) * 0.012,
        -2.5 - i * 0.9
      );
      b.rotation.z = Math.sin(t * 1.1 + i) * 0.04;
    });
    bd(t);
  };
  return g;
}

export function knysna(): THREE.Group {
  const g = new THREE.Group();
  // Deep Indian Ocean swell meeting sheltered green-teal Knysna Lagoon
  sea(g, '#265c73', '#49828b');
  // #8 albedo: unequal ochre Peninsula sandstone headlands
  // (LANDMARK-RESEARCH 3.40 rock ochre #95724f / cliff ochre #b58d66).
  rock(g, 1.9, 3.2, 4, -3.8, -0.4, '#95724f', '#b58d66', 0.12);
  rock(g, 1.45, 2.5, 3.6, 3.6, -0.8, '#95724f', '#b58d66', 0.12);
  const knysnaArch = new THREE.Group();
  add(knysnaArch, C(1.85, 1.9, 0.1, 40), MStone('#455e3d', 0.94), -3.8, 4.03, -0.4);
  add(knysnaArch, C(1.65, 1.7, 0.1, 40), MStone('#60754d', 0.94), 3.6, 3.43, -0.8);
  add(knysnaArch, CB(7, 0.08, 4.5, 0.02), MWater('#497d78', 0.09, 0.25), 0, 0.24, -5);
  rock(g, 0.5, 0.8, 0.6, -1.1, 0.8, '#7a6956', '#9a866d', 0.1);
  rock(g, 0.4, 0.7, 0.5, 1.2, 0.4, '#7a6956', '#9a866d', 0.1);

  // Recessed 3D sandstone sea caves with dark shadow recess & rocky arch brows
  const caveMat = M('#12161b', 0.96);
  const caveRim = MStone('#b58d66', 0.95);
  const cave = (x: number, z: number, s: number) => {
    const voidBox = add(
      knysnaArch,
      C(0.46 * s, 0.48 * s, 0.48 * s, 16),
      caveMat,
      x,
      0.44,
      z + 0.14
    );
    voidBox.scale.set(1, 1.35, 0.8);
    const rim = add(
      knysnaArch,
      new THREE.TorusGeometry(0.5 * s, 0.12 * s, 8, 24, Math.PI),
      caveRim,
      x,
      0.22,
      z
    );
    rim.scale.y = 1.3;
  };
  cave(-3.8, -3.7, 1.0);
  cave(3.6, -3.65, 0.8);

  // Wild forested West Head (Featherbed) vs terraced cliffside cottages & viewpoint decks on East Head
  const houseT: InstanceTransform[] = [];
  const roofT: InstanceTransform[] = [];
  const addHouse = (x: number, y: number, z: number, ry: number) => {
    houseT.push({ x, y: y + 0.12, z, ry });
    roofT.push({ x, y: y + 0.24, z, ry });
  };
  for (let i = 0; i < 10; i++) {
    const a = R(i + 20) * 6.28;
    const r = R(i + 23) * 1.1;
    addHouse(3.6 + r * Math.cos(a), 3.45, -0.8 + r * Math.sin(a), -a);
  }
  for (let i = 0; i < 6; i++) {
    const z = -2.2 + i * 0.45;
    addHouse(2.75 + (i % 2) * 0.25, 1.35 + (i % 3) * 0.45, z, 0.4);
  }
  for (let i = 0; i < 12; i++) {
    const x = -2.8 + i * 0.48 + (R(i + 30) - 0.5) * 0.08;
    const z = -2.2 + R(i + 40) * 0.4;
    addHouse(x, 0.28, z, (R(i + 50) - 0.5) * 0.5);
  }
  // Neutral white/grey cottages per the research, but held under the 0.75 sRGB
  // surface ceiling (the contact sheet showed the row as blown-out white).
  instancedMeshes(g, CB(0.36, 0.24, 0.3, 0.015), MPlaster('#ffffff', 0.82), houseT, [
    '#bfbab0',
    '#b8b3aa',
    '#c3beb4',
    '#bbb6ac',
  ]);
  instancedMeshes(g, gableRoofGeo(0.36, 0.31, 0.11, 0.03), MPlaster('#ffffff', 0.85), roofT, [
    '#6c5244',
    '#8a4a38',
    '#4a5f70',
  ]);
  add(g, CB(0.68, 0.08, 0.46, 0.015), MWood('#856846', 0.88), 2.52, 3.61, -0.52);
  addStreetLampSet(g, [
    { x: 2.28, y: 3.6, z: -0.44, kind: 'lantern', scale: 0.76, color: '#ffd482', poolRadius: 0.68 },
    { x: 2.76, y: 3.6, z: -0.7, kind: 'lantern', scale: 0.76, color: '#ffd482', poolRadius: 0.68 },
    {
      x: 3.25,
      y: 3.6,
      z: -0.45,
      kind: 'lantern',
      scale: 0.76,
      color: '#ffd482',
      poolRadius: 0.68,
    },
  ]);

  // #10 viewpoint visitors + town-side bin and a small taxi rank shelter.
  person(g, 2.42, 3.65, -0.54, 0.54, -0.6);
  person(g, 2.64, 3.65, -0.5, 0.52, 2.4);
  bin(g, 2.95, 3.6, -0.62, 0.18, 0.2);
  taxiShelter(g, 0.35, 0.24, -3.15, 0.32, 0.35);

  // Dense lush indigenous Outeniqua coastal canopy crowning West Head & steep slopes
  const bushT: InstanceTransform[] = [];
  for (let i = 0; i < 42; i++) {
    const west = i < 28;
    const cx = west ? -3.8 : 3.6;
    const cz = west ? -0.4 : -0.8;
    const top = west ? 4.08 : 3.58;
    const a = R(i + 80) * 6.28;
    const r = R(i + 90) * (west ? 1.65 : 1.3);
    const bx = cx + r * Math.cos(a);
    const bz = cz + r * Math.sin(a);
    if (
      !west &&
      (Math.hypot(bx - 2.52, bz + 0.52) < 0.9 || Math.hypot(bx - 2.95, bz + 0.62) < 0.55)
    ) {
      continue;
    }
    bushT.push({
      x: bx,
      y: top + 0.08,
      z: bz,
      sx: west ? 0.56 : 0.45,
      sy: west ? 0.38 : 0.28,
      sz: west ? 0.56 : 0.45,
    });
  }
  const knysnaBushIm = instancedMeshes(
    g,
    new THREE.IcosahedronGeometry(0.3, 1),
    Mc('#455e3d'),
    bushT,
    ['#455e3d', '#4f6748', '#637d50']
  );
  if (knysnaBushIm) markNoGroundHit(knysnaBushIm);
  // #11 named species: yellowwood in the indigenous Outeniqua canopy.
  for (let i = 0; i < 9; i++) {
    const wx = -3.8 + (R(i + 100) - 0.5) * 3.0;
    const wz = -0.4 + (R(i + 110) - 0.5) * 3.0;
    if (i % 3 === 0) yellowwood(g, wx, 1.8, wz, 0.88);
    else tree(g, wx, wz, 0.85, 1, 1.8);
    if (i < 6) {
      const ex = 3.6 + (R(i + 120) - 0.5) * 2.6;
      const ez = -0.8 + (R(i + 130) - 0.5) * 2.6;
      if (Math.hypot(ex - 2.52, ez + 0.52) >= 0.9 && Math.hypot(ex - 2.95, ez + 0.62) >= 0.55) {
        tree(g, ex, ez, 0.72, 2, 1.4);
      }
    }
  }

  const sailboat = (col: string, sc: number) => {
    const b = new THREE.Group();
    b.add(boat(col, 0.85));
    const sparMat = MWood('#6f5a3c', 0.88);
    // Main mast, crosstree spreaders, boom & masthead burgee
    add(b, C(0.015, 0.022, 0.88, 7), sparMat, -0.02, 0.56, 0);
    add(b, C(0.01, 0.012, 0.44, 6).rotateZ(Math.PI / 2), sparMat, -0.23, 0.23, 0);
    add(b, C(0.005, 0.005, 0.16, 5).rotateX(Math.PI / 2), sparMat, -0.02, 0.68, 0);
    add(
      b,
      new THREE.ConeGeometry(0.022, 0.06, 4).rotateZ(Math.PI / 2),
      M(col, 0.65),
      -0.05,
      0.99,
      0
    );
    const sailMat = MPlaster('#f4f1e6', 0.78);
    const extrudeSail = (shape: THREE.Shape) =>
      new THREE.ExtrudeGeometry(shape, {
        depth: 0.008,
        bevelEnabled: true,
        bevelSize: 0.003,
        bevelThickness: 0.003,
        bevelSegments: 1,
      }).translate(0, 0, -0.004);
    const main = new THREE.Shape();
    main.moveTo(-0.02, 0.23);
    main.lineTo(-0.02, 0.94);
    main.lineTo(-0.43, 0.24);
    main.closePath();
    add(b, extrudeSail(main), sailMat);
    const jib = new THREE.Shape();
    jib.moveTo(0.0, 0.22);
    jib.lineTo(-0.02, 0.76);
    jib.lineTo(0.32, 0.24);
    jib.closePath();
    add(b, extrudeSail(jib), sailMat);
    mergeByMaterial(b);
    b.userData.animatedProp = true;
    b.scale.setScalar(sc);
    return b;
  };
  const yachts: THREE.Group[] = [];
  const yachtCols = [
    '#e84a5f',
    '#2a6fd3',
    '#f4d35e',
    '#4ecdc4',
    '#f4f4f2',
    '#e8a07a',
    '#9b59b6',
    '#2a9d8f',
  ];
  for (let i = 0; i < 8; i++) {
    const y = sailboat(yachtCols[i], 0.55 + R(i) * 0.25);
    y.name = `knysna:yacht-${i}`;
    g.add(y);
    yachts.push(y);
  }
  const bt = boat('#3d6fa8', 0.9);
  bt.name = 'knysna:boat';
  g.add(bt);

  // Curved translucent volumetric whitewater bar rollers across the Knysna Bar (ZERO lines()!)
  const rollerMat = new THREE.MeshBasicMaterial({
    color: '#e6f8fd',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  for (const [cx, cz, r] of [
    [-3.8, -0.4, 3.65],
    [3.6, -0.8, 3.15],
  ] as const) {
    const arc = add(
      knysnaArch,
      new THREE.TorusGeometry(r, 0.045, 6, 36, Math.PI).rotateX(Math.PI / 2),
      rollerMat,
      cx,
      0.14,
      cz
    );
    arc.scale.y = 0.25;
  }
  for (let z = 0.4; z <= 1.8; z += 0.65) {
    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.3, 0.14, z),
      new THREE.Vector3(0, 0.15, z + 0.25),
      new THREE.Vector3(1.3, 0.14, z),
    ]);
    const bar = add(knysnaArch, new THREE.TubeGeometry(barCurve, 20, 0.055, 6, false), rollerMat);
    bar.scale.y = 0.28;
  }
  g.add(mergeByMaterial(knysnaArch));

  const foam = drift(
    g,
    80,
    '#eafaff',
    0.1,
    (i, t) => {
      const a = R(i) * 6.28;
      const k = (t * 0.3 + R(i + 3)) % 1;
      const rr = 5.4 + k * 0.8;
      return [rr * Math.cos(a), 0.14 + Math.sin(k * Math.PI) * 0.1, rr * Math.sin(a)];
    },
    0.65
  );
  const spray = drift(
    g,
    40,
    '#eaf8ff',
    0.1,
    (i, t) => {
      const k = (t * 0.48 + R(i * 5)) % 1;
      return [(R(i * 3) - 0.5) * 2.8, 0.16 + Math.sin(k * Math.PI) * 0.45, -0.6 + k * 2.2];
    },
    0.45
  );
  const bd = birds(g, 4, 3.4, 6);
  g.userData.tick = (t: number) => {
    const u = (t * 0.05) % 1;
    const btVx = 0.6 * 0.7 * Math.cos(t * 0.7);
    const btVz = 0.05 * 3.2;
    bt.position.set(Math.sin(t * 0.7) * 0.6, 0.12 + Math.sin(t * 1.9) * 0.008, -6.5 + u * 3.2);
    bt.rotation.y = headingYaw(btVx, btVz);
    bt.rotation.z = Math.sin(t * 1.3) * 0.025;
    yachts.forEach((y, i) => {
      const dir = i % 2 ? 1 : -1;
      const a = t * 0.06 * dir + i * 0.8;
      const rr = 1.6 + R(i) * 1.6;
      const vx = -Math.sin(a) * rr * dir;
      const vz = Math.cos(a) * rr * 0.7 * dir;
      y.position.set(
        Math.cos(a) * rr,
        0.1 + Math.sin(t * 1.1 + i) * 0.025,
        -5 + Math.sin(a) * rr * 0.7
      );
      y.rotation.y = headingYaw(vx, vz) + Math.sin(t * 0.5 + i) * 0.06;
      y.rotation.z = Math.sin(t * 0.9 + i) * 0.04;
    });
    foam(t);
    spray(t);
    bd(t);
  };
  return g;
}

function saFlagTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 84;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#007749';
    ctx.fillRect(0, 0, 128, 84);
    ctx.fillStyle = '#de3831';
    ctx.fillRect(28, 0, 100, 26);
    ctx.fillStyle = '#002395';
    ctx.fillRect(28, 58, 100, 26);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(28, 24, 100, 7);
    ctx.fillRect(28, 53, 100, 7);
    ctx.fillStyle = '#007749';
    ctx.fillRect(28, 30, 100, 24);
    ctx.fillStyle = '#ffb612';
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(42, 42);
    ctx.lineTo(0, 74);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#111316';
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.lineTo(31, 42);
    ctx.lineTo(0, 66);
    ctx.closePath();
    ctx.fill();
  }
  return prepareCanvasTexture(new THREE.CanvasTexture(c));
}

export function donkin(): THREE.Group {
  const g = new THREE.Group();
  const st = MStone('#9e907c', 0.84, 0.02);
  const wh = MPlaster('#e4e0d4', 0.68);
  const dk = M('#2b2d34', 0.48, 0.6);
  const lt = G('#fff3b0', 2.6);
  sea(g, '#2e657c', '#4e8a93');
  const donkinArch = new THREE.Group();
  add(donkinArch, C(4.6, 5.2, 1.4, 64), MStone('#a99b86', 0.94), 0, 0.7, 0);
  add(donkinArch, C(4.2, 4.4, 0.1, 64), MStone('#76824e', 0.95), 0, 1.42, 0);

  // Route 67 stone mosaic walkway across the reserve lawn
  const routeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.4, 1.46, 1.6),
    new THREE.Vector3(-0.8, 1.46, 1.4),
    new THREE.Vector3(0.4, 1.46, 0.6),
    new THREE.Vector3(1.15, 1.46, -0.35),
  ]);
  const walk = add(
    donkinArch,
    new THREE.TubeGeometry(routeCurve, 28, 0.18, 6, false),
    MStone('#c6bba5', 0.92)
  );
  walk.scale.y = 0.15;
  walk.position.y = 1.25;

  // 1820 Donkin Stone Pyramid on 3-step chamfered square plinth + coping trim & bronze memorial plaque
  add(donkinArch, CB(2.12, 0.12, 2.12, 0.02), st, -0.8, 1.5, 0.4);
  add(donkinArch, CB(1.86, 0.12, 1.86, 0.02), st, -0.8, 1.62, 0.4);
  add(donkinArch, CB(1.62, 0.12, 1.62, 0.02), st, -0.8, 1.74, 0.4);
  add(donkinArch, CB(1.24, 0.06, 1.24, 0.014), st, -0.8, 1.83, 0.4);
  add(donkinArch, new THREE.ConeGeometry(0.84, 2.25, 4), st, -0.8, 2.96, 0.4).rotation.y =
    Math.PI / 4;
  add(
    donkinArch,
    new THREE.OctahedronGeometry(0.055, 0),
    M('#c9a252', 0.35, 0.72),
    -0.8,
    4.11,
    0.4
  );
  add(donkinArch, CB(0.28, 0.18, 0.04, 0.005), M('#56402a', 0.46, 0.58), -0.8, 2.08, 0.96);

  // Octagonal 1861 Donkin Lighthouse + stone keeper's cottage wing + corbelled gallery & centered lantern room
  add(donkinArch, C(0.28, 0.4, 1.62, 8), wh, 1.2, 2.31, -0.4);
  add(donkinArch, CB(0.75, 0.48, 0.62, 0.02), wh, 1.72, 1.7, -0.42);
  add(
    donkinArch,
    gableRoofGeo(0.77, 0.64, 0.22, 0.04),
    MPlaster('#8e4438', 0.8),
    1.72,
    1.94,
    -0.42
  );
  add(donkinArch, C(0.45, 0.3, 0.09, 16), dk, 1.2, 3.06, -0.4);
  add(donkinArch, C(0.46, 0.46, 0.07, 16), dk, 1.2, 3.14, -0.4);
  railing(donkinArch, 0.44, 1.2, 3.17, -0.4, dk, 10, 0.15, 0.013);
  add(donkinArch, C(0.23, 0.23, 0.14, 16), MPlaster('#9e3a30', 0.65), 1.2, 3.24, -0.4);
  add(donkinArch, C(0.18, 0.18, 0.24, 12), lt, 1.2, 3.4, -0.4);
  add(donkinArch, new THREE.ConeGeometry(0.3, 0.3, 16), MPlaster('#9e3a30', 0.65), 1.2, 3.68, -0.4);
  const bm = new THREE.Group();
  bm.position.set(1.2, 3.32, -0.4);
  g.add(bm);
  const bmat = new THREE.MeshBasicMaterial({
    color: '#fff4b8',
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  [0, Math.PI].forEach((a) => {
    const c = new THREE.Mesh(
      new THREE.ConeGeometry(0.4, 5, 16, 1, true).rotateZ(Math.PI / 2).translate(2.5, 0, 0),
      bmat
    );
    c.rotation.y = a;
    bm.add(c);
  });
  const sweep = addLighthouseSweep(g, 1.2, 1.49, -0.4, 5.8, '#ffefb2');

  // National Flagpole flying detailed South African flag
  add(donkinArch, C(0.02, 0.02, 1.7, 6), M('#999', 0.4, 0.8), -2.4, 2.25, 1.4);
  const flagMat = new THREE.MeshStandardMaterial({
    map: saFlagTexture(),
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  add(donkinArch, CB(0.54, 0.34, 0.018, 0.004), flagMat, -2.12, 2.9, 1.4);
  g.add(mergeByMaterial(donkinArch));

  // Donkin Street Victorian row cottages perched cleanly along hillside stone retaining terraces
  const houseT: InstanceTransform[] = [];
  const roofT: InstanceTransform[] = [];
  const terraceT: InstanceTransform[] = [];
  for (let i = 0; i < 18; i++) {
    const a = -0.35 + i * 0.26 + R(i) * 0.05;
    const r = 4.25 + R(i + 3) * 0.28;
    const x = r * Math.cos(a);
    const z = r * Math.sin(a);
    const ty = 0.78 + (i % 3) * 0.06;
    terraceT.push({ x, y: ty - 0.16, z, ry: -a });
    houseT.push({ x, y: ty + 0.15, z, ry: -a });
    roofT.push({ x, y: ty + 0.29, z, ry: -a });
  }
  instancedMeshes(g, CB(0.56, 0.3, 0.48, 0.02), st, terraceT);
  instancedMeshes(g, CB(0.5, 0.3, 0.4, 0.02), MPlaster('#f4f1e8', 0.8), houseT, [
    '#e8e4da',
    '#d8d3c4',
    '#a06f62',
    '#789496',
  ]);
  instancedMeshes(g, gableRoofGeo(0.52, 0.42, 0.14, 0.03), MPlaster('#7a4534', 0.8), roofT);
  const donkinLamps: StreetLampSpec[] = [
    {
      x: -1.48,
      y: 1.56,
      z: -0.28,
      kind: 'uplight',
      scale: 0.86,
      color: '#ffd27a',
      coneHeight: 1.35,
    },
    {
      x: -0.12,
      y: 1.56,
      z: -0.28,
      kind: 'uplight',
      scale: 0.86,
      color: '#ffd27a',
      coneHeight: 1.35,
    },
    {
      x: -1.48,
      y: 1.56,
      z: 1.08,
      kind: 'uplight',
      scale: 0.86,
      color: '#ffd27a',
      coneHeight: 1.35,
    },
    {
      x: -0.12,
      y: 1.56,
      z: 1.08,
      kind: 'uplight',
      scale: 0.86,
      color: '#ffd27a',
      coneHeight: 1.35,
    },
  ];
  for (const u of [0.08, 0.38, 0.68, 0.94]) {
    const p = routeCurve.getPointAt(u);
    donkinLamps.push({
      x: p.x,
      y: 1.46,
      z: p.z + 0.18,
      kind: 'lantern',
      scale: 0.8,
      color: '#ffcf76',
    });
  }
  for (const i of [1, 5, 9, 13, 16]) {
    const a = -0.35 + i * 0.26 + R(i) * 0.05;
    const r = 3.84;
    const ty = 0.78 + (i % 3) * 0.06;
    donkinLamps.push({
      x: r * Math.cos(a),
      y: ty - 0.02,
      z: r * Math.sin(a),
      kind: 'victorian',
      scale: 0.76,
      color: '#ffd080',
    });
  }
  addStreetLampSet(g, donkinLamps);

  // #10 human-scale context on the Route 67 walkway (kept lean: the shelter
  // pushed this compact slice over its triangle budget).
  person(g, -2.05, 1.47, 1.58, 0.7, 0.5);
  person(g, 0.62, 1.47, 0.25, 0.68, -1.1);

  for (let i = 0; i < 5; i++) tree(g, -3 + i * 1.1, -1.8 + R(i) * 0.6, 0.8, 1, 1.45);
  const ship = boat('#b23a2c', 2.2);
  g.add(ship);
  for (let i = 0; i < 5; i++) {
    add(
      ship,
      CB(0.16, 0.1, 0.2, 0.015),
      M(['#458f96', '#be8655', '#6a7478', '#b85e50', '#c9a54b'][i], 0.65),
      0.1 + i * 0.09,
      0.23,
      0
    );
  }
  const bd = birds(g, 4, 3.4, 6);
  g.userData.tick = (t: number) => {
    bm.rotation.y = t * 1.2;
    sweep.rotation.y = bm.rotation.y;
    const a = t * 0.09;
    ship.position.set(6.6 * Math.cos(a), 0.1, 6.6 * Math.sin(a));
    ship.rotation.y = -a - Math.PI / 2;
    bd(t);
  };
  return g;
}

const muralTexCache = new Map<number, THREE.CanvasTexture>();

/** High-resolution Soweto graffiti & FNB corporate cooling-tower wrap. */
function coolingTowerMural(seed: number): THREE.CanvasTexture {
  const variant = Math.abs(seed) % 2;
  const cached = muralTexCache.get(variant);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (variant === 1) {
      // East Tower: iconic FNB turquoise-cyan & charcoal corporate branding wrap
      ctx.fillStyle = '#158f9e';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#262b31';
      ctx.fillRect(0, 172, 512, 84);
      ctx.fillStyle = '#e8b339';
      ctx.fillRect(0, 162, 512, 12);
      ctx.fillStyle = '#f2efe6';
      ctx.beginPath();
      ctx.arc(256, 98, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#158f9e';
      ctx.beginPath();
      ctx.arc(256, 98, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2efe6';
      ctx.fillRect(251, 90, 10, 42);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? '#e8b339' : '#f2efe6';
        ctx.beginPath();
        ctx.arc(224 + i * 13, 84 - (i % 2) * 8, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, 40);
      ctx.quadraticCurveTo(256, 12, 512, 40);
      ctx.stroke();
    } else {
      // West Tower: vivid Soweto street-art mosaic mural
      const pal = ['#c84b36', '#e08e36', '#e5bd42', '#266894', '#388e7c', '#222830'];
      ctx.fillStyle = '#f2ede2';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = pal[0];
      ctx.fillRect(0, 0, 180, 256);
      ctx.fillStyle = pal[3];
      ctx.fillRect(310, 0, 202, 256);
      ctx.fillStyle = pal[2];
      ctx.fillRect(0, 74, 512, 86);
      for (let i = 0; i < 8; i++) {
        const fx = 32 + i * 64;
        ctx.fillStyle = i % 2 ? '#222830' : '#f2ede2';
        ctx.beginPath();
        ctx.arc(fx, 114, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(fx - 15, 134, 30, 38);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.fillRect(0, 164, 512, 10);
      ctx.strokeStyle = '#c84b36';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(0, 224);
      for (let x = 32; x <= 512; x += 48) {
        ctx.lineTo(x, x % 96 === 0 ? 236 : 196);
      }
      ctx.stroke();
    }
  }
  const tex = prepareCanvasTexture(new THREE.CanvasTexture(canvas));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData.sharedResource = true;
  muralTexCache.set(variant, tex);
  return tex;
}

/**
 * Orlando Towers, enhanced in place on top of the base builder: vivid murals,
 * diagonal V-strut concrete stilts over dark cooling basins, skybridge handrails
 * & trusses via volumetric cableBatch, marked soccer pitch, pylons & catenary wires.
 */
export function constitutionHill(): THREE.Group {
  const g = new THREE.Group();
  const chArch = new THREE.Group();
  const sandstone = MStone('#927c63', 0.88);
  const paleStone = MStone('#c0aa88', 0.82);
  const brick = MStone('#8e4d3a', 0.88);
  const concrete = M('#81796a', 0.84);
  const timber = MWood('#825b38', 0.78);
  const verdigris = M('#5a7c68', 0.48, 0.36);
  const bronze = M('#b89248', 0.34, 0.8);
  const glass = MGlass('#527987', 0.34, 0.48);
  const courtLight = MPlaster('#c5b89e', 0.76);

  // Hilltop sandstone plinth & paved Constitution Square forecourt
  add(chArch, CB(10.0, 0.36, 8.8, 0.06), concrete, 0, 0.18, 0);
  add(g, CB(9.4, 0.08, 8.2, 0.03), MWet('#b4a284', 0.86, 0.14, 0.04, 'stone'), 0, 0.38, 0);

  // The Old Fort & Number Four brick perimeter walls with coping stones & recessed arched prison colonnade
  add(chArch, CB(8.2, 1.45, 0.4, 0.04), sandstone, 0, 1.12, -3.45);
  add(chArch, CB(8.32, 0.1, 0.5, 0.02), paleStone, 0, 1.88, -3.45);
  add(chArch, CB(0.4, 1.45, 6.6, 0.04), sandstone, -3.9, 1.12, -0.15);
  add(chArch, CB(0.5, 0.1, 6.7, 0.02), paleStone, -3.9, 1.88, -0.15);
  add(chArch, CB(0.4, 1.45, 6.6, 0.04), sandstone, 3.9, 1.12, -0.15);
  add(chArch, CB(0.5, 0.1, 6.7, 0.02), paleStone, 3.9, 1.88, -0.15);
  for (let i = -3; i <= 3; i++) {
    facadeWindow(g, {
      x: i * 1.05,
      y: 1.05,
      z: -3.23,
      width: 0.48,
      height: 0.78,
      depth: 0.1,
      frame: '#6b5a47',
      glass: '#26292d',
    });
  }
  for (const x of [-3.7, 3.7]) {
    add(chArch, CB(0.86, 2.5, 0.86, 0.06), paleStone, x, 1.65, -3.15);
    add(chArch, CB(1.04, 0.18, 1.04, 0.04), brick, x, 2.95, -3.15);
    add(chArch, C(0.08, 0.46, 0.32, 4), verdigris, x, 3.2, -3.15).rotation.y = Math.PI / 4;
    add(chArch, new THREE.SphereGeometry(0.065, 8, 6), bronze, x, 3.4, -3.15);
  }

  // Great African Steps ascending brick passage linking Number Four to the Constitutional Court
  for (let s = 0; s < 6; s++) {
    add(chArch, CB(1.35, 0.08, 0.5, 0.01), brick, -2.55, 0.44 + s * 0.065, 2.2 - s * 0.48);
  }
  add(chArch, CB(0.18, 0.95, 3.0, 0.02), brick, -3.28, 0.86, 0.95);
  add(chArch, CB(0.24, 0.07, 3.08, 0.015), paleStone, -3.28, 1.36, 0.95);

  // Modern Constitutional Court: luminous glazed hall, cantilevered roof slab, parapet & slanted timber columns
  add(chArch, CB(4.6, 1.68, 3.2, 0.08), courtLight, 0.35, 1.24, 1.15);
  add(chArch, CB(3.3, 1.15, 0.16, 0.02), glass, 0.35, 1.28, -0.46);
  add(chArch, CB(5.05, 0.18, 3.55, 0.03), sandstone, 0.35, 2.18, 1.15);
  add(chArch, CB(5.16, 0.07, 3.66, 0.015), paleStone, 0.35, 2.3, 1.15);
  add(chArch, CB(3.6, 0.24, 0.65, 0.02), glass, 0.35, 2.34, 1.15);
  for (let i = 0; i < 6; i++) {
    const col = add(chArch, CB(0.08, 1.65, 0.08, 0.01), timber, -1.35 + i * 0.68, 1.26, -0.66);
    col.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
  }
  // Instanced vertical timber sun-screen louver fins across the court clerestory
  const louverT: InstanceTransform[] = [];
  for (let i = 0; i < 12; i++) {
    louverT.push({ x: -1.25 + i * 0.29, y: 2.36, z: 0.82 });
  }
  instancedMeshes(g, CB(0.035, 0.26, 0.09, 0.006), timber, louverT);
  // Justice Flame bronze pedestal on the Constitution Square forecourt
  add(chArch, C(0.28, 0.34, 0.2, 12), paleStone, -0.45, 0.52, -2.05);
  add(chArch, C(0.18, 0.22, 0.55, 12), bronze, -0.45, 0.88, -2.05);
  add(g, new THREE.SphereGeometry(0.085, 8, 8), G('#ffaa44', 1.6), -0.45, 1.24, -2.05);
  g.add(mergeByMaterial(chArch));
  const chSign = interpretiveSign('#d8a64a', ['CONSTITUTION', 'HILL']);
  chSign.position.set(2.4, 0.42, 3.2);
  chSign.scale.setScalar(0.32);
  g.add(chSign);
  addStreetLampSet(g, [
    {
      x: -1.65,
      y: 0.42,
      z: -0.95,
      kind: 'bollard',
      scale: 0.85,
      color: '#ffd990',
      poolRadius: 0.9,
    },
    { x: 0.35, y: 0.42, z: -0.95, kind: 'bollard', scale: 0.85, color: '#ffd990', poolRadius: 0.9 },
    { x: 2.35, y: 0.42, z: -0.95, kind: 'bollard', scale: 0.85, color: '#ffd990', poolRadius: 0.9 },
  ]);
  return g;
}

export function captureSite(): THREE.Group {
  const g = new THREE.Group();
  const grass = M('#7c8650', 0.96);
  const steel = M('#3b3f42', 0.56, 0.62);
  const pathStone = MWet('#948772', 0.86, 0.14, 0.04, 'stone');
  add(g, C(4.8, 5.2, 0.24, 64), grass, 0, 0.12, 0);

  // Curved Midlands approach pathway + viewing plinth
  add(g, CB(4.2, 0.12, 0.95, 0.03), pathStone, 0, 0.26, 2.35);
  add(g, CB(3.6, 0.16, 1.05, 0.04), MStone('#837763', 0.84), 0, 0.28, -0.5);

  // Marco Cianfanelli optical alignment sculpture: 45 laser-cut Corten steel flat blades
  // arranged across depth planes so their varied crest profiles align into a silhouette wall
  const bladeT: InstanceTransform[] = [];
  for (let i = 0; i < 45; i++) {
    const col = i % 9;
    const row = Math.floor(i / 9);
    const nx = (col - 4) / 4;
    const x = nx * 2.15 + Math.sin(row * 1.4 + col * 0.7) * 0.08;
    const z = -1.75 + row * 0.54;
    const archEnvelope = Math.max(0.28, 1 - Math.pow(nx * 0.85, 2));
    const crestOffset =
      0.55 * Math.exp(-Math.pow((x + 0.15) * 1.2, 2)) + 0.18 * Math.sin(col * 1.9 + row);
    const height = 1.45 + archEnvelope * 1.35 + crestOffset;
    bladeT.push({
      x,
      y: 0.34 + height / 2,
      z,
      sy: height,
      ry: nx * 0.12,
      rz: ((i % 3) - 1) * 0.015,
    });
  }
  instancedMeshes(g, CB(0.038, 1, 0.16, 0.006), steel, bladeT);

  const csSign = interpretiveSign('#c89a48', ['NELSON MANDELA', 'CAPTURE SITE']);
  csSign.position.set(1.65, 0.32, 2.45);
  csSign.scale.setScalar(0.32);
  g.add(csSign);
  const csTufts: InstanceTransform[] = [];
  for (let i = 0; i < 38; i++) {
    const ang = R(i * 17 + 13) * Math.PI * 2;
    const rad = 1.6 + R(i * 23 + 7) * 2.9;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    if (Math.abs(tx) < 2.2 && tz > 1.75) continue;
    if (Math.abs(tx) < 2.35 && tz > -2.0 && tz < 0.7) continue;
    csTufts.push({ x: tx, y: 0.24, z: tz, ry: ang, sy: 0.72 + R(i + 5) * 0.35 });
  }
  grassTufts(g, csTufts, ['#6d7c46', '#839154', '#5c6b3a']);
  addStreetLampSet(g, [
    { x: -1.4, y: 0.28, z: 1.35, kind: 'uplight', scale: 0.9, color: '#ffcf7d', coneHeight: 2.2 },
    { x: 0.0, y: 0.28, z: 1.35, kind: 'uplight', scale: 0.95, color: '#ffcf7d', coneHeight: 2.4 },
    { x: 1.4, y: 0.28, z: 1.35, kind: 'uplight', scale: 0.9, color: '#ffcf7d', coneHeight: 2.2 },
  ]);
  return g;
}

export function addo(): THREE.Group {
  const g = new THREE.Group();
  const ground = M('#9b8a51', 0.98);
  const treeMat = MBark('#53432c', 0.94);
  const leafMat = M('#697344', 0.94);
  add(g, C(5.3, 5.5, 0.2, 64), ground, 0, 0.1, 0);
  // Multi-cluster flat-topped spekboom & acacia canopies framing the dry thicket.
  const thicketGroup = new THREE.Group();
  const crownGeoMain = new THREE.IcosahedronGeometry(0.86, 1);
  const crownGeoSub = new THREE.IcosahedronGeometry(0.56, 0);
  const leafDarkMat = M('#556038', 0.96);
  const addThicketTree = (tx: number, tz: number, h: number, s: number) => {
    add(thicketGroup, C(0.14 * s, 0.22 * s, h, 8), treeMat, tx, 0.2 + h * 0.5, tz);
    // Forked secondary boughs under the crown
    for (const [dx, dz, tilt] of [
      [-0.28 * s, 0.18 * s, 0.48],
      [0.32 * s, -0.14 * s, -0.52],
    ] as const) {
      const bough = add(
        thicketGroup,
        C(0.055 * s, 0.09 * s, 0.85 * s, 6),
        treeMat,
        tx + dx * 0.5,
        0.2 + h - 0.12 * s,
        tz + dz * 0.5
      );
      bough.rotation.z = tilt;
      bough.rotation.x = dz * 0.4;
    }
    const cy = 0.2 + h + 0.18 * s;
    add(thicketGroup, crownGeoMain, leafMat, tx, cy, tz).scale.set(1.65 * s, 0.56 * s, 1.15 * s);
    add(
      thicketGroup,
      crownGeoSub,
      leafDarkMat,
      tx - 0.92 * s,
      cy - 0.1 * s,
      tz + 0.36 * s
    ).scale.set(1.25 * s, 0.52 * s, 1.0 * s);
    add(thicketGroup, crownGeoSub, leafMat, tx + 0.88 * s, cy - 0.06 * s, tz - 0.28 * s).scale.set(
      1.18 * s,
      0.48 * s,
      0.95 * s
    );
    add(
      thicketGroup,
      crownGeoSub,
      leafDarkMat,
      tx + 0.12 * s,
      cy + 0.22 * s,
      tz + 0.16 * s
    ).scale.set(1.3 * s, 0.42 * s, 0.92 * s);
  };
  addThicketTree(-3.0, -1.8, 2.05, 1.0);
  addThicketTree(3.1, 1.7, 1.45, 0.82);
  g.add(mergeByMaterial(thicketGroup));

  // Articulated Bush Elephant bull & calf grounded cleanly at disc top (y = 0.20)
  const addoMatriarch = elephant(g, -0.7, 0.2, 0.1, 1.9, 0.35);
  const addoCalf = elephant(g, 1.5, 0.2, -1.55, 1.12, -0.7);
  g.userData.tick = (t: number, dt = 0.016) => {
    addoMatriarch.userData.animate?.(t * 0.85, dt === 0);
    addoCalf.userData.animate?.(t * 0.9 + 1.6, dt === 0);
  };
  return g;
}

export function apartheidMuseum(): THREE.Group {
  const g = new THREE.Group();
  const concrete = MStone('#776d5f', 0.94);
  const darkConcrete = MStone('#3e4140', 0.9);
  const corten = M('#8a4b32', 0.78, 0.3);
  const glass = MGlass('#67818a', 0.36, 0.5);
  const pale = MPlaster('#c3b69e', 0.82);

  // Two low, contrasting gallery wings frame an angled entry court.
  add(g, CB(3.2, 2.35, 3.8, 0.08), concrete, -2.15, 1.2, -0.55);
  add(g, CB(2.8, 2.7, 3.0, 0.08), darkConcrete, 2.25, 1.35, -0.7);
  add(g, CB(3.45, 0.18, 4.05, 0.04), corten, -2.15, 2.42, -0.55);
  add(g, CB(3.0, 0.2, 3.2, 0.04), pale, 2.25, 2.75, -0.7);
  add(g, CB(0.16, 2.0, 2.5, 0.02), glass, 0.05, 1.05, 0.6);
  add(g, CB(5.7, 0.1, 0.22, 0.02), pale, 0, 0.16, 2.8);
  // Deeply inset glazing breaks up the monolithic gallery fronts without
  // losing the severe concrete / corten contrast at miniature scale.
  for (const x of [-3.15, -2.15, -1.15]) {
    facadeWindow(g, {
      x,
      y: 1.22,
      z: 1.39,
      width: 0.46,
      height: 1.05,
      depth: 0.13,
      frame: '#8f8575',
      glass: '#25343a',
    });
  }
  for (const x of [1.25, 2.25, 3.25]) {
    facadeWindow(g, {
      x,
      y: 1.3,
      z: 0.84,
      width: 0.42,
      height: 1.3,
      depth: 0.13,
      frame: '#77766f',
      glass: '#30434a',
    });
  }
  // Corten fins catch a thin highlight along the open memorial court.
  const courtFins = [-0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72].map((x, i) => ({
    x,
    y: 1.05,
    z: 1.02,
    sx: 0.6,
    sy: i % 2 ? 1.35 : 1.7,
    sz: 1,
  }));
  instancedMeshes(g, CB(0.035, 1, 0.08, 0.008), corten, courtFins);
  // A weathered outdoor wall and a narrow passage suggest the exhibition route.
  add(g, CB(0.28, 2.0, 4.2, 0.02), darkConcrete, -0.25, 1.05, -2.55);
  add(g, B(1.3, 0.06, 0.05), corten, 0.95, 1.7, 0.85);
  return g;
}

export function mandelaHouse(): THREE.Group {
  const g = new THREE.Group();
  const brick = M('#8b4937', 0.92);
  const mortar = MStone('#b5a58d', 0.88);
  const roof = M('#3d4241', 0.72, 0.42);
  const trim = MPlaster('#d6cbb4', 0.86);
  const ground = M('#667344', 0.98);

  add(g, C(4.8, 5.2, 0.18, 64), ground, 0, 0.09, 0);
  add(g, CB(3.6, 1.7, 2.8, 0.04), brick, 0, 1.0, -0.2);
  // A true Cape vernacular gable roof replaces the generic four-sided cone;
  // projecting eaves and a crisp verge make the house read at diorama scale.
  add(g, gableRoofGeo(3.9, 3.05, 0.72, 0.14), roof, 0, 1.82, -0.2);
  const verge = MPlaster('#d6cbb4', 0.86);
  [-1, 1].forEach((side) => {
    const bar = add(g, CB(2.05, 0.075, 0.07, 0.012), verge, side * 0.97, 2.19, 1.39);
    bar.rotation.z = -side * 0.35;
  });
  // Paired recessed sash windows with deep pale surrounds and time-driven panes.
  for (const x of [-1.12, 1.08]) {
    facadeWindow(g, {
      x,
      y: 1.18,
      z: 1.23,
      width: 0.5,
      height: 0.68,
      depth: 0.13,
      frame: '#d6cbb4',
      glass: '#263a40',
    });
  }
  add(g, CB(0.72, 0.88, 0.1, 0.02), trim, 0, 0.94, 1.28);
  add(g, CB(0.42, 0.68, 0.12, 0.02), brick, 0, 0.92, 1.34);
  add(g, CB(0.13, 0.11, 0.04, 0.01), mortar, 0.13, 0.95, 1.41);
  // A small covered stoep, chimney and path establish a believable front entry.
  add(g, CB(1.38, 0.08, 0.66, 0.018), trim, 0, 1.72, 1.55);
  [-0.58, 0.58].forEach((x) => add(g, CB(0.07, 0.72, 0.07, 0.01), trim, x, 1.34, 1.81));
  add(g, CB(0.36, 0.62, 0.38, 0.025), brick, 1.2, 2.28, -0.92);
  add(g, CB(0.52, 0.1, 0.62, 0.02), roof, 1.2, 2.62, -0.92);
  add(g, CB(0.9, 0.08, 1.4, 0.015), MStone('#8d806e', 0.88), 0.02, 0.17, 2.8);
  // Short garden wall and a small street-side plaque.
  add(g, CB(3.8, 0.52, 0.16, 0.025), mortar, 0, 0.38, 2.05);
  add(g, CB(0.34, 0.22, 0.035, 0.005), roof, -1.35, 1.3, 1.25);
  return g;
}

export function durbanBotanicGardens(): THREE.Group {
  const g = new THREE.Group();
  const grass = M('#62764a', 0.98);
  const trunk = MBark('#58432e', 0.95);
  const foliage = M('#3e6e43', 0.94);
  const foliageLight = M('#668447', 0.92);
  const glass = MGlass('#71959a', 0.34, 0.42);
  const frame = M('#59645c', 0.78, 0.32);
  const water = MWater('#477d7d', 0.24, 0.36);

  add(g, C(5.2, 5.4, 0.18, 64), grass, 0, 0.09, 0);
  // Mature subtropical canopy trees.
  const treeSpecs = [
    [-3.2, -2.1, 2.5, 1.5],
    [3.0, -2.4, 2.2, 1.4],
    [-3.0, 2.4, 1.9, 1.2],
    [3.2, 2.2, 2.4, 1.55],
  ] as const;
  for (const [x, z, height, radius] of treeSpecs) {
    add(g, C(0.15, 0.19, height, 10), trunk, x, 0.18 + height / 2, z);
    const crown = add(g, new THREE.SphereGeometry(radius, 16, 12), foliage, x, 0.3 + height, z);
    crown.scale.set(1.15, 0.72, 1.0);
    add(
      g,
      new THREE.SphereGeometry(radius * 0.62, 12, 9),
      foliageLight,
      x + 0.42,
      0.42 + height,
      z - 0.24
    );
  }
  // Small Victorian glasshouse and reflecting pond. A pitched glazed roof,
  // ridge and regularly spaced mullions give the greenhouse its own silhouette.
  add(g, CB(2.3, 0.12, 1.8, 0.025), frame, 0, 0.28, -0.6);
  add(g, new THREE.BoxGeometry(2.15, 0.86, 1.5), glass, 0, 0.79, -0.6);
  add(g, CB(2.35, 0.08, 1.9, 0.02), frame, 0, 1.34, -0.6);
  add(g, gableRoofGeo(2.38, 1.88, 0.46, 0.04), glass, 0, 1.37, -0.6);
  add(g, CB(0.055, 0.06, 1.95, 0.01), frame, 0, 1.83, -0.6);
  const mullions: InstanceTransform[] = [];
  for (let i = 0; i < 7; i++) mullions.push({ x: -0.96 + i * 0.32, y: 0.8, z: 0.18 });
  instancedMeshes(g, CB(0.035, 0.9, 0.045, 0.008), frame, mullions);
  add(g, CB(2.2, 0.045, 0.05, 0.008), frame, 0, 0.43, 0.18);
  add(g, C(1.45, 1.9, 0.12, 32), water, 0, 0.13, 1.35);
  return g;
}

export function hectorPieterson(): THREE.Group {
  const g = new THREE.Group();
  const hpArch = new THREE.Group();
  const brick = MStone('#985f48', 0.9);
  const darkStone = MStone('#444340', 0.86);
  const bronze = M('#68553e', 0.38, 0.72);
  const steel = M('#c6ccd2', 0.32, 0.78);
  const pale = MPlaster('#c9b998', 0.82);

  add(g, C(5.2, 5.3, 0.18, 64), M('#77764e', 0.98), 0, 0.09, 0);
  // Museum entrance and memorial wall in the red-brick language of Soweto.
  add(hpArch, CB(4.2, 1.9, 2.6, 0.06), brick, 0.2, 1.05, -1.3);
  add(hpArch, CB(2.2, 1.15, 0.12, 0.025), darkStone, 0.2, 1.12, 0.04);
  add(hpArch, CB(3.4, 0.15, 2.9, 0.025), pale, 0.2, 2.06, -1.3);
  // Horizontal shadow-gap cornice band along the museum crown
  add(hpArch, CB(4.32, 0.08, 2.7, 0.015), darkStone, 0.2, 1.94, -1.3);
  // Brick piers and a deeply recessed entrance add a human-scale rhythm
  for (const x of [-1.55, -0.75, 0.05, 0.85, 1.65]) {
    add(hpArch, CB(0.1, 1.55, 0.1, 0.012), brick, x, 1.12, 0.03);
  }
  add(hpArch, CB(2.45, 0.1, 0.38, 0.018), darkStone, 0.2, 1.75, 0.22);
  add(hpArch, CB(1.5, 0.09, 0.03, 0.006), bronze, 0.2, 1.78, 0.42);
  facadeWindow(g, {
    x: 0.2,
    y: 1.13,
    z: 0.115,
    width: 0.58,
    height: 0.92,
    depth: 0.1,
    frame: '#766b5f',
    glass: '#18252a',
  });
  // Dark granite reflecting pool with stone coping kerb along the memorial forecourt
  add(hpArch, CB(2.95, 0.1, 1.25, 0.02), darkStone, 0.7, 0.21, 1.38);
  add(g, CB(2.65, 0.05, 0.96, 0.008), MWater('#1f3b44', 0.08, 0.26), 0.7, 0.25, 1.38);
  // Iconic Sam Nzima photograph bronze sculptural trio: Mbuyisa Makhubo carrying Hector,
  // with Antoinette Sithole striding beside on the stepped granite plinth.
  add(hpArch, CB(2.8, 0.52, 0.44, 0.04), darkStone, -2.35, 0.42, 1.4);
  const adultBody = add(hpArch, C(0.14, 0.16, 0.68, 10), bronze, -2.35, 1.18, 1.4);
  adultBody.rotation.z = -0.14;
  add(hpArch, new THREE.SphereGeometry(0.16, 12, 10), bronze, -2.23, 1.66, 1.4).scale.set(
    0.88,
    1.05,
    0.85
  );
  // Cradling forearms supporting Hector
  for (const s of [-1, 1]) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.3, 1.38, 1.4 + s * 0.16),
      new THREE.Vector3(-2.1, 1.28, 1.4 + s * 0.17),
      new THREE.Vector3(-1.92, 1.34, 1.4 + s * 0.12),
    ]);
    add(hpArch, new THREE.TubeGeometry(armCurve, 6, 0.042, 6), bronze);
  }
  const carriedChild = add(hpArch, C(0.095, 0.115, 0.64, 10), bronze, -1.94, 1.46, 1.4);
  carriedChild.rotation.z = Math.PI / 2 - 0.14;
  add(hpArch, new THREE.SphereGeometry(0.12, 10, 8), bronze, -1.62, 1.51, 1.4);
  for (const side of [-1, 1]) {
    const leg = add(
      hpArch,
      C(0.068, 0.092, 0.48, 8),
      bronze,
      -2.48 + side * 0.1,
      0.74,
      1.4 + side * 0.05
    );
    leg.rotation.z = side * 0.22;
  }
  // Antoinette Sithole running beside in pleated uniform with raised hand
  add(hpArch, C(0.08, 0.16, 0.44, 10), bronze, -1.55, 1.0, 1.52);
  add(hpArch, C(0.085, 0.095, 0.26, 8), bronze, -1.53, 1.34, 1.52);
  add(hpArch, new THREE.SphereGeometry(0.095, 10, 8), bronze, -1.52, 1.54, 1.52);
  const sisterArm = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.53, 1.38, 1.58),
    new THREE.Vector3(-1.42, 1.46, 1.62),
    new THREE.Vector3(-1.35, 1.56, 1.6),
  ]);
  add(hpArch, new THREE.TubeGeometry(sisterArm, 6, 0.032, 5), bronze);
  // Memorial wall, steel flagpole & instanced memorial garden bollards
  add(hpArch, CB(4.0, 0.82, 0.14, 0.025), pale, 2.55, 0.52, 2.45);
  add(hpArch, CB(4.12, 0.08, 0.22, 0.015), darkStone, 2.55, 0.96, 2.45);
  add(hpArch, C(0.035, 0.05, 3.1, 8), steel, -3.55, 1.72, -0.3);
  add(hpArch, C(0.16, 0.2, 0.16, 8), darkStone, -3.55, 0.24, -0.3);
  const memPaverT: InstanceTransform[] = [];
  for (let i = 0; i < 6; i++) {
    memPaverT.push({ x: -1.6 + i * 0.85, y: 0.2, z: 2.95 });
  }
  instancedMeshes(g, CB(0.55, 0.05, 0.36, 0.01), darkStone, memPaverT);
  g.add(mergeByMaterial(hpArch));
  return g;
}

export function pilgrimsRest(): THREE.Group {
  const g = new THREE.Group();
  const prArch = new THREE.Group();
  const timber = MWood('#60432e', 0.88);
  const darkWood = MWood('#462f1f', 0.9);
  const iron = M('#424746', 0.72, 0.34);
  const redIron = M('#7c3a2d', 0.68, 0.26);
  const plaster = MPlaster('#c7b99c', 0.86);
  const stone = MStone('#85755f', 0.9);
  const trim = MWood('#e3dac7', 0.76);
  const glass = MGlass('#66828a', 0.4, 0.46);

  add(g, C(5.2, 5.4, 0.18, 64), M('#68714c', 0.98), 0, 0.09, 0);
  for (const [x, z, width, height, roofMat] of [
    [-2.4, -1.5, 1.85, 1.22, redIron],
    [0.15, -2.25, 2.05, 1.42, iron],
    [2.35, -0.7, 1.7, 1.14, redIron],
  ] as const) {
    const depth = 1.32;
    add(prArch, CB(width + 0.1, 0.12, depth + 0.1, 0.02), stone, x, 0.22, z);
    add(
      prArch,
      CB(width, height, depth, 0.035),
      x === 0.15 ? plaster : timber,
      x,
      0.24 + height / 2,
      z
    );
    // Crisp gabled corrugated-iron pitched roof + overhanging timber stoep canopy
    add(prArch, gableRoofGeo(width + 0.22, 0.48, depth + 0.22), roofMat, x, 0.24 + height, z);
    const veranda = add(
      prArch,
      CB(width + 0.18, 0.06, 0.56, 0.014),
      roofMat,
      x,
      0.99,
      z + depth * 0.5 + 0.22
    );
    veranda.rotation.x = 0.2;
    for (const px of [-width * 0.44, 0, width * 0.44]) {
      add(prArch, CB(0.055, 0.74, 0.055, 0.01), trim, x + px, 0.59, z + depth * 0.5 + 0.44);
    }
    // Raised timber veranda deck + stone hearth chimney
    add(prArch, CB(width + 0.16, 0.12, 0.52, 0.02), darkWood, x, 0.26, z + depth * 0.5 + 0.22);
    add(
      prArch,
      CB(0.24, height + 0.68, 0.24, 0.02),
      stone,
      x - width * 0.38,
      0.22 + (height + 0.68) / 2,
      z - depth * 0.34
    );
    add(
      prArch,
      CB(0.32, 0.07, 0.32, 0.015),
      darkWood,
      x - width * 0.38,
      0.22 + height + 0.71,
      z - depth * 0.34
    );
    add(prArch, CB(0.34, 0.7, 0.06, 0.015), darkWood, x, 0.59, z + depth * 0.5 + 0.01);
    for (const dx of [-0.5, 0.5]) {
      add(prArch, CB(0.28, 0.3, 0.05, 0.01), trim, x + dx, 0.94, z + depth * 0.5);
      add(prArch, CB(0.22, 0.24, 0.06, 0.008), glass, x + dx, 0.94, z + depth * 0.5 + 0.01);
    }
  }
  // Timber gold-mine A-frame headgear + spoked upper sheave wheel + hoist cable
  for (const dx of [-0.55, 0.55]) {
    add(prArch, CB(0.14, 2.3, 0.14, 0.02), timber, -3.25 + dx, 1.25, 2.4);
    const brace = add(prArch, CB(0.11, 2.25, 0.11, 0.016), darkWood, -3.25 + dx, 1.18, 1.72);
    brace.rotation.x = -0.52;
  }
  add(prArch, CB(1.42, 0.15, 0.22, 0.02), timber, -3.25, 2.34, 2.4);
  const sheaveRim = add(
    prArch,
    new THREE.TorusGeometry(0.36, 0.045, 8, 20),
    iron,
    -3.25,
    2.02,
    2.4
  );
  sheaveRim.rotation.y = Math.PI / 2;
  for (let a = 0; a < 3; a++) {
    const spoke = add(prArch, CB(0.032, 0.68, 0.032, 0.006), iron, -3.25, 2.02, 2.4);
    spoke.rotation.x = (a * Math.PI) / 3;
  }
  add(prArch, C(0.09, 0.09, 0.28, 10).rotateZ(Math.PI / 2), iron, -3.25, 2.02, 2.4);
  add(prArch, C(0.016, 0.016, 1.82, 6), iron, -3.25, 1.11, 2.4);
  // Vintage ore-cart rails & instanced timber sleepers beneath the headgear
  const tieT: InstanceTransform[] = [];
  for (let i = 0; i < 10; i++) {
    tieT.push({ x: -1.8 + i * 0.42, y: 0.195, z: 2.38 });
  }
  instancedMeshes(g, CB(0.08, 0.035, 0.56, 0.006), darkWood, tieT);
  [-0.18, 0.18].forEach((rz) =>
    add(prArch, CB(4.1, 0.035, 0.035, 0.005), iron, 0.1, 0.22, 2.38 + rz)
  );
  // Small steel ore-cart hopper resting on the mine rails
  add(prArch, CB(0.54, 0.28, 0.4, 0.02), iron, 0.55, 0.42, 2.38);
  add(prArch, CB(0.6, 0.05, 0.44, 0.01), darkWood, 0.55, 0.56, 2.38);
  g.add(mergeByMaterial(prArch));
  return g;
}

export function mapOfAfricaViewpoint(): THREE.Group {
  const g = new THREE.Group();
  const ground = M('#61764c', 0.97);
  const lookoutStone = MStone('#77705b', 0.9);
  const deckWood = MWood('#7c5838', 0.86);
  const water = MWater('#287f89', 0.16, 0.3, 1, { x: 0.6, z: 0.7, speed: 0.7 });
  add(g, C(5.3, 5.5, 0.18, 64), ground, 0, 0.09, 0);

  // Outeniqua sandstone gorge cliffs framing the Kaaimans River meander bend
  rock(g, 1.8, 1.4, 2.2, -3.5, -2.5, '#686b56', '#8a8268', 0.12, 0.3);
  rock(g, 2.1, 1.65, 2.4, 0.0, -3.45, '#686b56', '#8a8268', 0.12, 0.3);
  rock(g, 1.85, 1.45, 2.1, 3.4, -2.5, '#686b56', '#8a8268', 0.12, 0.3);
  rock(g, 1.15, 0.85, 1.35, -3.7, 1.1, '#5d664f', '#7e7860', 0.1, 0.28);
  rock(g, 1.2, 0.88, 1.4, 3.6, 1.4, '#5d664f', '#7e7860', 0.1, 0.28);

  // Broad Kaaimans river loop below the gorge escarpment
  const riverPoints = [
    new THREE.Vector3(-4.6, 0, 2.6),
    new THREE.Vector3(-2.5, 0, 1.8),
    new THREE.Vector3(-0.8, 0, 0.15),
    new THREE.Vector3(1.2, 0, -0.55),
    new THREE.Vector3(2.7, 0, 0.55),
    new THREE.Vector3(3.1, 0, 2.2),
    new THREE.Vector3(1.0, 0, 3.1),
    new THREE.Vector3(-1.2, 0, 2.15),
    new THREE.Vector3(-2.9, 0, 0.7),
    new THREE.Vector3(-4.6, 0, 2.6),
  ];
  const river = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(riverPoints, true),
    80,
    0.42,
    10,
    true
  );
  river.scale(1, 0.12, 1);
  add(g, river, water, 0, 0.2, 0);

  for (const [x, z, scale] of [
    [-3.9, -2.6, 1.15],
    [-2.5, -3.2, 0.95],
    [2.4, -3.1, 1.05],
    [3.6, -2.5, 1.2],
    [-3.9, 3.6, 0.9],
    [4.0, 3.5, 1.0],
  ] as const) {
    tree(g, x, z, scale, 1.1);
  }

  // Timber & sandstone headland lookout deck cantilevered from the north ridge
  add(g, CB(2.3, 0.14, 1.05, 0.03), deckWood, 0, 1.48, -3.55);
  add(g, CB(2.1, 0.08, 0.88, 0.02), lookoutStone, 0, 1.38, -3.65);
  for (const x of [-0.92, 0.92]) {
    add(g, CB(0.12, 1.25, 0.12, 0.015), lookoutStone, x, 0.82, -3.55);
  }
  add(g, CB(2.2, 0.06, 0.06, 0.01), deckWood, 0, 1.76, -3.08);
  for (const rx of [-1.05, -0.35, 0.35, 1.05]) {
    add(g, CB(0.05, 0.24, 0.05, 0.008), deckWood, rx, 1.65, -3.08);
  }
  const mapSign = interpretiveSign('#d8a64a', ['MAP OF AFRICA', 'WILDERNESS']);
  mapSign.position.set(0.65, 1.55, -3.25);
  mapSign.scale.setScalar(0.28);
  g.add(mapSign);
  return g;
}

export function hogsback(): THREE.Group {
  const g = new THREE.Group();
  const ridgeRock = MStone('#687361', 0.9);
  const water = MWater('#4d9ba0', 0.18, 0.32, 1, { x: 0.5, z: 0.8, speed: 0.9 });
  const cascadeMat = MCascade('#eef6fa', 0.88);
  const moss = M('#536b43', 0.98);
  add(g, C(5.3, 5.5, 0.18, 64), M('#536646', 0.98), 0, 0.09, 0);

  // Layered Amathole cliff amphitheatre & mossy shelf boulders
  for (let i = 0; i < 5; i++) {
    const cx = -3.8 + i * 1.9;
    const h = 3.1 + (i % 2) * 0.75;
    rock(g, 1.45, h * 0.55, 1.15, cx, -2.95, '#616e5a', '#7c856b', 0.14, 0.35);
  }
  add(g, CB(1.85, 0.65, 0.95, 0.06), ridgeRock, 0.25, 1.65, -1.95);

  // Multi-tier Madonna & Child cascading waterfall & swirling turquoise plunge basin
  add(g, CB(0.54, 1.35, 0.12, 0.02), cascadeMat, 0.25, 2.42, -1.78);
  add(g, CB(0.66, 1.45, 0.14, 0.02), cascadeMat, 0.25, 0.98, -1.42).rotation.x = 0.22;
  add(g, C(1.15, 1.35, 0.14, 24), water, 0.25, 0.2, -0.75);
  const splashDrift = drift(
    g,
    24,
    '#e8f6ff',
    0.11,
    (i, t) => {
      const k = (t * 0.65 + R(i * 5)) % 1;
      return [0.25 + Math.sin(i * 1.7) * 0.55, 0.28 + Math.sin(k * Math.PI) * 0.42, -0.8 + k * 0.4];
    },
    0.45
  );

  for (const [x, z, scale] of [
    [-3.9, 0.6, 1.2],
    [-2.9, 2.7, 1.0],
    [3.4, 0.3, 1.25],
    [3.8, 2.4, 1.1],
  ] as const) {
    yellowwood(g, x, 0.12, z, scale);
  }
  for (const [x, z] of [
    [-1.8, 2.7],
    [2.0, 2.8],
    [-3.9, -1.7],
    [3.7, -1.4],
  ] as const) {
    add(g, new THREE.SphereGeometry(0.58, 12, 8), moss, x, 0.72, z).scale.set(1.1, 0.75, 1.0);
  }
  g.userData.tick = (t: number) => {
    splashDrift(t);
  };
  return g;
}

export function valleyOfDesolation(): THREE.Group {
  const g = new THREE.Group();
  const earth = M('#90704f', 0.98);
  const rockMat = MStone('#745e4c', 0.92);
  const sunlit = MStone('#a18768', 0.88);
  const scrub = M('#687345', 0.96);
  add(g, C(5.3, 5.5, 0.2, 64), earth, 0, 0.1, 0);

  // Layered Camdeboo escarpment cliff backdrop behind the fractured dolerite spires
  for (let i = 0; i < 5; i++) {
    const x = -3.6 + i * 1.8;
    rock(g, 1.35, 1.45 + (i % 2) * 0.4, 0.95, x, -2.8, '#7d6552', '#a88c6c', 0.14, 0.35);
  }

  // Tall fractured hexagonal basalt/dolerite columns + stepped joint caps batched by material
  const spireGroup = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const x = -3.2 + i * 0.8;
    const height = 1.9 + ((i * 7) % 5) * 0.42;
    const z = -0.15 - (i % 3) * 0.65;
    const r = 0.28 + (i % 2) * 0.05;
    const colMat = i % 2 ? rockMat : sunlit;
    const shaft = add(spireGroup, C(r * 0.88, r * 1.06, height, 6), colMat, x, 0.2 + height / 2, z);
    shaft.rotation.z = ((i % 3) - 1) * 0.04;
    shaft.rotation.y = i * 0.35;
    // Jointed cap block resting on top fissure
    const cap = add(
      spireGroup,
      C(r * 0.76, r * 0.88, 0.26, 6),
      sunlit,
      x + ((i % 3) - 1) * 0.04,
      0.26 + height,
      z
    );
    cap.rotation.y = i * 0.45;
  }
  g.add(mergeByMaterial(spireGroup));

  // Karoo talus scree boulders + cliff-edge stone lookout terrace
  const screeT: InstanceTransform[] = [];
  for (let i = 0; i < 18; i++) {
    screeT.push({
      x: -3.6 + i * 0.42,
      y: 0.24,
      z: 0.65 + (i % 3) * 0.35,
      ry: i * 0.9,
      sx: 0.24 + (i % 2) * 0.1,
      sy: 0.14,
      sz: 0.22,
    });
  }
  scatterRocks(g, screeT, '#7a6350', '#9f8566');
  add(g, CB(1.5, 0.16, 0.75, 0.03), sunlit, 2.2, 0.32, 2.5);
  railing(g, 0.62, 2.2, 0.5, 2.5, M('#594c3d', 0.82), 8, 0.22, 0.02);

  // Sculpted flat-topped Karoo acacias with distinct bark trunks and multi-lobe crowns
  const karooBark = MBark('#5d4837', 0.92);
  const karooLeafDark = M('#586238', 0.96);
  const karooGroup = new THREE.Group();
  const karooLobeMain = new THREE.IcosahedronGeometry(0.42, 1);
  const karooLobeSub = new THREE.IcosahedronGeometry(0.28, 0);
  for (const [x, z] of [
    [-3.1, 2.2],
    [2.8, 2.4],
  ] as const) {
    add(karooGroup, C(0.08, 0.13, 0.78, 7), karooBark, x, 0.58, z);
    add(karooGroup, karooLobeMain, scrub, x, 1.06, z).scale.set(1.28, 0.48, 1.0);
    add(karooGroup, karooLobeSub, karooLeafDark, x - 0.38, 1.0, z + 0.16).scale.set(
      1.15,
      0.46,
      0.95
    );
    add(karooGroup, karooLobeSub, scrub, x + 0.34, 1.02, z - 0.12).scale.set(1.05, 0.44, 0.92);
  }
  g.add(mergeByMaterial(karooGroup));
  const canyonMist = drift(
    g,
    20,
    '#e8dcc8',
    0.14,
    (i, t) => [((t * 0.25 + i * 0.8) % 6) - 3, 0.65 + (i % 3) * 0.22, -0.9 + (i % 4) * 0.35],
    0.32
  );
  g.userData.tick = (t: number) => {
    canyonMist(t);
  };
  return g;
}

export function namaqualand(): THREE.Group {
  const g = new THREE.Group();
  const sand = M('#aa8e6c', 0.98);
  const rockMat = MStone('#8a755e', 0.92);
  add(g, C(5.3, 5.5, 0.18, 64), sand, 0, 0.09, 0);
  add(g, new THREE.SphereGeometry(1.0, 20, 14), rockMat, -3.3, 0.48, -2.0).scale.set(
    1.5,
    0.46,
    0.9
  );
  add(g, new THREE.SphereGeometry(0.8, 18, 12), rockMat, 3.0, 0.4, 2.0).scale.set(1.3, 0.38, 0.86);
  const flowerColors = ['#f3c84b', '#f5e8c4', '#e88848', '#c984a2', '#de735b'];
  const stemT: InstanceTransform[] = [];
  const bloomBuckets: InstanceTransform[][] = flowerColors.map(() => []);
  for (let i = 0; i < 64; i++) {
    const a = i * 2.399;
    const r = 0.7 + (((i * 37) % 100) / 100) * 3.7;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x + 3.3, z + 2.0) < 1.4 || Math.hypot(x - 3.0, z - 2.0) < 1.2) continue;
    const stemHeight = 0.22 + (i % 4) * 0.07;
    const bloomScale = 0.11 + (i % 3) * 0.018;
    stemT.push({ x, y: 0.18 + stemHeight / 2, z, sy: stemHeight });
    bloomBuckets[i % flowerColors.length].push({
      x,
      y: 0.19 + stemHeight,
      z,
      sx: bloomScale,
      sy: bloomScale * 0.48,
      sz: bloomScale,
    });
  }
  instancedMeshes(g, C(0.018, 0.024, 1, 5), M('#64723c', 0.98), stemT);
  const bloomUnitGeo = new THREE.SphereGeometry(1, 8, 6);
  flowerColors.forEach((col, idx) => {
    instancedMeshes(g, bloomUnitGeo, M(col, 0.76), bloomBuckets[idx]);
  });
  return g;
}

export function orlando(): THREE.Group {
  const g = orlandoBase();
  const pal = ['#b85e50', '#be8655', '#c9a54b', '#458f96', '#6a7478', '#a4a798'];

  const towerRims = new THREE.Group();
  const concrete = MStone('#a4a798', 0.86);
  const basinMat = MWater('#263438', 0.14, 0.25);
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 32; i++) {
    const u = i / 32;
    const flare = u < 0.5 ? 1.85 * Math.pow(1 - 2 * u, 1.8) : 1.3 * Math.pow(2 * u - 1, 1.8);
    profile.push(new THREE.Vector2(0.95 + flare, u * 6.4));
  }
  const sharedTowerGeo = new THREE.LatheGeometry(profile, 48);
  let tower = 0;
  g.traverse((o) => {
    if (
      o instanceof THREE.Mesh &&
      o.geometry instanceof THREE.LatheGeometry &&
      o.material instanceof THREE.MeshStandardMaterial
    ) {
      if (!o.geometry.userData?.sharedResource) o.geometry.dispose();
      if (!o.material.userData?.sharedResource) o.material.dispose();
      o.geometry = sharedTowerGeo;
      o.position.y = 0.72;
      o.scale.setScalar(0.85);
      o.material = new THREE.MeshStandardMaterial({
        map: coolingTowerMural(tower++),
        roughness: 0.78,
        ...surfaceDetail('plaster', 0.015),
        side: THREE.DoubleSide,
      });

      // Waist & lip concrete compression rims calibrated to scale 0.85 & base y=0.72
      add(
        towerRims,
        new THREE.TorusGeometry(0.81, 0.035, 6, 32).rotateX(Math.PI / 2),
        concrete,
        o.position.x,
        3.44,
        0
      );
      add(
        towerRims,
        new THREE.TorusGeometry(1.91, 0.045, 6, 36).rotateX(Math.PI / 2),
        concrete,
        o.position.x,
        6.16,
        0
      );

      // Dark water-catchment cooling basin + 28 diagonal V-strut concrete stilts
      add(towerRims, C(2.42, 2.42, 0.07, 32), basinMat, o.position.x, 0.22, 0);
      add(
        towerRims,
        new THREE.TorusGeometry(2.44, 0.055, 6, 32).rotateX(Math.PI / 2),
        concrete,
        o.position.x,
        0.24,
        0
      );
      const strutSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
      for (let k = 0; k < 14; k++) {
        const a0 = (k / 14) * Math.PI * 2;
        const a1 = ((k + 0.5) / 14) * Math.PI * 2;
        const a2 = ((k + 1) / 14) * Math.PI * 2;
        const rBot = 2.34;
        const rTop = 2.34;
        strutSegs.push([
          [o.position.x + rBot * Math.cos(a0), 0.22, rBot * Math.sin(a0)],
          [o.position.x + rTop * Math.cos(a1), 0.74, rTop * Math.sin(a1)],
        ]);
        strutSegs.push([
          [o.position.x + rBot * Math.cos(a2), 0.22, rBot * Math.sin(a2)],
          [o.position.x + rTop * Math.cos(a1), 0.74, rTop * Math.sin(a1)],
        ]);
      }
      cableBatch(g, strutSegs, 0.042, concrete);
    }
  });
  g.add(mergeByMaterial(towerRims));

  // Sky platform with volumetric steel handrails, underside truss & tower-rim hangers (ZERO lines()!)
  const deckY = 5.02;
  const railMat = M('#e8ecef', 0.45, 0.65);
  const steelMat = M('#666b74', 0.45, 0.72);
  const darkSteel = M('#32363d', 0.45, 0.75);
  add(g, CB(2.6, 0.09, 0.66, 0.015), M('#3d444e', 0.55, 0.5), 0, deckY, 0);
  add(g, CB(2.6, 0.05, 0.72, 0.012), M('#d8d4ca', 0.85), 0, deckY + 0.07, 0);
  const railSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
  [-0.33, 0.33].forEach((z) => {
    railSegs.push([
      [-1.25, deckY + 0.42, z],
      [1.25, deckY + 0.42, z],
    ]);
    for (let i = 0; i <= 6; i++) {
      const x = -1.25 + i * (2.5 / 6);
      railSegs.push([
        [x, deckY + 0.1, z],
        [x, deckY + 0.42, z],
      ]);
    }
  });
  cableBatch(g, railSegs, 0.016, railMat);
  const trussSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
  for (let i = 0; i < 6; i++) {
    const x = -1.2 + i * 0.4;
    trussSegs.push([
      [x, deckY - 0.05, 0],
      [x + 0.4, deckY - 0.26, 0],
    ]);
    trussSegs.push([
      [x + 0.4, deckY - 0.26, 0],
      [x + 0.8, deckY - 0.05, 0],
    ]);
  }
  cableBatch(g, trussSegs, 0.018, steelMat);
  cableBatch(
    g,
    [
      [
        [-1.18, deckY + 0.12, 0],
        [-0.52, 6.12, 0],
      ],
      [
        [1.18, deckY + 0.12, 0],
        [0.52, 6.12, 0],
      ],
    ],
    0.022,
    darkSteel
  );

  // Dense instanced Soweto township homes seated flush on outer Highveld relief
  const houseT: InstanceTransform[] = [];
  const roofT: InstanceTransform[] = [];
  const housePts: Array<[number, number]> = [];
  const parkedZones: ReadonlyArray<readonly [number, number]> = [
    [-2.85, 2.65],
    [2.85, 2.65],
    [0.0, 4.18],
  ];
  for (let ix = -4; ix <= 4; ix++) {
    for (let iz = -4; iz <= 4; iz++) {
      const x = ix * 1.45 + (R(ix * 9 + iz + 40) - 0.5) * 0.22;
      const z = iz * 1.45 + (R(ix * 3 + iz * 7 + 40) - 0.5) * 0.22;
      const rad = Math.hypot(x, z);
      if (rad > 6.9 || (rad > 4.35 && rad < 5.35)) continue;
      if (Math.hypot(x + 2.4, z) < 2.45 || Math.hypot(x - 2.4, z) < 2.45) continue;
      if (Math.abs(x) < 2.1 && z > 2.2) continue;
      if (parkedZones.some(([px, pz]) => Math.hypot(x - px, z - pz) < 1.15)) continue;
      const gy = orlandoGroundHeight(x, z);
      const ry = (R(ix * 5 + iz * 11 + 40) - 0.5) * 0.5;
      housePts.push([x, z]);
      houseT.push({ x, y: gy + 0.21, z, ry });
      roofT.push({ x, y: gy + 0.42, z, ry });
    }
  }
  instancedMeshes(g, CB(0.66, 0.42, 0.5, 0.02), MPlaster('#ddd9cb', 0.8), houseT, pal);
  instancedMeshes(g, gableRoofGeo(0.68, 0.52, 0.16, 0.03), M('#6a7478', 0.62, 0.68), roofT, [
    '#6a7478',
    '#b85e50',
    '#458f96',
    '#c8b48a',
  ]);

  // Soccer pitch kept strictly inside the r = 4.58 concrete ring road kerb
  const pz = 3.05;
  const hw = 1.45;
  const hd = 0.84;
  const chalk = MPlaster('#f4f4f2', 0.82);
  add(g, CB(hw * 2 + 0.14, 0.03, hd * 2 + 0.14, 0.01), M('#4f7a3c', 0.95), 0, 0.225, pz);
  const yL = 0.244;
  add(g, CB(hw * 2, 0.01, 0.04, 0.002), chalk, 0, yL, pz - hd);
  add(g, CB(hw * 2, 0.01, 0.04, 0.002), chalk, 0, yL, pz + hd);
  add(g, CB(0.04, 0.01, hd * 2, 0.002), chalk, -hw, yL, pz);
  add(g, CB(0.04, 0.01, hd * 2, 0.002), chalk, hw, yL, pz);
  add(g, CB(0.04, 0.01, hd * 2, 0.002), chalk, 0, yL, pz);
  add(
    g,
    new THREE.TorusGeometry(0.42, 0.016, 6, 28).rotateX(Math.PI / 2),
    chalk,
    0,
    yL + 0.005,
    pz
  );
  for (const gx of [-hw + 0.04, hw - 0.04]) {
    add(g, CB(0.05, 0.16, 0.42, 0.008), chalk, gx, yL + 0.08, pz);
  }
  const orlandoLamps: StreetLampSpec[] = [
    {
      x: -hw - 0.16,
      y: 0.22,
      z: pz - hd - 0.12,
      kind: 'flood',
      ry: -0.78,
      scale: 0.92,
      color: '#e6f4ff',
    },
    {
      x: hw + 0.16,
      y: 0.22,
      z: pz - hd - 0.12,
      kind: 'flood',
      ry: -2.35,
      scale: 0.92,
      color: '#e6f4ff',
    },
    {
      x: -hw - 0.16,
      y: 0.22,
      z: pz + hd + 0.12,
      kind: 'flood',
      ry: 0.78,
      scale: 0.92,
      color: '#e6f4ff',
    },
    {
      x: hw + 0.16,
      y: 0.22,
      z: pz + hd + 0.12,
      kind: 'flood',
      ry: 2.35,
      scale: 0.92,
      color: '#e6f4ff',
    },
    { x: -2.4, y: 0.22, z: 1.55, kind: 'uplight', scale: 1.05, color: '#ffae48', coneHeight: 2.15 },
    { x: 2.4, y: 0.22, z: 1.55, kind: 'uplight', scale: 1.05, color: '#ff8a4c', coneHeight: 2.15 },
    {
      x: -2.4,
      y: 0.22,
      z: -1.55,
      kind: 'uplight',
      scale: 1.05,
      color: '#ffae48',
      coneHeight: 2.15,
    },
    { x: 2.4, y: 0.22, z: -1.55, kind: 'uplight', scale: 1.05, color: '#ff8a4c', coneHeight: 2.15 },
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.32;
    if (Math.abs(Math.cos(a) * 4.55) < 2.2 && Math.sin(a) > 0.35) continue;
    orlandoLamps.push({
      x: Math.cos(a) * 4.46,
      y: 0.2,
      z: Math.sin(a) * 4.46,
      kind: 'cobra',
      ry: -a,
      scale: 0.85,
      color: '#ffa03c',
      poolRadius: 1.16,
    });
  }
  addStreetLampSet(g, orlandoLamps);

  // Subtle red aviation lip beacons atop both cooling towers. The pulse itself
  // lives in the shared beacon registry so every tower in the skyline blinks on
  // one rhythm instead of each builder animating its own material.
  const beaconMat = G('#ff4a3d', 0.5);
  const beaconAnchors: Array<{
    x: number;
    y: number;
    z: number;
    color: string;
    size: number;
  }> = [];
  for (const tx of [-2.4, 2.4]) {
    for (const ang of [0, Math.PI * 0.67, Math.PI * 1.33]) {
      const bx = tx + Math.cos(ang) * 1.91;
      const bz = Math.sin(ang) * 1.91;
      add(g, new THREE.SphereGeometry(0.06, 8, 6), beaconMat, bx, 6.2, bz);
      beaconAnchors.push({ x: bx, y: 6.2, z: bz, color: '#ff4a3d', size: 0.075 });
    }
  }
  registerBeacons(g, beaconAnchors);

  // Lattice electricity pylons + gravity-sagged overhead power wires (ZERO lines()!)
  const pylonSegs: Array<readonly [[number, number, number], [number, number, number]]> = [];
  const pylons: Array<[number, number, number]> = [
    [-6.2, 2.6, 2.9],
    [5.8, 3.4, 2.7],
    [-5.4, -4.6, 2.5],
  ];
  for (const [x, z, h] of pylons) {
    const pylonY0 = orlandoGroundHeight(x, z) - 0.02;
    [-0.28, 0.28].forEach((s) =>
      pylonSegs.push([
        [x + s, pylonY0, z],
        [x + s * 0.2, h, z],
      ])
    );
    for (let i = 0; i < 5; i++) {
      const ya = pylonY0 + (h - pylonY0) * (i / 5);
      const yb = pylonY0 + (h - pylonY0) * ((i + 1) / 5);
      const wa = 0.28 * (1 - i / 5) + 0.05;
      const wb = 0.28 * (1 - (i + 1) / 5) + 0.05;
      pylonSegs.push([
        [x - wa, ya, z],
        [x + wb, yb, z],
      ]);
      pylonSegs.push([
        [x + wa, ya, z],
        [x - wb, yb, z],
      ]);
      pylonSegs.push([
        [x - wa, ya, z],
        [x + wa, ya, z],
      ]);
    }
    pylonSegs.push([
      [x - 0.7, h - 0.2, z],
      [x + 0.7, h - 0.2, z],
    ]);
    pylonSegs.push([
      [x - 0.45, h - 0.55, z],
      [x + 0.45, h - 0.55, z],
    ]);
  }
  cableBatch(g, pylonSegs, 0.018, steelMat);
  catenaryTube(g, [-6.2, 2.7, 2.6], [5.8, 2.5, 3.4], 0.45, 0.012, darkSteel, 18, 6);
  catenaryTube(g, [-6.2, 2.35, 2.6], [5.8, 2.15, 3.4], 0.45, 0.012, darkSteel, 18, 6);

  const parkedSpecs: Array<
    readonly [number, number, number, 'suv' | 'bakkie' | 'sedan' | 'minibus', string]
  > = [
    [-2.85, 2.65, 0.5, 'minibus', '#f3f1ea'],
    [2.85, 2.65, -0.7, 'bakkie', '#3a6289'],
    [0.0, 4.18, 0.0, 'sedan', '#b5483a'],
  ];
  const parkedCars = parkedSpecs.map(([x, z, ry, kind, col]) => {
    const c = createDetailedVehicle(kind, col, 0.58, false);
    c.position.set(x, orlandoGroundHeight(x, z), z);
    c.rotation.y = ry;
    g.add(c);
    return c;
  });
  attachVehicleLights(g, parkedCars);
  const stones: InstanceTransform[] = [];
  for (let i = 0; i < 28; i++) {
    const a = R(i + 11) * 6.28;
    const r = 2.6 + R(i + 21) * 4.2;
    const sx = r * Math.cos(a);
    const sz = r * Math.sin(a);
    if (Math.hypot(sx + 2.4, sz) < 2.6 || Math.hypot(sx - 2.4, sz) < 2.6) continue;
    if (Math.abs(r - 4.9) < 0.5) continue;
    if (Math.abs(sx) < 2.05 && sz > 2.2 && sz < 4.8) continue;
    if (parkedZones.some(([qx, qz]) => Math.hypot(sx - qx, sz - qz) < 1.15)) continue;
    stones.push({
      x: sx,
      y: orlandoGroundHeight(sx, sz) + 0.03,
      z: sz,
      sx: 0.46,
      sy: 0.36,
      sz: 0.54,
    });
  }
  scatterRocks(g, stones, '#8a8272', '#b0a68e');

  // Soweto Highveld grass tufts grounded on open veld verges & berms
  const grassT: InstanceTransform[] = [];
  for (let i = 0; i < 110; i++) {
    const a = R(i * 13 + 77) * 6.28;
    const r = 1.4 + R(i * 19 + 89) * 5.6;
    const gx = r * Math.cos(a);
    const gz = r * Math.sin(a);
    if (Math.hypot(gx + 2.4, gz) < 2.65 || Math.hypot(gx - 2.4, gz) < 2.65) continue;
    if (Math.abs(r - 4.9) < 0.52) continue;
    if (Math.abs(gx) < 2.05 && gz > 2.15 && gz < 4.85) continue;
    if (housePts.some(([hx, hz]) => Math.hypot(gx - hx, gz - hz) < 0.62)) continue;
    if (parkedZones.some(([qx, qz]) => Math.hypot(gx - qx, gz - qz) < 0.95)) continue;
    grassT.push({
      x: gx,
      y: orlandoGroundHeight(gx, gz) - 0.01,
      z: gz,
      ry: R(i * 7 + 5) * 6.28,
      sy: 0.78 + R(i * 11 + 3) * 0.42,
    });
  }
  grassTufts(g, grassT, ['#7d9152', '#97a05d', '#687943']);

  const baseTick = g.userData.tick as (t: number) => void;
  const dust = drift(
    g,
    45,
    '#b09a58',
    0.07,
    (i, t) => [
      Math.sin(i * 2.3 + t * 0.08) * (1 + R(i) * 5.5),
      0.35 + ((R(i + 3) * 2 + t * 0.15) % 2.2),
      Math.cos(i * 1.9 + t * 0.06) * (1 + R(i + 5) * 5.5),
    ],
    0.5
  );
  g.userData.tick = (t: number) => {
    baseTick(t);
    dust(t);
  };
  return g;
}

export function godsWindow(): THREE.Group {
  const g = new THREE.Group();
  const ridgeGrass = M('#4f6b41', 0.96);
  const lowveld = M('#6c804e', 0.98);
  const cliffDark = MStone('#5c5347', 0.92);
  const cliffWarm = MStone('#87745c', 0.88);
  const timber = MWood('#7c5a3c', 0.84);
  const railSteel = M('#3f4852', 0.42, 0.72);

  // Lower Lowveld floor + stepped escarpment cliff shelf
  add(g, C(5.3, 5.5, 0.18, 64), lowveld, 0, 0.09, 0);
  add(g, CB(7.8, 1.45, 3.3, 0.14), cliffDark, 0, 0.82, -1.65);
  add(g, CB(7.3, 0.24, 3.05, 0.08), ridgeGrass, 0, 1.62, -1.55);
  add(g, CB(3.6, 0.8, 2.0, 0.12), cliffWarm, -2.0, 1.98, -1.95);
  add(g, CB(3.25, 0.18, 1.75, 0.06), ridgeGrass, -2.0, 2.42, -1.95);

  // Dramatic sheer quartzite buttresses along the escarpment drop
  for (let i = 0; i < 6; i++) {
    const bx = -3.8 + i * 1.5;
    rock(g, 1.05, 1.15 + (i % 2) * 0.45, 0.9, bx, -0.35, '#595046', '#8d7a60', 0.16, 0.45);
  }
  for (let i = 0; i < 5; i++) {
    const bx = -3.2 + i * 1.6;
    rock(g, 0.9, 0.8 + (i % 3) * 0.22, 0.72, bx, -2.55, '#665b4d', '#928168', 0.16, 1.35);
  }

  // Cantilevered panoramic timber cliff balcony & straight steel balustrade
  const deckY = 1.76;
  const deck = add(g, CB(2.35, 0.1, 1.3, 0.02), timber, 0.35, deckY, -0.02);
  deck.castShadow = true;
  for (const px of [-0.62, 1.32]) {
    const strut = add(g, C(0.055, 0.075, 1.6, 6), timber, px, 1.0, 0.42);
    strut.rotation.x = -0.32;
  }
  const railGroup = new THREE.Group();
  const railBaseY = deckY + 0.05;
  add(railGroup, CB(2.3, 0.035, 0.04, 0.008), railSteel, 0.35, railBaseY + 0.28, 0.6);
  add(railGroup, CB(2.3, 0.022, 0.025, 0.005), railSteel, 0.35, railBaseY + 0.15, 0.6);
  for (let i = 0; i < 6; i++) {
    const px = -0.75 + i * 0.44;
    add(railGroup, C(0.022, 0.024, 0.28, 6), railSteel, px, railBaseY + 0.14, 0.6);
  }
  for (const sx of [-0.8, 1.5]) {
    add(railGroup, CB(0.04, 0.035, 1.24, 0.008), railSteel, sx, railBaseY + 0.28, -0.02);
    add(railGroup, C(0.022, 0.024, 0.28, 6), railSteel, sx, railBaseY + 0.14, -0.58);
  }
  g.add(mergeByMaterial(railGroup));

  // Stepped stone path leading from upper forest ledge to balcony
  const stepGroup = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    add(
      stepGroup,
      CB(0.76, 0.12, 0.38, 0.02),
      cliffWarm,
      -0.95 + i * 0.22,
      2.34 - i * 0.14,
      -1.35 + i * 0.22
    );
  }
  g.add(mergeByMaterial(stepGroup));

  const bench = benchProp();
  bench.position.set(0.85, deckY + 0.05, -0.34);
  bench.rotation.y = -0.18;
  g.add(bench);

  const sign = interpretiveSign('#5b8f67', ["God's Window", '700 m escarpment drop']);
  sign.position.set(-0.42, deckY + 0.05, 0.15);
  sign.scale.setScalar(0.32);
  sign.rotation.y = 0.25;
  g.add(sign);

  person(g, 0.32, deckY + 0.05, 0.22, 0.85, 0.2);
  person(g, -0.05, deckY + 0.05, 0.18, 0.82, -0.35);
  seatedPerson(g, 0.78, deckY + 0.05, 0.14, 0.82, 0.12, { holdingBook: true });

  // Mistbelt yellowwood trees crowning upper plateau and Lowveld floor
  for (const [x, y, z, s] of [
    [-3.1, 2.48, -2.05, 1.15],
    [-1.4, 2.48, -2.4, 0.95],
    [2.5, 1.68, -1.9, 1.1],
    [3.1, 1.68, -1.15, 0.92],
    [-3.2, 0.15, 2.1, 1.12],
    [2.9, 0.15, 2.25, 1.0],
    [0.8, 0.15, 2.9, 0.95],
  ] as const) {
    yellowwood(g, x, y, z, s);
  }

  const mistDrift = drift(
    g,
    38,
    '#e4eff5',
    0.18,
    (i, t) => [
      -3.4 + R(i * 3) * 6.8 + Math.sin(t * 0.28 + i) * 0.45,
      0.42 + ((R(i * 7) * 1.1 + t * 0.12) % 1.35),
      0.65 + R(i * 11) * 2.2,
    ],
    0.34
  );
  g.userData.tick = (t: number) => {
    mistDrift(t);
  };
  return g;
}

export function modjadjiCycadForest(): THREE.Group {
  const g = new THREE.Group();
  const soil = M('#7d5e43', 0.96);
  const moss = M('#526a3b', 0.96);
  const stone = MStone('#7d7567', 0.9);
  const trunkMat = MBark('#6c5742', 0.94);
  const frondDark = M('#2d5a34', 0.86);
  const frondLight = M('#45783d', 0.84);
  const coneMat = M('#d9842b', 0.72);
  const timber = MWood('#7b5a3c', 0.85);
  const railTimber = MWood('#4d4034', 0.82);

  add(g, C(5.3, 5.5, 0.18, 64), soil, 0, 0.09, 0);
  // Gently terraced Balobedu hillside rising to the back
  add(g, C(4.4, 4.9, 0.42, 48), moss, -0.25, 0.34, -0.55);
  add(g, C(3.1, 3.65, 0.56, 40), moss, -0.45, 0.78, -1.05);
  add(g, C(1.85, 2.35, 0.52, 32), moss, -0.65, 1.24, -1.45);

  // Hero Modjadji cycads (Encephalartos transvenosus): stout ringed trunk + radiating frond whorls
  const cycadGroup = new THREE.Group();
  const frondGeo = new THREE.ConeGeometry(0.11, 0.88, 5);
  frondGeo.rotateX(Math.PI * 0.5);
  frondGeo.translate(0, 0, 0.44);
  const cycadSpecs: Array<[number, number, number, number, boolean]> = [
    [-0.65, 1.48, -1.35, 1.25, true],
    [0.55, 1.04, -1.15, 1.05, true],
    [-1.65, 1.04, -0.75, 0.95, false],
    [-2.45, 0.56, 0.45, 0.92, true],
    [1.65, 0.56, -0.1, 1.1, true],
    [2.35, 0.56, 1.05, 0.86, false],
    [-0.95, 0.56, 1.45, 0.88, false],
    [0.35, 0.56, 1.1, 1.0, true],
    [-1.5, 0.56, 2.3, 0.76, false],
    [1.25, 0.18, 2.35, 0.82, false],
    [-3.1, 0.18, 1.75, 0.74, false],
    [2.9, 0.18, -1.25, 0.9, false],
  ];
  for (let idx = 0; idx < cycadSpecs.length; idx++) {
    const [cx, cy, cz, s, hasCone] = cycadSpecs[idx];
    const h = 0.88 * s + (idx % 3) * 0.24;
    const tr = add(cycadGroup, C(0.12 * s, 0.17 * s, h, 8), trunkMat, cx, cy + h * 0.5, cz);
    tr.rotation.z = (R(idx * 5) - 0.5) * 0.12;
    const topY = cy + h;
    // Two radial tiers of arching fronds
    for (let tier = 0; tier < 2; tier++) {
      const count = tier === 0 ? 8 : 6;
      const pitch = tier === 0 ? 0.28 : -0.22;
      const fMat = tier === 0 ? frondDark : frondLight;
      for (let f = 0; f < count; f++) {
        const ang = (f / count) * Math.PI * 2 + tier * 0.4 + idx * 0.3;
        const frond = add(cycadGroup, frondGeo, fMat, cx, topY - tier * 0.04, cz);
        frond.scale.set(0.85 * s, 0.24 * s, (tier === 0 ? 1.05 : 0.78) * s);
        frond.rotation.order = 'YXZ';
        frond.rotation.y = ang;
        frond.rotation.x = pitch;
      }
    }
    if (hasCone) {
      add(
        cycadGroup,
        new THREE.ConeGeometry(0.11 * s, 0.26 * s, 7),
        coneMat,
        cx,
        topY + 0.14 * s,
        cz
      );
    }
  }
  g.add(mergeByMaterial(cycadGroup));

  // Dry-stone trail ascending toward timber viewing deck
  const trailGroup = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const sx = 1.95 - t * 2.2;
    const sz = 2.65 - t * 2.8;
    const sy = 0.2 + t * 0.85;
    add(trailGroup, C(0.28, 0.34, 0.09, 8), stone, sx, sy, sz);
  }
  g.add(mergeByMaterial(trailGroup));

  add(g, CB(1.45, 0.1, 1.0, 0.02), timber, 0.9, 0.64, 0.45);
  const deckRail = new THREE.Group();
  add(deckRail, CB(1.4, 0.035, 0.04, 0.008), railTimber, 0.9, 0.92, 0.92);
  for (const px of [0.25, 0.68, 1.12, 1.55]) {
    add(deckRail, C(0.024, 0.026, 0.24, 6), railTimber, px, 0.8, 0.92);
  }
  g.add(mergeByMaterial(deckRail));

  const sign = interpretiveSign('#d9842b', ['Modjadji Cycads', 'Balobedu Rain Queen reserve']);
  sign.position.set(1.38, 0.69, 0.15);
  sign.scale.setScalar(0.32);
  sign.rotation.y = -0.5;
  g.add(sign);
  person(g, 0.72, 0.69, 0.55, 0.85, -0.4);
  seatedPerson(g, 0.42, 0.69, 0.22, 0.82, 0.65, { holdingBook: true });

  const rockScatter: InstanceTransform[] = [];
  for (let i = 0; i < 16; i++) {
    const a = R(i + 4) * 6.28;
    const r = 1.8 + R(i + 15) * 2.8;
    rockScatter.push({
      x: Math.cos(a) * r,
      y: 0.24,
      z: Math.sin(a) * r,
      sx: 0.32 + R(i) * 0.18,
      sy: 0.18,
      sz: 0.28,
      ry: a,
    });
  }
  scatterRocks(g, rockScatter, '#6e6556', '#988c77');

  const mist = drift(
    g,
    24,
    '#e4f2eb',
    0.15,
    (i, t) => [
      Math.sin(t * 0.2 + i * 1.4) * 3.1,
      0.7 + ((R(i * 5) * 1.2 + t * 0.1) % 1.3),
      -1.8 + R(i * 9) * 3.0,
    ],
    0.26
  );
  g.userData.tick = (t: number) => mist(t);
  return g;
}

export function clarensVillageSquare(): THREE.Group {
  const g = new THREE.Group();
  const grass = M('#647e42', 0.95);
  const paving = MStone('#c8b796', 0.86);
  const sandstone = MStone('#d3b178', 0.88);
  const creamWall = MPlaster('#ece0c6', 0.88);
  const roofTerra = M('#9f523b', 0.84);
  const roofSlate = M('#455059', 0.8);
  const winMat = G('#ffd58e', 0.85);
  const waterMat = MWater('#5cb4c4', 0.2, 0.28, 0.9, { x: 0.4, z: 0.5, speed: 0.6 });

  add(g, C(5.3, 5.5, 0.18, 64), grass, 0, 0.09, 0);
  // Central village green promenade paving
  add(g, CB(3.4, 0.06, 2.8, 0.02), paving, 0, 0.2, 0.75);
  add(g, CB(2.3, 0.04, 1.75, 0.02), grass, 0, 0.22, 0.75);

  // Towering golden Clarens sandstone cliffs framing the northern skyline
  for (let i = 0; i < 5; i++) {
    const cx = -3.3 + i * 1.65;
    rock(g, 1.3, 1.65 + (i % 2) * 0.55, 1.05, cx, -2.85, '#c48f50', '#e3bf7c', 0.14, 0.28);
  }

  // Five golden sandstone cottages/galleries framing the square
  const cottageSpecs: Array<
    [number, number, number, number, number, number, THREE.Material, THREE.Material]
  > = [
    [-2.55, 0.05, 1.4, 1.05, 1.05, 0.45, sandstone, roofTerra],
    [-2.45, 1.65, 1.25, 0.95, 0.95, 0.95, creamWall, roofSlate],
    [2.55, 0.15, 1.35, 1.05, 1.05, -0.45, sandstone, roofSlate],
    [2.45, 1.75, 1.2, 0.92, 0.95, -0.95, creamWall, roofTerra],
    [0.0, -1.25, 1.6, 1.28, 1.12, 0.0, sandstone, roofTerra],
  ];
  const cottages = new THREE.Group();
  for (const [x, z, w, h, d, ry, wall, roof] of cottageSpecs) {
    const c = new THREE.Group();
    c.position.set(x, 0.18, z);
    c.rotation.y = ry;
    add(c, CB(w, h, d, 0.03), wall, 0, h * 0.5, 0);
    add(c, gableRoofGeo(d + 0.16, w + 0.18, 0.48), roof, 0, h, 0).rotation.y = Math.PI * 0.5;
    add(c, CB(0.24, 0.32, 0.06, 0.01), winMat, -w * 0.24, h * 0.52, d * 0.51);
    add(c, CB(0.24, 0.32, 0.06, 0.01), winMat, w * 0.24, h * 0.52, d * 0.51);
    add(c, CB(0.22, 0.48, 0.06, 0.01), MWood('#5c412c', 0.85), 0, 0.24, d * 0.51);
    add(c, CB(0.14, 0.34, 0.14, 0.01), sandstone, w * 0.28, h + 0.28, -d * 0.16);
    cottages.add(c);
  }
  g.add(cottages);

  // Small gallery steeple bell-tower on the rear sandstone church/hall
  add(g, CB(0.46, 0.72, 0.46, 0.02), sandstone, 0, 1.88, -1.55);
  add(g, new THREE.ConeGeometry(0.36, 0.62, 4), roofSlate, 0, 2.55, -1.55).rotation.y =
    Math.PI * 0.25;

  // Village green octagonal stone fountain
  add(g, C(0.68, 0.76, 0.22, 8), sandstone, 0, 0.33, 0.75);
  add(g, C(0.56, 0.56, 0.06, 16), waterMat, 0, 0.43, 0.75);
  lilyPadCluster(g, 0, 0.46, 0.75, 6, 0.36);
  add(g, C(0.1, 0.15, 0.44, 12), sandstone, 0, 0.62, 0.75);
  add(g, C(0.24, 0.14, 0.09, 12), sandstone, 0, 0.82, 0.75);

  const b1 = benchProp();
  b1.position.set(-0.95, 0.23, 0.75);
  b1.rotation.y = Math.PI * 0.5;
  const b2 = benchProp();
  b2.position.set(0.95, 0.23, 0.75);
  b2.rotation.y = -Math.PI * 0.5;
  g.add(b1, b2);

  // Slender golden-autumn poplar & oak trees framing the green
  for (const [x, z, s, k] of [
    [-1.4, -0.55, 0.95, 1],
    [1.4, -0.55, 0.98, 2],
    [-1.65, 2.55, 0.88, 1],
    [1.65, 2.55, 0.9, 2],
  ] as const) {
    tree(g, x, z, s, k, 0.18);
  }

  person(g, -0.45, 0.24, 1.25, 0.85, 0.4);
  person(g, 0.55, 0.24, 1.32, 0.82, -0.8);
  seatedPerson(g, 0.0, 0.44, 1.38, 0.78, 0.0, { holdingBook: true });
  const car = createDetailedVehicle('sedan', '#5a7384', 0.54, false);
  car.position.set(-0.65, 0.22, 2.55);
  car.rotation.y = Math.PI * 0.48;
  g.add(car);
  attachVehicleLights(g, [car]);

  addStreetLampSet(g, [
    { x: -1.35, y: 0.22, z: 1.55, kind: 'lantern', scale: 0.8, color: '#ffd994', poolRadius: 0.95 },
    { x: 1.35, y: 0.22, z: 1.55, kind: 'lantern', scale: 0.8, color: '#ffd994', poolRadius: 0.95 },
    {
      x: -1.15,
      y: 0.22,
      z: -0.15,
      kind: 'lantern',
      scale: 0.8,
      color: '#ffd994',
      poolRadius: 0.95,
    },
    { x: 1.15, y: 0.22, z: -0.15, kind: 'lantern', scale: 0.8, color: '#ffd994', poolRadius: 0.95 },
  ]);

  const fountainMist = drift(
    g,
    14,
    '#e8f6ff',
    0.06,
    (i, t) => {
      const k = (t * 0.9 + R(i * 7)) % 1;
      return [
        Math.sin(i * 2.1) * 0.16 * k,
        0.86 + Math.sin(k * Math.PI) * 0.26,
        0.75 + Math.cos(i * 1.7) * 0.16 * k,
      ];
    },
    0.4
  );
  g.userData.tick = (t: number) => fountainMist(t);
  return g;
}

export function navalHill(): THREE.Group {
  const g = new THREE.Group();
  const redEarth = M('#9a6946', 0.96);
  const plateauGrass = M('#6c7f42', 0.95);
  const dolerite = MStone('#4f4a45', 0.92);
  const granite = MStone('#9b958b', 0.82);
  const bronze = M('#5e4c36', 0.34, 0.82);
  const domeWhite = M('#ecece6', 0.36, 0.25);
  const slitDark = M('#22262d', 0.65, 0.4);
  const chalkWhite = M('#f0eee6', 0.92);

  add(g, C(5.3, 5.5, 0.18, 64), redEarth, 0, 0.09, 0);
  // Flat-topped dolerite tabletop hill rising over Bloemfontein
  add(g, C(3.9, 4.7, 0.72, 48), dolerite, 0, 0.48, -0.15);
  add(g, C(3.65, 3.85, 0.18, 48), plateauGrass, 0, 0.9, -0.15);

  // Iconic White Horse chalk hillside figure on the front-east flank
  const horse = new THREE.Group();
  horse.position.set(2.35, 0.56, 2.95);
  horse.rotation.set(-0.55, 0.62, 0);
  add(horse, CB(0.88, 0.05, 0.28, 0.01), chalkWhite, 0, 0, 0);
  add(horse, CB(0.28, 0.05, 0.2, 0.01), chalkWhite, 0.52, 0, -0.1);
  add(horse, CB(0.1, 0.05, 0.32, 0.01), chalkWhite, -0.34, 0, 0.26);
  add(horse, CB(0.1, 0.05, 0.32, 0.01), chalkWhite, 0.28, 0, 0.26);
  g.add(horse);

  // Circular paved plaza & stepped granite plinth for the 8 m Nelson Mandela bronze statue
  add(g, C(1.75, 1.85, 0.08, 36), granite, -0.35, 1.01, 0.25);
  add(g, C(0.62, 0.74, 0.46, 24), granite, -0.35, 1.24, 0.25);
  add(g, C(0.68, 0.68, 0.06, 24), M('#b89242', 0.32, 0.86), -0.35, 1.48, 0.25);

  // Sculpted bronze Nelson Mandela figure facing east with raised welcoming right arm
  const statue = new THREE.Group();
  statue.position.set(-0.35, 1.5, 0.25);
  statue.rotation.y = 0.55;
  add(statue, C(0.11, 0.14, 0.82, 10), bronze, -0.14, 0.41, 0);
  add(statue, C(0.11, 0.14, 0.82, 10), bronze, 0.14, 0.41, 0);
  add(statue, CB(0.54, 0.88, 0.34, 0.08), bronze, 0, 1.24, 0);
  const armL = add(statue, C(0.085, 0.095, 0.68, 8), bronze, -0.34, 1.26, 0.04);
  armL.rotation.z = 0.18;
  const armR = add(statue, C(0.085, 0.095, 0.74, 8), bronze, 0.35, 1.52, 0.14);
  armR.rotation.z = -0.58;
  armR.rotation.x = -0.35;
  add(statue, new THREE.SphereGeometry(0.19, 14, 12), bronze, 0, 1.9, 0.02);
  g.add(mergeByMaterial(statue));

  // Historic Lamont-Hussey Observatory dome on the north-east plateau
  add(g, C(0.95, 1.0, 0.08, 24), granite, 1.95, 1.01, -1.25);
  add(g, C(0.68, 0.74, 0.76, 24), domeWhite, 1.95, 1.4, -1.25);
  const dome = add(
    g,
    new THREE.SphereGeometry(0.7, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
    domeWhite,
    1.95,
    1.76,
    -1.25
  );
  dome.castShadow = true;
  add(g, CB(0.18, 0.52, 0.24, 0.02), slitDark, 1.95, 2.08, -0.72).rotation.x = -0.58;

  // Plateau acacia trees & low plaza parapet
  for (const [x, z, s, k] of [
    [-2.15, -0.85, 1.0, 0],
    [-2.05, 1.25, 0.9, 0],
    [1.6, 1.2, 0.88, 0],
    [0.25, -2.05, 1.05, 0],
  ] as const) {
    tree(g, x, z, s, k, 0.98);
  }
  const railMat = M('#4a4a4c', 0.45, 0.65);
  railing(g, 1.72, -0.35, 1.04, 0.25, railMat, 14, 0.2, 0.018);
  person(g, -0.95, 1.05, 1.25, 0.85, 0.6);
  person(g, 0.45, 1.05, 1.15, 0.82, -0.5);

  addStreetLampSet(g, [
    {
      x: -1.15,
      y: 1.05,
      z: 0.95,
      kind: 'uplight',
      scale: 1.05,
      color: '#ffd080',
      coneHeight: 2.35,
    },
    { x: 0.45, y: 1.05, z: 0.95, kind: 'uplight', scale: 1.05, color: '#ffd080', coneHeight: 2.35 },
    {
      x: -0.35,
      y: 1.05,
      z: -0.85,
      kind: 'uplight',
      scale: 1.05,
      color: '#a8ceff',
      coneHeight: 2.25,
    },
  ]);

  const rockScatter: InstanceTransform[] = [];
  for (let i = 0; i < 14; i++) {
    const a = R(i + 9) * 6.28;
    const r = 3.2 + R(i + 2) * 1.1;
    rockScatter.push({
      x: Math.cos(a) * r,
      y: 0.2,
      z: Math.sin(a) * r,
      sx: 0.35,
      sy: 0.22,
      sz: 0.32,
      ry: a,
    });
  }
  scatterRocks(g, rockScatter, '#58514a', '#7c7268');
  return g;
}

export function magoebaskloofCanopy(): THREE.Group {
  const g = new THREE.Group();
  const forestFloor = M('#425937', 0.96);
  const cliffRock = MStone('#5c6154', 0.92);
  const waterMat = MWater('#3e98a6', 0.2, 0.32, 1.1, { x: 0.5, z: 0.9, speed: 1.1 });
  const cascadeMat = MCascade('#edf7fc', 0.88);
  const timber = MWood('#825c39', 0.82);
  const cableSteel = M('#384048', 0.38, 0.78);

  add(g, C(5.3, 5.5, 0.18, 64), forestFloor, 0, 0.09, 0);
  // Twin forested gorge cliffs flanking a cascading river channel
  add(g, CB(2.6, 2.35, 3.8, 0.16), cliffRock, -2.55, 1.25, -0.55);
  add(g, CB(2.55, 2.05, 3.6, 0.16), cliffRock, 2.55, 1.1, -0.45);
  add(g, CB(2.8, 1.55, 1.5, 0.14), cliffRock, 0.0, 0.85, -2.15);

  // Waterfall plunge down the back headwall + turquoise gorge stream
  add(g, CB(0.68, 1.55, 0.14, 0.02), cascadeMat, 0.0, 0.96, -1.42).rotation.x = 0.2;
  add(g, CB(1.55, 0.08, 4.4, 0.02), waterMat, 0.0, 0.2, 0.72);
  lilyPadCluster(g, 0.36, 0.24, 1.35, 8, 0.4);

  // Elevated hexagonal timber canopy platforms perched on opposite cliffs
  add(g, C(0.88, 0.92, 0.12, 6), timber, -1.78, 2.48, -0.15);
  add(g, C(0.88, 0.92, 0.12, 6), timber, 1.78, 2.18, 0.15);

  // Suspension cable walkway bridging the gorge above the waterfall
  const steps = 16;
  const bridgeGroup = new THREE.Group();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const bx = -1.02 + t * 2.04;
    const bz = -0.05 + t * 0.12;
    const sag = Math.sin(t * Math.PI) * 0.22;
    const by = 2.46 - t * 0.28 - sag;
    add(bridgeGroup, CB(0.11, 0.04, 0.44, 0.008), timber, bx, by, bz);
  }
  g.add(mergeByMaterial(bridgeGroup));
  catenaryTube(g, [-1.06, 2.86, -0.26], [1.06, 2.58, -0.14], 0.26, 0.018, cableSteel, 18, 6);
  catenaryTube(g, [-1.06, 2.86, 0.16], [1.06, 2.58, 0.28], 0.26, 0.018, cableSteel, 18, 6);

  // Timber anchor posts
  for (const [px, py, pz] of [
    [-1.06, 2.7, -0.26],
    [-1.06, 2.7, 0.16],
    [1.06, 2.42, -0.14],
    [1.06, 2.42, 0.28],
  ] as const) {
    add(g, C(0.05, 0.06, 0.56, 6), timber, px, py, pz);
  }

  for (const [x, y, z, s] of [
    [-2.75, 2.42, -1.55, 1.2],
    [-2.65, 2.42, 0.85, 1.0],
    [2.75, 2.12, -1.3, 1.15],
    [2.4, 2.12, 0.95, 0.95],
    [-2.2, 0.18, 2.55, 1.05],
    [2.1, 0.18, 2.55, 1.0],
  ] as const) {
    yellowwood(g, x, y, z, s);
  }

  person(g, -1.78, 2.55, -0.05, 0.85, 1.4);
  const mist = drift(
    g,
    28,
    '#eaf6fc',
    0.13,
    (i, t) => {
      const k = (t * 0.55 + R(i * 7)) % 1;
      return [Math.sin(i * 1.9) * 0.72, 0.28 + Math.sin(k * Math.PI) * 0.55, -0.85 + k * 1.2];
    },
    0.4
  );
  g.userData.tick = (t: number) => mist(t);
  return g;
}

export function taungSkullSite(): THREE.Group {
  const g = new THREE.Group();
  const earth = M('#b59065', 0.96);
  const tufaLight = MStone('#dfd1b2', 0.88);
  const tufaBand = MStone('#c3ab86', 0.9);
  const plazaStone = MStone('#b5a385', 0.86);
  const steel = M('#3f4852', 0.4, 0.78);
  const bronze = M('#7c5a34', 0.34, 0.82);
  const cavernGlow = G('#ffb96a', 0.45);

  add(g, C(5.3, 5.5, 0.18, 64), earth, 0, 0.09, 0);

  // Stepped pale Buxton limeworks tufa quarry cliff in banded horizontal benches
  add(g, CB(7.4, 1.05, 3.0, 0.1), tufaBand, 0, 0.65, -1.55);
  add(g, CB(6.6, 0.95, 2.15, 0.1), tufaLight, -0.2, 1.58, -1.85);
  add(g, CB(5.2, 0.75, 1.35, 0.1), tufaBand, -0.3, 2.38, -2.15);

  // Recessed fossil-bearing cavern alcove glowing softly at night
  add(g, CB(1.35, 0.85, 0.24, 0.04), cavernGlow, 0.1, 1.25, -0.78);
  add(g, CB(1.65, 0.18, 0.42, 0.03), tufaLight, 0.1, 1.72, -0.74);

  // Interpretive heritage plaza & curved steel shade canopy
  add(g, C(2.1, 2.2, 0.08, 36), plazaStone, 0, 0.22, 1.15);
  add(g, C(0.42, 0.52, 0.42, 16), tufaLight, 0, 0.44, 1.15);
  add(g, new THREE.IcosahedronGeometry(0.24, 2), bronze, 0, 0.86, 1.15);

  // Shade pavilion canopy resting on slender steel columns
  add(g, CB(2.35, 0.08, 1.1, 0.02), M('#6f5842', 0.84), 0, 1.48, 2.15).rotation.x = 0.08;
  for (const px of [-0.95, 0.95]) {
    add(g, C(0.04, 0.045, 1.28, 8), steel, px, 0.84, 2.15);
  }
  const sign = interpretiveSign('#b89460', ['Taung Skull Site', 'Discovered 1924']);
  sign.position.set(1.25, 0.26, 0.65);
  sign.scale.setScalar(0.32);
  sign.rotation.y = -0.35;
  g.add(sign);

  person(g, -0.68, 0.26, 1.05, 0.85, 0.7);
  person(g, 0.58, 0.26, 1.38, 0.82, -0.6);

  for (const [x, z, s] of [
    [-3.15, 0.95, 0.95],
    [3.05, 0.75, 0.92],
    [-2.4, 2.75, 0.84],
  ] as const) {
    tree(g, x, z, s, 0, 0.18);
  }

  const scree: InstanceTransform[] = [];
  for (let i = 0; i < 20; i++) {
    scree.push({
      x: -3.2 + R(i * 3) * 6.4,
      y: 0.22,
      z: -0.15 + R(i * 5) * 1.1,
      sx: 0.24 + R(i) * 0.16,
      sy: 0.14,
      sz: 0.22,
      ry: i * 0.8,
    });
  }
  scatterRocks(g, scree, '#c5b08a', '#e3d5b8');
  grassTufts(
    g,
    Array.from({ length: 42 }, (_, i) => ({
      x: -3.8 + R(i * 7 + 3) * 7.6,
      y: 0.18,
      z: 1.6 + R(i * 11 + 5) * 2.4,
      ry: R(i * 13) * 6.28,
      sy: 0.65 + R(i * 17) * 0.35,
    })),
    ['#8d9152', '#a89f5d', '#737a43']
  );

  const dust = drift(
    g,
    24,
    '#d9c19c',
    0.07,
    (i, t) => [
      Math.sin(t * 0.16 + i * 1.8) * 3.2,
      0.35 + ((R(i * 9) * 1.2 + t * 0.1) % 1.4),
      Math.cos(t * 0.12 + i * 1.3) * 2.4,
    ],
    0.34
  );
  g.userData.tick = (t: number) => dust(t);
  return g;
}

const RAW_BUILDERS: Record<string, () => THREE.Group> = {
  'Table Mountain': table,
  'Union Buildings': union,
  'Moses Mabhida Stadium': stadium,
  'Nelson Mandela Bridge': bridge,
  'The Big Hole': hole,
  'Voortrekker Monument': voortrekker,
  'Cape Point Lighthouse': capePoint,
  'Bo-Kaap': bokaap,
  'FNB Stadium (Soccer City)': soccer,
  'Three Rondavels': rondavels,
  Baobab: baobab,
  'Hole in the Wall': holewall,
  'Castle of Good Hope': castle,
  'Drakensberg Amphitheatre': amphi,
  'Palace of the Lost City': palace,
  'Golden Gate Highlands': golden,
  'Kruger National Park': kruger,
  'Ponte City': ponte,
  'Boulders Beach': boulders,
  'Cape Agulhas Lighthouse': agulhas,
  'Orlando Towers': orlando,
  'Bourke’s Luck Potholes': bourke,
  'Augrabies Falls': augrabies,
  'SALT Telescope': salt,
  'Bloukrans Bridge': bloukrans,
  'Pilanesberg Crater': pilanesberg,
  'Robben Island': robben,
  'Chapman’s Peak Drive': chapman,
  Isandlwana: isandlwana,
  'Gariep Dam': gariep,
  'Cradle of Humankind': maropeng,
  'Mapungubwe Hill': mapungubwe,
  'Kgalagadi Red Dunes': kgalagadi,
  'Storms River Mouth': storms,
  'Groot Constantia': groot,
  'Hermanus Whale Watching': hermanus,
  'iSimangaliso Wetland Park': isimangaliso,
  'Sani Pass': sani,
  Richtersveld: richtersveld,
  'Vredefort Dome': vredefort,
  'Hartbeespoort Dam': harties,
  'Knysna Heads': knysna,
  'Donkin Reserve': donkin,
  'Constitution Hill': constitutionHill,
  'Nelson Mandela Capture Site': captureSite,
  'Addo Elephant National Park': addo,
  'Namaqualand Wildflowers': namaqualand,
  'Apartheid Museum': apartheidMuseum,
  'Mandela House': mandelaHouse,
  'Durban Botanic Gardens': durbanBotanicGardens,
  'Valley of Desolation': valleyOfDesolation,
  'Hector Pieterson Memorial': hectorPieterson,
  'Pilgrim’s Rest': pilgrimsRest,
  'Map of Africa Viewpoint': mapOfAfricaViewpoint,
  Hogsback: hogsback,
  'God’s Window': godsWindow,
  'Modjadji Cycad Forest': modjadjiCycadForest,
  'Clarens Village Square': clarensVillageSquare,
  'Naval Hill & Mandela Statue': navalHill,
  'Magoebaskloof Canopy': magoebaskloofCanopy,
  'Taung Skull Site': taungSkullSite,
};

/**
 * Landmark groups contain only the raw builder geometry. The surrounding
 * context kit is no longer applied; only render/audio infrastructure is
 * finalized so the trees the builders themselves add still batch correctly.
 */
export const LANDMARK_BUILDERS: Record<string, () => THREE.Group> = {};
for (const key of Object.keys(RAW_BUILDERS)) {
  const build = RAW_BUILDERS[key];
  LANDMARK_BUILDERS[key] = finalizedBuilder(key, build);
}
