/**
 * Fine-grained persistent cache for individual 3D model geometries in IndexedDB.
 *
 * Stores each eligible `THREE.BufferGeometry` as an independent typed-array record
 * keyed by asset URL or `<groupKey>:<meshPath>` with versioned signature checks,
 * an IndexedDB `groupKey` index for O(k) per-landmark preloading, bounded in-memory
 * LRU caching, and LRU eviction across sessions.
 */
import * as THREE from 'three';

const DB_NAME = 'citylit-geometries-v1';
const STORE_NAME = 'modelGeometries';
const GROUP_INDEX_NAME = 'byGroupKey';
const CACHE_VERSION = 'v1';

export const DEFAULT_MAX_GEOMETRY_ENTRIES = 480;
export const DEFAULT_MAX_GEOMETRY_BYTES = 24 * 1024 * 1024;
export const DEFAULT_MEMORY_CACHE_MAX_BYTES = 8 * 1024 * 1024;
export const MAX_SINGLE_GEOMETRY_BYTES = 2 * 1024 * 1024;
export const MIN_CACHE_VERTICES = 64;

export type TypedArrayTag =
  | 'Float32Array'
  | 'Uint32Array'
  | 'Uint16Array'
  | 'Uint8Array'
  | 'Uint8ClampedArray'
  | 'Int32Array'
  | 'Int16Array'
  | 'Int8Array';

export interface SerializedAttribute {
  readonly type: TypedArrayTag;
  readonly itemSize: number;
  readonly normalized: boolean;
  readonly buffer: ArrayBuffer;
}

export interface SerializedIndex {
  readonly type: 'Uint16Array' | 'Uint32Array';
  readonly buffer: ArrayBuffer;
}

export interface SerializedGeometryGroup {
  readonly start: number;
  readonly count: number;
  readonly materialIndex?: number;
}

export interface SerializedGeometry {
  readonly attributes: Record<string, SerializedAttribute>;
  readonly index?: SerializedIndex;
  readonly groups?: readonly SerializedGeometryGroup[];
  readonly boundingBox?: readonly [number, number, number, number, number, number];
  readonly boundingSphere?: readonly [number, number, number, number];
  readonly drawRange?: { readonly start: number; readonly count: number };
  readonly positionCount: number;
  readonly indexCount: number;
  readonly byteLength: number;
  readonly surfaceBaked?: boolean;
}

export interface LandmarkSnapshot {
  input: string;
  colors: (Float32Array | null)[];
  instances: (Float32Array | null)[];
  meshes: number;
  vertices: number;
  batches: { key: string; data: SerializedGeometry }[];
}
interface StoredGeometryRecord {
  readonly signature: string;
  readonly key: string;
  readonly groupKey: string;
  readonly byteLength: number;
  lastUsedAt: number;
  readonly data: SerializedGeometry;
}

export interface GeometryCacheStats {
  readonly memoryCount: number;
  readonly memoryBytes: number;
  readonly storedCount: number;
  readonly staleCount: number;
  readonly groupCount: number;
  readonly estimatedBytes: number;
}

export interface PruneGeometryCacheOptions {
  readonly maxEntries?: number;
  readonly maxBytes?: number;
  readonly clearAll?: boolean;
}

export interface FetchGeometryOptions {
  readonly groupKey?: string;
  readonly forceRefresh?: boolean;
}

export interface PersistGroupOptions {
  readonly minVertices?: number;
  readonly maxEntriesPerGroup?: number;
}

export interface RestoreGroupResult {
  readonly restoredCount: number;
  readonly bytesSaved: number;
  readonly restoredBakedMeshes: THREE.Mesh[];
}

type LandmarkRecord = Omit<StoredGeometryRecord, 'data'> & { landmark: LandmarkSnapshot };
type CacheRecord = StoredGeometryRecord | LandmarkRecord;
const memoryCache = new Map<string, CacheRecord>();
let memoryBytes = 0;

const inFlightLoads = new Map<string, Promise<THREE.BufferGeometry>>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let writeQueue: Promise<void> = Promise.resolve();
let memoryMaxBytes = DEFAULT_MEMORY_CACHE_MAX_BYTES;

function makeSignature(key: string): string {
  return `${CACHE_VERSION}:${key}`;
}

export function buildGeometryCacheKey(groupKey: string, meshPath: string): string {
  return `geom:${groupKey}:${meshPath}`;
}

