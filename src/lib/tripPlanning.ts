import { LANDMARKS } from '../data/landmarks.ts';

function haversineKm(a: readonly [number, number], b: readonly [number, number]): number {
  const rad = Math.PI / 180;
  const lat1 = a[0] * rad;
  const lat2 = b[0] * rad;
  const dLat = lat2 - lat1;
  const dLon = (b[1] - a[1]) * rad;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export interface LandmarkCollection {
  id: string;
  name: string;
  indices: number[];
  createdAt: number;
}

const MAX_SHARED_STOPS = 60;

export function recommendNextLandmarks(
  currentIndex: number,
  visited: ReadonlySet<number>,
  favorites: ReadonlySet<number>,
  limit = 3
): Array<{ index: number; distanceKm: number; reason: string }> {
  return LANDMARKS.map((landmark, index) => {
    if (index === currentIndex || visited.has(index)) return null;
    const distanceKm = haversineKm(LANDMARKS[currentIndex].coords, landmark.coords);
    const sameProvince = landmark.c.split(' · ')[1] === LANDMARKS[currentIndex].c.split(' · ')[1];
    const isFavorite = favorites.has(index);
    return {
      index,
      distanceKm: Math.round(distanceKm),
      reason: isFavorite
        ? 'One of your saved landmarks'
        : sameProvince
          ? 'Another landmark in this province'
          : 'A nearby place to discover',
      score: distanceKm + (isFavorite ? -250 : 0) + (sameProvince ? -120 : 0),
    };
  })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.score - b.score)
    .slice(0, Math.max(0, limit))
    .map(({ index, distanceKm, reason }) => ({ index, distanceKm, reason }));
}

/** Greedy, direct-distance ordering for a self-guided itinerary; keeps the first stop fixed. */
export function optimizeItinerary(indices: readonly number[]): number[] {
  if (indices.length < 3) return [...indices];
  const remaining = [...indices.slice(1)];
  const ordered = [indices[0]];
  while (remaining.length) {
    const current = LANDMARKS[ordered[ordered.length - 1]];
    let nearestPosition = 0;
    let nearestDistance = Infinity;
    remaining.forEach((index, position) => {
      const distance = haversineKm(current.coords, LANDMARKS[index].coords);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestPosition = position;
      }
    });
    ordered.push(remaining.splice(nearestPosition, 1)[0]);
  }
  return ordered;
}

export function encodeSharedCollection(
  collection: Pick<LandmarkCollection, 'name' | 'indices'>
): string {
  const valid = collection.indices
    .filter((index) => Number.isInteger(index) && index >= 0 && index < LANDMARKS.length)
    .slice(0, MAX_SHARED_STOPS);
  const json = JSON.stringify({ v: 1, n: collection.name.slice(0, 80), i: valid });
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeSharedCollection(
  encoded: string
): Pick<LandmarkCollection, 'name' | 'indices'> | null {
  try {
    if (encoded.length > 4096) return null;
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      v?: unknown;
      n?: unknown;
      i?: unknown;
    };
    if (parsed.v !== 1 || typeof parsed.n !== 'string' || !Array.isArray(parsed.i)) return null;
    const indices = [
      ...new Set(
        parsed.i.filter(
          (index): index is number =>
            Number.isInteger(index) && index >= 0 && index < LANDMARKS.length
        )
      ),
    ].slice(0, MAX_SHARED_STOPS);
    if (indices.length === 0) return null;
    return { name: parsed.n.slice(0, 80) || 'Shared collection', indices };
  } catch {
    return null;
  }
}

export function createCollectionId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `collection-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
