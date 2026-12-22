"""
test_line.py — factory end-of-line testing for an assembled vehicle (runs after assemble.py's fit checks).

    blender --background --factory-startup --python-exit-code 1 \
        --python blender/scripts/audit/test_line.py -- assets/assembly/sedan_reference.json --out report.json

Assembles the parts exactly like assemble.py (anchor -> socket), then runs stations the way a plant does:

  1 mass_cg        weigh every part (part_specs.json mass, distributed over its meshes by volume x density x fill;
                   unlisted parts estimated from geometry) -> curb weight, CG, axle/side split, corner weights
  2 load_path      every joint carries the mass hanging off it; contact patch area measured from geometry;
                   stress = load / area under static, 3 g bump, 1 g braking, 1 g cornering vs the weaker material
  3 suspension     static sag per corner vs travel, ride frequency per axle
  4 tilt_table     static stability factor (track / 2h) -> tip-over angle; must slide before it rolls
  5 wind_tunnel    frontal area by ray grid along the drive axis, Cd from surface facing x fill (geometric
                   estimate, not CFD), drag force at 30/60/90 mph, power-limited top speed
  6 test_track     0-60 (power + traction limited, drag + rolling), 60-0 braking, skidpad lateral g

Each station PASSes against class bands in part_specs.json (keyed by root chassis). Partial assemblies
("complete": false in the assembly JSON) skip whole-vehicle bands that need missing parts (curb weight).
Coordinates: Blender Z up, vehicle front = -Y. Units: ft, lb, s.
"""
import json
import math
import re
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "_shared"))
import assemble  # noqa: E402  (same folder; reuse placement)
import standards  # noqa: E402  (SSOT: materials, stock, platforms)

ROOT = assemble.ROOT
SPECS = json.loads((ROOT / "assets/test_line/part_specs.json").read_text(encoding="utf-8"))
G = 32.174            # ft/s^2
RHO = 0.002377        # slug/ft^3 sea-level air
MPH = 1.46667         # ft/s per mph
CONTACT_TOL = assemble.TOUCH_TOL
ASSETS_PLACED: set = set()   # asset ids in the current assembly (instances map to assets)
INSTANCES: list = []         # one asset id per placed instance (two identical drive units = two entries)


def powertrain():
    """Total power and drive layout: EV drive units from their factory product sheets (S1, EV7), else the ICE spec."""
    units = []
    for a in INSTANCES:
        sheet = ROOT / "assets/built" / a / f"{a}.product.json"
        if sheet.is_file():
            d = json.loads(sheet.read_text(encoding="utf-8"))
            if d.get("hp"):
                units.append(d)
    if units:
        return {"hp": sum(u["hp"] for u in units), "drivetrain_eff": 0.90, "awd": len(units) >= 2,
                "drive": f"{'AWD' if len(units) >= 2 else 'single'} electric ({len(units)} drive unit{'s' if len(units) > 1 else ''})"}
    eng = next((v["engine"] for k, v in SPECS["parts"].items() if "engine" in v and k in ASSETS_PLACED), None)
    return eng and {**eng, "awd": False, "drive": "RWD (trans behind engine)"}


def args():
    argv = sys.argv[sys.argv.index("--") + 1:]
    o = {"spec": Path(argv[0]), "out": None, "source": "public"}
    for f in ("--out", "--source"):
        if f in argv:
            o[f[2:]] = argv[argv.index(f) + 1]
    return o


def mat_props(name: str) -> dict:
    """Material properties from the SSOT (assets/standards/stock.json via standards.py)."""
    return standards.material(name)


def is_geom(o) -> bool:
    return o.type == "MESH" and not o.name.split(".")[0].startswith(assemble.COLLIDER_PREFIXES)


def world_bm(o):
    bm = bmesh.new()
    bm.from_object(o, bpy.context.evaluated_depsgraph_get())
    bm.transform(o.matrix_world)
    return bm


