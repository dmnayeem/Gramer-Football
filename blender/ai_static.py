"""Turn an UNRIGGED AI character mesh (TRELLIS / Hunyuan GLB, A-pose or T-pose, facing the camera)
into a game character with OUR skeleton + all our animations.
Run:  blender -b --python ai_static.py -- <name> <source.glb> [height_m] [face_deg]
- face_deg: extra Z rotation if the model does not face -Y after import (0 / 90 / 180 / -90)
- finds the joints from the mesh shape (legs split, arm span, neck), builds person.py's bones
- skins with Blender's automatic (heat) weights, then cleans the weights by body region
- runs the animation section of person.py unchanged, exports a Draco GLB keeping the AI texture"""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index("--") + 1:]
NAME, SRC = args[0], args[1]
HEIGHT = float(args[2]) if len(args) > 2 else 1.36
FACE = float(args[3]) if len(args) > 3 else 0.0
FACES = int(args[4]) if len(args) > 4 else 30000
KEEP_ARMS = len(args) > 5 and args[5] == "keeparms"   # arms stay in the source pose (hand on hip etc.); only body/legs/head animate
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "models", NAME + ".glb")
KIT = r"D:\Install File CC\anime game\toonkit\toonkit.py"
exec(compile(open(KIT, encoding="utf-8").read(), KIT, "exec"))
kit_init("Person", wipe=True)

bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
for o in list(bpy.data.objects):
    if o.type != "MESH":
        bpy.data.objects.remove(o, do_unlink=True)
# join everything into one mesh, baked to world space
for o in meshes:
    mw = o.matrix_world.copy()
    o.parent = None
    o.modifiers.clear()
    o.vertex_groups.clear()
    o.shape_key_clear() if o.data.shape_keys else None
    o.data.transform(mw)
    o.matrix_world = Matrix.Identity(4)
mesh = max(meshes, key=lambda o: len(o.data.vertices))
if len(meshes) > 1:
    with bpy.context.temp_override(**view3d_ctx(), active_object=mesh, object=mesh,
                                   selected_objects=meshes, selected_editable_objects=meshes):
        bpy.ops.object.join()
for c in list(mesh.users_collection):
    c.objects.unlink(mesh)
COL.objects.link(mesh)

