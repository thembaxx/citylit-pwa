import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { WebGPUPostFX, writesSurfaceNormal } from './webgpuPostFX.ts';

test('opaque surfaces write SSAO normals while particles and refractive materials preserve them', () => {
  const mat = new THREE.MeshPhysicalMaterial();
  assert.equal(writesSurfaceNormal(mat), true);
  mat.transparent = true;
  assert.equal(writesSurfaceNormal(mat), false);
  mat.transparent = false;
  mat.transmission = 0.4;
  assert.equal(writesSurfaceNormal(mat), false);
  mat.transmission = 0;
  for (const key of ['transmissionNode', 'backdropNode']) {
    const nodeMat = Object.assign(new THREE.MeshStandardMaterial(), { [key]: { isNode: true } });
    assert.equal(writesSurfaceNormal(nodeMat), false);
  }
  assert.equal(writesSurfaceNormal(null), false);
});

test('warmup compiles the configured 4x HDR target and preserves the compatibility normal pass', async () => {
  const [webgpu, tsl, bloom, ssao] = await Promise.all([
    import('three/webgpu'),
    import('three/tsl'),
    import('three/addons/tsl/display/BloomNode.js'),
    import('three/addons/tsl/display/SSAONode.js'),
  ]);
  for (const compatibilityMode of [false, true]) {
    const passes: ReturnType<typeof tsl.pass>[] = [];
    let compiled = 0;
    const instrumented = {
      ...tsl,
      pass: (...args: Parameters<typeof tsl.pass>) => {
        const p = tsl.pass(...args);
        passes.push(p);
        p.compileAsync = async () => {
          compiled++;
          assert.equal(p, passes[0]);
          assert.deepEqual(
            p.renderTarget.textures.map((t) => t.name),
            compatibilityMode ? ['output'] : ['output', 'normal']
          );
        };
        return p;
      },
    };
    const scene = new THREE.Scene();
    let target: THREE.RenderTarget | null = null;
    let warmed = 0;
    let disposed = 0;
    const instrumentedGPU = {
      ...webgpu,
      RendererUtils: {
        ...webgpu.RendererUtils,
        saveRendererState: () =>
          ({ renderTarget: target }) as ReturnType<typeof webgpu.RendererUtils.saveRendererState>,
      },
      RenderPipeline: class extends webgpu.RenderPipeline {
        override render() {
          if (!target) return;
          assert.equal(target.width, 1);
          assert.equal(target.height, 1);
          assert.notEqual(passes[0].scene, scene);
          target.addEventListener('dispose', () => {
            disposed++;
          });
          warmed++;
        }
      },
    };
    const renderer = {
      backend: { compatibilityMode },
      domElement: { width: 1280, height: 800 },
      xr: { enabled: false },
      getContext() {},
      setRenderTarget(value: THREE.RenderTarget | null) {
        target = value;
      },
    } as unknown as InstanceType<typeof webgpu.WebGPURenderer>;
    const effects: ReturnType<typeof ssao.ssao>[] = [];
    const fx = new WebGPUPostFX(instrumentedGPU, renderer, instrumented, bloom, {
      ...ssao,
      ssao: (...args: Parameters<typeof ssao.ssao>) => {
        const effect = ssao.ssao(...args);
        effects.push(effect);
        return effect;
      },
    });
    fx.setQualityIndex(0);
    await fx.prepare(scene, new THREE.PerspectiveCamera());
    assert.equal(warmed, compatibilityMode ? 0 : 1);
    assert.equal(disposed, warmed);
    assert.equal(passes[0].scene, scene);
    assert.equal(target, null);
    assert.equal(compiled, 1);
    assert.equal(effects[0].samples.value, 16);
    assert.ok(effects[0].samples instanceof webgpu.ConstNode);
    assert.equal(passes[0].options.samples, 4);
    assert.equal(passes[0].renderTarget.texture.type, THREE.HalfFloatType);
    assert.equal(passes.length, compatibilityMode ? 2 : 1);
    if (compatibilityMode) assert.equal(passes[1].transparent, false);
    const camera = passes[0].camera;
    fx.render(scene, camera, false);
    assert.equal(passes[0].renderTarget.storeMultisampledColorBuffer, false);
    assert.equal(passes[0].renderTarget.storeMultisampledDepthBuffer, true);
    fx.render(scene, camera, true);
    assert.equal(passes[0].renderTarget.storeMultisampledColorBuffer, true);
    passes[0].autoClearColor = false;
    fx.render(scene, camera, false);
    assert.equal(passes[0].renderTarget.storeMultisampledColorBuffer, true);
    fx.dispose();
  }
});
