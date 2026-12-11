#!/usr/bin/env node
/**
 * Run every check CI runs, with the same commands, and print an evidence block.
 *
 * This exists because the check list lived in AGENTS.md, where it could drift
 * from package.json, and because `npm` resolves to npm.ps1 on Windows hosts with
 * a restrictive execution policy. Spawning npm.cmd from Node avoids both.
 *
 *   node scripts/verify.mjs              # all checks
 *   node scripts/verify.mjs --only test  # one or more, comma separated
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CHECKS = ['lint', 'format:check', 'test', 'build'];
const args = process.argv.slice(2);
const onlyIndex = args.indexOf('--only');
const selected =
  onlyIndex >= 0 ? args[onlyIndex + 1].split(',').map((name) => name.trim()) : CHECKS;

const unknown = selected.filter((name) => !CHECKS.includes(name));
if (unknown.length > 0) {
  console.error(`Unknown check(s): ${unknown.join(', ')}. Known: ${CHECKS.join(', ')}`);
  process.exit(2);
}

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
for (const name of selected) {
  if (!pkg.scripts?.[name]) {
    console.error(`package.json has no script "${name}"`);
    process.exit(2);
  }
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const started = Date.now();
const results = [];

function git(...argv) {
  const run = spawnSync('git', argv, { cwd: ROOT, encoding: 'utf8' });
  return run.status === 0 ? run.stdout.trim() : '';
}

const commit = git('rev-parse', '--short', 'HEAD');
const dirty = git('status', '--porcelain').length > 0;

for (const name of selected) {
  const startedCheck = Date.now();
  console.log(`\n$ npm run ${name}`);
  // Windows cannot exec npm.cmd directly (Node rejects .cmd without a shell).
  // Inline literal options per branch: a computed `shell` value (or a computed
  // options object) is the one form scriptc cannot compile — see
  // docs/SCRIPTC_PLAN.md. The branches keep the Windows .cmd behaviour identical.
  const runArgs = ['run', name];
  const run =
    process.platform === 'win32'
      ? spawnSync(npm, runArgs, { cwd: ROOT, stdio: 'inherit', shell: true })
      : spawnSync(npm, runArgs, { cwd: ROOT, stdio: 'inherit', shell: false });
  if (run.error) console.error(String(run.error));
  results.push({ name, status: run.status, seconds: (Date.now() - startedCheck) / 1000 });
  if (run.status !== 0) break;
}

const failed = results.filter((result) => result.status !== 0);
console.log('\n--- verify evidence ---');
console.log(`commit: ${commit || '(no git)'}${dirty ? ' (dirty tree)' : ''}`);
for (const result of results) {
  console.log(
    `${result.status === 0 ? 'PASS' : 'FAIL'}  ${result.name.padEnd(12)} ${result.seconds.toFixed(1)}s`
  );
}
console.log(
  `total: ${((Date.now() - started) / 1000).toFixed(1)}s, ${results.length}/${selected.length} ran`
);

if (failed.length > 0) {
  console.log(`\nfailed: ${failed.map((result) => result.name).join(', ')}`);
  process.exit(1);
}
if (!existsSync(join(ROOT, 'node_modules'))) {
  console.log('warning: node_modules is missing; install before trusting these results');
}
