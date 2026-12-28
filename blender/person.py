"""Bangladeshi village people for the game: teen players (team kit) and crowd (lungi, saree, panjabi, gamcha ...).
One parametric builder; a proportion warp turns the base (kid) layout into teen / adult bodies.
Run:  blender -b --python person.py -- <variant>      (variants in V below, or "all" via build_people.ps1)
Faces -Y in Blender (= +Z in three.js)."""
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Matrix

NAME = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "p1"
BUILDS = {   # leg, torso, width, head scale
    "kid": (1.0, 1.0, 1.0, 1.0),
    # stylised sporty proportions: ~5.5 heads tall, short sturdy legs, solid torso (old values had stork legs)
    "teen": (1.04, 1.12, 1.18, 1.02),
    "adult": (1.2, 1.26, 1.3, 1.04),
    "adult_f": (1.14, 1.2, 1.2, 1.02),
}
V = {
    # players (Shirt / Shorts / Trim are recoloured per team in the game)
    "p1": dict(sex="m", skin=1, hair="sidepart", top="jersey", bottom="shorts", feet="bare", build="teen"),
    "p2": dict(sex="m", skin=2, hair="curly", top="jersey", bottom="shorts", feet="shoes", build="teen"),
    "p3": dict(sex="m", skin=0, hair="buzz", top="jersey", bottom="shorts", feet="bare", build="teen"),
    "p4": dict(sex="f", skin=0, hair="ponytail", top="jersey", bottom="pants", feet="shoes", build="teen"),
    "p5": dict(sex="f", skin=1, hair="braids", top="jersey", bottom="pants", feet="sandal", build="teen"),
    # crowd (low poly; Top / Bottom recoloured randomly in the game)
    "c_man": dict(sex="m", skin=2, hair="sidepart", top="shirt", bottom="lungi", feet="sandal", build="adult",
                  extra=["gamcha", "moustache"], low=True),
    "c_old": dict(sex="m", skin=1, hair="tupi", top="panjabi", bottom="lungi", feet="sandal", build="adult",
                  extra=["beard"], low=True),
    "c_woman": dict(sex="f", skin=0, hair="bun", top="blouse", bottom="saree", feet="sandal", build="adult_f",
                    low=True),
    "c_woman2": dict(sex="f", skin=1, hair="scarf", top="blouse", bottom="saree", feet="sandal", build="adult_f",
                     low=True),
    "c_boy": dict(sex="m", skin=2, hair="curly", top="sando", bottom="shorts", feet="bare", build="kid", low=True),
    "c_girl": dict(sex="f", skin=0, hair="braids", top="tee", bottom="pants", feet="sandal", build="kid", low=True),
    # "গ্রামের কাকা" mode: village uncles playing in sando genji (team colour) and a tucked-up lungi (কাছা দেওয়া)
    "k1": dict(sex="m", skin=2, hair="tupi", top="sando", bottom="lungi_kach", feet="bare", build="adult",
               extra=["beard"], kaka=True),
    "k2": dict(sex="m", skin=1, hair="buzz", grey=True, top="sando", bottom="lungi_kach", feet="bare", build="adult",
               extra=["beard", "gamcha"], kaka=True),
    "k3": dict(sex="m", skin=0, hair="sidepart", grey=True, top="sando", bottom="lungi_kach", feet="sandal",
               build="adult", extra=["moustache", "gamcha"], kaka=True),
    "k4": dict(sex="m", skin=1, hair="tupi", top="sando", bottom="lungi_kach", feet="bare", build="adult",
               extra=["beard", "gamcha"], kaka=True),
}
P = V[NAME]
LOW = P.get("low", False)
EXTRA = P.get("extra", [])
FEMALE = P["sex"] == "f"
ADULT = P["build"].startswith("adult")
OUT = r"D:\Install File CC\anime game\gramer-goll\public\models\%s.glb" % NAME
SUBD_CAP = 0 if LOW else 1
KIT = r"D:\Install File CC\anime game\toonkit\toonkit.py"
exec(compile(open(KIT, encoding="utf-8").read(), KIT, "exec"))
kit_init("Person", wipe=True)
random.seed(hash(NAME) % 1000)
MARK.clear()

SKINS = [("#e8b890", "#c99169", "#986443"), ("#dba274", "#b77d53", "#87563a"), ("#c68b5f", "#9d6a45", "#6c442b")]
SKIN = toon3("Skin", *SKINS[P["skin"]], 0.28, 0.86)
hair_col = {"tupi": ("#f4f2ea", "#e0ddd2", "#b9b5a8"), "scarf": ("#d4567a", "#b23d62", "#7e2645")}.get(
    P["hair"], ("#3a3434", "#1c1819", "#0b0909"))
if P.get("grey"):   # salt-and-pepper hair for the uncles
    hair_col = ("#d8d4cc", "#b4afa6", "#7e7a72")
HAIR = toon3("Hair", *hair_col, 0.4, 0.86)
crowd = P["top"] not in ("jersey",) and not P.get("kaka")   # kaka tops/lungis take the team colours
SHIRT = toon3("Top" if crowd else "Shirt", "#ffffff", "#f2f2f2", "#b8bcc6", 0.32, 0.84)
SHORTS = toon3("Bottom" if crowd else "Shorts", "#4a5a88", "#3a4a78", "#222c4c", 0.32, 0.84)
TRIM = toon3("Trim", "#ffffff", "#f0f0f0", "#b0b0b8", 0.32, 0.84)
SOLE = toon("Sole", "#5a3a2a", "#3a2418")
SHOE = toon3("Shoe", "#ffffff", "#ececec", "#a8a8b0", 0.32, 0.84)
RIBBON = toon("Ribbon", "#e03a4a", "#a01f30")
GAMCHA = toon("Gamcha", "#d8423a", "#a02a26")
BEARD = toon3("Beard", "#f2f0ea", "#d8d4ca", "#a8a498", 0.35, 0.85)
EYE_W = flat("EyeWhite", "#f6f1ea")
IRIS = flat("Iris", "#2b1910")
PUPIL = flat("Pupil", "#0d0806")
LASH = flat("Lash", "#140f10")
BROW = flat("Brow", "#1d1514")
LIP = flat("Lip", "#7c3f38")
LIP2 = flat("LipLow", "#9a5a4e")
GOLD = toon("Gold", "#f2c84a", "#c08a20")

# ------------------------------------------------------------------ head: realistic-leaning proportions
HC, HR = Vector((0, 0, 1.16)), 0.125
bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=HR, location=HC)
head = bpy.context.active_object
head.name = "Head"
for v in head.data.vertices:
    x, y, z = v.co
    if z < 0:   # jaw + chin: narrower, a little longer than the cartoon kid
        t = -z / HR
        x *= 1 - 0.34 * t ** 1.4
        y *= 1 - 0.1 * t
        z *= 1.1
    if y < 0 and z > 0:   # flatter forehead/cheeks
        y *= 0.97
    v.co = Vector((x * 0.96, y * 0.95, z * 1.05))
