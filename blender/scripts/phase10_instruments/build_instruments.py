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
from hb_guitar_shapes import (
    add_extruded_guitar_body,
    add_fretboard_details,
    add_tuner_assembly,
    add_guitar_segment_string,
    PROFILE_DREADNOUGHT,
    _catmull_rom_closed,
)
import bmesh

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
# 1. PIANOS / KEYS — Individual beveled white keys w/ dark key-gap lines, felt rail, harp & trim!
# ===========================================================================
def _extrude_piano_rim(name, pts_xy, z_bot, height, mat, bevel_w=0.04, bevel_segs=3, subs=6):
    """Extrude a smooth Steinway S-curve 2D (X, Y) grand piano silhouette vertically from z_bot..z_bot+height."""
    pts = _catmull_rom_closed(pts_xy, subs=subs)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()
    bot_v = [bm.verts.new((x, y, z_bot)) for (x, y) in pts]
    top_v = [bm.verts.new((x, y, z_bot + height)) for (x, y) in pts]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot_v[i], bot_v[j], top_v[j], top_v[i]))
    bm.faces.new(list(reversed(bot_v)))
    bm.faces.new(top_v)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    if bevel_w > 0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = min(bevel_w, height * 0.35)
        bev.segments = bevel_segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(38)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier="Bevel")
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    return obj


# Authentic Steinway-style Concert Grand S-curve outline in (X, Y) — front keyboard at Y=-1.80, tail at +Y
STEINWAY_RIM_XY = [
    (-2.30, -1.78), (2.30, -1.78), (2.30, -0.78), (1.88, -0.18),
    (1.22, 0.38), (0.78, 1.08), (0.48, 1.88), (0.04, 2.52),
    (-0.68, 2.66), (-1.42, 2.48), (-2.04, 1.98), (-2.30, 1.18),
]


def _add_detailed_piano_keyboard(root, center_y, z_top, total_w, m_white, m_black, m_felt, m_body, m_brass, n_white=36, include_cheeks=True):
    """Build 36 individual beveled ivory white keys with crisp dark hairline gaps between EVERY key,
    25 contoured ebony black keys, crimson felt keyslip strip, cheek blocks & brass nameboard plate."""
    play = add_beveled_box("Play_Keys", (total_w, 0.62, 0.055), (0.0, center_y, z_top - 0.025), m_black, 0.008, 1)
    parent_to(play, root)

    pitch = total_w / n_white
    key_w = pitch * 0.86  # ultra-crisp 14% dark line between every single white key!
    start_x = -total_w * 0.5 + pitch * 0.5
    for i in range(n_white):
        kx = start_x + i * pitch
        wk = add_beveled_box(f"Accent_WhiteKey_{i:02d}", (key_w, 0.60, 0.075), (kx, center_y - 0.01, z_top + 0.014), m_white, 0.006, 2)
        parent_to(wk, root)
        if i < n_white - 1 and (i % 7) not in (2, 6):
            bx = kx + pitch * 0.5
            bk = add_beveled_box(f"Accent_BlackKey_{i:02d}", (pitch * 0.56, 0.36, 0.088), (bx, center_y + 0.12, z_top + 0.080), m_black, 0.006, 2)
            parent_to(bk, root)

    # Crimson felt rail behind keys
    parent_to(add_beveled_box("Accent_KeyFeltRail", (total_w + 0.04, 0.05, 0.048), (0.0, center_y + 0.305, z_top + 0.072), m_felt, 0.008, 2), root)
    if include_cheeks:
        for side, sgn in (("L", -1), ("R", 1)):
            parent_to(add_beveled_box(f"Body_KeyCheek_{side}", (0.20, 0.86, 0.24), (sgn * (total_w * 0.5 + 0.11), center_y + 0.06, z_top + 0.05), m_body, 0.025, 3), root)
        parent_to(add_beveled_box("Hardware_PianoLogoPlate", (0.72, 0.02, 0.08), (0.0, center_y + 0.36, z_top + 0.26), m_brass, 0.005, 2), root)


