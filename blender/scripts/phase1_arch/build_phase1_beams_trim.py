"""
Phase 1 Batch 3: Layerable Architectural Beams & Wall Trim
Exports:
  - arch_beam_vertical_post.glb  (0.45 x 0.45 x 8.0 ft structural timber post / pilaster)
  - arch_beam_horizontal_4.glb   (4.0  x 0.45 x 0.55 ft overhead / header timber beam)
  - arch_trim_wainscot_4.glb     (4.0  x 0.14 x 3.2  ft decorative wall wainscot / trim panel)
"""
import sys
import os
import bpy

sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from hb_helpers import *


def build_beam_vertical_post():
    reset_scene()
    root = bpy.data.objects.new("arch_beam_vertical_post", None)
    bpy.context.collection.objects.link(root)

    mat_timber = make_mat("Mat_Timber_Warm", (0.44, 0.27, 0.15, 1.0), roughness=0.70)
    mat_iron = make_mat("Mat_Bracket_Iron", (0.20, 0.21, 0.23, 1.0), roughness=0.55, metallic=0.45)

    # Main vertical timber post (0.45 x 0.45 x 8.0 ft)
    post = add_beveled_box("Beam_Post_Shaft", (0.45, 0.45, 8.0), (0.0, 0.0, 4.0), mat_timber, 0.03, 2)
    # Chunky base plinth & top capital corbel
    plinth = add_beveled_box("Beam_Post_Base", (0.54, 0.54, 0.42), (0.0, 0.0, 0.21), mat_timber, 0.03, 2)
    cap = add_beveled_box("Beam_Post_Cap", (0.56, 0.56, 0.36), (0.0, 0.0, 7.82), mat_timber, 0.03, 2)
    # Iron strap accents near base & top
    strap_bot = add_beveled_box("Beam_Strap_Bot", (0.49, 0.49, 0.14), (0.0, 0.0, 0.52), mat_iron, 0.015, 1)
    strap_top = add_beveled_box("Beam_Strap_Top", (0.49, 0.49, 0.14), (0.0, 0.0, 7.54), mat_iron, 0.015, 1)

    for obj in (post, plinth, cap, strap_bot, strap_top):
        parent_to(obj, root)

    parent_to(add_collider_box("Collider_Box_01", (0.45, 0.45, 8.0), (0.0, 0.0, 4.0)), root)
    export_glb("arch_beam_vertical_post.glb", "arch")


def build_beam_horizontal_4():
    reset_scene()
    root = bpy.data.objects.new("arch_beam_horizontal_4", None)
    bpy.context.collection.objects.link(root)

    mat_timber = make_mat("Mat_Timber_Warm", (0.44, 0.27, 0.15, 1.0), roughness=0.70)
    mat_iron = make_mat("Mat_Bracket_Iron", (0.20, 0.21, 0.23, 1.0), roughness=0.55, metallic=0.45)

    # Main horizontal beam centered at Z = 0.275 so bottom rests at local Z = 0
    beam = add_beveled_box("Beam_Horizontal_Core", (4.04, 0.46, 0.55), (0.0, 0.0, 0.275), mat_timber, 0.03, 2)
    # Decorative iron tie straps at ends
    strap_l = add_beveled_box("Beam_Tie_L", (0.14, 0.50, 0.59), (-1.75, 0.0, 0.275), mat_iron, 0.015, 1)
    strap_r = add_beveled_box("Beam_Tie_R", (0.14, 0.50, 0.59), (1.75, 0.0, 0.275), mat_iron, 0.015, 1)

    for obj in (beam, strap_l, strap_r):
        parent_to(obj, root)

    export_glb("arch_beam_horizontal_4.glb", "arch")


def build_trim_wainscot_4():
    reset_scene()
    root = bpy.data.objects.new("arch_trim_wainscot_4", None)
    bpy.context.collection.objects.link(root)

    mat_wood = make_mat("Mat_Oak_Warm", (0.55, 0.34, 0.20, 1.0), roughness=0.68)
    mat_panel = make_mat("Mat_Wainscot_Panel", (0.64, 0.44, 0.28, 1.0), roughness=0.72)

    # Backing board (sits flush against wall face at local Y = 0, extending toward -Y -> +Z front)
    back = add_beveled_box("Trim_Wainscot_Back", (4.02, 0.08, 3.15), (0.0, -0.04, 1.575), mat_wood, 0.015, 1)
    # Chair rail ledge at top
    rail = add_beveled_box("Trim_Chair_Rail", (4.04, 0.16, 0.18), (0.0, -0.08, 3.16), mat_wood, 0.025, 2)
    # Base plinth
    base = add_beveled_box("Trim_Base_Plinth", (4.04, 0.14, 0.38), (0.0, -0.07, 0.19), mat_wood, 0.02, 2)

    for obj in (back, rail, base):
        parent_to(obj, root)

    # 3 recessed-look decorative vertical panels
    for i, px in enumerate((-1.28, 0.0, 1.28), start=1):
        panel = add_beveled_box(f"Trim_Panel_0{i}", (1.02, 0.06, 2.24), (px, -0.09, 1.66), mat_panel, 0.02, 2)
        parent_to(panel, root)

    export_glb("arch_trim_wainscot_4.glb", "arch")


if __name__ == "__main__":
    build_beam_vertical_post()
    build_beam_horizontal_4()
    build_trim_wainscot_4()
