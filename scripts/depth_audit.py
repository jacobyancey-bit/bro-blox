"""
Depth audit: five approvals (D1-D5) that decide whether a product looks and works like the true item.

Steps (assets/standards/depth_cards.json holds the per-class cards and the reasons):
  D1 identity      every part the real item has exists as a named part; overall proportions in range
  D2 connections   cords + plugs (with a matching receptacle product in the catalog), ports (USB-A/C, barrel), hoses,
                   handles, hinges, switches - whatever the card lists for using the item
  D3 support       stands / feet / mounts present; resting items sit on z=0 and their centre of mass is over the footprint
  D4 detail        surface detail the card asks for: part vertex floors, feature counts, normal maps (pebbles, veins, grain);
                   tires: the TREAD IMAGE gate - the built tread is unrolled into a 'tread print' and its void ratio +
                   edge density must match the class reference image (assets/standards/tire_treads, tire_standards.json);
                   rims: lug nut count = the standard bolt pattern's lug count
  D5 final look    triangle budget (or an LOD file) + the vision critique of the QA renders. Per rule A2 the critique is
                   advisory: it lists missing features as work-order notes and never fails an item by itself.

The audit is pure Python (reads the GLB's JSON chunk), so a full catalog sweep takes seconds.
Reports: .work/depth/<asset>.json and .work/depth/summary.json; scripts/factory.py findings turns failing steps into
findings (audit "depth", rule D1..D5) so they reach the failed queue like every other audit (A1, Q1).

Usage:
  python scripts/depth_audit.py [ids ...] [--factory F] [--vision] [--limit N]
  python scripts/depth_audit.py --show <id>        print one card result
  python scripts/depth_audit.py --uncarded         list catalog ids no card covers yet
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import re
import struct
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CARDS = ROOT / "assets/standards/depth_cards.json"
MANIFEST = ROOT / "assets/catalog_manifest_phase12.json"
OUT = ROOT / ".work/depth"
IN = 1 / 12.0
SKIP_NODE = re.compile(r"^(Collider_|Socket_|Anchor_|Mount_|Port_)", re.I)


def load(p: Path, default=None):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


# --------------------------------------------------------------------------- GLB reader
def glb_json(path: Path) -> dict:
    with path.open("rb") as fh:
        head = fh.read(20)
        n = struct.unpack("<I", head[12:16])[0]
        return json.loads(fh.read(n))


def glb_mesh(path: Path, node_rx: str):
    """(positions, triangles) of the first mesh node matching node_rx, in the mesh's local frame (BIN chunk read)."""
    raw = path.read_bytes()
    n = struct.unpack("<I", raw[12:16])[0]
    g = json.loads(raw[20:20 + n])
    b0 = 20 + n
    bin_ = raw[b0 + 8:b0 + 8 + struct.unpack("<I", raw[b0:b0 + 4])[0]]
    acc, views = g["accessors"], g["bufferViews"]

    def read(ai, comps):
        a = acc[ai]
        v = views[a["bufferView"]]
        fmt = {5126: "f", 5125: "I", 5123: "H", 5121: "B"}[a["componentType"]]
        size = struct.calcsize(fmt)
        stride = v.get("byteStride") or size * comps
        off = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        return [struct.unpack_from("<" + fmt * comps, bin_, off + i * stride) for i in range(a["count"])]

    rx = re.compile(node_rx, re.I)
    for nd in g.get("nodes", []):
        if "mesh" in nd and rx.search(nd.get("name", "")):
            pos, tris = [], []
            for prim in g["meshes"][nd["mesh"]]["primitives"]:
                base = len(pos)
                pos += read(prim["attributes"]["POSITION"], 3)
                idx = [i[0] for i in read(prim["indices"], 1)] if "indices" in prim else list(range(len(pos) - base))
                tris += [(base + idx[i], base + idx[i + 1], base + idx[i + 2]) for i in range(0, len(idx) - 2, 3)]
            return pos, tris
    return None, None


