import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { collectMaterialTextures } from './textureUpload.ts';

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