finish(head, SKIN, 0.004, bones=["head"])
for s in (1, -1):
    ball("Ear" + ("L" if s > 0 else "R"), (s * 0.118, 0.012, 1.148), 0.024, (0.42, 0.75, 1.0), SKIN, seg=12,
         bones=["head"])
# nose: small bridge + rounded tip
ellipsoid("Nose", (0, -0.117, 1.11), (0.0145, 0, 0), (0, 0.016, 0), (0, 0.004, 0.026), SKIN, outline=0.0015,
          bones=["head"])
ball("NoseTip", (0, -0.124, 1.096), 0.011, (1.25, 0.9, 0.85), SKIN, outline=0.0015, seg=12, bones=["head"])

EX, EZ = 0.044, 1.138
for s in (1, -1):
    tg = "L" if s > 0 else "R"
    x = s * EX
    decal("EyeW" + tg, head, (x, EZ), 0.019, 1.25, 0.82, EYE_W, 0.0016, verts=20, bones=["head"])
    decal("Iris" + tg, head, (x - s * 0.002, EZ - 0.001), 0.0118, 1.0, 1.0, IRIS, 0.0029, verts=16, bones=["head"])
    decal("Pupil" + tg, head, (x - s * 0.002, EZ - 0.001), 0.0055, 1, 1, PUPIL, 0.0042, verts=10, bones=["head"])
    decal("Shine" + tg, head, (x + s * 0.002, EZ + 0.005), 0.0032, 1, 1, EYE_W, 0.0055, verts=8, bones=["head"])
    decal("Lid" + tg, head, (x, EZ + 0.0135), 0.025, 1.0, 0.12 if FEMALE else 0.075, LASH, 0.0062,
          rot_y=s * 5, verts=12, bones=["head"])
    decal("Brow" + tg, head, (x + s * 0.004, EZ + 0.04), 0.024, 1.0, 0.17 if not FEMALE else 0.11, BROW, 0.0018,
          rot_y=s * 7, verts=12, bones=["head"])
decal("LipUp", head, (0, 1.067), 0.021, 1.1, 0.24, LIP, 0.0022, verts=14, bones=["head"])
decal("LipLow", head, (0, 1.059), 0.016, 1.0, 0.4, LIP2, 0.0018, verts=12, bones=["head"])
if "moustache" in EXTRA:
    decal("Moustache", head, (0, 1.078), 0.024, 1.15, 0.28, BEARD if P.get("kaka") else BROW, 0.0026, verts=14, bones=["head"])
if FEMALE and ADULT:
    ball("NosePin", (0.012, -0.124, 1.098), 0.0035, (1, 1, 1), GOLD, outline=0, seg=8, bones=["head"])

HAIR_C = Vector((0, 0.01, 1.175))


def sph(az, el, r):
    az, el = math.radians(az), math.radians(el)
    return HAIR_C + Vector((math.sin(az) * math.cos(el) * r, -math.cos(az) * math.cos(el) * r, math.sin(el) * r))


def hair_cap(r=0.136, front=-0.03, low_back=-0.11, low_side=-0.06, name="HairCap", mat=None, thick=0.006):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=r, location=HAIR_C)
    cap = bpy.context.active_object
    cap.name = name
    bm = bmesh.new()
    bm.from_mesh(cap.data)
    kill = [v for v in bm.verts if (v.co.y < front and v.co.z < 0.04)
            or v.co.z < (low_back if v.co.y > 0.03 else low_side)
            or (abs(v.co.x) > 0.103 and v.co.z < 0.0 and v.co.y < 0.03)]
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    bm.to_mesh(cap.data)
    bm.free()
    finish(cap, mat or HAIR, 0.004, bones=["head"])
    if thick:
        cap.modifiers.new("Thick", "SOLIDIFY").thickness = thick
        cap.modifiers.move(len(cap.modifiers) - 1, 0)
    return cap


def bangs(azs, part=0, length=1.0):
    for k, az in enumerate(azs):
        base = sph(az, 52, 0.128)
        tip = sph(az * 1.1 + part, (14 + abs(az) * -0.1) * length, 0.146) + Vector((0, 0, -0.004))
        limb("Bang%d" % k, tip, base, 0.004, 0.03, HAIR, verts=8, outline=0.003, subd=1, bones=["head"])


H = P["hair"]
if H == "sidepart":       # oiled side parting, short back and sides
    hair_cap()
    bangs((-50, -36, -22, -8, 6, 20, 34), part=-14, length=1.35)
    ball("HairVol", sph(-10, 62, 0.11), 0.06, (1.2, 1.0, 0.55), HAIR, seg=12, bones=["head"])
elif H == "curly":
    hair_cap(r=0.138)
    i = 0
    for el, n in ((80, 3), (62, 9), (42, 13), (22, 15), (2, 13), (-18, 9)):
        for k in range(n):
            az = 360 * k / n + random.uniform(-10, 10) + el
            a = ((az + 180) % 360) - 180
            if abs(a) < 62 and el < 30:
                continue
            if el < -5 and abs(a) < 110:
                continue
            ball("Curl%d" % i, sph(az, el, 0.142), random.uniform(0.022, 0.03), (1, 1, 0.9), HAIR, outline=0.002,
                 seg=8, bones=["head"])
            i += 1
elif H == "buzz":
    hair_cap(r=0.131, front=-0.06, low_side=-0.05, thick=0.003)
elif H == "ponytail":
    hair_cap()
    bangs((-46, -28, -12, 4, 20, 36, 50), part=6)
    root = sph(180, 15, 0.13)
    ball("Scrunchie", root + Vector((0, 0.012, 0)), 0.026, (1, 0.8, 1), RIBBON, seg=12, bones=["head"])
    tube("Ponytail", [root + Vector((0, 0.02, 0)), root + Vector((0, 0.08, -0.08)), root + Vector((0, 0.09, -0.2)),
                      root + Vector((0, 0.07, -0.3))], [0.036, 0.045, 0.034, 0.008], HAIR, verts=10, bones=["head"])
elif H == "braids":      # two plaits (বেণী) with red ribbons, school-girl style
    hair_cap()
    for k, az in enumerate((-40, -20, 0, 20, 40)):
        base, tip = sph(az, 58, 0.126), sph(az * 1.4, 30, 0.143)
        limb("Bang%d" % k, tip, base, 0.004, 0.03, HAIR, verts=8, outline=0.003, subd=1, bones=["head"])
    for s in (1, -1):
        st = sph(s * 120, -5, 0.13)
        pts = [st + Vector((s * 0.01, 0.0, -0.02 - 0.045 * j)) for j in range(6)]
        for j, p in enumerate(pts):
            ball("Plait%s%d" % ("L" if s > 0 else "R", j), p, 0.024 - j * 0.0015, (1, 1, 1.25), HAIR, outline=0.002,
                 seg=10, bones=["head"])
        ball("Ribbon" + ("L" if s > 0 else "R"), pts[-1] + Vector((0, 0, -0.028)), 0.024, (1.4, 0.6, 0.8), RIBBON,
             seg=10, bones=["head"])