def tread_image(aid: str, glb: Path) -> str | None:
    """Unroll the built tread (contact faces of Tread_Blocks) into a tread print and compare it with the class
    reference (same rasteriser, same grid). Numeric gate per A2; the PNG pair is written for review and vision."""
    sys.path.insert(0, str(ROOT / "blender/scripts/_shared"))
    import tread_layout as TL
    std = load(ROOT / "assets/standards/tire_standards.json", {})
    tid = aid if aid in std.get("tires", {}) else (std.get("wheels", {}).get(aid) or {}).get("tire")
    if not tid:
        return f"no tire spec for {aid} in tire_standards.json"
    spec = std["tires"][tid]
    cls = std["tread_classes"][spec["tread"]]
    pos, tris = glb_mesh(glb, r"^Tread_Blocks")
    if not pos:
        return "no Tread_Blocks mesh - the tire is bald"
    ext = [max(p[k] for p in pos) - min(p[k] for p in pos) for k in range(3)]
    ax = ext.index(min(ext))                                  # the axle is the narrow direction
    o = [k for k in range(3) if k != ax]
    rad = [math.hypot(p[o[0]], p[o[1]]) for p in pos]
    r_top, r_base = max(rad), min(rad)
    cut = r_base + 0.6 * (r_top - r_base)
    keep = []
    for t in tris:
        if min(rad[i] for i in t) < cut:
            continue
        a, b, c = (pos[i] for i in t)
        nx = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
              (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
              (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])]
        ln = math.sqrt(sum(x * x for x in nx)) or 1
        cen = [(a[k] + b[k] + c[k]) / 3 for k in range(3)]
        rc = math.hypot(cen[o[0]], cen[o[1]]) or 1
        radial = abs((nx[o[0]] * cen[o[0]] + nx[o[1]] * cen[o[1]]) / (ln * rc))
        if radial > 0.2:                                      # top + the rounded edge bands, not the walls
            keep.append(t)
    if not keep:
        return "Tread_Blocks has no contact faces"
    us = [pos[i][ax] for t in keep for i in t]
    u0, u1 = min(us), max(us)
    tw_ft = u1 - u0
    m = re.match(r"^(\d{3})/(\d{2})R(\d{2})$", spec["code"])
    width_in = int(m[1]) / 25.4 if m else float(re.match(r"^[\d.]+x([\d.]+)R", spec["code"])[1])
    d = TL.dims(2 * r_top * 12, tw_ft * 12 / std["fitment"]["tread_width_of_section"], cls, std["fitment"]["tread_width_of_section"])
    P = int(cls["pitches"])
    cols, rows = P * d["px_per_pitch"], d["rows"]
    flat = []
    for t in keep:
        tri = []
        for i in t:
            p = pos[i]
            th = math.atan2(p[o[1]], p[o[0]]) % (2 * math.pi)
            tri.append((th / (2 * math.pi) * cols, (p[ax] - u0) / max(tw_ft, 1e-6) * rows))
        flat.append(tri)
    got = TL.metrics(TL.raster_triangles(flat, cols, rows))
    ref_grid = TL.raster_layout(TL.layout(cls), P, d["px_per_pitch"], rows)
    ref = TL.metrics(ref_grid)
    OUT.mkdir(parents=True, exist_ok=True)
    TL.png(OUT / f"{aid}_tread.png", TL.raster_triangles(flat, cols, rows), crop_cols=8 * d["px_per_pitch"], scale=3)
    lo, hi = cls["void"]
    bad = []
    if not lo <= got["void"] <= hi:
        bad.append(f"void {got['void']:.2f} outside the {cls['label']} band [{lo}, {hi}]")
    if abs(got["void"] - ref["void"]) > 0.07:
        bad.append(f"void {got['void']:.2f} vs reference {ref['void']:.2f}")
    if got["edge_density"] < 0.7 * ref["edge_density"]:
        bad.append(f"edge density {got['edge_density']:.3f} < 70% of reference {ref['edge_density']:.3f} (tread too plain)")
    if width_in and abs(tw_ft * 12 - width_in * std["fitment"]["tread_width_of_section"]) > 0.6:
        bad.append(f"tread width {tw_ft * 12:.2f} in vs {width_in * std['fitment']['tread_width_of_section']:.2f} in standard")
    return ("tread image: " + "; ".join(bad) + f" (see .work/depth/{aid}_tread.png vs assets/standards/tire_treads/{spec['tread']}.png)") if bad else None


def lugs_match(aid: str, names: list[str], rx: str) -> str | None:
    std = load(ROOT / "assets/standards/tire_standards.json", {})
    rid = aid if aid in std.get("rims", {}) else (std.get("wheels", {}).get(aid) or {}).get("rim")
    if not rid:
        return None
    want = int(std["rims"][rid]["bolts"].split("x")[0])
    got = len(_has(names, rx))
    return None if got == want else f"{got} lug nuts but bolt pattern {std['rims'][rid]['bolts']} needs {want}"


