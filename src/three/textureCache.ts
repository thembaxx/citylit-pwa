/**
 * Persistent cache for the deterministic procedural surface canvases.
 *
 * Generating the stone/plaster/roof/canvas/wood height maps (and their derived
 * normal + roughness maps) costs ~1M pixel iterations with several
 * transcendentals each. The results never change, so store the finished
 * canvases in IndexedDB and decode them at boot instead of recomputing them on
 * every visit. The getters in `shaders.ts` stay synchronous: this module only
 * pre-populates a canvas map they consult before falling back to generation.
 */

import { unpackSurface } from './surfaceCodec.ts';
import * as THREE from 'three';

const DB_NAME = 'citylit-textures-v1';
const STORE_NAME = 'proceduralTextures';
const CACHE_VERSION = 'v2';

interface StoredCanvas {
  signature: string;
  width: number;
  height: number;
  /** Raw RGBA pixels (structured-cloned), avoiding synchronous PNG codecs. */
  data: Uint8ClampedArray;
}

interface StoredBlob {
  signature: string;
  width: number;
  height: number;
  blob: Blob;
}

type StoredRecord = StoredCanvas | StoredBlob;

export interface ProceduralTextureOptions {
  readonly wrapS?: THREE.Wrapping;
  readonly wrapT?: THREE.Wrapping;
  readonly repeat?: readonly [number, number];
  readonly minFilter?: THREE.MinificationTextureFilter;
  readonly magFilter?: THREE.MagnificationTextureFilter;
  readonly generateMipmaps?: boolean;
  readonly anisotropy?: number;
  readonly colorSpace?: THREE.ColorSpace;
  readonly flipY?: boolean;
}

const canvasCache = new Map<string, HTMLCanvasElement>();
const rawPixelCache = new Map<string, { w: number; h: number; data: Uint8ClampedArray }>();
const bitmapCache = new Map<string, ImageBitmap>();
const inflightKeyReads = new Map<string, Promise<StoredRecord | null>>();
/** Session-level read-through promise cache in front of IndexedDB so views never re-read or re-decode twice. */
const texturePromiseCache = new Map<string, Promise<THREE.Texture>>();

let dbPromise: Promise<IDBDatabase | null> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function openTextureDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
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

function isStoredCanvas(value: unknown): value is StoredCanvas {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<StoredCanvas>;
  return (
    typeof record.signature === 'string' &&
    typeof record.width === 'number' &&
    typeof record.height === 'number' &&
    record.data instanceof Uint8ClampedArray &&
    record.data.length === record.width * record.height * 4
  );
}

function isStoredBlob(value: unknown): value is StoredBlob {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<StoredBlob>;
  return (
    typeof record.signature === 'string' &&
    typeof record.width === 'number' &&
    typeof record.height === 'number' &&
    typeof Blob !== 'undefined' &&
    record.blob instanceof Blob
  );
}

function canvasFromStored(record: StoredCanvas): HTMLCanvasElement | null {
  const pixels = new Uint8ClampedArray(record.data);
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = record.width;
  canvas.height = record.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(pixels, record.width, record.height), 0, 0);
  return canvas;
}

function createSurfaceCanvas(
  width: number,
  height: number
): OffscreenCanvas | HTMLCanvasElement | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

/**
 * Decode a stored procedural surface off the main thread when `createImageBitmap`
 * is supported, falling back cleanly to `OffscreenCanvas` or `HTMLCanvasElement`.
 */
async function decodeStoredImageSource(
  key: string,
  record: StoredRecord
): Promise<TexImageSource | null> {
  const cachedBitmap = bitmapCache.get(key);
  if (cachedBitmap) return cachedBitmap;

  if (typeof createImageBitmap === 'function') {
    try {
      let bitmap: ImageBitmap;
      if (isStoredBlob(record)) {
        bitmap = await createImageBitmap(record.blob, { imageOrientation: 'none' });
      } else {
        const pixels = new Uint8ClampedArray(record.data);
        const imageData = new ImageData(pixels, record.width, record.height);
        bitmap = await createImageBitmap(imageData, { imageOrientation: 'none' });
      }
      bitmapCache.set(key, bitmap);
      return bitmap;
    } catch {
      // Fall through to canvas decoding when createImageBitmap rejects ImageData/options.
    }
  }

  if (isStoredCanvas(record)) {
    const canvas = canvasCache.get(key) ?? createSurfaceCanvas(record.width, record.height);
    if (!canvas) return null;
    if (!canvasCache.has(key)) {
      const ctx = canvas.getContext('2d') as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null;
      if (!ctx) return null;
      const pixels = new Uint8ClampedArray(record.data);
      ctx.putImageData(new ImageData(pixels, record.width, record.height), 0, 0);
      if (typeof HTMLCanvasElement !== 'undefined' && canvas instanceof HTMLCanvasElement) {
        canvasCache.set(key, canvas);
      }
    }
    return canvas as TexImageSource;
  }
  return null;
}

