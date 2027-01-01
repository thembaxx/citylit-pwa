import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp } from '../../lib/fitMath';
import { terrainNormalFromTangents } from '../../lib/terrainNormal';
import {
  formatDmsCoords,
  getPlinthOutlinePoints,
  mapDomainToPlinth,
  noise2,
  type PlinthSilhouette,
  type PlinthSiteSpec,
  type UndergroundStoryKind,
} from '../../lib/plinthProfiles';
import type { LandmarkMeta } from '../../types/citylit';
import { applyDissolveToShader, prepareCanvasTexture, WU } from '../shaders';
import { NOISE_GLSL } from '../shaders/noise.glsl';
import { SEASON_MORPH_GLSL, SEASON_UNIFORMS_GLSL } from '../shaders/season.glsl';
import { surfaceDetail } from './primitives';

export interface BuiltPilotPlinth {
  readonly terrainMesh: THREE.Mesh;
  readonly waterTopMesh?: THREE.Mesh;
  readonly waterWallMesh?: THREE.Mesh;
  readonly pedestalGroup: THREE.Group;
  readonly plinthOutlineGeo: THREE.BufferGeometry;
  readonly plinthOutlineY: number;
  /**
   * A thin glowing line that follows the plinth's silhouette, so the engine
   * can light the stand's edge without covering the terrain with a plate.
   */
  readonly plinthTrimGeo: THREE.BufferGeometry;
  readonly plinthTrimY: number;
  /**
   * The stand's own outer boundary, in world X/Z. The engine fits content to
   * this polygon (not to a square) so a chamfered pilot silhouette can never
   * be overrun in its corners.
   */
  readonly standOutline: ReadonlyArray<readonly [number, number]>;
  readonly waterLevel?: number;
  readonly groundHeightAt: (x: number, z: number) => number;
}

const rimGeoCache = new Map<string, THREE.BufferGeometry>();
const undersideGeoCache = new Map<
  string,
  { panel: THREE.BufferGeometry; frame: THREE.BufferGeometry; ribs: THREE.BufferGeometry }
>();
const undersidePanelMat = new THREE.MeshStandardMaterial({
  color: '#30363b',
  roughness: 0.72,
  metalness: 0.18,
  side: THREE.DoubleSide,
});
const undersideFrameMat = new THREE.MeshPhysicalMaterial({
  color: '#a3875b',
  roughness: 0.34,
  metalness: 0.78,
  anisotropy: 0.55,
  clearcoat: 0.12,
  clearcoatRoughness: 0.28,
  side: THREE.DoubleSide,
});
undersidePanelMat.userData.sharedResource = true;
undersideFrameMat.userData.sharedResource = true;

function toMergeable(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.color) g.deleteAttribute('color');
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

function buildPlinthUnderside(
  silhouette: PlinthSilhouette,
  half: number,
  bottomY: number
): THREE.Group {
  const key = `${silhouette}_${half.toFixed(2)}_${bottomY.toFixed(2)}`;
  let geometry = undersideGeoCache.get(key);
  if (!geometry) {
    const makeShape = (extent: number): THREE.Shape => {
      const points = getPlinthOutlinePoints(silhouette, extent, 16);
      const shape = new THREE.Shape();
      points.forEach(([x, z], index) => {
        if (index === 0) shape.moveTo(x, -z);
        else shape.lineTo(x, -z);
      });
      shape.closePath();
      return shape;
    };

    const panelParts: THREE.BufferGeometry[] = [
      toMergeable(
        new THREE.ShapeGeometry(makeShape(half * 0.84))
          .rotateX(-Math.PI / 2)
          .translate(0, bottomY - 0.008, 0)
      ),
    ];
    // Low-profile dark elastomer isolation pads beneath the 4 silhouette corners
    const padCorners: ReadonlyArray<readonly [number, number]> = [
      [-0.78, -0.78],
      [0.78, -0.78],
      [0.78, 0.78],
      [-0.78, 0.78],
    ];
    for (const [u, v] of padCorners) {
      const [fx, fz] = mapDomainToPlinth(u, v, silhouette, half * 0.86);
      panelParts.push(
        toMergeable(
          new THREE.CylinderGeometry(0.32, 0.36, 0.045, 16).translate(fx, bottomY - 0.068, fz)
        )
      );
    }
    const panel = mergeGeometries(panelParts, false)!;
    panelParts.forEach((p) => p.dispose());

    const outer = getPlinthOutlinePoints(silhouette, half * 0.93, 16);
    const inner = getPlinthOutlinePoints(silhouette, half * 0.85, 16);
    const framePositions: number[] = [];
    const frameIndices: number[] = [];
    for (let i = 0; i < outer.length; i++) {
      const [ox, oz] = outer[i];
      const [ix, iz] = inner[i];
      framePositions.push(ox, bottomY - 0.009, oz, ix, bottomY - 0.009, iz);
      const j = (i + 1) % outer.length;
      const a = i * 2;
      const b = a + 1;
      const c = j * 2;
      const d = c + 1;
      frameIndices.push(a, b, c, b, d, c);
    }
    const frame = new THREE.BufferGeometry();
    frame.setAttribute('position', new THREE.Float32BufferAttribute(framePositions, 3));
    frame.setIndex(frameIndices);
    frame.computeVertexNormals();
    frame.computeBoundingSphere();

    // Structural cross-ribs, diagonal gussets, central brass maker medallion, & corner foot collars
    const ribParts: THREE.BufferGeometry[] = [
      toMergeable(new THREE.BoxGeometry(half * 1.24, 0.038, 0.14).translate(0, bottomY - 0.026, 0)),
      toMergeable(new THREE.BoxGeometry(0.14, 0.038, half * 1.24).translate(0, bottomY - 0.026, 0)),
      toMergeable(
        new THREE.BoxGeometry(half * 1.05, 0.032, 0.095)
          .rotateY(Math.PI / 4)
          .translate(0, bottomY - 0.024, 0)
      ),
      toMergeable(
        new THREE.BoxGeometry(half * 1.05, 0.032, 0.095)
          .rotateY(-Math.PI / 4)
          .translate(0, bottomY - 0.024, 0)
      ),
      // Central cast-bronze circular maker/compass medallion
      toMergeable(
        new THREE.CylinderGeometry(0.95, 1.02, 0.042, 24).translate(0, bottomY - 0.028, 0)
      ),
      toMergeable(
        new THREE.TorusGeometry(0.84, 0.032, 8, 24)
          .rotateX(Math.PI / 2)
          .translate(0, bottomY - 0.048, 0)
      ),
    ];
    for (const [u, v] of padCorners) {
      const [fx, fz] = mapDomainToPlinth(u, v, silhouette, half * 0.86);
      ribParts.push(
        toMergeable(
          new THREE.CylinderGeometry(0.44, 0.39, 0.052, 16).translate(fx, bottomY - 0.032, fz)
        )
      );
    }
    const ribsGeo = mergeGeometries(ribParts, false)!;
    ribParts.forEach((p) => p.dispose());
    ribsGeo.computeBoundingSphere();
    panel.computeBoundingSphere();

    geometry = { panel, frame, ribs: ribsGeo };
    undersideGeoCache.set(key, geometry);
    for (const geo of Object.values(geometry)) geo.userData.sharedResource = true;
  }

  const group = new THREE.Group();
  const panel = new THREE.Mesh(geometry.panel, undersidePanelMat);
  panel.name = 'plinth-underside-panel';
  const frame = new THREE.Mesh(geometry.frame, undersideFrameMat);
  frame.name = 'plinth-underside-perimeter-frame';
  const ribs = new THREE.Mesh(geometry.ribs, undersideFrameMat);
  ribs.name = 'plinth-underside-cross-ribs';
  for (const mesh of [panel, frame, ribs]) {
    mesh.userData.noContactStamp = true;
    mesh.userData.noShadow = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Brushed-brass museum molding hugging the chamfered skirt: upper shadow-reveal
 * bezel, lower datum collar, and 8 vertical chamfered pilaster gusset ribs
 * merged into one draw call per landmark plinth.
 */
function buildPlinthTrimMolding(
  skirtPts: ReadonlyArray<readonly [number, number]>,
  insetRatio: number,
  topY: number,
  botY: number
): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const makeBand = (scale: number, yCenter: number, height: number, thick: number) => {
    const n = skirtPts.length;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x, z] = skirtPts[i];
      const len = Math.hypot(x, z) || 1;
      const nx = x / len;
      const nz = z / len;
      const ox = x * scale + nx * thick;
      const oz = z * scale + nz * thick;
      const ix = x * scale - nx * 0.01;
      const iz = z * scale - nz * 0.01;
      pos.push(ox, yCenter + height * 0.5, oz);
      pos.push(ox, yCenter - height * 0.5, oz);
      pos.push(ix, yCenter + height * 0.5, iz);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = i * 3;
      const b = j * 3;
      // Outer vertical band
      idx.push(a, a + 1, b, b, a + 1, b + 1);
      // Top bevel ledge
      idx.push(a + 2, a, b + 2, b + 2, a, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return toMergeable(g);
  };

  // Lower museum datum collar flange & subtle upper shadow-reveal lip
  parts.push(makeBand(insetRatio + (1 - insetRatio) * 0.14, botY + 0.036, 0.068, 0.036));
  parts.push(makeBand(0.996, topY - 0.012, 0.036, 0.022));

  // 8 vertical chamfered pilaster ribs spaced evenly along the skirt perimeter
  const ribCount = 8;
  const n = skirtPts.length;
  const hSpan = topY - botY;
  const midY = (topY + botY) * 0.5;
  const ribTilt = Math.atan2((1 - insetRatio) * 8.0, hSpan) * 0.45;
  for (let r = 0; r < ribCount; r++) {
    const ptIdx = Math.floor(((r + 0.5) / ribCount) * n) % n;
    const [x, z] = skirtPts[ptIdx];
    const scaleMid = 0.5 * (1 + insetRatio);
    const rx = x * scaleMid;
    const rz = z * scaleMid;
    const yaw = Math.atan2(rx, rz);
    const rib = new THREE.BoxGeometry(0.11, hSpan * 0.94, 0.048);
    rib.rotateX(ribTilt);
    rib.rotateY(yaw);
    rib.translate(rx, midY, rz);
    parts.push(toMergeable(rib));
  }

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();

  const mesh = new THREE.Mesh(merged, undersideFrameMat);
  mesh.name = 'plinth-museum-trim-molding';
  mesh.userData.noContactStamp = true;
  mesh.userData.noShadow = true;
  return mesh;
}

/**
 * Generates (and caches) a solid flat stand geometry matching the plinth's
 * silhouette so CitylitEngine's stand adapts to every shape. The footprint is
 * filled — no cut-out outline — so the base reads as opaque rather than as a
 * translucent frame around the model.
 */
export function getPlinthRingOutlineGeometry(
  silhouette: PlinthSilhouette,
  halfExtent: number
): THREE.BufferGeometry {
  const key = `${silhouette}_${halfExtent.toFixed(2)}`;
  const hit = rimGeoCache.get(key);
  if (hit) return hit;

  const pts = getPlinthOutlinePoints(silhouette, halfExtent, 16);
  const outer = new THREE.Shape();
  // The plate matches the terrain edge exactly. An outward overhang here would
  // put stand material past the cut block.
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    if (i === 0) outer.moveTo(x, -z);
    else outer.lineTo(x, -z);
  }
  outer.closePath();

  const geo = new THREE.ShapeGeometry(outer).rotateX(-Math.PI / 2);
  geo.computeBoundingSphere();
  geo.userData.sharedResource = true;
  rimGeoCache.set(key, geo);
  return geo;
}

