"""
Hearth & Beam - warehouse storage factory (golden rule G1, night backlog "warehouse_line"). Fictional make only (L2):
"HB STOREWORKS". Every size and rating comes from assets/standards/warehouse_standards.json; the same file drives the
slotting rules (scripts/warehouse_code.py, src/engine/warehouse.ts), so the rack the player sees is the rack the
inventory obeys: beam pair rating on the load plaque, 6 in lift-off, NFPA 13 sprinkler clearance, heavy loads low.

  wh_pallet_gma_48x40        GMA 4-way stringer pallet (3 stringers, 7 top + 5 bottom deck boards, fork notches)
  wh_rack_bay_96_192 / _108_240   selective pallet rack bay: 2 upright frames (columns, diagonal + horizontal bracing,
                             base plates + anchors), step beams per level with safety locks, wire decks; Mount_Level_n /
                             Mount_Position_n_p empties for the game
  wh_rack_row_spacer, wh_rack_column_guard, wh_rack_end_guard_rail, wh_rack_load_plaque (MH16.1)
  wh_shelving_boltless_48x24, wh_bin_small / medium / large (stackable, label slot, hanging lip)
  wh_stretch_wrapper_turntable, wh_bollard_6in (pipe, concrete core, yellow sleeve), wh_pallet_stack_10
Frames: feet, +Z up, front (aisle face) toward -Y, origin on the floor at the footprint centre.

ID TABLE (script_declares_asset needs the literals):
  "wh_pallet_gma_48x40" "wh_rack_bay_96_192" "wh_rack_bay_108_240" "wh_rack_row_spacer" "wh_rack_column_guard"
  "wh_rack_end_guard_rail" "wh_rack_load_plaque" "wh_shelving_boltless_48x24" "wh_bin_small" "wh_bin_medium"
  "wh_bin_large" "wh_stretch_wrapper_turntable" "wh_bollard_6in" "wh_pallet_stack_10"
"""

import json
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
from inch_kit import IN, bx, fx, rb, lz, lx, ly, cyl_prof, tube, disc, merge  # noqa: E402

FACTORY = "warehouse"
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
W = json.load(open(os.path.join(ROOT, "assets/standards/warehouse_standards.json"), encoding="utf-8"))
PRODUCTS = {a: a for a in W["products"]}
RACK, PAL, SH = W["rack"], W["pallet"], W["shelving"]


class Kit:
    def __init__(self):
        m = make_mat
        self.upright = m("WH_Upright_Blue", (0.1, 0.3, 0.65, 1), roughness=0.4, metallic=0.4)
        self.beam = m("WH_Beam_Orange", (0.95, 0.42, 0.05, 1), roughness=0.4, metallic=0.4)
        self.galv = m("WH_Galvanized", (0.66, 0.67, 0.68, 1), roughness=0.45, metallic=0.85)
        self.wood = m("WH_Pallet_Wood", (0.72, 0.56, 0.36, 1), roughness=0.85)
        self.wood_end = m("WH_Pallet_Wood_EndGrain", (0.6, 0.45, 0.28, 1), roughness=0.9)
        self.yellow = m("WH_SafetyYellow", (0.95, 0.78, 0.08, 1), roughness=0.4)
        self.black = m("WH_Black", (0.05, 0.05, 0.055, 1), roughness=0.6)
        self.gray = m("WH_Shelf_Gray", (0.55, 0.56, 0.58, 1), roughness=0.45, metallic=0.5)
        self.board = m("WH_Particleboard", (0.68, 0.6, 0.48, 1), roughness=0.85)
        self.bin = m("WH_Bin_Blue_Poly", (0.12, 0.35, 0.7, 1), roughness=0.4)
        self.label = m("WH_Label_White", (0.95, 0.95, 0.93, 1), roughness=0.5)
        self.plaque = m("WH_Plaque_Aluminium", (0.82, 0.83, 0.85, 1), roughness=0.3, metallic=0.9)
        self.concrete = m("WH_Concrete", (0.6, 0.6, 0.58, 1), roughness=0.9)
        self.film = m("WH_Stretch_Film", (0.85, 0.9, 0.92, 1), roughness=0.1, alpha=0.5)
        self.red = m("WH_Estop_Red", (0.85, 0.05, 0.04, 1), roughness=0.3)
        self.parts, self.marks = [], []

    def add(self, *obs):
        for o in obs:
            (self.parts.extend if isinstance(o, list) else self.parts.append)(o)
        return obs[0] if len(obs) == 1 else obs

    def mark(self, name, at_in, rot=(0, 0, 0)):
        self.marks.append(add_empty(name, tuple(a * IN for a in at_in), rot))


