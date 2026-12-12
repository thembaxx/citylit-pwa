import * as THREE from 'three';
import { LANDMARKS } from '../data/landmarks';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getSeasonMonth, isSpeciesBlooming, PLANT_SPECIES, type PlantSpecies } from '../lib/season';
import {
  computeTerrainContactLift,
  createTerrainHeightSampler,
  createTriangulatedTerrainSampler,
  type TriangulatedTerrainSampler,
} from '../lib/terrainHeight';
import { sampleRoadRibbon } from '../lib/roadRibbon';
import { addStreetLampSet, type StreetLampSpec } from './builders/dioramaKit';
import {
  buildHeroElephant,
  buildHeroHippo,
  buildHeroPenguin,
  buildHeroWhale,
} from './builders/heroAnimals';
import { BESPOKE_INTERIORS, type BespokeInteriorKind } from './placesInteriors';
import { createCloudPuffMesh, createSliceCloudLayer } from './placesClouds';
import { grassWindy, windy, WU } from './shaders';
import {
  createCutawayWaterTopMaterial,
  createCutawayWaterWallMaterial,
  createSliceMistMaterial,
  getOrlandoMuralTexture,
  patchPlacesVolumetricFog,
  type CutawayWaterOptions,
  type PlacesShaderEnvironment,
} from './placesShaders';

export const SLICE_HALF = 1.5;
const UP_VECTOR = new THREE.Vector3(0, 1, 0);
const ROCK_NORMAL = new THREE.Vector3();

export interface PlaceSliceSpec {
  landmarkName: string;
  landmarkIndex: number;
  province: string;
  /** Constellation coordinate in the Places archipelago (X, Z). */
  gridPos: readonly [number, number];
  subtitle: string;
  /** Modelled open-front interior for sites the generic strata cut can't carry. */
  bespokeInterior?: BespokeInteriorKind;
}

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
  boatHullGeo: THREE.BufferGeometry;
  vehGlassMat: THREE.MeshStandardMaterial;
  waterTopMats: Map<string, THREE.ShaderMaterial>;
  waterWallMats: THREE.ShaderMaterial[];
  waterWallMatMap: Map<string, THREE.ShaderMaterial>;
  dispose: () => void;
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
  const g = new THREE.DodecahedronGeometry(1, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.84 + 0.26 * Math.sin(x * 3.7 + y * 4.3 + z * 2.9);
    pos.setXYZ(i, x * n, y * (y < 0 ? 0.72 : n), z * n);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * One foliage "bush" built from many overlapping leaf-clump lobes with baked
 * per-vertex colour. Reference dioramas show dense cauliflower canopies made of
 * individually readable leaf tufts, sun-warmed on top and deep green beneath,
 * so each lobe is a high-detail displaced icosahedron with cavity shade and a
 * fine leaf fleck baked into the vertex colours. Still one instanced draw call.
 */
function createFoliageGeo(): THREE.BufferGeometry {
  const lobes: Array<{ x: number; y: number; z: number; s: number; tint: number }> = [
    // broad dome core + asymmetric side clumps
    { x: 0.0, y: 0.04, z: 0.0, s: 0.84, tint: 1.0 },
    { x: 0.42, y: -0.02, z: 0.1, s: 0.58, tint: 0.94 },
    { x: -0.4, y: 0.0, z: -0.08, s: 0.6, tint: 0.97 },
    { x: 0.16, y: -0.02, z: -0.38, s: 0.54, tint: 0.91 },
    { x: -0.18, y: 0.02, z: 0.36, s: 0.52, tint: 0.95 },
    // crown clumps catching the light
    { x: 0.02, y: 0.4, z: -0.04, s: 0.55, tint: 1.14 },
    { x: 0.24, y: 0.3, z: 0.2, s: 0.44, tint: 1.08 },
    { x: -0.24, y: 0.28, z: 0.18, s: 0.43, tint: 1.05 },
    { x: -0.02, y: 0.26, z: -0.28, s: 0.42, tint: 1.02 },
    // tucked-under shadow clump so canopies never read as a floating ball
    { x: 0.0, y: -0.22, z: 0.0, s: 0.62, tint: 0.8 },
  ];
  const parts = lobes.map((lobe, k) => {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // Multi-octave lumpy displacement reads as clustered leaves at diorama scale.
      const lump =
        0.115 * Math.sin(x * 6.1 + y * 4.7 + k * 1.7) +
        0.075 * Math.cos(z * 7.9 - y * 5.3 + k * 2.3) +
        0.045 * Math.sin((x + z) * 13.5 + k) +
        0.028 * Math.sin(x * 23.0 - z * 19.0 + y * 11.0 + k);
      const n = 1 + lump;
      pos.setXYZ(i, x * n, y * n * 0.94, z * n);

      // Bake crown light, crevice occlusion and a fine leaf fleck.
      const crown = Math.max(0, y);
      const crevice = 0.74 + 0.24 * smoothstep(-0.55, 0.55, y);
      const fleck =
        0.14 * Math.sin(x * 31.0 + z * 27.0 + y * 19.0) * Math.sin(z * 23.0 - x * 17.0 + k * 3.1);
      // Tuned against true 13:00 key light (not the brighter night exposure):
      // canopy highlights stay olive rather than neon.
      const shade = lobe.tint * (0.72 + 0.24 * crown + 0.12 * fleck) * crevice;
      // Greens stay saturated in the shade; highlights lean warm yellow-green.
      colors[i * 3] = shade * (0.96 + crown * 0.09);
      colors[i * 3 + 1] = shade * 1.04;
      colors[i * 3 + 2] = shade * (0.92 - (1 - crown) * 0.06);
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
  boatHullGeo: THREE.BufferGeometry;
} {
  // Side profile in (z_forward -> +x, y -> +y), extruded along width and rotated so +Z is forward.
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

  // Combined rocker sills, front/rear bumpers, fender arch flares & side wing mirrors
  const trimParts = [
    new THREE.BoxGeometry(0.074, 0.011, 0.154).translate(0, 0.018, 0),
    new THREE.BoxGeometry(0.06, 0.01, 0.008).translate(0, 0.028, 0.077),
    new THREE.BoxGeometry(0.058, 0.01, 0.008).translate(0, 0.028, -0.077),
    new THREE.BoxGeometry(0.076, 0.014, 0.034).translate(0, 0.023, 0.044),
    new THREE.BoxGeometry(0.076, 0.014, 0.034).translate(0, 0.023, -0.044),
    new THREE.BoxGeometry(0.01, 0.007, 0.011).translate(-0.042, 0.048, 0.026),
    new THREE.BoxGeometry(0.01, 0.007, 0.011).translate(0.042, 0.048, 0.026),
  ];
  const vehTrimGeo = mergeGeometries(trimParts, false) ?? new THREE.BoxGeometry(0.07, 0.01, 0.14);
  trimParts.forEach((p) => p.dispose());
  vehTrimGeo.computeBoundingSphere();

  const vehRimGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.0145, 10);
  vehRimGeo.computeBoundingSphere();

  // Sculpted watertight boat hull with pointed bow aligned along +Z (normalized ~1x1x1 bounds)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.32, -0.48);
  hullShape.lineTo(0.32, -0.48);
  hullShape.lineTo(0.42, -0.05);
  hullShape.lineTo(0.32, 0.25);
  hullShape.lineTo(0.0, 0.54);
  hullShape.lineTo(-0.32, 0.25);
  hullShape.lineTo(-0.42, -0.05);
  hullShape.closePath();
  const boatHullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.04,
    bevelThickness: 0.04,
  });
  boatHullGeo.center();
  boatHullGeo.rotateX(Math.PI * 0.5);
  boatHullGeo.computeVertexNormals();
  boatHullGeo.computeBoundingSphere();

  return { vehBodyGeo, vehGlassGeo, vehTrimGeo, vehRimGeo, boatHullGeo };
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
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.28, 1, 6);
  const rockGeo = createSculptedRockGeo();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const coneGeo = new THREE.ConeGeometry(1, 1, 8);
  const sphereGeo = new THREE.SphereGeometry(1, 18, 14);
  const cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 14);
  const gableRoofGeo = createGableRoofGeo();
  const flowerGeo = new THREE.DodecahedronGeometry(1, 0);
  const mistPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const { vehBodyGeo, vehGlassGeo, vehTrimGeo, vehRimGeo, boatHullGeo } = createSliceVehicleGeos();
  const vehGlassMat = new THREE.MeshStandardMaterial({
    color: '#172330',
    roughness: 0.12,
    metalness: 0.45,
  });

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
      boatHullGeo.dispose();
      vehGlassMat.dispose();
    },
  };
}

function hashSeed(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function noise2(x: number, y: number): number {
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

function fbm2(x: number, y: number): number {
  return (
    noise2(x, y) * 0.55 +
    noise2(x * 2.1 + 7.3, y * 2.1 + 3.7) * 0.3 +
    noise2(x * 4.3 + 19.1, y * 4.3 + 11.9) * 0.15
  );
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

interface TerrainSliceConfig {
  segments?: number;
  baseY?: number;
  strataTopColor: string;
  strataBottomColor: string;
  heightAt: (x: number, z: number) => number;
  topColorAt: (x: number, z: number, h: number, slope: number, target: THREE.Color) => void;
  waterLevel?: number;
  waterMask?: (x: number, z: number, h: number) => boolean;
  waterPalette?: CutawayWaterOptions;
  /** Optional pale sand colour painted in a thin band around the waterline. */
  shoreSand?: string;
  cavernCutout?: (x: number, z: number) => boolean;
}

interface TerrainMeshResult {
  terrainMesh: THREE.Mesh;
  waterTopMesh?: THREE.Mesh;
  waterWallMesh?: THREE.Mesh;
  waterMats: THREE.ShaderMaterial[];
  localGeometries: THREE.BufferGeometry[];
}

function getCachedWaterMats(
  shared: SliceSharedAssets,
  key: string,
  opts: CutawayWaterOptions
): { top: THREE.ShaderMaterial; wall: THREE.ShaderMaterial } {
  let top = shared.waterTopMats.get(key);
  let wall = shared.waterWallMatMap.get(key);
  if (!top) {
    top = createCutawayWaterTopMaterial(shared.env, opts);
    shared.waterTopMats.set(key, top);
  }
  if (!wall) {
    wall = createCutawayWaterWallMaterial(shared.env, opts);
    shared.waterWallMatMap.set(key, wall);
    shared.waterWallMats.push(wall);
  }
  return { top, wall };
}

function buildTerrainAndWaterMeshes(
  shared: SliceSharedAssets,
  paletteKey: string,
  cfg: TerrainSliceConfig
): TerrainMeshResult {
  const N = cfg.segments ?? 44;
  const half = SLICE_HALF;
  const step = (half * 2) / N;
  const baseY = cfg.baseY ?? 0;

  const heights = new Float32Array((N + 1) * (N + 1));
  const xs = new Float32Array(N + 1);
  const zs = new Float32Array(N + 1);

  for (let i = 0; i <= N; i++) {
    const coord = -half + i * step;
    xs[i] = coord;
    zs[i] = coord;
  }

  const terrainHeightAt = createTerrainHeightSampler(cfg.heightAt, baseY);
  for (let iz = 0; iz <= N; iz++) {
    for (let ix = 0; ix <= N; ix++) {
      heights[iz * (N + 1) + ix] = terrainHeightAt(xs[ix], zs[iz]);
    }
  }

  const hAt = (ix: number, iz: number) => heights[iz * (N + 1) + ix];

  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const topYAttr: number[] = [];
  const idx: number[] = [];

  const cTop = new THREE.Color();
  const cStrataTop = new THREE.Color(cfg.strataTopColor);
  const cStrataBot = new THREE.Color(cfg.strataBottomColor);
  const cStrataMix = new THREE.Color();
  const cShoreSand = new THREE.Color(cfg.shoreSand ?? '#e6d2a8');

  // Top terrain vertices
  for (let iz = 0; iz <= N; iz++) {
    for (let ix = 0; ix <= N; ix++) {
      const x = xs[ix];
      const z = zs[iz];
      const y = hAt(ix, iz);

      const hx0 = hAt(Math.max(0, ix - 1), iz);
      const hx1 = hAt(Math.min(N, ix + 1), iz);
      const hz0 = hAt(ix, Math.max(0, iz - 1));
      const hz1 = hAt(ix, Math.min(N, iz + 1));
      const dx = (hx1 - hx0) / (step * (ix === 0 || ix === N ? 1 : 2));
      const dz = (hz1 - hz0) / (step * (iz === 0 || iz === N ? 1 : 2));
      const len = Math.hypot(dx, 1, dz) || 1;
      const nx = -dx / len;
      const ny = 1 / len;
      const nz = -dz / len;
      const slope = 1 - ny;

      cfg.topColorAt(x, z, y, slope, cTop);
      if (cfg.shoreSand && cfg.waterLevel !== undefined) {
        // Pale wet-sand band hugging the waterline, with a subtle damp edge.
        const band = 1 - clamp01(Math.abs(y - cfg.waterLevel) / 0.16);
        const wet = 1 - clamp01(Math.abs(y - cfg.waterLevel) / 0.05);
        cTop.lerp(cShoreSand, band * 0.55).multiplyScalar(1 - wet * 0.14);
      }
      pos.push(x, y, z);
      norm.push(nx, ny, nz);
      col.push(cTop.r, cTop.g, cTop.b);
      topYAttr.push(y);
    }
  }

  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const a = iz * (N + 1) + ix;
      const b = a + 1;
      const c = a + N + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  // Helper to emit vertical cutaway strata side walls with exact aTopY for humus rim shading
  const emitSideWall = (
    samples: Array<{ x: number; z: number; topY: number; botY: number }>,
    nx: number,
    nz: number,
    flipWinding: boolean
  ) => {
    const startVert = pos.length / 3;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      // Bottom vertex
      pos.push(s.x, s.botY, s.z);
      norm.push(nx, 0, nz);
      col.push(cStrataBot.r, cStrataBot.g, cStrataBot.b);
      topYAttr.push(s.topY);
      // Top vertex
      pos.push(s.x, s.topY, s.z);
      norm.push(nx, 0, nz);
      cStrataMix.copy(cStrataBot).lerp(cStrataTop, clamp01((s.topY - baseY) / 1.4));
      col.push(cStrataMix.r, cStrataMix.g, cStrataMix.b);
      topYAttr.push(s.topY);
    }
    for (let i = 0; i < samples.length - 1; i++) {
      const b0 = startVert + i * 2;
      const t0 = b0 + 1;
      const b1 = b0 + 2;
      const t1 = b0 + 3;
      if (flipWinding) {
        idx.push(b0, b1, t0, t0, b1, t1);
      } else {
        idx.push(b0, t0, b1, t0, t1, b1);
      }
    }
  };

  const frontSamples: Array<{ x: number; z: number; topY: number; botY: number }> = [];
  const backSamples: Array<{ x: number; z: number; topY: number; botY: number }> = [];
  const rightSamples: Array<{ x: number; z: number; topY: number; botY: number }> = [];
  const leftSamples: Array<{ x: number; z: number; topY: number; botY: number }> = [];

  for (let i = 0; i <= N; i++) {
    const fCut = cfg.cavernCutout?.(xs[i], half);
    frontSamples.push({
      x: xs[i],
      z: half,
      topY: hAt(i, N),
      botY: fCut ? baseY + 0.9 : baseY,
    });
    backSamples.push({ x: xs[i], z: -half, topY: hAt(i, 0), botY: baseY });

    const rCut = cfg.cavernCutout?.(half, zs[i]);
    rightSamples.push({
      x: half,
      z: zs[i],
      topY: hAt(N, i),
      botY: rCut ? baseY + 0.9 : baseY,
    });
    leftSamples.push({ x: -half, z: zs[i], topY: hAt(0, i), botY: baseY });
  }

  emitSideWall(frontSamples, 0, 1, true);
  emitSideWall(backSamples, 0, -1, false);
  emitSideWall(rightSamples, 1, 0, false);
  emitSideWall(leftSamples, -1, 0, true);

  const botStart = pos.length / 3;
  pos.push(-half, baseY, -half, half, baseY, -half, half, baseY, half, -half, baseY, half);
  for (let i = 0; i < 4; i++) {
    norm.push(0, -1, 0);
    col.push(cStrataBot.r * 0.65, cStrataBot.g * 0.65, cStrataBot.b * 0.65);
    topYAttr.push(baseY + 1.0);
  }
  idx.push(botStart, botStart + 1, botStart + 2, botStart, botStart + 2, botStart + 3);

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  terrainGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  terrainGeo.setAttribute('aTopY', new THREE.Float32BufferAttribute(topYAttr, 1));
  terrainGeo.setIndex(idx);

  const terrainMesh = new THREE.Mesh(terrainGeo, shared.terrainMat);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;

  const localGeometries: THREE.BufferGeometry[] = [terrainGeo];
  const waterMats: THREE.ShaderMaterial[] = [];
  let waterTopMesh: THREE.Mesh | undefined;
  let waterWallMesh: THREE.Mesh | undefined;

  if (cfg.waterLevel !== undefined && cfg.waterPalette) {
    const wl = cfg.waterLevel;
    const wMask = cfg.waterMask ?? ((_x: number, _z: number, h: number) => h < wl - 0.01);
    const { top: wTopMat, wall: wWallMat } = getCachedWaterMats(
      shared,
      paletteKey,
      cfg.waterPalette
    );
    waterMats.push(wTopMat, wWallMat);

    // Cheap two-pass chamfer distance to the nearest dry grid cell. Feeds the
    // shader a shore-distance so breakers run parallel to beaches and shallow
    // water stays turquoise even where the basin is deep.
    const INF = 1e6;
    const shoreDist = new Float32Array((N + 1) * (N + 1)).fill(INF);
    for (let iz = 0; iz <= N; iz++) {
      for (let ix = 0; ix <= N; ix++) {
        if (!wMask(xs[ix], zs[iz], hAt(ix, iz))) shoreDist[iz * (N + 1) + ix] = 0;
      }
    }
    for (let iz = 0; iz <= N; iz++) {
      for (let ix = 0; ix <= N; ix++) {
        const k = iz * (N + 1) + ix;
        let d = shoreDist[k];
        if (ix > 0) d = Math.min(d, shoreDist[k - 1] + 1);
        if (iz > 0) d = Math.min(d, shoreDist[k - (N + 1)] + 1);
        if (ix > 0 && iz > 0) d = Math.min(d, shoreDist[k - N - 2] + 1.414);
        shoreDist[k] = d;
      }
    }
    for (let iz = N; iz >= 0; iz--) {
      for (let ix = N; ix >= 0; ix--) {
        const k = iz * (N + 1) + ix;
        let d = shoreDist[k];
        if (ix < N) d = Math.min(d, shoreDist[k + 1] + 1);
        if (iz < N) d = Math.min(d, shoreDist[k + (N + 1)] + 1);
        if (ix < N && iz < N) d = Math.min(d, shoreDist[k + N + 2] + 1.414);
        shoreDist[k] = d;
      }
    }

    const wPos: number[] = [];
    const wDepth: number[] = [];
    const wShore: number[] = [];
    const wIdx: number[] = [];
    const vertMap = new Int32Array((N + 1) * (N + 1)).fill(-1);

    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const corners: Array<[number, number]> = [
          [ix, iz],
          [ix + 1, iz],
          [ix, iz + 1],
          [ix + 1, iz + 1],
        ];
        let hasWater = false;
        for (const [cx, cz] of corners) {
          if (wMask(xs[cx], zs[cz], hAt(cx, cz))) {
            hasWater = true;
            break;
          }
        }
        if (!hasWater) continue;

        const cornerIds: number[] = [];
        for (const [cx, cz] of corners) {
          const k = cz * (N + 1) + cx;
          if (vertMap[k] === -1) {
            vertMap[k] = wPos.length / 3;
            wPos.push(xs[cx], wl, zs[cz]);
            wDepth.push(wl - hAt(cx, cz));
            wShore.push(Math.min(1, (shoreDist[k] * step) / 0.4));
          }
          cornerIds.push(vertMap[k]);
        }
        wIdx.push(
          cornerIds[0],
          cornerIds[2],
          cornerIds[1],
          cornerIds[1],
          cornerIds[2],
          cornerIds[3]
        );
      }
    }

    if (wIdx.length > 0) {
      const wTopGeo = new THREE.BufferGeometry();
      wTopGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      wTopGeo.setAttribute('aDepth', new THREE.Float32BufferAttribute(wDepth, 1));
      wTopGeo.setAttribute('aShore', new THREE.Float32BufferAttribute(wShore, 1));
      wTopGeo.setIndex(wIdx);
      wTopGeo.computeVertexNormals();
      localGeometries.push(wTopGeo);

      waterTopMesh = new THREE.Mesh(wTopGeo, wTopMat);
      waterTopMesh.renderOrder = 2;
    }

    const wwPos: number[] = [];
    const wwUv: number[] = [];
    const wwIdx: number[] = [];

    const emitWaterWall = (
      sampleFn: (i: number) => { x: number; z: number; h: number },
      flip: boolean
    ) => {
      for (let i = 0; i < N; i++) {
        const s0 = sampleFn(i);
        const s1 = sampleFn(i + 1);
        const d0 = wl - s0.h;
        const d1 = wl - s1.h;
        if (d0 <= 0.015 && d1 <= 0.015) continue;
        if (!wMask(s0.x, s0.z, s0.h) && !wMask(s1.x, s1.z, s1.h)) continue;

        const base = wwPos.length / 3;
        const b0 = Math.min(wl, s0.h);
        const b1 = Math.min(wl, s1.h);
        wwPos.push(s0.x, b0, s0.z, s0.x, wl, s0.z, s1.x, b1, s1.z, s1.x, wl, s1.z);
        wwUv.push(i / N, 0, i / N, 1, (i + 1) / N, 0, (i + 1) / N, 1);
        if (flip) {
          wwIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        } else {
          wwIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }
    };

    emitWaterWall((i) => ({ x: xs[i], z: half, h: hAt(i, N) }), true);
    emitWaterWall((i) => ({ x: xs[i], z: -half, h: hAt(i, 0) }), false);
    emitWaterWall((i) => ({ x: half, z: zs[i], h: hAt(N, i) }), false);
    emitWaterWall((i) => ({ x: -half, z: zs[i], h: hAt(0, i) }), true);

    if (wwIdx.length > 0) {
      const wWallGeo = new THREE.BufferGeometry();
      wWallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wwPos, 3));
      wWallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wwUv, 2));
      wWallGeo.setIndex(wwIdx);
      wWallGeo.computeVertexNormals();
      localGeometries.push(wWallGeo);

      waterWallMesh = new THREE.Mesh(wWallGeo, wWallMat);
      waterWallMesh.renderOrder = 3;
    }
  }

  return { terrainMesh, waterTopMesh, waterWallMesh, waterMats, localGeometries };
}

/** Local alias so the existing 20+ placement sites keep their concise name. */
type TreeStyle = PlantSpecies;

interface TreePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  color: string;
  style?: TreeStyle;
}

interface TreePuff {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx: number;
  ry: number;
  color: string;
}

/**
 * Multi-part sculpted trees & fynbos shrubs: tapered bark trunks + overlapping
 * multi-lobed InstancedMesh canopy tufts so foliage reads organically rather than single spheres.
 *
 * Returns a separate blossom shell for season-gated species (currently the
 * jacaranda). The caller owns its `visible` flag; the returned mesh is `null`
 * when the placement set has no seasonal blossoms.
 */
