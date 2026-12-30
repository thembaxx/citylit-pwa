#!/usr/bin/env node
/**
 * Repeatable browser baseline for idle main-thread cost and landmark switches.
 *
 * Starts the Vite dev or preview server and a fresh Puppeteer browser context. This is a
 * comparative workload, not a device certification: use the same machine,
 * browser, renderer, viewport, and flags when comparing runs.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer';
import { startQaServer } from './qaServer.mjs';

const { values } = parseArgs({
  options: {
    preview: { type: 'boolean', default: false },
    fps: { type: 'string', default: 'auto' },
    renderer: { type: 'string', default: 'webgl' },
    device: { type: 'string', default: 'desktop' },
    'idle-seconds': { type: 'string', default: '10' },
    switches: { type: 'string', default: '8' },
    prepare: { type: 'boolean',default:false },
    out: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
  allowPositionals: false,
});

if (values.help) {
  console.log(`Usage: node scripts/benchmark-performance.mjs [options]

Options:
  --preview                      Use the production build in dist
  --fps <auto|60|30>              Frame cap (default auto)
  --renderer <webgl|webgpu|auto>  Renderer preference (default webgl)
  --device <desktop|mobile>       Viewport/DPR profile (default desktop)
  --idle-seconds <n>              Idle sample duration, 5-60 (default 10)
  --switches <n>                  Landmark transitions, 4-20 (default 8)
  --prepare                      Wait for predictive preparation, reported separately
  --out <file>                    Optional JSON output path
`);
  process.exit(0);
}

if (!['auto', '30', '60'].includes(values.fps)) throw new Error('Invalid --fps');
const renderer = values.renderer;
const device = values.device;
const idleSeconds = Number(values['idle-seconds']);
const switchCount = Number(values.switches);
if (!['webgl', 'webgpu', 'auto'].includes(renderer)) throw new Error('Invalid --renderer');
if (!['desktop', 'mobile'].includes(device)) throw new Error('Invalid --device');
if (!Number.isInteger(idleSeconds) || idleSeconds < 5 || idleSeconds > 60) {
  throw new Error('--idle-seconds must be an integer from 5 to 60');
}
if (!Number.isInteger(switchCount) || switchCount < 4 || switchCount > 20) {
  throw new Error('--switches must be an integer from 4 to 20');
}

const viewport = device === 'mobile'
  ? { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
  : { width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false };
const server = await startQaServer({ mode: values.preview ? 'preview' : 'dev', port: Number(process.env.QA_PERF_PORT ?? 3005) });
let browser;

try {
  // Old headless ('shell') rather than new headless: new headless throttles
  // requestAnimationFrame on an idle-looking page after ~6 s (measured on a blank
  // page), which corrupts frame-time and switch-latency numbers. Shell headless
  // also defaults to software GL (Basic Render Driver); --use-angle=d3d11 puts it
  // on the real GPU so the numbers match the app's renderer.
  browser = await puppeteer.launch({
    headless: 'shell',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'],
  });
  const page = await browser.newPage();
  await page.setViewport(viewport);
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  const cdp = await page.createCDPSession();
  await cdp.send('Performance.enable');
  const startedAt = new Date().toISOString();
  await page.goto(`${server.url}/?renderer=${renderer}&_perf=${Date.now()}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.bringToFront();
  await page.waitForFunction(
    () => Boolean(window.citylitEngine?.rendererBackend && window.citylitEngine?.currentGroup),
    { timeout: 120000 }
  );
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Sketching the 3D landmarks"]'),
    { timeout: 30000 }
  );

  // Pin quality to reduce adaptive-quality differences between runs. The engine
  // still enforces its software-renderer floor; actual tier/scale are recorded.
  await page.evaluate((cap) => {
    window.citylitEngine.applyQuality('high');
    window.citylitEngine.setFpsCap(cap);
  }, values.fps);
  await page.waitForFunction(() => {
    const engine = window.citylitEngine;
    return engine && engine.currentGroup && engine.dissolvePhase === 0 && !engine.camGoal;
  }, { timeout: 30000 });
  await new Promise((resolve) => setTimeout(resolve, 3000));
  await page.evaluate(() => {
    const engine = window.citylitEngine;
    const stats = { starts: [], renderMs: [], renderCalls: 0, buildEvents: [], pendingMounts: new Map() };
    // The composer bypasses the renderer wrapper. Count one complete pass
    // per frame in both paths, including CPU stalls on first shader use.
    const originalRender = engine.renderCurrentPass.bind(engine);
    engine.renderCurrentPass = (...args) => {
      const start = performance.now();
      stats.starts.push(start);
      try { return originalRender(...args); }
      finally {
        stats.renderMs.push(performance.now() - start);
        stats.renderCalls++;
        if (stats.awaitingDraw) {
          stats.awaitingDraw = false;
          stats.firstDraw = performance.now();
        }
      }
    };
    // The crossfade is drawn after the composer, outside renderCurrentPass.
    // Measure it separately to catch synchronous first-use shader links.
    if (engine.handoff) {
      const present = engine.handoff.present.bind(engine.handoff);
      engine.handoff.present = (...args) => {
        const start = performance.now();
        try { return present(...args); }
        finally { stats.maxHandoffMs = Math.max(stats.maxHandoffMs ?? 0, performance.now() - start); }
      };
    }
    const originalBuild = engine.buildLandmarkGroup.bind(engine);
    engine.buildLandmarkGroup = (index, ...args) => {
      const start = performance.now();
      try { return originalBuild(index, ...args); }
      finally {
        stats.buildEvents.push({ index, syncBuildMs: performance.now() - start });
      }
    };
    if(engine.runBuildSlice){
      const slice=engine.runBuildSlice.bind(engine);
      engine.runBuildSlice=(index,steps)=>{
        const start=performance.now();
        try{return slice(index,steps)}
        finally{stats.buildEvents.push({index,syncBuildMs:performance.now()-start})}
      };
    }
    const originalMounted = engine.callbacks.onLandmarkMounted;
    engine.callbacks.onLandmarkMounted = (index) => {
      originalMounted?.(index);
      const resolve = stats.pendingMounts.get(index);
      if (resolve) {
        stats.pendingMounts.delete(index);
        stats.awaitingDraw = true;
        resolve(performance.now());
      }
    };
    stats.frameStats = () => {
      const gaps = stats.starts.slice(1).map((time, i) => time - stats.starts[i]).sort((a,b) => a-b);
      return {
        frameP95Ms: gaps.length ? +gaps[Math.ceil(gaps.length * 0.95)-1].toFixed(2) : null,
        longestFrameMs: gaps.length ? +gaps.at(-1).toFixed(2) : null,
        gapsOver50Ms: gaps.filter(ms => ms > 50).length,
      };
    };
    window.performanceBenchmark = stats;
  });

  const metricValues = async () => {
    const response = await cdp.send('Performance.getMetrics');
    return Object.fromEntries(response.metrics.map(({ name, value }) => [name, value]));
  };
  await page.evaluate(() => {
    window.performanceBenchmark.starts.length = 0;
    window.performanceBenchmark.renderMs.length = 0;
    window.performanceBenchmark.renderCalls = 0;
  });
  await new Promise((resolve) => setTimeout(resolve, 3000));
  await page.evaluate(() => {
    window.performanceBenchmark.starts.length = 0;
    window.performanceBenchmark.renderMs.length = 0;
    window.performanceBenchmark.renderCalls = 0;
  });
  const beforeIdle = await metricValues();
  const idleStartedAt = await page.evaluate(() => performance.now());
  await page.evaluate((ms) => new Promise((resolve) => setTimeout(resolve, ms)), idleSeconds * 1000);
  const afterIdle = await metricValues();
  const idleEndedAt = await page.evaluate(() => performance.now());
  const idle = await page.evaluate((sample) => {
    const engine = window.citylitEngine;
    const renderSamples = window.performanceBenchmark.renderMs.splice(0);
    const sorted = [...renderSamples].sort((a, b) => a - b);
    const percentile = (fraction) => sorted.length
      ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)]
      : 0;
    const renderCpuTotal = renderSamples.reduce((sum, value) => sum + value, 0);
    return {
      ...window.performanceBenchmark.frameStats(),
      sampleSeconds: sample.sampleSeconds,
      rendererCalls: window.performanceBenchmark.renderCalls,
      rendersPerSecond: +(window.performanceBenchmark.renderCalls / sample.sampleSeconds).toFixed(2),
      renderCpuMs: +renderCpuTotal.toFixed(2),
      renderCpuMsPerCall: renderSamples.length
        ? +(renderCpuTotal / renderSamples.length).toFixed(3)
        : 0,
      renderCpuP95Ms: +percentile(0.95).toFixed(3),
      backend: engine.rendererBackend,
      qualitySetting: engine.qualitySetting,
      qualityTier: engine.qualityIndex,
      pixelRatio: engine.renderer.getPixelRatio(),
      devicePixelRatio: window.devicePixelRatio,
    };
  }, { sampleSeconds: (idleEndedAt - idleStartedAt) / 1000 });
  idle.taskDurationMs = +((afterIdle.TaskDuration - beforeIdle.TaskDuration) * 1000).toFixed(2);
  idle.scriptDurationMs = +((afterIdle.ScriptDuration - beforeIdle.ScriptDuration) * 1000).toFixed(2);
  idle.jsHeapDeltaMb = +((afterIdle.JSHeapUsedSize - beforeIdle.JSHeapUsedSize) / 1048576).toFixed(2);

  // Feed a reproducible five-second camera sweep through the real orbit
  // controls. Elapsed time drives the angle so slow devices cover the same arc.
  const orbit = await page.evaluate(async () => {
    const engine = window.citylitEngine;
    const stats = window.performanceBenchmark;
    stats.starts.length = 0;
    const controls = engine.controls;
    controls.dispatchEvent({ type: 'start' });
    const started = performance.now();
    let last = started;
    try {
      await new Promise(resolve => {
        function move(now) {
          const elapsed = Math.min(5000, Math.max(0, now - started));
          controls.rotateLeft((started + elapsed - last) * Math.PI / 10000);
          last = started + elapsed;
          if (elapsed < 5000) requestAnimationFrame(move);
          else resolve();
        }
        requestAnimationFrame(move);
      });
      return {
        ...stats.frameStats(),
        rendersPerSecond: +(stats.starts.length * 1000 / (performance.now() - started)).toFixed(2),
        pixelRatio: engine.renderer.getPixelRatio(),
        qualityTier: engine.qualityIndex,
      };
    } finally {
      controls.dispatchEvent({ type: 'end' });
    }
  });

  // A spread-out deterministic sequence avoids measuring only the adjacent
  // neighbor that the engine intentionally prewarms. Repeated indices reveal
  // whether the regular LRU cache retains a target, without tampering with it.
  const sequence = Array.from({ length: switchCount }, (_, i) =>
    i < 4 ? [7, 22, 4, 17][i] : [7, 22, 4, 17][i % 4]
  );
  const switches = await page.evaluate(async (targets,prepare) => {
    const engine = window.citylitEngine;
    const stats = window.performanceBenchmark;
    const results = [];
    for (const index of targets) {
      const prepStart=performance.now();
      if(prepare){
        engine.prepareLandmark(index);
        while(!engine.landmarkCache.get(index)?.group.userData.uploadReady && performance.now()-prepStart<20000){
          await new Promise(resolve=>setTimeout(resolve,32));
        }
      }
      const preparationMs=prepare?+(performance.now()-prepStart).toFixed(1):0;
      const stagedMeshes=engine.landmarkCache.get(index)?.group.userData.stagedMeshes??0;
      const cacheHitAtRequest = engine.landmarkCache.has(index);
      const buildStart = stats.buildEvents.length;
      stats.starts.length = 0;
      stats.renderMs.length = 0;
      stats.maxHandoffMs = 0;
      const requestedAt = performance.now();
      stats.starts.push(requestedAt);
      const mountedAt = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          stats.pendingMounts.delete(index);
          reject(new Error(`Timed out waiting for landmark ${index} to mount`));
        }, 20000);
        stats.pendingMounts.set(index, (time) => {
          clearTimeout(timer);
          resolve(time);
        });
        engine.transitionToLandmark(index);
      });
      // Let the dissolve settle before the next request to keep each sample
      // independent and allow ordinary idle prewarming to continue naturally.
      await new Promise((resolve) => setTimeout(resolve, 1200));
      while (stats.awaitingDraw || engine.dissolvePhase !== 0) {
        if (performance.now() - mountedAt > 35000) throw new Error('Landmark did not finish drawing: ' + index);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const builds = stats.buildEvents.slice(buildStart).filter((event) => event.index === index);
      results.push({
        index,
        cacheHitAtRequest,
        preparationMs,stagedMeshes,
        workerVertices: engine.currentGroup?.userData.surfaceBake?.workerVertices ?? 0,
        shaderPrograms: engine.renderer.raw.info.programs?.length,
        ...stats.frameStats(),
        selectionToFirstDrawMs: +(stats.firstDraw - requestedAt).toFixed(2),
        maxHandoffMs: +stats.maxHandoffMs.toFixed(2),
        maxRenderCpuMs: stats.renderMs.length ? +Math.max(...stats.renderMs).toFixed(2) : null,
        selectionToMountedMs: +(mountedAt - requestedAt).toFixed(2),
        syncBuildMs: builds.length ? +builds.reduce((sum,b)=>sum+b.syncBuildMs,0).toFixed(2) : null,
        longestBuildSliceMs: builds.length ? +Math.max(...builds.map(b=>b.syncBuildMs)).toFixed(2) : null,
        buildSlices: builds.length,
      });
    }
    const summarize = (samples) => {
      const sorted = samples.slice().sort((a, b) => a - b);
      const percentile = (fraction) => sorted.length
        ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)]
        : null;
      return {
        count: sorted.length,
        medianMs: percentile(0.5) === null ? null : +percentile(0.5).toFixed(2),
        p95Ms: percentile(0.95) === null ? null : +percentile(0.95).toFixed(2),
      };
    };
    const cold = results.filter((result) => !result.cacheHitAtRequest);
    const cached = results.filter((result) => result.cacheHitAtRequest);
    return {
      results,
      summary: {
        all: summarize(results.map((result) => result.selectionToMountedMs)),
        cacheMiss: summarize(cold.map((result) => result.selectionToMountedMs)),
        cacheHit: summarize(cached.map((result) => result.selectionToMountedMs)),
        synchronousBuildCacheMiss: summarize(cold.map((result) => result.syncBuildMs).filter((value) => value !== null)),
      },
    };
  }, sequence, values.prepare);

  const report = {
    capturedAt: startedAt,
    workload: {
      build: values.preview ? 'preview' : 'dev',
      fpsCap: values.fps,
      rendererPreference: renderer,
      device,
      browser: await page.evaluate(() => navigator.userAgent),
      viewport,
      idleSeconds,
      switches: switchCount,
      switchSequence: sequence,
      prepare: values.prepare,
      note: 'Compare runs only with the same machine, browser, backend, viewport and settings.',
    },
    idle,
    orbit,
    switches: switches.results,
    switchSummary: switches.summary,
    errors,
  };
  if (values.out) {
    const outputPath = path.resolve(values.out);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  }
  console.log(JSON.stringify(report, null, 2));
  if (errors.length) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
} finally {
  await browser?.close();
  await server.stop();
}
