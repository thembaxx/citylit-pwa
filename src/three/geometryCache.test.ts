import assert from 'node:assert/strict';
import test from 'node:test';
import { LandmarkGeometry, landmarkKey } from './landmarkGeometry.ts';
import { bakeGroupSurfaces, setSurfaceBakeQuality } from './surfaceBakePass.ts';
import * as THREE from 'three';
import {
  buildGeometryCacheKey,
  preloadLandmark,
  cachedLandmark,
  deserializeBufferGeometry,
  fetchAndCacheGeometry,
  flushGeometryCacheWrites,
  getCachedGeometry,
  inspectGeometryCache,
  loadCachedGeometry,
  persistGroupGeometries,
  preloadGroupGeometries,
  pruneGeometryCache,
  resetGeometryCacheForTests,
  restoreGroupGeometries,
  serializeBufferGeometry,
  setGeometryMemoryBudgetBytes,
  storeCachedGeometry,
} from './geometryCache.ts';

interface FakeStoreState {
  records: Map<string, unknown>;
}

function createFakeIndexedDb() {
  const stores = new Map<string, FakeStoreState>();

  function getStore(name: string): FakeStoreState {
    let state = stores.get(name);
    if (!state) {
      state = { records: new Map() };
      stores.set(name, state);
    }
    return state;
  }

  function makeCursorRequest(entries: Array<[string, unknown]>) {
    let idx = 0;
    const req: Record<string, unknown> = {
      result: null,
      onsuccess: null,
      onerror: null,
    };
    const emit = () => {
      queueMicrotask(() => {
        if (idx >= entries.length) {
          req.result = null;
          (req.onsuccess as (() => void) | null)?.();
          return;
        }
        const [key, value] = entries[idx];
        const cursor = {
          key,
          value,
          delete() {
            const store = getStore('modelGeometries');
            store.records.delete(key);
          },
          continue() {
            idx++;
            emit();
          },
        };
        req.result = cursor;
        (req.onsuccess as (() => void) | null)?.();
      });
    };
    emit();
    return req;
  }

  const fakeIdb = {
    open(_name: string, _version?: number) {
      const req: Record<string, unknown> = {
        result: null,
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
      };
      const db = {
        objectStoreNames: {
          contains(name: string) {
            return stores.has(name);
          },
        },
        createObjectStore(name: string) {
          getStore(name);
          return {
            createIndex() {
              return {};
            },
          };
        },
        transaction(name: string, _mode: IDBTransactionMode) {
          const storeState = getStore(name);
          const tx: Record<string, unknown> = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore() {
              return {
                indexNames: {
                  contains(idxName: string) {
                    return idxName === 'byGroupKey';
                  },
                },
                index(_idxName: string) {
                  return {
                    openCursor(range?: { value: string }) {
                      const all = [...storeState.records.entries()];
                      const filtered = range
                        ? all.filter(
                            ([, v]) => (v as { groupKey?: string })?.groupKey === range.value
                          )
                        : all;
                      return makeCursorRequest(filtered);
                    },
                  };
                },
                get(key: string) {
                  const getReq: Record<string, unknown> = {
                    result: undefined,
                    onsuccess: null,
                    onerror: null,
                  };
                  queueMicrotask(() => {
                    getReq.result = storeState.records.get(key);
                    (getReq.onsuccess as (() => void) | null)?.();
                  });
                  return getReq;
                },
                put(val: unknown, key: string) {
                  storeState.records.set(key, val);
                  const putReq: Record<string, unknown> = {
                    result: key,
                    onsuccess: null,
                    onerror: null,
                  };
                  queueMicrotask(() => {
                    (putReq.onsuccess as (() => void) | null)?.();
                    (tx.oncomplete as (() => void) | null)?.();
                  });
                  return putReq;
                },
                delete(key: string) {
                  storeState.records.delete(key);
                  return {};
                },
                openCursor() {
                  const snapshot = [...storeState.records.entries()];
                  const cursorReq = makeCursorRequest(snapshot);
                  const orig = cursorReq.onsuccess;
                  Object.defineProperty(cursorReq, 'onsuccess', {
                    get() {
                      return orig;
                    },
                    set(fn: (() => void) | null) {
                      if (!fn) return;
                      Object.defineProperty(cursorReq, 'onsuccess', {
                        configurable: true,
                        writable: true,
                        value: () => {
                          fn();
                          if (cursorReq.result === null) {
                            queueMicrotask(() => (tx.oncomplete as (() => void) | null)?.());
                          }
                        },
                      });
                    },
                    configurable: true,
                  });
                  return cursorReq;
                },
              };
            },
          };
          return tx;
        },
        close() {},
        onversionchange: null,
        onclose: null,
      };
      queueMicrotask(() => {
        req.result = db;
        if (!stores.has('modelGeometries')) {
          (req.onupgradeneeded as (() => void) | null)?.();
        }
        (req.onsuccess as (() => void) | null)?.();
      });
      return req;
    },
  };

  const fakeKeyRange = {
    only(value: string) {
      return { value };
    },
  };

  return { fakeIdb, fakeKeyRange, stores };
}

