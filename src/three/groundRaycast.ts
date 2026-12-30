import * as THREE from 'three';

// Merged roads and terrain often contain thousands of consecutive triangles
// from the same patch. Reject whole patches before Three tests individual faces.
const BLOCK = 96 * 3;
const blocks = new WeakMap<
  THREE.BufferGeometry,
  {
    position: THREE.BufferAttribute;
    index: THREE.BufferAttribute | null;
    positionVersion: number;
    indexVersion: number | undefined;
    boxes: THREE.Box3[];
  }
>();
const point = new THREE.Vector3();
const inverse = new THREE.Matrix4();
const localRay = new THREE.Ray();

export function groundHits(raycaster: THREE.Raycaster, objects: THREE.Object3D[]) {
  const hits: THREE.Intersection[] = [];
  for (const obj of objects) intersectGround(raycaster, obj, hits);
  return hits.sort((a, b) => a.distance - b.distance);
}

export function intersectGround(
  raycaster: THREE.Raycaster,
  obj: THREE.Object3D,
  hits: THREE.Intersection[]
) {
  if (!obj.layers.test(raycaster.layers)) return;
  if (
    !(obj instanceof THREE.Mesh) ||
    obj.raycast !== THREE.Mesh.prototype.raycast ||
    Array.isArray(obj.material) ||
    obj.morphTargetInfluences ||
    obj.getVertexAttribute !== THREE.Mesh.prototype.getVertexAttribute
  ) {
    raycaster.intersectObject(obj, false, hits);
    return;
  }
  const geo: THREE.BufferGeometry = obj.geometry;
  const position = geo.attributes.position;
  const index = geo.index;
  const count = index?.count ?? position?.count;
  const range = geo.drawRange;
  if (
    !(position instanceof THREE.BufferAttribute) ||
    count < BLOCK * 4 ||
    range.start !== 0 ||
    range.count < count ||
    count % 3 !== 0
  ) {
    obj.raycast(raycaster, hits);
    return;
  }
  localRay.copy(raycaster.ray).applyMatrix4(inverse.copy(obj.matrixWorld).invert());
  if (!geo.boundingBox) geo.computeBoundingBox();
  if (geo.boundingBox && !localRay.intersectsBox(geo.boundingBox)) return;
  let entry = blocks.get(geo);
  if (
    !entry ||
    entry.position !== position ||
    entry.index !== index ||
    entry.positionVersion !== position.version ||
    entry.indexVersion !== index?.version
  ) {
    const boxes: THREE.Box3[] = [];
    for (let start = 0; start < count; start += BLOCK) {
      const box = new THREE.Box3();
      const end = Math.min(count, start + BLOCK);
      for (let i = start; i < end; i++) {
        point.fromBufferAttribute(position, index ? index.getX(i) : i);
        box.expandByPoint(point);
      }
      boxes.push(box.expandByScalar(1e-7));
    }
    entry = {
      position,
      index,
      positionVersion: position.version,
      indexVersion: index?.version,
      boxes,
    };
    blocks.set(geo, entry);
  }
  // Only the synchronous built-in Mesh raycast runs with a restricted range.
  // It preserves material sidedness, face indices, normals and world distances.
  const originalCount = range.count;
  try {
    for (let i = 0; i < entry.boxes.length; i++) {
      if (!localRay.intersectsBox(entry.boxes[i])) continue;
      geo.setDrawRange(i * BLOCK, BLOCK);
      obj.raycast(raycaster, hits);
    }
  } finally {
    geo.setDrawRange(0, originalCount);
  }
}
