"""Render actual runtime GLB LODs, never modifies assets or gameplay evidence.

Blender -b --factory-startup --python-exit-code 1 --python this.py --
 --asset public/assets/aliens/reclaimed-stalker-lod.glb --output /absolute/session --levels 0
"""
import argparse
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument("--asset", required=True, type=Path)
parser.add_argument("--output", required=True, type=Path)
parser.add_argument("--levels", default="0,1,2")
parser.add_argument("--clip", default="")
parser.add_argument("--frame", type=int, default=10)
args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
assert args.output.is_absolute()
ROOT = Path(__file__).resolve().parents[2]
assert ROOT / "art-review" not in args.output.parents
args.output.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(ROOT / args.asset))
scene = bpy.context.scene
if args.clip:
    for rig in [o for o in scene.objects if o.type == "ARMATURE"]:
        actions = [a for a in bpy.data.actions if args.clip.lower() in a.name.lower()]
        assert len(actions) == 1, [a.name for a in actions]
        rig.animation_data_create()
        for track in rig.animation_data.nla_tracks:
            track.mute = True
        rig.animation_data.action = actions[0]
scene.frame_set(args.frame)
meshes = [o for o in scene.objects if o.type == "MESH"
          and any(m.type == "ARMATURE" for m in o.modifiers)]


def level(obj):
    while obj:
        if obj.get("newdawnLodStorage"):
            return int(obj["newdawnLodStorage"])
        if "__ND_LOD" in obj.name:
            return int(obj.name.split("__ND_LOD")[1][0])
        obj = obj.parent
    return 0


levels = {i: [o for o in meshes if level(o) == i] for i in [0, 1, 2]}
print("LOD_RENDER_MESHES", json.dumps({str(i): [o.name for o in objects] for i, objects in levels.items()}))
assert all(levels.values()), "Actual GLB LOD storage must be recognized"
deps = bpy.context.evaluated_depsgraph_get()
points = [obj.matrix_world @ Vector(v) for obj in levels[0] for v in obj.evaluated_get(deps).bound_box]
lo = Vector(tuple(min(p[k] for p in points) for k in range(3)))
hi = Vector(tuple(max(p[k] for p in points) for k in range(3)))
target, size = (lo+hi)*.5, max(hi-lo)
scene.render.engine = "CYCLES"
scene.cycles.samples = 12
scene.render.threads_mode = "FIXED"
scene.render.threads = 4
scene.render.resolution_x = 512
scene.render.resolution_y = 512
scene.render.resolution_percentage = 100
scene.world.color = (.18, .18, .18)
bpy.ops.mesh.primitive_plane_add(size=size*200, location=(target.x, target.y, lo.z-.002*size))
floor = bpy.context.object
mat = bpy.data.materials.new("neutral inspection floor")
mat.diffuse_color = (.12, .13, .12, 1)
floor.data.materials.append(mat)
camera_data = bpy.data.cameras.new("inspection camera")
camera = bpy.data.objects.new("inspection camera", camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
camera_data.type = "ORTHO"
camera_data.ortho_scale = size*1.35
camera.location = target+Vector((1.8, -3, 1.1))*size
camera.rotation_euler = (target-camera.location).to_track_quat("-Z", "Y").to_euler()
camera_data.clip_end = size*100
for offset, energy, color in [((-2, -3, 4), 450, (1, .91, .78)), ((3, 1, 2), 300, (.76, .86, 1))]:
    light_data = bpy.data.lights.new("softbox", "AREA")
    light_data.energy, light_data.size = energy*size*size, size*3
    light_data.color = color
    obj = bpy.data.objects.new("softbox", light_data)
    scene.collection.objects.link(obj)
    obj.location = target+Vector(offset)*size
    obj.rotation_euler = (target-obj.location).to_track_quat("-Z", "Y").to_euler()
for lod in [int(v) for v in args.levels.split(",")]:
    for obj in meshes:
        obj.hide_render = level(obj) != lod
    scene.render.filepath = str(args.output / f"{args.asset.stem}-LOD{lod}.png")
    bpy.ops.render.render(write_still=True)
