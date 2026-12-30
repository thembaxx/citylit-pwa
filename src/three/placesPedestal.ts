import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SLICE_HALF } from '../data/placeSliceSpecs.ts';
import {
  formatDmsCoords,
  getDefaultBiomeSkirtColor,
  PILOT_PLINTH_SPECS,
} from '../lib/plinthProfiles.ts';
import type { LandmarkMeta } from '../types/citylit';
import {
  getBrushedNormalTexture,
  getBrushedRoughnessTexture,
  normalMapsActive,
  prepareCanvasTexture,
} from './shaders';

/** Vertical span of the sculpted museum pedestal beneath each Places slice (`baseY = 0`). */
export const PLACES_PEDESTAL_SKIRT_TOP_Y = 0.004;
export const PLACES_PEDESTAL_REVEAL_Y = -0.02;
export const PLACES_PEDESTAL_CHAMFER_BOT_Y = -0.146;
export const PLACES_PEDESTAL_SKIRT_BOT_Y = -0.168;
/** World Y of the bottom of the 4 corner elastomer isolation pads. */
export const PLACES_PEDESTAL_BOTTOM_Y = -0.205;

export interface PlacesPedestalOptions {
  readonly half?: number;
  readonly baseY?: number;
  readonly title: string;
  readonly subtitle: string;
  readonly strataTopColor: string;
  readonly strataBottomColor: string;
  readonly landmarkMeta?: LandmarkMeta;
  readonly landmarkName?: string;
}

export interface BuiltPlacesPedestal {
  readonly group: THREE.Group;
  readonly focusTrimGeo: THREE.BufferGeometry;
  readonly focusTrimY: number;
  readonly materials: THREE.Material[];
  readonly disposables: Array<{ dispose: () => void }>;
}

interface PedestalPalette {
  readonly skirtColor: string;
  readonly plateFrameColor: string;
  readonly plateBgColor: string;
  readonly plateTextColor: string;
}

function resolvePedestalPalette(opts: PlacesPedestalOptions): PedestalPalette {
  const key = opts.landmarkName ?? opts.landmarkMeta?.k;
  const pilot = key ? PILOT_PLINTH_SPECS[key] : undefined;
  if (pilot) {
    return {
      skirtColor: pilot.strata.skirtColor,
      plateFrameColor: pilot.strata.plateFrameColor,
      plateBgColor: pilot.strata.plateBgColor,
      plateTextColor: pilot.strata.plateTextColor,
    };
  }
  const biome = opts.landmarkMeta?.biome ?? 'urban';
  const skirtColor = getDefaultBiomeSkirtColor(biome);
  switch (biome) {
    case 'coastal':
      return {
        skirtColor,
        plateFrameColor: '#b49254',
        plateBgColor: '#222830',
        plateTextColor: '#e4d8bd',
      };
    case 'savannah':
    case 'desert':
      return {
        skirtColor,
        plateFrameColor: '#ba924e',
        plateBgColor: '#2c221b',
        plateTextColor: '#e8d9b8',
      };
    default:
      return {
        skirtColor,
        plateFrameColor: '#b88e4a',
        plateBgColor: '#23262c',
        plateTextColor: '#e5dac0',
      };
  }
}

function toMergeable(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.color) g.deleteAttribute('color');
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

interface PedestalStaticGeos {
  readonly trimGeo: THREE.BufferGeometry;
  readonly undersidePanelGeo: THREE.BufferGeometry;
  readonly undersideFrameGeo: THREE.BufferGeometry;
  readonly undersideRibsGeo: THREE.BufferGeometry;
  readonly plaqueBackingGeo: THREE.BufferGeometry;
  readonly plaqueCradleGeo: THREE.BufferGeometry;
  readonly plaqueFaceGeo: THREE.BufferGeometry;
  readonly focusTrimGeo: THREE.BufferGeometry;
}

const staticGeoCache = new Map<string, PedestalStaticGeos>();

