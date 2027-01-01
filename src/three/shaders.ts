import { renderingMask } from './transparencyMasks';
import { applyPooledLights } from './pooledLights.ts';
import * as THREE from 'three';
import {
  getCachedCanvas,
  getCachedPixels,
  preloadProceduralCanvases,
  registerProceduralTexture,
  storeGeneratedCanvas,
} from './textureCache';
import { SEASON_MORPH_GLSL, SEASON_UNIFORMS_GLSL } from './shaders/season.glsl';

export const WU = {
  t: { value: 0 },
  sun: { value: 1 },
  /** Golden-hour horizon warmth (0 noon/night .. 1 sunset/sunrise). */
  sunHor: { value: 0 },
  /** Seasonal warmth (0 winter .. 1 peak summer). */
  season: { value: 0.5 },
  /** Autumn/golden seasonal influence (peaks mid-autumn). */
  seasonAutumn: { value: 0 },
  /** Spring/fresh-growth seasonal influence (peaks mid-spring). */
  seasonSpring: { value: 0 },
  sky: { value: new THREE.Color('#3b6490') },
  wind: { value: 1 },
  /** Smoothed + gust-modulated wind strength feeding tree, shrub, and grass sway. */
  foliageWind: { value: 1 },
  /** Unit vector pointing in the direction the wind is blowing towards (xz plane). */
  windDir: { value: new THREE.Vector2(1, 0) },
  /** World-space pointer position on ground plane for gentle grass/foliage wind wake. */
  cursor: { value: new THREE.Vector3(0, -100, 0) },
  cursorStrength: { value: 0 },
  /** World-space pointer position for the Places cutaway-water ripple wake. */
  wake: { value: new THREE.Vector3(0, -100, 0) },
  wakeStrength: { value: 0 },
  lit: { value: 0 },
  /** Explicit nighttime-hours toggle factor (0..1) for streetlight emissives. */
  streetLampLit: { value: 0 },
  /** Night-mode activation ramp (0..1) for spawned & batched vehicle lights. */
  vehicleNightLit: { value: 0 },
  rain: { value: 0 },
  /** Weather fog density (0..1); lamp halos bloom wider in fog. */
  fog: { value: 0 },
  /**
   * Share of lit windows in the active landmark (0..1), gated by night. Feeds
   * the sky's light-pollution dome so a busy city glows harder than an empty one.
   */
  pollution: { value: 0 },
  dy: { value: 100 },
  /** Site-tinted glowing edge color for model-switch dissolve sweeps. */
  dissolveColor: { value: new THREE.Color('#ffd98a') },
  /** Shared semidiurnal coastal tide offset driven by CitylitEngine. */
  coastalTide: { value: 0 },
  /** Normalized coastal tide level [0..1] from low tide trough (0) to spring high tide (1). */
  coastalTideNorm: { value: 0.5 },
  /** Synodic lunar phase [0..1) where 0 = New Moon, 0.5 = Full Moon. */
  moonPhase: { value: 0.5 },
  /** Nocturnal lunar radiance [0.14..1.0] driving moon-glint & marine shimmer. */
  moonRadiance: { value: 0.75 },
};

