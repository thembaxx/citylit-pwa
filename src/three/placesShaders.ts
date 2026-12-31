import * as THREE from 'three';
import { mulberry32FillViewFast } from '../lib/rustWasmBridge';
import { WU } from './shaders';
import { CLOUD_FRAGMENT, CLOUD_VERTEX } from './shaders/cloud.glsl';
import {
  STRATA_COLOR_FRAGMENT,
  STRATA_FRAG_COMMON,
  STRATA_NORMAL_FRAGMENT,
  STRATA_ROUGHNESS_FRAGMENT,
  STRATA_VERT_BEGIN,
  STRATA_VERT_COMMON,
  STRATA_VERT_WORLD,
} from './shaders/strata.glsl';
import { PLACES_VOLUMETRIC_FOG_GLSL } from './shaders/volumetricFog.glsl';
import {
  WATER_TOP_FRAGMENT,
  WATER_TOP_VERTEX,
  WATER_WALL_FRAGMENT,
  WATER_WALL_VERTEX,
} from './shaders/water.glsl';

export { PLACES_VOLUMETRIC_FOG_GLSL };

export interface PlacesSliceEmitterSpec {
  landmarkName: string;
  gridPos: readonly [number, number];
}

export interface PlacesShaderEnvironment {
  sunDir: { value: THREE.Vector3 };
  sunColor: { value: THREE.Color };
  fogColor: { value: THREE.Color };
  fogDensity: { value: number };
  volFogDeepColor: { value: THREE.Color };
  volFogDensity: { value: number };
  focusPos: { value: THREE.Vector3 };
  focusClear: { value: number };
  camDist: { value: number };
  rainIntensity: { value: number };
  snowIntensity: { value: number };
  alpineAmbientSnow: { value: number };
  windStrength: { value: number };
  pixelRatio: { value: number };
  activeSliceIndex: { value: number };
  waterLevel: { value: number };
}

export function createPlacesShaderEnv(): PlacesShaderEnvironment {
  return {
    sunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() },
    sunColor: { value: new THREE.Color('#fff2d6') },
    fogColor: { value: new THREE.Color('#243044') },
    fogDensity: { value: 0.0095 },
    volFogDeepColor: { value: new THREE.Color('#131b2b') },
    volFogDensity: { value: 0.012 },
    focusPos: { value: new THREE.Vector3(0.0, 0.72, 0.0) },
    focusClear: { value: 0.65 },
    camDist: { value: 8.2 },
    rainIntensity: { value: 0.0 },
    snowIntensity: { value: 0.0 },
    alpineAmbientSnow: { value: 0.35 },
    windStrength: { value: 0.65 },
    pixelRatio: { value: 1.0 },
    activeSliceIndex: { value: 0 },
    waterLevel: { value: -10.0 },
  };
}

function bindVolumetricFogUniforms(
  uniforms: Record<string, THREE.IUniform>,
  env: PlacesShaderEnvironment
): void {
  uniforms.uVolSunDir = env.sunDir;
  uniforms.uVolSunColor = env.sunColor;
  uniforms.uVolFogColor = env.fogColor;
  uniforms.uVolFogDeepColor = env.volFogDeepColor;
  uniforms.uVolFogDensity = env.volFogDensity;
  uniforms.uVolFocusPos = env.focusPos;
  uniforms.uVolFocusClear = env.focusClear;
  uniforms.uVolCamDist = env.camDist;
  uniforms.uVolSun = WU.sun;
  uniforms.uVolTime = WU.t;
}

/**
 * Patches any Places MeshStandardMaterial (including InstancedMesh materials) with
 * linear-space depth-based volumetric fog while bypassing CitylitEngine's hero dissolve hook.
 */
export function patchPlacesVolumetricFog<T extends THREE.Material>(
  mat: T,
  env: PlacesShaderEnvironment
): T {
  const matWithFog = mat as T & { fog?: boolean };
  if ('fog' in matWithFog) {
    matWithFog.fog = false;
  }
  const prevCompile = Object.hasOwn(mat, 'onBeforeCompile') ? mat.onBeforeCompile : undefined;
  // Only chain an explicit key: calling the default three key here would call
  // `onBeforeCompile.toString()` and bake a function's source into the program
  // cache key, splitting programs per material.
  const prevKey =
    mat.customProgramCacheKey &&
    mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
      ? mat.customProgramCacheKey()
      : 'std';
  mat.customProgramCacheKey = () => `${prevKey}_places_vfog_v3_chain`;
  mat.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) {
      prevCompile.call(this, shader, renderer);
    }
    bindVolumetricFogUniforms(shader.uniforms, env);
    // Places materials bypass the prototype dissolve hook, so bind the shared
    // cut plane here to get the same model-switch wipe as the landmark stage.
    shader.uniforms.uDY = WU.dy;

    if (!shader.vertexShader.includes('vVolFogWPos')) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vVolFogWPos;`
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
vec4 plFogWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  plFogWp = instanceMatrix * plFogWp;
#endif
plFogWp = modelMatrix * plFogWp;
vVolFogWPos = plFogWp.xyz;`
        );
    }

    const hasDYUniform = /\buDY\b/.test(shader.fragmentShader);
    const hasDYDiscard = shader.fragmentShader.includes('vWD.y>uDY');
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying vec3 vVolFogWPos;
${hasDYUniform ? '' : 'uniform float uDY;'}
${PLACES_VOLUMETRIC_FOG_GLSL}`
    );
    if (!hasDYDiscard) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `#include <alphatest_fragment>
