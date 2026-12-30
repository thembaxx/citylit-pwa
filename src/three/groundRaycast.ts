import * as THREE from 'three';

// Merged roads and terrain often contain thousands of consecutive triangles
// from the same patch. Reject whole patches before Three tests individual faces.
const BLOCK = 96 * 3;
const LEAF = 8 * 3;
const LEAVES_PER_BLOCK = BLOCK / LEAF;
const blocks = new WeakMap<
  THREE.BufferGeometry,
  {
    position: THREE.BufferAttribute;
    index: THREE.BufferAttribute | null;
    positionVersion: number;
    indexVersion: number | undefined;
    boxes: THREE.Box3[];
    leaves: THREE.Box3[];
  }
>();
const point = new THREE.Vector3();
const a = new THREE.Vector3(),
  b = new THREE.Vector3(),
  c = new THREE.Vector3(),
  hitPoint = new THREE.Vector3();
const inverse = new THREE.Matrix4();
const localRay = new THREE.Ray();

export function groundHits(raycaster: THREE.Raycaster, objects: THREE.Object3D[]) {
  const hits: THREE.Intersection[] = [];
  for (const obj of objects) intersectGround(raycaster, obj, hits);
  return hits.sort((left, right) => left.distance - right.distance);
}

export function firstGroundHit(ray: THREE.Raycaster, objects: THREE.Object3D[]) {
  const hits: THREE.Intersection[] = [];
  for (const obj of objects) intersectGround(ray, obj, hits, 'first');
  let first: THREE.Intersection | undefined;
  for (const hit of hits) if (!first || hit.distance < first.distance) first = hit;
  return first;
}

export function intersectGround(
  raycaster: THREE.Raycaster,
  obj: THREE.Object3D,
  hits: THREE.Intersection[],
  heightOnly: boolean | 'first' = false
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
    (!heightOnly && count < BLOCK * 4) ||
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
    const leaves: THREE.Box3[] = [];
    for (let start = 0; start < count; start += BLOCK) {
      const box = new THREE.Box3();
      const end = Math.min(count, start + BLOCK);
      for (let offset = start; offset < end; offset += LEAF) {
        const leaf = new THREE.Box3();
        const last = Math.min(end, offset + LEAF);
        for (let i = offset; i < last; i++) {
          point.fromBufferAttribute(position, index ? index.getX(i) : i);
          leaf.expandByPoint(point);
        }
        leaves.push(leaf.expandByScalar(1e-7));
        box.union(leaf);
      }
      boxes.push(box);
    }
    entry = {
      position,
      index,
      positionVersion: position.version,
      indexVersion: index?.version,
      boxes,
      leaves,
    };
    blocks.set(geo, entry);
  }
  if (heightOnly) {
    // Ground settlement consumes only the closest world height. Reuse the
    // local ray and avoid per-block matrix inversions, normals, UVs and sorting.
    const side = obj.material.side;
    let nearest = Infinity,
      face = -1;
    for (let i = 0; i < entry.boxes.length; i++) {
      if (!localRay.intersectsBox(entry.boxes[i])) continue;
      const limit = Math.min(entry.leaves.length, (i + 1) * LEAVES_PER_BLOCK);
      for (let k = i * LEAVES_PER_BLOCK; k < limit; k++) {
        if (!localRay.intersectsBox(entry.leaves[k])) continue;
        const end = Math.min(count, (k + 1) * LEAF);
        for (let j = k * LEAF; j < end; j += 3) {
          a.fromBufferAttribute(position, index ? index.getX(j) : j);
          b.fromBufferAttribute(position, index ? index.getX(j + 1) : j + 1);
          c.fromBufferAttribute(position, index ? index.getX(j + 2) : j + 2);
          const hit =
            side === THREE.BackSide
              ? localRay.intersectTriangle(c, b, a, true, hitPoint)
              : localRay.intersectTriangle(a, b, c, side !== THREE.DoubleSide, hitPoint);
          if (!hit) continue;
          hit.applyMatrix4(obj.matrixWorld);
          const distance = raycaster.ray.origin.distanceTo(hit);
          if (distance >= raycaster.near && distance <= raycaster.far && distance < nearest) {
            nearest = distance;
            face = j;
          }
        }
      }
    }
    if (heightOnly === 'first' && face !== -1) {
      // Preserve Three's exact face, normal and UV calculation on just
      // the winning triangle. Ties keep the original triangle order.
      const original = range.count;
      try {
        geo.setDrawRange(face, 3);
        obj.raycast(raycaster, hits);
      } finally {
        geo.setDrawRange(0, original);
      }
    }
    return nearest;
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

/** Downward unit rays only, as used by makeGroundProbe. */
export function nearestGroundY(ray: THREE.Raycaster, targets: THREE.Object3D[]): number | null {
  const hits: THREE.Intersection[] = [];
  let distance = Infinity;
  for (const obj of targets) {
    const d = intersectGround(ray, obj, hits, true);
    if (d !== undefined && d < distance) distance = d;
  }
  for (const hit of hits) if (hit.distance < distance) distance = hit.distance;
  return distance === Infinity ? null : ray.ray.origin.y - distance;
}
