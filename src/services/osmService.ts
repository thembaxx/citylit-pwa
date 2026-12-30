/**
 * On-demand map data for the coordinate explorer.
 *
 * WorldCraft-style "generate where you stand": instead of shipping a baked
 * planet (or a fixed list of hand-authored landmarks), fetch a small patch of
 * real OpenStreetMap geometry plus elevation for the coordinates the user
 * asked for. Everything is converted into a local, metre-based X/Z plane so
 * the Three.js diorama builders can consume it directly.
 *
 * Network access is optional — every failure degrades to a tagged fallback
 * patch so the explorer still works offline (the PWA caches the app shell).
 */

import type { LatLon } from '../lib/formatCoordinates.ts';
export type { LatLon };
export { formatCoordinates } from '../lib/formatCoordinates.ts';

/** A point in the local tangent plane: X is east, Z is south, units are metres. */
export interface LocalPoint {
  x: number;
  z: number;
}

export interface OsmBuilding {
  id: number;
  outline: LocalPoint[];
  height: number;
  /** OSM building tag, e.g. "house", "church", "commercial". */
  kind: string;
  /** Selected raw tags consumed by osmSlice.ts for roof shape/colour/levels. */
  tags?: Record<string, string>;
}

export interface OsmRoad {
  id: number;
  path: LocalPoint[];
  kind: string;
  width: number;
}

export interface OsmArea {
  id: number;
  outline: LocalPoint[];
  kind: string;
}

export interface OsmPlaceData {
  center: LatLon;
  radiusM: number;
  /** Metres above sea level at the centre point. */
  elevationM: number;
  /** Local elevation samples (row-major 5x5 grid) in metres relative to centre. */
  relief: number[][];
  bounds: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  buildings: OsmBuilding[];
  roads: OsmRoad[];
  water: OsmArea[];
  green: OsmArea[];
  /** Where the geometry came from — used for the provenance line in the UI. */
  source: 'osm' | 'fallback';
  fetchedAt: number;
}

const MEMORY_CACHE = new Map<string, OsmPlaceData>();
const MEMORY_CACHE_SIZES = new Map<string, number>();
const GEO_CACHE = new Map<string, LatLon>();
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // OSM data is stable for weeks; be conservative.
const MAX_MEMORY_CACHE_ENTRIES = 12;
const MAX_MEMORY_CACHE_CHARS = 1_000_000;
const MAX_GEO_CACHE_ENTRIES = 64;
const OSM_STORAGE_PREFIX = 'cl-osm-';
const MAX_OSM_STORAGE_ENTRIES = 20;
const MAX_OSM_STORAGE_CHARS = 1_000_000;
const MAX_OSM_ENTRY_CHARS = 250_000;
const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';
const OVERPASS_MIRROR = 'https://overpass.kumi.systems/api/interpreter';
const ELEVATION_ENDPOINT = 'https://api.open-meteo.com/v1/elevation';
const GEOCODE_ENDPOINT = 'https://nominatim.openstreetmap.org/search';

const DEG_LAT_M = 110_540;
const DEG_LON_M = 111_320;

