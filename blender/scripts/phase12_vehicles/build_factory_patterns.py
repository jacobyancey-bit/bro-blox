"""
Hearth & Beam - pattern factory (era wall / floor / bath finishes; golden rule G1). Fictional makes only (L2).

Every product is a 4 x 4 ft finish swatch (1/2 in slab, eased edge) carrying a packed base-colour + normal-map material
made by blender/scripts/_shared/patterns.py from assets/standards/era_standards.json: decades.<d>.wall_patterns /
floor_patterns / bath_tile name the finishes, pattern_map turns a name into a pattern function, colours (RGB or the
decade palette tokens wall / trim / accent), tile size and kwargs. The game lifts the material off the swatch and applies
it to walls / floors with world-scaled UVs (tile_ft on the product sheet). Walls stand (front -Y, origin bottom centre);
floors and bath tile lie flat (origin bottom centre).

ID TABLE (script_declares_asset needs the literals):
  "pat_wall_damask_e1900" "pat_wall_plaster_picture_rail_e1900" "pat_wall_beadboard_e1900" "pat_floor_hex_tile_e1900" "pat_floor_oak_strip_e1900"
  "pat_floor_parquet_e1900" "pat_bath_hex_tile_e1900" "pat_wall_arts_crafts_frieze_e1910" "pat_wall_plaster_picture_rail_e1910" "pat_wall_wainscot_panel_e1910"
  "pat_floor_oak_strip_e1910" "pat_floor_hex_tile_e1910" "pat_bath_hex_tile_e1910" "pat_wall_floral_wallpaper_e1920" "pat_wall_plaster_picture_rail_e1920"
  "pat_wall_wainscot_panel_e1920" "pat_floor_oak_strip_e1920" "pat_floor_linoleum_inlaid_e1920" "pat_floor_hex_tile_e1920" "pat_bath_subway_e1920"
  "pat_wall_floral_wallpaper_e1930" "pat_wall_plaster_smooth_e1930" "pat_wall_tile_wainscot_e1930" "pat_floor_linoleum_marbled_e1930" "pat_floor_oak_strip_e1930"
  "pat_floor_checkerboard_e1930" "pat_bath_subway_e1930" "pat_wall_floral_wallpaper_e1940" "pat_wall_knotty_pine_e1940" "pat_wall_plaster_smooth_e1940"
  "pat_floor_linoleum_marbled_e1940" "pat_floor_oak_strip_e1940" "pat_floor_checkerboard_e1940" "pat_bath_subway_e1940" "pat_wall_atomic_e1950"
  "pat_wall_knotty_pine_e1950" "pat_wall_plaster_smooth_e1950" "pat_floor_checkerboard_e1950" "pat_floor_terrazzo_e1950" "pat_floor_oak_strip_e1950"
  "pat_floor_boomerang_laminate_e1950" "pat_bath_pink_square_e1950" "pat_wall_wood_paneling_e1960" "pat_wall_geometric_mod_e1960" "pat_wall_grasscloth_e1960"
  "pat_floor_terrazzo_e1960" "pat_floor_parquet_e1960" "pat_floor_sheet_vinyl_e1960" "pat_bath_turquoise_square_e1960" "pat_wall_geometric_supergraphic_e1970"
  "pat_wall_wood_paneling_e1970" "pat_wall_flocked_wallpaper_e1970" "pat_floor_shag_e1970" "pat_floor_sheet_vinyl_brick_e1970" "pat_floor_parquet_e1970"
  "pat_bath_avocado_square_e1970" "pat_wall_country_plaid_e1980" "pat_wall_floral_border_e1980" "pat_wall_mauve_paint_e1980" "pat_floor_berber_carpet_e1980"
  "pat_floor_sheet_vinyl_e1980" "pat_floor_oak_strip_e1980" "pat_bath_almond_square_e1980" "pat_wall_sponge_paint_e1990" "pat_wall_wallpaper_border_e1990"
  "pat_wall_faux_finish_e1990" "pat_floor_oak_strip_e1990" "pat_floor_ceramic_tile_beige_e1990" "pat_floor_berber_carpet_e1990" "pat_bath_ceramic_tile_beige_e1990"
  "pat_wall_tuscan_paint_e2000" "pat_wall_plain_paint_e2000" "pat_floor_travertine_e2000" "pat_floor_maple_strip_e2000" "pat_floor_laminate_e2000"
  "pat_bath_travertine_e2000" "pat_wall_shiplap_e2010" "pat_wall_accent_paint_e2010" "pat_wall_subway_backsplash_e2010" "pat_floor_lvp_oak_e2010"
  "pat_floor_white_oak_wide_e2010" "pat_floor_porcelain_wood_look_e2010" "pat_bath_subway_e2010" "pat_wall_plain_paint_e2020" "pat_wall_limewash_e2020"
  "pat_wall_fluted_panel_e2020" "pat_floor_white_oak_wide_e2020" "pat_floor_lvp_oak_e2020" "pat_floor_terrazzo_modern_e2020" "pat_bath_zellige_e2020"
"""

