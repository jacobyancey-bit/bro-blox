"""
Hearth & Beam - residential line: wall framing factory (golden rule G1, house manufacturer slice 1).

A framed wall is built BY MATH from lumber-yard SKUs in the supply hub, using residential_standards.json:
  bottom plate + double top plate, precut studs at 16 in on centre (end studs flush), openings framed with
  king + jack studs, a built-up header sized from the span table, a flat sill and cripples for windows.
Every piece is a real dressed-lumber size (standards.lumber). The product sheet carries the bill of materials (SKUs
and quantities the supply hub must deliver), board feet and mass from the species density.

Wall-local frame: X along the wall (0 .. length), Y through the wall (0 = outside face), Z up from the subfloor.
"""

import math
import os
import sys
import bpy  # noqa: F401  (Blender runtime)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_beveled_box, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet  # noqa: E402
import standards  # noqa: E402

IN = 1 / 12.0
# Products are parameter sets (R5): length (ft), wall height class (ft), openings as (kind, size, centre from left, in).
PRODUCTS = {
    "res_wall_2x6_h8_l8_plain": {"length_ft": 8, "height_ft": 8, "openings": []},
    "res_wall_2x6_h8_l12_plain": {"length_ft": 12, "height_ft": 8, "openings": []},
    "res_wall_2x6_h8_l12_win36": {"length_ft": 12, "height_ft": 8, "openings": [("window", "36x48", 72.0)]},
    "res_wall_2x6_h8_l12_door36": {"length_ft": 12, "height_ft": 8, "openings": [("door", "36x80", 72.0)]},
}
HEAD_HEIGHT_IN = 82.5     # rough-opening head height above the subfloor: doors and windows share it


def _stock_len_ft(need_in):
    """Shortest stock length from the lumber yard that covers a cut (W1: draw from the hub's catalog)."""
    for ln in standards.commodity()["lumber"]["lengths_ft"]:
        if ln * 12 >= need_in - 1e-6:
            return ln
    raise ValueError(f"no stock length covers {need_in} in")


