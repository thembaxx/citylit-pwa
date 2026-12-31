/**
 * Analytical depth- and height-stratified volumetric fog with Mie directional
 * sun in-scattering, ray wisp modulation, and focus-zone clarity.
 * Operates in linear HDR space right before tonemapping/colorspace conversion.
 */
export const PLACES_VOLUMETRIC_FOG_GLSL = /* glsl */ `
uniform vec3 uVolSunDir;
uniform vec3 uVolSunColor;
uniform vec3 uVolFogColor;
uniform vec3 uVolFogDeepColor;
uniform float uVolFogDensity;
uniform vec3 uVolFocusPos;
uniform float uVolFocusClear;
uniform float uVolCamDist;
uniform float uVolSun;
uniform float uVolTime;

vec3 plApplyVolumetricFog(vec3 sceneRgb, vec3 worldPos) {
  vec3 rayVec = worldPos - cameraPosition;
  float dist = length(rayVec);
  vec3 viewDir = rayVec / max(dist, 0.0001);

  // Preserve silhouette clarity across the centered slice
  float focusDist = length(worldPos.xz - uVolFocusPos.xz);
  float focusLens = mix(1.0, smoothstep(1.35, 4.1, focusDist), clamp(uVolFocusClear, 0.0, 1.0) * 0.88);
  if (focusLens < 0.002 || uVolFogDensity < 0.0001) return sceneRgb;

  // Adaptive near clear distance keeps the hero geological slice sharp at close range
  float nearClear = max(4.2, uVolCamDist * 0.74);
  float effDist = max(0.0, dist - nearClear);
  float farRamp = smoothstep(nearClear * 0.90, nearClear + 20.0, dist);
  if (effDist < 0.001 && farRamp < 0.001) return sceneRgb;

  // Analytical exponential height-fog ray integral above slice datum (y = -0.35)
  float y0 = -0.35;
  float falloff = 0.24;
  float camH = cameraPosition.y - y0;
  float fragH = worldPos.y - y0;
  float dH = (fragH - camH) * falloff;
  float heightIntegral;
  if (abs(dH) > 0.001) {
    heightIntegral =
      (exp(-clamp(camH * falloff, -2.0, 8.0)) - exp(-clamp(fragH * falloff, -2.0, 8.0))) / dH;
  } else {
    heightIntegral = exp(-clamp(camH * falloff, -2.0, 8.0));
  }
  heightIntegral = clamp(heightIntegral, 0.16, 2.3);

  // Two-octave animated ray wisp modulation for layered valley depth
  float wispA = sin(worldPos.x * 0.42 + worldPos.y * 0.28 + uVolTime * 0.20)
              * cos(worldPos.z * 0.38 - uVolTime * 0.16);
  float wispB = sin(worldPos.x * 0.95 - worldPos.z * 0.85 + uVolTime * 0.28)
              * cos(worldPos.y * 0.75 + uVolTime * 0.12);
  float rayWisp = 0.84 + 0.11 * wispA + 0.05 * wispB;

  float opticalDepth =
    effDist * uVolFogDensity * (0.54 + 0.88 * heightIntegral) * rayWisp
    + farRamp * uVolFogDensity * 7.2;

  float fogAmount = clamp((1.0 - exp(-opticalDepth)) * focusLens, 0.0, 0.88);
  if (fogAmount < 0.002) return sceneRgb;

  // Altitude-stratified haze color + aerial blue-shift + dual-lobe Mie solar glow
  float altMix = smoothstep(-0.35, 2.9, worldPos.y);
  vec3 hazeCol = mix(uVolFogDeepColor, uVolFogColor, altMix);
  float sunCos = max(dot(viewDir, uVolSunDir), 0.0);
  float sc2 = sunCos * sunCos;
  float sc4 = sc2 * sc2;
  float sc8 = sc4 * sc4;
  float mie = sc4 * 0.38 + sc8 * sc8 * 0.30;
  float fwd = sc2 * sqrt(sunCos) * 0.26;
  vec3 scattered = hazeCol + uVolSunColor * (mie * (0.30 + 0.70 * uVolSun) + fwd * uVolSun);

  return mix(sceneRgb, scattered, fogAmount);
}
`;
