import * as THREE from 'three';
import { fillFbm2GridViewFast } from '../lib/rustWasmBridge';
import { getCachedFbm2Grid } from '../lib/terrainWorkerClient';
import { getSeasonMonth, isSpeciesBlooming, PLANT_SPECIES, type PlantSpecies } from '../lib/season';
import {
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
import { LANDMARKS } from '../data/landmarks';
import { buildPlacesPedestal } from './placesPedestal';
import { createCloudPuffMesh } from './placesClouds';
import {
  buildAnimatedCascade,
  buildBaobabTree,
  buildBareWinterTree,
  buildBoardwalkSection,
  buildCapeDutchManor,
  buildCutawayPipesAndCulverts,
  buildDetailedHouse,
  buildEdgePebbleCollar,
  buildLayeredConifer,
  buildLilyPadCluster,
  buildNileCrocodile,
  buildOverhangingRimTufts,
  buildPowerPoleLine,
  buildRimBreezeParticles,
  buildRooftopWaterTower,
  buildSuspensionBridge,
  buildXhosaRondavel,
  type KitTrackers,
} from './placesDioramaKit';
import {
  buildCliffScreeFan,
  buildCoastalSurfBreak,
  buildCutawayStrataOutcrops,
  buildCutawaySubsurfaceDetails,
  buildKarooWindpump,
  buildRooftopMicroClutter,
  buildStoneArchFootbridge,
  buildStreetMicroProps,
  buildTimberJettyAndKayak,
  buildWarmPortalHalo,
} from './placesDioramaExtras';
import { applyMicroDetail } from './detailPass';
import {
  getBrushedNormalTexture,
  getBrushedRoughnessTexture,
  getStoneBumpTexture,
  getStoneNormalTexture,
  getSurfaceRoughnessTexture,
  getWoodBumpTexture,
  getWoodNormalTexture,
  grassWindy,
  normalMapsActive,
  windy,
  WU,
} from './shaders';
import {
  createCutawayWaterTopMaterial,
  createCutawayWaterWallMaterial,
  createSliceMistMaterial,
  getOrlandoMuralTexture,
  patchPlacesVolumetricFog,
  type CutawayWaterOptions,
} from './placesShaders';
import {
  clamp01,
  createSliceSharedAssets,
  fbm2,
  hashSeed,
  noise2,
  smoothstep,
  type BuiltPlaceSlice,
  type SliceSharedAssets,
} from './placesSliceAssets';

import { PLACE_SLICE_SPECS, SLICE_HALF, type PlaceSliceSpec } from '../data/placeSliceSpecs';
export { PLACE_SLICE_SPECS, SLICE_HALF, type PlaceSliceSpec };
export { createSliceSharedAssets, type BuiltPlaceSlice, type SliceSharedAssets };

const UP_VECTOR = new THREE.Vector3(0, 1, 0);
const ROCK_NORMAL = new THREE.Vector3();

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
  const N = cfg.segments ?? 64;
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

  const microOrigin = -half * 2.6;
  const microStep = step * 2.6;
  const microGrid =
    getCachedFbm2Grid(N + 1, N + 1, microOrigin, microOrigin, microStep, microStep) ??
    fillFbm2GridViewFast(N + 1, N + 1, microOrigin, microOrigin, microStep, microStep);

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
      // Subtle mineral/soil tonal modulation driven by the batched Rust Wasm fBm2 grid.
      const micro = microGrid[iz * (N + 1) + ix] ?? 0.5;
      cTop.multiplyScalar(0.955 + micro * 0.09);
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
  const barkNormal = normalMapsActive() ? getWoodNormalTexture() : null;
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#6b533e',
    roughness: 0.9,
    bumpMap: getWoodBumpTexture(),
    bumpScale: 0.028,
    roughnessMap: getSurfaceRoughnessTexture('wood'),
    ...(barkNormal ? { normalMap: barkNormal, normalScale: new THREE.Vector2(0.58, 0.58) } : {}),
  });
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
      const th = t.scale * 1.48;
      trunkItems.push({
        x: t.x,
        y: t.y + th * 0.42,
        z: t.z,
        sx: t.scale * 0.4,
        sy: th * 0.9,
        r: seedA,
      });
      // Three gnarled spreading savannah limbs supporting layered flat-topped umbrella tiers
      for (let k = 0; k < 3; k++) {
        const ang = seedB * 6.28 + k * 2.09;
        const off = t.scale * (0.48 + (k % 2) * 0.16);
        const cx = t.x + Math.cos(ang) * off;
        const cy = t.y + th + (k === 0 ? 0.018 : -0.012);
        const cz = t.z + Math.sin(ang) * off;
        trunkItems.push(
          addLimb(
            t.x,
            t.y + th * 0.56,
            t.z,
            cx * 0.92 + t.x * 0.08,
            cy - t.scale * 0.05,
            cz * 0.92 + t.z * 0.08,
            t.scale * 0.14
          )
        );
        puffItems.push({
          x: cx,
          y: cy,
          z: cz,
          sx: t.scale * (k === 0 ? 1.55 : 1.18),
          sy: t.scale * 0.21,
          sz: t.scale * (k === 0 ? 1.48 : 1.12),
          rx: 0.06,
          ry: ang,
          color: t.color,
        });
      }
      // Crown apex flat pancake bridging the three boughs
      puffItems.push({
        x: t.x,
        y: t.y + th + t.scale * 0.16,
        z: t.z,
        sx: t.scale * 1.65,
        sy: t.scale * 0.18,
        sz: t.scale * 1.58,
        rx: 0.04,
        ry: seedA * 6.28,
        color: t.color,
      });
    } else if (st === 'quiver') {
      const th = t.scale * 2.05;
      trunkItems.push({
        x: t.x,
        y: t.y + th * 0.44,
        z: t.z,
        sx: t.scale * 0.56,
        sy: th * 0.9,
        r: seedA,
      });
      // Dichotomously forked quiver-tree (kokerboom) Y-limbs & five desert rosette leaf tufts
      for (let k = 0; k < 3; k++) {
        const ang = seedA * 6.28 + k * 2.09;
        const forkX = t.x + Math.cos(ang) * t.scale * 0.34;
        const forkY = t.y + th * 0.96;
        const forkZ = t.z + Math.sin(ang) * t.scale * 0.34;
        trunkItems.push(addLimb(t.x, t.y + th * 0.72, t.z, forkX, forkY, forkZ, t.scale * 0.22));
        for (const sub of [-0.45, 0.45]) {
          const tipAng = ang + sub;
          const tipX = forkX + Math.cos(tipAng) * t.scale * 0.24;
          const tipY = forkY + t.scale * 0.26;
          const tipZ = forkZ + Math.sin(tipAng) * t.scale * 0.24;
          trunkItems.push(addLimb(forkX, forkY, forkZ, tipX, tipY, tipZ, t.scale * 0.13));
          puffItems.push({
            x: tipX,
            y: tipY + t.scale * 0.08,
            z: tipZ,
            sx: t.scale * 0.48,
            sy: t.scale * 0.36,
            sz: t.scale * 0.48,
            rx: 0.28,
            ry: tipAng,
            color: t.color,
          });
        }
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
  const rockNormal = normalMapsActive() ? getStoneNormalTexture() : null;
  const mat = new THREE.MeshPhysicalMaterial({
    roughness: 0.85,
    metalness: 0.03,
    clearcoat: 0.03,
    clearcoatRoughness: 0.28,
    bumpMap: getStoneBumpTexture(),
    bumpScale: 0.028,
    roughnessMap: getSurfaceRoughnessTexture('stone'),
    ...(rockNormal ? { normalMap: rockNormal, normalScale: new THREE.Vector2(0.65, 0.65) } : {}),
  });
  matsToDispose.push(mat);
  const mesh = new THREE.InstancedMesh(shared.rockGeo, mat, rocks.length);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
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
    mesh.setMatrixAt(i, dummy.matrix);
    c.set(r.color);
    c.offsetHSL(
      (hashSeed(i, 3) - 0.5) * 0.02,
      (hashSeed(i, 7) - 0.5) * 0.04,
      (hashSeed(i, 11) - 0.5) * 0.09
    );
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
 * Composite pitched-roof cottage with stone foundation plinth, overhanging eaves roof,
 * recessed daytime-dark/night-warm windows, doorway, and optional brick chimney pot.
 */
function makeGabledHouse(
  shared: SliceSharedAssets,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
  winMat: THREE.Material | null,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  chimney = false,
  trimMat?: THREE.Material,
  stoep = false
): THREE.Group {
  const fallbackTrim = trimMat ?? roofMat;
  const fallbackWin = winMat ?? shared.vehGlassMat;
  return buildDetailedHouse(
    {
      boxGeo: shared.boxGeo,
      cylinderGeo: shared.cylinderGeo,
      coneGeo: shared.coneGeo,
      sphereGeo: shared.sphereGeo,
      gableRoofGeo: shared.gableRoofGeo,
      foliageGeo: shared.foliageGeo,
      localGeometries: [],
      localMaterials: [],
    },
    {
      wallMat,
      roofMat,
      trimMat: fallbackTrim,
      winMat: fallbackWin,
      w,
      h,
      d,
      x,
      y,
      z,
      rotY,
      chimney,
      stoep,
    }
  );
}

function makeRondavel(
  shared: SliceSharedAssets,
  wallMat: THREE.Material,
  thatchMat: THREE.Material,
  baseMat: THREE.Material,
  x: number,
  y: number,
  z: number,
  r = 0.08,
  rotY = 0
): THREE.Group {
  return buildXhosaRondavel(
    {
      boxGeo: shared.boxGeo,
      cylinderGeo: shared.cylinderGeo,
      coneGeo: shared.coneGeo,
      sphereGeo: shared.sphereGeo,
      gableRoofGeo: shared.gableRoofGeo,
      foliageGeo: shared.foliageGeo,
      localGeometries: [],
      localMaterials: [],
    },
    {
      wallMat,
      trimBandMat: baseMat,
      thatchMat,
      doorMat: baseMat,
      x,
      y,
      z,
      radius: r,
      rotY,
    }
  );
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

  // Roof cap, 4 rims, and rear spare hub batched into one shared draw call.
  const canopy = new THREE.Mesh(shared.vehCanopyGeo, canopyMat);
  canopy.castShadow = true;
  g.add(canopy);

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
  const nightWindowMats: THREE.MeshStandardMaterial[] = [];
  const extraWaterMats: THREE.ShaderMaterial[] = [];
  const sliceTicks: Array<(elapsed: number, lit: number) => void> = [];

  const kit: KitTrackers = {
    boxGeo: shared.boxGeo,
    cylinderGeo: shared.cylinderGeo,
    coneGeo: shared.coneGeo,
    sphereGeo: shared.sphereGeo,
    gableRoofGeo: shared.gableRoofGeo,
    foliageGeo: shared.foliageGeo,
    localGeometries,
    localMaterials,
  };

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
    m.userData.noMicroDetail = true;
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
    mesh.userData.isMist = true;
    mesh.userData.noGroundHit = true;
    root.add(mesh);
    sliceTicks.push((elapsed) => {
      mistMat.uniforms.uOpacity.value =
        baseOpacity * (0.78 + 0.25 * Math.sin(elapsed * 0.9 + seed));
    });
    return mesh;
  };

  // Dark reflective glazing by day -> warm interior amber glow at dusk/night only
  const warmWindowMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#14202c',
      emissive: '#ffab3d',
      emissiveIntensity: 0,
      roughness: 0.06,
      metalness: 0.18,
      ior: 1.52,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.9,
    })
  );
  warmWindowMat.userData.noMicroDetail = true;
  nightWindowMats.push(warmWindowMat);
  // Vehicles get their own warm-white lamp material: kept dark by day via night-only curve.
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
  headlightMat.userData.noMicroDetail = true;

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

      // Old Harbour slipway pier & cliffside stone balustrade lookout overlooking Walker Bay
      const harborStoneM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8f8470', roughness: 0.88 })
      );
      const slipway = new THREE.Mesh(shared.boxGeo, harborStoneM);
      slipway.scale.set(0.32, 0.045, 0.14);
      slipway.position.set(0.06, 0.855, 0.56);
      slipway.rotation.set(0.08, -0.35, 0);
      slipway.castShadow = true;
      slipway.receiveShadow = true;
      root.add(slipway);

      for (const [bx, bz] of [
        [-0.28, -0.35],
        [-0.22, 0.05],
        [-0.25, 0.42],
      ]) {
        const dwarfWall = new THREE.Mesh(shared.boxGeo, harborStoneM);
        dwarfWall.scale.set(0.025, 0.036, 0.18);
        dwarfWall.position.set(bx, hFn(bx, bz) + 0.016, bz);
        root.add(dwarfWall);
      }

      // Sculpted Southern Right Whales (rostrum callosities, paddle pectorals, V-fluke + dual V-spout spray)
      const spoutMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#eef9ff',
          transparent: true,
          opacity: 0.72,
          roughness: 0.88,
          depthWrite: false,
        })
      );
      const whales: Array<{ g: THREE.Group; spoutL: THREE.Mesh; spoutR: THREE.Mesh }> = [];
      [
        { x: 0.68, z: 0.54, s: 1.05, rot: -0.65 },
        { x: 0.96, z: -0.18, s: 0.78, rot: 0.42 },
      ].forEach((w) => {
        const wg = buildHeroWhale(w.s * 0.36);
        wg.position.set(w.x, 0.83, w.z);
        wg.rotation.y = w.rot - Math.PI / 2;
        wg.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry) localGeometries.push(o.geometry);
        });
        const spoutL = new THREE.Mesh(shared.coneGeo, spoutMat);
        spoutL.scale.set(0.028 * w.s, 0.16 * w.s, 0.028 * w.s);
        spoutL.rotation.set(Math.PI, 0, -0.22);
        spoutL.position.set(0.14 * w.s, 0.09 * w.s, -0.015 * w.s);
        spoutL.userData.isMist = true;
        spoutL.userData.noGroundHit = true;

        const spoutR = new THREE.Mesh(shared.coneGeo, spoutMat);
        spoutR.scale.set(0.028 * w.s, 0.16 * w.s, 0.028 * w.s);
        spoutR.rotation.set(Math.PI, 0, 0.22);
        spoutR.position.set(0.14 * w.s, 0.09 * w.s, 0.015 * w.s);
        spoutR.userData.isMist = true;
        spoutR.userData.noGroundHit = true;

        wg.add(spoutL, spoutR);
        root.add(wg);
        whales.push({ g: wg, spoutL, spoutR });
      });

      // Localized salty ocean sea-spray mist along the bay cliff base
      addLocalMistPlume(0.18, 1.02, 0.2, 1.4, 0.55, '#e8f6ff', 0.3, -0.25, 0.78);

      sliceTicks.push((t) => {
        whales.forEach(({ g, spoutL, spoutR }, idx) => {
          const phase = t * 1.25 + idx * 2.4;
          const arc = Math.sin(phase);
          g.position.y = 0.81 + Math.max(-0.04, arc) * 0.15;
          g.rotation.z = Math.cos(phase) * 0.36;
          g.userData.animate?.(t * 1.1 + idx * 1.4, false);
          const spoutPulse = Math.max(0, Math.sin(phase * 0.8 + 0.5));
          const sy = (0.04 + spoutPulse * 0.17) * (idx === 0 ? 1 : 0.75);
          spoutL.scale.y = sy;
          spoutR.scale.y = sy;
          spoutL.visible = spoutPulse > 0.15;
          spoutR.visible = spoutPulse > 0.15;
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

      // Sculpted wet hippos + sculpted Nile Crocodiles on estuary sandbanks + wooden jetty walkway
      const crocMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#455136', roughness: 0.74 })
      );
      const crocRidgeMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#2b3421', roughness: 0.86 })
      );
      const estuaryDeckMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#7b5c3b', roughness: 0.88 })
      );
      root.add(buildBoardwalkSection(kit, estuaryDeckMat, -0.34, 0.8, -0.78, 0.42, 0.09, 0.45));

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
      const sliceCrocs = (
        [
          [0.24, -0.18, 0.6],
          [0.32, 0.46, -0.35],
        ] as const
      ).map(([cx, cz, rot]) => {
        const croc = buildNileCrocodile(
          kit,
          crocMat,
          crocRidgeMat,
          cx,
          Math.max(0.822, hFn(cx, cz) + 0.004),
          cz,
          rot,
          1.15
        );
        root.add(croc);
        return croc;
      });

      const boatGroup = new THREE.Group();
      boatGroup.name = 'slice:estuary-boat';
      const boatWhiteMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#ede8dc',
          roughness: 0.22,
          clearcoat: 0.86,
          clearcoatRoughness: 0.1,
          envMapIntensity: 1.45,
        })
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
      const wheelhouse = new THREE.Mesh(shared.boxGeo, shared.vehGlassMat);
      wheelhouse.scale.set(0.052, 0.022, 0.036);
      wheelhouse.position.set(0, 0.033, 0.016);
      const canopy = new THREE.Mesh(shared.boxGeo, canopyMat);
      canopy.scale.set(0.078, 0.01, 0.114);
      canopy.position.set(0, 0.056, -0.016);
      const canopyTrim = new THREE.Mesh(shared.boxGeo, boatTrimMat);
      canopyTrim.scale.set(0.082, 0.004, 0.118);
      canopyTrim.position.set(0, 0.062, -0.016);
      const roofRaft = new THREE.Mesh(shared.cylinderGeo, boatWhiteMat);
      roofRaft.rotation.z = Math.PI * 0.5;
      roofRaft.scale.set(0.009, 0.026, 0.009);
      roofRaft.position.set(0, 0.069, -0.038);
      const bowRail = new THREE.Mesh(shared.boxGeo, boatWhiteMat);
      bowRail.scale.set(0.032, 0.008, 0.004);
      bowRail.position.set(0, 0.022, 0.068);
      boatGroup.add(hull, deckTrim, wheelhouse, canopy, canopyTrim, roofRaft, bowRail);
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
        sliceCrocs.forEach((cg, i) => {
          cg.userData.animate?.(t + i * 1.7);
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

      // Lowveld granite koppie boulder tor + red-clay macrotermes termite mound
      const koppieRocks = [
        [-0.86, -0.92, 0.24, 0.22, 0.2],
        [-0.74, -0.84, 0.18, 0.18, 0.16],
        [-0.95, -0.78, 0.17, 0.14, 0.15],
        [0.98, -0.96, 0.2, 0.18, 0.18],
      ].map(([rx, rz, sx, sy, sz], i) => ({
        x: rx,
        y: hFn(rx, rz) + sy * 0.22,
        z: rz,
        sx,
        sy,
        sz,
        ry: i * 1.1,
        color: i % 2 === 0 ? '#9c7858' : '#856549',
      }));
      addInstancedRocks(root, shared, koppieRocks, localMaterials);

      const moundMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#b55c31', roughness: 0.92 })
      );
      const ty = hFn(-0.85, 0.32);
      const mainSpire = new THREE.Mesh(shared.coneGeo, moundMat);
      mainSpire.scale.set(0.065, 0.18, 0.065);
      mainSpire.position.set(-0.85, ty + 0.085, 0.32);
      mainSpire.castShadow = true;
      const sideSpire = new THREE.Mesh(shared.coneGeo, moundMat);
      sideSpire.scale.set(0.04, 0.12, 0.04);
      sideSpire.position.set(-0.8, ty + 0.055, 0.35);
      root.add(mainSpire, sideSpire);

      const trees: TreePlacement[] = [];
      for (let i = 0; i < 54; i++) {
        const rx = -1.36 + hashSeed(i, 11) * 2.72;
        const rz = -1.36 + hashSeed(i, 12) * 2.72;
        const ry = hFn(rx, rz);
        if (ry > 0.88 && Math.hypot(rx - 0.25, rz - 0.82) > 0.85) {
          trees.push({
            x: rx,
            y: ry,
            z: rz,
            scale: 0.055 + hashSeed(i, 13) * 0.052,
            color: i % 3 === 0 ? '#55752a' : '#3d5c20',
            style: i % 3 === 0 ? 'acacia' : 'bush',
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

      // Concrete foundation basin rings + diagonal V-strut columns + suspended bungee catwalk with hanger cables
      const strutM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#6b675f', roughness: 0.72, metalness: 0.25 })
      );
      [
        [0.24, t1y, -0.3],
        [0.84, t2y, -0.35],
      ].forEach(([tx, ty, tz]) => {
        const basin = new THREE.Mesh(shared.cylinderGeo, strutM);
        basin.scale.set(0.285, 0.045, 0.285);
        basin.position.set(tx, ty + 0.015, tz);
        root.add(basin);
        for (let s = 0; s < 12; s++) {
          const ang = (s / 12) * Math.PI * 2;
          const col = new THREE.Mesh(shared.cylinderGeo, strutM);
          col.scale.set(0.011, 0.115, 0.011);
          col.position.set(tx + Math.cos(ang) * 0.25, ty + 0.04, tz + Math.sin(ang) * 0.25);
          col.rotation.z = Math.cos(ang) * 0.22;
          col.rotation.x = -Math.sin(ang) * 0.22;
          root.add(col);
        }
      });

      const bridgeM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#d7c49e', roughness: 0.48, metalness: 0.55 })
      );
      const bridgeY = Math.max(t1y, t2y) + 0.91;
      const bridge = new THREE.Mesh(shared.boxGeo, bridgeM);
      bridge.scale.set(0.62, 0.024, 0.064);
      bridge.position.set(0.54, bridgeY, -0.32);
      const bungeePod = new THREE.Mesh(shared.boxGeo, strutM);
      bungeePod.scale.set(0.11, 0.046, 0.11);
      bungeePod.position.set(0.54, bridgeY, -0.32);
      const railBar = new THREE.Mesh(shared.boxGeo, bridgeM);
      railBar.scale.set(0.62, 0.01, 0.072);
      railBar.position.set(0.54, bridgeY + 0.032, -0.32);
      root.add(bridge, bungeePod, railBar);

      // Leveled Soweto soccer pitch pad + perimeter lines, halfway line, penalty boxes & proper goalframes
      const pitchY = Math.max(hFn(-0.34, -0.78), hFn(-0.34, -0.62)) + 0.02;
      const pitchPlinth = new THREE.Mesh(
        shared.boxGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#7b6b54', roughness: 0.9 }))
      );
      pitchPlinth.scale.set(0.54, 0.07, 0.38);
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
      halfLine.scale.set(0.012, 0.024, 0.32);
      halfLine.position.set(-0.34, pitchY + 0.018, -0.78);
      const touchTop = new THREE.Mesh(shared.boxGeo, whiteLineM);
      touchTop.scale.set(0.47, 0.024, 0.012);
      touchTop.position.set(-0.34, pitchY + 0.018, -0.935);
      const touchBot = touchTop.clone();
      touchBot.position.z = -0.625;
      const goalL = new THREE.Mesh(shared.boxGeo, whiteLineM);
      goalL.scale.set(0.02, 0.038, 0.11);
      goalL.position.set(-0.57, pitchY + 0.032, -0.78);
      const goalR = goalL.clone();
      goalR.position.x = -0.11;
      root.add(pitchPlinth, pitch, halfLine, touchTop, touchBot, goalL, goalR);

      // Rear ridge steel transmission pylons + overhead power cables
      const pylonM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8c949c', roughness: 0.3, metalness: 0.82 })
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
        new THREE.MeshPhysicalMaterial({
          color: '#f3f1ea',
          roughness: 0.24,
          metalness: 0.1,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
          envMapIntensity: 1.4,
        })
      );
      const taxiTop = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#3b82b8',
          roughness: 0.26,
          metalness: 0.15,
          clearcoat: 0.82,
          clearcoatRoughness: 0.14,
          envMapIntensity: 1.4,
        })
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
        smoothstep(0.05, 1.15, -x - z * 0.35) * (0.72 + Math.sin(z * 2.1) * 0.18) +
        smoothstep(0.15, 1.25, -z + x * 0.4) * 0.46;
      const sandCove =
        Math.exp(-Math.pow((x + 0.3) * 2.2, 2) - Math.pow((z + 0.55) * 2.1, 2)) * 0.24;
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
        else if (h < 0.88 && x < 0.2 && z < -0.1) out.set('#e5d1a3');
        else if (slope > 0.45) out.set('#5e5a53');
        else out.set('#4c872b');
      },
    };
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
        new THREE.MeshStandardMaterial({ color: '#504b44', roughness: 0.92 })
      );
      const shaleRibMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#6b6356', roughness: 0.88 })
      );
      const stackMesh = new THREE.Mesh(archGeo, stackMat);
      stackMesh.position.set(0.46, 0.95, 0.46);
      stackMesh.rotation.y = 0.68;
      stackMesh.castShadow = true;
      stackMesh.receiveShadow = true;
      root.add(stackMesh);

      // Horizontal sedimentary shale ledges framing sea-stack arch + crashing foam surge inside arch
      for (const sy of [0.88, 1.09, 1.23]) {
        const ledge = new THREE.Mesh(shared.boxGeo, shaleRibMat);
        ledge.scale.set(0.76 - (sy - 0.88) * 0.4, 0.035, 0.4);
        ledge.position.set(0.46, sy, 0.46);
        ledge.rotation.y = 0.68;
        root.add(ledge);
      }

      const cap = new THREE.Mesh(
        shared.foliageGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#457e27', roughness: 0.9 }))
      );
      cap.scale.set(0.46, 0.085, 0.24);
      cap.position.set(0.46, 1.36, 0.46);
      cap.rotation.y = 0.68;
      root.add(cap);

      const wallMats = ['#ebe4d8', '#d7e3eb', '#e8d7be'].map((c) =>
        trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.84 }))
      );
      const baseMats = ['#2c6975', '#6e4e3a', '#48545c'].map((c) =>
        trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }))
      );
      const thatchM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8f754d', roughness: 0.92 })
      );
      [
        [-0.95, 0.85, 0.4],
        [-1.12, 0.48, -0.3],
        [-0.78, 0.18, 0.2],
        [-0.92, -0.58, 0.8],
        [-0.44, -0.96, 0.6],
        [0.18, -1.04, -0.5],
      ].forEach(([rx, rz, rot], idx) => {
        root.add(
          makeRondavel(
            shared,
            wallMats[idx % wallMats.length],
            thatchM,
            baseMats[idx % baseMats.length],
            rx,
            hFn(rx, rz),
            rz,
            0.072,
            rot
          )
        );
      });

      // Coastal cliff boulders + churning Wild Coast sea-arch surf spray
      addInstancedRocks(
        root,
        shared,
        [
          [-0.22, -0.18, 0.15],
          [-0.78, -0.76, 0.16],
          [0.08, -0.58, 0.14],
        ].map(([rx, rz, rs], idx) => ({
          x: rx,
          y: Math.max(0.75, hFn(rx, rz)) + rs * 0.15,
          z: rz,
          sx: rs * 1.25,
          sy: rs * 0.72,
          sz: rs,
          ry: idx * 1.1,
          color: '#57524a',
        })),
        localMaterials
      );
      addLocalMistPlume(0.36, 0.94, 0.34, 1.05, 0.46, '#e8f8ff', 0.42, -0.28, 0.65);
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
            y: hFn(fx, fz) + 0.01,
            z: fz,
            scale: 0.02 + hashSeed(i, 63) * 0.017,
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

      // Stone shepherd farmstead + Nama reed matjieshuis + multi-blade windpump + water reservoir tank
      const stoneM = trackMat(new THREE.MeshStandardMaterial({ color: '#8f7d69', roughness: 0.9 }));
      const roofM = trackMat(new THREE.MeshStandardMaterial({ color: '#5c544b', roughness: 0.85 }));
      const reedMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#b59c6c', roughness: 0.94 })
      );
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
          0.5,
          true
        )
      );

      // Authentic Namaqualand domed reed matjieshuis hut + stone reservoir tank
      const matjiesY = hFn(-0.45, -0.52);
      const matjies = new THREE.Mesh(shared.sphereGeo, reedMat);
      matjies.scale.set(0.085, 0.068, 0.085);
      matjies.position.set(-0.45, matjiesY + 0.032, -0.52);
      matjies.castShadow = true;
      root.add(matjies);

      const tank = new THREE.Mesh(shared.cylinderGeo, steelM);
      tank.scale.set(0.065, 0.055, 0.065);
      tank.position.set(0.08, hFn(0.08, -0.62) + 0.025, -0.62);
      root.add(tank);

      const wy = hFn(0.18, -0.56);
      const pylon = new THREE.Mesh(shared.coneGeo, steelM);
      pylon.scale.set(0.034, 0.25, 0.034);
      pylon.position.set(0.18, wy + 0.125, -0.56);
      const rotor = new THREE.Group();
      rotor.position.set(0.18, wy + 0.245, -0.535);
      for (let b = 0; b < 8; b++) {
        const blade = new THREE.Mesh(shared.boxGeo, steelM);
        blade.scale.set(0.011, 0.072, 0.004);
        blade.rotation.z = (b * Math.PI) / 4;
        rotor.add(blade);
      }
      const tailVane = new THREE.Mesh(shared.boxGeo, steelM);
      tailVane.scale.set(0.004, 0.035, 0.068);
      tailVane.position.set(0.18, wy + 0.245, -0.61);
      root.add(pylon, rotor, tailVane);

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
        new THREE.MeshPhysicalMaterial({
          color: '#f2f0ea',
          roughness: 0.26,
          clearcoat: 0.78,
          clearcoatRoughness: 0.14,
          envMapIntensity: 1.35,
        })
      );
      const truckMats = ['#c94436', '#ebe9e1', '#d9d4c7'].map((color) =>
        trackMat(
          new THREE.MeshPhysicalMaterial({
            color,
            roughness: 0.26,
            metalness: 0.12,
            clearcoat: 0.82,
            clearcoatRoughness: 0.12,
            envMapIntensity: 1.4,
          })
        )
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
      const trimM = trackMat(new THREE.MeshStandardMaterial({ color: '#3b3730', roughness: 0.82 }));
      const thatchM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8f754d', roughness: 0.92 })
      );
      const redBarrierM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#c43e32', roughness: 0.55 })
      );
      const whiteBarrierM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f2efe7', roughness: 0.55 })
      );

      // Sani Top Stone Chalet + Basotho stone mokhoro rondavels + border post boom barrier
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
        ),
        buildXhosaRondavel(kit, {
          wallMat: stoneM,
          trimBandMat: trimM,
          thatchMat: thatchM,
          doorMat: trimM,
          x: 0.72,
          y: hFn(0.72, -1.04),
          z: -1.04,
          radius: 0.068,
          rotY: 0.35,
        }),
        buildXhosaRondavel(kit, {
          wallMat: stoneM,
          trimBandMat: trimM,
          thatchMat: thatchM,
          doorMat: trimM,
          x: 1.24,
          y: hFn(1.24, -0.76),
          z: -0.76,
          radius: 0.06,
          rotY: -0.4,
        })
      );

      // Lesotho border control boom gate beside upper summit pass
      const gateY = hFn(0.74, -0.72);
      const gatePost = new THREE.Mesh(shared.boxGeo, whiteBarrierM);
      gatePost.scale.set(0.022, 0.085, 0.022);
      gatePost.position.set(0.76, gateY + 0.04, -0.72);
      const boomArm = new THREE.Mesh(shared.boxGeo, redBarrierM);
      boomArm.scale.set(0.14, 0.014, 0.012);
      boomArm.position.set(0.7, gateY + 0.072, -0.78);
      boomArm.rotation.y = 0.55;
      root.add(gatePost, boomArm);

      // High-altitude escarpment basalt crags firmly embedded in slope + snow-dusted gullies
      const crags = [
        [-0.22, -0.88, 0.22, 0.28, 0.16],
        [0.45, -0.95, 0.24, 0.26, 0.18],
        [-0.95, -0.45, 0.2, 0.24, 0.18],
        [0.82, -0.25, 0.18, 0.2, 0.16],
        [-0.75, 0.65, 0.14, 0.14, 0.14],
        [0.78, 0.72, 0.15, 0.14, 0.14],
      ].map(([rx, rz, sx, sy, sz], i) => ({
        x: rx,
        y: hFn(rx, rz) + sy * 0.05,
        z: rz,
        sx,
        sy,
        sz,
        ry: i * 1.1,
        color: i < 3 ? '#6c6e69' : '#52534d',
      }));
      addInstancedRocks(root, shared, crags, localMaterials);

      // Winter highland snow patches nestled in sheltered summit hollows
      const snowM = trackMat(new THREE.MeshStandardMaterial({ color: '#eef4fa', roughness: 0.7 }));
      [
        [-0.42, -0.95, 0.16, 0.1],
        [0.12, -1.06, 0.18, 0.12],
        [-1.02, -0.68, 0.14, 0.09],
      ].forEach(([sx, sz, sw, sd]) => {
        const snowPatch = new THREE.Mesh(shared.sphereGeo, snowM);
        snowPatch.scale.set(sw, 0.018, sd);
        snowPatch.position.set(sx, hFn(sx, sz) + 0.008, sz);
        root.add(snowPatch);
      });

      const shrubs: TreePlacement[] = [];
      for (let i = 0; i < 26; i++) {
        const rx = -1.25 + hashSeed(i, 91) * 2.5;
        const rz = -0.3 + hashSeed(i, 92) * 1.5;
        const ry = hFn(rx, rz);
        if (Math.abs(rx) > 0.65) {
          shrubs.push({ x: rx, y: ry, z: rz, scale: 0.044, color: '#416b26', style: 'bush' });
        }
      }
      addInstancedTrees(root, shared, shrubs, localMaterials);

      const saniCascade = buildAnimatedCascade(kit, {
        width: 0.068,
        height: 0.64,
        depthBend: 0.04,
        x: -0.74,
        y: hFn(-0.74, 0.22) + 0.03,
        z: 0.22,
        tiltX: -0.46,
      });
      root.add(saniCascade.mesh);
      sliceTicks.push((t) => saniCascade.tick(t));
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
    postDecorators.push((hFn) => {
      const whiteM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.84 })
      );
      const thatchM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#3b3733', roughness: 0.92 })
      );
      const slateTrimM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#58534a', roughness: 0.85 })
      );
      const greenShutterM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#274a34', roughness: 0.78 })
      );
      const hy = hFn(-0.62, -0.28);
      root.add(
        buildCapeDutchManor(kit, {
          wallMat: whiteM,
          thatchMat: thatchM,
          trimMat: slateTrimM,
          shutterMat: greenShutterM,
          winMat: warmWindowMat,
          x: -0.62,
          y: hy,
          z: -0.28,
          rotY: 0.75,
          scale: 1.04,
        }),
        makeGabledHouse(
          shared,
          whiteM,
          thatchM,
          warmWindowMat,
          0.22,
          0.115,
          0.15,
          -0.96,
          hFn(-0.96, 0.05),
          0.05,
          0.75,
          true
        )
      );

      // Trellised Groot Constantia vineyard rows with wooden end-posts & leafy vine cordons
      const vineMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#4f7a26', roughness: 0.88 })
      );
      const postMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#6b4c33', roughness: 0.9 })
      );
      for (let r = 0; r < 7; r++) {
        const vx = -0.62 + r * 0.15;
        const vz = 0.72 + (r % 2) * 0.04;
        const vy = hFn(vx, vz);
        const vg = new THREE.Group();
        vg.position.set(vx, vy, vz);
        vg.rotation.y = 0.72;
        const row = new THREE.Mesh(shared.boxGeo, vineMat);
        row.scale.set(0.046, 0.046, 0.76);
        row.position.y = 0.036;
        row.castShadow = true;
        vg.add(row);
        for (const pz of [-0.39, 0, 0.39]) {
          const p = new THREE.Mesh(shared.cylinderGeo, postMat);
          p.scale.set(0.008, 0.068, 0.008);
          p.position.set(0, 0.034, pz);
          vg.add(p);
        }
        root.add(vg);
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
    postDecorators.push((hFn) => {
      const whiteM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f3f2ed', roughness: 0.75 })
      );
      const redM = trackMat(new THREE.MeshStandardMaterial({ color: '#cc3b2b', roughness: 0.6 }));
      const darkTrimM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#2b3038', roughness: 0.65 })
      );
      const ly = hFn(-0.34, -0.78);
      // 1860 Old Upper Cape Point Lighthouse + octagonal plinth + iron gallery + red lantern cupola
      const upperPlinth = new THREE.Mesh(shared.cylinderGeo, whiteM);
      upperPlinth.scale.set(0.072, 0.045, 0.072);
      upperPlinth.position.set(-0.34, ly + 0.02, -0.78);
      const tower = new THREE.Mesh(shared.cylinderGeo, whiteM);
      tower.scale.set(0.054, 0.25, 0.054);
      tower.position.set(-0.34, ly + 0.125, -0.78);
      tower.castShadow = true;
      const gallery = new THREE.Mesh(shared.cylinderGeo, darkTrimM);
      gallery.scale.set(0.082, 0.018, 0.082);
      gallery.position.set(-0.34, ly + 0.225, -0.78);
      const cap = new THREE.Mesh(shared.coneGeo, redM);
      cap.scale.set(0.072, 0.06, 0.072);
      cap.position.set(-0.34, ly + 0.285, -0.78);
      const beaconMat = trackGlowMat('#ffe58c', '#ffb63b', 1.35);
      const lantern = new THREE.Mesh(shared.sphereGeo, beaconMat);
      lantern.scale.setScalar(0.044);
      lantern.position.set(-0.34, ly + 0.25, -0.78);
      root.add(upperPlinth, tower, gallery, cap, lantern);

      // 1919 Lower Active Dias Point Lighthouse perched on the lower cliff edge
      const diasY = hFn(0.24, -0.42);
      const diasTower = new THREE.Mesh(shared.cylinderGeo, whiteM);
      diasTower.scale.set(0.034, 0.14, 0.034);
      diasTower.position.set(0.24, diasY + 0.07, -0.42);
      diasTower.castShadow = true;
      const diasGallery = new THREE.Mesh(shared.cylinderGeo, darkTrimM);
      diasGallery.scale.set(0.048, 0.012, 0.048);
      diasGallery.position.set(0.24, diasY + 0.135, -0.42);
      const diasCap = new THREE.Mesh(shared.coneGeo, redM);
      diasCap.scale.set(0.042, 0.035, 0.042);
      diasCap.position.set(0.24, diasY + 0.168, -0.42);
      const diasLantern = new THREE.Mesh(shared.sphereGeo, beaconMat);
      diasLantern.scale.setScalar(0.025);
      diasLantern.position.set(0.24, diasY + 0.148, -0.42);
      root.add(diasTower, diasGallery, diasCap, diasLantern);

      // Dual-lobe volumetric rotating lighthouse beam (bright focused core + wide scattering haze)
      const beamMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: '#ffe594',
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const beamCoreMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: '#fff6d1',
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const beamPivot = new THREE.Group();
      beamPivot.position.set(-0.34, ly + 0.25, -0.78);
      const beam = new THREE.Mesh(shared.coneGeo, beamMat);
      beam.scale.set(0.28, 1.48, 0.28);
      beam.rotation.z = Math.PI * 0.5;
      beam.position.x = 0.74;
      const beamCore = new THREE.Mesh(shared.coneGeo, beamCoreMat);
      beamCore.scale.set(0.11, 1.38, 0.11);
      beamCore.rotation.z = Math.PI * 0.5;
      beamCore.position.x = 0.69;
      beamPivot.add(beam, beamCore);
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
      const funStation = makeGabledHouse(
        shared,
        whiteM,
        darkTrimM,
        warmWindowMat,
        0.13,
        0.075,
        0.095,
        -0.02,
        stationY,
        -0.34,
        0.64
      );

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
        beamMat.opacity = 0.015 + lit * 0.28;
        beamCoreMat.opacity = 0.02 + lit * 0.44;
      });
    });
  } else if (name === 'Augrabies Falls') {
    const heightAt = (x: number, z: number) => {
      const riverX = Math.sin(z * 1.4) * 0.16;
      const inGorge = Math.exp(-Math.pow((x - riverX) * 3.1, 2));
      const upperDrop = smoothstep(-0.18, 0.22, z);
      const floor = 1.08 - inGorge * (0.28 + upperDrop * 0.56);
      return floor + (1 - inGorge) * 0.36 + fbm2(x * 3.2, z * 3.2) * 0.14;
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
    postDecorators.push((hFn) => {
      const foamMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f2fbff',
          roughness: 0.45,
          transparent: true,
          opacity: 0.86,
          depthWrite: false,
        })
      );
      const upperStream = buildAnimatedCascade(kit, {
        width: 0.34,
        height: 1.05,
        depthBend: 0.02,
        x: 0.02,
        y: hFn(0.02, -0.58) + 0.02,
        z: -0.58,
        tiltX: -Math.PI * 0.49,
      });
      const mainCascade = buildAnimatedCascade(kit, {
        width: 0.28,
        height: 0.46,
        depthBend: 0.06,
        x: 0.04,
        y: 0.78,
        z: 0.02,
        tiltX: -0.32,
      });
      const sideCascadeA = buildAnimatedCascade(kit, {
        width: 0.12,
        height: 0.42,
        depthBend: 0.05,
        x: -0.2,
        y: 0.79,
        z: 0.1,
        tiltX: -0.32,
      });
      const sideCascadeB = buildAnimatedCascade(kit, {
        width: 0.1,
        height: 0.4,
        depthBend: 0.05,
        x: 0.26,
        y: 0.78,
        z: 0.12,
        tiltX: -0.32,
      });
      const foamPool = new THREE.Mesh(shared.cylinderGeo, foamMat);
      foamPool.scale.set(0.28, 0.028, 0.24);
      foamPool.position.set(0.04, 0.65, 0.16);
      foamPool.userData.isMist = true;
      foamPool.userData.noGroundHit = true;

      root.add(upperStream.mesh, mainCascade.mesh, sideCascadeA.mesh, sideCascadeB.mesh, foamPool);
      sliceTicks.push((t) => {
        upperStream.tick(t * 0.85);
        mainCascade.tick(t * 1.1);
        sideCascadeA.tick(t * 1.15 + 0.3);
        sideCascadeB.tick(t * 1.1 + 0.6);
        const surge = 1 + Math.sin(t * 3.1) * 0.065;
        foamPool.scale.set(0.28 * surge, 0.028, 0.24 * surge);
      });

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

      // Elevated timber gorge boardwalk + cantilevered viewing balcony overlooking main chute
      const woodM = trackMat(new THREE.MeshStandardMaterial({ color: '#7a5c3c', roughness: 0.85 }));
      root.add(
        buildBoardwalkSection(kit, woodM, -0.82, hFn(-0.82, -0.22), -0.22, 0.52, 0.088, 0.85),
        buildBoardwalkSection(kit, woodM, -0.54, hFn(-0.54, 0.24), 0.24, 0.48, 0.1, -0.14),
        buildBoardwalkSection(kit, woodM, -0.7, hFn(-0.7, 0.66), 0.66, 0.44, 0.088, -0.58)
      );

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
    postDecorators.push((hFn) => {
      // Sculpted Brandwag sandstone buttress cliffs + stratified horizontal sandstone cornice shelves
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
        // Flat sandstone strata ledge plate crowning each buttress
        cragRocks.push({
          x: sx,
          y: sy + h * 0.64,
          z: sz + 0.03,
          sx: w * 1.15,
          sy: 0.09,
          sz: d * 1.12,
          ry: idx * 0.5,
          color: '#e5ac66',
        });
      });
      addInstancedRocks(root, shared, cragRocks, localMaterials);

      // Winding Golden Gate pass road + red SUV + timber Brandwag viewpoint deck + guardrails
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
      const suvM = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#c44b38',
          roughness: 0.24,
          metalness: 0.22,
          ior: 1.52,
          clearcoat: 0.92,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.6,
        })
      );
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

      const deckWoodM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8f7254', roughness: 0.86 })
      );
      root.add(
        buildBoardwalkSection(kit, deckWoodM, -0.36, hFn(-0.36, 0.08) + 0.05, 0.08, 0.28, 0.14, 0.4)
      );
      for (let g = -3; g <= 3; g++) {
        const gx = g * 0.28;
        const gz = 0.76 + (g % 2) * 0.12;
        const post = new THREE.Mesh(shared.cylinderGeo, deckWoodM);
        post.scale.set(0.008, 0.042, 0.008);
        post.position.set(gx, hFn(gx, gz) + 0.02, gz);
        root.add(post);
      }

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

      const foxyWoodM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#876542', roughness: 0.86 })
      );
      root.add(
        buildBoardwalkSection(kit, foxyWoodM, -0.92, hFn(-0.92, 0.58), 0.58, 0.76, 0.095, -0.42),
        buildBoardwalkSection(kit, foxyWoodM, -0.66, hFn(-0.66, -0.26), -0.26, 0.96, 0.105, 0.14)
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
    postDecorators.push((hFn) => {
      const stoneM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#9a968e', roughness: 0.88 })
      );
      const slateM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#4c5258', roughness: 0.82 })
      );
      const darkBarM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.72 })
      );
      // Maximum Security Prison courtyard compound (H-wings, cell window recesses, 4 corner watchtowers, gatehouse)
      [
        [-0.05, 0.06, 0.48, 0.095, 0],
        [-0.05, 0.46, 0.48, 0.095, 0],
        [-0.25, 0.26, 0.095, 0.36, Math.PI * 0.5],
        [0.15, 0.26, 0.095, 0.36, Math.PI * 0.5],
      ].forEach(([wx, wz, sw, sd, rot]) => {
        const wy = hFn(wx, wz);
        const wall = new THREE.Mesh(shared.boxGeo, stoneM);
        wall.scale.set(sw, 0.095, sd);
        wall.position.set(wx, wy + 0.047, wz);
        wall.castShadow = true;
        wall.receiveShadow = true;
        const wingRoof = new THREE.Mesh(shared.boxGeo, slateM);
        wingRoof.scale.set(sw * 1.03, 0.016, sd * 1.03);
        wingRoof.position.set(wx, wy + 0.1, wz);
        root.add(wall, wingRoof);

        // Barred cell window recesses along courtyard block length
        for (let b = -1; b <= 1; b++) {
          const pane = new THREE.Mesh(shared.boxGeo, warmWindowMat);
          pane.scale.set(0.05, 0.032, 0.008);
          const ox = rot === 0 ? wx + b * 0.12 : wx + 0.048;
          const oz = rot === 0 ? wz + 0.048 : wz + b * 0.1;
          pane.position.set(ox, wy + 0.058, oz);
          pane.rotation.y = rot;
          root.add(pane);
        }
      });

      // 4 corner stone prison watchtower turrets
      for (const [tx, tz] of [
        [-0.28, 0.04],
        [0.18, 0.04],
        [-0.28, 0.48],
        [0.18, 0.48],
      ]) {
        const ty = hFn(tx, tz);
        const turret = new THREE.Mesh(shared.boxGeo, stoneM);
        turret.scale.set(0.068, 0.14, 0.068);
        turret.position.set(tx, ty + 0.07, tz);
        turret.castShadow = true;
        const cap = new THREE.Mesh(shared.coneGeo, slateM);
        cap.scale.set(0.056, 0.042, 0.056);
        cap.position.set(tx, ty + 0.16, tz);
        root.add(turret, cap);
      }

      // 1865 Robben Island Lighthouse (white tower, red daymark band, dark gallery rail, glowing beacon lantern)
      const ly = hFn(-0.46, -0.42);
      const lhWhiteM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f2f1ec', roughness: 0.75 })
      );
      const lhRedM = trackMat(new THREE.MeshStandardMaterial({ color: '#c4372d', roughness: 0.7 }));
      const lhBase = new THREE.Mesh(shared.cylinderGeo, lhWhiteM);
      lhBase.scale.set(0.045, 0.24, 0.045);
      lhBase.position.set(-0.46, ly + 0.12, -0.42);
      lhBase.castShadow = true;
      const band = new THREE.Mesh(shared.cylinderGeo, lhRedM);
      band.scale.set(0.048, 0.07, 0.048);
      band.position.set(-0.46, ly + 0.14, -0.42);
      const gallery = new THREE.Mesh(shared.cylinderGeo, darkBarM);
      gallery.scale.set(0.064, 0.012, 0.064);
      gallery.position.set(-0.46, ly + 0.235, -0.42);
      const lhBeacon = new THREE.Mesh(shared.sphereGeo, trackGlowMat('#ffe58c', '#ffb63b', 1.35));
      lhBeacon.scale.setScalar(0.032);
      lhBeacon.position.set(-0.46, ly + 0.258, -0.42);
      const lhCap = new THREE.Mesh(shared.coneGeo, lhRedM);
      lhCap.scale.set(0.052, 0.042, 0.052);
      lhCap.position.set(-0.46, ly + 0.292, -0.42);
      root.add(lhBase, band, gallery, lhBeacon, lhCap);

      // Murray's Bay harbour stone breakwater + timber jetty extension + shoreline boulders
      const jetty = new THREE.Mesh(shared.boxGeo, stoneM);
      jetty.scale.set(0.45, 0.04, 0.068);
      jetty.position.set(1.02, 0.8, 0.25);
      root.add(jetty);
      const jettyWoodM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#785a3a', roughness: 0.88 })
      );
      root.add(
        buildBoardwalkSection(kit, jettyWoodM, 1.04, 0.785, 0.25, 0.42, 0.068, Math.PI * 0.5)
      );

      const shoreRocks = [
        [-0.86, 0.38, 0.12],
        [-0.78, -0.52, 0.14],
        [0.42, -0.78, 0.13],
        [0.64, 0.58, 0.12],
      ].map(([rx, rz, rs], i) => ({
        x: rx,
        y: Math.max(0.75, hFn(rx, rz)) + 0.015,
        z: rz,
        sx: rs * 1.25,
        sy: rs * 0.72,
        sz: rs,
        ry: i * 1.3,
        color: '#736c5e',
      }));
      addInstancedRocks(root, shared, shoreRocks, localMaterials);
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
      ferryDeck.scale.set(0.058, 0.024, 0.088);
      ferryDeck.position.set(0, 0.026, -0.012);
      const ferryUpper = new THREE.Mesh(shared.boxGeo, ferryWhite);
      ferryUpper.scale.set(0.048, 0.006, 0.062);
      ferryUpper.position.set(0, 0.039, -0.016);
      const ferryBridge = new THREE.Mesh(shared.boxGeo, shared.vehGlassMat);
      ferryBridge.scale.set(0.044, 0.014, 0.034);
      ferryBridge.position.set(0, 0.046, 0.006);
      const ferryMast = new THREE.Mesh(shared.cylinderGeo, ferryWhite);
      ferryMast.scale.set(0.0025, 0.026, 0.0025);
      ferryMast.position.set(0, 0.062, 0.002);
      const ferryRadome = new THREE.Mesh(shared.sphereGeo, ferryWhite);
      ferryRadome.scale.setScalar(0.0055);
      ferryRadome.position.set(0, 0.074, 0.002);
      const ferryFunnel = new THREE.Mesh(shared.cylinderGeo, ferryFunnelM);
      ferryFunnel.scale.set(0.008, 0.024, 0.008);
      ferryFunnel.position.set(0, 0.05, -0.034);
      ferry.add(ferryHull, ferryDeck, ferryUpper, ferryBridge, ferryMast, ferryRadome, ferryFunnel);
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
      wheelL.scale.set(0.058, 0.012, 0.058);
      wheelL.position.set(0.145, ty + 0.415, -1.08);
      const wheelR = wheelL.clone();
      wheelR.position.x = 0.215;
      const wheelHubL = new THREE.Mesh(shared.cylinderGeo, steelM);
      wheelHubL.rotation.z = Math.PI * 0.5;
      wheelHubL.scale.set(0.02, 0.095, 0.02);
      wheelHubL.position.set(0.18, ty + 0.415, -1.08);
      root.add(brace, headDeck, wheelL, wheelR, wheelHubL);

      // Corrugated hoist collar shed behind headgear
      const shedWallM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#7a756c', roughness: 0.86 })
      );
      const shedRoofM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#6b3b2f', roughness: 0.72 })
      );
      root.add(
        makeGabledHouse(
          shared,
          shedWallM,
          shedRoofM,
          warmWindowMat,
          0.16,
          0.075,
          0.11,
          0.18,
          hFn(0.18, -1.24),
          -1.24,
          0
        )
      );

      // Cantilevered skywalk viewing platform with under-deck steel trusses, railing posts & cyan glass balustrade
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
        new THREE.MeshPhysicalMaterial({
          color: '#a8e3ee',
          transparent: true,
          opacity: 0.48,
          roughness: 0.05,
          metalness: 0.12,
          ior: 1.52,
          reflectivity: 0.95,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          envMapIntensity: 1.85,
        })
      );
      const skyRail = new THREE.Mesh(shared.boxGeo, railGlassM);
      skyRail.scale.set(0.48, 0.048, 0.145);
      skyRail.position.set(0.72, 1.355, -0.45);
      skyRail.rotation.y = -0.68;
      const skyTopFrame = new THREE.Mesh(shared.boxGeo, steelM);
      skyTopFrame.scale.set(0.49, 0.008, 0.15);
      skyTopFrame.position.set(0.72, 1.38, -0.45);
      skyTopFrame.rotation.y = -0.68;
      // Vertical hoist cable descending from headgear sheaves into pit rim
      const hoistWire = new THREE.Mesh(shared.cylinderGeo, steelM);
      hoistWire.scale.set(0.005, 0.72, 0.005);
      hoistWire.position.set(0.18, ty + 0.05, -1.0);
      root.add(skywalk, skyStrut, skyRail, skyTopFrame, hoistWire);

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
        new THREE.MeshPhysicalMaterial({
          color: '#6b9a84',
          roughness: 0.36,
          metalness: 0.56,
          clearcoat: 0.24,
          clearcoatRoughness: 0.26,
          envMapIntensity: 1.55,
        })
      );
      const poolWaterM = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#2b9cb0',
          roughness: 0.05,
          metalness: 0.18,
          ior: 1.333,
          reflectivity: 0.92,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          envMapIntensity: 1.85,
        })
      );
      poolWaterM.userData.noMicroDetail = true;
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
        wing.receiveShadow = true;
        const wRoof = new THREE.Mesh(shared.boxGeo, tileRoofM);
        wRoof.scale.set(0.45, 0.052, 0.265);
        wRoof.position.set(wx, by + 0.242, wz);
        root.add(wing, wRoof);
        // Flush front & back colonnade window bays + Baker sandstone portico pillars
        for (const side of [-1, 1] as const) {
          for (let colI = -2; colI <= 2; colI++) {
            const ox = wx + colI * 0.075;
            const winPane = new THREE.Mesh(shared.boxGeo, warmWindowMat);
            winPane.scale.set(0.044, 0.088, 0.01);
            winPane.position.set(ox, by + 0.125, wz + side * 0.122);
            root.add(winPane);
            if (side === 1) {
              const pillar = new THREE.Mesh(shared.cylinderGeo, sandstoneM);
              pillar.scale.set(0.011, 0.17, 0.011);
              pillar.position.set(ox + 0.037, by + 0.1, wz + 0.132);
              root.add(pillar);
            }
          }
        }
      });
      [
        [-0.48, -0.56],
        [0.48, -0.56],
      ].forEach(([tx, tz]) => {
        const tower = new THREE.Mesh(shared.cylinderGeo, sandstoneM);
        tower.scale.set(0.075, 0.42, 0.075);
        tower.position.set(tx, by + 0.21, tz);
        tower.castShadow = true;
        const cupolaRim = new THREE.Mesh(shared.cylinderGeo, sandstoneM);
        cupolaRim.scale.set(0.082, 0.025, 0.082);
        cupolaRim.position.set(tx, by + 0.34, tz);
        const lantern = new THREE.Mesh(shared.cylinderGeo, warmWindowMat);
        lantern.scale.set(0.052, 0.06, 0.052);
        lantern.position.set(tx, by + 0.38, tz);
        const dome = new THREE.Mesh(shared.sphereGeo, copperDomeM);
        dome.scale.set(0.068, 0.085, 0.068);
        dome.position.set(tx, by + 0.44, tz);
        // Atlas bronze finial globe atop each cupola
        const finial = new THREE.Mesh(shared.sphereGeo, copperDomeM);
        finial.scale.set(0.02, 0.02, 0.02);
        finial.position.set(tx, by + 0.54, tz);
        root.add(tower, cupolaRim, lantern, dome, finial);
      });

      // Stepped retaining stone terrace walls + multi-tier grand sandstone staircase + reflecting lawn pool + Nelson Mandela bronze statue
      [
        [-0.12, 0.96],
        [0.32, 0.45],
      ].forEach(([tz, wallW]) => {
        const wall = new THREE.Mesh(shared.boxGeo, sandstoneM);
        wall.scale.set(wallW, 0.06, 0.05);
        wall.position.set(0, hFn(0, tz) + 0.02, tz);
        root.add(wall);
      });
      for (let s = 0; s < 5; s++) {
        const sz = 0.06 + s * 0.2;
        const step = new THREE.Mesh(shared.boxGeo, sandstoneM);
        step.scale.set(0.24, 0.036, 0.18);
        step.position.set(0, hFn(0, sz) + 0.018, sz);
        step.receiveShadow = true;
        root.add(step);
      }
      const poolRim = new THREE.Mesh(shared.cylinderGeo, sandstoneM);
      poolRim.scale.set(0.24, 0.025, 0.16);
      poolRim.position.set(0, hFn(0, 0.16) + 0.012, 0.16);
      const pool = new THREE.Mesh(shared.cylinderGeo, poolWaterM);
      pool.scale.set(0.21, 0.022, 0.13);
      pool.position.set(0, hFn(0, 0.16) + 0.022, 0.16);

      const rostrumY = hFn(0, -0.26);
      const rostrum = new THREE.Mesh(shared.cylinderGeo, sandstoneM);
      rostrum.scale.set(0.048, 0.08, 0.048);
      rostrum.position.set(0, rostrumY + 0.04, -0.26);
      const bronzeM = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#5c4632',
          roughness: 0.28,
          metalness: 0.78,
          clearcoat: 0.28,
          clearcoatRoughness: 0.22,
          envMapIntensity: 1.65,
        })
      );
      const madibaTorso = new THREE.Mesh(shared.cylinderGeo, bronzeM);
      madibaTorso.scale.set(0.014, 0.052, 0.01);
      madibaTorso.position.set(0, rostrumY + 0.105, -0.26);
      const madibaHead = new THREE.Mesh(shared.sphereGeo, bronzeM);
      madibaHead.scale.setScalar(0.012);
      madibaHead.position.set(0, rostrumY + 0.138, -0.26);
      const armL = new THREE.Mesh(shared.cylinderGeo, bronzeM);
      armL.scale.set(0.005, 0.036, 0.005);
      armL.position.set(-0.018, rostrumY + 0.118, -0.26);
      armL.rotation.z = 0.85;
      const armR = armL.clone();
      armR.position.x = 0.018;
      armR.rotation.z = -0.85;
      root.add(poolRim, pool, rostrum, madibaTorso, madibaHead, armL, armR);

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
    postDecorators.push(() => {
      const foamMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f2fbff',
          roughness: 0.45,
          transparent: true,
          opacity: 0.86,
          depthWrite: false,
        })
      );
      // Multi-tiered Tugela Falls scrolling animated cascades + whitewater plunge apron
      const tugelaTiers = [
        buildAnimatedCascade(kit, {
          width: 0.1,
          height: 0.72,
          depthBend: 0.03,
          x: 0.14,
          y: 1.56,
          z: -0.34,
          tiltX: -0.43,
        }),
        buildAnimatedCascade(kit, {
          width: 0.12,
          height: 0.68,
          depthBend: 0.03,
          x: 0.14,
          y: 0.99,
          z: -0.05,
          tiltX: -0.44,
        }),
        buildAnimatedCascade(kit, {
          width: 0.052,
          height: 1.08,
          depthBend: 0.03,
          x: -0.08,
          y: 1.32,
          z: -0.2,
          tiltX: -0.44,
        }),
        buildAnimatedCascade(kit, {
          width: 0.048,
          height: 1.04,
          depthBend: 0.03,
          x: 0.34,
          y: 1.24,
          z: -0.18,
          tiltX: -0.44,
        }),
      ];
      tugelaTiers.forEach((tier) => root.add(tier.mesh));
      sliceTicks.push((t) => {
        tugelaTiers.forEach((tier, i) => tier.tick(t * (1.05 + i * 0.08)));
      });

      const splashApron = new THREE.Mesh(shared.cylinderGeo, foamMat);
      splashApron.scale.set(0.26, 0.025, 0.2);
      splashApron.position.set(0.14, 0.68, 0.12);
      splashApron.userData.isMist = true;
      splashApron.userData.noGroundHit = true;
      root.add(splashApron);
      sliceTicks.push((t) => {
        const churn = 1 + Math.sin(t * 2.9) * 0.06;
        splashApron.scale.set(0.26 * churn, 0.025, 0.2 * churn);
      });

      // Fluted Drakensberg Sentinel basalt buttresses embedded flush into the amphitheatre slope
      const basaltColMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#4d4840', roughness: 0.92 })
      );
      [
        [-0.84, -0.34, 0.24, 0.44, 0.18],
        [-0.42, -0.52, 0.22, 0.48, 0.17],
        [0.58, -0.48, 0.24, 0.46, 0.18],
        [0.92, -0.28, 0.22, 0.42, 0.17],
        [-1.08, -0.14, 0.2, 0.36, 0.16],
      ].forEach(([rx, rz, sx, sy, sz], i) => {
        const col = new THREE.Mesh(shared.rockGeo, basaltColMat);
        col.scale.set(sx, sy, sz);
        col.position.set(rx, heightAt(rx, rz) - sy * 0.36, rz - 0.04);
        col.rotation.set(-0.42, i * 0.85, 0);
        col.castShadow = true;
        col.receiveShadow = true;
        root.add(col);
      });

      // Plunge-pool river boulders grounded on the valley floor
      const poolBoulders = [
        [-0.22, 0.36, 0.13, 0.09, 0.12],
        [0.4, 0.42, 0.14, 0.09, 0.12],
        [-0.56, 0.24, 0.11, 0.08, 0.1],
      ].map(([rx, rz, sx, sy, sz], i) => ({
        x: rx,
        y: heightAt(rx, rz) + sy * 0.15,
        z: rz,
        sx,
        sy,
        sz,
        ry: i * 1.1,
        color: '#575248',
      }));
      addInstancedRocks(root, shared, poolBoulders, localMaterials);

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

      // Rising Tugela canyon waterfall mist + upper crest lip spray + high cliff ridge cloud
      addLocalMistPlume(0.14, 1.88, -0.46, 0.34, 0.18, '#eefaff', 0.45, -0.25, 0.3);
      addLocalMistPlume(0.14, 1.24, -0.17, 0.36, 0.22, '#eefaff', 0.42, -0.12, 0.35);
      addLocalMistPlume(0.14, 0.95, 0.12, 1.1, 0.65, '#eefaff', 0.48, -0.22, 0.55);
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

      // Wooden marina boardwalk pier & clifftop lookout deck + Western Head sea-cave shadow pocket + whitewater bar surf
      root.add(
        buildBoardwalkSection(kit, deckM, -0.68, 0.785, -0.92, 0.36, 0.075, Math.PI * 0.5),
        buildBoardwalkSection(kit, deckM, 0.76, hFn(0.76, 0.35), 0.35, 0.24, 0.14, -0.35)
      );
      const caveDarkM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#1b1d1c', roughness: 0.95 })
      );
      const seaCave = new THREE.Mesh(shared.cylinderGeo, caveDarkM);
      seaCave.scale.set(0.085, 0.068, 0.06);
      seaCave.rotation.z = Math.PI * 0.5;
      seaCave.position.set(-0.44, 0.84, 0.42);
      const barFoamM = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#eef9ff',
          transparent: true,
          opacity: 0.56,
          roughness: 0.45,
          depthWrite: false,
        })
      );
      const barSurf = new THREE.Mesh(shared.cylinderGeo, barFoamM);
      barSurf.scale.set(0.32, 0.014, 0.07);
      barSurf.position.set(0.0, 0.805, 0.58);
      barSurf.userData.isMist = true;
      barSurf.userData.noGroundHit = true;
      root.add(seaCave, barSurf);

      // Sculpted cambered Bermuda mainsail + foresail jib geometry for Knysna lagoon yachts
      const sailGeo = (() => {
        const g = new THREE.PlaneGeometry(1, 1, 6, 8);
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const u = pos.getX(i) + 0.5; // 0 = luff (mast edge), 1 = leech (trailing edge)
          const v = pos.getY(i) + 0.5; // 0 = foot (boom), 1 = head (masthead)
          const chord = Math.max(0.06, 1 - v * 0.9);
          const billow = Math.sin(Math.min(1, u / chord) * Math.PI) * Math.sin(v * Math.PI) * 0.24;
          const x = billow;
          const y = v;
          const z = -(u * chord); // trails aft toward -Z from mast
          pos.setXYZ(i, x, y, z);
        }
        g.computeVertexNormals();
        return g;
      })();
      localGeometries.push(sailGeo);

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
        const cabin = new THREE.Mesh(shared.boxGeo, deckM);
        cabin.scale.set(0.028, 0.015, 0.046);
        cabin.position.set(0, 0.018, -0.01);
        const mast = new THREE.Mesh(shared.cylinderGeo, deckM);
        mast.scale.set(0.0028, 0.122, 0.0028);
        mast.position.set(0, 0.072, 0.005);
        const spreader = new THREE.Mesh(shared.cylinderGeo, deckM);
        spreader.rotation.z = Math.PI * 0.5;
        spreader.scale.set(0.0018, 0.024, 0.0018);
        spreader.position.set(0, 0.085, 0.005);
        const boom = new THREE.Mesh(shared.cylinderGeo, deckM);
        boom.scale.set(0.0022, 0.058, 0.0022);
        boom.rotation.x = Math.PI * 0.5;
        boom.position.set(0, 0.032, -0.023);
        const mainSail = new THREE.Mesh(sailGeo, sailM);
        mainSail.scale.set(0.042, 0.098, 0.054);
        mainSail.position.set(0, 0.032, 0.005);
        mainSail.castShadow = true;
        const jibSail = new THREE.Mesh(sailGeo, sailM);
        jibSail.scale.set(0.024, 0.076, 0.034);
        jibSail.rotation.y = Math.PI;
        jibSail.position.set(0, 0.028, 0.008);
        bg.add(hull, cabin, mast, spreader, boom, mainSail, jibSail);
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
    postDecorators.push((hFn) => {
      const stoneM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#dab382', roughness: 0.78 })
      );
      const darkTrimM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#453526', roughness: 0.86 })
      );
      const domeM = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#8ac9c9',
          roughness: 0.34,
          metalness: 0.52,
          clearcoat: 0.25,
          clearcoatRoughness: 0.24,
          envMapIntensity: 1.55,
        })
      );
      const slideM = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#ebae28',
          roughness: 0.22,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
          envMapIntensity: 1.4,
        })
      );
      const goldM = trackGlowMat('#ffd56b', '#e8a82e', 0.45);
      const ivoryM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f4ece0', roughness: 0.56 })
      );
      const py = hFn(0.18, -0.58);
      const keep = new THREE.Mesh(shared.boxGeo, stoneM);
      keep.scale.set(0.76, 0.36, 0.34);
      keep.position.set(0.18, py + 0.18, -0.58);
      keep.castShadow = true;
      keep.receiveShadow = true;
      const keepCornice = new THREE.Mesh(shared.boxGeo, stoneM);
      keepCornice.scale.set(0.79, 0.028, 0.37);
      keepCornice.position.set(0.18, py + 0.365, -0.58);
      root.add(keep, keepCornice);

      // Flush dark-by-day recessed upper gallery windows & colonnade arches (never piercing boxes)
      for (const side of [-1, 1] as const) {
        for (let a = -3; a <= 3; a++) {
          const wx = 0.18 + a * 0.095;
          const pane = new THREE.Mesh(shared.boxGeo, warmWindowMat);
          pane.scale.set(0.05, 0.088, 0.012);
          pane.position.set(wx, py + 0.245, -0.58 + side * 0.172);
          root.add(pane);
          if (side === 1) {
            const arch = new THREE.Mesh(shared.boxGeo, darkTrimM);
            arch.scale.set(0.055, 0.13, 0.014);
            arch.position.set(wx, py + 0.08, -0.408);
            root.add(arch);
          }
        }
      }

      const leftWing = new THREE.Mesh(shared.boxGeo, stoneM);
      leftWing.scale.set(0.36, 0.22, 0.24);
      leftWing.position.set(-0.34, py + 0.11, -0.42);
      leftWing.rotation.y = 0.42;
      leftWing.castShadow = true;
      const rightWing = new THREE.Mesh(shared.boxGeo, stoneM);
      rightWing.scale.set(0.36, 0.22, 0.24);
      rightWing.position.set(0.7, py + 0.11, -0.42);
      rightWing.rotation.y = -0.42;
      rightWing.castShadow = true;
      root.add(leftWing, rightWing);
      for (const [wx, wRot] of [
        [-0.34, 0.42],
        [0.7, -0.42],
      ]) {
        const wingGrp = new THREE.Group();
        wingGrp.position.set(wx, py + 0.14, -0.42);
        wingGrp.rotation.y = wRot;
        for (const side of [-1, 1] as const) {
          for (let c = -1; c <= 1; c++) {
            const wp = new THREE.Mesh(shared.boxGeo, warmWindowMat);
            wp.scale.set(0.068, 0.072, 0.012);
            wp.position.set(c * 0.1, 0, side * 0.122);
            wingGrp.add(wp);
          }
        }
        root.add(wingGrp);
      }

      // Grounded Bridge of Time + twin ivory Elephant Tusk arches + carved stone obelisks
      const bY = hFn(0.16, -0.14);
      const bridgeWalk = new THREE.Mesh(shared.boxGeo, stoneM);
      bridgeWalk.scale.set(0.16, 0.04, 0.38);
      bridgeWalk.position.set(0.16, bY + 0.02, -0.14);
      bridgeWalk.receiveShadow = true;
      root.add(bridgeWalk);
      [-0.1, 0.1].forEach((ox) => {
        const pylon = new THREE.Mesh(shared.coneGeo, stoneM);
        pylon.scale.set(0.035, 0.18, 0.035);
        pylon.position.set(0.16 + ox, bY + 0.09, -0.02);
        root.add(pylon);
      });
      // Twin sculpted elephant tusks arcing across the Bridge of Time entrance
      for (const side of [-1, 1] as const) {
        const tuskCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.16 + side * 0.095, bY + 0.02, -0.06),
          new THREE.Vector3(0.16 + side * 0.088, bY + 0.14, -0.04),
          new THREE.Vector3(0.16 + side * 0.03, bY + 0.21, -0.02),
        ]);
        const tuskGeo = new THREE.TubeGeometry(tuskCurve, 12, 0.012, 6, false);
        localGeometries.push(tuskGeo);
        const tusk = new THREE.Mesh(tuskGeo, ivoryM);
        tusk.castShadow = true;
        root.add(tusk);
      }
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
    postDecorators.push(() => {
      const bridgeM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#9c7850', roughness: 0.8 })
      );
      const redOxideM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#9e4434', roughness: 0.56, metalness: 0.35 })
      );
      const cableM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#383d44', roughness: 0.45, metalness: 0.65 })
      );
      root.add(
        buildSuspensionBridge(kit, {
          steelMat: redOxideM,
          timberMat: bridgeM,
          cableMat: cableM,
          x: 0.05,
          y: 1.11,
          z: 0.12,
          span: 1.12,
          rotY: 0.25,
        }),
        buildBoardwalkSection(kit, bridgeM, -0.58, heightAt(-0.58, 0.28), 0.28, 0.32, 0.08, 1.82),
        buildBoardwalkSection(kit, bridgeM, 0.68, heightAt(0.68, -0.04), -0.04, 0.32, 0.08, 1.82)
      );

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

      // Vaulted sculpted dolomite cavern ceiling ribs
      for (let rib = 0; rib < 3; rib++) {
        const archRib = new THREE.Mesh(shared.cylinderGeo, caveWallM);
        archRib.scale.set(0.11, 1.65, 0.09);
        archRib.rotation.z = Math.PI * 0.5;
        archRib.position.set(0.58, 0.87, 0.05 + rib * 0.48);
        root.add(archRib);
      }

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

      // Suspended wooden cavern boardwalk + timber pilings + dolomite stalagmites/stalactites + amber lanterns
      const walkM = trackMat(new THREE.MeshStandardMaterial({ color: '#7a5c3d', roughness: 0.88 }));
      root.add(buildBoardwalkSection(kit, walkM, 0.55, 0.42, 0.42, 1.04, 0.13, -0.62));
      for (const [px, pz] of [
        [0.24, 0.18],
        [0.56, 0.44],
        [0.86, 0.68],
      ]) {
        const piling = new THREE.Mesh(shared.cylinderGeo, walkM);
        piling.scale.set(0.015, 0.36, 0.015);
        piling.position.set(px, 0.24, pz);
        root.add(piling);
      }

      const stalM = trackMat(new THREE.MeshStandardMaterial({ color: '#b59268', roughness: 0.82 }));
      const lanternM = trackGlowMat('#ffbe59', '#ff9924', 1.45);
      [
        [0.12, 0.12, 0.45],
        [0.65, 0.18, 0.35],
        [0.18, 0.72, 0.38],
        [0.82, 0.65, 0.42],
        [1.12, 0.24, 0.32],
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

      // Maropeng Tumulus tilted Corten-steel portal blade + reflecting entry basin + dolomite cave arch
      const cortenM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#9c4c33', roughness: 0.68, metalness: 0.28 })
      );
      const glassFacadeM = warmWindowMat;
      const portalWall = new THREE.Mesh(shared.boxGeo, cortenM);
      portalWall.scale.set(0.28, 0.14, 0.045);
      portalWall.position.set(-0.26, 1.4, 0.15);
      portalWall.rotation.set(0, -0.32, 0.16);
      const portalGlass = new THREE.Mesh(shared.boxGeo, glassFacadeM);
      portalGlass.scale.set(0.18, 0.08, 0.052);
      portalGlass.position.set(-0.26, 1.38, 0.15);
      portalGlass.rotation.y = -0.32;
      const tumulusRim = new THREE.Mesh(
        shared.cylinderGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#d4cfc4', roughness: 0.78 }))
      );
      tumulusRim.scale.set(0.28, 0.025, 0.28);
      tumulusRim.position.set(-0.45, hFn(-0.45, -0.22) + 0.01, -0.22);

      const stoneArch = new THREE.Mesh(
        shared.boxGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#8f6948', roughness: 0.88 }))
      );
      stoneArch.scale.set(0.18, 0.1, 0.12);
      stoneArch.position.set(0.45, hFn(0.45, -0.25) + 0.05, -0.25);
      root.add(portalWall, portalGlass, tumulusRim, stoneArch);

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
    postDecorators.push((hFn) => {
      const stM = trackMat(new THREE.MeshStandardMaterial({ color: '#d8d0c2', roughness: 0.78 }));
      const roofStM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#474f59', roughness: 0.72 })
      );
      const cairnM = trackMat(new THREE.MeshStandardMaterial({ color: '#7a7060', roughness: 0.9 }));
      const cableM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#3b3e44', roughness: 0.28, metalness: 0.86 })
      );
      const carRedM = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#d64536',
          roughness: 0.22,
          metalness: 0.2,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.55,
        })
      );
      const carBlueM = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#2b6cb0',
          roughness: 0.22,
          metalness: 0.2,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.55,
        })
      );

      // Upright sculpted sandstone buttress ribs embedded cleanly into the front cliffs (clear of cableway)
      const cliffButtressMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#8f7d65', roughness: 0.9 })
      );
      [
        [-0.36, 0.44, 0.13, 0.46, 0.13],
        [-0.16, 0.48, 0.12, 0.48, 0.12],
        [0.18, 0.48, 0.13, 0.5, 0.13],
        [0.44, 0.44, 0.14, 0.44, 0.13],
        [0.72, 0.24, 0.13, 0.34, 0.12],
      ].forEach(([rx, rz, sx, sy, sz], i) => {
        const rib = new THREE.Mesh(shared.rockGeo, cliffButtressMat);
        rib.scale.set(sx, sy, sz);
        rib.position.set(rx, hFn(rx, rz) - sy * 0.18, rz - 0.04);
        rib.rotation.y = i * 0.85;
        rib.castShadow = true;
        rib.receiveShadow = true;
        root.add(rib);
      });
      addInstancedRocks(
        root,
        shared,
        [
          [-1.08, 0.78, 0.15, 0.11, 0.13],
          [0.98, 0.85, 0.16, 0.12, 0.14],
          [0.08, 0.95, 0.14, 0.1, 0.12],
        ].map(([rx, rz, sx, sy, sz], i) => ({
          x: rx,
          y: hFn(rx, rz) + sy * 0.12,
          z: rz,
          sx,
          sy,
          sz,
          ry: i * 0.9,
          color: '#918068',
        })),
        localMaterials
      );

      // Maclear's Beacon summit stone cairn (3-tier dry-stone trig pile) + Woodhead Plateau Reservoir tarn
      const beaconY = hFn(0.56, -0.18);
      const cairnBase = new THREE.Mesh(shared.cylinderGeo, cairnM);
      cairnBase.scale.set(0.064, 0.036, 0.064);
      cairnBase.position.set(0.56, beaconY + 0.018, -0.18);
      const cairnMid = new THREE.Mesh(shared.cylinderGeo, cairnM);
      cairnMid.scale.set(0.048, 0.036, 0.048);
      cairnMid.position.set(0.56, beaconY + 0.052, -0.18);
      const cairnCap = new THREE.Mesh(shared.coneGeo, cairnM);
      cairnCap.scale.set(0.042, 0.045, 0.042);
      cairnCap.position.set(0.56, beaconY + 0.088, -0.18);
      root.add(cairnMid);
      const damWall = new THREE.Mesh(shared.cylinderGeo, cairnM);
      damWall.scale.set(0.16, 0.025, 0.16);
      damWall.position.set(0.18, hFn(0.18, -0.45) + 0.012, -0.45);
      const damTarnMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#2b7a94',
          roughness: 0.05,
          metalness: 0.18,
          ior: 1.333,
          reflectivity: 0.92,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          envMapIntensity: 1.85,
        })
      );
      damTarnMat.userData.noMicroDetail = true;
      const damTarn = new THREE.Mesh(shared.cylinderGeo, damTarnMat);
      damTarn.scale.set(0.14, 0.028, 0.14);
      damTarn.position.set(0.18, hFn(0.18, -0.45) + 0.014, -0.45);
      root.add(cairnBase, cairnCap, damWall, damTarn);

      // Upper & Lower Cableway Stations with panoramic glass bays, cantilevered observation deck & overhanging roofs
      const station = new THREE.Mesh(shared.boxGeo, stM);
      station.scale.set(0.22, 0.085, 0.14);
      station.position.set(-0.42, 1.98, 0.36);
      const stDeck = new THREE.Mesh(shared.boxGeo, cairnM);
      stDeck.scale.set(0.27, 0.016, 0.19);
      stDeck.position.set(-0.42, 1.946, 0.38);
      const stRail = new THREE.Mesh(shared.boxGeo, cableM);
      stRail.scale.set(0.268, 0.012, 0.005);
      stRail.position.set(-0.42, 1.964, 0.472);
      const stWin = new THREE.Mesh(shared.boxGeo, warmWindowMat);
      stWin.scale.set(0.18, 0.038, 0.144);
      stWin.position.set(-0.42, 1.99, 0.36);
      const stRoof = new THREE.Mesh(shared.boxGeo, roofStM);
      stRoof.scale.set(0.25, 0.025, 0.17);
      stRoof.position.set(-0.42, 2.03, 0.36);
      root.add(stDeck, stRail, station, stWin, stRoof);

      const lowerSt = new THREE.Mesh(shared.boxGeo, stM);
      lowerSt.scale.set(0.16, 0.065, 0.12);
      lowerSt.position.set(-0.88, hFn(-0.88, 1.05) + 0.032, 1.05);
      const lRoof = new THREE.Mesh(shared.boxGeo, roofStM);
      lRoof.scale.set(0.19, 0.02, 0.15);
      lRoof.position.set(-0.88, hFn(-0.88, 1.05) + 0.072, 1.05);
      root.add(lowerSt, lRoof);

      // Twin parallel Aerial Cableway haulage cables + articulated passing Rotair Gondolas
      for (const offset of [-0.015, 0.015]) {
        const cableCurve = new THREE.LineCurve3(
          new THREE.Vector3(-0.42 + offset, 2.0, 0.38),
          new THREE.Vector3(-0.88 + offset, hFn(-0.88, 1.05) + 0.06, 1.05)
        );
        const cableGeo = new THREE.TubeGeometry(cableCurve, 8, 0.0055, 5, false);
        localGeometries.push(cableGeo);
        root.add(new THREE.Mesh(cableGeo, cableM));
      }

      const makeGondola = (bodyMat: THREE.Material) => {
        const g = new THREE.Group();
        const hanger = new THREE.Mesh(shared.cylinderGeo, cableM);
        hanger.scale.set(0.004, 0.034, 0.004);
        hanger.position.y = 0.024;
        const lower = new THREE.Mesh(shared.cylinderGeo, bodyMat);
        lower.scale.set(0.034, 0.022, 0.034);
        lower.position.y = -0.008;
        const glassBand = new THREE.Mesh(shared.cylinderGeo, shared.vehGlassMat);
        glassBand.scale.set(0.033, 0.018, 0.033);
        glassBand.position.y = 0.009;
        const cap = new THREE.Mesh(shared.cylinderGeo, stM);
        cap.scale.set(0.026, 0.008, 0.026);
        cap.position.y = 0.02;
        g.add(hanger, lower, glassBand, cap);
        return g;
      };
      const gondolaA = makeGondola(carRedM);
      const gondolaB = makeGondola(carBlueM);
      root.add(gondolaA, gondolaB);

      // Iconic Table Mountain "tablecloth" cloud blanket billowing over the plateau rim & spilling down Platteklip Gorge
      const tableclothPuffs = [];
      // Plateau crown billows
      for (let p = 0; p < 16; p++) {
        const px = -0.32 + p * 0.068;
        const pz = -0.02 + Math.sin(p * 1.1) * 0.14 + (p % 2) * 0.08;
        const edgeFactor = Math.abs(p - 7.5) / 8.0;
        tableclothPuffs.push({
          x: px,
          y: 2.02 - edgeFactor * 0.04 + Math.sin(p * 2.1) * 0.018,
          z: pz,
          sx: (0.15 + (p % 3) * 0.022) * (1 - edgeFactor * 0.16),
          sy: 0.082 + (p % 2) * 0.016,
          sz: 0.14 + (p % 4) * 0.016,
          phase: 2.2 + p * 0.41,
        });
      }
      // Overhanging cascade tongues spilling over the front northern escarpment cliff
      for (let c = 0; c < 10; c++) {
        const cx = -0.22 + c * 0.065;
        const drop = (c % 3) * 0.11 + 0.08;
        const cz = 0.22 + drop * 0.72;
        const taper = 1 - (drop / 0.36) * 0.35;
        tableclothPuffs.push({
          x: cx,
          y: 1.98 - drop * 1.18,
          z: cz,
          sx: 0.125 * taper,
          sy: 0.095 * taper,
          sz: 0.12 * taper,
          phase: 4.1 + c * 0.57,
        });
      }
      const tablecloth = createCloudPuffMesh(shared, tableclothPuffs);
      localGeometries.push(tablecloth.geometry);
      root.add(tablecloth);

      const clothPlume = addLocalMistPlume(
        0.04,
        2.02,
        0.24,
        2.25,
        0.92,
        '#f8fcff',
        0.58,
        -0.95,
        0.15
      );
      const clothCascadePlume = addLocalMistPlume(
        0.06,
        1.78,
        0.44,
        1.55,
        0.78,
        '#eff6fd',
        0.44,
        -1.22,
        0.05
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
        clothCascadePlume.position.z = 0.44 + Math.cos(t * 0.42) * 0.06;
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
    postDecorators.push((hFn) => {
      const rockM = trackMat(new THREE.MeshStandardMaterial({ color: '#b5613b', roughness: 0.88 }));
      const ledgeM = trackMat(new THREE.MeshStandardMaterial({ color: '#9c5232', roughness: 0.9 }));
      const capM = trackMat(new THREE.MeshStandardMaterial({ color: '#45752a', roughness: 0.9 }));
      // Stepped fluted quartzite Rondavel cliff drums + organic rock buttresses + vegetated domed hut crowns
      const ribRockM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#ad5b36', roughness: 0.9 })
      );
      [
        [-0.64, -0.35, 0.22, 0.76],
        [0.0, -0.45, 0.25, 0.9],
        [0.64, -0.25, 0.2, 0.72],
      ].forEach(([rx, rz, rr, rh]) => {
        const y = hFn(rx, rz);
        const talus = new THREE.Mesh(shared.cylinderGeo, ledgeM);
        talus.scale.set(rr * 1.22, rh * 0.24, rr * 1.22);
        talus.position.set(rx, y + rh * 0.11, rz);
        const col = new THREE.Mesh(shared.cylinderGeo, rockM);
        col.scale.set(rr, rh, rr);
        col.position.set(rx, y + rh * 0.44, rz);
        col.castShadow = true;
        // Embedded rugged quartzite cliff buttresses around lower/mid drums (no protruding boxy fins)
        for (let r = 0; r < 6; r++) {
          const ra = (r / 6) * Math.PI * 2 + rx * 1.7;
          const ribH = rh * (0.42 + ((r * 3) % 5) * 0.065);
          const rib = new THREE.Mesh(shared.rockGeo, ribRockM);
          rib.scale.set(rr * 0.34, ribH * 0.58, rr * 0.28);
          rib.position.set(
            rx + Math.cos(ra) * rr * 0.74,
            y + ribH * 0.34,
            rz + Math.sin(ra) * rr * 0.74
          );
          rib.rotation.set(0.08 * (r % 2), -ra, 0.06);
          rib.castShadow = true;
          root.add(rib);
        }
        const shoulder = new THREE.Mesh(shared.cylinderGeo, ledgeM);
        shoulder.scale.set(rr * 1.07, rh * 0.13, rr * 1.07);
        shoulder.position.set(rx, y + rh * 0.84, rz);
        const cap = new THREE.Mesh(shared.sphereGeo, capM);
        cap.scale.set(rr * 1.05, rh * 0.2, rr * 1.05);
        cap.position.set(rx, y + rh * 0.88, rz);
        const apex = new THREE.Mesh(shared.coneGeo, capM);
        apex.scale.set(rr * 0.4, rh * 0.13, rr * 0.4);
        apex.position.set(rx, y + rh * 1.06, rz);
        root.add(talus, col, shoulder, cap, apex);
      });

      // Mapjaneng ("The Chief") sculpted flat-topped quartzite cliff peak beside the rondavels
      const chiefY = hFn(-0.96, -0.18);
      const chiefCrag = new THREE.Mesh(shared.rockGeo, ledgeM);
      chiefCrag.scale.set(0.22, 0.32, 0.2);
      chiefCrag.position.set(-0.96, chiefY + 0.24, -0.18);
      chiefCrag.rotation.y = 0.4;
      chiefCrag.castShadow = true;
      const chiefCrown = new THREE.Mesh(shared.cylinderGeo, rockM);
      chiefCrown.scale.set(0.18, 0.14, 0.16);
      chiefCrown.position.set(-0.96, chiefY + 0.45, -0.18);
      const chiefCap = new THREE.Mesh(shared.sphereGeo, capM);
      chiefCap.scale.set(0.19, 0.055, 0.17);
      chiefCap.position.set(-0.96, chiefY + 0.52, -0.18);
      root.add(chiefCrag, chiefCrown, chiefCap);

      // Canyon cliff crags + Blyde River timber lookout boardwalk + gorge trees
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

      const deckWoodM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#7d5f3e', roughness: 0.86 })
      );
      root.add(
        buildBoardwalkSection(kit, deckWoodM, -0.98, hFn(-0.98, -0.68), -0.68, 0.32, 0.14, 0.45)
      );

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

      // Spillway sluice buttress piers across center crest + cylindrical upstream hydro intake tower
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.16;
        const pier = new THREE.Mesh(shared.boxGeo, damM);
        pier.scale.set(0.055, 0.52, 0.18);
        pier.position.set(Math.sin(a) * 1.12, 0.96, 0.04 - Math.cos(a) * 0.18);
        pier.rotation.y = -a;
        pier.castShadow = true;
        root.add(pier);
      }
      const intakeTower = new THREE.Mesh(shared.cylinderGeo, damM);
      intakeTower.scale.set(0.068, 0.42, 0.068);
      intakeTower.position.set(0.46, 0.92, -0.26);
      intakeTower.castShadow = true;
      const intakeCap = new THREE.Mesh(shared.cylinderGeo, deckM);
      intakeCap.scale.set(0.082, 0.03, 0.082);
      intakeCap.position.set(0.46, 1.14, -0.26);
      const intakeBridge = new THREE.Mesh(shared.boxGeo, deckM);
      intakeBridge.scale.set(0.036, 0.018, 0.26);
      intakeBridge.position.set(0.46, 1.15, -0.14);
      root.add(intakeTower, intakeCap, intakeBridge);

      // Animated scrolling spillway chutes pouring DOWN the downstream face into stilling-basin foam apron
      const spillL = buildAnimatedCascade(kit, {
        width: 0.22,
        height: 0.38,
        depthBend: 0.06,
        x: -0.14,
        y: 0.95,
        z: 0.14,
        tiltX: -0.38,
      });
      const spillR = buildAnimatedCascade(kit, {
        width: 0.22,
        height: 0.38,
        depthBend: 0.06,
        x: 0.14,
        y: 0.95,
        z: 0.14,
        tiltX: -0.38,
      });
      const apronPool = new THREE.Mesh(shared.cylinderGeo, spillM);
      apronPool.scale.set(0.36, 0.028, 0.28);
      apronPool.position.set(0, 0.84, 0.34);
      apronPool.userData.isMist = true;
      apronPool.userData.noGroundHit = true;
      root.add(spillL.mesh, spillR.mesh, apronPool);
      sliceTicks.push((t) => {
        spillL.tick(t * 1.15);
        spillR.tick(t * 1.15 + 0.35);
      });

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
  } else if (name === 'God’s Window') {
    const heightAt = (x: number, z: number) => {
      const cliffEdge = smoothstep(-0.18, 0.36, -z + Math.sin(x * 1.4) * 0.14);
      const ridge = smoothstep(0.15, 0.85, -x - z * 0.35) * 0.36;
      return 0.48 + cliffEdge * 0.92 + ridge + fbm2(x * 2.2, z * 2.2) * 0.08;
    };
    terrainCfg = {
      strataTopColor: '#7a6c55',
      strataBottomColor: '#3f3830',
      heightAt,
      topColorAt: (_x, _z, h, slope, out) => {
        if (slope > 0.32) out.set('#696050');
        else if (h > 1.25) out.set('#3d6139');
        else out.set('#557343');
      },
    };
    postDecorators.push((hFn) => {
      const timberM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#7b583a', roughness: 0.85 })
      );
      const steelM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#3b444c', metalness: 0.72, roughness: 0.38 })
      );
      const dy = hFn(0.15, -0.02) + 0.04;
      const deck = new THREE.Mesh(shared.boxGeo, timberM);
      deck.scale.set(0.68, 0.04, 0.42);
      deck.position.set(0.15, dy, 0.04);
      deck.castShadow = true;
      root.add(deck);
      const rail = new THREE.Mesh(shared.boxGeo, steelM);
      rail.scale.set(0.68, 0.08, 0.02);
      rail.position.set(0.15, dy + 0.08, 0.24);
      root.add(rail);
      for (const sx of [-0.14, 0.44]) {
        const strut = new THREE.Mesh(shared.boxGeo, timberM);
        strut.scale.set(0.04, 0.48, 0.04);
        strut.position.set(sx, dy - 0.24, 0.16);
        strut.rotation.x = -0.35;
        root.add(strut);
      }
      addInstancedTrees(
        root,
        shared,
        [
          { x: -0.92, y: hFn(-0.92, -0.78), z: -0.78, scale: 0.14, color: '#3f6b3a', style: 'oak' },
          { x: -0.45, y: hFn(-0.45, -1.02), z: -1.02, scale: 0.12, color: '#4d7c42', style: 'oak' },
          { x: 0.82, y: hFn(0.82, -0.72), z: -0.72, scale: 0.13, color: '#3b6637', style: 'oak' },
          { x: 1.05, y: hFn(1.05, 0.72), z: 0.72, scale: 0.11, color: '#587840', style: 'bush' },
          { x: -0.82, y: hFn(-0.82, 0.88), z: 0.88, scale: 0.12, color: '#4d6f3d', style: 'bush' },
        ],
        localMaterials
      );
      addLocalMistPlume(0.1, 0.92, 0.62, 1.55, 0.62, '#eaf4f7', 0.42, -0.25, 0.1);
    });
  } else if (name === 'Clarens Village Square') {
    const heightAt = (x: number, z: number) => {
      const cliff = smoothstep(-0.35, -1.05, z) * 0.72 * (0.75 + 0.25 * Math.sin(x * 2.1));
      return 0.84 + cliff + fbm2(x * 1.9, z * 1.9) * 0.05;
    };
    terrainCfg = {
      strataTopColor: '#cfa568',
      strataBottomColor: '#7a5c3a',
      heightAt,
      topColorAt: (x, z, _h, slope, out) => {
        if (slope > 0.3) out.set('#d1a05d');
        else if (Math.abs(x) < 0.78 && z > -0.15 && z < 0.95) out.set('#7ea052');
        else out.set('#668041');
      },
    };
    postDecorators.push((hFn) => {
      const sandM = trackMat(new THREE.MeshStandardMaterial({ color: '#d7b57d', roughness: 0.88 }));
      const creamM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#eee2c8', roughness: 0.86 })
      );
      const terraM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#a0533c', roughness: 0.84 })
      );
      const slateM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#455059', roughness: 0.78 })
      );
      const fountWater = trackMat(
        new THREE.MeshStandardMaterial({ color: '#58b4c4', roughness: 0.16, metalness: 0.15 })
      );
      const specs: Array<[number, number, number, THREE.Material, THREE.Material]> = [
        [-0.78, 0.12, 0.22, sandM, terraM],
        [-0.68, 0.76, 0.85, creamM, slateM],
        [0.78, 0.15, -0.22, sandM, slateM],
        [0.68, 0.78, -0.85, creamM, terraM],
        [0.0, -0.22, 0.0, sandM, terraM],
      ];
      for (const [cx, cz, ry, wM, rM] of specs) {
        root.add(
          makeGabledHouse(
            shared,
            wM,
            rM,
            warmWindowMat,
            0.36,
            0.24,
            0.28,
            cx,
            hFn(cx, cz),
            cz,
            ry,
            true
          )
        );
      }
      const fy = hFn(0, 0.42);
      const fBase = new THREE.Mesh(shared.cylinderGeo, sandM);
      fBase.scale.set(0.22, 0.06, 0.22);
      fBase.position.set(0, fy + 0.03, 0.42);
      const fPool = new THREE.Mesh(shared.cylinderGeo, fountWater);
      fPool.scale.set(0.18, 0.07, 0.18);
      fPool.position.set(0, fy + 0.035, 0.42);
      root.add(fBase, fPool);
      addInstancedTrees(
        root,
        shared,
        [
          {
            x: -0.45,
            y: hFn(-0.45, -0.05),
            z: -0.05,
            scale: 0.095,
            color: '#7b9442',
            style: 'oak',
          },
          { x: 0.45, y: hFn(0.45, -0.05), z: -0.05, scale: 0.095, color: '#7b9442', style: 'oak' },
          { x: -1.06, y: hFn(-1.06, 0.92), z: 0.92, scale: 0.085, color: '#69853b', style: 'oak' },
          { x: 1.06, y: hFn(1.06, 0.92), z: 0.92, scale: 0.085, color: '#69853b', style: 'oak' },
        ],
        localMaterials
      );
    });
  } else if (name === 'Taung Skull Site') {
    const heightAt = (x: number, z: number) => {
      const bench1 = smoothstep(0.15, -0.15, z) * 0.42;
      const bench2 = smoothstep(-0.45, -0.82, z) * 0.42;
      return 0.72 + bench1 + bench2 + fbm2(x * 2.1, z * 2.1) * 0.05;
    };
    terrainCfg = {
      strataTopColor: '#dfd1b2',
      strataBottomColor: '#8d7553',
      heightAt,
      topColorAt: (_x, _z, h, slope, out) => {
        if (slope > 0.28 || h > 1.05) out.set('#d8c7a3');
        else out.set('#b49164');
      },
    };
    postDecorators.push((hFn) => {
      const tufaM = trackMat(new THREE.MeshStandardMaterial({ color: '#e2d5b8', roughness: 0.88 }));
      const plazaM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#b8a586', roughness: 0.86 })
      );
      const bronzeM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#7e5a34', metalness: 0.82, roughness: 0.34 })
      );
      const steelM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#404952', metalness: 0.76, roughness: 0.38 })
      );
      const alcoveGlow = trackGlowMat('#ffb868', '#ff9d42', 0.9);
      const alcove = new THREE.Mesh(shared.boxGeo, alcoveGlow);
      alcove.scale.set(0.42, 0.22, 0.14);
      alcove.position.set(0.05, hFn(0.05, -0.12) + 0.08, -0.16);
      const lintel = new THREE.Mesh(shared.boxGeo, tufaM);
      lintel.scale.set(0.56, 0.08, 0.24);
      lintel.position.set(0.05, hFn(0.05, -0.12) + 0.22, -0.16);
      root.add(alcove, lintel);

      const py = hFn(0, 0.48);
      const plaza = new THREE.Mesh(shared.cylinderGeo, plazaM);
      plaza.scale.set(0.58, 0.04, 0.58);
      plaza.position.set(0, py + 0.015, 0.48);
      const ped = new THREE.Mesh(shared.cylinderGeo, tufaM);
      ped.scale.set(0.14, 0.18, 0.14);
      ped.position.set(0, py + 0.11, 0.48);
      const skull = new THREE.Mesh(shared.sphereGeo, bronzeM);
      skull.scale.set(0.095, 0.095, 0.095);
      skull.position.set(0, py + 0.27, 0.48);
      root.add(plaza, ped, skull);

      const roof = new THREE.Mesh(shared.boxGeo, steelM);
      roof.scale.set(0.76, 0.03, 0.36);
      roof.position.set(0, py + 0.44, 0.92);
      roof.rotation.x = 0.08;
      root.add(roof);
      for (const px of [-0.3, 0.3]) {
        const post = new THREE.Mesh(shared.cylinderGeo, steelM);
        post.scale.set(0.018, 0.42, 0.018);
        post.position.set(px, py + 0.22, 0.92);
        root.add(post);
      }
      addInstancedTrees(
        root,
        shared,
        [
          {
            x: -0.96,
            y: hFn(-0.96, 0.42),
            z: 0.42,
            scale: 0.085,
            color: '#6b793e',
            style: 'acacia',
          },
          { x: 0.95, y: hFn(0.95, 0.35), z: 0.35, scale: 0.08, color: '#6e7c42', style: 'acacia' },
        ],
        localMaterials
      );
    });
  } else if (name === 'Cape Agulhas Lighthouse') {
    const heightAt = (x: number, z: number) => {
      const point = 1 - smoothstep(0.38, 1.15, Math.hypot(x * 0.95, (z + 0.45) * 0.85));
      const reef = smoothstep(0.0, 0.55, -z) * 0.16;
      return 0.44 + point * 0.72 + reef + fbm2(x * 2.3, z * 2.3) * 0.06;
    };
    terrainCfg = {
      strataTopColor: '#9c927d',
      strataBottomColor: '#4e4841',
      heightAt,
      waterLevel: 0.76,
      waterPalette: oceanWater,
      shoreSand: '#e3d5b2',
      topColorAt: (_x, _z, h, slope, out) => {
        if (h < 0.78) out.set('#7a705d');
        else if (slope > 0.3) out.set('#968b76');
        else out.set('#5c733d');
      },
    };
    postDecorators.push((hFn) => {
      const redM = trackMat(new THREE.MeshStandardMaterial({ color: '#c84236', roughness: 0.58 }));
      const whiteM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#f2efe6', roughness: 0.62 })
      );
      const bronzeM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#6b5336', metalness: 0.8, roughness: 0.34 })
      );
      const beaconMat = trackGlowMat('#fff0b5', '#ffd166', 1.5);
      const lx = -0.15;
      const lz = -0.35;
      const ly = hFn(lx, lz);
      // Iconic red-and-white horizontal-banded Pharos lighthouse
      for (let b = 0; b < 4; b++) {
        const seg = new THREE.Mesh(shared.cylinderGeo, b % 2 === 0 ? whiteM : redM);
        const r = 0.14 - b * 0.014;
        seg.scale.set(r, 0.18, r);
        seg.position.set(lx, ly + 0.09 + b * 0.18, lz);
        seg.castShadow = true;
        root.add(seg);
      }
      const lantern = new THREE.Mesh(shared.cylinderGeo, beaconMat);
      lantern.scale.set(0.08, 0.12, 0.08);
      lantern.position.set(lx, ly + 0.84, lz);
      const cap = new THREE.Mesh(shared.coneGeo, redM);
      cap.scale.set(0.11, 0.14, 0.11);
      cap.position.set(lx, ly + 0.96, lz);
      root.add(lantern, cap);
      // Southernmost tip monument cairn overlooking the reef
      const my = hFn(0.45, 0.42);
      const cairn = new THREE.Mesh(shared.boxGeo, whiteM);
      cairn.scale.set(0.16, 0.12, 0.16);
      cairn.position.set(0.45, my + 0.06, 0.42);
      const plaque = new THREE.Mesh(shared.cylinderGeo, bronzeM);
      plaque.scale.set(0.07, 0.04, 0.07);
      plaque.position.set(0.45, my + 0.13, 0.42);
      root.add(cairn, plaque);
      const timberM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#7d5b3e', roughness: 0.85 })
      );
      root.add(
        buildBoardwalkSection(kit, timberM, 0.18, hFn(0.18, 0.05) + 0.02, 0.05, 0.68, 0.12, 0.72)
      );
      addLocalMistPlume(0.15, 0.8, 0.95, 1.3, 0.34, '#e6f6ff', 0.34, -0.35, 0.25);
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
    postDecorators.push((hFn) => {
      const barkM = trackMat(new THREE.MeshStandardMaterial({ color: '#9c7d65', roughness: 0.92 }));
      const leafM = trackMat(new THREE.MeshStandardMaterial({ color: '#4c752b', roughness: 0.88 }));
      const stoneWallM = trackMat(
        new THREE.MeshStandardMaterial({ color: '#a8673e', roughness: 0.9 })
      );
      const bx = 0.72;
      const bz = 0.45;
      const by = hFn(bx, bz);
      // Iconic swollen, buttressed Baobab tree
      root.add(buildBaobabTree(kit, barkM, leafM, bx, by, bz, 1.0));

      // Sandstone mesa boulders + Western Ascent stone steps + royal dry-stone summit courtyard + Golden Rhino sculpture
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

      // Western Ascent terraced stone steps ascending the cliff cleft
      for (let st = 0; st < 5; st++) {
        const sx = -0.62 + st * 0.072;
        const sz = 0.05 - st * 0.036;
        const step = new THREE.Mesh(shared.boxGeo, stoneWallM);
        step.scale.set(0.08, 0.025, 0.058);
        step.position.set(sx, hFn(sx, sz) + 0.012, sz);
        step.rotation.y = 0.45;
        root.add(step);
      }

      const royalWall = new THREE.Mesh(shared.boxGeo, stoneWallM);
      royalWall.scale.set(0.38, 0.055, 0.04);
      royalWall.position.set(-0.14, hFn(-0.14, -0.28) + 0.03, -0.28);
      const royalWing = new THREE.Mesh(shared.boxGeo, stoneWallM);
      royalWing.scale.set(0.04, 0.055, 0.28);
      royalWing.position.set(0.04, hFn(0.04, -0.14) + 0.03, -0.14);
      root.add(royalWall, royalWing);

      const goldM = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#e8b948',
          emissive: '#6e490a',
          emissiveIntensity: 0.22,
          metalness: 0.94,
          roughness: 0.22,
          clearcoat: 0.35,
          clearcoatRoughness: 0.18,
          envMapIntensity: 1.85,
        })
      );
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

      addInstancedRocks(
        root,
        shared,
        [
          [-0.95, 0.18, 0.13],
          [0.98, -0.15, 0.12],
          [-0.55, 0.88, 0.11],
          [0.42, 0.98, 0.1],
        ].map(([rx, rz, rs], i) => ({
          x: rx,
          y: hFn(rx, rz) + rs * 0.15,
          z: rz,
          sx: rs * 1.25,
          sy: rs * 0.65,
          sz: rs,
          ry: i * 1.4,
          color: '#b2683c',
        })),
        localMaterials
      );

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
          {
            x: -1.12,
            y: hFn(-1.12, -0.22),
            z: -0.22,
            scale: 0.052,
            color: '#647f32',
            style: 'bush',
          },
          { x: 1.08, y: hFn(1.08, 0.85), z: 0.85, scale: 0.05, color: '#5b782d', style: 'bush' },
          { x: -0.45, y: hFn(-0.45, 0.96), z: 0.96, scale: 0.048, color: '#647f32', style: 'bush' },
          { x: 0.48, y: hFn(0.48, -1.04), z: -1.04, scale: 0.05, color: '#5b782d', style: 'bush' },
        ],
        localMaterials
      );
      addLocalMistPlume(0, 1.38, 0, 1.9, 0.44, '#f5d29c', 0.18, -0.45, 0.4);
    });
  }

  const terrainHeightAt = createTriangulatedTerrainSampler(terrainCfg.heightAt, {
    halfExtent: SLICE_HALF,
    segments: terrainCfg.segments ?? 64,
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

    // Soften cutaway rims with overhanging tufts tinted from the slice's own
    // surface palette, nestle damp stone collars along shorelines, and float
    // notched lily pads on calm inland water slices.
    const rimSampleColor = new THREE.Color();
    let rimDryCount = 0;
    let rimR = 0;
    let rimG = 0;
    let rimB = 0;
    const rimProbe = SLICE_HALF - 0.14;
    for (const [px, pz] of [
      [-rimProbe, -rimProbe],
      [rimProbe, -rimProbe],
      [-rimProbe, rimProbe],
      [rimProbe, rimProbe],
      [0, -rimProbe],
      [0, rimProbe],
      [-rimProbe, 0],
      [rimProbe, 0],
    ]) {
      const py = terrainHeightAt(px, pz);
      if (terrainCfg.waterLevel !== undefined && py <= terrainCfg.waterLevel + 0.03) continue;
      terrainCfg.topColorAt(px, pz, py, 0, rimSampleColor);
      rimR += rimSampleColor.r;
      rimG += rimSampleColor.g;
      rimB += rimSampleColor.b;
      rimDryCount++;
    }
    if (rimDryCount > 0) {
      rimSampleColor.setRGB(rimR / rimDryCount, rimG / rimDryCount, rimB / rimDryCount);
      // Skip pale sandy/ice rims and keep overhanging tufts for vegetated or earthy slices.
      const rimHsl = { h: 0, s: 0, l: 0 };
      rimSampleColor.getHSL(rimHsl);
      const isVegetatedOrEarthy = rimHsl.l < 0.72 && (rimHsl.s > 0.12 || rimHsl.l < 0.48);
      if (isVegetatedOrEarthy && name !== 'The Big Hole' && name !== 'Richtersveld') {
        const tufts = buildOverhangingRimTufts(
          kit,
          SLICE_HALF,
          terrainHeightAt,
          terrainCfg.waterLevel,
          `#${rimSampleColor.getHexString()}`
        );
        if (tufts) root.add(tufts);
      }
    }

    if (terrainCfg.waterLevel !== undefined) {
      const collar = buildEdgePebbleCollar(
        kit,
        SLICE_HALF,
        terrainHeightAt,
        terrainCfg.waterLevel,
        28
      );
      if (collar) root.add(collar);

      if (
        name === 'iSimangaliso Wetland Park' ||
        name === 'Gariep Dam' ||
        name === 'Clarens Village Square' ||
        name === 'Palace of the Lost City' ||
        name === 'Union Buildings'
      ) {
        const wl = terrainCfg.waterLevel;
        let lilySpot: [number, number] | null = null;
        for (let i = 0; i < 48 && !lilySpot; i++) {
          const a = i * 2.39996;
          const r = 0.18 + (i / 48) * (SLICE_HALF - 0.55);
          const lx = Math.cos(a) * r;
          const lz = Math.sin(a) * r;
          if (terrainHeightAt(lx, lz) < wl - 0.035) {
            lilySpot = [lx, lz];
          }
        }
        if (lilySpot) {
          root.add(buildLilyPadCluster(kit, lilySpot[0], wl, lilySpot[1], 7, 0.22));
        }
      }
    }

    // Add 16-mini-worlds inspired cutaway infrastructure, utility lines, water towers,
    // seasonal tree variety, and rim-breaking ambient breeze particles.
    const pipeSlices = new Set([
      'Union Buildings',
      'Orlando Towers',
      'Clarens Village Square',
      'Gariep Dam',
      'The Big Hole',
      'Robben Island',
      'Palace of the Lost City',
      'Cape Agulhas Lighthouse',
    ]);
    const wlCheck = terrainCfg.waterLevel ?? -99;
    const baseY = terrainCfg.baseY ?? 0;
    if (pipeSlices.has(name)) {
      const frontDry = terrainHeightAt(-0.45, SLICE_HALF - 0.06) > wlCheck + 0.14;
      const rightDry = terrainHeightAt(SLICE_HALF - 0.06, -0.45) > wlCheck + 0.14;
      if (frontDry || rightDry) {
        const useCulvert =
          name === 'Union Buildings' ||
          name === 'Orlando Towers' ||
          name === 'Gariep Dam' ||
          name === 'The Big Hole';
        root.add(
          buildCutawayPipesAndCulverts(kit, SLICE_HALF, baseY, terrainHeightAt, {
            culvert: useCulvert,
            warmGlow: name === 'Orlando Towers' || name === 'The Big Hole',
            face: frontDry ? 'front' : 'right',
          })
        );
      }
    }

    const poleLines: Record<string, ReadonlyArray<readonly [number, number]>> = {
      'Clarens Village Square': [
        [-1.32, 1.18],
        [-0.55, 1.12],
        [0.45, 1.08],
        [1.32, 1.04],
      ],
      'Orlando Towers': [
        [-1.3, 0.96],
        [-0.4, 0.92],
        [0.52, 0.88],
        [1.3, 0.84],
      ],
      'Sani Pass': [
        [-1.24, 0.8],
        [-0.4, 0.42],
        [0.48, -0.1],
      ],
      'Cape Agulhas Lighthouse': [
        [-1.2, 0.55],
        [-0.42, 0.45],
        [0.35, 0.35],
      ],
    };
    const polePts = poleLines[name];
    if (polePts) {
      const dryPts = polePts.filter(([px, pz]) => terrainHeightAt(px, pz) > wlCheck + 0.05);
      if (dryPts.length >= 2) {
        root.add(buildPowerPoleLine(kit, dryPts, terrainHeightAt, 0.34));
      }
    }

    const towerCoords: Record<string, readonly [number, number, number]> = {
      'Orlando Towers': [-1.02, -0.78, 0.88],
      'Robben Island': [-0.95, -0.72, 0.78],
      'The Big Hole': [1.02, -0.82, 0.84],
      'Clarens Village Square': [1.06, -0.92, 0.72],
    };
    const towerSpot = towerCoords[name];
    if (towerSpot && terrainHeightAt(towerSpot[0], towerSpot[1]) > wlCheck + 0.08) {
      const ty = terrainHeightAt(towerSpot[0], towerSpot[1]);
      root.add(buildRooftopWaterTower(kit, towerSpot[0], ty - 0.01, towerSpot[1], towerSpot[2]));
    }

    if (
      name === 'Golden Gate Highlands' ||
      name === 'Sani Pass' ||
      name === 'Drakensberg Amphitheatre' ||
      name === 'Clarens Village Square'
    ) {
      const frosted = name === 'Sani Pass' || name === 'Drakensberg Amphitheatre';
      for (const [tx, tz, sc] of [
        [-1.12, -0.98, 0.95],
        [-0.86, -1.16, 0.82],
        [1.14, -1.04, 0.9],
      ] as const) {
        const ty = terrainHeightAt(tx, tz);
        if (ty <= wlCheck + 0.05) continue;
        root.add(buildLayeredConifer(kit, tx, ty - 0.01, tz, sc, frosted));
      }
      const bx = name === 'Clarens Village Square' ? -1.16 : 0.96;
      const bz = name === 'Clarens Village Square' ? 0.42 : 0.96;
      const by = terrainHeightAt(bx, bz);
      if (by > wlCheck + 0.05) {
        root.add(buildBareWinterTree(kit, bx, by - 0.01, bz, 0.9, frosted));
      }
    }

    const breezeConfigs: Record<
      string,
      { color: string; count: number; liftY: number; size: number }
    > = {
      'Table Mountain': { color: '#eef5fb', count: 16, liftY: 1.55, size: 0.026 },
      'Cape Point Lighthouse': { color: '#e3f4ff', count: 16, liftY: 1.02, size: 0.022 },
      'Clarens Village Square': { color: '#e2a856', count: 18, liftY: 0.92, size: 0.026 },
      'Augrabies Falls': { color: '#e8f8ff', count: 18, liftY: 0.96, size: 0.024 },
      'Drakensberg Amphitheatre': { color: '#f0f7fc', count: 18, liftY: 1.62, size: 0.026 },
      'Orlando Towers': { color: '#edd4a6', count: 14, liftY: 0.95, size: 0.02 },
    };
    const breeze = breezeConfigs[name];
    if (breeze) {
      const builtBreeze = buildRimBreezeParticles(
        kit,
        SLICE_HALF,
        breeze.liftY,
        breeze.count,
        breeze.color,
        breeze.size
      );
      root.add(builtBreeze.mesh);
      sliceTicks.push(builtBreeze.tick);
    }

    // --- Extreme-detail diorama layer: protruding cutaway geology, footings,
    // coastal surf rollers, jetties/kayaks, Karoo windpumps, stone bridges,
    // rooftop HVAC clutter, street props, talus scree, and warm portal halos ---
    const outcropSlices = new Set([
      'Table Mountain',
      'Golden Gate Highlands',
      'Drakensberg Amphitheatre',
      'Cradle of Humankind',
      'Taung Skull Site',
      'Three Rondavels',
      'God’s Window',
      'Augrabies Falls',
      'Mapungubwe Hill',
      'Sani Pass',
    ]);
    if (outcropSlices.has(name)) {
      const outcrops = buildCutawayStrataOutcrops(
        kit,
        SLICE_HALF,
        baseY,
        terrainHeightAt,
        terrainCfg.waterLevel,
        terrainCfg.strataBottomColor
      );
      if (outcrops) root.add(outcrops);
    }

    const withFootings = pipeSlices.has(name) || name === 'Groot Constantia';
    if (withFootings || outcropSlices.has(name) || name === 'Storms River Mouth') {
      root.add(
        buildCutawaySubsurfaceDetails(
          kit,
          SLICE_HALF,
          baseY,
          terrainHeightAt,
          terrainCfg.waterLevel,
          withFootings
        )
      );
    }

    if (name === 'Orlando Towers' || name === 'The Big Hole') {
      const along = 0.56;
      const rimY = terrainHeightAt(along, SLICE_HALF - 0.05);
      if (rimY > wlCheck + 0.14) {
        const hy = baseY + Math.max(0.14, (rimY - baseY) * 0.34) + 0.03;
        root.add(buildWarmPortalHalo(kit, along, hy, SLICE_HALF + 0.042, '#ffbe66', 0.24));
      }
    }

    const coastalSurfSlices = new Set([
      'Cape Point Lighthouse',
      'Cape Agulhas Lighthouse',
      'Hermanus Whale Watching',
      'Hole in the Wall',
      'iSimangaliso Wetland Park',
      'Boulders Beach',
      'Knysna Heads',
      'Robben Island',
    ]);
    if (terrainCfg.waterLevel !== undefined && coastalSurfSlices.has(name)) {
      const surf = buildCoastalSurfBreak(kit, SLICE_HALF, terrainCfg.waterLevel, terrainHeightAt);
      if (surf) {
        root.add(surf.mesh);
        sliceTicks.push(surf.tick);
      }
    }

    const windpumpCoords: Record<string, readonly [number, number, number]> = {
      Richtersveld: [-1.06, -0.82, 0.85],
      'Gariep Dam': [1.08, -0.96, 0.78],
      'Taung Skull Site': [1.06, -0.84, 0.8],
      'Mapungubwe Hill': [-1.08, 0.78, 0.76],
    };
    const wp = windpumpCoords[name];
    if (wp && terrainHeightAt(wp[0], wp[1]) > wlCheck + 0.06) {
      const wy = terrainHeightAt(wp[0], wp[1]);
      const builtWp = buildKarooWindpump(kit, wp[0], wy - 0.01, wp[1], wp[2]);
      root.add(builtWp.group);
      sliceTicks.push(builtWp.tick);
    }

    const bridgeCoords: Record<string, readonly [number, number, number, number]> = {
      'Clarens Village Square': [0.58, 0.74, 0.38, 0.4],
      'Storms River Mouth': [-0.62, 0.56, 0.44, -0.5],
      'Union Buildings': [-0.74, 0.62, 0.42, 0.12],
    };
    const br = bridgeCoords[name];
    if (br) {
      const by = Math.max(terrainHeightAt(br[0], br[1]), wlCheck + 0.02);
      root.add(buildStoneArchFootbridge(kit, br[0], by - 0.015, br[1], br[2], 0.15, br[3]));
    }

    const jettySlices = new Set([
      'Knysna Heads',
      'Boulders Beach',
      'Storms River Mouth',
      'iSimangaliso Wetland Park',
      'Hermanus Whale Watching',
      'Robben Island',
    ]);
    if (terrainCfg.waterLevel !== undefined && jettySlices.has(name)) {
      const wl = terrainCfg.waterLevel;
      let jSpot: [number, number] | null = null;
      for (let i = 0; i < 64 && !jSpot; i++) {
        const a = i * 2.39996 + 0.8;
        const r = 0.25 + (i / 64) * (SLICE_HALF - 0.48);
        const jx = Math.cos(a) * r;
        const jz = Math.sin(a) * r;
        const h = terrainHeightAt(jx, jz);
        if (h < wl - 0.045 && h > wl - 0.38) {
          jSpot = [jx, jz];
        }
      }
      if (jSpot) {
        const jetty = buildTimberJettyAndKayak(kit, jSpot[0], wl, jSpot[1], 0.4);
        root.add(jetty.group);
        sliceTicks.push(jetty.tick);
      }
    }

    const clutterSpots: Record<string, readonly [number, number, number]> = {
      'Orlando Towers': [0.88, -0.86, 0.82],
      'Union Buildings': [-0.92, -0.96, 0.78],
      'Robben Island': [0.86, -0.82, 0.76],
      'The Big Hole': [-0.92, -0.88, 0.8],
      'Clarens Village Square': [-0.96, -0.88, 0.72],
    };
    const cs = clutterSpots[name];
    if (cs && terrainHeightAt(cs[0], cs[1]) > wlCheck + 0.06) {
      const cy = terrainHeightAt(cs[0], cs[1]);
      root.add(buildRooftopMicroClutter(kit, cs[0], cy - 0.006, cs[1], cs[2]));
    }

    const streetSpots: Record<string, readonly [number, number, number, boolean]> = {
      'Clarens Village Square': [0.18, 0.94, 0.22, true],
      'Orlando Towers': [0.22, 0.86, -0.18, true],
      'Union Buildings': [0.46, 0.78, 0.0, false],
      'Cape Agulhas Lighthouse': [-0.36, 0.72, 0.35, false],
      'Palace of the Lost City': [0.44, 0.68, -0.25, true],
      'Groot Constantia': [-0.42, 0.82, 0.14, true],
    };
    const sp = streetSpots[name];
    if (sp && terrainHeightAt(sp[0], sp[1]) > wlCheck + 0.05) {
      const sy = terrainHeightAt(sp[0], sp[1]);
      root.add(buildStreetMicroProps(kit, sp[0], sy - 0.004, sp[1], sp[2], sp[3]));
    }

    const screeSlices = new Set([
      'Table Mountain',
      'Drakensberg Amphitheatre',
      'Golden Gate Highlands',
      'Augrabies Falls',
      'God’s Window',
      'Taung Skull Site',
      'Three Rondavels',
      'Hole in the Wall',
    ]);
    if (screeSlices.has(name)) {
      const scree = buildCliffScreeFan(
        kit,
        SLICE_HALF,
        terrainHeightAt,
        terrainCfg.waterLevel,
        terrainCfg.strataBottomColor,
        26
      );
      if (scree) root.add(scree);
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

  const SOARING_BIRDS_BY_SLICE: Record<
    string,
    { x: number; y: number; z: number; rx: number; rz: number; count: number; color: string }
  > = {
    'Table Mountain': {
      x: -0.04,
      y: 2.38,
      z: 0.12,
      rx: 0.92,
      rz: 0.72,
      count: 4,
      color: '#edf2f7',
    },
    'Cape Point Lighthouse': {
      x: -0.1,
      y: 2.16,
      z: -0.24,
      rx: 0.86,
      rz: 0.86,
      count: 5,
      color: '#f3f6fa',
    },
    'Three Rondavels': {
      x: 0.0,
      y: 2.36,
      z: -0.18,
      rx: 1.02,
      rz: 0.84,
      count: 4,
      color: '#4d3e31',
    },
    'Drakensberg Amphitheatre': {
      x: -0.08,
      y: 2.34,
      z: -0.2,
      rx: 1.0,
      rz: 0.86,
      count: 4,
      color: '#43382d',
    },
    'Storms River Mouth': {
      x: 0.05,
      y: 1.98,
      z: 0.24,
      rx: 0.88,
      rz: 0.72,
      count: 4,
      color: '#f1f5f9',
    },
    'Knysna Heads': { x: 0.0, y: 1.96, z: -0.1, rx: 0.94, rz: 0.82, count: 4, color: '#f0f5fa' },
    'Augrabies Falls': {
      x: 0.05,
      y: 1.98,
      z: -0.08,
      rx: 0.88,
      rz: 0.76,
      count: 3,
      color: '#5b4b3c',
    },
    'Boulders Beach': { x: 0.12, y: 1.88, z: 0.1, rx: 0.86, rz: 0.74, count: 4, color: '#eef3f8' },
    'Hole in the Wall': {
      x: 0.26,
      y: 1.98,
      z: 0.24,
      rx: 0.9,
      rz: 0.78,
      count: 4,
      color: '#f1f6fa',
    },
  };
  const birdSpec = SOARING_BIRDS_BY_SLICE[spec.landmarkName];
  if (birdSpec) {
    const birdMat = trackMat(
      new THREE.MeshStandardMaterial({ color: birdSpec.color, roughness: 0.65 })
    );
    const birdBodyMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#3b3d42', roughness: 0.7 })
    );
    const birds: Array<{
      group: THREE.Group;
      wingL: THREE.Mesh;
      wingR: THREE.Mesh;
      phase: number;
      speed: number;
      radiusScale: number;
      heightOffset: number;
    }> = [];
    const makeWingGeo = (side: -1 | 1): THREE.BufferGeometry => {
      const s = new THREE.Shape();
      s.moveTo(0, -0.008);
      s.lineTo(side * 0.024, -0.01);
      s.lineTo(side * 0.048, 0.002);
      s.lineTo(side * 0.038, 0.009);
      s.lineTo(0, 0.008);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, {
        depth: 0.0024,
        bevelEnabled: false,
        curveSegments: 1,
      });
      g.translate(0, 0, -0.0012);
      g.rotateX(-Math.PI * 0.5);
      g.computeVertexNormals();
      localGeometries.push(g);
      return g;
    };
    const wingGeoL = makeWingGeo(-1);
    const wingGeoR = makeWingGeo(1);
    for (let i = 0; i < birdSpec.count; i++) {
      const bird = new THREE.Group();
      const body = new THREE.Mesh(shared.sphereGeo, birdBodyMat);
      body.scale.set(0.011, 0.0075, 0.028);
      const wingL = new THREE.Mesh(wingGeoL, birdMat);
      wingL.position.set(0, 0.002, 0);
      const wingR = new THREE.Mesh(wingGeoR, birdMat);
      wingR.position.set(0, 0.002, 0);
      bird.add(body, wingL, wingR);
      bird.userData.noShadow = true;
      root.add(bird);
      birds.push({
        group: bird,
        wingL,
        wingR,
        phase: (i / birdSpec.count) * Math.PI * 2 + seed * 0.7,
        speed: 0.36 + (i % 3) * 0.09,
        radiusScale: 0.78 + (i % 2) * 0.24,
        heightOffset: (i % 3) * 0.09,
      });
    }
    sliceTicks.push((t) => {
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const ang = b.phase + t * b.speed;
        const rx = birdSpec.rx * b.radiusScale;
        const rz = birdSpec.rz * b.radiusScale;
        const bx = birdSpec.x + Math.cos(ang) * rx;
        const bz = birdSpec.z + Math.sin(ang * 1.08) * rz;
        const by = birdSpec.y + b.heightOffset + Math.sin(t * 1.4 + b.phase) * 0.06;
        const dx = -Math.sin(ang) * rx * b.speed;
        const dz = Math.cos(ang * 1.08) * rz * b.speed * 1.08;
        b.group.position.set(bx, by, bz);
        b.group.rotation.y = Math.atan2(dx, dz);
        b.group.rotation.z = Math.sin(ang) * 0.14;
        const glideMask = Math.max(0.18, Math.sin(t * 0.8 + b.phase) * 0.5 + 0.5);
        const flap = Math.sin(t * 7.8 + b.phase * 2.0) * 0.38 * glideMask;
        b.wingL.rotation.z = flap;
        b.wingR.rotation.z = -flap;
      }
    });
  }

  // Street furniture lamps sampled from the curated road ribbons.
  if (sliceLamps.length) {
    addStreetLampSet(root, sliceLamps, { anchors: false, contactShadows: false });
  }

  // Keep clean unobstructed airspace above cutaway models (Table Mountain manages its own sculpted Tablecloth).
  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'slice-cloud-empty';
  root.add(cloudGroup);

  // Museum-grade chamfered pedestal, brushed-brass moldings, lectern nameplate & isolation feet
  const landmarkMeta = spec.landmarkIndex >= 0 ? LANDMARKS[spec.landmarkIndex] : undefined;
  const pedestal = buildPlacesPedestal({
    half: SLICE_HALF,
    baseY: terrainCfg.baseY ?? 0,
    title: spec.landmarkName,
    subtitle: spec.subtitle,
    strataTopColor: terrainCfg.strataTopColor,
    strataBottomColor: terrainCfg.strataBottomColor,
    landmarkMeta,
    landmarkName: spec.landmarkName,
  });
  root.add(pedestal.group);
  for (const m of pedestal.materials) localMaterials.push(m);

  // Thin glowing focus trim hugging the exact seam between the strata block and museum pedestal
  const ringMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e8b04a',
      emissive: '#e8b04a',
      emissiveIntensity: 0.12,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  ringMat.userData.noMicroDetail = true;
  const ringMesh = new THREE.Mesh(pedestal.focusTrimGeo, ringMat);
  ringMesh.position.y = pedestal.focusTrimY;
  ringMesh.renderOrder = 1;
  ringMesh.visible = false;
  ringMesh.userData.noShadow = true;
  ringMesh.userData.cannotReceiveAO = true;
  ringMesh.userData.standGeometry = true;
  root.add(ringMesh);

  for (let i = 0; i < localMaterials.length; i++) {
    const mat = localMaterials[i];
    if (mat instanceof THREE.MeshStandardMaterial) {
      patchPlacesVolumetricFog(mat, shared.env);

      // Calibrate IBL reflections & subtle brushed normals by physical material class
      // so glass/metal catch vivid sky reflections while matte stone keeps deep contrast.
      const isMatte = mat.roughness >= 0.7 && mat.metalness <= 0.15;
      const isMetal = mat.metalness >= 0.36;
      if (!mat.userData?.noMicroDetail) {
        if (isMetal) {
          mat.envMapIntensity = Math.max(mat.envMapIntensity, 1.55);
          if (!mat.map && !mat.normalMap && mat.roughness >= 0.22 && normalMapsActive()) {
            mat.roughnessMap = getBrushedRoughnessTexture();
            mat.normalMap = getBrushedNormalTexture();
            mat.normalScale = new THREE.Vector2(0.55, 0.55);
          }
        } else if (mat.roughness < 0.3) {
          mat.envMapIntensity = Math.max(mat.envMapIntensity, 1.45);
        } else if (isMatte) {
          mat.envMapIntensity = Math.min(mat.envMapIntensity, 0.42);
        } else {
          mat.envMapIntensity = Math.max(mat.envMapIntensity, 0.72);
        }
      }

      if (
        !mat.userData?.noMicroDetail &&
        !mat.userData?.windy &&
        !mat.transparent &&
        mat.opacity >= 1 &&
        !mat.map
      ) {
        if (isMatte) {
          applyMicroDetail(mat, { scale: 4.4, albedo: 0.24, roughness: 0.44, bump: 0.18 });
        } else {
          applyMicroDetail(mat, { scale: 4.0, albedo: 0.16, roughness: 0.32, bump: 0.12 });
        }
      }
    }
  }

  // Invisible bounding hit-box for fast, crisp raycast picking across all 28 islands
  const hitGeo = new THREE.BoxGeometry(3.15, 2.75, 3.32);
  localGeometries.push(hitGeo);
  const hitMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitBox = new THREE.Mesh(hitGeo, hitMat);
  hitBox.position.set(0, 1.12, 0.06);
  hitBox.userData.landmarkIndex = spec.landmarkIndex;
  hitBox.userData.sliceIndex = seed;
  hitBox.userData.noGroundHit = true;
  root.add(hitBox);

  let lastRoadWet = -1;
  const tick = (elapsed: number, litStrength: number) => {
    const wet = Math.max(0, Math.min(1, WU.rain.value));
    if (Math.abs(wet - lastRoadWet) > 0.01) {
      lastRoadWet = wet;
      for (const road of roadMaterials) {
        road.roughness = 0.84 - wet * 0.42;
        road.clearcoat = 0.08 + wet * 0.56;
        road.clearcoatRoughness = 0.58 - wet * 0.36;
      }
    }
    const nightWindowGlow = Math.max(0, (litStrength - 0.06) / 0.94);
    for (let i = 0; i < nightWindowMats.length; i++) {
      nightWindowMats[i].emissiveIntensity = nightWindowGlow * 1.45;
    }
    for (let i = 0; i < glowMats.length; i++) {
      glowMats[i].emissiveIntensity = 0.32 + litStrength * 1.4;
    }
    // Vehicle lamps are night-only: unlike beacons they stay dark at noon.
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
      localGeometries.forEach((g) => {
        if (!g.userData?.sharedResource) g.dispose();
      });
      localMaterials.forEach((m) => m.dispose());
      pedestal.disposables.forEach((d) => d.dispose());
    },
  };
}
