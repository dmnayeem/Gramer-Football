"""Game-ready Bangladeshi village kid (toon), rigged + animated, exported to GLB for the browser game.
Run:  blender -b --python kid.py -- boy|girl
Faces -Y in Blender (= +Z in glTF / three.js). Shirt/Shorts materials are recoloured per team in the game."""
import bpy, bmesh, math, random, sys
from mathutils import Vector

KID = (sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else globals().get("KID", "boy"))
OUT = r"D:\Install File CC\anime game\gramer-goll\public\models\kid_%s.glb" % KID
SUBD_CAP = 1
KIT = r"D:\Install File CC\anime game\toonkit\toonkit.py"
exec(compile(open(KIT, encoding="utf-8").read(), KIT, "exec"))
kit_init("Kid", wipe=True)
random.seed(7 if KID == "boy" else 11)
MARK.clear()
GIRL = KID == "girl"

SKIN = toon3("Skin", "#f0c096", "#d79d70", "#a96f47", 0.25, 0.85)
HAIR = toon3("Hair", "#3c3a48", "#1d1b24", "#0d0c12", 0.4, 0.86)
SHIRT = toon3("Shirt", "#ffffff", "#f2f2f2", "#b8bcc6", 0.32, 0.84)      # team colour in game
SHORTS = toon3("Shorts", "#3a4a78", "#2c3a62", "#1a2340", 0.32, 0.84)   # team colour in game
SOLE = toon("Sole", "#5a3a2a", "#3a2418")
RIBBON = toon("Ribbon", "#e03a4a", "#a01f30")
EYE_W = flat("EyeWhite", "#ffffff")
IRIS = flat("Iris", "#3b2418")
PUPIL = flat("Pupil", "#120b08")
LASH = flat("Lash", "#15121a")
MOUTH = flat("MouthOpen", "#7a2e36")
TEETH = flat("Teeth", "#ffffff")

# ------------------------------------------------------------------ head (kids: big head, short body)
HC, HR = Vector((0, 0, 1.16)), 0.125
bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=HR, location=HC)
head = bpy.context.active_object
head.name = "Head"
for v in head.data.vertices:
    x, y, z = v.co
    if z < 0:
        t = -z / HR
        x *= 1 - 0.3 * t ** 1.5
        y *= 1 - 0.12 * t
    v.co = Vector((x, y * 0.95, z * 1.04))
finish(head, SKIN, 0.004, bones=["head"])
for s in (1, -1):
    ball("Ear" + ("L" if s > 0 else "R"), (s * 0.12, 0.012, 1.15), 0.024, (0.45, 0.8, 1.0), SKIN, seg=12, bones=["head"])

EX, EZ = 0.047, 1.142
for s in (1, -1):
    tg = "L" if s > 0 else "R"
    x = s * EX
    decal("EyeW" + tg, head, (x, EZ), 0.027, 1.0, 1.0, EYE_W, 0.0016, verts=20, bones=["head"])
    decal("Iris" + tg, head, (x - s * 0.002, EZ - 0.002), 0.021, 0.8, 1.05, IRIS, 0.0029, verts=20, bones=["head"])
    decal("Pupil" + tg, head, (x - s * 0.002, EZ - 0.002), 0.010, 0.8, 1.1, PUPIL, 0.0042, verts=12, bones=["head"])
    decal("Shine" + tg, head, (x + s * 0.005, EZ + 0.009), 0.006, 1, 1, EYE_W, 0.0055, verts=8, bones=["head"])
    decal("Lash" + tg, head, (x, EZ + 0.024), 0.031, 1.0, 0.17 if GIRL else 0.12, LASH, 0.0062,
          rot_y=-s * 10, verts=12, bones=["head"])
    decal("Brow" + tg, head, (x + s * 0.002, EZ + 0.05), 0.022, 1.0, 0.14, LASH, 0.0016,
          rot_y=-s * 6, verts=10, bones=["head"])
    if GIRL:
        decal("Blush" + tg, head, (s * 0.07, 1.112), 0.016, 1.3, 0.6, flat("Blush", "#e98a7a"), 0.0012,
              verts=12, bones=["head"])
