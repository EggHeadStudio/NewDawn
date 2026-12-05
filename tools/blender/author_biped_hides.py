"""Original Briar and Cairn skins around the recorded combat and remains rigs.

Blender 4.3 --background --factory-startup --python-exit-code 1 --python
tools/blender/author_biped_hides.py -- giant /absolute/new-scratch
Use `small` for Briar. No reference pixels or third-party assets are used.
"""
import argparse
import json
import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector, kdtree, noise

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from creature_loft import loft

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("variant", choices=["small", "giant"])
parser.add_argument("output", type=Path)
parser.add_argument("--sculpt-only", action="store_true")
args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
out = args.output.resolve()
if ROOT == out or ROOT in out.parents:
    parser.error("Use scratch output outside the repo")
out.mkdir(parents=True, exist_ok=True)
if any(out.iterdir()):
    parser.error("Use an empty directory to preserve prior evidence")

giant = args.variant == "giant"
stem = "cairn-brute" if giant else "briar-scout"
bpy.ops.wm.open_mainfile(filepath=str(ROOT / f"art-source/creature-release/reclaimed-{args.variant}.blend"))
scene = bpy.context.scene
rig = bpy.data.objects["Alien_Rig"]
parts, probes = [], []
for ob in list(scene.objects):
    if ob != rig:
        bpy.data.objects.remove(ob, do_unlink=True)


def smooth(value):
    t = min(1., max(0., value))
    return t*t*(3-2*t)


def bump(value, center, width):
    return math.exp(-((value-center)/width)**2)


