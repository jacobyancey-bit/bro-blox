"""
Hearth & Beam - signage factory (commercial.street_town line; golden rule G1, night backlog "street_town").

MUTCD road signs on posts and bare sign posts from assets/standards/street_standards.json via _shared/street.py:
each sign blank is its MUTCD outline at the Table 2B-1 / 2C-2 / 7B-1 size (STOP octagon by flat-to-flat width, YIELD
triangle, diamond, school pentagon, rectangles, street-name blades), MUTCD colours, a border inset from the edge and a
flat legend or pictogram; the bottom edge sits at the MUTCD 2A.18 urban minimum (7 ft) and the post is cut to the sign
top. Street names are generic placeholders. Game frame: feet, +Z up, origin on the ground at the post; signs face -Y.

Product ids: "street_sign_stop_30", "street_sign_stop_36", "street_sign_yield_36", "street_sign_speed_limit_25",
  "street_sign_one_way_36x12", "street_sign_no_parking_12x18", "street_sign_ped_crossing_30", "street_sign_school_36",
  "street_sign_street_name_30", "street_post_square_2in_12ft", "street_post_u_channel_10ft"
"""

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import street  # noqa: E402
import street_geo as G  # noqa: E402

FACTORY = "signage"
PRODUCTS = street.signage_ids()
IN = 1 / 12
S = street.spec()


def _mat(key, rough=0.45):
    c = S["colors"][key]
    return make_mat(f"Sign_{key}", (*c, 1), roughness=rough)


def post_square(name, size_in, h_ft, mat, holes_mat=None):
    s = size_in * IN / 2
    r = s * 0.18
    sq = [(-s, -s), (s, -s), (s, s), (-s, s)]
    objs = [G.prism(name, G.fillet(sq, r, 3), 0.0, h_ft, mat, round_ft=r * 0.8, steps=3)]
    if holes_mat is not None:                                    # 7/16 in knock-outs at 1 in centres, front + back
        n = int(h_ft * 12) - 2
        for face, y in (("F", -s - 0.002), ("B", s + 0.002)):
            for k in range(1, n):
                objs.append(G.disc(f"{name}_Hole{face}{k:03d}", (0, (k + 0.5) * 1.0), 0.22, y * 12, holes_mat, n=12))
    return objs


def post_u(name, size_in, h_ft, mat, holes_mat=None):
    """U-channel: a filleted U section (feet) lofted along Z in 6 in rings, strip-quad end caps,
    3/8 in mounting holes at 1 in centres on the web (MUTCD U-channel, same pitch as the square post)."""
    import bmesh  # noqa: E402
    w = size_in * IN
    t = 0.12 * IN
    fr, yb = w * 0.08, -w * 0.13                                    # deep U, tight filleted bends, flat flanges
    path = [(-w * 0.95, -w * 0.05)]
    path += [(-w * 0.58 + fr * math.cos(th), yb + fr * math.sin(th)) for th in (math.pi * (4 - k) / 8 for k in range(4))]
    path += [(-w / 2 * math.cos(math.pi * k / 24), yb - w * 0.5 * math.sin(math.pi * k / 24)) for k in range(25)]
    path += [(w * 0.58 + fr * math.cos(th), yb + fr * math.sin(th)) for th in (math.pi * (7 - k) / 8 for k in range(3))]
    path += [(w * 0.58, -w * 0.05), (w * 0.95, -w * 0.05)]
    inner = [(x * (1 - 2 * t / w), y + t) for x, y in path]
    n = len(path)
    loop = path + inner[::-1]
    m = len(loop)
    nz = max(2, int(round(h_ft * 2)) + 1)
    bm = bmesh.new()
    rings = [[bm.verts.new((x, y, h_ft * j / (nz - 1))) for x, y in loop] for j in range(nz)]
    for j in range(nz - 1):
        for i in range(m):
            bm.faces.new([rings[j][i], rings[j][(i + 1) % m], rings[j + 1][(i + 1) % m], rings[j + 1][i]])
    for r, flip in ((rings[0], True), (rings[-1], False)):             # cap = quads between outer i and inner i
        for i in range(n - 1):
            q = [r[i], r[i + 1], r[m - 2 - i], r[m - 1 - i]]
            bm.faces.new(q[::-1] if flip else q)
    objs = [G._obj(name, bm, [mat])]
    if holes_mat is not None:
        y_web = (yb - w * 0.5 - 0.002) * 12
        for k in range(1, int(h_ft * 12) - 2):
            objs.append(G.disc(f"{name}_Hole{k:03d}", (0, (k + 0.5) * 1.0), 0.1875, y_web, holes_mat, n=12))
    return objs


