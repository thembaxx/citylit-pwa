import * as THREE from 'three';
import type { LandmarkBiome } from '../types/citylit';
import { getSoftTexture, WU } from './shaders';

export interface HorizonUpdateOptions {
  fogColor: THREE.Color;
  skyColor: THREE.Color;
  sunGlow: THREE.Color;
  /** City-specific colour pumped into the sky by its street lighting. */
  pollutionTint: THREE.Color;
  hor: number;
  night: number;
  rain: number;
  studioWeight: number;
  placesMode?: boolean;
}

export interface HorizonSceneryController {
  root: THREE.Group;
  setBiome: (biome: LandmarkBiome) => void;
  setSiteTint: (horizonHex: string) => void;
  setHidden: (hidden: boolean) => void;
  update: (dt: number, motionScale: number, opts: HorizonUpdateOptions) => void;
  dispose: () => void;
}

interface BiomeWeights {
  mountain: number;
  dune: number;
  coastal: number;
  urban: number;
}

function weightsForBiome(biome: LandmarkBiome): BiomeWeights {
  switch (biome) {
    case 'mountain':
    case 'waterfall':
      return { mountain: 1, dune: 0, coastal: 0, urban: 0 };
    case 'desert':
    case 'savannah':
      return { mountain: 0.2, dune: 0.85, coastal: 0, urban: 0 };
    case 'coastal':
    case 'wetland':
      return { mountain: 0.18, dune: 0, coastal: 1, urban: 0 };
    case 'urban':
      return { mountain: 0.15, dune: 0, coastal: 0, urban: 1 };
    default:
      return { mountain: 0.6, dune: 0.2, coastal: 0, urban: 0 };
  }
}

