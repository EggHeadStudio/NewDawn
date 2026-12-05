"""Original broad-backed wanderer study, in metres. Never writes runtime art.

Blender 4.3 --background --factory-startup --python-exit-code 1 --python
 tools/blender/author_riven_mantle.py -- --output /absolute/new-scratch-directory

The reference images are not inputs. Only the local wanderer skeleton/action
are reused. The hide is an anatomical union with position-space dry surface
fields baked on the *same* final mesh, avoiding projection/cage intersections.
"""
import argparse
import json
import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector, noise

ROOT = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("--output", type=Path, required=True)
parser.add_argument("--resolution", type=int, choices=[512, 1024], default=None)
parser.add_argument("--sculpt-only", action="store_true")
style = parser.add_mutually_exclusive_group()
style.add_argument("--directional-cuts", action="store_true", help="One bounded v5 correction; v4 remains reproducible")
style.add_argument("--tall-mantle", action="store_true", help="Original high-backed sculpt for the tall-tusked contact rig")
style.add_argument("--layered-mantle", action="store_true", help="Folded, compact sculpt for the broad-backed contact rig")
args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
compact_maps = args.directional_cuts or args.tall_mantle or args.layered_mantle
args.resolution = args.resolution or (1024 if compact_maps else 512)
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from creature_loft import loft
if args.directional_cuts:
    from riven_mantle_cuts import cut_offset, pit_mask, project_rails
if args.tall_mantle:
    import tall_wanderer_anatomy
stem = "tall-mantle" if args.tall_mantle else "layered-mantle" if args.layered_mantle else "riven-mantle"
OUT = args.output.resolve()
if ROOT == OUT or ROOT in OUT.parents:
    raise ValueError("Use a scratch directory outside the repository")
OUT.mkdir(parents=True, exist_ok=True)
if any(OUT.iterdir()):
    raise ValueError("Use a new empty scratch directory to preserve earlier evidence")


def smooth(t):
    t = max(0, min(1, t))
    return t*t*(3-2*t)


def join(parts, name):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    parts[0].name = name
    return parts[0]


def apply(obj, modifier):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def union(obj, voxel):
    modifier = obj.modifiers.new("watertight anatomical union", "REMESH")
    modifier.mode, modifier.voxel_size, modifier.use_smooth_shade = "VOXEL", voxel, True
    apply(obj, modifier)


def shoulder_layers(p):
    x, y, z = p
    turn = y + .46*(z-72) + .008*x*x + 2.4*math.sin(x*.16) + x*.13
    exposed = smooth((z-43)/29)*(1-.35*smooth((y-12)/25))
    return exposed*sum(
        rise*(math.exp(-((turn-at)/wide)**2) -
              .44*math.exp(-((turn-at+wide*.88)/(wide*.47))**2))
        for at, wide, rise in [(-48, 5.5, 9.), (-30, 6.2, 12.), (-10, 5.5, 11.), (10, 6.8, 7.)]
    )


def broad_sensory_folds(x, z):
    mid = 48.2+.20*x+.58*math.sin(x*.58)
    hood = math.exp(-((x-1.8)/9.3)**4-((z-mid)/1.19)**2)
    secondary = sum(math.exp(-((x-slot)/1.4)**4-((z-(43.3+slot*.22))/.82)**2)
                    for slot in (-7.6, -3.7, 1.7, 6.7))
    oblique = .85*math.exp(-((x+5.5)/4.8)**4-((z-(51.5-.51*x))/1.32)**2)
    return min(1., hood+.55*secondary+oblique)


