"""
Phase 9 Workshop: Modular Claw Hammer (mod_tool_hammer.glb)
Can be placed directly on workbenches/tables as an interactive prop OR snapped into
Socket_Tool_01 / Socket_Tool_02 on base_workbench via the Structural Customizer.
"""
import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))
from hb_helpers import (
    reset_scene,
    make_mat,
    add_beveled_box,
    add_cylinder,
    add_collider_box,
    parent_to,
    export_glb,
)

OUT_DIR = os.path.join(REPO_ROOT, "public", "models", "workshop")
os.makedirs(OUT_DIR, exist_ok=True)


def build_mod_tool_hammer():
    reset_scene()
    root = bpy.data.objects.new("mod_tool_hammer", None)
    bpy.context.collection.objects.link(root)

    m_hickory = make_mat("Mat_Hickory_Handle", (0.70, 0.48, 0.28, 1.0), roughness=0.62)
    m_grip = make_mat("Mat_Rubber_Grip", (0.24, 0.42, 0.36, 1.0), roughness=0.78)
    m_steel = make_mat("Mat_Forged_Steel", (0.34, 0.36, 0.40, 1.0), roughness=0.32, metallic=0.84)

    # Turned wooden handle (vertical, 1.15 ft tall, bottom at Z = 0)
    parent_to(add_beveled_box("Body_HammerHandle", (0.10, 0.075, 1.12), (0.0, 0.0, 0.56), m_hickory, 0.025, 2), root)
    parent_to(add_beveled_box("Accent_GripWrap", (0.115, 0.09, 0.42), (0.0, 0.0, 0.22), m_grip, 0.025, 2), root)

    # Steel neck, striking poll, and curved claw
    parent_to(add_beveled_box("Hardware_HammerHead", (0.34, 0.13, 0.14), (0.02, 0.0, 1.06), m_steel, 0.02, 2), root)
    parent_to(add_cylinder("Hardware_StrikeFace", 0.08, 0.14, (0.22, 0.0, 1.06), (0, math.pi / 2, 0), m_steel, 16), root)

    claw = add_beveled_box("Hardware_Claw", (0.24, 0.11, 0.06), (-0.20, 0.0, 1.02), m_steel, 0.015, 2)
    claw.rotation_euler = (0.0, 0.48, 0.0)
    parent_to(claw, root)

    parent_to(add_collider_box("Collider_Box_01", (0.60, 0.20, 1.20), (0.0, 0.0, 0.60)), root)
    export_glb(os.path.join(OUT_DIR, "mod_tool_hammer.glb"))


if __name__ == "__main__":
    build_mod_tool_hammer()
