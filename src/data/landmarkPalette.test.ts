import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { LANDMARK_PALETTE, paletteFor } from './landmarkPalette.ts';
import { LANDMARKS } from './landmarks.ts';
import { auditAlbedo, parseHexColour } from '../lib/albedoAudit.ts';

const BUILDERS = ['landmarksA.ts', 'landmarksB.ts'].map((file) =>
  fs.readFileSync(path.resolve(import.meta.dirname, '../three/builders', file), 'utf8')
);

/** Documented values that predate the albedo contract (gap band, 0.75-0.80). */
const PRE_CONTRACT_SURFACE_VALUES = new Set([
  '#d6c5a4',
  '#bcc6c8',
  '#d5c5a6',
  '#cdbfa4',
  '#c1c1b3',
  '#c9c6b4',
  '#c3c5bb',
  '#cfc0a2',
]);

/** Atmospheric / emissive roles: not lit albedo, so the ceiling does not apply. */
const ATMOSPHERIC_ROLES = new Set([
  'tablecloth cloud',
  'lamp',
  'warm-white trim',
  'foam',
  'white band',
  'lantern white',
]);

/** Builder functions that already consume documented colours. Ratchet: never lower. */
const ADOPTED_PALETTE_ENTRIES = 62;

/** Landmarks with a documented palette. Ratchet: never lower. */
const DOCUMENTED_LANDMARKS = 43;

function builderBody(name: string): string {
  for (const source of BUILDERS) {
    const start = source.indexOf(`export function ${name}(`);
    if (start < 0) continue;
    const next = source.indexOf('\nexport function ', start + 1);
    return (next < 0 ? source.slice(start) : source.slice(start, next)).toLowerCase();
  }
  return '';
}

test('every palette key is a real landmark and coverage only grows', () => {
  const names = new Set(LANDMARKS.map((landmark) => landmark.k));
  const keys = Object.keys(LANDMARK_PALETTE);
  for (const key of keys) assert.ok(names.has(key), `unknown landmark in palette: ${key}`);
  assert.ok(
    keys.length >= DOCUMENTED_LANDMARKS,
    `documented palettes dropped from ${DOCUMENTED_LANDMARKS} to ${keys.length}`
  );
  assert.deepEqual(paletteFor('Table Mountain')?.builder, 'table');
  assert.equal(paletteFor('Not A Landmark'), undefined);
});

test('each palette names a builder that exists and covers its roles once', () => {
  for (const [name, spec] of Object.entries(LANDMARK_PALETTE)) {
    assert.match(name, /\S/);
    assert.ok(spec.builder.length > 0, `${name} has no builder`);
    assert.ok(
      BUILDERS.some((source) => source.includes(`export function ${spec.builder}(`)),
      `${name} points at missing builder ${spec.builder}()`
    );

    const roles = new Set<string>();
    const hexes = new Set<string>();
    for (const entry of spec.entries) {
      assert.match(entry.hex, /^#[0-9a-f]{6}$/, `${name}: bad hex ${entry.hex}`);
      assert.ok(entry.role.trim().length > 0, `${name}: entry ${entry.hex} has no role`);
      assert.ok(!roles.has(entry.role), `${name}: duplicate role ${entry.role}`);
      assert.ok(!hexes.has(entry.hex), `${name}: duplicate hex ${entry.hex}`);
      roles.add(entry.role);
      hexes.add(entry.hex);
    }
    assert.ok(spec.entries.length >= 5, `${name}: palette too thin`);
  }
});

test('documented colours obey the albedo contract or are declared exceptions', () => {
  for (const [name, spec] of Object.entries(LANDMARK_PALETTE)) {
    for (const entry of spec.entries) {
      if (ATMOSPHERIC_ROLES.has(entry.role)) continue;
      const { band } = auditAlbedo(parseHexColour(entry.hex));
      if (band === 'surface' || band === 'white') continue;
      assert.ok(
        PRE_CONTRACT_SURFACE_VALUES.has(entry.hex),
        `${name} / ${entry.role}: ${entry.hex} is ${band} and not a declared exception`
      );
    }
  }
});

test('builders adopt documented colours at or above the measured floor', () => {
  let adopted = 0;
  let total = 0;
  const offenders: string[] = [];
  for (const [name, spec] of Object.entries(LANDMARK_PALETTE)) {
    const body = builderBody(spec.builder);
    assert.ok(body.length > 0, `${name}: builder ${spec.builder}() has no source`);
    const hits = spec.entries.filter((entry) => body.includes(entry.hex)).length;
    adopted += hits;
    total += spec.entries.length;
    if (hits === 0) offenders.push(`${name} (${spec.builder})`);
  }
  assert.ok(
    adopted >= ADOPTED_PALETTE_ENTRIES,
    `palette adoption regressed: ${adopted}/${total} documented colours are used by their builders, floor is ${ADOPTED_PALETTE_ENTRIES}`
  );
  assert.ok(
    offenders.length <= 16,
    `builders with zero documented colours grew to ${offenders.length}: ${offenders.join(', ')}`
  );
});