mo = decal("Mouth", head, (0, 1.068), 0.018, 1.1, 0.8, MOUTH, 0.0016, verts=16, bones=["head"])
for v in mo.data.vertices:
    if v.co.y > 0:
        v.co.y *= 0.15
decal("Teeth", head, (0, 1.0725), 0.0145, 1.05, 0.22, TEETH, 0.0026, verts=10, bones=["head"])

# hair cap
HAIR_C = Vector((0, 0.01, 1.175))
bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.137, location=HAIR_C)
cap = bpy.context.active_object
cap.name = "HairCap"
bm = bmesh.new()
bm.from_mesh(cap.data)
kill = [v for v in bm.verts if (v.co.y < -0.03 and v.co.z < 0.04)
        or v.co.z < (-0.11 if v.co.y > 0.03 else -0.06)
        or (abs(v.co.x) > 0.105 and v.co.z < 0.0 and v.co.y < 0.03)]
bmesh.ops.delete(bm, geom=kill, context="VERTS")
bm.to_mesh(cap.data)
bm.free()
finish(cap, HAIR, 0.004, bones=["head"])
cap.modifiers.new("Thick", "SOLIDIFY").thickness = 0.006
cap.modifiers.move(len(cap.modifiers) - 1, 0)


def sph(az, el, r):
    az, el = math.radians(az), math.radians(el)
    return HAIR_C + Vector((math.sin(az) * math.cos(el) * r, -math.cos(az) * math.cos(el) * r, math.sin(el) * r))


# bangs (both): soft tufts over the forehead, parted to one side
for k, az in enumerate((-48, -30, -14, 2, 18, 34, 50)):
    base = sph(az, 50, 0.128)
    tip = sph(az * 1.12 + 6, 12 + abs(az) * -0.12, 0.145) + Vector((0, 0, -0.005))
    limb("Bang%d" % k, tip, base, 0.004, 0.032, HAIR, verts=8, outline=0.003, subd=1, bones=["head"])
if not GIRL:   # boy: fluffy messy tufts all round
    i = 0
    for el, n in ((70, 6), (45, 10), (20, 11), (-5, 8)):
        for k in range(n):
            az = 360 * k / n + random.uniform(-14, 14)
            a = ((az + 180) % 360) - 180
            if abs(a) < 70 and el < 55:
                continue
            base = sph(az, el, 0.118)
            outw = (base - HAIR_C).normalized()
            d = (outw + Vector((0, 0.35, -0.25 if el < 40 else 0.15))).normalized()
            limb("Tuft%d" % i, base, base + d * random.uniform(0.045, 0.07), 0.042, 0.006, HAIR, verts=8,
                 outline=0.003, subd=1, bones=["head"])
            i += 1
else:          # girl: long ponytail with a red ribbon
    root = sph(180, 15, 0.13)
    ball("Scrunchie", root + Vector((0, 0.012, 0)), 0.03, (1, 0.8, 1), RIBBON, seg=12, bones=["head"])
    tube("Ponytail", [root + Vector((0, 0.02, 0)), root + Vector((0, 0.09, -0.08)), root + Vector((0, 0.1, -0.2)),
                      root + Vector((0, 0.08, -0.31))], [0.04, 0.05, 0.038, 0.008], HAIR, verts=10, bones=["head"])
    for s in (1, -1):   # side locks framing the face
        top = sph(s * 75, 25, 0.13)
        limb("Lock" + ("L" if s > 0 else "R"), top, top + Vector((s * 0.008, -0.01, -0.12)), 0.025, 0.006, HAIR,
             verts=8, outline=0.003, bones=["head"])

# ------------------------------------------------------------------ body (shorter kid proportions)
tube("Neck", [(0, 0.006, 0.93), (0, 0.009, 1.0), (0, 0.012, 1.07)], [0.03, 0.028, 0.027], SKIN, verts=10,
     bones=["neck", "head", "chest"])
