/**
 * Pure rigid-body physics constraint solver for diorama dynamic assets.
 *
 * Enforces bounding-box collision separation (moving-vs-moving and moving-vs-static),
 * downward support-surface grounding (preventing flying/floating cars and animals),
 * and plinth-edge containment with zero per-frame heap allocations.
 */

export interface AabbBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export type PhysicsBodyCategory = 'vehicle' | 'animal' | 'watercraft';

export interface RigidBodyState {
  readonly id: number;
  readonly label: string;
  readonly category: PhysicsBodyCategory;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vy: number;
  vz: number;
  /** Half-extents derived from the model's tight Box3. */
  halfX: number;
  halfY: number;
  halfZ: number;
  /** Local vertical offset from body origin `y` to its bottom contact plane (minY). */
  footOffsetY: number;
  inverseMass: number;
  restitution: number;
  grounded: boolean;
  /** Allowed positive gap above surface before downward grounding engages. */
  maxHoverGap: number;
  /** Vertical step height that assets can climb over without triggering horizontal wall pushout. */
  maxStepUp: number;
  /** Maximum downward drop snapped within a single frame to eliminate authored slope hover. */
  maxSnapDown: number;
  /** Kinematic bodies are positioned by landmark ticks, then constrained by physics. */
  kinematic: boolean;
  collideStatic: boolean;
  clampToPlinth: boolean;
}

export interface StaticCollider extends AabbBox {
  readonly id: number;
  readonly label: string;
  readonly kind: 'obstacle' | 'surface';
}

export interface PlinthXZBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly floorY: number;
}

export interface OverlapResult {
  hit: boolean;
  axis: 'x' | 'y' | 'z';
  depth: number;
  /** Direction pushing box A out of box B along `axis` (+1 or -1). */
  sign: 1 | -1;
}

export interface PhysicsScratch {
  readonly boxA: AabbBox;
  readonly boxB: AabbBox;
  readonly overlap: OverlapResult;
}

export type GroundHeightProbe = (
  x: number,
  z: number,
  fromY: number,
  category?: PhysicsBodyCategory
) => number | null;

const GRAVITY = 22;

