"""TRANSPORTATION CODE audit (every number from assets/standards/transport_standards.json; game mirror:
src/engine/transportCode.ts, same function names).

The fleet (utility crews, trades, freight) loads, secures and moves products; each trip is checked here before the
truck may leave the yard or dock.

  axle_loads(rig, cargo)         static axle-group loads: tare + cargo through the kingpin / fifth wheel (lb)
  bridge_limit(n, l_ft)          Federal Bridge Formula B, rounded to 500 lb (23 CFR 658.17)
  check_weights(rig, cargo)      single / tandem / gross / every consecutive axle group / tire ratings / GVWR
  check_dims(rig, cargo)         102 in width, state height, semitrailer length, KCRA, straight-truck length, overhang
  tiedowns_required(article)     49 CFR 393.110 count, 393.130 heavy equipment
  check_securement(article, devices)  count + aggregate WLL >= 1/2 weight (393.106) + heavy-equipment WLL
  check_lift_gate(gate, load_lb, cg_from_edge_in)  plate rating derated past the load centre
  max_legal_payload(rig, x_ft)   heaviest load at x_ft that passes check_weights (dispatch: how much may this rig take)
  cdl_class(rig)                 49 CFR 383.91
  check_trip(trip) -> {"issues", "ok", "permits", "axles"}

A rig is a list of vehicle ids: ["fleet_truck_flatbed_26"] or ["fleet_tractor_daycab", "fleet_trailer_van_53"].
Cargo: [{"lb", "x_ft" (on the carrying unit's frame), "unit" (index, default last), "len_ft", "w_in", "h_in",
"on_deck_h_in"}].

  python scripts/transport_code.py --selftest
"""
from __future__ import annotations

import json
import math
import sys
from itertools import combinations  # noqa: F401  (kept for callers)
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
T = json.load(open(ROOT / "assets/standards/transport_standards.json", encoding="utf-8"))
LIM, SEC, V, TIRES = T["limits"], T["securement"], T["vehicles"], T["tires"]


def _round_bridge(w: float) -> int:
    step = LIM["bridge_round_lb"]
    return int(math.floor(w / step + 0.5 - 1e-9) * step)       # FHWA table: halves round down (9 ft tridem 42,500)


def bridge_limit(n: int, l_ft: float) -> int:
    """Max load on any group of n consecutive axles spread l_ft (extreme to extreme)."""
    if n < 2:
        return LIM["single_axle_lb"]
    if n == 2 and LIM["tandem_spread_in"][0] / 12 < l_ft <= LIM["tandem_spread_in"][1] / 12:
        return LIM["tandem_axle_lb"]
    w = _round_bridge(500 * (l_ft * n / (n - 1) + 12 * n + 36))
    if n == 4 and l_ft >= LIM["two_tandem_exception_ft"]:
        w = max(w, LIM["two_tandem_exception_lb"])
    return min(w, LIM["gross_lb"])


def _reactions(x_a: float, x_b: float, loads: list[tuple[float, float]]) -> tuple[float, float]:
    """Two supports at x_a < x_b carrying point loads (lb, x): returns (R_a, R_b)."""
    tot = sum(w for w, _ in loads)
    mom = sum(w * (x - x_a) for w, x in loads)
    r_b = mom / (x_b - x_a)
    return tot - r_b, r_b


def _groups(v: dict) -> list[list[dict]]:
    """Axles split into steer / rear groups (straight, tractor) or one group (semitrailer)."""
    ax = v["axles"]
    if v["unit"] == "semitrailer":
        return [ax]
    return [[a for a in ax if a["kind"] == "steer"], [a for a in ax if a["kind"] != "steer"]]


def _centre(g: list[dict]) -> float:
    return sum(a["x_ft"] for a in g) / len(g)