function createHorizonRing(
  radius: number,
  height: number,
  seed: number,
  layerAlpha: number
): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const radialSegs = 96;
  const geo = new THREE.CylinderGeometry(radius, radius, height, radialSegs, 3, true);
  geo.translate(0, height * 0.5 - 1.4, 0);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    uniforms: {
      uBaseCol: { value: new THREE.Color('#2d3c4e') },
      uHorizonCol: { value: new THREE.Color('#7fa3c4') },
      uGlowCol: { value: new THREE.Color('#ff9d5c') },
      uSiteHor: { value: new THREE.Color('#6fa6cc') },
      uHor: { value: 0 },
      uNight: { value: 0 },
      uTime: { value: 0 },
      uWeights: { value: new THREE.Vector4(1, 0, 0, 0) }, // mountain, dune, coastal, urban
      uSeed: { value: seed },
      uAlpha: { value: layerAlpha },
      uHaze: { value: 0 },
      uPollution: WU.pollution,
      uMoonRad: WU.moonRadiance,
      uPolCol: { value: new THREE.Color('#ff9a52') },
    },
    vertexShader: /* glsl */ `
      uniform vec4 uWeights;
      uniform float uSeed;
      varying float vElev;
      varying float vAngle;
      varying float vAngleWave;
      varying float vCrest;
      varying vec3 vWorldPos;

      float hWave(float a, float f, float p) {
        return sin(a * f + uSeed * p) * 0.5 + 0.5;
      }

      void main() {
        vec3 pos = position;
        float ang = atan(pos.z, pos.x);
        float topMask = smoothstep(-1.34, 0.25, pos.y);

        // Escarpment & Drakensberg mountain ridges with serrated spur peaks
        float mtnBroad = hWave(ang, 3.0, 1.0) * 0.44 + hWave(ang, 7.0, -1.4) * 0.28;
        float mtnSpurs = pow(abs(sin(ang * 13.0 + uSeed * 2.1)), 1.35) * 0.18
                       + hWave(ang, 23.0, 3.3) * 0.10;
        float mtn = mtnBroad + mtnSpurs;

        // Rolling Kalahari dunes / savannah mesas with flat-topped koppie accents
        float duneWave = pow(hWave(ang, 2.0, 0.7), 1.45) * 0.48 + hWave(ang, 5.0, -0.9) * 0.18;
        float koppie = smoothstep(0.65, 0.88, hWave(ang, 6.0, 2.3)) * 0.22;
        float dune = duneWave + koppie;

        // Coastal ocean horizon with gentle asymmetric headland silhouettes
        float headland = pow(max(0.0, sin(ang * 2.0 + uSeed * 1.7)), 5.0) * 0.44
                       + pow(max(0.0, cos(ang * 3.0 - uSeed * 1.1)), 7.0) * 0.26;
        float coast = headland + 0.05;

        // Stepped urban skyline cluster silhouettes
        float cell = floor((ang + 3.14159265) / 0.15);
        float blockHash = fract(sin(cell + uSeed * 11.0) * 43758.5453);
        float urban = step(0.42, blockHash) * (0.20 + blockHash * 0.48);

        float profile = mtn * uWeights.x + dune * uWeights.y + coast * uWeights.z + urban * uWeights.w;
        float lift = (0.30 + profile * 4.4) * topMask;
        pos.y = mix(-1.4, -1.4 + lift, topMask);

        vElev = topMask;
        vCrest = clamp(profile, 0.0, 1.0);
        vAngle = ang;
        vAngleWave = sin(ang * 6.0 + uSeed) * 1.4;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseCol;
      uniform vec3 uHorizonCol;
      uniform vec3 uGlowCol;
      uniform vec3 uSiteHor;
      uniform vec4 uWeights;
      uniform float uHor;
      uniform float uNight;
      uniform float uTime;
      uniform float uSeed;
      uniform float uAlpha;
      uniform float uHaze;
      uniform float uPollution;
      uniform float uMoonRad;
      uniform vec3 uPolCol;
      varying float vElev;
      varying float vAngle;
      varying float vAngleWave;
      varying float vCrest;
      varying vec3 vWorldPos;

      void main() {
        vec3 base = mix(uBaseCol, uSiteHor * 0.52, 0.24);
        vec3 horC = mix(uHorizonCol, uSiteHor, 0.28);

        // Stratified valley-to-ridge vertical gradient + subtle horizontal escarpment ribs
        float ridgeBand = 0.5 + 0.5 * sin(vWorldPos.y * 5.2 + vAngleWave);
        float verticalT = clamp(vElev * 0.65 + vCrest * 0.35, 0.0, 1.0);
        vec3 col = mix(horC * 0.92, base, smoothstep(0.08, 0.72, verticalT));
        col *= mix(0.95, 1.04, ridgeBand * (1.0 - uHaze * 0.65));

        // Soft upper-crest rim glow (golden dusk & lunar-phase silver moonlight catchlight)
        float crestRim = smoothstep(0.58, 0.98, vElev) * smoothstep(0.22, 0.85, vCrest);
        col += uGlowCol * uHor * (0.18 + 0.34 * crestRim);
        col += vec3(0.42, 0.58, 0.88) * uNight * crestRim * (0.06 + 0.14 * uMoonRad);

        // Distant coastal sea horizon shimmer + lunar-radiance moonlit belt
        if (uWeights.z > 0.2) {
          float seaBelt = (1.0 - smoothstep(0.04, 0.26, vElev)) * smoothstep(-1.35, -0.7, vWorldPos.y);
          float shimmer = 0.5 + 0.5 * sin(vAngle * 24.0 + uTime * 1.1 + uSeed);
          col += mix(uGlowCol, vec3(0.74, 0.89, 1.0), uNight * 0.78) * seaBelt * shimmer * uWeights.z * (0.10 + uHor * 0.24 + uNight * (0.04 + 0.18 * uMoonRad));
        }
        if (uNight > 0.12 && (uWeights.w > 0.15 || uWeights.z > 0.35)) {
          float belt = smoothstep(-1.35, -0.5, vWorldPos.y) * (1.0 - smoothstep(0.05, 0.42, vElev));
          vec3 glowTint = mix(vec3(0.32, 0.46, 0.72), vec3(0.95, 0.62, 0.32), uWeights.w);
          col += glowTint * belt * uNight * 0.18;
        }

        // Faint southern starlight catching the far crest.
        if (uNight > 0.2 && uHaze > 0.1) {
          float starCrest = crestRim * (0.5 + 0.5 * sin(vAngle * 19.0 + uSeed * 2.0));
          col += vec3(0.20, 0.28, 0.46) * starCrest * uNight * (1.0 - uHaze) * 0.045;
        }

        // Sodium light-pollution dome over inhabited biomes at night.
        if (uNight > 0.05) {
          float dome = (1.0 - smoothstep(0.02, 0.62, vElev)) * smoothstep(-1.5, -0.45, vWorldPos.y);
          vec3 sodium = mix(vec3(0.34, 0.42, 0.62), uPolCol, uWeights.w);
          float occupancy = 0.35 + uPollution * 1.35;
          col += sodium * dome * uNight * occupancy * (0.05 + uWeights.w * 0.2 + uWeights.z * 0.07);
        }

        // Aerial perspective: lower valley pockets dissolve smoothly into uHorizonCol so the
        // ridge belt never reads as a cut-out floating ribbon above the horizon line.
        float valleyMist = (1.0 - smoothstep(0.0, 0.48, vElev)) * 0.78;
        float distFade = clamp(uHaze * 0.85 + valleyMist * 0.45, 0.0, 0.94);
        col = mix(col, horC, distFade);

        // Grounded skirt + feathered upper silhouette edge.
        float baseFade = smoothstep(-1.42, -0.78, vWorldPos.y);
        float topFeather = 1.0 - smoothstep(0.84, 1.0, vElev);
        float alpha = uAlpha * baseFade * topFeather * (0.65 + 0.35 * vCrest);
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  mat.userData.noDissolve = true;

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  mesh.userData.noShadow = true;
  mesh.userData.cannotReceiveAO = true;
  return { mesh, mat };
}

/**
 * Far-horizon South African relief silhouettes (3 atmospheric depth layers) & wet
 * ground reflection catcher + stage aura beneath the diorama plinth so outdoor scenes
 * feel anchored in screen depth.
 */
export function createHorizonScenery(scene: THREE.Scene): HorizonSceneryController {
  const root = new THREE.Group();
  scene.add(root);

  const nearRidge = createHorizonRing(28, 5.8, 0.4, 0.52);
  const midRidge = createHorizonRing(41, 7.4, 1.55, 0.34);
  const farRidge = createHorizonRing(57, 9.6, 2.9, 0.2);
  root.add(nearRidge.mesh, midRidge.mesh, farRidge.mesh);

  // Distant stage sheen & moonlight / sunset specular water path outside the floating island footprint.
  const groundMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uGroundCol: { value: new THREE.Color('#0e131d') },
      uGlowCol: { value: new THREE.Color('#ff9d5c') },
      uOpacity: { value: 0.4 },
      uNight: { value: 0 },
      uHor: { value: 0 },
      uRain: { value: 0 },
      uCoastal: { value: 0 },
      uTime: { value: 0 },
      uMoonRad: WU.moonRadiance,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uGroundCol, uGlowCol;
      uniform float uOpacity, uNight, uHor, uRain, uCoastal, uTime, uMoonRad;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vec2 q = (vUv - 0.5) * 2.0;
        float rSq = dot(q, q);
        if (rSq >= 1.0) discard;
        float r = sqrt(rSq);
        float invR = 1.0 - r;
        float radialFade = invR * sqrt(invR);
        vec3 col = uGroundCol;
        float alpha = radialFade * uOpacity;
        // Outer stage moonlit / golden-hour ripple sheen on coastal sites and wet nights
        float waterMix = max(uCoastal, uRain * 0.75);
        if (waterMix > 0.05 && r > 0.34) {
          vec2 dir = normalize(vWorldPos.xz + vec2(0.0001));
          float trackDot = max(0.0, dot(dir, vec2(-0.5219, -0.8530)));
          float trackAlign = (trackDot * trackDot) * (trackDot * trackDot);
          float ripple = 0.5 + 0.5 * sin(vWorldPos.x * 2.4 + vWorldPos.z * 3.1 - uTime * 1.4);
          float rippleFine = 0.5 + 0.5 * cos(vWorldPos.x * 5.1 - vWorldPos.z * 4.4 + uTime * 1.9);
          float sheen = trackAlign * (ripple * 0.6 + rippleFine * 0.4) * smoothstep(0.34, 0.56, r) * (1.0 - r);
          vec3 sheenCol = mix(vec3(0.68, 0.84, 1.0), uGlowCol, uHor * (1.0 - uNight * 0.6));
          float lunarBoost = 0.10 + 0.42 * clamp(uMoonRad, 0.12, 1.0);
          float sheenAmt = sheen * waterMix * (lunarBoost * uNight + 0.36 * uHor + 0.18 * uRain);
          col += sheenCol * sheenAmt * 1.4;
          alpha += sheenAmt * 0.35;
        }
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
      }
    `,
  });
  groundMat.userData.noDissolve = true;
  const groundCatcher = new THREE.Mesh(new THREE.CircleGeometry(21.5, 56), groundMat);
  groundCatcher.rotation.x = -Math.PI / 2;
  groundCatcher.position.y = -0.715;
  groundCatcher.receiveShadow = false;
  groundCatcher.castShadow = false;
  groundCatcher.renderOrder = -1;
  groundCatcher.userData.noShadow = true;
  groundCatcher.userData.cannotReceiveAO = true;
  root.add(groundCatcher);

  // Soft stage aura beneath the diorama slab for crisp depth separation.
  const stageAuraMat = new THREE.MeshBasicMaterial({
    map: getSoftTexture(),
    color: '#070a12',
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  stageAuraMat.userData.noDissolve = true;
  const stageAura = new THREE.Mesh(new THREE.CircleGeometry(14.5, 40), stageAuraMat);
  stageAura.rotation.x = -Math.PI / 2;
  stageAura.position.y = -0.74;
  stageAura.renderOrder = -2;
  stageAura.userData.noShadow = true;
  stageAura.userData.cannotReceiveAO = true;
  root.add(stageAura);

  const currentWeights: BiomeWeights = { mountain: 1, dune: 0, coastal: 0, urban: 0 };
  const targetWeights: BiomeWeights = { mountain: 1, dune: 0, coastal: 0, urban: 0 };
  const currentSiteHor = new THREE.Color('#6fa6cc');
  const targetSiteHor = new THREE.Color('#6fa6cc');
  const tmpBase = new THREE.Color();
  const tmpHorizon = new THREE.Color();
  const tmpGround = new THREE.Color();

  let hidden = false;
  let elapsed = 0;

  const setBiome = (biome: LandmarkBiome) => {
    const next = weightsForBiome(biome);
    targetWeights.mountain = next.mountain;
    targetWeights.dune = next.dune;
    targetWeights.coastal = next.coastal;
    targetWeights.urban = next.urban;
  };

  const setSiteTint = (horizonHex: string) => {
    targetSiteHor.set(horizonHex);
  };

  const setHidden = (nextHidden: boolean) => {
    hidden = nextHidden;
    root.visible = !hidden;
  };

  const update: HorizonSceneryController['update'] = (dt, motionScale, opts) => {
    const visible = !hidden && opts.studioWeight < 0.985;
    root.visible = visible;
    if (!visible) return;

    const safeDt = Math.max(0, dt);
    elapsed += safeDt * motionScale;
    const k = motionScale === 0 ? 1 : 1 - Math.exp(-safeDt * 2.2);
    currentWeights.mountain += (targetWeights.mountain - currentWeights.mountain) * k;
    currentWeights.dune += (targetWeights.dune - currentWeights.dune) * k;
    currentWeights.coastal += (targetWeights.coastal - currentWeights.coastal) * k;
    currentWeights.urban += (targetWeights.urban - currentWeights.urban) * k;
    currentSiteHor.lerp(targetSiteHor, k);

    const studioFade = 1 - opts.studioWeight;
    const isPlaces = Boolean(opts.placesMode);
    root.position.y = isPlaces ? -0.68 : 0;
    const placesRidgeMul = isPlaces ? 0.68 : 1.0;

    // Blend silhouette hues between sky tint and horizon fog so ridges sit smoothly in distance bands.
    tmpBase.copy(opts.fogColor).lerp(opts.skyColor, 0.2);
    tmpHorizon.copy(opts.fogColor).lerp(opts.skyColor, 0.44);

    const layers = [
      {
        ring: nearRidge,
        alpha: (0.52 - opts.night * 0.1) * placesRidgeMul,
        horScale: 1.0,
        baseLerp: 0.0,
        haze: isPlaces ? 0.22 : 0.06,
      },
      {
        ring: midRidge,
        alpha: (0.34 - opts.night * 0.07) * placesRidgeMul,
        horScale: 0.85,
        baseLerp: 0.45,
        haze: isPlaces ? 0.42 : 0.28,
      },
      {
        ring: farRidge,
        alpha: (0.2 - opts.night * 0.05) * placesRidgeMul,
        horScale: 0.7,
        baseLerp: 0.85,
        haze: isPlaces ? 0.66 : 0.55,
      },
    ];

    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      const u = l.ring.mat.uniforms;
      u.uWeights.value.set(
        currentWeights.mountain,
        currentWeights.dune,
        currentWeights.coastal,
        currentWeights.urban
      );
      u.uBaseCol.value.lerp(tmpBase, k).lerp(tmpHorizon, l.baseLerp * k);
      u.uHorizonCol.value.lerp(tmpHorizon, k);
      u.uGlowCol.value.lerp(opts.sunGlow, k);
      u.uSiteHor.value.copy(currentSiteHor);
      u.uHor.value += (opts.hor * l.horScale - u.uHor.value) * k;
      u.uNight.value += (opts.night - u.uNight.value) * k;
      u.uTime.value = elapsed;
      const targetAlpha = l.alpha * studioFade;
      u.uAlpha.value += (targetAlpha - u.uAlpha.value) * k;
      u.uHaze.value += (l.haze + opts.rain * 0.18 - u.uHaze.value) * k;
      u.uPolCol.value.lerp(opts.pollutionTint, k);
    }

    // Ground catcher takes subtle rain wetness sheen, ambient sky bounce, & coastal moon track.
    groundCatcher.visible = !isPlaces;
    tmpGround.copy(opts.fogColor).multiplyScalar(0.32 + (1 - opts.night) * 0.18);
    const targetOpacity = (0.36 + opts.rain * 0.16) * studioFade;
    groundMat.uniforms.uGroundCol.value.lerp(tmpGround, k);
    groundMat.uniforms.uGlowCol.value.lerp(opts.sunGlow, k);
    groundMat.uniforms.uOpacity.value += (targetOpacity - groundMat.uniforms.uOpacity.value) * k;
    groundMat.uniforms.uNight.value += (opts.night - groundMat.uniforms.uNight.value) * k;
    groundMat.uniforms.uHor.value += (opts.hor - groundMat.uniforms.uHor.value) * k;
    groundMat.uniforms.uRain.value += (opts.rain - groundMat.uniforms.uRain.value) * k;
    groundMat.uniforms.uCoastal.value = currentWeights.coastal;
    groundMat.uniforms.uTime.value = elapsed;

    stageAuraMat.opacity = (isPlaces ? 0.16 : 0.32 + (1 - opts.night) * 0.08) * studioFade;
  };

  const dispose = () => {
    scene.remove(root);
    nearRidge.mesh.geometry.dispose();
    nearRidge.mat.dispose();
    midRidge.mesh.geometry.dispose();
    midRidge.mat.dispose();
    farRidge.mesh.geometry.dispose();
    farRidge.mat.dispose();
    groundCatcher.geometry.dispose();
    groundMat.dispose();
    stageAura.geometry.dispose();
    stageAuraMat.dispose();
  };

  return {
    root,
    setBiome,
    setSiteTint,
    setHidden,
    update,
    dispose,
  };
}