function makeRichGeometry(vertices = 128, baked = false): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(vertices * 3);
  const norm = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2);
  const color = new Float32Array(vertices * 3);
  for (let i = 0; i < vertices; i++) {
    pos[i * 3] = i * 0.1;
    pos[i * 3 + 1] = Math.sin(i) * 0.5;
    pos[i * 3 + 2] = Math.cos(i) * 0.5;
    norm[i * 3 + 1] = 1;
    uv[i * 2] = i / vertices;
    uv[i * 2 + 1] = 1 - i / vertices;
    color[i * 3] = 0.8;
    color[i * 3 + 1] = 0.7;
    color[i * 3 + 2] = 0.6;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (baked) {
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.userData.surfaceBaked = true;
  }
  const indices = new Uint16Array(Math.floor(vertices / 3) * 3);
  for (let i = 0; i < indices.length; i++) indices[i] = i;
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.addGroup(0, indices.length, 0);
  geo.setDrawRange(0, indices.length);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function installFakeIdb(t: test.TestContext) {
  const { fakeIdb, fakeKeyRange, stores } = createFakeIndexedDb();
  const oldIdb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const oldKr = Object.getOwnPropertyDescriptor(globalThis, 'IDBKeyRange');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: fakeIdb });
  Object.defineProperty(globalThis, 'IDBKeyRange', { configurable: true, value: fakeKeyRange });
  t.after(async () => {
    await resetGeometryCacheForTests();
    if (oldIdb) Object.defineProperty(globalThis, 'indexedDB', oldIdb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
    if (oldKr) Object.defineProperty(globalThis, 'IDBKeyRange', oldKr);
    else Reflect.deleteProperty(globalThis, 'IDBKeyRange');
  });
  return { stores };
}

test('serializeBufferGeometry and deserializeBufferGeometry preserve attributes, index, groups, bounds, and baked flag', () => {
  const original = makeRichGeometry(96, true);
  const serialized = serializeBufferGeometry(original);
  assert.ok(serialized);
  assert.equal(serialized.positionCount, 96);
  assert.equal(serialized.indexCount, 96);
  assert.equal(serialized.surfaceBaked, true);
  assert.ok(serialized.byteLength > 0);
  assert.ok(serialized.boundingBox);
  assert.ok(serialized.boundingSphere);
  assert.equal(serialized.groups?.length, 1);

  const restored = deserializeBufferGeometry(serialized);
  assert.deepEqual(
    Array.from(restored.getAttribute('position').array),
    Array.from(original.getAttribute('position').array)
  );
  assert.deepEqual(
    Array.from(restored.getAttribute('color').array),
    Array.from(original.getAttribute('color').array)
  );
  assert.ok(restored.index);
  assert.deepEqual(Array.from(restored.index.array), Array.from(original.index!.array));
  assert.equal(restored.userData.surfaceBaked, true);
  assert.equal(restored.groups.length, 1);
  assert.equal(restored.drawRange.count, 96);
  assert.ok(restored.boundingBox);
  assert.ok(restored.boundingSphere);

  // Mutating the restored buffer must not corrupt the serialized snapshot.
  (restored.getAttribute('position').array as Float32Array)[0] = 9999;
  const restoredAgain = deserializeBufferGeometry(serialized);
  assert.equal((restoredAgain.getAttribute('position').array as Float32Array)[0], 0);
});

test('serializeBufferGeometry skips sharedResource, noCache, and undersized geometries', () => {
  const shared = makeRichGeometry(96);
  shared.userData.sharedResource = true;
  assert.equal(serializeBufferGeometry(shared), null);

  const noCache = makeRichGeometry(96);
  noCache.userData.noCache = true;
  assert.equal(serializeBufferGeometry(noCache), null);

  const tiny = makeRichGeometry(12);
  assert.equal(serializeBufferGeometry(tiny, { minVertices: 64 }), null);
});