elif H == "bun":
    hair_cap(r=0.137, low_back=-0.08)
    for k, az in enumerate((-30, -10, 10, 30)):   # centre parting
        base, tip = sph(az, 60, 0.127), sph(az * 1.6 + (12 if az > 0 else -12), 26, 0.143)
        limb("Bang%d" % k, tip, base, 0.004, 0.028, HAIR, verts=8, outline=0.003, subd=1, bones=["head"])
    ball("Bun", sph(180, -12, 0.15), 0.055, (1, 0.85, 0.9), HAIR, seg=12, bones=["head"])
elif H == "scarf":       # orna / scarf covering the hair, end draped down the back
    hair_cap(r=0.145, front=-0.06, low_back=-0.16, low_side=-0.13, mat=HAIR, thick=0.008)
    tube("ScarfTail", [sph(180, -20, 0.14), sph(180, -45, 0.15) + Vector((0, 0.03, -0.06)),
                       sph(180, -60, 0.15) + Vector((0.03, 0.06, -0.25))],
         [(0.09, 0.02), (0.1, 0.02), (0.08, 0.015)], HAIR, verts=10, bones=["head", "neck", "chest"])
elif H == "tupi":        # white prayer cap
    hair_cap(r=0.138, front=0.0, low_back=0.03, low_side=0.03, thick=0.01)
if "beard" in EXTRA:
    # full village-elder beard: the jaw part of the face itself, pushed out and drawn down to a soft point
    me = head.data.copy()
    me.materials.clear()
    bd = bpy.data.objects.new("Beard", me)
    COL.objects.link(bd)
    bpy.context.view_layer.update()   # matrix_world is stale in background mode until an update
    HW_ = Matrix.LocRotScale(head.location, head.rotation_euler, head.scale)
    bd.location, bd.rotation_euler, bd.scale = head.location.copy(), head.rotation_euler.copy(), head.scale.copy()
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    def keep(v):
        w = HW_ @ v.co
        side = min(1.0, max(0.0, (abs(w.x) - 0.035) / 0.07))
        return w.y < 0.035 and w.z < 1.06 + 0.07 * side
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v)], context="VERTS")
    for v in bm.verts:
        w = HW_ @ v.co
        front = min(1.0, max(0.0, -w.y / 0.07))
        low = min(1.0, max(0.0, (1.07 - w.z) / 0.04))
        mid = 1.0 - min(1.0, abs(w.x) / 0.075)
        v.co += v.normal * (0.012 + 0.012 * low)
        v.co.y -= 0.022 * low * mid             # stands out in front of the chin
        v.co.z -= 0.075 * low * mid * (0.4 + 0.6 * front)   # hangs well below the chin, centre longest
    bm.to_mesh(me)
    bm.free()
    for f in me.polygons:
        f.material_index = 0
    assert len(bd.data.polygons) > 20, "beard mesh empty"
    finish(bd, BEARD, 0.003, bones=["head"])
    th = bd.modifiers.new("Thick", "SOLIDIFY")   # solid tuft, before the subdivision and the outline
    th.thickness = 0.008
    th.offset = -1.0
    bd.modifiers.move(len(bd.modifiers) - 1, 0)
    decal("Moustache", head, (0, 1.078), 0.024, 1.15, 0.28, BEARD, 0.0026, verts=14, bones=["head"])

# ------------------------------------------------------------------ body (base layout = kid; warped later)
tube("Neck", [(0, 0.006, 0.93), (0, 0.009, 1.0), (0, 0.012, 1.07)], [0.037, 0.034, 0.033], SKIN, verts=10,
     bones=["neck", "head", "chest"])
bust = -0.004 if (FEMALE and ADULT) else 0.0
prof = [(0.64, 0.092, 0.07, 0.0), (0.72, 0.084, 0.063, 0.0), (0.81, 0.09, 0.066 + bust * -2, bust),
        (0.88, 0.1, 0.068, -0.003 + bust), (0.925, 0.105, 0.064, 0.0), (0.95, 0.097, 0.055, 0.004),
        (0.975, 0.045, 0.038, 0.007)]
TOP = P["top"]
torso_mat = SHIRT
torso = tube("Torso", [(0, y, z) for z, rx, ry, y in prof], [(rx, ry) for z, rx, ry, y in prof], torso_mat,
             n=4, verts=18, bones=["hips", "spine", "chest", "neck", "shoulder.L", "shoulder.R"])
if TOP in ("jersey", "shirt", "panjabi", "tee"):   # collar ring
    tube("Collar", [(0.0, -0.04, 0.962), (0.035, -0.02, 0.968), (0.045, 0.02, 0.97), (0.0, 0.045, 0.972),
                    (-0.045, 0.02, 0.97), (-0.035, -0.02, 0.968), (0.0, -0.04, 0.962)],
         [0.008] * 7, TRIM if TOP == "jersey" else SHIRT, verts=6, outline=0.002, bones=["chest", "neck"])
if TOP == "panjabi":   # long kurta down to the knees
    tube("Kurta", [(0, 0.0, 0.66), (0, 0.004, 0.55), (0, 0.008, 0.42)], [(0.1, 0.08), (0.12, 0.095), (0.135, 0.11)],
         SHIRT, verts=18, cap_start=False, cap_end=False, bones=["hips", "thigh.L", "thigh.R"])
if TOP == "jersey":    # waist hem
    tube("Hem", [(0, 0, 0.645), (0, 0, 0.635)], [(0.096, 0.074), (0.097, 0.075)], TRIM, verts=18, cap_start=False,
         cap_end=False, outline=0.002, bones=["hips", "spine"])

BOT = P["bottom"]
if BOT in ("shorts", "pants"):
    tube("ShortsHip", [(0, 0.0, 0.70), (0, 0.0, 0.65), (0, 0.004, 0.60)],
         [(0.092, 0.072), (0.1, 0.077), (0.106, 0.081)], SHORTS, verts=18, cap_start=False,
         bones=["hips", "thigh.L", "thigh.R"])
elif BOT == "lungi_kach":   # lungi folded up and tucked: a loose wrap ending above the knee, knot in front
    tube("Skirt", [(0, 0.0, 0.71), (0, 0.0, 0.62), (0, 0.004, 0.5), (0, 0.006, 0.42)],
         [(0.096, 0.076), (0.114, 0.093), (0.13, 0.108), (0.134, 0.112)], SHORTS, verts=20,
         cap_start=False, cap_end=False, bones=["hips", "thigh.L", "thigh.R"])
    tube("LungiFold", [(0, 0.0, 0.705), (0, 0.0, 0.675)], [(0.1, 0.08), (0.104, 0.083)], TRIM, verts=20,
         cap_start=False, cap_end=False, outline=0.002, bones=["hips", "spine"])
    ball("LungiKnot", (0.0, -0.085, 0.69), 0.026, (1.5, 0.8, 1.1), SHORTS, seg=10, bones=["hips"])
    tube("Kachha", [(0.0, -0.1, 0.5), (0.0, -0.08, 0.44), (0.0, -0.02, 0.4)], [(0.03, 0.01), (0.026, 0.01), (0.02, 0.01)],
         SHORTS, verts=8, bones=["hips", "thigh.L", "thigh.R"])
