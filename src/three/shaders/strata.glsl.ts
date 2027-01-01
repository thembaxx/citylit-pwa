import { SEASON_MORPH_GLSL, SEASON_UNIFORMS_GLSL } from './season.glsl';
import { NOISE_GLSL } from './noise.glsl';

/** Vertex declarations injected into MeshStandardMaterial's `<common>` block. */
export const STRATA_VERT_COMMON = /* glsl */ `
attribute float aTopY;
varying vec3 vPlacePos;
varying vec3 vPlaceNorm;
varying float vTopY;
varying vec3 vVolFogWPos;
`;

/** Capture local attributes before the world transform is resolved. */
export const STRATA_VERT_BEGIN = /* glsl */ `
vPlacePos = position;
vPlaceNorm = normal;
`;

/** World-space position, normal and top-height for seamless cutaway strata. */
export const STRATA_VERT_WORLD = /* glsl */ `
vec4 plStrataWorld = modelMatrix * vec4(transformed, 1.0);
vVolFogWPos = plStrataWorld.xyz;
vPlacePos = plStrataWorld.xyz;
vPlaceNorm = normalize(mat3(modelMatrix) * objectNormal);
vTopY = aTopY + modelMatrix[3].y;
`;

export const STRATA_FRAG_COMMON = /* glsl */ `
varying vec3 vPlacePos;
varying vec3 vPlaceNorm;
varying float vTopY;
varying vec3 vVolFogWPos;
uniform float uDY;
uniform float uRN;
uniform float uWT;
uniform float uWaterY;
${SEASON_UNIFORMS_GLSL}
${SEASON_MORPH_GLSL}
${NOISE_GLSL}

float plStrataRelief(float horizCoord, float posY, float topY, float span, vec2 xz) {
  float depthBelow = max(0.0, topY - posY);
  float layerT = clamp(depthBelow / span, 0.0, 1.0);
  float warp = (clNoise2(vec2(horizCoord * 1.4, posY * 1.6)) - 0.5) * 0.20
             + (clNoise2(vec2(xz.x * 0.5 + xz.y * 0.35, posY * 0.7)) - 0.5) * 0.10;
  float layer = clamp(layerT + warp, 0.0, 1.0);
  // Sedimentary shelves + cross-bedding micro-striations + recessed contact seams + vertical cleavage fissures.
  float lamination = sin(
    layer * 156.0 + horizCoord * 2.4
    + clNoise2(vec2(horizCoord * 2.8, posY * 3.6)) * 3.5
  ) * 0.044;
  float crossBed = sin(layer * 310.0 + horizCoord * 6.5) * 0.015;
  float shelfStep = smoothstep(0.39, 0.47, layer) * 0.068
                  + smoothstep(0.62, 0.70, layer) * 0.062;
  float contact = (1.0 - smoothstep(0.0, 0.020, abs(layer - 0.175)))
                + (1.0 - smoothstep(0.0, 0.020, abs(layer - 0.44)))
                + (1.0 - smoothstep(0.0, 0.020, abs(layer - 0.66)));
  float fissure = smoothstep(0.87, 0.99, clNoise2(vec2(horizCoord * 6.4 + posY * 1.4, posY * 2.5)));
  float pebbles = smoothstep(0.65, 0.90, clNoise2(vec2(horizCoord * 16.5, posY * 20.5)));
  return lamination + crossBed + shelfStep - contact * 0.08 - fissure * 0.115 + pebbles * 0.038;
}

float plTopRelief(vec2 xz) {
  float broad = clNoise2(xz * 3.8);
  float fine = clNoise2(xz * 19.5);
  float micro = clNoise2(xz * 46.0);
  float pebbleDust = smoothstep(0.72, 0.94, clNoise2(xz * 78.0));
  return broad * 0.145 + fine * 0.048 + micro * 0.018 + pebbleDust * 0.012;
}

float plCliffRelief(vec3 wp) {
  float bedWarp = clNoise2(wp.xz * 2.1 + vec2(wp.y * 0.4, -wp.y * 0.3)) * 0.24;
  float shelves = sin((wp.y + bedWarp) * 26.0) * 0.046 + sin((wp.y + bedWarp * 0.6) * 62.0) * 0.022;
  float cracks = smoothstep(0.80, 0.97, clNoise2(vec2(wp.x * 6.8 + wp.z * 5.9, wp.y * 2.5)));
  float microJoint = smoothstep(0.78, 0.96, clNoise2(vec2(wp.x * 15.0 - wp.z * 11.0, wp.y * 7.0)));
  float scree = clNoise2(wp.xz * 24.0 + wp.y * 10.0) * 0.026;
  return shelves - cracks * 0.072 - microJoint * 0.024 + scree;
}

float plShoreWetness(vec3 wp) {
  if (uWaterY < -5.0) return 0.0;
  float n = (clNoise2(wp.xz * 7.8) - 0.5) * 0.048;
  float rel = wp.y - (uWaterY + n);
  float aboveBand = 1.0 - smoothstep(0.0, 0.135, max(0.0, rel));
  float belowBed = smoothstep(-0.36, -0.01, rel);
  return clamp(aboveBand * mix(0.68, 1.0, belowBed), 0.0, 1.0);
}
`;