def build_piano_grand():
    reset_scene()
    root = bpy.data.objects.new("inst_piano_grand", None)
    bpy.context.collection.objects.link(root)

    m_body = make_mat("Mat_Piano_Lacquer", (0.08, 0.08, 0.10, 1.0), roughness=0.14, metallic=0.06)
    m_brass = make_mat("Mat_Brass", (0.86, 0.70, 0.32, 1.0), roughness=0.24, metallic=0.86)
    m_white = make_mat("Mat_Ivory", (0.97, 0.96, 0.92, 1.0), roughness=0.26)
    m_black = make_mat("Mat_Ebony", (0.07, 0.07, 0.08, 1.0), roughness=0.30)
    m_felt = make_mat("Mat_Felt_Crimson", (0.68, 0.12, 0.14, 1.0), roughness=0.92)
    m_spruce = make_mat("Mat_Soundboard_Spruce", (0.80, 0.64, 0.38, 1.0), roughness=0.46)
    m_copper = make_mat("Mat_BassStrings_Copper", (0.78, 0.48, 0.28, 1.0), roughness=0.28, metallic=0.86)

    # 3 turned fluted baluster legs (stacked lathe collars matching Steinway_Vienna_002.jpeg!)
    for idx, (lx, ly) in enumerate([(-1.92, -1.35), (1.92, -1.35), (-0.72, 1.98)], start=1):
        parent_to(add_beveled_box(f"Body_LegCap_0{idx}", (0.38, 0.38, 0.24), (lx, ly, 2.08), m_body, 0.04, 2), root)
        parent_to(add_cylinder(f"Body_LegUpper_0{idx}", 0.17, 0.36, (lx, ly, 1.80), (0, 0, 0), m_body, 18), root)
        parent_to(add_cylinder(f"Hardware_LegCollarT_0{idx}", 0.185, 0.06, (lx, ly, 1.62), (0, 0, 0), m_brass, 18), root)
        parent_to(add_cone(f"Body_LegShaft_0{idx}", 0.115, 0.165, 1.24, (lx, ly, 1.00), (0, 0, 0), m_body, 18), root)
        parent_to(add_cylinder(f"Hardware_LegCollarB_0{idx}", 0.135, 0.09, (lx, ly, 0.36), (0, 0, 0), m_brass, 18), root)
        parent_to(add_cylinder(f"Body_LegFoot_0{idx}", 0.145, 0.16, (lx, ly, 0.22), (0, 0, 0), m_body, 18), root)
        parent_to(add_cylinder(f"Hardware_Caster_0{idx}", 0.09, 0.11, (lx, ly, 0.06), (0, 0, 0), m_brass, 14), root)

    # True Steinway S-Curve Extruded Rim + Lower Molding Lip
    parent_to(_extrude_piano_rim("Body_GrandRim", STEINWAY_RIM_XY, z_bot=2.20, height=0.98, mat=m_body, bevel_w=0.045, bevel_segs=3), root)
    rim_lip_xy = [(x * 1.015, y * 1.01) for (x, y) in STEINWAY_RIM_XY]
    parent_to(_extrude_piano_rim("Body_GrandRimLip", rim_lip_xy, z_bot=2.16, height=0.09, mat=m_body, bevel_w=0.02, bevel_segs=2), root)

    # Interior spruce soundboard, cast-iron gold harp plate + cross bracing ribs + crimson hitch-pin felt + brass & copper strings
    # All seated strictly inside the rim (top Z <= 3.13) so NOTHING clips through the closed lid (Z=3.18) or S-curve bentside!
    inner_xy = [(x * 0.85, y * 0.85 + 0.04) for (x, y) in STEINWAY_RIM_XY]
    parent_to(_extrude_piano_rim("Accent_Soundboard", inner_xy, z_bot=2.94, height=0.07, mat=m_spruce, bevel_w=0.008, bevel_segs=1), root)
    harp_xy = [(x * 0.78, y * 0.78 + 0.06) for (x, y) in STEINWAY_RIM_XY]
    parent_to(_extrude_piano_rim("Hardware_HarpPlate", harp_xy, z_bot=3.00, height=0.045, mat=m_brass, bevel_w=0.01, bevel_segs=2), root)
    for ri, rx in enumerate((-1.15, -0.35, 0.35), 1):
        rib = add_beveled_box(f"Hardware_HarpRib_0{ri}", (0.10, 2.25 - ri * 0.35, 0.07), (rx, 0.25 - ri * 0.14, 3.075), m_brass, 0.015, 2)
        rib.rotation_euler = (0, 0, math.radians(-10 if ri == 1 else -4))
        parent_to(rib, root)
    # Crimson felt damper/hitch-pin strips (tucked neatly inside the rim)
    parent_to(add_beveled_box("Accent_FeltDamperStrip", (3.45, 0.12, 0.045), (-0.12, -0.82, 3.08), m_felt, 0.01, 2), root)
    parent_to(add_beveled_box("Accent_FeltHitchStrip", (1.95, 0.11, 0.04), (-0.62, 1.38, 3.08), m_felt, 0.01, 2), root)
    # Treble brass + overstrung bass copper strings (strictly contained inside S-curve rim)
    for si in range(16):
        sx = -1.55 + si * 0.175
        slen = 2.55 - si * 0.10
        mat_s = m_copper if si < 5 else m_brass
        rot_z = math.radians(-16 if si < 5 else -4)
        st = add_cylinder(f"Hardware_PianoString_{si:02d}", 0.0085, slen, (sx, -0.18 + slen * 0.12, 3.10), (math.radians(90), 0, rot_z), mat_s, 6)
        parent_to(st, root)

    # Folding fallboard + ornate filigree open-work music desk (resting flush on top of the lid!)
    parent_to(add_beveled_box("Body_Fallboard", (4.36, 0.18, 0.42), (0.0, -1.68, 2.86), m_body, 0.03, 3), root)
    desk_piv = add_empty("Desk_Group", (0.0, -1.30, 3.28), rot_euler=(math.radians(-18), 0, 0))
    parent_to(desk_piv, root)
    for ox, oy, oz, sx, sy, sz in (
        (0.0, 0.0, 0.68, 2.68, 0.045, 0.07),   # top scroll rail
        (0.0, 0.0, 0.02, 2.72, 0.14, 0.055),   # bottom ledge
        (-1.30, 0.0, 0.35, 0.07, 0.045, 0.66), # left stile
        (1.30, 0.0, 0.35, 0.07, 0.045, 0.66),  # right stile
        (0.0, 0.0, 0.35, 0.18, 0.045, 0.62),   # center lyre medallion
    ):
        part = add_beveled_box("Body_MusicDeskPart", (sx, sy, sz), (ox, oy, oz), m_body, 0.014, 2)
        part.parent = desk_piv
    for fi in range(8):
        fx = -1.04 + fi * 0.296
        if abs(fx) < 0.16:
            continue
        bar = add_beveled_box(f"Accent_DeskFiligree_0{fi}", (0.036, 0.035, 0.60), (fx, 0.0, 0.35), m_brass, 0.008, 2)
        bar.parent = desk_piv

    # Matching S-Curve Hinged Grand Lid + tucked interior prop stick (zero poke-through when closed!)
    lid = _extrude_piano_rim("Piano_Lid", STEINWAY_RIM_XY, z_bot=3.18, height=0.10, mat=m_body, bevel_w=0.025, bevel_segs=3)
    set_origin_to_point(lid, (-2.26, 0.15, 3.22))
    parent_to(lid, root)
    prop = add_cylinder("Hardware_Lid_Prop", 0.028, 0.95, (1.12, -0.32, 3.12), (0, math.radians(-86), 0), m_body, 12)
    parent_to(prop, lid)
    prop_tip = add_cylinder("Hardware_LidPropTip", 0.034, 0.08, (0.64, -0.32, 3.12), (0, math.radians(-86), 0), m_brass, 12)
    parent_to(prop_tip, lid)

    # Keyboard bed + 36 crisp individual white keys & 25 black keys
    parent_to(add_beveled_box("Body_Keybed", (4.58, 0.98, 0.22), (0.0, -2.02, 2.38), m_body, 0.03, 3), root)
    _add_detailed_piano_keyboard(root, center_y=-2.08, z_top=2.53, total_w=4.12, m_white=m_white, m_black=m_black, m_felt=m_felt, m_body=m_body, m_brass=m_brass, n_white=36)

    # Sculpted Open Pedal Lyre (twin turned posts, diagonal rear braces, pedal box & 3 brass pedals)
    parent_to(add_beveled_box("Body_LyreBase", (0.94, 0.34, 0.28), (0.0, -1.36, 0.34), m_body, 0.03, 2), root)
    parent_to(add_beveled_box("Hardware_LyrePlate", (0.76, 0.04, 0.18), (0.0, -1.53, 0.34), m_brass, 0.008, 2), root)
    for lx in (-0.30, 0.30):
        parent_to(add_cylinder(f"Body_LyrePost_{lx:+.2f}", 0.068, 1.85, (lx, -1.36, 1.32), (0, 0, 0), m_body, 14), root)
        brace = add_cylinder(f"Hardware_LyreBrace_{lx:+.2f}", 0.020, 1.98, (lx, -0.82, 1.28), (math.radians(-30), 0, 0), m_body, 10)
        parent_to(brace, root)
    for px in (-0.22, 0.0, 0.22):
        parent_to(add_cylinder(f"Hardware_PedalRod_{px:+.2f}", 0.015, 1.75, (px, -1.36, 1.32), (0, 0, 0), m_brass, 8), root)
        parent_to(add_beveled_box(f"Hardware_Pedal_{px:+.2f}", (0.085, 0.36, 0.055), (px, -1.58, 0.28), m_brass, 0.012, 2), root)

    parent_to(add_empty("Socket_Accessory", (1.2, -1.1, 3.28)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -3.1, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (4.8, 4.8, 3.4), (0.0, 0.2, 1.7)), root)
    export_glb(os.path.join(INST_OUT, "inst_piano_grand.glb"))