/**
 * A thin flat band that follows a plinth's silhouette. It is the only piece of
 * the engine's stand trim that a pilot site uses: a filled plate would either
 * cover the terrain or float past the block's edge.
 */
export function getPlinthTrimGeometry(
  silhouette: PlinthSilhouette,
  half: number
): THREE.BufferGeometry {
  const key = `trim_${silhouette}_${half.toFixed(2)}`;
  const hit = rimGeoCache.get(key);
  if (hit) return hit;

  const pts = getPlinthOutlinePoints(silhouette, half, 16);
  const k = (half + 0.007) / half;
  const positions: number[] = [];
  const indices: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i];
    positions.push(x * k, 0, z * k);
    positions.push(x, 0, z);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = i * 2;
    const b = a + 1;
    const c = j * 2;
    const d = c + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.userData.sharedResource = true;
  rimGeoCache.set(key, geo);
  return geo;
}

/**
 * Hero stratified geological cutaway + ground micro-relief shader.
 * Shares one compiled GPU program across all sites via per-material uniforms,
 * supports CitylitEngine architectural cutaway (`clippingPlanes`), `WU.dy` dissolve,
 * seasonal ground morphing, rain puddles, and tidal wet-sand darkening.
 */
function createHeroStrataMaterial(spec: PlinthSiteSpec): THREE.MeshStandardMaterial {
  const st = spec.strata;
  const wl = spec.water ? spec.water.waterLevel : -9.0;
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.03,
    envMapIntensity: 0.65,
    ...surfaceDetail('stone', 0.022),
  });
  mat.userData.naturalSurface = true;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRN = WU.rain;
    shader.uniforms.uWT = WU.t;
    shader.uniforms.uPuddleRain = WU.rain;
    shader.uniforms.uSeasonF = WU.season;
    shader.uniforms.uSeasonAutumn = WU.seasonAutumn;
    shader.uniforms.uSeasonSpring = WU.seasonSpring;
    shader.uniforms.uBaseY = { value: spec.baseY };
    shader.uniforms.uWaterY = { value: wl };
    shader.uniforms.uSeasonStr = { value: spec.seasonalGroundStrength };
    shader.uniforms.uHumus = { value: new THREE.Color(st.humus) };
    shader.uniforms.uSubsoil = { value: new THREE.Color(st.subsoil) };
    shader.uniforms.uUpperRock = { value: new THREE.Color(st.upperRock) };
    shader.uniforms.uCoreRock = { value: new THREE.Color(st.coreRock) };
    shader.uniforms.uBasement = { value: new THREE.Color(st.basement) };
    shader.uniforms.uSeamLight = { value: new THREE.Color(st.seamLight) };
    shader.uniforms.uSeamDark = { value: new THREE.Color(st.seamDark) };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aTopY;