def pictogram(prefix, kind, y, mat, scale):
    """Simple MUTCD-style pedestrian / children figures from flat strokes (inches, sign plane)."""
    objs = []
    figs = [(0.0, 1.0)] if kind == "pedestrian" else [(-4.5, 0.85), (4.0, 1.0)]
    for i, (dx, k) in enumerate(figs):
        s = scale * k
        strokes = [[(dx, -1 * s), (dx + 0.6 * s, 4 * s)],                       # torso
                   [(dx + 0.6 * s, 4 * s), (dx - 2.2 * s, 1.2 * s)],             # back arm
                   [(dx + 0.6 * s, 4 * s), (dx + 3.0 * s, 1.5 * s)],             # front arm
                   [(dx, -1 * s), (dx - 2.4 * s, -6 * s)],                       # back leg
                   [(dx, -1 * s), (dx + 1.6 * s, -3.5 * s), (dx + 3.2 * s, -6 * s)]]   # front leg
        objs.append(G.ribbon(f"{prefix}_Fig{i}", strokes, 1.3 * s, y, mat))
        objs.append(G.disc(f"{prefix}_Head{i}", (dx + 0.9 * s, 6.3 * s), 1.45 * s, y, mat))
    return objs


def build_sign(aid, sid):
    s = street.sign(sid)
    bg, fg, bd = _mat(s["bg"]), _mat(s["fg"]), _mat(s["border"])
    alu = make_mat("Aluminum_Back", (*S["colors"]["steel"], 1), roughness=0.4, metallic=0.8)
    galv = make_mat("Steel_Galvanized", (0.66, 0.68, 0.7, 1), roughness=0.35, metallic=0.9)
    dark = make_mat("Post_Holes", (0.08, 0.08, 0.09, 1), roughness=0.6)
    outline = street.outline(sid)
    t = 0.08                                                      # 0.080 in aluminium blank
    post_in = 2.0
    y_face = -(post_in / 2 + t / 2 + 0.05)                        # sign centre plane, just in front of the post
    zc = s["center_z_in"]
    fil = max(0.75, min(s["width_in"], s["height_in"]) * 0.05)
    objs = []
    top_ft = s["post_above_in"] * IN
    if s["shape"] == "blade":                                    # blades ride on a cross bracket above the post top
        top_ft = (s["bottom_in"] - 0.75) * IN
    objs += post_square("Post", post_in, top_ft, galv, dark)
    if s["shape"] == "blade":
        # cross-top hardware grips only the blade edges (inside the border margin), never the legend:
        # slotted post cap at the lower blade's bottom edge + separator clamp across the 1 in blade gap
        b0, bh_in = s["bottom_in"], s["height_in"]
        for nm, z_lo, z_hi in (("Blade_Cap", b0 - 0.75, b0 + 0.75), ("Blade_Separator", b0 + bh_in - 0.75, b0 + bh_in + 1.75)):
            objs.append(G.rbox(nm, (2.4 * IN, 2.4 * IN, (z_hi - z_lo) * IN), (0, 0, (z_lo + z_hi) / 2 * IN), galv, bevel=0.3))
            for sx in (-1, 1):                                    # set bolts clamp the fitting to the post / blade edge
                objs.append(G.rbox(f"{nm}_Bolt_{'L' if sx < 0 else 'R'}", (0.35 * IN, 0.5 * IN, 0.35 * IN),
                                   (sx * 1.35 * IN, 0, (z_lo + z_hi) / 2 * IN), galv, bevel=0.5, cuts=3))

    def face(prefix, rot, legend, back=False, blank=True):
        """One sign face set (blank + border + legend), built in the sign plane then placed."""
        parts = []
        if blank:                                                 # blades: one double-sided blank (no coincident twin)
            parts.append(G.plate(f"{prefix}_Face_Blank", outline, t, (bg, bg if s["shape"] == "blade" else alu), fillet_in=fil))
        y0 = -t / 2 - 0.02
        margin = 0.025 * s["width_in"]
        bw = s.get("border_in", max(0.5, 0.025 * s["width_in"]))
        parts.append(G.band(f"{prefix}_Border", outline, margin, margin + bw, y0, bd, fillet_in=fil))
        y1 = y0 - 0.02
        if "arrow" in s:                                          # ONE WAY: white arrow, black legend on it
            aw, ah = s["width_in"] * 0.82, s["height_in"] * 0.5
            shaft = [(-aw / 2, -ah * 0.38), (aw * 0.22, -ah * 0.38), (aw * 0.22, ah * 0.38), (-aw / 2, ah * 0.38)]
            head = [(aw * 0.22, -ah * 0.85), (aw / 2, 0), (aw * 0.22, ah * 0.85)]
            parts += [G.fan(f"{prefix}_ArrowShaft", shaft, y1, _mat(s["arrow"])), G.fan(f"{prefix}_ArrowHead", head, y1, _mat(s["arrow"]))]
            y1 -= 0.02
            parts.append(G.text(f"{prefix}_Legend", legend[0], 3.4, y1, fg, z_in=0, x_in=-aw * 0.08, max_w_in=aw * 0.62))
        elif "symbol" in s:
            parts += pictogram(prefix, s["symbol"], y1, fg, s["width_in"] / 30.0 * (1.15 if s["symbol"] == "pedestrian" else 0.9))
        else:
            lines = legend
            if sid.startswith("speed_limit"):
                sizes = [4.0, 4.0, 10.0]
                zs = [s["height_in"] * 0.33, s["height_in"] * 0.17, -s["height_in"] * 0.17]
            else:
                big = {"stop": s["width_in"] / 3.0, "yield": 3.2, "no_parking": 2.2, "street_name": 4.0}
                sz = next(v for k, v in big.items() if sid.startswith(k))
                sizes = [sz] * len(lines)
                gap = sz * 1.5
                z0 = (len(lines) - 1) * gap / 2 + (s["height_in"] / 3 - margin - bw - 0.75 * sz - 0.3 if sid.startswith("yield") else 0)   # YIELD: top of the white field
                zs = [z0 - i * gap for i in range(len(lines))]
            for i, (line, sz, z) in enumerate(zip(lines, sizes, zs)):
                parts.append(G.text(f"{prefix}_Legend{i}", line, sz, y1, fg, z_in=z, max_w_in=s["width_in"] * (0.26 if sid.startswith("yield") else 0.8)))
        for o in parts:                                           # sign plane -> world: rotate about Z, lift, push forward
            o.rotation_euler.z += rot
            if back:
                o.scale.x *= -1
        return parts

    if s["shape"] == "blade":                                    # two crossed double-sided street-name blades
        for k, (rot, leg, zoff) in enumerate(((0.0, s["legend"], 0.0), (math.pi / 2, s["legend2"], s["height_in"] + 1.0))):
            for side, flip in (("F", False), ("B", True)):
                grp = add_empty(f"Blade{k}{side}_Group", (0, 0, 0))     # rotate the whole face set about the post axis
                for o in face(f"Blade{k}{side}", 0.0, leg, blank=not flip):
                    parent_to(o, grp)
                grp.rotation_euler.z = rot + (math.pi if flip else 0.0)
                grp.location.z = (s["bottom_in"] + s["height_in"] / 2 + zoff) * IN
                objs.append(grp)
        h_all = (s["bottom_in"] + 2 * s["height_in"] + 1.0) * IN
        size = (s["width_in"] * IN, s["width_in"] * IN, h_all)
        center = (0, 0, h_all / 2)
    else:
        parts = face("Sign", 0.0, s.get("legend", []))
        for o in parts:
            o.location.y += y_face * IN
            o.location.z += zc * IN
        objs += parts
        for bz in (s["height_in"] * 0.35, -s["height_in"] * 0.35):    # two bolts through the post
            objs.append(G.rbox(f"Bolt_{'T' if bz > 0 else 'B'}", (0.6 * IN, 0.25 * IN, 0.6 * IN),
                               (0, (y_face - t / 2 - 0.1) * IN, (zc + bz) * IN), galv, bevel=0.5, cuts=3))
        size = (s["width_in"] * IN, (post_in + 1) * IN, s["top_in"] * IN)
        center = (0, -0.5 * IN, s["top_in"] * IN / 2)
    sheet = {"sign": sid, "mutcd": s["code"], "size_in": [round(s["width_in"], 2), round(s["height_in"], 2)],
             "bottom_ft": round(s["bottom_in"] / 12, 3), "top_ft": round(s["top_in"] / 12, 3)}
    return objs, size, center, sheet


def build_post(aid, pid):
    p = street.post(pid)
    galv = make_mat("Steel_Galvanized", (0.66, 0.68, 0.7, 1), roughness=0.35, metallic=0.9)
    dark = make_mat("Post_Holes", (0.08, 0.08, 0.09, 1), roughness=0.6)
    if p["kind"] == "square":
        objs = post_square("Post", p["size_in"], p["above_ft"], galv, dark)
    else:
        objs = post_u("Post", p["size_in"], p["above_ft"], galv, dark)
    sz = p["size_in"] * IN
    return objs, (sz, sz, p["above_ft"]), (0, 0, p["above_ft"] / 2), {"post": pid, "len_ft": p["len_ft"], "embed_ft": p["embed_ft"]}


def build(aid):
    kind, key = PRODUCTS[aid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    objs, size, center, sheet = (build_sign if kind == "sign" else build_post)(aid, key)
    for o in objs:
        parent_to(o, root)
    finish(root, aid, size, center)
    sheet.update({"factory": FACTORY, "standards": ["assets/standards/street_standards.json (MUTCD 11th ed. 2B/2C/2D/7B, 2A.18)"]})
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} signs/posts.")


if __name__ == "__main__":
    main()