if (uDY < 90.0 && vVolFogWPos.y > uDY && dot(vVolFogWPos.xz, vVolFogWPos.xz) < 110.0 && vVolFogWPos.y < 14.0) discard;`
      );
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      `gl_FragColor.rgb = plApplyVolumetricFog(gl_FragColor.rgb, vVolFogWPos);
#include <tonemapping_fragment>`
    );
  };
  return mat;
}

/**
 * High-detail geological slice terrain & striated cutaway wall material.
 * Uses vertex attribute `aTopY` so exposed cutaway sidewalls know exact depth below
 * the grass/sand rim: renders a dark topsoil/root overhang band, pebble pockets,
 * warped sedimentary rock strata, vertical cleavage fissures, wet-weather sheen,
 * and depth-based volumetric haze.
 */
export function createStrataTerrainMaterial(
  env: PlacesShaderEnvironment
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.87,
    metalness: 0.04,
    envMapIntensity: 0.42,
    fog: false,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRN = WU.rain;
    shader.uniforms.uWT = WU.t;
    shader.uniforms.uDY = WU.dy;
    shader.uniforms.uWaterY = env.waterLevel;
    shader.uniforms.uSeasonF = WU.season;
    shader.uniforms.uSeasonAutumn = WU.seasonAutumn;
    shader.uniforms.uSeasonSpring = WU.seasonSpring;
    bindVolumetricFogUniforms(shader.uniforms, env);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${STRATA_VERT_COMMON}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${STRATA_VERT_BEGIN}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${STRATA_VERT_WORLD}`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${STRATA_FRAG_COMMON}\n${PLACES_VOLUMETRIC_FOG_GLSL}`
      )
      .replace(
        '#include <alphatest_fragment>',
        `#include <alphatest_fragment>
if (uDY < 90.0 && vPlacePos.y > uDY && dot(vPlacePos.xz, vPlacePos.xz) < 110.0 && vPlacePos.y < 14.0) discard;`
      )
      .replace('#include <color_fragment>', STRATA_COLOR_FRAGMENT)
      .replace('#include <normal_fragment_maps>', STRATA_NORMAL_FRAGMENT)
      .replace('#include <roughnessmap_fragment>', STRATA_ROUGHNESS_FRAGMENT)
      .replace(
        '#include <tonemapping_fragment>',
        `gl_FragColor.rgb = plApplyVolumetricFog(gl_FragColor.rgb, vVolFogWPos);
#include <tonemapping_fragment>`
      );
  };

  mat.customProgramCacheKey = () => 'places_strata_world_v7_cliff_shore';
  return mat;
}

/** A straight mixing line where two water bodies meet inside one cutaway slice. */
export interface WaterConfluenceSpec {
  /** (normalX, normalZ, offset) in slice-local XZ: dot(q, normal) - offset = 0. */
  seam: readonly [number, number, number];
  /** Blend width on either side of the seam, in slice units. */
  width?: number;
  /** Overall visibility of the mixing line (0 disables it). */
  strength?: number;
  /** Palette of the second body. */
  shallowColor: string;
  deepColor: string;
  /** Extra chop applied to the mixing line. */
  turbulence?: number;
}

/** Slow sinusoidal water-level change; phase advances with the shared WU clock. */
export interface WaterTideSpec {
  /** Vertical travel in slice units. Keep below one terrain grid step (~0.068). */
  amplitude: number;
  /** Full cycle duration in shader seconds (default 12). */
  period?: number;
  phase?: number;
}

export interface CutawayWaterOptions {
  shallowColor: string;
  deepColor: string;
  foamStrength?: number;
  turbulence?: number;
  clarity?: number;
  /** Damp these for still, dark crater/cave water. */
  glint?: number;
  caustic?: number;
  fresnel?: number;
  minAlpha?: number;
  tide?: WaterTideSpec;
  confluence?: WaterConfluenceSpec;
}

