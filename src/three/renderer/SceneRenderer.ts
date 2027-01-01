import * as THREE from 'three';
import { detectMobileProfile } from '../../lib/mobileProfile';
import type { WebGPURenderer } from 'three/webgpu';
import { createWebGPUCompat, type WebGPUCompat } from './webgpuCompat';
import { WebGPUPostFX } from './webgpuPostFX';
import type { MiniatureGradeOptions } from '../postfx';
import type {
  PMREMGeneratorLike,
  RendererSelection,
  SceneRenderer,
  WebGPUResources,
} from './types';

/** Cap on in-flight GPU timer queries; extra frames drop the oldest instead of queuing. */
const MAX_PENDING_GPU_QUERIES = 4;

function isPositiveRenderSize(width: number, height: number, pixelRatio: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false;
  }
  const pr = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  return Math.floor(width * pr) >= 1 && Math.floor(height * pr) >= 1;
}

class WebGLSceneRenderer implements SceneRenderer {
  readonly backend = 'webgl' as const;
  readonly raw: THREE.WebGLRenderer;
  readonly domElement: HTMLCanvasElement;
  readonly isWebGPU = false;
  readonly supportsReadback = true;
  readonly supportsAsyncReadback = true;
  get xr() {
    return { isPresenting: this.raw.xr.isPresenting };
  }
  // Forward to the raw renderer: three only honours per-material clipping
  // planes when local clipping is enabled on the renderer itself.
  get localClippingEnabled() {
    return this.raw.localClippingEnabled;
  }
  set localClippingEnabled(value: boolean) {
    this.raw.localClippingEnabled = value;
  }
  readonly shadowMap: SceneRenderer['shadowMap'];
  readonly debug: SceneRenderer['debug'];
  readonly capabilities: SceneRenderer['capabilities'];
  private timerExt: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private get gl2(): WebGL2RenderingContext {
    return this.raw.getContext() as WebGL2RenderingContext;
  }
  private activeQuery: WebGLQuery | null = null;
  private pendingQueries: WebGLQuery[] = [];
  private lastGpuMs: number | null = null;
  private pollTimerId: number | null = null;

  constructor(selection: RendererSelection) {
    this.raw = selection.renderer as THREE.WebGLRenderer;
    const gl = this.gl2;
    this.timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2') as typeof this.timerExt;
    this.domElement = this.raw.domElement;
    const raw = this.raw;
    this.shadowMap = {
      get enabled() {
        return raw.shadowMap.enabled;
      },
      set enabled(value: boolean) {
        raw.shadowMap.enabled = value;
      },
      get type() {
        return raw.shadowMap.type;
      },
      set type(value: THREE.ShadowMapType) {
        raw.shadowMap.type = value;
      },
      get autoUpdate() {
        return raw.shadowMap.autoUpdate;
      },
      set autoUpdate(value: boolean) {
        raw.shadowMap.autoUpdate = value;
      },
      get needsUpdate() {
        return raw.shadowMap.needsUpdate;
      },
      set needsUpdate(value: boolean) {
        raw.shadowMap.needsUpdate = value;
      },
    };
    this.debug = {
      get checkShaderErrors() {
        return raw.debug.checkShaderErrors;
      },
      set checkShaderErrors(value: boolean) {
        raw.debug.checkShaderErrors = value;
      },
    };
    this.capabilities = { getMaxAnisotropy: () => raw.capabilities.getMaxAnisotropy() };
  }

  get toneMapping() {
    return this.raw.toneMapping;
  }
  set toneMapping(value: THREE.ToneMapping) {
    this.raw.toneMapping = value;
  }
  get toneMappingExposure() {
    return this.raw.toneMappingExposure;
  }
  set toneMappingExposure(value: number) {
    this.raw.toneMappingExposure = value;
  }
  get outputColorSpace(): THREE.ColorSpace {
    return this.raw.outputColorSpace as THREE.ColorSpace;
  }
  set outputColorSpace(value: THREE.ColorSpace) {
    this.raw.outputColorSpace = value;
  }