elif BOT in ("lungi", "saree"):
    tube("Skirt", [(0, 0.0, 0.71), (0, 0.0, 0.6), (0, 0.004, 0.38), (0, 0.008, 0.12), (0, 0.01, 0.06)],
         [(0.094, 0.074), (0.11, 0.09), (0.125, 0.105), (0.135, 0.115), (0.137, 0.117)], SHORTS, verts=20,
         cap_start=False, cap_end=False, bones=["hips", "thigh.L", "thigh.R"])
    if BOT == "lungi":
        ball("LungiKnot", (0.0, -0.08, 0.69), 0.022, (1.4, 0.8, 1), SHORTS, seg=10, bones=["hips"])
    else:   # saree anchal: across the chest, over the left shoulder, down the back
        tube("Anchal", [(-0.085, -0.07, 0.66), (-0.02, -0.088, 0.8), (0.06, -0.07, 0.92), (0.085, 0.0, 0.975),
                        (0.08, 0.07, 0.92), (0.07, 0.095, 0.72), (0.06, 0.1, 0.5)],
             [(0.055, 0.012), (0.06, 0.012), (0.05, 0.012), (0.04, 0.02), (0.05, 0.012), (0.06, 0.012),
              (0.06, 0.01)], SHORTS, verts=10, bones=["spine", "chest", "shoulder.L", "hips"])
        tube("SareeBorder", [(-0.085, -0.073, 0.6), (-0.084, -0.08, 0.68)], [0.012, 0.012], GOLD, verts=6,
             outline=0.0015, bones=["hips"])
if "gamcha" in EXTRA:
    ring = [(0.07 * math.sin(a), 0.006 + 0.06 * -math.cos(a), 0.945 + 0.01 * math.cos(a))
            for a in [i * math.pi / 5 for i in range(-4, 5)]]
    tube("Gamcha", [(0.06, -0.075, 0.82)] + ring[1:-1] + [(-0.06, -0.075, 0.84)], [0.016] * 9, GAMCHA, verts=6,
         outline=0.002, bones=["chest", "neck"])

for s in (1, -1):
    tg = "L" if s > 0 else "R"
    hip, knee, ank = Vector((s * 0.062, 0, 0.66)), Vector((s * 0.06, -0.01, 0.35)), Vector((s * 0.058, 0.008, 0.07))
    thigh = hip.lerp(knee, 0.5)
    calf = knee.lerp(ank, 0.32) + Vector((0, 0.007, 0))
    LB = ["hips", "thigh." + tg, "shin." + tg, "foot." + tg]
    tube("Leg" + tg, [hip, thigh, knee, calf, ank], [0.068, 0.06, 0.045, 0.052, 0.032], SKIN, side=(s, 0, 0),
         verts=12, bones=LB)
    if BOT in ("shorts", "pants"):
        low = 0.95 if BOT == "pants" else 0.62
        pts = [hip + Vector((0, 0, 0.03)), hip.lerp(knee, 0.3), hip.lerp(knee, min(low, 0.9))]
        rads = [0.08, 0.077, 0.071]
        if BOT == "pants":
            pts.append(knee.lerp(ank, 0.3))
            rads.append(0.058)
        tube("Pant" + tg, pts, rads, SHORTS, side=(s, 0, 0), verts=14, cap_start=False, cap_end=False,
             bones=["hips", "thigh." + tg] + (["shin." + tg] if BOT == "pants" else []))
    ax, ay = ank.x, ank.y
    FB = ["foot." + tg, "toe." + tg, "shin." + tg]
    shoes = P["feet"] == "shoes"
    tube("Foot" + tg, [(ax, ay + 0.03, 0.035), (ax, ay - 0.01, 0.033), (ax + s * 0.004, ay - 0.06, 0.026),
                       (ax + s * 0.006, ay - 0.09, 0.018)],
         [(0.03, 0.034), (0.034, 0.03), (0.032, 0.022), (0.016, 0.012)] if not shoes else
         [(0.042, 0.047), (0.046, 0.043), (0.044, 0.033), (0.03, 0.024)],
         SHOE if shoes else SKIN, side=(1, 0, 0), verts=10, bones=FB)
    if shoes:
        box("Sole" + tg, (ax + s * 0.003, ay - 0.03, 0.006), (0.088, 0.165, 0.016), SOLE, outline=0)
        PART_BONES["Sole" + tg] = ["foot." + tg, "toe." + tg]
        tube("Sock" + tg, [(ax, ay, 0.055), (ax, ay, 0.12)], [0.039, 0.037], TRIM, verts=10, cap_start=False,
             cap_end=False, outline=0.002, bones=["shin." + tg, "foot." + tg])
    elif P["feet"] == "sandal":
        box("Sole" + tg, (ax + s * 0.003, ay - 0.028, 0.005), (0.06, 0.135, 0.01), SOLE, outline=0)
        PART_BONES["Sole" + tg] = ["foot." + tg, "toe." + tg]
        tube("Strap" + tg, [(ax - 0.034, ay - 0.04, 0.008), (ax, ay - 0.045, 0.04), (ax + 0.034, ay - 0.04, 0.008)],
             [0.007, 0.007, 0.007], SOLE, verts=6, outline=0, bones=["foot." + tg])
    MARK["leg" + tg] = (hip, knee, ank, Vector((ax, ay - 0.05, 0.026)), Vector((ax, ay - 0.09, 0.018)))

