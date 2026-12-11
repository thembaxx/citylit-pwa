/**
 * Golden tests: the typed port must produce identical stdout, stderr and exit
 * codes to `scripts/compare-metrics.mjs` on the same fixture inputs, both for
 * a programs regression (exit 1) and a clean comparison (exit 0).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const ORIGINAL = path.join(ROOT, 'scripts', 'compare-metrics.mjs');
const PORT = path.join(HERE, 'compare-metrics.ts');
const BEFORE = path.join(HERE, 'fixtures', 'metrics-before.json');
const AFTER = path.join(HERE, 'fixtures', 'metrics-after.json');

interface RunResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

function run(script: string, args: string[]): RunResult {
  const child = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  assert.equal(child.error, undefined, `failed to run ${script}: ${child.error}`);
  return { status: child.status ?? -1, stdout: child.stdout ?? '', stderr: child.stderr ?? '' };
}

test('matches the original on a programs regression (exit 1)', () => {
  const expected = run(ORIGINAL, [BEFORE, AFTER]);
  const actual = run(PORT, [BEFORE, AFTER]);
  assert.equal(expected.status, 1);
  assert.match(expected.stdout, /PROGRAM|Matched states: 2/);
  assert.equal(actual.status, expected.status);
  assert.equal(actual.stdout, expected.stdout);
  assert.equal(actual.stderr, expected.stderr);
});

test('matches the original on a clean comparison (exit 0)', () => {
  const expected = run(ORIGINAL, [BEFORE, BEFORE]);
  const actual = run(PORT, [BEFORE, BEFORE]);
  assert.equal(expected.status, 0);
  assert.match(expected.stdout, /Program count: PASS/);
  assert.equal(actual.status, expected.status);
  assert.equal(actual.stdout, expected.stdout);
  assert.equal(actual.stderr, expected.stderr);
});

test('matches the original usage error when arguments are missing', () => {
  const expected = run(ORIGINAL, []);
  const actual = run(PORT, []);
  assert.equal(expected.status, 1);
  assert.equal(actual.status, 1);
  assert.equal(actual.stderr, 'Usage: compare-metrics <before.json> <after.json>\n');
});