/**
 * Animated cutaway water surface shader with Beer-Lambert depth absorption,
 * Fresnel sky reflection, sunlit wave glints, underwater caustics, rain ripples,
 * layered breaking surf foam, and volumetric archipelago fog.
 */
export function createCutawayWaterTopMaterial(
  env: PlacesShaderEnvironment,
  opts: CutawayWaterOptions
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uTime: WU.t,
      uDY: WU.dy,
      uSun: WU.sun,
      uSky: WU.sky,
      uRain: WU.rain,
      uWind: WU.wind,
      uSunDir: env.sunDir,
      uSunColor: env.sunColor,
      uShallow: { value: new THREE.Color(opts.shallowColor) },
      uDeep: { value: new THREE.Color(opts.deepColor) },
      uFoamStrength: { value: opts.foamStrength ?? 1.0 },
      uTurbulence: { value: opts.turbulence ?? 1.0 },
      uClarity: { value: opts.clarity ?? 0.78 },
      uGlint: { value: opts.glint ?? 1.0 },
      uCaustic: { value: opts.caustic ?? 1.0 },
      uFresnel: { value: opts.fresnel ?? 1.0 },
      uMinAlpha: { value: opts.minAlpha ?? 0.32 },
      uMoonRad: WU.moonRadiance,
      // Tide, confluence and pointer wake default to no-ops so existing sites
      // keep their exact look. The wake uniforms are shared by reference with WU.
      uTideAmp: { value: opts.tide?.amplitude ?? 0 },
      uTidePeriod: { value: opts.tide?.period ?? 12 },
      uTidePhase: { value: opts.tide?.phase ?? 0 },
      uConfSeam: {
        value: new THREE.Vector3(
          opts.confluence?.seam[0] ?? 0,
          opts.confluence?.seam[1] ?? 0,
          opts.confluence?.seam[2] ?? 0
        ),
      },
      uConfWidth: { value: opts.confluence?.width ?? 0.12 },
      uConfStrength: { value: opts.confluence?.strength ?? 0 },
      uConfShallow: { value: new THREE.Color(opts.confluence?.shallowColor ?? opts.shallowColor) },
      uConfDeep: { value: new THREE.Color(opts.confluence?.deepColor ?? opts.deepColor) },
      uConfTurb: { value: opts.confluence?.turbulence ?? 0 },
      uWake: WU.wake,
      uWakeStrength: WU.wakeStrength,
      uVolSunDir: env.sunDir,
      uVolSunColor: env.sunColor,
      uVolFogColor: env.fogColor,
      uVolFogDeepColor: env.volFogDeepColor,
      uVolFogDensity: env.volFogDensity,
      uVolFocusPos: env.focusPos,
      uVolFocusClear: env.focusClear,
      uVolCamDist: env.camDist,
      uVolSun: WU.sun,
      uVolTime: WU.t,
    },
    vertexShader: WATER_TOP_VERTEX,
    fragmentShader: WATER_TOP_FRAGMENT,
  });
}

/**
 * Translucent cutaway water cross-section sidewall shader.
 */
export function createCutawayWaterWallMaterial(
  env: PlacesShaderEnvironment,
  opts: CutawayWaterOptions
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uTime: WU.t,
      uDY: WU.dy,
      uSun: WU.sun,
      uMoonRad: WU.moonRadiance,
      uSky: WU.sky,
      uShallow: { value: new THREE.Color(opts.shallowColor) },
      uDeep: { value: new THREE.Color(opts.deepColor) },
      uClarity: { value: opts.clarity ?? 0.78 },
      uTideAmp: { value: opts.tide?.amplitude ?? 0 },
      uTidePeriod: { value: opts.tide?.period ?? 12 },
      uTidePhase: { value: opts.tide?.phase ?? 0 },
      uConfSeam: {
        value: new THREE.Vector3(
          opts.confluence?.seam[0] ?? 0,
          opts.confluence?.seam[1] ?? 0,
          opts.confluence?.seam[2] ?? 0
        ),
      },
      uConfWidth: { value: opts.confluence?.width ?? 0.12 },
      uConfStrength: { value: opts.confluence?.strength ?? 0 },
      uConfShallow: { value: new THREE.Color(opts.confluence?.shallowColor ?? opts.shallowColor) },
      uConfDeep: { value: new THREE.Color(opts.confluence?.deepColor ?? opts.deepColor) },
      uVolSunDir: env.sunDir,
      uVolSunColor: env.sunColor,
      uVolFogColor: env.fogColor,
      uVolFogDeepColor: env.volFogDeepColor,
      uVolFogDensity: env.volFogDensity,
      uVolFocusPos: env.focusPos,
      uVolFocusClear: env.focusClear,
      uVolCamDist: env.camDist,
      uVolSun: WU.sun,
      uVolTime: WU.t,
    },
    vertexShader: WATER_WALL_VERTEX,
    fragmentShader: WATER_WALL_FRAGMENT,
  });
}

