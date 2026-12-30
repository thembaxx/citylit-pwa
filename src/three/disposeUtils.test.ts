import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  computeMaxLandmarkCacheSize,
  choosePrewarmTarget,
  collectProtectedResources,
  disposeObjectResources,
} from './disposeUtils.ts';

test('computeMaxLandmarkCacheSize scales down aggressively for low-end mobile devices', () => {
  assert.equal(
    computeMaxLandmarkCacheSize({
      qualityIndex: 0,
      isSoftwareGl: true,
      isCompactViewport: false,
      deviceMemoryGb: 16,
    }),
    0
  );
  assert.equal(
    computeMaxLandmarkCacheSize({
      qualityIndex: 0,
      isSoftwareGl: false,
      isCompactViewport: true,
      deviceMemoryGb: 2,
    }),
    0
  );
  assert.equal(
    computeMaxLandmarkCacheSize({
      qualityIndex: 2,
      isSoftwareGl: false,
      isCompactViewport: true,
      deviceMemoryGb: 8,
    }),
    1
  );
  assert.equal(
    computeMaxLandmarkCacheSize({
      qualityIndex: 0,
      isSoftwareGl: false,
      isCompactViewport: true,
      deviceMemoryGb: 4,
    }),
    1
  );
  assert.equal(
    computeMaxLandmarkCacheSize({
      qualityIndex: 0,
      isSoftwareGl: false,
      isCompactViewport: true,
      deviceMemoryGb: 8,
      hardwareConcurrency: 4,
    }),
    1
  );
  assert.equal(
    computeMaxLandmarkCacheSize({
      qualityIndex: 1,
      isSoftwareGl: false,
      isCompactViewport: false,
      deviceMemoryGb: 8,
    }),
    2
  );
  assert.equal(
    computeMaxLandmarkCacheSize({
      qualityIndex: 0,
      isSoftwareGl: false,
      isCompactViewport: false,
      deviceMemoryGb: 16,
    }),
    4
  );
});

test('disposeObjectResources deduplicates refs, frees InstancedMesh buffers, and protects shared resources', () => {
  const root = new THREE.Group();

  const disposableCounts = {
    geo: 0,
    sharedGeo: 0,
    mat: 0,
    sharedMat: 0,
    ownedTex: 0,
    sharedTex: 0,
    instanced: 0,
    trimGeo: 0,
    handle: 0,
  };

  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.dispose = () => {
    disposableCounts.geo += 1;
  };
  const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
  sharedGeo.userData.sharedResource = true;
  sharedGeo.dispose = () => {
    disposableCounts.sharedGeo += 1;
  };

  const ownedTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  ownedTex.userData.ownedByGroup = true;
  ownedTex.dispose = () => {
    disposableCounts.ownedTex += 1;
  };
  const sharedTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  sharedTex.dispose = () => {
    disposableCounts.sharedTex += 1;
  };

  const mat = new THREE.MeshStandardMaterial({ map: ownedTex, roughnessMap: sharedTex });
  mat.dispose = () => {
    disposableCounts.mat += 1;
  };
  const sharedMat = new THREE.MeshStandardMaterial();
  sharedMat.userData.sharedResource = true;
  sharedMat.dispose = () => {
    disposableCounts.sharedMat += 1;
  };

  const meshA = new THREE.Mesh(geo, mat);
  const meshB = new THREE.Mesh(geo, mat);
  const sharedMesh = new THREE.Mesh(sharedGeo, sharedMat);
  const instanced = new THREE.InstancedMesh(geo, mat, 4);
  instanced.dispose = () => {
    disposableCounts.instanced += 1;
  };

  const trimGeo = new THREE.BufferGeometry();
  trimGeo.dispose = () => {
    disposableCounts.trimGeo += 1;
  };
  root.userData.plinthTrimGeo = trimGeo;
  root.userData.dispose = () => {
    disposableCounts.handle += 1;
  };

  root.add(meshA, meshB, sharedMesh, instanced);

  const stats = disposeObjectResources(root);

  assert.equal(disposableCounts.geo, 1);
  assert.equal(disposableCounts.sharedGeo, 0);
  assert.equal(disposableCounts.mat, 1);
  assert.equal(disposableCounts.sharedMat, 0);
  assert.equal(disposableCounts.ownedTex, 1);
  assert.equal(disposableCounts.sharedTex, 0);
  assert.equal(disposableCounts.instanced, 1);
  assert.equal(disposableCounts.trimGeo, 1);
  assert.equal(disposableCounts.handle, 1);
  assert.deepEqual(stats, {
    geometries: 2,
    materials: 1,
    textures: 1,
    instancedMeshes: 1,
    customHandles: 1,
  });
  assert.equal(root.userData.plinthTrimGeo, undefined);
  assert.equal(root.userData.dispose, undefined);
});

test('idle neighbor builds converge even with a single cache slot', () => {
  const cache = new Map<number, boolean>();
  assert.equal(choosePrewarmTarget(0, 1, 9, cache), -1);
  assert.equal(choosePrewarmTarget(1, 1, 9, cache), 1);
  cache.set(1, true);
  assert.equal(choosePrewarmTarget(1, 1, 9, cache), -1);
  assert.equal(choosePrewarmTarget(2, 1, 9, cache), 9);
  cache.set(9, true);
  assert.equal(choosePrewarmTarget(2, 1, 9, cache), -1);
});

test('disposeObjectResources preserves geometries, materials, and textures referenced by active roots', () => {
  const counts = {
    sharedGeo: 0,
    uniqueGeo: 0,
    sharedMat: 0,
    uniqueMat: 0,
    sharedTex: 0,
    uniqueTex: 0,
  };

  const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
  sharedGeo.dispose = () => {
    counts.sharedGeo += 1;
  };
  const uniqueGeo = new THREE.BoxGeometry(1, 1, 1);
  uniqueGeo.dispose = () => {
    counts.uniqueGeo += 1;
  };

  const sharedTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  sharedTex.userData.ownedByGroup = true;
  sharedTex.dispose = () => {
    counts.sharedTex += 1;
  };
  const uniqueTex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  uniqueTex.userData.ownedByGroup = true;
  uniqueTex.dispose = () => {
    counts.uniqueTex += 1;
  };

  const sharedMat = new THREE.MeshStandardMaterial({ map: sharedTex });
  sharedMat.dispose = () => {
    counts.sharedMat += 1;
  };
  const uniqueMat = new THREE.MeshStandardMaterial({ map: uniqueTex, roughnessMap: sharedTex });
  uniqueMat.dispose = () => {
    counts.uniqueMat += 1;
  };

  const activeRoot = new THREE.Group();
  activeRoot.add(new THREE.Mesh(sharedGeo, sharedMat));

  const evictedRoot = new THREE.Group();
  evictedRoot.add(new THREE.Mesh(sharedGeo, sharedMat));
  evictedRoot.add(new THREE.Mesh(uniqueGeo, uniqueMat));

  const protectedResources = collectProtectedResources([activeRoot]);
  const stats = disposeObjectResources(evictedRoot, { protectedResources });

  assert.equal(counts.sharedGeo, 0);
  assert.equal(counts.sharedMat, 0);
  assert.equal(counts.sharedTex, 0);
  assert.equal(counts.uniqueGeo, 1);
  assert.equal(counts.uniqueMat, 1);
  assert.equal(counts.uniqueTex, 1);
  assert.deepEqual(stats, {
    geometries: 1,
    materials: 1,
    textures: 1,
    instancedMeshes: 0,
    customHandles: 0,
  });
});