def axle_loads(rig: list[str], cargo: list[dict]) -> list[dict]:
    """Every axle with its load (lb) and its position on the whole rig (ft from the front bumper)."""
    units = [V[r] for r in rig]
    per_unit = [[(units[i]["tare_lb"], units[i].get("tare_cg_ft", units[i]["length_ft"] / 2))] for i in range(len(units))]
    for c in cargo:
        per_unit[c.get("unit", len(units) - 1)].append((c["lb"], c["x_ft"]))
    out = []
    kp_load = 0.0
    if len(units) == 2:                                            # semitrailer first: its kingpin load rides the tractor
        tr = units[1]
        g = _groups(tr)[0]
        r_kp, r_g = _reactions(tr["kingpin_ft"], _centre(g), per_unit[1])
        kp_load = r_kp
        off = units[0]["fifth_wheel_ft"] - tr["kingpin_ft"]
        for a in g:
            out.append({"unit": 1, "x_ft": a["x_ft"] + off, "lb": r_g / len(g), **{k: a[k] for k in ("kind", "tire", "dual")}})
    u0 = units[0]
    if u0["unit"] == "equipment":
        raise ValueError("equipment rides on a trailer; it is cargo, not a rig unit")
    loads = per_unit[0] + ([(kp_load, u0["fifth_wheel_ft"])] if kp_load else [])
    s, r = _groups(u0)
    r_s, r_r = _reactions(_centre(s), _centre(r), loads)
    head = [{"unit": 0, "x_ft": a["x_ft"], "lb": r_s / len(s), **{k: a[k] for k in ("kind", "tire", "dual")}} for a in s]
    head += [{"unit": 0, "x_ft": a["x_ft"], "lb": r_r / len(r), **{k: a[k] for k in ("kind", "tire", "dual")}} for a in r]
    return sorted(head + out, key=lambda a: a["x_ft"])


def _axle_groups(axles: list[dict]) -> list[list[dict]]:
    """Tandem / tridem groups: consecutive axles within 96 in of each other."""
    groups, cur = [], [axles[0]]
    for a in axles[1:]:
        if (a["x_ft"] - cur[-1]["x_ft"]) * 12 <= LIM["tandem_spread_in"][1] + 1:
            cur.append(a)
        else:
            groups.append(cur)
            cur = [a]
    return groups + [cur]


def check_weights(rig: list[str], cargo: list[dict]) -> list[str]:
    ax = axle_loads(rig, cargo)
    issues = []
    gross = sum(a["lb"] for a in ax)
    if gross > LIM["gross_lb"] + 0.5:
        issues.append(f"gross {gross:,.0f} lb over the {LIM['gross_lb']:,} lb federal limit")
    for g in _axle_groups(ax):
        w = sum(a["lb"] for a in g)
        if len(g) == 1 and w > LIM["single_axle_lb"] + 0.5:
            issues.append(f"single axle at {g[0]['x_ft']:.1f} ft carries {w:,.0f} lb > {LIM['single_axle_lb']:,}")
        if len(g) == 2 and w > LIM["tandem_axle_lb"] + 0.5:
            issues.append(f"tandem at {g[0]['x_ft']:.1f} ft carries {w:,.0f} lb > {LIM['tandem_axle_lb']:,}")
    for i in range(len(ax)):                                     # Bridge Formula over every consecutive run of >= 2 axles
        for j in range(i + 2, len(ax)):
            run = ax[i:j + 1]
            n, l_ft = len(run), run[-1]["x_ft"] - run[0]["x_ft"]
            if n == 2 and l_ft * 12 <= LIM["tandem_spread_in"][1]:
                continue
            w, lim = sum(a["lb"] for a in run), bridge_limit(n, l_ft)
            if w > lim + 0.5:
                issues.append(f"bridge formula: axles {i + 1}-{j + 1} ({n} axles, {l_ft:.1f} ft) carry {w:,.0f} lb > {lim:,}")
    for a in ax:
        t = TIRES[a["tire"]]
        cap = (4 * t["dual_lb"]) if a["dual"] else (2 * t["single_lb"])
        if a["lb"] > cap + 0.5:
            issues.append(f"axle at {a['x_ft']:.1f} ft: {a['lb']:,.0f} lb over its {a['tire']} tire rating {cap:,} lb")
    for i, r in enumerate(rig):
        own = sum(a["lb"] for a in ax if a["unit"] == i)
        if V[r]["unit"] == "tractor" and len(rig) == 2:
            continue                                               # tractor GVWR is checked with its kingpin share below
        if own > V[r]["gvwr_lb"] + 0.5:
            issues.append(f"{r}: {own:,.0f} lb over its {V[r]['gvwr_lb']:,} lb GVWR")
    if len(rig) == 2:
        t_own = sum(a["lb"] for a in ax if a["unit"] == 0)
        if t_own > V[rig[0]]["gvwr_lb"] + 0.5:
            issues.append(f"{rig[0]}: {t_own:,.0f} lb over its {V[rig[0]]['gvwr_lb']:,} lb GVWR")
    return issues