def _mat(node: dict) -> list[list[float]]:
    if "matrix" in node:
        m = node["matrix"]
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    tx, ty, tz = node.get("translation", (0, 0, 0))
    x, y, z, w = node.get("rotation", (0, 0, 0, 1))
    sx, sy, sz = node.get("scale", (1, 1, 1))
    r = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    return [[r[0][0] * sx, r[0][1] * sy, r[0][2] * sz, tx], [r[1][0] * sx, r[1][1] * sy, r[1][2] * sz, ty],
            [r[2][0] * sx, r[2][1] * sy, r[2][2] * sz, tz], [0, 0, 0, 1]]


def _mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def _apply(m, p):
    return tuple(m[i][0] * p[0] + m[i][1] * p[1] + m[i][2] * p[2] + m[i][3] for i in range(3))


def parts_of(path: Path) -> dict:
    """Named parts with world bboxes in the GAME frame (feet, +Z up, front -Y), vertex/triangle counts, normal maps."""
    g = glb_json(path)
    nodes, meshes, acc, mats = g.get("nodes", []), g.get("meshes", []), g.get("accessors", []), g.get("materials", [])
    parts, empties = [], []

    def walk(i, parent):
        nd = nodes[i]
        m = _mul(parent, _mat(nd))
        name = re.sub(r"\.\d{3}$", "", nd.get("name", f"node{i}"))
        if "mesh" in nd:
            lo, hi, verts, tris, normal = [1e9] * 3, [-1e9] * 3, 0, 0, False
            for prim in meshes[nd["mesh"]].get("primitives", []):
                a = acc[prim["attributes"]["POSITION"]]
                verts += a["count"]
                tris += (acc[prim["indices"]]["count"] if "indices" in prim else a["count"]) // 3
                if "material" in prim and "normalTexture" in mats[prim["material"]]:
                    normal = True
                mn, mx = a.get("min"), a.get("max")
                if mn and mx:
                    for cx in (mn[0], mx[0]):
                        for cy in (mn[1], mx[1]):
                            for cz in (mn[2], mx[2]):
                                x, y, z = _apply(m, (cx, cy, cz))
                                gp = (x, -z, y)                       # glTF Y-up -> game Z-up
                                lo = [min(lo[k], gp[k]) for k in range(3)]
                                hi = [max(hi[k], gp[k]) for k in range(3)]
            parts.append({"name": name, "lo": lo, "hi": hi, "verts": verts, "tris": tris, "normal_map": normal})
        else:
            x, y, z = _apply(m, (0, 0, 0))
            empties.append({"name": name, "at": (x, -z, y)})
        for c in nd.get("children", []):
            walk(c, m)

    eye = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
    for r in g.get("scenes", [{}])[g.get("scene", 0)].get("nodes", []):
        walk(r, eye)
    render = [p for p in parts if not SKIP_NODE.match(p["name"])]
    return {"parts": render, "empties": empties, "all_names": [p["name"] for p in parts] + [e["name"] for e in empties]}


# --------------------------------------------------------------------------- checks
def _has(names, rx) -> list[str]:
    r = re.compile(rx, re.I)
    return [n for n in names if r.search(n)]


LOOSE_PART = re.compile(r"^(Cord_|Plug_|Cable_|Hose_)", re.I)


def _bbox(parts):
    lo = [min(p["lo"][k] for p in parts) for k in range(3)]
    hi = [max(p["hi"][k] for p in parts) for k in range(3)]
    return lo, hi


def check_parts(spec: dict, names: list[str]) -> list[str]:
    return [f"missing {label} (part named /{rx}/)" for label, rx in (spec or {}).items() if not _has(names, rx)]


def d1(card, P, names) -> list[str]:
    s = card.get("D1", {})
    miss = check_parts(s.get("parts"), names)
    body = [p for p in P if not LOOSE_PART.match(p["name"])] or P     # proportion = the product, not its draped cord
    lo, hi = _bbox(body)
    w, d, h = (hi[0] - lo[0]), (hi[1] - lo[1]), (hi[2] - lo[2])
    for key, (a, b) in (s.get("ratio") or {}).items():          # e.g. "h/w": [1.2, 3.0]
        num, den = key.split("/")
        v = {"w": w, "d": d, "h": h}[num] / max(1e-6, {"w": w, "d": d, "h": h}[den])
        if not a <= v <= b:
            miss.append(f"proportion {key}={v:.2f} outside [{a}, {b}]")
    return miss


