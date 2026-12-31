#!/usr/bin/env node
/**
 * Offline tree-geometry budget audit and EZ-Tree (.glb) replacement targets.
 *
 * Zero runtime impact: this script runs purely under Node to compare the
 * current procedural tree budgets from src/three/builders/primitives.ts against
 * recommended offline-exported hero tree targets (e.g. from @dgreenheck/ez-tree).
 *
 *   node scripts/benchmark-trees.mjs
 *   node scripts/benchmark-trees.mjs --json
 */
import * as THREE from 'three';

const speciesTable = [
  { k: 0, name: 'Jacaranda', ezTreePreset: 'Oak Small / Purple Blossom', targetLod0Tris: 900 },
  { k: 1, name: 'Broadleaf', ezTreePreset: 'Oak Small / Bush', targetLod0Tris: 900 },
  { k: 2, name: 'Savannah Acacia', ezTreePreset: 'Custom Flat-Top Canopy', targetLod0Tris: 1000 },
  { k: 3, name: 'Coastal Palm', ezTreePreset: 'Palm / Frond Card', targetLod0Tris: 420 },
  { k: 4, name: 'Mountain Conifer', ezTreePreset: 'Pine Small', targetLod0Tris: 360 },
];

function R(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function stats(geo) {
  const verts = geo.attributes.position.count;
  const tris = geo.index ? geo.index.count / 3 : verts / 3;
  geo.dispose();
  return { verts, tris };
}

function crownStats(radius, seed) {
  const lobeCount = 2 + Math.floor(R(seed * 5 + 19) * 2);
  let verts = 0;
  let tris = 0;
  const detail = radius < 0.22 ? 0 : 1;
  for (let l = 0; l < lobeCount; l++) {
    const s = stats(new THREE.IcosahedronGeometry(radius, detail));
    verts += s.verts;
    tris += s.tris;
  }
  return { verts, tris };
}

function add(acc, s) {
  acc.verts += s.verts;
  acc.tris += s.tris;
}

function measureLod0(k, variant) {
  const acc = { verts: 0, tris: 0 };
  if (k === 3) {
    for (let i = 0; i < 7; i++) add(acc, stats(new THREE.CylinderGeometry(0.04, 0.05, 0.21, 7)));
    for (let i = 0; i < 3; i++) add(acc, stats(new THREE.SphereGeometry(0.045, 6, 5)));
    for (let i = 0; i < 10; i++) add(acc, stats(new THREE.ConeGeometry(0.12, 0.8, 4)));
    return acc;
  }
  if (k === 4) {
    add(acc, stats(new THREE.CylinderGeometry(0.034, 0.082, 0.96, 8)));
    for (let i = 0; i < 6; i++) add(acc, stats(new THREE.CylinderGeometry(0.1, 0.4, 0.35, 9)));
    return acc;
  }
  add(acc, stats(new THREE.CylinderGeometry(0.088, 0.135, 0.18, 7)));
  add(acc, stats(new THREE.CylinderGeometry(0.048, 0.096, 1.04, 8)));
  const limbCount = k === 2 ? 6 : 4;
  for (let i = 0; i < limbCount; i++) {
    add(acc, stats(new THREE.CylinderGeometry(0.013, 0.036, 0.68, 6)));
  }
  const count = k === 2 ? 4 : 3 + (variant === 1 ? 1 : 0);
  for (let i = 0; i < count; i++) add(acc, crownStats(0.32, i + variant * 11 + k * 5));
  for (let i = 0; i < (k === 2 ? 4 : 3); i++) {
    add(acc, crownStats(0.16, i + variant * 5 + k * 9));
  }
  return acc;
}

function measureLod(k, level) {
  const acc = { verts: 0, tris: 0 };
  const trunkSegs = level === 1 ? 5 : 4;
  if (k === 3) {
    add(acc, stats(new THREE.CylinderGeometry(0.036, 0.056, 1.15, trunkSegs)));
    const frondCount = level === 1 ? 5 : 3;
    for (let i = 0; i < frondCount; i++) add(acc, stats(new THREE.ConeGeometry(0.14, 0.78, 3)));
    return acc;
  }
  if (k === 4) {
    add(acc, stats(new THREE.CylinderGeometry(0.035, 0.075, 0.92, trunkSegs)));
    const tiers = level === 1 ? 3 : 1;
    for (let i = 0; i < tiers; i++) add(acc, stats(new THREE.ConeGeometry(0.4, 0.45, 6)));
    return acc;
  }
  add(acc, stats(new THREE.CylinderGeometry(0.04, 0.09, 1.0, trunkSegs)));
  const lobes = level === 1 ? (k === 2 ? 3 : 2) : 1;
  for (let i = 0; i < lobes; i++) add(acc, stats(new THREE.IcosahedronGeometry(0.4, level === 1 ? 1 : 0)));
  return acc;
}

const rows = speciesTable.map((entry) => {
  const lod0Variants = [0, 1, 2].map((v) => measureLod0(entry.k, v));
  const avgLod0Tris = Math.round(lod0Variants.reduce((sum, s) => sum + s.tris, 0) / 3);
  const maxLod0Tris = Math.max(...lod0Variants.map((s) => s.tris));
  const lod1 = measureLod(entry.k, 1);
  const lod2 = measureLod(entry.k, 2);
  const savingsPct = Math.round(((avgLod0Tris - entry.targetLod0Tris) / avgLod0Tris) * 100);
  return {
    species: entry.name,
    k: entry.k,
    avgLod0Tris,
    maxLod0Tris,
    lod1Tris: lod1.tris,
    lod2Tris: lod2.tris,
    targetLod0Tris: entry.targetLod0Tris,
    savingsPct,
    ezTreePreset: entry.ezTreePreset,
  };
});

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ rows }, null, 2));
} else {
  console.log('Citylit Tree Triangle Budget vs. Offline EZ-Tree Targets');
  console.log('--------------------------------------------------------');
  for (const r of rows) {
    const delta = r.savingsPct > 0 ? `-${r.savingsPct}%` : 'within budget';
    console.log(
      `k=${r.k} ${r.species.padEnd(17)} LOD0 avg=${String(r.avgLod0Tris).padStart(4)} (max ${String(r.maxLod0Tris).padStart(4)})  LOD1=${String(r.lod1Tris).padStart(3)}  LOD2=${String(r.lod2Tris).padStart(3)}  target=${String(r.targetLod0Tris).padStart(4)} (${delta})`
    );
    console.log(`    offline preset: ${r.ezTreePreset} -> bake vertex colors for wind_tree_vc`);
  }
  console.log('\nIntegration notes:');
  console.log('- Keep @dgreenheck/ez-tree out of runtime dependencies (offline export only).');
  console.log('- Strip UVs and bake vertical AO into vertex colors so InstancedMesh keeps 1 draw call per LOD.');
  console.log('- Preserve LOD distances in finalizeTreeBatch: LOD0 0m, LOD1 21.5m, LOD2 28.5m.');
}
