import os
import bpy
from mathutils import Vector

ASSET_ID = "ext_gate_picket_3_5"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "outdoor", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.76, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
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
    emp.empty_display_type = 'ARROWS'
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


def parent_to(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


# ---------------------------------------------------------------------------
# Build Asset (3.5 x 0.25 x 3.0 ft, clear opening 3.2 ft between posts)
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_wood = make_mat("Mat_Fence_Whitewash", (0.93, 0.90, 0.84, 1.0), roughness=0.80)
mat_iron = make_mat("Mat_Cast_Iron", (0.22, 0.23, 0.24, 1.0), roughness=0.62, metallic=0.35)

# Left & Right posts
post_l = add_beveled_box("Gate_Post_L", (0.30, 0.30, 3.15), (-1.75, 0.0, 1.575), mat_wood, 0.03, 2)
post_r = add_beveled_box("Gate_Post_R", (0.30, 0.30, 3.15), (1.75, 0.0, 1.575), mat_wood, 0.03, 2)
cap_l = add_beveled_box("Gate_Cap_L", (0.38, 0.38, 0.14), (-1.75, 0.0, 3.20), mat_wood, 0.03, 2)
cap_r = add_beveled_box("Gate_Cap_R", (0.38, 0.38, 0.14), (1.75, 0.0, 3.20), mat_wood, 0.03, 2)
for o in (post_l, post_r, cap_l, cap_r):
    parent_to(o, root)

# Hinged Gate Leaf (pivot at left hinge edge X = -1.58)
door_leaf = add_empty("Door_Leaf", (-1.58, 0.0, 0.0))
parent_to(door_leaf, root)

rail_bot = add_beveled_box("Gate_Rail_Bot", (3.10, 0.12, 0.20), (-0.02, 0.0, 0.65), mat_wood, 0.02, 2)
rail_top = add_beveled_box("Gate_Rail_Top", (3.10, 0.12, 0.20), (-0.02, 0.0, 2.15), mat_wood, 0.02, 2)
parent_to(rail_bot, door_leaf)
parent_to(rail_top, door_leaf)

for i in range(6):
    px = -1.30 + i * 0.52
    picket = add_beveled_box(f"Gate_Picket_0{i+1}", (0.28, 0.10, 2.65), (px, -0.06, 1.52), mat_wood, 0.025, 2)
    parent_to(picket, door_leaf)

# Latch handle on right side of gate leaf
handle = add_beveled_box("Door_Handle", (0.24, 0.26, 0.10), (1.36, -0.10, 2.05), mat_iron, 0.02, 2)
parent_to(handle, door_leaf)

# Stand-use socket & post colliders (leaving 3.2 ft opening clear)
parent_to(add_empty("Socket_StandUse", (0.0, -1.6, 0.0)), root)
parent_to(add_collider_box("Collider_Box_01", (0.30, 0.30, 3.15), (-1.75, 0.0, 1.575)), root)
parent_to(add_collider_box("Collider_Box_02", (0.30, 0.30, 3.15), (1.75, 0.0, 1.575)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
