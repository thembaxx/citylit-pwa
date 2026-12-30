import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PILOT_PLINTH_SPECS } from '../lib/plinthProfiles.ts';
import { auditOpenShells } from '../lib/openShellAudit.ts';
import type { GroundAnchor } from '../lib/groundAudit.ts';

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

function checkWatertightShell(geometry: THREE.BufferGeometry, label: string): void {
  const posOnly = new THREE.BufferGeometry();
  posOnly.setAttribute('position', geometry.getAttribute('position'));
  if (geometry.getIndex()) posOnly.setIndex(geometry.getIndex());
  const welded = mergeVertices(posOnly, 1e-5);
  const index = welded.getIndex();
  assert.ok(index, `${label}: expected welded index buffer`);
  const report = auditOpenShells(index.array, welded.getAttribute('position').count);
  posOnly.dispose();
  welded.dispose();
  assert.equal(report.boundaryEdges, 0, `${label}: ${report.boundaryEdges} open boundary edges`);
  assert.equal(
    report.nonManifoldEdges,
    0,
    `${label}: ${report.nonManifoldEdges} non-manifold edges`
  );
}

test('all animated landmark vehicles and place slice vehicles remain grounded and watertight', async () => {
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
    )) as { LANDMARK_BUILDERS: Record<string, () => THREE.Group> };
    const { DioramaPhysicsController } = (await vite.ssrLoadModule(
      '/src/three/dioramaPhysicsSystem.ts'
    )) as {
      DioramaPhysicsController: new () => {
        mount: (group: THREE.Group | null, fallbackWorldHalfXZ?: number) => void;
        step: (dt: number) => void;
      };
    };
    const { createDetailedVehicle } = (await vite.ssrLoadModule(
      '/src/three/builders/roadKit.ts'
    )) as {
      createDetailedVehicle: (
        kind: 'sedan' | 'suv' | 'bakkie' | 'safari' | 'minibus',
        col?: string,
        sc?: number,
        withLights?: boolean
      ) => THREE.Group;
    };
    const { train } = (await vite.ssrLoadModule('/src/three/builders/primitives.ts')) as {
      train: (col: string) => THREE.Group;
    };
    const { PLACE_SLICE_SPECS, buildPlaceSlice, createSliceSharedAssets } =
      (await vite.ssrLoadModule('/src/three/placesSliceBuilders.ts')) as {
        PLACE_SLICE_SPECS: ReadonlyArray<{ landmarkName: string; landmarkIndex: number }>;
        createSliceSharedAssets: (
          env: unknown,
          terrainMat: THREE.MeshStandardMaterial,
          cloudMat: THREE.ShaderMaterial
        ) => {
          vehBodyGeo: THREE.BufferGeometry;
          vehGlassGeo: THREE.BufferGeometry;
          vehTrimGeo: THREE.BufferGeometry;
          boatHullGeo: THREE.BufferGeometry;
          dispose: () => void;
        };
        buildPlaceSlice: (
          spec: { landmarkName: string; landmarkIndex: number },
          shared: unknown,
          seed: number
        ) => {
          root: THREE.Group;
          tick: (elapsed: number, litStrength: number) => void;
          dispose: () => void;
        };
      };
    const { createPlacesShaderEnv, createSliceCloudMaterial } = (await vite.ssrLoadModule(
      '/src/three/placesShaders.ts'
    )) as {
      createPlacesShaderEnv: () => unknown;
      createSliceCloudMaterial: (env: unknown) => THREE.ShaderMaterial;
    };

    // 1. Watertight check on all vehicle classes + train + slice sculpted hull
    for (const kind of ['sedan', 'suv', 'bakkie', 'safari', 'minibus'] as const) {
      const car = createDetailedVehicle(kind, '#c84b3a', 0.6, false);
      let checkedMeshes = 0;
      car.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.name === '') {
          // Every extruded/box/cylinder component in createDetailedVehicle is a closed solid.
          checkWatertightShell(obj.geometry, `roadKit:${kind}`);
          checkedMeshes++;
        }
      });
      assert.ok(checkedMeshes >= 10, `expected >= 10 closed parts for ${kind}`);
    }

    const demoTrain = train('#3d6fa8');
    demoTrain.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        checkWatertightShell(obj.geometry, 'train');
      }
    });

    // 2. All 43 curated landmarks across animation ticks + physics settling
    const physics = new DioramaPhysicsController();
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const origin = new THREE.Vector3();
    const wheelWorld = new THREE.Vector3();

    for (const [key, build] of Object.entries(LANDMARK_BUILDERS)) {
      const group = build();
      const spec = PILOT_PLINTH_SPECS[key];
      const half = spec?.halfExtent ?? 7.5;
      physics.mount(group, half);

      const vehicles: THREE.Object3D[] = [];
      const staticTargets: THREE.Mesh[] = [];
      group.traverse((obj) => {
        if (obj.userData?.isVehicle) vehicles.push(obj);
      });
      const vehicleSet = new Set<THREE.Object3D>(vehicles);
      const hasVehicleAncestor = (node: THREE.Object3D): boolean => {
        let cur: THREE.Object3D | null = node;
        while (cur) {
          if (vehicleSet.has(cur) || cur.userData?.noGroundHit) {
            return true;
          }
          cur = cur.parent;
        }
        return false;
      };
      group.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh &&
          !(obj instanceof THREE.InstancedMesh && obj.userData?.noGroundHit) &&
          !hasVehicleAncestor(obj)
        ) {
          staticTargets.push(obj);
        }
      });

      const tick = group.userData.tick as ((t: number, dt?: number) => void) | undefined;
      for (const elapsed of [0, 2.5, 6, 12]) {
        if (tick) tick(elapsed, 0.016);
        physics.step(0.016);
        group.updateMatrixWorld(true);

        for (let vi = 0; vi < vehicles.length; vi++) {
          const vehicle = vehicles[vi];
          const anchor = vehicle.userData.groundAnchor as GroundAnchor | undefined;
          assert.ok(anchor, `${key} vehicle#${vi} missing groundAnchor`);
          for (let ci = 0; ci < anchor.points.length; ci++) {
            const pt = anchor.points[ci];
            wheelWorld.set(pt.x, pt.y, pt.z).applyMatrix4(vehicle.matrixWorld);
            origin.set(wheelWorld.x, wheelWorld.y + 0.16, wheelWorld.z);
            raycaster.set(origin, down);
            raycaster.far = 2.0;
            const hits = raycaster.intersectObjects(staticTargets, false);
            assert.ok(
              hits.length > 0,
              `${key} t=${elapsed} vehicle#${vi} corner#${ci} has no surface below`
            );
            const gap = wheelWorld.y - hits[0].point.y;
            assert.ok(
              gap <= 0.065 && gap >= -0.065,
              `${key} t=${elapsed} vehicle#${vi} corner#${ci} off ground gap=${gap.toFixed(3)}`
            );
          }
        }
      }
      physics.mount(null);
    }

    // 3. All 24 place archipelago slices: sculpted vehicles & funicular tram
    const env = createPlacesShaderEnv();
    const terrainMat = new THREE.MeshStandardMaterial();
    const cloudMat = createSliceCloudMaterial(env);
    const shared = createSliceSharedAssets(env, terrainMat, cloudMat);
    checkWatertightShell(shared.vehBodyGeo, 'slice:vehBodyGeo');
    checkWatertightShell(shared.vehGlassGeo, 'slice:vehGlassGeo');
    checkWatertightShell(shared.vehTrimGeo, 'slice:vehTrimGeo');
    checkWatertightShell(shared.boatHullGeo, 'slice:boatHullGeo');

    // 2b. Directional heading and steering regression checks on fixed scenes
    const checkHeadingMatchesMotion = (
      group: THREE.Group,
      target: THREE.Object3D,
      localBow: THREE.Vector3,
      times: readonly number[],
      label: string,
      minDot = 0.72
    ) => {
      const tick = group.userData.tick as ((t: number, dt?: number) => void) | undefined;
      assert.ok(tick, `${label}: expected tick function`);
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      const vel = new THREE.Vector3();
      const bow = new THREE.Vector3();
      for (const t of times) {
        tick(t, 0.016);
        group.updateMatrixWorld(true);
        p0.copy(target.position);
        bow.copy(localBow).applyQuaternion(target.quaternion).setY(0).normalize();
        tick(t + 0.05, 0.05);
        p1.copy(target.position);
        vel.subVectors(p1, p0).setY(0);
        if (vel.lengthSq() > 1e-8) {
          vel.normalize();
          const dot = bow.dot(vel);
          assert.ok(
            dot >= minDot,
            `${label} t=${t}: bow ${bow.toArray().map((n) => n.toFixed(2))} vs vel ${vel.toArray().map((n) => n.toFixed(2))} (dot=${dot.toFixed(3)})`
          );
        }
      }
    };

    // Ponte City & Orlando Towers: wheel steer sign must follow turn direction
    for (const key of ['Ponte City', 'Orlando Towers'] as const) {
      const group = LANDMARK_BUILDERS[key]();
      const tick = group.userData.tick as ((t: number, dt?: number) => void) | undefined;
      assert.ok(tick, `${key}: expected tick`);
      tick(2.0, 0.016);
      group.updateMatrixWorld(true);
      let checkedSteer = 0;
      group.traverse((obj) => {
        if (!obj.userData?.isVehicle) return;
        const pivots = obj.userData.frontSteerPivots as THREE.Object3D[] | undefined;
        assert.ok(pivots && pivots.length === 2, `${key}: expected frontSteerPivots`);
        const pBefore = obj.position.clone();
        const fwdBefore = new THREE.Vector3(1, 0, 0)
          .applyQuaternion(obj.quaternion)
          .setY(0)
          .normalize();
        tick(2.15, 0.05);
        const velAfter = obj.position.clone().sub(pBefore).setY(0).normalize();
        const rightTurnCross = fwdBefore.x * velAfter.z - fwdBefore.z * velAfter.x;
        if (Math.abs(rightTurnCross) > 0.005) {
          // +Y rotation turns toward -Z (left), so turning right (+cross in XZ) requires steer < 0
          for (const pivot of pivots) {
            assert.ok(
              rightTurnCross > 0 ? pivot.rotation.y < 0 : pivot.rotation.y > 0,
              `${key}: steer ${pivot.rotation.y.toFixed(3)} inverted for turn cross ${rightTurnCross.toFixed(4)}`
            );
          }
          checkedSteer++;
        }
      });
      assert.ok(checkedSteer >= 1, `${key}: expected at least 1 steering vehicle`);
    }

    // Groot Constantia: opposing lane vehicles face opposite directions
    {
      const group = LANDMARK_BUILDERS['Groot Constantia']();
      group.updateMatrixWorld(true);
      const vehs: THREE.Object3D[] = [];
      group.traverse((obj) => {
        if (obj.userData?.isVehicle) vehs.push(obj);
      });
      assert.equal(vehs.length, 2, 'Groot Constantia: expected 2 opposing vehicles');
      const f0 = new THREE.Vector3(1, 0, 0).applyQuaternion(vehs[0].quaternion).setY(0).normalize();
      const f1 = new THREE.Vector3(1, 0, 0).applyQuaternion(vehs[1].quaternion).setY(0).normalize();
      assert.ok(
        f0.dot(f1) < -0.5,
        `Groot Constantia: vehicles should face opposing lanes, dot=${f0.dot(f1).toFixed(3)}`
      );
    }

    // Knysna Heads: yachts & boat bows (+X) stay aligned with instantaneous velocity
    {
      const group = LANDMARK_BUILDERS['Knysna Heads']();
      const vessels: THREE.Object3D[] = [];
      group.traverse((obj) => {
        if (obj.name.startsWith('knysna:')) vessels.push(obj);
      });
      assert.equal(vessels.length, 9, 'Knysna Heads: expected 8 yachts + 1 boat');
      for (const vessel of vessels) {
        checkHeadingMatchesMotion(
          group,
          vessel,
          new THREE.Vector3(1, 0, 0),
          [0.5, 3.2, 7.1],
          vessel.name,
          0.72
        );
      }
    }

    let checkedSliceVehicles = 0;
    try {
      for (const spec of PLACE_SLICE_SPECS) {
        const built = buildPlaceSlice(spec, shared, spec.landmarkIndex);
        built.root.updateMatrixWorld(true);

        const sliceTargets: THREE.Mesh[] = [];
        const sliceVehicles: THREE.Object3D[] = [];
        built.root.traverse((obj) => {
          if (obj.name === 'slice:vehicle' || obj.name === 'slice:funicular-tram') {
            sliceVehicles.push(obj);
          }
        });
        const vSet = new Set<THREE.Object3D>(sliceVehicles);
        const insideVeh = (node: THREE.Object3D): boolean => {
          let cur: THREE.Object3D | null = node;
          while (cur) {
            if (vSet.has(cur)) return true;
            cur = cur.parent;
          }
          return false;
        };
        built.root.traverse((obj) => {
          if (
            obj instanceof THREE.Mesh &&
            obj.visible &&
            !(obj instanceof THREE.InstancedMesh) &&
            !obj.userData?.isMist &&
            !obj.userData?.noGroundHit &&
            obj.name !== 'slice-focus-ring' &&
            !insideVeh(obj)
          ) {
            sliceTargets.push(obj);
          }
        });

        for (const veh of sliceVehicles) {
          checkedSliceVehicles++;
          const samplePts =
            veh.name === 'slice:funicular-tram'
              ? [[0, 0, 0]]
              : [
                  [-0.036, 0, -0.044],
                  [0.036, 0, -0.044],
                  [-0.036, 0, 0.044],
                  [0.036, 0, 0.044],
                ];
          for (const [lx, ly, lz] of samplePts) {
            wheelWorld.set(lx, ly, lz).applyMatrix4(veh.matrixWorld);
            origin.set(wheelWorld.x, wheelWorld.y + 0.14, wheelWorld.z);
            raycaster.set(origin, down);
            raycaster.far = 1.0;
            const hits = raycaster.intersectObjects(sliceTargets, false);
            assert.ok(
              hits.length > 0,
              `slice ${spec.landmarkName} (${veh.name}) corner has no ground hit`
            );
            const gap = wheelWorld.y - hits[0].point.y;
            assert.ok(
              Math.abs(gap) <= 0.03,
              `slice ${spec.landmarkName} (${veh.name}) gap=${gap.toFixed(4)} out of [-0.03, +0.03]`
            );
          }
        }
        if (
          spec.landmarkName === 'iSimangaliso Wetland Park' ||
          spec.landmarkName === 'Robben Island'
        ) {
          const vesselName =
            spec.landmarkName === 'iSimangaliso Wetland Park'
              ? 'slice:estuary-boat'
              : 'slice:harbour-ferry';
          const vessel = built.root.getObjectByName(vesselName);
          assert.ok(vessel, `${spec.landmarkName}: missing ${vesselName}`);
          const p0 = new THREE.Vector3();
          const p1 = new THREE.Vector3();
          const bow = new THREE.Vector3();
          const vel = new THREE.Vector3();
          for (const t of [0, 1.5, 3.1, 4.7]) {
            built.tick(t, 0);
            built.root.updateMatrixWorld(true);
            p0.copy(vessel.position);
            bow.set(0, 0, 1).applyQuaternion(vessel.quaternion).setY(0).normalize();
            built.tick(t + 0.04, 0);
            p1.copy(vessel.position);
            vel.subVectors(p1, p0).setY(0).normalize();
            const dot = bow.dot(vel);
            assert.ok(
              dot >= 0.85,
              `${spec.landmarkName} ${vesselName} t=${t}: bow vs vel dot=${dot.toFixed(3)}`
            );
          }
        }
        built.dispose();
      }
      assert.ok(
        checkedSliceVehicles >= 12,
        `expected >= 12 slice vehicles, got ${checkedSliceVehicles}`
      );
    } finally {
      shared.dispose();
      terrainMat.dispose();
      cloudMat.dispose();
    }
  } finally {
    await vite.close();
    restoreDom();
  }
});