for s in (1, -1):
    tg = "L" if s > 0 else "R"
    sh, el, wr = Vector((s * 0.1, 0.006, 0.935)), Vector((s * 0.19, 0.014, 0.835)), Vector((s * 0.265, 0.0, 0.735))
    AB = ["shoulder." + tg, "upper_arm." + tg, "forearm." + tg, "hand." + tg]
    tube("Arm" + tg, [sh, sh.lerp(el, 0.5), el, el.lerp(wr, 0.4), wr], [0.039, 0.036, 0.031, 0.03, 0.024], SKIN,
         side=(0, 1, 0), verts=10, bones=AB)
    ad = (el - sh).normalized()
    if TOP in ("jersey", "tee", "blouse"):
        p1 = ad.cross(Vector((0, 1, 0))).normalized()
        p2 = ad.cross(p1).normalized()
        ellipsoid("Sleeve" + tg, sh.lerp(el, 0.22), p1 * 0.054, p2 * 0.051, ad * 0.065, SHIRT,
                  bones=["shoulder." + tg, "upper_arm." + tg])
        if TOP == "jersey":
            tube("Cuff" + tg, [sh.lerp(el, 0.5), sh.lerp(el, 0.53)], [0.043, 0.043], TRIM, verts=10, cap_start=False,
                 cap_end=False, outline=0.0015, bones=["upper_arm." + tg])
    elif TOP in ("shirt", "panjabi"):
        end = el.lerp(wr, 0.15) if TOP == "shirt" else el.lerp(wr, 0.85)
        tube("Sleeve" + tg, [sh + Vector((0, 0, 0.005)), sh.lerp(el, 0.5), el, end],
             [0.047, 0.043, 0.039, 0.037], SHIRT, side=(0, 1, 0), verts=12, cap_start=False,
             bones=["shoulder." + tg, "upper_arm." + tg, "forearm." + tg])
    else:   # sando genji
        tube("Strap" + tg, [(s * 0.05, 0.05, 0.93), (s * 0.075, 0.0, 0.965), (s * 0.05, -0.05, 0.93)],
             [0.018, 0.018, 0.018], SHIRT, verts=8, outline=0.002, bones=["chest", "shoulder." + tg])
    MARK["arm" + tg] = (sh, el, wr)
    hand(tg, wr, (s * 0.62, -0.08, -0.78), (-s * 0.55, 0.0, -0.45), (0, -1, 0), 12, 5, SKIN)

# ------------------------------------------------------------------ skeleton
B = {}


def bone(n, h, t, p=None):
    B[n] = (Vector(h), Vector(t), p)


bone("root", (0, 0, 0), (0, 0.2, 0))
bone("hips", (0, 0, 0.68), (0, 0, 0.76), "root")
bone("spine", (0, 0, 0.76), (0, 0, 0.84), "hips")
bone("chest", (0, 0, 0.84), (0, 0.005, 0.93), "spine")
bone("neck", (0, 0.006, 0.93), (0, 0.011, 1.06), "chest")
bone("head", (0, 0.011, 1.06), (0, 0.011, 1.3), "neck")
for tg, s in (("L", 1), ("R", -1)):
    sh, el, wr = MARK["arm" + tg]
    bone("shoulder." + tg, (s * 0.02, 0.004, 0.925), sh, "chest")
    bone("upper_arm." + tg, sh, el, "shoulder." + tg)
    bone("forearm." + tg, el, wr, "upper_arm." + tg)
    bone("hand." + tg, *MARK["hand." + tg], "forearm." + tg)
    for fn in ("index", "middle", "ring", "pinky", "thumb"):
        bone(fn + "." + tg, *MARK[fn + "." + tg], "hand." + tg)
    hip, knee, ank, ballp, toe = MARK["leg" + tg]
    bone("thigh." + tg, hip, knee, "hips")
    bone("shin." + tg, knee, ank, "thigh." + tg)
    bone("foot." + tg, ank, ballp, "shin." + tg)
    bone("toe." + tg, ballp, toe, "foot." + tg)

# ------------------------------------------------------------------ proportion warp (kid -> teen / adult)
LS, TS, WS, HS = BUILDS[P["build"]]
HIPZ, SHZ, NECKZ = 0.66, 0.93, 1.03


def bz(z):
    if z <= HIPZ:
        return z * LS
    if z <= SHZ:
        return HIPZ * LS + (z - HIPZ) * TS
    return HIPZ * LS + (SHZ - HIPZ) * TS + (z - SHZ) * min(TS, 1.0) * 0.82


PIV, PIV2 = Vector((0, 0, NECKZ)), Vector((0, 0, bz(NECKZ)))


def body_w(v):
    return Vector((v.x * WS, v.y * WS, bz(v.z)))


def head_w(v):
    return PIV2 + (Vector(v) - PIV) * HS


parts = [torso] + [o for o in COL.objects if o.type == "MESH" and o is not torso]
missing = [o.name for o in parts if o.name not in PART_BONES]
assert not missing, missing
dg = bpy.context.evaluated_depsgraph_get()
baked = {o: bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
         for o in parts}
for o in parts:
    me = baked[o]
    me.transform(o.matrix_world)
    head_only = PART_BONES[o.name] == ["head"]
    for v in me.vertices:
        v.co = head_w(v.co) if head_only else body_w(v.co)
    o.modifiers.clear()
    o.parent = None
    o.data = me
    o.matrix_world = Matrix.Identity(4)
for n, (h, t, par) in list(B.items()):
    w = lambda p: head_w(p) if p.z >= NECKZ - 1e-6 else body_w(p)
    B[n] = (w(h), w(t), par)
body, rig = rig_parts("Person", parts, B, bias={"hips": 0.6})
ORDER = list(B.keys())

# ------------------------------------------------------------------ animations (in place; the game moves the root)
sc = bpy.context.scene
sc.render.fps = 24
rig.animation_data_create()
rad = math.radians


def down(theta, x=0.0):
    t = rad(theta)
    return (x, -math.sin(t), -math.cos(t))


STAND = {
    "thigh.L": down(-3, 0.03), "shin.L": down(-5), "foot.L": (0, -1, -0.35),
    "thigh.R": down(-3, -0.03), "shin.R": down(-5), "foot.R": (0, -1, -0.35),
    "upper_arm.L": (0.28, 0.02, -1), "forearm.L": (0.15, -0.3, -1), "hand.L": (0.1, -0.2, -1),
    "upper_arm.R": (-0.28, 0.02, -1), "forearm.R": (-0.15, -0.3, -1), "hand.R": (-0.1, -0.2, -1),
}


def action(name):
    a = bpy.data.actions.new(name)
    a.use_fake_user = True
    rig.animation_data.action = a
    return a


def pose(frame, dirs, lift=0.0, tw=None):
    set_pose(rig, dirs, ORDER, extra=tw)
    rig.pose.bones["root"].location = (0, 0, lift * LS)
    key_pose(rig, frame)
    rig.pose.bones["root"].keyframe_insert("location", frame=frame)


def with_(base, **kw):
    d = dict(base)
    for k, v in kw.items():
        d[k.replace("__", ".")] = v
    return d


def twists(t):
    """counter-rotate pelvis and shoulders by t degrees (t>0: left hip forward). Children inherit roll, so each
    bone gets only the difference it needs; thighs and neck are un-twisted so knees and face point ahead."""
    return {"hips": ("Y", -t), "spine": ("Y", 0.5 * t), "chest": ("Y", 1.6 * t), "neck": ("Y", -0.6 * t),
            "thigh.L": ("Y", t), "thigh.R": ("Y", t)}


