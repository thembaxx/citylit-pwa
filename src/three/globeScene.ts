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

  // Ocean sphere with a gentle Fresnel limb so the disc reads as a lit globe.
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: { uNight: { value: 0 } },
    vertexShader:
      'varying vec3 N,V;void main(){N=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);V=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader:
      'uniform float uNight;varying vec3 N,V;void main(){float f=pow(1.-abs(dot(N,V)),2.2);vec3 base=vec3(.043,.063,.094);vec3 col=base+vec3(.018,.045,.085)*f;col*=1.0-uNight*.42;gl_FragColor=vec4(col,1.);}',
  });
  // Globe materials have no colour uniforms, so the WebGPU adapter cannot
  // infer a stand-in colour and would draw the ocean/limb flat white. Tag them
  // so webgpuCompat can rebuild the ocean disc and its rim glow in TSL.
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

  // Tighter glow atmosphere rim. The glow color is a uniform so the
  // sunset/dawn tint can sweep it during the day (see update()).
  const atmosphereMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uGlow: { value: new THREE.Vector3(0.28, 0.55, 0.95) },
      uNight: { value: 0 },
    },
    vertexShader:
      'varying vec3 N,V;void main(){N=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);V=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader:
      'uniform vec3 uGlow;uniform float uNight;varying vec3 N,V;void main(){float a=1.-abs(dot(N,V));float f=a*a*a*a;gl_FragColor=vec4(uGlow,f*(.55+.3*uNight));}',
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

  // Deterministic starfield backdrop
  const buildStarPositions = (count: number): number[] => {
    const rand = mulberry32(0x5a17c1);
    const pos: number[] = [];
    for (let i = 0; i < count; i++) {
      const a = rand() * 6.283;
      const z = rand() * 2 - 1;
      const r = Math.sqrt(1 - z * z);
      pos.push(r * Math.cos(a) * 35, z * 35, r * Math.sin(a) * 35);
    }
    return pos;
  };
  const starCountFor = (d: number) => Math.max(180, Math.round(600 * d));
  const starField = new THREE.Points(
    new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(buildStarPositions(starCountFor(detail)), 3)
    ),
    new THREE.PointsMaterial({
      color: '#9ab4e0',
      size: 0.14,
      map: getSoftTexture(),
      transparent: true,
      opacity: 0.7,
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
  GLOBE_NEIGHBOR_LABELS.forEach(([name, lon, lat]) =>
    addLabel(name, lat, lon, name.includes('Ocean') ? '#7da6d8' : '#b7cbe8', 0.78, 32)
  );
  fitLabels();

  // Pulsing landmark pins
  const pinGeo = new THREE.SphereGeometry(0.022, 10, 8);
  const pinSuppressed: boolean[] = new Array(LANDMARKS.length).fill(false);
  const pins: THREE.Mesh[] = LANDMARKS.map((lm, i) => {
    const pin = new THREE.Mesh(
      pinGeo,
      new THREE.MeshBasicMaterial({ color: '#ffcf6a', transparent: true, opacity: 1 })
    );
    const pos = latLonToVec3(lm.coords[0], lm.coords[1], GLOBE_RADIUS + 0.05);
    pin.position.copy(pos);
    pin.userData = { i, p: i * 0.7 };
    group.add(pin);
    return pin;
  });

  const visitTintColor = new THREE.Color('#7dffb0');
  const zAxis = new THREE.Vector3(0, 0, 1);

  const refreshPinColors = (visited: Set<number>) => {
    for (let idx = 0; idx < pins.length; idx++) {
      const mat = pins[idx].material as THREE.MeshBasicMaterial;
      mat.color.set(visited.has(idx) ? '#7dffb0' : '#ffcf6a');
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
  const routeLines: Array<{ mat: THREE.LineBasicMaterial; phase: number }> = [];
  const routeRings: THREE.Mesh[] = [];

  const clearRouteVisuals = () => {
    routeLines.length = 0;
    routeRings.length = 0;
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
        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const lineMat = new THREE.LineBasicMaterial({
          color: baseCol,
          transparent: true,
          opacity: 0.85,
        });
        const line = new THREE.Line(lineGeo, lineMat);
        routeGroup.add(line);
        routeLines.push({ mat: lineMat, phase: i * 0.6 });
      }
    }
  };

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
    _elapsed: number,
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

    if (flyGoal) {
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
    for (let idx = 0; idx < pins.length; idx++) {
      const pin = pins[idx];
      const suppressed = pinSuppressed[idx] && hoveredPinIdx !== idx;
      pin.scale.setScalar(hoveredPinIdx === idx ? 1.35 : suppressed ? 0.6 : 1);
      (pin.material as THREE.MeshBasicMaterial).opacity = suppressed ? 0.5 : 1;
    }

    // Animate active route arcs & stop rings
    for (let i = 0; i < routeLines.length; i++) {
      routeLines[i].mat.opacity = 0.78;
    }
    for (let i = 0; i < routeRings.length; i++) {
      routeRings[i].scale.setScalar(1);
    }

    // Warm the globe's rim with the sun direction: cool at day, amber as the
    // sun drops — the same key light weather drives, so the sweep shows up.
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
    starField.geometry = new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(buildStarPositions(starCountFor(detail)), 3)
    );
  };

  const dispose = () => {
    clearRouteVisuals();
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
