import * as THREE from 'three';
import { WU } from './shaders';

export interface CoastalShorelineSite {
  readonly x: number;
  readonly z: number;
  readonly waterY: number;
  /** Unit vector in XZ pointing onshore (from ocean toward beach/cliff). */
  readonly shoreInX: number;
  readonly shoreInZ: number;
  /** 0.25 (gentle sandy beach) .. 1.0 (steep wave-battered cliff/rock). */
  readonly rockImpact: number;
}

export interface CoastalSurfAndSprayHandle {
  group: THREE.Group;
  siteCount: number;
  readonly sites: readonly CoastalShorelineSite[];
  update: (opts: {
    tideOffset: number;
    tideNorm: number;
    tidalRangeMultiplier: number;
    elapsed: number;
    wind: number;
    windDir: THREE.Vector2;
    sun: number;
    hor: number;
    moonRadiance: number;
    rain: number;
    isStudio: boolean;
    pointScale: number;
    hideSprayPoints?: boolean;
  }) => void;
  dispose: () => void;
}

function seededUnit(index: number, salt: number): number {
  const s = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Discovers actual shoreline boundary points (water adjacent to rocks, beaches,
 * and headlands) across a coastal landmark group using vertical raycasts.
 */
export function findCoastalShorelineSites(
  group: THREE.Object3D,
  waterMeshes: readonly THREE.Mesh[],
  maxSites = 10
): CoastalShorelineSite[] {
  if (waterMeshes.length === 0) return [];
  group.updateMatrixWorld(true);

  const waterSet = new Set<THREE.Object3D>(waterMeshes);
  const solidMeshes: THREE.Mesh[] = [];
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (
      waterSet.has(obj) ||
      obj.userData.isWaterSurface ||
      obj.userData.tracksCoastalTide ||
      obj.userData.isCoastalTideIndicator ||
      obj.userData.isCoastalMarineEffect
    ) {
      return;
    }
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (mat && mat.transparent && mat.opacity < 0.45) return;
    solidMeshes.push(obj);
  });

  const gridN = 15;
  const span = 11.9; // [-5.95, 5.95] comfortably inside plinth bounds
  const step = span / (gridN - 1);
  const halfSpan = span * 0.5;

  interface CellSample {
    x: number;
    z: number;
    waterY: number | null;
    solidY: number | null;
  }

  const cells: CellSample[] = new Array(gridN * gridN);
  const ray = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  const invRoot = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const localPt = new THREE.Vector3();

  for (let iz = 0; iz < gridN; iz++) {
    const gz = -halfSpan + iz * step;
    for (let ix = 0; ix < gridN; ix++) {
      const gx = -halfSpan + ix * step;
      localPt.set(gx, 12, gz).applyMatrix4(group.matrixWorld);
      origin.copy(localPt);
      ray.set(origin, down);

      const waterHits = ray.intersectObjects(waterMeshes as THREE.Mesh[], false);
      const waterY =
        waterHits.length > 0 ? waterHits[0].point.clone().applyMatrix4(invRoot).y : null;

      let solidY: number | null = null;
      if (solidMeshes.length > 0) {
        const solidHits = ray.intersectObjects(solidMeshes, false);
        if (solidHits.length > 0) {
          solidY = solidHits[0].point.clone().applyMatrix4(invRoot).y;
        }
      }
      cells[iz * gridN + ix] = { x: gx, z: gz, waterY, solidY };
    }
  }

  const candidates: CoastalShorelineSite[] = [];
  let fallbackWaterY: number | null = null;

  for (let iz = 0; iz < gridN; iz++) {
    for (let ix = 0; ix < gridN; ix++) {
      const cell = cells[iz * gridN + ix];
      if (cell.waterY === null) continue;
      if (fallbackWaterY === null) fallbackWaterY = cell.waterY;
      // Only consider exposed water surface cells
      if (cell.solidY !== null && cell.solidY > cell.waterY + 0.03) continue;

      let sumInX = 0;
      let sumInZ = 0;
      let maxBankHeight = 0;
      let dryNeighbors = 0;

      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = ix + dx;
          const nz = iz + dz;
          if (nx < 0 || nx >= gridN || nz < 0 || nz >= gridN) continue;
          const nb = cells[nz * gridN + nx];
          if (nb.solidY !== null && nb.solidY > cell.waterY + 0.04) {
            const dist = Math.hypot(dx, dz);
            sumInX += dx / dist;
            sumInZ += dz / dist;
            maxBankHeight = Math.max(maxBankHeight, nb.solidY - cell.waterY);
            dryNeighbors++;
          }
        }
      }

      if (dryNeighbors === 0) continue;
      const len = Math.hypot(sumInX, sumInZ);
      if (len < 1e-4) continue;

      const rockImpact = Math.max(0.28, Math.min(1, 0.28 + (maxBankHeight / 1.35) * 0.72));
      candidates.push({
        x: cell.x,
        z: cell.z,
        waterY: cell.waterY,
        shoreInX: sumInX / len,
        shoreInZ: sumInZ / len,
        rockImpact,
      });
    }
  }

  // Prefer foreground camera-facing shoreline spots first, then highest rock impact
  candidates.sort((a, b) => {
    const scoreA = a.rockImpact * 0.65 + (a.z + 6) * 0.035;
    const scoreB = b.rockImpact * 0.65 + (b.z + 6) * 0.035;
    return scoreB - scoreA;
  });

  const picked: CoastalShorelineSite[] = [];
  for (let i = 0; i < candidates.length && picked.length < maxSites; i++) {
    const c = candidates[i];
    const tooClose = picked.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 1.55);
    if (!tooClose) picked.push(c);
  }

  if (picked.length > 0) return picked;

  if (fallbackWaterY === null) return [];
  // Fallback cove ring so even minimal coastal meshes get active breakers and spray
  const wy = fallbackWaterY;
  return [
    { x: 4.1, z: 3.6, waterY: wy, shoreInX: -0.75, shoreInZ: -0.66, rockImpact: 0.72 },
    { x: -4.1, z: 3.5, waterY: wy, shoreInX: 0.76, shoreInZ: -0.65, rockImpact: 0.68 },
    { x: 4.3, z: -3.2, waterY: wy, shoreInX: -0.8, shoreInZ: 0.6, rockImpact: 0.64 },
    { x: -4.0, z: -3.4, waterY: wy, shoreInX: 0.75, shoreInZ: 0.66, rockImpact: 0.6 },
  ];
}

