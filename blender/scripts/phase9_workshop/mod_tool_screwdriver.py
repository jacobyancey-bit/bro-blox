"""
Phase 9 Workshop: Modular Precision Screwdriver (mod_tool_screwdriver.glb)
Can be placed directly on workbenches/tables as a prop OR snapped into
Socket_Tool_01 / Socket_Tool_02 on base_workbench via the Structural Customizer.
"""
import os
import sys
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


def build_mod_tool_screwdriver():
    reset_scene()
    root = bpy.data.objects.new("mod_tool_screwdriver", None)
    bpy.context.collection.objects.link(root)

    m_handle = make_mat("Mat_Driver_Amber", (0.84, 0.50, 0.20, 1.0), roughness=0.36)
    m_stripe = make_mat("Mat_Driver_Stripe", (0.20, 0.22, 0.24, 1.0), roughness=0.55)
    m_chrome = make_mat("Mat_Chrome_Shaft", (0.82, 0.85, 0.88, 1.0), roughness=0.20, metallic=0.92)

    # Fluted ergonomic handle (top half, upright so tip points down neatly on pegboard or bench)
    parent_to(add_cylinder("Body_DriverHandle", 0.075, 0.46, (0.0, 0.0, 0.84), (0, 0, 0), m_handle, 12), root)
    parent_to(add_cylinder("Accent_HandleCollar", 0.082, 0.09, (0.0, 0.0, 0.63), (0, 0, 0), m_stripe, 12), root)
    parent_to(add_cylinder("Accent_HandleCap", 0.068, 0.06, (0.0, 0.0, 1.08), (0, 0, 0), m_stripe, 12), root)

    # Steel shaft + flathead/phillips tip
    parent_to(add_cylinder("Hardware_SteelShaft", 0.022, 0.56, (0.0, 0.0, 0.32), (0, 0, 0), m_chrome, 12), root)
    parent_to(add_beveled_box("Hardware_DriverTip", (0.055, 0.018, 0.09), (0.0, 0.0, 0.045), m_chrome, 0.005, 1), root)

    parent_to(add_collider_box("Collider_Box_01", (0.20, 0.20, 1.15), (0.0, 0.0, 0.575)), root)
    export_glb(os.path.join(OUT_DIR, "mod_tool_screwdriver.glb"))


if __name__ == "__main__":
    build_mod_tool_screwdriver()
