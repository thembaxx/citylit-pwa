#!/usr/bin/env node
/**
 * Benchmark JS implementations against both `public/wasm/citylit_wasm_blood.wasm`
 * and `public/wasm/citylit_wasm.wasm` using identical batched typed-array inputs.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import {
  fillFbm2GridJs,
  generatePolyDotsJs,
  instantiateRustWasmBytes,
  mulberry32FillJs,
  resetRustWasmForTests,
} from '../src/lib/rustWasmBridge.ts';
import { separateCircleAgentsXZ } from '../src/lib/dioramaPhysics.ts';

const ROOT = resolve(import.meta.dirname, '..');
const BLOOD_WASM_PATH = join(ROOT, 'public', 'wasm', 'citylit_wasm_blood.wasm');
const RUST_WASM_PATH = join(ROOT, 'public', 'wasm', 'citylit_wasm.wasm');

function medianMs(fn, iterations = 25) {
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
  16.45, -28.6, 20.0, -24.8, 22.8, -25.4, 25.4, -25.7, 29.5, -22.1, 31.8, -24.0, 32.9, -26.8, 31.2,
  -29.8, 27.9, -33.0, 23.0, -34.2, 18.4, -34.3, 17.8, -32.0,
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

async function benchWasm(label, wasmPath) {
  if (!existsSync(wasmPath)) {
    console.log(`\n[${label}] ${wasmPath} not found — skipping.`);
    return;
  }
  const rawBytes = readFileSync(wasmPath);
  const gzBytes = gzipSync(rawBytes).length;
  resetRustWasmForTests();
  const adapter = await instantiateRustWasmBytes(rawBytes);
  const results = {
    separateAgents: medianMs(() => {
      workAx.set(baseAx);
      workAz.set(baseAz);
      adapter.separateCircleAgentsXZ(workAx, workAz, scales, agentCount, 0.24);
    }),
    fbm2Grid256: medianMs(() => adapter.fillFbm2Grid(256, 256, -4, -4, 8 / 256, 8 / 256), 15),
    mulberry32_65536: medianMs(() => adapter.mulberry32Fill(0x5a17c1, 65536), 25),
    globeDots: medianMs(() => adapter.generatePolyDots(saPoly, 0.15, 5.015, [lesothoHole]), 15),
  };
  const arena = adapter.createAgentArena(agentCount);
  arena.scales.set(scales);
  const zeroCopy = {
    separateAgentsArena: medianMs(() => {
      arena.sync();
      arena.ax.set(baseAx);
      arena.az.set(baseAz);
      arena.separate(agentCount, 0.24);
    }, 30),
    fbm2Grid256View: medianMs(
      () => adapter.fillFbm2GridView(256, 256, -4, -4, 8 / 256, 8 / 256),
      25
    ),
    mulberry32_65536View: medianMs(() => adapter.mulberry32FillView(0x5a17c1, 65536), 40),
    globeDotsView: medianMs(
      () => adapter.generatePolyDotsView(saPoly, 0.15, 5.015, [lesothoHole]),
      25
    ),
  };
  arena.dispose();
  adapter.dispose();
  resetRustWasmForTests();

  console.log(`\n--- ${label} (${rawBytes.length} B raw / ${gzBytes} B gz) ---`);
  for (const name of Object.keys(jsResults)) {
    const js = jsResults[name];
    const wasm = results[name];
    const speedup = wasm > 0 ? (js / wasm).toFixed(2) : 'n/a';
    console.log(
      `${name.padEnd(22)} js=${js.toFixed(3)}ms  copy=${wasm.toFixed(3)}ms  (${speedup}x)`
    );
  }
  const viewMap = [
    ['separateAgentsArena', 'separateAgents'],
    ['fbm2Grid256View', 'fbm2Grid256'],
    ['mulberry32_65536View', 'mulberry32_65536'],
    ['globeDotsView', 'globeDots'],
  ];
  for (const [viewKey, jsKey] of viewMap) {
    const js = jsResults[jsKey];
    const wasm = zeroCopy[viewKey];
    const speedup = wasm > 0 ? (js / wasm).toFixed(2) : 'n/a';
    console.log(
      `${viewKey.padEnd(22)} js=${js.toFixed(3)}ms  view=${wasm.toFixed(3)}ms  (${speedup}x)`
    );
  }
}

await benchWasm('Blood/Wasm', BLOOD_WASM_PATH);
await benchWasm('Rust/Wasm', RUST_WASM_PATH);
