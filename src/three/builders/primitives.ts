import { getCachedGeometry, storeCachedGeometry } from '../geometryCache.ts';
import { drainSteps } from './buildSteps.ts';
import { groundHits } from '../groundRaycast.ts';
import * as THREE from 'three';
import { roundedTemplate } from './roundedTemplate';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  cascadeize,
  getBrushedRoughnessTexture,
  getCanvasBumpTexture,
  getCanvasNormalTexture,
  getPlasterBumpTexture,
  getPlasterNormalTexture,
  getRoofBumpTexture,
  getRoofNormalTexture,
  getSoftTexture,
  getSurfaceRoughnessTexture,
  getStoneBumpTexture,
  getStoneNormalTexture,
  getWoodBumpTexture,
  getWoodNormalTexture,
  grassWindy,
  interiorParallaxShader,
  lights,
  normalMapsActive,
  getBrushedNormalTexture,
  prepareCanvasTexture,
  waterize,
  type WaterFlow,
  wetPuddleShader,
  windy,
  WU,
} from '../shaders';
import { createWindowFacade } from '../windowLights';
import { conditionSurfaceHex } from '../../lib/albedoAudit';
import { getSeasonMonth, isSpeciesBlooming } from '../../lib/season';
import { rockBeddingTone } from '../rockSurface';
import { buildQuadruped } from './quadruped';
import {
  buildHeroDassie,
  buildHeroElephant,
  buildHeroFlamingo,
  buildHeroHippo,
  buildHeroPenguin,
  buildHeroSeabird,
  buildHeroSugarbird,
  buildHeroVulture,
  buildHeroWhale,
} from './heroAnimals';
import { createDetailedVehicle } from './roadKit';
import { markGrounded } from './grounding';

export interface SwayItem {
  o: THREE.Object3D;
  ph: number;
  a: number;
  sp: number;
}

export interface WetMaterialEntry {
  mat: THREE.MeshPhysicalMaterial;
  dryColor: THREE.Color;
  wetColor: THREE.Color;
  rDry: number;
  rWet: number;
}

export type SurfaceKind = 'stone' | 'plaster' | 'roof' | 'canvas' | 'wood';

const heightTextureByKind: Record<SurfaceKind, () => THREE.CanvasTexture> = {
  stone: getStoneBumpTexture,
  plaster: getPlasterBumpTexture,
  roof: getRoofBumpTexture,
  canvas: getCanvasBumpTexture,
  wood: getWoodBumpTexture,
};

const normalTextureByKind: Record<SurfaceKind, () => THREE.CanvasTexture | null> = {
  stone: getStoneNormalTexture,
  plaster: getPlasterNormalTexture,
  roof: getRoofNormalTexture,
  canvas: getCanvasNormalTexture,
  wood: getWoodNormalTexture,
};

/**
 * Shared surface-detail parameters for every procedural material. The height
 * map is always supplied as a fallback; when normal maps are enabled the
 * renderer prefers them automatically (Three's normal/bump chunks are an
 * either/or), so the same call sites work on software GL and full hardware.
 */
export function surfaceDetail(
  kind: SurfaceKind,
  bumpScale: number
): Pick<
  THREE.MeshStandardMaterialParameters,
  'bumpMap' | 'bumpScale' | 'normalMap' | 'normalScale' | 'roughnessMap'
> {
  const detail: Pick<
    THREE.MeshStandardMaterialParameters,
    'bumpMap' | 'bumpScale' | 'normalMap' | 'normalScale' | 'roughnessMap'
  > = {
    bumpMap: heightTextureByKind[kind](),
    bumpScale,
    // Works alongside normalMap on hardware and keeps the height-map fallback
    // useful on software GL — Three only treats bump/normal as exclusive.
    roughnessMap: getSurfaceRoughnessTexture(kind),
  };
  const normalMap = normalMapsActive() ? normalTextureByKind[kind]() : null;
  if (normalMap) {
    const s = THREE.MathUtils.clamp(bumpScale * 20, 0.2, 1.15);
    detail.normalMap = normalMap;
    detail.normalScale = new THREE.Vector2(s, s);
  }
  return detail;
}

export interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

export const glowMaterials: THREE.MeshStandardMaterial[] = [];
export const swayItems: SwayItem[] = [];
export const wetMaterials: WetMaterialEntry[] = [];

const matCache: Record<string, THREE.MeshStandardMaterial> = {};
const foliageCache: Record<string, THREE.MeshStandardMaterial> = {};
const geoCache: Record<string, THREE.BufferGeometry> = {};
const wetMatCache = new Map<string, WetMaterialEntry>();
const glowMatCache = new Map<string, THREE.MeshStandardMaterial>();
const scatterMatCache = new Map<string, WetMaterialEntry>();
const scatterColorCache = new Map<string, THREE.Color[]>();
let grassMatShared: THREE.MeshStandardMaterial | null = null;

function cacheMat(key: string, mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.userData.sharedResource = true;
  matCache[key] = mat;
  return mat;
}

function cacheGeo<T extends THREE.BufferGeometry>(key: string, geo: T): T {
  geo.userData.sharedResource = true;
  geoCache[key] = geo;
  return geo;
}

const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpColor = new THREE.Color();
const contractScratch = new THREE.Color();

/**
 * Master switch for the shared albedo-contract pass. Set to false to restore
 * authored surface colours verbatim. Only colours outside the contract change:
 * ordinary surfaces are pulled down to the 0.75 sRGB ceiling, deliberate
 * physical whites stay in the 0.80-0.88 window, and everything else is intact.
 */
export const ENFORCE_ALBEDO_CONTRACT = true;

/**
 * IBL response for rough diffuse surfaces. The brief asks for a low value on
 * stone/plaster and a high one on glass/metal so reflections read as a sky
 * rather than a flat wash. This is a uniform only — it adds no shader program.
 */
export const ROUGH_SURFACE_ENV_INTENSITY = 0.35;

/**
 * Shared colour conditioning for the surface presets below. Returns a stable
 * `#rrggbb` string so the existing material cache keys stay correct.
 */
export function conditionSurfaceColour(c: THREE.ColorRepresentation): THREE.ColorRepresentation {
  if (!ENFORCE_ALBEDO_CONTRACT) return c;
  contractScratch.set(c);
  return conditionSurfaceHex(`#${contractScratch.getHexString()}`);
}

let lastWetRain = -1;

export function resetSceneDynamicLists(ringMat: THREE.MeshStandardMaterial): void {
  glowMaterials.length = 0;
  glowMaterials.push(ringMat);
  swayItems.length = 0;
  wetMaterials.length = 0;
  lastWetRain = -1;
}

export function updateWetSurfaces(rain: number): void {
  const w = Math.max(0, Math.min(1, rain));
  if (Math.abs(w - lastWetRain) < 0.002) return;
  lastWetRain = w;
  const wetFactor = w * w * (3 - 2 * w);
  for (let i = 0; i < wetMaterials.length; i++) {
    const entry = wetMaterials[i];
    entry.mat.roughness = entry.rDry + (entry.rWet - entry.rDry) * wetFactor;
    entry.mat.color.copy(entry.dryColor).lerp(entry.wetColor, wetFactor * 0.55);
    entry.mat.envMapIntensity = 0.45 + wetFactor * 0.85;
    entry.mat.clearcoat = 0.02 + wetFactor * 0.83;
    entry.mat.clearcoatRoughness = 0.24 - wetFactor * 0.18;
  }
}

let roofDirtCache: THREE.CanvasTexture | null = null;

/**
 * Procedural roof-face map: flat base tone plus a mix of dark grime and pale
 * dust splatter with faint vertical streaks. Reused at 0.8 opacity by
 * MRoof({ dirty: true }) so repeated landmarks share one variation-rich map.
 */
export function getRoofDirtMap(): THREE.CanvasTexture {
  if (roofDirtCache) return roofDirtCache;
  const size = 192;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  // Strength is baked in: there is no mapIntensity on materials in this
  // Three version, so the map colors carry the dirt modulation directly.
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = '#5c4332';
  ctx.fillRect(0, 0, size, size);
  // Splatter patches: darker grime and lighter airborne dust.
  ctx.globalAlpha = 0.62;
  for (let i = 0; i < 420; i++) {
    const r = (Math.random() * 3 + 1.2) * Math.max(size / 24, 1.5);
    const x = Math.random() * size + r;
    const y = Math.random() * size + r;
    ctx.fillStyle = Math.random() < 0.45 ? '#322618' : '#f1e5ca';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Faint streaks where roof courses run diagonally.
  ctx.globalAlpha = 0.1;
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * size;
    const t = Math.random();
    ctx.strokeStyle = `rgba(0,0,0,${0.05 * (0.3 + 0.7 * t)})`;
    ctx.lineWidth = Math.random() < 0.5 ? 1 : 2;
    ctx.beginPath();
    ctx.moveTo(x, -size * Math.random() * 0.6);
    ctx.lineTo(x + size * Math.random() * 0.3, size + size * Math.random() * 0.4);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = prepareCanvasTexture(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  roofDirtCache = tex;
  return tex;
}

export function MRoof(
  c: THREE.ColorRepresentation,
  r = 0.8,
  bumpScale = 0.032,
  opts?: { dirty?: boolean }
): THREE.MeshStandardMaterial {
  const surface = conditionSurfaceColour(c);
  const colHex = tmpColor.set(surface).getHexString();
  const key = `roof_${colHex}_${r.toFixed(2)}_${bumpScale.toFixed(3)}${opts?.dirty ? '_d' : ''}`;
  if (matCache[key]) return matCache[key];
  // Thin gloss on the roof ridge so it separates from the dark thatch below.
  const mat = new THREE.MeshPhysicalMaterial({
    color: surface,
    roughness: r,
    metalness: 0.03,
    envMapIntensity: ROUGH_SURFACE_ENV_INTENSITY,
    clearcoat: 0.1,
    clearcoatRoughness: 0.35,
    ...surfaceDetail('roof', bumpScale),
  });
  if (opts?.dirty) mat.map = getRoofDirtMap();
  return cacheMat(key, mat);
}

export function MSteel(
  c: THREE.ColorRepresentation,
  r = 0.74,
  m = 0.9
): THREE.MeshStandardMaterial {
  const colHex = tmpColor.set(c).getHexString();
  const key = `steel_${colHex}_${r.toFixed(2)}_${m.toFixed(2)}`;
  if (matCache[key]) return matCache[key];
  // Anisotropic brushed metal with crisp physical reflections & fine normal grain.
  const mat = new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: r,
    metalness: m,
    anisotropy: 0.62,
    envMapIntensity: 1.65,
    roughnessMap: getBrushedRoughnessTexture(),
    normalMap: getBrushedNormalTexture(),
    normalScale: new THREE.Vector2(1.25, 1.25),
  });
  return cacheMat(key, mat);
}

export function MCanvas(
  c: THREE.ColorRepresentation,
  r = 0.88,
  bumpScale = 0.022
): THREE.MeshStandardMaterial {
  const surface = conditionSurfaceColour(c);
  const colHex = tmpColor.set(surface).getHexString();
  const key = `canvas_${colHex}_${r.toFixed(2)}_${bumpScale.toFixed(3)}`;
  if (matCache[key]) return matCache[key];
  const mat = new THREE.MeshStandardMaterial({
    color: surface,
    roughness: r,
    metalness: 0,
    envMapIntensity: ROUGH_SURFACE_ENV_INTENSITY,
    ...surfaceDetail('canvas', bumpScale),
  });
  return cacheMat(key, mat);
}

export function MGlass(
  c: THREE.ColorRepresentation,
  opacity = 0.62,
  r = 0.055,
  m = 0.42
): THREE.MeshPhysicalMaterial {
  const colHex = tmpColor.set(c).getHexString();
  const key = `glass_${colHex}_${opacity.toFixed(2)}_${r.toFixed(2)}_${m.toFixed(2)}`;
  if (matCache[key]) return matCache[key] as THREE.MeshPhysicalMaterial;
  const isTranslucent = opacity < 0.99;
  // Tint the body darker than the emissive/lit layers so glass reads as a
  // shaded void rather than a pale sheet in the miniature lighting.
  const bodyColor = new THREE.Color(c).multiplyScalar(0.72);
  // Keep architectural glass free of `transmission > 0`: even a single tiny
  // transmissive mesh forces Three.js to re-render the entire opaque scene into
  // a full-resolution mipmapped target every frame, doubling draw calls and
  // triangles on 14+ landmarks. Crisp clearcoat + Fresnel reflectivity keeps
  // the miniature glazing look sharper at half the GPU cost.
  const mat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    roughness: Math.min(r, 0.08),
    metalness: m,
    envMapIntensity: 1.85,
    transparent: isTranslucent,
    opacity: isTranslucent ? opacity : 1,
    depthWrite: !isTranslucent,
    ior: 1.52,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });
  return cacheMat(key, mat) as THREE.MeshPhysicalMaterial;
}

const litWindowCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Procedural facade with varied lit windows. One CanvasTexture pair and one
 * material regardless of window count, so it costs a single draw call and
 * plugs into the existing night/emissive update system.
 */
export function litWindowMaterial(opts: {
  wall: THREE.ColorRepresentation;
  lit?: THREE.ColorRepresentation;
  dark?: THREE.ColorRepresentation;
  cols?: number;
  rows?: number;
  seed?: number;
  chance?: number;
  intensity?: number;
}): THREE.MeshStandardMaterial {
  const cols = Math.max(1, Math.round(opts.cols ?? 12));
  const rows = Math.max(1, Math.round(opts.rows ?? 24));
  const chance = Math.max(0, Math.min(1, opts.chance ?? 0.55));
  const intensity = opts.intensity ?? 0.18;
  const wall = tmpColor.set(opts.wall).getHexString();
  const lit = tmpColor.set(opts.lit ?? '#ffd582').getHexString();
  const dark = tmpColor.set(opts.dark ?? '#202630').getHexString();
  const key = `${wall}_${lit}_${dark}_${cols}x${rows}_${opts.seed ?? 0}_${chance}_${intensity}`;
  const cached = litWindowCache.get(key);
  if (cached) {
    if (!glowMaterials.includes(cached)) glowMaterials.push(cached);
    return cached;
  }

  // The facade itself is procedural and time-driven: windowLights re-bakes the
  // emissive map as the hour advances, so which rooms are lit changes through
  // the day instead of being frozen at build time.
  const facade = createWindowFacade({
    wall: `#${wall}`,
    lit: `#${lit}`,
    dark: `#${dark}`,
    cols,
    rows,
    seed: opts.seed ?? 0,
    chance,
  });
  const mat = new THREE.MeshStandardMaterial({
    map: facade.map,
    emissive: '#ffffff',
    emissiveMap: facade.emissiveMap,
    emissiveIntensity: intensity,
    roughness: 0.54,
    metalness: 0.14,
    envMapIntensity: 1.4,
    ...surfaceDetail('plaster', 0.012),
    side: THREE.DoubleSide,
  });
  mat.userData.sharedResource = true;
  // Lit window glow is gated on the solar clock, not on the generic night lift.
  mat.userData.windowLit = true;
  interiorParallaxShader(mat, cols, rows, facade.ramp);
  litWindowCache.set(key, mat);
  glowMaterials.push(mat);
  return mat;
}

/**
 * Shared pool of single-pane glazing variants for ordinary recessed facade
 * windows. Each window picks a variant from its position, which scatters the
 * lit/dark state without a material per pane.
 */
export const PANE_VARIANTS = 6;

const paneMaterialCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Recessed single-pane window glazing on the same time-of-day schedule as the
 * tower facades: the emissive map is re-baked with the hour, so an ordinary
 * facade window switches on and off through the evening like a lit tower pane.
 */
export function windowPaneMaterial(
  variant: number,
  dark: THREE.ColorRepresentation = '#10242f',
  lit: THREE.ColorRepresentation = '#ffd390'
): THREE.MeshStandardMaterial {
  const v = Math.abs(Math.round(variant)) % PANE_VARIANTS;
  const darkHex = tmpColor.set(dark).getHexString();
  const litHex = tmpColor.set(lit).getHexString();
  const key = `pane_${v}_${darkHex}_${litHex}`;
  const cached = paneMaterialCache.get(key);
  if (cached) {
    if (!glowMaterials.includes(cached)) glowMaterials.push(cached);
    return cached;
  }
  const facade = createWindowFacade({
    wall: '#181c22',
    lit: `#${litHex}`,
    dark: `#${darkHex}`,
    cols: 1,
    rows: 1,
    seed: 4001 + v,
    chance: 0.45,
  });
  const mat = new THREE.MeshPhysicalMaterial({
    map: facade.map,
    emissive: '#ffffff',
    emissiveMap: facade.emissiveMap,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.22,
    ior: 1.52,
    reflectivity: 0.92,
    clearcoat: 0.92,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.85,
  });
  // Softer than a full tower facade: a single pane should read as a warm room,
  // not a beacon competing with the streetlamps.
  mat.userData.i = 0.52;
  mat.userData.sharedResource = true;
  mat.userData.windowLit = true;
  interiorParallaxShader(mat, 1, 1, facade.ramp);
  paneMaterialCache.set(key, mat);
  glowMaterials.push(mat);
  return mat;
}

/**
 * Moderate saturation lift applied to the man-made colours of the dioramas.
 * Hue and lightness are preserved, and achromatic tones (clouds, white paint)
 * are left alone, so the "miniature tabletop" palette gains colour without
 * turning rock, sand or foliage into neon. Natural-surface factories tag their
 * materials with `naturalSurface` and are skipped by `boostBuiltVibrancy`.
 */
const VIBRANT_SATURATION = 1.25;
const VIBRANT_MIN_SATURATION = 0.04;
const VIBRANT_MAX_SATURATION = 0.92;
const vibrantHsl = { h: 0, s: 0, l: 0 };

function liftSaturation(color: THREE.Color): void {
  color.getHSL(vibrantHsl);
  if (vibrantHsl.s <= VIBRANT_MIN_SATURATION || vibrantHsl.s >= VIBRANT_MAX_SATURATION) return;
  color.setHSL(
    vibrantHsl.h,
    Math.min(VIBRANT_MAX_SATURATION, vibrantHsl.s * VIBRANT_SATURATION),
    vibrantHsl.l
  );
}

/**
 * Lift the saturation of every built (non-natural, non-vertex-coloured)
 * material in a landmark group. Guarded per material so the shared material
 * cache is only boosted once no matter how many landmarks are built.
 */
export function boostBuiltVibrancy(root: THREE.Object3D): void {
  root.traverse((object) => {
    const material = (object as THREE.Mesh).material;
    if (!material) return;
    const materials = Array.isArray(material) ? material : [material];
    for (const entry of materials) {
      const mat = entry as THREE.MeshStandardMaterial;
      if (!mat || mat.userData.naturalSurface || mat.userData.vibrancyApplied || mat.vertexColors) {
        continue;
      }
      mat.userData.vibrancyApplied = true;
      if (mat.color) liftSaturation(mat.color);
      if (mat.emissive) liftSaturation(mat.emissive);
    }
  });
}

export function MPatina(c: THREE.ColorRepresentation): THREE.MeshStandardMaterial {
  const surface = conditionSurfaceColour(c);
  const colHex = tmpColor.set(surface).getHexString();
  const key = `patina_${colHex}`;
  if (matCache[key]) return matCache[key];
  const mat = new THREE.MeshPhysicalMaterial({
    color: surface,
    roughness: 0.46,
    metalness: 0.56,
    clearcoat: 0.18,
    clearcoatRoughness: 0.3,
    envMapIntensity: 1.48,
    ...surfaceDetail('stone', 0.015),
  });
  return cacheMat(key, mat);
}

export function M(
  c: THREE.ColorRepresentation,
  r = 0.7,
  m = 0,
  side: THREE.Side = THREE.FrontSide
): THREE.MeshStandardMaterial {
  const colHex = tmpColor.set(c).getHexString();
  const key = `m_${colHex}_${r.toFixed(2)}_${m.toFixed(2)}_${side}`;
  if (matCache[key]) return matCache[key];
  const envMapIntensity = m > 0.4 ? 1.55 : r < 0.35 ? 1.15 : 0.45;
  const mat = new THREE.MeshStandardMaterial({
    color: c,
    roughness: r,
    metalness: m,
    envMapIntensity,
    side,
  });
  const finalMat = r <= 0.16 && m >= 0.1 ? waterize(mat) : mat;
  return cacheMat(key, finalMat);
}

export function MStone(
  c: THREE.ColorRepresentation,
  r = 0.9,
  bumpScale = 0.045,
  m = 0.02,
  side: THREE.Side = THREE.FrontSide
): THREE.MeshStandardMaterial {
  const surface = conditionSurfaceColour(c);
  const colHex = tmpColor.set(surface).getHexString();
  const key = `stone_${colHex}_${r.toFixed(2)}_${bumpScale.toFixed(3)}_${m.toFixed(2)}_${side}`;
  if (matCache[key]) return matCache[key];
  const mat = new THREE.MeshStandardMaterial({
    color: surface,
    roughness: r,
    metalness: m,
    envMapIntensity: ROUGH_SURFACE_ENV_INTENSITY,
    side,
    ...surfaceDetail('stone', bumpScale),
  });
  mat.userData.naturalSurface = true;
  return cacheMat(key, mat);
}

