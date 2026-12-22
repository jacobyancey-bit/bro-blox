import os
import bpy
import math
from mathutils import Vector

ASSET_ID = "bath_vanity_sink"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "bathroom", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.72, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_beveled_box(name, size, center, mat, bevel_width=0.025, segments=2):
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
# Build Asset (Blender -Y = glTF +Z front)
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_cab = make_mat("Mat_Cabinet_Sage", (0.54, 0.65, 0.58, 1.0), roughness=0.72)
mat_ceramic = make_mat("Mat_Ceramic_White", (0.96, 0.96, 0.94, 1.0), roughness=0.35)
mat_brass = make_mat("Mat_Brass_Brushed", (0.78, 0.64, 0.36, 1.0), roughness=0.35, metallic=0.45)

# Toe kick & cabinet carcass
toe = add_beveled_box("Vanity_ToeKick", (2.68, 1.50, 0.28), (0.0, 0.10, 0.14), mat_cab, 0.01, 1)
body = add_beveled_box("Vanity_Body", (2.74, 1.72, 2.38), (0.0, 0.04, 1.47), mat_cab, 0.025, 2)
counter = add_beveled_box("Vanity_Top", (2.82, 1.84, 0.18), (0.0, 0.0, 2.75), mat_ceramic, 0.03, 2)
basin_rim = add_beveled_box("Vanity_Basin_Rim", (1.65, 1.15, 0.10), (0.0, -0.05, 2.86), mat_ceramic, 0.04, 2)
for o in (toe, body, counter, basin_rim):
    parent_to(o, root)

# Double Hinged Cabinet Doors
door_l = add_beveled_box("Cabinet_Door_L", (1.26, 0.09, 2.12), (-0.64, -0.84, 1.47), mat_cab, 0.025, 2)
set_origin_to_point(door_l, (-1.27, -0.84, 1.47))
parent_to(door_l, root)
pull_l = add_beveled_box("Cabinet_Door_L_Pull", (0.07, 0.09, 0.32), (-0.12, -0.92, 1.98), mat_brass, 0.015, 2)
parent_to(pull_l, door_l)

door_r = add_beveled_box("Cabinet_Door_R", (1.26, 0.09, 2.12), (0.64, -0.84, 1.47), mat_cab, 0.025, 2)
set_origin_to_point(door_r, (1.27, -0.84, 1.47))
parent_to(door_r, root)
pull_r = add_beveled_box("Cabinet_Door_R_Pull", (0.07, 0.09, 0.32), (0.12, -0.92, 1.98), mat_brass, 0.015, 2)
parent_to(pull_r, door_r)

# Faucet & Handle (pivot at base of handle)
faucet_base = add_cylinder("Faucet_Spout_Base", 0.07, 0.42, (0.0, 0.56, 3.05), (0.0, 0.0, 0.0), mat_brass)
faucet_spout = add_beveled_box("Faucet_Spout", (0.09, 0.46, 0.09), (0.0, 0.36, 3.22), mat_brass, 0.02, 2)
faucet_handle = add_beveled_box("Faucet_Handle", (0.18, 0.06, 0.06), (0.18, 0.56, 3.12), mat_brass, 0.015, 2)
set_origin_to_point(faucet_handle, (0.10, 0.56, 3.12))
for o in (faucet_base, faucet_spout, faucet_handle):
    parent_to(o, root)

# Sockets & Collider
parent_to(add_empty("Faucet_Water_Socket", (0.0, 0.14, 3.16)), root)
parent_to(add_empty("Socket_StandUse", (0.0, -1.9, 0.0)), root)
parent_to(add_empty("Socket_ItemPlace_01", (-1.0, 0.25, 2.84)), root)
parent_to(add_collider_box("Collider_Box_01", (2.8, 1.8, 3.2), (0.0, 0.0, 1.6)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
