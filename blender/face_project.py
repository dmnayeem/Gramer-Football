"""Sharpen an AI model's face: project the original front image onto the front of the head and bake it
into the model's own texture. The image-to-3D texture is soft there; the source image is crisp.
Run:  blender -b --python face_project.py -- <in.glb> <front_image.png> <out.glb> [head_from=0.78] [preview.png]
The image must be the one the model was made from (front view, plain background)."""
import bpy, bmesh, math, sys, os
import numpy as np
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index("--") + 1:]
SRC, IMG, OUT = args[0], args[1], args[2]
HEAD_FROM = float(args[3]) if len(args) > 3 else 0.78
PREVIEW = args[4] if len(args) > 4 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
mesh = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
mw = mesh.matrix_world.copy()
mesh.parent = None
mesh.data.transform(mw)
mesh.matrix_world = Matrix.Identity(4)
me = mesh.data

# ---- face the model to -Y (same tests as ai_static.py)
V = np.array([v.co[:] for v in me.vertices])
z0, z1 = V[:, 2].min(), V[:, 2].max()
H = z1 - z0
mid = V[(V[:, 2] > z0 + 0.5 * H) & (V[:, 2] < z0 + 0.78 * H)]
if np.ptp(mid[:, 1]) > np.ptp(mid[:, 0]):
    me.transform(Matrix.Rotation(math.pi / 2, 4, "Z"))
    V = np.array([v.co[:] for v in me.vertices])
low = V[V[:, 2] < z0 + 0.03 * H]
shin = V[(V[:, 2] > z0 + 0.09 * H) & (V[:, 2] < z0 + 0.13 * H)]
if low[:, 1].mean() > shin[:, 1].mean():
    me.transform(Matrix.Rotation(math.pi, 4, "Z"))
    V = np.array([v.co[:] for v in me.vertices])
me.update()

# ---- the source image and its foreground box
img = bpy.data.images.load(IMG)
W, Hh = img.size
px = np.empty(W * Hh * 4, np.float32)
img.pixels.foreach_get(px)
px = px.reshape(Hh, W, 4)          # row 0 = bottom of the picture
bg = np.median(np.concatenate([px[:8, :, :3].reshape(-1, 3), px[-8:, :, :3].reshape(-1, 3),
                               px[:, :8, :3].reshape(-1, 3), px[:, -8:, :3].reshape(-1, 3)]), axis=0)
fg = np.abs(px[:, :, :3] - bg).max(axis=2) > 0.10
rows = np.where(fg.any(axis=1))[0]
cols = np.where(fg.any(axis=0))[0]
iy0, iy1, ix0, ix1 = rows.min(), rows.max(), cols.min(), cols.max()
# alpha = foreground pulled in by a few pixels, so the background never bleeds onto the head edges
er = fg.copy()
for _ in range(7):
    er[1:, :] &= er[:-1, :]; er[:-1, :] &= er[1:, :]; er[:, 1:] &= er[:, :-1]; er[:, :-1] &= er[:, 1:]
px[:, :, 3] = er.astype(np.float32)
img.pixels.foreach_set(px.ravel())
img.alpha_mode = "STRAIGHT"

# ---- line the model's front silhouette up with the picture: height decides the scale, centres line up
mx0, mx1 = V[:, 0].min(), V[:, 0].max()
s = (iy1 - iy0) / H                 # pixels per metre
cxm, cxi = (mx0 + mx1) / 2, (ix0 + ix1) / 2


# the picture has perspective (the head looks bigger than in a straight front view), so the head is lined up
# by itself: top of the head and head width a little below the top
zT = V[:, 2].max()
d = 0.10 * H
band_m = V[np.abs(V[:, 2] - (zT - d)) < 0.006 * H]
band_m = band_m[np.abs(band_m[:, 0] - cxm) < 0.2 * H]
wm = np.ptp(band_m[:, 0]); cxm_h = (band_m[:, 0].max() + band_m[:, 0].min()) / 2
row = int(iy1 - d * s)
c = np.where(fg[row])[0]
c = c[np.abs(c - cxi) < 0.2 * H * s]
wi = c.max() - c.min(); cxi_h = (c.max() + c.min()) / 2
s_h = wi / wm
# the head width measured on the picture includes hair the model may not have; keep the scale sane
s_h = min(max(s_h, s * 0.9), s * 1.25)
print("HEADFIT scale body", round(s, 1), "head", round(s_h, 1), "centre shift px", round(cxi_h - cxi, 1))


