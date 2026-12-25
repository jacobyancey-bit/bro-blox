import os
import bpy
import math
from mathutils import Vector

ASSET_ID = "arch_door_frame_entry"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "arch", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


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


def add_cylinder(name, radius, depth, center, rot_euler, mat, verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=center, rotation=rot_euler)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_empty(name, location, rot_euler=(0.0, 0.0, 0.0)):
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_type = 'ARROWS'
    emp.empty_display_size = 0.35
    emp.location = location
    emp.rotation_euler = rot_euler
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
# Build Asset (4.0 x 0.6 x 8.0 ft wall with 3.2 x 6.9 ft clear doorway)
# ---------------------------------------------------------------------------
reset_scene()

root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_plaster = make_mat("Mat_Plaster_Cream", (0.93, 0.90, 0.85, 1.0), roughness=0.86)
mat_wood = make_mat("Mat_Oak_Warm", (0.55, 0.34, 0.20, 1.0), roughness=0.68)
mat_door = make_mat("Mat_Sage_Door", (0.38, 0.52, 0.42, 1.0), roughness=0.65)
mat_brass = make_mat("Mat_Brass_Brushed", (0.78, 0.64, 0.36, 1.0), roughness=0.38, metallic=0.45)

# Wall jambs (0.4 ft wide each side) & header (1.1 ft tall above 6.9 ft opening)
jamb_l = add_beveled_box("Wall_Jamb_L", (0.4, 0.5, 8.0), (-1.8, 0.0, 4.0), mat_plaster, 0.015, 1)
jamb_r = add_beveled_box("Wall_Jamb_R", (0.4, 0.5, 8.0), (1.8, 0.0, 4.0), mat_plaster, 0.015, 1)
header = add_beveled_box("Wall_Header", (3.2, 0.5, 1.1), (0.0, 0.0, 7.45), mat_plaster, 0.015, 1)

# Chunky stylized door casing trim
case_l = add_beveled_box("Trim_Casing_L", (0.22, 0.62, 7.1), (-1.6, 0.0, 3.55), mat_wood, 0.025, 2)
case_r = add_beveled_box("Trim_Casing_R", (0.22, 0.62, 7.1), (1.6, 0.0, 3.55), mat_wood, 0.025, 2)
case_t = add_beveled_box("Trim_Casing_Top", (3.44, 0.66, 0.26), (0.0, 0.0, 7.03), mat_wood, 0.025, 2)
thresh = add_beveled_box("Trim_Threshold", (3.2, 0.62, 0.06), (0.0, 0.0, 0.03), mat_wood, 0.01, 1)

for o in (jamb_l, jamb_r, header, case_l, case_r, case_t, thresh):
    parent_to(o, root)

# Hinged Door Leaf (3.16 x 0.16 x 6.84 ft) — pivot at left hinge pin (-1.58, -0.02, 0.0)
door_leaf = add_beveled_box("Door_Leaf", (3.16, 0.16, 6.84), (0.0, -0.02, 3.45), mat_door, 0.025, 2)
set_origin_to_point(door_leaf, (-1.58, -0.02, 0.0))
parent_to(door_leaf, root)

# Stylized raised wood accent panel on front/back of door
panel_f = add_beveled_box("Door_Panel_Front", (2.3, 0.06, 2.2), (0.0, -0.10, 4.7), mat_wood, 0.02, 1)
parent_to(panel_f, door_leaf)

# Door Handle (child of Door_Leaf, local pivot at spindle)
handle_pivot = add_empty("Door_Handle", (1.28, -0.16, 3.35))
parent_to(handle_pivot, door_leaf)
knob_front = add_cylinder("Door_Handle_Front", 0.09, 0.22, (1.28, -0.20, 3.35), (math.pi / 2, 0.0, 0.0), mat_brass)
knob_back = add_cylinder("Door_Handle_Back", 0.09, 0.22, (1.28, 0.16, 3.35), (math.pi / 2, 0.0, 0.0), mat_brass)
parent_to(knob_front, handle_pivot)
parent_to(knob_back, handle_pivot)

# Prehung hardware from the shared door kit (depth card entry_door: jambs, 3 hinges, strike, deadbolt, weatherstrip, sweep)
import sys as _sys0  # noqa: E402
_sys0.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from door_kit import prehung_parts  # noqa: E402
prehung_parts(root, door_leaf, u=1 / 12, open_w=3.2, open_h=6.9, wall_d=0.5, leaf_y=-0.02, leaf_t=0.16,
              lock_x=1.28, lock_z=3.35, hinge_side="L", mat_wood=mat_wood, mat_metal=mat_brass, threshold=False)

# Stand-use interaction sockets (outside = Blender -Y -> glTF +Z; inside = +Y -> -Z)
sock_out = add_empty("Socket_StandUse_Out", (0.0, -1.6, 0.0), (0.0, 0.0, 0.0))
sock_in = add_empty("Socket_StandUse_In", (0.0, 1.6, 0.0), (0.0, 0.0, math.pi))
parent_to(sock_out, root)
parent_to(sock_in, root)

# Colliders (leave 3.2 x 6.9 doorway completely unobstructed)
col_l = add_collider_box("Collider_Box_01", (0.4, 0.5, 8.0), (-1.8, 0.0, 4.0))
col_r = add_collider_box("Collider_Box_02", (0.4, 0.5, 8.0), (1.8, 0.0, 4.0))
col_t = add_collider_box("Collider_Box_03", (3.2, 0.5, 1.1), (0.0, 0.0, 7.45))
for c in (col_l, col_r, col_t):
    parent_to(c, root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
