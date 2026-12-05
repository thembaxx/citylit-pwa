import * as THREE from 'three';
import { getSoftTexture } from '../shaders';

export interface DissolveDustRig {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly points: THREE.Points;
  show: (color: THREE.Color, opacity: number, elapsed: number, cutY: number) => void;
  hide: () => void;
  dispose: () => void;
}

/**
 * Shared GPU-driven dissolve dust curtain used during landmark and place-slice
 * switches so swaps read as a sweeping particles wipe with zero CPU per-vertex updates.
 */
export function createDissolveDustRig(
  count: number,
  radiusSpread: number,
  initialColor: THREE.ColorRepresentation
): DissolveDustRig {
  const dustData = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    dustData[i * 3] = i;
    dustData[i * 3 + 1] = 1 + (i % 7) * radiusSpread;
    dustData[i * 3 + 2] = ((i % 9) - 4) * 0.16;
  }
  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    .setAttribute('aDust', new THREE.BufferAttribute(dustData, 3));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uMap: { value: getSoftTexture() },
      uColor: { value: new THREE.Color(initialColor) },
      uOpacity: { value: 0 },
      uElapsed: { value: 0 },
      uCutY: { value: 100 },
      uPointScale: { value: 180 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aDust;
      uniform float uElapsed;
      uniform float uCutY;
      uniform float uPointScale;
      void main() {
        float i = aDust.x;
        float r = aDust.y;
        vec3 wp = vec3(
          cos(i * 2.1 + uElapsed * 3.0) * r,
          uCutY + aDust.z,
          sin(i * 1.7 + uElapsed * 2.0) * r
        );
        vec4 mvPosition = modelViewMatrix * vec4(wp, 1.0);
        gl_PointSize = clamp((0.28 * uPointScale) / max(1.0, -mvPosition.z), 3.0, 20.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        if (tex.a < 0.02) discard;
        gl_FragColor = vec4(uColor, tex.a * uOpacity);
      }
    `,
  });
  material.userData.noDissolve = true;

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  points.userData.noShadow = true;
  points.userData.cannotReceiveAO = true;

  return {
    geometry,
    material,
    points,
    show(color, opacity, elapsed, cutY) {
      points.visible = true;
      (material.uniforms.uColor.value as THREE.Color).copy(color);
      material.uniforms.uOpacity.value = opacity;
      material.uniforms.uElapsed.value = elapsed;
      material.uniforms.uCutY.value = cutY;
      material.uniforms.uPointScale.value = Math.min(260, Math.max(100, window.innerHeight * 0.22));
    },
    hide() {
      points.visible = false;
    },
    dispose() {
      points.parent?.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}
