# blender -b "record player.blend" --python tools/assets/export-deck.py -- out.glb
# Prepares the CGTrader record player for the web: removes the studio backdrop, gathers the tone arm under one pivot
# node (ARM), gives the record and the platter their own centred origins (RECORD, PLATTER), applies modifiers, exports
# a Draco-compressed GLB. The output is encrypted before it enters the repository (tools/assets/seal.mjs).
import bpy, sys, mathutils
out = sys.argv[sys.argv.index('--') + 1]
for n in ['Plane', 'Camera', 'Area', 'Point', 'Cylinder']:
    o = bpy.data.objects.get(n)
    if o: bpy.data.objects.remove(o, do_unlink=True)
def centre(o, name):
    o.name = name
    bpy.context.view_layer.objects.active = o
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True)
    bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
# the wood maps point at another project's folder: use the Wood066 set shipped with the model, at 1K for the web
import os
tex = os.path.join(os.path.dirname(bpy.data.filepath), 'textures', 'Wood066_2K-JPG')
for img in bpy.data.images:
    if img.name.startswith('Wood063_4K_'):
        kind = img.name.replace('Wood063_4K_', '').replace('.jpg', '')
        img.filepath = os.path.join(tex, 'Wood066_2K_' + kind + '.jpg'); img.reload()
for img in bpy.data.images:
    if img.has_data or img.filepath:
        try:
            img.reload()
            if img.size[0] > 1024: img.scale(1024, max(1, int(img.size[1] * 1024 / img.size[0])))
        except Exception as e: print('IMG?', img.name, e)
centre(bpy.data.objects['Cylinder.010'], 'RECORD')
centre(bpy.data.objects['Cylinder.009'], 'PLATTER')
pivot = mathutils.Vector((0.187, 0.213, 0.12))
arm = bpy.data.objects.new('ARM', None); bpy.context.scene.collection.objects.link(arm); arm.location = pivot
bpy.context.view_layer.update()
for n in sys.argv[sys.argv.index('--') + 2].split(','):
    o = bpy.data.objects[n]; mw = o.matrix_world.copy(); o.parent = arm; o.matrix_world = mw
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_draco_mesh_compression_enable=True,
                          export_draco_mesh_compression_level=6, export_yup=True, export_image_format='JPEG', export_jpeg_quality=86, export_lights=False, export_cameras=False)
print('EXPORTED', out)