# ---- clean: merge doubles, drop tiny floating islands, decimate to a game budget
bm = bmesh.new()
bm.from_mesh(mesh.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.verts.ensure_lookup_table()
seen, islands = set(), []
for v in bm.verts:
    if v.index in seen:
        continue
    stack, isl = [v], []
    seen.add(v.index)
    while stack:
        a = stack.pop()
        isl.append(a)
        for e in a.link_edges:
            b = e.other_vert(a)
            if b.index not in seen:
                seen.add(b.index)
                stack.append(b)
    islands.append(isl)
big = max(len(i) for i in islands)
kill = [v for i in islands if len(i) < big * 0.01 for v in i]
bmesh.ops.delete(bm, geom=kill, context="VERTS")
bm.to_mesh(mesh.data)
bm.free()
nf = len(mesh.data.polygons)
if nf > FACES:
    d = mesh.modifiers.new("Dec", "DECIMATE")
    d.ratio = FACES / nf
    with bpy.context.temp_override(**view3d_ctx(), active_object=mesh, object=mesh):
        bpy.ops.object.modifier_apply(modifier="Dec")

# ---- orientation / scale: up +Z, face -Y, feet on the ground, centred
co = [v.co.copy() for v in mesh.data.vertices]
zs = [c.z for c in co]
z0, z1 = min(zs), max(zs)
cx = sum(c.x for c in co) / len(co)
cy = sum(c.y for c in co) / len(co)
S = HEIGHT / (z1 - z0)
T = Matrix.Scale(S, 4) @ Matrix.Rotation(math.radians(FACE), 4, "Z") @ Matrix.Translation(Vector((-cx, -cy, -z0)))
mesh.data.transform(T)
H = HEIGHT
# auto-facing: the arms span the widest axis (must be X); the toes stick out forward (must be -Y)
V = [v.co.copy() for v in mesh.data.vertices]
mid = [c for c in V if 0.5 * H < c.z < 0.78 * H]
if (max(c.y for c in mid) - min(c.y for c in mid)) > (max(c.x for c in mid) - min(c.x for c in mid)):
    mesh.data.transform(Matrix.Rotation(math.pi / 2, 4, "Z"))
    V = [v.co.copy() for v in mesh.data.vertices]
low = [c for c in V if c.z < 0.03 * H]
shin = [c for c in V if 0.09 * H < c.z < 0.13 * H]
if sum(c.y for c in low) / len(low) > sum(c.y for c in shin) / len(shin):
    mesh.data.transform(Matrix.Rotation(math.pi, 4, "Z"))
    V = [v.co.copy() for v in mesh.data.vertices]


def band(z, dz=0.012):
    return [c for c in V if abs(c.z - z) < dz]


def clusters_x(pts, gap=0.03):
    xs = sorted(c.x for c in pts)
    out, cur = [], [xs[0]] if xs else []
    for x in xs[1:]:
        if x - cur[-1] > gap:
            out.append(cur)
            cur = [x]
        else:
            cur.append(x)
    if cur:
        out.append(cur)
    return out


# crotch: highest height where the slice splits into two leg clusters left/right of the centre
from mathutils.bvhtree import BVHTree
_bm = bmesh.new()
_bm.from_mesh(mesh.data)
TREE = BVHTree.FromBMesh(_bm)
_bm.free()


def solid(x, z):
    """does a front-to-back ray at (x, z) hit the body?"""
    return TREE.ray_cast(Vector((x, -2.0, z)), Vector((0, 1, 0)), 4.0)[0] is not None


# crotch: going down the centre line, the first height where the ray passes between the legs
crotch = 0.45 * H
for i in range(140):
    z = H * (0.7 - i * 0.003)
    if not solid(0.0, z) and solid(0.06 * H, z) and solid(-0.06 * H, z):
        crotch = z
        break

# body width per height: arms make the slice much wider than the torso
def width(z):
    b = band(z)
    return (max(c.x for c in b) - min(c.x for c in b)) if b else 0


# torso half-width just above the crotch
def half_width(z):
    """walk out from the centre line until the front-back ray misses: the torso edge (hands hanging close
    to the hips are not counted because a gap separates them)"""
    out = []
    for sgn in (1, -1):
        x = 0.0
        while x < 0.3 * H and solid(sgn * x, z):
            x += 0.004
        out.append(x)
    return sum(out) / 2


tw = max(half_width(crotch + f * H) for f in (0.08, 0.12, 0.16))
# neck: narrowest slice between 70% and 90% height, among points near the centre
best = (9, 0.8 * H)
for i in range(60):
    z = H * (0.68 + i * 0.004)
    b = [c for c in band(z) if abs(c.x) < tw * 1.2]
    if len(b) > 6:
        w = max(c.x for c in b) - min(c.x for c in b)
        if w < best[0]:
            best = (w, z)
neckz = best[1]
print("DBG crotch", round(crotch, 3), "tw", round(tw, 3), "neck", round(neckz, 3), "nV", len(V))
# shoulder height: a bit below the neck, where the slice gets wide (the arm root)
shz = neckz - 0.04 * H
# arm: farthest points on each side are the finger tips; the wrist ~ 0.07H back towards the shoulder
side_pts = {s: [c for c in V if s * c.x > tw * 1.15 and c.z > crotch - 0.12 * H] for s in (1, -1)}
tip = {s: max(side_pts[s], key=lambda c: s * c.x) for s in (1, -1)}
shoulder = {s: Vector((s * tw * 0.95, 0, shz)) for s in (1, -1)}
cy_body = sum(c.y for c in band(shz)) / max(1, len(band(shz)))


def along(a, b, t):
    return a + (b - a) * t


def centre_near(p, r=0.035):
    pts = [c for c in V if (c - p).length < r]
    return sum(pts, Vector()) / len(pts) if pts else p


joints = {}
for s in (1, -1):
    sh, tp = shoulder[s], tip[s]
    L = (tp - sh).length
    elbow = centre_near(along(sh, tp, 0.45))
    wrist = centre_near(along(sh, tp, 0.78))
    joints[s] = dict(sh=centre_near(sh, 0.05), el=elbow, wr=wrist, tip=tp)
    # legs: centre of each leg slice at hip / knee / ankle heights
    def leg_c(z):
        b = [c for c in band(z, 0.015) if s * c.x > 0.005]
        return sum(b, Vector()) / len(b) if b else Vector((s * 0.06, 0, z))
    hipj = leg_c(crotch - 0.03 * H)
    hipj.z = crotch + 0.06 * H
    knee = leg_c(crotch * 0.52)
    ankle = leg_c(0.06 * H)
    foot = [c for c in V if c.z < 0.05 * H and s * c.x > 0]
    toe_y = min(c.y for c in foot)        # toes point -Y
    heel_y = max(c.y for c in foot)
    joints[s].update(hip=hipj, kn=knee, an=ankle,
                     ball=Vector((ankle.x, toe_y + (heel_y - toe_y) * 0.28, 0.025 * H)),
                     toe=Vector((ankle.x, toe_y, 0.02 * H)))

B = {}


def bone(n, h, t, p=None):
    h, t = Vector(h), Vector(t)
    if (t - h).length < 0.004:
        t = h + Vector((0, 0, 0.01))
    B[n] = (h, t, p)


hipz = crotch + 0.06 * H
pel = Vector((0, cy_body, hipz))
chestz = hipz + (shz - hipz) * 0.55
bone("root", (0, 0, 0), (0, 0.2, 0))
bone("hips", pel, pel + Vector((0, 0, 0.06 * H)), "root")
bone("spine", pel + Vector((0, 0, 0.06 * H)), (0, cy_body, chestz), "hips")
bone("chest", (0, cy_body, chestz), (0, cy_body, neckz - 0.02 * H), "spine")
bone("neck", (0, cy_body, neckz - 0.02 * H), (0, cy_body, neckz + 0.03 * H), "chest")
bone("head", (0, cy_body, neckz + 0.03 * H), (0, cy_body, H), "neck")
for s, tg in ((1, "L"), (-1, "R")):
    j = joints[s]
    bone("shoulder." + tg, (s * 0.02 * H, cy_body, shz), j["sh"], "chest")
    bone("upper_arm." + tg, j["sh"], j["el"], "shoulder." + tg)
    bone("forearm." + tg, j["el"], j["wr"], "upper_arm." + tg)
    hand_end = along(j["wr"], j["tip"], 0.45)
    bone("hand." + tg, j["wr"], hand_end, "forearm." + tg)
    for i, fn in enumerate(("index", "middle", "ring", "pinky", "thumb")):
        off = Vector((0, 0.006 * (i - 2), 0))
        bone(fn + "." + tg, hand_end + off, j["tip"] + off, "hand." + tg)
    bone("thigh." + tg, j["hip"], j["kn"], "hips")
    bone("shin." + tg, j["kn"], j["an"], "thigh." + tg)
    bone("foot." + tg, j["an"], j["ball"], "shin." + tg)
    bone("toe." + tg, j["ball"], j["toe"], "foot." + tg)

ORDER = list(B.keys())
ad = bpy.data.armatures.new("PersonRig")
rig = bpy.data.objects.new("PersonRig", ad)
COL.objects.link(rig)
bpy.context.view_layer.objects.active = rig
with bpy.context.temp_override(**view3d_ctx(), active_object=rig, object=rig, selected_objects=[rig]):
    bpy.ops.object.mode_set(mode="EDIT")
    for n, (h, t, par) in B.items():
        e = ad.edit_bones.new(n)
        e.head, e.tail = h, t
        e.roll = 0.0
        if par:
            e.parent = ad.edit_bones[par]
        e.use_deform = n != "root"
    bpy.ops.object.mode_set(mode="OBJECT")

# ---- automatic weights (needs a clean selection: mesh then the armature active)
for o in bpy.context.view_layer.objects:
    o.select_set(False)
mesh.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
with bpy.context.temp_override(**view3d_ctx(), active_object=rig, object=rig,
                               selected_objects=[mesh, rig], selected_editable_objects=[mesh, rig]):
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

# heat weighting fails silently on bad meshes: fall back to nearest-bone weights for empty vertices
gi = {g.index: g.name for g in mesh.vertex_groups}
for n in B:
    if n not in mesh.vertex_groups and n != "root":
        mesh.vertex_groups.new(name=n)
G = {g.name: g for g in mesh.vertex_groups}


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (a + ab * t - p).length


empty = 0
for v in mesh.data.vertices:
    tot = sum(g.weight for g in v.groups if gi.get(g.group, "root") != "root")
    if tot < 1e-4:
        empty += 1
        n = min((k for k in B if k != "root"), key=lambda k: seg_dist(v.co, B[k][0], B[k][1]))
        G[n].add([v.index], 1.0, "REPLACE")
    # arms never pull the legs and vice versa: zero cross weights by region
    side = 1 if v.co.x > 0 else -1
for v in mesh.data.vertices:
    for g in v.groups:
        n = gi.get(g.group) or ""
        if (n.startswith(("thigh", "shin", "foot", "toe")) and v.co.z > hipz + 0.1 * H) or \
           (n.startswith(("upper_arm", "forearm", "hand", "index", "middle", "ring", "pinky", "thumb")) and v.co.z < crotch - 0.05 * H):
            g.weight = 0.0
for p in mesh.data.polygons:
    p.use_smooth = True
mesh.name = "Person"
body = mesh
for m in body.data.materials:
    if m: m.name = "AIBody"

# ---- the animations from person.py, unchanged
LS = hipz / 0.66
src = open(os.path.join(HERE, "person.py"), encoding="utf-8").read()
a = src.index("# ------------------------------------------------------------------ animations")
b = src.index("# ------------------------------------------------------------------ export")
exec(compile(src[a:b], "person.py:animations", "exec"))

if KEEP_ARMS:
    ARM = ("shoulder.", "upper_arm.", "forearm.", "hand.", "index.", "middle.", "ring.", "pinky.", "thumb.")
    for act in bpy.data.actions:
        fcs = getattr(act, "fcurves", None)
        if fcs is None:   # layered actions (Blender 4.4+)
            fcs = [fc for l in act.layers for st in l.strips for cb in st.channelbags for fc in cb.fcurves]
            for l in act.layers:
                for st in l.strips:
                    for cb in st.channelbags:
                        for fc in list(cb.fcurves):
                            if any(('"' + a) in fc.data_path for a in ARM):
                                cb.fcurves.remove(fc)
        else:
            for fc in list(fcs):
                if any(('"' + a) in fc.data_path for a in ARM):
                    fcs.remove(fc)
rig.animation_data.action = bpy.data.actions["Idle"]
sc.frame_set(1)
for o in bpy.context.view_layer.objects:
    o.select_set(False)
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_skins=True,
                          export_animations=True, export_yup=True, export_apply=False,
                          export_animation_mode="ACTIONS", export_draco_mesh_compression_enable=True,
                          export_draco_mesh_compression_level=6, export_image_format="WEBP")
print("AISTATIC", NAME, "verts", len(body.data.vertices), "crotch", round(crotch, 3), "neck", round(neckz, 3),
      "torso_hw", round(tw, 3), "empty", empty, "actions", len(bpy.data.actions), "->", OUT, os.path.getsize(OUT))
for k in ("hips", "chest", "neck", "upper_arm.L", "forearm.L", "hand.L", "thigh.L", "shin.L", "foot.L", "toe.L"):
    print("J", k, tuple(round(x, 3) for x in B[k][0]), tuple(round(x, 3) for x in B[k][1]))
cnt = {}
for v in body.data.vertices:
    if v.groups:
        g = max(v.groups, key=lambda g: g.weight)
        n = body.vertex_groups[g.group].name
        cnt[n] = cnt.get(n, 0) + 1
print("W", sorted(cnt.items(), key=lambda x: -x[1]))
