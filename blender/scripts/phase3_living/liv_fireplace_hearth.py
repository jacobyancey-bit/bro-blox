import os
import bpy

ASSET_ID = "liv_fireplace_hearth"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "living", f"{ASSET_ID}.glb")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.82, metallic=0.0, emission=None, emission_strength=0.0):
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


def parent_to(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


# ---------------------------------------------------------------------------
# Build Asset
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_stone = make_mat("Mat_Hearth_Stone", (0.62, 0.59, 0.55, 1.0), roughness=0.88)
mat_brick = make_mat("Mat_Firebox_Dark", (0.20, 0.18, 0.18, 1.0), roughness=0.92)
mat_wood = make_mat("Mat_Oak_Warm", (0.50, 0.31, 0.18, 1.0), roughness=0.70)
mat_fire = make_mat(
    "Mat_Fire_Glow",
    (1.0, 0.45, 0.10, 1.0),
    roughness=0.50,
    emission=(1.0, 0.42, 0.08, 1.0),
    emission_strength=2.5,
)

# Hearth base slab
hearth = add_beveled_box("Hearth_Base", (4.5, 2.0, 0.35), (0.0, 0.0, 0.175), mat_stone, 0.03, 2)

# Left/right masonry pillars & back wall
pillar_l = add_beveled_box("Hearth_Pillar_L", (1.0, 1.4, 3.65), (-1.65, 0.30, 2.175), mat_stone, 0.04, 2)
pillar_r = add_beveled_box("Hearth_Pillar_R", (1.0, 1.4, 3.65), (1.65, 0.30, 2.175), mat_stone, 0.04, 2)
fire_back = add_beveled_box("Firebox_Back", (2.3, 0.35, 3.10), (0.0, 0.82, 1.90), mat_brick, 0.02, 1)

# Chimney breast above mantel to 8.0 ft ceiling
mantel = add_beveled_box("Trim_Mantel", (4.6, 1.65, 0.32), (0.0, 0.18, 4.16), mat_wood, 0.035, 2)
chimney = add_beveled_box("Chimney_Breast", (3.6, 1.25, 3.68), (0.0, 0.38, 6.16), mat_stone, 0.04, 2)

# Firewood logs
log_1 = add_beveled_box("Fire_Log_01", (1.2, 0.28, 0.28), (-0.15, 0.25, 0.49), mat_wood, 0.06, 2)
log_1.rotation_euler = (0.0, 0.0, 0.22)
log_2 = add_beveled_box("Fire_Log_02", (1.1, 0.26, 0.26), (0.15, 0.32, 0.68), mat_wood, 0.06, 2)
log_2.rotation_euler = (0.0, 0.0, -0.35)

# Stylized low-poly emissive flame cluster (toggleable)
fire_mesh = add_beveled_box("Fire_Emissive_Toggle", (0.95, 0.55, 1.05), (0.0, 0.26, 1.05), mat_fire, 0.18, 2)
fire_mesh.rotation_euler = (0.0, 0.0, 0.785)

for o in (hearth, pillar_l, pillar_r, fire_back, mantel, chimney, log_1, log_2, fire_mesh):
    parent_to(o, root)

# Sockets
parent_to(add_empty("Fire_Light_Socket", (0.0, 0.10, 1.30)), root)
parent_to(add_empty("Socket_StandUse", (0.0, -2.0, 0.0)), root)
parent_to(add_empty("Socket_ItemPlace_01", (-1.15, 0.05, 4.32)), root)
parent_to(add_empty("Socket_ItemPlace_02", (1.15, 0.05, 4.32)), root)

# Collider
parent_to(add_collider_box("Collider_Box_01", (4.5, 2.0, 8.0), (0.0, 0.0, 4.0)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
