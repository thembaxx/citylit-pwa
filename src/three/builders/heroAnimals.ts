import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  buildLoftedBody,
  buildSculptedBlade,
  hexToRgbNorm,
  mixRgb,
  smoothstep01,
  type AnimalSection,
  type LoftMeshData,
} from '../../lib/animalLoft.ts';
import { gaitPose } from '../../lib/gait.ts';
import { taperedTube, type TubePoint } from '../../lib/tubeMath.ts';

/**
 * Pixar-craft sculpted & articulated hero animal rigs:
 * African Bush Elephant, African Penguin, Southern Right Whale,
 * Estuary Hippopotamus, Greater Flamingo, Cape Gannet (seabird),
 * Cape Sugarbird, Bearded Vulture, and Rock Dassie.
 *
 * Every animal uses continuous vertex-colored lofted geometry, airfoil/fin blades,
 * curved tapered tubes, zero protruding chest rings or box wings, and exposes
 * `group.userData.animate(phase, frozen)` with physically coordinated pivots.
 */

const matCache = new Map<string, THREE.Material>();

function solidMat(
  color: string,
  roughness = 0.78,
  metalness = 0,
  clearcoat = 0
): THREE.MeshStandardMaterial {
  const key = `ha_${color}_${roughness.toFixed(2)}_${metalness.toFixed(2)}_${clearcoat.toFixed(2)}`;
  const cached = matCache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (cached) return cached;
  const mat =
    clearcoat > 0
      ? new THREE.MeshPhysicalMaterial({
          color,
          roughness,
          metalness,
          clearcoat,
          clearcoatRoughness: 0.2,
        })
      : new THREE.MeshStandardMaterial({
          color,
          roughness,
          metalness,
        });
  mat.userData.naturalSurface = true;
  mat.userData.sharedResource = true;
  matCache.set(key, mat);
  return mat;
}

function mergeChildrenByMaterial(g: THREE.Group): void {
  g.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  for (const child of [...g.children]) {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) continue;
    const mat = child.material as THREE.Material & { vertexColors?: boolean };
    if (mat.vertexColors) continue;
    const list = buckets.get(mat) ?? [];
    list.push(child);
    buckets.set(mat, list);
  }
  buckets.forEach((meshes, mat) => {
    if (meshes.length < 2) return;
    const allIndexed = meshes.every((m) => Boolean(m.geometry.index));
    const geos: THREE.BufferGeometry[] = [];
    for (const m of meshes) {
      const geo = allIndexed
        ? m.geometry.clone()
        : m.geometry.index
          ? m.geometry.toNonIndexed()
          : m.geometry.clone();
      if (!geo.attributes.normal) geo.computeVertexNormals();
      geo.deleteAttribute('uv');
      geo.deleteAttribute('uv1');
      geo.deleteAttribute('uv2');
      m.updateMatrix();
      geo.applyMatrix4(m.matrix);
      geos.push(geo);
    }
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    if (!merged) return;
    for (const m of meshes) m.removeFromParent();
    merged.computeBoundingSphere();
    const out = new THREE.Mesh(merged, mat);
    out.matrixAutoUpdate = false;
    g.add(out);
  });
}

const heroGeoCache = new Map<string, THREE.BufferGeometry>();

function cachedHeroGeo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = heroGeoCache.get(key);
  if (!geo) {
    geo = create();
    geo.userData.sharedResource = true;
    heroGeoCache.set(key, geo);
  }
  return geo;
}

function sharedSphere(r: number, w = 8, h = 6): THREE.BufferGeometry {
  return cachedHeroGeo(`hsph_${r.toFixed(4)}_${w}_${h}`, () => new THREE.SphereGeometry(r, w, h));
}

export function loftToGeo(data: LoftMeshData): THREE.BufferGeometry {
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

export function vertexMat(
  key: string,
  roughness = 0.8,
  sheen = 0.25,
  clearcoat = 0
): THREE.MeshPhysicalMaterial {
  const full = `vmat_${key}_${roughness.toFixed(2)}_${sheen.toFixed(2)}_${clearcoat.toFixed(2)}`;
  const cached = matCache.get(full) as THREE.MeshPhysicalMaterial | undefined;
  if (cached) return cached;
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness,
    metalness: 0,
    sheen,
    sheenRoughness: 0.72,
    clearcoat,
    clearcoatRoughness: clearcoat > 0 ? 0.18 : 0.6,
  });
  mat.userData.naturalSurface = true;
  mat.userData.sharedResource = true;
  matCache.set(full, mat);
  return mat;
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function makeTube(
  parent: THREE.Object3D,
  mat: THREE.Material,
  cacheKey: string,
  pts: readonly [number, number, number][],
  r0: number,
  r1: number,
  tubular = 10,
  radial = 8
): THREE.Mesh | null {
  let geo = heroGeoCache.get(cacheKey);
  if (!geo) {
    const points: TubePoint[] = new Array(pts.length);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      points[i] = { x: p[0], y: p[1], z: p[2] };
    }
    const data = taperedTube(points, {
      radiusStart: r0,
      radiusEnd: r1,
      tubularSegments: tubular,
      radialSegments: radial,
    });
    if (!data) return null;
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geo.computeBoundingSphere();
    geo.userData.sharedResource = true;
    heroGeoCache.set(cacheKey, geo);
  }
  return addMesh(parent, geo, mat);
}

function addEyePair(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  forwardAxis: 'x' | 'z' = 'x',
  irisHex = '#111012'
): void {
  const iris = solidMat(irisHex, 0.25, 0, 0.7);
  const glint = solidMat('#fbfaf6', 0.12, 0, 0.9);
  const irisGeo = sharedSphere(radius, 8, 6);
  const glintGeo = sharedSphere(radius * 0.36, 5, 4);
  for (const s of [-1, 1]) {
    const ex = forwardAxis === 'x' ? x : s * x;
    const ez = forwardAxis === 'x' ? s * z : z;
    addMesh(parent, irisGeo, iris, ex, y, ez);
    const gx = forwardAxis === 'x' ? ex + radius * 0.48 : ex + s * radius * 0.32;
    const gz = forwardAxis === 'x' ? ez + s * radius * 0.38 : ez + radius * 0.48;
    addMesh(parent, glintGeo, glint, gx, y + radius * 0.42, gz);
  }
}

/* ================================================================== */
/* African Bush Elephant (Loxodonta africana)                          */
/* ================================================================== */

