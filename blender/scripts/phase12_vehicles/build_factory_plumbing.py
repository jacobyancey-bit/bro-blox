"""
Hearth & Beam - plumbing factory (residential line; golden rule G1). Fictional makes only (L2).

Sized by assets/standards/mep_standards.json: pipe (ASTM D2665 PVC-DWV OD/wall/socket, ASTM F876 PEX, copper L),
fixture_products (ASME A112.19.2 toilet rough-in/rim, sink + tub sizes, water heater, sump), plumbing (trap sizes,
supply sizes) and fixtures_rules (rough-in heights). Families:
  pipe       PVC-DWV 1-1/2, 2, 3, 4 in; PEX 1/2, 3/4 in (display sticks; the game cuts runs to length)
  dwv        sanitary tee, wye, long-sweep 1/4 bend, P-trap, closet flange, cleanout, test tee
  pex        crimp ring, stub-out ell, 12-port home-run manifold
  valves     main ball valve, angle stop, PRV, shower mixing valve, washer box, ice-maker box
  fixtures   toilet, bath + kitchen + laundry sinks, tub/shower combo, shower stall, faucets, showerhead, tub spout,
             water heater, water main + meter, sump basin + pump, frost-free spigot, disposer, expansion tank, AAV
  hardware   dielectric union, escutcheon, braided supply, toilet supply, pipe hanger, pipe strap, roof vent boot, meter
Game frame: feet, +Z up, a fixture's front faces -Y, origin on the floor at the footprint centre (fittings: centred,
run along X). Every product sheet records its connection ports (size + kind) so the game's routing joins them.

ID TABLE (script_declares_asset needs the literals):
  "plumb_pvc_dwv_1_5" "plumb_pvc_dwv_2" "plumb_pvc_dwv_3" "plumb_pvc_dwv_4" "plumb_pex_half" "plumb_pex_3q"
  "plumb_dwv_sanitary_tee" "plumb_dwv_wye" "plumb_dwv_long_sweep" "plumb_dwv_p_trap" "plumb_dwv_closet_flange" "plumb_dwv_cleanout" "plumb_dwv_test_tee"
  "plumb_pex_crimp_ring" "plumb_pex_stub_out_ell" "plumb_pex_manifold_12"
  "plumb_valve_ball_main" "plumb_valve_stop_angle" "plumb_valve_prv" "plumb_valve_shower_mixing" "plumb_valve_washer_box" "plumb_valve_ice_maker_box"
  "plumb_toilet_two_piece" "plumb_sink_bath_undermount" "plumb_sink_kitchen_double" "plumb_laundry_sink" "plumb_tub_shower_combo_60"
  "plumb_shower_stall_36" "plumb_faucet_bath_widespread" "plumb_faucet_kitchen_pulldown" "plumb_showerhead" "plumb_tub_spout"
  "plumb_water_heater_50gal" "plumb_water_main_set" "plumb_sump_basin_pump" "plumb_spigot_frostfree" "plumb_disposer" "plumb_expansion_tank" "plumb_aav"
  "plumb_dielectric_union" "plumb_escutcheon" "plumb_supply_line_braided" "plumb_toilet_supply" "plumb_pipe_hanger" "plumb_pipe_strap"
  "plumb_vent_roof_boot" "plumb_meter_water"
"""

import json
import math
import os
import sys

import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_beveled_box  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
from lathe import lathe, sweep  # noqa: E402
import street_geo as G  # noqa: E402

FACTORY = "plumbing"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
MEP = json.load(open(os.path.join(ROOT, "assets/standards/mep_standards.json"), encoding="utf-8"))
PIPE = MEP["pipe"]
FX = MEP["fixture_products"]
FR = MEP["fixtures_rules"]
COL = PIPE["colors"]

IDS = [
    "plumb_pvc_dwv_1_5", "plumb_pvc_dwv_2", "plumb_pvc_dwv_3", "plumb_pvc_dwv_4", "plumb_pex_half", "plumb_pex_3q",
    "plumb_dwv_sanitary_tee", "plumb_dwv_wye", "plumb_dwv_long_sweep", "plumb_dwv_p_trap", "plumb_dwv_closet_flange", "plumb_dwv_cleanout", "plumb_dwv_test_tee",
    "plumb_pex_crimp_ring", "plumb_pex_stub_out_ell", "plumb_pex_manifold_12",
    "plumb_valve_ball_main", "plumb_valve_stop_angle", "plumb_valve_prv", "plumb_valve_shower_mixing", "plumb_valve_washer_box", "plumb_valve_ice_maker_box",
    "plumb_toilet_two_piece", "plumb_sink_bath_undermount", "plumb_sink_kitchen_double", "plumb_laundry_sink", "plumb_tub_shower_combo_60",
    "plumb_shower_stall_36", "plumb_faucet_bath_widespread", "plumb_faucet_kitchen_pulldown", "plumb_showerhead", "plumb_tub_spout",
    "plumb_water_heater_50gal", "plumb_water_main_set", "plumb_sump_basin_pump", "plumb_spigot_frostfree", "plumb_disposer", "plumb_expansion_tank", "plumb_aav",
    "plumb_dielectric_union", "plumb_escutcheon", "plumb_supply_line_braided", "plumb_toilet_supply", "plumb_pipe_hanger", "plumb_pipe_strap",
    "plumb_vent_roof_boot", "plumb_meter_water",
]
PRODUCTS = {a: a for a in IDS}


def M(key, rough=0.35, metal=0.0, alpha=1.0):
    rgb = COL.get(key, (0.9, 0.9, 0.9))
    return make_mat(f"Plumb_{key}", (*rgb, 1), roughness=rough, metallic=metal, alpha=alpha)


class Kit:
    def __init__(self):
        self.pvc = M("pvc_dwv", 0.45)
        self.red, self.blue, self.white = M("pex_red", 0.5), M("pex_blue", 0.5), M("pex_white", 0.5)
        self.copper = M("copper", 0.3, 0.9)
        self.brass = M("brass", 0.3, 0.9)
        self.chrome = M("chrome", 0.12, 1.0)
        self.china = M("vitreous", 0.12)
        self.steel = M("stainless", 0.25, 0.9)
        self.acrylic = M("acrylic", 0.18)
        self.iron = M("cast_iron", 0.6, 0.6)
        self.dark = make_mat("Plumb_Shadow", (0.05, 0.05, 0.055, 1), roughness=0.9)
        self.glass = make_mat("Plumb_Glass", (0.75, 0.85, 0.88, 1), roughness=0.05, alpha=0.25)
        self.enamel = make_mat("Plumb_Enamel_White", (0.93, 0.93, 0.92, 1), roughness=0.3)
        self.rubber = make_mat("Plumb_Rubber", (0.06, 0.06, 0.06, 1), roughness=0.8)
        self.parts = []
        self.ports = []

    def add(self, ob):
        self.parts.append(ob)
        return ob

    def port(self, name, loc_in, size_in, kind):
        self.parts.append(add_mount(f"Port_{name}", tuple(v * IN for v in loc_in)))
        self.ports.append({"name": name, "size_in": size_in, "kind": kind, "at_in": [round(v, 3) for v in loc_in]})


def dens(path, n=10):
    out = []
    for a, b in zip(path, path[1:]):
        for i in range(n):
            t = i / n
            out.append(tuple(a[j] + (b[j] - a[j]) * t for j in range(3)))
    out.append(path[-1])
    return out


def tube(k, name, path_in, od_in, mat, n=10, segs=32):
    return k.add(sweep(name, [tuple(v * IN for v in p) for p in dens(path_in, n)], od_in / 2 * IN, mat, segs=segs))


def arc(c, r, a0, a1, plane="xz", n=16):
    pts = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        u, v = r * math.cos(a), r * math.sin(a)
        pts.append((c[0] + u, c[1], c[2] + v) if plane == "xz" else (c[0] + u, c[1] + v, c[2]))
    return pts


def hub(k, name, center, axis, od, length, mat):
    x, y, z = center
    d = {"x": (length / 2, 0, 0), "y": (0, length / 2, 0), "z": (0, 0, length / 2)}[axis]
    return tube(k, name, [(x - d[0], y - d[1], z - d[2]), (x + d[0], y + d[1], z + d[2])], od, mat, n=6)


def disc(k, name, center, r, t, mat, axis="z", segs=48):
    ob = lathe(name, [(0, 0), (r * IN, 0), (r * IN, t * 0.8 * IN), (r * 0.92 * IN, t * IN), (0, t * IN)], mat, segs=segs)
    ob.rotation_euler = {"z": (0, 0, 0), "y": (math.pi / 2, 0, 0), "-y": (-math.pi / 2, 0, 0), "x": (0, math.pi / 2, 0)}[axis]
    ob.location = tuple(v * IN for v in center)
    return k.add(ob)