def section(name, rows, bones, axis=(1, 0, 0), rings=36, sides=28, relief=None):
    assert len(rows) == len(bones)
    ob = loft(name, rows, axis=axis, detail=.11, rings=rings, sides=sides, relief=relief)
    for vertex in ob.data.vertices:
        q = (vertex.index//sides)/(rings-1)*(len(rows)-1)
        i = min(int(q), len(rows)-2)
        f = q-i
        weights = {bones[i]: 1.} if bones[i] == bones[i+1] else {bones[i]: 1-f, bones[i+1]: f}
        probes.append((vertex.co.copy(), weights))
    parts.append(ob)


def padded_trunk(p):
    x, y, z = p
    line = z+.43*abs(x)+.11*y+.006*math.sin(x*53+y*26)
    mask = smooth((abs(y)-.055)/.075)*(1-smooth((abs(x)-.162)/.092))
    if giant:
        return mask*sum(a*(bump(line, h, w)-.45*bump(line, h-.021, w*.6))
                        for h, w, a in [(.802, .025, .021), (.888, .034, .031), (.983, .038, .040)])
    return mask*sum(.013*(bump(line, h, .013)-.71*bump(line, h+.018, .010))
                    for h in (.762, .814, .870, .928))


def sensilla(p):
    x, y, z = p
    slit = ((z-1.057)+.23*(y+.30))+.004*math.sin((y+.25)*75)
    cheek = smooth((abs(x)-.034)/.026)*bump(y, -.310, .048)
    return min(1., cheek*(bump(slit, 0., .008)+.65*bump(slit, -.025, .006)))


if giant:
    body = [(0, .095, .539, .063, .063), (-.02, .077, .631, .123, .099),
            (.01, .063, .715, .149, .131), (0, .005, .820, .183, .155),
            (.013, .026, .916, .238, .168), (.032, .039, 1.007, .218, .139),
            (.025, .01, 1.072, .132, .099), (.01, -.01, 1.115, .047, .069)]
    head = [(.008, -.041, .985, .113, .106), (-.012, -.163, 1.002, .139, .114),
            (-.026, -.245, 1.013, .144, .111), (-.018, -.326, 1.017, .154, .096),
            (-.012, -.402, 1.027, .133, .088), (.007, -.439, 1.035, .109, .068)]
else:
    body = [(-.01, .063, .559, .039, .048), (0, .051, .635, .087, .069),
            (.01, .07, .716, .073, .084), (0, .01, .792, .093, .090),
            (.01, -.009, .872, .114, .098), (0, -.055, .929, .094, .072),
            (0, -.085, .98, .045, .049), (-.016, -.114, 1.025, .035, .048)]
    head = [(-.01, -.115, .990, .052, .045), (.006, -.204, 1.064, .076, .106),
            (.009, -.291, 1.052, .068, .100), (-.004, -.363, 1.003, .053, .071),
            (.013, -.396, .957, .018, .036), (.017, -.405, .943, .006, .012)]
section("dorsal load path and rib skin", body, ["root"]*3+["spine"]*3+["neck"]*2,
        rings=66, sides=54, relief=padded_trunk)
section("cranial hood", head, ["neck"]+["head"]*5, rings=44, sides=45)

for s, side in [(-1, "L"), (1, "R")]:
    if giant:
        section("fused cheek sheet", [
            (s*.113, -.179, 1.052, .056, .043), (s*.156, -.245, 1.03, .049, .040),
            (s*.136, -.337, .988, .032, .054), (s*.112, -.404, .968, .027, .024),
            (s*.068, -.452, .989, .016, .018),
        ], ["head"]*5)
    else:
        section("swept branching sensory crest", [
            (s*.039, -.222, 1.112, .035, .032), (s*.107, -.183, 1.182, .028, .021),
            (s*.152, -.159, 1.246+.015*s, .018, .014),
            (s*.176, -.066, 1.273+.041*s, .012, .009),
            (s*.151, -.012, 1.301+.032*s, .0038, .0044),
        ], ["head"]*5, axis=(0, 1, 0), sides=24)
        section("off-axis crest fork", [
            (s*.118, -.169, 1.208, .022, .020), (s*.148, -.199, 1.249+.012*s, .016, .011),
            (s*.177, -.255, 1.271+.015*s, .010, .008), (s*.180, -.292, 1.276+.026*s, .004, .005),
        ], ["head"]*4, sides=20)
    for chain, radii in [
        (["upper_arm", "forearm", "hand"], [.102, .110, .070, .080, .111, .064, .065, .036] if giant else
         [.050, .055, .031, .041, .044, .029, .044, .029]),
        (["thigh", "shin", "foot"], [.083, .106, .073, .063, .065, .041, .046, .018] if giant else
         [.053, .061, .046, .039, .045, .028, .034, .014]),
    ]:
        a, b, c = [f"{part}.{side}" for part in chain]
        pa, pb, pc = [rig.data.bones[n].head_local for n in [a, b, c]]
        tail = rig.data.bones[c].tail_local
        points = [pa.lerp(Vector((0, .013, pa.z)), .45), pa.lerp(pb, .22), pa.lerp(pb, .74),
                  pb, pb.lerp(pc, .31), pb.lerp(pc, .83), pc.lerp(tail, .24), pc.lerp(tail, .76)]
        section(chain[0]+" load path", [(*pt, r, r*(1.16 if i < 6 else .84)) for i, (pt, r) in enumerate(zip(points, radii))],
                ["spine" if chain[0] == "upper_arm" else "root", a, a, b, b, b, c, c])
    for finger in range(1, 4):
        a, b = [f"digit_{finger}_0{i}.{side}" for i in (1, 2)]
        pa, pb, pc = rig.data.bones[a].head_local, rig.data.bones[b].head_local, rig.data.bones[b].tail_local
        palm = rig.data.bones[f"hand.{side}"].head_local
        tip = pc+Vector(((finger-2)*s*.005, -.019, .014 if giant else .009))
        scale = 1.23 if giant else 1
        section("splayed articulated bearing digit", [
            (*palm.lerp(pa, .53), .016*scale, .017*scale), (*pa, .019*scale, .017*scale),
            (*pb, .013*scale, .012*scale), (*pc, .007*scale, .009*scale), (*tip, .0025, .003),
        ], [f"hand.{side}", a, b, b, b], rings=25, sides=18)
    for toe in (-1, 1):
        x = s*.16+toe*(.032 if giant else .018)
        section("split ground-print", [
            (x, .004, .056, .024, .026), (x, -.074, .040, .029, .038),
            (x+toe*.012, -.164, .029, .025, .029), (x+toe*.015, -.237, .021, .006, .016),
        ], [f"foot.{side}"]*4, rings=25, sides=20)

bpy.ops.object.select_all(action="DESELECT")
for ob in parts:
    ob.select_set(True)
skin = parts[0]
bpy.context.view_layer.objects.active = skin
bpy.ops.object.join()
skin.name = stem


def apply(modifier, **values):
    mod = skin.modifiers.new(modifier, modifier)
    for key, value in values.items():
        setattr(mod, key, value)
    bpy.ops.object.modifier_apply(modifier=mod.name)


apply("REMESH", mode="VOXEL", voxel_size=.0046, use_smooth_shade=True)
apply("SMOOTH", factor=.58, iterations=3)
if giant:
    # A real, closed blind cavity. The irregular lip remains part of the
    # head surface and stays readable when the creature looks up mid-strike.
    cavity = loft("feeding cavity", [
        (.005, -.316, 1.018, .016, .014), (.0, -.360, 1.022, .047, .021),
        (-.004, -.401, 1.028, .074, .041), (.003, -.442, 1.043, .090, .050),
        (.021, -.510, 1.074, .111, .081),
    ], detail=.26, rings=28, sides=28, exponent=.80)
    apply("BOOLEAN", operation="DIFFERENCE", object=cavity, solver="EXACT")
    bpy.data.objects.remove(cavity, do_unlink=True)
for v, n in [(v, v.normal.copy()) for v in skin.data.vertices]:
    x, y, z = v.co
    grain = noise.noise(Vector((x*39+z*33, y*30, z*66)), noise_basis="PERLIN_ORIGINAL")
    if giant:
        lateral = (abs(x)-.30)*28+(z-.34)*13+y*19
        tendons = math.sin(lateral+.81*math.sin(z*32.+y*17.))*bump(z, .40, .19)*smooth((abs(x)-.28)/.09)
        lip = bump(y, -.425, .025)*bump(z, 1.04, .091)
        relief = .009*tendons+.006*lip*math.sin(91*x+48*z)
    else:
        ridge = .006*bump(y, -.301, .059)*bump(z, 1.075+.17*(-y-.30), .011)
        relief = ridge-.014*sensilla(v.co)
    v.co += n*(grain*.004*smooth(z/.16)+relief)
    v.co.z = max(0., v.co.z)
apply("REMESH", mode="VOXEL", voxel_size=.0041, use_smooth_shade=True)
apply("SMOOTH", factor=.40, iterations=2)
skin.data.calc_loop_triangles()
apply("DECIMATE", ratio=min(1., 11000/len(skin.data.loop_triangles)))
bm = bmesh.new()
bm.from_mesh(skin.data)
bmesh.ops.triangulate(bm, faces=list(bm.faces))
bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
assert all(e.is_manifold for e in bm.edges), "Sculpt must be watertight"
unseen = set(bm.verts)
stack = [unseen.pop()]
while stack:
    for edge in stack.pop().link_edges:
        for vertex in edge.verts:
            if vertex in unseen:
                unseen.remove(vertex)
                stack.append(vertex)
assert len(unseen) < 32, f"Detached anatomy ({len(unseen)} vertices)"
if unseen:
    bmesh.ops.delete(bm, geom=list(unseen), context="VERTS")
bm.to_mesh(skin.data)
bm.free()
for face in skin.data.polygons:
    face.use_smooth = True

index = kdtree.KDTree(len(probes))
for i, (point, _) in enumerate(probes):
    index.insert(point, i)
index.balance()
groups = {bone.name: skin.vertex_groups.new(name=bone.name) for bone in rig.data.bones}
for v in skin.data.vertices:
    weights = {}
    for _, i, distance in index.find_n(v.co, 6):
        for name, weight in probes[i][1].items():
            weights[name] = weights.get(name, 0.)+weight/(distance+.006)**2
    weighted = sorted(weights.items(), key=lambda pair: pair[1], reverse=True)[:4]
    total = sum(weight for _, weight in weighted)
    for name, weight in weighted:
        groups[name].add([v.index], weight/total, "REPLACE")

mat = bpy.data.materials.new(stem+" | weathered dermis")
mat.use_nodes = True
mat.use_backface_culling = True
skin.data.materials.append(mat)
colors = skin.data.color_attributes.new(name="Dermis", type="FLOAT_COLOR", domain="POINT")
for v in skin.data.vertices:
    x, y, z = v.co
    warp = noise.noise_vector(v.co*9.8, noise_basis="PERLIN_ORIGINAL")
    streak = noise.fractal(Vector((x*53+z*16, y*22, z*40))+warp*.87, .83, 2.11, 3,
                           noise_basis="PERLIN_ORIGINAL")
    if giant:
        depth = bump(x, -.003, .084)*bump(z, 1.020-.30*(y+.385), .047)
        depth *= smooth((-y-.302)/.04)*(1-.66*smooth((-y-.416)/.036))
    else:
        depth = sensilla(v.co)
    horn = smooth((z-1.12)/.12) if not giant else 0.
    lighter = smooth((z-.73)/.27)*smooth((y+.11)/.31)
    shade = (.65+.30*streak)*(1.-.94*depth)
    oxides = bump(z,.94,.26)*smooth((-y-.08)/.22)*(1.-.62*depth)
    palette = ((.117,.052), (.081,.013), (.057,.006)) if giant else ((.248,.07), (.234,.028), (.192,.023))
    colors.data[v.index].color = (*(shade*(c+.062*lighter+p*oxides)*(1-.52*horn) for c,p in palette), 1)
ns, ls = mat.node_tree.nodes, mat.node_tree.links
bsdf = ns.get("Principled BSDF")
bsdf.inputs["Roughness"].default_value = .82 if giant else .76
pigment = ns.new("ShaderNodeVertexColor")
pigment.layer_name = "Dermis"
ls.new(pigment.outputs["Color"], bsdf.inputs["Base Color"])
if not args.sculpt_only:
    coords = ns.new("ShaderNodeTexCoord").outputs["Object"]
    stretch = ns.new("ShaderNodeVectorMath")
    stretch.operation = "MULTIPLY"
    stretch.inputs[1].default_value = (1.8, .81, 1.3)
    ls.new(coords, stretch.inputs[0])
    pores = ns.new("ShaderNodeTexNoise")
    pores.inputs["Scale"].default_value = 106
    ls.new(stretch.outputs[0], pores.inputs["Vector"])
    bump_node = ns.new("ShaderNodeBump")
    bump_node.inputs["Distance"].default_value = .0038
    ls.new(pores.outputs["Fac"], bump_node.inputs["Height"])
    ls.new(bump_node.outputs[0], bsdf.inputs["Normal"])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=.009)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 5
    image = bpy.data.images.new(stem+" tangent", 1024, 1024, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    map_node = ns.new("ShaderNodeTexImage")
    map_node.image = image
    ns.active = map_node
    bpy.ops.object.bake(type="NORMAL")
    image.filepath_raw = str(out / f"{stem}-normal.png")
    image.file_format = "PNG"
    image.save()
    image.pack()
    normal_map = ns.new("ShaderNodeNormalMap")
    ls.new(map_node.outputs["Color"], normal_map.inputs["Color"])
    ls.new(normal_map.outputs[0], bsdf.inputs["Normal"])

modifier = skin.modifiers.new("retained combat and remains armature", "ARMATURE")
modifier.object = rig
skin.parent = rig
rig.select_set(True)
bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{stem}.blend"), compress=True)
bpy.ops.export_scene.gltf(filepath=str(out / f"{stem}.glb"), export_format="GLB",
    use_selection=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_frame_step=1,
    export_tangents=not args.sculpt_only, export_yup=True, export_cameras=False, export_lights=False,
    export_vertex_color="MATERIAL")
skin.data.calc_loop_triangles()
print("BIPED", json.dumps({"stem": stem, "vertices": len(skin.data.vertices), "triangles": len(skin.data.loop_triangles),
                          "joints": len(rig.data.bones), "clips": [t.name for t in rig.animation_data.nla_tracks]}))
