import * as THREE from 'three';

/**
 * Micro-detail shading.
 *
 * Every flat-shaded primitive renders with the same perfectly smooth micro
 * normal, which is what makes a hand-built scene read as plastic. This patch
 * mixes a few octaves of world-space value noise into the surface: a faint
 * albedo/roughness breakup plus a derivative bump that survives scaling and
 * needs no UVs (so stretched unit primitives stop smearing).
 *
 * Triplanar sampling is used for the same reason - geometry here is scaled
 * wildly and mostly has no meaningful UV layout.
 */

let enabled = true;

// `?detail=0` disables the patch so screenshots can be compared against the
// unpatched materials without touching the bake layer.
try {
  if (
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('detail') === '0'
  ) {
    enabled = false;
  }
} catch {
  // no window (tests / SSR): keep the default
}

/** WebGPU cannot run onBeforeCompile patches, so the engine turns this off. */
export function setMicroDetailEnabled(value: boolean): void {
  enabled = value;
}

export function microDetailEnabled(): boolean {
  return enabled;
}

export interface MicroDetailOptions {
  /** World-space frequency of the first octave. */
  scale?: number;
  /** How much the albedo is modulated, 0..1. */
  albedo?: number;
  /** How much the roughness is modulated, 0..1. */
  roughness?: number;
  /** Bump amplitude, 0..1. */
  bump?: number;
}

const FRAGMENT_HELPERS = `
varying vec3 vDetailPos;
varying vec3 vDetailNormal;
uniform float uDetailScale;
uniform float uDetailAlbedo;
uniform float uDetailRough;
uniform float uDetailBump;
float dHash(vec3 p){
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float dNoise(vec3 x){
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dHash(i + vec3(0,0,0)), dHash(i + vec3(1,0,0)), f.x),
        mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x),
        mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float dFbm(vec3 p){
  float a = 0.5;
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    sum += a * dNoise(p);
    p = p * 2.11 + vec3(7.3, 13.7, 3.1);
    a *= 0.5;
  }
  return sum;
}
float dTriplanar(vec3 p, vec3 n){
  vec3 w = pow(abs(n), vec3(3.0));
  w /= max(w.x + w.y + w.z, 1e-4);
  return dFbm(p.zyx) * w.x + dFbm(p.xzy) * w.y + dFbm(p.xyz) * w.z;
}
`;

const FRAGMENT_BODY = `
#include <normal_fragment_maps>
{
  float d0 = dTriplanar(vDetailPos * uDetailScale, vDetailNormal);
  float d1 = dTriplanar(vDetailPos * uDetailScale * 0.41 + vec3(3.1, 1.7, 9.3), vDetailNormal);
  float detail = mix(d0, d1, 0.45);
  diffuseColor.rgb *= mix(1.0, 0.80 + 0.42 * detail, uDetailAlbedo);
  roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.78 + 0.46 * detail, uDetailRough), 0.03, 1.0);
  // Derivative bump (no tangents needed) from the same field.
  vec3 dpdx = dFdx(vDetailPos);
  vec3 dpdy = dFdy(vDetailPos);
  float dhx = dFdx(detail);
  float dhy = dFdy(detail);
  vec3 flatNormal = normalize(cross(dpdx, dpdy));
  vec3 bumped = normalize(flatNormal - (dhx * cross(dpdy, flatNormal) + dhy * cross(flatNormal, dpdx)) * 1.6);
  normal = normalize(normal + (viewMatrix * vec4(bumped - flatNormal, 0.0)).xyz * uDetailBump);
}
`;

/**
 * Patch a standard material with world-space micro-detail. Returns false when
 * the material cannot take the patch (not standard, transparent, or the
 * renderer cannot compile GLSL patches).
 */
export function applyMicroDetail(
  material: THREE.Material,
  options: MicroDetailOptions = {}
): boolean {
  const standard = material as THREE.MeshStandardMaterial;
  if (!standard.isMeshStandardMaterial) return false;
  if (standard.transparent || standard.opacity < 1) return false;
  // Polished paint and glass should stay smooth; they get their life from
  // reflections, and noise on them reads as dirt, not material.
  if (standard.metalness > 0.55 && standard.roughness < 0.4) return false;

  const scale = options.scale ?? 3.4;
  const albedo = options.albedo ?? 0.34;
  const rough = options.roughness ?? 0.5;
  const bump = options.bump ?? 0.16;

  // Always record intent so WebGPU node conversion can apply the TSL equivalent
  // even when GLSL onBeforeCompile patching is turned off.
  standard.userData.microDetailOptions ??= { scale, albedo, roughness: rough, bump };

  if (!enabled) return false;
  if (standard.userData.microDetail) return true;

  const prevCompile = standard.onBeforeCompile;
  const prevCacheKey = standard.customProgramCacheKey;

  standard.userData.microDetail = true;
  standard.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) {
      prevCompile.call(this, shader, renderer);
    }
    if (
      shader.fragmentShader.includes('vDetailPos') ||
      !shader.vertexShader.includes('#include <begin_vertex>') ||
      !shader.fragmentShader.includes('#include <normal_fragment_maps>')
    ) {
      return;
    }

    shader.uniforms.uDetailScale = { value: scale };
    shader.uniforms.uDetailAlbedo = { value: albedo };
    shader.uniforms.uDetailRough = { value: rough };
    shader.uniforms.uDetailBump = { value: bump };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vDetailPos;\nvarying vec3 vDetailNormal;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 dLocal = (instanceMatrix * vec4(transformed, 1.0)).xyz;
          mat3 dNormalMatrix = mat3(modelMatrix) * mat3(instanceMatrix);
        #else
          vec3 dLocal = transformed;
          mat3 dNormalMatrix = mat3(modelMatrix);
        #endif
        vDetailPos = (modelMatrix * vec4(dLocal, 1.0)).xyz;
        vDetailNormal = normalize(dNormalMatrix * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAGMENT_HELPERS)
      .replace('#include <normal_fragment_maps>', FRAGMENT_BODY);
  };
  standard.customProgramCacheKey = function () {
    const base = prevCacheKey ? prevCacheKey.call(this) : '';
    return base ? `${base}|microDetail` : 'microDetail';
  };
  standard.needsUpdate = true;
  return true;
}
