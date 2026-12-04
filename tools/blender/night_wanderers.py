"""Original NewDawn mountain quadrupeds; no downloaded geometry/textures.

Blender 4.3+:
 /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python tools/blender/night_wanderers.py

Only writes this script's two uniquely named assets/sources. No prompt10 inputs.
Deterministic geometry/rig/animation; Blender exporter metadata may change bytes.
Metres, Blender -Y forward / Z up => glTF +Z forward / Y up.
"""
import bpy
import math
import os
import sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SPECS = {
    "tall-tusked": dict(hip=56, leg=29, x=18, front=30, speed=1.4),
    "broad-backed": dict(hip=32, leg=18, x=30, front=42, speed=.9),
}
FEET = [("FL", -1, 1, 0), ("RR", 1, -1, .25),
        ("FR", 1, 1, .5), ("RL", -1, -1, .75)]


def material(name, color, roughness):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    shader = m.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return m


def surface(name, center, radii, material, rings=24, sides=40, ridge=0):
    """Analytic sculpted closed organic surface, not a runtime primitive."""
    verts, faces = [], []
    for j in range(1, rings):
        v = j / rings * math.pi
        for i in range(sides):
            u = i / sides * math.tau
            # Longitudinal folds, rib masses and uneven dorsal armour.
            fold = 1 + .027 * math.sin(u * 13 + v * 7) * math.sin(v) ** 2
            fold += .018 * math.sin(v * 33 + u * 3)
            x = math.sin(v) * math.cos(u)
            y = math.sin(v) * math.sin(u)
            z = math.cos(v)
            dorsal = ridge * max(0, z) ** 5 * (.6 + .4 * math.cos(y * 22) ** 4)
            verts.append((center[0] + x * radii[0] * fold,
                          center[1] + y * radii[1] * fold,
                          center[2] + z * radii[2] * fold + dorsal))
    for j in range(rings - 2):
        for i in range(sides):
            a, b = j * sides + i, j * sides + (i + 1) % sides
            faces.append((a, a + sides, b + sides, b))
    top, bottom = len(verts), len(verts) + 1
    verts.extend([(center[0], center[1], center[2] + radii[2] + ridge),
                  (center[0], center[1], center[2] - radii[2])])
    for i in range(sides):
        faces.append((top, i, (i + 1) % sides))
        a = (rings - 2) * sides
        faces.append((bottom, a + (i + 1) % sides, a + i))
    return mesh(name, verts, faces, material)


