import * as THREE from 'three';
import { WU } from '../shaders';

export interface NightEmissiveSet {
  windows: THREE.MeshStandardMaterial[];
  lamps: THREE.MeshStandardMaterial[];
}

/** Collect cached window & lamp emissive material references once per mounted group. */
export function collectNightEmissives(
  root: THREE.Object3D,
  ringMat: THREE.Material
): NightEmissiveSet {
  const windows: THREE.MeshStandardMaterial[] = [];
  const lamps: THREE.MeshStandardMaterial[] = [];
  const seen = new Set<THREE.Material>([ringMat]);
  root.traverse((obj) => {
    const anyObj = obj as THREE.Object3D & { material?: THREE.Material | THREE.Material[] };
    if (!anyObj.material) return;
    const isLampObj = obj.userData.isStreetLamp === true;
    const mats = anyObj.material;
    if (Array.isArray(mats)) {
      for (let i = 0; i < mats.length; i++) classify(mats[i], isLampObj);
    } else {
      classify(mats, isLampObj);
    }
  });
  return { windows, lamps };

  function classify(mat: THREE.Material | undefined, isLampObj: boolean): void {
    if (!mat || seen.has(mat) || !(mat instanceof THREE.MeshStandardMaterial)) return;
    if (mat.userData.windowLit) {
      seen.add(mat);
      windows.push(mat);
    } else if (mat.userData.streetLampEmissive || isLampObj) {
      seen.add(mat);
      lamps.push(mat);
    }
  }
}

function updateAncestorsWorldMatrix(target: THREE.Object3D, stopAt: THREE.Object3D): void {
  const chain: THREE.Object3D[] = [];
  let cur: THREE.Object3D | null = target;
  while (cur && cur !== stopAt) {
    chain.push(cur);
    cur = cur.parent;
  }
  for (let i = chain.length - 1; i >= 0; i--) {
    chain[i].updateWorldMatrix(false, false);
  }
}

const VEHICLE_LIGHT_POOL_SIZE = 4;

/**
 * Shared headlight/taillight emitter pool and pooled moving PointLights for active
 * diorama vehicles. Avoids full scene-tree world-matrix rebuilds each night frame.
 */
export class VehicleNightLightRig {
  private readonly bulbGeo = new THREE.SphereGeometry(0.044, 8, 6);
  private readonly haloGeo = new THREE.PlaneGeometry(0.36, 0.36).rotateY(Math.PI / 2);
  private readonly headBulbMat: THREE.MeshStandardMaterial;
  private readonly tailBulbMat: THREE.MeshStandardMaterial;
  private readonly haloMat: THREE.ShaderMaterial;
  private readonly lightPool: THREE.PointLight[] = [];
  private readonly tmpLocal = new THREE.Vector3();
  activeVehicles: THREE.Object3D[] = [];
  mix = 0;