export function MPlaster(
  c: THREE.ColorRepresentation,
  r = 0.75,
  bumpScale = 0.02,
  m = 0.02,
  side: THREE.Side = THREE.FrontSide
): THREE.MeshStandardMaterial {
  const surface = conditionSurfaceColour(c);
  const colHex = tmpColor.set(surface).getHexString();
  const key = `plaster_${colHex}_${r.toFixed(2)}_${bumpScale.toFixed(3)}_${m.toFixed(2)}_${side}`;
  if (matCache[key]) return matCache[key];
  const mat = new THREE.MeshStandardMaterial({
    color: surface,
    roughness: r,
    metalness: m,
    envMapIntensity: ROUGH_SURFACE_ENV_INTENSITY,
    side,
    ...surfaceDetail('plaster', bumpScale),
  });
  return cacheMat(key, mat);
}

export function MWood(
  c: THREE.ColorRepresentation,
  r = 0.84,
  bumpScale = 0.03
): THREE.MeshStandardMaterial {
  const surface = conditionSurfaceColour(c);
  const colHex = tmpColor.set(surface).getHexString();
  const key = `wood_${colHex}_${r.toFixed(2)}_${bumpScale.toFixed(3)}`;
  if (matCache[key]) return matCache[key];
  const mat = new THREE.MeshStandardMaterial({
    color: surface,
    roughness: r,
    metalness: 0.0,
    envMapIntensity: ROUGH_SURFACE_ENV_INTENSITY,
    ...surfaceDetail('wood', bumpScale),
  });
  return cacheMat(key, mat);
}

/**
 * Natural organic bark & thatch material (tagged naturalSurface=true so
 * boostBuiltVibrancy leaves matte ash-grey bark and dried thatch un-saturated).
 */
export function MBark(
  c: THREE.ColorRepresentation,
  r = 0.9,
  bumpScale = 0.036
): THREE.MeshStandardMaterial {
  const surface = conditionSurfaceColour(c);
  const colHex = tmpColor.set(surface).getHexString();
  const key = `bark_${colHex}_${r.toFixed(2)}_${bumpScale.toFixed(3)}`;
  if (matCache[key]) return matCache[key];
  // MeshPhysicalMaterial extends Standard, so the return type is still
  // compatible. Anisotropy adds a subtle sheen along the wood grain / thatch
  // fibres without changing the roughness or bump map setup.
  const mat = new THREE.MeshPhysicalMaterial({
    color: surface,
    roughness: r,
    metalness: 0.0,
    envMapIntensity: ROUGH_SURFACE_ENV_INTENSITY,
    anisotropy: 0.55,
    anisotropyRotation: Math.PI / 4,
    ...surfaceDetail('wood', bumpScale),
  });
  mat.userData.naturalSurface = true;
  return cacheMat(key, mat);
}

export function MT(
  c: THREE.ColorRepresentation,
  opacity = 0.6,
  r = 0.15,
  m = 0.35,
  doubleSide = true
): THREE.MeshStandardMaterial {
  const colHex = tmpColor.set(c).getHexString();
  const key = `mt_${colHex}_${opacity.toFixed(2)}_${r.toFixed(2)}_${m.toFixed(2)}_${doubleSide ? 1 : 0}`;
  if (matCache[key]) return matCache[key];
  const mat = new THREE.MeshStandardMaterial({
    color: c,
    transparent: true,
    opacity,
    roughness: r,
    metalness: m,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: opacity >= 0.85,
    // A transparent DoubleSide material is otherwise compiled twice (BackSide and
    // FrontSide programs) by three's compile(); thin panels only need one pass.
    forceSinglePass: true,
  });
  return cacheMat(key, mat);
}

export function MWater(
  c: THREE.ColorRepresentation = '#1a7598',
  r = 0.1,
  m = 0.25,
  opacity = 1,
  flow?: WaterFlow
): THREE.MeshStandardMaterial {
  const colHex = tmpColor.set(c).getHexString();
  const rawX = flow?.x ?? 0;
  const rawZ = flow?.z ?? 0;
  const len = Math.hypot(rawX, rawZ);
  const fx = len > 1e-5 ? (rawX / len).toFixed(3) : '0.000';
  const fz = len > 1e-5 ? (rawZ / len).toFixed(3) : '0.000';
  const fs = Math.max(0, flow?.speed ?? 1).toFixed(3);
  const key = `wat_${colHex}_${r.toFixed(2)}_${m.toFixed(2)}_${opacity.toFixed(2)}_${fx}_${fz}_${fs}`;
  if (matCache[key]) return matCache[key];
  const mat = new THREE.MeshStandardMaterial({
    color: c,
    roughness: r,
    metalness: m,
    envMapIntensity: 1.6,
    transparent: opacity < 1,
    opacity,
  });
  mat.userData.naturalSurface = true;
  waterize(mat, flow);
  return cacheMat(key, mat);
}

export function MCascade(
  c: THREE.ColorRepresentation = '#d9f4ff',
  opacity = 0.88
): THREE.MeshStandardMaterial {
  const colHex = tmpColor.set(c).getHexString();
  const key = `casc_${colHex}_${opacity.toFixed(2)}`;
  if (matCache[key]) return matCache[key];
  const mat = new THREE.MeshStandardMaterial({
    color: c,
    roughness: 0.22,
    metalness: 0.05,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    // Avoid the second (BackSide) program three compiles for transparent
    // DoubleSide materials: a falling veil needs one pass.
    forceSinglePass: true,
  });
  mat.userData.naturalSurface = true;
  cascadeize(mat);
  return cacheMat(key, mat);
}

export function MWet(
  c: THREE.ColorRepresentation,
  rDry = 0.84,
  rWet = 0.16,
  m = 0.05,
  tex: 'stone' | 'plaster' | 'plain' = 'stone'
): THREE.MeshPhysicalMaterial {
  const colHex = tmpColor.set(c).getHexString();
  const key = `wet_${colHex}_${rDry.toFixed(2)}_${rWet.toFixed(2)}_${m.toFixed(2)}_${tex}`;
  const cached = wetMatCache.get(key);
  if (cached) {
    if (!wetMaterials.includes(cached)) wetMaterials.push(cached);
    return cached.mat;
  }
  const dryColor = new THREE.Color(c);
  const wetColor = dryColor.clone().multiplyScalar(0.72);
  const mat = new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: rDry,
    metalness: m,
    // Keep clearcoat non-zero at compile time so rain only has to animate the
    // value below, never trigger a shader recompile mid-weather transition.
    clearcoat: 0.02,
    clearcoatRoughness: 0.24,
    ...(tex !== 'plain' ? surfaceDetail(tex, tex === 'stone' ? 0.022 : 0.01) : {}),
  });
  mat.userData.sharedResource = true;
  mat.userData.naturalSurface = true;
  mat.userData.puddleWet = true;
  wetPuddleShader(mat);
  const entry: WetMaterialEntry = { mat, dryColor, wetColor, rDry, rWet };
  wetMatCache.set(key, entry);
  wetMaterials.push(entry);
  return mat;
}

export function G(c: THREE.ColorRepresentation, intensity = 1): THREE.MeshStandardMaterial {
  const colHex = tmpColor.set(c).getHexString();
  const key = `glow_${colHex}_${intensity.toFixed(2)}`;
  const cached = glowMatCache.get(key);
  if (cached) {
    if (!glowMaterials.includes(cached)) glowMaterials.push(cached);
    return cached;
  }
  // Darker glazing body with the same emissive core: the lamp still glows, but
  // the unlit glass no longer blows out to a flat saturated highlight.
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(c).multiplyScalar(0.78),
    emissive: c,
    emissiveIntensity: 0.15,
    roughness: 0.24,
    metalness: 0.14,
    envMapIntensity: 1.6,
  });
  mat.userData.i = intensity;
  mat.userData.sharedResource = true;
  lights(mat);
  glowMatCache.set(key, mat);
  glowMaterials.push(mat);
  return mat;
}

export function Mc(c: string): THREE.MeshStandardMaterial {
  if (foliageCache[c]) return foliageCache[c];
  const mat = windy(
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, metalness: 0.02 }),
    'wind_mc',
    {
      foliageSss: true,
    }
  );
  mat.userData.sharedResource = true;
  mat.userData.naturalSurface = true;
  foliageCache[c] = mat;
  return mat;
}

export function add<T extends THREE.BufferGeometry, U extends THREE.Material>(
  g: THREE.Object3D,
  geo: T,
  mat: U,
  x = 0,
  y = 0,
  z = 0
): THREE.Mesh<T, U> {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}

/**
 * Collapse a group's plain-coloured child meshes into one mesh per material.
 * Lets builders add fine architectural detail without paying a draw call per part.
 */
function mergeBucketGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  let allIndexed = true;
  let totalVerts = 0;
  let hasUint32 = false;
  for (let i = 0; i < geos.length; i++) {
    const geo = geos[i];
    if (!geo.index) {
      allIndexed = false;
    } else if (geo.index.array instanceof Uint32Array) {
      hasUint32 = true;
    }
    totalVerts += geo.attributes.position.count;
  }
  const normalized: THREE.BufferGeometry[] = [];
  if (allIndexed) {
    const promote32 = hasUint32 || totalVerts > 65535;
    for (let i = 0; i < geos.length; i++) {
      const geo = geos[i];
      if (promote32 && geo.index && !(geo.index.array instanceof Uint32Array)) {
        geo.setIndex(new THREE.BufferAttribute(new Uint32Array(geo.index.array), 1));
      }
      normalized.push(geo);
    }
  } else {
    for (let i = 0; i < geos.length; i++) {
      const geo = geos[i];
      if (geo.index) {
        const nonIdx = geo.toNonIndexed();
        geo.dispose();
        normalized.push(nonIdx);
      } else {
        normalized.push(geo);
      }
    }
  }
  const commonAttrs = new Set(Object.keys(normalized[0].attributes));
  for (let i = 1; i < normalized.length; i++) {
    const keys = normalized[i].attributes;
    for (const name of [...commonAttrs]) {
      if (!keys[name]) commonAttrs.delete(name);
    }
  }
  for (const geo of normalized) {
    for (const name of Object.keys(geo.attributes)) {
      if (!commonAttrs.has(name)) geo.deleteAttribute(name);
    }
  }
  const merged = mergeGeometries(normalized, false);
  for (const geo of normalized) geo.dispose();
  return merged;
}

export function mergeByMaterial(g: THREE.Group, roundedBoxSegments?: number): THREE.Group {
  return drainSteps(mergeByMaterialSteps(g, roundedBoxSegments));
}

export function* mergeByMaterialSteps(g: THREE.Group, roundedBoxSegments?: number) {
  g.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  for (const child of [...g.children]) {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) continue;
    const mat = child.material as THREE.Material & { vertexColors?: boolean };
    if (mat.vertexColors) continue;
    const list = buckets.get(mat) ?? [];
    list.push(child);
    buckets.set(mat, list);
  }
  for (const [mat, meshes] of buckets) {
    if (meshes.length < 2) continue;
    const stdMat = mat as THREE.MeshStandardMaterial;
    const usesMaps = Boolean(
      stdMat.map || stdMat.bumpMap || stdMat.roughnessMap || stdMat.normalMap || stdMat.emissiveMap
    );
    const geos: THREE.BufferGeometry[] = [];
    for (const m of meshes) {
      const src = m.geometry;
      const rbParams = src.userData?.roundedBoxParams as
        | { width: number; height: number; depth: number; radius: number }
        | undefined;
      const params =
        rbParams ??
        (
          src as THREE.BufferGeometry & {
            parameters?: { width?: number; height?: number; depth?: number; radius?: number };
          }
        ).parameters;
      let geo: THREE.BufferGeometry;
      if (
        roundedBoxSegments !== undefined &&
        (src.type === 'RoundedBoxGeometry' || rbParams !== undefined) &&
        params?.width !== undefined &&
        params.height !== undefined &&
        params.depth !== undefined
      ) {
        // Reuse the welded template. A subclass clone runs the procedural
        // constructor again before overwriting all its attributes.
        geo = new THREE.BufferGeometry().copy(
          CB(params.width, params.height, params.depth, params.radius, roundedBoxSegments)
        );
      } else {
        geo = new THREE.BufferGeometry().copy(src);
      }
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (usesMaps && !geo.attributes.uv) {
        const count = geo.attributes.position.count;
        const pos = geo.attributes.position;
        const uvArr = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) {
          uvArr[i * 2] = pos.getX(i) * 2.0 + pos.getZ(i) * 0.5;
          uvArr[i * 2 + 1] = pos.getY(i) * 2.0 + pos.getZ(i) * 0.5;
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      } else if (!usesMaps) {
        geo.deleteAttribute('uv');
      }
      geo.deleteAttribute('uv1');
      geo.deleteAttribute('uv2');
      m.updateMatrix();
      geo.applyMatrix4(m.matrix);
      geos.push(geo);
      if ((geos.length & 15) === 0) yield;
    }
    const merged = mergeBucketGeometries(geos);
    if (!merged) continue;
    meshes.forEach((m) => m.removeFromParent());
    merged.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.matrixAutoUpdate = false;
    g.add(mergedMesh);
    yield;
  }
  return g;
}

/**
 * Merge plain meshes from nested groups into the supplied group's local space.
 * Useful for repeated assemblies whose parts have already been grouped by instance.
 */
export function mergeDescendantMeshesByMaterial(root: THREE.Group): THREE.Group {
  root.updateMatrixWorld(true);
  const inverseRoot = root.matrixWorld.clone().invert();
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) return;
    const mat = child.material as THREE.Material & { vertexColors?: boolean };
    if (mat.vertexColors) return;
    const list = buckets.get(mat) ?? [];
    list.push(child);
    buckets.set(mat, list);
  });

  const relMatrix = new THREE.Matrix4();
  buckets.forEach((meshes, mat) => {
    if (meshes.length < 2) return;
    const stdMat = mat as THREE.MeshStandardMaterial;
    const usesMaps = Boolean(
      stdMat.map || stdMat.bumpMap || stdMat.roughnessMap || stdMat.normalMap || stdMat.emissiveMap
    );
    const geos: THREE.BufferGeometry[] = [];
    for (const mesh of meshes) {
      const src = mesh.geometry;
      const geo = new THREE.BufferGeometry().copy(src);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (usesMaps && !geo.attributes.uv) {
        const count = geo.attributes.position.count;
        const pos = geo.attributes.position;
        const uvArr = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) {
          uvArr[i * 2] = pos.getX(i) * 2.0 + pos.getZ(i) * 0.5;
          uvArr[i * 2 + 1] = pos.getY(i) * 2.0 + pos.getZ(i) * 0.5;
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      } else if (!usesMaps) {
        geo.deleteAttribute('uv');
      }
      geo.deleteAttribute('uv1');
      geo.deleteAttribute('uv2');
      relMatrix.copy(inverseRoot).multiply(mesh.matrixWorld);
      geo.applyMatrix4(relMatrix);
      geos.push(geo);
    }
    const merged = mergeBucketGeometries(geos);
    if (!merged) return;
    meshes.forEach((mesh) => mesh.removeFromParent());
    merged.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.matrixAutoUpdate = false;
    root.add(mergedMesh);
  });
  return root;
}

export const B = (w: number, h: number, d: number): THREE.BoxGeometry => {
  const key = `b_${w.toFixed(4)}_${h.toFixed(4)}_${d.toFixed(4)}`;
  const cached = geoCache[key];
  if (cached) return cached as THREE.BoxGeometry;
  return cacheGeo(key, new THREE.BoxGeometry(w, h, d));
};

export function CB(w: number, h: number, d: number, r = 0.04, segs?: number): THREE.BufferGeometry {
  const cr = Math.min(r, Math.min(w, h, d) * 0.42);
  // A 7x7x7 subdivided box costs 588 triangles however small the bevel is.
  // Only silhouette-sized parts resolve three segments; tiny fittings get 1-2.
  // An explicit `segs` from the caller is always honoured exactly.
  const maxDim = Math.max(w, h, d);
  const effective = segs ?? (maxDim < 0.3 ? 1 : maxDim < 1.5 ? 2 : 3);
  // Key on the effective count so the cache stays unique per geometry variant.
  const key = `cb_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${cr.toFixed(3)}_${effective}`;
  if (geoCache[key]) return geoCache[key];
  const geo = roundedTemplate(w, h, d, effective, cr);
  geo.userData.roundedBoxParams = { width: w, height: h, depth: d, radius: cr };
  return cacheGeo(key, geo);
}

export const C = (
  rt: number,
  rb: number,
  h: number,
  seg = 32,
  hseg = 1,
  open = false,
  thetaStart = 0,
  thetaLength = Math.PI * 2
): THREE.CylinderGeometry => {
  // Big silhouettes keep their full segment budget; small fittings (rails,
  // cables, posts) were paying for 48-84 segments they can never resolve.
  const radius = Math.max(Math.abs(rt), Math.abs(rb));
  let effective = seg;
  if (seg > 24) effective = THREE.MathUtils.clamp(Math.round(12 + radius * 18), 12, seg);
  if (thetaLength < Math.PI * 2 - 0.001) {
    effective = Math.max(effective, Math.round((seg * thetaLength) / (Math.PI * 2)));
  }
  const key = `c_${rt.toFixed(4)}_${rb.toFixed(4)}_${h.toFixed(4)}_${effective}_${hseg}_${open ? 1 : 0}_${thetaStart.toFixed(4)}_${thetaLength.toFixed(4)}`;
  const cached = geoCache[key];
  if (cached) return cached as THREE.CylinderGeometry;
  return cacheGeo(
    key,
    new THREE.CylinderGeometry(rt, rb, h, effective, hseg, open, thetaStart, thetaLength)
  );
};

function sphereGeo(r: number, w = 8, h = 6): THREE.SphereGeometry {
  const key = `sp_${r.toFixed(4)}_${w}_${h}`;
  const cached = geoCache[key];
  if (cached) return cached as THREE.SphereGeometry;
  return cacheGeo(key, new THREE.SphereGeometry(r, w, h));
}

function coneGeo(r: number, h: number, seg = 6): THREE.ConeGeometry {
  const key = `cn_${r.toFixed(4)}_${h.toFixed(4)}_${seg}`;
  const cached = geoCache[key];
  if (cached) return cached as THREE.ConeGeometry;
  return cacheGeo(key, new THREE.ConeGeometry(r, h, seg));
}

function icoGeo(r: number, detail = 0): THREE.IcosahedronGeometry {
  const key = `ic_${r.toFixed(4)}_${detail}`;
  const cached = geoCache[key];
  if (cached) return cached as THREE.IcosahedronGeometry;
  return cacheGeo(key, new THREE.IcosahedronGeometry(r, detail));
}

export function instancedMeshes(
  g: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  transforms: readonly InstanceTransform[],
  colors?: readonly THREE.ColorRepresentation[]
): THREE.InstancedMesh | null {
  if (!transforms.length) return null;
  const im = new THREE.InstancedMesh(geo, mat, transforms.length);
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    tmpPos.set(t.x, t.y, t.z);
    tmpEuler.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    im.setMatrixAt(i, tmpMatrix);
    if (colors && colors.length > 0) {
      im.setColorAt(i, tmpColor.set(colors[i % colors.length]));
    }
  }
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  g.add(im);
  return im;
}

/** Instanced gallery/balcony railing: one torus rail plus one instanced post batch. */
export function railing(
  g: THREE.Object3D,
  radius: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  posts = 12,
  height = 0.16,
  postRadius = 0.012
): THREE.Group {
  const holder = new THREE.Group();
  holder.position.set(x, y, z);
  g.add(holder);
  const transforms: InstanceTransform[] = [];
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * Math.PI * 2;
    transforms.push({
      x: radius * Math.cos(a),
      y: height / 2,
      z: radius * Math.sin(a),
    });
  }
  instancedMeshes(holder, C(postRadius, postRadius, height, 8), mat, transforms);
  const torusSegs = Math.max(24, posts * 3);
  const torusKey = `rail_torus_${radius.toFixed(3)}_${(postRadius * 0.8).toFixed(4)}_${torusSegs}`;
  const torusGeo =
    geoCache[torusKey] ??
    cacheGeo(
      torusKey,
      new THREE.TorusGeometry(radius, postRadius * 0.8, 6, torusSegs).rotateX(Math.PI / 2)
    );
  add(holder, torusGeo, mat, 0, height, 0);
  return holder;
}

export function gableRoofGeo(
  w: number,
  d: number,
  h: number,
  overhang = 0.08
): THREE.BufferGeometry {
  const hw = w / 2 + overhang;
  const hd = d + overhang * 2;
  const key = `gr_${hw.toFixed(3)}_${hd.toFixed(3)}_${h.toFixed(3)}`;
  if (geoCache[key]) return geoCache[key];
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  s.lineTo(0, h);
  s.lineTo(hw, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: hd,
    bevelEnabled: true,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 2,
    curveSegments: 16,
  }).translate(0, 0, -hd / 2);
  return cacheGeo(key, geo);
}