def gait(phase, amp=38, knee=80, lean=0.14, arm=38, arms_out=False, twist=8, sway=0.04, elbow=80, stance=12):
    """Human gait. Left leg phase phi = 2*pi*phase; thigh angle th > 0 = leg in front.
    Heel strike at phi = 90 deg, toe-off near phi = -70 deg. Knee: small loading bend after heel strike,
    big fold just after toe-off. Arms swing opposite to the legs with bent elbows; pelvis tilts and twists."""
    pL = 2 * math.pi * phase
    d = {"hips": (sway * math.cos(pL), 0, 1), "spine": (-0.3 * sway * math.cos(pL), -lean, 1),
         "chest": (0, -lean * 0.35, 1), "head": (0, lean * 0.55, 1)}
    for side, off, sx in (("L", 0.0, 1), ("R", math.pi, -1)):
        phi = pL + off
        th = amp * math.sin(phi) + 4
        swing = max(0.0, math.cos(phi + rad(40))) ** 1.4
        load = max(0.0, math.cos(phi - rad(125))) ** 3
        bend = stance + knee * swing + 0.14 * knee * load
        d["thigh." + side] = down(th, sx * 0.035)
        d["shin." + side] = down(th - bend)
        up = max(0.0, math.cos(phi - rad(80))) ** 4          # toes up at heel strike
        push = max(0.0, math.cos(phi + rad(75))) ** 5        # toes down at push-off
        fs = Vector((0, -1, -0.32 + 0.6 * up - 0.95 * push)).normalized()
        fw = Vector(down(th - bend + 72)).normalized()
        w = swing * 0.8
        d["foot." + side] = tuple(fs * (1 - w) + fw * w)
        if arms_out:
            d["upper_arm." + side] = (sx * 1, -0.1, 0.12 + 0.1 * math.sin(phi))
            d["forearm." + side] = (sx * 1, -0.05, 0.15)
            d["hand." + side] = (sx * 1, -0.05, 0.15)
        else:
            pa = phi + math.pi
            ua = arm * math.sin(pa) - 3
            e = elbow + 0.3 * elbow * max(0.0, math.sin(pa))
            d["upper_arm." + side] = (sx * 0.2,) + down(ua)[1:]
            d["forearm." + side] = (sx * 0.12,) + down(ua + e)[1:]
            d["hand." + side] = (sx * 0.1,) + down(ua + e + 8)[1:]
    return d, twists(twist * math.sin(pL))


def loop(name, n, fn, step=1):
    action(name)
    for f in range(1, n + 2, step):
        ph = ((f - 1) % n) / n
        d, lift, tw = fn(ph)
        pose(f, d, lift, tw)


def gloop(name, n, bob, base, **kw):
    def fn(ph):
        d, tw = gait(ph, **kw)
        return d, base - bob * math.cos(4 * math.pi * ph), tw
    loop(name, n, fn)


# locomotion
action("Idle")
for f, b in ((1, 0), (13, 1), (25, 0), (37, 1), (49, 0)):
    pose(f, with_(STAND, spine=(0, -0.03, 1), chest=(0, 0.02 - 0.03 * b, 1), head=(0.02 * b, -0.05, 1),
                  thigh__L=down(4, 0.05), shin__L=down(-6 - 4 * b), thigh__R=down(-2, -0.05), shin__R=down(-6 - 4 * b),
                  upper_arm__L=(0.3, 0.05 * b, -1), upper_arm__R=(-0.3, 0.05 * b, -1)), -0.01 * b,
         {"hips": ("Y", 3 * b - 1.5), "chest": ("Y", -3 * b + 1.5)})
gloop("Walk", 28, 0.012, -0.006, amp=24, knee=55, lean=0.04, arm=20, elbow=22, twist=6, sway=0.05, stance=5)
gloop("Run", 16, 0.032, -0.03, amp=42, knee=95, lean=0.15, arm=40, elbow=85, twist=10, sway=0.035, stance=14)
gloop("Sprint", 13, 0.042, -0.045, amp=53, knee=115, lean=0.28, arm=58, elbow=88, twist=12, sway=0.03, stance=16)


def airplane(ph):
    d, tw = gait(ph, amp=34, knee=75, lean=0.1, arms_out=True, twist=4)
    d["spine"] = (0.25 * math.sin(math.pi * ph), -0.1, 1)
    return d, -0.015 + 0.03 * abs(math.sin(2 * math.pi * ph)), tw


loop("Airplane", 16, airplane)

# kicks: plant the left foot, fold the right leg back, swing through the ball with the hips, hop on the follow-through
ready = with_(STAND, spine=(0, -0.1, 1), thigh__L=down(12, 0.05), shin__L=down(-14), thigh__R=down(-2, -0.05),
              shin__R=down(-18), foot__L=(0, -1, -0.3), foot__R=(0, -1, -0.3),
              upper_arm__L=(0.4, -0.1, -1), forearm__L=(0.2, -0.7, -0.7), upper_arm__R=(-0.4, -0.1, -1),
              forearm__R=(-0.2, -0.7, -0.7))
plant = with_(ready, thigh__L=down(28, 0.06), shin__L=down(8), foot__L=(0, -1, -0.15),
              thigh__R=down(-28, -0.06), shin__R=down(-70), foot__R=(0, -0.2, -1), spine=(0.04, -0.12, 1),
              upper_arm__L=(0.8, -0.3, -0.3), forearm__L=(0.7, -0.6, 0.1), upper_arm__R=(-0.5, 0.35, -0.8))
windup = with_(plant, thigh__L=down(12, 0.07), shin__L=down(-14), foot__L=(0, -1, -0.3),
               thigh__R=down(-48, -0.07), shin__R=down(-128), foot__R=(0, 0.2, 1), spine=(0.08, -0.02, 1),
               chest=(0.05, 0.02, 1), head=(0, -0.3, 1),
               upper_arm__L=(0.95, -0.2, 0.3), forearm__L=(0.75, -0.55, 0.35), hand__L=(0.7, -0.5, 0.4),
               upper_arm__R=(-0.55, 0.55, -0.6), forearm__R=(-0.3, 0.1, -0.95), hand__R=(-0.3, 0.1, -0.95))
contact = with_(windup, thigh__R=down(38, -0.03), shin__R=down(24), foot__R=(0, -0.5, -0.86), spine=(0.03, -0.16, 1),
                head=(0, -0.35, 1), upper_arm__L=(0.9, 0.15, 0.3), upper_arm__R=(-0.6, -0.5, -0.6),
                forearm__R=(-0.3, -0.7, -0.5))
follow = with_(contact, thigh__R=down(88, -0.02), shin__R=down(72), foot__R=(0, -0.9, 0.3), spine=(0.0, 0.05, 1),
               thigh__L=down(-5, 0.07), shin__L=down(-25), foot__L=(0, -0.5, -0.9), head=(0, -0.1, 1),
               upper_arm__L=(0.85, 0.35, 0.3), upper_arm__R=(-0.5, -0.7, -0.4))
land = with_(ready, thigh__R=down(24, -0.04), shin__R=down(-6), thigh__L=down(-18, 0.05), shin__L=down(-45),
             foot__L=(0, -0.4, -0.9), spine=(0, -0.12, 1))