prof = [(0.64, 0.092, 0.072, 0.0), (0.72, 0.085, 0.064, 0.0), (0.81, 0.09, 0.066, 0.0),
        (0.88, 0.098, 0.068, -0.003), (0.925, 0.103, 0.064, 0.0), (0.95, 0.096, 0.055, 0.004),
        (0.975, 0.045, 0.038, 0.007)]
torso = tube("Torso", [(0, y, z) for z, rx, ry, y in prof], [(rx, ry) for z, rx, ry, y in prof], SHIRT,
             n=4, verts=18, bones=["hips", "spine", "chest", "neck", "shoulder.L", "shoulder.R"])
tube("ShortsHip", [(0, 0.0, 0.70), (0, 0.0, 0.65), (0, 0.004, 0.60)], [(0.092, 0.072), (0.1, 0.077), (0.106, 0.081)],
     SHORTS, verts=18, cap_start=False, bones=["hips", "thigh.L", "thigh.R"])

for s in (1, -1):
    tg = "L" if s > 0 else "R"
    hip, knee, ank = Vector((s * 0.062, 0, 0.66)), Vector((s * 0.06, -0.01, 0.35)), Vector((s * 0.058, 0.008, 0.07))
    thigh = hip.lerp(knee, 0.5)
    calf = knee.lerp(ank, 0.32) + Vector((0, 0.007, 0))
    LB = ["hips", "thigh." + tg, "shin." + tg, "foot." + tg]
    tube("Leg" + tg, [hip, thigh, knee, calf, ank], [0.058, 0.05, 0.037, 0.043, 0.025], SKIN, side=(s, 0, 0),
         verts=12, bones=LB)
    low = 0.95 if GIRL else 0.5        # girl: 3/4 pants below the knee, boy: half-pant
    pts = [hip + Vector((0, 0, 0.03)), hip.lerp(knee, 0.3), hip.lerp(knee, min(low, 0.9))]
    rads = [0.072, 0.068, 0.062]
    if GIRL:
        pts.append(knee.lerp(ank, 0.22))
        rads.append(0.05)
    tube("Pant" + tg, pts, rads, SHORTS, side=(s, 0, 0), verts=14, cap_start=False, cap_end=False,
         bones=["hips", "thigh." + tg] + (["shin." + tg] if GIRL else []))
    ax, ay = ank.x, ank.y
    FB = ["foot." + tg, "toe." + tg, "shin." + tg]
    tube("Foot" + tg, [(ax, ay + 0.03, 0.035), (ax, ay - 0.01, 0.033), (ax + s * 0.004, ay - 0.06, 0.026),
                       (ax + s * 0.006, ay - 0.09, 0.018)],
         [(0.03, 0.034), (0.034, 0.03), (0.032, 0.022), (0.016, 0.012)], SKIN, side=(1, 0, 0), verts=10, bones=FB)
    if GIRL:   # sandals: sole + strap
        box("Sole" + tg, (ax + s * 0.003, ay - 0.028, 0.005), (0.06, 0.135, 0.01), SOLE, outline=0)
        PART_BONES["Sole" + tg] = ["foot." + tg, "toe." + tg]
        tube("Strap" + tg, [(ax - 0.034, ay - 0.04, 0.008), (ax, ay - 0.045, 0.04), (ax + 0.034, ay - 0.04, 0.008)],
             [0.007, 0.007, 0.007], SOLE, verts=6, outline=0, bones=["foot." + tg])
    MARK["leg" + tg] = (hip, knee, ank, Vector((ax, ay - 0.05, 0.026)), Vector((ax, ay - 0.09, 0.018)))

