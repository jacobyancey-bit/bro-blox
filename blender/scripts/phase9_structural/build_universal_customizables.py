"""
Phase 9B: Universal Structural Customizables
Exports 5 modular base shells + 23 swappable structural parts to public/models/structural/:
  - Office Chair: furn_office_chair_mod + 3 wheel sets + 3 armrest sets
  - Rocking Chair: furn_rocking_chair_mod + 2 runner styles + 2 backrest styles
  - Storage Chest: furn_storage_chest_mod + 2 lid styles + 1 divider tray
  - Modular Door Frame: arch_door_modular (reuses cabinet/door styles, glass & hardware)
  - Customizable Vehicle: veh_coupe_modular + 3 tire sets + 3 bumper sets + 2 fender sets
                          + 2 side skirt sets + 3 roof/sunroof/moonroof options
"""
import sys
import os
import math
import bpy

sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from hb_helpers import *

PHASE_DIR = "structural"


# ===========================================================================
# 1. MODULAR OFFICE CHAIR (Wheels + Armrests + Fabric Seat/Back + Base)
# ===========================================================================
def build_office_chair_mod():
    reset_scene()
    root = bpy.data.objects.new("furn_office_chair_mod", None)
    bpy.context.collection.objects.link(root)

    mat_metal = make_mat("Mat_Chair_Metal", (0.22, 0.24, 0.26, 1.0), roughness=0.42, metallic=0.55)
    mat_fabric = make_mat("Mat_Fabric_Seat", (0.42, 0.56, 0.47, 1.0), roughness=0.88)

    # Central pneumatic gas lift + 5-star hub
    parent_to(add_cylinder("Chair_GasLift", 0.09, 1.15, (0.0, 0.0, 0.85), (0, 0, 0), mat_metal, 14), root)
    for i in range(5):
        ang = i * (2 * math.pi / 5)
        lx = math.sin(ang) * 0.46
        ly = math.cos(ang) * 0.46
        leg = add_beveled_box(f"Chair_StarLeg_{i+1}", (0.12, 0.92, 0.09), (lx, ly, 0.28), mat_metal, 0.02, 2)
        leg.rotation_euler = (0, 0, -ang)
        parent_to(leg, root)

    # Cushioned seat & ergonomic backrest (tagged Fabric for independent upholstery swaps!)
    parent_to(add_beveled_box("Fabric_Seat_Cushion", (1.65, 1.58, 0.26), (0.0, -0.02, 1.52), mat_fabric, 0.09, 3), root)
    parent_to(add_beveled_box("Chair_Back_Spine", (0.24, 0.14, 1.35), (0.0, 0.72, 2.25), mat_metal, 0.03, 2), root)
    parent_to(add_beveled_box("Fabric_Backrest_Cushion", (1.52, 0.24, 1.48), (0.0, 0.64, 2.52), mat_fabric, 0.09, 3), root)

    # Sockets
    parent_to(add_empty("Socket_Wheels", (0.0, 0.0, 0.0)), root)
    parent_to(add_empty("Socket_Armrests", (0.0, 0.0, 1.52)), root)
    parent_to(add_empty("Socket_Seat_01", (0.0, -0.05, 1.65)), root)
    parent_to(add_collider_box("Collider_Box_01", (1.9, 1.9, 3.2), (0.0, 0.0, 1.6)), root)
    export_glb("furn_office_chair_mod.glb", PHASE_DIR)


def _chair_wheel_positions():
    return [(math.sin(i * 2 * math.pi / 5) * 0.86, math.cos(i * 2 * math.pi / 5) * 0.86) for i in range(5)]


