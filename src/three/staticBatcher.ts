import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { classifyPropScaleGroup } from './propScaleGroups';

export interface StaticBatchReport {
  mergedDrawCalls: number;
  sourceMeshes: number;
  mergedBuckets: number;
}

interface ObjectSnapshot {
  obj: THREE.Object3D;
  px: number;
  py: number;
  pz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  sx: number;
  sy: number;
  sz: number;
  visible: boolean;
  material: THREE.Material | THREE.Material[] | undefined;
}

const DYNAMIC_USER_DATA_FLAGS = [
  'animate',
  'tick',
  'anchored',
  'noBatch',
  'standGeometry',
  'noDissolve',
  'keepSeparate',
  'isVehicle',
  'dynamic',
  'interactive',
  'coastalTideIndicator',
  'coastalSurfSpray',
  'groundTarget',
] as const;

const DYNAMIC_ROOT_LIST_KEYS = [
  'wildlifeGroups',
  'eggGroups',
  'scaleReferences',
  'standRoots',
] as const;

const PROBE_TIMES = [0, 1.37, 3.81, 9.19] as const;

function hasDynamicFlag(obj: THREE.Object3D): boolean {
  const ud = obj.userData;
  if (!ud) return false;
  for (let i = 0; i < DYNAMIC_USER_DATA_FLAGS.length; i++) {
    if (ud[DYNAMIC_USER_DATA_FLAGS[i]]) return true;
  }
  return false;
}

function isMaterialBatchSafe(mat: THREE.Material): boolean {
  const std = mat as THREE.MeshStandardMaterial & {
    vertexColors?: boolean;
    onBeforeCompile?: unknown;
  };
  if (std.transparent || std.opacity < 1) return false;
  if (mat.userData?.noBatch || mat.userData?.wind || mat.userData?.seasonalSpecies) return false;
  if (typeof mat.customProgramCacheKey === 'function') {
    const key = mat.customProgramCacheKey();
    if (
      key &&
      key !== THREE.Material.prototype.customProgramCacheKey() &&
      (key.includes('wind') || key.includes('water') || key.includes('cascade'))
    ) {
      return false;
    }
  }
  return true;
}

function snapshotTree(root: THREE.Object3D): ObjectSnapshot[] {
  const out: ObjectSnapshot[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    out.push({
      obj,
      px: obj.position.x,
      py: obj.position.y,
      pz: obj.position.z,
      qx: obj.quaternion.x,
      qy: obj.quaternion.y,
      qz: obj.quaternion.z,
      qw: obj.quaternion.w,
      sx: obj.scale.x,
      sy: obj.scale.y,
      sz: obj.scale.z,
      visible: obj.visible,
      material: mesh.isMesh ? mesh.material : undefined,
    });
  });
  return out;
}

function markSubtree(node: THREE.Object3D, set: Set<THREE.Object3D>): void {
  if (set.has(node)) return;
  node.traverse((child) => {
    set.add(child);
  });
}

