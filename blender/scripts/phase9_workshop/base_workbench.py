"""
Phase 9 Workshop: Cozy Modular Woodworking Workbench (base_workbench.glb)
Dimensions: 5.0 ft wide x 2.4 ft deep x 5.2 ft tall (3.0 ft benchtop + 2.2 ft pegboard).
Features:
  - Sliding front tool drawer (Drawer_01)
  - Working front bench vise jaw & handle (Vise_Handle)
  - Pegboard back panel with Socket_Tool_01 & Socket_Tool_02 for modular tools
  - Benchtop Socket_ItemPlace_01 & Socket_ItemPlace_02
  - Semantic mesh names (Body_*, Counter_*, Hardware_*, Accent_*) for live color customization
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
    add_empty,
    add_collider_box,
    set_origin_to_point,
    parent_to,
    export_glb,
)

OUT_DIR = os.path.join(REPO_ROOT, "public", "models", "workshop")
os.makedirs(OUT_DIR, exist_ok=True)


def build_base_workbench():
    reset_scene()
    root = bpy.data.objects.new("base_workbench", None)
    bpy.context.collection.objects.link(root)

    m_frame = make_mat("Mat_Bench_Timber", (0.50, 0.34, 0.21, 1.0), roughness=0.68)
    m_top = make_mat("Mat_ButcherBlock_Oak", (0.72, 0.52, 0.32, 1.0), roughness=0.56)
    m_peg = make_mat("Mat_Pegboard_Cream", (0.86, 0.80, 0.70, 1.0), roughness=0.80)
    m_iron = make_mat("Mat_Cast_Iron", (0.22, 0.24, 0.26, 1.0), roughness=0.45, metallic=0.72)
    m_red = make_mat("Mat_Vise_Red", (0.72, 0.22, 0.20, 1.0), roughness=0.38, metallic=0.25)

    # 4 sturdy corner legs
    for i, (lx, ly) in enumerate([(-2.22, -0.95), (2.22, -0.95), (-2.22, 0.95), (2.22, 0.95)], start=1):
        parent_to(add_beveled_box(f"Body_Leg_0{i}", (0.28, 0.28, 2.84), (lx, ly, 1.42), m_frame, 0.025, 2), root)

    # Lower storage shelf & cross rails
    parent_to(add_beveled_box("Body_LowerShelf", (4.55, 1.95, 0.14), (0.0, 0.0, 0.58), m_frame, 0.02, 2), root)
    parent_to(add_beveled_box("Body_Apron_Back", (4.50, 0.14, 0.62), (0.0, 0.95, 2.52), m_frame, 0.02, 2), root)
    parent_to(add_beveled_box("Body_Apron_L", (0.14, 1.85, 0.62), (-2.22, 0.0, 2.52), m_frame, 0.02, 2), root)
    parent_to(add_beveled_box("Body_Apron_R", (0.14, 1.85, 0.62), ( 2.22, 0.0, 2.52), m_frame, 0.02, 2), root)

    # Thick butcher-block benchtop (top at Z = 3.00 ft)
    parent_to(add_beveled_box("Counter_Benchtop", (5.00, 2.38, 0.24), (0.0, 0.0, 2.88), m_top, 0.035, 2), root)

    # Rear pegboard frame + perforated board + top tool ledge
    parent_to(add_beveled_box("Body_PegPost_L", (0.18, 0.18, 2.25), (-2.38, 1.06, 4.10), m_frame, 0.02, 2), root)
    parent_to(add_beveled_box("Body_PegPost_R", (0.18, 0.18, 2.25), ( 2.38, 1.06, 4.10), m_frame, 0.02, 2), root)
    parent_to(add_beveled_box("Body_PegTopRail", (4.94, 0.24, 0.18), (0.0, 1.04, 5.16), m_frame, 0.02, 2), root)
    parent_to(add_beveled_box("Accent_Pegboard", (4.60, 0.08, 2.02), (0.0, 1.06, 4.06), m_peg, 0.015, 1), root)
    parent_to(add_beveled_box("Counter_ToolLedge", (4.60, 0.44, 0.10), (0.0, 0.88, 4.92), m_top, 0.02, 2), root)

    # Sliding front tool drawer (slides out along Blender -Y -> Three.js +Z)
    drawer = add_beveled_box("Drawer_01", (2.45, 1.65, 0.46), (0.55, -0.14, 2.52), m_frame, 0.025, 2)
    set_origin_to_point(drawer, (0.55, -0.96, 2.52))
    parent_to(drawer, root)
    parent_to(add_beveled_box("Hardware_DrawerPull", (0.62, 0.10, 0.08), (0.55, -1.02, 2.52), m_iron, 0.015, 2), drawer)

    # Front woodworker's bench vise (left side, interactive jaw/handle)
    parent_to(add_beveled_box("Hardware_ViseBody", (0.92, 0.22, 0.34), (-1.45, -1.16, 2.74), m_red, 0.025, 2), root)
    vise_handle = add_cylinder("Vise_Handle", 0.045, 0.72, (-1.45, -1.36, 2.74), (0, math.pi / 2, 0), m_iron, 14)
    set_origin_to_point(vise_handle, (-1.45, -1.36, 2.74))
    parent_to(vise_handle, root)
    parent_to(add_cylinder("Hardware_ViseScrew", 0.06, 0.28, (-1.45, -1.25, 2.74), (math.pi / 2, 0, 0), m_iron, 14), vise_handle)

    # Modular Tool Sockets on pegboard + Benchtop placement sockets + Stand-Use socket
    parent_to(add_empty("Socket_Tool_01", (-1.10, 0.96, 4.05)), root)
    parent_to(add_empty("Socket_Tool_02", ( 0.85, 0.96, 4.05)), root)
    parent_to(add_empty("Socket_ItemPlace_01", (-0.85, -0.10, 3.00)), root)
    parent_to(add_empty("Socket_ItemPlace_02", ( 1.05, -0.10, 3.00)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.95, 0.0)), root)

    # Collider
    parent_to(add_collider_box("Collider_Box_01", (5.0, 2.4, 5.2), (0.0, 0.0, 2.6)), root)
    export_glb(os.path.join(OUT_DIR, "base_workbench.glb"))


if __name__ == "__main__":
    build_base_workbench()
