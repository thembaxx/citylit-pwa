import { LANDMARKS } from '../../data/landmarks';
import { LANDMARK_DETAILS } from '../../data/landmarkDetails';
import { haversineKm } from '../../data/routes';
import { getBestMonths } from '../../data/weatherData';
import { loadJournalPhoto } from '../../services/journalPhotoService';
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