def mesh_mass_samples(o):
    """(raw_mass_estimate_lb, centroid) for one mesh: volume x density x fill of its main material."""
    bm = world_bm(o)
    vol = abs(bm.calc_volume(signed=False)) if bm.faces else 0.0
    if vol < 1e-6 and bm.verts:   # open shells: fall back to half the bbox volume
        lo = [min(v.co[i] for v in bm.verts) for i in range(3)]
        hi = [max(v.co[i] for v in bm.verts) for i in range(3)]
        vol = 0.5 * max(1e-6, (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]))
    c = sum((v.co for v in bm.verts), Vector()) / max(1, len(bm.verts))
    bm.free()
    mname = o.material_slots[0].material.name if o.material_slots and o.material_slots[0].material else ""
    mp = mat_props(mname)
    return vol * mp["density"] * mp["fill"], c


# ---------------------------------------------------------------- station 1: mass & CG
def station_mass(placed, assets):
    parts = {}
    for pid, objs in placed.items():
        meshes = [o for o in objs if is_geom(o)]
        samples = [mesh_mass_samples(o) for o in meshes]
        raw = sum(m for m, _ in samples) or 1e-6
        sheet = ROOT / "assets/built" / assets[pid] / f"{assets[pid]}.product.json"
        sheet_mass = json.loads(sheet.read_text(encoding="utf-8")).get("mass_lb") if sheet.is_file() else None
        spec_mass = SPECS["parts"].get(assets[pid], {}).get("mass_lb")
        total = sheet_mass or spec_mass or raw
        cg = sum((c * m for m, c in samples), Vector()) / raw if samples else Vector()
        parts[pid] = {"asset": assets[pid], "mass_lb": round(total, 1),
                      "source": "factory" if sheet_mass else ("spec" if spec_mass else "estimated"),
                      "geometry_estimate_lb": round(raw, 1), "cg": [round(x, 3) for x in cg]}
    return parts


def overall_dims(placed, wheels):
    """Overall length/height of the vehicle, body width without wheels, tyre diameter, tyres inside the body?"""
    def box(objs):
        cs = [o.matrix_world @ Vector(c) for o in objs if is_geom(o) for c in o.bound_box]
        return ([min(c[i] for c in cs) for i in range(3)], [max(c[i] for c in cs) for i in range(3)]) if cs else None
    all_objs = [o for objs in placed.values() for o in objs]
    body = [o for k, objs in placed.items() if not k.startswith("wheel_") for o in objs]
    tires = [o for k, objs in placed.items() if k.startswith("wheel_") for o in objs if "tire" in o.name.lower()]
    a, b = box(all_objs), box(body)
    if not a:
        return {}
    ground = wheels["ground_z"] if wheels else a[0][2]
    out = {"length": round(a[1][1] - a[0][1], 3), "width": round(a[1][0] - a[0][0], 3), "height": round(a[1][2] - ground, 3),
           "body_width": round(b[1][0] - b[0][0], 3) if b else None}
    t = box(tires)
    if t:
        out["tire_diameter"] = round(max(o.dimensions.z for o in tires), 3)
        out["tires_inside_body"] = bool(b) and t[0][0] >= b[0][0] - 0.01 and t[1][0] <= b[1][0] + 0.01
    return out


def wheel_geometry(placed, root):
    socks = {s: assemble.find(placed[root], f"Socket_Wheel_{s}") for s in ("FL", "FR", "BL", "BR")}
    if not all(socks.values()):
        return None
    p = {k: v.matrix_world.translation.copy() for k, v in socks.items()}
    tire_r = SPECS["parts"].get(root, {}).get("tire", {}).get("radius_ft", 1.0)
    ground = min(v.z for v in p.values()) - tire_r
    # ground from lowest tire geometry if present (more truthful than socket height)
    tire_z = [min((o.matrix_world @ Vector(c)).z for c in o.bound_box)
              for objs in placed.values() for o in objs if is_geom(o) and "tire" in o.name.lower()]
    if tire_z:
        ground = min(tire_z)
    return {"pos": p, "ground_z": ground,
            "track": abs(p["FL"].x - p["FR"].x), "track_rear": abs(p["BL"].x - p["BR"].x),
            "wheelbase": abs((p["FL"].y + p["FR"].y) / 2 - (p["BL"].y + p["BR"].y) / 2),
            "front_y": (p["FL"].y + p["FR"].y) / 2, "rear_y": (p["BL"].y + p["BR"].y) / 2}