import json
import os
import sys

import bpy  # noqa: F401

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import reset_scene, add_empty, parent_to, add_beveled_box  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import patterns as PAT  # noqa: E402

FACTORY = "patterns"
IN = 1 / 12.0
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
ERA = json.load(open(os.path.join(ROOT, "assets/standards/era_standards.json"), encoding="utf-8"))
PMAP = ERA["pattern_map"]
SWATCH_FT = 4.0
SLAB_IN = 0.5
RES = 512


def _products():
    out = {}
    for dec, v in ERA["decades"].items():
        for n in v["wall_patterns"]:
            out[f"pat_wall_{n}_e{dec}"] = ("wall", n, dec)
        for n in v["floor_patterns"]:
            out[f"pat_floor_{n}_e{dec}"] = ("floor", n, dec)
        out[f"pat_bath_{v['bath_tile']}_e{dec}"] = ("bath", v["bath_tile"], dec)
    return out


PRODUCTS = _products()


def colors(spec, dec):
    pal = ERA["decades"][dec]["palette"]
    return [pal[c] if isinstance(c, str) else c for c in spec["colors"]]


def build(aid):
    surface, name, dec = PRODUCTS[aid]
    spec = PMAP[name]
    reset_scene()
    cols = colors(spec, dec)
    mat = PAT.img_material(f"Pat_{name}_e{dec}", spec["fn"], cols, res=RES, rough=spec.get("rough", 0.55 if surface != "wall" else 0.8),
                           **spec.get("kw", {}))
    root = add_empty(aid, (0, 0, 0))
    t = SLAB_IN * IN
    if surface == "wall":
        size, center = (SWATCH_FT, t, SWATCH_FT), (0, 0, SWATCH_FT / 2)
    else:
        size, center = (SWATCH_FT, SWATCH_FT, t), (0, 0, t / 2)
    slab = add_beveled_box("Finish_Swatch", size, center, mat, 0.125 * IN, 3)   # 3 segments: 4+ re-imports as flat-shaded (measured)
    PAT.planar_uv(slab, spec["tile_ft"])
    # sample-board frame (decade trim colour): 1 1/2 in moulding around the swatch, 1/4 in proud of the face
    trim = make_mat(f"Trim_e{dec}", (*ERA["decades"][dec]["palette"]["trim"], 1), roughness=0.5)
    fw, fd = 1.5 * IN, t + 0.25 * IN
    L = SWATCH_FT + 2 * fw
    parts = [slab, add_mount("Anchor_Floor", (0, 0, 0))]
    for i, (dx, dz, sx, sz) in enumerate(((0, SWATCH_FT / 2 + fw / 2, L, fw), (0, -SWATCH_FT / 2 - fw / 2, L, fw),
                                          (SWATCH_FT / 2 + fw / 2, 0, fw, SWATCH_FT), (-SWATCH_FT / 2 - fw / 2, 0, fw, SWATCH_FT))):
        if surface == "wall":
            fsize, fc = (sx, fd, sz), (dx, -0.125 * IN, SWATCH_FT / 2 + dz)
        else:
            fsize, fc = (sx, sz, fd), (dx, dz, fd / 2)
        parts.append(add_beveled_box(f"Frame_{i}", fsize, fc, trim, 0.125 * IN, 3))
    size = (L, fd, L) if surface == "wall" else (L, L, fd)
    center = (0, 0, L / 2 - fw) if surface == "wall" else (0, 0, fd / 2)
    for o in parts:
        parent_to(o, root)
    finish(root, aid, size, center)
    write_product_sheet(aid, {"factory": FACTORY, "family": surface, "finish": name, "decade": int(dec), "pattern": spec["fn"],
                              "colors": cols, "tile_ft": spec["tile_ft"], "trim": spec.get("trim"), "swatch_ft": SWATCH_FT,
                              "texture_res": RES, "front": "-Y" if surface == "wall" else "+Z",
                              "standards": ["era_standards.decades + pattern_map", "_shared/patterns.py"]})


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} finish swatches.")


if __name__ == "__main__":
    main()
