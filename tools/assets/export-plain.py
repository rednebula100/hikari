# blender -b file.blend --python tools/assets/export-plain.py -- out.glb [maxTex]
# A prop as it is: cameras, lights and reference objects removed, curves turned to meshes, modifiers applied,
# textures scaled down, Draco GLB.
import bpy, sys
args = sys.argv[sys.argv.index('--') + 1:]
out, maxtex = args[0], int(args[1]) if len(args) > 1 else 1024
for o in list(bpy.data.objects):
    if o.type in ('CAMERA', 'LIGHT') or 'reference' in o.name.lower(): bpy.data.objects.remove(o, do_unlink=True)
vl = bpy.context.view_layer.objects
for o in list(bpy.data.objects):
    if o.name not in vl: continue
    if o.type in ('CURVE', 'FONT') and (o.data.bevel_depth > 0 or o.data.extrude > 0 or getattr(o.data, 'bevel_object', None)):
        for x in bpy.context.selected_objects: x.select_set(False)
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        try: bpy.ops.object.convert(target='MESH')
        except Exception as e: print('CONVERT?', o.name, e)
for img in bpy.data.images:
    try:
        if img.size[0] > maxtex: img.scale(maxtex, max(1, int(img.size[1] * maxtex / img.size[0])))
    except Exception as e: print('IMG?', img.name, e)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_draco_mesh_compression_enable=True,
                          export_draco_mesh_compression_level=6, export_yup=True, export_lights=False, export_cameras=False,
                          export_image_format='JPEG', export_jpeg_quality=86)
print('EXPORTED', out)
