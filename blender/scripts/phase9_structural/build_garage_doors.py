"""
Phase 9C: Working Modular Garage Doors (4 Styles) + Wall Power Opener Switch
Exports 5 .glb assets to public/models/structural/:
  - arch_garage_door_classic.glb       (10 x 0.6 x 8.5 ft Raised-Panel Sectional with upper glass lites)
  - arch_garage_door_carriage.glb      (10 x 0.6 x 8.5 ft Carriage House X-Brace Barn with iron straps)
  - arch_garage_door_modern_glass.glb  (10 x 0.6 x 8.5 ft Full-View Aluminum & Frosted/Clear Glass Grid)
  - arch_garage_door_roll.glb          (10 x 0.6 x 8.5 ft Corrugated Metal Roll-Up Door)
  - arch_garage_switch_wall.glb        (Wall-mounted illuminated Garage Power Opener Switch)

Clear drive-through opening: 8.6 ft wide x 6.9 ft tall (comfortably clears 6.2 ft wide x 4.8 ft tall vehicles).
Animated node: `Garage_Door_Panel` slides +6.4 ft up along +Y (glTF) into the upper header housing.
"""
import sys
import os
import bpy

sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from hb_helpers import *

PHASE_DIR = "structural"


def _build_garage_frame(root):
    mat_plaster = make_mat("Mat_Plaster_Cream", (0.93, 0.90, 0.85, 1.0), roughness=0.86)
    mat_trim = make_mat("Mat_Trim_Wood", (0.55, 0.34, 0.20, 1.0), roughness=0.68)
    mat_track = make_mat("Mat_Metal_Track", (0.28, 0.30, 0.32, 1.0), roughness=0.45, metallic=0.65)

    # Left & Right structural jamb walls (10 ft total width, 8.6 ft clear drive opening)
    parent_to(add_beveled_box("Wall_Jamb_L", (0.70, 0.56, 8.5), (-4.65, 0.0, 4.25), mat_plaster, 0.02, 1), root)
    parent_to(add_beveled_box("Wall_Jamb_R", (0.70, 0.56, 8.5), (4.65, 0.0, 4.25), mat_plaster, 0.02, 1), root)
    # Upper header lintel (Z in [6.95, 8.50])
    parent_to(add_beveled_box("Wall_Header", (8.60, 0.56, 1.55), (0.0, 0.0, 7.725), mat_plaster, 0.02, 1), root)
    # Exterior trim surround
    parent_to(add_beveled_box("Trim_Jamb_L", (0.24, 0.68, 7.15), (-4.28, 0.0, 3.575), mat_trim, 0.025, 2), root)
    parent_to(add_beveled_box("Trim_Jamb_R", (0.24, 0.68, 7.15), (4.28, 0.0, 3.575), mat_trim, 0.025, 2), root)
    parent_to(add_beveled_box("Trim_Header", (8.90, 0.72, 0.28), (0.0, 0.0, 7.05), mat_trim, 0.025, 2), root)
    # Interior metal vertical tracks
    parent_to(add_beveled_box("Track_L", (0.12, 0.14, 7.10), (-4.22, 0.28, 3.55), mat_track, 0.01, 1), root)
    parent_to(add_beveled_box("Track_R", (0.12, 0.14, 7.10), (4.22, 0.28, 3.55), mat_track, 0.01, 1), root)

    # Jamb colliders (leaving the 8.6 ft center opening clear when open!)
    parent_to(add_collider_box("Collider_Box_01", (0.70, 0.56, 8.5), (-4.65, 0.0, 4.25)), root)
    parent_to(add_collider_box("Collider_Box_02", (0.70, 0.56, 8.5), (4.65, 0.0, 4.25)), root)


