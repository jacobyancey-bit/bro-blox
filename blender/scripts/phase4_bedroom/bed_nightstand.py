import os
import bpy
from mathutils import Vector

ASSET_ID = "bed_nightstand"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "bedroom", f"{ASSET_ID}.glb")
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

mat_wood = make_mat("Mat_Oak_Warm", (0.55, 0.34, 0.20, 1.0), roughness=0.68)
mat_body = make_mat("Mat_Cream_Painted", (0.91, 0.87, 0.80, 1.0), roughness=0.74)
mat_brass = make_mat("Mat_Brass_Brushed", (0.78, 0.64, 0.36, 1.0), roughness=0.38, metallic=0.45)

# 4 legs
for i, (lx, ly) in enumerate([(-0.62, -0.58), (0.62, -0.58), (-0.62, 0.58), (0.62, 0.58)], start=1):
    parent_to(add_beveled_box(f"Nightstand_Leg_0{i}", (0.16, 0.16, 0.72), (lx, ly, 0.36), mat_wood, 0.025, 2), root)

# Lower open shelf & upper cabinet body
shelf = add_beveled_box("Nightstand_Shelf", (1.42, 1.32, 0.10), (0.0, 0.0, 0.56), mat_wood, 0.02, 1)
carcass = add_beveled_box("Nightstand_Body", (1.50, 1.40, 0.88), (0.0, 0.0, 1.44), mat_body, 0.025, 2)
top = add_beveled_box("Nightstand_Top", (1.60, 1.50, 0.14), (0.0, 0.0, 1.93), mat_wood, 0.03, 2)
for o in (shelf, carcass, top):
    parent_to(o, root)

# Sliding Drawer
drw = add_beveled_box("Drawer_01", (1.28, 1.15, 0.56), (0.0, -0.16, 1.44), mat_body, 0.025, 2)
set_origin_to_point(drw, (0.0, -0.73, 1.44))
parent_to(drw, root)
pull = add_beveled_box("Drawer_01_Pull", (0.16, 0.10, 0.12), (0.0, -0.80, 1.44), mat_brass, 0.02, 2)
parent_to(pull, drw)

# Sockets & Collider
parent_to(add_empty("Socket_ItemPlace_01", (0.0, 0.0, 2.0)), root)
parent_to(add_collider_box("Collider_Box_01", (1.6, 1.5, 2.0), (0.0, 0.0, 1.0)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
