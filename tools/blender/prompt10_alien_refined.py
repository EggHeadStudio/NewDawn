#!/usr/bin/env python3
"""Focused revision of the original Prompt 10 art study. Blender 4.3.

blender -b --python tools/blender/prompt10_alien_refined.py -- \
  --blend /tmp/prompt10-refined-rebuild/alien.blend \
  --glb /tmp/prompt10-refined-rebuild/alien.glb \
  --renders /tmp/prompt10-refined-rebuild/renders

Output paths must not already exist. No external assets are used.
"""
import argparse
import math
import os
import random
import sys
from mathutils import Vector, noise
import bpy
import bmesh


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("--blend", required=True)
    parser.add_argument("--glb", required=True)
    parser.add_argument("--renders", required=True)
    parser.add_argument("--skip-renders", action="store_true", help="Build and save without studio renders")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1:])


args = arguments()
for path in (args.blend, args.glb, args.renders):
    if os.path.exists(path):
        raise SystemExit("Refusing to overwrite: " + path)
for path in (os.path.dirname(os.path.abspath(args.blend)),
             os.path.dirname(os.path.abspath(args.glb)), args.renders):
    os.makedirs(path, exist_ok=True)

random.seed(10010)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for block in bpy.data.materials:
    bpy.data.materials.remove(block)


def material(name, color, roughness=.8, metallic=0.0, vertex=False):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    principled = mat.node_tree.nodes.get("Principled BSDF")
    principled.inputs["Base Color"].default_value = (*color, 1)
    principled.inputs["Roughness"].default_value = roughness
    principled.inputs["Metallic"].default_value = metallic
    if vertex:
        attr = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Pigment"
        mat.node_tree.links.new(attr.outputs["Color"], principled.inputs["Base Color"])
    return mat


skin = material("Mottled mineral-grey skin", (.23, .27, .23), .88, vertex=True)
eye_mat = material("Dark sensory organs", (.012, .012, .007), .46)
slit_mat = material("Deep facial grooves", (.025, .030, .023), .95)
nail_mat = material("Horn tips", (.105, .092, .066), .69)
floor_mat = material("Studio floor", (.12, .135, .12), .95)
marker_mat = material("Scale marker", (.62, .60, .51), .9)

parts = []


