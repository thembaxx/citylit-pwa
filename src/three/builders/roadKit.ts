import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  buildRoadRibbonBuffers,
  computeCorneringDynamics,
  computeRoadBasis,
  computeVehicleRoadPose,
  type RoadRibbonBuildOptions,
  type Vec3,
} from '../../lib/roadKinematics';
import { markGrounded } from './grounding';
import {
  add,
  C,
  CB,
  G,
  getCarHeadlightMat,
  getCarPoolMat,
  getCarTaillightMat,
  instancedMeshes,
  M,
  mergeByMaterial,
  MStone,
  surfaceDetail,
  type InstanceTransform,
} from './primitives';

export type VehicleKind = 'sedan' | 'suv' | 'bakkie' | 'safari' | 'minibus';

export interface SculptedRoadOptions extends RoadRibbonBuildOptions {
  /** Number of samples along the spline curve. Default 72. */
  readonly segments?: number;
  /** Asphalt / roadbed surface roughness. Default 0.78. */
  readonly roughness?: number;
  /** Centerline dashed markings hex color, or omit/false to skip. Default '#f0d68a'. */
  readonly centerLineColor?: string | false;
  /** Dash / gap lengths in world units. Default [0.22, 0.24]. */
  readonly centerLineDash?: readonly [number, number];
  /** Radial guardrails along edge. Default 'none'. */
  readonly guardrailSide?: 'none' | 'left' | 'right' | 'outer' | 'both';
  /** Center [x, z] for resolving 'outer' guardrail side radially away from peak. Default [0, 0]. */
  readonly outerOriginXZ?: readonly [number, number];
  /** Guardrail color. Default '#8f949a'. */
  readonly guardrailColor?: string;
  /** Add battered masonry buttress piers beneath elevated spans. Default false. */
  readonly retainingPiers?: boolean;
  /** Number of retaining piers along curve. Default 7. */
  readonly pierCount?: number;
  /** Bottom Y for retaining piers when retainingPiers is true. Default 0.14. */
  readonly pierBottomY?: number;
  /** Stone hex for piers. Default '#6a6156'. */
  readonly pierColor?: string;
}

const tmpFwd = new THREE.Vector3();
const tmpUp = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpMat4 = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();

const roadGeoCache = new Map<string, THREE.BufferGeometry>();
const vehiclePaintCache = new Map<string, THREE.MeshPhysicalMaterial>();

function cachedRoadGeo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = roadGeoCache.get(key);
  if (!g) {
    g = create();
    g.userData.sharedResource = true;
    roadGeoCache.set(key, g);
  }
  return g;
}

function cachedBox(key: string, w: number, h: number, d: number): THREE.BufferGeometry {
  return cachedRoadGeo(key, () => new THREE.BoxGeometry(w, h, d));
}

function getVehiclePaintMat(col: string): THREE.MeshPhysicalMaterial {
  let mat = vehiclePaintCache.get(col);
  if (!mat) {
    mat = new THREE.MeshPhysicalMaterial({
      color: col,
      roughness: 0.22,
      metalness: 0.26,
      ior: 1.52,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.65,
    });
    mat.userData.sharedResource = true;
    vehiclePaintCache.set(col, mat);
  }
  return mat;
}

let sharedVehicleGlassMat: THREE.MeshPhysicalMaterial | null = null;
function getVehicleGlassMat(): THREE.MeshPhysicalMaterial {
  if (!sharedVehicleGlassMat) {
    sharedVehicleGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#16202c',
      roughness: 0.05,
      metalness: 0.22,
      ior: 1.52,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.9,
    });
    sharedVehicleGlassMat.userData.sharedResource = true;
  }
  return sharedVehicleGlassMat;
}

/**
 * Create a solid, flat-crowned 3D road deck with curbs, chamfered shoulders,
 * continuous retaining embankment skirt, optional center dashes, radial
 * guardrails, and masonry buttress piers.
 */
