import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_pillowy_box, add_cylinder,
    add_empty, add_collider_box, parent_to, export_glb,
)

ASSET_ID = "mod_truck_headlights_led"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    # Recessed/baked flush into the truck front fascia pockets, each lamp wrapped in
    # ONE solid smooth rounded glass lens capsule with internal chrome reflector + LED emitter
    mat_housing = make_mat("Body_Housing_Black", (0.12, 0.13, 0.15, 1.0), roughness=0.46, metallic=0.55)
    mat_chrome = make_mat("Hardware_Reflector_Chrome", (0.86, 0.88, 0.92, 1.0), roughness=0.14, metallic=0.92)
    mat_led = make_mat("Accent_Lamp_Bulb_Emissive", (0.98, 0.96, 0.88, 1.0), roughness=0.16, emission=(1.0, 0.96, 0.85, 1.0), emission_strength=2.6)
    mat_glass = make_mat("Glass_Lens_Clear", (0.92, 0.96, 1.0, 0.34), roughness=0.05, metallic=0.12, alpha=0.34)

    parts = []
    for tag, sx in [("L", -2.26), ("R", 2.26)]:
        # Recessed dark inner bucket sitting flush inside Fender_Front_Fascia
        bucket = add_pillowy_box(f"Body_Housing_{tag}", (1.10, 0.24, 0.56), (sx, 0.04, 0), mat_housing, bevel_width=0.10, segments=4)
        # Chrome reflector dish inside the bucket
        reflector = add_pillowy_box(f"Hardware_Reflector_{tag}", (0.94, 0.12, 0.42), (sx, -0.02, 0), mat_chrome, bevel_width=0.08, segments=4)
        # Main glowing LED core + sleek DRL bar
        bulb = add_pillowy_box(f"Lamp_Bulb_Emissive_{tag}", (0.86, 0.10, 0.34), (sx, -0.06, 0), mat_led, bevel_width=0.07, segments=4)
        proj = add_cylinder(f"Lamp_Bulb_Emissive_Proj_{tag}", 0.13, 0.08, (sx, -0.08, 0), rot_euler=(math.radians(90), 0, 0), mat=mat_led)
        # Single solid rounded glass cover wrapping smoothly around the recessed light pocket
        lens = add_pillowy_box(f"Glass_Lens_{tag}", (1.12, 0.18, 0.58), (sx, -0.07, 0), mat_glass, bevel_width=0.14, segments=5)
        parts.extend([bucket, reflector, bulb, proj, lens])

    col = add_collider_box("Collider_Box_01", (5.6, 0.40, 0.64), (0, -0.04, 0))
    for obj in [*parts, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
