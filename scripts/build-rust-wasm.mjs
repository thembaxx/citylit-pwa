#!/usr/bin/env node
/**
 * Compile `crates/citylit-wasm` to `public/wasm/citylit_wasm.wasm`.
 *
 * Flags:
 *   --optional  Do not fail when `cargo` or `wasm32-unknown-unknown` is missing
 *               (used by CI/Vercel builds when shipping a prebuilt `.wasm` or
 *               falling back to the JS implementations).
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CRATE_DIR = join(ROOT, 'crates', 'citylit-wasm');
const MANIFEST = join(CRATE_DIR, 'Cargo.toml');
const TARGET_WASM = join(
  CRATE_DIR,
  'target',
  'wasm32-unknown-unknown',
  'release',
  'citylit_wasm.wasm'
);
const OUT_DIR = join(ROOT, 'public', 'wasm');
const OUT_WASM = join(OUT_DIR, 'citylit_wasm.wasm');
const OPTIONAL = process.argv.includes('--optional');

function hasCommand(cmd, args = ['--version']) {
  const res = spawnSync(cmd, args, { stdio: 'ignore' });
  return res.status === 0;
}

function hasWasmTarget() {
  const res = spawnSync('rustup', ['target', 'list', '--installed'], { encoding: 'utf8' });
  return res.status === 0 && res.stdout.split(/\r?\n/).includes('wasm32-unknown-unknown');
}

function skipOrFail(reason) {
  if (OPTIONAL) {
    const prebuilt = existsSync(OUT_WASM)
      ? ` Keeping existing public/wasm/citylit_wasm.wasm (${(statSync(OUT_WASM).size / 1024).toFixed(1)} KB).`
      : ' App will use JS fallbacks.';
    console.log(`[citylit-wasm] Skipped: ${reason}.${prebuilt}`);
    process.exit(0);
  }
  console.error(`[citylit-wasm] Error: ${reason}`);
  process.exit(1);
}

if (!existsSync(MANIFEST)) {
  skipOrFail('crates/citylit-wasm/Cargo.toml not found');
}
if (!hasCommand('cargo')) {
  skipOrFail('cargo is not installed on PATH');
}
if (!hasWasmTarget()) {
  skipOrFail('rustup target wasm32-unknown-unknown is not installed');
}

console.log('[citylit-wasm] Building release wasm32-unknown-unknown...');
const build = spawnSync(
  'cargo',
  ['build', '--manifest-path', MANIFEST, '--release', '--target', 'wasm32-unknown-unknown'],
  { cwd: ROOT, stdio: 'inherit' }
);
if (build.status !== 0) {
  process.exit(build.status ?? 1);
}
if (!existsSync(TARGET_WASM)) {
  skipOrFail(`expected artifact missing at ${TARGET_WASM}`);
}

mkdirSync(OUT_DIR, { recursive: true });
copyFileSync(TARGET_WASM, OUT_WASM);

if (hasCommand('wasm-opt')) {
  console.log('[citylit-wasm] Optimizing with wasm-opt -Oz...');
  const opt = spawnSync('wasm-opt', ['-Oz', '-o', OUT_WASM, OUT_WASM], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  if (opt.status !== 0) {
    console.warn('[citylit-wasm] wasm-opt failed; keeping unoptimized release artifact.');
  }
}

const kb = (statSync(OUT_WASM).size / 1024).toFixed(1);
console.log(`[citylit-wasm] Ready: public/wasm/citylit_wasm.wasm (${kb} KB)`);
