import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GRADE_GUARDRAILS } from '../lib/albedoAudit.ts';

export interface MiniatureTuning {
  focusY: number;
  focusRange: number;
  blur: number;
  vignette: number;
  aperture: number;
}

const fallbackDepth = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
fallbackDepth.needsUpdate = true;

const MiniatureShader = {
  uniforms: {
    tDiffuse: { value: null },
    /** Half-resolution blurred beauty; .a carries the per-pixel blur amount. */
    tBlur: { value: null },
    uBlurActive: { value: 1 },
    tDepth: { value: fallbackDepth as THREE.Texture },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uFocusY: { value: 0.49 },
    uFocusRange: { value: 0.2 },
    uMaxBlur: { value: 1.7 },
    uVignette: { value: 0.2 },
    uAperture: { value: 1.0 },
    uUseDepth: { value: 0 },
    uNear: { value: 0.2 },
    uFar: { value: 200 },
    uFocusDistance: { value: 9.0 },
    uDepthRange: { value: 2.0 },
    uContrast: { value: 1.0 },
    uSaturation: { value: 1.05 },
    uShadowLift: { value: 0.0 },
    uShadowTint: { value: new THREE.Vector3(0.95, 0.98, 1.06) },
    uHighlightTint: { value: new THREE.Vector3(1.05, 1.01, 0.95) },
    uNightFactor: { value: 0.0 },
    uClarity: { value: 0.25 },
    // Sun glow / god-rays. All uniforms are written by the engine only when the
    // sky changes; the shader branch is skipped entirely when strength is 0
    // (Balanced/Low), so this adds no work on lower tiers and no new program.
    uSunUv: { value: new THREE.Vector2(0.5, 0.85) },
    uSunVisibility: { value: 0 },
    uGodRayStrength: { value: 0 },
    uRayTint: { value: new THREE.Vector3(1.0, 0.78, 0.52) },
    // Grade-domain albedo guardrails (see src/lib/albedoAudit.ts). Baked once
    // at shader-object creation from the pure contract constants; never written
    // per frame and never applied to material colours. There is no literal L*25
    // material floor — this is the grade-only perceptual floor.
    uAlbedoFloorLift: { value: GRADE_GUARDRAILS.shadowFloorLift },
    uWhiteKnee: { value: GRADE_GUARDRAILS.whiteShoulderKnee },
    uWhiteRange: { value: GRADE_GUARDRAILS.whiteShoulderRange },
    uDither: { value: 0 },
    uFxaaActive: { value: 0 },
    uMobileFast: { value: 0 },
    uBloomStrength: { value: 0 },
    uBloomThreshold: { value: 0.9 },
    toneMappingExposure: { value: 1.08 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tBlur;
    uniform float uBlurActive;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uFocusY;
    // This pass tone-maps itself (ACES + linearToSrgbFast) and sets toneMapped=false
    // on its material, so three never injects tonemapping_pars_fragment. Declaring
    // the uniform here is then the only definition, and it resolves in both program
    // variants (rendered to screen and rendered into a target).
    uniform float toneMappingExposure;
    uniform float uFocusRange;
    uniform float uMaxBlur;
    uniform float uVignette;
    uniform float uAperture;
    uniform float uUseDepth;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocusDistance;
    uniform float uDepthRange;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uShadowLift;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uNightFactor;
    uniform float uClarity;
    uniform float uAlbedoFloorLift;
    uniform float uWhiteKnee;
    uniform float uWhiteRange;
    uniform vec2 uSunUv;
    uniform float uSunVisibility;
    uniform float uGodRayStrength;
    uniform vec3 uRayTint;
    uniform float uDither;
    uniform float uFxaaActive;
    uniform float uMobileFast;
    uniform float uBloomStrength;
    uniform float uBloomThreshold;
    varying vec2 vUv;

    float linearDepth(vec2 uv) {
      float d = texture2D(tDepth, uv).x;
      float z = d * 2.0 - 1.0;
      return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
    }

    vec3 grade(vec3 c) {
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, uSaturation);
      // Pivot contrast in linear HDR. This separates pale masonry from dark
      // rock without washing out crisp silhouette edges.
      c = max(vec3(0.0), (c - 0.10) * uContrast + 0.10);
      // Per-landmark AAA split-tone grading (cool crevice ink / luminous key highlight).
      c *= mix(uShadowTint, uHighlightTint, smoothstep(0.14, 0.86, luma));
      // Lift dim material tones (more subtly during day, deeper relief at night) while keeping sky ink clean.
      // uAlbedoFloorLift is the grade-only perceptual floor: a tiny additive
      // amount in the darkest band so surfaces never crush to pure black under
      // the vignette. It is NOT a material albedo floor and is bounded at 0.004.
      float dimBand = smoothstep(0.004, 0.026, luma) * (1.0 - smoothstep(0.075, 0.24, luma));
      c += (uShadowLift + uAlbedoFloorLift + uNightFactor * 0.014) * dimBand;
      return c;
    }

    vec3 gradeFast(vec3 c) {
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, uSaturation);
      c = max(vec3(0.0), (c - 0.10) * uContrast + 0.10);
      c *= mix(uShadowTint, uHighlightTint, clamp(luma, 0.0, 1.0));
      c += (uShadowLift + uAlbedoFloorLift + uNightFactor * 0.014) * clamp(1.0 - luma * 3.0, 0.0, 1.0);
      return c;
    }

    vec3 linearToSrgbFast(vec3 x) {
      vec3 s1 = sqrt(x);
      vec3 s2 = sqrt(s1);
      return clamp(
        0.662002687 * s1 + 0.684122060 * s2 - 0.323583601 * sqrt(s2) - 0.0225411470 * x,
        0.0,
        1.0
      );
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);

      // Screen-space sun glow / soft god-rays. Runs only on High at dawn/dusk;
      // the radial blur reuses the beauty buffer, so there is no extra pass,
      // render target, readback or shader program. The dynamic branch keeps
      // the loop off entirely on Balanced/Low.
      if (uMobileFast < 0.5 && uGodRayStrength > 0.001 && uSunVisibility > 0.001) {
        vec2 toSun = uSunUv - vUv;
        float nearSun = 1.0 - smoothstep(0.05, 0.80, length(toSun));
        if (nearSun > 0.0) {
          vec2 stepUv = toSun * (0.20 / 12.0);
          float rayJitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec2 rayUv = vUv + stepUv * rayJitter;
          float shafts = 0.0;
          for (int i = 0; i < 12; i++) {
            rayUv += stepUv;
            vec3 sampleCol = texture2D(tDiffuse, clamp(rayUv, 0.001, 0.999)).rgb;
            float l = dot(sampleCol, vec3(0.2126, 0.7152, 0.0722));
            shafts += smoothstep(0.85, 2.5, l);
          }
          shafts /= 12.0;
          base.rgb += uRayTint * shafts * nearSun * uSunVisibility * uGodRayStrength;
        }
      }

      // The expensive golden-angle blur now runs once at half resolution in a
      // separate pass. Its alpha carries the per-pixel blur amount so the
      // focus mask needs no second depth fetch here.
      vec4 col = base;
      float blurAmt = 0.0;
      if (uBlurActive > 0.5) {
        vec4 blurSample = texture2D(tBlur, vUv);
        blurAmt = blurSample.a;
        // Ramp across the focus boundary so the half-res upsample never leaves a
        // visible seam; below 0.02 stay exactly on the full-resolution source.
        col = mix(base, blurSample, smoothstep(0.02, 0.08, blurAmt));
      }

      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      bool fxaaSampled = false;
      vec3 fxN = vec3(0.0);
      vec3 fxS = vec3(0.0);
      vec3 fxE = vec3(0.0);
      vec3 fxW = vec3(0.0);
      if (uFxaaActive > 0.5 && blurAmt <= 0.025) {
        // Lightweight single-pass luminance edge-aware AA fused into the
        // composite shader so mobile/Balanced skip all 3 SMAAPass passes.
        vec3 n = texture2D(tDiffuse, clamp(vUv + vec2(0.0, texel.y), 0.001, 0.999)).rgb;
        vec3 s = texture2D(tDiffuse, clamp(vUv - vec2(0.0, texel.y), 0.001, 0.999)).rgb;
        vec3 e = texture2D(tDiffuse, clamp(vUv + vec2(texel.x, 0.0), 0.001, 0.999)).rgb;
        vec3 w = texture2D(tDiffuse, clamp(vUv - vec2(texel.x, 0.0), 0.001, 0.999)).rgb;
        fxN = n; fxS = s; fxE = e; fxW = w;
        fxaaSampled = true;
        vec3 lw = vec3(0.2126, 0.7152, 0.0722);
        float lM = dot(col.rgb, lw);
        float lN = dot(n, lw);
        float lS = dot(s, lw);
        float lE = dot(e, lw);
        float lW = dot(w, lw);
        float lMax = max(lM, max(max(lN, lS), max(lE, lW)));
        float lMin = min(lM, min(min(lN, lS), min(lE, lW)));
        float contrast = lMax - lMin;
        if (contrast > max(0.0312, lMax * 0.125)) {
          float horz = abs(lN + lS - 2.0 * lM);
          float vert = abs(lE + lW - 2.0 * lM);
          vec3 pair = horz >= vert ? 0.5 * (n + s) : 0.5 * (e + w);
          float blend = clamp((contrast - 0.03) * 1.4, 0.0, 0.45);
          col.rgb = mix(col.rgb, pair, blend);
        } else {
          // Reuse the 4 neighbor taps already fetched above for free mobile
          // micro-clarity on flat masonry, moldings, and foliage interiors.
          vec3 detail = col.rgb - 0.25 * (n + s + e + w);
          col.rgb = max(vec3(0.0), col.rgb + detail * 0.20);
        }
      } else if (uMobileFast < 0.5 && blurAmt <= 0.025 && uClarity > 0.005) {
        // Fast 4-tap focal micro-clarity inside the sharp plane so fine stonework, leaves,
        // and architectural moldings stay razor-crisp against the soft bokeh fringe.
        vec3 nSum =
          texture2D(tDiffuse, clamp(vUv + vec2(texel.x, 0.0), 0.001, 0.999)).rgb +
          texture2D(tDiffuse, clamp(vUv - vec2(texel.x, 0.0), 0.001, 0.999)).rgb +
          texture2D(tDiffuse, clamp(vUv + vec2(0.0, texel.y), 0.001, 0.999)).rgb +
          texture2D(tDiffuse, clamp(vUv - vec2(0.0, texel.y), 0.001, 0.999)).rgb;
        vec3 detail = col.rgb - nSum * 0.25;
        float focusMask = 1.0 - smoothstep(0.0, 0.025, blurAmt);
        col.rgb = max(vec3(0.0), col.rgb + detail * (uClarity * focusMask));
      }

      if (uMobileFast >= 0.5) {
        // Single-pass inline HDR bloom: reuse the 4 FXAA neighbor taps when
        // available (5 total fetches instead of 9 on TBDR GPUs), falling back
        // to 4 diagonal bilinear taps otherwise.
        if (uBloomStrength > 0.001) {
          vec3 b0; vec3 b1; vec3 b2; vec3 b3;
          if (fxaaSampled) {
            b0 = fxN; b1 = fxS; b2 = fxE; b3 = fxW;
          } else {
            vec2 bOff = texel * 2.25;
            b0 = texture2D(tDiffuse, clamp(vUv + bOff, 0.001, 0.999)).rgb;
            b1 = texture2D(tDiffuse, clamp(vUv - bOff, 0.001, 0.999)).rgb;
            b2 = texture2D(tDiffuse, clamp(vUv + vec2(bOff.x, -bOff.y), 0.001, 0.999)).rgb;
            b3 = texture2D(tDiffuse, clamp(vUv + vec2(-bOff.x, bOff.y), 0.001, 0.999)).rgb;
          }
          vec3 bSum =
            max(col.rgb - uBloomThreshold, vec3(0.0)) +
            max(b0 - uBloomThreshold, vec3(0.0)) +
            max(b1 - uBloomThreshold, vec3(0.0)) +
            max(b2 - uBloomThreshold, vec3(0.0)) +
            max(b3 - uBloomThreshold, vec3(0.0));
          col.rgb += min(bSum * 0.20, vec3(2.0)) * uBloomStrength;
        }

        col.rgb = gradeFast(col.rgb);
        vec2 centered = vUv - 0.5;
        float r2 = dot(centered, centered);
        col.rgb *= 1.0 - clamp((r2 - 0.18) * 2.0, 0.0, 1.0) * uVignette;

        // Soft branchless white-shoulder rolloff preserves sunlit cream walls and domes.
        vec3 over = max(col.rgb - uWhiteKnee, vec3(0.0));
        col.rgb = col.rgb - over + uWhiteRange * (over / (over + uWhiteRange));

        // Optimized branchless Narkowicz ACES tone mapping (no fwidth, no extra
        // division, precomputed 1/0.6 = 1.6666667).
        vec3 t = max(col.rgb * (toneMappingExposure * 1.6666667), vec3(0.0));
        vec3 mapped = clamp((t * (2.51 * t + 0.03)) / (t * (2.43 * t + 0.59) + 1.46), 0.0, 1.0);
        vec3 srgb = linearToSrgbFast(mapped);
        if (uDither > 0.5) {
          // Trig-free Interleaved Gradient Noise dither.
          float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          srgb += vec3(ign * 0.0078 - 0.0039);
        }
        gl_FragColor = vec4(srgb, 1.0);
        return;
      }

      col.rgb = grade(col.rgb);

      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);
      float vig = 1.0 - smoothstep(0.18, 0.68, r2) * uVignette;
      col.rgb *= vig;

      // The canvas context is created with alpha, so the composite must own the
      // alpha channel: the blur stage writes the blur amount into .a, and letting
      // that reach the framebuffer made partially-blurred pixels see-through
      // (the page background showed through as a white radial wash).
      gl_FragColor = vec4(col.rgb, 1.0);
      // Local tone mapping: ACES filmic with an exposure that widens slightly
      // where the local luma gradient (fwidth of luma) is strong, keeping open
      // water breathing and compressing high-contrast textured areas.
      {
        vec3 c = gl_FragColor.rgb;
        float lg = fwidth(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
        float bs = mix(0.03, 0.012, smoothstep(0.03, 0.08, lg));
        const float a = 2.51, c2 = 2.43, d = 0.59, m = 1.46;
        // Bounded white shoulder: gently compress only very bright LINEAR HDR
        // (above uWhiteKnee) so physical whites / bloom accents keep a little
        // separation instead of flattening at the final 8-bit clip. Knee 1.2 and
        // range 0.65 leave the 0.75 albedo and 0.80-0.88 white bands untouched.
        vec3 over = max(c - uWhiteKnee, vec3(0.0));
        c = c - over + uWhiteRange * (over / (over + uWhiteRange));
        // Keep the miniature-pass ~1.8x exposure (/ 0.6) and ACES curve verbatim.
        vec3 t = c * (toneMappingExposure / 0.6);
        gl_FragColor = vec4(clamp((t * (a * t + bs)) / (t * (c2 * t + d) + m), 0.0, 1.0), gl_FragColor.a);
      }
      #include <colorspace_fragment>
      if (uDither > 0.5) {
        // Trig-free Interleaved Gradient Noise dither.
        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        gl_FragColor.rgb += vec3(ign * 0.0078 - 0.0039);
      }
    }
  `,
};

/**
 * Half-resolution bokeh stage. The alpha channel carries the tilt-shift /
 * depth focus mask so the full-resolution composite can pick its sample without
 * re-deriving the mask (or reading depth) a second time.
 */
export const MiniatureBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: fallbackDepth as THREE.Texture },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uFocusY: { value: 0.49 },
    uFocusRange: { value: 0.2 },
    uMaxBlur: { value: 1.7 },
    uAperture: { value: 1.0 },
    uUseDepth: { value: 0 },
    uNear: { value: 0.2 },
    uFar: { value: 200 },
    uFocusDistance: { value: 9.0 },
    uDepthRange: { value: 2.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uFocusY;
    uniform float uFocusRange;
    uniform float uMaxBlur;
    uniform float uAperture;
    uniform float uUseDepth;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocusDistance;
    uniform float uDepthRange;
    varying vec2 vUv;

    float linearDepth(vec2 uv) {
      float d = texture2D(tDepth, uv).x;
      float z = d * 2.0 - 1.0;
      return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
    }

    void main() {
      if (uMaxBlur * uAperture <= 0.005) {
        gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, 0.0);
        return;
      }
      float bandBlur = smoothstep(uFocusRange * 0.45, uFocusRange * 1.95, abs(vUv.y - uFocusY));
      float depthBlur = 0.0;
      if (uUseDepth > 0.5) {
        float z = linearDepth(vUv);
        depthBlur = smoothstep(uDepthRange * 0.30, uDepthRange * 1.75, abs(z - uFocusDistance));
      }
      float blurAmt = max(bandBlur * 0.9, depthBlur) * uMaxBlur * uAperture;

      // Skip all 10 extra golden-angle bokeh taps inside the crisp focal band.
      if (blurAmt < 0.015) {
        gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, blurAmt);
        return;
      }

      // uResolution stays at full composer resolution: the texel step is a
      // screen-space radius, not a half-res one, so the bokeh size is unchanged.
      // Precomputed golden-angle spiral offsets eliminate runtime cos/sin/sqrt.
      vec2 px = (1.0 / max(uResolution, vec2(1.0))) * blurAmt;
      vec3 col = texture2D(tDiffuse, vUv).rgb * 0.16;
      col += texture2D(tDiffuse, clamp(vUv + vec2( 0.20996,  0.07667) * px, 0.001, 0.999)).rgb * 0.084;
      col += texture2D(tDiffuse, clamp(vUv + vec2(-0.35797,  0.14772) * px, 0.001, 0.999)).rgb * 0.084;
      col += texture2D(tDiffuse, clamp(vUv + vec2( 0.21163, -0.45300) * px, 0.001, 0.999)).rgb * 0.084;
      col += texture2D(tDiffuse, clamp(vUv + vec2( 0.17538,  0.56501) * px, 0.001, 0.999)).rgb * 0.084;
      col += texture2D(tDiffuse, clamp(vUv + vec2(-0.57900, -0.33857) * px, 0.001, 0.999)).rgb * 0.084;
      col += texture2D(tDiffuse, clamp(vUv + vec2( 0.72245, -0.16750) * px, 0.001, 0.999)).rgb * 0.084;
      col += texture2D(tDiffuse, clamp(vUv + vec2(-0.46489,  0.65867) * px, 0.001, 0.999)).rgb * 0.084;
      col += texture2D(tDiffuse, clamp(vUv + vec2(-0.11126, -0.85885) * px, 0.001, 0.999)).rgb * 0.084;
      col += texture2D(tDiffuse, clamp(vUv + vec2( 0.70371,  0.59557) * px, 0.001, 0.999)).rgb * 0.084;
      col += texture2D(tDiffuse, clamp(vUv + vec2(-0.97396,  0.03727) * px, 0.001, 0.999)).rgb * 0.084;
      gl_FragColor = vec4(col, blurAmt);
    }
  `,
};

