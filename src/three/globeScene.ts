import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  AFRICA_POLYS,
  ENCLAVE_POLYS,
  GLOBE_NEIGHBOR_LABELS,
  GLOBE_PROVINCES,
  NEIGHBOR_POLYS,
} from '../data/globeData';
import { LANDMARKS } from '../data/landmarks';
import {
  computeGlobeFlightDuration,
  evaluateGlobeFlight,
  GLOBE_RADIUS,
  latLonToVec3,
  mulberry32,
  pointInPoly,
  provinceVisitRatio,
  slerpDirectionInto,
  smootherstep,
} from '../lib/globeMath';
import type { RadarEchoCell } from '../lib/precipitationRadar';
import { sampleRouteFlythrough } from '../lib/routeFlythrough';
import { getSoftTexture } from './shaders';
import type { QualityIndex } from '../types/citylit';

export { latLonToVec3 } from '../lib/globeMath';

const DEFAULT_LAT = -28.5;
const DEFAULT_LON = 24.5;
const DEFAULT_ZOOM = 11;
const OVERVIEW_ZOOM = 9.7;
const PROVINCE_ZOOM = 7.2;
const LANDMARK_ZOOM = 6.9;
const BASE_FOV = 42;
const UP = new THREE.Vector3(0, 1, 0);

const globeDayRim = new THREE.Color('#7f95b2');
const globeDuskRim = new THREE.Color('#ffb07a');

type DimMaterial = THREE.PointsMaterial | THREE.LineBasicMaterial;

export interface GlobeController {
  group: THREE.Group;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  pins: THREE.Mesh[];
  isOpen: boolean;
  isTransitioning: () => boolean;
  open: (visited: Set<number>, province?: string) => void;
  close: () => void;
  flyTo: (lat: number, lon: number, zoom?: number) => void;
  flyToLandmark: (landmarkIndex: number, zoom?: number) => void;
  flyToProvince: (provinceName: string) => void;
  refreshPinColors: (visited: Set<number>) => void;
  setActiveProvince: (provinceName: string) => void;
  setActiveRoute: (stopIndices: readonly number[] | null, colorHex?: string) => void;
  setStormFrontsVisible: (visible: boolean) => void;
  updateStormRadar: (cells: readonly RadarEchoCell[]) => void;
  startRouteFlythrough: (stopIndices: readonly number[]) => void;
  setRouteFlythroughPlaying: (playing: boolean) => void;
  seekRouteFlythrough: (progress01: number) => void;
  stopRouteFlythrough: () => void;
  getRouteFlythroughState: () => {
    active: boolean;
    playing: boolean;
    progress01: number;
    activeStopIndex: number;
    distanceKm: number;
    totalKm: number;
    elevationM: number;
  };
  update: (
    dt: number,
    elapsed: number,
    motionScale: number,
    keyLight?: THREE.DirectionalLight,
    night?: number
  ) => void;
  hoverPin: (ndcX: number, ndcY: number, radiusPx?: number) => number | null;
  clearHover: () => void;
  pickPin: (ndcX: number, ndcY: number, radiusPx?: number) => number | null;
  zoomBy: (factor: number) => void;
  resetView: () => void;
  cancelFly: () => void;
  setAspect: (aspect: number) => void;
  setQuality: (index: QualityIndex) => void;
  dispose: () => void;
}

