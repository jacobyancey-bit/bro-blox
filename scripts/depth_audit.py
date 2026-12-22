"""
Depth audit: five approvals (D1-D5) that decide whether a product looks and works like the true item.

Steps (assets/standards/depth_cards.json holds the per-class cards and the reasons):
  D1 identity      every part the real item has exists as a named part; overall proportions in range
  D2 connections   cords + plugs (with a matching receptacle product in the catalog), ports (USB-A/C, barrel), hoses,
                   handles, hinges, switches - whatever the card lists for using the item
  D3 support       stands / feet / mounts present; resting items sit on z=0 and their centre of mass is over the footprint
  D4 detail        surface detail the card asks for: part vertex floors, feature counts, normal maps (pebbles, veins, grain)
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


def _bbox(parts):
    lo = [min(p["lo"][k] for p in parts) for k in range(3)]
    hi = [max(p["hi"][k] for p in parts) for k in range(3)]
    return lo, hi


def check_parts(spec: dict, names: list[str]) -> list[str]:
    return [f"missing {label} (part named /{rx}/)" for label, rx in (spec or {}).items() if not _has(names, rx)]


def d1(card, P, names) -> list[str]:
    s = card.get("D1", {})
    miss = check_parts(s.get("parts"), names)
    lo, hi = _bbox(P)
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
        if abs(lo[2]) > 0.5 * IN:
            miss.append(f"rests at z={lo[2] * 12:.2f} in (must sit on z=0 within 0.5 in)")
        foot = [p for p in P if p["lo"][2] - lo[2] < 1.0 * IN]
        if foot and s.get("stable", True):
            flo, fhi = _bbox(foot)
            vol = [max(1e-9, (p["hi"][0] - p["lo"][0]) * (p["hi"][1] - p["lo"][1]) * (p["hi"][2] - p["lo"][2])) for p in P]
            cx = sum(v * (p["lo"][0] + p["hi"][0]) / 2 for v, p in zip(vol, P)) / sum(vol)
            cy = sum(v * (p["lo"][1] + p["hi"][1]) / 2 for v, p in zip(vol, P)) / sum(vol)
            if not (flo[0] <= cx <= fhi[0] and flo[1] <= cy <= fhi[1]):
                miss.append(f"centre of mass ({cx * 12:.1f}, {cy * 12:.1f}) in is outside the footprint - it would tip")
    elif kind in ("wall", "ceiling"):
        rx = s.get("mount", r"mount|backplate|bracket|vesa|cleat|hanger|canopy|keyhole")
        if not _has(names, rx):
            miss.append(f"{kind}-hung but no mount part (/{rx}/)")
    return miss


def d4(card, P, names) -> list[str]:
    miss = []

    def one(e) -> str | None:
        if "part" in e:
            got = sum(p["verts"] for p in P if re.search(e["part"], p["name"], re.I))
            return None if got >= e["min_verts"] else f"/{e['part']}/ has {got} verts < {e['min_verts']} ({e.get('why', 'detail')})"
        if "count" in e:
            got = len(_has(names, e["count"]))
            return None if got >= e["min"] else f"{got} parts /{e['count']}/ < {e['min']} ({e.get('why', 'detail')})"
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
    if tris > budget and not (ROOT / "public/models/lod" / f"{aid}_lod1.glb").exists():
        miss.append(f"{tris} tris > budget {budget} and no LOD1 file")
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
             "D3": d3(card, P, names), "D4": d4(card, P, names)}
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
