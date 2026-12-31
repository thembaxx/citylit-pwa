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

export type ComputeParticleWorkload = 'ambient' | 'coastal' | 'snow';

export interface ComputeParticleBudget {
  readonly ambientCapacity: number;
  readonly coastalCapacity: number;
  readonly snowCapacity: number;
  readonly maxCoastalSites: number;
  /** Ambient dust/pollen workgroup size (kept as `workgroupSize` for callers). */
  readonly workgroupSize: number;
  readonly ambientWorkgroupSize: number;
  readonly coastalWorkgroupSize: number;
  readonly snowWorkgroupSize: number;
  readonly ambientDispatchGroups: number;
  readonly coastalDispatchGroups: number;
  readonly snowDispatchGroups: number;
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
  readonly storm?: number;
  readonly rain?: number;
  readonly fog?: number;
  readonly night?: number;
}

export interface ComputeSnowOptions {
  readonly motionScale: number;
  readonly opacity: number;
  readonly wind: number;
  readonly windDir: THREE.Vector2;
  readonly isStudio: boolean;
  readonly pointScale: number;
}

export interface WebGPUParticleComputeController {
  readonly ambientReady: Promise<void>;
  readonly budget: ComputeParticleBudget;
  readonly ambientPoints: THREE.Points;
  readonly coastalPoints: THREE.Points;
  readonly snowPoints: THREE.Points;
  readonly hasCoastalSites: boolean;
  setBiome: (biome: LandmarkBiome, key?: string) => void;
  setHidden: (hidden: boolean) => void;
  setCoastalSites: (sites: readonly CoastalShorelineSite[]) => void;
  setTransitionState: (
    active: boolean,
    cutY: number,
    direction: -1 | 1,
    accentColor: THREE.Color,
    intensity: number
  ) => void;
  recordFrameTime: (frameMs: number) => number | null;
  updateAmbient: (dt: number, elapsed: number, opts: ComputeAmbientOptions) => void;
  updateCoastal: (dt: number, opts: ComputeCoastalOptions) => void;
  updateSnow: (dt: number, opts: ComputeSnowOptions) => void;
  dispatch: () => void;
  dispose: () => void;
}

export const WORKGROUP_HINT_STORAGE_KEY = 'cl-webgpu-wg-hint';
export const ADAPTIVE_WORKGROUP_CANDIDATES = [32, 64, 128] as const;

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

