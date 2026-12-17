import { EASTER_EGGS } from '../data/easterEggs.ts';
import { LANDMARKS } from '../data/landmarks.ts';
import { WILDLIFE } from '../data/wildlife.ts';
import { DEFAULT_PROP_SCALES, normalizePropScales } from '../data/scaleFacts.ts';
import type { LandmarkCollection } from '../lib/tripPlanning';
import type {
  CitylitSettings,
  LandmarkNote,
  LandmarkPassportStatus,
  LandmarkVisitDetails,
  SavedCustomPlace,
} from '../types/citylit';

export const EGGS_STORAGE_KEY = 'cl-eggs';
export const NOTES_STORAGE_KEY = 'cl-notes';
export const SAVED_PLACES_KEY = 'cl-saved-places';
export const ITINERARY_STORAGE_KEY = 'cl-itinerary';
export const COLLECTIONS_STORAGE_KEY = 'cl-collections';
export const VISIT_DATES_KEY = 'cl-visit-dates';
export const VISIT_DETAILS_KEY = 'cl-visit-details';
export const WILDLIFE_SIGHTINGS_KEY = 'cl-wl-sightings';
export const PASSPORT_STATUS_KEY = 'cl-status-v1';

function readStorage(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Read and validate the app's saved state at the boundary to browser storage. */
export function readStoredSet(key: string): Set<number> {
  try {
    const raw = readStorage(key);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return new Set();
    return new Set(
      arr.filter(
        (value): value is number =>
          typeof value === 'number' && value >= 0 && value < LANDMARKS.length
      )
    );
  } catch {
    return new Set();
  }
}

export function readStoredEggs(): Set<string> {
  try {
    const raw = readStorage(EGGS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return new Set();
    const valid = new Set(Object.values(EASTER_EGGS).map((egg) => egg.id));
    return new Set(
      arr.filter((value): value is string => typeof value === 'string' && valid.has(value))
    );
  } catch {
    return new Set();
  }
}

export function readStoredWildlifeSightings(): Set<string> {
  try {
    const raw = readStorage(WILDLIFE_SIGHTINGS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return new Set();
    const valid = new Set(WILDLIFE.map((w) => w.id));
    return new Set(
      arr.filter((value): value is string => typeof value === 'string' && valid.has(value))
    );
  } catch {
    return new Set();
  }
}

export function readStoredPassportStatuses(): Record<number, LandmarkPassportStatus> {
  try {
    const raw = readStorage(PASSPORT_STATUS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<number, LandmarkPassportStatus> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const idx = Number(k);
      if (
        Number.isInteger(idx) &&
        idx >= 0 &&
        idx < LANDMARKS.length &&
        (v === 'visited' || v === 'wishlist')
      ) {
        out[idx] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function readStoredNotes(): Record<number, LandmarkNote[]> {
  try {
    const raw = readStorage(NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<number, LandmarkNote[]> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const index = Number(key);
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= LANDMARKS.length ||
        !Array.isArray(value)
      )
        continue;
      const clean = value.filter((item): item is LandmarkNote => {
        if (!item || typeof item !== 'object') return false;
        const note = item as Partial<LandmarkNote>;
        return (
          typeof note.id === 'string' &&
          typeof note.text === 'string' &&
          note.text.trim().length > 0 &&
          Array.isArray(note.position) &&
          note.position.length === 3 &&
          note.position.every(
            (coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate)
          ) &&
          typeof note.createdAt === 'number'
        );
      });
      if (clean.length > 0) out[index] = clean;
    }
    return out;
  } catch {
    return {};
  }
}

export function readStoredSavedPlaces(): SavedCustomPlace[] {
  try {
    const raw = readStorage(SAVED_PLACES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is SavedCustomPlace => {
      if (!item || typeof item !== 'object') return false;
      const place = item as Partial<SavedCustomPlace>;
      return (
        typeof place.id === 'string' &&
        typeof place.label === 'string' &&
        typeof place.detail === 'string' &&
        typeof place.lat === 'number' &&
        Number.isFinite(place.lat) &&
        typeof place.lon === 'number' &&
        Number.isFinite(place.lon) &&
        typeof place.savedAt === 'number'
      );
    });
  } catch {
    return [];
  }
}

export function readStoredItinerary(): number[] {
  try {
    const parsed = JSON.parse(readStorage(ITINERARY_STORAGE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(
        parsed.filter(
          (index): index is number =>
            Number.isInteger(index) && index >= 0 && index < LANDMARKS.length
        )
      ),
    ].slice(0, LANDMARKS.length);
  } catch {
    return [];
  }
}

export function readStoredVisitDates(): Record<number, number> {
  try {
    const parsed = JSON.parse(readStorage(VISIT_DATES_KEY) ?? '{}') as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const dates: Record<number, number> = {};
    for (const [rawIndex, time] of Object.entries(parsed)) {
      const index = Number(rawIndex);
      if (
        Number.isInteger(index) &&
        index >= 0 &&
        index < LANDMARKS.length &&
        typeof time === 'number' &&
        Number.isFinite(time)
      ) {
        dates[index] = time;
      }
    }
    return dates;
  } catch {
    return {};
  }
}

export function readStoredVisitDetails(): Record<number, LandmarkVisitDetails> {
  try {
    const parsed = JSON.parse(readStorage(VISIT_DETAILS_KEY) ?? '{}') as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const details: Record<number, LandmarkVisitDetails> = {};
    for (const [rawIndex, rawValue] of Object.entries(parsed)) {
      const index = Number(rawIndex);
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= LANDMARKS.length ||
        !rawValue ||
        typeof rawValue !== 'object'
      )
        continue;
      const value = rawValue as Partial<LandmarkVisitDetails>;
      details[index] = {
        ...(typeof value.openingHours === 'string'
          ? { openingHours: value.openingHours.slice(0, 240) }
          : {}),
        ...(typeof value.accessNotes === 'string'
          ? { accessNotes: value.accessNotes.slice(0, 500) }
          : {}),
        ...(typeof value.officialUrl === 'string' && /^https:\/\//i.test(value.officialUrl)
          ? { officialUrl: value.officialUrl.slice(0, 2048) }
          : {}),
        ...(typeof value.verifiedAt === 'number' && Number.isFinite(value.verifiedAt)
          ? { verifiedAt: value.verifiedAt }
          : {}),
      };
    }
    return details;
  } catch {
    return {};
  }
}

export function readStoredCollections(): LandmarkCollection[] {
  try {
    const parsed = JSON.parse(readStorage(COLLECTIONS_STORAGE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is LandmarkCollection => {
        if (!item || typeof item !== 'object') return false;
        const value = item as Partial<LandmarkCollection>;
        return (
          typeof value.id === 'string' &&
          typeof value.name === 'string' &&
          typeof value.createdAt === 'number' &&
          Array.isArray(value.indices) &&
          value.indices.length > 0 &&
          value.indices.every(
            (index) => Number.isInteger(index) && index >= 0 && index < LANDMARKS.length
          )
        );
      })
      .slice(0, 100);
  } catch {
    return [];
  }
}

export function readSettings(): CitylitSettings {
  const defaultMixer = { wind: 80, birds: 75, traffic: 40 };
  const fallback: CitylitSettings = {
    quality: 'auto',
    fpsCap: 'auto',
    renderer: 'auto',
    volume: 80,
    mixer: defaultMixer,
    haptics: true,
    uiSounds: true,
    motion: 'auto',
    tilt: false,
    theme: 'daylight',
    cinematic: false,
    scaleMode: false,
    scaleReference: 'person',
    wildlife: true,
    hiddenDetails: true,
    propScales: { ...DEFAULT_PROP_SCALES },
    debugBounds: false,
  };
  try {
    const raw = readStorage('cl-st');
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CitylitSettings>;
    return {
      quality: parsed.quality ?? 'auto',
      fpsCap:
        parsed.fpsCap === 'auto' || parsed.fpsCap === '60' || parsed.fpsCap === '30'
          ? parsed.fpsCap
          : 'auto',
      renderer:
        parsed.renderer === 'webgpu' || parsed.renderer === 'webgl' ? parsed.renderer : 'auto',
      volume: typeof parsed.volume === 'number' ? parsed.volume : 80,
      mixer: {
        wind: typeof parsed.mixer?.wind === 'number' ? parsed.mixer.wind : defaultMixer.wind,
        birds: typeof parsed.mixer?.birds === 'number' ? parsed.mixer.birds : defaultMixer.birds,
        traffic:
          typeof parsed.mixer?.traffic === 'number' ? parsed.mixer.traffic : defaultMixer.traffic,
      },
      haptics: parsed.haptics ?? true,
      uiSounds: parsed.uiSounds ?? true,
      motion: parsed.motion ?? 'auto',
      tilt: parsed.tilt ?? false,
      // Keep an explicit persisted choice (including 'auto' or 'dark'); only
      // fall back to the first-run default when no valid theme was stored.
      theme:
        parsed.theme === 'auto' ||
        parsed.theme === 'dark' ||
        parsed.theme === 'daylight' ||
        parsed.theme === 'studio'
          ? parsed.theme
          : 'daylight',
      cinematic: parsed.cinematic ?? false,
      scaleMode: parsed.scaleMode ?? false,
      scaleReference:
        parsed.scaleReference === 'person' ||
        parsed.scaleReference === 'springbok' ||
        parsed.scaleReference === 'eiffel'
          ? parsed.scaleReference
          : 'person',
      wildlife: parsed.wildlife ?? true,
      hiddenDetails: parsed.hiddenDetails ?? true,
      propScales: normalizePropScales(parsed.propScales),
      debugBounds: parsed.debugBounds ?? false,
    };
  } catch {
    return fallback;
  }
}