for s in (1, -1):
    tg = "L" if s > 0 else "R"
    sh, el, wr = Vector((s * 0.1, 0.006, 0.935)), Vector((s * 0.19, 0.014, 0.835)), Vector((s * 0.265, 0.0, 0.735))
    AB = ["shoulder." + tg, "upper_arm." + tg, "forearm." + tg, "hand." + tg]
    tube("Arm" + tg, [sh, sh.lerp(el, 0.5), el, el.lerp(wr, 0.4), wr], [0.032, 0.029, 0.025, 0.024, 0.019], SKIN,
         side=(0, 1, 0), verts=10, bones=AB)
    ad = (el - sh).normalized()
    if GIRL:    # t-shirt sleeve
        p1 = ad.cross(Vector((0, 1, 0))).normalized()
        p2 = ad.cross(p1).normalized()
        ellipsoid("Sleeve" + tg, sh.lerp(el, 0.2), p1 * 0.048, p2 * 0.045, ad * 0.055, SHIRT,
                  bones=["shoulder." + tg, "upper_arm." + tg])
    else:       # sando genji: strap over the shoulder
        tube("Strap" + tg, [(s * 0.05, 0.05, 0.93), (s * 0.075, 0.0, 0.965), (s * 0.05, -0.05, 0.93)],
             [0.018, 0.018, 0.018], SHIRT, verts=8, outline=0.002, bones=["chest", "shoulder." + tg])
    MARK["arm" + tg] = (sh, el, wr)
    hand(tg, wr, (s * 0.62, -0.08, -0.78), (-s * 0.55, 0.0, -0.45), (0, -1, 0), 12, 5, SKIN)

# ------------------------------------------------------------------ skeleton + rig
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

parts = [torso] + [o for o in COL.objects if o.type == "MESH" and o is not torso]
missing = [o.name for o in parts if o.name not in PART_BONES]
assert not missing, missing
body, rig = rig_parts("Kid", parts, B, bias={"hips": 0.6})
ORDER = list(B.keys())

# ------------------------------------------------------------------ animations (in place; the game moves the root)
sc = bpy.context.scene
sc.render.fps = 24
rig.animation_data_create()


def rad(d):
    return math.radians(d)


def down(theta, x=0.0):
    t = rad(theta)
    return (x, -math.sin(t), -math.cos(t))


STAND = {
    "thigh.L": down(-3, 0.03), "shin.L": down(-5), "foot.L": (0, -1, -0.35),
    "thigh.R": down(-3, -0.03), "shin.R": down(-5), "foot.R": (0, -1, -0.35),
    "upper_arm.L": (0.3, 0.02, -1), "forearm.L": (0.15, -0.3, -1), "hand.L": (0.1, -0.2, -1),
    "upper_arm.R": (-0.3, 0.02, -1), "forearm.R": (-0.15, -0.3, -1), "hand.R": (-0.1, -0.2, -1),
}


def action(name):
    a = bpy.data.actions.new(name)
    a.use_fake_user = True
    rig.animation_data.action = a
    return a


def pose(frame, dirs, lift=0.0):
    set_pose(rig, dirs, ORDER)
    rig.pose.bones["root"].location = (0, 0, lift)   # root bone: local Z = world up
    key_pose(rig, frame)
    rig.pose.bones["root"].keyframe_insert("location", frame=frame)


def run_dirs(phase, sprint=1.0):
    d = {"spine": (0, -0.14 * sprint, 1), "chest": (0, -0.05, 1), "head": (0, 0.12, 1)}
    for side, off, sx in (("L", 0.0, 1), ("R", 0.5, -1)):
        phi = 2 * math.pi * (phase + off)
        th = 38 * math.sin(phi)
        bend = 20 + 80 * max(0.0, math.cos(phi))
        d["thigh." + side] = down(th, sx * 0.04)
        d["shin." + side] = down(th - bend)
        d["foot." + side] = (0, -1, -0.25 + 0.4 * max(0.0, math.cos(phi)))
        ta = -38 * math.sin(phi)
        d["upper_arm." + side] = (sx * 0.3,) + down(ta)[1:]
        d["forearm." + side] = (sx * 0.1,) + down(ta + 85)[1:]
        d["hand." + side] = (sx * 0.1,) + down(ta + 90)[1:]
    return d


