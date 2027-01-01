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

export function setMicroDetailQuality(tier: number): void {
  sharedDetailQuality.value = tier <= 0 ? 1 : tier === 1 ? 0.5 : 0.2;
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

const sharedDetailQuality = { value: 1.0 };

function hashLattice2(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function samplePeriodicNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x) % period;
  const y0 = Math.floor(y) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hashLattice2(x0, y0, seed);
  const b = hashLattice2(x1, y0, seed);
  const c = hashLattice2(x0, y1, seed);
  const d = hashLattice2(x1, y1, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

let detailNoiseTexCache: THREE.DataTexture | null = null;

function getDetailNoiseTexture(): THREE.DataTexture {
  if (detailNoiseTexCache) return detailNoiseTexCache;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const r = samplePeriodicNoise(u, v, 8, 17);
      const g = samplePeriodicNoise((u + 0.31) % 1, (v + 0.57) % 1, 16, 53);
      const b = samplePeriodicNoise((u + 0.67) % 1, (v + 0.19) % 1, 32, 97);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(r * 255);
      data[idx + 1] = Math.round(g * 255);
      data[idx + 2] = Math.round(b * 255);
      data[idx + 3] = Math.round((0.56 * r + 0.29 * g + 0.15 * b) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  detailNoiseTexCache = tex;
  return tex;
}

const FRAGMENT_HELPERS = `
varying vec3 vDetailPos;
varying vec3 vDetailNormal;
varying float vDetailDist;
uniform sampler2D uDetailTex;
uniform float uDetailQuality;
uniform float uDetailScale;
uniform float uDetailAlbedo;
uniform float uDetailRough;
uniform float uDetailBump;
float dFbm(vec3 p){
  vec2 uv = p.xy * 0.125 + vec2(p.z * 0.047, p.z * 0.083);
  vec4 s0 = texture2D(uDetailTex, uv);
  vec4 s1 = texture2D(uDetailTex, uv * 1.97 + vec2(0.37, 0.71) + vec2(p.z * -0.061, p.z * 0.039));
  return 0.56 * s0.r + 0.29 * s1.g + 0.15 * s1.b;
}
float dTriplanar(vec3 p, vec3 n){
  vec3 w = abs(n);
  w = w * w * w;
  float sum = 0.0;
  float wSum = 0.0;
  if (w.x > 0.015) { sum += dFbm(p.zyx) * w.x; wSum += w.x; }
  if (w.y > 0.015) { sum += dFbm(p.xzy) * w.y; wSum += w.y; }
  if (w.z > 0.015) { sum += dFbm(p.xyz) * w.z; wSum += w.z; }
  return wSum > 1e-4 ? sum / wSum : dFbm(p.xyz);
}
float dFastSingle(vec3 p, vec3 n){
  vec3 an = abs(n);
  vec2 uv = an.y >= an.x && an.y >= an.z
    ? p.xz * 0.125
    : (an.x >= an.z ? p.zy * 0.125 : p.xy * 0.125);
  vec4 s = texture2D(uDetailTex, uv);
  return 0.62 * s.a + 0.38 * s.b;
}
vec3 dPomRaymarch(vec3 worldPos, vec3 worldNorm, vec3 viewDir, float depthScale, out float occ) {
  float ndotv = max(abs(dot(worldNorm, viewDir)), 0.22);
  vec3 tangentDir = viewDir - worldNorm * dot(viewDir, worldNorm);
  float tLen = length(tangentDir);
  vec3 stepDir = tLen > 1e-4 ? (tangentDir / tLen) * (depthScale / ndotv) : vec3(0.0);
  float layerDepth = 0.0;
  float layerStep = 0.2; // 5 uniform depth slices
  vec3 currPos = worldPos;
  float currH = 1.0 - dTriplanar(currPos, worldNorm);
  float prevH = currH;
  for (int i = 0; i < 5; i++) {
    if (layerDepth >= currH) break;
    prevH = currH;
    currPos -= stepDir * layerStep;
    layerDepth += layerStep;
    currH = 1.0 - dTriplanar(currPos, worldNorm);
  }
  // Single binary refinement step interpolates the exact silhouette intersection.
  float afterD = currH - layerDepth;
  float beforeD = prevH - (layerDepth - layerStep);
  float w = clamp(afterD / max(abs(afterD - beforeD), 1e-4), 0.0, 1.0);
  vec3 pomPos = currPos + stepDir * (layerStep * w);
  float hitDepth = mix(layerDepth, max(0.0, layerDepth - layerStep), w);
  occ = clamp(1.0 - hitDepth * 0.34, 0.72, 1.0);
  return pomPos;
}
`;

const FRAGMENT_BODY = `
#include <normal_fragment_maps>
{
  vec3 wN = normalize(vDetailNormal);
  vec3 wView = normalize(cameraPosition - vDetailPos);
  vec3 sampleWorldPos = vDetailPos * uDetailScale;
  float pomOcc = 1.0;
  float detail;
  if (uDetailQuality < 0.75) {
    // Mobile/Balanced/Low fast path: 1 precomputed FBM + high-frequency grain fetch instead of up to 6 triplanar fetches.
    detail = dFastSingle(sampleWorldPos, wN);
  } else {
    if (vDetailDist < 16.0 && uDetailBump > 0.04) {
      float pomFade = 1.0 - smoothstep(8.0, 16.0, vDetailDist);
      float pomDepth = clamp(uDetailBump * 0.14, 0.008, 0.036) * pomFade;
      sampleWorldPos = dPomRaymarch(sampleWorldPos, wN, wView, pomDepth, pomOcc);
    }
    float d0 = dTriplanar(sampleWorldPos, wN);
    detail = d0;
    if (vDetailDist < 26.0) {
      float d1 = dTriplanar(sampleWorldPos * 0.41 + vec3(3.1, 1.7, 9.3), wN);
      detail = mix(d0, d1, 0.45);
    }
  }
  diffuseColor.rgb *= mix(1.0, 0.78 + 0.46 * detail, uDetailAlbedo) * pomOcc;
  roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.76 + 0.50 * detail, uDetailRough), 0.03, 1.0);
  vec3 pomWorldN = wN;
  float bumpMaxDist = uDetailQuality < 0.75 ? 14.0 : 26.0;
  if (uDetailQuality > 0.35 && vDetailDist < bumpMaxDist) {
    // Mikkelsen screen-space derivative bump (no tangents needed) preserving curved shading.
    vec3 dpdx = dFdx(vDetailPos);
    vec3 dpdy = dFdy(vDetailPos);
    float dhx = dFdx(detail);
    float dhy = dFdy(detail);
    vec3 r1 = cross(dpdy, wN);
    vec3 r2 = cross(wN, dpdx);
    float det = dot(dpdx, r1);
    if (abs(det) > 1e-6) {
      vec3 surfGrad = sign(det) * (dhx * r1 + dhy * r2) / max(abs(det), 1e-5);
      float gLen = length(surfGrad);
      surfGrad = surfGrad / (1.0 + 0.25 * gLen);
      float fadeStart = uDetailQuality < 0.75 ? 9.5 : 18.0;
      float fade = 1.0 - smoothstep(fadeStart, bumpMaxDist, vDetailDist);
      float bumpGain = uDetailQuality < 0.75 ? 0.86 : 0.72;
      float bumpWeight = uDetailBump * bumpGain * fade;
      pomWorldN = normalize(wN - surfGrad * bumpWeight);
      normal = normalize(normal - (viewMatrix * vec4(surfGrad, 0.0)).xyz * bumpWeight);
    }
  }
  // Dynamic normal-map reflections: reflect view vector off the POM-perturbed normal
  // so ridges, pores, and masonry catch live grazing sky/horizon sheen.
  if (uDetailQuality > 0.35 && vDetailDist < 24.0) {
    vec3 pomRefl = reflect(-wView, pomWorldN);
    float ndv = clamp(dot(pomWorldN, wView), 0.0, 1.0);
    float oneMinus = 1.0 - ndv;
    float fres = oneMinus * oneMinus * oneMinus * oneMinus;
    float glossMask = smoothstep(0.72, 0.14, roughnessFactor);
    float reflFade = 1.0 - smoothstep(12.0, 24.0, vDetailDist);
    vec3 envSky = mix(vec3(0.42, 0.38, 0.32), vec3(0.72, 0.84, 0.98), clamp(pomRefl.y * 0.5 + 0.5, 0.0, 1.0));
    float reflGain = fres * glossMask * reflFade * pomOcc * 0.28;
    diffuseColor.rgb = mix(diffuseColor.rgb, envSky, reflGain);
  }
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

    shader.uniforms.uDetailTex = { value: getDetailNoiseTexture() };
    shader.uniforms.uDetailQuality = sharedDetailQuality;
    shader.uniforms.uDetailScale = { value: scale };
    shader.uniforms.uDetailAlbedo = { value: albedo };
    shader.uniforms.uDetailRough = { value: rough };
    shader.uniforms.uDetailBump = { value: bump };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vDetailPos;\nvarying vec3 vDetailNormal;\nvarying float vDetailDist;'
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
        vDetailNormal = normalize(dNormalMatrix * objectNormal);
        vDetailDist = length((viewMatrix * vec4(vDetailPos, 1.0)).xyz);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAGMENT_HELPERS)
      .replace('#include <normal_fragment_maps>', FRAGMENT_BODY);
  };
  standard.customProgramCacheKey = function () {
    // Chain only an explicit key: the default three key is
    // `onBeforeCompile.toString()`, which would put this patched (and minified)
    // function source into the program key, so every material that shares this
    // patch would still compile its own program. Fall back to a stable literal.
    const base =
      prevCacheKey && prevCacheKey !== THREE.Material.prototype.customProgramCacheKey
        ? prevCacheKey.call(this)
        : '';
    return base ? `${base}|microDetailTex` : 'microDetailTex';
  };
  standard.needsUpdate = true;
  return true;
}
