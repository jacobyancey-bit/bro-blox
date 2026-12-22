import os
import bpy
from mathutils import Vector

ASSET_ID = "kit_fridge_retro_2_5"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "kitchen", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.65, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_beveled_box(name, size, center, mat, bevel_width=0.06, segments=3):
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
# Build Asset
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_mint = make_mat("Mat_Fridge_Mint", (0.68, 0.84, 0.78, 1.0), roughness=0.58)
mat_chrome = make_mat("Mat_Chrome_Soft", (0.84, 0.85, 0.86, 1.0), roughness=0.30, metallic=0.45)
mat_shelf = make_mat("Mat_Fridge_Shelf", (0.92, 0.94, 0.95, 1.0), roughness=0.45)

# Main retro body + recessed interior shelf dividers
body = add_beveled_box("Fridge_Body", (2.5, 1.90, 5.90), (0.0, 0.15, 3.05), mat_mint, 0.10, 3)
parent_to(body, root)

for i, sz in enumerate([1.8, 3.1, 4.6], start=1):
    shelf = add_beveled_box(f"Fridge_Shelf_0{i}", (2.15, 1.40, 0.08), (0.0, 0.05, sz), mat_shelf, 0.015, 1)
    parent_to(shelf, root)
    parent_to(add_empty(f"Socket_ItemPlace_0{i}", (0.0, 0.0, sz + 0.05)), root)

# Top Freezer Door (hinge at X = -1.20)
door_top = add_beveled_box("Fridge_Door_Top", (2.42, 0.30, 1.72), (0.0, -0.92, 5.05), mat_mint, 0.09, 3)
set_origin_to_point(door_top, (-1.20, -0.92, 5.05))
parent_to(door_top, root)
handle_top = add_beveled_box("Fridge_Handle_Top", (0.12, 0.18, 0.95), (0.98, -1.12, 4.82), mat_chrome, 0.03, 2)
parent_to(handle_top, door_top)

# Bottom Main Fridge Door (hinge at X = -1.20)
door_bot = add_beveled_box("Fridge_Door_Bottom", (2.42, 0.30, 3.92), (0.0, -0.92, 2.14), mat_mint, 0.09, 3)
set_origin_to_point(door_bot, (-1.20, -0.92, 2.14))
parent_to(door_bot, root)
handle_bot = add_beveled_box("Fridge_Handle_Bottom", (0.12, 0.18, 1.45), (0.98, -1.12, 3.22), mat_chrome, 0.03, 2)
parent_to(handle_bot, door_bot)

# Depth (fridge card): leveling feet + slotted toe grille under the raised cabinet, door gaskets, door bins,
# crisper drawers, and the shared cord kit (SJT cord from the rear to a NEMA 5-15P plug behind the unit).
import sys as _s0  # noqa: E402
_s0.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
import cords as _K  # noqa: E402
mat_rubber = make_mat("Mat_Gasket_Rubber", (0.12, 0.12, 0.12, 1.0), roughness=0.8)
mat_cord = make_mat("Mat_Cord_Black", (0.05, 0.05, 0.05, 1.0), roughness=0.55)
mat_blade = make_mat("Mat_Blade_Brass", (0.8, 0.7, 0.45, 1.0), roughness=0.3, metallic=0.9)
for i, (fx, fy) in enumerate([(-1.1, -0.65), (1.1, -0.65), (-1.1, 0.95), (1.1, 0.95)]):
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.07, depth=0.1, location=(fx, fy, 0.05))
    foot = bpy.context.active_object
    foot.name = f"Leveling_Foot_{i}"
    foot.data.materials.append(mat_rubber)
    parent_to(foot, root)
grille = add_beveled_box("Toe_Grille", (2.3, 0.05, 0.1), (0.0, -0.74, 0.05), mat_rubber, 0.012, 3)
parent_to(grille, root)
for i in range(10):
    slat = add_beveled_box(f"Toe_Grille_Slat_{i}", (0.14, 0.02, 0.05), (-0.99 + i * 0.22, -0.775, 0.05), mat_chrome, 0.006, 3)
    parent_to(slat, root)
for door, cz, hh in ((door_top, 5.05, 1.72), (door_bot, 2.14, 3.92)):
    gname = "Door_Gasket_Top" if door is door_top else "Door_Gasket_Bottom"
    for j, (sx, sz, ox, oz) in enumerate([(2.3, 0.06, 0, hh / 2 - 0.07), (2.3, 0.06, 0, -hh / 2 + 0.07),
                                          (0.06, hh - 0.2, -1.12, 0), (0.06, hh - 0.2, 1.12, 0)]):
        g = add_beveled_box(f"{gname}_{j}", (sx, 0.04, sz), (ox, -0.76, cz + oz), mat_rubber, 0.015, 3)
        parent_to(g, door)
for i, bz in enumerate([0.9, 1.8, 2.7]):
    b = add_beveled_box(f"Door_Bin_{i}", (2.0, 0.22, 0.28), (0.0, -0.64, bz), mat_shelf, 0.03, 3)
    parent_to(b, door_bot)
for i, bx in enumerate([-0.55, 0.55]):
    c = add_beveled_box(f"Crisper_Drawer_{i}", (1.0, 1.3, 0.55), (bx, 0.1, 0.55), mat_shelf, 0.04, 3)
    parent_to(c, root)
for o in _K.corded((0.6 * 12, 1.10 * 12 + 0.1, 0.35 * 12), "y", "nema_5_15p",
                   {"cord": mat_cord, "metal": mat_blade}, floor_z=0.0):
    parent_to(o, root)
# Socket & Collider
parent_to(add_empty("Socket_StandUse", (0.0, -2.2, 0.0)), root)
parent_to(add_collider_box("Collider_Box_01", (2.5, 2.2, 6.0), (0.0, 0.0, 3.0)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
