import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PlaceSliceSpec } from '../data/placeSliceSpecs';
import { patchPlacesVolumetricFog, type PlacesShaderEnvironment } from './placesShaders';

export interface BuiltPlaceSlice {
  spec: PlaceSliceSpec;
  root: THREE.Group;
  hitBox: THREE.Mesh;
  ringMesh: THREE.Mesh;
  cloudGroup: THREE.Group;
  waterMats: THREE.ShaderMaterial[];
  glowMats: THREE.MeshStandardMaterial[];
  /** Waterline height used to raycast the pointer wake onto the surface. */
  waterLevel?: number;
  tick?: (elapsed: number, litStrength: number) => void;
  dispose: () => void;
}

export interface SliceSharedAssets {
  env: PlacesShaderEnvironment;
  terrainMat: THREE.MeshStandardMaterial;
  cloudMat: THREE.ShaderMaterial;
  foliageGeo: THREE.BufferGeometry;
  trunkGeo: THREE.BufferGeometry;
  rockGeo: THREE.BufferGeometry;
  boxGeo: THREE.BufferGeometry;
  coneGeo: THREE.BufferGeometry;
  sphereGeo: THREE.BufferGeometry;
  cylinderGeo: THREE.BufferGeometry;
  gableRoofGeo: THREE.BufferGeometry;
  flowerGeo: THREE.BufferGeometry;
  mistPlaneGeo: THREE.BufferGeometry;
  vehBodyGeo: THREE.BufferGeometry;
  vehGlassGeo: THREE.BufferGeometry;
  vehTrimGeo: THREE.BufferGeometry;
  vehRimGeo: THREE.BufferGeometry;
  vehCanopyGeo: THREE.BufferGeometry;
  boatHullGeo: THREE.BufferGeometry;
  vehGlassMat: THREE.MeshStandardMaterial;
  waterTopMats: Map<string, THREE.ShaderMaterial>;
  waterWallMats: THREE.ShaderMaterial[];
  waterWallMatMap: Map<string, THREE.ShaderMaterial>;
  dispose: () => void;
}

export function hashSeed(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hashSeed(ix, iy);
  const b = hashSeed(ix + 1, iy);
  const c = hashSeed(ix, iy + 1);
  const d = hashSeed(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2(x: number, y: number): number {
  return (
    noise2(x, y) * 0.55 +
    noise2(x * 2.1 + 7.3, y * 2.1 + 3.7) * 0.3 +
    noise2(x * 4.3 + 19.1, y * 4.3 + 11.9) * 0.15
  );
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function createGableRoofGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.56, 0);
  s.lineTo(0, 0.5);
  s.lineTo(0.56, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 1.06,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.02,
    bevelThickness: 0.02,
  });
  geo.center();
  return geo;
}

function createSculptedRockGeo(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const facet =
      0.86 +
      0.16 * Math.sin(x * 3.4 + y * 4.1 + z * 2.8) +
      0.08 * Math.cos(x * 7.2 - z * 6.5) -
      Math.pow(Math.max(0, Math.sin(x * 6.5 - z * 5.8 + y * 2.1)), 6) * 0.07;
    const strata = 1 + 0.055 * Math.sin(y * 12.0 + x * 1.8);
    const ySquash = y < -0.15 ? 0.58 : facet;
    pos.setXYZ(i, x * facet * strata, y * ySquash, z * facet * strata);
  }
  g.computeVertexNormals();
  return g;
}

