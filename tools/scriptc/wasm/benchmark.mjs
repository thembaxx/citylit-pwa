#!/usr/bin/env node
/**
 * Phase 3 gate benchmark: JS solver vs the scriptc Wasm reactor.
 *
 * Both sides run the identical `stepPhysicsConstraints` inputs (deterministic
 * seeded worlds, ground support precomputed per body) for the same number of
 * steps. The Wasm timing includes host serialization and result parsing —
 * that plumbing is part of the real cost. Outputs must match (max abs diff
 * reported); the gate passes only if the reactor median beats the JS median
 * by at least 20% at 300 bodies. Build the reactor first:
 * `node tools/scriptc/build-wasm.mjs`.
 */
import { readFileSync } from 'node:fs';
import { WASI } from 'node:wasi';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPhysicsScratch, stepPhysicsConstraints } from '../../../src/lib/dioramaPhysics.ts';
import { loadPhysicsReactor, parseStepOutput, serializeStepInput } from './loader.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_PATH = path.join(HERE, 'physics.wasm');
const BOUNDS = { minX: -20, maxX: 20, minZ: -20, maxZ: 20, floorY: 0 };
const DT = 1 / 60;

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeWorld(bodyCount, obstacleCount, seed) {
  const rand = mulberry32(seed);
  const bodies = [];
  const supportY = [];
  for (let i = 0; i < bodyCount; i++) {
    const x = -18 + rand() * 36;
    const z = -18 + rand() * 36;
    bodies.push({
      id: i + 1,
      label: `body-${i}`,
      category: i % 3 === 0 ? 'animal' : 'vehicle',
      x,
      y: 0.5 + rand() * 2,
      z,
      prevX: x,
      prevY: 0.5,
      prevZ: z,
      vx: (rand() - 0.5) * 4,
      vy: 0,
      vz: (rand() - 0.5) * 4,
      halfX: 0.2 + rand() * 0.4,
      halfY: 0.2 + rand() * 0.3,
      halfZ: 0.2 + rand() * 0.6,
      footOffsetY: -0.25,
      inverseMass: 0.5 + rand(),
      restitution: rand() * 0.4,
      grounded: false,
      maxHoverGap: 0.05,
      maxStepUp: 0.12,
      maxSnapDown: 0.4,
      kinematic: i % 17 === 0,
      collideStatic: true,
      clampToPlinth: true,
    });
    supportY.push(rand() < 0.15 ? Number.NaN : rand() < 0.5 ? 0 : 0.5);
  }
  const obstacles = [];
  for (let j = 0; j < obstacleCount; j++) {
    const cx = -15 + rand() * 30;
    const cz = -15 + rand() * 30;
    obstacles.push({
      minX: cx,
      minY: 0,
      minZ: cz,
      maxX: cx + 1 + rand() * 2,
      maxY: 0.8 + rand() * 1.5,
      maxZ: cz + 1 + rand() * 2,
    });
  }
  return { bodies, obstacles, supportY };
}

function cloneBodies(bodies) {
  return bodies.map((body) => ({ ...body }));
}

function runJs(bodies, obstacles, supportY, steps) {
  const scratch = createPhysicsScratch();
  let corrections = 0;
  for (let s = 0; s < steps; s++) {
    let probeIndex = 0;
    const probeGround = () => {
      const support = supportY[probeIndex % supportY.length];
      probeIndex += 1;
      return Number.isNaN(support) ? null : support;
    };
    corrections += stepPhysicsConstraints(bodies, obstacles, probeGround, BOUNDS, DT, scratch);
  }
  return corrections;
}

function applyOutput(bodies, output) {
  output.bodies.forEach((next, i) => {
    bodies[i].x = next.x;
    bodies[i].y = next.y;
    bodies[i].z = next.z;
    bodies[i].prevX = next.prevX;
    bodies[i].prevY = next.prevY;
    bodies[i].prevZ = next.prevZ;
    bodies[i].vx = next.vx;
    bodies[i].vy = next.vy;
    bodies[i].vz = next.vz;
    bodies[i].grounded = next.grounded;
  });
}

function runWasm(reactor, bodies, obstacles, supportY, steps) {
  let corrections = 0;
  for (let s = 0; s < steps; s++) {
    const input = serializeStepInput({ dt: DT, bounds: BOUNDS, bodies, obstacles, supportY });
    const output = parseStepOutput(reactor.step(input), bodies.length);
    corrections += output.corrections;
    applyOutput(bodies, output);
  }
  return corrections;
}

function maxAbsDiff(aBodies, bBodies) {
  let maxDiff = 0;
  const fields = ['x', 'y', 'z', 'prevX', 'prevY', 'prevZ', 'vx', 'vy', 'vz'];
  for (let i = 0; i < aBodies.length; i++) {
    for (const field of fields) {
      const diff = Math.abs(aBodies[i][field] - bBodies[i][field]);
      if (diff > maxDiff) maxDiff = diff;
    }
    if (aBodies[i].grounded !== bBodies[i].grounded) maxDiff = Math.max(maxDiff, 1);
  }
  return maxDiff;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function timeMedian(fn, repeats) {
  const samples = [];
  for (let r = 0; r < repeats; r++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  return median(samples);
}

const wasmBytes = readFileSync(WASM_PATH);
const wasi = new WASI({ version: 'preview1', args: [], env: {} });
const adapter = {
  getImportObject: () => wasi.getImportObject(),
  initialize: (instance) => wasi.initialize(instance),
};
const reactor = await loadPhysicsReactor(wasmBytes, adapter);
console.log(`reactor exports: ${reactor.exportNames.join(', ')}`);

const sizes = [
  { bodies: 60, obstacles: 8, steps: 2000 },
  { bodies: 300, obstacles: 20, steps: 1000 },
  { bodies: 1000, obstacles: 40, steps: 300 },
];
const results = [];
for (const size of sizes) {
  const world = makeWorld(size.bodies, size.obstacles, 1234 + size.bodies);
  // Equality check over a short run first.
  const jsBodies = cloneBodies(world.bodies);
  const wasmBodies = cloneBodies(world.bodies);
  runJs(jsBodies, world.obstacles, world.supportY, 25);
  runWasm(reactor, wasmBodies, world.obstacles, world.supportY, 25);
  const diff = maxAbsDiff(jsBodies, wasmBodies);

  const jsMedian = timeMedian(() => {
    runJs(cloneBodies(world.bodies), world.obstacles, world.supportY, size.steps);
  }, 5);
  const wasmMedian = timeMedian(() => {
    runWasm(reactor, cloneBodies(world.bodies), world.obstacles, world.supportY, size.steps);
  }, 5);
  const ratio = wasmMedian / jsMedian;
  results.push({ ...size, jsMs: jsMedian, wasmMs: wasmMedian, ratio, maxAbsDiff: diff });
  console.log(
    `${size.bodies} bodies x ${size.steps} steps: JS ${jsMedian.toFixed(1)}ms, ` +
      `Wasm ${wasmMedian.toFixed(1)}ms (ratio ${ratio.toFixed(2)}x), max output diff ${diff}`
  );
}

const gateRow = results.find((row) => row.bodies === 300);
const gatePass = gateRow && gateRow.ratio <= 0.8 && gateRow.maxAbsDiff < 1e-9;
console.log(
  `\n${gatePass ? 'GATE PASS' : 'GATE FAIL'}: reactor must be >=20% faster at 300 bodies with identical output`
);
console.log(JSON.stringify({ results, gatePass: Boolean(gatePass) }, null, 2));
