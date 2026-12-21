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
export const ZEN_STORAGE_KEY = 'cl-zen';

function readStorage(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    const store = globalThis.localStorage;
    if (!store) return;
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  } catch {
    // Ignore storage quota or privacy-mode failures.
  }
}

function sanitizeIndexArray(raw: unknown, maxCount = LANDMARKS.length): number[] {
  if (!Array.isArray(raw)) return [];
  return [
    ...new Set(
      raw.filter(
        (value): value is number =>
          typeof value === 'number' &&
          Number.isInteger(value) &&
          value >= 0 &&
          value < LANDMARKS.length
      )
    ),
  ].slice(0, maxCount);
}

function sanitizeStringArray(raw: unknown, validSet: Set<string>): string[] {
  if (!Array.isArray(raw)) return [];
  return [
    ...new Set(
      raw.filter((value): value is string => typeof value === 'string' && validSet.has(value))
    ),
  ];
}

function sanitizePassportStatuses(raw: unknown): Record<number, LandmarkPassportStatus> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<number, LandmarkPassportStatus> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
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
}

function sanitizeNotes(raw: unknown): Record<number, LandmarkNote[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<number, LandmarkNote[]> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= LANDMARKS.length || !Array.isArray(value))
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
        typeof note.createdAt === 'number' &&
        Number.isFinite(note.createdAt)
      );
    });
    if (clean.length > 0) out[index] = clean;
  }
  return out;
}

function sanitizeSavedPlaces(raw: unknown): SavedCustomPlace[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is SavedCustomPlace => {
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
        typeof place.savedAt === 'number' &&
        Number.isFinite(place.savedAt)
      );
    })
    .slice(0, 24);
}

