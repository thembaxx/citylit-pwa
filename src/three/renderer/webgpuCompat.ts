import * as THREE from 'three';

type WebGPUModule = typeof import('three/webgpu');
type TSLModule = typeof import('three/tsl');

interface UniformLink {
  source: { value: unknown };
  node: { value: unknown };
  owner: THREE.Material;
}

export function needsSceneColor(material: THREE.Material): boolean {
  const m = material as THREE.Material & {
    transmission?: number;
    transmissionNode?: { isNode?: boolean };
    backdropNode?: { isNode?: boolean };
  };
  return (m.transmission ?? 0) > 0 || !!m.transmissionNode?.isNode || !!m.backdropNode?.isNode;
}

export interface WebGPUCompat {
  /** Adapt GLSL materials and report whether MSAA color must be retained. */
  adaptScene(root: THREE.Object3D, visibleOnly?: boolean, checkColorStore?: boolean): boolean;
  /** Bind shared live dissolve sweep uniform sources (e.g. WU.dy and WU.dissolveColor). */
  setDissolveSource(dy: { value: number }, color: { value: THREE.Color }): void;
  /** Push animated uniform values into the node uniforms created by adaptScene. */
  syncUniforms(): void;
  dispose(): void;
}

const COLOR_UNIFORMS = [
  'uCol',
  'uColor',
  'color',
  'uTint',
  'uBase',
  'top',
  'uZenith',
  'diffuse',
  // Drifting leaf litter reads green/gold from uColA; without it the generic
  // points fallback tinted every leaf pure white.
  'uColA',
];
const ALPHA_UNIFORMS = ['uAlpha', 'uOpacity', 'opacity'];
const INTENSITY_UNIFORMS = ['uLit', 'uIntensity', 'uGlow'];
const UV_MAP_KEYS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'normalMap',
  'displacementMap',
  'emissiveMap',
  'lightMap',
  'roughnessMap',
  'metalnessMap',
];

function materialNeedsUv(mat: THREE.Material): boolean {
  const rec = mat as unknown as Record<string, unknown>;
  for (let i = 0; i < UV_MAP_KEYS.length; i++) {
    if (rec[UV_MAP_KEYS[i]]) return true;
  }
  return false;
}

/**
 * WebGPU cannot compile GLSL ShaderMaterial or onBeforeCompile patches. This
 * adapter keeps the WebGL stack untouched and provides a deliberately simple
 * node-material stand-in for the WebGPU path: base colour, opacity and blend
 * state survive, while hand-written GLSL effects (fog, DoF, AO, glow shapes)
 * are approximated. Full visual parity requires porting those shaders to TSL.
 */
