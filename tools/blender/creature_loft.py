"""Smooth closed anatomical sections shared by the original creature sculpts."""
import math

import bpy
from mathutils import Vector


def interpolate(values, index):
    i = min(int(index), len(values)-2)
    t = index-i
    a, b, c, d = [values[max(0, min(len(values)-1, k))] for k in (i-1, i, i+1, i+2)]
    return b + .5*t*(c-a + t*(2*a-5*b+4*c-d + t*(-a+3*b-3*c+d)))


def loft(name, controls, axis=(1, 0, 0), detail=0., rings=52, sides=36, exponent=1.,
         forward=None, lower_taper=0., relief=None):
    path = [Vector(row[:3]) for row in controls]
    radii = [Vector(row[3:]) for row in controls]
    verts, faces = [], []
    for j in range(rings):
        q = j/(rings-1)*(len(path)-1)
        p = interpolate(path, q)
        direction = Vector(forward) if forward else (
            interpolate(path, min(len(path)-1, q+.01)) - interpolate(path, max(0, q-.01))).normalized()
        across = Vector(axis)
        across = (across-across.dot(direction)*direction).normalized()
        up = direction.cross(across)
        r, s = interpolate(radii, q)
        for i in range(sides):
            theta = math.tau*i/sides
            u, v = math.cos(theta), math.sin(theta)
            if exponent != 1.:
                u, v = math.copysign(abs(u)**exponent, u), math.copysign(abs(v)**exponent, v)
            sculpt = 1+detail*(.54*math.cos(theta*3-.44*q) +
                               .31*math.sin(theta*5+.81*q) + .15*math.cos(theta*7-1.21*q))
            span = across*(r*u*sculpt*(1+min(0., v)*lower_taper))+up*(s*v*sculpt)
            point = p+span
            if relief:
                point += span.normalized()*relief(point)
            verts.append(point)
    for j in range(rings-1):
        for i in range(sides):
            a, b = j*sides+i, j*sides+(i+1) % sides
            faces.append((a, b, b+sides, a+sides))
    faces.extend([tuple(reversed(range(sides))), tuple(range((rings-1)*sides, rings*sides))])
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return obj
