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
  /** Optional normalized sun direction for horizon rim & valley glint alignment. */
  sunDir?: THREE.Vector3;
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
      uCitylitAlphaOnly: { value: false },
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
      uSunAz: { value: new THREE.Vector2(-0.5219, -0.853) },
    },
    vertexShader: /* glsl */ `
      uniform vec4 uWeights;
      uniform float uSeed;
      varying float vElev;
      varying float vAngle;
      varying float vAngleWave;
      varying float vCrest;
      varying float vBlockHash;
      varying vec3 vWorldPos;

      float hWave(float a, float f, float p) {
        return sin(a * f + uSeed * p) * 0.5 + 0.5;
      }

      float hash1(float x) {
        x = fract(x * 0.1031);
        x *= x + 33.33;
        x *= x + x;
        return fract(x);
      }

      void main() {
        vec3 pos = position;
        float ang = atan(pos.z, pos.x);
        float topMask = smoothstep(-1.34, 0.25, pos.y);

        // Escarpment & Drakensberg mountain ridges with serrated spur peaks + flat tabletop plateaus
        float mtnBroad = hWave(ang, 3.0, 1.0) * 0.42 + hWave(ang, 7.0, -1.4) * 0.26;
        float mtnSpurs = pow(abs(sin(ang * 13.0 + uSeed * 2.1)), 1.35) * 0.18
                       + hWave(ang, 23.0, 3.3) * 0.10;
        float plateau = smoothstep(0.60, 0.72, mtnBroad + 0.12) * 0.18;
        float mtn = min(mtnBroad + mtnSpurs, 0.86) + plateau * 0.45;

        // Rolling Kalahari dunes / savannah mesas with flat-topped koppie accents
        float duneWave = pow(hWave(ang, 2.0, 0.7), 1.45) * 0.46 + hWave(ang, 5.0, -0.9) * 0.18;
        float koppie = smoothstep(0.62, 0.78, hWave(ang, 6.0, 2.3)) * 0.26;
        float dune = duneWave + koppie;

        // Coastal ocean horizon with asymmetric headland cliffs & offshore sea-stack pinpoints
        float headland = pow(max(0.0, sin(ang * 2.0 + uSeed * 1.7)), 5.0) * 0.44
                       + pow(max(0.0, cos(ang * 3.0 - uSeed * 1.1)), 7.0) * 0.28;
        float seaStack = pow(max(0.0, sin(ang * 11.0 + uSeed * 4.3)), 18.0) * 0.16;
        float coast = headland + seaStack + 0.05;

        // Stepped urban skyline clusters with occasional landmark spires
        float cell = floor((ang + 3.14159265) / 0.135);
        float blockHash = hash1(cell * 1.37 + uSeed * 11.0);
        float spireHash = hash1(cell * 3.11 + uSeed * 7.3);
        float spire = step(0.84, spireHash) * 0.28;
        float urban = step(0.36, blockHash) * (0.18 + blockHash * 0.50 + spire);

        float profile = mtn * uWeights.x + dune * uWeights.y + coast * uWeights.z + urban * uWeights.w;
        float lift = (0.30 + profile * 4.55) * topMask;
        pos.y = mix(-1.4, -1.4 + lift, topMask);

        vElev = topMask;
        vCrest = clamp(profile, 0.0, 1.0);
        vAngle = ang;
        vAngleWave = sin(ang * 6.0 + uSeed) * 1.4;
        vBlockHash = blockHash;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform bool uCitylitAlphaOnly;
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
      uniform vec2 uSunAz;
      varying float vElev;
      varying float vAngle;
      varying float vAngleWave;
      varying float vCrest;
      varying float vBlockHash;
      varying vec3 vWorldPos;

      void main() {
        float baseFade = smoothstep(-1.42, -0.78, vWorldPos.y);
        float topFeather = 1.0 - smoothstep(0.84, 1.0, vElev);
        float alpha = uAlpha * baseFade * topFeather * (0.65 + 0.35 * vCrest);
        if (alpha < 0.008) discard;
        if (uCitylitAlphaOnly) { gl_FragColor = vec4(0.0, 0.0, 0.0, alpha); return; }
        vec3 base = mix(uBaseCol, uSiteHor * 0.52, 0.24);
        vec3 horC = mix(uHorizonCol, uSiteHor, 0.28);

        // Stratified valley-to-ridge vertical gradient + subtle escarpment strata ribs
        float ridgeBand = 0.5 + 0.5 * sin(vWorldPos.y * 5.2 + vAngleWave);
        float verticalT = clamp(vElev * 0.65 + vCrest * 0.35, 0.0, 1.0);
        vec3 col = mix(horC * 0.92, base, smoothstep(0.08, 0.72, verticalT));
        col *= mix(0.94, 1.06, ridgeBand * (1.0 - uHaze * 0.65));

        // Slow drifting cloud shadows sweeping across distant ridges
        float cloudShadow = 0.5 + 0.5 * sin(vAngle * 5.0 - uTime * 0.055 + uSeed * 1.3);
        float shadowBand = mix(0.88, 1.05, smoothstep(0.2, 0.85, cloudShadow));
        col *= mix(shadowBand, 1.0, uHaze * 0.75 + uNight * 0.55);

        // Directional sun-azimuth warm catchlight on upper crests & anti-solar cool shadow
        vec2 radialDir = normalize(vWorldPos.xz + vec2(0.0001));
        float sunAlign = max(0.0, dot(radialDir, uSunAz));
        float crestRim = smoothstep(0.54, 0.98, vElev) * smoothstep(0.20, 0.85, vCrest);
        col += uGlowCol * uHor * (0.14 + 0.38 * crestRim) * (0.55 + 0.75 * sunAlign);
        col += vec3(0.42, 0.58, 0.88) * uNight * crestRim * (0.06 + 0.16 * uMoonRad);

        // Subtle urban skyline evening window pinpoint bands & distant beacon twinkle
        if (uNight > 0.08 && uWeights.w > 0.2) {
          float winRows = step(0.55, fract(vWorldPos.y * 4.8)) * step(0.42, vBlockHash);
          float winCols = step(0.52, 0.5 + 0.5 * sin(vAngle * 220.0 + floor(vWorldPos.y * 4.8) * 1.7));
          float winMask = winRows * winCols * smoothstep(0.18, 0.62, vElev) * (1.0 - smoothstep(0.76, 0.96, vElev));
          col += mix(uPolCol, vec3(1.0, 0.86, 0.62), 0.45) * winMask * uNight * uWeights.w * 0.42;
        }

        // Distant coastal sea horizon shimmer + lunar-radiance moonlit belt + faint lighthouse beacon
        if (uWeights.z > 0.2) {
          float seaBelt = (1.0 - smoothstep(0.04, 0.26, vElev)) * smoothstep(-1.35, -0.7, vWorldPos.y);
          float shimmer = 0.5 + 0.5 * sin(vAngle * 24.0 + uTime * 1.1 + uSeed);
          col += mix(uGlowCol, vec3(0.74, 0.89, 1.0), uNight * 0.78) * seaBelt * shimmer * uWeights.z * (0.10 + uHor * 0.26 + uNight * (0.04 + 0.20 * uMoonRad));
          if (uNight > 0.16) {
            float beaconAng = pow(max(0.0, cos(vAngle - uSeed * 2.2 - 1.1)), 320.0);
            float pulse = pow(max(0.0, sin(uTime * 1.25 + uSeed)), 8.0);
            float beaconElev = exp(-pow((vElev - 0.34) * 9.0, 2.0));
            col += vec3(1.0, 0.88, 0.58) * beaconAng * pulse * beaconElev * uNight * uWeights.z * 0.85;
          }
        }
        if (uNight > 0.12 && (uWeights.w > 0.15 || uWeights.z > 0.35)) {
          float belt = smoothstep(-1.35, -0.5, vWorldPos.y) * (1.0 - smoothstep(0.05, 0.42, vElev));
          vec3 glowTint = mix(vec3(0.32, 0.46, 0.72), vec3(0.95, 0.62, 0.32), uWeights.w);
          col += glowTint * belt * uNight * 0.20;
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
          col += sodium * dome * uNight * occupancy * (0.05 + uWeights.w * 0.22 + uWeights.z * 0.07);
        }

        // Aerial perspective: lower valley pockets dissolve smoothly into uHorizonCol so the
        // ridge belt never reads as a cut-out floating ribbon above the horizon line.
        float valleyMist = (1.0 - smoothstep(0.0, 0.52, vElev)) * 0.82;
        float distFade = clamp(uHaze * 0.85 + valleyMist * 0.48, 0.0, 0.94);
        col = mix(col, horC, distFade);

        // Grounded skirt + feathered upper silhouette edge.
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
 * Procedural soft radial mist-sea texture so the space between the floating plinth
 * and the distant escarpment reads as luminous low-lying valley cloud banks.
 */
function createValleyMistTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      const ang = Math.atan2(dy, dx);
      // Hollow middle keeps the foreground plinth crisp; feathered outer edge dissolves into ridges.
      const inner = Math.max(0, Math.min(1, (r - 0.34) / 0.24));
      const outer = Math.max(0, Math.min(1, (0.98 - r) / 0.34));
      const ring = inner * inner * (3 - 2 * inner) * (outer * outer * (3 - 2 * outer));
      const wispA = 0.5 + 0.5 * Math.sin(ang * 5 + r * 9.0 + Math.cos(ang * 3 - r * 4.5));
      const wispB = 0.5 + 0.5 * Math.cos(ang * 9 - r * 14.0 + Math.sin(dx * 5.2 + dy * 4.8));
      const alpha = Math.max(0, Math.min(1, ring * (0.42 + 0.58 * (wispA * 0.6 + wispB * 0.4))));
      const idx = (y * size + x) * 4;
      data[idx] = 235;
      data[idx + 1] = 242;
      data[idx + 2] = 252;
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Faceted flat-topped koppie / mesa silhouette with darker grounded base and
 * softly lit upper plateau baked into vertex colors (works on WebGL & WebGPU).
 */
function createMidLandformGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.56, 1.0, 1.0, 7, 2, false);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const facet = 0.86 + 0.16 * Math.sin(ang * 3.0 + 0.8) + 0.1 * Math.cos(vy * 4.2 + ang * 2.0);
    pos.setXYZ(i, vx * facet, vy, vz * facet);
    const shade = 0.66 + 0.34 * Math.pow(Math.max(0, Math.min(1, vy)), 0.7);
    cols[i * 3] = shade;
    cols[i * 3 + 1] = shade;
    cols[i * 3 + 2] = shade * 1.03;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Layered low-poly tree / coastal shrub silhouette with darker trunk apron and
 * broad sun-catching crown baked into vertex colors (1 instanced draw call).
 */
function createMidCanopyGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(0.68, 1);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const flatten = vy < -0.1 ? 0.56 : 0.76;
    const wobble = 0.88 + 0.16 * Math.sin(vx * 3.8 + vz * 3.1);
    pos.setXYZ(i, vx * 1.38 * wobble, (vy * flatten + 0.42) * wobble, vz * 1.24 * wobble);
    const crown = Math.max(0, Math.min(1, (vy + 0.68) / 1.36));
    const shade = 0.62 + 0.38 * crown;
    cols[i * 3] = shade * 0.96;
    cols[i * 3 + 1] = shade * 1.02;
    cols[i * 3 + 2] = shade * 0.92;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

interface MidSilhouetteSeed {
  angle: number;
  radius: number;
  wBase: number;
  dBase: number;
  hBase: number;
  rotY: number;
}

function deterministicHash(seed: number): number {
  const x = Math.sin(seed * 91.345 + 17.13) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Far-horizon South African relief silhouettes (3 atmospheric depth layers),
 * instanced 3D midground landforms & biome treelines, valley mist sea, & wet
 * ground reflection catcher + stage aura beneath the diorama plinth.
 */
export function createHorizonScenery(scene: THREE.Scene): HorizonSceneryController {
  const root = new THREE.Group();
  scene.add(root);

  const nearRidge = createHorizonRing(28, 5.8, 0.4, 0.52);
  const midRidge = createHorizonRing(41, 7.4, 1.55, 0.34);
  const farRidge = createHorizonRing(57, 9.6, 2.9, 0.2);
  root.add(nearRidge.mesh, midRidge.mesh, farRidge.mesh);

  // Instanced 3D midground koppies / mesas / towers / sea stacks for genuine parallax depth
  const MID_LANDFORM_COUNT = 16;
  const landformSeeds: MidSilhouetteSeed[] = [];
  for (let i = 0; i < MID_LANDFORM_COUNT; i++) {
    const h0 = deterministicHash(i * 3.1 + 1.4);
    const h1 = deterministicHash(i * 5.7 + 2.9);
    const h2 = deterministicHash(i * 7.3 + 4.1);
    const angle = (i / MID_LANDFORM_COUNT) * Math.PI * 2 + (h0 - 0.5) * 0.28;
    landformSeeds.push({
      angle,
      radius: 19.2 + h1 * 5.6,
      wBase: 1.9 + h2 * 2.4,
      dBase: 1.5 + h0 * 1.9,
      hBase: 1.15 + h1 * 2.25,
      rotY: h2 * Math.PI * 2,
    });
  }
  const midLandformGeo = createMidLandformGeometry();
  const midLandformMat = new THREE.MeshBasicMaterial({
    color: '#6b8299',
    vertexColors: true,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    fog: true,
  });
  midLandformMat.userData.noDissolve = true;
  const midLandforms = new THREE.InstancedMesh(midLandformGeo, midLandformMat, MID_LANDFORM_COUNT);
  midLandforms.frustumCulled = false;
  midLandforms.renderOrder = -1;
  midLandforms.userData.noShadow = true;
  midLandforms.userData.cannotReceiveAO = true;
  root.add(midLandforms);

  // Instanced 3D midground biome treeline / scrubland silhouettes nestled inside valley mist
  const MID_CANOPY_COUNT = 22;
  const canopySeeds: MidSilhouetteSeed[] = [];
  for (let i = 0; i < MID_CANOPY_COUNT; i++) {
    const h0 = deterministicHash(i * 4.3 + 11.7);
    const h1 = deterministicHash(i * 6.9 + 13.3);
    const h2 = deterministicHash(i * 8.1 + 19.1);
    const angle = (i / MID_CANOPY_COUNT) * Math.PI * 2 + (h0 - 0.5) * 0.22;
    canopySeeds.push({
      angle,
      radius: 16.4 + h1 * 4.8,
      wBase: 0.85 + h2 * 1.1,
      dBase: 0.8 + h0 * 0.95,
      hBase: 0.65 + h1 * 0.85,
      rotY: h2 * Math.PI * 2,
    });
  }
  const midCanopyGeo = createMidCanopyGeometry();
  const midCanopyMat = new THREE.MeshBasicMaterial({
    color: '#4f6e5c',
    vertexColors: true,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    fog: true,
  });
  midCanopyMat.userData.noDissolve = true;
  const midCanopy = new THREE.InstancedMesh(midCanopyGeo, midCanopyMat, MID_CANOPY_COUNT);
  midCanopy.frustumCulled = false;
  midCanopy.renderOrder = -1;
  midCanopy.userData.noShadow = true;
  midCanopy.userData.cannotReceiveAO = true;
  root.add(midCanopy);

  // Luminous drifting valley mist bank bridging the hero diorama rim to the distant ridges
  const mistTex = createValleyMistTexture();
  const valleyMistGeo = new THREE.CircleGeometry(29.5, 48);
  valleyMistGeo.rotateX(-Math.PI / 2);
  const valleyMistMat = new THREE.MeshBasicMaterial({
    map: mistTex ?? getSoftTexture(),
    color: '#cbdcf0',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  valleyMistMat.userData.noDissolve = true;
  const valleyMist = new THREE.Mesh(valleyMistGeo, valleyMistMat);
  valleyMist.position.y = -0.64;
  valleyMist.renderOrder = -1;
  valleyMist.userData.noShadow = true;
  valleyMist.userData.cannotReceiveAO = true;
  root.add(valleyMist);

  const dummy = new THREE.Object3D();
  const applyMidTransforms = (w: BiomeWeights) => {
    const urbanBias = w.urban;
    const coastBias = w.coastal;
    const duneBias = w.dune;
    const mtnBias = w.mountain;
    for (let i = 0; i < MID_LANDFORM_COUNT; i++) {
      const s = landformSeeds[i];
      const isNarrow = urbanBias > 0.4;
      const sx = s.wBase * (isNarrow ? 0.56 : 1.0 + duneBias * 0.38 - coastBias * 0.28);
      const sz = s.dBase * (isNarrow ? 0.56 : 1.0 + duneBias * 0.24 - coastBias * 0.22);
      const sy =
        s.hBase * (0.48 + mtnBias * 0.72 + duneBias * 0.44 + urbanBias * 1.12 + coastBias * 0.36);
      dummy.position.set(Math.cos(s.angle) * s.radius, -1.25, Math.sin(s.angle) * s.radius);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      midLandforms.setMatrixAt(i, dummy.matrix);
    }
    midLandforms.instanceMatrix.needsUpdate = true;

    const canopyScaleY = Math.max(0.18, 1.0 - duneBias * 0.48 - coastBias * 0.22);
    const canopySpread = 1.0 + mtnBias * 0.22 - urbanBias * 0.18;
    for (let i = 0; i < MID_CANOPY_COUNT; i++) {
      const s = canopySeeds[i];
      dummy.position.set(Math.cos(s.angle) * s.radius, -1.05, Math.sin(s.angle) * s.radius);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(s.wBase * canopySpread, s.hBase * canopyScaleY, s.dBase * canopySpread);
      dummy.updateMatrix();
      midCanopy.setMatrixAt(i, dummy.matrix);
    }
    midCanopy.instanceMatrix.needsUpdate = true;
  };
  applyMidTransforms({ mountain: 1, dune: 0, coastal: 0, urban: 0 });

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

  const tmpSunAz = new THREE.Vector2(-0.5219, -0.853);
  const tmpCanopyTint = new THREE.Color('#4f6e5c');
  const tmpLandformTint = new THREE.Color('#6b8299');
  const tmpMistTint = new THREE.Color('#cbdcf0');

  const horizonLayers = [
    {
      ring: nearRidge,
      alphaBase: 0.52,
      alphaNight: 0.1,
      horScale: 1.0,
      baseLerp: 0.0,
      hazeHero: 0.06,
      hazePlaces: 0.22,
    },
    {
      ring: midRidge,
      alphaBase: 0.34,
      alphaNight: 0.07,
      horScale: 0.85,
      baseLerp: 0.45,
      hazeHero: 0.28,
      hazePlaces: 0.42,
    },
    {
      ring: farRidge,
      alphaBase: 0.2,
      alphaNight: 0.05,
      horScale: 0.7,
      baseLerp: 0.85,
      hazeHero: 0.55,
      hazePlaces: 0.66,
    },
  ] as const;

  let hidden = false;
  let elapsed = 0;
  let lastMorphStamp = -1;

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
    const dw =
      Math.abs(targetWeights.mountain - currentWeights.mountain) +
      Math.abs(targetWeights.dune - currentWeights.dune) +
      Math.abs(targetWeights.coastal - currentWeights.coastal) +
      Math.abs(targetWeights.urban - currentWeights.urban);
    currentWeights.mountain += (targetWeights.mountain - currentWeights.mountain) * k;
    currentWeights.dune += (targetWeights.dune - currentWeights.dune) * k;
    currentWeights.coastal += (targetWeights.coastal - currentWeights.coastal) * k;
    currentWeights.urban += (targetWeights.urban - currentWeights.urban) * k;
    currentSiteHor.lerp(targetSiteHor, k);

    if (opts.sunDir) {
      const lenSq = opts.sunDir.x * opts.sunDir.x + opts.sunDir.z * opts.sunDir.z;
      if (lenSq > 0.0004) {
        const inv = 1 / Math.sqrt(lenSq);
        tmpSunAz.set(opts.sunDir.x * inv, opts.sunDir.z * inv);
      }
    }

    const studioFade = 1 - opts.studioWeight;
    const isPlaces = Boolean(opts.placesMode);
    root.position.y = isPlaces ? -0.68 : 0;
    const placesRidgeMul = isPlaces ? 0.68 : 1.0;

    // Blend silhouette hues between sky tint and horizon fog so ridges sit smoothly in distance bands.
    tmpBase.copy(opts.fogColor).lerp(opts.skyColor, 0.2);
    tmpHorizon.copy(opts.fogColor).lerp(opts.skyColor, 0.44);

    // Morph 3D midground landforms & canopy smoothly when biome changes
    if (dw > 0.002 || lastMorphStamp < 0) {
      applyMidTransforms(currentWeights);
      lastMorphStamp = elapsed;
    }
    const midVisible = !isPlaces && studioFade > 0.02;
    midLandforms.visible = midVisible;
    midCanopy.visible = midVisible;
    valleyMist.visible = midVisible;
    if (midVisible) {
      tmpLandformTint.copy(tmpBase).lerp(currentSiteHor, 0.22);
      if (opts.hor > 0.04) {
        tmpLandformTint.lerp(opts.sunGlow, Math.min(0.28, opts.hor * 0.28));
      }
      midLandformMat.color.lerp(tmpLandformTint, k);
      midLandformMat.opacity = (0.34 - opts.night * 0.1 - opts.rain * 0.08) * studioFade;

      const lushness = 1 - currentWeights.dune * 0.55 - currentWeights.urban * 0.35;
      tmpCanopyTint
        .setHex(0x3f5e4d)
        .lerp(tmpBase, 0.52 + (1 - Math.max(0, lushness)) * 0.32)
        .lerp(tmpHorizon, 0.18 + opts.rain * 0.2);
      midCanopyMat.color.lerp(tmpCanopyTint, k);
      midCanopyMat.opacity =
        Math.max(0.08, 0.3 - currentWeights.coastal * 0.14 - opts.night * 0.08) * studioFade;

      tmpMistTint.copy(tmpHorizon).lerp(opts.sunGlow, opts.hor * 0.26 * (1 - opts.night * 0.65));
      valleyMistMat.color.lerp(tmpMistTint, k);
      valleyMistMat.opacity =
        (0.18 + opts.rain * 0.14 + opts.hor * 0.06 - opts.night * 0.06) * studioFade;
      valleyMist.rotation.y = elapsed * 0.012;
    }

    for (let i = 0; i < horizonLayers.length; i++) {
      const l = horizonLayers[i];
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
      const targetAlpha = (l.alphaBase - opts.night * l.alphaNight) * placesRidgeMul * studioFade;
      u.uAlpha.value += (targetAlpha - u.uAlpha.value) * k;
      const haze = isPlaces ? l.hazePlaces : l.hazeHero;
      u.uHaze.value += (haze + opts.rain * 0.18 - u.uHaze.value) * k;
      u.uPolCol.value.lerp(opts.pollutionTint, k);
      u.uSunAz.value.copy(tmpSunAz);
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
    midLandforms.dispose();
    midLandformGeo.dispose();
    midLandformMat.dispose();
    midCanopy.dispose();
    midCanopyGeo.dispose();
    midCanopyMat.dispose();
    valleyMistGeo.dispose();
    valleyMistMat.dispose();
    mistTex?.dispose();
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