def d2(card, P, names, all_names, catalog, cards) -> list[str]:
    s = card.get("D2", {})
    miss = check_parts(s.get("parts"), names)
    miss += [f"missing port {label} (node named /{rx}/)" for label, rx in (s.get("ports") or {}).items() if not _has(all_names, rx)]
    for plug in ([s["plug"]] if isinstance(s.get("plug"), str) else s.get("plug") or []):
        fits = cards["plug_receptacles"].get(plug, [])
        have = [r for r in fits if catalog.get(r) == "verified"]
        if not have:
            miss.append(f"no verified receptacle accepts plug {plug} (needs one of {', '.join(fits) or 'a receptacle product'})")
    return miss


def d3(card, P, names) -> list[str]:
    s = card.get("D3", {})
    kind = s.get("support", "none")
    miss = check_parts(s.get("parts"), names)
    lo, hi = _bbox(P)
    if kind in ("floor", "surface", "ground"):
        if s.get("anchored"):       # stakes / footings / bolts go below grade by design: rest on what stays above
            above = [p for p in P if not re.search(s["anchored"], p["name"], re.I)]
            if above:
                lo, _ = _bbox(above)
        if abs(lo[2]) > 0.5 * IN:
            miss.append(f"rests at z={lo[2] * 12:.2f} in (must sit on z=0 within 0.5 in)")
        foot = [p for p in P if p["lo"][2] - lo[2] < 1.0 * IN]
        anchored = s.get("anchored") and _has(names, s["anchored"])   # bolted to a foundation: it cannot tip
        if foot and s.get("stable", True) and not anchored:
            flo, fhi = _bbox(foot)
            vol = [max(1e-9, (p["hi"][0] - p["lo"][0]) * (p["hi"][1] - p["lo"][1]) * (p["hi"][2] - p["lo"][2])) for p in P]
            if s.get("ballast"):    # water / sand filled base (portable hoops, sign bases): weight it by its fill density
                bx = s.get("ballast_x", 8.0)
                vol = [v * (bx if re.search(s["ballast"], p["name"], re.I) else 1.0) for v, p in zip(vol, P)]
            cx = sum(v * (p["lo"][0] + p["hi"][0]) / 2 for v, p in zip(vol, P)) / sum(vol)
            cy = sum(v * (p["lo"][1] + p["hi"][1]) / 2 for v, p in zip(vol, P)) / sum(vol)
            if not (flo[0] <= cx <= fhi[0] and flo[1] <= cy <= fhi[1]):
                miss.append(f"centre of mass ({cx * 12:.1f}, {cy * 12:.1f}) in is outside the footprint - it would tip")
    elif kind in ("wall", "ceiling", "counter"):
        rx = s.get("mount", r"mount|backplate|bracket|vesa|cleat|hanger|canopy|keyhole")
        if not _has(names, rx):
            miss.append(f"{kind}-hung but no mount part (/{rx}/)")
    elif kind == "slab":           # set into the floor: the lid / rim sits flush at z=0, the body goes below
        rx = re.compile(s.get("rim", "lid|rim|flange"), re.I)
        rim = [p for p in P if rx.search(p["name"])]
        if not rim:
            miss.append("set in the slab but no lid / rim part")
        elif not any(-0.5 * IN <= p["lo"][2] <= 1.0 * IN for p in rim):
            miss.append(f"lid / rim is not flush with the floor (lowest rim part at z={min(p['lo'][2] for p in rim) * 12:.2f} in)")
    return miss


_SPECS: dict | None = None


def _ovr_adopted(oid: str) -> bool:
    try:
        return json.loads((ROOT / "assets/factory/rules.json").read_text(encoding="utf-8"))["overrides"][oid]["status"] == "adopted"
    except Exception:
        return False


