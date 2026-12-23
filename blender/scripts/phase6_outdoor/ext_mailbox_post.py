import os
import bpy
from mathutils import Vector

ASSET_ID = "ext_mailbox_post"
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "outdoor", f"{ASSET_ID}.glb")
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
# Build Asset (Front flap faces Blender -Y -> glTF +Z)
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_wood = make_mat("Mat_Post_Oak", (0.54, 0.34, 0.20, 1.0), roughness=0.75)
mat_box = make_mat("Mat_Mailbox_Blue", (0.28, 0.44, 0.58, 1.0), roughness=0.58, metallic=0.25)
mat_flag = make_mat("Mat_Flag_Red", (0.84, 0.24, 0.20, 1.0), roughness=0.52, metallic=0.15)

# Post & support arm
post = add_beveled_box("Mailbox_Post", (0.34, 0.34, 3.05), (0.0, 0.12, 1.525), mat_wood, 0.03, 2)
arm = add_beveled_box("Mailbox_Arm", (0.32, 1.15, 0.22), (0.0, -0.05, 2.95), mat_wood, 0.025, 2)
box_body = add_beveled_box("Mailbox_Body", (0.86, 1.32, 0.72), (0.0, -0.05, 3.42), mat_box, 0.12, 3)
for o in (post, arm, box_body):
    parent_to(o, root)

# Hinged Front Flap (pivot at bottom front edge Y = -0.71, Z = 3.08)
flap = add_beveled_box("Mailbox_Flap", (0.82, 0.08, 0.68), (0.0, -0.73, 3.42), mat_box, 0.04, 2)
set_origin_to_point(flap, (0.0, -0.73, 3.08))
parent_to(flap, root)

# Door hinge pin along the bottom front edge + spring latch tab at the top of the door
parent_to(add_beveled_box("Flap_Hinge", (0.78, 0.07, 0.07), (0.0, -0.74, 3.10), mat_box, 0.02, 2), root)
parent_to(add_beveled_box("Flap_Latch", (0.16, 0.06, 0.08), (0.0, -0.79, 3.70), mat_flag, 0.02, 2), root)

# Toggleable Red Flag (pivot at right side X = 0.46, Y = -0.15, Z = 3.30)
flag = add_beveled_box("Flag_Toggle", (0.05, 0.14, 0.62), (0.46, -0.15, 3.60), mat_flag, 0.01, 1)
set_origin_to_point(flag, (0.46, -0.15, 3.30))
parent_to(flag, root)

# Socket & Collider
parent_to(add_empty("Socket_StandUse", (0.0, -1.5, 0.0)), root)
parent_to(add_collider_box("Collider_Box_01", (1.0, 1.4, 3.8), (0.0, 0.0, 1.9)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
