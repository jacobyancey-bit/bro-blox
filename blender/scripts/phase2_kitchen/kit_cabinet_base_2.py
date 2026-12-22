import os
import bpy
import math
from mathutils import Vector

ASSET_ID = "kit_cabinet_base_2"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "kitchen", f"{ASSET_ID}.glb")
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


def add_empty(name, location, rot_euler=(0.0, 0.0, 0.0)):
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_type = 'PLAIN_AXES'
    emp.empty_display_size = 0.25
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
# Build Asset (Blender -Y = glTF +Z front)
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_cab = make_mat("Mat_Cabinet_Sage", (0.49, 0.61, 0.52, 1.0), roughness=0.72)
mat_wood = make_mat("Mat_Counter_Oak", (0.62, 0.42, 0.26, 1.0), roughness=0.62)
mat_brass = make_mat("Mat_Brass_Brushed", (0.78, 0.64, 0.36, 1.0), roughness=0.38, metallic=0.45)

# Toe kick & main carcass
toe_kick = add_beveled_box("Toe_Kick", (1.92, 1.65, 0.30), (0.0, 0.12, 0.15), mat_cab, 0.01, 1)
carcass = add_beveled_box("Cabinet_Body", (1.96, 1.90, 2.52), (0.0, 0.05, 1.56), mat_cab, 0.02, 2)
counter = add_beveled_box("Countertop", (2.06, 2.04, 0.18), (0.0, 0.0, 2.91), mat_wood, 0.03, 2)
for o in (toe_kick, carcass, counter):
    parent_to(o, root)

# Sliding Drawer (top section, slides along Blender -Y -> Three.js +Z)
drawer = add_beveled_box("Drawer_01", (1.76, 1.55, 0.54), (0.0, -0.18, 2.48), mat_cab, 0.025, 2)
set_origin_to_point(drawer, (0.0, -0.95, 2.48))
parent_to(drawer, root)
d_pull = add_beveled_box("Drawer_01_Pull", (0.50, 0.10, 0.07), (0.0, -1.00, 2.48), mat_brass, 0.015, 2)
parent_to(d_pull, drawer)

# Hinged Cabinet Door (lower section, left hinge at X = -0.88)
door_l = add_beveled_box("Cabinet_Door_L", (1.76, 0.09, 1.78), (0.0, -0.92, 1.24), mat_cab, 0.025, 2)
set_origin_to_point(door_l, (-0.88, -0.92, 1.24))
parent_to(door_l, root)
c_pull = add_beveled_box("Cabinet_Door_L_Pull", (0.07, 0.10, 0.38), (0.72, -1.00, 1.82), mat_brass, 0.015, 2)
parent_to(c_pull, door_l)

# Sockets
parent_to(add_empty("Socket_StandUse", (0.0, -2.0, 0.0)), root)
parent_to(add_empty("Socket_ItemPlace_01", (0.0, 0.0, 3.0)), root)

# Collider
parent_to(add_collider_box("Collider_Box_01", (2.0, 2.0, 3.0), (0.0, 0.0, 1.5)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