export function applyDissolveToShader(
  shader: THREE.WebGLProgramParametersWithUniforms,
  mat?: THREE.Material
): void {
  if (
    !shader.vertexShader.includes('#include <begin_vertex>') ||
    !shader.fragmentShader.includes('#include <alphatest_fragment>')
  ) {
    return;
  }

  // Vertex-coloured ground/terrain surfaces pick up the seasonal colour morph.
  // Materials with their own shaders (windy foliage, water, strata) call this
  // without a material and bind the season uniforms themselves instead.
  if ((mat as THREE.MeshStandardMaterial | undefined)?.vertexColors) {
    shader.uniforms.uSeasonF = WU.season;
    shader.uniforms.uSeasonAutumn = WU.seasonAutumn;
    shader.uniforms.uSeasonSpring = WU.seasonSpring;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${SEASON_UNIFORMS_GLSL}\n${SEASON_MORPH_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n diffuseColor.rgb = clSeasonMorph(diffuseColor.rgb, 0.82);`
      );
  }

  const hasPbrNormals =
    shader.fragmentShader.includes('#include <opaque_fragment>') &&
    shader.fragmentShader.includes('#include <normal_fragment_begin>');

  shader.uniforms.uDY = WU.dy;
  shader.uniforms.uDissolveCol = WU.dissolveColor;
  shader.uniforms.uGouacheHor = WU.sunHor;
  shader.uniforms.uGouacheSun = WU.sun;
  // Atmospheric in-scattering inputs: weather fog + rain thicken the air, the
  // sky tint colours the haze, and golden hour warms the forward scatter.
  shader.uniforms.uFogD = WU.fog;
  shader.uniforms.uRainF = WU.rain;
  shader.uniforms.uSkyF = WU.sky;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWD;uniform float uDY;')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
#ifdef USE_INSTANCING
vWD=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
#else
vWD=(modelMatrix*vec4(transformed,1.)).xyz;
#endif`
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vWD;uniform float uDY,uGouacheHor,uGouacheSun,uFogD,uRainF;uniform vec3 uSkyF,uDissolveCol;
float dtHash(vec3 p){p=fract(p*0.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}`
    )
    .replace(
      '#include <alphatest_fragment>',
      `#include <alphatest_fragment>
{
vec3 dCell=floor(vWD*26.0);
float grain=dtHash(dCell);
diffuseColor.rgb*=0.955+0.09*grain;
float ao=smoothstep(-0.15,1.1,vWD.y);
diffuseColor.rgb*=0.9+0.1*ao;
if(uDY<90.&&dot(vWD.xz,vWD.xz)<110.&&vWD.y<14.){
float dn=sin(vWD.x*1.85+vWD.z*1.45)*0.11+cos(vWD.z*2.3-vWD.x*1.1)*0.07+(grain-0.5)*0.16;
float edgeY=uDY+dn;
if(vWD.y>edgeY)discard;
float band=smoothstep(edgeY-0.56,edgeY,vWD.y);
float rim=smoothstep(edgeY-0.14,edgeY,vWD.y);
diffuseColor.rgb+=uDissolveCol*(band*0.58+rim*1.85);
}
}`
    );

  if (hasPbrNormals) {
    applyPooledLights(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
// Painterly gouache sunlit bounce + golden-hour impasto rim light on PBR surfaces.
float gHeight=smoothstep(-0.2,2.4,vWD.y);
outgoingLight*=1.+.045*smoothstep(.25,.95,uGouacheSun)*gHeight;
if(uGouacheHor>0.005){
vec3 gView=normalize(vViewPosition);
float gRim=1.-max(dot(gView,normal),0.);
gRim=gRim*gRim*sqrt(gRim);
outgoingLight+=vec3(1.,.64,.28)*gRim*uGouacheHor*.22*(.35+.65*gHeight);
}
// Airborne in-scattering. Ground mist pools low, rain thickens it, and the
// forward lobe warms toward the sun so lamps and windows gain visible haze.
float atmoDens=uFogD*0.3+uRainF*0.16;
if(atmoDens>0.002){
vec3 toFrag=vWD-cameraPosition;
float atmoDist=length(toFrag);
vec3 atmoDir=toFrag/max(atmoDist,0.0001);
// Mist hugs the ground: it thins quickly with height so rooftops stay crisp.
float atmoLow=exp(-max(0.,vWD.y)*1.35);
float fwdDot=max(0.,dot(atmoDir,vec3(0.5378,0.4063,0.7409)));
float fwd=fwdDot*fwdDot*fwdDot;
vec3 atmoCol=mix(uSkyF,vec3(1.,.72,.42),fwd*uGouacheHor);
float ext=1.-exp(-atmoDist*0.04);
outgoingLight+=atmoCol*(atmoDens*atmoLow*ext)*(0.35+fwd*0.8);
}
}
#include <opaque_fragment>`
    );
  }
}

let dissolveInstalled = false;

export function installDissolveShader(): void {
  if (dissolveInstalled) return;
  dissolveInstalled = true;

  const dissolveCompile = function (
    this: THREE.Material,
    shader: THREE.WebGLProgramParametersWithUniforms
  ) {
    if (
      this.userData?.noDissolve ||
      (this as THREE.Material & { isSpriteMaterial?: boolean }).isSpriteMaterial ||
      (this as THREE.Material & { isPointsMaterial?: boolean }).isPointsMaterial ||
      (this as THREE.Material & { isLineBasicMaterial?: boolean }).isLineBasicMaterial
    ) {
      return;
    }
    applyDissolveToShader(shader, this);
    // Stock transparent PBR materials have their final coverage after the
    // discard stages. N8AO reads no RGB, so skip normal maps and lighting.
    if (
      this.transparent &&
      (this as THREE.MeshStandardMaterial).isMeshStandardMaterial &&
      shader.fragmentShader.includes('#include <alphahash_fragment>')
    ) {
      shader.uniforms.uCitylitCoverage = renderingMask;
      shader.fragmentShader =
        'uniform bool uCitylitCoverage;\n' +
        shader.fragmentShader.replace(
          '#include <alphahash_fragment>',
          '#include <alphahash_fragment>\n#ifndef USE_TRANSMISSION\nif(uCitylitCoverage){gl_FragColor=vec4(0.,0.,0.,diffuseColor.a);return;}\n#endif'
        );
    }
  };
  THREE.Material.prototype.onBeforeCompile = dissolveCompile;

  const protoCacheKey = function (this: THREE.Material): string {
    if (this.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
      return this.onBeforeCompile.toString();
    }
    const anyMat = this as THREE.Material & {
      isSpriteMaterial?: boolean;
      isPointsMaterial?: boolean;
      isLineBasicMaterial?: boolean;
      isMeshStandardMaterial?: boolean;
      isMeshPhysicalMaterial?: boolean;
      vertexColors?: boolean;
    };
    if (
      this.userData?.noDissolve ||
      anyMat.isSpriteMaterial ||
      anyMat.isPointsMaterial ||
      anyMat.isLineBasicMaterial
    ) {
      return 'cl_nd';
    }
    if (!anyMat.isMeshStandardMaterial && !anyMat.isMeshPhysicalMaterial) {
      return 'cl_d0';
    }
    return `cl_d1_${anyMat.vertexColors ? 1 : 0}_${this.transparent ? 1 : 0}`;
  };
  (protoCacheKey as { isCitylitProtoCacheKey?: boolean }).isCitylitProtoCacheKey = true;
  THREE.Material.prototype.customProgramCacheKey = protoCacheKey;
}

/**
 * Procedural surface textures are generated lazily, after the renderer exists.
 * Texture filtering and height->normal conversion are configured once at engine
 * startup so every material helper picks up the same policy.
 */
let textureAnisotropy = 1;
let normalMapsEnabled = false;
/** When true, normal map canvases are generated at half resolution (128 instead of 256). */
let normalMapHalfRes = false;
const trackedCanvasTextures = new Set<THREE.CanvasTexture>();
const normalTextureCache: Record<string, THREE.CanvasTexture> = {};
/** Surfaces that share the procedural height -> roughness pipeline. */
export type RoughnessKind = 'stone' | 'plaster' | 'roof' | 'canvas' | 'wood';
const roughnessTextureCache: Record<string, THREE.CanvasTexture> = {};
/** Raw RGBA bytes kept for newly generated height maps to avoid getImageData readbacks. */
const heightPixelCache = new Map<string, { w: number; h: number; data: Uint8ClampedArray }>();

export function prepareCanvasTexture(
  tex: THREE.CanvasTexture,
  options?: { generateMipmaps?: boolean; colorSpace?: THREE.ColorSpace }
): THREE.CanvasTexture {
  const useMipmaps = options?.generateMipmaps !== false;
  tex.anisotropy = useMipmaps ? textureAnisotropy : 1;
  tex.generateMipmaps = useMipmaps;
  tex.minFilter = useMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (options?.colorSpace !== undefined) {
    tex.colorSpace = options.colorSpace;
  }
  tex.needsUpdate = true;
  trackedCanvasTextures.add(tex);
  return tex;
}

/** Configure filtering for all generated textures; call once from CitylitEngine. */
export function configureTextureQuality(
  anisotropy: number,
  useNormalMaps: boolean,
  halfResNormals = false
): void {
  textureAnisotropy = Math.max(1, Math.floor(anisotropy));
  normalMapsEnabled = useNormalMaps;
  normalMapHalfRes = halfResNormals;
  // Normal maps already pass through prepareCanvasTexture. Reapplying the
  // same quality as each post-processing pass loads must not reupload them.
  for (const tex of trackedCanvasTextures) {
    const next = tex.generateMipmaps ? textureAnisotropy : 1;
    if (tex.anisotropy === next) continue;
    tex.anisotropy = next;
    tex.needsUpdate = true;
  }
}

export function normalMapsActive(): boolean {
  return normalMapsEnabled;
}

function readHeightPixels(
  heightTex: THREE.CanvasTexture,
  cacheKey?: string
): { w: number; h: number; data: Uint8ClampedArray } | null {
  if (cacheKey) {
    const cached = heightPixelCache.get(cacheKey);
    if (cached) return cached;
    const hydrated = getCachedPixels(cacheKey);
    if (hydrated) {
      heightPixelCache.set(cacheKey, hydrated);
      return hydrated;
    }
  }
  const src = heightTex.image as HTMLCanvasElement | undefined;
  const sctx = src?.getContext('2d', { willReadFrequently: true });
  if (!src || !sctx) return null;
  const data = sctx.getImageData(0, 0, src.width, src.height).data;
  const entry = { w: src.width, h: src.height, data };
  if (cacheKey) heightPixelCache.set(cacheKey, entry);
  return entry;
}

/**
 * Sobel-derive a tangent-space normal map from an existing grayscale height
 * canvas. Sampling wraps at the edges so the result tiles seamlessly with the
 * original RepeatWrapping bump texture.
 */
function heightToNormalTexture(
  key: string,
  heightTex: THREE.CanvasTexture,
  strength: number
): THREE.CanvasTexture | null {
  if (!normalMapsEnabled) return null;
  const suffix = normalMapHalfRes ? '_lr' : '';
  const cacheSlot = `${key}${suffix}`;
  const cached = normalTextureCache[cacheSlot];
  if (cached) return cached;
  const outKey = `normal:${cacheSlot}`;
  const preloaded = getCachedCanvas(outKey);
  if (preloaded) {
    const tex = new THREE.CanvasTexture(preloaded);
    tex.wrapS = heightTex.wrapS;
    tex.wrapT = heightTex.wrapT;
    tex.repeat.copy(heightTex.repeat);
    const prepared = prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
    prepared.userData.sharedResource = true;
    normalTextureCache[cacheSlot] = prepared;
    return tex;
  }
  const pixels = readHeightPixels(heightTex, `height:${key}`);
  if (!pixels) return null;
  const { w: srcW, h: srcH, data: srcData } = pixels;
  // On low-end devices (tier 2) generate a half-resolution normal map.
  // The Sobel pass samples from the full-res source so the derivatives are
  // still accurate; only the output canvas is smaller, halving upload cost.
  const w = normalMapHalfRes ? Math.max(1, srcW >> 1) : srcW;
  const h = normalMapHalfRes ? Math.max(1, srcH >> 1) : srcH;
  const scaleX = srcW / w;
  const scaleY = srcH / h;
  const out = getOrCreateCanvas(outKey, w, h, (dst) => {
    const sample = (x: number, y: number) => {
      const sx = Math.round(x * scaleX);
      const sy = Math.round(y * scaleY);
      return (
        srcData[((((sy % srcH) + srcH) % srcH) * srcW + (((sx % srcW) + srcW) % srcW)) * 4] / 255
      );
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
        const dy = (sample(x, y - 1) - sample(x, y + 1)) * strength;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        const i = (y * w + x) * 4;
        dst[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        dst[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
        dst[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        dst[i + 3] = 255;
      }
    }
  });
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = heightTex.wrapS;
  tex.wrapT = heightTex.wrapT;
  tex.repeat.copy(heightTex.repeat);
  const prepared = prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
  prepared.userData.sharedResource = true;
  normalTextureCache[cacheSlot] = prepared;
  return tex;
}

/**
 * Derive a low-contrast roughness map from the same height canvas used for
 * bump/normal detail. Grayscale maps multiply material.roughness in Three, so
 * values clustered near 0.9 keep the authored roughness while breaking up the
 * perfectly uniform highlight that makes the miniatures look like plastic.
 */
function heightToRoughnessTexture(
  kind: RoughnessKind,
  heightTex: THREE.CanvasTexture
): THREE.CanvasTexture | null {
  const suffix = normalMapHalfRes ? '_lr' : '';
  const cacheSlot = `${kind}${suffix}`;
  const cached = roughnessTextureCache[cacheSlot];
  if (cached) return cached;
  const outKey = `rough:${cacheSlot}`;
  const preloaded = getCachedCanvas(outKey);
  if (preloaded) {
    const tex = new THREE.CanvasTexture(preloaded);
    tex.wrapS = heightTex.wrapS;
    tex.wrapT = heightTex.wrapT;
    tex.repeat.copy(heightTex.repeat);
    const prepared = prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
    prepared.userData.sharedResource = true;
    roughnessTextureCache[cacheSlot] = prepared;
    return tex;
  }
  const pixels = readHeightPixels(heightTex, `height:${kind}`);
  if (!pixels) return null;
  const { w: srcW, h: srcH, data: srcData } = pixels;
  const w = normalMapHalfRes ? Math.max(1, srcW >> 1) : srcW;
  const h = normalMapHalfRes ? Math.max(1, srcH >> 1) : srcH;
  const stepX = srcW / w;
  const stepY = srcH / h;
  const out = getOrCreateCanvas(outKey, w, h, (dst) => {
    for (let y = 0; y < h; y++) {
      const sy = Math.min(srcH - 1, Math.round(y * stepY));
      for (let x = 0; x < w; x++) {
        const sx = Math.min(srcW - 1, Math.round(x * stepX));
        const si = (sy * srcW + sx) * 4;
        const height = srcData[si] / 255;
        const variation = (hash2d(sx * 0.37, sy * 0.53) - 0.5) * 7;
        const v = Math.max(190, Math.min(248, Math.round(224 + (height - 0.5) * 44 + variation)));
        const i = (y * w + x) * 4;
        dst[i] = v;
        dst[i + 1] = v;
        dst[i + 2] = v;
        dst[i + 3] = 255;
      }
    }
  });
  const tex = new THREE.CanvasTexture(out);
  tex.wrapS = heightTex.wrapS;
  tex.wrapT = heightTex.wrapT;
  tex.repeat.copy(heightTex.repeat);
  const prepared = prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
  prepared.userData.sharedResource = true;
  roughnessTextureCache[cacheSlot] = prepared;
  return tex;
}

const roughnessHeightByKind: Record<RoughnessKind, () => THREE.CanvasTexture> = {
  stone: getStoneBumpTexture,
  plaster: getPlasterBumpTexture,
  roof: getRoofBumpTexture,
  canvas: getCanvasBumpTexture,
  wood: getWoodBumpTexture,
};

/** Shared, cached roughness companion for a procedural surface. */
export function getSurfaceRoughnessTexture(kind: RoughnessKind): THREE.CanvasTexture | null {
  return heightToRoughnessTexture(kind, roughnessHeightByKind[kind]());
}

export function getStoneNormalTexture(): THREE.CanvasTexture | null {
  return heightToNormalTexture('stone', getStoneBumpTexture(), 3.8);
}
export function getPlasterNormalTexture(): THREE.CanvasTexture | null {
  return heightToNormalTexture('plaster', getPlasterBumpTexture(), 3.2);
}
export function getRoofNormalTexture(): THREE.CanvasTexture | null {
  return heightToNormalTexture('roof', getRoofBumpTexture(), 4.9);
}
export function getCanvasNormalTexture(): THREE.CanvasTexture | null {
  return heightToNormalTexture('canvas', getCanvasBumpTexture(), 4.0);
}
export function getWoodNormalTexture(): THREE.CanvasTexture | null {
  return heightToNormalTexture('wood', getWoodBumpTexture(), 3.6);
}

let softTextureCache: THREE.CanvasTexture | null = null;
let stoneBumpCache: THREE.CanvasTexture | null = null;
let plasterBumpCache: THREE.CanvasTexture | null = null;
let woodBumpCache: THREE.CanvasTexture | null = null;

const HEIGHT_KEYS = {
  stone: 'height:stone',
  plaster: 'height:plaster',
  roof: 'height:roof',
  canvas: 'height:canvas',
  brushed: 'height:brushed',
  wood: 'height:wood',
} as const;

/** Keys for the deterministic generators that persist across visits. */
function proceduralCanvasKeys(halfRes: boolean): readonly string[] {
  const suffix = halfRes ? '_lr' : '';
  return [
    ...Object.values(HEIGHT_KEYS),
    `normal:stone${suffix}`,
    `normal:plaster${suffix}`,
    `normal:roof${suffix}`,
    `normal:canvas${suffix}`,
    `normal:wood${suffix}`,
    `normal:brushed${suffix}`,
    `rough:stone${suffix}`,
    `rough:plaster${suffix}`,
    `rough:roof${suffix}`,
    `rough:canvas${suffix}`,
    `rough:wood${suffix}`,
  ];
}

const preloadByTier = new Map<boolean, Promise<void>>();

/** Preload cached procedural maps for the target resolution tier (deduplicated per session). */
export async function preloadProceduralTextures(halfRes = false): Promise<void> {
  const existing = preloadByTier.get(halfRes);
  if (existing) return existing;
  const keys = proceduralCanvasKeys(halfRes);
  const promise = preloadProceduralCanvases(keys)
    .then(() => {
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const pixels = getCachedPixels(key);
        if (key.startsWith('height:') && pixels && !heightPixelCache.has(key)) {
          heightPixelCache.set(key, pixels);
        }
      }
      // Material factories wrap the hydrated canvases with their own sampling settings.
    })
    .catch((err) => {
      preloadByTier.delete(halfRes);
      throw err;
    });
  preloadByTier.set(halfRes, promise);
  return promise;
}

function getOrCreateCanvas(
  key: string,
  width: number,
  height: number,
  fill: (data: Uint8ClampedArray) => void
): HTMLCanvasElement {
  const hit = getCachedCanvas(key);
  if (hit) {
    const pixels = getCachedPixels(key);
    if (key.startsWith('height:') && pixels && !heightPixelCache.has(key)) {
      heightPixelCache.set(key, pixels);
    }
    return hit;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    const img = ctx.createImageData(width, height);
    fill(img.data);
    ctx.putImageData(img, 0, 0);
    storeGeneratedCanvas(key, canvas, img);
    if (key.startsWith('height:')) {
      heightPixelCache.set(key, { w: width, h: height, data: img.data });
    }
  }
  return canvas;
}

function hash2d(x: number, y: number): number {
  let h = Math.imul(Math.floor(x * 16.0) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ Math.floor(y * 16.0), 0xc2b2ae35);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function getSoftTexture(): THREE.CanvasTexture {
  if (softTextureCache) return softTextureCache;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  softTextureCache = prepareCanvasTexture(new THREE.CanvasTexture(c), {
    generateMipmaps: false,
  });
  softTextureCache.userData.sharedResource = true;
  return softTextureCache;
}

export function getStoneBumpTexture(): THREE.CanvasTexture {
  if (stoneBumpCache) return stoneBumpCache;
  const size = 256;
  const c = getOrCreateCanvas(HEIGHT_KEYS.stone, size, size, (data) => {
    for (let y = 0; y < size; y++) {
      const yn = y / size;
      const strata =
        Math.sin(yn * Math.PI * 14) * 18 +
        Math.sin(yn * Math.PI * 34 + 1.3) * 10 +
        Math.sin(yn * Math.PI * 68 + 0.5) * 5;
      for (let x = 0; x < size; x++) {
        const xn = x / size;
        const grain =
          (hash2d(x, y) - 0.5) * 32 + (hash2d(Math.floor(x * 0.5), Math.floor(y * 0.5)) - 0.5) * 16;
        const block = Math.sin(xn * Math.PI * 8 + Math.sin(yn * Math.PI * 18)) * 9;
        const crack =
          Math.abs(Math.sin(xn * Math.PI * 7 + Math.sin(yn * Math.PI * 5) * 3.2)) > 0.992 ? -44 : 0;
        const v = Math.max(0, Math.min(255, Math.round(128 + strata + grain + block + crack)));
        const idx = (y * size + x) * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
  tex.userData.sharedResource = true;
  registerProceduralTexture(HEIGHT_KEYS.stone, tex);
  stoneBumpCache = tex;
  return tex;
}

export function getPlasterBumpTexture(): THREE.CanvasTexture {
  if (plasterBumpCache) return plasterBumpCache;
  const size = 256;
  const c = getOrCreateCanvas(HEIGHT_KEYS.plaster, size, size, (data) => {
    for (let y = 0; y < size; y++) {
      const yn = y / size;
      for (let x = 0; x < size; x++) {
        const xn = x / size;
        const fine = (hash2d(x * 1.3, y * 1.7) - 0.5) * 24;
        const trowel =
          Math.sin(xn * Math.PI * 20 + yn * Math.PI * 14) * 7 +
          Math.cos(xn * Math.PI * 9 - yn * Math.PI * 11) * 5;
        const v = Math.max(0, Math.min(255, Math.round(128 + fine + trowel)));
        const idx = (y * size + x) * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
  tex.userData.sharedResource = true;
  registerProceduralTexture(HEIGHT_KEYS.plaster, tex);
  plasterBumpCache = tex;
  return tex;
}

let roofBumpCache: THREE.CanvasTexture | null = null;
let canvasBumpCache: THREE.CanvasTexture | null = null;
let brushedRoughCache: THREE.CanvasTexture | null = null;

export function getRoofBumpTexture(): THREE.CanvasTexture {
  if (roofBumpCache) return roofBumpCache;
  const size = 256;
  const c = getOrCreateCanvas(HEIGHT_KEYS.roof, size, size, (data) => {
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y / 12);
      const course = Math.sin(((y % 12) / 12) * Math.PI) * 24;
      const jointY = y % 12 === 0 ? -18 : 0;
      for (let x = 0; x < size; x++) {
        const offset = row % 2 ? 6 : 0;
        const tile = Math.sin((((x + offset) % 12) / 12) * Math.PI) * 14;
        const grain = (hash2d(x * 1.7, y * 1.3) - 0.5) * 16;
        const v = Math.max(0, Math.min(255, Math.round(128 + course + tile + grain + jointY)));
        const idx = (y * size + x) * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
  tex.userData.sharedResource = true;
  registerProceduralTexture(HEIGHT_KEYS.roof, tex);
  roofBumpCache = tex;
  return tex;
}

export function getCanvasBumpTexture(): THREE.CanvasTexture {
  if (canvasBumpCache) return canvasBumpCache;
  const size = 256;
  const c = getOrCreateCanvas(HEIGHT_KEYS.canvas, size, size, (data) => {
    for (let y = 0; y < size; y++) {
      const yn = y / size;
      for (let x = 0; x < size; x++) {
        const xn = x / size;
        const weave = Math.sin(xn * Math.PI * 56) * Math.sin(yn * Math.PI * 56);
        const slub = (hash2d(Math.floor(x * 0.5), Math.floor(y * 0.5)) - 0.5) * 20;
        const v = Math.max(0, Math.min(255, Math.round(128 + weave * 11 + slub)));
        const idx = (y * size + x) * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
  tex.userData.sharedResource = true;
  registerProceduralTexture(HEIGHT_KEYS.canvas, tex);
  canvasBumpCache = tex;
  return tex;
}

export function getBrushedNormalTexture(): THREE.CanvasTexture | null {
  return heightToNormalTexture('brushed', getBrushedRoughnessTexture(), 3);
}

export function getBrushedRoughnessTexture(): THREE.CanvasTexture {
  if (brushedRoughCache) return brushedRoughCache;
  const size = 256;
  const c = getOrCreateCanvas(HEIGHT_KEYS.brushed, size, size, (data) => {
    for (let y = 0; y < size; y++) {
      const broad = Math.sin((y / size) * Math.PI * 8) * 10;
      for (let x = 0; x < size; x++) {
        const streak = (hash2d(Math.floor(x * 0.25), y * 2.4) - 0.5) * 28;
        const v = Math.max(0, Math.min(255, Math.round(178 + broad + streak)));
        const idx = (y * size + x) * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
  tex.userData.sharedResource = true;
  registerProceduralTexture(HEIGHT_KEYS.brushed, tex);
  brushedRoughCache = tex;
  return tex;
}

export function getWoodBumpTexture(): THREE.CanvasTexture {
  if (woodBumpCache) return woodBumpCache;
  const size = 256;
  const c = getOrCreateCanvas(HEIGHT_KEYS.wood, size, size, (data) => {
    for (let y = 0; y < size; y++) {
      const yn = y / size;
      for (let x = 0; x < size; x++) {
        const xn = x / size;
        const knot = Math.exp(-((xn - 0.35) ** 2 * 24 + (yn - 0.6) ** 2 * 10)) * 18;
        const streak =
          Math.sin(xn * Math.PI * 64 + Math.sin(yn * Math.PI * 6) * 2.8 + knot * 0.14) * 18 +
          Math.sin(xn * Math.PI * 22 + yn * Math.PI * 4) * 7 +
          (hash2d(x, Math.floor(y * 0.4)) - 0.5) * 20;
        const v = Math.max(0, Math.min(255, Math.round(128 + streak)));
        const idx = (y * size + x) * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  prepareCanvasTexture(tex, { colorSpace: THREE.NoColorSpace });
  tex.userData.sharedResource = true;
  registerProceduralTexture(HEIGHT_KEYS.wood, tex);
  woodBumpCache = tex;
  return tex;
}

export interface WaterFlow {
  /** World-space X/Z flow direction. Zero falls back to the default drift. */
  readonly x?: number;
  readonly z?: number;
  /** Relative flow speed; 1 is the existing gentle default. */
  readonly speed?: number;
}

export function waterize(
  mat: THREE.MeshStandardMaterial,
  flow?: WaterFlow
): THREE.MeshStandardMaterial {
  mat.userData.isWaterSurface = true;
  const rawX = flow?.x ?? 0;
  const rawZ = flow?.z ?? 0;
  const flowLen = Math.hypot(rawX, rawZ);
  const flowX = flowLen > 1e-5 ? rawX / flowLen : 0;
  const flowZ = flowLen > 1e-5 ? rawZ / flowLen : 1;
  const flowSpeed = Math.max(0, flow?.speed ?? 1);
  const riverActive = flowLen > 1e-5 ? 1 : 0;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWT = WU.t;
    shader.uniforms.uSI = WU.sun;
    shader.uniforms.uHorW = WU.sunHor;
    shader.uniforms.uSky = WU.sky;
    shader.uniforms.uRN = WU.rain;
    shader.uniforms.uWdW = WU.wind;
    shader.uniforms.uWdDir = WU.windDir;
    shader.uniforms.uMoonRad = WU.moonRadiance;
    shader.uniforms.uTideNorm = WU.coastalTideNorm;
    shader.uniforms.uRiverDir = { value: new THREE.Vector2(flowX, flowZ) };
    shader.uniforms.uRiverSpeed = { value: flowSpeed };
    shader.uniforms.uRiverActive = { value: riverActive };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
#else
vW=(modelMatrix*vec4(transformed,1.)).xyz;
#endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vW;uniform float uWT,uSI,uHorW,uRN,uWdW,uMoonRad,uTideNorm,uRiverSpeed,uRiverActive;uniform vec2 uWdDir,uRiverDir;uniform vec3 uSky;
float wHash(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float wNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wHash(i),wHash(i+vec2(1.,0.)),f.x),mix(wHash(i+vec2(0.,1.)),wHash(i+vec2(1.,1.)),f.x),f.y);}
float wFbm(vec2 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*wNoise(p);p=p*2.07+vec2(13.,7.);a*=.5;}return s;}
float wCaustic(vec2 p,float t){
  float c1=abs(sin(p.x*5.2+t*1.4+sin(p.y*4.1-t*1.1)));
  float c2=abs(sin(p.y*5.7-t*1.3+cos(p.x*4.6+t*0.9)));
  float cw=max(0.0,1.0-min(c1,c2));
  float cw2=cw*cw;
  return cw2*cw2*sqrt(cw);
}
float wRainRing(vec2 q,float t){
  vec2 cell=floor(q*3.2),f=fract(q*3.2)-0.5;
  float h=wHash(cell);
  float phase=fract(t*1.35+h);
  float d=length(f-(vec2(h,fract(h*13.7))-0.5)*0.4);
  // Primary outer ring expands to 0.42; secondary inner ring at 1/3 the radius
  // gives each impact a double-ripple that matches real raindrop physics.
  float ring=smoothstep(0.055,0.0,abs(d-phase*0.42))*(1.0-phase);
  float ring2=smoothstep(0.035,0.0,abs(d-phase*0.14))*(1.0-phase)*0.55;
  return (ring+ring2)*step(0.28,h);
}
float wHeight(vec2 p,float t){
float windN=min(2.5,max(0.0,uWdW));
float chop=1.0+windN*0.28;
float wt=t*(1.0+windN*0.18);
vec2 windDrift=uWdDir*(t*(0.12+windN*0.24));
vec2 riverDrift=uRiverDir*(t*uRiverSpeed*(0.12+windN*0.10))*uRiverActive;
float alignWave=sin(dot(p,uWdDir)*2.75-wt*1.9)*(0.18+windN*0.16);
float riverWave=sin(dot(p,uRiverDir)*2.15-t*uRiverSpeed*1.45)*0.17*uRiverActive;
float ripple2=sin(p.x*5.8-p.y*6.3+wt*2.35)*0.075;
float h=(sin(p.x*1.9+wt*1.25)*.5+sin(p.y*1.45-wt*.95)*.42+sin((p.x+p.y)*2.6+wt*1.7)*.2+alignWave+riverWave+ripple2)*chop;
h+=(wFbm(p*2.1+windDrift+riverDrift+vec2(wt*.14,-wt*.10))-.5)*(.42+windN*.12);
h+=uRN*.18*sin((p.x*11.+p.y*9.)+t*9.)*sin((p.x*5.-p.y*13.)-t*7.);
return h;
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
vec2 q=vW.xz;float t=uWT;float e=.075;
float h=wHeight(q,t),hx=wHeight(q+vec2(e,0.),t),hy=wHeight(q+vec2(0.,e),t);
float rSplash=uRN>0.05?wRainRing(q,t)*uRN*0.14:0.0;
vec3 dev=vec3(-(hx-h)/e+rSplash,0.,-(hy-h)/e+rSplash)*.088;
normal=normalize(normal+(viewMatrix*vec4(dev,0.)).xyz);
}`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
vec2 q=vW.xz;float t=uWT;float h=wHeight(q,t);float e=.075;
float hx=wHeight(q+vec2(e,0.),t),hy=wHeight(q+vec2(0.,e),t);
float rSplash=uRN>0.05?wRainRing(q,t)*uRN*0.14:0.0;
vec3 wWaterN=normalize(vec3(-(hx-h)/e*0.125+rSplash*0.09,1.0,-(hy-h)/e*0.125+rSplash*0.09));
vec3 wV=normalize(cameraPosition-vW);
vec3 wR=reflect(-wV,wWaterN);
float nDotV=clamp(dot(normalize(vViewPosition),normal),0.,1.);
float f1=1.-nDotV;float f2=f1*f1;
float fr=0.036+0.964*(f2*f2);
float wReflUp=clamp(wR.y,0.,1.);
vec3 zenithWash=mix(vec3(.04,.10,.26),vec3(.24,.56,.90),uSI);
vec3 horWash=mix(uSky*1.16,vec3(1.,.68,.36),uHorW*.68);
vec3 skyWash=mix(horWash,zenithWash,sqrt(wReflUp));
float wReflCloud=smoothstep(0.50,0.84,wNoise(wR.xz/(wReflUp+0.25)*1.35+vec2(t*0.015,0.0)));
skyWash=mix(skyWash,mix(horWash,vec3(0.98,0.99,1.0),0.42),wReflCloud*smoothstep(0.05,0.34,wReflUp)*0.24*uSI);
skyWash*=smoothstep(-.12,.10,wR.y)*.76+.24;
outgoingLight=mix(outgoingLight,skyWash,clamp(fr*.86,0.,.90));
// Wave-crest subsurface turquoise scatter when backlit by sunlight
vec3 wSunDir=normalize(vec3(0.45,mix(0.28,0.82,uSI),0.42));
float wWaveCrest=smoothstep(-0.15,0.55,h);
float wSssB=clamp(dot(wV,-wSunDir+wWaterN*0.45),0.,1.);
float wSss=wSssB*wSssB*wSssB;
outgoingLight+=mix(vec3(0.16,0.78,0.76),diffuseColor.rgb*vec3(0.45,1.15,1.05),0.5)*wSss*(0.28+0.72*wWaveCrest)*uSI*0.24;
// Subsurface dual-layer sunlit caustics strongest in turquoise shallows near shore
float rEdge=max(abs(vW.x),abs(vW.z));
float shallowMask=smoothstep(0.14,0.48,diffuseColor.g)*smoothstep(7.4,2.4,rEdge);
float cA=wCaustic(q*0.85,t);
// Counter-scroll: second layer moves in the negative-time direction so the
// two layers interfere destructively, producing the characteristic caustic flicker.
float cB=wCaustic(q*1.32+vec2(2.3,-1.6),-t*0.78);
float cDisp=wCaustic(q*1.32+vec2(2.34,-1.56),-t*0.78);
float caustic=(cA*0.65+cB*0.55)*(0.38+0.62*shallowMask)*(smoothstep(0.15,0.95,uSI)+0.10*uHorW);
outgoingLight+=mix(vec3(0.42,0.88,0.95),vec3(1.0,0.84,0.52),uHorW*0.6)*caustic*0.28
             +vec3(0.06,0.10,0.14)*cDisp*(0.25+0.45*shallowMask)*uSI;
// Crest foam + tide-responsive lacy aerated shoreline breakers near the cut wall
float tideN=clamp(uTideNorm,0.,1.);
float foamLace=0.66+0.46*wFbm(q*9.0+vec2(t*0.3,-t*0.25));
float breakerWave=sin(rEdge*4.6-t*(1.45+0.45*tideN)+wNoise(q*2.2)*2.4)*0.5+0.5;
float shoreReach=mix(6.95,6.15,tideN);
float shoreNoise=wNoise(q*4.5+vec2(t*0.6,-t*0.45));
float shoreFoam=smoothstep(shoreReach,8.05,rEdge)*smoothstep(0.28,0.74,shoreNoise+breakerWave*0.35)*foamLace*(0.65+0.70*tideN);
float crest=smoothstep(mix(0.62,0.50,tideN),0.94,h*.5+.5)*foamLace*(0.78+0.45*tideN);
outgoingLight+=vec3(.90,.98,1.)*(crest*(.22+min(2.0,uWdW)*.09)+shoreFoam*.46);
// Expanding raindrop splash rings on water surface
if(uRN>0.05){
  outgoingLight+=vec3(.82,.92,1.)*wRainRing(q,t)*uRN*0.28;
}
float gN=wNoise(q*7.+vec2(t*1.4,-t*1.1));
float g2=gN*gN;float g4=g2*g2;float g8=g4*g4;float glint=g8*g8;
vec3 glintCol=mix(vec3(1.,.96,.84),vec3(1.,.74,.36),uHorW*.72);
outgoingLight+=glintCol*glint*(.88+.52*uHorW)*uSI;
// Night moonlight silver sparkle + moon-phase ocean shimmer path across wave crests
float moonVis=smoothstep(0.38,0.04,uSI)*(1.0-uRN*0.7);
if(moonVis>0.01){
  float mRad=clamp(uMoonRad,0.12,1.0);
  float mN=wNoise(q*5.8+vec2(-t*0.95,t*0.85));
  float m2=mN*mN;float m4=m2*m2;
  float mGlint=(m4*m4*m4)*smoothstep(0.36,0.85,h*0.5+0.5);
  float mD=max(0.,dot(normalize(q+vec2(0.0001)),vec2(-0.5219,-0.8530)));
  float mPath=mD*mD*mD;
  float mR=wNoise(q*3.4+vec2(t*0.42,-t*0.52));
  float mRipple=mR*mR*sqrt(max(mR,0.0));
  outgoingLight+=vec3(0.76,0.89,1.0)*mGlint*moonVis*(0.24+0.92*mRad);
  outgoingLight+=vec3(0.56,0.78,0.98)*mPath*mRipple*moonVis*mRad*0.30;
  outgoingLight+=vec3(0.38,0.78,0.88)*shoreFoam*moonVis*(0.20+0.55*mRad);
}
}
#include <opaque_fragment>`
      );
    applyDissolveToShader(shader);
  };
  mat.customProgramCacheKey = () => 'water_v14';
  return mat;
}

export function flagWindy(
  mat: THREE.MeshStandardMaterial,
  cacheKey = 'flag_wind'
): THREE.MeshStandardMaterial {
  mat.side = THREE.DoubleSide;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWT = WU.t;
    shader.uniforms.uWd = WU.wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWT,uWd;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  float pin=smoothstep(0.0,0.32,max(0.0,position.x));
  float wAmp=0.04+clamp(uWd,0.0,3.5)*0.045;
  float wave=sin(position.x*16.0-uWT*(5.5+uWd*2.6)+position.y*4.0);
  transformed.z+=wave*wAmp*pin;
  transformed.y+=cos(position.x*10.0-uWT*4.2)*wAmp*0.32*pin;
}`
      );
    applyDissolveToShader(shader);
  };
  mat.customProgramCacheKey = () => `${cacheKey}_v1`;
  return mat;
}

export function cascadeize(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWT = WU.t;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWU;varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWU=uv;vWN=normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vWU;varying vec3 vWN;uniform float uWT;
float cHash(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float cNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(cHash(i),cHash(i+vec2(1.,0.)),f.x),mix(cHash(i+vec2(0.,1.)),cHash(i+vec2(1.,1.)),f.x),f.y);}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float nx=sin(vWU.x*52.0+cNoise(vec2(vWU.x*8.0,vWU.y*12.0+uWT*4.2))*3.1);
  float ny=cos(vWU.y*34.0+uWT*11.0+sin(vWU.x*22.0)*1.8);
  normal=normalize(normal+vec3(nx*0.14,ny*0.09,0.0));
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  float foamMask=smoothstep(0.42,0.88,cNoise(vec2(vWU.x*14.0,vWU.y*8.0+uWT*3.4)));
  roughnessFactor=mix(0.10,0.34,foamMask);
}`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  float streakA=sin(vWU.x*38.0+cNoise(vec2(vWU.x*6.0,vWU.y*10.0+uWT*2.4))*2.8)*.5+.5;
  float streakB=sin(vWU.x*76.0-uWT*1.7+cNoise(vec2(vWU.x*11.0,vWU.y*14.0+uWT*3.1))*1.8)*.5+.5;
  float eddy=cNoise(vec2(vWU.x*14.0,vWU.y*10.0+uWT*4.2));
  float flow=sin(vWU.y*24.0+uWT*9.5+streakA*3.2)*.5+.5;
  float froth=clamp(flow*0.46+streakA*0.24+streakB*0.16+eddy*0.20,0.0,1.0);
  float crestLip=smoothstep(0.74,0.98,vWU.y);
  float plungeMist=1.0-smoothstep(0.0,0.32,vWU.y);
  float midCore=smoothstep(0.02,0.18,vWU.y)*smoothstep(0.98,0.82,vWU.y);
  outgoingLight=mix(outgoingLight,vec3(0.94,0.98,1.0),froth*0.62+crestLip*0.28);
  outgoingLight+=vec3(0.16,0.20,0.22)*plungeMist+vec3(0.07,0.09,0.10)*(1.0-midCore);
}
#include <opaque_fragment>`
      );
    applyDissolveToShader(shader);
  };
  mat.customProgramCacheKey = () => 'cascade_v4';
  return mat;
}

export interface WindyShaderOptions {
  /** Local Y height used to normalize flex curve (default 1.5). */
  heightScale?: number;
  /** Overall sway bend amplitude multiplier (default 1). */
  swayScale?: number;
  /** High-frequency outer foliage flutter multiplier (default 1). */
  flutterScale?: number;
  /** Rain weight vertical droop multiplier (default 1). */
  rainDroop?: number;
  /** Normalized height [0..1] below which root base stays rigidly anchored (default 0.14). */
  trunkBase?: number;
  /** World-space cursor wind wake parting amplitude (default 0.16). */
  wakeScale?: number;
  /** Enables warm backlit foliage subsurface translucency + seasonal tinting. */
  foliageSss?: boolean;
}

export function windy(
  mat: THREE.MeshStandardMaterial,
  cacheKey = 'wind',
  opts: WindyShaderOptions = {}
): THREE.MeshStandardMaterial {
  mat.userData.windy = true;
  // The six flex parameters used to be baked into the GLSL source, so every
  // distinct parameter set compiled its own shader program (a second landmark
  // added ~41 new programs, each a synchronous driver link). They are uniforms
  // now: one shared program, per-material values.
  const heightScale = opts.heightScale ?? 1.5;
  const swayScale = opts.swayScale ?? 1.0;
  const flutterScale = opts.flutterScale ?? 1.0;
  const rainDroop = opts.rainDroop ?? 1.0;
  const trunkBase = opts.trunkBase ?? 0.14;
  const wakeScale = opts.wakeScale ?? 0.16;
  const foliageSss = opts.foliageSss ? 1 : 0;
  // Only the feature-defining flags key the program; the numeric flex params
  // are uniforms, so materials that differ only in those share one program.
  const fullKey = `${cacheKey}_v7_sss${foliageSss}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWT = WU.t;
    shader.uniforms.uWd = WU.foliageWind;
    shader.uniforms.uWindDir = WU.windDir;
    shader.uniforms.uRain = WU.rain;
    shader.uniforms.uCursor = WU.cursor;
    shader.uniforms.uCursorStr = WU.cursorStrength;
    // Every foliage material morphs with the month, not just the SSS-lit ones.
    shader.uniforms.uSeasonF = WU.season;
    shader.uniforms.uSeasonAutumn = WU.seasonAutumn;
    shader.uniforms.uSeasonSpring = WU.seasonSpring;
    shader.uniforms.uWindFlex = { value: new THREE.Vector2(heightScale, trunkBase) };
    shader.uniforms.uWindParams = {
      value: new THREE.Vector4(swayScale, flutterScale, wakeScale, rainDroop),
    };
    if (foliageSss) {
      shader.uniforms.uSunF = WU.sun;
      shader.uniforms.uHorF = WU.sunHor;
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uWT,uWd,uRain,uCursorStr;uniform vec2 uWindDir,uWindFlex;uniform vec4 uWindParams;uniform vec3 uCursor;\nvarying vec3 vFolPos;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
#ifdef USE_INSTANCING
vec3 wp=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
float seed=instanceMatrix[3].x*.73+instanceMatrix[3].z*1.17;
#else
vec3 wp=(modelMatrix*vec4(transformed,1.)).xyz;
float seed=wp.x*.73+wp.z*1.17;
#endif
// Hierarchical root-anchored flex curve: solid root flare below trunkBase, fluid sway above.
float h=clamp(position.y/uWindFlex.x,0.,1.);
float hb=smoothstep(uWindFlex.y,1.,h);
float k=hb*hb*(2.2-1.2*hb);
float radial=clamp(length(position.xz)*1.45,0.,1.);
float t=uWT;
float windStrength=clamp(uWd,0.,4.);
float rainFac=clamp(uRain,0.,1.);
// Travelling world-space gust wave sweeps across groves & plains sequentially.
float gustWave=.62+.26*sin(dot(wp.xz,uWindDir)*.48-t*1.38+seed*.35)+.14*sin(t*.41+seed*1.2);
float slow=sin(t*.86+seed),mid=sin(t*1.82+seed*1.7+1.3);
float leafRipple=sin(t*4.1+wp.x*4.9+wp.z*5.4+wp.y*3.1);
// Secondary jitter at a different frequency and spatial phase breaks the
// uniform pulsing so trees in a grove sway independently rather than in unison.
float leafRipple2=sin(t*2.73+wp.x*7.1-wp.z*3.8+seed*1.4)*0.42;
float amp=.094*windStrength*k*gustWave*uWindParams.x;
float sway=(slow*.62+mid*.28)*amp;
float leewardLean=.042*windStrength*k*(.62+.38*gustWave)*uWindParams.x;
float flutter=(leafRipple+leafRipple2)*.026*windStrength*k*(.35+.65*radial)*mix(1.,.65,rainFac)*uWindParams.y;
// Subtle rotational crown twist weighted by radial branch distance.
float twist=sin(t*1.25+seed*2.1)*.032*windStrength*radial*hb*uWindParams.x;
vec2 dir=uWindDir;
transformed.x+=dir.x*(sway+leewardLean+flutter)-dir.y*flutter*.65-position.z*twist;
transformed.z+=dir.y*(sway+leewardLean+flutter)+dir.x*flutter*.65+position.x*twist;
// Interactive pointer breeze wake parts nearby grass & canopies smoothly.
vec2 dCur=wp.xz-uCursor.xz;
float cDistSq=dot(dCur,dCur);
float cWake=exp(-cDistSq*1.35)*uCursorStr*uWindParams.z*h;
vec2 wakeDir=cDistSq>0.0001?normalize(dCur):dir;
transformed.x+=wakeDir.x*cWake;
transformed.z+=wakeDir.y*cWake;
// Canopy & grass blade droop under rain weight.
transformed.y-=rainFac*.042*k*uWindParams.w;
vFolPos=wp;
}`
      );

    // Morph the foliage's own colour (material/vertex/instance tint) with the
    // selected month and add subtle leaf-cluster relief + waxy roughness variation.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vFolPos;\nuniform float uRain;\n${SEASON_UNIFORMS_GLSL}\n${SEASON_MORPH_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n diffuseColor.rgb = clSeasonMorph(diffuseColor.rgb, 1.0);`
      );

    if (shader.fragmentShader.includes('#include <normal_fragment_maps>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec3 lCell=vFolPos*26.0;
  vec3 leafPerturb=vec3(sin(lCell.x+lCell.y*1.7),cos(lCell.y*1.9-lCell.z*1.3),sin(lCell.z*2.1+lCell.x*1.1));
  normal=normalize(normal+leafPerturb*0.095);
}`
      );
    }

    if (shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  float leafSheen=0.5+0.5*sin(vFolPos.x*19.0+vFolPos.z*23.0+vFolPos.y*13.0);
  float rainWetF=clamp(uRain,0.0,1.0);
  roughnessFactor=mix(clamp(roughnessFactor*(0.84+0.28*leafSheen),0.36,0.96),0.19,rainWetF*0.72);
  diffuseColor.rgb*=1.0-0.12*rainWetF;
}`
      );
    }

    if (
      foliageSss &&
      shader.fragmentShader.includes('#include <opaque_fragment>') &&
      shader.fragmentShader.includes('#include <normal_fragment_begin>')
    ) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSunF,uHorF;')
        .replace(
          '#include <opaque_fragment>',
          `{
outgoingLight*=mix(vec3(.96,1.0,.94),vec3(1.05,.97,.89),uSeasonF);
float sssWeight=uSunF+1.65*uHorF;
if(sssWeight>0.005){
vec3 fView=normalize(vViewPosition);
float bs=clamp(-dot(fView,normal)*.5+.5,0.,1.);
float backScatter=bs*bs;
float rs=1.0-max(dot(fView,normal),0.0);
float rimScatter=rs*rs*sqrt(max(rs,0.0));
vec3 sssTint=mix(vec3(.62,.96,.38),vec3(1.0,.82,.38),uHorF*.75);
outgoingLight+=sssTint*(backScatter*0.11+rimScatter*0.08)*sssWeight;
}
}
#include <opaque_fragment>`
        );
    }
    applyDissolveToShader(shader);
  };
  mat.customProgramCacheKey = () => fullKey;
  return mat;
}

export function grassWindy(
  mat: THREE.MeshStandardMaterial,
  cacheKey = 'wind_grass'
): THREE.MeshStandardMaterial {
  windy(mat, cacheKey, {
    heightScale: 0.34,
    swayScale: 1.35,
    flutterScale: 0.8,
    rainDroop: 1.3,
    // Raise root lock to 15% so the bottom of each blade stays anchored to ground.
    trunkBase: 0.15,
    wakeScale: 0.28,
    foliageSss: true,
  });
  // Chain a second compile hook that adds a stronger winter-to-straw colour
  // shift for grasses specifically. The base windy() SSS tint already does a
  // subtle morph; this one drives a visible yellowing without touching other
  // foliage types.
  const baseCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    baseCompile(shader, renderer);
    // uSeasonF is already bound by windy(); extend color_fragment to also
    // lerp toward a dry straw tone in winter (uSeasonF near 0).
    shader.fragmentShader = shader.fragmentShader.replace('// grass_dry_season_hook', '');
    // Replace the existing season morph line with a stronger grass-specific one.
    shader.fragmentShader = shader.fragmentShader.replace(
      ' diffuseColor.rgb = clSeasonMorph(diffuseColor.rgb, 1.0);',
      `// Grass dry-season: winter blends toward a straw-gold tone.
 vec3 strawCol = vec3(0.74, 0.65, 0.28) * length(diffuseColor.rgb);
 diffuseColor.rgb = mix(strawCol, diffuseColor.rgb, 0.3 + uSeasonF * 0.7);
 diffuseColor.rgb = clSeasonMorph(diffuseColor.rgb, 0.5);`
    );
  };
  mat.customProgramCacheKey = () => `${cacheKey}_v2_grass_seasonal`;
  return mat;
}

export function lights(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWT = WU.t;
    shader.uniforms.uLit = WU.lit;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
#else
vW=(modelMatrix*vec4(transformed,1.)).xyz;
#endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform float uWT,uLit;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{vec3 cc=floor(vW*2.5);vec3 hp=fract(cc*0.1031);hp+=dot(hp,hp.zyx+31.32);float hh=fract((hp.x+hp.y)*hp.z);float on=smoothstep(hh*.8,hh*.8+.2,uLit);totalEmissiveRadiance*=mix(.3,1.,on)*(.88+.12*sin(uWT*(3.+hh*5.)+hh*30.));}`
      );
    applyDissolveToShader(shader);
  };
  mat.customProgramCacheKey = () => 'lights';
  return mat;
}

export const SKY_NOISE_GLSL = `
float h(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+vec2(17.,9.);a*=.5;}return s;}
`;

/**
 * World-space rain puddles & wet sheen on roads, cobblestone aprons, and stone plazas.
 * Preserves the shared dissolve/gouache/seasonal hooks by delegating to applyDissolveToShader.
 */
export function wetPuddleShader(mat: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPuddleRain = WU.rain;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uPuddleRain;
float wpHash(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float wpNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wpHash(i),wpHash(i+vec2(1.,0.)),f.x),mix(wpHash(i+vec2(0.,1.)),wpHash(i+vec2(1.,1.)),f.x),f.y);}
float wpMask(vec2 p,float r){
  if(r<=0.02)return 0.0;
  float n1=wpNoise(p*0.72);
  float n2=wpNoise(p*1.95+vec2(5.2,3.1));
  return smoothstep(0.48,0.74,n1*0.72+n2*0.28)*smoothstep(0.02,0.55,r);
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  float pd=wpMask(vWD.xz,uPuddleRain)*step(0.08,vWD.y);
  normal=normalize(mix(normal,nonPerturbedNormal,pd*0.92));
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  float pd=wpMask(vWD.xz,uPuddleRain)*step(0.08,vWD.y);
  roughnessFactor=mix(roughnessFactor,0.035,pd*0.95);
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float pd=wpMask(vWD.xz,uPuddleRain)*step(0.08,vWD.y);
  diffuseColor.rgb*=1.0-0.34*pd;
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.90,0.96,1.08),pd*0.42);
}`
      );
    applyDissolveToShader(shader, mat);
  };
  mat.customProgramCacheKey = () => 'wet_puddle_v2';
  return mat;
}

/**
 * Adds subtle 3D tangent-space interior room parallax (recessed ceiling glow, warm back wall,
 * blind slats & depth shadow) inside facade window panes without extra geometry.
 */
export function interiorParallaxShader(
  mat: THREE.MeshStandardMaterial,
  cols: number,
  rows: number,
  /** Optional shared emissive ramp (windowLights dips it on each re-bake). */
  ramp?: { value: number }
): THREE.MeshStandardMaterial {
  const cVal = Math.max(1, Math.round(cols));
  const rVal = Math.max(1, Math.round(rows));
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWinGrid = { value: new THREE.Vector2(cVal, rVal) };
    shader.uniforms.uWinLit = WU.lit;
    shader.uniforms.uWinRamp = ramp ?? { value: 1 };
    shader.uniforms.uWinSun = WU.sun;
    shader.uniforms.uWinHor = WU.sunHor;
    shader.uniforms.uWinSky = WU.sky;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vWinUv;\nvarying vec3 vWinWorldPos;\nvarying vec3 vWinWorldNorm;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vWinUv=uv;
#ifdef USE_INSTANCING
vWinWorldPos=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
vWinWorldNorm=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal);
#else
vWinWorldPos=(modelMatrix*vec4(transformed,1.)).xyz;
vWinWorldNorm=normalize(mat3(modelMatrix)*objectNormal);
#endif`
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying vec2 vWinUv;
varying vec3 vWinWorldPos;
varying vec3 vWinWorldNorm;
uniform vec2 uWinGrid;
uniform float uWinLit;
uniform float uWinRamp;
uniform float uWinSun;
uniform float uWinHor;
uniform vec3 uWinSky;`
    );

    if (shader.fragmentShader.includes('#include <normal_fragment_maps>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec2 cUv=fract(vWinUv*uWinGrid)-0.5;
  float pMask=smoothstep(0.36,0.31,abs(cUv.x))*smoothstep(0.39,0.34,abs(cUv.y));
  normal=normalize(mix(normal,nonPerturbedNormal,pMask*0.86));
  float bx=smoothstep(0.28,0.37,abs(cUv.x))*smoothstep(0.45,0.35,abs(cUv.x))*sign(cUv.x);
  float by=smoothstep(0.31,0.40,abs(cUv.y))*smoothstep(0.47,0.38,abs(cUv.y))*sign(cUv.y);
  vec3 upA=abs(vWinWorldNorm.y)>0.92?vec3(0.,0.,1.):vec3(0.,1.,0.);
  vec3 rA=normalize(cross(upA,normalize(vWinWorldNorm)));
  vec3 uA=normalize(cross(normalize(vWinWorldNorm),rA));
  vec3 sashWorld=rA*bx+uA*by;
  normal=normalize(normal+(viewMatrix*vec4(sashWorld,0.)).xyz*0.18);
}`
      );
    }

    if (shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  vec2 cUv=fract(vWinUv*uWinGrid)-0.5;
  float pMask=smoothstep(0.36,0.31,abs(cUv.x))*smoothstep(0.39,0.34,abs(cUv.y));
  roughnessFactor=mix(roughnessFactor,0.055,pMask);
}`
      );
    }

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
{
  vec2 cellUv=fract(vWinUv*uWinGrid);
  vec2 cellIdx=floor(vWinUv*uWinGrid);
  float paneX=smoothstep(0.36,0.31,abs(cellUv.x-0.5));
  float paneY=smoothstep(0.39,0.34,abs(cellUv.y-0.5));
  float paneMask=paneX*paneY;
  if(paneMask>0.01){
    vec3 wN=normalize(vWinWorldNorm);
    vec3 upAx=abs(wN.y)>0.92?vec3(0.,0.,1.):vec3(0.,1.,0.);
    vec3 rightAx=normalize(cross(upAx,wN));
    vec3 realUp=normalize(cross(wN,rightAx));
    vec3 wView=normalize(vWinWorldPos-cameraPosition);
    vec3 tv=vec3(dot(wView,rightAx),dot(wView,realUp),dot(wView,wN));
    float roomDepth=0.28/max(0.28,abs(tv.z));
    vec2 roomUv=clamp(cellUv+tv.xy*roomDepth*vec2(-0.55,0.45),0.04,0.96);
    float ceilGlow=smoothstep(0.28,0.94,roomUv.y);
    float wallShade=0.72+0.28*smoothstep(0.05,0.45,abs(roomUv.x-0.5));
    vec3 bp3=fract(vec3(cellIdx.xyx)*0.1031);
    bp3+=dot(bp3,bp3.yzx+33.33);
    float blindPhase=fract((bp3.x+bp3.y)*bp3.z);
    float blind=mix(1.0,smoothstep(0.35,0.65,roomUv.y),step(0.55,blindPhase)*0.45);
    float depthMod=mix(1.0,(0.48+0.78*ceilGlow)*wallShade*blind,paneMask);
    diffuseColor.rgb*=mix(1.0,0.68+0.42*ceilGlow,paneMask*(1.0-uWinLit*0.5));
    totalEmissiveRadiance*=depthMod*uWinRamp;
  }
}`
    );

    if (
      shader.fragmentShader.includes('#include <opaque_fragment>') &&
      shader.fragmentShader.includes('#include <normal_fragment_begin>')
    ) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{
  vec2 cUv=fract(vWinUv*uWinGrid)-0.5;
  float pMask=smoothstep(0.36,0.31,abs(cUv.x))*smoothstep(0.39,0.34,abs(cUv.y));
  if(pMask>0.02){
    vec3 gView=normalize(vViewPosition);
    vec3 wN=normalize(vWinWorldNorm);
    vec3 wV=normalize(cameraPosition-vWinWorldPos);
    vec3 wR=reflect(-wV,wN);
    float gOne=1.0-max(dot(gView,normal),0.0);
    float g2=gOne*gOne;
    float gFr=0.04+0.96*(g2*g2);
    vec3 skyPaneRefl=mix(mix(uWinSky*1.12,vec3(1.0,0.72,0.38),uWinHor*0.72),vec3(0.22,0.52,0.88),clamp(wR.y,0.0,1.0)*uWinSun);
    float nightDim=1.0-clamp(uWinLit,0.0,1.0)*0.68;
    outgoingLight=mix(outgoingLight,skyPaneRefl,clamp(gFr*0.62*pMask*nightDim,0.0,0.65));
  }
}
#include <opaque_fragment>`
      );
    }
    applyDissolveToShader(shader, mat);
  };
  // The grid size is the uWinGrid uniform, not shader source, so every window
  // material shares one program (the per-grid key forced a new link for each
  // distinct cols x rows).
  mat.customProgramCacheKey = () => 'win_parallax_v3';
  return mat;
}