function readStoredRecords(
  keys: readonly string[]
): Promise<Array<{ key: string; record: StoredRecord }>> {
  const uniqueKeys: string[] = [];
  const waiting: Array<Promise<{ key: string; record: StoredRecord } | null>> = [];
  for (const key of keys) {
    const pending = inflightKeyReads.get(key);
    if (pending) {
      waiting.push(pending.then((record) => (record ? { key, record } : null)));
    } else if (!uniqueKeys.includes(key)) {
      uniqueKeys.push(key);
    }
  }

  const storedBatch =
    uniqueKeys.length === 0
      ? Promise.resolve([] as Array<{ key: string; record: StoredRecord }>)
      : (async () => {
          const db = await openTextureDb();
          if (!db) return [];
          return new Promise<Array<{ key: string; record: StoredRecord }>>((resolve) => {
            try {
              const tx = db.transaction(STORE_NAME, 'readonly');
              const store = tx.objectStore(STORE_NAME);
              const hits: Array<{ key: string; record: StoredRecord }> = [];
              let pending = uniqueKeys.length;
              const done = () => {
                pending--;
                if (pending <= 0) resolve(hits);
              };
              for (let i = 0; i < uniqueKeys.length; i++) {
                const key = uniqueKeys[i];
                const req = store.get(key);
                req.onsuccess = () => {
                  const val = req.result as unknown;
                  if (
                    (isStoredCanvas(val) || isStoredBlob(val)) &&
                    val.signature === `${CACHE_VERSION}:${key}`
                  ) {
                    hits.push({ key, record: val });
                  }
                  done();
                };
                req.onerror = done;
              }
              tx.onerror = () => resolve(hits);
              tx.onabort = () => resolve(hits);
            } catch {
              resolve([]);
            }
          });
        })();

  const batchPromise = storedBatch.then(async (hits) => {
    const decoded = await Promise.all(
      hits.map(async (hit) => {
        const { record } = hit;
        if (!isStoredBlob(record) || record.blob.type !== 'application/gzip') return hit;
        const data = await unpackSurface(record.blob, record.width * record.height * 4);
        if (!data) return null;
        const { width, height, signature } = record;
        return { key: hit.key, record: { width, height, signature, data } };
      })
    );
    return decoded.filter((item) => item !== null);
  });
  for (const key of uniqueKeys) {
    const perKey = batchPromise.then(
      (hits) => hits.find((h) => h.key === key)?.record ?? null,
      () => null
    );
    inflightKeyReads.set(key, perKey);
    void perKey.finally(() => {
      if (inflightKeyReads.get(key) === perKey) inflightKeyReads.delete(key);
    });
  }

  if (waiting.length === 0) return batchPromise;
  return Promise.all([batchPromise, Promise.all(waiting)]).then(([fresh, reused]) => {
    const out = fresh.slice();
    for (const item of reused) {
      if (item) out.push(item);
    }
    return out;
  });
}

/** Fill the in-memory canvas map from any cached entries before builders run. */
export async function preloadProceduralCanvases(keys: readonly string[]): Promise<void> {
  const missing = keys.filter((k) => !canvasCache.has(k));
  if (missing.length === 0) return;
  const entries = await readStoredRecords(missing);
  for (const { key, record } of entries) {
    if (!isStoredCanvas(record)) continue;
    if (!rawPixelCache.has(key)) {
      rawPixelCache.set(key, { w: record.width, h: record.height, data: record.data });
    }
    if (!canvasCache.has(key)) {
      const canvas = canvasFromStored(record);
      if (canvas) canvasCache.set(key, canvas);
    }
  }
}

export function getCachedCanvas(key: string): HTMLCanvasElement | undefined {
  return canvasCache.get(key);
}

/** Return raw RGBA pixels hydrated from IndexedDB (avoids `getImageData` readbacks). */
export function getCachedPixels(
  key: string
): { w: number; h: number; data: Uint8ClampedArray } | undefined {
  return rawPixelCache.get(key);
}