def anatomy():
    # Vertical compression aft of the shoulder makes the side silhouette
    # descend abruptly into the croup. The head projects BELOW the brow in
    # negative space; it does not form the frontmost part of a mammal torso.
    thorax = [
        (-1, -66, 64, 2, 1.5), (-1, -59, 67, 14, 7.5), (0, -48, 65, 30, 20),
        (0, -32, 65, 39, 24), (2, -16, 62, 36, 22), (1, 0, 53, 27, 20),
        (0, 17, 46, 19, 17), (-1, 32, 40, 24, 16),
        (1, 46, 38, 21, 13), (0, 58, 39, 11, 9), (0, 65, 40, .8, .8),
    ]
    skull = [
        (1, -30, 57, 13, 12), (-.5, -47, 48, 12, 15), (-2, -55, 42, 10.8, 9),
        (-1, -62, 39.5, 8.6, 6.7), (-2, -67.5, 38.9, 5.1, 3.6), (-1.3, -70, 40, 1.7, .95),
    ]
    if args.directional_cuts:
        # Draw a higher upper mantle directly into the rib cage. Shorten
        # the projecting breast and give the recessed head angular facets.
        thorax[:6] = [
            (-1, -57, 65, 2, 1.5), (-1, -53, 70, 16, 8.4), (0, -46, 68, 33, 22),
            (0, -31, 67, 39, 27), (2, -14, 63, 36, 23), (1, 0, 55, 29, 21),
        ]
        skull = [
            (.35, -35, 55, 12, 12), (-.8, -48, 46, 13, 12),
            (-.9, -54, 45, 12.8, 9.1), (-.95, -59.5, 44.5, 11.8, 7.6),
            (-.9, -63.0, 44.3, 10.7, 6.15), (-1.2, -65.8, 44.7, 8.1, 4.85),
            (-1.13, -66.2, 45.1, 6.9, 4.05),
        ]
    if args.layered_mantle:
        thorax = [
            (-1.4, -59, 67, 1.6, 2.6), (-.9, -54, 67, 20, 13.2),
            (0, -45, 65, 33, 20.8), (1, -30, 66, 39, 25.7),
            (2.2, -13, 63, 33, 23.3), (1, 3, 55, 26, 17.4),
            (-1.6, 19, 46, 16.8, 15), (-1, 32, 40, 22.9, 13.8),
            (1, 47, 40, 21.2, 11), (0, 58, 40, 10.2, 8.4), (0, 65, 40, 1.2, 1.3),
        ]
        skull = [
            (-.5, -39, 53, 16, 14), (.3, -50, 50, 13, 10), (1.9, -57, 47, 11.4, 8.7),
            (1.1, -61.3, 47, 10.9, 7.8), (2.9, -63.3, 47.8, 7.7, 5.4),
        ]
    parts = [loft("keeled thorax into drawn-up abdomen", thorax, detail=.11,
                  rings=122 if args.layered_mantle else 100, sides=80 if args.layered_mantle else 72,
                  exponent=.87 if args.layered_mantle else 1.,
                  relief=shoulder_layers if args.layered_mantle else None)]
    parts += [loft("lower throat and embedded wedge skull", skull,
                   detail=.075 if args.directional_cuts or args.layered_mantle else .17,
                   exponent=.73 if args.directional_cuts or args.layered_mantle else 1.,
                   forward=(0, -1, 0) if args.directional_cuts or args.layered_mantle else None,
                   lower_taper=.38 if args.layered_mantle else .69 if args.directional_cuts else 0.)]
    for side in (-1, 1):
        def lobe(name, path, axis=(1, 0, 0), detail=.12, rings=52, sides=32):
            return loft(name, [(side*x, y, z, u, v) for x, y, z, u, v in path],
                        axis, detail, rings, sides)

        scapula = [
                (14, -30, 75, 14, 12), (28, -32, 70, 19, 15),
                (39, -37, 59, 12.6, 14.5), (39.5, -43, 45, 7.9, 9.6),
                (35.5, -48, 33, 5.4, 7.5), (30, -50.246, 16, 4.5, 5.7),
                (30.5, -44.3, 7, 4.7, 5.0), (30, -42, 3.25, 6.6, 5.3),
        ]
        if args.directional_cuts:
            scapula[:4] = [
                (12, -34, 86, 12, 6), (30, -36, 74, 17.9, 13.7),
                (41, -37, 60, 11.8, 13.6), (39.4, -43, 45, 7.9, 9.6),
            ]
        if args.layered_mantle:
            scapula[:5] = [
                (13, -27, 81, 11.2, 9), (29, -34, 73, 15.7, 13.2),
                (40, -34, 59, 9.7, 12.9), (42.7, -40, 47, 7.6, 8.5),
                (36, -47, 31, 5.9, 7.1),
            ]
        parts.extend([
            lobe("scapula through elbow to heel of hand", scapula, detail=.14),
            lobe("offset radial cable and elbow crest", [
                (37.5, -28, 66, 6.5, 5.8), (46, -32, 58, 4.8, 4.2),
                (45, -42, 44, 3.35, 3.9), (39.6, -45, 33, 2.2, 3),
                (33.1, -47.7, 19, 2.2, 2.3), (32.4, -43, 10, 1.25, 1.4),
            ], detail=.19),
            lobe("hamstring into bony hock", [
                (17, 30, 49, 11, 9), (26.5, 38, 44, 13, 12),
                (32, 45, 32, 9, 8.3), (30, 33.754, 16, 4.6, 5.3),
                (31.5, 38, 9, 4.1, 4.8), (30, 42, 3.1, 5.7, 4.4),
            ], detail=.13),
        ])
        if not (args.directional_cuts or args.layered_mantle):
            parts.append(lobe("breast keel split into jaw supports", [
                (5, -37, 63, 10, 7.6), (10, -52, 57, 9, 6.5),
                (13, -59, 48, 5.3, 5.1), (10.4, -61.5, 39, 3.1, 3.9),
                (6.3, -63.9, 35, 2.8, 2.7), (3.5, -65, 34, 1.5, 1.4),
            ], detail=.18))
        # Broad shoulder crescents have deliberately different paths/spans;
        # each grows out of a region carrying load rather than wrapping the torso.
        asymmetric = 2.6 if side > 0 else -1.
        if not (args.directional_cuts or args.layered_mantle):
            parts.extend([
            lobe("weathered leading scapula edge", [
                (1, -41, 84, 4, 4), (12, -48+asymmetric, 86, 10, 6.8),
                (28, -49+asymmetric, 78, 12.2, 6.2), (40, -43, 66, 11.3, 4.6),
                (46.5, -40, 54, 5.1, 2.8), (44, -43, 47, 1.5, 1.8),
            ], axis=(0, 1, 0), detail=.21),
            lobe("backswept scapular wedge", [
                (5, -26, 87, 8, 2.7), (14, -29+asymmetric, 90.5, 10, 4.6),
                (25, -25+asymmetric, 87, 12.3, 5.0), (34, -19+asymmetric, 77, 7.6, 5),
                (37, -13, 67, 5.2, 4.6), (34, -12, 56, 1.9, 2.0),
            ], axis=(0, 1, 0), detail=.23),
            lobe("low broken flank brace", [
                (11, -6, 78, 9.3, 5.0), (19, -1+asymmetric, 73, 10.2, 6.2),
                (23, 5, 63, 9.2, 5), (25, 9, 54, 6.8, 5.1),
                (20, 9, 46, 2.8, 3.5),
            ], axis=(0, 1, 0), detail=.26),
            ])
        parts.append(lobe("one folded rear iliac crest", [
            (9, 27, 52, 6.8, 4.2), (21, 34, 54, 9, 4.8),
            (29.5, 44, 47, 5.3, 3.6), (34.4, 49, 39, 1.6, 1.8),
        ], axis=(0, 1, 0), detail=.24))
        for y, size in [(-42, 1.0), (42, .84)]:
            # Wide heel with separate, tapered bearing digits, not bubbles
            # on the surface. No talon can excurse beyond the 10 m footprint.
            parts.append(lobe("ground-bearing palm", [
                (30, y+5.5, 2.9, 3.6*size, 2.3),
                (30, y+1, 3.6, 7.3*size, 3.65),
                (30, y-4, 2.8, 6.3*size, 2.85),
                (30, y-6.4, 2.1, 4.8*size, 1.71),
            ], detail=.16, rings=28))
            for i, end in [(-1, -7.7), (0, -9.5), (1, -8.4)]:
                x = 30+i*4.1*size
                parts.append(lobe("weight-spread digit", [
                    (x, y-1.9, 3.0, 2.65*size, 2.15),
                    (x+i*.35, y-5.45, 2.15, 2.15*size, 2.19),
                    (x+i*.8, y+end+1.2, 1.65, 1.25*size, 1.70),
                    (x+i*.8, y+end, 1.28, .45, .56),
                ], detail=.15, rings=24, sides=24))
    parts.extend([
        loft("broken asymmetrical nape crest", [
            (0, -52, 79, 3.9, 5), (-2.7, -39, 88, 6.8, 6.6),
            (1.4, -25, 91, 7, 5.1), (-1.0, -11, 83, 5.3, 4.2),
            (-3, 1, 76, 2.2, 2.1), (1, 14, 65, .6, .8),
        ], detail=.28),
        loft("short low posterior balancing appendage", [
            (0, 45, 43, 9.9, 6), (0, 57, 38, 7.2, 4.9), (-1, 70, 37, 4.2, 3.4),
            (2, 80, 36, 3.25, 2.75), (4, 86, 31, 2.4, 2.1), (5.2, 92, 26, .45, .45),
        ], detail=.22),
    ])
    return parts