/** Corner coordinates of a square loop of half-size `h` in CCW order viewed from above (+Y). */
function squareRing(h: number): Array<[number, number]> {
  return [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
}

function makeBandGeo(
  halfOuter: number,
  yCenter: number,
  height: number,
  thick: number
): THREE.BufferGeometry {
  const h = halfOuter + thick;
  const hi = halfOuter - 0.008;
  const yTop = yCenter + height * 0.5;
  const yBot = yCenter - height * 0.5;
  const outer = squareRing(h);
  const inner = squareRing(hi);
  const pos: number[] = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const [ox0, oz0] = outer[i];
    const [ox1, oz1] = outer[j];
    const [ix0, iz0] = inner[i];
    const [ix1, iz1] = inner[j];
    // Outward vertical face (CCW from outside)
    pos.push(ox0, yBot, oz0, ox0, yTop, oz0, ox1, yBot, oz1);
    pos.push(ox1, yBot, oz1, ox0, yTop, oz0, ox1, yTop, oz1);
    // Top bevel ledge
    pos.push(ox0, yTop, oz0, ix0, yTop, iz0, ox1, yTop, oz1);
    pos.push(ox1, yTop, oz1, ix0, yTop, iz0, ix1, yTop, iz1);
    // Bottom return ledge
    pos.push(ox0, yBot, oz0, ox1, yBot, oz1, ix0, yBot, iz0);
    pos.push(ox1, yBot, oz1, ix1, yBot, iz1, ix0, yBot, iz0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function buildFocusTrimGeometry(half: number): THREE.BufferGeometry {
  const hIn = half + 0.003;
  const hOut = half + 0.026;
  const outer = squareRing(hOut);
  const inner = squareRing(hIn);
  const pos: number[] = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const [ox0, oz0] = outer[i];
    const [ox1, oz1] = outer[j];
    const [ix0, iz0] = inner[i];
    const [ix1, iz1] = inner[j];
    // Upward-facing perimeter trim strip (+Y normal)
    pos.push(ix0, 0, iz0, ox1, 0, oz1, ox0, 0, oz0);
    pos.push(ix0, 0, iz0, ix1, 0, iz1, ox1, 0, oz1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.userData.sharedResource = true;
  return g;
}

function getOrCreateStaticGeos(half: number): PedestalStaticGeos {
  const key = half.toFixed(3);
  const cached = staticGeoCache.get(key);
  if (cached) return cached;

  const halfReveal = half - 0.014;
  const halfChamfer = half - 0.098;
  const halfBot = half - 0.106;
  const revealY = PLACES_PEDESTAL_REVEAL_Y;
  const chamferY = PLACES_PEDESTAL_CHAMFER_BOT_Y;
  const botY = PLACES_PEDESTAL_SKIRT_BOT_Y;
  const spanY = revealY - chamferY;
  const midY = (revealY + chamferY) * 0.5;
  const slopeDist = Math.hypot(halfReveal - halfChamfer, spanY);
  const slopeAngle = Math.atan2(halfReveal - halfChamfer, spanY);
  const midHalf = (halfReveal + halfChamfer) * 0.5;

  // 1) Brushed-brass museum trim molding (1 merged draw call):
  //    upper shadow-reveal bezel, lower datum collar flange, 4 corner brackets,
  //    chamfered pilaster gusset ribs (skipping front center for the plaque), & rivets.
  const trimParts: THREE.BufferGeometry[] = [
    toMergeable(makeBandGeo(half, -0.009, 0.018, 0.014)),
    toMergeable(makeBandGeo(halfChamfer + 0.006, chamferY - 0.008, 0.024, 0.024)),
  ];

  // Pilaster gusset ribs along all 4 sides
  const sideRibOffsets = [-half * 0.72, -half * 0.24, half * 0.24, half * 0.72];
  const frontRibOffsets = [-half * 0.75, -half * 0.46, half * 0.46, half * 0.75];
  const addRib = (x: number, z: number, yaw: number) => {
    const rib = new THREE.BoxGeometry(0.036, slopeDist * 0.96, 0.024);
    rib.rotateX(slopeAngle);
    rib.rotateY(yaw);
    rib.translate(x, midY, z);
    trimParts.push(toMergeable(rib));
  };
  for (const offset of frontRibOffsets) addRib(offset, midHalf + 0.004, 0);
  for (const offset of sideRibOffsets) {
    addRib(offset, -(midHalf + 0.004), Math.PI);
    addRib(midHalf + 0.004, offset, Math.PI * 0.5);
    addRib(-(midHalf + 0.004), offset, -Math.PI * 0.5);
  }

  // 4 mitered corner chamfer brackets + corner fastener rivets
  const cornerSigns: ReadonlyArray<readonly [number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const [sx, sz] of cornerSigns) {
    const yaw = Math.atan2(sx, sz);
    const diagDist = Math.hypot(midHalf, midHalf) + 0.005;
    const cornerAngle = Math.atan2((halfReveal - halfChamfer) * Math.SQRT2, spanY);
    const bracket = new THREE.BoxGeometry(0.072, slopeDist * 0.98, 0.032);
    bracket.rotateX(cornerAngle);
    bracket.rotateY(yaw);
    bracket.translate(sx * diagDist * Math.SQRT1_2, midY, sz * diagDist * Math.SQRT1_2);
    trimParts.push(toMergeable(bracket));

    // Upper & lower domed brass rivets on each corner bracket
    for (const t of [0.16, 0.84]) {
      const rHalf = halfReveal + (halfChamfer - halfReveal) * t + 0.014;
      const ry = revealY + (chamferY - revealY) * t;
      trimParts.push(
        toMergeable(new THREE.SphereGeometry(0.011, 8, 6).translate(sx * rHalf, ry, sz * rHalf))
      );
    }
  }

  // Small rivets along the lower front collar flanking the nameplate
  for (const rx of [-half * 0.88, -half * 0.54, half * 0.54, half * 0.88]) {
    trimParts.push(
      toMergeable(
        new THREE.SphereGeometry(0.01, 8, 6)
          .scale(1, 1, 0.6)
          .translate(rx, chamferY - 0.008, halfChamfer + 0.03)
      )
    );
  }

  const trimGeo = mergeGeometries(trimParts, false)!;
  trimParts.forEach((p) => p.dispose());
  trimGeo.computeBoundingSphere();

  // 2) Engineered underside panel, isolation pads, brass perimeter frame, & cross-ribs
  const padOffset = halfBot * 0.84;
  const panelParts: THREE.BufferGeometry[] = [
    toMergeable(
      new THREE.PlaneGeometry(halfBot * 1.82, halfBot * 1.82)
        .rotateX(Math.PI * 0.5)
        .translate(0, botY - 0.003, 0)
    ),
  ];
  for (const [sx, sz] of cornerSigns) {
    panelParts.push(
      toMergeable(
        new THREE.CylinderGeometry(0.095, 0.106, 0.022, 16).translate(
          sx * padOffset,
          botY - 0.026,
          sz * padOffset
        )
      )
    );
  }
  const undersidePanelGeo = mergeGeometries(panelParts, false)!;
  panelParts.forEach((p) => p.dispose());
  undersidePanelGeo.computeBoundingSphere();

  // Perimeter underside frame band
  const fOuter = squareRing(halfBot * 0.96);
  const fInner = squareRing(halfBot * 0.86);
  const framePos: number[] = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const [ox0, oz0] = fOuter[i];
    const [ox1, oz1] = fOuter[j];
    const [ix0, iz0] = fInner[i];
    const [ix1, iz1] = fInner[j];
    framePos.push(ox0, botY - 0.004, oz0, ox1, botY - 0.004, oz1, ix0, botY - 0.004, iz0);
    framePos.push(ox1, botY - 0.004, oz1, ix1, botY - 0.004, iz1, ix0, botY - 0.004, iz0);
  }
  const undersideFrameGeo = new THREE.BufferGeometry();
  undersideFrameGeo.setAttribute('position', new THREE.Float32BufferAttribute(framePos, 3));
  undersideFrameGeo.computeVertexNormals();
  undersideFrameGeo.computeBoundingSphere();

  // Structural cross-ribs, diagonal gussets, central bronze maker medallion, & foot collars
  const ribParts: THREE.BufferGeometry[] = [
    toMergeable(new THREE.BoxGeometry(halfBot * 1.66, 0.016, 0.06).translate(0, botY - 0.01, 0)),
    toMergeable(new THREE.BoxGeometry(0.06, 0.016, halfBot * 1.66).translate(0, botY - 0.01, 0)),
    toMergeable(
      new THREE.BoxGeometry(halfBot * 1.85, 0.014, 0.042)
        .rotateY(Math.PI * 0.25)
        .translate(0, botY - 0.009, 0)
    ),
    toMergeable(
      new THREE.BoxGeometry(halfBot * 1.85, 0.014, 0.042)
        .rotateY(-Math.PI * 0.25)
        .translate(0, botY - 0.009, 0)
    ),
    toMergeable(new THREE.CylinderGeometry(0.24, 0.26, 0.018, 24).translate(0, botY - 0.011, 0)),
    toMergeable(
      new THREE.TorusGeometry(0.21, 0.012, 8, 24)
        .rotateX(Math.PI * 0.5)
        .translate(0, botY - 0.019, 0)
    ),
  ];
  for (const [sx, sz] of cornerSigns) {
    ribParts.push(
      toMergeable(
        new THREE.CylinderGeometry(0.128, 0.114, 0.018, 16).translate(
          sx * padOffset,
          botY - 0.012,
          sz * padOffset
        )
      )
    );
  }
  const undersideRibsGeo = mergeGeometries(ribParts, false)!;
  ribParts.forEach((p) => p.dispose());
  undersideRibsGeo.computeBoundingSphere();

  // 3) Beveled extruded octagonal nameplate frame + 4 corner rivets (tilted cleanly in plaqueGroup)
  const frameW = 1.06;
  const frameH = 0.19;
  const chamfer = 0.02;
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
        depth: 0.02,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
      }).translate(0, 0, -0.012)
    ),
  ];
  for (const [rx, ry] of [
    [-0.445, 0.056],
    [0.445, 0.056],
    [-0.445, -0.056],
    [0.445, -0.056],
  ]) {
    backingParts.push(
      toMergeable(new THREE.SphereGeometry(0.012, 10, 6).scale(1, 1, 0.55).translate(rx, ry, 0.016))
    );
  }
  const plaqueBackingGeo = mergeGeometries(backingParts, false)!;
  backingParts.forEach((p) => p.dispose());
  plaqueBackingGeo.computeBoundingSphere();

  // Solid cast-brass lectern cradle wedge seated strictly between the skirt face & plaque rear
  const cradleSide = new THREE.Shape();
  cradleSide.moveTo(half - 0.06, -0.024);
  cradleSide.lineTo(half + 0.026, -0.024);
  cradleSide.lineTo(half + 0.088, -0.156);
  cradleSide.lineTo(half - 0.115, -0.156);
  cradleSide.closePath();
  const plaqueCradleGeo = new THREE.ExtrudeGeometry(cradleSide, {
    depth: 0.86,
    bevelEnabled: false,
  });
  plaqueCradleGeo.translate(0, 0, -0.43);
  plaqueCradleGeo.rotateY(-Math.PI * 0.5);
  plaqueCradleGeo.computeVertexNormals();
  plaqueCradleGeo.computeBoundingSphere();

  const plaqueFaceGeo = new THREE.PlaneGeometry(0.985, 0.154);
  plaqueFaceGeo.computeBoundingSphere();

  const focusTrimGeo = buildFocusTrimGeometry(half);

  const built: PedestalStaticGeos = {
    trimGeo,
    undersidePanelGeo,
    undersideFrameGeo,
    undersideRibsGeo,
    plaqueBackingGeo,
    plaqueCradleGeo,
    plaqueFaceGeo,
    focusTrimGeo,
  };
  for (const geo of Object.values(built)) {
    geo.userData.sharedResource = true;
  }
  staticGeoCache.set(key, built);
  return built;
}

