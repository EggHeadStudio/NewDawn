"""Metre-space forms for the tall wanderer, drawn around its existing contact rig."""
import math

from mathutils import Vector


def forms(loft):
    def section(name, rows, across=(1, 0, 0), detail=.11, exponent=1., relief=None):
        return loft(name, rows, axis=across, detail=detail, exponent=exponent, rings=104, sides=70, relief=relief)

    parts = [
        section("high thorax tapering into a narrow pelvis", [
            (-1, -53, 113, 2, 2), (-2, -45, 113, 16, 16),
            (0, -32, 110, 25, 25), (1, -14, 106, 28, 26),
            (2.5, 3, 96, 25, 24), (1, 22, 85, 16, 20),
            (-1, 34, 77, 20, 16), (-1, 49, 76, 11, 11), (0, 56, 76, 2.6, 3.4),
        ], detail=.08, exponent=.8, relief=mantle_folds),
        section("buried sensory keel", [
            (-2, -28, 114, 16, 15), (-1.8, -40, 111, 16, 12),
            (-2.7, -49, 110, 13, 10.2), (-.6, -52, 109, 11.2, 8.8),
            (.7, -53, 106, 8.8, 7.2), (2.2, -51.8, 102, 6.1, 4.4),
        ], detail=.085, exponent=.6),
        section("tapered counterweight", [
            (0, 43, 79, 10, 8), (0, 53, 74, 6, 6.4),
            (-4, 64, 64, 4.5, 4.1), (-7, 71, 51, 3.25, 2.7),
            (-7, 76, 40, 1.58, 1.36), (-5.7, 78, 36, .52, .64),
        ]),
    ]
    for side in (-1, 1):
        def limb(name, rows, across=(1, 0, 0), detail=.13, exponent=1.):
            return section(name, [(side*x, y, z, u, v) for x, y, z, u, v in rows], across, detail, exponent)

        for name, rows in [
            ("pectoral line through loaded forelimb", [
                (11, -15, 111, 8.5, 7.5), (23, -22, 92, 10.8, 11.5), (23, -27, 73, 9, 9.5),
                (18, -30, 56, 6.2, 7.3), (18.6, -32.4, 44, 4.5, 5.7), (18, -37.55, 28, 4.3, 5.6),
                (17, -35.7, 21, 3.3, 3.45), (16.4, -31.9, 9.5, 2.8, 3.5), (18, -30, 3.1, 3.6, 3.9),
            ]),
            ("pelvic crest through flexed hock", [
                (8, 27, 86, 10, 10.2), (27, 31, 76, 10.8, 10.5), (26, 35, 63, 7.6, 9.95),
                (18, 30, 56, 6.4, 7), (16, 25.5, 42, 4.3, 5.7), (18, 22.45, 28, 4.4, 4.85),
                (19.4, 25, 20, 2.9, 3.35), (19.7, 30.8, 8.9, 2.75, 2.5), (18, 30, 2.8, 3.4, 3.5),
            ]),
        ]:
            parts.append(limb(name, rows))
        for y, span in [(-30, 1.), (30, .94)]:
            parts.append(limb("flat lateral load pad", [
                (18, y+4.3, 2, 3.2, 1.7), (18, y+.2, 2.55, 5.3*span, 3.0),
                (18, y-3.6, 2, 4.8*span, 2.25), (17.8, y-5.1, 1.3, 2.5, 1.38),
            ]))
            for finger, length in [(-1, 5.6), (1, 4.2)]:
                x = 18+finger*2.3*span
                parts.append(limb("split bearing toe", [
                    (x, y-2.2, 2.4, 2.55, 2.15), (x+finger*1.25, y-length, 1.6, 1.46, 1.72),
                    (x+finger*1.8, y-length-.8, 1.16, .59, .77),
                ]))
    return parts


def mantle_folds(p):
    x, y, z = p
    along = y+.49*(z-101)+.18*abs(x)+1.85*math.sin(x*.19)+x*.06
    height = max(0., min(1., (z-76)/34.))
    # Three load paths, with a trailing cleft cut into each shaped ridge.
    return height*sum(scale*(math.exp(-((along-at)/width)**2)
                            -.58*math.exp(-((along-at-4.1)/(width*.48))**2))
                      for at, width, scale in [(-28, 6.2, 10), (-9, 4.8, 11.5), (12.5, 6.5, 7.8)])


def sensory_recess(x, z):
    mid = 110+.42*x+1.8*math.cos(x*.29)
    slot = math.exp(-((x-.9)/9)**4-((z-mid)/2.3)**2)
    gills = sum(math.exp(-((x-center)/2.2)**4-((z-(104+center*.36))/.75)**2)
                for center in (-8, -3, 3.5, 8.5))
    return min(1., slot+.44*gills)


def relief(p, normal, smooth, noise):
    x, y, z = p
    rel = noise.noise_vector(p*.043+Vector((13, 9, 51)), noise_basis="PERLIN_ORIGINAL")
    q = Vector((x*.28, (y+z*.26)*.28, (z-y*.74)*.098))+rel*.62
    fiber = noise.fractal(q, .72, 2.17, 2, noise_basis="PERLIN_ORIGINAL")
    small = noise.noise(p*.39+rel*.71, noise_basis="PERLIN_ORIGINAL")
    offset = (.8*fiber+.17*small)*smooth(z/8)
    if y < -44 and abs(x) < 15 and 95 < z < 120:
        offset -= 7.2*sensory_recess(x, z)*smooth((-y-44)/5)*smooth((-normal.y+.1)/.6)
    tendon = math.exp(-((z-54)/22)**4-((y+29)/12)**4)
    offset += 1.1*tendon*smooth((abs(x)-20)/4)*abs(normal.x)
    return offset


def weights(x, y, z, smooth):
    if y > 47:
        tail = smooth((y-47)/15)*(1-smooth((abs(x)-6)/8))
        distal = smooth((y-61)/14)
        return {"body": 1-tail, "tail_01": tail*(1-distal), "tail_02": tail*distal}
    side = "L" if x < 0 else "R"
    front = y < 0
    foot = ("F" if front else "R")+side
    limb = (1-smooth((abs(abs(x)-18)-8)/9))*(1-smooth((abs(y-(-30 if front else 30))-12)/13))
    leg = (1-smooth((z-50)/35))*limb
    foot_weight = 1-smooth((z-4.2)/7.2)
    shin = 1-smooth((z-22.5)/12)
    head = smooth((-y-40)/15)*(1-smooth((z-112)/10))*(1-smooth((abs(x)-7)/10))
    tilt = .16*head*smooth((-y-47)/9)
    return {
        "body": (1-leg)*(1-head), "head": (1-leg)*(head-tilt), "trunk_0": (1-leg)*tilt,
        "pad_"+foot: leg*foot_weight, "lower_"+foot: leg*(1-foot_weight)*shin,
        "upper_"+foot: leg*(1-foot_weight)*(1-shin),
    }
