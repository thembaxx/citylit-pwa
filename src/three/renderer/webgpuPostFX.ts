import * as THREE from 'three';
import { needsSceneColor } from './webgpuCompat.ts';
import type { RenderPipeline, WebGPURenderer } from 'three/webgpu';
import type { MiniatureGradeOptions } from '../postfx';

type TSL = typeof import('three/tsl');
type BloomModule = typeof import('three/addons/tsl/display/BloomNode.js');
type SSAOModule = typeof import('three/addons/tsl/display/SSAONode.js');
type DOFModule = typeof import('three/addons/tsl/display/DepthOfFieldNode.js');

type WebGPUModule = typeof import('three/webgpu');

const makeUniforms = (tsl: TSL) => ({
  saturation: tsl.uniform(1.05),
  contrast: tsl.uniform(1),
  shadowLift: tsl.uniform(0),
  shadowTint: tsl.uniform(new THREE.Vector3(0.95, 0.98, 1.06)),
  highlightTint: tsl.uniform(new THREE.Vector3(1.05, 1.01, 0.95)),
  vignette: tsl.uniform(0.2),
  aoIntensity: tsl.uniform(0.85),
  focus: tsl.uniform(9),
  focalLength: tsl.uniform(1.2),
  bokeh: tsl.uniform(0.5),
});
type Uniforms = ReturnType<typeof makeUniforms>;

// Match the transparent queue in Three's RenderList, including refraction.
export function writesSurfaceNormal(material: THREE.Material | null): boolean {
  return !!material && !material.transparent && !needsSceneColor(material);
}

/** TSL counterpart of the WebGL miniature/post chain, in linear HDR. */
export class WebGPUPostFX {
  private readonly pipeline: RenderPipeline;
  private readonly webgpu: WebGPUModule;
  private readonly renderer: WebGPURenderer;
  private readonly tsl: TSL;
  private readonly bloomModule: BloomModule;
  private readonly ssaoModule: SSAOModule | null;
  private readonly dofModule: DOFModule | null;
  private scene: THREE.Object3D | null = null;
  private camera: THREE.Camera | null = null;
  private qualityIndex = 1;
  private readonly u: Uniforms;
  private activePasses: ReturnType<TSL['pass']>[] = [];

  constructor(
    webgpu: WebGPUModule,
    renderer: WebGPURenderer,
    tsl: TSL,
    bloomModule: BloomModule,
    ssaoModule?: SSAOModule,
    dofModule?: DOFModule
  ) {
    this.webgpu = webgpu;
    this.renderer = renderer;
    this.tsl = tsl;
    this.bloomModule = bloomModule;
    this.ssaoModule = ssaoModule ?? null;
    this.dofModule = dofModule ?? null;
    this.pipeline = new webgpu.RenderPipeline(renderer);
    this.u = makeUniforms(tsl);
  }

  setQualityIndex(index: number): void {
    if (index === this.qualityIndex) return;
    this.qualityIndex = index;
    this.rebuild();
  }

  setGrade(grade: MiniatureGradeOptions, vignette?: number): void {
    if (vignette !== undefined) this.u.vignette.value = vignette;
    if (grade.saturation !== undefined) this.u.saturation.value = grade.saturation;
    if (grade.contrast !== undefined) this.u.contrast.value = grade.contrast;
    if (grade.shadowLift !== undefined) this.u.shadowLift.value = grade.shadowLift;
    if (grade.shadowTint) (this.u.shadowTint.value as THREE.Vector3).set(...grade.shadowTint);
    if (grade.highlightTint)
      (this.u.highlightTint.value as THREE.Vector3).set(...grade.highlightTint);
  }

  setFocus(distance: number): void {
    const value = Number.isFinite(distance) ? THREE.MathUtils.clamp(distance, 0.5, 60) : 9;
    if (Math.abs(this.u.focus.value - value) > 0.01) this.u.focus.value = value;
  }

