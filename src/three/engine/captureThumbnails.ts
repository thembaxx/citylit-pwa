import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import type { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import type { N8AOPass } from 'n8ao';
import { LANDMARKS } from '../../data/landmarks';
import type {
  MediaItem,
  PostcardFramingId,
  QualityIndex,
  ResolvedTheme,
} from '../../types/citylit';
import type { SceneRenderer } from '../renderer/types';
import { WU } from '../shaders';

export interface CaptureHost {
  renderer: SceneRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  composer: EffectComposer;
  renderPass: RenderPass;
  n8aoPass: N8AOPass | null;
  isSoftwareGl: boolean;
  heroRoot: THREE.Group;
  plinthGroup: THREE.Group;
  markerGroup: THREE.Group;
  directionGroup: THREE.Group;
  daylightBirdsGroup: THREE.Group;
  globeGroup: THREE.Group;
  placesGroup: THREE.Group;
  getDisposed: () => boolean;
  getContextLost: () => boolean;
  getDissolvePhase: () => number;
  getTheme: () => ResolvedTheme;
  getQualityIndex: () => QualityIndex;
  setQualityIndex: (index: QualityIndex) => void;
  getActiveIndex: () => number;
  getCurrentGroup: () => THREE.Group | null;
  setEnvironmentHidden: (flags: {
    weather: boolean;
    wind: boolean;
    horizon: boolean;
    atmosphere: boolean;
  }) => void;
  getEnvironmentHidden: () => {
    weather: boolean;
    wind: boolean;
    horizon: boolean;
    atmosphere: boolean;
  };
  buildLandmarkGroup: (index: number) => THREE.Group;
  /** Build without running the surface bake; drain it with stepDeferredBake. */
  buildLandmarkGroupDeferred?: (index: number) => THREE.Group;
  /** Drain a deferred bake for up to budgetMs; true when finished. */
  stepDeferredBake?: (group: THREE.Group, budgetMs: number) => boolean;
  isLandmarkBuilderReady?: (index: number) => boolean;
  ensureLandmarkBuilder?: (index: number) => Promise<void>;
  disposeTransientResources: (root: THREE.Object3D) => void;
  forceLodLevel0: (root: THREE.Object3D) => void;
  syncMiniatureDepth: (camera: THREE.PerspectiveCamera, target: THREE.Vector3) => void;
  setPostcardDof?: (apertureScale: number, target?: THREE.Vector3) => () => void;
  showLandmarkImmediate: (index: number) => void;
  setShadowMapSize: (size: number) => void;
  renderCurrentPass: () => void;
  /** Live engine hook: true only when the user has been idle and nothing else is compiling. */
  canRunBackgroundWork?: () => boolean;
  /** Await shader readiness for a group before drawing it (avoids first-draw link stalls). */
  warmGroupShaders?: (group: THREE.Group, target: THREE.WebGLRenderTarget) => Promise<void>;
}

export interface ThumbnailCaptureOptions {
  /** Live app background fill: idle-only, sliced bake, gentle pace, shader-gated draws. */
  background?: boolean;
}

function flipRgbaToDataUrl(
  pixels: Uint8Array,
  width: number,
  height: number,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D | null,
  imgData: ImageData | null
): string | null {
  if (!ctx || !imgData) return null;
  const dst = imgData.data;
  const stride = width * 4;
  for (let row = 0; row < height; row++) {
    const srcOff = (height - 1 - row) * stride;
    dst.set(pixels.subarray(srcOff, srcOff + stride), row * stride);
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/webp', 0.72);
}

function captureSceneVisibility(host: CaptureHost) {
  return {
    bg: (host.scene.background as THREE.Color).clone(),
    fog: host.scene.fog,
    plinth: host.plinthGroup.visible,
    markers: host.markerGroup.visible,
    hero: host.heroRoot.visible,
    globe: host.globeGroup.visible,
    places: host.placesGroup.visible,
    birds: host.daylightBirdsGroup.visible,
    dy: WU.dy.value,
    env: host.getEnvironmentHidden(),
  };
}

function setThumbnailStage(host: CaptureHost, bgHex: string): void {
  host.scene.fog = null;
  host.setEnvironmentHidden({ weather: true, wind: true, horizon: true, atmosphere: true });
  host.daylightBirdsGroup.visible = false;
  host.plinthGroup.visible = true;
  host.markerGroup.visible = false;
  host.heroRoot.visible = true;
  host.globeGroup.visible = false;
  host.placesGroup.visible = false;
  WU.dy.value = 100;
  (host.scene.background as THREE.Color).set(bgHex);
}

function restoreSceneVisibility(
  host: CaptureHost,
  saved: ReturnType<typeof captureSceneVisibility>
): void {
  host.scene.fog = saved.fog;
  (host.scene.background as THREE.Color).copy(saved.bg);
  host.plinthGroup.visible = saved.plinth;
  host.markerGroup.visible = saved.markers;
  host.heroRoot.visible = saved.hero;
  host.setEnvironmentHidden(saved.env);
  host.daylightBirdsGroup.visible = saved.birds;
  host.globeGroup.visible = saved.globe;
  host.placesGroup.visible = saved.places;
  WU.dy.value = saved.dy;
}

/**
 * Wall-clock budget for draining a thumbnail's deferred surface bake in one step.
 *
 * This runs in the offline QA capture, not the live frame loop, so there is no
 * frame to protect: the bake is drained as fast as it will go. A slice-sized
 * budget here throttles the capture to one bake advance per 24 ms timer tick
 * (measured ~9 s per landmark, ~8 min for the 55-landmark contact sheet).
 */
const THUMBNAIL_BAKE_DRAIN_BUDGET_MS = 60_000;
/** Live-app background drain slice: keeps each idle tick short while filling thumbnails. */
const THUMBNAIL_BACKGROUND_BAKE_BUDGET_MS = 2;
const THUMBNAIL_BACKGROUND_STEP_MS = 80;
const THUMBNAIL_BACKGROUND_POLL_MS = 500;

export function generateThumbnailsAsync(
  host: CaptureHost,
  onBatch: (batch: Record<number, string>) => void,
  onDone?: () => void,
  opts?: ThumbnailCaptureOptions
): () => void {
  if (
    host.isSoftwareGl ||
    (!host.renderer.supportsReadback && !host.renderer.supportsAsyncReadback)
  ) {
    onDone?.();
    return () => {};
  }
  const useAsync = host.renderer.supportsAsyncReadback;
  const W = 210;
  const H = 140;
  const thumbCam = new THREE.PerspectiveCamera(36, W / H, 0.5, 60);
  thumbCam.position.set(10.5, 5.8, 11.8);
  thumbCam.lookAt(0, 1.4, 0);

  const rt = new THREE.WebGLRenderTarget(W, H, {
    type: THREE.UnsignedByteType,
    colorSpace: THREE.SRGBColorSpace,
  });
  const pixels = new Uint8Array(W * H * 4);
  const scratchCanvas = document.createElement('canvas');
  scratchCanvas.width = W;
  scratchCanvas.height = H;
  const scratchCtx = scratchCanvas.getContext('2d');
  const imgData = scratchCtx ? scratchCtx.createImageData(W, H) : null;

  let cancelled = false;
  let cursor = 0;
  let handle = 0;
  let usingIdle = false;
  let readbackPending = false;
  let targetDisposed = false;
  // A landmark being built with a deferred bake: the bake drains in small
  // slices across ticks, then the thumbnail renders from the finished group.
  let pendingThumb: { index: number; group: THREE.Group } | null = null;

  const disposeTarget = () => {
    if (targetDisposed || readbackPending) return;
    targetDisposed = true;
    rt.dispose();
  };

  const cleanup = () => {
    if (cancelled) return;
    cancelled = true;
    if (handle) {
      if (usingIdle && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(handle);
      } else {
        window.clearTimeout(handle);
      }
    }
    if (pendingThumb) {
      host.heroRoot.remove(pendingThumb.group);
      host.disposeTransientResources(pendingThumb.group);
      pendingThumb = null;
    }
    disposeTarget();
  };

  const schedule = (fn: () => void, delay = 24) => {
    if (cancelled || host.getDisposed()) return;
    // Timer-scheduled, not requestIdleCallback: idle callbacks starve while the
    // render loop keeps the thread busy (measured), which stalled thumbnail
    // generation to a handful of steps per minute.
    usingIdle = false;
    handle = window.setTimeout(fn, delay);
  };
  const background = opts?.background === true;
  const backgroundPaused = () =>
    background && host.canRunBackgroundWork !== undefined && !host.canRunBackgroundWork();
  const stepDelay = () => (background ? THUMBNAIL_BACKGROUND_STEP_MS : 24);

  const step = async () => {
    if (cancelled || host.getDisposed()) {
      cleanup();
      return;
    }
    if (host.getContextLost() || host.getDissolvePhase() > 0) {
      schedule(step);
      return;
    }
    if (backgroundPaused()) {
      schedule(step, THUMBNAIL_BACKGROUND_POLL_MS);
      return;
    }

    if (
      host.isLandmarkBuilderReady &&
      host.ensureLandmarkBuilder &&
      !host.isLandmarkBuilderReady(cursor)
    ) {
      void host
        .ensureLandmarkBuilder(cursor)
        .then(() => {
          if (!cancelled && !host.getDisposed()) schedule(step);
        })
        .catch(() => {
          if (!cancelled && !host.getDisposed()) {
            cursor += 1;
            schedule(step);
          }
        });
      return;
    }

    // Drain the deferred bake for this thumbnail in one go: this is the offline
    // QA capture, not the live frame loop, so there is no frame to protect. A
    // small per-tick budget (4 ms) behind this loop's 24 ms timer drains a bake
    // at ~17% duty cycle, which measured ~9 s per landmark and stalled the
    // 55-landmark contact sheet past its 180 s status timeout.
    if (pendingThumb) {
      const done = host.stepDeferredBake
        ? host.stepDeferredBake(
            pendingThumb.group,
            background ? THUMBNAIL_BACKGROUND_BAKE_BUDGET_MS : THUMBNAIL_BAKE_DRAIN_BUDGET_MS
          )
        : true;
      if (!done) {
        schedule(step);
        return;
      }
    } else if (host.buildLandmarkGroupDeferred) {
      // Start the deferred bake for this landmark, then drain it next ticks.
      if (host.isLandmarkBuilderReady && !host.isLandmarkBuilderReady(cursor)) {
        schedule(step);
        return;
      }
      const group = host.buildLandmarkGroupDeferred(cursor);
      pendingThumb = { index: cursor, group };
      schedule(step);
      return;
    }

    // Only the synchronous capture may own the live scene and render target.
    // A shader link can take seconds. Keep rendering the real landmark while
    // it runs and take a fresh visibility snapshot afterwards.
    if (pendingThumb && host.warmGroupShaders) {
      await host.warmGroupShaders(pendingThumb.group, rt);
      if (cancelled || host.getDisposed()) {
        cleanup();
        return;
      }
      if (backgroundPaused() || host.getContextLost() || host.getDissolvePhase() > 0) {
        schedule(step, THUMBNAIL_BACKGROUND_POLL_MS);
        return;
      }
    }

    const savedVis = captureSceneVisibility(host);
    const savedGroup = host.getCurrentGroup();
    if (savedGroup) host.heroRoot.remove(savedGroup);

    const theme = host.getTheme();
    setThumbnailStage(
      host,
      theme === 'studio' ? '#f7f7f4' : theme === 'daylight' ? '#a8d8ec' : '#141721'
    );

    const batch: Record<number, string> = {};
    // One landmark per step (it used to do two, and each build includes the
    // synchronous surface bake). With the bake deferred, the step returns fast
    // and the bake drains in timer slices so no single thumbnail task is
    // multi-second.
    const batchEnd = Math.min(LANDMARKS.length, cursor + 1);
    const prevTarget = host.renderer.getRenderTarget();
    let captureGroup: THREE.Group | null = null;
    let readback: Promise<ArrayBufferView> | null = null;
    let readbackIndex = cursor;

    try {
      host.renderer.setRenderTarget(rt);
      for (; cursor < batchEnd; cursor++) {
        if (host.isLandmarkBuilderReady && !host.isLandmarkBuilderReady(cursor)) {
          break;
        }
        const grp =
          pendingThumb && pendingThumb.index === cursor
            ? pendingThumb.group
            : host.buildLandmarkGroup(cursor);
        pendingThumb = null;
        captureGroup = grp;
        host.forceLodLevel0(grp);
        host.heroRoot.add(grp);
        host.renderer.render(host.scene, thumbCam);
        if (useAsync) {
          readbackIndex = cursor;
          readback = host.renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H);
          readbackPending = true;
          host.heroRoot.remove(grp);
          break;
        }
        host.renderer.readRenderTargetPixels(rt, 0, 0, W, H, pixels);
        const url = flipRgbaToDataUrl(pixels, W, H, scratchCanvas, scratchCtx, imgData);
        if (url) batch[cursor] = url;
        host.heroRoot.remove(grp);
        host.disposeTransientResources(grp);
        captureGroup = null;
      }
    } finally {
      host.renderer.setRenderTarget(prevTarget);
      if (savedGroup) host.heroRoot.add(savedGroup);
      restoreSceneVisibility(host, savedVis);
      if (!readbackPending && captureGroup) {
        host.heroRoot.remove(captureGroup);
        host.disposeTransientResources(captureGroup);
        captureGroup = null;
      }
    }

    if (readback) {
      try {
        const pixelData = (await readback) as Uint8Array;
        if (!cancelled && !host.getDisposed()) {
          const url = flipRgbaToDataUrl(pixelData, W, H, scratchCanvas, scratchCtx, imgData);
          if (url) batch[readbackIndex] = url;
        }
      } catch {
        // Drop optional thumbnail on readback error.
      } finally {
        cursor = readbackIndex + 1;
        readbackPending = false;
        if (captureGroup) {
          host.heroRoot.remove(captureGroup);
          host.disposeTransientResources(captureGroup);
        }
        if (cancelled) disposeTarget();
      }
    }

    if (cancelled || host.getDisposed()) return;
    if (Object.keys(batch).length > 0) onBatch(batch);
    if (cursor < LANDMARKS.length) schedule(step, stepDelay());
    else {
      cleanup();
      onDone?.();
    }
  };

  schedule(step);
  return cleanup;
}

export function generateThumbnailsSync(host: CaptureHost): Record<number, string> {
  if (!host.renderer.supportsReadback) return {};
  const out: Record<number, string> = {};
  const thumbCam = new THREE.PerspectiveCamera(36, 1.5, 0.5, 60);
  thumbCam.position.set(10.5, 5.8, 11.8);
  thumbCam.lookAt(0, 1.4, 0);

  const savedVis = captureSceneVisibility(host);
  const prevQuality = host.getQualityIndex();
  const theme = host.getTheme();
  setThumbnailStage(
    host,
    theme === 'studio' ? '#f7f7f4' : theme === 'daylight' ? '#a8d8ec' : '#141721'
  );

  if (!host.isSoftwareGl && prevQuality !== 0) host.setQualityIndex(0);
  host.renderer.setPixelRatio(1);
  host.renderer.setSize(210, 140, false);
  if (!host.isSoftwareGl) {
    host.composer.setPixelRatio(1);
    host.composer.setSize(210, 140);
    host.renderPass.camera = thumbCam;
    if (host.n8aoPass) host.n8aoPass.camera = thumbCam;
    host.syncMiniatureDepth(thumbCam, new THREE.Vector3(0, 1.4, 0));
  }

  const savedGroup = host.getCurrentGroup();
  if (savedGroup) host.heroRoot.remove(savedGroup);

  for (let idx = 0; idx < LANDMARKS.length; idx++) {
    const grp = host.buildLandmarkGroup(idx);
    host.forceLodLevel0(grp);
    host.heroRoot.add(grp);
    if (host.isSoftwareGl) {
      host.renderer.render(host.scene, thumbCam);
    } else {
      host.renderer.shadowMap.needsUpdate = true;
      host.composer.render();
    }
    out[idx] = host.renderer.domElement.toDataURL('image/webp', 0.72);
    host.heroRoot.remove(grp);
    host.disposeTransientResources(grp);
  }

  if (savedGroup) host.heroRoot.add(savedGroup);
  host.renderPass.camera = host.camera;
  if (host.n8aoPass) host.n8aoPass.camera = host.camera;
  host.setQualityIndex(prevQuality);
  host.renderer.setSize(window.innerWidth, window.innerHeight, false);
  restoreSceneVisibility(host, savedVis);
  host.showLandmarkImmediate(host.getActiveIndex());
  return out;
}

export function captureGalleryShots(host: CaptureHost, index: number): MediaItem[] {
  if (!host.renderer.supportsReadback) return [];
  const lm = LANDMARKS[index];
  const shots: Array<{ pos: [number, number, number]; label: string }> = [
    { pos: [11.5, 6.2, 13], label: '3D view' },
    { pos: [-12, 8.5, 8], label: '3D oblique' },
    { pos: [0, 15, 3], label: '3D aerial' },
    { pos: [12, 2.2, -5], label: '3D low angle' },
  ];
  const savedPos = host.camera.position.clone();
  const savedTarget = host.controls.target.clone();
  const savedMarkers = host.markerGroup.visible;
  const savedDir = host.directionGroup.visible;
  const prevQuality = host.getQualityIndex();
  host.markerGroup.visible = false;
  host.directionGroup.visible = false;
  if (!host.isSoftwareGl) {
    if (prevQuality !== 0) host.setQualityIndex(0);
    host.setShadowMapSize(4096);
  }

  const results: MediaItem[] = shots.map((sh) => {
    host.camera.position.set(sh.pos[0], sh.pos[1], sh.pos[2]);
    host.camera.lookAt(0, 1.5, 0);
    if (!host.isSoftwareGl) host.renderer.shadowMap.needsUpdate = true;
    host.renderCurrentPass();
    const url = host.renderer.domElement.toDataURL('image/jpeg', 0.86);
    return {
      v: false,
      src: url,
      full: url,
      cap: lm.f,
      t: lm.f,
      cr: `${lm.k} · ${sh.label}`,
      lic: 'Interactive 3D render',
      rend: true,
    };
  });

  if (!host.isSoftwareGl) host.setShadowMapSize(prevQuality === 0 ? 2048 : 1024);
  if (prevQuality !== host.getQualityIndex()) host.setQualityIndex(prevQuality);
  host.markerGroup.visible = savedMarkers;
  host.directionGroup.visible = savedDir;
  host.camera.position.copy(savedPos);
  host.controls.target.copy(savedTarget);
  return results;
}

const POSTCARD_FRAMING_OFFSETS: Readonly<
  Record<Exclude<PostcardFramingId, 'current'>, readonly [number, number, number]>
> = {
  hero: [11.2, 5.8, 12.6],
  aerial: [0.4, 15.2, 4.5],
  low: [11.4, 2.2, -4.8],
  detail: [6.4, 3.2, 6.8],
};

export function capturePostcardImage(
  host: CaptureHost,
  index: number,
  weatherText: string,
  opts?: { noteText?: string; framing?: PostcardFramingId; apertureScale?: number }
): string {
  if (!host.renderer.supportsReadback) return '';
  const lm = LANDMARKS[index];
  const framing = opts?.framing ?? 'current';
  const apertureScale = opts?.apertureScale ?? 1;
  const savedPos = host.camera.position.clone();
  const savedTarget = host.controls.target.clone();
  const wasMarkers = host.markerGroup.visible;
  const wasDir = host.directionGroup.visible;
  const prevQuality = host.getQualityIndex();
  host.markerGroup.visible = false;
  host.directionGroup.visible = false;

  if (framing !== 'current') {
    const pos = POSTCARD_FRAMING_OFFSETS[framing];
    host.camera.position.set(pos[0], pos[1], pos[2]);
    host.controls.target.set(0, framing === 'detail' ? 1.8 : 1.4, 0);
    host.camera.lookAt(host.controls.target);
    host.syncMiniatureDepth(host.camera, host.controls.target);
  }
  const restoreDof = host.setPostcardDof?.(apertureScale, host.controls.target);

  if (!host.isSoftwareGl) {
    if (prevQuality !== 0) host.setQualityIndex(0);
    host.setShadowMapSize(4096);
    host.renderer.shadowMap.needsUpdate = true;
  }
  host.renderCurrentPass();
  if (!host.isSoftwareGl) host.setShadowMapSize(prevQuality === 0 ? 2048 : 1024);
  if (prevQuality !== host.getQualityIndex()) host.setQualityIndex(prevQuality);
  restoreDof?.();
  if (framing !== 'current') {
    host.camera.position.copy(savedPos);
    host.controls.target.copy(savedTarget);
    host.camera.lookAt(host.controls.target);
    host.syncMiniatureDepth(host.camera, host.controls.target);
  }
  host.markerGroup.visible = wasMarkers;
  host.directionGroup.visible = wasDir;

  const srcCanvas = host.renderer.domElement;
  const out = document.createElement('canvas');
  out.width = 1080;
  out.height = 1350;
  const ctx = out.getContext('2d');
  if (!ctx) return '';

  const theme = host.getTheme();
  ctx.fillStyle = theme === 'daylight' ? '#a8d8ec' : '#0e0f13';
  ctx.fillRect(0, 0, 1080, 1350);

  const aspect = srcCanvas.width / srcCanvas.height;
  const targetH = 1080 / aspect;
  ctx.drawImage(srcCanvas, 0, (1350 - targetH) / 2, 1080, targetH);

  const grad = ctx.createLinearGradient(0, 820, 0, 1350);
  grad.addColorStop(0, 'rgba(14,15,19,0)');
  grad.addColorStop(0.58, 'rgba(14,15,19,0.82)');
  grad.addColorStop(1, 'rgba(14,15,19,0.97)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 820, 1080, 530);

  ctx.fillStyle = theme === 'daylight' ? '#1c2330' : '#e8b04a';
  ctx.font = 'italic 600 28px Georgia, serif';
  ctx.fillText('cıtylit', 68, 86);

  const noteClean = opts?.noteText?.trim();
  const baseShiftY = noteClean ? -48 : 0;

  ctx.fillStyle = '#e8b04a';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText(lm.c.toUpperCase(), 68, 1140 + baseShiftY);

  ctx.fillStyle = '#f3efe6';
  ctx.font = 'italic 400 72px Georgia, serif';
  ctx.fillText(lm.k, 68, 1222 + baseShiftY);

  ctx.fillStyle = '#a9a69e';
  ctx.font = '500 24px system-ui, sans-serif';
  const fStop = Math.max(1.4, Math.min(11, 5.6 / Math.max(0.25, apertureScale)));
  const lensTag =
    framing !== 'current' || Math.abs(apertureScale - 1) > 0.05 ? ` · f/${fStop.toFixed(1)}` : '';
  ctx.fillText(`${weatherText}${lensTag}`, 68, 1278 + baseShiftY);

  if (noteClean) {
    ctx.fillStyle = '#7de3bc';
    ctx.font = 'italic 400 26px Georgia, serif';
    const clipped = noteClean.length > 84 ? `${noteClean.slice(0, 81)}…` : noteClean;
    ctx.fillText(`“${clipped}”`, 68, 1296);
  }
  return out.toDataURL('image/png');
}
