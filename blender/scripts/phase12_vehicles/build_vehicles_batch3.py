import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
    reset_scene, make_mat, add_beveled_box, add_cylinder,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---

OUT = os.path.join(REPO_ROOT, "public", "models", "phase12_vehicles")
os.makedirs(OUT, exist_ok=True)


def mats():
    return {
        "housing": make_mat("Body_Housing_Dark", (0.14, 0.15, 0.17, 1.0), roughness=0.44, metallic=0.72),
        "chrome": make_mat("Hardware_Chrome_Reflector", (0.82, 0.84, 0.88, 1.0), roughness=0.18, metallic=0.92),
        "glass": make_mat("Glass_Lens_Clear", (0.90, 0.95, 0.98, 0.55), roughness=0.08, metallic=0.05),
        "smoked": make_mat("Glass_Lens_Smoked", (0.20, 0.22, 0.25, 0.65), roughness=0.12, metallic=0.15),
        "led_white": make_mat("Lamp_Bulb_Emissive_White", (1.0, 0.98, 0.94, 1.0), roughness=0.20),
        "led_amber": make_mat("Lamp_Bulb_Emissive_Amber", (1.0, 0.62, 0.14, 1.0), roughness=0.22),
        "led_red": make_mat("Lamp_Bulb_Emissive_Red", (0.92, 0.14, 0.12, 1.0), roughness=0.22),
    }


