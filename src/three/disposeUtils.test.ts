import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  computeMaxLandmarkCacheSize,
  choosePrewarmTarget,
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
