import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  aabbFromBody,
  computeAabbOverlap,
  constrainToPlinthBounds,
  createPhysicsScratch,
  resolveDynamicPairCollision,
  resolveStaticObstacleCollision,
  separateCircleAgentsXZ,
  solveGroundingConstraint,
  stepPhysicsConstraints,
  type AabbBox,
  type PlinthXZBounds,
  type RigidBodyState,
} from './dioramaPhysics.ts';

function makeBody(overrides: Partial<RigidBodyState> = {}): RigidBodyState {
  return {
    id: 1,
    label: 'vehicle#1',
    category: 'vehicle',
    x: 0,
    y: 0.2,
    z: 0,
    prevX: 0,
    prevY: 0.2,
    prevZ: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    halfX: 0.28,
    halfY: 0.14,
    halfZ: 0.14,
    footOffsetY: 0,
    inverseMass: 0.35,
    restitution: 0.08,
    grounded: true,
    maxHoverGap: 0.025,
    maxStepUp: 0.22,
    maxSnapDown: 0.45,
    kinematic: true,
    collideStatic: true,
    clampToPlinth: true,
    ...overrides,
  };
}

describe('dioramaPhysics', () => {
  it('separates overlapping moving vehicles horizontally without clipping', () => {
    const scratch = createPhysicsScratch();
    const carA = makeBody({ id: 1, x: 0.0, z: 0.0, vx: 1.0, halfX: 0.35, halfZ: 0.16 });
    const carB = makeBody({ id: 2, x: 0.45, z: 0.02, vx: -0.8, halfX: 0.35, halfZ: 0.16 });

    aabbFromBody(carA, scratch.boxA);
    aabbFromBody(carB, scratch.boxB);
    const hit = resolveDynamicPairCollision(
      carA,
      carB,
      scratch.boxA,
      scratch.boxB,
      scratch.overlap
    );

    assert.equal(hit, true);
    aabbFromBody(carA, scratch.boxA);
    aabbFromBody(carB, scratch.boxB);
    assert.equal(computeAabbOverlap(scratch.boxA, scratch.boxB, scratch.overlap), false);
    assert.ok(carA.x < 0);
    assert.ok(carB.x > 0.45);
  });

  it('pushes animals around tall static obstacles while stepping low curbs', () => {
    const scratch = createPhysicsScratch();
    const animal = makeBody({
      id: 3,
      category: 'animal',
      x: 1.0,
      y: 0.2,
      z: 0.0,
      vx: -0.5,
      halfX: 0.22,
      halfY: 0.24,
      halfZ: 0.12,
      maxStepUp: 0.18,
    });
    const tallRock: AabbBox = {
      minX: 0.5,
      minY: 0,
      minZ: -0.6,
      maxX: 0.9,
      maxY: 1.5,
      maxZ: 0.6,
    };
    aabbFromBody(animal, scratch.boxA);
    const pushed = resolveStaticObstacleCollision(animal, tallRock, scratch.boxA, scratch.overlap);
    assert.equal(pushed, true);
    assert.ok(animal.x - animal.halfX >= tallRock.maxX);
    assert.equal(animal.vx, 0);

    const lowCurb: AabbBox = {
      minX: 0.8,
      minY: 0,
      minZ: -0.5,
      maxX: 1.3,
      maxY: 0.3,
      maxZ: 0.5,
    };
    aabbFromBody(animal, scratch.boxA);
    const curbPush = resolveStaticObstacleCollision(animal, lowCurb, scratch.boxA, scratch.overlap);
    assert.equal(curbPush, false);
  });

  it('snaps hovering vehicles to road height and applies gravity on large drops', () => {
    const hoveringCar = makeBody({ y: 0.52, maxSnapDown: 0.4 });
    solveGroundingConstraint(hoveringCar, 0.24, 0.05, 0.016);
    assert.ok(Math.abs(hoveringCar.y - 0.24) < 1e-4);
    assert.equal(hoveringCar.grounded, true);

    const airborneAnimal = makeBody({ y: 2.5, maxSnapDown: 0.4, footOffsetY: 0 });
    solveGroundingConstraint(airborneAnimal, 0.2, 0.05, 0.032);
    assert.equal(airborneAnimal.grounded, false);
    assert.ok(airborneAnimal.y < 2.5);
    assert.ok(airborneAnimal.vy < 0);

    const buriedAnimal = makeBody({ y: -0.1, footOffsetY: 0 });
    solveGroundingConstraint(buriedAnimal, 0.2, 0.05, 0.016);
    assert.ok(Math.abs(buriedAnimal.y - 0.2) < 1e-4);
    assert.equal(buriedAnimal.grounded, true);
  });

  it('clamps assets inside diorama plinth boundaries so roads cannot send cars flying', () => {
    const bounds: PlinthXZBounds = { minX: -7, maxX: 7, minZ: -7, maxZ: 7, floorY: 0.08 };
    const runaway = makeBody({ x: 8.4, y: -0.3, z: -7.9, vx: 2, vz: -1 });
    const clamped = constrainToPlinthBounds(runaway, bounds);
    assert.equal(clamped, true);
    assert.ok(runaway.x <= bounds.maxX - runaway.halfX + 1e-6);
    assert.ok(runaway.z >= bounds.minZ + runaway.halfZ - 1e-6);
    assert.ok(runaway.y >= bounds.floorY);
    assert.equal(runaway.vx, 0);
    assert.equal(runaway.vz, 0);
  });

  it('runs a full multi-body constraint pass without overlap or airborne drift', () => {
    const scratch = createPhysicsScratch();
    const bounds: PlinthXZBounds = { minX: -6, maxX: 6, minZ: -6, maxZ: 6, floorY: 0.1 };
    const roadHeight = (x: number) => 0.2 + 0.05 * Math.sin(x * 0.4);
    const a = makeBody({ id: 1, x: 1.0, y: 0.55, z: 0.0, halfX: 0.4, halfZ: 0.2 });
    const b = makeBody({ id: 2, x: 1.3, y: 0.58, z: 0.05, halfX: 0.4, halfZ: 0.2 });
    const pillar: AabbBox = { minX: -0.5, minY: 0, minZ: -0.5, maxX: 0.5, maxY: 3, maxZ: 0.5 };

    stepPhysicsConstraints([a, b], [pillar], (x) => roadHeight(x), bounds, 0.016, scratch);

    aabbFromBody(a, scratch.boxA);
    aabbFromBody(b, scratch.boxB);
    assert.equal(computeAabbOverlap(scratch.boxA, scratch.boxB, scratch.overlap), false);
    assert.ok(Math.abs(a.y - roadHeight(a.x)) < 1e-3);
    assert.ok(Math.abs(b.y - roadHeight(b.x)) < 1e-3);
  });

  it('separates overlapping instanced creature agents in XZ', () => {
    const ax = new Float32Array([1.0, 1.05]);
    const az = new Float32Array([2.0, 2.0]);
    const scales = new Float32Array([1.0, 1.0]);
    separateCircleAgentsXZ(ax, az, scales, 2, 0.25);
    const dist = Math.hypot(ax[0] - ax[1], az[0] - az[1]);
    assert.ok(dist >= 0.49);
  });
});