def whole_vehicle(parts, wheels, include_driver, placed, extra=()):
    """extra: [(lb, Vector)] point masses (payload)."""
    pts = [(v["mass_lb"], Vector(v["cg"])) for v in parts.values()] + list(extra)
    if include_driver:
        seat = None
        for objs in placed.values():
            seat = seat or assemble.find(objs, "Socket_Seat_01")
        if seat:
            pts.append((SPECS["occupants"]["driver_lb"], seat.matrix_world.translation + Vector((0, 0, 1.0))))
    m = sum(w for w, _ in pts)
    cg = sum((c * w for w, c in pts), Vector()) / m
    out = {"mass_lb": round(m, 1), "cg": [round(x, 3) for x in cg], "driver_included": include_driver,
           "payload_lb": round(sum(w for w, _ in extra), 1)}
    if wheels:
        # statics: moment about rear axle -> front axle load
        frac_front = (wheels["rear_y"] - cg.y) / (wheels["rear_y"] - wheels["front_y"])
        frac_left = 0.5 + (cg.x - 0.0) / wheels["track"] if wheels["track"] else 0.5  # +X = left (driver side)
        frac_left = min(1.0, max(0.0, 0.5 + cg.x / wheels["track"]))
        out.update(cg_height_ft=round(cg.z - wheels["ground_z"], 3), front_weight_pct=round(100 * frac_front, 1),
                   left_weight_pct=round(100 * frac_left, 1),
                   corners_lb={"FL": round(m * frac_front * frac_left, 1), "FR": round(m * frac_front * (1 - frac_left), 1),
                               "BL": round(m * (1 - frac_front) * frac_left, 1), "BR": round(m * (1 - frac_front) * (1 - frac_left), 1)})
    return out, cg


# ---------------------------------------------------------------- station 2: load path & joint stress
def part_faces(objs):
    """Merged BVH + per-face (area, centroid, allowable psi, material) for a part."""
    verts, polys, info = [], [], []
    for o in objs:
        if not is_geom(o):
            continue
        bm = world_bm(o)
        base = len(verts)
        verts.extend(v.co.copy() for v in bm.verts)
        for f in bm.faces:
            polys.append([base + v.index for v in f.verts])
            slot = o.material_slots[f.material_index] if f.material_index < len(o.material_slots) else None
            mname = slot.material.name if slot and slot.material else ""
            info.append((f.calc_area(), f.calc_center_median().copy(), mat_props(mname)["allow_psi"], mname, o.name.split(".")[0]))
        bm.free()
    return {"tree": BVHTree.FromPolygons(verts, polys) if polys else None, "faces": info}


def contact_patch(a, b):
    """Two-way: a big face resting on a small one has its centroid off the small face, so test both
    directions and keep the larger patch (e.g. engine block bottom on small rubber mount tops)."""
    ab, ba = _contact_one_way(a, b), _contact_one_way(b, a)
    # smaller non-zero direction: a large face lying under a small one would otherwise count its whole area
    use_ab = ba[0] == 0 or (ab[0] > 0 and ab[0] <= ba[0])
    area, allow, pairs = ab if use_ab else ba
    if not use_ab:
        pairs = [{"a": q["b"], "b": q["a"], "area_ft2": q["area_ft2"]} for q in pairs]
    return area, allow, pairs