/**
 * Geological cutaway: topsoil -> terracotta clay -> sandstone -> bedrock,
 * warped by 2D/3D noise in world space so all four walls meet organically,
 * plus triplanar cliff rock bedding and capillary wet shorelines on terrain slopes.
 */
export const STRATA_COLOR_FRAGMENT = /* glsl */ `
#include <color_fragment>
{
  float verticalFace = 1.0 - abs(vPlaceNorm.y);
  float atSliceEdge = step(1.42, max(abs(vPlacePos.x), abs(vPlacePos.z)));
  float isCutWall = smoothstep(0.45, 0.82, verticalFace) * atSliceEdge;

  if (isCutWall > 0.5) {
    float baseY = -0.55;
    float span = max(0.5, vTopY - baseY);
    float depthBelow = max(0.0, vTopY - vPlacePos.y);
    float layerT = clamp(depthBelow / span, 0.0, 1.0);
    float horizCoord = abs(vPlaceNorm.x) > abs(vPlaceNorm.z) ? vPlacePos.z : vPlacePos.x;

    // Organic band warp: 2D along the exposed face + 3D for corner continuity.
    float warp = (clFbm2(vec2(horizCoord * 1.4, vPlacePos.y * 1.6)) - 0.5) * 0.22
               + (clFbm3(vec3(vPlacePos.xz * 0.5, vPlacePos.y * 0.7)) - 0.5) * 0.12;
    float layer = clamp(layerT + warp, 0.0, 1.0);

    // Reference-inspired geological sequence: dark humus -> pale beach sand ->
    // terracotta iron clay -> golden ochre -> cream sandstone -> blue shale ->
    // dark bedrock, with the per-landmark palette still tinting each band.
    vec3 cHumus = mix(diffuseColor.rgb, vec3(0.22, 0.15, 0.09), 0.66);
    vec3 cSand = mix(diffuseColor.rgb, vec3(0.92, 0.84, 0.65), 0.56);
    vec3 cClay = mix(diffuseColor.rgb, vec3(0.55, 0.34, 0.24), 0.52);
    vec3 cOchre = mix(diffuseColor.rgb, vec3(0.76, 0.63, 0.45), 0.50);
    vec3 cSandstone = mix(diffuseColor.rgb, vec3(0.89, 0.80, 0.62), 0.56);
    vec3 cShale = mix(diffuseColor.rgb, vec3(0.35, 0.35, 0.34), 0.56);
    vec3 cBedrock = mix(diffuseColor.rgb, vec3(0.16, 0.17, 0.19), 0.64);

    vec3 strataCol = cHumus;
    strataCol = mix(strataCol, cSand, smoothstep(0.030, 0.070, layer));
    strataCol = mix(strataCol, cClay, smoothstep(0.100, 0.170, layer));
    strataCol = mix(strataCol, cOchre, smoothstep(0.265, 0.330, layer));
    strataCol = mix(strataCol, cSandstone, smoothstep(0.400, 0.470, layer));
    strataCol = mix(strataCol, cShale, smoothstep(0.630, 0.700, layer));
    strataCol = mix(strataCol, cBedrock, smoothstep(0.840, 0.920, layer));

    // Thin chalk, iron-oxide and manganese seams split the broad bands.
    float chalk = 1.0 - smoothstep(0.0, 0.026, abs(layer - 0.30));
    float ironSeam = 1.0 - smoothstep(0.0, 0.020, abs(layer - 0.52));
    float manganese = 1.0 - smoothstep(0.0, 0.024, abs(layer - 0.745));
    strataCol = mix(strataCol, vec3(0.96, 0.92, 0.80), chalk * 0.46);
    strataCol = mix(strataCol, cClay * 1.02, ironSeam * 0.24);
    strataCol = mix(strataCol, vec3(0.21, 0.20, 0.21), manganese * 0.40);

    // Fine laminated bedding planes, warped so they read as real sediment.
    float lamination = 0.5 + 0.5 * sin(
      layer * 148.0 + horizCoord * 2.4
      + clNoise2(vec2(horizCoord * 2.6, vPlacePos.y * 3.4)) * 3.4
    );
    strataCol *= 0.93 + 0.12 * lamination;

    // Rain-washed erosion gullies streak vertically down the exposed face.
    float gully = smoothstep(0.62, 0.96, clNoise2(vec2(horizCoord * 5.2, vPlacePos.y * 0.55 + 3.0)))
                * smoothstep(0.06, 0.45, layer);
    strataCol *= 1.0 - gully * 0.16;

    // Soft bedding-plane shadow where each stratum meets the next.
    float contact = (1.0 - smoothstep(0.0, 0.018, abs(layer - 0.09)))
                  + (1.0 - smoothstep(0.0, 0.018, abs(layer - 0.175)))
                  + (1.0 - smoothstep(0.0, 0.018, abs(layer - 0.30)))
                  + (1.0 - smoothstep(0.0, 0.018, abs(layer - 0.44)))
                  + (1.0 - smoothstep(0.0, 0.018, abs(layer - 0.66)))
                  + (1.0 - smoothstep(0.0, 0.018, abs(layer - 0.87)));
    strataCol *= 1.0 - clamp(contact, 0.0, 1.0) * 0.17;

    // Quartz glints, grit and embedded pebble pockets.
    float quartz = smoothstep(0.91, 0.99, 0.5 + 0.5 * sin(
      layer * 90.0 + clNoise2(vec2(horizCoord * 3.0, vPlacePos.y * 2.5)) * 3.4
    ));
    strataCol = mix(strataCol, mix(diffuseColor.rgb, vec3(0.82, 0.78, 0.68), 0.7), quartz * 0.22);

    float grit = clNoise2(vec2(horizCoord * 64.0, vPlacePos.y * 74.0));
    strataCol *= 0.95 + grit * 0.10;

    float pebbles = smoothstep(0.66, 0.90, clNoise2(vec2(horizCoord * 16.0, vPlacePos.y * 20.0)));
    float pebbleLight = smoothstep(0.68, 0.94, clNoise2(vec2(horizCoord * 13.0 + 7.3, vPlacePos.y * 17.0 - 2.1)));
    strataCol = mix(strataCol, strataCol * 0.62, pebbles * 0.34);
    strataCol = mix(strataCol, strataCol * 1.22, pebbleLight * 0.22);

    // Deep vertical cleavage fissures in the rock.
    float fissure = smoothstep(0.90, 0.995, clNoise2(
      vec2(horizCoord * 6.4 + vPlacePos.y * 1.4, vPlacePos.y * 2.5)
    ));
    strataCol *= 1.0 - fissure * 0.34;

    // Subtle specimen corner bevel definition where perpendicular cutaway walls meet.
    float cornerProx = 1.0 - smoothstep(0.0, 0.055, abs(abs(vPlacePos.x) - abs(vPlacePos.z)));
    strataCol *= 1.0 - cornerProx * 0.08;

    // Thin dark humus and fine pale dangling rootlets directly under the grass rim.
    float humusBand = 1.0 - smoothstep(0.012, 0.068, depthBelow);
    float rootStrand = smoothstep(
      0.76,
      0.95,
      clNoise2(vec2(horizCoord * 36.0 + clNoise2(vec2(horizCoord * 6.0, depthBelow * 9.0)) * 2.2, depthBelow * 3.2))
    );
    float rootMask = rootStrand * (1.0 - smoothstep(0.015, 0.135, depthBelow)) * smoothstep(0.002, 0.016, depthBelow);
    strataCol = mix(strataCol, diffuseColor.rgb * vec3(0.20, 0.16, 0.11), humusBand * 0.94);
    strataCol = mix(strataCol, vec3(0.76, 0.70, 0.56), rootMask * 0.52);

    // Capillary damp seepage rim where the water table intersects the cutaway wall.
    if (uWaterY > -5.0) {
      float relWater = vPlacePos.y - uWaterY;
      float wallWet = (1.0 - smoothstep(-0.01, 0.14, max(0.0, relWater)))
                    * smoothstep(-0.55, -0.02, relWater);
      strataCol *= 1.0 - wallWet * 0.34;
    }

    // Ground contact shadow, with a cool reflected tint at the block base.
    float baseAO = smoothstep(-0.05, 0.60, vPlacePos.y);
    strataCol *= 0.74 + 0.26 * baseAO;
    strataCol = mix(strataCol, strataCol * vec3(0.84, 0.88, 0.98),
      (1.0 - smoothstep(0.0, 0.55, vPlacePos.y)) * 0.32);
    diffuseColor.rgb = strataCol;
  } else {
    // Terrain surface micro-relief: leaf litter, grass mottling, pebbles, sand.
    float broad = clFbm2(vPlacePos.xz * 3.8);
    float fine = clNoise2(vPlacePos.xz * 18.5);
    float micro = clNoise2(vPlacePos.xz * 44.0);
    float sprinkle = clNoise2(vPlacePos.xz * 92.0);
    float slopeHint = clamp(1.0 - vPlaceNorm.y, 0.0, 1.0);
    float cliffMask = smoothstep(0.16, 0.44, slopeHint);
    float steepRock = smoothstep(0.28, 0.58, slopeHint);

    diffuseColor.rgb *= 0.87 + 0.23 * broad + (fine - 0.5) * 0.12 + (micro - 0.5) * 0.065;
    // Worn dry straw-gold patches and darker damp earth pockets break up uniform green planes.
    if (cliffMask < 0.99) {
      float dryField = smoothstep(0.56, 0.84, clFbm2(vPlacePos.xz * 4.4 + 4.0));
      float dampHollow = smoothstep(0.60, 0.88, clFbm2(vPlacePos.xz * 6.2 - 7.3));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.19, 1.12, 0.84), dryField * 0.40 * (1.0 - cliffMask));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.72, 0.62), dampHollow * 0.24 * (1.0 - cliffMask));
    }
    // Exposed sedimentary rock shelves, dark vertical granite faces & pale scree ledges.
    if (cliffMask > 0.01) {
      float rockBand = 0.5 + 0.5 * sin(vPlacePos.y * 26.0 + clNoise2(vPlacePos.xz * 2.4) * 5.2);
      float rockFracture = smoothstep(0.78, 0.96, clNoise2(vec2(vPlacePos.x * 6.8 + vPlacePos.z * 5.9, vPlacePos.y * 2.5)));
      float rockScree = clNoise2(vPlacePos.xz * 24.0 + vPlacePos.y * 10.0);
      vec3 weatheredRock = diffuseColor.rgb * mix(0.78, 1.16, rockBand) * (0.88 + rockScree * 0.24);
      weatheredRock *= 1.0 - rockFracture * 0.30;
      // Darken steep vertical rock facets while keeping gentler ledges pale sun-baked scree/lichen.
      weatheredRock = mix(weatheredRock, weatheredRock * vec3(0.72, 0.75, 0.82), steepRock * 0.42);
      float ledgeMask = clamp((1.0 - steepRock) * 0.85 + smoothstep(0.68, 0.92, rockBand) * 0.35, 0.0, 1.0);
      float lichen = smoothstep(0.68, 0.92, clNoise2(vPlacePos.xz * 11.5 + vPlacePos.y * 4.2));
      weatheredRock = mix(weatheredRock, weatheredRock * vec3(1.18, 1.12, 0.94), lichen * 0.44 * ledgeMask);
      diffuseColor.rgb = mix(diffuseColor.rgb, weatheredRock, cliffMask);
    }
    diffuseColor.rgb *= 1.0 - slopeHint * 0.14 * (1.0 - fine);
    diffuseColor.rgb *= 1.0 - (sprinkle - 0.5) * 0.07;
    // Capillary damp shoreline band hugging the water level darkens sand & stone organically.
    float shoreWet = plShoreWetness(vPlacePos);
    diffuseColor.rgb *= 1.0 - shoreWet * 0.32;
    diffuseColor.rgb *= 1.0 - uRN * 0.16;
    // Seasonally morph the living ground cover while steep cliffs & underwater sand stay geological.
    float foliageMask = clamp((1.0 - cliffMask * 0.88) * (1.0 - shoreWet * 0.78), 0.12, 1.0);
    diffuseColor.rgb = clSeasonMorph(diffuseColor.rgb, 0.7 * foliageMask);
  }
}
`;