/**
 * Soft swirling mist/cloud/spray plume shader for localized slice weather effects:
 * Table Mountain tablecloth spill, Augrabies/Tugela waterfall spray, coastal surf mist, etc.
 */
export function createSliceMistMaterial(
  env: PlacesShaderEnvironment,
  tintHex = '#eef6fc',
  opacity = 0.52
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: WU.t,
      uDY: WU.dy,
      uWind: WU.wind,
      uSun: WU.sun,
      uLit: WU.lit,
      uTint: { value: new THREE.Color(tintHex) },
      uOpacity: { value: opacity },
      uVolSunDir: env.sunDir,
      uVolSunColor: env.sunColor,
      uVolFogColor: env.fogColor,
      uVolFogDeepColor: env.volFogDeepColor,
      uVolFogDensity: env.volFogDensity,
      uVolFocusPos: env.focusPos,
      uVolFocusClear: env.focusClear,
      uVolCamDist: env.camDist,
      uVolSun: WU.sun,
      uVolTime: WU.t,
    },
    vertexShader: `
varying vec2 vUv;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: `
uniform float uTime;
uniform float uDY;
uniform float uWind;
uniform float uSun;
uniform float uLit;
uniform vec3 uTint;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vWorldPos;

float mHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float mNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mHash(i), mHash(i + vec2(1.0, 0.0)), f.x),
    mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float mFbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * mNoise(p);
    p = p * 2.04 + vec2(5.1, 3.7);
    a *= 0.5;
  }
  return s;
}
${PLACES_VOLUMETRIC_FOG_GLSL}

void main() {
  if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0 && vWorldPos.y < 14.0) discard;
  vec2 c = vUv - 0.5;
  float rSq = dot(c, c) * 4.0;
  if (rSq >= 1.0) discard;
  float r = sqrt(rSq);
  float radial = 1.0 - smoothstep(0.16, 1.0, r);
  if (radial < 0.005 || uOpacity < 0.005) discard;
  float spd = 0.16 + uWind * 0.10;
  vec2 warp = vec2(
    mFbm(vUv * 2.6 + vec2(uTime * 0.06, 0.0)),
    mFbm(vUv * 2.6 + vec2(3.4, -uTime * 0.07))
  ) - 0.5;
  vec2 uvDrift = vUv * 3.6 + warp * 0.85 + vec2(uTime * spd, -uTime * 0.11);
  float billow = mFbm(uvDrift);
  float detail = mFbm(uvDrift * 2.1 - vec2(uTime * 0.14, 0.0));
  float wisp = smoothstep(0.24, 0.78, billow * 0.72 + detail * 0.28);
  float alpha = radial * wisp * uOpacity * (0.78 + 0.34 * billow);
  if (alpha < 0.008) discard;

  vec3 viewDir = normalize(vWorldPos - cameraPosition);
  float sunCos = max(dot(viewDir, uVolSunDir), 0.0);
  float sc2 = sunCos * sunCos;
  float silverScatter = (sc2 * sc2) * (1.0 - radial * 0.45) * uSun;

  vec3 nightCol = mix(uTint, vec3(0.22, 0.29, 0.44), clamp(uLit, 0.0, 1.0) * 0.72);
  vec3 warmCol = mix(nightCol, vec3(1.0, 0.86, 0.70), (1.0 - uSun) * (1.0 - uLit) * 0.45);
  warmCol = mix(warmCol * 0.90, warmCol * 1.12, billow);
  warmCol += uVolSunColor * silverScatter * 0.42;
  warmCol = plApplyVolumetricFog(warmCol, vWorldPos);
  gl_FragColor = vec4(warmCol, clamp(alpha, 0.0, 0.88));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  mat.userData.citylitCompat = 'sliceMist';
  return mat;
}

let orlandoMuralTexCache: THREE.CanvasTexture | null = null;

/**
 * Rich painted Soweto mural texture inspired by the Orlando Towers reference slice.
 */
