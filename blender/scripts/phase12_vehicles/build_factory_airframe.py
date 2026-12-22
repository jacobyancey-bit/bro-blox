"""
Hearth & Beam - airframe factory (industrial.aerospace line; golden rule G1, night backlog "aerospace").

Light-aircraft CLASS archetypes from assets/standards/aero_standards.json (rounded, no copied designs, L2). Nothing on
the airframe is a free guess:
  wing      NACA 4-digit section lofted from root/tip chord of the class planform (span, area, taper), dihedral,
            2 deg washout; root LE placed by aero.layout() so the pilot-only..full CG range is centred on 25% MAC
  tail      horizontal/vertical areas from tail volume coefficients (aero.tail(): Vh, Vv, arm)
  gear      tricycle mains just aft of the full-load CG, nose leg under the engine; glider monowheel at the CG;
            tires are the TRA size of the class (aero_parts.wheel, same part as the landing_gear factory)
  prop      diameter of the engine class (aero_parts.prop); tractor props clear the ground by >= 0.75 ft
  ultralight Part 103 pusher on a tail boom: the engine block is the aero_engine factory part
Game frame: feet, +Z up, nose toward -Y; origin on the ground under the nose (finish() recentres the collider).
"""

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_beveled_box  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import aero  # noqa: E402
import aero_parts as ap  # noqa: E402

FACTORY = "airframe"
PRODUCTS = {"aero_plane_trainer_2": "trainer_2", "aero_plane_highwing_4": "highwing_4",
            "aero_plane_lowwing_4": "lowwing_4", "aero_plane_ultralight": "ultralight", "aero_plane_glider": "glider"}
IN = 1 / 12.0

# fuselage section tables: (fraction of length, half-width / D, half-height / D, centre offset / D)
CABIN = [(0.0, 0.16, 0.16, -0.04), (0.025, 0.33, 0.34, -0.02), (0.1, 0.46, 0.46, 0.0), (0.25, 0.5, 0.54, 0.03),
         (0.42, 0.48, 0.52, 0.04), (0.55, 0.36, 0.4, 0.08), (0.75, 0.2, 0.24, 0.15), (0.92, 0.1, 0.13, 0.2),
         (1.0, 0.05, 0.08, 0.21)]
GLIDER = [(0.0, 0.04, 0.04, -0.05), (0.03, 0.25, 0.28, -0.02), (0.14, 0.42, 0.47, 0.0), (0.3, 0.4, 0.44, 0.03),
          (0.45, 0.22, 0.26, 0.1), (0.7, 0.11, 0.13, 0.14), (0.92, 0.07, 0.09, 0.15), (1.0, 0.04, 0.05, 0.15)]
POD = [(0.0, 0.08, 0.08, -0.05), (0.03, 0.3, 0.34, -0.02), (0.1, 0.44, 0.5, 0.0), (0.22, 0.46, 0.52, 0.02),
       (0.3, 0.38, 0.42, 0.04), (0.36, 0.18, 0.2, 0.06), (0.39, 0.06, 0.07, 0.06)]


def _interp(table, f):
    for a, b in zip(table, table[1:]):
        if a[0] <= f <= b[0]:
            t = (f - a[0]) / (b[0] - a[0])
            return tuple(a[i] + (b[i] - a[i]) * t for i in range(1, 4))
    return table[-1][1:]