export function createAabbBox(): AabbBox {
  return { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
}

export function createPhysicsScratch(): PhysicsScratch {
  return {
    boxA: createAabbBox(),
    boxB: createAabbBox(),
    overlap: { hit: false, axis: 'x', depth: 0, sign: 1 },
  };
}

/** Populate `out` with the world/group-space AABB for a rigid body. */
export function aabbFromBody(body: RigidBodyState, out: AabbBox): AabbBox {
  const bottomY = body.y + body.footOffsetY;
  out.minX = body.x - body.halfX;
  out.maxX = body.x + body.halfX;
  out.minY = bottomY;
  out.maxY = bottomY + body.halfY * 2;
  out.minZ = body.z - body.halfZ;
  out.maxZ = body.z + body.halfZ;
  return out;
}

/**
 * Test AABB intersection and compute the minimum translation vector (MTV).
 * Biased slightly against Y push-outs unless vertical overlap is clearly smaller
 * than horizontal overlap so colliding vehicles/animals separate sideways rather
 * than climbing onto each other's roofs.
 */
export function computeAabbOverlap(
  a: AabbBox,
  b: AabbBox,
  out: OverlapResult,
  preferHorizontal = true
): boolean {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  if (ox <= 0) {
    out.hit = false;
    return false;
  }
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (oy <= 0) {
    out.hit = false;
    return false;
  }
  const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  if (oz <= 0) {
    out.hit = false;
    return false;
  }

  const centerAx = (a.minX + a.maxX) * 0.5;
  const centerBx = (b.minX + b.maxX) * 0.5;
  const centerAy = (a.minY + a.maxY) * 0.5;
  const centerBy = (b.minY + b.maxY) * 0.5;
  const centerAz = (a.minZ + a.maxZ) * 0.5;
  const centerBz = (b.minZ + b.maxZ) * 0.5;

  const yCompare = preferHorizontal ? oy * 1.85 : oy;
  if (ox <= oz && ox <= yCompare) {
    out.axis = 'x';
    out.depth = ox;
    out.sign = centerAx >= centerBx ? 1 : -1;
  } else if (oz <= ox && oz <= yCompare) {
    out.axis = 'z';
    out.depth = oz;
    out.sign = centerAz >= centerBz ? 1 : -1;
  } else {
    out.axis = 'y';
    out.depth = oy;
    out.sign = centerAy >= centerBy ? 1 : -1;
  }
  out.hit = true;
  return true;
}

/**
 * Separate two overlapping dynamic bodies proportionally to inverse mass
 * and resolve their relative velocity along the contact normal.
 */
export function resolveDynamicPairCollision(
  a: RigidBodyState,
  b: RigidBodyState,
  aBox: AabbBox,
  bBox: AabbBox,
  overlap: OverlapResult
): boolean {
  if (!computeAabbOverlap(aBox, bBox, overlap, true)) return false;

  const totalInvMass = a.inverseMass + b.inverseMass;
  if (totalInvMass <= 1e-6) return false;

  const push = overlap.depth + 0.002;
  const shareA = a.inverseMass / totalInvMass;
  const shareB = b.inverseMass / totalInvMass;
  const e = Math.min(a.restitution, b.restitution);

  if (overlap.axis === 'x') {
    a.x += overlap.sign * push * shareA;
    b.x -= overlap.sign * push * shareB;
    const relVx = a.vx - b.vx;
    const sepVel = relVx * overlap.sign;
    if (sepVel < 0) {
      const j = (-(1 + e) * sepVel) / totalInvMass;
      a.vx += overlap.sign * j * a.inverseMass;
      b.vx -= overlap.sign * j * b.inverseMass;
    }
  } else if (overlap.axis === 'z') {
    a.z += overlap.sign * push * shareA;
    b.z -= overlap.sign * push * shareB;
    const relVz = a.vz - b.vz;
    const sepVel = relVz * overlap.sign;
    if (sepVel < 0) {
      const j = (-(1 + e) * sepVel) / totalInvMass;
      a.vz += overlap.sign * j * a.inverseMass;
      b.vz -= overlap.sign * j * b.inverseMass;
    }
  } else {
    a.y += overlap.sign * push * shareA;
    b.y -= overlap.sign * push * shareB;
    const relVy = a.vy - b.vy;
    const sepVel = relVy * overlap.sign;
    if (sepVel < 0) {
      const j = (-(1 + e) * sepVel) / totalInvMass;
      a.vy += overlap.sign * j * a.inverseMass;
      b.vy -= overlap.sign * j * b.inverseMass;
    }
  }
  return true;
}

/**
 * Push a dynamic body horizontally around a static obstacle AABB unless the body
 * is already walking cleanly on top of that obstacle.
 */
export function resolveStaticObstacleCollision(
  body: RigidBodyState,
  obstacle: AabbBox,
  bodyBox: AabbBox,
  overlap: OverlapResult
): boolean {
  if (!computeAabbOverlap(bodyBox, obstacle, overlap, true)) return false;

  // Allow assets to traverse ramps/curbs whose top surface is below step-up threshold.
  if (bodyBox.minY >= obstacle.maxY - body.maxStepUp) {
    return false;
  }

  // Only push along horizontal XZ axes so a moving vehicle/animal slides along walls
  // instead of being teleported onto a roof or mountain summit.
  const ox = Math.min(bodyBox.maxX, obstacle.maxX) - Math.max(bodyBox.minX, obstacle.minX);
  const oz = Math.min(bodyBox.maxZ, obstacle.maxZ) - Math.max(bodyBox.minZ, obstacle.minZ);
  const centerBx = (bodyBox.minX + bodyBox.maxX) * 0.5;
  const centerOx = (obstacle.minX + obstacle.maxX) * 0.5;
  const centerBz = (bodyBox.minZ + bodyBox.maxZ) * 0.5;
  const centerOz = (obstacle.minZ + obstacle.maxZ) * 0.5;

  if (ox <= oz) {
    const sign: 1 | -1 = centerBx >= centerOx ? 1 : -1;
    body.x += sign * (ox + 0.004);
    if (body.vx * sign < 0) body.vx = 0;
  } else {
    const sign: 1 | -1 = centerBz >= centerOz ? 1 : -1;
    body.z += sign * (oz + 0.004);
    if (body.vz * sign < 0) body.vz = 0;
  }
  return true;
}

/**
 * Enforce vertical contact against the surface directly underneath the body.
 * Prevents both midair hovering/flying and sinking below terrain/roads.
 */
export function solveGroundingConstraint(
  body: RigidBodyState,
  supportY: number | null,
  floorY: number,
  dt: number
): boolean {
  const targetSurface =
    supportY !== null && Number.isFinite(supportY) ? Math.max(floorY, supportY) : floorY;
  const footY = body.y + body.footOffsetY;
  const gap = footY - targetSurface;

  // Below or touching surface -> clamp cleanly onto support surface.
  if (gap <= 0.002) {
    body.y = targetSurface - body.footOffsetY;
    if (body.vy < 0) body.vy = 0;
    body.grounded = true;
    return Math.abs(gap) > 1e-4;
  }

  // Small positive authored slope/mesh mismatch -> snap immediately for tire/hoof contact.
  if (gap <= body.maxSnapDown) {
    body.y = targetSurface - body.footOffsetY;
    body.vy = 0;
    body.grounded = true;
    return true;
  }

  // Larger drop -> apply gravitational acceleration downward until grounded.
  if (gap > body.maxHoverGap) {
    body.grounded = false;
    const stepDt = Math.max(1 / 120, Math.min(0.05, dt));
    body.vy -= GRAVITY * stepDt;
    const nextFootY = footY + body.vy * stepDt;
    if (nextFootY <= targetSurface) {
      body.y = targetSurface - body.footOffsetY;
      body.vy = 0;
      body.grounded = true;
    } else {
      body.y = nextFootY - body.footOffsetY;
    }
    return true;
  }

  body.grounded = true;
  return false;
}

/**
 * Prevent moving vehicles and animals from sliding off the edge of the diorama stand
 * when roads or paths terminate near the plinth boundary.
 */
export function constrainToPlinthBounds(body: RigidBodyState, bounds: PlinthXZBounds): boolean {
  let clamped = false;
  const marginX = Math.min(body.halfX, (bounds.maxX - bounds.minX) * 0.25);
  const marginZ = Math.min(body.halfZ, (bounds.maxZ - bounds.minZ) * 0.25);
  const loX = bounds.minX + marginX;
  const hiX = bounds.maxX - marginX;
  const loZ = bounds.minZ + marginZ;
  const hiZ = bounds.maxZ - marginZ;

  if (body.x < loX) {
    body.x = loX;
    if (body.vx < 0) body.vx = 0;
    clamped = true;
  } else if (body.x > hiX) {
    body.x = hiX;
    if (body.vx > 0) body.vx = 0;
    clamped = true;
  }

  if (body.z < loZ) {
    body.z = loZ;
    if (body.vz < 0) body.vz = 0;
    clamped = true;
  } else if (body.z > hiZ) {
    body.z = hiZ;
    if (body.vz > 0) body.vz = 0;
    clamped = true;
  }

  const footY = body.y + body.footOffsetY;
  if (footY < bounds.floorY) {
    body.y = bounds.floorY - body.footOffsetY;
    if (body.vy < 0) body.vy = 0;
    body.grounded = true;
    clamped = true;
  }

  return clamped;
}

/**
 * Full single-frame rigid-body physics constraint pass:
 * 1) Velocity sync / free integration
 * 2) Plinth boundary clamp (before ray probe so rays stay over valid terrain)
 * 3) Static obstacle & dynamic pair AABB collision resolution (2 solver passes)
 * 4) Downward ground/road support constraint (zero floating/sinking)
 */
export function stepPhysicsConstraints(
  bodies: RigidBodyState[],
  staticObstacles: readonly AabbBox[],
  probeGround: GroundHeightProbe,
  bounds: PlinthXZBounds,
  dt: number,
  scratch: PhysicsScratch
): number {
  const safeDt = Math.max(0, Math.min(0.05, dt));
  let corrections = 0;

  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i];
    if (body.kinematic) {
      if (safeDt > 1e-4) {
        body.vx = (body.x - body.prevX) / safeDt;
        body.vz = (body.z - body.prevZ) / safeDt;
      }
    } else if (safeDt > 0) {
      body.x += body.vx * safeDt;
      body.z += body.vz * safeDt;
    }

    if (body.clampToPlinth && constrainToPlinthBounds(body, bounds)) {
      corrections++;
    }
    const stepProbeUp = Math.min(Math.max(0.08, body.maxStepUp), 0.16);
    const probeFromY = body.y + body.footOffsetY + stepProbeUp;
    const supportY = probeGround(body.x, body.z, probeFromY, body.category);
    if (solveGroundingConstraint(body, supportY, bounds.floorY, safeDt || 1 / 60)) {
      corrections++;
    }
  }

  const bodyCount = bodies.length;
  const obstacleCount = staticObstacles.length;

  // Two Gauss-Seidel constraint passes stabilize clusters cleanly without allocations.
  for (let pass = 0; pass < 2; pass++) {
    if (obstacleCount > 0) {
      for (let i = 0; i < bodyCount; i++) {
        const body = bodies[i];
        if (!body.collideStatic) continue;
        aabbFromBody(body, scratch.boxA);
        const boxA = scratch.boxA;
        for (let j = 0; j < obstacleCount; j++) {
          const obstacle = staticObstacles[j];
          // Inline separating-axis reject avoids overlap MTV computation on non-hits.
          if (
            boxA.maxX <= obstacle.minX ||
            boxA.minX >= obstacle.maxX ||
            boxA.maxY <= obstacle.minY ||
            boxA.minY >= obstacle.maxY ||
            boxA.maxZ <= obstacle.minZ ||
            boxA.minZ >= obstacle.maxZ
          ) {
            continue;
          }
          if (resolveStaticObstacleCollision(body, obstacle, boxA, scratch.overlap)) {
            aabbFromBody(body, boxA);
            corrections++;
          }
        }
      }
    }

    for (let i = 0; i < bodyCount; i++) {
      const a = bodies[i];
      aabbFromBody(a, scratch.boxA);
      const boxA = scratch.boxA;
      for (let j = i + 1; j < bodyCount; j++) {
        const b = bodies[j];
        const bBottomY = b.y + b.footOffsetY;
        const bMinX = b.x - b.halfX;
        const bMaxX = b.x + b.halfX;
        if (boxA.maxX <= bMinX || boxA.minX >= bMaxX) continue;
        const bMinZ = b.z - b.halfZ;
        const bMaxZ = b.z + b.halfZ;
        if (boxA.maxZ <= bMinZ || boxA.minZ >= bMaxZ) continue;
        const bMaxY = bBottomY + b.halfY * 2;
        if (boxA.maxY <= bBottomY || boxA.minY >= bMaxY) continue;

        const boxB = scratch.boxB;
        boxB.minX = bMinX;
        boxB.maxX = bMaxX;
        boxB.minY = bBottomY;
        boxB.maxY = bMaxY;
        boxB.minZ = bMinZ;
        boxB.maxZ = bMaxZ;
        if (resolveDynamicPairCollision(a, b, boxA, boxB, scratch.overlap)) {
          aabbFromBody(a, boxA);
          corrections++;
        }
      }
    }
  }

  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i];
    if (body.clampToPlinth && constrainToPlinthBounds(body, bounds)) {
      corrections++;
    }
    const stepProbeUp = Math.min(Math.max(0.08, body.maxStepUp), 0.16);
    const probeFromY = body.y + body.footOffsetY + stepProbeUp;
    const supportY = probeGround(body.x, body.z, probeFromY, body.category);
    if (solveGroundingConstraint(body, supportY, bounds.floorY, safeDt || 1 / 60)) {
      corrections++;
    }
    body.prevX = body.x;
    body.prevY = body.y;
    body.prevZ = body.z;
  }

  return corrections;
}

