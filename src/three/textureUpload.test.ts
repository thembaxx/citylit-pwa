import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  collectMaterialTextures,
  collectUninitializedTextures,
  uploadUninitializedTexturesPerFrame,
} from './textureUpload.ts';

test('collectMaterialTextures deduplicates shared maps and skips render-target textures', () => {
  const group = new THREE.Group();
  const map = new THREE.Texture();
  map.image = { width: 4, height: 4 };
  const normalMap = new THREE.Texture();
  normalMap.image = { width: 4, height: 4 };
  const renderTargetTexture = new THREE.WebGLRenderTarget(4, 4).texture;
  const material = new THREE.MeshStandardMaterial({ map, normalMap });
  const uniforms = { tCustom: { value: map } };
  const shader = new THREE.ShaderMaterial({ uniforms });
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), shader));
  const rare = new THREE.Mesh(
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial({ map: renderTargetTexture })
  );
  group.add(rare);
  assert.deepEqual(collectMaterialTextures(group), [map, normalMap]);
});

test('collectMaterialTextures ignores textures without image data', () => {
  const group = new THREE.Group();
  const empty = new THREE.Texture();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: empty })));
  assert.deepEqual(collectMaterialTextures(group), []);
});

test('uploadUninitializedTexturesPerFrame uploads one texture per scheduled frame and skips initialized textures', async () => {
  const group = new THREE.Group();
  const texA = new THREE.Texture();
  texA.image = { width: 4, height: 4 };
  const texB = new THREE.Texture();
  texB.image = { width: 4, height: 4 };
  const texC = new THREE.Texture();
  texC.image = { width: 4, height: 4 };
  group.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial({ map: texA, normalMap: texB, roughnessMap: texC })
    )
  );

  const uploaded: THREE.Texture[] = [];
  let framesScheduled = 0;
  const renderer = {
    initTexture(texture: THREE.Texture) {
      uploaded.push(texture);
    },
  };

  const pending = collectUninitializedTextures(group, renderer);
  assert.deepEqual(pending, [texA, texB, texC]);

  const count = await uploadUninitializedTexturesPerFrame(pending, renderer, {
    scheduleFrame(cb) {
      framesScheduled += 1;
      assert.equal(uploaded.length, framesScheduled);
      queueMicrotask(cb);
    },
  });

  assert.equal(count, 3);
  assert.equal(framesScheduled, 2);
  assert.deepEqual(uploaded, [texA, texB, texC]);
  assert.deepEqual(collectUninitializedTextures(group, renderer), []);
});

test('uploadUninitializedTexturesPerFrame stops immediately when aborted', async () => {
  const controller = new AbortController();
  const texA = new THREE.Texture();
  texA.image = { width: 4, height: 4 };
  const texB = new THREE.Texture();
  texB.image = { width: 4, height: 4 };
  const uploaded: THREE.Texture[] = [];
  const renderer = {
    initTexture(texture: THREE.Texture) {
      uploaded.push(texture);
    },
  };

  const count = await uploadUninitializedTexturesPerFrame([texA, texB], renderer, {
    signal: controller.signal,
    scheduleFrame(cb) {
      controller.abort();
      queueMicrotask(cb);
    },
  });

  assert.equal(count, 1);
  assert.deepEqual(uploaded, [texA]);
});