def ellipsoid(center, scale, name="mass", segments=20, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(obj)
    return obj


def tube(points, radii, name="tendon", sides=12):
    """A tapered, curved surface with flat caps; remesh fuses it to its neighbors."""
    points = [Vector(p) for p in points]
    verts, faces = [], []
    for i, point in enumerate(points):
        tangent = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        ref = Vector((0, 1, 0)) if abs(tangent.y) < .85 else Vector((1, 0, 0))
        u = tangent.cross(ref).normalized()
        v = tangent.cross(u).normalized()
        for j in range(sides):
            angle = 2 * math.pi * j / sides
            p = point + radii[i] * (math.cos(angle) * u + math.sin(angle) * v)
            verts.append(tuple(p))
    for i in range(len(points) - 1):
        for j in range(sides):
            a, b = i * sides + j, i * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.append(tuple(reversed(range(sides))))
    faces.append(tuple((len(points) - 1) * sides + j for j in range(sides)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    parts.append(obj)
    return obj


# Fused anatomical volumes. The original skeleton and general body remain,
# but the new head is a blind, forward-projecting carapace with split palps.
ellipsoid((0, .04, .66), (.125, .105, .15), "pelvis")
ellipsoid((0, .015, .79), (.14, .10, .21), "ribcage")
ellipsoid((0, -.048, .91), (.155, .11, .13), "shoulders")
ellipsoid((0, -.13, .99), (.078, .14, .085), "neck")
ellipsoid((0, -.225, 1.075), (.145, .19, .070), "cranial shield")
ellipsoid((0, -.350, 1.033), (.092, .098, .046), "lower face")
ellipsoid((0, -.315, 1.101), (.058, .125, .034), "raised central keel")
for side in (-1, 1):
    # Cranial horns sweep back into the neck; their roots are fused.
    tube([(side*.09, -.265, 1.09), (side*.16, -.18, 1.095),
          (side*.175, -.03, 1.13), (side*.15, .035, 1.18)],
         [.040, .035, .022, .004], "swept cranial crest")
    # Split, curved palps surround an inset dark feeding aperture.
    tube([(side*.072, -.32, 1.02), (side*.103, -.39, .99),
          (side*.10, -.465, .945), (side*.057, -.49, .942)],
         [.030, .026, .016, .004], "outer feeding palp", 14)
    tube([(side*.035, -.365, 1.005), (side*.050, -.43, .965),
          (side*.026, -.478, .950)],
         [.018, .014, .003], "inner feeding palp", 12)
    ellipsoid((side * .085, .064, .84), (.055, .04, .16), "scapular ridge")
    ellipsoid((side*.145, -.018, .86), (.066, .078, .085), "shoulder web")
    tube([(side*.105, -.03, .91), (side*.22, -.025, .78),
          (side*.28, -.01, .62), (side*.31, -.02, .51)],
         [.075, .062, .046, .044], "upper limb")
    ellipsoid((side*.31, -.02, .51), (.048, .047, .055), "elbow")
    tube([(side*.31, -.02, .51), (side*.33, -.07, .39),
          (side*.35, -.14, .25), (side*.36, -.20, .17)],
         [.045, .040, .028, .025], "forearm")
    ellipsoid((side*.36, -.218, .145), (.047, .066, .027), "palm")
    # Three divergent digits; two joints with a final taper.
    for digit in (-1, 0, 1):
        x = side * (.36 + digit * .027)
        endx = side * (.36 + digit * .052)
        tube([(x, -.242, .14), (x + side*digit*.01, -.29, .10),
              (endx, -.335, .056), (endx, -.35, .038)],
             [.014, .012, .009, .0045], "finger", 10)
    ellipsoid((side*.107, .045, .64), (.075, .085, .11), "hip")
    tube([(side*.105, .045, .66), (side*.14, -.055, .53),
          (side*.16, -.16, .41)], [.073, .063, .040], "thigh")
    ellipsoid((side*.16, -.16, .41), (.044, .045, .048), "knee")
    tube([(side*.16, -.16, .41), (side*.17, -.065, .29),
          (side*.16, .04, .15), (side*.16, .06, .105)],
         [.040, .033, .023, .025], "shank")
    tube([(side*.16, .06, .105), (side*.16, -.025, .075),
          (side*.16, -.12, .05)], [.031, .035, .031], "foot")
    for toe in (-1, 0, 1):
        x = side*(.16 + toe*.022)
        tube([(x, -.115, .052), (x + side*toe*.008, -.20, .035),
              (x + side*toe*.012, -.225, .03)],
             [.012, .010, .004], "toe", 10)

# Create a single watertight skin via voxel union, smooth and reduce geometry.
bpy.ops.object.select_all(action="DESELECT")
for obj in parts:
    obj.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.object
body.name = "Alien_Skin"
body.data.materials.clear()
body.data.materials.append(skin)
remesh = body.modifiers.new("Fused organic surface", "REMESH")
remesh.mode = "VOXEL"
remesh.voxel_size = .0065
remesh.use_smooth_shade = True
bpy.ops.object.modifier_apply(modifier=remesh.name)
smooth = body.modifiers.new("Relax union seams", "SMOOTH")
smooth.factor = 1.25
smooth.iterations = 4
bpy.ops.object.modifier_apply(modifier=smooth.name)
decimate = body.modifiers.new("Mobile study topology", "DECIMATE")
decimate.decimate_type = "COLLAPSE"
decimate.ratio = min(1.0, 5000 / max(1, len(body.data.polygons)))
bpy.ops.object.modifier_apply(modifier=decimate.name)
# Decimation can leave two microscopic three-edge boundaries near the
# overlapping hip/arm volumes. Close the boundaries before skin weighting.
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.0004)
boundary = [edge for edge in bm.edges if edge.is_boundary]
if boundary:
    bmesh.ops.holes_fill(bm, edges=boundary, sides=0)
bm.normal_update()
bm.to_mesh(body.data)
bm.free()
body.data.update()
for vertex in body.data.vertices:
    p = body.matrix_world @ vertex.co
    rough = noise.fractal(p * 33, 1.0, 2.0, 3)
    vertex.co += vertex.normal * max(-.0015, min(.0015, rough * .0011))
body.data.update()
for polygon in body.data.polygons:
    polygon.use_smooth = True

# Vertex pigment is exported with the mesh (zero texture dependencies).
# Patterns are deliberately restrained, not a substitute for authored skin maps.
colors = body.data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="CORNER")
for poly in body.data.polygons:
    for index in poly.loop_indices:
        vertex = body.data.vertices[body.data.loops[index].vertex_index]
        p = body.matrix_world @ vertex.co
        n = noise.fractal(p * 18, 1.0, 2.0, 3)
        mottling = max(-.038, min(.038, n * .07))
        dark = .025 if p.z < .22 else 0
        # A discolored chitinous facial shield, plus subtle body folds.
        if p.y < -.20 and p.z > 1.025:
            dark += .045 * min(1, max(0, (p.z-1.025)*15))
        if -.11 < p.y < -.055 and .72 < p.z < .90:
            dark += .010 * max(0, math.cos((p.z-.72)*80))**4
        colors.data[index].color = (max(.006, .103 + mottling - dark),
                                    max(.006, .126 + mottling - dark),
                                    max(.006, .103 + mottling * .8 - dark), 1)

# Skeleton and simple envelope-based painted weights. All joints are local and
# deformation is blended near adjacent bones, rather than animated mesh parts.
arm_data = bpy.data.armatures.new("AlienSkeleton")
rig = bpy.data.objects.new("Alien_Rig", arm_data)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
specs = {}


def bone(name, head, tail, parent=None, influence=.06):
    b = arm_data.edit_bones.new(name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = arm_data.edit_bones[parent]
    specs[name] = (Vector(head), Vector(tail), influence)


bone("root", (0, .04, .60), (0, .025, .70), influence=.11)
bone("spine", (0, .025, .70), (0, -.045, .91), "root", .12)
bone("neck", (0, -.045, .91), (0, -.15, 1.01), "spine", .08)
bone("head", (0, -.15, 1.01), (0, -.31, 1.04), "neck", .13)
for side, label in ((-1, "L"), (1, "R")):
    bone("upper_arm." + label, (side*.15, -.03, .91), (side*.31, -.02, .51), "spine", .065)
    bone("forearm." + label, (side*.31, -.02, .51), (side*.36, -.20, .17), "upper_arm." + label, .045)
    bone("hand." + label, (side*.36, -.20, .17), (side*.36, -.34, .05), "forearm." + label, .045)
    bone("thigh." + label, (side*.105, .045, .66), (side*.16, -.16, .41), "root", .065)
    bone("shin." + label, (side*.16, -.16, .41), (side*.16, .06, .105), "thigh." + label, .038)
    bone("foot." + label, (side*.16, .06, .105), (side*.16, -.22, .03), "shin." + label, .038)
bpy.ops.object.mode_set(mode="OBJECT")


def distance_to_segment(p, start, end):
    diff = end - start
    t = max(0, min(1, (p-start).dot(diff) / diff.length_squared))
    return (p - (start + diff*t)).length


groups = {name: body.vertex_groups.new(name=name) for name in specs}
def smoothstep(value):
    value = max(0, min(1, value))
    return value * value * (3 - 2*value)

for vertex in body.data.vertices:
    p = body.matrix_world @ vertex.co
    scores = []
    for name, (start, end, radius) in specs.items():
        dist = distance_to_segment(p, start, end)
        # Restrict opposite-side influence to avoid cross-body deformations.
        if name.endswith(".L") and p.x > .035 or name.endswith(".R") and p.x < -.035:
            continue
        influence = math.exp(-3.8 * dist / radius)
        if name.startswith(("upper_arm.", "forearm.", "hand.")):
            # Thigh/pelvis vertices near the arm were gaining arm weights,
            # producing stretched triangles in the strike. A gradual spatial
            # gate prevents cross-limb weighting while preserving the shoulder.
            side_gate = smoothstep((abs(p.x)-.14)/.09)
            shoulder_gate = smoothstep((p.z-.74)/.14)
            influence *= side_gate + (1-side_gate)*shoulder_gate
        scores.append((influence, name))
    # glTF uses four influences; normalize smoothly rather than dropping the
    # third-nearest bone at abrupt distance-rank boundaries.
    nearest = sorted(scores, reverse=True)[:4]
    total = sum(weight for weight, _ in nearest)
    for weight, name in nearest:
        if weight > 0:
            groups[name].add([vertex.index], weight / total, "REPLACE")
modifier = body.modifiers.new("Skeletal deformation", "ARMATURE")
modifier.object = rig
body.parent = rig


def detail_ellipsoid(name, center, scale, mat, bone_name, segments=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    group = obj.vertex_groups.new(name=bone_name)
    group.add(list(range(len(obj.data.vertices))), 1, "REPLACE")
    obj.parent = rig
    mod = obj.modifiers.new("Follow skeleton", "ARMATURE")
    mod.object = rig
    return obj


# No mammalian eyes: narrow dark gill-like sensory creases and a vertical
# aperture, partially enclosed by the fused palps. All follow the head bone.
for side, label in ((-1, "L"), (1, "R")):
    for row in range(3):
        groove = detail_ellipsoid("Sensory crease " + label,
                                 (side*(.053 + .021*row), -.409 + .012*row, 1.055 + .009*row),
                                 (.006, .005, .020-row*.002), eye_mat, "head", 12, 8)
        groove.rotation_euler[1] = side * -.35
    for digit in (-1, 0, 1):
        detail_ellipsoid("Finger horn", (side*(.36+digit*.052), -.349, .038),
                         (.006, .015, .006), nail_mat, "hand." + label, 10, 6)
detail_ellipsoid("Feeding aperture", (0, -.438, 1.010), (.038, .008, .034), slit_mat, "head")

# Merge disconnected details by material while preserving skin groups. This
# reduces the exported scene from 12 to 4 skinned meshes / draw calls.
for mat in (eye_mat, nail_mat):
    matching = [obj for obj in rig.children
                if obj.type == "MESH" and obj.data.materials and obj.data.materials[0] == mat]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in matching:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = matching[0]
    bpy.ops.object.join()

# Hand-authored in-place poses. Body/head counter-motion and bent joints are
# present in all locomotion cycles; no claim of solved foot locking is made.
rig.animation_data_create()
fps = 24
bpy.context.scene.render.fps = fps


def make_clip(name, frames, keypose):
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    for frame in frames:
        for pb in rig.pose.bones:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = (0, 0, 0)
            pb.location = (0, 0, 0)
        keypose(frame)
        for pb in rig.pose.bones:
            pb.keyframe_insert(data_path="rotation_euler", frame=frame, group=pb.name)
            if pb.name == "root":
                pb.keyframe_insert(data_path="location", frame=frame, group=pb.name)
    for curve in action.fcurves:
        for key in curve.keyframe_points:
            key.interpolation = "BEZIER"
    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, frames[0], action)
    track.mute = True
    return action


def pose(name, x=0, y=0, z=0):
    rig.pose.bones[name].rotation_euler = (x, y, z)


def idle(f):
    t = 2 * math.pi * (f - 1) / 72
    pose("spine", .025*math.sin(t), 0, .018*math.sin(t))
    pose("neck", -.025*math.sin(t), 0, -.035*math.sin(t))
    pose("head", .02*math.sin(t), .04*math.sin(t), .045*math.sin(t))
    pose("forearm.L", .025*math.sin(t))
    pose("forearm.R", -.025*math.sin(t))
    rig.pose.bones["root"].location.z = .006 * math.sin(t)


def locomotion(f, period, strength):
    t = 2 * math.pi * (f-1) / period
    for label, sign in (("L", 1), ("R", -1)):
        cycle = math.sin(t)*sign
        lift = max(0, cycle)
        pose("thigh." + label, strength*.35*cycle, 0, .012*sign)
        pose("shin." + label, -strength*.25*lift)
        pose("foot." + label, strength*.16*lift)
        pose("upper_arm." + label, -strength*.18*cycle, 0, .012*sign)
        pose("forearm." + label, strength*.12*max(0, -cycle))
        pose("hand." + label, -.08*lift)
    pose("spine", .035*math.cos(2*t), .035*math.sin(t), .04*math.sin(t))
    pose("neck", -.025*math.cos(2*t), -.025*math.sin(t), -.025*math.sin(t))
    pose("head", -.025*math.cos(2*t), 0, -.025*math.sin(t))
    rig.pose.bones["root"].location.z = .012*strength*(1-math.cos(2*t))


def attack(f):
    # Anticipate, reach, recover. The extremity moves with shoulder and elbow.
    phase = {1:(0,0), 8:(-.12,-.25), 13:(.12,1.0), 20:(.04,.35), 32:(0,0)}[f]
    lean, strike = phase
    pose("spine", lean, .05*strike, -.12*strike)
    pose("neck", -.10*strike)
    pose("head", .12*strike, 0, .10*strike)
    pose("upper_arm.R", -1.30*strike, 0, -.12*strike)
    pose("forearm.R", -.22*strike)
    pose("hand.R", .75*strike)
    pose("thigh.L", .15*strike)
    pose("shin.L", -.12*strike)
    rig.pose.bones["root"].location.y = -.055*strike


actions = {
    "idle": make_clip("idle", [1, 19, 37, 55, 73], idle),
    "walk": make_clip("walk", [1, 7, 13, 19, 25, 31, 37, 43, 49],
                      lambda f: locomotion(f, 48, .65)),
    "run": make_clip("run", [1, 4, 7, 10, 13, 16, 19, 22, 25],
                     lambda f: locomotion(f, 24, .90)),
    "attack": make_clip("attack", [1, 8, 13, 20, 32], attack),
}

# Sample deformed skin at each animation frame, then bake only the additional
# upward root correction necessary to avoid penetrating a level studio floor.
# This is not foot IK: planted feet can still slide or float on real terrain.
scene = bpy.context.scene
for clip, last_frame in (("idle", 73), ("walk", 49), ("run", 25), ("attack", 32)):
    rig.animation_data.action = actions[clip]
    baked = []
    for frame in range(1, last_frame + 1):
        scene.frame_set(frame)
        evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = evaluated.to_mesh()
        lowest = min((evaluated.matrix_world @ vertex.co).z for vertex in mesh.vertices)
        evaluated.to_mesh_clear()
        root = rig.pose.bones["root"]
        correction_world = Vector((0, 0, max(0, .003 - lowest)))
        correction_local = arm_data.bones["root"].matrix_local.to_3x3().inverted() @ correction_world
        baked.append((frame, root.location.copy() + correction_local))
    for frame, location in baked:
        rig.pose.bones["root"].location = location
        rig.pose.bones["root"].keyframe_insert(data_path="location", frame=frame, group="root")
    rig.animation_data.action = None

# Export only asset objects. Animation tracks are intentionally unmuted for
# glTF export; Blender stores the NLA strips as separate named clips.
for track in rig.animation_data.nla_tracks:
    track.mute = False
bpy.ops.object.select_all(action="DESELECT")
for obj in [rig] + list(rig.children):
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=os.path.abspath(args.glb), export_format="GLB",
                          use_selection=True, export_animations=True,
                          export_animation_mode="NLA_TRACKS",
                          export_yup=True, export_apply=False)
for track in rig.animation_data.nla_tracks:
    track.mute = True

# Studio and 1.8 m human-height marker are kept in .blend but never exported.
bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
ground = bpy.context.object
ground.name = "STUDIO floor (not exported)"
ground.data.materials.append(floor_mat)
bpy.ops.mesh.primitive_cube_add(size=1, location=(.85, .12, .9))
marker = bpy.context.object
marker.name = "STUDIO 1.8m scale reference (not a human model)"
marker.scale = (.018, .018, 1.8)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
marker.data.materials.append(marker_mat)
for height in (.0, .5, 1.0, 1.5, 1.8):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(.85, .12, height+.006))
    tick = bpy.context.object
    tick.name = "STUDIO scale tick"
    tick.scale = (.12, .025, .012)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    tick.data.materials.append(marker_mat)

