# blender -b "Stewarts Antique Record Player.blend" --python tools/assets/export-antique.py -- out.glb
# Splits the one-piece gramophone into the parts that move: RECORD, PLATTER, ARM (tone arm and sound box, pivoting at
# the foot of the horn) and CRANK (the winding handle on the side); textures down to 1K; Draco GLB.
import bpy, sys, mathutils
out = sys.argv[sys.argv.index('--') + 1]
for n in ['6ft_reference', 'Camera', 'Light', 'Circle.004']:
    o = bpy.data.objects.get(n)
    if o: bpy.data.objects.remove(o, do_unlink=True)
def only(o):
    for x in bpy.context.selected_objects: x.select_set(False)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
def separate(o, how):
    only(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type=how); bpy.ops.object.mode_set(mode='OBJECT')
    return list(bpy.context.selected_objects)
def bb(o):
    pts = [o.matrix_world @ v.co for v in o.data.vertices]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]
def mat(o): return o.material_slots[0].material.name if o.material_slots and o.material_slots[0].material else ''
def join(objs, name):
    for x in bpy.context.selected_objects: x.select_set(False)
    for x in objs: x.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); objs[0].name = name; return objs[0]
def centre(o, name):
    o.name = name; only(o); bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS'); return o
def under(objs, name, at):
    e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e); e.location = at
    bpy.context.view_layer.update()
    for o in objs: mw = o.matrix_world.copy(); o.parent = e; o.matrix_world = mw
    return e
parts = separate(bpy.data.objects['Antique_Record_Player'], 'MATERIAL')
by = {}
for p in parts: by.setdefault(mat(p), []).append(p)
for p in by.get('Man', []): bpy.data.objects.remove(p, do_unlink=True)
centre(by['Record'][0], 'RECORD')
arm = separate(by['NeddleArm_Turntable'][0], 'LOOSE')
plat = max(arm, key=lambda o: bb(o)[1][0] - bb(o)[0][0]); arm.remove(plat)
centre(plat, 'PLATTER')
under([join(arm, 'ARM_MESH')], 'ARM', mathutils.Vector((0.0, 0.2555, 0.42)))
chassis = separate(by['Player_Chasis'][0], 'LOOSE')
crank = [o for o in chassis if bb(o)[0][0] > 0.175 and bb(o)[1][2] < 0.2 and bb(o)[0][1] < 0.0 and bb(o)[1][1] < 0.03]
crank = [o for o in crank if (bb(o)[1][0] - bb(o)[0][0]) > 0.01]
print('CRANK', [o.name for o in crank])
rest = [o for o in chassis if o not in crank]
join(rest, 'CHASSIS')
if crank: under([join(crank, 'CRANK_MESH')], 'CRANK', mathutils.Vector((0.18, 0.0, 0.162)))
join(by['Horn'], 'HORN')
for img in bpy.data.images:
    if img.size[0] > 1024:
        try: img.scale(1024, 1024)
        except Exception as e: print('IMG?', img.name, e)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_draco_mesh_compression_enable=True,
                          export_draco_mesh_compression_level=6, export_yup=True, export_lights=False, export_cameras=False,
                          export_image_format='JPEG', export_jpeg_quality=86)
print('EXPORTED', out)