def mesh(name, vertices, faces, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def tube(name, centers, radii, mat, sides=16, wrinkle=.025):
    vertices, faces = [], []
    for j, p in enumerate(centers):
        p = Vector(p)
        direction = Vector(centers[min(j + 1, len(centers) - 1)]) - Vector(centers[max(0, j - 1)])
        direction.normalize()
        a = direction.cross(Vector((0, 1, 0)))
        if a.length < .01:
            a = direction.cross(Vector((1, 0, 0)))
        a.normalize()
        b = direction.cross(a).normalized()
        for i in range(sides):
            theta = math.tau * i / sides
            r = radii[j] * (1 + wrinkle * math.cos(j * 2.7 + theta * 5))
            vertices.append(p + r * (a * math.cos(theta) + b * math.sin(theta)))
    faces.append(tuple(reversed(range(sides))))
    for j in range(len(centers) - 1):
        for i in range(sides):
            a, b = j * sides + i, j * sides + (i + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.append(tuple((len(centers) - 1) * sides + i for i in range(sides)))
    return mesh(name, vertices, faces, mat)


def join(objects, name):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    objects[0].name = name
    return objects[0]


def apply(obj, mod):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def build(kind, spec):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    tall = kind == "tall-tusked"
    skin = material("fissured basalt hide", (.105, .13, .125) if tall else (.16, .135, .105), .93)
    horn = material("weathered growth ivory", (.39, .36, .27), .78)
    eye = material("recessed obsidian eyes", (.006, .009, .008), .32)
    body = []
    body.append(surface("ribcage", (0, 6, 90 if tall else 56), (29, 46, 34) if tall else (49, 65, 27), skin, ridge=3 if tall else 10))
    body.append(surface("shoulder yoke", (0, -26 if tall else -35, 101 if tall else 61), (30, 25, 30) if tall else (51, 30, 28), skin, ridge=5))
    body.append(surface("pelvis", (0, 35 if tall else 51, 78 if tall else 48), (25, 24, 27) if tall else (40, 28, 22), skin))
    head_y, head_z = (-48, 108) if tall else (-69, 53)
    body.append(surface("sloping nonhuman skull", (0, head_y, head_z), (19, 21, 28) if tall else (28, 26, 22), skin, ridge=3))
    body.append(surface("brow shield", (0, head_y - 9, head_z + 9), (24 if tall else 33, 17, 12), skin))
    for side in (-1, 1):
        body.append(surface("orbital rim", (side * (18 if tall else 27), head_y - 15, head_z),
                            (4 if tall else 5, 4 if tall else 5, 4 if tall else 5), skin, 12, 16))
    # Broad pleated ear shields attach to cheek/shoulder, with scalloped borders.
    for side in (-1, 1):
        center = (side * (24 if tall else 36), head_y + 10, head_z - 1)
        body.append(surface("pleated ear shield", center, (10 if tall else 17, 8, 24 if tall else 17), skin))
        for rib in range(5):
            body.append(tube("ear tendon", [
                (side * 18, head_y, head_z + 14),
                (side * (29 + rib * 1.2), head_y + 4, head_z + 9 - rib * 7),
            ], [2.4, .9], skin, 10))
    # Flexible muscular trunk, tapering to a split sensory tip.
    trunk_path = []
    n = 33
    for i in range(n):
        t = i / (n - 1)
        trunk_path.append((math.sin(t * math.pi) * (3 if tall else 6),
                           head_y - 15 - t * (21 if tall else 30) + t ** 4 * 13,
                           head_z - 8 - t * (80 if tall else 35)))
    body.append(tube("annulated trunk", trunk_path, [(9 if tall else 12) * (1 - i / (n - 1)) + 2.2 for i in range(n)], skin, 24, .085))
    for side in (-1, 1):
        tip = Vector(trunk_path[-1])
        body.append(tube("sensory trunk finger", [tip, tip + Vector((side * 3, -3, 1)), tip + Vector((side * 4, -5, 4))], [2.4, 1.8, .25], skin))
    # Four load-bearing jointed limbs; broad pads stay at zero in rest pose.
    for name, side, front, phase in FEET:
        x, y = side * spec["x"], -front * spec["front"]
        hip = spec["hip"]
        body.append(tube("column " + name,
                         [(x, y, hip + 20), (x, y, hip), (x, y - 3, hip * .55),
                          (x, y, 11), (x, y - 1, 4)],
                         [12 if tall else 16, 10 if tall else 13, 7.5 if tall else 11, 6 if tall else 9, 6 if tall else 9], skin, 24))
        body.append(surface("weight pad " + name, (x, y - 1, 3.8), (7.5 if tall else 10.5, 9 if tall else 13, 3.8), skin, 12, 24))
        # Tendon masses taper into fore/hind limb, avoiding disconnected sticks.
        body.append(surface("limb muscle " + name, (x, y + front * 3, hip + 8),
                            (13 if tall else 18, 15, 23 if tall else 19), skin, 16, 24))
    body.append(tube("tail", [(0, 52 if tall else 74, 77 if tall else 48),
                              (0, 66 if tall else 88, 52 if tall else 33),
                              (3, 70 if tall else 92, 28 if tall else 19)], [5, 3, .7], skin))
    hide = join(body, "continuous sculpted hide")
    remesh = hide.modifiers.new("fuse anatomical masses", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = 1.25 if tall else 1.35
    remesh.use_smooth_shade = True
    apply(hide, remesh)
    smooth = hide.modifiers.new("relax seams", "SMOOTH")
    smooth.factor, smooth.iterations = .65, 3
    apply(hide, smooth)
    decimate = hide.modifiers.new("web silhouette budget", "DECIMATE")
    # About 12k hide triangles, leaving budget for face/tusks.
    decimate.ratio = min(1, 12000 / max(1, len(hide.data.polygons) * 2))
    apply(hide, decimate)
    # Voxel union/decimation can leave duplicate tiny faces at fused folds.
    # Clean before colour/skin assignment, and verify again before saving.
    hide.data.validate()
    # Real vertex colour fissures survive the offline GLB, no shader-only noise.
    colors = hide.data.color_attributes.new(name="Hide", type="BYTE_COLOR", domain="CORNER")
    base = skin.diffuse_color[:3]
    for loop in hide.data.loops:
        p = hide.data.vertices[loop.vertex_index].co
        fissure = abs(math.sin(p.z * 1.7 + 1.9 * math.sin(p.y * .32) + math.sin(p.x * .6)))
        patina = .83 + .17 * math.sin(p.y * .11 + p.z * .13) + (.16 if fissure > .24 else -.19)
        colors.data[loop.index].color = (*(max(.015, min(1, c * patina)) for c in base), 1)
    nodes = skin.node_tree.nodes
    vertex_color = nodes.new("ShaderNodeVertexColor")
    vertex_color.layer_name = "Hide"
    skin.node_tree.links.new(vertex_color.outputs["Color"], nodes.get("Principled BSDF").inputs["Base Color"])
    details = []
    for side in (-1, 1):
        tusk = []
        for j in range(19):
            t = j / 18
            tusk.append((side * (13 + t * (22 if tall else 35)), head_y - 12 - 34 * t,
                         head_z - 13 + (64 * t * t if tall else -15 * math.sin(t * math.pi))))
        obj = tube("swept tusk", tusk, [5.5 * (1 - j / 18) ** .8 + .1 for j in range(19)], horn, 18)
        details.append(obj)
        details.append(surface("sunken lateral eye", (side * (20 if tall else 31), head_y - 18, head_z),
                               (1.2 if tall else 1.6, 1.7, 1.2 if tall else 1.6), eye, 8, 12))
        # Smaller lower pair gives broad-backed a distinct shovel-jaw silhouette.
        if not tall:
            details.append(tube("lower shovel tusk", [(side * 17, head_y - 10, head_z - 12),
                                (side * 26, head_y - 33, head_z - 19), (side * 37, head_y - 38, head_z - 14)],
                                [4, 2.4, .1], horn, 16))
    creature = join([hide] + details, "Wanderer_" + kind)
    for polygon in creature.data.polygons:
        polygon.use_smooth = True
    # Armature: actual two-segment legs + pads, torso, skull, four trunk joints.
    arm_data = bpy.data.armatures.new("Mountain quadruped skeleton")
    rig = bpy.data.objects.new("WandererRig", arm_data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    def bone(name, a, b, parent=None):
        result = arm_data.edit_bones.new(name)
        result.head, result.tail = a, b
        if parent:
            result.parent = arm_data.edit_bones[parent]
        return result
    bone("root", (0, 0, 0), (0, 0, 10))
    bone("body", (0, 0, spec["hip"]), (0, 0, spec["hip"] + 20), "root")
    bone("head", (0, head_y + 8, head_z - 8), (0, head_y + 8, head_z + 12), "body")
    for i in range(4):
        a, b = trunk_path[i * 8], trunk_path[(i + 1) * 8]
        bone("trunk_" + str(i), a, b, "head" if i == 0 else "trunk_" + str(i - 1))
    knee_z = spec["hip"] / 2
    for name, side, front, phase in FEET:
        x, y = side * spec["x"], -front * spec["front"]
        # Both segments have identical length; knee forward in bind pose.
        knee_forward = math.sqrt(spec["leg"] ** 2 - knee_z ** 2)
        bone("upper_" + name, (x, y, spec["hip"]), (x, y - knee_forward, knee_z), "body")
        bone("lower_" + name, (x, y - knee_forward, knee_z), (x, y, 0), "upper_" + name)
        bone("pad_" + name, (x, y, 0), (x, y, -4), "lower_" + name)
    bpy.ops.object.mode_set(mode="OBJECT")
    groups = {b.name: creature.vertex_groups.new(name=b.name) for b in arm_data.bones}
    for v in creature.data.vertices:
        x, y, z = v.co
        nearest = min(FEET, key=lambda f: (x - f[1] * spec["x"]) ** 2 + (y + f[2] * spec["front"]) ** 2)
        name, side, front, _ = nearest
        weights = {"body": 1.0}
        if z < spec["hip"] + 9 and abs(x - side * spec["x"]) < 23 and abs(y + front * spec["front"]) < 24:
            if z < 5:
                weights = {"pad_" + name: 1}
            else:
                lower_weight = max(0, min(1, (knee_z + 6 - z) / 12))
                body_weight = max(0, min(1, (z - spec["hip"] + 3) / 12))
                weights = {"upper_" + name: (1 - lower_weight) * (1 - body_weight),
                           "lower_" + name: lower_weight * (1 - body_weight), "body": body_weight}
                if z < 10:
                    t = (10 - z) / 5
                    weights = {k: w * (1 - t) for k, w in weights.items()}
                    weights["pad_" + name] = t
        elif y < head_y + 12:
            weights = {"head": 1}
            if y < head_y - 17 and abs(x) < 15 and z < head_z - 15:
                nearest_i = min(range(4), key=lambda i: (v.co - Vector(trunk_path[i * 8 + 4])).length)
                weights = {"trunk_" + str(nearest_i): 1}
        for name, w in weights.items():
            if w > 0:
                groups[name].add([v.index], w, "REPLACE")
    arm = creature.modifiers.new("deforming skeleton", "ARMATURE")
    arm.object = rig
    creature.parent = rig
    for p in rig.pose.bones:
        p.rotation_mode = "XYZ"
    # Baked 24s heavy walk, exactly matching runtime foot-cycle/nominal speed.
    # IK constraints are evaluated into FK keys before export; runtime adds terrain IK.
    targets = {}
    for name, side, front, phase in FEET:
        target = bpy.data.objects.new("IK_" + name, None)
        bpy.context.collection.objects.link(target)
        targets[name] = target
        ik = rig.pose.bones["lower_" + name].constraints.new("IK")
        ik.target, ik.chain_count = target, 2
        ik.use_stretch = False
    scene = bpy.context.scene
    scene.render.fps = 12
    scene.frame_start, scene.frame_end = 0, 288
    for frame in range(0, 289, 3):
        age = frame / 12
        scene.frame_set(frame)
        for name, side, front, phase in FEET:
            t = (age / 24 + phase) % 1
            stride = spec["speed"] * 24 * .78
            if t < .78:
                forward, lift = stride * (.5 - t / .78), 0
            else:
                swing = (t - .78) / .22
                forward = stride * ((swing * swing * (3 - 2 * swing)) - .5)
                lift = math.sin(swing * math.pi) * 5
            targets[name].location = (side * spec["x"], -front * spec["front"] - forward, lift)
            targets[name].keyframe_insert("location", frame=frame)
        rig.pose.bones["body"].rotation_euler = (0, .006 * math.sin(age / 24 * math.tau), .008 * math.cos(age / 24 * math.tau))
        rig.pose.bones["body"].keyframe_insert("rotation_euler", frame=frame)
        rig.pose.bones["head"].rotation_euler = (.018 * math.sin(age / 24 * math.tau), 0, .022 * math.sin(age / 24 * math.tau))
        rig.pose.bones["head"].keyframe_insert("rotation_euler", frame=frame)
        for i in range(4):
            p = rig.pose.bones["trunk_" + str(i)]
            p.rotation_euler = (.025 * math.sin(age / 24 * math.tau - i * .5), .02 * math.cos(age / 24 * math.tau - i * .4), 0)
            p.keyframe_insert("rotation_euler", frame=frame)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.select_all(action="SELECT")
    bpy.ops.nla.bake(frame_start=0, frame_end=288, step=3, only_selected=True,
                    visual_keying=True, clear_constraints=True, use_current_action=True, bake_types={"POSE"})
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.animation_data.action.name = "wander"
    for target in targets.values():
        bpy.data.objects.remove(target, do_unlink=True)
    scene.frame_set(0)
    assert not creature.data.validate(), "Final authored mesh must validate without repair"
    rig["provenance"] = "Original NewDawn procedural sculpt, night_wanderers.py; no external source material"
    rig["scale_metres"] = True
    rig["runtime"] = "night-only, nonaggressive; near simulation max2; terrain pad IK"
    source = os.path.join(ROOT, "art-source", "night-wanderer-" + kind + ".blend")
    output = os.path.join(ROOT, "public", "assets", "aliens", "wanderer-" + kind + ".glb")
    os.makedirs(os.path.dirname(output), exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=source)
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    creature.select_set(True)
    bpy.ops.export_scene.gltf(filepath=output, export_format="GLB", use_selection=True,
                             export_animations=True, export_animation_mode="ACTIONS",
                             export_force_sampling=True, export_frame_step=3,
                             export_skins=True, export_yup=True, export_extras=True,
                             export_cameras=False, export_lights=False)
    triangles = sum(len(p.vertices) - 2 for p in creature.data.polygons)
    print("WANDERER_STATS", kind, "triangles", triangles, "bones", len(arm_data.bones),
          "materials", len(creature.data.materials), "bytes", os.path.getsize(output))
    # Optional studio inspection only, never gameplay acceptance evidence.
    # Usage: append -- --preview-dir /tmp/newdawn-night-wanderers
    if "--preview-dir" in sys.argv:
        directory = os.path.abspath(sys.argv[sys.argv.index("--preview-dir") + 1])
        os.makedirs(directory, exist_ok=True)
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 16
        scene.render.resolution_x = 900
        scene.render.resolution_y = 900
        scene.render.resolution_percentage = 100
        scene.world.color = (.15, .15, .15)
        ground_mat = material("studio ground", (.09, .11, .10), .95)
        bpy.ops.mesh.primitive_plane_add(size=1500)
        ground = bpy.context.object
        ground.data.materials.append(ground_mat)
        for loc, power, size in [((100, -160, 240), 2300000, 160), ((-180, 90, 180), 1700000, 140)]:
            data = bpy.data.lights.new("studio softbox", "AREA")
            data.energy, data.shape, data.size = power, "DISK", size
            light = bpy.data.objects.new("studio softbox", data)
            bpy.context.collection.objects.link(light)
            light.location = loc
            light.rotation_euler = (Vector((0, -10, 65)) - light.location).to_track_quat("-Z", "Y").to_euler()
        camera_data = bpy.data.cameras.new("studio inspection")
        camera = bpy.data.objects.new("studio inspection", camera_data)
        bpy.context.collection.objects.link(camera)
        camera.location = (230, -285, 172 if tall else 155)
        camera.rotation_euler = (Vector((0, -8, 77 if tall else 49)) - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera_data.type, camera_data.ortho_scale = "ORTHO", 260
        scene.camera = camera
        scene.render.filepath = os.path.join(directory, "wanderer-" + kind + ".png")
        bpy.ops.render.render(write_still=True)


for kind, spec in SPECS.items():
    build(kind, spec)