function collectAnimatedObjects(root: THREE.Group): {
  dynamic: Set<THREE.Object3D>;
  materialSwaps: Set<THREE.Object3D>;
} {
  const dynamic = new Set<THREE.Object3D>();
  const materialSwaps = new Set<THREE.Object3D>();
  for (let i = 0; i < DYNAMIC_ROOT_LIST_KEYS.length; i++) {
    const list = root.userData?.[DYNAMIC_ROOT_LIST_KEYS[i]] as THREE.Object3D[] | undefined;
    if (!Array.isArray(list)) continue;
    for (let j = 0; j < list.length; j++) {
      const item = list[j];
      if (item && typeof item.traverse === 'function') markSubtree(item, dynamic);
    }
  }

  const tick = root.userData?.tick as ((t: number, dt?: number) => void) | undefined;
  if (typeof tick !== 'function') return { dynamic, materialSwaps };

  const snaps = snapshotTree(root);
  const eps = 1e-6;
  for (let p = 0; p < PROBE_TIMES.length; p++) {
    try {
      tick(PROBE_TIMES[p], 0);
    } catch {
      // If a builder tick rejects probe arguments, fall back conservatively by skipping batching.
      markSubtree(root, dynamic);
      break;
    }
    for (let i = 0; i < snaps.length; i++) {
      const s = snaps[i];
      const obj = s.obj;
      if (obj === root) continue;
      const mesh = obj as THREE.Mesh;
      const matChanged = mesh.isMesh && mesh.material !== s.material;
      if (matChanged) materialSwaps.add(obj);
      if (dynamic.has(obj)) continue;
      const changed =
        matChanged ||
        Math.abs(obj.position.x - s.px) > eps ||
        Math.abs(obj.position.y - s.py) > eps ||
        Math.abs(obj.position.z - s.pz) > eps ||
        Math.abs(obj.quaternion.x - s.qx) > eps ||
        Math.abs(obj.quaternion.y - s.qy) > eps ||
        Math.abs(obj.quaternion.z - s.qz) > eps ||
        Math.abs(obj.quaternion.w - s.qw) > eps ||
        Math.abs(obj.scale.x - s.sx) > eps ||
        Math.abs(obj.scale.y - s.sy) > eps ||
        Math.abs(obj.scale.z - s.sz) > eps ||
        obj.visible !== s.visible;
      if (changed) markSubtree(obj, dynamic);
    }
  }

  // Restore exact initial transforms, visibility, and materials.
  for (let i = 0; i < snaps.length; i++) {
    const s = snaps[i];
    const obj = s.obj;
    obj.position.set(s.px, s.py, s.pz);
    obj.quaternion.set(s.qx, s.qy, s.qz, s.qw);
    obj.scale.set(s.sx, s.sy, s.sz);
    obj.visible = s.visible;
    if ((obj as THREE.Mesh).isMesh && s.material !== undefined) {
      (obj as THREE.Mesh).material = s.material;
    }
    if (!obj.matrixAutoUpdate) obj.updateMatrix();
  }
  root.updateMatrixWorld(true);
  return { dynamic, materialSwaps };
}

