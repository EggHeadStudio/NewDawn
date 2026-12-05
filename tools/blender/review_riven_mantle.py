"""Local, metre-scale art review. This is NOT a gameplay screenshot generator.

Blender -b /tmp/newdawn-riven-mantle/riven-mantle.blend -t 6
 --python-exit-code 1 --python tools/blender/review_riven_mantle.py --
 --output /tmp/newdawn-riven-mantle/review --views front,side,rear,scale,hide,gait

The scale scene uses already-bundled CC0 Quaternius ranger and CC0 Poly Haven
textures on the NewDawn fir. The shed and bench ground plane are scale proxies.
"""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("--output", type=Path, required=True)
parser.add_argument("--views", default="front,side,rear,quarter,scale,scale-step,hide,gait")
parser.add_argument("--width", type=int, default=900)
parser.add_argument("--surface", choices=["as-saved", "source", "without-normal"], default="as-saved",
                    help="Isolate a texture-bake or geometry defect; does not edit the blend file")
parser.add_argument("--packed", type=Path, help="Freshly reimport LOD0 of a packed GLB; assess the embedded maps in bind pose")
parser.add_argument("--rest", action="store_true", help="Inspect the neutral sculpt before skin and gait acceptance")
args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
out = args.output.resolve()
if ROOT == out or ROOT in out.parents:
    raise ValueError("Review renders must be outside the repository")
out.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
if args.packed:
    if "gait" in args.views or args.surface == "source":
        parser.error("Use the editable scene for gait and source-shader review")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=str(args.packed.resolve()))
    for o in list(scene.objects):
        if o.type == "MESH" and ("__ND_LOD" in o.name or o.get("newdawnLodStorage")):
            bpy.data.objects.remove(o, do_unlink=True)
rig = next(o for o in scene.objects if o.type == "ARMATURE")
skin = next(o for o in rig.children if o.type == "MESH")
rig.hide_render = False
tall = round(rig.data.bones["upper_FL"].head_local.z) == 56
if args.packed or args.rest:
    rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.matrix_basis.identity()
    bpy.context.view_layer.update()