export const STRATA_NORMAL_FRAGMENT = /* glsl */ `
#include <normal_fragment_maps>
{
  float verticalFace = 1.0 - abs(vPlaceNorm.y);
  float atSliceEdge = step(1.42, max(abs(vPlacePos.x), abs(vPlacePos.z)));
  float isCutWall = smoothstep(0.45, 0.82, verticalFace) * atSliceEdge;

  if (isCutWall > 0.5) {
    vec3 horizAxis = abs(vPlaceNorm.x) > abs(vPlaceNorm.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    float horizCoord = abs(vPlaceNorm.x) > abs(vPlaceNorm.z) ? vPlacePos.z : vPlacePos.x;
    float baseY = -0.55;
    float span = max(0.5, vTopY - baseY);
    vec3 wN = normalize(vPlaceNorm);
    vec3 wV = normalize(cameraPosition - vPlacePos);
    float tvH = dot(wV, horizAxis) / max(abs(dot(wV, wN)), 0.25);
    float tvY = wV.y / max(abs(dot(wV, wN)), 0.25);
    float pH = horizCoord;
    float pY = vPlacePos.y;
    float layerD = 0.0;
    float curH = 1.0 - clamp(plStrataRelief(pH, pY, vTopY, span, vPlacePos.xz) * 2.2 + 0.5, 0.0, 1.0);
    for (int i = 0; i < 4; i++) {
      if (layerD >= curH) break;
      pH -= tvH * 0.008;
      pY -= tvY * 0.008;
      layerD += 0.25;
      curH = 1.0 - clamp(plStrataRelief(pH, pY, vTopY, span, vPlacePos.xz) * 2.2 + 0.5, 0.0, 1.0);
    }
    float eps = 0.008;
    float h0 = plStrataRelief(pH, pY, vTopY, span, vPlacePos.xz);
    float hx = plStrataRelief(pH + eps, pY, vTopY, span, vPlacePos.xz + horizAxis.xz * eps);
    float hy = plStrataRelief(pH, pY + eps, vTopY, span, vPlacePos.xz);

    vec3 worldGrad = horizAxis * ((hx - h0) / eps) + vec3(0.0, (hy - h0) / eps, 0.0);
    float gLen = length(worldGrad);
    worldGrad = worldGrad / (1.0 + 0.30 * gLen);
    vec3 pertWorldN = normalize(wN - worldGrad * 0.125);
    normal = normalize(normal - (viewMatrix * vec4(worldGrad, 0.0)).xyz * 0.125);
    // Dynamic normal-map reflection on damp seepage rims and quartz facets
    vec3 strataRefl = reflect(-wV, pertWorldN);
    float sFres = pow(1.0 - clamp(dot(pertWorldN, wV), 0.0, 1.0), 4.0);
    float strataGloss = smoothstep(0.68, 0.14, roughnessFactor);
    vec3 strataEnv = mix(vec3(0.28, 0.26, 0.24), vec3(0.76, 0.87, 0.99), clamp(strataRefl.y * 0.5 + 0.5, 0.0, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, strataEnv, sFres * strataGloss * 0.32);
    diffuseColor.rgb *= clamp(1.0 - layerD * 0.16, 0.82, 1.0);
  } else {
    float slopeHint = clamp(1.0 - vPlaceNorm.y, 0.0, 1.0);
    float cliffMask = smoothstep(0.16, 0.44, slopeHint);
    float eps = 0.012;
    float h0 = plTopRelief(vPlacePos.xz);
    float hx = plTopRelief(vPlacePos.xz + vec2(eps, 0.0));
    float hz = plTopRelief(vPlacePos.xz + vec2(0.0, eps));
    vec3 worldGrad = vec3((hx - h0) / eps, 0.0, (hz - h0) / eps);

    if (cliffMask > 0.02) {
      float ceps = 0.014;
      float c0 = plCliffRelief(vPlacePos);
      float cx = plCliffRelief(vPlacePos + vec3(ceps, 0.0, 0.0));
      float cy = plCliffRelief(vPlacePos + vec3(0.0, ceps, 0.0));
      float cz = plCliffRelief(vPlacePos + vec3(0.0, 0.0, ceps));
      vec3 cliffGrad = vec3((cx - c0) / ceps, (cy - c0) / ceps, (cz - c0) / ceps);
      cliffGrad -= vPlaceNorm * dot(cliffGrad, vPlaceNorm);
      worldGrad = mix(worldGrad, cliffGrad, cliffMask);
    }

    float puddle = smoothstep(0.46, 0.72, clNoise2(vPlacePos.xz * 3.2))
                 * smoothstep(0.85, 0.98, vPlaceNorm.y);
    float shoreWet = plShoreWetness(vPlacePos);
    float wetFlatten = max(clamp(uRN * (0.45 + 0.55 * puddle), 0.0, 0.95), shoreWet * 0.76);
    float reliefWeight = mix(0.084, 0.128, cliffMask) * (1.0 - wetFlatten);
    float gLen = length(worldGrad);
    worldGrad = worldGrad / (1.0 + 0.24 * gLen);
    vec3 pertTopN = normalize(normalize(vPlaceNorm) - worldGrad * reliefWeight);
    normal = normalize(normal - (viewMatrix * vec4(worldGrad, 0.0)).xyz * reliefWeight);
    // Live grazing reflection off perturbed wet rock and shoreline stone normals
    if (wetFlatten > 0.04 || cliffMask > 0.2) {
      vec3 wV = normalize(cameraPosition - vPlacePos);
      vec3 topRefl = reflect(-wV, pertTopN);
      float tFres = pow(1.0 - clamp(dot(pertTopN, wV), 0.0, 1.0), 4.0);
      vec3 skyRefl = mix(vec3(0.32, 0.34, 0.36), vec3(0.76, 0.88, 1.0), clamp(topRefl.y * 0.5 + 0.5, 0.0, 1.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, skyRefl, tFres * max(wetFlatten * 0.34, cliffMask * 0.1));
    }
  }
}
`;

