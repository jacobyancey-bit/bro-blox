import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "base_tool_chest"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_red = make_mat("Body_Paint_ShopRed", (0.72, 0.18, 0.16, 1.0), roughness=0.42)
    mat_hw = make_mat("Hardware_Chrome_Pull", (0.78, 0.80, 0.84, 1.0), roughness=0.26, metallic=0.88)
    mat_wheel = make_mat("Accent_Caster_Black", (0.15, 0.15, 0.16, 1.0), roughness=0.72)

    casters = []
    for i, (cx, cy) in enumerate([(-1.25, -0.7), (1.25, -0.7), (-1.25, 0.7), (1.25, 0.7)], 1):
        w = add_cylinder(f"Accent_Caster_0{i}", 0.16, 0.14, (cx, cy, 0.16), rot_euler=(0, math.radians(90), 0), mat=mat_wheel)
        casters.append(w)
        # swivel fork + top plate bolted under the cabinet
        casters.append(add_beveled_box(f"Accent_Caster_Fork_0{i}", (0.2, 0.3, 0.12), (cx, cy, 0.30), bevel_width=0.02, segments=3, mat=mat_hw))

    cabinet = add_beveled_box("Body_Cabinet", (3.0, 1.85, 2.85), (0, 0, 1.72), bevel_width=0.04, segments=2, mat=mat_red)

    drawers = []
    for i, dz in enumerate([0.92, 1.62, 2.38], 1):
        d = add_beveled_box(f"Drawer_0{i}", (2.68, 1.65, 0.56), (0, -0.14, dz), bevel_width=0.025, segments=2, mat=mat_red)
        p = add_beveled_box(f"Hardware_DrawerPull_0{i}", (1.95, 0.08, 0.09), (0, -0.99, dz + 0.08), bevel_width=0.015, segments=2, mat=mat_hw)
        parent_to(p, d)
        set_origin_to_point(d, (0, -0.14, dz))
        drawers.append(d)

    # tubular push handle on the right end + keyed cylinder lock (locks every drawer via the side bar)
    hw_parts = [add_cylinder("Hardware_SideHandle_Bar", 0.05, 1.4, (1.72, 0.0, 2.6), rot_euler=(math.radians(90), 0, 0), mat=mat_hw)]
    for sy in (-0.65, 0.65):
        hw_parts.append(add_cylinder(f"Hardware_SideHandle_Post_{'L' if sy < 0 else 'R'}", 0.04, 0.24, (1.61, sy, 2.6),
                                     rot_euler=(0, math.radians(90), 0), mat=mat_hw))
    hw_parts.append(add_cylinder("Hardware_Lock", 0.06, 0.06, (1.15, -0.94, 2.95), rot_euler=(math.radians(90), 0, 0), mat=mat_hw))
    s_place = add_empty("Socket_ItemPlace_01", (0.0, 0.0, 3.15))
    s_stand = add_empty("Socket_StandUse_01", (0.0, -1.75, 0.0))
    col = add_collider_box("Collider_Box_01", (3.5, 1.92, 3.16), (0.2, 0, 1.58))

    for obj in [cabinet, s_place, s_stand, col, *casters, *drawers, *hw_parts]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
