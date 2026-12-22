"""
Hearth & Beam - retail line: hardware goods factory (golden rule G1, retail rules RT1-RT6).

Catalog-driven (RT5): one geometry per standard class in retail_standards.json.
  ret_hw_ext_cord_<awg>awg  coiled SJTW cord, jacket OD by gauge, NEMA 5-15P plug (blade / pin geometry from NEMA WD-6
                            nominal) and 5-15R connector. One coil for every length (length is a model option, RT2);
                            mass = 3 copper conductors (ASTM B258 AWG diameter) + PVC jacket for the representative length.
  ret_hw_roll_duct_tape     cloth duct tape on a 3 in core; mass from the tape annulus x density.
Built in inches -> feet, origin at the floor centre of the coil / roll.
"""

import math
import os
import sys
import bpy  # noqa: F401  (Blender runtime)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_beveled_box, add_cylinder, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe, sweep  # noqa: E402
import retail_catalog  # noqa: E402
import standards  # noqa: E402

FACTORY = "hardware_goods"
IN = 1 / 12.0
CC_PER_IN3 = 16.387
PRODUCTS = retail_catalog.geometry_products(FACTORY)


def _v(x, y, z):
    return (x * IN, y * IN, z * IN)


def _bezier(p0, p1, p2, n=12):
    out = []
    for i in range(n + 1):
        t = i / n
        out.append(tuple((1 - t) ** 2 * a + 2 * (1 - t) * t * b + t * t * c for a, b, c in zip(p0, p1, p2)))
    return out


def awg_d_in(awg: int) -> float:
    return 0.005 * 92 ** ((36 - awg) / 39)


def plug_5_15p(m, nema, at, body_rgba_mat):
    """Molded NEMA 5-15P: body, two flat blades (0.5 in centres) and the round ground pin below, pointing -Y."""
    x, y = at
    bw, bl, bh = 1.0, 1.25, 0.95
    objs = [add_beveled_box("Body_Plug", _v(bw, bl, bh), _v(x, y, bh / 2), body_rgba_mat, bevel_width=0.18 * IN, segments=4)]
    zb = bh * 0.70
    for tag, sx in (("L", -1), ("R", 1)):
        objs.append(add_beveled_box(f"Hardware_Blade_{tag}", _v(nema["blade_t_in"], nema["blade_len_in"], nema["blade_w_in"]),
                                    _v(x + sx * nema["blade_spacing_in"] / 2, y - bl / 2 - nema["blade_len_in"] / 2 + 0.02, zb),
                                    m["brass"], bevel_width=0.012 * IN, segments=3))
    objs.append(add_cylinder("Hardware_Ground_Pin", nema["ground_d_in"] / 2 * IN, nema["ground_len_in"] * IN,
                             _v(x, y - bl / 2 - nema["ground_len_in"] / 2 + 0.02, zb - nema["ground_offset_in"]),
                             rot_euler=(math.pi / 2, 0, 0), mat=m["brass"]))
    return objs, (x, y + bl / 2, bh * 0.5)


def connector_5_15r(m, nema, at, body_mat):
    """NEMA 5-15R cord connector: body with two blade slots and the ground hole on the +Y face."""
    x, y = at
    bw, bl, bh = 1.3, 1.6, 1.05
    objs = [add_beveled_box("Body_Connector", _v(bw, bl, bh), _v(x, y, bh / 2), body_mat, bevel_width=0.2 * IN, segments=4)]
    zb = bh * 0.68
    for tag, sx in (("L", -1), ("R", 1)):
        objs.append(add_beveled_box(f"Detail_Slot_{tag}", _v(nema["blade_t_in"] * 1.6, 0.06, nema["blade_w_in"] * 1.2),
                                    _v(x + sx * nema["blade_spacing_in"] / 2, y + bl / 2 - 0.01, zb), m["slot"],
                                    bevel_width=0.01 * IN, segments=3))
    objs.append(add_cylinder("Detail_Ground_Hole", nema["ground_d_in"] * 0.6 * IN, 0.06 * IN,
                             _v(x, y + bl / 2 - 0.01, zb - nema["ground_offset_in"]), rot_euler=(math.pi / 2, 0, 0), mat=m["slot"]))
    return objs, (x, y - bl / 2, bh * 0.5)


