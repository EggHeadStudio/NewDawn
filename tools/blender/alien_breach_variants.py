"""Rebuild one rigged variant from NewDawn's own tracked Blender source.

blender -b art-source/prompt10-alien-refined-v3.blend \
  --python-exit-code 1 --python tools/blender/alien_breach_variants.py -- stalker
"""
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


variant, *options = sys.argv[sys.argv.index("--") + 1:]
if variant not in ("stalker", "giant"):
    raise ValueError(f"Unknown variant: {variant}")
giant = variant == "giant"
repo = Path(__file__).resolve().parents[2]
blend = repo / "art-source" / f"breach-{variant}.blend"
glb = repo / "public" / "assets" / "aliens" / f"breach-{variant}.glb"
if options not in ([], ["--replace"]):
    raise ValueError(f"Unknown options: {options}")
if (blend.exists() or glb.exists()) and not options:
    raise FileExistsError("Use --replace to regenerate the two variant outputs")

rig = bpy.data.objects["Alien_Rig"]
meshes = [obj for obj in rig.children if obj.type == "MESH"]
for obj in list(bpy.context.scene.objects):
    if obj != rig and obj not in meshes:
        bpy.data.objects.remove(obj, do_unlink=True)

rig.scale = (1.87, 1.48, 2.85) if giant else (1.09, 1.30, 1.43)
body = max(meshes, key=lambda mesh: len(mesh.data.vertices))
for vertex in body.data.vertices:
    x, y, z = vertex.co
    mantle = math.exp(-((z - .92) / .16) ** 2 - ((y + .035) / .26) ** 2)
    brow = math.exp(-((z - 1.09) / .10) ** 2 - ((y + .31) / .13) ** 2)
    if giant:
        vertex.co.x *= 1 + .43 * mantle + .24 * brow
        vertex.co.z += .11 * mantle + .065 * brow
        vertex.co.y += .08 * mantle
    else:
        vertex.co.x *= 1 - .18 * mantle + .28 * brow
        vertex.co.y -= .10 * brow
        vertex.co.z += .045 * brow

pigment = body.data.color_attributes.get("Pigment")
if pigment:
    tint = (0.62, 0.88, 1.26) if giant else (1.30, .79, .61)
    for datum in pigment.data:
        datum.color = tuple(min(1, datum.color[i] * tint[i]) for i in range(3)) + (1,)

# Layered, joint-weighted dermal shields share the skin draw and source rig.
vertices, faces, bindings = [], [], []


def shield(centre, normal, width, length, relief, bone):
    centre, normal = Vector(centre), Vector(normal).normalized()
    up = Vector((0, 0, 1)) if abs(normal.z) < .9 else Vector((0, 1, 0))
    right = normal.cross(up).normalized()
    up = right.cross(normal).normalized()
    outline = [(0, 1.05), (-.70, .65), (-1, .05), (-.74, -.85),
               (0, -1.2), (.74, -.85), (1, .05), (.70, .65)]
    start = len(vertices)
    for scale, depth in [(1, 0), (.86, .42), (.28, .94)]:
        for x, z in outline:
            vertices.append(centre + right * (x * width * scale)
                            + up * (z * length * scale) + normal * (depth * relief))
            bindings.append(bone)
    vertices.extend([centre + normal * relief, centre - normal * .006])
    bindings.extend([bone, bone])
    for ring in range(2):
        for i in range(8):
            a, b = start + ring * 8 + i, start + ring * 8 + (i + 1) % 8
            faces.append((a, b, b + 8, a + 8))
    for i in range(8):
        faces.extend([(start + 16 + i, start + 16 + (i + 1) % 8, start + 24),
                      (start + (i + 1) % 8, start + i, start + 25)])


def mandible(side):
    path = [(side * .085, -.35, 1.025, .022),
            (side * .145, -.425, 1.005, .019),
            (side * .13, -.49, .985, .012),
            (side * .065, -.515, 1.005, .001)]
    start = len(vertices)
    for x, y, z, radius in path:
        for i in range(8):
            angle = i * math.tau / 8
            vertices.append(Vector((x + math.cos(angle) * radius, y, z + math.sin(angle) * radius)))
            bindings.append("head")
    for ring in range(len(path) - 1):
        for i in range(8):
            a, b = start + ring * 8 + i, start + ring * 8 + (i + 1) % 8
            faces.append((a, b, b + 8, a + 8))
    faces.extend([tuple(start + i for i in reversed(range(8))),
                  tuple(start + 24 + i for i in range(8))])


