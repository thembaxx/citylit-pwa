import * as THREE from 'three';
import { getSoftTexture } from '../shaders';

export interface DissolveDustOptions {
  /** Optional luminous edge accent color blended across shimmering motes. */
  accentColor?: THREE.ColorRepresentation;
  /** Sweep direction: -1 falling mist on exit, +1 rising motes on reveal. */
  direction?: -1 | 1;
  /** Radial spread multiplier matching the active diorama footprint. */
  spread?: number;
}

export interface DissolveDustRig {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;
  readonly points: THREE.Points;
  show: (
    color: THREE.Color,
    opacity: number,
    elapsed: number,
    cutY: number,
    options?: DissolveDustOptions
  ) => void;
  hide: () => void;
  dispose: () => void;
}

/**
 * Shared GPU-driven dissolve dust & shimmering silk-mist curtain used during
 * landmark and place-slice switches. Runs completely on the GPU with zero CPU
 * per-vertex updates and harmonizes particle drift with sweep direction and site palette.
 */
export function createDissolveDustRig(
  count: number,
  radiusSpread: number,
  initialColor: THREE.ColorRepresentation
): DissolveDustRig {
  const dustData = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const i4 = i * 4;
    // Golden-angle distribution avoids visible spokes/banding across the plinth.
    dustData[i4] = i * 2.399963229728653;
    const radialNorm = Math.sqrt(((i * 73) % count) / Math.max(1, count));
    dustData[i4 + 1] = 0.65 + radialNorm * (6.2 * radiusSpread);
    dustData[i4 + 2] = (((i * 29) % 100) / 100 - 0.5) * 1.15;
    dustData[i4 + 3] = ((i * 47) % 100) / 100;
  }
  const geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    .setAttribute('aDust', new THREE.BufferAttribute(dustData, 4));

  const accentTmp = new THREE.Color('#ffd98a');

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uMap: { value: getSoftTexture() },
      uColor: { value: new THREE.Color(initialColor) },
      uAccent: { value: accentTmp.clone() },
      uOpacity: { value: 0 },
      uElapsed: { value: 0 },
      uCutY: { value: 100 },
      uDir: { value: 1 },
      uSpread: { value: 1 },
      uPointScale: { value: 180 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aDust;
      uniform float uElapsed;
      uniform float uCutY;
      uniform float uDir;
      uniform float uSpread;
      uniform float uPointScale;
      varying float vMix;
      varying float vTwinkle;
      void main() {
        float angle0 = aDust.x;
        float radius = aDust.y * uSpread;
        float yOff = aDust.z;
        float seed = aDust.w;
        float swirl = angle0 + uElapsed * (0.55 + seed * 0.65) * uDir;
        float breathe = 0.94 + 0.1 * sin(uElapsed * 2.1 + seed * 6.283185);
        float driftPhase = fract(seed + uElapsed * 0.72);
        // Drift upward like warm mist on reveal (+1) and cascade downward on exit (-1).
        float trailY = uDir * (driftPhase - 0.35) * (0.85 + seed * 0.75);
        vec3 wp = vec3(
          cos(swirl) * radius * breathe,
          uCutY + yOff * 0.55 + trailY,
          sin(swirl) * radius * breathe
        );
        vMix = smoothstep(0.18, 0.86, seed);
        vTwinkle = 0.62 + 0.38 * sin(uElapsed * (4.2 + seed * 3.1) + seed * 12.566);
        float sizeScale = mix(0.24, 0.44, seed);
        vec4 mvPosition = modelViewMatrix * vec4(wp, 1.0);
        gl_PointSize = clamp((sizeScale * uPointScale) / max(1.0, -mvPosition.z), 2.5, 26.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform vec3 uAccent;
      uniform float uOpacity;
      varying float vMix;
      varying float vTwinkle;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        if (tex.a < 0.02) discard;
        vec3 col = mix(uColor, uAccent, vMix);
        float alpha = tex.a * uOpacity * vTwinkle * mix(0.58, 0.98, vMix);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  material.userData.noDissolve = true;
  material.userData.citylitCompat = 'dissolveDust';

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  points.renderOrder = 6;
  points.userData.noShadow = true;
  points.userData.cannotReceiveAO = true;

  return {
    geometry,
    material,
    points,
    show(color, opacity, elapsed, cutY, options) {
      points.visible = true;
      (material.uniforms.uColor.value as THREE.Color).copy(color);
      if (options?.accentColor !== undefined) {
        (material.uniforms.uAccent.value as THREE.Color).set(options.accentColor);
      }
      material.uniforms.uOpacity.value = opacity;
      material.uniforms.uElapsed.value = elapsed;
      material.uniforms.uCutY.value = cutY;
      material.uniforms.uDir.value = options?.direction ?? 1;
      material.uniforms.uSpread.value = options?.spread ?? 1;
      material.uniforms.uPointScale.value = Math.min(280, Math.max(110, window.innerHeight * 0.24));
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
