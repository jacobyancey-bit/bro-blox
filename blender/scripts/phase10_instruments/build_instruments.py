"""
Phase 10: Musical Instruments & Swappable Accessories Builder.
Generates 11 full playable 3D instruments in public/models/instruments/:
  - Keys:       inst_piano_grand, inst_piano_upright
  - Strings:    inst_guitar_acoustic, inst_violin_stand, inst_harp_celtic
  - Horns:      inst_trumpet_stand, inst_french_horn
  - Woodwinds:  inst_flute_stand, inst_saxophone_stand
  - Percussion: inst_drum_kit, inst_marimba_wood

Plus 8 swappable 3D accessories in public/models/structural/:
  - part_inst_sheet_music, part_inst_metronome, part_inst_brass_mute,
    part_inst_amp_vintage, part_inst_candelabra, part_inst_flower_garland,
    part_inst_cowbell, part_inst_music_stool

1 unit = 1 ft, +Y up / +Z forward on export (export_yup=True).
"""
import os
import sys
import math
import bpy
from mathutils import Vector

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

INST_OUT = os.path.join(REPO_ROOT, "public", "models", "instruments")
PART_OUT = os.path.join(REPO_ROOT, "public", "models", "structural")
os.makedirs(INST_OUT, exist_ok=True)
os.makedirs(PART_OUT, exist_ok=True)


