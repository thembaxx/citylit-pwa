"""Offline animal compiler: sketch-spec JSON -> blended mesh -> GLB.

Run headless:
  blender --background --factory-startup --python tools/blender/animal.py -- <spec.json>

The spec is a list of soft ellipsoid blobs (the anatomy) plus swept curves
(horns, tails). Blobs are summed as a metaball field, so every limb merges
into the body with a continuous surface instead of intersecting primitives.
Vertices then inherit the colour of the nearest blob, which keeps the coat
markings attached to the anatomy that produced the surface.
"""

import json
import math
import os
import sys

import bpy
from mathutils import Vector


def hex_to_rgb(value):
    value = value.lstrip('#')
    return tuple(int(value[i : i + 2], 16) / 255.0 for i in (0, 2, 4))


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def primitive_sphere(segments=28, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1.0)
    return bpy.context.active_object


def build_blobs(spec):
    """Anatomy as one implicit (metaball) field.

    Every blob becomes a short chain of balls along its longest axis, so a
    squashed blob still reads as an ellipsoid while the field itself welds
    neighbouring parts with a smooth minimum - no union creases."""
    meta = bpy.data.metaballs.new('body')
    meta.resolution = float(spec.get('resolution', 0.012))
    meta.render_resolution = meta.resolution
    meta.threshold = float(spec.get('threshold', 0.6))
    for blob in spec['blobs']:
        point = Vector(blob['p'])
        radius = float(blob['r'])
        sx, sy, sz = blob.get('s', [1.0, 1.0, 1.0])
        axes = [sx, sy, sz]
        long_axis = axes.index(max(axes))
        stretch = max(axes) / max(min(axes), 0.25)
        count = max(1, int(round(stretch)))
        for step in range(count):
            offset = 0.0 if count == 1 else (step / (count - 1) - 0.5) * 2.0
            element = meta.elements.new()
            element.type = 'BALL'
            element.stiffness = float(blob.get('stiffness', 2.0))
            element.radius = radius * (0.82 + 0.18 * min(axes))
            position = point.copy()
            position[long_axis] += offset * radius * (max(axes) - 0.5)
            element.co = position
    obj = bpy.data.objects.new('body', meta)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    return bpy.context.view_layer.objects.active

def build_curve(spec, curve):
    data = bpy.data.curves.new('sweep', 'CURVE')
    data.dimensions = '3D'
    data.resolution_u = 12
    data.bevel_depth = float(curve.get('radius', 0.01))
    data.bevel_resolution = 5
    spline = data.splines.new('NURBS')
    points = curve['points']
    spline.points.add(len(points) - 1)
    for index, point in enumerate(points):
        spline.points[index].co = (point[0], point[1], point[2], 1.0)
        spline.points[index].radius = float(curve['radii'][index])
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(points))
    obj = bpy.data.objects.new('sweep', data)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    return bpy.context.view_layer.objects.active


def join(objects):
    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def remesh(obj, voxel):
    obj.data.remesh_voxel_size = float(voxel)
    obj.data.remesh_voxel_adaptivity = 0.0
    bpy.ops.object.voxel_remesh()


def relax(obj, iterations, factor=0.5):
    """Laplacian relaxation: blends the union seams into one surface."""
    if iterations <= 0:
        return
    modifier = obj.modifiers.new('relax', 'LAPLACIANSMOOTH')
    modifier.iterations = int(iterations)
    modifier.lambda_factor = float(factor)
    modifier.use_volume_preserve = True
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def decimate(obj, ratio):
    if ratio >= 0.999:
        return
    modifier = obj.modifiers.new('decimate', 'DECIMATE')
    modifier.ratio = float(ratio)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def smooth(obj, iterations):
    if iterations <= 0:
        return
    modifier = obj.modifiers.new('smooth', 'SMOOTH')
    modifier.factor = 0.6
    modifier.iterations = int(iterations)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def paint(obj, markers):
    mesh = obj.data
    mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    layer = mesh.color_attributes['Col']
    for index, vertex in enumerate(mesh.vertices):
        best = None
        best_distance = 1e9
        for marker in markers:
            centre = Vector(marker['p'])
            weight = float(marker.get('r', 0.1))
            scale = marker.get('s', [1.0, 1.0, 1.0])
            delta = vertex.co - centre
            distance = math.sqrt(
                (delta.x / max(weight * scale[0], 1e-4)) ** 2
                + (delta.y / max(weight * scale[1], 1e-4)) ** 2
                + (delta.z / max(weight * scale[2], 1e-4)) ** 2
            )
            if distance < best_distance:
                best_distance = distance
                best = marker
        srgb = hex_to_rgb(best['color'])
        colour = tuple(
            value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4
            for value in srgb
        )
        layer.data[index].color = (colour[0], colour[1], colour[2], 1.0)
    mesh.color_attributes.active_color = layer


def material_for(obj):
    material = bpy.data.materials.new('coat')
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new('ShaderNodeOutputMaterial')
    shader = nodes.new('ShaderNodeBsdfPrincipled')
    attribute = nodes.new('ShaderNodeVertexColor')
    attribute.layer_name = 'Col'
    shader.inputs['Roughness'].default_value = 0.62
    material.node_tree.links.new(attribute.outputs['Color'], shader.inputs['Base Color'])
    material.node_tree.links.new(shader.outputs['BSDF'], output.inputs['Surface'])
    obj.data.materials.append(material)


def main():
    argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
    if not argv:
        raise SystemExit('usage: animal.py -- <spec.json>')
    spec_path = argv[0]
    with open(spec_path, 'r', encoding='utf-8') as handle:
        spec = json.load(handle)

    reset_scene()

    body = build_blobs(spec)
    if spec.get('remesh'):
        remesh(body, spec['remesh'])
    relax(body, spec.get('relax', 24), spec.get('relaxFactor', 0.5))

    sweeps = [build_curve(spec, curve) for curve in spec.get('curves', [])]
    markers = list(spec['blobs'])
    for curve in spec.get('curves', []):
        for point in curve['points']:
            markers.append({'p': point, 'r': 0.035, 'color': curve['color']})

    obj = join([body] + sweeps) if sweeps else body
    smooth(obj, spec.get('smooth', 3))
    decimate(obj, spec.get('decimate', 0.4))
    paint(obj, markers)
    material_for(obj)

    yaw = float(spec.get('yawDeg', 0.0))
    if yaw:
        obj.rotation_euler = (0.0, 0.0, math.radians(yaw))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    bpy.ops.object.shade_smooth()

    output = os.path.join(spec['root'], spec['out']) if spec.get('root') else spec['out']
    os.makedirs(os.path.dirname(output), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.export_scene.gltf(
            filepath=output,
            export_format='GLB',
            use_selection=True,
            export_vertex_color='ACTIVE',
            export_apply=True,
        )
    except TypeError:
        bpy.ops.export_scene.gltf(filepath=output, export_format='GLB', use_selection=True)

    print('DIMS %.4f %.4f %.4f' % tuple(obj.dimensions))
    print('TRIANGLES', len(obj.data.polygons))
    print('VERTICES', len(obj.data.vertices))
    print('EXPORTED', output)


main()