function createFoliageGeo(): THREE.BufferGeometry {
  const lobes: Array<{ x: number; y: number; z: number; s: number; tint: number }> = [
    { x: 0.0, y: 0.04, z: 0.0, s: 0.84, tint: 1.0 },
    { x: 0.42, y: -0.02, z: 0.1, s: 0.58, tint: 0.94 },
    { x: -0.4, y: 0.0, z: -0.08, s: 0.6, tint: 0.97 },
    { x: 0.16, y: -0.02, z: -0.38, s: 0.54, tint: 0.91 },
    { x: -0.18, y: 0.02, z: 0.36, s: 0.52, tint: 0.95 },
    { x: 0.02, y: 0.4, z: -0.04, s: 0.55, tint: 1.14 },
    { x: 0.24, y: 0.3, z: 0.2, s: 0.44, tint: 1.08 },
    { x: -0.24, y: 0.28, z: 0.18, s: 0.43, tint: 1.05 },
    { x: -0.02, y: 0.26, z: -0.28, s: 0.42, tint: 1.02 },
    { x: 0.0, y: -0.22, z: 0.0, s: 0.62, tint: 0.89 },
  ];
  const parts = lobes.map((lobe, k) => {
    const detail = k < 6 ? 1 : 0;
    const geo = new THREE.IcosahedronGeometry(1, detail);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const lump =
        0.118 * Math.sin(x * 6.1 + y * 4.7 + k * 1.7) +
        0.078 * Math.cos(z * 7.9 - y * 5.3 + k * 2.3) +
        0.048 * Math.sin((x + z) * 13.5 + k) +
        0.03 * Math.sin(x * 23.0 - z * 19.0 + y * 11.0 + k);
      const n = 1 + lump;
      pos.setXYZ(i, x * n, y * n * 0.94, z * n);

      const crown = Math.max(0, y);
      const crevice = 0.8 + 0.2 * smoothstep(-0.55, 0.55, y);
      const fleck =
        0.15 * Math.sin(x * 31.0 + z * 27.0 + y * 19.0) * Math.sin(z * 23.0 - x * 17.0 + k * 3.1);
      const shade = lobe.tint * (0.76 + 0.25 * crown + 0.12 * fleck) * crevice;
      colors[i * 3] = shade * (0.97 + crown * 0.1);
      colors[i * 3 + 1] = shade * (1.05 + crown * 0.03);
      colors[i * 3 + 2] = shade * (0.93 - (1 - crown) * 0.05);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.translate(lobe.x, lobe.y, lobe.z);
    geo.scale(lobe.s, lobe.s, lobe.s);
    return geo;
  });
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  const geo = merged ?? new THREE.IcosahedronGeometry(1, 2);
  if (!merged)
    geo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3)
    );
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createSliceVehicleGeos(): {
  vehBodyGeo: THREE.BufferGeometry;
  vehGlassGeo: THREE.BufferGeometry;
  vehTrimGeo: THREE.BufferGeometry;
  vehRimGeo: THREE.BufferGeometry;
  vehCanopyGeo: THREE.BufferGeometry;
  boatHullGeo: THREE.BufferGeometry;
} {
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.072, 0.015);
  bodyShape.lineTo(0.072, 0.015);
  bodyShape.lineTo(0.076, 0.035);
  bodyShape.lineTo(0.044, 0.045);
  bodyShape.lineTo(0.022, 0.072);
  bodyShape.lineTo(-0.058, 0.072);
  bodyShape.lineTo(-0.073, 0.042);
  bodyShape.closePath();

  const vehBodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.064,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.005,
    bevelThickness: 0.005,
    curveSegments: 2,
  });
  vehBodyGeo.translate(0, 0, -0.032);
  vehBodyGeo.rotateY(-Math.PI * 0.5);
  vehBodyGeo.computeVertexNormals();
  vehBodyGeo.computeBoundingSphere();

  const glassShape = new THREE.Shape();
  glassShape.moveTo(-0.056, 0.044);
  glassShape.lineTo(0.041, 0.044);
  glassShape.lineTo(0.02, 0.067);
  glassShape.lineTo(-0.052, 0.067);
  glassShape.closePath();

  const vehGlassGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: 0.067,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.003,
    bevelThickness: 0.003,
    curveSegments: 2,
  });
  vehGlassGeo.translate(0, 0, -0.0335);
  vehGlassGeo.rotateY(-Math.PI * 0.5);
  vehGlassGeo.computeVertexNormals();
  vehGlassGeo.computeBoundingSphere();

  const wheelPositions: Array<[number, number]> = [
    [-0.036, -0.044],
    [-0.036, 0.044],
    [0.036, -0.044],
    [0.036, 0.044],
  ];
  const trimParts = [
    new THREE.BoxGeometry(0.074, 0.011, 0.154).translate(0, 0.018, 0),
    new THREE.BoxGeometry(0.06, 0.01, 0.008).translate(0, 0.028, 0.077),
    new THREE.BoxGeometry(0.058, 0.01, 0.008).translate(0, 0.028, -0.077),
    new THREE.BoxGeometry(0.036, 0.007, 0.006).translate(0, 0.037, 0.077),
    new THREE.BoxGeometry(0.038, 0.006, 0.006).translate(0, 0.017, -0.08),
    new THREE.BoxGeometry(0.076, 0.014, 0.034).translate(0, 0.023, 0.044),
    new THREE.BoxGeometry(0.076, 0.014, 0.034).translate(0, 0.023, -0.044),
    new THREE.BoxGeometry(0.01, 0.007, 0.011).translate(-0.042, 0.048, 0.026),
    new THREE.BoxGeometry(0.01, 0.007, 0.011).translate(0.042, 0.048, 0.026),
    new THREE.BoxGeometry(0.005, 0.004, 0.064).translate(-0.023, 0.079, -0.017),
    new THREE.BoxGeometry(0.005, 0.004, 0.064).translate(0.023, 0.079, -0.017),
    // Front bull bar + roof rack crossbars + rear spare tire + 4 road wheels (bottom flush at y=0)
    new THREE.BoxGeometry(0.046, 0.012, 0.005).translate(0, 0.034, 0.08),
    new THREE.BoxGeometry(0.052, 0.0035, 0.0045).translate(0, 0.08, -0.038),
    new THREE.BoxGeometry(0.052, 0.0035, 0.0045).translate(0, 0.08, -0.017),
    new THREE.BoxGeometry(0.052, 0.0035, 0.0045).translate(0, 0.08, 0.004),
    new THREE.CylinderGeometry(0.016, 0.016, 0.011, 10)
      .rotateX(Math.PI * 0.5)
      .translate(0, 0.042, -0.078),
    ...wheelPositions.map(([wx, wz]) =>
      new THREE.CylinderGeometry(0.017, 0.017, 0.013, 10)
        .rotateZ(Math.PI * 0.5)
        .translate(wx, 0.017, wz)
    ),
  ];
  const vehTrimGeo = mergeGeometries(trimParts, false) ?? new THREE.BoxGeometry(0.07, 0.01, 0.14);
  trimParts.forEach((p) => p.dispose());
  vehTrimGeo.computeBoundingSphere();

  const vehRimGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.0145, 10);
  vehRimGeo.computeBoundingSphere();

  const canopyParts = [
    new THREE.BoxGeometry(0.056, 0.008, 0.072).translate(0, 0.073, -0.017),
    new THREE.CylinderGeometry(0.007, 0.007, 0.012, 8)
      .rotateX(Math.PI * 0.5)
      .translate(0, 0.042, -0.078),
    ...wheelPositions.map(([wx, wz]) =>
      new THREE.CylinderGeometry(0.01, 0.01, 0.0145, 10)
        .rotateZ(Math.PI * 0.5)
        .translate(wx, 0.017, wz)
    ),
  ];
  const vehCanopyGeo =
    mergeGeometries(canopyParts, false) ?? new THREE.BoxGeometry(0.056, 0.008, 0.072);
  canopyParts.forEach((p) => p.dispose());
  vehCanopyGeo.computeBoundingSphere();

  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.28, -0.49);
  hullShape.lineTo(0.28, -0.49);
  hullShape.lineTo(0.39, -0.26);
  hullShape.lineTo(0.43, 0.0);
  hullShape.lineTo(0.35, 0.27);
  hullShape.lineTo(0.18, 0.44);
  hullShape.lineTo(0.0, 0.56);
  hullShape.lineTo(-0.18, 0.44);
  hullShape.lineTo(-0.35, 0.27);
  hullShape.lineTo(-0.43, 0.0);
  hullShape.lineTo(-0.39, -0.26);
  hullShape.closePath();
  const boatHullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.042,
    bevelThickness: 0.042,
  });
  boatHullGeo.center();
  boatHullGeo.rotateX(Math.PI * 0.5);
  boatHullGeo.computeVertexNormals();
  boatHullGeo.computeBoundingSphere();

  return { vehBodyGeo, vehGlassGeo, vehTrimGeo, vehRimGeo, vehCanopyGeo, boatHullGeo };
}

