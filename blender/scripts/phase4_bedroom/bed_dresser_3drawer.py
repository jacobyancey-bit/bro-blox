import os
import bpy
from mathutils import Vector

ASSET_ID = "bed_dresser_3drawer"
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


def build_drawer(name, w, h, depth, front_y, cz, mat_front, mat_box, pulls, mat_pull):
    """Drawer = overlay front + open-top box (bottom, sides, back) parented to the front; pivot on the front face so it
    slides along -Y. pulls: x offsets of the pulls."""
    front = add_beveled_box(f"{name}_Front", (w, 0.06, h), (0.0, front_y - 0.03, cz), mat_front, 0.02, 3)
    set_origin_to_point(front, (0.0, front_y, cz))
    parent_to(front, root)
    bw, bh, t = w - 0.3, h - 0.16, 0.04
    y0, y1 = front_y, front_y + depth
    for part, size, c in (("Bottom", (bw, depth, t), (0.0, (y0 + y1) / 2, cz - bh / 2 + t / 2)),
                          ("SideL", (t, depth, bh), (-bw / 2 + t / 2, (y0 + y1) / 2, cz)),
                          ("SideR", (t, depth, bh), (bw / 2 - t / 2, (y0 + y1) / 2, cz)),
                          ("Back", (bw, t, bh), (0.0, y1 - t / 2, cz))):
        parent_to(add_beveled_box(f"{name}_DrawerBox_{part}", size, c, mat_box, 0.01, 3), front)
    for i, kx in enumerate(pulls):
        parent_to(add_beveled_box(f"{name}_Pull_{i}", (0.14, 0.10, 0.12), (kx, front_y - 0.11, cz), mat_pull, 0.02, 3), front)
    return front


# ---------------------------------------------------------------------------
# Build Asset
# ---------------------------------------------------------------------------
reset_scene()
root = bpy.data.objects.new(ASSET_ID, None)
bpy.context.collection.objects.link(root)

mat_wood = make_mat("Mat_Oak_Warm", (0.55, 0.34, 0.20, 1.0), roughness=0.68)
mat_body = make_mat("Mat_Cream_Painted", (0.91, 0.87, 0.80, 1.0), roughness=0.74)
mat_brass = make_mat("Mat_Brass_Brushed", (0.78, 0.64, 0.36, 1.0), roughness=0.38, metallic=0.45)

# Legs
for i, (lx, ly) in enumerate([(-1.55, -0.60), (1.55, -0.60), (-1.55, 0.60), (1.55, 0.60)], start=1):
    parent_to(add_beveled_box(f"Dresser_Leg_0{i}", (0.22, 0.22, 0.35), (lx, ly, 0.175), mat_wood, 0.03, 2), root)

# Carcass & beveled oak top
carcass = add_beveled_box("Dresser_Body", (3.40, 1.50, 2.48), (0.0, 0.0, 1.59), mat_body, 0.03, 2)
top = add_beveled_box("Dresser_Top", (3.55, 1.62, 0.17), (0.0, 0.0, 2.915), mat_wood, 0.03, 2)
parent_to(carcass, root)
parent_to(top, root)

# Case side panels (proud of the painted body) + 3 drawers: overlay fronts with even reveals, open boxes behind
for t, sx in (("L", -1), ("R", 1)):
    parent_to(add_beveled_box(f"Dresser_Side_{t}", (0.06, 1.52, 2.48), (sx * 1.70, 0.0, 1.59), mat_body, 0.02, 3), root)
for idx, dz in enumerate([0.82, 1.62, 2.42], start=1):
    build_drawer(f"Drawer_0{idx}", 3.18, 0.72, 1.25, -0.75, dz, mat_body, mat_wood, (-0.85, 0.85), mat_brass)

# Sockets & Collider
parent_to(add_empty("Socket_StandUse", (0.0, -1.8, 0.0)), root)
parent_to(add_empty("Socket_ItemPlace_01", (-0.9, 0.0, 3.0)), root)
parent_to(add_empty("Socket_ItemPlace_02", (0.9, 0.0, 3.0)), root)
parent_to(add_collider_box("Collider_Box_01", (3.5, 1.6, 3.0), (0.0, 0.0, 1.5)), root)

# Plant routing (P4): the shared exporter honours --asset/--output so this builds in the sandbox like every factory
import sys as _sys  # noqa: E402
_sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_shared"))
from hb_helpers import export_glb as _plant_export_glb, finish_smooth as _plant_finish  # noqa: E402
_plant_finish()
_plant_export_glb(OUT_PATH)
