import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, ShaderChunk, type WebGLProgramParametersWithUniforms } from 'three';
import { applyPooledLights } from './pooledLights.ts';

test('unshadowed light loop keeps all contributions and follows the live light array', () => {
  const off = { color: new Color(0, 0, 0) };
  const dim = { color: new Color(0, 0, 1e-9) };
  const lights = { value: [off, dim, off, off] };
  const shader = {
    uniforms: { pointLights: lights },
    fragmentShader: '#include <lights_fragment_begin>',
    vertexShader: '',
  } as unknown as WebGLProgramParametersWithUniforms;
  applyPooledLights(shader);
  assert.ok(shader.fragmentShader.includes('i < uPointCount'));
  assert.ok(shader.fragmentShader.includes('#if NUM_POINT_LIGHT_SHADOWS > 0'));
  assert.ok(shader.fragmentShader.includes('getPointShadow('));
  assert.ok(ShaderChunk.lights_fragment_begin.includes('NUM_POINT_LIGHTS'));
  const active = shader.uniforms.uPointCount;
  assert.equal(active.value, 2);
  lights.value[3] = dim;
  assert.equal(active.value, 4);
  lights.value = [off, off];
  assert.equal(active.value, 0);
  off.color.r = 1e-12;
  assert.equal(active.value, 2);
  lights.value = [];
  assert.equal(active.value, 0);
});