def box(k, name, x0, x1, y0, y1, z0, z1, mat, bevel=0.12):
    size = ((x1 - x0) * IN, (y1 - y0) * IN, (z1 - z0) * IN)
    c = ((x0 + x1) / 2 * IN, (y0 + y1) / 2 * IN, (z0 + z1) / 2 * IN)
    if bevel < 0.25:     # hard panels: shared 3-segment eased box (1/8 in); low-bevel superellipsoids read flat on re-import
        return k.add(add_beveled_box(name, size, c, mat, min(0.125, min(x1 - x0, y1 - y0, z1 - z0) * 0.25) * IN, 3))
    return k.add(G.rbox(name, size, c, mat, bevel=bevel))


def lever(k, name, base, length, mat, axis="x"):
    x, y, z = base
    end = (x + length, y, z + 0.6) if axis == "x" else (x, y - length, z + 0.6)
    return tube(k, name, [base, ((x + end[0]) / 2, (y + end[1]) / 2, z + 0.5), end], 0.45, mat, n=6, segs=24)


# ------------------------------------------------------------------ pipe sticks + fittings
def build_pipe(aid, k):
    L = PIPE["display_len_in"]
    if "pex" in aid:
        size = "0.5" if aid.endswith("half") else "0.75"
        p = PIPE["pex"][size]
        tube(k, "Pex", [(-L / 2, 0, p["od"] / 2), (L / 2, 0, p["od"] / 2)], p["od"], k.red if size == "0.5" else k.blue, n=16)
        for s in (-1, 1):
            k.port(f"End{s}", (s * L / 2, 0, p["od"] / 2), float(size), "pex_crimp")
        return {"od_in": p["od"], "nominal_in": float(size), "per": "ft"}
    nom = aid.split("_dwv_")[1].replace("_", ".")
    p = PIPE["pvc_dwv"][nom]
    tube(k, "Pipe", [(-L / 2, 0, p["od"] / 2), (L / 2, 0, p["od"] / 2)], p["od"], k.pvc, n=16)
    # printed line (ASTM marking stripe)
    box(k, "PrintLine", -L / 3, L / 3, -0.05, 0.05, p["od"] - 0.02, p["od"] + 0.01, k.dark, bevel=0.3)
    for s in (-1, 1):
        k.port(f"End{s}", (s * L / 2, 0, p["od"] / 2), float(nom), "dwv_solvent")
    return {"od_in": p["od"], "wall_in": p["wall"], "nominal_in": float(nom), "per": "ft"}


def build_dwv(aid, k):
    nom = "3" if aid in ("plumb_dwv_closet_flange",) else "2"
    p = PIPE["pvc_dwv"][nom]
    od, hod, sk = p["od"], p["od"] + 0.35, p["socket"] + 0.5
    zc = hod / 2
    if aid == "plumb_dwv_sanitary_tee":
        tube(k, "TeeRun", [(0, 0, -4), (0, 0, 4)], od, k.pvc)
        hub(k, "HubTop", (0, 0, 4), "z", hod, sk, k.pvc)
        hub(k, "HubBot", (0, 0, -4), "z", hod, sk, k.pvc)
        # branch sweeps DOWN into the stack (sanitary pattern: flow turns downstream)
        tube(k, "TeeBranch", [(4.5, 0, 0), (2.2, 0, 0)] + arc((2.2, 0, -2.2), 2.2, 90, 180, n=12)[1:], od, k.pvc, n=3)
        hub(k, "HubSide", (4.5, 0, 0), "x", hod, sk, k.pvc)
        k.port("Top", (0, 0, 4 + sk / 2), 2.0, "dwv_hub"); k.port("Bottom", (0, 0, -4 - sk / 2), 2.0, "dwv_hub"); k.port("Side", (4.5 + sk / 2, 0, 0), 2.0, "dwv_hub")
        return {"nominal_in": 2.0, "use": "horizontal branch into a vertical stack (sweep turns downstream)"}
    if aid == "plumb_dwv_wye":
        tube(k, "WyeRun", [(-4.5, 0, zc), (4.5, 0, zc)], od, k.pvc)
        for s in (-1, 1):
            hub(k, f"HubRun{s}", (s * 4.5, 0, zc), "x", hod, sk, k.pvc)
        c45 = math.cos(math.radians(45))
        tube(k, "WyeBranch", [(0, 0, zc), (4.5 * c45, 4.5 * c45, zc)], od, k.pvc)
        b = sweep("HubBranch", [((4.5 * c45 + t * c45) * IN, (4.5 * c45 + t * c45) * IN, zc * IN) for t in (0, sk * 0.5, sk)], hod / 2 * IN, k.pvc, segs=32)
        k.add(b)
        k.port("RunIn", (-4.5 - sk / 2, 0, zc), 2.0, "dwv_hub"); k.port("RunOut", (4.5 + sk / 2, 0, zc), 2.0, "dwv_hub"); k.port("Branch", (6.0, 6.0, zc), 2.0, "dwv_hub")
        return {"nominal_in": 2.0, "angle_deg": 45}
    if aid == "plumb_dwv_long_sweep":
        R = 3.5
        tube(k, "SweepBend", arc((R, 0, 0), R, 180, 90, n=24), od, k.pvc, n=2)
        hub(k, "HubA", (0, 0, -sk / 2 + 0.2), "z", hod, sk, k.pvc)
        hub(k, "HubB", (R + sk / 2 - 0.2, 0, R), "x", hod, sk, k.pvc)
        k.port("A", (0, 0, -sk), 2.0, "dwv_hub"); k.port("B", (R + sk, 0, R), 2.0, "dwv_hub")
        return {"nominal_in": 2.0, "radius_in": R, "angle_deg": 90}
    if aid == "plumb_dwv_p_trap":
        q = PIPE["pvc_dwv"]["1.5"]
        R = 2.2
        path = [(0, 0, 8)] + [(0, 0, 3)] + arc((R, 0, 3), R, 180, 360, n=24)[1:] + [(2 * R, 0, 5.5)] + arc((2 * R + 1.5, 0, 5.5), 1.5, 180, 90, n=8)[1:] + [(2 * R + 8, 0, 7)]
        tube(k, "Trap", path, q["od"], k.pvc, n=3)
        disc(k, "SlipNut", (0, 0, 7.6), q["od"] / 2 + 0.4, 0.8, k.pvc)
        k.port("Tailpiece", (0, 0, 8), 1.5, "slip_joint"); k.port("Arm", (2 * R + 8, 0, 7), 1.5, "dwv_solvent")
        return {"nominal_in": 1.5, "seal_in": 2.0, "use": "lavatory / sink trap; arm to the vent within trap_arm_max_ft"}
    if aid == "plumb_dwv_closet_flange":
        q = PIPE["pvc_dwv"]["4"]
        tube(k, "PipeStub", [(0, 0, -4), (0, 0, 0)], q["od"] - 0.6, k.pvc)
        ring = lathe("Flange", [(2.0 * IN, 0), (3.5 * IN, 0), (3.5 * IN, 0.25 * IN), (2.0 * IN, 0.25 * IN)], k.pvc, segs=64, closed=True)
        k.add(ring)
        for i in range(4):
            a = math.pi / 4 + i * math.pi / 2
            disc(k, f"Bolt{i}", (2.9 * math.cos(a), 2.9 * math.sin(a), 0.25), 0.15, 1.6, k.brass, segs=32)
        k.port("Bowl", (0, 0, 0.25), 3.0, "closet_bolt"); k.port("Drain", (0, 0, -4), 3.0, "dwv_hub")
        return {"nominal_in": "3x4", "rough_in": FR["toilet_rough_in"]["wall_to_flange_in"]}
    if aid == "plumb_dwv_cleanout":
        tube(k, "Body", [(0, 0, 0), (0, 0, 3)], hod, k.pvc)
        disc(k, "Plug", (0, 0, 3), od / 2, 0.6, k.pvc)
        box(k, "PlugNut", -0.5, 0.5, -0.5, 0.5, 3.5, 4.2, k.pvc, bevel=0.15)
        k.port("Pipe", (0, 0, 0), 2.0, "dwv_spigot")
        return {"nominal_in": 2.0}
    if aid == "plumb_dwv_test_tee":
        tube(k, "TeeRun", [(0, 0, sk), (0, 0, 8 - sk)], od, k.pvc)
        hub(k, "HubBot", (0, 0, sk / 2), "z", hod, sk, k.pvc)
        hub(k, "HubTop", (0, 0, 8 - sk / 2), "z", hod, sk, k.pvc)
        tube(k, "TeeBranch", [(0, 0, 4), (2.6, 0, 4)], hod, k.pvc)
        disc(k, "TestCap", (2.6, 0, 4), od / 2, 0.5, k.pvc, axis="x")
        box(k, "CapNut", 2.9, 3.6, -0.5, 0.5, 3.5, 4.5, k.pvc, bevel=0.15)        # square drive on the threaded test plug
        k.port("Top", (0, 0, 8), 2.0, "dwv_hub"); k.port("Bottom", (0, 0, 0), 2.0, "dwv_hub")
        return {"nominal_in": 2.0, "use": "air / water test point, cleanout"}
    raise KeyError(aid)