def _contact_one_way(a, b):
    """Area (ft^2) where a's faces lie on b, the weakest allowable across the patch, and which objects touch."""
    if b["tree"] is None:
        return 0.0, None, []
    area, allow, pairs = 0.0, None, {}
    for ar, c, al, mname, oname in a["faces"]:
        loc, _n, idx, dist = b["tree"].find_nearest(c, CONTACT_TOL)
        if loc is None:
            continue
        b_allow = b["faces"][idx][2]
        weakest = min(al, b_allow)
        allow = weakest if allow is None else min(allow, weakest)
        area += ar
        key = (oname, b["faces"][idx][4])
        pairs[key] = pairs.get(key, 0.0) + ar
    top = sorted(pairs.items(), key=lambda kv: -kv[1])[:4]
    return area, allow, [{"a": k[0], "b": k[1], "area_ft2": round(v, 4)} for k, v in top]


ISOLATOR_RE = re.compile(r"^(Hardware_\w*?Mount(?:_[LR])?)_")


def mount_isolators(contacts, placed_objs):
    """Follow a joint's contacts into the mount stacks they land on (Hardware_<X>Mount[_L|_R]_*) and return
    each stack's rubber isolator: the real weak link, rated by its horizontal cross-section."""
    by_name = {o.name.split(".")[0]: o for objs in placed_objs.values() for o in objs if is_geom(o)}
    out, seen = [], set()
    for c in contacts:
        for nm, share in ((c["a"], c["area_ft2"]), (c["b"], c["area_ft2"])):
            m = ISOLATOR_RE.match(nm)
            if not m or m.group(1) in seen:
                continue
            iso = by_name.get(m.group(1) + "_Isolator")
            if iso is None:
                continue
            seen.add(m.group(1))
            cs = [iso.matrix_world @ Vector(v) for v in iso.bound_box]
            xs = (max(v.x for v in cs) - min(v.x for v in cs)) * (max(v.y for v in cs) - min(v.y for v in cs))
            mname = iso.material_slots[0].material.name if iso.material_slots and iso.material_slots[0].material else "rubber"
            out.append({"isolator": iso.name.split(".")[0], "xsection_in2": round(xs * 144, 2),
                        "allow_psi": mat_props(mname)["allow_psi"], "weight": share})
    tot = sum(i["weight"] for i in out) or 1
    for i in out:
        i["share"] = round(i.pop("weight") / tot, 3)
    return out


def station_load_path(spec, placed, parts, cls, extra_mass=None):
    faces = {pid: part_faces(objs) for pid, objs in placed.items()}
    inst = lambda s: s.get("as", s["part"])  # noqa: E731
    parent = {inst(s): s["attach_to"].split(".", 1)[0] for s in spec["steps"]}
    touches = {inst(s): s.get("touches", [parent[inst(s)]]) for s in spec["steps"]}

    extra_mass = extra_mass or {}

    def carried(pid):   # own mass + payload on it + everything mounted on it (transitively)
        return parts[pid]["mass_lb"] + extra_mass.get(pid, 0.0) + sum(carried(c) for c, p in parent.items() if p == pid)

    joints, worst = [], None
    for child in parent:
        load = carried(child)
        patches = []
        for other in touches[child]:
            area, allow, pairs = contact_patch(faces[child], faces[other])
            patches.append((other, area, allow, pairs))
        total_area = sum(p[1] for p in patches)
        for other, area, allow, pairs in patches:
            share = load * (area / total_area) if total_area > 0 else load / len(patches)
            row = {"part": child, "on": other, "carried_lb": round(share, 1), "contact_in2": round(area * 144, 2),
                   "allow_psi": allow, "contacts": pairs, "cases": {}, "status": "ok"}
            if area <= 0:
                row.update(status="fail", reason="no contact patch: load has no path into this part")
            else:
                for case, g in SPECS["load_cases"].items():
                    if case.startswith("_"):
                        continue
                    force = share * math.sqrt(g["vertical"] ** 2 + g["longitudinal"] ** 2 + g["lateral"] ** 2)
                    stress = force / (area * 144)
                    sf = allow / stress if stress > 0 else float("inf")
                    row["cases"][case] = {"stress_psi": round(stress, 1), "safety": round(sf, 1)}
                isos = mount_isolators(pairs, placed)
                for iso in isos:
                    peak = max(math.sqrt(g["vertical"] ** 2 + g["longitudinal"] ** 2 + g["lateral"] ** 2)
                               for k, g in SPECS["load_cases"].items() if not k.startswith("_"))
                    stress = share * iso["share"] * peak / max(iso["xsection_in2"], 1e-6)
                    iso.update(peak_stress_psi=round(stress, 1), safety=round(iso["allow_psi"] / stress, 1) if stress else None)
                    row["cases"][f"isolator:{iso['isolator']}"] = {"stress_psi": iso["peak_stress_psi"], "safety": iso["safety"]}
                row["isolators"] = isos
                min_sf = min(c["safety"] for c in row["cases"].values())
                row["min_safety"] = min_sf
                if min_sf < cls.get("min_joint_safety", 2.0):
                    row.update(status="fail", reason=f"safety {min_sf} < {cls.get('min_joint_safety', 2.0)} (patch too small or material too weak)")
                if worst is None or min_sf < worst["min_safety"]:
                    worst = row
            joints.append(row)
    return {"joints": joints, "weakest": worst and {k: worst[k] for k in ("part", "on", "min_safety", "contact_in2", "allow_psi")},
            "ok": all(j["status"] == "ok" for j in joints)}


