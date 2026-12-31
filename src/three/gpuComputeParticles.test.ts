import assert from 'node:assert/strict';
import test from 'node:test';
import type { CoastalShorelineSite } from './coastalSurfEffects.ts';
import {
  classifyGpuArchitecture,
  computeParticleDispatchMask,
  packCoastalSiteBuffers,
  planComputeParticleBudget,
  selectOptimalWorkgroupSize,
} from './gpuComputeParticles.ts';

test('planComputeParticleBudget scales capacities and dispatch groups across device tiers', () => {
  const highDesktop = planComputeParticleBudget(0, false, 8);
  assert.equal(highDesktop.ambientCapacity, 1024);
  assert.equal(highDesktop.coastalCapacity, 512);
  assert.equal(highDesktop.ambientWorkgroupSize, 64);
  assert.equal(highDesktop.coastalWorkgroupSize, 64);
  assert.equal(highDesktop.workgroupSize, 64);
  assert.equal(highDesktop.ambientDispatchGroups, 16);
  assert.equal(highDesktop.coastalDispatchGroups, 8);
  assert.equal(highDesktop.architecture, 'unknown');

  const mediumDesktop = planComputeParticleBudget(1, false, 8);
  assert.equal(mediumDesktop.ambientCapacity, 512);
  assert.equal(mediumDesktop.coastalCapacity, 256);
  assert.equal(mediumDesktop.ambientWorkgroupSize, 64);
  assert.equal(mediumDesktop.coastalWorkgroupSize, 32);
  assert.equal(mediumDesktop.coastalDispatchGroups, 8);

  const compactNormal = planComputeParticleBudget(0, true, 8);
  assert.equal(compactNormal.ambientCapacity, 512);
  assert.equal(compactNormal.coastalCapacity, 256);
  assert.equal(compactNormal.ambientWorkgroupSize, 64);
  assert.equal(compactNormal.coastalWorkgroupSize, 32);

  const lowMemDesktop = planComputeParticleBudget(0, false, 4);
  assert.equal(lowMemDesktop.ambientCapacity, 512);
  assert.equal(lowMemDesktop.coastalCapacity, 256);

  const compactLowMem = planComputeParticleBudget(0, true, 4);
  assert.equal(compactLowMem.ambientCapacity, 256);
  assert.equal(compactLowMem.coastalCapacity, 128);
  assert.equal(compactLowMem.coastalWorkgroupSize, 32);
  assert.equal(compactLowMem.coastalDispatchGroups, 4);

  const lowTier = planComputeParticleBudget(2, false, 16);
  assert.equal(lowTier.ambientCapacity, 256);
  assert.equal(lowTier.coastalCapacity, 128);
});

test('classifyGpuArchitecture identifies diverse mobile and desktop GPU families', () => {
  assert.equal(
    classifyGpuArchitecture({ vendor: 'qualcomm', architecture: 'adreno-7xx' }),
    'adreno'
  );
  assert.equal(classifyGpuArchitecture({ vendor: 'arm', architecture: 'valhall' }), 'mali');
  assert.equal(classifyGpuArchitecture({ description: 'Immortalis-G720 MC12' }), 'mali');
  assert.equal(classifyGpuArchitecture({ vendor: 'apple', architecture: 'metal-3' }), 'apple');
  assert.equal(
    classifyGpuArchitecture({ vendor: 'imagination', description: 'PowerVR BXM-8-256' }),
    'powervr'
  );
  assert.equal(
    classifyGpuArchitecture({ vendor: 'samsung', description: 'Xclipse 940' }),
    'amd-rdna'
  );
  assert.equal(classifyGpuArchitecture({ vendor: 'amd', architecture: 'gcn-5' }), 'amd-gcn');
  assert.equal(classifyGpuArchitecture({ vendor: 'intel', architecture: 'xe-lpg' }), 'intel');
  assert.equal(classifyGpuArchitecture({ vendor: 'nvidia', architecture: 'ampere' }), 'nvidia');
  assert.equal(classifyGpuArchitecture({}), 'unknown');
  assert.equal(classifyGpuArchitecture(undefined), 'unknown');
});

