import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

function installMockDom() {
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

  return () => {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  };
}

test('all landmarks enforce calibrated miniature human scale, vehicle scale, and foliage ground-probe exclusions', async () => {
  const restoreDom = installMockDom();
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
    )) as {
      LANDMARK_BUILDERS: Record<string, () => THREE.Group>;
    };
    const propKit = (await vite.ssrLoadModule('/src/three/builders/propKit.ts')) as {
      interpretiveSign: () => THREE.Group;
      picnicTable: () => THREE.Group;
      bin: (g: THREE.Object3D, x: number, y: number, z: number, sc?: number) => THREE.Group;
      washingLine: (g: THREE.Object3D, x: number, y: number, z: number, sc?: number) => THREE.Group;
      taxiShelter: (g: THREE.Object3D, x: number, y: number, z: number, sc?: number) => THREE.Group;
    };

    const propGroup = new THREE.Group();
    for (const prop of [
      propKit.interpretiveSign(),
      propKit.picnicTable(),
      propKit.bin(propGroup, 0, 0, 0, 0.24),
      propKit.washingLine(propGroup, 0, 0, 0, 0.36),
      propKit.taxiShelter(propGroup, 0, 0, 0, 0.32),
    ]) {
      assert.equal(
        prop.userData.noGroundHit,
        true,
        'propKit prop should be excluded from ground probes'
      );
    }

    let checkedPeople = 0;
    let checkedVehicles = 0;
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const personPos = new THREE.Vector3();
    const mat4 = new THREE.Matrix4();
    const instPos = new THREE.Vector3();
    const instQuat = new THREE.Quaternion();
    const instScale = new THREE.Vector3();

    for (const [key, build] of Object.entries(LANDMARK_BUILDERS)) {
      const group = build();
      group.updateMatrixWorld(true);

      const treeLods: THREE.InstancedMesh[] = [];
      group.traverse((obj) => {
        if (obj instanceof THREE.LOD) {
          assert.equal(obj.userData.noGroundHit, true, `${key} tree LOD missing noGroundHit`);
          for (const level of obj.levels) {
            if (level.object instanceof THREE.InstancedMesh) {
              assert.equal(
                level.object.userData.noGroundHit,
                true,
                `${key} tree LOD InstancedMesh missing noGroundHit`
              );
            }
          }
          if (obj.levels[0]?.object instanceof THREE.InstancedMesh) {
            treeLods.push(obj.levels[0].object);
          }
        }

        if (obj.name === 'person') {
          checkedPeople++;
          box.setFromObject(obj);
          box.getSize(size);
          assert.ok(
            size.y >= 0.15 && size.y <= 0.42,
            `${key} person height ${size.y.toFixed(3)} out of miniature range [0.15, 0.42]`
          );
        }

        if (obj.userData?.isVehicle) {
          checkedVehicles++;
          box.setFromObject(obj);
          box.getSize(size);
          const length = Math.max(size.x, size.z);
          assert.ok(
            length >= 0.48,
            `${key} vehicle length ${length.toFixed(3)} too toy-sized (< 0.48)`
          );
          assert.ok(
            size.y >= 0.16,
            `${key} vehicle height ${size.y.toFixed(3)} too toy-sized (< 0.16)`
          );
        }
      });

      // Verify no person sits inside a tree trunk/crown cylinder at the same elevation
      group.traverse((obj) => {
        if (obj.name !== 'person') return;
        obj.getWorldPosition(personPos);
        for (const im of treeLods) {
          for (let i = 0; i < im.count; i++) {
            im.getMatrixAt(i, mat4);
            mat4.decompose(instPos, instQuat, instScale);
            const horiz = Math.hypot(personPos.x - instPos.x, personPos.z - instPos.z);
            const clearRadius = 0.42 * Math.max(instScale.x, instScale.z);
            const sameLevel =
              personPos.y >= instPos.y - 0.1 && personPos.y <= instPos.y + 1.3 * instScale.y;
            assert.ok(
              !(sameLevel && horiz < clearRadius),
              `${key} person at (${personPos.x.toFixed(2)}, ${personPos.y.toFixed(2)}, ${personPos.z.toFixed(2)}) overlaps tree at (${instPos.x.toFixed(2)}, ${instPos.y.toFixed(2)}, ${instPos.z.toFixed(2)}) (dist=${horiz.toFixed(2)})`
            );
          }
        }
      });

      // Advance tick on vehicle sites to verify moving vehicles never jump onto hardcoded floating Y
      if (key === 'Groot Constantia' && typeof group.userData.tick === 'function') {
        const tick = group.userData.tick as (t: number, dt?: number) => void;
        tick(2.5, 0.016);
        let truckY = Number.NaN;
        group.traverse((obj) => {
          if (obj.userData?.isVehicle && Number.isNaN(truckY)) truckY = obj.position.y;
        });
        assert.ok(
          Number.isFinite(truckY) && truckY < 0.31,
          `Groot Constantia animated vehicle floated to y=${truckY}`
        );
      }
    }

    assert.ok(
      checkedPeople >= 15,
      `expected at least 15 people across sites, saw ${checkedPeople}`
    );
    assert.ok(
      checkedVehicles >= 20,
      `expected at least 20 vehicles across sites, saw ${checkedVehicles}`
    );
  } finally {
    await vite.close();
    restoreDom();
  }
});