def pallet(k, z0=0.0, tag="Pallet", y0=0.0):
    """GMA 48 x 40: 3 notched stringers along the 48 in, 7 top deck boards, 5 bottom boards (top 3/8 x 5.5, 5/8 thick)."""
    L, Wd, H = PAL["l_in"], PAL["w_in"], PAL["h_in"]
    s = []
    for i, x in enumerate((-Wd / 2 + 0.75, 0, Wd / 2 - 0.75)):       # stringers 1.5 x 3.5, fork notches 9 in wide x 1.5 deep
        s.append(bx(f"S{i}a", (1.5, L, 2.0), (x, y0, z0 + 0.625 + 1.0), k.wood, 0.15))
        for j, yy in enumerate((-L / 2 + 4, -7.5, 7.5, L / 2 - 4)):
            s.append(bx(f"S{i}b{j}", (1.5, 8 if j in (0, 3) else 6, 1.5), (x, y0 + yy, z0 + 0.625 + 2.75), k.wood, 0.15))
    k.add(merge(f"{tag}_Stringers", s))
    k.add(merge(f"{tag}_Top_Deck_Boards", [bx(f"T{i}", (Wd, 5.5, 0.625), (0, y0 - L / 2 + 2.75 + i * (L - 5.5) / 6, z0 + H - 0.3125), k.wood, 0.1) for i in range(7)]))
    k.add(merge(f"{tag}_Bottom_Deck_Boards", [bx(f"B{i}", (Wd, 5.5, 0.625), (0, y0 - L / 2 + 2.75 + i * (L - 5.5) / 4, z0 + 0.3125), k.wood, 0.1) for i in range(5)]))
    k.add(merge(f"{tag}_Nails", [fx(f"N{i}{j}", (0.35, 0.35, 0.05), (x, y0 - L / 2 + 2.75 + j * (L - 5.5) / 6, z0 + H + 0.02), k.galv)
                                 for i, x in enumerate((-Wd / 2 + 0.75, 0, Wd / 2 - 0.75)) for j in range(7)]))


def upright_frame(k, x, h, d, tag):
    """Roll-formed columns (3 x 3) with slot pattern, diagonal + horizontal bracing, base plates, anchors."""
    for sy, nm in ((-1, "Front"), (1, "Rear")):
        y = sy * (d / 2 - 1.5)
        k.add(bx(f"Upright_{tag}_Column_{nm}", (3, 3, h), (x, y, h / 2), k.upright, 0.3))
        k.add(merge(f"Upright_{tag}_Column_{nm}_Slots", [fx(f"Sl{i}", (0.4, 0.2, 1.0), (x + dx, y - sy * 0 - 1.55 if sy < 0 else y + 1.55, 3 + i * 2), k.black)
                                                        for i in range(int((h - 6) / 2)) for dx in (-0.7, 0.7)]))
        k.add(bx(f"Upright_{tag}_BasePlate_{nm}", (5, 5, 0.375), (x, y, 0.1875), k.upright, 0.1))
        k.add(lz(f"Upright_{tag}_Anchor_{nm}", cyl_prof(0.4, 1.2), k.galv, (x + 1.6, y, 0.375), segs=16))
    n = int(h / 40)
    br = [tube(f"Bh{i}", [(x, -(d / 2 - 3), 6 + i * (h - 12) / n), (x, d / 2 - 3, 6 + i * (h - 12) / n)], 0.6, k.upright) for i in range(n + 1)]
    br += [tube(f"Bd{i}", [(x, -(d / 2 - 3) * (1 if i % 2 else -1), 6 + i * (h - 12) / n), (x, (d / 2 - 3) * (1 if i % 2 else -1), 6 + (i + 1) * (h - 12) / n)], 0.6, k.upright) for i in range(n)]
    k.add(merge(f"Upright_{tag}_Bracing", br))