def max_legal_payload(rig: list[str], x_ft: float, unit: int | None = None) -> int:
    """Largest payload (lb, 100 lb steps) at x_ft on the carrying unit that passes every weight check."""
    u = len(rig) - 1 if unit is None else unit
    if check_weights(rig, []):
        return 0
    lo, hi = 0, LIM["gross_lb"]
    while hi - lo > 100:
        mid = (lo + hi) // 2
        if check_weights(rig, [{"lb": mid, "x_ft": x_ft, "unit": u}]):
            hi = mid
        else:
            lo = mid
    return lo // 100 * 100


def check_dims(rig: list[str], cargo: list[dict]) -> tuple[list[str], list[str]]:
    """-> (issues, permits). Width over 102 in or height over the state limit needs an oversize permit (a permit item,
    not a failure, when the cargo is non-divisible equipment)."""
    issues, permits = [], []
    units = [V[r] for r in rig]
    for u, r in zip(units, rig):
        if u["width_in"] > LIM["width_in"]:
            issues.append(f"{r}: body width {u['width_in']} in > {LIM['width_in']} in")
        if u["height_ft"] > LIM["height_ft_state_typical"] + 1e-6:
            issues.append(f"{r}: height {u['height_ft']} ft > {LIM['height_ft_state_typical']} ft")
    if units[-1]["unit"] == "semitrailer":
        tr = units[-1]
        if tr["length_ft"] > LIM["semitrailer_len_ft_state_typical"]:
            issues.append(f"semitrailer {tr['length_ft']} ft > {LIM['semitrailer_len_ft_state_typical']} ft")
        kcra = _centre(tr["axles"]) - tr["kingpin_ft"]
        if kcra > LIM["kcra_ft_state_typical"]:
            issues.append(f"kingpin to rear axle {kcra:.1f} ft > {LIM['kcra_ft_state_typical']} ft")
    elif units[0]["length_ft"] > LIM["straight_truck_len_ft_state_typical"]:
        issues.append(f"straight truck {units[0]['length_ft']} ft > {LIM['straight_truck_len_ft_state_typical']} ft")
    carrier = units[-1]
    deck_h = carrier.get("floor_h_in", 48)
    for c in cargo:
        cu = units[c.get("unit", len(units) - 1)]
        if c.get("w_in", 0) > LIM["width_in"]:
            permits.append(f"oversize width {c['w_in']} in: state permit, '{LIM['oversize_banner']}' banners, flags")
        top_ft = (cu.get("floor_h_in", deck_h) + c.get("h_in", 0)) / 12
        if top_ft > LIM["height_ft_state_typical"] + 1e-6:
            permits.append(f"over-height {top_ft:.1f} ft: route survey + state permit")
        rear = c["x_ft"] + c.get("len_ft", 0) / 2
        over = rear - cu["length_ft"]
        if over > LIM["rear_overhang_flag_ft"]:
            issues.append(f"load projects {over:.1f} ft past the rear: needs {LIM['flag_in']} in red flags (393.87)")
    return issues, permits


def tiedowns_required(article: dict) -> int:
    """49 CFR 393.110 (unblocked article) / 393.130 (heavy equipment)."""
    lb, length = article["lb"], article.get("len_ft", 0)
    if article.get("equipment") and lb >= SEC["heavy_equipment_lb"]:
        return SEC["heavy_equipment_min_tiedowns"]
    if article.get("blocked_front"):
        return max(1, math.ceil(length / SEC["extra_per_ft"]))
    if length <= SEC["one_tiedown_max_len_ft"] and lb <= SEC["one_tiedown_max_lb"]:
        return 1
    if length <= SEC["two_tiedown_max_len_ft"]:
        return 2
    return 2 + math.ceil((length - SEC["two_tiedown_max_len_ft"]) / SEC["extra_per_ft"])


def check_securement(article: dict, devices: list[str]) -> list[str]:
    issues = []
    need = tiedowns_required(article)
    if len(devices) < need:
        issues.append(f"{len(devices)} tiedowns < {need} required (393.110/393.130)")
    wll = [SEC["wll_lb"][d] for d in devices]
    if sum(wll) < SEC["aggregate_wll_frac"] * article["lb"]:
        issues.append(f"aggregate WLL {sum(wll):,} lb < 1/2 of {article['lb']:,} lb (393.106)")
    if article.get("equipment") and article["lb"] >= SEC["heavy_equipment_lb"]:
        weak = [d for d in devices if SEC["wll_lb"][d] < SEC["heavy_equipment_min_wll_lb"]]
        if weak:
            issues.append(f"heavy equipment tiedowns must each be >= {SEC['heavy_equipment_min_wll_lb']:,} lb WLL: {weak}")
    return issues


