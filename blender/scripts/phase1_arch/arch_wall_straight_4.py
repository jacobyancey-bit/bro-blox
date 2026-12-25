import os
import bpy
import math
from mathutils import Vector

ASSET_ID = "arch_wall_straight_4"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "arch", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.78, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_beveled_box(name, size, center, mat, bevel_width=0.02, segments=2):
    """Create a beveled box with origin at center, scaled in 1 unit = 1 ft."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[1], size[2])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    bev = obj.modifiers.new(name="Bevel", type='BEVEL')
    bev.width = bevel_width
    bev.segments = segments
    bev.limit_method = 'ANGLE'
    bpy.ops.object.modifier_apply(modifier=bev.name)

    if mat:
        obj.data.materials.append(mat)
    return obj


def add_collider_box(name, size, center):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    col = bpy.context.active_object
    col.name = name
    col.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    col.display_type = 'WIRE'
    col.hide_render = True
    return col


def parent_to(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


# ---------------------------------------------------------------------------
# Build Asset (Blender: X=width, Y=depth, Z=height; front faces -Y -> +Z in glTF)
# ---------------------------------------------------------------------------
reset_scene()

root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_plaster = make_mat("Mat_Plaster_Cream", (0.93, 0.90, 0.85, 1.0), roughness=0.86)
mat_wood = make_mat("Mat_Oak_Warm", (0.55, 0.34, 0.20, 1.0), roughness=0.68)

# Main plaster wall core: 4.0 x 0.5 x 8.0 ft
wall_core = add_beveled_box(
    "Wall_Core",
    size=(4.0, 0.5, 8.0),
    center=(0.0, 0.0, 4.0),
    mat=mat_plaster,
    bevel_width=0.015,
    segments=1,
)
parent_to(wall_core, root)

# Baseboard trim (front & back)
baseboard = add_beveled_box(
    "Trim_Baseboard",
    size=(4.0, 0.58, 0.45),
    center=(0.0, 0.0, 0.225),
    mat=mat_wood,
    bevel_width=0.02,
    segments=2,
)
parent_to(baseboard, root)

# Crown molding trim (top)
crown = add_beveled_box(
    "Trim_Crown",
    size=(4.0, 0.62, 0.35),
    center=(0.0, 0.0, 7.825),
    mat=mat_wood,
    bevel_width=0.025,
    segments=2,
)
parent_to(crown, root)

# Collider
col_1 = add_collider_box("Collider_Box_01", size=(4.0, 0.5, 8.0), center=(0.0, 0.0, 4.0))
parent_to(col_1, root)

# Export glTF 2.0 (Three.js +Y up, +Z forward)
# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