/** Accept "−33.9249, 18.4241", "33.9249 S, 18.4241 E", or "-33.9249 18.4241". */
export function parseCoordinateInput(input: string): LatLon | null {
  const raw = input.trim();
  if (!raw) return null;

  const split = raw.split(/[,;\s]+/).filter(Boolean);
  if (split.length < 2) return null;

  const parsePart = (value: string): number | null => {
    const match = value.trim().match(/^(-?\d+(?:\.\d+)?)\s*([NSEWnsew])?$/);
    if (!match) return null;
    const magnitude = Number(match[1]);
    const hemisphere = match[2]?.toUpperCase();
    if (hemisphere === 'S' || hemisphere === 'W') return -magnitude;
    return magnitude;
  };

  const lat = parsePart(split[0]);
  const lon = parsePart(split[1]);
  if (lat === null || lon === null) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

/** Nominatim lookups for named places. Results are cached and rate-limited by usage, not by a timer. */
export async function geocodePlace(query: string, signal?: AbortSignal): Promise<LatLon | null> {
  const key = query.trim().toLowerCase();
  if (!key) return null;
  const cached = GEO_CACHE.get(key);
  if (cached) {
    GEO_CACHE.delete(key);
    GEO_CACHE.set(key, cached);
    return cached;
  }

  const url = new URL(GEOCODE_ENDPOINT);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('q', key);
  url.searchParams.set('limit', '1');
  url.searchParams.set('countrycodes', 'za');
  url.searchParams.set('addressdetails', '0');

  const res = await fetchJson<Array<{ lat: string; lon: string }>>(
    url.toString(),
    withTimeout(signal, 7000)
  );
  const hit = res[0];
  if (!hit) return null;
  const found = { lat: Number(hit.lat), lon: Number(hit.lon) };
  if (!Number.isFinite(found.lat) || !Number.isFinite(found.lon)) return null;
  GEO_CACHE.delete(key);
  GEO_CACHE.set(key, found);
  while (GEO_CACHE.size > MAX_GEO_CACHE_ENTRIES) {
    const oldest = GEO_CACHE.keys().next().value;
    if (oldest === undefined) break;
    GEO_CACHE.delete(oldest);
  }
  return found;
}

/** Equirectangular projection around the centre — accurate enough for a 300–600 m diorama. */
export function toLocal(point: LatLon, center: LatLon): LocalPoint {
  const cosLat = Math.cos((center.lat * Math.PI) / 180);
  return {
    x: (point.lon - center.lon) * DEG_LON_M * cosLat,
    z: (point.lat - center.lat) * DEG_LAT_M,
  };
}

/** Bound every external request so an overloaded public API can't hang the UI. */
function withTimeout(signal?: AbortSignal, ms = 9000): AbortSignal {
  if (typeof AbortSignal.timeout !== 'function') return signal ?? new AbortController().signal;
  const timeout = AbortSignal.timeout(ms);
  if (signal && typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  return timeout;
}

async function fetchJson<T>(url: string, signal?: AbortSignal, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

interface OverpassNode {
  lat: number;
  lon: number;
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  geometry?: OverpassNode[];
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements: OverpassElement[];
}

function overpassQuery(center: LatLon, radiusM: number): string {
  const around = `around:${radiusM},${center.lat.toFixed(6)},${center.lon.toFixed(6)}`;
  return `[out:json][timeout:25];(
  way["building"](${around});
  relation["building"](${around});
  way["highway"](${around});
  way["natural"="water"](${around});
  way["waterway"](${around});
  way["landuse"~"^(grass|forest|meadow|park|residential)$"](${around});
  way["leisure"="park"](${around});
);out geom;`;
}

function parseElevation(area: OsmArea, center: LatLon): LatLon | null {
  if (!area.outline.length) return null;
  const centroid = area.outline.reduce(
    (acc, p) => ({ x: acc.x + p.x / area.outline.length, z: acc.z + p.z / area.outline.length }),
    { x: 0, z: 0 }
  );
  const cosLat = Math.cos((center.lat * Math.PI) / 180);
  return {
    lat: center.lat + centroid.z / DEG_LAT_M,
    lon: center.lon + centroid.x / (DEG_LON_M * cosLat),
  };
}

/** Open-Meteo elevation API — no key, shared with the existing weather service. */
async function loadElevation(points: LatLon[], signal?: AbortSignal): Promise<number[]> {
  if (!points.length) return [];
  const url = new URL(ELEVATION_ENDPOINT);
  url.searchParams.set('latitude', points.map((p) => p.lat.toFixed(5)).join(','));
  url.searchParams.set('longitude', points.map((p) => p.lon.toFixed(5)).join(','));
  const data = await fetchJson<{ elevation?: number[] }>(url.toString(), signal);
  const values = data.elevation ?? [];
  return points.map((_, i) => (Number.isFinite(values[i]) ? values[i] : 0));
}

function fallbackPatch(center: LatLon, radiusM: number): OsmPlaceData {
  const cosLat = Math.cos((center.lat * Math.PI) / 180);
  return {
    center,
    radiusM,
    elevationM: 0,
    relief: Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 0)),
    bounds: {
      minLat: center.lat - radiusM / DEG_LAT_M,
      maxLat: center.lat + radiusM / DEG_LAT_M,
      minLon: center.lon - radiusM / (DEG_LON_M * cosLat),
      maxLon: center.lon + radiusM / (DEG_LON_M * cosLat),
    },
    buildings: [],
    roads: [],
    water: [],
    green: [],
    source: 'fallback',
    fetchedAt: Date.now(),
  };
}

function cacheKey(center: LatLon, radiusM: number): string {
  return `${center.lat.toFixed(5)},${center.lon.toFixed(5)},${radiusM}`;
}

function rememberOsmPlace(
  key: string,
  data: OsmPlaceData,
  size = JSON.stringify(data).length
): void {
  MEMORY_CACHE.delete(key);
  MEMORY_CACHE_SIZES.delete(key);
  if (size > MAX_MEMORY_CACHE_CHARS) return;

  MEMORY_CACHE.set(key, data);
  MEMORY_CACHE_SIZES.set(key, size);
  for (const [cachedKey, cachedData] of MEMORY_CACHE) {
    if (Date.now() - cachedData.fetchedAt >= CACHE_TTL) {
      MEMORY_CACHE.delete(cachedKey);
      MEMORY_CACHE_SIZES.delete(cachedKey);
    }
  }
  let totalChars = [...MEMORY_CACHE_SIZES.values()].reduce((sum, chars) => sum + chars, 0);
  while (MEMORY_CACHE.size > MAX_MEMORY_CACHE_ENTRIES || totalChars > MAX_MEMORY_CACHE_CHARS) {
    const oldest = MEMORY_CACHE.keys().next().value;
    if (oldest === undefined) break;
    MEMORY_CACHE.delete(oldest);
    totalChars -= MEMORY_CACHE_SIZES.get(oldest) ?? 0;
    MEMORY_CACHE_SIZES.delete(oldest);
  }
}

/** Keep only recent OSM patches within a fixed origin-storage budget. */
function prunePersistentCache(key: string, incomingChars: number): boolean {
  if (incomingChars > MAX_OSM_ENTRY_CHARS || incomingChars > MAX_OSM_STORAGE_CHARS) {
    localStorage.removeItem(OSM_STORAGE_PREFIX + key);
    return false;
  }

  const now = Date.now();
  const entries: Array<{ key: string; storedAt: number; chars: number }> = [];
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
  for (const storageKey of keys) {
    if (!storageKey?.startsWith(OSM_STORAGE_PREFIX) || storageKey === OSM_STORAGE_PREFIX + key)
      continue;
    const raw = localStorage.getItem(storageKey);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as { t?: unknown; v?: unknown };
      const age = now - Number(parsed.t);
      if (!Number.isFinite(age) || age < 0 || age >= CACHE_TTL || !parsed.v) {
        localStorage.removeItem(storageKey);
        continue;
      }
      entries.push({ key: storageKey, storedAt: Number(parsed.t), chars: raw.length });
    } catch {
      localStorage.removeItem(storageKey);
    }
  }

  entries.sort((a, b) => b.storedAt - a.storedAt);
  let count = 1;
  let chars = incomingChars;
  for (const entry of entries) {
    if (count < MAX_OSM_STORAGE_ENTRIES && chars + entry.chars <= MAX_OSM_STORAGE_CHARS) {
      count++;
      chars += entry.chars;
    } else {
      localStorage.removeItem(entry.key);
    }
  }
  return true;
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (err && typeof err === 'object' && 'name' in err) {
    return (err as { name?: unknown }).name === 'AbortError';
  }
  return false;
}

