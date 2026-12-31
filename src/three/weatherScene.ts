import * as THREE from 'three';
import { liveWeatherVisual, WEATHER_CONDITIONS } from '../data/weatherData';
import {
  computeLocalSiderealDeg,
  equatorialToSkyVec3,
  SOUTHERN_CONSTELLATIONS,
} from '../lib/constellations';
import { computeLunarPhase } from '../lib/lunarPhase';
import { mulberry32FillViewFast } from '../lib/rustWasmBridge';
import { monthToSeasonWeights, type SeasonWeights } from '../lib/season';
import { southernSunDirection } from '../lib/solarPosition';
import { resolveTheme } from '../lib/theme';
import type {
  LiveWeatherSample,
  SkyEvent,
  ThemeSetting,
  WeatherConditionKey,
  WeatherMoment,
} from '../types/citylit';
import {
  KELVIN_KEY_MIX,
  KELVIN_LIGHTING,
  MIDDAY_HIGHLIGHT_TRIM,
  daylightFillTarget,
  hemisphereLightTarget,
  middayHighlightGuard,
  writeTimeOfDaySunColour,
} from './lightingRig';
import { getSoftTexture, SKY_NOISE_GLSL, WU } from './shaders';
import { solarHalfDay } from './streetLights';

export interface WeatherTargetState {
  sky: THREE.Color;
  cover: number;
  rain: number;
  fog: number;
  wind: number;
  storm: number;
  night: number;
  timeOfDay: number;
}

export interface WeatherUpdateOptions {
  qualityIndex: number;
  motionScale: number;
  /** Software GL skips the extra night-sky astronomy maths and events. */
  lowDetail?: boolean;
  /** Active renderer pixel ratio for consistent particle sizing across viewports. */
  pixelRatio?: number;
  /** Active viewport height in CSS pixels for density & particle sizing. */
  viewportHeight?: number;
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  scene: THREE.Scene;
  renderer: { xr: { isPresenting: boolean } };
  /** Used to keep the eclipse disc aligned between camera and sun. */
  camera: THREE.Camera;
  onThunder?: () => void;
}

/** Scale precipitation point sizes smoothly across phone, desktop, and HiDPI viewports. */
export function computeParticleViewportScale(viewportHeight = 720, pixelRatio = 1): number {
  const safeH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 720;
  const safeDpr = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  return THREE.MathUtils.clamp(safeH / 720, 0.72, 1.4) * THREE.MathUtils.clamp(safeDpr, 1, 2);
}

/** Normalize precipitation particle count density smoothly across viewport heights. */
export function computeViewportDensityFactor(viewportHeight = 720): number {
  const safeH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 720;
  return THREE.MathUtils.clamp(Math.sqrt(safeH / 720), 0.72, 1.15);
}

export interface WeatherSceneController {
  root: THREE.Group;
  starPoints: THREE.Points;
  clouds: THREE.InstancedMesh;
  sunDisc: THREE.Mesh;
  moonDisc: THREE.Mesh;
  rainLines: THREE.LineSegments;
  snowPoints: THREE.Points;
  getSnowOpacity: () => number;
  stormCurtain: THREE.Mesh;
  groundShadow: THREE.InstancedMesh;
  sunGlowColor: THREE.Color;
  skyTopColor: THREE.Color;
  current: WeatherTargetState;
  target: WeatherTargetState;
  applyCondition: (key: WeatherConditionKey, night: boolean, timeOfDay?: number) => void;
  /** Drive the scene from a real observation using continuous values. */
  applyLiveSample: (sample: LiveWeatherSample, timeOfDay: number) => void;
  /** Meteorological wind bearing from the latest observation, in degrees. */
  getWindDirection: () => number;
  setSeasonMonth: (month: number, immediate?: boolean) => void;
  /** Physical latitude (negative south of the equator) for the visual sun path. */
  setSiteLatitude: (latitude: number, immediate?: boolean) => void;
  setTheme: (theme: ThemeSetting, immediate?: boolean) => void;
  /** Blend subtle per-landmark atmospheric sky zenith & horizon tints. */
  setSiteSkyTint: (topHex: string, horizonHex: string, immediate?: boolean) => void;
  /** Hide the broad skybox cloud deck when a scene supplies its own local clouds. */
  setSkyCloudsEnabled: (enabled: boolean) => void;
  /** Drive the dated sky calendar (meteor showers, eclipses, comets). */
  setSkyEvent: (event: SkyEvent | null) => void;
  /** Drive astronomical moon phase, radiance, and lunar tidal modulation. */
  setLunarDate: (year: number, month: number, day: number) => void;
  /** Amplify the scene for a place-specific, observation-driven weather moment. */
  setWeatherMoment: (moment: WeatherMoment | null) => void;
  triggerRainbow: (duration?: number) => void;
  setStargazing: (enabled: boolean) => void;
  isStargazing: () => boolean;
  setHidden: (hidden: boolean) => void;
  update: (dt: number, elapsed: number, options: WeatherUpdateOptions) => void;
}

