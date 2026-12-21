"""
Phase 10 Architecture: Walls, Partitions & Windows builder.

Exports to public/models/arch/:
  Walls (4 ft x 8 ft modules):  base_wall_drywall_flat, base_wall_shiplap_horiz, base_wall_board_batten,
                                base_wall_brick_exposed, base_wall_stone_stacked, base_wall_half_pony,
                                base_wall_slat_wood
  Special / open-plan:          base_wall_arch_opening, base_wall_corner_post, base_wall_partition_glass
  Windows (wall modules):       base_win_single_hung, base_win_casement, base_win_picture_fixed,
                                base_win_bay_3panel (8 ft), base_win_arched_transom, base_win_awning_high,
                                base_win_mullion_grid

Channel naming (drives live swatch swaps, see structuralTypes.inferFinishChannel):
  Wall_*  -> wall surface (paint / wallpaper / siding / brick / stone)
  Trim_*  -> baseboards, casings, sills, caps, window frames
  Accent_* -> mortar, slat felt, removable mullions
  *Sash*  -> operable sashes (door channel)
  Glass_* -> every pane, so all WINDOW_GLASS_SWATCHES apply with no extra exports

1 unit = 1 ft, Blender Z-up, wall along X, front = -Y (exterior; +Z in three.js).
Run: blender --background --python blender/scripts/phase10_architecture/build_walls_windows.py
"""
import os
import sys
import math
import random
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))
from hb_helpers import (  # noqa: E402
    reset_scene,
    make_mat,
    add_beveled_box,
    add_empty,
    add_collider_box,
    set_origin_to_point,
    parent_to,
    export_glb,
)
from hb_build_kit import (  # noqa: E402
    BoxBatch,
    arc_points,
    extrude_profile,
    extrude_plan,
    wall_infill,
    frame_ring,
)

OUT = os.path.join(REPO_ROOT, "public", "models", "arch")
os.makedirs(OUT, exist_ok=True)

W = 4.0   # standard module width
H = 8.0   # standard wall height


# ---------------------------------------------------------------------------
# Shared materials & helpers
# ---------------------------------------------------------------------------
def mats():
    return {
        "drywall": make_mat("Mat_Wall_Drywall", (0.93, 0.91, 0.87, 1.0), roughness=0.88),
        "trim": make_mat("Mat_Trim_White", (0.97, 0.96, 0.93, 1.0), roughness=0.5),
        "wood": make_mat("Mat_Wall_Wood_Oak", (0.62, 0.44, 0.29, 1.0), roughness=0.66),
        "wood_dark": make_mat("Mat_Wall_Wood_Walnut", (0.36, 0.24, 0.16, 1.0), roughness=0.6),
        "shadow": make_mat("Mat_Gap_Shadow", (0.55, 0.52, 0.48, 1.0), roughness=0.9),
        "brick": make_mat("Mat_Wall_Brick", (0.62, 0.3, 0.22, 1.0), roughness=0.86),
        "mortar": make_mat("Mat_Mortar", (0.8, 0.77, 0.71, 1.0), roughness=0.95),
        "stone": make_mat("Mat_Wall_Fieldstone", (0.6, 0.57, 0.52, 1.0), roughness=0.9),
        "felt": make_mat("Mat_Acoustic_Felt", (0.17, 0.17, 0.18, 1.0), roughness=0.97),
        "steel": make_mat("Mat_Black_Steel", (0.08, 0.08, 0.09, 1.0), roughness=0.42, metallic=0.6),
        "sash": make_mat("Mat_Sash_White", (0.96, 0.95, 0.92, 1.0), roughness=0.48),
        "glass": make_mat("Mat_Glass_Window", (0.85, 0.93, 0.97, 1.0), roughness=0.08, metallic=0.05, alpha=0.3),
        "brass": make_mat("Mat_Brass_Hardware", (0.8, 0.64, 0.33, 1.0), roughness=0.32, metallic=0.75),
    }


def new_root(asset_id):
    reset_scene()
    root = add_empty(asset_id, (0.0, 0.0, 0.0))
    return root


def attach(root, *objs):
    for o in objs:
        if o is not None:
            parent_to(o, root)


def baseboards(m, thick, width=W, z1=0.35):
    b = BoxBatch("Trim_Baseboard", m["trim"])
    ht = thick / 2.0
    b.add_span(-width / 2, width / 2, -ht - 0.04, -ht, 0.0, z1)
    b.add_span(-width / 2, width / 2, ht, ht + 0.04, 0.0, z1)
    return b.build()