/** Apply exact texture sampling properties without losing wrap/filtering/color space. */
function applyProceduralTextureOptions(
  texture: THREE.Texture,
  options?: ProceduralTextureOptions
): THREE.Texture {
  if (options?.wrapS !== undefined) texture.wrapS = options.wrapS;
  if (options?.wrapT !== undefined) texture.wrapT = options.wrapT;
  if (options?.repeat) texture.repeat.set(options.repeat[0], options.repeat[1]);
  const useMipmaps = options?.generateMipmaps !== false;
  texture.generateMipmaps = useMipmaps;
  texture.minFilter =
    options?.minFilter ?? (useMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter);
  texture.magFilter = options?.magFilter ?? THREE.LinearFilter;
  if (options?.anisotropy !== undefined)
    texture.anisotropy = Math.max(1, Math.floor(options.anisotropy));
  if (options?.colorSpace !== undefined) texture.colorSpace = options.colorSpace;
  texture.flipY = options?.flipY ?? true;
  texture.userData.sharedResource = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Read through the session-level `Map<string, Promise<THREE.Texture>>` in front
 * of IndexedDB, decoding off the main thread via `createImageBitmap` where
 * supported. Returns null only if the key is not cached in memory or IndexedDB.
 */
export function getOrLoadProceduralTexture(
  key: string,
  options?: ProceduralTextureOptions
): Promise<THREE.Texture | null> {
  const existing = texturePromiseCache.get(key);
  if (existing) return existing;

  const loadPromise = (async (): Promise<THREE.Texture> => {
    const memCanvas = canvasCache.get(key);
    if (memCanvas) {
      if (typeof createImageBitmap === 'function' && !bitmapCache.has(key)) {
        try {
          const bitmap = await createImageBitmap(memCanvas, { imageOrientation: 'none' });
          bitmapCache.set(key, bitmap);
          return applyProceduralTextureOptions(new THREE.Texture(bitmap), options);
        } catch {
          // Fall back to wrapping the canvas directly.
        }
      }
      const cachedBitmap = bitmapCache.get(key);
      const tex = cachedBitmap
        ? new THREE.Texture(cachedBitmap)
        : new THREE.CanvasTexture(memCanvas);
      return applyProceduralTextureOptions(tex, options);
    }

    const hits = await readStoredRecords([key]);
    const hit = hits.find((h) => h.key === key);
    if (!hit) {
      throw new Error(`missing procedural texture: ${key}`);
    }
    if (isStoredCanvas(hit.record) && !rawPixelCache.has(key)) {
      rawPixelCache.set(key, {
        w: hit.record.width,
        h: hit.record.height,
        data: hit.record.data,
      });
    }
    const source = await decodeStoredImageSource(key, hit.record);
    if (!source) {
      throw new Error(`decode failed for procedural texture: ${key}`);
    }
    const tex =
      typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement
        ? new THREE.CanvasTexture(source)
        : new THREE.Texture(source);
    return applyProceduralTextureOptions(tex, options);
  })();

  texturePromiseCache.set(key, loadPromise);
  return loadPromise.catch(() => {
    if (texturePromiseCache.get(key) === loadPromise) texturePromiseCache.delete(key);
    return null;
  });
}

/** Remember a ready procedural texture in the session promise cache. */
export function registerProceduralTexture(key: string, texture: THREE.Texture): void {
  texture.userData.sharedResource = true;
  if (!texturePromiseCache.has(key)) {
    texturePromiseCache.set(key, Promise.resolve(texture));
  }
}

/** Warm a batch of procedural texture entries into the in-memory promise cache. */
export async function warmProceduralTextures(
  keys: readonly string[],
  optionsByKey?: Readonly<Record<string, ProceduralTextureOptions>>
): Promise<void> {
  const uncached = keys.filter((k) => !texturePromiseCache.has(k));
  if (uncached.length === 0) return;
  await Promise.all(uncached.map((key) => getOrLoadProceduralTexture(key, optionsByKey?.[key])));
}

/** Remember a generated canvas for this session and persist it in the background. */
export function storeGeneratedCanvas(
  key: string,
  canvas: HTMLCanvasElement,
  image: ImageData
): void {
  canvasCache.set(key, canvas);
  writeQueue = writeQueue.then(() => persistCanvas(key, image));
}

// The write queue serializes requests, so one short-lived worker serves the batch.
let encoder: Worker | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
function stopEncoder() {
  encoder?.terminate();
  encoder = undefined;
}
async function compressSurface(image: ImageData): Promise<Blob | null> {
  if (
    image.data.byteLength < 65536 ||
    typeof Worker === 'undefined' ||
    typeof CompressionStream === 'undefined' ||
    typeof DecompressionStream === 'undefined'
  )
    return null;
  clearTimeout(idleTimer);
  return new Promise((resolve) => {
    const failed = () => {
      clearTimeout(timeout);
      stopEncoder();
      resolve(null);
    };
    const timeout = setTimeout(failed, 3000);
    try {
      encoder ??= new Worker(new URL('../workers/surface.worker.ts', import.meta.url), {
        type: 'module',
      });
      encoder.onerror = failed;
      encoder.onmessageerror = failed;
      encoder.onmessage = ({ data }: MessageEvent<Blob | null>) => {
        clearTimeout(timeout);
        idleTimer = setTimeout(stopEncoder, 1500);
        resolve(data);
      };
      encoder.postMessage(new Blob([image.data]));
    } catch {
      failed();
    }
  });
}
async function persistCanvas(key: string, image: ImageData): Promise<void> {
  const db = await openTextureDb();
  if (!db) return;
  try {
    const blob = await compressSurface(image);
    const entry: StoredRecord = {
      signature: `${CACHE_VERSION}:${key}`,
      width: image.width,
      height: image.height,
      ...(blob ? { blob } : { data: image.data }),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Storage is an optimisation; generation still works without it.
  }
}

export interface TextureCacheStats {
  readonly memoryCount: number;
  readonly storedCount: number;
  readonly staleCount: number;
  readonly estimatedBytes: number;
}

/** Inspect persisted procedural 3D surface maps stored in IndexedDB. */
export async function inspectProceduralTextureCache(): Promise<TextureCacheStats> {
  const db = await openTextureDb();
  if (!db) {
    return {
      memoryCount: canvasCache.size,
      storedCount: 0,
      staleCount: 0,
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
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve({
            memoryCount: canvasCache.size,
            storedCount,
            staleCount,
            estimatedBytes,
          });
          return;
        }
        storedCount++;
        const key = String(cursor.key);
        const val = cursor.value as StoredRecord | undefined;
        if (
          (!isStoredCanvas(val) && !isStoredBlob(val)) ||
          val.signature !== `${CACHE_VERSION}:${key}`
        )
          staleCount++;
        if (isStoredCanvas(val)) estimatedBytes += val.data.byteLength;
        else if (isStoredBlob(val)) estimatedBytes += val.blob.size;
        cursor.continue();
      };
      req.onerror = () =>
        resolve({
          memoryCount: canvasCache.size,
          storedCount: 0,
          staleCount: 0,
          estimatedBytes: 0,
        });
    } catch {
      resolve({ memoryCount: canvasCache.size, storedCount: 0, staleCount: 0, estimatedBytes: 0 });
    }
  });
}

