import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { FrameHandoff } from './frameHandoff.ts';

test('prepared transitions capture once and fade after the incoming frame without clearing it', () => {
  const handoff = new FrameHandoff();
  let copies = 0;
  const weights: number[] = [];
  const renderer = {
    domElement: { width: 640, height: 480 },
    getRenderTarget: () => null,
    autoClear: true,
    copyFramebufferToTexture(texture: THREE.FramebufferTexture) {
      copies++;
      assert.equal(texture.image.width, 640);
    },
    render(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>) {
      assert.equal(this.autoClear, false);
      weights.push(mesh.material.uniforms.weight.value);
    },
  };
  const present = (now: number) => handoff.present(renderer as unknown as THREE.WebGLRenderer, now);
  handoff.arm();
  present(0);
  present(100);
  assert.equal(handoff.ready, true);
  handoff.begin();
  present(1000);
  present(1160);
  present(1320);
  assert.equal(copies, 1);
  assert.deepEqual(weights, [0.9, 0.45]);
  assert.equal(renderer.autoClear, true);
  assert.equal(handoff.active, false);
  handoff.arm();
  present(1400);
  handoff.begin();
  renderer.domElement.width = 720;
  present(1500);
  assert.equal(handoff.active, false);
  assert.equal(weights.length, 2);
  handoff.dispose();
});