export function capeDutchGableGeo(w = 0.8, h = 0.72, depth = 0.14): THREE.BufferGeometry {
  const key = `cdg_${w.toFixed(2)}_${h.toFixed(2)}_${depth.toFixed(2)}`;
  if (geoCache[key]) return geoCache[key];
  const hw = w / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  s.lineTo(-hw, h * 0.24);
  s.bezierCurveTo(-hw * 0.82, h * 0.27, -hw * 0.72, h * 0.52, -hw * 0.44, h * 0.58);
  s.bezierCurveTo(-hw * 0.34, h * 0.72, -hw * 0.26, h * 0.86, -hw * 0.14, h * 0.9);
  s.bezierCurveTo(-hw * 0.08, h * 0.98, -hw * 0.04, h, 0, h);
  s.bezierCurveTo(hw * 0.04, h, hw * 0.08, h * 0.98, hw * 0.14, h * 0.9);
  s.bezierCurveTo(hw * 0.26, h * 0.86, hw * 0.34, h * 0.72, hw * 0.44, h * 0.58);
  s.bezierCurveTo(hw * 0.72, h * 0.52, hw * 0.82, h * 0.27, hw, h * 0.24);
  s.lineTo(hw, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.016,
    bevelThickness: 0.016,
    bevelSegments: 3,
    curveSegments: 16,
  }).translate(0, 0, -depth / 2);
  return cacheGeo(key, geo);
}

export function archGeo(w: number, h: number, rArch: number, depth: number): THREE.BufferGeometry {
  const key = `arch_${w.toFixed(2)}_${h.toFixed(2)}_${rArch.toFixed(2)}_${depth.toFixed(2)}`;
  if (geoCache[key]) return geoCache[key];
  const hw = w / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  s.lineTo(-hw, h);
  s.lineTo(hw, h);
  s.lineTo(hw, 0);
  s.lineTo(rArch, 0);
  s.absarc(0, h * 0.48, rArch, 0, Math.PI, false);
  s.lineTo(-rArch, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 2,
    curveSegments: 18,
  }).translate(0, 0, -depth / 2);
  return cacheGeo(key, geo);
}

export const n = (x: number, z: number): number =>
  Math.sin(x * 1.3 + z * 0.7) * 0.5 +
  Math.sin(x * 2.9 - z * 2.1) * 0.25 +
  Math.sin(x * 5.7 + z * 4.3) * 0.12;

export const R = (i: number): number => {
  const x = Math.sin(i * 127.1) * 43758.5;
  return x - Math.floor(x);
};

export function lines(verts: number[], col: THREE.ColorRepresentation): THREE.LineSegments {
  const geo = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute(verts, 3)
  );
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: col }));
}

const cableStart = new THREE.Vector3();
const cableEnd = new THREE.Vector3();
const cableMid = new THREE.Vector3();
const cableDir = new THREE.Vector3();
const cableUp = new THREE.Vector3(0, 1, 0);

/**
 * Batched volumetric steel cables / truss chords (replaces 1px WebGL `lines()`).
 * Renders all `[p1, p2]` segments in one InstancedMesh draw call that catches shadows & AO.
 */
export function cableBatch(
  g: THREE.Object3D,
  segments: ReadonlyArray<readonly [[number, number, number], [number, number, number]]>,
  radius: number,
  mat: THREE.Material
): THREE.InstancedMesh | null {
  if (!segments.length) return null;
  const key = `cable_unit_cyl`;
  const geo = geoCache[key] ?? cacheGeo(key, new THREE.CylinderGeometry(1, 1, 1, 6, 1));
  const im = new THREE.InstancedMesh(geo, mat, segments.length);
  for (let i = 0; i < segments.length; i++) {
    const [p1, p2] = segments[i];
    cableStart.set(p1[0], p1[1], p1[2]);
    cableEnd.set(p2[0], p2[1], p2[2]);
    const len = cableStart.distanceTo(cableEnd);
    if (len < 1e-4) {
      tmpScale.set(0, 0, 0);
      tmpMatrix.compose(cableStart, tmpQuat.identity(), tmpScale);
      im.setMatrixAt(i, tmpMatrix);
      continue;
    }
    cableMid.addVectors(cableStart, cableEnd).multiplyScalar(0.5);
    cableDir.subVectors(cableEnd, cableStart).divideScalar(len);
    tmpQuat.setFromUnitVectors(cableUp, cableDir);
    tmpScale.set(radius, len, radius);
    tmpMatrix.compose(cableMid, tmpQuat, tmpScale);
    im.setMatrixAt(i, tmpMatrix);
  }
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  g.add(im);
  return im;
}

/** Single volumetric gravity-sagged parabolic catenary cable tube. */
export function catenaryTube(
  g: THREE.Object3D,
  p1: readonly [number, number, number],
  p2: readonly [number, number, number],
  sag: number,
  radius: number,
  mat: THREE.Material,
  segs = 18,
  radialSegs = 6
): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const x = p1[0] + (p2[0] - p1[0]) * u;
    const y = p1[1] + (p2[1] - p1[1]) * u - sag * 4 * u * (1 - u);
    const z = p1[2] + (p2[2] - p1[2]) * u;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, radius, radialSegs, false), mat);
  g.add(mesh);
  return mesh;
}

export function tint<T extends THREE.BufferGeometry>(
  geo: T,
  fn: (k: THREE.Color, x: number, y: number, z: number) => void
): T {
  const p = geo.attributes.position;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  const c: number[] = [];
  const k = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    fn(k, p.getX(i), p.getY(i), p.getZ(i));
    // A very small normal-driven lift on bevel-ish faces (45°-ish slopes)
    // reads as worn edges without adding geometry or a second material.
    const up = nrm ? Math.abs(nrm.getY(i)) : 0;
    const bevel = THREE.MathUtils.clamp(1 - Math.abs(up - 0.58) * 3.2, 0, 1);
    const wear = 1 + 0.028 * bevel;
    c.push(Math.min(1, k.r * wear), Math.min(1, k.g * wear), Math.min(1, k.b * wear));
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  if (!nrm) geo.computeVertexNormals();
  return geo;
}

export interface WeatheringOptions {
  /** Strength of base/crevice darkening (default 0.3). */
  ao?: number;
  /** Strength of upward-face lift (default 0.1). */
  exposure?: number;
  /** Deterministic per-vertex value-noise amount (default 0.06). */
  grain?: number;
  /** World-Y span over which contact AO fades; auto-detected when omitted. */
  aoSpan?: number;
  /** Subtle edge-wear highlight on bevel-ish faces (default 0.025). */
  edgeWear?: number;
}

/**
 * Multiplies an existing vertex-color attribute with cheap baked weathering:
 * contact darkening, sheltered-face creases, upward exposure and fine grain.
 * Composes with the hand-authored gradients from `tint()` instead of replacing
 * them, so it adds perceived detail without new geometry or draw calls.
 */
export function weatherVertexColors<T extends THREE.BufferGeometry>(
  geo: T,
  opts: WeatheringOptions = {}
): T {
  const p = geo.attributes.position;
  if (!p) return geo;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  let colors = geo.attributes.color as THREE.BufferAttribute | undefined;
  if (!colors) {
    geo.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3)
    );
    colors = geo.attributes.color as THREE.BufferAttribute;
  }
  const ao = opts.ao ?? 0.3;
  const exposure = opts.exposure ?? 0.1;
  const grain = opts.grain ?? 0.06;
  const edgeWear = opts.edgeWear ?? 0.025;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.001, opts.aoSpan ?? maxY - minY);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const up = THREE.MathUtils.clamp(nrm.getY(i), -1, 1);
    const aoFade = THREE.MathUtils.smoothstep((y - minY) / span, 0, 0.55);
    const shelter = 1 - THREE.MathUtils.smoothstep(up, -0.4, 0.6);
    const groundAO = (1 - aoFade) * 0.72 + shelter * 0.28;
    const noise = Math.abs(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453) % 1;
    // Convex-ish bevels catch a little light; combine with noise so the wear
    // breaks up instead of outlining every edge uniformly.
    const bevel = THREE.MathUtils.clamp(1 - Math.abs(Math.abs(up) - 0.58) * 3.2, 0, 1);
    const ridgeLift = up > 0.72 ? (up - 0.72) * 0.14 : 0;
    const creviceShade = up < -0.15 ? 0.92 : 1;
    const worn = 1 + edgeWear * bevel * (0.55 + noise * 0.45) + ridgeLift;
    const shade =
      (1 - ao * groundAO) *
      (1 + exposure * Math.max(0, up)) *
      (1 - grain * 0.5 + grain * noise) *
      worn *
      creviceShade;
    colors.setXYZ(i, colors.getX(i) * shade, colors.getY(i) * shade, colors.getZ(i) * shade);
  }
  colors.needsUpdate = true;
  return geo;
}

export function rock(
  g: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  x: number,
  z: number,
  c1: string,
  c2: string,
  k = 0.12,
  y0 = 0
): THREE.Mesh {
  const seg = THREE.MathUtils.clamp(
    Math.round(12 + Math.max(Math.abs(rt), Math.abs(rb)) * 18),
    12,
    48
  );
  const gm = new THREE.CylinderGeometry(rt, rb, h, seg, 12);
  const p = gm.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i);
    const Y = p.getY(i);
    const Z = p.getZ(i);
    const a = Math.atan2(Z, X);
    const strata = Math.sin(Y * 17 + Math.sin(a * 2.5 + x) * 0.45) * 0.5 + 0.5;
    const bedding = Math.sin(Y * 14 + a * 0.4) * 0.028;
    const ledge = Math.pow(Math.max(0, Math.sin(Y * 8.5 + a * 0.5)), 8) * 0.05;
    const fissure = Math.pow(Math.max(0, Math.cos(a * 7 + Y * 1.2)), 16) * 0.03;
    const f =
      1 +
      k *
        (Math.sin(a * 3 + x) * 0.5 +
          Math.sin(a * 5 + Y * 2.2) * 0.3 +
          Math.sin(a * 8 - Y * 3.1 + z) * 0.2) +
      bedding +
      ledge -
      fissure +
      (strata - 0.5) * 0.016;
    p.setXYZ(i, X * f, Y, Z * f);
  }
  p.needsUpdate = true;
  gm.computeVertexNormals();
  gm.computeBoundingBox();
  gm.computeBoundingSphere();
  const a = new THREE.Color(c1);
  const b = new THREE.Color(c2);
  const aoDark = a.clone().multiplyScalar(0.68);
  tint(gm, (c, X, Y, Z) => {
    const hNorm = Math.min(1, Math.max(0, Y / h + 0.5 + 0.03 * Math.sin(Y * 26)));
    const band = Math.floor(hNorm * 8);
    const bandShade = 0.86 + 0.17 * (0.5 + 0.5 * Math.sin(band * 2.4 + 1.1));
    c.copy(a).lerp(b, hNorm).multiplyScalar(bandShade);
    const ang = Math.atan2(Z, X);
    // Weathered sedimentary bands follow the rock horizontally, with a
    // little angular breakup so they read as strata rather than perfect rings.
    const worldY = Y + y0 + h * 0.5;
    const bedding = rockBeddingTone(X + x, worldY, Z + z);
    const strata = Math.sin(Y * 15 + Math.sin(ang * 2.2 + x) * 0.55 + z * 0.16);
    c.multiplyScalar((0.94 + Math.max(0, strata) * 0.085) * bedding);
    const crevice = Math.pow(Math.max(0, Math.cos(ang * 7 + Y * 1.2)), 16);
    c.multiplyScalar(1 - crevice * 0.32);
    const ao = Math.min(1, Math.max(0, (Y + h * 0.5) / Math.max(0.2, h * 0.28)));
    c.lerp(aoDark, (1 - ao) * 0.5);
  });
  weatherVertexColors(gm, { ao: 0.3, exposure: 0.16, grain: 0.07 });
  // MeshPhysicalMaterial so rain-driven clearcoat works via updateWetSurfaces.
  const dryColor = new THREE.Color(c1).lerp(new THREE.Color(c2), 0.5);
  const wetColor = dryColor.clone().multiplyScalar(0.68);
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    clearcoat: 0.02,
    clearcoatRoughness: 0.24,
    ...surfaceDetail('stone', 0.032),
  });
  mat.userData.naturalSurface = true;
  wetMaterials.push({ mat, dryColor, wetColor, rDry: 0.92, rWet: 0.22 });
  return add(g, gm, mat, x, y0 + h / 2, z);
}

let organicBoulderGeo: THREE.BufferGeometry | null = null;

export function scatterRocks(
  g: THREE.Object3D,
  items: readonly InstanceTransform[],
  c1: string,
  c2: string
): void {
  if (!organicBoulderGeo) {
    const ge = new THREE.IcosahedronGeometry(0.45, 2);
    const p = ge.attributes.position;
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i);
      const Y = p.getY(i);
      const Z = p.getZ(i);
      // Natural granite exfoliation dome: broad lobes, subtle horizontal bedding, and settled base.
      const broad = 0.94 + 0.17 * Math.sin(X * 4.8 + Z * 2.9) + 0.09 * Math.cos(Y * 6.1 - X * 2.5);
      const crevice = Math.pow(Math.max(0, Math.sin(X * 8.4 - Z * 7.2 + Y * 2.4)), 6) * 0.09;
      const d = broad - crevice;
      const yScale = Y < 0 ? 0.58 : 0.94;
      p.setXYZ(i, X * d, Y * yScale * (0.96 + 0.08 * Math.cos(X * 5.2 + Z * 4.4)), Z * d);
      // Warm sun-crown lift vs shaded underside + fracture seam darkening.
      const crown = Math.max(0, Y / 0.45);
      const shade =
        0.72 + 0.24 * crown - crevice * 1.45 + 0.025 * Math.sin(X * 14 + Z * 11 + Y * 9);
      colors[i * 3] = shade;
      colors[i * 3 + 1] = shade;
      colors[i * 3 + 2] = shade * 0.98;
    }
    p.needsUpdate = true;
    ge.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    ge.computeVertexNormals();
    ge.computeBoundingBox();
    ge.computeBoundingSphere();
    ge.userData.sharedResource = true;
    organicBoulderGeo = ge;
  }
  const c1Hex = tmpColor.set(c1).getHexString();
  const c2Hex = tmpColor.set(c2).getHexString();
  const key = `${c1Hex}_${c2Hex}`;
  let colors = scatterColorCache.get(key);
  if (!colors || colors.length < items.length) {
    const colA = new THREE.Color(c1);
    const colB = new THREE.Color(c2);
    colors = colors ?? [];
    for (let i = colors.length; i < items.length; i++) {
      colors.push(colA.clone().lerp(colB, R(i * 11 + 3)));
    }
    scatterColorCache.set(key, colors);
  }
  let entry = scatterMatCache.get(key);
  if (!entry) {
    const dryColor = new THREE.Color(c1).lerp(new THREE.Color(c2), 0.5);
    const wetColor = dryColor.clone().multiplyScalar(0.68);
    const mat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.91,
      metalness: 0.02,
      clearcoat: 0.03,
      clearcoatRoughness: 0.26,
      ...surfaceDetail('stone', 0.032),
    });
    mat.userData.sharedResource = true;
    mat.userData.naturalSurface = true;
    entry = { mat, dryColor, wetColor, rDry: 0.91, rWet: 0.22 };
    scatterMatCache.set(key, entry);
  }
  if (!wetMaterials.includes(entry)) wetMaterials.push(entry);
  instancedMeshes(g, organicBoulderGeo, entry.mat, items, colors);
}

let tuftGeoCache: THREE.BufferGeometry | null = null;

function getGrassMaterial(): THREE.MeshStandardMaterial {
  if (!grassMatShared) {
    grassMatShared = grassWindy(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.02,
      })
    );
    grassMatShared.userData.sharedResource = true;
    grassMatShared.userData.naturalSurface = true;
  }
  return grassMatShared;
}

export function markNoGroundHit(obj: THREE.Object3D): void {
  obj.userData.noGroundHit = true;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh || child instanceof THREE.LOD) {
      child.userData.noGroundHit = true;
    }
  });
}

export function grassTufts(
  g: THREE.Object3D,
  items: readonly InstanceTransform[],
  palette: readonly string[] = ['#4c7a38', '#688f44', '#8b9342']
): void {
  if (!tuftGeoCache) {
    // 3-blade sculpted grass tuft with baked vertical root-to-tip ambient occlusion.
    const blades: THREE.BufferGeometry[] = [];
    const specs: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [0, 0.27, 0.045, 0.0, 0.14],
      [-0.035, 0.22, 0.04, 2.15, 0.26],
      [0.032, 0.19, 0.038, 4.25, -0.24],
    ];
    for (let b = 0; b < specs.length; b++) {
      const [ox, h, r, ry, tilt] = specs[b];
      const blade = new THREE.ConeGeometry(r, h, 4).translate(0, h * 0.5, 0);
      blade.rotateZ(tilt);
      blade.rotateY(ry);
      blade.translate(ox, 0, ox * 0.6);
      const pos = blade.attributes.position;
      const vCols = new Float32Array(pos.count * 3);
      for (let v = 0; v < pos.count; v++) {
        const shade = 0.68 + Math.min(1, Math.max(0, pos.getY(v) / 0.27)) * 0.42;
        vCols[v * 3] = shade;
        vCols[v * 3 + 1] = shade;
        vCols[v * 3 + 2] = shade;
      }
      blade.setAttribute('color', new THREE.BufferAttribute(vCols, 3));
      blades.push(blade);
    }
    const merged = mergeGeometries(blades, false);
    blades.forEach((b) => b.dispose());
    if (merged) {
      merged.computeVertexNormals();
      merged.computeBoundingSphere();
      merged.userData.sharedResource = true;
      tuftGeoCache = merged;
    } else {
      const fallback = new THREE.ConeGeometry(0.08, 0.24, 5).translate(0, 0.12, 0);
      fallback.userData.sharedResource = true;
      tuftGeoCache = fallback;
    }
  }
  const mat = getGrassMaterial();
  const cols = items.map((_, i) => palette[i % palette.length]);
  const im = instancedMeshes(g, tuftGeoCache, mat, items, cols);
  if (im) markNoGroundHit(im);
}

interface TreePart {
  g: THREE.BufferGeometry;
  c: THREE.ColorRepresentation;
  p?: [number, number, number];
  r?: [number, number, number];
  s?: [number, number, number];
}

interface TreeSpec {
  x: number;
  y: number;
  z: number;
  s: number;
  k: number;
  ry: number;
  variant: number;
  tint: number;
  holder: THREE.Object3D;
}

const treeBatches = new WeakMap<THREE.Object3D, TreeSpec[]>();
const treeGeoCache: Record<string, THREE.BufferGeometry> = {};
let treeMat: THREE.MeshStandardMaterial | null = null;

const treeMergeMatrix = new THREE.Matrix4();
const treeMergeQuat = new THREE.Quaternion();
const treeMergeEuler = new THREE.Euler();
const treeMergePos = new THREE.Vector3();
const treeMergeScale = new THREE.Vector3();
const treeMergeColor = new THREE.Color();

function treeMaterial(): THREE.MeshStandardMaterial {
  if (!treeMat) {
    treeMat = windy(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02 }),
      'wind_tree_vc',
      {
        heightScale: 1.75,
        swayScale: 1.05,
        flutterScale: 1.15,
        trunkBase: 0.26,
        wakeScale: 0.16,
        foliageSss: true,
      }
    );
    treeMat.userData.sharedResource = true;
  }
  return treeMat;
}

function mergeTreeParts(parts: readonly TreePart[]): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  for (let k = 0; k < parts.length; k++) {
    const part = parts[k];
    // Tree parts are freshly allocated and owned by this merge.
    const geo = part.g;
    geo.deleteAttribute('uv');
    geo.deleteAttribute('uv1');
    geo.deleteAttribute('uv2');
    treeMergeEuler.set(part.r?.[0] ?? 0, part.r?.[1] ?? 0, part.r?.[2] ?? 0);
    treeMergeQuat.setFromEuler(treeMergeEuler);
    treeMergePos.set(part.p?.[0] ?? 0, part.p?.[1] ?? 0, part.p?.[2] ?? 0);
    treeMergeScale.set(part.s?.[0] ?? 1, part.s?.[1] ?? 1, part.s?.[2] ?? 1);
    treeMergeMatrix.compose(treeMergePos, treeMergeQuat, treeMergeScale);
    geo.applyMatrix4(treeMergeMatrix);
    treeMergeColor.set(part.c);
    const posAttr = geo.attributes.position;
    // crownGeo bakes per-lobe hue/value multipliers into a color attribute;
    // keep them (trunks/branch parts simply have none).
    const lobeColors = geo.attributes.color as THREE.BufferAttribute | undefined;
    const vertCount = posAttr.count;
    const arr = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i++) {
      // Lifted vertical AO keeps underside crown depth readable against pale stone and night skies.
      const vy = posAttr.getY(i);
      const ao = 0.68 + Math.min(1, Math.max(0, (vy - 0.08) / 1.35)) * 0.32;
      const lr = lobeColors ? lobeColors.getX(i) : 1;
      const lg = lobeColors ? lobeColors.getY(i) : 1;
      const lb = lobeColors ? lobeColors.getZ(i) : 1;
      arr[i * 3] = Math.min(1, treeMergeColor.r * ao * lr);
      arr[i * 3 + 1] = Math.min(1, treeMergeColor.g * ao * lg);
      arr[i * 3 + 2] = Math.min(1, treeMergeColor.b * ao * lb);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    geos.push(geo);
  }
  const merged = mergeBucketGeometries(geos);
  if (!merged) {
    throw new Error('Unable to merge tree geometry');
  }
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * One canopy cluster = 2–3 asymmetric lobes with distinct value/hue multipliers
 * baked into a vertex-color attribute. mergeTreeParts keeps those multipliers,
 * so lobes stay legible inside the single merged, instanced tree geometry.
 */
