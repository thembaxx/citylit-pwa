#!/usr/bin/env node
/**
 * Coverage ledger for the scriptc candidates (see docs/SCRIPTC_PLAN.md).
 *
 * Runs `scriptc coverage --print=diagnostics` per entry, writes
 * `tools/scriptc/coverage-report.json`, and prints a summary table. Adopted
 * entries gate the exit code: any blocker (or a non-analyzable adopt entry)
 * fails the run. Informational entries (the browser entry, the Three.js
 * math module) are measured but cannot fail it. The browser entry is expected
 * to be non-analyzable; that expectation is part of the record.
 *
 * Usage: node tools/scriptc/coverage.mjs [--no-cache]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const REPORT_PATH = path.join(HERE, 'coverage-report.json');

const ENTRIES = [
  { id: 'server', entry: 'tools/scriptc/server.ts', mode: 'reached', adopted: true },
  { id: 'compare-metrics', entry: 'tools/scriptc/compare-metrics.ts', mode: 'full', adopted: true },
  { id: 'verify', entry: 'scripts/verify.mjs', mode: 'reached', adopted: true },
  {
    id: 'physics-harness',
    entry: 'tools/scriptc/harness-physics.ts',
    mode: 'reached',
    adopted: false,
  },
  {
    id: 'physics-wasm-entry',
    entry: 'tools/scriptc/wasm/physics.ts',
    mode: 'full',
    adopted: false,
    skipIfMissing: true,
  },
  { id: 'globe-math', entry: 'src/lib/globeMath.ts', mode: 'reached', adopted: false },
  { id: 'app-entry', entry: 'src/App.tsx', mode: 'reached', adopted: false, expectFailure: true },
];

function resolveScriptcBin() {
  if (process.env.SCRIPTC_BIN && existsSync(process.env.SCRIPTC_BIN)) {
    return process.env.SCRIPTC_BIN;
  }
  const cliDir = path.join(ROOT, 'node_modules', 'scriptc');
  const candidates = [
    path.join(cliDir, 'bin', 'scriptc.exe'),
    path.join(cliDir, 'bin', 'scriptc'),
    path.join(ROOT, 'node_modules', '.bin', 'scriptc'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    'scriptc binary not found; install scriptc or set SCRIPTC_BIN.'
  );
}

function runScriptc(bin, args) {
  const env = { ...process.env };
  if (process.argv.includes('--no-cache')) env.SCRIPTC_NO_CACHE = '1';
  else delete env.SCRIPTC_NO_CACHE;
  const child = spawnSync(bin, args, {
    cwd: ROOT,
    encoding: 'utf8',
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (child.error) throw child.error;
  return { status: child.status ?? -1, stdout: child.stdout ?? '', stderr: child.stderr ?? '' };
}

function parseDiagnostics(stdout) {
  const start = stdout.indexOf('{');
  if (start < 0) return null;
  try {
    return JSON.parse(stdout.slice(start));
  } catch {
    return null;
  }
}

function summarize(document) {
  if (!document) return { success: false, percentStatic: null, blockers: -1, groups: [] };
  const groups = (document.groups ?? []).map((group) => ({
    code: group.code,
    count: group.count,
    severity: group.severity,
    scope: group.scope,
  }));
  const blockers = groups
    .filter((group) => group.severity === 'error' && group.scope === 'reached')
    .reduce((sum, group) => sum + group.count, 0);
  return {
    success: Boolean(document.success),
    percentStatic: document.stats?.percentStatic ?? null,
    statementsTotal: document.stats?.statementsTotal ?? null,
    statementsStatic: document.stats?.statementsStatic ?? null,
    statementsDynamic: document.stats?.statementsDynamic ?? null,
    blockers,
    groups,
    phase: document.phase ?? null,
  };
}

const bin = resolveScriptcBin();
const versionRun = runScriptc(bin, ['--version']);
const compilerVersion = versionRun.stdout.trim();

const results = [];
let failed = false;
for (const spec of ENTRIES) {
  const entryPath = path.join(ROOT, spec.entry);
  if (spec.skipIfMissing && !existsSync(entryPath)) {
    results.push({ ...spec, skipped: true, reason: 'entry not created yet' });
    console.log(`skip  ${spec.id} (entry not created yet)`);
    continue;
  }
  const args = ['coverage', spec.entry, '--print=diagnostics'];
  if (spec.mode === 'reached') args.push('--coverage=reached');
  const run = runScriptc(bin, args);
  const document = parseDiagnostics(run.stdout);
  const summary = summarize(document);
  const isFailure = spec.adopted && (!summary.success || summary.blockers > 0);
  if (isFailure) failed = true;
  results.push({ ...spec, exitCode: run.status, ...summary });
  const pct = summary.percentStatic === null ? 'n/a' : `${summary.percentStatic}%`;
  const verdict = spec.expectFailure
    ? '(expected non-analyzable)'
    : summary.success && summary.blockers === 0
      ? 'OK'
      : 'BLOCKED';
  console.log(
    `${spec.adopted ? 'adopt' : 'info '} ${spec.id}: ${summary.statementsStatic ?? '?'}/` +
      `${summary.statementsTotal ?? '?'} static (${pct}), blockers ${summary.blockers} ${verdict}`
  );
  if (run.stderr.trim()) {
    for (const line of run.stderr.trim().split('\n').slice(0, 3)) console.log(`       ${line}`);
  }
}

const report = {
  generatedAt: new Date().toISOString(),
  compilerVersion,
  entries: results,
};
writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
console.log(`\ncompiler ${compilerVersion}; report written to ${path.relative(ROOT, REPORT_PATH)}`);
if (failed) {
  console.error('coverage ledger: adopted entries have blockers');
  process.exit(1);
}
console.log('coverage ledger: adopted entries clean');
