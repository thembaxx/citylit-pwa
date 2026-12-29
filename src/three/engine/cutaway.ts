import * as THREE from 'three';

interface ExplodeEntry {
  obj: THREE.Object3D;
  basePos: THREE.Vector3;
  dx: number;
  dy: number;
  dz: number;
}

/**
 * World-fixed cross-section reveal controller. Clips hero diorama materials
 * locally via a single reusable plane, lifts optional `explodePart` roofs to
 * expose interior halls/bowls, and displays a stylised sedimentary section cap
 * without mutating shared sky/marker/weather materials.
 */
export class CutawayController {
  readonly plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4);
  readonly capMat: THREE.ShaderMaterial;
  readonly capMesh: THREE.Mesh;
  private readonly clippedMaterials = new Set<THREE.Material>();
  private readonly explodeEntries: ExplodeEntry[] = [];
  private readonly sizeTmp = new THREE.Vector3();
  private readonly centerTmp = new THREE.Vector3();
  ready = false;
  amount = 0;
  private sliceRatio = 0.52;
  private targetSliceRatio = 0.52;
  private minZ = 0;
  private maxZ = 0;
  private frontZ = 1e4;
  private sectionZ = 0;

  constructor(scene: THREE.Scene) {
    this.capMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uAmount: { value: 0 },
        uTop: { value: new THREE.Color('#6c6355') },
        uBottom: { value: new THREE.Color('#241f1a') },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uAmount;
        uniform vec3 uTop, uBottom;
        void main() {
          float warp = sin(vUv.x * 9.0) * 0.018 + sin(vUv.x * 23.0 + 1.7) * 0.007;
          float y = vUv.y + warp;
          float bands = sin(y * 44.0) * 0.5 + 0.5;
          float seam = smoothstep(0.46, 0.5, bands) - smoothstep(0.5, 0.54, bands);
          vec3 col = mix(uBottom, uTop, clamp(y * 0.75 + bands * 0.25, 0.0, 1.0));
          col += vec3(0.14, 0.10, 0.07) * seam * 0.65;
          float rim = pow(clamp(1.0 - abs(vUv.x - 0.5) * 1.9, 0.0, 1.0), 0.75) * smoothstep(0.88, 1.0, vUv.y);
          col += vec3(0.32, 0.22, 0.10) * rim;
          float edge = smoothstep(0.0, 0.06, vUv.x) * (1.0 - smoothstep(0.94, 1.0, vUv.x))
                     * smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.96, 1.0, vUv.y));
          float vertical = (1.0 - smoothstep(0.3, 1.0, vUv.y));
          gl_FragColor = vec4(col, uAmount * (0.12 + 0.28 * vertical) * edge);
        }
      `,
    });
    this.capMat.userData.noDissolve = true;
    this.capMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.capMat);
    this.capMesh.visible = false;
    this.capMesh.renderOrder = 3;
    this.capMesh.frustumCulled = false;
    this.capMesh.userData.noShadow = true;
    this.capMesh.userData.cannotReceiveAO = true;
    scene.add(this.capMesh);
  }

  private resetExplodeEntries(): void {
    for (let i = 0; i < this.explodeEntries.length; i++) {
      const entry = this.explodeEntries[i];
      entry.obj.position.copy(entry.basePos);
    }
    this.explodeEntries.length = 0;
  }

  reset(): void {
    this.resetExplodeEntries();
    this.ready = false;
    this.amount = 0;
    this.capMesh.visible = false;
    this.capMat.uniforms.uAmount.value = 0;
    this.plane.constant = 1e4;
  }

  setSliceRatio(ratio: number, immediate = true): void {
    const clamped = THREE.MathUtils.clamp(Number.isFinite(ratio) ? ratio : 0.52, 0.15, 0.88);
    this.targetSliceRatio = clamped;
    if (immediate) {
      this.sliceRatio = clamped;
      this.syncSlicePlane();
    }
  }

  stepSlice(dt: number, motionScale: number): boolean {
    if (Math.abs(this.targetSliceRatio - this.sliceRatio) < 0.0005) {
      if (this.sliceRatio !== this.targetSliceRatio) {
        this.sliceRatio = this.targetSliceRatio;
        this.syncSlicePlane();
      }
      return false;
    }
    this.sliceRatio =
      motionScale === 0
        ? this.targetSliceRatio
        : THREE.MathUtils.damp(this.sliceRatio, this.targetSliceRatio, 10, Math.min(0.1, dt));
    this.syncSlicePlane();
    return true;
  }

  private syncSlicePlane(): void {
    if (this.maxZ > this.minZ) {
      this.sectionZ = this.minZ + (this.maxZ - this.minZ) * this.sliceRatio;
      if (this.amount > 0.01) {
        this.plane.constant = THREE.MathUtils.lerp(this.frontZ, this.sectionZ, this.amount);
        this.capMesh.position.z = this.plane.constant;
      }
    }
  }

  getSliceRatio(): number {
    return this.targetSliceRatio;
  }

  prepare(group: THREE.Group, heroBox: THREE.Box3): void {
    this.resetExplodeEntries();
    this.ready = false;
    this.amount = 0;
    this.capMesh.visible = false;
    this.capMat.uniforms.uAmount.value = 0;
    if (heroBox.isEmpty()) return;

    heroBox.getSize(this.sizeTmp);
    heroBox.getCenter(this.centerTmp);
    const sizeX = Math.max(1, this.sizeTmp.x);
    const sizeY = Math.max(0.8, this.sizeTmp.y);

    this.minZ = heroBox.min.z;
    this.maxZ = heroBox.max.z;
    this.frontZ = heroBox.max.z + Math.max(1, sizeX * 0.12);
    this.sectionZ = heroBox.min.z + this.sizeTmp.z * this.sliceRatio;
    this.plane.constant = this.frontZ;

    this.capMesh.scale.set(sizeX * 1.04, sizeY * 1.06, 1);
    this.capMesh.position.set(this.centerTmp.x, this.centerTmp.y, this.sectionZ);

    group.traverse((node) => {
      const part = node.userData.explodePart as
        | { dx?: number; dy?: number; dz?: number }
        | undefined;
      if (part) {
        this.explodeEntries.push({
          obj: node,
          basePos: node.position.clone(),
          dx: part.dx ?? 0,
          dy: part.dy ?? 0,
          dz: part.dz ?? 0,
        });
      }
      const anyNode = node as THREE.Object3D & {
        isMesh?: boolean;
        isPoints?: boolean;
        isLine?: boolean;
        material?: THREE.Material | THREE.Material[];
      };
      if (!anyNode.isMesh && !anyNode.isPoints && !anyNode.isLine) return;
      const mat = anyNode.material;
      if (!mat) return;
      if (Array.isArray(mat)) {
        for (let i = 0; i < mat.length; i++) this.clipMaterial(mat[i]);
      } else {
        this.clipMaterial(mat);
      }
    });
    this.ready = true;
  }

  private clipMaterial(material: THREE.Material): void {
    if (this.clippedMaterials.has(material)) return;
    this.clippedMaterials.add(material);
    material.clippingPlanes = [this.plane];
    material.needsUpdate = true;
  }

  /**
   * Attach the cutaway clip plane to a group's materials before its shaders are
   * warmed, so warm-up compiles the clipped program variants that the first
   * draw will use. Safe to call for a cached/prewarmed group.
   */
  clipGroup(group: THREE.Group): void {
    group.traverse((node) => {
      const anyNode = node as THREE.Object3D & {
        isMesh?: boolean;
        isPoints?: boolean;
        isLine?: boolean;
        material?: THREE.Material | THREE.Material[];
      };
      if (!anyNode.isMesh && !anyNode.isPoints && !anyNode.isLine) return;
      const mat = anyNode.material;
      if (!mat) return;
      if (Array.isArray(mat)) {
        for (let i = 0; i < mat.length; i++) this.clipMaterial(mat[i]);
      } else {
        this.clipMaterial(mat);
      }
    });
  }

  applyAmount(amount: number, heroVisible: boolean): void {
    this.amount = amount;
    this.plane.constant = THREE.MathUtils.lerp(this.frontZ, this.sectionZ, amount);
    this.capMesh.position.z = this.plane.constant;
    this.capMat.uniforms.uAmount.value = amount;
    this.capMesh.visible = amount > 0.01 && heroVisible;

    const ease = amount * amount * (3 - 2 * amount);
    for (let i = 0; i < this.explodeEntries.length; i++) {
      const entry = this.explodeEntries[i];
      entry.obj.position.set(
        entry.basePos.x + entry.dx * ease,
        entry.basePos.y + entry.dy * ease,
        entry.basePos.z + entry.dz * ease
      );
    }
  }

  dispose(): void {
    this.capMesh.parent?.remove(this.capMesh);
    this.capMesh.geometry.dispose();
    this.capMat.dispose();
    for (const mat of this.clippedMaterials) {
      mat.clippingPlanes = null;
    }
    this.clippedMaterials.clear();
  }
}