def decor_sockets(root, thick, z=5.0):
    """Socket_WallDecor_* anchors on both faces (front = -Y, back = +Y)."""
    ht = thick / 2.0
    for i, x in enumerate((-1.0, 1.0), start=1):
        attach(root, add_empty(f"Socket_WallDecor_F_{i:02d}", (x, -ht, z)))
        attach(root, add_empty(f"Socket_WallDecor_B_{i:02d}", (x, ht, z)))


def finish(root, asset_id, colliders):
    for idx, (size, center) in enumerate(colliders, start=1):
        attach(root, add_collider_box(f"Collider_Box_{idx:02d}", size, center))
    export_glb(os.path.join(OUT, f"{asset_id}.glb"))


# ---------------------------------------------------------------------------
# 1. Wall profiles
# ---------------------------------------------------------------------------
def build_drywall_flat():
    aid = "base_wall_drywall_flat"
    root = new_root(aid)
    m = mats()
    t = 0.5
    attach(root, BoxBatch("Wall_Surface", m["drywall"]).add_span(-2, 2, -t / 2, t / 2, 0, H).build())
    attach(root, baseboards(m, t))
    decor_sockets(root, t)
    finish(root, aid, [((W, t, H), (0, 0, H / 2))])


def build_shiplap_horiz():
    aid = "base_wall_shiplap_horiz"
    root = new_root(aid)
    m = mats()
    t = 0.5
    core = 0.4
    attach(root, BoxBatch("Accent_Gap_Shadow", m["shadow"]).add_span(-2, 2, -core / 2, core / 2, 0, H).build())
    boards = BoxBatch("Wall_Shiplap_Boards", m["drywall"])
    board_h, gap = 0.5, 0.025
    z = 0.0
    while z < H - 1e-6:
        z1 = min(H, z + board_h)
        for side in (-1, 1):
            y0, y1 = sorted((side * core / 2, side * t / 2))
            boards.add_span(-2, 2, y0, y1, z + (gap if z > 0 else 0), z1)
        z = z1
    attach(root, boards.build())
    attach(root, baseboards(m, t))
    decor_sockets(root, t)
    finish(root, aid, [((W, t, H), (0, 0, H / 2))])


def build_board_batten():
    aid = "base_wall_board_batten"
    root = new_root(aid)
    m = mats()
    t = 0.5
    core = 0.42
    attach(root, BoxBatch("Wall_Surface", m["drywall"]).add_span(-2, 2, -core / 2, core / 2, 0, H).build())
    battens = BoxBatch("Wall_Battens", m["drywall"])
    for side in (-1, 1):
        y0, y1 = sorted((side * core / 2, side * t / 2))
        for i in range(5):
            x = -2 + i * 1.0
            bx0, bx1 = max(-2, x - 0.11), min(2, x + 0.11)
            battens.add_span(bx0, bx1, y0, y1, 0.35, H - 0.4)
        battens.add_span(-2, 2, y0, y1, H - 0.4, H - 0.2)  # top ledge board
    attach(root, battens.build())
    attach(root, baseboards(m, t))
    decor_sockets(root, t)
    finish(root, aid, [((W, t, H), (0, 0, H / 2))])


def build_brick_exposed():
    aid = "base_wall_brick_exposed"
    root = new_root(aid)
    m = mats()
    t = 0.6
    core = 0.52
    attach(root, BoxBatch("Accent_Mortar", m["mortar"]).add_span(-2, 2, -core / 2, core / 2, 0, H).build())
    bricks = BoxBatch("Wall_Brick_Courses", m["brick"])
    course_h, brick_w, joint = 0.25, 0.67, 0.035
    rows = int(round(H / course_h))
    for r in range(rows):
        z0 = r * course_h + joint / 2
        z1 = (r + 1) * course_h - joint / 2
        offset = (brick_w / 2) if r % 2 else 0.0
        x = -2 - offset
        while x < 2 - 1e-6:
            bx0 = max(-2, x + joint / 2)
            bx1 = min(2, x + brick_w - joint / 2)
            if bx1 - bx0 > 0.05:
                for side in (-1, 1):
                    y0, y1 = sorted((side * core / 2, side * t / 2))
                    bricks.add_span(bx0, bx1, y0, y1, z0, z1)
            x += brick_w
    attach(root, bricks.build())
    decor_sockets(root, t)
    finish(root, aid, [((W, t, H), (0, 0, H / 2))])