for i, height in enumerate([.72, .81, .90, .97]):
    shield((0, .13 + (.035 if giant else 0), height), (0, 1, .18),
           (.19 if giant else .105) * (1 - abs(i - 1.4) * .12),
           .067 if giant else .060, .055 if giant else .045, "spine")
if giant:
    for height in [.74, .83, .91]:
        shield((0, -.10, height), (0, -1, .1), .17, .068, .038, "spine")
for side, suffix in [(-1, "L"), (1, "R")]:
    shield((side * (.215 if giant else .165), -.015, .92),
           (side * .70, .20, .5), .082 if giant else .055, .095, .045, "upper_arm." + suffix)
    for i in range(3):
        shield((side * (.325 + i * .013), -.06 - i * .038, .39 - i * .065),
               (side * .75, -.65, .05), .046 if giant else .031, .047, .027, "forearm." + suffix)
    shield((side * .16, .055, .23), (side * .3, 1, .1), .042, .09, .028, "shin." + suffix)
    mandible(side)
shield((0, -.245 if giant else -.285, 1.108), (0, -.18, 1),
       .105 if giant else .082, .13 if giant else .15, .043, "head")

armour_mesh = bpy.data.meshes.new("Breach dermal shield topology")
armour_mesh.from_pydata(vertices, [], faces)
armour_mesh.update()
armour = bpy.data.objects.new("Breach joint-weighted dermal shields", armour_mesh)
bpy.context.collection.objects.link(armour)
armour.parent = rig
armour.data.materials.append(body.data.materials[0])
for bone in set(bindings):
    group = armour.vertex_groups.new(name=bone)
    group.add([i for i, binding in enumerate(bindings) if binding == bone], 1, "REPLACE")
source_color = body.data.color_attributes["Pigment"]
armour_color = armour.data.color_attributes.new(name="Pigment", type=source_color.data_type, domain=source_color.domain)
for i, datum in enumerate(armour_color.data):
    vertex = armour_mesh.vertices[armour_mesh.loops[i].vertex_index if source_color.domain == "CORNER" else i]
    x, y, z = vertex.co
    mottling = .86 + .14 * math.sin(x * 91 + z * 47) * math.cos(y * 83 - z * 37)
    tone = (.075, .12, .14) if giant else (.17, .105, .055)
    datum.color = tuple(channel * mottling for channel in tone) + (1,)
for face in armour_mesh.polygons:
    face.use_smooth = True
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
armour.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()

reduction = body.modifiers.new("Runtime skin triangle budget", "DECIMATE")
reduction.ratio = .62
reduction.use_collapse_triangulate = True
bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_move_up(modifier=reduction.name)

animation = rig.animation_data
animation.action = None
for track in list(animation.nla_tracks):
    if track.name not in {"idle", "run"}:
        animation.nla_tracks.remove(track)
    else:
        track.mute = False
        if giant and track.name == "run":
            track.strips[0].scale = 1.5


def clip(name, poses):
    action = bpy.data.actions.new(name + "_variant")
    animation.action = action
    for frame, angles, elevation in poses:
        for bone in rig.pose.bones:
            bone.rotation_mode = "XYZ"
            bone.rotation_euler = angles.get(bone.name, (0, 0, 0))
            bone.keyframe_insert(data_path="rotation_euler", frame=frame, group=bone.name)
        root = rig.pose.bones["root"]
        root.location = rig.data.bones["root"].matrix_local.to_3x3().inverted() @ Vector((0, 0, elevation))
        root.keyframe_insert(data_path="location", frame=frame, group="root")
    animation.action = None
    track = animation.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action)


if giant:
    # 16 / 27 of the clip: contact at .8 s in a 1.35 s swing.
    clip("attack", [(1, {}, 0),
                    (12, {"spine": (-.24, 0, 0), "upper_arm.R": (-.8, 0, -.25),
                          "upper_arm.L": (-.8, 0, .25), "forearm.R": (-.65, 0, 0)}, .045),
                    (17, {"spine": (.20, 0, 0), "upper_arm.R": (-1.30, 0, -.12),
                          "upper_arm.L": (-1.28, 0, .12), "head": (.14, 0, 0)}, 0),
                    (28, {}, 0)])
