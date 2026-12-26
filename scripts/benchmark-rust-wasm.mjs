#!/usr/bin/env node
/**
 * Benchmark JS implementations against `public/wasm/citylit_wasm.wasm`
 * using the same batched typed-array inputs the browser bridge sends.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  fillFbm2GridJs,
  generatePolyDotsJs,
  instantiateRustWasmBytes,
  mulberry32FillJs,
} from '../src/lib/rustWasmBridge.ts';
import { separateCircleAgentsXZ } from '../src/lib/dioramaPhysics.ts';

const ROOT = resolve(import.meta.dirname, '..');
const WASM_PATH = join(ROOT, 'public', 'wasm', 'citylit_wasm.wasm');

function medianMs(fn, iterations = 25) {
  // Warm up JIT / Wasm tiers.
  for (let i = 0; i < 5; i++) fn();
  const times = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)];
}

const agentCount = 180;
const baseAx = new Float32Array(agentCount);
const baseAz = new Float32Array(agentCount);
const scales = new Float32Array(agentCount);
for (let i = 0; i < agentCount; i++) {
  baseAx[i] = (i % 15) * 0.25;
  baseAz[i] = Math.floor(i / 15) * 0.25;
  scales[i] = 0.9 + (i % 5) * 0.08;
}

const saPoly = [
  16.45, -28.6, 20.0, -24.8, 22.8, -25.4, 25.4, -25.7, 29.5, -22.1, 31.8, -24.0, 32.9, -26.8,
  31.2, -29.8, 27.9, -33.0, 23.0, -34.2, 18.4, -34.3, 17.8, -32.0,
];
const lesothoHole = [27.0, -30.6, 29.4, -30.6, 29.4, -28.6, 27.0, -28.6];

const workAx = new Float32Array(agentCount);
const workAz = new Float32Array(agentCount);

const jsResults = {
  separateAgents: medianMs(() => {
    workAx.set(baseAx);
    workAz.set(baseAz);
    separateCircleAgentsXZ(workAx, workAz, scales, agentCount, 0.24);
  }),
  fbm2Grid256: medianMs(() => fillFbm2GridJs(256, 256, -4, -4, 8 / 256, 8 / 256), 15),
  mulberry32_65536: medianMs(() => mulberry32FillJs(0x5a17c1, 65536), 25),
  globeDots: medianMs(() => generatePolyDotsJs(saPoly, 0.15, 5.015, [lesothoHole]), 15),
};

console.log('--- JS baseline (median ms) ---');
for (const [name, ms] of Object.entries(jsResults)) {
  console.log(`${name.padEnd(20)} ${ms.toFixed(3)} ms`);
}

if (!existsSync(WASM_PATH)) {
  console.log(
    '\n[citylit-wasm] No public/wasm/citylit_wasm.wasm found. Run `npm run wasm:build` on a machine with Rust + wasm32-unknown-unknown to compare.'
  );
  process.exit(0);
}

const adapter = await instantiateRustWasmBytes(readFileSync(WASM_PATH));
const wasmResults = {
  separateAgents: medianMs(() => {
    workAx.set(baseAx);
    workAz.set(baseAz);
    adapter.separateCircleAgentsXZ(workAx, workAz, scales, agentCount, 0.24);
  }),
  fbm2Grid256: medianMs(() => adapter.fillFbm2Grid(256, 256, -4, -4, 8 / 256, 8 / 256), 15),
  mulberry32_65536: medianMs(() => adapter.mulberry32Fill(0x5a17c1, 65536), 25),
  globeDots: medianMs(() => adapter.generatePolyDots(saPoly, 0.15, 5.015, [lesothoHole]), 15),
};

console.log('\n--- Rust/Wasm vs JS (median ms) ---');
for (const name of Object.keys(jsResults)) {
  const js = jsResults[name];
  const wasm = wasmResults[name];
  const speedup = wasm > 0 ? (js / wasm).toFixed(2) : 'n/a';
  console.log(`${name.padEnd(20)} js=${js.toFixed(3)}ms  wasm=${wasm.toFixed(3)}ms  (${speedup}x)`);
}
