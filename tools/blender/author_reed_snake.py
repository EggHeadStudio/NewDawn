"""Original continuous, UV-textured NewDawn reed snake + 16 connected joints.

Blender -b --factory-startup --python-exit-code 1 --python tools/blender/author_reed_snake.py
No downloaded art, no runtime procedural replacement. Metres, -Y forward.
"""
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "art-source/creature-release"
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for action in list(bpy.data.actions):
    bpy.data.actions.remove(action)


def image(name, kind):
    width, height = 512, 512
    data = []
    for y in range(height):
        v = y/(height-1)
        row = v*94
        for x in range(width):
            u = x/(width-1)
            col = u*20 + .5*(math.floor(row) % 2)
            sx, sy = col % 1-.5, row % 1-.5
            edge = max(0, min(1, (1-(sx/.56)**2-(sy/.64)**2)*7))
            noise = math.sin(x*12.9898+y*78.233)*43758.5453 % 1
            underside = max(0, 1-abs(u-.5)*7)
            stripe = math.exp(-((u-.17)/.022)**2)+math.exp(-((u-.83)/.022)**2)
            if kind == "color":
                mottle = .86+.10*math.sin(v*163+math.sin(u*19)*3)+noise*.04
                base = ((.24+.22*underside+.27*stripe)*mottle,
                        (.26+.18*underside+.18*stripe)*mottle,
                        (.15+.12*underside+.04*stripe)*mottle)
                data.extend([*(c*(.65+.35*edge) for c in base), 1])
            elif kind == "normal":
                # Shallow scale lips, never coarse golf-ball bumps.
                data.extend([.5+sx*.10*(1-underside), .5+sy*.14*(1-underside), .993, 1])
            else:
                data.extend([.58+.14*(1-edge)+noise*.025]*3+[1])
    img = bpy.data.images.new(name, width=width, height=height)
    if kind != "color":
        img.colorspace_settings.name = "Non-Color"
    img.pixels[:] = data
    img.filepath_raw = str(OUT / f"reed-snake-{kind}.png")
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


skin = bpy.data.materials.new("reed snake keeled scales")
skin.use_nodes = True
nodes, links = skin.node_tree.nodes, skin.node_tree.links
bsdf = nodes.get("Principled BSDF")
for kind in ["color", "normal", "roughness"]:
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image("original reed snake "+kind, kind)
    if kind == "normal":
        normal = nodes.new("ShaderNodeNormalMap")
        normal.inputs["Strength"].default_value = .35
        links.new(tex.outputs["Color"], normal.inputs["Color"])
        links.new(normal.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color" if kind == "color" else "Roughness"])
eye_mat = bpy.data.materials.new("snake amber iris and dark pupil")
eye_mat.diffuse_color = (.065, .049, .018, 1)
eye_mat.use_nodes = True
eye_mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (.065, .049, .018, 1)
eye_mat.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = .27

profile = [(0, .002), (.016, .049), (.040, .080), (.063, .077), (.09, .048),
           (.14, .059), (.28, .068), (.5, .063), (.7, .049), (.86, .026), (1, .001)]


def radius(t):
    for (a, ar), (b, br) in zip(profile, profile[1:]):
        if a <= t <= b:
            w = (t-a)/(b-a)
            w = w*w*(3-2*w)
            return ar*(1-w)+br*w
    return .001


def center(t):
    return Vector((0, -.99+1.98*t, radius(t)*.72+.012))


vertices, faces, uvs = [], [], []
# 2 m thin body: retain fine samples at the head/neck silhouette, then about
# two rings per 12.4 cm chain segment. Ten radial sides with analytic smooth
# normals keep the complete authored animal (eyes included) below 1,000 tris.
samples = [0, .008, .016, .024, .040, .052, .063, .078, .090, .110]
samples += [.125+.875*i/32 for i in range(33)]
rings, sides = len(samples), 10
for ring, t in enumerate(samples):
    r = radius(t)
    c = center(t)
    for side in range(sides+1):
        u = side/sides
        angle = u*math.tau
        vertices.append(c+Vector((math.sin(angle)*r, 0, math.cos(angle)*r*.72)))
        uvs.append((u, t))
    if ring:
        for side in range(sides):
            a = (ring-1)*(sides+1)+side
            b = ring*(sides+1)+side
            faces.append((a, a+1, b+1, b))
faces += [tuple(reversed(range(sides))), tuple((rings-1)*(sides+1)+i for i in range(sides))]
mesh = bpy.data.meshes.new("continuous snake skin")
mesh.from_pydata(vertices, [], faces)
mesh.update()
body = bpy.data.objects.new("ReedSnakeSkin", mesh)
bpy.context.collection.objects.link(body)
mesh.materials.append(skin)
uv = mesh.uv_layers.new(name="scale atlas")
for polygon in mesh.polygons:
    polygon.use_smooth = True
    for li in polygon.loop_indices:
        uv.data[li].uv = uvs[mesh.loops[li].vertex_index]

armature = bpy.data.armatures.new("connected reed snake chain")
rig = bpy.data.objects.new("ReedSnakeRig", armature)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
for i in range(16):
    bone = armature.edit_bones.new(f"snake_{i:02}")
    bone.head = center(i/16)
    bone.tail = center((i+1)/16)
    if i:
        bone.parent = armature.edit_bones[f"snake_{i-1:02}"]
        bone.use_connect = True
bpy.ops.object.mode_set(mode="OBJECT")
groups = [body.vertex_groups.new(name=f"snake_{i:02}") for i in range(16)]
for v in mesh.vertices:
    t = (v.co.y+.99)/1.98
    joint = max(0, min(15, t*16-.5))
    first = int(joint)
    blend = joint-first
    groups[first].add([v.index], 1-blend, "REPLACE")
    if first < 15 and blend:
        groups[first+1].add([v.index], blend, "REPLACE")
body.parent = rig
modifier = body.modifiers.new("continuous chain skinning", "ARMATURE")
modifier.object = rig
for side in [-1, 1]:
    # 20 smooth-shaded triangles per ~2 cm eye; no high-resolution tiny spheres.
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1,
        location=(side*.069, -.91, .095))
    eye = bpy.context.object
    eye.name = "snake eye"
    eye.scale = (.012, .015, .012)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    eye.data.materials.append(eye_mat)
    eye.vertex_groups.new(name="snake_00").add(list(range(len(eye.data.vertices))), 1, "REPLACE")
    eye.parent = rig
    modifier = eye.modifiers.new("head attachment skin", "ARMATURE")
    modifier.object = rig
    for p in eye.data.polygons:
        p.use_smooth = True
