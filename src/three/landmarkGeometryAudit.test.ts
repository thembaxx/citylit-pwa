import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { PILOT_PLINTH_SPECS } from '../lib/plinthProfiles.ts';
import { standPolygonFor } from '../lib/standFootprint.ts';
import { auditStandContainment } from './standAudit.ts';
import { auditLandmarkGeometry } from './landmarkGeometryAudit.ts';

const material = new THREE.MeshStandardMaterial();

test('geometry audit accepts valid static and instanced geometry', () => {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material));
  const instances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, 3);
  instances.setMatrixAt(1, new THREE.Matrix4().makeTranslation(2, 0, 0));
  root.add(instances);

  const audit = auditLandmarkGeometry(root);
  assert.equal(audit.ok, true, audit.issues.join('\n'));
  assert.equal(audit.instances, 3);
  assert.equal(audit.triangles, 12 + 12 * 3);
});

test('geometry audit reports non-finite vertices, indices and transforms', () => {
  const root = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, Infinity, 1, 0], 3)
  );
  geometry.setIndex([0, 1, 4]);
  root.add(new THREE.Mesh(geometry, material));

  const instances = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, 1);
  instances.instanceMatrix.array[0] = Number.NaN;
  root.add(instances);

  const audit = auditLandmarkGeometry(root);
  assert.equal(audit.ok, false);
  assert.ok(audit.issues.some((issue) => issue.includes('non-finite vertex')));
  assert.ok(audit.issues.some((issue) => issue.includes('invalid index')));
  assert.ok(audit.issues.some((issue) => issue.includes('non-finite instance transform')));
});

test('geometry audit reports degenerate triangles and recomputes stale bounds', () => {
  const root = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 2, 0, 0], 3)
  );
  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3(100, 100, 100),
    new THREE.Vector3(101, 101, 101)
  );
  root.add(new THREE.Mesh(geometry, material));

  const audit = auditLandmarkGeometry(root, { maxCoordinate: 3 });
  assert.equal(audit.ok, false);
  assert.ok(audit.issues.some((issue) => issue.includes('degenerate triangle')));
  assert.ok(!audit.issues.some((issue) => issue.includes('bounds exceed')));
});

test('geometry audit counts only the most expensive LOD level', () => {
  const root = new THREE.Group();
  const lod = new THREE.LOD();
  lod.addLevel(new THREE.Mesh(new THREE.BoxGeometry(), material), 0);
  lod.addLevel(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), material), 10);
  root.add(lod);

  const audit = auditLandmarkGeometry(root);
  assert.equal(audit.ok, true, audit.issues.join('\n'));
  assert.equal(audit.triangles, 168);
});

test('all curated landmark builders produce geometry without audit issues', async () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const noop = () => {};
  const createContext = () => ({
    createImageData: (width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
      width,
      height,
    }),
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
      width,
      height,
    }),
    putImageData: noop,
    drawImage: noop,
    fillRect: noop,
    fillText: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    arc: noop,
    ellipse: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    rect: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    moveTo: noop,
    lineTo: noop,
    stroke: noop,
    fill: noop,
    clearRect: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => {
        const canvas = { width: 256, height: 256, getContext: undefined as unknown };
        canvas.getContext = () => createContext();
        return canvas;
      },
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { devicePixelRatio: 1, location: { search: '' } },
  });

  const vite = await import('vite').then(({ createServer }) =>
    createServer({
      configFile: false,
      optimizeDeps: { noDiscovery: true, entries: [] },
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
      logLevel: 'error',
    })
  );

  try {
    const { LANDMARK_BUILDERS } = (await vite.ssrLoadModule(
      '/src/three/builders/landmarksB.ts'
    )) as { LANDMARK_BUILDERS: Record<string, () => THREE.Group> };
    for (const [key, build] of Object.entries(LANDMARK_BUILDERS)) {
      const group = build();
      const audit = auditLandmarkGeometry(group);
      assert.equal(audit.ok, true, `${key} geometry audit failed:\n${audit.issues.join('\n')}`);
      const spec = PILOT_PLINTH_SPECS[key];
      const undersidePanels: string[] = [];
      group.traverse((obj) => {
        if (obj.name === 'stand-underside-panel' || obj.name === 'plinth-underside-panel') {
          undersidePanels.push(obj.name);
        }
      });
      assert.equal(
        undersidePanels.length,
        1,
        `${key} should have one finished stand underside panel`
      );
      if (spec) {
        const containment = auditStandContainment(
          group,
          standPolygonFor(spec.silhouette, spec.halfExtent)
        );
        assert.equal(
          containment.ok,
          true,
          `${key} stand audit failed:\n${JSON.stringify(containment.offenders)}`
        );
      }
    }
  } finally {
    await vite.close();
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('geometry audit enforces optional triangle and coordinate budgets', () => {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1), material));

  const audit = auditLandmarkGeometry(root, { maxTriangles: 11, maxCoordinate: 0.5 });
  assert.equal(audit.ok, false);
  assert.ok(audit.issues.some((issue) => issue.includes('triangle budget exceeded')));
  assert.ok(audit.issues.some((issue) => issue.includes('bounds exceed')));
});