function crownGeo(radius: number, seed: number): THREE.BufferGeometry {
  const lobeCount = 2 + Math.floor(R(seed * 5 + 19) * 2);
  const lobes: THREE.BufferGeometry[] = [];
  for (let l = 0; l < lobeCount; l++) {
    const phase = seed * 1.7 + l * 4.3;
    const rr = radius * (l === 0 ? 0.78 : 0.5 + R(phase * 3 + 1) * 0.2);
    const detail = radius < 0.22 ? 0 : 1;
    const geo = new THREE.IcosahedronGeometry(rr, detail);
    const p = geo.attributes.position;
    const a = R(phase * 3 + 2);
    const b = R(phase * 7 + 4);
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i);
      const Y = p.getY(i);
      const Z = p.getZ(i);
      const d =
        1 +
        0.2 * Math.sin(X * (15 + a * 8) + phase) * Math.cos(Z * (11 + b * 6) + Y * 8) +
        0.08 * Math.sin(Y * 21 + phase * 3) +
        0.05 * Math.cos(X * 7 - Z * 9);
      p.setXYZ(i, X * d, Y * d * 0.92, Z * d);
    }
    const offsetAngle = phase * 2.2;
    const spread = l === 0 ? 0.03 : radius * (0.22 + R(phase + 9) * 0.16);
    geo.translate(
      Math.cos(offsetAngle) * spread,
      l === 0 ? 0.02 : (R(phase + 3) - 0.5) * radius * 0.34,
      Math.sin(offsetAngle) * spread
    );
    geo.computeVertexNormals();
    const value = l === 0 ? 1.04 : 0.86 + R(phase + 11) * 0.2;
    const hue = (R(phase + 13) - 0.5) * 0.08;
    const cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      cols[i * 3] = value * (1 - hue * 0.5);
      cols[i * 3 + 1] = value * (1 + hue * 0.2);
      cols[i * 3 + 2] = value * (1 + hue * 0.8);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    lobes.push(geo);
  }
  const merged = mergeGeometries(lobes, false);
  lobes.forEach((geo) => geo.dispose());
  if (!merged) throw new Error('Unable to merge canopy lobes');
  merged.computeVertexNormals();
  return merged;
}

function buildTreeGeometry(k: number, variant: number): THREE.BufferGeometry {
  const parts: TreePart[] = [];
  const rs = (i: number) => R(variant * 97 + i * 13 + k * 211);

  if (k === 3) {
    // Coastal/tropical palm: ringed curved bole, coconut cluster & 2-tier feathered fronds.
    for (let i = 0; i < 7; i++) {
      const lean = Math.sin(i * 0.23 + variant * 0.22) * 0.09;
      parts.push({
        g: new THREE.CylinderGeometry(0.044 - i * 0.0036, 0.056 - i * 0.0036, 0.21, 7),
        c: i % 2 === 0 ? '#6f563e' : '#5e4732',
        p: [lean, 0.1 + i * 0.18, 0],
        r: [0, 0, -0.055 * i],
      });
    }
    const crownX = 0.23 + (variant - 1) * 0.045;
    for (let i = 0; i < 3; i++) {
      const ca = (i * Math.PI * 2) / 3 + variant * 0.4;
      parts.push({
        g: new THREE.SphereGeometry(0.045, 6, 5),
        c: '#4c341f',
        p: [crownX + Math.cos(ca) * 0.055, 1.24, Math.sin(ca) * 0.055],
      });
    }
    // Outer sweeping fronds
    for (let i = 0; i < 6; i++) {
      const yaw = (i * Math.PI * 2) / 6 + variant * 0.35;
      parts.push({
        g: new THREE.ConeGeometry(0.135 + rs(i) * 0.025, 0.88 + rs(i + 2) * 0.16, 4),
        c: i % 2 === 0 ? '#4e9146' : '#3a793a',
        p: [crownX, 1.29, 0],
        r: [0, yaw, -0.56 - rs(i + 4) * 0.16],
        s: [1, 1, 0.22],
      });
    }
    // Inner arched crown fronds
    for (let i = 0; i < 4; i++) {
      const yaw = (i * Math.PI * 2) / 4 + 0.4 + variant * 0.35;
      parts.push({
        g: new THREE.ConeGeometry(0.11, 0.68 + rs(i + 9) * 0.12, 4),
        c: '#5da14f',
        p: [crownX, 1.33, 0],
        r: [0, yaw, -0.22 - rs(i + 12) * 0.1],
        s: [1, 1, 0.22],
      });
    }
    return mergeTreeParts(parts);
  }

  if (k === 4) {
    // Layered mountain conifer with root flare & staggered boughs.
    parts.push({
      g: new THREE.CylinderGeometry(0.034, 0.082, 0.96, 8),
      c: '#4e3826',
      p: [0, 0.48, 0],
    });
    const pineCols = ['#27522d', '#346838', '#427842'];
    for (let i = 0; i < 6; i++) {
      const rB = 0.47 - i * 0.064 + (variant - 1) * 0.025;
      parts.push({
        g: new THREE.CylinderGeometry(rB * 0.18, rB, 0.32 + rs(i) * 0.07, 9),
        c: pineCols[i % 3],
        p: [(rs(i + 14) - 0.5) * 0.03, 0.78 + i * 0.2, (rs(i + 19) - 0.5) * 0.03],
        r: [(rs(i + 2) - 0.5) * 0.06, i * 0.55 + variant * 0.3, (rs(i + 5) - 0.5) * 0.06],
      });
    }
    return mergeTreeParts(parts);
  }

  const trunkCol = k === 2 ? '#443528' : '#4a3a2a';
  // Root flare + taller trunk + forked structural boughs peek beneath canopy lobes.
  parts.push({
    g: new THREE.CylinderGeometry(0.088, 0.135, 0.18, 7),
    c: trunkCol,
    p: [0, 0.09, 0],
  });
  parts.push({
    g: new THREE.CylinderGeometry(0.048, 0.096, 1.04, 8),
    c: trunkCol,
    p: [0, 0.52, 0],
  });
  const limbCount = k === 2 ? 6 : 4;
  for (let i = 0; i < limbCount; i++) {
    const a = (i * Math.PI * 2) / limbCount + rs(i) * 0.45;
    const reach = k === 2 ? 0.25 : 0.16;
    const tilt = k === 2 ? 1.12 : 0.74;
    parts.push({
      g: new THREE.CylinderGeometry(0.013, 0.036, k === 2 ? 0.74 : 0.62, 6),
      c: trunkCol,
      p: [Math.cos(a) * reach, k === 2 ? 0.94 : 0.9, Math.sin(a) * reach],
      r: [-Math.sin(a) * tilt, 0, -Math.cos(a) * tilt],
    });
  }
  const palettes: Record<number, readonly [string, string, string]> = {
    0: ['#8a5bc4', '#a77ae0', '#6d45a6'],
    1: ['#3e7738', '#569143', '#2d5c2b'],
    2: ['#677c3b', '#819448', '#4f632e'],
  };
  const cs = palettes[k] ?? palettes[1];
  const baseY = k === 2 ? 1.08 : 0.98;
  const count = k === 2 ? 4 : 3 + (variant === 1 ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const r = 0.29 + rs(i + 7) * 0.09 + (variant === 2 ? 0.025 : 0);
    const q = k === 2 ? 0.44 : 0.27 + (i % 2) * 0.06;
    const px = Math.cos(i * 2.39 + variant * 0.4) * q;
    const pz = Math.sin(i * 2.39 + variant * 0.4) * q;
    const py = rs(i + 3) * (k === 2 ? 0.04 : 0.2) + (i === count - 1 ? (k === 2 ? 0.03 : 0.12) : 0);
    parts.push({
      g: crownGeo(r, i + variant * 11 + k * 5),
      c: cs[i % 3],
      p: [px, baseY + py, pz],
      s: k === 2 ? [1.95, 0.26, 1.95] : [1, 0.94, 1],
      r: [0, rs(i + 5) * 2, 0],
    });
  }
  // Small outer leaflets break up the silhouette and add canopy depth.
  for (let i = 0; i < (k === 2 ? 4 : 3); i++) {
    const ang = rs(i + 40) * 6.2832;
    const rad = k === 2 ? 0.56 : 0.36;
    parts.push({
      g: crownGeo(0.13 + rs(i + 44) * 0.06, i + variant * 5 + k * 9),
      c: cs[(i + 1) % 3],
      p: [
        Math.cos(ang) * rad,
        baseY + (k === 2 ? 0.02 : 0.14) + rs(i + 48) * (k === 2 ? 0.05 : 0.24),
        Math.sin(ang) * rad,
      ],
      s: k === 2 ? [1.55, 0.28, 1.55] : [1, 0.8, 1],
    });
  }
  return mergeTreeParts(parts);
}

function buildTreeLodGeometry(k: number, level: 1 | 2): THREE.BufferGeometry {
  const parts: TreePart[] = [];
  const trunkSegs = level === 1 ? 5 : 4;
  if (k === 3) {
    // Simplified Palm LOD
    parts.push({
      g: new THREE.CylinderGeometry(0.036, 0.056, 1.15, trunkSegs),
      c: '#6e553e',
      p: [0.1, 0.56, 0],
      r: [0, 0, -0.18],
    });
    const frondCount = level === 1 ? 5 : 3;
    for (let i = 0; i < frondCount; i++) {
      parts.push({
        g: new THREE.ConeGeometry(0.14, 0.78, 3),
        c: i % 2 === 0 ? '#4f9146' : '#3c7b3b',
        p: [0.22, 1.26, 0],
        r: [0, (i * Math.PI * 2) / frondCount, -0.45],
        s: [1, 1, 0.3],
      });
    }
    return mergeTreeParts(parts);
  }

  if (k === 4) {
    // Simplified Pine LOD
    parts.push({
      g: new THREE.CylinderGeometry(0.035, 0.075, 0.92, trunkSegs),
      c: '#4e3826',
      p: [0, 0.46, 0],
    });
    const tiers = level === 1 ? 3 : 1;
    if (tiers === 1) {
      parts.push({
        g: new THREE.ConeGeometry(0.46, 1.18, 6),
        c: '#36693a',
        p: [0, 1.24, 0],
      });
    } else {
      const pineCols = ['#2a5630', '#36693a', '#447943'];
      for (let i = 0; i < tiers; i++) {
        const rB = 0.45 - i * 0.1;
        parts.push({
          g: new THREE.CylinderGeometry(rB * 0.2, rB, 0.46, 6),
          c: pineCols[i % 3],
          p: [0, 0.88 + i * 0.34, 0],
        });
      }
    }
    return mergeTreeParts(parts);
  }

  const trunkCol = k === 2 ? '#4d3624' : '#4a3a2a';
  parts.push({
    g: new THREE.CylinderGeometry(0.05, 0.1, 1.02, trunkSegs),
    c: trunkCol,
    p: [0, 0.51, 0],
  });
  const palettes: Record<number, readonly [string, string, string]> = {
    0: ['#8a5bc4', '#a77ae0', '#6d45a6'],
    1: ['#3e7738', '#569143', '#2d5c2b'],
    2: ['#7e8d3b', '#98a64a', '#5f6e2d'],
  };
  const cs = palettes[k] ?? palettes[1];
  const baseY = k === 2 ? 1.02 : 1.04;
  if (level === 2) {
    parts.push({
      g: new THREE.IcosahedronGeometry(k === 2 ? 0.52 : 0.48, 0),
      c: cs[0],
      p: [0, baseY + 0.08, 0],
      s: k === 2 ? [1.45, 0.46, 1.45] : [1.05, 0.95, 1.05],
    });
  } else {
    for (let i = 0; i < 3; i++) {
      const ang = i * 2.1;
      const q = k === 2 ? 0.32 : 0.26;
      parts.push({
        g: new THREE.IcosahedronGeometry(0.29, 0),
        c: cs[i % 3],
        p: [Math.cos(ang) * q, baseY + (i === 0 ? 0.16 : 0.04), Math.sin(ang) * q],
        s: k === 2 ? [1.5, 0.45, 1.5] : [1, 1, 1],
      });
    }
  }
  return mergeTreeParts(parts);
}

// Restore before allocating the many parts that make up each instanced tree.
// Bump the recipe when topology, vertex shading or generation inputs change.
function treeTemplate(key: string, generate: () => THREE.BufferGeometry) {
  const id = 'trees:v2:' + key;
  let geo = getCachedGeometry(id);
  if (!geo) {
    geo = generate();
    storeCachedGeometry(id, geo, 'trees:v2');
  }
  geo.userData.sharedResource = true;
  treeGeoCache[key] = geo;
  return geo;
}

function treeGeometry(k: number, variant: number): THREE.BufferGeometry {
  const key = `tree_${k}_${variant}`;
  const cached = treeGeoCache[key];
  if (cached) return cached;
  return treeTemplate(key, () => buildTreeGeometry(k, variant));
}

function treeLodGeometry(k: number, level: 1 | 2): THREE.BufferGeometry {
  const key = `tree_${k}_lod${level}`;
  const cached = treeGeoCache[key];
  if (cached) return cached;
  return treeTemplate(key, () => buildTreeLodGeometry(k, level));
}

export function finalizeTreeBatch(g: THREE.Object3D): void {
  const specs = treeBatches.get(g);
  if (!specs || !specs.length) return;
  treeBatches.delete(g);
  const groups = new Map<string, TreeSpec[]>();
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    spec.holder.removeFromParent();
    const key = `${spec.k}_${spec.variant}`;
    const list = groups.get(key);
    if (list) list.push(spec);
    else groups.set(key, [spec]);
  }
  const mat = treeMaterial();
  const color = new THREE.Color();
  groups.forEach((list, key) => {
    const [kText, vText] = key.split('_');
    const kNum = Number(kText);
    const vNum = Number(vText);
    const geo0 = treeGeometry(kNum, vNum);
    const geo1 = treeLodGeometry(kNum, 1);
    const geo2 = treeLodGeometry(kNum, 2);

    const im0 = new THREE.InstancedMesh(geo0, mat, list.length);
    const im1 = new THREE.InstancedMesh(geo1, mat, list.length);
    const im2 = new THREE.InstancedMesh(geo2, mat, list.length);

    for (let i = 0; i < list.length; i++) {
      const spec = list[i];
      const spread = 0.9 + spec.tint * 0.2;
      treeMergePos.set(spec.x, spec.y, spec.z);
      treeMergeEuler.set(0, spec.ry, 0);
      treeMergeQuat.setFromEuler(treeMergeEuler);
      treeMergeScale.set(spec.s * spread, spec.s, spec.s * (1.9 - spread));
      treeMergeMatrix.compose(treeMergePos, treeMergeQuat, treeMergeScale);
      im0.setMatrixAt(i, treeMergeMatrix);
      im1.setMatrixAt(i, treeMergeMatrix);
      im2.setMatrixAt(i, treeMergeMatrix);
      // Per-instance hue (red/green balance) and value jitter: the canopy
      // colours baked into the geometry stay, but no two trees read identical.
      const value = 0.92 + R(spec.x * 13.1 + spec.z * 7.7 + spec.s * 3.3) * 0.2;
      const hueShift = (spec.tint - 0.5) * 0.16;
      color.setRGB(
        Math.max(0, value * (1 - hueShift * 0.7)),
        Math.max(0, value * (1 + hueShift * 0.15)),
        Math.max(0, value * (1 + hueShift * 0.9))
      );
      im0.setColorAt(i, color);
      im1.setColorAt(i, color);
      im2.setColorAt(i, color);
      stampContactShadow(g, spec.x, spec.z, 0.3 * spec.s, 0.24, spec.y + 0.012);
    }

    for (const im of [im0, im1, im2]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      markNoGroundHit(im);
    }
    im2.userData.noShadow = true;
    im2.castShadow = false;

    const lod = new THREE.LOD();
    lod.addLevel(im0, 0);
    lod.addLevel(im1, 21.5);
    lod.addLevel(im2, 28.5);
    markNoGroundHit(lod);
    g.add(lod);
  });
}

export function tree(g: THREE.Object3D, x: number, z: number, s = 1, k = 1, y = 0): THREE.Group {
  const holder = new THREE.Group();
  holder.position.set(x, y, z);
  holder.visible = false;
  g.add(holder);
  const specs = treeBatches.get(g);
  const spec: TreeSpec = {
    x,
    y,
    z,
    s,
    k,
    ry: R(x * 3 + z) * 6.28,
    variant: Math.floor(R(x * 17.3 + z * 5.1 + s * 29.7) * 3) % 3,
    tint: R(x * 7.7 + z * 11.3),
    holder,
  };
  if (specs) specs.push(spec);
  else treeBatches.set(g, [spec]);
  return holder;
}

export function rondavel(
  g: THREE.Object3D,
  x: number,
  z: number,
  y = 0,
  sc = 1,
  wallCol = '#ece3d0',
  roofCol = '#8a6b42'
): THREE.Group {
  const rd = new THREE.Group();
  rd.position.set(x, y, z);
  rd.scale.setScalar(sc);
  const stonePlinth = MStone('#685d50', 0.94);
  const wallMat = MPlaster(wallCol, 0.82);
  const timber = MWood('#4d321c', 0.82);
  add(rd, C(0.42, 0.46, 0.06, 20), stonePlinth, 0, 0.03, 0);
  add(rd, C(0.36, 0.37, 0.44, 24), wallMat, 0, 0.26, 0);
  add(rd, C(0.375, 0.375, 0.07, 24), MPlaster('#a34a36', 0.86), 0, 0.08, 0);
  // Stone doorstep threshold
  add(rd, CB(0.2, 0.055, 0.1, 0.01), stonePlinth, 0, 0.028, 0.4);
  // Layered thatch courses + exposed timber eave rafter tails + woven apex crown binder
  const thatch = MBark(roofCol, 0.94, 0.038);
  const darkThatch = MBark('#4e3824', 0.9);
  for (let i = 0; i < 5; i++) {
    const r = 0.47 - i * 0.088;
    add(rd, C(r, r, 0.04, 24, 1, true), thatch, 0, 0.5 + i * 0.072, 0);
  }
  add(rd, new THREE.ConeGeometry(0.46, 0.36, 24), thatch, 0, 0.64, 0);
  add(rd, C(0.03, 0.04, 0.08, 8), darkThatch, 0, 0.84, 0);
  const apexRing = add(rd, new THREE.TorusGeometry(0.115, 0.015, 6, 16), darkThatch, 0, 0.77, 0);
  apexRing.rotation.x = Math.PI / 2;
  const rafterGeo = C(0.012, 0.012, 0.095, 5);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.18;
    const raf = add(rd, rafterGeo, timber, Math.cos(a) * 0.4, 0.465, Math.sin(a) * 0.4);
    raf.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
  }
  // Recessed doorway + timber plank door + framed window with cross mullions & sill
  add(rd, CB(0.14, 0.29, 0.03, 0.008), MPlaster('#e4dccb', 0.8), 0, 0.17, 0.365);
  add(rd, CB(0.11, 0.26, 0.04, 0.01), timber, 0, 0.17, 0.385);
  const wx = 0.24;
  const wz = 0.26;
  const wry = -0.62;
  const winFrame = add(rd, CB(0.11, 0.11, 0.024, 0.006), timber, wx, 0.33, wz);
  winFrame.rotation.y = wry;
  const winPane = add(rd, CB(0.082, 0.082, 0.028, 0.004), G('#f0cb82', 0.42), wx, 0.33, wz);
  winPane.rotation.y = wry;
  const winSill = add(rd, CB(0.13, 0.018, 0.042, 0.005), stonePlinth, wx, 0.272, wz);
  winSill.rotation.y = wry;
  // Painted chevron lintel trim above door + stacked firewood & terracotta water pots
  add(rd, CB(0.19, 0.022, 0.036, 0.004), MPlaster('#d99b43', 0.84), 0, 0.34, 0.372);
  const potMat = M('#b56944', 0.84);
  add(rd, sphereGeo(0.042, 8, 6), potMat, -0.26, 0.092, 0.32).scale.set(1, 1.12, 1);
  add(rd, sphereGeo(0.032, 8, 6), potMat, -0.33, 0.082, 0.28).scale.set(1, 1.08, 1);
  const logMat = MBark('#543d29', 0.94);
  for (let l = 0; l < 3; l++) {
    const log = add(
      rd,
      C(0.014, 0.016, 0.14, 5),
      logMat,
      0.28,
      0.072 + l * 0.018,
      0.34 - l * 0.012
    );
    log.rotation.z = Math.PI * 0.5;
  }
  mergeByMaterial(rd);
  g.add(rd);
  return rd;
}

