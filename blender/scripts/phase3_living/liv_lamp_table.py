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

base = add_cylinder("Lamp_Base", 0.28, 0.62, (0.0, 0.0, 0.31), mat_ceramic)
stem = add_cylinder("Lamp_Stem", 0.05, 0.42, (0.0, 0.0, 0.78), mat_brass)
shade = add_cone_shade("Lamp_Shade", 0.45, 0.28, 0.62, (0.0, 0.0, 1.28), mat_shade)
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