# Idle: relaxed, breathing, light bounce on the balls of the feet
action("Idle")
for f, b in ((1, 0), (13, 1), (25, 0), (37, 1), (49, 0)):
    d = dict(STAND)
    d.update({"spine": (0, -0.03, 1), "chest": (0, 0.02 - 0.03 * b, 1), "head": (0.02 * b, -0.05, 1),
              "thigh.L": down(4, 0.05), "shin.L": down(-6 - 4 * b), "thigh.R": down(-2, -0.05),
              "shin.R": down(-6 - 4 * b),
              "upper_arm.L": (0.32, 0.05 * b, -1), "upper_arm.R": (-0.32, 0.05 * b, -1)})
    pose(f, d, -0.012 * b)

# Run: 16-frame loop (the game scales playback by speed)
action("Run")
for f in range(1, 18, 2):
    ph = ((f - 1) % 16) / 16
    pose(f, run_dirs(ph), 0.03 * abs(math.sin(2 * math.pi * ph)) - 0.015)

# Kick: right foot, contact on frame 9
action("Kick")
ready = dict(STAND)
ready.update({"spine": (0, -0.08, 1), "thigh.L": down(8, 0.04), "shin.L": down(-12), "thigh.R": down(-4, -0.04),
              "shin.R": down(-14)})
windup = dict(STAND)
windup.update({"spine": (0.05, -0.05, 1), "chest": (0.08, 0.02, 1), "head": (0, -0.2, 1),
               "thigh.L": down(10, 0.05), "shin.L": down(-8), "foot.L": (0, -1, -0.3),
               "thigh.R": down(-40, -0.06), "shin.R": down(-115), "foot.R": (0, -0.3, 1),
               "upper_arm.L": (0.95, -0.25, 0.15), "forearm.L": (0.8, -0.5, 0.25), "hand.L": (0.7, -0.5, 0.3),
               "upper_arm.R": (-0.6, 0.4, -0.7), "forearm.R": (-0.3, -0.2, -0.95), "hand.R": (-0.3, -0.2, -0.95)})
contact = dict(windup)
contact.update({"thigh.R": down(32, -0.04), "shin.R": down(18), "foot.R": (0, -1, 0.35),
                "spine": (0.03, 0.08, 1), "head": (0, -0.15, 1),
                "upper_arm.L": (0.9, 0.1, 0.35), "upper_arm.R": (-0.55, -0.45, -0.65)})
follow = dict(contact)
follow.update({"thigh.R": down(75, -0.02), "shin.R": down(50), "foot.R": (0, -0.8, 0.6),
               "spine": (0.02, 0.15, 1), "head": (0, -0.05, 1)})
pose(1, ready); pose(6, windup); pose(9, contact); pose(13, follow); pose(19, ready)

# Celebrate: crouch, jump with both arms up, land (loop)
action("Celebrate")
crouch = dict(STAND)
crouch.update({"thigh.L": down(45, 0.08), "shin.L": down(-40), "thigh.R": down(45, -0.08), "shin.R": down(-40),
               "spine": (0, -0.2, 1), "upper_arm.L": (0.35, 0.3, -1), "upper_arm.R": (-0.35, 0.3, -1)})
up = {"upper_arm.L": (0.45, 0.0, 1), "forearm.L": (0.25, -0.1, 1), "hand.L": (0.2, -0.1, 1),
      "upper_arm.R": (-0.45, 0.0, 1), "forearm.R": (-0.25, -0.1, 1), "hand.R": (-0.2, -0.1, 1),
      "spine": (0, 0.08, 1), "head": (0, 0.25, 1),
      "thigh.L": down(25, 0.06), "shin.L": down(-55), "thigh.R": down(-5, -0.06), "shin.R": down(-35),
      "foot.L": (0, -1, -0.6), "foot.R": (0, -1, -0.6)}
