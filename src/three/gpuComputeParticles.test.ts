import assert from 'node:assert/strict';
import test from 'node:test';
import type { CoastalShorelineSite } from './coastalSurfEffects.ts';
import { packCoastalSiteBuffers, planComputeParticleBudget } from './gpuComputeParticles.ts';

test('planComputeParticleBudget scales workgroups cleanly across device tiers', () => {
  const highDesktop = planComputeParticleBudget(0, false, 8);
  assert.equal(highDesktop.ambientCapacity, 1024);
  assert.equal(highDesktop.coastalCapacity, 512);
  assert.equal(highDesktop.workgroupSize, 64);

  const mediumDesktop = planComputeParticleBudget(1, false, 8);
  assert.equal(mediumDesktop.ambientCapacity, 512);
  assert.equal(mediumDesktop.coastalCapacity, 256);

  const compactNormal = planComputeParticleBudget(0, true, 8);
  assert.equal(compactNormal.ambientCapacity, 512);
  assert.equal(compactNormal.coastalCapacity, 256);

  const lowMemDesktop = planComputeParticleBudget(0, false, 4);
  assert.equal(lowMemDesktop.ambientCapacity, 512);
  assert.equal(lowMemDesktop.coastalCapacity, 256);

  const compactLowMem = planComputeParticleBudget(0, true, 4);
  assert.equal(compactLowMem.ambientCapacity, 256);
  assert.equal(compactLowMem.coastalCapacity, 128);

  const lowTier = planComputeParticleBudget(2, false, 16);
  assert.equal(lowTier.ambientCapacity, 256);
  assert.equal(lowTier.coastalCapacity, 128);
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
