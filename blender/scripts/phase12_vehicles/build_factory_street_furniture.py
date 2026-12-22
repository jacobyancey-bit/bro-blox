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
  "street_light_cobra_30ft", "street_light_cobra_twin_30ft", "street_light_post_top_12ft",
  "street_bike_rack_u", "street_bin_trash_recycle", "street_fountain_hilo", "street_kiosk_wayfinding", "street_bus_shelter",
  "street_signal_cabinet", "street_signal_mast_arm", "street_signal_ped_head", "street_rrfb_beacon",
  "street_catch_basin_curb", "street_crosswalk_ladder", "street_curb_gutter", "street_curb_ramp", "street_sidewalk_5ft"
Demo wave 2 (2026-12-22): amenities / signals / civil from street_standards (refs into parking + traffic standards).
"""

import math
import os
import sys

import bpy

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


# =====================================================================================================================
# Demo wave 2 street line (owner 2026-12-22): amenities, signals and civil pieces from street_standards amenities /
# signals / civil (refs into parking_standards + traffic_standards, read through street.item). Inches via the shared
# inch kit (IK); every builder returns (objs, size_ft, center_ft, sheet) like the hydrant / bollard / light builders.
# =====================================================================================================================
import inch_kit as IK  # noqa: E402


class _P:
    """Parts + ports collector (ports are Port_* empties the game snaps to)."""

    def __init__(self):
        self.objs, self.ports = [], []

    def add(self, *obs):
        for o in obs:
            self.objs += o if isinstance(o, list) else [o]
        return obs[0] if len(obs) == 1 else obs

    def port(self, name, at_in, kind, size=None):
        self.objs.append(add_mount(f"Port_{name}", tuple(v * IN for v in at_in)))
        self.ports.append({"name": name, "kind": kind, "size": size, "at_in": [round(v, 2) for v in at_in]})


def _m(name, rgb, r=0.5, metal=0.0, **kw):
    return make_mat(name, (*rgb, 1), roughness=r, metallic=metal, **kw)


def _concrete():
    return _m("Concrete", (0.68, 0.67, 0.64), 0.9)


def _bbox(objs):
    bpy.context.view_layer.update()
    from mathutils import Vector
    pts = [o.matrix_world @ Vector(c) for o in objs if o.type == "MESH" for c in o.bound_box]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    return tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3))


def _done(p, sheet):
    size, center = _bbox(p.objs)
    sheet["ports"] = p.ports
    return p.objs, size, center, sheet


def _arc_path(x0, x1, z_top, r, y=0.0, z0=0.0, n=8):
    """Inverted-U centreline: up the left leg, round the top with radius r, down the right leg."""
    xl, xr = x0, x1
    pts = [(xl, y, z0), (xl, y, z_top - r)]
    pts += [(xl + r - r * math.cos(t), y, z_top - r + r * math.sin(t)) for t in (math.pi / 2 * k / n for k in range(1, n + 1))]
    pts += [(xr - r + r * math.cos(t), y, z_top - r + r * math.sin(t)) for t in (math.pi / 2 - math.pi / 2 * k / n for k in range(1, n + 1))]
    pts += [(xr, y, z_top - r), (xr, y, z0)]
    out = []
    for q in pts:                                                  # drop coincident points (degenerate sweeps)
        if not out or max(abs(q[i] - out[-1][i]) for i in range(3)) > 1e-4:
            out.append(q)
    return out


# ------------------------------------------------------------------ amenities
def build_bike_rack_u(aid, key):
    s = street.item(key)
    R = s["ref_data"]
    p = _P()
    paint = _m("Rack_Powder_Coat", s["rgb"], 0.45, 0.3)
    steel = _m("Steel_Galv", (0.7, 0.71, 0.72), 0.35, 0.85)
    H, W, r = R["h_in"], s["w_in"], s["tube_od_in"] / 2
    fl = s["flange_in"]
    p.add(IK.tube("Rack_Tube_Inverted_U", _arc_path(-W / 2, W / 2, H, 6.0, z0=fl[2]), r, paint, segs=20))
    for i, x in enumerate((-W / 2, W / 2)):
        p.add(IK.bx(f"Base_Flange_{i}", fl, (x, 0, fl[2] / 2), paint, 0.08))
        for j, (dx, dy) in enumerate(((-2.2, -1.3), (2.2, -1.3), (-2.2, 1.3), (2.2, 1.3))):
            p.add(IK.lz(f"Flange_Wedge_Bolt_{i}{j}", [(0, 0), (0.3, 0), (0.3, 0.35), (0, 0.45)], steel, (x + dx, dy, fl[2]), segs=24))
    p.port("Lock_Point", (0, 0, H * 0.6), "bike_lock", "2 points of contact")
    p.port("Footing", (0, 0, 0), "surface_anchor", f'{s["anchors"] * 2} wedge anchors')
    return _done(p, {"family": "bike_rack", "h_in": H, "spacing_in": R["spacing_in"], "clear_in": R["clear_in"]})


def build_bin_trash_recycle(aid, key):
    s = street.item(key)
    p = _P()
    R, H = s["dia_in"] / 2, s["h_in"]
    lid = _m("Bin_Lid", s["lid_rgb"], 0.45, 0.4)
    dark = _m("Bin_Opening", (0.02, 0.02, 0.02), 0.9)
    liner = _m("Bin_Liner", (0.3, 0.3, 0.3), 0.6, 0.5)
    for c, (can, x) in enumerate(zip(s["cans"], (-R - 2.0, R + 2.0))):
        body = _m(f"Bin_{can}", s["rgb"][can], 0.45, 0.4)
        tag = can.capitalize()
        p.add(IK.lz(f"Base_Ring_{tag}", [(0, 0), (R + 0.5, 0), (R + 0.5, 2.0), (0, 2.0)], body, (x, 0, 0), segs=40))
        p.add(IK.lz(f"Top_Ring_{tag}", [(R - 0.6, 0), (R + 0.5, 0), (R + 0.5, 1.5), (R - 0.6, 1.5)], body, (x, 0, H - 9.5), segs=40))
        sw, st = s["slat_in"]
        slats = []
        for i in range(s["slats"]):
            a = 2 * math.pi * i / s["slats"]
            o = IK.bx(f"S{i}", (sw, st, H - 11.0), (0, 0, 0), body, 0.06)
            o.rotation_euler = (0, 0, a + math.pi / 2)
            o.location = ((x + R * math.cos(a)) * IN, R * math.sin(a) * IN, (2.0 + (H - 11.0) / 2) * IN)
            slats.append(o)
        p.add(IK.merge(f"Body_Slats_{tag}", slats))
        p.add(IK.lz(f"Liner_{tag}", [(0, 0), (R - 1.2, 0), (R - 1.0, H - 10), (0, H - 10)], liner, (x, 0, 1.0), segs=40))
        p.add(IK.lz(f"Dome_Lid_{tag}", [(0, 0), (R + 0.8, 0), (R + 0.8, 1.2), (R * 0.85, 5.5), (R * 0.45, 7.5), (0, 8.0)], lid, (x, 0, H - 8.0), segs=40))
        p.add(IK.rb(f"Deposit_Opening_{tag}", (R * 0.95, 1.0, 4.0), (x, -R * 0.78, s["opening_h_in"] + 1.0), dark, 0.35))
        p.add(IK.bx(f"Label_Plate_{tag}", (6.0, 0.15, 4.0), (x, -R - 0.55, H * 0.55), _m("Label_White", (0.92, 0.92, 0.9), 0.4), 0.05))
        for j in range(3):
            a = 2 * math.pi * j / 3 + math.pi / 2
            p.add(IK.lz(f"Leveling_Foot_{tag}_{j}", [(0, 0), (0.8, 0), (0.8, 0.4), (0, 0.4)], lid, (x + (R - 1) * math.cos(a), (R - 1) * math.sin(a), -0.0), segs=24))
        p.add(IK.lz(f"Ground_Anchor_Plate_{tag}", [(0, 0), (2.5, 0), (2.5, 0.25), (0, 0.25)], liner, (x, 0, 0), segs=24))
    return _done(p, {"family": "litter_recycle", "gal_each": s["gal"], "opening_h_in": s["opening_h_in"], "ada_reach_in": 48})


def build_fountain_hilo(aid, key):
    s = street.item(key)
    p = _P()
    body = _m("Fountain_Powder_Coat", s["rgb"], 0.4, 0.4)
    ss = _m("Stainless", (0.75, 0.76, 0.77), 0.25, 0.9)
    dark = _m("Drain_Dark", (0.03, 0.03, 0.03), 0.8)
    pw, pd = s["pedestal_in"]
    bw, bd = s["bowl_in"]
    p.add(IK.bx("Concrete_Pad", (s["spacing_in"] + 40, 48, 4), (0, -8, 2), _concrete(), 0.3))
    for tag, x, spout in (("Low", -s["spacing_in"] / 2, s["low_spout_in"]), ("High", s["spacing_in"] / 2, s["high_spout_in"])):
        top = spout - 2.5
        p.add(IK.rb(f"Pedestal_{tag}", (pw, pd, top - 4), (x, 0, 4 + (top - 4) / 2), body, 0.25))
        yb = -pd / 2 - bd / 2 + 1.5                               # bowl cantilevers forward over the knee space
        p.add(IK.rb(f"Bowl_Arm_{tag}", (pw * 0.8, bd * 0.6, 3.0), (x, -pd / 2 - bd * 0.25 + 1, top - 3.0), body, 0.25))
        p.add(IK.lz(f"Bowl_{tag}", [(0, 0), (bw * 0.3, 0), (bw / 2, 2.6), (bw / 2 + 0.3, 3.2), (bw / 2 - 0.6, 3.2), (bw * 0.25, 1.2), (0, 1.0)],
                    ss, (x, yb, top - 0.5), segs=48))
        p.add(IK.disc(f"Drain_Grate_{tag}", (x, yb, top + 0.55), 1.1, 0.12, dark, axis="Z", segs=32))
        p.add(IK.lz(f"Bubbler_Spout_{tag}", [(0, 0), (0.5, 0), (0.45, 1.6), (0.3, 2.2), (0, 2.4)], ss, (x, yb + 3.5, top + 0.4), segs=32))
        p.add(IK.disc(f"Push_Button_{tag}", (x, -pd / 2 - bd + 1.6, top - 1.5), 1.0, 0.6, ss, axis="-Y", segs=32))
        if tag == "Low":
            p.add(IK.bx("Knee_Clearance_Apron", (pw * 0.8, 0.3, 2.0), (x, -pd / 2 - bd * 0.25 + 1, s["knee_in"] + 1.0), body, 0.08))
    if s["bottle_filler"]:
        x = s["spacing_in"] / 2
        top = s["high_spout_in"] - 2.5
        p.add(IK.rb("Bottle_Filler_Head", (pw * 0.9, 5.0, 9.0), (x, -pd / 2 + 1.0, top + 16.0), body, 0.3))
        p.add(IK.rb("Bottle_Filler_Mast", (pw * 0.7, 4.0, 13.0), (x, 0, top + 6.5), body, 0.3))
        p.add(IK.lz("Bottle_Filler_Nozzle", [(0, 0), (0.6, 0), (0.6, 0.8), (0, 1.0)], ss, (x, -pd / 2 - 2.0, top + 10.5), segs=32))
        p.add(IK.disc("Bottle_Filler_Sensor", (x, -pd / 2 - 1.5, top + 18.0), 0.4, 0.1, dark, axis="-Y", segs=24))
    p.port("Water_Supply", (0, 0, 0), "pipe_cu", "1/2 in")
    p.port("Drain", (0, 2.0, 0), "pipe_pvc", "1-1/4 in")
    return _done(p, {"family": "drinking_fountain", "low_spout_in": s["low_spout_in"], "high_spout_in": s["high_spout_in"],
                     "knee_in": s["knee_in"], "ada": "602 hi-lo (211.2)", "bottle_filler": s["bottle_filler"]})


def build_kiosk_wayfinding(aid, key):
    s = street.item(key)
    p = _P()
    frame = _m("Kiosk_Frame", s["rgb"], 0.45, 0.4)
    W, D, H = s["w_in"], s["d_in"], s["h_in"]
    pw, ph = s["panel_in"]
    zc = s["panel_center_in"]
    p.add(IK.bx("Base_Plinth", (W + 6, D + 6, 4), (0, 0, 2), _concrete(), 0.3))
    for i, x in enumerate((-W / 2 + 2, W / 2 - 2)):
        p.add(IK.rb(f"Post_{i}", (4, D, H - 4 - s["roof_in"]), (x, 0, 4 + (H - 4 - s["roof_in"]) / 2), frame, 0.25))
    p.add(IK.rb("Panel_Frame", (pw + 2, D - 3, ph + 2), (0, 0, zc), frame, 0.2))
    mp = _m("Map_Panel", (0.88, 0.9, 0.84), 0.35)
    p.add(IK.rb("Map_Panel_Front", (pw, 0.2, ph), (0, -(D - 3) / 2 - 0.1, zc), mp, 0.12))      # thin plates: superellipse (an eased box this thin re-imports flat)
    p.add(IK.rb("Map_Panel_Back", (pw, 0.2, ph), (0, (D - 3) / 2 + 0.1, zc), mp, 0.12))
    blocks = [IK.bx(f"B{i}", (5 + (i % 3) * 2, 0.06, 4 + (i % 2) * 3), (-9 + (i % 4) * 6, -(D - 3) / 2 - 0.22, zc - 12 + (i // 4) * 9), _m("Map_Block", (0.75, 0.82, 0.7), 0.5), 0.02)
              for i in range(12)]
    p.add(IK.merge("Map_Blocks", blocks))
    p.add(IK.disc("You_Are_Here_Dot", (2.0, -(D - 3) / 2 - 0.3, zc + 2.0), 0.9, 0.1, _m("Dot_Red", (0.85, 0.1, 0.1), 0.4), axis="-Y", segs=32))
    p.add(IK.bx("Header_Band", (W - 4, D - 2, 6), (0, 0, H - s["roof_in"] - 3), frame, 0.15))
    p.add(IK.bx("Header_Text_Strip", (W - 10, 0.1, 2.5), (0, -(D - 2) / 2 - 0.05, H - s["roof_in"] - 3), _m("Header_White", (0.92, 0.92, 0.9), 0.4), 0.03))
    p.add(IK.rb("Roof_Cap", (W + 4, D + 4, s["roof_in"]), (0, 0, H - s["roof_in"] / 2), frame, 0.3))
    p.add(IK.rb("Brochure_Holder", (8, 2.5, 10), (W / 2 - 8, -(D - 3) / 2 - 1.3, zc - ph / 2 - 8), _m("Holder_Clear", (0.85, 0.9, 0.92), 0.1, alpha=0.5), 0.2))
    p.port("Footing", (0, 0, 0), "surface_anchor", "4 anchors")
    return _done(p, {"family": "wayfinding", "panel_center_in": zc, "ada": "703.5 + 307"})


def build_bus_shelter(aid, key):
    s = street.item(key)
    p = _P()
    frame = _m("Shelter_Frame", s["rgb"], 0.4, 0.6)
    glass = _m("Shelter_Glass", (0.8, 0.88, 0.9), 0.05, alpha=0.3)
    L, D, H, pt = s["l_in"], s["d_in"], s["h_in"], s["post_in"]
    pad_d, pad_w = s["pad_in"]
    p.add(IK.bx("Shelter_Slab", (L + 24, D + 12, 4), (0, 0, 2), _concrete(), 0.3))
    p.add(IK.bx("Boarding_Pad", (pad_w, pad_d, 4), (-L / 2 + pad_w / 2 + 6, -D / 2 - 6 - pad_d / 2, 2), _concrete(), 0.3))
    for i, (x, y) in enumerate(((-L / 2, D / 2), (L / 2, D / 2), (-L / 2, -D / 2), (L / 2, -D / 2))):
        p.add(IK.bx(f"Post_{i}", (pt, pt, H - 4), (x, y, 4 + (H - 4) / 2), frame, 0.3))
    p.add(IK.rb("Roof_Canopy", (L + 16, D + 16, 5), (0, -2, H + 2.5), frame, 0.25))
    p.add(IK.bx("Roof_Gutter", (L + 16, 3, 3), (0, D / 2 + 8 - 1.5, H + 0.5), frame, 0.2))
    p.add(IK.bx("Downlight_Strip", (L - 20, 1.0, 0.4), (0, 0, H - 0.2), _m("Shelter_Light", (1, 0.96, 0.88), 0.3, emission=(1, 0.95, 0.85, 1), emission_strength=1.5), 0.1))
    gt = s["glass_t_in"]
    p.add(IK.rb("Glass_Panel_Rear", (L - pt, gt, H - 18), (0, D / 2, 12 + (H - 18) / 2), glass, 0.12))
    for i, x in enumerate((-L / 2, L / 2)):
        p.add(IK.rb(f"Glass_Panel_Side_{i}", (gt, D - pt, H - 18), (x, 0, 12 + (H - 18) / 2), glass, 0.12))
        p.add(IK.bx(f"Kick_Rail_Side_{i}", (pt * 0.6, D - pt, 2), (x, 0, 10), frame, 0.15))
    p.add(IK.bx("Kick_Rail_Rear", (L - pt, pt * 0.6, 2), (0, D / 2, 10), frame, 0.15))
    bl, bd, bh = s["bench_in"]
    slats = [IK.bx(f"BS{i}", (bl, 3.2, 1.2), (0, D / 2 - 4 - i * 4.0, 4 + bh), _m("Bench_Slat", (0.45, 0.32, 0.2), 0.6), 0.2) for i in range(4)]
    p.add(IK.merge("Bench_Seat_Slats", slats))
    for i, x in enumerate((-bl / 2 + 4, 0, bl / 2 - 4)):
        p.add(IK.bx(f"Bench_Leg_{i}", (2, bd - 2, bh - 0.6), (x, D / 2 - bd / 2 - 1, 4 + (bh - 0.6) / 2), frame, 0.2))
    p.add(IK.bx("Bench_Armrest_Mid", (1.5, bd * 0.7, 6), (0, D / 2 - bd / 2 - 1, 4 + bh + 3.5), frame, 0.3))
    p.add(IK.bx("Schedule_Case", (24, 1.5, 36), (L / 2 - 20, D / 2 - 1.5, 54), frame, 0.2))
    p.add(IK.rb("Schedule_Poster", (21, 0.1, 33), (L / 2 - 20, D / 2 - 2.3, 54), _m("Poster", (0.9, 0.9, 0.84), 0.4), 0.12))
    p.add(IK.bx("Route_Sign_Blade", (18, 0.4, 12), (-L / 2 - 10, -D / 2, H - 14), _m("Route_Blue", (0.1, 0.3, 0.65), 0.4), 0.1))
    p.add(IK.bx("Route_Sign_Arm", (10, 1.0, 1.0), (-L / 2 - 4, -D / 2, H - 7), frame, 0.2))
    cw, cd = s["clear_in"]
    p.add(IK.rb("Accessible_Clear_Space_Marker", (cw, cd, 0.06), (L / 2 - pt - cw / 2 - 6, D / 2 - cd / 2 - 4, 4.03), _m("Clear_Space_Blue", (0.2, 0.35, 0.7), 0.7), 0.12))
    p.port("Boarding_Pad", (-L / 2 + pad_w / 2 + 6, -D / 2 - 6 - pad_d / 2, 4), "bus_stop", f"{pad_d} x {pad_w} in")
    p.port("Power", (L / 2, D / 2, 0), "conduit", "120 V lighting")
    return _done(p, {"family": "bus_shelter", "clear_space_in": s["clear_in"], "boarding_pad_in": s["pad_in"], "ada": "810.2-810.3"})


# ------------------------------------------------------------------ signals
def build_signal_cabinet(aid, key):
    s = street.item(key)
    p = _P()
    alu = _m("Cabinet_Aluminum", s["rgb"], 0.4, 0.7)
    dark = _m("Louver_Dark", (0.1, 0.1, 0.1), 0.6)
    W, D, H = s["w_in"], s["d_in"], s["h_in"]
    pw, pd, pt = s["pad_in"]
    p.add(IK.bx("Concrete_Pad", (pw, pd, pt), (0, 0, pt / 2), _concrete(), 0.4))
    p.add(IK.bx("Cabinet_Body", (W, D, H), (0, 0, pt + H / 2), alu, 0.4))
    p.add(IK.rb("Rain_Hood_Top", (W + 2, D + 2, 2), (0, 0, pt + H + 1), alu, 0.2))
    p.add(IK.rb("Main_Door", (W - 4, 0.3, H - 4), (0, -D / 2 - 0.15, pt + H / 2), alu, 0.12))      # its edge reads as the seam
    p.add(IK.rb("Door_Handle", (1.2, 1.5, 6), (W / 2 - 5, -D / 2 - 0.9, pt + H / 2), _m("Handle_Steel", (0.6, 0.6, 0.6), 0.3, 0.9), 0.3))
    p.add(IK.bx("Police_Panel_Door", (8, 0.3, 10), (-W / 2 + 9, -D / 2 - 0.3, pt + H * 0.62), alu, 0.08))
    p.add(IK.disc("Police_Panel_Lock", (-W / 2 + 9, -D / 2 - 0.45, pt + H * 0.62 - 3), 0.5, 0.2, _m("Handle_Steel", (0.6, 0.6, 0.6), 0.3, 0.9), axis="-Y", segs=24))
    louvers = [IK.bx(f"L{i}", (W - 12, 0.5, 0.6), (0, -D / 2 - 0.25, pt + 6 + i * 1.4), dark, 0.1) for i in range(6)]
    p.add(IK.merge("Vent_Louvers", louvers))
    for i, x in enumerate((-W / 2 + 4, W / 2 - 4)):
        p.add(IK.tube(f"Lifting_Eye_{i}", [(x - 1.2, 0, pt + H + 2), (x - 1.2, 0, pt + H + 3.6), (x + 1.2, 0, pt + H + 3.6), (x + 1.2, 0, pt + H + 2)], 0.3, alu, segs=12))
    for i, (x, y) in enumerate(((-W / 2 + 3, -D / 2 + 3), (W / 2 - 3, -D / 2 + 3), (-W / 2 + 3, D / 2 - 3), (W / 2 - 3, D / 2 - 3))):
        p.add(IK.lz(f"Pad_Bolt_Nut_{i}", [(0, 0), (0.6, 0), (0.6, 0.6), (0, 0.7)], _m("Handle_Steel", (0.6, 0.6, 0.6), 0.3, 0.9), (x, y, pt), segs=24))
    for i, x in enumerate((-8, 8)):
        p.add(IK.tube(f"Conduit_Sweep_{i}", [(x, pd / 2 + 1.2, pt + 4), (x, pd / 2 + 1.2, 1.2), (x, pd / 2 + 2.5, 0.5)], 1.0,
                      _m("Conduit_PVC", (0.5, 0.5, 0.5), 0.6), segs=16))            # sweeps up the back of the pad (below grade is the trench)
    p.port("Power", (-8, pd / 2 + 2.5, 0), "conduit", "120 V from the meter pedestal")
    p.port("Signal_Cable", (8, pd / 2 + 2.5, 0), "conduit", "signal + detector cables")
    return _done(p, {"family": "signal_cabinet", "class": "NEMA TS 2 base-mount", "pad_in": s["pad_in"]})


def _signal_head(p, tag, x, y, z_bottom, lens, mats, border_in):
    """3-section vertical vehicle head: housing, visors, lenses (red top), backplate with a yellow retroreflective border."""
    sec = lens + 2.0
    Hh = sec * 3
    zc = z_bottom + Hh / 2
    p.add(IK.bx(f"Signal_Housing_{tag}", (lens + 2.0, 8.0, Hh), (x, y, zc), mats["housing"], 0.4))
    p.add(IK.bx(f"Signal_Backplate_{tag}", (lens + 12.0, 0.4, Hh + 10.0), (x, y + 4.3, zc), mats["housing"], 0.08))
    bw = border_in
    bp = [IK.bx(f"BB{i}", sz, at, mats["border"], 0.05) for i, (sz, at) in enumerate((
        ((lens + 12.0, 0.1, bw), (x, y + 4.05, zc + (Hh + 10) / 2 - bw / 2)), ((lens + 12.0, 0.1, bw), (x, y + 4.05, zc - (Hh + 10) / 2 + bw / 2)),
        ((bw, 0.1, Hh + 10.0), (x - (lens + 12) / 2 + bw / 2, y + 4.05, zc)), ((bw, 0.1, Hh + 10.0), (x + (lens + 12) / 2 - bw / 2, y + 4.05, zc))))]
    p.add(IK.merge(f"Signal_Backplate_Border_{tag}", bp))
    for i, col in enumerate(("red", "yellow", "green")):
        z = z_bottom + Hh - sec * (i + 0.5)
        p.add(IK.disc(f"Signal_Lens_{col.capitalize()}_{tag}", (x, y - 4.0, z), lens / 2 - 0.3, 0.6, mats[col], axis="-Y", segs=32))
        visor = IK.ly(f"Signal_Visor_{col.capitalize()}_{tag}", [(lens / 2 - 0.1, 0), (lens / 2 + 0.3, 0), (lens / 2 + 0.3, 7.0), (lens / 2 + 0.1, 7.0)],
                      mats["housing"], (x, y - 11.0, z), segs=32)
        p.add(visor)


def _signal_mats():
    return {"housing": _m("Signal_Housing_Black", (0.05, 0.05, 0.05), 0.5),
            "border": _m("Retroreflective_Yellow", (0.95, 0.8, 0.1), 0.3),
            "red": _m("Lens_Red", (0.9, 0.08, 0.05), 0.2, emission=(1, 0.1, 0.05, 1), emission_strength=2.0),
            "yellow": _m("Lens_Yellow", (0.6, 0.45, 0.05), 0.2),
            "green": _m("Lens_Green", (0.05, 0.4, 0.2), 0.2)}


def build_signal_mast_arm(aid, key):
    s = street.item(key)
    p = _P()
    steel = _m("Pole_Galv", s["rgb"], 0.4, 0.8)
    Hp = s["pole_h_ft"] * 12
    rb = s["pole_dia_in"] / 2
    p.add(IK.lz("Base_Plate", [(0, 0), (12, 0), (12, 1.5), (0, 1.5)], steel, (0, 0, 0), segs=40))
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        p.add(IK.lz(f"Foundation_Bolt_Nut_{i}", [(0, 0), (1.0, 0), (1.0, 1.0), (0.6, 2.4), (0, 2.6)], steel, (9.5 * math.cos(a), 9.5 * math.sin(a), 1.5), segs=24))
    p.add(IK.lz("Pole_Shaft", [(0, 0), (rb, 0), (rb * 0.72, Hp), (0, Hp)], steel, (0, 0, 1.5), segs=40))
    p.add(IK.lz("Pole_Cap", [(0, 0), (rb * 0.75, 0), (rb * 0.75, 1.0), (0, 2.5)], steel, (0, 0, Hp + 1.5), segs=40))
    p.add(IK.bx("Handhole_Cover", (4, 0.5, 8), (0, -rb - 0.2, 18), steel, 0.2))
    za = (s["head_clear_ft"] * 12) + 40 + 14                      # arm above the heads' hangers
    A = s["arm_ft"] * 12
    path = [(0, 0, za - 6), (0, -rb, za), (0, -A * 0.3, za + 10), (0, -A * 0.7, za + 14), (0, -A, za + 12)]
    p.add(IK.tube("Mast_Arm", path, 3.5, steel, segs=20))
    p.add(IK.bx("Arm_Clamp_Plate", (9, 2, 14), (0, -rb - 1, za - 2), steel, 0.3))
    mats = _signal_mats()
    zb = s["head_clear_ft"] * 12
    for i in range(s["heads"]):
        y = -A * (0.45 + 0.25 * i)
        p.add(IK.tube(f"Head_Hanger_{i}", [(0, y, za + 10 + 2 * i), (0, y, zb + (s["lens_in"] + 2) * 3 + 1)], 0.8, steel, segs=12))
        _signal_head(p, str(i), 0, y, zb, s["lens_in"], mats, s["backplate_border_in"])
    p.add(IK.bx("Street_Name_Sign", (72, 0.3, 12), (0, -A * 0.22, za + 3), _m("Sign_Green", (0.05, 0.35, 0.2), 0.4), 0.1))
    p.add(IK.lz("Preemption_Receiver", [(0, 0), (1.5, 0), (1.5, 4), (0, 4.5)], mats["housing"], (0, -A * 0.18, za - 8), segs=32))
    p.port("Power", (0, 0, 0), "conduit", "signal cable from the cabinet")
    p.port("Foundation", (0, 0, 0), "anchor_bolts", "4 x 1-1/2 in")
    return _done(p, {"family": "signal_mast_arm", "heads": s["heads"], "lens_in": s["lens_in"], "head_clearance_ft": s["head_clear_ft"],
                     "arm_ft": s["arm_ft"], "mutcd": "4D.15 / 4D.12"})


def build_signal_ped_head(aid, key):
    s = street.item(key)
    p = _P()
    post = _m("Ped_Post", s["rgb"], 0.45, 0.6)
    mats = _signal_mats()
    Hp = s["post_h_ft"] * 12
    r = s["post_dia_in"] / 2
    p.add(IK.lz("Breakaway_Base", [(0, 0), (6, 0), (6, 1.0), (4, 6), (r + 0.4, 9), (0, 9)], post, (0, 0, 0), segs=40))
    p.add(IK.lz("Post", IK.cyl_prof(r, Hp - 9, 0.4), post, (0, 0, 9), segs=32))
    w, d, h = s["head_in"]
    zb = s["head_bottom_ft"] * 12
    p.add(IK.bx("Ped_Head_Housing", (w, d, h), (0, -r - d / 2, zb + h / 2), mats["housing"], 0.4))
    p.add(IK.bx("Ped_Head_Visor", (w + 1, 6, 0.4), (0, -r - d - 3, zb + h + 0.1), mats["housing"], 0.1))
    for i, (x, z) in enumerate(((-w / 2 + 0.6, zb + h / 2), (w / 2 - 0.6, zb + h / 2))):
        p.add(IK.bx(f"Ped_Head_Visor_Side_{i}", (0.4, 6, h), (x, -r - d - 3, z), mats["housing"], 0.1))
    hand = _m("Ped_Hand_Orange", (1.0, 0.45, 0.05), 0.3, emission=(1, 0.45, 0.05, 1), emission_strength=2.0)
    p.add(IK.bx("Display_Hand_Walk", (w * 0.42, 0.2, h * 0.75), (-w * 0.24, -r - d - 0.1, zb + h / 2), hand, 0.1))
    p.add(IK.bx("Display_Countdown", (w * 0.36, 0.2, h * 0.5), (w * 0.24, -r - d - 0.1, zb + h / 2), hand, 0.1))
    p.add(IK.bx("Clamp_Bands", (r * 2 + 1, r * 2 + 1, 1.5), (0, 0, zb + 3), post, 0.3))
    zbt = s["button_h_in"]
    p.add(IK.rb("APS_Button_Housing", (5, 3, 10), (0, -r - 1.5, zbt + 2), _m("APS_Yellow", (0.9, 0.75, 0.1), 0.45), 0.3))
    p.add(IK.disc("APS_Push_Button", (0, -r - 3.0, zbt), 1.0, 0.4, post, axis="-Y", segs=32))
    p.add(IK.bx("APS_Tactile_Arrow", (1.6, 0.3, 0.5), (0, -r - 3.5, zbt), _m("Arrow_Black", (0.05, 0.05, 0.05), 0.5), 0.1))
    p.add(IK.merge("APS_Speaker_Grille", [IK.fx(f"G{i}", (2.6, 0.05, 0.15), (0, -r - 3.02, zbt + 3.2 + i * 0.35), mats["housing"]) for i in range(4)]))
    p.add(IK.bx("Push_Button_Sign_R10_3", (9, 0.15, 12), (0, -r - 0.2, zbt + 14), _m("Sign_White", (0.95, 0.95, 0.93), 0.35), 0.06))
    p.port("Cable", (0, 0, 0), "conduit", "ped signal + APS cable")
    return _done(p, {"family": "ped_signal", "head_bottom_ft": s["head_bottom_ft"], "button_h_in": zbt, "mutcd": "4I + 4K (APS)"})


def build_rrfb_beacon(aid, key):
    s = street.item(key)
    p = _P()
    post = _m("RRFB_Post", s["rgb"], 0.35, 0.85)
    Hp = s["post_h_ft"] * 12
    r = s["post_dia_in"] / 2
    p.add(IK.lz("Breakaway_Base", [(0, 0), (6, 0), (6, 1.0), (4, 6), (r + 0.4, 9), (0, 9)], post, (0, 0, 0), segs=40))
    p.add(IK.lz("Post", IK.cyl_prof(r, Hp - 9, 0.4), post, (0, 0, 9), segs=32))
    sg = street.spec()["signs"][s["sign"]]
    W = sg["w"]
    zs = s["sign_bottom_ft"] * 12 + 12 + W * 0.7071                # diamond centre above the plaque + lights
    yel = _m("Sign_Yellow", (0.95, 0.8, 0.1), 0.35)
    blk = _m("Sign_Black", (0.03, 0.03, 0.03), 0.5)
    for tag, half, m, y in (("Sign_W11_2", W * 0.7071, yel, -r - 0.3), ("Sign_W11_2_Border", W * 0.7071 - 0.6, blk, -r - 0.45)):
        pts = [(0, half), (-half, 0), (0, -half), (half, 0)]
        o = IK.prism(tag, pts, 0, 0.12 if "Border" not in tag else 0.04, m, bevel=0.03)
        o.rotation_euler = (math.radians(90), 0, 0)
        o.location = (0, y * IN, zs * IN)
        p.add(o)
    p.add(IK.bx("Sign_Pedestrian_Symbol", (5, 0.06, 14), (0, -r - 0.52, zs), yel, 0.05))
    lw, lh = s["light_in"]
    zl = s["sign_bottom_ft"] * 12 + 8.5
    p.add(IK.rb("Light_Bar_Housing", (2 * lw + 8, 4, lh + 3), (0, -r - 2, zl), blk, 0.25))
    amber = _m("RRFB_Amber", (1.0, 0.7, 0.05), 0.2, emission=(1, 0.65, 0.05, 1), emission_strength=3.0)
    for i, x in enumerate((-(lw / 2 + 1.5), lw / 2 + 1.5)):
        p.add(IK.bx(f"Beacon_Lamp_{'L' if i == 0 else 'R'}", (lw, 0.4, lh), (x, -r - 4.2, zl), amber, 0.1))
    p.add(IK.bx("Plaque_W16_7P", (24, 0.12, 12), (0, -r - 0.3, s["sign_bottom_ft"] * 12 + 0.0), yel, 0.06))
    p.add(IK.bx("Plaque_Arrow", (14, 0.06, 3), (0, -r - 0.4, s["sign_bottom_ft"] * 12), blk, 0.05))
    sw, sd = s["solar_in"]
    sol = IK.bx("Solar_Panel", (sw, sd, 1.4), (0, 0, 0), _m("Solar_Cell", (0.05, 0.08, 0.2), 0.2, 0.5), 0.2)
    sol.rotation_euler = (math.radians(-35), 0, 0)
    sol.location = (0, (r + 4) * IN, (Hp + 4) * IN)
    p.add(sol)
    p.add(IK.bx("Solar_Bracket", (2, r + 4, 2), (0, (r + 4) / 2, Hp + 1), post, 0.2))
    p.add(IK.rb("Battery_Controller_Box", (9, 6, 14), (0, r + 3, Hp - 28), post, 0.25))
    zb = s["button_h_in"]
    p.add(IK.rb("Push_Button_Housing", (5, 3, 9), (0, -r - 1.5, zb), _m("APS_Yellow", (0.9, 0.75, 0.1), 0.45), 0.3))
    p.add(IK.disc("Push_Button", (0, -r - 3.0, zb), 1.0, 0.4, blk, axis="-Y", segs=32))
    p.add(IK.bx("Push_Button_Sign_R10_25", (9, 0.15, 12), (0, -r - 0.2, zb + 12), _m("Sign_White", (0.95, 0.95, 0.93), 0.35), 0.06))
    p.port("Footing", (0, 0, 0), "anchor_bolts", "breakaway base")
    return _done(p, {"family": "rrfb", "lights_in": s["light_in"], "sign": sg["code"], "power": "solar + battery", "mutcd": "4L"})


# ------------------------------------------------------------------ civil
def build_catch_basin_curb(aid, key):
    s = street.item(key)
    p = _P()
    con = _concrete()
    iron = _m("Cast_Iron", (0.12, 0.12, 0.13), 0.55, 0.6)
    T = s["throat_ft"] * 12
    gw, gl = s["grate_in"]
    bw, bd, bh = s["box_in"]
    dep = s["depression_in"]
    ch = s["opening_h_in"]
    # precast box below the gutter (top at -dep), walls 6 in
    for i, (sz, at) in enumerate((((bw + 12, 6, bh), (0, -bd / 2 - 3, -dep - bh / 2)), ((bw + 12, 6, bh), (0, bd / 2 + 3, -dep - bh / 2)),
                                  ((6, bd, bh), (-bw / 2 - 3, 0, -dep - bh / 2)), ((6, bd, bh), (bw / 2 + 3, 0, -dep - bh / 2)))):
        p.add(IK.bx(f"Box_Wall_{i}", sz, at, con, 0.3))
    p.add(IK.bx("Box_Floor_Sump", (bw + 12, bd + 12, 6), (0, 0, -dep - bh - 3), con, 0.3))
    p.add(IK.ly("Outlet_Pipe_Stub", IK.cyl_prof(s["outlet_in"] / 2 + 1, 18, 0.5), con, (0, bd / 2 + 6, -dep - bh + 10), segs=32))
    for i in range(3):
        p.add(IK.tube(f"Manhole_Step_{i}", [(bw / 2 - 1, -6, -dep - 14 - i * 12), (bw / 2 - 5, -6, -dep - 14 - i * 12), (bw / 2 - 5, 6, -dep - 14 - i * 12),
                                            (bw / 2 - 1, 6, -dep - 14 - i * 12)], 0.5, iron, segs=12))
    # gutter apron flush at grade, depressed toward the grate; grate + frame in the gutter (road side, -Y), curb hood (+Y)
    apron = IK.prism("Gutter_Apron_Rim", [(-T / 2 - 24, -gl / 2 - 6), (T / 2 + 24, -gl / 2 - 6), (T / 2 + 24, gl / 2), (-T / 2 - 24, gl / 2)], -dep, dep, con, bevel=0.2)
    p.add(apron)
    p.add(IK.bx("Gutter_Lip_Rim", (T + 48, 2.0, 0.5), (0, -gl / 2 - 7.0, 0.0), con, 0.15))     # flush with the road at the gutter edge
    p.add(IK.bx("Grate_Frame_Rim", (gl + 3, gw + 3, 1.5), (0, -gw / 2 + 6, -dep + 0.25), iron, 0.15))
    bars = [IK.bx(f"GB{i}", (1.0, gw - 1, 1.2), (-gl / 2 + 2 + i * ((gl - 4) / 11), -gw / 2 + 6, -dep + 0.4), iron, 0.15) for i in range(12)]
    p.add(IK.merge("Grate_Bars", bars))
    p.add(IK.bx("Grate_Cross_Bar", (gl - 1, 1.2, 1.2), (0, -gw / 2 + 6, -dep + 0.4), iron, 0.15))
    p.add(IK.bx("Curb_Hood_Top", (T + 12, 18, 6), (0, gl / 2 + 9 - 6, ch + 3), con, 0.4))
    p.add(IK.bx("Curb_Hood_Back", (T + 12, 8, ch + 6), (0, gl / 2 + 14, (ch + 6) / 2 - dep), con, 0.3))
    p.add(IK.fx("Throat_Opening_Shadow", (T, 0.2, ch - 0.5), (0, gl / 2 - 1.9, ch / 2), _m("Throat_Dark", (0.02, 0.02, 0.02), 0.9)))
    p.add(IK.bx("Curb_Hood_Steel_Angle", (T + 6, 1.5, 1.5), (0, gl / 2 - 1.5, ch + 0.25), iron, 0.1))
    p.add(IK.bx("Stencil_No_Dumping_Plate", (6, 0.2, 3), (0, gl / 2 - 3.3, ch + 3), _m("Stencil_Blue", (0.15, 0.35, 0.7), 0.4), 0.05))
    p.port("Outlet", (0, bd / 2 + 24, -dep - bh + 10), "pipe_rcp", f'{s["outlet_in"]} in')
    p.port("Curb_Line", (0, gl / 2, 0), "curb_face", "6 in curb")
    return _done(p, {"family": "curb_inlet", "throat_ft": s["throat_ft"], "grate_in": s["grate_in"], "hec22": True})


def build_crosswalk_ladder(aid, key):
    s = street.item(key)
    c = s["ref_data"]
    p = _P()
    tp = _m("Thermoplastic_White", (0.95, 0.95, 0.92), 0.55)
    cont = c["crosswalk_types"]["continental"]
    bw, gap = cont["bar_w_in"], cont["bar_gap_in"]
    road = s["road_w_ft"] * 12
    n = int((road + gap) // (bw + gap))
    span = n * bw + (n - 1) * gap
    L = c["crosswalk_w_ft"] * 12
    t = s["thickness_in"]
    for i in range(n):
        x = -span / 2 + bw / 2 + i * (bw + gap)
        p.add(IK.bx(f"Crosswalk_Bar_{i:02d}", (bw, L, 0.5), (x, 0, t - 0.25), tp, 0.125))    # 1/2 in solid set in the pavement, 90 mil proud
    p.port("Ramp_A", (-road / 2, 0, 0), "curb_ramp", "crosswalk end")
    p.port("Ramp_B", (road / 2, 0, 0), "curb_ramp", "crosswalk end")
    return _done(p, {"family": "crosswalk", "bars": n, "bar_w_in": bw, "gap_in": gap, "w_ft": c["crosswalk_w_ft"], "mutcd": "3B.18"})


def _profile_x(name, prof_yz, length, mat, x0=0.0, bevel=0.15):
    """Extrude a (y, z) inch profile along +X from x0 by length (curb + gutter sections)."""
    o = IK.prism(name, [(-z, y) for y, z in prof_yz], 0, length, mat, bevel)
    o.rotation_euler = (0, math.radians(90), 0)                   # prism +Z -> +X; outline x = -z, y = y
    o.location = (x0 * IN, 0, 0)
    return o


def build_curb_gutter(aid, key):
    s = street.item(key)
    p = _P()
    con = _concrete()
    L = s["len_ft"] * 12
    g, ch, ct = s["gutter_in"], s["curb_h_in"], s["curb_top_in"]
    drop = g * s["pan_slope"]
    prof = [(-g, 0), (0, -drop), (0.6, ch - drop - 0.5), (1.4, ch - drop), (ct, ch - drop), (ct, -6), (-g, -6)]
    seg = (L - 1.0) / 2
    for i in range(2):
        p.add(_profile_x(f"Curb_Gutter_Section_{i}", prof, seg, con, -L / 2 + i * (seg + 0.5)))
    p.add(_profile_x("Expansion_Joint_Filler", [(y, z) for y, z in prof], 0.5, _m("Joint_Filler", (0.12, 0.1, 0.08), 0.9), -L / 2 + seg, bevel=0.05))
    p.port("Gutter_Line", (0, 0, -drop), "gutter_flowline", f"{s['pan_slope']} pan")
    p.port("Back_Of_Curb", (0, ct, ch - drop), "sidewalk_edge", "walk or planting strip")
    return _done(p, {"family": "curb_gutter", "curb_h_in": ch, "gutter_in": g, "len_ft": s["len_ft"]})


def _wedge(name, top_in, z_bottom_in, mat, bevel=0.1):
    """Solid under a 4-point top surface (x, y, z inches) down to a flat bottom (sloped flares, wedges); eased + smooth."""
    import bmesh
    bm = bmesh.new()
    tv = [bm.verts.new(tuple(v * IN for v in q)) for q in top_in]
    bv = [bm.verts.new((q[0] * IN, q[1] * IN, z_bottom_in * IN)) for q in top_in]
    n = len(top_in)
    bm.faces.new(tv)
    bm.faces.new(bv[::-1])
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bv[i], bv[j], tv[j], tv[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    m = ob.modifiers.new("Ease", "BEVEL")
    m.width = bevel * IN
    m.segments = 3
    m.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=m.name)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return ob


def build_curb_ramp(aid, key):
    s = street.item(key)
    R = s["ref_data"]
    p = _P()
    con = _concrete()
    W = R["width_min_in"]
    h = s["curb_h_in"]
    run = h / R["running_slope_max"]
    flare = h / R["flare_slope_max"]
    land = R["landing_in"][1]
    t = s["slab_t_in"]
    # ramp wedge: bottom at the gutter (y = 0, z = 0) up to the landing (y = run, z = h); flares either side
    ramp = IK.prism("Ramp_Run", [(0, 0), (run, h), (run, -t), (0, -t)], -W / 2, W, con, bevel=0.15)
    ramp.rotation_euler = (math.radians(90), 0, math.radians(90))
    p.add(ramp)
    for i, sgn in enumerate((-1, 1)):
        xs = sgn * W / 2                                           # flare rises 1:10 along the curb line, meets the walk at h
        top = [(xs, 0, 0), (xs + sgn * flare, 0, h), (xs + sgn * flare, run, h), (xs, run, h)]
        p.add(_wedge(f"Flare_{'L' if i == 0 else 'R'}", top, -t, con))
    p.add(IK.bx("Top_Landing", (W, land, t), (0, run + land / 2, h - t / 2), con, 0.2))
    dw = R["detectable_warning"]
    dd = dw["depth_in"]
    dm = dw["domes_in"]
    yel = _m("Detectable_Warning_Yellow", (0.92, 0.75, 0.1), 0.5)
    sl = math.atan(R["running_slope_max"])
    pad = IK.bx("Detectable_Warning_Pad", (W - 2, dd, 0.25), (0, 0, 0), yel, 0.06)
    pad.rotation_euler = (sl, 0, 0)
    y0 = 1.0 + dd / 2
    pad.location = (0, y0 * IN, (y0 * R["running_slope_max"] + 0.15) * IN)
    p.add(pad)
    domes = []
    nx, ny = int((W - 4) // dm["spacing"]), int((dd - 2) // dm["spacing"])
    for i in range(nx):
        for j in range(ny):
            x = -(nx - 1) * dm["spacing"] / 2 + i * dm["spacing"]
            y = 1.0 + 1.0 + dm["spacing"] / 2 + j * dm["spacing"]
            o = lathe("D", [(0, 0), (dm["dia_base"] / 2 * IN, 0), (dm["dia_base"] * 0.3 * IN, dm["h"] * IN), (0, dm["h"] * IN)], yel, segs=32)
            o.location = (x * IN, y * IN, (y * R["running_slope_max"] + 0.27) * IN)
            o.data.polygons.foreach_set("use_smooth", [False] * len(o.data.polygons))   # truncated cones: honest flats, few tris
            domes.append(o)
    p.add(IK.merge("Truncated_Domes", domes))
    p.add(_profile_x("Gutter_Pan", [(-24, 0), (0, -2), (0, -8), (-24, -8)], W + 2 * flare, con, -(W / 2 + flare), bevel=0.1))
    p.port("Crosswalk", (0, -12, 0), "crosswalk", "ramp bottom")
    p.port("Sidewalk", (0, run + land, h), "sidewalk", f"{W} in walk")
    return _done(p, {"family": "curb_ramp", "running_slope": R["running_slope_max"], "cross_slope": R["cross_slope_max"], "width_in": W,
                     "flare_slope": R["flare_slope_max"], "domes": nx * ny, "ada": "406 + 705, PROWAG R304"})


def build_sidewalk_5ft(aid, key):
    s = street.item(key)
    R = s["ref_data"]
    p = _P()
    con = _concrete()
    W = R["residential_w_ft"] * 12
    L = s["len_ft"] * 12
    t = s["t_in"]
    J = R["joints_ft"] * 12
    n = int(L // J)
    cs = math.atan(R["cross_slope_max"])
    for i in range(n):
        o = IK.bx(f"Sidewalk_Panel_{i}", (J - 0.25, W, t), (0, 0, 0), con, 0.2)
        o.rotation_euler = (cs, 0, 0)                             # 2% cross slope toward the street (-Y)
        o.location = ((-L / 2 + J / 2 + i * J) * IN, 0, (t / 2 + W / 2 * R["cross_slope_max"]) * IN)
        p.add(o)
    joints = [IK.bx(f"J{i}", (0.25, W - 0.5, t - 0.6), (-L / 2 + (i + 1) * J, 0, t / 2 + W / 2 * R["cross_slope_max"] - 0.4), _m("Joint_Dark", (0.35, 0.34, 0.32), 0.9), 0.05)
              for i in range(n - 1)]
    p.add(IK.merge("Control_Joints", joints))
    for i, x in enumerate((-L / 2, L / 2)):
        p.add(IK.bx(f"Expansion_Joint_{i}", (0.5, W, t), (x, 0, t / 2 + W / 2 * R["cross_slope_max"]), _m("Joint_Filler", (0.12, 0.1, 0.08), 0.9), 0.05))
    p.port("Walk_Start", (-L / 2, 0, t), "sidewalk", f"{W} in")
    p.port("Walk_End", (L / 2, 0, t), "sidewalk", f"{W} in")
    return _done(p, {"family": "sidewalk", "w_ft": R["residential_w_ft"], "t_in": t, "joints_ft": R["joints_ft"], "cross_slope": R["cross_slope_max"]})


WAVE2 = {"bike_rack_u": build_bike_rack_u, "bin_trash_recycle": build_bin_trash_recycle, "fountain_hilo": build_fountain_hilo,
         "kiosk_wayfinding": build_kiosk_wayfinding, "bus_shelter": build_bus_shelter, "signal_cabinet": build_signal_cabinet,
         "signal_mast_arm": build_signal_mast_arm, "signal_ped_head": build_signal_ped_head, "rrfb_beacon": build_rrfb_beacon,
         "catch_basin_curb": build_catch_basin_curb, "crosswalk_ladder": build_crosswalk_ladder, "curb_gutter": build_curb_gutter,
         "curb_ramp": build_curb_ramp, "sidewalk_5ft": build_sidewalk_5ft}


def build(aid):
    kind, key = PRODUCTS[aid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    fn = {"hydrant": build_hydrant, "bollard": build_bollard, "light": build_light}.get(kind) or WAVE2[kind]
    objs, size, center, sheet = fn(aid, key)
    for o in objs:
        parent_to(o, root)
    finish(root, aid, size, center)
    sheet.update({"factory": FACTORY, "standards": ["assets/standards/street_standards.json (NFPA 291, AWWA C502, IES RP-8, MUTCD 4D/4I/4L, ADA 406/602/705/810, HEC-22)"]})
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
