import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Only dimensions and arc lengths vary between boxes. Evaluate the spherical
// corner directions and projected UV angles once per indexed unit-box grid.
function makeTemplate(segments: number) {
  const n = segments * 2 + 1;
  const box = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const source = box.attributes.position;
  const signs = new Int8Array(source.count * 3);
  const normals = new Float64Array(source.count * 3);
  const axes = new Uint8Array(source.count * 2);
  const arcs = new Float64Array(source.count * 2);
  const direction = new THREE.Vector3(),
    face = new THREE.Vector3(),
    projection = new THREE.Vector3();
  for (let i = 0; i < source.count; i++) {
    direction.fromBufferAttribute(source, i);
    face.fromBufferAttribute(box.attributes.normal, i);
    for (let a = 0; a < 3; a++) {
      const value = direction.getComponent(a);
      const sign = Math.sign(value);
      signs[3 * i + a] = sign;
      direction.setComponent(a, value - sign * (0.5 / n));
    }
    direction.normalize().toArray(normals, 3 * i);
    const u = face.x ? 2 : 0,
      v = face.y ? 2 : 1;
    for (let j = 0; j < 2; j++) {
      const axis = j ? v : u;
      projection
        .copy(direction)
        .setComponent(j ? u : v, 0)
        .normalize();
      const flip = j ? face.y !== 1 : face.x !== 1 && face.z !== -1;
      axes[2 * i + j] = axis + (projection.getComponent(axis) > 0 ? 4 : 0) + (flip ? 8 : 0);
      arcs[2 * i + j] = 1 - projection.angleTo(face) / (Math.PI / 4);
    }
  }
  const geometry = new THREE.BufferGeometry().copy(box);
  geometry.attributes.normal.array.set(normals);
  return { geometry, signs, normals, axes, arcs };
}
const templates = new Map<number, ReturnType<typeof makeTemplate>>();

export function roundedTemplate(w: number, h: number, d: number, segments: number, r: number) {
  if (segments < 1 || segments > 8 || !Number.isInteger(segments)) {
    return mergeVertices(
      new THREE.BufferGeometry().copy(new RoundedBoxGeometry(w, h, d, segments, r)),
      1e-4
    );
  }
  let template = templates.get(segments);
  if (!template) {
    template = makeTemplate(segments);
    templates.set(segments, template);
  }
  const { geometry, signs, normals, axes, arcs } = template;
  const half = [w / 2 - r, h / 2 - r, d / 2 - r];
  const arc = (Math.PI * r) / 2;
  const centers = [w, h, d].map((side) => Math.max(side - 2 * r, 0));
  const scale = centers.map((c) => (0.5 * arc) / (arc + c));
  const offset = centers.map((c, i) => c / (arc + c) + scale[i]);
  const pos = geometry.attributes.position.array,
    uv = geometry.attributes.uv.array;
  for (let i = 0; i < pos.length; i++) pos[i] = half[i % 3] * signs[i] + normals[i] * r;
  for (let i = 0; i < uv.length; i++) {
    const code = axes[i],
      axis = code & 3;
    const value = code & 4 ? arcs[i] * scale[axis] : offset[axis] + scale[axis] * (1 - arcs[i]);
    uv[i] = code & 8 ? 1 - value : value;
  }
  // Welding depends on dimensions. mergeVertices copies all attributes so
  // the next request can immediately reuse the scratch buffers.
  return mergeVertices(geometry, 1e-4);
}
