"""Scree stalker: original NewDawn low hunter. Scratch only (Blender 4.3).

blender --factory-startup -b -t 4 --python-exit-code 1 --python \
 tools/blender/author_scree_stalker.py -- --repo "$PWD" --out /absolute/empty-directory --correct --finish

Uses the Riven Mantle loft -> anatomical voxel union -> relax -> bounded
decimation and same-surface PBR bake recipe. No reference image sampled.
The neutral anatomy is modeled in the four-contact position, then inverse
skinned into the donor's unchanged bind pose. Original actions live in the
editable source; named live actions use their timings and digit articulation.
"""
import argparse
import json
import math as m
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector as V, noise

p = argparse.ArgumentParser()
p.add_argument("--repo", type=Path, required=True)
p.add_argument("--out", type=Path, required=True)
p.add_argument("--finish", action="store_true")
p.add_argument("--correct", action="store_true")
args = p.parse_args(sys.argv[sys.argv.index("--")+1:])
ROOT, OUT = args.repo.resolve(), args.out.resolve()
assert ROOT != OUT and ROOT not in OUT.parents
OUT.mkdir(parents=True, exist_ok=True)
assert not any(OUT.iterdir()), "Use an empty output directory"

bpy.ops.wm.open_mainfile(filepath=str(ROOT/"art-source/creature-release/reclaimed-stalker.blend"))
scene = bpy.context.scene
rig = bpy.data.objects["Alien_Rig"]
donors = {t.name: t.strips[0].action for t in rig.animation_data.nla_tracks}
domains = {name: tuple(round(f) for f in a.frame_range) for name, a in donors.items()}
BASE = {b.name: b.matrix_local.copy() for b in rig.data.bones}
PARENT = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}
INV = {name: matrix.inverted() for name, matrix in BASE.items()}
REL = {name: INV[PARENT[name]] @ mat if PARENT[name] else mat for name, mat in BASE.items()}
LENGTH = {b.name: b.length for b in rig.data.bones}
roll = V((0,1,0))
Z = V((0,0,1))


def smooth(t):
    t = max(0., min(1., t))
    return t*t*(3-2*t)


def bell(t, a, b, c):
    return smooth((t-a)/(b-a))*(1-smooth((t-b)/(c-b)))


