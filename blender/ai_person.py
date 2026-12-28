"""Turn an AI-generated rigged character (Tripo GLB) into a game character with OUR skeleton + all our animations.
Run:  blender -b --python ai_person.py -- <name> <source.glb> [height_m]
- re-orients the model to face -Y (= +Z in three.js), scales it to height, puts the feet on the ground
- builds our bone layout (same names as person.py) on the AI model's joints
- renames / merges the AI skin weights onto our bones
- runs the animation section of person.py unchanged (walk, run, kick, pass, dive, celebrate ...)
- exports a Draco GLB that keeps the AI texture"""
import bpy, math, sys, os
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index("--") + 1:]
NAME, SRC = args[0], args[1]
HEIGHT = float(args[2]) if len(args) > 2 else 1.36
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "models", NAME + ".glb")
KIT = r"D:\Install File CC\anime game\toonkit\toonkit.py"
exec(compile(open(KIT, encoding="utf-8").read(), KIT, "exec"))
kit_init("Person", wipe=True)

bpy.ops.import_scene.gltf(filepath=SRC)
arm0 = next(o for o in bpy.data.objects if o.type == "ARMATURE")
mesh = max((o for o in bpy.data.objects if o.type == "MESH" and o.vertex_groups), key=lambda o: len(o.data.vertices))
for o in list(bpy.data.objects):
    if o.type == "MESH" and o is not mesh:
        bpy.data.objects.remove(o, do_unlink=True)

J = {}
for b in arm0.data.bones:
    J[b.name.split("::")[-1]] = (arm0.matrix_world @ b.head_local, arm0.matrix_world @ b.tail_local)

# bake the mesh to world space at rest, detach from the AI armature
mw = mesh.matrix_world.copy()
mesh.parent = None
mesh.modifiers.clear()
mesh.data.transform(mw)
mesh.matrix_world = Matrix.Identity(4)
bpy.data.objects.remove(arm0, do_unlink=True)

# ---- orientation: toes must point -Y, up is +Z
fwd = Vector()
for side in ("Left", "Right"):
    h, t = J["1_%s_Limb_2" % side]
    fwd += (t - h)
fwd.z = 0
fwd.normalize()
ang = -math.pi / 2 - math.atan2(fwd.y, fwd.x)   # rotate so fwd -> (0,-1,0)
R = Matrix.Rotation(ang, 4, "Z")
zs = [v.co.z for v in mesh.data.vertices]
h0 = max(zs) - min(zs)
S = HEIGHT / h0
lh = (J["1_Left_Limb_0"][0] + J["1_Right_Limb_0"][0]) / 2
T = Matrix.Scale(S, 4) @ R @ Matrix.Translation(Vector((-lh.x, -lh.y, -min(zs))))
mesh.data.transform(T)
for k in J:
    J[k] = (T @ J[k][0], T @ J[k][1])
top = max(v.co.z for v in mesh.data.vertices)

# which tripo side is the character's LEFT (= +X when facing -Y)
L_ = "Left" if J["1_Left_Limb_0"][0].x > 0 else "Right"
R_ = "Right" if L_ == "Left" else "Left"

# ---- our skeleton on the AI joints (same names / order as person.py)
B = {}


def bone(n, h, t, p=None):
    h, t = Vector(h), Vector(t)
    if (t - h).length < 0.004:
        t = h + Vector((0, 0, 0.01))
    B[n] = (h, t, p)


