import * as THREE from 'three';
import type { MoonPhaseInfo } from '../lib/lunarPhase';
import { TIDE_CENTER_OFFSET, TIDE_HALF_AMPLITUDE } from '../lib/tide';
import { getSoftTexture } from './shaders';

export interface CoastalTideIndicatorHandle {
  group: THREE.Group;
  waterBaseY: number;
  update: (opts: {
    tideOffset: number;
    lunar: MoonPhaseInfo;
    elapsed: number;
    nightStrength: number;
    moonRadiance: number;
    isStudio: boolean;
    dt: number;
    motionScale: number;
    immediate?: boolean;
  }) => void;
  dispose: () => void;
}

const CANDIDATE_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [3.6, 5.1],
  [-3.6, 5.1],
  [4.8, 4.4],
  [-4.8, 4.4],
  [2.4, 5.5],
  [-2.4, 5.5],
  [5.4, 2.8],
  [-5.4, 2.8],
  [4.9, 5.2],
  [-4.9, 5.2],
  [5.7, 0.8],
  [-5.7, 0.8],
  [5.2, -2.6],
  [-5.2, -2.6],
  [3.9, -4.8],
  [-3.9, -4.8],
  [6.1, 3.8],
  [-6.1, 3.8],
  [1.4, 5.9],
  [-1.4, 5.9],
];

const CLEARANCE_SAMPLES: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.42, 0],
  [-0.42, 0],
  [0, 0.42],
  [0, -0.42],
];

function createTideBoardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f3efe6';
    ctx.fillRect(0, 0, 128, 512);

    // Dark maritime enamel border
    ctx.strokeStyle = '#1f2b38';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 120, 504);

    // Color-coded tide zones along left margin: low (teal), mid (sand), high (amber-red)
    ctx.fillStyle = '#2d7a89';
    ctx.fillRect(10, 352, 18, 148);
    ctx.fillStyle = '#4f99b8';
    ctx.fillRect(10, 186, 18, 166);
    ctx.fillStyle = '#d96b43';
    ctx.fillRect(10, 16, 18, 170);

    // Graduated metric ticks (0.0m to 2.5m)
    const labels = ['2.5', '2.0', '1.5', '1.0', '0.5', '0.0'];
    ctx.font = 'bold 28px monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 20; i++) {
      const y = 38 + (i / 20) * 436;
      const isMajor = i % 4 === 0;
      ctx.fillStyle = '#16202b';
      ctx.fillRect(28, Math.round(y) - (isMajor ? 3 : 1), isMajor ? 34 : 18, isMajor ? 6 : 3);
      if (isMajor) {
        const label = labels[Math.round(i / 4)] ?? '';
        ctx.fillText(label, 114, y);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Locate an unobstructed shallow coastal water coordinate inside the plinth basin
 * so the tide gauge rests securely on the seabed without intersecting cliffs or piers.
 */
export function findCoastalTideAnchor(
  group: THREE.Object3D,
  waterMeshes: readonly THREE.Mesh[],
  maxExtent = 6.5
): { x: number; z: number; waterY: number } | null {
  if (waterMeshes.length === 0) return null;
  group.updateMatrixWorld(true);

  const waterSet = new Set<THREE.Object3D>(waterMeshes);
  const solidMeshes: THREE.Mesh[] = [];
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (
      waterSet.has(obj) ||
      obj.userData.isWaterSurface ||
      obj.userData.tracksCoastalTide ||
      obj.userData.isCoastalTideIndicator
    ) {
      return;
    }
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (mat && mat.transparent && mat.opacity < 0.45) return;
    solidMeshes.push(obj);
  });

  const ray = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);
  const invRoot = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const localPt = new THREE.Vector3();

  for (const [cx, cz] of CANDIDATE_OFFSETS) {
    if (Math.abs(cx) > maxExtent || Math.abs(cz) > maxExtent) continue;

    // Sample in group-local space transformed to world for accurate raycasts
    localPt.set(cx, 12, cz).applyMatrix4(group.matrixWorld);
    origin.copy(localPt);
    ray.set(origin, down);

    const waterHits = ray.intersectObjects(waterMeshes as THREE.Mesh[], false);
    if (waterHits.length === 0) continue;
    const hitWorld = waterHits[0].point.clone().applyMatrix4(invRoot);
    const waterY = hitWorld.y;

    let blocked = false;
    for (const [ox, oz] of CLEARANCE_SAMPLES) {
      localPt.set(cx + ox, 12, cz + oz).applyMatrix4(group.matrixWorld);
      ray.set(localPt, down);
      const solidHits = ray.intersectObjects(solidMeshes, false);
      if (solidHits.length > 0) {
        const solidLocalY = solidHits[0].point.clone().applyMatrix4(invRoot).y;
        if (solidLocalY >= waterY - 0.025) {
          blocked = true;
          break;
        }
      }
    }
    if (!blocked) {
      return { x: cx, z: cz, waterY };
    }
  }

  // Fallback for sites whose broad sea surface is present at front-right corner
  localPt.set(5.4, 12, 5.4).applyMatrix4(group.matrixWorld);
  ray.set(localPt, down);
  const fallbackHits = ray.intersectObjects(waterMeshes as THREE.Mesh[], false);
  if (fallbackHits.length > 0) {
    const waterY = fallbackHits[0].point.clone().applyMatrix4(invRoot).y;
    return { x: 5.4, z: 5.4, waterY };
  }
  return null;
}