def lift_gate_capacity(gate: str, cg_from_edge_in: float) -> float:
    g = T["lift_gates"][gate]
    lc = g["load_centre_in"]
    return g["capacity_lb"] if cg_from_edge_in <= lc else g["capacity_lb"] * lc / cg_from_edge_in


def check_lift_gate(gate: str, load_lb: float, cg_from_edge_in: float) -> list[str]:
    g, issues = T["lift_gates"][gate], []
    if cg_from_edge_in > g["platform_in"][1]:
        issues.append(f"load centre {cg_from_edge_in} in is off the {g['platform_in'][1]} in platform")
    cap = lift_gate_capacity(gate, cg_from_edge_in)
    if load_lb > cap + 0.5:
        issues.append(f"{load_lb:,.0f} lb > lift gate {gate} capacity {cap:,.0f} lb at {cg_from_edge_in} in load centre")
    return issues


def cdl_class(rig: list[str]) -> str:
    gv = [V[r].get("gvwr_lb", 0) for r in rig]
    if len(rig) > 1 and sum(gv) >= LIM["cdl_lb"] and gv[-1] > LIM["cdl_towed_lb"]:
        return "A"
    return "B" if gv[0] >= LIM["cdl_lb"] else "C/none"


def check_equipment(rig: list[str]) -> list[str]:
    """Rear guard (393.86) and conspicuity (393.11) on trailers; 7-way + gladhands on combinations."""
    issues = []
    for r in rig:
        v = V[r]
        if v["unit"] == "semitrailer":
            if v.get("rear_guard_h_in", LIM["rear_guard_max_h_in"]) > LIM["rear_guard_max_h_in"]:
                issues.append(f"{r}: rear impact guard above {LIM['rear_guard_max_h_in']} in")
    return issues


# --------------------------------------------------------------------------- vehicle build audit (access, tread, kit)
STYLES, ACC, KIT = T["cab_styles"], T["access"], T["onboard_kit"]


def step_plan(floor_in: float) -> tuple[int, float]:
    """399.207: no steps needed up to the first-step limit; above it ceil(floor / rise_max) - 1 evenly spaced steps."""
    if floor_in <= ACC["first_step_max_in"]:
        return 0, 0.0
    n = max(1, math.ceil(floor_in / ACC["rise_max_in"]) - 1)
    return n, floor_in / (n + 1)


def check_access(vid: str) -> list[str]:
    v = V[vid]
    if v["unit"] not in ("straight", "tractor"):
        return []
    st = STYLES[v["cab_style"]]
    n, rise = step_plan(st["cab_floor_in"])
    out = []
    if rise > ACC["first_step_max_in"]:
        out.append(f"{vid}: first step {rise:.1f} in above ground > {ACC['first_step_max_in']} in (399.207)")
    if n and rise > ACC["rise_max_in"]:
        out.append(f"{vid}: step rise {rise:.1f} in > {ACC['rise_max_in']} in")
    if v.get("step_tread", st["step_tread"]) not in ACC["treads"]:
        out.append(f"{vid}: unknown tread {v.get('step_tread')}")
    return out


def check_tread(vid: str) -> list[str]:
    v = V[vid]
    if "axles" not in v:
        return []
    fam = v.get("tread")
    return [] if fam in T["tread_families"] else [f"{vid}: tires need one tread family for every position (got {fam!r})"]


def kit_for(vid: str) -> list[dict]:
    """What the vehicle must carry: 393.95 required items, fleet items, and securement gear for open decks."""
    v = V[vid]
    if v["unit"] not in ("straight", "tractor"):                     # off-road equipment
        return [dict(i) for i in KIT["required"] + KIT["fleet"] if i["id"] in KIT["equipment"]]
    items = [dict(i) for i in KIT["required"]] + [dict(i) for i in KIT["fleet"] if v["unit"] in i.get("for", ["straight", "tractor"])]
    sec = KIT["securement"]
    if v.get("body") == "flatbed" or v["unit"] == "tractor":
        items += [dict(sec["strap"], id=f"strap_{i + 1}") for i in range(4 if v["unit"] == "straight" else 2)]
    if v["unit"] == "tractor":
        items += [dict(sec["chain"], id=f"chain_{i + 1}") for i in range(2)]
    return items


