import os
import bpy
import math
from mathutils import Vector

ASSET_ID = "arch_window_casement"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "arch", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.78, metallic=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = 'BLEND'
    return mat


def add_beveled_box(name, size, center, mat, bevel_width=0.02, segments=2):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = obj.modifiers.new(name="Bevel", type='BEVEL')
    bev.width = bevel_width
    bev.segments = segments
    bev.limit_method = 'ANGLE'
    bpy.ops.object.modifier_apply(modifier=bev.name)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_empty(name, location):
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_type = 'PLAIN_AXES'
    emp.empty_display_size = 0.25
    emp.location = location
    bpy.context.collection.objects.link(emp)
    return emp


def add_collider_box(name, size, center):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    col = bpy.context.active_object
    col.name = name
    col.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    col.display_type = 'WIRE'
    col.hide_render = True
    return col


def set_origin_to_point(obj, world_point):
    bpy.context.scene.cursor.location = Vector(world_point)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.context.scene.cursor.location = Vector((0.0, 0.0, 0.0))


def parent_to(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


# ---------------------------------------------------------------------------
# Build Asset (4.0 x 0.6 x 8.0 ft wall, 2.8 x 3.6 ft window opening at Z=2.6..6.2)
# ---------------------------------------------------------------------------
reset_scene()

root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_plaster = make_mat("Mat_Plaster_Cream", (0.93, 0.90, 0.85, 1.0), roughness=0.86)
mat_wood = make_mat("Mat_Oak_Warm", (0.55, 0.34, 0.20, 1.0), roughness=0.68)
mat_glass = make_mat("Mat_Glass_Soft", (0.76, 0.88, 0.92, 1.0), roughness=0.12, metallic=0.05, alpha=0.35)

# Wall segments surrounding opening
w_bot = add_beveled_box("Wall_Bottom", (4.0, 0.5, 2.6), (0.0, 0.0, 1.3), mat_plaster, 0.015, 1)
w_top = add_beveled_box("Wall_Top", (4.0, 0.5, 1.8), (0.0, 0.0, 7.1), mat_plaster, 0.015, 1)
w_l = add_beveled_box("Wall_Left", (0.6, 0.5, 3.6), (-1.7, 0.0, 4.4), mat_plaster, 0.015, 1)
w_r = add_beveled_box("Wall_Right", (0.6, 0.5, 3.6), (1.7, 0.0, 4.4), mat_plaster, 0.015, 1)

# Window Sill (deep enough for potted plant Socket_ItemPlace_01)
sill = add_beveled_box("Trim_Sill", (3.2, 0.82, 0.16), (0.0, 0.0, 2.62), mat_wood, 0.025, 2)

for o in (w_bot, w_top, w_l, w_r, sill):
    parent_to(o, root)

# Left Casement Sash (pivot at outer left edge X = -1.38)
sash_l = add_beveled_box("Window_Sash_L", (1.36, 0.10, 3.45), (-0.70, -0.05, 4.40), mat_wood, 0.02, 1)
set_origin_to_point(sash_l, (-1.38, -0.05, 4.40))
parent_to(sash_l, root)
glass_l = add_beveled_box("Window_Glass_L", (1.10, 0.03, 3.10), (-0.70, -0.05, 4.40), mat_glass, 0.005, 1)
parent_to(glass_l, sash_l)

# Right Casement Sash (pivot at outer right edge X = +1.38)
sash_r = add_beveled_box("Window_Sash_R", (1.36, 0.10, 3.45), (0.70, -0.05, 4.40), mat_wood, 0.02, 1)
set_origin_to_point(sash_r, (1.38, -0.05, 4.40))
parent_to(sash_r, root)
glass_r = add_beveled_box("Window_Glass_R", (1.10, 0.03, 3.10), (0.70, -0.05, 4.40), mat_glass, 0.005, 1)
parent_to(glass_r, sash_r)

# Lock + roto-operators (shared window kit)
import sys as _s0  # noqa: E402
_s0.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from window_kit import casement_lock, crank_operator, interior_casing  # noqa: E402
mat_hw = make_mat("Mat_Hardware_Bronze", (0.35, 0.27, 0.2, 1.0), roughness=0.35, metallic=0.9)
casement_lock(sash_l, sash_r, 0.0, 4.40, -0.10, mat_hw)
crank_operator(root, -0.70, 2.70, -0.10, mat_hw, "Crank_Operator_L")
crank_operator(root, 0.70, 2.70, -0.10, mat_hw, "Crank_Operator_R")
interior_casing(root, -1.4, 1.4, 2.70, 6.2, -0.25, mat_wood)

# Item place socket on window sill
sock_item = add_empty("Socket_ItemPlace_01", (0.0, 0.22, 2.70))
parent_to(sock_item, root)

# Colliders
for idx, (sz, ctr) in enumerate([
    ((4.0, 0.5, 2.6), (0.0, 0.0, 1.3)),
    ((4.0, 0.5, 1.8), (0.0, 0.0, 7.1)),
    ((0.6, 0.5, 3.6), (-1.7, 0.0, 4.4)),
    ((0.6, 0.5, 3.6), (1.7, 0.0, 4.4)),
], start=1):
    col = add_collider_box(f"Collider_Box_0{idx}", sz, ctr)
    parent_to(col, root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