export interface MiniatureGradeOptions {
  contrast?: number;
  saturation?: number;
  shadowLift?: number;
  shadowTint?: readonly [number, number, number];
  highlightTint?: readonly [number, number, number];
  clarity?: number;
  nightFactor?: number;
}

export interface MiniaturePass extends ShaderPass {
  setResolution(width: number, height: number): void;
  setDepth(texture: THREE.Texture | null, near: number, far: number): void;
  setFocus(distance: number, depthRange?: number, aperture?: number): void;
  setExposure(exposure: number): void;
  setSunGlow(sunUvX: number, sunUvY: number, visibility: number, strength: number): void;
  setGrade(grade: MiniatureGradeOptions): void;
  setInlineDither(enabled: boolean): void;
  setFxaaEnabled(enabled: boolean): void;
  setMobileFast(enabled: boolean): void;
  setInlineBloom(strength: number, threshold?: number): void;
  applyTuning(tuning: Partial<MiniatureTuning>): void;
}

const DitherShader = {
  uniforms: {
    tDiffuse: { value: null },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      // Ordered-value dither: kicks posterization bands of the 8-bit grid up
      // by a half-step per pixel. Cheap at full resolution, visible only at 1/4.
      // Trig-free Interleaved Gradient Noise dither.
      float u = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor = vec4(c.rgb + vec3(u * 0.0078 - 0.0039), 1.0);
    }
  `,
};

/** Ordered-dither pass; runs last on the final sRGB pixels. */
export function createDitherPass(): ShaderPass {
  return new ShaderPass(DitherShader);
}

/** Configure once, before SMAA allocates its WebGL targets. The edge shader
 * writes two step() flags, and the weights shader only reads red and green.
 * Keep the fractional weights and the actual color buffers at full precision. */
export function configureSmaaTargets(pass: object): void {
  const edges = Reflect.get(pass, '_edgesRT') as THREE.WebGLRenderTarget | undefined;
  const edgeMaterial = Reflect.get(pass, '_materialEdges') as THREE.ShaderMaterial | undefined;
  if (edges && edgeMaterial?.fragmentShader.includes('return vec4( edges, 0.0, 0.0 )')) {
    edges.texture.format = THREE.RGFormat;
    edges.texture.type = THREE.UnsignedByteType;
  }
  const blend = Reflect.get(pass, '_materialBlend') as THREE.ShaderMaterial | undefined;
  if (blend) {
    blend.depthTest = false;
    blend.depthWrite = false;
  }
}

/**
 * Fuse ordered dithering straight into SMAAPass's final neighborhood blend
 * stage so we avoid an extra full-screen pass every frame.
 */
export function injectDitherIntoSmaaPass(smaaPass: object): boolean {
  const mat = Reflect.get(smaaPass, '_materialBlend') as THREE.ShaderMaterial | undefined;
  if (!mat || !mat.fragmentShader) return false;
  if (mat.fragmentShader.includes('/* citylit-dither */')) return true;
  const target = 'gl_FragColor = SMAANeighborhoodBlendingPS( vUv, vOffset, tColor, tDiffuse );';
  if (!mat.fragmentShader.includes(target)) return false;
  mat.fragmentShader = mat.fragmentShader.replace(
    target,
    `${target}
      /* citylit-dither */
      float _ditherU = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor.rgb += vec3(_ditherU * 0.0078 - 0.0039);`
  );
  mat.needsUpdate = true;
  return true;
}

export function createMiniaturePass(initialTuning: Partial<MiniatureTuning> = {}): MiniaturePass {
  const pass = new ShaderPass(MiniatureShader) as MiniaturePass;
  // toneMapped must stay false: with it true, three injects tonemapping_pars_fragment
  // (which re-declares toneMappingExposure, a compile error) for the screen variant,
  // while the render-target variant gets no injection at all (undeclared identifier).
  // The shader applies its own exposure-driven ACES curve either way.
  pass.material.toneMapped = false;
  // Full-screen grading never needs to read or write the destination depth.
  // The scene depth used for bokeh comes from the separate input texture.
  pass.material.depthTest = false;
  pass.material.depthWrite = false;
  // Stable program cache key for the guardrail-augmented grade. Isolated to this
  // ShaderPass material — WU and all shared/shader materials are untouched.
  pass.material.customProgramCacheKey = () => GRADE_GUARDRAILS.cacheKey;

  // Half-resolution bokeh stage. The uniform objects are shared, not copied,
  // so setDepth/setFocus/applyTuning keep driving both materials.
  const blurPass = new ShaderPass(MiniatureBlurShader);
  const shared = [
    'tDepth',
    'uResolution',
    'uFocusY',
    'uFocusRange',
    'uMaxBlur',
    'uAperture',
    'uUseDepth',
    'uNear',
    'uFar',
    'uFocusDistance',
    'uDepthRange',
  ] as const;
  for (const key of shared) blurPass.uniforms[key] = pass.uniforms[key];
  const blurQuad = new FullScreenQuad(blurPass.material);

  let blurTarget: THREE.WebGLRenderTarget | null = null;
  const ensureBlurTarget = (width: number, height: number) => {
    const w = Math.max(1, Math.ceil(width / 2));
    const h = Math.max(1, Math.ceil(height / 2));
    if (!blurTarget) {
      blurTarget = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        stencilBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
    } else if (blurTarget.width !== w || blurTarget.height !== h) {
      blurTarget.setSize(w, h);
    }
  };
  pass.setResolution = (width: number, height: number) => {
    const res = pass.uniforms.uResolution.value as THREE.Vector2;
    res.set(Math.max(1, width), Math.max(1, height));
  };

  const baseSetSize = pass.setSize.bind(pass);
  pass.setSize = (width: number, height: number) => {
    baseSetSize(width, height);
    pass.setResolution(width, height);
    if (blurTarget) ensureBlurTarget(width, height);
  };

  pass.setDepth = (texture, near, far) => {
    pass.uniforms.tDepth.value = texture ?? fallbackDepth;
    pass.uniforms.uUseDepth.value = texture ? 1 : 0;
    pass.uniforms.uNear.value = near;
    pass.uniforms.uFar.value = far;
  };

  pass.setFocus = (distance, depthRange, aperture) => {
    const d = Math.max(0.1, distance);
    pass.uniforms.uFocusDistance.value = d;
    pass.uniforms.uDepthRange.value =
      depthRange !== undefined ? depthRange : THREE.MathUtils.clamp(d * 0.24, 0.8, 3.4);
    if (aperture !== undefined) {
      pass.uniforms.uAperture.value = aperture;
    }
  };

  pass.setExposure = (exposure) => {
    pass.uniforms.toneMappingExposure.value = exposure;
  };

  pass.setSunGlow = (sunUvX, sunUvY, visibility, strength) => {
    (pass.uniforms.uSunUv.value as THREE.Vector2).set(sunUvX, sunUvY);
    pass.uniforms.uSunVisibility.value = visibility;
    pass.uniforms.uGodRayStrength.value = strength;
  };

  pass.setGrade = (grade) => {
    if (grade.contrast !== undefined) pass.uniforms.uContrast.value = grade.contrast;
    if (grade.saturation !== undefined) pass.uniforms.uSaturation.value = grade.saturation;
    if (grade.shadowLift !== undefined) pass.uniforms.uShadowLift.value = grade.shadowLift;
    if (grade.shadowTint !== undefined) {
      (pass.uniforms.uShadowTint.value as THREE.Vector3).set(
        grade.shadowTint[0],
        grade.shadowTint[1],
        grade.shadowTint[2]
      );
    }
    if (grade.highlightTint !== undefined) {
      (pass.uniforms.uHighlightTint.value as THREE.Vector3).set(
        grade.highlightTint[0],
        grade.highlightTint[1],
        grade.highlightTint[2]
      );
    }
    if (grade.clarity !== undefined) pass.uniforms.uClarity.value = grade.clarity;
    if (grade.nightFactor !== undefined) pass.uniforms.uNightFactor.value = grade.nightFactor;
  };

  pass.setInlineDither = (enabled: boolean) => {
    pass.uniforms.uDither.value = enabled ? 1 : 0;
  };

  pass.setFxaaEnabled = (enabled: boolean) => {
    pass.uniforms.uFxaaActive.value = enabled ? 1 : 0;
  };

  pass.setMobileFast = (enabled: boolean) => {
    pass.uniforms.uMobileFast.value = enabled ? 1 : 0;
    if (enabled) {
      pass.uniforms.uBlurActive.value = 0;
    }
  };

  pass.setInlineBloom = (strength: number, threshold?: number) => {
    pass.uniforms.uBloomStrength.value = Math.max(0, strength);
    if (threshold !== undefined) {
      pass.uniforms.uBloomThreshold.value = threshold;
    }
  };

  pass.applyTuning = (tuning: Partial<MiniatureTuning>) => {
    if (tuning.focusY !== undefined) pass.uniforms.uFocusY.value = tuning.focusY;
    if (tuning.focusRange !== undefined) pass.uniforms.uFocusRange.value = tuning.focusRange;
    if (tuning.blur !== undefined) pass.uniforms.uMaxBlur.value = tuning.blur;
    if (tuning.vignette !== undefined) pass.uniforms.uVignette.value = tuning.vignette;
    if (tuning.aperture !== undefined) pass.uniforms.uAperture.value = tuning.aperture;
  };

  // Render the bokeh into the small target before the full-res composite.
  // ShaderPass assigns the read-buffer texture to tDiffuse inside baseRender,
  // so the blur stage takes its source directly from readBuffer.
  const baseRender = pass.render.bind(pass);
  pass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
    const mobileFast = (pass.uniforms.uMobileFast.value as number) >= 0.5;
    const blurActive =
      !mobileFast &&
      (pass.uniforms.uMaxBlur.value as number) * (pass.uniforms.uAperture.value as number) > 0.005;
    if (blurActive) {
      const res = pass.uniforms.uResolution.value as THREE.Vector2;
      ensureBlurTarget(res.x, res.y);
    }
    if (blurActive && blurTarget) {
      blurPass.uniforms.tDiffuse.value = readBuffer.texture;
      renderer.setRenderTarget(blurTarget);
      blurQuad.render(renderer);
      // baseRender binds its own output immediately after this pass.
      pass.uniforms.tBlur.value = blurTarget.texture;
      pass.uniforms.uBlurActive.value = 1;
    } else {
      // Skip the half-res pass and the composite tBlur fetch when bokeh is inactive.
      pass.uniforms.uBlurActive.value = 0;
    }
    baseRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  };

  const baseDispose = pass.dispose.bind(pass);
  pass.dispose = () => {
    blurTarget?.dispose();
    blurQuad.dispose();
    blurPass.material.dispose();
    baseDispose();
  };

  pass.applyTuning(initialTuning);
  return pass;
}