# --- Headlights & Lightbars (8) ---
def build_truck_halogen_dual():
    aid = "mod_light_truck_halogen_dual"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 2.25
        objs.append(add_beveled_box(f"Body_Housing_{side}", (0.88, 0.28, 0.92), (sx, 0, 0.46), bevel_width=0.03, segments=2, mat=m["housing"]))
        objs.append(add_beveled_box(f"Lamp_Bulb_Emissive_Hi_{side}", (0.68, 0.10, 0.34), (sx, -0.11, 0.64), bevel_width=0.02, segments=2, mat=m["led_white"]))
        objs.append(add_beveled_box(f"Lamp_Bulb_Emissive_Lo_{side}", (0.68, 0.10, 0.30), (sx, -0.11, 0.26), bevel_width=0.02, segments=2, mat=m["led_amber"]))
        objs.append(add_beveled_box(f"Glass_Lens_{side}", (0.84, 0.06, 0.88), (sx, -0.15, 0.46), bevel_width=0.02, segments=2, mat=m["glass"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (5.45, 0.40, 0.96), (0, -0.04, 0.48))


def build_truck_projector_black():
    aid = "mod_light_truck_projector_black"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 2.25
        objs.append(add_beveled_box(f"Body_Housing_{side}", (0.96, 0.30, 0.72), (sx, 0, 0.36), bevel_width=0.03, segments=2, mat=m["housing"]))
        objs.append(add_cylinder(f"Lamp_Bulb_Emissive_Proj_{side}", 0.16, 0.12, (sx - side * 0.16, -0.12, 0.36), rot_euler=(math.radians(90), 0, 0), mat=m["led_white"]))
        objs.append(add_cylinder(f"Lamp_Bulb_Emissive_DRL_{side}", 0.12, 0.12, (sx + side * 0.18, -0.12, 0.36), rot_euler=(math.radians(90), 0, 0), mat=m["led_white"]))
        objs.append(add_beveled_box(f"Glass_SmokedLens_{side}", (0.92, 0.06, 0.68), (sx, -0.16, 0.36), bevel_width=0.02, segments=2, mat=m["smoked"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (5.52, 0.42, 0.76), (0, -0.04, 0.38))


def build_car_sedan_sleek():
    aid = "mod_light_car_sedan_sleek"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 1.95
        h = add_beveled_box(f"Body_Housing_{side}", (1.15, 0.34, 0.34), (sx, 0, 0.17), bevel_width=0.04, segments=2, mat=m["housing"])
        h.rotation_euler = (0, 0, side * math.radians(-10))
        l = add_beveled_box(f"Lamp_Bulb_Emissive_{side}", (1.02, 0.10, 0.14), (sx, -0.14, 0.17), bevel_width=0.02, segments=2, mat=m["led_white"])
        l.rotation_euler = (0, 0, side * math.radians(-10))
        g = add_beveled_box(f"Glass_Lens_{side}", (1.12, 0.06, 0.30), (sx, -0.18, 0.17), bevel_width=0.03, segments=2, mat=m["glass"])
        g.rotation_euler = (0, 0, side * math.radians(-10))
        objs.extend([h, l, g])
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (5.10, 0.46, 0.40), (0, -0.06, 0.20))


def build_car_round_classic():
    aid = "mod_light_car_round_classic"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 1.95
        objs.append(add_cylinder(f"Hardware_Bezel_{side}", 0.36, 0.24, (sx, 0, 0.36), rot_euler=(math.radians(90), 0, 0), mat=m["chrome"]))
        objs.append(add_cylinder(f"Lamp_Bulb_Emissive_{side}", 0.30, 0.08, (sx, -0.10, 0.36), rot_euler=(math.radians(90), 0, 0), mat=m["led_white"]))
        objs.append(add_cylinder(f"Glass_Lens_{side}", 0.32, 0.05, (sx, -0.14, 0.36), rot_euler=(math.radians(90), 0, 0), mat=m["glass"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (4.68, 0.34, 0.74), (0, -0.04, 0.37))


def build_car_popup():
    aid = "mod_light_car_popup"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 1.85
        pod = add_beveled_box(f"Lid_Hinge_Pod_{side}", (0.86, 0.68, 0.42), (sx, 0, 0.21), bevel_width=0.03, segments=2, mat=m["housing"])
        bulb = add_beveled_box(f"Lamp_Bulb_Emissive_{side}", (0.72, 0.08, 0.30), (sx, -0.34, 0.21), bevel_width=0.02, segments=2, mat=m["led_white"])
        glass = add_beveled_box(f"Glass_Lens_{side}", (0.76, 0.04, 0.32), (sx, -0.36, 0.21), bevel_width=0.015, segments=2, mat=m["glass"])
        parent_to(bulb, pod)
        parent_to(glass, pod)
        set_origin_to_point(pod, (sx, 0.30, 0.08))
        objs.append(pod)
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (4.62, 0.76, 0.46), (0, -0.04, 0.23))


def build_suv_matrix():
    aid = "mod_light_suv_matrix"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 2.25
        objs.append(add_beveled_box(f"Body_Housing_{side}", (0.62, 0.30, 1.15), (sx, 0, 0.575), bevel_width=0.03, segments=2, mat=m["housing"]))
        for i, bz in enumerate((0.25, 0.575, 0.90), 1):
            objs.append(add_beveled_box(f"Lamp_Bulb_Emissive_{side}_{i}", (0.44, 0.10, 0.22), (sx, -0.12, bz), bevel_width=0.02, segments=2, mat=m["led_white"]))
        objs.append(add_beveled_box(f"Glass_Lens_{side}", (0.58, 0.06, 1.10), (sx, -0.16, 0.575), bevel_width=0.02, segments=2, mat=m["glass"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (5.16, 0.42, 1.18), (0, -0.04, 0.59))


def build_suv_fog_bumper():
    aid = "mod_light_suv_fog_bumper"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 1.95
        objs.append(add_beveled_box(f"Body_Pod_{side}", (0.52, 0.28, 0.42), (sx, 0, 0.21), bevel_width=0.03, segments=2, mat=m["housing"]))
        objs.append(add_beveled_box(f"Lamp_Bulb_Emissive_Amber_{side}", (0.42, 0.08, 0.30), (sx, -0.12, 0.21), bevel_width=0.02, segments=2, mat=m["led_amber"]))
        objs.append(add_beveled_box(f"Glass_Lens_{side}", (0.46, 0.05, 0.34), (sx, -0.15, 0.21), bevel_width=0.015, segments=2, mat=m["glass"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (4.46, 0.38, 0.46), (0, -0.04, 0.23))


def build_roof_lightbar():
    aid = "mod_light_roof_lightbar"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    bar = add_beveled_box("Body_LightbarHousing", (4.6, 0.32, 0.26), (0, 0, 0.13), bevel_width=0.03, segments=2, mat=m["housing"])
    strip = add_beveled_box("Lamp_Bulb_Emissive_Bar", (4.35, 0.10, 0.16), (0, -0.14, 0.13), bevel_width=0.015, segments=2, mat=m["led_white"])
    lens = add_beveled_box("Glass_Lens_Bar", (4.45, 0.05, 0.20), (0, -0.17, 0.13), bevel_width=0.015, segments=2, mat=m["glass"])
    br_l = add_beveled_box("Hardware_Bracket_L", (0.14, 0.26, 0.34), (-2.34, 0.02, 0.10), bevel_width=0.015, segments=2, mat=m["housing"])
    br_r = add_beveled_box("Hardware_Bracket_R", (0.14, 0.26, 0.34), (2.34, 0.02, 0.10), bevel_width=0.015, segments=2, mat=m["housing"])
    for o in (bar, strip, lens, br_l, br_r):
        parent_to(o, root)
    finish(root, aid, (4.86, 0.40, 0.38), (0, -0.04, 0.14))


# --- Taillights (3) ---
def build_taillight_truck_blade():
    aid = "mod_taillight_truck_blade"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 2.55
        objs.append(add_beveled_box(f"Body_Housing_{side}", (0.48, 0.26, 1.48), (sx, 0, 0.74), bevel_width=0.03, segments=2, mat=m["housing"]))
        objs.append(add_beveled_box(f"Lamp_Bulb_Emissive_Red_{side}", (0.34, 0.10, 1.18), (sx, 0.10, 0.78), bevel_width=0.02, segments=2, mat=m["led_red"]))
        objs.append(add_beveled_box(f"Glass_RedLens_{side}", (0.44, 0.05, 1.40), (sx, 0.14, 0.74), bevel_width=0.02, segments=2, mat=m["smoked"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (5.62, 0.36, 1.52), (0, 0.04, 0.76))


def build_taillight_car_bar():
    aid = "mod_taillight_car_bar"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    housing = add_beveled_box("Body_TailbarHousing", (5.1, 0.22, 0.32), (0, 0, 0.16), bevel_width=0.03, segments=2, mat=m["housing"])
    strip = add_beveled_box("Lamp_Bulb_Emissive_RedBar", (4.88, 0.10, 0.16), (0, 0.09, 0.16), bevel_width=0.015, segments=2, mat=m["led_red"])
    lens = add_beveled_box("Glass_SmokedLens", (5.0, 0.05, 0.26), (0, 0.12, 0.16), bevel_width=0.015, segments=2, mat=m["smoked"])
    for o in (housing, strip, lens):
        parent_to(o, root)
    finish(root, aid, (5.16, 0.32, 0.36), (0, 0.04, 0.18))


def build_taillight_suv_wrap():
    aid = "mod_taillight_suv_wrap"
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = mats()
    objs = []
    for side in (-1, 1):
        sx = side * 2.55
        objs.append(add_beveled_box(f"Body_Housing_{side}", (0.64, 0.42, 0.88), (sx, 0, 0.44), bevel_width=0.04, segments=2, mat=m["housing"]))
        objs.append(add_beveled_box(f"Lamp_Bulb_Emissive_Red_{side}", (0.50, 0.10, 0.64), (sx, 0.18, 0.48), bevel_width=0.02, segments=2, mat=m["led_red"]))
        objs.append(add_beveled_box(f"Glass_SmokedLens_{side}", (0.60, 0.06, 0.82), (sx, 0.22, 0.44), bevel_width=0.03, segments=2, mat=m["smoked"]))
    for o in objs:
        parent_to(o, root)
    finish(root, aid, (5.78, 0.54, 0.92), (0, 0.06, 0.46))


def main():
    builders = [
        build_truck_halogen_dual,
        build_truck_projector_black,
        build_car_sedan_sleek,
        build_car_round_classic,
        build_car_popup,
        build_suv_matrix,
        build_suv_fog_bumper,
        build_roof_lightbar,
        build_taillight_truck_blade,
        build_taillight_car_bar,
        build_taillight_suv_wrap,
    ]
    run_builders(builders)
    print(f"[phase12_vehicles] Built {len(builders)} batch-3 lighting modules.")


if __name__ == "__main__":
    main()
