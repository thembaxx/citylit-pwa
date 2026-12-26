import * as THREE from 'three';
import type { LandmarkBiome, QualityIndex } from '../types/citylit';
import type { CoastalShorelineSite } from './coastalSurfEffects';
import type { WebGPUAdapterProfile, WebGPUResources } from './renderer/types';

export type GpuArchitectureFamily =
  | 'adreno'
  | 'mali'
  | 'apple'
  | 'powervr'
  | 'amd-rdna'
  | 'amd-gcn'
  | 'intel'
  | 'nvidia'
  | 'unknown';

export type ComputeParticleWorkload = 'ambient' | 'coastal';

export interface ComputeParticleBudget {
  readonly ambientCapacity: number;
  readonly coastalCapacity: number;
  readonly maxCoastalSites: number;
  /** Ambient dust/pollen workgroup size (kept as `workgroupSize` for callers). */
  readonly workgroupSize: number;
  readonly ambientWorkgroupSize: number;
  readonly coastalWorkgroupSize: number;
  readonly ambientDispatchGroups: number;
  readonly coastalDispatchGroups: number;
  readonly architecture: GpuArchitectureFamily;
}

export interface ComputeAmbientOptions {
  readonly qualityIndex: QualityIndex;
  readonly motionScale: number;
  readonly wind: number;
  readonly rain: number;
  readonly fog: number;
  readonly storm: number;
  readonly night: number;
  readonly season: number;
  readonly windDir: THREE.Vector2;
  readonly studioWeight: number;
}

export interface ComputeCoastalOptions {
  readonly tideOffset: number;
  readonly tideNorm: number;
  readonly tidalRangeMultiplier: number;
  readonly wind: number;
  readonly windDir: THREE.Vector2;
  readonly sun: number;
  readonly hor: number;
  readonly moonRadiance: number;
  readonly isStudio: boolean;
  readonly pointScale: number;
}

export interface WebGPUParticleComputeController {
  readonly budget: ComputeParticleBudget;
  readonly ambientPoints: THREE.Points;
  readonly coastalPoints: THREE.Points;
  readonly hasCoastalSites: boolean;
  setBiome: (biome: LandmarkBiome, key?: string) => void;
  setHidden: (hidden: boolean) => void;
  setCoastalSites: (sites: readonly CoastalShorelineSite[]) => void;
  updateAmbient: (dt: number, elapsed: number, opts: ComputeAmbientOptions) => void;
  updateCoastal: (dt: number, opts: ComputeCoastalOptions) => void;
  dispatch: () => void;
  dispose: () => void;
}

const DEFAULT_MAX_WORKGROUP_X = 256;
const MAX_COASTAL_SITES = 16;

const BIOME_PALETTES: Record<LandmarkBiome, readonly [string, string]> = {
  mountain: ['#8ca667', '#d8be7d'],
  savannah: ['#c9a959', '#e2c57e'],
  desert: ['#d7a66a', '#e8c996'],
  coastal: ['#a9cbb8', '#e6f3f5'],
  wetland: ['#72a669', '#bad289'],
  waterfall: ['#80b878', '#d7f1f5'],
  urban: ['#89aa6d', '#c796e8'],
};

function floorPowerOfTwo(value: number): number {
  let n = Math.max(1, Math.floor(value));
  n |= n >> 1;
  n |= n >> 2;
  n |= n >> 4;
  n |= n >> 8;
  n |= n >> 16;
  return n - (n >> 1);
}

function ceilPowerOfTwo(value: number): number {
  let n = Math.max(1, Math.ceil(value));
  n -= 1;
  n |= n >> 1;
  n |= n >> 2;
  n |= n >> 4;
  n |= n >> 8;
  n |= n >> 16;
  return n + 1;
}

/**
 * Map WebGPU adapter metadata into a GPU microarchitecture family whose native
 * subgroup/wavefront width governs optimal 1D compute workgroup sizing.
 */