export function buildHeroElephant(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const el = new THREE.Group();
  el.name = 'hero:elephant';
  el.position.set(x, y, z);
  el.rotation.y = ry;
  el.scale.setScalar(sc);

  const skinMat = vertexMat('elephant_skin', 0.9, 0.12, 0);
  const ivory = solidMat('#ebe2cd', 0.34, 0, 0.3);
  const padMat = solidMat('#4b443c', 0.94);

  const hideTop = hexToRgbNorm('#78726a');
  const hideMud = hexToRgbNorm('#5a5046');
  const bellyTone = hexToRgbNorm('#867e73');

  const body = new THREE.Group();
  el.add(body);

  const bodyGeo = cachedHeroGeo('el_body', () => {
    const bodySections: AnimalSection[] = [
      { x: -0.34, y: 0.42, z: 0, rx: 0.17, ryTop: 0.17, ryBottom: 0.16, ridge: 1.04 },
      { x: -0.17, y: 0.45, z: 0, rx: 0.21, ryTop: 0.19, ryBottom: 0.21, ridge: 1.05 },
      { x: 0.02, y: 0.43, z: 0, rx: 0.225, ryTop: 0.16, ryBottom: 0.25, ridge: 1.02 },
      { x: 0.21, y: 0.48, z: 0, rx: 0.2, ryTop: 0.21, ryBottom: 0.22, ridge: 1.12 },
      { x: 0.34, y: 0.52, z: 0, rx: 0.145, ryTop: 0.17, ryBottom: 0.15, ridge: 1.08 },
    ];
    return loftToGeo(
      buildLoftedBody(bodySections, {
        spineSegments: 20,
        radialSegments: 16,
        closed: true,
        capDomeStart: 0.42,
        capDomeEnd: 0.38,
        colorAt: (u, sinUp) => {
          const mud = smoothstep01(0.0, -0.7, sinUp);
          let c = mixRgb(hideTop, bellyTone, smoothstep01(-0.1, -0.5, sinUp) * 0.4);
          c = mixRgb(c, hideMud, mud * 0.72);
          const fold = Math.sin(u * Math.PI * 16) * 0.03 * smoothstep01(0.2, 0.8, sinUp);
          return [c[0] + fold, c[1] + fold, c[2] + fold];
        },
      })
    );
  });
  addMesh(body, bodyGeo, skinMat);

  const head = new THREE.Group();
  head.position.set(0.32, 0.52, 0);
  body.add(head);

  const headGeo = cachedHeroGeo('el_head', () =>
    loftToGeo(
      buildLoftedBody(
        [
          { x: -0.04, y: 0.01, z: 0, rx: 0.135, ryTop: 0.165, ryBottom: 0.125, ridge: 1.08 },
          { x: 0.07, y: 0.045, z: 0, rx: 0.138, ryTop: 0.17, ryBottom: 0.14, ridge: 1.06 },
          { x: 0.16, y: 0.01, z: 0, rx: 0.095, ryTop: 0.11, ryBottom: 0.11, ridge: 1.02 },
        ],
        {
          spineSegments: 10,
          radialSegments: 14,
          closed: true,
          capDomeStart: 0.4,
          capDomeEnd: 0.45,
          colorAt: (_u, sinUp) => mixRgb(hideTop, hideMud, smoothstep01(-0.2, -0.8, sinUp) * 0.5),
        }
      )
    )
  );
  addMesh(head, headGeo, skinMat);
  // Prominent temporal brow arches
  const browGeo = sharedSphere(0.036, 7, 5);
  for (const s of [-1, 1]) {
    addMesh(head, browGeo, skinMat, 0.115, 0.105, s * 0.088).scale.set(1.2, 0.72, 0.85);
  }
  addEyePair(head, 0.125, 0.068, 0.088, 0.014, 'x');

  // Sweeping curved ivory tusks
  for (const s of [-1, 1]) {
    makeTube(
      head,
      ivory,
      `el_tusk_${s}`,
      [
        [0.14, -0.055, s * 0.058],
        [0.24, -0.095, s * 0.078],
        [0.34, -0.065, s * 0.068],
        [0.39, -0.005, s * 0.048],
      ],
      0.019,
      0.004,
      10,
      7
    );
  }

  // Broad Africa-shaped African elephant ears on independent fanning pivots
  const earGeo = cachedHeroGeo('el_ear', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0, halfChord: 0.075, halfThick: 0.013 },
          { span: 0.09, sweep: -0.025, camber: 0.025, halfChord: 0.135, halfThick: 0.011 },
          { span: 0.18, sweep: -0.05, camber: 0.005, halfChord: 0.125, halfThick: 0.009 },
          { span: 0.25, sweep: -0.065, camber: -0.02, halfChord: 0.065, halfThick: 0.005 },
        ],
        {
          axis: 'x',
          spanSegments: 9,
          radialSegments: 10,
          baseRgb: hideTop,
          tipRgb: mixRgb(hideTop, hideMud, 0.45),
        }
      )
    )
  );
  const earL = new THREE.Group();
  const earR = new THREE.Group();
  for (const s of [-1, 1]) {
    const ep = s > 0 ? earL : earR;
    ep.position.set(0.015, 0.045, s * 0.12);
    const blade = addMesh(ep, earGeo, skinMat);
    blade.rotation.y = s * (-Math.PI * 0.42);
    blade.rotation.z = -0.35;
    head.add(ep);
  }

  // Multi-joint articulated S-trunk (upper -> mid -> dexterous prehensile tip)
  const trunkBase = new THREE.Group();
  trunkBase.position.set(0.165, -0.02, 0);
  head.add(trunkBase);
  makeTube(
    trunkBase,
    solidMat('#6e6860', 0.9),
    'el_trunk_up',
    [
      [0, 0.02, 0],
      [0.055, -0.09, 0],
      [0.08, -0.2, 0],
    ],
    0.052,
    0.036,
    8,
    9
  );
  const trunkMid = new THREE.Group();
  trunkMid.position.set(0.08, -0.2, 0);
  trunkBase.add(trunkMid);
  makeTube(
    trunkMid,
    solidMat('#665f57', 0.92),
    'el_trunk_lo',
    [
      [0, 0.01, 0],
      [0.01, -0.09, 0],
      [0.045, -0.17, 0],
      [0.095, -0.19, 0],
    ],
    0.035,
    0.018,
    10,
    8
  );

  // Four sturdy columnar limbs with padded soles strictly planted at y = 0
  const legs: Array<{ hip: THREE.Group; isFront: boolean; phaseIdx: number }> = [];
  const legSpecs: Array<[number, number, boolean, number]> = [
    [0.2, 0.112, true, 0],
    [0.2, -0.112, true, 1],
    [-0.19, 0.105, false, 2],
    [-0.19, -0.105, false, 3],
  ];
  const padGeo = cachedHeroGeo(
    'el_footpad',
    () => new THREE.CylinderGeometry(0.066, 0.072, 0.05, 10)
  );
  for (const [lx, lz, isFront, phaseIdx] of legSpecs) {
    const hipY = 0.34;
    const hip = new THREE.Group();
    hip.position.set(lx, hipY, lz);
    el.add(hip);
    const legGeo = cachedHeroGeo(`el_leg_${isFront ? 'f' : 'r'}`, () =>
      loftToGeo(
        buildLoftedBody(
          [
            { x: 0, y: 0.04, z: 0, rx: isFront ? 0.082 : 0.092, ryTop: 0.088, ryBottom: 0.088 },
            { x: 0.008, y: -0.15, z: 0, rx: 0.068, ryTop: 0.072, ryBottom: 0.072 },
            { x: 0.004, y: -0.3, z: 0, rx: 0.064, ryTop: 0.066, ryBottom: 0.066 },
          ],
          {
            spineSegments: 8,
            radialSegments: 10,
            upHint: [1, 0, 0],
            closed: true,
            colorAt: (u) => mixRgb(hideTop, hideMud, smoothstep01(0.35, 0.95, u)),
          }
        )
      )
    );
    addMesh(hip, legGeo, skinMat);
    addMesh(hip, padGeo, padMat, 0.004, -hipY + 0.025, 0);
    // 3 sculpted keratin toenails rimming front of each foot pad
    const nailGeo = sharedSphere(0.015, 6, 5);
    for (const nz of [-0.036, 0, 0.036]) {
      const nX = nz === 0 ? 0.068 : 0.058;
      addMesh(hip, nailGeo, ivory, nX, -hipY + 0.016, nz).scale.set(0.85, 0.82, 0.92);
    }
    legs.push({ hip, isFront, phaseIdx });
  }

  // Tail pivot
  const tail = new THREE.Group();
  tail.position.set(-0.35, 0.41, 0);
  body.add(tail);
  makeTube(
    tail,
    solidMat('#645d55', 0.9),
    'el_tail',
    [
      [0, 0, 0],
      [-0.045, -0.11, 0],
      [-0.06, -0.22, 0],
    ],
    0.016,
    0.007,
    6,
    6
  );
  // Coarse black tail-tip bristle tuft
  addMesh(tail, sharedSphere(0.018, 6, 5), solidMat('#231f1d', 0.88), -0.064, -0.242, 0).scale.set(
    0.72,
    1.75,
    0.58
  );

  const restBodyY = body.position.y;
  el.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    // Heavy slow elephant amble
    const gait = gaitPose('walk', t * 0.28, frozen ? 0 : 0.72, {
      duty: 0.72,
      heave: 0.009,
      pitch: 0.018,
    });
    const breath = Math.sin(t * 0.78) * 0.012;
    body.scale.set(1 + breath * 0.4, 1 + breath * 0.6, 1 + breath);
    body.position.y = restBodyY + gait.heave;
    body.rotation.z = -gait.pitch;
    body.rotation.x = gait.roll * 0.7;

    for (const leg of legs) {
      leg.hip.rotation.z = frozen ? 0 : gait.strides[leg.phaseIdx] * 0.14;
    }

    // Curious S-curve trunk sniff / water drink wave + follow-through tip
    const sniff = frozen ? 0 : Math.sin(t * 0.65) * 0.22 + Math.max(0, Math.sin(t * 0.21)) * 0.28;
    head.rotation.z = frozen ? 0 : -gait.headCounter + Math.sin(t * 0.35) * 0.04;
    head.rotation.y = frozen ? 0 : Math.sin(t * 0.24) * 0.08;
    trunkBase.rotation.z = sniff;
    trunkMid.rotation.z = frozen ? 0 : Math.sin(t * 0.65 - 0.75) * 0.35;

    // Gentle ear fanning for thermoregulation
    const fanL = frozen ? 0 : Math.sin(t * 1.15) * 0.2 + Math.max(0, Math.sin(t * 0.42)) * 0.16;
    const fanR = frozen
      ? 0
      : Math.sin(t * 1.15 + 0.4) * 0.2 + Math.max(0, Math.sin(t * 0.42)) * 0.16;
    earL.rotation.y = fanL;
    earR.rotation.y = -fanR;

    tail.rotation.z = frozen ? 0 : Math.sin(t * 1.35) * 0.11;
    tail.rotation.x = frozen ? 0 : Math.sin(t * 0.95) * 0.16;
  };

  g.add(el);
  return el;
}