def build_piano_upright():
    reset_scene()
    root = bpy.data.objects.new("inst_piano_upright", None)
    bpy.context.collection.objects.link(root)

    m_wood = make_mat("Mat_Walnut_Piano", (0.42, 0.23, 0.13, 1.0), roughness=0.34)
    m_wood_trim = make_mat("Mat_Walnut_Trim", (0.30, 0.16, 0.09, 1.0), roughness=0.40)
    m_brass = make_mat("Mat_Brass", (0.86, 0.70, 0.32, 1.0), roughness=0.24, metallic=0.86)
    m_white = make_mat("Mat_Ivory", (0.97, 0.96, 0.92, 1.0), roughness=0.26)
    m_black = make_mat("Mat_Ebony", (0.07, 0.07, 0.08, 1.0), roughness=0.30)
    m_felt = make_mat("Mat_Felt_Crimson", (0.68, 0.12, 0.14, 1.0), roughness=0.92)

    # Warm satin walnut upright cabinet inspired by images.jpeg (beveled pilasters, crown lid, kickboard & toe blocks)
    parent_to(add_beveled_box("Body_Cabinet", (4.6, 1.35, 3.95), (0.0, 0.15, 1.975), m_wood, 0.04, 3), root)
    parent_to(add_beveled_box("Body_Top_Cap", (4.82, 1.56, 0.16), (0.0, 0.12, 4.02), m_wood_trim, 0.04, 3), root)
    parent_to(add_beveled_box("Body_BasePlinth", (4.72, 1.46, 0.18), (0.0, 0.12, 0.09), m_wood_trim, 0.03, 2), root)
    for side, px in (("L", -2.22), ("R", 2.22)):
        parent_to(add_beveled_box(f"Accent_SidePilaster_{side}", (0.20, 0.16, 3.70), (px, -0.52, 2.04), m_wood_trim, 0.03, 3), root)
    for pi, px in enumerate((-1.32, 0.0, 1.32), 1):
        parent_to(add_beveled_box(f"Accent_UpperPanel_0{pi}", (1.16, 0.055, 0.92), (px, -0.53, 3.40), m_wood_trim, 0.02, 2), root)
    # Recessed horizontal fallboard strip + twin brass music-desk hinge brackets
    parent_to(add_beveled_box("Body_FallboardLip", (4.26, 0.12, 0.42), (0.0, -0.56, 2.74), m_wood, 0.03, 3), root)
    parent_to(add_beveled_box("Hardware_MusicRackRail", (2.40, 0.10, 0.045), (0.0, -0.62, 2.86), m_brass, 0.012, 2), root)
    for bx in (-0.82, 0.82):
        parent_to(add_beveled_box(f"Hardware_DeskBracket_{bx:+.2f}", (0.14, 0.06, 0.10), (bx, -0.64, 2.86), m_brass, 0.012, 2), root)
    parent_to(add_beveled_box("Accent_LowerPanel", (3.82, 0.055, 1.56), (0.0, -0.53, 1.24), m_wood_trim, 0.02, 2), root)
    parent_to(add_beveled_box("Hardware_PedalPlate", (1.15, 0.04, 0.30), (0.0, -0.54, 0.24), m_brass, 0.01, 2), root)

    # Keybed + tapered front console legs w/ brass ferrules
    parent_to(add_beveled_box("Body_Keybed", (4.62, 0.98, 0.24), (0.0, -0.82, 2.38), m_wood, 0.03, 3), root)
    for side, lx in (("L", -2.05), ("R", 2.05)):
        parent_to(add_cone(f"Body_Leg_{side}", 0.095, 0.145, 2.20, (lx, -1.12, 1.16), (0, 0, 0), m_wood, 14), root)
        parent_to(add_cylinder(f"Hardware_LegFoot_{side}", 0.105, 0.14, (lx, -1.12, 0.07), (0, 0, 0), m_brass, 14), root)

    # 36 individual crisp white keys w/ dark hairline gaps + 25 black keys + crimson felt rail
    _add_detailed_piano_keyboard(root, center_y=-0.92, z_top=2.54, total_w=4.14, m_white=m_white, m_black=m_black, m_felt=m_felt, m_body=m_wood, m_brass=m_brass, n_white=36)

    for px in (-0.24, 0.0, 0.24):
        parent_to(add_beveled_box(f"Hardware_Pedal_{px:+.2f}", (0.09, 0.32, 0.055), (px, -0.66, 0.22), m_brass, 0.012, 2), root)

    parent_to(add_empty("Socket_Accessory", (0.0, 0.12, 4.10)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.9, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (4.7, 2.1, 4.1), (0.0, -0.1, 2.05)), root)
    export_glb(os.path.join(INST_OUT, "inst_piano_upright.glb"))