def rack_bay(k, p):
    beam = RACK["beams"][p["beam"]]
    span, h, d = float(p["beam"]), p["upright_h_in"], RACK["upright_depth_in"]
    for sx, tag in ((-1, "L"), (1, "R")):
        upright_frame(k, sx * (span / 2 + 1.5), h, d, tag)
    levels = [RACK["first_beam_in"] + i * RACK["level_pitch_in"] for i in range(p["levels"]) if RACK["first_beam_in"] + i * RACK["level_pitch_in"] <= h - 8]
    for i, z in enumerate(levels):
        for sy, nm in ((-1, "Front"), (1, "Rear")):
            y = sy * (d / 2 - 1.5)
            k.add(bx(f"Beam_L{i + 1}_{nm}", (span, 1.75, beam["face_in"]), (0, y, z - beam["face_in"] / 2), k.beam, 0.2))
            k.add(bx(f"Beam_L{i + 1}_{nm}_Step", (span, 1.6, 1.6), (0, y - sy * 1.6, z - 0.8), k.beam, 0.2))
            for sx in (-1, 1):
                k.add(bx(f"Beam_L{i + 1}_{nm}_Connector_{'L' if sx < 0 else 'R'}", (1.0, 2.2, beam["face_in"] + 2), (sx * (span / 2 - 0.5), y, z - beam["face_in"] / 2), k.beam, 0.2))
                k.add(bx(f"Beam_L{i + 1}_{nm}_SafetyLock_{'L' if sx < 0 else 'R'}", (0.4, 0.6, 1.6), (sx * (span / 2 + 0.2), y - sy * 0.8, z - 1.2), k.yellow, 0.1))
        for pos, x in enumerate((-span / 4, span / 4)):                # wire decks: 2 per level, 46 x 42 with 3 channels
            wd = [fx(f"Wd{j}", (span / 2 - 4, 0.25, 0.25), (x, -d / 2 + 2 + j * (d - 4) / 10, z + 0.2), k.galv) for j in range(11)]
            wd += [bx(f"Wc{j}", (1.2, d - 4, 1.5), (x - span / 6 + j * span / 6, 0, z - 0.6), k.galv, 0.2) for j in range(3)]   # channels: smooth
            k.add(merge(f"WireDeck_L{i + 1}_P{pos + 1}", wd))
            k.mark(f"Mount_Position_{i + 1}_{pos + 1}", (x, 0, z + 0.3))
        k.mark(f"Mount_Level_{i + 1}", (0, -d / 2, z))
    for pos, x in enumerate((-span / 4, span / 4)):
        k.mark(f"Mount_Position_0_{pos + 1}", (x, 0, 0))
    k.add(bx("Load_Plaque_Mounted", (8, 0.2, 5), (span / 2 - 6, -d / 2 - 2.6, 48), k.plaque, 0.1))
    k.mark("Mount_Plaque", (span / 2 - 6, -d / 2 - 2.7, 48))
    return {"levels_in": levels, "beam_pair_lb": beam["pair_lb"], "upright_capacity_lb": RACK["upright_capacity_lb"]}