export function createWebGPUCompat(webgpu: WebGPUModule, tsl: TSLModule): WebGPUCompat {
  const converted = new WeakMap<THREE.Material, THREE.Material>();
  const replacements = new Set<THREE.Material>();
  const uvPatched = new WeakSet<THREE.BufferGeometry>();
  const adaptedMaterialOf = new WeakMap<THREE.Object3D, THREE.Material | THREE.Material[]>();
  const trackedSources = new WeakSet<THREE.Material>();
  const links: UniformLink[] = [];
  const traverseStack: THREE.Object3D[] = [];
  const dissolveDY = tsl.uniform(100);
  const dissolveCol = tsl.uniform(new THREE.Color('#ffd98a'));
  let dissolveDySource: { value: number } | null = null;
  let dissolveColSource: { value: THREE.Color } | null = null;

  function findUniform(
    src: THREE.ShaderMaterial,
    keys: readonly string[],
    check: (val: unknown) => boolean
  ): { value: unknown } | null {
    for (let i = 0; i < keys.length; i++) {
      const uniform = src.uniforms[keys[i]];
      if (uniform && check(uniform.value)) return uniform;
    }
    return null;
  }

  function addLink(
    owner: THREE.Material,
    source: { value: unknown } | undefined,
    node: { value: unknown }
  ): void {
    if (!source) return;
    links.push({ owner, source, node });
  }

  function pruneOwnerLinks(owner: THREE.Material): void {
    for (let i = links.length - 1; i >= 0; i--) {
      if (links[i].owner === owner) {
        links[i] = links[links.length - 1];
        links.pop();
      }
    }
  }

  function registerReplacement(src: THREE.Material, replacement: THREE.Material): THREE.Material {
    converted.set(src, replacement);
    replacements.add(replacement);
    if (!trackedSources.has(src)) {
      trackedSources.add(src);
      src.addEventListener('dispose', () => {
        converted.delete(src);
        pruneOwnerLinks(src);
        if (replacements.delete(replacement)) replacement.dispose();
      });
    }
    return replacement;
  }

  /**
   * Globe ocean disc: sun-terminator shaded navy sphere with a fresnel limb.
   */
  function tryGlobeOcean(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'globeOcean') return null;
    const facing = tsl.abs(tsl.dot(tsl.normalView, tsl.positionViewDirection));
    const limb = tsl.pow(tsl.float(1).sub(facing), 2.2);
    const night = uniformNumber(src, src.uniforms.uNight, 0);
    const sunUniform = src.uniforms.uSunDir;
    const sunInit =
      sunUniform?.value instanceof THREE.Vector3
        ? sunUniform.value.clone()
        : new THREE.Vector3(0.55, 0.72, 0.42).normalize();
    const sunDir = tsl.uniform(sunInit);
    if (sunUniform) addLink(src, sunUniform, sunDir);
    const shelfUniform = src.uniforms.uShelfCenter;
    const shelfInit =
      shelfUniform?.value instanceof THREE.Vector3
        ? shelfUniform.value.clone()
        : new THREE.Vector3(-0.3, -0.55, 0.78).normalize();
    const shelfCenter = tsl.uniform(shelfInit);
    if (shelfUniform) addLink(src, shelfUniform, shelfCenter);
    const sunTerm = tsl.smoothstep(-0.34, 0.68, tsl.dot(tsl.normalWorld, tsl.normalize(sunDir)));
    const shelf = tsl.smoothstep(0.92, 0.992, tsl.dot(tsl.normalWorld, tsl.normalize(shelfCenter)));
    const nightCol = tsl.vec3(0.024, 0.038, 0.064);
    const dayCol = tsl.vec3(0.048, 0.078, 0.122);
    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = tsl
      .mix(nightCol, dayCol, sunTerm.mul(tsl.float(1).sub(night.mul(0.55))))
      .add(tsl.vec3(0.024, 0.105, 0.142).mul(shelf).mul(sunTerm.mul(0.6).add(0.4)))
      .add(tsl.vec3(0.026, 0.068, 0.125).mul(limb).mul(sunTerm.mul(0.55).add(0.45)))
      .mul(tsl.float(1).sub(night.mul(0.36)));
    material.side = src.side;
    material.depthWrite = src.depthWrite;
    material.fog = false;
    return material;
  }

  /** Drifting orbital cloud sphere skimming above the globe ocean (`citylitCompat === 'globeClouds'`). */
  function tryGlobeClouds(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'globeClouds') return null;
    const u = src.uniforms;
    const time = uniformNumber(src, u.uTime, 0);
    const night = uniformNumber(src, u.uNight, 0);
    const tint = uniformColor(src, u.uTint, '#eef5fc');
    const sunUniform = u.uSunDir;
    const sunInit =
      sunUniform?.value instanceof THREE.Vector3
        ? sunUniform.value.clone()
        : new THREE.Vector3(0.55, 0.72, 0.42).normalize();
    const sunDir = tsl.uniform(sunInit);
    if (sunUniform) addLink(src, sunUniform, sunDir);

    const p = tsl.normalize(tsl.positionLocal);
    const latBand = tsl.float(1).sub(tsl.smoothstep(0.55, 0.96, tsl.abs(p.y)));
    const w1 = tsl.sin(
      p.x
        .mul(9.5)
        .add(time.mul(0.14))
        .add(tsl.sin(p.z.mul(7).sub(time.mul(0.09))))
    );
    const w2 = tsl.cos(
      p.z
        .mul(11)
        .sub(time.mul(0.11))
        .add(tsl.cos(p.y.mul(13).add(p.x.mul(5))))
    );
    const w3 = tsl.sin(p.x.sub(p.z).mul(16).add(time.mul(0.08)));
    const cloud = tsl
      .smoothstep(0.18, 0.85, w1.mul(0.45).add(w2.mul(0.35)).add(w3.mul(0.2)).mul(0.5).add(0.5))
      .mul(latBand);
    const sunTerm = tsl.smoothstep(-0.3, 0.65, tsl.dot(tsl.normalWorld, tsl.normalize(sunDir)));
    const tintVec = tsl.vec3(tint.r, tint.g, tint.b);
    const col = tsl.mix(tintVec.mul(tsl.vec3(0.42, 0.52, 0.72)), tintVec, sunTerm);
    const alpha = cloud
      .mul(0.21)
      .mul(tsl.float(1).sub(night.mul(0.48)))
      .mul(sunTerm.mul(0.65).add(0.35));

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = col;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.side = src.side;
    material.fog = false;
    return material;
  }

  /** Additive atmosphere rim of the globe, tinted by the animated uGlow and sun crescent. */
  function tryGlobeAtmosphere(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'globeAtmosphere') return null;
    const glowUniform = src.uniforms.uGlow;
    const glowValue =
      glowUniform?.value instanceof THREE.Vector3
        ? glowUniform.value
        : new THREE.Vector3(0.28, 0.55, 0.95);
    const glow = tsl.uniform(glowValue.clone());
    addLink(src, glowUniform, glow);
    const sunUniform = src.uniforms.uSunDir;
    const sunInit =
      sunUniform?.value instanceof THREE.Vector3
        ? sunUniform.value.clone()
        : new THREE.Vector3(0.55, 0.72, 0.42).normalize();
    const sunDir = tsl.uniform(sunInit);
    if (sunUniform) addLink(src, sunUniform, sunDir);
    const facing = tsl.abs(tsl.dot(tsl.normalView, tsl.positionViewDirection));
    const rim = tsl.pow(tsl.float(1).sub(facing), 4);
    const night = uniformNumber(src, src.uniforms.uNight, 0);
    const sunRim = tsl
      .smoothstep(-0.28, 0.75, tsl.dot(tsl.normalWorld, tsl.normalize(sunDir)))
      .mul(0.58)
      .add(0.42);
    const limbWeight = tsl.mix(sunRim, 0.85, night.mul(0.7));
    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = glow;
    material.opacityNode = rim.mul(tsl.float(0.55).add(night.mul(0.3))).mul(limbWeight);
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.side = src.side;
    material.fog = false;
    return material;
  }

  /**
   * Places base mist: the GLSL layer's fbm bank is approximated with a couple of
   * drifting sine ridges, but it keeps the authored fog/deep colours and the
   * radial alpha ramp. Without this the generic fallback drew an opaque white
   * disc that blew out the horizon whenever fog density rose.
   */
  function tryPlacesMist(src: THREE.ShaderMaterial): THREE.Material | null {
    const u = src.uniforms;
    if (!u.uFogColor || !u.uFogDeepColor || !u.uFogDensity || !u.uTime) return null;
    const fog = uniformColor(src, u.uFogColor, '#243044');
    const deep = uniformColor(src, u.uFogDeepColor, '#131b2b');
    const density = uniformNumber(src, u.uFogDensity, 0.0115);
    const time = uniformNumber(src, u.uTime, 0);
    const wind = u.uWind ? uniformNumber(src, u.uWind, 1) : null;
    const sun = u.uSun ? uniformNumber(src, u.uSun, 1) : null;
    const sunColor = u.uSunColor ? uniformColor(src, u.uSunColor, '#fff2d0') : null;

    const world = tsl.positionWorld;
    const driftX = time.mul(wind ? wind.mul(0.08).add(0.14) : 0.14);
    const driftZ = time.mul(-0.06);
    const bankA = tsl.sin(world.x.mul(0.55).add(driftX)).mul(0.5).add(0.5);
    const bankB = tsl.cos(world.z.mul(0.47).sub(driftZ).add(1.7)).mul(0.5).add(0.5);
    const bank = bankA.mul(bankB);

    const radial = tsl.vec2(world.x, world.z).length();
    const inner = tsl.smoothstep(2.6, 4.4, radial);
    const outer = tsl.float(1).sub(tsl.smoothstep(5.8, 11.4, radial));
    const densityNorm = tsl.clamp(density.sub(0.006).div(0.028), 0.14, 1.5);
    const thick = tsl.smoothstep(0.016, 0.032, density);
    const alpha = tsl.clamp(
      bank
        .mul(inner)
        .mul(outer)
        .mul(densityNorm.mul(0.1).add(thick.mul(0.26))),
      0,
      0.42
    );

    const baseColor = tsl.mix(deep, fog, 0.55);
    const color = sunColor && sun ? baseColor.add(sunColor.mul(sun).mul(0.06)) : baseColor;

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.side = src.side;
    material.fog = false;
    return material;
  }

  /** TSL versions of the two sky domes (procedural PMREM env and live weather sky). */
  function trySkyMaterial(src: THREE.ShaderMaterial): THREE.Material | null {
    const u = src.uniforms;
    const envSky =
      u.uZenith && u.uHorizon && u.uGround && u.uSunGlow && u.uSunDir && u.uSunStrength;
    const weatherSky = u.top && u.bot && u.sunDir;
    if (!envSky && !weatherSky) return null;

    const zenith = uniformColor(src, envSky ? u.uZenith : u.top, '#27476e');
    const horizon = uniformColor(src, envSky ? u.uHorizon : u.bot, '#0c0e16');
    const ground = uniformColor(src, envSky ? u.uGround : u.bot, '#3a2d20');
    const glowColor = uniformColor(src, envSky ? u.uSunGlow : u.uSiteHor, '#ffd394');
    const sunUniform = envSky ? u.uSunDir : u.sunDir;
    const sunValue =
      sunUniform?.value instanceof THREE.Vector3
        ? sunUniform.value
        : new THREE.Vector3(0.5, 0.8, 0.3);
    const sunDir = tsl.uniform(sunValue.clone());
    addLink(src, sunUniform, sunDir);
    const strengthUniform = envSky ? u.uSunStrength : undefined;
    const strength = tsl.uniform(
      strengthUniform && typeof strengthUniform.value === 'number' ? strengthUniform.value : 1
    );
    addLink(src, strengthUniform, strength);

    const dir = tsl.normalize(tsl.positionLocal);
    const up = dir.y;
    const mu = tsl.max(tsl.dot(dir, sunDir), 0);
    const upperBase = tsl.mix(horizon, zenith, tsl.pow(tsl.max(up, 0), 0.54));
    const horBelt = tsl.exp(tsl.abs(up).mul(-7.5));
    const upperHor = upperBase.add(
      tsl.mix(horizon, glowColor, mu.mul(0.58).add(0.42)).mul(horBelt).mul(0.22).mul(strength)
    );
    const skyClouds = envSky
      ? tsl
          .mx_fractal_noise_float(dir.div(tsl.max(up, 0.05).add(0.22)).mul(0.95), 3, 2.04, 0.5)
          .add(0.5)
      : tsl.float(0);
    const wispMask = envSky
      ? tsl
          .smoothstep(0.42, 0.82, skyClouds)
          .mul(tsl.smoothstep(0.03, 0.24, up))
          .mul(0.32)
      : tsl.float(0);
    const mu2 = mu.mul(mu);
    const mu4 = mu2.mul(mu2);
    const mu8 = mu4.mul(mu4);
    const mu16 = mu8.mul(mu8);
    const oneMinusMu = tsl.max(tsl.float(1).sub(mu), 0);
    const cloudColor = tsl.mix(horizon.mul(1.18), glowColor.mul(1.12), mu2.mul(0.45).add(0.35));
    const upper = tsl.mix(upperHor, cloudColor, wispMask);
    const lower = tsl.mix(horizon, ground, tsl.pow(tsl.max(up.mul(-1), 0), 0.46));
    const base = tsl.mix(lower, upper, tsl.smoothstep(-0.01, 0.01, up));
    const glow = glowColor
      .mul(
        tsl
          .exp(oneMinusMu.mul(-420))
          .mul(3.4)
          .add(tsl.exp(oneMinusMu.mul(-100)).mul(2.25))
          .add(mu16.mul(1.05))
          .add(mu4.mul(0.22))
      )
      .mul(strength);

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = base.add(glow);
    material.side = src.side;
    material.depthWrite = src.depthWrite;
    material.depthTest = src.depthTest;
    material.toneMapped = src.toneMapped;
    return material;
  }

  function uniformColor(
    owner: THREE.Material,
    uniform: { value: unknown } | undefined,
    fallback: string
  ) {
    const value = uniform?.value instanceof THREE.Color ? uniform.value : new THREE.Color(fallback);
    const node = tsl.uniform(value.clone());
    addLink(owner, uniform, node);
    return node;
  }

  function uniformNumber(
    owner: THREE.Material,
    uniform: { value: unknown } | undefined,
    fallback: number
  ) {
    const value = typeof uniform?.value === 'number' ? uniform.value : fallback;
    const node = tsl.uniform(value);
    addLink(owner, uniform, node);
    return node;
  }

  /** Volumetric-looking far ridges: the vertex profile is the important part. */
  function tryHorizonRing(src: THREE.ShaderMaterial): THREE.Material | null {
    const u = src.uniforms;
    if (!u.uBaseCol || !u.uHorizonCol || !u.uWeights || !u.uAlpha) return null;

    const base = uniformColor(src, u.uBaseCol, '#2d3c4e');
    const horizon = uniformColor(src, u.uHorizonCol, '#7fa3c4');
    const glow = uniformColor(src, u.uGlowCol, '#ff9d5c');
    const weightsValue =
      u.uWeights.value instanceof THREE.Vector4 ? u.uWeights.value : new THREE.Vector4(1, 0, 0, 0);
    const weights = tsl.uniform(weightsValue.clone());
    addLink(src, u.uWeights, weights);
    const seed = uniformNumber(src, u.uSeed, 0);
    const alpha = uniformNumber(src, u.uAlpha, 0.4);
    const golden = uniformNumber(src, u.uHor, 0);
    const night = uniformNumber(src, u.uNight, 0);

    const local = tsl.positionLocal;
    const ang = tsl.atan(local.z, local.x);
    const topMask = tsl.smoothstep(-1.3, 0.2, local.y);
    const ridge = (freq: number, phase: number) =>
      tsl
        .sin(ang.mul(freq).add(seed.mul(phase)))
        .mul(0.5)
        .add(0.5);
    const mountain = ridge(3, 1)
      .mul(0.52)
      .add(ridge(7, -1.4).mul(0.3))
      .add(ridge(13, 2.1).mul(0.18));
    const dune = tsl.pow(ridge(2, 0.7), 1.4).mul(0.52).add(ridge(5, -0.9).mul(0.18));
    const coast = tsl
      .pow(tsl.max(tsl.sin(ang.mul(2).add(seed.mul(1.7))), 0), 6)
      .mul(0.58)
      .add(0.08);
    const block = tsl.fract(
      tsl.sin(tsl.floor(ang.add(3.14159).div(0.16)).add(seed.mul(11))).mul(43758.5453)
    );
    const urban = tsl.step(0.42, block).mul(block.mul(0.48).add(0.24));
    const profile = mountain
      .mul(weights.x)
      .add(dune.mul(weights.y))
      .add(coast.mul(weights.z))
      .add(urban.mul(weights.w));
    const lift = tsl.add(0.35, profile.mul(4.6)).mul(topMask);
    const displacedY = tsl.mix(-1.4, tsl.add(-1.4, lift), topMask);
    const displaced = tsl.vec3(local.x, displacedY, local.z);

    const worldY = tsl.positionWorld.y;
    const heightMix = tsl.smoothstep(-1.4, 0.7, worldY);
    const haze = u.uHaze ? uniformNumber(src, u.uHaze, 0.2) : tsl.float(0.2);
    const valleyMist = tsl
      .float(1)
      .sub(tsl.smoothstep(0, 0.48, topMask))
      .mul(0.42);
    const baseBlend = tsl.mix(horizon.mul(0.92), base, heightMix.mul(0.75).add(0.15));
    const litRidge = baseBlend
      .add(glow.mul(golden).mul(0.22))
      .add(tsl.vec3(0.12, 0.18, 0.3).mul(night).mul(heightMix).mul(0.18));
    const color = tsl.mix(litRidge, horizon, tsl.clamp(haze.mul(0.8).add(valleyMist), 0, 0.92));
    const opacity = alpha
      .mul(tsl.smoothstep(-1.42, -0.78, worldY))
      .mul(tsl.float(1).sub(tsl.smoothstep(0.62, 1.08, worldY)))
      .mul(profile.mul(0.35).add(0.65));

    const material = new webgpu.MeshBasicNodeMaterial();
    material.positionNode = displaced;
    material.colorNode = color;
    material.opacityNode = opacity;
    material.transparent = src.transparent;
    material.depthWrite = src.depthWrite;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /** TSL parity for Hero volumetric-feel instanced clouds (`weatherScene.ts`). */
  function tryHeroClouds(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'heroClouds') return null;
    const u = src.uniforms;
    const opacity = uniformNumber(src, u.uOpacity, 0.3);
    const tint = uniformColor(src, u.uTint, '#ffffff');
    const sky = uniformColor(src, u.uSky, '#476b94');
    const sunColor = uniformColor(src, u.uSunColor, '#fff5dd');
    const sun = uniformNumber(src, u.uSun, 1);
    const night = uniformNumber(src, u.uNight, 0);
    const sunUniform = u.uSunDir;
    const sunInit =
      sunUniform?.value instanceof THREE.Vector3
        ? sunUniform.value.clone()
        : new THREE.Vector3(0.5, 0.8, 0.3).normalize();
    const sunDir = tsl.uniform(sunInit);
    if (sunUniform) addLink(src, sunUniform, sunDir);

    const nWorld = tsl.normalize(tsl.normalWorld);
    const ndl = tsl.clamp(tsl.dot(nWorld, tsl.normalize(sunDir)).mul(0.5).add(0.5), 0, 1);
    const topness = tsl.clamp(nWorld.y.mul(0.5).add(0.5), 0, 1);
    const shadeLow = tsl.mix(tsl.vec3(0.56, 0.63, 0.75), sky, 0.38);
    const shadeTop = tsl.mix(tint, sunColor, sun.mul(0.24));
    const lit = tsl.mix(
      shadeLow,
      shadeTop,
      tsl.smoothstep(0.18, 0.9, topness.mul(0.55).add(ndl.mul(0.45)))
    );
    const facing = tsl.abs(tsl.dot(tsl.normalView, tsl.positionViewDirection));
    const edge = tsl.smoothstep(0.1, 0.68, facing);

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = tsl.mix(lit, lit.mul(tsl.vec3(0.45, 0.54, 0.76)), night.mul(0.72));
    material.opacityNode = edge.mul(opacity);
    material.transparent = true;
    material.depthWrite = false;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /** TSL parity for golden-hour volumetric sun shaft cones (`weatherScene.ts`). */
  function trySunShafts(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'sunShafts') return null;
    const u = src.uniforms;
    const color = uniformColor(src, u.uColor, '#ffd49c');
    const opacity = uniformNumber(src, u.uOpacity, 0);
    const ndv = tsl.abs(tsl.dot(tsl.normalView, tsl.positionViewDirection));
    const facing = ndv.mul(tsl.sqrt(ndv));
    const vertBase = tsl.max(tsl.sin(tsl.uv().y.mul(3.14159265)), 0);
    const vert = vertBase.mul(tsl.sqrt(vertBase));

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = opacity.mul(facing).mul(vert);
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /** TSL parity for astronomical moon phase disc & lunar eclipse terminator (`weatherScene.ts`). */
  function tryMoonDisc(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'moonDisc') return null;
    const u = src.uniforms;
    const color = uniformColor(src, u.uColor, '#eef4ff');
    const eclipseColor = uniformColor(src, u.uEclipseColor, '#b84b36');
    const opacity = uniformNumber(src, u.uOpacity, 0);
    const phase = uniformNumber(src, u.uPhase, 0.5);
    const radiance = uniformNumber(src, u.uRadiance, 0.75);
    const eclipse = uniformNumber(src, u.uEclipse, 0);

    const n = tsl.normalize(tsl.normalView);
    const angle = phase.mul(6.2831853);
    const lightDir = tsl.normalize(
      tsl.vec3(angle.sin().negate(), angle.sin().mul(0.14), angle.cos().negate())
    );
    const sunlit = tsl.smoothstep(-0.08, 0.12, tsl.dot(n, lightDir));
    const litCol = tsl.mix(color.rgb, eclipseColor.rgb, eclipse);
    const earthshine = color.rgb.mul(tsl.vec3(0.14, 0.17, 0.24));
    const limb = tsl.smoothstep(0, 0.42, tsl.clamp(n.z, 0, 1));

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = tsl
      .mix(earthshine, litCol, sunlit)
      .mul(limb.mul(0.28).add(0.72))
      .mul(radiance.mul(0.25).add(0.85));
    material.opacityNode = tsl.clamp(opacity.mul(tsl.max(sunlit, 0.35).mul(0.72).add(0.28)), 0, 1);
    material.transparent = true;
    material.depthWrite = false;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /** Stage ground catcher: radial fade plus moonlit/golden ripple sheen. */
  function tryGroundSheen(src: THREE.ShaderMaterial): THREE.Material | null {
    const u = src.uniforms;
    if (!u.uGroundCol || !u.uOpacity || !u.uGlowCol) return null;
    const ground = uniformColor(src, u.uGroundCol, '#0e131d');
    const glow = uniformColor(src, u.uGlowCol, '#ff9d5c');
    const opacity = uniformNumber(src, u.uOpacity, 0.4);
    const night = uniformNumber(src, u.uNight, 0);
    const golden = uniformNumber(src, u.uHor, 0);
    const rain = uniformNumber(src, u.uRain, 0);
    const coastal = uniformNumber(src, u.uCoastal, 0);
    const time = uniformNumber(src, u.uTime, 0);
    const moonRad = uniformNumber(src, u.uMoonRad, 0.75);

    const r = tsl.uv().sub(0.5).mul(2).length();
    const inside = tsl.float(1).sub(tsl.step(1, r));
    const radial = tsl.pow(tsl.max(tsl.float(1).sub(r), 0), 1.65);
    const waterMix = tsl.max(coastal, rain.mul(0.75));
    const dir = tsl.normalize(tsl.positionWorld.xz.add(0.0001));
    const trackAlign = tsl.pow(tsl.max(tsl.dot(dir, tsl.vec2(-0.52, -0.85)), 0), 4);
    const ripple = tsl
      .sin(tsl.positionWorld.x.mul(2.4).add(tsl.positionWorld.z.mul(3.1)).sub(time.mul(1.4)))
      .mul(0.5)
      .add(0.5);
    const rippleFine = tsl
      .cos(tsl.positionWorld.x.mul(5.1).sub(tsl.positionWorld.z.mul(4.4)).add(time.mul(1.9)))
      .mul(0.5)
      .add(0.5);
    const sheen = trackAlign
      .mul(ripple.mul(0.6).add(rippleFine.mul(0.4)))
      .mul(tsl.smoothstep(0.34, 0.56, r))
      .mul(tsl.float(1).sub(r));
    const sheenColor = tsl.mix(
      tsl.vec3(0.68, 0.84, 1),
      glow,
      golden.mul(tsl.float(1).sub(night.mul(0.6)))
    );
    const lunarBoost = tsl.clamp(moonRad, 0.12, 1).mul(0.42).add(0.1);
    const sheenAmount = sheen
      .mul(waterMix)
      .mul(night.mul(lunarBoost).add(golden.mul(0.36)).add(rain.mul(0.18)));

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = ground.rgb.add(sheenColor.mul(sheenAmount).mul(1.4));
    material.opacityNode = tsl.clamp(
      radial.mul(opacity).add(sheenAmount.mul(0.35)).mul(inside),
      0,
      0.88
    );
    material.transparent = src.transparent;
    material.depthWrite = src.depthWrite;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /** Simplified TSL water: depth-tinted shallow/deep blend + Fresnel + tide lift + lunar shimmer. */
  function tryWaterMaterial(src: THREE.ShaderMaterial): THREE.Material | null {
    const u = src.uniforms;
    if (!u.uShallow || !u.uDeep || !u.uTime) return null;
    const shallow = uniformColor(src, u.uShallow, '#7fc6d6');
    const deep = uniformColor(src, u.uDeep, '#123a52');
    const time = uniformNumber(src, u.uTime, 0);
    const wind = u.uWind ? uniformNumber(src, u.uWind, 0) : null;
    const minAlpha = u.uMinAlpha ? uniformNumber(src, u.uMinAlpha, 0.32) : null;
    const sun = u.uSun ? uniformNumber(src, u.uSun, 0) : null;
    const tide = u.uTide ? uniformNumber(src, u.uTide, 0) : null;
    const moonRad = u.uMoonRad ? uniformNumber(src, u.uMoonRad, 0.75) : null;

    const local = tsl.positionLocal;
    let yDisp = local.y;
    if (wind) {
      yDisp = yDisp.add(
        tsl
          .sin(local.x.mul(2).add(time.mul(1.3)))
          .mul(wind)
          .mul(0.02)
      );
    }
    if (tide) {
      yDisp = yDisp.add(tide);
    }
    const displaced = wind || tide ? tsl.vec3(local.x, yDisp, local.z) : local;
    const facing = tsl.abs(tsl.dot(tsl.normalView, tsl.positionViewDirection));
    const fresnel = tsl.pow(tsl.float(1).sub(facing), 3);
    const base = tsl.mix(deep.rgb, shallow.rgb, fresnel.mul(0.7).add(0.2));
    let color = sun ? base.add(shallow.rgb.mul(sun).mul(fresnel).mul(0.15)) : base;
    if (moonRad && sun) {
      const moonVis = tsl.smoothstep(0.42, 0.04, sun);
      color = color.add(
        tsl
          .vec3(0.68, 0.86, 1)
          .mul(fresnel)
          .mul(moonVis)
          .mul(tsl.clamp(moonRad, 0.12, 1))
          .mul(0.28)
      );
    }
    const opacity = (minAlpha ?? tsl.float(0.32)).add(fresnel.mul(0.35));

    const material = new webgpu.MeshBasicNodeMaterial();
    if (wind || tide) material.positionNode = displaced;
    material.colorNode = color;
    material.opacityNode = opacity;
    material.transparent = src.transparent;
    material.depthWrite = src.depthWrite;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * TSL parity for `coastalSurfEffects.ts` tide-responsive curved shoreline
   * wave breakers (`citylitCompat === 'coastalBreaker'`).
   */
  function tryCoastalBreaker(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'coastalBreaker') return null;
    const u = src.uniforms;
    const time = uniformNumber(src, u.uTime, 0);
    const tide = uniformNumber(src, u.uTide, 0);
    const tideNorm = uniformNumber(src, u.uTideNorm, 0.5);
    const tidalRange = uniformNumber(src, u.uTidalRange, 1);
    const wind = uniformNumber(src, u.uWind, 1);
    const sun = uniformNumber(src, u.uSun, 1);
    const hor = uniformNumber(src, u.uHor, 0);
    const moonRad = uniformNumber(src, u.uMoonRad, 0.75);
    const rain = uniformNumber(src, u.uRain, 0);
    const opacity = uniformNumber(src, u.uOpacity, 1);

    const shoreDir = tsl.attribute('aShoreDir', 'vec2');
    const seed = tsl.attribute('aBreakerSeed', 'vec3');
    const vUv = tsl.uv();

    const speed = tideNorm.mul(0.14).add(0.28).add(tsl.min(wind, 2).mul(0.05));
    const cycle = tsl.fract(time.mul(speed).add(seed.x));
    const tidePush = tideNorm
      .sub(0.5)
      .mul(0.26)
      .mul(tsl.clamp(tidalRange, 0.75, 1.25));
    const surge = cycle.sub(0.35).mul(0.34).mul(tideNorm.mul(0.56).add(0.72));
    const crestShape = tsl.sin(vUv.y.mul(3.14159265));
    const curlLift = crestShape
      .mul(tsl.sin(cycle.mul(3.14159265)))
      .mul(tideNorm.mul(0.036).add(0.022))
      .mul(seed.z.mul(0.55).add(0.65));

    const local = tsl.positionLocal;
    const pos = tsl.vec3(
      local.x.add(shoreDir.x.mul(tidePush.add(surge))),
      local.y.add(tide).add(curlLift),
      local.z.add(shoreDir.y.mul(tidePush.add(surge)))
    );

    const edgeU = tsl
      .smoothstep(0, 0.24, vUv.x)
      .mul(tsl.float(1).sub(tsl.smoothstep(0.76, 1, vUv.x)));
    const edgeV = tsl
      .smoothstep(0.04, 0.38, vUv.y)
      .mul(tsl.float(1).sub(tsl.smoothstep(0.84, 1, vUv.y)));
    const lifeEnv = tsl
      .smoothstep(0.04, 0.24, cycle)
      .mul(tsl.float(1).sub(tsl.smoothstep(0.68, 1, cycle)));

    const worldXZ = tsl.positionWorld.xz.mul(4.4);
    const foamLace = tsl
      .mx_fractal_noise_float(
        tsl.vec3(worldXZ.x.add(time.mul(0.42)), worldXZ.y.sub(time.mul(0.34)), time.mul(0.08)),
        3,
        2.08,
        0.5
      )
      .add(0.5);
    const crestBand = tsl.smoothstep(0.46, 0.88, vUv.y).mul(
      tsl.smoothstep(
        0.32,
        0.72,
        foamLace.add(
          tsl
            .float(1)
            .sub(tsl.abs(vUv.y.sub(0.74)))
            .mul(0.25)
        )
      )
    );
    const wakeLace = tsl
      .smoothstep(0.44, 0.82, foamLace)
      .mul(tsl.float(1).sub(vUv.y.mul(0.55)))
      .mul(0.55);
    const tideDensity = tsl.clamp(tideNorm, 0, 1).mul(0.62).add(0.58);
    const alpha = tsl.clamp(
      crestBand
        .add(wakeLace)
        .mul(edgeU)
        .mul(edgeV)
        .mul(lifeEnv)
        .mul(tideDensity)
        .mul(opacity)
        .mul(0.82),
      0,
      0.88
    );

    const dayFoam = tsl.mix(tsl.vec3(0.84, 0.96, 1), tsl.vec3(0.98, 0.99, 1), crestBand);
    const duskTint = tsl.vec3(1, 0.8, 0.6);
    const nightFoam = tsl.mix(
      tsl.vec3(0.34, 0.48, 0.64),
      tsl.vec3(0.68, 0.88, 1),
      tsl.clamp(moonRad, 0.14, 1)
    );
    const litCol = tsl.mix(nightFoam, dayFoam, tsl.clamp(sun.mul(1.15), 0, 1));
    const col = tsl
      .mix(litCol, duskTint, tsl.clamp(hor, 0, 1).mul(0.36))
      .mul(tsl.float(1).sub(rain.mul(0.12)));

    const material = new webgpu.MeshBasicNodeMaterial();
    material.positionNode = pos;
    material.colorNode = col;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * TSL parity for `coastalSurfEffects.ts` dynamic shoreline sea-spray droplets
   * (`citylitCompat === 'coastalSpray'`).
   */
  function tryCoastalSpray(src: THREE.ShaderMaterial, isPoints: boolean): THREE.Material | null {
    if (!isPoints || src.userData.citylitCompat !== 'coastalSpray') return null;
    const u = src.uniforms;
    const time = uniformNumber(src, u.uTime, 0);
    const tide = uniformNumber(src, u.uTide, 0);
    const tideNorm = uniformNumber(src, u.uTideNorm, 0.5);
    const tidalRange = uniformNumber(src, u.uTidalRange, 1);
    const wind = uniformNumber(src, u.uWind, 1);
    const sun = uniformNumber(src, u.uSun, 1);
    const hor = uniformNumber(src, u.uHor, 0);
    const moonRad = uniformNumber(src, u.uMoonRad, 0.75);
    const opacity = uniformNumber(src, u.uOpacity, 1);
    const windDirVal =
      u.uWindDir?.value instanceof THREE.Vector2
        ? u.uWindDir.value.clone()
        : new THREE.Vector2(1, 0);
    const windDir = tsl.uniform(windDirVal);
    if (u.uWindDir) addLink(src, u.uWindDir, windDir);

    const sprayData = tsl.attribute('aSprayData', 'vec4');
    const shoreDir = tsl.attribute('aShoreDir', 'vec2');

    const speed = tsl.clamp(tideNorm, 0, 1).mul(0.22).add(0.44).add(tsl.min(wind, 1.8).mul(0.14));
    const life = tsl.fract(time.mul(speed).add(sprayData.x));
    const tideEnergy = tsl
      .clamp(tideNorm, 0, 1)
      .mul(0.86)
      .add(0.42)
      .mul(tsl.clamp(tidalRange, 0.75, 1.25));
    const windEnergy = tsl.min(wind, 1.8).mul(0.28).add(0.82);
    const arc = life.mul(tsl.float(1).sub(life)).mul(4);
    const burst = life.mul(0.26).add(0.06).mul(sprayData.w);
    const windPush = tsl.min(wind, 2).mul(life).mul(sprayData.w).mul(0.36);

    const local = tsl.positionLocal;
    const pos = tsl.vec3(
      local.x.add(shoreDir.x.mul(burst).mul(0.42)).add(windDir.x.mul(windPush)),
      local.y.add(tide).add(arc.mul(sprayData.y).mul(tideEnergy).mul(windEnergy)),
      local.z.add(shoreDir.y.mul(burst).mul(0.42)).add(windDir.y.mul(windPush))
    );

    const d = tsl.uv().sub(0.5).length();
    const puff = tsl.smoothstep(0.5, 0.06, d);
    const core = tsl.smoothstep(0.24, 0, d);
    const lifeFade = tsl
      .smoothstep(0, 0.16, life)
      .mul(tsl.float(1).sub(tsl.smoothstep(0.58, 1, life)));
    const tideAlpha = tsl.clamp(tideNorm, 0, 1).mul(0.48).add(0.52);
    const alpha = tsl.clamp(
      puff.mul(lifeFade).mul(tideAlpha).mul(opacity).mul(core.mul(0.34).add(0.48)),
      0,
      0.85
    );
    const dropPulse = tsl.sin(life.mul(3.14159265));
    const size = sprayData.z.mul(8).add(5.5).mul(dropPulse).mul(tideNorm.mul(0.48).add(0.72));

    const daySpray = tsl.mix(tsl.vec3(0.82, 0.95, 1), tsl.vec3(0.98, 1, 1), core);
    const duskSpray = tsl.vec3(1, 0.84, 0.68);
    const nightSpray = tsl.mix(
      tsl.vec3(0.42, 0.6, 0.8),
      tsl.vec3(0.76, 0.92, 1),
      tsl.clamp(moonRad, 0.14, 1)
    );
    const col = tsl.mix(
      tsl.mix(nightSpray, daySpray, tsl.clamp(sun.mul(1.15), 0, 1)),
      duskSpray,
      tsl.clamp(hor, 0, 1).mul(sprayData.z.mul(0.18).add(0.35))
    );

    const material = new webgpu.PointsNodeMaterial();
    material.positionNode = pos;
    material.colorNode = col;
    material.opacityNode = alpha;
    material.sizeNode = size;
    material.transparent = true;
    material.depthWrite = false;
    material.blending = src.blending;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * TSL parity for `dissolveDust.ts` golden-angle swirling mist curtain & shimmering
   * motes during landmark and place-slice switches.
   */
  function tryDissolveDust(src: THREE.ShaderMaterial, isPoints: boolean): THREE.Material | null {
    if (!isPoints || src.userData.citylitCompat !== 'dissolveDust') return null;
    const u = src.uniforms;
    const color = uniformColor(src, u.uColor, '#e9eef5');
    const accent = uniformColor(src, u.uAccent, '#ffd98a');
    const opacity = uniformNumber(src, u.uOpacity, 0);
    const elapsed = uniformNumber(src, u.uElapsed, 0);
    const cutY = uniformNumber(src, u.uCutY, 100);
    const dir = uniformNumber(src, u.uDir, 1);
    const spread = uniformNumber(src, u.uSpread, 1);
    const pointScale = uniformNumber(src, u.uPointScale, 180);

    const aDust = tsl.attribute('aDust', 'vec4');
    const angle0 = aDust.x;
    const radius = aDust.y.mul(spread);
    const yOff = aDust.z;
    const seed = aDust.w;
    const swirl = angle0.add(elapsed.mul(seed.mul(0.65).add(0.55)).mul(dir));
    const breathe = tsl
      .sin(elapsed.mul(2.1).add(seed.mul(6.283185)))
      .mul(0.1)
      .add(0.94);
    const driftPhase = tsl.fract(seed.add(elapsed.mul(0.72)));
    const trailY = dir.mul(driftPhase.sub(0.35)).mul(seed.mul(0.75).add(0.85));
    const pos = tsl.vec3(
      tsl.cos(swirl).mul(radius).mul(breathe),
      cutY.add(yOff.mul(0.55)).add(trailY),
      tsl.sin(swirl).mul(radius).mul(breathe)
    );

    const mixK = tsl.smoothstep(0.18, 0.86, seed);
    const twinkle = tsl
      .sin(elapsed.mul(seed.mul(3.1).add(4.2)).add(seed.mul(12.566)))
      .mul(0.38)
      .add(0.62);
    const ptDist = tsl.uv().sub(0.5).length();
    const softDot = tsl.float(1).sub(tsl.smoothstep(0.08, 0.5, ptDist));
    const sizeScale = tsl.mix(0.24, 0.44, seed);

    const material = new webgpu.PointsNodeMaterial();
    material.positionNode = pos;
    material.colorNode = tsl.mix(color.rgb, accent.rgb, mixK);
    material.opacityNode = softDot
      .mul(opacity)
      .mul(twinkle)
      .mul(tsl.mix(0.58, 0.98, mixK));
    material.sizeNode = tsl.clamp(sizeScale.mul(pointScale).mul(0.095), 2.5, 22.0);
    material.transparent = true;
    material.depthWrite = false;
    material.blending = src.blending;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * TSL parity for `placesShaders.ts` weather particles including per-particle
   * active slice matching and intensity culling (fixes white clear-sky dots on WebGPU).
   */
  function tryPlacesWeatherParticles(
    src: THREE.ShaderMaterial,
    isPoints: boolean
  ): THREE.Material | null {
    if (!isPoints || src.userData.citylitCompat !== 'placesWeatherParticles') return null;
    const u = src.uniforms;
    const time = uniformNumber(src, u.uTime, 0);
    const wind = uniformNumber(src, u.uWind, 0);
    const rainInt = uniformNumber(src, u.uRainIntensity, 0);
    const snowInt = uniformNumber(src, u.uSnowIntensity, 0);
    const alpineSnow = uniformNumber(src, u.uAlpineAmbientSnow, 0);
    const pixelRatio = uniformNumber(src, u.uPixelRatio, 1);
    const activeSliceIdx = uniformNumber(src, u.uActiveSliceIdx, 0);
    const sun = uniformNumber(src, u.uSun, 1);
    const sky = uniformColor(src, u.uSky, '#3b6490');

    const aSliceIdx = tsl.attribute('aSliceIdx', 'float');
    const aIsGlobal = tsl.attribute('aIsGlobal', 'float');
    const aType = tsl.attribute('aType', 'float');
    const aSeed = tsl.attribute('aSeed', 'float');
    const local = tsl.positionLocal;

    const sliceMatch = aIsGlobal
      .greaterThan(0.5)
      .or(tsl.abs(aSliceIdx.sub(activeSliceIdx)).lessThanEqual(0.25));
    const globalSnowDom = tsl.step(rainInt.add(0.02), snowInt);
    const isSnow = tsl.select(
      aIsGlobal.greaterThan(0.5),
      globalSnowDom,
      tsl.float(1).sub(tsl.step(0.5, aType))
    );
    const isSnowBool = isSnow.greaterThan(0.5);

    const intensity = tsl.select(
      aIsGlobal.greaterThan(0.5),
      tsl.max(rainInt, snowInt),
      tsl.select(
        isSnowBool,
        tsl.max(snowInt, alpineSnow),
        tsl.clamp(rainInt.mul(0.92).add(0.18), 0, 1)
      )
    );
    const activeParticle = sliceMatch
      .and(intensity.greaterThanEqual(0.015))
      .and(aSeed.lessThanEqual(intensity.mul(1.18)));
    const seedFade = tsl.smoothstep(intensity.mul(1.18), intensity.mul(0.68), aSeed);

    const boxW = tsl.select(aIsGlobal.greaterThan(0.5), tsl.float(8.6), tsl.float(3.8));
    const boxH = tsl.select(aIsGlobal.greaterThan(0.5), tsl.float(5.6), tsl.float(3.9));
    const halfW = boxW.mul(0.5);

    const gustWave = tsl.sin(
      local.x
        .mul(0.34)
        .add(local.z.mul(0.26))
        .sub(time.mul(wind.mul(0.85).add(1.25)))
        .add(aSeed.mul(1.6))
    );
    const gustWave2 = tsl.cos(local.x.mul(0.22).sub(local.z.mul(0.3)).add(time.mul(0.92)));
    const gust = gustWave
      .mul(0.42)
      .add(0.58)
      .mul(gustWave2.mul(0.28).add(0.72))
      .mul(wind.mul(0.92).add(0.38));

    const snowFall = tsl.mod(local.y.sub(time.mul(aSeed.mul(0.44).add(0.48))), boxH);
    const swirlX = tsl.sin(time.mul(1.45).add(aSeed.mul(21)).add(snowFall.mul(1.55))).mul(0.2);
    const swirlZ = tsl.cos(time.mul(1.15).add(aSeed.mul(15)).add(snowFall.mul(1.25))).mul(0.18);
    const snowX = tsl
      .mod(
        local.x
          .add(time.mul(gust.mul(0.58).add(0.28)))
          .add(swirlX)
          .add(halfW),
        boxW
      )
      .sub(halfW);
    const snowZ = tsl
      .mod(
        local.z
          .add(time.mul(gust.mul(0.26).add(0.12)))
          .add(swirlZ)
          .add(halfW),
        boxW
      )
      .sub(halfW);

    const rainFall = tsl.mod(
      local.y.sub(time.mul(rainInt.mul(4.2).add(4.8).add(aSeed.mul(3.1)))),
      boxH
    );
    const rainX = tsl
      .mod(local.x.add(time.mul(gust.mul(rainInt.mul(1.05).add(1.4)).add(0.68))).add(halfW), boxW)
      .sub(halfW);
    const rainZ = tsl
      .mod(local.z.add(time.mul(gust.mul(rainInt.mul(0.42).add(0.55)).add(0.28))).add(halfW), boxW)
      .sub(halfW);

    const simY = tsl.select(isSnowBool, snowFall, rainFall);
    const simPos = tsl.select(
      isSnowBool,
      tsl.vec3(snowX, snowFall, snowZ),
      tsl.vec3(rainX, rainFall, rainZ)
    );
    const finalPos = tsl.select(activeParticle, simPos, tsl.vec3(0, -100, 0));

    const fadeBot = tsl.smoothstep(0, 0.42, simY);
    const fadeTop = tsl.float(1).sub(tsl.smoothstep(boxH.sub(0.65), boxH, simY));
    const radialFade = tsl.select(
      aIsGlobal.greaterThan(0.5),
      tsl.float(1),
      tsl.float(1).sub(tsl.smoothstep(1.1, halfW.mul(1.02), tsl.vec2(simPos.x, simPos.z).length()))
    );
    const densFade = tsl.smoothstep(0.02, 0.28, intensity);
    const baseOpacity = tsl.select(
      isSnowBool,
      tsl.select(aIsGlobal.greaterThan(0.5), tsl.float(0.88), tsl.float(0.68)),
      tsl.float(0.64)
    );

    const pUv = tsl.uv().sub(0.5);
    const r = pUv.length().mul(2);
    const ang = tsl.atan(pUv.y, pUv.x).add(aSeed.mul(6.28));
    const crystal = tsl.cos(ang.mul(6)).mul(0.35).add(0.65);
    const snowMask = tsl.clamp(
      tsl
        .float(1)
        .sub(tsl.smoothstep(0.18, crystal.mul(0.85), r))
        .add(
          tsl
            .float(1)
            .sub(tsl.smoothstep(0, 1, r))
            .mul(0.45)
        ),
      0,
      1
    );
    const streakWidth = tsl.smoothstep(0.18, 0.03, tsl.abs(pUv.x));
    const streakLen = tsl.float(1).sub(tsl.smoothstep(0.08, 0.48, tsl.abs(pUv.y)));
    const rainMask = streakWidth.mul(streakLen);
    const mask = tsl.select(isSnowBool, snowMask, rainMask);

    const snowCol = tsl.mix(tsl.vec3(0.84, 0.91, 1), tsl.vec3(1, 0.99, 0.97), sun);
    const rainCol = tsl.mix(
      tsl.vec3(0.55, 0.72, 0.9),
      tsl.mix(sky.rgb.mul(1.15), tsl.vec3(0.88, 0.95, 1), 0.55),
      sun.mul(0.4).add(0.6)
    );
    const activeAlpha = tsl.select(activeParticle, tsl.float(1), tsl.float(0));

    const material = new webgpu.PointsNodeMaterial();
    material.positionNode = finalPos;
    material.colorNode = tsl.select(isSnowBool, snowCol, rainCol);
    material.opacityNode = activeAlpha
      .mul(seedFade)
      .mul(mask)
      .mul(fadeBot)
      .mul(fadeTop)
      .mul(radialFade)
      .mul(densFade)
      .mul(baseOpacity);
    material.sizeNode = tsl.clamp(
      tsl.select(isSnowBool, tsl.mix(4.5, 9.5, aSeed), tsl.mix(8.5, 15.0, aSeed)).mul(pixelRatio),
      2.0,
      18.0
    );
    material.transparent = true;
    material.depthWrite = false;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /** Animated rain/snow points: the GLSL vertex fall and drift, in TSL with soft radial dots. */
  function tryWeatherParticles(
    src: THREE.ShaderMaterial,
    isPoints: boolean
  ): THREE.Material | null {
    const u = src.uniforms;
    if (!isPoints || !u.uTime || !u.uWind || !u.uOpacity || !u.uColor) return null;
    const isRain = src.vertexShader.includes('vec4 aSeed');

    const time = uniformNumber(src, u.uTime, 0);
    const wind = uniformNumber(src, u.uWind, 0);
    const opacity = uniformNumber(src, u.uOpacity, 0);
    const color = uniformColor(src, u.uColor, '#f2f6ff');

    const seed4 = isRain ? tsl.attribute('aSeed', 'vec4') : null;
    const seed3 = isRain ? null : tsl.attribute('aSeed', 'vec3');
    // Eased live wind bearing, shared with the foliage and coastal spray. Present
    // on the snow material only after this build, so default to the old +x drift.
    const windDirVal =
      u.uWindDir?.value instanceof THREE.Vector2
        ? u.uWindDir.value.clone()
        : new THREE.Vector2(1, 0);
    const windDir = tsl.uniform(windDirVal);
    if (u.uWindDir) addLink(src, u.uWindDir, windDir);
    let position;
    let fade;
    if (seed4) {
      const fall = tsl.mod(seed4.y.sub(time.mul(19)), 18);
      const drift = windDir.mul(time.mul(wind).mul(1.4));
      const driftX = tsl.mod(seed4.x.add(drift.x).add(14), 28).sub(14);
      const driftZ = tsl.mod(seed4.z.add(drift.y).add(14), 28).sub(14);
      const push = seed4.w.mul(0.08);
      position = tsl.vec3(
        driftX.add(windDir.x.mul(push)),
        fall.sub(seed4.w.mul(0.65)),
        driftZ.add(windDir.y.mul(push))
      );
      fade = tsl.smoothstep(0, 1.5, fall).mul(tsl.float(1).sub(tsl.smoothstep(15.5, 18, fall)));
    } else if (seed3) {
      const fall = tsl.mod(seed3.y.sub(time.mul(2.2)), 20);
      const drift = tsl.sin(time.mul(0.45).add(seed3.z.mul(0.7))).mul(0.8);
      const driftZ = tsl.sin(time.mul(0.37).add(seed3.x.mul(0.6))).mul(0.5);
      const push = windDir.mul(wind.mul(0.14));
      position = tsl.vec3(seed3.x.add(drift).add(push.x), fall, seed3.z.add(driftZ).add(push.y));
      fade = tsl.smoothstep(0, 1, fall).mul(tsl.float(1).sub(tsl.smoothstep(17, 20, fall)));
    } else {
      return null;
    }

    const pointScale = uniformNumber(src, u.uPointScale, 1);
    const ptQ = tsl.uv().sub(0.5);
    const ptR2 = tsl.dot(ptQ, ptQ).mul(4);
    const core = tsl.exp(ptR2.mul(-4.2));
    const halo = tsl
      .float(1)
      .sub(tsl.smoothstep(0, 1, ptR2))
      .mul(0.42);
    const softDot = tsl.clamp(core.add(halo), 0, 1);

    const material = new webgpu.PointsNodeMaterial();
    material.positionNode = position;
    material.colorNode = color;
    material.opacityNode = opacity.mul(fade).mul(softDot);
    material.sizeNode = tsl.clamp(
      (isRain ? tsl.float(3.2) : tsl.float(2.85)).mul(pointScale),
      2.0,
      8.5
    );
    material.transparent = src.transparent;
    material.depthWrite = src.depthWrite;
    material.blending = src.blending;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * TSL parity for `siteAtmosphere.ts` volumetric-feel fog, spray mist, dust
   * haze and heat shimmer shells. Preserves vertical feathering, view-normal
   * silhouette edge fade, and multi-mode animated wisp modulation.
   */
  function trySiteAtmosphere(src: THREE.ShaderMaterial): THREE.Material | null {
    const u = src.uniforms;
    const matches =
      src.userData.citylitCompat === 'siteAtmosphere' ||
      Boolean(u.uTime && u.uOpacity && u.uDensity && u.uWind && u.uColor && u.uSeed && u.uMode);
    if (!matches || !u.uOpacity || !u.uColor) return null;

    const time = uniformNumber(src, u.uTime, 0);
    const opacity = uniformNumber(src, u.uOpacity, 0);
    const density = uniformNumber(src, u.uDensity, 1);
    const wind = uniformNumber(src, u.uWind, 1);
    const color = uniformColor(src, u.uColor, '#dce8f6');
    const seed = uniformNumber(src, u.uSeed, 1);
    const mode = uniformNumber(src, u.uMode, 0);

    const vUv = tsl.uv();
    const world = tsl.positionWorld;
    const ang = tsl.atan(world.z, world.x);
    const facing = tsl.abs(tsl.dot(tsl.normalView, tsl.positionViewDirection));
    const viewMask = tsl.pow(facing, 0.82);
    const vertMask = tsl
      .smoothstep(0, 0.3, vUv.y)
      .mul(tsl.float(1).sub(tsl.smoothstep(0.55, 1, vUv.y)));

    const drift = time.mul(wind.mul(0.028).add(0.045));
    const swirl = tsl.sin(vUv.y.mul(5).sub(time.mul(1.4))).mul(0.45);
    const heatCoord = tsl.vec3(
      ang.mul(3.8).add(swirl),
      vUv.y.mul(2.4).sub(time.mul(0.38)).add(seed),
      seed.mul(0.3)
    );

    const sprayCoord = tsl.vec3(
      ang.mul(3.2).sub(drift.mul(0.8)).add(seed),
      vUv.y.mul(2.8).sub(time.mul(0.24)),
      seed.mul(0.5)
    );

    const fogCoord = tsl.vec3(
      ang.mul(2.4).add(drift).add(seed),
      vUv.y.mul(1.9).add(tsl.sin(ang.mul(2).add(seed)).mul(0.25)),
      seed.mul(0.7)
    );
    // Select the inputs before evaluating noise. All three effects use the
    // same octave sequence, but have different coordinates and thresholds.
    const heat = mode.greaterThan(1.5);
    const spray = mode.greaterThan(0.5);
    const coord = tsl.select(heat, heatCoord, tsl.select(spray, sprayCoord, fogCoord.mul(density)));
    const low = tsl.select(heat, tsl.float(0.32), tsl.float(0.28));
    const high = tsl.select(
      heat,
      tsl.float(0.82),
      tsl.select(spray, tsl.float(0.78), tsl.float(0.8))
    );
    const noise = tsl.mx_fractal_noise_float(coord, 3, 2.04, 0.5).add(0.5);
    const wisp = tsl.smoothstep(low, high, noise);
    const alpha = tsl.clamp(opacity.mul(vertMask).mul(viewMask).mul(wisp), 0, 0.72);

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.blending = src.blending;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * TSL parity for `siteAtmosphere.ts` GPU micro-wildlife points (coastal/wetland
   * soaring seabirds, nocturnal fireflies, and sunlit arid dust motes).
   */
  function tryAtmosphereWildlife(
    src: THREE.ShaderMaterial,
    isPoints: boolean
  ): THREE.Material | null {
    const u = src.uniforms;
    const matches =
      src.userData.citylitCompat === 'atmosphereWildlife' ||
      Boolean(isPoints && u.uTime && u.uOpacity && u.uMode && u.uNight && u.uWind && u.uPointScale);
    if (!matches || !isPoints || !u.uOpacity || !u.uTime) return null;

    const time = uniformNumber(src, u.uTime, 0);
    const opacity = uniformNumber(src, u.uOpacity, 0);
    const mode = uniformNumber(src, u.uMode, 0);
    const wind = uniformNumber(src, u.uWind, 1);

    const seed = tsl.attribute('aSeed', 'vec4');
    const idx = seed.x;
    const ang = seed.y;
    const radK = seed.z;
    const hK = seed.w;

    const isBird = mode.greaterThan(0.5).and(mode.lessThan(1.5));
    const isMote = mode.greaterThanEqual(1.5);

    // 1) Soaring seabirds
    const dirSign = tsl.select(tsl.mod(idx, 2).lessThan(0.5), tsl.float(1), tsl.float(-1));
    const orbitAng = ang.add(time.mul(radK.mul(0.14).add(0.24)).mul(dirSign));
    const birdR = radK.mul(5.8).add(4.4);
    const birdPos = tsl.vec3(
      tsl.cos(orbitAng).mul(birdR),
      tsl.sin(time.mul(1.3).add(ang)).mul(0.35).add(hK.mul(3.4)).add(4.8),
      tsl.sin(orbitAng.mul(1.12)).mul(birdR).mul(0.85)
    );

    // 2) Sunlit arid motes
    const moteAng = ang.add(time.mul(0.12));
    const moteR = radK.mul(6.8).add(2);
    const moteH = tsl.fract(hK.add(time.mul(0.045)));
    const motePos = tsl.vec3(
      tsl
        .cos(moteAng)
        .mul(moteR)
        .add(tsl.sin(time.mul(0.7).add(idx)).mul(wind.mul(0.18).add(0.25))),
      moteH.mul(3.2).add(0.7),
      tsl.sin(moteAng).mul(moteR)
    );

    // 0) Bio-luminescent fireflies
    const wander = ang.add(time.mul(radK.mul(0.16).add(0.18)));
    const flyR = radK.mul(5.6).add(1.6);
    const flyPos = tsl.vec3(
      tsl
        .cos(wander)
        .mul(flyR)
        .add(tsl.sin(time.mul(1.1).add(idx.mul(1.7))).mul(0.45)),
      tsl.sin(time.mul(1.9).add(idx)).mul(0.28).add(hK.mul(2.15)).add(0.55),
      tsl
        .sin(wander)
        .mul(flyR)
        .add(tsl.cos(time.mul(0.9).add(idx.mul(1.3))).mul(0.45))
    );

    const pos = tsl.select(isBird, birdPos, tsl.select(isMote, motePos, flyPos));

    const motePulse = tsl.sin(moteH.mul(3.14159265));
    const flyPulseBase = tsl.max(tsl.sin(time.mul(radK.mul(2.2).add(1.8)).add(idx.mul(2.7))), 0);
    const flyPulse = flyPulseBase.mul(flyPulseBase).mul(flyPulseBase);
    const birdPulse = tsl.sin(time.mul(5.2).add(ang)).mul(0.22).add(0.78);
    const pulse = tsl.select(isBird, birdPulse, tsl.select(isMote, motePulse, flyPulse));

    const ptUv = tsl.uv().sub(0.5);
    const radial = tsl.max(tsl.float(1).sub(ptUv.length().mul(2)), 0);
    const glow = tsl.pow(radial, 1.8);

    // Gull wing V-silhouette parity for soaring coastal/wetland seabirds.
    const flap = tsl.sin(time.mul(5.8).add(ang.mul(4))).mul(0.14);
    const archY = tsl.abs(ptUv.x).mul(flap.add(0.42)).sub(0.08);
    const wingDist = tsl.abs(ptUv.y.sub(archY));
    const wingSpan = tsl.float(1).sub(tsl.smoothstep(0.12, 0.46, tsl.abs(ptUv.x)));
    const wingMask = tsl
      .float(1)
      .sub(tsl.smoothstep(0.025, 0.095, wingDist))
      .mul(wingSpan);

    const birdCol = tsl.mix(tsl.vec3(0.92, 0.95, 0.98), tsl.vec3(0.76, 0.8, 0.86), tsl.abs(ptUv.x));
    const moteCol = tsl.vec3(1, 0.86, 0.56);
    const flyCol = tsl.mix(tsl.vec3(0.76, 1, 0.42), tsl.vec3(1, 0.85, 0.35), radK);
    const color = tsl.select(isBird, birdCol, tsl.select(isMote, moteCol, flyCol));
    const alphaShape = tsl.select(isBird, wingMask.mul(0.88), glow.mul(pulse));

    const material = new webgpu.PointsNodeMaterial();
    material.positionNode = pos;
    material.colorNode = color;
    material.opacityNode = alphaShape.mul(opacity);
    material.sizeNode = tsl.select(isBird, tsl.float(10.5), tsl.float(5.5));
    material.transparent = true;
    material.depthWrite = false;
    material.blending = src.blending;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * TSL parity for `placesShaders.ts` `createSliceMistMaterial` (Table Mountain
   * tablecloth plumes, waterfall spray mist, and coastal estuary drift).
   */
  function trySliceMist(src: THREE.ShaderMaterial): THREE.Material | null {
    const u = src.uniforms;
    const matches =
      src.userData.citylitCompat === 'sliceMist' ||
      Boolean(u.uTint && u.uOpacity && u.uWind && u.uLit && u.uSun && u.uTime && u.uVolSunDir);
    if (!matches || !u.uTint || !u.uOpacity) return null;

    const tint = uniformColor(src, u.uTint, '#eef6fc');
    const opacity = uniformNumber(src, u.uOpacity, 0.52);
    const wind = uniformNumber(src, u.uWind, 0.65);
    const lit = uniformNumber(src, u.uLit, 0);
    const sun = uniformNumber(src, u.uSun, 1);
    const time = uniformNumber(src, u.uTime, 0);
    const sunColor = u.uVolSunColor ? uniformColor(src, u.uVolSunColor, '#fff2d6') : null;

    const vUv = tsl.uv();
    const r = vUv.sub(0.5).mul(2).length();
    const radial = tsl.float(1).sub(tsl.smoothstep(0.16, 1, r));
    const speed = wind.mul(0.1).add(0.16);
    const driftUv = tsl.vec3(
      vUv.x.mul(3.6).add(time.mul(speed)),
      vUv.y.mul(3.6).sub(time.mul(0.11)),
      time.mul(0.06)
    );
    const billow = tsl.mx_fractal_noise_float(driftUv, 3, 2.04, 0.5).add(0.5);
    const wisp = tsl.smoothstep(0.24, 0.78, billow);
    const alpha = tsl.clamp(radial.mul(wisp).mul(opacity).mul(billow.mul(0.34).add(0.78)), 0, 0.88);

    const nightCol = tsl.mix(tint, tsl.vec3(0.22, 0.29, 0.44), tsl.clamp(lit, 0, 1).mul(0.72));
    const warmCol = tsl.mix(
      nightCol,
      tsl.vec3(1, 0.86, 0.7),
      tsl.float(1).sub(sun).mul(tsl.float(1).sub(lit)).mul(0.45)
    );
    const shaded = tsl.mix(warmCol.mul(0.9), warmCol.mul(1.12), billow);
    const color = sunColor
      ? shaded.add(
          sunColor
            .mul(sun)
            .mul(0.16)
            .mul(tsl.float(1).sub(radial.mul(0.45)))
        )
      : shaded;

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * TSL parity for `detailPass.ts` on PBR surfaces: upgrades standard/physical
   * materials tagged with `microDetailOptions` to node materials carrying
   * world-space multi-octave noise modulation on albedo, roughness, and normals.
   */
  function tryMicroDetailStandard(material: THREE.Material): THREE.Material | null {
    const standard = material as THREE.MeshStandardMaterial;
    if (!standard.isMeshStandardMaterial) return null;
    if (standard.transparent || standard.opacity < 1) return null;
    const opts = standard.userData?.microDetailOptions as
      | { scale?: number; albedo?: number; roughness?: number; bump?: number }
      | undefined;
    if (!opts) return null;

    const scale = opts.scale ?? 3.4;
    const albedo = opts.albedo ?? 0.34;
    const rough = opts.roughness ?? 0.5;
    const bump = opts.bump ?? 0.16;

    const nodeMat = (standard as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial
      ? new webgpu.MeshPhysicalNodeMaterial()
      : new webgpu.MeshStandardNodeMaterial();
    nodeMat.copy(standard as THREE.MeshPhysicalMaterial);

    const p = tsl.positionWorld.mul(scale);
    const d0 = tsl.mx_fractal_noise_float(p, 3, 2.11, 0.5);
    const d1 = tsl.mx_fractal_noise_float(p.mul(0.41).add(tsl.vec3(3.1, 1.7, 9.3)), 3, 2.11, 0.5);
    const detail = tsl.clamp(tsl.mix(d0, d1, 0.45).add(0.5), 0, 1);

    if (albedo > 0) {
      nodeMat.colorNode = tsl.materialColor.mul(
        tsl.mix(tsl.float(1), detail.mul(0.42).add(0.8), albedo)
      );
    }
    if (rough > 0) {
      nodeMat.roughnessNode = tsl.clamp(
        tsl.materialRoughness.mul(tsl.mix(tsl.float(1), detail.mul(0.46).add(0.78), rough)),
        0.03,
        1
      );
    }
    if (bump > 0) {
      const dpdx = tsl.dFdx(tsl.positionView);
      const dpdy = tsl.dFdy(tsl.positionView);
      const dhx = tsl.dFdx(detail);
      const dhy = tsl.dFdy(detail);
      const r1 = tsl.cross(dpdy, tsl.materialNormal);
      const r2 = tsl.cross(tsl.materialNormal, dpdx);
      const det = tsl.dot(dpdx, r1);
      const gradScale = tsl.select(
        tsl.abs(det).greaterThan(1e-6),
        tsl.float(bump * 0.45).div(det),
        tsl.float(0)
      );
      nodeMat.normalNode = tsl.normalize(
        tsl.materialNormal.sub(r1.mul(dhx).add(r2.mul(dhy)).mul(gradScale))
      );
    }
    attachDissolveNodes(standard, nodeMat);
    return nodeMat;
  }

  /**
   * Attach organic undulating noise dissolve + dual-layer site-tinted rim glow
   * to opaque PBR WebGPU node materials, matching `applyDissolveToShader` in GLSL.
   */
  function attachDissolveNodes(
    src: THREE.MeshStandardMaterial,
    nodeMat: InstanceType<WebGPUModule['MeshStandardNodeMaterial']>
  ): void {
    if (src.userData?.noDissolve || src.transparent || src.opacity < 1) return;
    const wp = tsl.positionWorld;
    const grainCell = tsl.floor(wp.mul(26));
    const grain = tsl.fract(
      tsl.sin(tsl.dot(grainCell, tsl.vec3(12.9898, 78.233, 37.719))).mul(43758.5453)
    );
    const dn = tsl
      .sin(wp.x.mul(1.85).add(wp.z.mul(1.45)))
      .mul(0.11)
      .add(tsl.cos(wp.z.mul(2.3).sub(wp.x.mul(1.1))).mul(0.07))
      .add(grain.sub(0.5).mul(0.16));
    const edgeY = dissolveDY.add(dn);
    const active = dissolveDY
      .lessThan(90)
      .and(tsl.dot(wp.xz, wp.xz).lessThan(110))
      .and(wp.y.lessThan(14));
    const visibleMask = active.not().or(wp.y.lessThanEqual(edgeY));
    nodeMat.maskNode = visibleMask;

    const band = tsl.smoothstep(edgeY.sub(0.56), edgeY, wp.y);
    const rim = tsl.smoothstep(edgeY.sub(0.14), edgeY, wp.y);
    const glowAmt = tsl.select(active, band.mul(0.58).add(rim.mul(1.85)), tsl.float(0));
    nodeMat.emissiveNode = tsl.materialEmissive.add(dissolveCol.rgb.mul(glowAmt));
  }

  /**
   * Soft volumetric light beams (`citylitCompat === 'volumetricBeam'`): lighthouse
   * beams, Voortrekker oculus shaft, and waterfall plunge mist.
   */
  function tryVolumetricBeam(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'volumetricBeam') return null;
    const u = src.uniforms;
    const time = uniformNumber(src, u.uTime, 0);
    const color = uniformColor(src, u.uColor, '#fff4b8');
    const opacity = uniformNumber(src, u.uOpacity, 0.24);
    const softBottom = uniformNumber(src, u.uSoftBottom, 0.22);
    const softTop = uniformNumber(src, u.uSoftTop, 0.16);
    const dust = uniformNumber(src, u.uDust, 0.24);

    const vUv = tsl.uv();
    const world = tsl.positionWorld;
    const facing = tsl.pow(tsl.abs(tsl.dot(tsl.normalView, tsl.positionViewDirection)), 1.35);
    const axial = tsl
      .smoothstep(0, tsl.max(0.02, softBottom), vUv.y)
      .mul(tsl.float(1).sub(tsl.smoothstep(tsl.float(1).sub(tsl.max(0.02, softTop)), 1, vUv.y)));
    const mote = tsl
      .sin(vUv.y.mul(16).sub(time.mul(0.95)).add(world.x.mul(2.3)))
      .mul(tsl.cos(vUv.x.mul(12).add(time.mul(0.65))))
      .mul(dust)
      .add(0.88);
    const alpha = tsl.clamp(facing.mul(axial).mul(mote).mul(opacity), 0, 0.85);

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.blending = src.blending;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * Animated Kelvin V-wake ribbon behind vessels (`citylitCompat === 'vesselWake'`).
   */
  function tryVesselWake(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'vesselWake') return null;
    const u = src.uniforms;
    const time = uniformNumber(src, u.uTime, 0);
    const color = uniformColor(src, u.uColor, '#e4f7ff');
    const opacity = uniformNumber(src, u.uOpacity, 0.58);

    const vUv = tsl.uv();
    const tail = tsl.float(1).sub(vUv.x);
    const across = tsl.abs(vUv.y.sub(0.5)).mul(2);
    const arm = tsl
      .smoothstep(0.32, 0.72, across)
      .mul(tsl.float(1).sub(tsl.smoothstep(0.82, 1, across)));
    const wash = tsl
      .float(1)
      .sub(tsl.smoothstep(0, 0.55, across))
      .mul(tsl.float(1).sub(tail))
      .mul(0.45);
    const ripple = tsl
      .sin(tail.mul(26).sub(time.mul(3.8)).add(across.mul(3)))
      .mul(0.45)
      .add(0.55);
    const lenEnv = tsl
      .smoothstep(0.02, 0.16, tail)
      .mul(tsl.float(1).sub(tsl.smoothstep(0.55, 1, tail)));
    const alpha = tsl.clamp(arm.mul(ripple).add(wash).mul(lenEnv).mul(opacity), 0, 0.85);

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  /**
   * Underwater floor caustic web (`citylitCompat === 'seabedCaustics'`).
   */
  function trySeabedCaustics(src: THREE.ShaderMaterial): THREE.Material | null {
    if (src.userData.citylitCompat !== 'seabedCaustics') return null;
    const u = src.uniforms;
    const time = uniformNumber(src, u.uTime, 0);
    const color = uniformColor(src, u.uColor, '#8be8ee');
    const opacity = uniformNumber(src, u.uOpacity, 0.22);

    const p = tsl.uv().mul(2).sub(1);
    const radial = tsl.float(1).sub(tsl.smoothstep(0.35, 1, p.length()));
    const w1 = tsl.sin(
      p.x
        .mul(11)
        .add(time.mul(1.4))
        .add(tsl.sin(p.y.mul(8).sub(time.mul(1.1))))
    );
    const w2 = tsl.cos(
      p.y
        .mul(12)
        .sub(time.mul(1.2))
        .add(tsl.cos(p.x.mul(9).add(time.mul(0.9))))
    );
    const web = tsl.pow(tsl.clamp(w1.mul(w2).mul(0.5).add(0.5), 0, 1), 3);
    const alpha = radial.mul(web).mul(opacity);

    const material = new webgpu.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.blending = src.blending;
    material.side = src.side;
    material.toneMapped = src.toneMapped;
    return material;
  }

  function convert(material: THREE.Material, isPoints: boolean): THREE.Material {
    if (material.userData.citylitReviewOriginal) return material;
    const cached = converted.get(material);
    if (cached) return cached;

    if (!(material instanceof THREE.ShaderMaterial)) {
      const micro = tryMicroDetailStandard(material);
      if (micro) return registerReplacement(material, micro);
      const standard = material as THREE.MeshStandardMaterial;
      if (
        dissolveDySource &&
        standard.isMeshStandardMaterial &&
        !standard.transparent &&
        standard.opacity >= 1 &&
        !standard.userData?.noDissolve
      ) {
        const nodeMat = (standard as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial
          ? new webgpu.MeshPhysicalNodeMaterial()
          : new webgpu.MeshStandardNodeMaterial();
        nodeMat.copy(standard as THREE.MeshPhysicalMaterial);
        attachDissolveNodes(standard, nodeMat);
        return registerReplacement(material, nodeMat);
      }
      converted.set(material, material);
      return material;
    }

    const src = material as THREE.ShaderMaterial;
    const specialised =
      tryGlobeOcean(src) ??
      tryGlobeClouds(src) ??
      tryGlobeAtmosphere(src) ??
      trySkyMaterial(src) ??
      tryMoonDisc(src) ??
      tryHeroClouds(src) ??
      trySunShafts(src) ??
      trySiteAtmosphere(src) ??
      tryAtmosphereWildlife(src, isPoints) ??
      trySliceMist(src) ??
      tryPlacesMist(src) ??
      tryHorizonRing(src) ??
      tryGroundSheen(src) ??
      tryDissolveDust(src, isPoints) ??
      tryPlacesWeatherParticles(src, isPoints) ??
      tryWeatherParticles(src, isPoints) ??
      tryCoastalBreaker(src) ??
      tryCoastalSpray(src, isPoints) ??
      tryVolumetricBeam(src) ??
      tryVesselWake(src) ??
      trySeabedCaustics(src) ??
      tryWaterMaterial(src);
    if (specialised) return registerReplacement(material, specialised);

    const baseColor = findUniform(src, COLOR_UNIFORMS, (v) => v instanceof THREE.Color);
    const alpha = findUniform(src, ALPHA_UNIFORMS, (v) => typeof v === 'number');
    const intensity = findUniform(src, INTENSITY_UNIFORMS, (v) => typeof v === 'number');
    const baseNode = tsl.uniform(new THREE.Color((baseColor?.value as THREE.Color) ?? '#ffffff'));
    addLink(src, baseColor ?? undefined, baseNode);
    const intensityNode = intensity ? tsl.uniform(intensity.value as number) : null;
    if (intensityNode) addLink(src, intensity ?? undefined, intensityNode);
    const colorNode = intensityNode && !baseColor ? baseNode.mul(intensityNode) : baseNode;

    const replacement = isPoints
      ? new webgpu.PointsNodeMaterial()
      : new webgpu.MeshBasicNodeMaterial();
    replacement.colorNode = colorNode;
    if (alpha) {
      const opacityNode = tsl.uniform(alpha.value as number);
      replacement.opacityNode = opacityNode;
      addLink(src, alpha, opacityNode);
    }
    replacement.transparent = src.transparent;
    const additive = src.blending === THREE.AdditiveBlending;
    replacement.opacity = alpha || !additive ? src.opacity : Math.min(src.opacity, 0.18);
    if (additive && !alpha) {
      const radial = tsl
        .pow(tsl.max(tsl.float(1).sub(tsl.uv().sub(0.5).mul(2).length()), 0), 1.5)
        .mul(replacement.opacity);
      replacement.opacityNode = radial;
    }
    replacement.blending = src.blending;
    replacement.side = src.side;
    replacement.depthWrite = src.depthWrite;
    replacement.depthTest = src.depthTest;
    replacement.depthFunc = src.depthFunc;
    replacement.toneMapped = src.toneMapped;
    replacement.vertexColors = src.vertexColors;

    return registerReplacement(material, replacement);
  }

  function ensureGeometryUvs(
    geometry: THREE.BufferGeometry | undefined,
    mat: THREE.Material | THREE.Material[]
  ): void {
    if (!geometry || geometry.getAttribute('uv') || uvPatched.has(geometry)) return;
    let needsUv = false;
    if (Array.isArray(mat)) {
      for (let i = 0; i < mat.length; i++) {
        if (materialNeedsUv(mat[i])) {
          needsUv = true;
          break;
        }
      }
    } else {
      needsUv = materialNeedsUv(mat);
    }
    if (!needsUv) return;
    uvPatched.add(geometry);
    const count = geometry.getAttribute('position')?.count ?? 0;
    if (count > 0) {
      geometry.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(count * 2).fill(0.5), 2)
      );
    }
  }

  return {
    adaptScene(root, visibleOnly = false, checkColorStore = false) {
      let preserveColor = !checkColorStore;
      traverseStack.length = 0;
      traverseStack.push(root);
      while (traverseStack.length > 0) {
        const object = traverseStack.pop()!;
        // LOD.update can select a currently hidden child during render.
        // Explicit compilation and prewarming still prepare the whole tree.
        if (visibleOnly && !object.visible && !(object.parent as THREE.LOD | null)?.isLOD) continue;
        const children = object.children;
        for (let i = children.length - 1; i >= 0; i--) {
          traverseStack.push(children[i]);
        }
        const candidate = object as THREE.Mesh;
        const mat = candidate.material;
        if (!mat) continue;
        // Refraction may be toggled in place on an already-adapted material.
        if (!preserveColor)
          preserveColor = Array.isArray(mat) ? mat.some(needsSceneColor) : needsSceneColor(mat);
        ensureGeometryUvs(candidate.geometry, mat);
        if (adaptedMaterialOf.get(object) === mat) continue;

        const isPoints = object instanceof THREE.Points;
        if (Array.isArray(mat)) {
          for (let i = 0; i < mat.length; i++) {
            mat[i] = convert(mat[i], isPoints);
          }
          adaptedMaterialOf.set(object, mat);
        } else {
          const next = convert(mat, isPoints);
          candidate.material = next;
          adaptedMaterialOf.set(object, next);
        }
      }
      return preserveColor;
    },
    setDissolveSource(dy, color) {
      dissolveDySource = dy;
      dissolveColSource = color;
    },
    syncUniforms() {
      if (dissolveDySource) dissolveDY.value = dissolveDySource.value;
      if (dissolveColSource && dissolveCol.value instanceof THREE.Color) {
        dissolveCol.value.copy(dissolveColSource.value);
      }
      for (let i = 0; i < links.length; i++) {
        const link = links[i];
        const sourceValue = link.source.value;
        // Most links are scalar (time, opacity, wind). Avoid four prototype
        // checks and redundant stores for values unchanged since the last draw.
        if (typeof sourceValue === 'number') {
          if (!Object.is(link.node.value, sourceValue)) link.node.value = sourceValue;
        } else if (sourceValue === link.node.value) {
          continue;
        } else if (sourceValue instanceof THREE.Vector4) {
          if (link.node.value instanceof THREE.Vector4) link.node.value.copy(sourceValue);
          else link.node.value = sourceValue.clone();
        } else if (sourceValue instanceof THREE.Vector3) {
          if (link.node.value instanceof THREE.Vector3) link.node.value.copy(sourceValue);
          else link.node.value = sourceValue.clone();
        } else if (sourceValue instanceof THREE.Vector2) {
          if (link.node.value instanceof THREE.Vector2) link.node.value.copy(sourceValue);
          else link.node.value = sourceValue.clone();
        } else if (sourceValue instanceof THREE.Color) {
          if (link.node.value instanceof THREE.Color) link.node.value.copy(sourceValue);
          else link.node.value = sourceValue.clone();
        }
      }
    },
    dispose() {
      dissolveDySource = null;
      dissolveColSource = null;
      for (const material of replacements) material.dispose();
      replacements.clear();
      links.length = 0;
    },
  };
}
