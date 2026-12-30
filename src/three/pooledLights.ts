import { ShaderChunk, type WebGLProgramParametersWithUniforms } from 'three';

// Unshadowed lights require no sampler array indexing. Keep the physically
// based BRDF in one loop with the full light count. Using a uniform bound
// prevents the driver expanding the BRDF ten times for every material.
const pooledLights = ShaderChunk.lights_fragment_begin.replace(
  /#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_POINT_LIGHTS; i \+\+ \) \{[\s\S]*?#pragma unroll_loop_end/,
  (original) => `
#if NUM_POINT_LIGHT_SHADOWS > 0
  ${original}
#else
  for ( int i = 0; i < uPointCount; i ++ ) {
    pointLight = pointLights[ i ];
    getPointLightInfo( pointLight, geometryPosition, directLight );
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#endif`
);

export function applyPooledLights(shader: WebGLProgramParametersWithUniforms): void {
  const lights = shader.uniforms.pointLights;
  if (!lights || !shader.fragmentShader.includes('#include <lights_fragment_begin>')) return;
  shader.uniforms.uPointCount = {
    get value() {
      // Keep the light array and program key stable. Only omit the suffix
      // whose uploaded radiance is exactly zero, including between transitions.
      const pool = lights.value;
      let count = pool.length;
      while (count > 0) {
        const c = pool[count - 1].color;
        if (c.r !== 0 || c.g !== 0 || c.b !== 0) break;
        count--;
      }
      return count;
    },
  };
  shader.fragmentShader =
    'uniform int uPointCount;\n' +
    shader.fragmentShader.replace('#include <lights_fragment_begin>', pooledLights);
}