def merge_sculpt(parts):
    high = join(parts, stem + "_skin")
    union(high, .67 if args.tall_mantle else .48)
    mod = high.modifiers.new("relax voxel steps without inflating sections", "SMOOTH")
    mod.factor, mod.iterations = .57, 3
    apply(high, mod)
    rails = project_rails(high) if args.directional_cuts else None
    normals = [v.normal.copy() for v in high.data.vertices]
    for vertex, normal in zip(high.data.vertices, normals):
        p = vertex.co.copy()
        x, y, z = p
        if args.tall_mantle:
            # Close narrow interstitial gaps at the roots of the fused rims.
            vertex.co += normal*(.85*smooth((z-10)/15)+tall_wanderer_anatomy.relief(p, normal, smooth, noise))
            if vertex.co.z < .24:
                vertex.co.z = 0
            continue
        rel = noise.noise_vector(p*.047+Vector((11, 35, 2)), noise_basis="PERLIN_ORIGINAL")
        mantle = smooth((p.z-28)/37)
        drift = noise.fractal(p*.19+rel*1.04, .93, 2.27, 3, noise_basis="PERLIN_ORIGINAL")
        shelf = noise.noise(Vector((p.x*.14+p.z*.058, p.y*.21, p.z*.077))+rel,
                            noise_basis="PERLIN_ORIGINAL")
        # Make force paths legible. Elongated tendon relief tracks the outside
        # of the forelimb, opens at the elbow, and fades into the chest and heel.
        wrist = math.exp(-((z-31)/24)**4-((y+44)/18)**4)*smooth((abs(x)-21)/12)
        theta = math.atan2(y+46, abs(x)-(29+smooth(z/60)*11))
        furrow = math.sin(theta*4+.35*rel.x+z*.023)
        offset = ((.91*mantle+.30)*shelf + (.31+.32*mantle)*drift + .61*wrist*furrow)*smooth(z/5)
        # Closed sensory furrows, carved as smoothly tapered depressions. No
        # tunnels, pasted eye balls or ring-shaped 'mouth' in the wedge.
        if args.layered_mantle:
            if y < -56 and abs(x) < 14 and 38 < z < 55:
                offset -= 4.3*broad_sensory_folds(x, z)*smooth((-y-56)/5)*smooth((-normal.y+.15)/.69)
            # Skin drawn tight over the radial cable; the head and digits remain unbanded.
            wrist_path = y+39+.37*(50-z)
            offset += 1.9*math.exp(-((wrist_path-5)/4)**2-((z-48)/23)**4)*smooth((abs(x)-32)/9)
        elif rails is None and y < -58 and abs(x) < 12 and 34 < z < 47:
            face = smooth((-y-58)/7)
            s = abs(x+1.5)
            notch = math.exp(-((s-4.9)/2.9)**4-((z-39.5-(s-4.9)*.6)/.73)**2)
            secondary = math.exp(-((s-6.8)/2.8)**4-((z-43+(s-6.8)*.2)/.83)**2)
            offset -= face*(1.28*notch+.79*secondary)
        if rails is not None:
            offset += cut_offset(p, normal, rails)
            if y < -59 and abs(x) < 12 and 38 < z < 52:
                offset -= 2.8*pit_mask(x, y, z)*smooth((-normal.y-.16)/.55)
        vertex.co += normal*offset
        if vertex.co.z < .22:
            vertex.co.z = 0
    high.data.update()
    # Repair intersecting displacement in deep clefts before baking. Baking
    # never uses projection from a different surface.
    union(high, .61 if args.tall_mantle else .42)
    if args.tall_mantle:
        normals = [v.normal.copy() for v in high.data.vertices]
        for vertex, normal in zip(high.data.vertices, normals):
            vertex.co -= normal*(.74*smooth((vertex.co.z-10)/15))
    mod = high.modifiers.new("relax displacement sampling", "SMOOTH")
    mod.factor, mod.iterations = (.38, 2) if rails else (.49, 3)
    apply(high, mod)
    high.data.calc_loop_triangles()
    # Bound actual LOD0 geometry. This split is deliberately outside runtime.
    mod = high.modifiers.new("triangular silhouette budget", "DECIMATE")
    mod.ratio = min(1., 15350/len(high.data.loop_triangles))
    apply(high, mod)
    bm = bmesh.new()
    bm.from_mesh(high.data)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    # A disconnected keratin chip is invalid, even if occluded in one view.
    unseen = set(bm.verts)
    islands = []
    while unseen:
        stack = [unseen.pop()]
        island = set(stack)
        while stack:
            v = stack.pop()
            for e in v.link_edges:
                other = e.other_vert(v)
                if other in unseen:
                    unseen.remove(other)
                    island.add(other)
                    stack.append(other)
        islands.append(island)
    keeper = max(islands, key=len)
    scraps = [v for island in islands if island is not keeper for v in island]
    if len(scraps) > 50:
        raise RuntimeError(f"Detached anatomy: {[len(i) for i in islands]}")
    if scraps:
        bmesh.ops.delete(bm, geom=scraps, context="VERTS")
    for v in bm.verts:
        if v.co.z < .045:
            v.co.z = 0
    assert all(e.is_manifold for e in bm.edges), "Nonmanifold sculpt"
    assert all(f.calc_area() > 1e-9 for f in bm.faces), "Degenerate sculpt triangle"
    euler = len(bm.verts)-len(bm.edges)+len(bm.faces)
    if args.directional_cuts or ((args.tall_mantle or args.layered_mantle) and not args.sculpt_only):
        assert euler == 2, f"Cut skin formed an unintended tunnel (Euler {euler})"
    print("SURFACE_EULER", euler, flush=True)
    bm.to_mesh(high.data)
    bm.free()
    assert not high.data.validate(), "Mesh needed repair"
    for face in high.data.polygons:
        face.use_smooth = True
    return high


