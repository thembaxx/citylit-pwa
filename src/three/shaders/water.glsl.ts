import { PLACES_VOLUMETRIC_FOG_GLSL } from './volumetricFog.glsl';

export const WATER_TOP_VERTEX = /* glsl */ `
attribute float aDepth;
attribute float aShore;
uniform float uTime;
uniform float uTurbulence;
uniform float uWind;
uniform float uTideAmp;
uniform float uTidePeriod;
uniform float uTidePhase;
varying float vDepth;
varying float vShore;
varying vec3 vWorldPos;
varying vec3 vLocalPos;

void main() {
  // Tide is derived from the shared WU clock, so it freezes with reduced motion.
  float tide = uTideAmp * sin(uTime * 6.2831853 / max(uTidePeriod, 0.001) + uTidePhase);
  vDepth = aDepth + tide;
  vShore = aShore;
  vec3 pos = position;
  float edgeMask = smoothstep(0.015, 0.22, max(0.0, aDepth));
  float chop = 0.85 + 0.36 * uWind;
  float phaseA = pos.x * 5.6 + pos.z * 1.4 + uTime * 2.25;
  float phaseB = pos.z * 6.4 - pos.x * 1.8 - uTime * 1.9;
  float wave = sin(phaseA) * 0.011
             + cos(phaseB) * 0.010
             + sin((pos.x - pos.z) * 9.4 + uTime * 3.1) * 0.005;
  // Subtle Gerstner horizontal orbital roll keeps crests lively in close-ups
  float roll = cos(phaseA) * 0.006 * uTurbulence * edgeMask;
  pos.x += roll;
  pos.y += wave * uTurbulence * chop * edgeMask + tide;
  vLocalPos = pos;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const WATER_TOP_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uDY;
uniform float uSun;
uniform float uRain;
uniform float uFoamStrength;
uniform float uTurbulence;
uniform float uClarity;
uniform float uWind;
uniform float uGlint;
uniform float uCaustic;
uniform float uFresnel;
uniform float uMinAlpha;
uniform float uMoonRad;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uConfSeam;
uniform float uConfWidth;
uniform float uConfStrength;
uniform vec3 uConfShallow;
uniform vec3 uConfDeep;
uniform float uConfTurb;
uniform vec3 uWake;
uniform float uWakeStrength;

varying float vDepth;
varying float vShore;
varying vec3 vWorldPos;
varying vec3 vLocalPos;

float wtHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float wtNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wtHash(i), wtHash(i + vec2(1.0, 0.0)), f.x),
    mix(wtHash(i + vec2(0.0, 1.0)), wtHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float wtFbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * wtNoise(p);
    p = p * 2.06 + vec2(9.1, 5.3);
    a *= 0.5;
  }
  return s;
}
float wtRidge(vec2 p) {
  return 1.0 - abs(wtNoise(p) * 2.0 - 1.0);
}
float wtHeight(vec2 p, float t) {
  float h = sin(p.x * 5.6 + t * 2.15) * 0.34
          + cos(p.y * 6.6 - t * 1.85) * 0.30
          + (wtNoise(p * 4.8 + vec2(t * 0.48, -t * 0.35)) - 0.5) * 0.44
          + (wtNoise(p * 11.2 - vec2(t * 0.62, t * 0.42)) - 0.5) * 0.20;
  h += uRain * 0.22 * sin(p.x * 24.0 + t * 12.0) * cos(p.y * 22.0 - t * 10.0);
  return h;
}
${PLACES_VOLUMETRIC_FOG_GLSL}

void main() {
  // Shared model-switch dissolve: the descending cut plane wipes the old slice away.
  if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0 && vWorldPos.y < 14.0) discard;
  if (vDepth < -0.004) discard;
  float depth = max(0.0, vDepth);
  vec2 q = vWorldPos.xz;

  // Confluence: a positive-width mixing band where two water bodies meet.
  float confLine = (1.0 - smoothstep(
    0.0, max(uConfWidth, 0.0001), abs(dot(q, uConfSeam.xy) - uConfSeam.z)
  )) * uConfStrength;
  float confPatch = 0.0;
  if (confLine > 0.001) {
    confPatch = confLine
      * (0.55 + 0.45 * wtFbm(q * 9.0 + vec2(uTime * 0.35, -uTime * 0.28)));
  }

  // Pointer wake: concentric ripples that decay away from the cursor.
  vec2 wakeD = q - uWake.xz;
  float wakeDist = length(wakeD);
  float wakeEnv = exp(-wakeDist * 3.2) * uWakeStrength;
  float wakeWave = sin(wakeDist * 26.0 - uTime * 5.5) * wakeEnv;

  // --- wave normal: two broad swells plus a fine wind-ripple octave --------
  float eps = 0.055;
  float h = wtHeight(q, uTime);
  float hx = wtHeight(q + vec2(eps, 0.0), uTime);
  float hz = wtHeight(q + vec2(0.0, eps), uTime);
  float tilt = 0.11 * uTurbulence * (1.0 + confLine * uConfTurb);
  vec3 N = normalize(vec3(-(h - hx) / eps * tilt, 1.0, -(h - hz) / eps * tilt));

  vec2 rp = q * 24.0 + vec2(uTime * 0.85, -uTime * 0.68);
  vec2 rp2 = q * 31.0 - vec2(uTime * 0.52, uTime * 0.74);
  float r0 = wtNoise(rp);
  float r1 = wtNoise(rp2);
  N = normalize(N + vec3(
    ((r0 - wtNoise(rp + vec2(0.42, 0.0))) * 0.56 + (r1 - wtNoise(rp2 + vec2(0.36, 0.0))) * 0.34) * uTurbulence,
    0.0,
    ((r0 - wtNoise(rp + vec2(0.0, 0.42))) * 0.56 + (r1 - wtNoise(rp2 + vec2(0.0, 0.36))) * 0.34) * uTurbulence
  ));
  if (wakeEnv > 0.001) {
    // Radial gradient of the ripple tilts the surface normal towards the cursor.
    float wakeGrad = cos(wakeDist * 26.0 - uTime * 5.5) * 26.0 * wakeEnv;
    vec2 wdir = wakeDist > 0.0001 ? wakeD / wakeDist : vec2(0.0);
    N = normalize(N + vec3(wakeGrad * wdir.x * 0.035, 0.0, wakeGrad * wdir.y * 0.035));
  }

  // Localized concentric ripple rings anchored to gentle entry/disturbance points.
  float ringFoam = 0.0;
  vec2 rc0 = q - vec2(-0.34, 0.16);
  float rd0 = length(rc0);
  float rEnv0 = exp(-rd0 * 3.8) * (0.45 + 0.55 * clamp(uTurbulence, 0.0, 1.0));
  if (rEnv0 > 0.02) {
    float ph0 = rd0 * 38.0 - uTime * 4.4;
    vec2 dir0 = rd0 > 0.0001 ? rc0 / rd0 : vec2(0.0);
    float rg0 = cos(ph0) * rEnv0 * 0.065;
    N = normalize(N + vec3(dir0.x * rg0, 0.0, dir0.y * rg0));
    ringFoam += smoothstep(0.72, 0.96, sin(ph0)) * rEnv0 * 0.24;
  }
  vec2 rc1 = q - vec2(0.42, -0.22);
  float rd1 = length(rc1);
  float rEnv1 = exp(-rd1 * 4.2) * (0.38 + 0.62 * clamp(uTurbulence, 0.0, 1.0));
  if (rEnv1 > 0.02) {
    float ph1 = rd1 * 42.0 - uTime * 4.9 + 1.9;
    vec2 dir1 = rd1 > 0.0001 ? rc1 / rd1 : vec2(0.0);
    float rg1 = cos(ph1) * rEnv1 * 0.055;
    N = normalize(N + vec3(dir1.x * rg1, 0.0, dir1.y * rg1));
    ringFoam += smoothstep(0.74, 0.97, sin(ph1)) * rEnv1 * 0.20;
  }

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);
  float nDotL = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);

  // --- water body: Beer-Lambert spectral absorption over rippled sand & deep cobalt basins --
  float shallowT = smoothstep(0.0, 0.14, depth);
  float deepT = smoothstep(0.11, 0.56, depth);
  float sandRipple = 0.88 + 0.12 * sin(q.x * 26.0 + q.y * 9.0 + wtNoise(q * 6.0) * 2.2);
  vec3 seabed = mix(vec3(0.82, 0.73, 0.52) * sandRipple, uShallow * 0.96, 0.24);
  vec3 transmit = exp(-depth * vec3(4.6, 1.45, 0.72) * (1.24 - uClarity * 0.45));
  vec3 absorbBody = mix(uDeep, uShallow, clamp(transmit.g * 0.7 + transmit.b * 0.3, 0.0, 1.0));
  vec3 body = mix(seabed, absorbBody, smoothstep(0.0, 0.085, depth));
  body = mix(body, uDeep, deepT * 0.72);
  // At the confluence the two bodies bleed into one another with a soft,
  // noise-broken edge rather than a hard geometric line.
  body = mix(body, mix(uConfShallow, uConfDeep, deepT), confPatch * 0.82);
  // Water darkens with the sun so night basins read deep blue, not glowing cyan.
  body *= mix(0.30, 1.0, uSun);

  // Dark reef / weed patches drifting across the deeper turquoise.
  if (deepT > 0.01) {
    float reef = smoothstep(0.58, 0.82, wtFbm(q * 3.6 + 13.0));
    body = mix(body, mix(uDeep * 0.66, uShallow * 0.30, 0.38), reef * deepT * 0.52);
  }

  // Wave-crest subsurface turquoise transmission when backlit by low/high sun
  float waveCrest = smoothstep(-0.1, 0.55, h);
  float sssDot = clamp(dot(V, -L + N * 0.45), 0.0, 1.0);
  float sssForward = sssDot * sssDot * sssDot;
  body += mix(uShallow, vec3(0.36, 0.94, 0.90), 0.38) * sssForward * (0.28 + 0.72 * waveCrest) * (1.0 - deepT * 0.55) * uSun * 0.42;

  float fresOneMinus = 1.0 - max(dot(N, V), 0.0);
  float f2 = fresOneMinus * fresOneMinus;
  float fresnelSchlick = 0.036 + 0.964 * (f2 * f2);
  float fresnel = fresnelSchlick * uFresnel;

  // Physically based reflected sky dome along R = reflect(-V, N)
  vec3 R = reflect(-V, N);
  float reflUp = clamp(R.y, 0.0, 1.0);
  vec3 zenithCol = mix(vec3(0.05, 0.12, 0.28), vec3(0.24, 0.56, 0.90), uSun);
  vec3 horizonRefl = mix(uSky * 1.14, uSunColor * 0.96 + uSky * 0.38, (1.0 - uSun) * 0.48);
  vec3 envRefl = mix(horizonRefl, zenithCol, sqrt(reflUp));
  // Subtle reflected cloud wisps & solar column across ripple facets
  float reflCloud = smoothstep(0.48, 0.82, wtNoise(R.xz / (reflUp + 0.24) * 1.4 + vec2(uTime * 0.015, 0.0)));
  envRefl = mix(envRefl, mix(horizonRefl, vec3(0.98, 0.99, 1.0), 0.45), reflCloud * smoothstep(0.04, 0.32, reflUp) * 0.24 * uSun);
  float reflSun = max(dot(R, L), 0.0);
  float rs2 = reflSun * reflSun;
  float rs4 = rs2 * rs2;
  float rs8 = rs4 * rs4;
  float rs24 = rs8 * rs8 * rs8;
  envRefl += uSunColor * (rs24 * 0.72 + pow(reflSun, 140.0) * 1.75) * (0.32 + 0.68 * uSun);
  envRefl *= smoothstep(-0.14, 0.10, R.y) * 0.76 + 0.24;

  float specBroad = pow(max(dot(N, H), 0.0), 100.0);
  float specGlint = pow(max(dot(N, H), 0.0), 360.0);
  float sparkle = smoothstep(0.54, 0.95, wtNoise(q * 42.0 + vec2(uTime * 1.4, -uTime * 1.2)));

  vec3 col = body * (0.48 + 0.78 * nDotL);
  col = mix(col, envRefl, clamp(fresnel * 0.88, 0.0, 0.90));
  col += uSky * (0.04 + fresnel * 0.14) * mix(0.85, 1.12, uSun);
  // Glints stay sun-driven, so night water reads dark instead of stippled white.
  col += uSunColor * (specBroad * (0.68 + 0.58 * uSun)
       + specGlint * (0.32 + sparkle * 1.35) * uSun) * uGlint;

  // --- dual-octave chromatic caustics webbing across pale sandy bottom ----------------
  float c1 = wtRidge(q * 7.6 + vec2(uTime * 0.22, -uTime * 0.17));
  float c2 = wtRidge(q * 10.2 - vec2(uTime * 0.16, uTime * 0.20) + 7.0);
  float cShift = wtRidge(q * 10.2 - vec2(uTime * 0.16, uTime * 0.20) + vec2(7.04, 6.96));
  float caustic = pow(c1 * c2, 2.5);
  vec3 causticCol = mix(uShallow, vec3(0.86, 1.0, 0.98), 0.45) * caustic
                  + vec3(0.08, 0.14, 0.18) * pow(c1 * cShift, 2.7);
  col += causticCol * 0.58 * (1.0 - deepT) * (0.35 + 0.65 * uSun) * uCaustic;

  // --- layered lacy surf breakers, shore lip & whitecaps -------
  float shore = clamp(vShore, 0.0, 1.0);
  float surfA = 0.0;
  float surfB = 0.0;
  if (shore < 0.47) {
    float foamPorosity = 0.68 + 0.44 * wtFbm(q * 18.5 + vec2(uTime * 0.24, -uTime * 0.18));
    surfA = smoothstep(0.60, 0.90,
      fract(shore * 9.0 - uTime * 0.55 + wtNoise(q * 3.4) * 0.30))
      * (1.0 - smoothstep(0.0, 0.46, shore)) * foamPorosity;
    if (shore < 0.29) {
      surfB = smoothstep(0.72, 0.95,
        fract(shore * 14.0 - uTime * 0.82 + 0.5 + wtNoise(q * 5.2 + 9.0) * 0.24))
        * (1.0 - smoothstep(0.0, 0.28, shore)) * foamPorosity;
    }
  }
  float shoreLip = (shore < 0.12)
    ? (1.0 - smoothstep(0.0, 0.115, shore)) * (0.68 + 0.32 * wtNoise(q * 19.0 + uTime * 0.6))
    : 0.0;
  float lacyCrest = smoothstep(0.50, 0.72, h) * uTurbulence;
  float lacyFoam = (lacyCrest > 0.001)
    ? lacyCrest * smoothstep(0.56, 0.85, wtFbm(q * 12.0 - vec2(uTime * 0.35, uTime * 0.28))) * 0.22
    : 0.0;
  float whitecaps = smoothstep(0.93, 1.0, wtRidge(q * 6.8 + vec2(uTime * 0.5, uTime * 0.22)))
    * smoothstep(0.35, 0.85, uWind)
    * (1.0 - smoothstep(0.05, 0.5, shore)) * 0.16;
  float rainRipples = uRain * smoothstep(0.72, 0.95,
    sin(q.x * 34.0 + uTime * 15.0) * cos(q.y * 31.0 - uTime * 13.0)) * 0.18;
  float confFoam = (confLine > 0.001)
    ? confLine * smoothstep(0.45, 0.85, wtFbm(q * 14.0 - vec2(uTime * 0.4, uTime * 0.3))) * 0.55
    : 0.0;
  float wakeFoam = max(0.0, wakeWave) * 0.42;

  float foam = clamp(
    (surfA + surfB * 0.85 + shoreLip * 1.05 + lacyFoam + whitecaps + rainRipples
      + confFoam + wakeFoam + ringFoam)
      * uFoamStrength,
    0.0,
    1.0
  );
  float foamAA = max(fwidth(foam), 0.02);
  foam = smoothstep(0.42 - foamAA, 0.74 + foamAA, foam);
  vec3 foamColor = mix(vec3(0.985, 1.0, 1.0), uSunColor, 0.05)
    * (0.95 + 0.10 * uSun) * mix(0.42, 1.0, uSun);
  col = mix(col, foamColor, foam);

  // Faint glassy meniscus right at the cutaway block perimeter.
  float rim = smoothstep(1.452, 1.492, max(abs(vLocalPos.x), abs(vLocalPos.z)));
  col += mix(uShallow, vec3(0.74, 0.98, 1.0), 0.62) * rim * 0.15;

  // Moon-phase nocturnal radiance: silver glint path + faint shoreline shimmer
  float moonVis = smoothstep(0.42, 0.04, uSun) * (1.0 - uRain * 0.68);
  if (moonVis > 0.01) {
    float mRad = clamp(uMoonRad, 0.12, 1.0);
    float mGlint = pow(wtNoise(q * 22.0 + vec2(-uTime * 1.1, uTime * 0.9)), 10.0) * smoothstep(-0.1, 0.55, h);
    float mPathDot = max(0.0, dot(normalize(vLocalPos.xz + vec2(0.0001)), vec2(-0.5219, -0.8530)));
    float mPath = mPathDot * mPathDot * mPathDot;
    col += vec3(0.76, 0.90, 1.0) * (mGlint * (0.24 + 0.92 * mRad) + mPath * 0.28 * mRad) * moonVis;
    col += vec3(0.36, 0.78, 0.90) * foam * moonVis * (0.18 + 0.50 * mRad);
  }

  float alpha = mix(uMinAlpha, 0.92, shallowT * 0.30 + deepT * 0.60);
  alpha = clamp(max(alpha, foam * 0.97), uMinAlpha, 0.96);

  col = plApplyVolumetricFog(col, vWorldPos);

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const WATER_WALL_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uTideAmp;
uniform float uTidePeriod;
uniform float uTidePhase;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
void main() {
  vUv = uv;
  vec3 pos = position;
  // Only the top edge of the cut face follows the tide; the bed stays put.
  if (uv.y > 0.5) {
    float tide = uTideAmp * sin(uTime * 6.2831853 / max(uTidePeriod, 0.001) + uTidePhase);
    pos.y += tide;
  }
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNorm = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const WATER_WALL_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uDY;
uniform float uSun;
uniform float uMoonRad;
uniform vec3 uSky;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform float uClarity;
uniform vec3 uConfSeam;
uniform float uConfWidth;
uniform float uConfStrength;
uniform vec3 uConfShallow;
uniform vec3 uConfDeep;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
${PLACES_VOLUMETRIC_FOG_GLSL}

float wwHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float wwNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wwHash(i), wwHash(i + vec2(1.0, 0.0)), f.x),
    mix(wwHash(i + vec2(0.0, 1.0)), wwHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  if (uDY < 90.0 && vWorldPos.y > uDY && dot(vWorldPos.xz, vWorldPos.xz) < 110.0 && vWorldPos.y < 14.0) discard;
  float depthMix = 1.0 - vUv.y;

  // Turquoise at the surface fading into cobalt depth, exactly like the
  // translucent cut reference blocks.
  vec3 col = mix(uShallow * 1.08, uDeep * 0.66, pow(depthMix, 0.55));
  col *= mix(0.38, 1.0, uSun);
  // Keep the cut face continuous with the confluence drawn on the surface.
  float confLine = (1.0 - smoothstep(
    0.0, max(uConfWidth, 0.0001), abs(dot(vWorldPos.xz, uConfSeam.xy) - uConfSeam.z)
  )) * uConfStrength;
  vec3 confCol = mix(uConfShallow * 1.08, uConfDeep * 0.66, pow(depthMix, 0.55));
  col = mix(col, confCol * mix(0.38, 1.0, uSun), confLine * 0.7);
  col = mix(col, uSky * 0.92, smoothstep(0.0, 0.06, vUv.y) * 0.24);

  // Sediment laminations settled on the cross-section.
  float sediment = 0.5 + 0.5 * sin(
    vWorldPos.y * 24.0 + sin(vWorldPos.x * 4.6 + vWorldPos.z * 3.8) * 1.6
  );
  col *= 0.92 + 0.12 * sediment;

  // Slow caustic webbing and slanted crepuscular light curtains filtering down the water column.
  float caustic = sin(vWorldPos.x * 9.0 + vWorldPos.z * 8.5 + uTime * 1.9) * 0.5 + 0.5;
  caustic *= sin(vUv.y * 16.0 - uTime * 1.4) * 0.5 + 0.5;
  col += uShallow * caustic * 0.32 * (0.4 + 0.6 * uSun) * vUv.y;

  float slantX = vUv.x * 8.5 + (1.0 - vUv.y) * 2.2 + uTime * 0.08;
  float shaftA = smoothstep(0.54, 0.95, wwNoise(vec2(slantX, vUv.y * 1.2)));
  float shaftB = smoothstep(0.58, 0.96, wwNoise(vec2(slantX * 1.6 - 2.3, vUv.y * 1.6 - uTime * 0.04)));
  col += mix(uShallow, vec3(1.0, 0.94, 0.80), 0.42) * (shaftA * 0.7 + shaftB * 0.45) * 0.16 * pow(vUv.y, 0.85) * (0.35 + 0.65 * uSun);

  // Two tiers of continuously rising micro-bubbles drifting inside the cross-section.
  vec2 riseUv1 = vec2(vUv.x * 26.0, fract(vUv.y * 11.0 - uTime * 0.38));
  vec2 bCell1 = vec2(floor(riseUv1.x), floor(vUv.y * 11.0 - uTime * 0.38));
  float bSeed1 = wwHash(bCell1);
  float bubble1 = 0.0;
  if (bSeed1 >= 0.76) {
    vec2 bLocal1 = vec2(fract(riseUv1.x) - 0.5, fract(riseUv1.y) - 0.5);
    float wobble1 = sin(uTime * 2.4 + bSeed1 * 18.0) * 0.16;
    vec2 d1 = bLocal1 + vec2(wobble1, 0.0);
    float d1sq = dot(d1, d1);
    if (d1sq < 0.0225) bubble1 = 1.0 - smoothstep(0.05, 0.15, sqrt(d1sq));
  }

  vec2 riseUv2 = vec2(vUv.x * 42.0 + 3.1, fract(vUv.y * 18.0 - uTime * 0.56));
  vec2 bCell2 = vec2(floor(riseUv2.x), floor(vUv.y * 18.0 - uTime * 0.56));
  float bSeed2 = wwHash(bCell2 + 17.0);
  float bubble2 = 0.0;
  if (bSeed2 >= 0.84) {
    vec2 bLocal2 = vec2(fract(riseUv2.x) - 0.5, fract(riseUv2.y) - 0.5);
    float d2sq = dot(bLocal2, bLocal2);
    if (d2sq < 0.0144) bubble2 = 1.0 - smoothstep(0.04, 0.12, sqrt(d2sq));
  }
  col += vec3(0.88, 0.99, 1.0) * (bubble1 * 0.28 + bubble2 * 0.22);

  // Aquarium glass-block Fresnel + directional specular sheen + beveled corner glint along cut water walls.
  vec3 wallN = normalize(vWorldNorm);
  vec3 wallV = normalize(cameraPosition - vWorldPos);
  float wf = 1.0 - clamp(abs(dot(wallN, wallV)), 0.0, 1.0);
  float wallFres = wf * wf * wf;
  vec3 wallH = normalize(uVolSunDir + wallV);
  float ws = max(dot(wallN, wallH), 0.0);
  float ws2 = ws * ws;
  float ws4 = ws2 * ws2;
  float ws8 = ws4 * ws4;
  float ws16 = ws8 * ws8;
  float ws32 = ws16 * ws16;
  float wallSpec = ws32 * ws32 * ws32;
  float edgeBead = smoothstep(0.04, 0.0, abs(abs(vUv.x - 0.5) - 0.5));
  col = mix(col, mix(uSky, vec3(0.86, 0.97, 1.0), 0.38), wallFres * 0.42 * mix(0.45, 1.0, uSun));
  col += uVolSunColor * wallSpec * 0.32 * (0.3 + 0.7 * uSun);
  col += vec3(0.68, 0.96, 1.0) * edgeBead * 0.16 * mix(0.4, 1.0, uSun);

  // Moonlit column caustics & cutaway tidal datum hairline
  float nightMoon = smoothstep(0.42, 0.04, uSun) * clamp(uMoonRad, 0.12, 1.0);
  col += vec3(0.56, 0.80, 1.0) * caustic * 0.28 * nightMoon * vUv.y;
  float datumTick = smoothstep(0.016, 0.0, abs(vUv.y - 0.82)) * 0.20;
  col += vec3(0.74, 0.94, 1.0) * datumTick;

  // Submerged swaying kelp/reed silhouettes & drifting fish inside the clear cut pane.
  float sway = sin(vUv.x * 16.0 + uTime * 1.35 + vUv.y * 4.5) * 0.025 * vUv.y;
  float frondField = wwNoise(vec2((vUv.x + sway) * 22.0, vUv.y * 3.8));
  float frondMask = smoothstep(0.62, 0.90, frondField) * (1.0 - smoothstep(0.18, 0.72, vUv.y));
  vec3 kelpCol = mix(uDeep * 0.35, vec3(0.10, 0.24, 0.16), 0.65) * mix(0.45, 1.0, uSun);
  col = mix(col, kelpCol, frondMask * 0.42 * uClarity);

  // Subtle horizontal fish silhouettes gliding cleanly through mid-water depth.
  float fTrackA = fract(vUv.x + uTime * 0.045 + 0.18);
  vec2 fdA = (vec2(fTrackA - 0.5, vUv.y - 0.48 - sin(uTime * 1.1) * 0.02)) * vec2(1.0, 2.8);
  float fishA = (1.0 - smoothstep(0.022, 0.042, length(fdA))) * smoothstep(0.16, 0.26, uClarity);
  float fTrackB = fract(1.0 - vUv.x + uTime * 0.032 + 0.64);
  vec2 fdB = (vec2(fTrackB - 0.5, vUv.y - 0.62 + sin(uTime * 0.85 + 2.0) * 0.018)) * vec2(1.0, 3.0);
  float fishB = (1.0 - smoothstep(0.018, 0.034, length(fdB))) * smoothstep(0.16, 0.26, uClarity);
  vec3 fishCol = mix(uDeep * 0.5, vec3(0.76, 0.84, 0.88), 0.55) * mix(0.35, 1.0, uSun);
  col = mix(col, fishCol, clamp(fishA + fishB, 0.0, 1.0) * 0.38);

  // Crisp white surf-crest rim at the waterline, then darker sandy bed below.
  float surfWave = 0.5 + 0.5 * sin(vUv.x * 34.0 + uTime * 2.1 + wwNoise(vec2(vUv.x * 12.0, uTime * 0.4)) * 4.2);
  float surfRim = smoothstep(0.915 - surfWave * 0.025, 0.992, vUv.y);
  float meniscus = smoothstep(0.935, 1.0, vUv.y);
  col = mix(col, mix(uShallow * 1.24, vec3(0.96, 0.99, 1.0), 0.65), surfRim * 0.55);
  col = mix(col, mix(uSky, vec3(0.95, 1.0, 1.0), 0.86), meniscus * (0.68 + 0.20 * nightMoon));
  float bed = (1.0 - smoothstep(0.0, 0.16, vUv.y));
  col = mix(col, mix(vec3(0.74, 0.66, 0.48), uShallow * 0.42, 0.35), bed * 0.36);

  // Clearer upper water pane lets submerged terrain & basin edges show right through.
  float alpha = mix(0.32, 0.82, pow(depthMix, 0.88)) * (1.10 - uClarity * 0.34);
  alpha = clamp(max(alpha, max(surfRim * 0.66, max(meniscus * 0.78, wallFres * 0.28))), 0.26, 0.88);

  col = plApplyVolumetricFog(col, vWorldPos);

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