function addInstancedTrees(
  parent: THREE.Group,
  shared: SliceSharedAssets,
  trees: TreePlacement[],
  matsToDispose: THREE.Material[]
): THREE.InstancedMesh | null {
  if (trees.length === 0) return null;
  const barkMat = new THREE.MeshStandardMaterial({ color: '#6b533e', roughness: 0.92 });
  const leafMat = windy(
    new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.0, vertexColors: true }),
    'places_foliage',
    { heightScale: 0.38, swayScale: 0.55, flutterScale: 0.85, foliageSss: true }
  );
  matsToDispose.push(barkMat, leafMat);

  const trunkItems: Array<{ x: number; y: number; z: number; sx: number; sy: number; r: number }> =
    [];
  const puffItems: TreePuff[] = [];
  const blossomItems: TreePuff[] = [];
  // A limb is just a trunk tapered to its child radius and tilted toward the
  // crown; the instanced trunk mesh can only scale, so the tilt is baked into
  // the rotation while the length absorbs the slope.
  const addLimb = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    radius: number
  ): { x: number; y: number; z: number; sx: number; sy: number; r: number } => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    return {
      x: (x0 + x1) / 2,
      y: (y0 + y1) / 2,
      z: (z0 + z1) / 2,
      sx: radius,
      sy: Math.hypot(dx, dy, dz),
      r: Math.atan2(dz, dx) / 6.28,
    };
  };
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    const st = t.style ?? 'bush';
    const seedA = hashSeed(t.x * 13.7, t.z * 9.3);
    const seedB = hashSeed(t.z * 7.1, t.x * 15.9);

    if (st === 'bush') {
      // Dense rounded fynbos clump: a low shadow mass, a broad main dome and a
      // small crown tuft, matching the lush clustered canopies in the reference.
      puffItems.push({
        x: t.x + (seedA - 0.5) * t.scale * 0.3,
        y: t.y + t.scale * 0.22,
        z: t.z + (seedB - 0.5) * t.scale * 0.3,
        sx: t.scale * (1.05 + seedA * 0.2),
        sy: t.scale * (0.62 + seedB * 0.16),
        sz: t.scale * (1.0 + seedB * 0.2),
        rx: seedA * 0.25,
        ry: seedB * Math.PI * 2,
        color: t.color,
      });
      puffItems.push({
        x: t.x + (seedA - 0.5) * t.scale * 0.8,
        y: t.y + t.scale * 0.28,
        z: t.z + (seedB - 0.5) * t.scale * 0.8,
        sx: t.scale * 0.74,
        sy: t.scale * 0.62,
        sz: t.scale * 0.74,
        rx: seedB * 0.4,
        ry: seedA * Math.PI * 2,
        color: t.color,
      });
      puffItems.push({
        x: t.x + (seedB - 0.5) * t.scale * 0.45,
        y: t.y + t.scale * 0.78,
        z: t.z + (seedA - 0.5) * t.scale * 0.45,
        sx: t.scale * 0.54,
        sy: t.scale * 0.44,
        sz: t.scale * 0.54,
        rx: seedA * 0.5,
        ry: seedB * Math.PI * 2,
        color: t.color,
      });
    } else if (st === 'oak' || st === 'jacaranda') {
      // Parkland hardwood: a clear trunk, two limbs reaching into the crown,
      // then the crown as a skewed tetrahedral mass with a lumpy dome top.
      // The irregular outline is the whole trick -- a symmetric dome of puffs
      // reads as a cotton ball, and a cotton ball reads as a toy.
      const isJacaranda = st === 'jacaranda';
      const th = t.scale * (isJacaranda ? 1.35 : 1.55);
      trunkItems.push({ x: t.x, y: t.y + th * 0.48, z: t.z, sx: t.scale * 0.4, sy: th, r: seedA });
      const crown = t.y + th + t.scale * 0.62;
      for (let k = 0; k < 2; k++) {
        const ang = seedB * 6.28 + k * Math.PI;
        const limb = addLimb(
          t.x,
          t.y + th * 0.86,
          t.z,
          t.x + Math.cos(ang) * t.scale * 0.4,
          crown - t.scale * 0.14,
          t.z + Math.sin(ang) * t.scale * 0.4,
          t.scale * 0.15
        );
        trunkItems.push(limb);
      }
      const lobes: Array<[number, number, number, number]> = [
        // offset x, offset z, radius, lift
        [0, 0, 0.7, 0.06],
        [0.52, 0.16, 0.52, -0.08],
        [-0.46, 0.3, 0.5, -0.1],
        [0.08, -0.55, 0.5, -0.05],
        [-0.2, -0.1, 0.56, 0.34],
        [0.26, 0.28, 0.4, 0.42],
      ];
      for (let k = 0; k < lobes.length; k++) {
        const [ox, oz, rad, lift] = lobes[k];
        const puff: TreePuff = {
          x: t.x + ox * t.scale,
          y: crown + lift * t.scale,
          z: t.z + oz * t.scale,
          sx: t.scale * rad,
          sy: t.scale * rad * 0.74,
          sz: t.scale * rad,
          rx: (hashSeed(t.z, k) - 0.5) * 0.5,
          ry: seedB * Math.PI * 2 + k,
          color: isJacaranda ? PLANT_SPECIES.jacaranda.foliageColor : t.color,
        };
        puffItems.push(puff);
        if (isJacaranda) {
          // A slightly larger shell wraps every lobe; it only becomes visible
          // inside the Oct/Nov flowering window, so the tree stays leafy the
          // rest of the year without a second build path.
          blossomItems.push({
            ...puff,
            sx: puff.sx * 1.07,
            sy: puff.sy * 1.07,
            sz: puff.sz * 1.07,
            color: t.color,
          });
        }
      }
    } else if (st === 'acacia') {
      const th = t.scale * 1.45;
      trunkItems.push({ x: t.x, y: t.y + th * 0.46, z: t.z, sx: t.scale * 0.38, sy: th, r: seedA });
      // Flat spreading umbrella canopy made of 3 overlapping flat domes
      for (let k = 0; k < 3; k++) {
        const ang = seedB * 6.28 + k * 2.1;
        const off = k === 0 ? 0 : t.scale * 0.48;
        puffItems.push({
          x: t.x + Math.cos(ang) * off,
          y: t.y + th + (k === 0 ? 0.015 : 0),
          z: t.z + Math.sin(ang) * off,
          sx: t.scale * (k === 0 ? 1.75 : 1.15),
          sy: t.scale * 0.2,
          sz: t.scale * (k === 0 ? 1.65 : 1.1),
          rx: 0.08,
          ry: ang,
          color: t.color,
        });
      }
    } else if (st === 'quiver') {
      const th = t.scale * 2.2;
      trunkItems.push({ x: t.x, y: t.y + th * 0.48, z: t.z, sx: t.scale * 0.52, sy: th, r: seedA });
      for (let k = 0; k < 3; k++) {
        const ang = seedA * 6.28 + k * 2.09;
        const off = t.scale * 0.36;
        puffItems.push({
          x: t.x + Math.cos(ang) * off,
          y: t.y + th + t.scale * 0.14,
          z: t.z + Math.sin(ang) * off,
          sx: t.scale * 0.62,
          sy: t.scale * 0.52,
          sz: t.scale * 0.62,
          rx: 0.2,
          ry: ang,
          color: t.color,
        });
      }
    }
  }

  const dummy = new THREE.Object3D();
  const c = new THREE.Color();

  if (trunkItems.length > 0) {
    const trunkMesh = new THREE.InstancedMesh(shared.trunkGeo, barkMat, trunkItems.length);
    for (let i = 0; i < trunkItems.length; i++) {
      const tr = trunkItems[i];
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set((tr.r - 0.5) * 0.12, tr.r * 6.28, 0);
      dummy.scale.set(tr.sx, tr.sy, tr.sx);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.computeBoundingSphere();
    trunkMesh.castShadow = true;
    parent.add(trunkMesh);
  }

  const emitCanopyMesh = (items: TreePuff[], receiveShadow: boolean): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(shared.foliageGeo, leafMat, items.length);
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rx * 0.6);
      dummy.scale.set(p.sx * 1.1, p.sy * 1.1, p.sz * 1.1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      c.set(p.color);
      // Small per-lobe sun variation; no saturation lift, which turned canopies
      // fluorescent under real daylight.
      c.offsetHSL(
        (hashSeed(i, 11) - 0.5) * 0.025,
        -0.03 + (hashSeed(i, 13) - 0.5) * 0.06,
        (hashSeed(i, 7) - 0.5) * 0.1
      );
      mesh.setColorAt(i, c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    if (receiveShadow) mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  if (puffItems.length > 0) emitCanopyMesh(puffItems, true);
  if (blossomItems.length === 0) return null;
  return emitCanopyMesh(blossomItems, false);
}

function addInstancedRocks(
  parent: THREE.Group,
  shared: SliceSharedAssets,
  rocks: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
    color: string;
  }>,
  matsToDispose: THREE.Material[]
): void {
  if (rocks.length === 0) return;
  const normalAt = terrainNormalSink;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.04 });
  matsToDispose.push(mat);
  const mesh = new THREE.InstancedMesh(shared.rockGeo, mat, rocks.length);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  const positionAttribute = shared.rockGeo.attributes.position;
  rocks.forEach((r, i) => {
    dummy.position.set(r.x, r.y, r.z);
    if (normalAt) {
      const normal = normalAt(r.x, r.z);
      ROCK_NORMAL.set(normal.x, normal.y, normal.z);
      dummy.quaternion.setFromUnitVectors(UP_VECTOR, ROCK_NORMAL);
      dummy.rotateY(r.ry);
      dummy.rotateX(0.18 * (i % 3));
      dummy.rotateZ(0.12 * (i % 2));
    } else {
      dummy.rotation.set(0.18 * (i % 3), r.ry, 0.12 * (i % 2));
    }
    dummy.scale.set(r.sx, r.sy, r.sz);
    dummy.updateMatrix();
    if (normalAt && terrainHeightSink) {
      const lift = computeTerrainContactLift(
        positionAttribute.array,
        dummy.matrix.elements,
        terrainHeightSink
      );
      if (lift > 0) dummy.position.y += lift;
      dummy.updateMatrix();
    }
    mesh.setMatrixAt(i, dummy.matrix);
    c.set(r.color);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function addInstancedFlowers(
  parent: THREE.Group,
  shared: SliceSharedAssets,
  tufts: Array<{ x: number; y: number; z: number; scale: number; color: string }>,
  matsToDispose: THREE.Material[]
): void {
  if (tufts.length === 0) return;
  const mat = grassWindy(
    new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.0 }),
    'places_flowers'
  );
  matsToDispose.push(mat);
  const mesh = new THREE.InstancedMesh(shared.flowerGeo, mat, tufts.length);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  tufts.forEach((f, i) => {
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, hashSeed(f.x, f.z) * 6.28, 0);
    dummy.scale.set(f.scale, f.scale * 0.48, f.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.set(f.color);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
}

/**
 * Composite pitched-roof cottage with crisp gable prism, chimney, and warm evening window strip.
 */
function makeGabledHouse(
  shared: SliceSharedAssets,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
  winGlowMat: THREE.Material | null,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  chimney = false
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  const body = new THREE.Mesh(shared.boxGeo, wallMat);
  body.scale.set(w, h, d);
  body.position.y = h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(shared.gableRoofGeo, roofMat);
  roof.scale.set(d * 1.05, h * 0.72, w * 1.02);
  roof.rotation.y = Math.PI * 0.5;
  roof.position.y = h + h * 0.17;
  roof.castShadow = true;
  g.add(roof);

  if (winGlowMat) {
    const win = new THREE.Mesh(shared.boxGeo, winGlowMat);
    win.scale.set(w * 0.56, h * 0.28, d * 1.04);
    win.position.y = h * 0.52;
    g.add(win);
  }

  if (chimney) {
    const ch = new THREE.Mesh(shared.boxGeo, wallMat);
    ch.scale.set(w * 0.14, h * 0.75, w * 0.14);
    ch.position.set(w * 0.28, h + h * 0.34, 0);
    g.add(ch);
  }

  return g;
}

function makeRondavel(
  shared: SliceSharedAssets,
  wallMat: THREE.Material,
  thatchMat: THREE.Material,
  baseMat: THREE.Material,
  x: number,
  y: number,
  z: number,
  r = 0.08
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const plinth = new THREE.Mesh(shared.cylinderGeo, baseMat);
  plinth.scale.set(r * 1.08, r * 0.3, r * 1.08);
  plinth.position.y = r * 0.12;
  g.add(plinth);

  const wall = new THREE.Mesh(shared.cylinderGeo, wallMat);
  wall.scale.set(r, r * 0.9, r);
  wall.position.y = r * 0.55;
  wall.castShadow = true;
  g.add(wall);

  const roof = new THREE.Mesh(shared.coneGeo, thatchMat);
  roof.scale.set(r * 1.36, r * 1.06, r * 1.36);
  roof.position.y = r * 1.38;
  roof.castShadow = true;
  g.add(roof);
  return g;
}

function makeSafariVehicle(
  shared: SliceSharedAssets,
  bodyMat: THREE.Material,
  wheelMat: THREE.Material,
  canopyMat: THREE.Material,
  headlightMat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rotY: number,
  scale = 1,
  options?: {
    snapToRoad?: boolean;
    ribbonIndex?: number;
    ribbonT?: number;
    followTangent?: boolean;
  }
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'slice:vehicle';
  g.scale.setScalar(scale);

  const hull = new THREE.Mesh(shared.vehBodyGeo, bodyMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  const trim = new THREE.Mesh(shared.vehTrimGeo, wheelMat);
  trim.castShadow = true;
  g.add(trim);

  const greenhouse = new THREE.Mesh(shared.vehGlassGeo, shared.vehGlassMat);
  g.add(greenhouse);

  // Contrasting roof rack / painted roof cap + luggage rails
  const roof = new THREE.Mesh(shared.boxGeo, canopyMat);
  roof.scale.set(0.056, 0.008, 0.072);
  roof.position.set(0, 0.073, -0.017);
  roof.castShadow = true;
  g.add(roof);

  // Four wheels with bottom strictly at y = 0 (radius = 0.017, center y = 0.017)
  [-0.036, 0.036].forEach((wx) => {
    [-0.044, 0.044].forEach((wz) => {
      const wheel = new THREE.Mesh(shared.cylinderGeo, wheelMat);
      wheel.rotation.z = Math.PI * 0.5;
      wheel.scale.set(0.017, 0.013, 0.017);
      wheel.position.set(wx, 0.017, wz);
      g.add(wheel);

      const rim = new THREE.Mesh(shared.vehRimGeo, canopyMat);
      rim.rotation.z = Math.PI * 0.5;
      rim.position.set(wx, 0.017, wz);
      g.add(rim);
    });
  });

  // Twin front headlamps
  [-0.021, 0.021].forEach((lx) => {
    const lamp = new THREE.Mesh(shared.boxGeo, headlightMat);
    lamp.scale.set(0.012, 0.008, 0.006);
    lamp.position.set(lx, 0.03, 0.077);
    g.add(lamp);
  });

  poseSliceObjectOnSurface(g, x, y, z, rotY, options);
  return g;
}

/**
 * Road-ribbon builds happen inside a single synchronous `buildPlaceSlice`
 * call, so a module-local sink can collect lamp positions without threading a
 * new argument through all fourteen curated call sites. It is cleared as soon
 * as the slice's lamps are batched.
 */
interface SliceRoadRibbonRecord {
  samples: Array<{ x: number; y: number; z: number }>;
  width: number;
}
let roadLampSink: StreetLampSpec[] | null = null;
let roadMaterialSink: THREE.MeshPhysicalMaterial[] | null = null;
let roadHeightSink: ((x: number, z: number) => number) | null = null;
let terrainNormalSink: TriangulatedTerrainSampler['normalAt'] | null = null;
let terrainHeightSink: ((x: number, z: number) => number) | null = null;
let roadRibbonSink: SliceRoadRibbonRecord[] | null = null;

const POSE_NRM = new THREE.Vector3();
const POSE_FWD = new THREE.Vector3();
const POSE_RIGHT = new THREE.Vector3();
const POSE_UP = new THREE.Vector3(0, 1, 0);
const POSE_TAN = new THREE.Vector3();
const POSE_MAT = new THREE.Matrix4();

/**
 * Align a slice vehicle or ground prop to the underlying road ribbon (when on
 * or snapped to a road) or triangulated terrain surface so all four wheels sit
 * flush without hovering, sinking, or pitching against the slope.
 */
function poseSliceObjectOnSurface(
  obj: THREE.Object3D,
  x: number,
  fallbackY: number,
  z: number,
  yaw: number,
  options?: {
    snapToRoad?: boolean;
    ribbonIndex?: number;
    ribbonT?: number;
    followTangent?: boolean;
    yOffset?: number;
  }
): void {
  const yOffset = options?.yOffset ?? 0;
  let px = x;
  let py = fallbackY;
  let pz = z;
  let heading = yaw;
  let onRoad = false;

  if (roadRibbonSink && roadRibbonSink.length > 0) {
    if (
      options?.ribbonIndex !== undefined &&
      options.ribbonT !== undefined &&
      roadRibbonSink[options.ribbonIndex]
    ) {
      const { samples } = roadRibbonSink[options.ribbonIndex];
      const f = Math.min(1, Math.max(0, options.ribbonT)) * (samples.length - 1);
      const i0 = Math.min(samples.length - 2, Math.floor(f));
      const t = f - i0;
      const a = samples[i0];
      const b = samples[i0 + 1];
      px = a.x + (b.x - a.x) * t;
      py = a.y + (b.y - a.y) * t + 0.012;
      pz = a.z + (b.z - a.z) * t;
      POSE_TAN.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      if (options.followTangent) {
        heading = Math.atan2(POSE_TAN.x, POSE_TAN.z);
        if (options.ribbonT < 0) heading += Math.PI;
      }
      onRoad = true;
    } else {
      let bestDistSq = Infinity;
      let bestX = x;
      let bestY = fallbackY;
      let bestZ = z;
      let bestWidth = 0;
      let bestSegA: { x: number; y: number; z: number } | null = null;
      let bestSegB: { x: number; y: number; z: number } | null = null;

      for (const ribbon of roadRibbonSink) {
        const s = ribbon.samples;
        for (let i = 0; i < s.length - 1; i++) {
          const a = s[i];
          const b = s[i + 1];
          const abx = b.x - a.x;
          const abz = b.z - a.z;
          const lenSq = abx * abx + abz * abz;
          const t =
            lenSq > 1e-8
              ? Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq))
              : 0;
          const cx = a.x + abx * t;
          const cz = a.z + abz * t;
          const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestX = cx;
            bestY = a.y + (b.y - a.y) * t + 0.012;
            bestZ = cz;
            bestWidth = ribbon.width;
            bestSegA = a;
            bestSegB = b;
          }
        }
      }

      if (
        bestSegA &&
        bestSegB &&
        (options?.snapToRoad || bestDistSq <= Math.pow(bestWidth * 0.55, 2))
      ) {
        if (options?.snapToRoad) {
          px = bestX;
          pz = bestZ;
        }
        py = bestY;
        POSE_TAN.set(
          bestSegB.x - bestSegA.x,
          bestSegB.y - bestSegA.y,
          bestSegB.z - bestSegA.z
        ).normalize();
        if (options?.followTangent) {
          heading = Math.atan2(POSE_TAN.x, POSE_TAN.z);
        }
        onRoad = true;
      }
    }
  }

  if (onRoad) {
    // Road ribbons have level cross-section (`side.y === 0`), so normal is `side × tangent`.
    POSE_RIGHT.crossVectors(POSE_TAN, POSE_UP);
    if (POSE_RIGHT.lengthSq() < 1e-8) POSE_RIGHT.set(1, 0, 0);
    else POSE_RIGHT.normalize();
    POSE_NRM.crossVectors(POSE_RIGHT, POSE_TAN).normalize();
    if (POSE_NRM.y < 0) POSE_NRM.negate();
  } else {
    if (terrainHeightSink) {
      py = terrainHeightSink(px, pz);
    }
    if (terrainNormalSink) {
      const nrm = terrainNormalSink(px, pz);
      POSE_NRM.set(nrm.x, nrm.y, nrm.z).normalize();
    } else {
      POSE_NRM.set(0, 1, 0);
    }
  }

  POSE_FWD.set(Math.sin(heading), 0, Math.cos(heading));
  POSE_RIGHT.crossVectors(POSE_NRM, POSE_FWD);
  if (POSE_RIGHT.lengthSq() < 1e-8) POSE_RIGHT.set(1, 0, 0);
  else POSE_RIGHT.normalize();
  POSE_FWD.crossVectors(POSE_RIGHT, POSE_NRM).normalize();

  if (!onRoad && terrainHeightSink) {
    const sc = obj.scale.x || 1;
    let minCenterY = Infinity;
    let maxCenterY = -Infinity;
    for (const sx of [-0.036 * sc, 0.036 * sc]) {
      for (const sz of [-0.044 * sc, 0.044 * sc]) {
        const wx = px + POSE_RIGHT.x * sx + POSE_FWD.x * sz;
        const wz = pz + POSE_RIGHT.z * sx + POSE_FWD.z * sz;
        const wy = POSE_RIGHT.y * sx + POSE_FWD.y * sz;
        const centerY = terrainHeightSink(wx, wz) - wy;
        if (centerY < minCenterY) minCenterY = centerY;
        if (centerY > maxCenterY) maxCenterY = centerY;
      }
    }
    if (Number.isFinite(minCenterY) && Number.isFinite(maxCenterY)) {
      py = (minCenterY + maxCenterY) * 0.5;
    }
  }

  POSE_MAT.makeBasis(POSE_RIGHT, POSE_NRM, POSE_FWD);
  obj.quaternion.setFromRotationMatrix(POSE_MAT);
  obj.position.set(px, py + yOffset, pz);
}