def build_stone_stacked():
    aid = "base_wall_stone_stacked"
    root = new_root(aid)
    m = mats()
    t = 0.8
    core = 0.62
    attach(root, BoxBatch("Accent_Mortar", m["mortar"]).add_span(-2, 2, -core / 2, core / 2, 0, H).build())
    stones = BoxBatch("Wall_Fieldstone", m["stone"])
    rng = random.Random(1907)
    joint = 0.05
    for side in (-1, 1):
        z = 0.0
        while z < H - 1e-6:
            row_h = min(H - z, rng.uniform(0.38, 0.68))
            x = -2.0 - rng.uniform(0.0, 0.5)
            while x < 2 - 1e-6:
                sw = rng.uniform(0.55, 1.25)
                bx0, bx1 = max(-2, x + joint / 2), min(2, x + sw - joint / 2)
                depth = rng.uniform(0.05, 0.1)
                sh = row_h - joint - rng.uniform(0.0, 0.06)
                if bx1 - bx0 > 0.08 and sh > 0.08:
                    y_in = side * core / 2
                    y_out = side * (core / 2 + depth)
                    y0, y1 = sorted((y_in, y_out))
                    stones.add_span(bx0, bx1, y0, y1, z + joint / 2, z + joint / 2 + sh)
                x += sw
            z += row_h
    attach(root, stones.build())
    decor_sockets(root, t)
    finish(root, aid, [((W, t, H), (0, 0, H / 2))])


def build_half_pony():
    aid = "base_wall_half_pony"
    root = new_root(aid)
    m = mats()
    t = 0.5
    wall_h, cap_t = 3.5, 0.12
    attach(root, BoxBatch("Wall_Surface", m["drywall"]).add_span(-2, 2, -t / 2, t / 2, 0, wall_h).build())
    attach(root, BoxBatch("Trim_Cap_Ledge", m["wood"]).add_span(-2, 2, -0.4, 0.4, wall_h, wall_h + cap_t).build())
    attach(root, baseboards(m, t))
    attach(root, add_empty("Socket_ItemPlace_01", (0.0, 0.0, wall_h + cap_t)))
    finish(root, aid, [((W, t, wall_h + cap_t), (0, 0, (wall_h + cap_t) / 2))])


def build_slat_wood():
    aid = "base_wall_slat_wood"
    root = new_root(aid)
    m = mats()
    t = 0.6
    # Back half is plain drywall; front carries a felt backer + vertical walnut slats
    attach(root, BoxBatch("Wall_Surface", m["drywall"]).add_span(-2, 2, -0.22, 0.3, 0, H).build())
    attach(root, BoxBatch("Accent_Felt_Backer", m["felt"]).add_span(-1.95, 1.95, -0.25, -0.22, 0.3, H - 0.25).build())
    slats = BoxBatch("Wall_Wood_Slats", m["wood_dark"])
    pitch, slat_w = 0.25, 0.13
    n = int(3.9 / pitch)
    start = -(n - 1) * pitch / 2
    for i in range(n):
        x = start + i * pitch
        slats.add_span(x - slat_w / 2, x + slat_w / 2, -0.3, -0.25, 0.3, H - 0.25)
    attach(root, slats.build())
    attach(root, baseboards(m, 0.52))
    decor_sockets(root, t)
    finish(root, aid, [((W, t, H), (0, 0, H / 2))])


