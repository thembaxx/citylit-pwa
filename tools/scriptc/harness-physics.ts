/**
 * Coverage harness for `src/lib/dioramaPhysics.ts`.
 *
 * A reached-only coverage run on the library file alone reports zero
 * statements because nothing calls it; this entry exercises the main solver
 * entry points so the ledger measures the code the Wasm spike would compile.
 * Deterministic output: the same input always logs the same positions.
 */
import {
  aabbFromBody,
  createAabbBox,
  createPhysicsScratch,
  separateCircleAgentsXZ,
  stepPhysicsConstraints,
  type GroundHeightProbe,
  type PhysicsScratch,
  type PlinthXZBounds,
  type RigidBodyState,
} from '../../src/lib/dioramaPhysics.ts';

function makeBody(id: number, overrides: Partial<RigidBodyState>): RigidBodyState {
  return {
    id,
    label: `body-${id}`,
    category: 'vehicle',
    x: 0,
    y: 1,
    z: 0,
    prevX: 0,
    prevY: 1,
    prevZ: 0,
    vx: 0.5,
    vy: 0,
    vz: -0.25,
    halfX: 0.4,
    halfY: 0.3,
    halfZ: 0.9,
    footOffsetY: -0.3,
    inverseMass: 1,
    restitution: 0.2,
    grounded: false,
    maxHoverGap: 0.05,
    maxStepUp: 0.12,
    maxSnapDown: 0.4,
    kinematic: false,
    collideStatic: true,
    clampToPlinth: true,
    ...overrides,
  };
}

const bounds: PlinthXZBounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10, floorY: 0 };
const probeGround: GroundHeightProbe = (x: number): number => (x > 0 ? 0.5 : 0);
const scratch: PhysicsScratch = createPhysicsScratch();
const bodies: RigidBodyState[] = [
  makeBody(1, { x: -1, z: 0 }),
  makeBody(2, { x: -0.4, z: 0.2, vx: -0.5 }),
  makeBody(3, { x: 3, y: 2.5, category: 'animal', label: 'body-3' }),
];
const obstacles = [
  { ...createAabbBox(), minX: 0.8, maxX: 1.6, minY: 0, maxY: 1, minZ: -1, maxZ: 1 },
];

let corrections = 0;
for (let step = 0; step < 5; step++) {
  corrections += stepPhysicsConstraints(bodies, obstacles, probeGround, bounds, 1 / 60, scratch);
}

const box = createAabbBox();
aabbFromBody(bodies[0], box);

const agentX = new Float32Array([0, 0.3, 2]);
const agentZ = new Float32Array([0, 0.1, 2]);
const agentScales = new Float32Array([1, 1, 1]);
separateCircleAgentsXZ(agentX, agentZ, agentScales, 3, 0.5);

console.log(
  JSON.stringify({
    corrections,
    bodies: bodies.map((body) => ({
      id: body.id,
      x: body.x,
      y: body.y,
      z: body.z,
      grounded: body.grounded,
    })),
    firstBox: box,
    agents: { x: [...agentX], z: [...agentZ] },
  })
);
