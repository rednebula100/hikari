# blender -b file --python tools/assets/split.py -- <object> : separate an object by material, then print each part's loose pieces
import bpy, sys
name = sys.argv[sys.argv.index('--') + 1]
o = bpy.data.objects[name]
bpy.context.view_layer.objects.active = o
for x in bpy.context.selected_objects: x.select_set(False)
o.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
parts = [x for x in bpy.context.selected_objects]
for p in parts:
    mat = p.material_slots[0].material.name if p.material_slots and p.material_slots[0].material else '-'
    bpy.context.view_layer.objects.active = p
    for x in bpy.context.selected_objects: x.select_set(False)
    p.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
    for q in bpy.context.selected_objects:
        pts = [q.matrix_world @ v.co for v in q.data.vertices]
        lo = [round(min(v[i] for v in pts), 3) for i in range(3)]; hi = [round(max(v[i] for v in pts), 3) for i in range(3)]
        print('PART', mat, q.name, len(q.data.polygons), lo, hi)