export function readWorkgroupHint(storage?: Pick<Storage, 'getItem'> | null): number | null {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return null;
    const raw = store.getItem(WORKGROUP_HINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return (ADAPTIVE_WORKGROUP_CANDIDATES as readonly number[]).includes(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeWorkgroupHint(hint: number, storage?: Pick<Storage, 'setItem'> | null): void {
  if (!(ADAPTIVE_WORKGROUP_CANDIDATES as readonly number[]).includes(hint)) return;
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(WORKGROUP_HINT_STORAGE_KEY, String(hint));
  } catch {
    // Ignore storage quota/privacy rejections.
  }
}

/**
 * Lightweight frame-time probe for anonymized WebGPU adapters (`'unknown'`) where
 * browser privacy redacts GPU vendor strings. Measures rolling frame cost across
 * `[32, 64, 128]` candidates and locks the fastest hint into localStorage for
 * subsequent sessions.
 */
export class AdaptiveWorkgroupTuner {
  private readonly candidates: readonly number[];
  private readonly warmupFrames: number;
  private readonly samplesPerCandidate: number;
  private candidateIdx = 0;
  private warmupRemaining: number;
  private sampleCount = 0;
  private sampleSum = 0;
  private readonly averages: number[] = [];
  private lockedHint: number | null = null;

  constructor(
    candidates: readonly number[] = ADAPTIVE_WORKGROUP_CANDIDATES,
    warmupFrames = 4,
    samplesPerCandidate = 12,
    cachedHint: number | null = null
  ) {
    this.candidates = candidates;
    this.warmupFrames = Math.max(0, warmupFrames);
    this.samplesPerCandidate = Math.max(1, samplesPerCandidate);
    this.warmupRemaining = this.warmupFrames;
    this.lockedHint = cachedHint !== null && candidates.includes(cachedHint) ? cachedHint : null;
  }

  get currentCandidate(): number {
    return (
      this.lockedHint ?? this.candidates[Math.min(this.candidateIdx, this.candidates.length - 1)]
    );
  }

  get resolvedHint(): number | null {
    return this.lockedHint;
  }

  get isLocked(): boolean {
    return this.lockedHint !== null;
  }

  /** Record one frame duration (ms). Returns the winning workgroup hint when locked. */
  record(frameMs: number): number | null {
    if (this.lockedHint !== null) return this.lockedHint;
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) return null;
    if (this.warmupRemaining > 0) {
      this.warmupRemaining--;
      return null;
    }
    this.sampleSum += frameMs;
    this.sampleCount++;
    if (this.sampleCount < this.samplesPerCandidate) return null;

    this.averages.push(this.sampleSum / this.sampleCount);
    this.sampleSum = 0;
    this.sampleCount = 0;
    this.warmupRemaining = this.warmupFrames;
    this.candidateIdx++;

    if (this.candidateIdx >= this.candidates.length) {
      let bestIdx = 0;
      for (let i = 1; i < this.averages.length; i++) {
        if (this.averages[i] < this.averages[bestIdx]) bestIdx = i;
      }
      this.lockedHint = this.candidates[bestIdx];
      return this.lockedHint;
    }
    return null;
  }
}

/**
 * Compute adaptive particle capacities and GPU-architecture-tuned workgroup sizes.
 * Pure helper kept free of WebGPU imports so unit tests run directly in Node.
 */
export function planComputeParticleBudget(
  qualityIndex: QualityIndex,
  isCompact: boolean,
  deviceMemoryGb?: number,
  adapterProfile?: WebGPUAdapterProfile,
  workgroupHint?: number | null
): ComputeParticleBudget {
  const lowMem = deviceMemoryGb !== undefined && deviceMemoryGb > 0 && deviceMemoryGb <= 4;
  let ambientCapacity = 1024;
  let coastalCapacity = 512;
  let snowCapacity = 768;
  if (qualityIndex >= 2 || (isCompact && lowMem)) {
    ambientCapacity = 256;
    coastalCapacity = 128;
    snowCapacity = 256;
  } else if (qualityIndex === 1 || isCompact || lowMem) {
    ambientCapacity = 512;
    coastalCapacity = 256;
    snowCapacity = 512;
  }

  const architecture = classifyGpuArchitecture(adapterProfile);
  const validHint =
    architecture === 'unknown' &&
    typeof workgroupHint === 'number' &&
    (ADAPTIVE_WORKGROUP_CANDIDATES as readonly number[]).includes(workgroupHint)
      ? workgroupHint
      : null;

  const clampWithLimits = (target: number, capacity: number) => {
    const limitX =
      typeof adapterProfile?.maxComputeWorkgroupSizeX === 'number' &&
      Number.isFinite(adapterProfile.maxComputeWorkgroupSizeX) &&
      adapterProfile.maxComputeWorkgroupSizeX > 0
        ? adapterProfile.maxComputeWorkgroupSizeX
        : DEFAULT_MAX_WORKGROUP_X;
    const limitInv =
      typeof adapterProfile?.maxComputeInvocationsPerWorkgroup === 'number' &&
      Number.isFinite(adapterProfile.maxComputeInvocationsPerWorkgroup) &&
      adapterProfile.maxComputeInvocationsPerWorkgroup > 0
        ? adapterProfile.maxComputeInvocationsPerWorkgroup
        : DEFAULT_MAX_WORKGROUP_X;
    const minSub =
      typeof adapterProfile?.subgroupMinSize === 'number' &&
      Number.isFinite(adapterProfile.subgroupMinSize) &&
      adapterProfile.subgroupMinSize >= 4
        ? ceilPowerOfTwo(Math.min(128, adapterProfile.subgroupMinSize))
        : 1;
    const hardCap = Math.max(1, Math.min(capacity, limitX, limitInv));
    return floorPowerOfTwo(Math.min(Math.max(target, minSub), hardCap));
  };

  const ambientWorkgroupSize = validHint
    ? clampWithLimits(validHint, ambientCapacity)
    : selectOptimalWorkgroupSize(
        architecture,
        'ambient',
        ambientCapacity,
        isCompact,
        adapterProfile
      );
  const coastalWorkgroupSize = validHint
    ? clampWithLimits(validHint, coastalCapacity)
    : selectOptimalWorkgroupSize(
        architecture,
        'coastal',
        coastalCapacity,
        isCompact,
        adapterProfile
      );
  const snowWorkgroupSize = validHint
    ? clampWithLimits(validHint, snowCapacity)
    : selectOptimalWorkgroupSize(architecture, 'ambient', snowCapacity, isCompact, adapterProfile);

  return {
    ambientCapacity,
    coastalCapacity,
    snowCapacity,
    maxCoastalSites: MAX_COASTAL_SITES,
    workgroupSize: ambientWorkgroupSize,
    ambientWorkgroupSize,
    coastalWorkgroupSize,
    snowWorkgroupSize,
    ambientDispatchGroups: Math.ceil(ambientCapacity / ambientWorkgroupSize),
    coastalDispatchGroups: Math.ceil(coastalCapacity / coastalWorkgroupSize),
    snowDispatchGroups: Math.ceil(snowCapacity / snowWorkgroupSize),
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
 * Bitmask selecting which compute update nodes are safe to dispatch this frame.
 * Bit 0 (ambient) is withheld while `compileComputeAsync(ambientUpdate)` is
 * still in flight because Three.js caches the pending ComputePipeline entry
 * before its underlying `GPUComputePipeline` resolves.
 */
export function computeParticleDispatchMask(
  ambientDirty: boolean,
  ambientCompiled: boolean,
  coastalDirty: boolean,
  snowDirty: boolean
): number {
  return (ambientDirty && ambientCompiled ? 1 : 0) | (coastalDirty ? 2 : 0) | (snowDirty ? 4 : 0);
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
  const cachedHint = readWorkgroupHint();
  const budget = planComputeParticleBudget(
    initialQuality,
    isCompact,
    deviceMemoryGb,
    adapterProfile,
    cachedHint
  );
  const workgroupTuner =
    budget.architecture === 'unknown'
      ? new AdaptiveWorkgroupTuner(ADAPTIVE_WORKGROUP_CANDIDATES, 4, 12, cachedHint)
      : null;
  const {
    ambientCapacity,
    coastalCapacity,
    snowCapacity,
    maxCoastalSites,
    ambientWorkgroupSize,
    coastalWorkgroupSize,
    snowWorkgroupSize,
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
  const uTransIntensity = tsl.uniform(0);
  const uTransCutY = tsl.uniform(2.0);
  const uTransDir = tsl.uniform(1);
  const uTransAccent = tsl.uniform(new THREE.Color('#ffd98a'));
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

      // Transition burst swirl: particles near the active dissolve cut plane spiral outward
      // and catch the incoming landmark's accent tint during seamless switches.
      const cutBand = tsl.exp(tsl.pow(pos.y.sub(uTransCutY), tsl.float(2)).negate().mul(0.85));
      const transBurst = uTransIntensity.mul(cutBand);
      const radialLen = tsl.max(tsl.length(tsl.vec2(pos.x, pos.z)), tsl.float(0.05));
      const outDirX = pos.x.div(radialLen);
      const outDirZ = pos.z.div(radialLen);
      const swirlVel = transBurst.mul(uAmbDt).mul(2.15);
      pos.x.addAssign(outDirX.mul(swirlVel.mul(0.55)).sub(outDirZ.mul(swirlVel.mul(uTransDir))));
      pos.z.addAssign(outDirZ.mul(swirlVel.mul(0.55)).add(outDirX.mul(swirlVel.mul(uTransDir))));
      pos.y.addAssign(transBurst.mul(uAmbDt).mul(uTransDir.mul(0.85)));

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
      const alpha = edgeFade
        .mul(heightFade)
        .mul(shimmer)
        .mul(tsl.min(tsl.float(0.95), uAmbOpacity.add(transBurst.mul(0.55))))
        .mul(activeMask);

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
      const nightCol = tsl.mix(litCol, litCol.mul(tsl.vec3(0.52, 0.62, 0.82)), uAmbNight.mul(0.7));
      const finalCol = tsl.mix(
        nightCol,
        tsl.vec3(uTransAccent.r, uTransAccent.g, uTransAccent.b),
        tsl.clamp(transBurst.mul(0.78), 0, 0.85)
      );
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
  const uCoastStorm = tsl.uniform(0);
  const uCoastRain = tsl.uniform(0);
  const uCoastFog = tsl.uniform(0);
  const uCoastNight = tsl.uniform(0);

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
        .add(tsl.min(uCoastWind, 1.8).mul(0.14))
        .add(uCoastStorm.mul(0.32));
      const nextLife = tsl.fract(posL.w.add(uCoastDt.mul(speed)));

      const tangentX = dirInfo.y.negate();
      const tangentZ = dirInfo.x;
      const calmNightHush = tsl.mix(
        tsl.float(1),
        tsl.float(0.68),
        uCoastNight.mul(tsl.float(1).sub(uCoastStorm))
      );
      const tideEnergy = tsl
        .clamp(uCoastTideNorm, 0, 1)
        .mul(0.86)
        .add(0.42)
        .mul(tsl.clamp(uCoastTidalRange, 0.75, 1.25))
        .mul(tsl.float(1).add(uCoastStorm.mul(0.42)))
        .mul(calmNightHush);
      const windEnergy = tsl.min(uCoastWind, 1.8).mul(0.28).add(0.82).add(uCoastRain.mul(0.18));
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
      const weatherLift = tsl.float(1).add(uCoastFog.mul(0.22)).add(uCoastStorm.mul(0.25));
      const alpha = tsl
        .min(tsl.float(0.92), lifeFade.mul(tideAlpha).mul(0.76).mul(weatherLift).mul(calmNightHush))
        .mul(hasSites);

      const daySpray = tsl.vec3(0.92, 0.98, 1.0);
      const duskSpray = tsl.vec3(1.0, 0.84, 0.68);
      const nightSpray = tsl.mix(
        tsl.vec3(0.42, 0.6, 0.8),
        tsl.vec3(0.76, 0.92, 1.0),
        tsl.clamp(uCoastMoonRad, 0.14, 1)
      );
      const baseCol = tsl.mix(
        tsl.mix(nightSpray, daySpray, tsl.clamp(uCoastSun.mul(1.15), 0, 1)),
        duskSpray,
        tsl.clamp(uCoastHor, 0, 1).mul(hWarm.mul(0.18).add(0.35))
      );
      const col = tsl.mix(
        baseCol,
        tsl.vec3(uTransAccent.r, uTransAccent.g, uTransAccent.b),
        tsl.clamp(uTransIntensity.mul(0.42), 0, 0.5)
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

  // --- Compute-driven Snowfall Channel (Drakensberg snow moments on WebGPU) ---
  const snowPosSeed = tsl.instancedArray(snowCapacity, 'vec4');
  const snowColAlpha = tsl.instancedArray(snowCapacity, 'vec4');
  const uSnowDt = tsl.uniform(0.016);
  const uSnowTime = tsl.uniform(0);
  const uSnowOpacity = tsl.uniform(0);
  const uSnowWind = tsl.uniform(0.6);
  const uSnowWindDir = tsl.uniform(new THREE.Vector2(1, 0));
  const uSnowPointScale = tsl.uniform(180);

  const snowInit = tsl
    .Fn(() => {
      const idx = tsl.instanceIndex;
      const hx = tsl.hash(idx.add(23)).sub(0.5).mul(26);
      const hy = tsl.hash(idx.add(67)).mul(16);
      const hz = tsl.hash(idx.add(113)).sub(0.5).mul(26);
      const seed = tsl.hash(idx.add(251));
      snowPosSeed.element(idx).assign(tsl.vec4(hx, hy, hz, seed));
      snowColAlpha.element(idx).assign(tsl.vec4(0.95, 0.97, 1.0, 0));
    })()
    .compute(snowCapacity, [snowWorkgroupSize]);

  const snowUpdate = tsl
    .Fn(() => {
      const idx = tsl.instanceIndex;
      const p = snowPosSeed.element(idx);
      const seed = p.w;
      const fall = seed.mul(0.85).add(0.85);
      const swayX = tsl.sin(uSnowTime.mul(1.15).add(seed.mul(22.0))).mul(0.32);
      const swayZ = tsl.cos(uSnowTime.mul(0.92).add(seed.mul(17.0))).mul(0.28);
      const wx = p.x.add(uSnowWindDir.x.mul(uSnowWind.mul(0.55)).add(swayX).mul(uSnowDt));
      const wz = p.z.add(uSnowWindDir.y.mul(uSnowWind.mul(0.55)).add(swayZ).mul(uSnowDt));
      const wy = p.y.sub(fall.mul(uSnowDt));
      const wrapX = tsl.select(
        wx.greaterThan(13),
        wx.sub(26),
        tsl.select(wx.lessThan(-13), wx.add(26), wx)
      );
      const wrapZ = tsl.select(
        wz.greaterThan(13),
        wz.sub(26),
        tsl.select(wz.lessThan(-13), wz.add(26), wz)
      );
      const wrapY = tsl.select(wy.lessThan(-0.2), tsl.float(15.6), wy);
      p.assign(tsl.vec4(wrapX, wrapY, wrapZ, seed));

      const edge = tsl
        .float(1)
        .sub(tsl.smoothstep(9.5, 13.0, tsl.max(tsl.abs(wrapX), tsl.abs(wrapZ))));
      const vert = tsl
        .smoothstep(-0.2, 0.8, wrapY)
        .mul(tsl.float(1).sub(tsl.smoothstep(13.5, 15.8, wrapY)));
      snowColAlpha.element(idx).assign(tsl.vec4(0.94, 0.97, 1.0, uSnowOpacity.mul(edge).mul(vert)));
    })()
    .compute(snowCapacity, [snowWorkgroupSize]);

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(snowCapacity * 3), 3)
  );
  const snowMat = new webgpuModule.PointsNodeMaterial();
  const snowNode = snowPosSeed.element(tsl.instanceIndex);
  const snowColNode = snowColAlpha.element(tsl.instanceIndex);
  const snowD = tsl.uv().sub(0.5).length();
  const snowSoft = tsl.smoothstep(0.5, 0.08, snowD);
  snowMat.positionNode = snowNode.xyz;
  snowMat.colorNode = snowColNode.rgb;
  snowMat.opacityNode = snowColNode.a.mul(snowSoft);
  snowMat.sizeNode = tsl.clamp(
    snowNode.w.mul(0.55).add(0.45).mul(uSnowPointScale).mul(0.032),
    2.0,
    9.0
  );
  snowMat.transparent = true;
  snowMat.depthWrite = false;
  snowMat.toneMapped = false;
  snowMat.userData.noDissolve = true;
  snowMat.userData.citylitComputeManaged = true;

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.name = 'webgpu-compute-snow';
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  snowPoints.renderOrder = 3;
  snowPoints.userData.noShadow = true;
  snowPoints.userData.cannotReceiveAO = true;
  scene.add(snowPoints);

  // Independent storage buffers can share one compute pass. Start compiling
  // the always-used simulation while the landmark and scene shaders load.
  raw.compute([ambientInit, coastalInit, snowInit]);
  let ambientCompiled = false;
  let disposed = false;
  const ambientReady = raw
    .compileComputeAsync(ambientUpdate)
    .catch(() => {
      // Normal dispatch can still compile synchronously on unsupported drivers.
    })
    .finally(() => {
      if (!disposed) ambientCompiled = true;
    });
  // Reuse a stable node list per active combination. Three keys its compute
  // pass state on the list, and allocating one per frame defeats that cache.
  const updates = [ambientUpdate, coastalUpdate, snowUpdate];
  const batches = Array.from({ length: 8 }, (_, mask) =>
    updates.filter((_node, index) => (mask & (1 << index)) !== 0)
  );

  let hidden = false;
  let activeBiome: LandmarkBiome = 'mountain';
  let activeKey = '';
  let coastalSiteCount = 0;
  let ambientDirty = false;
  let coastalDirty = false;
  let snowDirty = false;
  let simTime = 0;
  let snowTime = 0;
  const colATmp = new THREE.Color();
  const colBTmp = new THREE.Color();
  const jacarandaCol = new THREE.Color('#c394ec');
  const autumnTint = new THREE.Color('#d98d4b');

  return {
    budget,
    ambientReady,
    ambientPoints,
    coastalPoints,
    snowPoints,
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
        snowPoints.visible = false;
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
    setTransitionState(active, cutY, direction, accentColor, intensity) {
      if (!active) {
        uTransIntensity.value = 0;
        return;
      }
      uTransCutY.value = cutY;
      uTransDir.value = direction;
      uTransAccent.value.copy(accentColor);
      uTransIntensity.value = Math.max(0, Math.min(1, intensity));
    },
    recordFrameTime(frameMs) {
      if (!workgroupTuner || workgroupTuner.isLocked) return workgroupTuner?.resolvedHint ?? null;
      const chosen = workgroupTuner.record(frameMs);
      if (chosen !== null) {
        writeWorkgroupHint(chosen);
      }
      return chosen;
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

      ambientPoints.visible =
        activeCount > 0 && (weatherVisibility > 0.02 || uTransIntensity.value > 0.02);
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
      uCoastStorm.value = opts.storm ?? 0;
      uCoastRain.value = opts.rain ?? 0;
      uCoastFog.value = opts.fog ?? 0;
      uCoastNight.value = opts.night ?? 0;
      coastalDirty = true;
    },
    updateSnow(dt, opts) {
      if (hidden || opts.isStudio || opts.opacity <= 0.008) {
        snowPoints.visible = false;
        snowDirty = false;
        return;
      }
      const safeDt = Math.max(0, Math.min(0.05, dt)) * opts.motionScale;
      snowTime += safeDt;
      snowPoints.visible = true;
      uSnowDt.value = safeDt;
      uSnowTime.value = snowTime;
      uSnowOpacity.value = Math.min(1, opts.opacity);
      uSnowWind.value = opts.wind;
      uSnowWindDir.value.copy(opts.windDir);
      uSnowPointScale.value = opts.pointScale;
      snowDirty = true;
    },
    dispatch() {
      if (disposed) return;
      const mask = computeParticleDispatchMask(
        ambientDirty,
        ambientCompiled,
        coastalDirty,
        snowDirty
      );
      if (!mask) return;
      raw.compute(batches[mask]);
      if (mask & 1) ambientDirty = false;
      coastalDirty = snowDirty = false;
    },
    dispose() {
      disposed = true;
      ambientCompiled = false;
      scene.remove(ambientPoints);
      scene.remove(coastalPoints);
      scene.remove(snowPoints);
      ambientGeo.dispose();
      ambientMat.dispose();
      coastalGeo.dispose();
      coastalMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
    },
  };
}
