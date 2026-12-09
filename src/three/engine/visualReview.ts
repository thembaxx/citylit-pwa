import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ResolvedTheme } from '../../types/citylit';
import type { SceneRenderer } from '../renderer/types';

export type VisualReviewMode = 'none' | 'neutral' | 'clay' | 'silhouette' | 'normals' | 'wireframe';

export interface VisualReviewHost {
  scene: THREE.Scene;
  renderer: SceneRenderer;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  heroRoot: THREE.Group;
  studioShadow: THREE.Mesh;
  getCurrentGroup: () => THREE.Group | null;
  getTheme: () => ResolvedTheme;
  setTheme: (theme: ResolvedTheme, immediate?: boolean) => void;
  computeFormBounds: (group: THREE.Group) => THREE.Box3;
  clearCameraGoal: () => void;
}

interface SavedCameraState {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  near: number;
  far: number;
  autoRotate: boolean;
  controlsEnabled: boolean;
  damping: boolean;
  dampingFactor: number;
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
  minAzimuthAngle: number;
  maxAzimuthAngle: number;
  rotateSpeed: number;
  zoomSpeed: number;
}

interface SavedSceneState {
  theme: ResolvedTheme;
  background: THREE.Scene['background'];
  fog: THREE.Scene['fog'];
  override: THREE.Material | null;
  shadows: boolean;
  camera: SavedCameraState;
}

/**
 * Manages temporary internal visual QA states (overdraw heatmap +
 * neutral/silhouette/normals/wireframe review modes) cleanly outside the main engine.
 */
export class VisualReviewController {
  mode: VisualReviewMode = 'none';
  overdrawActive = false;

  private readonly host: VisualReviewHost;
  private readonly reviewBg = new THREE.Color('#f7f7f4');
  private readonly sizeTmp = new THREE.Vector3();
  private readonly centerTmp = new THREE.Vector3();
  private readonly dirTmp = new THREE.Vector3();

  private overdrawMat: THREE.MeshBasicMaterial | null = null;
  private overdrawPrevBg: THREE.Scene['background'] = null;
  private overdrawPrevShadows = false;