test('fetchAndCacheGeometry avoids redundant loader calls across sessions and deduplicates in-flight requests', async (t) => {
  installFakeIdb(t);
  await resetGeometryCacheForTests();

  let fetchCalls = 0;
  const loader = async () => {
    fetchCalls++;
    await new Promise((r) => setTimeout(r, 15));
    return makeRichGeometry(96, true);
  };

  // Concurrent calls share one loader execution.
  const [a, b] = await Promise.all([
    fetchAndCacheGeometry('assets/models/test.glb#body', loader, { groupKey: 'models' }),
    fetchAndCacheGeometry('assets/models/test.glb#body', loader, { groupKey: 'models' }),
  ]);
  await flushGeometryCacheWrites();
  assert.equal(fetchCalls, 1);
  assert.equal(a.getAttribute('position').count, 96);
  assert.equal(b.getAttribute('position').count, 96);

  // Simulate a brand new session by clearing in-memory cache while preserving IndexedDB.
  await resetGeometryCacheForTests();
  assert.equal(getCachedGeometry('url:assets/models/test.glb#body'), null);

  const fromDisk = await fetchAndCacheGeometry('assets/models/test.glb#body', loader, {
    groupKey: 'models',
  });
  assert.equal(fetchCalls, 1, 'Second session must hit IndexedDB without calling loader again');
  assert.equal(fromDisk.getAttribute('position').count, 96);
  assert.equal(fromDisk.userData.surfaceBaked, true);
});

test('persistGroupGeometries, preloadGroupGeometries, and restoreGroupGeometries round-trip baked landmark meshes', async (t) => {
  installFakeIdb(t);
  await resetGeometryCacheForTests();

  const group1 = new THREE.Group();
  const bakedMesh = new THREE.Mesh(makeRichGeometry(120, true), new THREE.MeshStandardMaterial());
  bakedMesh.name = 'hero_tower';
  const sharedMesh = new THREE.Mesh(makeRichGeometry(120, true), new THREE.MeshStandardMaterial());
  sharedMesh.name = 'shared_pillar';
  sharedMesh.geometry.userData.sharedResource = true;
  group1.add(bakedMesh, sharedMesh);

  const persistedCount = persistGroupGeometries('Test Landmark', group1);
  assert.equal(persistedCount, 1, 'Only non-shared eligible mesh should be persisted');
  await flushGeometryCacheWrites();

  // Simulate next session: wipe memory, preload from IndexedDB via groupKey index.
  await resetGeometryCacheForTests();
  const loadedCount = await preloadGroupGeometries('Test Landmark');
  assert.equal(loadedCount, 1);

  const group2 = new THREE.Group();
  const freshMesh = new THREE.Mesh(makeRichGeometry(120, false), new THREE.MeshStandardMaterial());
  freshMesh.name = 'hero_tower';
  const freshShared = new THREE.Mesh(
    makeRichGeometry(120, false),
    new THREE.MeshStandardMaterial()
  );
  freshShared.name = 'shared_pillar';
  freshShared.geometry.userData.sharedResource = true;
  group2.add(freshMesh, freshShared);

  const restored = restoreGroupGeometries('Test Landmark', group2);
  assert.equal(restored.restoredCount, 1);
  assert.equal(restored.restoredBakedMeshes.length, 1);
  assert.equal(restored.restoredBakedMeshes[0], freshMesh);
  assert.equal(freshMesh.geometry.userData.surfaceBaked, true);
  assert.ok(freshMesh.geometry.getAttribute('color'));
  assert.equal(freshShared.geometry.userData.surfaceBaked, undefined);
});

test('inspectGeometryCache and pruneGeometryCache evict stale records and oldest LRU entries', async (t) => {
  const { stores } = installFakeIdb(t);
  await resetGeometryCacheForTests();

  const geo = makeRichGeometry(96);
  const keyA = buildGeometryCacheKey('A', '0');
  const keyB = buildGeometryCacheKey('B', '0');
  const keyC = buildGeometryCacheKey('C', '0');

  assert.equal(storeCachedGeometry(keyA, geo, 'A'), true);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(storeCachedGeometry(keyB, geo, 'B'), true);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(storeCachedGeometry(keyC, geo, 'C'), true);
  await flushGeometryCacheWrites();

  // Inject a stale record manually.
  const store = stores.get('modelGeometries')!.records;
  store.set('geom:stale:0', {
    signature: 'v0:geom:stale:0',
    key: 'geom:stale:0',
    groupKey: 'stale',
    byteLength: 512,
    lastUsedAt: 0,
    data: { attributes: {} },
  });

  const stats = await inspectGeometryCache();
  assert.equal(stats.storedCount, 4);
  assert.equal(stats.staleCount, 1);
  assert.equal(stats.groupCount, 3);
  assert.ok(stats.estimatedBytes > 0);

  // Prune stale + keep only 2 most recent valid entries (B and C).
  const pruned = await pruneGeometryCache({ maxEntries: 2 });
  assert.equal(pruned.removedCount, 2);
  assert.ok(pruned.freedBytes > 0);
  assert.equal(await loadCachedGeometry(keyA), null);
  assert.ok(await loadCachedGeometry(keyB));
  assert.ok(await loadCachedGeometry(keyC));

  // Clear all removes both IndexedDB and in-memory entries.
  const cleared = await pruneGeometryCache({ clearAll: true });
  assert.equal(cleared.removedCount, 2);
  const after = await inspectGeometryCache();
  assert.equal(after.storedCount, 0);
  assert.equal(after.memoryCount, 0);
});