export function createSculptedRoad(
  group: THREE.Object3D,
  curve: THREE.Curve<THREE.Vector3>,
  options: SculptedRoadOptions = {}
): {
  readonly mesh: THREE.Mesh;
  readonly samples: Vec3[];
} {
  const segs = Math.max(8, Math.round(options.segments ?? 72));
  const samples: Vec3[] = [];
  const curvePts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const p = curve.getPointAt(u);
    curvePts.push(p);
    samples.push({ x: p.x, y: p.y, z: p.z });
  }

  const buffers = buildRoadRibbonBuffers(samples, options);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(buffers.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(buffers.normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(buffers.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
  geo.computeBoundingSphere();

  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: options.roughness ?? 0.78,
    metalness: 0.03,
    clearcoat: 0.04,
    clearcoatRoughness: 0.32,
    ...surfaceDetail('stone', 0.02),
  });
  mat.userData.naturalSurface = true;

  const mesh = add(group, geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'sculpted-road';

  const hw = options.halfWidth ?? 0.34;
  const sw = options.shoulderWidth ?? 0.065;
  const crown = options.crownHeight ?? 0.014;
  const curbH = options.curbHeight ?? 0.025;

  // Optional dashed center markings aligned to full 3D road tangent & deck normal.
  const lineColor = options.centerLineColor === undefined ? '#f0d68a' : options.centerLineColor;
  if (lineColor) {
    const [dashLen, gapLen] = options.centerLineDash ?? [0.22, 0.24];
    const step = dashLen + gapLen;
    const totalLen = curve.getLength();
    const dashCount = Math.max(2, Math.floor(totalLen / step));
    const dashGeo = cachedBox(`dash_${dashLen.toFixed(2)}`, dashLen, 0.008, 0.03);
    const dashMat = M(lineColor, 0.65);
    const im = new THREE.InstancedMesh(dashGeo, dashMat, dashCount);
    for (let i = 0; i < dashCount; i++) {
      const u = Math.min(0.985, Math.max(0.015, (i + 0.5) / dashCount));
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u);
      const bank = options.bankAt ? options.bankAt(u) : 0;
      const basis = computeRoadBasis(t, bank);
      tmpFwd.set(basis.forward.x, basis.forward.y, basis.forward.z);
      tmpUp.set(basis.up.x, basis.up.y, basis.up.z);
      tmpRight.set(basis.right.x, basis.right.y, basis.right.z);
      tmpMat4.makeBasis(tmpFwd, tmpUp, tmpRight);
      tmpMat4.setPosition(
        p.x + basis.up.x * (crown + 0.004),
        p.y + basis.up.y * (crown + 0.004),
        p.z + basis.up.z * (crown + 0.004)
      );
      im.setMatrixAt(i, tmpMat4);
    }
    im.instanceMatrix.needsUpdate = true;
    im.receiveShadow = true;
    im.userData.noShadow = true;
    im.userData.noGroundHit = true;
    group.add(im);
  }

  // Optional radial guardrails along true lateral road curb shoulders.
  const guardrailSide = options.guardrailSide ?? 'none';
  if (guardrailSide !== 'none') {
    const totalLen = curve.getLength();
    const postSpacing = 0.42;
    const postCount = Math.max(4, Math.floor(totalLen / postSpacing));
    const postGeo = cachedBox('guard_post', 0.032, 0.14, 0.032);
    const railUnitGeo = cachedBox('guard_rail_unit', 1, 0.032, 0.022);
    const railMat = MStone(options.guardrailColor ?? '#8f949a', 0.56, 0.012, 0.25);
    const originX = options.outerOriginXZ?.[0] ?? 0;
    const originZ = options.outerOriginXZ?.[1] ?? 0;

    const sidesToBuild: Array<-1 | 1> =
      guardrailSide === 'left'
        ? [-1]
        : guardrailSide === 'right'
          ? [1]
          : guardrailSide === 'both'
            ? [-1, 1]
            : [];

    if (guardrailSide === 'outer') {
      const midP = curve.getPointAt(0.5);
      const midT = curve.getTangentAt(0.5);
      const basis = computeRoadBasis(midT, 0);
      const radialX = midP.x - originX;
      const radialZ = midP.z - originZ;
      const dotR = radialX * basis.right.x + radialZ * basis.right.z;
      sidesToBuild.push(dotR >= 0 ? 1 : -1);
    }

    const postCountTotal = postCount * sidesToBuild.length;
    const railCountTotal = Math.max(1, (postCount - 1) * sidesToBuild.length);
    const postIM = new THREE.InstancedMesh(postGeo, railMat, postCountTotal);
    const railIM = new THREE.InstancedMesh(railUnitGeo, railMat, railCountTotal);
    let postIdx = 0;
    let railIdx = 0;
    const postTopFlat = new Float32Array(postCount * 3);
    const ptA = new THREE.Vector3();
    const ptB = new THREE.Vector3();
    const segDelta = new THREE.Vector3();
    const segMid = new THREE.Vector3();
    const segScale = new THREE.Vector3();

    for (const sgn of sidesToBuild) {
      const latOffset = sgn * (hw + sw * 0.5);
      for (let i = 0; i < postCount; i++) {
        const u = 0.02 + (i / Math.max(1, postCount - 1)) * 0.96;
        const p = curve.getPointAt(u);
        const t = curve.getTangentAt(u);
        const bank = options.bankAt ? options.bankAt(u) : 0;
        const basis = computeRoadBasis(t, bank);

        const px = p.x + basis.right.x * latOffset + basis.up.x * (curbH + 0.055);
        const py = p.y + basis.right.y * latOffset + basis.up.y * (curbH + 0.055);
        const pz = p.z + basis.right.z * latOffset + basis.up.z * (curbH + 0.055);
        tmpEuler.set(0, Math.atan2(-basis.forward.z, basis.forward.x), 0);
        tmpQuat.setFromEuler(tmpEuler);
        tmpMat4.compose(tmpFwd.set(px, py, pz), tmpQuat, tmpUp.set(1, 1, 1));
        postIM.setMatrixAt(postIdx++, tmpMat4);

        const b = i * 3;
        postTopFlat[b] =
          p.x + basis.right.x * (latOffset - sgn * 0.01) + basis.up.x * (curbH + 0.1);
        postTopFlat[b + 1] =
          p.y + basis.right.y * (latOffset - sgn * 0.01) + basis.up.y * (curbH + 0.1);
        postTopFlat[b + 2] =
          p.z + basis.right.z * (latOffset - sgn * 0.01) + basis.up.z * (curbH + 0.1);
      }
      for (let i = 0; i < postCount - 1; i++) {
        const o0 = i * 3;
        const o1 = o0 + 3;
        ptA.set(postTopFlat[o0], postTopFlat[o0 + 1], postTopFlat[o0 + 2]);
        ptB.set(postTopFlat[o1], postTopFlat[o1 + 1], postTopFlat[o1 + 2]);
        segDelta.subVectors(ptB, ptA);
        const segLen = Math.max(0.05, segDelta.length());
        tmpFwd.copy(segDelta).divideScalar(segLen);
        tmpRight.crossVectors(tmpFwd, tmpUp.set(0, 1, 0));
        if (tmpRight.lengthSq() < 1e-6) tmpRight.set(0, 0, 1);
        else tmpRight.normalize();
        tmpUp.crossVectors(tmpRight, tmpFwd).normalize();
        tmpMat4.makeBasis(tmpFwd, tmpUp, tmpRight);
        tmpQuat.setFromRotationMatrix(tmpMat4);
        segMid.addVectors(ptA, ptB).multiplyScalar(0.5);
        segScale.set(segLen + 0.02, 1, 1);
        tmpMat4.compose(segMid, tmpQuat, segScale);
        railIM.setMatrixAt(railIdx++, tmpMat4);
      }
    }
    postIM.instanceMatrix.needsUpdate = true;
    railIM.instanceMatrix.needsUpdate = true;
    postIM.userData.noGroundHit = true;
    postIM.userData.noPhysicsObstacle = true;
    railIM.userData.noGroundHit = true;
    railIM.userData.noPhysicsObstacle = true;
    group.add(postIM, railIM);
  }

  // Optional masonry retaining piers anchored recessed beneath elevated sections
  if (options.retainingPiers) {
    const pCount = Math.max(3, options.pierCount ?? 7);
    const botY = options.pierBottomY ?? 0.14;
    const pierTransforms: InstanceTransform[] = [];
    for (let i = 0; i < pCount; i++) {
      const u = 0.08 + (i / (pCount - 1)) * 0.84;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u);
      const topY = p.y - 0.11;
      const h = topY - botY;
      if (h <= 0.15) continue;
      pierTransforms.push({
        x: p.x,
        y: botY + h * 0.5,
        z: p.z,
        ry: Math.atan2(-t.z, t.x),
        sx: 0.22,
        sy: h,
        sz: (hw + sw * 0.42) * 2,
      });
    }
    if (pierTransforms.length) {
      instancedMeshes(
        group,
        CB(1, 1, 1, 0.05),
        MStone(options.pierColor ?? '#6d6356', 0.92, 0.032),
        pierTransforms
      );
    }
  }

  return { mesh, samples };
}