def bind(obj, rig):
    groups = {bone.name: obj.vertex_groups.new(name=bone.name) for bone in rig.data.bones}
    for vertex in obj.data.vertices:
        x, y, z = vertex.co
        side, front = ("L" if x < 0 else "R"), ("F" if y < 0 else "R")
        foot = front+side
        w = {"body": 1.}
        if y < -48 and abs(x) < 19 and z < 60:
            h = smooth((-y-48)/13)*(1-smooth((z-48)/13))*(1-smooth((abs(x)-10)/9))
            # Four legacy trunk controls remain in the skeleton, but a trunk
            # is intentionally absent. Only the proximal control drives the
            # underside of the short head, in addition to head/body weighting.
            tip = h*.16*smooth((-y-58)/9)*(1-smooth((z-36)/5))
            w = {"body": 1-h, "head": h-tip, "trunk_0": tip}
        elif y > 61 and abs(x) < 11:
            t = smooth((y-61)/16)
            j = smooth((y-79)/13)
            w = {"body": 1-t, "tail_01": t*(1-j), "tail_02": t*j}
        limb = smooth((abs(x)-14)/8)*(1-smooth((abs(abs(y)-42)-13)/12))
        if limb > 0 and z < 55:
            # The pad owns the FLAT print. Body/head mix blends *continuously*
            # into the shoulder, rather than abruptly changing skin families.
            p = 1-smooth((z-3.6)/6.9)
            l = 1-smooth((z-11.7)/11.7)
            u = 1-smooth((z-25.5)/(28 if front == "F" else 23))
            clean = limb*(p+(1-p)*l+(1-p)*(1-l)*u)
            w = {name: val*(1-clean) for name, val in w.items()}
            w.update({f"pad_{foot}": p*limb,
                      f"lower_{foot}": (1-p)*l*limb,
                      f"upper_{foot}": (1-p)*(1-l)*u*limb})
        if args.tall_mantle:
            w = tall_wanderer_anatomy.weights(x, y, z, smooth)
        weights = {name: val for name, val in w.items() if val > .00001}
        weights = dict(sorted(weights.items(), key=lambda item: item[1], reverse=True)[:4])
        for name, val in weights.items():
            groups[name].add([vertex.index], val/sum(weights.values()), "REPLACE")
    armature = obj.modifiers.new("existing wanderer skeleton", "ARMATURE")
    armature.object = rig
    obj.parent = rig