function sanitizeVisitDates(raw: unknown): Record<number, number> {
  if (!raw || typeof raw !== 'object') return {};
  const dates: Record<number, number> = {};
  for (const [rawIndex, time] of Object.entries(raw as Record<string, unknown>)) {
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
}

function sanitizeVisitDetails(raw: unknown): Record<number, LandmarkVisitDetails> {
  if (!raw || typeof raw !== 'object') return {};
  const details: Record<number, LandmarkVisitDetails> = {};
  for (const [rawIndex, rawValue] of Object.entries(raw as Record<string, unknown>)) {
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
}

function sanitizeCollections(raw: unknown): LandmarkCollection[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is LandmarkCollection => {
      if (!item || typeof item !== 'object') return false;
      const value = item as Partial<LandmarkCollection>;
      return (
        typeof value.id === 'string' &&
        typeof value.name === 'string' &&
        typeof value.createdAt === 'number' &&
        Number.isFinite(value.createdAt) &&
        Array.isArray(value.indices) &&
        value.indices.length > 0 &&
        value.indices.every(
          (index) =>
            typeof index === 'number' &&
            Number.isInteger(index) &&
            index >= 0 &&
            index < LANDMARKS.length
        )
      );
    })
    .slice(0, 100);
}

function sanitizeSettingsObject(raw: unknown): CitylitSettings {
  const defaultMixer = { wind: 80, birds: 75, traffic: 40 };
  const fallback: CitylitSettings = {
    quality: 'auto',
    fpsCap: 'auto',
    renderer: 'auto',
    volume: 80,
    mixer: defaultMixer,
    haptics: true,
    uiSounds: true,
    ambientWildlife: true,
    ambientCoastalWind: true,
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
  if (!raw || typeof raw !== 'object') return fallback;
  const parsed = raw as Partial<CitylitSettings>;
  return {
    quality:
      parsed.quality === 'auto' ||
      parsed.quality === 'high' ||
      parsed.quality === 'balanced' ||
      parsed.quality === 'low'
        ? parsed.quality
        : 'auto',
    fpsCap:
      parsed.fpsCap === 'auto' || parsed.fpsCap === '60' || parsed.fpsCap === '30'
        ? parsed.fpsCap
        : 'auto',
    renderer:
      parsed.renderer === 'webgpu' || parsed.renderer === 'webgl' ? parsed.renderer : 'auto',
    volume:
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume) ? parsed.volume : 80,
    mixer: {
      wind:
        typeof parsed.mixer?.wind === 'number' && Number.isFinite(parsed.mixer.wind)
          ? parsed.mixer.wind
          : defaultMixer.wind,
      birds:
        typeof parsed.mixer?.birds === 'number' && Number.isFinite(parsed.mixer.birds)
          ? parsed.mixer.birds
          : defaultMixer.birds,
      traffic:
        typeof parsed.mixer?.traffic === 'number' && Number.isFinite(parsed.mixer.traffic)
          ? parsed.mixer.traffic
          : defaultMixer.traffic,
    },
    haptics: parsed.haptics ?? true,
    uiSounds: parsed.uiSounds ?? true,
    ambientWildlife: typeof parsed.ambientWildlife === 'boolean' ? parsed.ambientWildlife : true,
    ambientCoastalWind:
      typeof parsed.ambientCoastalWind === 'boolean' ? parsed.ambientCoastalWind : true,
    motion: parsed.motion === 'auto' || parsed.motion === 'reduce' ? parsed.motion : 'auto',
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
}

/** Read and validate the app's saved state at the boundary to browser storage. */
export function readStoredSet(key: string): Set<number> {
  try {
    const raw = readStorage(key);
    if (!raw) return new Set();
    return new Set(sanitizeIndexArray(JSON.parse(raw) as unknown));
  } catch {
    return new Set();
  }
}

export function readStoredEggs(): Set<string> {
  try {
    const raw = readStorage(EGGS_STORAGE_KEY);
    if (!raw) return new Set();
    const valid = new Set(Object.values(EASTER_EGGS).map((egg) => egg.id));
    return new Set(sanitizeStringArray(JSON.parse(raw) as unknown, valid));
  } catch {
    return new Set();
  }
}

export function readStoredWildlifeSightings(): Set<string> {
  try {
    const raw = readStorage(WILDLIFE_SIGHTINGS_KEY);
    if (!raw) return new Set();
    const valid = new Set(WILDLIFE.map((w) => w.id));
    return new Set(sanitizeStringArray(JSON.parse(raw) as unknown, valid));
  } catch {
    return new Set();
  }
}

export function readStoredPassportStatuses(): Record<number, LandmarkPassportStatus> {
  try {
    const raw = readStorage(PASSPORT_STATUS_KEY);
    if (!raw) return {};
    return sanitizePassportStatuses(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

export function readStoredNotes(): Record<number, LandmarkNote[]> {
  try {
    const raw = readStorage(NOTES_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeNotes(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

export function readStoredSavedPlaces(): SavedCustomPlace[] {
  try {
    const raw = readStorage(SAVED_PLACES_KEY);
    if (!raw) return [];
    return sanitizeSavedPlaces(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function readStoredItinerary(): number[] {
  try {
    return sanitizeIndexArray(JSON.parse(readStorage(ITINERARY_STORAGE_KEY) ?? '[]') as unknown);
  } catch {
    return [];
  }
}

export function readStoredVisitDates(): Record<number, number> {
  try {
    return sanitizeVisitDates(JSON.parse(readStorage(VISIT_DATES_KEY) ?? '{}') as unknown);
  } catch {
    return {};
  }
}

export function readStoredVisitDetails(): Record<number, LandmarkVisitDetails> {
  try {
    return sanitizeVisitDetails(JSON.parse(readStorage(VISIT_DETAILS_KEY) ?? '{}') as unknown);
  } catch {
    return {};
  }
}

export function readStoredCollections(): LandmarkCollection[] {
  try {
    return sanitizeCollections(JSON.parse(readStorage(COLLECTIONS_STORAGE_KEY) ?? '[]') as unknown);
  } catch {
    return [];
  }
}

export function readStoredZenMode(): boolean {
  return readStorage(ZEN_STORAGE_KEY) === '1';
}

export function readSettings(): CitylitSettings {
  try {
    const raw = readStorage('cl-st');
    if (!raw) return sanitizeSettingsObject(null);
    return sanitizeSettingsObject(JSON.parse(raw) as unknown);
  } catch {
    return sanitizeSettingsObject(null);
  }
}

export interface CitylitBackupPayload {
  app: 'citylit';
  version: 1;
  exportedAt: string;
  visited: number[];
  favorites: number[];
  foundEggs: string[];
  notesByLandmark: Record<number, LandmarkNote[]>;
  savedPlaces: SavedCustomPlace[];
  itinerary: number[];
  collections: LandmarkCollection[];
  visitDates: Record<number, number>;
  visitDetails: Record<number, LandmarkVisitDetails>;
  wildlifeSightings: string[];
  passportStatuses: Record<number, LandmarkPassportStatus>;
  settings: CitylitSettings;
  zenMode: boolean;
}

export interface RestoreBackupResult {
  payload: CitylitBackupPayload;
  summary: {
    visitedCount: number;
    favoritesCount: number;
    notesCount: number;
    itineraryCount: number;
    collectionsCount: number;
  };
}

/** Collect all local-first Citylit records into a portable versioned JSON payload. */
export function exportCitylitBackup(): CitylitBackupPayload {
  return {
    app: 'citylit',
    version: 1,
    exportedAt: new Date().toISOString(),
    visited: [...readStoredSet('cl-vs')],
    favorites: [...readStoredSet('cl-f')],
    foundEggs: [...readStoredEggs()],
    notesByLandmark: readStoredNotes(),
    savedPlaces: readStoredSavedPlaces(),
    itinerary: readStoredItinerary(),
    collections: readStoredCollections(),
    visitDates: readStoredVisitDates(),
    visitDetails: readStoredVisitDetails(),
    wildlifeSightings: [...readStoredWildlifeSightings()],
    passportStatuses: readStoredPassportStatuses(),
    settings: readSettings(),
    zenMode: readStoredZenMode(),
  };
}

export function serializeCitylitBackup(): string {
  return JSON.stringify(exportCitylitBackup(), null, 2);
}

/** Validate, sanitize, and write an exported Citylit JSON backup into localStorage. */
export function restoreCitylitBackup(rawJson: string): RestoreBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup file must contain a JSON object.');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'citylit' || obj.version !== 1) {
    throw new Error('Unsupported or unrecognised Citylit backup format.');
  }

  const validEggs = new Set(Object.values(EASTER_EGGS).map((egg) => egg.id));
  const validWildlife = new Set(WILDLIFE.map((w) => w.id));

  const visited = sanitizeIndexArray(obj.visited);
  const favorites = sanitizeIndexArray(obj.favorites);
  const foundEggs = sanitizeStringArray(obj.foundEggs, validEggs);
  const notesByLandmark = sanitizeNotes(obj.notesByLandmark);
  const savedPlaces = sanitizeSavedPlaces(obj.savedPlaces);
  const itinerary = sanitizeIndexArray(obj.itinerary);
  const collections = sanitizeCollections(obj.collections);
  const visitDates = sanitizeVisitDates(obj.visitDates);
  const visitDetails = sanitizeVisitDetails(obj.visitDetails);
  const wildlifeSightings = sanitizeStringArray(obj.wildlifeSightings, validWildlife);
  const passportStatuses = sanitizePassportStatuses(obj.passportStatuses);
  const settings = sanitizeSettingsObject(obj.settings);
  const zenMode = Boolean(obj.zenMode);

  writeStorage('cl-vs', visited.length > 0 ? JSON.stringify(visited) : null);
  writeStorage('cl-f', favorites.length > 0 ? JSON.stringify(favorites) : null);
  writeStorage(EGGS_STORAGE_KEY, foundEggs.length > 0 ? JSON.stringify(foundEggs) : null);
  writeStorage(
    NOTES_STORAGE_KEY,
    Object.keys(notesByLandmark).length > 0 ? JSON.stringify(notesByLandmark) : null
  );
  writeStorage(SAVED_PLACES_KEY, savedPlaces.length > 0 ? JSON.stringify(savedPlaces) : null);
  writeStorage(ITINERARY_STORAGE_KEY, itinerary.length > 0 ? JSON.stringify(itinerary) : null);
  writeStorage(
    COLLECTIONS_STORAGE_KEY,
    collections.length > 0 ? JSON.stringify(collections) : null
  );
  writeStorage(
    VISIT_DATES_KEY,
    Object.keys(visitDates).length > 0 ? JSON.stringify(visitDates) : null
  );
  writeStorage(
    VISIT_DETAILS_KEY,
    Object.keys(visitDetails).length > 0 ? JSON.stringify(visitDetails) : null
  );
  writeStorage(
    WILDLIFE_SIGHTINGS_KEY,
    wildlifeSightings.length > 0 ? JSON.stringify(wildlifeSightings) : null
  );
  writeStorage(
    PASSPORT_STATUS_KEY,
    Object.keys(passportStatuses).length > 0 ? JSON.stringify(passportStatuses) : null
  );
  writeStorage('cl-st', JSON.stringify(settings));
  writeStorage(ZEN_STORAGE_KEY, zenMode ? '1' : '0');

  const payload: CitylitBackupPayload = {
    app: 'citylit',
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    visited,
    favorites,
    foundEggs,
    notesByLandmark,
    savedPlaces,
    itinerary,
    collections,
    visitDates,
    visitDetails,
    wildlifeSightings,
    passportStatuses,
    settings,
    zenMode,
  };

  const notesCount = Object.values(notesByLandmark).reduce((sum, list) => sum + list.length, 0);

  return {
    payload,
    summary: {
      visitedCount: visited.length,
      favoritesCount: favorites.length,
      notesCount,
      itineraryCount: itinerary.length,
      collectionsCount: collections.length,
    },
  };
}