pose(1, crouch, -0.1); pose(8, up, 0.32); pose(14, up, 0.25); pose(19, crouch, -0.1); pose(25, crouch, -0.1)

# Keeper: ready crouch, gentle sway
action("KeeperReady")
for f, sw in ((1, 0), (11, 1), (21, 0), (31, -1), (41, 0)):
    d = dict(STAND)
    d.update({"thigh.L": down(35, 0.16), "shin.L": down(-30), "thigh.R": down(35, -0.16), "shin.R": down(-30),
              "spine": (0.03 * sw, -0.25, 1), "head": (0, -0.05, 1),
              "upper_arm.L": (0.8, -0.35, -0.4), "forearm.L": (0.5, -0.8, 0.1), "hand.L": (0.4, -0.8, 0.3),
              "upper_arm.R": (-0.8, -0.35, -0.4), "forearm.R": (-0.5, -0.8, 0.1), "hand.R": (-0.4, -0.8, 0.3)})
    pose(f, d, -0.08)

# Dives: to the character's left (+X) and right (-X)
for nm, s in (("DiveL", 1), ("DiveR", -1)):
    action(nm)
    d0 = dict(STAND)
    d0.update({"thigh.L": down(35, 0.16), "shin.L": down(-30), "thigh.R": down(35, -0.16), "shin.R": down(-30),
               "spine": (0, -0.25, 1)})
    pose(1, d0, -0.08)
    stretch = {"hips": (s * 0.95, 0, 0.3), "spine": (s * 1, 0, 0.15), "chest": (s * 1, 0, 0.1),
               "head": (s * 1, -0.1, 0.2),
               "upper_arm.L": (s * 1, -0.2, 0.25 if s > 0 else 0.6), "forearm.L": (s * 1, -0.2, 0.3),
               "upper_arm.R": (s * 1, -0.2, 0.6 if s > 0 else 0.25), "forearm.R": (s * 1, -0.2, 0.3),
               "thigh.L": (-s * 1, 0, -0.35 if s > 0 else -0.1), "shin.L": (-s * 1, 0, -0.3),
               "thigh.R": (-s * 1, 0, -0.1 if s > 0 else -0.35), "shin.R": (-s * 1, 0, -0.3)}
    pose(7, stretch, 0.0)
    pose(14, stretch, -0.5)
    pose(24, stretch, -0.55)

# Tackle: quick lunge with the right leg
action("Tackle")
lunge = dict(STAND)
lunge.update({"thigh.R": down(55, -0.08), "shin.R": down(40), "foot.R": (0, -1, 0.2),
              "thigh.L": down(-25, 0.05), "shin.L": down(-60), "spine": (0, -0.35, 1),
              "upper_arm.L": (0.7, 0.3, -0.5), "upper_arm.R": (-0.7, -0.3, -0.5)})
pose(1, ready); pose(5, lunge, -0.12); pose(10, lunge, -0.12); pose(15, ready)

# ------------------------------------------------------------------ export
rig.animation_data.action = bpy.data.actions["Idle"]
sc.frame_set(1)


def colors_of(m):
    nodes = m.node_tree.nodes
    ramp = [n for n in nodes if n.type == "VALTORGB"]
    if ramp:
        els = ramp[0].color_ramp.elements
        return tuple(els[1].color), False
    em = [n for n in nodes if n.type == "EMISSION"]
    return tuple(em[0].inputs[0].default_value), True


for i, m in enumerate(list(body.data.materials)):
    col, unlit = colors_of(m)
    g = bpy.data.materials.new(m.name)   # keep the readable name (Shirt, Shorts, Outline ...)
    m.name = m.name + "_toon"
    g.name = g.name.replace(".001", "")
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
import os
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_skins=True,
                          export_animations=True, export_yup=True, export_apply=False,
                          export_animation_mode="ACTIONS")
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
print("KID", KID, "verts", len(body.data.vertices), "tris", tris, "bones", len(B),
      "actions", [a.name for a in bpy.data.actions], "->", OUT)