/**
 * Warm an already-cached localStorage OSM entry into MEMORY_CACHE without
 * issuing any network requests (safe for idle prefetching).
 */
export function prefetchCachedOsmPlace(center: LatLon, radiusM = 400): OsmPlaceData | null {
  const key = cacheKey(center, radiusM);
  const cached = MEMORY_CACHE.get(key);
  if (cached && Date.now() - cached.fetchedAt >= 0 && Date.now() - cached.fetchedAt < CACHE_TTL) {
    rememberOsmPlace(key, cached, MEMORY_CACHE_SIZES.get(key));
    return cached;
  }
  if (typeof localStorage === 'undefined') return null;
  try {
    const storageKey = OSM_STORAGE_PREFIX + key;
    const stored = localStorage.getItem(storageKey);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as { t: number; v: OsmPlaceData };
    const age = Date.now() - parsed.t;
    if (Number.isFinite(age) && age >= 0 && age < CACHE_TTL && parsed.v) {
      rememberOsmPlace(key, parsed.v, stored.length);
      return parsed.v;
    }
    localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage read errors during opportunistic idle prefetch.
  }
  return null;
}

/**
 * Fetch a real patch of OSM geometry around a coordinate. All network errors
 * are swallowed and returned as a tagged fallback so callers can keep working.
 */