test('workgroup sizing tunes occupancy per mobile GPU family with zero wasted tail threads', () => {
  // Adreno (64-wide wavefront): never drops below 64 even on compact coastal dispatches.
  const adreno = planComputeParticleBudget(0, true, 4, {
    vendor: 'qualcomm',
    architecture: 'adreno-7xx',
  });
  assert.equal(adreno.architecture, 'adreno');
  assert.equal(adreno.ambientWorkgroupSize, 64);
  assert.equal(adreno.coastalWorkgroupSize, 64);
  assert.equal(adreno.ambientCapacity % adreno.ambientWorkgroupSize, 0);
  assert.equal(adreno.coastalCapacity % adreno.coastalWorkgroupSize, 0);

  // Mali Valhall (16-wide warp): 64 ambient hides latency, 32 coastal spreads across cores.
  const mali = planComputeParticleBudget(0, true, 8, {
    vendor: 'arm',
    architecture: 'valhall',
    subgroupMinSize: 16,
    subgroupMaxSize: 16,
  });
  assert.equal(mali.architecture, 'mali');
  assert.equal(mali.ambientWorkgroupSize, 64);
  assert.equal(mali.coastalWorkgroupSize, 32);

  // Apple AGX mobile compact low-tier uses 32 for both workloads to saturate shader cores.
  const appleLow = planComputeParticleBudget(2, true, 4, {
    vendor: 'apple',
    architecture: 'metal-3',
  });
  assert.equal(appleLow.ambientWorkgroupSize, 32);
  assert.equal(appleLow.coastalWorkgroupSize, 32);

  // PowerVR keeps register pressure low on compact/midrange devices.
  const powervr = planComputeParticleBudget(0, false, 4, {
    vendor: 'imagination',
    description: 'PowerVR Rogue GE8320',
  });
  assert.equal(powervr.ambientWorkgroupSize, 32);
  assert.equal(powervr.coastalWorkgroupSize, 32);

  // Samsung Xclipse (RDNA-derived) keeps 64 to avoid half-empty Wave64 wavefronts.
  const xclipse = planComputeParticleBudget(1, true, 8, {
    vendor: 'samsung',
    description: 'Xclipse 940',
  });
  assert.equal(xclipse.ambientWorkgroupSize, 64);
  assert.equal(xclipse.coastalWorkgroupSize, 64);

  // Respects explicit subgroupMinSize upscaling and device maxComputeWorkgroupSizeX clamping.
  assert.equal(
    selectOptimalWorkgroupSize('mali', 'coastal', 128, true, { subgroupMinSize: 64 }),
    64
  );
  assert.equal(
    selectOptimalWorkgroupSize('adreno', 'ambient', 256, true, {
      maxComputeWorkgroupSizeX: 48,
    }),
    32
  );
  assert.equal(
    selectOptimalWorkgroupSize('unknown', 'coastal', 128, false, {
      maxComputeInvocationsPerWorkgroup: 16,
    }),
    16
  );
  assert.equal(selectOptimalWorkgroupSize('adreno', 'coastal', 24, true), 16);
});