  setSize(width: number, height: number, updateStyle?: boolean) {
    if (!isPositiveRenderSize(width, height, this.raw.getPixelRatio())) return;
    this.raw.setSize(width, height, updateStyle);
  }
  setPixelRatio(value: number) {
    this.raw.setPixelRatio(value);
  }
  getPixelRatio() {
    return this.raw.getPixelRatio();
  }
  setRenderTarget(target: THREE.RenderTarget | null) {
    this.raw.setRenderTarget(target as THREE.WebGLRenderTarget | null);
  }
  getRenderTarget() {
    return this.raw.getRenderTarget() as THREE.RenderTarget | null;
  }
  render(scene: THREE.Object3D, camera: THREE.Camera) {
    this.raw.render(scene, camera);
  }
  compile(scene: THREE.Object3D, camera: THREE.Camera, targetScene?: THREE.Scene) {
    this.raw.compile(scene, camera, targetScene);
  }
  compileAsync(scene: THREE.Object3D, camera: THREE.Camera, targetScene?: THREE.Scene) {
    return this.raw.compileAsync(scene, camera, targetScene).then(() => undefined);
  }
  initTexture(texture: THREE.Texture) {
    this.raw.initTexture(texture);
  }
  readRenderTargetPixels(
    target: THREE.RenderTarget,
    x: number,
    y: number,
    width: number,
    height: number,
    buffer: ArrayBufferView,
    textureIndex?: number,
    faceIndex?: number
  ) {
    this.raw.readRenderTargetPixels(
      target as THREE.WebGLRenderTarget,
      x,
      y,
      width,
      height,
      buffer as Uint8Array,
      textureIndex,
      faceIndex
    );
  }
  async readRenderTargetPixelsAsync(
    target: THREE.RenderTarget,
    x: number,
    y: number,
    width: number,
    height: number
  ): Promise<ArrayBufferView> {
    const buffer = new Uint8Array(width * height * 4);
    await this.raw.readRenderTargetPixelsAsync(
      target as THREE.WebGLRenderTarget,
      x,
      y,
      width,
      height,
      buffer
    );
    return buffer;
  }
  getContext() {
    return this.raw.getContext() as WebGL2RenderingContext | null;
  }
  dispose() {
    if (this.pollTimerId !== null) {
      window.clearTimeout(this.pollTimerId);
      this.pollTimerId = null;
    }
    const gl = this.gl2;
    for (const query of this.pendingQueries) gl.deleteQuery(query);
    if (this.activeQuery) gl.deleteQuery(this.activeQuery);
    this.pendingQueries.length = 0;
    this.activeQuery = null;
    this.raw.dispose();
  }
  releaseRenderLists() {
    this.raw.renderLists.dispose();
  }
  createPMREM(): PMREMGeneratorLike {
    return new THREE.PMREMGenerator(this.raw);
  }
  adaptScene() {}
  syncUniforms() {}
  setDissolveSource() {}
  setPostFXQuality() {}
  setPostFXGrade(_grade: MiniatureGradeOptions, _vignette?: number) {}
  setPostFXFocus(_distance: number) {}
  setPostFXAperture(_aperture: number) {}
  startGpuTiming() {
    if (!this.timerExt || this.activeQuery) return;
    // Never let queries pile up: an unbounded queue keeps the driver synchronising.
    if (this.pendingQueries.length >= MAX_PENDING_GPU_QUERIES) {
      this.dropOldestQuery();
    }
    const gl = this.gl2;
    const query = gl.createQuery();
    if (!query) return;
    this.activeQuery = query;
    gl.beginQuery(this.timerExt.TIME_ELAPSED_EXT, query);
  }
  endGpuTiming() {
    if (!this.timerExt || !this.activeQuery) return;
    const gl = this.gl2;
    gl.endQuery(this.timerExt.TIME_ELAPSED_EXT);
    this.pendingQueries.push(this.activeQuery);
    this.activeQuery = null;
    // Poll on a timer, never inline: called from inside requestAnimationFrame
    // the poll used to call gl.getParameter(GPU_DISJOINT_EXT) synchronously and
    // stall the pipeline for every frame (measured: 19 fps vs 60 fps).
    this.schedulePoll();
  }
  takeGpuMs() {
    const value = this.lastGpuMs;
    this.lastGpuMs = null;
    return value;
  }
  private dropOldestQuery(): void {
    const stale = this.pendingQueries.shift();
    if (stale) this.gl2.deleteQuery(stale);
  }
  private schedulePoll(): void {
    if (this.pollTimerId !== null || this.pendingQueries.length === 0) return;
    this.pollTimerId = window.setTimeout(() => {
      this.pollTimerId = null;
      this.pollTimers();
    }, 8);
  }
  private pollTimers() {
    if (this.pendingQueries.length === 0) return;
    const gl = this.gl2;
    const ext = this.timerExt!;
    const query = this.pendingQueries[0];
    if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
      // Read the disjoint flag once per finished query, outside the frame.
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        const ns = gl.getQueryParameter(query, gl.QUERY_RESULT) as number;
        this.lastGpuMs = ns / 1e6;
      }
      gl.deleteQuery(query);
      this.pendingQueries.shift();
    }
    this.schedulePoll();
  }
}