action("Kick")   # contact on frame 9 of 21
pose(1, ready, -0.02); pose(4, plant, -0.03, {"hips": ("Y", -12), "chest": ("Y", 6)})
pose(7, windup, -0.02, {"hips": ("Y", -26), "chest": ("Y", 12)})
pose(9, contact, -0.045, {"hips": ("Y", 5), "chest": ("Y", -4)})
pose(12, follow, 0.045, {"hips": ("Y", 24), "chest": ("Y", -14)})
pose(16, land, -0.03, {"hips": ("Y", 10), "chest": ("Y", -6)})
pose(21, ready, -0.02)
# side-foot pass: open the right hip, sweep the inside of the foot through, contact on frame 7 of 14
action("Pass")
p_back = with_(ready, thigh__R=down(-28, -0.13), shin__R=down(-58), foot__R=(-0.8, -0.3, -0.2),
               thigh__L=down(16, 0.06), shin__L=down(-10), spine=(0.03, -0.14, 1), head=(0, -0.28, 1),
               upper_arm__L=(0.75, -0.2, -0.5), forearm__L=(0.6, -0.6, -0.1), upper_arm__R=(-0.6, 0.15, -0.7))
p_hit = with_(p_back, thigh__R=down(26, 0.03), shin__R=down(20), foot__R=(-0.88, -0.45, 0.05), spine=(0, -0.12, 1),
              upper_arm__L=(0.7, -0.05, -0.5), upper_arm__R=(-0.6, -0.25, -0.7))
p_fol = with_(p_hit, thigh__R=down(40, 0.07), shin__R=down(32), foot__R=(-0.8, -0.55, 0.1), spine=(0, -0.08, 1))
pose(1, ready, -0.02); pose(4, p_back, -0.03, {"hips": ("Y", -14), "chest": ("Y", 6)})
pose(7, p_hit, -0.035, {"hips": ("Y", 6)}); pose(10, p_fol, -0.025, {"hips": ("Y", 12), "chest": ("Y", -6)})
pose(14, ready, -0.02)

# celebrations / emotions
action("Celebrate")
crouch = with_(STAND, thigh__L=down(45, 0.08), shin__L=down(-40), thigh__R=down(45, -0.08), shin__R=down(-40),
               spine=(0, -0.2, 1), upper_arm__L=(0.35, 0.3, -1), upper_arm__R=(-0.35, 0.3, -1))
up = {"upper_arm.L": (0.45, 0.0, 1), "forearm.L": (0.25, -0.1, 1), "hand.L": (0.2, -0.1, 1),
      "upper_arm.R": (-0.45, 0.0, 1), "forearm.R": (-0.25, -0.1, 1), "hand.R": (-0.2, -0.1, 1),
      "spine": (0, 0.08, 1), "head": (0, 0.25, 1),
      "thigh.L": down(25, 0.06), "shin.L": down(-55), "thigh.R": down(-5, -0.06), "shin.R": down(-35),
      "foot.L": (0, -1, -0.6), "foot.R": (0, -1, -0.6)}
pose(1, crouch, -0.1); pose(8, up, 0.32); pose(14, up, 0.25); pose(19, crouch, -0.1); pose(25, crouch, -0.1)
action("Sad")   # hands on head
for f, b in ((1, 0), (21, 1), (41, 0)):
    pose(f, with_(STAND, head=(0, -0.45 - 0.1 * b, 1), spine=(0, -0.08, 1),
                  upper_arm__L=(0.75, -0.25, 0.55), forearm__L=(-0.55, -0.1, 0.75), hand__L=(-0.6, 0.1, 0.4),
                  upper_arm__R=(-0.75, -0.25, 0.55), forearm__R=(0.55, -0.1, 0.75), hand__R=(0.6, 0.1, 0.4)))
action("Clap")
for f, c in ((1, 0), (4, 1), (7, 0), (10, 1), (13, 0)):
    pose(f, with_(STAND, upper_arm__L=(0.35, -0.55, -0.65), forearm__L=(-0.25 * c - 0.05, -0.9, 0.35),
                  hand__L=(-0.3 * c, -0.9, 0.3),
                  upper_arm__R=(-0.35, -0.55, -0.65), forearm__R=(0.25 * c + 0.05, -0.9, 0.35),
                  hand__R=(0.3 * c, -0.9, 0.3), head=(0, 0.1, 1)))
action("Wave")
for f, w in ((1, -1), (7, 1), (13, -1), (19, 1), (25, -1)):
    pose(f, with_(STAND, upper_arm__R=(-0.6, -0.1, 0.8), forearm__R=(-0.1 + 0.45 * w, -0.1, 1),
                  hand__R=(-0.1 + 0.5 * w, -0.1, 1), head=(0, 0.1, 1)))
SIT = with_(STAND, thigh__L=down(88, 0.06), shin__L=down(5), thigh__R=down(88, -0.06), shin__R=down(5),
            foot__L=(0, -1, -0.2), foot__R=(0, -1, -0.2), spine=(0, -0.05, 1),
            upper_arm__L=(0.25, -0.35, -1), forearm__L=(0.1, -1, -0.2), upper_arm__R=(-0.25, -0.35, -1),
            forearm__R=(-0.1, -1, -0.2))
action("Sit")
pose(1, SIT, -0.29); pose(25, with_(SIT, head=(0.05, -0.05, 1)), -0.29); pose(49, SIT, -0.29)
action("SitCheer")
for f, b in ((1, 0), (7, 1), (13, 0), (19, 1), (25, 0)):
    pose(f, with_(SIT, upper_arm__L=(0.5, -0.1 * b, 0.9), forearm__L=(0.3, -0.1, 1), hand__L=(0.3, -0.1, 1),
                  upper_arm__R=(-0.5, -0.1 * b, 0.9), forearm__R=(-0.3, -0.1, 1), hand__R=(-0.3, -0.1, 1),
                  head=(0, 0.2, 1)), -0.29 + 0.03 * b)
action("Pedal")   # rickshaw puller
for f in range(1, 18, 2):
    ph = (f - 1) / 16
    d = with_(SIT, spine=(0, -0.3, 1), upper_arm__L=(0.25, -0.9, -0.35), forearm__L=(0.1, -1, 0.0),
              upper_arm__R=(-0.25, -0.9, -0.35), forearm__R=(-0.1, -1, 0.0))
    for side, off in (("L", 0), ("R", 0.5)):
        a = 2 * math.pi * (ph + off)
        d["thigh." + side] = down(70 + 22 * math.sin(a), 0.05 if side == "L" else -0.05)
        d["shin." + side] = down(-10 + 25 * math.cos(a))
    pose(f, d, -0.18)