def to_uv(co):
    u = (cxi_h + (co.x - cxm_h) * s_h) / W
    v = (iy1 - (zT - co.z) * s_h) / Hh
    return u, v


# second UV map: the projection
proj = me.uv_layers.new(name="proj")
base = me.uv_layers[0]
me.uv_layers.active = base
mask_col = me.color_attributes.new("mask", "FLOAT_COLOR", "CORNER")
me.calc_normals_split() if hasattr(me, "calc_normals_split") else None
headz = z0 + HEAD_FROM * H
for poly in me.polygons:
    n = poly.normal
    front = max(0.0, min(1.0, (-n.y - 0.25) / 0.45))            # facing the camera
    for li in poly.loop_indices:
        co = me.vertices[me.loops[li].vertex_index].co
        proj.data[li].uv = to_uv(co)
        up = max(0.0, min(1.0, (co.z - headz) / (0.03 * H)))     # head only, soft edge at the neck
        m = front * up
        mask_col.data[li].color = (m, m, m, 1.0)

# ---- material that mixes the soft texture with the sharp projection, baked back into the texture
mat = me.materials[0]
nt = mat.node_tree
texnode = next(n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image and
               any(l.to_socket.name == "Base Color" for l in n.outputs[0].links))
orig = texnode.image
TW, TH = orig.size
uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = base.name
nt.links.new(uvn.outputs[0], texnode.inputs[0])
pt = nt.nodes.new("ShaderNodeTexImage"); pt.image = img; pt.extension = "CLIP"; pt.interpolation = "Cubic"
pu = nt.nodes.new("ShaderNodeUVMap"); pu.uv_map = "proj"
nt.links.new(pu.outputs[0], pt.inputs[0])
ca = nt.nodes.new("ShaderNodeVertexColor"); ca.layer_name = "mask"
mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
nt.links.new(ca.outputs[0], mul.inputs[0])
nt.links.new(pt.outputs[1], mul.inputs[1])
nt.links.new(mul.outputs[0], mix.inputs["Factor"])
nt.links.new(texnode.outputs[0], mix.inputs[6])
nt.links.new(pt.outputs[0], mix.inputs[7])
em = nt.nodes.new("ShaderNodeEmission")
nt.links.new(mix.outputs[2], em.inputs[0])
outn = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
bsdf_link = outn.inputs[0].links[0].from_socket if outn.inputs[0].links else None
nt.links.new(em.outputs[0], outn.inputs[0])

baked = bpy.data.images.new("baked", TW, TH, alpha=False)
_op = np.empty(TW * TH * 4, np.float32)
orig.pixels.foreach_get(_op)
baked.pixels.foreach_set(_op)          # start from the original texture so seams keep its padding
bn = nt.nodes.new("ShaderNodeTexImage"); bn.image = baked
nt.nodes.active = bn
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.samples = 1
sc.cycles.device = "CPU"
sc.render.bake.margin = 24
sc.render.bake.use_clear = False
bpy.context.view_layer.objects.active = mesh
for o in bpy.context.view_layer.objects:
    o.select_set(o is mesh)
bpy.ops.object.bake(type="EMIT", uv_layer=base.name)

# ---- put the baked texture back into the normal material and save
texnode.image = baked
baked.pack()
nt.links.new(bsdf_link, outn.inputs[0]) if bsdf_link else None
for n in (pt, pu, ca, mix, em, bn, mul):
    nt.nodes.remove(n)
me.uv_layers.remove(me.uv_layers["proj"])
me.color_attributes.remove(me.color_attributes["mask"])
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_image_format="WEBP", export_yup=True)
print("FACEPROJ ok", "img_fg", (ix0, iy0, ix1, iy1), "tex", (TW, TH), "->", OUT, os.path.getsize(OUT))

if PREVIEW:   # front close-up of the head to check the alignment
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 0.34 * H
    cam.location = (0, z0 - 3, z0 + 0.88 * H) if False else (0, -3, z0 + 0.88 * H)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[1].default_value = 1.5
    sc.render.resolution_x = sc.render.resolution_y = 512
    sc.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print("PREVIEW", PREVIEW)