/**
 * Stone masonry mountain tunnel portal anchored flush where a scenic road
 * enters or exits a cliff face so roads never terminate dangling in midair.
 */
export function addTunnelPortal(
  group: THREE.Object3D,
  point: THREE.Vector3,
  tangent: THREE.Vector3,
  opts?: {
    stoneColor?: string;
    trimColor?: string;
    scale?: number;
    roadWidth?: number;
  }
): THREE.Group {
  const portal = new THREE.Group();
  portal.position.copy(point);
  const basis = computeRoadBasis({ x: tangent.x, y: 0, z: tangent.z }, 0);
  tmpFwd.set(basis.forward.x, basis.forward.y, basis.forward.z);
  tmpUp.set(0, 1, 0);
  tmpRight.set(basis.right.x, basis.right.y, basis.right.z);
  tmpMat4.makeBasis(tmpFwd, tmpUp, tmpRight);
  portal.quaternion.setFromRotationMatrix(tmpMat4);

  const sc = opts?.scale ?? 1;
  const rw = opts?.roadWidth ?? 0.78;
  portal.scale.setScalar(sc);

  const stone = MStone(opts?.stoneColor ?? '#72685b', 0.92, 0.036);
  const trim = MStone(opts?.trimColor ?? '#9a8f7e', 0.86, 0.024);
  const bore = M('#0a0c10', 0.95);

  // Masonry headwall piers + stepped buttress pilasters + parapet coping + battered wing walls
  const halfSpan = rw * 0.58;
  const archR = rw * 0.5;
  add(portal, CB(0.38, 0.72, 0.24, 0.03), stone, 0, 0.34, -halfSpan - 0.04);
  add(portal, CB(0.38, 0.72, 0.24, 0.03), stone, 0, 0.34, halfSpan + 0.04);
  for (const s of [-1, 1]) {
    // Stepped pier plinths & buttress pilasters
    add(portal, CB(0.46, 0.14, 0.3, 0.02), trim, 0.02, 0.07, s * (halfSpan + 0.05));
    add(portal, CB(0.2, 0.62, 0.16, 0.02), trim, 0.16, 0.31, s * (halfSpan + 0.05));
  }
  // Headwall surround & stepped parapet cap with cornice ledge
  add(portal, CB(0.36, 0.32, rw + 0.42, 0.03), stone, 0, 0.68, 0);
  add(portal, CB(0.4, 0.06, rw + 0.48, 0.015), trim, 0.01, 0.82, 0);
  add(portal, CB(0.44, 0.07, rw + 0.54, 0.02), stone, 0, 0.88, 0);
  // Central keystone & date plaque above arch crown
  add(portal, CB(0.16, 0.14, 0.15, 0.015), trim, 0.19, 0.42 + archR, 0);
  add(portal, CB(0.1, 0.07, 0.24, 0.01), trim, 0.2, 0.72, 0);
  // Wing walls flaring slightly along road entrance
  for (const s of [-1, 1]) {
    const wing = add(portal, CB(0.54, 0.52, 0.16, 0.02), stone, 0.26, 0.2, s * (halfSpan + 0.12));
    wing.rotation.y = -s * 0.28;
    add(portal, CB(0.56, 0.06, 0.2, 0.015), trim, 0.26, 0.46, s * (halfSpan + 0.12)).rotation.y =
      -s * 0.28;
  }
  // Voussoir arch trim ring & individual radial stone blocks + dark deep bore recess
  const archRing = add(
    portal,
    cachedRoadGeo(
      `tunnel_arch_${archR.toFixed(3)}`,
      () => new THREE.TorusGeometry(archR, 0.065, 8, 18, Math.PI)
    ),
    trim,
    0.16,
    0.42,
    0
  );
  archRing.rotation.y = Math.PI / 2;
  const voussoirGeo = cachedRoadGeo('tunnel_voussoir', () => CB(0.1, 0.095, 0.065, 0.012));
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    const v = add(
      portal,
      voussoirGeo,
      i === 4 ? trim : stone,
      0.19,
      0.42 + Math.sin(a) * (archR + 0.015),
      Math.cos(a) * (archR + 0.015)
    );
    v.rotation.x = a - Math.PI * 0.5;
  }

  const boreCyl = add(
    portal,
    C(archR * 0.92, archR * 0.92, 0.52, 16, 1, false, 0, Math.PI),
    bore,
    -0.06,
    0.34,
    0
  );
  boreCyl.rotation.z = Math.PI / 2;
  add(portal, CB(0.5, 0.42, archR * 1.82, 0.01), bore, -0.06, 0.21, 0);

  // Subtle warm portal beacons mounted inside tunnel lip
  const lampMat = G('#ffcf78', 1.25);
  const portalLampGeo = cachedRoadGeo('tunnel_lamp', () => new THREE.SphereGeometry(0.034, 8, 6));
  for (const s of [-1, 1]) {
    add(portal, portalLampGeo, lampMat, 0.18, 0.52, s * (archR * 0.86));
  }

  portal.traverse((child) => {
    child.userData.noGroundHit = true;
    child.userData.noPhysicsObstacle = true;
  });
  group.add(portal);
  return portal;
}