# keeper
action("KeeperReady")
for f, sw in ((1, 0), (11, 1), (21, 0), (31, -1), (41, 0)):
    pose(f, with_(STAND, thigh__L=down(35, 0.16), shin__L=down(-30), thigh__R=down(35, -0.16), shin__R=down(-30),
                  spine=(0.03 * sw, -0.25, 1), head=(0, -0.05, 1),
                  upper_arm__L=(0.8, -0.35, -0.4), forearm__L=(0.5, -0.8, 0.1), hand__L=(0.4, -0.8, 0.3),
                  upper_arm__R=(-0.8, -0.35, -0.4), forearm__R=(-0.5, -0.8, 0.1), hand__R=(-0.4, -0.8, 0.3)), -0.08)
HOLD = with_(STAND, upper_arm__L=(0.3, -0.75, -0.55), forearm__L=(-0.55, -0.8, 0.25), hand__L=(-0.6, -0.6, 0.3),
             upper_arm__R=(-0.3, -0.75, -0.55), forearm__R=(0.55, -0.8, 0.25), hand__R=(0.6, -0.6, 0.3),
             spine=(0, -0.05, 1), head=(0, -0.1, 1))
action("KeeperHold")
pose(1, HOLD); pose(13, with_(HOLD, spine=(0, -0.09, 1)), -0.01); pose(25, HOLD)
action("Throw")   # underarm roll, release on frame 10
pose(1, HOLD)
pose(6, with_(STAND, thigh__L=down(20, 0.05), shin__L=down(-25), spine=(0, -0.25, 1),
              upper_arm__R=(-0.3, 0.8, -0.4), forearm__R=(-0.2, 0.7, -0.6), upper_arm__L=(0.5, -0.6, -0.5)), -0.08)
pose(10, with_(STAND, thigh__L=down(35, 0.05), shin__L=down(-35), thigh__R=down(-20, -0.05), spine=(0, -0.45, 1),
               upper_arm__R=(-0.2, -0.9, -0.4), forearm__R=(-0.1, -1, 0.1), upper_arm__L=(0.6, 0.3, -0.6)), -0.15)
pose(16, with_(ready, spine=(0, -0.2, 1)), -0.05); pose(22, STAND)
for nm, s in (("DiveL", 1), ("DiveR", -1)):
    action(nm)
    d0 = with_(STAND, thigh__L=down(35, 0.16), shin__L=down(-30), thigh__R=down(35, -0.16), shin__R=down(-30),
               spine=(0, -0.25, 1))
    pose(1, d0, -0.08)
    stretch = {"hips": (s * 0.95, 0, 0.3), "spine": (s * 1, 0, 0.15), "chest": (s * 1, 0, 0.1),
               "head": (s * 1, -0.1, 0.2),
               "upper_arm.L": (s * 1, -0.2, 0.25 if s > 0 else 0.6), "forearm.L": (s * 1, -0.2, 0.3),
               "upper_arm.R": (s * 1, -0.2, 0.6 if s > 0 else 0.25), "forearm.R": (s * 1, -0.2, 0.3),
               "thigh.L": (-s * 1, 0, -0.35 if s > 0 else -0.1), "shin.L": (-s * 1, 0, -0.3),
               "thigh.R": (-s * 1, 0, -0.1 if s > 0 else -0.35), "shin.R": (-s * 1, 0, -0.3)}
    pose(7, stretch, 0.0); pose(14, stretch, -0.5); pose(24, stretch, -0.55)

# tackles
action("Tackle")   # standing poke
lunge = with_(STAND, thigh__R=down(55, -0.08), shin__R=down(40), foot__R=(0, -1, 0.2), thigh__L=down(-25, 0.05),
              shin__L=down(-60), spine=(0, -0.35, 1), upper_arm__L=(0.7, 0.3, -0.5), upper_arm__R=(-0.7, -0.3, -0.5))
pose(1, ready); pose(5, lunge, -0.12); pose(10, lunge, -0.12); pose(15, ready)
action("Slide")    # sliding tackle: drop onto the left hip, right leg extended
slide = {"hips": (0.25, 0.35, 0.9), "spine": (0.25, 0.55, 0.8), "chest": (0.1, 0.4, 0.9), "head": (0, -0.2, 1),
         "thigh.R": down(85, -0.05), "shin.R": down(88), "foot.R": (0, -0.7, 0.7),
         "thigh.L": down(60, 0.1), "shin.L": down(-30), "foot.L": (0, -1, 0),
         "upper_arm.L": (0.8, 0.5, -0.4), "forearm.L": (0.3, 0.3, -1), "upper_arm.R": (-0.8, -0.2, 0.0),
         "forearm.R": (-0.8, -0.3, 0.3)}
pose(1, ready); pose(4, slide, -0.42); pose(13, slide, -0.45); pose(19, with_(crouch, spine=(0, -0.3, 1)), -0.12)
pose(24, STAND)
action("Stumble")  # tackled: trip forward, catch balance
trip = with_(STAND, spine=(0, -0.85, 0.55), head=(0, -0.3, 1), thigh__L=down(40, 0.06), shin__L=down(-20),
             thigh__R=down(-35, -0.06), shin__R=down(-75), upper_arm__L=(0.4, -0.9, -0.3), upper_arm__R=(-0.4, -0.9, -0.3),
             forearm__L=(0.3, -1, 0.1), forearm__R=(-0.3, -1, 0.1))
pose(1, STAND); pose(5, trip, -0.08); pose(10, with_(trip, spine=(0, -0.95, 0.35)), -0.22); pose(18, crouch, -0.1)
pose(24, STAND)

# ------------------------------------------------------------------ export (Draco-compressed GLB)
rig.animation_data.action = bpy.data.actions["Idle"]
sc.frame_set(1)


def colors_of(m):
    nodes = m.node_tree.nodes
    ramp = [n for n in nodes if n.type == "VALTORGB"]
    if ramp:
        return tuple(ramp[0].color_ramp.elements[1].color), False
    em = [n for n in nodes if n.type == "EMISSION"]
    return tuple(em[0].inputs[0].default_value), True


for i, m in enumerate(list(body.data.materials)):
    col, unlit = colors_of(m)
    nm = m.name
    m.name = nm + "_toon"
    g = bpy.data.materials.new(nm)
    g.name = nm
    g.use_nodes = True
    p = g.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = col
    p.inputs["Roughness"].default_value = 1.0
    if unlit:
        p.inputs["Emission Color"].default_value = col
        p.inputs["Emission Strength"].default_value = 1.0
    g.use_backface_culling = m.use_backface_culling
    body.data.materials[i] = g

for o in bpy.context.view_layer.objects:
    o.select_set(False)
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_skins=True,
                          export_animations=True, export_yup=True, export_apply=False,
                          export_animation_mode="ACTIONS", export_draco_mesh_compression_enable=True,
                          export_draco_mesh_compression_level=6)
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
dims = [round(max(v.co[i] for v in body.data.vertices), 3) for i in range(3)]
print("PERSON", NAME, "verts", len(body.data.vertices), "tris", tris, "height", dims[2], "bones", len(B),
      "actions", len(bpy.data.actions), "->", OUT, os.path.getsize(OUT))
