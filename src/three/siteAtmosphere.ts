import * as THREE from 'three';
import type { LandmarkBiome } from '../types/citylit';

/**
 * Engine-level atmosphere that wraps the hero diorama in a local weather shell.
 * It sits behind and around the landmark, so it works for any builder and can
 * fade between biomes without rebuilding landmark geometry.
 */
export type AtmosphereEffect =
  | 'ridgeFog'
  | 'heatHaze'
  | 'seaMist'
  | 'sprayMist'
  | 'dustHaze'
  | 'urbanSmog';

export interface AtmosphereSite {
  key: string;
  biome: LandmarkBiome;
}

export interface AtmosphereUpdateOptions {
  qualityIndex: number;
  motionScale: number;
  /** 0 = full day, 1 = night. */
  night: number;
  rain: number;
  fog: number;
  cover: number;
  wind: number;
  /** Scene fog colour, already tinted for the current time of day. */
  fogColor: THREE.Color;
  /** 1 = Studio mode (hides atmospheric mist & particles). */
  studioWeight?: number;
  /** Transient landmark-switch pulse (0..1) that gently startles birds and lifts ambient glow. */
  transitionPulse?: number;
}

export interface AtmosphereSceneController {
  root: THREE.Group;
  setSite: (site: AtmosphereSite | null) => void;
  setHidden: (hidden: boolean) => void;
  update: (dt: number, elapsed: number, options: AtmosphereUpdateOptions) => void;
  dispose: () => void;
}

type EffectWeights = Record<AtmosphereEffect, number>;

interface LayerSpec {
  effect: AtmosphereEffect;
  radius: number;
  height: number;
  y: number;
  /** Opacity multiplier for this individual ring. */
  base: number;
  /** Noise density multiplier for this individual ring. */
  density: number;
  /** Slow orbital drift, radians per second. */
  spin: number;
  seed: number;
  /** 0 = layered fog, 2 = rising heat shimmer. */
  mode: number;
  additive: boolean;
}

interface AtmosphereLayer {
  effect: AtmosphereEffect;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  spec: LayerSpec;
  tint: THREE.Color;
}

interface AtmosphereProfile {
  weights: EffectWeights;
}

const BIOME_EFFECTS: Record<LandmarkBiome, Partial<EffectWeights>> = {
  mountain: { ridgeFog: 0.82 },
  desert: { heatHaze: 0.95, dustHaze: 0.34 },
  waterfall: { sprayMist: 0.86, ridgeFog: 0.18 },
  coastal: { seaMist: 0.8 },
  wetland: { seaMist: 0.55, ridgeFog: 0.28 },
  savannah: { dustHaze: 0.5, heatHaze: 0.22 },
  urban: { urbanSmog: 0.36 },
};

/**
 * Named landmarks get a stronger, more characterful signature than their
 * biome default: Kgalagadi's heat shimmer, for example.
 */
const SITE_OVERRIDES: Record<string, Partial<EffectWeights>> = {
  'Table Mountain': { ridgeFog: 0.6 },
  'Sani Pass': { ridgeFog: 1 },
  'Drakensberg Amphitheatre': { ridgeFog: 0.7, sprayMist: 0.55 },
  'Three Rondavels': { ridgeFog: 0.9 },
  'Golden Gate Highlands': { ridgeFog: 0.55, dustHaze: 0.18 },
  'Kgalagadi Red Dunes': { heatHaze: 1.2, dustHaze: 0.34 },
  Richtersveld: { heatHaze: 1.05, dustHaze: 0.26 },
  'The Big Hole': { heatHaze: 0.55, dustHaze: 0.46 },
  'Augrabies Falls': { sprayMist: 0.72, heatHaze: 0.2 },
  'Bourke’s Luck Potholes': { sprayMist: 0.65 },
  'Gariep Dam': { seaMist: 0.38 },
  'Hartbeespoort Dam': { ridgeFog: 0.35 },
  'Storms River Mouth': { seaMist: 0.85 },
  'Knysna Heads': { seaMist: 0.78 },
  'Cape Point Lighthouse': { seaMist: 1, ridgeFog: 0.3 },
  'Hermanus Whale Watching': { seaMist: 0.95 },
  'iSimangaliso Wetland Park': { seaMist: 0.7, ridgeFog: 0.34 },
  'Kruger National Park': { dustHaze: 0.6, heatHaze: 0.28 },
};

