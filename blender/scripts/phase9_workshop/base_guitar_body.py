import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)
from hb_guitar_shapes import add_extruded_guitar_body, PROFILE_STRAT

ASSET_ID = "base_guitar_body"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_body = make_mat("Body_Guitar_Sunburst", (0.52, 0.24, 0.14, 1.0), roughness=0.34, metallic=0.06)
    mat_accent = make_mat("Accent_Pickguard_Cream", (0.92, 0.89, 0.81, 1.0), roughness=0.42)
    mat_hw = make_mat("Hardware_Chrome", (0.80, 0.82, 0.86, 1.0), roughness=0.22, metallic=0.90)

    # True contoured S-style double-cutaway solid body (slim realistic 0.125 ft depth!)
    body = add_extruded_guitar_body("Body_GuitarContour", PROFILE_STRAT, thickness=0.125, bevel_w=0.026, bevel_segs=3, mat=mat_body)
    # Contoured pickguard + output jack boat + 3 volume/tone knobs + 5-way selector + strap buttons
    pickguard = add_beveled_box("Accent_Pickguard", (0.46, 0.014, 0.68), (0.04, -0.066, 0.88), bevel_width=0.006, segments=2, mat=mat_accent)
    bridge = add_beveled_box("Hardware_Bridge", (0.30, 0.028, 0.14), (0, -0.072, 0.56), bevel_width=0.008, segments=2, mat=mat_hw)
    knobs = [
        add_cylinder(f"Hardware_Knob_0{i+1}", 0.036, 0.042, (0.24 + i * 0.055, -0.084, 0.44 + i * 0.11), rot_euler=(math.radians(90), 0, 0), mat=mat_accent, verts=16)
        for i in range(3)
    ]
    switch = add_beveled_box("Hardware_PickupSwitch", (0.022, 0.042, 0.048), (0.22, -0.086, 0.68), bevel_width=0.006, segments=2, mat=mat_accent)
    jack = add_beveled_box("Hardware_JackPlate", (0.06, 0.018, 0.12), (0.26, -0.068, 0.24), bevel_width=0.006, segments=2, mat=mat_hw)
    strap_bot = add_cylinder("Hardware_StrapPin_Bot", 0.022, 0.035, (0.0, 0.0, 0.02), mat=mat_hw, verts=12)
    strap_top = add_cylinder("Hardware_StrapPin_Top", 0.020, 0.035, (-0.37, 0.0, 1.38), rot_euler=(0, math.radians(-18), 0), mat=mat_hw, verts=12)

    s_neck = add_empty("Socket_Neck", (0.0, 0.0, 1.24))
    s_pickup_n = add_empty("Socket_Pickup_Neck", (0.0, -0.066, 1.06))
    s_pickup_b = add_empty("Socket_Pickup_Bridge", (0.0, -0.066, 0.74))
    s_bridge = add_empty("Socket_Bridge", (0.0, -0.066, 0.56))
    s_stand = add_empty("Socket_StandUse_01", (0.0, -1.2, 0.0))

    col = add_collider_box("Collider_Box_01", (1.16, 0.20, 1.44), (0, 0, 0.72))

    for obj in [body, pickguard, bridge, *knobs, switch, jack, strap_bot, strap_top, s_neck, s_pickup_n, s_pickup_b, s_bridge, s_stand, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