  constructor(scene: THREE.Scene) {
    this.bulbGeo.userData.sharedResource = true;
    this.haloGeo.userData.sharedResource = true;
    this.headBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff6d8',
      emissive: '#ffe7a6',
      emissiveIntensity: 0,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.headBulbMat.userData.sharedResource = true;
    this.tailBulbMat = new THREE.MeshStandardMaterial({
      color: '#ff4242',
      emissive: '#ff2222',
      emissiveIntensity: 0,
      roughness: 0.25,
      metalness: 0.1,
    });
    this.tailBulbMat.userData.sharedResource = true;
    this.haloMat = new THREE.ShaderMaterial({
      uniforms: {
        uNightMix: { value: 0 },
        uTime: WU.t,
        uDY: WU.dy,
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uNightMix, uTime, uDY;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          if (uDY < 90.0 && vWorldPos.y > uDY && vWorldPos.y < 14.0) discard;
          if (uNightMix <= 0.005) discard;
          float r = length((vUv - 0.5) * 2.0);
          if (r >= 1.0) discard;
          float shimmer = 0.9 + 0.1 * sin(uTime * 4.5 + vWorldPos.x * 2.3 + vWorldPos.z * 1.9);
          float glow = exp(-r * r * 4.8) * (1.0 - smoothstep(0.12, 1.0, r));
          float alpha = glow * uNightMix * shimmer * 0.42;
          gl_FragColor = vec4(vec3(1.0, 0.91, 0.66) * alpha * 1.6, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.haloMat.userData.sharedResource = true;
    this.haloMat.userData.noDissolve = true;

    for (let i = 0; i < VEHICLE_LIGHT_POOL_SIZE; i++) {
      const vl = new THREE.PointLight('#ffe8b6', 0, 2.5, 2);
      vl.castShadow = false;
      vl.userData.vehicleNightLight = true;
      scene.add(vl);
      this.lightPool.push(vl);
    }
  }

  private buildVehicleEmitter(): THREE.Group {
    const rig = new THREE.Group();
    rig.name = 'engine-vehicle-night-lights';
    for (const z of [-0.13, 0.13]) {
      const headBulb = new THREE.Mesh(this.bulbGeo, this.headBulbMat);
      headBulb.position.set(0.525, 0.13, z);
      headBulb.castShadow = false;
      headBulb.receiveShadow = false;
      headBulb.userData.noShadow = true;
      headBulb.userData.cannotReceiveAO = true;
      headBulb.userData.noDissolve = true;
      rig.add(headBulb);

      const halo = new THREE.Mesh(this.haloGeo, this.haloMat);
      halo.position.set(0.57, 0.13, z);
      halo.castShadow = false;
      halo.receiveShadow = false;
      halo.renderOrder = 4;
      halo.userData.noShadow = true;
      halo.userData.cannotReceiveAO = true;
      halo.userData.noDissolve = true;
      rig.add(halo);

      const tailBulb = new THREE.Mesh(this.bulbGeo, this.tailBulbMat);
      tailBulb.position.set(-0.525, 0.15, z);
      tailBulb.scale.setScalar(0.85);
      tailBulb.castShadow = false;
      tailBulb.receiveShadow = false;
      tailBulb.userData.noShadow = true;
      tailBulb.userData.cannotReceiveAO = true;
      tailBulb.userData.noDissolve = true;
      rig.add(tailBulb);
    }
    return rig;
  }

  spawn(
    root: THREE.Object3D | null,
    currentGroup: THREE.Object3D | null,
    nightMode: boolean
  ): void {
    const isCurrent = root === currentGroup;
    if (isCurrent) this.activeVehicles = [];
    if (!root) return;

    root.traverse((obj) => {
      if (obj.userData.isVehicle !== true) return;
      if (isCurrent) this.activeVehicles.push(obj);
      let rig = obj.getObjectByName('engine-vehicle-night-lights') as THREE.Group | undefined;
      if (nightMode && !rig) {
        rig = this.buildVehicleEmitter();
        obj.add(rig);
      }
      if (rig) {
        rig.visible = nightMode;
        obj.userData.nightLightRig = rig;
      }
    });
  }

  animate(params: {
    dt: number;
    immediate: boolean;
    motionScale: number;
    shaderTime: number;
    heroRoot: THREE.Group;
    currentGroup: THREE.Group | null;
    heroActive: boolean;
    nightMode: boolean;
    overcastBoost: number;
    lowPower: boolean;
  }): void {
    const {
      dt,
      immediate,
      motionScale,
      shaderTime,
      heroRoot,
      currentGroup,
      heroActive,
      nightMode,
      overcastBoost,
      lowPower,
    } = params;
    const targetMix = nightMode ? 1 : 0;
    const rate = immediate || motionScale === 0 ? 1 : Math.min(1, dt * 5.2);
    this.mix += (targetMix - this.mix) * rate;

    if (nightMode && heroActive && currentGroup) {
      let needsSync = this.activeVehicles.length === 0;
      for (let i = 0; !needsSync && i < this.activeVehicles.length; i++) {
        const rig = this.activeVehicles[i].userData.nightLightRig as THREE.Group | undefined;
        if (!rig || !rig.visible) needsSync = true;
      }
      if (needsSync) this.spawn(currentGroup, currentGroup, nightMode);
    } else if (!nightMode) {
      for (let i = 0; i < this.activeVehicles.length; i++) {
        const rig = this.activeVehicles[i].userData.nightLightRig as THREE.Group | undefined;
        if (rig && rig.visible) rig.visible = false;
      }
    }

    WU.vehicleNightLit.value = Math.min(1, Math.max(this.mix, overcastBoost));
    const shimmer = 0.92 + 0.08 * Math.sin(shaderTime * 4.8);
    const brakePulse = 0.85 + 0.15 * Math.sin(shaderTime * 2.1);
    this.headBulbMat.emissiveIntensity = this.mix * 2.1 * shimmer;
    this.tailBulbMat.emissiveIntensity = this.mix * 1.85 * brakePulse;
    this.haloMat.uniforms.uNightMix.value = this.mix;

    const activeLimit = lowPower ? Math.min(2, this.lightPool.length) : this.lightPool.length;
    if (heroActive && nightMode && this.activeVehicles.length > 0) {
      heroRoot.updateWorldMatrix(true, false);
    }

    for (let i = 0; i < this.lightPool.length; i++) {
      const vl = this.lightPool[i];
      const vehicle =
        heroActive && nightMode && i < activeLimit && i < this.activeVehicles.length
          ? this.activeVehicles[i]
          : undefined;
      if (vehicle && this.mix > 0.01) {
        updateAncestorsWorldMatrix(vehicle, heroRoot);
        this.tmpLocal.set(0.88, 0.24, 0).applyMatrix4(vehicle.matrixWorld);
        vl.position.copy(this.tmpLocal);
        const carPulse = 0.86 + 0.14 * Math.sin(shaderTime * (3.4 + i * 0.75) + i * 1.9);
        const goal = this.mix * 0.45 * carPulse;
        vl.intensity = immediate ? goal : vl.intensity + (goal - vl.intensity) * rate;
      } else {
        vl.intensity = immediate ? 0 : vl.intensity + (0 - vl.intensity) * rate;
      }
    }
  }

  dispose(): void {
    this.activeVehicles.length = 0;
    this.bulbGeo.dispose();
    this.haloGeo.dispose();
    this.headBulbMat.dispose();
    this.tailBulbMat.dispose();
    this.haloMat.dispose();
  }
}