def build_pex(aid, k):
    if aid == "plumb_pex_crimp_ring":
        r = PIPE["pex"]["0.5"]["od"] / 2
        k.add(lathe("PexCrimpRing", [((r + 0.02) * IN, 0), ((r + 0.08) * IN, 0), ((r + 0.08) * IN, 0.3 * IN), ((r + 0.02) * IN, 0.3 * IN)], k.copper, segs=64, closed=True))
        k.port("Pex", (0, 0, 0.15), 0.5, "pex_crimp")
        return {"nominal_in": 0.5, "standard": "ASTM F1807 crimp ring"}
    if aid == "plumb_pex_stub_out_ell":
        od = PIPE["copper_l"]["0.5"]["od"]
        tube(k, "PipeStubEll", [(0, 0, 0), (0, 0, 3)] + arc((2.0, 0, 3), 2.0, 180, 90, n=12)[1:] + [(8, 0, 5)], od, k.copper, n=3)
        box(k, "Bracket", -1.5, 1.5, -0.1, 0.1, 0.5, 2.5, k.steel, bevel=0.2)
        k.port("Pex", (0, 0, 0), 0.5, "pex_crimp"); k.port("Stop", (8, 0, 5), 0.5, "compression")
        return {"nominal_in": 0.5, "rough_in_h_in": FR["sink_rough_in"]["supply_h_in"]}
    if aid == "plumb_pex_manifold_12":
        f = FX[aid]
        L = f["ports"] / 2 * f["pitch"] + 4
        for row, (mat, z) in enumerate(((k.red, 8), (k.blue, 2))):
            tube(k, f"Header{row}", [(-L / 2, 0, z), (L / 2, 0, z)], f["header_dia"], k.copper, n=12)
            disc(k, f"UnionNut{row}", (-L / 2 - 0.4, 0, z), f["header_dia"] / 2 + 0.25, 0.8, k.brass, axis="x")   # supply-end union
            disc(k, f"EndCap{row}", (L / 2, 0, z), f["header_dia"] / 2 + 0.1, 0.5, k.copper, axis="x")
            for i in range(f["ports"] // 2):
                x = -L / 2 + 2 + i * f["pitch"]
                tube(k, f"Port{row}_{i}", [(x, 0, z), (x, 0, z - 1.6 if row == 1 else z + 1.6)], 0.62, k.brass, n=3, segs=24)
                lever(k, f"Valve{row}_{i}", (x, -0.4, z + (1.0 if row == 0 else -1.0)), 1.1, mat, axis="y")
                k.port(f"{'H' if row == 0 else 'C'}{i}", (x, 0, z + (1.6 if row == 0 else -1.6)), 0.5, "pex_crimp")
        k.port("HotIn", (-L / 2, 0, 8), 0.75, "pex_crimp"); k.port("ColdIn", (-L / 2, 0, 2), 0.75, "pex_crimp")
        return {"ports": f["ports"], "use": "home-run distribution, one valve per fixture line"}
    raise KeyError(aid)


# ------------------------------------------------------------------ valves
def build_valve(aid, k):
    if aid == "plumb_valve_ball_main":
        od = PIPE["copper_l"]["1"]["od"]
        tube(k, "Body", [(-2.5, 0, 1.2), (2.5, 0, 1.2)], od + 0.5, k.brass, n=8)
        k.add(lathe("Ball", [(0, 0), (0.9 * IN, 0), (0.95 * IN, 0.5 * IN), (0.9 * IN, 1.0 * IN), (0, 1.0 * IN)], k.brass, segs=48, location=(0, 0, 0.7 * IN)))
        tube(k, "Stem", [(0, 0, 1.7), (0, 0, 2.35)], 0.35, k.brass, n=3, segs=24)
        disc(k, "PackingNut", (0, 0, 1.65), 0.42, 0.3, k.brass)
        box(k, "Lever", -0.4, 4.5, -0.3, 0.3, 2.3, 2.6, M("pex_red", 0.5), bevel=0.25)
        for s, nm in ((-1, "Inlet"), (1, "Outlet")):
            hub(k, f"{nm}Cup", (s * 2.2, 0, 1.2), "x", od + 0.25, 0.9, k.brass)            # sweat cups
        k.port("In", (-2.5, 0, 1.2), 1.0, "sweat"); k.port("Out", (2.5, 0, 1.2), 1.0, "sweat")
        return {"nominal_in": 1.0, "turn": "quarter"}
    if aid == "plumb_valve_stop_angle":
        tube(k, "Inlet", [(0, -1.5, 1.0), (0, 0, 1.0)], 0.75, k.chrome, n=6)
        tube(k, "Outlet", [(0, 0, 1.0), (0, 0, 2.6)], 0.55, k.chrome, n=6)
        k.add(lathe("Body", [(0, 0), (0.45 * IN, 0), (0.5 * IN, 0.6 * IN), (0.45 * IN, 1.2 * IN), (0, 1.2 * IN)], k.chrome, segs=48, location=(0, 0, 0.4 * IN)))
        tube(k, "Stem", [(0, 0, 1.0), (0, 1.1, 1.0)], 0.3, k.chrome, n=4)
        h = k.add(G.rbox("Handle", (1.4 * IN, 0.3 * IN, 0.8 * IN), (0, 1.3 * IN, 1.0 * IN), k.chrome, bevel=0.4))
        k.port("Supply", (0, -1.5, 1.0), 0.5, "compression"); k.port("Riser", (0, 0, 2.6), 0.375, "compression")
        return {"inlet": "1/2 in", "outlet": "3/8 in OD compression"}
    if aid == "plumb_valve_prv":
        tube(k, "Body", [(-3, 0, 1.2), (3, 0, 1.2)], 1.8, k.brass, n=8)
        k.add(lathe("Bell", [(0, 0), (1.6 * IN, 0), (1.7 * IN, 1.2 * IN), (1.2 * IN, 2.6 * IN), (0.4 * IN, 3.0 * IN), (0, 3.0 * IN)], k.brass, segs=48, location=(0, 0, 1.8 * IN)))
        tube(k, "BonnetStem", [(0, 0, 4.6), (0, 0, 6.2)], 0.4, k.brass, n=3, segs=24)    # adjusting screw through the bonnet
        box(k, "AdjustNut", -0.4, 0.4, -0.4, 0.4, 4.8, 5.6, k.brass, bevel=0.15)      # lock nut
        box(k, "AdjustHandle", -1.1, 1.1, -0.18, 0.18, 6.0, 6.4, k.brass, bevel=0.3)  # T-handle adjuster
        for s, nm in ((-1, "Inlet"), (1, "Outlet")):
            disc(k, f"{nm}UnionNut", (s * 3.2, 0, 1.2), 1.15, 0.9, k.brass, axis="x")
        k.port("In", (-3, 0, 1.2), 1.0, "union"); k.port("Out", (3, 0, 1.2), 1.0, "union")
        return {"setpoint_psi": 60, "standard": "ASSE 1003"}
    if aid == "plumb_valve_shower_mixing":
        f = FX[aid]
        disc(k, "TrimPlate", (0, 0, 0), f["plate"] / 2, 0.4, k.chrome, axis="-y")
        k.add(lathe("HandleHub", [(0, 0), (1.0 * IN, 0), (0.9 * IN, 1.2 * IN), (0, 1.3 * IN)], k.chrome, segs=48, location=(0, -0.4 * IN, 0))).rotation_euler = (math.pi / 2, 0, 0)
        box(k, "Lever", -0.5, 0.5, -2.2, -1.4, -0.4, 3.0, k.chrome, bevel=0.3)
        box(k, "ValveBody", -1.6, 1.6, 0.5, 3.5, -1.6, 1.6, k.brass, bevel=0.2)
        tube(k, "CartridgeStem", [(0, 0.5, 0), (0, -0.4, 0)], 0.45, k.brass, n=3, segs=24)
        disc(k, "BonnetNut", (0, 0.55, 0), 0.9, 0.4, k.brass, axis="-y")
        for s, nm in ((-1, "InletHot"), (1, "InletCold")):
            tube(k, nm, [(s * 1.6, 2, 0), (s * 2.6, 2, 0)], 0.625, k.copper, n=3)
        for z, nm in ((4.0, "ToShower"), (-4.0, "ToSpout")):
            tube(k, nm, [(0, 2, 1.6 * (1 if z > 0 else -1)), (0, 2, z)], 0.625, k.copper, n=6)
        k.port("Hot", (-1.6, 2, 0), 0.5, "pex_crimp"); k.port("Cold", (1.6, 2, 0), 0.5, "pex_crimp")
        k.port("Shower", (0, 2, 4.0), 0.5, "sweat"); k.port("Spout", (0, 2, -4.0), 0.5, "sweat")
        return {"type": "pressure balance (ASSE 1016)", "max_f": FR["hot_water_max_f"]}
    if aid in ("plumb_valve_washer_box", "plumb_valve_ice_maker_box"):
        wash = aid == "plumb_valve_washer_box"
        W, H = (8.5, 7.5) if wash else (4.5, 6.0)
        box(k, "BoxBody", -W / 2, W / 2, 0, 3.5, 0, H, k.white, bevel=0.06)
        box(k, "Recess", -W / 2 + 0.5, W / 2 - 0.5, -0.05, 0.1, 0.5, H - 0.5, k.dark, bevel=0.04)
        xs = (-W / 4, W / 4) if wash else (0,)
        for i, x in enumerate(xs):
            tube(k, f"Valve{i}", [(x, 1.5, H - 2.0), (x, -0.5, H - 2.0)], 0.7, k.brass, n=4)
            tube(k, f"Stem{i}", [(x, -0.5, H - 2.0), (x, -0.95, H - 2.0)], 0.3, k.brass, n=2, segs=24)
            disc(k, f"PackingNut{i}", (x, -0.45, H - 2.0), 0.42, 0.25, k.brass, axis="-y")
            tube(k, f"Inlet{i}", [(x, 1.5, H - 2.0), (x, 3.5, H - 2.0)], 0.62, k.brass, n=3)
            box(k, f"Handle{i}", x - 0.9, x + 0.9, -1.2, -0.9, H - 2.4, H - 1.6, k.red if i == 0 else k.blue, bevel=0.3)
            k.port(f"Supply{i}", (x, 3.5, H - 2.0), 0.5, "pex_crimp")
        if wash:
            disc(k, "Drain", (0, 0.1, 2.2), 1.0, 0.2, k.dark, axis="-y")
            k.port("Standpipe", (0, 1.5, 0), 2.0, "dwv_hub")
        return {"rough_h_in": FR["washer_box_h_in"] if wash else 36}
    raise KeyError(aid)


# ------------------------------------------------------------------ fixtures
def build_fixture(aid, k):
    f = FX.get(aid, {})
    if aid == "plumb_toilet_two_piece":
        rim = f["rim_h"]
        bw, bl = f["bowl_w"], f["bowl_l"]
        foot = lathe("Pedestal", [(0, 0), (3.6 * IN, 0), (3.2 * IN, 3 * IN), (2.6 * IN, 8 * IN), (3.8 * IN, 11 * IN), (0, 11 * IN)], k.china, segs=48)
        foot.scale = (1.0, 1.5, 1.0)
        foot.location = (0, -2.5 * IN, 0)
        k.add(foot)
        bowl = lathe("Bowl", [(0, 9 * IN), (bw / 2 * 0.62 * IN, 9 * IN), (bw / 2 * 0.95 * IN, 12.5 * IN), (bw / 2 * IN, (rim - 1.0) * IN), (bw / 2 * 0.9 * IN, rim * IN),
                              (bw / 2 * 0.75 * IN, (rim - 0.4) * IN), (0.8 * IN, 10 * IN), (0, 10 * IN)], k.china, segs=64)
        bowl.scale = (1.0, bl / bw, 1.0)
        bowl.location = (0, -(f["d"] / 2 - bl / 2 - 0.5) * IN, 0)
        k.add(bowl)
        ring = [(bw / 2 * 0.86 * math.cos(2 * math.pi * i / 48) * IN, (bl / 2 * 0.86 * math.sin(2 * math.pi * i / 48) - (f["d"] / 2 - bl / 2 - 0.5)) * IN, (rim + 0.6) * IN) for i in range(49)]
        k.add(sweep("Seat", ring, 0.6 * IN, k.china, segs=16, flat=0.5))
        box(k, "Lid", -bw / 2 * 0.85, bw / 2 * 0.85, f["d"] / 2 - 7.5 - bl * 0.86, f["d"] / 2 - 8, rim + 1.2, rim + 1.9, k.china, bevel=0.45)
        tw, td, th = f["tank"]
        tz = f["tank_bottom_h"]
        box(k, "Tank", -tw / 2, tw / 2, f["d"] / 2 - td, f["d"] / 2, tz, tz + th, k.china, bevel=0.2)
        box(k, "TankLid", -tw / 2 - 0.3, tw / 2 + 0.3, f["d"] / 2 - td - 0.3, f["d"] / 2 + 0.3, tz + th, tz + th + 1.0, k.china, bevel=0.3)
        lever(k, "FlushLever", (-tw / 2 + 1.5, f["d"] / 2 - td - 0.3, tz + th - 2.5), 3.0, k.chrome)
        for s in (-1, 1):
            disc(k, f"BoltCap{s}", (s * 4.5, -(f["d"] / 2 - bl / 2 - 3.5), 0), 0.55, 1.0, k.china)
            disc(k, f"TankBoltNut{s}", (s * 2.5, f["d"] / 2 - td / 2, tz - 0.5), 0.35, 0.5, k.brass)   # tank-to-bowl bolts
        tube(k, "FillValve", [(tw / 2 - 2.5, f["d"] / 2 - td / 2, tz - 1.5), (tw / 2 - 2.5, f["d"] / 2 - td / 2, tz)], 1.1, k.white, n=3)
        k.port("Flange", (0, f["d"] / 2 - FR["toilet_rough_in"]["wall_to_flange_in"], 0), 3.0, "closet_bolt")
        k.port("Supply", (-FR["toilet_rough_in"]["supply_offset_in"], f["d"] / 2, FR["toilet_rough_in"]["supply_h_in"]), 0.375, "compression")
        return {"rough_in": f["rough_in"], "rim_h_in": rim, "gpf": f["gpf"], "seat_h_in": rim + 1.0}
    if aid == "plumb_sink_bath_undermount":
        w, d, dep = f["w"], f["d"], f["depth"]
        outer = lathe("Basin", [(0, 0), (2.0 * IN, 0), (w / 2 * 0.85 * IN, dep * 0.6 * IN), (w / 2 * IN, dep * IN), (w / 2 * 0.92 * IN, (dep + 0.3) * IN),
                                (w / 2 * 0.8 * IN, dep * 0.95 * IN), (2.2 * IN, 0.6 * IN), (0, 0.6 * IN)], k.china, segs=64)
        outer.scale = (1.0, d / w, 1.0)
        k.add(outer)
        disc(k, "Drain", (0, 0, 0.6), f["drain"] / 2 + 0.2, 0.15, k.chrome)
        disc(k, "OverflowRing", (0, -d / 2 * 0.72, dep * 0.8), 0.6, 0.15, k.chrome, axis="-y")
        tube(k, "Tailpiece", [(0, 0, 0.6), (0, 0, -5)], 1.25, k.chrome, n=6)
        disc(k, "DrainNut", (0, 0, -0.6), 0.95, 0.5, k.chrome)
        for i in range(4):          # undermount clips screw to the counter underside (rim top = z 0 of the counter)
            a = math.pi / 4 + i * math.pi / 2
            box(k, f"MountClip{i}", w / 2 * 1.02 * math.cos(a) - 0.5, w / 2 * 1.02 * math.cos(a) + 0.5, d / 2 * 1.02 * math.sin(a) - 0.5, d / 2 * 1.02 * math.sin(a) + 0.5, dep - 0.4, dep + 0.3, k.steel, bevel=0.15)
        k.port("Drain", (0, 0, -5), 1.25, "slip_joint")
        return {"bowl_in": [w, d, dep]}
    if aid == "plumb_sink_kitchen_double":
        w, d, dep = f["w"], f["d"], f["depth"]
        rim = f["rim"]
        box(k, "Deck", -w / 2, w / 2, -d / 2, d / 2, dep, dep + rim, k.steel, bevel=0.08)
        bw = (w - 3) / 2
        for i, cx in enumerate((-w / 4 - 0.4, w / 4 + 0.4)):
            box(k, f"Bowl{i}", cx - bw / 2, cx + bw / 2, -d / 2 + 1.5, d / 2 - 2.5, 0, dep + 0.05, k.steel, bevel=0.2)
            box(k, f"BowlInside{i}", cx - bw / 2 + 0.6, cx + bw / 2 - 0.6, -d / 2 + 2.1, d / 2 - 3.1, dep - 0.2, dep + rim + 0.02, k.dark, bevel=0.15)
            disc(k, f"Strainer{i}", (cx, 0, dep - 0.1), 2.2, 0.35, k.steel)
            tube(k, f"Tail{i}", [(cx, 0, 0), (cx, 0, -4)], 1.5, k.chrome, n=6)
            disc(k, f"StrainerNut{i}", (cx, 0, -0.6), 1.5, 0.6, k.chrome)
            k.port(f"Drain{i}", (cx, 0, -4), 1.5, "slip_joint")
        for j, x in enumerate((-3, 0, 3)):
            disc(k, f"FaucetHole{j}", (x, d / 2 - 1.2, dep + rim), 0.7, 0.05, k.dark)
        for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):   # drop-in rim clips pull the deck down onto the counter
            box(k, f"MountClip{i}", sx * (w / 2 - 1.2) - 0.5, sx * (w / 2 - 1.2) + 0.5, sy * (d / 2 - 1.2) - 0.4, sy * (d / 2 - 1.2) + 0.4, dep - 1.0, dep, k.steel, bevel=0.15)
        return {"bowls": 2, "depth_in": dep, "counter_cutout_in": [w - 1, d - 1]}
    if aid == "plumb_laundry_sink":
        w, d, H, dep = f["w"], f["d"], f["h"], f["depth"]
        box(k, "Tub", -w / 2, w / 2, -d / 2, d / 2, H - dep - 1, H, k.acrylic, bevel=0.2)
        box(k, "TubInside", -w / 2 + 1.2, w / 2 - 1.2, -d / 2 + 1.2, d / 2 - 1.2, H - dep, H + 0.02, k.dark, bevel=0.2)
        for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
            tube(k, f"Leg{i}", [(sx * (w / 2 - 1.5), sy * (d / 2 - 1.5), 0), (sx * (w / 2 - 1.5), sy * (d / 2 - 1.5), H - dep - 1)], 1.5, k.acrylic, n=8)
        tube(k, "Spout", [(0, d / 2 - 1, H), (0, d / 2 - 1, H + 7)] + arc((0, d / 2 - 4, H + 7), 3, 0, 180, plane="xz", n=10)[1:2] + [(0, d / 2 - 6, H + 5)], 0.8, k.chrome, n=4)
        tube(k, "Drain", [(0, 0, H - dep - 1), (0, 0, H - dep - 6)], 1.5, k.pvc, n=4)
        disc(k, "Strainer", (0, 0, H - dep - 0.05), 1.6, 0.15, k.chrome)
        for s, mat in ((-1, k.red), (1, k.blue)):      # the tub ships with its two-handle faucet
            k.add(lathe(f"Handle{s}", [(0, 0), (0.7 * IN, 0), (0.55 * IN, 1.0 * IN), (0, 1.3 * IN)], k.chrome, segs=40, location=(s * 3 * IN, (d / 2 - 1) * IN, H * IN)))
            disc(k, f"HandleIndex{s}", (s * 3, d / 2 - 1, H + 1.3), 0.25, 0.08, mat)
        k.port("Drain", (0, 0, H - dep - 6), 1.5, "slip_joint")
        k.port("Hot", (-3, d / 2, H - dep - 3), 0.5, "compression"); k.port("Cold", (3, d / 2, H - dep - 3), 0.5, "compression")
        return {"depth_in": dep}
    if aid == "plumb_tub_shower_combo_60":
        w, d, th, wh = f["w"], f["d"], f["tub_h"], f["wall_h"]
        box(k, "Apron", -w / 2, w / 2, -d / 2, -d / 2 + 2.5, 0, th, k.acrylic, bevel=0.15)
        box(k, "DeckFront", -w / 2, w / 2, -d / 2, -d / 2 + 4, th - 1.5, th, k.acrylic, bevel=0.3)
        box(k, "DeckBack", -w / 2, w / 2, d / 2 - 3, d / 2, th - 1.5, th, k.acrylic, bevel=0.3)
        for s in (-1, 1):
            box(k, f"DeckEnd{s}", s * w / 2 - (3 if s > 0 else 0), s * w / 2 + (3 if s < 0 else 0), -d / 2, d / 2, th - 1.5, th, k.acrylic, bevel=0.3)
        box(k, "Basin", -w / 2 + 3, w / 2 - 3, -d / 2 + 4, d / 2 - 3, 1.0, 2.5, k.acrylic, bevel=0.25)
        box(k, "BasinWalls", -w / 2 + 3.2, w / 2 - 3.2, -d / 2 + 4.2, d / 2 - 3.2, 2.5, th - 1.5, M("acrylic", 0.3), bevel=0.35)
        drain_x = -w / 2 + 7 if f["drain_end"] == "left" else w / 2 - 7
        disc(k, "Drain", (drain_x, 0, 2.5), 1.4, 0.15, k.chrome)
        ox = drain_x - 3.5 * (1 if drain_x < 0 else -1)
        disc(k, "Overflow", (ox, 0, th - 4), 1.3, 0.3, k.chrome, axis="x")
        box(k, "TripLever", ox - 0.2, ox + 0.2, -1.6, -0.6, th - 3.8, th - 3.4, k.chrome, bevel=0.35)   # waste-and-overflow trip lever
        disc(k, "DrainStrainer", (drain_x, 0, 2.62), 0.9, 0.08, k.dark)
        box(k, "WallBack", -w / 2, w / 2, d / 2 - 0.5, d / 2, th, wh, k.acrylic, bevel=0.06)
        for s in (-1, 1):
            box(k, f"WallEnd{s}", s * w / 2 - (0.5 if s > 0 else 0), s * w / 2 + (0.5 if s < 0 else 0), -d / 2, d / 2 - 0.5, th, wh, k.acrylic, bevel=0.06)
        for j in range(3):
            box(k, f"Shelf{j}", w / 2 - 6, w / 2 - 0.4, d / 2 - 4, d / 2 - 0.4, th + 18 + j * 12, th + 18.6 + j * 12, k.acrylic, bevel=0.3)
        k.port("Drain", (drain_x, 0, 0), 1.5, "dwv_waste_overflow")
        return {"interior_in": [w - 6, d - 7], "rim_h_in": th, "surround_h_in": wh}
    if aid == "plumb_shower_stall_36":
        w, d, bh, wh = f["w"], f["d"], f["base_h"], f["wall_h"]
        box(k, "BasePan", -w / 2, w / 2, -d / 2, d / 2, 0, bh, k.acrylic, bevel=0.2)
        box(k, "PanFloor", -w / 2 + 2, w / 2 - 2, -d / 2 + 2, d / 2 - 2, bh - 0.4, bh + 0.02, M("acrylic", 0.3), bevel=0.2)
        disc(k, "Drain", (0, 0, bh), 2.0, 0.12, k.chrome)
        box(k, "WallBack", -w / 2, w / 2, d / 2 - 0.5, d / 2, bh, wh, k.acrylic, bevel=0.06)
        box(k, "WallRight", w / 2 - 0.5, w / 2, -d / 2, d / 2 - 0.5, bh, wh, k.acrylic, bevel=0.06)
        box(k, "GlassSide", -w / 2, -w / 2 + 0.5, -d / 2 + 0.5, d / 2 - 0.5, bh, wh - 2, k.glass, bevel=0.04)   # 3/8 tempered in a 1/2 in gasket
        gd = f["glass_door_w"]
        box(k, "GlassFixed", -w / 2 + 0.5, -w / 2 + (w - gd), -d / 2, -d / 2 + 0.5, bh, wh - 2, k.glass, bevel=0.04)
        box(k, "GlassDoor", w / 2 - gd, w / 2 - 0.5, -d / 2 - 0.6, -d / 2 - 0.1, bh + 0.5, wh - 2.5, k.glass, bevel=0.04)
        for z in (bh, wh - 2):
            box(k, f"Frame{z:.0f}", -w / 2, w / 2, -d / 2 - 0.5, -d / 2 + 0.5, z - 0.6, z + 0.6, k.chrome, bevel=0.3)
        tube(k, "DoorHandle", [(w / 2 - gd + 2, -d / 2 - 0.5, 36), (w / 2 - gd + 2, -d / 2 - 1.6, 37), (w / 2 - gd + 2, -d / 2 - 1.6, 47), (w / 2 - gd + 2, -d / 2 - 0.5, 48)], 0.6, k.chrome, n=3)
        k.port("Drain", (0, 0, 0), 2.0, "dwv_hub")
        return {"interior_in": [w - 1, d - 1], "min_in": FR["shower_min_in"], "glazing": "tempered (R308.4.5)"}
    if aid == "plumb_faucet_bath_widespread":
        sp = f["spread"]
        k.add(lathe("SpoutBase", [(0, 0), (0.9 * IN, 0), (0.75 * IN, 1.5 * IN), (0.5 * IN, 3.0 * IN), (0, 3.0 * IN)], k.chrome, segs=48))
        tube(k, "Spout", [(0, 0, 2.6), (0, 0, f["spout_h"])] + arc((0, -2.2, f["spout_h"]), 2.2, 90, 180, plane="xz", n=8)[0:1] + [(0, -3.5, f["spout_h"] - 0.3), (0, -4.0, f["spout_h"] - 1.2)], 0.7, k.chrome, n=4)
        for s, mat in ((-1, k.red), (1, k.blue)):
            k.add(lathe(f"Handle{s}", [(0, 0), (0.85 * IN, 0), (0.7 * IN, 1.2 * IN), (0.3 * IN, 2.0 * IN), (0, 2.0 * IN)], k.chrome, segs=48, location=(s * sp / 2 * IN, 0, 0)))
            box(k, f"Lever{s}", s * sp / 2 - 0.25, s * sp / 2 + 0.25, -2.4, 0.2, 1.8, 2.3, k.chrome, bevel=0.35)
            disc(k, f"Index{s}", (s * sp / 2, 0, 2.0), 0.25, 0.08, mat)
            k.port(f"{'Hot' if s < 0 else 'Cold'}", (s * sp / 2, 0, -1.5), 0.375, "compression")
        return {"spread_in": sp, "gpm": 1.2, "standard": "ASME A112.18.1 / WaterSense"}
    if aid == "plumb_faucet_kitchen_pulldown":
        h, r = f["h"], f["reach"]
        k.add(lathe("Base", [(0, 0), (1.3 * IN, 0), (1.1 * IN, 1 * IN), (0.7 * IN, 2.5 * IN), (0, 2.5 * IN)], k.steel, segs=48))
        tube(k, "Neck", [(0, 0, 2.5), (0, 0, h - 3)] + [(0, -3 + 3 * math.cos(math.radians(a)), h - 3 + 3 * math.sin(math.radians(a))) for a in range(0, 181, 15)][1:] + [(0, -6, h - 6)], 1.0, k.steel, n=4)
        k.add(lathe("SprayHead", [(0, 0), (0.75 * IN, 0), (0.7 * IN, 2.4 * IN), (0.5 * IN, 3.0 * IN), (0, 3.0 * IN)], k.steel, segs=48, location=(0, -6 * IN, (h - 9) * IN)))
        box(k, "Lever", 1.0, 3.8, -0.3, 0.3, 4.0, 4.6, k.steel, bevel=0.35)
        k.port("Hot", (-0.4, 0, -1.5), 0.375, "compression"); k.port("Cold", (0.4, 0, -1.5), 0.375, "compression")
        return {"h_in": h, "reach_in": r, "gpm": 1.8}
    if aid == "plumb_showerhead":
        tube(k, "Arm", [(0, 0, 0), (0, -f["arm"] * 0.7, 0), (0, -f["arm"], -1.5)], 0.75, k.chrome, n=5)
        disc(k, "Flange", (0, 0, 0), 1.4, 0.4, k.chrome, axis="-y")
        head = lathe("Head", [(0, 0), (0.5 * IN, 0), (f["dia"] / 2 * IN, 1.2 * IN), (f["dia"] / 2 * IN, 1.6 * IN), (0, 1.6 * IN)], k.chrome, segs=64)
        head.rotation_euler = (math.radians(200), 0, 0)
        head.location = (0, -f["arm"] * IN, -1.5 * IN)
        k.add(head)
        disc(k, "ArmNut", (0, -f["arm"] + 0.2, -1.4), 0.55, 0.5, k.chrome, axis="-y")        # swivel ball nut
        box(k, "SprayKnob", f["dia"] / 2 - 0.4, f["dia"] / 2 + 0.3, -f["arm"] - 0.4, -f["arm"] + 0.4, -2.4, -1.8, k.chrome, bevel=0.35)   # spray selector
        k.port("Arm", (0, 0.5, 0), 0.5, "npt")
        return {"gpm": f["gpm"], "mount_h_in": FR["shower_head_h_in"]}
    if aid == "plumb_tub_spout":
        disc(k, "Flange", (0, 0, 0), 1.2, 0.3, k.chrome, axis="-y")
        sp = lathe("Spout", [(0, 0), (1.1 * IN, 0), (1.0 * IN, f["reach"] * 0.7 * IN), (0.7 * IN, f["reach"] * IN), (0, f["reach"] * IN)], k.chrome, segs=48)
        sp.rotation_euler = (math.pi / 2, 0, 0)
        sp.scale = (1.3, 1.0, 1.0)
        k.add(sp)
        box(k, "DiverterKnob", -0.3, 0.3, -f["reach"] + 1, -f["reach"] + 1.6, 0.9, 2.0, k.chrome, bevel=0.4)
        disc(k, "Aerator", (0, -f["reach"] + 0.6, -0.9), 0.55, 0.15, k.chrome)
        disc(k, "SetScrewNut", (0, -0.9, -1.0), 0.18, 0.2, k.chrome)
        k.port("Supply", (0, 0.5, 0), 0.5, "npt")
        return {"diverter": True}
    if aid == "plumb_water_heater_50gal":
        r, h = f["dia"] / 2, f["h"]
        k.add(lathe("Tank", [(0, 1.5 * IN), (r * IN, 1.5 * IN), (r * IN, (h - 3) * IN), (r * 0.9 * IN, (h - 1) * IN), (r * 0.4 * IN, h * IN), (0, h * IN)], k.enamel, segs=64))
        k.add(lathe("Pan", [(0, 0), ((r + 2) * IN, 0), ((r + 2) * IN, 2.0 * IN), ((r + 1.8) * IN, 2.0 * IN), ((r + 1.8) * IN, 0.2 * IN), (0, 0.2 * IN)], k.white, segs=64))
        box(k, "GasControl", -2.5, 2.5, -r - 2.2, -r + 0.5, 10, 16, k.dark, bevel=0.2)
        box(k, "Label", -3, 3, -r - 0.05, -r + 0.2, 22, 34, M("pex_blue", 0.6), bevel=0.05)
        for s, nm, mat in ((-1, "Cold", k.blue), (1, "Hot", k.red)):
            tube(k, f"Nipple{nm}", [(s * 5, 0, h - 1), (s * 5, 0, h + 4)], 0.9, k.copper, n=4)
            disc(k, f"Collar{nm}", (s * 5, 0, h + 1.5), 0.6, 0.6, mat)
            k.port(nm, (s * 5, 0, h + 4), 0.75, "union")
        tube(k, "Flue", [(0, 2, h - 0.5), (0, 2, h + 8)], 3.5, k.pvc, n=4)
        box(k, "PowerVent", -5, 5, -3, 7, h + 1, h + 7, k.dark, bevel=0.15)
        tube(k, "TPValve", [(r - 1, 0, h - 6), (r + 2, 0, h - 6)], 0.8, k.brass, n=4)
        tube(k, "TPDischarge", [(r + 2, 0, h - 6), (r + 2, 0, 6)], 0.875, k.copper, n=10)
        tube(k, "DrainValve", [(0, -r, 8), (0, -r - 2, 8)], 0.75, k.brass, n=4)
        # thermal expansion tank on the cold inlet (IPC 607.3.2, closed system with a check / PRV at the main)
        tube(k, "ExpansionTank_Tee", [(-5, 0, h + 4), (-5, 0, h + 7), (-11, 0, h + 7)], 0.9, k.copper, n=6)
        k.add(lathe("ExpansionTank", [(0, 0), (4.0 * IN, 0.6 * IN), (4.0 * IN, 9.0 * IN), (3.2 * IN, 11.0 * IN), (0.8 * IN, 11.6 * IN), (0, 11.6 * IN)],
                    M("pex_blue", 0.4), segs=48, location=(-11 * IN, 0, (h - 5) * IN)))
        # gas supply: shutoff valve within 6 ft + sediment trap (tee + capped drip leg) before the control (IRC G2419.4 / G2420.5)
        gx, gy = -r - 4, -r + 1
        steel = k.dark
        tube(k, "GasPipe_Riser", [(gx, gy, 13), (gx, gy, 66)], 0.84, steel, n=10)
        tube(k, "GasPipe_Branch", [(gx, gy, 13), (-2.5, -r - 1.2, 13)], 0.84, steel, n=6)
        tube(k, "GasShutoff_Valve", [(gx, gy, 38), (gx, gy, 41)], 1.4, k.brass, n=4)
        box(k, "GasShutoff_Lever", gx - 0.3, gx + 0.3, gy - 4.2, gy - 0.6, 39.2, 39.8, M("pex_red", 0.5), bevel=0.2)
        tube(k, "SedimentTrap_DripLeg", [(gx, gy, 13), (gx, gy, 6)], 0.84, steel, n=6)
        disc(k, "SedimentTrap_Cap", (gx, gy, 5.6), 0.62, 0.6, steel)
        k.port("Gas", (gx, gy, 66), 0.5, "npt"); k.port("Vent", (0, 2, h + 8), 3.0, "dwv_hub")
        return {"gallons": 50, "first_hour_gal": f["first_hour_gal"], "standard": "ANSI Z21.10.1", "t_and_p_discharge_above_floor_in": 6,
                "expansion_tank": True, "gas_shutoff": True, "sediment_trap": True,
                "rule": "IPC 504.6 T&P to 6 in AFF; IPC 607.3.2 expansion tank; IRC G2419.4 sediment trap, G2420.5 shutoff"}
    if aid == "plumb_water_main_set":
        tube(k, "ServicePipe", [(-14, 0, 6), (14, 0, 6)], PIPE["copper_l"]["1"]["od"], k.copper, n=14)
        tube(k, "RiserPipe", [(-14, 0, 0), (-14, 0, 6)], PIPE["copper_l"]["1"]["od"], k.copper, n=6)    # service rises through the slab
        k.add(lathe("SlabSleeve", [(0, 0), (1.1 * IN, 0), (1.1 * IN, 0.6 * IN), (0, 0.6 * IN)], k.rubber, segs=32, location=(-14 * IN, 0, 0)))
        for s in (-1, 1):
            tube(k, f"Valve{s}", [(s * 9 - 1.5, 0, 6), (s * 9 + 1.5, 0, 6)], 1.8, k.brass, n=4)
            box(k, f"Lever{s}", s * 9 - 0.3, s * 9 + 0.3, -0.3, 4.0, 7.0, 7.4, M("pex_red", 0.5), bevel=0.25)
        box(k, "Meter", -3.5, 3.5, -2.5, 2.5, 3.5, 9.0, k.brass, bevel=0.2)
        disc(k, "Dial", (0, 0, 9.0), 2.2, 0.4, k.glass)
        k.port("Street", (-14, 0, 0), 1.0, "union"); k.port("House", (14, 0, 6), 1.0, "union")
        return {"service_in": f["service"]}
    if aid == "plumb_sump_basin_pump":
        r, dep = f["basin_dia"] / 2, f["basin_depth"]
        k.add(lathe("BasinRim", [(r * IN, -dep * IN), ((r + 0.4) * IN, -dep * IN), ((r + 1.5) * IN, 0), ((r + 1.5) * IN, 0.4 * IN), (r * IN, 0.4 * IN)], k.dark, segs=64, closed=True))
        disc(k, "Lid", (0, 0, 0.4), r + 1.2, 0.5, k.white)
        tube(k, "DischargePipe", [(r * 0.4, 0, -dep + 10), (r * 0.4, 0, 30)], f["discharge"] + 0.4, k.pvc, n=10)
        box(k, "PumpBody", r * 0.4 - 4, r * 0.4 + 4, -4, 4, -dep + 0.2, -dep + 10, k.dark, bevel=0.3)
        tube(k, "FloatSwitch", [(r * 0.4 - 4.5, 0, -dep + 8), (r * 0.4 - 7.5, 0, -dep + 11)], 1.4, k.white, n=3)
        tube(k, "CheckValve", [(r * 0.4, 0, 12), (r * 0.4, 0, 16)], f["discharge"] + 1.2, k.dark, n=4)
        disc(k, "Grommet", (-r * 0.4, 0, 0.9), 0.8, 0.3, k.rubber)
        k.port("Discharge", (r * 0.4, 0, 30), 1.5, "dwv_hub")
        return {"pump_hp": f["pump_hp"], "basin_in": [f["basin_dia"], dep]}
    if aid == "plumb_spigot_frostfree":
        L = f["length"]
        disc(k, "Flange", (0, 0, 0), 1.6, 0.4, k.brass, axis="-y")
        tube(k, "Body", [(0, L, 0), (0, -1.5, 0)], 1.1, k.brass, n=10)
        tube(k, "Nozzle", [(0, -1.5, 0), (0, -2.0, -0.8), (0, -2.0, -2.0)], 0.9, k.brass, n=4)
        wheel = lathe("Handle", [(0.15 * IN, 0), (1.2 * IN, 0), (1.25 * IN, 0.4 * IN), (0.15 * IN, 0.4 * IN)], M("pex_red", 0.5), segs=48, closed=True)
        wheel.rotation_euler = (math.pi / 2, 0, 0)
        wheel.location = (0, -2.6 * IN, 0.4 * IN)
        k.add(wheel)
        tube(k, "Stem", [(0, -2.0, 0.4), (0, -2.6, 0.4)], 0.3, k.brass, n=2, segs=24)
        disc(k, "PackingNut", (0, -2.0, 0.4), 0.5, 0.35, k.brass, axis="-y")
        hub(k, "InletCup", (0, L - 0.5, 0), "y", 0.85, 1.0, k.brass)
        k.add(lathe("VacuumBreaker", [(0, 0), (0.5 * IN, 0), (0.5 * IN, 0.8 * IN), (0, 1.0 * IN)], k.brass, segs=32, location=(0, -1.8 * IN, 0.4 * IN)))
        k.port("Supply", (0, L, 0), 0.5, "sweat")
        return {"frost_free_len_in": L, "vacuum_breaker": True, "mount_h_in": FR["hose_bibb"]["h_in"]}
    if aid == "plumb_disposer":
        r, h = f["dia"] / 2, f["h"]
        k.add(lathe("Body", [(0, 0), (r * 0.8 * IN, 0), (r * IN, 2 * IN), (r * IN, (h - 3) * IN), (r * 0.6 * IN, (h - 1) * IN), (1.8 * IN, h * IN), (0, h * IN)], k.dark, segs=64))
        disc(k, "ResetButton", (0, 0, 0.0), 0.35, 0.3, M("pex_red", 0.5))        # thermal overload reset on the bottom
        disc(k, "SinkFlangeNut", (0, 0, h + 0.8), 3.4, 0.4, k.steel)
        disc(k, "Strainer", (0, 0, h + 1.2), 3.0, 0.15, k.steel)
        k.add(lathe("MountRing", [(1.8 * IN, h * IN), (3.2 * IN, h * IN), (3.2 * IN, (h + 0.8) * IN), (1.8 * IN, (h + 0.8) * IN)], k.steel, segs=64, closed=True))
        tube(k, "Outlet", [(r, 0, h - 4), (r + 4, 0, h - 4)], 1.5, k.dark, n=4)
        k.port("Sink", (0, 0, h + 0.8), 3.5, "sink_flange"); k.port("Drain", (r + 4, 0, h - 4), 1.5, "slip_joint")
        return {"hp": f["hp"]}
    if aid == "plumb_expansion_tank":
        r, h = f["dia"] / 2, f["h"]
        k.add(lathe("Tank", [(0, 0), (r * 0.7 * IN, 0.4 * IN), (r * IN, 2 * IN), (r * IN, (h - 2) * IN), (r * 0.7 * IN, (h - 0.4) * IN), (0, h * IN)], M("pex_blue", 0.4), segs=64))
        tube(k, "ThreadedFitting", [(0, 0, h), (0, 0, h + 2)], 0.9, k.brass, n=4)
        disc(k, "AirValveCap", (0, 0, -0.3), 0.3, 0.4, k.dark)          # Schrader pre-charge valve on the bottom
        k.port("System", (0, 0, h + 2), 0.75, "npt")
        return {"gallons": f["gal"]}
    if aid == "plumb_aav":
        k.add(lathe("Body", [(0, 0), (0.9 * IN, 0), (0.9 * IN, 1.5 * IN), (f["dia"] / 2 * IN, 2.2 * IN), (f["dia"] / 2 * IN, (f["h"] - 1) * IN), (1.0 * IN, f["h"] * IN), (0, f["h"] * IN)], k.dark, segs=48))
        k.port("Vent", (0, 0, 0), 1.5, "dwv_spigot")
        return {"standard": "ASSE 1051", "install": "4 in above the trap weir"}
    raise KeyError(aid)