test('packCoastalSiteBuffers packs shoreline records into vec4 storage slabs and clamps count', () => {
  const empty = packCoastalSiteBuffers([], 4);
  assert.equal(empty.siteCount, 0);
  assert.equal(empty.originImpact.length, 16);
  assert.equal(empty.dirMeta.length, 16);

  const sampleSites: CoastalShorelineSite[] = [
    { x: 1.5, z: -2.25, waterY: 0.2, shoreInX: 0.6, shoreInZ: 0.8, rockImpact: 0.5 },
    { x: -3.0, z: 4.0, waterY: 0.1, shoreInX: -1.0, shoreInZ: 0.0, rockImpact: 1.0 },
    { x: 5.0, z: 5.0, waterY: 0.0, shoreInX: 0.0, shoreInZ: -1.0, rockImpact: 0.0 },
  ];

  const packed = packCoastalSiteBuffers(sampleSites, 2);
  assert.equal(packed.siteCount, 2);
  assert.equal(packed.originImpact.length, 8);
  assert.equal(packed.dirMeta.length, 8);

  // Site 0
  assert.ok(Math.abs(packed.originImpact[0] - 1.5) < 1e-6);
  assert.ok(Math.abs(packed.originImpact[1] - 0.22) < 1e-6);
  assert.ok(Math.abs(packed.originImpact[2] - -2.25) < 1e-6);
  assert.ok(Math.abs(packed.originImpact[3] - 0.5) < 1e-6);
  assert.ok(Math.abs(packed.dirMeta[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(packed.dirMeta[1] - 0.8) < 1e-6);
  assert.ok(Math.abs(packed.dirMeta[2] - (0.28 + 0.5 * 0.42)) < 1e-6);
  assert.ok(Math.abs(packed.dirMeta[3] - (0.65 + 0.5 * 0.55)) < 1e-6);

  // Site 1
  assert.ok(Math.abs(packed.originImpact[4] - -3.0) < 1e-6);
  assert.ok(Math.abs(packed.originImpact[5] - 0.12) < 1e-6);
  assert.ok(Math.abs(packed.originImpact[6] - 4.0) < 1e-6);
  assert.ok(Math.abs(packed.originImpact[7] - 1.0) < 1e-6);
});

test('AdaptiveWorkgroupTuner benchmarks unknown adapters and caches winning hint', async () => {
  const {
    AdaptiveWorkgroupTuner,
    readWorkgroupHint,
    writeWorkgroupHint,
    WORKGROUP_HINT_STORAGE_KEY,
  } = await import('./gpuComputeParticles.ts');

  const tuner = new AdaptiveWorkgroupTuner([32, 64, 128], 2, 3);
  assert.equal(tuner.currentCandidate, 32);
  assert.equal(tuner.isLocked, false);

  // Candidate 32: 2 warmup + 3 samples (~16ms)
  for (let i = 0; i < 2; i++) assert.equal(tuner.record(99), null);
  for (let i = 0; i < 3; i++) assert.equal(tuner.record(16), null);
  assert.equal(tuner.currentCandidate, 64);

  // Candidate 64: fastest (~9ms)
  for (let i = 0; i < 2; i++) assert.equal(tuner.record(50), null);
  for (let i = 0; i < 3; i++) assert.equal(tuner.record(9), null);
  assert.equal(tuner.currentCandidate, 128);

  // Candidate 128: slower (~14ms) -> locks on 64
  for (let i = 0; i < 2; i++) assert.equal(tuner.record(40), null);
  assert.equal(tuner.record(14), null);
  assert.equal(tuner.record(14), null);
  assert.equal(tuner.record(14), 64);
  assert.equal(tuner.isLocked, true);
  assert.equal(tuner.resolvedHint, 64);

  // Storage round-trip with an in-memory shim
  const map = new Map<string, string>();
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
  writeWorkgroupHint(128, store);
  assert.equal(map.get(WORKGROUP_HINT_STORAGE_KEY), '128');
  assert.equal(readWorkgroupHint(store), 128);
  writeWorkgroupHint(999, store);
  assert.equal(readWorkgroupHint(store), 128);

  // Unknown adapter respects valid hint; known adapter ignores hint
  const unknownHinted = planComputeParticleBudget(0, false, 8, {}, 128);
  assert.equal(unknownHinted.ambientWorkgroupSize, 128);
  assert.equal(unknownHinted.coastalWorkgroupSize, 128);
  assert.equal(unknownHinted.snowWorkgroupSize, 128);

  const adrenoHintIgnored = planComputeParticleBudget(
    0,
    true,
    4,
    { vendor: 'qualcomm', architecture: 'adreno-7xx' },
    32
  );
  assert.equal(adrenoHintIgnored.ambientWorkgroupSize, 64);
  assert.equal(adrenoHintIgnored.coastalWorkgroupSize, 64);
});

test('computeParticleDispatchMask withholds ambient bit until async compile finishes', () => {
  // Pending async compile: skip ambient (bit 0) but still allow coastal/snow.
  assert.equal(computeParticleDispatchMask(true, false, false, false), 0);
  assert.equal(computeParticleDispatchMask(true, false, true, false), 2);
  assert.equal(computeParticleDispatchMask(true, false, false, true), 4);
  assert.equal(computeParticleDispatchMask(true, false, true, true), 6);

  // Compiled: include ambient whenever dirty.
  assert.equal(computeParticleDispatchMask(false, true, false, false), 0);
  assert.equal(computeParticleDispatchMask(true, true, false, false), 1);
  assert.equal(computeParticleDispatchMask(true, true, true, false), 3);
  assert.equal(computeParticleDispatchMask(true, true, false, true), 5);
  assert.equal(computeParticleDispatchMask(true, true, true, true), 7);
});
