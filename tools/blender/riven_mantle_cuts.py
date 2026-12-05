"""Directional relief cut into one broad-backed wanderer skin.

Each rail is projected onto the uncut sculpt and then displaces that same
surface. No floating shoulder geometry, uniform rings, or sampled references.
X/Y/Z controls and groove dimensions are Blender-local metres.
"""
from math import exp

from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree


def smooth(t):
    t = max(0., min(1., t))
    return t*t*(3.-2.*t)


def interpolated(points, q):
    i = min(int(q), len(points)-2)
    t = q-i
    a, b, c, d = [points[max(0, min(len(points)-1, j))] for j in (i-1, i, i+1, i+2)]
    return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(-a+3*b-3*c+d)))


def project_rails(obj):
    mesh = obj.data
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices for p in mesh.polygons])
    # Controls: horizontal coordinate in the ray plane, height, groove depth,
    # half-width. Two axes trace separate continuations, not rings.
    left = [
        ("front", [(1, 88, 0, 1.9), (14, 85, 2.85, 2.8), (26, 78, 3.6, 2.7),
                   (36, 66, 3.25, 2.1), (39, 52, 2.6, 1.65), (35, 40, 1.8, 1.2),
                   (32, 24, .95, .85), (31, 15, 0, .68)]),
        ("front", [(10, 78, 0, 1.6), (21, 72, 1.5, 1.45), (28, 63, 2.3, 1.75),
                   (31, 55, 2.0, 1.25), (30, 47, 0, .8)]),
        ("side", [(-20, 88, 0, 1.6), (-15, 81, 3.3, 2.4), (-13, 72, 4.2, 2.45),
                  (-16, 63, 3.3, 1.9), (-25, 56, 2.8, 1.7), (-34, 46, 1.85, 1.35),
                  (-41, 34, 1.28, 1.05), (-46, 23, 0, .8)]),
        ("side", [(-3, 79, 0, 1.1), (1, 72, 1.65, 1.5), (5, 61, 2.8, 1.9),
                  (3, 52, 2.4, 1.6), (-3, 45, 1.3, 1.1), (-12, 41, 0, .8)]),
    ]
    right = [
        ("front", [(6, 88, 0, 1.8), (17, 84, 2.8, 2.15), (28, 77, 4.45, 2.7),
                   (37, 67, 3.8, 2.15), (41, 55, 2.75, 1.95), (36, 38, 2.2, 1.3),
                   (32, 26, .9, .95), (31, 16, 0, .66)]),
        ("front", [(17, 77, 0, 1.2), (25, 70, 1.7, 1.4), (30, 60, 2.1, 1.65),
                   (29, 49, 1.35, 1.15), (27, 43, 0, .75)]),
        ("side", [(-28, 91, 0, 1.3), (-26, 84, 2.0, 1.85), (-18, 77, 3.55, 2.6),
                  (-14, 67, 4.25, 2.4), (-18, 57, 3.05, 1.65), (-29, 48, 1.7, 1.4),
                  (-36, 40, 1.35, 1.05), (-44, 25, 0, .75)]),
        ("side", [(-2, 78, 0, 1.2), (2, 68, 2.65, 2.0), (6, 62, 2.65, 1.85),
                  (6, 55, 2.0, 1.65), (0, 47, 1.6, 1.2), (-7, 43, 0, .82)]),
    ]
    rails = []
    for side, definitions in [(-1, left), (1, right)]:
        for chart, knots in definitions:
            direction = Vector((0, 1, 0) if chart == "front" else (-side, 0, 0))
            guide = [Vector(row) for row in knots]
            projected = []
            n = 160
            for j in range(n):
                u, z, depth, width = interpolated(guide, j/(n-1)*(len(guide)-1))
                origin = (side*u, -100, z) if chart == "front" else (side*75, u, z)
                p, normal, _, _ = tree.ray_cast(Vector(origin), direction, 85)
                if p is not None and normal.dot(direction) < -.16:
                    projected.append((p, normal, max(0., depth), width, j))
            if len(projected) < 20:
                raise ValueError(f"{side} {chart} incision did not hit the skin")
            samples = []
            for k, (p, normal, depth, width, j) in enumerate(projected):
                a = projected[max(0, k-2)]
                b = projected[min(len(projected)-1, k+2)]
                # A grazing ray can jump from the shoulder to the thorax.
                # Fade at the gap, never score a line between disconnected hits.
                if (p-a[0]).length > 3.5 or (p-b[0]).length > 3.5:
                    continue
                axis = (b[0]-a[0]).normalized()
                transverse = normal.cross(axis).normalized()*side
                depth *= smooth(k/14)*smooth((len(projected)-1-k)/14)
                samples.append((p, normal, transverse, depth, width, j))
            kd = KDTree(len(samples))
            for i, (p, *_rest) in enumerate(samples):
                kd.insert(p, i)
            kd.balance()
            rails.append((kd, samples))
            print("RIVEN_RAIL", side, chart, len(samples), flush=True)
    return rails


def cut_offset(p, normal, rails):
    if p.z < 15 or p.y > 12:
        return 0.
    relief = 0.
    for kd, samples in rails:
        _, i, distance = kd.find(p)
        if distance > 8:
            continue
        centre, axis, across, depth, width, _ = samples[i]
        facing = smooth((normal.dot(axis)-.12)/.58)
        delta = p-centre
        u = delta.dot(across)/width
        # A scarp with a steep lee wall and broad strain relief; the offset
        # positive lip is small relative to the incision and locally tapered.
        g = exp(-(u/(.82 if u > 0 else 1.12))**2)
        lip = exp(-((u-1.27)/.85)**2)
        relief += (lip*.32-g)*depth*facing*(1-smooth((distance-2*width)/max(1.1, width)))
    return max(-5.25, min(1.65, relief))


def pit_mask(x, y, z):
    """Oblique paired depressions in the inset sensory wedge, not painted eyes."""
    a = abs(x+.85)
    front = smooth((-y-59.)/5.8)
    outer = exp(-((a-4.6)/2.8)**4-((z-(45.0+(a-4.)*.69))/1.22)**2)
    inner = exp(-((x+1.8)/2.8)**4-((z-(42.1-x*.20))/1.04)**2)
    return front*(.95*outer+.54*inner)