export function getOrlandoMuralTexture(): THREE.CanvasTexture {
  if (orlandoMuralTexCache) return orlandoMuralTexCache;
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich upper turquoise sky, warm golden midsection, terracotta base
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#2ea9c4');
    bg.addColorStop(0.22, '#4cc4d4');
    bg.addColorStop(0.55, '#f2c14e');
    bg.addColorStop(0.84, '#df6d34');
    bg.addColorStop(1, '#5f5b55');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Top geometric rim trim
    ctx.fillStyle = '#1f6e5c';
    ctx.fillRect(0, 0, w, 16);
    ctx.fillStyle = '#f6d55c';
    for (let x = 8; x < w; x += 24) {
      ctx.beginPath();
      ctx.arc(x, 8, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold painted Soweto motifs, sunbursts & sweeping arches
    const colors = ['#1e4260', '#e85d3f', '#f6d55c', '#3caea3', '#f4f1de', '#ed553b', '#266d5b'];
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      const cx = (i * 37 + 16) % w;
      const cy = 62 + ((i * 41) % 126);
      const r = 16 + (i % 4) * 13;
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#141a24';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // Bold flowing curves across mid-band
    ctx.strokeStyle = '#141a24';
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const y = h * 0.56 + Math.sin(x * 0.049) * 28 + Math.cos(x * 0.024) * 14;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Base concrete band + dark strut triangle shadow band
    ctx.fillStyle = '#5c5852';
    ctx.fillRect(0, h - 24, w, 24);
    ctx.strokeStyle = '#24221e';
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 9, h - 22);
      ctx.lineTo(x + 18, h);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  orlandoMuralTexCache = tex;
  return tex;
}

/**
 * Soft volumetric cloud material for instanced puffs. Drift/bob happen in the
 * vertex shader from aPhase + uTime so a whole cluster stays one draw call.
 */
export function createSliceCloudMaterial(env: PlacesShaderEnvironment): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: WU.t,
      uWind: WU.wind,
      uWindDir: WU.windDir,
      uDY: WU.dy,
      uSun: WU.sun,
      uLit: WU.lit,
      uSky: WU.sky,
      uTint: { value: new THREE.Color('#ffffff') },
      uSunDir: env.sunDir,
      uSunColor: env.sunColor,
      uVolSunDir: env.sunDir,
      uVolSunColor: env.sunColor,
      uVolFogColor: env.fogColor,
      uVolFogDeepColor: env.volFogDeepColor,
      uVolFogDensity: env.volFogDensity,
      uVolFocusPos: env.focusPos,
      uVolFocusClear: env.focusClear,
      uVolCamDist: env.camDist,
      uVolSun: WU.sun,
      uVolTime: WU.t,
    },
    vertexShader: CLOUD_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
  });
}

/**
 * Single-draw-call non-intersecting base mist halo sitting cleanly beneath the centered slice
 * (y <= -0.07) so atmospheric drift never intersects water walls or flips transparent draw order.
 */
export function createPlacesVolumetricFogLayer(env: PlacesShaderEnvironment): {
  mesh: THREE.Mesh;
  dispose: () => void;
} {
  const geo = new THREE.RingGeometry(1.75, 19.5, 72, 6);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: WU.t,
      uWind: env.windStrength,
      uSun: WU.sun,
      uSunDir: env.sunDir,
      uSunColor: env.sunColor,
      uFogColor: env.fogColor,
      uFogDeepColor: env.volFogDeepColor,
      uFogDensity: env.volFogDensity,
    },
    vertexShader: `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: `
uniform float uTime;
uniform float uWind;
uniform float uSun;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform vec3 uFogDeepColor;
uniform float uFogDensity;

varying vec3 vWorldPos;

float vfHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vfNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(vfHash(i), vfHash(i + vec2(1.0, 0.0)), f.x),
    mix(vfHash(i + vec2(0.0, 1.0)), vfHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float vfFbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vfNoise(p);
    p = p * 2.03 + vec2(9.2, 6.7);
    a *= 0.5;
  }
  return s;
}