/* ================================================================== */
/* African Penguin (Spheniscus demersus)                               */
/* ================================================================== */

export function buildHeroPenguin(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const pg = new THREE.Group();
  pg.name = 'hero:penguin';
  pg.position.set(x, y, z);
  pg.rotation.y = ry;
  pg.scale.setScalar(sc);

  const skinMat = vertexMat('penguin_plumage', 0.62, 0.28, 0.05);
  const darkMat = solidMat('#1c212b', 0.38, 0, 0.35);
  const pinkMat = solidMat('#d47b7f', 0.6);

  const blk = hexToRgbNorm('#1d222c');
  const wht = hexToRgbNorm('#eae6db');

  // Upright sculpted body -> domed head (forward = +Z, dorsal back = -Z, belly = +Z!)
  const pivot = new THREE.Group();
  pg.add(pivot);

  const bodyGeo = cachedHeroGeo('pg_body', () =>
    loftToGeo(
      buildLoftedBody(
        [
          { x: 0, y: 0.015, z: -0.004, rx: 0.045, ryTop: 0.044, ryBottom: 0.042 },
          { x: 0, y: 0.085, z: 0.004, rx: 0.062, ryTop: 0.064, ryBottom: 0.058 },
          { x: 0, y: 0.155, z: 0.008, rx: 0.054, ryTop: 0.056, ryBottom: 0.048 },
          { x: 0, y: 0.205, z: 0.01, rx: 0.036, ryTop: 0.038, ryBottom: 0.036 },
        ],
        {
          spineSegments: 14,
          radialSegments: 16,
          upHint: [0, 0, -1],
          closed: true,
          capDomeStart: 0.2,
          capDomeEnd: 0.45,
          colorAt: (u, sinUp) => {
            const inBellySide = smoothstep01(-0.08, -0.24, sinUp);
            const belowNeck = 1 - smoothstep01(0.72, 0.78, u);
            const chestBand = smoothstep01(0.54, 0.58, u) * (1 - smoothstep01(0.63, 0.67, u));
            const faceHighlight =
              smoothstep01(0.78, 0.86, u) *
              (1 - smoothstep01(0.92, 0.96, u)) *
              smoothstep01(-0.3, -0.05, sinUp) *
              (1 - smoothstep01(0.25, 0.45, sinUp));
            const whiteAmount = Math.max(
              faceHighlight * 0.75,
              inBellySide * belowNeck * (1 - chestBand)
            );
            return mixRgb(blk, wht, whiteAmount);
          },
        }
      )
    )
  );
  addMesh(pivot, bodyGeo, skinMat);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.202, 0.01);
  pivot.add(headGroup);

  makeTube(
    headGroup,
    darkMat,
    'pg_bill',
    [
      [0, -0.005, 0.025],
      [0, -0.007, 0.052],
      [0, -0.014, 0.072],
    ],
    0.013,
    0.002,
    6,
    6
  );
  const glandGeo = sharedSphere(0.0085, 6, 5);
  for (const s of [-1, 1]) {
    addMesh(headGroup, glandGeo, pinkMat, s * 0.021, 0.006, 0.022).scale.set(0.7, 0.8, 1.15);
  }
  addEyePair(headGroup, 0.018, -0.002, 0.032, 0.0065, 'z');
  mergeChildrenByMaterial(headGroup);

  const flipGeo = cachedHeroGeo('pg_flipper', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0, halfChord: 0.02, halfThick: 0.007 },
          { span: 0.045, sweep: -0.006, camber: 0.003, halfChord: 0.023, halfThick: 0.006 },
          { span: 0.095, sweep: -0.014, camber: 0.002, halfChord: 0.011, halfThick: 0.003 },
        ],
        {
          axis: 'x',
          spanSegments: 7,
          radialSegments: 8,
          baseRgb: blk,
          tipRgb: hexToRgbNorm('#2c3442'),
        }
      )
    )
  );
  const flipperL = new THREE.Group();
  const flipperR = new THREE.Group();
  for (const s of [-1, 1]) {
    const fp = s > 0 ? flipperL : flipperR;
    fp.position.set(s * 0.055, 0.155, 0.006);
    const fl = addMesh(fp, flipGeo, skinMat);
    fl.rotation.z = s > 0 ? -Math.PI * 0.44 : Math.PI * 0.44;
    if (s < 0) fl.scale.z = -1;
    pivot.add(fp);
  }

  const footL = new THREE.Group();
  const footR = new THREE.Group();
  const footGeo = cachedHeroGeo('pg_foot', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0.005, halfChord: 0.011, halfThick: 0.005 },
          { span: 0.024, sweep: 0, camber: 0.004, halfChord: 0.015, halfThick: 0.004 },
          { span: 0.042, sweep: 0, camber: 0.003, halfChord: 0.018, halfThick: 0.0025 },
        ],
        { axis: 'z', spanSegments: 5, radialSegments: 6, baseRgb: blk, tipRgb: blk }
      )
    )
  );
  footL.position.set(0.024, 0, 0.006);
  footR.position.set(-0.024, 0, 0.006);
  addMesh(footL, footGeo, skinMat).rotation.y = 0.14;
  addMesh(footR, footGeo, skinMat).rotation.y = -0.14;
  pg.add(footL, footR);

  pg.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    const waddle = frozen ? 0 : Math.sin(t * 2.2);
    pivot.rotation.z = waddle * 0.11;
    pivot.rotation.y = frozen ? 0 : Math.sin(t * 1.1) * 0.09;
    pivot.position.y = frozen ? 0 : Math.abs(waddle) * 0.008;
    // Flippers flap slightly opposite body rock for natural balance
    flipperL.rotation.z = frozen ? 0 : 0.06 + Math.sin(t * 2.2 + 0.5) * 0.24;
    flipperR.rotation.z = frozen ? 0 : -0.06 + Math.sin(t * 2.2 + 0.5) * 0.24;
    headGroup.rotation.y = frozen ? 0 : Math.sin(t * 0.72) * 0.16;
    headGroup.rotation.x = frozen ? 0 : Math.sin(t * 0.45) * 0.08;
  };

  g.add(pg);
  return pg;
}