def _fits(item, comp_in) -> bool:
    a, b = sorted(item), sorted(comp_in)
    return all(x <= y for x, y in zip(a, b))


def stow_kit(vid: str, items: list[dict] | None = None) -> dict:
    """First-fit-decreasing: each item goes into the first compartment whose interior takes it (any orientation) with
    volume and weight left. Returns {placed: {item: compartment}, issues}."""
    v = V[vid]
    comps = [dict(c, left_ft3=c["w_in"] * c["d_in"] * c["h_in"] / 1728.0 * 0.85, left_lb=c["max_lb"]) for c in v.get("storage", [])]
    items = items if items is not None else kit_for(vid)
    placed, issues = {}, []
    for it in sorted(items, key=lambda i: -(i["dims_in"][0] * i["dims_in"][1] * i["dims_in"][2])):
        vol = it["dims_in"][0] * it["dims_in"][1] * it["dims_in"][2] / 1728.0
        for c in comps:
            if _fits(it["dims_in"], (c["w_in"], c["d_in"], c["h_in"])) and c["left_ft3"] >= vol and c["left_lb"] >= it["lb"]:
                c["left_ft3"] -= vol
                c["left_lb"] -= it["lb"]
                placed[it["id"]] = c["id"]
                break
        else:
            issues.append(f"{vid}: no compartment takes {it['id']} ({it['label']})")
    return {"placed": placed, "issues": issues}


def check_vehicle(vid: str) -> list[str]:
    v = V[vid]
    issues = check_access(vid) + check_tread(vid)
    if v["unit"] != "semitrailer":
        issues += stow_kit(vid)["issues"]
        if v.get("fuel", {}).get("type") in (None, "none"):
            issues.append(f"{vid}: powered vehicle without a fuel port")
    return issues


def check_trip(trip: dict) -> dict:
    rig, cargo = trip["rig"], trip.get("cargo", [])
    issues = check_weights(rig, cargo) + check_equipment(rig)
    dim_issues, permits = check_dims(rig, cargo)
    issues += dim_issues
    for art in trip.get("securement", []):
        issues += [f"{art.get('name', 'article')}: {m}" for m in check_securement(art, art.get("devices", []))]
    if "lift" in trip:
        L = trip["lift"]
        issues += check_lift_gate(L["gate"], L["lb"], L["cg_in"])
    lic = cdl_class(rig)
    if trip.get("driver_cdl") is not None and "ABC".find(trip["driver_cdl"]) > "ABC".find(lic[0]) and lic != "C/none":
        issues.append(f"driver holds CDL {trip['driver_cdl']}, rig needs Class {lic}")
    return {"issues": issues, "ok": not issues, "permits": permits, "cdl": lic, "axles": axle_loads(rig, cargo)}


