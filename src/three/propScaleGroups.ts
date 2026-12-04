import * as THREE from 'three';
import type { PropScaleGroupId, PropScales } from '../types/citylit';

/**
 * One prop root whose size the calibration UI can change. Props are scaled in
 * place: their authored matrix is kept and multiplied per frame, so a moving
 * car keeps following its route while its body grows or shrinks around its
 * own origin.
 */
export interface PropScaleTarget {
  object: THREE.Object3D;
  group: PropScaleGroupId;
  /** Scale the builder authored, before calibration. */
  authored: THREE.Vector3;
}

const HUMAN_NAME = /^(person|human|figure|visitor|pedestrian|crowd|performer|worker|ranger)/i;
const FLORA_NAME = /tree|foliage|shrub|bush|plant|hedge|conifer|aloe|succulent|protea|reed|palm/i;
const VEHICLE_NAME = /^vehicle:/i;

/**
 * Which calibration family an object belongs to, or null when it is scenery.
 * Builders can tag a root explicitly with `userData.propScaleGroup`; otherwise
 * the conventions the prop kits already use identify it: people are merged
 * meshes named `person`, vehicles carry `userData.isVehicle`, and tree LODs
 * are the only LODs in a diorama.
 */
export function classifyPropScaleGroup(object: THREE.Object3D): PropScaleGroupId | null {
  const tagged = object.userData?.propScaleGroup as string | undefined;
  if (tagged === 'human' || tagged === 'vehicle' || tagged === 'flora') return tagged;
  if (object.userData?.isVehicle === true) return 'vehicle';
  if (VEHICLE_NAME.test(object.name)) return 'vehicle';
  if (HUMAN_NAME.test(object.name)) return 'human';
  if ((object as THREE.LOD).isLOD === true) return 'flora';
  if (FLORA_NAME.test(object.name)) return 'flora';
  return null;
}

/**
 * Find every prop root in a built diorama. Only the outermost match is kept:
 * scaling a figure and one of its limbs would compound the multiplier.
 */
export function collectPropScaleTargets(root: THREE.Object3D): PropScaleTarget[] {
  const targets: PropScaleTarget[] = [];
  const claimed = new Set<THREE.Object3D>();
  root.traverse((object) => {
    if (object === root) return;
    for (let parent = object.parent; parent && parent !== root; parent = parent.parent) {
      if (claimed.has(parent)) return;
    }
    const group = classifyPropScaleGroup(object);
    if (!group) return;
    claimed.add(object);
    let authored = object.userData.propScaleAuthored as [number, number, number] | undefined;
    if (!authored) {
      authored = [object.scale.x, object.scale.y, object.scale.z];
      object.userData.propScaleAuthored = authored;
    }
    targets.push({
      object,
      group,
      authored: new THREE.Vector3(authored[0], authored[1], authored[2]),
    });
  });
  return targets;
}

/** Multiply every target's authored scale by its family's calibration factor. */
export function applyPropScaleFactors(
  targets: readonly PropScaleTarget[],
  factors: PropScales
): void {
  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    const factor = factors[target.group];
    if (!Number.isFinite(factor) || factor <= 0) continue;
    const authored = target.authored;
    target.object.scale.set(authored.x * factor, authored.y * factor, authored.z * factor);
  }
}
