import os
import bpy

ASSET_ID = "bed_double_cozy"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "bedroom", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.84, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_beveled_box(name, size, center, mat, bevel_width=0.04, segments=2):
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
    emp.empty_display_type = 'ARROWS'
    emp.empty_display_size = 0.35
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


def parent_to(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


# ---------------------------------------------------------------------------
# Build Asset (Headboard at Blender +Y, foot at -Y -> +Z in glTF)
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_wood = make_mat("Mat_Oak_Warm", (0.55, 0.34, 0.20, 1.0), roughness=0.68)
mat_sheet = make_mat("Mat_Sheet_Cream", (0.95, 0.92, 0.87, 1.0), roughness=0.88)
mat_blanket = make_mat("Mat_Quilt_Sage", (0.52, 0.64, 0.56, 1.0), roughness=0.86)
mat_pillow = make_mat("Mat_Pillow_WarmWhite", (0.97, 0.95, 0.91, 1.0), roughness=0.88)

# Legs
for i, (lx, ly) in enumerate([(-2.30, -3.05), (2.30, -3.05), (-2.30, 3.05), (2.30, 3.05)], start=1):
    parent_to(add_beveled_box(f"Bed_Leg_0{i}", (0.30, 0.30, 0.55), (lx, ly, 0.275), mat_wood, 0.04, 2), root)

# Frame, headboard & footboard
frame = add_beveled_box("Bed_Frame", (5.0, 6.5, 0.50), (0.0, 0.0, 0.80), mat_wood, 0.04, 2)
headboard = add_beveled_box("Bed_Headboard", (5.0, 0.32, 2.95), (0.0, 3.09, 2.025), mat_wood, 0.06, 2)
footboard = add_beveled_box("Bed_Footboard", (5.0, 0.28, 1.25), (0.0, -3.11, 1.175), mat_wood, 0.05, 2)

# Mattress (top at Z = 1.65 ft)
mattress = add_beveled_box("Bed_Mattress", (4.65, 5.95, 0.60), (0.0, 0.0, 1.35), mat_sheet, 0.08, 3)

# Toggleable blanket layer
blanket = add_beveled_box("Blanket_Fold_Toggle", (4.78, 4.35, 0.22), (0.0, -0.82, 1.72), mat_blanket, 0.09, 3)

# 2 Plush pillows
pil_l = add_beveled_box("Bed_Pillow_L", (1.85, 1.15, 0.38), (-1.10, 2.25, 1.84), mat_pillow, 0.12, 3)
pil_r = add_beveled_box("Bed_Pillow_R", (1.85, 1.15, 0.38), (1.10, 2.25, 1.84), mat_pillow, 0.12, 3)

# Side rails (bolted between headboard and footboard posts, slightly proud of the slat deck)
rails = [add_beveled_box(f"Bed_Side_Rail_{t}", (0.12, 5.9, 0.56), (sx * 2.5, 0.0, 0.80), mat_wood, 0.03, 3)
         for t, sx in (("L", -1), ("R", 1))]
for o in rails + [frame, headboard, footboard, mattress, blanket, pil_l, pil_r]:
    parent_to(o, root)

# Lie sockets
parent_to(add_empty("Socket_Lie_01", (-1.10, -0.25, 1.65)), root)
parent_to(add_empty("Socket_Lie_02", (1.10, -0.25, 1.65)), root)

# Collider
parent_to(add_collider_box("Collider_Box_01", (5.0, 6.5, 2.0), (0.0, 0.0, 1.0)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
