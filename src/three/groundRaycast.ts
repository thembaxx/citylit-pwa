import * as THREE from 'three';

// Merged roads and terrain often contain thousands of consecutive triangles
// from the same patch. Reject whole patches before Three tests individual faces.
const BLOCK = 96 * 3;
const LEAF = 8 * 3;

interface FlatBoundsEntry {
  position: THREE.BufferAttribute;
  index: THREE.BufferAttribute | null;
  positionVersion: number;
  indexVersion: number | undefined;
  /** Flat 6-float AABBs [minX, minY, minZ, maxX, maxY, maxZ] per block (ordered path). */
  boxData: Float32Array;
  /** Flat 6-float AABBs per BVH node in depth-first preorder. */
  bvhBoxes: Float32Array;
  /** Pair of ints per BVH node: internal=[rightChild, 0], leaf=[leafOrderStart, leafCount]. */
  bvhMeta: Int32Array;
  /** Indirection from BVH leaf slots to original leaf indices k (where triangles start at k*LEAF). */
  leafOrder: Int32Array;
  blockCount: number;
  nodeCount: number;
}

const blocks = new WeakMap<THREE.BufferGeometry, FlatBoundsEntry>();
const inverse = new THREE.Matrix4();
const localRay = new THREE.Ray();
const tmpVec = new THREE.Vector3();
const bvhStack = new Int32Array(128);

function rayHitsFlatBox(
  ox: number,
  oy: number,
  oz: number,
  invDx: number,
  invDy: number,
  invDz: number,
  data: Float32Array,
  off: number,
  maxT: number
): boolean {
  let tmin = 0;
  let tmax = maxT;

  const minX = data[off];
  const maxX = data[off + 3];
  if (invDx === Infinity || invDx === -Infinity) {
    if (ox < minX || ox > maxX) return false;
  } else {
    const t1 = (minX - ox) * invDx;
    const t2 = (maxX - ox) * invDx;
    const tLo = t1 < t2 ? t1 : t2;
    const tHi = t1 > t2 ? t1 : t2;
    if (tLo > tmin) tmin = tLo;
    if (tHi < tmax) tmax = tHi;
    if (tmax < tmin) return false;
  }

  const minY = data[off + 1];
  const maxY = data[off + 4];
  if (invDy === Infinity || invDy === -Infinity) {
    if (oy < minY || oy > maxY) return false;
  } else {
    const t1 = (minY - oy) * invDy;
    const t2 = (maxY - oy) * invDy;
    const tLo = t1 < t2 ? t1 : t2;
    const tHi = t1 > t2 ? t1 : t2;
    if (tLo > tmin) tmin = tLo;
    if (tHi < tmax) tmax = tHi;
    if (tmax < tmin) return false;
  }

  const minZ = data[off + 2];
  const maxZ = data[off + 5];
  if (invDz === Infinity || invDz === -Infinity) {
    if (oz < minZ || oz > maxZ) return false;
  } else {
    const t1 = (minZ - oz) * invDz;
    const t2 = (maxZ - oz) * invDz;
    const tLo = t1 < t2 ? t1 : t2;
    const tHi = t1 > t2 ? t1 : t2;
    if (tLo > tmin) tmin = tLo;
    if (tHi < tmax) tmax = tHi;
    if (tmax < tmin) return false;
  }

  return true;
}