def build_cord(aid, p, m):
    c = p["jacket_od_in"]
    R, turns = p["coil"]["loop_d_in"] / 2, p["coil"]["turns"]
    jacket = make_mat(f"Plastic_Jacket_{p['awg']}AWG", tuple(p["jacket_rgba"]), roughness=0.45)
    n = turns * 48
    helix = []
    for i in range(n + 1):
        t = 2 * math.pi * turns * i / n
        turn = t / (2 * math.pi)
        # loose hank: every turn wanders with its own phase and the coil spirals inward, so the turns read separately
        r = R + 0.45 * math.sin(2 * t + 1.7 * turn) - 1.4 * (i / n)
        helix.append((r * math.cos(t), r * math.sin(t), c / 2 + c * 0.55 * turn))
    objs = [sweep("Body_Cord_Coil", [_v(*q) for q in helix], c / 2 * IN, jacket, segs=16)]
    hs, he = helix[0], helix[-1]
    plug_objs, plug_tail = plug_5_15p(m, p["nema"], (R + 2.2, -4.2), jacket)
    conn_objs, conn_tail = connector_5_15r(m, p["nema"], (R + 2.4, 5.0), jacket)
    lead1 = _bezier(hs, (R + 2.6, -0.8, c / 2), (plug_tail[0], plug_tail[1], plug_tail[2]))
    lead2 = _bezier(he, (R + 1.4, 1.2, c / 2), (conn_tail[0], conn_tail[1], conn_tail[2]))
    objs.append(sweep("Body_Cord_Lead_Plug", [_v(*q) for q in lead1], c / 2 * IN, jacket, segs=16))
    objs.append(sweep("Body_Cord_Lead_Connector", [_v(*q) for q in lead2], c / 2 * IN, jacket, segs=16))
    objs += plug_objs + conn_objs
    sockets = [add_empty("Socket_Plug_5_15P", _v(R + 2.2, -4.2 - 0.625 - 0.6, 0.66)),
               add_empty("Socket_Receptacle_5_15R", _v(R + 2.4, 5.8, 0.7))]
    xs = [q[0] for q in helix] + [R + 3.1]
    ys = [q[1] for q in helix] + [-4.2 - 0.625 - 0.6, 5.8]
    size = (max(xs) - min(xs), max(ys) - min(ys), max(he[2] + c / 2, 1.05))
    center = ((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, size[2] / 2)
    rep, mats_ = p["rep"], standards.retail()["hardware"]["materials"]
    length_in = rep["length_ft"] * 12
    cu_area = 3 * math.pi / 4 * awg_d_in(p["awg"]) ** 2
    jacket_area = math.pi / 4 * c ** 2 - cu_area
    mass_g = length_in * CC_PER_IN3 * (cu_area * mats_["copper_g_cc"] + jacket_area * mats_["pvc_g_cc"])
    sheet = {"kind": "ext_cord", "awg": p["awg"], "mass_lb": round(mass_g / 453.592, 2), "mass_basis_length_ft": rep["length_ft"],
             "interfaces": {"plug": "NEMA 5-15P", "receptacle": "NEMA 5-15R", "amps": rep["amps"], "jacket": "SJTW", "jacket_od_in": c},
             "standards": ["NEMA WD-6", "UL 817", "ASTM B258"]}
    return objs, sockets, size, center, sheet


def build_tape(aid, p, m):
    w, od, core = p["w_in"], p["od_in"], p["core_d_in"]
    R, rc = od / 2, core / 2
    hw = standards.retail()["hardware"]["duct_tape"]
    tape = make_mat("Tape_Cloth_Silver", tuple(hw["rgba"]), roughness=0.42, metallic=0.35)
    objs = [lathe("Body_Tape", [(r * IN, z * IN) for r, z in ((rc + 0.12, 0.0), (R - 0.04, 0.0), (R, 0.04), (R, w - 0.04), (R - 0.04, w), (rc + 0.12, w))],
                  tape, segs=64, closed=True),
            lathe("Body_Core", [(r * IN, z * IN) for r, z in ((rc, 0.0), (rc + 0.13, 0.0), (rc + 0.13, w), (rc, w))], m["core"], segs=64, closed=True)]
    sockets = [add_empty("Socket_PegHook", _v(0, 0, w))]
    vol_in3 = math.pi / 4 * (od ** 2 - (core + 0.26) ** 2) * w
    sheet = {"kind": "roll", "mass_lb": round(vol_in3 * CC_PER_IN3 * hw["density_g_cc"] / 453.592, 2),
             "interfaces": {"core_id_in": core, "width_in": w}, "standards": ["typical US retail packaging"]}
    return objs, sockets, (od, od, w), (0, 0, w / 2), sheet


def build_hw(aid):
    p = PRODUCTS[aid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    m = {"brass": make_mat("Metal_Brass_Blade", (0.85, 0.70, 0.35, 1.0), roughness=0.3, metallic=1.0),
         "slot": make_mat("Plastic_Slot_Black", (0.03, 0.03, 0.03, 1.0), roughness=0.5),
         "core": make_mat("Cardboard_Core", (0.62, 0.48, 0.32, 1.0), roughness=0.8)}
    objs, sockets, size, center, sheet = (build_cord if p["kind"] == "ext_cord" else build_tape)(aid, p, m)
    for o in objs + sockets:
        parent_to(o, root)
    finish(root, aid, tuple(v * IN for v in size), tuple(v * IN for v in center))
    write_product_sheet(aid, {"factory": FACTORY, **sheet, "dims_in": {"w": round(size[0], 3), "d": round(size[1], 3), "h": round(size[2], 3)},
                              "variants": {"skus": p["skus"], "makes": retail_catalog.palettes(aid)}})


def _builder(aid):
    fn = lambda: build_hw(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} hardware products.")


if __name__ == "__main__":
    main()
