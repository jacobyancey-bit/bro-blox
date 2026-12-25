import os
import bpy
import math
from mathutils import Vector

ASSET_ID = "kit_stove_oven_2_5"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "kitchen", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.72, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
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


def add_cylinder(name, radius, depth, center, rot_euler, mat, verts=20):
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

mat_cream = make_mat("Mat_Enamel_Cream", (0.93, 0.89, 0.80, 1.0), roughness=0.58)
mat_iron = make_mat("Mat_Cast_Iron", (0.22, 0.23, 0.24, 1.0), roughness=0.68, metallic=0.30)
mat_brass = make_mat("Mat_Brass_Brushed", (0.78, 0.64, 0.36, 1.0), roughness=0.38, metallic=0.45)
mat_glass = make_mat("Mat_Oven_Glass", (0.14, 0.16, 0.18, 1.0), roughness=0.18, metallic=0.10)
mat_burner = make_mat(
    "Mat_Burner_Glow",
    (0.95, 0.36, 0.12, 1.0),
    roughness=0.55,
    emission=(1.0, 0.32, 0.08, 1.0),
    emission_strength=0.0,
)

# Main body & backsplash
body = add_beveled_box("Stove_Body", (2.5, 2.0, 3.0), (0.0, 0.0, 1.5), mat_cream, 0.04, 2)
backsplash = add_beveled_box("Stove_Backsplash", (2.5, 0.24, 0.60), (0.0, 0.88, 3.30), mat_cream, 0.03, 2)
cooktop = add_beveled_box("Stove_Cooktop", (2.42, 1.72, 0.06), (0.0, -0.06, 3.02), mat_iron, 0.015, 1)
for o in (body, backsplash, cooktop):
    parent_to(o, root)

# 4 Burners + ItemPlace sockets above each
burner_positions = [
    ("01", -0.60, -0.45),
    ("02", 0.60, -0.45),
    ("03", -0.60, 0.35),
    ("04", 0.60, 0.35),
]
for idx, bx, by in burner_positions:
    b = add_cylinder(f"Stove_Burner_{idx}", 0.28, 0.06, (bx, by, 3.06), (0.0, 0.0, 0.0), mat_burner)
    parent_to(b, root)
    parent_to(add_empty(f"Socket_ItemPlace_{idx}", (bx, by, 3.10)), root)

# 4 Front Knobs
for i, kx in enumerate([-0.75, -0.25, 0.25, 0.75], start=1):
    knob = add_cylinder(f"Knob_0{i}", 0.09, 0.14, (kx, -1.04, 2.66), (math.pi / 2, 0.0, 0.0), mat_brass)
    parent_to(knob, root)

# Hinged Oven Door (pivot along bottom edge Z = 0.42, Y = -1.02)
oven_door = add_beveled_box("Oven_Door", (2.20, 0.14, 1.88), (0.0, -1.02, 1.36), mat_cream, 0.03, 2)
set_origin_to_point(oven_door, (0.0, -1.02, 0.42))
parent_to(oven_door, root)

oven_win = add_beveled_box("Oven_Door_Window", (1.60, 0.04, 0.96), (0.0, -1.09, 1.48), mat_glass, 0.02, 1)
parent_to(oven_win, oven_door)
oven_handle = add_beveled_box("Oven_Door_Handle", (1.76, 0.14, 0.09), (0.0, -1.16, 2.12), mat_brass, 0.02, 2)
parent_to(oven_handle, oven_door)

# Depth (range card): chrome drip bowls under the coil elements, two wire oven racks behind the door, a storage
# drawer in the kick space, an anti-tip bracket at the rear foot, and the shared cord kit (SRDT range cord ->
# NEMA 14-50P on the floor behind the range).
import sys as _s0  # noqa: E402
_s0.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
import cords as _K  # noqa: E402
mat_chrome = make_mat("Mat_Chrome_Drip", (0.85, 0.86, 0.87, 1.0), roughness=0.25, metallic=0.85)
mat_cord = make_mat("Mat_Cord_Gray", (0.32, 0.33, 0.34, 1.0), roughness=0.6)
for idx, bx, by in burner_positions:
    bowl = add_cylinder(f"Drip_Bowl_{idx}", 0.34, 0.03, (bx, by, 3.035), (0.0, 0.0, 0.0), mat_chrome, verts=40)
    parent_to(bowl, root)
for r, rz in enumerate([0.95, 1.55]):
    parts = [add_beveled_box(f"Oven_Rack_{r}_Frame", (2.0, 1.6, 0.03), (0.0, 0.05, rz), mat_chrome, 0.012, 3)]
    for i in range(9):
        parts.append(add_beveled_box(f"Oven_Rack_{r}_Wire_{i}", (0.025, 1.6, 0.025), (-0.88 + i * 0.22, 0.05, rz + 0.025),
                                     mat_chrome, 0.01, 3))
    for o in parts:
        parent_to(o, root)
drawer = add_beveled_box("Storage_Drawer", (2.2, 0.06, 0.3), (0.0, -1.02, 0.22), mat_cream, 0.02, 3)
parent_to(drawer, root)
parent_to(add_beveled_box("Storage_Drawer_Pull", (1.0, 0.06, 0.05), (0.0, -1.07, 0.27), mat_brass, 0.02, 3), root)
parent_to(add_beveled_box("Kick_Plate", (2.3, 0.04, 0.06), (0.0, -0.98, 0.03), mat_iron, 0.012, 3), root)
parent_to(add_beveled_box("Anti_Tip_Bracket", (0.25, 0.25, 0.12), (-1.0, 0.94, 0.06), mat_iron, 0.015, 3), root)
for o in _K.corded((0.5 * 12, 1.0 * 12 + 0.1, 0.45 * 12), "y", "nema_14_50p",
                   {"cord": mat_cord, "metal": mat_chrome}, floor_z=0.0):
    parent_to(o, root)

# Stand-use socket & collider
parent_to(add_empty("Socket_StandUse", (0.0, -2.2, 0.0)), root)
parent_to(add_collider_box("Collider_Box_01", (2.5, 2.1, 3.6), (0.0, 0.0, 1.8)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
