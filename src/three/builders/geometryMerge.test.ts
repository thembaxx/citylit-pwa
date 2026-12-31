import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { mergeByMaterial, mergeDescendantMeshesByMaterial } from './geometryMerge.ts';

function assertMappedMerge(geometry: THREE.BufferGeometry): void {
  // Both sources are indexed. UVs belong to the unique vertices, while the
  // index buffer retains every triangle and offsets the tube past the box.
  const box = new THREE.BoxGeometry();
  const boxVertices = box.attributes.position.count;
  const uv = geometry.getAttribute('uv');
  assert.ok(uv, 'the merged geometry should carry UVs');
  assert.equal(uv.count, geometry.attributes.position.count);
  assert.equal(uv.count, boxVertices + 3);
  assert.deepEqual(Array.from(uv.array), [...box.attributes.uv.array, 0, 0, 0, 0, 0, 0]);
  assert.ok(geometry.index);
  assert.deepEqual(Array.from(geometry.index.array), [
    ...box.index!.array,
    boxVertices,
    boxVertices + 1,
    boxVertices + 2,
  ]);
  box.dispose();
}

function bareTube(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0, 1], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geo.setIndex([0, 1, 2]);
  return geo;
}

function mappedMaterial(): THREE.MeshPhysicalMaterial {
  const bump = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  bump.needsUpdate = true;
  return new THREE.MeshPhysicalMaterial({ bumpMap: bump, bumpScale: 0.02 });
}

function mixedGroup(material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  box.position.x = -1;
  const tube = new THREE.Mesh(bareTube(), material);
  tube.position.x = 1;
  group.add(box, tube);
  return group;
}

function singleMesh(group: THREE.Object3D): THREE.Mesh {
  const meshes = group.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
  assert.equal(meshes.length, 1, 'the merge should leave one mesh');
  return meshes[0];
}

function captureConsoleErrors<T>(run: () => T): { value: T; errors: unknown[][] } {
  const errors: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    errors.push(args);
  };
  try {
    return { value: run(), errors };
  } finally {
    console.error = original;
  }
}

test('mergeByMaterial gives UV-less tube geometry a zero UV layer under mapped materials', () => {
  const { value: merged, errors } = captureConsoleErrors(() =>
    mergeByMaterial(mixedGroup(mappedMaterial()))
  );
  assert.deepEqual(errors, [], 'mergeGeometries should not log an attribute mismatch');

  const mesh = singleMesh(merged);
  const geometry = mesh.geometry as THREE.BufferGeometry;
  assertMappedMerge(geometry);
  geometry.dispose();
});

test('mergeDescendantMeshesByMaterial repairs mixed UV sets too', () => {
  const root = new THREE.Group();
  const nested = new THREE.Group();
  nested.position.x = 4;
  nested.add(mixedGroup(mappedMaterial()));
  root.add(nested);

  const { value: merged, errors } = captureConsoleErrors(() =>
    mergeDescendantMeshesByMaterial(root)
  );
  assert.deepEqual(errors, []);

  const mesh = singleMesh(merged);
  const geometry = mesh.geometry as THREE.BufferGeometry;
  assertMappedMerge(geometry);
  geometry.dispose();
});

test('mergeByMaterial still strips UVs when the material samples no textures', () => {
  const { value: merged, errors } = captureConsoleErrors(() =>
    mergeByMaterial(mixedGroup(new THREE.MeshStandardMaterial({ color: '#8a8a8a' })))
  );
  assert.deepEqual(errors, []);
  const geometry = singleMesh(merged).geometry as THREE.BufferGeometry;
  assert.equal(geometry.attributes.uv, undefined);
  geometry.dispose();
});
