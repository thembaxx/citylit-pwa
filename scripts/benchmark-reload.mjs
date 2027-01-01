// Run after pnpm build. Optionally pass an output directory and a saved dist directory.
import { preview } from 'vite';
import puppeteer from 'puppeteer';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [out = '.tmp_qa/reload-idle/current', outDir = 'dist', ...only] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const server = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port: 3039, strictPort: true },
});
const origin = server.resolvedUrls.local[0];
const profiles = {
  desktop: { width: 1280, height: 800, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
// Pin the hero weather for comparable runs or use live conditions.
const weather = process.env.CITYLIT_WEATHER ?? 'cloud';
if (!['cloud', 'sun', 'rain', 'live'].includes(weather)) throw Error('Unsupported weather');
// CITYLIT_IDLE_ONLY=1 runs three settled samples without a reload in between.
const idleOnly = process.env.CITYLIT_IDLE_ONLY === '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(device, backend) {
  const id = device + '-' + backend;
  const browser = await puppeteer.launch({
    headless: backend === 'webgpu' ? true : 'shell',
    args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'],
  });
  const version = await browser.version();
  const rows = [],
    errors = [];
  try {
    const page = await browser.newPage();
    page.on('requestfailed', (request) => {
      console.log(
        'Failed request',
        request.url().split('?')[0].slice(0, 180),
        request.failure()?.errorText
      );
    });
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && errors.length < 10) {
        errors.push(m.text().slice(0, 500));
        console.log(errors.at(-1));
      }
    });
    await page.setViewport(profiles[device]);
    await page.evaluateOnNewDocument((condition) => {
      const documentStart = performance.now();
      // Pin the UI observation as well as the engine. Leave local assets,
      // cache behavior and all non-weather fetches untouched.
      if (condition !== 'live') {
        const originalFetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = new URL(input instanceof Request ? input.url : input, location.href);
          if (url.origin !== 'https://api.open-meteo.com' || url.pathname !== '/v1/forecast') {
            return originalFetch(input, init);
          }
          return Promise.resolve(
            Response.json({
              current: {
                time: '2026-01-01T12:00',
                temperature_2m: 20,
                relative_humidity_2m: 50,
                apparent_temperature: 20,
                is_day: 1,
                precipitation: condition === 'rain' ? 2 : 0,
                weather_code: condition === 'rain' ? 61 : condition === 'sun' ? 0 : 3,
                cloud_cover: condition === 'sun' ? 0 : 100,
                wind_speed_10m: 2,
                wind_direction_10m: 180,
                wind_gusts_10m: 3,
              },
            })
          );
        };
      }
      localStorage.setItem('cl-st', JSON.stringify({ quality: 'high', fpsCap: 'auto' }));
      const q = (window.bootTrace = {
        marks: { documentStart, storageDone: performance.now() },
        draws: [],
        costs: [],
      });
      const now = () => performance.now();
      q.tasks = [];
      if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
        new PerformanceObserver((list) => {
          for (const t of list.getEntries()) q.tasks.push([t.startTime, t.duration]);
        }).observe({ type: 'longtask', buffered: true });
      }
      document.addEventListener('readystatechange', () => {
        q.marks[document.readyState] = now();
      });
      requestAnimationFrame(() => {
        q.marks.firstRaf = now();
      });
      const pipelines = { sync: 0, async: 0, late: [], syncLabels: [] };
      q.pipelines = pipelines;
      for (const [method, key] of [
        ['createRenderPipeline', 'sync'],
        ['createRenderPipelineAsync', 'async'],
      ]) {
        const proto = window.GPUDevice?.prototype;
        if (!proto?.[method]) continue;
        const original = proto[method];
        proto[method] = function (...args) {
          pipelines[key]++;
          if (key === 'sync' && pipelines.syncLabels.length < 64) {
            pipelines.syncLabels.push({ label: args[0]?.label, ms: now() });
          }
          if (q.marks.firstScene && pipelines.late.length < 32) {
            pipelines.late.push({
              type: key,
              label: args[0]?.label,
              ms: now() - q.marks.firstScene,
            });
          }
          return original.apply(this, args);
        };
      }
      document.addEventListener('DOMContentLoaded', () => {
        q.marks.dom = now();
      });
      let engine;
      // Attribute navigation stalls separately from app construction and submission.
      for (const [proto, key] of [
        [window.GPU?.prototype, 'requestAdapter'],
        [window.GPUAdapter?.prototype, 'requestDevice'],
        [HTMLCanvasElement.prototype, 'getContext'],
      ]) {
        if (!proto?.[key]) continue;
        const original = proto[key];
        proto[key] = function (...args) {
          const name = key === 'getContext' ? 'context-' + args[0] : key;
          if (key === 'requestAdapter') q.probes = (q.probes ?? 0) + 1;
          const start = now();
          q.marks[name] ??= start;
          const result = original.apply(this, args);
          const done = () => {
            q.marks[name + 'Done'] = now();
          };
          if (result?.then) result.then(done, done);
          else if (q.marks[name] === start) done();
          return result;
        };
      }
      Object.defineProperty(window, 'citylitEngine', {
        configurable: true,
        get: () => engine,
        set(e) {
          engine = e;
          if (!e) return;
          q.marks.engine = now();
          const build = e.landmarkBuildSteps;
          if (build)
            e.landmarkBuildSteps = function (...args) {
              if (args[1] && args[2]) q.marks.firstDeferredBuild ??= now();
              return build.apply(this, args);
            };
          if (condition !== 'live') {
            const apply = e.setWeather.bind(e, condition, false, 12);
            e.setWeather = e.setLiveWeather = apply;
            queueMicrotask(apply);
          }
          for (const key of [
            'prepareEnvironmentAsync',
            'showLandmarkImmediate',
            'waitForActiveShaders',
            'renderCurrentPass',
          ]) {
            const fn = e[key];
            if (!fn) continue;
            e[key] = function (...args) {
              const start = now();
              q.marks[key] ??= start;
              const result = fn.apply(this, args);
              if (key === 'renderCurrentPass') {
                q.draws.push(start);
                if (q.probeQueue && (q.draws.length <= 6 || q.draws.length % 10 === 0)) {
                  const sample = { draw: q.draws.length, submitted: now() };
                  q.probeQueue.push(sample);
                  e.renderer.raw.backend?.device?.queue?.onSubmittedWorkDone().then(
                    () => {
                      sample.done = now();
                    },
                    () => {}
                  );
                }
                q.costs.push(now() - start);
                if (e.currentGroup && !q.marks.firstScene) {
                  q.marks.firstScene = now();
                  e.renderer.raw.backend?.device?.queue?.onSubmittedWorkDone().then(
                    () => {
                      q.marks.gpuDone = now();
                    },
                    () => {}
                  );
                }
                if (q.draws.length === 30) q.marks.draw30 ??= now();
              }
              if (!q.marks[key + 'Done']) {
                const done = () => {
                  q.marks[key + 'Done'] ??= now();
                };
                if (result?.then) result.then(done, done);
                else done();
              }
              return result;
            };
          }
        },
      });
      let splash;
      const observer = new MutationObserver(() => {
        splash ??= document.querySelector('.boot-splash');
        if (!splash) return;
        if (splash.classList.contains('opacity-0')) q.marks.fade ??= now();
        if (!splash.isConnected) {
          q.marks.gone = now();
          observer.disconnect();
        }
      });
      observer.observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class'],
      });
    }, weather);
    for (let pass = 0; pass < (idleOnly ? 1 : 3); pass++) {
      const navigationStart = performance.now();
      if (!pass)
        await page.goto(origin + '?renderer=' + backend, {
          waitUntil: 'domcontentloaded',
          timeout: 90000,
        });
      else await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.waitForFunction(
        () => window.bootTrace.marks.gone && window.bootTrace.marks.firstScene,
        { timeout: 120000 }
      );
      const row = await page.evaluate(() => {
        const e = window.citylitEngine;
        const marks = window.bootTrace.marks;
        const result = {
          marks,
          tasks: window.bootTrace.tasks,
          adapterRequests: window.bootTrace.probes,
          pipelines: window.bootTrace.pipelines,
          nav: performance.getEntriesByType('navigation')[0]?.toJSON(),
          resources: performance
            .getEntriesByType('resource')
            .filter((entry) => entry.startTime < marks.dom)
            .map(({ name, startTime, responseEnd, workerStart }) => ({
              name,
              startTime,
              responseEnd,
              workerStart,
            })),
          adapter: e.renderer.adapterProfile,
          scenePasses: e.renderer.postFX?.activePasses?.length,
          attachments: e.renderer.postFX?.activePasses?.[0]?.renderTarget?.textures?.map(
            (t) => t.name
          ),
          storeColor:
            e.renderer.postFX?.activePasses?.[0]?.renderTarget?.storeMultisampledColorBuffer,
          storeDepth:
            e.renderer.postFX?.activePasses?.[0]?.renderTarget?.storeMultisampledDepthBuffer,
          hdr: e.usingSkyHdr,
          backend: e.rendererBackend,
          webgpu: e.renderer.raw.backend?.isWebGPUBackend === true,
          mobile: e.mobileProfile.isMobileGpu,
          cacheHit: !!e.currentGroup.userData.landmarkCacheHit,
          bootTier: e.qualityIndex,
          samples: e.renderer.postFX?.activePasses?.[0]?.renderTarget?.samples,
          shadowAuto: e.keyLight?.shadow.autoUpdate,
          animated: e.hasAnimatedShadowScene,
          bootRatio: e.renderer.getPixelRatio(),
          controlled: !!navigator.serviceWorker?.controller,
        };
        if (result.bootTier !== 0) throw Error('Expected High quality');
        return result;
      });
      row.wallMs = performance.now() - navigationStart;
      rows.push(row);
      console.log(id, pass, JSON.stringify(row));
      if (row.backend !== backend || (backend === 'webgpu' && !row.webgpu))
        throw Error('Unexpected renderer');
      if (!pass && !idleOnly) {
        await page.evaluate(() => {
          window.bootTrace.probeQueue = [];
        });
        await sleep(3500);
        row.beforeReload = await page.evaluate(() => {
          const q = window.bootTrace;
          return {
            time: performance.now(),
            frames: q.draws.length,
            draws: q.draws,
            gpuDone: q.marks.gpuDone,
            samples: q.probeQueue,
          };
        });
        continue;
      }
      if (idleOnly) {
        await page.waitForFunction(
          () =>
            window.bootTrace.draws.length >= 60 &&
            (!window.citylitEngine.renderer.isWebGPU || window.bootTrace.marks.gpuDone),
          { timeout: 180000 }
        );
        await sleep(5000);
        row.windows = [];
      } else {
        await sleep(3000);
        await page.waitForFunction(() => window.bootTrace.draws.length >= 30, { timeout: 210000 });
      }
      for (let n = 0; n < (idleOnly ? 3 : 1); n++) {
        await page.evaluate(() => {
          const q = window.bootTrace;
          if (!q.initial) {
            const intervals = q.draws
              .slice(1)
              .map((v, i) => v - q.draws[i])
              .sort((a, b) => a - b);
            q.initial = {
              draws: q.draws,
              costs: q.costs,
              frames: q.draws.length,
              p95: intervals[Math.ceil(0.95 * intervals.length) - 1],
              max: intervals.at(-1),
            };
          }
          q.draws = [];
          q.costs = [];
          q.start = performance.now();
        });
        await sleep(10000);
        row.idle = await page.evaluate(() => {
          const e = window.citylitEngine,
            q = window.bootTrace;
          const elapsed = performance.now() - q.start;
          const gaps = q.draws
            .slice(1)
            .map((x, i) => x - q.draws[i])
            .sort((a, b) => a - b);
          let meshes = 0,
            vertices = 0;
          e.currentGroup.traverse((m) => {
            if (m.isMesh) {
              meshes++;
              vertices += m.geometry.attributes.position.count;
            }
          });
          // Resolve pipeline labels after sampling so scene inspection adds
          // no work to the first few frames.
          const lateMaterials = new Set(
            q.pipelines.late.map((p) => Number(p.label?.split('_').at(-1)))
          );
          const owners = [];
          if (lateMaterials.size)
            e.scene.traverse((object) => {
              const material = object.material;
              if (!lateMaterials.has(material?.id)) return;
              owners.push({
                id: material.id,
                name: object.name,
                parent: object.parent?.name,
                geometry: object.geometry?.type,
                vertices: object.geometry?.attributes.position?.count,
                position: object.position.toArray(),
                keys: Object.keys(object.userData),
                owner: Object.keys(e).find((key) => e[key] === object),
                weather: Object.keys(e.weather).find((key) => e.weather[key] === object),
              });
            });
          return {
            owners,
            pipelines: q.pipelines,
            initial: q.initial,
            idleTasks: q.tasks.filter(([start]) => start >= q.start),
            cpu95: q.costs.slice().sort((a, b) => a - b)[Math.ceil(0.95 * q.costs.length) - 1],
            p50: gaps[Math.floor(gaps.length / 2)],
            p99: gaps[Math.ceil(0.99 * gaps.length) - 1],
            max: gaps.at(-1),
            firstDeferredBuild: q.marks.firstDeferredBuild,
            gpuDone: q.marks.gpuDone,
            draw30: q.marks.draw30,
            frames: q.draws.length,
            ms: elapsed,
            fps: (1000 * q.draws.length) / elapsed,
            p95: gaps[Math.ceil(0.95 * gaps.length) - 1],
            gaps50: gaps.filter((x) => x > 50).length,
            cpu: q.costs.reduce((a, b) => a + b, 0) / q.costs.length,
            ratio: e.renderer.getPixelRatio(),
            tier: e.qualityIndex,
            meshes,
            vertices,
            sceneCache: e.landmarkCache.size,
          };
        });
        if (row.idle.frames < 20) throw Error('Insufficient rendered frames');
        console.log(id, pass, JSON.stringify(row.idle));
        if (idleOnly) row.windows.push(row.idle);
      }
      if (idleOnly || pass === 2) await page.screenshot({ path: path.join(out, id + '.png') });
    }
  } catch (error) {
    errors.push(String(error));
    console.error(id, String(error));
  } finally {
    const data = { id, viewport: profiles[device], browser: version, weather, rows, errors };
    await writeFile(path.join(out, id + '.json'), JSON.stringify(data, null, 2));
    if (errors.length) {
      console.error(id, errors.slice(0, 2));
      process.exitCode = 1;
    }
    if (browser.connected) await browser.close();
  }
}
try {
  for (const backend of ['webgpu', 'webgl'])
    for (const device of Object.keys(profiles)) {
      if (!only.length || only.includes(device + '-' + backend)) await run(device, backend);
    }
} finally {
  await server.close();
}
