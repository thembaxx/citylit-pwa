import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const QUAD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SINGLE_PASS_BLOOM_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uOffset;
  uniform float uThreshold;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec4 src = texture2D(tDiffuse, vUv);
    vec3 b0 = texture2D(tDiffuse, clamp(vUv + uOffset, 0.001, 0.999)).rgb;
    vec3 b1 = texture2D(tDiffuse, clamp(vUv - uOffset, 0.001, 0.999)).rgb;
    vec3 b2 = texture2D(tDiffuse, clamp(vUv + vec2(uOffset.x, -uOffset.y), 0.001, 0.999)).rgb;
    vec3 b3 = texture2D(tDiffuse, clamp(vUv + vec2(-uOffset.x, uOffset.y), 0.001, 0.999)).rgb;
    vec3 glow =
      max(src.rgb - uThreshold, vec3(0.0)) +
      max(b0 - uThreshold, vec3(0.0)) +
      max(b1 - uThreshold, vec3(0.0)) +
      max(b2 - uThreshold, vec3(0.0)) +
      max(b3 - uThreshold, vec3(0.0));
    gl_FragColor = vec4(src.rgb + min(glow * 0.20, vec3(2.0)) * uStrength, src.a);
  }
`;

export interface MobileBloomPass extends Pass {
  strength: number;
  threshold: number;
}

/**
 * Low-overhead single-pass bloom pass designed for mobile TBDR GPUs.
 * Uses 4 diagonal bilinear taps + center pixel with branchless thresholding
 * and zero intermediate render targets (replaces multi-pass mip chains).
 */
export function createMobileBloomPass(
  width: number,
  height: number,
  strength = 0.18,
  threshold = 0.92
): MobileBloomPass {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uOffset: {
        value: new THREE.Vector2(2.25 / Math.max(1, width), 2.25 / Math.max(1, height)),
      },
      uThreshold: { value: threshold },
      uStrength: { value: strength },
    },
    vertexShader: QUAD_VERTEX,
    fragmentShader: SINGLE_PASS_BLOOM_FRAG,
    depthTest: false,
    depthWrite: false,
  });

  const quad = new FullScreenQuad(mat);

  class SinglePassBloom extends Pass implements MobileBloomPass {
    strength = strength;
    threshold = threshold;

    override setSize(nextW: number, nextH: number): void {
      mat.uniforms.uOffset.value.set(2.25 / Math.max(1, nextW), 2.25 / Math.max(1, nextH));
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
      mat.uniforms.tDiffuse.value = readBuffer.texture;
      mat.uniforms.uThreshold.value = this.threshold;
      mat.uniforms.uStrength.value = this.strength;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      quad.render(renderer);
    }

    override dispose(): void {
      mat.dispose();
      quad.dispose();
    }
  }

  return new SinglePassBloom();
}
