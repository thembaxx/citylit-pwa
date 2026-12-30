import { partitionBake } from '../lib/occlusionWorker.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { runOcclusion } from '../lib/occlusionWasm.ts';
import {
  bakeGroupSurfaces,
  createSurfaceBakeJob,
  setSurfaceBakeQuality,
} from './surfaceBakePass.ts';

function scene() {
  const root = new THREE.Group();
  for (const y of [0, 0.13]) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 0.1, 2, 32, 4, 32),
      new THREE.MeshStandardMaterial()
    );
    mesh.position.set(0, y, 0);
    mesh.rotation.z = y;
    root.add(mesh);
  }
  return root;
}
function colours(group: THREE.Group) {
  return group.children.map((m) => (m as THREE.Mesh).geometry.attributes.color.array);
}
test('worker Wasm and failed worker fallback exactly reproduce the synchronous vertex colours', async () => {
  const { instance } = await WebAssembly.instantiate(
    readFileSync(new URL('../../public/wasm/citylit_wasm.wasm', import.meta.url))
  );
  for (const tier of [0, 1, 2]) {
    setSurfaceBakeQuality(tier);
    const reference = scene();
    const expected = bakeGroupSurfaces(reference);
    for (const lanes of [0, 1, 2, 3]) {
      const group = scene();
      const job = createSurfaceBakeJob(group, {}, async (input) =>
        !lanes
          ? null
          : partitionBake(input, lanes, async (part) => runOcclusion(instance.exports, part))
      );
      while (!job.step(1)) await new Promise((resolve) => setImmediate(resolve));
      assert.equal(job.finish().workerVertices, !lanes ? 0 : expected.vertices);
      assert.deepEqual(colours(group), colours(reference));
    }
  }
  setSurfaceBakeQuality(0);
});
test('synchronous drain does not wait for a blocked worker or shade twice', () => {
  const actual = scene(),
    expected = scene();
  const job = createSurfaceBakeJob(actual, {}, () => new Promise(() => {}));
  assert.equal(job.step(1e6), false);
  job.finish();
  job.finish();
  bakeGroupSurfaces(expected);
  assert.deepEqual(colours(actual), colours(expected));
});
