import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { N8AOPass } from 'n8ao';
import { installTransparencyMasks, renderingMask } from './transparencyMasks.ts';

test('AO masks preserve depth copies, visibility and alpha mode even after a failed draw', () => {
  const scene = new THREE.Scene();
  const opaque = new THREE.Mesh(),
    hidden = new THREE.Mesh();
  hidden.visible = false;
  const mask = { value: false };
  const horizon = new THREE.Mesh(
    undefined,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uCitylitAlphaOnly: mask },
    })
  );
  const water = new THREE.Mesh(
    undefined,
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: true })
  );
  water.visible = false;
  const nested = new THREE.Mesh(
    undefined,
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
  );
  horizon.add(nested);
  scene.add(opaque, hidden, horizon, water);
  const background = (scene.background = new THREE.Color('blue'));
  let copies = 0;
  const draws: string[] = [];
  const pass = {
    scene,
    configuration: { depthBufferType: 1, autoRenderBeauty: true },
    beautyRenderTarget: { depthTexture: {} },
    depthCopyPass: {
      material: {
        uniforms: { depthTexture: { value: null }, reverseDepthBuffer: { value: false } },
      },
      render() {
        copies++;
      },
    },
    transparencyRenderTargetDWTrue: {},
    transparencyRenderTargetDWFalse: {},
    renderTransparency(_renderer: unknown) {
      throw Error('unexpected fallback');
    },
  };
  installTransparencyMasks(pass as unknown as N8AOPass);
  scene.matrixWorldAutoUpdate = false;
  const renderer = {
    renderLists: {
      get: () => ({
        transparent: [{ object: horizon }, { object: water }, { object: nested }],
        opaque: [{ object: opaque }],
      }),
    },
    autoClear: true,
    autoClearDepth: true,
    getClearColor() {},
    getClearAlpha() {
      return 1;
    },
    setClearColor() {},
    setRenderTarget() {},
    clear() {},
    render(queue: THREE.Scene) {
      assert.equal(renderer.autoClear, false);
      assert.equal(queue.children.includes(opaque) || queue.children.includes(hidden), false);
      assert.equal(horizon.parent, scene);
      assert.equal(queue.children.includes(nested), queue.children.includes(horizon));
      assert.equal(horizon.children.length, 0);
      assert.equal(opaque.visible, true);
      assert.equal(mask.value, true);
      assert.equal(renderingMask.value, true);
      draws.push(queue.children.includes(horizon) ? 'horizon' : 'water');
      if (queue.children.includes(water)) throw Error('interrupted');
    },
  };
  pass.renderTransparency(renderer);
  assert.equal(copies, 2);
  assert.deepEqual(draws, ['horizon']);
  water.visible = true;
  assert.throws(() => pass.renderTransparency(renderer), /interrupted/);
  assert.deepEqual(draws, ['horizon', 'horizon', 'water']);
  assert.equal(scene.background, background);
  assert.equal(horizon.children[0], nested);
  assert.equal(renderer.autoClear, true);
  assert.equal(renderer.autoClearDepth, true);
  assert.equal(mask.value, false);
  assert.equal(renderingMask.value, false);
  assert.deepEqual(
    scene.children.map((o) => o.visible),
    [true, false, true, true]
  );
});
