import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_pillowy_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


def build_gas_can():
    aid = "prop_gas_can"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    mat_red = make_mat("Body_GasCan_Red", (0.82, 0.14, 0.12, 1.0), roughness=0.38)
    mat_yellow = make_mat("Accent_Spout_Yellow", (0.94, 0.76, 0.12, 1.0), roughness=0.40)
    mat_dark = make_mat("Hardware_Cap_Dark", (0.14, 0.15, 0.17, 1.0), roughness=0.55)

    body = add_pillowy_box("Body_GasCan", (0.92, 0.56, 1.12), (0, 0, 0.56), mat_red, bevel_width=0.09, segments=4)
    handle = add_pillowy_box("Body_Handle", (0.52, 0.14, 0.12), (-0.12, 0, 1.24), mat_red, bevel_width=0.04, segments=3)
    post_l = add_cylinder("Body_HandlePost_L", 0.055, 0.18, (-0.34, 0, 1.15), mat=mat_red)
    post_r = add_cylinder("Body_HandlePost_R", 0.055, 0.18, (0.10, 0, 1.15), mat=mat_red)
    cap = add_cylinder("Hardware_Cap", 0.10, 0.08, (0.28, 0, 1.15), mat=mat_dark)
    spout = add_cylinder("Accent_Spout", 0.042, 0.42, (0.38, 0, 1.34), rot_euler=(0, math.radians(28), 0), mat=mat_yellow)
    col = add_collider_box("Collider_Box_01", (1.05, 0.65, 1.55), (0, 0, 0.78))
    for o in (body, handle, post_l, post_r, cap, spout, col):
        parent_to(o, root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


def build_gas_pump():
    aid = "prop_gas_pump"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    mat_red = make_mat("Body_Pump_VintageRed", (0.76, 0.16, 0.16, 1.0), roughness=0.32, metallic=0.18)
    mat_cream = make_mat("Accent_Pump_Cream", (0.94, 0.90, 0.82, 1.0), roughness=0.38)
    mat_chrome = make_mat("Hardware_Chrome", (0.82, 0.84, 0.88, 1.0), roughness=0.20, metallic=0.90)
    mat_dark = make_mat("Accent_Hose_Black", (0.14, 0.15, 0.17, 1.0), roughness=0.72)
    mat_glow = make_mat("Lamp_Bulb_Emissive_Globe", (1.0, 0.96, 0.84, 1.0), roughness=0.18, emission=(1.0, 0.95, 0.80, 1.0), emission_strength=2.2)

    base = add_pillowy_box("Body_PumpBase", (2.25, 1.65, 0.36), (0, 0, 0.18), mat_dark, bevel_width=0.06, segments=3)
    column = add_pillowy_box("Body_PumpCabinet", (1.92, 1.32, 4.95), (0, 0, 2.82), mat_red, bevel_width=0.16, segments=4)
    face = add_pillowy_box("Accent_PumpFace", (1.42, 0.12, 1.52), (0, -0.66, 3.68), mat_cream, bevel_width=0.04, segments=3)
    bezel = add_pillowy_box("Hardware_FaceBezel", (1.52, 0.08, 1.62), (0, -0.62, 3.68), mat_chrome, bevel_width=0.04, segments=3)
    globe_neck = add_cylinder("Hardware_GlobeNeck", 0.24, 0.26, (0, 0, 5.42), mat=mat_chrome)
    globe = add_cylinder("Lamp_Bulb_Emissive_Top", 0.56, 0.34, (0, 0, 5.95), rot_euler=(math.radians(90), 0, 0), mat=mat_glow)
    nozzle_hook = add_pillowy_box("Hardware_NozzleDock", (0.28, 0.38, 0.72), (1.06, -0.10, 3.15), mat_chrome, bevel_width=0.04, segments=3)
    hose = add_cylinder("Accent_FuelHose", 0.065, 2.45, (1.12, 0.08, 2.15), rot_euler=(0, math.radians(10), 0), mat=mat_dark)
    # pump nozzle hung in the dock: grip body, trigger guard and the spout pointing down into the boot
    nozzle = add_pillowy_box("Hardware_Nozzle_Grip", (0.16, 0.46, 0.22), (1.13, -0.16, 3.30), mat_chrome, bevel_width=0.05, segments=3)
    guard = add_pillowy_box("Hardware_Nozzle_Guard", (0.06, 0.34, 0.05), (1.13, -0.18, 3.13), mat_chrome, bevel_width=0.02, segments=3)
    spout = add_cylinder("Hardware_Nozzle_Spout", 0.035, 0.42, (1.13, -0.40, 3.05), rot_euler=(math.radians(20), 0, 0), mat=mat_chrome)
    s_use = add_empty("Socket_StandUse_01", (0.0, -2.5, 0.0))
    col = add_collider_box("Collider_Box_01", (2.4, 1.8, 6.4), (0, 0, 3.2))
    for o in (base, column, face, bezel, globe_neck, globe, nozzle_hook, hose, nozzle, guard, spout, s_use, col):
        parent_to(o, root)
    export_glb(os.path.join(OUT, f"{aid}.glb"))


def main():
    build_gas_can()
    build_gas_pump()
    print("[phase12_vehicles] Exported prop_gas_can & prop_gas_pump")


if __name__ == "__main__":
    main()