def dry_skin(obj):
    mat = bpy.data.materials.new("Riven mantle | dry fissured hide")
    mat.use_nodes = True
    mat.use_backface_culling = True
    obj.data.materials.append(mat)
    ns, ls = mat.node_tree.nodes, mat.node_tree.links
    bsdf = ns.get("Principled BSDF")

    def setval(value, node, slot):
        if isinstance(value, bpy.types.NodeSocket):
            ls.new(value, node.inputs[slot])
        else:
            node.inputs[slot].default_value = value

    def mathnode(op, a, b):
        node = ns.new("ShaderNodeMath")
        node.operation = op
        setval(a, node, 0)
        setval(b, node, 1)
        return node.outputs[0]

    def vector(op, a, b):
        node = ns.new("ShaderNodeVectorMath")
        node.operation = op
        setval(a, node, 0)
        setval(b, node, 1)
        return node.outputs[0]

    def field(p, scale, detail=2):
        node = ns.new("ShaderNodeTexNoise")
        setval(p, node, "Vector")
        setval(scale, node, "Scale")
        setval(detail, node, "Detail")
        setval(.73, node, "Roughness")
        return node.outputs["Fac"], node.outputs["Color"]

    def ramp(val, stops):
        node = ns.new("ShaderNodeValToRGB")
        ls.new(val, node.inputs[0])
        for i, (position, colour) in enumerate(stops):
            el = node.color_ramp.elements[i] if i < 2 else node.color_ramp.elements.new(position)
            el.position, el.color = position, (*colour, 1)
        return node.outputs[0]

    # Actual metre-space (not normalized XYZ); directional creases and grain
    # change direction with warped position and never use UVs as noise inputs.
    p = ns.new("ShaderNodeTexCoord").outputs["Object"]
    z = ns.new("ShaderNodeSeparateXYZ")
    setval(p, z, 0)
    dorsal = mathnode("MULTIPLY", z.outputs["Z"], .0013 if args.tall_mantle else .00195)
    broad, warp = field(p, .075, 3)
    hue, _ = field(p, .038, 2)
    fibred = vector("ADD", vector("MULTIPLY", p, (.81, 1.92, .12) if args.tall_mantle else (.76, 1.44, .19)),
                    vector("MULTIPLY", warp, (2.5, 3.2, 1.1)))
    ridged, _ = field(fibred, .42 if args.directional_cuts else .63, 3)
    pebbled, _ = field(p, .81 if args.directional_cuts else .87, 2)
    grain, _ = field(p, 3.8, 2)
    pc = vector("ADD", p, vector("MULTIPLY", warp, (6.2, 8.3, 4.8)))
    cracked = ns.new("ShaderNodeTexVoronoi")
    cracked.feature = "DISTANCE_TO_EDGE"
    setval(vector("MULTIPLY", pc, (.58, 1.13, .60)), cracked, "Vector")
    setval(.77, cracked, "Scale")
    gap = mathnode("MINIMUM", mathnode("MULTIPLY", cracked.outputs["Distance"], 15.5), 1.)
    pigment = mathnode("ADD", mathnode("ADD", mathnode("MULTIPLY", broad, .67), dorsal),
                       mathnode("ADD", mathnode("MULTIPLY", hue, .36), mathnode("MULTIPLY", ridged, .11)))
    color = ramp(pigment, [
        (.27, (.021, .014, .013)), (.42, (.040, .029, .025)),
        (.55, (.086, .066, .052)), (.71, (.158, .132, .105)), (.89, (.233, .211, .178)),
    ])
    if args.tall_mantle or args.layered_mantle:
        # Tinted capillary streaks are deliberately finer than the sculpted
        # load folds. Dark sensory cuts are painted in the actual mesh frame.
        color = ramp(pigment, [
            (.27, (.024, .018, .016)), (.45, (.052, .043, .032)),
            (.59, (.098, .090, .072)), (.73, (.169, .158, .13)), (.89, (.267, .239, .194)),
        ] if args.tall_mantle else [
            (.27, (.026, .015, .014)), (.42, (.049, .029, .024)),
            (.55, (.096, .064, .045)), (.71, (.188, .141, .103)), (.89, (.273, .220, .170)),
        ])
        mask = obj.data.attributes.new(name="SensoryFold", type="FLOAT", domain="POINT")
        for vert in obj.data.vertices:
            x, y, z = vert.co
            mask.data[vert.index].value = (
                tall_wanderer_anatomy.sensory_recess(x, z)*smooth((-y-43)/7) if args.tall_mantle else
                broad_sensory_folds(x, z)*smooth((-y-56)/5)
            )
        cavities = ns.new("ShaderNodeAttribute")
        cavities.attribute_name = mask.name
        stripe = mathnode("SUBTRACT", 1., mathnode("ADD", mathnode("MULTIPLY", ridged, .15),
                                                mathnode("MULTIPLY", cavities.outputs["Fac"], .82)))
        tint = ns.new("ShaderNodeMixRGB")
        tint.blend_type = "MULTIPLY"
        setval(1., tint, 0)
        setval(color, tint, 1)
        setval(stripe, tint, 2)
        color = tint.outputs[0]
    if args.directional_cuts:
        # Pigment follows the geometrical recess. Avoid emissive "eyes".
        front = ns.new("ShaderNodeVectorMath")
        front.operation = "DISTANCE"
        setval(vector("MULTIPLY", p, (.093, .115, .21)), front, 0)
        setval((-.082, -7.50, 9.45), front, 1)
        recess = mathnode("MAXIMUM", 0., mathnode("SUBTRACT", 1.22, front.outputs["Value"]))
        tint = ns.new("ShaderNodeMixRGB")
        tint.blend_type = "MULTIPLY"
        setval(mathnode("MULTIPLY", .34, recess), tint, 0)
        setval(color, tint, 1)
        setval((.29, .21, .17, 1.), tint, 2)
        color = tint.outputs[0]
    fine_hide = args.tall_mantle or args.layered_mantle
    height = mathnode("ADD", mathnode("MULTIPLY", gap, .006 if fine_hide else .017),
                      mathnode("ADD", mathnode("MULTIPLY", ridged, .65),
                               mathnode("ADD", mathnode("MULTIPLY", pebbled, .11 if fine_hide else .32),
                                        mathnode("MULTIPLY", grain, .08))))
    bump = ns.new("ShaderNodeBump")
    setval(height, bump, "Height")
    setval(.85, bump, "Strength")
    setval(.78 if fine_hide else 1.54 if args.directional_cuts else 1.32, bump, "Distance")
    setval(bump.outputs[0], bsdf, "Normal")
    rough = mathnode("ADD", .73, mathnode("MULTIPLY", ridged, .22))
    setval(color, bsdf, "Base Color")
    setval(.865 if compact_maps else rough, bsdf, "Roughness")
    return mat, color, rough