const ATMOSPHERE_EFFECTS: readonly AtmosphereEffect[] = [
  'ridgeFog',
  'heatHaze',
  'seaMist',
  'sprayMist',
  'dustHaze',
  'urbanSmog',
];

function emptyWeights(): EffectWeights {
  return {
    ridgeFog: 0,
    heatHaze: 0,
    seaMist: 0,
    sprayMist: 0,
    dustHaze: 0,
    urbanSmog: 0,
  };
}

function smoothstep01(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function resolveProfile(site: AtmosphereSite | null): AtmosphereProfile {
  const weights = emptyWeights();
  if (!site) return { weights };

  const base = BIOME_EFFECTS[site.biome];
  for (const key of Object.keys(base) as AtmosphereEffect[]) {
    weights[key] = base[key] ?? 0;
  }
  const override = SITE_OVERRIDES[site.key];
  if (override) {
    for (const key of Object.keys(override) as AtmosphereEffect[]) {
      weights[key] = override[key] ?? 0;
    }
  }
  return { weights };
}

function effectOpacity(effect: AtmosphereEffect, options: AtmosphereUpdateOptions): number {
  const wet = Math.max(0, Math.min(1, options.rain));
  const dry = 1 - wet;
  const day = 1 - Math.max(0, Math.min(1, options.night));
  const fog = Math.max(0, Math.min(1, options.fog));
  const cover = Math.max(0, Math.min(1, options.cover));

  switch (effect) {
    case 'ridgeFog':
      // Rain thickens the bank near the plinth: a physical 'wet ground' reading.
      // Daylight thins it so the landmark palette reads as crisply as Places.
      return (0.55 + fog * 1.45 + cover * 0.18 + wet * 0.35) * (0.55 + 0.45 * day);
    case 'heatHaze':
      return dry * (0.22 + 0.78 * day) * (0.55 + 0.45 * (1 - cover));
    case 'dustHaze':
      return dry * (0.45 + 0.55 * day) * (0.55 + options.wind * 0.12);
    case 'seaMist':
      return (0.62 + fog * 0.95 + cover * 0.18) * (0.64 + 0.36 * day);
    case 'sprayMist':
      return 0.7 + cover * 0.3;
    case 'urbanSmog':
      return (0.58 + cover * 0.5) * (0.62 + 0.38 * day);
  }
}

export function createAtmosphereScene(scene: THREE.Scene): AtmosphereSceneController {
  const root = new THREE.Group();
  root.name = 'site-atmosphere';
  scene.add(root);

  const LAYER_SPECS: Array<LayerSpec & { color: string }> = [
    // Ridge fog: stratified low cloud banks hugging escarpments and kloofs
    {
      effect: 'ridgeFog',
      radius: 5.8,
      height: 2.3,
      y: 0.45,
      base: 0.34,
      density: 1.0,
      spin: 0.012,
      seed: 1.1,
      mode: 0,
      additive: false,
      color: '#dce8f6',
    },
    {
      effect: 'ridgeFog',
      radius: 8.6,
      height: 3.1,
      y: 0.72,
      base: 0.25,
      density: 0.85,
      spin: -0.008,
      seed: 2.7,
      mode: 0,
      additive: false,
      color: '#cbdcf0',
    },
    {
      effect: 'ridgeFog',
      radius: 12.2,
      height: 4.0,
      y: 1.05,
      base: 0.18,
      density: 0.72,
      spin: 0.005,
      seed: 4.3,
      mode: 0,
      additive: false,
      color: '#b8cee6',
    },
    // Sea mist: luminous cool ocean brine and spindrift skimming coastal headlands
    {
      effect: 'seaMist',
      radius: 6.2,
      height: 2.0,
      y: 0.25,
      base: 0.36,
      density: 1.05,
      spin: 0.018,
      seed: 5.4,
      mode: 0,
      additive: false,
      color: '#dff0fa',
    },
    {
      effect: 'seaMist',
      radius: 9.8,
      height: 2.8,
      y: 0.55,
      base: 0.24,
      density: 0.88,
      spin: -0.011,
      seed: 7.2,
      mode: 0,
      additive: false,
      color: '#c6e2f4',
    },
    // Waterfall spray mist: sunlit ascending aerosol veils
    {
      effect: 'sprayMist',
      radius: 4.9,
      height: 2.6,
      y: 0.55,
      base: 0.38,
      density: 1.12,
      spin: 0.022,
      seed: 3.8,
      mode: 1,
      additive: true,
      color: '#eaf6ff',
    },
    {
      effect: 'sprayMist',
      radius: 7.4,
      height: 3.3,
      y: 0.9,
      base: 0.24,
      density: 0.9,
      spin: -0.015,
      seed: 6.1,
      mode: 1,
      additive: true,
      color: '#d4ecfc',
    },
    // Desert thermal heat haze: ascending warm mirage shimmer ribbons
    {
      effect: 'heatHaze',
      radius: 5.5,
      height: 2.4,
      y: 0.4,
      base: 0.26,
      density: 1.0,
      spin: 0.014,
      seed: 8.5,
      mode: 2,
      additive: true,
      color: '#ffdca8',
    },
    {
      effect: 'heatHaze',
      radius: 8.2,
      height: 3.0,
      y: 0.7,
      base: 0.17,
      density: 0.85,
      spin: -0.009,
      seed: 9.9,
      mode: 2,
      additive: true,
      color: '#ffc984',
    },
    // Savannah / Karoo dust haze: warm ochre suspended thermals
    {
      effect: 'dustHaze',
      radius: 6.4,
      height: 2.2,
      y: 0.35,
      base: 0.28,
      density: 0.95,
      spin: 0.013,
      seed: 11.2,
      mode: 0,
      additive: false,
      color: '#dec29a',
    },
    {
      effect: 'dustHaze',
      radius: 10.2,
      height: 3.1,
      y: 0.75,
      base: 0.19,
      density: 0.8,
      spin: -0.007,
      seed: 13.7,
      mode: 0,
      additive: false,
      color: '#cdb089',
    },
    // Urban haze: golden-amber afternoon basin inversion veil
    {
      effect: 'urbanSmog',
      radius: 6.8,
      height: 2.4,
      y: 0.6,
      base: 0.25,
      density: 0.9,
      spin: 0.009,
      seed: 15.1,
      mode: 0,
      additive: false,
      color: '#cbd4e0',
    },
    {
      effect: 'urbanSmog',
      radius: 10.6,
      height: 3.4,
      y: 1.0,
      base: 0.18,
      density: 0.78,
      spin: -0.006,
      seed: 17.3,
      mode: 0,
      additive: false,
      color: '#d8c9bc',
    },
  ];

  const layers: AtmosphereLayer[] = LAYER_SPECS.map((spec) => {
    const geo = new THREE.CylinderGeometry(
      spec.radius,
      spec.radius * 1.04,
      spec.height,
      48,
      4,
      true
    );
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uDensity: { value: spec.density },
        uWind: { value: 1 },
        uColor: { value: new THREE.Color(spec.color) },
        uSeed: { value: spec.seed },
        uMode: { value: spec.mode },
        uFast: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime, uOpacity, uDensity, uWind, uSeed, uMode, uFast;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;

        float aHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float aNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(aHash(i), aHash(i + vec2(1.0, 0.0)), f.x),
            mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float aFbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          int octs = uFast > 0.5 ? 2 : 4;
          for (int i = 0; i < 4; i++) {
            if (i >= octs) break;
            s += a * aNoise(p);
            p = p * 2.04 + vec2(5.2, 3.1);
            a *= 0.5;
          }
          return uFast > 0.5 ? s * 1.25 : s;
        }

        void main() {
          if (uOpacity < 0.008) discard;
          float ang = atan(vWorldPos.z, vWorldPos.x);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vWorldNorm);
          // Fade out harsh silhouette seams where the cylinder curves away from view
          float viewMask = pow(abs(dot(N, V)), 0.82);
          float vertMask = smoothstep(0.0, 0.30, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));

          float drift = uTime * (0.045 + 0.028 * uWind);
          vec2 coord;
          float wisp;
          if (uMode > 1.5) {
            // Rising heat haze shimmer columns
            coord = vec2(ang * 3.8 + sin(vUv.y * 5.0 - uTime * 1.4) * 0.45, vUv.y * 2.4 - uTime * 0.38 + uSeed);
            wisp = smoothstep(0.32, 0.82, aFbm(coord));
            float ripple = 0.5 + 0.5 * sin(vUv.y * 26.0 - uTime * 4.2 + aNoise(coord) * 4.0);
            wisp *= 0.65 + 0.35 * ripple;
          } else if (uMode > 0.5) {
            // Spray mist turbulent ascending plumes
            coord = vec2(ang * 3.2 - drift * 0.8 + uSeed, vUv.y * 2.8 - uTime * 0.24);
            wisp = smoothstep(0.28, 0.78, aFbm(coord));
          } else {
            // Stratified ridge fog / sea mist / dust ribbons
            coord = vec2(ang * 2.4 + drift + uSeed, vUv.y * 1.9 + sin(ang * 2.0 + uSeed) * 0.25);
            float nA = aFbm(coord * uDensity);
            float nB = uFast > 0.5 ? nA : aFbm(coord * 1.85 - vec2(drift * 0.7, 0.0) + 4.3);
            wisp = smoothstep(0.30, 0.80, nA * 0.64 + nB * 0.36);
          }

          float alpha = uOpacity * vertMask * viewMask * wisp;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.72));
        }
      `,
    });
    mat.userData.noDissolve = true;
    mat.userData.citylitCompat = 'siteAtmosphere';
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = spec.y;
    mesh.renderOrder = 1;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.userData.noDissolve = true;
    mesh.userData.noShadow = true;
    mesh.userData.cannotReceiveAO = true;
    root.add(mesh);
    return {
      effect: spec.effect,
      mesh,
      mat,
      spec,
      tint: new THREE.Color(spec.color),
    };
  });

  const wildlifeCount = 48;
  const wildlifeSeeds = new Float32Array(wildlifeCount * 4);
  for (let i = 0; i < wildlifeCount; i++) {
    wildlifeSeeds[i * 4] = i;
    wildlifeSeeds[i * 4 + 1] = ((i * 1.6180339) % 1) * Math.PI * 2;
    wildlifeSeeds[i * 4 + 2] = 0.3 + ((i * 0.37) % 0.7);
    wildlifeSeeds[i * 4 + 3] = (i * 0.73) % 1;
  }
  const wildlifeGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(wildlifeCount * 3), 3))
    .setAttribute('aSeed', new THREE.BufferAttribute(wildlifeSeeds, 4));
  const wildlifeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uMode: { value: 0 }, // 0 = fireflies, 1 = soaring birds, 2 = arid sunlit motes
      uNight: { value: 0 },
      uWind: { value: 1 },
      uPointScale: { value: 180 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uMode, uWind, uPointScale;
      varying float vPulse;
      varying vec4 vSeed;
      void main() {
        float idx = aSeed.x;
        float ang = aSeed.y;
        float radK = aSeed.z;
        float hK = aSeed.w;
        float t = uTime;
        vec3 wp;
        if (uMode > 0.5 && uMode < 1.5) {
          // Circling high coastal/wetland seabirds in figure-8 & thermal arcs
          float orbitAng = ang + t * (0.24 + radK * 0.14) * (mod(idx, 2.0) < 0.5 ? 1.0 : -1.0);
          float r = 4.4 + radK * 5.8;
          wp = vec3(
            cos(orbitAng) * r,
            4.8 + hK * 3.4 + sin(t * 1.3 + ang) * 0.35,
            sin(orbitAng * 1.12) * r * 0.85
          );
          vPulse = 0.78 + 0.22 * sin(t * 5.2 + ang);
        } else if (uMode >= 1.5) {
          // Sunlit rising arid/savannah dust sparkles
          float driftAng = ang + t * 0.12;
          float r = 2.0 + radK * 6.8;
          wp = vec3(
            cos(driftAng) * r + sin(t * 0.7 + idx) * (0.25 + uWind * 0.18),
            0.7 + fract(hK + t * 0.045) * 3.2,
            sin(driftAng) * r
          );
          vPulse = sin(fract(hK + t * 0.045) * 3.14159265);
        } else {
          // Dusk/night bio-luminescent fireflies drifting over grass and water
          float wander = ang + t * (0.18 + radK * 0.16);
          float r = 1.6 + radK * 5.6;
          wp = vec3(
            cos(wander) * r + sin(t * 1.1 + idx * 1.7) * 0.45,
            0.55 + hK * 2.15 + sin(t * 1.9 + idx) * 0.28,
            sin(wander) * r + cos(t * 0.9 + idx * 1.3) * 0.45
          );
          float pulseBase = max(0.0, sin(t * (1.8 + radK * 2.2) + idx * 2.7));
          vPulse = (pulseBase * pulseBase) * pulseBase;
        }
        vSeed = aSeed;
        vec4 mvPos = modelViewMatrix * vec4(wp, 1.0);
        float sz = uMode > 0.5 && uMode < 1.5 ? 0.56 : 0.28;
        gl_PointSize = clamp((sz * uPointScale) / max(1.0, -mvPos.z), 3.0, 24.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity, uMode, uTime;
      varying float vPulse;
      varying vec4 vSeed;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        if (uMode > 0.5 && uMode < 1.5) {
          // Subtle gull wing V-silhouette
          float flap = sin(uTime * 5.8 + vSeed.y * 4.0) * 0.14;
          float archY = abs(uv.x) * (0.42 + flap) - 0.08;
          float dist = abs(uv.y - archY);
          float span = (1.0 - smoothstep(0.12, 0.46, abs(uv.x)));
          float wing = (1.0 - smoothstep(0.025, 0.095, dist)) * span;
          if (wing < 0.05) discard;
          vec3 gullCol = mix(vec3(0.92, 0.95, 0.98), vec3(0.76, 0.80, 0.86), abs(uv.x));
          gl_FragColor = vec4(gullCol, wing * uOpacity * 0.88);
        } else {
          float r = length(uv) * 2.0;
          float glow = exp(-r * r * 3.8) * (1.0 - smoothstep(0.2, 1.0, r));
          if (glow < 0.02) discard;
          vec3 col = uMode >= 1.5
            ? mix(vec3(1.0, 0.88, 0.58), vec3(1.0, 0.78, 0.44), vSeed.w)
            : mix(vec3(0.76, 1.0, 0.42), vec3(1.0, 0.82, 0.30), vSeed.z);
          gl_FragColor = vec4(col, glow * vPulse * uOpacity);
        }
      }
    `,
  });
  wildlifeMat.userData.noDissolve = true;
  wildlifeMat.userData.citylitCompat = 'atmosphereWildlife';
  const wildlifePoints = new THREE.Points(wildlifeGeo, wildlifeMat);
  wildlifePoints.frustumCulled = false;
  wildlifePoints.renderOrder = 2;
  wildlifePoints.userData.noDissolve = true;
  wildlifePoints.userData.noShadow = true;
  wildlifePoints.userData.cannotReceiveAO = true;
  root.add(wildlifePoints);

  const currentWeights = emptyWeights();
  const targetWeights = emptyWeights();
  const tintTmp = new THREE.Color();

  let currentBiome: LandmarkBiome = 'mountain';
  let hidden = false;
  let animTime = 0;

  const setSite = (site: AtmosphereSite | null) => {
    const profile = resolveProfile(site);
    if (site) currentBiome = site.biome;
    for (let i = 0; i < ATMOSPHERE_EFFECTS.length; i++) {
      const key = ATMOSPHERE_EFFECTS[i];
      targetWeights[key] = profile.weights[key];
    }
  };

  const setHidden = (next: boolean) => {
    hidden = next;
    root.visible = !next;
  };

  const update: AtmosphereSceneController['update'] = (dt, _elapsed, options) => {
    const studioHidden = (options.studioWeight ?? 0) >= 0.96;
    if (hidden || studioHidden) {
      root.visible = false;
      return;
    }
    root.visible = true;

    const safeDt = Math.max(0, dt);
    const motion = options.motionScale;
    animTime += safeDt * motion;
    const fade = motion === 0 ? 1 : 1 - Math.exp(-safeDt * 1.6);
    const atmoLerp = motion === 0 ? 1 : 1 - Math.exp(-safeDt * 2.2);
    const lowQuality = options.qualityIndex >= 2;

    for (let i = 0; i < ATMOSPHERE_EFFECTS.length; i++) {
      const key = ATMOSPHERE_EFFECTS[i];
      currentWeights[key] += (targetWeights[key] - currentWeights[key]) * fade;
    }

    const fastAtmo = options.qualityIndex >= 1;
    const seenPrimaryEffects = new Set<AtmosphereEffect>();
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const weight = currentWeights[layer.effect];
      const isPrimary = !seenPrimaryEffects.has(layer.effect);
      seenPrimaryEffects.add(layer.effect);
      const allowed = !fastAtmo || isPrimary;
      const active = allowed && weight > 0.012;
      if (!active) {
        layer.mat.uniforms.uOpacity.value = 0;
        layer.mesh.visible = false;
        continue;
      }

      const boost = fastAtmo ? 1.18 : 1.0;
      const targetOpacity = Math.min(
        0.85,
        layer.spec.base * boost * weight * effectOpacity(layer.effect, options)
      );
      const targetDensity = layer.spec.density * (0.75 + options.fog * 0.5);

      tintTmp.copy(layer.tint).lerp(options.fogColor, layer.effect === 'heatHaze' ? 0.14 : 0.52);

      layer.mat.uniforms.uFast.value = fastAtmo ? 1 : 0;
      layer.mat.uniforms.uTime.value = animTime;
      layer.mat.uniforms.uOpacity.value +=
        (targetOpacity - layer.mat.uniforms.uOpacity.value) * atmoLerp;
      layer.mat.uniforms.uDensity.value +=
        (targetDensity - layer.mat.uniforms.uDensity.value) * atmoLerp;
      layer.mat.uniforms.uWind.value += (options.wind - layer.mat.uniforms.uWind.value) * atmoLerp;
      layer.mat.uniforms.uColor.value.lerp(tintTmp, atmoLerp);

      layer.mesh.visible = layer.mat.uniforms.uOpacity.value > 0.012;
      layer.mesh.rotation.y = animTime * layer.spec.spin;
    }

    // Update GPU micro-wildlife layer with smooth twilight overlap, weather shelter,
    // and subtle landmark-switch startle impulse (works identically on WebGL and WebGPU).
    const pulse = Math.max(0, Math.min(1, options.transitionPulse ?? 0));
    const weatherShelter =
      Math.max(0, 1 - options.rain * 1.35) *
      (1 - options.fog * 0.55) *
      (1 - Math.min(0.6, Math.max(0, options.wind - 1.4) * 0.35));
    const dayWeight = 1 - smoothstep01(0.24, 0.58, options.night);
    const duskNightWeight = smoothstep01(0.18, 0.68, options.night);

    let targetWMode = 0;
    let targetWOpacity = 0;
    if (!lowQuality) {
      if (currentBiome === 'coastal' || currentBiome === 'wetland') {
        const birdWeight = dayWeight * 0.78;
        const fireflyWeight = currentBiome === 'wetland' ? duskNightWeight * 0.85 : 0;
        if (fireflyWeight > birdWeight) {
          targetWMode = 0;
          targetWOpacity = fireflyWeight * weatherShelter;
        } else {
          targetWMode = 1;
          targetWOpacity = birdWeight * weatherShelter;
        }
      } else if (
        currentBiome === 'savannah' ||
        currentBiome === 'mountain' ||
        currentBiome === 'waterfall'
      ) {
        const moteWeight = currentBiome === 'savannah' ? dayWeight * 0.44 : 0;
        const fireflyWeight = duskNightWeight * 0.85;
        if (moteWeight > fireflyWeight) {
          targetWMode = 2;
          targetWOpacity = moteWeight * weatherShelter;
        } else {
          targetWMode = 0;
          targetWOpacity = fireflyWeight * weatherShelter;
        }
      } else if (currentBiome === 'desert') {
        targetWMode = 2;
        targetWOpacity = dayWeight * weatherShelter * 0.46;
      }
      // Subtle luminous lift when a new landmark materializes
      if (targetWOpacity > 0.01) {
        targetWOpacity = Math.min(0.96, targetWOpacity * (1 + pulse * 0.28));
      }
    }
    wildlifeMat.uniforms.uMode.value = targetWMode;
    wildlifeMat.uniforms.uTime.value = animTime + pulse * 0.18;
    wildlifeMat.uniforms.uNight.value = options.night;
    wildlifeMat.uniforms.uWind.value = options.wind + pulse * 0.85;
    wildlifeMat.uniforms.uPointScale.value = Math.min(
      260,
      Math.max(100, window.innerHeight * 0.22)
    );
    wildlifeMat.uniforms.uOpacity.value +=
      (Math.max(0, targetWOpacity) - wildlifeMat.uniforms.uOpacity.value) * atmoLerp;
    // Startle lift & wider arc during landmark handoff without altering shader layout
    wildlifePoints.scale.setScalar(1 + pulse * 0.14);
    wildlifePoints.position.y = pulse * (targetWMode === 1 ? 0.55 : 0.25);
    wildlifePoints.visible = wildlifeMat.uniforms.uOpacity.value > 0.015;
  };

  const dispose = () => {
    for (const layer of layers) {
      layer.mesh.geometry.dispose();
      layer.mat.dispose();
    }
    wildlifeGeo.dispose();
    wildlifeMat.dispose();
    root.removeFromParent();
  };

  return { root, setSite, setHidden, update, dispose };
}
