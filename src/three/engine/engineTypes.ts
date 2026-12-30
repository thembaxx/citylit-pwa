import { groundHits } from '../groundRaycast.ts';
import * as THREE from 'three';
import { ambientAudio, type SpatialListener } from '../../audio/ambientAudio';
import type { GroundProbe } from '../../lib/groundAudit';
import type { PlacesSelectionInfo } from '../placesScene';

export type InteractiveKind = 'fact' | 'note' | 'wildlife' | 'egg';

/**
 * One tappable object in the diorama. Pins, wildlife herds and hidden details
 * all share the same hover/tap pipeline; `touchRadius` is 0 for eggs so they
 * can only be found by an exact hit.
 */
export interface InteractiveTarget {
  object: THREE.Object3D;
  kind: InteractiveKind;
  /** Stable id used by wildlife and hidden-detail bookkeeping. */
  id?: string;
  text?: string;
  noteId?: string;
  /** CSS-pixel screen-space tolerance; 0 disables the fallback entirely. */
  touchRadius: number;
  /** Hides a target while its animal is out of season or its layer is off. */
  isEnabled?: () => boolean;
}

export interface EngineCallbacks {
  onSelectLandmarkFromGlobe?: (index: number) => void;
  onLandmarkMounted?: (index: number) => void;
  onGlobePinHover?: (index: number | null, clientX?: number, clientY?: number) => void;
  onGlobeReset?: () => void;
  onSelectPlaceSlice?: (info: PlacesSelectionInfo) => void;
  onOpenLandmarkFromPlaces?: (index: number) => void;
  onFactDot?: (text: string) => void;
  onUserNotePin?: (noteId: string) => void;
  onWildlifeTap?: (id: string, fact: string) => void;
  onHiddenDetailFound?: (id: string, label: string, fact: string) => void;
  onPinDropPosition?: (pos: [number, number, number] | null) => void;
  onFirstInteract?: () => void;
  onThunder?: () => void;
  onSwipeLandmark?: (dir: 1 | -1) => void;
}

// Reused every frame: ambientAudio retains the listener object, so mutate one
// instance instead of allocating position/right/forward tuples on each tick.
const spatialPosition: [number, number, number] = [0, 0, 0];
const spatialRight: [number, number, number] = [0, 0, 0];
const spatialForward: [number, number, number] = [0, 0, 0];
const spatialListener: SpatialListener = {
  position: spatialPosition,
  right: spatialRight,
  forward: spatialForward,
};

export function setSpatialListener(
  camera: THREE.Camera,
  right: THREE.Vector3,
  forward: THREE.Vector3,
  target?: THREE.Vector3
): void {
  spatialPosition[0] = camera.position.x;
  spatialPosition[1] = camera.position.y;
  spatialPosition[2] = camera.position.z;
  spatialRight[0] = right.x;
  spatialRight[1] = right.y;
  spatialRight[2] = right.z;
  spatialForward[0] = forward.x;
  spatialForward[1] = forward.y;
  spatialForward[2] = forward.z;
  const dist = target ? camera.position.distanceTo(target) : camera.position.length();
  const dy = camera.position.y - (target ? target.y : 0);
  spatialListener.distance = dist;
  spatialListener.elevation01 = dist > 1e-4 ? THREE.MathUtils.clamp(dy / dist, 0, 1) : 0.35;
  ambientAudio.updateSpatialListener(spatialListener);
}

/**
 * Camera preset spring — a local equivalent of
 * `noBounce(springFromResponse(0.46, 1))` from `src/lib/motion.ts`.
 */
export const CAMERA_SPRING_RESPONSE = 0.46;
export const CAMERA_SPRING_OMEGA = (2 * Math.PI) / CAMERA_SPRING_RESPONSE;

/** Duration of the archetype-flavoured lamp ignition envelope (seconds). */
export const LAMP_IGNITE_FLICKER_SECONDS = 0.1;

/** Default night sky. Shared by the background, fog and particles so they stay in sync. */
export const SKY_COLOR = new THREE.Color('#0e0f13');

function isIgnoredOrNoGroundHit(
  object: THREE.Object3D,
  root: THREE.Object3D,
  ignored: Set<THREE.Object3D>
): boolean {
  let cur: THREE.Object3D | null = object;
  while (cur) {
    if (ignored.has(cur) || cur.userData?.noGroundHit) return true;
    if (cur === root) break;
    cur = cur.parent;
  }
  return false;
}

export function makeGroundProbe(
  group: THREE.Object3D,
  ignore: Iterable<THREE.Object3D>
): GroundProbe {
  const ignored = new Set<THREE.Object3D>(ignore);
  const candidates: {
    obj: THREE.Object3D;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  }[] = [];
  const box = new THREE.Box3();
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (isIgnoredOrNoGroundHit(mesh, group, ignored)) return;
    const geo = mesh.geometry;
    if (!geo) return;
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!geo.boundingBox) return;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      box.setFromObject(mesh);
    } else {
      box.copy(geo.boundingBox).applyMatrix4(mesh.matrixWorld);
    }
    candidates.push({
      obj: mesh,
      minX: box.min.x,
      maxX: box.max.x,
      minY: box.min.y,
      maxY: box.max.y,
      minZ: box.min.z,
      maxZ: box.max.z,
    });
  });
  const raycaster = new THREE.Raycaster();
  raycaster.far = 12;
  const down = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();
  const hitTargets: THREE.Object3D[] = [];
  return (x: number, z: number, fromY: number): number | null => {
    const startY = fromY + 0.4;
    const minHitY = startY - 12;
    hitTargets.length = 0;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (
        x >= c.minX &&
        x <= c.maxX &&
        z >= c.minZ &&
        z <= c.maxZ &&
        c.maxY >= minHitY &&
        c.minY <= startY
      ) {
        hitTargets.push(c.obj);
      }
    }
    if (hitTargets.length === 0) return null;
    origin.set(x, startY, z);
    raycaster.set(origin, down);
    const hits = groundHits(raycaster, hitTargets);
    return hits.length > 0 ? hits[0].point.y : null;
  };
}