class WebGPUSceneRenderer implements SceneRenderer {
  readonly backend = 'webgpu' as const;
  readonly raw: WebGPURenderer;
  readonly domElement: HTMLCanvasElement;
  readonly isWebGPU = true;
  readonly supportsReadback = false;
  readonly supportsAsyncReadback = true;
  get xr() {
    return { isPresenting: this.raw.xr.isPresenting };
  }
  localClippingEnabled = false;
  readonly shadowMap: SceneRenderer['shadowMap'];
  readonly debug: SceneRenderer['debug'];
  readonly capabilities: SceneRenderer['capabilities'];
  private readonly ownedDevice?: GPUDevice;
  private compat: WebGPUCompat;
  private readonly module: NonNullable<RendererSelection['webgpuModule']>;
  private readonly tslModule: NonNullable<RendererSelection['tslModule']>;
  private readonly adapterProfile: RendererSelection['adapterProfile'];
  private postFX: WebGPUPostFX | null = null;
  private firstSubmission?: Promise<void>;
  private shadowWarmFrame?: number;
  private readonly mobileGpu = detectMobileProfile().isMobileGpu;
  private lastGpuMs: number | null = null;
  private timestampPending = false;
  private timerActive = false;
  private gpuTimer: { begin(): void; end(): Promise<{ delta: number } | null> } | null = null;
  private warnedReadback = false;

  constructor(selection: RendererSelection) {
    this.raw = selection.renderer as WebGPURenderer;
    this.ownedDevice = selection.ownedDevice;
    this.domElement = this.raw.domElement;
    this.module = selection.webgpuModule!;
    this.tslModule = selection.tslModule!;
    this.adapterProfile = selection.adapterProfile;
    const compat = createWebGPUCompat(this.module, this.tslModule);
    this.compat = compat;
    const raw = this.raw;
    let shadowEnabled = false;
    let shadowType: THREE.ShadowMapType = THREE.PCFShadowMap;
    // WebGPU ShadowBaseNode reads refresh flags from the light itself.
    let lightShadow: THREE.LightShadow | undefined;
    let autoUpdate = true;
    this.shadowMap = {
      get enabled() {
        return shadowEnabled;
      },
      set enabled(value: boolean) {
        shadowEnabled = value;
        raw.shadowMap.enabled = value;
      },
      get type() {
        return shadowType;
      },
      set type(value: THREE.ShadowMapType) {
        shadowType = value;
        raw.shadowMap.type = value;
      },
      bindLight(shadow) {
        lightShadow = shadow;
        shadow.autoUpdate = autoUpdate;
        shadow.needsUpdate = true;
      },
      get autoUpdate() {
        return autoUpdate;
      },
      set autoUpdate(value: boolean) {
        autoUpdate = value;
        if (lightShadow) lightShadow.autoUpdate = value;
      },
      get needsUpdate() {
        return lightShadow?.needsUpdate ?? false;
      },
      set needsUpdate(value: boolean) {
        if (lightShadow) lightShadow.needsUpdate = value;
      },
    };
    this.debug = { checkShaderErrors: false };
    this.capabilities = { getMaxAnisotropy: () => raw.getMaxAnisotropy() };
    if (selection.tslModule && selection.bloomModule) {
      this.postFX = new WebGPUPostFX(
        this.module,
        raw,
        selection.tslModule,
        selection.bloomModule,
        selection.ssaoModule,
        selection.dofModule
      );
    }
  }