export function createSliceSharedAssets(
  env: PlacesShaderEnvironment,
  terrainMat: THREE.MeshStandardMaterial,
  cloudMat: THREE.ShaderMaterial
): SliceSharedAssets {
  const waterTopMats = new Map<string, THREE.ShaderMaterial>();
  const waterWallMatMap = new Map<string, THREE.ShaderMaterial>();
  const waterWallMats: THREE.ShaderMaterial[] = [];

  const foliageGeo = createFoliageGeo();
  const trunkGeo = (() => {
    const g = new THREE.CylinderGeometry(0.11, 0.29, 1, 8, 4);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const rootFlare = y < -0.25 ? 1 + 0.22 * Math.cos(ang * 4) * ((-0.25 - y) / 0.25) : 1;
      const taperWaist = 1 - 0.1 * Math.sin((y + 0.5) * Math.PI);
      pos.setXYZ(i, x * rootFlare * taperWaist, y, z * rootFlare * taperWaist);
    }
    g.computeVertexNormals();
    return g;
  })();
  const rockGeo = createSculptedRockGeo();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const coneGeo = new THREE.ConeGeometry(1, 1, 8);
  const sphereGeo = new THREE.SphereGeometry(1, 12, 10);
  const cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 14);
  const gableRoofGeo = createGableRoofGeo();
  const flowerGeo = new THREE.DodecahedronGeometry(1, 0);
  const mistPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const { vehBodyGeo, vehGlassGeo, vehTrimGeo, vehRimGeo, vehCanopyGeo, boatHullGeo } =
    createSliceVehicleGeos();
  const vehGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#152230',
    roughness: 0.05,
    metalness: 0.2,
    ior: 1.52,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.9,
  });
  vehGlassMat.userData.noMicroDetail = true;
  patchPlacesVolumetricFog(vehGlassMat, env);

  return {
    env,
    terrainMat,
    cloudMat,
    foliageGeo,
    trunkGeo,
    rockGeo,
    boxGeo,
    coneGeo,
    sphereGeo,
    cylinderGeo,
    gableRoofGeo,
    flowerGeo,
    mistPlaneGeo,
    vehBodyGeo,
    vehGlassGeo,
    vehTrimGeo,
    vehRimGeo,
    vehCanopyGeo,
    boatHullGeo,
    vehGlassMat,
    waterTopMats,
    waterWallMats,
    waterWallMatMap,
    dispose: () => {
      waterTopMats.forEach((m) => m.dispose());
      waterWallMatMap.forEach((m) => m.dispose());
      foliageGeo.dispose();
      trunkGeo.dispose();
      rockGeo.dispose();
      boxGeo.dispose();
      coneGeo.dispose();
      sphereGeo.dispose();
      cylinderGeo.dispose();
      gableRoofGeo.dispose();
      flowerGeo.dispose();
      mistPlaneGeo.dispose();
      vehBodyGeo.dispose();
      vehGlassGeo.dispose();
      vehTrimGeo.dispose();
      vehRimGeo.dispose();
      vehCanopyGeo.dispose();
      boatHullGeo.dispose();
      vehGlassMat.dispose();
    },
  };
}