function flipGeometryWinding(geo: THREE.BufferGeometry): void {
  const index = geo.index;
  if (index) {
    const arr = index.array as Uint16Array | Uint32Array;
    for (let i = 0; i + 2 < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    index.needsUpdate = true;
    return;
  }
  const attrs = Object.values(geo.attributes);
  const count = geo.attributes.position.count;
  for (let a = 0; a < attrs.length; a++) {
    const attr = attrs[a];
    if (!(attr instanceof THREE.BufferAttribute)) continue;
    const itemSize = attr.itemSize;
    const arr = attr.array as Float32Array;
    for (let i = 0; i + 2 < count; i += 3) {
      const i1 = (i + 1) * itemSize;
      const i2 = (i + 2) * itemSize;
      for (let k = 0; k < itemSize; k++) {
        const tmp = arr[i1 + k];
        arr[i1 + k] = arr[i2 + k];
        arr[i2 + k] = tmp;
      }
    }
    attr.needsUpdate = true;
  }
}

interface BatchBucket {
  mat: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
  layersMask: number;
  noGroundHit: boolean;
  noShadow: boolean;
  cannotReceiveAO: boolean;
  openShellAllowed: boolean;
  meshes: THREE.Mesh[];
}

/**
 * Post-build static draw-call batcher.
 *
 * Runs AFTER grounding settlement, surface baking, contact-shadow stamping,
 * and shadow-flag assignment so visual output is bit-for-bit identical while
 * collapsing static opaque meshes that share identical material and render
 * state into indexed BufferGeometries in the landmark root's local space.
 *
 * Animated meshes are protected via both userData flags and a multi-time
 * transform/visibility/material probe against `root.userData.tick`.
 */
export function batchStaticMeshes(root: THREE.Group): StaticBatchReport {
  root.updateMatrixWorld(true);
  const { dynamic, materialSwaps: dynamicMaterialSwaps } = collectAnimatedObjects(root);
  const inverseRoot = root.matrixWorld.clone().invert();
  const buckets = new Map<string, BatchBucket>();

  const walk = (obj: THREE.Object3D, ancestorBlocked: boolean): void => {
    const blocked =
      ancestorBlocked ||
      (obj !== root &&
        (dynamic.has(obj) ||
          hasDynamicFlag(obj) ||
          (obj as THREE.LOD).isLOD === true ||
          classifyPropScaleGroup(obj) !== null));
    if (!obj.visible) return;
    if (
      (obj as THREE.InstancedMesh).isInstancedMesh ||
      (obj as THREE.SkinnedMesh).isSkinnedMesh ||
      (obj as THREE.LOD).isLOD === true
    ) {
      return;
    }
    if ((obj as THREE.Mesh).isMesh && !blocked) {
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material;
      const geo = mesh.geometry;
      if (
        !Array.isArray(mat) &&
        geo &&
        geo.attributes.position &&
        geo.attributes.normal &&
        geo.attributes.position.count > 0 &&
        !geo.morphAttributes?.position?.length &&
        !geo.attributes.skinIndex &&
        isMaterialBatchSafe(mat)
      ) {
        const stdMat = mat as THREE.MeshStandardMaterial;
        const usesMaps = Boolean(
          stdMat.map ||
          stdMat.bumpMap ||
          stdMat.roughnessMap ||
          stdMat.normalMap ||
          stdMat.emissiveMap
        );
        const hasColor = Boolean(geo.attributes.color);
        const hasUv = Boolean(geo.attributes.uv);
        const noGroundHit = Boolean(mesh.userData?.noGroundHit);
        const noShadow = Boolean(mesh.userData?.noShadow);
        const cannotReceiveAO = Boolean(mesh.userData?.cannotReceiveAO);
        const openShellAllowed = Boolean(mesh.userData?.openShellAllowed);
        const key = [
          mat.uuid,
          mesh.castShadow ? 1 : 0,
          mesh.receiveShadow ? 1 : 0,
          mesh.renderOrder,
          mesh.layers.mask,
          hasColor ? 1 : 0,
          usesMaps || hasUv ? 1 : 0,
          noGroundHit ? 1 : 0,
          noShadow ? 1 : 0,
          cannotReceiveAO ? 1 : 0,
          openShellAllowed ? 1 : 0,
        ].join('|');
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            mat,
            castShadow: mesh.castShadow,
            receiveShadow: mesh.receiveShadow,
            renderOrder: mesh.renderOrder,
            layersMask: mesh.layers.mask,
            noGroundHit,
            noShadow,
            cannotReceiveAO,
            openShellAllowed,
            meshes: [],
          };
          buckets.set(key, bucket);
        }
        bucket.meshes.push(mesh);
      }
    }
    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      walk(children[i], blocked);
    }
  };

  walk(root, false);

  const relMatrix = new THREE.Matrix4();
  let sourceMeshes = 0;
  let mergedBuckets = 0;

  buckets.forEach((bucket) => {
    const meshes = bucket.meshes;
    if (meshes.length < 2) return;

    const stdMat = bucket.mat as THREE.MeshStandardMaterial;
    const usesMaps = Boolean(
      stdMat.map || stdMat.bumpMap || stdMat.roughnessMap || stdMat.normalMap || stdMat.emissiveMap
    );

    let allIndexed = true;
    let hasUint32 = false;
    let totalVerts = 0;
    for (let i = 0; i < meshes.length; i++) {
      const geo = meshes[i].geometry;
      if (!geo.index) {
        allIndexed = false;
      } else if (geo.index.array instanceof Uint32Array) {
        hasUint32 = true;
      }
      totalVerts += geo.attributes.position.count;
    }

    const promote32 = allIndexed && (hasUint32 || totalVerts > 65535);
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i];
      const src = mesh.geometry;
      const geo =
        !allIndexed && src.index ? src.toNonIndexed() : new THREE.BufferGeometry().copy(src);
      if (promote32 && geo.index && !(geo.index.array instanceof Uint32Array)) {
        geo.setIndex(new THREE.BufferAttribute(new Uint32Array(geo.index.array), 1));
      }
      if (usesMaps && !geo.attributes.uv) {
        const pos = geo.attributes.position;
        const count = pos.count;
        const uvArr = new Float32Array(count * 2);
        for (let k = 0; k < count; k++) {
          uvArr[k * 2] = pos.getX(k) * 2.0 + pos.getZ(k) * 0.5;
          uvArr[k * 2 + 1] = pos.getY(k) * 2.0 + pos.getZ(k) * 0.5;
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      } else if (!usesMaps) {
        geo.deleteAttribute('uv');
      }
      geo.deleteAttribute('uv1');
      geo.deleteAttribute('uv2');

      relMatrix.copy(inverseRoot).multiply(mesh.matrixWorld);
      geo.applyMatrix4(relMatrix);
      if (relMatrix.determinant() < 0) flipGeometryWinding(geo);
      geos.push(geo);
    }

    const commonAttrs = new Set(Object.keys(geos[0].attributes));
    for (let i = 1; i < geos.length; i++) {
      const attrs = geos[i].attributes;
      for (const name of [...commonAttrs]) {
        if (!attrs[name]) commonAttrs.delete(name);
      }
    }
    for (let i = 0; i < geos.length; i++) {
      const attrs = geos[i].attributes;
      for (const name of Object.keys(attrs)) {
        if (!commonAttrs.has(name)) geos[i].deleteAttribute(name);
      }
    }

    const merged = mergeGeometries(geos, false);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (!merged) return;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    merged.userData.surfaceBaked = true;
    merged.userData.staticBatch = true;

    const mergedMesh = new THREE.Mesh(merged, bucket.mat);
    mergedMesh.name = 'static_batch';
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.renderOrder = bucket.renderOrder;
    mergedMesh.layers.mask = bucket.layersMask;
    mergedMesh.matrixAutoUpdate = false;
    mergedMesh.userData.staticBatch = true;
    if (bucket.noGroundHit) mergedMesh.userData.noGroundHit = true;
    if (bucket.noShadow) mergedMesh.userData.noShadow = true;
    if (bucket.cannotReceiveAO) mergedMesh.userData.cannotReceiveAO = true;
    if (bucket.openShellAllowed) mergedMesh.userData.openShellAllowed = true;

    for (let i = 0; i < meshes.length; i++) meshes[i].removeFromParent();
    root.add(mergedMesh);
    sourceMeshes += meshes.length;
    mergedBuckets++;
  });

  // Second pass: automatically instance repeated dynamic/animated meshes
  // (e.g. animal herds, penguin colonies, fleets of yachts, vehicle parts)
  // that share identical geometry and material. Invisible Object3D proxies
  // stay in the original parent slots so every animation closure and prop-scale
  // calibration target keeps working untouched.
  interface DynamicInstanceBucket {
    geo: THREE.BufferGeometry;
    mat: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    layersMask: number;
    meshes: THREE.Mesh[];
  }
  const instBuckets = new Map<string, DynamicInstanceBucket>();
  const walkInst = (obj: THREE.Object3D, ancestorNoInst: boolean): void => {
    const ud = obj.userData;
    const noInst =
      ancestorNoInst ||
      (obj !== root &&
        Boolean(
          ud?.standGeometry ||
          ud?.noDissolve ||
          ud?.noBatch ||
          ud?.keepSeparate ||
          ud?.coastalTideIndicator ||
          ud?.coastalSurfSpray ||
          (obj as THREE.LOD).isLOD === true
        ));
    if (
      (obj as THREE.InstancedMesh).isInstancedMesh ||
      (obj as THREE.SkinnedMesh).isSkinnedMesh ||
      (obj as THREE.LOD).isLOD === true
    ) {
      return;
    }
    if ((obj as THREE.Mesh).isMesh && !noInst && obj.name !== 'static_batch') {
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material;
      const geo = mesh.geometry;
      if (
        !Array.isArray(mat) &&
        geo &&
        geo.attributes.position &&
        geo.attributes.position.count > 0 &&
        !(mat as THREE.MeshStandardMaterial).transparent &&
        ((mat as THREE.MeshStandardMaterial).opacity ?? 1) >= 1 &&
        !mat.userData?.noBatch &&
        !mat.userData?.seasonalSpecies &&
        !mesh.userData?.staticBatch &&
        !dynamicMaterialSwaps.has(mesh)
      ) {
        const detSign = mesh.matrixWorld.determinant() < 0 ? 1 : 0;
        const key = [
          geo.uuid,
          mat.uuid,
          mesh.castShadow ? 1 : 0,
          mesh.receiveShadow ? 1 : 0,
          mesh.renderOrder,
          mesh.layers.mask,
          detSign,
        ].join('|');
        let bucket = instBuckets.get(key);
        if (!bucket) {
          bucket = {
            geo,
            mat,
            castShadow: mesh.castShadow,
            receiveShadow: mesh.receiveShadow,
            renderOrder: mesh.renderOrder,
            layersMask: mesh.layers.mask,
            meshes: [],
          };
          instBuckets.set(key, bucket);
        }
        bucket.meshes.push(mesh);
      }
    }
    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      walkInst(children[i], noInst);
    }
  };

  walkInst(root, false);

  const syncedInstances: Array<{ inst: THREE.InstancedMesh; proxies: THREE.Object3D[] }> = [];
  instBuckets.forEach((bucket) => {
    const meshes = bucket.meshes;
    if (meshes.length < 2) return;
    const count = meshes.length;
    const inst = new THREE.InstancedMesh(bucket.geo, bucket.mat, count);
    inst.name = 'auto_instanced';
    inst.castShadow = bucket.castShadow;
    inst.receiveShadow = bucket.receiveShadow;
    inst.renderOrder = bucket.renderOrder;
    inst.layers.mask = bucket.layersMask;
    inst.frustumCulled = false;
    inst.userData.autoInstanced = true;
    inst.userData.instanceAoBaked = true;
    inst.userData.noSurfaceBake = true;

    const proxies: THREE.Object3D[] = new Array(count);
    for (let i = 0; i < count; i++) {
      const m = meshes[i];
      const proxy = new THREE.Object3D();
      proxy.name = m.name;
      proxy.position.copy(m.position);
      proxy.quaternion.copy(m.quaternion);
      proxy.scale.copy(m.scale);
      proxy.visible = m.visible;
      proxy.matrixAutoUpdate = m.matrixAutoUpdate;
      proxy.matrix.copy(m.matrix);
      proxy.userData = { ...m.userData };
      // Move any nested children onto the proxy so hierarchy stays intact.
      if (m.children.length > 0) {
        const kids = [...m.children];
        for (let k = 0; k < kids.length; k++) proxy.add(kids[k]);
      }
      const parent = m.parent;
      if (parent) {
        const idx = parent.children.indexOf(m);
        if (idx >= 0) {
          parent.children[idx] = proxy;
          proxy.parent = parent;
          m.parent = null;
        } else {
          parent.remove(m);
          parent.add(proxy);
        }
      }
      proxies[i] = proxy;
    }

    root.add(inst);
    syncedInstances.push({ inst, proxies });
    sourceMeshes += count;
    mergedBuckets++;
  });

  if (syncedInstances.length > 0) {
    const syncInvRoot = new THREE.Matrix4();
    const syncMat = new THREE.Matrix4();
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const isTreeVisible = (node: THREE.Object3D): boolean => {
      for (let p: THREE.Object3D | null = node; p && p !== root; p = p.parent) {
        if (!p.visible) return false;
      }
      return true;
    };
    const syncAll = (): void => {
      root.updateMatrixWorld(true);
      syncInvRoot.copy(root.matrixWorld).invert();
      for (let b = 0; b < syncedInstances.length; b++) {
        const { inst, proxies } = syncedInstances[b];
        for (let i = 0; i < proxies.length; i++) {
          const proxy = proxies[i];
          if (!isTreeVisible(proxy)) {
            inst.setMatrixAt(i, zeroMat);
          } else {
            syncMat.multiplyMatrices(syncInvRoot, proxy.matrixWorld);
            inst.setMatrixAt(i, syncMat);
          }
        }
        inst.instanceMatrix.needsUpdate = true;
      }
    };
    syncAll();
    const origTick = root.userData?.tick as ((t: number, dt?: number) => void) | undefined;
    if (typeof origTick === 'function') {
      root.userData.tick = (t: number, dt?: number) => {
        origTick(t, dt);
        syncAll();
      };
    }
  }

  return {
    mergedDrawCalls: sourceMeshes - mergedBuckets,
    sourceMeshes,
    mergedBuckets,
  };
}