def unwrap(obj):
    # Place the seams on the lower throat, underside of the mantle and
    # inner feet. Smart projection had split a few visible, very narrow
    # shoulder triangles into charts smaller than a texel.
    mesh = obj.data
    chart_by_edge = {}
    for face in mesh.polygons:
        x, y, z = face.center
        if args.tall_mantle:
            if z < 55 and abs(x) > 8 and y < 50:
                name = ("left" if x < 0 else "right")+(" fore" if y < 0 else " hind")
                opening = "sole" if z < 1.4 else "inner" if abs(x) < 17 and abs(y) < 34 else "outer"
            else:
                name = "tail" if y > 55 else "head" if y < -47 and z < 112 else "torso"
                opening = "top" if z > 112-y*.32 else "left" if x < -4 else "right" if x > 4 else "ventral"
        elif z < 34 and abs(x) > 15:
            name = ("left" if x < 0 else "right")+(" fore" if y < 0 else " hind")
            cy = -42 if y < 0 else 42
            if z < 1.55:
                opening = "sole"
            else:
                # Longitudinal seam on the inner side, away from the camera.
                opening = "inner" if abs(x) < 30 and y > cy-6 else "outer"
        else:
            if y > 65:
                name, zc = "tail", 39
            elif y < -49 and abs(x) < 17 and z < 51:
                name, zc = "head", 38
            else:
                name = "mantle"
                zc = 48 + max(-14., min(15., -y*.38))
            if compact_maps:
                # Split the broad mantle apex away from its visible side
                # panels. Equalize island density after solving the angles.
                opening = ("rear" if y > 0 else "dorsal") if z > zc+18 else (
                    ("right" if x >= 0 else "left") if z > zc-7 else "ventral")
            else:
                opening = "ventral" if x < 0 and z < zc else "main"
        for edge in face.edge_keys:
            chart_by_edge.setdefault(edge, set()).add((name, opening))
    for edge in mesh.edges:
        edge.use_seam = len(chart_by_edge[edge.key]) > 1
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", margin_method="FRACTION", margin=.007)
    if args.directional_cuts or args.layered_mantle:
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.average_islands_scale(scale_uv=True, shear=False)
        bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=.005)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(obj, mat, color, rough):
    scene = bpy.context.scene
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    unwrap(obj)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.render.threads_mode = "FIXED"
    scene.render.threads = min(8, scene.render.threads)
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin_type = "EXTEND"
    scene.render.bake.margin = args.resolution//128
    ns, ls = mat.node_tree.nodes, mat.node_tree.links
    bsdf = ns.get("Principled BSDF")
    output = ns.get("Material Output")
    emission = ns.new("ShaderNodeEmission")
    tex = {}
    maps = [("color", "EMIT", color, "sRGB"), ("normal", "NORMAL", None, "Non-Color")]
    if not compact_maps:
        maps.insert(1, ("roughness", "EMIT", rough, "Non-Color"))
    for channel, kind, socket, space in maps:
        size = min(512, args.resolution) if compact_maps and channel == "color" else args.resolution
        image = bpy.data.images.new(f"Riven mantle {channel}", size, size, alpha=False)
        image.colorspace_settings.name = space
        node = ns.new("ShaderNodeTexImage")
        node.image = image
        for n in ns:
            n.select = False
        node.select = True
        ns.active = node
        if socket:
            ls.new(socket, emission.inputs["Color"])
            ls.new(emission.outputs[0], output.inputs["Surface"])
        else:
            ls.new(bsdf.outputs[0], output.inputs["Surface"])
        print("MAP", channel, flush=True)
        bpy.ops.object.bake(type=kind)
        image.file_format = "PNG"
        image.filepath_raw = str(OUT / f"riven-{channel}.png")
        image.save()
        image.pack()
        tex[channel] = node
    ls.new(bsdf.outputs[0], output.inputs["Surface"])
    ls.new(tex["color"].outputs["Color"], bsdf.inputs["Base Color"])
    if "roughness" in tex:
        ls.new(tex["roughness"].outputs["Color"], bsdf.inputs["Roughness"])
    normal = ns.new("ShaderNodeNormalMap")
    ls.new(tex["normal"].outputs["Color"], normal.inputs["Color"])
    ls.new(normal.outputs[0], bsdf.inputs["Normal"])