def build_garage_classic():
    reset_scene()
    root = bpy.data.objects.new("arch_garage_door_classic", None)
    bpy.context.collection.objects.link(root)
    _build_garage_frame(root)

    mat_door = make_mat("Mat_Door_Paint", (0.94, 0.92, 0.88, 1.0), roughness=0.72)
    mat_glass = make_mat("Mat_Glass_Clear", (0.78, 0.88, 0.94, 1.0), roughness=0.14, metallic=0.06, alpha=0.44)
    mat_hw = make_mat("Mat_Hardware_Iron", (0.20, 0.21, 0.23, 1.0), roughness=0.48, metallic=0.55)

    panel = add_empty("Garage_Door_Panel", (0.0, 0.0, 0.0))
    parent_to(panel, root)

    # 4 horizontal sectional slabs + raised coffered panels
    for row in range(4):
        rz = 0.86 + row * 1.72
        parent_to(add_beveled_box(f"Door_Section_{row+1}", (8.52, 0.16, 1.66), (0.0, 0.0, rz), mat_door, 0.025, 2), panel)
        for col in range(4):
            cx = -3.0 + col * 2.0
            if row == 3:
                # Top row: glass window lites!
                parent_to(add_beveled_box(f"Glass_Lite_{col+1}", (1.42, 0.19, 0.88), (cx, -0.01, rz), mat_glass, 0.015, 1), panel)
            else:
                parent_to(add_beveled_box(f"Door_Panel_R{row+1}C{col+1}", (1.52, 0.20, 1.04), (cx, -0.02, rz), mat_door, 0.03, 2), panel)

    # Bottom pull handle
    parent_to(add_beveled_box("Door_Handle", (0.68, 0.14, 0.10), (0.0, -0.14, 0.92), mat_hw, 0.02, 2), panel)
    export_glb("arch_garage_door_classic.glb", PHASE_DIR)


def build_garage_carriage():
    reset_scene()
    root = bpy.data.objects.new("arch_garage_door_carriage", None)
    bpy.context.collection.objects.link(root)
    _build_garage_frame(root)

    mat_wood = make_mat("Mat_Door_Oak", (0.58, 0.38, 0.23, 1.0), roughness=0.68)
    mat_glass = make_mat("Mat_Glass_Warm", (0.86, 0.84, 0.72, 1.0), roughness=0.18, alpha=0.48)
    mat_iron = make_mat("Mat_Hardware_Iron", (0.18, 0.19, 0.21, 1.0), roughness=0.52, metallic=0.58)

    panel = add_empty("Garage_Door_Panel", (0.0, 0.0, 0.0))
    parent_to(panel, root)

    # Planked carriage backing
    parent_to(add_beveled_box("Door_Carriage_Slab", (8.52, 0.16, 6.90), (0.0, 0.0, 3.45), mat_wood, 0.025, 2), panel)
    # 2 giant carriage-door X-braced frames
    for side_idx, sx in enumerate((-2.12, 2.12), start=1):
        parent_to(add_beveled_box(f"Door_Carriage_FrameL_{side_idx}", (0.28, 0.22, 4.95), (sx - 1.85, -0.04, 2.55), mat_wood, 0.025, 2), panel)
        parent_to(add_beveled_box(f"Door_Carriage_FrameR_{side_idx}", (0.28, 0.22, 4.95), (sx + 1.85, -0.04, 2.55), mat_wood, 0.025, 2), panel)
        parent_to(add_beveled_box(f"Door_Carriage_MidRail_{side_idx}", (3.95, 0.22, 0.28), (sx, -0.04, 4.92), mat_wood, 0.025, 2), panel)
        parent_to(add_beveled_box(f"Door_Carriage_BotRail_{side_idx}", (3.95, 0.22, 0.28), (sx, -0.04, 0.22), mat_wood, 0.025, 2), panel)
        # Cross X braces
        d1 = add_beveled_box(f"Door_BraceA_{side_idx}", (4.65, 0.18, 0.24), (sx, -0.04, 2.56), mat_wood, 0.02, 2)
        d1.rotation_euler = (0.0, 0.84, 0.0)
        d2 = add_beveled_box(f"Door_BraceB_{side_idx}", (4.65, 0.18, 0.24), (sx, -0.04, 2.56), mat_wood, 0.02, 2)
        d2.rotation_euler = (0.0, -0.84, 0.0)
        parent_to(d1, panel)
        parent_to(d2, panel)
        # Iron strap hinges & ring pulls
        for hz in (1.25, 4.10):
            hx = -3.75 if side_idx == 1 else 3.75
            parent_to(add_beveled_box(f"Hardware_Strap_{side_idx}_{hz}", (0.95, 0.08, 0.16), (hx, -0.14, hz), mat_iron, 0.015, 1), panel)
        parent_to(add_beveled_box(f"Hardware_Pull_{side_idx}", (0.14, 0.14, 0.56), (sx + (1.45 if side_idx == 1 else -1.45), -0.15, 2.65), mat_iron, 0.02, 2), panel)

    # Top carriage window row (6 panes)
    for i in range(6):
        gx = -3.45 + i * 1.38
        parent_to(add_beveled_box(f"Glass_Carriage_{i+1}", (1.06, 0.20, 1.18), (gx, -0.01, 5.95), mat_glass, 0.02, 1), panel)

    export_glb("arch_garage_door_carriage.glb", PHASE_DIR)


