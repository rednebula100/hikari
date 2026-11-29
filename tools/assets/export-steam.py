# blender -b --python tools/assets/export-steam.py -- <valve_steam_engine.stl> <out.glb>
# The valve steam engine (an STL: one mesh, no materials). Split into its loose parts and regrouped:
#   FLY   the flywheel and its hub, origin on the flywheel's axis (it turns in the page)
#   IRON  the bed plate and the heavy castings      BRASS  cylinders, glands and caps      STEEL  rods and pins
# Decimated to a size the page can carry, Z-up STL turned Y-up by the glTF exporter, Draco.
import bpy, sys
from mathutils import Vector
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.stl_import(filepath=src)
o = bpy.context.selected_objects[0]
bpy.context.view_layer.objects.active = o
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
parts = [x for x in bpy.context.scene.objects if x.type == 'MESH']

def box(p):
    bb = [p.matrix_world @ Vector(c) for c in p.bound_box]
    mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    return mn, mx

def mat(name, color, metal, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    return m
M = { 'IRON': mat('IRON', (.09, .085, .08), .65, .55), 'BRASS': mat('BRASS', (.78, .58, .28), 1, .3), 'STEEL': mat('STEEL', (.62, .63, .65), 1, .28), 'FLY': mat('FLY', (.11, .1, .095), .7, .42) }

# the flywheel: the largest round disc (two equal sides, one thin); its hub shares the centre
fly = max(parts, key=lambda p: (lambda d: min(d.x, d.z) * (1 if abs(d.x - d.z) < .05 * d.x and d.y < d.x * .5 else 0))(box(p)[1] - box(p)[0]))
fmn, fmx = box(fly); fc = (fmn + fmx) / 2
groups = { 'FLY': [], 'IRON': [], 'BRASS': [], 'STEEL': [] }
for p in parts:
    mn, mx = box(p); d = mx - mn; c = (mn + mx) / 2
    if p is fly or ((c - fc).length < 1.0 and max(d.x, d.z) < (fmx - fmn).x): g = 'FLY'
    elif max(d) > 30 or d.x * d.y * d.z > 300: g = 'IRON'
    elif max(d) / max(.01, min(d)) > 5: g = 'STEEL'
    else: g = 'BRASS'
    groups[g].append(p)
    p.data.materials.clear(); p.data.materials.append(M[g])
print({k: len(v) for k, v in groups.items()})

objs = []
for g, ps in groups.items():
    if not ps: continue
    for x in bpy.context.selected_objects: x.select_set(False)
    for p in ps: p.select_set(True)
    bpy.context.view_layer.objects.active = ps[0]
    bpy.ops.object.join(); j = bpy.context.view_layer.objects.active; j.name = g
    dec = j.modifiers.new('dec', 'DECIMATE'); dec.ratio = .3 if g != 'FLY' else .45
    bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.shade_smooth_by_angle(angle=0.6)
    objs.append(j)
# the flywheel turns about its own axis: put its origin there
fly_obj = bpy.data.objects['FLY']
bpy.context.scene.cursor.location = fc
for x in bpy.context.selected_objects: x.select_set(False)
fly_obj.select_set(True); bpy.context.view_layer.objects.active = fly_obj
bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
print('flywheel centre', tuple(round(v, 2) for v in fc), 'faces', sum(len(o.data.polygons) for o in objs))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_draco_mesh_compression_enable=True,
                          export_draco_mesh_compression_level=6, export_yup=True, export_lights=False, export_cameras=False)
print('EXPORTED', out)