export function colonialHouse(
  g: THREE.Object3D,
  opts: {
    x: number;
    y?: number;
    z: number;
    ry?: number;
    w?: number;
    h?: number;
    d?: number;
    wall: string;
    roof: string;
    trim?: string;
    capeDutch?: boolean;
    /** Reduce bevel tessellation for house rows viewed at thumbnail scale. */
    thumbnailDetail?: boolean;
  }
): THREE.Group {
  const {
    x,
    y = 0,
    z,
    ry = 0,
    w = 1.0,
    h = 0.85,
    d = 0.72,
    wall,
    roof,
    trim = '#e8e2d5',
    capeDutch = false,
    thumbnailDetail = false,
  } = opts;
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.rotation.y = ry;
  const y0 = 0.12;
  const fz = d / 2 + 0.02;

  const trimMat = MPlaster(trim, 0.76);
  const stoneMat = MStone('#a89c88', 0.88);
  const frameWood = MWood('#4d3a28', 0.8);
  const winMat = G('#f5cf86', 0.45);
  const shutterMat = MWood('#274c3c', 0.72);
  const slatMat = MWood('#1e3d30', 0.82);
  const doorMat = MWood('#3e281a', 0.75);
  const panelMat = MWood('#543521', 0.74);

  // Raised stoep with a front step, then the stucco body and corner pilasters.
  add(grp, CB(w + 0.22, 0.1, 0.36, 0.02), stoneMat, 0, 0.05, fz + 0.14);
  add(grp, CB(w + 0.14, 0.1, d + 0.22, 0.02), stoneMat, 0, 0.1, 0.08);
  add(grp, CB(w, h, d, 0.03), MPlaster(wall, 0.76), 0, y0 + h / 2, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(
        grp,
        CB(0.09, h, 0.09, 0.012),
        trimMat,
        sx * (w / 2 - 0.045),
        y0 + h / 2,
        sz * (d / 2 - 0.045)
      );
    }
  }
  add(grp, CB(w + 0.1, 0.07, d + 0.1, 0.02), trimMat, 0, y0 + h + 0.03, 0);

  // Pitched roof with a ridge cap and a small chimney stack.
  add(
    grp,
    gableRoofGeo(w * 0.96, d * 0.96, h * 0.42, 0.06),
    MRoof(roof, 0.82, 0.032, { dirty: true }),
    0,
    y0 + h + 0.06,
    0
  );
  add(
    grp,
    CB(0.07, 0.06, d + 0.16, 0.02),
    MRoof(roof, 0.74, 0.032, { dirty: true }),
    0,
    y0 + h + h * 0.42 + 0.04,
    0
  );
  const chimY = y0 + h + h * 0.22;
  add(grp, CB(0.16, 0.34, 0.16, 0.02), MStone('#8d7660', 0.9), w * 0.28, chimY, -d * 0.2);
  add(grp, CB(0.21, 0.05, 0.21, 0.01), stoneMat, w * 0.28, chimY + 0.19, -d * 0.2);
  // Twin terracotta flue pots + copper corner downspout & stone splash block
  const flueMat = M('#b86842', 0.82);
  add(grp, C(0.032, 0.038, 0.09, 8), flueMat, w * 0.24, chimY + 0.25, -d * 0.2);
  add(grp, C(0.032, 0.038, 0.09, 8), flueMat, w * 0.32, chimY + 0.25, -d * 0.2);
  const downspoutMat = M('#7c5a44', 0.48, 0.62);
  add(grp, C(0.014, 0.014, h + 0.04, 6), downspoutMat, -w * 0.49, y0 + h * 0.5, fz - 0.01);
  add(grp, CB(0.08, 0.03, 0.11, 0.006), stoneMat, -w * 0.49, 0.115, fz + 0.04);

  if (capeDutch) {
    add(grp, capeDutchGableGeo(w * 0.5, h * 0.62, 0.05), trimMat, 0, y0 + h, fz + 0.005);
    add(
      grp,
      capeDutchGableGeo(w * 0.42, h * 0.53, 0.07),
      MPlaster(wall, 0.76),
      0,
      y0 + h + 0.01,
      fz + 0.04
    );
    add(
      grp,
      new THREE.SphereGeometry(0.035, 8, 6),
      M('#b8985a', 0.4, 0.6),
      0,
      y0 + h + h * 0.62 + 0.03,
      fz + 0.06
    );
  }

  // Panelled front door with a frame and brass knob.
  add(grp, CB(w * 0.22, h * 0.52, 0.03, 0.008), trimMat, 0, y0 + h * 0.26, fz - 0.005);
  add(grp, CB(w * 0.18, h * 0.48, 0.04, 0.008), doorMat, 0, y0 + h * 0.24, fz + 0.015);
  for (const py of [h * 0.14, h * 0.34]) {
    add(grp, CB(w * 0.12, h * 0.15, 0.01, 0.004), panelMat, 0, y0 + py, fz + 0.04);
  }
  add(
    grp,
    new THREE.SphereGeometry(0.012, 6, 5),
    M('#c9a227', 0.3, 0.8),
    w * 0.06,
    y0 + h * 0.24,
    fz + 0.05
  );
  // Warm entry porch sconce flanking the front door
  add(grp, CB(0.028, 0.048, 0.028, 0.006), G('#ffcf78', 0.9), -w * 0.15, y0 + h * 0.42, fz + 0.028);

  // Glowing sash windows with mullions, sills and louvred shutters.
  for (const sx of [-w * 0.28, w * 0.28]) {
    add(grp, CB(w * 0.2, h * 0.34, 0.03, 0.006), trimMat, sx, y0 + h * 0.52, fz - 0.005);
    add(grp, CB(w * 0.16, h * 0.28, 0.02, 0.004), winMat, sx, y0 + h * 0.52, fz + 0.015);
    add(grp, CB(0.012, h * 0.28, 0.015, 0.003), frameWood, sx, y0 + h * 0.52, fz + 0.03);
    add(grp, CB(w * 0.16, 0.012, 0.015, 0.003), frameWood, sx, y0 + h * 0.52, fz + 0.03);
    add(grp, CB(w * 0.22, 0.035, 0.07, 0.008), stoneMat, sx, y0 + h * 0.34, fz + 0.025);
    for (const side of [-1, 1]) {
      const shx = sx + side * w * 0.125;
      add(grp, CB(0.055, h * 0.28, 0.02, 0.004), shutterMat, shx, y0 + h * 0.52, fz + 0.012);
      for (let s = 0; s < 4; s++) {
        add(
          grp,
          CB(0.042, 0.012, 0.012, 0.002),
          slatMat,
          shx,
          y0 + h * 0.42 + s * h * 0.066,
          fz + 0.026
        );
      }
    }
  }
  if (thumbnailDetail) {
    // Tiny door insets and four shutter slats per window collapse to noise in
    // Bo-Kaap's full-scene view; retain the colored shutters and window frames.
    // (The slats were the largest per-house source of hidden micro-detail.)
    for (const child of [...grp.children]) {
      if (child instanceof THREE.Mesh && child.material === slatMat) child.removeFromParent();
      if (child instanceof THREE.Mesh && child.material === panelMat) child.removeFromParent();
    }
  }
  mergeByMaterial(grp, thumbnailDetail ? 1 : undefined);
  g.add(grp);
  return grp;
}

export function lampPost(g: THREE.Object3D, x: number, y: number, z: number, h = 0.65): void {
  const lp = new THREE.Group();
  lp.position.set(x, y, z);
  const iron = M('#22262e', 0.42, 0.78);
  const lanternGlow = G('#ffdc96', 1.35);
  // Cast-iron stepped base plinth + turned collar + tapered fluted post
  add(lp, C(0.044, 0.056, 0.07, 8), iron, 0, 0.035, 0);
  add(lp, C(0.03, 0.04, 0.036, 8), iron, 0, 0.088, 0);
  const shaftH = Math.max(0.2, h - 0.09);
  add(lp, C(0.015, 0.024, shaftH, 8), iron, 0, 0.09 + shaftH * 0.5, 0);
  // Lantern gallery collar, warm glowing glass lantern, pagoda cap & finial
  add(lp, C(0.044, 0.019, 0.028, 6), iron, 0, h, 0);
  add(lp, C(0.032, 0.026, 0.072, 6), lanternGlow, 0, h + 0.05, 0);
  add(lp, new THREE.ConeGeometry(0.056, 0.042, 6), iron, 0, h + 0.105, 0);
  add(lp, sphereGeo(0.012, 6, 5), iron, 0, h + 0.13, 0);
  mergeByMaterial(lp);
  g.add(lp);
}

export type StreamFill = (i: number, t: number, out: THREE.Vector3) => void;

export interface StreamHandle {
  update: (t: number) => void;
  material: THREE.PointsMaterial;
}

/**
 * Zero-allocation particle stream. The fill callback writes into a shared vector,
 * so animation ticks never create arrays or vectors.
 */
export function stream(
  g: THREE.Object3D,
  count: number,
  col: THREE.ColorRepresentation,
  sz: number,
  fill: StreamFill,
  opacity = 0.78,
  additive = true
): StreamHandle {
  const p = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3));
  const mat = new THREE.PointsMaterial({
    color: col,
    size: sz * 1.6,
    map: getSoftTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  g.add(points);
  const out = new THREE.Vector3();
  const update = (t: number) => {
    for (let i = 0; i < count; i++) {
      fill(i, t, out);
      p[i * 3] = out.x;
      p[i * 3 + 1] = out.y;
      p[i * 3 + 2] = out.z;
    }
    geo.attributes.position.needsUpdate = true;
  };
  update(0);
  return { update, material: mat };
}

export function drift(
  g: THREE.Object3D,
  count: number,
  col: THREE.ColorRepresentation,
  sz: number,
  fn: (i: number, t: number) => [number, number, number],
  opacity = 0.78
): (t: number) => void {
  const p = new Float32Array(count * 3);
  const ge = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3));
  const o = new THREE.Points(
    ge,
    new THREE.PointsMaterial({
      color: col,
      size: sz * 1.6,
      map: getSoftTexture(),
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  o.frustumCulled = false;
  g.add(o);
  return (t: number) => {
    for (let i = 0; i < count; i++) {
      const v = fn(i, t);
      p[i * 3] = v[0];
      p[i * 3 + 1] = v[1];
      p[i * 3 + 2] = v[2];
    }
    ge.attributes.position.needsUpdate = true;
  };
}

let birdBodyVcGeo: THREE.BufferGeometry | null = null;
let birdBeakGeo: THREE.BufferGeometry | null = null;
let birdWingLVcGeo: THREE.BufferGeometry | null = null;
let birdWingRVcGeo: THREE.BufferGeometry | null = null;

function makeExtrudedWingGeo(points: readonly [number, number][]): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) s.lineTo(points[i][0], points[i][1]);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.005,
    bevelEnabled: true,
    bevelSize: 0.0025,
    bevelThickness: 0.0025,
    bevelSegments: 1,
    curveSegments: 2,
  })
    .translate(0, 0, -0.0025)
    .rotateX(-Math.PI / 2);
}

function paintBirdPart(source: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  g.deleteAttribute('uv');
  g.deleteAttribute('uv1');
  const col = new THREE.Color(hex);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export function bird(): THREE.Group {
  const b = new THREE.Group();
  b.userData.animatedProp = true;
  let plumageMat = matCache['bird_plumage_vc'];
  if (!plumageMat) {
    plumageMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    plumageMat.userData.naturalSurface = true;
    matCache['bird_plumage_vc'] = plumageMat;
  }
  const beakMat = M('#e8903a', 0.34);
  if (!birdBodyVcGeo) {
    const bodyParts = [
      paintBirdPart(new THREE.SphereGeometry(0.05, 10, 8).scale(0.8, 0.7, 1.9), '#f4f4f2'),
      paintBirdPart(new THREE.SphereGeometry(0.03, 10, 8).translate(0, 0.015, 0.1), '#f4f4f2'),
      paintBirdPart(
        new THREE.ConeGeometry(0.032, 0.095, 5)
          .rotateX(-Math.PI / 2)
          .scale(1, 0.28, 1)
          .translate(0, 0, -0.12),
        '#eceae2'
      ),
      paintBirdPart(
        new THREE.SphereGeometry(0.0055, 5, 4).translate(0.019, 0.022, 0.118),
        '#16181c'
      ),
      paintBirdPart(
        new THREE.SphereGeometry(0.0055, 5, 4).translate(-0.019, 0.022, 0.118),
        '#16181c'
      ),
    ];
    const bodyMerged = mergeGeometries(bodyParts, false);
    for (const p of bodyParts) p.dispose();
    birdBodyVcGeo = cacheGeo('bird_body_vc', bodyMerged ?? new THREE.SphereGeometry(0.05, 10, 8));
    birdBeakGeo = cacheGeo(
      'bird_beak',
      new THREE.ConeGeometry(0.012, 0.05, 6).rotateX(Math.PI / 2).translate(0, 0.012, 0.14)
    );
    const wingPts: [number, number][] = [
      [0, -0.048],
      [0.105, -0.055],
      [0.175, -0.012],
      [0.165, 0.032],
      [0.085, 0.034],
      [0, 0.042],
    ];
    const tipPts: [number, number][] = [
      [0.176, -0.012],
      [0.246, 0.008],
      [0.218, 0.036],
      [0.166, 0.032],
    ];
    const lInner = makeExtrudedWingGeo(wingPts);
    const lTip = makeExtrudedWingGeo(tipPts);
    const rInner = makeExtrudedWingGeo([...wingPts].reverse().map(([px, py]) => [-px, py]));
    const rTip = makeExtrudedWingGeo([...tipPts].reverse().map(([px, py]) => [-px, py]));
    const lParts = [paintBirdPart(lInner, '#bfc5cf'), paintBirdPart(lTip, '#32373e')];
    const rParts = [paintBirdPart(rInner, '#bfc5cf'), paintBirdPart(rTip, '#32373e')];
    lInner.dispose();
    lTip.dispose();
    rInner.dispose();
    rTip.dispose();
    const lMerged = mergeGeometries(lParts, false);
    const rMerged = mergeGeometries(rParts, false);
    for (const p of lParts) p.dispose();
    for (const p of rParts) p.dispose();
    birdWingLVcGeo = cacheGeo('bird_wing_vc_l', lMerged ?? makeExtrudedWingGeo(wingPts));
    birdWingRVcGeo = cacheGeo(
      'bird_wing_vc_r',
      rMerged ?? makeExtrudedWingGeo([...wingPts].reverse().map(([px, py]) => [-px, py]))
    );
  }
  add(b, birdBodyVcGeo, plumageMat);
  add(b, birdBeakGeo!, beakMat);

  for (const side of [1, -1] as const) {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(0, 0.01, 0);
    wingPivot.userData.s = side;
    add(wingPivot, side > 0 ? birdWingLVcGeo! : birdWingRVcGeo!, plumageMat);
    b.add(wingPivot);
  }
  return b;
}

/**
 * Lightweight boid flock. Each bird maintains a 2-D velocity in the XZ plane
 * that steers toward the flock centre (cohesion), away from neighbours that
 * are too close (separation), and gradually aligns with their average heading
 * (alignment). The Z/Y offsets from the old orbit are kept as a subtle thermal
 * drift so the group never flies perfectly flat.
 *
 * All maths is done on plain numbers to avoid per-frame allocations.
 */
export function birds(g: THREE.Object3D, count: number, r: number, y: number): (t: number) => void {
  const bs = Array.from({ length: count }, () => {
    const b = bird();
    g.add(b);
    return b;
  });

  // Per-bird state: position (xz) and velocity (xz).
  const px = new Float32Array(count);
  const pz = new Float32Array(count);
  const vx = new Float32Array(count);
  const vz = new Float32Array(count);

  // Seed positions evenly around the orbit radius.
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    px[i] = r * Math.cos(a);
    pz[i] = r * Math.sin(a);
    // Tangential velocity so the flock starts already moving.
    const speed = 0.9 + R(i * 3.1) * 0.4;
    vx[i] = -Math.sin(a) * speed;
    vz[i] = Math.cos(a) * speed;
  }

  // Boid weights.
  const W_COH = 0.004; // pull toward flock centre
  const W_SEP = 0.18; // push away from close neighbours
  const W_ALI = 0.028; // align heading with neighbours
  const SEP_DIST_SQ = (r * 0.38) ** 2;
  const MAX_SPEED = 1.6;
  const MIN_SPEED = 0.5;

  let prevT = -1;

  return (t: number) => {
    const dt = prevT < 0 ? 0.016 : Math.min(0.05, t - prevT);
    prevT = t;

    // --- boid steering ---
    for (let i = 0; i < count; i++) {
      let cxAcc = 0,
        czAcc = 0; // cohesion
      let sxAcc = 0,
        szAcc = 0; // separation
      let axAcc = 0,
        azAcc = 0; // alignment
      let neighbours = 0;

      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const dx = px[j] - px[i];
        const dz = pz[j] - pz[i];
        const dSq = dx * dx + dz * dz;
        cxAcc += dx;
        czAcc += dz;
        axAcc += vx[j];
        azAcc += vz[j];
        neighbours++;
        if (dSq < SEP_DIST_SQ && dSq > 0.0001) {
          const inv = 1 / dSq;
          sxAcc -= dx * inv;
          szAcc -= dz * inv;
        }
      }

      if (neighbours > 0) {
        const inv = 1 / neighbours;
        vx[i] += cxAcc * inv * W_COH + sxAcc * W_SEP + axAcc * inv * W_ALI;
        vz[i] += czAcc * inv * W_COH + szAcc * W_SEP + azAcc * inv * W_ALI;
      }

      // Soft boundary: gentle pull back toward the orbit circle.
      const dist = Math.hypot(px[i], pz[i]) || 1;
      const dBound = dist - r;
      const inward = 0.012 * dBound;
      vx[i] -= (px[i] / dist) * inward;
      vz[i] -= (pz[i] / dist) * inward;

      // Clamp speed.
      const spd = Math.hypot(vx[i], vz[i]) || 1;
      if (spd > MAX_SPEED) {
        vx[i] = (vx[i] / spd) * MAX_SPEED;
        vz[i] = (vz[i] / spd) * MAX_SPEED;
      }
      if (spd < MIN_SPEED) {
        vx[i] = (vx[i] / spd) * MIN_SPEED;
        vz[i] = (vz[i] / spd) * MIN_SPEED;
      }
    }

    // --- integrate & animate each bird ---
    for (let i = 0; i < count; i++) {
      px[i] += vx[i] * dt;
      pz[i] += vz[i] * dt;

      const climb = Math.sin(t * 0.7 + i * 1.3) * 0.28 + Math.sin(t * 0.19 + i * 2.7) * 0.1;
      const glideEnv = Math.max(0.16, 0.56 + 0.56 * Math.sin(t * 0.52 + i * 1.9));
      const flap = Math.sin(t * 9.2 + i * 1.7) * 0.62 * glideEnv;

      const b = bs[i];
      const heading = Math.atan2(vx[i], vz[i]);
      b.position.set(px[i], y + climb, pz[i]);
      b.rotation.set(-Math.cos(t * 0.7 + i) * 0.12, heading, -0.22 - Math.cos(t * 0.8 + i) * 0.07);

      for (let c = 0; c < b.children.length; c++) {
        const w = b.children[c];
        const s = w.userData.s as number;
        if (s) w.rotation.z = s * flap;
      }
    }
  };
}

let carHeadlightMat: THREE.ShaderMaterial | null = null;
let carTaillightMat: THREE.ShaderMaterial | null = null;
let carPoolMat: THREE.ShaderMaterial | null = null;

/**
 * Headlight light pooling on a wet road. Gated on rain so dry scenes pay a
 * single discard, and on the night ramp so daytime traffic lays no glow.
 */