# ---------------------------------------------------------------------------
# 2. Special & open-plan modules
# ---------------------------------------------------------------------------
def build_arch_opening():
    aid = "base_wall_arch_opening"
    root = new_root(aid)
    m = mats()
    t = 0.5
    half_open = 1.65        # 3.3 ft clear width
    spring = 7.0 - half_open  # semicircle crown lands at 7.0 ft clear height
    arch_in = arc_points(0.0, spring, half_open, math.pi, 0.0, 28)
    outline = [(-2.0, 0.0), (-half_open, 0.0)] + arch_in + [(half_open, 0.0), (2.0, 0.0), (2.0, H), (-2.0, H)]
    attach(root, extrude_profile("Wall_Surface", outline, -t / 2, t / 2, m["drywall"]))

    # Casing band following the arch on both faces
    r_out = half_open + 0.28
    outer = arc_points(0.0, spring, r_out, math.pi, 0.0, 28)
    inner = arc_points(0.0, spring, half_open, 0.0, math.pi, 28)
    casing = [(-r_out, 0.0)] + outer + [(r_out, 0.0), (half_open, 0.0)] + inner + [(-half_open, 0.0)]
    for tag, (y0, y1) in (("F", (-t / 2 - 0.05, -t / 2)), ("B", (t / 2, t / 2 + 0.05))):
        attach(root, extrude_profile(f"Trim_Arch_Casing_{tag}", casing, y0, y1, m["trim"]))
    # Short baseboard returns beside the opening
    bb = BoxBatch("Trim_Baseboard", m["trim"])
    for side in (-1, 1):
        x0, x1 = sorted((side * r_out, side * 2.0))
        bb.add_span(x0, x1, -t / 2 - 0.04, -t / 2, 0, 0.35)
        bb.add_span(x0, x1, t / 2, t / 2 + 0.04, 0, 0.35)
    attach(root, bb.build())
    jamb_w = 2.0 - half_open
    finish(
        root,
        aid,
        [
            ((jamb_w, t, H), (-2.0 + jamb_w / 2, 0, H / 2)),
            ((jamb_w, t, H), (2.0 - jamb_w / 2, 0, H / 2)),
            ((2 * half_open, t, H - 7.0), (0, 0, 7.0 + (H - 7.0) / 2)),
        ],
    )


def build_corner_post():
    aid = "base_wall_corner_post"
    root = new_root(aid)
    m = mats()
    attach(root, add_beveled_box("Wall_Post", (1.0, 1.0, H - 0.8), (0, 0, 0.5 + (H - 0.8) / 2), m["drywall"], 0.09, 1))
    attach(root, add_beveled_box("Trim_Plinth", (1.16, 1.16, 0.5), (0, 0, 0.25), m["trim"], 0.03, 1))
    attach(root, add_beveled_box("Trim_Post_Cap", (1.16, 1.16, 0.3), (0, 0, H - 0.15), m["trim"], 0.03, 1))
    finish(root, aid, [((1.0, 1.0, H), (0, 0, H / 2))])


def build_partition_glass():
    aid = "base_wall_partition_glass"
    root = new_root(aid)
    m = mats()
    t = 0.25
    member = 0.14
    frame = BoxBatch("Body_Steel_Frame", m["steel"])
    frame_ring(frame, -2, 2, 0, H, member, -t / 2, t / 2)
    for z in (2.7, 5.4):
        frame.add_span(-2 + member, 2 - member, -0.06, 0.06, z - 0.04, z + 0.04)
    frame.add_span(-0.03, 0.03, -0.06, 0.06, member, H - member)  # center stile
    attach(root, frame.build())
    attach(
        root,
        BoxBatch("Glass_Pane_Partition", m["glass"]).add_span(-2 + member, 2 - member, -0.015, 0.015, member, H - member).build(),
    )
    finish(root, aid, [((W, t, H), (0, 0, H / 2))])


# ---------------------------------------------------------------------------
# 3. Windows (wall modules with openings)
# ---------------------------------------------------------------------------
STD_OPEN = (-1.4, 1.4, 2.6, 6.2)


def window_shell(root, m, opening, width=W, thick=0.5, sill=True, casing=True):
    """Wall infill + casing + frame + interior sill around a rectangular opening."""
    x0, x1, z0, z1 = opening
    attach(root, wall_infill(BoxBatch("Wall_Surface", m["drywall"]), opening, width, H, thick).build())
    ht = thick / 2
    if casing:
        cas = BoxBatch("Trim_Casing", m["trim"])
        cw = 0.25
        for y0, y1 in ((-ht - 0.05, -ht), (ht, ht + 0.05)):
            cas.add_span(x0 - cw, x1 + cw, y0, y1, z1, z1 + cw)
            cas.add_span(x0 - cw, x0, y0, y1, z0, z1)
            cas.add_span(x1, x1 + cw, y0, y1, z0, z1)
            cas.add_span(x0 - cw, x1 + cw, y0, y1, z0 - cw, z0)
        attach(root, cas.build())
    fr = BoxBatch("Trim_Frame", m["trim"])
    frame_ring(fr, x0, x1, z0, z1, 0.12, -0.15, 0.15)
    attach(root, fr.build())
    if sill:
        attach(root, BoxBatch("Trim_Sill", m["trim"]).add_span(x0 - 0.3, x1 + 0.3, -0.1, ht + 0.32, z0 - 0.08, z0).build())
        attach(root, add_empty("Socket_ItemPlace_01", (0.0, ht + 0.16, z0)))
    attach(root, baseboards(m, thick, width))
    return (x0 + 0.12, x1 - 0.12, z0 + 0.12, z1 - 0.12)