  get toneMapping() {
    return this.raw.toneMapping;
  }
  set toneMapping(value: THREE.ToneMapping) {
    this.raw.toneMapping = value;
  }
  get toneMappingExposure() {
    return this.raw.toneMappingExposure;
  }
  set toneMappingExposure(value: number) {
    this.raw.toneMappingExposure = value;
  }
  get outputColorSpace(): THREE.ColorSpace {
    return this.raw.outputColorSpace as THREE.ColorSpace;
  }
  set outputColorSpace(value: THREE.ColorSpace) {
    this.raw.outputColorSpace = value;
  }

  setSize(width: number, height: number, updateStyle?: boolean) {
    if (!isPositiveRenderSize(width, height, this.raw.getPixelRatio())) return;
    this.raw.setSize(width, height, updateStyle);
  }
  setPixelRatio(value: number) {
    if (!Number.isFinite(value) || value <= 0) return;
    this.raw.setPixelRatio(value);
  }
  getPixelRatio() {
    return this.raw.getPixelRatio();
  }
  setRenderTarget(target: THREE.RenderTarget | null) {
    this.raw.setRenderTarget(target);
  }
  getRenderTarget() {
    return this.raw.getRenderTarget() as THREE.RenderTarget | null;
  }
  render(scene: THREE.Object3D, camera: THREE.Camera, postFX = false) {
    // WebGPU validation rejects empty swapchain and depthBuffer textures (e.g. collapsed iframe/tab).
    if (this.domElement.width < 1 || this.domElement.height < 1) return;
    // GLSL materials may be added at any time (landmark swaps, weather rigs).
    const preserveColor = this.compat.adaptScene(scene, true, this.mobileGpu && postFX);
    this.compat.syncUniforms();
    if (postFX && this.postFX) {
      this.postFX.render(scene, camera, preserveColor);
      // During first-use pipeline compilation the CPU can submit several
      // seconds of duplicate work. Drain only the first submission.
      if (!this.firstSubmission) {
        const backend = this.raw.backend as { device?: GPUDevice };
        this.firstSubmission =
          backend.device?.queue.onSubmittedWorkDone().catch(() => {}) ?? Promise.resolve();
      }
    } else this.raw.render(scene, camera);
  }
  async prepareFirstPass(scene: THREE.Scene, camera: THREE.Camera) {
    this.compat.adaptScene(scene);
    this.compat.syncUniforms();
    const sun = scene.children.find(
      (object): object is THREE.DirectionalLight =>
        object instanceof THREE.DirectionalLight && object.visible && object.castShadow
    );
    if (!sun || !this.shadowMap.enabled || sun.shadow.shadowNode || !this.postFX) {
      await this.postFX?.prepare(scene, camera, this.mobileGpu);
      return;
    }
    // Three skips shadow draws during compileAsync. Use its normal directional
    // shadow node as soon as the first receiver allocates the actual map.
    const node = new this.module.ShadowNode(sun);
    sun.shadow.shadowNode = node;

    const prepareShadow = () => {
      if (!sun.shadow.map) {
        this.shadowWarmFrame = requestAnimationFrame(prepareShadow);
        return;
      }
      const context = new this.module.NodeFrame();
      context.renderer = this.raw;
      context.camera = camera;
      context.scene = scene;
      this.shadowWarmFrame = undefined;
      // Leave needsUpdate intact so moving geometry is refreshed on first draw.
      const utils = this.module.RendererUtils;
      const rendererState = utils.saveRendererState(this.raw);
      const sceneState = utils.saveSceneState(scene);
      const { name, matrixWorldAutoUpdate } = scene;
      const layers = sun.shadow.camera.layers.mask;
      try {
        node.updateShadow(context);
      } catch {
        // A failed speculative pass must not leave the visible scene in
        // shadow mode. Three will retry normally on the first scene draw.
        utils.restoreRendererState(this.raw, rendererState);
        utils.restoreSceneState(scene, sceneState);
        scene.name = name;
        scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
        sun.shadow.camera.layers.mask = layers;
        sun.shadow.needsUpdate = true;
      }
    };
    this.shadowWarmFrame = requestAnimationFrame(prepareShadow);
    try {
      await this.postFX.prepare(scene, camera, this.mobileGpu);
    } finally {
      if (this.shadowWarmFrame !== undefined) cancelAnimationFrame(this.shadowWarmFrame);
      this.shadowWarmFrame = undefined;
      if (sun.shadow.shadowNode === node) sun.shadow.shadowNode = null;
    }
  }
  firstSubmissionDone() {
    return this.firstSubmission;
  }
  compile(scene: THREE.Object3D, camera: THREE.Camera, targetScene?: THREE.Scene) {
    this.compat.adaptScene(scene);
    return this.raw.compile(scene, camera, targetScene);
  }
  compileAsync(scene: THREE.Object3D, camera: THREE.Camera, targetScene?: THREE.Scene) {
    this.compat.adaptScene(scene);
    return this.raw.compileAsync(scene, camera, targetScene);
  }
  initTexture(_texture: THREE.Texture) {
    // WebGPU uploads textures as part of command encoding; there is no explicit
    // pre-upload entry point, so the first draw handles them.
  }
  readRenderTargetPixels() {
    if (!this.warnedReadback) {
      this.warnedReadback = true;
      console.warn('[citylit] synchronous pixel readback is unavailable on the WebGPU backend');
    }
  }
  async readRenderTargetPixelsAsync(
    target: THREE.RenderTarget,
    x: number,
    y: number,
    width: number,
    height: number
  ): Promise<ArrayBufferView> {
    return this.raw.readRenderTargetPixelsAsync(target, x, y, width, height);
  }
  getContext() {
    return null;
  }
  dispose() {
    if (this.shadowWarmFrame !== undefined) cancelAnimationFrame(this.shadowWarmFrame);
    this.postFX?.dispose();
    this.compat.dispose();
    this.raw.dispose();
    this.ownedDevice?.destroy();
  }
  getWebGPUResources(): WebGPUResources {
    return {
      raw: this.raw,
      webgpuModule: this.module,
      tslModule: this.tslModule,
      adapterProfile: this.adapterProfile,
    };
  }
  compute(computeNode: unknown) {
    this.raw.compute(computeNode as Parameters<WebGPURenderer['compute']>[0]);
  }
  createPMREM(): PMREMGeneratorLike {
    return new this.module.PMREMGenerator(this.raw);
  }
  adaptScene(root: THREE.Object3D) {
    this.compat.adaptScene(root);
  }
  syncUniforms() {
    this.compat.syncUniforms();
  }
  setDissolveSource(dy: { value: number }, color: { value: THREE.Color }) {
    this.compat.setDissolveSource(dy, color);
  }
  setPostFXQuality(index: number) {
    this.postFX?.setQualityIndex(index);
  }
  setPostFXGrade(grade: MiniatureGradeOptions, vignette?: number) {
    this.postFX?.setGrade(grade, vignette);
  }
  setPostFXFocus(distance: number) {
    this.postFX?.setFocus(distance);
  }
  setPostFXAperture(aperture: number) {
    this.postFX?.setAperture(aperture);
  }
  startGpuTiming() {
    if (this.timestampPending || this.timerActive) return;
    // three r188 removed Renderer.resolveTimestampsAsync in favour of GPUTimer.
    // It has to be constructed before a begin(), so create it lazily here.
    if (!this.gpuTimer && typeof this.module.GPUTimer === 'function') {
      try {
        this.gpuTimer = new this.module.GPUTimer(this.raw);
      } catch {
        this.gpuTimer = null;
      }
    }
    if (!this.gpuTimer) return;
    try {
      this.gpuTimer.begin();
      this.timerActive = true;
    } catch {
      this.timerActive = false;
    }
  }
  endGpuTiming() {
    const timer = this.gpuTimer;
    if (!timer || this.timestampPending || !this.timerActive) return;
    this.timerActive = false;
    this.timestampPending = true;
    try {
      void timer
        .end()
        .then((result) => {
          this.timestampPending = false;
          if (result && Number.isFinite(result.delta)) this.lastGpuMs = result.delta;
        })
        .catch(() => {
          this.timestampPending = false;
        });
    } catch {
      this.timestampPending = false;
    }
  }
  takeGpuMs() {
    const value = this.lastGpuMs;
    this.lastGpuMs = null;
    return value;
  }
}

export function createSceneRenderer(selection: RendererSelection): SceneRenderer {
  return selection.backend === 'webgpu'
    ? new WebGPUSceneRenderer(selection)
    : new WebGLSceneRenderer(selection);
}