function createBreakerGeometry(sites: readonly CoastalShorelineSite[]): THREE.BufferGeometry {
  const segU = 10;
  const segV = 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const shoreDirs: number[] = [];
  const breakerSeeds: number[] = [];
  const indices: number[] = [];

  let baseVertex = 0;
  for (let s = 0; s < sites.length; s++) {
    const site = sites[s];
    const tangentX = -site.shoreInZ;
    const tangentZ = site.shoreInX;
    const widthHalf = 0.62 + site.rockImpact * 0.18;
    const depth = 0.42;

    // 2 staggered breaker wave trains per shoreline site
    for (let row = 0; row < 2; row++) {
      const seedPhase = seededUnit(s * 2 + row, 17.3);
      const setback = row * 0.16;

      for (let iv = 0; iv <= segV; iv++) {
        const v = iv / segV; // 0 = seaward trough, 1 = shoreward foam lip
        for (let iu = 0; iu <= segU; iu++) {
          const u = iu / segU;
          const lateral = (u - 0.5) * 2 * widthHalf;
          // Gentle convex ocean-facing crescent bend
          const crescentBend = (1 - (u - 0.5) * (u - 0.5) * 4) * 0.12;
          const forward = (v - 0.5) * depth - setback + crescentBend;

          const wx = Math.max(
            -7.0,
            Math.min(7.0, site.x + tangentX * lateral + site.shoreInX * forward)
          );
          const wz = Math.max(
            -7.0,
            Math.min(7.0, site.z + tangentZ * lateral + site.shoreInZ * forward)
          );

          positions.push(wx, site.waterY + 0.015, wz);
          uvs.push(u, v);
          shoreDirs.push(site.shoreInX, site.shoreInZ);
          breakerSeeds.push(seedPhase, row, site.rockImpact);
        }
      }

      const rowStride = segU + 1;
      for (let iv = 0; iv < segV; iv++) {
        for (let iu = 0; iu < segU; iu++) {
          const a = baseVertex + iv * rowStride + iu;
          const b = a + 1;
          const c = a + rowStride;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
      baseVertex += (segU + 1) * (segV + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aShoreDir', new THREE.Float32BufferAttribute(shoreDirs, 2));
  geo.setAttribute('aBreakerSeed', new THREE.Float32BufferAttribute(breakerSeeds, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function createSprayGeometry(sites: readonly CoastalShorelineSite[]): THREE.BufferGeometry {
  const count = Math.min(160, Math.max(48, sites.length * 14));
  const positions = new Float32Array(count * 3);
  const sprayData = new Float32Array(count * 4);
  const shoreDirs = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    const site = sites[i % sites.length];
    const tangentX = -site.shoreInZ;
    const tangentZ = site.shoreInX;
    const spreadAlong = (seededUnit(i, 3.1) - 0.5) * 0.92;
    const spreadOut = (seededUnit(i, 7.9) - 0.35) * 0.24;

    positions[i * 3] = Math.max(
      -6.9,
      Math.min(6.9, site.x + tangentX * spreadAlong + site.shoreInX * spreadOut)
    );
    positions[i * 3 + 1] = site.waterY + 0.02;
    positions[i * 3 + 2] = Math.max(
      -6.9,
      Math.min(6.9, site.z + tangentZ * spreadAlong + site.shoreInZ * spreadOut)
    );

    sprayData[i * 4] = seededUnit(i, 11.7); // cycle phase [0..1)
    sprayData[i * 4 + 1] = (0.22 + seededUnit(i, 19.3) * 0.42) * (0.65 + site.rockImpact * 0.55); // arcHeight
    sprayData[i * 4 + 2] = 0.25 + seededUnit(i, 23.1) * 0.75; // sizeScale
    sprayData[i * 4 + 3] = 0.35 + seededUnit(i, 29.7) * 0.75; // windDriftWeight

    shoreDirs[i * 2] = site.shoreInX;
    shoreDirs[i * 2 + 1] = site.shoreInZ;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSprayData', new THREE.BufferAttribute(sprayData, 4));
  geo.setAttribute('aShoreDir', new THREE.BufferAttribute(shoreDirs, 2));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds animated shoreline wave breakers and dynamic airborne particle sea-spray
 * synchronized to the active coastal tide height, wind bearing, and moon radiance.
 */
export function createCoastalSurfAndSpray(
  sites: readonly CoastalShorelineSite[]
): CoastalSurfAndSprayHandle {
  const group = new THREE.Group();
  group.name = 'coastal-surf-spray';
  group.userData.isCoastalMarineEffect = true;
  group.userData.noShadow = true;

  const breakerGeo = createBreakerGeometry(sites);
  const breakerMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uTime: { value: 0 },
      uTide: { value: 0 },
      uTideNorm: { value: 0.5 },
      uTidalRange: { value: 1 },
      uWind: { value: 1 },
      uSun: { value: 1 },
      uHor: { value: 0 },
      uMoonRad: { value: 0.75 },
      uRain: { value: 0 },
      uDY: WU.dy,
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aShoreDir;
      attribute vec3 aBreakerSeed;
      uniform float uTime, uTide, uTideNorm, uTidalRange, uWind;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vCycle;
      varying float vImpact;

      void main() {
        vUv = uv;
        vImpact = aBreakerSeed.z;
        float speed = 0.28 + 0.14 * uTideNorm + 0.05 * min(2.0, uWind);
        float cycle = fract(uTime * speed + aBreakerSeed.x);
        vCycle = cycle;

        // Wave swells in toward shore; High & Spring tides push breakers farther landward
        float tidePush = (uTideNorm - 0.5) * 0.26 * clamp(uTidalRange, 0.75, 1.25);
        float surge = (cycle - 0.35) * 0.34 * (0.72 + 0.56 * uTideNorm);
        vec3 pos = position;
        pos.x += aShoreDir.x * (tidePush + surge);
        pos.z += aShoreDir.y * (tidePush + surge);

        float crestShape = sin(uv.y * 3.14159265);
        float curlLift = crestShape * sin(cycle * 3.14159265) * (0.022 + 0.036 * uTideNorm) * (0.65 + 0.55 * vImpact);
        pos.y += uTide + curlLift;

        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uTideNorm, uSun, uHor, uMoonRad, uRain, uDY, uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vCycle;
      varying float vImpact;

      float bHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float bNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(bHash(i), bHash(i + vec2(1.0, 0.0)), f.x),
          mix(bHash(i + vec2(0.0, 1.0)), bHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float bFbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 3; i++) {
          s += a * bNoise(p);
          p = p * 2.08 + vec2(7.3, 4.1);
          a *= 0.5;
        }
        return s;
      }

      void main() {
        if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0) discard;
        // Soft elliptical arc mask so wave ribbons feather organically into water
        float edgeU = smoothstep(0.0, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 1.0, vUv.x));
        float edgeV = smoothstep(0.04, 0.38, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
        float lifeEnv = smoothstep(0.04, 0.24, vCycle) * (1.0 - smoothstep(0.68, 1.0, vCycle));
        float envMask = edgeU * edgeV * lifeEnv;
        if (envMask * uOpacity < 0.006) discard;

        vec2 p = vWorldPos.xz * 4.4;
        float foamLace = bFbm(p + vec2(uTime * 0.42, -uTime * 0.34));
        float crestBand = smoothstep(0.46, 0.88, vUv.y) * smoothstep(0.32, 0.72, foamLace + 0.25 * (1.0 - abs(vUv.y - 0.74)));
        float wakeLace = smoothstep(0.44, 0.82, foamLace) * (1.0 - vUv.y * 0.55) * 0.55;
        float tideDensity = 0.58 + 0.62 * clamp(uTideNorm, 0.0, 1.0);

        float alpha = clamp((crestBand + wakeLace) * envMask * tideDensity * uOpacity * 0.82, 0.0, 0.88);
        if (alpha < 0.008) discard;

        vec3 dayFoam = mix(vec3(0.84, 0.96, 1.0), vec3(0.98, 0.99, 1.0), crestBand);
        vec3 duskTint = vec3(1.0, 0.80, 0.60);
        vec3 nightFoam = mix(vec3(0.34, 0.48, 0.64), vec3(0.68, 0.88, 1.0), clamp(uMoonRad, 0.14, 1.0));
        vec3 col = mix(nightFoam, dayFoam, clamp(uSun * 1.15, 0.0, 1.0));
        col = mix(col, duskTint, clamp(uHor, 0.0, 1.0) * 0.36);
        col *= 1.0 - uRain * 0.12;

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  breakerMat.userData.citylitCompat = 'coastalBreaker';
  breakerMat.userData.noDissolve = true;

  const breakerMesh = new THREE.Mesh(breakerGeo, breakerMat);
  breakerMesh.name = 'coastal-wave-breakers';
  breakerMesh.renderOrder = 3;
  breakerMesh.frustumCulled = false;
  breakerMesh.userData.noShadow = true;
  breakerMesh.userData.isCoastalMarineEffect = true;
  group.add(breakerMesh);

  const sprayGeo = createSprayGeometry(sites);
  const sprayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uTide: { value: 0 },
      uTideNorm: { value: 0.5 },
      uTidalRange: { value: 1 },
      uWind: { value: 1 },
      uWindDir: { value: new THREE.Vector2(1, 0) },
      uSun: { value: 1 },
      uHor: { value: 0 },
      uMoonRad: { value: 0.75 },
      uOpacity: { value: 1 },
      uPointScale: { value: 190 },
      uDY: WU.dy,
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSprayData;
      attribute vec2 aShoreDir;
      uniform float uTime, uTide, uTideNorm, uTidalRange, uWind, uPointScale, uDY;
      uniform vec2 uWindDir;
      varying float vLife;
      varying float vWarm;
      varying vec3 vWorldPos;

      void main() {
        float speed = 0.44 + 0.22 * clamp(uTideNorm, 0.0, 1.0) + 0.14 * min(1.8, uWind);
        float life = fract(uTime * speed + aSprayData.x);
        vLife = life;

        // Higher & Spring tides trigger stronger vertical spray plumes off coastal rocks
        float tideEnergy = (0.42 + 0.86 * clamp(uTideNorm, 0.0, 1.0)) * clamp(uTidalRange, 0.75, 1.25);
        float windEnergy = 0.82 + min(1.8, uWind) * 0.28;
        float arc = 4.0 * life * (1.0 - life);

        vec3 pos = position;
        pos.y += uTide + arc * aSprayData.y * tideEnergy * windEnergy;

        // Rebound upward & slightly inward + mist drift pushed by ocean wind
        float burst = (0.06 + 0.26 * life) * aSprayData.w;
        pos.x += aShoreDir.x * burst * 0.42 + uWindDir.x * min(2.0, uWind) * life * aSprayData.w * 0.36;
        pos.z += aShoreDir.y * burst * 0.42 + uWindDir.y * min(2.0, uWind) * life * aSprayData.w * 0.36;

        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vWarm = aSprayData.z;

        vec4 mvPosition = viewMatrix * wp;
        float dropPulse = sin(life * 3.14159265);
        gl_PointSize = clamp(
          (5.5 + 8.0 * aSprayData.z) * dropPulse * (0.72 + 0.48 * uTideNorm) * (uPointScale / max(1.0, -mvPosition.z)),
          1.5,
          26.0
        );
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSun, uHor, uMoonRad, uTideNorm, uOpacity, uDY;
      varying float vLife;
      varying float vWarm;
      varying vec3 vWorldPos;

      void main() {
        if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0) discard;
        vec2 c = gl_PointCoord - 0.5;
        float dSq = dot(c, c);
        if (dSq > 0.25) discard;
        float d = sqrt(dSq);

        float puff = smoothstep(0.5, 0.06, d);
        float core = smoothstep(0.24, 0.0, d);
        float lifeFade = smoothstep(0.0, 0.16, vLife) * (1.0 - smoothstep(0.58, 1.0, vLife));
        float tideAlpha = 0.52 + 0.48 * clamp(uTideNorm, 0.0, 1.0);
        float alpha = puff * lifeFade * tideAlpha * uOpacity * (0.48 + 0.34 * core);
        if (alpha < 0.01) discard;

        vec3 daySpray = mix(vec3(0.82, 0.95, 1.0), vec3(0.98, 1.0, 1.0), core);
        vec3 duskSpray = vec3(1.0, 0.84, 0.68);
        vec3 nightSpray = mix(vec3(0.42, 0.60, 0.80), vec3(0.76, 0.92, 1.0), clamp(uMoonRad, 0.14, 1.0));
        vec3 col = mix(nightSpray, daySpray, clamp(uSun * 1.15, 0.0, 1.0));
        col = mix(col, duskSpray, clamp(uHor, 0.0, 1.0) * (0.35 + 0.18 * vWarm));

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
      }
    `,
  });
  sprayMat.userData.citylitCompat = 'coastalSpray';
  sprayMat.userData.noDissolve = true;

  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.name = 'coastal-particle-spray';
  sprayPoints.renderOrder = 4;
  sprayPoints.frustumCulled = false;
  sprayPoints.userData.noShadow = true;
  sprayPoints.userData.isCoastalMarineEffect = true;
  group.add(sprayPoints);

  return {
    group,
    siteCount: sites.length,
    sites,
    update({
      tideOffset,
      tideNorm,
      tidalRangeMultiplier,
      elapsed,
      wind,
      windDir,
      sun,
      hor,
      moonRadiance,
      rain,
      isStudio,
      pointScale,
      hideSprayPoints = false,
    }) {
      group.visible = !isStudio && sites.length > 0;
      if (!group.visible) return;
      sprayPoints.visible = !hideSprayPoints;

      const uB = breakerMat.uniforms;
      uB.uTime.value = elapsed;
      uB.uTide.value = tideOffset;
      uB.uTideNorm.value = tideNorm;
      uB.uTidalRange.value = tidalRangeMultiplier;
      uB.uWind.value = wind;
      uB.uSun.value = sun;
      uB.uHor.value = hor;
      uB.uMoonRad.value = moonRadiance;
      uB.uRain.value = rain;

      if (hideSprayPoints) return;
      const uS = sprayMat.uniforms;
      uS.uTime.value = elapsed;
      uS.uTide.value = tideOffset;
      uS.uTideNorm.value = tideNorm;
      uS.uTidalRange.value = tidalRangeMultiplier;
      uS.uWind.value = wind;
      uS.uWindDir.value.copy(windDir);
      uS.uSun.value = sun;
      uS.uHor.value = hor;
      uS.uMoonRad.value = moonRadiance;
      uS.uPointScale.value = pointScale;
    },
    dispose() {
      breakerGeo.dispose();
      breakerMat.dispose();
      sprayGeo.dispose();
      sprayMat.dispose();
    },
  };
}