# ------------------------------------------------------------------ hardware
def build_hardware(aid, k):
    if aid == "plumb_dielectric_union":
        k.add(lathe("Union", [(0, 0), (0.6 * IN, 0), (0.75 * IN, 0.4 * IN), (0.75 * IN, 1.2 * IN), (0.95 * IN, 1.3 * IN), (0.95 * IN, 2.1 * IN), (0.6 * IN, 2.5 * IN), (0, 2.5 * IN)], k.brass, segs=48))
        k.add(lathe("Insulator", [(0, 1.15 * IN), (0.9 * IN, 1.15 * IN), (0.9 * IN, 1.3 * IN), (0, 1.3 * IN)], k.rubber, segs=48))
        k.port("Steel", (0, 0, 0), 0.75, "npt"); k.port("Copper", (0, 0, 2.5), 0.75, "sweat")
        return {"use": "copper to steel tank nipple (galvanic isolation)"}
    if aid == "plumb_escutcheon":
        k.add(lathe("GripRing", [(0.36 * IN, 0.05 * IN), (0.44 * IN, 0.05 * IN), (0.44 * IN, 0.35 * IN), (0.36 * IN, 0.35 * IN)], k.steel, segs=32, closed=True))   # spring clip on the pipe
        k.port("Pipe", (0, 0, 0), 0.5, "slip_over")
        k.add(lathe("Escutcheon", [(0.35 * IN, 0), (1.25 * IN, 0), (1.2 * IN, 0.2 * IN), (0.5 * IN, 0.55 * IN), (0.35 * IN, 0.55 * IN)], k.chrome, segs=64, closed=True))
        return {"pipe_in": 0.5}
    if aid in ("plumb_supply_line_braided", "plumb_toilet_supply"):
        L = 16 if aid == "plumb_supply_line_braided" else 12
        path = [(0, 0, 0)] + [(1.2 * math.sin(i / 3.0), 0, i * L / 24) for i in range(1, 24)] + [(0, 0, L)]
        tube(k, "SupplyLine", path, 0.45, k.steel, n=2)
        for z in (0, L):
            box(k, f"Nut{z}", -0.45, 0.45, -0.45, 0.45, z - 0.5, z + 0.5, k.chrome, bevel=0.2)
        if aid == "plumb_toilet_supply":
            disc(k, "Cone", (0, 0, L + 0.5), 0.6, 0.5, k.white)
        k.port("Stop", (0, 0, 0), 0.375, "compression"); k.port("Fixture", (0, 0, L), 0.375, "faucet_thread")
        return {"length_in": L}
    if aid == "plumb_pipe_hanger":
        r = PIPE["pvc_dwv"]["2"]["od"] / 2 + 0.1
        ring = [(r * math.cos(math.radians(a)), 0, -r + r * math.sin(math.radians(a))) for a in range(-90, 271, 10)]
        tube(k, "ClevisHanger", ring, 0.22, k.steel, n=1, segs=16)
        tube(k, "Rod", [(0, 0, 0), (0, 0, 10)], 0.375, k.steel, n=10)
        box(k, "Nut", -0.35, 0.35, -0.35, 0.35, 0.1, 0.6, k.steel, bevel=0.2)
        k.port("Ceiling", (0, 0, 10), 0.375, "threaded_rod")
        return {"pipe_in": 2.0, "spacing_ft": MEP["support_spacing"]["pvc_dwv"]["every_ft"]}
    if aid == "plumb_pipe_strap":
        r = PIPE["pex"]["0.75"]["od"] / 2 + 0.05
        arc_pts = [(r * math.cos(math.radians(a)), 0, r * math.sin(math.radians(a))) for a in range(0, 181, 8)]
        tube(k, "Strap", [(r + 0.8, 0, 0)] + arc_pts + [(-r - 0.8, 0, 0)], 0.12, k.copper, n=1, segs=16)
        for s in (-1, 1):
            disc(k, f"Nail{s}", (s * (r + 0.55), 0, 0.06), 0.15, 0.25, k.steel, segs=32)
        k.port("Pipe", (0, 0, r), 0.75, "holds")
        return {"pipe_in": 0.75, "spacing_ft": MEP["support_spacing"]["pex"]["every_ft"]}
    if aid == "plumb_vent_roof_boot":
        fl = FX[aid]["flange"]
        box(k, "Flange", -fl / 2, fl / 2, -fl / 2, fl / 2, 0, 0.15, M("cast_iron", 0.5), bevel=0.06)
        k.add(lathe("Cone", [(2.6 * IN, 0.1 * IN), (3.4 * IN, 0.1 * IN), (2.2 * IN, 5 * IN), (1.8 * IN, 5.4 * IN), (1.75 * IN, 4.5 * IN)], k.rubber, segs=48, closed=True))
        tube(k, "VentPipe", [(0, 0, -6), (0, 0, 12)], PIPE["pvc_dwv"]["3"]["od"], k.pvc, n=10)
        k.port("Stack", (0, 0, -6), 3.0, "dwv_spigot")
        return {"pipe_in": FX[aid]["pipe"], "above_roof_in": 12}
    if aid == "plumb_meter_water":
        box(k, "Body", -3.5, 3.5, -2.2, 2.2, 0, 4.0, k.brass, bevel=0.2)
        disc(k, "Lid", (0, 0, 4.0), 2.3, 0.4, k.iron)
        disc(k, "Dial", (0, 0, 4.2), 1.8, 0.2, k.glass)
        disc(k, "Register", (0, 0, 4.4), 1.2, 0.15, k.dark)               # odometer register under the glass
        box(k, "ValveTailpiece", 5.0, 6.8, -0.5, 0.5, 1.5, 2.5, k.brass, bevel=0.15)   # meter valve on the house side
        box(k, "ValveHandle", 5.6, 6.2, -1.6, 1.6, 2.5, 2.8, k.brass, bevel=0.25)
        for s in (-1, 1):
            tube(k, f"Spud{s}", [(s * 3.5, 0, 2), (s * 5.0, 0, 2)], 1.3, k.brass, n=4)
            k.port(f"{'In' if s < 0 else 'Out'}", (s * 5.0, 0, 2), 0.75, "meter_coupling")
        return {"size_in": "5/8 x 3/4"}
    raise KeyError(aid)