function buildFlatBounds(
  position: THREE.BufferAttribute,
  index: THREE.BufferAttribute | null,
  count: number
): FlatBoundsEntry {
  const blockCount = Math.ceil(count / BLOCK);
  const leafCount = Math.ceil(count / LEAF);
  const boxData = new Float32Array(blockCount * 6);
  const leafData = new Float32Array(leafCount * 6);
  const leafOrder = new Int32Array(leafCount);
  const posArr = position.array as Float32Array;
  const idxArr = index ? (index.array as Uint16Array | Uint32Array) : null;
  const fastPos =
    !(position as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute &&
    position.itemSize === 3 &&
    posArr instanceof Float32Array;

  let leafIdx = 0;
  for (let b = 0, start = 0; start < count; b++, start += BLOCK) {
    let bMinX = Infinity,
      bMinY = Infinity,
      bMinZ = Infinity;
    let bMaxX = -Infinity,
      bMaxY = -Infinity,
      bMaxZ = -Infinity;
    const end = Math.min(count, start + BLOCK);
    for (let offset = start; offset < end; offset += LEAF) {
      let lMinX = Infinity,
        lMinY = Infinity,
        lMinZ = Infinity;
      let lMaxX = -Infinity,
        lMaxY = -Infinity,
        lMaxZ = -Infinity;
      const last = Math.min(end, offset + LEAF);
      for (let i = offset; i < last; i++) {
        const vi = idxArr ? idxArr[i] : i;
        let x: number, y: number, z: number;
        if (fastPos) {
          const vi3 = vi * 3;
          x = posArr[vi3];
          y = posArr[vi3 + 1];
          z = posArr[vi3 + 2];
        } else {
          tmpVec.fromBufferAttribute(position, vi);
          x = tmpVec.x;
          y = tmpVec.y;
          z = tmpVec.z;
        }
        if (x < lMinX) lMinX = x;
        if (y < lMinY) lMinY = y;
        if (z < lMinZ) lMinZ = z;
        if (x > lMaxX) lMaxX = x;
        if (y > lMaxY) lMaxY = y;
        if (z > lMaxZ) lMaxZ = z;
      }
      lMinX -= 1e-7;
      lMinY -= 1e-7;
      lMinZ -= 1e-7;
      lMaxX += 1e-7;
      lMaxY += 1e-7;
      lMaxZ += 1e-7;
      leafOrder[leafIdx] = leafIdx;
      const lOff = leafIdx++ * 6;
      leafData[lOff] = lMinX;
      leafData[lOff + 1] = lMinY;
      leafData[lOff + 2] = lMinZ;
      leafData[lOff + 3] = lMaxX;
      leafData[lOff + 4] = lMaxY;
      leafData[lOff + 5] = lMaxZ;

      if (lMinX < bMinX) bMinX = lMinX;
      if (lMinY < bMinY) bMinY = lMinY;
      if (lMinZ < bMinZ) bMinZ = lMinZ;
      if (lMaxX > bMaxX) bMaxX = lMaxX;
      if (lMaxY > bMaxY) bMaxY = lMaxY;
      if (lMaxZ > bMaxZ) bMaxZ = lMaxZ;
    }
    const bOff = b * 6;
    boxData[bOff] = bMinX;
    boxData[bOff + 1] = bMinY;
    boxData[bOff + 2] = bMinZ;
    boxData[bOff + 3] = bMaxX;
    boxData[bOff + 4] = bMaxY;
    boxData[bOff + 5] = bMaxZ;
  }

  // Build flat depth-first preorder binary BVH over the leaves using longest-axis
  // centroid midpoint split (falling back to median index split on degenerate axes).
  const maxNodes = Math.max(1, leafCount * 2 - 1);
  const bvhBoxes = new Float32Array(maxNodes * 6);
  const bvhMeta = new Int32Array(maxNodes * 2);
  let nodeCount = 0;

  const buildNode = (start: number, end: number): number => {
    const nodeIdx = nodeCount++;
    const nOff = nodeIdx * 6;
    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity;
    let maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;
    let cMinX = Infinity,
      cMinY = Infinity,
      cMinZ = Infinity;
    let cMaxX = -Infinity,
      cMaxY = -Infinity,
      cMaxZ = -Infinity;

    for (let i = start; i < end; i++) {
      const lOff = leafOrder[i] * 6;
      const lx0 = leafData[lOff],
        ly0 = leafData[lOff + 1],
        lz0 = leafData[lOff + 2];
      const lx1 = leafData[lOff + 3],
        ly1 = leafData[lOff + 4],
        lz1 = leafData[lOff + 5];
      if (lx0 < minX) minX = lx0;
      if (ly0 < minY) minY = ly0;
      if (lz0 < minZ) minZ = lz0;
      if (lx1 > maxX) maxX = lx1;
      if (ly1 > maxY) maxY = ly1;
      if (lz1 > maxZ) maxZ = lz1;

      const cx = (lx0 + lx1) * 0.5;
      const cy = (ly0 + ly1) * 0.5;
      const cz = (lz0 + lz1) * 0.5;
      if (cx < cMinX) cMinX = cx;
      if (cy < cMinY) cMinY = cy;
      if (cz < cMinZ) cMinZ = cz;
      if (cx > cMaxX) cMaxX = cx;
      if (cy > cMaxY) cMaxY = cy;
      if (cz > cMaxZ) cMaxZ = cz;
    }

    bvhBoxes[nOff] = minX;
    bvhBoxes[nOff + 1] = minY;
    bvhBoxes[nOff + 2] = minZ;
    bvhBoxes[nOff + 3] = maxX;
    bvhBoxes[nOff + 4] = maxY;
    bvhBoxes[nOff + 5] = maxZ;

    const span = end - start;
    if (span <= 2) {
      bvhMeta[nodeIdx * 2] = start;
      bvhMeta[nodeIdx * 2 + 1] = span;
      return nodeIdx;
    }

    const ex = cMaxX - cMinX;
    const ey = cMaxY - cMinY;
    const ez = cMaxZ - cMinZ;
    let axis = 0;
    let mid = (cMinX + cMaxX) * 0.5;
    if (ey >= ex && ey >= ez) {
      axis = 1;
      mid = (cMinY + cMaxY) * 0.5;
    } else if (ez >= ex && ez >= ey) {
      axis = 2;
      mid = (cMinZ + cMaxZ) * 0.5;
    }

    let split = start;
    for (let i = start; i < end; i++) {
      const lOff = leafOrder[i] * 6 + axis;
      const c = (leafData[lOff] + leafData[lOff + 3]) * 0.5;
      if (c < mid) {
        const tmp = leafOrder[split];
        leafOrder[split] = leafOrder[i];
        leafOrder[i] = tmp;
        split++;
      }
    }
    if (split <= start || split >= end) {
      split = (start + end) >> 1;
    }

    buildNode(start, split); // always placed at nodeIdx + 1
    const rightChild = buildNode(split, end);
    bvhMeta[nodeIdx * 2] = rightChild;
    bvhMeta[nodeIdx * 2 + 1] = 0;
    return nodeIdx;
  };

  if (leafCount > 0) buildNode(0, leafCount);

  return {
    position,
    index,
    positionVersion: position.version,
    indexVersion: index?.version,
    boxData,
    bvhBoxes,
    bvhMeta,
    leafOrder,
    blockCount,
    nodeCount,
  };
}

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
    entry = buildFlatBounds(position, index, count);
    blocks.set(geo, entry);
  }

  const ox = localRay.origin.x;
  const oy = localRay.origin.y;
  const oz = localRay.origin.z;
  const dx = localRay.direction.x;
  const dy = localRay.direction.y;
  const dz = localRay.direction.z;
  const invDx = 1 / dx;
  const invDy = 1 / dy;
  const invDz = 1 / dz;
  const { boxData, bvhBoxes, bvhMeta, leafOrder, blockCount, nodeCount } = entry;

  if (heightOnly) {
    // Ground settlement consumes only the closest world height. Since localRay.direction
    // is unit length and matrixWorld is affine, world distance scales linearly with local t.
    if (nodeCount === 0) return Infinity;
    const me = obj.matrixWorld.elements;
    const wdx = me[0] * dx + me[4] * dy + me[8] * dz;
    const wdy = me[1] * dx + me[5] * dy + me[9] * dz;
    const wdz = me[2] * dx + me[6] * dy + me[10] * dz;
    const worldPerLocal = Math.sqrt(wdx * wdx + wdy * wdy + wdz * wdz);
    if (worldPerLocal <= 1e-12) return Infinity;
    const invWorldPerLocal = 1 / worldPerLocal;
    const minLocalT = raycaster.near * invWorldPerLocal;
    let maxLocalT = raycaster.far * invWorldPerLocal;
    let bestLocalT = Infinity;
    let face = -1;

    const side = obj.material.side;
    const backfaceCulling = side !== THREE.DoubleSide;
    const flipWinding = side === THREE.BackSide;
    const posArr = position.array as Float32Array;
    const idxArr = index ? (index.array as Uint16Array | Uint32Array) : null;
    const fastPos =
      !(position as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute &&
      position.itemSize === 3 &&
      posArr instanceof Float32Array;

    let sp = 1;
    bvhStack[0] = 0;
    while (sp > 0) {
      const nodeIdx = bvhStack[--sp];
      if (!rayHitsFlatBox(ox, oy, oz, invDx, invDy, invDz, bvhBoxes, nodeIdx * 6, maxLocalT)) {
        continue;
      }
      const mOff = nodeIdx * 2;
      const metaA = bvhMeta[mOff];
      const metaB = bvhMeta[mOff + 1];
      if (metaB === 0) {
        // Internal node: push right child then left child (nodeIdx + 1) to visit left first.
        bvhStack[sp++] = metaA;
        bvhStack[sp++] = nodeIdx + 1;
        continue;
      }
      const leafEnd = metaA + metaB;
      for (let li = metaA; li < leafEnd; li++) {
        const k = leafOrder[li];
        const start = k * LEAF;
        const end = Math.min(count, start + LEAF);
        for (let j = start; j < end; j += 3) {
          const i0 = idxArr ? idxArr[j] : j;
          const i1 = idxArr ? idxArr[j + 1] : j + 1;
          const i2 = idxArr ? idxArr[j + 2] : j + 2;

          let ax: number, ay: number, az: number;
          let bx: number, by: number, bz: number;
          let cx: number, cy: number, cz: number;
          if (fastPos) {
            const p0 = i0 * 3;
            ax = posArr[p0];
            ay = posArr[p0 + 1];
            az = posArr[p0 + 2];
            if (flipWinding) {
              const p1 = i2 * 3;
              const p2 = i1 * 3;
              bx = posArr[p1];
              by = posArr[p1 + 1];
              bz = posArr[p1 + 2];
              cx = posArr[p2];
              cy = posArr[p2 + 1];
              cz = posArr[p2 + 2];
            } else {
              const p1 = i1 * 3;
              const p2 = i2 * 3;
              bx = posArr[p1];
              by = posArr[p1 + 1];
              bz = posArr[p1 + 2];
              cx = posArr[p2];
              cy = posArr[p2 + 1];
              cz = posArr[p2 + 2];
            }
          } else {
            tmpVec.fromBufferAttribute(position, i0);
            ax = tmpVec.x;
            ay = tmpVec.y;
            az = tmpVec.z;
            tmpVec.fromBufferAttribute(position, flipWinding ? i2 : i1);
            bx = tmpVec.x;
            by = tmpVec.y;
            bz = tmpVec.z;
            tmpVec.fromBufferAttribute(position, flipWinding ? i1 : i2);
            cx = tmpVec.x;
            cy = tmpVec.y;
            cz = tmpVec.z;
          }

          // Inline Möller–Trumbore with edge/normal parity matching Three's Ray.intersectTriangle.
          const e1x = bx - ax,
            e1y = by - ay,
            e1z = bz - az;
          const e2x = cx - ax,
            e2y = cy - ay,
            e2z = cz - az;
          const nx = e1y * e2z - e1z * e2y;
          const ny = e1z * e2x - e1x * e2z;
          const nz = e1x * e2y - e1y * e2x;
          let dDotN = dx * nx + dy * ny + dz * nz;
          let sign = 1;
          if (dDotN > 0) {
            if (backfaceCulling) continue;
            sign = 1;
          } else if (dDotN < 0) {
            sign = -1;
            dDotN = -dDotN;
          } else {
            continue;
          }

          const diffX = ox - ax,
            diffY = oy - ay,
            diffZ = oz - az;
          const ce2x = diffY * e2z - diffZ * e2y;
          const ce2y = diffZ * e2x - diffX * e2z;
          const ce2z = diffX * e2y - diffY * e2x;
          const q1 = sign * (dx * ce2x + dy * ce2y + dz * ce2z);
          if (q1 < 0) continue;

          const e1dx = e1y * diffZ - e1z * diffY;
          const e1dy = e1z * diffX - e1x * diffZ;
          const e1dz = e1x * diffY - e1y * diffX;
          const q2 = sign * (dx * e1dx + dy * e1dy + dz * e1dz);
          if (q2 < 0 || q1 + q2 > dDotN) continue;

          const qdN = -sign * (diffX * nx + diffY * ny + diffZ * nz);
          if (qdN < 0) continue;

          const t = qdN / dDotN;
          if (
            t >= minLocalT &&
            t <= maxLocalT &&
            (t < bestLocalT || (t === bestLocalT && j < face))
          ) {
            bestLocalT = t;
            maxLocalT = t;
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
    return bestLocalT === Infinity ? Infinity : bestLocalT * worldPerLocal;
  }

  // Only the synchronous built-in Mesh raycast runs with a restricted range.
  // It preserves material sidedness, face indices, normals and world distances.
  const originalCount = range.count;
  const me = obj.matrixWorld.elements;
  const wdx = me[0] * dx + me[4] * dy + me[8] * dz;
  const wdy = me[1] * dx + me[5] * dy + me[9] * dz;
  const wdz = me[2] * dx + me[6] * dy + me[10] * dz;
  const worldPerLocal = Math.sqrt(wdx * wdx + wdy * wdy + wdz * wdz);
  const maxLocalT = worldPerLocal > 1e-12 ? raycaster.far / worldPerLocal : Infinity;
  try {
    for (let i = 0; i < blockCount; i++) {
      if (!rayHitsFlatBox(ox, oy, oz, invDx, invDy, invDz, boxData, i * 6, maxLocalT)) continue;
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