def sash_mesh(name, inner, y_center, mat, member=0.1, depth=0.08):
    x0, x1, z0, z1 = inner
    b = BoxBatch(name, mat)
    frame_ring(b, x0, x1, z0, z1, member, y_center - depth / 2, y_center + depth / 2)
    return b.build()


def glass_pane(name, inner, y_center, mat, member=0.1):
    x0, x1, z0, z1 = inner
    return BoxBatch(name, mat).add_span(x0 + member, x1 - member, y_center - 0.012, y_center + 0.012, z0 + member, z1 - member).build()


def std_window_colliders(opening, thick=0.5, width=W):
    x0, x1, z0, z1 = opening
    jw = (width / 2) - x1
    return [
        ((width, thick, z0), (0, 0, z0 / 2)),
        ((width, thick, H - z1), (0, 0, z1 + (H - z1) / 2)),
        ((jw, thick, z1 - z0), (-width / 2 + jw / 2, 0, (z0 + z1) / 2)),
        ((jw, thick, z1 - z0), (width / 2 - jw / 2, 0, (z0 + z1) / 2)),
    ]


def build_single_hung():
    aid = "base_win_single_hung"
    root = new_root(aid)
    m = mats()
    x0, x1, z0, z1 = window_shell(root, m, STD_OPEN)
    mid = (z0 + z1) / 2
    upper = (x0, x1, mid - 0.04, z1)
    attach(root, sash_mesh("Sash_Frame_Upper", upper, -0.045, m["sash"]))
    attach(root, glass_pane("Glass_Pane_Upper", upper, -0.045, m["glass"]))
    lower = (x0, x1, z0, mid + 0.04)
    sash = sash_mesh("Slide_Sash", lower, 0.045, m["sash"])
    set_origin_to_point(sash, (0.0, 0.045, z0))
    attach(root, sash)
    pane = glass_pane("Glass_Pane_Lower", lower, 0.045, m["glass"])
    lift = add_beveled_box("Hardware_Sash_Lift", (0.3, 0.05, 0.05), (0.0, 0.11, z0 + 0.1), m["brass"], 0.01, 1)
    parent_to(pane, sash)
    parent_to(lift, sash)
    finish(root, aid, std_window_colliders(STD_OPEN))


def build_casement():
    aid = "base_win_casement"
    root = new_root(aid)
    m = mats()
    inner = window_shell(root, m, STD_OPEN)
    x0, x1, z0, z1 = inner
    leaf = sash_mesh("Door_Leaf_Sash", inner, -0.05, m["sash"], member=0.12, depth=0.1)
    set_origin_to_point(leaf, (x0, -0.05, z0))
    attach(root, leaf)
    pane = glass_pane("Glass_Pane_Casement", inner, -0.05, m["glass"], member=0.12)
    latch = add_beveled_box("Hardware_Casement_Latch", (0.05, 0.08, 0.3), (x1 - 0.1, 0.04, (z0 + z1) / 2), m["brass"], 0.01, 1)
    parent_to(pane, leaf)
    parent_to(latch, leaf)
    finish(root, aid, std_window_colliders(STD_OPEN))


def build_picture_fixed():
    aid = "base_win_picture_fixed"
    root = new_root(aid)
    m = mats()
    opening = (-1.7, 1.7, 1.6, 7.0)
    inner = window_shell(root, m, opening)
    attach(root, sash_mesh("Sash_Frame_Fixed", inner, 0.0, m["sash"], member=0.08, depth=0.1))
    attach(root, glass_pane("Glass_Pane_Picture", inner, 0.0, m["glass"], member=0.08))
    finish(root, aid, std_window_colliders(opening))