def build_chair_wheels_std():
    reset_scene()
    root = bpy.data.objects.new("part_chair_wheels_std", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Wheels_Caster", (0.18, 0.19, 0.21, 1.0), roughness=0.65, metallic=0.15)
    for i, (wx, wy) in enumerate(_chair_wheel_positions(), start=1):
        parent_to(add_cylinder(f"Wheel_Caster_{i}", 0.11, 0.12, (wx, wy, 0.11), (0, math.pi / 2, 0), mat, 14), root)
    export_glb("part_chair_wheels_std.glb", PHASE_DIR)


def build_chair_wheels_sport():
    reset_scene()
    root = bpy.data.objects.new("part_chair_wheels_sport", None)
    bpy.context.collection.objects.link(root)
    mat_rim = make_mat("Mat_Wheels_Alloy", (0.82, 0.25, 0.24, 1.0), roughness=0.30, metallic=0.55)
    for i, (wx, wy) in enumerate(_chair_wheel_positions(), start=1):
        parent_to(add_cylinder(f"Wheel_Sport_Blade_{i}", 0.14, 0.07, (wx, wy, 0.14), (0, math.pi / 2, 0), mat_rim, 18), root)
    export_glb("part_chair_wheels_sport.glb", PHASE_DIR)


def build_chair_wheels_brass():
    reset_scene()
    root = bpy.data.objects.new("part_chair_wheels_brass", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Wheels_Brass", (0.79, 0.64, 0.36, 1.0), roughness=0.34, metallic=0.68)
    for i, (wx, wy) in enumerate(_chair_wheel_positions(), start=1):
        parent_to(add_cylinder(f"Wheel_Glide_Cap_{i}", 0.12, 0.18, (wx, wy, 0.09), (0, 0, 0), mat, 16), root)
    export_glb("part_chair_wheels_brass.glb", PHASE_DIR)


def build_chair_arms_loop():
    reset_scene()
    root = bpy.data.objects.new("part_chair_arms_loop", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Armrest_Pad", (0.24, 0.26, 0.28, 1.0), roughness=0.68)
    for side, sx in (("L", -0.92), ("R", 0.92)):
        parent_to(add_beveled_box(f"Arm_Loop_Top_{side}", (0.16, 1.10, 0.12), (sx, 0.02, 0.66), mat, 0.04, 2), root)
        parent_to(add_beveled_box(f"Arm_Loop_Front_{side}", (0.12, 0.12, 0.68), (sx, -0.45, 0.32), mat, 0.03, 2), root)
        parent_to(add_beveled_box(f"Arm_Loop_Back_{side}", (0.12, 0.12, 0.68), (sx, 0.48, 0.32), mat, 0.03, 2), root)
    export_glb("part_chair_arms_loop.glb", PHASE_DIR)


def build_chair_arms_padded():
    reset_scene()
    root = bpy.data.objects.new("part_chair_arms_padded", None)
    bpy.context.collection.objects.link(root)
    mat_post = make_mat("Mat_Chair_Post", (0.22, 0.23, 0.25, 1.0), roughness=0.45, metallic=0.5)
    mat_pad = make_mat("Mat_Armrest_Fabric", (0.42, 0.56, 0.47, 1.0), roughness=0.88)
    for side, sx in (("L", -0.94), ("R", 0.94)):
        parent_to(add_beveled_box(f"Arm_T_Post_{side}", (0.12, 0.16, 0.64), (sx, 0.0, 0.30), mat_post, 0.02, 2), root)
        parent_to(add_beveled_box(f"Arm_Pad_Cushion_{side}", (0.26, 1.04, 0.16), (sx, -0.02, 0.68), mat_pad, 0.06, 3), root)
    export_glb("part_chair_arms_padded.glb", PHASE_DIR)


def build_chair_arms_wood():
    reset_scene()
    root = bpy.data.objects.new("part_chair_arms_wood", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Armrest_Wood", (0.61, 0.42, 0.26, 1.0), roughness=0.64)
    for side, sx in (("L", -0.92), ("R", 0.92)):
        parent_to(add_beveled_box(f"Arm_Wood_Rail_{side}", (0.20, 1.18, 0.13), (sx, 0.02, 0.64), mat, 0.045, 3), root)
        parent_to(add_cylinder(f"Arm_Wood_SpindleF_{side}", 0.05, 0.64, (sx, -0.44, 0.30), (0, 0, 0), mat, 12), root)
        parent_to(add_cylinder(f"Arm_Wood_SpindleB_{side}", 0.05, 0.64, (sx, 0.46, 0.30), (0, 0, 0), mat, 12), root)
    export_glb("part_chair_arms_wood.glb", PHASE_DIR)


# ===========================================================================
# 2. MODULAR ROCKING CHAIR (Runners + Backrest + Fabric Seat Cushion)
# ===========================================================================
def build_rocking_chair_mod():
    reset_scene()
    root = bpy.data.objects.new("furn_rocking_chair_mod", None)
    bpy.context.collection.objects.link(root)

    mat_wood = make_mat("Mat_Rocker_Frame", (0.58, 0.37, 0.22, 1.0), roughness=0.66)
    mat_fabric = make_mat("Mat_Fabric_Cushion", (0.88, 0.83, 0.74, 1.0), roughness=0.90)

    # 4 legs + seat frame + armrests + plush seat cushion
    for i, (lx, ly) in enumerate([(-0.82, -0.72), (0.82, -0.72), (-0.82, 0.72), (0.82, 0.72)], start=1):
        parent_to(add_cylinder(f"Rocker_Leg_{i}", 0.075, 1.32, (lx, ly, 0.82), (0, 0, 0), mat_wood, 12), root)
    parent_to(add_beveled_box("Rocker_Seat_Frame", (1.84, 1.72, 0.16), (0.0, 0.0, 1.48), mat_wood, 0.04, 2), root)
    parent_to(add_beveled_box("Fabric_Seat_Cushion", (1.64, 1.52, 0.22), (0.0, -0.02, 1.66), mat_fabric, 0.08, 3), root)
    for side, sx in (("L", -0.88), ("R", 0.88)):
        parent_to(add_beveled_box(f"Rocker_Arm_{side}", (0.18, 1.46, 0.12), (sx, 0.0, 2.22), mat_wood, 0.04, 2), root)
        parent_to(add_cylinder(f"Rocker_ArmPost_{side}", 0.055, 0.72, (sx, -0.62, 1.86), (0, 0, 0), mat_wood, 12), root)

    parent_to(add_empty("Socket_Runners", (0.0, 0.0, 0.0)), root)
    parent_to(add_empty("Socket_Backrest", (0.0, 0.74, 1.56)), root)
    parent_to(add_empty("Socket_Seat_01", (0.0, -0.05, 1.76)), root)
    parent_to(add_collider_box("Collider_Box_01", (2.0, 2.4, 3.4), (0.0, 0.0, 1.7)), root)
    export_glb("furn_rocking_chair_mod.glb", PHASE_DIR)


def build_rocker_runners_wood():
    reset_scene()
    root = bpy.data.objects.new("part_rocker_runners_wood", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Rocker_Runner", (0.58, 0.37, 0.22, 1.0), roughness=0.66)
    for side, sx in (("L", -0.82), ("R", 0.82)):
        parent_to(add_beveled_box(f"Runner_Mid_{side}", (0.14, 1.80, 0.14), (sx, 0.0, 0.10), mat, 0.04, 2), root)
        f_tip = add_beveled_box(f"Runner_Front_{side}", (0.14, 0.65, 0.14), (sx, -1.12, 0.24), mat, 0.04, 2)
        f_tip.rotation_euler = (-0.42, 0, 0)
        b_tip = add_beveled_box(f"Runner_Back_{side}", (0.14, 0.65, 0.14), (sx, 1.12, 0.24), mat, 0.04, 2)
        b_tip.rotation_euler = (0.42, 0, 0)
        parent_to(f_tip, root)
        parent_to(b_tip, root)
    export_glb("part_rocker_runners_wood.glb", PHASE_DIR)


def build_rocker_runners_iron():
    reset_scene()
    root = bpy.data.objects.new("part_rocker_runners_iron", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Rocker_Iron", (0.20, 0.22, 0.24, 1.0), roughness=0.48, metallic=0.60)
    for side, sx in (("L", -0.82), ("R", 0.82)):
        parent_to(add_beveled_box(f"Runner_Iron_Bar_{side}", (0.09, 2.45, 0.10), (sx, 0.0, 0.08), mat, 0.025, 2), root)
    export_glb("part_rocker_runners_iron.glb", PHASE_DIR)


def build_rocker_back_spindle():
    reset_scene()
    root = bpy.data.objects.new("part_rocker_back_spindle", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Rocker_Back", (0.58, 0.37, 0.22, 1.0), roughness=0.66)
    parent_to(add_beveled_box("Back_Crest_Rail", (1.84, 0.16, 0.26), (0.0, 0.14, 1.72), mat, 0.05, 2), root)
    for i in range(6):
        px = -0.75 + i * 0.30
        sp = add_cylinder(f"Back_Spindle_{i+1}", 0.042, 1.72, (px, 0.08, 0.86), (-0.12, 0, 0), mat, 12)
        parent_to(sp, root)
    export_glb("part_rocker_back_spindle.glb", PHASE_DIR)


def build_rocker_back_slat():
    reset_scene()
    root = bpy.data.objects.new("part_rocker_back_slat", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Rocker_Back", (0.58, 0.37, 0.22, 1.0), roughness=0.66)
    for side, sx in (("L", -0.84), ("R", 0.84)):
        post = add_beveled_box(f"Back_Post_{side}", (0.14, 0.14, 1.82), (sx, 0.08, 0.90), mat, 0.03, 2)
        post.rotation_euler = (-0.12, 0, 0)
        parent_to(post, root)
    for i, z in enumerate((0.52, 1.02, 1.52), start=1):
        slat = add_beveled_box(f"Back_Slat_{i}", (1.62, 0.10, 0.28), (0.0, 0.06 + i * 0.04, z), mat, 0.03, 2)
        slat.rotation_euler = (-0.12, 0, 0)
        parent_to(slat, root)
    export_glb("part_rocker_back_slat.glb", PHASE_DIR)


# ===========================================================================
# 3. MODULAR STORAGE CHEST (Hollow Box + Hinged Lid + Hardware + Tray Insert)
# ===========================================================================
def build_storage_chest_mod():
    reset_scene()
    root = bpy.data.objects.new("furn_storage_chest_mod", None)
    bpy.context.collection.objects.link(root)

    mat_wood = make_mat("Mat_Chest_Body", (0.52, 0.34, 0.20, 1.0), roughness=0.68)
    mat_iron = make_mat("Mat_Chest_Hardware", (0.24, 0.24, 0.26, 1.0), roughness=0.44, metallic=0.60)

    # Hollow chest carcass
    parent_to(add_beveled_box("Chest_Bottom", (3.20, 1.72, 0.14), (0.0, 0.0, 0.12), mat_wood, 0.02, 1), root)
    parent_to(add_beveled_box("Chest_Wall_F", (3.20, 0.12, 1.38), (0.0, -0.80, 0.82), mat_wood, 0.025, 2), root)
    parent_to(add_beveled_box("Chest_Wall_B", (3.20, 0.12, 1.38), (0.0, 0.80, 0.82), mat_wood, 0.025, 2), root)
    parent_to(add_beveled_box("Chest_Wall_L", (0.12, 1.60, 1.38), (-1.54, 0.0, 0.82), mat_wood, 0.025, 2), root)
    parent_to(add_beveled_box("Chest_Wall_R", (0.12, 1.60, 1.38), (1.54, 0.0, 0.82), mat_wood, 0.025, 2), root)
    # Corner straps (Hardware channel!)
    for i, (cx, cy) in enumerate([(-1.58, -0.84), (1.58, -0.84), (-1.58, 0.84), (1.58, 0.84)], start=1):
        parent_to(add_beveled_box(f"Chest_Strap_{i}", (0.14, 0.14, 1.46), (cx, cy, 0.80), mat_iron, 0.02, 1), root)

    # Hinged Lid Socket at rear top edge (Y = +0.84, Z = 1.50 -> swings open around X!)
    parent_to(add_empty("Socket_Chest_Lid", (0.0, 0.84, 1.50)), root)
    parent_to(add_empty("Socket_Hardware", (0.0, -0.86, 1.24)), root)
    parent_to(add_empty("Socket_Interior", (0.0, 0.0, 0.22)), root)
    parent_to(add_collider_box("Collider_Box_01", (3.3, 1.8, 1.8), (0.0, 0.0, 0.9)), root)
    export_glb("furn_storage_chest_mod.glb", PHASE_DIR)


def build_chest_lid_flat():
    reset_scene()
    root = bpy.data.objects.new("part_chest_lid_flat", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Chest_Lid", (0.56, 0.37, 0.22, 1.0), roughness=0.66)
    # Origin at rear hinge edge (0, 0, 0), extends forward toward -Y = -1.72
    parent_to(add_beveled_box("Chest_Lid_Slab", (3.32, 1.80, 0.18), (0.0, -0.84, 0.09), mat, 0.04, 2), root)
    export_glb("part_chest_lid_flat.glb", PHASE_DIR)


def build_chest_lid_domed():
    reset_scene()
    root = bpy.data.objects.new("part_chest_lid_domed", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Chest_Lid", (0.56, 0.37, 0.22, 1.0), roughness=0.66)
    parent_to(add_beveled_box("Chest_Lid_Base", (3.32, 1.80, 0.16), (0.0, -0.84, 0.08), mat, 0.03, 2), root)
    parent_to(add_beveled_box("Chest_Lid_Dome", (3.24, 1.52, 0.34), (0.0, -0.84, 0.26), mat, 0.16, 4), root)
    export_glb("part_chest_lid_domed.glb", PHASE_DIR)


def build_chest_tray_divider():
    reset_scene()
    root = bpy.data.objects.new("part_chest_tray_divider", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Interior_Wood", (0.78, 0.64, 0.46, 1.0), roughness=0.66)
    parent_to(add_beveled_box("Insert_Chest_Floor", (2.88, 1.44, 0.06), (0.0, 0.0, 0.88), mat, 0.01, 1), root)
    parent_to(add_beveled_box("Insert_Chest_Div1", (0.06, 1.44, 0.32), (-0.48, 0.0, 1.04), mat, 0.01, 1), root)
    parent_to(add_beveled_box("Insert_Chest_Div2", (0.06, 1.44, 0.32), (0.48, 0.0, 1.04), mat, 0.01, 1), root)
    export_glb("part_chest_tray_divider.glb", PHASE_DIR)


# ===========================================================================
# 4. MODULAR ENTRY DOOR FRAME (Reuses swappable Door Styles + Glass + Hardware)
# ===========================================================================
def build_arch_door_modular():
    reset_scene()
    root = bpy.data.objects.new("arch_door_modular", None)
    bpy.context.collection.objects.link(root)

    mat_plaster = make_mat("Mat_Plaster_Cream", (0.93, 0.90, 0.85, 1.0), roughness=0.86)
    mat_trim = make_mat("Mat_Trim_Wood", (0.55, 0.34, 0.20, 1.0), roughness=0.68)

    # Outer wall frame leaving 3.2 x 6.9 ft clear opening
    parent_to(add_beveled_box("Wall_Side_L", (0.40, 0.50, 8.0), (-1.80, 0.0, 4.0), mat_plaster, 0.015, 1), root)
    parent_to(add_beveled_box("Wall_Side_R", (0.40, 0.50, 8.0), (1.80, 0.0, 4.0), mat_plaster, 0.015, 1), root)
    parent_to(add_beveled_box("Wall_Header", (3.20, 0.50, 1.10), (0.0, 0.0, 7.45), mat_plaster, 0.015, 1), root)
    # Trim casing
    parent_to(add_beveled_box("Trim_Casing_L", (0.22, 0.62, 7.05), (-1.62, 0.0, 3.525), mat_trim, 0.02, 2), root)
    parent_to(add_beveled_box("Trim_Casing_R", (0.22, 0.62, 7.05), (1.62, 0.0, 3.525), mat_trim, 0.02, 2), root)
    parent_to(add_beveled_box("Trim_Casing_Top", (3.50, 0.64, 0.24), (0.0, 0.0, 7.02), mat_trim, 0.02, 2), root)

    # Scaled hinge socket so 1.84 x 2.38 ft modular door panels scale cleanly into the 3.16 x 6.85 ft doorway!
    hinge = add_empty("Socket_Door_Leaf", (-1.56, -0.02, 0.04))
    hinge.scale = (1.72, 1.0, 2.86)
    parent_to(hinge, root)

    # Default slab shipped in the frame (a prehung unit is never sold empty); the door-style swap replaces it at Socket_Door_Leaf
    mat_slab = make_mat("Mat_Door_Slab_Default", (0.90, 0.88, 0.84, 1.0), roughness=0.6)
    mat_hw = make_mat("Mat_Door_Hardware_Nickel", (0.70, 0.70, 0.68, 1.0), roughness=0.35, metallic=0.7)
    leaf = add_beveled_box("Door_Leaf_Default", (3.16, 0.146, 6.80), (0.0, -0.02, 0.06 + 3.40), mat_slab, 0.02, 2)
    set_origin_to_point(leaf, (-1.58, -0.02, 0.06))
    parent_to(leaf, root)
    for i, z in enumerate((1.6, 4.9), start=1):                     # two raised panels on the outside face
        parent_to(add_beveled_box(f"Door_Panel_{i}", (2.5, 0.03, 2.6), (0.0, -0.105, z + 0.4), mat_slab, 0.015, 2), leaf)
    for side, y in (("Out", -0.12), ("In", 0.08)):                 # passage lever set
        parent_to(add_cylinder(f"Lockset_Rose_{side}", 0.11, 0.03, (1.28, y + (0.0 if side == "Out" else 0.02), 3.35), (math.pi / 2, 0, 0), mat_hw, 20), leaf)
        parent_to(add_beveled_box(f"Lockset_Lever_{side}", (0.36, 0.06, 0.07), (1.12, y + (-0.04 if side == "Out" else 0.06), 3.35), mat_hw, 0.012, 2), leaf)
    from door_kit import prehung_parts
    prehung_parts(root, leaf, u=1 / 12, open_w=3.2, open_h=6.9, wall_d=0.5, leaf_y=-0.02, leaf_t=0.146,
                  lock_x=1.28, lock_z=3.35, hinge_side="L", mat_wood=mat_trim, mat_metal=mat_hw, threshold=True)

    parent_to(add_collider_box("Collider_Box_01", (0.4, 0.5, 8.0), (-1.8, 0.0, 4.0)), root)
    parent_to(add_collider_box("Collider_Box_02", (0.4, 0.5, 8.0), (1.8, 0.0, 4.0)), root)
    export_glb("arch_door_modular.glb", PHASE_DIR)


# ===========================================================================
# 5. FULLY CUSTOMIZABLE VEHICLE (Tires, Bumpers, Fenders, Skirts, Glass, Roof)
# ===========================================================================
def build_veh_coupe_modular():
    reset_scene()
    root = bpy.data.objects.new("veh_coupe_modular", None)
    bpy.context.collection.objects.link(root)

    mat_body = make_mat("Mat_Auto_Body", (0.76, 0.22, 0.22, 1.0), roughness=0.22, metallic=0.35)
    mat_glass = make_mat("Mat_Glass_Auto", (0.28, 0.36, 0.42, 1.0), roughness=0.14, metallic=0.08, alpha=0.52)
    mat_light = make_mat("Mat_Headlight", (0.98, 0.96, 0.86, 1.0), roughness=0.15, emission=(1.0, 0.96, 0.82, 1.0), emission_strength=1.2)
    mat_tail = make_mat("Mat_Taillight", (0.85, 0.14, 0.12, 1.0), roughness=0.20, emission=(0.9, 0.12, 0.10, 1.0), emission_strength=0.9)

    # Main stylized-cozy coupe chassis (6.2 ft wide x 13.0 ft long, front faces -Y -> +Z in glTF)
    parent_to(add_beveled_box("Car_Body_Lower", (5.8, 12.2, 2.15), (0.0, 0.0, 2.10), mat_body, 0.28, 3), root)
    # Cabin pillars + windshield + rear glass + side glass (Glass channel!)
    parent_to(add_beveled_box("Glass_Cabin_Shell", (4.9, 6.2, 1.72), (0.0, 0.55, 3.82), mat_glass, 0.24, 3), root)
    # Headlights & taillights
    for sx in (-2.0, 2.0):
        parent_to(add_cylinder(f"Headlight_{'L' if sx < 0 else 'R'}", 0.34, 0.16, (sx, -6.12, 2.35), (math.pi / 2, 0, 0), mat_light, 16), root)
        parent_to(add_beveled_box(f"Taillight_{'L' if sx < 0 else 'R'}", (0.75, 0.16, 0.34), (sx, 6.12, 2.35), mat_tail, 0.06, 2), root)

    # All customizable vehicle sockets
    parent_to(add_empty("Socket_Wheels", (0.0, 0.0, 0.0)), root)
    parent_to(add_empty("Socket_Bumpers", (0.0, 0.0, 0.0)), root)
    parent_to(add_empty("Socket_Fenders", (0.0, 0.0, 0.0)), root)
    parent_to(add_empty("Socket_SideSkirts", (0.0, 0.0, 0.0)), root)
    parent_to(add_empty("Socket_Roof_Top", (0.0, 0.55, 4.66)), root)
    parent_to(add_collider_box("Collider_Box_01", (6.2, 13.2, 4.8), (0.0, 0.0, 2.4)), root)
    export_glb("veh_coupe_modular.glb", PHASE_DIR)


def _veh_wheel_coords():
    return [(-2.95, -3.75), (2.95, -3.75), (-2.95, 3.75), (2.95, 3.75)]


def build_veh_tires_street():
    reset_scene()
    root = bpy.data.objects.new("part_veh_tires_street", None)
    bpy.context.collection.objects.link(root)
    mat_rubber = make_mat("Mat_Tire_Rubber", (0.14, 0.15, 0.16, 1.0), roughness=0.86)
    mat_rim = make_mat("Mat_Wheels_Rim", (0.78, 0.80, 0.84, 1.0), roughness=0.28, metallic=0.72)
    for i, (wx, wy) in enumerate(_veh_wheel_coords(), start=1):
        parent_to(add_cylinder(f"Tire_Street_{i}", 1.15, 0.78, (wx, wy, 1.15), (0, math.pi / 2, 0), mat_rubber, 22), root)
        parent_to(add_cylinder(f"Wheel_Rim_{i}", 0.72, 0.82, (wx, wy, 1.15), (0, math.pi / 2, 0), mat_rim, 18), root)
    export_glb("part_veh_tires_street.glb", PHASE_DIR)


def build_veh_tires_offroad():
    reset_scene()
    root = bpy.data.objects.new("part_veh_tires_offroad", None)
    bpy.context.collection.objects.link(root)
    mat_rubber = make_mat("Mat_Tire_Rubber", (0.13, 0.14, 0.15, 1.0), roughness=0.90)
    mat_rim = make_mat("Mat_Wheels_Rim", (0.22, 0.24, 0.26, 1.0), roughness=0.45, metallic=0.55)
    for i, (wx, wy) in enumerate(_veh_wheel_coords(), start=1):
        parent_to(add_cylinder(f"Tire_Offroad_{i}", 1.38, 1.08, (wx, wy, 1.32), (0, math.pi / 2, 0), mat_rubber, 16), root)
        parent_to(add_cylinder(f"Wheel_Rim_Offroad_{i}", 0.68, 1.12, (wx, wy, 1.32), (0, math.pi / 2, 0), mat_rim, 14), root)
    export_glb("part_veh_tires_offroad.glb", PHASE_DIR)


def build_veh_tires_whitewall():
    reset_scene()
    root = bpy.data.objects.new("part_veh_tires_whitewall", None)
    bpy.context.collection.objects.link(root)
    mat_rubber = make_mat("Mat_Tire_Rubber", (0.14, 0.15, 0.16, 1.0), roughness=0.84)
    mat_white = make_mat("Mat_Whitewall", (0.95, 0.94, 0.90, 1.0), roughness=0.68)
    mat_rim = make_mat("Mat_Wheels_Rim", (0.86, 0.88, 0.90, 1.0), roughness=0.22, metallic=0.80)
    for i, (wx, wy) in enumerate(_veh_wheel_coords(), start=1):
        parent_to(add_cylinder(f"Tire_Classic_{i}", 1.16, 0.72, (wx, wy, 1.16), (0, math.pi / 2, 0), mat_rubber, 22), root)
        parent_to(add_cylinder(f"Tire_Whitewall_{i}", 0.92, 0.75, (wx, wy, 1.16), (0, math.pi / 2, 0), mat_white, 20), root)
        parent_to(add_cylinder(f"Wheel_Hubcap_{i}", 0.60, 0.80, (wx, wy, 1.16), (0, math.pi / 2, 0), mat_rim, 18), root)
    export_glb("part_veh_tires_whitewall.glb", PHASE_DIR)


def build_veh_bumpers_chrome():
    reset_scene()
    root = bpy.data.objects.new("part_veh_bumpers_chrome", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Bumper_Chrome", (0.82, 0.84, 0.86, 1.0), roughness=0.22, metallic=0.82)
    parent_to(add_beveled_box("Bumper_Front_Chrome", (6.15, 0.48, 0.52), (0.0, -6.32, 1.38), mat, 0.14, 3), root)
    parent_to(add_beveled_box("Bumper_Rear_Chrome", (6.15, 0.48, 0.52), (0.0, 6.32, 1.38), mat, 0.14, 3), root)
    export_glb("part_veh_bumpers_chrome.glb", PHASE_DIR)


def build_veh_bumpers_sport():
    reset_scene()
    root = bpy.data.objects.new("part_veh_bumpers_sport", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Bumper_Sport", (0.20, 0.22, 0.25, 1.0), roughness=0.38, metallic=0.25)
    parent_to(add_beveled_box("Bumper_Front_Splitter", (6.25, 0.76, 0.42), (0.0, -6.42, 1.08), mat, 0.08, 2), root)
    parent_to(add_beveled_box("Bumper_Rear_Diffuser", (6.20, 0.62, 0.56), (0.0, 6.36, 1.16), mat, 0.08, 2), root)
    export_glb("part_veh_bumpers_sport.glb", PHASE_DIR)


def build_veh_bumpers_offroad():
    reset_scene()
    root = bpy.data.objects.new("part_veh_bumpers_offroad", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Bumper_Offroad", (0.18, 0.19, 0.21, 1.0), roughness=0.58, metallic=0.50)
    parent_to(add_beveled_box("Bumper_Front_Bash", (6.10, 0.66, 0.62), (0.0, -6.42, 1.48), mat, 0.06, 2), root)
    parent_to(add_beveled_box("Bullbar_Top", (3.80, 0.18, 0.18), (0.0, -6.68, 2.38), mat, 0.04, 2), root)
    for sx in (-1.6, 1.6):
        parent_to(add_beveled_box(f"Bullbar_Post_{'L' if sx < 0 else 'R'}", (0.18, 0.18, 0.92), (sx, -6.66, 1.92), mat, 0.04, 2), root)
    parent_to(add_beveled_box("Bumper_Rear_Steel", (6.10, 0.58, 0.58), (0.0, 6.38, 1.46), mat, 0.06, 2), root)
    export_glb("part_veh_bumpers_offroad.glb", PHASE_DIR)


def build_veh_fenders_stock():
    reset_scene()
    root = bpy.data.objects.new("part_veh_fenders_stock", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Fender_Trim", (0.24, 0.25, 0.28, 1.0), roughness=0.52)
    for i, (wx, wy) in enumerate(_veh_wheel_coords(), start=1):
        sx = -1 if wx < 0 else 1
        parent_to(add_beveled_box(f"Fender_Arch_{i}", (0.28, 2.65, 0.34), (sx * 2.98, wy, 2.38), mat, 0.08, 2), root)
    export_glb("part_veh_fenders_stock.glb", PHASE_DIR)


def build_veh_fenders_wide():
    reset_scene()
    root = bpy.data.objects.new("part_veh_fenders_wide", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Fender_Wide", (0.20, 0.22, 0.25, 1.0), roughness=0.44, metallic=0.20)
    for i, (wx, wy) in enumerate(_veh_wheel_coords(), start=1):
        sx = -1 if wx < 0 else 1
        parent_to(add_beveled_box(f"Fender_WideFlare_{i}", (0.68, 3.05, 0.56), (sx * 3.16, wy, 2.42), mat, 0.14, 3), root)
    export_glb("part_veh_fenders_wide.glb", PHASE_DIR)


def build_veh_skirts_sport():
    reset_scene()
    root = bpy.data.objects.new("part_veh_skirts_sport", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Skirt_Sport", (0.20, 0.22, 0.25, 1.0), roughness=0.38, metallic=0.25)
    for side, sx in (("L", -3.02), ("R", 3.02)):
        parent_to(add_beveled_box(f"Skirt_Aero_{side}", (0.34, 4.95, 0.32), (sx, 0.0, 1.04), mat, 0.06, 2), root)
    export_glb("part_veh_skirts_sport.glb", PHASE_DIR)


def build_veh_skirts_running():
    reset_scene()
    root = bpy.data.objects.new("part_veh_skirts_running", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Skirt_Step", (0.76, 0.78, 0.80, 1.0), roughness=0.35, metallic=0.65)
    for side, sx in (("L", -3.22), ("R", 3.22)):
        parent_to(add_beveled_box(f"Skirt_RunningBoard_{side}", (0.68, 5.10, 0.20), (sx, 0.0, 1.12), mat, 0.05, 2), root)
    export_glb("part_veh_skirts_running.glb", PHASE_DIR)


def build_veh_roof_solid():
    reset_scene()
    root = bpy.data.objects.new("part_veh_roof_solid", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Roof_Body", (0.76, 0.22, 0.22, 1.0), roughness=0.22, metallic=0.35)
    parent_to(add_beveled_box("Roof_Cap_Solid", (4.86, 5.95, 0.16), (0.0, 0.0, 0.06), mat, 0.06, 2), root)
    export_glb("part_veh_roof_solid.glb", PHASE_DIR)


def build_veh_roof_sunroof():
    reset_scene()
    root = bpy.data.objects.new("part_veh_roof_sunroof", None)
    bpy.context.collection.objects.link(root)
    mat_body = make_mat("Mat_Roof_Body", (0.76, 0.22, 0.22, 1.0), roughness=0.22, metallic=0.35)
    mat_glass = make_mat("Mat_Glass_Sunroof", (0.20, 0.26, 0.30, 1.0), roughness=0.12, metallic=0.10, alpha=0.58)
    # Perimeter roof frame + tilted glass sunroof panel!
    parent_to(add_beveled_box("Roof_Rim_F", (4.86, 1.45, 0.16), (0.0, -2.25, 0.06), mat_body, 0.05, 2), root)
    parent_to(add_beveled_box("Roof_Rim_B", (4.86, 2.30, 0.16), (0.0, 1.82, 0.06), mat_body, 0.05, 2), root)
    parent_to(add_beveled_box("Roof_Rim_L", (0.95, 2.40, 0.16), (-1.95, -0.35, 0.06), mat_body, 0.05, 2), root)
    parent_to(add_beveled_box("Roof_Rim_R", (0.95, 2.40, 0.16), (1.95, -0.35, 0.06), mat_body, 0.05, 2), root)
    pane = add_beveled_box("Glass_Sunroof_Tilt", (2.92, 2.18, 0.08), (0.0, -0.35, 0.22), mat_glass, 0.02, 1)
    pane.rotation_euler = (-0.16, 0, 0)
    parent_to(pane, root)
    export_glb("part_veh_roof_sunroof.glb", PHASE_DIR)


def build_veh_roof_moonroof():
    reset_scene()
    root = bpy.data.objects.new("part_veh_roof_moonroof", None)
    bpy.context.collection.objects.link(root)
    mat_body = make_mat("Mat_Roof_Body", (0.76, 0.22, 0.22, 1.0), roughness=0.22, metallic=0.35)
    mat_glass = make_mat("Mat_Glass_Moonroof", (0.18, 0.24, 0.30, 1.0), roughness=0.10, metallic=0.12, alpha=0.55)
    # Slim outer rails + full-length panoramic moonroof glass!
    parent_to(add_beveled_box("Roof_Rail_L", (0.48, 5.95, 0.16), (-2.18, 0.0, 0.06), mat_body, 0.05, 2), root)
    parent_to(add_beveled_box("Roof_Rail_R", (0.48, 5.95, 0.16), (2.18, 0.0, 0.06), mat_body, 0.05, 2), root)
    parent_to(add_beveled_box("Glass_Moonroof_Pano", (3.92, 5.65, 0.10), (0.0, 0.0, 0.09), mat_glass, 0.03, 2), root)
    export_glb("part_veh_roof_moonroof.glb", PHASE_DIR)


if __name__ == "__main__":
    build_office_chair_mod()
    build_chair_wheels_std()
    build_chair_wheels_sport()
    build_chair_wheels_brass()
    build_chair_arms_loop()
    build_chair_arms_padded()
    build_chair_arms_wood()

    build_rocking_chair_mod()
    build_rocker_runners_wood()
    build_rocker_runners_iron()
    build_rocker_back_spindle()
    build_rocker_back_slat()

    build_storage_chest_mod()
    build_chest_lid_flat()
    build_chest_lid_domed()
    build_chest_tray_divider()

    build_arch_door_modular()

    build_veh_coupe_modular()
    build_veh_tires_street()
    build_veh_tires_offroad()
    build_veh_tires_whitewall()
    build_veh_bumpers_chrome()
    build_veh_bumpers_sport()
    build_veh_bumpers_offroad()
    build_veh_fenders_stock()
    build_veh_fenders_wide()
    build_veh_skirts_sport()
    build_veh_skirts_running()
    build_veh_roof_solid()
    build_veh_roof_sunroof()
    build_veh_roof_moonroof()
