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
    topChunks: breakdown.slice(0, 10),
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

async function waitForWarmFrames(page, maxWaitMs = 6000) {
  return page.evaluate(async (limit) => {
    const start = performance.now();
    let last = start;
    let steadyStreak = 0;
    while (performance.now() - start < limit) {
      const dt = await new Promise((resolveDone) => requestAnimationFrame((now) => resolveDone(now - last)));
      last = performance.now();
      if (dt < 260) {
        steadyStreak++;
        if (steadyStreak >= 2) break;
      } else {
        steadyStreak = 0;
      }
    }
    return +(performance.now() - start).toFixed(0);
  }, maxWaitMs);
}

async function sampleFrames(page, count = 24) {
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

async function measureOrbitDrag(page) {
  const sampler = sampleFrames(page, 20);
  await page.mouse.move(640, 360);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(640 + i * 16, 360 + Math.sin(i / 2) * 12);
    await page.waitForTimeout(20);
  }
  await page.mouse.up();
  return sampler;
}

async function measureLandmarkSwitch(page) {
  const sampler = sampleFrames(page, 18);
  await page.keyboard.press('ArrowRight');
  return sampler;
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
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(URL_ARG, { waitUntil: 'domcontentloaded', timeout: 25000 });
  const warmupMs = await waitForWarmFrames(page, 6000);
  const idle = await sampleFrames(page, 24);
  const orbitDrag = await measureOrbitDrag(page);
  const landmarkSwitch = await measureLandmarkSwitch(page);

  let weatherExpanded = false;
  const weatherBtn = page.locator('.weather-panel button').first();
  if (await weatherBtn.count()) {
    await weatherBtn.click();
    await page.waitForTimeout(600);
    weatherExpanded = (await page.locator('[data-weather-expansion-panel]').count()) > 0;
  }
  await page.close();

  const includeMobile = process.argv.includes('--mobile');
  let mobile = null;
  if (includeMobile) {
    const mobilePage = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    mobilePage.on('console', (m) => {
      if (m.type() === 'error') errors.push(`[mobile] ${m.text()}`);
    });
    mobilePage.on('pageerror', (e) => errors.push(`[mobile] ${e.message}`));
    await mobilePage.goto(URL_ARG, { waitUntil: 'domcontentloaded', timeout: 25000 });
    const mobileWarmupMs = await waitForWarmFrames(mobilePage, 6000);
    const mobileIdle = await sampleFrames(mobilePage, 18);
    await mobilePage.close();
    mobile = { warmupMs: mobileWarmupMs, idle: mobileIdle };
  }

  console.log(
    JSON.stringify(
      {
        url: URL_ARG,
        dist: distReport,
        desktop: { warmupMs, idle, orbitDrag, landmarkSwitch },
        ...(mobile ? { mobile } : {}),
        weatherExpanded,
        errors,
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
}