# Join eyes into one material draw without joining across the skin UV seam.
bpy.ops.object.select_all(action="DESELECT")
eyes = [o for o in rig.children if o != body]
for obj in eyes:
    obj.select_set(True)
bpy.context.view_layer.objects.active = eyes[0]
bpy.ops.object.join()
rig.animation_data_create()
scene = bpy.context.scene
scene.render.fps = 30
for name, seconds, amplitude in [("idle", 4, .012), ("slither", 2, .14)]:
    action = bpy.data.actions.new(name)
    rig.animation_data.action = action
    for frame in range(1, int(seconds*30)+2, 2):
        t = (frame-1)/(seconds*30)
        for i in range(16):
            pose = rig.pose.bones[f"snake_{i:02}"]
            pose.rotation_mode = "XYZ"
            pose.rotation_euler = (0, 0, amplitude*math.sin(t*math.tau-i*.68))
            pose.keyframe_insert(data_path="rotation_euler", frame=frame, group=pose.name)
    for curve in action.fcurves:
        for key in curve.keyframe_points:
            key.interpolation = "LINEAR"
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action)
rig.animation_data.action = None
scene.frame_set(1)
# Avoid exporter-dependent equal-diagonal choices in sphere quads. Blender can
# still reorder equivalent triangles; the downstream manifest pins the exact
# reviewed export rather than assuming byte-identical Blender output.
for obj in rig.children:
    if obj.type != "MESH":
        continue
    edit = bmesh.new()
    edit.from_mesh(obj.data)
    bmesh.ops.triangulate(edit, faces=list(edit.faces), quad_method="FIXED", ngon_method="EAR_CLIP")
    edit.to_mesh(obj.data)
    edit.free()
# Match normals across the duplicated UV seam instead of exposing a 36-degree
# shading split at the lower radial sampling. Derive the original continuous
# elliptical surface normal, including its unchanged longitudinal taper.
normals = []
for vertex in mesh.vertices:
    t = (vertex.co.y+.99)/1.98
    r = radius(t)
    sine = vertex.co.x/max(.00001, r)
    cosine = (vertex.co.z-center(t).z)/max(.00001, r*.72)
    lo, hi = max(0, t-.00001), min(1, t+.00001)
    derivative = (radius(hi)-radius(lo))/max(.00001, hi-lo)
    normals.append(Vector((.72*sine, -.72*derivative*(1+cosine)/1.98, cosine)).normalized())
mesh.normals_split_custom_set_from_vertices(normals)
rig["art_status"] = "Original continuous skinned snake; gameplay visibility/contact review pending"
bpy.ops.object.select_all(action="DESELECT")
for obj in [rig, *rig.children]:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "reed-snake.blend"), compress=True)
bpy.ops.export_scene.gltf(filepath=str(OUT / "reed-snake.glb"), export_format="GLB",
    use_selection=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
    export_yup=True, export_cameras=False, export_lights=False)
