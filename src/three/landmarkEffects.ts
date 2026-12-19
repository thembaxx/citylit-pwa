import * as THREE from 'three';
import { WU } from './shaders';

function markVfxObject(obj: THREE.Object3D, isMarine = false): void {
  obj.userData.noShadow = true;
  obj.userData.cannotReceiveAO = true;
  obj.userData.noDissolve = true;
  obj.userData.noGroundHit = true;
  obj.userData.noPhysicsObstacle = true;
  if (isMarine) {
    obj.userData.isCoastalMarineEffect = true;
  }
}

export interface VolumetricBeamOptions {
  color?: THREE.ColorRepresentation;
  opacity?: number;
  softBottom?: number;
  softTop?: number;
  dustStrength?: number;
}

/**
 * Soft additive volumetric light beam shader (lighthouse sweeps, oculus sun
 * shafts, waterfall mist columns) with grazing-angle Fresnel fade, axial end
 * feathering, subtle suspended dust-mote shimmer, and WebGPU TSL parity.
 */
export function createVolumetricBeamMaterial(
  opts: VolumetricBeamOptions = {}
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: WU.t,
      uDY: WU.dy,
      uColor: { value: new THREE.Color(opts.color ?? '#fff4b8') },
      uOpacity: { value: opts.opacity ?? 0.24 },
      uSoftBottom: { value: opts.softBottom ?? 0.22 },
      uSoftTop: { value: opts.softTop ?? 0.16 },
      uDust: { value: opts.dustStrength ?? 0.24 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uDY, uOpacity, uSoftBottom, uSoftTop, uDust;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0) discard;
        float facing = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.35);
        float axial = smoothstep(0.0, max(0.02, uSoftBottom), vUv.y)
                    * (1.0 - smoothstep(1.0 - max(0.02, uSoftTop), 1.0, vUv.y));
        float mote = 0.88 + uDust * sin(vUv.y * 16.0 - uTime * 0.95 + vWorldPos.x * 2.3)
                                  * cos(vUv.x * 12.0 + uTime * 0.65);
        float alpha = clamp(facing * axial * mote * uOpacity, 0.0, 0.85);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  mat.userData.citylitCompat = 'volumetricBeam';
  mat.userData.noDissolve = true;
  return mat;
}

export interface VesselWakeOptions {
  length?: number;
  width?: number;
  color?: THREE.ColorRepresentation;
  opacity?: number;
}

/**
 * Animated Kelvin V-wake ribbon anchored behind `boat()` hulls (which point +X
 * toward the bow and -X toward the stern).
 */
export function createVesselWake(opts: VesselWakeOptions = {}): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  tick: (t: number) => void;
} {
  const length = opts.length ?? 1.45;
  const width = opts.width ?? 0.68;
  const geo = new THREE.PlaneGeometry(length, width, 10, 6);
  geo.rotateX(-Math.PI / 2);

  // Remap planar strip into a stern-trailing diverging fan (-X from hull stern)
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i); // -length/2 .. +length/2
    const pz = pos.getZ(i); // -width/2 .. +width/2
    const uTail = (length * 0.5 - px) / length; // 0 near hull -> 1 far behind stern
    const fanScale = 0.24 + uTail * 0.95;
    pos.setXYZ(i, -0.34 - uTail * length, 0.02, pz * fanScale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: {
      uTime: { value: 0 },
      uDY: WU.dy,
      uColor: { value: new THREE.Color(opts.color ?? '#e4f7ff') },
      uOpacity: { value: opts.opacity ?? 0.58 },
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
      uniform float uTime, uDY, uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0) discard;
        // uv.x == 1 at hull attachment, 0 at trailing stern fade
        float tail = 1.0 - vUv.x;
        float across = abs(vUv.y - 0.5) * 2.0; // 0 centerline -> 1 outer V arm
        float arm = smoothstep(0.32, 0.72, across) * (1.0 - smoothstep(0.82, 1.0, across));
        float wash = (1.0 - smoothstep(0.0, 0.55, across)) * (1.0 - tail) * 0.45;
        float ripple = 0.55 + 0.45 * sin(tail * 26.0 - uTime * 3.8 + across * 3.0);
        float lenEnv = smoothstep(0.02, 0.16, tail) * (1.0 - smoothstep(0.55, 1.0, tail));
        float alpha = clamp((arm * ripple + wash) * lenEnv * uOpacity, 0.0, 0.85);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  material.userData.citylitCompat = 'vesselWake';
  material.userData.noDissolve = true;

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'vessel-kelvin-wake';
  mesh.renderOrder = 3;
  markVfxObject(mesh, true);
  mesh.userData.tracksCoastalTide = true;

  return {
    mesh,
    material,
    tick: (t: number) => {
      material.uniforms.uTime.value = t;
    },
  };
}