export function buildUrlGeometryCacheKey(url: string): string {
  return `url:${url}`;
}

function getTypedArrayTag(arr: ArrayLike<number>): TypedArrayTag | null {
  if (arr instanceof Float32Array) return 'Float32Array';
  if (arr instanceof Uint32Array) return 'Uint32Array';
  if (arr instanceof Uint16Array) return 'Uint16Array';
  if (arr instanceof Uint8Array) return 'Uint8Array';
  if (arr instanceof Uint8ClampedArray) return 'Uint8ClampedArray';
  if (arr instanceof Int32Array) return 'Int32Array';
  if (arr instanceof Int16Array) return 'Int16Array';
  if (arr instanceof Int8Array) return 'Int8Array';
  return null;
}

function copyViewBuffer(view: ArrayBufferView): ArrayBuffer {
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

function constructTypedArray(
  tag: TypedArrayTag,
  buffer: ArrayBuffer,
  cloneBuffer: boolean
):
  | Float32Array
  | Uint32Array
  | Uint16Array
  | Uint8Array
  | Uint8ClampedArray
  | Int32Array
  | Int16Array
  | Int8Array {
  const target = cloneBuffer ? buffer.slice(0) : buffer;
  switch (tag) {
    case 'Float32Array':
      return new Float32Array(target);
    case 'Uint32Array':
      return new Uint32Array(target);
    case 'Uint16Array':
      return new Uint16Array(target);
    case 'Uint8Array':
      return new Uint8Array(target);
    case 'Uint8ClampedArray':
      return new Uint8ClampedArray(target);
    case 'Int32Array':
      return new Int32Array(target);
    case 'Int16Array':
      return new Int16Array(target);
    case 'Int8Array':
      return new Int8Array(target);
  }
}

export function computeGeometryByteLength(geo: THREE.BufferGeometry): number {
  let bytes = 0;
  for (const attr of Object.values(geo.attributes)) {
    if (!attr || (attr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
    const arr = attr.array as ArrayBufferView | undefined;
    if (arr && typeof arr.byteLength === 'number') bytes += arr.byteLength;
  }
  if (geo.index) {
    const arr = geo.index.array as ArrayBufferView | undefined;
    if (arr && typeof arr.byteLength === 'number') bytes += arr.byteLength;
  }
  return bytes;
}

function hasMorphAttributes(geo: THREE.BufferGeometry): boolean {
  const morphs = geo.morphAttributes;
  if (!morphs) return false;
  for (const list of Object.values(morphs)) {
    if (Array.isArray(list) && list.length > 0) return true;
  }
  return false;
}

/**
 * Serialize a single `THREE.BufferGeometry` into a structured-clone-friendly
 * snapshot with exact copied typed-array buffers. Returns `null` when the
 * geometry is marked shared/non-cacheable or uses unsupported interleaved/morph buffers.
 */
export function serializeBufferGeometry(
  geo: THREE.BufferGeometry,
  options: { maxBytes?: number; minVertices?: number } = {}
): SerializedGeometry | null {
  if (!geo || geo.userData?.sharedResource || geo.userData?.noCache) return null;
  if (hasMorphAttributes(geo)) return null;

  const posAttr = geo.getAttribute('position');
  if (!posAttr || (posAttr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
    return null;
  }
  const minVerts = options.minVertices ?? 1;
  if (posAttr.count < minVerts) return null;

  const maxBytes = options.maxBytes ?? MAX_SINGLE_GEOMETRY_BYTES;
  const attributes: Record<string, SerializedAttribute> = {};
  let byteLength = 0;

  for (const [name, rawAttr] of Object.entries(geo.attributes)) {
    if (!rawAttr || (rawAttr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
      return null;
    }
    const attr = rawAttr as THREE.BufferAttribute;
    const tag = getTypedArrayTag(attr.array);
    if (!tag) return null;
    const view = attr.array as ArrayBufferView;
    byteLength += view.byteLength;
    if (byteLength > maxBytes) return null;
    attributes[name] = {
      type: tag,
      itemSize: attr.itemSize,
      normalized: attr.normalized,
      buffer: copyViewBuffer(view),
    };
  }

  let index: SerializedIndex | undefined;
  let indexCount = 0;
  if (geo.index) {
    const idxArr = geo.index.array;
    const idxType: 'Uint16Array' | 'Uint32Array' | null =
      idxArr instanceof Uint16Array
        ? 'Uint16Array'
        : idxArr instanceof Uint32Array
          ? 'Uint32Array'
          : null;
    if (!idxType) return null;
    byteLength += idxArr.byteLength;
    if (byteLength > maxBytes) return null;
    index = {
      type: idxType,
      buffer: copyViewBuffer(idxArr),
    };
    indexCount = geo.index.count;
  }

  const groups =
    geo.groups.length > 0
      ? geo.groups.map((g) => ({
          start: g.start,
          count: g.count,
          ...(g.materialIndex !== undefined ? { materialIndex: g.materialIndex } : {}),
        }))
      : undefined;

  const boundingBox = geo.boundingBox
    ? ([
        geo.boundingBox.min.x,
        geo.boundingBox.min.y,
        geo.boundingBox.min.z,
        geo.boundingBox.max.x,
        geo.boundingBox.max.y,
        geo.boundingBox.max.z,
      ] as const)
    : undefined;

  const boundingSphere = geo.boundingSphere
    ? ([
        geo.boundingSphere.center.x,
        geo.boundingSphere.center.y,
        geo.boundingSphere.center.z,
        geo.boundingSphere.radius,
      ] as const)
    : undefined;

  const hasCustomDrawRange =
    geo.drawRange.start !== 0 ||
    (geo.drawRange.count !== Infinity && Number.isFinite(geo.drawRange.count));

  return {
    attributes,
    ...(index ? { index } : {}),
    ...(groups ? { groups } : {}),
    ...(boundingBox ? { boundingBox } : {}),
    ...(boundingSphere ? { boundingSphere } : {}),
    ...(hasCustomDrawRange
      ? { drawRange: { start: geo.drawRange.start, count: geo.drawRange.count } }
      : {}),
    positionCount: posAttr.count,
    indexCount,
    byteLength,
    ...(geo.userData?.surfaceBaked ? { surfaceBaked: true } : {}),
  };
}

/**
 * Reconstruct a fresh `THREE.BufferGeometry` from serialized buffers.
 * Clones backing ArrayBuffers by default so callers can mutate or dispose
 * the returned geometry safely without corrupting the cache entry.
 */
export function deserializeBufferGeometry(
  data: SerializedGeometry,
  cloneBuffers = true
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(data.attributes)) {
    const arr = constructTypedArray(attr.type, attr.buffer, cloneBuffers);
    geo.setAttribute(name, new THREE.BufferAttribute(arr, attr.itemSize, attr.normalized));
  }
  if (data.index) {
    const idxArr = constructTypedArray(data.index.type, data.index.buffer, cloneBuffers) as
      | Uint16Array
      | Uint32Array;
    geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
  }
  if (data.groups) {
    for (let i = 0; i < data.groups.length; i++) {
      const g = data.groups[i];
      geo.addGroup(g.start, g.count, g.materialIndex);
    }
  }
  if (data.boundingBox) {
    const [minX, minY, minZ, maxX, maxY, maxZ] = data.boundingBox;
    geo.boundingBox = new THREE.Box3(
      new THREE.Vector3(minX, minY, minZ),
      new THREE.Vector3(maxX, maxY, maxZ)
    );
  }
  if (data.boundingSphere) {
    const [cx, cy, cz, r] = data.boundingSphere;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
  }
  if (data.drawRange) {
    geo.setDrawRange(data.drawRange.start, data.drawRange.count);
  }
  if (data.surfaceBaked) {
    geo.userData.surfaceBaked = true;
  }
  return geo;
}

function setMemoryEntry(record: CacheRecord): void {
  const existing = memoryCache.get(record.key);
  if (existing) {
    memoryBytes -= existing.byteLength;
    memoryCache.delete(record.key);
  }
  if (record.byteLength > memoryMaxBytes) return;
  while (memoryBytes + record.byteLength > memoryMaxBytes && memoryCache.size > 0) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    const evicted = memoryCache.get(oldestKey);
    memoryCache.delete(oldestKey);
    if (evicted) memoryBytes -= evicted.byteLength;
  }
  memoryCache.set(record.key, record);
  memoryBytes += record.byteLength;
}

function touchMemoryEntry(record: CacheRecord): void {
  record.lastUsedAt = Date.now();
  memoryCache.delete(record.key);
  memoryCache.set(record.key, record);
}

/** Configure the in-memory serialized geometry LRU byte ceiling (e.g. tighter on mobile). */
export function setGeometryMemoryBudgetBytes(bytes: number): void {
  memoryMaxBytes = Math.max(0, Math.floor(bytes));
  while (memoryBytes > memoryMaxBytes && memoryCache.size > 0) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    const evicted = memoryCache.get(oldestKey);
    memoryCache.delete(oldestKey);
    if (evicted) memoryBytes -= evicted.byteLength;
  }
}

function openGeometryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME);
          store.createIndex(GROUP_INDEX_NAME, 'groupKey', { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

function isValidRecord(val: unknown, expectedKey?: string): val is StoredGeometryRecord {
  if (!val || typeof val !== 'object') return false;
  const rec = val as Partial<StoredGeometryRecord>;
  if (typeof rec.key !== 'string' || typeof rec.signature !== 'string') return false;
  if (expectedKey !== undefined && rec.key !== expectedKey) return false;
  if (rec.signature !== makeSignature(rec.key)) return false;
  if (!rec.data || typeof rec.data !== 'object' || !rec.data.attributes) return false;
  return typeof rec.byteLength === 'number' && rec.byteLength > 0;
}

function isValidEntry(val: unknown, key: string): val is CacheRecord {
  if (isValidRecord(val, key)) return true;
  const row = val as Partial<LandmarkRecord> | undefined;
  return (
    !!row &&
    row.key === key &&
    row.signature === makeSignature(key) &&
    !!row.landmark &&
    typeof row.landmark.input === 'string' &&
    Array.isArray(row.landmark.colors) &&
    Array.isArray(row.landmark.instances) &&
    Array.isArray(row.landmark.batches) &&
    typeof row.byteLength === 'number' &&
    row.byteLength > 0
  );
}

// The entire bake and all static batches are replaced in one transaction.
// A single key read avoids walking a cursor for every mesh on the critical path.
const loadingLandmarks = new Map<string, Promise<void>>();
export function preloadLandmark(key: string): Promise<void> {
  if (memoryMaxBytes <= 0 || memoryCache.has(key)) return Promise.resolve();
  const pending = loadingLandmarks.get(key);
  if (pending) return pending;
  const task = openGeometryDb()
    .then((db) => {
      if (!db) return;
      return new Promise<void>((resolve) => {
        try {
          const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
          req.onsuccess = () => {
            const row = req.result;
            if (!memoryCache.has(key) && isValidEntry(row, key) && 'landmark' in row)
              setMemoryEntry(row);
            resolve();
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    })
    .finally(() => loadingLandmarks.delete(key));
  loadingLandmarks.set(key, task);
  return task;
}

export function cachedLandmark(key: string) {
  const row = memoryCache.get(key);
  if (!row || !('landmark' in row)) return;
  touchMemoryEntry(row);
  return row.landmark;
}

export function storeLandmark(key: string, groupKey: string, landmark: LandmarkSnapshot) {
  let byteLength = landmark.input.length * 2;
  for (const data of [...landmark.colors, ...landmark.instances])
    byteLength += data?.byteLength ?? 0;
  if (byteLength > memoryMaxBytes) return;
  // Keep the full bake even if optional pre-merged buffers exceed the device budget.
  const batches = landmark.batches.filter((batch) => {
    const size = batch.data.byteLength + batch.key.length * 2;
    if (byteLength + size > memoryMaxBytes) return false;
    byteLength += size;
    return true;
  });
  const record: LandmarkRecord = {
    key,
    groupKey,
    signature: makeSignature(key),
    lastUsedAt: Date.now(),
    byteLength,
    landmark: { ...landmark, batches },
  };
  setMemoryEntry(record);
  enqueueWrite(async () => {
    // IndexedDB clones the entire record synchronously at put(). Yield the
    // reveal frame before submitting multi-megabyte landmark snapshots.
    if (typeof requestIdleCallback === 'function')
      await new Promise<void>((resolve) => requestIdleCallback(() => resolve(), { timeout: 600 }));
    return persistRecord(record);
  });
}

function enqueueWrite(task: () => Promise<void>): void {
  writeQueue = writeQueue.then(task, task);
}

async function persistRecord(record: CacheRecord): Promise<void> {
  const db = await openGeometryDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record, record.key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // QuotaExceededError or private browsing restriction — skip persistence silently.
  }
}

async function touchRecordInDb(key: string, lastUsedAt: number): Promise<void> {
  const db = await openGeometryDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result;
        if (isValidRecord(rec, key)) {
          rec.lastUsedAt = lastUsedAt;
          store.put(rec, key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Best-effort LRU timestamp update.
  }
}

/** Synchronous lookup for an individual geometry already hydrated in memory. */
export function getCachedGeometry(key: string): THREE.BufferGeometry | null {
  const rec = memoryCache.get(key);
  if (!rec || !('data' in rec)) return null;
  touchMemoryEntry(rec);
  return deserializeBufferGeometry(rec.data, true);
}

/** Read a single geometry from memory or IndexedDB, returning a fresh `BufferGeometry` on hit. */
export async function loadCachedGeometry(key: string): Promise<THREE.BufferGeometry | null> {
  const memHit = memoryCache.get(key);
  if (memHit && 'data' in memHit) {
    touchMemoryEntry(memHit);
    return deserializeBufferGeometry(memHit.data, true);
  }
  const db = await openGeometryDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const val = req.result;
        if (!isValidRecord(val, key)) {
          resolve(null);
          return;
        }
        val.lastUsedAt = Date.now();
        setMemoryEntry(val);
        enqueueWrite(() => touchRecordInDb(key, val.lastUsedAt));
        resolve(deserializeBufferGeometry(val.data, true));
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Hydrate specific geometry keys from IndexedDB into the in-memory LRU cache. */
export async function preloadGeometryKeys(keys: readonly string[]): Promise<number> {
  if (memoryMaxBytes <= 0) return 0;
  const missing = keys.filter((k) => !memoryCache.has(k));
  if (missing.length === 0) return 0;
  const db = await openGeometryDb();
  if (!db) return 0;
  return new Promise<number>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const now = Date.now();
      let loaded = 0;
      let pending = missing.length;
      const done = () => {
        pending--;
        if (pending <= 0) resolve(loaded);
      };
      for (let i = 0; i < missing.length; i++) {
        const key = missing[i];
        const req = store.get(key);
        req.onsuccess = () => {
          const val = req.result;
          if (isValidRecord(val, key)) {
            val.lastUsedAt = now;
            setMemoryEntry(val);
            loaded++;
          }
          done();
        };
        req.onerror = done;
      }
      tx.onerror = () => resolve(loaded);
      tx.onabort = () => resolve(loaded);
    } catch {
      resolve(0);
    }
  });
}

/** Preload all persisted individual geometries belonging to a landmark/group key. */
export async function preloadGroupGeometries(groupKey: string): Promise<number> {
  if (memoryMaxBytes <= 0) return 0;
  const db = await openGeometryDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const source = store.indexNames.contains(GROUP_INDEX_NAME)
        ? store.index(GROUP_INDEX_NAME).openCursor(IDBKeyRange.only(groupKey))
        : store.openCursor();
      let loaded = 0;
      const now = Date.now();
      source.onsuccess = () => {
        const cursor = source.result;
        if (!cursor) {
          resolve(loaded);
          return;
        }
        const val = cursor.value;
        if (isValidRecord(val) && val.groupKey === groupKey) {
          if (!memoryCache.has(val.key)) {
            val.lastUsedAt = now;
            setMemoryEntry(val);
            loaded++;
          }
        }
        cursor.continue();
      };
      source.onerror = () => resolve(loaded);
    } catch {
      resolve(0);
    }
  });
}

/**
 * Serialize and cache an individual `THREE.BufferGeometry` in memory and persist
 * it to IndexedDB in the background. Returns `false` if skipped (shared/tiny/oversized).
 */
export function storeCachedGeometry(
  key: string,
  geometry: THREE.BufferGeometry,
  groupKey = 'standalone',
  options: { maxBytes?: number; minVertices?: number } = {}
): boolean {
  const serialized = serializeBufferGeometry(geometry, options);
  if (!serialized) return false;
  const record: StoredGeometryRecord = {
    signature: makeSignature(key),
    key,
    groupKey,
    byteLength: serialized.byteLength,
    lastUsedAt: Date.now(),
    data: serialized,
  };
  setMemoryEntry(record);
  enqueueWrite(() => persistRecord(record));
  return true;
}

/**
 * Load an individual 3D geometry from the IndexedDB cache or run `loader()` once
 * on a miss, deduplicating concurrent requests and persisting the result for future sessions.
 */
export async function fetchAndCacheGeometry(
  urlOrKey: string,
  loader: () => Promise<THREE.BufferGeometry>,
  options: FetchGeometryOptions = {}
): Promise<THREE.BufferGeometry> {
  const key =
    urlOrKey.startsWith('geom:') || urlOrKey.startsWith('url:')
      ? urlOrKey
      : buildUrlGeometryCacheKey(urlOrKey);

  if (!options.forceRefresh) {
    const cached = await loadCachedGeometry(key);
    if (cached) return cached;
  }

  const pending = inFlightLoads.get(key);
  if (pending) {
    const shared = await pending;
    return shared.clone();
  }

  const task = loader()
    .then((geo) => {
      storeCachedGeometry(key, geo, options.groupKey ?? 'network');
      return geo;
    })
    .finally(() => {
      inFlightLoads.delete(key);
    });

  inFlightLoads.set(key, task);
  return task;
}

interface MeshPathEntry {
  readonly mesh: THREE.Mesh;
  readonly key: string;
}

function collectEligibleMeshes(
  groupKey: string,
  root: THREE.Object3D,
  refCounts?: Map<THREE.BufferGeometry, number>
): MeshPathEntry[] {
  const entries: MeshPathEntry[] = [];
  const visit = (node: THREE.Object3D, path: string): void => {
    if (node instanceof THREE.Mesh && node.geometry) {
      if (refCounts) {
        refCounts.set(node.geometry, (refCounts.get(node.geometry) ?? 0) + 1);
      }
      if (
        !(node instanceof THREE.InstancedMesh) &&
        !(node as THREE.SkinnedMesh).isSkinnedMesh &&
        !node.userData?.noCache
      ) {
        entries.push({ mesh: node, key: buildGeometryCacheKey(groupKey, path) });
      }
    }
    const children = node.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const segment = child.name ? `${child.name}#${i}` : `${i}`;
      visit(child, path ? `${path}/${segment}` : segment);
    }
  };
  visit(root, '');
  return entries;
}

function canRestoreIntoGeometry(
  cached: SerializedGeometry,
  current: THREE.BufferGeometry
): boolean {
  const currentPos = current.getAttribute('position');
  if (!currentPos || currentPos.count !== cached.positionCount) return false;
  const currentIdxCount = current.index ? current.index.count : 0;
  if (currentIdxCount !== cached.indexCount) return false;
  for (const [attrName, attr] of Object.entries(current.attributes)) {
    if (attrName === 'color') continue;
    const saved = cached.attributes[attrName];
    if (!saved || saved.itemSize !== attr.itemSize) return false;
  }
  return true;
}

/**
 * Persist eligible individual non-shared geometries inside a landmark group to
 * IndexedDB in the background so future sessions can restore baked buffers.
 */
export function persistGroupGeometries(
  groupKey: string,
  root: THREE.Object3D,
  options: PersistGroupOptions = {}
): number {
  const minVertices = options.minVertices ?? MIN_CACHE_VERTICES;
  const maxEntries = options.maxEntriesPerGroup ?? 64;
  const entries = collectEligibleMeshes(groupKey, root);
  const seenGeos = new Set<THREE.BufferGeometry>();
  let stored = 0;

  for (let i = 0; i < entries.length && stored < maxEntries; i++) {
    const { mesh, key } = entries[i];
    const geo = mesh.geometry;
    if (seenGeos.has(geo)) continue;
    seenGeos.add(geo);
    if (memoryCache.has(key)) continue;
    if (storeCachedGeometry(key, geo, groupKey, { minVertices })) {
      stored++;
    }
  }
  return stored;
}

/**
 * Persist eligible geometries in small time-sliced chunks so buffer cloning
 * never creates a long task on mobile devices during navigation or transitions.
 */
export function persistGroupGeometriesSliced(
  groupKey: string,
  root: THREE.Object3D,
  options: PersistGroupOptions & {
    readonly budgetMs?: number;
    readonly shouldContinue?: () => boolean;
  } = {}
): () => void {
  const minVertices = options.minVertices ?? MIN_CACHE_VERTICES;
  const maxEntries = options.maxEntriesPerGroup ?? 64;
  const budgetMs = Math.max(0.5, options.budgetMs ?? 2.5);
  const entries = collectEligibleMeshes(groupKey, root);
  const seenGeos = new Set<THREE.BufferGeometry>();
  let cursor = 0;
  let stored = 0;
  let cancelled = false;
  let timerId: number | null = null;

  const step = () => {
    timerId = null;
    if (cancelled || (options.shouldContinue && !options.shouldContinue())) return;
    const deadline =
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) + budgetMs;
    while (cursor < entries.length && stored < maxEntries) {
      const { mesh, key } = entries[cursor++];
      const geo = mesh.geometry;
      if (seenGeos.has(geo)) continue;
      seenGeos.add(geo);
      if (memoryCache.has(key)) continue;
      if (storeCachedGeometry(key, geo, groupKey, { minVertices })) {
        stored++;
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now >= deadline) break;
    }
    if (!cancelled && cursor < entries.length && stored < maxEntries) {
      timerId = window.setTimeout(step, 8);
    }
  };

  if (typeof window !== 'undefined') {
    timerId = window.setTimeout(step, 0);
  } else {
    step();
  }

  return () => {
    cancelled = true;
    if (timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timerId);
      timerId = null;
    }
  };
}