def build_bay_3panel():
    aid = "base_win_bay_3panel"
    root = new_root(aid)
    m = mats()
    width = 8.0
    t = 0.5
    opening = (-3.0, 3.0, 2.0, 6.6)
    x0, x1, z0, z1 = opening
    attach(root, wall_infill(BoxBatch("Wall_Surface", m["drywall"]), opening, width, H, t).build())
    attach(root, baseboards(m, t, width))
    proj = 1.85  # bay face sits 1.85 ft out from the wall centerline
    face_hw = 1.5

    def panel(tag, length, center, yaw):
        fr = BoxBatch(f"Trim_Frame_Bay_{tag}", m["trim"])
        frame_ring(fr, -length / 2, length / 2, z0, z1, 0.14, -0.07, 0.07)
        fr_obj = fr.build()
        gl = BoxBatch(f"Glass_Pane_Bay_{tag}", m["glass"]).add_span(
            -length / 2 + 0.14, length / 2 - 0.14, -0.012, 0.012, z0 + 0.14, z1 - 0.14
        ).build()
        for o in (fr_obj, gl):
            o.location = (center[0], center[1], 0.0)
            o.rotation_euler = (0.0, 0.0, yaw)
            attach(root, o)

    panel("C", 2 * face_hw, (0.0, -proj), 0.0)
    for tag, sign in (("L", -1), ("R", 1)):
        ax, ay = sign * 3.0, -t / 2
        bx, by = sign * face_hw, -proj
        dx, dy = (bx - ax), (by - ay)
        length = math.hypot(dx, dy)
        yaw = math.atan2(dy, dx) if sign > 0 else math.atan2(-dy, -dx)
        panel(tag, length, ((ax + bx) / 2, (ay + by) / 2), yaw)

    plan_seat = [(-3.0, t / 2 + 0.45), (3.0, t / 2 + 0.45), (3.0, -t / 2), (face_hw, -proj + 0.05), (-face_hw, -proj + 0.05), (-3.0, -t / 2)]
    attach(root, extrude_plan("Trim_Bay_Seat", plan_seat, z0 - 0.15, z0, m["wood"]))
    plan_base = [(-3.0, -t / 2), (-face_hw, -proj), (face_hw, -proj), (3.0, -t / 2)]
    attach(root, extrude_plan("Wall_Bay_Base", plan_base, 0.0, z0 - 0.15, m["drywall"]))
    plan_cap = [(-3.3, -t / 2), (-face_hw - 0.15, -proj - 0.25), (face_hw + 0.15, -proj - 0.25), (3.3, -t / 2)]
    attach(root, extrude_plan("Trim_Bay_Cap", plan_cap, z1, z1 + 0.3, m["trim"]))
    attach(root, add_empty("Socket_Seat_01", (0.0, -0.5, z0)))
    attach(root, add_empty("Socket_ItemPlace_01", (2.2, -0.6, z0)))
    jw = width / 2 - x1
    finish(
        root,
        aid,
        [
            ((width, t, z0), (0, 0, z0 / 2)),
            ((width, t, H - z1), (0, 0, z1 + (H - z1) / 2)),
            ((jw, t, z1 - z0), (-width / 2 + jw / 2, 0, (z0 + z1) / 2)),
            ((jw, t, z1 - z0), (width / 2 - jw / 2, 0, (z0 + z1) / 2)),
            ((6.0, 1.6, z0 - 0.15), (0, -1.05, (z0 - 0.15) / 2)),
        ],
    )


def build_arched_transom():
    aid = "base_win_arched_transom"
    root = new_root(aid)
    m = mats()
    t = 0.5
    cz, r = 5.8, 1.3
    walls = BoxBatch("Wall_Surface", m["drywall"]).add_span(-2, 2, -t / 2, t / 2, 0, cz)
    attach(root, walls.build())
    upper = [(-2.0, cz), (-r, cz)] + arc_points(0.0, cz, r, math.pi, 0.0, 28) + [(r, cz), (2.0, cz), (2.0, H), (-2.0, H)]
    attach(root, extrude_profile("Wall_Surface_Upper", upper, -t / 2, t / 2, m["drywall"]))

    ri = 1.15
    ring = arc_points(0.0, cz, r, math.pi, 0.0, 28) + arc_points(0.0, cz, ri, 0.0, math.pi, 28)
    attach(root, extrude_profile("Trim_Arch_Frame", ring, -0.1, 0.1, m["trim"]))
    attach(root, BoxBatch("Trim_Arch_Sill", m["trim"]).add_span(-r - 0.1, r + 0.1, -0.12, t / 2 + 0.12, cz - 0.08, cz + 0.1).build())
    pane = [(-ri, cz + 0.1)] + arc_points(0.0, cz + 0.1, ri - 0.02, math.pi, 0.0, 28)[1:-1] + [(ri, cz + 0.1)]
    attach(root, extrude_profile("Glass_Pane_Arch", pane, -0.012, 0.012, m["glass"]))
    munt = BoxBatch("Accent_Muntin", m["sash"])
    for deg in (45.0, 90.0, 135.0):
        phi = math.radians(deg)
        length = ri - 0.05
        cx = math.cos(phi) * length / 2
        czz = cz + 0.1 + math.sin(phi) * length / 2
        munt.add((length, 0.05, 0.05), (cx, -0.03, czz), rot=(0.0, -phi, 0.0))
    attach(root, munt.build())
    r_out = r + 0.26
    casing = arc_points(0.0, cz, r_out, math.pi, 0.0, 28) + arc_points(0.0, cz, r, 0.0, math.pi, 28)
    for tag, (y0, y1) in (("F", (-t / 2 - 0.05, -t / 2)), ("B", (t / 2, t / 2 + 0.05))):
        attach(root, extrude_profile(f"Trim_Arch_Casing_{tag}", casing, y0, y1, m["trim"]))
    attach(root, baseboards(m, t))
    decor_sockets(root, t, z=3.6)
    finish(root, aid, [((W, t, H), (0, 0, H / 2))])