export function classifyGpuArchitecture(profile?: WebGPUAdapterProfile): GpuArchitectureFamily {
  if (!profile) return 'unknown';
  const hay = [profile.vendor, profile.architecture, profile.device, profile.description]
    .filter((s): s is string => typeof s === 'string' && s.length > 0)
    .join(' ')
    .toLowerCase();
  if (!hay) return 'unknown';

  if (hay.includes('adreno') || hay.includes('qualcomm')) return 'adreno';
  if (
    hay.includes('mali') ||
    hay.includes('immortalis') ||
    hay.includes('valhall') ||
    hay.includes('bifrost') ||
    hay.includes('midgard') ||
    /\barm\b/.test(hay)
  ) {
    return 'mali';
  }
  if (hay.includes('apple') || /\bagx\b/.test(hay) || hay.includes('metal-3')) return 'apple';
  if (
    hay.includes('powervr') ||
    hay.includes('imgtec') ||
    hay.includes('imagination') ||
    hay.includes('rogue') ||
    /\b(bxt|bxs|cxt|dxt)\b/.test(hay)
  ) {
    return 'powervr';
  }
  if (
    hay.includes('gcn') ||
    hay.includes('vega') ||
    hay.includes('polaris') ||
    hay.includes('ellesmere')
  ) {
    return 'amd-gcn';
  }
  if (
    hay.includes('xclipse') ||
    hay.includes('rdna') ||
    hay.includes('samsung') ||
    hay.includes('radeon') ||
    /\bamd\b/.test(hay)
  ) {
    return 'amd-rdna';
  }
  if (
    hay.includes('intel') ||
    hay.includes('alchemist') ||
    hay.includes('battlemage') ||
    hay.includes('uhd') ||
    hay.includes('iris') ||
    /\bgen-\d/.test(hay) ||
    /\bxe\b/.test(hay)
  ) {
    return 'intel';
  }
  if (
    hay.includes('nvidia') ||
    hay.includes('geforce') ||
    hay.includes('rtx') ||
    hay.includes('ampere') ||
    hay.includes('turing') ||
    hay.includes('hopper') ||
    hay.includes('blackwell') ||
    hay.includes('pascal') ||
    /\bada\b/.test(hay)
  ) {
    return 'nvidia';
  }
  return 'unknown';
}

/**
 * Pick the highest-occupancy power-of-two 1D workgroup size for a particle kernel:
 * - Adreno (64-wide wavefront): always 64 to avoid 50% wasted lanes.
 * - Mali Valhall/Immortalis (16-wide warp): 64 ambient (latency hiding), 32 coastal (core spread).
 * - Apple AGX (32-wide SIMD): 64 ambient (32 on compact <=256), 32 coastal.
 * - PowerVR (32-wide USC, register-sensitive): 32 coastal & compact/<=512 ambient.
 * - AMD RDNA / Samsung Xclipse (Wave32/Wave64): 64 prevents half-empty Wave64s.
 * - AMD GCN (Wave64): 64 always.
 * - Intel Xe / NVIDIA (16-32 wide): 64 ambient (more SMs/EUs), 32 coastal on compact/<=256.
 * Always aligns up to `subgroupMinSize` (if reported) and clamps to device limits & capacity.
 */
export function selectOptimalWorkgroupSize(
  family: GpuArchitectureFamily,
  workload: ComputeParticleWorkload,
  capacity: number,
  isCompact: boolean,
  profile?: WebGPUAdapterProfile
): number {
  let target = 64;
  switch (family) {
    case 'adreno':
    case 'amd-gcn':
    case 'amd-rdna':
      target = 64;
      break;
    case 'mali':
      target = workload === 'coastal' ? 32 : 64;
      break;
    case 'apple':
      target = workload === 'coastal' ? 32 : isCompact && capacity <= 256 ? 32 : 64;
      break;
    case 'powervr':
      target = workload === 'coastal' || isCompact || capacity <= 512 ? 32 : 64;
      break;
    case 'intel':
    case 'nvidia':
    case 'unknown':
    default:
      target = workload === 'coastal' && (isCompact || capacity <= 256) ? 32 : 64;
      break;
  }

  // Respect explicit hardware minimum subgroup width so waves never dispatch half-empty.
  const minSubgroup = profile?.subgroupMinSize;
  if (typeof minSubgroup === 'number' && Number.isFinite(minSubgroup) && minSubgroup >= 4) {
    const alignedMin = ceilPowerOfTwo(Math.min(128, minSubgroup));
    if (target < alignedMin) target = alignedMin;
  }

  const limitX =
    typeof profile?.maxComputeWorkgroupSizeX === 'number' &&
    Number.isFinite(profile.maxComputeWorkgroupSizeX) &&
    profile.maxComputeWorkgroupSizeX > 0
      ? profile.maxComputeWorkgroupSizeX
      : DEFAULT_MAX_WORKGROUP_X;
  const limitInv =
    typeof profile?.maxComputeInvocationsPerWorkgroup === 'number' &&
    Number.isFinite(profile.maxComputeInvocationsPerWorkgroup) &&
    profile.maxComputeInvocationsPerWorkgroup > 0
      ? profile.maxComputeInvocationsPerWorkgroup
      : DEFAULT_MAX_WORKGROUP_X;

  const hardCap = Math.max(1, Math.min(capacity, limitX, limitInv));
  return floorPowerOfTwo(Math.min(target, hardCap));
}

