"""Fetch real-world source data for a map area (cached in .work/geo/<area>/).

    python scripts/geo/fetch_area.py huntsville_big_spring [--force]

Downloads, for the area's bbox (assets/geo/areas/<area>.json):
  dem.tif    USGS 3DEP elevation, float32 metres, ~1 m pixels (public domain)
  osm.json   OpenStreetMap features: roads, footways/sidewalks, kerbs, crossings, signs, drains, buildings,
             water, landuse/leisure/natural (ODbL - credited in game)
  photo.png  NAIP aerial photo, ~1 m pixels (public domain) - for grass/tree/pavement masks
Generic User-Agent, no personal data in requests.
"""
from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
UA = {"User-Agent": "architecture-builder-geo/0.1"}


def bbox(area: dict) -> tuple[float, float, float, float]:
    lat0, lon0, h = area["origin"]["lat"], area["origin"]["lon"], area["half_size_m"]
    dlat = h / 111_320.0
    dlon = h / (111_320.0 * math.cos(math.radians(lat0)))
    return lon0 - dlon, lat0 - dlat, lon0 + dlon, lat0 + dlat


def get(url, tries=4, method="GET", **kw):
    for i in range(tries):
        try:
            r = requests.request(method, url, headers=UA, timeout=180, **kw)
            if r.status_code == 200 and r.content:
                return r
            print(f"  {url.split('/')[2]}: HTTP {r.status_code}, retry {i + 1}")
        except requests.RequestException as e:
            print(f"  {url.split('/')[2]}: {e}, retry {i + 1}")
        time.sleep(5 * (i + 1))
    raise SystemExit(f"failed: {url}")


def export_image(service: str, bb, px_m: float, half_m: float, fmt: str, pixel_type: str | None, out: Path):
    n = int(round(2 * half_m / px_m))
    params = {"bbox": ",".join(f"{v:.7f}" for v in bb), "bboxSR": 4326, "imageSR": 4326, "size": f"{n},{n}",
              "format": fmt, "f": "image", "interpolation": "RSP_BilinearInterpolation"}
    if pixel_type:
        params["pixelType"] = pixel_type
    r = get(service + "/exportImage", params=params)
    out.write_bytes(r.content)
    print(f"  {out.name}: {len(r.content) / 1e6:.1f} MB ({n}x{n})")


OSM_QUERY = """[out:json][timeout:120];
(
  way["highway"]({b}); way["footway"]({b}); way["sidewalk"]({b}); way["barrier"="kerb"]({b});
  node["highway"~"crossing|traffic_signals|stop|give_way|street_lamp"]({b}); node["traffic_sign"]({b});
  node["kerb"]({b}); node["man_made"~"manhole|storm_drain"]({b}); node["manhole"]({b});
  way["building"]({b}); way["bridge"]({b}); way["man_made"="bridge"]({b});
  way["natural"]({b}); relation["natural"="water"]({b}); way["water"]({b}); way["waterway"]({b});
  way["leisure"]({b}); way["landuse"]({b}); way["amenity"="parking"]({b}); node["natural"="tree"]({b});
);
out body geom;"""


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    aid, force = sys.argv[1], "--force" in sys.argv
    area = json.loads((ROOT / "assets/geo/areas" / f"{aid}.json").read_text(encoding="utf-8"))
    out = ROOT / ".work/geo" / aid
    out.mkdir(parents=True, exist_ok=True)
    bb = bbox(area)
    print(f"{aid}: bbox {bb}")
    if force or not (out / "dem.tif").exists():
        print("DEM (USGS 3DEP)")
        export_image(area["sources"]["dem"]["url"], bb, area["dem_px_m"], area["half_size_m"], "tiff", "F32", out / "dem.tif")
    if force or not (out / "osm.json").exists():
        print("OSM (Overpass)")
        b = f"{bb[1]:.7f},{bb[0]:.7f},{bb[3]:.7f},{bb[2]:.7f}"
        r = get(area["sources"]["osm"]["url"], method="POST", data={"data": OSM_QUERY.replace("{b}", b)})
        (out / "osm.json").write_bytes(r.content)
        print(f"  osm.json: {len(r.json()['elements'])} elements")
    if force or not (out / "photo.png").exists():
        print("Photo (NAIP, 3x3 tiles - the image server times out on one big request)")
        from PIL import Image
        n_t, half = 3, area["half_size_m"]
        tile_m = 2 * half / n_t
        px = int(round(tile_m / area["photo_px_m"]))
        full = Image.new("RGB", (px * n_t, px * n_t))
        dlon, dlat = (bb[2] - bb[0]) / n_t, (bb[3] - bb[1]) / n_t
        for j in range(n_t):          # rows from the north
            for i in range(n_t):
                tb = (bb[0] + i * dlon, bb[3] - (j + 1) * dlat, bb[0] + (i + 1) * dlon, bb[3] - j * dlat)
                tp = out / f"photo_{j}_{i}.png"
                if force or not tp.exists():
                    export_image(area["sources"]["photo"]["url"], tb, area["photo_px_m"], tile_m / 2, "png", None, tp)
                full.paste(Image.open(tp).convert("RGB").resize((px, px)), (i * px, j * px))
        full.save(out / "photo.png")
        print(f"  photo.png: {full.size[0]}x{full.size[1]}")
    (out / "fetch.json").write_text(json.dumps({"area": aid, "bbox": bb, "utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                                                "sources": area["sources"]}, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