def build_awning_high():
    aid = "base_win_awning_high"
    root = new_root(aid)
    m = mats()
    opening = (-1.4, 1.4, 5.0, 6.6)
    inner = window_shell(root, m, opening, sill=False)
    x0, x1, z0, z1 = inner
    sash = sash_mesh("Lid_Hinge_Sash", inner, -0.05, m["sash"], member=0.1, depth=0.1)
    set_origin_to_point(sash, (0.0, -0.05, z1))
    attach(root, sash)
    pane = glass_pane("Glass_Pane_Awning", inner, -0.05, m["glass"])
    pull = add_beveled_box("Hardware_Awning_Pull", (0.3, 0.06, 0.05), (0.0, 0.04, z0 + 0.08), m["brass"], 0.01, 1)
    parent_to(pane, sash)
    parent_to(pull, sash)
    decor_sockets(root, 0.5, z=3.2)
    finish(root, aid, std_window_colliders(opening))


def build_mullion_grid():
    aid = "base_win_mullion_grid"
    root = new_root(aid)
    m = mats()
    inner = window_shell(root, m, STD_OPEN)
    x0, x1, z0, z1 = inner
    attach(root, sash_mesh("Sash_Frame_Colonial", inner, 0.0, m["sash"], member=0.1, depth=0.1))
    mid = (z0 + z1) / 2
    attach(root, BoxBatch("Sash_Frame_Meeting", m["sash"]).add_span(x0, x1, -0.06, 0.06, mid - 0.05, mid + 0.05).build())
    attach(root, glass_pane("Glass_Pane_Colonial", inner, 0.0, m["glass"]))
    grid = BoxBatch("Accent_Mullion", m["sash"])
    gx0, gx1, gz0, gz1 = x0 + 0.1, x1 - 0.1, z0 + 0.1, z1 - 0.1
    for i in (1, 2):
        x = gx0 + (gx1 - gx0) * i / 3
        grid.add_span(x - 0.025, x + 0.025, -0.045, -0.015, gz0, gz1)
        grid.add_span(x - 0.025, x + 0.025, 0.015, 0.045, gz0, gz1)
    for i in (1, 3):
        z = gz0 + (gz1 - gz0) * i / 4
        grid.add_span(gx0, gx1, -0.045, -0.015, z - 0.025, z + 0.025)
        grid.add_span(gx0, gx1, 0.015, 0.045, z - 0.025, z + 0.025)
    attach(root, grid.build())
    finish(root, aid, std_window_colliders(STD_OPEN))


def main():
    builders = [
        build_drywall_flat,
        build_shiplap_horiz,
        build_board_batten,
        build_brick_exposed,
        build_stone_stacked,
        build_half_pony,
        build_slat_wood,
        build_arch_opening,
        build_corner_post,
        build_partition_glass,
        build_single_hung,
        build_casement,
        build_picture_fixed,
        build_bay_3panel,
        build_arched_transom,
        build_awning_high,
        build_mullion_grid,
    ]
    for b in builders:
        b()
    print(f"[phase10_architecture] Built {len(builders)} wall & window modules.")


if __name__ == "__main__":
    main()
