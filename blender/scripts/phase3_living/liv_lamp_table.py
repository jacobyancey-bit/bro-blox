import os
import bpy

ASSET_ID = "liv_lamp_table"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "living", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.75, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_cylinder(name, radius, depth, center, mat, verts=20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=center)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_cone_shade(name, r_bot, r_top, depth, center, mat, verts=24):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r_bot, radius2=r_top, depth=depth, location=center)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_sphere(name, radius, center, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=radius, location=center)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    return obj


def parent_to(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


# ---------------------------------------------------------------------------
# Build Asset
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_ceramic = make_mat("Mat_Ceramic_Sage", (0.50, 0.62, 0.54, 1.0), roughness=0.62)
mat_brass = make_mat("Mat_Brass_Brushed", (0.78, 0.64, 0.36, 1.0), roughness=0.38, metallic=0.45)
mat_shade = make_mat("Mat_Shade_Linen", (0.96, 0.92, 0.84, 1.0), roughness=0.88)
mat_bulb = make_mat(
    "Mat_Bulb_Warm",
    (1.0, 0.93, 0.72, 1.0),
    roughness=0.25,
    emission=(1.0, 0.88, 0.60, 1.0),
    emission_strength=2.0,
)

# Depth (D1-D4, table_lamp card): felt pad under the base, socket shell + harp + finial, rolled-hem lathe shade,
# and the shared cord kit (strain relief, SPT-2 cord draped to a polarized NEMA 1-15P plug on the table).
import sys as _s0  # noqa: E402
_s0.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from lathe import lathe as _lathe, sweep as _sweep  # noqa: E402
import cords as _K  # noqa: E402

mat_felt = make_mat("Mat_Felt_Green", (0.16, 0.24, 0.18, 1.0), roughness=0.95)
mat_cord = make_mat("Mat_Cord_Cream", (0.88, 0.85, 0.78, 1.0), roughness=0.6)
mat_metal = make_mat("Mat_Blade_Nickel", (0.75, 0.75, 0.73, 1.0), roughness=0.3, metallic=0.9)
PAD = 0.012
pad = add_cylinder("Pad_Felt", 0.25, PAD, (0.0, 0.0, PAD / 2), mat_felt, verts=48)
base = add_cylinder("Lamp_Base", 0.28, 0.62, (0.0, 0.0, 0.31 + PAD), mat_ceramic, verts=48)
socket = _lathe("Socket_Shell", [(0.0, 0.99), (0.045, 0.99), (0.06, 1.0), (0.062, 1.1), (0.05, 1.12), (0.0, 1.12)],
                mat_brass, segs=32)
harp = []
for sx in (-1, 1):
    harp.append(_sweep(f"Harp_Wire_{'L' if sx < 0 else 'R'}",
                       [(sx * 0.06, 0, 1.0), (sx * 0.15, 0, 1.08), (sx * 0.17, 0, 1.3), (sx * 0.12, 0, 1.52),
                        (sx * 0.03, 0, 1.6), (0, 0, 1.61)], 0.008, mat_brass, segs=8))
finial = _lathe("Finial_Knob", [(0.0, 1.6), (0.02, 1.6), (0.03, 1.63), (0.045, 1.67), (0.03, 1.71), (0.0, 1.72)],
                mat_brass, segs=32)
shade = _lathe("Lamp_Shade", [(0.452, 0.962), (0.462, 0.972), (0.455, 0.99), (0.285, 1.58), (0.29, 1.592),
                              (0.278, 1.6), (0.272, 1.588), (0.44, 0.985), (0.442, 0.968)], mat_shade, segs=64, closed=True)
seam = add_cylinder("Shade_Seam", 0.004, 0.61, (0.0, 0.372, 1.28), mat_shade, verts=6)
seam.rotation_euler = (-0.28, 0.0, 0.0)
cord_parts = _K.corded((0.0, 0.28 * 12 - 0.1, 1.0), "y", "nema_1_15p",
                       {"cord": mat_cord, "metal": mat_metal, "plug": mat_cord}, floor_z=0.0)
for o in [pad, socket, finial, seam] + harp + cord_parts:
    o.parent = root

stem = add_cylinder("Lamp_Stem", 0.05, 0.42, (0.0, 0.0, 0.78 + PAD), mat_brass)
bulb = add_sphere("Lamp_Bulb_Emissive", 0.12, (0.0, 0.0, 1.16), mat_bulb)
switch = add_cylinder("Switch_Toggle", 0.035, 0.12, (0.14, -0.02, 0.88), mat_brass)

for o in (base, stem, shade, bulb, switch):
    parent_to(o, root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