# ---------------------------------------------------------------- station 3: suspension
SPRINGS: dict = {}   # per-vehicle wheel rates (lb/in) sized at curb, reused for every configuration


def size_springs(root, curb_veh):
    """R5: the spring rate is a parameter of the suspension, chosen per vehicle variant like a plant picks a spring part
    number: rate = sprung corner mass x (2 pi f_target)^2 at curb (target_ride_hz from the chassis spec). Laden runs
    keep these springs, so payload sag stays a real test. Without target_ride_hz the spec's fixed rates are used."""
    SPRINGS.clear()
    s = SPECS["parts"].get(root, {}).get("suspension") or {}
    tgt = s.get("target_ride_hz")
    if not tgt or "corners_lb" not in curb_veh:
        return
    for c, load in curb_veh["corners_lb"].items():
        f = tgt[0] if c[0] == "F" else tgt[1]
        sprung = max(1.0, load - s["unsprung_lb_per_corner"])
        SPRINGS[c] = round(sprung / G * (2 * math.pi * f) ** 2 / 12, 1)


def station_suspension(root, veh, cls):
    s = SPECS["parts"].get(root, {}).get("suspension")
    if not s or "corners_lb" not in veh:
        return {"ok": True, "skipped": "no suspension spec or wheel sockets"}
    out, ok = {"corners": {}, "springs_lb_in": dict(SPRINGS) or "spec"}, True
    for c, load in veh["corners_lb"].items():
        rate = SPRINGS.get(c) or s["front_wheel_rate_lb_in" if c[0] == "F" else "rear_wheel_rate_lb_in"]
        sprung = max(1.0, load - s["unsprung_lb_per_corner"])
        sag_in = sprung / rate
        hz = math.sqrt(rate * 12 / (sprung / G)) / (2 * math.pi)
        frac = sag_in / s["travel_in"]
        st = "ok"
        lo, hi = cls.get("ride_hz", [0, 99])
        if frac >= 1.0:
            st, ok = "fail", False          # bottoms out standing still: always a failure
        elif frac > cls.get("max_sag_frac", 0.6) and Bands.fail("suspension", f"{c} sag {frac:.0%} of travel"):
            st, ok = "fail", False
        elif not lo <= hz <= hi and Bands.fail("suspension", f"{c} ride {hz:.2f} Hz outside {lo}-{hi}"):
            st, ok = "fail", False
        out["corners"][c] = {"load_lb": load, "sag_in": round(sag_in, 2), "sag_frac_of_travel": round(frac, 2),
                             "ride_hz": round(hz, 2), "status": st}
    out["ok"] = ok
    return out