def add_cone(name, r1, r2, depth, center, rot_euler=(0, 0, 0), mat=None, verts=20):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=r1, radius2=r2, depth=depth, location=center, rotation=rot_euler
    )
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_torus(name, major_r, minor_r, center, rot_euler=(0, 0, 0), mat=None, maj_seg=28, min_seg=12):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=maj_seg,
        minor_segments=min_seg,
        major_radius=major_r,
        minor_radius=minor_r,
        location=center,
        rotation=rot_euler,
    )
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_sphere(name, radius, center, scale=(1, 1, 1), mat=None, segs=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=10, radius=radius, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    return obj


# ===========================================================================
# 1. PIANOS / KEYS
# ===========================================================================
def build_piano_grand():
    reset_scene()
    root = bpy.data.objects.new("inst_piano_grand", None)
    bpy.context.collection.objects.link(root)

    m_body = make_mat("Mat_Piano_Lacquer", (0.12, 0.11, 0.13, 1.0), roughness=0.22, metallic=0.05)
    m_brass = make_mat("Mat_Brass", (0.82, 0.68, 0.34, 1.0), roughness=0.30, metallic=0.75)
    m_white = make_mat("Mat_Ivory", (0.96, 0.95, 0.90, 1.0), roughness=0.35)
    m_black = make_mat("Mat_Ebony", (0.10, 0.10, 0.11, 1.0), roughness=0.38)
    m_felt = make_mat("Mat_Felt_Crimson", (0.62, 0.16, 0.18, 1.0), roughness=0.90)

    # 3 tapered legs + casters
    for idx, (lx, ly) in enumerate([(-2.0, -1.7), (2.0, -1.7), (0.0, 2.1)], start=1):
        parent_to(add_cylinder(f"Body_Leg_0{idx}", 0.14, 2.2, (lx, ly, 1.1), (0, 0, 0), m_body, 14), root)
        parent_to(add_cylinder(f"Hardware_Caster_0{idx}", 0.08, 0.10, (lx, ly, 0.06), (0, 0, 0), m_brass, 12), root)

    # Main grand body & curved tail
    parent_to(add_beveled_box("Body_Case_Front", (4.7, 2.4, 0.95), (0.0, -0.7, 2.68), m_body, 0.06, 2), root)
    parent_to(add_cylinder("Body_Case_Tail", 1.75, 0.95, (-0.35, 1.05, 2.68), (0, 0, 0), m_body, 28), root)
    parent_to(add_beveled_box("Accent_Soundboard", (4.2, 2.1, 0.08), (0.0, -0.5, 3.12), m_felt, 0.01, 1), root)

    # Hinged Grand Lid (opens upward along left hinge X = -2.25)
    lid = add_beveled_box("Piano_Lid", (4.6, 3.7, 0.11), (-0.05, 0.15, 3.22), m_body, 0.03, 2)
    set_origin_to_point(lid, (-2.25, 0.15, 3.22))
    parent_to(lid, root)
    parent_to(add_cylinder("Hardware_Lid_Prop", 0.03, 1.15, (1.55, 0.25, 3.45), (0, -0.35, 0), m_brass, 10), lid)

    # Keyboard bed + white & black keys (playable trigger)
    parent_to(add_beveled_box("Body_Keybed", (4.45, 0.95, 0.22), (0.0, -1.95, 2.38), m_body, 0.03, 2), root)
    play = add_beveled_box("Play_Keys", (4.05, 0.62, 0.10), (0.0, -2.02, 2.53), m_white, 0.015, 1)
    parent_to(play, root)
    for i in range(18):
        if i % 7 in (2, 6):
            continue
        kx = -1.82 + i * 0.21
        parent_to(add_beveled_box(f"Accent_BlackKey_{i:02d}", (0.10, 0.36, 0.08), (kx, -1.88, 2.60), m_black, 0.01, 1), root)

    # Pedal lyre + 3 brass pedals
    parent_to(add_beveled_box("Body_Lyre", (0.75, 0.22, 1.85), (0.0, -1.35, 1.25), m_body, 0.02, 1), root)
    for px in (-0.22, 0.0, 0.22):
        parent_to(add_beveled_box(f"Hardware_Pedal_{px:+.2f}", (0.08, 0.34, 0.05), (px, -1.52, 0.32), m_brass, 0.01, 1), root)

    # Accessory socket on top-right of case + player stand socket
    parent_to(add_empty("Socket_Accessory", (1.2, -1.1, 3.28)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -3.1, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (4.8, 4.6, 3.4), (0.0, 0.0, 1.7)), root)
    export_glb(os.path.join(INST_OUT, "inst_piano_grand.glb"))


def build_piano_upright():
    reset_scene()
    root = bpy.data.objects.new("inst_piano_upright", None)
    bpy.context.collection.objects.link(root)

    m_wood = make_mat("Mat_Walnut_Piano", (0.38, 0.22, 0.14, 1.0), roughness=0.42)
    m_brass = make_mat("Mat_Brass", (0.82, 0.68, 0.34, 1.0), roughness=0.30, metallic=0.75)
    m_white = make_mat("Mat_Ivory", (0.96, 0.95, 0.90, 1.0), roughness=0.35)
    m_black = make_mat("Mat_Ebony", (0.10, 0.10, 0.11, 1.0), roughness=0.38)

    parent_to(add_beveled_box("Body_Cabinet", (4.6, 1.35, 3.95), (0.0, 0.15, 1.975), m_wood, 0.04, 2), root)
    parent_to(add_beveled_box("Body_Top_Cap", (4.75, 1.50, 0.14), (0.0, 0.12, 4.00), m_wood, 0.03, 2), root)
    parent_to(add_beveled_box("Body_Keybed", (4.55, 0.95, 0.24), (0.0, -0.82, 2.38), m_wood, 0.03, 2), root)
    parent_to(add_beveled_box("Body_Leg_L", (0.22, 0.22, 2.25), (-2.05, -1.10, 1.125), m_wood, 0.02, 2), root)
    parent_to(add_beveled_box("Body_Leg_R", (0.22, 0.22, 2.25), ( 2.05, -1.10, 1.125), m_wood, 0.02, 2), root)

    play = add_beveled_box("Play_Keys", (4.15, 0.62, 0.10), (0.0, -0.92, 2.54), m_white, 0.015, 1)
    parent_to(play, root)
    for i in range(18):
        if i % 7 in (2, 6):
            continue
        kx = -1.86 + i * 0.215
        parent_to(add_beveled_box(f"Accent_BlackKey_{i:02d}", (0.10, 0.36, 0.08), (kx, -0.78, 2.61), m_black, 0.01, 1), root)

    for px in (-0.24, 0.0, 0.24):
        parent_to(add_beveled_box(f"Hardware_Pedal_{px:+.2f}", (0.09, 0.30, 0.06), (px, -0.60, 0.22), m_brass, 0.01, 1), root)

    parent_to(add_empty("Socket_Accessory", (0.0, 0.12, 4.07)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.9, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (4.7, 2.1, 4.1), (0.0, -0.1, 2.05)), root)
    export_glb(os.path.join(INST_OUT, "inst_piano_upright.glb"))


# ===========================================================================
# 2. STRINGS
# ===========================================================================
def build_guitar_acoustic():
    reset_scene()
    root = bpy.data.objects.new("inst_guitar_acoustic", None)
    bpy.context.collection.objects.link(root)

    m_spruce = make_mat("Mat_Guitar_Spruce", (0.80, 0.56, 0.30, 1.0), roughness=0.45)
    m_neck = make_mat("Mat_Guitar_Neck", (0.36, 0.20, 0.12, 1.0), roughness=0.58)
    m_dark = make_mat("Mat_Soundhole", (0.12, 0.08, 0.06, 1.0), roughness=0.85)
    m_stand = make_mat("Mat_Stand_Iron", (0.20, 0.21, 0.23, 1.0), roughness=0.55, metallic=0.55)
    m_brass = make_mat("Mat_Strings_Gold", (0.86, 0.75, 0.42, 1.0), roughness=0.30, metallic=0.80)

    # A-frame guitar stand
    parent_to(add_cylinder("Hardware_Stand_L", 0.04, 1.5, (-0.38, 0.10, 0.72), (0.22, 0.18, 0), m_stand, 10), root)
    parent_to(add_cylinder("Hardware_Stand_R", 0.04, 1.5, ( 0.38, 0.10, 0.72), (0.22, -0.18, 0), m_stand, 10), root)
    parent_to(add_beveled_box("Hardware_Stand_Base", (0.95, 0.75, 0.06), (0.0, 0.0, 0.04), m_stand, 0.01, 1), root)

    # Guitar body (lower bout + upper bout) tilted gently back on stand
    tilt = -0.16
    parent_to(add_cylinder("Body_LowerBout", 0.64, 0.34, (0.0, -0.02, 1.05), (math.pi / 2 + tilt, 0, 0), m_spruce, 24), root)
    parent_to(add_cylinder("Body_UpperBout", 0.48, 0.34, (0.0, 0.09, 1.72), (math.pi / 2 + tilt, 0, 0), m_spruce, 22), root)
    parent_to(add_cylinder("Accent_Soundhole", 0.19, 0.36, (0.0, 0.06, 1.55), (math.pi / 2 + tilt, 0, 0), m_dark, 20), root)
    parent_to(add_beveled_box("Accent_Bridge", (0.42, 0.08, 0.10), (0.0, -0.19, 1.05), m_neck, 0.01, 1), root)

    # Neck + Headstock + Tuning pegs + Strings
    play = add_beveled_box("Play_Guitar", (0.18, 0.10, 1.65), (0.0, 0.25, 2.75), m_neck, 0.015, 1)
    play.rotation_euler = (tilt, 0, 0)
    parent_to(play, root)
    head = add_beveled_box("Body_Headstock", (0.28, 0.08, 0.44), (0.0, 0.39, 3.68), m_neck, 0.02, 1)
    head.rotation_euler = (tilt, 0, 0)
    parent_to(head, root)
    for sx in (-0.05, -0.015, 0.015, 0.05):
        s_obj = add_cylinder(f"Hardware_String_{sx:+.3f}", 0.007, 2.45, (sx, 0.02, 2.25), (tilt, 0, 0), m_brass, 6)
        parent_to(s_obj, root)

    parent_to(add_empty("Socket_Accessory", (0.95, 0.0, 0.0)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.3, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (1.4, 1.2, 3.8), (0.0, 0.0, 1.9)), root)
    export_glb(os.path.join(INST_OUT, "inst_guitar_acoustic.glb"))


def build_violin_stand():
    reset_scene()
    root = bpy.data.objects.new("inst_violin_stand", None)
    bpy.context.collection.objects.link(root)

    m_maple = make_mat("Mat_Violin_Amber", (0.64, 0.28, 0.12, 1.0), roughness=0.30)
    m_ebony = make_mat("Mat_Ebony", (0.11, 0.10, 0.11, 1.0), roughness=0.45)
    m_stand = make_mat("Mat_Wood_Stand", (0.42, 0.28, 0.18, 1.0), roughness=0.62)
    m_hair = make_mat("Mat_BowHair", (0.94, 0.92, 0.86, 1.0), roughness=0.70)

    # Pedestal stand
    parent_to(add_cylinder("Hardware_PedestalBase", 0.55, 0.12, (0.0, 0.0, 0.06), (0, 0, 0), m_stand, 20), root)
    parent_to(add_cylinder("Hardware_PedestalPost", 0.08, 1.8, (0.0, 0.08, 0.96), (0, 0, 0), m_stand, 14), root)

    # Violin bouts
    tilt = -0.14
    parent_to(add_cylinder("Body_Violin_Lower", 0.36, 0.18, (0.0, -0.02, 1.72), (math.pi / 2 + tilt, 0, 0), m_maple, 22), root)
    parent_to(add_cylinder("Body_Violin_Upper", 0.28, 0.18, (0.0, 0.05, 2.22), (math.pi / 2 + tilt, 0, 0), m_maple, 20), root)
    play = add_beveled_box("Play_Violin", (0.11, 0.08, 1.05), (0.0, 0.14, 2.86), m_ebony, 0.01, 1)
    play.rotation_euler = (tilt, 0, 0)
    parent_to(play, root)
    parent_to(add_sphere("Body_Scroll", 0.08, (0.0, 0.23, 3.44), (0.8, 1.1, 1.1), m_maple, 12), root)
    parent_to(add_beveled_box("Accent_Chinrest", (0.24, 0.05, 0.16), (-0.16, -0.14, 1.56), m_ebony, 0.015, 1), root)

    # Violin Bow resting beside it
    parent_to(add_cylinder("Accent_BowStick", 0.018, 2.1, (0.42, 0.0, 1.95), (0.0, 0.12, 0), m_maple, 8), root)
    parent_to(add_cylinder("Hardware_BowHair", 0.012, 1.95, (0.37, -0.03, 1.95), (0.0, 0.12, 0), m_hair, 8), root)

    parent_to(add_empty("Socket_Accessory", (-0.85, 0.0, 0.0)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.2, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (1.2, 1.0, 3.5), (0.0, 0.0, 1.75)), root)
    export_glb(os.path.join(INST_OUT, "inst_violin_stand.glb"))


def build_harp_celtic():
    reset_scene()
    root = bpy.data.objects.new("inst_harp_celtic", None)
    bpy.context.collection.objects.link(root)

    m_wood = make_mat("Mat_Harp_Cherry", (0.58, 0.28, 0.16, 1.0), roughness=0.42)
    m_gold = make_mat("Mat_Gold_Inlay", (0.86, 0.72, 0.34, 1.0), roughness=0.28, metallic=0.80)
    m_str = make_mat("Mat_Harp_Strings", (0.95, 0.90, 0.74, 1.0), roughness=0.35, metallic=0.45)

    # Base + Pillar + Soundbox + Harmonic Curve Neck
    parent_to(add_beveled_box("Body_Base", (1.25, 1.95, 0.24), (0.0, 0.0, 0.12), m_wood, 0.04, 2), root)
    parent_to(add_cylinder("Body_Pillar", 0.13, 4.35, (0.0, -0.82, 2.38), (0.08, 0, 0), m_wood, 16), root)
    parent_to(add_beveled_box("Body_Soundbox", (0.58, 0.42, 3.65), (0.0, 0.32, 1.92), m_wood, 0.05, 2), root)
    neck = add_beveled_box("Body_NeckCurve", (0.24, 2.05, 0.32), (0.0, -0.05, 4.18), m_wood, 0.06, 2)
    neck.rotation_euler = (-0.42, 0, 0)
    parent_to(neck, root)
    parent_to(add_sphere("Hardware_Crown", 0.19, (0.0, -0.96, 4.58), (1, 1, 1.2), m_gold, 14), root)

    # Playable harp strings
    play = add_beveled_box("Play_Harp", (0.06, 1.25, 2.65), (0.0, -0.22, 2.25), m_str, 0.01, 1)
    play.scale = (0.25, 1.0, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    parent_to(play, root)
    for i in range(10):
        sy = -0.72 + i * 0.115
        h = 3.55 - i * 0.22
        parent_to(add_cylinder(f"Accent_String_{i:02d}", 0.01, h, (0.0, sy, 0.65 + h * 0.5), (0, 0, 0), m_gold if i % 3 == 0 else m_str, 6), root)

    parent_to(add_empty("Socket_Accessory", (0.0, -0.92, 4.15)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, 1.35, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (1.4, 2.2, 4.6), (0.0, 0.0, 2.3)), root)
    export_glb(os.path.join(INST_OUT, "inst_harp_celtic.glb"))


# ===========================================================================
# 3. HORNS / BRASS
# ===========================================================================
def build_trumpet_stand():
    reset_scene()
    root = bpy.data.objects.new("inst_trumpet_stand", None)
    bpy.context.collection.objects.link(root)

    m_brass = make_mat("Mat_Trumpet_Brass", (0.88, 0.72, 0.30, 1.0), roughness=0.22, metallic=0.88)
    m_pearl = make_mat("Mat_Valve_Pearl", (0.96, 0.96, 0.93, 1.0), roughness=0.25)
    m_stand = make_mat("Mat_Stand_Black", (0.18, 0.19, 0.21, 1.0), roughness=0.58, metallic=0.45)

    # Stand
    parent_to(add_cylinder("Hardware_StandBase", 0.52, 0.10, (0.0, 0.0, 0.05), (0, 0, 0), m_stand, 18), root)
    parent_to(add_cylinder("Hardware_StandPole", 0.06, 2.2, (0.0, 0.0, 1.15), (0, 0, 0), m_stand, 12), root)

    # Trumpet body (horizontal on cradle at Z = 2.45)
    play = add_cylinder("Play_Trumpet", 0.055, 1.55, (0.0, 0.0, 2.45), (0, math.pi / 2, 0), m_brass, 16)
    parent_to(play, root)
    parent_to(add_cylinder("Body_LoopLower", 0.045, 1.05, (0.0, 0.0, 2.26), (0, math.pi / 2, 0), m_brass, 14), root)
    parent_to(add_cone("Body_Bell", 0.28, 0.06, 0.58, (0.95, 0.0, 2.45), (0, -math.pi / 2, 0), m_brass, 22), root)
    parent_to(add_cone("Hardware_Mouthpiece", 0.07, 0.025, 0.20, (-0.86, 0.0, 2.45), (0, math.pi / 2, 0), m_brass, 14), root)

    # 3 Piston Valves
    for vx in (-0.16, 0.0, 0.16):
        parent_to(add_cylinder(f"Body_Valve_{vx:+.2f}", 0.048, 0.34, (vx, 0.0, 2.42), (0, 0, 0), m_brass, 12), root)
        parent_to(add_cylinder(f"Accent_ValveCap_{vx:+.2f}", 0.045, 0.05, (vx, 0.0, 2.66), (0, 0, 0), m_pearl, 12), root)

    # Mute accessory socket right at the bell opening
    parent_to(add_empty("Socket_Accessory", (1.12, 0.0, 2.45)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.2, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (1.6, 1.0, 2.8), (0.0, 0.0, 1.4)), root)
    export_glb(os.path.join(INST_OUT, "inst_trumpet_stand.glb"))


def build_french_horn():
    reset_scene()
    root = bpy.data.objects.new("inst_french_horn", None)
    bpy.context.collection.objects.link(root)

    m_brass = make_mat("Mat_Horn_Brass", (0.86, 0.68, 0.28, 1.0), roughness=0.24, metallic=0.86)
    m_silver = make_mat("Mat_Horn_Silver", (0.86, 0.88, 0.90, 1.0), roughness=0.22, metallic=0.88)
    m_stand = make_mat("Mat_Stand_Black", (0.18, 0.19, 0.21, 1.0), roughness=0.58, metallic=0.45)

    parent_to(add_cylinder("Hardware_StandBase", 0.56, 0.10, (0.0, 0.0, 0.05), (0, 0, 0), m_stand, 18), root)
    parent_to(add_cylinder("Hardware_StandPole", 0.06, 1.75, (0.0, 0.0, 0.92), (0, 0, 0), m_stand, 12), root)

    # Coiled French Horn tubing + wide flared bell
    play = add_torus("Play_FrenchHorn", 0.56, 0.065, (0.0, 0.0, 2.25), (math.pi / 2, 0, 0), m_brass, 32, 12)
    parent_to(play, root)
    parent_to(add_torus("Body_InnerCoil", 0.36, 0.05, (0.0, 0.0, 2.25), (math.pi / 2, 0, 0), m_brass, 24, 10), root)
    parent_to(add_cone("Body_Bell", 0.44, 0.09, 0.72, (0.58, 0.0, 1.85), (0, -2.25, 0), m_brass, 24), root)

    # 3 Rotary valve keys
    for i, vx in enumerate((-0.14, 0.0, 0.14)):
        parent_to(add_beveled_box(f"Accent_RotorKey_{i}", (0.08, 0.16, 0.06), (vx, -0.06, 2.28), m_silver, 0.01, 1), root)

    parent_to(add_empty("Socket_Accessory", (0.82, 0.0, 1.68)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.25, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (1.5, 1.0, 2.9), (0.0, 0.0, 1.45)), root)
    export_glb(os.path.join(INST_OUT, "inst_french_horn.glb"))


# ===========================================================================
# 4. WOODWINDS
# ===========================================================================
def build_flute_stand():
    reset_scene()
    root = bpy.data.objects.new("inst_flute_stand", None)
    bpy.context.collection.objects.link(root)

    m_silver = make_mat("Mat_Flute_Silver", (0.88, 0.90, 0.93, 1.0), roughness=0.18, metallic=0.92)
    m_gold = make_mat("Mat_Key_Gold", (0.86, 0.72, 0.34, 1.0), roughness=0.24, metallic=0.84)
    m_wood = make_mat("Mat_Stand_Oak", (0.52, 0.34, 0.20, 1.0), roughness=0.62)

    # Display stand
    parent_to(add_beveled_box("Hardware_StandBase", (1.25, 0.62, 0.12), (0.0, 0.0, 0.06), m_wood, 0.02, 2), root)
    parent_to(add_cylinder("Hardware_Post_L", 0.05, 2.1, (-0.42, 0.0, 1.10), (0, 0, 0), m_wood, 12), root)
    parent_to(add_cylinder("Hardware_Post_R", 0.05, 2.1, ( 0.42, 0.0, 1.10), (0, 0, 0), m_wood, 12), root)

    # Concert Flute body + key cups
    play = add_cylinder("Play_Flute", 0.048, 2.15, (0.0, 0.0, 2.22), (0, math.pi / 2, 0), m_silver, 18)
    parent_to(play, root)
    parent_to(add_beveled_box("Accent_LipPlate", (0.16, 0.09, 0.04), (-0.75, 0.0, 2.27), m_gold, 0.01, 1), root)
    for i in range(8):
        kx = -0.35 + i * 0.14
        parent_to(add_cylinder(f"Accent_KeyCup_{i:02d}", 0.042, 0.035, (kx, 0.0, 2.28), (0, 0, 0), m_gold, 12), root)

    parent_to(add_empty("Socket_Accessory", (0.0, 0.0, 0.14)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.15, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (2.2, 0.8, 2.5), (0.0, 0.0, 1.25)), root)
    export_glb(os.path.join(INST_OUT, "inst_flute_stand.glb"))


def build_saxophone_stand():
    reset_scene()
    root = bpy.data.objects.new("inst_saxophone_stand", None)
    bpy.context.collection.objects.link(root)

    m_brass = make_mat("Mat_Sax_Brass", (0.88, 0.70, 0.26, 1.0), roughness=0.22, metallic=0.88)
    m_pearl = make_mat("Mat_Pearl_Keys", (0.96, 0.95, 0.90, 1.0), roughness=0.28)
    m_dark = make_mat("Mat_Mouthpiece_Ebony", (0.12, 0.12, 0.14, 1.0), roughness=0.40)
    m_stand = make_mat("Mat_Stand_Iron", (0.20, 0.21, 0.23, 1.0), roughness=0.58, metallic=0.50)

    parent_to(add_cylinder("Hardware_StandBase", 0.56, 0.10, (0.0, 0.0, 0.05), (0, 0, 0), m_stand, 18), root)
    parent_to(add_cylinder("Hardware_StandPost", 0.06, 1.35, (0.0, 0.14, 0.72), (0, 0, 0), m_stand, 12), root)

    # Saxophone vertical tube + U-bow + upturned flared bell + neck + mouthpiece
    play = add_cylinder("Play_Saxophone", 0.11, 1.75, (-0.12, 0.0, 1.95), (0, 0.10, 0), m_brass, 18)
    parent_to(play, root)
    parent_to(add_torus("Body_UBow", 0.24, 0.11, (0.10, 0.0, 1.12), (math.pi / 2, 0, 0), m_brass, 20, 12), root)
    parent_to(add_cone("Body_Bell", 0.30, 0.12, 0.92, (0.34, 0.0, 1.62), (0, -0.22, 0), m_brass, 22), root)
    parent_to(add_cylinder("Body_Neck", 0.055, 0.55, (-0.28, 0.0, 2.95), (0, 0.85, 0), m_brass, 14), root)
    parent_to(add_cylinder("Accent_Mouthpiece", 0.048, 0.26, (-0.54, 0.0, 3.12), (0, 1.15, 0), m_dark, 12), root)

    for i in range(6):
        parent_to(add_cylinder(f"Accent_Key_{i}", 0.048, 0.04, (-0.10, -0.11, 1.48 + i * 0.18), (math.pi / 2, 0, 0), m_pearl, 10), root)

    parent_to(add_empty("Socket_Accessory", (0.38, 0.0, 2.08)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.25, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (1.3, 1.0, 3.3), (0.0, 0.0, 1.65)), root)
    export_glb(os.path.join(INST_OUT, "inst_saxophone_stand.glb"))


# ===========================================================================
# 5. PERCUSSION
# ===========================================================================
def build_drum_kit():
    reset_scene()
    root = bpy.data.objects.new("inst_drum_kit", None)
    bpy.context.collection.objects.link(root)

    m_shell = make_mat("Mat_Drum_Shell_Teal", (0.24, 0.52, 0.54, 1.0), roughness=0.32, metallic=0.15)
    m_head = make_mat("Mat_Drum_Head", (0.95, 0.93, 0.88, 1.0), roughness=0.72)
    m_chrome = make_mat("Mat_Chrome", (0.85, 0.87, 0.90, 1.0), roughness=0.18, metallic=0.92)
    m_cymbal = make_mat("Mat_Cymbal_Brass", (0.88, 0.72, 0.30, 1.0), roughness=0.22, metallic=0.88)

    # Kick drum (center)
    play = add_cylinder("Play_DrumKit", 0.95, 1.35, (0.0, 0.25, 0.98), (math.pi / 2, 0, 0), m_shell, 28)
    parent_to(play, root)
    parent_to(add_cylinder("Accent_KickHead_F", 0.90, 1.40, (0.0, 0.25, 0.98), (math.pi / 2, 0, 0), m_head, 26), root)

    # Rack tom + Floor tom + Snare
    parent_to(add_cylinder("Body_RackTom", 0.44, 0.56, (-0.36, 0.05, 2.25), (0.28, 0, 0), m_shell, 20), root)
    parent_to(add_cylinder("Accent_RackTomHead", 0.42, 0.58, (-0.36, 0.05, 2.25), (0.28, 0, 0), m_head, 20), root)

    parent_to(add_cylinder("Body_FloorTom", 0.58, 1.05, (1.15, -0.35, 1.15), (0, 0, 0), m_shell, 22), root)
    parent_to(add_cylinder("Accent_FloorTomHead", 0.55, 1.08, (1.15, -0.35, 1.15), (0, 0, 0), m_head, 22), root)

    parent_to(add_cylinder("Body_Snare", 0.52, 0.36, (-1.05, -0.45, 1.82), (0, 0, 0), m_shell, 22), root)
    parent_to(add_cylinder("Accent_SnareHead", 0.49, 0.39, (-1.05, -0.45, 1.82), (0, 0, 0), m_head, 22), root)
    parent_to(add_cylinder("Hardware_SnareStand", 0.06, 1.65, (-1.05, -0.45, 0.85), (0, 0, 0), m_chrome, 10), root)

    # Hi-hat + Crash + Ride cymbals on chrome stands
    for name, cx, cy, cz, rad, tilt in [
        ("HiHat", -1.65, -0.15, 2.45, 0.46, 0.0),
        ("Crash", -1.10,  0.55, 3.25, 0.68, 0.22),
        ("Ride",   1.35,  0.48, 3.05, 0.76, 0.18),
    ]:
        parent_to(add_cylinder(f"Hardware_{name}Stand", 0.045, cz, (cx, cy, cz * 0.5), (0, 0, 0), m_chrome, 10), root)
        parent_to(add_cone(f"Accent_{name}Cymbal", rad, 0.10, 0.09, (cx, cy, cz + 0.04), (tilt, 0, 0), m_cymbal, 24), root)

    parent_to(add_empty("Socket_Accessory", (0.52, 0.25, 2.15)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.65, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (3.9, 2.6, 3.4), (0.0, 0.0, 1.7)), root)
    export_glb(os.path.join(INST_OUT, "inst_drum_kit.glb"))


def build_marimba_wood():
    reset_scene()
    root = bpy.data.objects.new("inst_marimba_wood", None)
    bpy.context.collection.objects.link(root)

    m_frame = make_mat("Mat_Marimba_Oak", (0.50, 0.32, 0.18, 1.0), roughness=0.58)
    m_bar = make_mat("Mat_Rosewood_Bar", (0.42, 0.18, 0.12, 1.0), roughness=0.40)
    m_brass = make_mat("Mat_Resonator_Brass", (0.82, 0.68, 0.34, 1.0), roughness=0.30, metallic=0.80)

    # Frame + legs
    for lx in (-2.05, 2.05):
        parent_to(add_beveled_box(f"Body_SideLeg_{lx:+.2f}", (0.18, 1.65, 2.65), (lx, 0.0, 1.325), m_frame, 0.03, 2), root)
    parent_to(add_beveled_box("Body_CrossRail", (4.25, 0.24, 0.22), (0.0, 0.0, 0.85), m_frame, 0.02, 2), root)

    # Graduated rosewood bars + brass resonator tubes
    play = add_beveled_box("Play_Marimba", (3.85, 1.45, 0.10), (0.0, 0.0, 2.68), m_frame, 0.02, 1)
    parent_to(play, root)
    for i in range(13):
        bx = -1.74 + i * 0.29
        bar_len = 1.48 - i * 0.055
        res_len = 1.35 - i * 0.075
        parent_to(add_beveled_box(f"Accent_Bar_{i:02d}", (0.22, bar_len, 0.08), (bx, 0.0, 2.78), m_bar, 0.015, 1), root)
        parent_to(add_cylinder(f"Hardware_Resonator_{i:02d}", 0.085, res_len, (bx, 0.0, 2.62 - res_len * 0.5), (0, 0, 0), m_brass, 12), root)

    parent_to(add_empty("Socket_Accessory", (2.05, -0.55, 2.72)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.5, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (4.4, 1.8, 2.9), (0.0, 0.0, 1.45)), root)
    export_glb(os.path.join(INST_OUT, "inst_marimba_wood.glb"))


# ===========================================================================
# 6. SWAPPABLE 3D INSTRUMENT ACCESSORIES (part_inst_*)
# ===========================================================================
def build_accessories():
    # 1. Sheet Music & Stand
    reset_scene()
    root = bpy.data.objects.new("part_inst_sheet_music", None)
    bpy.context.collection.objects.link(root)
    m_iron = make_mat("Mat_Stand", (0.22, 0.22, 0.24, 1.0), roughness=0.55, metallic=0.55)
    m_paper = make_mat("Mat_Paper", (0.97, 0.94, 0.86, 1.0), roughness=0.88)
    parent_to(add_beveled_box("Hardware_Desk", (1.15, 0.08, 0.85), (0.0, 0.0, 0.45), m_iron, 0.02, 1), root)
    p = add_beveled_box("Accent_SheetPage", (0.98, 0.04, 0.72), (0.0, -0.05, 0.46), m_paper, 0.01, 1)
    p.rotation_euler = (-0.22, 0, 0)
    parent_to(p, root)
    export_glb(os.path.join(PART_OUT, "part_inst_sheet_music.glb"))

    # 2. Classic Wood Metronome
    reset_scene()
    root = bpy.data.objects.new("part_inst_metronome", None)
    bpy.context.collection.objects.link(root)
    m_wood = make_mat("Mat_Metronome_Wood", (0.50, 0.28, 0.16, 1.0), roughness=0.52)
    m_brass = make_mat("Mat_Brass", (0.84, 0.70, 0.34, 1.0), roughness=0.28, metallic=0.80)
    parent_to(add_cone("Body_Metronome", 0.26, 0.10, 0.68, (0.0, 0.0, 0.34), (0, 0, 0), m_wood, 4), root)
    parent_to(add_cylinder("Hardware_Pendulum", 0.015, 0.48, (0.0, -0.14, 0.34), (0, 0.26, 0), m_brass, 8), root)
    export_glb(os.path.join(PART_OUT, "part_inst_metronome.glb"))

    # 3. Brass Bell Mute (also alters brass synth filter when equipped!)
    reset_scene()
    root = bpy.data.objects.new("part_inst_brass_mute", None)
    bpy.context.collection.objects.link(root)
    m_copper = make_mat("Mat_Mute_Copper", (0.82, 0.46, 0.32, 1.0), roughness=0.28, metallic=0.82)
    parent_to(add_cone("Hardware_MuteCone", 0.22, 0.07, 0.42, (0.0, 0.0, 0.0), (0, -math.pi / 2, 0), m_copper, 18), root)
    export_glb(os.path.join(PART_OUT, "part_inst_brass_mute.glb"))

    # 4. Vintage Tweed Mini Amp (adds warm guitar overdrive/reverb!)
    reset_scene()
    root = bpy.data.objects.new("part_inst_amp_vintage", None)
    bpy.context.collection.objects.link(root)
    m_tweed = make_mat("Mat_Tweed", (0.76, 0.62, 0.38, 1.0), roughness=0.82)
    m_grill = make_mat("Mat_Grill", (0.32, 0.24, 0.18, 1.0), roughness=0.88)
    m_brass = make_mat("Mat_Knobs", (0.84, 0.70, 0.34, 1.0), roughness=0.30, metallic=0.75)
    parent_to(add_beveled_box("Body_AmpCabinet", (1.25, 0.75, 1.25), (0.0, 0.0, 0.625), m_tweed, 0.05, 2), root)
    parent_to(add_beveled_box("Accent_AmpGrill", (1.05, 0.06, 0.92), (0.0, -0.37, 0.58), m_grill, 0.02, 1), root)
    for kx in (-0.30, 0.0, 0.30):
        parent_to(add_cylinder(f"Hardware_Knob_{kx:+.2f}", 0.05, 0.08, (kx, -0.15, 1.28), (0, 0, 0), m_brass, 10), root)
    export_glb(os.path.join(PART_OUT, "part_inst_amp_vintage.glb"))

    # 5. Cozy Brass Candelabra
    reset_scene()
    root = bpy.data.objects.new("part_inst_candelabra", None)
    bpy.context.collection.objects.link(root)
    m_brass = make_mat("Mat_Brass", (0.84, 0.70, 0.34, 1.0), roughness=0.28, metallic=0.82)
    m_wax = make_mat("Mat_Wax", (0.97, 0.95, 0.88, 1.0), roughness=0.72)
    m_flame = make_mat("Mat_Flame", (1.0, 0.78, 0.32, 1.0), roughness=0.2, emission=(1.0, 0.72, 0.22, 1.0), emission_strength=3.5)
    parent_to(add_cylinder("Hardware_CandleBase", 0.22, 0.08, (0, 0, 0.04), (0, 0, 0), m_brass, 16), root)
    parent_to(add_cylinder("Hardware_CandleStem", 0.04, 0.58, (0, 0, 0.33), (0, 0, 0), m_brass, 12), root)
    parent_to(add_beveled_box("Hardware_CandleBar", (0.72, 0.05, 0.05), (0, 0, 0.54), m_brass, 0.01, 1), root)
    for cx, cz in [(-0.32, 0.68), (0.0, 0.76), (0.32, 0.68)]:
        parent_to(add_cylinder(f"Accent_Candle_{cx:+.2f}", 0.045, 0.32, (cx, 0, cz), (0, 0, 0), m_wax, 10), root)
        parent_to(add_sphere(f"Accent_Flame_{cx:+.2f}", 0.045, (cx, 0, cz + 0.20), (0.7, 0.7, 1.5), m_flame, 10), root)
    export_glb(os.path.join(PART_OUT, "part_inst_candelabra.glb"))

    # 6. Botanical Floral Garland
    reset_scene()
    root = bpy.data.objects.new("part_inst_flower_garland", None)
    bpy.context.collection.objects.link(root)
    m_leaf = make_mat("Mat_Leaf", (0.34, 0.58, 0.36, 1.0), roughness=0.78)
    m_petal = make_mat("Mat_Blossom", (0.94, 0.66, 0.72, 1.0), roughness=0.72)
    for i in range(7):
        gx = -0.48 + i * 0.16
        gz = 0.14 - abs(gx) * 0.18
        parent_to(add_sphere(f"Accent_Leaf_{i}", 0.11, (gx, 0.0, gz), (1.2, 0.8, 0.7), m_leaf, 10), root)
        if i % 2 == 1:
            parent_to(add_sphere(f"Accent_Flower_{i}", 0.09, (gx, -0.06, gz + 0.06), (1.0, 1.0, 0.8), m_petal, 10), root)
    export_glb(os.path.join(PART_OUT, "part_inst_flower_garland.glb"))

    # 7. Percussion Cowbell
    reset_scene()
    root = bpy.data.objects.new("part_inst_cowbell", None)
    bpy.context.collection.objects.link(root)
    m_steel = make_mat("Mat_Cowbell_Steel", (0.28, 0.30, 0.34, 1.0), roughness=0.35, metallic=0.80)
    parent_to(add_cone("Hardware_Cowbell", 0.18, 0.08, 0.42, (0.0, 0.0, 0.18), (0.35, 0, 0), m_steel, 4), root)
    export_glb(os.path.join(PART_OUT, "part_inst_cowbell.glb"))

    # 8. Tufted Velvet Music Stool
    reset_scene()
    root = bpy.data.objects.new("part_inst_music_stool", None)
    bpy.context.collection.objects.link(root)
    m_wood = make_mat("Mat_Stool_Wood", (0.44, 0.28, 0.18, 1.0), roughness=0.58)
    m_velvet = make_mat("Mat_Velvet_Sage", (0.46, 0.62, 0.50, 1.0), roughness=0.86)
    parent_to(add_cylinder("Body_StoolBase", 0.52, 0.10, (0.0, 0.0, 0.05), (0, 0, 0), m_wood, 18), root)
    parent_to(add_cylinder("Body_StoolPost", 0.10, 1.25, (0.0, 0.0, 0.72), (0, 0, 0), m_wood, 14), root)
    parent_to(add_cylinder("Accent_StoolCushion", 0.56, 0.24, (0.0, 0.0, 1.44), (0, 0, 0), m_velvet, 20), root)
    export_glb(os.path.join(PART_OUT, "part_inst_music_stool.glb"))


def main():
    build_piano_grand()
    build_piano_upright()
    build_guitar_acoustic()
    build_violin_stand()
    build_harp_celtic()
    build_trumpet_stand()
    build_french_horn()
    build_flute_stand()
    build_saxophone_stand()
    build_drum_kit()
    build_marimba_wood()
    build_accessories()
    print("[phase10_instruments] Built 11 instruments + 8 swappable accessories.")


if __name__ == "__main__":
    main()