export function getCarPoolMat(): THREE.ShaderMaterial {
  if (carPoolMat) return carPoolMat;
  carPoolMat = new THREE.ShaderMaterial({
    uniforms: { uLit: WU.vehicleNightLit, uRain: WU.rain, uDY: WU.dy },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 wp = modelMatrix * vec4(position, 1.0);
        #endif
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uLit, uRain, uDY;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        if (uDY < 90.0 && vWorldPos.y > uDY && vWorldPos.y < 14.0) discard;
        float wet = smoothstep(0.3, 0.9, uRain);
        if (wet <= 0.004) discard;
        float lit = smoothstep(0.12, 0.8, uLit);
        if (lit <= 0.004) discard;
        vec2 c = (vUv - 0.5) * 2.0;
        float coneBase = max(0.0, 1.0 - abs(c.x));
        float cone = coneBase * coneBase * smoothstep(-0.1, 1.0, c.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float a = cone * wet * lit * 0.32;
        gl_FragColor = vec4(vec3(1.0, 0.88, 0.62) * a * 1.4, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    // One additive pass: three compiles a separate BackSide program for a
    // transparent DoubleSide material unless single-pass is forced.
    forceSinglePass: true,
    toneMapped: false,
  });
  carPoolMat.userData.sharedResource = true;
  carPoolMat.userData.noDissolve = true;
  return carPoolMat;
}

export function getCarHeadlightMat(): THREE.ShaderMaterial {
  if (carHeadlightMat) return carHeadlightMat;
  carHeadlightMat = new THREE.ShaderMaterial({
    uniforms: { uLit: WU.vehicleNightLit, uDY: WU.dy },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNorm;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 nObj = mat3(instanceMatrix) * normal;
        #else
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec3 nObj = normal;
        #endif
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vNorm = normalize(normalMatrix * nObj);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uLit, uDY;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNorm;
      varying vec3 vViewDir;
      void main() {
        if (uDY < 90.0 && vWorldPos.y > uDY && vWorldPos.y < 14.0) discard;
        float litVis = smoothstep(0.12, 0.85, uLit);
        if (litVis <= 0.005) discard;
        float axial = pow(clamp(vUv.y, 0.0, 1.0), 1.65) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
        float edge = pow(abs(dot(normalize(vNorm), normalize(vViewDir))), 1.4);
        float a = axial * edge * litVis * 0.24;
        vec3 col = mix(vec3(1.0, 0.90, 0.65), vec3(1.0, 0.97, 0.88), vUv.y);
        gl_FragColor = vec4(col * a * 1.4, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  });
  carHeadlightMat.userData.sharedResource = true;
  carHeadlightMat.userData.noDissolve = true;
  return carHeadlightMat;
}

export function getCarTaillightMat(): THREE.ShaderMaterial {
  if (carTaillightMat) return carTaillightMat;
  carTaillightMat = new THREE.ShaderMaterial({
    uniforms: { uLit: WU.vehicleNightLit, uDY: WU.dy },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 wp = modelMatrix * vec4(position, 1.0);
        #endif
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uLit, uDY;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        if (uDY < 90.0 && vWorldPos.y > uDY && vWorldPos.y < 14.0) discard;
        float litVis = smoothstep(0.12, 0.85, uLit);
        if (litVis <= 0.005) discard;
        float r = length((vUv - 0.5) * 2.0);
        if (r >= 1.0) discard;
        float glow = exp(-r * r * 3.8) * (1.0 - smoothstep(0.15, 1.0, r));
        float a = glow * litVis * 0.42;
        gl_FragColor = vec4(vec3(1.0, 0.16, 0.12) * a * 1.6, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  });
  carTaillightMat.userData.sharedResource = true;
  carTaillightMat.userData.noDissolve = true;
  return carTaillightMat;
}

export function car(col: string, sc = 0.5, withLights = true): THREE.Group {
  return createDetailedVehicle('sedan', col, sc, withLights);
}

/**
 * Drop vehicles onto whatever surface is directly beneath them.
 *
 * Road decks, plazas and terrain all change height along their length, so a
 * hand-authored Y for a car can leave it hovering over the asphalt (the
 * classic "cars flying in the air" look). This runs once per landmark build:
 * one downward ray per vehicle, snapped to the first surface it hits, so the
 * wheels always touch the road. Returns the number of vehicles moved.
 */
export function settleVehicles(root: THREE.Object3D, maxSnap = 1.2): number {
  const vehicles: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.userData && o.userData.isVehicle) vehicles.push(o);
  });
  if (!vehicles.length) return 0;
  root.updateMatrixWorld(true);
  const skip = new Set<THREE.Object3D>();
  for (const v of vehicles) v.traverse((o) => skip.add(o));
  const targets: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !o.visible || skip.has(o)) return;
    let cur: THREE.Object3D | null = o;
    let excluded = false;
    while (cur) {
      if (cur.userData?.noGroundHit) {
        excluded = true;
        break;
      }
      if (cur === root) break;
      cur = cur.parent;
    }
    if (!excluded) targets.push(m);
  });
  if (!targets.length) return 0;
  const ray = new THREE.Raycaster();
  ray.far = maxSnap * 2;
  const down = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();
  const worldPos = new THREE.Vector3();
  const parentScale = new THREE.Vector3();
  let moved = 0;
  for (const v of vehicles) {
    v.getWorldPosition(worldPos);
    origin.set(worldPos.x, worldPos.y + maxSnap, worldPos.z);
    ray.set(origin, down);
    const hits = groundHits(ray, targets);
    // Take the first hit at or below the wheels. Starting the cast `maxSnap`
    // above the car means a hairpin deck, a tunnel roof or an overhang above
    // it is found first, and settling onto that would lift the car into the
    // air — the exact defect this function exists to remove.
    let support: number | null = null;
    for (const hit of hits) {
      if (hit.point.y <= worldPos.y + 0.05) {
        support = hit.point.y;
        break;
      }
    }
    if (support === null) continue;
    const delta = support - worldPos.y;
    if (Math.abs(delta) < 1e-4) continue;
    const parent = v.parent ?? root;
    parent.updateWorldMatrix(true, false);
    parentScale.setFromMatrixScale(parent.matrixWorld);
    const sy = parentScale.y > 1e-6 ? parentScale.y : 1;
    v.position.y += delta / sy;
    moved++;
  }
  if (moved) root.updateMatrixWorld(true);
  return moved;
}

export function gondola(col: string): THREE.Group {
  const c = new THREE.Group();
  const b = M(col, 0.35, 0.45);
  const gl = MT('#bfe0ee', 0.65, 0.1, 0.5, true);
  const st = M('#6e747c', 0.38, 0.82);
  const trim = M('#1f2328', 0.75, 0.25);
  const wood = MWood('#7a5838', 0.78);

  // Overhead roller-grip cable bogie + guide pulley wheels at cable contact y = 0
  add(c, CB(0.11, 0.028, 0.036, 0.008), st, 0, 0.002, 0);
  for (const rx of [-0.036, 0.036]) {
    add(c, C(0.018, 0.018, 0.016, 10).rotateX(Math.PI / 2), trim, rx, 0.008, 0);
  }
  // Hanger arm + curved yoke saddle over cabin roof
  add(c, C(0.013, 0.015, 0.26, 8), st, 0, -0.13, 0);
  add(c, CB(0.16, 0.02, 0.032, 0.006), st, 0, -0.24, 0);
  // Stepped dome roof, rain gutter rim & vent cupola
  add(c, new THREE.SphereGeometry(0.172, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), b, 0, -0.3, 0);
  add(c, new THREE.TorusGeometry(0.172, 0.01, 8, 22).rotateX(Math.PI / 2), trim, 0, -0.3, 0);
  add(c, C(0.045, 0.052, 0.022, 12), st, 0, -0.135, 0);
  // Panoramic cabin glazing + 6 vertical window frame mullions + interior bench ring
  add(c, C(0.168, 0.168, 0.16, 20, 1, true), gl, 0, -0.38, 0);
  const mullionGeo = CB(0.012, 0.168, 0.012, 0.003);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const m = add(c, mullionGeo, trim, Math.cos(a) * 0.17, -0.38, Math.sin(a) * 0.17);
    m.rotation.y = -a;
  }
  add(c, C(0.115, 0.115, 0.026, 16), wood, 0, -0.43, 0);
  // Flared metallic lower hull pod & rubberized bumper rub-rail
  add(c, C(0.174, 0.146, 0.052, 20), b, 0, -0.472, 0);
  add(c, new THREE.TorusGeometry(0.174, 0.011, 8, 22).rotateX(Math.PI / 2), trim, 0, -0.456, 0);
  return c;
}

export function train(col: string): THREE.Group {
  const t = new THREE.Group();
  const b = M(col, 0.38, 0.42);
  const wn = M('#16202e', 0.08, 0.65);
  const wh = M('#15161a', 0.8);
  const rimMat = M('#9aa3ad', 0.35, 0.72);
  const st = M('#eae8e2', 0.55);
  const trimMat = M('#2b2f36', 0.72, 0.25);
  const hlMat = G('#fff2c0', 1.4);
  const tlMat = G('#e63939', 1.3);

  const cw = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12).rotateX(Math.PI / 2);
  const cRim = new THREE.CylinderGeometry(0.036, 0.036, 0.044, 10).rotateX(Math.PI / 2);

  const mk = (nose: boolean) => {
    const s = new THREE.Shape();
    s.moveTo(-0.4, 0.015);
    s.lineTo(-0.4, 0.295);
    if (nose) {
      s.lineTo(0.24, 0.295);
      s.lineTo(0.39, 0.22);
      s.lineTo(0.51, 0.115);
      s.lineTo(0.52, 0.022);
      s.lineTo(0.49, 0.015);
    } else {
      s.lineTo(0.4, 0.295);
      s.lineTo(0.4, 0.015);
    }
    s.closePath();
    return new THREE.ExtrudeGeometry(s, {
      depth: 0.28,
      bevelEnabled: true,
      bevelSize: 0.016,
      bevelThickness: 0.02,
      bevelSegments: 2,
    }).translate(0, 0.068, -0.14);
  };
  const A = mk(false);
  const N = mk(true);

  [-0.86, 0, 0.86].forEach((x, k) => {
    const isNose = k === 2;
    const isTail = k === 0;
    add(t, isNose ? N : A, b, x, 0, 0);
    // Recessed panoramic window strip + bright accent livery stripe
    add(t, CB(isNose ? 0.58 : 0.68, 0.072, 0.338, 0.01), wn, x - (isNose ? 0.06 : 0), 0.265, 0);
    add(t, CB(isNose ? 0.68 : 0.78, 0.024, 0.336, 0.006), st, x - (isNose ? 0.02 : 0), 0.175, 0);
    // Roof crown + cooling pods
    add(t, CB(isNose ? 0.66 : 0.78, 0.028, 0.29, 0.01), st, x - (isNose ? 0.06 : 0), 0.375, 0);
    add(t, CB(0.16, 0.022, 0.18, 0.008), st, x - (isNose ? 0.1 : 0.16), 0.4, 0);
    if (!isNose) add(t, CB(0.16, 0.022, 0.18, 0.008), st, x + 0.16, 0.4, 0);

    // Aerodynamic raked nose windscreen, destination header, cowcatcher apron & twin headlamps
    if (isNose) {
      const visor = add(t, CB(0.14, 0.078, 0.265, 0.014), wn, x + 0.33, 0.262, 0);
      visor.rotation.z = 0.62;
      add(t, CB(0.04, 0.022, 0.18, 0.005), trimMat, x + 0.26, 0.365, 0);
      add(t, CB(0.03, 0.032, 0.27, 0.008), trimMat, x + 0.525, 0.1, 0);
      add(t, CB(0.036, 0.024, 0.24, 0.006), rimMat, x + 0.508, 0.068, 0);
      for (const lz of [-0.09, 0.09]) {
        add(t, CB(0.016, 0.024, 0.044, 0.004), hlMat, x + 0.525, 0.14, lz);
      }
    } else if (isTail) {
      for (const lz of [-0.09, 0.09]) {
        add(t, CB(0.014, 0.026, 0.042, 0.004), tlMat, x - 0.415, 0.16, lz);
      }
    }

    // Center coach overhead diamond pantograph collector & ceramic insulator stacks
    if (k === 1) {
      for (const iz of [-0.08, 0.08]) {
        add(t, C(0.014, 0.018, 0.024, 8), rimMat, x, 0.4, iz);
      }
      const armA = add(t, CB(0.18, 0.012, 0.014, 0.003), trimMat, x - 0.06, 0.445, 0);
      armA.rotation.z = 0.48;
      const armB = add(t, CB(0.18, 0.012, 0.014, 0.003), trimMat, x + 0.06, 0.445, 0);
      armB.rotation.z = -0.48;
      add(t, CB(0.02, 0.012, 0.22, 0.003), rimMat, x, 0.49, 0);
    }

    // Side passenger door trim frames (disjoint narrow vertical jambs)
    for (const dx of [-0.22, 0.14]) {
      for (const s of [-1, 1]) {
        add(t, CB(0.014, 0.15, 0.012, 0.002), trimMat, x + dx, 0.21, s * 0.174);
      }
    }

    // Underbody bogie beam + axle damper hubs + 4 flanged wheels sitting at y = 0
    add(t, CB(0.62, 0.04, 0.25, 0.008), trimMat, x, 0.075, 0);
    for (const wx of [-0.26, 0.26]) {
      for (const z of [-0.13, 0.13]) {
        add(t, cw, wh, x + wx, 0.06, z);
        add(t, cRim, rimMat, x + wx, 0.06, z);
      }
    }
  });

  // Articulated accordion gangways joining cars
  for (const gx of [-0.43, 0.43]) {
    add(t, CB(0.08, 0.24, 0.24, 0.01), trimMat, gx, 0.22, 0);
  }

  mergeByMaterial(t);
  return t;
}

export function animal(col: string): THREE.Group {
  // Anatomy-driven quadruped (see builders/quadruped.ts). The old version was
  // a body ellipsoid on four straight cylinders with a box for a head, which
  // is exactly why the herds read as toys at close range.
  // Stands of grey-brown plains game read as impala-sized antelope.
  const a = buildQuadruped('impala', col).group;
  a.scale.setScalar(0.5);
  return a;
}

/** Greater flamingo (Phoenicopterus roseus): sculpted plumage, articulated S-neck, down-bent bill. */
export function flamingo(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  return buildHeroFlamingo(g, x, y, z, sc, ry);
}

/** Cape gannet seabird: sculpted golden head, tapered white body, articulated airfoil wings. */
export function seabird(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  return buildHeroSeabird(g, x, y, z, sc, ry);
}

/** Cape sugarbird: sculpted olive/amber plumage, down-curved bill, articulated tail plumes. */
export function sugarbird(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  return buildHeroSugarbird(g, x, y, z, sc, ry);
}

/** Bearded vulture: sculpted hooded ruff, hooked bill, articulated broad soaring wings. */
export function vulture(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  return buildHeroVulture(g, x, y, z, sc, ry);
}

/** Rock dassie (Procavia capensis): sculpted basking hyrax with animated ears & breath. */
export function dassie(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  return buildHeroDassie(g, x, y, z, sc, ry);
}

const qtUp = new THREE.Vector3(0, 1, 0);
const qtDir = new THREE.Vector3();

/** Dichotomous-branching Namaqua/Karoo Quiver Tree (Aloidendron dichotomum). */
export function quiverTree(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  seed = 0
): THREE.Group {
  const qt = new THREE.Group();
  qt.position.set(x, y, z);
  qt.scale.setScalar(sc);
  const bark = MBark('#bfa77a', 0.9, 0.035);
  const peelBark = MBark('#a38c60', 0.94, 0.04);
  const leaf = Mc('#6b8a50');
  const tipMat = Mc('#7fa05e');
  const rosetteGeo = coneGeo(0.032, 0.145, 5);
  const tipGeo = coneGeo(0.03, 0.13, 5);
  // Flared fibrous root collar & stepped bark peel bands up main bole
  add(qt, C(0.16, 0.23, 0.12, 10), peelBark, 0, 0.06, 0);
  add(qt, C(0.11, 0.16, 0.72, 10), bark, 0, 0.36, 0);
  for (const ry of [0.22, 0.42, 0.58]) {
    add(qt, C(0.145 - ry * 0.05, 0.155 - ry * 0.05, 0.042, 10), peelBark, 0, ry, 0);
  }

  const fork = (
    px: number,
    py: number,
    pz: number,
    dx: number,
    dy: number,
    dz: number,
    len: number,
    rad: number,
    depth: number,
    idx: number
  ) => {
    const ex = px + dx * len;
    const ey = py + dy * len;
    const ez = pz + dz * len;
    const seg = add(
      qt,
      C(rad * 0.76, rad, len, 7),
      bark,
      (px + ex) * 0.5,
      (py + ey) * 0.5,
      (pz + ez) * 0.5
    );
    qtDir.set(dx, dy, dz).normalize();
    seg.quaternion.setFromUnitVectors(qtUp, qtDir);
    if (depth <= 0) {
      for (let b = 0; b < 7; b++) {
        const a = (b / 7) * Math.PI * 2 + seed;
        const cone = add(
          qt,
          rosetteGeo,
          b % 2 ? tipMat : leaf,
          ex + Math.cos(a) * 0.032,
          ey + 0.04,
          ez + Math.sin(a) * 0.032
        );
        cone.rotation.set(Math.sin(a) * 0.68, 0, -Math.cos(a) * 0.68);
      }
      add(qt, tipGeo, tipMat, ex, ey + 0.065, ez);
      return;
    }
    const baseYaw = idx * 1.45 + seed * 1.7 + depth * 0.8;
    for (const s of [-1, 1]) {
      const yaw = baseYaw + s * 1.57;
      const nx = dx * 0.48 + Math.cos(yaw) * 0.54;
      const ny = Math.max(0.45, dy * 0.82);
      const nz = dz * 0.48 + Math.sin(yaw) * 0.54;
      const inv = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      fork(
        ex,
        ey,
        ez,
        nx * inv,
        ny * inv,
        nz * inv,
        len * 0.72,
        rad * 0.72,
        depth - 1,
        idx * 2 + (s > 0 ? 1 : 0)
      );
    }
  };

  for (let i = 0; i < 2; i++) {
    const a = seed + i * Math.PI;
    const dx = Math.cos(a) * 0.42;
    const dy = 0.9;
    const dz = Math.sin(a) * 0.42;
    const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    fork(0, 0.68, 0, dx * inv, dy * inv, dz * inv, 0.34, 0.085, 2, i + 1);
  }
  mergeByMaterial(qt);
  g.add(qt);
  return qt;
}

/** North-leaning spiny Namaqualand Halfmens (Pachypodium namaquanum). */
export function halfmensTree(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1
): THREE.Group {
  const hm = new THREE.Group();
  hm.position.set(x, y, z);
  hm.scale.setScalar(sc);
  const trunk = MBark('#7f8376', 0.92, 0.04);
  const spineRib = MBark('#5d6155', 0.94, 0.05);
  const head = Mc('#5e7d43');
  const col = add(hm, C(0.06, 0.11, 1.05, 10), trunk, 0, 0.52, -0.09);
  col.rotation.x = -0.26;
  // Longitudinal spiny tubercle rib ridges flanking column
  const ribGeo = C(0.011, 0.019, 0.94, 5);
  for (let r = 0; r < 6; r++) {
    const a = (r / 6) * Math.PI * 2;
    const rib = add(hm, ribGeo, spineRib, Math.cos(a) * 0.072, 0.52, -0.09 + Math.sin(a) * 0.072);
    rib.rotation.x = -0.26;
  }
  const leafGeo = coneGeo(0.036, 0.17, 5);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const lf = add(hm, leafGeo, head, Math.cos(a) * 0.062, 1.04, -0.22 + Math.sin(a) * 0.062);
    lf.rotation.set(-0.22 + Math.sin(a) * 0.58, 0, -Math.cos(a) * 0.58);
  }
  add(hm, sphereGeo(0.045, 8, 6), M('#a64838', 0.7), 0, 1.09, -0.24);
  add(hm, coneGeo(0.022, 0.075, 6), M('#c9684e', 0.68), 0, 1.13, -0.24);
  mergeByMaterial(hm);
  g.add(hm);
  return hm;
}

/** African bush elephant: seamless concave back, domed skull, ivory tusks, articulated trunk & ears. */
export function elephant(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  return buildHeroElephant(g, x, y, z, sc, ry);
}

/** African Penguin (Spheniscus demersus): seamless plumage, eye gland, articulated flippers. */
export function penguin(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  return buildHeroPenguin(g, x, y, z, sc, ry);
}

/** Southern Right Whale (Eubalaena australis): seamless rostrum, callosities, undulating fluke. */
export function whale(sc = 1): THREE.Group {
  return buildHeroWhale(sc);
}

/** St. Lucia Estuary Hippopotamus (Hippopotamus amphibius): sculpted wet muzzle & flicking ears. */
export function hippo(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  return buildHeroHippo(g, x, y, z, sc, ry);
}

/** Kgalagadi Gemsbok / Oryx (Oryx gazella) with spear horns & black flank stripe. */
export function gemsbok(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  // Full anatomical build with spear horns, black flank stripe and face mask.
  const gm = buildQuadruped('gemsbok').group;
  gm.position.set(x, y, z);
  gm.rotation.y = ry;
  gm.scale.setScalar(sc);
  g.add(gm);
  return gm;
}