  setAperture(aperture: number): void {
    // Wider miniature aperture (lower f-number) means a softer bokeh disc.
    this.u.bokeh.value = THREE.MathUtils.clamp(0.18 + aperture * 0.42, 0.1, 1.2);
    this.u.focalLength.value = THREE.MathUtils.clamp(0.6 + aperture * 0.6, 0.4, 1.6);
  }

  async prepare(scene: THREE.Object3D, camera: THREE.Camera, mobileGpu = false): Promise<void> {
    if (scene !== this.scene || camera !== this.camera) this.rebuild(scene, camera);
    // Compile the actual HDR pass, with its sample count, target formats
    // and MRT layout. An unconfigured canvas compile cannot reuse these pipelines.
    const pass = this.activePasses[0];
    if (!pass) return;
    const renderer = this.renderer;
    // PassNode captures its scene synchronously. Warm effects while it compiles.
    // Mobile benefits from matching the visible canvas format and depth.
    // Desktop avoids allocating a second full-size multisampled canvas.
    const compiling = pass.compileAsync(renderer);
    try {
      if (this.qualityIndex === 0 && this.activePasses.length === 1 && renderer.domElement) {
        renderer.getContext();
        const state = this.webgpu.RendererUtils.saveRendererState(renderer);
        const xrEnabled = renderer.xr.enabled;
        const previousCanvas = renderer.getCanvasTarget();
        const canvas = mobileGpu ? renderer.domElement.ownerDocument.createElement('canvas') : null;
        if (canvas) {
          canvas.width = renderer.domElement.width;
          canvas.height = renderer.domElement.height;
        }
        const scratch = canvas
          ? new this.webgpu.CanvasTarget(canvas)
          : new this.webgpu.RenderTarget(1, 1, { depthBuffer: false });
        const original = pass.scene;
        try {
          pass.scene = new THREE.Scene();
          if (scratch instanceof this.webgpu.CanvasTarget) renderer.setCanvasTarget(scratch);
          else renderer.setRenderTarget(scratch);
          this.pipeline.render();
        } catch (error) {
          // A failed effect can leave the renderer inside a nested pass.
          this.webgpu.RendererUtils.restoreRendererState(renderer, state);
          throw error;
        } finally {
          if (canvas) renderer.setCanvasTarget(previousCanvas);
          pass.scene = original;
          renderer.xr.enabled = xrEnabled;
          renderer.setRenderTarget(
            state.renderTarget,
            state.activeCubeFace,
            state.activeMipmapLevel
          );
          scratch.dispose();
          canvas?.getContext('webgpu')?.unconfigure();
        }
      }
    } finally {
      await compiling;
    }
  }

  render(scene: THREE.Object3D, camera: THREE.Camera, preserveColor = true): void {
    const canvas = this.renderer.domElement;
    if (canvas && (canvas.width < 1 || canvas.height < 1)) return;
    if (scene !== this.scene || camera !== this.camera) this.rebuild(scene, camera);
    // Resolve every sample into HDR color and normals before discarding the
    // multisample attachments. AO and depth of field still read MSAA depth.
    const pass = this.activePasses[0];
    pass.renderTarget.storeMultisampledColorBuffer =
      preserveColor ||
      !pass.autoClear ||
      !pass.autoClearColor ||
      !pass.renderTarget.resolveColorBuffer;
    // Beauty and SSAO normals render the same scene with the same transforms.
    if (this.activePasses.length < 2 || !scene.matrixWorldAutoUpdate) {
      this.pipeline.render();
      return;
    }
    scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    try {
      this.pipeline.render();
    } finally {
      scene.matrixWorldAutoUpdate = true;
    }
  }

  dispose(): void {
    this.disposeActivePasses();
    this.pipeline.dispose();
  }

  private disposeActivePasses(): void {
    for (let i = 0; i < this.activePasses.length; i++) {
      this.activePasses[i].dispose();
    }
    this.activePasses.length = 0;
  }