void main() {
  float radial = length(vWorldPos.xz);
  float innerFade = smoothstep(2.25, 3.8, radial);
  float outerFade = 1.0 - smoothstep(10.5, 19.2, radial);
  float fadeMask = innerFade * outerFade;
  if (fadeMask < 0.005) discard;

  float densityNorm = clamp((uFogDensity - 0.005) / 0.026, 0.22, 1.65);
  vec2 driftA = vec2(uTime * (0.12 + 0.07 * uWind), -uTime * 0.05);
  vec2 driftB = vec2(-uTime * (0.07 + 0.04 * uWind), uTime * 0.04);
  vec2 warp = vec2(vfFbm(vWorldPos.xz * 0.14 + driftA * 0.4), vfFbm(vWorldPos.xz * 0.14 + driftB * 0.4)) - 0.5;
  float bankA = smoothstep(0.22, 0.78, vfFbm(vWorldPos.xz * 0.20 + warp * 0.9 + driftA));
  float bankB = smoothstep(0.28, 0.84, vfFbm(vWorldPos.xz * 0.36 + driftB + 4.7));
  float bank = bankA * 0.68 + bankB * 0.32;

  float horizonVeil = smoothstep(4.2, 12.0, radial) * 0.16;
  float alpha = (bank * 0.16 + horizonVeil) * fadeMask * densityNorm;
  if (alpha < 0.004) discard;

  vec3 viewDir = normalize(vWorldPos - cameraPosition);
  vec3 baseCol = mix(uFogDeepColor, uFogColor, 0.52 + 0.25 * bankA);
  float sunCos = max(dot(viewDir, normalize(uSunDir)), 0.0);
  float sc2 = sunCos * sunCos;
  float sc4 = sc2 * sc2;
  float sc8 = sc4 * sc4;
  float mie = sc4 * sqrt(sunCos) * 0.42 + sc8 * sc8 * 0.28;
  vec3 col = baseCol + uSunColor * mie * (0.35 + 0.65 * uSun);

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.52));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -0.1;
  mesh.renderOrder = 0;
  mesh.frustumCulled = false;

  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Single-draw-call GPU weather particle system for the Places archipelago:
 * 1) Localized alpine snowfall with gust swirl over Sani Pass, Drakensberg & Golden Gate.
 * 2) Localized coastal/waterfall rain & mist droplets over wild-coast & gorge slices.
 * 3) Focus-following archipelago rain/snow storm dome driven by live weather or preview mode.
 */