export async function loadOsmPlace(
  center: LatLon,
  radiusM = 400,
  signal?: AbortSignal
): Promise<OsmPlaceData> {
  const key = cacheKey(center, radiusM);
  const cached = MEMORY_CACHE.get(key);
  if (cached && Date.now() - cached.fetchedAt >= 0 && Date.now() - cached.fetchedAt < CACHE_TTL) {
    rememberOsmPlace(key, cached, MEMORY_CACHE_SIZES.get(key));
    return cached;
  }
  if (cached) {
    MEMORY_CACHE.delete(key);
    MEMORY_CACHE_SIZES.delete(key);
  }

  try {
    const storageKey = OSM_STORAGE_PREFIX + key;
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      const parsed = JSON.parse(stored) as { t: number; v: OsmPlaceData };
      const age = Date.now() - parsed.t;
      if (Number.isFinite(age) && age >= 0 && age < CACHE_TTL && parsed.v) {
        rememberOsmPlace(key, parsed.v, stored.length);
        return parsed.v;
      }
      localStorage.removeItem(storageKey);
    }
  } catch {
    // localStorage may be unavailable (private mode); ignore and refetch.
  }

  if (signal?.aborted) {
    return fallbackPatch(center, radiusM);
  }

  let data: OsmPlaceData;
  try {
    const query = overpassQuery(center, radiusM);
    // POST keeps long queries out of URLs and avoids cached-proxy issues.
    // Public Overpass instances are frequently overloaded; fail over to a mirror.
    const requestSignal = withTimeout(signal);
    const init: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ data: query }).toString(),
    };
    let response: OverpassResponse | null = null;
    for (const endpoint of [OVERPASS_ENDPOINT, OVERPASS_MIRROR]) {
      if (signal?.aborted) return fallbackPatch(center, radiusM);
      try {
        response = await fetchJson<OverpassResponse>(endpoint, requestSignal, init);
        break;
      } catch (err) {
        if (isAbortError(err, signal)) return fallbackPatch(center, radiusM);
        // Try the next instance before falling back to procedural geometry.
      }
    }
    if (signal?.aborted) return fallbackPatch(center, radiusM);
    if (!response) throw new Error('Overpass unavailable');

    const buildings: OsmBuilding[] = [];
    const roads: OsmRoad[] = [];
    const water: OsmArea[] = [];
    const green: OsmArea[] = [];

    for (const element of response.elements ?? []) {
      const geometry = element.geometry;
      if (!geometry?.length) continue;
      const path = geometry.map((node) => toLocal({ lat: node.lat, lon: node.lon }, center));
      const tags = element.tags ?? {};

      if (tags.building) {
        const heightTag = Number.parseFloat(tags['building:levels'] ?? '');
        const height = Number.isFinite(heightTag)
          ? Math.min(heightTag * 3, 60)
          : tags.building === 'house'
            ? 7
            : 11;
        buildings.push({
          id: element.id,
          outline: path,
          height,
          kind: tags.building,
          tags: {
            ...(tags['roof:shape'] ? { 'roof:shape': tags['roof:shape'] } : {}),
            ...(tags['building:colour'] ? { 'building:colour': tags['building:colour'] } : {}),
            ...(tags['building:levels'] ? { 'building:levels': tags['building:levels'] } : {}),
          },
        });
      } else if (tags.highway) {
        const width = tags.highway === 'primary' ? 11 : tags.highway === 'secondary' ? 8 : 5;
        roads.push({ id: element.id, path, kind: tags.highway, width });
      } else if (tags.natural === 'water' || tags.waterway || tags.water) {
        water.push({ id: element.id, outline: path, kind: tags.waterway ?? tags.water ?? 'water' });
      } else if (tags.landuse || tags.leisure === 'park') {
        green.push({
          id: element.id,
          outline: path,
          kind: tags.landuse ?? tags.leisure ?? 'green',
        });
      }
    }

    const cosLat = Math.cos((center.lat * Math.PI) / 180);
    // Sample elevation at the centre, at the four water/green centroids and at
    // the four corners of a 5x5 relief grid (25 points, one API call).
    const samplePoints: LatLon[] = [center];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) {
        const x = ((col - 2) / 2) * radiusM;
        const z = ((row - 2) / 2) * radiusM;
        samplePoints.push({
          lat: center.lat + z / DEG_LAT_M,
          lon: center.lon + x / (DEG_LON_M * cosLat),
        });
      }
    }
    const greenSamples = green.slice(0, 4).map((area) => parseElevation(area, center));
    const allSamples = [...samplePoints, ...greenSamples.filter((p): p is LatLon => p !== null)];
    if (signal?.aborted) return fallbackPatch(center, radiusM);
    let elevations: number[] = [];
    try {
      elevations = await loadElevation(allSamples, requestSignal);
    } catch (err) {
      if (isAbortError(err, signal)) return fallbackPatch(center, radiusM);
      // Geometry is still useful without terrain height — keep the flat patch.
    }
    if (signal?.aborted) return fallbackPatch(center, radiusM);

    data = {
      center,
      radiusM,
      elevationM: elevations[0] ?? 0,
      relief: Array.from({ length: 5 }, (_, row) =>
        Array.from(
          { length: 5 },
          (_unused, col) => (elevations[1 + row * 5 + col] ?? 0) - (elevations[0] ?? 0)
        )
      ),
      bounds: {
        minLat: center.lat - radiusM / DEG_LAT_M,
        maxLat: center.lat + radiusM / DEG_LAT_M,
        minLon: center.lon - radiusM / (DEG_LON_M * cosLat),
        maxLon: center.lon + radiusM / (DEG_LON_M * cosLat),
      },
      buildings,
      roads,
      water,
      green,
      source: 'osm',
      fetchedAt: Date.now(),
    };
  } catch {
    // A transient outage must not poison the cache for days — return an
    // uncached fallback so the next attempt can still fetch real geometry.
    return fallbackPatch(center, radiusM);
  }

  if (signal?.aborted) return fallbackPatch(center, radiusM);

  const stored = JSON.stringify({ t: Date.now(), v: data });
  rememberOsmPlace(key, data, stored.length);
  try {
    if (prunePersistentCache(key, stored.length)) {
      localStorage.setItem(OSM_STORAGE_PREFIX + key, stored);
    }
  } catch {
    // Storage quota — the in-memory cache still covers this session.
  }
  return data;
}