else:
    # 22 / 42 of the clip: contact at .44 s in a .85 s swing.
    clip("attack", [(1, {}, 0),
                    (15, {"spine": (-.16, -.20, -.10), "upper_arm.R": (.32, 0, -.40),
                          "forearm.R": (-.45, 0, 0)}, 0),
                    (23, {"spine": (.15, .16, -.12), "upper_arm.R": (-1.35, 0, -.15),
                          "hand.R": (.58, 0, 0), "head": (.13, 0, 0)}, .035),
                    (43, {}, 0)])
    base = {"spine": (.37, 0, 0), "neck": (-.18, 0, 0), "head": (-.14, 0, 0)}
    left = {**base, "thigh.L": (-.36, 0, 0), "shin.L": (.38, 0, 0),
            "thigh.R": (.16, 0, 0), "shin.R": (.10, 0, 0),
            "upper_arm.L": (.19, 0, 0), "upper_arm.R": (-.26, 0, 0)}
    right = {**base, "thigh.R": (-.36, 0, 0), "shin.R": (.38, 0, 0),
             "thigh.L": (.16, 0, 0), "shin.L": (.10, 0, 0),
             "upper_arm.R": (.19, 0, 0), "upper_arm.L": (-.26, 0, 0)}
    clip("stalk", [(1, left, -.04), (12, right, -.04), (23, left, -.04)])
    crouch = {**base, "spine": (.48, 0, 0), "thigh.L": (-.52, 0, 0),
              "thigh.R": (-.54, 0, 0), "shin.L": (.67, 0, 0), "shin.R": (.70, 0, 0),
              "upper_arm.L": (-.30, 0, .13), "upper_arm.R": (-.36, 0, -.13)}
    clip("concealed", [(1, crouch, -.13), (19, {**crouch, "head": (-.23, .16, 0)}, -.12),
                       (37, {**crouch, "head": (-.23, -.16, 0)}, -.12), (55, crouch, -.13)])
clip("hurt", [(1, {}, 0), (4, {"spine": (-.18, -.12, .18), "head": (-.24, 0, -.12),
                              "forearm.L": (-.25, 0, 0)}, .015), (11, {}, 0)])

fall = -1 if giant else 1
clip("death", [(1, {}, 0),
               (10, {"spine": (.44, 0, .20 * fall), "head": (.23, 0, 0),
                     "thigh.L": (-.56, 0, 0), "shin.L": (.84, 0, 0),
                     "upper_arm.R": (-.62, 0, 0)}, -.12),
               (24, {"root": (.98, 0, .84 * fall), "spine": (.38, 0, 0),
                     "thigh.L": (-.38, 0, 0), "shin.L": (.5, 0, 0),
                     "forearm.R": (-.5, 0, 0)}, -.26),
               (34, {"root": (1.10, 0, .85 * fall), "spine": (.42, 0, 0),
                     "thigh.L": (-.38, 0, 0), "shin.L": (.5, 0, 0),
                     "forearm.R": (-.48, 0, 0)}, -.27)])

scene = bpy.context.scene
root = rig.pose.bones["root"]
world_to_root = (rig.matrix_world @ root.bone.matrix_local).to_3x3().inverted()


def ground_clip(name, minimum, maximum=math.inf):
    track = animation.nla_tracks[name]
    strip = track.strips[0]
    track.is_solo = True
    grounded = []
    for frame in range(math.ceil(strip.frame_start), math.floor(strip.frame_end) + 1):
        scene.frame_set(frame)
        graph = bpy.context.evaluated_depsgraph_get()
        lowest = min((obj.matrix_world @ vertex.co).z
                     for mesh in meshes for obj in [mesh.evaluated_get(graph)]
                     for vertex in obj.data.vertices)
        location = rig.evaluated_get(graph).pose.bones["root"].location.copy()
        correction = min(maximum, max(minimum, lowest)) - lowest
        grounded.append((frame, location + world_to_root @ Vector((0, 0, correction))))
    track.is_solo = False
    animation.use_nla = False
    animation.action = strip.action
    for frame, location in grounded:
        root.location = location
        root.keyframe_insert(data_path="location", frame=frame, group="root")
    animation.action = None
    animation.use_nla = True


ground_clip("death", .018)
if giant:
    ground_clip("attack", .025, .04)
else:
    ground_clip("stalk", .018, .035)
    ground_clip("concealed", .018, .035)

bpy.ops.object.select_all(action="DESELECT")
for obj in [rig, *meshes]:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.context.scene.frame_set(1)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_apply(modifier=reduction.name)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=str(glb), export_format="GLB", use_selection=True,
                          export_animation_mode="NLA_TRACKS", export_yup=True)
