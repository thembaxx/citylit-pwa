import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const QUAD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const KAWASE_DOWN_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uHalfPixel;
  uniform float uThreshold;
  uniform float uExtract;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb * 4.0;
    c += texture2D(tDiffuse, vUv - uHalfPixel).rgb;
    c += texture2D(tDiffuse, vUv + uHalfPixel).rgb;
    c += texture2D(tDiffuse, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
    c += texture2D(tDiffuse, vUv + vec2(-uHalfPixel.x, uHalfPixel.y)).rgb;
    c *= 0.125;
    if (uExtract > 0.5) {
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float contrib = max(0.0, luma - uThreshold) / max(luma, 0.0001);
      c *= contrib;
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

const KAWASE_COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tBloom;
  uniform vec2 uHalfPixel;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec3 base = texture2D(tDiffuse, vUv).rgb;
    vec3 b = texture2D(tBloom, vUv).rgb * 0.25;
    b += texture2D(tBloom, vUv - uHalfPixel).rgb * 0.1875;
    b += texture2D(tBloom, vUv + uHalfPixel).rgb * 0.1875;
    b += texture2D(tBloom, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb * 0.1875;
    b += texture2D(tBloom, vUv + vec2(-uHalfPixel.x, uHalfPixel.y)).rgb * 0.1875;
    gl_FragColor = vec4(base + b * uStrength, 1.0);
  }
`;

export interface MobileBloomPass extends Pass {
  strength: number;
  threshold: number;
}

/**
 * Lightweight 2-mip quarter-res Dual-Kawase bloom pass designed for mobile
 * TBDR GPUs. Runs 3 tiny passes (extract 1/2 -> blur 1/4 -> composite) instead
 * of UnrealBloomPass's 11 full-chain separable Gaussian passes.
 */
export function createMobileBloomPass(
  width: number,
  height: number,
  strength = 0.18,
  threshold = 0.92
): MobileBloomPass {
  const rtOpts: THREE.RenderTargetOptions = {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    stencilBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  };

  let w2 = Math.max(1, Math.floor(width * 0.5));
  let h2 = Math.max(1, Math.floor(height * 0.5));
  let w4 = Math.max(1, Math.floor(width * 0.25));
  let h4 = Math.max(1, Math.floor(height * 0.25));

  const rtHalf = new THREE.WebGLRenderTarget(w2, h2, rtOpts);
  const rtQuarter = new THREE.WebGLRenderTarget(w4, h4, rtOpts);

  const downMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uHalfPixel: { value: new THREE.Vector2(0.5 / w2, 0.5 / h2) },
      uThreshold: { value: threshold },
      uExtract: { value: 1 },
    },
    vertexShader: QUAD_VERTEX,
    fragmentShader: KAWASE_DOWN_FRAG,
    depthTest: false,
    depthWrite: false,
  });

  const compMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      tBloom: { value: rtQuarter.texture },
      uHalfPixel: { value: new THREE.Vector2(1.0 / w4, 1.0 / h4) },
      uStrength: { value: strength },
    },
    vertexShader: QUAD_VERTEX,
    fragmentShader: KAWASE_COMPOSITE_FRAG,
    depthTest: false,
    depthWrite: false,
  });

  const downQuad = new FullScreenQuad(downMat);
  const compQuad = new FullScreenQuad(compMat);

  class KawasePass extends Pass implements MobileBloomPass {
    strength = strength;
    threshold = threshold;

    override setSize(nextW: number, nextH: number): void {
      w2 = Math.max(1, Math.floor(nextW * 0.5));
      h2 = Math.max(1, Math.floor(nextH * 0.5));
      w4 = Math.max(1, Math.floor(nextW * 0.25));
      h4 = Math.max(1, Math.floor(nextH * 0.25));
      rtHalf.setSize(w2, h2);
      rtQuarter.setSize(w4, h4);
      compMat.uniforms.uHalfPixel.value.set(1.0 / w4, 1.0 / h4);
    }

    override render(
      renderer: THREE.WebGLRenderer,
      writeBuffer: THREE.WebGLRenderTarget,
      readBuffer: THREE.WebGLRenderTarget
    ): void {
      if (this.strength <= 0.001) {
        this.needsSwap = false;
        return;
      }
      this.needsSwap = true;

      // 1. Half-res bright-extract downsample.
      downMat.uniforms.tDiffuse.value = readBuffer.texture;
      downMat.uniforms.uHalfPixel.value.set(0.5 / readBuffer.width, 0.5 / readBuffer.height);
      downMat.uniforms.uThreshold.value = this.threshold;
      downMat.uniforms.uExtract.value = 1;
      renderer.setRenderTarget(rtHalf);
      downQuad.render(renderer);

      // 2. Quarter-res Dual-Kawase blur downsample.
      downMat.uniforms.tDiffuse.value = rtHalf.texture;
      downMat.uniforms.uHalfPixel.value.set(1.0 / w2, 1.0 / h2);
      downMat.uniforms.uExtract.value = 0;
      renderer.setRenderTarget(rtQuarter);
      downQuad.render(renderer);

      // 3. Additive composite back onto the scene buffer.
      compMat.uniforms.tDiffuse.value = readBuffer.texture;
      compMat.uniforms.tBloom.value = rtQuarter.texture;
      compMat.uniforms.uStrength.value = this.strength;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      compQuad.render(renderer);
    }

    override dispose(): void {
      rtHalf.dispose();
      rtQuarter.dispose();
      downMat.dispose();
      compMat.dispose();
      downQuad.dispose();
      compQuad.dispose();
    }
  }

  return new KawasePass();
}