def pose(clip="idle", t=0., authored=True):
    """Stable pole IK with the donor's actual bone spans and names."""
    scalez = rig.scale.z
    mats = {}
    root = V((0,.195,.505))
    spine = V((0,-.955,.22))
    pelvis = V((0,-.963,.271))
    neck = V((0,-.968,-.25))
    face = V((0,-.994,-.11))
    foots, hands = {}, {}
    gait = clip in ("run","stalk")
    phase = m.tau*t
    if gait:
        root += V((.025*m.sin(phase),.014*m.sin(phase*2),.022*m.cos(2*phase)))
        spine.z += .045*m.sin(phase*2)
    elif clip in ("idle","concealed") and authored:
        root.z -= .046 if clip == "concealed" else 0
        root.z += .008*(1-m.cos(phase))*.5
        face.x += .13*m.sin(phase)
        face.z += .06*(1-m.cos(phase))
    attack = bell(t,.20,.54,.97) if clip == "attack" else 0.
    recoil = bell(t,0,.24,1) if clip == "hurt" else 0.
    if attack:
        root += V((-.048*attack,-.158*attack,.015*attack))
        spine.z -= .22*attack
        neck.z += .24*attack
    if recoil:
        root += V((-.043*recoil,+.067*recoil,-.05*recoil))
        face.x -= .29*recoil
    slump = smooth((t-.12)/.66) if clip == "death" else 0.

    def direction(name, at, toward):
        original = BASE[name].to_quaternion()
        q = (original @ roll).rotation_difference(toward.normalized()) @ original
        mats[name] = Matrix.Translation(at) @ q.to_matrix().to_4x4()

    def anchor(name):
        return (mats[PARENT[name]] @ REL[name]).translation

    def point_limb(a,b,c, target, pole, toe):
        at = anchor(a)
        axis = target-at
        ua, ub = LENGTH[a], LENGTH[b]
        dist = min(ua+ub-.008, max(axis.length, abs(ua-ub)+.005))
        axis.normalize()
        side = pole-at
        side = (side-axis*side.dot(axis)).normalized()
        reach = (ua*ua - ub*ub + dist*dist)/(2*dist)
        elbow = at + axis*reach + side*m.sqrt(max(0,ua*ua-reach*reach))
        end = at+axis*dist
        direction(a, at, elbow-at)
        direction(b, elbow, end-elbow)
        direction(c, end, toe)
        return end

    direction("root", root,pelvis)
    direction("spine", anchor("spine"),spine)
    direction("neck",anchor("neck"),neck)
    direction("head",anchor("head"),face)

    def step(t, amount, lift, stance):
        f = t % 1.
        if f < stance:
            return -amount/2+amount*f/stance, 0.
        q = (f-stance)/(1-stance)
        return amount/2-amount*smooth(q), lift*m.sin(m.pi*q)**1.35

    donor = donors[clip]
    start, end = domains[clip]
    for side, label in [(-1, "L"), (1,"R")]:
        suffix = "."+label
        armz, hipz = 0,0
        armd, hipd = 0,0
        if gait:
            quick = clip == "run"
            off = 0. if side < 0 else .5
            armd, armz = step(t+off, .65 if quick else .42,.127 if quick else .074,.48 if quick else .67)
            hipd, hipz = step(t+off+.61,.64 if quick else .38,.146 if quick else .085,.48 if quick else .67)
        a = attack if side > 0 else 0.
        hook = V((side*.41+.10*a, -.38+armd-.35*a, .15+armz+.265*a))
        if args.correct:
            hook.x += side*.028
        toe = V((side*.045,-.824-.08*a,-.53+.27*a))
        hands[label] = point_limb("upper_arm"+suffix,"forearm"+suffix,"hand"+suffix,hook,
            V((side*.78,-.004+.17*a,.55+.11*a)),toe)
        foots[label] = point_limb("thigh"+suffix,"shin"+suffix,"foot"+suffix,
            V((side*(.238-.046*slump),.344+hipd,.095+hipz)),
            V((side*.34,-.24,.34)),V((side*.032,-.967,-.255)))
        # Keep the donor's articulated grasp curves. Reduce curl on load-bearing
        # paws; the right strike uses the donor's full slow-closing grasp.
        for j in range(1,4):
            for k in (1,2):
                name = f"digit_{j}_0{k}"+suffix
                curve = donor.fcurves.find(f'pose.bones["{name}"].rotation_euler', index=0)
                angle = curve.evaluate(start+t*(end-start)) if curve and authored else 0
                angle *= .18 + .82*a
                mats[name] = mats[PARENT[name]] @ REL[name] @ Matrix.Rotation(angle,4,"X")
    if slump:
        turn = Matrix.Translation(root) @ Quaternion(V((.06,.979,-.10)), 1.54*slump).to_matrix().to_4x4()
        turn @= Matrix.Translation(-root)
        for name in mats:
            mats[name] = turn @ mats[name]
    return mats


neutral = pose(authored=False)
for o in list(scene.objects):
    if o != rig:
        bpy.data.objects.remove(o,do_unlink=True)
for action in donors.values():
    action.use_fake_user = True
    action.name = "DONOR "+action.name
rig.animation_data_clear()
rig.animation_data_create()


def sample_line(values,q):
    i = min(int(q),len(values)-2)
    t = q-i
    a,b,c,d = [values[max(0,min(len(values)-1,k))] for k in (i-1,i,i+1,i+2)]
    return b + .5*t*(c-a+t*(2*a-5*b+4*c-d+t*(-a+3*b-3*c+d)))


def make_mesh(name,verts,faces):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    obj=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    return obj


