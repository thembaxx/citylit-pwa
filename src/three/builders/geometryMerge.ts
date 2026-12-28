import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * mergeGeometries only succeeds when every input carries the same attribute
 * set. The tube helpers emit position/normal/index and no UVs, so a mapped
 * material would otherwise abort the whole merge and leave duplicate parts
 * behind. A zero-filled UV layer keeps the merge deterministic; the sampled
 * texel is simply the map's top-left corner, which is invisible for the small
 * rounded fittings that go through this path.
 */
function ensureUvAttribute(geo: THREE.BufferGeometry): void {
  if (geo.attributes.uv) return;
  const vertices = geo.attributes.position.count;
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(vertices * 2), 2));
}

/**
 * Collapse a group's plain-coloured child meshes into one mesh per material.
 * Lets builders add fine architectural detail without paying a draw call per part.
 */
export function mergeByMaterial(g: THREE.Group, roundedBoxSegments?: number): THREE.Group {
  g.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  for (const child of [...g.children]) {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) continue;
    const mat = child.material as THREE.Material & { vertexColors?: boolean };
    if (mat.vertexColors) continue;
    const list = buckets.get(mat) ?? [];
    list.push(child);
    buckets.set(mat, list);
  }
  buckets.forEach((meshes, mat) => {
    if (meshes.length < 2) return;
    const stdMat = mat as THREE.MeshStandardMaterial;
    const usesMaps = Boolean(
      stdMat.map || stdMat.bumpMap || stdMat.roughnessMap || stdMat.normalMap || stdMat.emissiveMap
    );
    let hasAllUv = true;
    for (let i = 0; i < meshes.length; i++) {
      if (!meshes[i].geometry.attributes.uv) {
        hasAllUv = false;
        break;
      }
    }
    const dropUv = !hasAllUv && !usesMaps;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of meshes) {
      const src = m.geometry;
      const params = (
        src as THREE.BufferGeometry & {
          parameters?: { width?: number; height?: number; depth?: number; radius?: number };
        }
      ).parameters;
      const geo =
        roundedBoxSegments !== undefined &&
        src.type === 'RoundedBoxGeometry' &&
        params?.width !== undefined &&
        params.height !== undefined &&
        params.depth !== undefined
          ? new RoundedBoxGeometry(
              params.width,
              params.height,
              params.depth,
              roundedBoxSegments,
              params.radius
            )
          : src.index
            ? src.toNonIndexed()
            : src.clone();
      if (dropUv) geo.deleteAttribute('uv');
      else if (usesMaps) ensureUvAttribute(geo);
      geo.deleteAttribute('uv1');
      geo.deleteAttribute('uv2');
      m.updateMatrix();
      geo.applyMatrix4(m.matrix);
      geos.push(geo);
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach((geo) => geo.dispose());
    if (!merged) return; // keep the originals if the attribute sets disagree
    meshes.forEach((m) => m.removeFromParent());
    merged.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(merged, mat);
    // Static merged geometry keeps its identity transform; skip matrix updates.
    mergedMesh.matrixAutoUpdate = false;
    g.add(mergedMesh);
  });
  return g;
}

/**
 * Merge plain meshes from nested groups into the supplied group's local space.
 * Useful for repeated assemblies whose parts have already been grouped by instance.
 */
export function mergeDescendantMeshesByMaterial(root: THREE.Group): THREE.Group {
  root.updateMatrixWorld(true);
  const inverseRoot = root.matrixWorld.clone().invert();
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) return;
    const mat = child.material as THREE.Material & { vertexColors?: boolean };
    if (mat.vertexColors) return;
    const list = buckets.get(mat) ?? [];
    list.push(child);
    buckets.set(mat, list);
  });

  const relMatrix = new THREE.Matrix4();
  buckets.forEach((meshes, mat) => {
    if (meshes.length < 2) return;
    const stdMat = mat as THREE.MeshStandardMaterial;
    const usesMaps = Boolean(
      stdMat.map || stdMat.bumpMap || stdMat.roughnessMap || stdMat.normalMap || stdMat.emissiveMap
    );
    const geos: THREE.BufferGeometry[] = [];
    for (const mesh of meshes) {
      const src = mesh.geometry;
      const geo = src.index ? src.toNonIndexed() : src.clone();
      if (!usesMaps) geo.deleteAttribute('uv');
      else ensureUvAttribute(geo);
      geo.deleteAttribute('uv1');
      geo.deleteAttribute('uv2');
      relMatrix.copy(inverseRoot).multiply(mesh.matrixWorld);
      geo.applyMatrix4(relMatrix);
      geos.push(geo);
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach((geo) => geo.dispose());
    if (!merged) return;
    meshes.forEach((mesh) => mesh.removeFromParent());
    merged.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.matrixAutoUpdate = false;
    root.add(mergedMesh);
  });
  return root;
}
