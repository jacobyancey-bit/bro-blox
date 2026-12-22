import os
import bpy

ASSET_ID = "liv_sofa_loveseat"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "living", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.84, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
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


def parent_to(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


# ---------------------------------------------------------------------------
# Build Asset (Blender -Y = glTF +Z front)
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_fabric = make_mat("Mat_Linen_Terracotta", (0.76, 0.44, 0.34, 1.0), roughness=0.88)
mat_pillow = make_mat("Mat_Linen_Cream", (0.92, 0.88, 0.80, 1.0), roughness=0.86)
mat_wood = make_mat("Mat_Oak_Warm", (0.55, 0.34, 0.20, 1.0), roughness=0.68)

# 4 stubby wooden legs
for i, (lx, ly) in enumerate([(-2.35, -1.05), (2.35, -1.05), (-2.35, 1.05), (2.35, 1.05)], start=1):
    leg = add_beveled_box(f"Sofa_Leg_0{i}", (0.28, 0.28, 0.35), (lx, ly, 0.175), mat_wood, 0.04, 2)
    parent_to(leg, root)

# Base frame, armrests, backrest
base = add_beveled_box("Sofa_Base", (5.5, 2.75, 0.65), (0.0, 0.0, 0.675), mat_fabric, 0.08, 3)
arm_l = add_beveled_box("Sofa_Arm_L", (0.65, 2.75, 1.55), (-2.425, 0.0, 1.425), mat_fabric, 0.10, 3)
arm_r = add_beveled_box("Sofa_Arm_R", (0.65, 2.75, 1.55), (2.425, 0.0, 1.425), mat_fabric, 0.10, 3)
back = add_beveled_box("Sofa_Back", (4.35, 0.70, 1.85), (0.0, 1.02, 1.875), mat_fabric, 0.12, 3)

# 2 Plush seat cushions (top surface at Z = 1.55 ft)
cush_l = add_beveled_box("Sofa_Cushion_L", (2.10, 2.05, 0.55), (-1.06, -0.32, 1.275), mat_fabric, 0.12, 3)
cush_r = add_beveled_box("Sofa_Cushion_R", (2.10, 2.05, 0.55), (1.06, -0.32, 1.275), mat_fabric, 0.12, 3)
import sys as _s1  # noqa: E402
_s1.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from lathe import welt_loop  # noqa: E402
for _t, _x in (("L", -1.06), ("R", 1.06)):          # piping round each seat cushion's top edge
    parent_to(welt_loop(f"Sofa_Cushion_{_t}_Welt", (_x, -0.32, 1.275 + 0.275 - 0.07), 2.02, 1.97, 0.02, mat_fabric, corner=0.16), root)

# Throw pillow accents
pil_l = add_beveled_box("Sofa_Pillow_L", (0.95, 0.36, 0.95), (-1.55, 0.45, 1.98), mat_pillow, 0.10, 2)
pil_l.rotation_euler = (-0.22, 0.0, 0.32)
pil_r = add_beveled_box("Sofa_Pillow_R", (0.95, 0.36, 0.95), (1.55, 0.45, 1.98), mat_pillow, 0.10, 2)
pil_r.rotation_euler = (-0.22, 0.0, -0.32)

for o in (base, arm_l, arm_r, back, cush_l, cush_r, pil_l, pil_r):
    parent_to(o, root)

# Seat Sockets (exact cushion top Z = 1.55 ft)
parent_to(add_empty("Socket_Seat_01", (-1.06, -0.35, 1.55)), root)
parent_to(add_empty("Socket_Seat_02", (1.06, -0.35, 1.55)), root)

# Collider
parent_to(add_collider_box("Collider_Box_01", (5.5, 2.8, 2.8), (0.0, 0.0, 1.4)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
