"""
Hearth & Beam - decor factory (onboarded commercial.props_decor line, X2). Moved from
blender/scripts/phase13_wall_decor/build_wall_decor.py and wired to the plant contract; ids and URLs unchanged.

Phase 13 Wall Decor & Architectural Electrical Fixtures builder.

Exports 20 wall-mounted GLBs to public/models/phase13_wall_decor/:
  Paintings (4):   decor_painting_sm, decor_painting_md, decor_painting_lg, decor_painting_triptych
  Mirrors (3):     decor_mirror_round, decor_mirror_arched, decor_mirror_full
  Shelves (3):     decor_shelf_floating, decor_shelf_bracket, decor_shelf_cubby
  Clocks (2):      decor_clock_modern, decor_clock_pendulum
  Sconces (3):     decor_sconce_globe, decor_sconce_lantern, decor_sconce_picture_light
  Specialty (2):   decor_guitar_hanger, decor_tv_wall_55
  Electrical (3):  decor_switch_single_fancy, decor_switch_double_fancy, decor_outlet_duplex_fancy

Conventions:
  - 1 unit = 1 ft, Blender Z-up
  - Origin (0, 0, 0) lies on the back mounting face (Y = 0), front projects toward -Y
    (exports to +Z in Three.js via export_yup=True).
  - Accent_Canvas uses BoxBatch(..., uv_mode="fit") so art prints span 0..1 cleanly.
  - Mirror_Surface and Lamp_Bulb_Emissive map to the 'locked' channel (never recolored).

Run:
  python scripts/p12.py build <decor_id>
"""
import os
import sys
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (  # noqa: E402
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
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from hb_build_kit import (  # noqa: E402
    BoxBatch,
    arc_points,
    extrude_profile,
    frame_ring,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "phase13_wall_decor")
os.makedirs(OUT, exist_ok=True)


# ---------------------------------------------------------------------------
# Shared materials & scene helpers
# ---------------------------------------------------------------------------
def mats():
    return {
        "frame_oak": make_mat("Mat_Trim_Oak", (0.58, 0.40, 0.25, 1.0), roughness=0.62),
        "frame_walnut": make_mat("Mat_Trim_Walnut", (0.34, 0.22, 0.14, 1.0), roughness=0.58),
        "frame_black": make_mat("Mat_Trim_Black", (0.12, 0.13, 0.15, 1.0), roughness=0.45, metallic=0.1),
        "frame_gold": make_mat("Mat_Trim_Gilt", (0.78, 0.62, 0.30, 1.0), roughness=0.34, metallic=0.72),
        "matboard": make_mat("Mat_Body_Matboard", (0.95, 0.93, 0.89, 1.0), roughness=0.88),
        "canvas": make_mat("Mat_Accent_Canvas", (0.86, 0.78, 0.66, 1.0), roughness=0.74),
        "mirror": make_mat("Mat_Mirror_Silver", (0.92, 0.95, 0.97, 1.0), roughness=0.04, metallic=0.96),
        "wood_shelf": make_mat("Mat_Body_Shelf_Oak", (0.60, 0.42, 0.27, 1.0), roughness=0.64),
        "brass": make_mat("Mat_Brass_Hardware", (0.80, 0.64, 0.32, 1.0), roughness=0.32, metallic=0.78),
        "iron": make_mat("Mat_Iron_Hardware", (0.14, 0.15, 0.17, 1.0), roughness=0.48, metallic=0.62),
        "glass_frosted": make_mat("Mat_Glass_Frosted", (0.94, 0.93, 0.90, 1.0), roughness=0.42, alpha=0.62),
        "glass_clear": make_mat("Mat_Glass_Clear", (0.88, 0.94, 0.97, 1.0), roughness=0.08, metallic=0.04, alpha=0.28),
        "bulb": make_mat(
            "Mat_Lamp_Bulb",
            (1.0, 0.95, 0.82, 1.0),
            roughness=0.25,
            emission=(1.0, 0.88, 0.65, 1.0),
            emission_strength=1.4,
        ),
        "clock_face": make_mat("Mat_Body_ClockFace", (0.96, 0.94, 0.89, 1.0), roughness=0.72),
        "tv_chassis": make_mat("Mat_Body_TV", (0.10, 0.11, 0.12, 1.0), roughness=0.42, metallic=0.25),
        "tv_screen": make_mat(
            "Mat_TV_Screen",
            (0.05, 0.06, 0.08, 1.0),
            roughness=0.14,
            metallic=0.12,
            emission=(0.18, 0.26, 0.36, 1.0),
            emission_strength=0.15,
        ),
        "rubber": make_mat("Mat_Accent_Rubber", (0.14, 0.14, 0.15, 1.0), roughness=0.85),
        "plate_ivory": make_mat("Mat_Body_Ivory", (0.94, 0.91, 0.84, 1.0), roughness=0.46),
        "slot_dark": make_mat("Mat_Accent_Slot", (0.07, 0.07, 0.08, 1.0), roughness=0.9),
    }


def new_root(asset_id):
    reset_scene()
    return add_empty(asset_id, (0.0, 0.0, 0.0))


def attach(root, *objs):
    """Parent parts to the root; every mesh part is smooth-shaded (kit meshes already carry eased edges + weighted
    normals, so hard corners stay crisp while curved primitives stop rendering faceted)."""
    for o in objs:
        if o is not None:
            if o.type == "MESH":
                o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
            parent_to(o, root)


def finish(root, asset_id, colliders):
    for idx, (size, center) in enumerate(colliders, start=1):
        attach(root, add_collider_box(f"Collider_Box_{idx:02d}", size, center))
    export_glb(os.path.join(OUT, f"{asset_id}.glb"))


def hanging_wire(root, m, hw, z_ring, stile):
    """Picture-hanging hardware on the frame back: two D-rings screwed to the stiles and a braided wire between them,
    pulled up to a peak (the nail point) -- the standard rear hanging kit."""
    rings = BoxBatch("Hardware_DRing", m["brass"])
    for sx in (-1, 1):
        x = sx * (hw - stile * 0.5)
        rings.add((0.07, 0.012, 0.035), (x, -0.006, z_ring - 0.03))
        rings.add((0.012, 0.012, 0.07), (x - 0.03, -0.006, z_ring + 0.02))
        rings.add((0.012, 0.012, 0.07), (x + 0.03, -0.006, z_ring + 0.02))
        rings.add((0.07, 0.012, 0.012), (x, -0.006, z_ring + 0.055))
    attach(root, rings.build())
    span = hw - stile * 0.5
    rise = span * 0.18
    run = math.hypot(span, rise)
    tilt = math.atan2(rise, span)
    wire = BoxBatch("Hardware_Hanging_Wire", m["iron"])
    for sx in (-1, 1):
        wire.add((run, 0.008, 0.008), (sx * span / 2.0, -0.008, z_ring + rise / 2.0 + 0.055), rot=(0.0, sx * tilt, 0.0))
    attach(root, wire.build())


# ---------------------------------------------------------------------------
# 1. Framed Paintings (4 items) — Accent_Canvas uses uv_mode="fit"
# ---------------------------------------------------------------------------
def _build_framed_painting(aid, width, height, frame_w, depth, mat_border, frame_mat_key):
    root = new_root(aid)
    m = mats()
    hw, hh = width / 2.0, height / 2.0

    # Backer panel flush with wall at Y = 0
    attach(
        root,
        BoxBatch("Body_Backer", m["matboard"])
        .add_span(-hw + 0.02, hw - 0.02, -0.02, 0.0, -hh + 0.02, hh - 0.02)
        .build(),
    )

    # Outer mitered frame
    fr = BoxBatch("Trim_Frame", m[frame_mat_key])
    frame_ring(fr, -hw, hw, -hh, hh, frame_w, -depth, 0.0)
    # Subtle stepped inner lip
    lip = min(0.035, frame_w * 0.35)
    frame_ring(fr, -hw + frame_w, hw - frame_w, -hh + frame_w, hh - frame_w, lip, -depth * 0.72, -0.02)
    attach(root, fr.build())

    # Optional matboard reveal
    ix0, ix1 = -hw + frame_w + lip, hw - frame_w - lip
    iz0, iz1 = -hh + frame_w + lip, hh - frame_w - lip
    if mat_border > 0.0:
        mb = BoxBatch("Body_MatBoard", m["matboard"])
        frame_ring(mb, ix0, ix1, iz0, iz1, mat_border, -0.045, -0.02)
        attach(root, mb.build())
        cx0, cx1 = ix0 + mat_border, ix1 - mat_border
        cz0, cz1 = iz0 + mat_border, iz1 - mat_border
    else:
        cx0, cx1, cz0, cz1 = ix0, ix1, iz0, iz1

    # Art canvas with uv_mode="fit" so art prints fill 0..1 cleanly
    canvas = (
        BoxBatch("Accent_Canvas", m["canvas"], uv_mode="fit")
        .add_span(cx0, cx1, -0.04, -0.02, cz0, cz1)
        .build()
    )
    attach(root, canvas)
    hanging_wire(root, m, hw, hh * 0.45, frame_w)

    finish(root, aid, [((width, depth, height), (0.0, -depth / 2.0, 0.0))])


def build_painting_sm():
    _build_framed_painting("decor_painting_sm", 1.5, 2.0, 0.11, 0.11, 0.12, "frame_oak")


def build_painting_md():
    _build_framed_painting("decor_painting_md", 2.5, 2.0, 0.13, 0.12, 0.14, "frame_walnut")


def build_painting_lg():
    _build_framed_painting("decor_painting_lg", 4.0, 2.8, 0.16, 0.14, 0.18, "frame_gold")


def build_painting_triptych():
    aid = "decor_painting_triptych"
    root = new_root(aid)
    m = mats()
    pw, ph, gap, fw, depth = 1.05, 1.85, 0.18, 0.07, 0.10
    total_w = pw * 3 + gap * 2

    frames = BoxBatch("Trim_Frame", m["frame_black"])
    canvases = BoxBatch("Accent_Canvas", m["canvas"], uv_mode="fit")
    for idx in (-1, 0, 1):
        cx = idx * (pw + gap)
        x0, x1 = cx - pw / 2.0, cx + pw / 2.0
        z0, z1 = -ph / 2.0, ph / 2.0
        frame_ring(frames, x0, x1, z0, z1, fw, -depth, 0.0)
        canvases.add_span(x0 + fw, x1 - fw, -0.045, -0.015, z0 + fw, z1 - fw)

    attach(root, frames.build(), canvases.build())
    # each panel hangs on its own sawtooth hanger centred on the top rail back
    saw = BoxBatch("Hardware_Sawtooth_Hanger", m["iron"])
    for idx in (-1, 0, 1):
        saw.add((0.14, 0.01, 0.035), (idx * (pw + gap), -0.005, ph / 2.0 - fw * 0.5))
    attach(root, saw.build())
    finish(root, aid, [((total_w, depth, ph), (0.0, -depth / 2.0, 0.0))])


# ---------------------------------------------------------------------------
# 2. Wall Mirrors (3 items) — Mirror_Surface maps to 'locked' channel
# ---------------------------------------------------------------------------
def build_mirror_round():
    aid = "decor_mirror_round"
    root = new_root(aid)
    m = mats()
    r_out, r_in, depth = 1.15, 1.03, 0.11
    segs = 36

    # Circular frame ring extruded along Y
    outer = arc_points(0.0, 0.0, r_out, 0.0, 2.0 * math.pi, segs)[:-1]
    inner = arc_points(0.0, 0.0, r_in, 0.0, 2.0 * math.pi, segs)[:-1]
    # Build frame ring as 36 mitered segments in a BoxBatch for clean normals
    rim = BoxBatch("Trim_Frame", m["frame_gold"])
    for i in range(segs):
        a0 = 2.0 * math.pi * i / segs
        a1 = 2.0 * math.pi * (i + 1) / segs
        am = (a0 + a1) * 0.5
        seg_len = 2.0 * r_out * math.sin(math.pi / segs) + 0.015
        rm = (r_out + r_in) * 0.5
        rim.add(
            (seg_len, depth, r_out - r_in),
            (rm * math.cos(am), -depth / 2.0, rm * math.sin(am)),
            rot=(0.0, -(am - math.pi / 2.0), 0.0),
        )
    attach(root, rim.build())

    # Backing disc + reflective mirror cylinder facing -Y
    attach(
        root,
        add_cylinder(
            "Body_Mirror_Back",
            r_in + 0.02,
            0.03,
            (0.0, -0.015, 0.0),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["frame_walnut"],
            verts=segs,
        ),
    )
    attach(
        root,
        add_cylinder(
            "Mirror_Surface",
            r_in,
            0.025,
            (0.0, -0.055, 0.0),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["mirror"],
            verts=segs,
        ),
    )
    # Brass top hanging strap & stud
    attach(
        root,
        add_cylinder(
            "Hardware_Wall_Stud",
            0.06,
            0.08,
            (0.0, -0.04, r_out + 0.24),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["brass"],
            verts=16,
        ),
    )
    strap = BoxBatch("Hardware_Strap", m["brass"])
    strap.add((0.04, 0.025, 0.36), (-0.10, -0.05, r_out + 0.08), rot=(0.0, 0.42, 0.0))
    strap.add((0.04, 0.025, 0.36), (0.10, -0.05, r_out + 0.08), rot=(0.0, -0.42, 0.0))
    attach(root, strap.build())

    finish(root, aid, [((r_out * 2.0, depth, r_out * 2.0), (0.0, -depth / 2.0, 0.0))])


def build_mirror_arched():
    aid = "decor_mirror_arched"
    root = new_root(aid)
    m = mats()
    w, h, fw, depth = 2.0, 3.2, 0.11, 0.11
    hw, hh = w / 2.0, h / 2.0
    r_out = hw
    spring = hh - r_out

    # Outer arch silhouette (backing)
    arch_out = arc_points(0.0, spring, r_out, math.pi, 0.0, 28)
    outline_back = [(-hw, -hh)] + arch_out + [(hw, -hh)]
    attach(root, extrude_profile("Body_Mirror_Back", outline_back, -0.03, 0.0, m["frame_black"]))

    # Mirror surface inset inside frame
    r_in = hw - fw
    arch_in = arc_points(0.0, spring, r_in, math.pi, 0.0, 28)
    outline_mirror = [(-r_in, -hh + fw)] + arch_in + [(r_in, -hh + fw)]
    attach(root, extrude_profile("Mirror_Surface", outline_mirror, -0.06, -0.03, m["mirror"]))

    # Frame band: bottom & side stiles + arched crown
    fr = BoxBatch("Trim_Frame", m["frame_black"])
    fr.add_span(-hw, hw, -depth, 0.0, -hh, -hh + fw)
    fr.add_span(-hw, -hw + fw, -depth, 0.0, -hh + fw, spring)
    fr.add_span(hw - fw, hw, -depth, 0.0, -hh + fw, spring)
    segs = 24
    rm = (r_out + r_in) * 0.5
    for i in range(segs):
        a0 = math.pi * i / segs
        a1 = math.pi * (i + 1) / segs
        am = (a0 + a1) * 0.5
        seg_len = 2.0 * r_out * math.sin(math.pi / (2.0 * segs)) + 0.015
        fr.add(
            (seg_len, depth, fw),
            (rm * math.cos(am), -depth / 2.0, spring + rm * math.sin(am)),
            rot=(0.0, -(am - math.pi / 2.0), 0.0),
        )
    attach(root, fr.build())
    hanging_wire(root, m, hw, spring * 0.6, fw)

    finish(root, aid, [((w, depth, h), (0.0, -depth / 2.0, 0.0))])


def build_mirror_full():
    aid = "decor_mirror_full"
    root = new_root(aid)
    m = mats()
    w, h, fw, depth = 1.9, 5.2, 0.14, 0.12
    hw, hh = w / 2.0, h / 2.0

    attach(
        root,
        BoxBatch("Body_Mirror_Back", m["frame_walnut"])
        .add_span(-hw + 0.02, hw - 0.02, -0.025, 0.0, -hh + 0.02, hh - 0.02)
        .build(),
    )
    fr = BoxBatch("Trim_Frame", m["frame_walnut"])
    frame_ring(fr, -hw, hw, -hh, hh, fw, -depth, 0.0)
    attach(root, fr.build())
    attach(
        root,
        BoxBatch("Mirror_Surface", m["mirror"])
        .add_span(-hw + fw, hw - fw, -0.06, -0.025, -hh + fw, hh - fw)
        .build(),
    )
    # heavy full-length glass hangs on a split French cleat (45 deg bevel) across the upper back
    attach(root, BoxBatch("Hardware_French_Cleat", m["frame_walnut"])
           .add_span(-hw + fw, hw - fw, -0.012, 0.0, hh * 0.62, hh * 0.62 + 0.25).build())

    finish(root, aid, [((w, depth, h), (0.0, -depth / 2.0, 0.0))])


# ---------------------------------------------------------------------------
# 3. Wall Shelves (3 items) — expose Socket_ItemPlace_* on top surfaces
# ---------------------------------------------------------------------------
def build_shelf_floating():
    aid = "decor_shelf_floating"
    root = new_root(aid)
    m = mats()
    w, d, t = 3.0, 0.72, 0.16

    attach(root, add_beveled_box("Body_Shelf", (w, d, t), (0.0, -d / 2.0, 0.0), m["wood_shelf"], 0.018, 2))
    # Subtle rear picture-ledge lip
    attach(
        root,
        BoxBatch("Trim_Ledge_Lip", m["frame_oak"])
        .add_span(-w / 2.0 + 0.02, w / 2.0 - 0.02, -d + 0.04, -d + 0.09, t / 2.0, t / 2.0 + 0.045)
        .build(),
    )
    # concealed floating-shelf bracket: steel wall rail with two rods bored into the shelf core
    br = BoxBatch("Hardware_Floating_Bracket", m["iron"])
    br.add_span(-w / 2.0 + 0.3, w / 2.0 - 0.3, -0.02, 0.0, -t / 2.0 + 0.02, t / 2.0 - 0.02)
    for x in (-0.9, 0.9):
        br.add_span(x - 0.025, x + 0.025, -d * 0.7, -0.02, -0.025, 0.025)
    attach(root, br.build())
    attach(root, add_empty("Socket_ItemPlace_01", (-0.85, -d * 0.48, t / 2.0)))
    attach(root, add_empty("Socket_ItemPlace_02", (0.85, -d * 0.48, t / 2.0)))
    finish(root, aid, [((w, d, t), (0.0, -d / 2.0, 0.0))])


def build_shelf_bracket():
    aid = "decor_shelf_bracket"
    root = new_root(aid)
    m = mats()
    w, d, t = 3.0, 0.76, 0.12

    attach(root, add_beveled_box("Body_Shelf", (w, d, t), (0.0, -d / 2.0, 0.0), m["wood_shelf"], 0.015, 2))

    # Pair of industrial iron L-brackets with diagonal gussets
    br = BoxBatch("Hardware_Brackets", m["iron"])
    for sx in (-1.05, 1.05):
        # Vertical wall leg
        br.add_span(sx - 0.055, sx + 0.055, -0.05, 0.0, -0.62, -t / 2.0)
        # Horizontal under-shelf arm
        br.add_span(sx - 0.055, sx + 0.055, -d + 0.06, 0.0, -t / 2.0 - 0.05, -t / 2.0)
        # Diagonal brace
        br.add((0.045, 0.52, 0.045), (sx, -0.26, -0.34), rot=(math.radians(45.0), 0.0, 0.0))
    attach(root, br.build())

    attach(root, add_empty("Socket_ItemPlace_01", (-0.85, -d * 0.48, t / 2.0)))
    attach(root, add_empty("Socket_ItemPlace_02", (0.85, -d * 0.48, t / 2.0)))
    finish(root, aid, [((w, d, 0.68), (0.0, -d / 2.0, -0.28))])


def build_shelf_cubby():
    aid = "decor_shelf_cubby"
    root = new_root(aid)
    m = mats()
    w, h, d, t = 3.2, 1.1, 0.68, 0.075
    hw, hh = w / 2.0, h / 2.0

    cubby = BoxBatch("Body_Shelf", m["wood_shelf"])
    # Top, bottom, outer sides
    cubby.add_span(-hw, hw, -d, 0.0, hh - t, hh)
    cubby.add_span(-hw, hw, -d, 0.0, -hh, -hh + t)
    cubby.add_span(-hw, -hw + t, -d, 0.0, -hh + t, hh - t)
    cubby.add_span(hw - t, hw, -d, 0.0, -hh + t, hh - t)
    # Two interior dividers creating 3 cubbies
    for dx in (-w / 6.0, w / 6.0):
        cubby.add_span(dx - t / 2.0, dx + t / 2.0, -d + 0.02, 0.0, -hh + t, hh - t)
    # Thin rear back panel
    cubby.add_span(-hw + t, hw - t, -0.025, 0.0, -hh + t, hh - t)
    attach(root, cubby.build())

    for idx, x in enumerate((-w / 3.0, 0.0, w / 3.0), start=1):
        attach(root, add_empty(f"Socket_ItemPlace_{idx:02d}", (x, -d * 0.5, -hh + t)))
    finish(root, aid, [((w, d, h), (0.0, -d / 2.0, 0.0))])


# ---------------------------------------------------------------------------
# 4. Wall Clocks (2 items)
# ---------------------------------------------------------------------------
def wall_screws(root, m, pts, y, mat_key="brass", r=0.022):
    """Domed mounting screw heads on a backplate (front faces -Y); the depth card counts them (screw|finial|cap)."""
    for i, (x, z) in enumerate(pts):
        attach(root, add_cylinder(f"Hardware_Screw_{i}", r, 0.012, (x, y - 0.006, z), rot_euler=(math.pi / 2.0, 0.0, 0.0),
                                  mat=m[mat_key], verts=32))


def build_clock_modern():
    aid = "decor_clock_modern"
    root = new_root(aid)
    m = mats()
    r, depth = 0.62, 0.14

    # Outer bezel ring
    attach(
        root,
        add_cylinder(
            "Trim_Bezel",
            r,
            depth,
            (0.0, -depth / 2.0, 0.0),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["frame_black"],
            verts=32,
        ),
    )
    # Clock dial face
    attach(
        root,
        add_cylinder(
            "Body_Clock_Face",
            r - 0.05,
            0.03,
            (0.0, -depth + 0.03, 0.0),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["clock_face"],
            verts=32,
        ),
    )
    # 12 hour tick markers
    ticks = BoxBatch("Accent_Ticks", m["frame_black"])
    for h_idx in range(12):
        ang = math.radians(h_idx * 30.0)
        is_cardinal = (h_idx % 3) == 0
        t_len = 0.11 if is_cardinal else 0.065
        t_w = 0.028 if is_cardinal else 0.016
        rt = r - 0.13
        ticks.add(
            (t_w, 0.018, t_len),
            (rt * math.sin(ang), -depth + 0.008, rt * math.cos(ang)),
            rot=(0.0, ang, 0.0),
        )
    attach(root, ticks.build())

    # Brass hour & minute hands + center pin
    hands = BoxBatch("Hardware_Hands", m["brass"])
    # Hour hand (~10 o'clock)
    hands.add((0.028, 0.016, 0.30), (-0.11, -depth - 0.008, 0.07), rot=(0.0, math.radians(-58.0), 0.0))
    # Minute hand (~2 o'clock)
    hands.add((0.020, 0.016, 0.42), (0.14, -depth - 0.018, 0.12), rot=(0.0, math.radians(48.0), 0.0))
    attach(root, hands.build())
    attach(
        root,
        add_cylinder(
            "Hardware_Center_Pin",
            0.035,
            0.04,
            (0.0, -depth - 0.012, 0.0),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["brass"],
            verts=14,
        ),
    )

    # Keyhole hanger plate recessed in the back (hangs on one nail/screw at Y = 0)
    attach(root, add_beveled_box("Hardware_Keyhole_Hanger", (0.12, 0.012, 0.16), (0.0, -0.006, r - 0.2), m["iron"], 0.004, 3))
    attach(root, add_empty("Mount_Keyhole", (0.0, 0.0, r - 0.17)))

    finish(root, aid, [((r * 2.0, depth + 0.03, r * 2.0), (0.0, -depth / 2.0, 0.0))])


def build_clock_pendulum():
    aid = "decor_clock_pendulum"
    root = new_root(aid)
    m = mats()
    w, h, d = 1.1, 2.35, 0.34
    hw, hh = w / 2.0, h / 2.0

    # Carved walnut case with crown molding and base plinth
    case = BoxBatch("Body_Clock_Case", m["frame_walnut"])
    case.add_span(-hw, hw, -d, 0.0, -hh + 0.12, hh - 0.14)
    # Recessed pendulum bay shadow box (framed by sides/top/bottom)
    attach(root, case.build())

    trim = BoxBatch("Trim_Molding", m["frame_walnut"])
    trim.add_span(-hw - 0.08, hw + 0.08, -d - 0.05, 0.0, hh - 0.14, hh)
    trim.add_span(-hw - 0.05, hw + 0.05, -d - 0.03, 0.0, -hh, -hh + 0.12)
    # Decorative lower glass frame
    frame_ring(trim, -hw + 0.10, hw - 0.10, -hh + 0.22, 0.08, 0.07, -d - 0.04, -d)
    attach(root, trim.build())

    # Upper clock dial
    dial_z = 0.58
    attach(
        root,
        add_cylinder(
            "Body_Clock_Face",
            0.36,
            0.04,
            (0.0, -d - 0.01, dial_z),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["clock_face"],
            verts=28,
        ),
    )
    attach(
        root,
        add_cylinder(
            "Trim_Dial_Bezel",
            0.39,
            0.03,
            (0.0, -d - 0.005, dial_z),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["brass"],
            verts=28,
        ),
    )
    ticks = BoxBatch("Accent_Ticks", m["frame_black"])
    for h_idx in range(12):
        ang = math.radians(h_idx * 30.0)
        t_len = 0.06 if h_idx % 3 == 0 else 0.035
        ticks.add((0.016 if h_idx % 3 == 0 else 0.01, 0.01, t_len),
                  (0.29 * math.sin(ang), -d - 0.034, dial_z + 0.29 * math.cos(ang)), rot=(0.0, ang, 0.0))
    attach(root, ticks.build())
    attach(root, add_cylinder("Hardware_Center_Pin_Arbor", 0.022, 0.03, (0.0, -d - 0.045, dial_z),
                              rot_euler=(math.pi / 2.0, 0.0, 0.0), mat=m["brass"], verts=32))
    hands = BoxBatch("Hardware_Hands", m["frame_black"])
    hands.add((0.022, 0.015, 0.20), (-0.06, -d - 0.035, dial_z + 0.05), rot=(0.0, math.radians(-45.0), 0.0))
    hands.add((0.016, 0.015, 0.28), (0.09, -d - 0.042, dial_z + 0.07), rot=(0.0, math.radians(52.0), 0.0))
    attach(root, hands.build())

    # Pendulum rod + brass bob (hinged at top of bay)
    pend = BoxBatch("Hardware_Pendulum", m["brass"])
    pend.add_span(-0.014, 0.014, -d - 0.015, -d + 0.01, -0.68, 0.02)
    pend_obj = pend.build()
    bob = add_cylinder(
        "Hardware_Pendulum_Bob",
        0.13,
        0.04,
        (0.0, -d - 0.005, -0.72),
        rot_euler=(math.pi / 2.0, 0.0, 0.0),
        mat=m["brass"],
        verts=20,
    )
    set_origin_to_point(pend_obj, (0.0, -d, 0.02))
    parent_to(bob, pend_obj)
    attach(root, pend_obj)

    # Clear glass front over pendulum window
    attach(
        root,
        BoxBatch("Glass_Clock_Door", m["glass_clear"])
        .add_span(-hw + 0.17, hw - 0.17, -d - 0.035, -d - 0.025, -hh + 0.29, 0.01)
        .build(),
    )

    finish(root, aid, [((w + 0.16, d + 0.06, h), (0.0, -(d + 0.06) / 2.0, 0.0))])


# ---------------------------------------------------------------------------
# 5. Wall Sconces (3 items) — Lamp_Bulb_Emissive toggleable
# ---------------------------------------------------------------------------
def build_sconce_globe():
    aid = "decor_sconce_globe"
    root = new_root(aid)
    m = mats()

    # Round brass backplate flush at Y = 0
    attach(
        root,
        add_cylinder(
            "Hardware_Backplate",
            0.22,
            0.06,
            (0.0, -0.03, -0.18),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["brass"],
            verts=24,
        ),
    )
    # Horizontal stem + vertical riser arm
    attach(
        root,
        add_cylinder(
            "Hardware_Arm_H",
            0.032,
            0.34,
            (0.0, -0.22, -0.18),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["brass"],
            verts=14,
        ),
    )
    attach(
        root,
        add_cylinder(
            "Hardware_Arm_V",
            0.032,
            0.34,
            (0.0, -0.38, -0.01),
            rot_euler=(0.0, 0.0, 0.0),
            mat=m["brass"],
            verts=14,
        ),
    )
    # Brass collar cup
    attach(
        root,
        add_cylinder(
            "Hardware_Cup",
            0.11,
            0.09,
            (0.0, -0.38, 0.16),
            rot_euler=(0.0, 0.0, 0.0),
            mat=m["brass"],
            verts=18,
        ),
    )

    # Frosted milk-glass globe (UV sphere)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=22, ring_count=14, radius=0.25, location=(0.0, -0.38, 0.40))
    globe = bpy.context.active_object
    globe.name = "Glass_Globe"
    globe.data.materials.append(m["glass_frosted"])
    attach(root, globe)

    # Inner glowing bulb (locked + emissive toggle)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.10, location=(0.0, -0.38, 0.36))
    bulb = bpy.context.active_object
    bulb.name = "Lamp_Bulb_Emissive"
    bulb.data.materials.append(m["bulb"])
    attach(root, bulb)

    wall_screws(root, m, [(-0.14, -0.18), (0.14, -0.18)], -0.06)

    finish(root, aid, [((0.52, 0.65, 1.05), (0.0, -0.32, 0.12))])


def build_sconce_lantern():
    aid = "decor_sconce_lantern"
    root = new_root(aid)
    m = mats()

    # Rectangular iron backplate & gooseneck arm
    mount = BoxBatch("Hardware_Mount", m["iron"])
    mount.add_span(-0.18, 0.18, -0.05, 0.0, -0.30, 0.30)
    mount.add_span(-0.04, 0.04, -0.44, -0.05, 0.16, 0.24)
    mount.add_span(-0.04, 0.04, -0.44, -0.36, 0.08, 0.24)
    attach(root, mount.build())

    # Lantern cage (top cap, bottom base, 4 corner mullions)
    lc_y = -0.40
    cage = BoxBatch("Trim_Cage", m["iron"])
    cage.add_span(-0.24, 0.24, lc_y - 0.24, lc_y + 0.24, 0.02, 0.09)
    cage.add_span(-0.16, 0.16, lc_y - 0.16, lc_y + 0.16, 0.09, 0.16)
    cage.add_span(-0.22, 0.22, lc_y - 0.22, lc_y + 0.22, -0.58, -0.52)
    for sx in (-0.19, 0.19):
        for sy in (lc_y - 0.19, lc_y + 0.19):
            cage.add_span(sx - 0.02, sx + 0.02, sy - 0.02, sy + 0.02, -0.52, 0.02)
    attach(root, cage.build())

    # Clear glass lantern enclosure
    gl = BoxBatch("Glass_Pane_Lantern", m["glass_clear"])
    gl.add_span(-0.18, 0.18, lc_y - 0.18, lc_y - 0.165, -0.52, 0.02)
    gl.add_span(-0.18, 0.18, lc_y + 0.165, lc_y + 0.18, -0.52, 0.02)
    gl.add_span(-0.18, -0.165, lc_y - 0.18, lc_y + 0.18, -0.52, 0.02)
    gl.add_span(0.165, 0.18, lc_y - 0.18, lc_y + 0.18, -0.52, 0.02)
    attach(root, gl.build())

    # Edison bulb inside
    attach(
        root,
        add_cylinder(
            "Lamp_Bulb_Emissive",
            0.065,
            0.22,
            (0.0, lc_y, -0.22),
            rot_euler=(0.0, 0.0, 0.0),
            mat=m["bulb"],
            verts=14,
        ),
    )

    # Candelabra socket cup under the bulb + backplate screws
    attach(root, add_cylinder("Hardware_Socket_Cup", 0.05, 0.12, (0.0, lc_y, -0.39), mat=m["iron"], verts=32))
    wall_screws(root, m, [(0.0, 0.24), (0.0, -0.24)], -0.05, "iron")

    finish(root, aid, [((0.50, 0.66, 0.90), (0.0, -0.33, -0.14))])


def build_sconce_picture_light():
    aid = "decor_sconce_picture_light"
    root = new_root(aid)
    m = mats()
    bar_w = 1.65

    # Backplate + twin arms
    attach(root, BoxBatch("Hardware_Backplate", m["brass"]).add_span(-0.32, 0.32, -0.05, 0.0, -0.10, 0.10).build())
    wall_screws(root, m, [(-0.24, 0.0), (0.24, 0.0)], -0.05)
    for i, lx in enumerate((-0.45, 0.45)):
        attach(root, add_cylinder(f"Hardware_Lampholder_{i}", 0.03, 0.1, (lx, -0.56, -0.03), mat=m["brass"], verts=32))
    hw = BoxBatch("Hardware_Arm", m["brass"])
    for sx in (-0.22, 0.22):
        hw.add_span(sx - 0.025, sx + 0.025, -0.54, -0.05, -0.025, 0.025)
    attach(root, hw.build())

    # Cylindrical brass gallery hood
    attach(
        root,
        add_cylinder(
            "Hardware_Shade",
            0.075,
            bar_w,
            (0.0, -0.56, 0.0),
            rot_euler=(0.0, math.pi / 2.0, 0.0),
            mat=m["brass"],
            verts=18,
        ),
    )
    # Emissive downward light strip
    attach(
        root,
        BoxBatch("Lamp_Bulb_Emissive", m["bulb"])
        .add_span(-bar_w / 2.0 + 0.08, bar_w / 2.0 - 0.08, -0.60, -0.52, -0.085, -0.055)
        .build(),
    )

    finish(root, aid, [((bar_w, 0.66, 0.24), (0.0, -0.33, 0.0))])


# ---------------------------------------------------------------------------
# 6. Specialty Wall Decor (2 items): Guitar Hanger & 55" Wall TV
# ---------------------------------------------------------------------------
def build_guitar_hanger():
    aid = "decor_guitar_hanger"
    root = new_root(aid)
    m = mats()

    # Shield-shaped hardwood mounting plaque
    plaque_xz = [
        (-0.22, 0.34),
        (0.22, 0.34),
        (0.26, 0.05),
        (0.18, -0.24),
        (0.0, -0.36),
        (-0.18, -0.24),
        (-0.26, 0.05),
    ]
    attach(root, extrude_profile("Body_Plaque", plaque_xz, -0.09, 0.0, m["frame_walnut"]))

    # Steel neck stem + padded U-yoke
    attach(
        root,
        add_cylinder(
            "Hardware_Stem",
            0.032,
            0.28,
            (0.0, -0.22, 0.04),
            rot_euler=(math.pi / 2.0, 0.0, 0.0),
            mat=m["iron"],
            verts=14,
        ),
    )
    yoke = BoxBatch("Accent_Yoke_Pad", m["rubber"])
    # Crossbar
    yoke.add_span(-0.14, 0.14, -0.38, -0.32, 0.01, 0.07)
    # Left & right cradle prongs with upturned tips
    for sx in (-0.12, 0.12):
        yoke.add_span(sx - 0.028, sx + 0.028, -0.58, -0.34, 0.01, 0.07)
        yoke.add_span(sx - 0.028, sx + 0.028, -0.60, -0.54, 0.05, 0.14)
    attach(root, yoke.build())

    attach(root, add_empty("Socket_ItemPlace_01", (0.0, -0.46, 0.02)))
    finish(root, aid, [((0.54, 0.62, 0.72), (0.0, -0.31, 0.0))])


def build_tv_wall_55():
    aid = "decor_tv_wall_55"
    root = new_root(aid)
    m = mats()
    w, h, d = 4.2, 2.4, 0.18
    hw, hh = w / 2.0, h / 2.0

    # Wall VESA mount bracket flush at Y = 0
    mount = BoxBatch("Hardware_VESA_Mount", m["iron"])
    mount.add_span(-0.75, 0.75, -0.08, 0.0, -0.42, 0.42)
    attach(root, mount.build())

    # Slim TV rear chassis
    attach(
        root,
        add_beveled_box(
            "Body_TV_Chassis",
            (w - 0.04, 0.10, h - 0.04),
            (0.0, -0.13, 0.0),
            m["tv_chassis"],
            0.015,
            1,
        ),
    )
    # Razor-thin front bezel
    bz = BoxBatch("Trim_Bezel", m["frame_black"])
    frame_ring(bz, -hw, hw, -hh, hh, 0.055, -d - 0.01, -0.12)
    # Bottom chin status bar
    bz.add_span(-0.22, 0.22, -d - 0.015, -0.14, -hh - 0.025, -hh)
    attach(root, bz.build())

    # Screen surface (uv_mode="fit" + interactive emissive toggle)
    screen = (
        BoxBatch("TV_Screen_Emissive", m["tv_screen"], uv_mode="fit")
        .add_span(-hw + 0.055, hw - 0.055, -d - 0.004, -0.14, -hh + 0.055, hh - 0.055)
        .build()
    )
    attach(root, screen)

    # Depth (tv_wall card): rear I/O panel with HDMI x3 / USB / AC inlet jacks + Port_ empties, rear vent slots,
    # power button + IR window in the chin, and the shared cord kit (cord drops behind the set to a wall outlet).
    rear = -0.08
    io = BoxBatch("Chassis_IO_Panel", m["frame_black"])
    io.add_span(1.2, 1.75, rear, rear + 0.003, -0.75, -0.35)
    attach(root, io.build())
    jacks = BoxBatch("Jack_HDMI_USB", m["iron"])
    for i in range(3):
        x = 1.28 + i * 0.12
        jacks.add_span(x, x + 0.06, rear + 0.003, rear + 0.005, -0.52, -0.5)
        attach(root, add_empty(f"Port_HDMI_{i + 1}", (x + 0.03, rear + 0.005, -0.51)))
    jacks.add_span(1.3, 1.35, rear + 0.003, rear + 0.005, -0.66, -0.645)
    attach(root, add_empty("Port_USB_A", (1.325, rear + 0.005, -0.652)))
    jacks.add_span(1.55, 1.66, rear + 0.003, rear + 0.005, -0.7, -0.64)
    attach(root, add_empty("Port_AC_In", (1.605, rear + 0.005, -0.67)))
    attach(root, jacks.build())
    vents = BoxBatch("Chassis_Vent_Slots", m["frame_black"])
    for i in range(14):
        x = -1.3 + i * 0.2
        vents.add_span(x, x + 0.1, rear, rear + 0.003, 0.62, 0.9)
    attach(root, vents.build())
    attach(root, add_beveled_box("Button_Power", (0.06, 0.03, 0.02), (0.0, -0.12, -hh - 0.035), m["iron"], 0.008, 3))
    attach(root, add_beveled_box("IR_Window", (0.1, 0.006, 0.03), (0.12, -d - 0.016, -hh - 0.012),
                                 m["tv_screen"], 0.002, 3))
    import cords as K
    km = {"cord": make_mat("Mat_TV_Cord", (0.05, 0.05, 0.05, 1.0), 0.55),
          "metal": make_mat("Mat_TV_Blade", (0.75, 0.75, 0.73, 1.0), 0.3, 0.9)}
    zin = -0.67 * 12
    for o in K.corded((1.605 * 12, rear * 12 + 0.2, zin - 0.4), "-z", "nema_1_15p", km,
                      run=[(1.605 * 12, -0.7, zin - 6), (1.9 * 12, -0.7, -26.0), (1.9 * 12, -0.35, -26.0)],
                      floor_z=-26.0 - 0.6):
        attach(root, o)

    finish(root, aid, [((w, d + 0.02, h), (0.0, -(d + 0.02) / 2.0, 0.0))])


# ---------------------------------------------------------------------------
# 7. Fancy Architectural Electrical Fixtures (3 items)
#    (Scaled subtly for clean in-game visibility & clickability: ~0.40–0.60 ft)
# ---------------------------------------------------------------------------
def _fancy_wallplate(root, m, w, h, d=0.045):
    """Chamfered brass-trimmed architectural wallplate flush at Y = 0."""
    hw, hh = w / 2.0, h / 2.0
    # Outer beveled decorative plate
    attach(
        root,
        add_beveled_box("Trim_Wallplate", (w, d, h), (0.0, -d / 2.0, 0.0), m["brass"], 0.014, 2),
    )
    # Stepped inner bead border
    bead = BoxBatch("Trim_Plate_Bead", m["frame_gold"])
    frame_ring(bead, -hw + 0.032, hw - 0.032, -hh + 0.032, hh - 0.032, 0.014, -d - 0.008, -d + 0.002)
    attach(root, bead.build())


def _screw_head(name, x, z, y_front, mat):
    return add_cylinder(
        name,
        0.018,
        0.012,
        (x, y_front - 0.004, z),
        rot_euler=(math.pi / 2.0, 0.0, 0.0),
        mat=mat,
        verts=12,
    )


def _toggle_lever(name, x, y_front, mat):
    """Interactive toggle switch lever pivoted on X at the wallplate face."""
    bat = BoxBatch(name, mat)
    bat.add((0.038, 0.085, 0.048), (x, y_front - 0.04, 0.012), rot=(math.radians(-22.0), 0.0, 0.0))
    obj = bat.build()
    set_origin_to_point(obj, (x, y_front, 0.0))
    return obj


def build_switch_single_fancy():
    aid = "decor_switch_single_fancy"
    root = new_root(aid)
    m = mats()
    w, h, d = 0.38, 0.56, 0.045

    _fancy_wallplate(root, m, w, h, d)
    # Recessed ivory collar around toggle
    attach(
        root,
        BoxBatch("Body_Switch_Collar", m["plate_ivory"])
        .add_span(-0.055, 0.055, -d - 0.012, -d + 0.01, -0.095, 0.095)
        .build(),
    )
    # Top & bottom brass screws
    attach(root, _screw_head("Hardware_Screw_Top", 0.0, 0.17, -d, m["frame_gold"]))
    attach(root, _screw_head("Hardware_Screw_Bot", 0.0, -0.17, -d, m["frame_gold"]))
    # Interactive toggle lever
    attach(root, _toggle_lever("Switch_Toggle", 0.0, -d - 0.008, m["brass"]))

    finish(root, aid, [((w, d + 0.09, h), (0.0, -(d + 0.09) / 2.0, 0.0))])


def build_switch_double_fancy():
    aid = "decor_switch_double_fancy"
    root = new_root(aid)
    m = mats()
    w, h, d = 0.62, 0.56, 0.045

    _fancy_wallplate(root, m, w, h, d)
    collars = BoxBatch("Body_Switch_Collars", m["plate_ivory"])
    for sx in (-0.14, 0.14):
        collars.add_span(sx - 0.055, sx + 0.055, -d - 0.012, -d + 0.01, -0.095, 0.095)
    attach(root, collars.build())

    for tag, sx in (("L", -0.14), ("R", 0.14)):
        attach(root, _screw_head(f"Hardware_Screw_{tag}_Top", sx, 0.17, -d, m["frame_gold"]))
        attach(root, _screw_head(f"Hardware_Screw_{tag}_Bot", sx, -0.17, -d, m["frame_gold"]))
        attach(root, _toggle_lever(f"Switch_Toggle_{tag}", sx, -d - 0.008, m["brass"]))

    finish(root, aid, [((w, d + 0.09, h), (0.0, -(d + 0.09) / 2.0, 0.0))])


def build_outlet_duplex_fancy():
    aid = "decor_outlet_duplex_fancy"
    root = new_root(aid)
    m = mats()
    w, h, d = 0.38, 0.56, 0.045

    _fancy_wallplate(root, m, w, h, d)

    # Upper & lower duplex receptacle faces
    faces = BoxBatch("Body_Receptacle", m["plate_ivory"])
    slots = BoxBatch("Accent_Outlet_Slots", m["slot_dark"])
    for cz in (-0.125, 0.125):
        faces.add_span(-0.085, 0.085, -d - 0.016, -d + 0.01, cz - 0.075, cz + 0.075)
        # Neutral (wider left) & Hot (right) vertical blades
        slots.add_span(-0.048, -0.032, -d - 0.022, -d - 0.012, cz - 0.005, cz + 0.046)
        slots.add_span(0.032, 0.046, -d - 0.022, -d - 0.012, cz + 0.004, cz + 0.046)
        # Grounding U-slot centered below
        slots.add_span(-0.014, 0.014, -d - 0.022, -d - 0.012, cz - 0.052, cz - 0.024)
    attach(root, faces.build(), slots.build())

    # Center mounting screw
    attach(root, _screw_head("Hardware_Screw_Center", 0.0, 0.0, -d, m["frame_gold"]))

    finish(root, aid, [((w, d + 0.03, h), (0.0, -(d + 0.03) / 2.0, 0.0))])


def main():
    builders = [
        build_painting_sm,
        build_painting_md,
        build_painting_lg,
        build_painting_triptych,
        build_mirror_round,
        build_mirror_arched,
        build_mirror_full,
        build_shelf_floating,
        build_shelf_bracket,
        build_shelf_cubby,
        build_clock_modern,
        build_clock_pendulum,
        build_sconce_globe,
        build_sconce_lantern,
        build_sconce_picture_light,
        build_guitar_hanger,
        build_tv_wall_55,
        build_switch_single_fancy,
        build_switch_double_fancy,
        build_outlet_duplex_fancy,
    ]
    run_builders(builders)
    print(f"[plant] decor: built {len(builders)} wall decor & electrical assets.")


if __name__ == "__main__":
    main()