/* ------------------------------------------------------------------ */
/* Pixar-craft articulated vehicles                                   */
/* ------------------------------------------------------------------ */

let sharedWheelTireGeo: THREE.BufferGeometry | null = null;
let sharedWheelRimGeo: THREE.BufferGeometry | null = null;
let sharedWheelSpokeGeo: THREE.BufferGeometry | null = null;
let sharedLampPairGeo: THREE.BufferGeometry | null = null;
let sharedPoolPlaneGeo: THREE.BufferGeometry | null = null;

function createFiveSpokeStarGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const spokes = 5;
  const outerR = 0.052;
  const innerR = 0.021;
  const halfAngle = 0.16;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const x1 = Math.cos(a - halfAngle) * innerR;
    const y1 = Math.sin(a - halfAngle) * innerR;
    const x2 = Math.cos(a - halfAngle * 0.6) * outerR;
    const y2 = Math.sin(a - halfAngle * 0.6) * outerR;
    const x3 = Math.cos(a + halfAngle * 0.6) * outerR;
    const y3 = Math.sin(a + halfAngle * 0.6) * outerR;
    const x4 = Math.cos(a + halfAngle) * innerR;
    const y4 = Math.sin(a + halfAngle) * innerR;
    if (i === 0) s.moveTo(x1, y1);
    else s.lineTo(x1, y1);
    s.lineTo(x2, y2);
    s.lineTo(x3, y3);
    s.lineTo(x4, y4);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.078,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.translate(0, 0, -0.039);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.userData.sharedResource = true;
  return geo;
}

function mergeDisjointBoxes(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false) ?? new THREE.BoxGeometry(0.1, 0.1, 0.1);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  merged.computeBoundingSphere();
  merged.userData.sharedResource = true;
  return merged;
}

function createTireProfileGeo(radius: number, width: number, segments = 18): THREE.BufferGeometry {
  const bevel = Math.min(0.014, radius * 0.16, width * 0.2);
  const coreR = radius - bevel;
  const depth = Math.max(0.01, width - bevel * 2);
  const s = new THREE.Shape();
  s.absarc(0, 0, coreR, 0, Math.PI * 2, false);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: Math.max(8, Math.round(segments / 2)),
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.userData.sharedResource = true;
  return geo;
}

function createSteppedRimGeo(radius: number, width: number, segments = 14): THREE.BufferGeometry {
  const bevel = Math.min(0.008, radius * 0.14, width * 0.14);
  const coreR = radius - bevel;
  const depth = Math.max(0.01, width - bevel * 2);
  const s = new THREE.Shape();
  s.absarc(0, 0, coreR, 0, Math.PI * 2, false);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: Math.max(6, Math.round(segments / 2)),
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.userData.sharedResource = true;
  return geo;
}

function ensureWheelGeos(): {
  tire: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  spoke: THREE.BufferGeometry;
} {
  if (!sharedWheelTireGeo) {
    // Radius = 0.088 so wheel bottom at y=0 places axle center cleanly at y=0.088
    sharedWheelTireGeo = createTireProfileGeo(0.088, 0.074, 18);
    sharedWheelRimGeo = createSteppedRimGeo(0.056, 0.076, 14);
    sharedWheelSpokeGeo = createFiveSpokeStarGeo();
  }
  return {
    tire: sharedWheelTireGeo,
    rim: sharedWheelRimGeo!,
    spoke: sharedWheelSpokeGeo!,
  };
}

export interface DetailedVehicleOptions {
  readonly kind?: VehicleKind;
  readonly color?: string;
  readonly scale?: number;
  readonly withLights?: boolean;
}

/**
 * Create a Pixar-grade miniature vehicle with clearcoat metallic lacquer paint,
 * recessed dark blue-slate glass & pillars, grilles/bumpers/mirrors/racks,
 * a sprung `bodyPivot` for cornering lean + suspension bounce, and 4 rotating
 * `wheels` (+ `frontSteerPivots`) grounded accurately at y = 0.
 */