function createFishGeometry(): THREE.BufferGeometry {
  // Low-poly streamlined fusiform body + flared caudal fin oriented along +X forward
  const positions = new Float32Array([
    0.095,
    0.0,
    0.0, // 0: nose tip
    0.025,
    0.026,
    0.0, // 1: dorsal crest
    0.025,
    0.0,
    0.022, // 2: right flank
    0.025,
    -0.022,
    0.0, // 3: belly
    0.025,
    0.0,
    -0.022, // 4: left flank
    -0.055,
    0.01,
    0.0, // 5: tail peduncle top
    -0.055,
    -0.01,
    0.0, // 6: tail peduncle bottom
    -0.098,
    0.028,
    0.0, // 7: upper tail fin tip
    -0.098,
    -0.026,
    0.0, // 8: lower tail fin tip
  ]);
  const indices = [
    // Nose cone
    0, 2, 1, 0, 1, 4, 0, 4, 3, 0, 3, 2,
    // Body taper to peduncle
    1, 2, 5, 1, 5, 4, 4, 5, 6, 4, 6, 3, 3, 6, 2, 2, 6, 5,
    // Double-sided caudal fin blade
    5, 7, 8, 5, 8, 6, 5, 8, 7, 5, 6, 8,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export interface UnderwaterMarineLifeOptions {
  count?: number;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  minY: number;
  maxY: number;
  color?: THREE.ColorRepresentation;
  causticY?: number;
  causticRadius?: number;
  causticColor?: THREE.ColorRepresentation;
  causticOpacity?: number;
}

/**
 * Populates transparent cutaway coastal & reservoir bays with animated schooling
 * reef fish (`InstancedMesh`) and soft underwater floor caustic light ripples.
 */
export function createUnderwaterMarineLife(opts: UnderwaterMarineLifeOptions): {
  group: THREE.Group;
  fishMesh: THREE.InstancedMesh;
  tick: (t: number) => void;
} {
  const count = Math.max(4, Math.min(36, opts.count ?? 16));
  const group = new THREE.Group();
  group.name = 'underwater-marine-life';
  markVfxObject(group, true);

  const fishGeo = createFishGeometry();
  const fishMat = new THREE.MeshStandardMaterial({
    color: opts.color ?? '#9fd5df',
    roughness: 0.36,
    metalness: 0.25,
    flatShading: true,
  });
  fishMat.userData.noDissolve = true;

  const fishMesh = new THREE.InstancedMesh(fishGeo, fishMat, count);
  fishMesh.name = 'underwater-fish-school';
  markVfxObject(fishMesh, true);
  group.add(fishMesh);

  let causticMat: THREE.ShaderMaterial | null = null;
  if (typeof opts.causticY === 'number') {
    const r = opts.causticRadius ?? Math.min(opts.radiusX, opts.radiusZ) * 1.15;
    const causticGeo = new THREE.CircleGeometry(r, 36).rotateX(-Math.PI / 2);
    causticMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uDY: WU.dy,
        uColor: { value: new THREE.Color(opts.causticColor ?? '#8be8ee') },
        uOpacity: { value: opts.causticOpacity ?? 0.22 },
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
        uniform float uTime, uDY, uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0) discard;
          vec2 p = vUv * 2.0 - 1.0;
          float radial = 1.0 - smoothstep(0.35, 1.0, length(p));
          float w1 = sin(p.x * 11.0 + uTime * 1.4 + sin(p.y * 8.0 - uTime * 1.1));
          float w2 = cos(p.y * 12.0 - uTime * 1.2 + cos(p.x * 9.0 + uTime * 0.9));
          float web = pow(clamp(0.5 + 0.5 * w1 * w2, 0.0, 1.0), 3.0);
          float alpha = radial * web * uOpacity;
          if (alpha < 0.006) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    causticMat.userData.citylitCompat = 'seabedCaustics';
    causticMat.userData.noDissolve = true;
    const causticMesh = new THREE.Mesh(causticGeo, causticMat);
    causticMesh.name = 'underwater-caustic-floor';
    causticMesh.position.set(opts.centerX, opts.causticY, opts.centerZ);
    causticMesh.renderOrder = 2;
    markVfxObject(causticMesh, true);
    group.add(causticMesh);
  }

  const posTmp = new THREE.Vector3();
  const quatTmp = new THREE.Quaternion();
  const scaleTmp = new THREE.Vector3();
  const matTmp = new THREE.Matrix4();
  const eulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');

  const seed = (idx: number, salt: number): number => {
    const s = Math.sin(idx * 19.37 + salt * 41.13) * 43758.5453;
    return s - Math.floor(s);
  };

  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);
  const radScales = new Float32Array(count);
  const yHeights = new Float32Array(count);
  const fishScales = new Float32Array(count);
  const col = new THREE.Color();

  for (let i = 0; i < count; i++) {
    phases[i] = seed(i, 1.7) * Math.PI * 2;
    speeds[i] = (0.28 + seed(i, 2.9) * 0.22) * (i % 2 === 0 ? 1 : -1);
    radScales[i] = 0.35 + seed(i, 4.1) * 0.58;
    yHeights[i] = opts.minY + seed(i, 6.3) * Math.max(0.04, opts.maxY - opts.minY);
    fishScales[i] = 0.72 + seed(i, 8.7) * 0.52;
    col
      .set(opts.color ?? '#9fd5df')
      .offsetHSL((seed(i, 9.5) - 0.5) * 0.08, 0, (seed(i, 11.1) - 0.5) * 0.12);
    fishMesh.setColorAt(i, col);
  }
  if (fishMesh.instanceColor) fishMesh.instanceColor.needsUpdate = true;

  const tick = (t: number) => {
    if (causticMat) causticMat.uniforms.uTime.value = t;
    const midY = (opts.minY + opts.maxY) * 0.5;
    const yAmp = Math.max(0.02, (opts.maxY - opts.minY) * 0.28);

    for (let i = 0; i < count; i++) {
      const a = phases[i] + t * speeds[i];
      const rx = opts.radiusX * radScales[i];
      const rz = opts.radiusZ * radScales[i];
      // Gentle figure-8 cove patrol
      const x = opts.centerX + Math.cos(a) * rx;
      const z = opts.centerZ + Math.sin(a * 2) * rz * 0.55;
      const y = THREE.MathUtils.clamp(
        yHeights[i] + Math.sin(t * 1.15 + phases[i]) * yAmp,
        opts.minY,
        opts.maxY
      );
      const dx = -Math.sin(a) * rx * speeds[i];
      const dz = Math.cos(a * 2) * rz * 1.1 * speeds[i];
      const heading = Math.atan2(-dz, dx) + Math.sin(t * 9.5 + i * 1.9) * 0.09;
      const roll = Math.sin(a * 2) * 0.12;
      const pitch = Math.cos(t * 1.15 + phases[i]) * 0.08 * (y - midY >= 0 ? 1 : -1);

      posTmp.set(x, y, z);
      eulerTmp.set(roll, heading, pitch);
      quatTmp.setFromEuler(eulerTmp);
      scaleTmp.setScalar(fishScales[i]);
      matTmp.compose(posTmp, quatTmp, scaleTmp);
      fishMesh.setMatrixAt(i, matTmp);
    }
    fishMesh.instanceMatrix.needsUpdate = true;
  };

  // Initialize starting transforms cleanly inside the cove before audits run
  tick(0);

  return { group, fishMesh, tick };
}

/**
 * Adds a rising volumetric mist plume over waterfall plunge basins so cascades
 * exhale glowing canyon spray at day, golden dusk, and moonlight.
 */
export function addWaterfallPlungeMist(
  group: THREE.Group,
  opts: {
    x: number;
    y: number;
    z: number;
    bottomRadius?: number;
    topRadius?: number;
    height?: number;
    color?: THREE.ColorRepresentation;
    opacity?: number;
  }
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(
    opts.topRadius ?? 1.45,
    opts.bottomRadius ?? 0.65,
    opts.height ?? 1.85,
    24,
    1,
    true
  );
  const mat = createVolumetricBeamMaterial({
    color: opts.color ?? '#e4f2f8',
    opacity: opts.opacity ?? 0.19,
    softBottom: 0.25,
    softTop: 0.42,
    dustStrength: 0.34,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'waterfall-plunge-mist';
  mesh.position.set(opts.x, opts.y + (opts.height ?? 1.85) * 0.5, opts.z);
  mesh.renderOrder = 3;
  markVfxObject(mesh);
  group.add(mesh);
  return mesh;
}