def packed_detail(obj):
    # On the exported triangles, solve the UV Jacobian in an orthonormal
    # surface basis. The small singular value exposes stretched charts that
    # would look fine if all we reported were total pixels or texel area.
    import numpy as np
    nt = obj.data.materials[0].node_tree
    image = next(n.image for n in nt.nodes if n.type == "TEX_IMAGE" and n.image and "normal" in n.image.name.lower())
    width, height = image.size
    pixels = np.empty(width*height*4, np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(height, width, 4)
    world = obj.matrix_world
    uv = obj.data.uv_layers.active.data
    groups = {"visibleShoulders": [], "forelimbs": [], "thorax": [], "sensoryWedge": []}
    obj.data.calc_loop_triangles()
    for tri in obj.data.loop_triangles:
        p, q, r = [world @ obj.data.vertices[i].co for i in tri.vertices]
        a, b = q-p, r-p
        area = .5*a.cross(b).length
        if area < 1e-8:
            continue
        c = (p+q+r)/3
        x, y, z = c
        normal = a.cross(b).normalized()
        if abs(x) > 18 and -58 < y < -10 and 56 < z < 91 and (abs(normal.x) > .45 or normal.y < -.40):
            group = "visibleShoulders"
        elif abs(x) > 23 and -60 < y < -29 and 16 < z < 53:
            group = "forelimbs"
        elif abs(x) > 15 and -10 <= y <= 23 and 37 < z < 73:
            group = "thorax"
        elif abs(x) < 12 and y < -59 and 36 < z < 53:
            group = "sensoryWedge"
        else:
            continue
        a0 = a.length
        b0 = b.dot(a.normalized())
        b1 = (b-a.normalized()*b0).length
        t0, t1, t2 = [np.array(uv[i].uv)*[width, height] for i in tri.loops]
        g = (t1-t0)/a0
        h = (t2-t0-b0*g)/b1
        smallest = float(np.linalg.svd(np.stack((g, h), axis=1), compute_uv=False)[-1])
        # Compare encoded normal variation between nearby *world-surface*
        # points in each triangle; unlike an RG histogram this detects blur.
        # Reject very tiny triangles for the 1.2 m spacing measurement only.
        slopes = []
        for length, step in [(a0, t1-t0), (b.length, t2-t0)]:
            if length >= 3.0:
                scan = np.array([t0+.6*(t1-t0)/3+.6*(t2-t0)/3,
                                 t0+.6*(t1-t0)/3+.6*(t2-t0)/3+step*(1.2/length)])
                px = np.clip(np.floor(scan).astype(int), 0, [width-1, height-1])
                values = pixels[px[:, 1], px[:, 0], :2]
                slopes.append(float(np.linalg.norm(values[1]-values[0])*2))
        groups[group].append((area, smallest, slopes))

    def percentile(weighted, q):
        weighted = sorted(weighted, key=lambda elem: elem[1])
        target = sum(weight for weight, _ in weighted)*q
        for weight, value in weighted:
            target -= weight
            if target <= 0:
                return value
        return None

    summary = {}
    for group, values in groups.items():
        samples = [s for _, _, samples in values for s in samples]
        weighted = [(area, t) for area, t, _ in values]
        summary[group] = {"triangles": len(values), "surfaceArea": round(sum(w for w, _ in weighted), 2),
            "weakAxisTexelsPerMetreP10": percentile(weighted, .1),
            "weakAxisTexelsPerMetreP50": percentile(weighted, .5),
            "encodedXYSlopeDeltaRmsOver1p2m": float(np.sqrt(np.mean(np.square(samples)))) if samples else None,
            "slopePairs": len(samples)}
    return {"normalImage": image.name, "dimensions": [width, height], "regions": summary}


if args.packed:
    (out / "packed-detail.json").write_text(json.dumps(packed_detail(skin), indent=2)+"\n")
if args.surface != "as-saved":
    nt = skin.data.materials[0].node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if args.surface == "source":
        ramp = next(n for n in nt.nodes if n.type == "VALTORGB")
        bump = next(n for n in nt.nodes if n.type == "BUMP")
        nt.links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
        nt.links.new(bump.outputs[0], bsdf.inputs["Normal"])
    else:
        for link in list(bsdf.inputs["Normal"].links):
            nt.links.remove(link)


def aim(bone, end, target):
    old = bone.matrix
    source = (end.head-bone.head).normalized()
    desired = (target-bone.head).normalized()
    new_rotation = source.rotation_difference(desired) @ old.to_quaternion()
    new = new_rotation.to_matrix().to_4x4()
    new.translation = old.translation
    bone.matrix = new
    bpy.context.view_layer.update()


def pose(age):
    """Flat-ground counterpart of wanderers.ts; uses asset mixer pose first."""
    speed = 1.4 if tall else .9
    scene.frame_set(int(age*scene.render.fps), subframe=(age*scene.render.fps) % 1)
    rig.location.y = -speed*age
    targets = {}
    for name, phase in [("FL", 0), ("RR", .25), ("FR", .5), ("RL", .75)]:
        t = (age/24+phase) % 1
        stride = speed*24*.78
        planted = t < .78
        if planted:
            forward, lift = stride*(.5-t/.78), 0
        else:
            swing = (t-.78)/.22
            forward = stride*(swing*swing*(3-2*swing)-.5)
            lift = math.sin(swing*math.pi)*5
        flat = rig.data.bones[f"pad_{name}"].head_local
        targets[name] = (Vector((flat.x, flat.y-forward, lift)), planted)
    drop = next((step*.5 for step in range(13) if all(
        (target+Vector((0, 0, step*.5))-rig.data.bones[f"upper_{name}"].head_local).length <= (57 if tall else 35)
        for name, (target, _) in targets.items())), None)
    if drop is None:
        raise ValueError(f"No flat ground support at age {age}")
    rig.location.z = -drop
    bpy.context.view_layer.update()
    feet = {}
    for name, (target, planted) in targets.items():
        upper, lower, pad = [rig.pose.bones[f"{k}_{name}"] for k in ("upper", "lower", "pad")]
        lift = target.z
        target.z += drop
        front = Vector((0, -1, 0))
        direction = (target-upper.head).normalized()
        bend = (front-front.dot(direction)*direction).normalized()
        l1, l2 = (lower.head-upper.head).length, (pad.head-lower.head).length
        d = max(abs(l1-l2)+.01, min(l1+l2-.01, (target-upper.head).length))
        along = (l1*l1-l2*l2+d*d)/(2*d)
        knee = upper.head+direction*along+bend*math.sqrt(max(0, l1*l1-along*along))
        aim(upper, lower, knee)
        aim(lower, pad, target)
        flat = pad.bone.matrix_local.copy()
        flat.translation = pad.head
        pad.matrix = flat
        bpy.context.view_layer.update()
        feet[name] = {"planted": planted, "targetHeightMetres": lift, "padErrorMetres": (pad.head-target).length}
    # Check mesh contact, not just the pad bones. The plantar vertices are
    # selected by flat bind pose and pad-dominant weight, not proximity alone.
    deps = bpy.context.evaluated_depsgraph_get()
    evaluated = skin.evaluated_get(deps)
    vertices = evaluated.to_mesh().vertices
    coords = {name: [] for name in feet}
    groups = {g.index: g.name.removeprefix("pad_") for g in skin.vertex_groups if g.name.startswith("pad_")}
    for v in skin.data.vertices:
        if v.co.z > .23:
            continue
        for g in v.groups:
            if g.weight >= .995 and g.group in groups:
                p = evaluated.matrix_world @ vertices[v.index].co
                coords[groups[g.group]].append(p)
    for name, foot in feet.items():
        positions = coords[name]
        foot["soleVertices"] = len(positions)
        if positions:
            foot["soleMinWorldHeightMetres"] = min(p.z for p in positions)
            foot["soleMaxWorldHeightMetres"] = max(p.z for p in positions)
            foot["soleCentreWorldYMetres"] = sum(p.y for p in positions)/len(positions)
    evaluated.to_mesh_clear()
    return feet


def material(name, rgb, rough=.9):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value, bsdf.inputs["Roughness"].default_value = (*rgb, 1), rough
    return mat


def box(name, p, dimensions, mat):
    bpy.ops.mesh.primitive_cube_add(size=1., location=p)
    o = bpy.context.object
    o.name, o.dimensions = name, dimensions
    o.data.materials.append(mat)
    return o


def import_witness(source, name, p, height):
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / source))
    imported = set(scene.objects)-before
    root = bpy.data.objects.new(name, None)
    scene.collection.objects.link(root)
    bpy.context.view_layer.update()
    points = [o.matrix_world @ Vector(v) for o in imported if o.type == "MESH" for v in o.bound_box]
    lo = Vector([min(p[i] for p in points) for i in range(3)])
    hi = Vector([max(p[i] for p in points) for i in range(3)])
    for o in imported:
        if o.parent not in imported:
            o.parent = root
    s = height/(hi.z-lo.z)
    root.scale = (s, s, s)
    root.location = Vector(p) - Vector(((hi.x+lo.x)*.5, (hi.y+lo.y)*.5, lo.z))*s
    return imported|{root}


