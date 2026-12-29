#!/usr/bin/env node
/**
 * Repeatable 60fps & startup bundle profiler for Citylit.
 * Usage: node scripts/profile-60fps.mjs [url]
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(import.meta.dirname, '..');
const URL_ARG = process.argv[2] ?? 'http://localhost:3000/';

function measureDistEager() {
  const htmlPath = resolve(ROOT, 'dist/index.html');
  if (!existsSync(htmlPath)) return null;
  const html = readFileSync(htmlPath, 'utf8');
  const files = [...new Set([...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.(?:js|css))"/g)].map((m) => m[1]))];
  let rawBytes = 0;
  let gzipBytes = 0;
  const breakdown = [];
  for (const file of files) {
    const buf = readFileSync(resolve(ROOT, 'dist/assets', file));
    const gz = gzipSync(buf).length;
    rawBytes += buf.length;
    gzipBytes += gz;
    breakdown.push({ file, rawKB: +(buf.length / 1024).toFixed(1), gzKB: +(gz / 1024).toFixed(1) });
  }
  breakdown.sort((a, b) => b.gzKB - a.gzKB);
  return {
    eagerFiles: files.length,
    totalRawKB: +(rawBytes / 1024).toFixed(1),
    totalGzKB: +(gzipBytes / 1024).toFixed(1),
    topChunks: breakdown.slice(0, 8),
  };
}

function findChrome() {
  const candidates = [
    '/root/.cache/puppeteer/chrome/linux-160.0.8195.19/chrome-linux64/chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => existsSync(p));
}

async function sampleFrames(page, count = 40) {
  return page.evaluate(async (target) => {
    const deltas = [];
    let last = performance.now();
    await new Promise((resolveDone) => {
      let n = 0;
      const step = (now) => {
        if (n > 0) deltas.push(now - last);
        last = now;
        n++;
        if (n <= target) requestAnimationFrame(step);
        else resolveDone();
      };
      requestAnimationFrame(step);
    });
    deltas.sort((a, b) => a - b);
    const pick = (q) => +(deltas[Math.min(deltas.length - 1, Math.floor(deltas.length * q))] ?? 0).toFixed(1);
    return { frames: deltas.length, p50Ms: pick(0.5), p95Ms: pick(0.95), maxMs: pick(1) };
  }, count);
}

const distReport = measureDistEager();
const { chromium } = await import('playwright');
const executablePath = findChrome();
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(URL_ARG, { waitUntil: 'domcontentloaded', timeout: 25000 });
  await page.waitForTimeout(3500);
  const idle = await sampleFrames(page, 40);

  let weatherExpanded = false;
  const weatherBtn = page.locator('.weather-panel button').first();
  if (await weatherBtn.count()) {
    await weatherBtn.click();
    await page.waitForTimeout(800);
    weatherExpanded = (await page.locator('[data-weather-expansion-panel]').count()) > 0;
  }

  console.log(JSON.stringify({ url: URL_ARG, dist: distReport, idle, weatherExpanded, errors }, null, 2));
} finally {
  await browser.close();
}
