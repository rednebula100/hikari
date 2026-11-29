import bpy, mathutils
dg = bpy.context.evaluated_depsgraph_get()
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    e = o.evaluated_get(dg); m = e.to_mesh()
    if not len(m.vertices): e.to_mesh_clear(); continue
    pts = [o.matrix_world @ v.co for v in m.vertices]
    lo = [min(p[i] for p in pts) for i in range(3)]; hi = [max(p[i] for p in pts) for i in range(3)]
    mats = sorted({s.material.name for s in o.material_slots if s.material})
    print('BB', repr(o.name), 'min', [round(x,3) for x in lo], 'max', [round(x,3) for x in hi], 'origin', [round(x,3) for x in o.matrix_world.translation], 'mats', mats[:5])
    e.to_mesh_clear()
