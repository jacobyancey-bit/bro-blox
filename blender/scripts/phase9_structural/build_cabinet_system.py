"""
Phase B (Phase 9 Structural): Modular Kitchen Cabinet System
Exports 18 socketed structural .glb assets to public/models/structural/:
  - Carcasses (2): cab_carcass_base_2, cab_carcass_upper_2
  - Countertops (3): part_counter_butcher, part_counter_stone, part_counter_sink_cutout
  - Doors (5): part_door_slab, part_door_shaker, part_door_arch, part_door_beadboard, part_door_glass_frame
  - Glass Inserts (3): part_glass_clear, part_glass_frosted, part_glass_mullion
  - Hardware (5): part_hw_bar_pull, part_hw_cup_pull, part_hw_round_knob, part_hw_wood_knob, part_hw_ring_pull

All measurements in feet (1 unit = 1 ft), Blender -Y front -> glTF +Z front.
"""
import sys
import os
import math
import bpy

sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from hb_helpers import *

PHASE_DIR = "structural"


# ---------------------------------------------------------------------------
# 1. Doorless Cabinet Carcasses (Hollow interiors + real Socket_* empties)
# ---------------------------------------------------------------------------
def build_cab_carcass_base_2():
    reset_scene()
    root = bpy.data.objects.new("cab_carcass_base_2", None)
    bpy.context.collection.objects.link(root)

    mat_cab = make_mat("Mat_Cabinet_Base", (0.86, 0.82, 0.74, 1.0), roughness=0.76)

    # Recessed toe kick
    parent_to(add_beveled_box("Toe_Kick", (1.92, 1.62, 0.34), (0.0, 0.14, 0.17), mat_cab, 0.01, 1), root)
    # Hollow carcass shell: bottom, left side, right side, back, top stretcher (interior is customizable via Socket_Interior!)
    parent_to(add_beveled_box("Carcass_Bottom", (1.98, 1.88, 0.10), (0.0, 0.02, 0.39), mat_cab, 0.015, 1), root)
    parent_to(add_beveled_box("Carcass_Side_L", (0.10, 1.88, 2.48), (-0.94, 0.02, 1.58), mat_cab, 0.015, 1), root)
    parent_to(add_beveled_box("Carcass_Side_R", (0.10, 1.88, 2.48), (0.94, 0.02, 1.58), mat_cab, 0.015, 1), root)
    parent_to(add_beveled_box("Carcass_Back", (1.84, 0.08, 2.44), (0.0, 0.92, 1.58), mat_cab, 0.01, 1), root)
    parent_to(add_beveled_box("Carcass_TopRail", (1.84, 0.24, 0.08), (0.0, -0.80, 2.78), mat_cab, 0.01, 1), root)

    # Structural assembly sockets
    parent_to(add_empty("Socket_Countertop", (0.0, 0.0, 2.82)), root)
    parent_to(add_empty("Socket_Door_L", (-0.92, -0.92, 0.38)), root)
    parent_to(add_empty("Socket_Interior", (0.0, 0.28, 0.44)), root)
    parent_to(add_empty("Socket_ItemPlace_01", (0.0, 0.0, 3.0)), root)
    parent_to(add_empty("Socket_StandUse", (0.0, -2.0, 0.0)), root)

    parent_to(add_collider_box("Collider_Box_01", (2.0, 2.0, 3.0), (0.0, 0.0, 1.5)), root)
    export_glb("cab_carcass_base_2.glb", PHASE_DIR)


def build_cab_carcass_upper_2():
    reset_scene()
    root = bpy.data.objects.new("cab_carcass_upper_2", None)
    bpy.context.collection.objects.link(root)

    mat_cab = make_mat("Mat_Cabinet_Base", (0.86, 0.82, 0.74, 1.0), roughness=0.76)

    # Hollow wall-mounted upper cabinet (same 1.84 x 2.38 ft door opening + Socket_Interior!)
    parent_to(add_beveled_box("Carcass_Bottom", (1.98, 1.12, 0.08), (0.0, 0.0, 0.04), mat_cab, 0.015, 1), root)
    parent_to(add_beveled_box("Carcass_Top", (1.98, 1.12, 0.08), (0.0, 0.0, 2.42), mat_cab, 0.015, 1), root)
    parent_to(add_beveled_box("Carcass_Side_L", (0.10, 1.12, 2.46), (-0.94, 0.0, 1.23), mat_cab, 0.015, 1), root)
    parent_to(add_beveled_box("Carcass_Side_R", (0.10, 1.12, 2.46), (0.94, 0.0, 1.23), mat_cab, 0.015, 1), root)
    parent_to(add_beveled_box("Carcass_Back", (1.84, 0.08, 2.38), (0.0, 0.52, 1.23), mat_cab, 0.01, 1), root)

    parent_to(add_empty("Socket_Door_L", (-0.92, -0.56, 0.04)), root)
    parent_to(add_empty("Socket_Interior", (0.0, 0.0, 0.08)), root)
    export_glb("cab_carcass_upper_2.glb", PHASE_DIR)