def _spec_count(aid: str, key: str | None) -> int | None:
    """The product's own declared count (drawers, doors, shelves, seats, burners) from assets/standards/*_standards.json
    items, or None when the spec is silent."""
    global _SPECS
    if not key or not aid or not _ovr_adopted("OVR-005"):   # K2/K3: the spec gate is live only once OVR-005 has 3 proofs
        return None
    if _SPECS is None:
        _SPECS = {}
        for f in sorted((ROOT / "assets/standards").glob("*_standards.json")):
            try:
                items = json.loads(f.read_text(encoding="utf-8")).get("items")
            except Exception:
                continue
            if isinstance(items, dict):
                for k, v in items.items():
                    if isinstance(v, dict):
                        _SPECS.setdefault(k, v)
    v = _SPECS.get(aid, {}).get(key)
    return int(v) if isinstance(v, (int, float)) else None


def d4(card, P, names, aid: str = "", glb: Path | None = None) -> list[str]:
    miss = []

    def one(e) -> str | None:
        if "tread_image" in e:
            return tread_image(aid, glb) if glb else "tread image: no GLB"
        if "lugs_match" in e:
            return lugs_match(aid, names, e["lugs_match"])
        if "part" in e:
            got = sum(p["verts"] for p in P if re.search(e["part"], p["name"], re.I))
            return None if got >= e["min_verts"] else f"/{e['part']}/ has {got} verts < {e['min_verts']} ({e.get('why', 'detail')})"
        if "count" in e:
            got = len(_has(names, e["count"]))
            need = e["min"]
            sv = _spec_count(aid, e.get("spec_key"))   # A2 (OVR-005): a count the product spec declares gates at that count
            if sv is not None:
                need = max(1, sv)
            return None if got >= need else f"{got} parts /{e['count']}/ < {need} ({e.get('why', 'detail')})"
        if "normal_map" in e:
            ok = any(p["normal_map"] for p in P if re.search(e["normal_map"], p["name"], re.I))
            return None if ok else f"/{e['normal_map']}/ has no normal map ({e.get('why', 'fine surface detail')})"
        if "any" in e:
            subs = [one(x) for x in e["any"]]
            return None if any(s is None for s in subs) else "one of: " + " | ".join(subs)
        return f"bad D4 entry {e}"

    for e in card.get("D4", {}).get("detail", []):
        r = one(e)
        if r:
            miss.append(r)
    return miss


def d5(card, P, aid, cards, vision: bool) -> tuple[list[str], list[str]]:
    budget = card.get("D5", {}).get("max_tris") or cards["budgets"].get(card.get("budget", "prop"), 30000)
    tris = sum(p["tris"] for p in P)
    miss = []
    lod = ROOT / "public/models/lod" / f"{aid}_lod1.glb"
    if tris > budget:
        if not lod.exists():
            miss.append(f"{tris} tris > budget {budget} and no LOD1 file")
        else:                                   # the far-ring file must itself fit the budget (scripts/lod.py)
            lt = sum(p["tris"] for p in parts_of(lod)["parts"])
            if lt > budget:
                miss.append(f"LOD1 has {lt} tris > budget {budget}")
    advice = vision_advice(aid, card, cards) if vision else []
    return miss, advice


def vision_advice(aid, card, cards) -> list[str]:
    """Advisory (A2): ask the local VLM which real-item features are missing. Cached per render set."""
    shots = [ROOT / "assets/built" / aid / f"{v}.png" for v in ("front", "left", "right", "back")]
    shots = [s for s in shots if s.exists()]
    if not shots:
        return ["vision: no QA renders"]
    key = "|".join(f"{s.name}:{s.stat().st_mtime_ns}" for s in shots)
    cache = load(OUT / "vision_cache.json", {}) or {}
    if cache.get(aid, {}).get("key") == key:
        return cache[aid]["advice"]
    prompt = (f"These are renders of a game 3D model of: {card.get('label', aid)}. Compare it with the real item. "
              f"List up to 5 short concrete things a real one has that this model is missing or gets wrong "
              f"(parts, cords, plugs, ports, stands, handles, surface texture, detail). One per line, no preamble. "
              f"If nothing is missing reply NONE.")
    try:
        body = json.dumps({"model": cards.get("vision_model", "qwen2.5vl:7b"), "stream": False,
                           "messages": [{"role": "user", "content": prompt,
                                         "images": [base64.b64encode(s.read_bytes()).decode() for s in shots[:3]]}]}).encode()
        req = urllib.request.Request("http://localhost:11434/api/chat", body, {"Content-Type": "application/json"})
        txt = json.loads(urllib.request.urlopen(req, timeout=180).read())["message"]["content"]
        adv = [ln.strip(" -*0123456789.").strip() for ln in txt.splitlines() if ln.strip() and "NONE" not in ln.upper()][:5]
    except Exception as exc:                     # noqa: BLE001 - advisory only
        return [f"vision: unavailable ({exc.__class__.__name__})"]
    cache[aid] = {"key": key, "advice": adv}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "vision_cache.json").write_text(json.dumps(cache, indent=1), encoding="utf-8")
    return adv