def frame(aid):
    """Pure framing math: list of pieces (name, x0, x1, y0, y1, z0, z1 in inches, sku) + bill of materials."""
    p = PRODUCTS[aid]
    fr = standards.residential()["framing"]
    sp = fr["species"]
    stud = standards.lumber(fr["exterior_stud"])
    t, d = stud["t_in"], stud["w_in"]                     # 1.5 x 5.5
    precut = fr["precut_for_wall_height_ft"][str(p["height_ft"])]
    L = p["length_ft"] * 12
    plate_sku = f"LUM-{sp}-{fr['exterior_stud']}-{_stock_len_ft(L)}FT"
    stud_sku = f"LUM-{sp}-{fr['exterior_stud']}-PC{precut}"
    z_top = t + precut                                    # top of the studs = underside of the top plates
    pieces = [("Body_BottomPlate", 0, L, 0, d, 0, t, plate_sku),
              ("Body_TopPlate_1", 0, L, 0, d, z_top, z_top + t, plate_sku),
              ("Body_TopPlate_2", 0, L, 0, d, z_top + t, z_top + 2 * t, plate_sku)]
    ros = []
    for kind, size, cx in p["openings"]:
        w, h = standards.residential()["rough_openings_in"][kind + "s"][size]
        ros.append({"kind": kind, "x0": cx - w / 2, "x1": cx + w / 2, "top": HEAD_HEIGHT_IN, "bottom": HEAD_HEIGHT_IN - h if kind == "window" else 0.0})
    blocked = [(r["x0"] - 2 * t, r["x1"] + 2 * t) for r in ros]
    # common studs at 16 in on centre (layout edge at 16n - t/2) + flush end studs; none inside an opening's framing
    xs = [0.0] + [n * fr["stud_spacing_in"] - t / 2 for n in range(1, int(L // fr["stud_spacing_in"]) + 1)] + [L - t]
    xs = sorted({round(x, 4) for x in xs if 0 <= x <= L - t})
    xs = [x for i, x in enumerate(xs) if i == 0 or x - xs[i - 1] >= t]
    n = 0
    for x in xs:
        if any(a - t < x < b for a, b in blocked):
            continue
        n += 1
        pieces.append((f"Body_Stud_{n:02d}", x, x + t, 0, d, t, z_top, stud_sku))
    bom_extra = []
    for i, r in enumerate(ros, 1):
        span = r["x1"] - r["x0"]
        hsize = standards.header_for_span(span)
        hl = standards.lumber(hsize)
        hsku = f"LUM-{sp}-{hsize}-{_stock_len_ft(span + 2 * t)}FT"
        head_z0 = r["top"]                               # header sits on the jack studs at the head height
        for side, (a, b) in (("L", (r["x0"] - 2 * t, r["x0"] - t)), ("R", (r["x1"] + t, r["x1"] + 2 * t))):
            pieces.append((f"Body_KingStud_{i}{side}", a, b, 0, d, t, z_top, stud_sku))
        for side, (a, b) in (("L", (r["x0"] - t, r["x0"])), ("R", (r["x1"], r["x1"] + t))):
            pieces.append((f"Body_JackStud_{i}{side}", a, b, 0, d, (0 if r["kind"] == "door" else t), head_z0, stud_sku))
        # built-up header: header plies + 1/2 in plywood spacer, full wall depth, bearing on the jack studs
        pieces.append((f"Body_Header_{i}", r["x0"] - t, r["x1"] + t, 0, d, head_z0, head_z0 + hl["w_in"], hsku))
        bom_extra.append((f"SHT-{fr['header_spacer']}", round((span + 2 * t) * hl["w_in"] / (48 * 96), 3)))
        bom_extra.append((hsku, fr["header_plies"] - 1))   # second ply (the modelled block counts as one)
        top_of_header = head_z0 + hl["w_in"]
        cripple_xs = [x for x in xs if r["x0"] - t < x < r["x1"]]
        if z_top - top_of_header >= 3:                     # cripples above the header, on layout
            for j, x in enumerate(cripple_xs, 1):
                pieces.append((f"Body_CrippleTop_{i}_{j}", x, x + t, 0, d, top_of_header, z_top, f"LUM-{sp}-{fr['exterior_stud']}-8FT"))
        if r["kind"] == "window":
            pieces.append((f"Body_Sill_{i}", r["x0"], r["x1"], 0, d, r["bottom"] - t, r["bottom"], f"LUM-{sp}-{fr['exterior_stud']}-{_stock_len_ft(span)}FT"))
            for j, x in enumerate(cripple_xs, 1):
                pieces.append((f"Body_CrippleLow_{i}_{j}", x, x + t, 0, d, t, r["bottom"] - t, f"LUM-{sp}-{fr['exterior_stud']}-8FT"))
        else:   # door: the bottom plate is cut out between the jack studs
            pieces[0] = ("Body_BottomPlate", 0, r["x0"] - t, 0, d, 0, t, plate_sku)
            pieces.insert(1, ("Body_BottomPlate_R", r["x1"] + t, L, 0, d, 0, t, plate_sku))
    # bill of materials: whole sticks per SKU (short cuts share 8 ft sticks), plywood fraction, 16d nails
    bom = {}
    short = {}
    for name, x0, x1, y0, y1, z0, z1, sku in pieces:
        if name.startswith(("Body_CrippleTop", "Body_CrippleLow")):
            short[sku] = short.get(sku, 0) + (z1 - z0)
        elif name in ("Body_BottomPlate_R",):
            continue                                      # same stick as the left part of the cut-out plate
        else:
            bom[sku] = bom.get(sku, 0) + 1
    for sku, inches in short.items():
        bom[sku] = bom.get(sku, 0) + math.ceil(inches / 96)
    for sku, q in bom_extra:
        bom[sku] = round(bom.get(sku, 0) + q, 3)
    n_studs = sum(1 for pc in pieces if "Stud" in pc[0] or "Cripple" in pc[0])
    bom["FST-NAIL-16d_common"] = 4 * n_studs + int(math.ceil(L / 16)) * 2 * 2
    return pieces, bom, {"L_in": L, "H_in": z_top + 2 * t, "depth_in": d, "openings": ros}


def build_wall(aid):
    pieces, bom, dims = frame(aid)
    fr = standards.residential()["framing"]
    dens = standards.commodity()["lumber"]["species"][fr["species"]]["density_lb_ft3"]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    wood = make_mat("Body_Wood_SPF_Framing", (0.80, 0.68, 0.48, 1.0), roughness=0.78)
    vol_in3 = 0.0
    for name, x0, x1, y0, y1, z0, z1, _sku in pieces:
        size = ((x1 - x0) * IN, (y1 - y0) * IN, (z1 - z0) * IN)
        o = add_beveled_box(name, size, ((x0 + x1) / 2 * IN, (y0 + y1) / 2 * IN, (z0 + z1) / 2 * IN),
                            bevel_width=min(0.01, min(size) * 0.2), segments=1, mat=wood)   # eased lumber edges
        parent_to(o, root)
        vol_in3 += (x1 - x0) * (y1 - y0) * (z1 - z0)
    L, H, D = dims["L_in"] * IN, dims["H_in"] * IN, dims["depth_in"] * IN
    for s in (add_empty("Socket_WallEnd_L", (0.0, D / 2, 0.0)), add_empty("Socket_WallEnd_R", (L, D / 2, 0.0)),
              add_empty("Socket_TopPlate", (L / 2, D / 2, H))):
        parent_to(s, root)
    finish(root, aid)
    vol_ft3 = vol_in3 / 1728
    write_product_sheet(aid, {"factory": "wall_framing", "mass_lb": round(vol_ft3 * dens, 1),
                              "board_feet": round(vol_in3 / 144, 1), "species": fr["species"],
                              "bom": [{"sku": k, "qty": v} for k, v in sorted(bom.items())],
                              "dims_in": {"length": dims["L_in"], "height": dims["H_in"], "depth": dims["depth_in"]},
                              "openings": dims["openings"], "interfaces": {"wall_depth": fr["exterior_stud"], "stud_spacing_in": fr["stud_spacing_in"]}})


def build_res_wall_2x6_h8_l8_plain():
    build_wall("res_wall_2x6_h8_l8_plain")


def build_res_wall_2x6_h8_l12_plain():
    build_wall("res_wall_2x6_h8_l12_plain")


def build_res_wall_2x6_h8_l12_win36():
    build_wall("res_wall_2x6_h8_l12_win36")


def build_res_wall_2x6_h8_l12_door36():
    build_wall("res_wall_2x6_h8_l12_door36")


def main():
    builders = [build_res_wall_2x6_h8_l8_plain, build_res_wall_2x6_h8_l12_plain,
                build_res_wall_2x6_h8_l12_win36, build_res_wall_2x6_h8_l12_door36]
    run_builders(builders)
    print(f"[plant] Built {len(builders)} framed wall products.")


if __name__ == "__main__":
    main()
