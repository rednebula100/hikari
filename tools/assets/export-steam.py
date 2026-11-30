# blender -b --python tools/assets/export-steam.py -- <valve_steam_engine.stl> <out.glb>
# The valve steam engine (an STL: one mesh, no materials, the model's "up" is −z). A horizontal mill engine: cylinder
# with four drop valves and a centrifugal governor on the left, crosshead in a slotted guide, connecting rod to an
# overhung crank, flywheel between two bearings, and a camshaft along the side driven 1:1 by bevel gears.
# Its loose parts are regrouped by what they do, each moving group with its origin on its pivot, so the page can drive
# it as a real slider-crank (see props.ts):
#   FLY     crankshaft, flywheel, pulley, eccentric, crank web and crank pin; origin on the crank axis
#   ROD     connecting rod and its big end; origin on the crosshead pin (the small end)
#   XHEAD   crosshead, its pin and the piston rod (slides along x)
#   CAM     camshaft, its four cams and its bevel gear; origin on its axis (along x)
#   GOV     the governor's spindle, arms and balls; origin on its axis (vertical)
#   IRON / BRASS / STEEL   everything that stands still, by material
#   PIN     an empty at the crank pin's centre (child of FLY), for the kinematics
# The base plate the engine was bolted to is left out: the engine stands on the lab's own floor.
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
def near(v, t, e=.25): return all(abs(a - b) <= e for a, b in zip(v, t))
info = {}
for p in parts:
    mn, mx = box(p); info[p.name] = (mn, mx, (mn + mx) / 2, mx - mn)

# key parts, found by their size and centre (the STL never changes)
def find(size, centre, e=.25):
    for p in parts:
        mn, mx, c, d = info[p.name]
        if near(d, size, e) and near(c, centre, e): return p
    raise SystemExit('part not found: %s %s' % (size, centre))
plate = find((51.0, 30.5, 7.2), (3.3, 2.0, -5.5))
flywheel = find((18.5, 5.0, 18.5), (18.3, 5.8, -13.6))
shaft = find((1.9, 24.0, 1.8), (18.3, 5.9, -13.6))
web = find((3.5, 2.2, 5.0), (18.7, -5.0, -14.7))
crankpin = find((1.5, 4.2, 1.5), (19.4, -6.5, -16.1))
rod = find((15.3, 1.9, 5.7), (12.6, -7.3, -14.9))
xpin = find((1.2, 2.8, 1.2), (6.2, -7.2, -13.1))
pistonrod = find((25.4, 2.1, 3.6), (-4.5, -7.3, -13.1))
guide = find((11.6, 7.2, 7.6), (3.8, -7.3, -12.9))
camshaft = find((35.0, 1.7, 1.7), (-0.3, 1.4, -13.1))
pedestals = [find((11.6, 2.9, 8.0), (18.3, -2.4, -13.1)), find((11.6, 2.9, 8.0), (18.3, 15.0, -13.1))]
spindle = find((1.8, 2.1, 10.6), (-8.2, -0.1, -16.4))

C = info[flywheel.name][2]                       # crank axis (along y) through the flywheel's centre
P = info[crankpin.name][2]                       # crank pin centre
H = info[xpin.name][2]                           # crosshead pin centre
A = info[camshaft.name][2]                       # camshaft axis (along x)
G = info[spindle.name][2]                        # governor axis (vertical)
print('crank axis', tuple(round(v, 2) for v in C), 'pin', tuple(round(v, 2) for v in P), 'crosshead', tuple(round(v, 2) for v in H))

