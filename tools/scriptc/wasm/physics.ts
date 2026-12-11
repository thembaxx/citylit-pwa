/**
 * Wasm reactor entry for the diorama physics solver (Phase 3 spike, see
 * docs/SCRIPTC_PLAN.md). One batched export: the host sends a flat little-endian
 * f64 buffer describing one `stepPhysicsConstraints` call — bodies, static
 * obstacles, plinth bounds, `dt`, and a precomputed ground-support height per
 * body (`NaN` means "no support", matching a null probe) — and receives the
 * updated body fields plus the correction count as f64 bytes.
 *
 * Batching is deliberate: the reactor ABI only crosses scalars/strings/bytes
 * and host callbacks are synchronous, so per-body exports would be dominated
 * by call overhead. The ground probe is served from the support array in call
 * order; `stepPhysicsConstraints` probes every body exactly once per grounding
 * pass, in index order, so a cycling counter reproduces the host probe.
 *
 * Input layout (f64 units):
 *   header: [dt, minX, maxX, minZ, maxZ, floorY, bodyCount, obstacleCount]
 *   body (20): x, y, z, prevX, prevY, prevZ, vx, vy, vz, halfX, halfY, halfZ,
 *     footOffsetY, inverseMass, restitution, maxHoverGap, maxStepUp,
 *     maxSnapDown, supportY, flags (1 kinematic, 2 collideStatic,
 *     4 clampToPlinth, 8 grounded)
 *   obstacle (6): minX, minY, minZ, maxX, maxY, maxZ
 * Output layout (f64 units):
 *   [corrections, then per body: x, y, z, prevX, prevY, prevZ, vx, vy, vz,
 *    grounded (1|0)]
 */
import {
  createPhysicsScratch,
  stepPhysicsConstraints,
  type AabbBox,
  type PlinthXZBounds,
  type RigidBodyState,
} from '../../../src/lib/dioramaPhysics.ts';

const HEADER_DOUBLES = 8;
const BODY_DOUBLES = 20;
const OBSTACLE_DOUBLES = 6;
const OUTPUT_BODY_DOUBLES = 10;

export function stepWorld(input: Uint8Array): Uint8Array {
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const doubles = input.byteLength / 8;
  if (!Number.isInteger(doubles) || doubles < HEADER_DOUBLES) {
    throw new Error(`physics.stepWorld: input must be a multiple of 8 bytes with a full header`);
  }
  const read = (index: number): number => view.getFloat64(index * 8, true);
  const dt = read(0);
  const bounds: PlinthXZBounds = {
    minX: read(1),
    maxX: read(2),
    minZ: read(3),
    maxZ: read(4),
    floorY: read(5),
  };
  const bodyCount = Math.round(read(6));
  const obstacleCount = Math.round(read(7));
  const expected = HEADER_DOUBLES + bodyCount * BODY_DOUBLES + obstacleCount * OBSTACLE_DOUBLES;
  if (bodyCount < 0 || obstacleCount < 0 || doubles !== expected) {
    throw new Error(
      `physics.stepWorld: expected ${expected} doubles for ${bodyCount} bodies and ` +
        `${obstacleCount} obstacles, got ${doubles}`
    );
  }

  const bodies: RigidBodyState[] = [];
  const supportY: number[] = [];
  for (let i = 0; i < bodyCount; i++) {
    const at = HEADER_DOUBLES + i * BODY_DOUBLES;
    const flags = Math.round(read(at + 19)) | 0;
    supportY.push(read(at + 18));
    bodies.push({
      id: i + 1,
      label: `body-${i}`,
      category: 'vehicle',
      x: read(at + 0),
      y: read(at + 1),
      z: read(at + 2),
      prevX: read(at + 3),
      prevY: read(at + 4),
      prevZ: read(at + 5),
      vx: read(at + 6),
      vy: read(at + 7),
      vz: read(at + 8),
      halfX: read(at + 9),
      halfY: read(at + 10),
      halfZ: read(at + 11),
      footOffsetY: read(at + 12),
      inverseMass: read(at + 13),
      restitution: read(at + 14),
      grounded: (flags & 8) !== 0,
      maxHoverGap: read(at + 15),
      maxStepUp: read(at + 16),
      maxSnapDown: read(at + 17),
      kinematic: (flags & 1) !== 0,
      collideStatic: (flags & 2) !== 0,
      clampToPlinth: (flags & 4) !== 0,
    });
  }

  const obstacles: AabbBox[] = [];
  const obstacleAt = HEADER_DOUBLES + bodyCount * BODY_DOUBLES;
  for (let j = 0; j < obstacleCount; j++) {
    const at = obstacleAt + j * OBSTACLE_DOUBLES;
    obstacles.push({
      minX: read(at + 0),
      minY: read(at + 1),
      minZ: read(at + 2),
      maxX: read(at + 3),
      maxY: read(at + 4),
      maxZ: read(at + 5),
    });
  }

  let probeIndex = 0;
  const probeGround = (): number | null => {
    if (bodyCount === 0) return null;
    const support = supportY[probeIndex % bodyCount];
    probeIndex += 1;
    return Number.isNaN(support) ? null : support;
  };

  const corrections = stepPhysicsConstraints(
    bodies,
    obstacles,
    probeGround,
    bounds,
    dt,
    createPhysicsScratch()
  );

  const out = new Float64Array(1 + bodyCount * OUTPUT_BODY_DOUBLES);
  out[0] = corrections;
  for (let i = 0; i < bodyCount; i++) {
    const body = bodies[i];
    const at = 1 + i * OUTPUT_BODY_DOUBLES;
    out[at + 0] = body.x;
    out[at + 1] = body.y;
    out[at + 2] = body.z;
    out[at + 3] = body.prevX;
    out[at + 4] = body.prevY;
    out[at + 5] = body.prevZ;
    out[at + 6] = body.vx;
    out[at + 7] = body.vy;
    out[at + 8] = body.vz;
    out[at + 9] = body.grounded ? 1 : 0;
  }
  return new Uint8Array(out.buffer);
}