export function boat(col: string, sc = 1): THREE.Group {
  const b = new THREE.Group();
  let hullGeo = geoCache.landmark_boat_hull_v2;
  if (!hullGeo) {
    // Plan-view tapered hull pointing along +X (extruded upward along +Y)
    const plan = new THREE.Shape();
    plan.moveTo(-0.48, -0.125);
    plan.lineTo(0.08, -0.152);
    plan.lineTo(0.36, -0.12);
    plan.lineTo(0.64, 0);
    plan.lineTo(0.36, 0.12);
    plan.lineTo(0.08, 0.152);
    plan.lineTo(-0.48, 0.125);
    plan.closePath();
    hullGeo = new THREE.ExtrudeGeometry(plan, {
      depth: 0.145,
      bevelEnabled: true,
      bevelSize: 0.016,
      bevelThickness: 0.016,
      bevelSegments: 2,
    });
    hullGeo.rotateX(Math.PI / 2);
    hullGeo.translate(0, 0.18, 0);
    hullGeo.computeVertexNormals();
    cacheGeo('landmark_boat_hull_v2', hullGeo);
  }
  const hullWhite = M('#f0eee8', 0.42);
  const accentMat = M(col, 0.52);
  const chromeMat = M('#d0d5db', 0.3, 0.85);
  const teakMat = MWood('#8a623c', 0.78);
  const cowlMat = M('#22262e', 0.45, 0.48);

  add(b, hullGeo, hullWhite);
  // Anti-fouling waterline boot stripe + raised bow bulwark rail
  add(b, CB(0.84, 0.028, 0.285, 0.008), accentMat, -0.02, 0.095, 0);
  // Teak foredeck + cockpit stern bench + bow anchor cleat
  add(b, CB(0.3, 0.022, 0.17, 0.008), teakMat, 0.18, 0.195, 0);
  add(b, CB(0.1, 0.032, 0.22, 0.008), teakMat, -0.37, 0.2, 0);
  add(b, CB(0.055, 0.018, 0.036, 0.004), chromeMat, 0.44, 0.2, 0);
  // Wheelhouse cabin + angled wrap-around windscreen & twin side portlights
  add(b, CB(0.4, 0.14, 0.21, 0.02), accentMat, -0.07, 0.255, 0);
  add(b, CB(0.38, 0.022, 0.23, 0.008), hullWhite, -0.07, 0.335, 0);
  let windshieldGeo = geoCache.landmark_boat_windshield_v1;
  if (!windshieldGeo) {
    windshieldGeo = CB(0.3, 0.065, 0.222, 0.01);
    windshieldGeo.userData.sharedResource = true;
    cacheGeo('landmark_boat_windshield_v1', windshieldGeo);
  }
  const windshieldMat = MT('#1c2a3a', 0.85, 0.15, 0.6);
  const windshield = add(b, windshieldGeo, windshieldMat, -0.04, 0.285, 0);
  windshield.rotation.z = -0.06;
  windshield.userData.instancedGlass = true;
  // Twin gunwale stainless grab rails
  for (const s of [-1, 1]) {
    add(b, C(0.006, 0.006, 0.34, 6).rotateZ(Math.PI / 2), chromeMat, 0.18, 0.225, s * 0.135);
  }
  // Funnel / lifebuoy stack, masthead radar dome & warm navigation beacon
  add(b, C(0.032, 0.044, 0.14, 10), M('#c8342d', 0.55), -0.17, 0.39, 0);
  add(b, C(0.038, 0.038, 0.018, 10), hullWhite, -0.17, 0.435, 0);
  add(b, C(0.012, 0.012, 0.2, 6), chromeMat, 0.02, 0.43, 0);
  add(b, C(0.032, 0.032, 0.018, 10), hullWhite, 0.02, 0.455, 0);
  add(b, sphereGeo(0.016, 8, 6), G('#ffdc96', 1.2), 0.02, 0.535, 0);
  // Stern outboard motor cowl
  add(b, CB(0.075, 0.11, 0.065, 0.015), cowlMat, -0.5, 0.19, 0);

  mergeByMaterial(b);
  b.userData.animatedProp = true;
  b.scale.setScalar(sc);
  return b;
}

export function sea(g: THREE.Object3D, c = '#1c6e91', shallow = '#2da8b8'): THREE.Mesh {
  // Square water plate — uncached because each site writes vertex bathymetry colors.
  const geo = new THREE.BoxGeometry(15.6, 0.1, 15.6);
  // Radial bathymetry vertex tinting for crisp shallows -> ocean navy gradient
  const cDeep = new THREE.Color(c);
  const cShal = new THREE.Color(shallow);
  const pos = geo.attributes.position;
  const cols: number[] = [];
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const r = Math.max(Math.abs(pos.getX(i)), Math.abs(pos.getZ(i)));
    const mix = Math.min(1, Math.max(0, (r - 2.0) / 5.4));
    tmp.copy(cShal).lerp(cDeep, mix);
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.12,
    metalness: 0.25,
  });
  waterize(mat);
  const mesh = add(g, geo, mat, 0, 0.05, 0);
  mesh.userData.isWaterSurface = true;
  return mesh;
}

interface ContactShadowSpec {
  x: number;
  y: number;
  z: number;
  r: number;
  op: number;
}

const contactShadowBatches = new WeakMap<THREE.Object3D, ContactShadowSpec[]>();
const contactShadowMaterials = new WeakMap<THREE.Object3D, THREE.MeshBasicMaterial>();
const contactShadowMeshes = new WeakMap<THREE.Object3D, THREE.Mesh>();
const csTmpBox = new THREE.Box3();
const csTmpSize = new THREE.Vector3();
const csTmpCenter = new THREE.Vector3();

function createContactShadowMaterial(): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    map: getSoftTexture(),
    color: '#060912',
    transparent: true,
    opacity: 1,
    depthWrite: false,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  mat.userData.noDissolve = true;
  mat.customProgramCacheKey = () => 'contact_shadow_v1';
  return mat;
}

export function stampContactShadow(
  g: THREE.Object3D,
  x: number,
  z: number,
  radius: number,
  opacity = 0.24,
  y = 0.014
): void {
  if (radius <= 0.02 || opacity <= 0.005) return;
  let list = contactShadowBatches.get(g);
  if (!list) {
    list = [];
    contactShadowBatches.set(g, list);
  }
  // Wider, lighter baked contact so the penumbra reads as a soft gradient
  // rather than a dark disc with a visible rim. The soft texture already has
  // an alpha falloff; enlarging the footprint is what actually softens it.
  list.push({ x, y, z, r: radius * 1.32, op: Math.min(0.28, opacity * 0.62) });
}

export function stampContactShadowsFromMeshes(g: THREE.Object3D): void {
  g.updateWorldMatrix(true, true);
  g.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh) return;
    if (obj.userData.noShadow || obj.userData.cannotReceiveAO) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat || mat.transparent || mat.depthWrite === false) return;

    if (obj.children.length === 0 && obj.geometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      if (!obj.geometry.boundingBox) return;
      csTmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
    } else {
      csTmpBox.setFromObject(obj);
    }
    if (csTmpBox.isEmpty()) return;
    csTmpBox.getSize(csTmpSize);
    csTmpBox.getCenter(csTmpCenter);

    const span = Math.max(csTmpSize.x, csTmpSize.z);
    // Cover tall towers and broad mountain masses too; the rim/sea plate are
    // far wider than 7.5 so they still cannot stamp themselves.
    if (span < 0.08 || span > 7.5 || csTmpSize.y < 0.06) return;
    if (csTmpBox.min.y < -0.35 || csTmpBox.min.y > 0.48) return;

    const r = Math.min(2.4, Math.max(0.18, span * 0.62));
    stampContactShadow(
      g,
      csTmpCenter.x,
      csTmpCenter.z,
      r,
      0.22,
      Math.max(0.014, csTmpBox.min.y + 0.012)
    );
  });
}

export function finalizeContactShadows(g: THREE.Object3D): void {
  const specs = contactShadowBatches.get(g);
  if (!specs || !specs.length) return;
  contactShadowBatches.delete(g);

  const count = specs.length;
  const positions = new Float32Array(count * 4 * 3);
  const uvs = new Float32Array(count * 4 * 2);
  const colors = new Float32Array(count * 4 * 4);
  const indices = new Uint16Array(count * 6);

  for (let i = 0; i < count; i++) {
    const s = specs[i];
    const vBase = i * 4;
    const pBase = vBase * 3;
    const uBase = vBase * 2;
    const cBase = vBase * 4;
    const iBase = i * 6;

    positions[pBase] = s.x - s.r;
    positions[pBase + 1] = s.y;
    positions[pBase + 2] = s.z - s.r;

    positions[pBase + 3] = s.x + s.r;
    positions[pBase + 4] = s.y;
    positions[pBase + 5] = s.z - s.r;

    positions[pBase + 6] = s.x + s.r;
    positions[pBase + 7] = s.y;
    positions[pBase + 8] = s.z + s.r;

    positions[pBase + 9] = s.x - s.r;
    positions[pBase + 10] = s.y;
    positions[pBase + 11] = s.z + s.r;

    uvs[uBase] = 0;
    uvs[uBase + 1] = 0;
    uvs[uBase + 2] = 1;
    uvs[uBase + 3] = 0;
    uvs[uBase + 4] = 1;
    uvs[uBase + 5] = 1;
    uvs[uBase + 6] = 0;
    uvs[uBase + 7] = 1;

    for (let k = 0; k < 4; k++) {
      colors[cBase + k * 4] = 1;
      colors[cBase + k * 4 + 1] = 1;
      colors[cBase + k * 4 + 2] = 1;
      colors[cBase + k * 4 + 3] = s.op;
    }

    indices[iBase] = vBase;
    indices[iBase + 1] = vBase + 2;
    indices[iBase + 2] = vBase + 1;
    indices[iBase + 3] = vBase;
    indices[iBase + 4] = vBase + 3;
    indices[iBase + 5] = vBase + 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();

  const mat = createContactShadowMaterial();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 1;
  mesh.userData.noShadow = true;
  mesh.userData.cannotReceiveAO = true;
  mesh.userData.noGroundHit = true;
  g.add(mesh);

  contactShadowMaterials.set(g, mat);
  contactShadowMeshes.set(g, mesh);
}

export function setContactShadowFade(g: THREE.Object3D | null, alpha: number): void {
  if (!g) return;
  const mat = contactShadowMaterials.get(g);
  const mesh = contactShadowMeshes.get(g);
  if (!mat || !mesh) return;
  const clamped = Math.max(0, Math.min(1, alpha));
  mat.opacity = clamped;
  mesh.visible = clamped > 0.01;
}

/* ------------------------------------------------------------------ */
/* Batch 2 — human-scale figures + named botanical species             */
/*                                                                      */
/* Every builder below is a self-contained, mergeByMaterial-finished    */
/* group placed with the shared (g, x, y, z, sc, ry) convention. They    */
/* use only the cached M()/MBark() materials and the existing add()/     */
/* C()/CB() helpers, so a whole crowd or grove collapses to one mesh    */
/* per material and never adds a light or a per-frame update.           */
/* ------------------------------------------------------------------ */

function kitHolder(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc: number,
  ry: number
): THREE.Group {
  const holder = new THREE.Group();
  holder.position.set(x, y, z);
  holder.rotation.y = ry;
  holder.scale.setScalar(sc > 0 ? sc : 1);
  g.add(holder);
  return holder;
}

/**
 * A low-poly person whose silhouette survives being a hundred pixels tall.
 *
 * At diorama framing a 1.7 m figure is barely 100 px and the head is about 15,
 * so anatomy is worthless and *silhouette* is everything: the shoulder line,
 * the gap under an arm, the taper of a trouser leg, the lean of a stride.
 * The old figure was a barrel on four cylinders with one pose. This one follows
 * the 7.5-head canon, pivots at separate hip and shoulder joints, carries five
 * poses, and has a sole that actually sits on Y = 0.
 *
 * Every part shares one cached material, so a whole crowd still collapses to a
 * single mesh per site. `markGrounded()` hands the soles to the engine's settle
 * stage, so a figure placed on a terraced plaza stands on the terrace.
 */
export const PERSON_HEIGHT_SCALE = 0.2;

type PersonRole = 'skin' | 'coat' | 'trouser' | 'shoe' | 'hair' | 'belt';
interface PersonPartGeo {
  role: PersonRole;
  geo: THREE.BufferGeometry;
}

const PERSON_POSE_CACHE = new Map<string, PersonPartGeo[]>();
const PERSON_SKINS = ['#c08a63', '#8d5a3b', '#e0b48c', '#a8714b'];
const PERSON_COATS = ['#2f3237', '#3d4a60', '#6b3a33', '#4b5546', '#8b7f6a', '#24262b'];
const PERSON_TROUSERS = ['#3b3f45', '#2a2d33', '#57534a', '#33384a'];
const PERSON_HAIRS = ['#221a14', '#4a3524', '#6b6157', '#141414'];
const PERSON_GROUND_POINTS = [
  { x: -0.085, y: 0, z: -0.055 },
  { x: 0.085, y: 0, z: -0.055 },
  { x: -0.085, y: 0, z: 0.075 },
  { x: 0.085, y: 0, z: 0.075 },
] as const;

let personRoleMats: Record<PersonRole, THREE.MeshBasicMaterial> | null = null;
function getPersonRoleMats(): Record<PersonRole, THREE.MeshBasicMaterial> {
  if (!personRoleMats) {
    personRoleMats = {
      skin: new THREE.MeshBasicMaterial(),
      coat: new THREE.MeshBasicMaterial(),
      trouser: new THREE.MeshBasicMaterial(),
      shoe: new THREE.MeshBasicMaterial(),
      hair: new THREE.MeshBasicMaterial(),
      belt: new THREE.MeshBasicMaterial(),
    };
  }
  return personRoleMats;
}

function getPersonPoseParts(pose: number, hasBun: boolean): PersonPartGeo[] {
  const key = `${pose}_${hasBun ? 1 : 0}`;
  const cached = PERSON_POSE_CACHE.get(key);
  if (cached) return cached;

  const roles = getPersonRoleMats();
  const tpl = new THREE.Group();
  const walk = pose === 1 ? 1 : 0;
  const stride = walk ? 0.115 : 0;

  add(tpl, CB(0.24, 0.15, 0.17, 0.04), roles.trouser, 0, 0.93, 0);
  add(tpl, C(0.155, 0.195, 0.3, 10), roles.coat, 0, 1.14, 0);
  add(tpl, C(0.185, 0.205, 0.11, 10), roles.coat, 0, 1.0, 0).scale.set(1.02, 1, 0.92);
  add(tpl, CB(0.205, 0.028, 0.15, 0.012), roles.belt, 0, 0.978, 0);
  add(tpl, sphereGeo(0.2, 12, 8), roles.coat, 0, 1.3, 0).scale.set(1, 0.5, 0.72);
  // Coat collar + pose-specific accessories (hiker daypack / sun hat)
  add(tpl, C(0.085, 0.105, 0.048, 10), roles.coat, 0, 1.385, 0);
  if (pose === 1 || pose === 2) {
    add(tpl, CB(0.19, 0.25, 0.11, 0.028), roles.belt, 0, 1.18, -0.145);
    add(tpl, CB(0.15, 0.075, 0.06, 0.015), roles.coat, 0, 1.13, -0.195);
  }
  add(tpl, C(0.046, 0.05, 0.1, 8), roles.skin, 0, 1.43, 0.008);

  add(tpl, sphereGeo(0.098, 12, 10), roles.skin, 0, 1.555, 0.006).scale.set(0.92, 1.1, 0.98);
  add(tpl, sphereGeo(0.062, 10, 8), roles.skin, 0, 1.487, 0.022).scale.set(0.86, 0.7, 0.9);
  add(tpl, coneGeo(0.02, 0.045, 6), roles.skin, 0, 1.552, 0.098).rotation.x = Math.PI / 2;
  const hair = add(tpl, sphereGeo(0.097, 12, 9), roles.hair, 0, 1.566, -0.012);
  hair.scale.set(1.01, 0.92, 1.02);
  hair.rotation.x = -0.16;
  if (pose === 4) {
    // Explorer wide-brimmed sun hat
    add(tpl, C(0.175, 0.185, 0.016, 12), roles.coat, 0, 1.628, -0.004);
    add(tpl, C(0.088, 0.104, 0.068, 12), roles.coat, 0, 1.662, -0.004);
    add(tpl, C(0.105, 0.105, 0.014, 12), roles.belt, 0, 1.64, -0.004);
  } else if (hasBun) {
    add(tpl, sphereGeo(0.034, 8, 6), roles.hair, 0, 1.612, -0.082).scale.set(1, 1, 1.1);
  }
  for (const side of [-1, 1]) {
    add(tpl, sphereGeo(0.024, 8, 6), roles.skin, side * 0.088, 1.556, -0.004).scale.set(
      0.45,
      1,
      0.75
    );
    const hip = new THREE.Group();
    hip.position.set(side * 0.082, 0.9, 0);
    hip.rotation.x = side > 0 ? stride : -stride;
    tpl.add(hip);
    add(hip, C(0.072, 0.058, 0.44, 8), roles.trouser, 0, -0.22, 0);
    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    knee.rotation.x = walk ? -stride * 1.4 : 0;
    hip.add(knee);
    add(knee, C(0.054, 0.041, 0.4, 8), roles.trouser, 0, -0.2, 0);
    add(knee, CB(0.088, 0.115, 0.062, 0.024), roles.shoe, 0, -0.418, 0.038).rotation.y =
      side * 0.06;

    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.195, 1.3, 0);
    shoulder.rotation.x =
      (walk ? (side > 0 ? -stride * 1.5 : stride * 1.5) : 0) + (pose === 4 ? 0.55 : 0);
    shoulder.rotation.z = side * (pose === 3 ? 0.16 : 0.07);
    tpl.add(shoulder);
    add(shoulder, C(0.05, 0.043, 0.3, 8), roles.coat, 0, -0.15, 0);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.3, 0);
    elbow.rotation.x = pose === 2 && side > 0 ? -1.9 : walk ? -0.35 : -0.12;
    elbow.rotation.z = side * (pose === 3 ? 0.12 : 0);
    shoulder.add(elbow);
    add(elbow, C(0.041, 0.034, 0.28, 8), roles.coat, 0, -0.14, 0);
    add(elbow, sphereGeo(0.043, 8, 6), roles.skin, 0, -0.3, 0);
  }

  mergeDescendantMeshesByMaterial(tpl);
  const roleMap = new Map<THREE.Material, PersonRole>([
    [roles.skin, 'skin'],
    [roles.coat, 'coat'],
    [roles.trouser, 'trouser'],
    [roles.shoe, 'shoe'],
    [roles.hair, 'hair'],
    [roles.belt, 'belt'],
  ]);
  const parts: PersonPartGeo[] = [];
  for (const child of tpl.children) {
    if (!(child instanceof THREE.Mesh)) continue;
    const role = roleMap.get(child.material as THREE.Material);
    if (!role) continue;
    child.geometry.userData.sharedResource = true;
    parts.push({ role, geo: child.geometry });
  }
  PERSON_POSE_CACHE.set(key, parts);
  return parts;
}

export function person(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const effectiveScale = (sc > 0 ? sc : 1) * PERSON_HEIGHT_SCALE;
  const h = kitHolder(g, x, y, z, effectiveScale, ry);
  const seed = Math.abs(x * 31.7 + z * 17.3 + sc * 97.1 + ry * 13.9);
  const vi = Math.floor(seed) % 6;
  const u = Math.floor(seed * 0.37);
  const pose = Math.floor(Math.abs(ry) * 13 + sc * 47) % 5;
  const mats: Record<PersonRole, THREE.MeshStandardMaterial> = {
    skin: M(PERSON_SKINS[vi % PERSON_SKINS.length], 0.72),
    coat: M(PERSON_COATS[vi], 0.88),
    trouser: M(PERSON_TROUSERS[u % PERSON_TROUSERS.length], 0.9),
    shoe: M('#17181a', 0.55),
    hair: M(PERSON_HAIRS[(vi + u) % PERSON_HAIRS.length], 0.82),
    belt: M('#1b1c1f', 0.6),
  };
  const parts = getPersonPoseParts(pose, vi % 3 === 0);
  for (let i = 0; i < parts.length; i++) {
    h.add(new THREE.Mesh(parts[i].geo, mats[parts[i].role]));
  }
  h.name = 'person';
  markGrounded(h, 'person', [...PERSON_GROUND_POINTS]);
  h.userData.personPose = pose;
  return h;
}

/**
 * Seated storytelling figure (e.g., resting on a deck, stone wall, or bench)
 * with bent legs, relaxed leaning torso, and optional open field journal.
 */