def build_piano_digital():
    """Sleek portable Digital Stage Piano on an X-brace stand w/ blue backlit LCD,
    ribbed speaker grilles, wire music rack & floor sustain pedal (matches desktop photos!)."""
    reset_scene()
    root = bpy.data.objects.new("inst_piano_digital", None)
    bpy.context.collection.objects.link(root)

    m_body = make_mat("Mat_Synth_Black", (0.11, 0.12, 0.14, 1.0), roughness=0.44, metallic=0.14)
    m_metal = make_mat("Mat_Stand_Steel", (0.16, 0.17, 0.19, 1.0), roughness=0.48, metallic=0.68)
    m_lcd = make_mat("Accent_LCD_Blue", (0.18, 0.56, 0.96, 1.0), roughness=0.16, emission=(0.16, 0.52, 0.95, 1.0), emission_strength=2.2)
    m_white = make_mat("Mat_Key_White", (0.97, 0.96, 0.93, 1.0), roughness=0.26)
    m_black = make_mat("Mat_Key_Black", (0.08, 0.08, 0.09, 1.0), roughness=0.32)
    m_felt = make_mat("Mat_Felt_Red", (0.68, 0.14, 0.14, 1.0), roughness=0.88)
    m_brass = make_mat("Mat_Accent_Silver", (0.78, 0.80, 0.84, 1.0), roughness=0.24, metallic=0.86)

    # Folding X-brace tubular steel stand + rubber feet + center clutch disc (exact flush join to Z=0.06..2.28!)
    for side, sgn in (("L", -1), ("R", 1)):
        sx = sgn * 1.32
        bar_a = add_cylinder(f"Hardware_XBarA_{side}", 0.055, 2.74, (sx, 0.0, 1.17), (math.radians(34), 0, 0), m_metal, 14)
        bar_b = add_cylinder(f"Hardware_XBarB_{side}", 0.055, 2.74, (sx, 0.0, 1.17), (math.radians(-34), 0, 0), m_metal, 14)
        top_arm = add_cylinder(f"Hardware_TopArm_{side}", 0.05, 1.58, (sx, 0.0, 2.29), (math.radians(90), 0, 0), m_metal, 14)
        bot_arm = add_cylinder(f"Hardware_BotFoot_{side}", 0.055, 1.66, (sx, 0.0, 0.055), (math.radians(90), 0, 0), m_metal, 14)
        clutch = add_cylinder(f"Hardware_XClutch_{side}", 0.11, 0.09, (sx, 0.0, 1.17), (0, math.radians(90), 0), m_metal, 16)
        for o in (bar_a, bar_b, top_arm, bot_arm, clutch):
            parent_to(o, root)
    parent_to(add_cylinder("Hardware_XCrossbar", 0.048, 2.64, (0.0, 0.0, 1.17), (0, math.radians(90), 0), m_metal, 14), root)

    # Floor sustain pedal tucked cleanly under the stand
    parent_to(add_beveled_box("Hardware_SustainPedal", (0.28, 0.42, 0.09), (0.0, -0.58, 0.05), m_body, 0.02, 2), root)
    parent_to(add_beveled_box("Hardware_SustainTab", (0.22, 0.18, 0.03), (0.0, -0.72, 0.11), m_brass, 0.008, 2), root)

    # Sleek Digital Stage Piano chassis (inspired by Roland GO:PIANO & Yamaha P-45)
    parent_to(add_beveled_box("Body_KeyboardDeck", (4.55, 1.12, 0.24), (0.0, -0.02, 2.42), m_body, 0.035, 3), root)
    parent_to(add_beveled_box("Body_BackPanel", (4.55, 0.42, 0.14), (0.0, 0.34, 2.58), m_body, 0.025, 3), root)
    # Ribbed top speaker grille vents on left & right shoulders
    for side, sx in (("L", -1.68), ("R", 1.68)):
        for ri in range(4):
            parent_to(add_beveled_box(f"Accent_SpeakerRib_{side}_{ri}", (0.86, 0.03, 0.03), (sx, 0.22 + ri * 0.075, 2.65), m_metal, 0.008, 2), root)
    # Centered backlit blue LCD display + flanking control button pads
    parent_to(add_beveled_box("Accent_LCDFrame", (0.64, 0.24, 0.04), (0.0, 0.26, 2.64), m_metal, 0.01, 2), root)
    parent_to(add_beveled_box("Lamp_LCD_Display", (0.54, 0.17, 0.035), (0.0, 0.26, 2.655), m_lcd, 0.006, 2), root)
    for bi in range(4):
        parent_to(add_beveled_box(f"Hardware_BtnL_{bi}", (0.07, 0.07, 0.025), (-0.48 - bi * 0.13, 0.26, 2.65), m_brass, 0.006, 1), root)
        parent_to(add_beveled_box(f"Hardware_BtnR_{bi}", (0.07, 0.07, 0.025), (0.48 + bi * 0.13, 0.26, 2.65), m_brass, 0.006, 1), root)
    # Angled open-wire music rest rack behind the LCD
    rack = add_empty("Music_Rack", (0.0, 0.46, 2.66), rot_euler=(math.radians(-18), 0, 0))
    parent_to(rack, root)
    for rx, ry, rz, sx, sy, sz in (
        (0.0, 0.0, 0.72, 1.85, 0.03, 0.035),
        (0.0, 0.0, 0.05, 1.85, 0.08, 0.035),
        (-0.88, 0.0, 0.38, 0.035, 0.03, 0.68),
        (0.88, 0.0, 0.38, 0.035, 0.03, 0.68),
        (-0.32, 0.0, 0.38, 0.025, 0.025, 0.66),
        (0.32, 0.0, 0.38, 0.025, 0.025, 0.66),
    ):
        rp = add_beveled_box("Hardware_MusicRackBar", (sx, sy, sz), (rx, ry, rz), m_metal, 0.008, 2)
        rp.parent = rack

    # 36 crisp individual white keys w/ dark hairline gaps + 25 black keys + red felt strip
    _add_detailed_piano_keyboard(root, center_y=-0.26, z_top=2.55, total_w=4.22, m_white=m_white, m_black=m_black, m_felt=m_felt, m_body=m_body, m_brass=m_brass, n_white=36, include_cheeks=False)

    parent_to(add_empty("Socket_Accessory", (0.0, 0.48, 2.74)), root)
    parent_to(add_empty("Socket_StandUse_01", (0.0, -1.6, 0.0)), root)
    parent_to(add_collider_box("Collider_Box_01", (4.6, 1.7, 3.4), (0.0, 0.0, 1.7)), root)
    export_glb(os.path.join(INST_OUT, "inst_piano_digital.glb"))


