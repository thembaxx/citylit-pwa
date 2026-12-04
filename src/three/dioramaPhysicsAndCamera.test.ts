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
