"""Append weighted digits/tails without editing primary bones or old sources.

Blender --background --factory-startup --python-exit-code 1 --python
 tools/blender/prepare_creature_articulations.py

This is rig preparation of explicitly UNAPPROVED prototype art, not a new
reference-quality anatomy claim. Never writes prompt10_* or art-review files.
"""
import json
import math
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "art-source/creature-release"
OUT.mkdir(parents=True, exist_ok=True)


def smooth(t):
    t = max(0, min(1, t))
    return t*t*(3-2*t)


def segment(p, a, b):
    d = b-a
    t = max(0, min(1, (p-a).dot(d)/d.length_squared))
    return (p-a-d*t).length, t


def append_bone(rig, name, a, b, parent):
    bone = rig.data.edit_bones.new(name)
    bone.head, bone.tail = a, b
    bone.parent = rig.data.edit_bones[parent]


def prepare(kind, source):
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / source))
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in rig.children if o.type == "MESH"]
    primary = {b.name: [list(b.head_local), list(b.tail_local)] for b in rig.data.bones}
    for obj in bpy.context.scene.objects:
        obj.select_set(False)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    paths = {}
    wanderer = kind.startswith("wanderer")
    if not wanderer:
        for side, label in [(-1, "L"), (1, "R")]:
            for digit in [-1, 0, 1]:
                x = side*(.36+digit*.027)
                endx = side*(.36+digit*.052)
                a = Vector((x, -.242, .14))
                b = Vector((x+side*digit*.01, -.29, .10))
                c = Vector((endx, -.35, .038))
                first, second = f"digit_{digit+2}_01.{label}", f"digit_{digit+2}_02.{label}"
                append_bone(rig, first, a, b, f"hand.{label}")
                append_bone(rig, second, b, c, first)
                paths[(side, digit)] = (a, b, c, first, second, f"hand.{label}")
    else:
        tall = kind.endswith("tall-tusked")
        points = [Vector(v) for v in ([(0, 52, 77), (0, 66, 52), (3, 70, 28)] if tall
                                      else [(0, 74, 48), (0, 88, 33), (3, 92, 19)])]
        for i in range(2):
            append_bone(rig, f"tail_{i+1:02}", points[i], points[i+1], "body" if i == 0 else "tail_01")
        paths["tail"] = (*points, "tail_01", "tail_02", "body")
    bpy.ops.object.mode_set(mode="OBJECT")
    for name, old in primary.items():
        bone = rig.data.bones[name]
        assert [list(bone.head_local), list(bone.tail_local)] == old, name
    influenced = {}
    for obj in meshes:
        groups = {name: obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
                  for path in paths.values() for name in path[3:5]}
        matrix = rig.matrix_world.inverted() @ obj.matrix_world
        for v in obj.data.vertices:
            p = matrix @ v.co
            if wanderer:
                path = paths["tail"]
                a, b, c = path[:3]
                dist0, t0 = segment(p, a, b)
                dist1, t1 = segment(p, b, c)
                # Only the actual tapering tail, never the nearby pelvis.
                if p.y <= a.y + 2 or min(dist0, dist1) > (5.8 if kind.endswith("tall-tusked") else 5.3):
                    continue
                base = smooth((p.y-a.y-2)/6)
            else:
                label, side = ("L", -1) if p.x < 0 else ("R", 1)
                hand = obj.vertex_groups.get(f"hand.{label}")
                if not hand or not any(g.group == hand.index and g.weight > .35 for g in v.groups):
                    continue
                if p.y >= -.247 or p.z > .16:
                    continue
                def distance(item):
                    a, b, c = item[:3]
                    return min(segment(p, a, b)[0], segment(p, b, c)[0])
                path = min([paths[(side, d)] for d in [-1, 0, 1]], key=distance)
                if distance(path) > .027:
                    continue
                a, b, c = path[:3]
                dist0, t0 = segment(p, a, b)
                dist1, t1 = segment(p, b, c)
                base = smooth((-.247-p.y)/.024)
            # Smooth proximal/distal blend, retaining a soft knuckle transition.
            joint = smooth((p-a).dot((c-a).normalized()) / (c-a).length * 2 - .5)
            for group in obj.vertex_groups:
                group.remove([v.index])
            parent = obj.vertex_groups.get(path[5]) or obj.vertex_groups.new(name=path[5])
            for group, weight in [(parent, 1-base), (groups[path[3]], base*(1-joint)), (groups[path[4]], base*joint)]:
                if weight > .00001:
                    group.add([v.index], weight, "REPLACE")
                    influenced[group.name] = influenced.get(group.name, 0)+1
    for path in paths.values():
        for name in path[3:5]:
            assert influenced.get(name, 0) >= 3, f"Unweighted articulation {kind}/{name}"
    # Existing action timing, primary curves and NLA strips are not edited.
    # Additional tracks provide restrained natural grasp/tail follow-through.
    actions = set()
    if rig.animation_data:
        if rig.animation_data.action:
            actions.add(rig.animation_data.action)
        for track in rig.animation_data.nla_tracks:
            for strip in track.strips:
                actions.add(strip.action)
    for action in actions:
        start, end = action.frame_range
        for path in paths.values():
            for i, name in enumerate(path[3:5]):
                pose = rig.pose.bones[name]
                pose.rotation_mode = "XYZ"
                for step in range(9):
                    t = step/8
                    angle = .035*math.sin(t*math.tau) if not wanderer else .065*math.sin(t*math.tau+i*.5)
                    if "attack" in action.name.lower():
                        angle += .40*math.sin(t*math.pi)**2
                    curve = action.fcurves.find(f'pose.bones["{name}"].rotation_euler', index=0 if not wanderer else 2)
                    if curve is None:
                        curve = action.fcurves.new(f'pose.bones["{name}"].rotation_euler', index=0 if not wanderer else 2)
                    point = curve.keyframe_points.insert(start+(end-start)*t, angle)
                    point.interpolation = "LINEAR"
    rig["art_status"] = "UNAPPROVED prototype; weighted articulation/LOD preparation only"
    bpy.context.scene.frame_set(0 if wanderer else 1)
    bpy.context.preferences.filepaths.save_version = 0
    for obj in bpy.context.scene.objects:
        obj.select_set(obj == rig or obj in meshes)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT / f"{kind}.blend"), compress=True)
    for obj in meshes:
        bpy.context.view_layer.objects.active = obj
        for modifier in list(obj.modifiers):
            if modifier.type == "DECIMATE":
                bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{kind}.glb"), export_format="GLB",
        use_selection=True, export_animation_mode="ACTIONS" if wanderer else "NLA_TRACKS",
        export_force_sampling=True, export_frame_step=3 if wanderer else 1,
        export_yup=True, export_cameras=False, export_lights=False)
    print("ARTICULATION", kind, json.dumps(influenced))


for kind, source in [
    ("reclaimed-small", "art-source/prompt10-alien-refined-v3.blend"),
    ("reclaimed-stalker", "art-source/breach-stalker.blend"),
    ("reclaimed-giant", "art-source/breach-giant.blend"),
    ("wanderer-tall-tusked", "art-source/night-wanderer-tall-tusked.blend"),
    ("wanderer-broad-backed", "art-source/night-wanderer-broad-backed.blend"),
]:
    prepare(kind, source)