function clearMemoryCaches(): void {
  canvasCache.clear();
  rawPixelCache.clear();
  inflightKeyReads.clear();
  texturePromiseCache.clear();
  for (const bitmap of bitmapCache.values()) {
    try {
      bitmap.close();
    } catch {
      // Ignore already-closed bitmaps.
    }
  }
  bitmapCache.clear();
}

/** Prune stale or excess cached 3D procedural textures, or clear all cached textures. */
export async function pruneProceduralTextureCache(
  options: { maxEntries?: number; clearAll?: boolean } = {}
): Promise<{ removedCount: number; freedBytes: number }> {
  await writeQueue;
  const db = await openTextureDb();
  if (!db) {
    const memCount = canvasCache.size;
    if (options.clearAll) clearMemoryCaches();
    return { removedCount: options.clearAll ? memCount : 0, freedBytes: 0 };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const entries: Array<{ key: IDBValidKey; bytes: number; stale: boolean }> = [];
      const req = store.openCursor();
      let removedCount = 0;
      let freedBytes = 0;

      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const keyStr = String(cursor.key);
          const val = cursor.value as StoredRecord | undefined;
          const bytes = isStoredCanvas(val)
            ? val.data.byteLength
            : isStoredBlob(val)
              ? val.blob.size
              : 0;
          const stale =
            (!isStoredCanvas(val) && !isStoredBlob(val)) ||
            val.signature !== `${CACHE_VERSION}:${keyStr}`;
          if (options.clearAll || stale) {
            cursor.delete();
            removedCount++;
            freedBytes += bytes;
          } else {
            entries.push({ key: cursor.key, bytes, stale: false });
          }
          cursor.continue();
          return;
        }

        if (
          !options.clearAll &&
          typeof options.maxEntries === 'number' &&
          options.maxEntries >= 0
        ) {
          const excess = entries.slice(options.maxEntries);
          for (const item of excess) {
            store.delete(item.key);
            removedCount++;
            freedBytes += item.bytes;
          }
        }
      };

      tx.oncomplete = () => {
        if (options.clearAll) clearMemoryCaches();
        resolve({ removedCount, freedBytes });
      };
      tx.onerror = () => resolve({ removedCount: 0, freedBytes: 0 });
      tx.onabort = () => resolve({ removedCount: 0, freedBytes: 0 });
    } catch {
      resolve({ removedCount: 0, freedBytes: 0 });
    }
  });
}