/** Human-readable provenance for the explorer UI (also a nod to OSM attribution). */
export function describeSource(data: OsmPlaceData): string {
  if (data.source === 'fallback') return 'Offline · procedural fallback';
  const count = data.buildings.length + data.roads.length + data.water.length + data.green.length;
  return `${count} features · © OpenStreetMap contributors`;
}

export interface OsmTileCacheStats {
  readonly entryCount: number;
  readonly expiredCount: number;
  readonly memoryCount: number;
  readonly bytes: number;
  readonly maxEntries: number;
  readonly maxBytes: number;
  readonly oldestAgeDays: number | null;
}

function estimateUtf16Bytes(raw: string): number {
  return raw.length * 2;
}

function readOsmStorageEntries(now = Date.now()): Array<{
  key: string;
  storedAt: number;
  bytes: number;
  expired: boolean;
}> {
  if (typeof localStorage === 'undefined') return [];
  const entries: Array<{ key: string; storedAt: number; bytes: number; expired: boolean }> = [];
  let keys: Array<string | null> = [];
  try {
    keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
  } catch {
    return [];
  }
  for (const storageKey of keys) {
    if (!storageKey?.startsWith(OSM_STORAGE_PREFIX)) continue;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(storageKey);
    } catch {
      continue;
    }
    if (!raw) continue;
    const bytes = estimateUtf16Bytes(raw);
    try {
      const parsed = JSON.parse(raw) as { t?: unknown; v?: unknown };
      const storedAt = Number(parsed.t);
      const age = now - storedAt;
      const expired = !Number.isFinite(age) || age < 0 || age >= CACHE_TTL || !parsed.v;
      entries.push({
        key: storageKey,
        storedAt: Number.isFinite(storedAt) ? storedAt : 0,
        bytes,
        expired,
      });
    } catch {
      entries.push({ key: storageKey, storedAt: 0, bytes, expired: true });
    }
  }
  return entries;
}