/**
 * Swap freshly constructed static meshes with already-preloaded cached geometries
 * (including pre-baked vertex colours and bounds) when their vertex/index layout matches.
 */
export function restoreGroupGeometries(groupKey: string, root: THREE.Object3D): RestoreGroupResult {
  const refCounts = new Map<THREE.BufferGeometry, number>();
  const entries = collectEligibleMeshes(groupKey, root, refCounts);
  const restoredBakedMeshes: THREE.Mesh[] = [];
  if (entries.length === 0) return { restoredCount: 0, bytesSaved: 0, restoredBakedMeshes };

  const toDispose = new Set<THREE.BufferGeometry>();
  let restoredCount = 0;
  let bytesSaved = 0;

  for (let i = 0; i < entries.length; i++) {
    const { mesh, key } = entries[i];
    const rec = memoryCache.get(key);
    if (!rec || !('data' in rec)) continue;
    const current = mesh.geometry;
    if (current.userData?.sharedResource || current.userData?.surfaceBaked) continue;
    if (!canRestoreIntoGeometry(rec.data, current)) continue;

    touchMemoryEntry(rec);
    const restored = deserializeBufferGeometry(rec.data, true);
    mesh.geometry = restored;
    restoredCount++;
    bytesSaved += rec.byteLength;
    if (restored.userData.surfaceBaked && restored.getAttribute('color')) {
      restoredBakedMeshes.push(mesh);
    }

    const remaining = (refCounts.get(current) ?? 1) - 1;
    refCounts.set(current, remaining);
    if (remaining <= 0) toDispose.add(current);
  }

  for (const geo of toDispose) {
    if (!geo.userData?.sharedResource) geo.dispose();
  }

  return { restoredCount, bytesSaved, restoredBakedMeshes };
}

