"""
Hearth & Beam - street furniture factory (commercial.street_town line; golden rule G1, night backlog "street_town").

Fire hydrants, bollards and streetlights from assets/standards/street_standards.json via _shared/street.py:
hydrants are AWWA C502 dry-barrel style (two 2-1/2 in hose nozzles, one 4-1/2 in pumper nozzle, pentagon operating nut,
outlets 20 in above grade, >= 18 in) with the bonnet and caps in the NFPA 291 flow-class colour; bollards are 6 in
Sch 40 steel (concrete-filled, domed), removable 4 in, or 12 in concrete; streetlights put the luminaire at the IES
RP-8 mounting height (cobra head 30 ft, single/twin arm; pedestrian post-top 12 ft).
Game frame: feet, +Z up, origin on the ground at the item centre; front (pumper nozzle, luminaire arm) toward -Y.

Product ids: "street_hydrant_class_aa", "street_hydrant_class_a", "street_hydrant_class_b", "street_hydrant_class_c",
  "street_bollard_steel_6in_42", "street_bollard_removable_4in_36", "street_bollard_concrete_12in_36",
  "street_light_cobra_30ft", "street_light_cobra_twin_30ft", "street_light_post_top_12ft"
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
from lathe import lathe, sweep  # noqa: E402
import street  # noqa: E402
import street_geo as G  # noqa: E402

FACTORY = "street_furniture"
PRODUCTS = street.furniture_ids()
IN = 1 / 12


def _lathe_in(name, prof_in, mat, segs=48):
    return lathe(name, [(r * IN, z * IN) for r, z in prof_in], mat, segs=segs)


def pentagon(r):
    return [(r * math.cos(math.pi / 2 + 2 * math.pi * k / 5), r * math.sin(math.pi / 2 + 2 * math.pi * k / 5)) for k in range(5)]


def nozzle(name, d_in, length_in, axis_ang, z_in, r_body_in, cap_mat, body_mat):
    """Outlet neck + cap along a horizontal direction (axis_ang about Z; 0 = +X)."""
    r = d_in / 2 + 0.35
    neck = _lathe_in(f"{name}_Neck", [(0, 0), (r + 0.25, 0), (r + 0.25, 0.6), (r, 0.9), (r, length_in * 0.6), (0, length_in * 0.6)], body_mat, segs=32)
    cap = _lathe_in(f"{name}_Cap", [(0, length_in * 0.55), (r + 0.4, length_in * 0.55), (r + 0.45, length_in * 0.75),
                                    (r + 0.3, length_in), (0.8, length_in + 0.3), (0, length_in + 0.3)], cap_mat, segs=32)
    nut = G.prism(f"{name}_CapNut", [(x * IN, y * IN) for x, y in pentagon(0.7)], (length_in + 0.25) * IN, (length_in + 1.1) * IN, cap_mat, round_ft=0.15 * IN)
    for o in (neck, cap, nut):                                    # lathe axis +Z -> horizontal outward
        o.rotation_euler = (0, math.pi / 2, axis_ang)
        o.location = (r_body_in * 0.7 * IN * math.cos(axis_ang), r_body_in * 0.7 * IN * math.sin(axis_ang), z_in * IN)
    return [neck, cap, nut]


def build_hydrant(aid, hid):
    h = street.hydrant(hid)
    body = make_mat("Hydrant_Barrel", (*h["barrel_rgb"], 1), roughness=0.45, metallic=0.2)
    bonnet = make_mat(f"Hydrant_Bonnet_{h['bonnet']}", (*h["bonnet_rgb"], 1), roughness=0.4, metallic=0.2)
    iron = make_mat("Iron_Dark", (0.15, 0.15, 0.16, 1), roughness=0.5, metallic=0.6)
    R = h["barrel_od_in"] / 2
    H = h["height_in"]
    objs = [_lathe_in("Barrel", [(0, 0), (R + 2.2, 0), (R + 2.2, 1.0), (R + 1.4, 1.6), (R, 2.4), (R, 5.0), (R + 1.8, 5.2), (R + 1.8, 6.4),
                                (R + 0.2, 6.8), (R, 7.2), (R, H - 9.0), (R + 1.2, H - 8.6), (R + 1.2, H - 7.4), (0, H - 7.4)], body, segs=48),
            _lathe_in("Bonnet", [(0, H - 7.5), (R + 1.0, H - 7.5), (R + 0.8, H - 6.0), (R * 0.75, H - 3.6), (R * 0.45, H - 2.2), (0, H - 2.0)], bonnet, segs=48)]
    objs.append(G.prism("Operating_Nut", [(x * IN, y * IN) for x, y in pentagon(h["nut_in"] / 2 / math.cos(math.pi / 5))], (H - 2.3) * IN, H * IN, bonnet, round_ft=0.18 * IN))
    z = h["hose_outlet_height_in"]
    objs += nozzle("Hose_L", h["hose_nozzle_in"], 4.2, 0.0, z, R, bonnet, body)
    objs += nozzle("Hose_R", h["hose_nozzle_in"], 4.2, math.pi, z, R, bonnet, body)
    objs += nozzle("Pumper", h["pumper_nozzle_in"], 4.8, -math.pi / 2, h["pumper_outlet_height_in"], R, bonnet, body)
    for k in range(6):                                            # flange bolts
        a = 2 * math.pi * k / 6 + 0.3
        objs.append(G.rbox(f"Flange_Bolt_{k}", (0.9 * IN, 0.9 * IN, 0.8 * IN), ((R + 1.4) * IN * math.cos(a), (R + 1.4) * IN * math.sin(a), 6.7 * IN), iron, bevel=0.5, cuts=3))
    w = (2 * (R * 0.7 + 4.2 + 1.2)) * IN
    return objs, (w, (R + 2.2 + R * 0.7 + 6.0) * IN, H * IN), (0, -(R * 0.7 + 4.0) * IN / 2, H * IN / 2), \
        {"hydrant": hid, "nfpa_class": hid.split("_", 1)[1].upper(), "gpm_min": h["gpm_min"], "bonnet": h["bonnet"],
         "hose_outlet_height_in": h["hose_outlet_height_in"], "pumper_outlet_height_in": h["pumper_outlet_height_in"]}


def build_bollard(aid, bid):
    b = street.bollard(bid)
    r = b["od_in"] / 2
    H = b["h_in"]
    paint = make_mat(f"Bollard_{b['kind']}", (*b["rgb"], 1), roughness=0.5 if b["kind"] != "concrete" else 0.9, metallic=0.3 if b["kind"] == "steel" else 0.0)
    objs = []
    if b["kind"] == "steel":
        prof = [(0, 0), (r, 0)] + [(r, H - r * 0.9)] + [(r * math.cos(t), H - r * 0.9 + r * 0.9 * math.sin(t)) for t in (math.pi / 2 * k / 8 for k in range(1, 8))] + [(0, H)]
        objs.append(_lathe_in("Bollard_Body", prof, paint))
        band = make_mat("Reflective_Red", (0.85, 0.1, 0.1, 1), roughness=0.3)
        objs.append(_lathe_in("Reflective_Band", [(r + 0.03, H - 10), (r + 0.06, H - 9.8), (r + 0.06, H - 7.2), (r + 0.03, H - 7)], band))
        objs.append(_lathe_in("Concrete_Collar", [(0, 0), (r + 3, 0), (r + 3, 0.5), (r + 1.5, 1.4), (0, 1.4)],         # collar finished at grade
                              make_mat("Concrete", (0.68, 0.67, 0.64, 1), roughness=0.9)))
    elif b["kind"] == "removable":
        steel = make_mat("Steel_Dark", (0.25, 0.26, 0.28, 1), roughness=0.4, metallic=0.8)
        prof = [(0, 0), (r, 0), (r, H - 2.0), (r + 0.4, H - 1.6), (r + 0.4, H - 0.6), (r * 0.6, H), (0, H)]
        objs.append(_lathe_in("Bollard_Body", prof, paint))
        objs.append(_lathe_in("Receiver_Sleeve_Flange", [(0, 0), (r + 2.5, 0), (r + 2.5, 0.35), (r + 2.2, 0.6), (0, 0.6)], steel))   # flush receiver set in concrete
        band = make_mat("Reflective_Red", (0.85, 0.1, 0.1, 1), roughness=0.3)
        objs.append(_lathe_in("Reflective_Band", [(r + 0.02, H - 7), (r + 0.05, H - 6.8), (r + 0.05, H - 4.2), (r + 0.02, H - 4)], band))
        objs.append(G.rbox("Lock_Hasp", (1.2 * IN, 0.8 * IN, 1.6 * IN), (0, -(r + 0.3) * IN, 3.5 * IN), steel, bevel=0.4, cuts=3))
    else:
        prof = [(0, 0), (r, 0), (r, H - 2.5)] + [(r - 2.5 + 2.5 * math.cos(t), H - 2.5 + 2.5 * math.sin(t)) for t in (math.pi / 2 * k / 6 for k in range(1, 7))] + [(0, H)]
        objs.append(_lathe_in("Bollard_Body", prof, paint, segs=64))
        band = make_mat("Reflective_White", (0.92, 0.92, 0.9, 1), roughness=0.25)    # 3 in retroreflective tape band
        objs.append(_lathe_in("Reflective_Band", [(r + 0.02, H - 9), (r + 0.06, H - 8.8), (r + 0.06, H - 6.2), (r + 0.02, H - 6)], band, segs=64))
        objs.append(_lathe_in("Footing_Base", [(0, 0), (r + 1.0, 0), (r + 1.0, 0.75), (r, 1.0), (0, 1.0)],
                              make_mat("Concrete", (0.68, 0.67, 0.64, 1), roughness=0.9), segs=64))   # cast base on the footing
    w = (2 * r + (6 if b["kind"] == "steel" else 5 if b["kind"] == "removable" else 0)) * IN
    return objs, (w, w, H * IN), (0, 0, H * IN / 2), {"bollard": bid, "od_in": b["od_in"], "h_in": H}


def cobra_head(name, at, direction, mat, lens):
    """Cobra-head luminaire: smooth superellipsoid shell + flat lens underneath, pointing along `direction` (unit xy)."""
    L, W, Hh = 2.3, 1.1, 0.55
    dx, dy = direction
    c = (at[0] + dx * L * 0.45, at[1] + dy * L * 0.45, at[2])
    shell = G.rbox(f"{name}_Housing", (L, W, Hh), (0, 0, 0), mat, bevel=0.45)
    lens_o = G.rbox(f"{name}_Lens", (L * 0.7, W * 0.75, 0.08), (L * 0.05, 0, -Hh * 0.45), lens, bevel=0.5)
    for o in (shell, lens_o):
        o.rotation_euler.z = math.atan2(dy, dx)
        o.location = c
    return [shell, lens_o]


def build_light(aid, lid):
    s = street.streetlight(lid)
    alu = make_mat("Pole_Aluminum", (0.7, 0.72, 0.74, 1), roughness=0.35, metallic=0.85)
    lens = make_mat("Luminaire_Lens", (1.0, 0.97, 0.88, 1), roughness=0.2, emission=(1.0, 0.95, 0.8, 1), emission_strength=2.0)
    objs = []
    Hm = s["mount_ft"]
    if s["kind"] == "cobra":
        top = Hm + 1.2
        objs.append(lathe("Pole", [(0, 0), (0.33, 0), (0.33, 0.3), (0.28, 0.45), (0.3 * 0.9, 1.2), (0.17, top), (0, top)], alu, segs=40))
        objs.append(lathe("Base_Cover", [(0, 0), (0.6, 0), (0.6, 0.15), (0.55, 1.4), (0.42, 1.7), (0, 1.7)], alu, segs=40))
        dirs = [(0.0, -1.0)] if s["arms"] == 1 else [(0.0, -1.0), (0.0, 1.0)]
        for i, (dx, dy) in enumerate(dirs):
            A = s["arm_ft"]
            pts = [(0, 0, top - 0.6), (dx * A * 0.25, dy * A * 0.25, top + 0.15), (dx * A * 0.6, dy * A * 0.6, top + 0.35), (dx * A, dy * A, Hm + 0.25)]
            objs.append(sweep(f"Arm_{i}", pts, 0.11, alu, segs=20))
            objs += cobra_head(f"Luminaire_{i}", (dx * A, dy * A, Hm), (dx, dy), alu, lens)
        # photocell (NEMA twist-lock on the housing), handhole cover, base plate + 4 anchor bolts with nuts
        for i, (dx, dy) in enumerate(dirs):
            A = s["arm_ft"]
            cx, cy = dx * (A + 2.3 * 0.45), dy * (A + 2.3 * 0.45)
            objs.append(lathe(f"Photocell_{i}", [(0, Hm + 0.25), (0.14, Hm + 0.25), (0.14, Hm + 0.42), (0.12, Hm + 0.5), (0, Hm + 0.53)],
                              lens, segs=32, location=(cx, cy, 0)))
        objs.append(G.rbox("Handhole_Cover", (0.32, 0.05, 0.55), (0, -0.3, 2.3), alu, bevel=0.3))
        objs.append(lathe("Base_Plate", [(0, 0), (0.8, 0), (0.8, 0.1), (0, 0.1)], alu, segs=40))
        for i in range(4):
            a = math.pi / 4 + i * math.pi / 2
            bx, by = 0.68 * math.cos(a), 0.68 * math.sin(a)
            objs.append(lathe(f"Foundation_Anchor_Bolt_{i}", [(0, 0.1), (0.05, 0.1), (0.05, 0.42), (0, 0.42)], alu, segs=32, location=(bx, by, 0)))
            objs.append(G.prism(f"Foundation_Anchor_Bolt_Nut_{i}", [(bx + 0.075 * math.cos(k * math.pi / 3), by + 0.075 * math.sin(k * math.pi / 3)) for k in range(6)],
                                0.1, 0.2, alu, round_ft=0.01))
        reach = s["arm_ft"] + 2.3
        size = (1.3, reach * (2 if s["arms"] == 2 else 1) + 0.6, top + 0.5)
        center = (0, 0 if s["arms"] == 2 else -reach / 2 + 0.3, (top + 0.5) / 2)
    else:
        iron = make_mat("Cast_Iron_Black", (0.06, 0.06, 0.07, 1), roughness=0.45, metallic=0.6)
        glass = make_mat("Lantern_Glass", (1.0, 0.95, 0.85, 1), roughness=0.1, emission=(1.0, 0.9, 0.7, 1), emission_strength=2.5)
        objs.append(lathe("Pole", [(0, 0), (0.55, 0), (0.55, 0.25), (0.42, 0.6), (0.3, 1.6), (0.22, 2.4), (0.24, 2.6), (0.16, 3.2), (0.14, Hm - 1.4),
                                   (0.2, Hm - 1.2), (0.2, Hm - 1.05), (0, Hm - 1.05)], iron, segs=40))
        objs.append(lathe("Lantern_Glass", [(0, Hm - 1.05), (0.42, Hm - 0.95), (0.62, Hm - 0.2), (0.62, Hm + 0.2), (0.5, Hm + 0.6), (0, Hm + 0.6)], glass, segs=40))
        objs.append(lathe("Lantern_Roof", [(0, Hm + 0.55), (0.78, Hm + 0.55), (0.75, Hm + 0.7), (0.3, Hm + 1.1), (0.08, Hm + 1.25), (0.1, Hm + 1.45), (0, Hm + 1.6)], iron, segs=40))
        objs.append(lathe("Base_Collar", [(0, 0), (0.62, 0), (0.62, 0.12), (0, 0.12)], iron, segs=40))
        objs.append(G.rbox("Switch_Photocell_Access", (0.22, 0.05, 0.35), (0, -0.29, 1.9), iron, bevel=0.3))
        objs.append(lathe("Photocell_Eye", [(0, Hm + 1.45), (0.07, Hm + 1.45), (0.07, Hm + 1.55), (0, Hm + 1.58)], glass, segs=32))
        size, center = (1.6, 1.6, Hm + 1.6), (0, 0, (Hm + 1.6) / 2)
    return objs, size, center, {"streetlight": lid, "mount_ft": Hm, "arms": s["arms"]}


def build(aid):
    kind, key = PRODUCTS[aid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    objs, size, center, sheet = {"hydrant": build_hydrant, "bollard": build_bollard, "light": build_light}[kind](aid, key)
    for o in objs:
        parent_to(o, root)
    finish(root, aid, size, center)
    sheet.update({"factory": FACTORY, "standards": ["assets/standards/street_standards.json (NFPA 291, AWWA C502, IES RP-8)"]})
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} street furniture items.")


if __name__ == "__main__":
    main()
