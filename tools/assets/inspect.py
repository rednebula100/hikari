# blender -b <file> --python tools/assets/inspect.py : print objects, parents, animation and materials of a scene
import bpy
print('=== SCENE', bpy.data.filepath, 'frames', bpy.context.scene.frame_start, bpy.context.scene.frame_end)
for o in bpy.data.objects:
    a = o.animation_data.action.name if o.animation_data and o.animation_data.action else ''
    dims = tuple(round(x, 3) for x in o.dimensions)
    print('OBJ', o.type, repr(o.name), 'parent=', o.parent.name if o.parent else '-', 'dims', dims, 'loc', tuple(round(x, 3) for x in o.location), 'act', a,
          'polys', len(o.data.polygons) if o.type == 'MESH' else '', 'mods', [m.type for m in o.modifiers], 'cons', [c.type for c in o.constraints])
for a in bpy.data.actions:
    print('ACTION', a.name, a.frame_range[:], [ (f.data_path, f.array_index) for f in a.fcurves][:12])
for m in bpy.data.materials:
    nodes = [n.type for n in m.node_tree.nodes] if m.use_nodes and m.node_tree else []
    print('MAT', repr(m.name), nodes[:10])
for d in bpy.data.drivers if hasattr(bpy.data, 'drivers') else []: print('DRV', d)
