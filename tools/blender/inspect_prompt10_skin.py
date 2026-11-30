"""Inspect watertight topology, pose deformation, and strike displacement.

blender -b art-source/prompt10-alien-refined-v3.blend \
  --python tools/blender/inspect_prompt10_skin.py
"""
import math
import bpy
import bmesh

rig = bpy.data.objects["Alien_Rig"]
body = bpy.data.objects["Alien_Skin"]
bm = bmesh.new()
bm.from_mesh(body.data)
boundary = sum(1 for edge in bm.edges if not edge.is_manifold)
print("SKIN_NONMANIFOLD_EDGES", boundary)
for edge in [e for e in bm.edges if not e.is_manifold][:8]:
    print("  NONMANIFOLD", len(edge.link_faces),
          tuple(round(c, 4) for c in edge.verts[0].co),
          tuple(round(c, 4) for c in edge.verts[1].co))
bm.free()

def points(frame):
    bpy.context.scene.frame_set(frame)
    obj = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = obj.to_mesh()
    vertices = [obj.matrix_world @ v.co for v in mesh.vertices]
    obj.to_mesh_clear()
    return vertices

faces = [tuple(p.vertices) for p in body.data.polygons]
edges = [tuple(edge.vertices) for edge in body.data.edges]
def area(vertices, face):
    v = [vertices[i] for i in face]
    return sum((v[i] - v[0]).cross(v[i+1] - v[0]).length * .5
               for i in range(1, len(v) - 1))

for name, last in (("idle", 73), ("walk", 49), ("run", 25), ("attack", 32)):
    rig.animation_data.action = bpy.data.actions[name]
    base = points(1)
    base_areas = [area(base, face) for face in faces]
    base_edges = [(base[a]-base[b]).length for a, b in edges]
    bad_max = 0
    stretch_max, over_three_max = 0, 0
    for frame in range(1, last + 1):
        current = points(frame)
        bad = sum(1 for face, old in zip(faces, base_areas)
                  if old > 1e-8 and area(current, face) < old * .05)
        bad_max = max(bad_max, bad)
        stretches = [(current[a]-current[b]).length / old
                     for (a, b), old in zip(edges, base_edges) if old > .005]
        stretch_max = max(stretch_max, max(stretches, default=0))
        over_three_max = max(over_three_max, sum(value > 3 for value in stretches))
    print("SKIN_COMPRESSED_FACES", name, bad_max, "of", len(faces))
    print("SKIN_STRETCH_EDGES", name, "max", round(stretch_max, 2),
          "over_3x_peak", over_three_max)

rig.animation_data.action = bpy.data.actions["attack"]
for frame in (1, 8, 13, 20, 32):
    bpy.context.scene.frame_set(frame)
    wrist = rig.matrix_world @ rig.pose.bones["hand.R"].head
    fingertip = rig.matrix_world @ rig.pose.bones["hand.R"].tail
    print("STRIKE", frame, "wrist", tuple(round(c, 3) for c in wrist),
          "hand_end", tuple(round(c, 3) for c in fingertip))
print("NOTE: manifold topology and area are necessary but not sufficient for visual skin quality.")

rig.animation_data.action = bpy.data.actions["attack"]
base, peak = points(1), points(13)
ranked = []
for edge in body.data.edges:
    a, b = edge.vertices
    before = (base[a]-base[b]).length
    if before > .003:
        ratio = (peak[a]-peak[b]).length / before
        ranked.append((ratio, a, b))
for ratio, a, b in sorted(ranked, reverse=True)[:5]:
    print("ATTACK_EDGE_STRETCH", round(ratio, 2), "edge", a, b)
    for i in (a, b):
        v = body.data.vertices[i]
        weights = sorted(((body.vertex_groups[g.group].name, round(g.weight, 2)) for g in v.groups),
                         key=lambda item: -item[1])
        print("  VERTEX", i, tuple(round(c, 3) for c in base[i]), weights)
