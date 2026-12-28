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
const CACHE_VERSION = 'v1';

interface StoredCanvas {
  signature: string;
  dataUrl: string;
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

/** Fill the in-memory canvas map from any cached entries before builders run. */
export async function preloadProceduralCanvases(keys: readonly string[]): Promise<void> {
  const missing = keys.filter((k) => !canvasCache.has(k));
  if (missing.length === 0) return;
  const db = await openTextureDb();
  if (!db) return;
  const entries = await new Promise<Array<{ key: string; dataUrl: string }>>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const hits: Array<{ key: string; dataUrl: string }> = [];
      let pending = missing.length;
      const done = () => {
        pending--;
        if (pending <= 0) resolve(hits);
      };
      for (let i = 0; i < missing.length; i++) {
        const key = missing[i];
        const req = store.get(key);
        req.onsuccess = () => {
          const val = req.result as StoredCanvas | undefined;
          if (val && val.signature === `${CACHE_VERSION}:${key}`) {
            hits.push({ key, dataUrl: val.dataUrl });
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
  await Promise.all(
    entries.map(
      ({ key, dataUrl }) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            canvas.getContext('2d')?.drawImage(img, 0, 0);
            canvasCache.set(key, canvas);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = dataUrl;
        })
    )
  );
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
    const entry: StoredCanvas = {
      signature: `${CACHE_VERSION}:${key}`,
      dataUrl: canvas.toDataURL('image/png'),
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
        if (!val || val.signature !== `${CACHE_VERSION}:${key}`) staleCount++;
        if (typeof val?.dataUrl === 'string') estimatedBytes += val.dataUrl.length;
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
          const bytes = typeof val?.dataUrl === 'string' ? val.dataUrl.length : 0;
          const stale = !val || val.signature !== `${CACHE_VERSION}:${keyStr}`;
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
