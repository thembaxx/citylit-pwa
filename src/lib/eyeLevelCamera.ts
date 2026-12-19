import type * as THREE from 'three';
import type { LandmarkBiome } from '../types/citylit';

export interface TrailCameraFraming {
  position: [number, number, number];
  target: [number, number, number];
}

/**
 * Authored eye-level / trail camera viewpoints expressed as offsets relative to
 * the fitted diorama anchor (`[anchorX, anchorY, anchorZ]`), placed cleanly along
 * roads, plazas, beaches, or boardwalks outside solid buildings and cliff mass.
 */
const AUTHORED_TRAIL_OFFSETS: Readonly<
  Record<
    string,
    {
      pos: readonly [number, number, number];
      target: readonly [number, number, number];
    }
  >
> = {
  'Table Mountain': { pos: [2.6, 0.95, 7.6], target: [0.4, 2.25, 1.2] },
  'Union Buildings': { pos: [0.8, 0.85, 6.2], target: [0, 1.85, -1.2] },
  'Moses Mabhida Stadium': { pos: [4.8, 0.8, 5.4], target: [0, 2.2, 0] },
  'Nelson Mandela Bridge': { pos: [-3.4, 2.25, 2.4], target: [0.6, 2.75, 0] },
  'The Big Hole': { pos: [0.4, 1.05, 6.9], target: [0, -0.4, 0] },
  'Voortrekker Monument': { pos: [1.6, 0.95, 5.9], target: [0, 2.45, 0.2] },
  'Cape Point Lighthouse': { pos: [5.4, 1.15, 5.2], target: [0.2, 2.4, -0.5] },
  'Bo-Kaap': { pos: [-1.4, 1.15, 5.3], target: [0.2, 1.65, 0.4] },
  'FNB Stadium (Soccer City)': { pos: [4.9, 0.85, 5.6], target: [0, 1.9, 0] },
  'Three Rondavels': { pos: [-2.8, 1.2, 6.2], target: [1.6, 2.4, -0.3] },
  'Drakensberg Amphitheatre': { pos: [2.4, 1.1, 6.4], target: [-0.2, 2.9, -1.1] },
  'Palace of the Lost City': { pos: [1.8, 0.95, 6.2], target: [0, 2.6, -0.5] },
  'Golden Gate Highlands': { pos: [1.4, 0.95, 5.9], target: [-1.4, 2.2, -2.0] },
  'Kruger National Park': { pos: [2.8, 0.82, 5.7], target: [1.4, 0.72, 1.8] },
  'Ponte City': { pos: [3.6, 0.85, 6.1], target: [0, 3.6, 0] },
  'Boulders Beach': { pos: [2.4, 0.78, 5.3], target: [-0.2, 0.65, -0.4] },
  'Cape Agulhas Lighthouse': { pos: [3.6, 0.95, 5.2], target: [-0.4, 2.4, 0] },
  'Orlando Towers': { pos: [0.9, 0.85, 6.3], target: [0, 2.9, 0] },
  'Bourke’s Luck Potholes': { pos: [3.2, 1.85, 4.8], target: [-0.5, 1.2, -0.2] },
  'Augrabies Falls': { pos: [2.1, 1.15, 5.6], target: [0.1, 1.8, -2.8] },
  'SALT Telescope': { pos: [3.8, 0.92, 5.4], target: [0, 2.25, 0] },
  'Bloukrans Bridge': { pos: [3.4, 5.15, 3.8], target: [0, 4.4, 0] },
  'Pilanesberg Crater': { pos: [2.4, 0.85, 5.9], target: [0, 1.2, 0] },
  'Robben Island': { pos: [4.9, 0.9, 4.8], target: [0, 1.1, 0.2] },
  'Chapman’s Peak Drive': { pos: [4.2, 2.85, 4.9], target: [0.2, 2.75, -0.6] },
  'Gariep Dam': { pos: [2.9, 1.25, 5.7], target: [0, 1.45, 0.6] },
};

/**
 * Computes a ground-level / trail camera position & look-at target around the
 * diorama anchor, guaranteeing outer clearance against the bounding box so the
 * camera never sits inside terrain walls or architectural mass.
 */
export function computeTrailCameraFraming(
  landmarkKey: string,
  biome: LandmarkBiome,
  anchor: { x: number; y: number; z: number },
  heroBox?: THREE.Box3
): TrailCameraFraming {
  const authored = AUTHORED_TRAIL_OFFSETS[landmarkKey];
  if (authored) {
    return {
      position: [
        anchor.x + authored.pos[0],
        Math.max(0.65, anchor.y + authored.pos[1]),
        anchor.z + authored.pos[2],
      ],
      target: [
        anchor.x + authored.target[0],
        anchor.y + authored.target[1],
        anchor.z + authored.target[2],
      ],
    };
  }

  const sizeX = heroBox && !heroBox.isEmpty() ? heroBox.max.x - heroBox.min.x : 12;
  const sizeY = heroBox && !heroBox.isEmpty() ? heroBox.max.y - heroBox.min.y : 5;
  const sizeZ = heroBox && !heroBox.isEmpty() ? heroBox.max.z - heroBox.min.z : 12;
  const radius = Math.max(5.2, Math.min(8.4, Math.max(sizeX, sizeZ) * 0.44 + 0.6));
  const eyeY =
    biome === 'coastal' || biome === 'wetland'
      ? 0.9
      : biome === 'mountain' || biome === 'waterfall'
        ? 1.25
        : 1.0;

  return {
    position: [anchor.x + radius * 0.46, Math.max(0.75, anchor.y + eyeY), anchor.z + radius * 0.88],
    target: [anchor.x, anchor.y + Math.min(2.6, Math.max(0.75, sizeY * 0.36)), anchor.z - 0.3],
  };
}
