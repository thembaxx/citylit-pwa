import * as THREE from 'three';
import {
  cachedLandmark,
  deserializeBufferGeometry,
  serializeBufferGeometry,
  storeLandmark,
  type LandmarkSnapshot,
} from './geometryCache.ts';

// Change the recipe for changes to the baker or the batcher's attribute layout.
// Deferred bakes see the fitted stand, immediate bakes run in builder space.
export function landmarkKey(name: string, deferred: boolean) {
  return 'landmark:v2:' + (deferred ? 'fitted:' : 'local:') + name;
}

// Include every input word, even for equal-size procedural meshes. The two
// accumulators avoid allocating a string for each float in large landmarks.
function bufferId(array: ArrayBufferView) {
  const words =
    array.byteOffset % 4 === 0 && array.byteLength % 4 === 0
      ? new Uint32Array(array.buffer, array.byteOffset, array.byteLength / 4)
      : new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  let x = 0x811c9dc5,
    y = 5381;
  for (let i = 0; i < words.length; i++) {
    x = Math.imul(x ^ words[i], 16777619);
    y = Math.imul(y + words[i], 33) ^ (y >>> 9);
  }
  return [array.constructor.name, array.byteLength, x, y];
}

function geometryId(g: THREE.BufferGeometry) {
  return [
    g.index && bufferId(g.index.array),
    Object.entries(g.attributes).map(([name, a]) => [
      name,
      a.itemSize,
      a.normalized,
      bufferId(a.array),
    ]),
  ];
}

export function animated(mesh: THREE.Object3D, root: THREE.Object3D) {
  for (let p: THREE.Object3D | null = mesh; p && p !== root; p = p.parent) {
    const ud = p.userData;
    if (typeof ud.animate === 'function' || ud.isVehicle || ud.animatedProp) return true;
  }
  return false;
}

function signature(
  root: THREE.Object3D,
  targets: THREE.Mesh[],
  instances: THREE.InstancedMesh[],
  rays: number
) {
  const seen = new Map<THREE.BufferGeometry, number>();
  const layouts: ReturnType<typeof geometryId>[] = [];
  const nodes = [...targets, ...instances].map((m) => {
    const geo = m.geometry;
    let id = seen.get(geo);
    if (id === undefined) {
      id = layouts.length;
      seen.set(geo, id);
      layouts.push(geometryId(geo));
    }
    return [
      id,
      m.matrixWorld.elements,
      !!geo.userData.sharedResource,
      animated(m, root),
      m instanceof THREE.InstancedMesh
        ? [
            m.count,
            bufferId(m.instanceMatrix.array),
            m.instanceColor && bufferId(m.instanceColor.array),
          ]
        : null,
    ];
  });
  return JSON.stringify([rays, layouts, nodes]);
}