def family_of(aid):
    if aid in ("plumb_pvc_dwv_1_5", "plumb_pvc_dwv_2", "plumb_pvc_dwv_3", "plumb_pvc_dwv_4", "plumb_pex_half", "plumb_pex_3q"):
        return "pipe", build_pipe
    if aid.startswith("plumb_dwv_"):
        return "dwv", build_dwv
    if aid.startswith("plumb_pex_"):
        return "pex", build_pex
    if aid.startswith("plumb_valve_"):
        return "valves", build_valve
    if aid in ("plumb_dielectric_union", "plumb_escutcheon", "plumb_supply_line_braided", "plumb_toilet_supply", "plumb_pipe_hanger",
               "plumb_pipe_strap", "plumb_vent_roof_boot", "plumb_meter_water"):
        return "hardware", build_hardware
    return "fixtures", build_fixture


def build(aid):
    reset_scene()
    k = Kit()
    root = add_empty(aid, (0, 0, 0))
    fam, fn = family_of(aid)
    info = fn(aid, k) or {}
    k.parts.append(add_mount("Anchor_Mount", (0, 0, 0)))
    for o in k.parts:
        parent_to(o, root)
    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for o in k.parts:
        if o.type == "MESH":
            for c in o.bound_box:
                w = o.matrix_world @ __import__("mathutils").Vector(c)
                xs.append(w.x); ys.append(w.y); zs.append(w.z)
    size = (max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs))
    center = ((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, (max(zs) + min(zs)) / 2)
    finish(root, aid, size, center)
    sheet = {"factory": FACTORY, "family": fam, "ports": k.ports, "front": "-Y",
             "standards": ["mep_standards.pipe / fixture_products / fixtures_rules", "ASTM D2665", "ASTM F876", "ASME A112.19.2", "ASME A112.18.1"]}
    sheet.update(info)
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} plumbing products.")


if __name__ == "__main__":
    main()