test('setGeometryMemoryBudgetBytes enforces LRU ceiling and missing indexedDB degrades gracefully', async (t) => {
  const oldIdb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
  t.after(async () => {
    await resetGeometryCacheForTests();
    if (oldIdb) Object.defineProperty(globalThis, 'indexedDB', oldIdb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  });

  await resetGeometryCacheForTests();
  const geo = makeRichGeometry(96);
  const singleSize = serializeBufferGeometry(geo)!.byteLength;
  setGeometryMemoryBudgetBytes(singleSize + 10);

  storeCachedGeometry('geom:m1:0', geo, 'm1');
  storeCachedGeometry('geom:m2:0', geo, 'm2');
  assert.equal(
    getCachedGeometry('geom:m1:0'),
    null,
    'Oldest entry evicted under tight memory budget'
  );
  assert.ok(getCachedGeometry('geom:m2:0'));

  const stats = await inspectGeometryCache();
  assert.equal(stats.storedCount, 0);
  assert.equal(stats.memoryCount, 1);

  const cleared = await pruneGeometryCache({ clearAll: true });
  assert.equal(cleared.removedCount, 1);
  assert.equal(getCachedGeometry('geom:m2:0'), null);
});

test('a landmark restores its complete bake and static batches atomically after reload', async (t) => {
  installFakeIdb(t);
  await resetGeometryCacheForTests();
  const key = landmarkKey('plaza', false);
  function build() {
    const root = new THREE.Group();
    const material = new THREE.MeshStandardMaterial();
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.userData.sharedResource = true;
    for (let i = 0; i < 68; i++) {
      const m = new THREE.Mesh(geo, material);
      m.position.set(i % 9, 0, Math.floor(i / 9));
      root.add(m);
    }
    const tree = new THREE.InstancedMesh(geo, material, 2);
    tree.setMatrixAt(1, new THREE.Matrix4().makeTranslation(3, 2, 0));
    root.add(tree);
    const car = new THREE.Mesh(geo, material);
    car.userData.isVehicle = true;
    root.add(car);
    return { root, tree, car, geo };
  }
  const a = build();
  const cache = new LandmarkGeometry('plaza', false);
  const report = bakeGroupSurfaces(a.root, {}, cache);
  const meshes = a.root.children.slice(0, 2) as THREE.Mesh[];
  const result = cache.merge(meshes, new THREE.Matrix4(), false, false, () =>
    makeRichGeometry(128, true)
  );
  cache.commit();
  await flushGeometryCacheWrites();
  assert.equal((await inspectGeometryCache()).storedCount, 1);
  await resetGeometryCacheForTests();
  await Promise.all([preloadLandmark(key), preloadLandmark(key)]);
  assert.ok(cachedLandmark(key));
  const b = build();
  const replay = new LandmarkGeometry('plaza', false);
  const restored = bakeGroupSurfaces(b.root, {}, replay);
  assert.equal(b.root.userData.landmarkCacheHit, true);
  assert.equal(restored.vertices, report.vertices);
  assert.equal(restored.occlusionMs, 0);
  assert.equal(b.car.geometry, b.geo);
  assert.equal(b.geo.attributes.color, undefined);
  assert.deepEqual(b.tree.instanceColor!.array, a.tree.instanceColor!.array);
  for (let i = 0; i < 68; i++) {
    const left = (a.root.children[i] as THREE.Mesh).geometry;
    const right = (b.root.children[i] as THREE.Mesh).geometry;
    assert.deepEqual(left.attributes.color.array, right.attributes.color.array);
    assert.notEqual(left.attributes.color.array, right.attributes.color.array);
  }
  const merged = replay.merge(
    b.root.children.slice(0, 2) as THREE.Mesh[],
    new THREE.Matrix4(),
    false,
    false,
    () => assert.fail('batch was rebuilt')
  );
  assert.deepEqual(merged!.attributes.position.array, result!.attributes.position.array);
  for (const change of ['transform', 'position', 'instance', 'quality']) {
    const c = build();
    if (change === 'transform') c.car.position.x += 0.01;
    if (change === 'position') c.geo.attributes.position.setX(0, 0.27);
    if (change === 'instance') c.tree.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 2, 0));
    if (change === 'quality') setSurfaceBakeQuality(2);
    try {
      bakeGroupSurfaces(c.root, {}, new LandmarkGeometry('plaza', false));
      assert.equal(c.root.userData.landmarkCacheHit, undefined, change);
    } finally {
      setSurfaceBakeQuality(0);
    }
  }
  await pruneGeometryCache({ clearAll: true });
  assert.equal(cachedLandmark(key), undefined);
});