// Source builders own live material hooks, routes and animation closures.
// Cache the expensive derived buffers as a single landmark, leaving those
// bindings and all untouched source attributes on their original objects.
export class LandmarkGeometry {
  private snapshot?: LandmarkSnapshot;
  // These slots already have their complete source layout in the validated
  // bake signature. Reuse them when grouping static meshes for the GPU.
  private slots = new WeakMap<THREE.Mesh, number>();
  private restoredBatches = 0;
  private root?: THREE.Object3D;
  private key: string;
  private batches = new Map<string, LandmarkSnapshot['batches'][number]>();
  private hit = false;
  private rays = 0;
  private name: string;
  constructor(name: string, deferred: boolean) {
    this.name = name;
    this.key = landmarkKey(name, deferred);
  }
  begin(
    root: THREE.Object3D,
    targets: THREE.Mesh[],
    instances: THREE.InstancedMesh[],
    rays: number
  ) {
    if (
      [...targets, ...instances].some(
        (m) =>
          m.userData.noCache ||
          m.geometry.userData.noCache ||
          (m.geometry.attributes.color &&
            (m.geometry.attributes.color.itemSize !== 3 ||
              m.geometry.attributes.color.normalized)) ||
          (m instanceof THREE.InstancedMesh &&
            m.instanceColor &&
            !(m.instanceColor.array instanceof Float32Array)) ||
          Object.values(m.geometry.attributes).some(
            (a) => a instanceof THREE.InterleavedBufferAttribute
          )
      )
    )
      return;
    this.root = root;
    targets.forEach((mesh, i) => this.slots.set(mesh, i));
    const input = signature(root, targets, instances, rays);
    this.rays = rays;
    const saved = cachedLandmark(this.key);
    if (
      saved?.input === input &&
      saved.colors.length === targets.length &&
      saved.instances.length === instances.length &&
      targets.every((m, i) => {
        const c = saved.colors[i];
        if (m.geometry.userData.sharedResource && animated(m, root)) return c === null;
        return c instanceof Float32Array && c.length === m.geometry.attributes.position.count * 3;
      }) &&
      instances.every((m, i) => {
        const c = saved.instances[i];
        return (
          c instanceof Float32Array && c.length === (m.instanceColor?.array.length ?? m.count * 3)
        );
      })
    ) {
      this.hit = true;
      this.snapshot = saved;
      for (const batch of saved.batches)
        if (batch?.key && batch.data?.attributes?.position) this.batches.set(batch.key, batch);
      root.userData.landmarkCacheHit = true;
      return saved;
    }
    this.snapshot = { input, colors: [], instances: [], vertices: 0, meshes: 0, batches: [] };
  }
  capture(
    targets: THREE.Mesh[],
    instances: THREE.InstancedMesh[],
    report: { meshes: number; vertices: number },
    rays: number
  ) {
    const snap = this.snapshot;
    if (!snap) return;
    if (
      this.rays !== rays ||
      instances.some((m) => !m.userData.instanceAoBaked) ||
      targets.some(
        (m) =>
          m.geometry.userData.surfaceBaked &&
          !(m.geometry.attributes.color?.array instanceof Float32Array)
      )
    ) {
      this.snapshot = undefined;
      return;
    }
    snap.meshes = report.meshes;
    snap.vertices = report.vertices;
    snap.colors = targets.map((m) =>
      m.geometry.userData.surfaceBaked
        ? (m.geometry.attributes.color.array as Float32Array).slice()
        : null
    );
    snap.instances = instances.map((m) =>
      m.instanceColor ? new Float32Array(m.instanceColor.array) : null
    );
  }
  merge(
    meshes: THREE.Mesh[],
    inverse: THREE.Matrix4,
    maps: boolean,
    pbr: boolean,
    build: () => THREE.BufferGeometry | null
  ) {
    const snap = this.snapshot;
    if (!snap) return build();
    const relative = new THREE.Matrix4();
    const key = JSON.stringify([
      maps,
      pbr,
      meshes.map((m) => {
        const mat = m.material as THREE.MeshStandardMaterial;
        return [
          this.slots.get(m) ?? geometryId(m.geometry),
          relative.multiplyMatrices(inverse, m.matrixWorld).toArray(),
          pbr
            ? [
                mat.color.toArray(),
                mat.vertexColors,
                mat.metalness,
                mat.roughness,
                mat.envMapIntensity,
                mat.bumpMap ? mat.bumpScale : 0,
              ]
            : null,
        ];
      }),
    ]);
    const cached = this.batches.get(key);
    if (cached) {
      try {
        const merged = deserializeBufferGeometry(cached.data);
        this.restoredBatches++;
        return merged;
      } catch {
        return build();
      }
    }
    const geo = build();
    if (geo && !this.hit) {
      const data = serializeBufferGeometry(geo, { maxBytes: 12 * 1024 * 1024 });
      if (data) snap.batches.push({ key, data });
    }
    return geo;
  }
  commit() {
    if (this.root && this.hit) this.root.userData.restoredBatches = this.restoredBatches;
    if (this.snapshot && !this.hit) storeLandmark(this.key, this.name, this.snapshot);
    this.snapshot = undefined;
    this.batches.clear();
  }
}