/**
 * Compute adaptive particle capacities and GPU-architecture-tuned workgroup sizes.
 * Pure helper kept free of WebGPU imports so unit tests run directly in Node.
 */
export function planComputeParticleBudget(
  qualityIndex: QualityIndex,
  isCompact: boolean,
  deviceMemoryGb?: number,
  adapterProfile?: WebGPUAdapterProfile
): ComputeParticleBudget {
  const lowMem = deviceMemoryGb !== undefined && deviceMemoryGb > 0 && deviceMemoryGb <= 4;
  let ambientCapacity = 1024;
  let coastalCapacity = 512;
  if (qualityIndex >= 2 || (isCompact && lowMem)) {
    ambientCapacity = 256;
    coastalCapacity = 128;
  } else if (qualityIndex === 1 || isCompact || lowMem) {
    ambientCapacity = 512;
    coastalCapacity = 256;
  }

  const architecture = classifyGpuArchitecture(adapterProfile);
  const ambientWorkgroupSize = selectOptimalWorkgroupSize(
    architecture,
    'ambient',
    ambientCapacity,
    isCompact,
    adapterProfile
  );
  const coastalWorkgroupSize = selectOptimalWorkgroupSize(
    architecture,
    'coastal',
    coastalCapacity,
    isCompact,
    adapterProfile
  );

  return {
    ambientCapacity,
    coastalCapacity,
    maxCoastalSites: MAX_COASTAL_SITES,
    workgroupSize: ambientWorkgroupSize,
    ambientWorkgroupSize,
    coastalWorkgroupSize,
    ambientDispatchGroups: Math.ceil(ambientCapacity / ambientWorkgroupSize),
    coastalDispatchGroups: Math.ceil(coastalCapacity / coastalWorkgroupSize),
    architecture,
  };
}

/**
 * Pack shoreline site records into two contiguous `vec4` float buffers for
 * read-only WebGPU storage lookup inside the coastal mist/spray compute shader.
 */
export function packCoastalSiteBuffers(
  sites: readonly CoastalShorelineSite[],
  maxSites = MAX_COASTAL_SITES
): {
  originImpact: Float32Array;
  dirMeta: Float32Array;
  siteCount: number;
} {
  const originImpact = new Float32Array(maxSites * 4);
  const dirMeta = new Float32Array(maxSites * 4);
  const siteCount = Math.min(maxSites, sites.length);
  for (let i = 0; i < siteCount; i++) {
    const s = sites[i];
    const i4 = i * 4;
    originImpact[i4] = s.x;
    originImpact[i4 + 1] = s.waterY + 0.02;
    originImpact[i4 + 2] = s.z;
    originImpact[i4 + 3] = s.rockImpact;
    dirMeta[i4] = s.shoreInX;
    dirMeta[i4 + 1] = s.shoreInZ;
    dirMeta[i4 + 2] = 0.28 + s.rockImpact * 0.42;
    dirMeta[i4 + 3] = 0.65 + s.rockImpact * 0.55;
  }
  return { originImpact, dirMeta, siteCount };
}

/**
 * Creates a WebGPU compute-shader particle pipeline driving both ambient
 * wind/dust/pollen drift and coastal mist/breaker spray plumes completely on
 * the GPU via TSL storage buffers (`instancedArray`) and `PointsNodeMaterial`.
 */