/**
 * Builds the 3-tier chamfered skirt with crisp faceted normals and vertex colors
 * blending the slice's strata palette into the biome museum base finish.
 */
function buildSkirtMesh(
  half: number,
  strataTopColor: string,
  strataBottomColor: string,
  skirtColor: string
): { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } {
  const halfReveal = half - 0.014;
  const halfChamfer = half - 0.098;
  const halfBot = half - 0.106;
  const tiers: Array<{ h: number; y: number }> = [
    { h: half, y: PLACES_PEDESTAL_SKIRT_TOP_Y },
    { h: halfReveal, y: PLACES_PEDESTAL_REVEAL_Y },
    { h: halfChamfer, y: PLACES_PEDESTAL_CHAMFER_BOT_Y },
    { h: halfBot, y: PLACES_PEDESTAL_SKIRT_BOT_Y },
  ];

  const pos: number[] = [];
  for (let t = 0; t < tiers.length - 1; t++) {
    const upper = squareRing(tiers[t].h);
    const lower = squareRing(tiers[t + 1].h);
    const yUp = tiers[t].y;
    const yLo = tiers[t + 1].y;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const [ux0, uz0] = upper[i];
      const [ux1, uz1] = upper[j];
      const [lx0, lz0] = lower[i];
      const [lx1, lz1] = lower[j];
      // Outward-facing quad split into 2 independent-normal triangles
      pos.push(lx0, yLo, lz0, ux0, yUp, uz0, lx1, yLo, lz1);
      pos.push(lx1, yLo, lz1, ux0, yUp, uz0, ux1, yUp, uz1);
    }
  }
  // Solid flat underside cap (-Y normal)
  const cap = squareRing(halfBot);
  const yCap = PLACES_PEDESTAL_SKIRT_BOT_Y;
  pos.push(cap[0][0], yCap, cap[0][1], cap[1][0], yCap, cap[1][1], cap[2][0], yCap, cap[2][1]);
  pos.push(cap[0][0], yCap, cap[0][1], cap[2][0], yCap, cap[2][1], cap[3][0], yCap, cap[3][1]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();

  // Blend strata tone at the top edge smoothly into the museum skirt finish below
  const vertCount = pos.length / 3;
  const colArr = new Float32Array(vertCount * 3);
  const cSkirt = new THREE.Color(skirtColor);
  const cGround = new THREE.Color(strataTopColor).lerp(new THREE.Color(strataBottomColor), 0.58);
  const tmpCol = new THREE.Color();
  const topY = PLACES_PEDESTAL_SKIRT_TOP_Y;
  const span = Math.max(0.001, topY - PLACES_PEDESTAL_SKIRT_BOT_Y);
  for (let vi = 0; vi < vertCount; vi++) {
    const vx = pos[vi * 3];
    const vy = pos[vi * 3 + 1];
    const vz = pos[vi * 3 + 2];
    const t = Math.min(1, Math.max(0, (topY - vy) / span));
    tmpCol.copy(cGround).lerp(cSkirt, Math.pow(t, 0.52));
    // Darken the upper shadow-reveal groove slightly so the cut strata block pops cleanly
    if (vy > PLACES_PEDESTAL_REVEAL_Y - 0.002 && vy < topY - 0.002) {
      tmpCol.multiplyScalar(0.76);
    }
    const grain =
      1 + 0.04 * Math.sin(vx * 9.3 + vz * 7.1) + 0.025 * Math.sin(vz * 18.7 - vx * 11.3);
    colArr[vi * 3] = Math.min(1, tmpCol.r * grain);
    colArr[vi * 3 + 1] = Math.min(1, tmpCol.g * grain);
    colArr[vi * 3 + 2] = Math.min(1, tmpCol.b * grain);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.34,
    envMapIntensity: 0.88,
  });
  mat.userData.noMicroDetail = true;
  return { geo, mat };
}

function fitCanvasFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  basePx: number,
  minPx: number,
  maxWidth: number,
  fontTemplate: (px: number) => string
): void {
  let px = basePx;
  ctx.font = fontTemplate(px);
  if (typeof ctx.measureText !== 'function') return;
  while (px > minPx && ctx.measureText(text).width > maxWidth) {
    px -= 2;
    ctx.font = fontTemplate(px);
  }
}

function createNameplateTexture(
  title: string,
  subtitle: string,
  palette: PedestalPalette
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 224;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = palette.plateBgColor;
  ctx.fillRect(0, 0, 1024, 224);

  // Brushed diagonal metallic sheen
  const sheen = ctx.createLinearGradient(0, 0, 1024, 224);
  sheen.addColorStop(0, 'rgba(255,255,255,0.10)');
  sheen.addColorStop(0.32, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(0.62, 'rgba(0,0,0,0.09)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.07)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 1024, 224);

  // Fine horizontal brushed grain lines
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < 224; y += 4) {
    ctx.fillRect(0, y, 1024, 1);
  }

  // Double engraved brass border frame
  ctx.strokeStyle = palette.plateFrameColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 996, 196);
  ctx.lineWidth = 3;
  ctx.strokeRect(34, 34, 956, 156);

  // Corner rosettes
  for (const [rx, ry] of [
    [58, 58],
    [966, 58],
    [58, 166],
    [966, 166],
  ]) {
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.arc(rx + 2, ry + 3, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.plateFrameColor;
    ctx.beginPath();
    ctx.arc(rx, ry, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Center hairline divider rule
  ctx.fillStyle = palette.plateFrameColor;
  ctx.fillRect(360, 118, 304, 2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const titleText = title.toUpperCase();
  ctx.fillStyle = palette.plateTextColor;
  fitCanvasFont(
    ctx,
    titleText,
    54,
    28,
    820,
    (px) => `700 ${px}px Georgia, "Times New Roman", serif`
  );
  ctx.fillText(titleText, 512, 76);

  ctx.fillStyle = palette.plateFrameColor;
  fitCanvasFont(
    ctx,
    subtitle,
    30,
    18,
    840,
    (px) => `600 ${px}px system-ui, -apple-system, sans-serif`
  );
  ctx.fillText(subtitle, 512, 154);

  const tex = prepareCanvasTexture(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a museum-grade display pedestal for a Places diorama slice matching the
 * landmark plinths in `plinthKit.ts`: 3-tier chamfered skirt, brushed-brass
 * trim molding with corner brackets and pilaster ribs, angled lectern nameplate
 * with 3D domed rivets, and engineered underside with elastomer isolation pads.
 */
export function buildPlacesPedestal(opts: PlacesPedestalOptions): BuiltPlacesPedestal {
  const half = opts.half ?? SLICE_HALF;
  const baseY = opts.baseY ?? 0;
  const palette = resolvePedestalPalette(opts);
  const geos = getOrCreateStaticGeos(half);

  const group = new THREE.Group();
  group.name = 'places-museum-pedestal';
  if (baseY !== 0) group.position.y = baseY;

  const disposables: Array<{ dispose: () => void }> = [];
  const materials: THREE.Material[] = [];

  // 1) Chamfered 3-tier skirt (per-slice geometry & vertex colors)
  const { geo: skirtGeo, mat: skirtMat } = buildSkirtMesh(
    half,
    opts.strataTopColor,
    opts.strataBottomColor,
    palette.skirtColor
  );
  disposables.push(skirtGeo);
  materials.push(skirtMat);
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.name = 'places-plinth-skirt';
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  skirtMesh.userData.noGroundHit = true;
  skirtMesh.userData.standGeometry = true;
  group.add(skirtMesh);

  // 2) Brushed-brass physical material shared across trim, rivets, plaque frame & underside ribs
  const brushedNorm = normalMapsActive() ? getBrushedNormalTexture() : null;
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: palette.plateFrameColor,
    roughness: 0.3,
    metalness: 0.84,
    anisotropy: 0.65,
    clearcoat: 0.22,
    clearcoatRoughness: 0.24,
    envMapIntensity: 1.45,
    ...(brushedNorm
      ? {
          normalMap: brushedNorm,
          normalScale: new THREE.Vector2(0.32, 0.32),
          roughnessMap: getBrushedRoughnessTexture(),
        }
      : {}),
  });
  brassMat.userData.noMicroDetail = true;
  materials.push(brassMat);

  const trimMesh = new THREE.Mesh(geos.trimGeo, brassMat);
  trimMesh.name = 'places-plinth-trim-molding';
  trimMesh.castShadow = true;
  trimMesh.receiveShadow = true;
  trimMesh.userData.noGroundHit = true;
  trimMesh.userData.standGeometry = true;
  group.add(trimMesh);

  // 3) Engineered underside & 4 corner isolation pads
  const undersidePanelMat = new THREE.MeshStandardMaterial({
    color: '#2a2f35',
    roughness: 0.78,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });
  undersidePanelMat.userData.noMicroDetail = true;
  materials.push(undersidePanelMat);

  const undersideGroup = new THREE.Group();
  undersideGroup.name = 'places-plinth-underside';
  const panelMesh = new THREE.Mesh(geos.undersidePanelGeo, undersidePanelMat);
  panelMesh.name = 'places-plinth-underside-panel';
  const frameMesh = new THREE.Mesh(geos.undersideFrameGeo, brassMat);
  frameMesh.name = 'places-plinth-underside-frame';
  const ribsMesh = new THREE.Mesh(geos.undersideRibsGeo, brassMat);
  ribsMesh.name = 'places-plinth-underside-ribs';
  for (const m of [panelMesh, frameMesh, ribsMesh]) {
    m.userData.noContactStamp = true;
    m.userData.noShadow = true;
    m.userData.noGroundHit = true;
    m.userData.standGeometry = true;
    undersideGroup.add(m);
  }
  group.add(undersideGroup);

  // 4) Engraved brass museum lectern nameplate with real 3D domed corner rivets
  const subtitle = opts.landmarkMeta
    ? `${opts.landmarkMeta.c}   ·   ${formatDmsCoords(opts.landmarkMeta.coords[0], opts.landmarkMeta.coords[1])}`
    : opts.subtitle;
  const plateTex = createNameplateTexture(opts.title, subtitle, palette);
  if (plateTex) disposables.push(plateTex);

  const plateFaceMat = new THREE.MeshStandardMaterial({
    ...(plateTex ? { map: plateTex } : { color: palette.plateBgColor }),
    roughness: 0.36,
    metalness: 0.34,
    envMapIntensity: 1.05,
  });
  plateFaceMat.userData.noMicroDetail = true;
  materials.push(plateFaceMat);

  const cradleMesh = new THREE.Mesh(geos.plaqueCradleGeo, brassMat);
  cradleMesh.name = 'places-plinth-nameplate-cradle';
  cradleMesh.userData.noContactStamp = true;
  cradleMesh.userData.noShadow = true;
  cradleMesh.userData.noGroundHit = true;
  cradleMesh.userData.standGeometry = true;
  group.add(cradleMesh);

  const plaqueGroup = new THREE.Group();
  plaqueGroup.name = 'places-plinth-nameplate';
  const backingMesh = new THREE.Mesh(geos.plaqueBackingGeo, brassMat);
  const faceMesh = new THREE.Mesh(geos.plaqueFaceGeo, plateFaceMat);
  faceMesh.position.z = 0.016;
  plaqueGroup.add(backingMesh, faceMesh);
  // Seated snugly against the cast-brass wedge cradle, angled upward toward the 3/4 camera
  plaqueGroup.position.set(0, -0.092, half + 0.056);
  plaqueGroup.rotation.x = -0.4;
  plaqueGroup.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.userData.noContactStamp = true;
      obj.userData.noShadow = true;
      obj.userData.noGroundHit = true;
      obj.userData.standGeometry = true;
    }
  });
  group.add(plaqueGroup);

  return {
    group,
    focusTrimGeo: geos.focusTrimGeo,
    focusTrimY: baseY + 0.006,
    materials,
    disposables,
  };
}