def loft(name,rows,axis=(1,0,0),rings=43,sides=30,detail=.10,flat=.0):
    """Tapered elliptical sections. Flat parameter gives cut-edged keratin."""
    path=[V(row[:3]) for row in rows]
    widths=[V(row[3:]) for row in rows]
    verts,faces=[],[]
    for j in range(rings):
        q = j/(rings-1)*(len(path)-1)
        pt=sample_line(path,q)
        forward=(sample_line(path,min(len(path)-1,q+.012))-sample_line(path,max(0,q-.012))).normalized()
        across=V(axis)-forward*forward.dot(V(axis))
        if across.length < .05:
            across=Z-forward*forward.dot(Z)
        across.normalize()
        up=forward.cross(across)
        rx,ry=sample_line(widths,q)
        for i in range(sides):
            a=m.tau*i/sides
            u,v=m.cos(a),m.sin(a)
            if flat:
                u=m.copysign(abs(u)**(1-flat),u)
                v=m.copysign(abs(v)**(1-flat),v)
            irregular=1+detail*(.5*m.cos(3*a-.39*q)+.33*m.sin(5*a+.91*q)+.17*m.cos(7*a-1.41*q))
            verts.append(pt+irregular*(across*(max(.0004,rx)*u)+up*(max(.0004,ry)*v)))
    for j in range(rings-1):
        for i in range(sides):
            a,b=j*sides+i,j*sides+(i+1)%sides
            faces.append((a,b,b+sides,a+sides))
    faces += [tuple(reversed(range(sides))),tuple(range((rings-1)*sides,rings*sides))]
    return make_mesh(name,verts,faces)


parts,guides=[],[]


def part(name, rows, weights, axis=(1,0,0), detail=.10, flat=0., small=False, bind=True):
    obj=loft(name,rows,axis,27 if small else 49,22 if small else 38,detail,flat)
    parts.append(obj)
    if bind:
        for i in range(len(rows)-1):
            a,b=V(rows[i][:3]),V(rows[i+1][:3])
            if (b-a).length > .001:
                guides.append((a,b,max(rows[i][3:]),max(rows[i+1][3:]),weights[i],weights[i+1]))
    return obj


def bv(name,t=0.,x=0.,z=0.):
    return neutral[name] @ V((x,LENGTH[name]*t,z))


def rows(points):
    return [(*point,w,h) for point,w,h in points]


def exact(name):
    return {name:1.}


