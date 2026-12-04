"""Read-only rig/skin audit; Blender -b --python ... -- relative-source.blend."""
from pathlib import Path
import sys
import bpy

root = Path(__file__).resolve().parents[2]
bpy.ops.wm.open_mainfile(filepath=str(root / sys.argv[sys.argv.index("--") + 1]))
for rig in [o for o in bpy.data.objects if o.type == "ARMATURE"]:
    print("RIG", rig.name)
    for bone in rig.data.bones:
        print("BONE", bone.name, tuple(round(v, 5) for v in bone.head_local),
              tuple(round(v, 5) for v in bone.tail_local), bone.parent.name if bone.parent else "-")
    for obj in [o for o in rig.children if o.type == "MESH"]:
        print("SKIN", obj.name, len(obj.data.vertices), len(obj.data.polygons))
        for group in obj.vertex_groups:
            if "hand" not in group.name.lower():
                continue
            vertices = [v for v in obj.data.vertices if any(g.group == group.index and g.weight > .7 for g in v.groups)]
            print("HAND", group.name, "bounds", [
                (min(v.co[k] for v in vertices), max(v.co[k] for v in vertices)) for k in range(3)] if vertices else None)
