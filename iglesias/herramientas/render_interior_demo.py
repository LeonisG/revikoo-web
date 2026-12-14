"""Interior recreado de demostración para el MVP /iglesias/.

Construye en Blender una nave ficticia (piedra clara, bóveda de cañón, bancos
de madera, presbiterio con ábside) y renderiza desde el MISMO espacio:

  * tres panoramas equirectangulares 2:1 (entrada, bancos, frente)
  * tres vistas planas de respaldo, una por posición
  * portada de escritorio y portada de móvil

Uso (desde la raíz del repositorio):

  blender -b -P iglesias/herramientas/render_interior_demo.py -- MODO SALIDA [SOLO]

  MODO   test | final   (test: baja resolución para ajustar flechas y luz)
  SALIDA carpeta donde se escriben los PNG
  SOLO   opcional, lista separada por comas: pano-entrada,vista-bancos,portada-movil...

Eje de la nave: +Y (de la puerta al altar). Derecha mirando al altar: +X.
Yaw 0 en los panoramas = mirando al altar.
"""

import bpy
import bmesh
import json
import math
import os
import sys
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODE = argv[0] if argv else "test"
OUT = os.path.abspath(argv[1] if len(argv) > 1 else "render")
ONLY = set(argv[2].split(",")) if len(argv) > 2 and argv[2] else None
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- dimensiones
HALF_W = 6.0          # media anchura interior de la nave
WALL_H = 8.0          # arranque de la bóveda
NAVE_END = 26.0       # muro del arco triunfal
APSE_R = 4.5          # radio del ábside
APSE_SPRING = 7.0     # arranque del arco y de la semicúpula
PRESB_Y = 21.4        # primer peldaño del presbiterio
PRESB_H = 0.45
PILASTERS = [1.5, 6.5, 11.5, 16.5, 21.5]
WINDOWS = [4.0, 9.0, 14.0, 19.0, 23.75]

CAMERAS = {
    "entrada": Vector((0.0, 2.2, 1.6)),
    "bancos": Vector((-2.05, 12.24, 1.2)),   # sentado, junto al pasillo central
    "frente": Vector((0.0, 20.55, 1.6)),
}
ALTAR = Vector((0.0, 28.2, 1.3))


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# ---------------------------------------------------------------- materiales
def new_mat(name):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    out = nt.nodes.get("Material Output")
    if bsdf is None:
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m, nt, bsdf


def world_uv(nt, swap=False):
    """Coordenadas de pared: (x+y, z) sirve para muros a lo largo de X o de Y."""
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    add = nt.nodes.new("ShaderNodeMath")
    add.operation = "ADD"
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(geo.outputs["Position"], sep.inputs[0])
    nt.links.new(sep.outputs[0], add.inputs[0])
    nt.links.new(sep.outputs[1], add.inputs[1])
    nt.links.new(add.outputs[0], comb.inputs[0])
    nt.links.new(sep.outputs[2], comb.inputs[1])
    return comb.outputs[0]