def anatomy():
    # Dorsal keel is a continuous low spine over a hanging respiratory cage,
    # with hips and narrow sternum giving large open shapes beneath the trunk.
    trunk=[
        (.003,.304,.515,.012,.017),(-.014,.238,.519,.085,.073),
        (-.015,.15,.516,.113,.105),(0.,.075,.554,.093,.089),
        (.004,-.013,.611,.103,.107),(.005,-.103,.601,.151,.120),
        (.003,-.166,.581,.135,.094),(-.005,-.223,.547,.081,.066),
        (-.010,-.280,.556,.055,.059),
    ]
    part("Raked keel and pinched abdomen",trunk,list(map(exact,["root"]*4+["spine"]*3+["neck"]*2)),detail=.16)
    # Original blade-nosed paired shears, with a recessed cheek hinge. This is
    # a geometry gape, not a flat dark texture or an added circular face part.
    upper=[(-.002,-.225,.553,.048,.048),(-.004,-.293,.584,.091,.082),
           (-.002,-.361,.586,.101,.068),(.005,-.423,.569,.094,.051),
           (.009,-.489,.55,.067,.031),(.004,-.532,.532,.026,.016),
           (-.001,-.543,.530,.003,.004)]
    jaw=[(0,-.27,.528,.067,.041),(-.006,-.322,.470,.080,.053),
         (-.016,-.378,.427,.072,.032),(-.013,-.434,.436,.067,.025),
         (-.012,-.485,.453,.045,.017),(-.026,-.514,.470,.012,.009)]
    if args.correct:
        # Angle the lower jaw from a sharper, lower hinge, rather than adding
        # volume or an even row of decorative teeth.
        jaw[2:]=[(-.016,-.364,.414,.067,.027),(-.016,-.431,.422,.057,.020),
                 (-.018,-.493,.443,.034,.015),(-.031,-.513,.461,.010,.007)]
        upper[2]=(-.002,-.365,.586,.098,.056)
    part("Wedge upper palate",upper,[exact("head")]*len(upper),detail=.115,flat=.13)
    part("Hinged lower shear",jaw,[exact("head")]*len(jaw),detail=.14,flat=.1)
    for s in (-1,1):
        # Narrow counter-curved, integral palate edge, asymmetrical in both
        # projection and length. The cheek is not a separate disconnected jaw.
        tooth=[(s*.080,-.402,.548,.026,.020),(s*.077,-.441,.517,.021,.016),
               (s*.060,-.472,.484+.008*s,.013,.013),
               (s*.048,-.485,.463+.010*s,.004,.004)]
        part("Palate cutting lip",tooth,[exact("head")]*4,axis=(1,0,0),small=True)
        ear=[(s*.067,-.307,.582,.034,.030),(s*.091,-.343,.583,.031,.023),
             (s*.104,-.365,.583+.008*s,.019,.011),(s*.096,-.388,.572,.010,.008)]
        part("Palatal sensory sill",ear,[exact("head")]*4,small=True)
        label="L" if s<0 else "R"
        a,b,c=(q+"."+label for q in ("upper_arm","forearm","hand"))
        shoulder,elbow,wrist=bv(a),bv(b),bv(c)
        ax=(elbow-shoulder).normalized()
        limb=rows([
            (shoulder+V((-s*.046,.034,.029)),.066,.070),
            (shoulder+ax*.063+V((0,0,.017)),.072,.070),
            (shoulder.lerp(elbow,.40),.053,.045),
            (shoulder.lerp(elbow,.77),.031,.032),
            (elbow,.038,.046),
            (elbow.lerp(wrist,.21),.042,.033),
            (elbow.lerp(wrist,.51),.027,.030),
            (elbow.lerp(wrist,.79),.017,.020),
            (wrist,.020,.023),
            (bv(c,.24),.036,.025),
            (bv(c,.42),.046,.021),
            (bv(c,.55),.038,.017),
            (bv(c,.63),.023,.012),
        ])
        part("Splayed radial forelimb into webbed palm",limb,
             [exact("spine"),exact(a),exact(a),exact(a),{a:.54,b:.46},exact(b),
              exact(b),exact(b),{b:.23,c:.77}]+[exact(c)]*4,axis=(0,1,0),detail=.18)
        for j in range(1,4):
            a,b=(f"digit_{j}_0{k}.{label}" for k in (1,2))
            start, middle, end=bv(a),bv(b),bv(b,1.)
            toe=end+V((s*(j-2)*.010,-.029,0.))
            toe.z=max(.005,toe.z-.009)
            digit=rows([(start.lerp(wrist,.30),.016,.016),(start,.017,.018),
                        (middle,.0135,.0152),(end.lerp(middle,.26),.0105,.013),
                        (end,.0081,.0084),(toe,.0028,.0031)])
            part(f"Physical {label} digit {j}",digit,
                [exact(c),{a:.66,c:.34},{a:.44,b:.56},exact(b),exact(b),exact(b)],
                detail=.16,small=True)
        a,b,c=(q+"."+label for q in ("thigh","shin","foot"))
        hip,knee,hock=bv(a),bv(b),bv(c)
        rear=rows([(hip+V((-s*.034,.019,.037)),.070,.060),(hip,.073,.068),
            (hip.lerp(knee,.28),.060,.067),(hip.lerp(knee,.69),.037,.044),
            (knee,.038,.042),(knee.lerp(hock,.30),.034,.040),
            (knee.lerp(hock,.62),.025,.032),(knee.lerp(hock,.85),.018,.023),
            (hock,.022,.026),(bv(c,.52),.037,.023),(bv(c,.81),.036,.018),
            (bv(c,1.0),.017,.013),(bv(c,1.08),.006,.006)])
        part("Drawn-in thigh through cranked hock",rear,
             [exact("root"),{"root":.39,a:.61},exact(a),exact(a),{a:.55,b:.45},exact(b),exact(b),
              exact(b),{b:.25,c:.75}]+[exact(c)]*4,detail=.13)
        for j in (-1,1):
            pad=rows([(bv(c,.57)+V((j*.019,0,0)),.018,.018),
                      (bv(c,.81)+V((j*.026,-.006,-.003)),.016,.017),
                      (bv(c,1.04)+V((j*.032,-.004,-.006)),.010,.011),
                      (bv(c,1.13)+V((j*.038,-.006,-.006)),.003,.004)])
            part("Split heel toe",pad,[exact(c)]*4,small=True)