rig_file = "wanderer-tall-tusked.blend" if args.tall_mantle else "wanderer-broad-backed.blend"
bpy.ops.wm.open_mainfile(filepath=str(ROOT / "art-source/creature-release" / rig_file))
rig = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
action = rig.animation_data.action
assert action.name == "wander"
rest = {b.name: (b.parent.name if b.parent else None, b.matrix_local.copy()) for b in rig.data.bones}
for obj in list(bpy.data.objects):
    if obj != rig:
        bpy.data.objects.remove(obj, do_unlink=True)
rig.animation_data.action = None
for bone in rig.pose.bones:
    bone.matrix_basis.identity()
bpy.context.view_layer.update()
skin = merge_sculpt(tall_wanderer_anatomy.forms(loft) if args.tall_mantle else anatomy())
mat, color, rough = dry_skin(skin)
if not args.sculpt_only:
    bake(skin, mat, color, rough)
bind(skin, rig)
for bone in rig.data.bones:
    assert rest[bone.name] == (bone.parent.name if bone.parent else None, bone.matrix_local)
rig.animation_data.action = action
rig["provenance"] = "NewDawn original Riven Mantle sculpt, atlas and reference-directed study. No downloaded art."
rig["art_status"] = "Unapproved scratch study, not installed"
scene = bpy.context.scene
scene.frame_set(0)
bpy.ops.object.select_all(action="DESELECT")
skin.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / f"{stem}.blend"), compress=True)
if not args.sculpt_only:
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{stem}.glb"), export_format="GLB",
        use_selection=True, export_animation_mode="ACTIONS", export_force_sampling=True,
        export_frame_step=3, export_yup=True, export_tangents=True, export_def_bones=False,
        export_cameras=False, export_lights=False)
skin.data.calc_loop_triangles()
print("RIVEN_MANTLE", json.dumps({
    "vertices": len(skin.data.vertices), "triangles": len(skin.data.loop_triangles),
    "joints": len(rig.data.bones), "action": action.name, "frameRange": list(action.frame_range),
    "fps": scene.render.fps,
    "boundsBlenderMetres": [[min(v.co[i] for v in skin.data.vertices) for i in range(3)],
                             [max(v.co[i] for v in skin.data.vertices) for i in range(3)]],
}), flush=True)
