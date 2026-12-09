import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { applyMicroDetail, microDetailEnabled, setMicroDetailEnabled } from '../detailPass.ts';
import { createWebGPUCompat } from './webgpuCompat.ts';

test('createWebGPUCompat converts micro-detail MeshStandardMaterials to TSL node materials', async () => {
  const [webgpu, tsl] = await Promise.all([import('three/webgpu'), import('three/tsl')]);
  const prev = microDetailEnabled();
  setMicroDetailEnabled(false);

  try {
    const compat = createWebGPUCompat(webgpu, tsl);

    const sandstone = new THREE.MeshStandardMaterial({
      color: '#c2a780',
      roughness: 0.84,
      metalness: 0.04,
      vertexColors: true,
    });
    applyMicroDetail(sandstone, { scale: 3.1, albedo: 0.35, roughness: 0.45, bump: 0.14 });

    const chrome = new THREE.MeshStandardMaterial({
      color: '#cfd4d8',
      roughness: 0.12,
      metalness: 0.92,
    });
    applyMicroDetail(chrome);

    const glass = new THREE.MeshStandardMaterial({
      color: '#345566',
      transparent: true,
      opacity: 0.45,
    });
    applyMicroDetail(glass);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sandstone);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.1), chrome);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.05), glass);
    const root = new THREE.Group();
    root.add(wall, rail, pane);

    compat.adaptScene(root);

    assert.notEqual(wall.material, sandstone);
    assert.equal(wall.material instanceof webgpu.MeshStandardNodeMaterial, true);
    const nodeMat = wall.material as unknown as InstanceType<
      typeof webgpu.MeshStandardNodeMaterial
    >;
    assert.ok(nodeMat.colorNode);
    assert.ok(nodeMat.roughnessNode);
    assert.ok(nodeMat.normalNode);
    assert.equal(nodeMat.vertexColors, true);
    assert.equal(nodeMat.color.getHexString(), sandstone.color.getHexString());

    // Glossy metal and transparent surfaces are left untouched.
    assert.equal(rail.material, chrome);
    assert.equal(pane.material, glass);

    compat.dispose();
  } finally {
    setMicroDetailEnabled(prev);
  }
});