# ===========================================================================
# 2. STRINGS — Sculpted luthier acoustic guitar (with bone nut, frets & converging strings!)
# ===========================================================================
def build_guitar_acoustic():
    reset_scene()
    root = bpy.data.objects.new("inst_guitar_acoustic", None)
    bpy.context.collection.objects.link(root)

    m_spruce = make_mat("Mat_Guitar_Spruce", (0.82, 0.62, 0.36, 1.0), roughness=0.40)
    m_neck = make_mat("Mat_Guitar_Neck", (0.36, 0.20, 0.12, 1.0), roughness=0.50)
    m_rose = make_mat("Mat_Guitar_Rosewood", (0.24, 0.14, 0.09, 1.0), roughness=0.52)
    m_dark = make_mat("Mat_Soundhole", (0.05, 0.04, 0.03, 1.0), roughness=0.94)
    m_tort = make_mat("Mat_Tortoise", (0.38, 0.14, 0.08, 1.0), roughness=0.36)
    m_bone = make_mat("Mat_Bone", (0.95, 0.92, 0.84, 1.0), roughness=0.35)
    m_stand = make_mat("Mat_Stand_Iron", (0.18, 0.19, 0.21, 1.0), roughness=0.52, metallic=0.60)
    m_brass = make_mat("Mat_Strings_Gold", (0.86, 0.74, 0.42, 1.0), roughness=0.26, metallic=0.86)
    m_chrome = make_mat("Mat_Chrome", (0.82, 0.84, 0.88, 1.0), roughness=0.20, metallic=0.90)

    # A-frame guitar stand
    parent_to(add_cylinder("Hardware_Stand_L", 0.038, 1.5, (-0.38, 0.12, 0.72), (0.22, 0.18, 0), m_stand, 12), root)
    parent_to(add_cylinder("Hardware_Stand_R", 0.038, 1.5, ( 0.38, 0.12, 0.72), (0.22, -0.18, 0), m_stand, 12), root)
    parent_to(add_beveled_box("Hardware_Stand_Base", (0.95, 0.75, 0.06), (0.0, 0.0, 0.04), m_stand, 0.015, 2), root)

    # Tiltable guitar pivot sitting cleanly on the stand cradle (narrow realistic 0.25 ft acoustic body!)
    gpiv = add_empty("Guitar_BodyPivot", (0.0, -0.04, 0.42), rot_euler=(-0.15, 0, 0))
    parent_to(gpiv, root)

    body = add_extruded_guitar_body("Body_AcousticContour", PROFILE_DREADNOUGHT, thickness=0.25, bevel_w=0.024, bevel_segs=3, mat=m_spruce)
    rosette = add_cylinder("Accent_Rosette", 0.225, 0.008, (0, -0.128, 1.02), (math.pi / 2, 0, 0), m_tort, 32)
    hole = add_cylinder("Accent_Soundhole", 0.19, 0.014, (0, -0.130, 1.02), (math.pi / 2, 0, 0), m_dark, 32)
    pg = add_beveled_box("Accent_Pickguard", (0.24, 0.010, 0.38), (0.28, -0.130, 0.88), m_tort, 0.005, 2)
    bridge = add_beveled_box("Accent_Bridge", (0.38, 0.024, 0.10), (0, -0.136, 0.54), m_rose, 0.006, 2)
    saddle = add_beveled_box("Hardware_BoneSaddle", (0.20, 0.018, 0.014), (0, -0.150, 0.555), m_bone, 0.003, 1)
    for pi in range(6):
        pin = add_cylinder(f"Hardware_Pin_0{pi+1}", 0.0075, 0.018, (-0.075 + pi * 0.03, -0.150, 0.525), (math.pi / 2, 0, 0), m_bone, 10)
        pin.parent = gpiv

    # Slim neck + fretboard + Bone Nut + 18 frets + inlays + angled headstock + 3x3 tuners
    neck_z0 = 1.48
    fb_len = 1.44
    play = add_beveled_box("Play_Guitar", (0.165, 0.068, fb_len), (0, -0.088, neck_z0 + fb_len * 0.5), m_neck, 0.024, 3)
    fb = add_beveled_box("Accent_Fretboard", (0.172, 0.018, fb_len), (0, -0.126, neck_z0 + fb_len * 0.5), m_rose, 0.005, 2)
    head = add_beveled_box("Body_Headstock", (0.26, 0.044, 0.44), (0, -0.070, neck_z0 + fb_len + 0.20), m_neck, 0.016, 3)
    head.rotation_euler = (math.radians(-12), 0, 0)
    for o in (body, rosette, hole, pg, bridge, saddle, play, fb, head):
        o.parent = gpiv

    # Fretboard details (nut, frets, inlays) & 3x3 tuning machines attached to a neck-origin empty
    neck_root = add_empty("Guitar_NeckOrigin", (0, -0.070, neck_z0))
    neck_root.parent = gpiv
    add_fretboard_details(neck_root, fb_len, 0.17, 0.138, y_face=-0.064, mat_fret=m_chrome, mat_inlay=m_bone, mat_nut=m_bone)
    tuner_posts = []
    for i in range(3):
        zp = fb_len + 0.09 + i * 0.105
        yp = -0.024 + (zp - fb_len) * math.sin(math.radians(12))
        add_tuner_assembly(neck_root, f"L{i+1}", (-0.082, yp, zp), key_dir_x=-1, mat_hw=m_chrome)
        add_tuner_assembly(neck_root, f"R{i+1}", (0.082, yp, zp), key_dir_x=1, mat_hw=m_chrome)
        tuner_posts.append((-0.082, -0.070 + yp - 0.028, neck_z0 + zp))
    for i in range(3):
        zp = fb_len + 0.09 + (2 - i) * 0.105
        yp = -0.024 + (zp - fb_len) * math.sin(math.radians(12))
        tuner_posts.append((0.082, -0.070 + yp - 0.028, neck_z0 + zp))

    # 6 tapered strings: Bridge Saddle -> Bone Nut -> Each Headstock Tuning Post!
    nut_z_world = neck_z0 + fb_len - 0.005
    for i in range(6):
        frac = i / 5.0
        bx = -0.082 + frac * 0.164
        nx = -0.056 + frac * 0.112
        r = 0.0042 + (5 - i) * 0.0008
        p_bridge = (bx, -0.158, 0.555)
        p_nut = (nx, -0.146, nut_z_world)
        s1 = add_guitar_segment_string(f"Hardware_String_{i+1:02d}", p_bridge, p_nut, r, m_brass)
        s2 = add_guitar_segment_string(f"Hardware_StringHead_{i+1:02d}", p_nut, tuner_posts[i], r * 0.95, m_brass)
        if s1:
            s1.parent = gpiv
        if s2:
            s2.parent = gpiv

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

    # Kick drum (center) + chrome tension hoops, lugs & bass pedal
    play = add_cylinder("Play_DrumKit", 0.95, 1.35, (0.0, 0.25, 0.98), (math.pi / 2, 0, 0), m_shell, 32)
    parent_to(play, root)
    parent_to(add_cylinder("Accent_KickHead_F", 0.90, 1.40, (0.0, 0.25, 0.98), (math.pi / 2, 0, 0), m_head, 28), root)
    parent_to(add_torus("Hardware_KickHoop_F", 0.95, 0.045, (0.0, -0.42, 0.98), (math.pi / 2, 0, 0), m_chrome, 32, 10), root)
    parent_to(add_torus("Hardware_KickHoop_R", 0.95, 0.045, (0.0, 0.92, 0.98), (math.pi / 2, 0, 0), m_chrome, 32, 10), root)
    for li in range(8):
        ang = li * (math.pi * 2 / 8)
        parent_to(add_beveled_box(f"Hardware_KickLug_{li}", (0.06, 0.14, 0.06), (math.cos(ang) * 0.96, 0.25, 0.98 + math.sin(ang) * 0.96), m_chrome, 0.01, 1), root)

    # Rack tom + Floor tom + Snare (with chrome tension hoops!)
    parent_to(add_cylinder("Body_RackTom", 0.44, 0.56, (-0.36, 0.05, 2.25), (0.28, 0, 0), m_shell, 24), root)
    parent_to(add_cylinder("Accent_RackTomHead", 0.42, 0.58, (-0.36, 0.05, 2.25), (0.28, 0, 0), m_head, 24), root)
    parent_to(add_torus("Hardware_RackTomHoop", 0.44, 0.025, (-0.36, -0.02, 2.52), (0.28, 0, 0), m_chrome, 24, 8), root)

    parent_to(add_cylinder("Body_FloorTom", 0.58, 1.05, (1.15, -0.35, 1.15), (0, 0, 0), m_shell, 24), root)
    parent_to(add_cylinder("Accent_FloorTomHead", 0.55, 1.08, (1.15, -0.35, 1.15), (0, 0, 0), m_head, 24), root)
    parent_to(add_torus("Hardware_FloorTomHoop", 0.58, 0.028, (1.15, -0.35, 1.68), (0, 0, 0), m_chrome, 24, 8), root)

    parent_to(add_cylinder("Body_Snare", 0.52, 0.36, (-1.05, -0.45, 1.82), (0, 0, 0), m_shell, 24), root)
    parent_to(add_cylinder("Accent_SnareHead", 0.49, 0.39, (-1.05, -0.45, 1.82), (0, 0, 0), m_head, 24), root)
    parent_to(add_torus("Hardware_SnareHoop_T", 0.52, 0.024, (-1.05, -0.45, 2.00), (0, 0, 0), m_chrome, 24, 8), root)
    parent_to(add_torus("Hardware_SnareHoop_B", 0.52, 0.024, (-1.05, -0.45, 1.64), (0, 0, 0), m_chrome, 24, 8), root)
    parent_to(add_cylinder("Hardware_SnareStand", 0.06, 1.65, (-1.05, -0.45, 0.85), (0, 0, 0), m_chrome, 12), root)

    # Hi-hat + Crash + Ride cymbals on chrome stands with wingnuts
    for name, cx, cy, cz, rad, tilt in [
        ("HiHat", -1.65, -0.15, 2.45, 0.46, 0.0),
        ("Crash", -1.10,  0.55, 3.25, 0.68, 0.22),
        ("Ride",   1.35,  0.48, 3.05, 0.76, 0.18),
    ]:
        parent_to(add_cylinder(f"Hardware_{name}Stand", 0.045, cz, (cx, cy, cz * 0.5), (0, 0, 0), m_chrome, 12), root)
        parent_to(add_cone(f"Accent_{name}Cymbal", rad, 0.10, 0.09, (cx, cy, cz + 0.04), (tilt, 0, 0), m_cymbal, 28), root)
        parent_to(add_cylinder(f"Hardware_{name}Wingnut", 0.032, 0.08, (cx, cy, cz + 0.10), (tilt, 0, 0), m_chrome, 10), root)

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
    m_cork = make_mat("Mat_Mute_Cork", (0.66, 0.50, 0.34, 1.0), roughness=0.9)
    # straight mute, built along +Z then laid along -X: hollow-look cone, rolled bell-end rim + cap, 3 cork strips
    mute_r = lambda z: 0.22 - 0.15 * (z + 0.21) / 0.42  # noqa: E731
    parts = [add_cone("Hardware_MuteCone", 0.22, 0.07, 0.42, (0.0, 0.0, 0.0), (0, 0, 0), m_copper, 32),
             add_torus("Hardware_MuteRim", 0.215, 0.016, (0.0, 0.0, -0.21), (0, 0, 0), m_copper, 40, 10),
             add_cylinder("Hardware_MuteCap", 0.205, 0.02, (0.0, 0.0, -0.222), (0, 0, 0), m_copper, 32),
             add_torus("Hardware_MuteTip", 0.066, 0.012, (0.0, 0.0, 0.21), (0, 0, 0), m_copper, 28, 8)]
    slope = math.atan(0.15 / 0.42)
    for i in range(3):
        phi = i * 2 * math.pi / 3
        rr = mute_r(0.12) + 0.008
        strip = add_beveled_box(f"Accent_MuteCork_{i}", (0.016, 0.04, 0.15), (rr * math.cos(phi), rr * math.sin(phi), 0.12),
                                m_cork, 0.006, 3)
        strip.rotation_euler = (0.0, -slope, phi)
        parts.append(strip)
    for obj in parts:
        parent_to(obj, root)
    root.rotation_euler = (0.0, -math.pi / 2, 0.0)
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
    m_clamp = make_mat("Mat_Cowbell_Clamp", (0.70, 0.71, 0.73, 1.0), roughness=0.3, metallic=0.9)

    def _rounded(obj, width):
        bev = obj.modifiers.new(name="Bevel", type='BEVEL')
        bev.width, bev.segments, bev.limit_method = width, 4, 'ANGLE'
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=bev.name)
        return obj

    # rounded-corner tapered bell with a rolled mouth band, top mounting block, clamp rod and wing screw
    parts = [_rounded(add_cone("Hardware_Cowbell", 0.18, 0.08, 0.42, (0.0, 0.0, 0.18), (0, 0, math.pi / 4), m_steel, 4), 0.03),
             _rounded(add_cone("Hardware_CowbellMouth", 0.19, 0.182, 0.035, (0.0, 0.0, -0.013), (0, 0, math.pi / 4), m_steel, 4), 0.012),
             add_beveled_box("Hardware_CowbellMount", (0.07, 0.05, 0.06), (0.0, 0.0, 0.42), m_clamp, 0.01, 3),
             add_cylinder("Hardware_CowbellRod", 0.018, 0.14, (0.0, 0.0, 0.47), (math.pi / 2, 0, 0), m_clamp, 24),
             add_cylinder("Hardware_CowbellScrew", 0.008, 0.06, (0.05, 0.0, 0.43), (0, math.pi / 2, 0), m_clamp, 16),
             add_beveled_box("Hardware_CowbellWing", (0.012, 0.06, 0.025), (0.085, 0.0, 0.43), m_clamp, 0.004, 3)]
    for obj in parts:
        parent_to(obj, root)
    root.rotation_euler = (0.35, 0.0, 0.0)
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
    build_piano_digital()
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
