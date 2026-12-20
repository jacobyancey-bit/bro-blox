import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "base_tablesaw"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")

def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_cabinet = make_mat("Body_Metal_Cream", (0.86, 0.83, 0.76, 1.0), roughness=0.48)
    mat_top = make_mat("Hardware_CastIron", (0.30, 0.32, 0.34, 1.0), roughness=0.38, metallic=0.84)
    mat_accent = make_mat("Accent_Saw_SafetyOrange", (0.86, 0.42, 0.16, 1.0), roughness=0.45)
    mat_blade = make_mat("Hardware_Steel_Blade", (0.72, 0.74, 0.78, 1.0), roughness=0.25, metallic=0.90)

    cabinet = add_beveled_box("Body_Cabinet", (2.8, 2.2, 2.86), (0, 0, 1.43), bevel_width=0.04, segments=2, mat=mat_cabinet)
    deck = add_beveled_box("Hardware_TableDeck", (4.2, 2.6, 0.14), (0, 0, 2.93), bevel_width=0.02, segments=2, mat=mat_top)

    fence = add_beveled_box("Hardware_Fence_Slide", (0.16, 2.52, 0.24), (0.85, 0, 3.12), bevel_width=0.02, segments=2, mat=mat_accent)
    set_origin_to_point(fence, (0.85, 0, 3.12))

    blade = add_cylinder("Saw_Blade", 0.36, 0.03, (0, 0, 3.02), rot_euler=(0, math.radians(90), 0), mat=mat_blade)
    set_origin_to_point(blade, (0, 0, 3.02))
    guard = add_beveled_box("Accent_BladeGuard", (0.12, 0.78, 0.22), (0, 0, 3.24), bevel_width=0.03, segments=2, mat=mat_accent)

    switch = add_beveled_box("Switch_Toggle", (0.22, 0.10, 0.28), (-0.75, -1.12, 2.25), bevel_width=0.02, segments=2, mat=mat_accent)
    set_origin_to_point(switch, (-0.75, -1.12, 2.25))

    s_work = add_empty("Socket_WorkItem_01", (0.0, 0.0, 3.0))
    s_stand = add_empty("Socket_StandUse_01", (0.0, -2.0, 0.0))
    col = add_collider_box("Collider_Box_01", (4.25, 2.65, 3.1), (0, 0, 1.55))

    for obj in [cabinet, deck, fence, blade, guard, switch, s_work, s_stand, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)

if __name__ == "__main__":
    build()