# ---------------------------------------------------------------- station 4: tilt table
def station_tilt(veh, wheels, root, cls):
    if not wheels or "cg_height_ft" not in veh:
        return {"ok": True, "skipped": "no wheel sockets"}
    h = veh["cg_height_ft"]
    track = min(wheels["track"], wheels["track_rear"])
    ssf = track / (2 * h)
    mu = SPECS["parts"].get(root, {}).get("tire", {}).get("mu", 0.9)
    lo, hi = cls.get("ssf", [1.0, 9])
    res = {"track_ft": round(track, 3), "wheelbase_ft": round(wheels["wheelbase"], 3), "cg_height_ft": h,
           "ssf": round(ssf, 3), "tip_angle_deg": round(math.degrees(math.atan(ssf)), 1), "tire_mu": mu,
           "slides_before_roll": ssf > mu}
    res["ok"] = res["slides_before_roll"] and (lo <= ssf <= hi or not Bands.fail("tilt_table", f"SSF {ssf:.2f} outside {lo}-{hi}"))
    if not res["slides_before_roll"]:
        res["reason"] = f"ROLLS BEFORE SLIDING: SSF {ssf:.2f} <= tire mu {mu} (CG too high or track too narrow)"
    elif not res["ok"]:
        res["reason"] = f"SSF {ssf:.2f} outside {lo}-{hi}"
    return res


# ---------------------------------------------------------------- station 5: wind tunnel
def station_wind(placed, wheels, veh_mass, root, cls, cell=0.1):
    verts, polys = [], []
    for objs in placed.values():
        for o in objs:
            if is_geom(o):
                bm = world_bm(o)
                b = len(verts)
                verts.extend(v.co.copy() for v in bm.verts)
                polys.extend([b + v.index for v in f.verts] for f in bm.faces)
                bm.free()
    tree = BVHTree.FromPolygons(verts, polys)
    lo = [min(v[i] for v in verts) for i in range(3)]
    hi = [max(v[i] for v in verts) for i in range(3)]
    ground = wheels["ground_z"] if wheels else lo[2]
    hits, facing = 0, 0.0
    nx, nz = int((hi[0] - lo[0]) / cell) + 1, int((hi[2] - ground) / cell) + 1
    direction = Vector((0, 1, 0))          # wind flows from the front (-Y) toward the rear
    for i in range(nx):
        for k in range(nz):
            origin = Vector((lo[0] + (i + 0.5) * cell, lo[1] - 1.0, ground + (k + 0.5) * cell))
            loc, n, _idx, _d = tree.ray_cast(origin, direction)
            if loc is not None:
                hits += 1
                facing += abs(n.dot(direction))
    area = hits * cell * cell
    box_area = (hi[0] - lo[0]) * (hi[2] - ground)
    fill = area / box_area if box_area else 0
    face = facing / hits if hits else 0
    cd = min(1.2, max(0.22, 0.12 + 0.75 * face * fill))
    drag = {f"{mph}mph_lbf": round(0.5 * RHO * (mph * MPH) ** 2 * cd * area, 1) for mph in (30, 60, 90)}
    res = {"frontal_area_ft2": round(area, 2), "fill_ratio": round(fill, 3), "mean_facing": round(face, 3),
           "cd_estimate": round(cd, 3), "cda_ft2": round(cd * area, 2), "drag": drag,
           "method": "ray grid along drive axis; Cd = 0.12 + 0.75*facing*fill (geometric estimate, not CFD)"}
    eng = powertrain()
    if eng:
        crr = 0.012
        p = eng["hp"] * 550 * eng["drivetrain_eff"]
        v = 10.0
        for _ in range(200):     # solve P = (0.5 rho Cd A v^2 + Crr m g) v
            f = 0.5 * RHO * cd * area * v * v + crr * veh_mass
            v = max(1.0, v + (p - f * v) / (f + RHO * cd * area * v * v) * 0.5)
        res["top_speed_mph"] = round(v / MPH, 1)
    lo_cd, hi_cd = cls.get("cd", [0, 9])
    res["ok"] = lo_cd <= cd <= hi_cd or not Bands.fail("wind_tunnel", f"Cd {cd:.2f} outside {lo_cd}-{hi_cd}")
    if not res["ok"]:
        res["reason"] = f"Cd {cd:.2f} outside {lo_cd}-{hi_cd}"
    return res, cd * area