export function createPlacesWeatherParticles(
  specs: readonly PlacesSliceEmitterSpec[],
  env: PlacesShaderEnvironment
): {
  points: THREE.Points;
  dispose: () => void;
} {
  const snowSlices = new Set(['Sani Pass', 'Drakensberg Amphitheatre', 'Golden Gate Highlands']);
  const wetSlices = new Set([
    'Cape Point Lighthouse',
    'Storms River Mouth',
    'Hole in the Wall',
    'Knysna Heads',
    'Augrabies Falls',
    'Table Mountain',
  ]);

  const SNOW_PER_SLICE = 160;
  const RAIN_PER_SLICE = 90;
  const GLOBAL_COUNT = 520;

  let localCount = 0;
  for (const s of specs) {
    if (snowSlices.has(s.landmarkName)) localCount += SNOW_PER_SLICE;
    if (wetSlices.has(s.landmarkName)) localCount += RAIN_PER_SLICE;
  }

  const totalCount = localCount + GLOBAL_COUNT;
  const positions = new Float32Array(totalCount * 3);
  const sliceIdxArr = new Float32Array(totalCount);
  const isGlobalArr = new Float32Array(totalCount);
  const typeArr = new Float32Array(totalCount);
  const seedArr = new Float32Array(totalCount);

  // Deterministic batch PRNG fill accelerated by Rust Wasm when loaded.
  const randPool = mulberry32FillViewFast(1337421, totalCount * 4 + 8);
  let randCursor = 0;
  const nextRand = () => randPool[randCursor++ % randPool.length];

  let idx = 0;
  const pushParticle = (
    lx: number,
    ly: number,
    lz: number,
    sliceIdx: number,
    isGlobal: number,
    pType: number
  ) => {
    const i3 = idx * 3;
    positions[i3] = lx;
    positions[i3 + 1] = ly;
    positions[i3 + 2] = lz;
    sliceIdxArr[idx] = sliceIdx;
    isGlobalArr[idx] = isGlobal;
    typeArr[idx] = pType;
    seedArr[idx] = nextRand();
    idx++;
  };

  for (let sIdx = 0; sIdx < specs.length; sIdx++) {
    const s = specs[sIdx];
    if (snowSlices.has(s.landmarkName)) {
      for (let i = 0; i < SNOW_PER_SLICE; i++) {
        pushParticle(
          (nextRand() - 0.5) * 3.8,
          0.15 + nextRand() * 3.8,
          (nextRand() - 0.5) * 3.8,
          sIdx,
          0.0,
          0.0 // Snow
        );
      }
    }
    if (wetSlices.has(s.landmarkName)) {
      for (let i = 0; i < RAIN_PER_SLICE; i++) {
        pushParticle(
          (nextRand() - 0.5) * 3.8,
          0.05 + nextRand() * 4.0,
          (nextRand() - 0.5) * 3.8,
          sIdx,
          0.0,
          1.0 // Rain/Spray
        );
      }
    }
  }

  for (let i = 0; i < GLOBAL_COUNT; i++) {
    pushParticle(
      (nextRand() - 0.5) * 8.6,
      nextRand() * 5.6,
      (nextRand() - 0.5) * 8.6,
      -1.0,
      1.0,
      1.0
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSliceIdx', new THREE.BufferAttribute(sliceIdxArr, 1));
  geo.setAttribute('aIsGlobal', new THREE.BufferAttribute(isGlobalArr, 1));
  geo.setAttribute('aType', new THREE.BufferAttribute(typeArr, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seedArr, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: WU.t,
      uWind: env.windStrength,
      uRainIntensity: env.rainIntensity,
      uSnowIntensity: env.snowIntensity,
      uAlpineAmbientSnow: env.alpineAmbientSnow,
      uPixelRatio: env.pixelRatio,
      uActiveSliceIdx: env.activeSliceIndex,
      uSun: WU.sun,
      uSky: WU.sky,
      uVolSunDir: env.sunDir,
      uVolSunColor: env.sunColor,
      uVolFogColor: env.fogColor,
      uVolFogDeepColor: env.volFogDeepColor,
      uVolFogDensity: env.volFogDensity,
      uVolFocusPos: env.focusPos,
      uVolFocusClear: env.focusClear,
      uVolCamDist: env.camDist,
      uVolSun: WU.sun,
      uVolTime: WU.t,
    },
    vertexShader: `
attribute float aSliceIdx;
attribute float aIsGlobal;
attribute float aType;
attribute float aSeed;

uniform float uTime;
uniform float uWind;
uniform float uRainIntensity;
uniform float uSnowIntensity;
uniform float uAlpineAmbientSnow;
uniform float uPixelRatio;
uniform float uActiveSliceIdx;

varying float vIsSnow;
varying float vAlpha;
varying float vSeed;
varying float vStreakAngle;
varying vec3 vWorldPos;

void main() {
  vSeed = aSeed;
  if (aIsGlobal < 0.5 && abs(aSliceIdx - uActiveSliceIdx) > 0.25) {
    vAlpha = 0.0;
    vStreakAngle = 0.0;
    vWorldPos = vec3(0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }

  float globalSnowDominates = step(uRainIntensity + 0.02, uSnowIntensity);
  float isSnow = aIsGlobal > 0.5 ? globalSnowDominates : (1.0 - step(0.5, aType));
  vIsSnow = isSnow;

  // Determine emitter visibility intensity
  float intensity = 0.0;
  if (aIsGlobal > 0.5) {
    intensity = max(uRainIntensity, uSnowIntensity);
  } else if (isSnow > 0.5) {
    intensity = max(uSnowIntensity, uAlpineAmbientSnow);
  } else {
    intensity = clamp(0.18 + uRainIntensity * 0.92, 0.0, 1.0);
  }

  // Cull inactive particles cleanly outside clip space while fading boundary seeds smoothly.
  if (intensity < 0.015 || aSeed > intensity * 1.18) {
    vAlpha = 0.0;
    vStreakAngle = 0.0;
    vWorldPos = vec3(0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  float seedFade = smoothstep(intensity * 1.18, intensity * 0.68, aSeed);

  float boxW = aIsGlobal > 0.5 ? 8.6 : 3.8;
  float boxH = aIsGlobal > 0.5 ? 5.6 : 3.9;
  float halfW = boxW * 0.5;

  // Coherent travelling wind-gust wave field over the centered diorama
  float gustWave = sin(position.x * 0.34 + position.z * 0.26 - uTime * (1.25 + uWind * 0.85) + aSeed * 1.6);
  float gustWave2 = cos(position.x * 0.22 - position.z * 0.30 + uTime * 0.92);
  float gust = (0.58 + 0.42 * gustWave) * (0.72 + 0.28 * gustWave2) * (0.38 + uWind * 0.92);

  vec3 localPos = position;
  vec3 velWorld;

  if (isSnow > 0.5) {
    float fallSpd = (0.44 + 0.38 * aSeed) * (0.85 + intensity * 0.35);
    localPos.y = mod(localPos.y - uTime * fallSpd, boxH);
    float swirlX = sin(uTime * 1.45 + aSeed * 21.0 + localPos.y * 1.55) * 0.20;
    float swirlZ = cos(uTime * 1.15 + aSeed * 15.0 + localPos.y * 1.25) * 0.18;
    float driftX = uTime * (0.28 + gust * 0.58) + swirlX;
    float driftZ = uTime * (0.12 + gust * 0.26) + swirlZ;
    localPos.x = mod(localPos.x + driftX + halfW, boxW) - halfW;
    localPos.z = mod(localPos.z + driftZ + halfW, boxW) - halfW;
    velWorld = vec3(0.45 + gust * 0.65, -fallSpd, 0.20 + gust * 0.3);
  } else {
    float rainMix = clamp(uRainIntensity, 0.0, 1.0);
    float fallSpd = (4.8 + rainMix * 4.2) + 3.1 * aSeed;
    localPos.y = mod(localPos.y - uTime * fallSpd, boxH);
    float driftX = uTime * (0.68 + gust * (1.4 + rainMix * 1.05));
    float driftZ = uTime * (0.28 + gust * (0.55 + rainMix * 0.42));
    localPos.x = mod(localPos.x + driftX + halfW, boxW) - halfW;
    localPos.z = mod(localPos.z + driftZ + halfW, boxW) - halfW;
    velWorld = vec3(0.95 + gust * (1.5 + rainMix * 1.1), -fallSpd, 0.38 + gust * 0.85);
  }

  vec3 wp = localPos;
  vWorldPos = wp;

  // Soft vertical & radial entry/exit fade so localized slice weather hugs mountains organically
  float fadeBot = smoothstep(0.0, 0.48, localPos.y);
  float fadeTop = 1.0 - smoothstep(boxH - 0.75, boxH, localPos.y);
  float radialFade = aIsGlobal > 0.5 ? 1.0 : (1.0 - smoothstep(1.1, halfW * 1.02, length(localPos.xz)));
  float densFade = smoothstep(0.015, 0.32, intensity);
  float localScale = aIsGlobal > 0.5 ? 1.0 : 0.78;
  vAlpha = fadeBot * fadeTop * radialFade * densFade * seedFade * (isSnow > 0.5 ? (aIsGlobal > 0.5 ? 0.86 : 0.66) : (0.46 + clamp(uRainIntensity, 0.0, 1.0) * 0.24));

  // Project wind-slanted velocity into camera view-plane for crisp rain streak alignment
  vec3 viewVel = (viewMatrix * vec4(velWorld, 0.0)).xyz;
  vStreakAngle = atan(-viewVel.x, -viewVel.y);

  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  float viewDist = max(2.8, -mvPosition.z);
  float rainLenScale = 0.78 + clamp(uRainIntensity, 0.0, 1.0) * 0.36;
  float basePx = (isSnow > 0.5 ? mix(4.8, 10.2, aSeed) : mix(10.0, 17.5, aSeed) * rainLenScale) * localScale;
  float maxPx = isSnow > 0.5 ? 15.0 : 25.0;
  gl_PointSize = clamp(basePx * uPixelRatio * (14.0 / viewDist), 2.0, maxPx);
  gl_Position = projectionMatrix * mvPosition;
}`,
    fragmentShader: `
uniform float uSun;
uniform vec3 uSky;

varying float vIsSnow;
varying float vAlpha;
varying float vSeed;
varying float vStreakAngle;
varying vec3 vWorldPos;

${PLACES_VOLUMETRIC_FOG_GLSL}

void main() {
  if (vAlpha < 0.008) discard;
  vec2 uv = gl_PointCoord - 0.5;
  float mask = 0.0;
  vec3 baseCol;

  if (vIsSnow > 0.5) {
    // 6-petal crystalline snowflake + glowing soft core
    float r = length(uv) * 2.0;
    if (r > 1.0) discard;
    float ang = atan(uv.y, uv.x) + vSeed * 6.28;
    float crystal = 0.65 + 0.35 * cos(ang * 6.0);
    float core = 1.0 - smoothstep(0.14, 0.82 * crystal, r);
    float halo = exp(-r * r * 3.0) * 0.42;
    mask = clamp(core * 0.88 + halo, 0.0, 1.0);
    baseCol = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 0.99, 0.97), uSun);
  } else {
    // Rotate sprite UV along projected wind-gust velocity vector
    float ca = cos(vStreakAngle);
    float sa = sin(vStreakAngle);
    vec2 ruv = vec2(ca * uv.x - sa * uv.y, sa * uv.x + ca * uv.y);
    float width = smoothstep(0.15, 0.02, abs(ruv.x));
    float lengthFade = (1.0 - smoothstep(0.08, 0.48, abs(ruv.y))) * smoothstep(-0.48, 0.38, ruv.y);
    mask = width * lengthFade;
    if (mask < 0.015) discard;
    baseCol = mix(vec3(0.55, 0.72, 0.90), mix(uSky * 1.15, vec3(0.88, 0.95, 1.0), 0.55), 0.6 + 0.4 * uSun);
  }

  vec3 litCol = plApplyVolumetricFog(baseCol, vWorldPos);
  float alpha = mask * vAlpha;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(litCol, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  mat.userData.noDissolve = true;
  mat.userData.citylitCompat = 'placesWeatherParticles';

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;

  return {
    points,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
