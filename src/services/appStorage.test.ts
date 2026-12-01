import assert from 'node:assert/strict';
import test from 'node:test';
import { EASTER_EGGS } from '../data/easterEggs.ts';
import { LANDMARKS } from '../data/landmarks.ts';
import {
  COLLECTIONS_STORAGE_KEY,
  NOTES_STORAGE_KEY,
  VISIT_DETAILS_KEY,
  readSettings,
  readStoredCollections,
  readStoredEggs,
  readStoredItinerary,
  readStoredNotes,
  readStoredSavedPlaces,
  readStoredSet,
  readStoredVisitDates,
  readStoredVisitDetails,
} from './appStorage.ts';

function createStorage(initial: Record<string, string> = {}): Storage {
  const entries = new Map(Object.entries(initial));
  return {
    get length() {
      return entries.size;
    },
    clear() {
      entries.clear();
    },
    getItem(key) {
      return entries.get(key) ?? null;
    },
    key(index) {
      return [...entries.keys()][index] ?? null;
    },
    removeItem(key) {
      entries.delete(key);
    },
    setItem(key, value) {
      entries.set(key, String(value));
    },
  };
}

function withStorage(storage: Storage | null, run: () => void): void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  if (storage)
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  else
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('blocked');
      },
    });
  try {
    run();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
}

test('stored progress ignores malformed and out-of-range values', () => {
  withStorage(
    createStorage({
      'cl-vs': JSON.stringify([0, LANDMARKS.length - 1, -1, LANDMARKS.length, '1']),
      'cl-eggs': JSON.stringify([Object.values(EASTER_EGGS)[0].id, 'unknown']),
      'cl-itinerary': JSON.stringify([3, 3, 1, -1, LANDMARKS.length]),
    }),
    () => {
      assert.deepEqual([...readStoredSet('cl-vs')], [0, LANDMARKS.length - 1]);
      assert.deepEqual([...readStoredEggs()], [Object.values(EASTER_EGGS)[0].id]);
      assert.deepEqual(readStoredItinerary(), [3, 1]);
    }
  );
});

test('stored notes, visit details and collections validate untrusted records', () => {
  withStorage(
    createStorage({
      [NOTES_STORAGE_KEY]: JSON.stringify({
        0: [
          { id: 'valid', text: 'A memory', position: [1, 2, 3], createdAt: 1 },
          { id: 'empty', text: ' ', position: [1, 2, 3], createdAt: 1 },
        ],
        [LANDMARKS.length]: [{ id: 'out', text: 'No', position: [0, 0, 0], createdAt: 1 }],
      }),
      'cl-visit-dates': JSON.stringify({ 0: 1700000000000, [LANDMARKS.length]: 1700000000001 }),
      'cl-saved-places': JSON.stringify([
        { id: 'saved', label: 'Saved', detail: 'Here', lat: -33.9, lon: 18.4, savedAt: 1 },
        { id: 'invalid', label: 'Bad', detail: 'Here', lat: Number.NaN, lon: 18.4, savedAt: 1 },
      ]),
      [VISIT_DETAILS_KEY]: JSON.stringify({
        0: {
          openingHours: 'x'.repeat(300),
          accessNotes: 'access',
          officialUrl: 'javascript:alert(1)',
          verifiedAt: 42,
        },
        [LANDMARKS.length]: { openingHours: 'ignored' },
      }),
      [COLLECTIONS_STORAGE_KEY]: JSON.stringify([
        { id: 'ok', name: 'Trip', createdAt: 1, indices: [0, 1] },
        { id: 'bad', name: 'Bad', createdAt: 1, indices: [LANDMARKS.length] },
      ]),
    }),
    () => {
      assert.equal(readStoredNotes()[0]?.length, 1);
      assert.equal(readStoredNotes()[LANDMARKS.length], undefined);
      assert.deepEqual(readStoredVisitDates(), { 0: 1700000000000 });
      assert.deepEqual(
        readStoredSavedPlaces().map(({ id }) => id),
        ['saved']
      );
      assert.equal(readStoredVisitDetails()[0]?.openingHours?.length, 240);
      assert.equal(readStoredVisitDetails()[0]?.officialUrl, undefined);
      assert.equal(readStoredVisitDetails()[LANDMARKS.length], undefined);
      assert.deepEqual(
        readStoredCollections().map(({ id }) => id),
        ['ok']
      );
    }
  );
});

test('settings recover from malformed JSON and preserve valid user choices', () => {
  withStorage(createStorage({ 'cl-st': '{bad json' }), () => {
    assert.equal(readSettings().theme, 'daylight');
  });
  withStorage(
    createStorage({
      'cl-st': JSON.stringify({ theme: 'studio', fpsCap: '30', mixer: { wind: 24 } }),
    }),
    () => {
      const settings = readSettings();
      assert.equal(settings.theme, 'studio');
      assert.equal(settings.fpsCap, '30');
      assert.deepEqual(settings.mixer, { wind: 24, birds: 75, traffic: 40 });
    }
  );
});

test('all storage readers use defaults when browser storage is blocked', () => {
  withStorage(null, () => {
    assert.equal(readStoredSet('cl-vs').size, 0);
    assert.equal(readStoredEggs().size, 0);
    assert.deepEqual(readStoredNotes(), {});
    assert.deepEqual(readStoredItinerary(), []);
    assert.deepEqual(readStoredCollections(), []);
    assert.deepEqual(readStoredSavedPlaces(), []);
    assert.deepEqual(readStoredVisitDates(), {});
    assert.deepEqual(readStoredVisitDetails(), {});
    assert.equal(readSettings().theme, 'daylight');
  });
});