export function createWebGPUParticleCompute(
  scene: THREE.Scene,
  resources: WebGPUResources,
  initialQuality: QualityIndex,
  isCompact: boolean,
  deviceMemoryGb?: number
): WebGPUParticleComputeController {
  const { raw, webgpuModule, tslModule: tsl, adapterProfile } = resources;
  const budget = planComputeParticleBudget(
    initialQuality,
    isCompact,
    deviceMemoryGb,
    adapterProfile
  );
  const {
    ambientCapacity,
    coastalCapacity,
    maxCoastalSites,
    ambientWorkgroupSize,
    coastalWorkgroupSize,
  } = budget;

  // --- Shared Ambient Dust / Mist / Pollen Compute State ---
  const ambientPosLife = tsl.instancedArray(ambientCapacity, 'vec4');
  const ambientVelScale = tsl.instancedArray(ambientCapacity, 'vec4');
  const ambientColAlpha = tsl.instancedArray(ambientCapacity, 'vec4');

  const uAmbDt = tsl.uniform(0.016);
  const uAmbTime = tsl.uniform(0);
  const uAmbWind = tsl.uniform(1);
  const uAmbWindDir = tsl.uniform(new THREE.Vector2(1, 0));
  const uAmbRain = tsl.uniform(0);
  const uAmbFog = tsl.uniform(0);
  const uAmbStorm = tsl.uniform(0);
  const uAmbNight = tsl.uniform(0);
  const uAmbOpacity = tsl.uniform(0.45);
  const uAmbBiomeMode = tsl.uniform(0);
  const uAmbActiveCount = tsl.uniform(ambientCapacity);
  const uAmbPointScale = tsl.uniform(180);
  const targetColA = new THREE.Color(BIOME_PALETTES.mountain[0]);
  const targetColB = new THREE.Color(BIOME_PALETTES.mountain[1]);
  const uAmbColA = tsl.uniform(targetColA.clone());
  const uAmbColB = tsl.uniform(targetColB.clone());

  const ambientInit = tsl
    .Fn(() => {
      const idx = tsl.instanceIndex;
      const fIdx = idx.toFloat();
      const h1 = tsl.hash(idx.add(11));
      const h2 = tsl.hash(idx.add(97));
      const h3 = tsl.hash(idx.add(211));
      const h4 = tsl.hash(idx.add(389));
      const h5 = tsl.hash(idx.add(613));

      const px = h1.mul(16.8).sub(8.4);
      const py = h2.mul(4.4).add(0.2);
      const pz = h3.mul(16.8).sub(8.4);

      ambientPosLife.element(idx).assign(tsl.vec4(px, py, pz, h4));
      ambientVelScale
        .element(idx)
        .assign(
          tsl.vec4(
            h4.sub(0.5).mul(0.2),
            h5.mul(0.18).negate().sub(0.05),
            h1.sub(0.5).mul(0.2),
            h5.mul(0.95).add(0.55)
          )
        );
      ambientColAlpha
        .element(idx)
        .assign(tsl.vec4(uAmbColA.r, uAmbColA.g, uAmbColA.b, tsl.float(0.0)));
      // Keep fIdx referenced cleanly if future drivers optimise unused expressions.
      ambientPosLife.element(idx).w.assign(tsl.fract(h4.add(fIdx.mul(0.0001))));
    })()
    .compute(ambientCapacity, [ambientWorkgroupSize]);

  const ambientUpdate = tsl
    .Fn(() => {
      const idx = tsl.instanceIndex;
      const posL = ambientPosLife.element(idx);
      const colA = ambientColAlpha.element(idx);

      const pos = posL.xyz.toVar();
      const phase = posL.w.toFloat().toVar();
      const seedMix = tsl.fract(idx.toFloat().mul(0.61803399));

      const windAxis = tsl.normalize(uAmbWindDir.add(tsl.vec2(0.0001, 0)));
      const perpAxis = tsl.vec2(windAxis.y.negate(), windAxis.x);

      const isMist = uAmbBiomeMode.greaterThan(0.5).and(uAmbBiomeMode.lessThan(1.5));
      const isDust = uAmbBiomeMode.greaterThan(1.5);
      const speedMul = tsl.select(isDust, tsl.float(1.25), tsl.float(1.0));
      const baseSpeed = uAmbWind
        .mul(1.45)
        .add(uAmbStorm.mul(1.2))
        .add(0.35)
        .mul(seedMix.mul(0.5).add(0.75))
        .mul(speedMul);

      const swirlScale = tsl.select(
        isDust,
        tsl.float(0.72),
        tsl.select(isMist, tsl.float(0.58), tsl.float(0.42))
      );
      const swirl = tsl
        .sin(uAmbTime.mul(uAmbWind.mul(0.45).add(0.9)).add(phase.mul(6.283185)))
        .mul(swirlScale.add(uAmbFog.mul(0.35)));
      const gust = tsl
        .sin(uAmbTime.mul(1.35).add(pos.x.mul(0.4)).add(phase.mul(6.283185)))
        .mul(uAmbStorm.mul(0.35).add(0.28));

      const horizStep = windAxis
        .mul(baseSpeed.add(gust.mul(0.35)))
        .add(perpAxis.mul(swirl.mul(0.65)))
        .mul(uAmbDt);

      const baseSpan = tsl.select(
        isDust,
        tsl.float(2.5),
        tsl.select(isMist, tsl.float(4.8), tsl.float(4.2))
      );
      const heightSpan = tsl.mix(
        baseSpan,
        tsl.float(2.1),
        tsl.clamp(uAmbRain.mul(0.8).add(uAmbStorm.mul(0.4)), 0, 1)
      );
      const fallRate = uAmbRain
        .mul(0.62)
        .add(0.14)
        .mul(tsl.select(isMist, tsl.float(0.55), tsl.float(1.0)));
      const flutterY = tsl
        .sin(uAmbTime.mul(uAmbWind.mul(0.8).add(2.2)).add(phase.mul(10.68)))
        .mul(uAmbWind.mul(0.14).add(0.16));

      pos.x.addAssign(horizStep.x);
      pos.z.addAssign(horizStep.y);
      pos.y.addAssign(fallRate.negate().mul(uAmbDt).add(flutterY.mul(uAmbDt)));

      // Smooth torus wrap over the 16.8m diorama volume without JS reassignment.
      const wrappedX = tsl.select(
        pos.x.greaterThan(8.4),
        pos.x.sub(16.8),
        tsl.select(pos.x.lessThan(-8.4), pos.x.add(16.8), pos.x)
      );
      const wrappedZ = tsl.select(
        pos.z.greaterThan(8.4),
        pos.z.sub(16.8),
        tsl.select(pos.z.lessThan(-8.4), pos.z.add(16.8), pos.z)
      );
      const wrappedY = tsl.select(
        pos.y.lessThan(0.18),
        heightSpan,
        tsl.select(pos.y.greaterThan(heightSpan.add(0.2)), tsl.float(0.22), pos.y)
      );
      pos.x.assign(wrappedX);
      pos.y.assign(wrappedY);
      pos.z.assign(wrappedZ);

      phase.assign(tsl.fract(phase.add(uAmbDt.mul(0.08))));
      posL.assign(tsl.vec4(pos, phase));

      const edgeDist = tsl.max(tsl.abs(pos.x), tsl.abs(pos.z));
      const edgeFade = tsl.float(1).sub(tsl.smoothstep(6.2, 8.3, edgeDist));
      const heightFade = tsl
        .smoothstep(0.15, 0.55, pos.y)
        .mul(tsl.float(1).sub(tsl.smoothstep(heightSpan.sub(0.6), heightSpan.add(0.25), pos.y)));
      const shimmer = tsl
        .sin(uAmbTime.mul(1.8).add(phase.mul(6.283185)))
        .mul(0.45)
        .add(0.55);
      const activeMask = tsl.select(
        idx.toFloat().lessThan(uAmbActiveCount),
        tsl.float(1),
        tsl.float(0)
      );
      const alpha = edgeFade.mul(heightFade).mul(shimmer).mul(uAmbOpacity).mul(activeMask);

      const baseCol = tsl.mix(
        tsl.vec3(uAmbColA.r, uAmbColA.g, uAmbColA.b),
        tsl.vec3(uAmbColB.r, uAmbColB.g, uAmbColB.b),
        seedMix
      );
      const pollenBoost = tsl
        .float(1)
        .sub(uAmbNight)
        .mul(tsl.float(1).sub(uAmbRain))
        .mul(tsl.select(uAmbBiomeMode.lessThan(0.5), tsl.float(0.14), tsl.float(0)))
        .mul(tsl.smoothstep(0.65, 1.0, seedMix));
      const litCol = baseCol
        .add(tsl.vec3(0.95, 0.85, 0.52).mul(pollenBoost))
        .mul(tsl.mix(tsl.float(1), tsl.float(0.72), uAmbRain.mul(0.85)));
      const finalCol = tsl.mix(litCol, litCol.mul(tsl.vec3(0.52, 0.62, 0.82)), uAmbNight.mul(0.7));
      colA.assign(tsl.vec4(finalCol, alpha));
    })()
    .compute(ambientCapacity, [ambientWorkgroupSize]);

  const ambientGeo = new THREE.BufferGeometry();
  ambientGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(ambientCapacity * 3), 3)
  );
  const ambientMat = new webgpuModule.PointsNodeMaterial();
  const ambColAlphaNode = ambientColAlpha.element(tsl.instanceIndex);
  const ambVelScaleNode = ambientVelScale.element(tsl.instanceIndex);
  const ambUvDist = tsl.uv().sub(0.5).length();
  const ambRadial = tsl.float(1).sub(tsl.smoothstep(0.08, 0.5, ambUvDist));
  ambientMat.positionNode = ambientPosLife.element(tsl.instanceIndex).xyz;
  ambientMat.colorNode = ambColAlphaNode.rgb;
  ambientMat.opacityNode = ambColAlphaNode.a.mul(ambRadial);
  ambientMat.sizeNode = tsl.clamp(
    ambVelScaleNode.w
      .mul(uAmbWind.clamp(0, 2.5).mul(0.032).add(0.11))
      .mul(uAmbPointScale)
      .mul(tsl.select(uAmbBiomeMode.greaterThan(0.5), tsl.float(0.28), tsl.float(0.22))),
    2.5,
    18.0
  );
  ambientMat.transparent = true;
  ambientMat.depthWrite = false;
  ambientMat.toneMapped = false;
  ambientMat.userData.noDissolve = true;
  ambientMat.userData.citylitComputeManaged = true;

  const ambientPoints = new THREE.Points(ambientGeo, ambientMat);
  ambientPoints.name = 'webgpu-compute-ambient-particles';
  ambientPoints.frustumCulled = false;
  ambientPoints.renderOrder = 2;
  ambientPoints.userData.noShadow = true;
  ambientPoints.userData.cannotReceiveAO = true;
  scene.add(ambientPoints);

  // --- Coastal Mist & Breaker Spray Compute State ---
  const initialOriginData = new Float32Array(maxCoastalSites * 4);
  const initialDirData = new Float32Array(maxCoastalSites * 4);
  const coastalSiteOrigin = tsl.instancedArray(initialOriginData, 'vec4');
  const coastalSiteDir = tsl.instancedArray(initialDirData, 'vec4');
  const coastalPosLife = tsl.instancedArray(coastalCapacity, 'vec4');
  const coastalColAlpha = tsl.instancedArray(coastalCapacity, 'vec4');
  // Constant per-particle random seeds hoisted into init to cut per-frame hash ALU and register pressure.
  const coastalSeed = tsl.instancedArray(coastalCapacity, 'vec4');

  const uCoastDt = tsl.uniform(0.016);
  const uCoastTide = tsl.uniform(0);
  const uCoastTideNorm = tsl.uniform(0.5);
  const uCoastTidalRange = tsl.uniform(1);
  const uCoastWind = tsl.uniform(1);
  const uCoastWindDir = tsl.uniform(new THREE.Vector2(1, 0));
  const uCoastSun = tsl.uniform(1);
  const uCoastHor = tsl.uniform(0);
  const uCoastMoonRad = tsl.uniform(0.75);
  const uCoastSiteCount = tsl.uniform(0);
  const uCoastPointScale = tsl.uniform(190);

  const coastalInit = tsl
    .Fn(() => {
      const idx = tsl.instanceIndex;
      const h1 = tsl.hash(idx.add(17));
      const hAlong = tsl.hash(idx.add(31)).sub(0.5).mul(0.94);
      const hOut = tsl.hash(idx.add(73)).sub(0.35).mul(0.24);
      const hArc = tsl.hash(idx.add(131)).mul(0.42).add(0.22);
      const hDrift = tsl.hash(idx.add(199)).mul(0.75).add(0.35);
      coastalPosLife.element(idx).assign(tsl.vec4(0, -50, 0, h1));
      coastalColAlpha.element(idx).assign(tsl.vec4(0.9, 0.96, 1.0, 0));
      coastalSeed.element(idx).assign(tsl.vec4(hAlong, hOut, hArc, hDrift));
    })()
    .compute(coastalCapacity, [coastalWorkgroupSize]);

  const coastalUpdate = tsl
    .Fn(() => {
      const idx = tsl.instanceIndex;
      const posL = coastalPosLife.element(idx);
      const colA = coastalColAlpha.element(idx);
      const seed = coastalSeed.element(idx);

      const safeCount = tsl.max(uCoastSiteCount, tsl.float(1));
      const siteIdx = tsl.mod(idx.toFloat(), safeCount).toUint();
      const originInfo = coastalSiteOrigin.element(siteIdx);
      const dirInfo = coastalSiteDir.element(siteIdx);

      const hAlong = seed.x;
      const hOut = seed.y;
      const hArc = seed.z;
      const hDrift = seed.w;
      const hWarm = tsl.fract(hAlong.add(hDrift).mul(3.17));

      const speed = tsl
        .clamp(uCoastTideNorm, 0, 1)
        .mul(0.22)
        .add(0.44)
        .add(tsl.min(uCoastWind, 1.8).mul(0.14));
      const nextLife = tsl.fract(posL.w.add(uCoastDt.mul(speed)));

      const tangentX = dirInfo.y.negate();
      const tangentZ = dirInfo.x;
      const tideEnergy = tsl
        .clamp(uCoastTideNorm, 0, 1)
        .mul(0.86)
        .add(0.42)
        .mul(tsl.clamp(uCoastTidalRange, 0.75, 1.25));
      const windEnergy = tsl.min(uCoastWind, 1.8).mul(0.28).add(0.82);
      const arc = nextLife.mul(tsl.float(1).sub(nextLife)).mul(4);
      const burst = nextLife.mul(0.26).add(0.06).mul(hDrift);
      const windPush = tsl.min(uCoastWind, 2).mul(nextLife).mul(hDrift).mul(0.38);

      const px = originInfo.x
        .add(tangentX.mul(hAlong))
        .add(dirInfo.x.mul(hOut.add(burst.mul(0.42))))
        .add(uCoastWindDir.x.mul(windPush));
      const py = originInfo.y
        .add(uCoastTide)
        .add(arc.mul(hArc).mul(dirInfo.w).mul(tideEnergy).mul(windEnergy));
      const pz = originInfo.z
        .add(tangentZ.mul(hAlong))
        .add(dirInfo.y.mul(hOut.add(burst.mul(0.42))))
        .add(uCoastWindDir.y.mul(windPush));

      posL.assign(tsl.vec4(tsl.clamp(px, -6.9, 6.9), py, tsl.clamp(pz, -6.9, 6.9), nextLife));

      const lifeFade = tsl
        .smoothstep(0, 0.16, nextLife)
        .mul(tsl.float(1).sub(tsl.smoothstep(0.58, 1, nextLife)));
      const hasSites = tsl.select(uCoastSiteCount.greaterThan(0.5), tsl.float(1), tsl.float(0));
      const tideAlpha = tsl.clamp(uCoastTideNorm, 0, 1).mul(0.48).add(0.52);
      const alpha = lifeFade.mul(tideAlpha).mul(0.76).mul(hasSites);

      const daySpray = tsl.vec3(0.92, 0.98, 1.0);
      const duskSpray = tsl.vec3(1.0, 0.84, 0.68);
      const nightSpray = tsl.mix(
        tsl.vec3(0.42, 0.6, 0.8),
        tsl.vec3(0.76, 0.92, 1.0),
        tsl.clamp(uCoastMoonRad, 0.14, 1)
      );
      const col = tsl.mix(
        tsl.mix(nightSpray, daySpray, tsl.clamp(uCoastSun.mul(1.15), 0, 1)),
        duskSpray,
        tsl.clamp(uCoastHor, 0, 1).mul(hWarm.mul(0.18).add(0.35))
      );
      colA.assign(tsl.vec4(col, alpha));
    })()
    .compute(coastalCapacity, [coastalWorkgroupSize]);

  const coastalGeo = new THREE.BufferGeometry();
  coastalGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(coastalCapacity * 3), 3)
  );
  const coastalMat = new webgpuModule.PointsNodeMaterial();
  const coastPosLifeNode = coastalPosLife.element(tsl.instanceIndex);
  const coastColAlphaNode = coastalColAlpha.element(tsl.instanceIndex);
  const coastD = tsl.uv().sub(0.5).length();
  const coastPuff = tsl.smoothstep(0.5, 0.06, coastD);
  const coastCore = tsl.smoothstep(0.24, 0, coastD);
  coastalMat.positionNode = coastPosLifeNode.xyz;
  coastalMat.colorNode = tsl.mix(coastColAlphaNode.rgb, tsl.vec3(1, 1, 1), coastCore.mul(0.25));
  coastalMat.opacityNode = coastColAlphaNode.a.mul(coastPuff);
  coastalMat.sizeNode = tsl.clamp(
    tsl
      .sin(coastPosLifeNode.w.mul(3.14159265))
      .mul(uCoastTideNorm.mul(0.48).add(0.72))
      .mul(uCoastPointScale)
      .mul(0.065),
    1.5,
    24.0
  );
  coastalMat.transparent = true;
  coastalMat.depthWrite = false;
  coastalMat.toneMapped = false;
  coastalMat.userData.noDissolve = true;
  coastalMat.userData.citylitComputeManaged = true;

  const coastalPoints = new THREE.Points(coastalGeo, coastalMat);
  coastalPoints.name = 'webgpu-compute-coastal-mist';
  coastalPoints.frustumCulled = false;
  coastalPoints.visible = false;
  coastalPoints.renderOrder = 4;
  coastalPoints.userData.noShadow = true;
  coastalPoints.userData.cannotReceiveAO = true;
  scene.add(coastalPoints);

  // Initialize storage buffers once on GPU.
  raw.compute(ambientInit);
  raw.compute(coastalInit);

  let hidden = false;
  let activeBiome: LandmarkBiome = 'mountain';
  let activeKey = '';
  let coastalSiteCount = 0;
  let ambientDirty = false;
  let coastalDirty = false;
  let simTime = 0;
  const colATmp = new THREE.Color();
  const colBTmp = new THREE.Color();
  const jacarandaCol = new THREE.Color('#c394ec');
  const autumnTint = new THREE.Color('#d98d4b');

  return {
    budget,
    ambientPoints,
    coastalPoints,
    get hasCoastalSites() {
      return coastalSiteCount > 0;
    },
    setBiome(biome, key = '') {
      activeBiome = biome;
      activeKey = key;
      const pal = BIOME_PALETTES[biome] ?? BIOME_PALETTES.mountain;
      targetColA.set(pal[0]);
      targetColB.set(pal[1]);
      if (
        key.includes('Union Buildings') ||
        key.includes('Voortrekker') ||
        key.includes('Constitution')
      ) {
        targetColB.copy(jacarandaCol);
      }
      uAmbBiomeMode.value =
        biome === 'coastal' || biome === 'waterfall' ? 1 : biome === 'desert' ? 2 : 0;
    },
    setHidden(nextHidden) {
      hidden = nextHidden;
      if (hidden) {
        ambientPoints.visible = false;
        coastalPoints.visible = false;
      }
    },
    setCoastalSites(sites) {
      const packed = packCoastalSiteBuffers(sites, maxCoastalSites);
      coastalSiteCount = packed.siteCount;
      uCoastSiteCount.value = coastalSiteCount;
      const originAttr = (coastalSiteOrigin as unknown as { value: THREE.BufferAttribute }).value;
      const dirAttr = (coastalSiteDir as unknown as { value: THREE.BufferAttribute }).value;
      if (originAttr?.array instanceof Float32Array) {
        originAttr.array.set(packed.originImpact);
        originAttr.needsUpdate = true;
      }
      if (dirAttr?.array instanceof Float32Array) {
        dirAttr.array.set(packed.dirMeta);
        dirAttr.needsUpdate = true;
      }
      coastalPoints.visible = !hidden && coastalSiteCount > 0;
    },
    updateAmbient(dt, _elapsed, opts) {
      if (hidden || opts.studioWeight >= 0.96) {
        ambientPoints.visible = false;
        ambientDirty = false;
        return;
      }
      const safeDt = Math.max(0, Math.min(0.05, dt)) * opts.motionScale;
      simTime += safeDt;

      const effectiveWind = Math.max(opts.wind, opts.storm * 1.4 + opts.rain * 0.35);
      const tierScale = opts.qualityIndex >= 2 ? 0.3 : opts.qualityIndex === 1 ? 0.58 : 1.0;
      const windDensity = THREE.MathUtils.clamp((effectiveWind - 0.12) / 1.8, 0.2, 1);
      const activeCount = Math.round(ambientCapacity * tierScale * windDensity);
      const weatherVisibility =
        THREE.MathUtils.clamp(0.2 + effectiveWind * 0.28 + opts.fog * 0.1, 0, 0.72) *
        (1 - opts.night * 0.24);

      ambientPoints.visible = activeCount > 0 && weatherVisibility > 0.02;
      if (!ambientPoints.visible) {
        ambientDirty = false;
        return;
      }

      const k = opts.motionScale === 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) * 2.5);
      colATmp.copy(targetColA);
      colBTmp.copy(targetColB);
      if (activeBiome !== 'coastal' && !activeKey.includes('Union Buildings')) {
        colBTmp.lerp(autumnTint, THREE.MathUtils.clamp(1 - opts.season, 0, 1) * 0.38);
      }
      uAmbColA.value.lerp(colATmp, k);
      uAmbColB.value.lerp(colBTmp, k);
      uAmbDt.value = safeDt;
      uAmbTime.value = simTime;
      uAmbWind.value = effectiveWind;
      uAmbWindDir.value.copy(opts.windDir);
      uAmbRain.value = opts.rain;
      uAmbFog.value = opts.fog;
      uAmbStorm.value = opts.storm;
      uAmbNight.value = opts.night;
      uAmbActiveCount.value = activeCount;
      uAmbOpacity.value += (weatherVisibility - uAmbOpacity.value) * k;
      uAmbPointScale.value = Math.min(260, Math.max(95, window.innerHeight * 0.22));
      ambientDirty = true;
    },
    updateCoastal(dt, opts) {
      if (hidden || opts.isStudio || coastalSiteCount === 0) {
        coastalPoints.visible = false;
        coastalDirty = false;
        return;
      }
      coastalPoints.visible = true;
      uCoastDt.value = Math.max(0, Math.min(0.05, dt));
      uCoastTide.value = opts.tideOffset;
      uCoastTideNorm.value = opts.tideNorm;
      uCoastTidalRange.value = opts.tidalRangeMultiplier;
      uCoastWind.value = opts.wind;
      uCoastWindDir.value.copy(opts.windDir);
      uCoastSun.value = opts.sun;
      uCoastHor.value = opts.hor;
      uCoastMoonRad.value = opts.moonRadiance;
      uCoastPointScale.value = opts.pointScale;
      coastalDirty = true;
    },
    dispatch() {
      if (ambientDirty) {
        raw.compute(ambientUpdate);
        ambientDirty = false;
      }
      if (coastalDirty) {
        raw.compute(coastalUpdate);
        coastalDirty = false;
      }
    },
    dispose() {
      scene.remove(ambientPoints);
      scene.remove(coastalPoints);
      ambientGeo.dispose();
      ambientMat.dispose();
      coastalGeo.dispose();
      coastalMat.dispose();
    },
  };
}