/** Measure persisted OSM terrain and geometry tile patches stored on this device. */
export function inspectOsmTileCache(now = Date.now()): OsmTileCacheStats {
  const entries = readOsmStorageEntries(now);
  let bytes = 0;
  let expiredCount = 0;
  let oldestStoredAt = Infinity;
  for (const entry of entries) {
    bytes += entry.bytes;
    if (entry.expired) expiredCount++;
    if (entry.storedAt > 0 && entry.storedAt < oldestStoredAt) {
      oldestStoredAt = entry.storedAt;
    }
  }
  const oldestAgeDays =
    Number.isFinite(oldestStoredAt) && oldestStoredAt <= now
      ? Math.max(0, Math.round(((now - oldestStoredAt) / (24 * 60 * 60 * 1000)) * 10) / 10)
      : null;

  return {
    entryCount: entries.length,
    expiredCount,
    memoryCount: MEMORY_CACHE.size,
    bytes,
    maxEntries: MAX_OSM_STORAGE_ENTRIES,
    maxBytes: MAX_OSM_STORAGE_CHARS * 2,
    oldestAgeDays,
  };
}

/** Manually prune expired or excess OSM tile patches from device storage. */
export function pruneOsmTileCache(
  options: { keepLatest?: number; clearAll?: boolean; now?: number } = {}
): { removedCount: number; freedBytes: number } {
  const now = options.now ?? Date.now();
  const entries = readOsmStorageEntries(now);
  let removedCount = 0;
  let freedBytes = 0;

  if (options.clearAll) {
    for (const entry of entries) {
      try {
        localStorage.removeItem(entry.key);
        removedCount++;
        freedBytes += entry.bytes;
      } catch {
        // Ignore storage deletion failures
      }
    }
    MEMORY_CACHE.clear();
    MEMORY_CACHE_SIZES.clear();
    GEO_CACHE.clear();
    return { removedCount, freedBytes };
  }

  const valid: typeof entries = [];
  for (const entry of entries) {
    if (entry.expired) {
      try {
        localStorage.removeItem(entry.key);
        const memKey = entry.key.slice(OSM_STORAGE_PREFIX.length);
        MEMORY_CACHE.delete(memKey);
        MEMORY_CACHE_SIZES.delete(memKey);
        removedCount++;
        freedBytes += entry.bytes;
      } catch {
        // Ignore storage deletion failures
      }
    } else {
      valid.push(entry);
    }
  }

  const keepLatest = options.keepLatest;
  if (typeof keepLatest === 'number' && keepLatest >= 0 && valid.length > keepLatest) {
    valid.sort((a, b) => b.storedAt - a.storedAt);
    for (const entry of valid.slice(keepLatest)) {
      try {
        localStorage.removeItem(entry.key);
        const memKey = entry.key.slice(OSM_STORAGE_PREFIX.length);
        MEMORY_CACHE.delete(memKey);
        MEMORY_CACHE_SIZES.delete(memKey);
        removedCount++;
        freedBytes += entry.bytes;
      } catch {
        // Ignore storage deletion failures
      }
    }
  }

  return { removedCount, freedBytes };
}