/* ================================================================== */
/* Southern Right Whale (Eubalaena australis)                          */
/* ================================================================== */

export function buildHeroWhale(sc = 1): THREE.Group {
  const wh = new THREE.Group();
  wh.name = 'hero:whale';
  wh.scale.setScalar(sc);

  const skinMat = vertexMat('whale_skin', 0.28, 0, 0.65);
  const callosityMat = solidMat('#cfc9b8', 0.85);

  const slate = hexToRgbNorm('#27313d');
  const bellyPale = hexToRgbNorm('#a7b1b6');

  const bodyGeo = cachedHeroGeo('wh_body', () =>
    loftToGeo(
      buildLoftedBody(
        [
          { x: -0.68, y: 0, z: 0, rx: 0.042, ryTop: 0.048, ryBottom: 0.048, ridge: 1.05 },
          { x: -0.35, y: 0, z: 0, rx: 0.14, ryTop: 0.12, ryBottom: 0.115, ridge: 1.05 },
          { x: 0.02, y: 0.01, z: 0, rx: 0.26, ryTop: 0.2, ryBottom: 0.22, ridge: 1.02 },
          { x: 0.34, y: 0.01, z: 0, rx: 0.22, ryTop: 0.18, ryBottom: 0.21, ridge: 1.0 },
          { x: 0.54, y: -0.01, z: 0, rx: 0.13, ryTop: 0.125, ryBottom: 0.15, ridge: 0.96 },
        ],
        {
          spineSegments: 22,
          radialSegments: 16,
          closed: true,
          capDomeStart: 0.3,
          capDomeEnd: 0.42,
          colorAt: (u, sinUp) => {
            const blaze = smoothstep01(-0.22, -0.78, sinUp) * smoothstep01(0.25, 0.82, u);
            return mixRgb(slate, bellyPale, blaze * 0.92);
          },
        }
      )
    )
  );
  addMesh(wh, bodyGeo, skinMat);

  addMesh(wh, sharedSphere(0.05, 8, 6), callosityMat, 0.52, 0.095, 0).scale.set(1.3, 0.58, 0.65);
  const calMid = sharedSphere(0.028, 6, 5);
  const calSm = sharedSphere(0.021, 6, 5);
  for (const s of [-1, 1]) {
    addMesh(wh, calMid, callosityMat, 0.39, 0.125, s * 0.075);
    addMesh(wh, calSm, callosityMat, 0.27, 0.14, s * 0.045);
  }
  addEyePair(wh, 0.43, 0.01, 0.145, 0.013, 'x');

  const finGeo = cachedHeroGeo('wh_fin', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0, halfChord: 0.08, halfThick: 0.015 },
          { span: 0.14, sweep: -0.025, camber: -0.012, halfChord: 0.115, halfThick: 0.013 },
          { span: 0.26, sweep: -0.065, camber: -0.028, halfChord: 0.078, halfThick: 0.008 },
        ],
        { axis: 'z', spanSegments: 8, radialSegments: 8, baseRgb: slate, tipRgb: slate }
      )
    )
  );
  const finL = new THREE.Group();
  const finR = new THREE.Group();
  finL.position.set(0.2, -0.08, 0.2);
  finR.position.set(0.2, -0.08, -0.2);
  addMesh(finL, finGeo, skinMat).rotation.x = 0.28;
  const finRM = addMesh(finR, finGeo, skinMat);
  finRM.scale.z = -1;
  finRM.rotation.x = -0.28;
  wh.add(finL, finR);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(-0.62, 0, 0);
  wh.add(tailPivot);
  const flukeGeo = cachedHeroGeo('wh_fluke', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: -0.02, camber: 0, halfChord: 0.095, halfThick: 0.018 },
          { span: 0.18, sweep: -0.09, camber: 0.006, halfChord: 0.135, halfThick: 0.012 },
          { span: 0.34, sweep: -0.18, camber: 0.002, halfChord: 0.045, halfThick: 0.005 },
        ],
        {
          axis: 'z',
          spanSegments: 9,
          radialSegments: 8,
          baseRgb: slate,
          tipRgb: hexToRgbNorm('#36424f'),
        }
      )
    )
  );
  const f1 = addMesh(tailPivot, flukeGeo, skinMat, -0.06, 0, 0.01);
  f1.rotation.y = 0.22;
  const f2 = addMesh(tailPivot, flukeGeo, skinMat, -0.06, 0, -0.01);
  f2.scale.z = -1;
  f2.rotation.y = -0.22;

  wh.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    const stroke = frozen ? 0 : Math.sin(t * 2.1);
    tailPivot.rotation.z = stroke * 0.26;
    finL.rotation.x = frozen ? 0 : Math.sin(t * 1.15) * 0.14;
    finR.rotation.x = frozen ? 0 : -Math.sin(t * 1.15) * 0.14;
  };

  return wh;
}