def build_garage_modern_glass():
    reset_scene()
    root = bpy.data.objects.new("arch_garage_door_modern_glass", None)
    bpy.context.collection.objects.link(root)
    _build_garage_frame(root)

    mat_frame = make_mat("Mat_Door_Aluminum", (0.18, 0.20, 0.23, 1.0), roughness=0.38, metallic=0.68)
    mat_glass = make_mat("Mat_Glass_Frosted", (0.80, 0.88, 0.92, 1.0), roughness=0.32, metallic=0.05, alpha=0.56)

    panel = add_empty("Garage_Door_Panel", (0.0, 0.0, 0.0))
    parent_to(panel, root)

    # Sleek aluminum perimeter + horizontal rails + vertical mullions
    for rz in (0.12, 1.82, 3.52, 5.22, 6.82):
        parent_to(add_beveled_box(f"Door_Alum_Rail_{rz}", (8.54, 0.18, 0.22), (0.0, 0.0, rz), mat_frame, 0.015, 1), panel)
    for mx in (-4.18, -2.08, 0.0, 2.08, 4.18):
        parent_to(add_beveled_box(f"Door_Alum_Mullion_{mx}", (0.20, 0.18, 6.88), (mx, 0.0, 3.46), mat_frame, 0.015, 1), panel)

    # Full-view glass panes across all 4 rows x 4 columns
    for row in range(4):
        gz = 0.97 + row * 1.70
        for col in range(4):
            gx = -3.13 + col * 2.09
            parent_to(add_beveled_box(f"Glass_Modern_R{row+1}C{col+1}", (1.88, 0.06, 1.48), (gx, 0.0, gz), mat_glass, 0.01, 1), panel)

    export_glb("arch_garage_door_modern_glass.glb", PHASE_DIR)


def build_garage_roll():
    reset_scene()
    root = bpy.data.objects.new("arch_garage_door_roll", None)
    bpy.context.collection.objects.link(root)
    _build_garage_frame(root)

    mat_metal = make_mat("Mat_Door_Steel", (0.64, 0.67, 0.70, 1.0), roughness=0.44, metallic=0.58)
    mat_hood = make_mat("Mat_Hardware_Steel", (0.34, 0.36, 0.39, 1.0), roughness=0.48, metallic=0.65)

    # Top roller drum hood mounted on header
    parent_to(add_beveled_box("Roller_Hood", (8.72, 0.62, 0.72), (0.0, 0.24, 7.25), mat_hood, 0.06, 2), root)

    panel = add_empty("Garage_Door_Panel", (0.0, 0.0, 0.0))
    parent_to(panel, root)

    # 12 horizontal corrugated steel slats
    for i in range(12):
        sz = 0.30 + i * 0.57
        parent_to(add_beveled_box(f"Door_Slat_{i+1}", (8.50, 0.14, 0.52), (0.0, 0.0, sz), mat_metal, 0.03, 2), panel)

    parent_to(add_beveled_box("Door_Bottom_Bar", (8.54, 0.20, 0.18), (0.0, -0.02, 0.09), mat_hood, 0.02, 2), panel)
    export_glb("arch_garage_door_roll.glb", PHASE_DIR)


def build_garage_switch_wall():
    reset_scene()
    root = bpy.data.objects.new("arch_garage_switch_wall", None)
    bpy.context.collection.objects.link(root)

    mat_plate = make_mat("Mat_Switch_Housing", (0.92, 0.91, 0.88, 1.0), roughness=0.55)
    mat_btn = make_mat("Mat_Switch_Button", (0.24, 0.26, 0.30, 1.0), roughness=0.40)
    mat_led = make_mat(
        "Mat_Switch_LED",
        (0.20, 0.90, 0.45, 1.0),
        roughness=0.20,
        emission=(0.20, 0.95, 0.48, 1.0),
        emission_strength=0.4,
    )

    # Wall-mounted garage opener box (mounts flush on wall face at local Y = 0, extending toward -Y front)
    parent_to(add_beveled_box("Switch_Plate", (0.42, 0.10, 0.68), (0.0, -0.05, 0.0), mat_plate, 0.025, 2), root)
    parent_to(add_beveled_box("Switch_Button", (0.26, 0.08, 0.30), (0.0, -0.11, -0.06), mat_btn, 0.02, 2), root)
    parent_to(add_beveled_box("Switch_LED_Emissive", (0.22, 0.04, 0.09), (0.0, -0.11, 0.20), mat_led, 0.01, 1), root)
    export_glb("arch_garage_switch_wall.glb", PHASE_DIR)


if __name__ == "__main__":
    build_garage_classic()
    build_garage_carriage()
    build_garage_modern_glass()
    build_garage_roll()
    build_garage_switch_wall()