  private rebuild(
    scene: THREE.Object3D | null = this.scene,
    camera: THREE.Camera | null = this.camera
  ): void {
    if (!scene || !camera) return;
    this.disposeActivePasses();
    this.scene = scene;
    this.camera = camera;
    const tsl = this.tsl;
    const highFx = this.qualityIndex === 0;

    const scenePass = tsl.pass(scene, camera, {
      type: THREE.HalfFloatType,
      samples: highFx ? 4 : 0,
    });
    this.activePasses.push(scenePass);
    const color = scenePass.getTextureNode('output');
    let rgb = color.rgb;

    // DoF blurs the beauty pass before grading, matching the WebGL order.
    if (highFx && this.dofModule) {
      const blurred = this.dofModule.dof(
        color,
        scenePass.getViewZNode(),
        this.u.focus,
        this.u.focalLength,
        this.u.bokeh
      );
      rgb = tsl.vec4(blurred as unknown as ReturnType<TSL['vec4']>).rgb;
    }

    if (highFx && this.ssaoModule) {
      const depth = scenePass.getTextureNode('depth');
      const backend = this.renderer.backend as { compatibilityMode?: boolean };
      let normal;
      if (backend.compatibilityMode === false) {
        // Resolve normals with the same samples as beauty. Only the normal
        // attachment uses source alpha as coverage, independent of color blending.
        const surface = tsl.Fn((builder) =>
          writesSurfaceNormal(builder.material) ? tsl.vec4(tsl.normalView, 1) : tsl.vec4(0, 0, 0, 0)
        )();
        const targets = tsl.mrt({ output: tsl.output, normal: surface });
        targets.setBlendMode('normal', new this.webgpu.BlendMode(THREE.NormalBlending));
        scenePass.setMRT(targets);
        normal = scenePass.getTextureNode('normal');
      } else {
        // Compatibility adapters cannot blend attachments independently.
        const normalPass = tsl.pass(scene, camera, { type: THREE.HalfFloatType });
        normalPass.transparent = false;
        normalPass.setMRT(tsl.mrt({ output: tsl.vec4(tsl.normalView, 1) }));
        this.activePasses.push(normalPass);
        normal = normalPass.getTextureNode('output');
      }
      const ao = this.ssaoModule.ssao(depth, normal, camera);
      // Quality changes rebuild the graph. Keep Three's full sample count,
      // but expose the loop bound and reciprocal to the shader compiler.
      Object.assign(ao, { samples: tsl.float(ao.samples.value) });
      const aoValue = ao.getTextureNode().sample(tsl.screenUV).r;
      const aoMix = tsl.float(1).sub(this.u.aoIntensity).add(aoValue.mul(this.u.aoIntensity));
      rgb = rgb.mul(aoMix);
    }

    if (this.qualityIndex < 2) {
      const glow = this.bloomModule.bloom(color, 0.18, 0.62, 0.9);
      rgb = rgb.add(glow.rgb.mul(0.85));
    }

    const lum = tsl.luminance(rgb);
    rgb = tsl.mix(tsl.vec3(lum), rgb, this.u.saturation);
    rgb = rgb.sub(0.1).mul(this.u.contrast).add(0.1).max(0);
    const tint = tsl.mix(this.u.shadowTint, this.u.highlightTint, tsl.smoothstep(0.14, 0.86, lum));
    rgb = rgb.mul(tint);
    const darkBand = tsl
      .smoothstep(0.004, 0.026, lum)
      .mul(tsl.float(1).sub(tsl.smoothstep(0.075, 0.24, lum)));
    rgb = rgb.add(darkBand.mul(this.u.shadowLift));

    const dist = tsl.screenUV.sub(tsl.vec2(0.5)).length();
    const vignette = tsl.smoothstep(0.28, 0.78, dist).mul(this.u.vignette);
    rgb = rgb.mul(tsl.float(1).sub(vignette));

    this.pipeline.outputNode = tsl.vec4(rgb, color.a);
    this.pipeline.needsUpdate = true;
  }
}