/* ================================================================== */
/* Estuary Hippo (Hippopotamus amphibius)                              */
/* ================================================================== */

export function buildHeroHippo(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const hp = new THREE.Group();
  hp.name = 'hero:hippo';
  hp.position.set(x, y, z);
  hp.rotation.y = ry;
  hp.scale.setScalar(sc);

  const skinMat = vertexMat('hippo_wet', 0.38, 0, 0.45);
  const dorsal = hexToRgbNorm('#5c4c4f');
  const rosy = hexToRgbNorm('#9a7070');

  const pivot = new THREE.Group();
  hp.add(pivot);

  const bodyGeo = cachedHeroGeo('hp_body', () =>
    loftToGeo(
      buildLoftedBody(
        [
          { x: -0.25, y: 0.01, z: 0, rx: 0.13, ryTop: 0.11, ryBottom: 0.09 },
          { x: 0.0, y: 0.025, z: 0, rx: 0.185, ryTop: 0.145, ryBottom: 0.11 },
          { x: 0.24, y: 0.065, z: 0, rx: 0.125, ryTop: 0.11, ryBottom: 0.09 },
          { x: 0.38, y: 0.055, z: 0, rx: 0.105, ryTop: 0.075, ryBottom: 0.085, ridge: 0.88 },
        ],
        {
          spineSegments: 14,
          radialSegments: 14,
          closed: true,
          colorAt: (_u, sinUp) => mixRgb(dorsal, rosy, smoothstep01(-0.05, -0.65, sinUp) * 0.85),
        }
      )
    )
  );
  addMesh(pivot, bodyGeo, skinMat);

  addEyePair(pivot, 0.245, 0.145, 0.055, 0.018, 'x');

  const nostrilMat = solidMat('#2c2426', 0.22, 0, 0.75);
  const earL = new THREE.Group();
  const earR = new THREE.Group();
  const earGeo = sharedSphere(0.016, 7, 6);
  earL.position.set(0.185, 0.15, 0.065);
  earR.position.set(0.185, 0.15, -0.065);
  addMesh(earL, earGeo, nostrilMat).scale.set(0.6, 1.3, 0.85);
  addMesh(earR, earGeo, nostrilMat).scale.set(0.6, 1.3, 0.85);
  pivot.add(earL, earR);

  const nostrilGeo = sharedSphere(0.013, 6, 5);
  for (const s of [-1, 1]) {
    addMesh(pivot, nostrilGeo, nostrilMat, 0.4, 0.088, s * 0.036);
  }

  hp.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    pivot.position.y = frozen ? 0 : Math.sin(t * 0.9) * 0.014;
    pivot.rotation.z = frozen ? 0 : Math.sin(t * 0.7) * 0.03;
    const cyc = (((t * 0.42) % 1) + 1) % 1;
    const flick = !frozen && cyc < 0.15 ? Math.sin((cyc / 0.15) * Math.PI) * 0.45 : 0;
    earL.rotation.z = flick;
    earR.rotation.z = -flick * 0.8;
  };

  g.add(hp);
  return hp;
}

/* ================================================================== */
/* Greater Flamingo (Phoenicopterus roseus)                            */
/* ================================================================== */

export function buildHeroFlamingo(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const fl = new THREE.Group();
  fl.name = 'hero:flamingo';
  fl.position.set(x, y, z);
  fl.rotation.y = ry;
  fl.scale.setScalar(sc);

  const skinMat = vertexMat('flamingo_plumage', 0.78, 0.35);
  const legMat = solidMat('#c47b78', 0.72);
  const blkMat = solidMat('#231f27', 0.65);

  const rose = hexToRgbNorm('#e8878b');
  const pale = hexToRgbNorm('#f4cec9');
  const darkWing = hexToRgbNorm('#231f27');

  const body = new THREE.Group();
  fl.add(body);

  const torsoGeo = cachedHeroGeo('fl_torso', () =>
    loftToGeo(
      buildLoftedBody(
        [
          { x: -0.22, y: 0.36, z: 0, rx: 0.025, ryTop: 0.02, ryBottom: 0.02 },
          { x: -0.06, y: 0.35, z: 0, rx: 0.095, ryTop: 0.09, ryBottom: 0.095 },
          { x: 0.11, y: 0.37, z: 0, rx: 0.08, ryTop: 0.085, ryBottom: 0.09 },
        ],
        {
          spineSegments: 12,
          radialSegments: 12,
          closed: true,
          colorAt: (u, sinUp) => {
            let c = mixRgb(rose, pale, smoothstep01(-0.1, -0.65, sinUp) * 0.75);
            const wingTip = (1 - smoothstep01(0.18, 0.45, u)) * smoothstep01(-0.1, 0.35, sinUp);
            c = mixRgb(c, darkWing, wingTip * 0.75);
            return c;
          },
        }
      )
    )
  );
  addMesh(body, torsoGeo, skinMat);

  // Layered folded wing plumage flanking torso
  const flWingGeo = cachedHeroGeo('fl_wing', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0.005, halfChord: 0.045, halfThick: 0.012 },
          { span: -0.12, sweep: -0.01, camber: 0.008, halfChord: 0.052, halfThick: 0.01 },
          { span: -0.24, sweep: -0.025, camber: -0.004, halfChord: 0.022, halfThick: 0.004 },
        ],
        { axis: 'x', spanSegments: 7, radialSegments: 7, baseRgb: rose, tipRgb: darkWing }
      )
    )
  );
  for (const s of [-1, 1]) {
    const fw = addMesh(body, flWingGeo, skinMat, 0.07, 0.365, s * 0.076);
    fw.rotation.y = s * 0.12;
  }

  const neckPivot = new THREE.Group();
  neckPivot.position.set(0.11, 0.39, 0);
  body.add(neckPivot);
  makeTube(
    neckPivot,
    solidMat('#ec9496', 0.8),
    'fl_neck',
    [
      [0, 0, 0],
      [0.075, 0.13, 0],
      [-0.01, 0.25, 0],
      [0.075, 0.24, 0],
    ],
    0.025,
    0.019,
    12,
    8
  );
  addMesh(neckPivot, sharedSphere(0.04, 8, 6), solidMat('#f3c9c4', 0.8), 0.08, 0.24, 0);
  makeTube(
    neckPivot,
    blkMat,
    'fl_bill',
    [
      [0.105, 0.235, 0],
      [0.145, 0.215, 0],
      [0.165, 0.17, 0],
    ],
    0.018,
    0.003,
    7,
    6
  );
  addEyePair(neckPivot, 0.096, 0.252, 0.028, 0.0085, 'x');

  // Backward-bending flamingo ankle joint & sculpted 3-toe webbed feet flush at y = 0
  const flFootGeo = cachedHeroGeo('fl_foot_webbed', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0.004, halfChord: 0.01, halfThick: 0.005 },
          { span: 0.028, sweep: 0, camber: 0.003, halfChord: 0.019, halfThick: 0.0035 },
          { span: 0.052, sweep: 0, camber: 0.002, halfChord: 0.024, halfThick: 0.002 },
        ],
        { axis: 'x', spanSegments: 5, radialSegments: 6, baseRgb: darkWing, tipRgb: darkWing }
      )
    )
  );
  const flKneeKnob = sharedSphere(0.013, 6, 5);
  for (const s of [-1, 1]) {
    makeTube(
      fl,
      legMat,
      `fl_leg_${s}`,
      [
        [0.01, 0.31, s * 0.036],
        [-0.028, 0.19, s * 0.036],
        [-0.004, 0.006, s * 0.036],
      ],
      0.011,
      0.0075,
      8,
      6
    );
    addMesh(fl, flKneeKnob, legMat, -0.028, 0.19, s * 0.036);
    addMesh(fl, flFootGeo, skinMat, -0.006, 0.002, s * 0.036);
  }

  fl.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    body.rotation.z = frozen ? 0 : Math.sin(t * 0.8) * 0.04;
    neckPivot.rotation.z = frozen ? 0 : -Math.sin(t * 0.55) * 0.22;
    neckPivot.rotation.y = frozen ? 0 : Math.sin(t * 0.37) * 0.12;
  };

  g.add(fl);
  return fl;
}