export function seatedPerson(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0,
  opts: { holdingBook?: boolean } = {}
): THREE.Group {
  const effectiveScale = (sc > 0 ? sc : 1) * PERSON_HEIGHT_SCALE;
  const h = kitHolder(g, x, y, z, effectiveScale, ry);
  const seed = Math.abs(x * 29.3 + z * 19.7 + sc * 73.1 + ry * 11.3);
  const vi = Math.floor(seed) % 6;
  const u = Math.floor(seed * 0.41);
  const skinMat = M(PERSON_SKINS[vi % PERSON_SKINS.length], 0.72);
  const coatMat = M(PERSON_COATS[vi], 0.88);
  const trouserMat = M(PERSON_TROUSERS[u % PERSON_TROUSERS.length], 0.9);
  const shoeMat = M('#17181a', 0.55);
  const hairMat = M(PERSON_HAIRS[(vi + u) % PERSON_HAIRS.length], 0.82);

  // Pelvis & bent torso leaning subtly forward
  add(h, CB(0.26, 0.16, 0.22, 0.045), trouserMat, 0, 0.09, 0);
  const torso = new THREE.Group();
  torso.position.set(0, 0.16, 0.02);
  torso.rotation.x = opts.holdingBook ? 0.24 : 0.08;
  h.add(torso);
  add(torso, C(0.155, 0.195, 0.36, 10), coatMat, 0, 0.2, 0);
  add(torso, sphereGeo(0.195, 12, 8), coatMat, 0, 0.38, 0).scale.set(1, 0.48, 0.72);
  add(torso, C(0.046, 0.05, 0.09, 8), skinMat, 0, 0.46, 0.01);
  const head = new THREE.Group();
  head.position.set(0, 0.57, 0.02);
  head.rotation.x = opts.holdingBook ? 0.36 : 0.06;
  torso.add(head);
  add(head, sphereGeo(0.098, 12, 10), skinMat, 0, 0, 0).scale.set(0.92, 1.08, 0.98);
  add(head, sphereGeo(0.096, 12, 9), hairMat, 0, 0.016, -0.016).scale.set(1.01, 0.92, 1.02);

  // Bent legs extending forward and resting flush along the deck
  for (const side of [-1, 1]) {
    add(h, CB(0.1, 0.1, 0.42, 0.03), trouserMat, side * 0.095, 0.08, 0.21).rotation.y =
      side * -0.14;
    add(h, CB(0.095, 0.125, 0.068, 0.024), shoeMat, side * 0.125, 0.045, 0.44).rotation.y =
      side * 0.08;

    const arm = new THREE.Group();
    arm.position.set(side * 0.19, 0.34, 0.02);
    arm.rotation.x = opts.holdingBook ? -0.95 : -0.45;
    arm.rotation.z = side * -0.12;
    torso.add(arm);
    add(arm, C(0.046, 0.038, 0.32, 8), coatMat, 0, -0.16, 0);
    add(arm, sphereGeo(0.042, 8, 6), skinMat, 0, -0.33, 0);
  }

  if (opts.holdingBook) {
    const cover = M('#3f6278', 0.84);
    const page = M('#f4eedc', 0.92);
    const book = new THREE.Group();
    book.position.set(0, 0.24, 0.3);
    book.rotation.x = -0.62;
    h.add(book);
    add(book, CB(0.26, 0.016, 0.19, 0.004), cover, 0, 0, 0);
    add(book, CB(0.115, 0.012, 0.17, 0.002), page, -0.062, 0.01, 0);
    add(book, CB(0.115, 0.012, 0.17, 0.002), page, 0.062, 0.01, 0);
  }

  h.name = 'seatedPerson';
  markGrounded(h, 'seatedPerson', [
    { x: 0, y: 0, z: 0 },
    { x: -0.12, y: 0, z: 0.25 },
    { x: 0.12, y: 0, z: 0.25 },
  ]);
  return h;
}

/**
 * Floating notched lily pads with delicate cream/pink lotus blossoms for calm
 * pools, fountains, and wetland dioramas.
 */
export function lilyPadCluster(
  g: THREE.Object3D,
  cx: number,
  y: number,
  cz: number,
  count = 10,
  spread = 0.65
): THREE.Group {
  const cluster = new THREE.Group();
  const padMat = M('#4a7a3a', 0.62, 0.04);
  const padDark = M('#3a6630', 0.65, 0.04);
  const petalMat = M('#fff4ef', 0.52);
  const coreMat = M('#f2c14e', 0.65);
  const padGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.012, 14, 1, false, 0.3, Math.PI * 1.82);

  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + cx * 1.7 + cz * 0.9;
    const r = Math.sqrt((i + 0.5) / count) * spread;
    const px = cx + Math.cos(a) * r;
    const pz = cz + Math.sin(a) * r;
    const sc = 0.72 + R(i * 11.3 + 4.1) * 0.48;
    const pad = add(cluster, padGeo, i % 2 === 0 ? padMat : padDark, px, y + 0.006, pz);
    pad.rotation.y = a * 1.3;
    pad.scale.setScalar(sc);

    if (i % 3 === 0) {
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        const pet = add(
          cluster,
          sphereGeo(0.032, 8, 6),
          petalMat,
          px + Math.cos(pa) * 0.038,
          y + 0.022,
          pz + Math.sin(pa) * 0.038
        );
        pet.scale.set(0.85, 0.35, 1.35);
        pet.rotation.set(-0.22, -pa, 0);
      }
      add(cluster, sphereGeo(0.026, 8, 6), coreMat, px, y + 0.032, pz);
    }
  }
  const merged = mergeByMaterial(cluster);
  markNoGroundHit(merged);
  g.add(merged);
  return merged;
}

function finishFlora(h: THREE.Group, extraHideMat?: THREE.Material): THREE.Group {
  const built = mergeByMaterial(h);
  if (extraHideMat && !isSpeciesBlooming(getSeasonMonth(), 'jacaranda')) {
    built.children.forEach((c) => {
      if (c instanceof THREE.Mesh && c.material === extraHideMat) c.visible = false;
    });
  }
  markNoGroundHit(built);
  return built;
}

/** Low Peninsula fynbos shrub: wind-swept restios with ochre flower tips. */
export function fynbos(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = kitHolder(g, x, y, z, sc, ry);
  const green = Mc('#5c783f');
  const midGreen = Mc('#6f8c4a');
  const bloom = M('#cf9652', 0.88);
  const stem = add(h, C(0.032, 0.056, 0.25, 6), MBark('#7c6244', 0.92, 0.02), 0.01, 0.125, 0);
  stem.rotation.z = -0.07;
  for (let i = 0; i < 5; i++) {
    const a = i * 2.39996 + ry * 0.3 + (R(i * 3.1 + 7) - 0.5) * 0.35;
    const rad = 0.08 + R(i * 5.7) * 0.09;
    const lobe = add(
      h,
      icoGeo(0.12 + R(i * 7.3) * 0.05, 0),
      i % 2 ? midGreen : green,
      Math.cos(a) * rad + 0.02,
      0.2 + R(i * 2.9) * 0.09,
      Math.sin(a) * rad
    );
    lobe.scale.set(1.15, 0.78 + R(i + 4) * 0.24, 0.95);
    lobe.rotation.y = a;
  }
  const stemGeo = C(0.007, 0.011, 0.31, 5);
  const tipGeo = sphereGeo(0.034, 6, 4);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39996 + 0.6 + (R(i * 4.3 + 2) - 0.5) * 0.3;
    const r = 0.11 + R(i * 6.1) * 0.09;
    const px = Math.cos(a) * r + 0.02;
    const pz = Math.sin(a) * r;
    const leanX = -Math.sin(a) * (0.14 + R(i + 9) * 0.14);
    const leanZ = Math.cos(a) * (0.14 + R(i + 11) * 0.14) - 0.08;
    add(h, stemGeo, green, px, 0.33 + R(i + 13) * 0.04, pz).rotation.set(leanX, 0, leanZ);
    add(h, tipGeo, bloom, px * 1.28 + 0.02, 0.48 + R(i + 17) * 0.06, pz * 1.28);
  }
  return finishFlora(h);
}

/** Silver tree: layered silvery foliage whorls above a forked, leaning bole. */
export function silverTree(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = kitHolder(g, x, y, z, sc, ry);
  const bark = MBark('#4c3b2c', 0.94, 0.03);
  const silver = Mc('#9da98a');
  const shaded = Mc('#647850');
  add(h, C(0.068, 0.105, 0.14, 7), bark, 0, 0.07, 0);
  const trunk = add(h, C(0.046, 0.078, 0.62, 7), bark, 0.02, 0.31, 0);
  trunk.rotation.z = -0.05;
  const forkGeo = C(0.017, 0.032, 0.38, 6);
  for (let i = 0; i < 4; i++) {
    const a = i * 2.39996 + ry + (R(i * 4.1) - 0.5) * 0.3;
    const tilt = 0.42 + R(i * 3.7) * 0.26;
    add(
      h,
      forkGeo,
      bark,
      Math.cos(a) * 0.08 + 0.02,
      0.49 + (i % 2) * 0.05,
      Math.sin(a) * 0.08
    ).rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39996 + ry * 0.4 + (R(i * 7.1) - 0.5) * 0.25;
    const r = i === 5 ? 0.03 : 0.09 + R(i * 5.3) * 0.08;
    const whorl = add(
      h,
      coneGeo(0.18 - i * 0.014 + R(i) * 0.02, 0.28 + R(i + 2) * 0.05, 6),
      i % 2 ? shaded : silver,
      Math.cos(a) * r + 0.02,
      0.6 + i * 0.075,
      Math.sin(a) * r
    );
    whorl.rotation.set(Math.sin(a) * 0.12, a, -Math.cos(a) * 0.12);
  }
  add(h, coneGeo(0.12, 0.24, 6), silver, 0.02, 1.07, 0);
  return finishFlora(h);
}

/** Protea: cupped involucre bract rings around velvety ochre-pink King Protea flower heads. */
export function protea(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = kitHolder(g, x, y, z, sc, ry);
  const leaf = Mc('#4e6b39');
  const petal = M('#c98c86', 0.86);
  const outerBract = M('#b56b6c', 0.84);
  const coreCol = M('#e3c99c', 0.92);
  add(h, C(0.024, 0.036, 0.46, 6), MBark('#5e4a32', 0.94, 0.02), 0, 0.23, 0);
  const lfGeo = coneGeo(0.068, 0.3, 4);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39996 + ry + (R(i * 3.9) - 0.5) * 0.25;
    const tilt = 0.72 + R(i * 6.7) * 0.28;
    add(
      h,
      lfGeo,
      leaf,
      Math.cos(a) * (0.06 + R(i) * 0.04),
      0.22 + (i % 2) * 0.05,
      Math.sin(a) * (0.06 + R(i) * 0.04)
    ).rotation.set(Math.sin(a) * tilt, a, -Math.cos(a) * tilt);
  }
  const cupGeo = coneGeo(0.082, 0.11, 7);
  const coreGeo = sphereGeo(0.066, 7, 5);
  const petalGeo = coneGeo(0.032, 0.14, 5);
  const heads: readonly [number, number, number, number][] = [
    [-0.08, 0.5, -0.02, 0.14],
    [0.09, 0.55, 0.04, -0.18],
    [-0.01, 0.45, 0.09, 0.22],
  ];
  heads.forEach(([bx, by, bz, tilt], i) => {
    const s = i === 2 ? 0.78 : 1;
    const cup = add(h, cupGeo, outerBract, bx, by - 0.02 * s, bz);
    cup.rotation.set(tilt * 0.6 + Math.PI, i * 1.1, tilt);
    cup.scale.setScalar(s);
    const core = add(h, coreGeo, coreCol, bx, by + 0.025 * s, bz);
    core.scale.set(0.95 * s, 0.78 * s, 0.95 * s);
    for (let p = 0; p < 7; p++) {
      const a = (p / 7) * Math.PI * 2 + i * 0.4;
      const bract = add(
        h,
        petalGeo,
        p % 2 === 0 ? petal : outerBract,
        bx + Math.cos(a) * 0.058 * s,
        by + 0.018 * s,
        bz + Math.sin(a) * 0.058 * s
      );
      bract.scale.setScalar(s);
      bract.rotation.set(Math.sin(a) * 0.58 + tilt * 0.4, a, -Math.cos(a) * 0.58 + tilt);
    }
  });
  return finishFlora(h);
}

/** Marula: stout bleached bole, crooked limbs, spreading crown and fruit. */
export function marula(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = kitHolder(g, x, y, z, sc, ry);
  const bark = MBark('#89745a', 0.94, 0.03);
  const leaf = M('#4d6f38', 0.93);
  const lit = M('#608546', 0.91);
  const fruit = M('#c8a23c', 0.82);
  add(h, C(0.072, 0.12, 0.66, 8), bark, 0, 0.33, 0);
  add(h, C(0.15, 0.19, 0.14, 8), bark, 0, 0.07, 0);
  const limbGeo = C(0.018, 0.034, 0.42, 6);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.39996 + ry + (R(i * 4.7) - 0.5) * 0.25;
    const tilt = 0.62 + R(i * 3.1) * 0.3;
    add(
      h,
      limbGeo,
      bark,
      Math.cos(a) * 0.11,
      0.6 + (i % 2) * 0.05,
      Math.sin(a) * 0.11
    ).rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
  }
  const crownIco = icoGeo(0.23, 0);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.39996 + 0.4;
    const rad = i === 4 ? 0.04 : 0.15 + R(i * 8.3) * 0.09;
    const lobe = add(
      h,
      crownIco,
      i % 2 ? lit : leaf,
      Math.cos(a) * rad,
      0.8 + R(i * 2.7) * 0.14,
      Math.sin(a) * rad
    );
    lobe.scale.set(1.1 + R(i + 5) * 0.2, 0.78 + R(i + 9) * 0.18, 0.98 + R(i + 12) * 0.2);
    lobe.rotation.y = a;
  }
  const fruitGeo = sphereGeo(0.048, 6, 5);
  add(h, fruitGeo, fruit, 0.15, 0.71, 0.11);
  add(h, fruitGeo, fruit, -0.13, 0.77, -0.09);
  return finishFlora(h);
}

/** Yellowwood: tall fluted bole with irregular tiered conifer boughs. */
export function yellowwood(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = kitHolder(g, x, y, z, sc, ry);
  const bark = MBark('#544232', 0.94, 0.03);
  const leaf = M('#38663c', 0.92);
  const lit = M('#47784a', 0.91);
  add(h, C(0.075, 0.105, 0.16, 7), bark, 0, 0.08, 0);
  add(h, C(0.042, 0.074, 0.96, 8), bark, 0, 0.48, 0);
  const boughGeo = C(0.013, 0.025, 0.38, 5);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39996 + ry * 0.4 + (R(i * 6.3) - 0.5) * 0.28;
    const tilt = 0.8 + R(i * 5.1) * 0.25;
    add(h, boughGeo, bark, Math.cos(a) * 0.085, 0.56 + i * 0.085, Math.sin(a) * 0.085).rotation.set(
      Math.sin(a) * tilt,
      0,
      -Math.cos(a) * tilt
    );
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 2.39996 + 0.5;
    const offset = i === 3 ? 0 : 0.03 + R(i + 2) * 0.03;
    const tier = add(
      h,
      coneGeo(0.26 - i * 0.045, 0.36 + (i === 3 ? 0.04 : 0), 7),
      i % 2 ? lit : leaf,
      Math.cos(a) * offset,
      0.78 + i * 0.145,
      Math.sin(a) * offset
    );
    tier.rotation.set((R(i + 7) - 0.5) * 0.08, a, (R(i + 9) - 0.5) * 0.08);
  }
  return finishFlora(h);
}

/** Jacaranda with asymmetric violet blossom shell gated on season month. */
export function jacaranda(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = kitHolder(g, x, y, z, sc, ry);
  const bark = MBark('#5b4636', 0.94, 0.03);
  const leaf = M('#557245', 0.92);
  const bloom = M('#9a63d6', 0.88);
  bloom.userData.seasonalSpecies = 'jacaranda';
  add(h, C(0.085, 0.115, 0.15, 7), bark, 0, 0.075, 0);
  add(h, C(0.052, 0.084, 0.72, 8), bark, 0, 0.36, 0);
  const limbGeo = C(0.019, 0.034, 0.42, 6);
  for (let i = 0; i < 4; i++) {
    const a = i * 2.39996 + ry + (R(i * 4.9) - 0.5) * 0.24;
    const tilt = 0.54 + R(i * 3.7) * 0.24;
    add(
      h,
      limbGeo,
      bark,
      Math.cos(a) * 0.09,
      0.58 + (i % 2) * 0.05,
      Math.sin(a) * 0.09
    ).rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996 + 0.3 + (R(i * 5.1) - 0.5) * 0.22;
    const r = 0.18 + R(i * 7.7) * 0.22;
    const lobe = add(
      h,
      icoGeo(0.22 + (R(i + 4) - 0.5) * 0.06, 0),
      leaf,
      Math.cos(a) * r,
      0.84 + R(i * 9.1) * 0.18,
      Math.sin(a) * r
    );
    lobe.scale.set(1.08, 0.76 + R(i + 8) * 0.22, 1.02);
    lobe.rotation.y = a;
  }
  const bloomGeo = icoGeo(0.18, 0);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996 + 0.9 + (R(i * 6.7) - 0.5) * 0.24;
    const r = 0.15 + R(i * 3.3) * 0.21;
    const b = add(h, bloomGeo, bloom, Math.cos(a) * r, 0.96 + R(i * 4.1) * 0.15, Math.sin(a) * r);
    b.scale.set(1.1, 0.75 + R(i + 2) * 0.2, 1);
  }
  add(h, icoGeo(0.29, 0), bloom, 0.03, 1.1, -0.02).scale.set(1.06, 0.68, 0.96);
  const carpetGeo = C(0.23, 0.23, 0.008, 9);
  for (let i = 0; i < 2; i++) {
    add(h, carpetGeo, bloom, i ? 0.16 : -0.14, 0.012, i ? 0.09 : -0.13);
  }
  return finishFlora(h, bloom);
}

/** Camel thorn: crooked forked bole under an organic flat savanna canopy. */
export function camelthorn(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = kitHolder(g, x, y, z, sc, ry);
  const bark = MBark('#6b5a45', 0.95, 0.03);
  const canopy = M('#5b7040', 0.94);
  const shade = M('#425834', 0.95);
  add(h, C(0.08, 0.12, 0.14, 7), bark, 0, 0.07, 0);
  const trunk = add(h, C(0.052, 0.098, 0.62, 8), bark, 0.015, 0.31, 0);
  trunk.rotation.z = -0.06;
  const forkGeo = C(0.015, 0.03, 0.39, 6);
  for (let i = 0; i < 4; i++) {
    const a = i * 2.39996 + ry + (R(i * 5.9) - 0.5) * 0.28;
    const tilt = 0.92 + R(i * 4.3) * 0.26;
    add(
      h,
      forkGeo,
      bark,
      Math.cos(a) * 0.1 + 0.015,
      0.62 + (i % 2) * 0.04,
      Math.sin(a) * 0.1
    ).rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
  }
  const tuftGeo = sphereGeo(0.2, 8, 5);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.39996 + 0.35 + (R(i * 7.9) - 0.5) * 0.25;
    const rad = i === 5 ? 0.04 : 0.2 + R(i * 3.1) * 0.11;
    const t = add(
      h,
      tuftGeo,
      i % 2 ? canopy : shade,
      Math.cos(a) * rad + 0.02,
      0.86 + R(i * 2.3) * 0.06,
      Math.sin(a) * rad
    );
    t.scale.set(1.08 + R(i + 5) * 0.22, 0.28 + R(i + 7) * 0.08, 0.96 + R(i + 9) * 0.22);
    t.rotation.y = a;
  }
  add(h, sphereGeo(0.22, 8, 5), canopy, 0.02, 0.93, 0).scale.set(1.12, 0.28, 0.96);
  return finishFlora(h);
}

/** Milkwood: wind-sculpted coastal evergreen with asymmetric gnarly crown. */
export function milkwood(
  g: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sc = 1,
  ry = 0
): THREE.Group {
  const h = kitHolder(g, x, y, z, sc, ry);
  const bark = MBark('#5d4c3a', 0.94, 0.02);
  const leaf = M('#3f6a45', 0.82);
  const lit = M('#688a56', 0.78);
  add(h, C(0.088, 0.13, 0.14, 7), bark, 0, 0.07, 0);
  // Subtle coastal wind lean (+X)
  const trunk = add(h, C(0.056, 0.105, 0.58, 8), bark, 0.035, 0.29, 0);
  trunk.rotation.z = -0.13;
  const limbGeo = C(0.018, 0.032, 0.34, 6);
  for (let i = 0; i < 4; i++) {
    const a = i * 2.39996 + ry + (R(i * 4.1) - 0.5) * 0.3;
    const tilt = 0.58 + R(i * 5.7) * 0.24;
    add(
      h,
      limbGeo,
      bark,
      Math.cos(a) * 0.08 + 0.055,
      0.57 + (i % 2) * 0.05,
      Math.sin(a) * 0.08
    ).rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt - 0.15);
  }
  const crownIco = icoGeo(0.19, 0);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996 + 0.2 + (R(i * 6.9) - 0.5) * 0.25;
    const rad = i === 6 ? 0.04 : 0.14 + R(i * 3.7) * 0.09;
    const lobe = add(
      h,
      crownIco,
      i % 2 ? leaf : lit,
      Math.cos(a) * rad + 0.07,
      0.76 + R(i * 4.3) * 0.16,
      Math.sin(a) * rad
    );
    lobe.scale.set(1.12 + R(i + 2) * 0.2, 0.74 + R(i + 5) * 0.18, 0.98 + R(i + 8) * 0.16);
    lobe.rotation.y = a;
  }
  const topLobe = add(h, icoGeo(0.22, 0), lit, 0.08, 0.96, -0.02);
  topLobe.scale.set(1.15, 0.78, 1.02);
  return finishFlora(h);
}