world = bpy.context.scene.world
world.color = (.09, .09, .09)
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (.20, .23, .20, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = .35


def point_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def light(name, location, energy, size, color):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.shape, data.size, data.color = energy, "DISK", size, color
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    point_at(obj, (0, 0, .7))


light("STUDIO warm key", (2.5, -3, 3.2), 360, 3, (1, .84, .68))
light("STUDIO cool fill", (-2.0, -1.0, 2.0), 180, 2.5, (.60, .76, 1))
light("STUDIO rim", (0, 2, 2.8), 380, 2, (.75, .85, 1))
camera_data = bpy.data.cameras.new("STUDIO camera")
camera = bpy.data.objects.new("STUDIO camera", camera_data)
bpy.context.collection.objects.link(camera)
bpy.context.scene.camera = camera
camera_data.type = "ORTHO"
camera_data.ortho_scale = 1.85
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.resolution_x = 1000
scene.render.resolution_y = 1000
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False


def render(name, location, target, action, frame, scale=1.85, show_marker=False):
    for obj in bpy.context.scene.objects:
        if obj.name.startswith("STUDIO 1.8m") or obj.name.startswith("STUDIO scale tick"):
            obj.hide_render = not show_marker
    camera.location = location
    point_at(camera, target)
    camera_data.ortho_scale = scale
    rig.animation_data.action = actions[action]
    scene.frame_set(frame)
    scene.render.filepath = os.path.join(os.path.abspath(args.renders), name + ".png")
    bpy.ops.render.render(write_still=True)


if not args.skip_renders:
    render("front", (0, -3.4, 1.25), (0, -.04, .59), "idle", 1)
    render("three-quarter", (2.8, -3.4, 1.65), (0, -.04, .61), "idle", 19)
    render("side", (3.4, 0, 1.25), (0, -.04, .59), "idle", 1)
    render("back", (0, 3.4, 1.25), (0, -.04, .59), "idle", 1)
    render("walk-contact", (2.8, -3.4, 1.4), (0, -.04, .6), "walk", 13)
    render("run-stride", (2.8, -3.4, 1.4), (0, -.04, .6), "run", 7)
    render("attack-reach", (2.8, -3.4, 1.4), (0, -.04, .6), "attack", 13)
    render("attack-side", (3.4, -.6, 1.25), (0, -.25, .6), "attack", 13, scale=2.0)
    render("attack-front", (0, -3.4, 1.25), (0, -.12, .65), "attack", 13, scale=2.0)
    render("run-quarter", (2.8, -3.4, 1.4), (0, -.04, .6), "run", 4)
    render("run-opposite", (-2.8, -3.4, 1.4), (0, -.04, .6), "run", 19)
    render("head-close", (2.0, -3.1, 1.7), (0, -.22, 1.03), "idle", 1, scale=.8)
    render("human-height-reference", (2.2, -4.5, 2.0), (.35, 0, .85),
           "idle", 1, scale=2.35, show_marker=True)
rig.animation_data.action = actions["idle"]
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.blend), compress=True)
print("CANDIDATE_BODY_POLYGONS", len(body.data.polygons))
print("CANDIDATE_CLIPS", ", ".join(actions))
print("CANDIDATE_DONE", os.path.abspath(args.glb))