/* ================================================================== */
/* Cape Gannet (Seabird), Cape Sugarbird, Bearded Vulture, Rock Dassie */
/* ================================================================== */

export function buildHeroSeabird(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const sb = new THREE.Group();
  sb.name = 'hero:seabird';
  sb.position.set(x, y, z);
  sb.rotation.y = ry;
  sb.scale.setScalar(sc);

  const skinMat = vertexMat('seabird_plumage', 0.72, 0.3);
  const billMat = solidMat('#cf9a52', 0.38, 0, 0.28);
  const legMat = solidMat('#22262c', 0.66);

  const wht = hexToRgbNorm('#f2f1ea');
  const gold = hexToRgbNorm('#d9aa4e');
  const blk = hexToRgbNorm('#22262c');

  const bodyGeo = cachedHeroGeo('sb_body', () =>
    loftToGeo(
      buildLoftedBody(
        [
          { x: 0, y: 0.29, z: -0.2, rx: 0.045, ryTop: 0.016, ryBottom: 0.014 },
          { x: 0, y: 0.3, z: 0.0, rx: 0.1, ryTop: 0.088, ryBottom: 0.082 },
          { x: 0, y: 0.39, z: 0.13, rx: 0.056, ryTop: 0.058, ryBottom: 0.056 },
        ],
        {
          spineSegments: 12,
          radialSegments: 12,
          closed: true,
          colorAt: (u, sinUp) =>
            mixRgb(wht, gold, smoothstep01(0.7, 0.96, u) * smoothstep01(0.05, 0.65, sinUp)),
        }
      )
    )
  );
  addMesh(sb, bodyGeo, skinMat);
  // Dark wedged tail fan behind body
  const sbTailGeo = cachedHeroGeo('sb_tail', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0, halfChord: 0.036, halfThick: 0.008 },
          { span: -0.075, sweep: 0, camber: 0.006, halfChord: 0.032, halfThick: 0.005 },
          { span: -0.14, sweep: 0, camber: 0.01, halfChord: 0.009, halfThick: 0.0025 },
        ],
        { axis: 'z', spanSegments: 6, radialSegments: 6, baseRgb: wht, tipRgb: blk }
      )
    )
  );
  addMesh(sb, sbTailGeo, skinMat, 0, 0.29, -0.19);
  makeTube(
    sb,
    billMat,
    'sb_bill',
    [
      [0, 0.4, 0.16],
      [0, 0.395, 0.25],
    ],
    0.016,
    0.002,
    5,
    6
  );
  addEyePair(sb, 0.034, 0.41, 0.16, 0.0075, 'z');

  const wingGeo = cachedHeroGeo('sb_wing', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0, halfChord: 0.05, halfThick: 0.01 },
          { span: 0.18, sweep: -0.025, camber: 0.012, halfChord: 0.042, halfThick: 0.007 },
          { span: 0.34, sweep: -0.075, camber: -0.008, halfChord: 0.018, halfThick: 0.003 },
        ],
        { axis: 'x', spanSegments: 8, radialSegments: 8, baseRgb: wht, tipRgb: blk }
      )
    )
  );
  const wL = new THREE.Group();
  const wR = new THREE.Group();
  wL.position.set(0.06, 0.33, 0.01);
  wR.position.set(-0.06, 0.33, 0.01);
  addMesh(wL, wingGeo, skinMat);
  const wRm = addMesh(wR, wingGeo, skinMat);
  wRm.scale.x = -1;
  sb.add(wL, wR);

  // Tapered legs with sculpted webbed feet flush at y = 0
  const sbFootGeo = cachedHeroGeo('sb_foot', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0.004, halfChord: 0.009, halfThick: 0.004 },
          { span: 0.026, sweep: 0, camber: 0.003, halfChord: 0.017, halfThick: 0.003 },
          { span: 0.046, sweep: 0, camber: 0.002, halfChord: 0.021, halfThick: 0.002 },
        ],
        { axis: 'z', spanSegments: 5, radialSegments: 6, baseRgb: blk, tipRgb: blk }
      )
    )
  );
  for (const s of [-1, 1]) {
    makeTube(
      sb,
      legMat,
      `sb_leg_${s}`,
      [
        [s * 0.032, 0.215, 0.012],
        [s * 0.032, 0.11, 0.008],
        [s * 0.032, 0.005, 0.016],
      ],
      0.012,
      0.007,
      6,
      6
    );
    addMesh(sb, sbFootGeo, skinMat, s * 0.032, 0.002, 0.016);
  }

  sb.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    const f = Math.sin(t * 2.4) * 0.18;
    wL.rotation.z = frozen ? 0.15 : 0.15 + f;
    wR.rotation.z = frozen ? -0.15 : -0.15 - f;
  };
  g.add(sb);
  return sb;
}

