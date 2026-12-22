import os
import bpy

ASSET_ID = "ext_bench_park"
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


def add_beveled_box(name, size, center, mat, bevel_width=0.03, segments=2):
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
    emp.empty_display_size = 0.30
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
# Build Asset (Blender -Y = glTF +Z front)
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_wood = make_mat("Mat_Cedar_Warm", (0.58, 0.36, 0.22, 1.0), roughness=0.74)
mat_iron = make_mat("Mat_Cast_Iron", (0.22, 0.23, 0.25, 1.0), roughness=0.58, metallic=0.40)

# Cast iron side frames (legs + armrests)
for side, lx in (("L", -1.95), ("R", 1.95)):
    parent_to(add_beveled_box(f"Bench_Leg_F_{side}", (0.16, 0.22, 1.45), (lx, -0.68, 0.725), mat_iron, 0.025, 2), root)
    parent_to(add_beveled_box(f"Bench_Leg_B_{side}", (0.16, 0.22, 2.65), (lx, 0.68, 1.325), mat_iron, 0.025, 2), root)
    parent_to(add_beveled_box(f"Bench_Arm_{side}", (0.18, 1.48, 0.14), (lx, 0.00, 1.95), mat_iron, 0.03, 2), root)

# 3 wooden seat slats (top at Z = 1.50 ft)
for i, sy in enumerate([-0.45, 0.00, 0.45], start=1):
    parent_to(add_beveled_box(f"Bench_Seat_Slat_0{i}", (4.30, 0.36, 0.14), (0.0, sy, 1.43), mat_wood, 0.03, 2), root)

# 2 wooden backrest slats
for i, bz in enumerate([2.05, 2.52], start=1):
    slat = add_beveled_box(f"Bench_Back_Slat_0{i}", (4.30, 0.14, 0.36), (0.0, 0.62, bz), mat_wood, 0.03, 2)
    slat.rotation_euler = (-0.12, 0.0, 0.0)
    parent_to(slat, root)

# 2 Seat sockets
parent_to(add_empty("Socket_Seat_01", (-1.05, -0.05, 1.50)), root)
parent_to(add_empty("Socket_Seat_02", (1.05, -0.05, 1.50)), root)

# Collider
parent_to(add_collider_box("Collider_Box_01", (4.5, 2.0, 2.8), (0.0, 0.0, 1.4)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