ground = material("review ground", (.10, .102, .082))
box("level datum", (0, 0, -2), (1150, 1150, 4), ground)
camera_data = bpy.data.cameras.new("off-runtime art camera")
camera = bpy.data.objects.new(camera_data.name, camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
camera_data.clip_end = 1700
sun = bpy.data.lights.new("soft directional raking key", "SUN")
sun.energy, sun.angle, sun.color = 2.2, math.radians(6), (1., .91, .81)
light = bpy.data.objects.new(sun.name, sun)
scene.collection.objects.link(light)
light.rotation_euler = Vector((1.1, 1.4, -1.3)).to_track_quat("-Z", "Y").to_euler()
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (.62, .70, .84, 1)
bg.inputs["Strength"].default_value = .38
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.engine = "CYCLES"
scene.cycles.samples = 10
scene.cycles.use_denoising = True
scene.render.threads_mode = "FIXED"
scene.render.threads = 6
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"

views = args.views.split(",")
witnesses = set()
if any(v.startswith("scale") for v in views):
    ranger = "public/assets/characters/quaternius/Male_Ranger.gltf"
    fir = "public/assets/environment/trees/mature-fir.glb"
    witnesses |= import_witness(ranger, "1.78m ranger", (91.8, -132.9, 0), 1.78)
    witnesses |= import_witness(fir, "19m fir", (43, -72, 0), 19)
    witnesses |= import_witness(fir, "24m fir", (66, -51, 0), 24)
    witnesses |= import_witness(fir, "18m fir", (-61, -45, 0), 18)
    plank = material("scale shed timber", (.135, .082, .046))
    roof = material("scale shed roofing", (.068, .08, .067))
    opening = material("scale shed doorway", (.018, .014, .01))
    witnesses.add(box("7 by 5 metre shed body", (41, -104, 1.51), (7, 5, 3.02), plank))
    witnesses.add(box("2 metre door", (42.5, -106.52, 1.05), (1.1, .06, 2.1), opening))
    for side in (-1, 1):
        o = box("roof pitch", (41, -104+side*1.36, 3.68), (7.5, 3.13, .16), roof)
        o.rotation_euler.x = -side*.43
        witnesses.add(o)


def render(name, perspective, position, focus, lens, age, size=None):
    if not args.packed and not args.rest:
        pose(age)
    for o in witnesses:
        o.hide_render = not name.startswith("scale")
    camera_data.type = "PERSP" if perspective else "ORTHO"
    camera.location = Vector(position)
    camera.rotation_euler = (Vector(focus)-camera.location).to_track_quat("-Z", "Y").to_euler()
    if perspective:
        camera_data.lens = lens
    else:
        camera_data.ortho_scale = lens
    scene.render.resolution_x, scene.render.resolution_y = args.width, size or int(args.width*.73)
    scene.render.filepath = str(out / f"{name}.png")
    bpy.ops.render.render(write_still=True)


shots = {
    "front": (False, (2, -244, 72), (0, -12, 47), 158, 0),
    "side": (False, (230, -6, 67), (0, 6, 47), 201, 0),
    "rear": (False, (-154, 198, 97), (0, 1, 46), 185, 0),
    "quarter": (False, (171, -224, 99), (0, -8, 47), 178, 0),
    "scale": (True, (107, -145, 1.65), (2, -20, 42), 31, 3),
    "scale-step": (True, (107, -145, 1.65), (2, -20, 42), 31, 9),
    "hide": (True, (76, -111, 76), (28, -43, 70), 56, 0),
    "sensory": (True, (12, -113, 49), (-.9, -60, 45), 61, 0),
}
if tall:
    shots.update({
        "front": (False, (4, -270, 118), (0, -12, 74), 226, 0),
        "side": (False, (242, 0, 95), (0, 3, 75), 235, 0),
        "rear": (False, (-168, 218, 120), (0, 1, 75), 230, 0),
        "quarter": (False, (186, -222, 121), (0, -8, 75), 230, 0),
        "scale": (True, (119, -207, 1.65), (0, -18, 67), 26, 3),
        "scale-step": (True, (119, -207, 1.65), (0, -18, 67), 26, 9),
        "hide": (True, (75, -108, 130), (22, -26, 119), 60, 0),
        "sensory": (True, (14, -124, 97), (-2, -61, 101), 62, 0),
    })
for name, params in shots.items():
    if name in views:
        render(name, *params)
if "gait" in views:
    evidence = {}
    for n in range(49):
        age = n*.5
        evidence[age] = pose(age)
    (out / "flat-ik-contact.json").write_text(json.dumps(evidence, indent=2)+"\n")
    for age in (0, 3, 6, 9, 12, 15, 18, 21):
        render(f"gait-{age:02}", False, (224, -66, 113) if tall else (206, -58, 79),
               (0, -17, 73) if tall else (0, -10, 45), 238 if tall else 214, age)
