#!/usr/bin/env node
/**
 * Build the physics Wasm reactor with the wasm32-wasi target. Kept as a small
 * Node script because setting `SCRIPTC_TARGET` inline differs between shells.
 * Requires the `@scriptc/runtime-wasm32-wasi` pack (pinned with scriptc) and
 * `zig` on PATH as the linker; see docs/SCRIPTC_PLAN.md.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

function resolveScriptcBin() {
  if (process.env.SCRIPTC_BIN && existsSync(process.env.SCRIPTC_BIN)) {
    return process.env.SCRIPTC_BIN;
  }
  const candidates = [
    path.join(ROOT, 'node_modules', 'scriptc', 'bin', 'scriptc.exe'),
    path.join(ROOT, 'node_modules', 'scriptc', 'bin', 'scriptc'),
    path.join(ROOT, 'node_modules', '.bin', 'scriptc'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error('scriptc binary not found; install scriptc or set SCRIPTC_BIN.');
}

/**
 * Directory holding a `zig` executable, or null when `zig` is already on
 * PATH. scriptc drives `zig cc` itself, so the fix for a shell that predates
 * a winget install is prepending the install directory to the child's PATH
 * (pointing `SCRIPTC_LINKER` at raw `zig.exe` breaks the subcommand call).
 * Override by putting zig on PATH or setting `SCRIPTC_LINKER` yourself.
 */
function resolveZigDir() {
  const probe = spawnSync('zig', ['version'], { encoding: 'utf8' });
  if (!probe.error && probe.status === 0) return null;
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const packagesDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
    try {
      for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || !entry.name.startsWith('zig.zig_')) continue;
        const installDir = path.join(packagesDir, entry.name);
        for (const sub of readdirSync(installDir)) {
          const candidateDir = path.join(installDir, sub);
          if (existsSync(path.join(candidateDir, 'zig.exe'))) return candidateDir;
        }
      }
    } catch {
      // No winget packages directory; fall through to the error below.
    }
  }
  throw new Error(
    'zig not found on PATH. Install zig (https://ziglang.org/download/) and restart ' +
      'the shell, then retry.'
  );
}

const bin = resolveScriptcBin();
const profile = path.join(HERE, 'wasm', 'physics.profile.json');
const out = path.join(HERE, 'wasm', 'physics.wasm');
const env = { ...process.env, SCRIPTC_TARGET: 'wasm32-wasi' };
const zigDir = resolveZigDir();
if (zigDir) env.PATH = `${zigDir};${env.PATH ?? ''}`;
const child = spawnSync(bin, ['build', '--lib', '--profile', profile, '-o', out], {
  cwd: ROOT,
  stdio: 'inherit',
  env,
});
if (child.error) throw child.error;
process.exit(child.status ?? 1);