attribute float aIsWall;
varying vec3 vHeroPos;
varying vec3 vHeroNorm;
varying float vTopY;
varying float vIsWall;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 hStrataWp = modelMatrix * vec4(transformed, 1.0);
vHeroPos = hStrataWp.xyz;
vHeroNorm = normalize(mat3(modelMatrix) * objectNormal);
vTopY = aTopY + modelMatrix[3].y;
vIsWall = aIsWall;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vHeroPos;
varying vec3 vHeroNorm;
varying float vTopY;
varying float vIsWall;
uniform float uRN, uWT, uBaseY, uWaterY, uSeasonStr;
uniform vec3 uHumus, uSubsoil, uUpperRock, uCoreRock, uBasement, uSeamLight, uSeamDark;
${SEASON_UNIFORMS_GLSL}
${SEASON_MORPH_GLSL}
${NOISE_GLSL}
float heroStrataRelief(float horizCoord, float posY, float topY, float span, vec2 xz) {
  float depthBelow = max(0.0, topY - posY);
  float layerT = clamp(depthBelow / span, 0.0, 1.0);
  float warp = (clNoise2(vec2(horizCoord * 0.65, posY * 1.45)) - 0.5) * 0.14
             + (clNoise2(vec2(xz.x * 0.32 + xz.y * 0.22, posY * 0.65)) - 0.5) * 0.07;
  float layer = clamp(layerT + warp, 0.0, 1.0);
  float lam = sin(layer * 115.0 + horizCoord * 1.4 + clNoise2(vec2(horizCoord * 1.6, posY * 3.0)) * 2.8) * 0.04;
  float shelf = smoothstep(0.36, 0.44, layer) * 0.055 + smoothstep(0.64, 0.72, layer) * 0.05;
  float contact = (1.0 - smoothstep(0.0, 0.022, abs(layer - 0.36)))
                + (1.0 - smoothstep(0.0, 0.022, abs(layer - 0.65)));
  float fissure = smoothstep(0.88, 0.99, clNoise2(vec2(horizCoord * 3.4 + posY * 0.9, posY * 2.1)));
  float pebbles = smoothstep(0.68, 0.92, clNoise2(vec2(horizCoord * 8.5, posY * 11.0)));
  return lam + shelf - contact * 0.07 - fissure * 0.10 + pebbles * 0.032;
}
float heroSandRipple(vec3 wp, float waterY) {
  float terrainTex = clNoise2(wp.xz * 2.6) * 0.055 + clNoise2(wp.xz * 8.4) * 0.024;
  if (waterY < -5.0) return terrainTex;
  float shoreMask = 1.0 - smoothstep(0.05, 0.55, max(0.0, wp.y - waterY));
  float ripple = sin(wp.x * 9.5 + wp.z * 6.5 + clNoise2(wp.xz * 2.2) * 2.4) * 0.022 * shoreMask;
  return terrainTex + ripple;
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  if (vIsWall > 0.5) {
    float span = max(0.55, vTopY - uBaseY);
    float depthBelow = max(0.0, vTopY - vHeroPos.y);
    float layerT = clamp(depthBelow / span, 0.0, 1.0);
    float horizCoord = abs(vHeroNorm.x) > abs(vHeroNorm.z) ? vHeroPos.z : vHeroPos.x;

    // 2D face warp + 3D world noise so strata bands wrap smoothly around every corner
    float warp = (clFbm2(vec2(horizCoord * 0.65, vHeroPos.y * 1.45)) - 0.5) * 0.14
               + (clFbm3(vec3(vHeroPos.xz * 0.32, vHeroPos.y * 0.65)) - 0.5) * 0.08;
    float layer = clamp(layerT + warp, 0.0, 1.0);

    vec3 strataCol = uHumus;
    strataCol = mix(strataCol, uSubsoil, smoothstep(0.04, 0.11, layer));
    strataCol = mix(strataCol, uUpperRock, smoothstep(0.18, 0.29, layer));
    strataCol = mix(strataCol, uCoreRock, smoothstep(0.42, 0.56, layer));
    strataCol = mix(strataCol, uBasement, smoothstep(0.74, 0.88, layer));

    // Contrasting mineral seams (calcrete / gold-banket quartz / dark iron-shale)
    float seamA = 1.0 - smoothstep(0.0, 0.024, abs(layer - 0.36));
    float seamB = 1.0 - smoothstep(0.0, 0.022, abs(layer - 0.65));
    strataCol = mix(strataCol, uSeamLight, seamA * 0.58);
    strataCol = mix(strataCol, uSeamDark, seamB * 0.45);

    // Fine laminated bedding planes + erosion rills + grit + embedded pebbles
    float lam = 0.5 + 0.5 * sin(layer * 115.0 + horizCoord * 1.4 + clNoise2(vec2(horizCoord * 1.6, vHeroPos.y * 3.0)) * 2.8);
    strataCol *= 0.92 + 0.14 * lam;

    float gully = smoothstep(0.64, 0.96, clNoise2(vec2(horizCoord * 2.8, vHeroPos.y * 0.55 + 2.0))) * smoothstep(0.08, 0.45, layer);
    strataCol *= 1.0 - gully * 0.15;

    float pebbles = smoothstep(0.68, 0.92, clNoise2(vec2(horizCoord * 8.5, vHeroPos.y * 11.0)));
    float lightPeb = smoothstep(0.74, 0.95, clNoise2(vec2(horizCoord * 9.5 + 4.1, vHeroPos.y * 12.5)));
    strataCol = mix(strataCol, strataCol * 0.65, pebbles * 0.32);
    strataCol = mix(strataCol, mix(uSeamLight, vec3(0.88, 0.85, 0.78), 0.35), lightPeb * 0.28);

    float fissure = smoothstep(0.90, 0.992, clNoise2(vec2(horizCoord * 3.4 + vHeroPos.y * 0.9, vHeroPos.y * 2.1)));
    strataCol *= 1.0 - fissure * 0.30;

    // Dark humus & root overhang lip directly beneath terrain crust
    float humusLip = 1.0 - smoothstep(0.015, 0.075, depthBelow);
    strataCol = mix(strataCol, uHumus * 0.68, humusLip * 0.90);

    // Groundwater moisture darkening where adjacent bay/waterhole sits above slab base
    if (uWaterY > -5.0 && vHeroPos.y < uWaterY + 0.04) {
      float wetSeep = smoothstep(-0.85, 0.04, vHeroPos.y - uWaterY);
      strataCol *= mix(0.76, 0.88, wetSeep);
    }

    // Subtle museum base AO & cool ambient shadow at cut block base
    float baseAO = smoothstep(uBaseY, uBaseY + 0.55, vHeroPos.y);
    strataCol *= 0.78 + 0.22 * baseAO;
    strataCol = mix(strataCol, strataCol * vec3(0.86, 0.90, 0.98), (1.0 - baseAO) * 0.28);
    diffuseColor.rgb = strataCol;
  } else {
    // Ground top relief: organic broad soil/sand/litter mottling + fine mineral grain
    float broad = clFbm2(vHeroPos.xz * 1.1);
    float fine = clNoise2(vHeroPos.xz * 6.5);
    float sprinkle = clNoise2(vHeroPos.xz * 26.0);
    float slope = clamp(1.0 - vHeroNorm.y, 0.0, 1.0);

    diffuseColor.rgb *= 0.88 + 0.22 * broad + (fine - 0.5) * 0.11 + (sprinkle - 0.5) * 0.06;
    diffuseColor.rgb *= 1.0 - slope * 0.18 * (1.0 - fine);

    // Tidal / shore wet-sand darkening just above & beneath waterline
    if (uWaterY > -5.0) {
      float wetBand = 1.0 - smoothstep(0.0, 0.14, abs(vHeroPos.y - uWaterY));
      float sub = step(vHeroPos.y, uWaterY);
      diffuseColor.rgb *= 1.0 - max(wetBand * 0.22, sub * 0.16);
    }

    diffuseColor.rgb *= 1.0 - uRN * 0.15;
    if (uSeasonStr > 0.01) {
      vec3 morphed = clSeasonMorph(diffuseColor.rgb, 0.78);
      diffuseColor.rgb = mix(diffuseColor.rgb, morphed, uSeasonStr);
    }
  }
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  if (vIsWall > 0.5) {
    vec3 horizAxis = abs(vHeroNorm.x) > abs(vHeroNorm.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    float horizCoord = abs(vHeroNorm.x) > abs(vHeroNorm.z) ? vHeroPos.z : vHeroPos.x;
    float span = max(0.55, vTopY - uBaseY);
    vec3 wN = normalize(vHeroNorm);
    vec3 wV = normalize(cameraPosition - vHeroPos);
    float tvH = dot(wV, horizAxis) / max(abs(dot(wV, wN)), 0.25);
    float tvY = wV.y / max(abs(dot(wV, wN)), 0.25);
    float pH = horizCoord;
    float pY = vHeroPos.y;
    float layerD = 0.0;
    float curH = 1.0 - clamp(heroStrataRelief(pH, pY, vTopY, span, vHeroPos.xz) * 2.4 + 0.5, 0.0, 1.0);
    for (int i = 0; i < 4; i++) {
      if (layerD >= curH) break;
      pH -= tvH * 0.010;
      pY -= tvY * 0.010;
      layerD += 0.25;
      curH = 1.0 - clamp(heroStrataRelief(pH, pY, vTopY, span, vHeroPos.xz) * 2.4 + 0.5, 0.0, 1.0);
    }
    float eps = 0.014;
    float h0 = heroStrataRelief(pH, pY, vTopY, span, vHeroPos.xz);
    float hx = heroStrataRelief(pH + eps, pY, vTopY, span, vHeroPos.xz + horizAxis.xz * eps);
    float hy = heroStrataRelief(pH, pY + eps, vTopY, span, vHeroPos.xz);
    vec3 worldGrad = horizAxis * ((hx - h0) / eps) + vec3(0.0, (hy - h0) / eps, 0.0);
    float gLen = length(worldGrad);
    worldGrad = worldGrad / (1.0 + 0.35 * gLen);
    vec3 pertWorldN = normalize(wN - worldGrad * 0.088);
    normal = normalize(normal - (viewMatrix * vec4(worldGrad, 0.0)).xyz * 0.088);
    vec3 heroRefl = reflect(-wV, pertWorldN);
    float hFres = pow(1.0 - clamp(dot(pertWorldN, wV), 0.0, 1.0), 4.0);
    float hGloss = smoothstep(0.70, 0.18, roughnessFactor);
    vec3 heroEnv = mix(vec3(0.28, 0.26, 0.23), vec3(0.76, 0.88, 0.99), clamp(heroRefl.y * 0.5 + 0.5, 0.0, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, heroEnv, hFres * hGloss * 0.30);
    diffuseColor.rgb *= clamp(1.0 - layerD * 0.14, 0.84, 1.0);
  } else {
    float eps = 0.025;
    float r0 = heroSandRipple(vHeroPos, uWaterY);
    float rx = heroSandRipple(vHeroPos + vec3(eps, 0.0, 0.0), uWaterY);
    float rz = heroSandRipple(vHeroPos + vec3(0.0, 0.0, eps), uWaterY);
    float wetFlat = uWaterY > -5.0 ? (1.0 - smoothstep(0.0, 0.10, abs(vHeroPos.y - uWaterY))) * 0.65 : 0.0;
    vec3 worldGrad = vec3((rx - r0) / eps, 0.0, (rz - r0) / eps);
    float gLen = length(worldGrad);
    worldGrad = worldGrad / (1.0 + 0.25 * gLen);
    normal = normalize(normal - (viewMatrix * vec4(worldGrad, 0.0)).xyz * (0.065 * (1.0 - max(wetFlat, uRN * 0.7))));
  }
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  if (vIsWall > 0.5) {
    float horizCoord = abs(vHeroNorm.x) > abs(vHeroNorm.z) ? vHeroPos.z : vHeroPos.x;
    float span = max(0.55, vTopY - uBaseY);
    float layer = clamp((vTopY - vHeroPos.y) / span, 0.0, 1.0);
    float quartz = 1.0 - smoothstep(0.0, 0.026, abs(layer - 0.36));
    float wallRough = mix(0.94, 0.52, quartz * 0.68);
    roughnessFactor = mix(roughnessFactor, wallRough, 0.68);
  } else {
    float wetShore = uWaterY > -5.0
      ? (1.0 - smoothstep(0.0, 0.12, abs(vHeroPos.y - uWaterY)))
      : 0.0;
    float puddle = smoothstep(0.48, 0.74, clNoise2(vHeroPos.xz * 1.45)) * smoothstep(0.86, 0.98, vHeroNorm.y);
    float sheen = max(wetShore * 0.72, uRN * (0.42 + 0.58 * puddle));
    roughnessFactor = mix(roughnessFactor, 0.08, clamp(sheen, 0.0, 0.92));
  }
}`
      );

    // Invoke shared dissolve/fog/gouache hook WITHOUT passing `mat` so it
    // does not inject duplicate seasonal color_fragment GLSL.
    applyDissolveToShader(shader);
  };

  mat.customProgramCacheKey = () => 'hero_strata_relief_v2';
  return mat;
}

/**
 * Hero translucent glass water cutaway top surface material.
 * Supports clippingPlanes, landmark dust-dissolve (uDY), semidiurnal tide,
 * shallow-sand transmission, caustics, shore breakers, and meniscus glow.
 */
function createHeroWaterTopMaterial(spec: PlinthSiteSpec): THREE.ShaderMaterial {
  const w = spec.water!;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    clipping: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uTime: WU.t,
      uSun: WU.sun,
      uHor: WU.sunHor,
      uSky: WU.sky,
      uRain: WU.rain,
      uWind: WU.wind,
      uDY: WU.dy,
      uTide: w.tracksTide ? WU.coastalTide : { value: 0 },
      uTideNorm: w.tracksTide ? WU.coastalTideNorm : { value: 0.5 },
      uMoonRad: WU.moonRadiance,
      uWake: WU.wake,
      uWakeStrength: WU.wakeStrength,
      uShallow: { value: new THREE.Color(w.shallowColor) },
      uDeep: { value: new THREE.Color(w.deepColor) },
      uFoamStrength: { value: w.foamStrength },
      uTurbulence: { value: w.turbulence },
      uClarity: { value: w.clarity },
      uCaustic: { value: w.caustic },
      uGlint: { value: w.glint },
    },
    vertexShader: /* glsl */ `
#include <clipping_planes_pars_vertex>
attribute float aDepth;
attribute float aShore;
attribute float aEdge;
uniform float uTime;
uniform float uTurbulence;
uniform float uWind;
uniform float uTide;
varying float vDepth;
varying float vShore;
varying float vEdge;
varying vec3 vWorldPos;
void main() {
  vDepth = aDepth + uTide;
  vShore = aShore;
  vEdge = aEdge;
  vec3 pos = position;
  float edgeMask = smoothstep(0.015, 0.22, max(0.0, aDepth));
  float chop = 0.85 + 0.3 * uWind;
  float wave = sin(pos.x * 2.2 + uTime * 2.1) * 0.016
             + cos(pos.z * 2.6 - uTime * 1.75) * 0.014
             + sin((pos.x - pos.z) * 3.8 + uTime * 2.8) * 0.008;
  pos.y += wave * uTurbulence * chop * edgeMask + uTide;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`,
    fragmentShader: /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform float uTime, uSun, uHor, uRain, uWind, uDY, uMoonRad, uTideNorm;
uniform float uFoamStrength, uTurbulence, uClarity, uCaustic, uGlint;
uniform vec3 uSky, uShallow, uDeep, uWake;
uniform float uWakeStrength;
varying float vDepth, vShore, vEdge;
varying vec3 vWorldPos;

float hwHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float hwNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hwHash(i),hwHash(i+vec2(1.,0.)),f.x),mix(hwHash(i+vec2(0.,1.)),hwHash(i+vec2(1.,1.)),f.x),f.y);}
float hwFbm(vec2 p){float s=0.,a=.5;for(int i=0;i<3;i++){s+=a*hwNoise(p);p=p*2.05+vec2(9.1,5.3);a*=.5;}return s;}
float hwRidge(vec2 p){return 1.-abs(hwNoise(p)*2.-1.);}
float hwHeight(vec2 p,float t){
  float h=sin(p.x*1.85+t*2.05)*.34+cos(p.y*2.15-t*1.75)*.30+(hwNoise(p*1.65+vec2(t*.42,-t*.31))-.5)*.42;
  h+=uRain*.22*sin(p.x*9.5+t*11.)*cos(p.y*8.8-t*9.5);
  return h;
}

void main() {
  #include <clipping_planes_fragment>
  if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0 && vWorldPos.y < 14.0) discard;
  if (vDepth < -0.005) discard;
  float depth = max(0.0, vDepth);
  vec2 q = vWorldPos.xz;

  vec2 wakeD = q - uWake.xz;
  float wakeDist = length(wakeD);
  float wakeEnv = exp(-wakeDist * 2.2) * uWakeStrength;
  float wakeWave = sin(wakeDist * 14.0 - uTime * 5.2) * wakeEnv;

  float eps = 0.08;
  float h = hwHeight(q, uTime);
  float hx = hwHeight(q + vec2(eps, 0.0), uTime);
  float hz = hwHeight(q + vec2(0.0, eps), uTime);
  float tilt = 0.095 * uTurbulence;
  vec3 N = normalize(vec3(-(h - hx) / eps * tilt, 1.0, -(h - hz) / eps * tilt));

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(vec3(0.45, 0.78, 0.42));
  vec3 H = normalize(L + V);
  float nDotL = max(dot(N, L), 0.0);

  float shallowT = smoothstep(0.0, 0.22, depth);
  float deepT = smoothstep(0.18, 0.88, depth);
  vec3 seabed = mix(vec3(0.78, 0.71, 0.54), uShallow * 0.92, 0.22);
  vec3 body = mix(seabed * 0.94, uShallow, smoothstep(0.0, 0.12, depth));
  body = mix(body, uDeep, deepT);
  body *= mix(0.28, 1.0, uSun);

  float kelpShadow = smoothstep(0.58, 0.84, hwFbm(q * 0.85 + 7.2));
  body = mix(body, mix(uDeep * 0.62, uShallow * 0.28, 0.35), kelpShadow * deepT * 0.44);

  // Backlit turquoise wave-crest subsurface scattering + physical Fresnel sky dome reflection
  float sssForward = pow(clamp(dot(V, -L + N * 0.45), 0.0, 1.0), 3.0);
  body += mix(uShallow, vec3(0.34, 0.92, 0.88), 0.35) * sssForward * smoothstep(-0.1, 0.55, h) * (1.0 - deepT * 0.55) * uSun * 0.34;

  float fresnel = 0.036 + 0.964 * pow(1.0 - max(dot(N, V), 0.0), 3.6);
  vec3 R = reflect(-V, N);
  float reflUp = clamp(R.y, 0.0, 1.0);
  vec3 zenithCol = mix(vec3(0.05, 0.12, 0.28), vec3(0.24, 0.56, 0.90), uSun);
  vec3 sunTint = mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.72, 0.38), uHor * 0.72);
  vec3 horRefl = mix(uSky * 1.12, sunTint * 0.95 + uSky * 0.38, (1.0 - uSun) * 0.42 + uHor * 0.32);
  vec3 envRefl = mix(horRefl, zenithCol, pow(reflUp, 0.54));
  float reflCloud = smoothstep(0.48, 0.82, hwNoise(R.xz / (reflUp + 0.24) * 1.4 + vec2(uTime * 0.015, 0.0)));
  envRefl = mix(envRefl, mix(horRefl, vec3(0.98, 0.99, 1.0), 0.45), reflCloud * smoothstep(0.04, 0.32, reflUp) * 0.22 * uSun);
  float reflSun = max(dot(normalize(R), L), 0.0);
  envRefl += sunTint * (pow(reflSun, 24.0) * 0.65 + pow(reflSun, 130.0) * 1.5) * (0.3 + 0.7 * uSun);

  float specBroad = pow(max(dot(N, H), 0.0), 85.0);
  float specGlint = pow(max(dot(N, H), 0.0), 280.0);
  float sparkle = smoothstep(0.56, 0.95, hwNoise(q * 11.0 + vec2(uTime * 1.3, -uTime * 1.1)));

  vec3 col = body * (0.48 + 0.74 * nDotL);
  col = mix(col, envRefl, clamp(fresnel * 0.82, 0.0, 0.88));
  col += uSky * (0.04 + fresnel * 0.14) * mix(0.85, 1.12, uSun);
  col += sunTint * (specBroad * (0.52 + 0.52 * uSun) + specGlint * (0.26 + sparkle * 1.1) * uSun) * uGlint;

  // Sunlit caustics glowing across the shallow sandy bed
  float c1 = hwRidge(q * 2.1 + vec2(uTime * 0.24, -uTime * 0.18));
  float c2 = hwRidge(q * 2.7 - vec2(uTime * 0.17, uTime * 0.21) + 5.0);
  float caustic = pow(c1 * c2, 2.6);
  col += mix(uShallow, vec3(0.86, 0.98, 0.96), 0.45) * caustic * 0.46 * (1.0 - deepT * 0.8) * (0.3 + 0.7 * uSun) * uCaustic;

  // Shore-hugging curved breakers & pale intertidal foam responding dynamically to tide level
  float shore = clamp(vShore, 0.0, 1.0);
  float tideN = clamp(uTideNorm, 0.0, 1.0);
  float breakerSpeed = mix(0.42, 0.64, tideN);
  float shoreReachA = mix(0.40, 0.62, tideN);
  float shoreReachB = mix(0.24, 0.40, tideN);
  float tideFoamBoost = 0.72 + 0.56 * tideN + min(1.5, uWind) * 0.14;
  float surfA = smoothstep(0.58, 0.90, fract(shore * 6.5 - uTime * breakerSpeed + hwNoise(q * 1.4) * 0.32)) * (1.0 - smoothstep(0.0, shoreReachA, shore));
  float surfB = smoothstep(0.70, 0.95, fract(shore * 10.5 - uTime * (breakerSpeed * 1.48) + 0.5 + hwNoise(q * 2.1 + 6.0) * 0.24)) * (1.0 - smoothstep(0.0, shoreReachB, shore));
  float shoreLip = (1.0 - smoothstep(0.0, mix(0.11, 0.19, tideN), shore)) * (0.68 + 0.32 * hwNoise(q * 5.5 + uTime * 0.5));
  float lacyFoam = smoothstep(0.52, 0.78, h) * smoothstep(0.54, 0.85, hwFbm(q * 3.4 - vec2(uTime * 0.28, uTime * 0.22))) * (0.16 + 0.12 * tideN);
  float rainRip = uRain * smoothstep(0.72, 0.95, sin(q.x * 13.0 + uTime * 13.0) * cos(q.y * 12.0 - uTime * 11.0)) * 0.16;
  float wakeFoam = max(0.0, wakeWave) * 0.4;

  float foam = clamp((surfA + surfB * 0.85 + shoreLip * 1.08 + lacyFoam + rainRip + wakeFoam) * uFoamStrength * tideFoamBoost, 0.0, 1.0);
  foam = smoothstep(0.42, 0.76, foam);
  vec3 foamColor = mix(vec3(0.92, 0.96, 0.98), sunTint, 0.12) * mix(0.36, 0.96, uSun);
  col = mix(col, foamColor, foam);

  // Crisp glassy meniscus highlight along the aquarium cutaway edge
  float meniscus = smoothstep(0.84, 1.0, vEdge);
  col += mix(uShallow, vec3(0.76, 0.96, 1.0), 0.62) * meniscus * 0.22;

  // Nocturnal moon-phase radiance: silver glint track + lunar shore shimmer
  float moonVis = smoothstep(0.42, 0.04, uSun) * (1.0 - uRain * 0.68);
  if (moonVis > 0.01) {
    float mRad = clamp(uMoonRad, 0.12, 1.0);
    float mGlint = pow(hwNoise(q * 6.4 + vec2(-uTime * 0.85, uTime * 0.72)), 11.0) * smoothstep(-0.1, 0.55, h);
    float mPath = pow(max(0.0, dot(normalize(q + vec2(0.0001)), normalize(vec2(-0.52, -0.85)))), 3.0);
    col += vec3(0.76, 0.90, 1.0) * (mGlint * (0.24 + 0.90 * mRad) + mPath * 0.26 * mRad) * moonVis;
    col += vec3(0.36, 0.78, 0.90) * foam * moonVis * (0.18 + 0.52 * mRad);
  }

  float alpha = mix(0.28, 0.88, shallowT * 0.32 + deepT * 0.56) * (1.12 - uClarity * 0.28);
  alpha = clamp(max(alpha, max(foam * 0.94, meniscus * 0.68)), 0.26, 0.92);

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

/**
 * Hero translucent vertical glass water cross-section wall shader.
 * Top edge rides `WU.coastalTide` in exact lockstep with the top water mesh.
 */
function createHeroWaterWallMaterial(spec: PlinthSiteSpec): THREE.ShaderMaterial {
  const w = spec.water!;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    clipping: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uTime: WU.t,
      uSun: WU.sun,
      uSky: WU.sky,
      uDY: WU.dy,
      uTide: w.tracksTide ? WU.coastalTide : { value: 0 },
      uMoonRad: WU.moonRadiance,
      uShallow: { value: new THREE.Color(w.shallowColor) },
      uDeep: { value: new THREE.Color(w.deepColor) },
      uClarity: { value: w.clarity },
    },
    vertexShader: /* glsl */ `
#include <clipping_planes_pars_vertex>
uniform float uTide;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
void main() {
  vUv = uv;
  vec3 pos = position;
  if (uv.y > 0.5) {
    pos.y += uTide;
  }
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNorm = normalize(mat3(modelMatrix) * normal);
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`,
    fragmentShader: /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform float uTime, uSun, uClarity, uDY, uMoonRad;
uniform vec3 uSky, uShallow, uDeep;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;

float hwwHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
float hwwNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hwwHash(i),hwwHash(i+vec2(1.,0.)),f.x),mix(hwwHash(i+vec2(0.,1.)),hwwHash(i+vec2(1.,1.)),f.x),f.y);}

void main() {
  #include <clipping_planes_fragment>
  if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0 && vWorldPos.y < 14.0) discard;
  float depthMix = 1.0 - vUv.y;

  vec3 col = mix(uShallow * 1.05, uDeep * 0.65, pow(depthMix, 0.58));
  col *= mix(0.32, 1.0, uSun);
  col = mix(col, uSky * 0.88, smoothstep(0.0, 0.08, vUv.y) * 0.22);

  // Subtle depth striations & dancing sunlit water-column caustics
  float sediment = 0.5 + 0.5 * sin(vWorldPos.y * 18.0 + sin(vWorldPos.x * 1.6 + vWorldPos.z * 1.4) * 1.4);
  col *= 0.93 + 0.10 * sediment;

  float caustic = (sin(vWorldPos.x * 2.8 + vWorldPos.z * 2.5 + uTime * 1.7) * 0.5 + 0.5)
                * (sin(vUv.y * 14.0 - uTime * 1.3) * 0.5 + 0.5);
  col += uShallow * caustic * 0.28 * (0.35 + 0.65 * uSun) * vUv.y;

  float shaft = smoothstep(0.62, 0.98, hwwNoise(vec2(vUv.x * 9.0 + uTime * 0.04, vUv.y * 1.3)));
  col += mix(uShallow, vec3(0.98, 0.92, 0.78), 0.35) * shaft * 0.14 * vUv.y * (0.3 + 0.7 * uSun);

  // Slowly drifting bubbles inside the cut aquarium glass edge
  vec2 bUv = vec2(vUv.x * 38.0, vUv.y * 14.0 - uTime * 0.55);
  vec2 bCell = floor(bUv);
  float bSeed = hwwHash(bCell);
  vec2 bLocal = fract(bUv) - 0.5;
  float bubble = step(0.80, bSeed) * (1.0 - smoothstep(0.08, 0.22, length(bLocal)));
  col += vec3(0.84, 0.96, 1.0) * bubble * 0.30;

  // Aquarium glass-block Fresnel edge sheen along cut water walls
  vec3 wallN = normalize(vWorldNorm);
  vec3 wallV = normalize(cameraPosition - vWorldPos);
  float wallFres = pow(1.0 - clamp(abs(dot(wallN, wallV)), 0.0, 1.0), 3.1);
  col = mix(col, mix(uSky, vec3(0.86, 0.97, 1.0), 0.38), wallFres * 0.38 * mix(0.45, 1.0, uSun));

  // Nocturnal moonlit upper-column radiance & cutaway high-water datum indicator line
  float nightMoon = smoothstep(0.42, 0.04, uSun) * clamp(uMoonRad, 0.12, 1.0);
  col += vec3(0.56, 0.80, 1.0) * caustic * 0.28 * nightMoon * vUv.y;
  float datumTick = smoothstep(0.018, 0.0, abs(vUv.y - 0.82)) * 0.22;
  col += mix(vec3(0.70, 0.92, 1.0), vec3(0.95, 0.84, 0.55), 0.25) * datumTick;

  // Bright glass waterline meniscus and subtle pale sandy bed seam
  float meniscus = smoothstep(0.92, 1.0, vUv.y);
  col = mix(col, mix(uSky, vec3(0.86, 0.96, 0.98), 0.7), meniscus * (0.48 + 0.24 * nightMoon));
  float bed = 1.0 - smoothstep(0.0, 0.16, vUv.y);
  col = mix(col, mix(vec3(0.78, 0.72, 0.56), uShallow * 0.5, 0.35), bed * 0.26);

  float alpha = mix(0.38, 0.78, depthMix) * (1.10 - uClarity * 0.32);
  alpha = clamp(max(alpha, max(meniscus * 0.66, wallFres * 0.24)), 0.30, 0.84);

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

function buildNameplateMesh(spec: PlinthSiteSpec, meta: LandmarkMeta): THREE.Group {
  const grp = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = spec.strata.plateBgColor;
    ctx.fillRect(0, 0, 1024, 256);

    // Subtle brushed diagonal metallic sheen across the engraved plaque face
    const sheen = ctx.createLinearGradient(0, 0, 1024, 256);
    sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
    sheen.addColorStop(0.32, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(0.62, 'rgba(0,0,0,0.08)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.06)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 1024, 256);

    // Fine horizontal brushed grain lines
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    for (let y = 0; y < 256; y += 4) {
      ctx.fillRect(0, y, 1024, 1);
    }

    // Double brass/bronze engraved border with subtle inner recess rule
    ctx.strokeStyle = spec.strata.plateFrameColor;
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 996, 228);
    ctx.lineWidth = 3;
    ctx.strokeRect(34, 34, 956, 188);

    // Engraved corner rosette brackets
    for (const [rx, ry] of [
      [58, 58],
      [966, 58],
      [58, 198],
      [966, 198],
    ]) {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.arc(rx + 2, ry + 3, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.strata.plateFrameColor;
      ctx.beginPath();
      ctx.arc(rx, ry, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center hairline divider rule between landmark title & province/coords
    ctx.fillStyle = spec.strata.plateFrameColor;
    ctx.fillRect(360, 132, 304, 2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = spec.strata.plateTextColor;
    ctx.font = '700 54px Georgia, "Times New Roman", serif';
    ctx.fillText(meta.k.toUpperCase(), 512, 86);

    ctx.fillStyle = spec.strata.plateFrameColor;
    ctx.font = '600 32px system-ui, -apple-system, sans-serif';
    const dms = formatDmsCoords(meta.coords[0], meta.coords[1]);
    ctx.fillText(`${meta.c}   ·   ${dms}`, 512, 174);
  }

  const tex = prepareCanvasTexture(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;

  const backingMat = new THREE.MeshPhysicalMaterial({
    color: spec.strata.plateFrameColor,
    roughness: 0.3,
    metalness: 0.84,
    anisotropy: 0.65,
    clearcoat: 0.22,
    clearcoatRoughness: 0.24,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.38,
    metalness: 0.32,
  });

  // Beveled extruded metallic mounting frame + 4 real 3D domed brass corner rivets + rear cleat
  const frameW = 2.74;
  const frameH = 0.68;
  const chamfer = 0.06;
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-frameW * 0.5 + chamfer, -frameH * 0.5);
  frameShape.lineTo(frameW * 0.5 - chamfer, -frameH * 0.5);
  frameShape.lineTo(frameW * 0.5, -frameH * 0.5 + chamfer);
  frameShape.lineTo(frameW * 0.5, frameH * 0.5 - chamfer);
  frameShape.lineTo(frameW * 0.5 - chamfer, frameH * 0.5);
  frameShape.lineTo(-frameW * 0.5 + chamfer, frameH * 0.5);
  frameShape.lineTo(-frameW * 0.5, frameH * 0.5 - chamfer);
  frameShape.lineTo(-frameW * 0.5, -frameH * 0.5 + chamfer);
  frameShape.closePath();

  const backingParts: THREE.BufferGeometry[] = [
    toMergeable(
      new THREE.ExtrudeGeometry(frameShape, {
        depth: 0.068,
        bevelEnabled: true,
        bevelThickness: 0.022,
        bevelSize: 0.022,
        bevelSegments: 2,
      }).translate(0, 0, -0.044)
    ),
    // Structural rear mounting cleat attaching the plaque cleanly into the chamfered skirt
    toMergeable(new THREE.BoxGeometry(2.1, 0.28, 0.09).translate(0, 0, -0.088)),
  ];
  // 4 domed 3D brass corner rivets matching the canvas rosette positions
  for (const [rx, ry] of [
    [-1.16, 0.19],
    [1.16, 0.19],
    [-1.16, -0.19],
    [1.16, -0.19],
  ]) {
    backingParts.push(
      toMergeable(new THREE.SphereGeometry(0.032, 10, 6).scale(1, 1, 0.55).translate(rx, ry, 0.052))
    );
  }
  const backingGeo = mergeGeometries(backingParts, false)!;
  backingParts.forEach((p) => p.dispose());
  backingGeo.computeBoundingSphere();

  const backing = new THREE.Mesh(backingGeo, backingMat);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.58, 0.58), faceMat);
  face.position.z = 0.048;
  grp.add(backing, face);

  // Position flush on the front chamfered face of the museum slab
  const [, frontZ] = mapDomainToPlinth(0, 1, spec.silhouette, spec.halfExtent);
  grp.position.set(0, spec.baseY + 0.24, frontZ + 0.045);
  grp.rotation.x = -0.22;
  grp.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.userData.noContactStamp = true;
      obj.userData.noShadow = true;
    }
  });
  return grp;
}

/**
 * Adds merged geological cutaway storytelling relief details along the slab
 * faces (penguin burrow niche, termite fungus galleries, or industrial conduits).
 */
function buildUndergroundStories(story: UndergroundStoryKind, spec: PlinthSiteSpec): THREE.Group {
  const grp = new THREE.Group();
  const half = spec.halfExtent;
  const parts: THREE.BufferGeometry[] = [];
  const partCols: string[] = [];

  const pushGeo = (geo: THREE.BufferGeometry, col: string) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    parts.push(g);
    partCols.push(col);
  };

  if (story === 'burrows') {
    // Exposed African penguin sand-burrow chamber on front-left bank + hanging coastal roots
    const [, frontZ] = mapDomainToPlinth(-0.42, 1, spec.silhouette, half);
    const [bx] = mapDomainToPlinth(-0.42, 1, spec.silhouette, half);
    const burrow = new THREE.CylinderGeometry(0.24, 0.26, 0.1, 16)
      .rotateX(Math.PI / 2)
      .scale(1.35, 0.72, 1)
      .translate(bx, -0.18, frontZ - 0.01);
    pushGeo(burrow, '#1e1914');

    const collar = new THREE.TorusGeometry(0.24, 0.045, 6, 16)
      .scale(1.35, 0.72, 1)
      .translate(bx, -0.18, frontZ + 0.01);
    pushGeo(collar, '#9e8864');

    // Scattered rounded Cape granite corestones protruding slightly from lower granite layer
    for (let i = 0; i < 6; i++) {
      const u = -0.75 + i * 0.24;
      const [cx, cz] = mapDomainToPlinth(u, 1, spec.silhouette, half);
      const stone = new THREE.DodecahedronGeometry(0.14 + (i % 3) * 0.04, 1)
        .scale(1.3, 0.85, 0.65)
        .translate(cx, -0.58 - (i % 2) * 0.22, cz + 0.01);
      pushGeo(stone, i % 2 ? '#8f8a80' : '#736f67');
    }

    // Overhanging fynbos taproots below left turf lip
    for (let i = 0; i < 5; i++) {
      const u = -0.82 + i * 0.14;
      const [rx, rz] = mapDomainToPlinth(u, 1, spec.silhouette, half);
      const len = 0.22 + (i % 3) * 0.11;
      const root = new THREE.CylinderGeometry(0.016, 0.004, len, 5).translate(
        rx,
        0.1 - len * 0.5,
        rz + 0.018
      );
      pushGeo(root, '#4a3522');
    }
  } else if (story === 'termites') {
    // East cutaway face directly beneath termite mound (x = +half, z ~ -1.85)
    const [ex, ez] = mapDomainToPlinth(1, -0.24, spec.silhouette, half);
    // Vertical termite chimney shaft + 3 oval fungus-comb chambers
    pushGeo(
      new THREE.CylinderGeometry(0.04, 0.055, 0.72, 8).translate(ex + 0.008, -0.26, ez),
      '#3a2216'
    );
    for (const [dy, dz, rx, ry] of [
      [-0.32, -0.24, 0.22, 0.13],
      [-0.56, 0.18, 0.26, 0.14],
      [-0.44, -0.02, 0.18, 0.11],
    ]) {
      pushGeo(
        new THREE.SphereGeometry(1, 10, 8).scale(0.05, ry, rx).translate(ex + 0.008, dy, ez + dz),
        '#361f14'
      );
      pushGeo(
        new THREE.SphereGeometry(1, 8, 6)
          .scale(0.035, ry * 0.55, rx * 0.65)
          .translate(ex + 0.02, dy - 0.02, ez + dz),
        '#8a6b48'
      );
    }
    // Acacia root system descending along front cut face
    for (let i = 0; i < 6; i++) {
      const u = -0.68 + i * 0.26;
      const [rx, rz] = mapDomainToPlinth(u, 1, spec.silhouette, half);
      const len = 0.28 + (i % 3) * 0.14;
      pushGeo(
        new THREE.CylinderGeometry(0.024, 0.006, len, 5)
          .rotateZ((i % 2 ? 1 : -1) * 0.18)
          .translate(rx, 0.12 - len * 0.5, rz + 0.015),
        '#4c3624'
      );
    }
  } else if (story === 'conduit') {
    // Industrial cooling water pipe cross-section & conduit sleeves on front-left & front-right cut faces
    for (const [u, radius, col] of [
      [-0.31, 0.17, '#4c545c'],
      [0.31, 0.17, '#4c545c'],
      [-0.44, 0.065, '#8e5a38'],
      [0.44, 0.065, '#8e5a38'],
    ] as const) {
      const [px, pz] = mapDomainToPlinth(u, 1, spec.silhouette, half);
      pushGeo(
        new THREE.CylinderGeometry(radius, radius, 0.12, 16)
          .rotateX(Math.PI / 2)
          .translate(px, -0.14, pz + 0.015),
        col
      );
      pushGeo(
        new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, 0.13, 14)
          .rotateX(Math.PI / 2)
          .translate(px, -0.14, pz + 0.02),
        '#1d2228'
      );
    }
    // Concrete tower pad footing band
    const [fxL, fzL] = mapDomainToPlinth(-0.31, 1, spec.silhouette, half);
    const [fxR, fzR] = mapDomainToPlinth(0.31, 1, spec.silhouette, half);
    pushGeo(new THREE.BoxGeometry(1.1, 0.14, 0.08).translate(fxL, 0.08, fzL + 0.01), '#7f827a');
    pushGeo(new THREE.BoxGeometry(1.1, 0.14, 0.08).translate(fxR, 0.08, fzR + 0.01), '#7f827a');
  }

  if (parts.length === 0) return grp;

  const colored: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();
  for (let p = 0; p < parts.length; p++) {
    const g = parts[p];
    col.set(partCols[p]);
    const count = g.attributes.position.count;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    colored.push(g);
  }
  const merged = mergeGeometries(colored, false);
  colored.forEach((g) => g.dispose());
  if (!merged) return grp;

  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: story === 'conduit' ? 0.35 : 0.04,
  });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.userData.noContactStamp = true;
  grp.add(mesh);
  return grp;
}

/**
 * Builds the watertight sculpted ground terrain, continuous geological strata
 * walls, beveled museum base skirt, underground story details, engraved nameplate,
 * and optional translucent 3D glass water cutaway volume.
 */
export function buildPilotPlinth(
  spec: PlinthSiteSpec,
  meta: LandmarkMeta,
  groundHeightAt: (x: number, z: number) => number,
  topColorAt: (x: number, z: number, y: number, slope: number, out: THREE.Color) => void,
  segments = 60
): BuiltPilotPlinth {
  const N = segments;
  const half = spec.halfExtent;
  const baseY = spec.baseY;
  const sil = spec.silhouette;

  const xs = new Float32Array((N + 1) * (N + 1));
  const zs = new Float32Array((N + 1) * (N + 1));
  const hs = new Float32Array((N + 1) * (N + 1));

  for (let iz = 0; iz <= N; iz++) {
    const v = -1 + (2 * iz) / N;
    for (let ix = 0; ix <= N; ix++) {
      const u = -1 + (2 * ix) / N;
      const [x, z] = mapDomainToPlinth(u, v, sil, half);
      const k = iz * (N + 1) + ix;
      xs[k] = x;
      zs[k] = z;
      hs[k] = groundHeightAt(x, z);
    }
  }

  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const topYAttr: number[] = [];
  const isWallAttr: number[] = [];
  const idx: number[] = [];

  const cTop = new THREE.Color();
  const cWallBase = new THREE.Color(spec.strata.basement);
  const cWallMid = new THREE.Color(spec.strata.upperRock);

  // Top relief terrain vertices
  for (let iz = 0; iz <= N; iz++) {
    for (let ix = 0; ix <= N; ix++) {
      const k = iz * (N + 1) + ix;
      const x = xs[k];
      const z = zs[k];
      const y = hs[k];

      const kL = iz * (N + 1) + Math.max(0, ix - 1);
      const kR = iz * (N + 1) + Math.min(N, ix + 1);
      const kD = Math.max(0, iz - 1) * (N + 1) + ix;
      const kU = Math.min(N, iz + 1) * (N + 1) + ix;
      const tangentX: [number, number, number] = [
        xs[kR] - xs[kL],
        hs[kR] - hs[kL],
        zs[kR] - zs[kL],
      ];
      const tangentZ: [number, number, number] = [
        xs[kU] - xs[kD],
        hs[kU] - hs[kD],
        zs[kU] - zs[kD],
      ];
      const [nx, ny, nz] = terrainNormalFromTangents(tangentX, tangentZ);
      const slope = 1 - ny;

      topColorAt(x, z, y, slope, cTop);
      pos.push(x, y, z);
      norm.push(nx, ny, nz);
      col.push(cTop.r, cTop.g, cTop.b);
      topYAttr.push(y);
      isWallAttr.push(0);
    }
  }

  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const a = iz * (N + 1) + ix;
      const b = a + 1;
      const c = a + N + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  // Emit exact vertical geological cutaway walls stitched to edge top heights
  const emitSideWall = (edgeIndices: number[], flipWinding: boolean) => {
    const startVert = pos.length / 3;
    const nPts = edgeIndices.length;
    for (let i = 0; i < nPts; i++) {
      const kPrev = edgeIndices[Math.max(0, i - 1)];
      const kCurr = edgeIndices[i];
      const kNext = edgeIndices[Math.min(nPts - 1, i + 1)];
      const tx = xs[kNext] - xs[kPrev];
      const tz = zs[kNext] - zs[kPrev];
      const tLen = Math.hypot(tx, tz) || 1;
      // Outward lateral normal orthogonal to wall tangent
      const nx = flipWinding ? -tz / tLen : tz / tLen;
      const nz = flipWinding ? tx / tLen : -tx / tLen;

      const x = xs[kCurr];
      const z = zs[kCurr];
      const topY = hs[kCurr];

      // Bottom vertex: deep basement rock tone.
      pos.push(x, baseY, z);
      norm.push(nx, 0, nz);
      col.push(cWallBase.r, cWallBase.g, cWallBase.b);
      topYAttr.push(topY);
      isWallAttr.push(1);

      // Top vertex: carry the terrain surface colour to the top of the cut
      // wall so rivers, roads, soil seams and vegetation borders read as
      // continuing through the geological section face.
      const cSurface = new THREE.Color();
      const surfaceNy = norm[kCurr * 3 + 1];
      const slope = 1 - surfaceNy;
      topColorAt(x, z, topY, slope, cSurface);
      // Blend: surface colour at the very top, fading into the mid-rock tone
      // over the upper quarter of the wall so the transition stays geological.
      const wallTopBlend = cSurface.clone().lerp(cWallMid, 0.38);
      pos.push(x, topY, z);
      norm.push(nx, 0, nz);
      col.push(wallTopBlend.r, wallTopBlend.g, wallTopBlend.b);
      topYAttr.push(topY);
      isWallAttr.push(1);
    }
    for (let i = 0; i < nPts - 1; i++) {
      const b0 = startVert + i * 2;
      const t0 = b0 + 1;
      const b1 = b0 + 2;
      const t1 = b0 + 3;
      if (flipWinding) {
        idx.push(b0, b1, t0, t0, b1, t1);
      } else {
        idx.push(b0, t0, b1, t0, t1, b1);
      }
    }
  };

  const frontEdge: number[] = [];
  const backEdge: number[] = [];
  const rightEdge: number[] = [];
  const leftEdge: number[] = [];
  for (let i = 0; i <= N; i++) {
    frontEdge.push(N * (N + 1) + i); // iz = N (v = +1)
    backEdge.push(i); // iz = 0 (v = -1)
    rightEdge.push(i * (N + 1) + N); // ix = N (u = +1)
    leftEdge.push(i * (N + 1)); // ix = 0 (u = -1)
  }

  emitSideWall(frontEdge, true);
  emitSideWall(backEdge, false);
  emitSideWall(rightEdge, false);
  emitSideWall(leftEdge, true);

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  terrainGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  terrainGeo.setAttribute('aTopY', new THREE.Float32BufferAttribute(topYAttr, 1));
  terrainGeo.setAttribute('aIsWall', new THREE.Float32BufferAttribute(isWallAttr, 1));
  terrainGeo.setIndex(idx);
  terrainGeo.computeBoundingSphere();

  const terrainMat = createHeroStrataMaterial(spec);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;

  // Museum chamfered base skirt + engraved nameplate + underground stories
  const pedestalGroup = new THREE.Group();
  const skirtPts = getPlinthOutlinePoints(sil, half, 16);
  const skirtPos: number[] = [];
  const skirtIdx: number[] = [];
  const insetRatio = (half - 0.24) / half;
  const botY = spec.skirtBottomY;

  for (let i = 0; i < skirtPts.length; i++) {
    const [x, z] = skirtPts[i];
    skirtPos.push(x, baseY + 0.01, z);
    skirtPos.push(x * insetRatio, botY, z * insetRatio);
  }
  const nSkirt = skirtPts.length;
  for (let i = 0; i < nSkirt; i++) {
    const i2 = (i + 1) % nSkirt;
    const t0 = i * 2;
    const b0 = t0 + 1;
    const t1 = i2 * 2;
    const b1 = t1 + 1;
    skirtIdx.push(t0, b0, t1, t1, b0, b1);
  }
  // Solid flat underside cap
  const centerIdx = skirtPos.length / 3;
  skirtPos.push(0, botY, 0);
  for (let i = 0; i < nSkirt; i++) {
    const i2 = (i + 1) % nSkirt;
    skirtIdx.push(centerIdx, i2 * 2 + 1, i * 2 + 1);
  }

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
  skirtGeo.setIndex(skirtIdx);
  skirtGeo.computeVertexNormals();
  skirtGeo.computeBoundingSphere();

  // Per-vertex colours: blend the terrain's ground surface tone into the skirt
  // top (at baseY) and fade to the museum skirt colour at the bottom (botY),
  // so the plinth pedestal reads as growing organically from the cut slab above.
  const skirtVertCount = skirtPos.length / 3;
  const skirtColArr = new Float32Array(skirtVertCount * 3);
  const cSkirtBase = new THREE.Color(spec.strata.skirtColor);
  const cGroundBlend = new THREE.Color(spec.strata.groundBase).lerp(
    new THREE.Color(spec.strata.upperRock),
    0.45
  );
  const skirtSpan = Math.max(0.001, baseY - botY);
  for (let vi = 0; vi < skirtVertCount; vi++) {
    const vy = skirtPos[vi * 3 + 1];
    // t = 0 at the top of the skirt (baseY), t = 1 at the base (botY).
    const t = Math.min(1, Math.max(0, (baseY - vy) / skirtSpan));
    const c = cGroundBlend.clone().lerp(cSkirtBase, Math.pow(t, 0.65));
    // Subtle horizontal grain variation so the skirt doesn't read as flat.
    const vx = skirtPos[vi * 3];
    const vz = skirtPos[vi * 3 + 2];
    const grain = 1 + 0.04 * Math.sin(vx * 3.7 + vz * 2.9) + 0.025 * Math.sin(vz * 7.1 - vx * 4.3);
    skirtColArr[vi * 3] = Math.min(1, c.r * grain);
    skirtColArr[vi * 3 + 1] = Math.min(1, c.g * grain);
    skirtColArr[vi * 3 + 2] = Math.min(1, c.b * grain);
  }
  skirtGeo.setAttribute('color', new THREE.Float32BufferAttribute(skirtColArr, 3));

  const skirtMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.34,
  });
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.userData.noContactStamp = true;
  pedestalGroup.add(skirtMesh);

  pedestalGroup.add(buildPlinthTrimMolding(skirtPts, insetRatio, baseY + 0.01, botY));
  pedestalGroup.add(buildUndergroundStories(spec.story, spec));
  pedestalGroup.add(buildNameplateMesh(spec, meta));
  pedestalGroup.add(buildPlinthUnderside(sil, half, botY));

  let waterTopMesh: THREE.Mesh | undefined;
  let waterWallMesh: THREE.Mesh | undefined;

  if (spec.water) {
    const wl = spec.water.waterLevel;
    const isWet = (k: number) => hs[k] < wl - 0.008;

    // Two-pass chamfer shore distance so surf breakers follow the curved cove
    const INF = 1e6;
    const shoreDist = new Float32Array((N + 1) * (N + 1)).fill(INF);
    for (let iz = 0; iz <= N; iz++) {
      for (let ix = 0; ix <= N; ix++) {
        const k = iz * (N + 1) + ix;
        if (!isWet(k)) shoreDist[k] = 0;
      }
    }
    for (let iz = 0; iz <= N; iz++) {
      for (let ix = 0; ix <= N; ix++) {
        const k = iz * (N + 1) + ix;
        let d = shoreDist[k];
        if (ix > 0) d = Math.min(d, shoreDist[k - 1] + 1);
        if (iz > 0) d = Math.min(d, shoreDist[k - (N + 1)] + 1);
        if (ix > 0 && iz > 0) d = Math.min(d, shoreDist[k - N - 2] + 1.414);
        shoreDist[k] = d;
      }
    }
    for (let iz = N; iz >= 0; iz--) {
      for (let ix = N; ix >= 0; ix--) {
        const k = iz * (N + 1) + ix;
        let d = shoreDist[k];
        if (ix < N) d = Math.min(d, shoreDist[k + 1] + 1);
        if (iz < N) d = Math.min(d, shoreDist[k + (N + 1)] + 1);
        if (ix < N && iz < N) d = Math.min(d, shoreDist[k + N + 2] + 1.414);
        shoreDist[k] = d;
      }
    }

    const wPos: number[] = [];
    const wDepth: number[] = [];
    const wShore: number[] = [];
    const wEdge: number[] = [];
    const wIdx: number[] = [];
    const vertMap = new Int32Array((N + 1) * (N + 1)).fill(-1);
    const stepSize = (half * 2) / N;

    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const ks = [
          iz * (N + 1) + ix,
          iz * (N + 1) + (ix + 1),
          (iz + 1) * (N + 1) + ix,
          (iz + 1) * (N + 1) + (ix + 1),
        ];
        if (!ks.some(isWet)) continue;
        const cIds: number[] = [];
        for (const k of ks) {
          if (vertMap[k] === -1) {
            vertMap[k] = wPos.length / 3;
            const ixk = k % (N + 1);
            const izk = Math.floor(k / (N + 1));
            const uAbs = Math.abs(-1 + (2 * ixk) / N);
            const vAbs = Math.abs(-1 + (2 * izk) / N);
            wPos.push(xs[k], wl, zs[k]);
            wDepth.push(wl - hs[k]);
            wShore.push(clamp((shoreDist[k] * stepSize) / 2.2, 0, 1));
            wEdge.push(Math.max(uAbs, vAbs));
          }
          cIds.push(vertMap[k]);
        }
        wIdx.push(cIds[0], cIds[2], cIds[1], cIds[1], cIds[2], cIds[3]);
      }
    }

    if (wIdx.length > 0) {
      const wTopGeo = new THREE.BufferGeometry();
      wTopGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      wTopGeo.setAttribute('aDepth', new THREE.Float32BufferAttribute(wDepth, 1));
      wTopGeo.setAttribute('aShore', new THREE.Float32BufferAttribute(wShore, 1));
      wTopGeo.setAttribute('aEdge', new THREE.Float32BufferAttribute(wEdge, 1));
      wTopGeo.setIndex(wIdx);
      wTopGeo.computeVertexNormals();
      wTopGeo.computeBoundingSphere();

      waterTopMesh = new THREE.Mesh(wTopGeo, createHeroWaterTopMaterial(spec));
      waterTopMesh.renderOrder = 2;
      waterTopMesh.userData.noShadow = true;
      waterTopMesh.userData.isWaterSurface = true;
      waterTopMesh.userData.shaderHandlesTide = spec.water.tracksTide;
    }

    const wwPos: number[] = [];
    const wwUv: number[] = [];
    const wwIdx: number[] = [];
    const emitWaterWall = (edgeIndices: number[], flip: boolean) => {
      const m = edgeIndices.length - 1;
      for (let i = 0; i < m; i++) {
        const k0 = edgeIndices[i];
        const k1 = edgeIndices[i + 1];
        if (!isWet(k0) && !isWet(k1)) continue;
        const wet0 = isWet(k0);
        const wet1 = isWet(k1);
        const b0 = wet0 ? hs[k0] : wl;
        const b1 = wet1 ? hs[k1] : wl;
        const base = wwPos.length / 3;
        wwPos.push(xs[k0], b0, zs[k0], xs[k0], wl, zs[k0], xs[k1], b1, zs[k1], xs[k1], wl, zs[k1]);
        wwUv.push(i / m, 0, i / m, 1, (i + 1) / m, 0, (i + 1) / m, 1);
        if (flip) {
          if (wet0 && wet1) {
            wwIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
          } else if (wet0) {
            wwIdx.push(base, base + 2, base + 1);
          } else if (wet1) {
            wwIdx.push(base + 1, base + 2, base + 3);
          }
        } else if (wet0 && wet1) {
          wwIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        } else if (wet0) {
          wwIdx.push(base, base + 1, base + 2);
        } else if (wet1) {
          wwIdx.push(base + 1, base + 3, base + 2);
        }
      }
    };

    emitWaterWall(frontEdge, true);
    emitWaterWall(backEdge, false);
    emitWaterWall(rightEdge, false);
    emitWaterWall(leftEdge, true);

    if (wwIdx.length > 0) {
      const wWallGeo = new THREE.BufferGeometry();
      wWallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wwPos, 3));
      wWallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wwUv, 2));
      wWallGeo.setIndex(wwIdx);
      wWallGeo.computeVertexNormals();
      wWallGeo.computeBoundingSphere();

      waterWallMesh = new THREE.Mesh(wWallGeo, createHeroWaterWallMaterial(spec));
      waterWallMesh.renderOrder = 3;
      waterWallMesh.userData.noShadow = true;
    }
  }

  return {
    terrainMesh,
    waterTopMesh,
    waterWallMesh,
    pedestalGroup,
    plinthOutlineGeo: getPlinthRingOutlineGeometry(sil, half),
    plinthOutlineY: baseY - 0.02,
    plinthTrimGeo: getPlinthTrimGeometry(sil, half),
    plinthTrimY: baseY + 0.006,
    standOutline: skirtPts,
    waterLevel: spec.water?.waterLevel,
    groundHeightAt,
  };
}

/**
 * Attaches built plinth meshes to a landmark group and registers metadata so
 * CitylitEngine adapts the glowing plinth collar to this site's silhouette.
 */
export function attachPilotPlinthToGroup(group: THREE.Group, built: BuiltPilotPlinth): void {
  group.add(built.terrainMesh);
  group.add(built.pedestalGroup);
  if (built.waterTopMesh) group.add(built.waterTopMesh);
  if (built.waterWallMesh) group.add(built.waterWallMesh);
  group.userData.plinthOutlineGeo = built.plinthOutlineGeo;
  group.userData.plinthOutlineY = built.plinthOutlineY;
  group.userData.plinthTrimGeo = built.plinthTrimGeo;
  group.userData.plinthTrimY = built.plinthTrimY;
  group.userData.standOutline = built.standOutline;
  // The stand is the container, not the content: it must never be scaled by
  // the fit-to-stand pass, nor counted as content that has to fit inside it.
  built.terrainMesh.userData.standGeometry = true;
  built.pedestalGroup.userData.standGeometry = true;
  built.pedestalGroup.traverse((obj) => {
    obj.userData.standGeometry = true;
  });
  if (built.waterTopMesh) built.waterTopMesh.userData.standGeometry = true;
  if (built.waterWallMesh) built.waterWallMesh.userData.standGeometry = true;
}

/** Helper to sample deterministic surface color noise for `topColorAt` callbacks. */
export function terrainSurfaceNoise(x: number, z: number): number {
  return noise2(x * 0.9, z * 0.9) * 0.65 + noise2(x * 2.4 + 4.2, z * 2.4 - 1.8) * 0.35;
}

export { clamp };