export function buildHeroSugarbird(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const sg = new THREE.Group();
  sg.name = 'hero:sugarbird';
  sg.position.set(x, y, z);
  sg.rotation.y = ry;
  sg.scale.setScalar(sc);

  const skinMat = vertexMat('sugarbird_plumage', 0.82, 0.36);
  const billMat = solidMat('#3a3026', 0.7);
  const olive = hexToRgbNorm('#8a8f52');
  const amber = hexToRgbNorm('#cc8c3d');
  const cap = hexToRgbNorm('#3c3529');

  const bodyGeo = cachedHeroGeo('sg_body', () =>
    loftToGeo(
      buildLoftedBody(
        [
          { x: 0, y: 0.25, z: -0.11, rx: 0.04, ryTop: 0.04, ryBottom: 0.04 },
          { x: 0, y: 0.28, z: 0.0, rx: 0.088, ryTop: 0.082, ryBottom: 0.085 },
          { x: 0, y: 0.39, z: 0.095, rx: 0.054, ryTop: 0.056, ryBottom: 0.052 },
        ],
        {
          spineSegments: 12,
          radialSegments: 12,
          closed: true,
          colorAt: (u, sinUp) => {
            let c = mixRgb(
              olive,
              amber,
              smoothstep01(-0.1, -0.65, sinUp) * (1 - smoothstep01(0.75, 0.9, u))
            );
            c = mixRgb(c, cap, smoothstep01(0.75, 0.94, u) * smoothstep01(0.15, 0.75, sinUp));
            return c;
          },
        }
      )
    )
  );
  addMesh(sg, bodyGeo, skinMat);
  // Characteristic bright yellow undertail covert patch
  addMesh(sg, sharedSphere(0.032, 6, 5), solidMat('#e3b838', 0.78), 0, 0.23, -0.09).scale.set(
    0.85,
    0.72,
    1.15
  );
  // Folded olive-brown songbird wings
  const sgWingGeo = cachedHeroGeo('sg_wing', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0.004, halfChord: 0.032, halfThick: 0.008 },
          { span: -0.095, sweep: -0.01, camber: 0.006, halfChord: 0.028, halfThick: 0.006 },
          { span: -0.175, sweep: -0.02, camber: 0.002, halfChord: 0.011, halfThick: 0.0025 },
        ],
        { axis: 'z', spanSegments: 6, radialSegments: 6, baseRgb: olive, tipRgb: cap }
      )
    )
  );
  for (const s of [-1, 1]) {
    const sw = addMesh(sg, sgWingGeo, skinMat, s * 0.072, 0.305, 0.025);
    sw.rotation.y = s * 0.14;
    sw.rotation.x = -0.18;
  }

  makeTube(
    sg,
    billMat,
    'sg_bill',
    [
      [0, 0.39, 0.13],
      [0, 0.382, 0.21],
      [0, 0.365, 0.27],
    ],
    0.011,
    0.002,
    7,
    6
  );
  addEyePair(sg, 0.032, 0.405, 0.13, 0.007, 'z');

  const tail = new THREE.Group();
  tail.position.set(0, 0.25, -0.11);
  sg.add(tail);
  const tailFeatherGeo = cachedHeroGeo('sg_tail', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0, halfChord: 0.012, halfThick: 0.004 },
          { span: -0.22, sweep: 0, camber: -0.012, halfChord: 0.015, halfThick: 0.003 },
          { span: -0.44, sweep: 0, camber: -0.032, halfChord: 0.008, halfThick: 0.002 },
        ],
        { axis: 'z', spanSegments: 8, radialSegments: 6, baseRgb: olive, tipRgb: cap }
      )
    )
  );
  const sgFootGeo = cachedHeroGeo('sg_foot', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0.003, halfChord: 0.006, halfThick: 0.003 },
          { span: 0.022, sweep: 0, camber: 0.002, halfChord: 0.009, halfThick: 0.002 },
          { span: 0.038, sweep: 0, camber: 0.001, halfChord: 0.011, halfThick: 0.0015 },
        ],
        { axis: 'z', spanSegments: 4, radialSegments: 5, baseRgb: cap, tipRgb: cap }
      )
    )
  );
  for (const s of [-1, 1]) {
    addMesh(tail, tailFeatherGeo, skinMat, s * 0.018, 0, 0).rotation.y = s * 0.06;
    makeTube(
      sg,
      billMat,
      `sg_leg_${s}`,
      [
        [s * 0.028, 0.21, 0.012],
        [s * 0.028, 0.095, 0.004],
        [s * 0.028, 0.004, 0.018],
      ],
      0.009,
      0.0055,
      6,
      5
    );
    addMesh(sg, sgFootGeo, skinMat, s * 0.028, 0.002, 0.018);
  }

  sg.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    tail.rotation.x = frozen ? 0 : Math.sin(t * 1.4) * 0.14;
    tail.rotation.y = frozen ? 0 : Math.sin(t * 0.9) * 0.1;
  };
  g.add(sg);
  return sg;
}