function addRoadRibbon(
  parent: THREE.Group,
  points: THREE.Vector3[],
  width: number,
  color: string,
  geosToDispose: THREE.BufferGeometry[],
  matsToDispose: THREE.Material[]
): void {
  const segments = 38;
  const heightAt = roadHeightSink;
  if (!heightAt) return;
  const samples = sampleRoadRibbon(points, heightAt, segments);
  if (samples.length < 2) return;
  if (roadRibbonSink) {
    roadRibbonSink.push({ samples, width });
  }

  if (roadLampSink && roadLampSink.length < 10 && width >= 0.16) {
    for (const i of [Math.floor(segments / 3), Math.floor((segments * 2) / 3)]) {
      const p = samples[i];
      const next = samples[Math.min(samples.length - 1, i + 1)];
      const prev = samples[Math.max(0, i - 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const side = i % 2 === 0 ? 1 : -1;
      const offset = width * 0.5 + 0.07;
      roadLampSink.push({
        x: p.x + (dz / len) * side * offset,
        y: p.y + 0.01,
        z: p.z - (dx / len) * side * offset,
        kind: width >= 0.28 ? 'cobra' : 'lantern',
        ry: -Math.atan2(dz, dx),
        scale: 0.38,
        color: '#ffd694',
        poolRadius: 0.42,
      });
    }
  }

  const positions: number[] = [];
  const indices: number[] = [];
  const edgePositions: number[] = [];
  const edgeIndices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const center = new THREE.Vector3();
  const left = new THREE.Vector3();
  const right = new THREE.Vector3();
  const shoulder = Math.min(0.018, width * 0.12);
  const edgeLift = 0.0015;

  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    center.set(p.x, p.y + 0.012, p.z);
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(samples.length - 1, i + 1)];
    tangent.set(next.x - prev.x, next.y - prev.y, next.z - prev.z).normalize();
    side.crossVectors(tangent, up).normalize();
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    left.copy(center).addScaledVector(side, width * 0.5);
    right.copy(center).addScaledVector(side, -width * 0.5);
    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    edgePositions.push(
      left.x + side.x * shoulder,
      left.y + edgeLift,
      left.z + side.z * shoulder,
      left.x,
      left.y + edgeLift,
      left.z,
      right.x,
      right.y + edgeLift,
      right.z,
      right.x - side.x * shoulder,
      right.y + edgeLift,
      right.z - side.z * shoulder
    );

    if (i < samples.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      const edgeBase = i * 4;
      for (let strip = 0; strip < 3; strip++) {
        const a = edgeBase + strip;
        const b = a + 4;
        edgeIndices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }

  // Cap both ends of the deck with a short buried wall. Without it the ribbon
  // finished on an open edge, which is what made roads look like they stopped
  // in mid-air.
  if (samples.length >= 2) {
    const capDepth = 0.09;
    const firstRing = 0;
    const lastRing = (samples.length - 1) * 2;
    const capBase = positions.length / 3;
    for (const ring of [firstRing, lastRing]) {
      const lx = positions[ring * 3];
      const ly = positions[ring * 3 + 1];
      const lz = positions[ring * 3 + 2];
      const rx = positions[ring * 3 + 3];
      const ry = positions[ring * 3 + 4];
      const rz = positions[ring * 3 + 5];
      positions.push(lx, ly - capDepth, lz, rx, ry - capDepth, rz);
    }
    indices.push(firstRing, firstRing + 1, capBase, firstRing + 1, capBase + 1, capBase);
    indices.push(lastRing, lastRing + 1, capBase + 2, lastRing + 1, capBase + 3, capBase + 2);
  }

  const makeRibbonMesh = (
    verts: number[],
    tris: number[],
    material: THREE.Material,
    name: string
  ) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(tris);
    geo.computeVertexNormals();
    geosToDispose.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const asphalt = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.84,
    metalness: 0.025,
    clearcoat: 0.08,
    clearcoatRoughness: 0.58,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadMesh = makeRibbonMesh(positions, indices, asphalt, 'terrain-conformed-road');
  roadMesh.userData.placeRoad = true;
  matsToDispose.push(asphalt);
  roadMaterialSink?.push(asphalt);

  // A narrow muted shoulder helps the road read against soil without outlining every path.
  const edgeMat = new THREE.MeshStandardMaterial({
    color: '#d4c7a6',
    roughness: 0.92,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -1,
  });
  const edgeMesh = makeRibbonMesh(edgePositions, edgeIndices, edgeMat, 'road-shoulder');
  edgeMesh.userData.noShadow = true;
  edgeMesh.userData.cannotReceiveAO = true;
  matsToDispose.push(edgeMat);

  // Broken pale lane marks are reserved for wider paved roads; tracks remain natural.
  if (width >= 0.14) {
    const dashPositions: number[] = [];
    const dashIndices: number[] = [];
    const dashCount = Math.max(2, Math.floor(segments / 6));
    const dashWidth = Math.min(0.006, width * 0.055);
    const dashLength = width * 0.27;
    for (let dash = 0; dash < dashCount; dash++) {
      const index = Math.floor(((dash + 0.5) / dashCount) * (samples.length - 1));
      const p = samples[index];
      const before = samples[Math.max(0, index - 1)];
      const after = samples[Math.min(samples.length - 1, index + 1)];
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      const len = Math.hypot(dx, dz) || 1;
      const sideX = -dz / len;
      const sideZ = dx / len;
      const start = dashPositions.length / 3;
      for (const [along, across] of [
        [-0.5, -1],
        [0.5, -1],
        [0.5, 1],
        [-0.5, 1],
      ]) {
        dashPositions.push(
          p.x +
            (dx / len) * dashLength * along +
            sideX * dashWidth * across +
            sideX * width * 0.012,
          p.y + 0.014,
          p.z + (dz / len) * dashLength * along + sideZ * dashWidth * across + sideZ * width * 0.012
        );
      }
      dashIndices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
    const markingMat = new THREE.MeshBasicMaterial({
      color: '#e5d9b9',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const markingMesh = makeRibbonMesh(dashPositions, dashIndices, markingMat, 'road-center-marks');
    markingMesh.userData.noShadow = true;
    markingMesh.userData.cannotReceiveAO = true;
    matsToDispose.push(markingMat);
  }
}

/**
 * 24 curated South African isometric cutaway place slices spaced generously (~5.4+ units
 * apart for 3.0×3.0 blocks, leaving >= 2.4 units of clear negative space around every island).
 */
export const PLACE_SLICE_SPECS: readonly PlaceSliceSpec[] = (() => {
  const entries: Array<{
    name: string;
    pos: [number, number];
    sub: string;
    interior?: BespokeInteriorKind;
  }> = [
    // Western Cape archipelago (South-West arc)
    {
      name: 'Robben Island',
      pos: [-18.8, 3.2],
      sub: 'Limestone quarry, prison courtyard & harbour ferry slice',
      interior: 'prisonCell',
    },
    {
      name: 'Table Mountain',
      pos: [-13.8, 7.2],
      sub: 'Sandstone buttresses, cableway & drifting tablecloth',
      interior: 'cableStation',
    },
    {
      name: 'Cape Point Lighthouse',
      pos: [-14.6, 13.0],
      sub: 'Peninsula headland, red-tipped beacon & Flying Dutchman',
      interior: 'keeperRoom',
    },
    {
      name: 'Groot Constantia',
      pos: [-8.6, 7.2],
      sub: 'Cape Dutch gables, shade oaks & Constantia vineyards',
      interior: 'manorRoom',
    },
    {
      name: 'Boulders Beach',
      pos: [-9.2, 13.0],
      sub: 'Granite boulder cove & African penguin boardwalk',
      interior: 'penguinCentre',
    },
    {
      name: 'Hermanus Whale Watching',
      pos: [-3.8, 13.4],
      sub: 'Walker Bay cliffside cottages & breaching whales',
      interior: 'whaleLookout',
    },
    {
      name: 'Knysna Heads',
      pos: [1.8, 12.8],
      sub: 'Twin lagoon cliffs & turquoise marina sailboats',
      interior: 'marinaOffice',
    },

    // Northern Cape & West interior
    {
      name: 'Richtersveld',
      pos: [-14.8, -3.4],
      sub: 'Namaqualand wildflower bloom, windpump & quiver trees',
      interior: 'wildflowerHall',
    },
    {
      name: 'Augrabies Falls',
      pos: [-9.6, -8.2],
      sub: 'Orange River granite gorge & plunging canyon spray',
      interior: 'canyonLookout',
    },
    {
      name: 'The Big Hole',
      pos: [-4.2, -2.0],
      sub: 'Stepped kimberlite diamond crater, headframe & emerald lake',
      interior: 'mineOffice',
    },

    // Free State & North West
    {
      name: 'Gariep Dam',
      pos: [1.8, 6.2],
      sub: 'Curved Orange River arch dam, spillway & reservoir',
      interior: 'damControlRoom',
    },
    {
      name: 'Golden Gate Highlands',
      pos: [7.0, 1.8],
      sub: 'Fluted golden sandstone spires & cliffside lookout',
      interior: 'ridgeShelter',
    },
    {
      name: 'Palace of the Lost City',
      pos: [-3.8, -8.0],
      sub: 'Turquoise mosaic domes & Valley of Waves lagoon',
      interior: 'waterPavilion',
    },

    // Gauteng cluster
    {
      name: 'Cradle of Humankind',
      pos: [2.0, -6.8],
      sub: 'Maropeng mound & glowing subterranean dolomite cavern',
      interior: 'fossilCavern',
    },
    {
      name: 'Orlando Towers',
      pos: [1.8, -0.6],
      sub: 'Painted Soweto cooling towers, pitch & township crossroads',
      interior: 'townshipStoep',
    },
    {
      name: 'Union Buildings',
      pos: [7.6, -6.8],
      sub: 'Baker colonnade, terraced lawns & purple jacarandas',
      interior: 'colonnade',
    },

    // Eastern Cape
    {
      name: 'Storms River Mouth',
      pos: [7.4, 12.4],
      sub: 'Tsitsikamma forest gorge, suspension bridge & amber estuary',
      interior: 'bridgeLodge',
    },
    {
      name: 'Hole in the Wall',
      pos: [13.0, 10.8],
      sub: 'Wild Coast arched basalt sea stack & coastal rondavels',
      interior: 'coastalRondavel',
    },

    // KwaZulu-Natal
    {
      name: 'Sani Pass',
      pos: [12.8, 4.6],
      sub: 'Escarpment 4x4 hairpin switchbacks & border chalet',
      interior: 'borderPost',
    },
    {
      name: 'Drakensberg Amphitheatre',
      pos: [12.4, -1.6],
      sub: 'Basalt amphitheatre wall & multi-tier Tugela cascade',
      interior: 'amphitheatreShelter',
    },
    {
      name: 'iSimangaliso Wetland Park',
      pos: [18.2, 1.4],
      sub: 'Estuary hippos, barrier dunes & turquoise surf',
      interior: 'wetlandHide',
    },

    // Mpumalanga & Limpopo
    {
      name: 'Three Rondavels',
      pos: [13.4, -7.8],
      sub: 'Blyde Canyon quartzite huts & emerald gorge river',
      interior: 'canyonRondavel',
    },
    {
      name: 'Kruger National Park',
      pos: [18.6, -6.4],
      sub: 'Red bushveld safari track & elephant waterhole',
      interior: 'rangerStation',
    },
    {
      name: 'Mapungubwe Hill',
      pos: [8.2, -12.6],
      sub: 'Ancient royal sandstone mesa & swollen baobab crown',
      interior: 'royalCompound',
    },
  ];

  return entries.map((e) => {
    const idx = LANDMARKS.findIndex((lm) => lm.k === e.name);
    const meta = LANDMARKS[Math.max(0, idx)];
    return {
      landmarkName: e.name,
      landmarkIndex: Math.max(0, idx),
      province: meta.c.split(' · ')[1] ?? 'South Africa',
      gridPos: e.pos,
      subtitle: e.sub,
      bespokeInterior: e.interior,
    };
  });
})();

/**
 * Build one complete isometric geological cutaway slice diorama tailored to its place
 * with individual architectural details, sculpted multi-part foliage, and localized weather FX.
 */
export function buildPlaceSlice(
  spec: PlaceSliceSpec,
  shared: SliceSharedAssets,
  seed: number
): BuiltPlaceSlice {
  const sliceLamps: StreetLampSpec[] = [];
  const roadMaterials: THREE.MeshPhysicalMaterial[] = [];
  roadLampSink = sliceLamps;
  roadMaterialSink = roadMaterials;
  const root = new THREE.Group();
  root.position.set(0, 0, 0);
  root.visible = false;

  const localGeometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];
  const glowMats: THREE.MeshStandardMaterial[] = [];
  const extraWaterMats: THREE.ShaderMaterial[] = [];
  const sliceTicks: Array<(elapsed: number, lit: number) => void> = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    localMaterials.push(m);
    return m;
  };
  const trackGlowMat = (color: string, emissive: string, intensity = 0.8) => {
    const m = trackMat(
      new THREE.MeshStandardMaterial({
        color,
        emissive,
        emissiveIntensity: intensity,
        roughness: 0.38,
      })
    );
    glowMats.push(m);
    return m;
  };

  // Helper to attach localized rising mist / surf spray / ridge fog plume per biome
  const addLocalMistPlume = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    tint: string,
    baseOpacity: number,
    tiltX = -0.35,
    rotY = 0.55
  ) => {
    const mistMat = trackMat(createSliceMistMaterial(shared.env, tint, baseOpacity));
    const mesh = new THREE.Mesh(shared.mistPlaneGeo, mistMat);
    mesh.scale.set(w, h, 1);
    mesh.position.set(x, y, z);
    mesh.rotation.set(tiltX, rotY, 0);
    mesh.renderOrder = 4;
    root.add(mesh);
    sliceTicks.push((elapsed) => {
      mistMat.uniforms.uOpacity.value =
        baseOpacity * (0.78 + 0.25 * Math.sin(elapsed * 0.9 + seed));
    });
    return mesh;
  };

  // Warm dusk/night architectural windows & streetlights
  const warmWindowMat = trackGlowMat('#ffe19c', '#ffaa38', 0.35);
  // Vehicles get their own warm-white lamp material: the window material is
  // shared with houses and street lamps and glows amber even at noon, which
  // made taxi headlights read as orange windows. This one is driven by its own
  // night-only curve in `tick` so lamps stay dark by day.
  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff2c0',
      emissive: '#ffd98a',
      emissiveIntensity: 0,
      roughness: 0.22,
      metalness: 0,
      toneMapped: false,
    })
  );

  const cScratch = new THREE.Color();
  const oceanWater: CutawayWaterOptions = {
    // Reference turquoise: brilliant cyan shallows over pale sand, cobalt basins.
    shallowColor: '#3fd9e0',
    deepColor: '#0a4b86',
    foamStrength: 1.18,
    turbulence: 1.12,
    clarity: 0.88,
    // Coastal slices breathe with a gentle 12-second tide. Amplitude stays
    // below one terrain grid step so shoreline cells never pop.
    tide: { amplitude: 0.012, period: 12 },
  };
  const riverWater: CutawayWaterOptions = {
    shallowColor: '#4ad8d2',
    deepColor: '#0b5f7e',
    foamStrength: 1.25,
    turbulence: 1.28,
    clarity: 0.78,
  };
  const tanninWater: CutawayWaterOptions = {
    shallowColor: '#915524',
    deepColor: '#0a485f',
    foamStrength: 1.12,
    turbulence: 1.05,
    clarity: 0.68,
  };
  const muddyWater: CutawayWaterOptions = {
    shallowColor: '#83704f',
    deepColor: '#3f3322',
    foamStrength: 0.06,
    turbulence: 0.3,
    clarity: 0.34,
  };
  const emeraldWater: CutawayWaterOptions = {
    shallowColor: '#1c9e83',
    deepColor: '#07513f',
    foamStrength: 0.08,
    turbulence: 0.2,
    clarity: 0.88,
    glint: 0.3,
    caustic: 0.22,
    fresnel: 0.3,
    minAlpha: 0.62,
  };

  const name = spec.landmarkName;
  let maxTopY = 1.6;
  let terrainCfg: TerrainSliceConfig;
  const postDecorators: Array<(heightAt: (x: number, z: number) => number) => void> = [];

  if (name === 'Hermanus Whale Watching') {
    const heightAt = (x: number, z: number) => {
      const coastLine = 0.18 + Math.sin(z * 1.45) * 0.38 - z * 0.28;
      const onCliff = smoothstep(coastLine - 0.14, coastLine + 0.18, -x);
      const slope = clamp01((-x - coastLine) * 0.45);
      const noise = fbm2(x * 1.9 + 2, z * 1.9 + 5) * 0.17;
      return 0.42 + onCliff * (0.88 + slope * 0.42) + noise * (0.4 + onCliff * 0.6);
    };
    terrainCfg = {
      strataTopColor: '#cfa76a',
      strataBottomColor: '#69553f',
      heightAt,
      waterLevel: 0.84,
      waterPalette: oceanWater,
      shoreSand: '#ead7ad',
      topColorAt: (x, z, h, slope, out) => {
        if (h < 0.86) out.set('#967f5c');
        else if (slope > 0.34) out.set('#bd965e');
        else out.set('#557b34').lerp(cScratch.set('#7a8e43'), fbm2(x * 3, z * 3));
      },
    };
    maxTopY = 1.85;
    postDecorators.push((hFn) => {
      const whiteWall = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.8 })
      );
      const slateRoof = trackMat(
        new THREE.MeshStandardMaterial({ color: '#262d36', roughness: 0.82 })
      );
      const wheelMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.9 })
      );
      const carMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c4cdd6', roughness: 0.4 }));
      const cottageSpot: Array<[number, number, number]> = [
        [-1.12, -0.95, 0.3],
        [-0.8, -0.62, 0.25],
        [-0.98, -0.22, 0.1],
        [-0.65, 0.12, -0.15],
        [-1.08, 0.56, 0.2],
        [-0.74, 0.88, -0.2],
        [-0.45, -0.92, 0.45],
        [-0.46, 0.52, -0.1],
      ];
      cottageSpot.forEach(([x, z, rot], idx) => {
        root.add(
          makeGabledHouse(
            shared,
            whiteWall,
            slateRoof,
            warmWindowMat,
            0.18,
            0.105,
            0.13,
            x,
            hFn(x, z),
            z,
            rot,
            idx % 2 === 0
          )
        );
      });
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.38, hFn(-1.38, -0.8), -0.8),
          new THREE.Vector3(-0.75, hFn(-0.75, -0.2), -0.2),
          new THREE.Vector3(-0.68, hFn(-0.68, 0.65), 0.65),
          new THREE.Vector3(-1.2, hFn(-1.2, 1.35), 1.35),
        ],
        0.14,
        '#6f6c66',
        localGeometries,
        localMaterials
      );
      root.add(
        makeSafariVehicle(
          shared,
          carMat,
          wheelMat,
          carMat,
          headlightMat,
          -0.7,
          hFn(-0.7, 0.38),
          0.38,
          0.08,
          0.65,
          { snapToRoad: true, followTangent: true }
        )
      );

      const trees: TreePlacement[] = [];
      for (let i = 0; i < 42; i++) {
        const rx = -1.38 + hashSeed(i, 1) * 1.18;
        const rz = -1.35 + hashSeed(i, 2) * 2.65;
        const ry = hFn(rx, rz);
        if (ry > 1.12) {
          trees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.048 + hashSeed(i, 3) * 0.04,
            color: i % 3 === 0 ? '#6e8b38' : '#4a6b28',
            style: i % 7 === 0 ? 'oak' : 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, trees, localMaterials);

      // Coastal limestone cliff boulders along the Walker Bay tide line
      const coastRocks = [
        [0.08, -0.82, 0.16],
        [0.14, -0.35, 0.19],
        [0.22, 0.18, 0.21],
        [0.28, 0.72, 0.17],
        [0.12, 1.08, 0.15],
      ].map(([rx, rz, rs], idx) => ({
        x: rx,
        y: Math.max(0.76, hFn(rx, rz)) + rs * 0.15,
        z: rz,
        sx: rs * 1.25,
        sy: rs * 0.78,
        sz: rs,
        ry: idx * 1.2,
        color: '#8e7e64',
      }));
      addInstancedRocks(root, shared, coastRocks, localMaterials);

      // Sculpted Southern Right Whales (rostrum callosities, paddle pectorals, undulating V-fluke + spout)
      const spoutMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#e8f7ff',
          transparent: true,
          opacity: 0.72,
          roughness: 0.6,
        })
      );
      const whales: Array<{ g: THREE.Group; spout: THREE.Mesh }> = [];
      [
        { x: 0.68, z: 0.54, s: 1.05, rot: -0.65 },
        { x: 0.96, z: -0.18, s: 0.75, rot: 0.42 },
      ].forEach((w) => {
        const wg = buildHeroWhale(w.s * 0.36);
        wg.position.set(w.x, 0.83, w.z);
        wg.rotation.y = w.rot - Math.PI / 2;
        wg.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry) localGeometries.push(o.geometry);
        });
        const spout = new THREE.Mesh(shared.coneGeo, spoutMat);
        spout.scale.set(0.045 * w.s, 0.18 * w.s, 0.045 * w.s);
        spout.rotation.x = Math.PI;
        spout.position.set(0.14 * w.s, 0.09 * w.s, 0);
        wg.add(spout);
        root.add(wg);
        whales.push({ g: wg, spout });
      });

      // Localized salty ocean sea-spray mist along the bay cliff base
      addLocalMistPlume(0.18, 1.02, 0.2, 1.4, 0.55, '#e8f6ff', 0.34, -0.25, 0.78);

      sliceTicks.push((t) => {
        whales.forEach(({ g, spout }, idx) => {
          const phase = t * 1.25 + idx * 2.4;
          const arc = Math.sin(phase);
          g.position.y = 0.81 + Math.max(-0.04, arc) * 0.15;
          g.rotation.z = Math.cos(phase) * 0.36;
          g.userData.animate?.(t * 1.1 + idx * 1.4, false);
          const spoutPulse = Math.max(0, Math.sin(phase * 0.8 + 0.5));
          spout.scale.y = (0.04 + spoutPulse * 0.18) * (idx === 0 ? 1 : 0.75);
          spout.visible = spoutPulse > 0.15;
        });
      });
    });
  } else if (name === 'iSimangaliso Wetland Park') {
    const heightAt = (x: number, z: number) => {
      const dune = smoothstep(-0.35, -1.35, x) * (0.95 + Math.sin(z * 2.2) * 0.15);
      const riverCenter = Math.sin(z * 1.8) * 0.28 - 0.1;
      const inRiver = Math.exp(-Math.pow((x - riverCenter) * 4.5, 2));
      const oceanSlope = smoothstep(0.55, 1.38, x);
      const base = 0.92 + dune * 0.72 + fbm2(x * 2.2, z * 2.2) * 0.12;
      return base - inRiver * 0.45 - oceanSlope * 0.56;
    };
    terrainCfg = {
      strataTopColor: '#d7be8c',
      strataBottomColor: '#766149',
      heightAt,
      waterLevel: 0.82,
      waterPalette: oceanWater,
      shoreSand: '#f0dcb0',
      topColorAt: (x, _z, h, _slope, out) => {
        if (x < -0.75) out.set('#e8cd8e');
        else if (h < 0.85) out.set('#e5d2a4');
        else out.set('#346828');
      },
    };
    maxTopY = 1.9;
    postDecorators.push((hFn) => {
      const trees: TreePlacement[] = [];
      for (let i = 0; i < 66; i++) {
        const rx = -0.68 + hashSeed(i, 4) * 1.3;
        const rz = -1.38 + hashSeed(i, 5) * 2.75;
        const ry = hFn(rx, rz);
        if (ry > 0.87 && rx > -0.78) {
          trees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.052 + hashSeed(i, 6) * 0.045,
            color: i % 2 === 0 ? '#2f6523' : '#437c2d',
            style: i % 4 === 0 ? 'oak' : 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, trees, localMaterials);

      // Sculpted wet hippos + Nile crocodiles on estuary banks + awning tour boat
      const crocMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#424c36', roughness: 0.78 })
      );
      const sliceHippos = (
        [
          [-0.08, -0.22, 0.3],
          [-0.14, 0.34, -0.5],
          [0.05, 0.55, 1.1],
        ] as const
      ).map(([hx, hz, rot]) => {
        const hg = buildHeroHippo(root, hx, 0.805, hz, 0.32, rot - Math.PI / 2);
        hg.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry) localGeometries.push(o.geometry);
        });
        return hg;
      });
      [
        [0.24, -0.18, 0.6],
        [0.32, 0.46, -0.35],
      ].forEach(([cx, cz, rot]) => {
        const croc = new THREE.Mesh(shared.boxGeo, crocMat);
        croc.scale.set(0.024, 0.014, 0.14);
        croc.position.set(cx, Math.max(0.83, hFn(cx, cz) + 0.01), cz);
        croc.rotation.y = rot;
        root.add(croc);
      });

      const boatGroup = new THREE.Group();
      boatGroup.name = 'slice:estuary-boat';
      const boatWhiteMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#ede8dc', roughness: 0.42 })
      );
      const boatTrimMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#6b4d32', roughness: 0.72 })
      );
      const canopyMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#39523b', roughness: 0.8 })
      );
      const hull = new THREE.Mesh(shared.boatHullGeo, boatWhiteMat);
      hull.scale.set(0.11, 0.095, 0.185);
      hull.castShadow = true;
      const deckTrim = new THREE.Mesh(shared.boxGeo, boatTrimMat);
      deckTrim.scale.set(0.068, 0.008, 0.12);
      deckTrim.position.set(0, 0.018, -0.012);
      const canopy = new THREE.Mesh(shared.boxGeo, canopyMat);
      canopy.scale.set(0.078, 0.012, 0.11);
      canopy.position.set(0, 0.056, -0.016);
      boatGroup.add(hull, deckTrim, canopy);
      for (const px of [-0.032, 0.032]) {
        for (const pz of [-0.062, 0.03]) {
          const post = new THREE.Mesh(shared.cylinderGeo, boatTrimMat);
          post.scale.set(0.003, 0.036, 0.003);
          post.position.set(px, 0.036, pz);
          boatGroup.add(post);
        }
      }
      boatGroup.position.set(-0.08, 0.832, -0.68);
      root.add(boatGroup);

      // Humid subtropical coastal mist drift over estuary
      addLocalMistPlume(0.15, 1.05, 0.1, 1.8, 0.48, '#e3f4ec', 0.28, -0.35, 0.4);

      sliceTicks.push((t) => {
        const phase = t * 0.48;
        const s = Math.sin(phase);
        const c = Math.cos(phase);
        const z = -0.68 + s * 0.34;
        const dz = c * 0.34 * 0.48;
        const centerX = Math.sin(z * 1.8) * 0.24 - 0.1;
        const x = centerX + c * 0.055;
        const dx = Math.cos(z * 1.8) * 1.8 * 0.24 * dz - s * 0.055 * 0.48;
        boatGroup.position.set(x, 0.83 + Math.sin(t * 2.1) * 0.004, z);
        boatGroup.rotation.y = Math.atan2(dx, dz);
        boatGroup.rotation.z = Math.sin(t * 1.7) * 0.035;
        sliceHippos.forEach((hg, i) => {
          hg.userData.animate?.(t * 0.9 + i * 1.3, false);
        });
      });
    });
  } else if (name === 'Kruger National Park') {
    const heightAt = (x: number, z: number) => {
      const hill = smoothstep(-0.3, -1.4, z) * 0.55;
      const poolDist = Math.hypot(x - 0.25, z - 0.82);
      const poolDip = (1 - smoothstep(0.25, 0.92, poolDist)) * 0.52;
      return 0.95 + hill + fbm2(x * 2.2 + 4, z * 2.2 + 9) * 0.14 - poolDip;
    };
    terrainCfg = {
      strataTopColor: '#c97b42',
      strataBottomColor: '#69462f',
      heightAt,
      waterLevel: 0.76,
      waterMask: (x, z, h) => x > -0.65 && z > 0.05 && h < 0.76,
      waterPalette: muddyWater,
      topColorAt: (x, z, h, _slope, out) => {
        if (h < 0.78) out.set('#967c5a');
        else out.set('#6d7d34').lerp(cScratch.set('#9e8844'), fbm2(x * 2.5, z * 2.5));
      },
    };
    maxTopY = 1.65;
    postDecorators.push((hFn) => {
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.42, hFn(-1.42, -0.2), -0.2),
          new THREE.Vector3(-0.3, hFn(-0.3, -0.35), -0.35),
          new THREE.Vector3(0.45, hFn(0.45, -0.15), -0.15),
          new THREE.Vector3(1.42, hFn(1.42, 0.18), 0.18),
        ],
        0.16,
        '#b85d32',
        localGeometries,
        localMaterials
      );
      const roverBody = trackMat(
        new THREE.MeshStandardMaterial({ color: '#ded5bd', roughness: 0.65 })
      );
      const roverCanopy = trackMat(
        new THREE.MeshStandardMaterial({ color: '#4c5742', roughness: 0.85 })
      );
      const tireMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.9 })
      );
      root.add(
        makeSafariVehicle(
          shared,
          roverBody,
          tireMat,
          roverCanopy,
          headlightMat,
          0.15,
          hFn(0.15, -0.23),
          -0.23,
          -1.2,
          1.05,
          { snapToRoad: true, followTangent: true }
        )
      );

      // Sculpted articulated Bush Elephant herd around the waterhole
      const sliceElephants = (
        [
          [-0.25, 0.65, 0.6, 1.05],
          [0.06, 0.42, -0.2, 0.9],
          [0.44, 0.48, -0.8, 1.0],
          [0.74, 0.68, -1.4, 0.72],
          [-0.36, 0.96, 1.1, 0.95],
        ] as const
      ).map(([ex, ez, rot, sc]) => {
        const eg = buildHeroElephant(
          root,
          ex,
          Math.max(0.76, hFn(ex, ez)) - 0.004,
          ez,
          sc * 0.25,
          rot - Math.PI / 2
        );
        eg.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry) localGeometries.push(o.geometry);
        });
        return eg;
      });
      sliceTicks.push((t) => {
        sliceElephants.forEach((eg, i) => {
          eg.userData.animate?.(t * 0.85 + i * 1.25, false);
        });
      });

      const trees: TreePlacement[] = [];
      for (let i = 0; i < 46; i++) {
        const rx = -1.36 + hashSeed(i, 11) * 2.72;
        const rz = -1.36 + hashSeed(i, 12) * 2.72;
        const ry = hFn(rx, rz);
        if (ry > 0.88 && Math.hypot(rx - 0.25, rz - 0.82) > 0.85) {
          trees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.055 + hashSeed(i, 13) * 0.05,
            color: i % 3 === 0 ? '#55752a' : '#3d5c20',
            style: i % 4 === 0 ? 'acacia' : 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, trees, localMaterials);

      // Warm golden bushveld heat haze shimmer
      addLocalMistPlume(0, 1.25, 0, 2.2, 0.5, '#f2d39c', 0.22, -0.45, 0.4);
    });
  } else if (name === 'Orlando Towers') {
    const heightAt = (x: number, z: number) => {
      const hill = smoothstep(0.1, -1.3, z) * 0.42;
      const dam =
        x > 0.35 && z > 0.28 ? smoothstep(0.35, 1.05, x) * smoothstep(0.28, 0.95, z) * 0.48 : 0;
      return 0.96 + hill - dam + fbm2(x * 2, z * 2) * 0.05;
    };
    terrainCfg = {
      strataTopColor: '#c2b08d',
      strataBottomColor: '#665b4b',
      heightAt,
      waterLevel: 0.78,
      waterMask: (x, z, h) => x > 0.2 && z > 0.15 && h < 0.78,
      waterPalette: oceanWater,
      topColorAt: (x, z, h, _slope, out) => {
        if (h < 0.8) out.set('#8f846b');
        else if (x < -0.15 && z > -0.45) out.set('#a89578');
        else out.set('#6d8143');
      },
    };
    maxTopY = 2.05;
    postDecorators.push((hFn) => {
      const muralTex = getOrlandoMuralTexture();
      const towerMat = trackMat(
        new THREE.MeshStandardMaterial({ map: muralTex, roughness: 0.74, side: THREE.DoubleSide })
      );
      const profile = [
        new THREE.Vector2(0.265, 0.06),
        new THREE.Vector2(0.185, 0.38),
        new THREE.Vector2(0.165, 0.66),
        new THREE.Vector2(0.205, 0.92),
      ];
      const towerGeo = new THREE.LatheGeometry(profile, 24);
      localGeometries.push(towerGeo);

      const t1y = hFn(0.24, -0.3);
      const t2y = hFn(0.84, -0.35);
      const t1 = new THREE.Mesh(towerGeo, towerMat);
      t1.position.set(0.24, t1y, -0.3);
      t1.castShadow = true;
      const t2 = new THREE.Mesh(towerGeo, towerMat);
      t2.position.set(0.84, t2y, -0.35);
      t2.rotation.y = 1.9;
      t2.castShadow = true;
      root.add(t1, t2);

      // Diagonal concrete base stilts around cooling towers + suspension catwalk & bungee platform
      const strutM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#6b675f', roughness: 0.72, metalness: 0.25 })
      );
      [
        [0.24, t1y, -0.3],
        [0.84, t2y, -0.35],
      ].forEach(([tx, ty, tz]) => {
        for (let s = 0; s < 10; s++) {
          const ang = (s / 10) * Math.PI * 2;
          const col = new THREE.Mesh(shared.cylinderGeo, strutM);
          col.scale.set(0.011, 0.11, 0.011);
          col.position.set(tx + Math.cos(ang) * 0.25, ty + 0.04, tz + Math.sin(ang) * 0.25);
          col.rotation.z = Math.cos(ang) * 0.22;
          col.rotation.x = -Math.sin(ang) * 0.22;
          root.add(col);
        }
      });

      const bridgeM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#d7c49e', roughness: 0.48, metalness: 0.55 })
      );
      const bridge = new THREE.Mesh(shared.boxGeo, bridgeM);
      bridge.scale.set(0.62, 0.024, 0.06);
      bridge.position.set(0.54, Math.max(t1y, t2y) + 0.91, -0.32);
      const bungeePod = new THREE.Mesh(shared.boxGeo, strutM);
      bungeePod.scale.set(0.1, 0.04, 0.1);
      bungeePod.position.set(0.54, Math.max(t1y, t2y) + 0.91, -0.32);
      root.add(bridge, bungeePod);

      // Leveled Soweto soccer pitch pad + perimeter & center white lines + goalposts
      const pitchY = Math.max(hFn(-0.34, -0.78), hFn(-0.34, -0.62)) + 0.02;
      const pitchPlinth = new THREE.Mesh(
        shared.boxGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#7b6b54', roughness: 0.9 }))
      );
      pitchPlinth.scale.set(0.52, 0.07, 0.36);
      pitchPlinth.position.set(-0.34, pitchY - 0.025, -0.78);
      const pitch = new THREE.Mesh(
        shared.boxGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#459432', roughness: 0.88 }))
      );
      pitch.scale.set(0.5, 0.02, 0.34);
      pitch.position.set(-0.34, pitchY + 0.015, -0.78);
      const whiteLineM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.8 })
      );
      const halfLine = new THREE.Mesh(shared.boxGeo, whiteLineM);
      halfLine.scale.set(0.014, 0.024, 0.32);
      halfLine.position.set(-0.34, pitchY + 0.018, -0.78);
      const goalL = new THREE.Mesh(shared.boxGeo, whiteLineM);
      goalL.scale.set(0.018, 0.04, 0.11);
      goalL.position.set(-0.57, pitchY + 0.032, -0.78);
      const goalR = goalL.clone();
      goalR.position.x = -0.11;
      root.add(pitchPlinth, pitch, halfLine, goalL, goalR);

      // Rear ridge steel transmission pylons + overhead power cables
      const pylonM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8c949c', roughness: 0.5, metalness: 0.6 })
      );
      const pylonPts: THREE.Vector3[] = [];
      [-1.08, -0.18, 0.72].forEach((px, idx) => {
        const pz = -1.24 + idx * 0.04;
        const py = hFn(px, pz);
        const mast = new THREE.Mesh(shared.coneGeo, pylonM);
        mast.scale.set(0.042, 0.28, 0.042);
        mast.position.set(px, py + 0.14, pz);
        const arm = new THREE.Mesh(shared.boxGeo, pylonM);
        arm.scale.set(0.14, 0.012, 0.016);
        arm.position.set(px, py + 0.23, pz);
        root.add(mast, arm);
        pylonPts.push(new THREE.Vector3(px, py + 0.23, pz));
      });
      const lineCurve = new THREE.CatmullRomCurve3(pylonPts);
      const lineGeo = new THREE.TubeGeometry(lineCurve, 16, 0.005, 4, false);
      localGeometries.push(lineGeo);
      root.add(new THREE.Mesh(lineGeo, pylonM));

      // Paved intersecting Soweto avenues
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.38, hFn(-1.38, 0.55), 0.55),
          new THREE.Vector3(-0.78, hFn(-0.78, 0.55), 0.55),
          new THREE.Vector3(-0.15, hFn(-0.15, 0.55), 0.55),
        ],
        0.13,
        '#4c4d52',
        localGeometries,
        localMaterials
      );
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-0.82, hFn(-0.82, -0.25), -0.25),
          new THREE.Vector3(-0.82, hFn(-0.82, 0.55), 0.55),
          new THREE.Vector3(-0.82, hFn(-0.82, 1.35), 1.35),
        ],
        0.13,
        '#4c4d52',
        localGeometries,
        localMaterials
      );

      // Township colourful houses + minibus taxis
      const wallMats = ['#c7664c', '#e4b354', '#5c95b8', '#dcd6cb', '#7aa169'].map((color) =>
        trackMat(new THREE.MeshStandardMaterial({ color, roughness: 0.82 }))
      );
      const roofMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#4b4e54', roughness: 0.68, metalness: 0.38 })
      );
      for (let gx = 0; gx < 4; gx++) {
        for (let gz = 0; gz < 4; gz++) {
          const hx = -1.24 + gx * 0.28;
          const hz = -0.15 + gz * 0.36;
          if (gx === 1 || gz === 2) continue;
          const wm = wallMats[(gx * 3 + gz) % wallMats.length];
          root.add(
            makeGabledHouse(
              shared,
              wm,
              roofMat,
              warmWindowMat,
              0.145,
              0.08,
              0.11,
              hx,
              hFn(hx, hz),
              hz,
              0
            )
          );
        }
      }

      const taxiBody = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.45 })
      );
      const taxiTop = trackMat(
        new THREE.MeshStandardMaterial({ color: '#3b82b8', roughness: 0.5 })
      );
      const tireM = trackMat(new THREE.MeshStandardMaterial({ color: '#1a1b1f', roughness: 0.9 }));
      root.add(
        makeSafariVehicle(
          shared,
          taxiBody,
          tireM,
          taxiTop,
          headlightMat,
          -0.82,
          hFn(-0.82, 0.92),
          0.92,
          0.0,
          0.72,
          { snapToRoad: true, followTangent: true }
        ),
        makeSafariVehicle(
          shared,
          taxiBody,
          tireM,
          taxiTop,
          headlightMat,
          -0.45,
          hFn(-0.45, 0.55),
          0.55,
          Math.PI * 0.5,
          0.72,
          { snapToRoad: true, followTangent: true }
        )
      );

      // Scattered flat-topped township acacias
      addInstancedTrees(
        root,
        shared,
        [
          {
            x: -0.04,
            y: hFn(-0.04, -0.78),
            z: -0.78,
            scale: 0.08,
            color: '#45752a',
            style: 'acacia',
          },
          { x: 1.15, y: hFn(1.15, 0.1), z: 0.1, scale: 0.085, color: '#4f8230', style: 'acacia' },
          {
            x: -1.16,
            y: hFn(-1.16, -0.58),
            z: -0.58,
            scale: 0.075,
            color: '#45752a',
            style: 'acacia',
          },
          {
            x: -0.22,
            y: hFn(-0.22, 0.95),
            z: 0.95,
            scale: 0.072,
            color: '#4b7a2d',
            style: 'acacia',
          },
          {
            x: -1.24,
            y: hFn(-1.24, 1.15),
            z: 1.15,
            scale: 0.068,
            color: '#45752a',
            style: 'acacia',
          },
        ],
        localMaterials
      );
    });
  } else if (name === 'Hole in the Wall') {
    const heightAt = (x: number, z: number) => {
      const coastHill =
        smoothstep(0.05, 1.15, x + z * 0.35) * (0.72 + Math.sin(z * 2.1) * 0.18) +
        smoothstep(0.15, 1.25, z - x * 0.4) * 0.46;
      const sandCove =
        Math.exp(-Math.pow((x - 0.3) * 2.2, 2) - Math.pow((z - 0.55) * 2.1, 2)) * 0.24;
      return 0.44 + coastHill + sandCove + fbm2(x * 2.4, z * 2.4) * 0.08;
    };
    terrainCfg = {
      strataTopColor: '#9f9680',
      strataBottomColor: '#4c4943',
      heightAt,
      waterLevel: 0.78,
      waterPalette: oceanWater,
      shoreSand: '#e8d5aa',
      topColorAt: (x, z, h, slope, out) => {
        if (h < 0.8) out.set('#d2c098');
        else if (h < 0.88 && x > -0.2 && z > 0.1) out.set('#e5d1a3');
        else if (slope > 0.45) out.set('#5e5a53');
        else out.set('#4c872b');
      },
    };
    maxTopY = 1.9;
    postDecorators.push((hFn) => {
      const archShape = new THREE.Shape();
      archShape.moveTo(-0.58, 0);
      archShape.lineTo(-0.44, 0.74);
      archShape.quadraticCurveTo(-0.1, 0.9, 0.34, 0.78);
      archShape.lineTo(0.56, 0.44);
      archShape.lineTo(0.47, 0);
      archShape.lineTo(0.17, 0);
      archShape.absarc(0, 0.14, 0.18, 0, Math.PI, false);
      archShape.lineTo(-0.58, 0);

      const archGeo = new THREE.ExtrudeGeometry(archShape, {
        depth: 0.36,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.045,
        bevelThickness: 0.045,
      });
      archGeo.center();
      localGeometries.push(archGeo);
      const stackMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#58544d', roughness: 0.9 })
      );
      const stackMesh = new THREE.Mesh(archGeo, stackMat);
      stackMesh.position.set(-0.55, 0.92, -0.52);
      stackMesh.rotation.y = 0.65;
      stackMesh.castShadow = true;
      stackMesh.receiveShadow = true;
      root.add(stackMesh);

      const cap = new THREE.Mesh(
        shared.foliageGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#4c872b', roughness: 0.9 }))
      );
      cap.scale.set(0.46, 0.08, 0.24);
      cap.position.set(-0.55, 1.33, -0.52);
      cap.rotation.y = 0.65;
      root.add(cap);

      const wallM = trackMat(new THREE.MeshStandardMaterial({ color: '#ebe4d8', roughness: 0.84 }));
      const baseM = trackMat(new THREE.MeshStandardMaterial({ color: '#59544c', roughness: 0.9 }));
      const thatchM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8f754d', roughness: 0.92 })
      );
      [
        [0.95, -0.85],
        [1.18, -0.56],
        [0.82, -0.22],
        [-0.36, 0.88],
        [-0.08, 1.08],
        [1.06, 0.18],
      ].forEach(([rx, rz]) => {
        root.add(makeRondavel(shared, wallM, thatchM, baseM, rx, hFn(rx, rz), rz, 0.068));
      });

      // Crashing Wild Coast spray plume curling through the sea arch opening
      addLocalMistPlume(-0.42, 0.98, -0.35, 1.0, 0.45, '#e8f8ff', 0.42, -0.28, 0.65);
    });
  } else if (name === 'Richtersveld') {
    const heightAt = (x: number, z: number) => {
      const hill = smoothstep(-0.2, -1.35, z) * 0.42 + smoothstep(-0.4, 1.3, x) * 0.22;
      return 0.92 + hill + fbm2(x * 2.1 + 8, z * 2.1 + 3) * 0.16;
    };
    terrainCfg = {
      strataTopColor: '#c75c35',
      strataBottomColor: '#693c2a',
      heightAt,
      topColorAt: (x, z, _h, _slope, out) => {
        const patch = fbm2(x * 2.8 + 1.2, z * 2.8 + 4.6);
        const sub = noise2(x * 6.5, z * 6.5);
        if (patch > 0.62) out.set('#ee701e');
        else if (patch > 0.51 && sub > 0.44) out.set('#efd02c');
        else if (patch > 0.43 && sub < 0.35) out.set('#9f5ec8');
        else out.set('#ccb07e');
      },
    };
    maxTopY = 1.8;
    postDecorators.push((hFn) => {
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.38, hFn(-1.38, -0.2), -0.2),
          new THREE.Vector3(-0.2, hFn(-0.2, 0.1), 0.1),
          new THREE.Vector3(0.18, hFn(0.18, 0.85), 0.85),
          new THREE.Vector3(0.45, hFn(0.45, 1.4), 1.4),
        ],
        0.14,
        '#d1b488',
        localGeometries,
        localMaterials
      );

      // Granite koppie boulder piles
      const rocks: Array<{
        x: number;
        y: number;
        z: number;
        sx: number;
        sy: number;
        sz: number;
        ry: number;
        color: string;
      }> = [];
      [
        [-0.95, 0.5, 0.21],
        [-0.78, 0.64, 0.15],
        [0.95, 0.25, 0.23],
        [1.12, 0.42, 0.16],
        [-0.45, -0.82, 0.19],
        [0.86, 0.08, 0.15],
      ].forEach(([rx, rz, rs], idx) => {
        rocks.push({
          x: rx,
          y: hFn(rx, rz) + rs * 0.4,
          z: rz,
          sx: rs * 1.2,
          sy: rs * 0.95,
          sz: rs,
          ry: idx * 1.1,
          color: '#b8946e',
        });
      });
      addInstancedRocks(root, shared, rocks, localMaterials);

      // 3D Instanced Namaqualand Wildflower carpets (orange, marigold yellow, violet)
      const flowers: Array<{ x: number; y: number; z: number; scale: number; color: string }> = [];
      for (let i = 0; i < 420; i++) {
        const fx = -1.36 + hashSeed(i, 61) * 2.72;
        const fz = -1.36 + hashSeed(i, 62) * 2.72;
        const patch = fbm2(fx * 2.8 + 1.2, fz * 2.8 + 4.6);
        const sub = noise2(fx * 6.5, fz * 6.5);
        if (patch > 0.4) {
          const col =
            patch > 0.66
              ? '#ff6f17'
              : patch > 0.55 && sub > 0.5
                ? '#f5d227'
                : patch > 0.48
                  ? '#a864d6'
                  : sub > 0.55
                    ? '#f7f2dc'
                    : '#e8562f';
          flowers.push({
            x: fx,
            y: hFn(fx, fz) + 0.015,
            z: fz,
            scale: 0.032 + hashSeed(i, 63) * 0.03,
            color: col,
          });
        }
      }
      addInstancedFlowers(root, shared, flowers, localMaterials);

      // Branched Quiver trees
      addInstancedTrees(
        root,
        shared,
        [
          {
            x: -1.08,
            y: hFn(-1.08, 0.12),
            z: 0.12,
            scale: 0.095,
            color: '#7d9b3b',
            style: 'quiver',
          },
          {
            x: -0.85,
            y: hFn(-0.85, -0.45),
            z: -0.45,
            scale: 0.088,
            color: '#7d9b3b',
            style: 'quiver',
          },
          {
            x: 1.06,
            y: hFn(1.06, -0.18),
            z: -0.18,
            scale: 0.092,
            color: '#86a33e',
            style: 'quiver',
          },
          {
            x: 0.85,
            y: hFn(0.85, -0.75),
            z: -0.75,
            scale: 0.085,
            color: '#759235',
            style: 'quiver',
          },
        ],
        localMaterials
      );

      // Stone shepherd farmstead + spinning windpump windmill + safari trucks
      const stoneM = trackMat(new THREE.MeshStandardMaterial({ color: '#8f7d69', roughness: 0.9 }));
      const roofM = trackMat(new THREE.MeshStandardMaterial({ color: '#5c544b', roughness: 0.85 }));
      const steelM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#b4b9be', roughness: 0.45, metalness: 0.6 })
      );
      root.add(
        makeGabledHouse(
          shared,
          stoneM,
          roofM,
          warmWindowMat,
          0.18,
          0.095,
          0.12,
          0.34,
          hFn(0.34, -0.46),
          -0.46,
          0.5
        )
      );

      const wy = hFn(0.18, -0.56);
      const pylon = new THREE.Mesh(shared.coneGeo, steelM);
      pylon.scale.set(0.032, 0.24, 0.032);
      pylon.position.set(0.18, wy + 0.12, -0.56);
      const rotor = new THREE.Group();
      rotor.position.set(0.18, wy + 0.24, -0.54);
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(shared.boxGeo, steelM);
        blade.scale.set(0.012, 0.07, 0.005);
        blade.rotation.z = (b * Math.PI) / 4;
        rotor.add(blade);
      }
      root.add(pylon, rotor);

      const tireM = trackMat(new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.9 }));
      const truckM = trackMat(new THREE.MeshStandardMaterial({ color: '#8b8374', roughness: 0.6 }));
      root.add(
        makeSafariVehicle(
          shared,
          truckM,
          tireM,
          truckM,
          headlightMat,
          -0.25,
          hFn(-0.25, 0.08),
          0.08,
          1.2,
          0.75
        )
      );

      // Arid Karoo sunlit dust shimmer
      addLocalMistPlume(0, 1.35, 0, 2.0, 0.45, '#f7d8a8', 0.18, -0.42, 0.4);

      sliceTicks.push((t) => {
        rotor.rotation.z = t * (1.8 + WU.wind.value * 0.9);
      });
    });
  } else if (name === 'Sani Pass') {
    const heightAt = (x: number, z: number) => {
      const rise = smoothstep(1.25, -1.1, z) * 1.28 + smoothstep(-1.1, 0.9, x) * 0.28;
      const cliffWall = smoothstep(-0.35, -1.15, z) * 0.42;
      const gorge = Math.exp(-Math.pow((x + 0.72) * 3.8, 2)) * 0.32;
      return 0.76 + rise + cliffWall - gorge + fbm2(x * 2.8, z * 2.8) * 0.09;
    };
    terrainCfg = {
      strataTopColor: '#484a45',
      strataBottomColor: '#7a664b',
      heightAt,
      topColorAt: (_x, _z, _h, slope, out) => {
        if (slope > 0.42) out.set('#474945');
        else out.set('#5a8634');
      },
    };
    maxTopY = 2.45;
    postDecorators.push((hFn) => {
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-0.62, hFn(-0.62, 1.32), 1.32),
          new THREE.Vector3(0.45, hFn(0.45, 1.05), 1.05),
          new THREE.Vector3(-0.35, hFn(-0.35, 0.58), 0.58),
          new THREE.Vector3(0.55, hFn(0.55, 0.18), 0.18),
          new THREE.Vector3(-0.28, hFn(-0.28, -0.25), -0.25),
          new THREE.Vector3(0.68, hFn(0.68, -0.78), -0.78),
          new THREE.Vector3(1.1, hFn(1.1, -1.12), -1.12),
        ],
        0.115,
        '#b8a382',
        localGeometries,
        localMaterials
      );
      const tireM = trackMat(new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.9 }));
      const whiteRoof = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.5 })
      );
      const truckMats = ['#c94436', '#ebe9e1', '#d9d4c7'].map((color) =>
        trackMat(new THREE.MeshStandardMaterial({ color, roughness: 0.55 }))
      );
      [
        [0.21, 1],
        [0.41, -1],
        [0.61, 1],
        [0.8, -1],
      ].forEach(([ribbonT, dir], idx) => {
        const tm = truckMats[idx % truckMats.length];
        const car = makeSafariVehicle(
          shared,
          tm,
          tireM,
          whiteRoof,
          headlightMat,
          0,
          0,
          0,
          0,
          0.66,
          { ribbonIndex: 0, ribbonT, followTangent: true }
        );
        if (dir < 0) {
          car.rotateY(Math.PI);
        }
        root.add(car);
      });
      const stoneM = trackMat(new THREE.MeshStandardMaterial({ color: '#787166', roughness: 0.9 }));
      const roofM = trackMat(new THREE.MeshStandardMaterial({ color: '#465241', roughness: 0.85 }));
      root.add(
        makeGabledHouse(
          shared,
          stoneM,
          roofM,
          warmWindowMat,
          0.25,
          0.115,
          0.16,
          1.02,
          hFn(1.02, -0.95),
          -0.95,
          0.4,
          true
        )
      );

      // High-altitude escarpment basalt crags + waterfall gully ribbon + alpine shrubs
      const crags = [
        [-0.22, -0.88, 0.24, 0.34, 0.18],
        [0.45, -0.95, 0.26, 0.32, 0.2],
        [-0.95, -0.45, 0.2, 0.26, 0.18],
        [0.82, -0.25, 0.18, 0.22, 0.16],
        [-0.75, 0.65, 0.14, 0.15, 0.14],
        [0.78, 0.72, 0.15, 0.16, 0.14],
      ].map(([rx, rz, sx, sy, sz], i) => ({
        x: rx,
        y: hFn(rx, rz) + sy * 0.25,
        z: rz,
        sx,
        sy,
        sz,
        ry: i * 1.1,
        color: '#52534d',
      }));
      addInstancedRocks(root, shared, crags, localMaterials);

      const shrubs: TreePlacement[] = [];
      for (let i = 0; i < 24; i++) {
        const rx = -1.25 + hashSeed(i, 91) * 2.5;
        const rz = -0.3 + hashSeed(i, 92) * 1.5;
        const ry = hFn(rx, rz);
        if (Math.abs(rx) > 0.65) {
          shrubs.push({ x: rx, y: ry, z: rz, scale: 0.044, color: '#416b26', style: 'bush' });
        }
      }
      addInstancedTrees(root, shared, shrubs, localMaterials);

      const fallM = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#e5f8ff',
          transparent: true,
          opacity: 0.84,
          roughness: 0.3,
        })
      );
      const stream = new THREE.Mesh(shared.boxGeo, fallM);
      stream.scale.set(0.055, 0.72, 0.055);
      stream.position.set(-0.74, 1.32, 0.32);
      stream.rotation.x = 0.52;
      root.add(stream);
      addLocalMistPlume(0.1, 2.32, -0.65, 2.1, 0.6, '#eff6fc', 0.45, -0.42, 0.55);
    });
  } else if (name === 'Groot Constantia') {
    const heightAt = (x: number, z: number) => {
      const mtn = smoothstep(-0.15, -1.35, z) * smoothstep(-0.35, 1.15, x) * 1.12;
      const pondDip =
        Math.exp(-Math.pow((x - 0.18) * 3.2, 2) - Math.pow((z - 0.35) * 3.2, 2)) * 0.32;
      return 0.92 + mtn - pondDip + fbm2(x * 2, z * 2) * 0.07;
    };
    terrainCfg = {
      strataTopColor: '#9b744d',
      strataBottomColor: '#4c4036',
      heightAt,
      waterLevel: 0.78,
      waterMask: (x, z, h) => x > -0.25 && x < 0.65 && z > -0.05 && z < 0.78 && h < 0.78,
      waterPalette: riverWater,
      topColorAt: (_x, _z, h, slope, out) => {
        if (h < 0.8) out.set('#6d7f5e');
        else if (slope > 0.4) out.set('#7c7974');
        else out.set('#5a8433');
      },
    };
    maxTopY = 2.15;
    postDecorators.push((hFn) => {
      const whiteM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.84 })
      );
      const thatchM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#3b3733', roughness: 0.92 })
      );
      const hy = hFn(-0.62, -0.28);
      root.add(
        makeGabledHouse(
          shared,
          whiteM,
          thatchM,
          warmWindowMat,
          0.44,
          0.16,
          0.22,
          -0.62,
          hy,
          -0.28,
          0.75,
          true
        ),
        makeGabledHouse(
          shared,
          whiteM,
          thatchM,
          warmWindowMat,
          0.2,
          0.12,
          0.14,
          -0.95,
          hFn(-0.95, 0.05),
          0.05,
          0.75
        )
      );
      // Curved Cape Dutch central front gable crest
      const gable = new THREE.Mesh(shared.cylinderGeo, whiteM);
      gable.scale.set(0.06, 0.08, 0.025);
      gable.rotation.z = Math.PI * 0.5;
      gable.position.set(-0.56, hy + 0.22, -0.22);
      gable.rotation.y = 0.75;
      root.add(gable);

      // Vineyard trellis rows + miniature vineyard tractor
      const vineMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#4f7a26', roughness: 0.88 })
      );
      for (let r = 0; r < 7; r++) {
        const vx = -0.62 + r * 0.15;
        const vz = 0.72 + (r % 2) * 0.04;
        const vy = hFn(vx, vz);
        const row = new THREE.Mesh(shared.boxGeo, vineMat);
        row.scale.set(0.048, 0.048, 0.76);
        row.position.set(vx, vy + 0.03, vz);
        row.rotation.y = 0.72;
        row.castShadow = true;
        root.add(row);
      }

      const tractorM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#2b6e35', roughness: 0.55 })
      );
      const tireM = trackMat(new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.9 }));
      root.add(
        makeSafariVehicle(
          shared,
          tractorM,
          tireM,
          tractorM,
          headlightMat,
          -0.88,
          hFn(-0.88, 0.22),
          0.22,
          0.72,
          0.68
        )
      );

      // Gravel estate driveway curving around manor house and farm dam
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.02, hFn(-1.02, 0.02), 0.02),
          new THREE.Vector3(-0.46, hFn(-0.46, -0.06), -0.06),
          new THREE.Vector3(-0.08, hFn(-0.08, 0.14), 0.14),
          new THREE.Vector3(0.45, hFn(0.45, 0.85), 0.85),
        ],
        0.095,
        '#cbb894',
        localGeometries,
        localMaterials
      );

      // Constantiaberg granite/sandstone peak crags + mountain fynbos slopes
      const peakRocks = [
        [0.82, -0.98, 0.24],
        [1.06, -0.82, 0.22],
        [0.92, -1.16, 0.2],
        [1.18, -0.58, 0.18],
        [0.56, -1.1, 0.19],
        [1.14, -1.04, 0.23],
        [0.68, -0.78, 0.15],
      ].map(([rx, rz, rs], i) => ({
        x: rx,
        y: hFn(rx, rz) + rs * 0.22,
        z: rz,
        sx: rs * 1.15,
        sy: rs * 1.18,
        sz: rs * 0.95,
        ry: i * 0.95,
        color: i % 2 === 0 ? '#7c766d' : '#6c665e',
      }));
      addInstancedRocks(root, shared, peakRocks, localMaterials);

      const constantiaTrees: TreePlacement[] = [
        {
          x: -1.12,
          y: hFn(-1.12, -0.55),
          z: -0.55,
          scale: 0.145,
          color: '#325d21',
          style: 'oak',
        },
        { x: -0.85, y: hFn(-0.85, -0.82), z: -0.82, scale: 0.14, color: '#396926', style: 'oak' },
        {
          x: -0.38,
          y: hFn(-0.38, -0.78),
          z: -0.78,
          scale: 0.135,
          color: '#2e571e',
          style: 'oak',
        },
        {
          x: -1.18,
          y: hFn(-1.18, -0.18),
          z: -0.18,
          scale: 0.125,
          color: '#396926',
          style: 'oak',
        },
        { x: 0.38, y: hFn(0.38, 1.05), z: 1.05, scale: 0.065, color: '#45752a', style: 'bush' },
        { x: 0.65, y: hFn(0.65, 0.92), z: 0.92, scale: 0.072, color: '#45752a', style: 'bush' },
      ];
      for (let i = 0; i < 20; i++) {
        const rx = 0.15 + hashSeed(i, 91) * 1.18;
        const rz = -1.15 + hashSeed(i, 92) * 1.35;
        const ry = hFn(rx, rz);
        if (ry > 0.95 && ry < 1.85) {
          constantiaTrees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.052 + hashSeed(i, 93) * 0.032,
            color: i % 2 === 0 ? '#3f6b25' : '#527d32',
            style: i % 5 === 0 ? 'oak' : 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, constantiaTrees, localMaterials);
    });
  } else if (name === 'Cape Point Lighthouse') {
    const heightAt = (x: number, z: number) => {
      const pen = smoothstep(0.6, -1.15, x + z * 0.28);
      const peak =
        Math.exp(-Math.pow((x + 0.35) * 1.35, 2) - Math.pow((z + 0.78) * 1.45, 2)) * 1.18;
      const cove = Math.exp(-Math.pow((x - 0.18) * 2.4, 2) - Math.pow((z - 0.22) * 2.2, 2)) * 0.28;
      return 0.42 + pen * 0.64 + peak - cove + fbm2(x * 2.5, z * 2.5) * 0.1;
    };
    terrainCfg = {
      strataTopColor: '#b39567',
      strataBottomColor: '#564c40',
      heightAt,
      waterLevel: 0.82,
      waterPalette: oceanWater,
      shoreSand: '#e4cfa4',
      topColorAt: (_x, _z, h, slope, out) => {
        if (h < 0.84) out.set('#968569');
        else if (h < 0.9 && slope < 0.22) out.set('#ebdcb8');
        else if (slope > 0.42) out.set('#8f7b60');
        else out.set('#4c6b2d');
      },
    };
    maxTopY = 2.35;
    postDecorators.push((hFn) => {
      const whiteM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f3f2ed', roughness: 0.75 })
      );
      const redM = trackMat(new THREE.MeshStandardMaterial({ color: '#cc3b2b', roughness: 0.6 }));
      const darkTrimM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#2b3038', roughness: 0.65 })
      );
      const ly = hFn(-0.34, -0.78);
      const tower = new THREE.Mesh(shared.cylinderGeo, whiteM);
      tower.scale.set(0.058, 0.25, 0.058);
      tower.position.set(-0.34, ly + 0.125, -0.78);
      tower.castShadow = true;
      const gallery = new THREE.Mesh(shared.cylinderGeo, darkTrimM);
      gallery.scale.set(0.082, 0.018, 0.082);
      gallery.position.set(-0.34, ly + 0.225, -0.78);
      const cap = new THREE.Mesh(shared.coneGeo, redM);
      cap.scale.set(0.072, 0.06, 0.072);
      cap.position.set(-0.34, ly + 0.285, -0.78);
      const lantern = new THREE.Mesh(shared.sphereGeo, trackGlowMat('#ffe58c', '#ffb63b', 1.35));
      lantern.scale.setScalar(0.044);
      lantern.position.set(-0.34, ly + 0.25, -0.78);
      root.add(tower, gallery, cap, lantern);

      // Rotating lighthouse beam kept cleanly horizontal inside pivot group
      const beamMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: '#ffe594',
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const beamPivot = new THREE.Group();
      beamPivot.position.set(-0.34, ly + 0.25, -0.78);
      const beam = new THREE.Mesh(shared.coneGeo, beamMat);
      beam.scale.set(0.24, 1.32, 0.24);
      beam.rotation.z = Math.PI * 0.5;
      beam.position.x = 0.68;
      beamPivot.add(beam);
      root.add(beamPivot);

      // Keeper cottage + upper cliff lookout deck + coastal granite boulders
      root.add(
        makeGabledHouse(
          shared,
          whiteM,
          darkTrimM,
          warmWindowMat,
          0.16,
          0.085,
          0.11,
          -0.58,
          hFn(-0.58, -0.58),
          -0.58,
          0.45
        )
      );
      const cliffRocks = [
        [0.42, 0.65, 0.16],
        [0.12, 0.85, 0.18],
        [-0.08, 0.25, 0.14],
        [-0.78, 0.12, 0.15],
      ].map(([rx, rz, rs], i) => ({
        x: rx,
        y: Math.max(0.76, hFn(rx, rz)) + rs * 0.2,
        z: rz,
        sx: rs * 1.2,
        sy: rs * 0.85,
        sz: rs,
        ry: i * 1.1,
        color: '#8e7c62',
      }));
      addInstancedRocks(root, shared, cliffRocks, localMaterials);

      // Flying Dutchman funicular rail along the dry peninsula ridge + lower station + red tram
      const stationY = hFn(-0.02, -0.34);
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-0.3, ly + 0.04, -0.72),
          new THREE.Vector3(-0.16, hFn(-0.16, -0.53) + 0.035, -0.53),
          new THREE.Vector3(-0.02, stationY + 0.03, -0.34),
        ],
        0.048,
        '#3b3d42',
        localGeometries,
        localMaterials
      );
      const funStation = new THREE.Mesh(shared.boxGeo, darkTrimM);
      funStation.scale.set(0.11, 0.06, 0.09);
      funStation.position.set(-0.02, stationY + 0.03, -0.34);
      funStation.rotation.y = 0.64;

      const creamM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f3efe4', roughness: 0.48 })
      );
      const tram = new THREE.Group();
      tram.name = 'slice:funicular-tram';
      const bogie = new THREE.Mesh(shared.boxGeo, darkTrimM);
      bogie.scale.set(0.044, 0.011, 0.084);
      bogie.position.set(0, 0.0055, 0);
      const lowerHull = new THREE.Mesh(shared.boxGeo, redM);
      lowerHull.scale.set(0.054, 0.018, 0.094);
      lowerHull.position.set(0, 0.02, 0);
      lowerHull.castShadow = true;
      const bumper = new THREE.Mesh(shared.boxGeo, darkTrimM);
      bumper.scale.set(0.056, 0.007, 0.098);
      bumper.position.set(0, 0.012, 0);
      const cabinGlass = new THREE.Mesh(shared.boxGeo, shared.vehGlassMat);
      cabinGlass.scale.set(0.05, 0.017, 0.082);
      cabinGlass.position.set(0, 0.036, 0);
      const tramRoof = new THREE.Mesh(shared.boxGeo, creamM);
      tramRoof.scale.set(0.052, 0.007, 0.088);
      tramRoof.position.set(0, 0.047, 0);
      const crest = new THREE.Mesh(shared.boxGeo, darkTrimM);
      crest.scale.set(0.026, 0.005, 0.054);
      crest.position.set(0, 0.052, 0);
      tram.add(bogie, bumper, lowerHull, cabinGlass, tramRoof, crest);
      for (const side of [-1, 1] as const) {
        for (const bz of [-0.028, 0.028]) {
          const bogieWheel = new THREE.Mesh(shared.cylinderGeo, darkTrimM);
          bogieWheel.rotation.z = Math.PI * 0.5;
          bogieWheel.scale.set(0.0075, 0.006, 0.0075);
          bogieWheel.position.set(side * 0.022, 0.0075, bz);
          tram.add(bogieWheel);
        }
      }
      for (const lz of [-0.048, 0.048]) {
        const noseLamp = new THREE.Mesh(shared.boxGeo, headlightMat);
        noseLamp.scale.set(0.024, 0.007, 0.005);
        noseLamp.position.set(0, 0.022, lz);
        tram.add(noseLamp);
      }
      poseSliceObjectOnSurface(tram, -0.16, hFn(-0.16, -0.53), -0.53, 0.64, {
        ribbonIndex: 0,
        ribbonT: 0.52,
        followTangent: true,
      });
      root.add(funStation, tram);

      const trees: TreePlacement[] = [];
      for (let i = 0; i < 34; i++) {
        const rx = -1.3 + hashSeed(i, 21) * 2.4;
        const rz = -1.3 + hashSeed(i, 22) * 2.2;
        const ry = hFn(rx, rz);
        if (ry > 0.96) {
          trees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.044,
            color: i % 2 === 0 ? '#456327' : '#567832',
            style: 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, trees, localMaterials);

      // Cape Point windswept Atlantic mist around cliff toe
      addLocalMistPlume(0.1, 1.05, 0.1, 1.6, 0.45, '#e8f4fc', 0.3, -0.28, 0.5);

      sliceTicks.push((t, lit) => {
        beamPivot.rotation.y = t * 0.95;
        beamMat.opacity = 0.07 + lit * 0.38;
      });
    });
  } else if (name === 'Augrabies Falls') {
    const heightAt = (x: number, z: number) => {
      const riverX = Math.sin(z * 1.4) * 0.16;
      const inGorge = Math.exp(-Math.pow((x - riverX) * 3.1, 2));
      const upperDrop = smoothstep(-0.18, 0.22, z);
      const floor = 0.95 - inGorge * (0.42 + upperDrop * 0.45);
      return floor + (1 - inGorge) * 0.42 + fbm2(x * 3.2, z * 3.2) * 0.14;
    };
    terrainCfg = {
      strataTopColor: '#c97e4f',
      strataBottomColor: '#694a3b',
      heightAt,
      waterLevel: 0.64,
      waterMask: (x, z, h) => z > -0.05 && Math.abs(x) < 0.62 && h < 0.64,
      waterPalette: riverWater,
      topColorAt: (x, z, h, slope, out) => {
        if (h < 0.66 && z > 0) out.set('#6e685f');
        else if (slope > 0.35) out.set('#b86d42');
        else out.set('#cf9c69').lerp(cScratch.set('#9f6742'), fbm2(x * 3.2, z * 3.2) * 0.45);
      },
    };
    maxTopY = 1.8;
    postDecorators.push((hFn) => {
      const fallMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#e5f9ff',
          emissive: '#89c4d6',
          emissiveIntensity: 0.25,
          roughness: 0.24,
          transparent: true,
          opacity: 0.92,
        })
      );
      const foamMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f2fbff',
          roughness: 0.45,
          transparent: true,
          opacity: 0.88,
        })
      );
      const upperStream = new THREE.Mesh(shared.boxGeo, fallMat);
      upperStream.scale.set(0.38, 0.04, 1.38);
      upperStream.position.set(0.06, 0.98, -0.72);
      const mainCascade = new THREE.Mesh(shared.boxGeo, fallMat);
      mainCascade.scale.set(0.28, 0.48, 0.12);
      mainCascade.position.set(0.04, 0.78, -0.02);
      mainCascade.rotation.x = 0.26;
      const sideCascade = new THREE.Mesh(shared.boxGeo, fallMat);
      sideCascade.scale.set(0.11, 0.44, 0.09);
      sideCascade.position.set(-0.2, 0.8, 0.08);
      sideCascade.rotation.x = 0.3;
      const foamPool = new THREE.Mesh(shared.cylinderGeo, foamMat);
      foamPool.scale.set(0.26, 0.03, 0.22);
      foamPool.position.set(0.04, 0.65, 0.16);
      root.add(upperStream, mainCascade, sideCascade, foamPool);

      // Sculpted rust-granite gorge boulders & Moon Rock dome slabs
      const graniteRocks: Array<{
        x: number;
        y: number;
        z: number;
        sx: number;
        sy: number;
        sz: number;
        ry: number;
        color: string;
      }> = [];
      [
        [-0.58, -0.68, 0.22],
        [-0.86, 0.18, 0.25],
        [-0.48, 0.56, 0.18],
        [0.54, -0.45, 0.24],
        [0.82, 0.48, 0.22],
        [0.44, 0.82, 0.17],
        [-0.95, 0.88, 0.2],
        [0.98, -0.95, 0.21],
      ].forEach(([rx, rz, rs], idx) => {
        graniteRocks.push({
          x: rx,
          y: hFn(rx, rz) + rs * 0.28,
          z: rz,
          sx: rs * 1.35,
          sy: rs * 0.82,
          sz: rs * 1.15,
          ry: idx * 0.9,
          color: idx % 2 === 0 ? '#be7c50' : '#a66842',
        });
      });
      addInstancedRocks(root, shared, graniteRocks, localMaterials);

      // Elevated timber gorge walkway + viewing platform rail
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.05, hFn(-1.05, -0.35) + 0.04, -0.35),
          new THREE.Vector3(-0.62, hFn(-0.62, -0.1) + 0.04, -0.1),
          new THREE.Vector3(-0.52, hFn(-0.52, 0.36) + 0.04, 0.36),
          new THREE.Vector3(-0.88, hFn(-0.88, 0.92) + 0.04, 0.92),
        ],
        0.09,
        '#7d5d3b',
        localGeometries,
        localMaterials
      );
      const woodM = trackMat(new THREE.MeshStandardMaterial({ color: '#7a5c3c', roughness: 0.85 }));
      const deck = new THREE.Mesh(shared.boxGeo, woodM);
      deck.scale.set(0.24, 0.036, 0.2);
      deck.position.set(-0.5, hFn(-0.5, 0.25) + 0.045, 0.25);
      const rail = new THREE.Mesh(shared.boxGeo, woodM);
      rail.scale.set(0.02, 0.06, 0.2);
      rail.position.set(-0.39, hFn(-0.5, 0.25) + 0.08, 0.25);
      root.add(deck, rail);

      addInstancedTrees(
        root,
        shared,
        [
          {
            x: -1.08,
            y: hFn(-1.08, -0.75),
            z: -0.75,
            scale: 0.09,
            color: '#6e8a33',
            style: 'quiver',
          },
          {
            x: -0.85,
            y: hFn(-0.85, -1.05),
            z: -1.05,
            scale: 0.085,
            color: '#6e8a33',
            style: 'quiver',
          },
          { x: 1.06, y: hFn(1.06, -0.8), z: -0.8, scale: 0.092, color: '#789638', style: 'quiver' },
          { x: 1.15, y: hFn(1.15, -0.3), z: -0.3, scale: 0.085, color: '#6e8a33', style: 'quiver' },
          { x: -1.16, y: hFn(-1.16, 0.55), z: 0.55, scale: 0.062, color: '#5c782d', style: 'bush' },
          { x: 1.05, y: hFn(1.05, 0.82), z: 0.82, scale: 0.065, color: '#5c782d', style: 'bush' },
          { x: 0.78, y: hFn(0.78, -1.02), z: -1.02, scale: 0.06, color: '#668232', style: 'bush' },
        ],
        localMaterials
      );

      // Rising plunge-pool canyon waterfall mist plumes
      addLocalMistPlume(0.06, 0.96, 0.26, 1.1, 0.72, '#eefaff', 0.55, -0.22, 0.55);
      addLocalMistPlume(-0.08, 1.15, 0.45, 0.95, 0.58, '#eefaff', 0.42, -0.32, 0.35);
    });
  } else if (name === 'Golden Gate Highlands') {
    const heightAt = (x: number, z: number) => {
      const terrace = smoothstep(0.6, -1.2, x) * 0.56;
      return 0.86 + terrace + fbm2(x * 2.5, z * 2.5) * 0.14;
    };
    terrainCfg = {
      strataTopColor: '#c98849',
      strataBottomColor: '#694e38',
      heightAt,
      topColorAt: (_x, _z, _h, slope, out) => {
        if (slope > 0.35) out.set('#b86f39');
        else out.set('#89944a').lerp(cScratch.set('#c4aa6a'), 0.42);
      },
    };
    maxTopY = 2.45;
    postDecorators.push((hFn) => {
      // Sculpted Brandwag sandstone buttress cliffs (multi-part tapered rocks, not plain cylinders)
      const rockCols = ['#cc7b3d', '#b56331', '#df9b55'];
      const cragRocks: Array<{
        x: number;
        y: number;
        z: number;
        sx: number;
        sy: number;
        sz: number;
        ry: number;
        color: string;
      }> = [];
      [
        [-0.12, -0.58, 0.34, 0.62, 0.28],
        [-0.08, -0.58, 0.24, 0.98, 0.22],
        [0.36, -0.45, 0.28, 0.78, 0.24],
        [-0.45, -0.28, 0.24, 0.68, 0.2],
        [0.62, 0.05, 0.2, 0.54, 0.18],
        [-0.62, 0.55, 0.18, 0.44, 0.16],
        [0.14, -0.68, 0.22, 0.5, 0.2],
      ].forEach(([sx, sz, w, h, d], idx) => {
        const sy = hFn(sx, sz);
        cragRocks.push({
          x: sx,
          y: sy + h * 0.42,
          z: sz,
          sx: w,
          sy: h * 0.58,
          sz: d,
          ry: idx * 0.7,
          color: rockCols[idx % rockCols.length],
        });
      });
      addInstancedRocks(root, shared, cragRocks, localMaterials);

      // Winding Golden Gate pass road + red SUV + wooden cliffside lookout
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.35, hFn(-1.35, 0.85), 0.85),
          new THREE.Vector3(-0.32, hFn(-0.32, 0.55), 0.55),
          new THREE.Vector3(0.55, hFn(0.55, 0.88), 0.88),
          new THREE.Vector3(1.38, hFn(1.38, 0.68), 0.68),
        ],
        0.13,
        '#756c60',
        localGeometries,
        localMaterials
      );
      const suvM = trackMat(new THREE.MeshStandardMaterial({ color: '#c44b38', roughness: 0.45 }));
      const roofM = trackMat(new THREE.MeshStandardMaterial({ color: '#edeae0', roughness: 0.55 }));
      const tireM = trackMat(new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.9 }));
      root.add(
        makeSafariVehicle(
          shared,
          suvM,
          tireM,
          roofM,
          headlightMat,
          0.12,
          hFn(0.12, 0.72),
          0.72,
          1.2,
          0.72,
          { snapToRoad: true, followTangent: true }
        )
      );

      const deck = new THREE.Mesh(
        shared.boxGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#8f7254', roughness: 0.86 }))
      );
      deck.scale.set(0.3, 0.05, 0.22);
      deck.position.set(-0.36, hFn(-0.36, 0.08) + 0.14, 0.08);
      root.add(deck);

      addInstancedTrees(
        root,
        shared,
        [
          { x: -0.95, y: hFn(-0.95, 0.32), z: 0.32, scale: 0.058, color: '#4c752a', style: 'bush' },
          { x: 0.95, y: hFn(0.95, 0.35), z: 0.35, scale: 0.055, color: '#567d2e', style: 'bush' },
          {
            x: -1.08,
            y: hFn(-1.08, -0.55),
            z: -0.55,
            scale: 0.06,
            color: '#456b26',
            style: 'bush',
          },
        ],
        localMaterials
      );
      addLocalMistPlume(0.15, 2.2, -0.35, 1.8, 0.5, '#f2e8d8', 0.25, -0.4, 0.6);
    });
  } else if (name === 'Boulders Beach') {
    const heightAt = (x: number, z: number) => {
      const beachSlope = smoothstep(-0.7, 0.8, x + z * 0.2);
      const bushBank = smoothstep(-0.15, -1.15, x) * 0.56;
      return 0.48 + (1 - beachSlope) * 0.46 + bushBank + fbm2(x * 2, z * 2) * 0.06;
    };
    terrainCfg = {
      strataTopColor: '#c9b795',
      strataBottomColor: '#5c554c',
      heightAt,
      waterLevel: 0.84,
      waterPalette: oceanWater,
      shoreSand: '#f2dfb6',
      topColorAt: (x, _z, h, _slope, out) => {
        if (x < -0.42) out.set('#4c752b');
        else if (h < 0.86) out.set('#969d8a');
        else out.set('#ede1c3');
      },
    };
    maxTopY = 1.65;
    postDecorators.push((hFn) => {
      const rocks: Array<{
        x: number;
        y: number;
        z: number;
        sx: number;
        sy: number;
        sz: number;
        ry: number;
        color: string;
      }> = [];
      [
        [0.42, -0.55, 0.28],
        [0.08, -0.78, 0.22],
        [0.75, -0.15, 0.34],
        [0.92, 0.22, 0.2],
        [-0.08, 0.88, 0.24],
        [-0.36, 0.72, 0.16],
        [0.54, -0.32, 0.19],
      ].forEach(([rx, rz, rs], idx) => {
        rocks.push({
          x: rx,
          y: hFn(rx, rz) + rs * 0.45,
          z: rz,
          sx: rs * 1.15,
          sy: rs * 0.88,
          sz: rs,
          ry: idx * 0.9,
          color: '#d4cab6',
        });
      });
      for (let i = 0; i < 12; i++) {
        const ang = i * 2.399;
        const rad = 0.34 + (i % 5) * 0.17;
        const rx = Math.cos(ang) * rad + 0.2;
        const rz = Math.sin(ang) * rad + 0.1;
        const rs = 0.11 + hashSeed(i, 91) * 0.2;
        rocks.push({
          x: rx,
          y: hFn(rx, rz) + rs * 0.45,
          z: rz,
          sx: rs * 1.2,
          sy: rs * 0.82,
          sz: rs,
          ry: hashSeed(i, 92) * Math.PI * 2,
          color: i % 3 === 0 ? '#c4b9a3' : '#ddd1ba',
        });
      }
      addInstancedRocks(root, shared, rocks, localMaterials);

      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.12, hFn(-1.12, 0.95) + 0.04, 0.95),
          new THREE.Vector3(-0.72, hFn(-0.72, 0.2) + 0.04, 0.2),
          new THREE.Vector3(-0.62, hFn(-0.62, -0.72) + 0.04, -0.72),
        ],
        0.09,
        '#8f6d4a',
        localGeometries,
        localMaterials
      );

      // Sculpted articulated African penguins grounded along boulder shore
      const slicePenguins = (
        [
          [-0.08, 0.05],
          [0.06, -0.12],
          [-0.18, 0.22],
          [0.14, 0.16],
          [-0.04, 0.38],
          [0.24, 0.36],
          [0.08, 0.56],
          [-0.22, 0.46],
        ] as const
      ).map(([px, pz], idx) => {
        const pg = buildHeroPenguin(
          root,
          px,
          Math.max(0.84, hFn(px, pz)) - 0.003,
          pz,
          0.42,
          ((idx * 1.45) % 6.28) - 1.2
        );
        pg.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry) localGeometries.push(o.geometry);
        });
        return pg;
      });
      sliceTicks.push((t) => {
        slicePenguins.forEach((pg, i) => {
          pg.userData.animate?.(t * 0.85 + i * 1.1, false);
        });
      });

      addInstancedTrees(
        root,
        shared,
        [
          {
            x: -1.06,
            y: hFn(-1.06, -0.55),
            z: -0.55,
            scale: 0.075,
            color: '#456f28',
            style: 'bush',
          },
          { x: -1.12, y: hFn(-1.12, 0.1), z: 0.1, scale: 0.082, color: '#4f7c2e', style: 'bush' },
          { x: -1.02, y: hFn(-1.02, 0.68), z: 0.68, scale: 0.072, color: '#456f28', style: 'bush' },
        ],
        localMaterials
      );
    });
  } else if (name === 'Robben Island') {
    const heightAt = (x: number, z: number) => {
      const r = Math.hypot(x * 1.05, z * 1.08);
      const island = 1 - smoothstep(0.68, 1.18, r);
      const quarryDip =
        Math.exp(-Math.pow((x - 0.36) * 3.8, 2) - Math.pow((z + 0.25) * 3.8, 2)) * 0.18;
      return 0.48 + island * 0.48 - quarryDip + fbm2(x * 3, z * 3) * 0.05;
    };
    terrainCfg = {
      strataTopColor: '#b7a98c',
      strataBottomColor: '#565249',
      heightAt,
      waterLevel: 0.78,
      waterPalette: oceanWater,
      shoreSand: '#efdcb2',
      topColorAt: (x, z, h, _slope, out) => {
        if (h < 0.79) out.set('#6e7c75');
        else if (Math.hypot(x - 0.36, z + 0.25) < 0.34) out.set('#ede4cf');
        else out.set('#65783a');
      },
    };
    maxTopY = 1.65;
    postDecorators.push((hFn) => {
      const stoneM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#9a968e', roughness: 0.88 })
      );
      [
        [-0.05, 0.08, 0.44, 0.08],
        [-0.05, 0.44, 0.44, 0.08],
        [-0.24, 0.26, 0.08, 0.36],
        [0.14, 0.26, 0.08, 0.36],
      ].forEach(([wx, wz, sw, sd]) => {
        const wall = new THREE.Mesh(shared.boxGeo, stoneM);
        wall.scale.set(sw, 0.085, sd);
        wall.position.set(wx, hFn(wx, wz) + 0.042, wz);
        wall.castShadow = true;
        root.add(wall);
      });

      const ly = hFn(-0.46, -0.42);
      const lhBase = new THREE.Mesh(
        shared.cylinderGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#f2f1ec', roughness: 0.75 }))
      );
      lhBase.scale.set(0.045, 0.24, 0.045);
      lhBase.position.set(-0.46, ly + 0.12, -0.42);
      const band = new THREE.Mesh(
        shared.cylinderGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#c4372d', roughness: 0.7 }))
      );
      band.scale.set(0.048, 0.07, 0.048);
      band.position.set(-0.46, ly + 0.14, -0.42);
      const lantern = new THREE.Mesh(shared.sphereGeo, warmWindowMat);
      lantern.scale.setScalar(0.032);
      lantern.position.set(-0.46, ly + 0.25, -0.42);
      root.add(lhBase, band, lantern);

      const jetty = new THREE.Mesh(shared.boxGeo, stoneM);
      jetty.scale.set(0.45, 0.04, 0.06);
      jetty.position.set(1.02, 0.8, 0.25);
      root.add(jetty);
      const ferry = new THREE.Group();
      ferry.name = 'slice:harbour-ferry';
      const ferryWhite = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f4f2ec', roughness: 0.44 })
      );
      const ferryNavy = trackMat(
        new THREE.MeshStandardMaterial({ color: '#274d78', roughness: 0.52 })
      );
      const ferryFunnelM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#c44634', roughness: 0.55 })
      );
      const ferryHull = new THREE.Mesh(shared.boatHullGeo, ferryNavy);
      ferryHull.scale.set(0.092, 0.1, 0.165);
      ferryHull.castShadow = true;
      const ferryDeck = new THREE.Mesh(shared.boxGeo, ferryWhite);
      ferryDeck.scale.set(0.056, 0.024, 0.086);
      ferryDeck.position.set(0, 0.026, -0.012);
      const ferryBridge = new THREE.Mesh(shared.boxGeo, shared.vehGlassMat);
      ferryBridge.scale.set(0.044, 0.014, 0.034);
      ferryBridge.position.set(0, 0.042, 0.004);
      const ferryFunnel = new THREE.Mesh(shared.cylinderGeo, ferryFunnelM);
      ferryFunnel.scale.set(0.008, 0.024, 0.008);
      ferryFunnel.position.set(0, 0.046, -0.034);
      ferry.add(ferryHull, ferryDeck, ferryBridge, ferryFunnel);
      ferry.position.set(1.18, 0.795, 0.52);
      root.add(ferry);

      const islandTrees: TreePlacement[] = [];
      for (let i = 0; i < 96; i++) {
        const ang = i * 2.399;
        const rad = 0.16 + Math.sqrt(i / 96) * 0.74 + (noise2(i * 3.7, i * 1.9) - 0.5) * 0.12;
        const tx = Math.cos(ang) * rad;
        const tz = Math.sin(ang) * rad;
        const ty = hFn(tx, tz);
        if (ty > 0.7 && fbm2(tx * 7, tz * 7) > 0.42) {
          const shade = noise2(i * 5.1, i * 2.3);
          islandTrees.push({
            x: tx,
            y: ty,
            z: tz,
            scale: 0.05 + shade * 0.025,
            color: shade > 0.55 ? '#244d23' : shade > 0.3 ? '#2f6229' : '#3c7130',
            style: 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, islandTrees, localMaterials);

      sliceTicks.push((t) => {
        const vx = 0.12 * 0.7 * Math.cos(t * 0.7);
        const vz = -0.1 * 0.7 * Math.sin(t * 0.7);
        ferry.position.x = 1.18 + Math.sin(t * 0.7) * 0.12;
        ferry.position.y = 0.795 + Math.sin(t * 2.2) * 0.003;
        ferry.position.z = 0.52 + Math.cos(t * 0.7) * 0.1;
        ferry.rotation.y = Math.atan2(vx, vz);
        ferry.rotation.z = Math.sin(t * 1.8) * 0.03;
      });
    });
  } else if (name === 'The Big Hole') {
    const heightAt = (x: number, z: number) => {
      const r = Math.hypot(x * 1.04, z * 1.04);
      const pit = (1 - smoothstep(0.32, 0.96, r)) * 0.88;
      const stepRim = Math.round(pit * 5) / 5;
      return 1.28 - (pit * 0.65 + stepRim * 0.35) + fbm2(x * 3.5, z * 3.5) * 0.04;
    };
    terrainCfg = {
      strataTopColor: '#b55635',
      strataBottomColor: '#564d44',
      heightAt,
      waterLevel: 0.58,
      waterMask: (x, z, h) => Math.hypot(x, z) < 0.62 && h < 0.58,
      waterPalette: emeraldWater,
      topColorAt: (_x, _z, h, slope, out) => {
        if (h < 0.6) out.set('#22473f');
        else if (slope > 0.24) out.set('#5a5248');
        else out.set('#b2966d');
      },
    };
    maxTopY = 1.78;
    postDecorators.push((hFn) => {
      const steelM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#454a52', roughness: 0.42, metalness: 0.74 })
      );
      const ty = hFn(0.18, -1.08);
      // Converging 4-legged steel lattice winding headframe + cross-bracing + twin sheave wheels
      const legOffsets: Array<[number, number, number, number]> = [
        [-0.085, -0.065, -0.19, 0.19],
        [0.085, -0.065, 0.19, 0.19],
        [-0.085, 0.065, -0.19, -0.19],
        [0.085, 0.065, 0.19, -0.19],
      ];
      legOffsets.forEach(([ox, oz, rz, rx]) => {
        const leg = new THREE.Mesh(shared.boxGeo, steelM);
        leg.scale.set(0.018, 0.42, 0.018);
        leg.position.set(0.18 + ox, ty + 0.19, -1.08 + oz);
        leg.rotation.set(rx, 0, rz);
        leg.castShadow = true;
        root.add(leg);
      });
      const brace = new THREE.Mesh(shared.boxGeo, steelM);
      brace.scale.set(0.15, 0.016, 0.12);
      brace.position.set(0.18, ty + 0.18, -1.08);
      const headDeck = new THREE.Mesh(shared.boxGeo, steelM);
      headDeck.scale.set(0.095, 0.028, 0.095);
      headDeck.position.set(0.18, ty + 0.37, -1.08);
      const wheelL = new THREE.Mesh(shared.cylinderGeo, steelM);
      wheelL.rotation.z = Math.PI * 0.5;
      wheelL.scale.set(0.056, 0.014, 0.056);
      wheelL.position.set(0.145, ty + 0.415, -1.08);
      const wheelR = wheelL.clone();
      wheelR.position.x = 0.215;
      root.add(brace, headDeck, wheelL, wheelR);

      // Cantilevered skywalk viewing platform with under-deck steel trusses & cyan glass balustrade
      const skywalk = new THREE.Mesh(shared.boxGeo, steelM);
      skywalk.scale.set(0.48, 0.026, 0.14);
      skywalk.position.set(0.72, 1.32, -0.45);
      skywalk.rotation.y = -0.68;
      const skyStrut = new THREE.Mesh(shared.boxGeo, steelM);
      skyStrut.scale.set(0.32, 0.022, 0.05);
      skyStrut.position.set(0.79, 1.24, -0.52);
      skyStrut.rotation.y = -0.68;
      skyStrut.rotation.z = 0.42;
      const railGlassM = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#a8e3ee',
          transparent: true,
          opacity: 0.48,
          roughness: 0.16,
        })
      );
      const skyRail = new THREE.Mesh(shared.boxGeo, railGlassM);
      skyRail.scale.set(0.48, 0.048, 0.145);
      skyRail.position.set(0.72, 1.355, -0.45);
      skyRail.rotation.y = -0.68;
      // Vertical hoist cable descending from headgear sheaves into pit rim
      const hoistWire = new THREE.Mesh(shared.cylinderGeo, steelM);
      hoistWire.scale.set(0.005, 0.72, 0.005);
      hoistWire.position.set(0.18, ty + 0.05, -1.0);
      root.add(skywalk, skyStrut, skyRail, hoistWire);

      // Kimberley dirt museum street + corrugated tin houses + hoist powerhouse + visitor hall
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.05, hFn(-1.05, -0.95), -0.95),
          new THREE.Vector3(-0.92, hFn(-0.92, 0.05), 0.05),
          new THREE.Vector3(-1.02, hFn(-1.02, 0.95), 0.95),
        ],
        0.13,
        '#8f6e49',
        localGeometries,
        localMaterials
      );
      const wallM = trackMat(new THREE.MeshStandardMaterial({ color: '#e3dcd0', roughness: 0.85 }));
      const tinM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8f4739', roughness: 0.72, metalness: 0.3 })
      );
      const museumRoofM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#45515c', roughness: 0.75, metalness: 0.25 })
      );
      [
        [-1.12, -0.62, 0.08],
        [-1.15, -0.2, 0.12],
        [-1.12, 0.24, 0.05],
        [-1.08, 0.66, -0.1],
      ].forEach(([hx, hz, rot]) => {
        root.add(
          makeGabledHouse(
            shared,
            wallM,
            tinM,
            warmWindowMat,
            0.165,
            0.09,
            0.12,
            hx,
            hFn(hx, hz),
            hz,
            rot,
            true
          )
        );
      });
      root.add(
        makeGabledHouse(
          shared,
          wallM,
          museumRoofM,
          warmWindowMat,
          0.16,
          0.085,
          0.12,
          0.44,
          hFn(0.44, -1.14),
          -1.14,
          0.08
        ),
        makeGabledHouse(
          shared,
          wallM,
          museumRoofM,
          warmWindowMat,
          0.26,
          0.1,
          0.16,
          1.08,
          hFn(1.08, -0.04),
          -0.04,
          -0.28,
          true
        )
      );

      // Stepped crater kimberlite rocks + clinging shrubs
      const pitRocks: Array<{
        x: number;
        y: number;
        z: number;
        sx: number;
        sy: number;
        sz: number;
        ry: number;
        color: string;
      }> = [];
      const pitTrees: TreePlacement[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const rad = 0.68 + (i % 3) * 0.16;
        const px = Math.cos(a) * rad;
        const pz = Math.sin(a) * rad;
        const py = hFn(px, pz);
        pitRocks.push({
          x: px,
          y: py + 0.03,
          z: pz,
          sx: 0.08,
          sy: 0.05,
          sz: 0.07,
          ry: a,
          color: '#6b6254',
        });
        if (i % 2 === 0) {
          pitTrees.push({
            x: px * 1.18,
            y: hFn(px * 1.18, pz * 1.18),
            z: pz * 1.18,
            scale: 0.042,
            color: '#4c752b',
            style: 'bush',
          });
        }
      }
      addInstancedRocks(root, shared, pitRocks, localMaterials);
      addInstancedTrees(root, shared, pitTrees, localMaterials);
    });
  } else if (name === 'Union Buildings') {
    const heightAt = (x: number, z: number) => {
      const upperTerrace = smoothstep(-0.08, -0.35, z) * 0.46;
      const midTerrace = smoothstep(0.45, 0.12, z) * 0.22;
      const lowTerrace = smoothstep(1.05, 0.72, z) * 0.16;
      const bowl = Math.exp(-Math.pow(x * 2.4, 2) - Math.pow((z - 0.15) * 3.2, 2)) * 0.14;
      const crestHill = smoothstep(-0.75, -1.35, z) * 0.35;
      return 0.78 + upperTerrace + midTerrace + lowTerrace + crestHill - bowl;
    };
    terrainCfg = {
      strataTopColor: '#9c4329',
      strataBottomColor: '#543528',
      heightAt,
      topColorAt: (x, z, _h, slope, out) => {
        if (Math.abs(z - 0.12) < 0.14 && Math.abs(x) < 0.38) out.set('#d4c29e');
        else if (slope > 0.35) out.set('#a38b67');
        else out.set('#5e8c30');
      },
    };
    maxTopY = 2.05;
    postDecorators.push((hFn) => {
      const sandstoneM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#d8be98', roughness: 0.78 })
      );
      const colonnadeShadeM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#473c32', roughness: 0.9 })
      );
      const tileRoofM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#be5b37', roughness: 0.74 })
      );
      const copperDomeM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#6b9a84', roughness: 0.44, metalness: 0.38 })
      );
      const poolWaterM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#2b9cb0', roughness: 0.22, metalness: 0.2 })
      );
      const baseZ = -0.58;
      const by = hFn(0, baseZ);

      // Baker semicircular colonnade with recessed window arches & classical columns
      const arcSegs = 8;
      for (let i = 0; i < arcSegs; i++) {
        const a = Math.PI * (0.15 + (i / (arcSegs - 1)) * 0.7);
        const cx = Math.cos(a) * 0.56;
        const cz = baseZ - Math.sin(a) * 0.28 + 0.1;
        const block = new THREE.Mesh(shared.boxGeo, sandstoneM);
        block.scale.set(0.18, 0.19, 0.14);
        block.position.set(cx, by + 0.095, cz);
        block.rotation.y = a - Math.PI * 0.5;
        block.castShadow = true;
        const archRecess = new THREE.Mesh(shared.boxGeo, colonnadeShadeM);
        archRecess.scale.set(0.13, 0.085, 0.146);
        archRecess.position.set(cx, by + 0.095, cz);
        archRecess.rotation.y = a - Math.PI * 0.5;
        const col = new THREE.Mesh(shared.cylinderGeo, sandstoneM);
        col.scale.set(0.014, 0.18, 0.014);
        col.position.set(cx, by + 0.095, cz + 0.072);
        const roof = new THREE.Mesh(shared.boxGeo, tileRoofM);
        roof.scale.set(0.19, 0.04, 0.15);
        roof.position.set(cx, by + 0.21, cz);
        roof.rotation.y = a - Math.PI * 0.5;
        root.add(block, archRecess, col, roof);
      }
      [
        [-0.78, -0.45],
        [0.78, -0.45],
      ].forEach(([wx, wz]) => {
        const wing = new THREE.Mesh(shared.boxGeo, sandstoneM);
        wing.scale.set(0.42, 0.22, 0.24);
        wing.position.set(wx, by + 0.11, wz);
        wing.castShadow = true;
        const wingWin = new THREE.Mesh(shared.boxGeo, warmWindowMat);
        wingWin.scale.set(0.34, 0.08, 0.25);
        wingWin.position.set(wx, by + 0.12, wz);
        const wRoof = new THREE.Mesh(shared.boxGeo, tileRoofM);
        wRoof.scale.set(0.44, 0.05, 0.26);
        wRoof.position.set(wx, by + 0.24, wz);
        root.add(wing, wingWin, wRoof);
      });
      [
        [-0.48, -0.56],
        [0.48, -0.56],
      ].forEach(([tx, tz]) => {
        const tower = new THREE.Mesh(shared.cylinderGeo, sandstoneM);
        tower.scale.set(0.075, 0.42, 0.075);
        tower.position.set(tx, by + 0.21, tz);
        tower.castShadow = true;
        const dome = new THREE.Mesh(shared.sphereGeo, copperDomeM);
        dome.scale.set(0.068, 0.085, 0.068);
        dome.position.set(tx, by + 0.44, tz);
        const lantern = new THREE.Mesh(shared.cylinderGeo, warmWindowMat);
        lantern.scale.set(0.05, 0.06, 0.05);
        lantern.position.set(tx, by + 0.38, tz);
        // Atlas bronze finial globe atop each cupola
        const finial = new THREE.Mesh(shared.sphereGeo, copperDomeM);
        finial.scale.set(0.02, 0.02, 0.02);
        finial.position.set(tx, by + 0.54, tz);
        root.add(tower, dome, lantern, finial);
      });

      // Stepped retaining stone terrace walls + grand staircase + reflecting lawn pool + rostrum plinth
      [
        [-0.12, 0.96],
        [0.32, 0.45],
      ].forEach(([tz, wallW]) => {
        const wall = new THREE.Mesh(shared.boxGeo, sandstoneM);
        wall.scale.set(wallW, 0.06, 0.05);
        wall.position.set(0, hFn(0, tz) + 0.02, tz);
        root.add(wall);
      });
      const stairs = new THREE.Mesh(shared.boxGeo, sandstoneM);
      stairs.scale.set(0.24, 0.04, 0.92);
      stairs.position.set(0, hFn(0, 0.48) + 0.03, 0.48);
      const poolRim = new THREE.Mesh(shared.cylinderGeo, sandstoneM);
      poolRim.scale.set(0.24, 0.025, 0.16);
      poolRim.position.set(0, hFn(0, 0.16) + 0.012, 0.16);
      const pool = new THREE.Mesh(shared.cylinderGeo, poolWaterM);
      pool.scale.set(0.21, 0.022, 0.13);
      pool.position.set(0, hFn(0, 0.16) + 0.022, 0.16);
      const rostrum = new THREE.Mesh(shared.cylinderGeo, sandstoneM);
      rostrum.scale.set(0.045, 0.08, 0.045);
      rostrum.position.set(0, hFn(0, -0.26) + 0.04, -0.26);
      root.add(stairs, poolRim, pool, rostrum);

      const jacs: TreePlacement[] = [];
      for (let i = 0; i < 9; i++) {
        const z = -0.82 + i * 0.24;
        jacs.push({
          x: -1.18,
          y: hFn(-1.18, z),
          z,
          scale: 0.088,
          color: i % 2 === 0 ? '#7f52c7' : '#9c72e0',
          style: 'jacaranda',
        });
        jacs.push({
          x: 1.18,
          y: hFn(1.18, z),
          z,
          scale: 0.088,
          color: i % 2 === 0 ? '#9c72e0' : '#8558cf',
          style: 'jacaranda',
        });
      }
      const jacarandaBlossoms = addInstancedTrees(root, shared, jacs, localMaterials);
      if (jacarandaBlossoms) {
        sliceTicks.push(() => {
          const blooming = isSpeciesBlooming(getSeasonMonth(), 'jacaranda');
          if (jacarandaBlossoms.visible !== blooming) jacarandaBlossoms.visible = blooming;
        });
      }
    });
  } else if (name === 'Drakensberg Amphitheatre') {
    const heightAt = (x: number, z: number) => {
      const valley = Math.exp(-Math.pow((x - 0.12) * 2.2, 2)) * smoothstep(-0.3, 1.3, z);
      const wallCurve = smoothstep(0.12, -0.78, z + Math.abs(x) * 0.22);
      return 0.72 + wallCurve * 1.28 - valley * 0.22 + fbm2(x * 3.1, z * 3.1) * 0.11;
    };
    terrainCfg = {
      strataTopColor: '#726a5b',
      strataBottomColor: '#48443d',
      heightAt,
      waterLevel: 0.65,
      waterMask: (x, z, h) => z > 0.25 && Math.abs(x - 0.12) < 0.35 && h < 0.65,
      waterPalette: riverWater,
      topColorAt: (_x, _z, h, slope, out) => {
        if (h < 0.67) out.set('#7a786e');
        else if (slope > 0.42) out.set('#554f45');
        else out.set('#52822d');
      },
    };
    maxTopY = 2.45;
    postDecorators.push(() => {
      const fallMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#e5f8ff',
          emissive: '#89cbe0',
          emissiveIntensity: 0.25,
          roughness: 0.25,
          transparent: true,
          opacity: 0.9,
        })
      );
      // Multi-tiered Tugela Falls cascading ribbons + whitewater plunge apron + shelf rocks
      [
        [0.14, 1.56, -0.52, 0.082, 0.64],
        [0.14, 1.04, -0.34, 0.098, 0.56],
        [-0.08, 1.38, -0.5, 0.042, 0.96],
        [0.34, 1.28, -0.46, 0.038, 0.92],
      ].forEach(([fx, fy, fz, fw, fh]) => {
        const ribbon = new THREE.Mesh(shared.cylinderGeo, fallMat);
        ribbon.scale.set(fw * 0.6, fh, fw * 0.45);
        ribbon.position.set(fx, fy, fz);
        ribbon.rotation.x = 0.24;
        root.add(ribbon);
      });
      const splashApron = new THREE.Mesh(shared.cylinderGeo, fallMat);
      splashApron.scale.set(0.22, 0.025, 0.18);
      splashApron.position.set(0.14, 0.68, -0.1);
      root.add(splashApron);

      // Fluted Drakensberg Sentinel basalt buttresses & plunge-pool boulders
      const buttresses = [
        [-0.75, -0.52, 0.26, 0.56, 0.24],
        [-0.36, -0.68, 0.22, 0.62, 0.2],
        [0.54, -0.62, 0.24, 0.58, 0.22],
        [0.88, -0.42, 0.22, 0.52, 0.2],
        [-0.18, 0.35, 0.14, 0.12, 0.14],
        [0.38, 0.42, 0.15, 0.12, 0.13],
      ].map(([rx, rz, sx, sy, sz], i) => ({
        x: rx,
        y: heightAt(rx, rz) + sy * 0.2,
        z: rz,
        sx,
        sy,
        sz,
        ry: i * 0.8,
        color: '#575248',
      }));
      addInstancedRocks(root, shared, buttresses, localMaterials);

      const trees: TreePlacement[] = [];
      for (let i = 0; i < 42; i++) {
        const rx = -1.25 + hashSeed(i, 31) * 2.5;
        const rz = 0.12 + hashSeed(i, 32) * 1.18;
        const ry = heightAt(rx, rz);
        if (ry > 0.72 && Math.abs(rx - 0.12) > 0.24) {
          trees.push({ x: rx, y: ry, z: rz, scale: 0.056, color: '#396b26', style: 'bush' });
        }
      }
      addInstancedTrees(root, shared, trees, localMaterials);

      // Rising Tugela canyon waterfall mist + high cliff ridge cloud
      addLocalMistPlume(0.14, 0.95, 0.1, 1.1, 0.65, '#eefaff', 0.48, -0.22, 0.55);
      addLocalMistPlume(0, 2.25, -0.58, 2.2, 0.55, '#eff5fc', 0.36, -0.4, 0.45);
    });
  } else if (name === 'Knysna Heads') {
    const heightAt = (x: number, z: number) => {
      const channel = Math.exp(-Math.pow((x - z * 0.15) * 2.6, 2));
      const leftHead = smoothstep(-0.15, -0.75, x) * smoothstep(-0.25, 0.65, z) * 0.96;
      const rightHead = smoothstep(0.18, 0.85, x) * smoothstep(-0.55, 0.55, z) * 1.05;
      const lagoonShore = smoothstep(-0.55, -1.28, z) * 0.42 * (0.4 + Math.abs(x) * 0.5);
      return (
        0.46 +
        (leftHead + rightHead + lagoonShore) * (1 - channel * 0.82) +
        fbm2(x * 2.5, z * 2.5) * 0.08
      );
    };
    terrainCfg = {
      strataTopColor: '#b59d78',
      strataBottomColor: '#564d42',
      heightAt,
      waterLevel: 0.8,
      waterPalette: oceanWater,
      shoreSand: '#ead7ab',
      topColorAt: (_x, _z, h, slope, out) => {
        if (h < 0.82) out.set('#968b72');
        else if (slope > 0.38) out.set('#a88459');
        else out.set('#44752b');
      },
    };
    maxTopY = 1.9;
    postDecorators.push((hFn) => {
      const hullM = trackMat(new THREE.MeshStandardMaterial({ color: '#f3f1eb', roughness: 0.4 }));
      const sailM = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#fffcf5',
          roughness: 0.55,
          side: THREE.DoubleSide,
        })
      );
      const roofM = trackMat(new THREE.MeshStandardMaterial({ color: '#42505e', roughness: 0.8 }));
      const deckM = trackMat(new THREE.MeshStandardMaterial({ color: '#8a6845', roughness: 0.85 }));

      // Wooden marina jetty & clifftop lookout terrace
      const jetty = new THREE.Mesh(shared.boxGeo, deckM);
      jetty.scale.set(0.32, 0.03, 0.06);
      jetty.position.set(-0.68, 0.82, -0.92);
      const lookout = new THREE.Mesh(shared.boxGeo, deckM);
      lookout.scale.set(0.22, 0.04, 0.16);
      lookout.position.set(0.76, hFn(0.76, 0.35) + 0.03, 0.35);
      root.add(jetty, lookout);

      const boats: THREE.Group[] = [];
      [
        [-0.36, -0.68, 0.2],
        [0.05, -0.82, -0.3],
        [0.24, -0.45, 0.4],
        [-0.14, 0.08, 0.1],
      ].forEach(([bx, bz, rot]) => {
        const bg = new THREE.Group();
        bg.position.set(bx, 0.81, bz);
        bg.rotation.y = rot;
        const hull = new THREE.Mesh(shared.boatHullGeo, hullM);
        hull.scale.set(0.064, 0.075, 0.125);
        hull.castShadow = true;
        const mast = new THREE.Mesh(shared.cylinderGeo, deckM);
        mast.scale.set(0.003, 0.11, 0.003);
        mast.position.set(0, 0.068, 0.004);
        const sail = new THREE.Mesh(shared.coneGeo, sailM);
        sail.scale.set(0.038, 0.115, 0.012);
        sail.position.set(0, 0.078, -0.014);
        bg.add(hull, mast, sail);
        root.add(bg);
        boats.push(bg);
      });
      [
        [-0.95, 0.12, 0.25],
        [-1.08, 0.55, -0.2],
        [0.95, -0.25, 0.3],
        [0.88, -0.65, -0.15],
        [1.06, 0.15, 0.4],
      ].forEach(([hx, hz, rot]) => {
        root.add(
          makeGabledHouse(
            shared,
            hullM,
            roofM,
            warmWindowMat,
            0.15,
            0.085,
            0.105,
            hx,
            hFn(hx, hz),
            hz,
            rot,
            true
          )
        );
      });

      // Coastal sandstone cliff rocks hugging both Heads along the channel
      const headRocks = [
        [-0.45, 0.22, 0.18],
        [-0.38, 0.65, 0.2],
        [-0.58, -0.18, 0.16],
        [0.42, 0.15, 0.2],
        [0.36, 0.58, 0.19],
        [0.52, -0.36, 0.17],
      ].map(([rx, rz, rs], i) => ({
        x: rx,
        y: Math.max(0.76, hFn(rx, rz)) + rs * 0.16,
        z: rz,
        sx: rs * 1.25,
        sy: rs * 0.85,
        sz: rs,
        ry: i * 1.1,
        color: '#8e7d62',
      }));
      addInstancedRocks(root, shared, headRocks, localMaterials);

      // Dense coastal milkwood & fynbos trees across Eastern and Western Heads
      const headTrees: TreePlacement[] = [];
      for (let i = 0; i < 96; i++) {
        const rx = -1.32 + hashSeed(i, 81) * 2.64;
        const rz = -1.25 + hashSeed(i, 82) * 2.45;
        const ry = hFn(rx, rz);
        if (ry > 0.9 && fbm2(rx * 8, rz * 8) > 0.43) {
          const shade = hashSeed(i, 83);
          headTrees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.05 + shade * 0.032,
            color: shade > 0.6 ? '#245026' : shade > 0.3 ? '#2f6429' : '#3b7331',
            style: i % 6 === 0 ? 'oak' : 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, headTrees, localMaterials);

      addLocalMistPlume(0.0, 0.98, 0.65, 1.3, 0.42, '#e8f6ff', 0.3, -0.25, 0.5);

      sliceTicks.push((t) => {
        boats.forEach((b, i) => {
          b.rotation.z = Math.sin(t * 1.4 + i) * 0.08;
        });
      });
    });
  } else if (name === 'Palace of the Lost City') {
    const heightAt = (x: number, z: number) => {
      const palaceRise = smoothstep(0.45, -0.85, z) * 0.62;
      const poolDip =
        Math.exp(-Math.pow((x - 0.08) * 1.85, 2) - Math.pow((z - 0.56) * 2.05, 2)) * 0.44;
      return 0.88 + palaceRise - poolDip + fbm2(x * 2.2, z * 2.2) * 0.06;
    };
    terrainCfg = {
      strataTopColor: '#c45b38',
      strataBottomColor: '#6b3b29',
      heightAt,
      waterLevel: 0.76,
      waterMask: (x, z, h) => x > -0.68 && x < 0.88 && z > 0.02 && z < 1.28 && h < 0.76,
      waterPalette: {
        shallowColor: '#3ce3eb',
        deepColor: '#0e9ab8',
        foamStrength: 1.0,
        turbulence: 0.9,
        clarity: 0.9,
      },
      topColorAt: (x, z, h, _slope, out) => {
        const beachD = Math.hypot((x - 0.08) * 0.9, (z - 0.54) * 1.15);
        if (h < 0.77) out.set('#dfcca0');
        else if (beachD < 0.78 && z > 0.06) out.set('#ead8ae');
        else out.set('#3d6e23');
      },
    };
    maxTopY = 2.25;
    postDecorators.push((hFn) => {
      const stoneM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#dab382', roughness: 0.78 })
      );
      const darkTrimM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#453526', roughness: 0.86 })
      );
      const domeM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8ac9c9', roughness: 0.4, metalness: 0.35 })
      );
      const slideM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#ebae28', roughness: 0.36 })
      );
      const goldM = trackGlowMat('#ffd56b', '#e8a82e', 0.45);
      const py = hFn(0.18, -0.58);
      const keep = new THREE.Mesh(shared.boxGeo, stoneM);
      keep.scale.set(0.76, 0.36, 0.34);
      keep.position.set(0.18, py + 0.18, -0.58);
      keep.castShadow = true;
      const winBand = new THREE.Mesh(shared.boxGeo, warmWindowMat);
      winBand.scale.set(0.7, 0.12, 0.355);
      winBand.position.set(0.18, py + 0.23, -0.58);
      root.add(keep, winBand);
      // Recessed colonnade arches along front facade
      for (let a = -3; a <= 3; a++) {
        const arch = new THREE.Mesh(shared.boxGeo, darkTrimM);
        arch.scale.set(0.055, 0.13, 0.03);
        arch.position.set(0.18 + a * 0.095, py + 0.08, -0.405);
        root.add(arch);
      }
      const leftWing = new THREE.Mesh(shared.boxGeo, stoneM);
      leftWing.scale.set(0.36, 0.22, 0.24);
      leftWing.position.set(-0.34, py + 0.11, -0.42);
      leftWing.rotation.y = 0.42;
      const leftWin = new THREE.Mesh(shared.boxGeo, warmWindowMat);
      leftWin.scale.set(0.3, 0.08, 0.25);
      leftWin.position.set(-0.34, py + 0.14, -0.42);
      leftWin.rotation.y = 0.42;
      const rightWing = new THREE.Mesh(shared.boxGeo, stoneM);
      rightWing.scale.set(0.36, 0.22, 0.24);
      rightWing.position.set(0.7, py + 0.11, -0.42);
      rightWing.rotation.y = -0.42;
      const rightWin = new THREE.Mesh(shared.boxGeo, warmWindowMat);
      rightWin.scale.set(0.3, 0.08, 0.25);
      rightWin.position.set(0.7, py + 0.14, -0.42);
      rightWin.rotation.y = -0.42;
      root.add(leftWing, leftWin, rightWing, rightWin);

      // Grounded Bridge of Time + twin sculpted obelisks + winding Valley of Waves waterslide
      const bY = hFn(0.16, -0.14);
      const bridgeWalk = new THREE.Mesh(shared.boxGeo, stoneM);
      bridgeWalk.scale.set(0.16, 0.04, 0.38);
      bridgeWalk.position.set(0.16, bY + 0.02, -0.14);
      root.add(bridgeWalk);
      [-0.1, 0.1].forEach((ox) => {
        const pylon = new THREE.Mesh(shared.coneGeo, stoneM);
        pylon.scale.set(0.035, 0.18, 0.035);
        pylon.position.set(0.16 + ox, bY + 0.09, -0.02);
        root.add(pylon);
      });
      const slideCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.62, hFn(-0.62, -0.08) + 0.18, -0.08),
        new THREE.Vector3(-0.68, hFn(-0.68, 0.22) + 0.09, 0.22),
        new THREE.Vector3(-0.52, 0.82, 0.46),
        new THREE.Vector3(-0.32, 0.77, 0.62),
      ]);
      const slideGeo = new THREE.TubeGeometry(slideCurve, 20, 0.022, 8, false);
      localGeometries.push(slideGeo);
      root.add(new THREE.Mesh(slideGeo, slideM));

      [
        [-0.14, -0.64, 0.46],
        [0.18, -0.62, 0.58],
        [0.52, -0.6, 0.44],
      ].forEach(([tx, tz, th]) => {
        const t = new THREE.Mesh(shared.cylinderGeo, stoneM);
        t.scale.set(0.08, th, 0.08);
        t.position.set(tx, py + th * 0.5, tz);
        const d = new THREE.Mesh(shared.sphereGeo, domeM);
        d.scale.set(0.088, 0.095, 0.088);
        d.position.set(tx, py + th + 0.04, tz);
        const spire = new THREE.Mesh(shared.coneGeo, goldM);
        spire.scale.set(0.018, 0.09, 0.018);
        spire.position.set(tx, py + th + 0.14, tz);
        root.add(t, d, spire);
      });
      const trees: TreePlacement[] = [];
      for (let i = 0; i < 64; i++) {
        const rx = -1.34 + hashSeed(i, 41) * 2.68;
        const rz = -1.28 + hashSeed(i, 42) * 2.52;
        const ry = hFn(rx, rz);
        if (
          ry > 0.84 &&
          Math.hypot(rx - 0.08, rz - 0.56) > 0.68 &&
          Math.hypot(rx - 0.18, rz + 0.58) > 0.5
        ) {
          trees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.058 + hashSeed(i, 43) * 0.028,
            color: i % 2 === 0 ? '#356920' : '#4a8029',
            style: i % 4 === 0 ? 'quiver' : i % 3 === 0 ? 'oak' : 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, trees, localMaterials);
    });
  } else if (name === 'Storms River Mouth') {
    const heightAt = (x: number, z: number) => {
      const gorge = Math.exp(-Math.pow((x - z * 0.12) * 2.4, 2));
      const leftPeak = smoothstep(0.15, -1.25, x) * (0.95 + smoothstep(0.6, -1.0, z) * 0.55);
      const rightPeak = smoothstep(-0.15, 1.25, x) * (1.1 + smoothstep(0.6, -1.0, z) * 0.58);
      return 0.42 + (leftPeak + rightPeak) * (1 - gorge * 0.86) + fbm2(x * 2.6, z * 2.6) * 0.08;
    };
    terrainCfg = {
      strataTopColor: '#8d877a',
      strataBottomColor: '#45423d',
      heightAt,
      waterLevel: 0.78,
      waterPalette: tanninWater,
      topColorAt: (_x, _z, h, slope, out) => {
        if (h < 0.8) out.set('#6e5538');
        else if (slope > 0.44) out.set('#6a6357');
        else out.set('#2c5c20');
      },
    };
    maxTopY = 2.2;
    postDecorators.push(() => {
      const bridgeM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#9c7850', roughness: 0.8 })
      );
      const cableM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#383d44', roughness: 0.45, metalness: 0.65 })
      );
      const deck = new THREE.Mesh(shared.boxGeo, bridgeM);
      deck.scale.set(1.06, 0.03, 0.085);
      deck.position.set(0.05, 1.12, 0.12);
      deck.rotation.y = 0.25;
      deck.castShadow = true;
      root.add(deck);
      [-0.44, 0.54].forEach((px) => {
        const pylon = new THREE.Mesh(shared.boxGeo, bridgeM);
        pylon.scale.set(0.045, 0.24, 0.045);
        pylon.position.set(px, 1.2, 0.12 - px * 0.22);
        root.add(pylon);
      });
      // Twin suspension cables arcing across pylons
      const cableCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.44, 1.32, 0.22),
        new THREE.Vector3(0.05, 1.15, 0.12),
        new THREE.Vector3(0.54, 1.32, 0.0),
      ]);
      const cableGeo = new THREE.TubeGeometry(cableCurve, 16, 0.009, 6, false);
      localGeometries.push(cableGeo);
      root.add(new THREE.Mesh(cableGeo, cableM));

      const trees: TreePlacement[] = [];
      for (let i = 0; i < 66; i++) {
        const rx = -1.35 + hashSeed(i, 51) * 2.7;
        const rz = -1.35 + hashSeed(i, 52) * 2.2;
        const ry = heightAt(rx, rz);
        if (ry > 0.96) {
          trees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.062 + hashSeed(i, 53) * 0.04,
            color: i % 2 === 0 ? '#2b5e1f' : '#3a7026',
            style: i % 4 === 0 ? 'oak' : 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, trees, localMaterials);

      // Tsitsikamma canyon sea spray & rain-forest mist
      addLocalMistPlume(0.05, 1.02, 0.25, 1.4, 0.5, '#e8f4ef', 0.34, -0.25, 0.55);
    });
  } else if (name === 'Cradle of Humankind') {
    const heightAt = (x: number, z: number) => {
      const tumulus =
        Math.exp(-Math.pow((x + 0.45) * 2.4, 2) - Math.pow((z + 0.22) * 2.4, 2)) * 0.36;
      return 1.24 + tumulus + fbm2(x * 2.2, z * 2.2) * 0.07;
    };
    terrainCfg = {
      strataTopColor: '#9c7852',
      strataBottomColor: '#3f3831',
      heightAt,
      cavernCutout: (x, z) => x > -0.28 && z > -0.28,
      topColorAt: (x, z, _h, _slope, out) => {
        if (Math.hypot(x + 0.45, z + 0.22) < 0.4) out.set('#6a913a');
        else out.set('#849442');
      },
    };
    maxTopY = 1.95;
    postDecorators.push((hFn) => {
      const caveWallM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#6b4e34', roughness: 0.92 })
      );
      const caveFloorM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#3b332b', roughness: 0.94 })
      );
      const roofSlab = new THREE.Mesh(shared.boxGeo, caveWallM);
      roofSlab.scale.set(1.8, 0.12, 1.8);
      roofSlab.position.set(0.58, 0.95, 0.58);
      const floorSlab = new THREE.Mesh(shared.boxGeo, caveFloorM);
      floorSlab.scale.set(1.8, 0.14, 1.8);
      floorSlab.position.set(0.58, 0.07, 0.58);
      root.add(roofSlab, floorSlab);

      const backWallA = new THREE.Mesh(shared.boxGeo, caveWallM);
      backWallA.scale.set(0.16, 0.9, 1.82);
      backWallA.position.set(-0.32, 0.48, 0.58);
      const backWallB = new THREE.Mesh(shared.boxGeo, caveWallM);
      backWallB.scale.set(1.82, 0.9, 0.16);
      backWallB.position.set(0.58, 0.48, -0.32);
      root.add(backWallA, backWallB);

      // Subterranean emerald-turquoise lake + transparent cutaway water faces inside the cavern
      const { top: caveWaterTopMat, wall: caveWaterWallMat } = getCachedWaterMats(
        shared,
        'cradle_cave',
        {
          shallowColor: '#24e3ca',
          deepColor: '#056366',
          foamStrength: 0.12,
          turbulence: 0.18,
          clarity: 0.9,
          glint: 0.25,
          caustic: 0.45,
          fresnel: 0.35,
          minAlpha: 0.66,
        }
      );
      extraWaterMats.push(caveWaterTopMat, caveWaterWallMat);
      const cavePoolTopGeo = new THREE.PlaneGeometry(1.76, 1.76, 12, 12);
      cavePoolTopGeo.rotateX(-Math.PI * 0.5);
      const poolDepth = new Float32Array(cavePoolTopGeo.attributes.position.count).fill(0.24);
      cavePoolTopGeo.setAttribute('aDepth', new THREE.BufferAttribute(poolDepth, 1));
      const poolShore = new Float32Array(cavePoolTopGeo.attributes.position.count).fill(0.7);
      cavePoolTopGeo.setAttribute('aShore', new THREE.BufferAttribute(poolShore, 1));
      localGeometries.push(cavePoolTopGeo);
      const cavePoolTop = new THREE.Mesh(cavePoolTopGeo, caveWaterTopMat);
      cavePoolTop.position.set(0.6, 0.34, 0.6);
      cavePoolTop.renderOrder = 2;

      const cavePoolFrontGeo = new THREE.PlaneGeometry(1.76, 0.2);
      const cavePoolRightGeo = new THREE.PlaneGeometry(1.76, 0.2);
      cavePoolRightGeo.rotateY(Math.PI * 0.5);
      localGeometries.push(cavePoolFrontGeo, cavePoolRightGeo);
      const cavePoolFront = new THREE.Mesh(cavePoolFrontGeo, caveWaterWallMat);
      cavePoolFront.position.set(0.6, 0.24, 1.485);
      cavePoolFront.renderOrder = 3;
      const cavePoolRight = new THREE.Mesh(cavePoolRightGeo, caveWaterWallMat);
      cavePoolRight.position.set(1.485, 0.24, 0.6);
      cavePoolRight.renderOrder = 3;
      root.add(cavePoolTop, cavePoolFront, cavePoolRight);

      // Suspended wooden cavern walkway + dolomite pillars + glowing amber lanterns
      const walkM = trackMat(new THREE.MeshStandardMaterial({ color: '#7a5c3d', roughness: 0.88 }));
      const catwalk = new THREE.Mesh(shared.boxGeo, walkM);
      catwalk.scale.set(1.05, 0.03, 0.14);
      catwalk.position.set(0.55, 0.46, 0.42);
      catwalk.rotation.y = -0.62;
      root.add(catwalk);

      const stalM = trackMat(new THREE.MeshStandardMaterial({ color: '#b59268', roughness: 0.82 }));
      const lanternM = trackGlowMat('#ffbe59', '#ff9924', 1.45);
      [
        [0.12, 0.12, 0.45],
        [0.65, 0.18, 0.35],
        [0.18, 0.72, 0.38],
        [0.82, 0.65, 0.42],
      ].forEach(([sx, sz, h]) => {
        const stalag = new THREE.Mesh(shared.coneGeo, stalM);
        stalag.scale.set(0.08, h, 0.08);
        stalag.position.set(sx, 0.12 + h * 0.5, sz);
        const stalac = new THREE.Mesh(shared.coneGeo, stalM);
        stalac.scale.set(0.07, h * 0.8, 0.07);
        stalac.rotation.x = Math.PI;
        stalac.position.set(sx + 0.12, 0.92 - h * 0.36, sz + 0.08);
        const lantern = new THREE.Mesh(shared.sphereGeo, lanternM);
        lantern.scale.setScalar(0.036);
        lantern.position.set(sx, 0.52, sz);
        root.add(stalag, stalac, lantern);
      });

      const portal = new THREE.Mesh(
        shared.boxGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#d4cfc4', roughness: 0.75 }))
      );
      portal.scale.set(0.22, 0.12, 0.09);
      portal.position.set(-0.26, 1.4, 0.15);
      const stoneArch = new THREE.Mesh(
        shared.boxGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#8f6948', roughness: 0.88 }))
      );
      stoneArch.scale.set(0.18, 0.1, 0.12);
      stoneArch.position.set(0.45, hFn(0.45, -0.25) + 0.05, -0.25);
      root.add(portal, stoneArch);

      // Spiraling Maropeng visitor paths + parked safari 4x4s
      addRoadRibbon(
        root,
        [
          new THREE.Vector3(-1.15, hFn(-1.15, 0.45), 0.45),
          new THREE.Vector3(-0.35, hFn(-0.35, 0.35), 0.35),
          new THREE.Vector3(0.42, hFn(0.42, 0.08), 0.08),
          new THREE.Vector3(1.12, hFn(1.12, -0.15), -0.15),
        ],
        0.1,
        '#c2ab82',
        localGeometries,
        localMaterials
      );
      const jeepM = trackMat(new THREE.MeshStandardMaterial({ color: '#c4bca6', roughness: 0.6 }));
      const tireM = trackMat(new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.9 }));
      root.add(
        makeSafariVehicle(
          shared,
          jeepM,
          tireM,
          jeepM,
          headlightMat,
          0.75,
          hFn(0.75, 0.02),
          0.02,
          1.89,
          0.68,
          { snapToRoad: true, followTangent: true }
        ),
        makeSafariVehicle(
          shared,
          jeepM,
          tireM,
          jeepM,
          headlightMat,
          -0.82,
          hFn(-0.82, 0.42),
          0.42,
          1.7,
          0.68,
          { snapToRoad: true, followTangent: true }
        )
      );

      // Dolomite surface rocks + rich Highveld acacias & grass bushes on the top prairie
      const cradleRocks = [
        [-0.95, -0.22, 0.14],
        [0.12, -0.68, 0.16],
        [0.95, -0.58, 0.15],
        [-0.22, 0.88, 0.13],
      ].map(([rx, rz, rs], i) => ({
        x: rx,
        y: hFn(rx, rz) + rs * 0.25,
        z: rz,
        sx: rs * 1.25,
        sy: rs * 0.75,
        sz: rs,
        ry: i * 1.1,
        color: '#8e8474',
      }));
      addInstancedRocks(root, shared, cradleRocks, localMaterials);

      const cradleTrees: TreePlacement[] = [
        {
          x: -1.06,
          y: hFn(-1.06, -0.82),
          z: -0.82,
          scale: 0.082,
          color: '#4c752b',
          style: 'acacia',
        },
        { x: 0.86, y: hFn(0.86, -0.92), z: -0.92, scale: 0.078, color: '#567d30', style: 'acacia' },
        { x: -0.95, y: hFn(-0.95, 0.72), z: 0.72, scale: 0.074, color: '#4c752b', style: 'acacia' },
        { x: 0.25, y: hFn(0.25, -1.05), z: -1.05, scale: 0.07, color: '#4c752b', style: 'acacia' },
      ];
      for (let i = 0; i < 16; i++) {
        const bx = -1.25 + hashSeed(i, 95) * 2.4;
        const bz = -1.25 + hashSeed(i, 96) * 2.4;
        if (Math.hypot(bx + 0.45, bz + 0.22) > 0.45) {
          cradleTrees.push({
            x: bx,
            y: hFn(bx, bz),
            z: bz,
            scale: 0.04,
            color: '#5b8232',
            style: 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, cradleTrees, localMaterials);
    });
  } else if (name === 'Table Mountain') {
    const heightAt = (x: number, z: number) => {
      const boxDist = Math.max(Math.abs(x * 1.15), Math.abs(z * 1.65));
      const plateau = Math.min(1, smoothstep(1.14, 0.54, boxDist) * 1.08);
      const gorge =
        Math.exp(-Math.pow((x + 0.04) * 9.5, 2)) *
        smoothstep(0.05, 0.44, z) *
        smoothstep(1.06, 0.42, z) *
        0.34;
      const devils =
        Math.exp(-Math.pow((x - 0.88) * 3.4, 2) - Math.pow((z + 0.35) * 3.4, 2)) * 0.42;
      const lions = Math.exp(-Math.pow((x + 0.92) * 3.5, 2) - Math.pow((z - 0.38) * 3.5, 2)) * 0.36;
      return 0.78 + plateau * 1.16 - gorge + devils + lions + fbm2(x * 3, z * 3) * 0.065;
    };
    terrainCfg = {
      strataTopColor: '#9c8b70',
      strataBottomColor: '#4c463d',
      heightAt,
      topColorAt: (_x, _z, h, slope, out) => {
        if (h > 1.82) out.set('#847966');
        else if (slope > 0.32) out.set('#8f7f67');
        else out.set('#466e2c');
      },
    };
    maxTopY = 2.28;
    postDecorators.push((hFn) => {
      const stM = trackMat(new THREE.MeshStandardMaterial({ color: '#d8d0c2', roughness: 0.78 }));
      const roofStM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#474f59', roughness: 0.72 })
      );
      const cairnM = trackMat(new THREE.MeshStandardMaterial({ color: '#7a7060', roughness: 0.9 }));
      const cableM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#3b3e44', roughness: 0.5, metalness: 0.65 })
      );
      const carRedM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#d64536', roughness: 0.45 })
      );
      const carBlueM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#2b6cb0', roughness: 0.45 })
      );

      // Vertical sculpted sandstone buttress ribs along front northern cliffs (Twelve Apostles / Gorge)
      const buttresses = [
        [-0.48, 0.56, 0.16, 0.76, 0.14],
        [-0.18, 0.58, 0.16, 0.8, 0.14],
        [0.18, 0.58, 0.16, 0.8, 0.14],
        [0.48, 0.55, 0.16, 0.74, 0.14],
        [-0.78, 0.32, 0.14, 0.52, 0.14],
        [0.78, 0.32, 0.14, 0.52, 0.14],
        [-1.08, 0.78, 0.18, 0.14, 0.16],
        [0.98, 0.85, 0.18, 0.14, 0.16],
      ].map(([rx, rz, sx, sy, sz], i) => ({
        x: rx,
        y: hFn(rx, rz) + sy * 0.18,
        z: rz,
        sx,
        sy,
        sz,
        ry: i * 0.6,
        color: '#918068',
      }));
      addInstancedRocks(root, shared, buttresses, localMaterials);

      // Maclear's Beacon summit stone cairn
      const beaconY = hFn(0.56, -0.18);
      const cairnBase = new THREE.Mesh(shared.cylinderGeo, cairnM);
      cairnBase.scale.set(0.055, 0.065, 0.055);
      cairnBase.position.set(0.56, beaconY + 0.032, -0.18);
      const cairnCap = new THREE.Mesh(shared.coneGeo, cairnM);
      cairnCap.scale.set(0.044, 0.045, 0.044);
      cairnCap.position.set(0.56, beaconY + 0.085, -0.18);
      root.add(cairnBase, cairnCap);

      const station = new THREE.Mesh(shared.boxGeo, stM);
      station.scale.set(0.22, 0.085, 0.14);
      station.position.set(-0.42, 1.98, 0.36);
      const stRoof = new THREE.Mesh(shared.boxGeo, roofStM);
      stRoof.scale.set(0.24, 0.025, 0.16);
      stRoof.position.set(-0.42, 2.03, 0.36);
      root.add(station, stRoof);

      const lowerSt = new THREE.Mesh(shared.boxGeo, stM);
      lowerSt.scale.set(0.16, 0.065, 0.12);
      lowerSt.position.set(-0.88, hFn(-0.88, 1.05) + 0.032, 1.05);
      const lRoof = new THREE.Mesh(shared.boxGeo, roofStM);
      lRoof.scale.set(0.18, 0.02, 0.14);
      lRoof.position.set(-0.88, hFn(-0.88, 1.05) + 0.072, 1.05);
      root.add(lowerSt, lRoof);

      // Cableway wires + passing red & blue Rotair gondolas
      const cableCurve = new THREE.LineCurve3(
        new THREE.Vector3(-0.42, 2.0, 0.38),
        new THREE.Vector3(-0.88, hFn(-0.88, 1.05) + 0.06, 1.05)
      );
      const cableGeo = new THREE.TubeGeometry(cableCurve, 8, 0.008, 5, false);
      localGeometries.push(cableGeo);
      root.add(new THREE.Mesh(cableGeo, cableM));

      const gondolaA = new THREE.Mesh(shared.cylinderGeo, carRedM);
      gondolaA.scale.set(0.036, 0.042, 0.036);
      const gondolaB = new THREE.Mesh(shared.cylinderGeo, carBlueM);
      gondolaB.scale.set(0.034, 0.04, 0.034);
      root.add(gondolaA, gondolaB);

      // Iconic Table Mountain "tablecloth" cloud blanket spilling over the northern plateau rim.
      const tableclothPuffs = [];
      for (let p = 0; p < 12; p++) {
        const px = -0.64 + p * 0.118;
        const pz = 0.1 + Math.sin(p * 1.35) * 0.14 + (p % 2) * 0.12;
        const spill = Math.max(0, Math.abs(px) - 0.3);
        tableclothPuffs.push({
          x: px,
          y: 2.02 - spill * 0.24 + Math.sin(p * 2.1) * 0.014,
          z: pz,
          sx: 0.175 + (p % 3) * 0.018,
          sy: 0.082 + (p % 2) * 0.012,
          sz: 0.16 + (p % 4) * 0.012,
          phase: 2.6 + p * 0.43,
        });
      }
      const tablecloth = createCloudPuffMesh(shared, tableclothPuffs);
      localGeometries.push(tablecloth.geometry);
      root.add(tablecloth);

      const clothPlume = addLocalMistPlume(
        0.02,
        2.02,
        0.26,
        2.1,
        0.85,
        '#f6faff',
        0.6,
        -0.95,
        0.15
      );

      const trees: TreePlacement[] = [];
      for (let i = 0; i < 44; i++) {
        const rx = -1.35 + hashSeed(i, 71) * 2.7;
        const rz = -1.35 + hashSeed(i, 72) * 2.7;
        const ry = hFn(rx, rz);
        if (ry < 1.32) {
          trees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.052,
            color: i % 2 === 0 ? '#3b6623' : '#4c782c',
            style: i % 6 === 0 ? 'oak' : 'bush',
          });
        }
      }
      addInstancedTrees(root, shared, trees, localMaterials);

      sliceTicks.push((t) => {
        const u = 0.5 + 0.36 * Math.sin(t * 0.45);
        const uB = 1 - u;
        const p0x = -0.42;
        const p0y = 2.0;
        const p0z = 0.38;
        const p1x = -0.88;
        const p1y = hFn(-0.88, 1.05) + 0.06;
        const p1z = 1.05;
        gondolaA.position.set(
          p0x + (p1x - p0x) * u,
          p0y + (p1y - p0y) * u - 0.03,
          p0z + (p1z - p0z) * u
        );
        gondolaB.position.set(
          p0x + (p1x - p0x) * uB + 0.03,
          p0y + (p1y - p0y) * uB - 0.03,
          p0z + (p1z - p0z) * uB
        );
        clothPlume.position.z = 0.26 + Math.sin(t * 0.35) * 0.08;
      });
    });
  } else if (name === 'Three Rondavels') {
    const heightAt = (x: number, z: number) => {
      const canyon = smoothstep(-0.25, 1.05, z) * 0.65;
      return 1.38 - canyon + fbm2(x * 2.3, z * 2.3) * 0.08;
    };
    terrainCfg = {
      strataTopColor: '#b86842',
      strataBottomColor: '#5c4132',
      heightAt,
      waterLevel: 0.72,
      waterMask: (_x, z, h) => z > 0.55 && h < 0.72,
      waterPalette: riverWater,
      topColorAt: (_x, _z, h, slope, out) => {
        if (h < 0.74) out.set('#6e685d');
        else if (slope > 0.35) out.set('#aa5e39');
        else out.set('#477d2c');
      },
    };
    maxTopY = 2.35;
    postDecorators.push((hFn) => {
      const rockM = trackMat(new THREE.MeshStandardMaterial({ color: '#b5613b', roughness: 0.88 }));
      const ledgeM = trackMat(new THREE.MeshStandardMaterial({ color: '#9c5232', roughness: 0.9 }));
      const capM = trackMat(new THREE.MeshStandardMaterial({ color: '#45752a', roughness: 0.9 }));
      // Stepped quartzite Rondavel cliff drums + vegetated domed hut crowns
      [
        [-0.64, -0.35, 0.22, 0.76],
        [0.0, -0.45, 0.25, 0.9],
        [0.64, -0.25, 0.2, 0.72],
      ].forEach(([rx, rz, rr, rh]) => {
        const y = hFn(rx, rz);
        const talus = new THREE.Mesh(shared.cylinderGeo, ledgeM);
        talus.scale.set(rr * 1.24, rh * 0.26, rr * 1.24);
        talus.position.set(rx, y + rh * 0.12, rz);
        const col = new THREE.Mesh(shared.cylinderGeo, rockM);
        col.scale.set(rr, rh, rr);
        col.position.set(rx, y + rh * 0.44, rz);
        col.castShadow = true;
        const shoulder = new THREE.Mesh(shared.cylinderGeo, ledgeM);
        shoulder.scale.set(rr * 1.07, rh * 0.13, rr * 1.07);
        shoulder.position.set(rx, y + rh * 0.84, rz);
        const cap = new THREE.Mesh(shared.sphereGeo, capM);
        cap.scale.set(rr * 1.1, rh * 0.28, rr * 1.1);
        cap.position.set(rx, y + rh * 0.94, rz);
        const apex = new THREE.Mesh(shared.coneGeo, capM);
        apex.scale.set(rr * 0.42, rh * 0.16, rr * 0.42);
        apex.position.set(rx, y + rh * 1.18, rz);
        root.add(talus, col, shoulder, cap, apex);
      });

      // Mapjaneng ("The Chief") flat-topped quartzite cliff buttress beside the rondavels
      const chiefY = hFn(-0.96, -0.18);
      const chiefBase = new THREE.Mesh(shared.boxGeo, ledgeM);
      chiefBase.scale.set(0.32, 0.56, 0.28);
      chiefBase.position.set(-0.96, chiefY + 0.24, -0.18);
      const chiefCap = new THREE.Mesh(shared.boxGeo, capM);
      chiefCap.scale.set(0.34, 0.065, 0.3);
      chiefCap.position.set(-0.96, chiefY + 0.54, -0.18);
      root.add(chiefBase, chiefCap);

      // Canyon cliff crags + Blyde River lookout platform + gorge trees
      const canyonRocks = [
        [-0.95, 0.14, 0.22],
        [0.95, 0.12, 0.21],
        [-0.32, 0.22, 0.17],
        [0.34, 0.18, 0.18],
      ].map(([rx, rz, rs], i) => ({
        x: rx,
        y: hFn(rx, rz) + rs * 0.25,
        z: rz,
        sx: rs * 1.35,
        sy: rs * 0.85,
        sz: rs,
        ry: i * 1.1,
        color: '#a85a36',
      }));
      addInstancedRocks(root, shared, canyonRocks, localMaterials);

      const deck = new THREE.Mesh(
        shared.boxGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#7d5f3e', roughness: 0.86 }))
      );
      deck.scale.set(0.32, 0.036, 0.18);
      deck.position.set(-0.98, hFn(-0.98, -0.68) + 0.03, -0.68);
      root.add(deck);

      const trees: TreePlacement[] = [];
      for (let i = 0; i < 32; i++) {
        const rx = -1.25 + hashSeed(i, 97) * 2.5;
        const rz = -1.15 + hashSeed(i, 98) * 1.95;
        const ry = hFn(rx, rz);
        if (ry > 0.78) {
          trees.push({ x: rx, y: ry, z: rz, scale: 0.055, color: '#396b26', style: 'bush' });
        }
      }
      addInstancedTrees(root, shared, trees, localMaterials);
      addLocalMistPlume(0, 2.08, -0.35, 1.9, 0.48, '#f0f5fc', 0.28, -0.4, 0.5);
    });
  } else if (name === 'Gariep Dam') {
    const heightAt = (x: number, z: number) => {
      const upMask = smoothstep(0.18, -0.25, z);
      const upBasin = Math.exp(-Math.pow(x * 0.95, 2)) * upMask * 0.62;
      const downGorge = Math.exp(-Math.pow(x * 2.2, 2)) * (1 - upMask) * 0.48;
      return 1.26 - upBasin - downGorge + fbm2(x * 2, z * 2) * 0.05;
    };
    terrainCfg = {
      strataTopColor: '#b38d62',
      strataBottomColor: '#5c4d3e',
      heightAt,
      waterLevel: 0.86,
      waterMask: (x, z, h) =>
        ((z < 0.14 && Math.abs(x) < 1.28) || (z >= 0.14 && Math.abs(x) < 0.45)) && h < 0.86,
      // Where the broad upstream basin pinches into the downstream gorge the
      // two bodies visibly mix: a muddy inflow bleeding into clearer reservoir
      // water along z = 0.14.
      waterPalette: {
        ...riverWater,
        confluence: {
          seam: [0, 1, 0.14],
          width: 0.22,
          strength: 0.92,
          shallowColor: '#8a7850',
          deepColor: '#0a3d52',
          turbulence: 1.1,
        },
      },
      topColorAt: (_x, _z, h, slope, out) => {
        if (h < 0.87) out.set('#80796d');
        else if (slope > 0.35) out.set('#967c5c');
        else out.set('#9c9652');
      },
    };
    maxTopY = 1.78;
    postDecorators.push((hFn) => {
      const damM = trackMat(new THREE.MeshStandardMaterial({ color: '#d4d0c5', roughness: 0.72 }));
      const deckM = trackMat(new THREE.MeshStandardMaterial({ color: '#4c525c', roughness: 0.82 }));
      const spillM = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#e5f8ff',
          transparent: true,
          opacity: 0.84,
          roughness: 0.28,
        })
      );

      // Continuous parabolic double-curvature concrete arch dam wall + roadway crest
      const archShape = new THREE.Shape();
      const archSteps = 20;
      for (let i = 0; i <= archSteps; i++) {
        const a = -0.74 + (i / archSteps) * 1.48;
        const x = Math.sin(a) * 1.18;
        const y = -0.14 + Math.cos(a) * 0.24;
        if (i === 0) archShape.moveTo(x, y);
        else archShape.lineTo(x, y);
      }
      for (let i = archSteps; i >= 0; i--) {
        const a = -0.74 + (i / archSteps) * 1.48;
        const x = Math.sin(a) * 1.06;
        const y = -0.14 + Math.cos(a) * 0.12;
        archShape.lineTo(x, y);
      }
      archShape.closePath();

      const damWallGeo = new THREE.ExtrudeGeometry(archShape, {
        depth: 0.46,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.008,
        bevelSegments: 1,
      });
      damWallGeo.rotateX(-Math.PI / 2);
      localGeometries.push(damWallGeo);
      const damWall = new THREE.Mesh(damWallGeo, damM);
      damWall.position.set(0, 0.7, 0.04);
      damWall.castShadow = true;
      damWall.receiveShadow = true;
      root.add(damWall);

      const damRoadGeo = new THREE.ExtrudeGeometry(archShape, {
        depth: 0.025,
        bevelEnabled: false,
      });
      damRoadGeo.rotateX(-Math.PI / 2);
      localGeometries.push(damRoadGeo);
      const damRoad = new THREE.Mesh(damRoadGeo, deckM);
      damRoad.position.set(0, 1.17, 0.04);
      root.add(damRoad);

      // Spillway sluice buttress piers across center crest
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.16;
        const pier = new THREE.Mesh(shared.boxGeo, damM);
        pier.scale.set(0.055, 0.52, 0.18);
        pier.position.set(Math.sin(a) * 1.12, 0.96, 0.04 - Math.cos(a) * 0.18);
        pier.rotation.y = -a;
        pier.castShadow = true;
        root.add(pier);
      }

      const spill = new THREE.Mesh(shared.boxGeo, spillM);
      spill.scale.set(0.55, 0.34, 0.08);
      spill.position.set(0, 0.88, 0.14);
      spill.rotation.x = 0.52;
      const apronPool = new THREE.Mesh(shared.boxGeo, spillM);
      apronPool.scale.set(0.62, 0.03, 0.52);
      apronPool.position.set(0, 0.75, 0.56);
      root.add(spill, apronPool);

      const karooRocks = [
        [-0.98, 0.62, 0.18],
        [0.98, 0.55, 0.19],
        [-1.08, -0.45, 0.16],
        [1.08, -0.35, 0.17],
      ].map(([rx, rz, rs], i) => ({
        x: rx,
        y: hFn(rx, rz) + rs * 0.2,
        z: rz,
        sx: rs * 1.2,
        sy: rs * 0.8,
        sz: rs,
        ry: i * 1.1,
        color: '#9c7c58',
      }));
      addInstancedRocks(root, shared, karooRocks, localMaterials);

      addInstancedTrees(
        root,
        shared,
        [
          {
            x: -1.12,
            y: hFn(-1.12, 0.85),
            z: 0.85,
            scale: 0.068,
            color: '#5c782d',
            style: 'acacia',
          },
          { x: 1.08, y: hFn(1.08, 0.88), z: 0.88, scale: 0.072, color: '#5c782d', style: 'acacia' },
        ],
        localMaterials
      );
      addLocalMistPlume(0, 0.88, 0.42, 0.95, 0.48, '#eefaff', 0.44, -0.25, 0.5);
    });
  } else {
    // Mapungubwe Hill
    const heightAt = (x: number, z: number) => {
      const mesa = 1 - smoothstep(0.32, 0.86, Math.hypot((x + 0.15) * 1.15, (z + 0.12) * 1.4));
      return 0.84 + mesa * 0.68 + fbm2(x * 2.4, z * 2.4) * 0.08;
    };
    terrainCfg = {
      strataTopColor: '#c97843',
      strataBottomColor: '#69432d',
      heightAt,
      topColorAt: (_x, _z, _h, slope, out) => {
        if (slope > 0.35) out.set('#c46f3b');
        else out.set('#988f46');
      },
    };
    maxTopY = 1.95;
    postDecorators.push((hFn) => {
      const barkM = trackMat(new THREE.MeshStandardMaterial({ color: '#9c7d65', roughness: 0.92 }));
      const leafM = trackMat(new THREE.MeshStandardMaterial({ color: '#4c752b', roughness: 0.88 }));
      const stoneWallM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#a8673e', roughness: 0.9 })
      );
      const bx = 0.72;
      const bz = 0.45;
      const by = hFn(bx, bz);
      // Iconic multi-branched Baobab tree
      const trunk = new THREE.Mesh(shared.cylinderGeo, barkM);
      trunk.scale.set(0.145, 0.44, 0.145);
      trunk.position.set(bx, by + 0.21, bz);
      trunk.castShadow = true;
      root.add(trunk);
      [0, 1.6, 3.2, 4.7].forEach((ang, idx) => {
        const limb = new THREE.Mesh(shared.cylinderGeo, barkM);
        limb.scale.set(0.045, 0.22, 0.045);
        limb.position.set(bx + Math.cos(ang) * 0.08, by + 0.43, bz + Math.sin(ang) * 0.08);
        limb.rotation.set(Math.sin(ang) * 0.55, 0, -Math.cos(ang) * 0.55);
        const tuft = new THREE.Mesh(shared.foliageGeo, leafM);
        tuft.scale.set(0.18, 0.085, 0.16);
        tuft.position.set(
          bx + Math.cos(ang) * 0.16,
          by + 0.52 + (idx % 2) * 0.03,
          bz + Math.sin(ang) * 0.16
        );
        tuft.castShadow = true;
        root.add(limb, tuft);
      });

      // Sandstone mesa boulders + royal dry-stone summit wall + Golden Rhino sculpture
      const mesaRocks = [
        [-0.65, 0.18, 0.19],
        [0.35, -0.45, 0.18],
        [-0.45, -0.52, 0.17],
        [0.42, 0.24, 0.16],
      ].map(([rx, rz, rs], i) => ({
        x: rx,
        y: hFn(rx, rz) + rs * 0.2,
        z: rz,
        sx: rs * 1.35,
        sy: rs * 0.85,
        sz: rs,
        ry: i * 1.1,
        color: '#b8683a',
      }));
      addInstancedRocks(root, shared, mesaRocks, localMaterials);

      const royalWall = new THREE.Mesh(shared.boxGeo, stoneWallM);
      royalWall.scale.set(0.36, 0.055, 0.04);
      royalWall.position.set(-0.14, hFn(-0.14, -0.28) + 0.03, -0.28);
      root.add(royalWall);

      const goldM = trackGlowMat('#ffd269', '#e8a82e', 0.55);
      const rhinoGroup = new THREE.Group();
      rhinoGroup.name = 'slice:golden-rhino';
      const baseY = hFn(-0.15, -0.12);
      rhinoGroup.position.set(-0.15, baseY, -0.12);
      rhinoGroup.rotation.y = 0.52;

      const plinthLower = new THREE.Mesh(shared.boxGeo, stoneWallM);
      plinthLower.scale.set(0.088, 0.024, 0.118);
      plinthLower.position.set(0, 0.008, 0);
      const plinthCap = new THREE.Mesh(shared.boxGeo, stoneWallM);
      plinthCap.scale.set(0.072, 0.012, 0.1);
      plinthCap.position.set(0, 0.024, 0);

      const rhinoBody = new THREE.Mesh(shared.sphereGeo, goldM);
      rhinoBody.scale.set(0.024, 0.022, 0.036);
      rhinoBody.position.set(0, 0.056, -0.004);
      const rhinoShoulder = new THREE.Mesh(shared.sphereGeo, goldM);
      rhinoShoulder.scale.set(0.022, 0.024, 0.02);
      rhinoShoulder.position.set(0, 0.06, 0.014);
      const rhinoHead = new THREE.Mesh(shared.sphereGeo, goldM);
      rhinoHead.scale.set(0.015, 0.015, 0.024);
      rhinoHead.position.set(0, 0.054, 0.034);
      rhinoHead.rotation.x = 0.25;
      const frontHorn = new THREE.Mesh(shared.coneGeo, goldM);
      frontHorn.scale.set(0.0048, 0.022, 0.0048);
      frontHorn.position.set(0, 0.068, 0.052);
      frontHorn.rotation.x = 0.34;
      const rearHorn = new THREE.Mesh(shared.coneGeo, goldM);
      rearHorn.scale.set(0.0036, 0.013, 0.0036);
      rearHorn.position.set(0, 0.065, 0.04);
      rearHorn.rotation.x = 0.18;

      [-0.014, 0.014].forEach((lx) => {
        const ear = new THREE.Mesh(shared.coneGeo, goldM);
        ear.scale.set(0.0032, 0.009, 0.0032);
        ear.position.set(lx * 0.72, 0.069, 0.024);
        ear.rotation.z = -lx * 14;
        rhinoGroup.add(ear);
        [-0.02, 0.018].forEach((lz) => {
          const leg = new THREE.Mesh(shared.cylinderGeo, goldM);
          leg.scale.set(0.0052, 0.02, 0.0052);
          leg.position.set(lx, 0.038, lz);
          rhinoGroup.add(leg);
        });
      });

      const tail = new THREE.Mesh(shared.cylinderGeo, goldM);
      tail.scale.set(0.0026, 0.016, 0.0026);
      tail.position.set(0, 0.048, -0.039);
      tail.rotation.x = -0.35;

      rhinoGroup.add(
        plinthLower,
        plinthCap,
        rhinoBody,
        rhinoShoulder,
        rhinoHead,
        frontHorn,
        rearHorn,
        tail
      );
      root.add(rhinoGroup);

      addInstancedTrees(
        root,
        shared,
        [
          {
            x: -0.95,
            y: hFn(-0.95, 0.62),
            z: 0.62,
            scale: 0.08,
            color: '#4e752a',
            style: 'acacia',
          },
          {
            x: -0.82,
            y: hFn(-0.82, -0.78),
            z: -0.78,
            scale: 0.075,
            color: '#587d32',
            style: 'acacia',
          },
          {
            x: 0.85,
            y: hFn(0.85, -0.68),
            z: -0.68,
            scale: 0.078,
            color: '#4e752a',
            style: 'acacia',
          },
          { x: 0.12, y: hFn(0.12, 0.88), z: 0.88, scale: 0.068, color: '#557d2e', style: 'acacia' },
        ],
        localMaterials
      );
      addLocalMistPlume(0, 1.38, 0, 1.9, 0.44, '#f5d29c', 0.18, -0.45, 0.4);
    });
  }

  // A few sites carry a modelled room where the generic strata cut is not
  // enough to tell their story. The site data selects the builder; the room is
  // decorated after the terrain exists so it can sit inside the cut block.
  const buildInterior = spec.bespokeInterior && BESPOKE_INTERIORS[spec.bespokeInterior];
  if (buildInterior) {
    postDecorators.push((hFn) =>
      buildInterior({
        root,
        shared,
        hFn,
        trackMat,
        trackGlowMat,
        localGeometries,
        localMaterials,
        extraWaterMats,
        sliceTicks,
      })
    );
  }

  const terrainHeightAt = createTriangulatedTerrainSampler(terrainCfg.heightAt, {
    halfExtent: SLICE_HALF,
    segments: terrainCfg.segments ?? 44,
    baseY: terrainCfg.baseY,
  });
  roadHeightSink = terrainHeightAt;
  terrainHeightSink = terrainHeightAt;
  terrainNormalSink = terrainHeightAt.normalAt;
  roadRibbonSink = [];
  let builtTerrain: ReturnType<typeof buildTerrainAndWaterMeshes>;
  try {
    builtTerrain = buildTerrainAndWaterMeshes(shared, name, {
      ...terrainCfg,
      heightAt: terrainHeightAt,
    });
    localGeometries.push(...builtTerrain.localGeometries);
    root.add(builtTerrain.terrainMesh);
    if (builtTerrain.waterTopMesh) root.add(builtTerrain.waterTopMesh);
    if (builtTerrain.waterWallMesh) root.add(builtTerrain.waterWallMesh);

    for (const dec of postDecorators) {
      dec(terrainHeightAt);
    }
  } finally {
    // Clear module-level sinks even if a slice decorator throws so subsequent
    // slices never inherit stale samplers/arrays.
    roadLampSink = null;
    roadMaterialSink = null;
    roadHeightSink = null;
    terrainHeightSink = null;
    terrainNormalSink = null;
    roadRibbonSink = null;
  }
  // Street furniture lamps sampled from the curated road ribbons. Reuses the
  // diorama instanced hardware/bulb/pool shaders without promoting a light or
  // queuing contact stamps — the hero-only 4-light pool is untouched.
  if (sliceLamps.length) {
    addStreetLampSet(root, sliceLamps, { anchors: false, contactShadows: false });
  }

  // Hovering instanced stylised cloud clusters above the slice (GPU drift/bob)
  const cloudLayer = createSliceCloudLayer(shared, seed, maxTopY, terrainHeightAt);
  const cloudGroup = cloudLayer.group;
  root.add(cloudGroup);

  // Brass/gold hollow square focus rim sitting flush beneath the cutaway block
  const ringFrameGeo = new THREE.RingGeometry(1.56, 1.66, 4);
  ringFrameGeo.rotateZ(Math.PI * 0.25);
  ringFrameGeo.rotateX(-Math.PI * 0.5);
  localGeometries.push(ringFrameGeo);
  const ringMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e8b04a',
      emissive: '#e8b04a',
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.35,
    })
  );
  const ringMesh = new THREE.Mesh(ringFrameGeo, ringMat);
  ringMesh.position.y = -0.02;
  ringMesh.renderOrder = 1;
  ringMesh.visible = false;
  root.add(ringMesh);

  for (let i = 0; i < localMaterials.length; i++) {
    const mat = localMaterials[i];
    if (mat instanceof THREE.MeshStandardMaterial) {
      patchPlacesVolumetricFog(mat, shared.env);
    }
  }

  // Invisible bounding hit-box for fast, crisp raycast picking across all 24 islands
  const hitGeo = new THREE.BoxGeometry(3.15, 2.55, 3.15);
  localGeometries.push(hitGeo);
  const hitMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitBox = new THREE.Mesh(hitGeo, hitMat);
  hitBox.position.y = 1.15;
  hitBox.userData.landmarkIndex = spec.landmarkIndex;
  hitBox.userData.sliceIndex = seed;
  hitBox.userData.noGroundHit = true;
  root.add(hitBox);

  let lastRoadWet = -1;
  const tick = (elapsed: number, litStrength: number) => {
    cloudLayer.tick(elapsed);
    const wet = Math.max(0, Math.min(1, WU.rain.value));
    if (Math.abs(wet - lastRoadWet) > 0.01) {
      lastRoadWet = wet;
      for (const road of roadMaterials) {
        road.roughness = 0.84 - wet * 0.42;
        road.clearcoat = 0.08 + wet * 0.56;
        road.clearcoatRoughness = 0.58 - wet * 0.36;
      }
    }
    for (let i = 0; i < glowMats.length; i++) {
      glowMats[i].emissiveIntensity = 0.28 + litStrength * 1.5;
    }
    // Vehicle lamps are night-only: unlike windows they must not glow at noon.
    headlightMat.emissiveIntensity = litStrength * 1.8;
    for (let i = 0; i < sliceTicks.length; i++) {
      sliceTicks[i](elapsed, litStrength);
    }
  };

  return {
    spec,
    root,
    hitBox,
    ringMesh,
    cloudGroup,
    waterMats: [...builtTerrain.waterMats, ...extraWaterMats],
    glowMats,
    waterLevel: terrainCfg.waterLevel,
    tick,
    dispose: () => {
      localGeometries.forEach((g) => g.dispose());
      localMaterials.forEach((m) => m.dispose());
      cloudLayer.dispose();
    },
  };
}
