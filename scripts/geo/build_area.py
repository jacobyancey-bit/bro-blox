"""Convert fetched real-world data (.work/geo/<area>/) into game map data.

    python scripts/geo/build_area.py huntsville_big_spring

Game frame: feet, x = east, z = south (north is -z, three.js forward), y = up; origin = the area's origin point
(ground height there = 0). Output in public/terrain/<area>/:
  index.json         origin, spacing, square size, height range, square list, feature counts, credits
  h_<sx>_<sz>.png    16-bit height per 128 ft square, (S+1) x (S+1) samples incl. shared edges;
                     height_ft = min_ft + value / 65535 * (max_ft - min_ft)
  features.json      OSM roads / footways / kerbs / crossings / drains / buildings / water / green, in game feet
                     (brand, shop and contact tags removed - L2; no personal data)
and .work/geo/<area>/preview.png (hillshade + features) for review.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
M2FT = 3.280839895
SPACING_FT = 2.0  # height sample spacing; 64 cells per 128 ft square
DROP_TAGS = ("name", "brand", "operator", "shop", "phone", "website", "email", "opening_hours", "contact:", "addr:",
             "wikidata", "wikipedia", "official_name", "alt_name", "old_name", "short_name", "fax", "cuisine")
KEEP_NAME_FOR = ("highway", "waterway", "leisure", "natural")  # public street / creek / park names are fine


def local_ft(lat, lon, lat0, lon0):
    """Equirectangular local tangent plane (error < 0.1% over ~1 km)."""
    x = (lon - lon0) * 111_320.0 * math.cos(math.radians(lat0)) * M2FT
    z = -(lat - lat0) * 111_320.0 * M2FT
    return x, z


def clean_tags(tags: dict) -> dict:
    public = any(k in tags for k in KEEP_NAME_FOR) and "shop" not in tags and "amenity" not in tags
    out = {}
    for k, v in tags.items():
        if k.startswith(DROP_TAGS) and not (public and k == "name"):
            continue
        out[k] = v
    return out


def classify(tags: dict) -> str | None:
    hw = tags.get("highway")
    if hw in ("footway", "pedestrian", "path", "steps", "cycleway") or tags.get("footway"):
        return "footway"
    if hw in ("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service",
              "living_street", "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link"):
        return "road"
    if tags.get("barrier") == "kerb":
        return "kerb"
    if "building" in tags:
        return "building"
    if tags.get("natural") == "water" or "water" in tags or tags.get("waterway"):
        return "water"
    if tags.get("leisure") in ("park", "garden", "pitch", "playground") or tags.get("landuse") in ("grass", "recreation_ground", "meadow") \
            or tags.get("natural") in ("wood", "scrub", "grassland"):
        return "green"
    if tags.get("amenity") == "parking":
        return "parking"
    return None


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    aid = sys.argv[1]
    area = json.loads((ROOT / "assets/geo/areas" / f"{aid}.json").read_text(encoding="utf-8"))
    src = ROOT / ".work/geo" / aid
    sys.path.insert(0, str(Path(__file__).parent))
    from fetch_area import bbox  # same bbox the data was fetched for
    lon_min, lat_min, lon_max, lat_max = bbox(area)
    lat0, lon0 = area["origin"]["lat"], area["origin"]["lon"]
    S = int(area["square_ft"])

    # ---- heights: DEM (north-up, lat/lon grid) resampled onto a game-feet grid ----
    dem = tifffile.imread(src / "dem.tif").astype(np.float64) * M2FT
    rows, cols = dem.shape
    half_ft = area["half_size_m"] * M2FT
    n_sq = int((half_ft - S / 2 - SPACING_FT) // S)  # squares each side of the origin square fully inside the data
    xs = np.arange(-n_sq * S - S / 2, n_sq * S + S / 2 + 1e-6, SPACING_FT)
    zs = xs.copy()
    gx, gz = np.meshgrid(xs, zs)  # gz rows = south-going
    lon = lon0 + gx / (111_320.0 * math.cos(math.radians(lat0)) * M2FT)
    lat = lat0 - gz / (111_320.0 * M2FT)
    fc = (lon - lon_min) / (lon_max - lon_min) * cols - 0.5
    fr = (lat_max - lat) / (lat_max - lat_min) * rows - 0.5
    c0, r0 = np.clip(np.floor(fc).astype(int), 0, cols - 2), np.clip(np.floor(fr).astype(int), 0, rows - 2)
    tx, ty = np.clip(fc - c0, 0, 1), np.clip(fr - r0, 0, 1)
    h = (dem[r0, c0] * (1 - tx) * (1 - ty) + dem[r0, c0 + 1] * tx * (1 - ty)
         + dem[r0 + 1, c0] * (1 - tx) * ty + dem[r0 + 1, c0 + 1] * tx * ty)
    mid = len(xs) // 2
    h -= h[mid, mid]  # ground at the origin = 0 ft
    hmin, hmax = float(h.min()), float(h.max())

    out = ROOT / "public/terrain" / aid
    out.mkdir(parents=True, exist_ok=True)
    cells = int(S / SPACING_FT)
    squares = []
    for sz in range(-n_sq, n_sq + 1):
        for sx in range(-n_sq, n_sq + 1):
            i0, j0 = (sz + n_sq) * cells, (sx + n_sq) * cells
            tile = h[i0:i0 + cells + 1, j0:j0 + cells + 1]
            q = np.round((tile - hmin) / (hmax - hmin) * 65535).astype(np.uint16)
            Image.fromarray(q).save(out / f"h_{sx}_{sz}.png")
            squares.append(f"{sx},{sz}")

    # ---- features: OSM -> game feet ----
    osm = json.loads((src / "osm.json").read_text(encoding="utf-8"))
    feats, counts = [], {}
    for e in osm["elements"]:
        tags = e.get("tags", {})
        if e["type"] == "way" and "geometry" in e:
            kind = classify(tags)
            if not kind:
                continue
            pts = [[round(v, 2) for v in local_ft(p["lat"], p["lon"], lat0, lon0)] for p in e["geometry"]]
            feats.append({"kind": kind, "osm": f"way/{e['id']}", "pts": pts, "closed": pts[0] == pts[-1], "tags": clean_tags(tags)})
        elif e["type"] == "node":
            kind = ("crossing" if tags.get("highway") == "crossing" else
                    "drain" if tags.get("man_made") in ("manhole", "storm_drain") or "manhole" in tags else
                    "signal" if tags.get("highway") == "traffic_signals" else
                    "sign" if tags.get("highway") in ("stop", "give_way") or "traffic_sign" in tags else
                    "lamp" if tags.get("highway") == "street_lamp" else
                    "tree" if tags.get("natural") == "tree" else
                    "kerb" if "kerb" in tags else None)
            if not kind:
                continue
            feats.append({"kind": kind, "osm": f"node/{e['id']}", "at": [round(v, 2) for v in local_ft(e["lat"], e["lon"], lat0, lon0)],
                          "tags": clean_tags(tags)})
        else:
            continue
        counts[feats[-1]["kind"]] = counts.get(feats[-1]["kind"], 0) + 1
    (out / "features.json").write_text(json.dumps({"area": aid, "frame": "ft, x east, z south", "features": feats}), encoding="utf-8")

    index = {"area": aid, "name": area["name"], "origin": area["origin"], "frame": "ft; x east, z south, y up; origin ground = 0",
             "square_ft": S, "spacing_ft": SPACING_FT, "samples": cells + 1, "squares": squares, "n_sq": n_sq,
             "height_ft": {"min": round(hmin, 3), "max": round(hmax, 3), "encoding": "uint16 PNG, min + v/65535*(max-min)"},
             "feature_counts": counts, "credits": [s["name"] + " - " + s["license"] for s in area["sources"].values()]}
    (out / "index.json").write_text(json.dumps(index, indent=1), encoding="utf-8")

    # ---- game heightmap: the format the world loader reads (src/world/heightmapFormat.ts), so `?map=<area>`
    # swaps the whole 3,200 ft world for this area: 1025 x 1025 16-bit, row 0 = north (-z), plus meta + splat ----
    RES, SIZE = 1025, 3200.0
    g = np.linspace(-SIZE / 2, SIZE / 2, RES)
    fi = (g - xs[0]) / SPACING_FT  # fractional index into h (same for x and z: square grid)
    i0 = np.clip(np.floor(fi).astype(int), 0, len(xs) - 2)
    t = fi - i0
    hz = h[i0, :] * (1 - t)[:, None] + h[i0 + 1, :] * t[:, None]          # rows (z)
    game_h = hz[:, i0] * (1 - t)[None, :] + hz[:, i0 + 1] * t[None, :]    # cols (x)
    BASE_GROUND_Y = -0.48  # src/world/terrain.ts - the loader adds it back
    min_h = math.floor(float(game_h.min()) - 2)
    scale = math.ceil(float(game_h.max()) + 2 - min_h)
    codes = np.clip(np.round((game_h - min_h) / scale * 65535), 0, 65535).astype(np.uint16)
    Image.fromarray(codes).save(out / "height.png")
    (out / "meta.json").write_text(json.dumps({"size": SIZE, "heightScale": scale, "minHeight": min_h, "origin": [0, 0],
                                               "_note": f"real terrain {aid}; world y = {BASE_GROUND_Y} + minHeight + code/65535*heightScale"}, indent=1))
    # splat RGBA (R grass, G dirt/path, B rock, A sand): grass by default, paths/paving from OSM, rock on steep slopes
    sp = Image.new("RGBA", (RES, RES), (255, 0, 0, 0))
    sd = ImageDraw.Draw(sp)
    gpx = lambda x, z: ((x + SIZE / 2) / SIZE * (RES - 1), (z + SIZE / 2) / SIZE * (RES - 1))
    ppf = (RES - 1) / SIZE  # pixels per foot
    for f in feats:
        if "pts" not in f or len(f["pts"]) < 2:
            continue
        pts = [gpx(*p) for p in f["pts"]]
        if f["kind"] in ("building", "parking") and f["closed"] and len(pts) > 2:
            sd.polygon(pts, fill=(0, 255, 0, 0))
        elif f["kind"] == "road":
            sd.line(pts, fill=(0, 255, 0, 0), width=max(1, int(26 * ppf)))
        elif f["kind"] == "footway":
            sd.line(pts, fill=(0, 255, 0, 0), width=max(1, int(7 * ppf)))
        elif f["kind"] == "water" and f["closed"] and len(pts) > 2:
            sd.polygon(pts, fill=(0, 0, 0, 255))
    spa = np.array(sp)
    gyy, gxx2 = np.gradient(game_h, SIZE / (RES - 1))
    steep = np.degrees(np.arctan(np.hypot(gxx2, gyy))) > 35
    spa[steep] = (0, 0, 255, 0)
    Image.fromarray(spa, "RGBA").save(out / "splat.png")

    # ---- preview: hillshade + features ----
    gy, gxx = np.gradient(h, SPACING_FT)
    shade = np.clip(0.55 + (-gxx * 0.7 - gy * 0.7) * 2.5, 0, 1)
    img = Image.fromarray((shade * 200 + 30).astype(np.uint8)).convert("RGB")
    d = ImageDraw.Draw(img)
    to_px = lambda x, z: ((x - xs[0]) / SPACING_FT, (z - zs[0]) / SPACING_FT)
    color = {"road": (60, 60, 60), "footway": (230, 120, 40), "kerb": (255, 255, 0), "building": (140, 90, 160),
             "water": (40, 110, 220), "green": (70, 160, 70), "parking": (110, 110, 110)}
    for kind in ("green", "water", "parking", "building", "road", "footway", "kerb"):
        for f in feats:
            if f["kind"] != kind or "pts" not in f:
                continue
            pts = [to_px(*p) for p in f["pts"]]
            if f["closed"] and kind in ("building", "water", "green", "parking"):
                d.polygon(pts, outline=color[kind])
            else:
                d.line(pts, fill=color[kind], width=3 if kind == "road" else 1)
    for f in feats:
        if "at" in f:
            x, y = to_px(*f["at"])
            c = {"drain": (0, 200, 255), "crossing": (255, 255, 255), "signal": (255, 0, 0), "sign": (255, 80, 80)}.get(f["kind"])
            if c:
                d.ellipse((x - 3, y - 3, x + 3, y + 3), fill=c)
    for k in range(-n_sq, n_sq + 2):  # square grid
        p = (k * S - S / 2 - xs[0]) / SPACING_FT
        d.line([(p, 0), (p, img.size[1])], fill=(255, 255, 255, 60), width=1)
        d.line([(0, p), (img.size[0], p)], fill=(255, 255, 255, 60), width=1)
    img.save(src / "preview.png")
    print(f"{aid}: {len(squares)} squares ({2 * n_sq + 1}x{2 * n_sq + 1}, {S} ft), heights {hmin:.1f}..{hmax:.1f} ft, "
          f"features {counts} -> {out.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
