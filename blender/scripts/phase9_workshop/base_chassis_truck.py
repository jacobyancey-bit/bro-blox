import os, sys, math, bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_beveled_box, add_pillowy_box, add_cylinder,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "base_chassis_truck"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_frame = make_mat("Body_Frame_Steel", (0.20, 0.22, 0.24, 1.0), roughness=0.55, metallic=0.68)
    mat_paint = make_mat("Roof_FrontClip_Paint", (0.20, 0.36, 0.28, 1.0), roughness=0.34, metallic=0.22)
    mat_grille = make_mat("Accent_Grille_Dark", (0.12, 0.13, 0.15, 1.0), roughness=0.58, metallic=0.45)
    mat_hw = make_mat("Hardware_Chrome_Trim", (0.78, 0.80, 0.84, 1.0), roughness=0.24, metallic=0.88)
    mat_glass = make_mat("Glass_TailLens_Wrap", (0.86, 0.90, 0.94, 0.36), roughness=0.06, metallic=0.12, alpha=0.36)

    # Ladder frame (lifted +0.32 ft for true coil-spring suspension clearance)
    rail_l = add_beveled_box("Body_FrameRail_L", (0.42, 15.0, 0.52), (-1.45, 0, 1.80), bevel_width=0.04, segments=3, mat=mat_frame)
    rail_r = add_beveled_box("Body_FrameRail_R", (0.42, 15.0, 0.52), (1.45, 0, 1.80), bevel_width=0.04, segments=3, mat=mat_frame)

    crosses = []
    for i, cy in enumerate([-6.6, -3.5, 0.2, 3.8, 6.6], 1):
        crosses.append(add_beveled_box(f"Body_Crossmember_0{i}", (2.9, 0.42, 0.36), (0, cy, 1.80), bevel_width=0.03, segments=3, mat=mat_frame))

    # Wide heavy-duty solid axles + differential pumpkins + hub standoffs + 4 coilover shock struts
    # Front axle shifted forward to Y=-5.32 (closer to front bumper) with matching shocks, hubs & wheel wells
    axle_f = add_cylinder("Hardware_Axle_Front", 0.18, 6.55, (0, -5.32, 1.18), rot_euler=(0, math.radians(90), 0), mat=mat_frame)
    axle_r = add_cylinder("Hardware_Axle_Rear", 0.20, 6.55, (0, 4.5, 1.18), rot_euler=(0, math.radians(90), 0), mat=mat_frame)
    diff_f = add_pillowy_box("Hardware_Diff_Front", (0.68, 0.66, 0.62), (0, -5.32, 1.18), mat_frame, bevel_width=0.20, segments=4)
    diff_r = add_pillowy_box("Hardware_Diff_Rear", (0.74, 0.72, 0.68), (0, 4.5, 1.18), mat_frame, bevel_width=0.22, segments=4)
    susp_parts = [diff_f, diff_r]
    for tag, sx, sy in [("FL", -2.35, -5.32), ("FR", 2.35, -5.32), ("BL", -2.35, 4.5), ("BR", 2.35, 4.5)]:
        susp_parts.append(add_cylinder(f"Hardware_Shock_{tag}", 0.14, 1.05, (sx, sy, 1.65), mat=mat_hw))
        susp_parts.append(add_cylinder(f"Hardware_HubSpacer_{tag}", 0.34, 0.28, (math.copysign(3.15, sx), sy, 1.18), rot_euler=(0, math.radians(90), 0), mat=mat_hw))

    # Running boards / side step trim centered cleanly between front & rear wheel wells + heavy steel frame-mount brackets!
    step_l = add_pillowy_box("Accent_RunningBoard_L", (0.50, 4.55, 0.16), (3.10, -0.72, 1.72), mat_grille, bevel_width=0.06, segments=4)
    step_r = add_pillowy_box("Accent_RunningBoard_R", (0.50, 4.55, 0.16), (-3.10, -0.72, 1.72), mat_grille, bevel_width=0.06, segments=4)
    step_trim_l = add_pillowy_box("Hardware_StepTrim_L", (0.08, 4.35, 0.08), (3.35, -0.72, 1.72), mat_hw, bevel_width=0.02, segments=3)
    step_trim_r = add_pillowy_box("Hardware_StepTrim_R", (0.08, 4.35, 0.08), (-3.35, -0.72, 1.72), mat_hw, bevel_width=0.02, segments=3)
    pinch_l = add_pillowy_box("Accent_RockerPinch_L", (0.14, 5.20, 0.12), (2.78, -0.72, 1.66), mat_frame, bevel_width=0.03, segments=2)
    pinch_r = add_pillowy_box("Accent_RockerPinch_R", (0.14, 5.20, 0.12), (-2.78, -0.72, 1.66), mat_frame, bevel_width=0.03, segments=2)
    susp_parts.extend([step_l, step_r, step_trim_l, step_trim_r, pinch_l, pinch_r])
    # 3 bolted steel chassis-to-step mounting bracket arms + vertical frame gusset plates per side (zero floating!)
    for side_tag, sgn in (("L", 1), ("R", -1)):
        for bi, by in enumerate((-2.45, -0.72, 1.00), 1):
            # Vertical frame-rail mounting plate
            susp_parts.append(
                add_pillowy_box(f"Hardware_StepPlate_{side_tag}_0{bi}", (0.10, 0.30, 0.34), (sgn * 1.66, by, 1.74), mat_frame, bevel_width=0.015, segments=2)
            )
            # Horizontal steel support beam spanning from ladder frame rail (X=±1.62) solidly under the running board (X=±3.10)
            susp_parts.append(
                add_pillowy_box(f"Hardware_StepArm_{side_tag}_0{bi}", (1.56, 0.18, 0.11), (sgn * 2.38, by, 1.61), mat_frame, bevel_width=0.02, segments=2)
            )
            # Angled gusset strut bracing frame rail to running board underside
            gus = add_pillowy_box(f"Hardware_StepGusset_{side_tag}_0{bi}", (0.78, 0.10, 0.08), (sgn * 2.04, by, 1.72), mat_frame, bevel_width=0.015, segments=2)
            gus.rotation_euler = (0, sgn * math.radians(16), 0)
            susp_parts.append(gus)

    # Nintendo-smooth rounded front & rear bumpers + recessed rounded-glass tail lamp assemblies
    bumper_f = add_pillowy_box("Hardware_Bumper_Front", (6.15, 0.70, 0.68), (0, -7.75, 1.88), mat_hw, bevel_width=0.22, segments=5)
    bumper_r = add_pillowy_box("Hardware_Bumper_Rear", (6.10, 0.62, 0.64), (0, 7.72, 1.86), mat_hw, bevel_width=0.20, segments=5)
    mat_brake = make_mat("Lamp_Brake_Red", (0.78, 0.08, 0.08, 1.0), roughness=0.22)
    mat_rev = make_mat("Lamp_Reverse_White", (0.92, 0.94, 0.98, 1.0), roughness=0.20)
    mat_turn = make_mat("Lamp_Turn_Amber", (0.95, 0.58, 0.08, 1.0), roughness=0.22)
    tail_lamps = [
        # Recessed dark bezel pockets + single-piece rounded glass wrap sitting DEAD FLUSH with tailgate back face (Y = 7.36)
        add_pillowy_box("Accent_TailPocket_L", (0.54, 0.18, 1.22), (2.74, 7.23, 2.86), mat_grille, bevel_width=0.06, segments=4),
        add_pillowy_box("Accent_TailPocket_R", (0.54, 0.18, 1.22), (-2.74, 7.23, 2.86), mat_grille, bevel_width=0.06, segments=4),
        add_pillowy_box("Lamp_Brake_L", (0.42, 0.10, 0.46), (2.74, 7.26, 2.88), mat_brake, bevel_width=0.03, segments=3),
        add_pillowy_box("Lamp_Brake_R", (0.42, 0.10, 0.46), (-2.74, 7.26, 2.88), mat_brake, bevel_width=0.03, segments=3),
        add_pillowy_box("Lamp_Reverse_L", (0.38, 0.10, 0.22), (2.74, 7.26, 2.46), mat_rev, bevel_width=0.03, segments=3),
        add_pillowy_box("Lamp_Reverse_R", (0.38, 0.10, 0.22), (-2.74, 7.26, 2.46), mat_rev, bevel_width=0.03, segments=3),
        add_pillowy_box("Lamp_Turn_L", (0.38, 0.10, 0.20), (2.74, 7.26, 3.26), mat_turn, bevel_width=0.03, segments=3),
        add_pillowy_box("Lamp_Turn_R", (0.38, 0.10, 0.20), (-2.74, 7.26, 3.26), mat_turn, bevel_width=0.03, segments=3),
        add_pillowy_box("Glass_TailWrap_L", (0.50, 0.14, 1.18), (2.74, 7.29, 2.86), mat_glass, bevel_width=0.06, segments=4),
        add_pillowy_box("Glass_TailWrap_R", (0.50, 0.14, 1.18), (-2.74, 7.29, 2.86), mat_glass, bevel_width=0.06, segments=4),
    ]
    susp_parts.extend(tail_lamps)

    # Closed sculpted front engine bay: high-clearance rounded fenders + wheel flares aligned to shifted front axle (Y=-5.32)
    fender_l = add_pillowy_box("Fender_Front_L", (1.20, 4.02, 1.48), (-2.34, -5.66, 3.16), mat_paint, bevel_width=0.28, segments=5)
    fender_r = add_pillowy_box("Fender_Front_R", (1.20, 4.02, 1.48), (2.34, -5.66, 3.16), mat_paint, bevel_width=0.28, segments=5)
    wheel_flare_fl = add_pillowy_box("Fender_Flare_FL", (0.58, 2.85, 0.28), (-3.12, -5.32, 2.88), mat_grille, bevel_width=0.10, segments=4)
    wheel_flare_fr = add_pillowy_box("Fender_Flare_FR", (0.58, 2.85, 0.28), (3.12, -5.32, 2.88), mat_grille, bevel_width=0.10, segments=4)
    wheel_flare_bl = add_pillowy_box("Fender_Flare_BL", (0.54, 2.85, 0.28), (-3.12, 4.50, 2.88), mat_grille, bevel_width=0.10, segments=4)
    wheel_flare_br = add_pillowy_box("Fender_Flare_BR", (0.54, 2.85, 0.28), (3.12, 4.50, 2.88), mat_grille, bevel_width=0.10, segments=4)

    # HD Exterior Trim: Chrome/Black Front Fender Badges + Slotted Windshield Wiper Cowl Grille & Washer Nozzles
    hd_trim = [
        add_pillowy_box("Accent_FenderBadgeBack_L", (0.06, 0.72, 0.24), (2.94, -4.08, 3.28), mat_grille, bevel_width=0.02, segments=3),
        add_pillowy_box("Hardware_FenderBadge_L", (0.04, 0.62, 0.14), (2.97, -4.08, 3.28), mat_hw, bevel_width=0.015, segments=3),
        add_pillowy_box("Accent_FenderBadgeBack_R", (0.06, 0.72, 0.24), (-2.94, -4.08, 3.28), mat_grille, bevel_width=0.02, segments=3),
        add_pillowy_box("Hardware_FenderBadge_R", (0.04, 0.62, 0.14), (-2.97, -4.08, 3.28), mat_hw, bevel_width=0.015, segments=3),
        # Slotted wiper cowl panel between hood rear (Y=-3.72) and cab firewall
        add_pillowy_box("Accent_WiperCowl", (4.65, 0.44, 0.14), (0.0, -3.56, 3.84), mat_grille, bevel_width=0.04, segments=3),
        add_pillowy_box("Accent_WasherNozzle_L", (0.14, 0.14, 0.08), (1.18, -3.56, 3.92), mat_frame, bevel_width=0.025, segments=2),
        add_pillowy_box("Accent_WasherNozzle_R", (0.14, 0.14, 0.08), (-1.18, -3.56, 3.92), mat_frame, bevel_width=0.025, segments=2),
    ]
    for ci in range(6):
        cx = -1.75 + ci * 0.70
        hd_trim.append(
            add_pillowy_box(f"Accent_CowlSlot_0{ci+1}", (0.48, 0.18, 0.04), (cx, -3.56, 3.90), mat_frame, bevel_width=0.01, segments=2)
        )
    susp_parts.extend(hd_trim)

    # Sculpted nose fascia with baked/recessed headlight bezel pockets
    nose_fascia = add_pillowy_box("Fender_Front_Fascia", (5.88, 0.66, 1.58), (0, -7.24, 3.00), mat_paint, bevel_width=0.24, segments=5)
    head_pocket_l = add_pillowy_box("Accent_HeadPocket_L", (1.18, 0.26, 0.64), (-2.26, -7.46, 2.98), mat_grille, bevel_width=0.12, segments=4)
    head_pocket_r = add_pillowy_box("Accent_HeadPocket_R", (1.18, 0.26, 0.64), (2.26, -7.46, 2.98), mat_grille, bevel_width=0.12, segments=4)
    grille_box = add_pillowy_box("Accent_Grille_Surround", (3.25, 0.24, 1.12), (0, -7.52, 3.02), mat_grille, bevel_width=0.10, segments=4)
    grille_bars = [
        add_pillowy_box(f"Hardware_GrilleBar_0{i+1}", (3.02, 0.14, 0.09), (0, -7.60, 2.68 + i * 0.22), mat_hw, bevel_width=0.03, segments=3)
        for i in range(4)
    ]

    # Interactive Hinged Hood (Lid_Hinge_Hood) — closed by default, swings up for engine maintenance!
    hood = add_pillowy_box("Lid_Hinge_Hood", (4.35, 3.72, 0.36), (0, -5.54, 3.90), mat_paint, bevel_width=0.14, segments=5)
    hood_bulge = add_pillowy_box("Lid_Hood_Scoop", (2.15, 2.85, 0.18), (0, -5.42, 4.08), mat_paint, bevel_width=0.07, segments=4)
    hood_emblem = add_pillowy_box("Hardware_Hood_Badge", (0.58, 0.14, 0.12), (0, -7.36, 3.90), mat_hw, bevel_width=0.04, segments=3)
    parent_to(hood_bulge, hood)
    parent_to(hood_emblem, hood)
    set_origin_to_point(hood, (0.0, -3.72, 3.90))

    sockets = [
        add_empty("Socket_Cab", (0.0, -1.8, 2.08)),
        add_empty("Socket_Bed", (0.0, 4.2, 2.08)),
        add_empty("Socket_Engine", (0.0, -5.4, 2.08)),
        add_empty("Socket_Transmission", (0.0, -2.8, 1.72)),
        add_empty("Socket_Headlights", (0.0, -7.48, 2.98)),
        add_empty("Socket_Wheel_FL", (-3.32, -5.32, 1.18)),
        add_empty("Socket_Wheel_FR", (3.32, -5.32, 1.18)),
        add_empty("Socket_Wheel_BL", (-3.32, 4.5, 1.18)),
        add_empty("Socket_Wheel_BR", (3.32, 4.5, 1.18)),
        # Batch A/D/E modular mechanical, exterior armor, light package, antenna & accessory sockets
        add_empty("Socket_Susp_F", (0.0, -5.32, 1.18)),
        add_empty("Socket_Susp_R", (0.0, 4.5, 1.18)),
        add_empty("Socket_Antenna", (-2.74, -3.76, 3.86)),
        add_empty("Socket_Exhaust", (0.0, 0.0, 1.48)),
        add_empty("Socket_Radiator", (0.0, -6.95, 2.08)),
        add_empty("Socket_Battery", (1.65, -5.85, 2.24)),
        add_empty("Socket_AirIntake", (-1.15, -5.25, 2.95)),
        add_empty("Socket_Driveshaft", (0.0, 0.85, 1.42)),
        add_empty("Socket_FuelTank", (-1.10, 1.45, 1.42)),
        add_empty("Socket_Bumper_F", (0.0, -7.85, 1.88)),
        add_empty("Socket_Bumper_R", (0.0, 7.82, 1.86)),
        add_empty("Socket_Grille", (0.0, -7.56, 3.02)),
        add_empty("Socket_RoofRack", (0.0, -1.35, 5.95)),
        add_empty("Socket_BedCover", (0.0, 4.20, 3.92)),
        add_empty("Socket_AccLights_Grille", (0.0, -7.62, 3.22)),
        add_empty("Socket_AccLights_Roof", (0.0, -3.55, 5.88)),
        add_empty("Socket_UnderbodyLight", (0.0, 0.0, 1.38)),
        add_empty("Socket_StandUse_01", (4.3, -5.4, 0.0)),
    ]

    col = add_collider_box("Collider_Box_01", (6.8, 16.0, 4.0), (0, 0, 2.0))

    for obj in [
        rail_l, rail_r, axle_f, axle_r, bumper_f, bumper_r,
        fender_l, fender_r, wheel_flare_fl, wheel_flare_fr, wheel_flare_bl, wheel_flare_br,
        nose_fascia, head_pocket_l, head_pocket_r, grille_box, hood, col,
        *crosses, *susp_parts, *grille_bars, *sockets,
    ]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
