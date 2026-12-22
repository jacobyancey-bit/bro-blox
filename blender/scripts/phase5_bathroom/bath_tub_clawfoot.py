import os
import bpy
from mathutils import Vector

ASSET_ID = "bath_tub_clawfoot"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "bathroom", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.55, metallic=0.0, alpha=1.0):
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


def add_beveled_box(name, size, center, mat, bevel_width=0.08, segments=3):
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
# Build Asset
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_ceramic = make_mat("Mat_Ceramic_White", (0.96, 0.95, 0.92, 1.0), roughness=0.35)
mat_brass = make_mat("Mat_Brass_Brushed", (0.78, 0.64, 0.36, 1.0), roughness=0.35, metallic=0.45)
mat_water = make_mat("Mat_Bath_Water", (0.56, 0.80, 0.88, 1.0), roughness=0.14, alpha=0.65)

# 4 brass claw feet
for i, (fx, fy) in enumerate([(-2.05, -0.88), (2.05, -0.88), (-2.05, 0.88), (2.05, 0.88)], start=1):
    parent_to(add_beveled_box(f"Tub_Foot_0{i}", (0.34, 0.34, 0.38), (fx, fy, 0.19), mat_brass, 0.06, 2), root)

# Tub shell (floor + 4 walls + rounded lip)
tub_bot = add_beveled_box("Tub_Bottom", (4.85, 2.35, 0.28), (0.0, 0.0, 0.50), mat_ceramic, 0.08, 2)
tub_f = add_beveled_box("Tub_Wall_Front", (4.85, 0.24, 1.50), (0.0, -1.08, 1.32), mat_ceramic, 0.08, 2)
tub_b = add_beveled_box("Tub_Wall_Back", (4.85, 0.24, 1.50), (0.0, 1.08, 1.32), mat_ceramic, 0.08, 2)
tub_l = add_beveled_box("Tub_Wall_Left", (0.24, 2.35, 1.50), (-2.33, 0.0, 1.32), mat_ceramic, 0.08, 2)
tub_r = add_beveled_box("Tub_Wall_Right", (0.24, 2.35, 1.50), (2.33, 0.0, 1.32), mat_ceramic, 0.08, 2)
for o in (tub_bot, tub_f, tub_b, tub_l, tub_r):
    parent_to(o, root)

# Toggleable water surface
water = add_beveled_box("Water_Surface_Toggle", (4.42, 1.92, 0.06), (0.0, 0.0, 1.62), mat_water, 0.01, 1)
parent_to(water, root)

# Faucet & Handle at left rim
f_post = add_cylinder("Tub_Faucet_Post", 0.07, 0.55, (-2.33, 0.0, 2.18), (0.0, 0.0, 0.0), mat_brass)
f_spout = add_beveled_box("Tub_Faucet_Spout", (0.48, 0.10, 0.10), (-2.12, 0.0, 2.36), mat_brass, 0.02, 2)
f_handle = add_beveled_box("Faucet_Handle", (0.08, 0.24, 0.08), (-2.33, -0.14, 2.48), mat_brass, 0.02, 2)
set_origin_to_point(f_handle, (-2.33, 0.0, 2.48))
for o in (f_post, f_spout, f_handle):
    parent_to(o, root)

# Sockets & Collider
parent_to(add_empty("Faucet_Water_Socket", (-1.92, 0.0, 2.30)), root)
parent_to(add_empty("Socket_Lie_01", (0.0, 0.0, 1.15)), root)
parent_to(add_collider_box("Collider_Box_01", (5.0, 2.5, 2.2), (0.0, 0.0, 1.1)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