/** Inspect persisted individual 3D model geometries stored in IndexedDB. */
export async function inspectGeometryCache(): Promise<GeometryCacheStats> {
  const db = await openGeometryDb();
  if (!db) {
    return {
      memoryCount: memoryCache.size,
      memoryBytes,
      storedCount: 0,
      staleCount: 0,
      groupCount: 0,
      estimatedBytes: 0,
    };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      let storedCount = 0;
      let staleCount = 0;
      let estimatedBytes = 0;
      const groups = new Set<string>();

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve({
            memoryCount: memoryCache.size,
            memoryBytes,
            storedCount,
            staleCount,
            groupCount: groups.size,
            estimatedBytes,
          });
          return;
        }
        storedCount++;
        const keyStr = String(cursor.key);
        const val = cursor.value as StoredGeometryRecord | undefined;
        if (!isValidEntry(val, keyStr)) {
          staleCount++;
        } else {
          estimatedBytes += val.byteLength;
          groups.add(val.groupKey);
        }
        cursor.continue();
      };
      req.onerror = () =>
        resolve({
          memoryCount: memoryCache.size,
          memoryBytes,
          storedCount: 0,
          staleCount: 0,
          groupCount: 0,
          estimatedBytes: 0,
        });
    } catch {
      resolve({
        memoryCount: memoryCache.size,
        memoryBytes,
        storedCount: 0,
        staleCount: 0,
        groupCount: 0,
        estimatedBytes: 0,
      });
    }
  });
}

