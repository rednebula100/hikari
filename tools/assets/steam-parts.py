# blender -b --python tools/assets/steam-parts.py -- <stl> <outdir>
# Survey of the valve steam engine's loose parts, for rigging its motion: prints every part with an id, its box and
# centre, and renders orthographic views (front: looking along +y; top: looking down) with parts tinted by id so the
# moving ones (crank, connecting rod, crosshead, piston rod, eccentric, valve rod) can be told apart.
import bpy, sys, colorsys
from mathutils import Vector
src, outdir = sys.argv[sys.argv.index('--') + 1:][:2]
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
rows = []
for p in parts:
    mn, mx = box(p); rows.append((p, mn, mx))
rows.sort(key=lambda r: ((r[1] + r[2]) / 2).x)
for i, (p, mn, mx) in enumerate(rows):
    p.name = 'P%03d' % i
    c = (mn + mx) / 2; d = mx - mn
    if max(d) > 2.5 or len(p.data.polygons) > 3000:
        print('P%03d' % i, 'faces', len(p.data.polygons), 'size', tuple(round(v, 1) for v in d), 'centre', tuple(round(v, 1) for v in c))
    m = bpy.data.materials.new('m%d' % i); h = (i * 0.618) % 1
    m.diffuse_color = (*colorsys.hsv_to_rgb(h, .7, .9), 1); p.data.materials.clear(); p.data.materials.append(m)
scn = bpy.context.scene
scn.render.engine = 'BLENDER_WORKBENCH'; scn.display.shading.color_type = 'MATERIAL'; scn.display.shading.light = 'STUDIO'
scn.render.resolution_x = 1800; scn.render.resolution_y = 1100
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 56
# hide the base plate so the mechanism shows
for p, mn, mx in rows:
    d = mx - mn
    if d.x > 45 and d.y > 25: p.hide_render = True
def shot(name, loc, rot):
    cam.location = loc; cam.rotation_euler = rot
    scn.render.filepath = outdir + '/' + name + '.png'; bpy.ops.render.render(write_still=True)
import math
shot('front', (3, -60, -13), (math.pi / 2, 0, 0))          # looking along +y
shot('back', (3, 60, -13), (math.pi / 2, 0, math.pi))
shot('top', (3, 2, 40), (math.pi, 0, 0))                    # the model's up is −z: look from below z (its top)
print('RENDERED')
