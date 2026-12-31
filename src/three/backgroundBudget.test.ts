import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BackgroundBudget } from './backgroundBudget.ts';

import { estimateResidentBytes } from './disposeUtils.ts';
import { packSurface, unpackSurface } from './surfaceCodec.ts';
import { uploadUninitializedTexturesPerFrame } from './textureUpload.ts';

test('optional shader batches yield to interaction, stalls and exhausted slices', () => {
  const budget = new BackgroundBudget();
  const draw = (now: number, active = false) => {
    budget.begin(16, true);
    budget.rendered(now, active);
  };
  draw(1000);
  assert.equal(budget.canWarmShaders, false);
  for (let i = 1; i <= 16; i++) draw(1000 + 16 * i);
  assert.equal(budget.canWarmShaders, true);
  budget.charge(0, 10);
  assert.equal(budget.canWarmShaders, false);
  draw(1272, true);
  assert.equal(budget.canWarmShaders, false);
  for (let i = 1; i <= 16; i++) draw(1272 + 16 * i);
  assert.equal(budget.canWarmShaders, true);
  draw(1600);
  assert.equal(budget.canWarmShaders, false);
});

test('stall pauses speculation and a stable low frame cap recovers', () => {
  const b = new BackgroundBudget();
  b.begin(16, true);
  assert.equal(b.remaining, 3);
  b.charge(4, 9);
  assert.equal(b.remaining, 0);
  b.begin(70, false);
  assert.equal(b.remaining, 0);
  for (let i = 0; i < 20; i++) b.begin(50, true);
  assert.equal(b.remaining, 1);
  assert.equal(b.canStageNeighbor, false);
  b.begin(16, false);
  assert.equal(b.remaining, 1.5);
});

test('resident memory counts private buffers once plus instance transforms', () => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  geo.setIndex([0, 1, 2]);
  const root = new THREE.Group();
  root.add(new THREE.Mesh(geo), new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 3));
  assert.equal(estimateResidentBytes(root), 36 + 6 + 3 * 64);
  geo.userData.sharedResource = true;
  assert.equal(estimateResidentBytes(root), 3 * 64);
});

test('lossless cache round trips hidden RGB and rejects corrupt or wrong-size data', async () => {
  const pixels = new Uint8ClampedArray(65536);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([i % 255, 25, 71, 0], i);
  const blob = await packSurface(new Blob([pixels]));
  assert.ok(blob && blob.size < pixels.byteLength);
  assert.deepEqual(await unpackSurface(blob, pixels.length), pixels);
  assert.equal(await unpackSurface(blob, pixels.length - 1), null);
  assert.equal(await unpackSurface(blob, pixels.length + 1), null);
  assert.equal(await unpackSurface(blob.slice(2), pixels.length), null);
});

test('spare upload time batches small textures without duplicating shared uploads', async () => {
  const a = new THREE.Texture(),
    b = new THREE.Texture();
  let frames = 0;
  const count = await uploadUninitializedTexturesPerFrame(
    [a, a, b],
    { initTexture() {} },
    {
      batchBudgetMs: () => 1000,
      scheduleFrame(cb) {
        frames++;
        cb();
      },
    }
  );
  assert.equal(count, 2);
  assert.equal(frames, 0);
});

test('automatic landmark staging requires sustained rendered frames, not fast RAF callbacks', () => {
  const budget = new BackgroundBudget();
  for (let t = 16; t <= 2000; t += 16) {
    budget.begin(16, true);
    if (t % 64 === 0) budget.rendered(t, false);
  }
  assert.equal(budget.canStageNeighbor, false);
  for (let t = 2016; t <= 4000; t += 16) {
    budget.begin(16, true);
    budget.rendered(t, false);
  }
  assert.equal(budget.canStageNeighbor, true);
  budget.rendered(4060, false);
  assert.equal(budget.canStageNeighbor, false);
  budget.rendered(6000, true);
  assert.equal(budget.canStageNeighbor, false);
});

test('WebGPU thumbnail work requires sustained headroom or a paused gallery', () => {
  const budget = new BackgroundBudget();
  for (let now = 50; now <= 3000; now += 50) {
    budget.begin(50, true);
    budget.rendered(now, false);
  }
  assert.equal(budget.canCaptureThumbnail(true, false, 30), false);
  assert.equal(budget.canCaptureThumbnail(false, false, 30), true);
  assert.equal(budget.canCaptureThumbnail(true, true, 1), true);
  for (let now = 3016; now <= 5500; now += 16) {
    budget.begin(16, true);
    budget.rendered(now, false);
  }
  assert.equal(budget.canCaptureThumbnail(true, false, 15), false);
  assert.equal(budget.canCaptureThumbnail(true, false, 30), true);
  budget.rendered(5600, false);
  assert.equal(budget.canCaptureThumbnail(true, false, 30), false);
});
