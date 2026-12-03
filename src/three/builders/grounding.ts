/**
 * Prop grounding: what does this prop actually touch?
 *
 * A prop's origin is not where it stands. A car's origin is the middle of its
 * body, a person's is the middle of their stride, and a bench's is somewhere
 * under the seat. Every rule in this file exists because a prop was settled or
 * audited from its origin and therefore looked wrong: wheels below the tarmac,
 * feet hovering, a figure sunk to its knees on a slope.
 *
 * The convention is one line per prop:
 *
 *     markGrounded(prop, 'person', footprint(0.18, 0.22));
 *
 * `points` are in the prop's local space. Builders place props at the surface,
 * so local Y=0 is the contact plane and the engine's settle stage only has to
 * correct the real error (a deck that slopes, a plaza one terrace higher).
 * Renderer-free so the same footprint helpers run in tests.
 */
import type { GroundAnchor } from '../../lib/groundAudit';

export interface GroundPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Attach a contact footprint to a prop.
 *
 * Also marks the prop `noGroundHit` for its own meshes: a prop must never be
 * the surface another prop settles onto, or two cars parked close together
 * will stand on each other's roofs.
 */
export function markGrounded(
  prop: object,
  label: string,
  points: readonly GroundPoint[]
): GroundAnchor {
  const anchor: GroundAnchor = { label, points: points.map((p) => ({ x: p.x, y: p.y, z: p.z })) };
  const target = prop as {
    userData?: Record<string, unknown>;
    traverse?: (fn: (o: unknown) => void) => void;
  };
  target.userData = target.userData ?? {};
  target.userData.groundAnchor = anchor;
  target.traverse?.((child) => {
    const node = child as { userData?: Record<string, unknown>; isMesh?: boolean };
    if (!node.isMesh) return;
    node.userData = node.userData ?? {};
    node.userData.noGroundHit = true;
  });
  return anchor;
}

/**
 * The four corners of a rectangular footprint, for anything that stands on a
 * vehicle-sized patch of ground: cars, crates, bins, planters.
 *
 * Wheels sit inset from the body's widest point, which is why `halfWidth` is
 * usually a little less than half the collision box.
 */
export function footprint(halfWidth: number, halfLength: number, y = 0): GroundPoint[] {
  return [
    { x: -halfWidth, y, z: -halfLength },
    { x: halfWidth, y, z: -halfLength },
    { x: -halfWidth, y, z: halfLength },
    { x: halfWidth, y, z: halfLength },
  ];
}

/**
 * Two contact points on the left/right axis: the soles of a standing figure,
 * the runners of a bench, the feet of a table.
 */
export function stance(halfWidth: number, spacing = 0, y = 0): GroundPoint[] {
  return [
    { x: -halfWidth, y, z: -spacing },
    { x: -halfWidth, y, z: spacing },
    { x: halfWidth, y, z: -spacing },
    { x: halfWidth, y, z: spacing },
  ];
}

/**
 * Sample points in a grid over a square footprint, for terrain-hugging props
 * such as a heightfield-shaped boulder or a wall run along a slope.
 */
export function gridFootprint(half: number, divisions = 3, y = 0): GroundPoint[] {
  const points: GroundPoint[] = [];
  for (let ix = 0; ix < divisions; ix++) {
    for (let iz = 0; iz < divisions; iz++) {
      const fx = divisions === 1 ? 0 : (ix / (divisions - 1)) * 2 - 1;
      const fz = divisions === 1 ? 0 : (iz / (divisions - 1)) * 2 - 1;
      points.push({ x: fx * half, y, z: fz * half });
    }
  }
  return points;
}