/**
 * Prune stale or least-recently-used individual 3D model geometries from IndexedDB
 * (respecting `maxEntries` and/or `maxBytes`), or clear the entire cache.
 */
export async function pruneGeometryCache(
  options: PruneGeometryCacheOptions = {}
): Promise<{ removedCount: number; freedBytes: number }> {
  await writeQueue;
  const db = await openGeometryDb();
  if (!db) {
    const removed = options.clearAll ? memoryCache.size : 0;
    const freed = options.clearAll ? memoryBytes : 0;
    if (options.clearAll) {
      memoryCache.clear();
      memoryBytes = 0;
      inFlightLoads.clear();
    }
    return { removedCount: removed, freedBytes: freed };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const valid: Array<{ key: IDBValidKey; bytes: number; lastUsedAt: number }> = [];
      const evictedKeys: string[] = [];
      const req = store.openCursor();
      let removedCount = 0;
      let freedBytes = 0;

      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const keyStr = String(cursor.key);
          const rawVal = cursor.value as Partial<StoredGeometryRecord> | undefined;
          const rawBytes = typeof rawVal?.byteLength === 'number' ? rawVal.byteLength : 0;
          const validEntry = isValidEntry(rawVal, keyStr);
          const bytes = validEntry ? rawVal.byteLength : rawBytes;
          if (options.clearAll || !validEntry) {
            cursor.delete();
            evictedKeys.push(keyStr);
            removedCount++;
            freedBytes += bytes;
          } else {
            valid.push({
              key: cursor.key,
              bytes: rawVal.byteLength,
              lastUsedAt: typeof rawVal.lastUsedAt === 'number' ? rawVal.lastUsedAt : 0,
            });
          }
          cursor.continue();
          return;
        }

        if (!options.clearAll) {
          const maxEntries =
            typeof options.maxEntries === 'number' ? Math.max(0, options.maxEntries) : Infinity;
          const maxBytes =
            typeof options.maxBytes === 'number' ? Math.max(0, options.maxBytes) : Infinity;
          if (Number.isFinite(maxEntries) || Number.isFinite(maxBytes)) {
            valid.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
            let remainingCount = valid.length;
            let remainingBytes = valid.reduce((sum, item) => sum + item.bytes, 0);
            for (let i = 0; i < valid.length; i++) {
              if (remainingCount <= maxEntries && remainingBytes <= maxBytes) break;
              const item = valid[i];
              store.delete(item.key);
              evictedKeys.push(String(item.key));
              removedCount++;
              freedBytes += item.bytes;
              remainingCount--;
              remainingBytes -= item.bytes;
            }
          }
        }
      };

      tx.oncomplete = () => {
        if (options.clearAll) {
          memoryCache.clear();
          memoryBytes = 0;
          inFlightLoads.clear();
        } else if (evictedKeys.length > 0) {
          for (let i = 0; i < evictedKeys.length; i++) {
            const mem = memoryCache.get(evictedKeys[i]);
            if (mem) {
              memoryCache.delete(evictedKeys[i]);
              memoryBytes = Math.max(0, memoryBytes - mem.byteLength);
            }
          }
        }
        resolve({ removedCount, freedBytes });
      };
      tx.onerror = () => resolve({ removedCount: 0, freedBytes: 0 });
      tx.onabort = () => resolve({ removedCount: 0, freedBytes: 0 });
    } catch {
      resolve({ removedCount: 0, freedBytes: 0 });
    }
  });
}

/** Flush any queued background IndexedDB writes (useful for tests and shutdown). */
export async function flushGeometryCacheWrites(): Promise<void> {
  await writeQueue;
}

/** Reset in-memory state and close cached DB handle (for deterministic unit tests). */
export async function resetGeometryCacheForTests(): Promise<void> {
  await writeQueue;
  memoryCache.clear();
  memoryBytes = 0;
  inFlightLoads.clear();
  memoryMaxBytes = DEFAULT_MEMORY_CACHE_MAX_BYTES;
  if (dbPromise) {
    const db = await dbPromise;
    db?.close();
    dbPromise = null;
  }
}
