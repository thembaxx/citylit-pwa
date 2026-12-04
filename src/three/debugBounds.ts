import * as THREE from 'three';
import type { PropScaleGroupId } from '../types/citylit';

export interface DebugBoundsOptions {
  /** Colour family for a prop root, when the caller knows it. */
  familyOf?: (object: THREE.Object3D) => PropScaleGroupId | null;
  /** Calibration multiplier currently applied to a prop root, if any. */
  factorOf?: (object: THREE.Object3D) => number | null;
  /** Largest boxes kept; the rest are dropped to stay readable on screen. */
  maxBoxes?: number;
  /** How many boxes also get a scale label. */
  maxLabels?: number;
}

export interface DebugBoundsLayer {
  group: THREE.Group;
  /** Re-measure the diorama and redraw every box and label. */
  refresh(): void;
  dispose(): void;
}

const COLORS: Record<PropScaleGroupId | 'other', number> = {
  human: 0xffa26b,
  vehicle: 0x5ec8ff,
  flora: 0x7dffb0,
  other: 0xe8b04a,
};

const FAMILY_LABEL: Record<PropScaleGroupId | 'other', string> = {
  human: 'person',
  vehicle: 'vehicle',
  flora: 'flora',
  other: 'mesh',
};

/** Minimum longest dimension (diorama units) worth drawing a box around. */
const MIN_SIZE = 0.045;
const MAX_BOXES = 320;
const MAX_LABELS = 48;

function createLabelSprite(text: string): THREE.Sprite | null {
  if (typeof document === 'undefined') return null;
  const scale = 2;
  const width = 340;
  const height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(12, 14, 18, 0.82)';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(232, 176, 74, 0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);
  ctx.fillStyle = '#f3efe6';
  ctx.font = '600 26px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2, width - 16);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 1000;
  return sprite;
}

function shortName(object: THREE.Object3D): string {
  const name = object.name.replace(/^vehicle:/, '').trim();
  if (!name) return `mesh#${object.id}`;
  return name.length > 18 ? `${name.slice(0, 17)}…` : name;
}

/**
 * Wireframe bounding boxes around every loaded model in a diorama, with the
 * object's current scale factor printed above the largest ones. Used by the
 * Settings debug toggle to spot a figure or car that is out of proportion with
 * the rest of its site.
 */
export function createDebugBoundsLayer(
  host: THREE.Object3D,
  source: THREE.Object3D,
  options: DebugBoundsOptions = {}
): DebugBoundsLayer {
  const group = new THREE.Group();
  group.name = 'debug-bounds';
  group.matrixAutoUpdate = false;
  host.add(group);

  const maxBoxes = options.maxBoxes ?? MAX_BOXES;
  const maxLabels = options.maxLabels ?? MAX_LABELS;
  const invHost = new THREE.Matrix4();
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const worldScale = new THREE.Vector3();
  const center = new THREE.Vector3();
  const scratchBox = new THREE.Box3();

  const clear = () => {
    for (let i = group.children.length - 1; i >= 0; i--) {
      const child = group.children[i];
      group.remove(child);
      // Sprites share one module-level geometry; only the box helpers own theirs.
      if ((child as THREE.Sprite).isSprite !== true) {
        const withGeometry = child as THREE.Mesh & { geometry?: THREE.BufferGeometry };
        withGeometry.geometry?.dispose();
      }
      const material = (child as THREE.Mesh).material;
      const list = Array.isArray(material) ? material : material ? [material] : [];
      for (const entry of list) {
        const sprite = entry as THREE.SpriteMaterial;
        sprite.map?.dispose();
        entry.dispose();
      }
    }
  };

  const refresh = () => {
    clear();
    host.updateWorldMatrix(true, false);
    invHost.copy(host.matrixWorld).invert();
    source.updateWorldMatrix(true, true);

    const candidates: THREE.Object3D[] = [];
    source.traverse((object) => {
      if (object === source) return;
      if ((object as THREE.Mesh).isMesh === true || (object as THREE.LOD).isLOD === true) {
        candidates.push(object);
      }
    });
    // Keep the outermost match only: an InstancedMesh inside a tree LOD would
    // otherwise draw a second box exactly where the LOD already drew one.
    const inSet = new Set(candidates);
    const models = candidates.filter((object) => {
      for (let parent = object.parent; parent && parent !== source; parent = parent.parent) {
        if (inSet.has(parent)) return false;
      }
      return true;
    });

    const measure = (object: THREE.Object3D) => {
      scratchBox.setFromObject(object);
      scratchBox.getSize(size);
      return Math.max(size.x, size.y, size.z);
    };

    const measured = models
      .map((object) => ({ object, longest: measure(object) }))
      .filter((entry) => entry.longest >= MIN_SIZE && Number.isFinite(entry.longest))
      .sort((a, b) => b.longest - a.longest)
      .slice(0, maxBoxes);

    for (let i = 0; i < measured.length; i++) {
      const object = measured[i].object;
      box.setFromObject(object);
      if (box.isEmpty()) continue;
      box.applyMatrix4(invHost);
      box.getSize(size);

      const family =
        options.familyOf?.(object) ??
        (object.userData?.propScaleGroup as PropScaleGroupId | undefined) ??
        'other';
      const helper = new THREE.Box3Helper(box.clone(), COLORS[family]);
      const lineMaterial = helper.material as THREE.LineBasicMaterial;
      lineMaterial.depthTest = false;
      lineMaterial.depthWrite = false;
      lineMaterial.transparent = true;
      lineMaterial.opacity = 0.85;
      helper.renderOrder = 998;
      group.add(helper);

      if (i < maxLabels) {
        const factor = options.factorOf?.(object) ?? object.getWorldScale(worldScale).x;
        if (Number.isFinite(factor)) {
          const sprite = createLabelSprite(
            `${FAMILY_LABEL[family]} ${shortName(object)} ×${factor.toFixed(2)}`
          );
          if (sprite) {
            box.getCenter(center);
            const height = THREE.MathUtils.clamp(
              Math.max(size.x, size.y, size.z) * 0.16,
              0.045,
              0.24
            );
            sprite.scale.set(height * 5.3, height, 1);
            sprite.position.set(center.x, box.max.y + height * 0.8, center.z);
            group.add(sprite);
          }
        }
      }
    }
  };

  refresh();

  return {
    group,
    refresh,
    dispose() {
      clear();
      group.removeFromParent();
    },
  };
}