def active(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj


def modifier(obj,kind,**opts):
    mod=obj.modifiers.new(kind,kind)
    for k,v in opts.items():
        setattr(mod,k,v)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def fuse():
    active(parts[0])
    for o in parts:
        o.select_set(True)
    bpy.ops.object.join()
    ob=parts[0]
    ob.name="Scree stalker · one anatomical skin"
    modifier(ob,"REMESH",mode="VOXEL",voxel_size=.0044,use_smooth_shade=True)
    modifier(ob,"SMOOTH",factor=.65,iterations=3)
    for v,n in [(v,v.normal.copy()) for v in ob.data.vertices]:
        x,y,z=v.co
        if z < .02:
            v.co.z=max(.001,z)
            continue
        p=v.co.copy()
        broad=noise.noise(V((p.x*33,p.y*29,p.z*33)),noise_basis="PERLIN_ORIGINAL")
        fiber=noise.noise(V((p.x*88+p.z*53,p.y*39,p.z*57)),noise_basis="PERLIN_ORIGINAL")
        amp=smooth((z-.055)/.20)
        # Directional scapular cables pass around the rib basket instead of
        # circumferential stripes. Local taper keeps the hip and wrist smooth.
        xw=abs(x)
        ridge=0.
        for i in range(3):
            rail=.645-.053*i+.71*(xw-.105)+.13*(y+.11)+.008*m.sin(21*y+i*1.4)
            mask=m.exp(-((y+.105+.036*i)/.125)**4)*smooth((xw-.055)/.04)*(1-smooth((xw-.12)/.06))
            ridge += mask*(.008*m.exp(-((z-rail)/.011)**2)-.007*m.exp(-((z-rail+.013)/.009)**2))
        # Blind paired pits lie just under irregular lateral sills.
        pit=m.exp(-((y+.358+.006*m.copysign(1.,x))/.025)**2-((z-.558)/.011)**2)
        pit*=smooth((xw-.067)/.027)*smooth((abs(n.x)-.36)/.46)
        v.co+=n*(amp*(.0045*broad+.0029*fiber)+ridge-.016*pit)
    modifier(ob,"REMESH",mode="VOXEL",voxel_size=.0038,use_smooth_shade=True)
    modifier(ob,"SMOOTH",factor=.40,iterations=2)
    ob.data.calc_loop_triangles()
    modifier(ob,"DECIMATE",ratio=min(1,10800/len(ob.data.loop_triangles)))
    bm=bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm,faces=list(bm.faces))
    unseen=set(bm.verts)
    islands=[]
    while unseen:
        todo=[unseen.pop()]
        island=todo[:]
        while todo:
            for edge in todo.pop().link_edges:
                for v in edge.verts:
                    if v in unseen:
                        unseen.remove(v)
                        todo.append(v)
                        island.append(v)
        islands.append(island)
    islands.sort(key=len,reverse=True)
    assert sum(map(len,islands[1:])) < 32,[len(a) for a in islands]
    if len(islands)>1:
        bmesh.ops.delete(bm,geom=[v for island in islands[1:] for v in island],context="VERTS")
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    assert all(e.is_manifold for e in bm.edges)
    assert all(f.calc_area()>1e-10 for f in bm.faces)
    euler=len(bm.verts)-len(bm.edges)+len(bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    for f in ob.data.polygons:
        f.use_smooth=True
    return ob,euler


def bindings(ob):
    # Use anatomical guide envelopes, not nearest overall bone. This prevents a
    # passing palm/foot or the lower jaw from pulling against an unrelated joint.
    sections=[(a,b-a,1/(b-a).length_squared,r,s,w0,w1) for a,b,r,s,w0,w1 in guides]
    result=[]
    for v in ob.data.vertices:
        best=[]
        for a,d,f,r,s,w0,w1 in sections:
            q=max(0.,min(1.,(v.co-a).dot(d)*f))
            score=((v.co-a-d*q).length-.83*(r+(s-r)*q))
            best.append((score,q,w0,w1))
        best.sort(key=lambda x:x[0])
        weights={}
        for score,t,w0,w1 in best[:7]:
            power=m.exp(-(score-best[0][0])/.0080)
            u=smooth(t)
            for factor,mix in [(1-u,w0),(u,w1)]:
                for name,weight in mix.items():
                    weights[name]=weights.get(name,0.)+weight*factor*power
        weights=dict(sorted(weights.items(),key=lambda x:x[1],reverse=True)[:4])
        total=sum(weights.values())
        result.append({k:v/total for k,v in weights.items() if v/total>.0001})
    return result


def color_values(p):
    x,y,z=p
    warp=noise.noise_vector(p*13.3,noise_basis="PERLIN_ORIGINAL")
    cloud=noise.fractal(p*6.3+warp*.2,1.,2.01,3,noise_basis="PERLIN_ORIGINAL")
    streak=noise.noise(V((x*63+z*11,y*15,z*59))+warp*1.5,noise_basis="PERLIN_ORIGINAL")
    mottling=.42+.24*cloud+.18*streak
    mottling += .17*smooth((z-.35)/.38)
    interior = m.exp(-((x+.008)/.075)**4)*smooth((-y-.302)/.039) \
        *smooth((z-.452)/.039)*(1-smooth((z-.523)/.036))
    recess=m.exp(-((y+.359)/.037)**2-((z-.557)/.016)**2)*smooth((abs(x)-.075)/.021)
    shade=max(.13,1-.84*interior-.67*recess)
    wash=smooth((z-.47)/.115)*smooth((-y-.27)/.19)
    horn=smooth((-y-.433)/.085)*smooth((z-.474)/.037)*(1-smooth((z-.525)/.015)) \
         *smooth((abs(x)-.026)/.042)
    return tuple(shade*(mottling*c+wash*a+horn*b) for c,a,b in
                 [(.23,.012,.135),(.148,.009,.111),(.105,.008,.084)])


def material(ob):
    mat=bpy.data.materials.new("Scree | weathered laminar hide")
    mat.use_nodes=True
    mat.use_backface_culling=True
    ob.data.materials.append(mat)
    ns,ls=mat.node_tree.nodes,mat.node_tree.links
    bsdf=ns.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value=.78
    pigment=ob.data.color_attributes.new(name="HideTone",type="FLOAT_COLOR",domain="POINT")
    for v in ob.data.vertices:
        pigment.data[v.index].color=(*color_values(v.co),1.)
    vertex=ns.new("ShaderNodeVertexColor")
    vertex.layer_name=pigment.name
    ls.new(vertex.outputs["Color"],bsdf.inputs["Base Color"])
    if not args.finish:
        return
    # Original true-scale anisotropic hide relief. Bake from the final neutral
    # mesh rather than projecting from a cage or keeping graph cost at runtime.
    coordinates=ns.new("ShaderNodeTexCoord").outputs["Object"]
    mult=ns.new("ShaderNodeVectorMath"); mult.operation="MULTIPLY"
    ls.new(coordinates,mult.inputs[0]); mult.inputs[1].default_value=(1.75,.68,1.56)
    fibers=ns.new("ShaderNodeTexNoise")
    fibers.inputs["Scale"].default_value=94.
    fibers.inputs["Detail"].default_value=3.
    ls.new(mult.outputs[0],fibers.inputs["Vector"])
    bump=ns.new("ShaderNodeBump")
    bump.inputs["Distance"].default_value=.0048
    bump.inputs["Strength"].default_value=.77
    ls.new(fibers.outputs["Fac"],bump.inputs["Height"])
    ls.new(bump.outputs[0],bsdf.inputs["Normal"])
    active(ob)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=m.radians(70),island_margin=.006)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True,margin_method="FRACTION",margin=.006)
    bpy.ops.object.mode_set(mode="OBJECT")
    scene.render.engine="CYCLES"
    scene.cycles.samples=4
    scene.render.threads_mode="FIXED"
    scene.render.threads=4
    scene.render.bake.use_selected_to_active=False
    scene.render.bake.margin=5
    export_nodes={}
    material_output=ns.get("Material Output")
    emission=ns.new("ShaderNodeEmission")
    for name,size in [("color",512),("normal",1024)]:
        node=ns.new("ShaderNodeTexImage")
        image=bpy.data.images.new("Scree "+name,size,size,alpha=False)
        if name=="normal":
            image.colorspace_settings.name="Non-Color"
            ls.new(bsdf.outputs[0],material_output.inputs["Surface"])
        else:
            ls.new(vertex.outputs["Color"],emission.inputs[0])
            ls.new(emission.outputs[0],material_output.inputs["Surface"])
        node.image=image
        ns.active=node
        bpy.ops.object.bake(type="NORMAL" if name=="normal" else "EMIT")
        image.filepath_raw=str(OUT/f"hide-{name}.png")
        image.file_format="PNG"
        image.save()
        image.pack()
        export_nodes[name]=node
    for name,node in export_nodes.items():
        if name=="normal":
            normal=ns.new("ShaderNodeNormalMap")
            ls.new(node.outputs[0],normal.inputs["Color"])
            ls.new(normal.outputs[0],bsdf.inputs["Normal"])
        else:
            ls.new(node.outputs[0],bsdf.inputs["Base Color"])
    ob.data.color_attributes.remove(ob.data.color_attributes["HideTone"])


