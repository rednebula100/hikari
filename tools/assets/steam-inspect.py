# blender -b --python tools/assets/steam-inspect.py -- <stl>  : loose parts of the valve steam engine, by size
import bpy, sys, bmesh
from mathutils import Vector
path = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.stl_import(filepath=path)
o = bpy.context.selected_objects[0]
print('verts', len(o.data.vertices), 'faces', len(o.data.polygons), 'dims', tuple(round(d, 2) for d in o.dimensions))
bpy.context.view_layer.objects.active = o
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
parts = [x for x in bpy.context.scene.objects if x.type == 'MESH']
print('parts', len(parts))
rows = []
for p in parts:
    bb = [p.matrix_world @ Vector(c) for c in p.bound_box]
    mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb))); mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    rows.append((len(p.data.polygons), tuple(round(v, 1) for v in (mx - mn)), tuple(round(v, 1) for v in (mn + mx) / 2)))
rows.sort(key=lambda r: -r[0])
for r in rows[:40]: print(r)