def stone_mat(name, c1, c2, mortar, brick_w=0.86, row_h=0.43, rough=0.82):
    m, nt, bsdf = new_mat(name)
    vec = world_uv(nt)
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.inputs["Color1"].default_value = (*srgb(c1), 1)
    brick.inputs["Color2"].default_value = (*srgb(c2), 1)
    brick.inputs["Mortar"].default_value = (*srgb(mortar), 1)
    brick.inputs["Scale"].default_value = 1.0
    brick.inputs["Mortar Size"].default_value = 0.012
    brick.inputs["Brick Width"].default_value = brick_w
    brick.inputs["Row Height"].default_value = row_h
    brick.offset = 0.5
    nt.links.new(vec, brick.inputs["Vector"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.0
    noise.inputs["Detail"].default_value = 8.0
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 0.18
    nt.links.new(brick.outputs["Color"], mix.inputs[6])
    nt.links.new(noise.outputs["Color"], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.invert = True
    nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def plaster_mat(name, color, rough=0.92):
    m, nt, bsdf = new_mat(name)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.2
    noise.inputs["Detail"].default_value = 6.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*[c * 0.93 for c in srgb(color)], 1)
    ramp.color_ramp.elements[1].color = (*srgb(color), 1)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    return m


def floor_mat():
    m, nt, bsdf = new_mat("suelo")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0, 0, math.radians(45))
    nt.links.new(geo.outputs["Position"], mapping.inputs["Vector"])
    chk = nt.nodes.new("ShaderNodeTexChecker")
    chk.inputs["Color1"].default_value = (*srgb("#E7DFCF"), 1)
    chk.inputs["Color2"].default_value = (*srgb("#A39380"), 1)
    chk.inputs["Scale"].default_value = 1.35
    nt.links.new(mapping.outputs[0], chk.inputs["Vector"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6.0
    noise.inputs["Detail"].default_value = 10.0
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 0.22
    nt.links.new(chk.outputs["Color"], mix.inputs[6])
    nt.links.new(noise.outputs["Color"], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    rr = nt.nodes.new("ShaderNodeMapRange")
    rr.inputs["To Min"].default_value = 0.22
    rr.inputs["To Max"].default_value = 0.42
    nt.links.new(noise.outputs["Fac"], rr.inputs["Value"])
    nt.links.new(rr.outputs[0], bsdf.inputs["Roughness"])
    return m


def wood_mat(name, dark, light, rough=0.48):
    m, nt, bsdf = new_mat(name)
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (0.6, 18.0, 18.0)
    nt.links.new(geo.outputs["Position"], mapping.inputs["Vector"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 2.0
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Distortion"].default_value = 1.5
    nt.links.new(mapping.outputs[0], noise.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*srgb(dark), 1)
    ramp.color_ramp.elements[1].color = (*srgb(light), 1)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    return m


def flat_mat(name, color, rough=0.5, emit=None, strength=0.0):
    m, nt, bsdf = new_mat(name)
    bsdf.inputs["Base Color"].default_value = (*srgb(color), 1)
    bsdf.inputs["Roughness"].default_value = rough
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*srgb(emit), 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    return m


M_WALL = stone_mat("piedra_muro", "#DCD2BF", "#D2C6B0", "#B9AC96")
M_TRIM = stone_mat("piedra_moldura", "#D3C7B1", "#CBBEA6", "#B5A88F", brick_w=1.3, row_h=0.9)
M_VAULT = plaster_mat("enlucido_boveda", "#ECE5D7")
M_FLOOR = floor_mat()
M_PEW = wood_mat("madera_bancos", "#3A2618", "#5C3F28")
M_DOOR = wood_mat("madera_puerta", "#2E1E14", "#4A3322", rough=0.55)
M_ALTAR = flat_mat("marmol_altar", "#EEE8DC", rough=0.28)
M_CLOTH = flat_mat("mantel", "#F4F1EA", rough=0.85)
M_METAL = flat_mat("laton", "#B08D57", rough=0.32)
M_METAL.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 1.0
M_LAMP = flat_mat("lampara", "#FFF1D6", emit="#FFD9A0", strength=14.0)
M_CANDLE = flat_mat("vela", "#F7F0DE", rough=0.6, emit="#FFC46B", strength=0.0)
M_FLAME = flat_mat("llama", "#FFD08A", emit="#FFB347", strength=40.0)
M_CROSS = wood_mat("madera_cruz", "#5A3D27", "#7A563A", rough=0.5)


# ---------------------------------------------------------------- geometría
def link(ob, coll=None):
    (coll or scene.collection).objects.link(ob)
    return ob


def finish(name, bm, mat=None, coll=None, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    if mat:
        me.materials.append(mat)
    return link(ob, coll)


def add_box(bm, x0, x1, y0, y1, z0, z1):
    res = bmesh.ops.create_cube(bm, size=1.0)
    for v in res["verts"]:
        v.co.x = x0 + (v.co.x + 0.5) * (x1 - x0)
        v.co.y = y0 + (v.co.y + 0.5) * (y1 - y0)
        v.co.z = z0 + (v.co.z + 0.5) * (z1 - z0)


def box(name, x0, x1, y0, y1, z0, z1, mat=None, coll=None):
    bm = bmesh.new()
    add_box(bm, x0, x1, y0, y1, z0, z1)
    return finish(name, bm, mat, coll)


def add_cyl(bm, r, depth, center, axis="Z", segs=48, r2=None):
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                                radius1=r, radius2=r if r2 is None else r2, depth=depth)
    rot = {"Z": Matrix.Identity(3), "X": Matrix.Rotation(math.pi / 2, 3, "Y"),
           "Y": Matrix.Rotation(math.pi / 2, 3, "X")}[axis]
    bmesh.ops.rotate(bm, verts=res["verts"], cent=(0, 0, 0), matrix=rot)
    bmesh.ops.translate(bm, verts=res["verts"], vec=Vector(center))


def cylinder(name, r, depth, center, axis="Z", mat=None, coll=None, segs=48, r2=None):
    bm = bmesh.new()
    add_cyl(bm, r, depth, center, axis, segs, r2)
    return finish(name, bm, mat, coll, smooth=True)


def cutters(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    c.hide_render = True
    c.hide_viewport = True
    return c


def boolean(ob, coll):
    mod = ob.modifiers.new("huecos", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.operand_type = "COLLECTION"
    mod.collection = coll
    mod.solver = "EXACT"
    return mod


def solidify(ob, t, offset=1.0):
    mod = ob.modifiers.new("grosor", "SOLIDIFY")
    mod.thickness = t
    mod.offset = offset
    return mod


# Suelo de la nave
box("suelo", -HALF_W - 0.5, HALF_W + 0.5, -1.0, 33.0, -0.2, 0.0, M_FLOOR)

# Presbiterio: tres peldaños a lo ancho de la nave
for i, h in enumerate((0.15, 0.30, PRESB_H)):
    box(f"peldano_{i}", -HALF_W, HALF_W, PRESB_Y + i * 0.35, 32.0, 0.0, h, M_FLOOR)

# Muros laterales con ventanas altas de medio punto
c_side = cutters("huecos_laterales")
for side in (-1, 1):
    for wy in WINDOWS:
        x0, x1 = sorted((side * (HALF_W - 0.6), side * (HALF_W + 1.2)))
        box(f"hueco_{side}_{wy}", x0, x1, wy - 0.7, wy + 0.7, 4.6, 7.0, coll=c_side)
        cylinder(f"arco_{side}_{wy}", 0.7, 1.8, (side * (HALF_W + 0.3), wy, 7.0), "X", coll=c_side)
    x0, x1 = sorted((side * HALF_W, side * (HALF_W + 0.55)))
    wall = box(f"muro_{side}", x0, x1, -0.6, NAVE_END + 0.3, 0.0, WALL_H + 0.35, M_WALL)
    boolean(wall, c_side)
    # Pilastras con capitel sencillo
    bm = bmesh.new()
    for py in PILASTERS:
        px0, px1 = sorted((side * (HALF_W - 0.32), side * HALF_W))
        add_box(bm, px0, px1, py - 0.36, py + 0.36, 0.0, WALL_H - 0.35)
        cx0, cx1 = sorted((side * (HALF_W - 0.42), side * HALF_W))
        add_box(bm, cx0, cx1, py - 0.46, py + 0.46, WALL_H - 0.35, WALL_H)
        bx0, bx1 = sorted((side * (HALF_W - 0.4), side * HALF_W))
        add_box(bm, bx0, bx1, py - 0.44, py + 0.44, 0.0, 0.45)
    # Cornisa corrida al arranque de la bóveda
    kx0, kx1 = sorted((side * (HALF_W - 0.22), side * HALF_W))
    add_box(bm, kx0, kx1, -0.5, NAVE_END, WALL_H - 0.18, WALL_H + 0.02)
    finish(f"pilastras_{side}", bm, M_TRIM)
    # Portales de luz (guían la luz del cielo a través de los huecos)
    for wy in WINDOWS:
        bpy.ops.object.light_add(type="AREA", location=(side * (HALF_W + 0.6), wy, 6.1))
        portal = bpy.context.object
        portal.data.shape = "RECTANGLE"
        portal.data.size = 3.3
        portal.data.size_y = 1.5
        portal.rotation_euler = (0, math.radians(90 * side), 0)
        try:
            portal.data.cycles.is_portal = True
        except Exception:
            portal.data.energy = 0


# Bóveda de cañón y arcos fajones
def barrel(name, r, zc, y0, y1, mat, segs=64):
    bm = bmesh.new()
    rows = []
    for i in range(segs + 1):
        a = math.pi * i / segs
        rows.append([bm.verts.new((r * math.cos(a), y, zc + r * math.sin(a))) for y in (y0, y1)])
    for i in range(segs):
        bm.faces.new((rows[i][0], rows[i + 1][0], rows[i + 1][1], rows[i][1]))
    return finish(name, bm, mat, smooth=True)


def arch_band(bm, r_in, r_out, zc, y0, y1, segs=64, cx=0.0):
    ring = []
    for i in range(segs + 1):
        a = math.pi * i / segs
        ring.append([[bm.verts.new((cx + r * math.cos(a), y, zc + r * math.sin(a))) for y in (y0, y1)]
                     for r in (r_in, r_out)])
    for i in range(segs):
        a, b = ring[i], ring[i + 1]
        bm.faces.new((a[0][0], b[0][0], b[0][1], a[0][1]))   # intradós
        bm.faces.new((a[1][1], b[1][1], b[1][0], a[1][0]))   # trasdós
        bm.faces.new((a[0][0], a[1][0], b[1][0], b[0][0]))   # frente
        bm.faces.new((a[0][1], b[0][1], b[1][1], a[1][1]))   # dorso
    for e in (ring[0], ring[-1]):
        bm.faces.new((e[0][0], e[0][1], e[1][1], e[1][0]))


vault = barrel("boveda", HALF_W, WALL_H, -0.6, NAVE_END + 0.3, M_VAULT)
solidify(vault, 0.35)
bm = bmesh.new()
for py in PILASTERS:
    arch_band(bm, HALF_W - 0.3, HALF_W + 0.05, WALL_H, py - 0.34, py + 0.34)
finish("arcos_fajones", bm, M_TRIM, smooth=True)

# Muro de los pies: puerta de madera y óculo
c_front = cutters("huecos_pies")
cylinder("oculo", 1.15, 2.0, (0, -0.3, 11.2), "Y", coll=c_front)
front = box("muro_pies", -HALF_W - 0.6, HALF_W + 0.6, -0.6, 0.0, 0.0, 15.0, M_WALL)
boolean(front, c_front)
bm = bmesh.new()
add_box(bm, -1.55, 1.55, 0.0, 0.18, 0.0, 4.6)           # marco
finish("marco_puerta", bm, M_TRIM)
bm = bmesh.new()
add_box(bm, -1.3, -0.02, 0.18, 0.26, 0.0, 4.2)
add_box(bm, 0.02, 1.3, 0.18, 0.26, 0.0, 4.2)
for zz in (1.0, 2.4, 3.6):
    add_box(bm, -1.22, -0.1, 0.26, 0.3, zz, zz + 0.08)
    add_box(bm, 0.1, 1.22, 0.26, 0.3, zz, zz + 0.08)
finish("puerta", bm, M_DOOR)
bpy.ops.object.light_add(type="AREA", location=(0, -1.0, 11.2))
p = bpy.context.object
p.data.shape = "DISK"
p.data.size = 2.4
p.rotation_euler = (math.radians(90), 0, 0)
try:
    p.data.cycles.is_portal = True
except Exception:
    p.data.energy = 0

# Muro del arco triunfal y ábside
c_arch = cutters("hueco_arco")
box("vano_arco", -APSE_R, APSE_R, NAVE_END - 1, NAVE_END + 1, 0.0, APSE_SPRING, coll=c_arch)
cylinder("vano_arco_semi", APSE_R, 2.0, (0, NAVE_END, APSE_SPRING), "Y", coll=c_arch, segs=96)
tri = box("muro_arco", -HALF_W - 0.6, HALF_W + 0.6, NAVE_END, NAVE_END + 0.45, 0.0, 15.0, M_WALL)
boolean(tri, c_arch)
bm = bmesh.new()
arch_band(bm, APSE_R - 0.05, APSE_R + 0.35, APSE_SPRING, NAVE_END - 0.12, NAVE_END + 0.05, segs=96)
finish("rosca_arco", bm, M_TRIM, smooth=True)

# Pared del ábside (media circunferencia) con tres ventanas estrechas
bm = bmesh.new()
segs = 64
rows = []
for i in range(segs + 1):
    a = math.pi * i / segs
    x, y = APSE_R * math.cos(a), NAVE_END + 0.2 + APSE_R * math.sin(a)
    rows.append([bm.verts.new((x, y, z)) for z in (0.0, APSE_SPRING + 0.05)])
for i in range(segs):
    bm.faces.new((rows[i][0], rows[i + 1][0], rows[i + 1][1], rows[i][1]))
apse = finish("abside", bm, M_WALL, smooth=True)
solidify(apse, 0.4, offset=-1.0)
c_apse = cutters("huecos_abside")
for ang in (-34, 0, 34):
    a = math.radians(90 + ang)
    cx, cy = (APSE_R + 0.2) * math.cos(a), NAVE_END + 0.2 + (APSE_R + 0.2) * math.sin(a)
    cut = box(f"lanceta_{ang}", -0.32, 0.32, -0.8, 0.8, 3.0, 5.6, coll=c_apse)
    cut.location = (cx, cy, 0)
    cut.rotation_euler = (0, 0, a - math.pi / 2)
    cap = cylinder(f"lanceta_arco_{ang}", 0.32, 1.6, (0, 0, 5.6), "Y", coll=c_apse)
    cap.location = (cx, cy, 0)
    cap.rotation_euler = (0, 0, a - math.pi / 2)
    bpy.ops.object.light_add(type="AREA", location=(cx * 1.15, NAVE_END + 0.2 + (cy - NAVE_END - 0.2) * 1.15, 4.4))
    lp = bpy.context.object
    lp.data.shape = "RECTANGLE"
    lp.data.size = 0.8
    lp.data.size_y = 3.4
    lp.rotation_euler = (Vector((-math.cos(a), -math.sin(a), 0))).to_track_quat("-Z", "Z").to_euler()
    try:
        lp.data.cycles.is_portal = True
    except Exception:
        lp.data.energy = 0
boolean(apse, c_apse)

# Semicúpula
bm = bmesh.new()
nu, nv = 64, 24
grid = []
for i in range(nu + 1):
    th = math.pi * i / nu
    col = []
    for j in range(nv + 1):
        ph = (math.pi / 2) * j / nv
        r = APSE_R + 0.05
        col.append(bm.verts.new((r * math.cos(ph) * math.cos(th),
                                 NAVE_END + 0.2 + r * math.cos(ph) * math.sin(th),
                                 APSE_SPRING + r * math.sin(ph))))
    grid.append(col)
for i in range(nu):
    for j in range(nv):
        verts = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]
        if len({v.index for v in verts}) < 4 and j == nv - 1:
            pass
        try:
            bm.faces.new(verts)
        except ValueError:
            pass
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
dome = finish("semicupula", bm, M_VAULT, smooth=True)
solidify(dome, 0.3, offset=1.0)

# Altar, mantel, velas y cruz
box("altar", -1.25, 1.25, 27.7, 28.7, PRESB_H, PRESB_H + 1.0, M_ALTAR)
box("mantel", -1.32, 1.32, 27.64, 28.76, PRESB_H + 1.0, PRESB_H + 1.03, M_CLOTH)
box("mantel_caida", -1.32, 1.32, 27.62, 27.65, PRESB_H + 0.72, PRESB_H + 1.03, M_CLOTH)
for x in (-0.9, 0.9):
    cylinder(f"candelero_{x}", 0.06, 0.34, (x, 28.4, PRESB_H + 1.2), mat=M_METAL, segs=24)
    cylinder(f"vela_{x}", 0.035, 0.3, (x, 28.4, PRESB_H + 1.52), mat=M_CANDLE, segs=24)
    cylinder(f"llama_{x}", 0.012, 0.05, (x, 28.4, PRESB_H + 1.7), mat=M_FLAME, segs=12, r2=0.0)
box("cruz_vertical", -0.08, 0.08, 30.2, 30.32, 2.6, 5.4, M_CROSS)
box("cruz_horizontal", -0.75, 0.75, 30.2, 30.32, 4.45, 4.61, M_CROSS)
# Ambón y sede sencillos
box("ambon", 3.0, 3.6, 23.6, 24.1, PRESB_H, PRESB_H + 1.15, M_PEW)
box("ambon_atril", 2.95, 3.65, 23.5, 24.15, PRESB_H + 1.15, PRESB_H + 1.2, M_PEW)
box("sede_asiento", -3.9, -3.3, 29.0, 29.5, PRESB_H, PRESB_H + 0.48, M_PEW)
box("sede_respaldo", -3.9, -3.3, 29.45, 29.55, PRESB_H, PRESB_H + 1.25, M_PEW)

# Bancos: dos bloques con pasillo central de 2,6 m
bm = bmesh.new()
for row in range(14):
    y0 = 6.0 + row * 1.02
    for x0, x1 in ((-5.25, -1.3), (1.3, 5.25)):
        add_box(bm, x0, x1, y0, y0 + 0.44, 0.42, 0.47)            # asiento
        add_box(bm, x0, x1, y0 - 0.05, y0, 0.47, 0.96)            # respaldo
        add_box(bm, x0, x1, y0 - 0.1, y0 + 0.02, 0.95, 0.99)      # remate / repisa
        add_box(bm, x0, x1, y0 + 0.4, y0 + 0.44, 0.16, 0.42)      # faldón
        add_box(bm, x0, x1, y0 - 0.36, y0 - 0.2, 0.1, 0.16)       # reclinatorio
        for xe in (x0 - 0.06, x1):
            add_box(bm, xe, xe + 0.06, y0 - 0.38, y0 + 0.52, 0.0, 1.02)  # testeros
finish("bancos", bm, M_PEW)

# Lámparas colgantes
bm_rod, bm_lamp = bmesh.new(), bmesh.new()
for ly in (8.9, 13.9, 18.9):
    for lx in (-3.4, 3.4):
        top = WALL_H + math.sqrt(max(HALF_W ** 2 - lx ** 2, 0)) - 0.1
        add_box(bm_rod, lx - 0.01, lx + 0.01, ly - 0.01, ly + 0.01, 5.6, top)
        add_cyl(bm_lamp, 0.22, 0.42, (lx, ly, 5.4), segs=32)
        add_cyl(bm_rod, 0.26, 0.04, (lx, ly, 5.63), segs=32)
        add_cyl(bm_rod, 0.26, 0.04, (lx, ly, 5.17), segs=32)
finish("varillas", bm_rod, M_METAL)
finish("lamparas", bm_lamp, M_LAMP, smooth=True)

# ---------------------------------------------------------------- luz
world = bpy.data.worlds.new("cielo")
scene.world = world
try:
    world.use_nodes = True
except Exception:
    pass
bg = world.node_tree.nodes.get("Background") or world.node_tree.nodes.new("ShaderNodeBackground")
wout = world.node_tree.nodes.get("World Output") or world.node_tree.nodes.new("ShaderNodeOutputWorld")
world.node_tree.links.new(bg.outputs[0], wout.inputs[0])
bg.inputs["Color"].default_value = (*srgb("#CFE0F5"), 1)
bg.inputs["Strength"].default_value = 2.2

bpy.ops.object.light_add(type="SUN", location=(20, 10, 20))
sun = bpy.context.object
sun.data.energy = 5.0
sun.data.angle = math.radians(1.2)
sun.data.color = srgb("#FFE6C4")
SUN_ELEV = math.radians(40)
sun_dir = Vector((-math.cos(SUN_ELEV) * 0.9, math.cos(SUN_ELEV) * 0.44, -math.sin(SUN_ELEV))).normalized()
sun.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()

# Relleno suave bajo la bóveda, invisible para la cámara
bpy.ops.object.light_add(type="AREA", location=(0, 14, 12.5))
fill = bpy.context.object
fill.data.shape = "RECTANGLE"
fill.data.size = 8.0
fill.data.size_y = 22.0
fill.data.energy = 900.0
fill.data.color = srgb("#FFF2DF")
fill.visible_camera = False
fill.visible_glossy = False

# ---------------------------------------------------------------- render
scene.render.engine = "CYCLES"
cy = scene.cycles
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dev_type in ("CUDA",):
        try:
            prefs.compute_device_type = dev_type
            prefs.get_devices()
            if any(d.type == dev_type for d in prefs.devices):
                break
        except Exception:
            continue
    for d in prefs.devices:
        d.use = d.type != "CPU"
    cy.device = "GPU"
    print("Dispositivo:", prefs.compute_device_type)
except Exception as exc:  # noqa: BLE001
    print("GPU no disponible, CPU:", exc)

cy.samples = 64 if MODE == "test" else 256
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.02 if MODE == "test" else 0.012
cy.use_denoising = True
try:
    cy.denoiser = "OPENIMAGEDENOISE"
except Exception:
    pass
cy.max_bounces = 10
cy.diffuse_bounces = 5
cy.glossy_bounces = 3
cy.transmission_bounces = 2
cy.sample_clamp_indirect = 8.0
scene.view_settings.view_transform = "AgX"
try:
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass
scene.view_settings.exposure = 0.25
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_depth = "8"
scene.render.film_transparent = False

cam_data = bpy.data.cameras.new("camara")
cam = bpy.data.objects.new("camara", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
cam_data.clip_start = 0.05
cam_data.clip_end = 200


def yaw_pitch(src, dst):
    d = dst - src
    return (math.degrees(math.atan2(d.x, d.y)),
            math.degrees(math.atan2(d.z, math.hypot(d.x, d.y))))


def aim(yaw, pitch, roll=0.0):
    cam.rotation_euler = (math.radians(90 + pitch), math.radians(roll), math.radians(-yaw))


def render(name, w, h):
    if ONLY and name not in ONLY:
        return
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.filepath = os.path.join(OUT, name + ".png")
    print("Render", name, w, h, flush=True)
    bpy.ops.render.render(write_still=True)


test = MODE == "test"
altar_yaw = {k: yaw_pitch(v, ALTAR)[0] for k, v in CAMERAS.items()}

# Panoramas equirectangulares: yaw 0 = eje de la nave hacia el altar
for key, pos in CAMERAS.items():
    cam.location = pos
    cam_data.type = "PANO"
    try:
        cam_data.panorama_type = "EQUIRECTANGULAR"
    except Exception:
        cam_data.cycles.panorama_type = "EQUIRECTANGULAR"
    aim(0, 0)
    render(f"pano-{key}", 1024 if test else 4096, 512 if test else 2048)

# Vistas planas de respaldo, mirando hacia el altar
cam_data.type = "PERSP"
cam_data.sensor_fit = "HORIZONTAL"
cam_data.sensor_width = 36
for key, pos in CAMERAS.items():
    cam.location = pos
    cam_data.lens = 15
    aim(altar_yaw[key], 6 if key != "bancos" else 5)
    render(f"vista-{key}", 640 if test else 1600, 400 if test else 1000)

# Portadas
cam.location = Vector((0.0, 1.1, 1.6))
cam_data.lens = 16
aim(0, 7)
render("portada-escritorio", 960 if test else 2560, 540 if test else 1440)
cam.location = Vector((0.0, 3.6, 1.55))
cam_data.sensor_fit = "VERTICAL"
cam_data.sensor_height = 24
cam_data.lens = 11.5
aim(0, 9)
render("portada-movil", 540 if test else 1080, 720 if test else 1440)

# Datos de navegación entre posiciones (yaw/pitch hacia el destino)
order = list(CAMERAS)
links = {}
for i, key in enumerate(order):
    links[key] = {}
    for j in (i - 1, i + 1):
        if 0 <= j < len(order):
            dst = CAMERAS[order[j]].copy()
            dst.z = 0.35
            yaw, pitch = yaw_pitch(CAMERAS[key], dst)
            links[key][order[j]] = {"yaw": round(yaw, 1), "pitch": round(pitch, 1)}
info = {"camaras": {k: list(map(lambda c: round(c, 2), v)) for k, v in CAMERAS.items()},
        "yawAltar": {k: round(v, 1) for k, v in altar_yaw.items()},
        "enlaces": links}
with open(os.path.join(OUT, "navegacion.json"), "w", encoding="utf-8") as fh:
    json.dump(info, fh, indent=2, ensure_ascii=False)
print(json.dumps(info, indent=2))
