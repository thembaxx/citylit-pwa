/**
 * Typed port of `scripts/compare-metrics.mjs` with byte-identical output.
 *
 * Parses the two `capture-visual-matrix` stats files, narrows the parsed JSON
 * through `unknown` (instead of trusting casts, which scriptc would check at
 * runtime and throw on), and reports budget deltas. Exists so the tool can be
 * compiled to a standalone executable with `scriptc build`; the golden tests
 * compare stdout and exit codes against the original script.
 *
 * Usage: compare-metrics <before.json> <after.json>
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface MetricsState {
  readonly file?: string;
  readonly index: number;
  readonly hour: number;
  readonly weather: string;
  readonly tier: string;
  readonly viewport: string;
  readonly calls: number;
  readonly triangles: number;
  readonly programs: number;
  readonly frameMs: number;
}

interface DeltaRow {
  readonly name: string;
  readonly dCalls: number;
  readonly dTris: number;
  readonly dPrograms: number;
  readonly dMs: number;
  readonly beforeMs: number;
}

type DeltaField = 'dCalls' | 'dTris' | 'dPrograms' | 'dMs' | 'beforeMs';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireNumber(record: Record<string, unknown>, key: string, where: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${where}: expected numeric "${key}" in metrics state.`);
  }
  return value;
}

function requireString(record: Record<string, unknown>, key: string, where: string): string {
  const value = record[key];
  if (typeof value !== 'string') {
    throw new Error(`${where}: expected string "${key}" in metrics state.`);
  }
  return value;
}

function narrowState(value: unknown, where: string): MetricsState {
  if (!isRecord(value)) throw new Error(`${where}: metrics state must be an object.`);
  const rawFile = value.file;
  if (rawFile !== undefined && typeof rawFile !== 'string') {
    throw new Error(`${where}: expected string "file" in metrics state.`);
  }
  const file: string | undefined = typeof rawFile === 'string' ? rawFile : undefined;
  return {
    ...(file !== undefined ? { file } : {}),
    index: requireNumber(value, 'index', where),
    hour: requireNumber(value, 'hour', where),
    weather: requireString(value, 'weather', where),
    tier: requireString(value, 'tier', where),
    viewport: requireString(value, 'viewport', where),
    calls: requireNumber(value, 'calls', where),
    triangles: requireNumber(value, 'triangles', where),
    programs: requireNumber(value, 'programs', where),
    frameMs: requireNumber(value, 'frameMs', where),
  };
}

function readStates(filePath: string): MetricsState[] {
  const parsed: unknown = JSON.parse(readFileSync(resolve(filePath), 'utf8'));
  if (!isRecord(parsed) || !Array.isArray(parsed.states)) {
    throw new Error(`${filePath}: expected an object with a "states" array.`);
  }
  return parsed.states.map((state: unknown, index: number) =>
    narrowState(state, `${filePath} states[${index}]`)
  );
}

const [, , beforePath, afterPath] = process.argv;
if (!beforePath || !afterPath) {
  console.error('Usage: compare-metrics <before.json> <after.json>');
  process.exit(1);
}

const before = readStates(beforePath);
const after = readStates(afterPath);
const key = (state: MetricsState): string =>
  state.file?.split(/[\\/]/).pop() ||
  `${state.index}-${state.hour}-${state.weather}-${state.tier}-${state.viewport}`;

const afterByKey = new Map<string, MetricsState>(after.map((state) => [key(state), state]));

function toDeltaRow(beforeState: MetricsState, afterState: MetricsState): DeltaRow {
  return {
    name: key(beforeState),
    dCalls: afterState.calls - beforeState.calls,
    dTris: afterState.triangles - beforeState.triangles,
    dPrograms: afterState.programs - beforeState.programs,
    dMs: afterState.frameMs - beforeState.frameMs,
    beforeMs: beforeState.frameMs,
  };
}

const rows: DeltaRow[] = before.flatMap((beforeState) => {
  const afterState = afterByKey.get(key(beforeState));
  return afterState ? [toDeltaRow(beforeState, afterState)] : [];
});

if (!rows.length) throw new Error('No matching states found');

const max = (field: DeltaField): number => Math.max(...rows.map((row) => Math.abs(row[field])));
const mean = (field: DeltaField): number =>
  rows.reduce((sum, row) => sum + row[field], 0) / rows.length;
const sortedBy = (field: DeltaField): number[] =>
  rows.map((row) => row[field]).sort((a, b) => a - b);
const p95 = (field: DeltaField): number => {
  const sorted = sortedBy(field);
  return sorted[Math.floor(sorted.length * 0.95)];
};
const pct = (field: DeltaField, denominator: number): number => (mean(field) / denominator) * 100;

const worstCalls = [...rows].sort((a, b) => Math.abs(b.dCalls) - Math.abs(a.dCalls)).slice(0, 5);
const worstMs = [...rows].sort((a, b) => Math.abs(b.dMs) - Math.abs(a.dMs)).slice(0, 5);

console.log(`Matched states: ${rows.length}`);
console.log(
  `draw calls:    mean ${mean('dCalls').toFixed(2)}, max |delta| ${max('dCalls')}, worst: ` +
    worstCalls.map((row) => `${row.name} ${row.dCalls > 0 ? '+' : ''}${row.dCalls}`).join(', ')
);
console.log(`triangles:     mean ${mean('dTris').toFixed(0)}, max |delta| ${max('dTris')}`);
console.log(
  `programs:      mean ${mean('dPrograms').toFixed(2)}, max |delta| ${max('dPrograms')} ` +
    `(a program increase is a hard budget breach)`
);
console.log(
  `frame time:    mean ${mean('dMs').toFixed(2)} ms (${pct('dMs', mean('beforeMs')).toFixed(1)}%), ` +
    `p95 ${p95('dMs').toFixed(2)} ms, worst: ` +
    worstMs.map((row) => `${row.name} ${row.dMs > 0 ? '+' : ''}${row.dMs.toFixed(1)}ms`).join(', ')
);

const breaches = rows.filter((row) => row.dPrograms > 0);
if (breaches.length) {
  console.error(`PROGRAM REGRESSIONS: ${breaches.length} state(s)`);
  process.exitCode = 1;
} else {
  console.log('Program count: PASS (no state increased shader programs).');
}