export function createWeatherScene(scene: THREE.Scene): WeatherSceneController {
  const root = new THREE.Group();
  scene.add(root);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      t: { value: 0 },
      top: { value: new THREE.Color('#27476e') },
      bot: { value: new THREE.Color('#0c0e16') },
      uSiteHor: { value: new THREE.Color('#6fa6cc') },
      uPol: WU.pollution,
      uSiteWeight: { value: 0.24 },
      cv: { value: 0.2 },
      uCirrus: { value: 0.16 },
      uCumulus: { value: 0.12 },
      uSkyClouds: { value: 1 },
      uSkyStorm: { value: 0 },
      uFlash: { value: 0 },
      nt: { value: 0 },
      sunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3).normalize() },
      glow: { value: new THREE.Color('#ff9d5c') },
      hor: { value: 0 },
      rb: { value: 0 },
      // Restrained southern-sky astronomy. All procedural: no textures/assets.
      // `astro` is a uniform gate so software GL pays no per-fragment cost.
      astro: { value: 1 },
      uMeteorHead: { value: new THREE.Vector3(0, 0, 1) },
      uMeteorTail: { value: new THREE.Vector3(0, 0, 1) },
      uMeteorFade: { value: 0 },
    },
    vertexShader:
      'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: /* glsl */ `
      varying vec3 v;
      uniform float t, uSiteWeight, cv, uCirrus, uCumulus, uSkyClouds, uSkyStorm, uFlash, nt, hor, rb, uPol;
      uniform float astro, uMeteorFade;
      uniform vec3 top, bot, uSiteHor, sunDir, glow, uMeteorHead, uMeteorTail;
      ${SKY_NOISE_GLSL}
      // Cheap angular falloff for point-like and diffuse southern-sky features.
      float astroGlow(vec3 d, vec3 s, float sharp) {
        return exp(-max(0.0, 1.0 - dot(d, s)) * sharp);
      }
      void main() {
        float y = clamp(v.y, 0.0, 1.0);
        float down = clamp(-v.y, 0.0, 1.0);
        vec3 botBlend = mix(bot, uSiteHor * (0.30 + (1.0 - nt) * 0.46), uSiteWeight * 0.72);
        vec3 col;
        if (v.y >= 0.0) {
          col = mix(botBlend, top, pow(y, 0.55));
        } else {
          vec3 abyssDay = mix(top * 0.44, botBlend * 0.76, 0.58);
          vec3 abyssNight = mix(vec3(0.055, 0.088, 0.185), botBlend * 0.72, 0.52);
          vec3 deepAbyss = mix(abyssDay, abyssNight, nt);
          col = mix(botBlend, deepAbyss, pow(down, 0.68));
          float bandWeight = smoothstep(0.06, -0.06, v.y) * (1.0 - smoothstep(0.32, 0.92, down));
          if (bandWeight > 0.004) {
            float hazeLayer = fbm(v.xz / (down + 0.35) * 0.85 + vec2(t * 0.008, -t * 0.005));
            vec3 valleyMistCol = mix(botBlend, uSiteHor * (0.45 + 0.40 * (1.0 - nt)), 0.38);
            col = mix(col, valleyMistCol, hazeLayer * bandWeight * 0.32);
          }
        }
        vec3 d = normalize(v);
        vec3 sd = sunDir;
        float sdDot = max(0.0, dot(d, sd));
        float sunUp = smoothstep(-0.02, 0.08, sd.y);
        float horMask = smoothstep(-0.34, 0.03, v.y);

        // Subtle atmospheric horizon scattering belt so foreground dioramas pop cleanly.
        if (horMask > 0.004 && uSiteWeight > 0.004) {
          float hInv = 1.0 - max(y, down * 0.55);
          float hInv2 = hInv * hInv;
          float horBand = (hInv2 * hInv2 * sqrt(max(hInv, 0.0))) * horMask;
          col += mix(uSiteHor * 0.24, glow * 0.34, hor) * horBand * (1.0 - nt * 0.52) * uSiteWeight;
        }

        // Clear-night Milky Way dust diagonal & gentle upper-sky airglow.
        if (nt > 0.04 && v.y > 0.02) {
          float bandCoord = d.x * 0.64 - d.y * 0.52 + d.z * 0.56;
          float bandMask = exp(-bandCoord * bandCoord * 13.0) * smoothstep(0.04, 0.45, d.y);
          float mwNoise = fbm(d.xz * 3.4 + vec2(d.y * 2.1, t * 0.002));
          float dustRift = smoothstep(0.32, 0.78, mwNoise);
          vec3 mwCol = mix(vec3(0.16, 0.24, 0.44), vec3(0.28, 0.34, 0.58), mwNoise);
          col += mwCol * bandMask * dustRift * nt * (1.0 - cv * 0.85) * 0.42;
        }

        // Restrained southern-sky astronomy. Everything is gated by astro
        // (off on software GL) and by the existing night/cloud/studio fade, and
        // stays far fainter than the sun, moon and landmark hero.
        if (astro > 0.5 && nt > 0.12 && v.y > 0.0) {
          // Crux: five soft stars around the south celestial pole (+Z), pre-normalized.
          float crux = astroGlow(d, vec3(0.1454, 0.3656, 0.9194), 9000.0)
                     + astroGlow(d, vec3(0.1622, 0.5084, 0.8457), 7000.0) * 0.9
                     + astroGlow(d, vec3(0.2417, 0.4367, 0.8665), 8200.0)
                     + astroGlow(d, vec3(0.0666, 0.4186, 0.9057), 7600.0) * 0.85
                     + astroGlow(d, vec3(0.2004, 0.4647, 0.8625), 14000.0) * 0.45;
          col += vec3(0.56, 0.66, 0.92) * crux * nt * (1.0 - cv * 0.9) * 0.11;

          // Magellanic Clouds: two muted, mottled patches in the southern sky, pre-normalized.
          float lmc = astroGlow(d, vec3(0.6217, 0.1805, 0.7621), 210.0);
          float smc = astroGlow(d, vec3(0.3395, 0.0599, 0.9387), 470.0);
          float mott = fbm(d.xz * 16.0 + vec2(d.y * 5.0, t * 0.0006));
          col += vec3(0.30, 0.36, 0.54) * (lmc * 0.85 + smc * 0.5) * (0.55 + 0.45 * mott)
               * nt * (1.0 - cv * 0.9) * 0.20;

          // Occasional shooting star: a thin fading great-circle streak.
          if (uMeteorFade > 0.001) {
            vec3 md = normalize(uMeteorHead - uMeteorTail);
            float segLen = max(1e-4, length(uMeteorHead - uMeteorTail));
            float along = dot(d - uMeteorTail, md);
            float seg = clamp(along / segLen, 0.0, 1.0);
            float radial = length((d - uMeteorTail) - md * along);
            float streak = exp(-radial * radial * 28000.0) * (1.0 - smoothstep(0.45, 1.0, seg)) * seg;
            col += vec3(0.74, 0.84, 1.0) * streak * uMeteorFade * nt * 0.5;
          }
        }

        // City light pollution: a warm dome hugging the horizon that grows with
        // the share of lit windows, so a full CBD glows harder than an empty one.
        if (nt > 0.04 && uPol > 0.004 && horMask > 0.004) {
          float py = 1.0 - y;
          float py2 = py * py;
          float py4 = py2 * py2;
          float polBand = (py4 * py2 * sqrt(max(py, 0.0))) * horMask;
          vec3 polCol = mix(vec3(0.30, 0.38, 0.58), vec3(1.0, 0.62, 0.30), uSiteWeight);
          col += polCol * polBand * nt * uPol * 0.6;
        }

        // Warm directional horizon, Mie-like solar bloom, & anti-solar Belt of Venus twilight band
        float sd2 = sdDot * sdDot;
        float sd4 = sd2 * sd2;
        if (sunUp > 0.004 && horMask > 0.004) {
          float hy = 1.0 - y;
          float hy2 = hy * hy;
          float sd16 = sd4 * sd4;
          sd16 = sd16 * sd16;
          col += glow * (hor * (hy2 * hy2) * (0.45 + 0.55 * sdDot) + sd16 * sd2 * 0.35) * sunUp * horMask;
        }
        if (hor > 0.004 && uSkyStorm < 0.99 && v.y > -0.1 && v.y < 0.36) {
          float antiDot = max(0.0, dot(d, -sd));
          if (antiDot > 0.004) {
            float beltDelta = (v.y - 0.11) * 7.5;
            float beltElev = exp(-beltDelta * beltDelta);
            col += mix(vec3(0.84, 0.48, 0.62), vec3(0.28, 0.36, 0.62), clamp(0.16 - v.y, 0.0, 1.0) * 4.0)
                 * beltElev * antiDot * hor * (1.0 - uSkyStorm * 0.7) * 0.24;
          }
        }
        if (sdDot > 0.96 && sunUp > 0.004) {
          float sp = exp(-(1.0 - sdDot) * 420.0) * (1.0 - cv * 0.85) * sunUp;
          col += mix(vec3(1.0, 0.96, 0.88), glow, hor) * sp * 1.5;
        }

        // Dual skybox cloud layers: high wispy cirrus + lower billowy cumulus/nimbus with silver-lining scatter
        if (uSkyClouds > 0.01 && v.y > 0.02 && (uCirrus > 0.01 || uCumulus > 0.01)) {
          float altMask = smoothstep(0.02, 0.22, v.y);
          if (altMask > 0.004) {
            vec2 p = v.xz / (v.y + 0.18);
            float silverLining = sd4 * sd2 * (1.0 - nt * 0.82) * (1.0 - uSkyStorm * 0.65);

            // Layer 1: High-altitude wispy cirrus streaks
            if (uCirrus > 0.01) {
              float cirNoise = fbm(vec2(p.x * 1.55 + t * 0.022, p.y * 0.95 + t * 0.008));
              float cirMask = smoothstep(0.66 - uCirrus * 0.32, 0.90 - uCirrus * 0.22, cirNoise) * altMask * uCirrus * uSkyClouds;
              vec3 cirCol = mix(vec3(0.92, 0.95, 1.0), vec3(0.34, 0.39, 0.52), nt * 0.72) + glow * hor * 0.62;
              cirCol += mix(vec3(1.0, 0.96, 0.86), glow, hor) * silverLining * (1.0 - cirMask * 0.4) * 0.32;
              col = mix(col, cirCol, cirMask * 0.58);
            }

            // Layer 2: Lower cumulus/nimbus cloud deck with storm under-belly, silver-lining & lightning scatter
            if (uCumulus > 0.01) {
              float cumNoise = fbm(p * 0.74 + vec2(t * 0.011, -t * 0.004));
              float cumMask = smoothstep(0.62 - uCumulus * 0.44, 0.86 - uCumulus * 0.32, cumNoise) * altMask * uCumulus * uSkyClouds;
              vec3 cumDay = mix(vec3(0.90, 0.93, 0.97), vec3(0.28, 0.31, 0.38), uSkyStorm * 0.78);
              vec3 cumCol = mix(cumDay, vec3(0.18, 0.22, 0.33), nt * 0.78 + cv * 0.22);
              float cumRim = (1.0 - smoothstep(0.38, 0.88, cumMask));
              cumCol += glow * hor * (0.50 * (1.0 - uSkyStorm * 0.65));
              cumCol += mix(vec3(1.0, 0.95, 0.84), glow, hor) * silverLining * cumRim * 0.48;
              cumCol += vec3(0.65, 0.76, 1.0) * uFlash * smoothstep(0.35, 0.85, cumNoise) * 0.85;
              col = mix(col, cumCol, cumMask * 0.84);
            }
          }
        }

        if (rb > 0.01) {
          float ang = acos(clamp(dot(d, -sd), -1.0, 1.0));
          float r = (1.0 - smoothstep(0.0, 0.045, abs(ang - 0.73))) * smoothstep(0.0, 0.12, v.y);
          float h = clamp((ang - 0.685) / 0.09, 0.0, 1.0);
          vec3 rc = clamp(abs(mod(h * 5.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
          col += rc * r * rb * 0.22;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(75, 32, 24), skyMat);
  // Opaque terrain writes depth first so hidden sky fragments can be rejected.
  skyDome.renderOrder = 1;
  skyDome.frustumCulled = false;
  root.add(skyDome);

  // Subtle golden-hour atmospheric sun-shaft cones during dawn/dusk/misty hours.
  const sunShaftMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: {
      uColor: { value: new THREE.Color('#ffd49c') },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 localP = vec4(position, 1.0);
        vec3 localN = normal;
        #ifdef USE_INSTANCING
          localP = instanceMatrix * localP;
          vec3 c0 = instanceMatrix[0].xyz;
          vec3 c1 = instanceMatrix[1].xyz;
          vec3 c2 = instanceMatrix[2].xyz;
          localN = c0 * (localN.x / max(dot(c0, c0), 1e-4))
                 + c1 * (localN.y / max(dot(c1, c1), 1e-4))
                 + c2 * (localN.z / max(dot(c2, c2), 1e-4));
        #endif
        vec4 wp = modelMatrix * localP;
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * localN);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      ${SKY_NOISE_GLSL}
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndv = abs(dot(N, V));
        float edge = ndv * sqrt(ndv);
        float vert = max(0.0, sin(vUv.y * 3.14159265));
        float baseA = uOpacity * edge * vert * sqrt(vert);
        if (baseA < 0.002) discard;
        float beamFbm = fbm(vec2(vUv.x * 7.5 + uTime * 0.04, vUv.y * 1.4 - uTime * 0.03));
        float streak = smoothstep(0.28, 0.86, beamFbm);
        float a = baseA * (0.42 + 0.72 * streak);
        if (a < 0.002) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  sunShaftMat.userData.noDissolve = true;
  sunShaftMat.userData.citylitCompat = 'sunShafts';
  const sunShaftGroup = new THREE.Group();
  const shaftSpecs = [
    { x: -1.8, z: -0.6, rBot: 3.1, h: 16, tilt: 0.08 },
    { x: 0.9, z: 1.2, rBot: 3.6, h: 18, tilt: -0.06 },
    { x: 2.3, z: -1.4, rBot: 2.6, h: 15, tilt: 0.04 },
  ];
  // Shared unit tapered cone (rTop/rBot ~ 0.148 matches all three shafts) -> 1 draw call instead of 3.
  const sunShaftGeo = new THREE.CylinderGeometry(0.148, 1, 1, 14, 1, true);
  const sunShaftMesh = new THREE.InstancedMesh(sunShaftGeo, sunShaftMat, shaftSpecs.length);
  const shaftDummy = new THREE.Object3D();
  for (let i = 0; i < shaftSpecs.length; i++) {
    const sp = shaftSpecs[i];
    shaftDummy.position.set(sp.x, 4.2, sp.z);
    shaftDummy.rotation.set(0, 0, sp.tilt);
    shaftDummy.scale.set(sp.rBot, sp.h, sp.rBot);
    shaftDummy.updateMatrix();
    sunShaftMesh.setMatrixAt(i, shaftDummy.matrix);
  }
  sunShaftMesh.instanceMatrix.needsUpdate = true;
  sunShaftMesh.computeBoundingSphere();
  sunShaftMesh.renderOrder = 2;
  sunShaftMesh.userData.noShadow = true;
  sunShaftMesh.userData.cannotReceiveAO = true;
  sunShaftGroup.add(sunShaftMesh);
  sunShaftGroup.visible = false;
  root.add(sunShaftGroup);

  const cloudShadowCount = 14;
  const cloudShadowGeo = new THREE.PlaneGeometry(1, 1);
  cloudShadowGeo.rotateX(-Math.PI / 2);
  const cloudShadowMat = new THREE.MeshBasicMaterial({
    map: getSoftTexture(),
    color: '#050811',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  cloudShadowMat.userData.noDissolve = true;
  const groundShadow = new THREE.InstancedMesh(cloudShadowGeo, cloudShadowMat, cloudShadowCount);
  groundShadow.castShadow = false;
  groundShadow.receiveShadow = false;
  groundShadow.renderOrder = 1;
  groundShadow.frustumCulled = false;
  groundShadow.userData.noShadow = true;
  groundShadow.userData.cannotReceiveAO = true;
  root.add(groundShadow);

  const stMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: { t: { value: 0 }, st: { value: 0 }, fl: { value: 0 } },
    vertexShader:
      'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 u;uniform float t,st,fl;${SKY_NOISE_GLSL}void main(){float a=u.x*6.28318;vec2 p=vec2(cos(a),sin(a))*2.5;float c=fbm(p+vec2(t*.04,u.y*3.));float k=smoothstep(.35,.85,u.y);float s=smoothstep(.3,.75,c)*k;vec3 col=mix(vec3(.08,.1,.14),vec3(.6,.7,1.),fl*smoothstep(.2,.9,c));gl_FragColor=vec4(col,s*st*.85);}`,
  });
  const stormCurtain = new THREE.Mesh(new THREE.CylinderGeometry(36, 36, 26, 48, 1, true), stMat);
  stormCurtain.position.y = 14;
  root.add(stormCurtain);

  const stp = new Float32Array(1200);
  const stc = new Float32Array(1200);
  const starPal = [new THREE.Color('#fff'), new THREE.Color('#cfe4ff'), new THREE.Color('#ffe0bd')];
  const starRand = mulberry32FillViewFast(0x57a2f1, 400 * 2);
  for (let i = 0; i < 400; i++) {
    const a = starRand[i * 2] * 6.28;
    const z = starRand[i * 2 + 1] * 0.8 + 0.1;
    const r = Math.sqrt(1 - z * z);
    stp[i * 3] = r * Math.cos(a) * 65;
    stp[i * 3 + 1] = z * 65;
    stp[i * 3 + 2] = r * Math.sin(a) * 65;
    const cc = starPal[i % 3];
    stc[i * 3] = cc.r;
    stc[i * 3 + 1] = cc.g;
    stc[i * 3 + 2] = cc.b;
  }
  const starGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(stp, 3))
    .setAttribute('color', new THREE.BufferAttribute(stc, 3));
  const starMat = new THREE.PointsMaterial({
    size: 0.7,
    map: getSoftTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  root.add(starPoints);

  // Southern Hemisphere Stargazing constellation lines & bright spectral nodes
  const totalConstStars = SOUTHERN_CONSTELLATIONS.reduce((acc, c) => acc + c.stars.length, 0);
  const totalConstEdges = SOUTHERN_CONSTELLATIONS.reduce((acc, c) => acc + c.edges.length, 0);
  const constStarPos = new Float32Array(totalConstStars * 3);
  const constStarCol = new Float32Array(totalConstStars * 3);
  const constLinePos = new Float32Array(totalConstEdges * 6);
  const starTintTmp = new THREE.Color();
  let starWriteIdx = 0;
  for (const c of SOUTHERN_CONSTELLATIONS) {
    for (const s of c.stars) {
      starTintTmp.set(s.tint);
      const bright = THREE.MathUtils.clamp(1.15 - s.mag * 0.16, 0.55, 1.25);
      constStarCol[starWriteIdx * 3] = starTintTmp.r * bright;
      constStarCol[starWriteIdx * 3 + 1] = starTintTmp.g * bright;
      constStarCol[starWriteIdx * 3 + 2] = starTintTmp.b * bright;
      starWriteIdx++;
    }
  }
  const constStarGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(constStarPos, 3))
    .setAttribute('color', new THREE.BufferAttribute(constStarCol, 3));
  const constStarMat = new THREE.PointsMaterial({
    size: 1.85,
    map: getSoftTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const constStarPoints = new THREE.Points(constStarGeo, constStarMat);
  constStarPoints.frustumCulled = false;

  const constLineGeo = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.BufferAttribute(constLinePos, 3)
  );
  const constLineMat = new THREE.LineBasicMaterial({
    color: '#7daeff',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const constLineSegments = new THREE.LineSegments(constLineGeo, constLineMat);
  constLineSegments.frustumCulled = false;

  const constellationGroup = new THREE.Group();
  constellationGroup.visible = false;
  constellationGroup.add(constStarPoints, constLineSegments);
  root.add(constellationGroup);

  const sunMat = new THREE.MeshBasicMaterial({
    color: '#fff4c8',
    fog: false,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(2.1, 16, 12), sunMat);
  root.add(sunDisc);

  const moonMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uColor: { value: new THREE.Color('#eef4ff') },
      uEclipseColor: { value: new THREE.Color('#b84b36') },
      uOpacity: { value: 0 },
      uPhase: WU.moonPhase,
      uRadiance: WU.moonRadiance,
      uEclipse: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vViewN;
      varying vec3 vLocalP;
      void main() {
        vLocalP = position;
        vViewN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uEclipseColor;
      uniform float uOpacity, uPhase, uRadiance, uEclipse;
      varying vec3 vViewN;
      varying vec3 vLocalP;
      float mNoise(vec2 p) {
        return sin(p.x * 4.7 + sin(p.y * 3.9)) * 0.5 + 0.5;
      }
      void main() {
        vec3 n = normalize(vViewN);
        float angle = uPhase * 6.2831853;
        // Southern Hemisphere sky waxing: left limb illuminates first, full at 0.5
        vec3 lightDir = normalize(vec3(-sin(angle), 0.14 * sin(angle), -cos(angle)));
        float ndl = dot(n, lightDir);
        float sunlit = smoothstep(-0.08, 0.12, ndl);
        float maria = 0.86 + 0.14 * mNoise(vLocalP.xy * 2.6 + vLocalP.z * 1.9);
        vec3 litCol = mix(uColor, uEclipseColor, uEclipse) * maria;
        vec3 earthshine = uColor * vec3(0.14, 0.17, 0.24) * (1.0 - 0.5 * uEclipse);
        float limb = smoothstep(0.0, 0.58, clamp(n.z, 0.0, 1.0));
        vec3 finalCol = mix(earthshine, litCol, sunlit) * (0.64 + 0.36 * limb) * (0.85 + 0.25 * uRadiance);
        float alpha = clamp(uOpacity * limb * (0.28 + 0.72 * max(sunlit, 0.35)), 0.0, 1.0);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
  moonMat.opacity = 0;
  moonMat.userData.citylitCompat = 'moonDisc';
  moonMat.userData.noDissolve = true;
  const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 18), moonMat);
  root.add(moonDisc);

  const moonHaloMat = new THREE.SpriteMaterial({
    map: getSoftTexture(),
    color: '#8ebaff',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  moonHaloMat.userData.noDissolve = true;
  const moonHalo = new THREE.Sprite(moonHaloMat);
  moonHalo.scale.set(14.5, 14.5, 1);
  moonDisc.add(moonHalo);

  const moonCoreGlowMat = new THREE.SpriteMaterial({
    map: getSoftTexture(),
    color: '#dce9ff',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  moonCoreGlowMat.userData.noDissolve = true;
  const moonCoreGlow = new THREE.Sprite(moonCoreGlowMat);
  moonCoreGlow.scale.set(5.4, 5.4, 1);
  moonDisc.add(moonCoreGlow);

  // Solar eclipse: a dark silhouette held just in front of the sun disc, with
  // a faint corona. Positioned toward the camera each frame so it stays centred.
  const eclipseMat = new THREE.MeshBasicMaterial({
    color: '#04050a',
    fog: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const eclipseDisc = new THREE.Mesh(new THREE.CircleGeometry(2.35, 40), eclipseMat);
  eclipseDisc.renderOrder = 6;
  eclipseDisc.frustumCulled = false;
  root.add(eclipseDisc);
  const coronaMat = new THREE.SpriteMaterial({
    map: getSoftTexture(),
    color: '#dbe6ff',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const corona = new THREE.Sprite(coronaMat);
  corona.scale.set(13, 13, 1);
  corona.position.z = 0.2;
  eclipseDisc.add(corona);

  // Comet: a soft coma plus a tapered dust tail, parked in the evening sky and
  // only shown on a dated apparition from the sky calendar.
  const cometGroup = new THREE.Group();
  cometGroup.position.set(-31, 27, -25);
  cometGroup.visible = false;
  const comaMat = new THREE.SpriteMaterial({
    map: getSoftTexture(),
    color: '#d8e8ff',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const coma = new THREE.Sprite(comaMat);
  coma.scale.set(5.2, 5.2, 1);
  cometGroup.add(coma);
  const tailMat = new THREE.MeshBasicMaterial({
    color: '#9dbce8',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    fog: false,
  });
  const cometTail = new THREE.Mesh(new THREE.ConeGeometry(1.15, 9, 12, 1, true), tailMat);
  cometTail.rotation.x = -Math.PI / 2;
  cometTail.position.z = -4.6;
  cometGroup.add(cometTail);
  root.add(cometGroup);

  // Snowfall for the Drakensberg snow moment. GPU-animated from a seed buffer,
  // so the update loop only writes uniforms and a draw range.
  const SNOW_COUNT = 700;
  const snowSeed = new Float32Array(SNOW_COUNT * 3);
  const snowRand = mulberry32FillViewFast(0x509fa1, SNOW_COUNT * 3);
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowSeed[i * 3] = (snowRand[i * 3] - 0.5) * 32;
    snowSeed[i * 3 + 1] = snowRand[i * 3 + 1] * 20;
    snowSeed[i * 3 + 2] = (snowRand[i * 3 + 2] - 0.5) * 32;
  }
  const snowGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(snowSeed, 3))
    .setAttribute('aSeed', new THREE.BufferAttribute(snowSeed, 3));
  const snowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uWind: { value: 0 },
      uWindDir: WU.windDir,
      uPointScale: { value: 1 },
      uColor: { value: new THREE.Color('#f2f6ff') },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uWind;
      uniform vec2 uWindDir;
      uniform float uPointScale;
      varying float vFade;
      varying float vSoft;
      void main() {
        float depthJitter = fract(aSeed.z * 7.31);
        float fallSpeed = 1.7 + depthJitter * 1.1;
        float fall = mod(aSeed.y - uTime * fallSpeed, 20.0);
        float drift = sin(uTime * (0.4 + depthJitter * 0.16) + aSeed.z * 0.7) * 0.85;
        float driftZ = sin(uTime * (0.34 + depthJitter * 0.12) + aSeed.x * 0.6) * 0.55;
        vec2 push = uWindDir * uWind * (0.12 + depthJitter * 0.08);
        vec3 p = vec3(aSeed.x + drift + push.x, fall, aSeed.z + driftZ + push.y);
        vFade = smoothstep(0.0, 1.4, fall) * (1.0 - smoothstep(16.6, 20.0, fall));
        vSoft = 0.7 + depthJitter * 0.3;
        gl_PointSize = clamp((2.1 + depthJitter * 1.55) * uPointScale, 2.0, 8.5);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vFade;
      varying float vSoft;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float r2 = dot(q, q) * 4.0;
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 4.2);
        float halo = (1.0 - smoothstep(0.0, 1.0, r2)) * 0.42;
        float a = clamp(core + halo, 0.0, 1.0) * uOpacity * vFade * vSoft;
        if (a < 0.008) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  snowMat.userData.noDissolve = true;
  snowMat.userData.citylitCompat = 'weatherSnow';
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  root.add(snowPoints);

  const cloudMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uTint: { value: new THREE.Color('#ffffff') },
      uSky: { value: new THREE.Color('#476b94') },
      uFogCol: { value: new THREE.Color('#97a5b7') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3).normalize() },
      uSunColor: { value: new THREE.Color('#fff5dd') },
      uSun: { value: 1 },
      uNight: { value: 0 },
      uStorm: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;
      varying vec3 vViewDir;
      varying vec3 vSunDir;
      varying float vSeed;
      void main() {
        vec3 instOrigin = vec3(instanceMatrix[3].xyz);
        float seed = fract(abs(instOrigin.x) * 0.173 + abs(instOrigin.y) * 0.317 + abs(instOrigin.z) * 0.593);
        vSeed = seed;
        vec3 localP = position;
        // Soft billowing crown + flattened base silhouette so puffs read as cumulus, not oval beads.
        float flatBase = mix(0.62, 1.12, smoothstep(-0.7, 0.7, localP.y));
        localP.y *= flatBase;
        localP.y += sin(uTime * 0.35 + seed * 6.2831) * 0.03;
        vec4 inst = instanceMatrix * vec4(localP, 1.0);
        vec4 wp = modelMatrix * inst;
        vLocalPos = localP;
        vWorldPos = wp.xyz;
        vec3 col0 = instanceMatrix[0].xyz;
        vec3 col1 = instanceMatrix[1].xyz;
        vec3 col2 = instanceMatrix[2].xyz;
        vec3 invS2 = vec3(
          1.0 / max(dot(col0, col0), 1e-4),
          1.0 / max(dot(col1, col1), 1e-4),
          1.0 / max(dot(col2, col2), 1e-4)
        );
        vec3 instNormal = col0 * (normal.x * invS2.x) + col1 * (normal.y * invS2.y) + col2 * (normal.z * invS2.z);
        vWorldNormal = normalize(mat3(modelMatrix) * instNormal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        vSunDir = normalize(uSunDir);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uTint;
      uniform vec3 uSky;
      uniform vec3 uFogCol;
      uniform vec3 uSunColor;
      uniform float uSun;
      uniform float uNight;
      uniform float uStorm;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vLocalPos;
      varying vec3 vViewDir;
      varying vec3 vSunDir;
      varying float vSeed;
      ${SKY_NOISE_GLSL}
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float facing = max(dot(N, V), 0.0);

        // Compute noise-eroded silhouette FIRST so transparent edge pixels skip 3x lobe fbm calls.
        float distFade = 1.0 - smoothstep(22.0, 42.0, length(vWorldPos.xz));
        float softFacing = facing * sqrt(facing);
        float cauli = fbm(vWorldPos.xz * 0.68 + vec2(vWorldPos.y * 0.55, uTime * 0.018)) - 0.5;
        float edgeAlpha = smoothstep(0.18, 0.84, softFacing + cauli * 0.52);
        float alpha = edgeAlpha * uOpacity * (0.38 + 0.62 * distFade);
        if (alpha < 0.015) discard;

        vec3 L = vSunDir;

        // Cauliflower lobe normal breakup in world space so adjacent puffs knit together.
        float n1 = fbm(vWorldPos.xz * 0.42 + vec2(uTime * 0.02 + vSeed * 5.0, vWorldPos.y * 0.35));
        float n2 = fbm(vWorldPos.xy * 0.56 + vec2(-vSeed * 4.0, vWorldPos.z * 0.48));
        float n3 = fbm(vWorldPos.zy * 0.51 + vec2(vSeed * 3.0, -uTime * 0.015));
        vec3 lobe = vec3(n1 - 0.5, n2 - 0.5, n3 - 0.5);
        vec3 Np = normalize(N + lobe * 0.62);

        float ndl = clamp(dot(Np, L) * 0.5 + 0.5, 0.0, 1.0);
        float topness = clamp(Np.y * 0.5 + 0.5, 0.0, 1.0);
        float powder = 1.0 - exp(-clamp(facing * 0.75 + 0.25, 0.05, 1.0) * 2.6);

        vec3 stormShade = mix(vec3(0.54, 0.62, 0.75), vec3(0.26, 0.30, 0.39), uStorm * 0.85);
        vec3 shadeLow = mix(stormShade, uSky, 0.40);
        vec3 shadeMid = mix(uTint, uSky * 1.15, 0.22);
        vec3 shadeTop = mix(uTint, uSunColor, 0.26 * uSun);

        vec3 col = mix(shadeLow, shadeMid, smoothstep(0.10, 0.60, topness * 0.56 + ndl * 0.50));
        col = mix(col, shadeTop * mix(0.96, 1.14, uSun), smoothstep(0.52, 0.96, ndl * 0.62 + topness * 0.44));
        col *= mix(0.86, 1.12, ndl * (0.55 + 0.45 * powder));

        // Mie forward-scattered silver-lining glow around backlit cloud rims.
        float fs = max(dot(-V, L), 0.0);
        float fs2 = fs * fs;
        float forwardScatter = (fs2 * fs2) * (1.0 - facing * 0.68);
        col += mix(uSky, uSunColor, 0.78) * forwardScatter * (0.30 + 0.46 * uSun) * (1.0 - uNight * 0.75);

        // Night clouds shift luminous cool slate-blue under moonlight so silhouettes stay legible.
        col = mix(col, max(col * vec3(0.56, 0.67, 0.88), vec3(0.09, 0.13, 0.23)), uNight * 0.68);

        // Subtle atmospheric blend toward horizon fog so distant cloud undersides settle softly.
        col = mix(col, uFogCol, (1.0 - distFade) * 0.48);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  cloudMat.userData.noDissolve = true;
  cloudMat.userData.citylitCompat = 'heroClouds';

  interface CloudSpec {
    a: number;
    r: number;
    y: number;
    s: number;
    puffs: Array<{ ox: number; oy: number; oz: number; sx: number; sy: number; sz: number }>;
  }
  const cloudSpecs: CloudSpec[] = [];
  let totalCloudPuffs = 0;
  for (let i = 0; i < 16; i++) {
    const k = 3 + (i % 4);
    const a = i * 0.41;
    const rad = 16 + (i % 5) * 4.5;
    const puffs: CloudSpec['puffs'] = [];
    for (let j = 0; j < k; j++) {
      const pu = 1 + ((i + j) % 3) * 0.38;
      puffs.push({
        ox: (j - 1.2) * 1.12,
        oy: (j % 2) * 0.32 + (j === 1 ? 0.24 : 0),
        oz: (((i * j) % 3) - 1) * 0.48,
        sx: 1.65 * pu,
        sy: 0.72 * pu,
        sz: 1.28 * pu,
      });
    }
    totalCloudPuffs += k;
    cloudSpecs.push({ a, r: rad, y: 11.2 + (i % 4) * 2.2, s: 0.014 + (i % 3) * 0.01, puffs });
  }
  const cloudPuffGeo = new THREE.SphereGeometry(1, 20, 14);
  {
    const cPos = cloudPuffGeo.attributes.position;
    for (let vi = 0; vi < cPos.count; vi++) {
      const px = cPos.getX(vi);
      const py = cPos.getY(vi);
      const pz = cPos.getZ(vi);
      const cauli =
        1 +
        0.18 * Math.sin(px * 3.6 + pz * 2.3) * Math.cos(py * 3.1 - px * 2.0) +
        0.09 * Math.sin(pz * 5.4 + py * 4.1);
      const fy = py < -0.15 ? py * 0.62 - 0.05 : py * (0.95 + 0.16 * Math.abs(Math.sin(px * 3.1)));
      cPos.setXYZ(vi, px * cauli, fy, pz * cauli);
    }
    cloudPuffGeo.computeVertexNormals();
  }
  const clouds = new THREE.InstancedMesh(cloudPuffGeo, cloudMat, totalCloudPuffs);
  clouds.castShadow = false;
  clouds.receiveShadow = false;
  clouds.frustumCulled = false;
  clouds.userData.noShadow = true;
  clouds.userData.cannotReceiveAO = true;
  root.add(clouds);

  const RN = 450;
  const rainPos = new Float32Array(RN * 6);
  const rainSeed = new Float32Array(RN * 8);
  for (let i = 0; i < RN; i++) {
    const x = (Math.random() - 0.5) * 28;
    const y = Math.random() * 18;
    const z = (Math.random() - 0.5) * 28;
    rainPos.set([x, y, z, x, y - 0.65, z], i * 6);
    rainSeed.set([x, y, z, 0, x, y, z, 1], i * 8);
  }
  const rainGeo = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
    .setAttribute('aSeed', new THREE.BufferAttribute(rainSeed, 4));
  const rainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 1 },
      uWindDir: WU.windDir,
      uRainIntensity: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#bcd4ff') },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uWind;
      uniform vec2 uWindDir;
      uniform float uRainIntensity;
      varying float vFade;
      varying float vTip;
      void main() {
        float intensity = clamp(uRainIntensity, 0.0, 1.0);
        float fallSpeed = 13.5 + intensity * 7.5;
        float fall = mod(aSeed.y - uTime * fallSpeed, 18.0);
        // Drift along the eased live wind bearing so rain slants with the visible wind.
        vec2 drift = uWindDir * (uTime * uWind * (1.05 + intensity * 0.65));
        float driftX = mod(aSeed.x + drift.x + 14.0, 28.0) - 14.0;
        float driftZ = mod(aSeed.z + drift.y + 14.0, 28.0) - 14.0;
        vec3 p = vec3(driftX, fall, driftZ);
        float streakLen = 0.38 + intensity * 0.54;
        if (aSeed.w > 0.5) {
          p.xz += uWindDir * uWind * (0.045 + intensity * 0.065);
          p.y -= streakLen;
        }
        vTip = aSeed.w;
        vFade = smoothstep(0.0, 1.8, fall) * (1.0 - smoothstep(14.8, 18.0, fall));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying float vFade;
      varying float vTip;
      void main() {
        // Soft tapered drop streak: bright falling head fading gracefully into its tail.
        float tipFade = smoothstep(0.0, 0.24, vTip) * (1.0 - smoothstep(0.76, 1.0, vTip) * 0.72);
        float a = uOpacity * vFade * mix(0.28, 1.0, tipFade);
        if (a < 0.006) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  root.add(rainLines);

  const current: WeatherTargetState = {
    sky: new THREE.Color('#27476e'),
    cover: 0.2,
    rain: 0,
    fog: 0,
    wind: 1,
    storm: 0,
    night: 0,
    timeOfDay: 13,
  };
  const target: WeatherTargetState = {
    sky: new THREE.Color('#27476e'),
    cover: 0.2,
    rain: 0,
    fog: 0,
    wind: 1,
    storm: 0,
    night: 0,
    timeOfDay: 13,
  };

  let lightningFlash = 0;
  let thunderTimer = 3;
  let rainbowTimer = 0;
  let skyCloudsEnabled = true;
  let stargazingEnabled = false;
  let stargazingOpacity = 0;
  let lastConstHour = -999;
  let lastConstLat = -999;
  let lastConstMonth = -1;

  // Shooting-star scheduler. Fixed path table + preallocated vectors: the
  // update loop only mutates these, never allocates colours/vectors/materials.
  const METEOR_DURATION = 0.85;
  const meteorPaths = new Float32Array([
    0.146, 0.367, 0.923, 0.02, 0.2, 0.98, -0.22, 0.46, 0.86, -0.52, 0.3, 0.8, 0.62, 0.3, 0.72, 0.42,
    0.14, 0.9, -0.6, 0.34, 0.72, -0.82, 0.18, 0.54,
  ]);
  const meteorStart = new THREE.Vector3();
  const meteorEnd = new THREE.Vector3();
  let meteorTimer = 8 + Math.random() * 12;
  let meteorLife = 0;
  let meteorIndex = 0;

  const themeTarget = { daylight: 0, studio: 0 };
  const themeCurrent = { daylight: 0, studio: 0 };

  const csPos = new THREE.Vector3();
  const csQuat = new THREE.Quaternion();
  const csScale = new THREE.Vector3();
  const csMatrix = new THREE.Matrix4();
  const daylightBgCol = new THREE.Color('#a8d8ec');
  const daylightSkyTopCol = new THREE.Color('#77bde0');
  const daylightSkyBotCol = new THREE.Color('#cfeaf6');
  const daylightStormBgCol = new THREE.Color('#7d98ad');
  const daylightNightBgCol = new THREE.Color('#131b2c');
  const studioBgCol = new THREE.Color('#f7f7f4');
  const studioKeyPos = new THREE.Vector3(9, 13, 7);
  const studioKeyCol = new THREE.Color('#fffaf0');
  const studioFillCol = new THREE.Color('#e9efff');
  // No pure-white lights: even the studio hemisphere keeps a trace of blue.
  const studioHemiSky = new THREE.Color('#f4f7fb');
  const studioHemiGround = new THREE.Color('#cdd2d8');

  // Preallocated target for the time-of-day Kelvin curve (zero per-frame GC).
  const kelvinSunTmp = new THREE.Color();
  const skyTmp = new THREE.Color();
  const skyDarkTmp = new THREE.Color();
  const daylightBgTmp = new THREE.Color();
  const botTmp = new THREE.Color();
  const fogTmp = new THREE.Color();
  const sunGlowTmp = new THREE.Color();
  const sunColTmp = new THREE.Color();
  const sunGoldTmp = new THREE.Color('#ffb85c');
  const sunRedTmp = new THREE.Color('#ff5e3a');
  const dayColTmp = new THREE.Color('#fff5dd');
  const nightSkyTmp = new THREE.Color('#111d36');
  const duskSkyTmp = new THREE.Color('#2f2747');
  const fogDayTmp = new THREE.Color('#b6bcc4');
  const fogNightTmp = new THREE.Color('#17243f');
  const botDayTmp = new THREE.Color('#141923');
  const botNightTmp = new THREE.Color('#0c1528');
  const dayTopTmp = new THREE.Color();

  // Endpoints for sky tinting from a real cloud-cover reading.
  const liveClearSky = new THREE.Color('#3b6490');
  const liveOvercastSky = new THREE.Color('#4d5560');
  const liveStormSky = new THREE.Color('#232733');
  // Overcast shifts the ground-layer fog toward a warm ochre cast.
  const overcastFogWarm = new THREE.Color('#908560');

  // Southern Hemisphere seasonal lighting palette helpers (zero-GC pre-allocated)
  const initialMonth = new Date().getMonth() + 1;
  let currentMonth = initialMonth;
  let currentLatitude = -26;
  let targetLatitude = -26;
  const initialSeason = monthToSeasonWeights(initialMonth);
  const seasonCurrent: SeasonWeights = { ...initialSeason };
  const seasonTarget: SeasonWeights = { ...initialSeason };
  const summerKeyCol = new THREE.Color('#ffe2a8');
  const winterKeyCol = new THREE.Color('#d2e0f3');
  const autumnKeyTint = new THREE.Color('#ffd096');
  const summerGlowCol = new THREE.Color('#ffaf4d');
  const winterGlowCol = new THREE.Color('#9cb5d8');
  const summerFillCol = new THREE.Color('#5a84c6');
  const winterFillCol = new THREE.Color('#6c7f99');
  const summerHemiSky = new THREE.Color('#eaf2ff');
  const winterHemiSky = new THREE.Color('#b4c8e0');
  const summerHemiGround = new THREE.Color('#342414');
  const winterHemiGround = new THREE.Color('#161b24');
  const summerFogDay = new THREE.Color('#cabea3');
  const winterFogDay = new THREE.Color('#97a5b7');
  const summerSkyTint = new THREE.Color('#2f649d');
  const winterSkyTint = new THREE.Color('#475c74');
  const springSkyTint = new THREE.Color('#3970a8');
  const seasonSkyTmp = new THREE.Color();
  const seasonGlowTmp = new THREE.Color();
  const seasonFillTmp = new THREE.Color();
  const seasonHemiSkyTmp = new THREE.Color();
  const seasonHemiGroundTmp = new THREE.Color();

  // Wind direction from the live observation, in degrees (the direction it comes FROM).
  const windDirTmp = new THREE.Vector2(1, 0);
  const sunDirTuple: [number, number, number] = [0, 0, 0];
  const constellationStarScratch: Array<[number, number, number]> = [];
  for (let i = 0; i < SOUTHERN_CONSTELLATIONS.length; i++) {
    const starCount = SOUTHERN_CONSTELLATIONS[i].stars.length;
    while (constellationStarScratch.length < starCount) constellationStarScratch.push([0, 0, 0]);
  }
  const sunDirTargetTmp = new THREE.Vector3(0.5, 0.8, 0.3);
  const cloudTargetCol = new THREE.Color(1, 1, 1);
  let cloudMatricesDirty = true;
  let groundShadowMatricesDirty = true;
  const dayKeyPosTmp = new THREE.Vector3(12, 18, 10);
  const keyPosTarget = new THREE.Vector3(12, 18, 10);
  const keyColorTarget = new THREE.Color('#fff5dd');
  const nightKeyCol = new THREE.Color('#b8d0ff');
  const nightKeyPos = new THREE.Vector3(-10, 14, -8);
  const rainDayCol = new THREE.Color('#c7dcff');
  const rainNightCol = new THREE.Color('#7c94bf');
  const rainTargetCol = new THREE.Color('#c7dcff');
  const bgTargetCol = new THREE.Color('#0c0e16');
  const fogTargetCol = new THREE.Color('#97a5b7');
  const sunShaftTargetCol = new THREE.Color('#ffd49c');
  const siteTopCurrent = new THREE.Color('#27476e');
  const siteTopTarget = new THREE.Color('#27476e');
  const siteHorCurrent = new THREE.Color('#6fa6cc');
  const siteHorTarget = new THREE.Color('#6fa6cc');
  let windDirectionDeg = 0;
  let hasLiveWind = false;
  let animTime = 0;
  let activeSkyEvent: SkyEvent | null = null;
  let activeWeatherMoment: WeatherMoment | null = null;
  const moonBaseColor = new THREE.Color('#eaf1ff');
  const lunarEclipseColor = new THREE.Color('#c4614a');
  const eclipseTowardCamera = new THREE.Vector3();
  const cameraWorldPos = new THREE.Vector3();

  const applyCondition = (key: WeatherConditionKey, night: boolean, timeOfDay?: number) => {
    const cond = WEATHER_CONDITIONS[key] ?? WEATHER_CONDITIONS.sun;
    target.sky.set(cond.sky);
    target.cover = cond.cover;
    target.rain = cond.rain;
    target.fog = cond.fog;
    target.wind = cond.wind;
    target.storm = cond.storm;
    target.night = night ? 1 : 0;
    if (timeOfDay !== undefined) {
      target.timeOfDay = timeOfDay;
    } else {
      target.timeOfDay = night ? 22 : 13;
    }
  };

  const applyLiveSample = (sample: LiveWeatherSample, timeOfDay: number) => {
    const visual = liveWeatherVisual(sample);
    target.sky
      .copy(liveClearSky)
      .lerp(liveOvercastSky, visual.cover)
      .lerp(liveStormSky, visual.storm * 0.7);
    target.cover = visual.cover;
    target.rain = visual.rain;
    target.fog = visual.fog;
    target.wind = visual.wind;
    target.storm = visual.storm;
    target.night = sample.isDay ? 0 : 1;
    target.timeOfDay = timeOfDay;
    windDirectionDeg = sample.windDirection;
    hasLiveWind = Number.isFinite(sample.windDirection);
  };

  const setSeasonMonth = (month: number, immediate = false) => {
    const next = monthToSeasonWeights(month);
    currentMonth = Math.max(1, Math.min(12, Number.isFinite(month) ? month : 1));
    seasonTarget.warmth = next.warmth;
    seasonTarget.autumn = next.autumn;
    seasonTarget.spring = next.spring;
    if (immediate) {
      seasonCurrent.warmth = next.warmth;
      seasonCurrent.autumn = next.autumn;
      seasonCurrent.spring = next.spring;
    }
  };

  const setSiteLatitude = (latitude: number, immediate = false) => {
    targetLatitude = Number.isFinite(latitude) ? Math.max(-90, Math.min(90, latitude)) : 0;
    if (immediate) currentLatitude = targetLatitude;
  };

  const setTheme = (theme: ThemeSetting, immediate = false) => {
    const resolved = resolveTheme(theme);
    themeTarget.daylight = resolved === 'daylight' ? 1 : 0;
    themeTarget.studio = resolved === 'studio' ? 1 : 0;
    if (immediate) {
      themeCurrent.daylight = themeTarget.daylight;
      themeCurrent.studio = themeTarget.studio;
    }
  };

  const setSiteSkyTint = (topHex: string, horizonHex: string, immediate = false) => {
    siteTopTarget.set(topHex);
    siteHorTarget.set(horizonHex);
    if (immediate) {
      siteTopCurrent.copy(siteTopTarget);
      siteHorCurrent.copy(siteHorTarget);
    }
  };

  const setSkyEvent = (event: SkyEvent | null) => {
    activeSkyEvent = event;
    if (!event || event.kind !== 'meteor-shower') {
      // Let any in-flight streak finish naturally rather than cutting mid-frame.
      return;
    }
    // Start the schedule close so a shower is visible soon after selection.
    meteorTimer = Math.min(meteorTimer, 0.4 + Math.random() * 1.2);
  };

  const setLunarDate = (year: number, month: number, day: number) => {
    const info = computeLunarPhase(year, month, day);
    WU.moonPhase.value = info.phase;
    WU.moonRadiance.value = info.radiance;
  };

  const setWeatherMoment = (moment: WeatherMoment | null) => {
    activeWeatherMoment = moment;
  };

  const triggerRainbow = (duration = 12) => {
    rainbowTimer = duration;
  };

  const setStargazing = (enabled: boolean) => {
    stargazingEnabled = enabled;
    if (enabled) lastConstHour = -999;
  };

  const setHidden = (hidden: boolean) => {
    root.visible = !hidden;
  };

  const setSkyCloudsEnabled = (enabled: boolean) => {
    skyCloudsEnabled = enabled;
    skyMat.uniforms.uSkyClouds.value = enabled ? 1 : 0;
  };

  const update: WeatherSceneController['update'] = (
    dt,
    elapsed,
    {
      qualityIndex,
      motionScale,
      lowDetail = false,
      pixelRatio,
      viewportHeight,
      keyLight,
      fillLight,
      hemiLight,
      scene: s,
      renderer,
      camera,
      onThunder,
    }
  ) => {
    const safeDt = Math.max(0, dt);
    animTime += safeDt * motionScale;
    const tk = motionScale === 0 ? 1 : 1 - Math.exp(-safeDt * 4.5);
    const skyLerp = motionScale === 0 ? 1 : 1 - Math.exp(-safeDt * 2.2);
    const lightLerp = motionScale === 0 ? 1 : 1 - Math.exp(-safeDt * 2.8);
    themeCurrent.daylight += (themeTarget.daylight - themeCurrent.daylight) * tk;
    themeCurrent.studio += (themeTarget.studio - themeCurrent.studio) * tk;
    const wDay = themeCurrent.daylight;
    const wStudio = themeCurrent.studio;
    const wDark = Math.max(0, 1 - wDay - wStudio);

    // Place-specific moments are driven by real observations. Fold them into
    // the same continuous targets so the existing cloud/fog/lightning systems
    // render them instead of needing a parallel weather pipeline.
    if (activeWeatherMoment) {
      const strength = activeWeatherMoment.intensity;
      if (activeWeatherMoment.kind === 'highveld-lightning') {
        target.storm = Math.max(target.storm, strength * 0.95);
        target.rain = Math.max(target.rain, strength * 0.7);
        target.cover = Math.max(target.cover, 0.9);
      } else if (activeWeatherMoment.kind === 'cape-point-mist') {
        target.fog = Math.max(target.fog, strength);
        target.cover = Math.max(target.cover, 0.78);
      } else {
        target.fog = Math.max(target.fog, strength * 0.4);
        target.cover = Math.max(target.cover, 0.72);
      }
    }

    skyDome.visible = wStudio < 0.995;
    const k = motionScale === 0 ? 1 : 1 - Math.exp(-safeDt * 1.8);
    const sk = motionScale === 0 ? 1 : 1 - Math.exp(-safeDt * 0.55);
    current.sky.lerp(target.sky, k);
    current.cover += (target.cover - current.cover) * k;
    current.rain += (target.rain - current.rain) * k;
    current.fog += (target.fog - current.fog) * k;
    current.wind += (target.wind - current.wind) * k;
    current.storm += (target.storm - current.storm) * k;
    current.night += (target.night - current.night) * k;
    let dHour = target.timeOfDay - current.timeOfDay;
    if (dHour > 12) dHour -= 24;
    else if (dHour < -12) dHour += 24;
    current.timeOfDay = (((current.timeOfDay + dHour * k) % 24) + 24) % 24;

    // Latitude eases on the same slow season/sky curve, and snaps when motion is off.
    currentLatitude += (targetLatitude - currentLatitude) * sk;
    seasonCurrent.warmth += (seasonTarget.warmth - seasonCurrent.warmth) * sk;
    seasonCurrent.autumn += (seasonTarget.autumn - seasonCurrent.autumn) * sk;
    seasonCurrent.spring += (seasonTarget.spring - seasonCurrent.spring) * sk;

    const hr = current.timeOfDay;
    // Physical solar direction for visual sun/moon/sky/key light. This is kept
    // separate from the schedule arc below so lamp/window timing is unchanged.
    const [sunX, sunY, sunZ] = southernSunDirection(hr, currentLatitude, currentMonth, sunDirTuple);
    // Season-dependent solar arc: winter days are short and the sun stays low,
    // summer days run long and climb high. Lamp ignition and the window
    // schedule read the same curve, so the whole scene agrees on sunset.
    const arc = ((hr - 12) / solarHalfDay(seasonCurrent.warmth)) * (Math.PI / 2);
    const rawAlt = Math.cos(arc);
    const alt = rawAlt;
    const sx = Math.sin(arc) * 32;
    const sy = alt * 34;
    const sz = 18;
    const hor = Math.max(0, 1 - Math.abs(alt) * 3.5);
    const day = Math.max(0, Math.min(1, alt * 2.5 + 0.35));

    sunDisc.position.set(sunX * 40, sunY * 40, sunZ * 40);
    const sunTargetOpacity =
      THREE.MathUtils.smoothstep(sy, -3.5, 2.5) * (1 - current.cover * 0.72) * (1 - wStudio);
    sunMat.opacity += (sunTargetOpacity - sunMat.opacity) * skyLerp;
    sunDisc.visible = wStudio < 0.99 && sunMat.opacity > 0.005 && !renderer.xr.isPresenting;

    moonDisc.position.set(-sunX * 34, Math.max(12, -sunY * 24 + 14), -sunZ * 34);
    const moonTargetOpacity =
      THREE.MathUtils.smoothstep(day, 0.72, 0.18) * (1 - current.cover * 0.75) * (1 - wStudio);
    moonMat.opacity += (moonTargetOpacity - moonMat.opacity) * skyLerp;
    moonMat.uniforms.uOpacity.value = moonMat.opacity;
    const moonRad = WU.moonRadiance.value;
    moonHaloMat.opacity = moonMat.opacity * (0.14 + 0.34 * moonRad);
    const haloScale = 10.5 + 5.2 * moonRad;
    moonHalo.scale.set(haloScale, haloScale, 1);
    moonCoreGlowMat.opacity = moonMat.opacity * (0.18 + 0.28 * moonRad);
    const coreScale = 4.2 + 1.8 * moonRad;
    moonCoreGlow.scale.set(coreScale, coreScale, 1);
    moonDisc.visible = wStudio < 0.99 && moonMat.opacity > 0.005;

    // Dated eclipses: the moon reddens, the sun gains a dark silhouette and a
    // thin corona, and the sun's glow/light dim with the eclipse strength.
    const solarEclipse = activeSkyEvent?.kind === 'solar-eclipse' ? activeSkyEvent.intensity : 0;
    const lunarEclipse = activeSkyEvent?.kind === 'lunar-eclipse' ? activeSkyEvent.intensity : 0;
    const eclipseAmount = solarEclipse * sunMat.opacity * (1 - wStudio);
    eclipseMat.opacity += (eclipseAmount - eclipseMat.opacity) * skyLerp;
    eclipseDisc.visible = wStudio < 0.99 && eclipseMat.opacity > 0.01;
    if (eclipseDisc.visible) {
      camera.getWorldPosition(cameraWorldPos);
      eclipseTowardCamera.copy(cameraWorldPos).sub(sunDisc.position).normalize();
      eclipseDisc.position.copy(sunDisc.position).addScaledVector(eclipseTowardCamera, 2.2);
      eclipseDisc.quaternion.copy(camera.quaternion);
      coronaMat.opacity = eclipseMat.opacity * 0.55;
    } else {
      coronaMat.opacity = 0;
    }
    moonMat.uniforms.uEclipse.value = lunarEclipse * moonMat.opacity;
    moonMat.uniforms.uColor.value.copy(moonBaseColor);
    moonHaloMat.color.copy(moonBaseColor).lerp(lunarEclipseColor, lunarEclipse * 0.6);
    moonCoreGlowMat.color.copy(moonBaseColor).lerp(lunarEclipseColor, lunarEclipse * 0.45);

    if (current.storm > 0.4) {
      thunderTimer -= safeDt;
      if (thunderTimer < 0) {
        lightningFlash = 1.6;
        thunderTimer = 2.5 + Math.random() * 5;
        onThunder?.();
      }
    }
    lightningFlash = Math.max(0, lightningFlash - safeDt * 6);

    siteTopCurrent.lerp(siteTopTarget, skyLerp);
    siteHorCurrent.lerp(siteHorTarget, skyLerp);

    seasonSkyTmp
      .copy(winterSkyTint)
      .lerp(summerSkyTint, seasonCurrent.warmth)
      .lerp(springSkyTint, seasonCurrent.spring * 0.28);
    dayTopTmp
      .copy(current.sky)
      .lerp(seasonSkyTmp, 0.38)
      .lerp(siteTopCurrent, 0.24 * (1 - current.storm * 0.6) * (1 - wStudio))
      .lerp(duskSkyTmp, hor * (0.58 + 0.14 * seasonCurrent.warmth));
    skyTmp.copy(dayTopTmp).lerp(nightSkyTmp, 1 - day);
    skyDarkTmp.copy(skyTmp).multiplyScalar(0.5);

    if (wDay > 0.001) {
      dayTopTmp.lerp(daylightSkyTopCol, 0.68 * (1 - current.storm * 0.5) * wDay);
    }
    skyTmp
      .copy(dayTopTmp)
      .lerp(nightSkyTmp, 1 - day)
      .lerp(studioBgCol, wStudio);

    // Smooth linear interpolation across all skybox colors & dual cloud layer uniforms
    skyMat.uniforms.top.value.lerp(skyTmp, skyLerp);
    skyMat.uniforms.uSiteHor.value.copy(siteHorCurrent);
    skyMat.uniforms.uSiteWeight.value = 0.26 * (1 - wStudio) * (1 - current.storm * 0.55);

    botTmp
      .copy(botDayTmp)
      .lerp(daylightSkyBotCol, wDay)
      .lerp(botNightTmp, 1 - day)
      .lerp(studioBgCol, wStudio);
    skyMat.uniforms.bot.value.lerp(botTmp, skyLerp);
    skyMat.uniforms.t.value = animTime;

    const targetCover = current.cover * (1 - wStudio);
    const targetCirrus =
      THREE.MathUtils.clamp(0.18 + targetCover * 0.72 - current.storm * 0.25, 0, 1) * (1 - wStudio);
    const targetCumulus =
      THREE.MathUtils.clamp((targetCover - 0.12) * 1.15 + current.storm * 0.35, 0, 1) *
      (1 - wStudio);
    const targetStorm = current.storm * (1 - wStudio);
    const targetNight = (1 - day) * (1 - wStudio);
    skyMat.uniforms.cv.value += (targetCover - skyMat.uniforms.cv.value) * skyLerp;
    skyMat.uniforms.uCirrus.value += (targetCirrus - skyMat.uniforms.uCirrus.value) * skyLerp;
    skyMat.uniforms.uCumulus.value += (targetCumulus - skyMat.uniforms.uCumulus.value) * skyLerp;
    skyMat.uniforms.uSkyClouds.value = skyCloudsEnabled ? 1 : 0;
    skyMat.uniforms.uSkyStorm.value += (targetStorm - skyMat.uniforms.uSkyStorm.value) * skyLerp;
    skyMat.uniforms.uFlash.value = lightningFlash * (1 - wStudio);
    skyMat.uniforms.nt.value += (targetNight - skyMat.uniforms.nt.value) * skyLerp;

    sunDirTargetTmp.set(sunX, sunY, sunZ);
    skyMat.uniforms.sunDir.value.lerp(sunDirTargetTmp, skyLerp).normalize();

    seasonGlowTmp.copy(winterGlowCol).lerp(summerGlowCol, seasonCurrent.warmth);
    sunGlowTmp
      .copy(sunGoldTmp)
      .lerp(seasonGlowTmp, 0.45)
      .lerp(sunRedTmp, Math.max(0, 0.5 - alt) * (1.4 + 0.6 * seasonCurrent.warmth));
    skyMat.uniforms.glow.value.lerp(sunGlowTmp, skyLerp);
    if (eclipseAmount > 0) skyMat.uniforms.glow.value.lerp(nightSkyTmp, eclipseAmount * 0.4);
    const targetHor = hor * (1 - current.cover * 0.5) * (1 - wStudio);
    skyMat.uniforms.hor.value += (targetHor - skyMat.uniforms.hor.value) * skyLerp;

    rainbowTimer = Math.max(0, rainbowTimer - safeDt);
    const targetRb = Math.min(1, rainbowTimer / 2) * day * (1 - wStudio);
    skyMat.uniforms.rb.value += (targetRb - skyMat.uniforms.rb.value) * skyLerp;

    // Volumetric sun shafts aligned with sun direction during golden hour / misty sunrise
    const shaftOpacity =
      THREE.MathUtils.smoothstep(sy, -2.0, 2.0) *
      (hor * 0.08 + current.fog * hor * 0.07) *
      (1 - current.storm * 0.85) *
      (1 - current.cover * 0.55) *
      (1 - wStudio);
    sunShaftMat.uniforms.uOpacity.value +=
      (shaftOpacity - sunShaftMat.uniforms.uOpacity.value) * skyLerp;
    sunShaftMat.uniforms.uTime.value = animTime;
    sunShaftGroup.visible = wStudio < 0.98 && sunShaftMat.uniforms.uOpacity.value > 0.003;
    if (sunShaftGroup.visible) {
      sunShaftTargetCol.copy(sunGlowTmp).lerp(dayColTmp, 0.38);
      sunShaftMat.uniforms.uColor.value.lerp(sunShaftTargetCol, skyLerp);
      sunShaftGroup.rotation.y = Math.atan2(sunX, sunZ);
      sunShaftGroup.rotation.x = THREE.MathUtils.clamp((1 - alt) * 0.35, 0.08, 0.42);
    }

    daylightBgTmp
      .copy(daylightBgCol)
      .lerp(daylightStormBgCol, Math.min(1, current.cover * 0.35 + current.storm * 0.55))
      .lerp(daylightNightBgCol, 1 - day);
    bgTargetCol.setRGB(
      skyDarkTmp.r * wDark + daylightBgTmp.r * wDay + studioBgCol.r * wStudio,
      skyDarkTmp.g * wDark + daylightBgTmp.g * wDay + studioBgCol.g * wStudio,
      skyDarkTmp.b * wDark + daylightBgTmp.b * wDay + studioBgCol.b * wStudio
    );
    (s.background as THREE.Color).lerp(bgTargetCol, skyLerp);

    fogDayTmp.copy(winterFogDay).lerp(summerFogDay, seasonCurrent.warmth);
    if (wDay > 0.001) {
      fogDayTmp.lerp(daylightBgCol, 0.72 * wDay);
    }
    fogTmp
      .copy(fogDayTmp)
      .lerp(fogNightTmp, 1 - day)
      .lerp(studioBgCol, wStudio);
    const fogDensity =
      (0.008 + current.fog * 0.032) * wDark + (0.0018 + current.fog * 0.0085) * wDay;
    if (s.fog instanceof THREE.FogExp2) {
      s.fog.density += (fogDensity - s.fog.density) * Math.max(k, tk);
      fogTargetCol
        .copy(fogTmp)
        .lerp(
          sunGlowTmp,
          hor * (1 - wStudio) * (0.18 + 0.14 * seasonCurrent.warmth) * (1 - wDay * 0.65)
        );
      // Warm the overcast fog: thick cloud bands give the ground layer a
      // subtle ochre cast instead of the flat gray of clear-sky fog.
      fogTargetCol.lerp(overcastFogWarm, Math.min(1, Math.max(0, current.cover - 0.4) * 1.2));
      s.fog.color.lerp(fogTargetCol, skyLerp);
    }

    const starTargetOpacity =
      (1 - wStudio) *
      Math.max(0, 1 - day - 0.15) *
      (1 - current.cover * (stargazingEnabled ? 0.45 : 0.85)) *
      (stargazingEnabled ? 1.1 : 0.9);
    starMat.opacity += (starTargetOpacity - starMat.opacity) * skyLerp;
    starPoints.visible = wStudio < 0.99 && starMat.opacity > 0.005;
    if (starPoints.visible) {
      starPoints.rotation.y = elapsed * 0.002 * motionScale;
    }

    const constTargetOpacity =
      stargazingEnabled && wStudio < 0.95
        ? (1 - wStudio) * Math.max(0, 1 - day - 0.05) * (1 - current.cover * 0.55)
        : 0;
    stargazingOpacity += (constTargetOpacity - stargazingOpacity) * skyLerp;
    constellationGroup.visible = stargazingOpacity > 0.01;
    if (constellationGroup.visible) {
      constStarMat.opacity = Math.min(1, stargazingOpacity * 0.96);
      constLineMat.opacity = Math.min(0.62, stargazingOpacity * 0.48);
      if (
        Math.abs(hr - lastConstHour) > 0.04 ||
        Math.abs(currentLatitude - lastConstLat) > 0.5 ||
        currentMonth !== lastConstMonth
      ) {
        lastConstHour = hr;
        lastConstLat = currentLatitude;
        lastConstMonth = currentMonth;
        const lst = computeLocalSiderealDeg(hr, 24, currentMonth);
        const skyR = 62;
        let sOff = 0;
        let lOff = 0;
        for (let ci = 0; ci < SOUTHERN_CONSTELLATIONS.length; ci++) {
          const c = SOUTHERN_CONSTELLATIONS[ci];
          for (let si = 0; si < c.stars.length; si++) {
            const st = c.stars[si];
            const vec = equatorialToSkyVec3(
              st.raHours,
              st.decDeg,
              lst,
              currentLatitude,
              skyR,
              constellationStarScratch[si]
            );
            const hide = vec[1] < -4;
            constStarPos[sOff++] = vec[0];
            constStarPos[sOff++] = hide ? -120 : vec[1];
            constStarPos[sOff++] = vec[2];
          }
          for (let ei = 0; ei < c.edges.length; ei++) {
            const edge = c.edges[ei];
            const pa = constellationStarScratch[edge[0]];
            const pb = constellationStarScratch[edge[1]];
            const hiddenEdge = pa[1] < -3 || pb[1] < -3;
            constLinePos[lOff++] = pa[0];
            constLinePos[lOff++] = hiddenEdge ? -120 : pa[1];
            constLinePos[lOff++] = pa[2];
            constLinePos[lOff++] = pb[0];
            constLinePos[lOff++] = hiddenEdge ? -120 : pb[1];
            constLinePos[lOff++] = pb[2];
          }
        }
        (constStarGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        (constLineGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      }
    }

    // Southern-sky astronomy gate + occasional shooting-star event. All values
    // are written into existing uniforms/vectors; no per-frame allocation. The
    // whole block is skipped on software GL and whenever the sky is not dark.
    skyMat.uniforms.astro.value = lowDetail ? 0 : 1;
    const astroNight = (1 - day) * (1 - wStudio) * Math.max(0, 1 - current.cover * 1.4);
    const showerBoost = activeSkyEvent?.kind === 'meteor-shower' ? activeSkyEvent.intensity : 0;
    if (lowDetail || motionScale === 0 || astroNight < 0.4) {
      skyMat.uniforms.uMeteorFade.value = 0;
    } else if (meteorLife > 0) {
      meteorLife -= safeDt;
      const progress = THREE.MathUtils.clamp(1 - meteorLife / METEOR_DURATION, 0, 1);
      skyMat.uniforms.uMeteorHead.value.copy(meteorStart).lerp(meteorEnd, progress).normalize();
      skyMat.uniforms.uMeteorTail.value
        .copy(meteorStart)
        .lerp(meteorEnd, Math.max(0, progress - 0.075))
        .normalize();
      skyMat.uniforms.uMeteorFade.value =
        Math.sin(progress * Math.PI) * astroNight * (0.9 + showerBoost * 0.35);
    } else {
      skyMat.uniforms.uMeteorFade.value = 0;
      meteorTimer -= safeDt;
      if (meteorTimer <= 0) {
        const base = (meteorIndex % (meteorPaths.length / 6)) * 6;
        meteorStart
          .set(meteorPaths[base], meteorPaths[base + 1], meteorPaths[base + 2])
          .normalize();
        meteorEnd
          .set(meteorPaths[base + 3], meteorPaths[base + 4], meteorPaths[base + 5])
          .normalize();
        meteorIndex++;
        meteorLife = METEOR_DURATION;
        // A live shower fires several times per minute instead of every ~20 s.
        meteorTimer =
          showerBoost > 0
            ? 0.55 + Math.random() * (2.4 - showerBoost * 1.7)
            : 11 + Math.random() * 19;
      }
    }

    const cometStrength = activeSkyEvent?.kind === 'comet' ? activeSkyEvent.intensity : 0;
    const cometOpacity =
      !lowDetail && cometStrength > 0 && astroNight > 0.25 ? cometStrength * astroNight : 0;
    comaMat.opacity += (cometOpacity - comaMat.opacity) * skyLerp;
    tailMat.opacity += (cometOpacity * 0.5 - tailMat.opacity) * skyLerp;
    cometGroup.visible = comaMat.opacity > 0.01;
    if (cometGroup.visible) cometGroup.rotation.y = elapsed * 0.003 * motionScale;

    cloudTargetCol
      .setRGB(1, 1, 1)
      .lerp(sunGlowTmp, hor * (0.45 + 0.25 * seasonCurrent.warmth))
      .lerp(fogNightTmp, 1 - day);
    cloudMat.uniforms.uTint.value.lerp(cloudTargetCol, skyLerp);
    cloudMat.uniforms.uSky.value.copy(skyMat.uniforms.top.value);
    cloudMat.uniforms.uFogCol.value.copy(skyMat.uniforms.bot.value);
    cloudMat.uniforms.uSunDir.value.copy(skyMat.uniforms.sunDir.value);
    cloudMat.uniforms.uSunColor.value.copy(sunGlowTmp).lerp(dayColTmp, 0.45);
    cloudMat.uniforms.uSun.value = day * (1 - current.cover * 0.5);
    cloudMat.uniforms.uNight.value = 1 - day;
    cloudMat.uniforms.uStorm.value = current.storm;
    cloudMat.uniforms.uTime.value = animTime;
    const cloudTargetOpacity = current.cover * 0.86 * (1 - wStudio);
    cloudMat.uniforms.uOpacity.value +=
      (cloudTargetOpacity - cloudMat.uniforms.uOpacity.value) * skyLerp;
    clouds.visible = wStudio < 0.995 && cloudMat.uniforms.uOpacity.value > 0.025;
    const showShadows = cloudMat.uniforms.uOpacity.value > 0.04 && day > 0.12;
    groundShadow.visible = wStudio < 0.995 && showShadows;
    const cloudShadowTargetOpacity = Math.min(0.18, current.cover * 0.16 * day) * (1 - wStudio);
    cloudShadowMat.opacity += (cloudShadowTargetOpacity - cloudShadowMat.opacity) * skyLerp;
    const driftStep = safeDt * current.wind * motionScale;
    const cloudsMoved = driftStep > 0;
    const updateClouds = clouds.visible && (cloudsMoved || cloudMatricesDirty);
    const updateShadows = showShadows && (cloudsMoved || groundShadowMatricesDirty);
    if (updateClouds || updateShadows) {
      let puffIdx = 0;
      for (let i = 0; i < cloudSpecs.length; i++) {
        const c = cloudSpecs[i];
        c.a += driftStep * c.s;
        const cx = Math.cos(c.a) * c.r;
        const cz = Math.sin(c.a) * c.r;
        if (updateClouds) {
          for (let j = 0; j < c.puffs.length; j++) {
            const p = c.puffs[j];
            csPos.set(cx + p.ox, c.y + p.oy, cz + p.oz);
            csScale.set(p.sx, p.sy, p.sz);
            csMatrix.compose(csPos, csQuat, csScale);
            clouds.setMatrixAt(puffIdx++, csMatrix);
          }
        }
        if (updateShadows && i < cloudShadowCount) {
          const sc = 3.8 + (i % 3) * 1.15;
          csPos.set(cx * 0.34 - sx * 0.02, 0.045, cz * 0.34 - sz * 0.02);
          csScale.set(sc * 1.15, 1, sc * 0.85);
          csMatrix.compose(csPos, csQuat, csScale);
          groundShadow.setMatrixAt(i, csMatrix);
        }
      }
      if (updateClouds) {
        clouds.instanceMatrix.needsUpdate = true;
        cloudMatricesDirty = false;
      }
      if (updateShadows) {
        groundShadow.instanceMatrix.needsUpdate = true;
        groundShadowMatricesDirty = false;
      }
    }

    dayColTmp
      .copy(winterKeyCol)
      .lerp(summerKeyCol, seasonCurrent.warmth)
      .lerp(autumnKeyTint, seasonCurrent.autumn * 0.22);
    // Physical colour-temperature curve (brief A): a gentle Kelvin tint on top
    // of the seasonal palette. Dawn 3500K -> noon 5800K -> dusk 2800K ->
    // night 9000K moonlight, with no change to the light count.
    if (KELVIN_LIGHTING && wStudio < 0.5 && day > 0.05) {
      writeTimeOfDaySunColour(hr, kelvinSunTmp);
      dayColTmp.lerp(kelvinSunTmp, KELVIN_KEY_MIX * day);
    }
    sunColTmp.copy(dayColTmp).lerp(sunGlowTmp, hor * (0.75 + 0.2 * seasonCurrent.warmth));
    const seasonalIntensityScale = 0.88 + 0.22 * seasonCurrent.warmth;
    const dayBlend = THREE.MathUtils.smoothstep(day, 0.05, 0.45);
    dayKeyPosTmp.set(sunX * 18, Math.max(3, sunY * 20), sunZ * 18);
    keyPosTarget.copy(nightKeyPos).lerp(dayKeyPosTmp, dayBlend);
    keyColorTarget.copy(nightKeyCol).lerp(sunColTmp, dayBlend);
    const dayKeyIntensity =
      3.05 * seasonalIntensityScale * day * (1 - current.cover * 0.5) * (0.68 + 0.32 * (1 - hor));
    let keyIntensityTarget = THREE.MathUtils.lerp(1.45, dayKeyIntensity, dayBlend);
    // Trim only high-noon intensity: pale stone and cream strata keep their
    // highlight detail instead of bleaching at the 8-bit shoulder.
    if (KELVIN_LIGHTING && wStudio < 0.5) {
      const midday = middayHighlightGuard(alt) * (1 - hor);
      keyIntensityTarget *= 1 - MIDDAY_HIGHLIGHT_TRIM * midday;
    }
    if (eclipseAmount > 0) keyIntensityTarget *= 1 - eclipseAmount * 0.55;

    seasonFillTmp.copy(winterFillCol).lerp(summerFillCol, seasonCurrent.warmth);
    let fillTarget = daylightFillTarget(day, seasonCurrent.warmth, hor, wStudio);

    seasonHemiSkyTmp.copy(winterHemiSky).lerp(summerHemiSky, seasonCurrent.warmth);
    seasonHemiGroundTmp.copy(winterHemiGround).lerp(summerHemiGround, seasonCurrent.warmth);
    let hemiTarget = hemisphereLightTarget(day, seasonCurrent.warmth, wStudio);

    // Fold studio preset continuously into light targets before exponential smoothing.
    if (wStudio > 0.001) {
      keyPosTarget.lerp(studioKeyPos, wStudio);
      keyColorTarget.lerp(studioKeyCol, wStudio);
      keyIntensityTarget = THREE.MathUtils.lerp(keyIntensityTarget, 3.1, wStudio);
      seasonFillTmp.lerp(studioFillCol, wStudio);

      seasonHemiSkyTmp.lerp(studioHemiSky, wStudio);
      seasonHemiGroundTmp.lerp(studioHemiGround, wStudio);
    }

    keyLight.position.lerp(keyPosTarget, lightLerp);
    keyLight.color.lerp(keyColorTarget, lightLerp);
    const prevKeyBase = Math.max(0, keyLight.intensity - lightningFlash * 4.2);
    const smoothedKeyBase = prevKeyBase + (keyIntensityTarget - prevKeyBase) * lightLerp;
    keyLight.intensity = smoothedKeyBase + lightningFlash * 4.2;

    fillLight.color.lerp(seasonFillTmp, lightLerp);
    fillLight.intensity += (fillTarget - fillLight.intensity) * lightLerp;

    hemiLight.color.lerp(seasonHemiSkyTmp, lightLerp);
    hemiLight.groundColor.lerp(seasonHemiGroundTmp, lightLerp);
    hemiLight.intensity += (hemiTarget - hemiLight.intensity) * lightLerp;

    const viewportH = viewportHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 720);
    const viewportDpr =
      pixelRatio ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const densityScale = computeViewportDensityFactor(viewportH);
    const pointScale = computeParticleViewportScale(viewportH, viewportDpr);

    const baseRainMax = qualityIndex > 1 ? 150 : RN;
    const rainCount = Math.min(
      RN,
      Math.floor(baseRainMax * densityScale * Math.pow(Math.max(0, current.rain), 0.85))
    );
    rainGeo.setDrawRange(0, rainCount * 2);
    const rainTargetOpacity =
      Math.pow(Math.max(0, current.rain), 0.82) * (0.38 + current.storm * 0.14) * (1 - wStudio);
    rainMat.uniforms.uOpacity.value +=
      (rainTargetOpacity - rainMat.uniforms.uOpacity.value) * skyLerp;
    rainMat.uniforms.uRainIntensity.value +=
      (current.rain - rainMat.uniforms.uRainIntensity.value) * skyLerp;
    rainMat.uniforms.uWind.value += (current.wind - rainMat.uniforms.uWind.value) * skyLerp;
    rainTargetCol
      .copy(rainNightCol)
      .lerp(rainDayCol, day)
      .lerp(sunGlowTmp, hor * 0.25 * (1 - wStudio));
    rainMat.uniforms.uColor.value.lerp(rainTargetCol, skyLerp);
    rainLines.visible = wStudio < 0.995 && rainMat.uniforms.uOpacity.value > 0.006;
    if (rainLines.visible) {
      rainMat.uniforms.uTime.value = animTime;
    }

    stMat.uniforms.t.value = animTime;
    const stormCurtainTarget = current.storm * (1 - wStudio);
    stMat.uniforms.st.value += (stormCurtainTarget - stMat.uniforms.st.value) * skyLerp;
    stMat.uniforms.fl.value = lightningFlash * (1 - wStudio);
    stormCurtain.visible = wStudio < 0.995 && stMat.uniforms.st.value > 0.02;

    const snowStrength =
      !lowDetail && activeWeatherMoment?.kind === 'drakensberg-snow'
        ? activeWeatherMoment.intensity
        : 0;
    const snowOpacity = snowStrength * (1 - wStudio);
    snowMat.uniforms.uOpacity.value += (snowOpacity - snowMat.uniforms.uOpacity.value) * skyLerp;
    snowMat.uniforms.uPointScale.value = pointScale;
    snowMat.uniforms.uTime.value = animTime;
    snowMat.uniforms.uWind.value = current.wind;
    snowGeo.setDrawRange(
      0,
      Math.min(
        SNOW_COUNT,
        Math.floor(SNOW_COUNT * densityScale * Math.min(1, snowMat.uniforms.uOpacity.value * 1.45))
      )
    );
    snowPoints.visible = snowMat.uniforms.uOpacity.value > 0.006;

    const targetSun = day * (1 - current.cover * 0.65);
    const targetSunHor = hor * (1 - wStudio);
    const targetLit = Math.min(1, Math.max(0, (1 - day) * 1.4 + current.cover * 0.3));
    WU.sun.value += (targetSun - WU.sun.value) * lightLerp;
    WU.sunHor.value += (targetSunHor - WU.sunHor.value) * skyLerp;
    // Drive the shared seasonal uniforms that morph foliage and terrain colours.
    // These are already eased by `seasonCurrent` above, so the transition is smooth.
    WU.season.value = seasonCurrent.warmth;
    WU.seasonAutumn.value = seasonCurrent.autumn;
    WU.seasonSpring.value = seasonCurrent.spring;
    WU.sky.value.copy(skyMat.uniforms.top.value);
    WU.wind.value = current.wind;
    WU.fog.value = current.fog;
    // Ease the sway direction toward the real wind bearing so direction changes aren't a snap.
    const windRad = ((windDirectionDeg + 180) * Math.PI) / 180;
    windDirTmp.set(Math.sin(windRad), -Math.cos(windRad));
    WU.windDir.value.lerp(windDirTmp, sk).normalize();
    WU.rain.value = current.rain;
    WU.lit.value += (targetLit - WU.lit.value) * lightLerp;
  };

  return {
    root,
    starPoints,
    clouds,
    sunDisc,
    moonDisc,
    rainLines,
    snowPoints,
    getSnowOpacity: () => snowMat.uniforms.uOpacity.value,
    stormCurtain,
    groundShadow,
    sunGlowColor: skyMat.uniforms.glow.value,
    skyTopColor: skyMat.uniforms.top.value,
    current,
    target,
    applyCondition,
    applyLiveSample,
    // NaN means "no observation yet": atmosphere keeps its default cloud amount.
    getWindDirection: () => (hasLiveWind ? windDirectionDeg : Number.NaN),
    setSeasonMonth,
    setSiteLatitude,
    setTheme,
    setSiteSkyTint,
    setSkyCloudsEnabled,
    setSkyEvent,
    setLunarDate,
    setWeatherMoment,
    triggerRainbow,
    setStargazing,
    isStargazing: () => stargazingEnabled,
    setHidden,
    update,
  };
}