def attach(ob,weights):
    groups={n:ob.vertex_groups.new(name=n) for n in BASE}
    correction={n:m@INV[n] for n,m in neutral.items()}
    count={n:0 for n in BASE}
    for v,weight in zip(ob.data.vertices,weights):
        blend=Matrix(((0.,)*4,)*4)
        total=sum(weight.values())
        for n,w in weight.items():
            w/=total
            groups[n].add([v.index],w,"REPLACE")
            blend+=correction[n]*w
            if w>.10:
                count[n]+=1
        v.co=blend.inverted()@v.co
    assert all(count[n]>=6 for n in BASE if n.startswith("digit")), count
    ob.parent=rig
    mod=ob.modifiers.new("Unchanged 28-joint donor armature","ARMATURE")
    mod.object=rig
    return count


def animate(ob,weights):
    notes={}
    for clip,(start,end) in domains.items():
        action=bpy.data.actions.new("Scree "+clip)
        rig.animation_data.action=action
        sample=[]
        prev={}
        for frame in range(start,end+1):
            t=(frame-start)/(end-start)
            pos=pose(clip,t)
            # Preserve exact on-plane contact where a low planted end exists.
            # During death, ground by the first actual skin contact rather than
            # projecting the upright pelvis landmark onto the floor.
            posed={name:mat@INV[name] for name,mat in pos.items()}
            low=min(sum((posed[k]@v.co).z*w for k,w in weight.items())/sum(weight.values())
                for v,weight in zip(ob.data.vertices,weights))
            ground=-low+.003
            if clip not in {"death","concealed"}:
                ground=max(-.015,min(.093,ground))
            for name,mat in pos.items():
                mat.translation.z+=ground
            sample.append(round((low+ground)*rig.scale.z,5))
            for name,bone in rig.pose.bones.items():
                parent=PARENT[name]
                basis=REL[name].inverted() @ (pos[parent].inverted() if parent else Matrix.Identity(4)) @ pos[name]
                tr,q,_=basis.decompose()
                q.make_compatible(prev.get(name,q))
                prev[name]=q.copy()
                bone.rotation_mode="QUATERNION"
                bone.rotation_quaternion=q
                bone.keyframe_insert("rotation_quaternion",frame=frame,group=name)
                if not parent:
                    bone.location=tr
                    bone.keyframe_insert("location",frame=frame,group=name)
                else:
                    assert tr.length<1e-5,(name,tr)
        for curve in action.fcurves:
            for key in curve.keyframe_points:
                key.interpolation="LINEAR"
        notes[clip]={"frames":[start,end],"lowest_vertex_m":[min(sample),max(sample)]}
        rig.animation_data.action=None
        track=rig.animation_data.nla_tracks.new()
        track.strips.new(clip,start,action)
        track.name=clip
    return notes


