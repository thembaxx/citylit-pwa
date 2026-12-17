import { LANDMARKS } from '../data/landmarks.ts';
import { resolveTheme } from '../lib/theme.ts';
import type { ThemeSetting } from '../types/citylit';

const DB_NAME = 'citylit-cache-v1';
const STORE_NAME = 'thumbnails';
const CACHE_VERSION = 'v2';

function getLandmarkSignature(): string {
  return `${CACHE_VERSION}:${LANDMARKS.length}:${LANDMARKS.map((l) => l.k).join('|')}`;
}

function openThumbDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

interface StoredThumbBundle {
  signature: string;
  items: Record<number, string>;
}

export async function loadCachedThumbnails(
  theme: ThemeSetting
): Promise<Record<number, string> | null> {
  const db = await openThumbDb();
  if (!db) return null;
  const sig = getLandmarkSignature();
  const resolvedTheme = resolveTheme(theme);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(`thumbs:${resolvedTheme}`);
      req.onsuccess = () => {
        const val = req.result as StoredThumbBundle | undefined;
        db.close();
        if (!val || val.signature !== sig || !val.items) {
          resolve(null);
          return;
        }
        resolve(val.items);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function saveCachedThumbnails(
  theme: ThemeSetting,
  items: Record<number, string>
): Promise<void> {
  const db = await openThumbDb();
  if (!db) return;
  const bundle: StoredThumbBundle = {
    signature: getLandmarkSignature(),
    items,
  };
  const resolvedTheme = resolveTheme(theme);
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(bundle, `thumbs:${resolvedTheme}`);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export interface ThumbnailCacheStats {
  readonly bundleCount: number;
  readonly staleBundleCount: number;
  readonly thumbnailCount: number;
  readonly estimatedBytes: number;
  readonly themes: readonly string[];
}

function estimateBundleBytes(bundle: StoredThumbBundle | undefined): number {
  if (!bundle?.items) return 0;
  let total = 0;
  for (const dataUrl of Object.values(bundle.items)) {
    if (typeof dataUrl === 'string') total += dataUrl.length;
  }
  return total;
}

/** Measure cached 3D diorama thumbnail bundles stored per theme in IndexedDB. */
export async function inspectThumbnailCache(): Promise<ThumbnailCacheStats> {
  const db = await openThumbDb();
  if (!db) {
    return {
      bundleCount: 0,
      staleBundleCount: 0,
      thumbnailCount: 0,
      estimatedBytes: 0,
      themes: [],
    };
  }
  const sig = getLandmarkSignature();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      let bundleCount = 0;
      let staleBundleCount = 0;
      let thumbnailCount = 0;
      let estimatedBytes = 0;
      const themes: string[] = [];

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          db.close();
          resolve({
            bundleCount,
            staleBundleCount,
            thumbnailCount,
            estimatedBytes,
            themes,
          });
          return;
        }
        const keyStr = String(cursor.key);
        const val = cursor.value as StoredThumbBundle | undefined;
        bundleCount++;
        if (keyStr.startsWith('thumbs:')) themes.push(keyStr.slice('thumbs:'.length));
        if (!val || val.signature !== sig || !val.items) staleBundleCount++;
        if (val?.items) thumbnailCount += Object.keys(val.items).length;
        estimatedBytes += estimateBundleBytes(val);
        cursor.continue();
      };
      req.onerror = () => {
        db.close();
        resolve({
          bundleCount: 0,
          staleBundleCount: 0,
          thumbnailCount: 0,
          estimatedBytes: 0,
          themes: [],
        });
      };
    } catch {
      db.close();
      resolve({
        bundleCount: 0,
        staleBundleCount: 0,
        thumbnailCount: 0,
        estimatedBytes: 0,
        themes: [],
      });
    }
  });
}

/** Prune outdated/non-active theme thumbnail sets or clear all cached 3D thumbnails. */
export async function pruneThumbnailCache(
  options: { keepTheme?: ThemeSetting; clearAll?: boolean } = {}
): Promise<{ removedCount: number; freedBytes: number }> {
  const db = await openThumbDb();
  if (!db) return { removedCount: 0, freedBytes: 0 };
  const sig = getLandmarkSignature();
  const keepKey = options.keepTheme ? `thumbs:${resolveTheme(options.keepTheme)}` : null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      let removedCount = 0;
      let freedBytes = 0;

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const keyStr = String(cursor.key);
        const val = cursor.value as StoredThumbBundle | undefined;
        const bytes = estimateBundleBytes(val);
        const stale = !val || val.signature !== sig || !val.items;
        const inactiveTheme = Boolean(keepKey && keyStr !== keepKey);
        if (options.clearAll || stale || inactiveTheme) {
          cursor.delete();
          removedCount++;
          freedBytes += bytes;
        }
        cursor.continue();
      };

      tx.oncomplete = () => {
        db.close();
        resolve({ removedCount, freedBytes });
      };
      tx.onerror = () => {
        db.close();
        resolve({ removedCount: 0, freedBytes: 0 });
      };
      tx.onabort = () => {
        db.close();
        resolve({ removedCount: 0, freedBytes: 0 });
      };
    } catch {
      db.close();
      resolve({ removedCount: 0, freedBytes: 0 });
    }
  });
}