  private savedRoot: SavedSceneState | null = null;
  private prevNonNeutralBg: THREE.Scene['background'] = null;
  private prevNonNeutralFog: THREE.Scene['fog'] = null;
  private prevNonNeutralOverride: THREE.Material | null = null;
  private prevNonNeutralShadows = false;
  private prevVisibility: Array<[THREE.Object3D, boolean]> = [];
  private prevMaterials: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];

  private clayMat: THREE.MeshStandardMaterial | null = null;
  private silhouetteMat: THREE.MeshBasicMaterial | null = null;
  private normalMat: THREE.MeshNormalMaterial | null = null;
  private wireframeMat: THREE.MeshBasicMaterial | null = null;

  constructor(host: VisualReviewHost) {
    this.host = host;
  }

  setOverdrawDebug(enabled: boolean): boolean {
    if (enabled && this.mode !== 'none') return false;
    if (this.overdrawActive === enabled) return false;
    this.overdrawActive = enabled;
    const { scene, renderer } = this.host;
    if (enabled) {
      this.overdrawMat ??= new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      this.overdrawPrevBg = scene.background;
      this.overdrawPrevShadows = renderer.shadowMap.enabled;
      scene.background = null;
      renderer.shadowMap.enabled = false;
      scene.overrideMaterial = this.overdrawMat;
    } else {
      scene.background = this.overdrawPrevBg;
      renderer.shadowMap.enabled = this.overdrawPrevShadows;
      scene.overrideMaterial = null;
    }
    return true;
  }

  setMode(mode: VisualReviewMode): boolean {
    if (mode === this.mode) return false;
    if (this.overdrawActive) this.setOverdrawDebug(false);

    const preserved = this.mode === 'none' ? null : this.savedRoot;
    if (this.mode !== 'none') this.exitCurrentMode(preserved);
    if (mode === 'none') return true;

    const rootState = preserved ?? this.captureSceneState();
    this.savedRoot = rootState;
    this.host.clearCameraGoal();
    this.mode = mode;

    if (mode === 'neutral' || mode === 'clay') {
      this.host.setTheme('studio', true);
      this.host.camera.fov = rootState.camera.fov;
      this.host.camera.updateProjectionMatrix();
    }
    this.isolateVisibility();
    if (mode === 'neutral') return true;

    this.applyOverrideMode(mode, rootState.camera.fov);
    return true;
  }

  isolateScene(): void {
    const { scene, heroRoot, studioShadow } = this.host;
    const currentGroup = this.host.getCurrentGroup();
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(this.reviewBg);
    } else {
      scene.background = this.reviewBg.clone();
    }
    scene.fog = null;
    for (const child of scene.children) {
      child.visible = child === heroRoot || (child as THREE.Light).isLight === true;
    }
    studioShadow.visible = false;
    for (const child of heroRoot.children) {
      child.visible = child === currentGroup;
    }
  }

  private captureSceneState(): SavedSceneState {
    const { scene, renderer, camera, controls } = this.host;
    return {
      theme: this.host.getTheme(),
      background:
        scene.background instanceof THREE.Color ? scene.background.clone() : scene.background,
      fog: scene.fog?.clone() ?? null,
      override: scene.overrideMaterial,
      shadows: renderer.shadowMap.enabled,
      camera: {
        position: camera.position.clone(),
        target: controls.target.clone(),
        fov: camera.fov,
        near: camera.near,
        far: camera.far,
        autoRotate: controls.autoRotate,
        controlsEnabled: controls.enabled,
        damping: controls.enableDamping,
        dampingFactor: controls.dampingFactor,
        minDistance: controls.minDistance,
        maxDistance: controls.maxDistance,
        minPolarAngle: controls.minPolarAngle,
        maxPolarAngle: controls.maxPolarAngle,
        minAzimuthAngle: controls.minAzimuthAngle,
        maxAzimuthAngle: controls.maxAzimuthAngle,
        rotateSpeed: controls.rotateSpeed,
        zoomSpeed: controls.zoomSpeed,
      },
    };
  }

  private restoreCamera(cam: SavedCameraState): void {
    const { camera, controls } = this.host;
    camera.position.copy(cam.position);
    controls.target.copy(cam.target);
    camera.fov = cam.fov;
    camera.near = cam.near;
    camera.far = cam.far;
    camera.updateProjectionMatrix();
    controls.autoRotate = cam.autoRotate;
    controls.enabled = cam.controlsEnabled;
    controls.enableDamping = cam.damping;
    controls.dampingFactor = cam.dampingFactor;
    controls.minDistance = cam.minDistance;
    controls.maxDistance = cam.maxDistance;
    controls.minPolarAngle = cam.minPolarAngle;
    controls.maxPolarAngle = cam.maxPolarAngle;
    controls.minAzimuthAngle = cam.minAzimuthAngle;
    controls.maxAzimuthAngle = cam.maxAzimuthAngle;
    controls.rotateSpeed = cam.rotateSpeed;
    controls.zoomSpeed = cam.zoomSpeed;
    controls.update();
  }

  private exitCurrentMode(preserved: SavedSceneState | null): void {
    const { scene, renderer } = this.host;
    if (this.mode !== 'neutral') {
      scene.background =
        this.prevNonNeutralBg instanceof THREE.Color
          ? this.prevNonNeutralBg.clone()
          : this.prevNonNeutralBg;
      scene.fog = this.prevNonNeutralFog?.clone() ?? null;
      scene.overrideMaterial = this.prevNonNeutralOverride;
      renderer.shadowMap.enabled = this.prevNonNeutralShadows;
    }
    for (const [mesh, material] of this.prevMaterials) {
      mesh.material = material;
      delete mesh.userData.citylitReviewOriginal;
    }
    this.prevMaterials = [];
    for (const [obj, visible] of this.prevVisibility) obj.visible = visible;
    this.prevVisibility = [];

    if ((this.mode === 'neutral' || this.mode === 'clay') && preserved) {
      this.host.setTheme(preserved.theme, true);
    }
    if (preserved) {
      scene.background =
        preserved.background instanceof THREE.Color
          ? preserved.background.clone()
          : preserved.background;
      scene.fog = preserved.fog?.clone() ?? null;
      scene.overrideMaterial = preserved.override;
      renderer.shadowMap.enabled = preserved.shadows;
      this.restoreCamera(preserved.camera);
    }
    this.savedRoot = null;
    this.mode = 'none';
  }

  private isolateVisibility(): void {
    const { scene, heroRoot, studioShadow } = this.host;
    const currentGroup = this.host.getCurrentGroup();
    this.prevVisibility = scene.children.map((c) => [c, c.visible]);
    for (const child of heroRoot.children) this.prevVisibility.push([child, child.visible]);
    for (const child of scene.children) {
      if (child !== heroRoot && child !== studioShadow && !(child as THREE.Light).isLight) {
        child.visible = false;
      }
    }
    for (const child of heroRoot.children) {
      if (child !== currentGroup) child.visible = false;
    }
  }

  private applyOverrideMode(
    mode: Exclude<VisualReviewMode, 'none' | 'neutral'>,
    baseFov: number
  ): void {
    const { scene, renderer, camera, controls } = this.host;
    const currentGroup = this.host.getCurrentGroup();

    this.prevNonNeutralBg =
      scene.background instanceof THREE.Color ? scene.background.clone() : scene.background;
    this.prevNonNeutralFog = scene.fog?.clone() ?? null;
    this.prevNonNeutralOverride = scene.overrideMaterial;
    this.prevNonNeutralShadows = renderer.shadowMap.enabled;

    scene.background = this.reviewBg.clone();
    scene.fog = null;
    renderer.shadowMap.enabled = mode === 'clay' ? this.prevNonNeutralShadows : false;
    controls.autoRotate = false;
    controls.enableDamping = false;

    const reviewMat =
      mode === 'clay'
        ? (this.clayMat ??= new THREE.MeshStandardMaterial({
            color: '#c6c2b8',
            roughness: 0.85,
            metalness: 0,
            side: THREE.DoubleSide,
          }))
        : mode === 'silhouette'
          ? (this.silhouetteMat ??= new THREE.MeshBasicMaterial({
              color: '#141820',
              side: THREE.DoubleSide,
              toneMapped: false,
            }))
          : mode === 'normals'
            ? (this.normalMat ??= new THREE.MeshNormalMaterial({
                side: THREE.DoubleSide,
                toneMapped: false,
              }))
            : (this.wireframeMat ??= new THREE.MeshBasicMaterial({
                color: '#333333',
                wireframe: true,
                side: THREE.DoubleSide,
                toneMapped: false,
              }));

    currentGroup?.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      this.prevMaterials.push([mesh, mesh.material]);
      if (mesh.userData.standGeometry) {
        this.prevVisibility.push([mesh, mesh.visible]);
        mesh.visible = false;
      } else {
        mesh.userData.citylitReviewOriginal = true;
        mesh.material = reviewMat;
      }
    });

    const bounds = currentGroup ? this.host.computeFormBounds(currentGroup) : null;
    if (!bounds || bounds.isEmpty()) return;

    const size = bounds.getSize(this.sizeTmp);
    const center = bounds.getCenter(this.centerTmp);
    const radius = Math.max(size.length() * 0.5, 0.1);
    const dir = this.dirTmp.copy(camera.position).sub(controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(11.5, 5, 13);
    dir.normalize();
    camera.fov = baseFov > 14 ? baseFov : 42;
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const dist = Math.max(radius / Math.tan(vFov / 2), radius / Math.tan(hFov / 2)) * 1.18;
    camera.near = 0.1;
    camera.far = Math.max(200, dist + radius * 4);
    camera.position.copy(center).addScaledVector(dir, dist);
    controls.target.copy(center);
    camera.updateProjectionMatrix();
    controls.update();
  }

  dispose(): void {
    this.setMode('none');
    if (this.overdrawActive) this.setOverdrawDebug(false);
    this.overdrawMat?.dispose();
    this.clayMat?.dispose();
    this.silhouetteMat?.dispose();
    this.normalMat?.dispose();
    this.wireframeMat?.dispose();
  }
}