/**
 * Lightweight 2D horizontal separation helper for instanced creature agents
 * (no Three.js allocations), ensuring herds keep minimum separation radius.
 */
export function separateCircleAgentsXZ(
  ax: Float32Array,
  az: Float32Array,
  scales: Float32Array,
  count: number,
  baseRadius: number
): void {
  let maxR = 0.08;
  for (let i = 0; i < count; i++) {
    const ri = baseRadius * scales[i];
    if (ri > maxR) maxR = ri;
  }
  for (let i = 0; i < count; i++) {
    const rawRi = baseRadius * scales[i];
    const ri = rawRi > 0.08 ? rawRi : 0.08;
    const reach = ri + maxR;
    let axi = ax[i];
    let azi = az[i];
    for (let j = i + 1; j < count; j++) {
      const dx = axi - ax[j];
      if (dx >= reach || dx <= -reach) continue;
      const dz = azi - az[j];
      if (dz >= reach || dz <= -reach) continue;
      const rawRj = baseRadius * scales[j];
      const rj = rawRj > 0.08 ? rawRj : 0.08;
      const minDist = ri + rj;
      const distSq = dx * dx + dz * dz;
      if (distSq >= minDist * minDist) continue;
      if (distSq < 1e-8) {
        const half = minDist * 0.5;
        axi += half;
        ax[j] -= half;
        continue;
      }
      const dist = Math.sqrt(distSq);
      const push = ((minDist - dist) * 0.5) / dist;
      const px = dx * push;
      const pz = dz * push;
      axi += px;
      azi += pz;
      ax[j] -= px;
      az[j] -= pz;
    }
    ax[i] = axi;
    az[i] = azi;
  }
}