export function createGlobeScene(
  rendererDom: HTMLElement,
  initialAspect: number,
  isSoftwareGl: boolean,
  qualityIndex: QualityIndex = 0
): GlobeController {
  // Quality 0 is highest detail, 2 is lowest (also forced for software GL).
  const detailFor = (q: QualityIndex) => (q === 0 ? 1 : q === 1 ? 0.72 : 0.5);
  let detail = detailFor(qualityIndex);
  let stepScale = 1 / detail;
  const clampZoom = (z: number) =>
    Math.max(controls.minDistance, Math.min(controls.maxDistance, z));

  const camera = new THREE.PerspectiveCamera(BASE_FOV, initialAspect, 0.1, 100);
  camera.position.copy(latLonToVec3(DEFAULT_LAT, DEFAULT_LON, DEFAULT_ZOOM));

  const controls = new OrbitControls(camera, rendererDom);
  controls.enableDamping = !isSoftwareGl;
  controls.enablePan = false;
  // Zoom is handled by the engine (wheel + pinch) so we can ease it consistently
  // and avoid OrbitControls and our custom handler fighting over the distance.
  controls.enableZoom = false;
  controls.minDistance = 6.2;
  controls.maxDistance = 16;
  controls.rotateSpeed = 0.6;
  controls.enabled = false;

  const group = new THREE.Group();
  group.visible = false;

  const sunDirUniform = { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() };
  const shelfCenterUniform = { value: latLonToVec3(-33.5, 22.8, 1).normalize() };

  // Ocean sphere with sun-terminator shading, Agulhas coastal shelf bathymetry sheen, specular glint, and Fresnel limb.
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: {
      uNight: { value: 0 },
      uSunDir: sunDirUniform,
      uShelfCenter: shelfCenterUniform,
    },
    vertexShader:
      'varying vec3 N,V,W,WV;void main(){N=normalize(normalMatrix*normal);vec4 wp=modelMatrix*vec4(position,1.);W=normalize((modelMatrix*vec4(position,0.)).xyz);WV=normalize(cameraPosition-wp.xyz);vec4 p=modelViewMatrix*vec4(position,1.);V=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader:
      'uniform float uNight;uniform vec3 uSunDir,uShelfCenter;varying vec3 N,V,W,WV;void main(){vec3 nrm=normalize(N);vec3 viewV=normalize(V);vec3 wn=normalize(W);vec3 wv=normalize(WV);vec3 sd=normalize(uSunDir);float f=pow(1.-abs(dot(nrm,viewV)),2.2);float sunTerm=smoothstep(-.34,.68,dot(wn,sd));vec3 hVec=normalize(sd+wv);float spec=pow(max(dot(wn,hVec),0.),48.)*sunTerm*(1.-uNight*.78);float shelf=smoothstep(.92,.992,dot(wn,normalize(uShelfCenter)));vec3 nightCol=vec3(.024,.038,.064);vec3 dayCol=vec3(.048,.078,.122);vec3 col=mix(nightCol,dayCol,sunTerm*(1.-uNight*.55));col+=vec3(.024,.105,.142)*shelf*(.4+.6*sunTerm);col+=vec3(.026,.068,.125)*f*(.45+.55*sunTerm);col+=vec3(.55,.72,.92)*spec*.24;col*=1.-uNight*.36;gl_FragColor=vec4(col,1.);}',
  });
  // Globe materials have custom uniforms, so webgpuCompat mirrors them in TSL.
  oceanMat.userData.citylitCompat = 'globeOcean';
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(
      GLOBE_RADIUS,
      Math.max(24, Math.round(48 * detail)),
      Math.max(18, Math.round(36 * detail))
    ),
    oceanMat
  );
  group.add(sphere);

  // Delicate drifting orbital cloud layer skimming just above ocean horizon
  const cloudMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uNight: { value: 0 },
      uSunDir: sunDirUniform,
      uTint: { value: new THREE.Color('#eef5fc') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir, vWorldNormal;
      void main() {
        vLocalDir = normalize(position);
        vWorldNormal = normalize((modelMatrix * vec4(position, 0.0)).xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight;
      uniform vec3 uSunDir, uTint;
      varying vec3 vLocalDir, vWorldNormal;
      void main() {
        vec3 p = normalize(vLocalDir);
        float latBand = 1.0 - smoothstep(0.55, 0.96, abs(p.y));
        float w1 = sin(p.x * 9.5 + uTime * 0.14 + sin(p.z * 7.0 - uTime * 0.09));
        float w2 = cos(p.z * 11.0 - uTime * 0.11 + cos(p.y * 13.0 + p.x * 5.0));
        float w3 = sin((p.x - p.z) * 16.0 + uTime * 0.08);
        float cloud = smoothstep(0.18, 0.85, (w1 * 0.45 + w2 * 0.35 + w3 * 0.20) * 0.5 + 0.5) * latBand;
        float sunTerm = smoothstep(-0.3, 0.65, dot(normalize(vWorldNormal), normalize(uSunDir)));
        vec3 col = mix(uTint * vec3(0.42, 0.52, 0.72), uTint, sunTerm);
        float alpha = cloud * 0.21 * (1.0 - uNight * 0.48) * (0.35 + 0.65 * sunTerm);
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  cloudMat.userData.citylitCompat = 'globeClouds';
  const orbitalClouds = new THREE.Mesh(
    new THREE.SphereGeometry(
      GLOBE_RADIUS * 1.012,
      Math.max(24, Math.round(44 * detail)),
      Math.max(16, Math.round(32 * detail))
    ),
    cloudMat
  );
  orbitalClouds.name = 'globe-orbital-clouds';
  orbitalClouds.renderOrder = 1;
  group.add(orbitalClouds);

  // Nocturnal South African metro city-light glow clusters (fades in across dusk/night)
  const metroCorridors: ReadonlyArray<readonly [number, number, number, number]> = [
    [-26.2, 28.04, 1.0, 0.18], // Johannesburg
    [-25.75, 28.19, 0.86, 0.14], // Pretoria
    [-26.15, 28.24, 0.78, 0.14], // Ekurhuleni
    [-26.68, 27.93, 0.58, 0.1], // Vereeniging
    [-33.92, 18.42, 0.94, 0.16], // Cape Town
    [-33.93, 18.86, 0.56, 0.1], // Stellenbosch
    [-29.85, 31.02, 0.88, 0.15], // Durban / eThekwini
    [-29.6, 30.38, 0.56, 0.1], // Pietermaritzburg
    [-33.96, 25.6, 0.74, 0.12], // Gqeberha
    [-29.12, 26.21, 0.66, 0.11], // Bloemfontein
    [-33.02, 27.91, 0.62, 0.1], // East London
    [-23.9, 29.45, 0.56, 0.1], // Polokwane
    [-25.47, 30.97, 0.55, 0.1], // Mbombela
    [-28.73, 24.75, 0.52, 0.09], // Kimberley
    [-33.96, 22.46, 0.54, 0.09], // George
  ];
  const cityRand = mulberry32(0x417a9c);
  const cityPositions: number[] = [];
  const cityColors: number[] = [];
  const cityCol = new THREE.Color();
  for (const [lat, lon, strength, spread] of metroCorridors) {
    const clusterCount = strength > 0.7 ? 5 : 3;
    for (let c = 0; c < clusterCount; c++) {
      const jitLat = lat + (c === 0 ? 0 : (cityRand() - 0.5) * spread * 2.2);
      const jitLon = lon + (c === 0 ? 0 : (cityRand() - 0.5) * spread * 2.6);
      const p = latLonToVec3(jitLat, jitLon, GLOBE_RADIUS + 0.023);
      cityPositions.push(p.x, p.y, p.z);
      const bri = strength * (c === 0 ? 1.0 : 0.48 + cityRand() * 0.36);
      cityCol.setRGB(1.0 * bri, 0.78 * bri, 0.36 * bri);
      cityColors.push(cityCol.r, cityCol.g, cityCol.b);
    }
  }
  const cityLightsGeo = new THREE.BufferGeometry();
  cityLightsGeo.setAttribute('position', new THREE.Float32BufferAttribute(cityPositions, 3));
  cityLightsGeo.setAttribute('color', new THREE.Float32BufferAttribute(cityColors, 3));
  const cityLightsMat = new THREE.PointsMaterial({
    color: '#ffffff',
    vertexColors: true,
    size: 0.2,
    map: getSoftTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cityLights = new THREE.Points(cityLightsGeo, cityLightsMat);
  cityLights.name = 'globe-city-lights';
  cityLights.renderOrder = 2;
  group.add(cityLights);

  // Tighter glow atmosphere rim weighted toward the sunward crescent.
  const atmosphereMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uGlow: { value: new THREE.Vector3(0.28, 0.55, 0.95) },
      uNight: { value: 0 },
      uSunDir: sunDirUniform,
    },
    vertexShader:
      'varying vec3 N,V,W;void main(){N=normalize(normalMatrix*normal);W=normalize((modelMatrix*vec4(position,0.)).xyz);vec4 p=modelViewMatrix*vec4(position,1.);V=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader:
      'uniform vec3 uGlow;uniform float uNight;uniform vec3 uSunDir;varying vec3 N,V,W;void main(){float a=1.-abs(dot(normalize(N),normalize(V)));float f=a*a*a*a;float sunRim=.42+.58*smoothstep(-.28,.75,dot(normalize(W),normalize(uSunDir)));float limbWeight=mix(sunRim,.85,uNight*.7);gl_FragColor=vec4(uGlow,f*(.55+.3*uNight)*limbWeight);}',
  });
  atmosphereMat.userData.citylitCompat = 'globeAtmosphere';
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(
      GLOBE_RADIUS * 1.045,
      Math.max(20, Math.round(40 * detail)),
      Math.max(14, Math.round(28 * detail))
    ),
    atmosphereMat
  );
  group.add(atmosphere);

  // Deterministic spectral starfield backdrop
  const starPalette = [
    new THREE.Color('#cfe2ff'),
    new THREE.Color('#f7f4ec'),
    new THREE.Color('#ffd49e'),
    new THREE.Color('#9bc0f5'),
  ];
  const buildStarFieldAttrs = (count: number) => {
    const rand = mulberry32(0x5a17c1);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = rand() * 6.283;
      const z = rand() * 2 - 1;
      const r = Math.sqrt(1 - z * z);
      const dist = 35 + rand() * 11;
      positions[i * 3] = r * Math.cos(a) * dist;
      positions[i * 3 + 1] = z * dist;
      positions[i * 3 + 2] = r * Math.sin(a) * dist;

      const tint = starPalette[Math.floor(rand() * starPalette.length)];
      const lum = 0.45 + 0.55 * Math.pow(rand(), 0.7);
      colors[i * 3] = tint.r * lum;
      colors[i * 3 + 1] = tint.g * lum;
      colors[i * 3 + 2] = tint.b * lum;
    }
    return { positions, colors };
  };
  const starCountFor = (d: number) => Math.max(180, Math.round(620 * d));
  const initialStars = buildStarFieldAttrs(starCountFor(detail));
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(initialStars.positions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(initialStars.colors, 3));
  const starField = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      color: '#ffffff',
      vertexColors: true,
      size: 0.16,
      map: getSoftTexture(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  group.add(starField);

  // Anything whose opacity is dimmed when a single province is selected.
  const dimmable: { mat: DimMaterial; base: number; provinceIndex: number }[] = [];
  const track = (mat: DimMaterial, provinceIndex: number) => {
    dimmable.push({ mat, base: mat.opacity, provinceIndex });
  };

  // Dot-matrix landmass generator. Sources are kept so a quality change can
  // rebuild the point clouds without recreating materials or group children.
  type DotParams = {
    poly: readonly number[];
    step: number;
    radius: number;
    exclude?: readonly (readonly number[])[];
  };
  const dotSources: { params: DotParams; points: THREE.Points }[] = [];

  const buildDotPositions = (params: DotParams, scale: number): number[] => {
    const { poly, step, radius, exclude } = params;
    let x0 = 999;
    let x1 = -999;
    let y0 = 999;
    let y1 = -999;
    for (let i = 0; i < poly.length; i += 2) {
      x0 = Math.min(x0, poly[i]);
      x1 = Math.max(x1, poly[i]);
      y0 = Math.min(y0, poly[i + 1]);
      y1 = Math.max(y1, poly[i + 1]);
    }
    const pts: number[] = [];
    const s = step * scale;
    for (let y = y0; y <= y1; y += s) {
      for (let x = x0; x <= x1; x += s) {
        if (pointInPoly(x, y, poly) && (!exclude || !exclude.some((ex) => pointInPoly(x, y, ex)))) {
          const p = latLonToVec3(y, x, radius);
          pts.push(p.x, p.y, p.z);
        }
      }
    }
    return pts;
  };

  const addPolyDots = (
    poly: readonly number[],
    step: number,
    color: string,
    size: number,
    opacity: number,
    radius = GLOBE_RADIUS + 0.015,
    exclude?: readonly (readonly number[])[],
    additive = false,
    provinceIndex = -1
  ): THREE.Points => {
    const mat = new THREE.PointsMaterial({
      color,
      size,
      map: getSoftTexture(),
      transparent: true,
      opacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const params: DotParams = { poly, step, radius, exclude };
    const points = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(buildDotPositions(params, stepScale), 3)
      ),
      mat
    );
    dotSources.push({ params, points });
    track(mat, provinceIndex);
    group.add(points);
    return points;
  };

  AFRICA_POLYS.forEach((poly) => addPolyDots(poly, 0.85, '#4a6c9c', 0.075, 0.62));
  NEIGHBOR_POLYS.forEach((poly) => addPolyDots(poly, 0.45, '#5f83b2', 0.055, 0.7));
  ENCLAVE_POLYS.forEach((poly) =>
    addPolyDots(poly, 0.16, '#0d1422', 0.05, 0.98, GLOBE_RADIUS + 0.021)
  );
  const provinceDots = GLOBE_PROVINCES.map((pv, i) =>
    addPolyDots(pv.poly, 0.18, pv.color, 0.052, 1, GLOBE_RADIUS + 0.02, ENCLAVE_POLYS, true, i)
  );
  const provinceDotMats = provinceDots.map((dots, i) => ({
    mat: dots.material as THREE.PointsMaterial,
    baseColor: new THREE.Color(GLOBE_PROVINCES[i].color),
  }));

  const addPolyBorder = (
    poly: readonly number[],
    color: string,
    opacity: number,
    radius = GLOBE_RADIUS + 0.018,
    provinceIndex = -1
  ): THREE.Line => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < poly.length; i += 2) {
      pts.push(latLonToVec3(poly[i + 1], poly[i], radius));
    }
    if (pts.length) pts.push(pts[0].clone());
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
    track(mat, provinceIndex);
    group.add(line);
    return line;
  };

  // Lat/lon grid lines
  const gridVerts: number[] = [];
  for (let lat = -80; lat <= 80; lat += 20) {
    for (let lon = -180; lon < 180; lon += 10) {
      const a = latLonToVec3(lat, lon, GLOBE_RADIUS + 0.005);
      const b = latLonToVec3(lat, lon + 10, GLOBE_RADIUS + 0.005);
      gridVerts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  for (let lon = -180; lon < 180; lon += 20) {
    for (let lat = -80; lat < 80; lat += 10) {
      const a = latLonToVec3(lat, lon, GLOBE_RADIUS + 0.005);
      const b = latLonToVec3(lat + 10, lon, GLOBE_RADIUS + 0.005);
      gridVerts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  group.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(gridVerts, 3)
      ),
      new THREE.LineBasicMaterial({ color: '#1a2740', transparent: true, opacity: 0.45 })
    )
  );

  // Subtle Tropic of Capricorn (-23.44°) reference arc across Southern Africa
  const tropicVerts: number[] = [];
  for (let lon = 8; lon < 40; lon += 2) {
    if ((Math.floor(lon) / 2) % 2 === 1) continue;
    const a = latLonToVec3(-23.44, lon, GLOBE_RADIUS + 0.013);
    const b = latLonToVec3(-23.44, lon + 2, GLOBE_RADIUS + 0.013);
    tropicVerts.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
  group.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(tropicVerts, 3)
      ),
      new THREE.LineBasicMaterial({ color: '#7ea8d8', transparent: true, opacity: 0.34 })
    )
  );

  AFRICA_POLYS.forEach((poly) => addPolyBorder(poly, '#3d5885', 0.6, GLOBE_RADIUS + 0.015));
  NEIGHBOR_POLYS.forEach((poly) => addPolyBorder(poly, '#2f4568', 0.45, GLOBE_RADIUS + 0.016));
  GLOBE_PROVINCES.forEach((pv, i) =>
    addPolyBorder(pv.poly, '#f0bc58', 0.72, GLOBE_RADIUS + 0.025, i)
  );
  ENCLAVE_POLYS.forEach((poly) => addPolyBorder(poly, '#d99a3e', 0.85, GLOBE_RADIUS + 0.028));

  // Canvas sprite text labels
  const labelSprites: THREE.Sprite[] = [];
  const labelTextures: THREE.Texture[] = [];
  const addLabel = (
    text: string,
    lat: number,
    lon: number,
    color: string,
    scale: number,
    fontSize: number
  ) => {
    const canvas = document.createElement('canvas');
    const font = `600 ${fontSize}px system-ui, sans-serif`;
    const probe = document.createElement('canvas').getContext('2d');
    let textWidth = 512;
    if (probe) {
      probe.font = font;
      textWidth = Math.ceil(probe.measureText(text).width) + 24;
    }
    canvas.width = textWidth;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(7,10,16,.92)';
      ctx.lineWidth = 7;
      ctx.strokeText(text, textWidth / 2, 64);
      ctx.fillStyle = color;
      ctx.fillText(text, textWidth / 2, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);
    labelTextures.push(texture);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        opacity: 0.95,
      })
    );
    sprite.position.copy(latLonToVec3(lat, lon, GLOBE_RADIUS + 0.09));
    sprite.scale.set((scale * textWidth) / 512, scale / 4, 1);
    sprite.userData.base = { x: (scale * textWidth) / 512, y: scale / 4 };
    sprite.userData.label = text;
    labelSprites.push(sprite);
    group.add(sprite);
    return sprite;
  };

  // Sprites are sized in world units, so both a short viewport and a distant
  // camera shrink them. Scale towards a roughly constant on-screen size.
  let labelDistanceScale = 1;
  const fitLabels = () => {
    const short = window.innerHeight < 640;
    const viewportK = Math.min(1.95, Math.max(1, 840 / Math.max(320, window.innerHeight)));
    const k = viewportK * labelDistanceScale;
    labelSprites.forEach((s) => {
      const base = s.userData.base as { x: number; y: number };
      const name = s.userData.label as string;
      // The enclave labels sit inside South Africa and collide with the
      // province labels once the map gets small, so drop them on short screens.
      s.visible = !(short && (name === 'Lesotho' || name === 'Eswatini'));
      s.scale.set(base.x * k, base.y * k, 1);
    });
  };

  GLOBE_PROVINCES.forEach((pv) =>
    addLabel(pv.name.toUpperCase(), pv.lat, pv.lon, '#ffe8ba', 0.5, 26)
  );
  GLOBE_NEIGHBOR_LABELS.forEach(([name, lon, lat]) => {
    const sp = addLabel(name, lat, lon, name.includes('Ocean') ? '#7da6d8' : '#b7cbe8', 0.78, 32);
    sp.userData.isNeighbor = true;
  });
  fitLabels();

  // Multi-part damped landmark pins (faceted crystal orb + tapered stem + brass ferrule + halo)
  const visitTintColor = new THREE.Color('#7dffb0');
  const zAxis = new THREE.Vector3(0, 0, 1);
  const pinNormalTmp = new THREE.Vector3();
  const pinGeo = new THREE.OctahedronGeometry(0.025, 1);
  const pinHaloGeo = new THREE.RingGeometry(0.028, 0.045, 22);
  const pinStemGeo = new THREE.CylinderGeometry(0.0045, 0.0055, 0.036, 7);
  pinStemGeo.rotateX(Math.PI / 2);
  const pinFerruleGeo = new THREE.CylinderGeometry(0.009, 0.013, 0.01, 8);
  pinFerruleGeo.rotateX(Math.PI / 2);
  const pinFerruleMat = new THREE.MeshBasicMaterial({
    color: '#e8c474',
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const pinSuppressed: boolean[] = new Array(LANDMARKS.length).fill(false);
  const pinScales = new Float32Array(LANDMARKS.length).fill(1);
  const pinHalos: THREE.Mesh[] = [];
  const pinStems: THREE.Mesh[] = [];
  const pins: THREE.Mesh[] = LANDMARKS.map((lm, i) => {
    const pin = new THREE.Mesh(
      pinGeo,
      new THREE.MeshBasicMaterial({ color: '#ffcf6a', transparent: true, opacity: 1 })
    );
    const pos = latLonToVec3(lm.coords[0], lm.coords[1], GLOBE_RADIUS + 0.056);
    pin.position.copy(pos);
    pin.userData = { i, p: i * 0.7 };
    group.add(pin);

    pinNormalTmp.copy(pos).normalize();

    const halo = new THREE.Mesh(
      pinHaloGeo,
      new THREE.MeshBasicMaterial({
        color: '#ffcf6a',
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    halo.position.copy(pinNormalTmp).multiplyScalar(GLOBE_RADIUS + 0.024);
    halo.quaternion.setFromUnitVectors(zAxis, pinNormalTmp);
    group.add(halo);
    pinHalos.push(halo);

    const ferrule = new THREE.Mesh(pinFerruleGeo, pinFerruleMat);
    ferrule.position.copy(pinNormalTmp).multiplyScalar(GLOBE_RADIUS + 0.022);
    ferrule.quaternion.setFromUnitVectors(zAxis, pinNormalTmp);
    group.add(ferrule);

    const stem = new THREE.Mesh(
      pinStemGeo,
      new THREE.MeshBasicMaterial({
        color: '#e8c474',
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      })
    );
    stem.position.copy(pinNormalTmp).multiplyScalar(GLOBE_RADIUS + 0.036);
    stem.quaternion.setFromUnitVectors(zAxis, pinNormalTmp);
    group.add(stem);
    pinStems.push(stem);

    return pin;
  });

  const refreshPinColors = (visited: Set<number>) => {
    for (let idx = 0; idx < pins.length; idx++) {
      const hex = visited.has(idx) ? '#7dffb0' : '#ffcf6a';
      (pins[idx].material as THREE.MeshBasicMaterial).color.set(hex);
      (pinHalos[idx].material as THREE.MeshBasicMaterial).color.set(hex);
      (pinStems[idx].material as THREE.MeshBasicMaterial).color.set(
        visited.has(idx) ? '#55d88a' : '#e8c474'
      );
    }
    // Tint each province towards green in proportion to how many of its
    // landmarks have been visited — a subtle completion heat-map on the globe.
    for (let i = 0; i < provinceDotMats.length; i++) {
      const { mat, baseColor } = provinceDotMats[i];
      const ratio = provinceVisitRatio(GLOBE_PROVINCES[i].name, LANDMARKS, visited);
      mat.color.copy(baseColor).lerp(visitTintColor, ratio * 0.5);
    }
  };

  const routeGroup = new THREE.Group();
  group.add(routeGroup);
  const routeTubes: Array<{ mat: THREE.MeshBasicMaterial; phase: number }> = [];
  const routeBeads: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    curve: THREE.CatmullRomCurve3;
    phase: number;
  }> = [];
  const routeRings: THREE.Mesh[] = [];
  const routeHaloRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }> =
    [];
  const routeBeadPos = new THREE.Vector3();

  const clearRouteVisuals = () => {
    routeTubes.length = 0;
    routeBeads.length = 0;
    routeRings.length = 0;
    routeHaloRings.length = 0;
    while (routeGroup.children.length > 0) {
      const child = routeGroup.children[0];
      routeGroup.remove(child);
      if (child instanceof THREE.Line || child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }
  };

  const setActiveRoute = (stopIndices: readonly number[] | null, colorHex = '#e8b04a') => {
    clearRouteVisuals();
    if (!stopIndices || stopIndices.length < 2) return;
    const baseCol = new THREE.Color(colorHex);
    const arcUp = new THREE.Vector3();

    for (let i = 0; i < stopIndices.length; i++) {
      const lm = LANDMARKS[stopIndices[i]];
      if (!lm) continue;
      const surface = latLonToVec3(lm.coords[0], lm.coords[1], GLOBE_RADIUS + 0.032);
      const ringGeo = new THREE.RingGeometry(0.068, 0.095, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: baseCol,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(surface);
      arcUp.copy(surface).normalize();
      ring.quaternion.setFromUnitVectors(zAxis, arcUp);
      ring.userData.phase = i * 0.55;
      routeGroup.add(ring);
      routeRings.push(ring);

      const haloGeo = new THREE.RingGeometry(0.105, 0.122, 24);
      const haloMat = new THREE.MeshBasicMaterial({
        color: baseCol,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const haloRing = new THREE.Mesh(haloGeo, haloMat);
      haloRing.position.copy(surface);
      haloRing.quaternion.copy(ring.quaternion);
      routeGroup.add(haloRing);
      routeHaloRings.push({ mesh: haloRing, mat: haloMat, phase: i * 0.45 });

      if (i > 0) {
        const prevLm = LANDMARKS[stopIndices[i - 1]];
        if (!prevLm) continue;
        const pA = latLonToVec3(prevLm.coords[0], prevLm.coords[1], 1).normalize();
        const pB = latLonToVec3(lm.coords[0], lm.coords[1], 1).normalize();
        const arcSteps = 28;
        const pts: THREE.Vector3[] = [];
        const arcSpan = pA.angleTo(pB);
        const arcLift = THREE.MathUtils.clamp(arcSpan * 1.4, 0.09, 0.34);
        for (let s = 0; s <= arcSteps; s++) {
          const t = s / arcSteps;
          const dir = slerpDirectionInto(pA, pB, t, new THREE.Vector3());
          const elev = GLOBE_RADIUS + 0.04 + Math.sin(t * Math.PI) * arcLift;
          pts.push(dir.multiplyScalar(elev));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.011, 6, false);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: baseCol,
          transparent: true,
          opacity: 0.82,
          depthWrite: false,
        });
        const tube = new THREE.Mesh(tubeGeo, tubeMat);
        routeGroup.add(tube);
        routeTubes.push({ mat: tubeMat, phase: i * 0.6 });

        const beadGeo = new THREE.SphereGeometry(0.025, 10, 8);
        const beadMat = new THREE.MeshBasicMaterial({
          color: '#fff6dc',
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
        });
        const bead = new THREE.Mesh(beadGeo, beadMat);
        bead.position.copy(pts[0]);
        routeGroup.add(bead);
        routeBeads.push({ mesh: bead, mat: beadMat, curve, phase: (i - 1) * 0.28 });
      }
    }
  };

  // 3D Storm Fronts overlay synced with South African radar echoes
  const stormGroup = new THREE.Group();
  stormGroup.visible = false;
  group.add(stormGroup);
  interface StormNode {
    cellGroup: THREE.Group;
    puff: THREE.Mesh;
    plumeMat: THREE.MeshBasicMaterial;
    puffMat: THREE.MeshBasicMaterial;
    flashMesh: THREE.Mesh;
    flashMat: THREE.MeshBasicMaterial;
    phase: number;
    isStorm: boolean;
  }
  const stormNodes: StormNode[] = [];
  const stormPuffGeo = new THREE.SphereGeometry(0.11, 10, 8);
  const stormPlumeGeo = new THREE.CylinderGeometry(0.06, 0.14, 0.16, 12, 1, true);
  stormPlumeGeo.rotateX(Math.PI / 2);
  const stormFlashGeo = new THREE.RingGeometry(0.05, 0.095, 16);

  const clearStormVisuals = () => {
    stormNodes.length = 0;
    while (stormGroup.children.length > 0) {
      const child = stormGroup.children[0];
      stormGroup.remove(child);
    }
  };

  const setStormFrontsVisible = (visible: boolean) => {
    stormGroup.visible = visible;
  };

  const updateStormRadar = (cells: readonly RadarEchoCell[]) => {
    clearStormVisuals();
    const cellUp = new THREE.Vector3();
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.mmPerHour < 0.15 && c.cloudCover < 65) continue;
      const intensity = THREE.MathUtils.clamp(c.mmPerHour / 10, 0.15, 1.3);
      const isStorm = c.band === 'storm' || c.band === 'heavy';
      const cellGroup = new THREE.Group();
      const surfPos = latLonToVec3(c.lat, c.lon, GLOBE_RADIUS + 0.11);
      cellUp.copy(surfPos).normalize();
      cellGroup.position.copy(surfPos);
      cellGroup.quaternion.setFromUnitVectors(zAxis, cellUp);

      const puffMat = new THREE.MeshBasicMaterial({
        color: isStorm ? '#9db4d8' : '#dde8f5',
        transparent: true,
        opacity: c.mmPerHour >= 0.2 ? 0.58 : 0.34,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(stormPuffGeo, puffMat);
      puff.scale.set(0.8 + intensity * 1.15, 0.72 + intensity * 0.9, 0.42 + intensity * 0.35);
      puff.position.z = 0.05;
      cellGroup.add(puff);

      const plumeMat = new THREE.MeshBasicMaterial({
        color: c.color,
        transparent: true,
        opacity: c.mmPerHour >= 0.2 ? 0.46 : 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const plume = new THREE.Mesh(stormPlumeGeo, plumeMat);
      plume.scale.set(0.8 + intensity * 0.85, 0.8 + intensity * 0.85, 0.9);
      plume.position.z = -0.02;
      cellGroup.add(plume);

      const flashMat = new THREE.MeshBasicMaterial({
        color: '#ffe28a',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const flashMesh = new THREE.Mesh(stormFlashGeo, flashMat);
      flashMesh.position.z = -0.05;
      flashMesh.scale.setScalar(0.9 + intensity * 0.65);
      cellGroup.add(flashMesh);

      stormGroup.add(cellGroup);
      stormNodes.push({
        cellGroup,
        puff,
        plumeMat,
        puffMat,
        flashMesh,
        flashMat,
        phase: i * 1.37,
        isStorm,
      });
    }
  };

  // Scenic flythrough beacon
  const flyBeaconMat = new THREE.MeshBasicMaterial({
    color: '#fff4c8',
    transparent: true,
    opacity: 0.95,
  });
  const flyBeaconRingMat = new THREE.MeshBasicMaterial({
    color: '#38d399',
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const flyBeaconGroup = new THREE.Group();
  flyBeaconGroup.visible = false;
  flyBeaconGroup.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), flyBeaconMat),
    new THREE.Mesh(new THREE.RingGeometry(0.075, 0.11, 24), flyBeaconRingMat)
  );
  group.add(flyBeaconGroup);

  const setActiveProvince = (provinceName: string) => {
    const idx =
      provinceName === 'All' ? -1 : GLOBE_PROVINCES.findIndex((p) => p.name === provinceName);
    dimmable.forEach((entry) => {
      if (idx === -1) {
        entry.mat.opacity = entry.base;
      } else if (entry.provinceIndex === idx) {
        entry.mat.opacity = Math.min(1, entry.base * 1.35);
      } else {
        entry.mat.opacity = entry.base * (entry.provinceIndex >= 0 ? 0.16 : 0.4);
      }
    });
  };

  const flyFrom = new THREE.Vector3();
  const flyFromDir = new THREE.Vector3();
  const flyToDir = new THREE.Vector3();
  const flyDirOut = new THREE.Vector3();
  const flyPrevPos = new THREE.Vector3();
  const flyLiveVel = new THREE.Vector3();
  const flyHandoffVel = new THREE.Vector3();
  let flyGoal: THREE.Vector3 | null = null;
  let flyFromRadius = DEFAULT_ZOOM;
  let flyToRadius = DEFAULT_ZOOM;
  let flyAngle = 0;
  let flyT = 0;
  let flyDuration = 0.9;
  let appliedFov = BASE_FOV;
  let hasFlyPrevPos = false;
  let zoomTarget: number | null = null;
  let hoveredPinIdx: number | null = null;
  let reveal = 0;
  let idleTime = 0;

  let flythroughStops: readonly number[] = [];
  let flythroughActive = false;
  let flythroughPlaying = false;
  let flythroughProgress = 0;
  let flythroughActiveStop = 0;
  let flythroughDistKm = 0;
  let flythroughTotalKm = 0;
  let flythroughElevM = 0;
  const flyCamGoalTmp = new THREE.Vector3();

  const applyFlythroughPose = (snap: boolean) => {
    if (flythroughStops.length === 0) return;
    const sample = sampleRouteFlythrough(flythroughStops, flythroughProgress);
    flythroughActiveStop = sample.activeStopIndex;
    flythroughDistKm = sample.distanceKm;
    flythroughTotalKm = sample.totalKm;
    flythroughElevM = sample.elevationM;

    const beaconPos = latLonToVec3(sample.lat, sample.lon, GLOBE_RADIUS + 0.065);
    flyBeaconGroup.position.copy(beaconPos);
    flyBeaconGroup.quaternion.setFromUnitVectors(zAxis, beaconPos.clone().normalize());

    const altZoom = THREE.MathUtils.clamp(6.85 + (sample.elevationM / 3000) * 0.55, 6.7, 7.6);
    flyCamGoalTmp.copy(latLonToVec3(sample.lat, sample.lon, altZoom));
    if (snap) {
      camera.position.copy(flyCamGoalTmp);
    } else {
      camera.position.lerp(flyCamGoalTmp, 0.14);
    }
  };

  const startRouteFlythrough = (stopIndices: readonly number[]) => {
    if (stopIndices.length < 2) return;
    flyGoal = null;
    zoomTarget = null;
    flythroughStops = stopIndices;
    flythroughActive = true;
    flythroughPlaying = true;
    flythroughProgress = 0;
    flyBeaconGroup.visible = true;
    applyFlythroughPose(false);
  };

  const setRouteFlythroughPlaying = (playing: boolean) => {
    if (!flythroughActive) return;
    flythroughPlaying = playing;
  };

  const seekRouteFlythrough = (progress01: number) => {
    if (!flythroughActive) return;
    flythroughProgress = THREE.MathUtils.clamp(progress01, 0, 1);
    applyFlythroughPose(true);
  };

  const stopRouteFlythrough = () => {
    flythroughActive = false;
    flythroughPlaying = false;
    flyBeaconGroup.visible = false;
  };

  const getRouteFlythroughState = () => ({
    active: flythroughActive,
    playing: flythroughPlaying,
    progress01: flythroughProgress,
    activeStopIndex: flythroughActiveStop,
    distanceKm: flythroughDistKm,
    totalKm: flythroughTotalKm,
    elevationM: flythroughElevM,
  });

  const setFlightFov = (fov: number) => {
    if (Math.abs(fov - appliedFov) > 1e-3) {
      appliedFov = fov;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  };

  const resetFlightVectors = () => {
    flyGoal = null;
    flyHandoffVel.set(0, 0, 0);
    flyLiveVel.set(0, 0, 0);
    hasFlyPrevPos = false;
    setFlightFov(BASE_FOV);
  };

  const cancelFly = () => {
    resetFlightVectors();
    stopRouteFlythrough();
    zoomTarget = null;
    idleTime = 0;
  };

  const flyTo = (lat: number, lon: number, zoom = 7.4) => {
    const targetRadius = clampZoom(zoom);
    const goal = latLonToVec3(lat, lon, targetRadius);
    if (flyGoal) {
      flyHandoffVel.copy(flyLiveVel).clampLength(0, 6);
    } else {
      flyHandoffVel.set(0, 0, 0);
    }
    flyFrom.copy(camera.position);
    flyFromRadius = clampZoom(flyFrom.length());
    flyToRadius = targetRadius;
    flyFromDir.copy(flyFrom).normalize();
    flyToDir.copy(goal).normalize();
    flyAngle = flyFromDir.angleTo(flyToDir);
    flyGoal = goal;
    flyT = 0;
    flyDuration = computeGlobeFlightDuration(flyAngle, flyFromRadius, flyToRadius);
    flyPrevPos.copy(camera.position);
    hasFlyPrevPos = true;
    zoomTarget = null;
    idleTime = 0;
  };

  const flyToLandmark = (landmarkIndex: number, zoom = LANDMARK_ZOOM) => {
    const lm = LANDMARKS[landmarkIndex];
    if (!lm) return;
    flyTo(lm.coords[0], lm.coords[1], zoom);
  };

  const flyToProvince = (provinceName: string) => {
    setActiveProvince(provinceName);
    const pv = GLOBE_PROVINCES.find((p) => p.name === provinceName);
    if (pv) {
      flyTo(pv.lat, pv.lon, PROVINCE_ZOOM);
    } else {
      flyTo(DEFAULT_LAT, DEFAULT_LON, OVERVIEW_ZOOM);
    }
  };

  const resetView = () => {
    setActiveProvince('All');
    flyTo(DEFAULT_LAT, DEFAULT_LON, DEFAULT_ZOOM);
  };

  const open = (visited: Set<number>, province = 'All') => {
    controller.isOpen = true;
    group.visible = true;
    reveal = 0;
    group.scale.setScalar(0.94);
    idleTime = 0;
    hoveredPinIdx = null;
    resetFlightVectors();
    refreshPinColors(visited);
    setActiveProvince(province);
    flyTo(-28.9, 24.8, OVERVIEW_ZOOM);
  };

  const close = () => {
    controller.isOpen = false;
    reveal = 0;
    group.visible = false;
    group.scale.setScalar(0.94);
    hoveredPinIdx = null;
    cancelFly();
  };

  const update = (
    dt: number,
    elapsed: number,
    motionScale: number,
    keyLight?: THREE.DirectionalLight,
    nightWeight = 0
  ) => {
    // Smooth reveal instead of a hard visibility toggle.
    const target = controller.isOpen ? 1 : 0;
    if (reveal !== target) {
      const step = motionScale === 0 ? 1 : dt / 0.42;
      reveal = THREE.MathUtils.clamp(reveal + Math.sign(target - reveal) * step, 0, 1);
    }
    group.scale.setScalar(0.94 + 0.06 * smootherstep(reveal));
    if (!controller.isOpen && reveal === 0) return;

    if (flythroughActive) {
      if (flythroughPlaying && motionScale > 0) {
        flythroughProgress += (Math.max(0, dt) / 22) * motionScale;
        if (flythroughProgress >= 1) {
          flythroughProgress = 1;
          flythroughPlaying = false;
        }
      }
      applyFlythroughPose(motionScale === 0);
      flyBeaconGroup.children[1].scale.setScalar(1 + 0.18 * Math.sin(elapsed * 4.5));
      idleTime = 0;
    } else if (flyGoal) {
      if (motionScale === 0) {
        camera.position.copy(flyGoal);
        resetFlightVectors();
      } else {
        const safeDt = Math.max(0, dt);
        flyT = Math.min(1, flyT + safeDt / flyDuration);
        const sample = evaluateGlobeFlight(
          flyFromRadius,
          flyToRadius,
          flyAngle,
          controls.minDistance,
          controls.maxDistance,
          flyT
        );
        slerpDirectionInto(flyFromDir, flyToDir, sample.panProgress, flyDirOut);
        camera.position.copy(flyDirOut).multiplyScalar(sample.radius);

        // Preserve velocity continuity across interrupted flights with cubic-decay C¹ Hermite blend.
        if (flyHandoffVel.lengthSq() > 1e-6) {
          const oneMinusT = 1 - flyT;
          const handoffWeight = flyDuration * flyT * oneMinusT * oneMinusT * oneMinusT;
          camera.position.addScaledVector(flyHandoffVel, handoffWeight);
          camera.position.setLength(clampZoom(camera.position.length()));
        }

        if (safeDt > 1e-4 && hasFlyPrevPos) {
          flyLiveVel.subVectors(camera.position, flyPrevPos).divideScalar(safeDt);
        }
        flyPrevPos.copy(camera.position);
        hasFlyPrevPos = true;

        setFlightFov(BASE_FOV + sample.fovOffsetDeg);
        if (flyT >= 1) {
          camera.position.copy(flyGoal);
          resetFlightVectors();
        }
      }
      idleTime = 0;
    } else if (zoomTarget !== null) {
      setFlightFov(BASE_FOV);
      const len = camera.position.length();
      if (Math.abs(len - zoomTarget) < 0.004 || motionScale === 0) {
        camera.position.setLength(zoomTarget);
        zoomTarget = null;
      } else {
        const k = 1 - Math.exp(-Math.max(0, dt) * 8.5);
        camera.position.setLength(THREE.MathUtils.lerp(len, zoomTarget, k));
      }
      idleTime = 0;
    } else {
      setFlightFov(BASE_FOV);
      idleTime += dt;
      // A barely-there idle drift keeps the globe feeling alive. It never runs
      // with reduced motion and stops as soon as the user interacts.
      if (motionScale > 0 && idleTime > 4.5 && camera.position.length() > 8.5) {
        camera.position.applyAxisAngle(UP, dt * 0.01);
      }
    }

    // Screen size of a world-space sprite is inversely proportional to camera
    // distance; compensate so labels stay legible at the overview zoom and
    // don't balloon when flying in to a province.
    const distanceK = THREE.MathUtils.clamp(camera.position.length() / 9.7, 0.62, 1.55);
    if (Math.abs(distanceK - labelDistanceScale) > 0.004) {
      labelDistanceScale = distanceK;
      fitLabels();
    }

    declutterPins();
    const safeDtPins = Math.max(0, dt);
    for (let idx = 0; idx < pins.length; idx++) {
      const pin = pins[idx];
      const halo = pinHalos[idx];
      const stem = pinStems[idx];
      const hovered = hoveredPinIdx === idx;
      const suppressed = pinSuppressed[idx] && !hovered;
      const targetScale = hovered ? 1.45 : suppressed ? 0.62 : 1;
      const s =
        motionScale === 0
          ? targetScale
          : THREE.MathUtils.damp(pinScales[idx], targetScale, 12, safeDtPins);
      pinScales[idx] = s;
      pin.scale.setScalar(s);
      (pin.material as THREE.MeshBasicMaterial).opacity = suppressed ? 0.48 : 1;
      const haloScale = hovered
        ? 1.42 + 0.14 * Math.sin(elapsed * 4.2) * motionScale
        : suppressed
          ? 0.65
          : 1;
      halo.scale.setScalar(haloScale);
      (halo.material as THREE.MeshBasicMaterial).opacity = hovered
        ? 0.88
        : suppressed
          ? 0.16
          : 0.42;
      (stem.material as THREE.MeshBasicMaterial).opacity = hovered ? 0.92 : suppressed ? 0.25 : 0.6;
    }

    // Fade distant neighbor/ocean labels slightly when zoomed close to a province
    const neighborOpacity = THREE.MathUtils.clamp(
      (camera.position.length() - 6.8) / 2.2,
      0.28,
      0.95
    );
    for (let i = 0; i < labelSprites.length; i++) {
      const sp = labelSprites[i];
      if (sp.userData.isNeighbor) {
        sp.material.opacity = neighborOpacity;
      }
    }

    // Animate active route tubes, traveling pulse beads, and stop rings
    for (let i = 0; i < routeTubes.length; i++) {
      routeTubes[i].mat.opacity =
        0.74 + 0.12 * Math.sin(elapsed * 2.2 + routeTubes[i].phase) * motionScale;
    }
    for (let i = 0; i < routeBeads.length; i++) {
      const b = routeBeads[i];
      const t = motionScale === 0 ? 0.5 : (((elapsed * 0.42 + b.phase) % 1) + 1) % 1;
      b.curve.getPointAt(t, routeBeadPos);
      b.mesh.position.copy(routeBeadPos);
      b.mat.opacity = Math.sin(t * Math.PI) * 0.95;
    }
    for (let i = 0; i < routeRings.length; i++) {
      const ring = routeRings[i];
      const phase = (ring.userData.phase as number) || 0;
      const pulse = 1 + 0.14 * Math.sin(elapsed * 2.8 + phase) * motionScale;
      ring.scale.setScalar(pulse);
    }
    for (let i = 0; i < routeHaloRings.length; i++) {
      const h = routeHaloRings[i];
      const cycle = motionScale === 0 ? 0.35 : (((elapsed * 0.65 + h.phase) % 1) + 1) % 1;
      h.mesh.scale.setScalar(0.95 + cycle * 0.72);
      h.mat.opacity = (1 - cycle) * 0.62;
    }

    // Warm the globe's rim and ocean terminator with the key light's sun direction.
    if (keyLight && keyLight.position.lengthSq() > 1e-4) {
      sunDirUniform.value.copy(keyLight.position).normalize();
    }
    const sunAlt = keyLight ? THREE.MathUtils.clamp(keyLight.position.y / 34, -0.35, 0.9) : 0.5;
    const duskBlend = THREE.MathUtils.clamp(
      THREE.MathUtils.mapLinear(sunAlt, 0.1, -0.3, 0, 1),
      0,
      1
    );
    atmosphereMat.uniforms.uGlow.value.copy(globeDayRim).lerp(globeDuskRim, duskBlend);
    // Night reads as a deeper ocean with a brighter limb; without this the
    // globe looked identical at noon and at 22:00.
    const nightMix = THREE.MathUtils.clamp(nightWeight, 0, 1);
    atmosphereMat.uniforms.uNight.value = nightMix;
    oceanMat.uniforms.uNight.value = nightMix;
    cloudMat.uniforms.uNight.value = nightMix;
    cloudMat.uniforms.uTime.value = elapsed * motionScale;
    orbitalClouds.rotation.y = elapsed * 0.012 * motionScale;
    cityLightsMat.opacity = THREE.MathUtils.clamp(nightMix * 0.94 + duskBlend * 0.36, 0, 0.95);

    if (stormGroup.visible) {
      for (let i = 0; i < stormNodes.length; i++) {
        const sn = stormNodes[i];
        const drift = Math.sin(elapsed * 0.45 + sn.phase) * 0.018 * motionScale;
        sn.puff.position.x = drift;
        sn.puff.position.y = Math.cos(elapsed * 0.35 + sn.phase) * 0.014 * motionScale;
        if (sn.isStorm && motionScale > 0) {
          const strike = Math.pow(Math.max(0, Math.sin(elapsed * 3.7 + sn.phase * 4.3)), 18);
          sn.flashMat.opacity = strike * 0.92;
        } else {
          sn.flashMat.opacity = 0;
        }
      }
    }

    controls.update();
  };

  const raycaster = new THREE.Raycaster();
  const hoverVec = new THREE.Vector2();
  const worldPos = new THREE.Vector3();
  const ndc = new THREE.Vector3();
  const pxPerNdcX = () => window.innerWidth / 2;
  const pxPerNdcY = () => window.innerHeight / 2;
  const screenX = new Float32Array(pins.length);
  const screenY = new Float32Array(pins.length);
  const screenBehind = new Uint8Array(pins.length);

  /** De-emphasise pins that collapse onto each other at the current zoom. */
  const declutterPins = () => {
    const halfW = pxPerNdcX();
    const halfH = pxPerNdcY();
    const minDistSq = 20 * 20;
    for (let i = 0; i < pins.length; i++) {
      pins[i].getWorldPosition(worldPos);
      ndc.copy(worldPos).project(camera);
      screenX[i] = (ndc.x + 1) * halfW;
      screenY[i] = (1 - ndc.y) * halfH;
      screenBehind[i] = ndc.z > 1 ? 1 : 0;
    }
    pinSuppressed.fill(false);
    for (let i = 0; i < pins.length; i++) {
      if (screenBehind[i]) continue;
      const sx = screenX[i];
      const sy = screenY[i];
      for (let j = 0; j < i; j++) {
        if (screenBehind[j]) continue;
        const dx = sx - screenX[j];
        const dy = sy - screenY[j];
        if (dx * dx + dy * dy < minDistSq) {
          pinSuppressed[i] = true;
          break;
        }
      }
    }
  };

  /** True when the pin is on the camera-facing hemisphere (not hidden behind the sphere). */
  const isNearSide = (pin: THREE.Mesh): boolean => {
    pin.getWorldPosition(worldPos);
    return worldPos.dot(camera.position) > 0;
  };

  /** Raycast first, then fall back to a generous screen-space radius (touch friendly). */
  const pickPinAt = (ndcX: number, ndcY: number, radiusPx: number): number | null => {
    if (!controller.isOpen) return null;
    group.updateMatrixWorld();
    hoverVec.set(ndcX, ndcY);
    raycaster.setFromCamera(hoverVec, camera);
    for (const hit of raycaster.intersectObjects(pins, false)) {
      if (isNearSide(hit.object as THREE.Mesh)) {
        return (hit.object.userData.i as number) ?? null;
      }
    }

    let best: number | null = null;
    let bestDist = radiusPx;
    for (const pin of pins) {
      if (!isNearSide(pin)) continue;
      pin.getWorldPosition(worldPos);
      ndc.copy(worldPos).project(camera);
      if (ndc.z > 1) continue;
      const sx = (ndc.x + 1) * pxPerNdcX();
      const sy = (1 - ndc.y) * pxPerNdcY();
      const dx = sx - (ndcX + 1) * pxPerNdcX();
      const dy = sy - (1 - ndcY) * pxPerNdcY();
      const dist = Math.hypot(dx, dy);
      if (dist < bestDist) {
        bestDist = dist;
        best = pin.userData.i as number;
      }
    }
    return best;
  };

  const hoverPin = (ndcX: number, ndcY: number, radiusPx = 14): number | null => {
    if (!controller.isOpen) {
      hoveredPinIdx = null;
      return null;
    }
    hoveredPinIdx = pickPinAt(ndcX, ndcY, radiusPx);
    return hoveredPinIdx;
  };

  const clearHover = () => {
    hoveredPinIdx = null;
  };

  const pickPin = (ndcX: number, ndcY: number, radiusPx = 14): number | null =>
    pickPinAt(ndcX, ndcY, radiusPx);

  const zoomBy = (factor: number) => {
    if (!controller.isOpen) return;
    flyGoal = null;
    idleTime = 0;
    zoomTarget = clampZoom(camera.position.length() * factor);
  };

  const setAspect = (aspect: number) => {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    fitLabels();
  };

  let appliedQuality = qualityIndex;
  const setQuality = (index: QualityIndex) => {
    if (index === appliedQuality) return;
    appliedQuality = index;
    detail = detailFor(index);
    stepScale = 1 / detail;
    dotSources.forEach(({ params, points }) => {
      points.geometry.dispose();
      points.geometry = new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(buildDotPositions(params, stepScale), 3)
      );
    });
    starField.geometry.dispose();
    const rebuiltStars = buildStarFieldAttrs(starCountFor(detail));
    const rebuiltStarGeo = new THREE.BufferGeometry();
    rebuiltStarGeo.setAttribute('position', new THREE.BufferAttribute(rebuiltStars.positions, 3));
    rebuiltStarGeo.setAttribute('color', new THREE.BufferAttribute(rebuiltStars.colors, 3));
    starField.geometry = rebuiltStarGeo;
  };

  const dispose = () => {
    clearRouteVisuals();
    clearStormVisuals();
    stormPuffGeo.dispose();
    stormPlumeGeo.dispose();
    stormFlashGeo.dispose();
    controls.dispose();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    group.traverse((obj) => {
      // Sprite geometry is shared internally by Three.js — don't dispose it.
      if (!(obj as THREE.Sprite).isSprite) {
        const geo = (obj as THREE.Mesh).geometry;
        if (geo) geometries.add(geo);
      }
      const mat = (obj as THREE.Mesh).material;
      if (mat) {
        (Array.isArray(mat) ? mat : [mat]).forEach((m) => materials.add(m));
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    labelTextures.forEach((t) => t.dispose());
    group.parent?.remove(group);
  };

  const controller: GlobeController = {
    group,
    camera,
    controls,
    pins,
    isOpen: false,
    isTransitioning: () =>
      controller.isOpen && (reveal < 1 || flyGoal !== null || zoomTarget !== null),
    open,
    close,
    flyTo,
    flyToLandmark,
    flyToProvince,
    refreshPinColors,
    setActiveProvince,
    setActiveRoute,
    setStormFrontsVisible,
    updateStormRadar,
    startRouteFlythrough,
    setRouteFlythroughPlaying,
    seekRouteFlythrough,
    stopRouteFlythrough,
    getRouteFlythroughState,
    update,
    hoverPin,
    clearHover,
    pickPin,
    zoomBy,
    resetView,
    cancelFly,
    setAspect,
    setQuality,
    dispose,
  };

  return controller;
}