export function createDetailedVehicle(
  kind: VehicleKind = 'sedan',
  col = '#c84b3a',
  sc = 0.5,
  withLights = true
): THREE.Group {
  const root = new THREE.Group();
  root.name = `vehicle:${kind}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'vehicle:bodyPivot';
  root.add(bodyPivot);

  const paintMat = getVehiclePaintMat(col);
  const glassMat = getVehicleGlassMat();
  const trimMat = M('#1f2328', 0.72, 0.15);
  const chromeMat = M('#d0d5db', 0.22, 0.88);
  const rubberMat = M('#14161a', 0.86, 0.05);
  const alloyMat = M('#b8c0c8', 0.32, 0.78);
  const bedMat = M('#2d3036', 0.82);

  // Dimensions around local +X forward, local +Y up, wheels at y=0 (axle y=0.088)
  const wheelX = kind === 'bakkie' || kind === 'safari' ? 0.33 : kind === 'minibus' ? 0.32 : 0.31;
  const trackZ = 0.215;

  const getBodyProfile = (k: VehicleKind): THREE.BufferGeometry =>
    cachedRoadGeo(`veh_sculpt_body_v2_${k}`, () => {
      const s = new THREE.Shape();
      if (k === 'sedan') {
        s.moveTo(-0.48, 0.105);
        s.lineTo(0.49, 0.105);
        s.lineTo(0.51, 0.2);
        s.lineTo(0.24, 0.236);
        s.lineTo(0.08, 0.358);
        s.lineTo(-0.22, 0.358);
        s.lineTo(-0.34, 0.248);
        s.lineTo(-0.495, 0.228);
      } else if (k === 'suv') {
        s.moveTo(-0.49, 0.115);
        s.lineTo(0.5, 0.115);
        s.lineTo(0.51, 0.245);
        s.lineTo(0.22, 0.27);
        s.lineTo(0.11, 0.415);
        s.lineTo(-0.42, 0.415);
        s.lineTo(-0.49, 0.265);
      } else if (k === 'minibus') {
        s.moveTo(-0.5, 0.11);
        s.lineTo(0.49, 0.11);
        s.lineTo(0.52, 0.225);
        s.lineTo(0.42, 0.395);
        s.lineTo(0.32, 0.435);
        s.lineTo(-0.45, 0.435);
        s.lineTo(-0.5, 0.25);
      } else {
        // Double-cab bakkie & safari expedition 4x4
        s.moveTo(-0.5, 0.12);
        s.lineTo(0.5, 0.12);
        s.lineTo(0.51, 0.25);
        s.lineTo(0.25, 0.275);
        s.lineTo(0.16, 0.405);
        s.lineTo(-0.15, 0.405);
        s.lineTo(-0.17, 0.275);
        s.lineTo(-0.5, 0.275);
      }
      s.closePath();
      const depth = k === 'sedan' ? 0.37 : 0.39;
      const geo = new THREE.ExtrudeGeometry(s, {
        depth,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.022,
        bevelThickness: 0.022,
        curveSegments: 2,
      });
      geo.translate(0, 0, -depth * 0.5);
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      return geo;
    });

  const getGlassProfile = (k: VehicleKind): THREE.BufferGeometry =>
    cachedRoadGeo(`veh_sculpt_glass_v2_${k}`, () => {
      const s = new THREE.Shape();
      if (k === 'sedan') {
        s.moveTo(-0.31, 0.248);
        s.lineTo(0.22, 0.244);
        s.lineTo(0.075, 0.342);
        s.lineTo(-0.205, 0.342);
      } else if (k === 'suv') {
        s.moveTo(-0.45, 0.275);
        s.lineTo(0.2, 0.275);
        s.lineTo(0.1, 0.398);
        s.lineTo(-0.405, 0.398);
      } else if (k === 'minibus') {
        s.moveTo(-0.46, 0.27);
        s.lineTo(0.47, 0.27);
        s.lineTo(0.405, 0.392);
        s.lineTo(0.305, 0.415);
        s.lineTo(-0.42, 0.415);
      } else {
        s.moveTo(-0.145, 0.278);
        s.lineTo(0.23, 0.278);
        s.lineTo(0.15, 0.39);
        s.lineTo(-0.135, 0.39);
      }
      s.closePath();
      const depth = k === 'sedan' ? 0.395 : 0.415;
      const geo = new THREE.ExtrudeGeometry(s, {
        depth,
        bevelEnabled: true,
        bevelSegments: 1,
        bevelSize: 0.008,
        bevelThickness: 0.008,
        curveSegments: 2,
      });
      geo.translate(0, 0, -depth * 0.5);
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      return geo;
    });

  // Batched dark exterior trim per vehicle class (strictly disjoint closed parts)
  const trimGeo = cachedRoadGeo(`veh_trim_batch_v2_${kind}`, () => {
    const parts: THREE.BufferGeometry[] = [
      // Lower rocker chassis sill
      new THREE.BoxGeometry(0.92, 0.064, 0.42).translate(0, 0.098, 0),
      // Front bumper splitter & rear bumper step (clear of sill ends)
      new THREE.BoxGeometry(0.056, 0.068, 0.445).translate(0.506, 0.125, 0),
      new THREE.BoxGeometry(0.054, 0.068, 0.445).translate(-0.506, 0.125, 0),
      // Front chin air-dam lip & rear diffuser valance
      new THREE.BoxGeometry(0.028, 0.02, 0.36).translate(0.525, 0.082, 0),
      new THREE.BoxGeometry(0.026, 0.022, 0.34).translate(-0.524, 0.082, 0),
      // Front radiator grille + rear license recess plinth
      new THREE.BoxGeometry(0.022, 0.062, 0.22).translate(0.526, 0.184, 0),
      new THREE.BoxGeometry(0.016, 0.032, 0.11).translate(-0.524, 0.165, 0),
    ];
    for (const s of [-1, 1]) {
      // Front/rear door handles & flared wheel-arch eyebrows + mudflaps (kept disjoint)
      parts.push(new THREE.BoxGeometry(0.04, 0.012, 0.014).translate(0.06, 0.222, s * 0.224));
      parts.push(new THREE.BoxGeometry(0.04, 0.012, 0.014).translate(-0.14, 0.222, s * 0.224));
      parts.push(new THREE.BoxGeometry(0.21, 0.032, 0.034).translate(wheelX, 0.165, s * 0.226));
      parts.push(new THREE.BoxGeometry(0.21, 0.032, 0.034).translate(-wheelX, 0.165, s * 0.226));
      // B-pillar window divider strip
      parts.push(new THREE.BoxGeometry(0.022, 0.082, 0.012).translate(-0.04, 0.31, s * 0.212));
    }
    if (kind === 'suv') {
      for (const s of [-1, 1]) {
        parts.push(new THREE.BoxGeometry(0.46, 0.016, 0.018).translate(-0.15, 0.448, s * 0.155));
      }
      parts.push(new THREE.BoxGeometry(0.048, 0.012, 0.28).translate(-0.02, 0.448, 0));
      parts.push(new THREE.BoxGeometry(0.048, 0.012, 0.28).translate(-0.28, 0.448, 0));
    } else if (kind === 'bakkie' || kind === 'safari') {
      parts.push(new THREE.BoxGeometry(0.034, 0.12, 0.36).translate(-0.19, 0.36, 0));
      if (kind === 'safari') {
        parts.push(new THREE.BoxGeometry(0.032, 0.1, 0.32).translate(0.556, 0.205, 0));
        for (const s of [-1, 1]) {
          parts.push(new THREE.BoxGeometry(0.022, 0.135, 0.022).translate(-0.46, 0.35, s * 0.18));
        }
      }
    } else if (kind === 'minibus') {
      for (const s of [-1, 1]) {
        parts.push(new THREE.BoxGeometry(0.68, 0.014, 0.014).translate(-0.08, 0.456, s * 0.155));
      }
      parts.push(new THREE.BoxGeometry(0.032, 0.01, 0.28).translate(0.14, 0.456, 0));
      parts.push(new THREE.BoxGeometry(0.032, 0.01, 0.28).translate(-0.28, 0.456, 0));
    }
    return mergeDisjointBoxes(parts);
  });

  // Batched chrome grille slats, twin fog bezels & tailpipes (disjoint)
  const chromeGeo = cachedRoadGeo('veh_chrome_batch_v2', () =>
    mergeDisjointBoxes([
      new THREE.BoxGeometry(0.016, 0.016, 0.18).translate(0.544, 0.192, 0),
      new THREE.BoxGeometry(0.014, 0.01, 0.16).translate(0.544, 0.168, 0),
      new THREE.BoxGeometry(0.014, 0.018, 0.046).translate(0.538, 0.125, -0.145),
      new THREE.BoxGeometry(0.014, 0.018, 0.046).translate(0.538, 0.125, 0.145),
      new THREE.CylinderGeometry(0.014, 0.014, 0.044, 8)
        .rotateZ(Math.PI / 2)
        .translate(-0.542, 0.105, -0.12),
      new THREE.CylinderGeometry(0.014, 0.014, 0.044, 8)
        .rotateZ(Math.PI / 2)
        .translate(-0.542, 0.105, 0.12),
    ])
  );

  add(bodyPivot, trimGeo, trimMat);
  add(bodyPivot, chromeGeo, chromeMat);
  add(bodyPivot, getGlassProfile(kind), glassMat);

  // Cache merged paint-colored body parts (shell + mirrors + spoiler/rails)
  // per vehicle kind so multiple vehicles sharing a paint color auto-instance.
  const paintGeo = cachedRoadGeo(`veh_paint_merged_v2_${kind}`, () => {
    const rawParts: THREE.BufferGeometry[] = [
      new THREE.BufferGeometry().copy(getBodyProfile(kind)),
      new THREE.BufferGeometry().copy(
        cachedRoadGeo('veh_mirror_pair', () =>
          mergeDisjointBoxes([
            new THREE.BoxGeometry(0.034, 0.024, 0.048).translate(0.16, 0.275, -0.245),
            new THREE.BoxGeometry(0.034, 0.024, 0.048).translate(0.16, 0.275, 0.245),
          ])
        )
      ),
    ];
    if (kind === 'sedan') {
      rawParts.push(new THREE.BoxGeometry(0.048, 0.016, 0.36).translate(-0.46, 0.248, 0));
    } else if (kind === 'bakkie' || kind === 'safari') {
      rawParts.push(new THREE.BoxGeometry(0.34, 0.028, 0.025).translate(-0.34, 0.305, -0.205));
      rawParts.push(new THREE.BoxGeometry(0.34, 0.028, 0.025).translate(-0.34, 0.305, 0.205));
    }
    // ExtrudeGeometry (car body) is non-indexed while BoxGeometry is indexed; normalize all parts.
    const parts = rawParts.map((p) => {
      if (p.index) {
        const ni = p.toNonIndexed();
        p.dispose();
        return ni;
      }
      return p;
    });
    return mergeDisjointBoxes(parts);
  });
  add(bodyPivot, paintGeo, paintMat);

  if (kind === 'suv') {
    const spare = add(
      bodyPivot,
      cachedRoadGeo('veh_spare_tire', () =>
        new THREE.CylinderGeometry(0.088, 0.088, 0.055, 14).rotateZ(Math.PI / 2)
      ),
      rubberMat,
      -0.545,
      0.24,
      0
    );
    spare.add(
      new THREE.Mesh(
        cachedRoadGeo('veh_spare_rim', () =>
          new THREE.CylinderGeometry(0.048, 0.048, 0.06, 10).rotateZ(Math.PI / 2)
        ),
        alloyMat
      )
    );
  } else if (kind === 'bakkie' || kind === 'safari') {
    add(
      bodyPivot,
      cachedRoadGeo('veh_bakkie_bed', () => new THREE.BoxGeometry(0.32, 0.032, 0.375)),
      bedMat,
      -0.34,
      0.285,
      0
    );
    if (kind === 'safari') {
      const canopyMat = M('#d8ccb2', 0.85);
      add(
        bodyPivot,
        cachedRoadGeo('veh_safari_canopy', () => new THREE.BoxGeometry(0.4, 0.034, 0.4)),
        canopyMat,
        -0.29,
        0.425,
        0
      );
    }
  } else if (kind === 'minibus') {
    const roofCapMat = M('#f4f1e8', 0.52);
    const blueStripeMat = M('#2268a8', 0.42);
    add(
      bodyPivot,
      cachedRoadGeo('veh_minibus_cap', () => new THREE.BoxGeometry(0.76, 0.028, 0.39)),
      roofCapMat,
      -0.06,
      0.462,
      0
    );
    add(
      bodyPivot,
      cachedRoadGeo('veh_minibus_stripe', () =>
        mergeDisjointBoxes([
          new THREE.BoxGeometry(0.94, 0.026, 0.442).translate(-0.01, 0.23, 0),
          new THREE.BoxGeometry(0.04, 0.035, 0.18).translate(0.35, 0.452, 0),
        ])
      ),
      blueStripeMat
    );
  }

  // Four separately articulated wheels + front steering knuckles resting at y=0
  const { tire, rim, spoke } = ensureWheelGeos();
  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];

  for (const [wx, isFront] of [
    [-wheelX, false],
    [wheelX, true],
  ] as const) {
    for (const side of [-1, 1] as const) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(wx, 0.088, side * trackZ);
      root.add(steerPivot);
      if (isFront) frontSteerPivots.push(steerPivot);

      const spinHub = new THREE.Group();
      steerPivot.add(spinHub);
      add(spinHub, tire, rubberMat);
      add(spinHub, rim, trimMat);
      add(spinHub, spoke, alloyMat);
      wheels.push(spinHub);
    }
  }

  // Flush twin headlight / taillight lens pairs mounted to sprung bodyPivot
  if (!sharedLampPairGeo) {
    sharedLampPairGeo = mergeDisjointBoxes([
      new THREE.BoxGeometry(0.022, 0.036, 0.075).translate(0, 0, -0.155),
      new THREE.BoxGeometry(0.022, 0.036, 0.075).translate(0, 0, 0.155),
    ]);
    sharedLampPairGeo.userData.sharedResource = true;
  }
  const hlLensMat = G('#fff2c0', 1.5);
  const tlLensMat = G('#ff2a2a', 1.5);
  add(bodyPivot, sharedLampPairGeo, hlLensMat, 0.522, 0.17, 0);
  add(bodyPivot, sharedLampPairGeo, tlLensMat, -0.522, 0.185, 0);
  mergeByMaterial(bodyPivot);

  if (withLights) {
    const beamGeo = cachedRoadGeo('veh_beam', () =>
      new THREE.ConeGeometry(0.24, 1.35, 10, 1, true).rotateZ(Math.PI / 2).translate(0.675, 0, 0)
    );
    const tailGeo = cachedRoadGeo('veh_tail', () =>
      new THREE.PlaneGeometry(0.26, 0.26).rotateY(Math.PI / 2)
    );

    const hBeamMat = getCarHeadlightMat();
    const tGlowMat = getCarTaillightMat();
    for (const z of [-0.145, 0.145]) {
      const beam = add(bodyPivot, beamGeo, hBeamMat, 0.53, 0.16, z);
      beam.rotation.z = -0.09;
      beam.castShadow = false;
      beam.receiveShadow = false;
      beam.renderOrder = 4;
      beam.userData.noShadow = true;
      beam.userData.cannotReceiveAO = true;
      beam.userData.noDissolve = true;
      beam.userData.vehicleLightEffect = true;

      const tGlow = add(bodyPivot, tailGeo, tGlowMat, -0.54, 0.18, z);
      tGlow.castShadow = false;
      tGlow.receiveShadow = false;
      tGlow.renderOrder = 4;
      tGlow.userData.noShadow = true;
      tGlow.userData.cannotReceiveAO = true;
      tGlow.userData.noDissolve = true;
      tGlow.userData.vehicleLightEffect = true;
    }

    if (!sharedPoolPlaneGeo) {
      sharedPoolPlaneGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      sharedPoolPlaneGeo.userData.sharedResource = true;
    }
    const pool = add(root, sharedPoolPlaneGeo, getCarPoolMat(), 1.02, 0.006, 0);
    pool.scale.set(1.5, 1, 0.8);
    pool.castShadow = false;
    pool.receiveShadow = false;
    pool.renderOrder = 3;
    pool.userData.noShadow = true;
    pool.userData.cannotReceiveAO = true;
    pool.userData.noDissolve = true;
    pool.userData.vehicleLightEffect = true;
  }

  root.userData.isVehicle = true;
  root.userData.vehicleHasLights = withLights;
  root.userData.wheels = wheels;
  root.userData.frontSteerPivots = frontSteerPivots;
  root.userData.bodyPivot = bodyPivot;
  root.userData.wheelSpin = 0;

  root.scale.setScalar(sc);
  markGrounded(root, 'car', [
    { x: -wheelX, y: 0, z: -trackZ },
    { x: -wheelX, y: 0, z: trackZ },
    { x: wheelX, y: 0, z: -trackZ },
    { x: wheelX, y: 0, z: trackZ },
  ]);
  return root;
}

const drvCurPt = new THREE.Vector3();
const drvCurTan = new THREE.Vector3();
const drvPrevTan = new THREE.Vector3();
const drvNextTan = new THREE.Vector3();

export interface DriveCurveOptions {
  /** Lane offset to the LEFT of travel direction in world units. Default 0.14. */
  readonly laneOffsetLeft?: number;
  /** Vertical offset above the centerline curve point (e.g. crownHeight 0.012). Default 0.012. */
  readonly deckHeightOffset?: number;
  /** Optional banking function matching road's bankAt. */
  readonly bankAt?: (u: number) => number;
  /** Delta-time in seconds for wheel spin integration. Default 0.016. */
  readonly dt?: number;
  /** Curve length if precomputed (saves recalculation per frame). */
  readonly curveLength?: number;
  /** Parametric speed du/dt for estimating linear wheel rotation speed. */
  readonly duPerSec?: number;
  /** Reverse car direction along the curve (travel backward). Default false. */
  readonly reverse?: boolean;
  /** Animation clock time `t` for subtle engine/suspension micro-bounce. */
  readonly time?: number;
  /** Phase offset per vehicle so adjacent cars don't bounce in lockstep. */
  readonly phase?: number;
}

/**
 * Drive a vehicle smoothly along a 3D spline road curve with full pitch/slope
 * alignment, radial left-hand lane offset, dynamic cornering body roll, front
 * wheel steering, and ground-matched wheel spin.
 */
export function driveVehicleAlongCurve(
  vehicle: THREE.Object3D,
  curve: THREE.Curve<THREE.Vector3>,
  u: number,
  opts: DriveCurveOptions = {}
): void {
  const clampedU = ((u % 1) + 1) % 1;
  curve.getPointAt(clampedU, drvCurPt);
  curve.getTangentAt(clampedU, drvCurTan);
  const uPrev = Math.max(0, clampedU - 0.02);
  const uNext = Math.min(1, clampedU + 0.02);
  curve.getTangentAt(uPrev, drvPrevTan);
  curve.getTangentAt(uNext, drvNextTan);

  if (opts.reverse) {
    drvCurTan.negate();
    drvPrevTan.negate();
    drvNextTan.negate();
  }

  const bank = (opts.bankAt ? opts.bankAt(clampedU) : 0) * (opts.reverse ? -1 : 1);
  const lane = opts.laneOffsetLeft ?? 0.14;
  const deckH = opts.deckHeightOffset ?? 0.012;

  const pose = computeVehicleRoadPose(
    { x: drvCurPt.x, y: drvCurPt.y, z: drvCurPt.z },
    { x: drvCurTan.x, y: drvCurTan.y, z: drvCurTan.z },
    lane,
    deckH,
    bank
  );

  vehicle.position.set(pose.position.x, pose.position.y, pose.position.z);

  tmpFwd.set(pose.basis.forward.x, pose.basis.forward.y, pose.basis.forward.z);
  tmpUp.set(pose.basis.up.x, pose.basis.up.y, pose.basis.up.z);
  tmpRight.set(pose.basis.right.x, pose.basis.right.y, pose.basis.right.z);
  tmpMat4.makeBasis(tmpFwd, tmpUp, tmpRight);
  vehicle.quaternion.setFromRotationMatrix(tmpMat4);

  const curveLen = opts.curveLength ?? curve.getLength();
  const dt = opts.dt ?? 0.016;
  const speedUnitsPerSec = Math.abs(opts.duPerSec ?? 0.06) * curveLen;
  const wheelRadiusWorld = 0.088 * (vehicle.scale.x || 1);
  const angularStep = wheelRadiusWorld > 1e-4 ? (speedUnitsPerSec * dt) / wheelRadiusWorld : 0;

  const dynamics = computeCorneringDynamics(
    { x: drvPrevTan.x, y: drvPrevTan.y, z: drvPrevTan.z },
    { x: drvNextTan.x, y: drvNextTan.y, z: drvNextTan.z },
    Math.min(1.4, speedUnitsPerSec * 0.9)
  );

  applyWheelAndSuspension(
    vehicle,
    angularStep,
    dynamics.frontSteer,
    dynamics.bodyRoll,
    opts.time ?? 0,
    opts.phase ?? 0
  );
}

/**
 * Animate wheels and suspension micro-motion for cars moving on linear lanes
 * or bridge decks (Union Buildings, Nelson Mandela Bridge, Bloukrans, Ponte, Orlando).
 */
export function spinAndBounceVehicle(
  vehicle: THREE.Object3D,
  speedUnitsPerSec: number,
  time: number,
  dt: number,
  phase = 0,
  frontSteer = 0
): void {
  const wheelRadiusWorld = 0.088 * (vehicle.scale.x || 1);
  const angularStep = wheelRadiusWorld > 1e-4 ? (speedUnitsPerSec * dt) / wheelRadiusWorld : 0;
  applyWheelAndSuspension(vehicle, angularStep, frontSteer, 0, time, phase);
}

function applyWheelAndSuspension(
  vehicle: THREE.Object3D,
  angularStep: number,
  frontSteer: number,
  bodyRoll: number,
  time: number,
  phase: number
): void {
  // Forward rotation along local +X spins wheels around local -Z
  const nextSpin = ((vehicle.userData.wheelSpin as number | undefined) ?? 0) - angularStep;
  vehicle.userData.wheelSpin = nextSpin;

  const wheels = vehicle.userData.wheels as THREE.Object3D[] | undefined;
  if (wheels) {
    for (let i = 0; i < wheels.length; i++) {
      wheels[i].rotation.z = nextSpin;
    }
  }

  const steerPivots = vehicle.userData.frontSteerPivots as THREE.Object3D[] | undefined;
  if (steerPivots) {
    for (let i = 0; i < steerPivots.length; i++) {
      steerPivots[i].rotation.y = frontSteer;
    }
  }

  const bodyPivot = vehicle.userData.bodyPivot as THREE.Object3D | undefined;
  if (bodyPivot) {
    const roadJitter =
      Math.sin(time * 9.5 + phase) * 0.0024 + Math.sin(time * 4.3 + phase * 1.7) * 0.0014;
    bodyPivot.position.y = roadJitter;
    bodyPivot.rotation.x = bodyRoll;
    bodyPivot.rotation.z = Math.cos(time * 6.2 + phase) * 0.007;
  }
}
