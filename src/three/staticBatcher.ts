import type { LandmarkGeometry } from './landmarkGeometry.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyMicroDetail, microDetailEnabled, type MicroDetailOptions } from './detailPass';
import { classifyPropScaleGroup } from './propScaleGroups';

export interface StaticBatchReport {
  mergedDrawCalls: number;
  sourceMeshes: number;
  mergedBuckets: number;
  megaBatchedDrawCalls: number;
  autoInstancedDrawCalls: number;
  colorInstancedDrawCalls: number;
  dedupedGeometries: number;
}

let megaBatchEnabledFlag = true;

/** Disable GLSL per-vertex PBR mega-batching on backends without onBeforeCompile (WebGPU). */
export function setMegaBatchEnabled(enabled: boolean): void {
  megaBatchEnabledFlag = enabled;
}

export function megaBatchEnabled(): boolean {
  return megaBatchEnabledFlag && microDetailEnabled();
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
  'animatedProp',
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

function getExplicitProgramCacheKey(mat: THREE.Material): string {
  const fn = mat.customProgramCacheKey;
  if (typeof fn !== 'function') return '';
  if (
    fn === THREE.Material.prototype.customProgramCacheKey ||
    (fn as { isCitylitProtoCacheKey?: boolean }).isCitylitProtoCacheKey === true
  ) {
    return '';
  }
  return fn.call(mat) || '';
}

function textureSignature(tex: THREE.Texture | null | undefined): string {
  if (!tex) return '';
  return [
    tex.uuid,
    tex.wrapS,
    tex.wrapT,
    tex.repeat.x.toFixed(4),
    tex.repeat.y.toFixed(4),
    tex.offset.x.toFixed(4),
    tex.offset.y.toFixed(4),
    tex.rotation.toFixed(4),
    tex.colorSpace,
  ].join(',');
}

function materialSignature(mat: THREE.Material, includeColor: boolean): string {
  const std = mat as THREE.MeshPhysicalMaterial;
  const ud = mat.userData;
  const parts: string[] = [
    mat.type,
    String(mat.side),
    mat.transparent ? '1' : '0',
    mat.opacity.toFixed(4),
    mat.alphaTest.toFixed(4),
    mat.depthWrite ? '1' : '0',
    mat.depthTest ? '1' : '0',
    String(mat.blending),
    std.vertexColors ? '1' : '0',
    std.flatShading ? '1' : '0',
    getExplicitProgramCacheKey(mat),
    ud?.microDetail ? '1' : '0',
    ud?.naturalSurface ? '1' : '0',
    ud?.puddleWet ? '1' : '0',
    ud?.noDissolve ? '1' : '0',
    ud?.surfaceBakeClone ? '1' : '0',
  ];
  const anyMat = std as THREE.MeshPhysicalMaterial & {
    isMeshBasicMaterial?: boolean;
    isMeshPhongMaterial?: boolean;
  };
  if (std.isMeshStandardMaterial || anyMat.isMeshBasicMaterial || anyMat.isMeshPhongMaterial) {
    if (includeColor && std.color) parts.push(std.color.getHexString());
    parts.push(
      textureSignature(std.map),
      textureSignature(std.alphaMap),
      std.envMapIntensity !== undefined ? std.envMapIntensity.toFixed(3) : ''
    );
  } else {
    // Unknown / custom shader materials stay keyed by uuid so uniforms never collide.
    parts.push(mat.uuid);
  }
  if (std.isMeshStandardMaterial) {
    parts.push(
      std.roughness.toFixed(4),
      std.metalness.toFixed(4),
      std.emissive ? std.emissive.getHexString() : '',
      std.emissiveIntensity.toFixed(4),
      std.bumpScale !== undefined ? std.bumpScale.toFixed(4) : '',
      std.normalScale ? `${std.normalScale.x.toFixed(3)},${std.normalScale.y.toFixed(3)}` : '',
      textureSignature(std.bumpMap),
      textureSignature(std.roughnessMap),
      textureSignature(std.metalnessMap),
      textureSignature(std.normalMap),
      textureSignature(std.emissiveMap)
    );
    if (ud?.microDetailOptions) {
      const o = ud.microDetailOptions as MicroDetailOptions;
      parts.push(`${o.scale ?? 3.4},${o.albedo ?? 0.34},${o.roughness ?? 0.5},${o.bump ?? 0.16}`);
    }
  }
  if ((std as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
    parts.push(
      std.clearcoat.toFixed(4),
      std.clearcoatRoughness.toFixed(4),
      std.ior.toFixed(3),
      std.reflectivity.toFixed(3),
      std.transmission.toFixed(3),
      std.sheen.toFixed(3),
      std.anisotropy.toFixed(3),
      std.anisotropyRotation.toFixed(3)
    );
  }
  return parts.join(';');
}

function isMaterialBatchSafe(mat: THREE.Material): boolean {
  const std = mat as THREE.MeshStandardMaterial;
  if (std.transparent || std.opacity < 1) return false;
  if (mat.userData?.noBatch || mat.userData?.wind || mat.userData?.seasonalSpecies) return false;
  const key = getExplicitProgramCacheKey(mat);
  if (key && (key.includes('wind') || key.includes('water') || key.includes('cascade'))) {
    return false;
  }
  return true;
}

function isMegaBatchEligible(mat: THREE.Material): mat is THREE.MeshStandardMaterial {
  if (!megaBatchEnabled()) return false;
  const std = mat as THREE.MeshStandardMaterial;
  if (!std.isMeshStandardMaterial) return false;
  if ((std as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return false;
  if (std.transparent || std.opacity < 1 || std.alphaTest > 0) return false;
  if (std.wireframe || std.flatShading) return false;
  if (std.emissive && std.emissiveIntensity > 0) {
    if (std.emissive.r > 1e-4 || std.emissive.g > 1e-4 || std.emissive.b > 1e-4) return false;
  }
  if (std.map || std.alphaMap || std.normalMap || std.emissiveMap || std.metalnessMap) return false;
  const ud = mat.userData;
  if (ud?.noBatch || ud?.wind || ud?.seasonalSpecies || ud?.puddleWet || ud?.noDissolve) {
    return false;
  }
  if (ud?.megaBatch || ud?.water || ud?.lights) return false;
  const key = getExplicitProgramCacheKey(mat);
  // Only plain or micro-detail-patched standard materials enter the shared PBR mega-batch.
  if (key && key !== 'microDetailTex') return false;
  return true;
}

function isTransparentInstancable(mat: THREE.Material, mesh: THREE.Mesh): boolean {
  const m = mat as THREE.MeshBasicMaterial;
  if (mesh.userData?.vehicleLightEffect || mesh.userData?.instancedGlass) return true;
  return Boolean(
    m.transparent &&
    !m.depthWrite &&
    m.blending === THREE.AdditiveBlending &&
    !m.userData?.noBatch &&
    !m.userData?.seasonalSpecies
  );
}

interface TreeSnapshot {
  objs: THREE.Object3D[];
  transforms: Float64Array; // 10 doubles per object: px,py,pz,qx,qy,qz,qw,sx,sy,sz
  visible: Uint8Array;
  materials: Array<THREE.Material | THREE.Material[] | undefined>;
}

function snapshotTree(root: THREE.Object3D): TreeSnapshot {
  const objs: THREE.Object3D[] = [];
  root.traverse((obj) => objs.push(obj));
  const n = objs.length;
  const transforms = new Float64Array(n * 10);
  const visible = new Uint8Array(n);
  const materials = new Array<THREE.Material | THREE.Material[] | undefined>(n);
  for (let i = 0; i < n; i++) {
    const obj = objs[i];
    const base = i * 10;
    transforms[base] = obj.position.x;
    transforms[base + 1] = obj.position.y;
    transforms[base + 2] = obj.position.z;
    transforms[base + 3] = obj.quaternion.x;
    transforms[base + 4] = obj.quaternion.y;
    transforms[base + 5] = obj.quaternion.z;
    transforms[base + 6] = obj.quaternion.w;
    transforms[base + 7] = obj.scale.x;
    transforms[base + 8] = obj.scale.y;
    transforms[base + 9] = obj.scale.z;
    visible[i] = obj.visible ? 1 : 0;
    materials[i] = (obj as THREE.Mesh).isMesh ? (obj as THREE.Mesh).material : undefined;
  }
  return { objs, transforms, visible, materials };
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

  const snap = snapshotTree(root);
  const { objs, transforms, visible, materials } = snap;
  const n = objs.length;
  const eps = 1e-6;
  for (let p = 0; p < PROBE_TIMES.length; p++) {
    try {
      tick(PROBE_TIMES[p], 0);
    } catch {
      markSubtree(root, dynamic);
      break;
    }
    for (let i = 0; i < n; i++) {
      const obj = objs[i];
      if (obj === root) continue;
      const mesh = obj as THREE.Mesh;
      const matChanged = mesh.isMesh && mesh.material !== materials[i];
      if (matChanged) materialSwaps.add(obj);
      if (dynamic.has(obj)) continue;
      const base = i * 10;
      const changed =
        matChanged ||
        (obj.visible ? 1 : 0) !== visible[i] ||
        Math.abs(obj.position.x - transforms[base]) > eps ||
        Math.abs(obj.position.y - transforms[base + 1]) > eps ||
        Math.abs(obj.position.z - transforms[base + 2]) > eps ||
        Math.abs(obj.quaternion.x - transforms[base + 3]) > eps ||
        Math.abs(obj.quaternion.y - transforms[base + 4]) > eps ||
        Math.abs(obj.quaternion.z - transforms[base + 5]) > eps ||
        Math.abs(obj.quaternion.w - transforms[base + 6]) > eps ||
        Math.abs(obj.scale.x - transforms[base + 7]) > eps ||
        Math.abs(obj.scale.y - transforms[base + 8]) > eps ||
        Math.abs(obj.scale.z - transforms[base + 9]) > eps;
      if (changed) markSubtree(obj, dynamic);
    }
  }

  for (let i = 0; i < n; i++) {
    const obj = objs[i];
    const base = i * 10;
    obj.position.set(transforms[base], transforms[base + 1], transforms[base + 2]);
    obj.quaternion.set(
      transforms[base + 3],
      transforms[base + 4],
      transforms[base + 5],
      transforms[base + 6]
    );
    obj.scale.set(transforms[base + 7], transforms[base + 8], transforms[base + 9]);
    obj.visible = visible[i] === 1;
    if ((obj as THREE.Mesh).isMesh && materials[i] !== undefined) {
      (obj as THREE.Mesh).material = materials[i]!;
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

function ensureUvAttribute(geo: THREE.BufferGeometry): void {
  if (geo.attributes.uv) return;
  const pos = geo.attributes.position;
  const count = pos.count;
  const uvArr = new Float32Array(count * 2);
  for (let k = 0; k < count; k++) {
    uvArr[k * 2] = pos.getX(k) * 2.0 + pos.getZ(k) * 0.5;
    uvArr[k * 2 + 1] = pos.getY(k) * 2.0 + pos.getZ(k) * 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
}

function prepareMergedGeometry(
  meshes: THREE.Mesh[],
  inverseRoot: THREE.Matrix4,
  usesMaps: boolean,
  relMatrix: THREE.Matrix4,
  bakePerVertexPbr: boolean
): THREE.BufferGeometry[] {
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
  const geos: THREE.BufferGeometry[] = new Array(meshes.length);
  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i];
    const src = mesh.geometry;
    const geo =
      !allIndexed && src.index ? src.toNonIndexed() : new THREE.BufferGeometry().copy(src);
    if (!allIndexed && geo.index) geo.setIndex(null);
    if (promote32 && geo.index && !(geo.index.array instanceof Uint32Array)) {
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(geo.index.array), 1));
    }
    if (usesMaps) {
      ensureUvAttribute(geo);
    } else {
      geo.deleteAttribute('uv');
    }
    geo.deleteAttribute('uv1');
    geo.deleteAttribute('uv2');

    if (bakePerVertexPbr) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const vCount = geo.attributes.position.count;
      const cr = mat.color.r;
      const cg = mat.color.g;
      const cb = mat.color.b;
      const existingColor = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
      const colorArr = new Float32Array(vCount * 3);
      if (existingColor && existingColor.count >= vCount && mat.vertexColors) {
        for (let k = 0; k < vCount; k++) {
          const i3 = k * 3;
          colorArr[i3] = existingColor.getX(k) * cr;
          colorArr[i3 + 1] = existingColor.getY(k) * cg;
          colorArr[i3 + 2] = existingColor.getZ(k) * cb;
        }
      } else {
        for (let k = 0; k < vCount; k++) {
          const i3 = k * 3;
          colorArr[i3] = cr;
          colorArr[i3 + 1] = cg;
          colorArr[i3 + 2] = cb;
        }
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colorArr, 3));

      const pbrArr = new Float32Array(vCount * 4);
      const r = mat.roughness;
      const m = mat.metalness;
      const env = mat.envMapIntensity ?? 1.0;
      const bs = mat.bumpMap ? (mat.bumpScale ?? 1.0) : 0.0;
      for (let k = 0; k < vCount; k++) {
        const i4 = k * 4;
        pbrArr[i4] = r;
        pbrArr[i4 + 1] = m;
        pbrArr[i4 + 2] = env;
        pbrArr[i4 + 3] = bs;
      }
      geo.setAttribute('aMegaPbr', new THREE.BufferAttribute(pbrArr, 4));
    }

    relMatrix.copy(inverseRoot).multiply(mesh.matrixWorld);
    geo.applyMatrix4(relMatrix);
    if (relMatrix.determinant() < 0) flipGeometryWinding(geo);
    geos[i] = geo;
  }

  // Ensure common attributes have identical itemSize, normalized flag, and typed-array type
  // so mergeGeometries never fails due to mixed attribute layouts.
  const firstAttrs = geos[0].attributes;
  const commonNames = Object.keys(firstAttrs);
  let commonCount = commonNames.length;
  for (let i = 1; i < geos.length; i++) {
    const attrs = geos[i].attributes;
    for (let j = commonCount - 1; j >= 0; j--) {
      const name = commonNames[j];
      const a0 = firstAttrs[name];
      const ai = attrs[name];
      if (
        !ai ||
        a0.itemSize !== ai.itemSize ||
        a0.normalized !== ai.normalized ||
        a0.array.constructor !== ai.array.constructor ||
        (ai as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ||
        (a0 as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
      ) {
        commonNames[j] = commonNames[--commonCount];
      }
    }
  }
  const commonAttrs = new Set<string>();
  for (let j = 0; j < commonCount; j++) commonAttrs.add(commonNames[j]);
  for (let i = 0; i < geos.length; i++) {
    const attrs = geos[i].attributes;
    for (const name in attrs) {
      if (!commonAttrs.has(name)) {
        geos[i].deleteAttribute(name);
      }
    }
  }
  return geos;
}

const MEGA_VERT_PARS = 'attribute vec4 aMegaPbr;\nvarying vec4 vMegaPbr;';
const MEGA_FRAG_PARS = 'varying vec4 vMegaPbr;';

export function createMegaPbrMaterial(
  template: THREE.MeshStandardMaterial,
  hasMicroDetail: boolean,
  microOptions: MicroDetailOptions | undefined
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.0,
    vertexColors: true,
    side: template.side,
    bumpMap: template.bumpMap ?? null,
    bumpScale: template.bumpMap ? 1.0 : 0.0,
    roughnessMap: template.roughnessMap ?? null,
  });

  const hasBump = Boolean(template.bumpMap);
  const cacheKey = hasBump ? 'citylit_mega_pbr_bump_v1' : 'citylit_mega_pbr_v1';

  mat.userData.megaBatch = true;
  mat.userData.noSurfaceBake = true;
  mat.userData.surfaceBakeClone = true;

  const baseProtoCompile = THREE.Material.prototype.onBeforeCompile;
  mat.onBeforeCompile = function (shader, renderer) {
    baseProtoCompile.call(this, shader, renderer);
    if (shader.fragmentShader.includes('vMegaPbr')) return;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${MEGA_VERT_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMegaPbr = aMegaPbr;');

    const roughChunk = THREE.ShaderChunk.roughnessmap_fragment.replace(
      'float roughnessFactor = roughness;',
      'float roughnessFactor = vMegaPbr.x;'
    );
    const metalChunk = THREE.ShaderChunk.metalnessmap_fragment.replace(
      'float metalnessFactor = metalness;',
      'float metalnessFactor = vMegaPbr.y;'
    );
    const mapsChunk = THREE.ShaderChunk.lights_fragment_maps
      .replace(
        'getIBLIrradiance( geometryNormal )',
        '(getIBLIrradiance( geometryNormal ) * vMegaPbr.z)'
      )
      .replace(
        'getIBLRadiance( geometryViewDir, geometryNormal, material.roughness )',
        '(getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * vMegaPbr.z)'
      );

    let frag = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${MEGA_FRAG_PARS}`)
      .replace('#include <roughnessmap_fragment>', roughChunk)
      .replace('#include <metalnessmap_fragment>', metalChunk)
      .replace('#include <lights_fragment_maps>', mapsChunk);

    if (hasBump) {
      const bumpChunk = THREE.ShaderChunk.bumpmap_pars_fragment.replaceAll(
        'bumpScale *',
        'vMegaPbr.w *'
      );
      frag = frag.replace('#include <bumpmap_pars_fragment>', bumpChunk);
    }

    shader.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => cacheKey;

  if (hasMicroDetail) {
    applyMicroDetail(mat, microOptions);
  }
  return mat;
}

function geometryStructSignature(geo: THREE.BufferGeometry): string | null {
  const pos = geo.attributes.position;
  if (!pos || pos.count === 0) return null;
  const idx = geo.index;
  const nrm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const col = geo.attributes.color;
  const pArr = pos.array as ArrayLike<number>;
  const pLen = pArr.length;
  // Fast deterministic sample hash over position/normal/index lengths + boundary values.
  let h = pos.count * 31 + (idx ? idx.count * 131 : 0);
  const step = Math.max(1, Math.floor(pLen / 24));
  for (let i = 0; i < pLen; i += step) {
    h = (Math.imul(h, 16777619) ^ Math.round(pArr[i] * 1000)) | 0;
  }
  return `${pos.count}|${idx ? idx.count : 0}|${nrm ? 1 : 0}|${uv ? 1 : 0}|${col ? 1 : 0}|${h >>> 0}`;
}

function typedArraysEqual(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > 1e-6) return false;
  }
  return true;
}

function geometriesIdentical(a: THREE.BufferGeometry, b: THREE.BufferGeometry): boolean {
  if (a === b) return true;
  if (Boolean(a.index) !== Boolean(b.index)) return false;
  if (a.index && b.index && !typedArraysEqual(a.index.array, b.index.array)) return false;
  const aPos = a.attributes.position;
  const bPos = b.attributes.position;
  if (!aPos || !bPos || !typedArraysEqual(aPos.array, bPos.array)) return false;
  const aNrm = a.attributes.normal;
  const bNrm = b.attributes.normal;
  if (Boolean(aNrm) !== Boolean(bNrm)) return false;
  if (aNrm && bNrm && !typedArraysEqual(aNrm.array, bNrm.array)) return false;
  const aUv = a.attributes.uv;
  const bUv = b.attributes.uv;
  if (Boolean(aUv) !== Boolean(bUv)) return false;
  if (aUv && bUv && !typedArraysEqual(aUv.array, bUv.array)) return false;
  const aCol = a.attributes.color;
  const bCol = b.attributes.color;
  if (Boolean(aCol) !== Boolean(bCol)) return false;
  if (aCol && bCol && !typedArraysEqual(aCol.array, bCol.array)) return false;
  return true;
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

interface MegaBucket {
  template: THREE.MeshStandardMaterial;
  hasMicroDetail: boolean;
  microOptions: MicroDetailOptions | undefined;
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
  layersMask: number;
  noGroundHit: boolean;
  noShadow: boolean;
  cannotReceiveAO: boolean;
  openShellAllowed: boolean;
  meshes: THREE.Mesh[];
  matUuids: Set<string>;
}

/**
 * Post-build static & dynamic draw-call batcher.
 *
 * Runs AFTER grounding settlement, surface baking, contact-shadow stamping,
 * and shadow-flag assignment:
 *  1A. Merges static opaque meshes sharing an identical material signature
 *      (deduplicating separate UUID clones with identical PBR parameters).
 *  1B. Mega-batches untextured and bump/roughness-textured static opaque
 *      MeshStandardMaterials into a single draw call per texture tuple by
 *      baking color into vertex colors and (roughness, metalness, envMapIntensity,
 *      bumpScale) into a compact per-vertex attribute (2 shared shader programs).
 *  2.  Auto-instances repeated dynamic/animated meshes (vehicles, wheels, yachts,
 *      wildlife, additive car light beams) including structural geometry dedup
 *      and color-only InstancedMesh collapsing (e.g. 8 differently colored cars
 *      sharing one clearcoat MeshPhysicalMaterial with per-instance color).
 */
export function batchStaticMeshes(root: THREE.Group, cache?: LandmarkGeometry): StaticBatchReport {
  root.updateMatrixWorld(true);
  const { dynamic, materialSwaps: dynamicMaterialSwaps } = collectAnimatedObjects(root);
  const inverseRoot = root.matrixWorld.clone().invert();
  const exactBuckets = new Map<string, BatchBucket>();
  const megaBuckets = new Map<string, MegaBucket>();
  const allowMega = megaBatchEnabled();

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
        const noGroundHit = Boolean(mesh.userData?.noGroundHit);
        const noShadow = Boolean(mesh.userData?.noShadow);
        const cannotReceiveAO = Boolean(mesh.userData?.cannotReceiveAO);
        const openShellAllowed = Boolean(mesh.userData?.openShellAllowed);
        const stateKey = [
          mesh.castShadow ? 1 : 0,
          mesh.receiveShadow ? 1 : 0,
          mesh.renderOrder,
          mesh.layers.mask,
          noGroundHit ? 1 : 0,
          noShadow ? 1 : 0,
          cannotReceiveAO ? 1 : 0,
          openShellAllowed ? 1 : 0,
        ].join('|');

        if (allowMega && isMegaBatchEligible(mat)) {
          const hasMicroDetail = Boolean(mat.userData?.microDetail);
          const microOpts = mat.userData?.microDetailOptions as MicroDetailOptions | undefined;
          const microKey = hasMicroDetail
            ? `${microOpts?.scale ?? 3.4},${microOpts?.albedo ?? 0.34},${microOpts?.roughness ?? 0.5},${microOpts?.bump ?? 0.16}`
            : '0';
          const texTuple = `${textureSignature(mat.bumpMap)}|${textureSignature(mat.roughnessMap)}`;
          const megaKey = `${stateKey}|s${mat.side}|md${microKey}|t${texTuple}`;
          let bucket = megaBuckets.get(megaKey);
          if (!bucket) {
            bucket = {
              template: mat,
              hasMicroDetail,
              microOptions: microOpts,
              castShadow: mesh.castShadow,
              receiveShadow: mesh.receiveShadow,
              renderOrder: mesh.renderOrder,
              layersMask: mesh.layers.mask,
              noGroundHit,
              noShadow,
              cannotReceiveAO,
              openShellAllowed,
              meshes: [],
              matUuids: new Set(),
            };
            megaBuckets.set(megaKey, bucket);
          }
          bucket.meshes.push(mesh);
          bucket.matUuids.add(mat.uuid);
        } else {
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
          const matSig = materialSignature(mat, true);
          const key = `${matSig}|${stateKey}|c${hasColor ? 1 : 0}|u${usesMaps || hasUv ? 1 : 0}`;
          let bucket = exactBuckets.get(key);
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
            exactBuckets.set(key, bucket);
          }
          bucket.meshes.push(mesh);
        }
      }
    }
    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      walk(children[i], blocked);
    }
  };

  walk(root, false);

  const relMatrix = new THREE.Matrix4();
  const mergeBucket = (
    meshes: THREE.Mesh[],
    inverse: THREE.Matrix4,
    maps: boolean,
    pbr: boolean
  ) => {
    const build = () => {
      const geos = prepareMergedGeometry(meshes, inverse, maps, relMatrix, pbr);
      const merged = mergeGeometries(geos, false);
      for (const geo of geos) geo.dispose();
      return merged;
    };
    return cache ? cache.merge(meshes, inverse, maps, pbr, build) : build();
  };
  const megaMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
  const getMegaMaterial = (bucket: MegaBucket): THREE.MeshStandardMaterial => {
    const microOpts = bucket.microOptions;
    const microKey = bucket.hasMicroDetail
      ? `${microOpts?.scale ?? 3.4},${microOpts?.albedo ?? 0.34},${microOpts?.roughness ?? 0.5},${microOpts?.bump ?? 0.16}`
      : '0';
    const key = `s${bucket.template.side}|md${microKey}|b${bucket.template.bumpMap?.uuid ?? ''}|r${bucket.template.roughnessMap?.uuid ?? ''}`;
    let mat = megaMaterialCache.get(key);
    if (!mat) {
      mat = createMegaPbrMaterial(bucket.template, bucket.hasMicroDetail, bucket.microOptions);
      megaMaterialCache.set(key, mat);
    }
    return mat;
  };
  let sourceMeshes = 0;
  let mergedBuckets = 0;
  let megaBatchedDrawCalls = 0;
  let autoInstancedDrawCalls = 0;
  let colorInstancedDrawCalls = 0;
  let dedupedGeometries = 0;

  // Pass 1A: Exact-signature static batches
  exactBuckets.forEach((bucket) => {
    const meshes = bucket.meshes;
    if (meshes.length < 2) return;

    const stdMat = bucket.mat as THREE.MeshStandardMaterial;
    const usesMaps = Boolean(
      stdMat.map || stdMat.bumpMap || stdMat.roughnessMap || stdMat.normalMap || stdMat.emissiveMap
    );

    const merged = mergeBucket(meshes, inverseRoot, usesMaps, false);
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

  // Pass 1B: Per-vertex PBR mega-batches (multiple colors/roughness/metalness -> 1 draw call)
  megaBuckets.forEach((bucket) => {
    const meshes = bucket.meshes;
    if (meshes.length < 2) return;

    const singleMat = bucket.matUuids.size === 1;
    const usesMaps = Boolean(bucket.template.bumpMap || bucket.template.roughnessMap);
    const merged = mergeBucket(meshes, inverseRoot, usesMaps, !singleMat);
    if (!merged) return;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    merged.userData.surfaceBaked = true;
    merged.userData.staticBatch = true;

    const mat = singleMat ? bucket.template : getMegaMaterial(bucket);

    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.name = singleMat ? 'static_batch' : 'static_mega_batch';
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.renderOrder = bucket.renderOrder;
    mergedMesh.layers.mask = bucket.layersMask;
    mergedMesh.matrixAutoUpdate = false;
    mergedMesh.userData.staticBatch = true;
    if (!singleMat) {
      mergedMesh.userData.megaBatch = true;
      megaBatchedDrawCalls += meshes.length - 1;
    }
    if (bucket.noGroundHit) mergedMesh.userData.noGroundHit = true;
    if (bucket.noShadow) mergedMesh.userData.noShadow = true;
    if (bucket.cannotReceiveAO) mergedMesh.userData.cannotReceiveAO = true;
    if (bucket.openShellAllowed) mergedMesh.userData.openShellAllowed = true;

    for (let i = 0; i < meshes.length; i++) meshes[i].removeFromParent();
    root.add(mergedMesh);
    sourceMeshes += meshes.length;
    mergedBuckets++;
  });

  // Pass 1C: Local-space PBR mega-batching inside static propScaleGroup roots
  // (e.g. `person` figures that each hold 6-12 separate MeshStandardMaterial parts).
  // Merging into the prop's own local space keeps per-prop scaling 100% intact.
  if (allowMega) {
    const propRoots: THREE.Object3D[] = [];
    const findPropRoots = (obj: THREE.Object3D, ancDynamic: boolean): void => {
      if (!obj.visible) return;
      const isDyn =
        ancDynamic ||
        (obj !== root &&
          (dynamic.has(obj) ||
            Boolean(
              obj.userData?.animate ||
              obj.userData?.tick ||
              obj.userData?.noBatch ||
              obj.userData?.standGeometry ||
              obj.userData?.noDissolve ||
              obj.userData?.keepSeparate ||
              obj.userData?.isVehicle ||
              obj.userData?.animatedProp ||
              obj.userData?.coastalTideIndicator ||
              obj.userData?.coastalSurfSpray ||
              (obj as THREE.LOD).isLOD === true
            )));
      if (isDyn) return;
      if (obj !== root && classifyPropScaleGroup(obj) !== null && obj.children.length >= 2) {
        propRoots.push(obj);
        return;
      }
      for (let i = 0; i < obj.children.length; i++) {
        findPropRoots(obj.children[i], isDyn);
      }
    };
    findPropRoots(root, false);

    const invProp = new THREE.Matrix4();
    for (let r = 0; r < propRoots.length; r++) {
      const prop = propRoots[r];
      const localBuckets = new Map<string, MegaBucket>();
      prop.traverse((child) => {
        if (!child.visible || !(child as THREE.Mesh).isMesh) return;
        if (
          (child as THREE.InstancedMesh).isInstancedMesh ||
          (child as THREE.SkinnedMesh).isSkinnedMesh
        ) {
          return;
        }
        const mesh = child as THREE.Mesh;
        if (mesh.userData?.staticBatch) return;
        const mat = mesh.material;
        const geo = mesh.geometry;
        if (
          Array.isArray(mat) ||
          !geo ||
          !geo.attributes.position ||
          !geo.attributes.normal ||
          geo.attributes.position.count === 0 ||
          geo.morphAttributes?.position?.length ||
          geo.attributes.skinIndex ||
          !isMegaBatchEligible(mat)
        ) {
          return;
        }
        const hasMicroDetail = Boolean(mat.userData?.microDetail);
        const microOpts = mat.userData?.microDetailOptions as MicroDetailOptions | undefined;
        const microKey = hasMicroDetail
          ? `${microOpts?.scale ?? 3.4},${microOpts?.albedo ?? 0.34},${microOpts?.roughness ?? 0.5},${microOpts?.bump ?? 0.16}`
          : '0';
        const texTuple = `${textureSignature(mat.bumpMap)}|${textureSignature(mat.roughnessMap)}`;
        const key = `${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${mesh.layers.mask}|s${mat.side}|md${microKey}|t${texTuple}`;
        let bucket = localBuckets.get(key);
        if (!bucket) {
          bucket = {
            template: mat,
            hasMicroDetail,
            microOptions: microOpts,
            castShadow: mesh.castShadow,
            receiveShadow: mesh.receiveShadow,
            renderOrder: mesh.renderOrder,
            layersMask: mesh.layers.mask,
            noGroundHit: Boolean(mesh.userData?.noGroundHit),
            noShadow: Boolean(mesh.userData?.noShadow),
            cannotReceiveAO: Boolean(mesh.userData?.cannotReceiveAO),
            openShellAllowed: Boolean(mesh.userData?.openShellAllowed),
            meshes: [],
            matUuids: new Set(),
          };
          localBuckets.set(key, bucket);
        }
        bucket.meshes.push(mesh);
        bucket.matUuids.add(mat.uuid);
      });

      if (localBuckets.size === 0) continue;
      invProp.copy(prop.matrixWorld).invert();
      localBuckets.forEach((bucket) => {
        if (bucket.meshes.length < 2) return;
        const singleMat = bucket.matUuids.size === 1;
        const usesMaps = Boolean(bucket.template.bumpMap || bucket.template.roughnessMap);
        const merged = mergeBucket(bucket.meshes, invProp, usesMaps, !singleMat);
        if (!merged) return;
        merged.computeBoundingBox();
        merged.computeBoundingSphere();
        merged.userData.surfaceBaked = true;
        merged.userData.staticBatch = true;
        const mat = singleMat ? bucket.template : getMegaMaterial(bucket);
        const mergedMesh = new THREE.Mesh(merged, mat);
        mergedMesh.name = singleMat ? 'static_batch' : 'static_mega_batch';
        mergedMesh.castShadow = bucket.castShadow;
        mergedMesh.receiveShadow = bucket.receiveShadow;
        mergedMesh.renderOrder = bucket.renderOrder;
        mergedMesh.layers.mask = bucket.layersMask;
        mergedMesh.userData.staticBatch = true;
        if (!singleMat) {
          mergedMesh.userData.megaBatch = true;
          megaBatchedDrawCalls += bucket.meshes.length - 1;
        }
        for (let i = 0; i < bucket.meshes.length; i++) bucket.meshes[i].removeFromParent();
        prop.add(mergedMesh);
        sourceMeshes += bucket.meshes.length;
        mergedBuckets++;
      });
    }
  }

  // Pass 2: Auto-instance repeated dynamic/animated meshes (including vehicles,
  // wheels, yachts, birds, additive vehicle light beams) with geometry dedup
  // and color-only InstancedMesh collapsing.
  const geoSigBuckets = new Map<string, THREE.BufferGeometry[]>();
  const canonicalGeoMap = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  const resolveCanonicalGeo = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
    const cached = canonicalGeoMap.get(geo);
    if (cached) return cached;
    const sig = geometryStructSignature(geo);
    if (!sig) {
      canonicalGeoMap.set(geo, geo);
      return geo;
    }
    const list = geoSigBuckets.get(sig);
    if (list) {
      for (let i = 0; i < list.length; i++) {
        if (geometriesIdentical(list[i], geo)) {
          canonicalGeoMap.set(geo, list[i]);
          dedupedGeometries++;
          return list[i];
        }
      }
      list.push(geo);
    } else {
      geoSigBuckets.set(sig, [geo]);
    }
    canonicalGeoMap.set(geo, geo);
    return geo;
  };

  interface DynamicInstanceBucket {
    geo: THREE.BufferGeometry;
    mat: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    layersMask: number;
    isVehicleLightEffect: boolean;
    colorsVary: boolean;
    firstColorHex: number;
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
    // Vehicle light effect meshes intentionally carry noDissolve so allow them explicitly.
    const isVehLight = Boolean(ud?.vehicleLightEffect);
    if (
      (obj as THREE.Mesh).isMesh &&
      (!noInst || isVehLight) &&
      !ud?.staticBatch &&
      obj.name !== 'static_batch' &&
      obj.name !== 'static_mega_batch'
    ) {
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material;
      const geo = mesh.geometry;
      if (
        !Array.isArray(mat) &&
        geo &&
        geo.attributes.position &&
        geo.attributes.position.count > 0 &&
        !dynamicMaterialSwaps.has(mesh)
      ) {
        const std = mat as THREE.MeshStandardMaterial;
        const opaqueSafe =
          !std.transparent &&
          (std.opacity ?? 1) >= 1 &&
          !mat.userData?.noBatch &&
          !mat.userData?.seasonalSpecies;
        const additiveSafe = isTransparentInstancable(mat, mesh);

        if (opaqueSafe || additiveSafe) {
          const detSign = mesh.matrixWorld.determinant() < 0 ? 1 : 0;
          const canonGeo = resolveCanonicalGeo(geo);
          // For opaque PBR materials with identical props except color, collapse
          // into one color-instanced draw call (e.g. differently painted cars/boats).
          const colorInstEligible =
            opaqueSafe &&
            (std.isMeshStandardMaterial ||
              (std as unknown as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) &&
            Boolean(std.color);
          const isInstGlass = Boolean(ud?.instancedGlass);
          const matKey = colorInstEligible
            ? `cf:${materialSignature(mat, false)}`
            : isInstGlass
              ? `ig:${materialSignature(mat, true)}`
              : `ex:${mat.uuid}`;
          const key = [
            canonGeo.uuid,
            matKey,
            mesh.castShadow ? 1 : 0,
            mesh.receiveShadow ? 1 : 0,
            mesh.renderOrder,
            mesh.layers.mask,
            detSign,
            isVehLight ? 1 : 0,
          ].join('|');
          let bucket = instBuckets.get(key);
          const colorHex = colorInstEligible && std.color ? std.color.getHex() : 0xffffff;
          if (!bucket) {
            bucket = {
              geo: canonGeo,
              mat,
              castShadow: mesh.castShadow,
              receiveShadow: mesh.receiveShadow,
              renderOrder: mesh.renderOrder,
              layersMask: mesh.layers.mask,
              isVehicleLightEffect: isVehLight,
              colorsVary: false,
              firstColorHex: colorHex,
              meshes: [],
            };
            instBuckets.set(key, bucket);
          } else if (colorInstEligible && colorHex !== bucket.firstColorHex) {
            bucket.colorsVary = true;
          }
          bucket.meshes.push(mesh);
        }
      }
    }
    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      walkInst(children[i], noInst);
    }
  };

  walkInst(root, false);

  const syncedInstances: Array<{
    inst: THREE.InstancedMesh;
    proxies: THREE.Object3D[];
    lastState: Float32Array; // 17 floats per proxy: 16 matrixWorld elements + visibility flag
  }> = [];

  instBuckets.forEach((bucket) => {
    const meshes = bucket.meshes;
    if (meshes.length < 2) return;
    const count = meshes.length;

    let mat = bucket.mat;
    if (bucket.colorsVary) {
      const cloned = bucket.mat.clone() as THREE.MeshStandardMaterial;
      cloned.color.setHex(0xffffff);
      cloned.userData = {
        ...bucket.mat.userData,
        autoInstColorClone: true,
        noSurfaceBake: true,
      };
      mat = cloned;
      colorInstancedDrawCalls += count - 1;
    }

    const inst = new THREE.InstancedMesh(bucket.geo, mat, count);
    inst.name = bucket.isVehicleLightEffect ? 'auto_instanced_veh_light' : 'auto_instanced';
    inst.castShadow = bucket.castShadow;
    inst.receiveShadow = bucket.receiveShadow;
    inst.renderOrder = bucket.renderOrder;
    inst.layers.mask = bucket.layersMask;
    inst.frustumCulled = false;
    inst.userData.autoInstanced = true;
    inst.userData.instanceAoBaked = true;
    inst.userData.noSurfaceBake = true;
    if (bucket.isVehicleLightEffect) {
      inst.userData.vehicleLightEffect = true;
      inst.userData.noShadow = true;
      inst.userData.cannotReceiveAO = true;
      inst.userData.noDissolve = true;
    }

    const proxies: THREE.Object3D[] = new Array(count);
    for (let i = 0; i < count; i++) {
      const m = meshes[i];
      if (bucket.colorsVary) {
        const mMat = m.material as THREE.MeshStandardMaterial;
        inst.setColorAt(i, mMat.color);
      }
      const proxy = new THREE.Object3D();
      proxy.name = m.name;
      proxy.position.copy(m.position);
      proxy.quaternion.copy(m.quaternion);
      proxy.scale.copy(m.scale);
      proxy.visible = m.visible;
      proxy.matrixAutoUpdate = m.matrixAutoUpdate;
      proxy.matrix.copy(m.matrix);
      proxy.userData = { ...m.userData };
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
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

    root.add(inst);
    const lastState = new Float32Array(count * 17);
    lastState.fill(NaN);
    syncedInstances.push({ inst, proxies, lastState });
    sourceMeshes += count;
    mergedBuckets++;
    autoInstancedDrawCalls += count - 1;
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
    const syncAll = (forceFullUpdate: boolean): void => {
      root.updateMatrixWorld(forceFullUpdate);
      syncInvRoot.copy(root.matrixWorld).invert();
      for (let b = 0; b < syncedInstances.length; b++) {
        const { inst, proxies, lastState } = syncedInstances[b];
        let dirty = false;
        for (let i = 0; i < proxies.length; i++) {
          const proxy = proxies[i];
          const vis = isTreeVisible(proxy) ? 1 : 0;
          const off = i * 17;
          if (vis === 0) {
            if (lastState[off + 16] !== 0) {
              inst.setMatrixAt(i, zeroMat);
              lastState[off + 16] = 0;
              dirty = true;
            }
            continue;
          }
          syncMat.multiplyMatrices(syncInvRoot, proxy.matrixWorld);
          const el = syncMat.elements;
          let changed = lastState[off + 16] !== 1;
          if (!changed) {
            for (let k = 0; k < 16; k++) {
              if (Math.abs(el[k] - lastState[off + k]) > 1e-6) {
                changed = true;
                break;
              }
            }
          }
          if (changed) {
            inst.setMatrixAt(i, syncMat);
            for (let k = 0; k < 16; k++) lastState[off + k] = el[k];
            lastState[off + 16] = 1;
            dirty = true;
          }
        }
        if (dirty) inst.instanceMatrix.needsUpdate = true;
      }
    };
    syncAll(true);
    const origTick = root.userData?.tick as ((t: number, dt?: number) => void) | undefined;
    if (typeof origTick === 'function') {
      root.userData.tick = (t: number, dt?: number) => {
        origTick(t, dt);
        syncAll(false);
      };
    }
  }

  return {
    mergedDrawCalls: sourceMeshes - mergedBuckets,
    sourceMeshes,
    mergedBuckets,
    megaBatchedDrawCalls,
    autoInstancedDrawCalls,
    colorInstancedDrawCalls,
    dedupedGeometries,
  };
}