/**
 * Creates a composite 3D coastal marine tide level indicator (graduated enamel board
 * on a weathered harbour piling, animated rising/ebbing brass pointer collar, tethered
 * cardinal tide buoy, nocturnal lantern beacon, and moon-radiance waterline halo).
 */
export function createCoastalTideIndicator(waterBaseY: number): CoastalTideIndicatorHandle {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const group = new THREE.Group();
  group.name = 'coastal-tide-indicator';
  group.userData.isCoastalTideIndicator = true;
  group.userData.noShadow = true;

  const seabedY = Math.min(-0.08, waterBaseY - 0.14);
  const gaugeBottomY = waterBaseY - 0.05;
  const gaugeTopY = waterBaseY + 0.52;
  const postHeight = gaugeTopY - seabedY + 0.06;

  // Materials — varied coastal maritime PBR palette
  const concreteMat = track(
    new THREE.MeshStandardMaterial({ color: '#6b6f75', roughness: 0.92, metalness: 0.04 })
  );
  const timberMat = track(
    new THREE.MeshStandardMaterial({ color: '#5c4634', roughness: 0.84, metalness: 0.08 })
  );
  const ironMat = track(
    new THREE.MeshStandardMaterial({ color: '#262d36', roughness: 0.42, metalness: 0.78 })
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.28, metalness: 0.86 })
  );
  const signalMat = track(
    new THREE.MeshStandardMaterial({
      color: '#e5543c',
      emissive: new THREE.Color('#ff7b47'),
      emissiveIntensity: 0.18,
      roughness: 0.36,
      metalness: 0.22,
    })
  );
  const boardTex = track(createTideBoardTexture());
  const boardMat = track(
    new THREE.MeshStandardMaterial({
      map: boardTex,
      roughness: 0.46,
      metalness: 0.08,
    })
  );
  const beaconMat = track(
    new THREE.MeshStandardMaterial({
      color: '#aee6ff',
      emissive: new THREE.Color('#66d8ff'),
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.15,
    })
  );
  const buoyHullMat = track(
    new THREE.MeshStandardMaterial({ color: '#d96238', roughness: 0.38, metalness: 0.18 })
  );
  const rippleMat = track(
    new THREE.MeshBasicMaterial({
      map: getSoftTexture(),
      color: '#9ee4ff',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  // 1. Concrete mooring footing seated on seabed
  const baseGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 0.12, 12));
  const baseMesh = new THREE.Mesh(baseGeo, concreteMat);
  baseMesh.position.y = seabedY + 0.06;
  group.add(baseMesh);

  // 2. Weathered timber harbour piling post
  const postGeo = track(new THREE.CylinderGeometry(0.045, 0.052, postHeight, 10));
  const postMesh = new THREE.Mesh(postGeo, timberMat);
  postMesh.position.y = seabedY + postHeight * 0.5;
  group.add(postMesh);

  // 3. Lower & upper wrought-iron collar brackets
  const collarGeo = track(new THREE.CylinderGeometry(0.056, 0.056, 0.036, 12));
  const collarLow = new THREE.Mesh(collarGeo, ironMat);
  collarLow.position.y = waterBaseY + 0.08;
  const collarHigh = new THREE.Mesh(collarGeo, ironMat);
  collarHigh.position.y = gaugeTopY - 0.04;
  group.add(collarLow, collarHigh);

  // 4. Enamel graduated tide scale board mounted on front face of piling
  const boardHeight = gaugeTopY - gaugeBottomY;
  const boardBackGeo = track(new THREE.BoxGeometry(0.13, boardHeight + 0.02, 0.022));
  const boardBack = new THREE.Mesh(boardBackGeo, ironMat);
  boardBack.position.set(0, gaugeBottomY + boardHeight * 0.5, 0.05);
  group.add(boardBack);

  const boardFaceGeo = track(new THREE.PlaneGeometry(0.112, boardHeight));
  const boardFace = new THREE.Mesh(boardFaceGeo, boardMat);
  boardFace.position.set(0, gaugeBottomY + boardHeight * 0.5, 0.063);
  group.add(boardFace);

  // 5. Animated sliding tide-level brass ring + high-visibility vermilion pointer fins
  const sliderGroup = new THREE.Group();
  const sliderRingGeo = track(new THREE.TorusGeometry(0.068, 0.015, 8, 16));
  sliderRingGeo.rotateX(Math.PI / 2);
  const sliderRing = new THREE.Mesh(sliderRingGeo, brassMat);
  const pointerGeo = track(new THREE.BoxGeometry(0.16, 0.022, 0.034));
  const pointerBar = new THREE.Mesh(pointerGeo, signalMat);
  pointerBar.position.z = 0.042;
  sliderGroup.add(sliderRing, pointerBar);
  sliderGroup.position.y = waterBaseY + 0.18;
  group.add(sliderGroup);

  // 6. Top iron lantern hood + glowing coastal status beacon cap
  const hoodGeo = track(new THREE.CylinderGeometry(0.065, 0.054, 0.04, 10));
  const hoodMesh = new THREE.Mesh(hoodGeo, ironMat);
  hoodMesh.position.y = gaugeTopY + 0.06;
  const lanternGeo = track(new THREE.SphereGeometry(0.042, 12, 10));
  const lanternMesh = new THREE.Mesh(lanternGeo, beaconMat);
  lanternMesh.position.y = gaugeTopY + 0.105;
  group.add(hoodMesh, lanternMesh);

  // 7. Tethered floating harbour tide-buoy riding directly on waterY + tideOffset
  const buoyGroup = new THREE.Group();
  buoyGroup.position.set(0.28, waterBaseY, 0.18);
  const buoyFloatGeo = track(new THREE.CylinderGeometry(0.088, 0.072, 0.075, 14));
  const buoyFloat = new THREE.Mesh(buoyFloatGeo, buoyHullMat);
  buoyFloat.position.y = 0.01;
  const buoyCollarGeo = track(new THREE.CylinderGeometry(0.04, 0.065, 0.07, 10));
  const buoyCollar = new THREE.Mesh(buoyCollarGeo, brassMat);
  buoyCollar.position.y = 0.075;
  const buoyLightGeo = track(new THREE.SphereGeometry(0.026, 10, 8));
  const buoyLight = new THREE.Mesh(buoyLightGeo, beaconMat);
  buoyLight.position.y = 0.125;
  buoyGroup.add(buoyFloat, buoyCollar, buoyLight);
  group.add(buoyGroup);

  // 8. Soft moonlit/tide-ring waterline glow collar around post & buoy
  const ringGeo = track(new THREE.RingGeometry(0.09, 0.34, 24));
  ringGeo.rotateX(-Math.PI / 2);
  const tideRing = new THREE.Mesh(ringGeo, rippleMat);
  tideRing.position.y = waterBaseY + 0.012;
  tideRing.renderOrder = 4;
  group.add(tideRing);

  group.traverse((obj) => {
    obj.userData.isCoastalTideIndicator = true;
    obj.userData.noShadow = true;
  });

  const minExpectedOffset = TIDE_CENTER_OFFSET - TIDE_HALF_AMPLITUDE * 1.24;
  const maxExpectedOffset = TIDE_CENTER_OFFSET + TIDE_HALF_AMPLITUDE * 1.24;
  let currentNormalizedTide = 0.5;
  let currentRingScale = 1;

  const moonColFull = new THREE.Color('#9ce4ff');
  const moonColNew = new THREE.Color('#5c82a8');
  const signalWarm = new THREE.Color('#f5a64a');
  const signalHigh = new THREE.Color('#5fe3ff');

  return {
    group,
    waterBaseY,
    update({
      tideOffset,
      lunar,
      elapsed,
      nightStrength,
      moonRadiance,
      isStudio,
      dt,
      motionScale,
      immediate = false,
    }) {
      group.visible = !isStudio;
      if (isStudio) return;

      const span = Math.max(1e-4, maxExpectedOffset - minExpectedOffset);
      const targetNorm = THREE.MathUtils.clamp((tideOffset - minExpectedOffset) / span, 0, 1);
      const dampRate = immediate || motionScale === 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) * 6.5);
      currentNormalizedTide += (targetNorm - currentNormalizedTide) * dampRate;

      const swell = motionScale === 0 ? 0 : Math.sin(elapsed * 2.1) * 0.006 * motionScale;
      const slideY = THREE.MathUtils.lerp(
        gaugeBottomY + 0.05,
        gaugeTopY - 0.06,
        currentNormalizedTide
      );
      sliderGroup.position.y = slideY + swell * 0.45;

      // Buoy floats on live water surface with gentle roll
      buoyGroup.position.y = waterBaseY + tideOffset + swell;
      if (motionScale > 0) {
        buoyGroup.rotation.z = Math.sin(elapsed * 1.65) * 0.075 * motionScale;
        buoyGroup.rotation.x = Math.cos(elapsed * 1.35) * 0.065 * motionScale;
      } else {
        buoyGroup.rotation.set(0, 0, 0);
      }

      // Waterline halo expands gently on high spring tides & pulses smoothly with ocean cadence
      const targetRingScale =
        0.88 + 0.34 * currentNormalizedTide + (lunar.tidalKind === 'Spring Tide' ? 0.14 : 0);
      currentRingScale += (targetRingScale - currentRingScale) * dampRate;
      const pulseFreq = 1.45 + currentNormalizedTide * 0.65;
      const pulseWave = motionScale === 0 ? 0.5 : 0.5 + 0.5 * Math.sin(elapsed * pulseFreq);
      const pulse = motionScale === 0 ? 1 : 0.94 + pulseWave * 0.16;
      tideRing.position.y = waterBaseY + tideOffset + 0.012;
      tideRing.scale.setScalar(currentRingScale * pulse);

      const mRad = THREE.MathUtils.clamp(moonRadiance, 0.12, 1);
      const nightGlow = THREE.MathUtils.clamp(nightStrength, 0, 1);
      rippleMat.color.copy(moonColNew).lerp(moonColFull, mRad);
      rippleMat.opacity =
        ((0.1 + 0.14 * currentNormalizedTide) * (1 - nightGlow * 0.3) +
          nightGlow * (0.14 + 0.28 * mRad)) *
        (0.84 + pulseWave * 0.3);

      // Lantern & pointer glow shift cyan on high/spring tides and amber on low/ebb tides
      beaconMat.color.copy(signalWarm).lerp(signalHigh, currentNormalizedTide);
      beaconMat.emissive.copy(beaconMat.color);
      beaconMat.emissiveIntensity =
        0.24 + nightGlow * (0.45 + 0.48 * mRad) + currentNormalizedTide * 0.24 + pulseWave * 0.28;
      signalMat.emissiveIntensity =
        0.16 + currentNormalizedTide * 0.28 + nightGlow * 0.22 + pulseWave * 0.16;
    },
    dispose() {
      for (let i = 0; i < disposables.length; i++) {
        disposables[i].dispose();
      }
      disposables.length = 0;
    },
  };
}