# --------------------------------------------------------------------------- driver
def card_for(aid: str, cards: dict) -> dict | None:
    for c in cards["cards"]:
        if any(re.search(rx, aid) for rx in c["match"]):
            return c
    return None


def audit(aid: str, glb: Path, card: dict, cards: dict, catalog: dict, vision=False) -> dict:
    info = parts_of(glb)
    P, names = info["parts"], [p["name"] for p in info["parts"]]
    steps = {"D1": d1(card, P, names), "D2": d2(card, P, names, info["all_names"], catalog, cards),
             "D3": d3(card, P, names), "D4": d4(card, P, names, aid, glb)}
    steps["D5"], advice = d5(card, P, aid, cards, vision)
    total = sum(len(card.get(k, {}).get("parts", {}) or {}) + len(card.get(k, {}).get("detail", []) or []) for k in steps) + 5
    bad = sum(len(v) for v in steps.values())
    first = next((k for k in ("D1", "D2", "D3", "D4", "D5") if steps[k]), None)
    return {"asset": aid, "card": card["id"], "label": card.get("label", ""), "passed": first is None, "gate": first,
            "steps": steps, "advice": advice, "depth_score": round(100 * max(0, total - bad) / total, 1),
            "tris": sum(p["tris"] for p in P), "parts": len(P), "audited_utc": datetime.now(timezone.utc).isoformat()}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--factory")
    ap.add_argument("--vision", action="store_true")
    ap.add_argument("--show")
    ap.add_argument("--uncarded", action="store_true")
    ap.add_argument("--limit", type=int, default=40)
    a = ap.parse_args()
    cards = load(CARDS)
    man = load(MANIFEST)["assets"]
    catalog = {e["asset_id"]: e.get("status") for e in man}
    if a.uncarded:
        un = [e["asset_id"] for e in man if not card_for(e["asset_id"], cards)]
        print(f"{len(un)} of {len(man)} ids have no depth card"); print(" ".join(un)); return 0
    reg = load(ROOT / "assets/factory/factories.json", {}) or {}
    want = set(a.ids or ([a.show] if a.show else []))
    OUT.mkdir(parents=True, exist_ok=True)
    results = []
    for e in man:
        aid = e["asset_id"]
        if want and aid not in want:
            continue
        if a.factory and not any(aid.startswith(p) for p in reg.get("factories", {}).get(a.factory, {}).get("prefixes", [])):
            continue
        card = card_for(aid, cards)
        glb = ROOT / e.get("output_glb", "")
        if not card or not glb.is_file():
            continue
        r = audit(aid, glb, card, cards, catalog, a.vision)
        (OUT / f"{aid}.json").write_text(json.dumps(r, indent=1), encoding="utf-8")
        results.append(r)
    if a.show:
        print(json.dumps(results[0] if results else {"error": "no card or no GLB"}, indent=1)); return 0
    old = load(OUT / "summary.json", {}) or {}
    items = {**old.get("items", {}), **{r["asset"]: {k: r[k] for k in ("card", "passed", "gate", "depth_score")} for r in results}}
    summary = {"generated_utc": datetime.now(timezone.utc).isoformat(), "items": items,
               "passed": sum(1 for v in items.values() if v["passed"]), "audited": len(items)}
    (OUT / "summary.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")
    fails = [r for r in results if not r["passed"]]
    print(f"depth audit: {len(results)} audited, {len(results) - len(fails)} passed all 5, {len(fails)} with work orders "
          f"(catalog total {summary['passed']}/{summary['audited']} carded items pass)")
    by = {}
    for r in fails:
        by[r["gate"]] = by.get(r["gate"], 0) + 1
    print("  first failing step: " + ", ".join(f"{k} {v}" for k, v in sorted(by.items())))
    for r in sorted(fails, key=lambda r: (r["gate"], r["asset"]))[: a.limit]:
        print(f"  [{r['gate']}] {r['asset']:34s} {r['depth_score']:5.1f}  {r['steps'][r['gate']][0][:90]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