# ---------------------------------------------------------------- station 6: test track
def station_track(placed, veh, root, cda, cls):
    eng = powertrain()
    chassis = SPECS["parts"].get(root, {})
    if not eng or "front_weight_pct" not in veh:
        return {"ok": True, "skipped": "no engine spec or wheel sockets"}
    m_lb = veh["mass_lb"]
    mass = m_lb / G
    mu = chassis.get("tire", {}).get("mu", 0.9)
    rear_frac = 1 - veh["front_weight_pct"] / 100          # RWD: drive on the rear axle
    p = eng["hp"] * 550 * eng["drivetrain_eff"]
    h, wb = veh["cg_height_ft"], max(1e-3, abs(veh.get("_wheelbase", 9.0)))
    v, t, dt = 0.0, 0.0, 0.005
    while v < 60 * MPH and t < 60:
        if eng.get("awd"):         # both axles driven: traction is the whole vehicle weight
            f_drive = min(p / max(v, 3.0), mu * m_lb)
        else:                      # traction limit with longitudinal load transfer onto the rear axle
            a_guess = min(p / max(v, 3.0), mu * m_lb) / mass
            rear_load = m_lb * rear_frac + m_lb * (a_guess / G) * h / wb
            f_drive = min(p / max(v, 3.0), mu * rear_load)
        f = f_drive - 0.5 * RHO * cda * v * v - 0.012 * m_lb
        v += f / mass * dt
        t += dt
    eff = chassis.get("brake", {}).get("efficiency", 0.9)
    brake_ft = (60 * MPH) ** 2 / (2 * mu * eff * G)
    res = {"zero_60_s": round(t, 2), "brake_60_0_ft": round(brake_ft, 1), "skidpad_g": round(min(mu, veh.get("_ssf", mu)), 2),
           "drive": eng["drive"], "hp": round(eng["hp"], 1)}
    fails = []
    for key in ("zero_60_s", "brake_60_0_ft"):
        lo, hi = cls.get(key, [0, 1e9])
        if not lo <= res[key] <= hi:
            fails.append(f"{key} {res[key]} outside {lo}-{hi}")
    lo, hi = cls.get("front_weight_pct", [0, 100])
    if not lo <= veh["front_weight_pct"] <= hi:
        fails.append(f"front weight {veh['front_weight_pct']}% outside {lo}-{hi}")
    fails = [f for f in fails if Bands.fail("test_track", f)]
    res["ok"] = not fails
    if fails:
        res["reason"] = "; ".join(fails)
    return res


class Bands:
    """Whole-vehicle bands (balance, ride, performance, drag) only gate a COMPLETE vehicle; on a partial
    assembly they become warnings. Hard failures (no load path, weak joint, rolls before sliding,
    bottoms out at rest) always fail."""
    complete = False
    warnings: list = []

    @classmethod
    def fail(cls, station, msg):
        if cls.complete:
            return True
        cls.warnings.append(f"{station}: {msg} (partial assembly)")
        return False