def build_plane(aid):
    key = PRODUCTS[aid]
    ac = aero.aircraft(key)
    S = aero.spec()
    pf, tl, lo = aero.planform(ac), aero.tail(ac), aero.layout(ac)
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    paint = make_mat("Paint_Airframe_Silver", (0.66, 0.7, 0.75, 1), roughness=0.3, metallic=0.15)
    trim = make_mat("Paint_Trim_Navy", (0.1, 0.16, 0.32, 1), roughness=0.32)
    glass = make_mat("Glass_Canopy", (0.25, 0.32, 0.38, 1), roughness=0.05, metallic=0.1, alpha=0.55)
    metal = make_mat("Alloy_Prop", (0.62, 0.63, 0.66, 1), roughness=0.3, metallic=0.85)
    steel = make_mat("Steel_Gear", (0.3, 0.31, 0.33, 1), roughness=0.4, metallic=0.7)
    rubber = make_mat("Tire_Rubber", (0.05, 0.05, 0.05, 1), roughness=0.85)
    dark = make_mat("Engine_Dark", (0.12, 0.12, 0.13, 1), roughness=0.5, metallic=0.4)

    L, D = ac["length_ft"], ac["fuse_d_ft"]
    t = S["tires"][ac["tire"]]
    R = t["od_in"] / 2 * IN
    eng = S["engines"].get(ac["engine"]) if ac["engine"] else None
    prop_r = eng["prop_in"] / 2 * IN if eng else 0.0
    table = GLIDER if key == "glider" else POD if ac.get("boom") else CABIN
    # fuselage centre height: tricycle legs lift it so the tractor prop clears 0.75 ft; the glider sits on its wheel
    if key == "glider":
        Z0 = R * 1.55 + D * 0.47
    elif ac.get("boom"):
        Z0 = 2 * R + 0.35 + D * 0.52
    else:
        Z0 = max(prop_r + 0.8, 2 * R + 0.35 + D * 0.5)
    stations = []
    for f, hw, hh, zo in table:
        stations.append((f * L, max(hw * D, 0.02), max(hh * D, 0.02), Z0 + zo * D))
    objs = [ap.body_loft("Body_Fuselage", stations, paint, n=28)]

    def fuse(x):
        hw, hh, zo = _interp(table, x / L)
        return hw * D, hh * D, Z0 + zo * D

    # --- wing ---
    cr, ct, semi = pf["cr"], pf["ct"], ac["span_ft"] / 2
    x_root = lo["x_mac_le"] - (cr - pf["mac"])
    if ac.get("boom"):
        z_wing = Z0 + D * 0.55 + 1.9                          # wing on a mast over the pod (prop runs under it)
    elif ac["wing"] == "high":
        z_wing = fuse(x_root + cr * 0.3)[2] + fuse(x_root + cr * 0.3)[1] * 0.98
    elif ac["wing"] == "low":
        z_wing = Z0 - D * 0.3
    else:
        z_wing = Z0 + D * 0.05
    objs.append(ap.wing_loft("Body_Wing", ac["airfoil"], cr, ct, semi, ac["dihedral_deg"], x_root, z_wing, paint, rows=16))

    # --- tail (areas from tail volume) ---
    x_ac = lo["x_mac_le"] + 0.25 * pf["mac"]
    ch_r = 2 * tl["sh"] / (tl["bh"] * 1.7)                    # taper 0.7
    x_h = x_ac + tl["arm"] - 0.25 * tl["ch"]
    cv_r = 2 * tl["sv"] / (tl["hv"] * 1.6)                    # taper 0.6
    x_v = x_h - 0.25 * cv_r
    tail_end = x_h + ch_r
    if ac.get("boom"):
        z_tail = Z0 - D * 0.1 + 0.6
    else:
        z_tail = fuse(min(x_v + cv_r * 0.3, L * 0.98))[2]
        z_tail += fuse(min(x_v + cv_r * 0.3, L * 0.98))[1] * 0.6
    fin = ap.wing_loft("Body_Fin", "0010", cv_r, cv_r * 0.6, tl["hv"], 0.0, x_v, z_tail - 0.1, trim, sweep_le=0.45,
                       rows=8, vertical=True, twist_deg=0.0)
    objs.append(fin)
    if key == "glider":                                      # T-tail
        zh, xh = z_tail + tl["hv"] - 0.05, x_v + 0.45 * tl["hv"] + cv_r * 0.4 * 0.5
    else:
        zh, xh = z_tail + 0.05, x_h
    objs.append(ap.wing_loft("Body_Stabilizer", "0010", ch_r, ch_r * 0.7, tl["bh"] / 2, 0.0, xh, zh, paint,
                             rows=8, twist_deg=0.0))

    # --- boom / mast / struts ---
    if ac.get("boom"):
        pod_end = POD[-2][0] * L
        boom_a = (0, pod_end - 0.6, Z0 - D * 0.05)
        boom_b = (0, tail_end, z_tail)
        objs.append(connect_between("Frame_Boom", boom_a, boom_b, 0.13, steel, embed=0.1, verts=24))
        for sx, x in ((0.0, x_root + cr * 0.1), (0.0, x_root + cr * 0.75)):
            objs.append(connect_between(f"Frame_Mast_{int(x*10)}", (sx, x, Z0 + D * 0.3), (sx, x, z_wing), 0.08, steel, embed=0.08))
    if ac["struts"]:
        for side in (-1, 1):
            hw, hh, zc = fuse(x_root + cr * 0.35)
            a = (side * hw * 0.85, x_root + cr * 0.35, zc - hh * 0.55)
            y_s = semi * 0.55
            b = (side * y_s, x_root + (cr - (cr + (ct - cr) * 0.55)) + cr * 0.32,
                 z_wing + y_s * math.tan(math.radians(ac["dihedral_deg"])) - 0.05)
            objs.append(connect_between(f"Frame_Strut_{'L' if side < 0 else 'R'}", a, b, 0.075, steel, embed=0.05))

    # --- canopy / windshield ---
    if not ac.get("boom"):
        hw0, hh0, zc0 = fuse(L * 0.3)
        if ac.get("canopy"):
            c0, c1, hgt = (0.1, 0.36, 0.9) if key == "glider" else (0.22, 0.45, 1.0)
        else:
            c0, c1, hgt = 0.19, 0.33, 0.55
        cs = []
        for f, sw, sh in ((0.0, 0.25, 0.1), (0.15, 0.75, 0.6), (0.45, 0.92, 1.0), (0.8, 0.82, 0.85), (1.0, 0.4, 0.2)):
            x = L * (c0 + (c1 - c0) * f)
            hw, hh, zc = fuse(x)
            cs.append((x, hw * sw, hgt * hh * 0.55 * sh + 0.02, zc + hh * 0.62))
        objs.append(ap.body_loft("Glass_Canopy", cs, glass, n=24))
    else:
        objs.append(ap.body_loft("Glass_Windshield", [(L * 0.02, 0.2, 0.1, Z0 + D * 0.3), (L * 0.06, D * 0.4, 0.45, Z0 + D * 0.55),
                                                     (L * 0.12, D * 0.42, 0.55, Z0 + D * 0.6), (L * 0.15, D * 0.3, 0.2, Z0 + D * 0.62)],
                                 glass, n=20))

    # --- powerplant ---
    if eng and ac.get("pusher"):
        bz = Z0 - D * 0.05 + (z_tail - (Z0 - D * 0.05)) * 0.2   # boom height near the prop
        hub_z = min(z_wing - 0.5, bz + prop_r + 0.45)
        x_eng = x_root + cr + 0.3
        objs += ap.engine_block("Engine", ac["engine"], (0, x_eng + 0.9, hub_z), dark, metal, dark, pusher=True)
        objs.append(connect_between("Frame_EngineMount", (0, x_eng + 0.3, hub_z), (0, x_eng + 0.3, z_wing), 0.09, steel, embed=0.06))
        objs += ap.prop("Prop", eng["prop_in"], (0, x_eng + 1.0, hub_z), metal, trim, pusher=True)
    elif eng:
        objs += ap.prop("Prop", eng["prop_in"], (0, -0.08, Z0 - 0.04 * D), metal, trim)

    # --- landing gear ---
    x_cg = lo["x_mac_le"] + aero.cg_mac(ac, "full") * pf["mac"]
    pant = trim if (ac["wing"] == "low" or key == "highwing_4") else None
    if ac["gear"] == "monowheel":
        objs += ap.wheel("Gear_Main", ac["tire"], (0, x_cg + 0.35, R), rubber, steel)
        objs.append(add_beveled_box("Gear_TailSkid", (0.12, 0.7, 0.12), (0, L * 0.94, fuse(L * 0.94)[2] - fuse(L * 0.94)[1] - 0.04),
                                    rubber, 0.04, 3))
        x_main, track = x_cg + 0.35, 0.0
    else:
        track = max(0.2 * ac["span_ft"], 6.0) if not ac.get("boom") else 5.0
        x_main = x_cg + 0.12 * L / 2.0 * 0.5 + 0.6
        hw, hh, zc = fuse(x_main)
        for side in (-1, 1):
            nm = "L" if side < 0 else "R"
            axle = (side * track / 2, x_main, R)
            objs += ap.wheel(f"Gear_Main{nm}", ac["tire"], (side * (track / 2 + t["w_in"] * IN * 0.1), x_main, R), rubber, steel, pant)
            objs.append(ap.spring_leg(f"Gear_Leg{nm}", (side * hw * 0.5, x_main, zc - hh * 0.85), axle, steel))
        x_nose = L * 0.07 if not ac.get("boom") else L * 0.05
        hwn, hhn, zcn = fuse(x_nose)
        objs += ap.wheel("Gear_Nose", ac["tire"], (0, x_nose, R), rubber, steel, pant)
        objs.append(connect_between("Gear_NoseLeg", (0, x_nose + 0.15, zcn - hhn * 0.7), (0.0, x_nose, R + R * 0.6), 0.09, steel, embed=0.05))
        objs.append(connect_between("Gear_NoseFork", (0, x_nose, R + R * 0.65), (0, x_nose, R), R * 0.16, steel))

    sockets = [("Socket_Pilot", (0, lo["people"][0][1], Z0 - D * 0.15)), ("Socket_WingRoot", (0, x_root, z_wing)),
               ("Socket_MainGear", (0, x_main, R)), ("Socket_Tiedown_L", (-semi * 0.8, x_root + cr * 0.4, z_wing)),
               ("Socket_Tiedown_R", (semi * 0.8, x_root + cr * 0.4, z_wing))]
    for name, loc in sockets:
        objs.append(add_empty(name, loc))
    for ob in objs:
        parent_to(ob, root)
    ymin = -0.6 if eng and not ac.get("pusher") else 0.0
    ymax = max(L, tail_end)
    zmax = max(z_tail + tl["hv"] + 0.1, z_wing + semi * math.tan(math.radians(ac["dihedral_deg"])) + 0.4)
    size = (ac["span_ft"], ymax - ymin, zmax)
    center = (0, (ymax + ymin) / 2, zmax / 2)
    finish(root, aid, size, center)
    r = aero.report(key)
    write_product_sheet(aid, {
        "factory": FACTORY, "class": key, "name": ac["name"], "mass_lb": ac["empty_lb"], "mtow_lb": ac["mtow_lb"],
        "engine": ac["engine"], "tire": ac["tire"],
        "physics": {"wing_loading": r["wing_loading"], "stall_kt": r["stall_kt"], "cg_mac": r["cg_mac"],
                    "planform": r["planform"], "tail": r["tail"]},
        "interfaces": {"wing_root_le_ft": round(x_root, 3), "main_gear_x_ft": round(x_main, 3), "track_ft": round(track, 2)},
        "standards": ["NACA 4-digit airfoil", "tail volume coefficients Vh/Vv", "CG 15-35% MAC", "14 CFR 23/103 stall bands",
                      "TRA aircraft tire sizes"]})


def _builder(aid):
    fn = lambda: build_plane(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} airframes.")


if __name__ == "__main__":
    main()
