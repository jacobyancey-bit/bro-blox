import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_pillowy_box, add_cylinder,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "mod_truck_bed_short"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_paint = make_mat("Body_Paint_SlateBlue", (0.28, 0.40, 0.52, 1.0), roughness=0.34, metallic=0.18)
    # Rugged matte spray-in bedliner + slightly darker recessed pocket/channel tone
    mat_liner = make_mat("Accent_BedLiner_Spray", (0.12, 0.125, 0.135, 1.0), roughness=0.94)
    mat_liner_rib = make_mat("Accent_BedLiner_Rib", (0.15, 0.155, 0.165, 1.0), roughness=0.90)
    mat_recess = make_mat("Accent_BedPocket_Dark", (0.05, 0.055, 0.06, 1.0), roughness=0.96)
    mat_hw = make_mat("Hardware_Chrome_Trim", (0.78, 0.80, 0.84, 1.0), roughness=0.24, metallic=0.88)

    # Spray-lined truck bed floor + inner protective wall liners
    floor = add_pillowy_box("Accent_BedFloor", (5.56, 6.14, 0.28), (0, 0, 0.14), mat_liner, bevel_width=0.06, segments=3)
    liner_front = add_pillowy_box("Accent_BedLinerFront", (5.26, 0.08, 1.56), (0, -2.78, 1.04), mat_liner, bevel_width=0.03, segments=3)
    liner_l = add_pillowy_box("Accent_BedLinerWall_L", (0.08, 5.80, 1.54), (2.58, 0, 1.04), mat_liner, bevel_width=0.03, segments=3)
    liner_r = add_pillowy_box("Accent_BedLinerWall_R", (0.08, 5.80, 1.54), (-2.58, 0, 1.04), mat_liner, bevel_width=0.03, segments=3)

    # Corrugated longitudinal floor ribs (authentic spray-in bedliner ridges & dips)
    bed_details = [liner_front, liner_l, liner_r]
    for i in range(7):
        rx = -1.65 + i * 0.55
        bed_details.append(
            add_pillowy_box(f"Accent_BedRib_0{i+1}", (0.20, 5.45, 0.06), (rx, 0.02, 0.295), mat_liner_rib, bevel_width=0.025, segments=3)
        )

    # Sculpted rounded INNER WHEEL-WELL FENDERS inside the bed (completely enclose rear shocks/suspension!)
    well_l = add_pillowy_box("Accent_InnerWheelWell_L", (0.96, 2.65, 1.08), (2.22, 0.30, 0.72), mat_liner, bevel_width=0.28, segments=5)
    well_r = add_pillowy_box("Accent_InnerWheelWell_R", (0.96, 2.65, 1.08), (-2.22, 0.30, 0.72), mat_liner, bevel_width=0.28, segments=5)
    well_cap_l = add_pillowy_box("Accent_WellTopRib_L", (0.76, 2.15, 0.07), (2.22, 0.30, 1.25), mat_liner_rib, bevel_width=0.03, segments=3)
    well_cap_r = add_pillowy_box("Accent_WellTopRib_R", (0.76, 2.15, 0.07), (-2.22, 0.30, 1.25), mat_liner_rib, bevel_width=0.03, segments=3)
    bed_details.extend([well_l, well_r, well_cap_l, well_cap_r])

    # 4 recessed corner tie-down pockets + chrome D-ring hooks + 2 front bed drain holes + 4 top-rail stake pockets
    for idx, (tx, ty) in enumerate(((2.52, -2.42), (-2.52, -2.42), (2.52, 2.48), (-2.52, 2.48)), 1):
        bed_details.append(add_pillowy_box(f"Accent_TiePocket_0{idx}", (0.12, 0.34, 0.28), (tx, ty, 0.58), mat_recess, bevel_width=0.03, segments=2))
        bed_details.append(add_cylinder(f"Hardware_TieRing_0{idx}", 0.08, 0.04, (tx - math.copysign(0.06, tx), ty, 0.58), rot_euler=(0, math.radians(90), 0), mat=mat_hw))
        # Top bed-rail stake-pocket holes
        bed_details.append(add_pillowy_box(f"Accent_StakeHole_0{idx}", (0.18, 0.32, 0.06), (math.copysign(2.80, tx), ty, 1.97), mat_recess, bevel_width=0.015, segments=2))

    # Front bed floor drain holes / recessed dips
    bed_details.append(add_cylinder("Accent_DrainHole_L", 0.11, 0.05, (1.42, -2.52, 0.28), mat=mat_recess))
    bed_details.append(add_cylinder("Accent_DrainHole_R", 0.11, 0.05, (-1.42, -2.52, 0.28), mat=mat_recess))

    # Outer sculpted painted bed walls + black protective top bed-rail caps
    wall_f = add_pillowy_box("Body_BedFront", (5.95, 0.34, 1.85), (0, -2.98, 1.05), mat_paint, bevel_width=0.14, segments=4)
    wall_l = add_pillowy_box("Body_BedSide_L", (0.42, 6.25, 1.85), (-2.80, 0, 1.05), mat_paint, bevel_width=0.16, segments=5)
    wall_r = add_pillowy_box("Body_BedSide_R", (0.42, 6.25, 1.85), (2.80, 0, 1.05), mat_paint, bevel_width=0.16, segments=5)
    rail_cap_l = add_pillowy_box("Accent_BedRailCap_L", (0.38, 6.08, 0.08), (-2.80, 0, 1.95), mat_liner, bevel_width=0.03, segments=3)
    rail_cap_r = add_pillowy_box("Accent_BedRailCap_R", (0.38, 6.08, 0.08), (2.80, 0, 1.95), mat_liner, bevel_width=0.03, segments=3)
    flare_l = add_pillowy_box("Fender_Flare_BL", (0.26, 2.45, 0.32), (-3.02, 0.30, 0.72), mat_liner, bevel_width=0.10, segments=4)
    flare_r = add_pillowy_box("Fender_Flare_BR", (0.26, 2.45, 0.32), (3.02, 0.30, 0.72), mat_liner, bevel_width=0.10, segments=4)

    # HD Exterior Trim: Sculpted driver-side (+X) Fuel Filler Door + Finger Notch + 4 Upper Bed-Rail Chrome Cleats
    fuel_seam = add_pillowy_box("Accent_FuelDoorSeam", (0.04, 0.84, 0.68), (2.995, -1.55, 1.26), mat_recess, bevel_width=0.015, segments=3)
    fuel_door = add_pillowy_box("Body_FuelDoor", (0.055, 0.76, 0.60), (3.01, -1.55, 1.26), mat_paint, bevel_width=0.025, segments=4)
    fuel_notch = add_pillowy_box("Accent_FuelDoorNotch", (0.03, 0.09, 0.24), (3.03, -1.24, 1.26), mat_recess, bevel_width=0.01, segments=2)
    bed_details.extend([fuel_seam, fuel_door, fuel_notch])
    for ci, (cx, cy) in enumerate(((2.80, -1.45), (-2.80, -1.45), (2.80, 1.55), (-2.80, 1.55)), 1):
        bed_details.append(add_pillowy_box(f"Accent_CleatPad_0{ci}", (0.16, 0.36, 0.04), (cx, cy, 2.00), mat_recess, bevel_width=0.01, segments=2))
        bed_details.append(add_pillowy_box(f"Hardware_RailCleat_0{ci}", (0.10, 0.26, 0.08), (cx, cy, 2.05), mat_hw, bevel_width=0.025, segments=3))

    # Tailgate with recessed handle bezel, backup camera lens & chrome tailgate emblem bar
    tailgate = add_pillowy_box("Door_Leaf_Tailgate", (5.34, 0.28, 1.72), (0, 3.02, 1.02), mat_paint, bevel_width=0.12, segments=4)
    tg_liner = add_pillowy_box("Accent_TailgateLiner", (5.16, 0.06, 1.54), (0, 2.86, 1.02), mat_liner, bevel_width=0.02, segments=2)
    tg_bezel = add_pillowy_box("Accent_TailgateHandleBezel", (1.06, 0.08, 0.28), (0, 3.13, 1.66), mat_recess, bevel_width=0.03, segments=3)
    latch = add_pillowy_box("Hardware_TailgateLatch", (0.64, 0.10, 0.14), (-0.06, 3.17, 1.66), mat_hw, bevel_width=0.03, segments=3)
    cam_ring = add_cylinder("Hardware_BackupCamBezel", 0.055, 0.05, (0.38, 3.165, 1.66), rot_euler=(math.radians(90), 0, 0), mat=mat_hw)
    cam_lens = add_cylinder("Glass_BackupCamLens", 0.035, 0.055, (0.38, 3.17, 1.66), rot_euler=(math.radians(90), 0, 0), mat=mat_recess)
    tg_badge_back = add_pillowy_box("Accent_TailgateEmblemBack", (1.42, 0.05, 0.26), (0, 3.15, 1.24), mat_recess, bevel_width=0.02, segments=3)
    tg_badge = add_pillowy_box("Hardware_TailgateEmblemBar", (1.28, 0.05, 0.16), (0, 3.175, 1.24), mat_hw, bevel_width=0.02, segments=3)
    for tg_child in (tg_liner, tg_bezel, latch, cam_ring, cam_lens, tg_badge_back, tg_badge):
        parent_to(tg_child, tailgate)
    set_origin_to_point(tailgate, (0, 3.02, 0.16))

    s_cargo = add_empty("Socket_ItemPlace_01", (0.0, 0.0, 0.32))
    col = add_collider_box("Collider_Box_01", (6.05, 6.3, 1.98), (0, 0, 0.99))

    for obj in [floor, *bed_details, wall_f, wall_l, wall_r, rail_cap_l, rail_cap_r, flare_l, flare_r, tailgate, s_cargo, col]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