anatomy()
ob,euler=fuse()
material(ob)
weights=bindings(ob)
counts=attach(ob,weights)
clips=animate(ob,weights)

for key,n in BASE.items():
    assert rig.data.bones[key].matrix_local == n
assert len(rig.data.bones)==28
active(rig)
ob.select_set(True)
rig["art_status"]="Scratch candidate. Original NewDawn anatomy. No integration or reference approval."
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"scree-stalker.blend"),compress=True)
bpy.ops.export_scene.gltf(filepath=str(OUT/"scree-stalker.glb"),export_format="GLB",
    use_selection=True,export_animation_mode="NLA_TRACKS",export_force_sampling=True,
    export_frame_step=1,export_yup=True,export_cameras=False,export_lights=False,
    export_vertex_color="MATERIAL")
ob.data.calc_loop_triangles()
report={"authored_triangles":len(ob.data.loop_triangles),"authored_vertices":len(ob.data.vertices),
        "connected_skin_euler":euler,"joints":len(BASE),"weights_above_10_pct":counts,
        "original_rig":str(ROOT/"art-source/creature-release/reclaimed-stalker.blend"),
        "clip_domains_and_floor":clips,"source_glb_bytes":(OUT/"scree-stalker.glb").stat().st_size}
(OUT/"authored.json").write_text(json.dumps(report,indent=2)+"\n")
print("SCREE",json.dumps(report))