# ---------------------------------------------------------------------------
# 2. Swappable Countertops (Origin at bottom-center (0, 0, 0))
# ---------------------------------------------------------------------------
def build_counter_butcher():
    reset_scene()
    root = bpy.data.objects.new("part_counter_butcher", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Counter_Oak", (0.62, 0.42, 0.26, 1.0), roughness=0.62)
    parent_to(add_beveled_box("Countertop_Butcher", (2.06, 2.04, 0.18), (0.0, -0.02, 0.09), mat, 0.03, 2), root)
    export_glb("part_counter_butcher.glb", PHASE_DIR)


def build_counter_stone():
    reset_scene()
    root = bpy.data.objects.new("part_counter_stone", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Counter_Stone", (0.92, 0.91, 0.89, 1.0), roughness=0.34)
    parent_to(add_beveled_box("Countertop_Slab", (2.08, 2.06, 0.16), (0.0, -0.02, 0.08), mat, 0.04, 3), root)
    parent_to(add_beveled_box("Countertop_Backsplash", (2.06, 0.10, 0.42), (0.0, 0.94, 0.35), mat, 0.02, 2), root)
    export_glb("part_counter_stone.glb", PHASE_DIR)


def build_counter_sink_cutout():
    reset_scene()
    root = bpy.data.objects.new("part_counter_sink_cutout", None)
    bpy.context.collection.objects.link(root)
    mat_top = make_mat("Mat_Counter_Stone", (0.92, 0.91, 0.89, 1.0), roughness=0.34)
    mat_basin = make_mat("Mat_Ceramic_White", (0.97, 0.97, 0.95, 1.0), roughness=0.28)
    mat_faucet = make_mat("Mat_Brass_Brushed", (0.78, 0.64, 0.36, 1.0), roughness=0.34, metallic=0.60)

    # Countertop deck with recessed sink rim & gooseneck faucet
    parent_to(add_beveled_box("Countertop_Deck", (2.08, 2.06, 0.16), (0.0, -0.02, 0.08), mat_top, 0.03, 2), root)
    parent_to(add_beveled_box("Sink_Basin_Rim", (1.42, 1.18, 0.12), (0.0, -0.06, 0.18), mat_basin, 0.04, 2), root)
    parent_to(add_cylinder("Faucet_Post", 0.055, 0.56, (0.0, 0.62, 0.42), (0, 0, 0), mat_faucet, 16), root)
    parent_to(add_beveled_box("Faucet_Spout", (0.08, 0.42, 0.08), (0.0, 0.44, 0.68), mat_faucet, 0.02, 2), root)
    parent_to(add_beveled_box("Faucet_Handle", (0.24, 0.06, 0.06), (0.16, 0.62, 0.24), mat_faucet, 0.015, 2), root)
    export_glb("part_counter_sink_cutout.glb", PHASE_DIR)


# ---------------------------------------------------------------------------
# 3. Swappable Door Fronts (Origin at left hinge pin (0, 0, 0), 1.84 x 2.38 ft)
# ---------------------------------------------------------------------------
def _door_root(name):
    reset_scene()
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    return root


def build_door_slab():
    root = _door_root("part_door_slab")
    mat = make_mat("Mat_Door_Paint", (0.49, 0.61, 0.52, 1.0), roughness=0.72)
    parent_to(add_beveled_box("Door_Slab", (1.84, 0.09, 2.38), (0.92, -0.045, 1.19), mat, 0.025, 2), root)
    parent_to(add_empty("Socket_Hardware", (1.64, -0.09, 1.92)), root)
    export_glb("part_door_slab.glb", PHASE_DIR)


def build_door_shaker():
    root = _door_root("part_door_shaker")
    mat = make_mat("Mat_Door_Paint", (0.49, 0.61, 0.52, 1.0), roughness=0.72)
    # Recessed center panel + 4 proud shaker stiles/rails
    parent_to(add_beveled_box("Door_Panel", (1.44, 0.05, 1.98), (0.92, -0.025, 1.19), mat, 0.01, 1), root)
    parent_to(add_beveled_box("Door_Stile_L", (0.24, 0.095, 2.38), (0.12, -0.048, 1.19), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Stile_R", (0.24, 0.095, 2.38), (1.72, -0.048, 1.19), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Rail_Top", (1.40, 0.095, 0.24), (0.92, -0.048, 2.26), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Rail_Bot", (1.40, 0.095, 0.24), (0.92, -0.048, 0.12), mat, 0.02, 2), root)
    parent_to(add_empty("Socket_Hardware", (1.70, -0.095, 1.92)), root)
    export_glb("part_door_shaker.glb", PHASE_DIR)


def build_door_arch():
    root = _door_root("part_door_arch")
    mat = make_mat("Mat_Door_Paint", (0.49, 0.61, 0.52, 1.0), roughness=0.72)
    parent_to(add_beveled_box("Door_Panel", (1.44, 0.05, 1.98), (0.92, -0.025, 1.19), mat, 0.01, 1), root)
    parent_to(add_beveled_box("Door_Stile_L", (0.24, 0.095, 2.38), (0.12, -0.048, 1.19), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Stile_R", (0.24, 0.095, 2.38), (1.72, -0.048, 1.19), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Rail_Bot", (1.40, 0.095, 0.24), (0.92, -0.048, 0.12), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Rail_Top", (1.40, 0.095, 0.28), (0.92, -0.048, 2.24), mat, 0.02, 2), root)
    # Curved arch shoulder spandrels
    parent_to(add_beveled_box("Door_Arch_L", (0.34, 0.09, 0.30), (0.34, -0.046, 2.00), mat, 0.08, 3), root)
    parent_to(add_beveled_box("Door_Arch_R", (0.34, 0.09, 0.30), (1.50, -0.046, 2.00), mat, 0.08, 3), root)
    parent_to(add_empty("Socket_Hardware", (1.70, -0.095, 1.92)), root)
    export_glb("part_door_arch.glb", PHASE_DIR)


def build_door_beadboard():
    root = _door_root("part_door_beadboard")
    mat = make_mat("Mat_Door_Paint", (0.49, 0.61, 0.52, 1.0), roughness=0.72)
    parent_to(add_beveled_box("Door_Stile_L", (0.22, 0.095, 2.38), (0.11, -0.048, 1.19), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Stile_R", (0.22, 0.095, 2.38), (1.73, -0.048, 1.19), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Rail_Top", (1.44, 0.095, 0.22), (0.92, -0.048, 2.27), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Rail_Bot", (1.44, 0.095, 0.22), (0.92, -0.048, 0.11), mat, 0.02, 2), root)
    # 6 vertical beadboard planks
    for i in range(6):
        px = 0.32 + i * 0.24
        parent_to(add_beveled_box(f"Door_Bead_{i+1}", (0.21, 0.065, 1.96), (px, -0.033, 1.19), mat, 0.018, 2), root)
    parent_to(add_empty("Socket_Hardware", (1.71, -0.095, 1.92)), root)
    export_glb("part_door_beadboard.glb", PHASE_DIR)


def build_door_glass_frame():
    root = _door_root("part_door_glass_frame")
    mat = make_mat("Mat_Door_Paint", (0.49, 0.61, 0.52, 1.0), roughness=0.72)
    # True hollow perimeter frame leaving 1.36 x 1.90 ft open cutout for Socket_Glass!
    parent_to(add_beveled_box("Door_Frame_L", (0.24, 0.095, 2.38), (0.12, -0.048, 1.19), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Frame_R", (0.24, 0.095, 2.38), (1.72, -0.048, 1.19), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Frame_Top", (1.40, 0.095, 0.24), (0.92, -0.048, 2.26), mat, 0.02, 2), root)
    parent_to(add_beveled_box("Door_Frame_Bot", (1.40, 0.095, 0.24), (0.92, -0.048, 0.12), mat, 0.02, 2), root)
    parent_to(add_empty("Socket_Glass", (0.92, -0.048, 1.19)), root)
    parent_to(add_empty("Socket_Hardware", (1.70, -0.095, 1.92)), root)
    export_glb("part_door_glass_frame.glb", PHASE_DIR)


# ---------------------------------------------------------------------------
# 4. Swappable Glass Inserts (Origin at center (0, 0, 0), fits 1.36 x 1.90 ft)
# ---------------------------------------------------------------------------
def build_glass_clear():
    reset_scene()
    root = bpy.data.objects.new("part_glass_clear", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Glass_Clear", (0.86, 0.93, 0.96, 1.0), roughness=0.12, metallic=0.05, alpha=0.36)
    parent_to(add_beveled_box("Glass_Pane", (1.38, 0.025, 1.92), (0.0, 0.0, 0.0), mat, 0.005, 1), root)
    export_glb("part_glass_clear.glb", PHASE_DIR)


def build_glass_frosted():
    reset_scene()
    root = bpy.data.objects.new("part_glass_frosted", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Glass_Frosted", (0.93, 0.96, 0.97, 1.0), roughness=0.42, metallic=0.0, alpha=0.66)
    parent_to(add_beveled_box("Glass_Pane_Frosted", (1.38, 0.03, 1.92), (0.0, 0.0, 0.0), mat, 0.005, 1), root)
    export_glb("part_glass_frosted.glb", PHASE_DIR)


def build_glass_mullion():
    reset_scene()
    root = bpy.data.objects.new("part_glass_mullion", None)
    bpy.context.collection.objects.link(root)
    mat_glass = make_mat("Mat_Glass_Clear", (0.86, 0.93, 0.96, 1.0), roughness=0.14, metallic=0.04, alpha=0.38)
    mat_bar = make_mat("Mat_Door_Trim", (0.92, 0.89, 0.84, 1.0), roughness=0.72)
    parent_to(add_beveled_box("Glass_Pane", (1.38, 0.025, 1.92), (0.0, 0.0, 0.0), mat_glass, 0.005, 1), root)
    parent_to(add_beveled_box("Trim_Mullion_V", (0.06, 0.055, 1.92), (0.0, 0.0, 0.0), mat_bar, 0.01, 1), root)
    parent_to(add_beveled_box("Trim_Mullion_H", (1.38, 0.055, 0.06), (0.0, 0.0, 0.0), mat_bar, 0.01, 1), root)
    export_glb("part_glass_mullion.glb", PHASE_DIR)


# ---------------------------------------------------------------------------
# 5. Swappable Hardware Styles (Origin at back mounting face (0, 0, 0), extends -Y)
# ---------------------------------------------------------------------------
def build_hw_bar_pull():
    reset_scene()
    root = bpy.data.objects.new("part_hw_bar_pull", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Hardware_Metal", (0.79, 0.64, 0.36, 1.0), roughness=0.34, metallic=0.65)
    parent_to(add_cylinder("Pull_Bar", 0.032, 0.48, (0.0, -0.09, 0.0), (0, 0, 0), mat, 14), root)
    parent_to(add_cylinder("Pull_Post_Top", 0.022, 0.09, (0.0, -0.045, 0.16), (math.pi / 2, 0, 0), mat, 12), root)
    parent_to(add_cylinder("Pull_Post_Bot", 0.022, 0.09, (0.0, -0.045, -0.16), (math.pi / 2, 0, 0), mat, 12), root)
    export_glb("part_hw_bar_pull.glb", PHASE_DIR)


def build_hw_cup_pull():
    reset_scene()
    root = bpy.data.objects.new("part_hw_cup_pull", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Hardware_Metal", (0.79, 0.64, 0.36, 1.0), roughness=0.34, metallic=0.65)
    parent_to(add_beveled_box("Pull_Cup_Plate", (0.14, 0.03, 0.34), (0.0, -0.015, 0.0), mat, 0.012, 2), root)
    parent_to(add_beveled_box("Pull_Cup_Hood", (0.10, 0.08, 0.24), (0.0, -0.055, 0.02), mat, 0.035, 3), root)
    export_glb("part_hw_cup_pull.glb", PHASE_DIR)


def build_hw_round_knob():
    reset_scene()
    root = bpy.data.objects.new("part_hw_round_knob", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Hardware_Metal", (0.79, 0.64, 0.36, 1.0), roughness=0.34, metallic=0.65)
    parent_to(add_cylinder("Knob_Stem", 0.025, 0.06, (0.0, -0.03, 0.0), (math.pi / 2, 0, 0), mat, 12), root)
    parent_to(add_cylinder("Knob_Head", 0.072, 0.055, (0.0, -0.08, 0.0), (math.pi / 2, 0, 0), mat, 18), root)
    export_glb("part_hw_round_knob.glb", PHASE_DIR)


def build_hw_wood_knob():
    reset_scene()
    root = bpy.data.objects.new("part_hw_wood_knob", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Hardware_Wood", (0.61, 0.42, 0.26, 1.0), roughness=0.64, metallic=0.0)
    parent_to(add_cylinder("Knob_Wood_Neck", 0.036, 0.06, (0.0, -0.03, 0.0), (math.pi / 2, 0, 0), mat, 14), root)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.082, location=(0.0, -0.09, 0.0))
    ball = bpy.context.active_object
    ball.name = "Knob_Wood_Ball"
    ball.scale = (1.0, 0.78, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    ball.data.materials.append(mat)
    parent_to(ball, root)
    export_glb("part_hw_wood_knob.glb", PHASE_DIR)


def build_hw_ring_pull():
    reset_scene()
    root = bpy.data.objects.new("part_hw_ring_pull", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Hardware_Metal", (0.79, 0.64, 0.36, 1.0), roughness=0.34, metallic=0.65)
    parent_to(add_cylinder("Ring_Rosette", 0.075, 0.035, (0.0, -0.018, 0.05), (math.pi / 2, 0, 0), mat, 16), root)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.095,
        minor_radius=0.022,
        major_segments=18,
        minor_segments=10,
        location=(0.0, -0.055, -0.04),
        rotation=(math.pi / 2, 0, 0),
    )
    ring = bpy.context.active_object
    ring.name = "Ring_Loop"
    ring.data.materials.append(mat)
    parent_to(ring, root)
    export_glb("part_hw_ring_pull.glb", PHASE_DIR)


# ---------------------------------------------------------------------------
# 6. Modular Interior Storage Inserts (Origin at bottom-center (0, 0, 0),
#    sized 1.76 x 0.90 x 2.26 ft to fit cleanly inside BOTH Base & Upper boxes)
# ---------------------------------------------------------------------------
def build_insert_shelves_2():
    reset_scene()
    root = bpy.data.objects.new("part_insert_shelves_2", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Interior_Wood", (0.76, 0.62, 0.44, 1.0), roughness=0.66)
    parent_to(add_beveled_box("Insert_Shelf_1", (1.76, 0.90, 0.075), (0.0, 0.0, 0.78), mat, 0.015, 2), root)
    parent_to(add_beveled_box("Insert_Shelf_2", (1.76, 0.90, 0.075), (0.0, 0.0, 1.56), mat, 0.015, 2), root)
    export_glb("part_insert_shelves_2.glb", PHASE_DIR)


def build_insert_shelves_3():
    reset_scene()
    root = bpy.data.objects.new("part_insert_shelves_3", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Interior_Wood", (0.76, 0.62, 0.44, 1.0), roughness=0.66)
    for i, z in enumerate((0.56, 1.14, 1.72), start=1):
        parent_to(add_beveled_box(f"Insert_Pantry_Shelf_{i}", (1.76, 0.90, 0.07), (0.0, 0.0, z), mat, 0.015, 2), root)
    export_glb("part_insert_shelves_3.glb", PHASE_DIR)


def build_insert_pullout_drawers():
    reset_scene()
    root = bpy.data.objects.new("part_insert_pullout_drawers", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Interior_Wood", (0.76, 0.62, 0.44, 1.0), roughness=0.66)
    # 3 internal pull-out organizer boxes with front lip & side rails
    for i, z in enumerate((0.28, 0.98, 1.68), start=1):
        parent_to(add_beveled_box(f"Insert_Tray_Floor_{i}", (1.70, 0.88, 0.06), (0.0, 0.0, z - 0.16), mat, 0.01, 1), root)
        parent_to(add_beveled_box(f"Insert_Tray_Front_{i}", (1.70, 0.07, 0.36), (0.0, -0.41, z), mat, 0.018, 2), root)
        parent_to(add_beveled_box(f"Insert_Tray_SideL_{i}", (0.06, 0.88, 0.32), (-0.82, 0.0, z), mat, 0.01, 1), root)
        parent_to(add_beveled_box(f"Insert_Tray_SideR_{i}", (0.06, 0.88, 0.32), (0.82, 0.0, z), mat, 0.01, 1), root)
    export_glb("part_insert_pullout_drawers.glb", PHASE_DIR)


def build_insert_wine_rack():
    reset_scene()
    root = bpy.data.objects.new("part_insert_wine_rack", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Interior_Wood", (0.58, 0.38, 0.24, 1.0), roughness=0.64)
    # Upper display shelf + lower 4-quadrant X-cubby wine rack
    parent_to(add_beveled_box("Insert_Wine_TopShelf", (1.76, 0.90, 0.075), (0.0, 0.0, 1.56), mat, 0.015, 2), root)
    # Diagonal X dividers inside Z in [0.06, 1.52]
    d1 = add_beveled_box("Insert_Wine_Diag1", (2.10, 0.86, 0.06), (0.0, 0.0, 0.78), mat, 0.012, 1)
    d1.rotation_euler = (0.0, 0.68, 0.0)
    d2 = add_beveled_box("Insert_Wine_Diag2", (2.10, 0.86, 0.06), (0.0, 0.0, 0.78), mat, 0.012, 1)
    d2.rotation_euler = (0.0, -0.68, 0.0)
    parent_to(d1, root)
    parent_to(d2, root)
    export_glb("part_insert_wine_rack.glb", PHASE_DIR)


def build_insert_plate_rack():
    reset_scene()
    root = bpy.data.objects.new("part_insert_plate_rack", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Interior_Wood", (0.76, 0.62, 0.44, 1.0), roughness=0.66)
    # Middle divider shelf + vertical dish slots above
    parent_to(add_beveled_box("Insert_Plate_Base", (1.76, 0.90, 0.075), (0.0, 0.0, 0.82), mat, 0.015, 2), root)
    parent_to(add_beveled_box("Insert_Plate_TopRail", (1.76, 0.14, 0.08), (0.0, -0.34, 1.82), mat, 0.015, 2), root)
    for i in range(6):
        px = -0.70 + i * 0.28
        parent_to(add_cylinder(f"Insert_Plate_Dowel_{i+1}", 0.028, 1.02, (px, -0.34, 1.33), (0, 0, 0), mat, 12), root)
        parent_to(add_cylinder(f"Insert_Plate_DowelBack_{i+1}", 0.028, 1.02, (px, 0.24, 1.33), (0, 0, 0), mat, 12), root)
    export_glb("part_insert_plate_rack.glb", PHASE_DIR)


def build_insert_wire_baskets():
    reset_scene()
    root = bpy.data.objects.new("part_insert_wire_baskets", None)
    bpy.context.collection.objects.link(root)
    mat = make_mat("Mat_Interior_Metal", (0.24, 0.25, 0.28, 1.0), roughness=0.45, metallic=0.55)
    for b_idx, z in enumerate((0.42, 1.44), start=1):
        # Basket rim frame + bottom bars + front vertical slats
        parent_to(add_beveled_box(f"Insert_Basket_RimF_{b_idx}", (1.68, 0.05, 0.05), (0.0, -0.40, z + 0.24), mat, 0.01, 1), root)
        parent_to(add_beveled_box(f"Insert_Basket_RimB_{b_idx}", (1.68, 0.05, 0.05), (0.0, 0.40, z + 0.24), mat, 0.01, 1), root)
        parent_to(add_beveled_box(f"Insert_Basket_RimL_{b_idx}", (0.05, 0.85, 0.05), (-0.82, 0.0, z + 0.24), mat, 0.01, 1), root)
        parent_to(add_beveled_box(f"Insert_Basket_RimR_{b_idx}", (0.05, 0.85, 0.05), (0.82, 0.0, z + 0.24), mat, 0.01, 1), root)
        parent_to(add_beveled_box(f"Insert_Basket_Bot_{b_idx}", (1.66, 0.82, 0.045), (0.0, 0.0, z - 0.18), mat, 0.01, 1), root)
        for s in range(6):
            sx = -0.68 + s * 0.272
            parent_to(add_cylinder(f"Insert_Basket_Bar_{b_idx}_{s+1}", 0.018, 0.42, (sx, -0.40, z + 0.03), (0, 0, 0), mat, 8), root)
    export_glb("part_insert_wire_baskets.glb", PHASE_DIR)


if __name__ == "__main__":
    build_cab_carcass_base_2()
    build_cab_carcass_upper_2()
    build_counter_butcher()
    build_counter_stone()
    build_counter_sink_cutout()
    build_door_slab()
    build_door_shaker()
    build_door_arch()
    build_door_beadboard()
    build_door_glass_frame()
    build_glass_clear()
    build_glass_frosted()
    build_glass_mullion()
    build_hw_bar_pull()
    build_hw_cup_pull()
    build_hw_round_knob()
    build_hw_wood_knob()
    build_hw_ring_pull()
    build_insert_shelves_2()
    build_insert_shelves_3()
    build_insert_pullout_drawers()
    build_insert_wine_rack()
    build_insert_plate_rack()
    build_insert_wire_baskets()
