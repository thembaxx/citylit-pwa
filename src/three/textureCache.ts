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

const canvasCache = new Map<string, HTMLCanvasElement>();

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

function canvasFromStored(record: StoredCanvas): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = record.width;
  canvas.height = record.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const pixels = new Uint8ClampedArray(record.data);
  ctx.putImageData(new ImageData(pixels, record.width, record.height), 0, 0);
  return canvas;
}

/** Fill the in-memory canvas map from any cached entries before builders run. */
export async function preloadProceduralCanvases(keys: readonly string[]): Promise<void> {
  const missing = keys.filter((k) => !canvasCache.has(k));
  if (missing.length === 0) return;
  const db = await openTextureDb();
  if (!db) return;
  const entries = await new Promise<Array<{ key: string; record: StoredCanvas }>>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const hits: Array<{ key: string; record: StoredCanvas }> = [];
      let pending = missing.length;
      const done = () => {
        pending--;
        if (pending <= 0) resolve(hits);
      };
      for (let i = 0; i < missing.length; i++) {
        const key = missing[i];
        const req = store.get(key);
        req.onsuccess = () => {
          const val = req.result as unknown;
          if (isStoredCanvas(val) && val.signature === `${CACHE_VERSION}:${key}`) {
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
  for (const { key, record } of entries) {
    const canvas = canvasFromStored(record);
    if (canvas) canvasCache.set(key, canvas);
  }
}

export function getCachedCanvas(key: string): HTMLCanvasElement | undefined {
  return canvasCache.get(key);
}

/** Remember a generated canvas for this session and persist it in the background. */
export function storeGeneratedCanvas(key: string, canvas: HTMLCanvasElement): void {
  canvasCache.set(key, canvas);
  writeQueue = writeQueue.then(() => persistCanvas(key, canvas));
}

async function persistCanvas(key: string, canvas: HTMLCanvasElement): Promise<void> {
  const db = await openTextureDb();
  if (!db) return;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width < 1 || canvas.height < 1) return;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const entry: StoredCanvas = {
      signature: `${CACHE_VERSION}:${key}`,
      width: canvas.width,
      height: canvas.height,
      data: image.data,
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
        const val = cursor.value as StoredCanvas | undefined;
        if (!isStoredCanvas(val) || val.signature !== `${CACHE_VERSION}:${key}`) staleCount++;
        if (isStoredCanvas(val)) estimatedBytes += val.data.byteLength;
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

/** Prune stale or excess cached 3D procedural textures, or clear all cached textures. */
export async function pruneProceduralTextureCache(
  options: { maxEntries?: number; clearAll?: boolean } = {}
): Promise<{ removedCount: number; freedBytes: number }> {
  await writeQueue;
  const db = await openTextureDb();
  if (!db) {
    const memCount = canvasCache.size;
    if (options.clearAll) canvasCache.clear();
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
          const val = cursor.value as StoredCanvas | undefined;
          const bytes = isStoredCanvas(val) ? val.data.byteLength : 0;
          const stale = !isStoredCanvas(val) || val.signature !== `${CACHE_VERSION}:${keyStr}`;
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
        if (options.clearAll) canvasCache.clear();
        resolve({ removedCount, freedBytes });
      };
      tx.onerror = () => resolve({ removedCount: 0, freedBytes: 0 });
      tx.onabort = () => resolve({ removedCount: 0, freedBytes: 0 });
    } catch {
      resolve({ removedCount: 0, freedBytes: 0 });
    }
  });
}