def build_item(aid, k, p):
    kind = p["kind"]
    if kind == "pallet":
        pallet(k)
        for i, x in enumerate((-12, 12)):
            k.mark(f"Mount_Fork_Entry_{i + 1}", (x, -PAL["l_in"] / 2, 2.5))
        k.mark("Mount_Load", (0, 0, PAL["h_in"]))
        return {"racked_lb": PAL["racked_lb"]}
    if kind == "pallet_stack":
        for i in range(p["count"]):
            pallet(k, z0=i * PAL["h_in"], tag=f"Pallet_{i + 1:02d}")
        return {"count": p["count"]}
    if kind == "rack_bay":
        return rack_bay(k, p)
    if kind == "row_spacer":
        g = RACK["row_spacer_in"]
        k.add(bx("Row_Spacer_Channel", (1.5, g + 6, 2), (0, 0, 1), k.upright, 0.2))
        k.add(merge("Row_Spacer_Bolts", [ly(f"Rb{i}", cyl_prof(0.25, 1.2), k.galv, (0, sy * (g / 2 + 1.5), 1), segs=16) for i, sy in enumerate((-1, 1))]))
        k.add(merge("Row_Spacer_Tabs", [bx(f"Rt{sy}", (3, 1.5, 3), (0, sy * (g / 2 + 2.25), 1.5), k.upright, 0.2) for sy in (-1, 1)]))
        return {"flue_in": g}
    if kind == "column_guard":
        h = RACK["column_guard_h_in"]
        k.add(merge("Column_Guard_Body", [bx("Cg0", (6, 0.375, h), (0, -3, h / 2), k.yellow, 0.15)] +
                    [bx(f"Cg{sx}", (0.375, 6, h), (sx * 3, 0, h / 2), k.yellow, 0.15) for sx in (-1, 1)]))
        k.add(merge("Column_Guard_Anchors", [lz(f"Ca{sx}", cyl_prof(0.35, 1.0), k.galv, (sx * 3.8, -1, 0), segs=16) for sx in (-1, 1)]))
        k.add(merge("Column_Guard_BasePlates", [bx(f"Cb{sx}", (2.5, 4, 0.375), (sx * 3.8, -1, 0.19), k.yellow, 0.1) for sx in (-1, 1)]))
        return {"h_in": h}
    if kind == "end_guard":
        L = RACK["upright_depth_in"] * 2 + RACK["row_spacer_in"]
        for y in (-L / 2, 0, L / 2):
            k.add(lz(f"End_Guard_Post_{int(y)}", cyl_prof(2.0, 18), k.yellow, (0, y, 0), segs=24))
            k.add(bx(f"End_Guard_BasePlate_{int(y)}", (7, 7, 0.5), (0, y, 0.25), k.yellow, 0.1))
        for z in (8, 16):
            k.add(bx(f"End_Guard_Rail_{z}", (3, L + 4, 5), (0, 0, z), k.yellow, 0.6))
        return {"len_in": L}
    if kind == "plaque":
        k.add(bx("Load_Plaque_Plate", (10, 0.12, 7), (0, 0, 3.5), k.plaque, 0.05))
        lines = [bx(f"Pl{i}", (8 - (i % 3), 0.08, 0.35), (-0.5 * (i % 3), -0.09, 6.2 - i * 0.75), k.black, 0.02) for i in range(8)]   # raised text: smooth
        k.add(merge("Load_Plaque_Text_MH16_1", lines))
        k.add(merge("Load_Plaque_Rivets", [ly(f"Rv{i}", cyl_prof(0.2, 0.15), k.galv, (sx * 4.5, -0.2, z), segs=16) for i, (sx, z) in enumerate(((-1, 0.5), (1, 0.5), (-1, 6.5), (1, 6.5)))]))
        return {"text": "max unit load / beam pair rating / beam spacing / upright capacity"}
    if kind == "shelving":
        w, d, h, n = SH["w_in"], SH["d_in"], SH["h_in"], SH["shelves"]
        for sx in (-1, 1):
            for sy in (-1, 1):
                k.add(bx(f"Shelving_Post_{'L' if sx < 0 else 'R'}{'F' if sy < 0 else 'B'}", (1.5, 1.5, h), (sx * (w / 2 - 0.75), sy * (d / 2 - 0.75), h / 2), k.gray, 0.15))
        for i in range(n):
            z = 3 + i * (h - 6) / (n - 1)
            k.add(bx(f"Shelf_{i + 1}_Board", (w - 3, d - 3, 0.625), (0, 0, z + 0.5), k.board, 0.1))
            k.add(merge(f"Shelf_{i + 1}_Beams", [bx(f"Sb{i}{sy}", (w, 1.0, 1.5), (0, sy * (d / 2 - 0.75), z), k.gray, 0.15) for sy in (-1, 1)]
                        + [bx(f"Ss{i}{sx}", (1.0, d, 1.5), (sx * (w / 2 - 0.75), 0, z), k.gray, 0.15) for sx in (-1, 1)]))
            k.mark(f"Mount_Shelf_{i + 1}", (0, 0, z + 0.8))
        return {"shelf_lb": SH["shelf_lb"]}
    if kind == "bin":
        b = W["bins"][aid]
        l, w, h = b["l_in"], b["w_in"], b["h_in"]
        t = 0.15
        k.add(rb("Bin_Floor", (w - 0.6, l - 0.6, 0.3), (0, 0, 0.15), k.bin, 0.15))
        for sx in (-1, 1):
            side = bx(f"Bin_Side_{'L' if sx < 0 else 'R'}", (t * 2, l - 0.6, h), (sx * (w / 2 - 0.4), 0, h / 2), k.bin, 0.1)
            side.rotation_euler = (0, math.radians(-3 * sx), 0)
            k.add(side)
        k.add(bx("Bin_Back", (w, t * 2, h), (0, l / 2 - 0.2, h / 2), k.bin, 0.1))
        k.add(bx("Bin_Front_Low", (w, t * 2, h * 0.55), (0, -l / 2 + 1.2, h * 0.275), k.bin, 0.1))
        k.add(bx("Bin_Hopper_Front", (w, 2.0, t * 2), (0, -l / 2 + 0.2, h * 0.55), k.bin, 0.1))
        k.add(bx("Bin_Label_Slot", (w * 0.6, 0.15, 1.2), (0, -l / 2 + 0.95, h * 0.4), k.label, 0.05))
        k.add(bx("Bin_Hanging_Lip", (w * 0.8, 0.8, 0.6), (0, l / 2 + 0.2, h - 0.3), k.bin, 0.1))
        k.mark("Mount_Contents", (0, 0, 0.3))
        return {"capacity_lb": b["lb"]}
    if kind == "wrapper":
        r = p["turntable_in"] / 2
        k.add(rb("Wrapper_Base_Frame", (r * 2 + 8, r * 2 + 30, 4), (0, 10, 2), k.gray, 0.08))
        k.add(lz("Wrapper_Turntable", cyl_prof(r, 3.0, 0.5), k.gray, (0, 0, 4), segs=64))
        k.add(bx("Wrapper_Ramp", (48, 24, 2), (0, -r - 12, 1), k.yellow, 0.3))
        k.add(bx("Wrapper_Mast", (8, 8, p["mast_h_in"]), (0, r + 14, p["mast_h_in"] / 2 + 4), k.gray, 0.6))
        k.add(bx("Wrapper_Film_Carriage", (14, 10, 22), (0, r + 6, 40), k.black, 1.0))
        k.add(lz("Wrapper_Film_Roll", cyl_prof(2.5, 20), k.film, (6, r + 2, 30), segs=32))
        k.add(bx("Wrapper_Control_Panel", (12, 4, 16), (r + 6, r + 14, 50), k.gray, 0.6))
        k.add(lx("Wrapper_EStop", cyl_prof(1.2, 1.0), k.red, (r + 12.5, r + 14, 54), segs=16))
        k.mark("Mount_Pallet", (0, 0, 7))
        return {"turntable_in": p["turntable_in"]}
    if kind == "bollard":
        r, h, e = p["dia_in"] / 2, p["h_in"], p["embed_in"]
        k.add(lz("Bollard_Steel_Pipe", [(0, 0), (r, 0), (r, h - r * 0.6), (r * 0.8, h - r * 0.15), (0, h)], k.galv, (0, 0, 0), segs=40))
        k.add(lz("Bollard_Yellow_Sleeve", [(0, 0), (r + 0.25, 0), (r + 0.25, h - r * 0.5), (r * 0.85, h + 0.2), (0, h + 0.3)], k.yellow, (0, 0, 0.02), segs=40))
        k.add(merge("Bollard_Reflective_Bands", [lz(f"Rb{i}", cyl_prof(r + 0.3, 3.0, 0.1), k.label, (0, 0, h - 10 - i * 6), segs=40) for i in range(2)]))
        k.add(lz("Bollard_Concrete_Collar", cyl_prof(r + 4, 2.0, 0.5), k.concrete, (0, 0, -0.5), segs=40))
        k.mark("Mount_Embed_Footing", (0, 0, -e))
        return {"embed_in": e}
    return {}


def build(aid):
    from mathutils import Vector
    reset_scene()
    p = W["products"][aid]
    k = Kit()
    info = build_item(aid, k, p) or {}
    root = add_empty(f"{aid}_root", (0, 0, 0))
    for o in k.parts + k.marks:
        parent_to(o, root)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(q[i] for q in pts) for i in range(3)]
    if p["kind"] != "bollard":                                       # bollard keeps its collar at grade
        root.location.z = -lo[2]
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in k.parts if o.type == "MESH" for c in o.bound_box]
    lo = [min(q[i] for q in pts) for i in range(3)]
    hi = [max(q[i] for q in pts) for i in range(3)]
    finish(root, aid, tuple(hi[i] - lo[i] for i in range(3)), tuple((hi[i] + lo[i]) / 2 for i in range(3)))
    sheet = {"factory": FACTORY, "brand": W["brand"], "spec": p, "dims_in": [round((hi[i] - lo[i]) * 12, 2) for i in range(3)],
             "standards": ["warehouse_standards.json"] + list(W["_sources"].values())[:3]}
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
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} warehouse products.")


if __name__ == "__main__":
    main()
