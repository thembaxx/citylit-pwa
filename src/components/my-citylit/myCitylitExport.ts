import { LANDMARKS } from '../../data/landmarks';
import { LANDMARK_DETAILS } from '../../data/landmarkDetails';
import { haversineKm } from '../../data/routes';
import { getBestMonths } from '../../data/weatherData';
import { loadJournalPhoto } from '../../services/journalPhotoService';
import { formatFieldTripMarkdown } from '../../lib/itineraryExport';
import type { LandmarkNote, LandmarkVisitDetails } from '../../types/citylit';

export function kmForItinerary(indices: readonly number[]): number {
  return indices
    .slice(1)
    .reduce(
      (sum, index, i) => sum + haversineKm(LANDMARKS[indices[i]].coords, LANDMARKS[index].coords),
      0
    );
}

function downloadJson(name: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Unable to encode journal photo'));
    reader.onerror = () => reject(reader.error ?? new Error('Unable to encode journal photo'));
    reader.readAsDataURL(blob);
  });
}

async function resolveNoteDataUrl(photoId?: string): Promise<string | undefined> {
  if (!photoId) return undefined;
  const blob = await loadJournalPhoto(photoId).catch(() => null);
  return blob ? blobToDataUrl(blob) : undefined;
}

export async function exportJournalJson(
  journalEntries: Array<{ index: number; note: LandmarkNote }>,
  visited: ReadonlySet<number>,
  visitedAt: Readonly<Record<number, number>>
): Promise<void> {
  const entries = await Promise.all(
    journalEntries.map(async ({ index, note }) => {
      const photoDataUrl = await resolveNoteDataUrl(note.photoId);
      return {
        landmark: LANDMARKS[index]?.k,
        coordinates: LANDMARKS[index]?.coords,
        visitedAt: visitedAt[index] ? new Date(visitedAt[index]).toISOString() : null,
        note: {
          ...note,
          photoId: undefined,
          ...(photoDataUrl ? { photoDataUrl } : {}),
          createdAt: new Date(note.createdAt).toISOString(),
        },
      };
    })
  );
  downloadJson('citylit-journal.json', {
    exportedAt: new Date().toISOString(),
    visits: [...visited].map((index) => ({
      landmark: LANDMARKS[index]?.k,
      visitedAt: visitedAt[index] ?? null,
    })),
    entries,
  });
}

export async function exportTripPackJson(
  stops: readonly number[],
  notesByLandmark: Readonly<Record<number, readonly LandmarkNote[]>>,
  visitDetails: Readonly<Record<number, LandmarkVisitDetails>>
): Promise<void> {
  const packedStops = await Promise.all(
    stops.map(async (index, order) => {
      const notes = await Promise.all(
        (notesByLandmark[index] ?? []).map(async (note) => {
          const photoDataUrl = await resolveNoteDataUrl(note.photoId);
          return photoDataUrl ? { ...note, photoId: undefined, photoDataUrl } : note;
        })
      );
      return {
        order: order + 1,
        name: LANDMARKS[index].k,
        location: LANDMARKS[index].c,
        coordinates: LANDMARKS[index].coords,
        description: LANDMARKS[index].f,
        tags: LANDMARKS[index].tags,
        bestMonths: getBestMonths(index),
        details: LANDMARK_DETAILS[LANDMARKS[index].k] ?? null,
        visitDetails: visitDetails[index] ?? null,
        visitDetailsReminder: 'User-entered details; verify with the venue before travel.',
        notes,
        mapUrl: `https://www.openstreetmap.org/?mlat=${LANDMARKS[index].coords[0]}&mlon=${LANDMARKS[index].coords[1]}#map=12/${LANDMARKS[index].coords[0]}/${LANDMARKS[index].coords[1]}`,
      };
    })
  );
  downloadJson('citylit-offline-trip.json', {
    version: 1,
    exportedAt: new Date().toISOString(),
    title: 'Citylit offline trip guide',
    note: 'This file contains the bundled guide text and your notes for these stops. Opening hours and accessibility details are not supplied by Citylit; verify these with each venue before travelling.',
    stops: packedStops,
  });
}

export function exportFieldTripCardMarkdown(
  stops: readonly number[],
  notesByLandmark: Readonly<Record<number, readonly LandmarkNote[]>>,
  visitDetails: Readonly<Record<number, LandmarkVisitDetails>>
): void {
  const input = stops.map((index, order) => {
    const lm = LANDMARKS[index];
    const prev = order > 0 ? LANDMARKS[stops[order - 1]] : null;
    return {
      order: order + 1,
      name: lm.k,
      location: lm.c,
      coordinates: lm.coords,
      biome: lm.biome,
      bestMonths: getBestMonths(index),
      distanceFromPrevKm: prev ? haversineKm(prev.coords, lm.coords) : 0,
      visitDetails: visitDetails[index] ?? null,
      notes: notesByLandmark[index] ?? [],
    };
  });
  const markdown = formatFieldTripMarkdown(
    'Citylit Field Trip Card',
    input,
    new Date().toISOString()
  );
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'citylit-field-card.md';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatItinerarySummary(
  stops: readonly number[],
  visited: ReadonlySet<number>,
  passportStatuses: Readonly<Record<number, string>>
): string {
  const lines = stops.map((stopIdx, i) => {
    const lm = LANDMARKS[stopIdx];
    const st = passportStatuses[stopIdx] ?? (visited.has(stopIdx) ? 'visited' : 'none');
    const tag = st === 'visited' ? ' [Visited]' : st === 'wishlist' ? ' [Wishlist]' : '';
    return `${String(i + 1).padStart(2, '0')}. ${lm.k} (${lm.c})${tag}`;
  });
  return `Citylit South Africa Itinerary (${stops.length} stops · ~${Math.round(kmForItinerary(stops))} km)\n${lines.join('\n')}`;
}