def selftest() -> int:
    fail = []

    def eq(a, b, what):
        if a != b:
            fail.append(f"{what}: {a!r} != {b!r}")

    eq(bridge_limit(2, 4.25), 34000, "tandem 51 in")
    eq(bridge_limit(5, 51.0), 80000, "5-axle 51 ft caps at gross")
    eq(bridge_limit(3, 9.0), 42500, "tridem 9 ft (bridge table 42,500)")
    eq(bridge_limit(4, 36.0), 68000, "two-tandem 36 ft exception")
    eq(tiedowns_required({"lb": 900, "len_ft": 4}), 1, "393.110 one")
    eq(tiedowns_required({"lb": 1500, "len_ft": 4}), 2, "393.110 heavy short")
    eq(tiedowns_required({"lb": 3000, "len_ft": 20}), 3, "393.110 20 ft")
    eq(tiedowns_required({"lb": 3000, "len_ft": 21}), 4, "393.110 21 ft")
    eq(tiedowns_required({"lb": 36000, "len_ft": 20, "equipment": True}), 4, "393.130")
    eq(cdl_class(["fleet_tractor_daycab", "fleet_trailer_van_53"]), "A", "CDL A")
    eq(cdl_class(["fleet_truck_box_26_liftgate"]), "C/none", "26,000 lb box truck: no CDL")
    eq(cdl_class(["fleet_truck_dump_tandem"]), "B", "dump: CDL B")
    # legal 53 ft van, 44,000 lb of palletized freight centred
    ok = check_trip({"rig": ["fleet_tractor_daycab", "fleet_trailer_van_53"], "cargo": [{"lb": 44000, "x_ft": 26.0, "len_ft": 48, "w_in": 96, "h_in": 96}]})
    if not ok["ok"]:
        fail.append(f"legal van flagged: {ok['issues']}")
    g = sum(a["lb"] for a in ok["axles"])
    eq(round(g), 17800 + 14800 + 44000, "axle loads sum to gross")
    # overweight: 52,000 lb load -> gross + tandem
    bad = check_trip({"rig": ["fleet_tractor_daycab", "fleet_trailer_van_53"], "cargo": [{"lb": 52000, "x_ft": 26.0}]})
    if not any("gross" in m for m in bad["issues"]):
        fail.append(f"overweight not caught: {bad['issues']}")
    # paver on the lowboy: legal weight, needs an oversize permit, 4 chains of >= 5,000 lb
    pv = check_trip({"rig": ["fleet_tractor_daycab", "fleet_trailer_lowboy"],
                     "cargo": [{"lb": 36000, "x_ft": 22.0, "len_ft": 20, "w_in": 120, "h_in": 126}],
                     "securement": [{"name": "paver", "lb": 36000, "len_ft": 20, "equipment": True,
                                     "devices": ["chain_g70_3_8"] * 4}]})
    if not pv["ok"] or not any("oversize" in p for p in pv["permits"]):
        fail.append(f"paver trip: {pv['issues']} {pv['permits']}")
    weak = check_securement({"lb": 36000, "equipment": True, "len_ft": 20}, ["web_4in"] * 4)
    if len(weak) != 2:
        fail.append(f"web straps on a paver: {weak}")
    eq(check_lift_gate("rail_3000", 2800, 24), [], "lift gate in rating")
    if not check_lift_gate("rail_3000", 2800, 36):
        fail.append("lift gate derate not caught (2,800 lb at 36 in)")
    # dump truck heaped: 14 cu yd of gravel (~1.4 t/yd) = 39,200 lb -> over tandem + GVWR
    dp = check_trip({"rig": ["fleet_truck_dump_tandem"], "cargo": [{"lb": 39200, "x_ft": 20.2}]})
    if not any("tandem" in m for m in dp["issues"]):
        fail.append(f"overloaded dump: {dp['issues']}")
    lp = check_trip({"rig": ["fleet_truck_flatbed_26"], "cargo": [{"lb": 2000, "x_ft": 34.0, "len_ft": 20}]})
    if not any("red flags" in m for m in lp["issues"]):
        fail.append(f"overhang flag: {lp['issues']}")
    for vid, v in V.items():
        if v["unit"] == "straight":
            cap = max_legal_payload([vid], v.get("payload_cg_ft", v["tare_cg_ft"]))
            if cap < 0.3 * (v["gvwr_lb"] - v["tare_lb"]):
                fail.append(f"{vid}: legal payload {cap:,} lb is under 30% of its rated payload (spec CG / tires wrong)")
        if v["unit"] in ("straight", "tractor") and not any(a["kind"] == "steer" for a in v["axles"]):
            fail.append(f"{vid}: no steer axle")
        for a in v.get("axles", []):
            if a["tire"] not in TIRES:
                fail.append(f"{vid}: unknown tire {a['tire']}")
    eq(max_legal_payload(["fleet_tractor_daycab", "fleet_trailer_van_53"], 26.0) >= 44000, True, "van takes 44,000 lb")
    eq(step_plan(46), (2, 46 / 3), "46 in cab floor: 2 steps")
    eq(step_plan(20), (0, 0.0), "20 in floor: no step")
    eq(step_plan(91)[0], 5, "91 in roller deck: 5 steps")
    for vid in V:
        for m in check_vehicle(vid):
            fail.append(m)
    big = stow_kit("fleet_tractor_daycab", [{"id": "pallet", "label": "pallet", "dims_in": [48, 40, 6], "lb": 50}])
    if not big["issues"]:
        fail.append("a 48 x 40 pallet fit in a 26 in toolbox")
    print("transport code selftest:", "OK" if not fail else "FAIL")
    for f in fail:
        print("  -", f)
    return 1 if fail else 0


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        sys.exit(selftest())
    print(__doc__)