groups = {k: [] for k in ('FLY', 'ROD', 'XHEAD', 'CAM', 'GOV', 'IRON', 'BRASS', 'STEEL')}
gmn, gmx = info[guide.name][0], info[guide.name][1]
for p in parts:
    if p is plate: continue
    mn, mx, c, d = info[p.name]
    rc = ((c.x - C.x) ** 2 + (c.z - C.z) ** 2) ** .5   # distance from the crank axis
    ra = ((c.y - A.y) ** 2 + (c.z - A.z) ** 2) ** .5   # from the camshaft axis
    rg = ((c.x - G.x) ** 2 + (c.y - G.y) ** 2) ** .5   # from the governor axis
    if p in pedestals: g = 'IRON'
    elif p in (flywheel, shaft, web, crankpin): g = 'FLY'
    elif p is rod: g = 'ROD'
    elif p in (xpin, pistonrod): g = 'XHEAD'
    elif p is camshaft: g = 'CAM'
    elif p is spindle: g = 'GOV'
    # the conrod's big end: small parts round the crank pin, on the conrod's plane
    elif (c - P).length < 2.4 and abs(c.y - (-7.3)) < 1.2 and max(d) < 4: g = 'ROD'
    # what turns with the shaft: round things centred on its axis, between the pedestals' outer faces
    elif rc < .6 and -6.5 < c.y < 17 and abs(d.x - d.z) < .3: g = 'FLY'
    # the crosshead itself: inside the guide's slot, on the piston line
    elif gmn.x < c.x < gmx.x and abs(c.y - H.y) < 1.6 and abs(c.z - H.z) < 1.6 and max(d) < 4: g = 'XHEAD'
    # cams and the bevel on the camshaft: thin discs centred on its axis
    elif ra < .7 and max(d) < 4 and min(d) < 1.2: g = 'CAM'
    # the governor: what hangs on its spindle above the cylinder (the model's up is −z)
    elif rg < 3.2 and c.z < -17.5: g = 'GOV'
    elif max(d) > 30 or d.x * d.y * d.z > 300: g = 'IRON'
    elif max(d) / max(.01, min(d)) > 5: g = 'STEEL'
    else: g = 'BRASS'
    groups[g].append(p)
print({k: len(v) for k, v in groups.items()})

def mat(name, color, metal, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    return m
M = { 'IRON': mat('IRON', (.075, .07, .065), .6, .5), 'BRASS': mat('BRASS', (.78, .58, .28), 1, .28), 'STEEL': mat('STEEL', (.62, .63, .65), 1, .25),
      'FLY': mat('FLY', (.1, .09, .085), .7, .38), 'BRIGHT': mat('BRIGHT', (.72, .73, .75), 1, .18) }
MAT = { 'FLY': 'FLY', 'ROD': 'BRIGHT', 'XHEAD': 'BRIGHT', 'CAM': 'STEEL', 'GOV': 'BRASS', 'IRON': 'IRON', 'BRASS': 'BRASS', 'STEEL': 'STEEL' }
PIVOT = { 'FLY': Vector((C.x, C.y, C.z)), 'ROD': H, 'XHEAD': H, 'CAM': Vector((A.x, A.y, A.z)), 'GOV': Vector((G.x, G.y, G.z)) }

bpy.data.objects.remove(plate, do_unlink=True)
made = {}
for g, ps in groups.items():
    if not ps: continue
    for x in bpy.context.selected_objects: x.select_set(False)
    for p in ps: p.select_set(True); p.data.materials.clear(); p.data.materials.append(M[MAT[g]])
    bpy.context.view_layer.objects.active = ps[0]
    bpy.ops.object.join(); j = bpy.context.view_layer.objects.active; j.name = g
    dec = j.modifiers.new('dec', 'DECIMATE'); dec.ratio = .32 if g in ('IRON', 'BRASS', 'STEEL') else .5
    bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.shade_smooth_by_angle(angle=0.6)
    if g in PIVOT:
        bpy.context.scene.cursor.location = PIVOT[g]
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    made[g] = j
pin = bpy.data.objects.new('PIN', None); bpy.context.scene.collection.objects.link(pin)
pin.location = P; pin.parent = made['FLY']; pin.matrix_parent_inverse = made['FLY'].matrix_world.inverted()
print('faces', sum(len(o.data.polygons) for o in made.values()))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_draco_mesh_compression_enable=True,
                          export_draco_mesh_compression_level=6, export_yup=True, export_lights=False, export_cameras=False)
print('EXPORTED', out)