export const STRATA_ROUGHNESS_FRAGMENT = /* glsl */ `
#include <roughnessmap_fragment>
{
  float verticalFace = 1.0 - abs(vPlaceNorm.y);
  float atSliceEdge = step(1.42, max(abs(vPlacePos.x), abs(vPlacePos.z)));
  float isCutWall = smoothstep(0.45, 0.82, verticalFace) * atSliceEdge;

  if (isCutWall > 0.5) {
    float horizCoord = abs(vPlaceNorm.x) > abs(vPlaceNorm.z) ? vPlacePos.z : vPlacePos.x;
    float span = max(0.5, vTopY + 0.55);
    float depthBelow = max(0.0, vTopY - vPlacePos.y);
    float layerT = clamp(depthBelow / span, 0.0, 1.0);
    float warp = (clNoise2(vec2(horizCoord * 1.4, vPlacePos.y * 1.6)) - 0.5) * 0.20;
    float layer = clamp(layerT + warp, 0.0, 1.0);
    float quartz = smoothstep(0.90, 0.99, 0.5 + 0.5 * sin(
      layer * 90.0 + clNoise2(vec2(horizCoord * 3.0, vPlacePos.y * 2.5)) * 3.4
    ));
    // Distinct physical contrast: fibrous matte humus/chalk sand (0.95-0.98),
    // compact damp shale/bedrock (0.56-0.68), bright quartz veins (0.22),
    // and satin-glossy moisture seepage near the water table (0.14).
    float humusMatte = 1.0 - smoothstep(0.015, 0.075, depthBelow);
    float baseRough = mix(0.96, 0.60, smoothstep(0.46, 0.90, layer));
    float mineralRough = mix(baseRough, 0.22, quartz * 0.76);
    mineralRough = mix(mineralRough, 0.98, humusMatte * 0.92);
    if (uWaterY > -5.0) {
      float relWater = vPlacePos.y - uWaterY;
      float wallWet = (1.0 - smoothstep(-0.01, 0.14, max(0.0, relWater)))
                    * smoothstep(-0.55, -0.02, relWater);
      mineralRough = mix(mineralRough, 0.14, wallWet * 0.85);
    }
    roughnessFactor = mix(roughnessFactor, mineralRough, 0.84);
  } else {
    float grain = clNoise2(vPlacePos.xz * 19.5);
    float slopeHint = clamp(1.0 - vPlaceNorm.y, 0.0, 1.0);
    float cliffMask = smoothstep(0.16, 0.44, slopeHint);
    float rockCleav = smoothstep(0.72, 0.96, sin(vPlacePos.y * 26.0 + clNoise2(vPlacePos.xz * 2.4) * 5.2) * 0.5 + 0.5);
    float puddle = smoothstep(0.46, 0.72, clNoise2(vPlacePos.xz * 3.2))
                 * smoothstep(0.85, 0.98, vPlaceNorm.y);
    float shoreWet = plShoreWetness(vPlacePos);
    float dryVar = clamp(roughnessFactor * (0.90 + 0.16 * grain), 0.62, 0.98);
    float cliffRough = mix(0.84, 0.56, rockCleav * 0.60);
    float surfaceRough = mix(dryVar, cliffRough, cliffMask);
    float wetMix = max(clamp(uRN * (0.48 + 0.52 * puddle), 0.0, 0.95), shoreWet * 0.92);
    roughnessFactor = mix(surfaceRough, 0.09, wetMix);
  }
}
`;