export function buildHeroVulture(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const vu = new THREE.Group();
  vu.name = 'hero:vulture';
  vu.position.set(x, y, z);
  vu.rotation.y = ry;
  vu.scale.setScalar(sc);

  const skinMat = vertexMat('vulture_plumage', 0.82, 0.25);
  const bareMat = solidMat('#9a7868', 0.85);
  const beakMat = solidMat('#c9a24b', 0.34, 0, 0.25);
  const ruffMat = solidMat('#dfd5c3', 0.88);
  const talonCol = hexToRgbNorm('#28221e');

  const bodyCol = hexToRgbNorm('#6b5b4a');
  const ruffCol = hexToRgbNorm('#3a332d');

  const bodyGeo = cachedHeroGeo('vu_body', () =>
    loftToGeo(
      buildLoftedBody(
        [
          { x: -0.2, y: 0.28, z: 0, rx: 0.085, ryTop: 0.022, ryBottom: 0.02 },
          { x: 0.0, y: 0.31, z: 0, rx: 0.145, ryTop: 0.135, ryBottom: 0.125 },
          { x: 0.12, y: 0.41, z: 0, rx: 0.09, ryTop: 0.08, ryBottom: 0.085 },
        ],
        {
          spineSegments: 12,
          radialSegments: 12,
          closed: true,
          colorAt: (u) => mixRgb(bodyCol, ruffCol, smoothstep01(0.65, 0.92, u) * 0.85),
        }
      )
    )
  );
  addMesh(vu, bodyGeo, skinMat);
  // Fluffy neck ruff collar
  const ruffBlob = sharedSphere(0.054, 7, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(
      vu,
      ruffBlob,
      ruffMat,
      0.115 + Math.cos(a) * 0.042,
      0.425,
      Math.sin(a) * 0.048
    ).scale.set(0.85, 0.7, 0.85);
  }
  makeTube(
    vu,
    bareMat,
    'vu_neck',
    [
      [0.11, 0.42, 0],
      [0.17, 0.51, 0],
      [0.21, 0.56, 0],
    ],
    0.038,
    0.028,
    7,
    7
  );
  addMesh(vu, sharedSphere(0.046, 8, 6), bareMat, 0.21, 0.56, 0);
  makeTube(
    vu,
    beakMat,
    'vu_beak',
    [
      [0.235, 0.55, 0],
      [0.28, 0.535, 0],
      [0.285, 0.49, 0],
    ],
    0.015,
    0.003,
    6,
    6
  );
  addEyePair(vu, 0.222, 0.57, 0.032, 0.0085, 'x');

  const wingGeo = cachedHeroGeo('vu_wing', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0, halfChord: 0.085, halfThick: 0.012 },
          { span: 0.24, sweep: -0.04, camber: 0.015, halfChord: 0.072, halfThick: 0.009 },
          { span: 0.44, sweep: -0.1, camber: 0.005, halfChord: 0.028, halfThick: 0.004 },
        ],
        {
          axis: 'z',
          spanSegments: 9,
          radialSegments: 8,
          baseRgb: ruffCol,
          tipRgb: talonCol,
        }
      )
    )
  );
  const wL = new THREE.Group();
  const wR = new THREE.Group();
  wL.position.set(0.0, 0.34, 0.1);
  wR.position.set(0.0, 0.34, -0.1);
  addMesh(wL, wingGeo, skinMat).rotation.x = 0.2;
  const wRm = addMesh(wR, wingGeo, skinMat);
  wRm.scale.z = -1;
  wRm.rotation.x = -0.2;
  vu.add(wL, wR);

  // Feathered thighs, scaly tarsi, and 3-toed talon blades planted at y = 0
  const vuTalonGeo = cachedHeroGeo('vu_talon', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0.005, halfChord: 0.013, halfThick: 0.006 },
          { span: 0.036, sweep: 0, camber: 0.003, halfChord: 0.022, halfThick: 0.004 },
          { span: 0.064, sweep: 0, camber: 0.001, halfChord: 0.012, halfThick: 0.002 },
        ],
        { axis: 'x', spanSegments: 5, radialSegments: 6, baseRgb: bodyCol, tipRgb: talonCol }
      )
    )
  );
  const thighMat = solidMat('#4a3f36', 0.86);
  for (const s of [-1, 1]) {
    makeTube(
      vu,
      thighMat,
      `vu_thigh_${s}`,
      [
        [-0.01, 0.22, s * 0.044],
        [0.01, 0.125, s * 0.044],
      ],
      0.032,
      0.018,
      5,
      6
    );
    makeTube(
      vu,
      beakMat,
      `vu_tarsus_${s}`,
      [
        [0.01, 0.13, s * 0.044],
        [0.005, 0.006, s * 0.044],
      ],
      0.015,
      0.011,
      5,
      6
    );
    addMesh(vu, vuTalonGeo, skinMat, 0.006, 0.002, s * 0.044);
  }

  vu.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    const glide = Math.sin(t * 1.1) * 0.1;
    wL.rotation.x = frozen ? 0 : glide;
    wR.rotation.x = frozen ? 0 : -glide;
  };
  g.add(vu);
  return vu;
}

export function buildHeroDassie(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const ds = new THREE.Group();
  ds.name = 'hero:dassie';
  ds.position.set(x, y, z);
  ds.rotation.y = ry;
  ds.scale.setScalar(sc);

  const skinMat = vertexMat('dassie_fur', 0.9, 0.34);
  const dkMat = solidMat('#544b40', 0.85);
  const furCol = hexToRgbNorm('#9a8f7c');
  const bellyCol = hexToRgbNorm('#cfc4af');
  const pawCol = hexToRgbNorm('#463d34');

  const body = new THREE.Group();
  ds.add(body);

  const bodyGeo = cachedHeroGeo('ds_body', () =>
    loftToGeo(
      buildLoftedBody(
        [
          { x: -0.15, y: 0.1, z: 0, rx: 0.1, ryTop: 0.08, ryBottom: 0.07 },
          { x: 0.0, y: 0.115, z: 0, rx: 0.135, ryTop: 0.105, ryBottom: 0.09 },
          { x: 0.14, y: 0.11, z: 0, rx: 0.085, ryTop: 0.075, ryBottom: 0.07 },
          { x: 0.23, y: 0.1, z: 0, rx: 0.055, ryTop: 0.048, ryBottom: 0.045 },
        ],
        {
          spineSegments: 12,
          radialSegments: 12,
          closed: true,
          colorAt: (_u, sinUp) => mixRgb(furCol, bellyCol, smoothstep01(-0.1, -0.7, sinUp) * 0.75),
        }
      )
    )
  );
  addMesh(body, bodyGeo, skinMat);
  // Subtle dorsal scent-gland dark coat patch + rounded whisker cheeks
  addMesh(body, sharedSphere(0.026, 6, 5), dkMat, -0.02, 0.21, 0).scale.set(1.5, 0.35, 0.85);
  for (const s of [-1, 1]) {
    addMesh(body, sharedSphere(0.024, 6, 5), solidMat('#aea38e', 0.88), 0.215, 0.092, s * 0.032);
  }
  addMesh(body, sharedSphere(0.013, 6, 5), dkMat, 0.25, 0.095, 0);
  addEyePair(body, 0.215, 0.125, 0.04, 0.0085, 'x');

  const earL = new THREE.Group();
  const earR = new THREE.Group();
  const earGeo = sharedSphere(0.024, 6, 5);
  earL.position.set(0.15, 0.16, 0.048);
  earR.position.set(0.15, 0.16, -0.048);
  addMesh(earL, earGeo, dkMat).scale.set(0.45, 1.0, 0.75);
  addMesh(earR, earGeo, dkMat).scale.set(0.45, 1.0, 0.75);
  body.add(earL, earR);

  // Sculpted padded rock-gripping paws at y = 0
  const dsPawGeo = cachedHeroGeo('ds_paw', () =>
    loftToGeo(
      buildSculptedBlade(
        [
          { span: 0, sweep: 0, camber: 0.008, halfChord: 0.018, halfThick: 0.01 },
          { span: 0.026, sweep: 0, camber: 0.004, halfChord: 0.022, halfThick: 0.007 },
          { span: 0.048, sweep: 0, camber: 0.001, halfChord: 0.015, halfThick: 0.0035 },
        ],
        { axis: 'x', spanSegments: 5, radialSegments: 6, baseRgb: furCol, tipRgb: pawCol }
      )
    )
  );
  for (const lx of [-0.09, 0.09]) {
    for (const s of [-1, 1]) {
      addMesh(ds, dsPawGeo, skinMat, lx, 0.003, s * 0.076);
    }
  }

  ds.userData.animate = (phase: number, frozen: boolean): void => {
    const t = frozen ? 0 : phase;
    const br = frozen ? 0 : Math.sin(t * 1.4) * 0.025;
    body.scale.set(1, 1 + br, 1 + br);
    const cyc = (((t * 0.35) % 1) + 1) % 1;
    const flick = !frozen && cyc < 0.12 ? Math.sin((cyc / 0.12) * Math.PI) * 0.42 : 0;
    earL.rotation.z = flick;
    earR.rotation.z = -flick * 0.85;
  };
  g.add(ds);
  return ds;
}
