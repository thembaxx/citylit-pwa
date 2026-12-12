import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { CinematicCamera } from './cinematic/CinematicCamera.ts';
import { DioramaPhysicsController } from './dioramaPhysicsSystem.ts';

test('DioramaPhysicsController keeps bridge vehicles grounded above river water and separates collisions', () => {
  const group = new THREE.Group();

  // Stand base
  const stand = new THREE.Mesh(
    new THREE.BoxGeometry(12, 0.4, 12),
    new THREE.MeshStandardMaterial()
  );
  stand.position.set(0, -0.2, 0);
  stand.userData.standGeometry = true;
  group.add(stand);

  // River water below the bridge
  const water = new THREE.Mesh(new THREE.BoxGeometry(10, 0.1, 4), new THREE.MeshStandardMaterial());
  water.position.set(0, 0.05, 0);
  water.userData.isWaterSurface = true;
  group.add(water);

  // Elevated bridge deck at y = 2.0
  const deck = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 1.8), new THREE.MeshStandardMaterial());
  deck.position.set(0, 1.9, 0);
  group.add(deck);

  // Overlapping pillar outside road center
  const pillar = new THREE.Mesh(
    new THREE.BoxGeometry(0.8, 1.8, 0.8),
    new THREE.MeshStandardMaterial()
  );
  pillar.position.set(2.5, 2.9, 0.9);
  group.add(pillar);

  const makeCar = (name: string, x: number, y: number, z: number) => {
    const car = new THREE.Group();
    car.name = name;
    car.userData.isVehicle = true;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.3, 0.36),
      new THREE.MeshStandardMaterial()
    );
    body.position.set(0, 0.15, 0);
    car.add(body);
    car.position.set(x, y, z);
    group.add(car);
    return car;
  };

  // Car A is floating 0.22 units above the bridge deck
  const carA = makeCar('car-a', 0, 2.22, 0);
  // Car B overlaps Car A along X
  const carB = makeCar('car-b', 0.2, 2.0, 0);

  const physics = new DioramaPhysicsController();
  physics.mount(group);
  physics.step(1 / 60);

  const stats = physics.getStats();
  assert.equal(stats.dynamicBodies, 2);
  assert.ok(stats.groundSurfaces >= 2);

  // Floating car snaps down onto bridge deck (y ~= 2.0), never falling to river (0.1)
  assert.ok(
    Math.abs(carA.position.y - 2.0) < 0.06,
    `expected grounded y ~2.0, got ${carA.position.y}`
  );
  // Overlapping cars separate cleanly along MTV (either lane Z or longitudinal X)
  const sepX = Math.abs(carA.position.x - carB.position.x);
  const sepZ = Math.abs(carA.position.z - carB.position.z);
  assert.ok(sepX >= 0.5 || sepZ >= 0.305, `expected AABB separation, sepX=${sepX}, sepZ=${sepZ}`);
});

test('CinematicCamera drives smooth spline movement and validates sightlines against tall spires', () => {
  const group = new THREE.Group();
  const spire = new THREE.Mesh(
    new THREE.BoxGeometry(2.5, 8, 2.5),
    new THREE.MeshStandardMaterial()
  );
  spire.position.set(6, 4, 0);
  group.add(spire);

  const bounds = new THREE.Box3(new THREE.Vector3(-6, 0, -6), new THREE.Vector3(6, 8, 6));
  const center = new THREE.Vector3(0, 1.8, 0);

  const cine = new CinematicCamera();
  cine.configure(bounds, center, 13, 16 / 9, false, group, 5, 32);

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 100);
  camera.position.set(11, 5, 11);
  const target = new THREE.Vector3(0, 1.8, 0);

  cine.start(camera.position, target);
  assert.equal(cine.isActive(), true);

  const startPos = camera.position.clone();
  for (let i = 0; i < 60; i++) {
    cine.update(0.05, 1, camera, target);
    assert.ok(camera.position.y >= 1.0, `camera dipped under floor: y=${camera.position.y}`);
  }
  assert.ok(
    camera.position.distanceTo(startPos) > 0.25,
    'camera should glide smoothly along spline'
  );

  const debug = cine.getDebugState();
  assert.equal(debug.active, true);
  assert.equal(debug.waypointCount, 10);
  assert.ok(debug.obstacleCount >= 1);

  cine.stop();
  assert.equal(cine.isActive(), false);
});

test('DioramaPhysicsController derives planar heading from 3D quaternion pitch/bank without gimbal skew', () => {
  const group = new THREE.Group();
  const road = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 12), new THREE.MeshStandardMaterial());
  road.position.set(0, -0.2, 0);
  road.userData.standGeometry = true;
  group.add(road);

  const carA = new THREE.Group();
  carA.name = 'pitched-car-a';
  carA.userData.isVehicle = true;
  const bodyA = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.3, 0.32),
    new THREE.MeshStandardMaterial()
  );
  bodyA.position.set(0, 0.15, 0);
  carA.add(bodyA);
  // Steep 35-deg hill pitch + 90-deg turn around world Y using YXZ matrix basis
  const rotMat = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, Math.sin(0.6), Math.cos(0.6)), // local +X facing +Z and climbing
    new THREE.Vector3(0, Math.cos(0.6), -Math.sin(0.6)),
    new THREE.Vector3(-1, 0, 0) // local +Z facing -X
  );
  carA.quaternion.setFromRotationMatrix(rotMat);
  carA.position.set(0, 0, 0);
  group.add(carA);

  const carB = new THREE.Group();
  carB.name = 'blocker-car-b';
  carB.userData.isVehicle = true;
  const bodyB = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.3, 0.32),
    new THREE.MeshStandardMaterial()
  );
  bodyB.position.set(0, 0.15, 0);
  carB.add(bodyB);
  carB.quaternion.copy(carA.quaternion);
  // Overlap laterally along X (width direction when facing +Z) while remaining far along Z
  carB.position.set(0.22, 0, 0);
  group.add(carB);

  const physics = new DioramaPhysicsController();
  physics.mount(group);
  physics.step(1 / 60);

  // If heading incorrectly treated long X=0.9 axis as X-aligned instead of Z-aligned,
  // separation along X would exceed 0.55; true Z-aligned lateral separation keeps sepX ~ 0.32.
  const sepX = Math.abs(carA.position.x - carB.position.x);
  assert.ok(
    sepX >= 0.265 && sepX <= 0.35,
    `expected lateral separation (~0.275) matching quaternion Z-heading, got sepX=${sepX.toFixed(3)}`
  );
});