hipz = (J["1_Left_Limb_0"][0].z + J["1_Right_Limb_0"][0].z) / 2
s0 = J["Spine_0"]
bone("root", (0, 0, 0), (0, 0.2, 0))
bone("hips", (s0[0].x, s0[0].y, hipz), s0[0], "root")
bone("spine", *J["Spine_0"], "hips")
bone("chest", *J["Spine_1"], "spine")
bone("neck", *J["Head_0"], "chest")
hh = J["Head_1"][0]
bone("head", hh, (hh.x, hh.y, top), "neck")
for tg, side in (("L", L_), ("R", R_)):
    a = lambda i: J["0_%s_Limb_%d" % (side, i)]
    l = lambda i: J["1_%s_Limb_%d" % (side, i)]
    bone("shoulder." + tg, *a(0), "chest")
    bone("upper_arm." + tg, *a(1), "shoulder." + tg)
    bone("forearm." + tg, *a(2), "upper_arm." + tg)
    bone("hand." + tg, *a(3), "forearm." + tg)
    ft = a(6)[1]
    for i, fn in enumerate(("index", "middle", "ring", "pinky", "thumb")):
        off = Vector((0, 0, 0.002 * (i - 2)))
        bone(fn + "." + tg, a(4)[0] + off, ft + off, "hand." + tg)
    bone("thigh." + tg, *l(0), "hips")
    bone("shin." + tg, *l(1), "thigh." + tg)
    bone("foot." + tg, *l(2), "shin." + tg)
    bone("toe." + tg, *l(3), "foot." + tg)
ORDER = list(B.keys())

# ---- skin weights: tripo groups -> our bones (summing where several map to one)
MAP = {"Root": "hips", "Spine_0": "spine", "Spine_1": "chest", "Head_0": "neck", "Head_1": "head", "Head_2": "head"}
for tg, side in (("L", L_), ("R", R_)):
    for i, n in enumerate(("shoulder", "upper_arm", "forearm", "hand", "middle", "middle", "middle")):
        MAP["0_%s_Limb_%d" % (side, i)] = n + "." + tg
    for i, n in enumerate(("thigh", "shin", "foot", "toe")):
        MAP["1_%s_Limb_%d" % (side, i)] = n + "." + tg
old = {g.index: g.name.split("::")[-1] for g in mesh.vertex_groups}
acc = []
for v in mesh.data.vertices:
    d = {}
    for ge in v.groups:
        n = MAP.get(old.get(ge.group))
        if n and ge.weight > 0:
            d[n] = d.get(n, 0) + ge.weight
    acc.append(d)
mesh.vertex_groups.clear()
groups = {n: mesh.vertex_groups.new(name=n) for n in B}
unweighted = 0
for i, d in enumerate(acc):
    tot = sum(d.values())
    if tot <= 0:
        d, tot = {"hips": 1.0}, 1.0
        unweighted += 1
    for n, w in d.items():
        groups[n].add([i], w / tot, "REPLACE")

ad = bpy.data.armatures.new("PersonRig")
rig = bpy.data.objects.new("PersonRig", ad)
COL.objects.link(rig)
if mesh.name not in COL.objects:
    for c in mesh.users_collection:
        c.objects.unlink(mesh)
    COL.objects.link(mesh)
bpy.context.view_layer.objects.active = rig
with bpy.context.temp_override(**view3d_ctx(), active_object=rig, object=rig, selected_objects=[rig]):
    bpy.ops.object.mode_set(mode="EDIT")
    for n, (h, t, par) in B.items():
        e = ad.edit_bones.new(n)
        e.head, e.tail = h, t
        e.roll = 0.0
        if par:
            e.parent = ad.edit_bones[par]
    bpy.ops.object.mode_set(mode="OBJECT")
mesh.name = "Person"
mod = mesh.modifiers.new("Armature", "ARMATURE")
mod.object = rig
mesh.parent = rig
for p in mesh.data.polygons:
    p.use_smooth = True
body = mesh
for m in body.data.materials:
    m.name = "AIBody"

# ---- the animations from person.py, unchanged
LS = hipz / 0.66
src = open(os.path.join(HERE, "person.py"), encoding="utf-8").read()
a = src.index("# ------------------------------------------------------------------ animations")
b = src.index("# ------------------------------------------------------------------ export")
exec(compile(src[a:b], "person.py:animations", "exec"))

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
print("AIPERSON", NAME, "verts", len(body.data.vertices), "height", round(top, 3), "hip", round(hipz, 3),
      "unweighted", unweighted, "facing_rot_deg", round(math.degrees(ang)), "left_is", L_,
      "actions", len(bpy.data.actions), "->", OUT, os.path.getsize(OUT))
