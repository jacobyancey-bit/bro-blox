import os
import bpy
from mathutils import Vector

ASSET_ID = "bath_toilet_ceramic"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "bathroom", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.40, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_beveled_box(name, size, center, mat, bevel_width=0.05, segments=2):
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
# Build Asset (Tank at Blender +Y, front faces -Y -> +Z in glTF)
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_ceramic = make_mat("Mat_Ceramic_White", (0.96, 0.96, 0.94, 1.0), roughness=0.32)
mat_chrome = make_mat("Mat_Chrome_Soft", (0.84, 0.85, 0.86, 1.0), roughness=0.30, metallic=0.45)

pedestal = add_beveled_box("Toilet_Pedestal", (1.10, 1.45, 0.92), (0.0, -0.10, 0.46), mat_ceramic, 0.10, 3)
bowl = add_beveled_box("Toilet_Bowl", (1.36, 1.56, 0.52), (0.0, -0.28, 1.15), mat_ceramic, 0.12, 3)
tank = add_beveled_box("Toilet_Tank", (1.56, 0.72, 1.38), (0.0, 0.76, 1.80), mat_ceramic, 0.06, 2)
tank_lid = add_beveled_box("Toilet_Tank_Lid", (1.64, 0.80, 0.16), (0.0, 0.76, 2.54), mat_ceramic, 0.04, 2)
for o in (pedestal, bowl, tank, tank_lid):
    parent_to(o, root)

# Hinged Toilet Lid (pivot at rear hinge Y = 0.36, Z = 1.45)
lid = add_beveled_box("Toilet_Lid", (1.32, 1.42, 0.10), (0.0, -0.32, 1.46), mat_ceramic, 0.04, 2)
set_origin_to_point(lid, (0.0, 0.36, 1.45))
parent_to(lid, root)

# Flush Handle on left front side of tank
flush = add_beveled_box("Flush_Handle", (0.24, 0.08, 0.06), (-0.64, 0.38, 2.22), mat_chrome, 0.015, 2)
set_origin_to_point(flush, (-0.54, 0.38, 2.22))
parent_to(flush, root)

# Seat Socket & Collider
parent_to(add_empty("Socket_Seat_01", (0.0, -0.28, 1.45)), root)
parent_to(add_collider_box("Collider_Box_01", (1.6, 2.3, 2.6), (0.0, 0.0, 1.3)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