def main():
    o = args()
    spec = json.loads(o["spec"].read_text(encoding="utf-8"))
    root = spec["root"]
    cls = SPECS["classes"].get(root, {})
    placed, missing = assemble.place_parts(spec, o["source"])
    assets = assemble.instance_assets(spec)
    ASSETS_PLACED.clear()
    ASSETS_PLACED.update(assets[k] for k in placed)
    INSTANCES[:] = [assets[k] for k in placed]
    Bands.complete, Bands.warnings = bool(spec.get("complete", False)), []
    report = {"name": spec["name"], "root": root, "complete": Bands.complete, "missing": missing, "stations": {},
              "warnings": Bands.warnings}
    st = report["stations"]

    parts = station_mass(placed, assets)
    wheels = wheel_geometry(placed, root)
    st["mass_cg"] = {"parts": parts, "ok": not missing, "overall_ft": overall_dims(placed, wheels)}

    # Configurations, like a plant's curb-weight and GVWR runs: payload at a socket, own band overrides.
    configs = cls.get("configs") or {"curb": {}}
    report["configs"] = {}
    heaviest, heaviest_extra = None, {}
    curb_veh, _ = whole_vehicle(parts, wheels, include_driver=True, placed=placed, extra=[])
    size_springs(root, curb_veh)
    for cname, cfg in configs.items():
        if cname.startswith("_"):
            continue
        extra, extra_by_inst = [], {}
        if cfg.get("payload_lb"):
            inst, sock_name = cfg["payload_at"].split(".", 1)
            sock = assemble.find(placed.get(inst, []), sock_name)
            if sock is None:
                missing.append(f"payload socket {cfg['payload_at']} not found")
            else:
                extra.append((cfg["payload_lb"], sock.matrix_world.translation + Vector((0, 0, 0.5))))
                extra_by_inst[inst] = cfg["payload_lb"]
        bands = {**{k: v for k, v in cls.items() if k != "configs"}, **cfg.get("bands", {})}
        veh, _cg = whole_vehicle(parts, wheels, include_driver=True, placed=placed, extra=extra)
        c = {"vehicle": veh}
        c["suspension"] = station_suspension(root, veh, bands)
        c["tilt_table"] = station_tilt(veh, wheels, root, bands)
        if wheels:
            veh["_wheelbase"] = wheels["wheelbase"]
            veh["_ssf"] = c["tilt_table"].get("ssf", 9)
        if cname == next(iter(configs)):
            st["wind_tunnel"], cda = station_wind(placed, wheels, veh["mass_lb"], root, bands)
        c["test_track"] = station_track(placed, veh, root, cda, bands)
        veh.pop("_wheelbase", None)
        veh.pop("_ssf", None)
        c["ok"] = all(x.get("ok", True) for k, x in c.items() if isinstance(x, dict) and k != "vehicle")
        report["configs"][cname] = c
        if heaviest is None or veh["mass_lb"] > heaviest:
            heaviest, heaviest_extra = veh["mass_lb"], extra_by_inst
    st["mass_cg"]["vehicle"] = report["configs"][next(iter(report["configs"]))]["vehicle"]
    # Structure is proven at the heaviest configuration (payload rides on the part that owns its socket).
    st["load_path"] = station_load_path(spec, placed, parts, cls, heaviest_extra)
    st["load_path"]["config_mass_lb"] = heaviest
    st["mass_cg"]["ok"] = not missing

    report["ok"] = all(s.get("ok", True) for s in st.values()) and all(c["ok"] for c in report["configs"].values())
    for name, s in st.items():
        print(f"[test_line] {name:12s} {'PASS' if s.get('ok', True) else 'FAIL'}  {s.get('reason', s.get('skipped', ''))}")
    for cname, c in report["configs"].items():
        for name, s in c.items():
            if isinstance(s, dict) and name != "vehicle":
                print(f"[test_line] {cname}:{name:12s} {'PASS' if s.get('ok', True) else 'FAIL'}  {s.get('reason', s.get('skipped', ''))}")
    for w in Bands.warnings:
        print(f"[test_line] WARN {w}")
    print(f"[test_line] {spec['name']}: {'PASS' if report['ok'] else 'FAIL'}")
    if o["out"]:
        Path(o["out"]).parent.mkdir(parents=True, exist_ok=True)
        Path(o["out"]).write_text(json.dumps(report, indent=2), encoding="utf-8")
    sys.exit(0 if report["ok"] else 1)


if __name__ == "__main__":
    main()
