"""
House model (pure Python, no Blender): one house file + the rulebooks -> every derived thing the plant and the game need.

Inputs
  assets/houses/<id>.json                  rooms (rectangles, ft), openings, stairs, finish sets, furnish kits, yard, systems
  assets/standards/placement_rules.json    uniformity U1-U4, building code, clearances, decor math, lot, garage fit
  assets/standards/mep_standards.json      electrical / plumbing / gas / HVAC rules, install methods by occupancy,
                                           connection hardware, switching, fixtures, irrigation, trade tools
  assets/standards/home_standards.json     real sizes of furniture, fixtures, appliances; the kitchen layout
  assets/standards/smart_home_standards.json  devices, automations, scenes
  assets/standards/residential_standards.json framing (precut studs, plates, headers)

API
  load(hid)                 -> House
  House.walls()             wall segments per level (exterior / interior / garage separation), openings on them
  House.stairs()            solved stairs (risers, treads, run, 2R+T, headroom, floor openings)
  House.placements()        furniture + fixtures positioned by anchor rules (ft, z in inches)
  House.electrical()        lights, receptacles, switches (2/3/4-way, dimmer, motion, clap, smart), circuits, cable runs
  House.plumbing()          fixtures, supply home-runs, drains with trap arms + vents, hose bibbs, irrigation zones
  House.gas(), House.hvac() gas branches with drip legs/valves; Manual-J-style CFM split, ducts, registers, returns
  House.trace()             end-to-end: every terminal reaches its source (panel, main, sewer + open-air vent, meter, furnace)
  House.issues()            every rule a part of the house breaks: [(rule_id, where, message)] - empty means buildable
  House.takeoff()           product ids -> count (+ which already exist in the catalog)
  switch_network(types, positions)  -> light on/off from real 2/3/4-way switch logic
  SmartHome(house)          event-condition-action engine over the house's devices (clap, motion, leak, sunset, scenes)

Coordinates: x across the front from the left corner, y from the front wall back, ft. z in inches above the level's
finished floor (z_in) unless named otherwise. Wall sides of a room: front (min y), back (max y), left (min x), right (max x).
"""
from __future__ import annotations

import json
import re
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
IN = 1 / 12.0
EPS = 1e-6

SIDES = ("front", "back", "left", "right")
INWARD = {"front": (0, 1), "back": (0, -1), "left": (1, 0), "right": (-1, 0)}
ROT = {"front": 0, "back": 180, "left": 270, "right": 90}  # item faces into the room


def _j(rel: str) -> dict:
    return json.loads((ROOT / rel).read_text(encoding="utf-8"))


def load(hid: str = "starter_home") -> "House":
    return House(_j(f"assets/houses/{hid}.json"))


def size_code(code: str) -> tuple[float, float]:
    """Window/door size code -> (width_in, height_in): '3068' = 3'0" x 6'8", '2848' = 2'8" x 4'8"."""
    if code.upper().startswith("BAY"):
        w, h = code[3:].lower().split("x")
        return float(w), float(h)
    return int(code[0]) * 12 + int(code[1]), int(code[2]) * 12 + int(code[3])


class House:
    def __init__(self, data: dict):
        self.d = data
        self.rules = _j("assets/standards/placement_rules.json")
        self.mep = _j("assets/standards/mep_standards.json")
        self.home = _j("assets/standards/home_standards.json")
        self.smart = _j("assets/standards/smart_home_standards.json")
        self.res = _j("assets/standards/residential_standards.json")
        self.rooms = {r["id"]: r for r in data["rooms"]}
        self.levels = {lv["id"]: lv for lv in data["levels"]}
        self.openings = data["openings"]
        self.occupancy = data.get("occupancy", "residential")
        # era (era_standards.json): decade + code_mode. No era = today's house under today's code.
        self.eras = _j("assets/standards/era_standards.json")
        era = data.get("era") or {}
        self.decade = int(era.get("decade", 2020))
        self.code_mode = era.get("code_mode", self.eras.get("code_mode_default", "as_built") if era else "renovated")
        self.code_year = 2100 if self.code_mode == "renovated" else int(era.get("built_year", self.decade + 5))
        self._cache: dict = {}

    # ------------------------------------------------------------------ geometry
    def rect(self, rid: str) -> tuple[float, float, float, float]:
        x, y, w, d = self.rooms[rid]["rect"]
        return x, y, x + w, y + d

    def finish(self, rid: str) -> dict:
        return self.d["finishes"][self.rooms[rid]["finish"]]

    def footprint(self) -> tuple[float, float, float, float]:
        w, d = self.d["footprint_ft"]
        return 0.0, 0.0, float(w), float(d)

    def garage_rects(self) -> list[tuple]:
        return [self.rect(r) for r in self.rooms if self.rooms[r].get("outbuilding")]

    def is_exterior(self, rid: str, side: str) -> bool:
        """The side lies on the house perimeter (or the garage's own perimeter)."""
        x0, y0, x1, y1 = self.rect(rid)
        fx0, fy0, fx1, fy1 = self.footprint()
        if self.rooms[rid].get("outbuilding"):
            return not self._garage_shared(rid, side)
        return {"front": abs(y0 - fy0) < EPS, "back": abs(y1 - fy1) < EPS,
                "left": abs(x0 - fx0) < EPS, "right": abs(x1 - fx1) < EPS}[side]

    def _garage_shared(self, rid: str, side: str) -> bool:
        """For a garage: does this side touch the house footprint?"""
        x0, y0, x1, y1 = self.rect(rid)
        fx0, fy0, fx1, fy1 = self.footprint()
        if side == "left":
            return abs(x0 - fx1) < EPS and y0 < fy1 and y1 > fy0
        if side == "right":
            return abs(x1 - fx0) < EPS and y0 < fy1 and y1 > fy0
        if side == "front":
            return abs(y0 - fy1) < EPS and x0 < fx1 and x1 > fx0
        return abs(y1 - fy0) < EPS and x0 < fx1 and x1 > fx0

    def garage_overlap(self, rid: str, side: str, a: float, b: float) -> bool:
        """Does the stretch [a, b] (ft along the side) of a house room's exterior side face into the garage?"""
        if self.rooms[rid].get("outbuilding") or self.rooms[rid]["level"] != "L1":
            return False
        x0, y0, x1, y1 = self.rect(rid)
        for gx0, gy0, gx1, gy1 in self.garage_rects():
            if side == "right" and abs(x1 - gx0) < EPS:
                lo, hi = y0 + a, y0 + b
                if lo < gy1 - EPS and hi > gy0 + EPS:
                    return True
            if side == "left" and abs(x0 - gx1) < EPS:
                lo, hi = y0 + a, y0 + b
                if lo < gy1 - EPS and hi > gy0 + EPS:
                    return True
        return False

    def wall_t_in(self, rid: str, side: str) -> float:
        if self.rooms[rid]["level"] == "B" and self.is_exterior(rid, side):
            return 8.0
        return 6.5 if self.is_exterior(rid, side) else 4.5

    def clear(self, rid: str) -> tuple[float, float, float, float]:
        """Room rectangle inside the finished wall faces. Exterior: rect edge = outside of sheathing."""
        x0, y0, x1, y1 = self.rect(rid)
        ins = {}
        for s in SIDES:
            ins[s] = (self.wall_t_in(rid, s) if self.is_exterior(rid, s) else self.wall_t_in(rid, s) / 2) * IN
        if self.rooms[rid].get("open_to"):
            pass
        return x0 + ins["left"], y0 + ins["front"], x1 - ins["right"], y1 - ins["back"]

    def side_len(self, rid: str, side: str) -> float:
        cx0, cy0, cx1, cy1 = self.clear(rid)
        return (cx1 - cx0) if side in ("front", "back") else (cy1 - cy0)

    def side_point(self, rid: str, side: str, t: float) -> tuple[float, float]:
        """Point on the clear wall face at distance t (ft) from the side's start (left end / front end)."""
        cx0, cy0, cx1, cy1 = self.clear(rid)
        return {"front": (cx0 + t, cy0), "back": (cx0 + t, cy1), "left": (cx0, cy0 + t), "right": (cx1, cy0 + t)}[side]

    def open_sides(self, rid: str) -> set:
        """Sides that have no wall because the room is open to a neighbour (open_to)."""
        out = set()
        x0, y0, x1, y1 = self.rect(rid)
        for nid in self.rooms[rid].get("open_to", []):
            if nid not in self.rooms or self.rooms[nid]["level"] != self.rooms[rid]["level"]:
                continue
            a0, b0, a1, b1 = self.rect(nid)
            if abs(y0 - b1) < EPS and x0 < a1 and x1 > a0 and (x1 - x0) <= (a1 - a0) + EPS:
                out.add("front")
            if abs(y1 - b0) < EPS and x0 < a1 and x1 > a0 and (x1 - x0) <= (a1 - a0) + EPS:
                out.add("back")
        for nid, nr in self.rooms.items():
            if rid in nr.get("open_to", []) and nr["level"] == self.rooms[rid]["level"]:
                a0, b0, a1, b1 = self.rect(nid)
                if abs(y0 - b1) < EPS and x0 < a1 - EPS and x1 > a0 + EPS and (a1 - a0) >= (x1 - x0) - EPS:
                    out.add("front")
                if abs(y1 - b0) < EPS and x0 < a1 - EPS and x1 > a0 + EPS and (a1 - a0) >= (x1 - x0) - EPS:
                    out.add("back")
        return out

    # ------------------------------------------------------------------ levels + framing
    def precut_in(self, ft: int) -> float:
        return self.res["framing"]["precut_for_wall_height_ft"][str(ft)]

    def frame_ht_in(self, lv: str) -> float:
        L = self.levels[lv]
        if "wall_ht_in" in L:
            return float(L["wall_ht_in"])
        plates = self.res["framing"]["top_plates"] + self.res["framing"]["bottom_plates"]
        return self.precut_in(int(L["wall_ht_ft"])) + plates * 1.5

    FLOOR_SYSTEM_IN = 9.25 + 0.75  # 2x10 joist + 3/4 subfloor
    SLAB_IN = 4.0
    SILL_IN = 1.5

    def floor_z_in(self, lv: str) -> float:
        """Finished-floor elevation relative to the L1 floor."""
        if lv == "L1":
            return 0.0
        if lv == "L2":
            return self.frame_ht_in("L1") + self.FLOOR_SYSTEM_IN
        if lv == "B":
            return -(self.frame_ht_in("B") - self.SLAB_IN + self.SILL_IN + self.FLOOR_SYSTEM_IN)
        raise KeyError(lv)

    def base_level(self) -> str:
        """Lowest level: where service runs (supply manifold, gas header) start. B with a basement, else the slab floor."""
        return "B" if "B" in self.levels else "L1"

    def ceiling_in(self, lv: str) -> float:
        """Clear ceiling height (finished floor to drywall)."""
        if lv == "B":
            return self.frame_ht_in("B") - self.SLAB_IN + self.SILL_IN - 0.5
        return self.frame_ht_in(lv) - 0.5

    # ------------------------------------------------------------------ openings
    def opening_span(self, o: dict) -> tuple[float, float, float, float]:
        """(start_ft, end_ft along the room side measured from the rect corner, sill_in, head_in) of the rough opening."""
        if o["type"] == "cased_opening":
            w_in, h_in = o["width_ft"] * 12, 80.0
        else:
            w_in, h_in = size_code(o["size"])
        head = 80.0 + (o.get("head_raise_in", 0))
        sill = o.get("sill_in")
        if o["type"].startswith("door") or o["type"] == "cased_opening":
            sill = 0.0
            head = h_in
        elif sill is None:
            if self.rooms[o["room"]]["level"] == "B":
                head = self.ceiling_in("B") - 6
            sill = head - h_in
        else:
            head = sill + h_in
        c = o["at"]
        return c - w_in * IN / 2, c + w_in * IN / 2, sill, head

    def openings_in(self, rid: str, side: str | None = None, kinds: tuple = ()) -> list[dict]:
        out = []
        for o in self.openings:
            if o["room"] == rid and (side is None or o["side"] == side):
                if not kinds or any(o["type"].startswith(k) for k in kinds):
                    out.append(o)
        # openings declared on the neighbour that share this wall
        for o in self.openings:
            if o["room"] == rid or o.get("into") == "closet":
                continue
            m = self._mirror(o, rid)
            if m and (side is None or m["side"] == side) and (not kinds or any(m["type"].startswith(k) for k in kinds)):
                out.append(m)
        return out

    _OPP = {"front": "back", "back": "front", "left": "right", "right": "left"}

    def _mirror(self, o: dict, rid: str) -> dict | None:
        """An opening of room A seen from neighbour B across the same wall, re-measured on B's side."""
        a = self.rooms[o["room"]]
        b = self.rooms[rid]
        if a["level"] != b["level"]:
            return None
        ax0, ay0, ax1, ay1 = self.rect(o["room"])
        bx0, by0, bx1, by1 = self.rect(rid)
        s = o["side"]
        line = {"front": ay0, "back": ay1, "left": ax0, "right": ax1}[s]
        os_ = self._OPP[s]
        bline = {"front": by0, "back": by1, "left": bx0, "right": bx1}[os_]
        if abs(line - bline) > EPS:
            return None
        if s in ("front", "back"):
            g = ax0 + o["at"]
            if not (bx0 - EPS <= g <= bx1 + EPS):
                return None
            at = g - bx0
        else:
            g = ay0 + o["at"]
            if not (by0 - EPS <= g <= by1 + EPS):
                return None
            at = g - by0
        m = dict(o)
        m.update(room=rid, side=os_, at=at, mirrored_from=o["room"])
        return m

    # ------------------------------------------------------------------ walls
    def walls(self) -> list[dict]:
        if "walls" in self._cache:
            return self._cache["walls"]
        segs = []
        for rid, r in self.rooms.items():
            x0, y0, x1, y1 = self.rect(rid)
            opens = self.open_sides(rid)
            for s in SIDES:
                if s in opens:
                    continue
                if s in ("front", "back"):
                    a, b = (x0, x1)
                    fixed = y0 if s == "front" else y1
                    seg = {"level": r["level"], "axis": "x", "at": fixed, "from": a, "to": b}
                else:
                    a, b = (y0, y1)
                    fixed = x0 if s == "left" else x1
                    seg = {"level": r["level"], "axis": "y", "at": fixed, "from": a, "to": b}
                ext = self.is_exterior(rid, s)
                gsep = (r.get("outbuilding") and self._garage_shared(rid, s)) or self.garage_overlap(rid, s, 0, b - a)
                seg.update(room=rid, side=s, exterior=ext, garage_separation=bool(gsep),
                           wall=self.d["house_wide"]["foundation_wall"] if r["level"] == "B" and ext
                           else self.d["house_wide"]["exterior_wall"] if ext else self.d["house_wide"]["interior_wall"],
                           finish=self.finish(rid)["walls"], ht_in=self.frame_ht_in(r["level"]) if r["level"] != "B" else self.levels["B"]["wall_ht_in"],
                           openings=[o["id"] for o in self.openings_in(rid, s)])
                segs.append(seg)
        self._cache["walls"] = segs
        return segs

    def merged_walls(self) -> list[dict]:
        """Physical walls: room faces on the same line merged (a partition between two rooms is ONE wall)."""
        key = {}
        for s in self.walls():
            k = (s["level"], s["axis"], round(s["at"], 4))
            key.setdefault(k, []).append(s)
        out = []
        for (lv, ax, at), ss in key.items():
            iv = sorted(((s["from"], s["to"], s) for s in ss), key=lambda t: (t[0], t[1]))
            cur = None
            for a, b, s in iv:
                if cur and a <= cur["to"] + EPS:
                    cur["to"] = max(cur["to"], b)
                    cur["rooms"].add(s["room"])
                    cur["exterior"] |= s["exterior"]
                    cur["garage_separation"] |= s["garage_separation"]
                else:
                    cur = {"level": lv, "axis": ax, "at": at, "from": a, "to": b, "rooms": {s["room"]},
                           "exterior": s["exterior"], "garage_separation": s["garage_separation"]}
                    out.append(cur)
        for w in out:
            w["len_ft"] = w["to"] - w["from"]
            w["rooms"] = sorted(w["rooms"])
        return out

    # ------------------------------------------------------------------ stairs
    def stairs(self) -> list[dict]:
        if "stairs" in self._cache:
            return self._cache["stairs"]
        code = self.rules["code"]["stair"]
        out = []
        for st in self.d["stairs"]:
            rise = self.floor_z_in(st["to"]) - self.floor_z_in(st["from"])
            t = st["tread_in"]
            best = None
            n = math.ceil(rise / code["max_riser"] - 1e-9)
            for k in range(n, n + 4):
                r = rise / k
                c = 2 * r + t
                score = abs(c - 25.0)
                if code["comfort_2r_t"][0] <= c <= code["comfort_2r_t"][1] and (best is None or score < best[0] - 1e-9):
                    best = (score, k, r, c)
            if best is None:
                k = n
                best = (0, k, rise / k, 2 * rise / k + t)
            _, k, r, c = best
            treads = k - 1
            run_ft = treads * t * IN
            x0, x1 = st["x"]
            if st["dir"] == "+y":
                y_bot, y_top = st["y_start"], st["y_start"] + run_ft
            else:
                y_top = st["y_top"]
                y_bot = y_top - run_ft
            # floor opening in the upper floor: from the top back until 80 in headroom under the upper floor framing
            frame_under_upper = rise - self.FLOOR_SYSTEM_IN - 0.5
            need = frame_under_upper - code["min_headroom"]
            # nosing line height at distance s from the bottom nosing: z = r + s * (r / t)
            s_open = max(0.0, (need - r) / (r / t)) * IN if need > r else 0.0
            hole = (y_bot + s_open, y_top)  # y_bot is the low end for either direction
            out.append({"id": st["id"], "from": st["from"], "to": st["to"], "rise_in": round(rise, 4), "risers": k,
                        "riser_in": round(r, 4), "treads": treads, "tread_in": t, "run_ft": round(run_ft, 4),
                        "two_r_t": round(c, 3), "width_in": st["width_in"], "x": (x0, x1), "y_bot": round(y_bot, 4),
                        "y_top": round(y_top, 4), "dir": st["dir"], "opening_y": tuple(round(v, 3) for v in hole),
                        "landing_bottom_ft": 3.0, "landing_top_ft": 3.0, "rail": st.get("rail"), "finish": st.get("finish")})
        self._cache["stairs"] = out
        return out

    # ------------------------------------------------------------------ products / footprints
    def manifest(self) -> dict:
        if "manifest" not in self._cache:
            m = _j("assets/catalog_manifest_phase12.json")
            self._cache["manifest"] = {a["asset_id"]: a for a in m["assets"]}
        return self._cache["manifest"]

    def dims_in(self, pid: str) -> tuple[float, float, float, str]:
        """(w, d, h) inches: home_standards first (real sizes), then the built product's bbox, else unknown."""
        it = self.home["items"].get(pid)
        if it:
            return it["w"], it["d"], it["h"], "standard"
        a = self.manifest().get(pid)
        bb = (a or {}).get("last_stats", {}).get("bbox_xyz") if a else None
        if bb:
            return bb[0] * 12, bb[1] * 12, bb[2] * 12, "catalog"
        return 12.0, 12.0, 12.0, "unknown"

    # ------------------------------------------------------------------ kitchen
    @property
    def kitchen_spec(self) -> dict:
        """home_standards.kitchen, with the house file's own "kitchen" keys laid over it (a plan whose kitchen differs
        from the Starter Home's names its room, runs and island there)."""
        return {**self.home["kitchen"], **(self.d.get("kitchen") or {})}

    def kitchen(self) -> dict:
        """NKBA kitchen from home_standards.kitchen: runs, fillers so the sink centres on its window, island, triangle."""
        if "kitchen" in self._cache:
            return self._cache["kitchen"]
        K = self.kitchen_spec
        rid = K["room"]
        cx0, cy0, cx1, cy1 = self.clear(rid)
        depth = K["counter_depth_in"] * IN
        pieces = []
        # back run along the back wall, left -> right
        L = (cx1 - cx0) * 12
        pos = 0.0
        items = K["back_run"]["items"]
        fixed = sum(float(i[1]) for i in items if i[1] != "fill")
        for item in items:
            kind = item[0]
            opt = item[2] if len(item) > 2 else {}
            if item[1] == "fill":
                rest = sum(float(i[1]) for i in items[items.index(item) + 1:])
                w = L - pos - rest
                w3 = math.floor(w / 3 + 1e-9) * 3
                pieces.append({"kind": kind, "w_in": float(w3), "wall": "back", "s_in": pos})
                pos += w3
                if w - w3 > 0.01:
                    pieces.append({"kind": "filler", "w_in": round(w - w3, 3), "wall": "back", "s_in": pos})
                    pos += w - w3
                continue
            w = float(item[1])
            if "center_on" in opt:
                o = next(o for o in self.openings if o["id"] == opt["center_on"])
                want = (self.rect(rid)[0] + o["at"] - cx0) * 12 - w / 2
                fill = want - pos
                if fill < -EPS:
                    raise ValueError(f"kitchen: cannot centre {kind} on {o['id']} ({fill:.2f} in)")
                if fill > EPS:
                    pieces.append({"kind": "filler", "w_in": round(fill, 3), "wall": "back", "s_in": pos})
                pos = want
            pieces.append({"kind": kind, "w_in": w, "wall": "back", "s_in": pos})
            pos += w
        back_total = pos
        # right run along the right wall, from the front of the back counters toward the front
        pos_r = K["counter_depth_in"] + 1.0
        for item in K["right_run"]["items"]:
            kind, w = item[0], float(item[1])
            pieces.append({"kind": kind, "w_in": w, "wall": "right", "s_in": pos_r})
            pos_r += w
        pos_l = K["counter_depth_in"] + 1.0
        for item in K.get("left_run", {}).get("items", []):
            kind, w = item[0], float(item[1])
            pieces.append({"kind": kind, "w_in": w, "wall": "left", "s_in": pos_l})
            pos_l += w
        for p in pieces:
            if p["wall"] == "back":
                x = cx0 + (p["s_in"] + p["w_in"] / 2) * IN
                p["center"] = (round(x, 4), round(cy1 - depth / 2, 4))
            elif p["wall"] == "right":
                y = cy1 - (p["s_in"] + p["w_in"] / 2) * IN
                p["center"] = (round(cx1 - depth / 2, 4), round(y, 4))
            else:
                y = cy1 - (p["s_in"] + p["w_in"] / 2) * IN
                dd = (30 if p["kind"] == "fridge" else K["counter_depth_in"]) * IN
                p["center"] = (round(cx0 + dd / 2, 4), round(y, 4))
            p["product"] = self._cab_product(p["kind"], p["w_in"])
            dep = (30 if p["kind"] == "fridge" else K["counter_depth_in"] + 1) * IN
            cx_, cy_ = p["center"]
            if p["wall"] == "back":
                p["front"] = (cx_, round(cy1 - dep, 4))
            elif p["wall"] == "right":
                p["front"] = (round(cx1 - dep, 4), cy_)
            else:
                p["front"] = (round(cx0 + dep, 4), cy_)
        pieces += self._kitchen_uppers(rid, pieces, cx0, cy0, cx1, cy1)
        back_front = cy1 - (K["counter_depth_in"] + 1) * IN
        right_front = cx1 - (K["counter_depth_in"] + 1) * IN
        right_end_y = cy1 - pos_r * IN
        isl = K["island"]
        C_ = self.rules["clearance"]
        iw, idp = isl["w_in"] * IN, isl["d_in"] * IN
        iy1 = min(back_front - C_["work_aisle"] * IN, right_end_y)
        stools = isl["stools"]
        # NKBA 9: the seating side keeps 44 in to the wall when a walkway passes behind the diners; shrink the island (>= 24 in)
        # before giving up the stools, then keep a plain 36 in walkway
        room_d = iy1 - cy0
        if stools and room_d - C_["island_seating_walkway"] * IN < idp:
            idp = max(room_d - C_["island_seating_walkway"] * IN, 0)
            if idp < C_["island_min_d_in"] * IN - EPS:
                stools = 0
                idp = min(isl["d_in"] * IN, room_d - C_["walkway"] * IN)
        elif not stools:
            idp = min(idp, room_d - C_["walkway"] * IN)
        if idp < C_["island_min_d_in"] * IN - EPS:
            idp, stools = 0.0, 0                               # the room cannot hold an island: open floor, seating at the dining table
        iy0 = iy1 - idp
        ixc = (cx0 + cx1) / 2 + isl.get("shift_x_in", 0) * IN
        island = (ixc - iw / 2, iy0, ixc + iw / 2, iy1) if idp > 0 else None
        tri = {}
        cen = {p["kind"]: p["front"] for p in pieces}
        if all(k in cen for k in ("sink_base", "range", "fridge")):
            d = lambda a, b: math.dist(cen[a], cen[b])
            tri = {"sink_range": round(d("sink_base", "range"), 3), "sink_fridge": round(d("sink_base", "fridge"), 3),
                   "range_fridge": round(d("range", "fridge"), 3)}
            tri["sum"] = round(sum(tri.values()), 3)
        out = {"room": rid, "pieces": pieces, "back_run_in": back_total, "back_wall_in": round(L, 3),
               "right_run_end_y": right_end_y, "back_front_y": back_front, "right_front_x": right_front,
               "island": island, "triangle": tri, "stools": stools, "seat_side": isl["seat_side"] if stools else None,
               "island_d_in": round(idp * 12, 2)}
        self._cache["kitchen"] = out
        return out

    def _kitchen_uppers(self, rid, pieces, cx0, cy0, cx1, cy1) -> list[dict]:
        """Upper cabinets from home_standards.kitchen.uppers over the base runs: not over a window (+ casing clearance)
        or the range (hood); widths in 3 in steps (min 9 in), runs split at blocked spans. A short deep cabinet over the fridge."""
        U = self.kitchen_spec.get("uppers")
        if not U:
            return []
        over, h_in, dep, z0 = set(U["over"]), U.get("h_in", 30), U["depth_in"], U["h_bottom_in"]
        out = []
        for wall in ("back", "right", "left"):
            run = sorted((p for p in pieces if p["wall"] == wall), key=lambda p: p["s_in"])
            if not run:
                continue
            blocked = []
            side_len = ((cx1 - cx0) if wall == "back" else (cy1 - cy0)) * 12
            for o in self.openings_in(rid, wall, kinds=("window", "door", "cased")):
                a, b, sill, head = self.opening_span(o)
                if head <= z0:
                    continue
                a_in, b_in = a * 12, b * 12
                rx0 = (cx0 - self.rect(rid)[0]) * 12 if wall == "back" else (cy0 - self.rect(rid)[1]) * 12
                a_in, b_in = a_in - rx0, b_in - rx0
                if wall != "back":           # side runs are measured from the back wall toward the front
                    a_in, b_in = side_len - b_in, side_len - a_in
                blocked.append((a_in - U.get("window_clear_in", 3), b_in + U.get("window_clear_in", 3)))
            spans, cur = [], None
            for p in run:
                ok = p["kind"] in over
                if ok and cur and abs(cur[1] - p["s_in"]) < 0.01:
                    cur[1] = p["s_in"] + p["w_in"]
                elif ok:
                    cur = [p["s_in"], p["s_in"] + p["w_in"]]
                    spans.append(cur)
                else:
                    cur = None
                if p["kind"] == "fridge" and U.get("over_fridge"):
                    F = U["over_fridge"]
                    out.append({"kind": "upper_fridge", "w_in": p["w_in"], "wall": wall, "s_in": p["s_in"], "z_in": F["above_in"], "h_in": F["h_in"], "d_in": F["depth_in"]})
            for a, b in spans:
                cuts = [(a, b)]
                for ba, bb in blocked:
                    nxt = []
                    for x0, x1 in cuts:
                        if bb <= x0 or ba >= x1:
                            nxt.append((x0, x1))
                            continue
                        if ba > x0:
                            nxt.append((x0, ba))
                        if bb < x1:
                            nxt.append((bb, x1))
                    cuts = nxt
                for x0, x1 in cuts:
                    L = x1 - x0
                    if L < 9 - 1e-6:
                        continue
                    n = math.ceil(L / 36 - 1e-9)                    # fewest boxes <= 36 in, equal widths in 3 in steps
                    w = math.floor(L / n / 3 + 1e-9) * 3
                    s = x0
                    for _ in range(n):
                        out.append({"kind": "upper", "w_in": float(w), "wall": wall, "s_in": s, "z_in": z0, "h_in": h_in, "d_in": dep})
                        s += w
                    if x1 - s > 0.1:                                 # scribe filler closes the gap to the window / hood
                        out.append({"kind": "upper_filler", "w_in": round(x1 - s, 3), "wall": wall, "s_in": s, "z_in": z0, "h_in": h_in, "d_in": dep})
        for p in out:
            if p["wall"] == "back":
                p["center"] = (round(cx0 + (p["s_in"] + p["w_in"] / 2) * IN, 4), round(cy1 - p["d_in"] * IN / 2, 4))
                p["front"] = (p["center"][0], round(cy1 - p["d_in"] * IN, 4))
            elif p["wall"] == "right":
                y = cy1 - (p["s_in"] + p["w_in"] / 2) * IN
                p["center"] = (round(cx1 - p["d_in"] * IN / 2, 4), round(y, 4))
                p["front"] = (round(cx1 - p["d_in"] * IN, 4), p["center"][1])
            else:
                y = cy1 - (p["s_in"] + p["w_in"] / 2) * IN
                p["center"] = (round(cx0 + p["d_in"] * IN / 2, 4), round(y, 4))
                p["front"] = (round(cx0 + p["d_in"] * IN, 4), p["center"][1])
            p["product"] = {"upper": f"home_cab_upper_{int(p['w_in'])}x{int(p['h_in'])}", "upper_filler": "home_cab_filler_upper",
                            "upper_fridge": f"home_cab_upper_fridge_{int(p['w_in'])}x{int(p['h_in'])}"}[p["kind"]]
        return out

    @staticmethod
    def _cab_product(kind: str, w: float) -> str | None:
        w = int(round(w))
        return {"base": f"home_cab_base_{w}", "sink_base": f"home_cab_sink_base_{w}", "corner_blind": f"home_cab_blind_corner_{w}",
                "filler": "home_cab_filler", "dishwasher": "home_dishwasher_24", "range": "home_range_30_gas",
                "fridge": "home_fridge_36"}.get(kind)

    # ------------------------------------------------------------------ furniture / fixtures
    def placements(self) -> list[dict]:
        if "placements" in self._cache:
            return self._cache["placements"]
        out = []
        for rid, items in self.d["furnish"].items():
            out.extend(_Placer(self, rid).run(items))
        self._cache["placements"] = out
        return out

    # ------------------------------------------------------------------ electrical
    def electrical(self) -> dict:
        if "electrical" in self._cache:
            return self._cache["electrical"]
        self._cache["electrical"] = self._era_swap(_Electrical(self).design())
        return self._cache["electrical"]

    # ------------------------------------------------------------------ era
    def era_product(self, product: str | None) -> str | None:
        """Today's device -> the one an as-built house of this era has (era_standards.device_swaps); None = absent."""
        for until, era_pid in (self.eras["device_swaps"].get(product or "") or []):
            if self.code_year < until:
                return era_pid
        return product

    def _era_swap(self, e: dict) -> dict:
        if self.code_year >= 2100:
            return e
        keep = []
        for d in e["devices"]:
            pid = self.era_product(d.get("product"))
            if pid is None and d.get("product") in self.eras["device_swaps"]:
                continue                                   # e.g. no smoke alarm in a 1950 as-built house
            d["product"] = pid
            keep.append(d)
        e["devices"] = keep
        return e

    def intro_year(self, product: str) -> int | None:
        for rx, yr in self.eras["intro_year"].items():
            if not rx.startswith("_") and re.search(rf"^(?:{rx})", product):
                return yr
        return None

    def _check_era(self) -> list:
        """ERA1: nothing in the house may postdate its decade (an heirloom may be older, never newer)."""
        if not self.d.get("era"):
            return []
        end = self.decade + 9
        out, seen = [], set()
        items = [(p.get("product"), p.get("room")) for p in self.placements()]
        items += [(d.get("product"), d.get("room")) for d in self.electrical()["devices"]]
        for pid, room in items:
            if not pid or pid in seen:
                continue
            seen.add(pid)
            m = re.search(r"_e(\d{4})$", pid)
            yr = int(m.group(1)) if m else self.intro_year(pid)
            if yr is not None and yr > end:
                out.append(("ERA1", pid, f"{pid} ({yr}) in a {self.decade}s house ({room})"))
        return out

    def _code_applies(self, code: str) -> bool:
        since = self.eras["code_timeline"].get(code)
        return since is None or self.code_year >= since

    def plumbing(self) -> dict:
        if "plumbing" not in self._cache:
            self._cache["plumbing"] = _Plumbing(self).design()
        return self._cache["plumbing"]

    def gas(self) -> dict:
        if "gas" not in self._cache:
            self._cache["gas"] = _Gas(self).design()
        return self._cache["gas"]

    def hvac(self) -> dict:
        if "hvac" not in self._cache:
            self._cache["hvac"] = _Hvac(self).design()
        return self._cache["hvac"]

    def install_method(self, trade: str, space: str) -> str:
        I = self.mep["install"][self.occupancy][trade]
        return I.get(space) or I.get("all") or I.get("finished") or next(iter(I.values()))

    # ------------------------------------------------------------------ exterior points
    def exterior_point(self, spec: dict) -> tuple[float, float]:
        fx0, fy0, fx1, fy1 = self.footprint()
        s = spec["side"]
        if s == "front":
            return spec["x"], fy0
        if s == "back":
            return spec["x"], fy1
        if s == "left":
            return fx0, spec["y"]
        return fx1, spec["y"]

    def point_in_garage(self, p: tuple[float, float]) -> bool:
        for gx0, gy0, gx1, gy1 in self.garage_rects():
            if gx0 - EPS <= p[0] <= gx1 + EPS and gy0 + EPS < p[1] < gy1 - EPS:
                return True
        return False

    # ------------------------------------------------------------------ garage fit
    def garage_fit(self, platform: str, rid: str = "garage") -> dict:
        G = self.rules["garage_fit"]
        if platform.startswith("golf_car"):
            gc = _j("assets/standards/golf_car_standards.json")["vehicles"]
            key = platform.replace("golf_car_", "")
            v = gc[key]
            L, W, H = v["length_in"], v["width_in"], v["height_in"]
        else:
            v = _j("assets/standards/vehicle_standards.json")["platforms"][platform]
            L, W, H = v["overall_length_in"], v["body_width_in"], v["height_in"]
        door = next(o for o in self.openings if o["room"] == rid and o["type"] == "door_overhead")
        dw, dh = size_code(door["size"])
        cx0, cy0, cx1, cy1 = self.clear(rid)
        # wall-hung / floor items along the back reduce the bay depth
        back_items = [p for p in self.placements() if p["room"] == rid and p.get("wall") == "back" and p["z_in"] < 48]
        back_depth = max([p["d_in"] for p in back_items] + [0])
        bay_d = (cy1 - cy0) * 12 - back_depth
        bay_w = (cx1 - cx0) * 12
        side_items = [p for p in self.placements() if p["room"] == rid and p.get("wall") in ("left", "right") and p["z_in"] < 48 and p["layer"] != "ceiling"]
        side_depth = sum(max([p["d_in"] for p in side_items if p.get("wall") == s] + [0]) for s in ("left", "right"))
        need_w = W + G["driver_side_in"] + G["aisle_side_in"]
        need_d = L + G["front_walk_in"] + G["rear_door_clear_in"]
        res = {"platform": platform, "length_in": L, "width_in": W, "height_in": H, "door_in": (dw, dh),
               "bay_in": (round(bay_w - side_depth, 2), round(bay_d, 2)),
               "door_ok": dw >= W + G["door_width_over_body_in"] and dh >= H + G["door_height_over_vehicle_in"],
               "width_ok": bay_w - side_depth >= need_w, "depth_ok": bay_d >= need_d}
        res["fits"] = res["door_ok"] and res["width_ok"] and res["depth_ok"]
        return res

    # ------------------------------------------------------------------ checks
    def issues(self) -> list[tuple[str, str, str]]:
        out: list[tuple[str, str, str]] = []
        out += self._check_uniformity()
        out += self._check_code()
        out += self._check_stairs()
        out += self._check_kitchen()
        out += [i for p in self.placements() for i in p.get("issues", [])]
        out += self._check_overlaps()
        out += self.electrical()["issues"] + self.plumbing()["issues"] + self.gas()["issues"] + self.hvac()["issues"]
        out += [("TRACE", t["terminal"], t["why"]) for t in self.trace() if not t["ok"]]
        for plat in self.d["systems"].get("garage_vehicles", []):
            f = self.garage_fit(plat)
            if not f["fits"]:
                out.append(("GARAGE_FIT", plat, json.dumps(f)))
        out += self._check_yard()
        if self.d["systems"].get("smart_home") and self._code_applies("SMART"):
            out += SmartHome(self).issues()                    # no smart devices in a house older than the SMART year
        out += self._check_era()
        return [i for i in out if self._code_applies(i[0])]

    def yard_points(self) -> list[dict]:
        """Yard items with an 'at' point (lot ft). Multi-point and counted items expand."""
        out = []
        for it in self.d["yard"]["items"]:
            at = it.get("at")
            if at is None:
                continue
            pts = at if isinstance(at[0], list) else [at]
            for i, p in enumerate(pts):
                out.append({"product": it["p"], "lot": tuple(p), "rule": it.get("rule"), "i": i})
        return out

    def _check_yard(self) -> list:
        out = []
        lw, ld = self.d["lot_ft"]
        ox, oy = self.d["house_origin_on_lot_ft"]
        blocks = [("house", (ox, oy, ox + self.d["footprint_ft"][0], oy + self.d["footprint_ft"][1]))]
        for gx0, gy0, gx1, gy1 in self.garage_rects():
            blocks.append(("garage", (ox + gx0, oy + gy0, ox + gx1, oy + gy1)))
        for yp in self.yard_points():
            x, y = yp["lot"]
            if not (0 <= x <= lw and 0 <= y <= ld):
                out.append(("LOT", yp["product"], f"{yp['lot']} off the lot"))
            for nm, (a0, b0, a1, b1) in blocks:
                if a0 + 0.5 < x < a1 - 0.5 and b0 + 0.5 < y < b1 - 0.5:
                    out.append(("LOT", yp["product"], f"{yp['lot']} inside the {nm}"))
        return out

    def _check_uniformity(self) -> list:
        out = []
        hw = self.d["house_wide"]
        for name, f in self.d["finishes"].items():
            for k in ("walls", "paint", "sheen", "floor", "window", "door", "lighting"):
                if k not in f:
                    out.append(("U1", name, f"finish set missing {k}"))
            for k in ("trim_family", "window_family", "interior_door_family", "hardware"):
                if k in f and f[k] != hw[k]:
                    out.append(("U2", name, f"{k} {f[k]} differs from house-wide {hw[k]}"))
        for rid in self.rooms:
            f = self.finish(rid)
            wins = [o for o in self.openings if o["room"] == rid and o["type"].startswith("window")]
            types = {self._window_kind(o["type"]) for o in wins}
            if f["window"] == "none" and wins:
                out.append(("U1", rid, f"finish says no windows but has {[o['id'] for o in wins]}"))
            elif wins and types != {f["window"]}:
                out.append(("U1", rid, f"window types {sorted(types)} differ from the room's {f['window']}"))
            doors = [o for o in self.openings if o["room"] == rid and (o["type"] == "door_passage")]
            if doors and f["door"] not in ("passage", "cased_opening", "fire_rated_self_closing"):
                out.append(("U1", rid, f"door style {f['door']} unknown"))
            # U4: heads on the 80 in datum
            for o in wins:
                _, _, sill, head = self.opening_span(o)
                if abs(head - 80.0) > 0.01 and not (o.get("sill_in") or self.rooms[rid]["level"] == "B"):
                    out.append(("U4", o["id"], f"head {head} in off the 80 in datum"))
        # U3: walls of each room close its rectangle (every non-open side has a segment)
        segs = self.walls()
        for rid in self.rooms:
            have = {s["side"] for s in segs if s["room"] == rid}
            need = set(SIDES) - self.open_sides(rid)
            if have != need:
                out.append(("U3", rid, f"wall sides {sorted(have)} != {sorted(need)}"))
        return out

    @staticmethod
    def _window_kind(t: str) -> str:
        k = t.replace("window_", "")
        return {"bay": "double_hung"}.get(k, k)

    def _check_code(self) -> list:
        out = []
        C = self.rules["code"]
        hab = {"living", "family", "dining", "kitchen", "bedroom", "rec", "guest", "kid", "primary"}
        for rid, r in self.rooms.items():
            x0, y0, x1, y1 = self.rect(rid)
            name = r["name"].lower()
            if any(h in name for h in hab) and not r.get("outbuilding"):
                area = (x1 - x0) * (y1 - y0)
                if area < C["rooms"]["min_habitable_sqft"] or min(x1 - x0, y1 - y0) < C["rooms"]["min_dimension_ft"]:
                    out.append(("R304", rid, f"habitable room {area:.0f} sqft"))
            if self.ceiling_in(r["level"]) / 12 < C["rooms"]["min_ceiling_ft"]:
                out.append(("R305", rid, "ceiling under 7 ft"))
            # R310 egress: every sleeping room (and the basement) has an emergency escape opening
            if "bed" in self.rooms[rid]["finish"] or rid == "b_rec":
                eg = [o for o in self.openings if o["room"] == rid and o["type"].startswith("window") and self._egress_ok(o)]
                if not eg:
                    out.append(("R310", rid, "no emergency escape window"))
        for o in self.openings:
            rid, s = o["room"], o["side"]
            a, b, sill, head = self.opening_span(o)
            if a < -EPS or b > (self.rect(rid)[2] - self.rect(rid)[0] if s in ("front", "back") else self.rect(rid)[3] - self.rect(rid)[1]) + EPS:
                out.append(("OPENING", o["id"], "opening runs past the room side"))
            # R302.5: only doors between garage and house; no windows into a garage
            if o["type"].startswith("window") and self.garage_overlap(rid, s, a, b):
                out.append(("R302.5", o["id"], "window in the garage separation wall"))
            if o["type"].startswith("window") and not self.is_exterior(rid, s):
                out.append(("WINDOW_INTERIOR", o["id"], "window on an interior wall"))
            if o.get("egress"):
                if not self._egress_ok(o):
                    out.append(("R310", o["id"], "egress window too small or sill too high"))
            if self.garage_overlap(rid, s, a, b) and o["type"].startswith("door"):
                if not (o.get("self_closing") and "fire" in o["type"]):
                    out.append(("R302.5", o["id"], "garage door must be fire rated + self-closing"))
        # alarms: smoke in every bedroom, CO on bedroom levels
        smoke_rooms = {p["room"] for p in self.placements() if p["product"].startswith("elec_smoke")}
        for rid in self.rooms:
            if "bed" in self.rooms[rid]["finish"] and rid not in smoke_rooms:
                out.append(("R314", rid, "no smoke alarm in a sleeping room"))
        for lv in self.levels:
            if not any(self.rooms[r]["level"] == lv for r in smoke_rooms):
                out.append(("R314", lv, "no smoke alarm on the level"))
        # exterior equipment must stand outdoors, not inside the garage
        sysd = self.d["systems"]
        for nm, spec in (("electric meter", sysd["electrical"]["meter"]), ("gas meter", sysd["gas"]["meter"])):
            if self.point_in_garage(self.exterior_point(spec)):
                out.append(("EXTERIOR", nm, "on a wall the garage covers"))
        for hb in sysd["plumbing"].get("hose_bibbs", []):
            if self.point_in_garage(self.exterior_point(hb)):
                out.append(("EXTERIOR", f"hose bibb {hb}", "on a wall the garage covers"))
        e = self.exterior_point(sysd["electrical"]["meter"])
        g = self.exterior_point(sysd["gas"]["meter"])
        if math.dist(e, g) < 3.0:
            out.append(("NFPA54", "gas meter", "within 3 ft of the electric meter (ignition source)"))
        for o in self.openings:
            if o["type"].startswith("window") or o["type"].startswith("door"):
                if self.rooms[o["room"]]["level"] != "L1" or not self.is_exterior(o["room"], o["side"]):
                    continue
                a, b, *_ = self.opening_span(o)
                pa = self.exterior_point(self._ext_spec(o, a))
                pb = self.exterior_point(self._ext_spec(o, b))
                d = _seg_dist(g, pa, pb)
                if d < 3.0:
                    out.append(("NFPA54", "gas meter", f"within 3 ft of opening {o['id']}"))
        return out

    def _ext_spec(self, o: dict, t: float) -> dict:
        x0, y0, *_ = self.rect(o["room"])
        if o["side"] in ("front", "back"):
            return {"side": o["side"], "x": x0 + t}
        return {"side": o["side"], "y": y0 + t}

    def _egress_ok(self, o: dict) -> bool:
        E = self.rules["code"]["egress_window"]
        w, h = size_code(o["size"])
        t = o["type"]
        if "casement" in t:
            nw, nh = w - 5, h - 6
        elif "slider" in t:
            nw, nh = w / 2 - 3, h - 5
        elif "double_hung" in t:
            nw, nh = w - 5, h / 2 - 4
        else:
            return False
        _, _, sill, _ = self.opening_span(o)
        grade = self.rooms[o["room"]]["level"] == "B"
        need = E["net_sqft_grade"] if grade else E["net_sqft"]
        return nw * nh / 144 >= need and nw >= E["min_w"] and nh >= E["min_h"] and (sill <= E["max_sill"] or grade)

    def _check_stairs(self) -> list:
        out = []
        C = self.rules["code"]["stair"]
        for s in self.stairs():
            if s["riser_in"] > C["max_riser"] + EPS:
                out.append(("R311.7.5", s["id"], f"riser {s['riser_in']}"))
            if s["tread_in"] < C["min_tread"]:
                out.append(("R311.7.5", s["id"], "tread"))
            if s["width_in"] < C["min_width"]:
                out.append(("R311.7.1", s["id"], "width"))
            if not (C["comfort_2r_t"][0] <= s["two_r_t"] <= C["comfort_2r_t"][1]):
                out.append(("STAIR_COMFORT", s["id"], f"2R+T {s['two_r_t']}"))
            lo_room = self._room_at(s["from"], (s["x"][0] + s["x"][1]) / 2, s["y_bot"] - 1.5 if s["dir"] == "+y" else s["y_bot"] - 1.5)
            if lo_room is None:
                out.append(("R311.7.6", s["id"], "no bottom landing inside a room"))
            hi_y = s["y_top"] + 1.5 if s["dir"] == "+y" else s["y_top"] + 1.5
            hi_room = self._room_at(s["to"], (s["x"][0] + s["x"][1]) / 2, hi_y)
            if hi_room is None:
                out.append(("R311.7.6", s["id"], "no top landing inside a room"))
            # no door may swing over the stair
            for o in self.openings:
                if not o["type"].startswith("door"):
                    continue
                lv = self.rooms[o["room"]]["level"]
                if lv not in (s["from"], s["to"]):
                    continue
                sw = self._door_swing(o)
                if sw is None:
                    continue
                stair_rect = self._stair_low_rect(s, 84.0) if lv == s["from"] else None
                if lv == s["to"]:
                    stair_rect = (s["x"][0], s["opening_y"][0], s["x"][1], s["opening_y"][1])
                if stair_rect and _overlap(sw, stair_rect) > 0.01:
                    out.append(("R311.7.6", o["id"], f"door swings over stair {s['id']}"))
        # stairs stacked: headroom of the lower stair under the upper stair's soffit
        st = {s["id"]: s for s in self.stairs()}
        for a in st.values():
            for b in st.values():
                if a is b or b["from"] != a["to"]:
                    continue
                if a["x"] != b["x"]:
                    continue
                worst = self._stacked_headroom(a, b)
                if worst < C["min_headroom"]:
                    out.append(("R311.7.2", a["id"], f"headroom {worst:.1f} in under {b['id']}"))
        return out

    def _stair_low_rect(self, s: dict, z_max: float) -> tuple:
        """Plan rectangle of the part of stair s whose nosing is under z_max above its own lower floor."""
        frac = max(0.0, min(1.0, (z_max - s["riser_in"]) / max(EPS, s["rise_in"] - s["riser_in"])))
        L = s["run_ft"] * frac
        if s["dir"] == "+y":
            return (s["x"][0], s["y_bot"], s["x"][1], s["y_bot"] + L)
        return (s["x"][0], s["y_top"] - L if False else s["y_bot"], s["x"][1], s["y_bot"] + L)

    def _nosing_z(self, s: dict, y: float) -> float | None:
        """Nosing-line height (in, relative to L1 floor) of stair s above plan position y, or None off the stair."""
        lo, hi = s["y_bot"], s["y_top"]
        if not (lo - EPS <= y <= hi + EPS):
            return None
        dist = (y - lo) if s["dir"] == "+y" else (hi - y)
        if s["dir"] == "-y":
            dist = (hi - y)
            frac = 1 - dist / s["run_ft"] if s["run_ft"] else 0
        else:
            frac = dist / s["run_ft"] if s["run_ft"] else 0
        base = self.floor_z_in(s["from"])
        return base + s["riser_in"] + frac * (s["rise_in"] - s["riser_in"])

    def _stacked_headroom(self, low: dict, high: dict) -> float:
        worst = 1e9
        upper_floor = self.floor_z_in(low["to"])
        steps = 60
        for i in range(steps + 1):
            y = low["y_bot"] + (low["y_top"] - low["y_bot"]) * i / steps
            zl = self._nosing_z(low, y)
            ceil = upper_floor - self.FLOOR_SYSTEM_IN - 0.5
            oy0, oy1 = low["opening_y"]
            if oy0 - EPS <= y <= oy1 + EPS:
                zh = self._nosing_z(high, y)
                ceil = (zh - 12.0) if zh is not None else self.floor_z_in(high["to"]) - self.FLOOR_SYSTEM_IN - 0.5
            worst = min(worst, ceil - zl)
        return worst

    def _room_at(self, lv: str, x: float, y: float) -> str | None:
        for rid, r in self.rooms.items():
            if r["level"] != lv:
                continue
            x0, y0, x1, y1 = self.rect(rid)
            if x0 - EPS <= x <= x1 + EPS and y0 - EPS <= y <= y1 + EPS:
                return rid
        return None

    def _door_swing(self, o: dict) -> tuple | None:
        """Plan rectangle a swinging door sweeps, on the side it swings into."""
        if not o["type"].startswith("door") or o["type"] in ("door_overhead", "door_patio_slider", "door_bifold", "door_pocket"):
            return None
        a, b, *_ = self.opening_span(o)
        w = b - a
        rid, s = o["room"], o["side"]
        x0, y0, x1, y1 = self.rect(rid)
        into_room = o.get("swing", "in") == "in"
        sgn = 1 if into_room else -1
        if s in ("front", "back"):
            yy = y0 if s == "front" else y1
            dy = (1 if s == "front" else -1) * sgn
            return (x0 + a, min(yy, yy + dy * w), x0 + b, max(yy, yy + dy * w))
        xx = x0 if s == "left" else x1
        dx = (1 if s == "left" else -1) * sgn
        return (min(xx, xx + dx * w), y0 + a, max(xx, xx + dx * w), y0 + b)

    def _check_kitchen(self) -> list:
        out = []
        K = self.kitchen()
        C = self.rules["clearance"]
        if K["back_run_in"] > K["back_wall_in"] + 0.01:
            out.append(("NKBA", "kitchen", f"back run {K['back_run_in']} in > wall {K['back_wall_in']} in"))
        rid = K["room"]
        cx0, cy0, cx1, cy1 = self.clear(rid)
        ix0, iy0, ix1, iy1 = K["island"] or (cx0, cy0, cx0, cy0)
        if K["island"] and (K["back_front_y"] - iy1) * 12 < C["work_aisle"] - 0.01:
            out.append(("NKBA", "island", "work aisle to the back counters"))
        if K["island"] and ix0 - cx0 < C["walkway"] * IN - EPS:
            out.append(("NKBA", "island", f"walkway left {(ix0 - cx0) * 12:.1f} in"))
        seat_need = C["island_seating_walkway"] if K["stools"] else C["walkway"]
        if K["island"] and (iy0 - cy0) * 12 < seat_need - 0.01:
            out.append(("NKBA", "island", f"seating-side walkway {(iy0 - cy0) * 12:.1f} in < {seat_need}"))
        if K["island"] and K.get("island_d_in", 99) < C["island_min_d_in"] - 0.01:
            out.append(("NKBA", "island", f"island {K['island_d_in']} in deep < {C['island_min_d_in']}"))
        right_limit = K["right_front_x"] if iy1 > K["right_run_end_y"] + EPS else cx1
        need = C["work_aisle"] if iy1 > K["right_run_end_y"] + EPS else C["walkway"]
        if K["island"] and (right_limit - ix1) * 12 < need - 0.01:
            out.append(("NKBA", "island", f"aisle right {(right_limit - ix1) * 12:.1f} in < {need}"))
        tri = K["triangle"]
        if tri:
            for k in ("sink_range", "sink_fridge", "range_fridge"):
                if not (4.0 - 0.01 <= tri[k] <= 9.0 + 0.01):
                    out.append(("NKBA_TRIANGLE", k, f"{tri[k]:.2f} ft"))
            if tri["sum"] > 26:
                out.append(("NKBA_TRIANGLE", "sum", f"{tri['sum']}"))
        # landing areas beside the range (12 in one side, 15 in the other) and beside the fridge handle side (15 in)
        pcs = K["pieces"]
        for i, p in enumerate(pcs):
            if p["kind"] == "range":
                same = [q for q in pcs if q["wall"] == p["wall"]]
                j = same.index(p)
                left = same[j - 1]["w_in"] if j > 0 and same[j - 1]["kind"] in ("base", "corner_blind", "dishwasher") else 0
                right = same[j + 1]["w_in"] if j + 1 < len(same) and same[j + 1]["kind"] in ("base", "corner_blind", "dishwasher") else 0
                if j == 0 and p["wall"] == "right":
                    left = 99  # the corner counter
                if sorted([left, right])[0] < 12 or sorted([left, right])[1] < 15:
                    out.append(("NKBA_LANDING", "range", f"landing {left}/{right} in"))
        # the window over the sink: sink centred within 3 in
        return out

    def _check_overlaps(self) -> list:
        """Floor items in a room must not overlap each other, the door swings, or the stairs."""
        out = []
        by_room: dict = {}
        for p in self.placements():
            if p.get("layer") == "floor":
                by_room.setdefault(p["room"], []).append(p)
        for rid, ps in by_room.items():
            for i in range(len(ps)):
                for j in range(i + 1, len(ps)):
                    a, b = ps[i], ps[j]
                    if a.get("stack_ok") == b["k"] or b.get("stack_ok") == a["k"]:
                        continue
                    if a.get("grp") and a.get("grp") == b.get("grp"):
                        continue
                    if _overlap(a["rect"], b["rect"]) > 0.04:
                        out.append(("OVERLAP", rid, f"{a['k']} x {b['k']}"))
            for o in self.openings_in(rid):
                sw = self._door_swing(o) if o["room"] == rid else None
                if not sw:
                    continue
                for a in ps:
                    if _overlap(a["rect"], sw) > 0.04:
                        out.append(("DOOR_SWING", rid, f"{a['k']} in the swing of {o['id']}"))
            lv = self.rooms[rid]["level"]
            for s in self.stairs():
                if s["from"] == lv:
                    sr = self._stair_low_rect(s, 84.0)
                elif s["to"] == lv:
                    sr = (s["x"][0], s["opening_y"][0], s["x"][1], s["opening_y"][1])
                else:
                    continue
                for a in ps:
                    if _overlap(a["rect"], sr) > 0.01:
                        out.append(("STAIR", rid, f"{a['k']} on stair {s['id']}"))
        # NEC 110.26: 30 in wide (centred) x 36 in deep working space in front of the panel, kept clear by every floor item
        for pn in self.placements():
            if not str(pn.get("product", "")).startswith("elec_panel"):
                continue
            rx0, ry0, rx1, ry1 = self.clear(pn["room"])
            q = pn["rect"]
            cx, cy = (q[0] + q[2]) / 2, (q[1] + q[3]) / 2
            side = min((("left", q[0] - rx0), ("right", rx1 - q[2]), ("front", q[1] - ry0), ("back", ry1 - q[3])), key=lambda t: t[1])[0]
            dep, hw = 36 * IN, 15 * IN
            zone = {"left": (q[2], cy - hw, q[2] + dep, cy + hw), "right": (q[0] - dep, cy - hw, q[0], cy + hw),
                    "front": (cx - hw, q[3], cx + hw, q[3] + dep), "back": (cx - hw, q[1] - dep, cx + hw, q[1])}[side]
            for a in by_room.get(pn["room"], []):
                if _overlap(a["rect"], zone) > 0.01:
                    out.append(("NEC_110_26", pn["room"], f"{a['k']} in the panel working space"))
        return out

    # ------------------------------------------------------------------ end-to-end trace
    def trace(self) -> list[dict]:
        if "trace" in self._cache:
            return self._cache["trace"]
        out = []
        E = self.electrical()
        circuits = {c["id"]: c for c in E["circuits"]}
        for dev in E["devices"]:
            if dev["kind"] in ("switch",):
                continue
            c = circuits.get(dev.get("circuit"))
            path = [dev["id"]]
            ok = c is not None
            if ok:
                path += [c["id"], c["breaker"], "panel", "meter", "service"]
            if dev["kind"] == "light":
                sw = [s for s in E["devices"] if s["kind"] == "switch" and dev["id"] in s.get("controls", [])]
                ok = ok and bool(sw)
                if ok:
                    path.insert(1, "+".join(s["id"] for s in sw))
            out.append({"system": "electrical", "terminal": dev["id"], "ok": ok, "path": path,
                        "why": "" if ok else "no circuit or no switch"})
        P = self.plumbing()
        for fx in P["fixtures"]:
            sup_ok = all(any(r["fixture"] == fx["id"] and r["temp"] == t for r in P["supply"]) for t in fx["temps"])
            drn = next((r for r in P["drains"] if r["fixture"] == fx["id"]), None)
            vent_ok = bool(drn and drn["vent"])
            ok = sup_ok and (drn is not None or not fx["drains"]) and (vent_ok or not fx["drains"])
            path = [fx["id"]] + (["manifold", "prv", "meter", "water_main"] if sup_ok else []) + \
                   (["trap", drn["branch"], "stack", "building_drain", "sewer"] if drn else []) + \
                   ([drn["vent"], "roof"] if vent_ok else [])
            out.append({"system": "plumbing", "terminal": fx["id"], "ok": ok, "path": path,
                        "why": "" if ok else f"supply {sup_ok} drain {drn is not None} vent {vent_ok}"})
        for hb in P["hose_bibbs"]:
            out.append({"system": "plumbing", "terminal": hb["id"], "ok": True, "path": [hb["id"], "cold_trunk", "prv", "meter", "water_main"], "why": ""})
        for z in P["irrigation"]["zones"]:
            out.append({"system": "irrigation", "terminal": z["id"], "ok": z["gpm"] <= P["irrigation"]["zone_max_gpm"] + EPS,
                        "path": [z["id"], "zone_valve", "manifold", "pvb", "hose_bibb_tee", "cold_trunk", "water_main"],
                        "why": f"zone {z['gpm']} gpm over limit"})
        G = self.gas()
        for a in G["appliances"]:
            ok = a["valve"] and a["drip_leg"] and a["pipe_in"] > 0
            out.append({"system": "gas", "terminal": a["id"], "ok": ok, "path": [a["id"], "appliance_valve", "drip_leg", a["branch"], "main", "meter"],
                        "why": "" if ok else "missing valve / drip leg / size"})
        H = self.hvac()
        for r in H["registers"]:
            ok = r["branch_dia_in"] > 0
            out.append({"system": "hvac", "terminal": r["id"], "ok": ok, "path": [r["id"], f"boot", f"branch_{r['branch_dia_in']}in", "trunk", "supply_plenum", "coil", "furnace"], "why": ""})
        for rg in H["returns"]:
            out.append({"system": "hvac", "terminal": rg["id"], "ok": True, "path": [rg["id"], rg["path"], "return_plenum", "filter", "furnace"], "why": ""})
        self._cache["trace"] = out
        return out

    # ------------------------------------------------------------------ room map for the game (cells + portals)
    def cells(self) -> dict:
        """Inside/outside streaming map. Cells = rooms (plan rect ft, floor/ceiling z ft from the L1 floor). Portals =
        every door, window, cased opening, open edge and stair hole, as a rectangle joining two cells or a cell and
        'exterior'. Each cell lists its items (placements + MEP devices) so the game loads a room's contents as a unit."""
        cells, portals = [], []
        for rid, r in self.rooms.items():
            lv = r["level"]
            z0 = self.floor_z_in(lv) * IN
            if r.get("floor_drop_in"):
                z0 -= r["floor_drop_in"] * IN
            cells.append({"id": rid, "level": lv, "name": r["name"], "rect": list(self.rect(rid)), "floor_z": round(z0, 4),
                          "ceil_z": round(self.floor_z_in(lv) * IN + self.ceiling_in(lv) * IN, 4), "items": []})
        for o in self.openings:
            if o.get("into") == "closet":
                continue  # a reach-in closet is part of its room
            rid, sd = o["room"], o["side"]
            a, b, sill, head = self.opening_span(o)
            x0, y0, x1, y1 = self.rect(rid)
            if sd in ("front", "back"):
                yy = y0 if sd == "front" else y1
                p0, p1 = (x0 + a, yy), (x0 + b, yy)
                probe = ((x0 + o["at"]), yy + (-0.3 if sd == "front" else 0.3))
            else:
                xx = x0 if sd == "left" else x1
                p0, p1 = (xx, y0 + a), (xx, y0 + b)
                probe = (xx + (-0.3 if sd == "left" else 0.3), y0 + o["at"])
            lv = self.rooms[rid]["level"]
            other = self._room_at_strict(lv, *probe) or "exterior"
            kind = "window" if o["type"].startswith("window") else "open" if o["type"] == "cased_opening" else "door"
            fz = self.floor_z_in(lv) * IN
            portals.append({"id": o["id"], "kind": kind, "a": rid, "b": other, "p0": [round(v, 4) for v in p0], "p1": [round(v, 4) for v in p1],
                            "z0": round(fz + sill * IN, 4), "z1": round(fz + head * IN, 4)})
        for rid in self.rooms:
            x0, y0, x1, y1 = self.rect(rid)
            for sd in self.open_sides(rid):
                if sd != "back":
                    continue
                other = self._room_at_strict(self.rooms[rid]["level"], (x0 + x1) / 2, y1 + 0.3)
                fz = self.floor_z_in(self.rooms[rid]["level"]) * IN
                portals.append({"id": f"open-{rid}-{other}", "kind": "open", "a": rid, "b": other, "p0": [x0, y1], "p1": [x1, y1],
                                "z0": round(fz, 4), "z1": round(fz + self.ceiling_in(self.rooms[rid]["level"]) * IN, 4)})
        for st in self.stairs():
            lo = self._room_at(st["from"], sum(st["x"]) / 2, (st["y_bot"] + st["y_top"]) / 2)
            hi = self._room_at(st["to"], sum(st["x"]) / 2, (st["opening_y"][0] + st["opening_y"][1]) / 2)
            z = self.floor_z_in(st["to"]) * IN
            portals.append({"id": st["id"], "kind": "stair", "a": lo, "b": hi, "rect": [st["x"][0], st["opening_y"][0], st["x"][1], st["opening_y"][1]],
                            "z0": round(z, 4), "z1": round(z, 4)})
        by = {c["id"]: c for c in cells}
        for p in self.placements():
            c = by.get(p["room"])
            if c is None or p["layer"] in ("group", "none"):
                continue
            item = {"k": p["k"], "product": p["product"], "x": p["x"], "y": p["y"], "z": round(c["floor_z"] + p["z_in"] * IN, 4), "rot": p["rot"],
                    "size_in": [p["w_in"], p["d_in"], p["h_in"]], "layer": p["layer"]}
            (c["items"] if p["layer"] != "exterior" else c.setdefault("outside", [])).append(item)
        for d in self.electrical()["devices"]:
            c = by.get(d["room"])
            if c and d.get("product"):
                c["items"].append({"k": d["id"], "product": d["product"], "x": d["x"], "y": d["y"], "z": round(c["floor_z"] + d["z_in"] * IN, 4), "rot": 0, "layer": "mep"})
        yard = [{"product": y["product"], "lot": list(y["lot"])} for y in self.yard_points()]
        return {"house": self.d["id"], "units": "ft", "frame": "plan x across the front, y back from the front wall, z up from the L1 floor",
                "lot_ft": self.d["lot_ft"], "house_origin_on_lot_ft": self.d["house_origin_on_lot_ft"], "footprint": list(self.footprint()),
                "garage": [list(g) for g in self.garage_rects()], "cells": cells, "portals": portals, "yard": yard}

    def _room_at_strict(self, lv: str, x: float, y: float) -> str | None:
        for rid, r in self.rooms.items():
            if r["level"] != lv and not (r.get("outbuilding") and lv == "L1"):
                continue
            x0, y0, x1, y1 = self.rect(rid)
            if x0 + EPS < x < x1 - EPS and y0 + EPS < y < y1 - EPS:
                return rid
        return None

    # ------------------------------------------------------------------ fit loop (placement_rules.fit_loop)
    def _reset(self):
        self._cache = {k: v for k, v in self._cache.items() if k == "manifest"}

    def _snapshot(self) -> str:
        return json.dumps({"rooms": [r["rect"] for r in self.d["rooms"]], "at": [o["at"] for o in self.openings]})

    def _restore(self, snap: str):
        s = json.loads(snap)
        for r, rect in zip(self.d["rooms"], s["rooms"]):
            r["rect"] = rect
        for o, at in zip(self.openings, s["at"]):
            o["at"] = at
        self._reset()

    def _edge(self, rid: str, side: str) -> tuple[str, float, float, float]:
        x0, y0, x1, y1 = self.rect(rid)
        return {"front": ("y", y0, x0, x1), "back": ("y", y1, x0, x1), "left": ("x", x0, y0, y1), "right": ("x", x1, y0, y1)}[side]

    def move_edge(self, rid: str, side: str, grow_ft: float) -> bool:
        """Move a room side outward by grow_ft (negative = inward). The whole straight wall it lies on moves with it:
        every same-level room edge on that line that overlaps the run (transitively) shifts too, so walls stay straight
        and neighbours give up the space. Exterior walls, garage walls and walls a stair crosses never move here."""
        lv = self.rooms[rid]["level"]
        if self.is_exterior(rid, side) or self.rooms[rid].get("outbuilding"):
            return False
        axis, line, a, b = self._edge(rid, side)
        sgn = 1 if side in ("back", "right") else -1
        dc = sgn * grow_ft
        group = {(rid, side)}
        lo, hi = a, b
        changed = True
        while changed:
            changed = False
            for oid, r in self.rooms.items():
                if r["level"] != lv:
                    continue
                for sd in SIDES:
                    if (oid, sd) in group:
                        continue
                    ax, ln, p, q = self._edge(oid, sd)
                    if ax == axis and abs(ln - line) < EPS and p < hi - EPS and q > lo + EPS:
                        if r.get("outbuilding") or self.is_exterior(oid, sd):
                            return False
                        group.add((oid, sd))
                        lo, hi = min(lo, p), max(hi, q)
                        changed = True
        for st in self.d["stairs"]:
            if lv in (st["from"], st["to"]):
                sx0, sx1 = st["x"]
                if axis == "x" and sx0 - EPS < line + dc < sx1 + EPS:
                    return False
        for oid, sd in group:
            r = self.rooms[oid]
            x, y, w, d = r["rect"]
            if sd == "left":
                r["rect"] = [x + dc, y, w - dc, d]
                shift_sides = ("front", "back")
            elif sd == "right":
                r["rect"] = [x, y, w + dc, d]
                shift_sides = ()
            elif sd == "front":
                r["rect"] = [x, y + dc, w, d - dc]
                shift_sides = ("left", "right")
            else:
                r["rect"] = [x, y, w, d + dc]
                shift_sides = ()
            if r["rect"][2] < 3 or r["rect"][3] < 3:
                return False
            for o in self.openings:
                if o["room"] == oid and o["side"] in shift_sides:
                    o["at"] = round(o["at"] - dc, 4)  # keep the opening where it is in the world
        self._reset()
        return True

    def _issue_rooms(self, iss: list) -> list[str]:
        out = []
        oid_room = {o["id"]: o["room"] for o in self.openings}
        for _, where, _ in iss:
            rid = where.split(".")[0]
            rid = rid if rid in self.rooms else oid_room.get(where)
            if rid and rid not in out:
                out.append(rid)
        return out

    def fit(self, max_steps: int = 30) -> dict:
        """placement_rules.fit_loop: while issues remain, try moving each wall of each room named in an issue by
        0.5-2 ft; keep the move that removes the most issues without adding any new one; repeat. Returns the moves made
        and whatever is left (left-overs go to the user - footprint growth and product swaps are their call)."""
        log = []
        base = self.issues()
        for _ in range(max_steps):
            if not base:
                break
            keys = {(r, w) for r, w, _ in base}
            best = None
            for rid in self._issue_rooms(base):
                for side in SIDES:
                    for k in (1, 2, 3, 4):
                        for grow in (k * 0.5, -k * 0.5):
                            snap = self._snapshot()
                            if self.move_edge(rid, side, grow):
                                iss = self.issues()
                                new = {(r, w) for r, w, _ in iss} - keys
                                if not new and len(iss) < len(base) and (best is None or (len(iss), abs(grow)) < (best[0], abs(best[3]))):
                                    best = (len(iss), rid, side, grow, iss)
                            self._restore(snap)
            if best is None:
                break
            _, rid, side, grow, iss = best
            self.move_edge(rid, side, grow)
            log.append({"room": rid, "side": side, "grow_ft": grow, "issues_left": len(iss)})
            base = self.issues()
        return {"ok": not base, "moves": log, "remaining": base}

    # ------------------------------------------------------------------ takeoff
    def takeoff(self) -> dict:
        """Every product the showcase needs -> count; split into catalog (exists) and to_build."""
        cnt: dict = {}

        def add(pid, n=1):
            if pid:
                cnt[pid] = cnt.get(pid, 0) + n

        for p in self.placements():
            add(p["product"], 1)
        for pc in self.kitchen()["pieces"]:
            add(pc["product"])
        for o in self.openings:
            add(self.opening_product(o))
        for s in self.stairs():
            add(f"stair_straight_{s['risers']}r_{int(s['width_in'])}w")
        E, P, G, H = self.electrical(), self.plumbing(), self.gas(), self.hvac()
        for sys_ in (E, P, G, H):
            for pid, n in sys_["hardware"].items():
                add(pid, n)
        man = self.manifest()
        have = {k: v for k, v in cnt.items() if k in man}
        build = {k: v for k, v in cnt.items() if k not in man}
        return {"all": dict(sorted(cnt.items())), "catalog": dict(sorted(have.items())), "to_build": dict(sorted(build.items()))}

    def opening_product(self, o: dict) -> str:
        t = o["type"]
        if t == "cased_opening":
            return f"res_cased_opening_{int(o['width_ft'] * 12)}"
        return f"res_{t}_{o['size'].lower()}"


# ====================================================================== helpers
def _overlap(a: tuple, b: tuple) -> float:
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    return w * h if w > 0 and h > 0 else 0.0


def _seg_dist(p, a, b) -> float:
    ax, ay = a
    bx, by = b
    px, py = p
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.dist(p, (ax + t * dx, ay + t * dy))


# ====================================================================== placement solver
class _Placer:
    """Anchor rules -> positions. Items face into the room; w runs along the wall, d into the room."""

    def __init__(self, house: House, rid: str):
        self.h = house
        self.rid = rid
        self.cl = house.clear(rid)
        self.lv = house.rooms[rid]["level"]
        self.placed: dict = {}

    def _item(self, it: dict, cx: float, cy: float, rot: int, z_in: float, layer: str, wall: str | None = None, **kw) -> dict:
        w, d, h, src = self.h.dims_in(it["p"])
        if "w_in" in kw:
            w = kw.pop("w_in")
        if "d_in_" in kw:
            d = kw.pop("d_in_")
        hw, hd = (w, d) if rot in (0, 180) else (d, w)
        rect = (cx - hw * IN / 2, cy - hd * IN / 2, cx + hw * IN / 2, cy + hd * IN / 2)
        p = {"k": it["k"], "product": it["p"], "room": self.rid, "level": self.lv, "x": round(cx, 4), "y": round(cy, 4),
             "z_in": round(z_in, 3), "rot": rot, "w_in": w, "d_in": d, "h_in": h, "dims": src, "rect": rect,
             "layer": layer, "wall": wall, "issues": []}
        p["seat_d"] = self.h.home["items"].get(it["p"], {}).get("seat_d_in", d)
        p.update(kw)
        if src == "unknown" and layer != "group":
            p["issues"].append(("SIZE", f"{self.rid}.{it['k']}", f"no size for {it['p']}"))
        cx0, cy0, cx1, cy1 = self.cl
        if layer in ("floor", "rug") and not it.get("outside"):
            if rect[0] < cx0 - 0.02 or rect[1] < cy0 - 0.02 or rect[2] > cx1 + 0.02 or rect[3] > cy1 + 0.02:
                p["issues"].append(("FIT", f"{self.rid}.{it['k']}", f"outside the room {tuple(round(v, 2) for v in rect)}"))
        return p

    def _wall_pos(self, side: str, along_ft: float, d_in: float, gap_in: float) -> tuple[float, float]:
        cx0, cy0, cx1, cy1 = self.cl
        off = (gap_in + d_in / 2) * IN
        return {"front": (cx0 + along_ft, cy0 + off), "back": (cx0 + along_ft, cy1 - off),
                "left": (cx0 + off, cy0 + along_ft), "right": (cx1 - off, cy0 + along_ft)}[side]

    def _blocked(self, side: str, a: float, b: float, h_top: float, z0: float = 0.0) -> list:
        """Openings on this side that a span [a, b] (ft from the clear start) between z0..h_top would cover."""
        hits = []
        rx0, ry0, *_ = self.h.rect(self.rid)
        cx0, cy0, *_ = self.cl
        shift = (cx0 - rx0) if side in ("front", "back") else (cy0 - ry0)
        for o in self.h.openings_in(self.rid, side):
            oa, ob, sill, head = self.h.opening_span(o)
            oa -= shift + 4 * IN
            ob -= shift - 4 * IN  # include casing
            if a < ob and b > oa and z0 < head and h_top > sill:
                hits.append(o["id"])
        return hits

    def run(self, items: list[dict]) -> list[dict]:
        out = []
        for it in items:
            try:
                ps = self.place(it)
            except Exception as e:  # report, never crash the whole house
                ps = [{"k": it["k"], "product": it["p"], "room": self.rid, "level": self.lv, "x": 0, "y": 0, "z_in": 0,
                       "rot": 0, "w_in": 0, "d_in": 0, "h_in": 0, "rect": (0, 0, 0, 0), "layer": "none",
                       "issues": [("ANCHOR", f"{self.rid}.{it['k']}", f"{type(e).__name__}: {e}")]}]
            for p in ps:
                self.placed.setdefault(it["k"], p)
                self.placed.setdefault(p["k"], p)
            out.extend(ps)
        return out

    def place(self, it: dict) -> list[dict]:
        h = self.h
        cx0, cy0, cx1, cy1 = self.cl
        w, d, ht, _ = h.dims_in(it["p"])
        layer = "rug" if it.get("floor") else "floor"
        if "in" in it:
            return [self._in_cabinets(it)]
        if "wall" in it and "h_in" in it:  # wall-hung at a centre height
            side = it["wall"]
            along = it["at"] * h.side_len(self.rid, side)
            x, y = self._wall_pos(side, along, d, 0)
            return [self._item(it, x, y, ROT[side], it["h_in"] - ht / 2, "wall", side)]
        if "wall" in it:
            side = it["wall"]
            L = h.side_len(self.rid, side)
            if it.get("rule") == "toilet_clearance":
                return [self._toilet(it, side)]
            along = it["at"] * L
            z = 36.0 if it.get("hang") else 0.0
            top = z + ht
            lay = "wall" if it.get("hang") or it.get("lean") else layer
            if lay == "wall" and d > w:
                w, d = d, w
                it = dict(it, _swap=True)
            along = self._slide(side, along, w, top, z, L, avoid_windows=it.get("avoid") == "windows" or lay == "floor")
            x, y = self._wall_pos(side, along, d, it.get("gap_in", 0))
            if it.get("_swap"):
                return [self._item(it, x, y, ROT[side], z, lay, side, w_in=w, d_in_=d)]
            return [self._item(it, x, y, ROT[side], z, lay, side)]
        if it.get("rule") == "nkba_l_shape":
            return [self._item(it, (cx0 + cx1) / 2, (cy0 + cy1) / 2, 0, 0.0, "group", w_in=0)]
        if "walls" in it:
            out = []
            swings = [sw for sw in (self.h._door_swing(o) for o in self.h.openings_in(self.rid) if o["room"] == self.rid) if sw]
            for side in it["walls"]:
                L = h.side_len(self.rid, side)
                usable = self._usable_runs(side, ht)
                if not usable:
                    continue
                a, b = max(usable, key=lambda ab: ab[1] - ab[0])
                for sw in swings:
                    p0 = self._wall_pos(side, a, d, 0)
                    p1 = self._wall_pos(side, b, d, 0)
                    band = (min(p0[0], p1[0]) - d * IN / 2, min(p0[1], p1[1]) - d * IN / 2, max(p0[0], p1[0]) + d * IN / 2, max(p0[1], p1[1]) + d * IN / 2)
                    if _overlap(band, sw) <= 0:
                        continue
                    cx0_, cy0_, *_ = self.cl
                    lo, hi = ((sw[0] - cx0_, sw[2] - cx0_) if side in ("front", "back") else (sw[1] - cy0_, sw[3] - cy0_))
                    if lo - a > b - hi:
                        b = min(b, lo)
                    else:
                        a = max(a, hi)
                # corner butt joint: a later wall's unit stops at the face of the unit already on the adjoining wall
                for prev in out:
                    for _ in range(2):
                        p0 = self._wall_pos(side, a, d, 0)
                        p1 = self._wall_pos(side, b, d, 0)
                        if side in ("front", "back"):
                            band = (min(p0[0], p1[0]), p0[1] - d * IN / 2, max(p0[0], p1[0]), p0[1] + d * IN / 2)
                        else:
                            band = (p0[0] - d * IN / 2, min(p0[1], p1[1]), p0[0] + d * IN / 2, max(p0[1], p1[1]))
                        if _overlap(band, prev["rect"]) <= 0.01:
                            break
                        pa, pb = self._wall_pos(side, a, d, 0), self._wall_pos(side, b, d, 0)
                        pc = ((prev["rect"][0] + prev["rect"][2]) / 2, (prev["rect"][1] + prev["rect"][3]) / 2)
                        if math.dist(pa, pc) < math.dist(pb, pc):
                            a += d * IN + 1 / 12
                        else:
                            b -= d * IN + 1 / 12
                if b - a < 1.0:
                    continue
                ww = (b - a) * 12
                x, y = self._wall_pos(side, (a + b) / 2, d, 0)
                z = it.get("h_in", 0.0)
                out.append(self._item(dict(it, k=f"{it['k']}_{side}"), x, y, ROT[side], z, "wall" if z else "floor", side, w_in=ww, grp=it["k"]))
            return out
        if "beside" in it:
            ref = self.placed[it["beside"]]
            gap = it.get("gap_in", 2) * IN
            sgn = -1 if it.get("side", "right") == "left" else 1
            side = ref["wall"] or "back"
            if it.get("rule") == "tp_holder":
                along_dir = (1, 0) if side in ("front", "back") else (0, 1)
                off = (ref["w_in"] / 2 + 8) * IN
                x, y = ref["x"] + along_dir[0] * off, ref["y"] + along_dir[1] * off
                if side in ("front", "back"):
                    y = self._wall_pos(side, 0, 4, 0)[1]
                else:
                    x = self._wall_pos(side, 0, 4, 0)[0]
                return [self._item(it, x, y, ROT[side], self.h.rules["aff_in"]["tp_holder"], "wall", side)]
            fx, fy = _facing_vec(ref["rot"])
            along_dir = (abs(fy), abs(fx))
            off = (ref["w_in"] / 2 + w / 2) * IN + gap
            z = 36.0 if it.get("hang") else 0.0
            for sg in (sgn, -sgn):
                x = ref["x"] + sg * along_dir[0] * off
                y = ref["y"] + sg * along_dir[1] * off
                if ref["wall"]:  # keep the item's back on the same wall as the ref
                    if side in ("front", "back"):
                        y = self._wall_pos(side, 0, d, it.get("wall_gap_in", 1))[1]
                    else:
                        x = self._wall_pos(side, 0, d, it.get("wall_gap_in", 1))[0]
                hw_, hd_ = (w, d) if ref["rot"] in (0, 180) else (d, w)
                if cx0 <= x - hw_ * IN / 2 + 0.02 and x + hw_ * IN / 2 <= cx1 + 0.02 and cy0 <= y - hd_ * IN / 2 + 0.02 and y + hd_ * IN / 2 <= cy1 + 0.02:
                    break
            p = self._item(it, x, y, ref["rot"], z, "wall" if it.get("hang") else "floor", ref["wall"])
            if it.get("rule") == "nightstand_height":
                bed = self.h.home["items"].get(ref["product"], {})
                if bed.get("top_h") and abs(ht - bed["top_h"]) > 2.01:
                    p["issues"].append(("DECOR", f"{self.rid}.{it['k']}", f"nightstand {ht} in vs mattress top {bed['top_h']} in"))
            return [p]
        if "on" in it:
            ref = self.placed[it["on"]]
            if ref.get("layer") == "group" and ref.get("product") == "kitchen_run":
                # "on the cabinets" = on the counter of the widest plain base cabinet, not on the layout group's centre
                K = self.h.kitchen()
                base = max((q for q in K["pieces"] if q["kind"] in ("base", "corner_base") and q.get("center")), key=lambda q: q["w_in"], default=None)
                if base:
                    rot = {"front": 0, "right": 90, "back": 180, "left": 270}.get(base.get("wall"), 0)
                    bx, by = base["center"]
                    half = w / 2 * IN + 1 / 12                 # slide along the continuous counter so the item stays clear of the end wall
                    if base.get("wall") in ("front", "back"):
                        bx = min(max(bx, cx0 + half), cx1 - half)
                    else:
                        by = min(max(by, cy0 + half), cy1 - half)
                    return [self._item(it, bx, by, rot, 36.0, "on", base.get("wall"), on="counter")]
            n = it.get("count", 1)
            out = []
            for i in range(n if n <= 2 else 1):
                dx = 0 if n == 1 else (i - 0.5) * ref["w_in"] * 0.5 * IN
                x = ref["x"] + (dx if ref["rot"] in (0, 180) else 0)
                y = ref["y"] + (0 if ref["rot"] in (0, 180) else dx)
                p = self._item(dict(it, k=it["k"] if n <= 2 and i == 0 else f"{it['k']}_{i}"), x, y, ref["rot"], ref["z_in"] + ref["h_in"], "on", ref.get("wall"), on=ref["k"])
                if n > 2:
                    p["count"] = n
                out.append(p)
            if it.get("rule") == "tv_distance":
                out[0]["issues"] += self._tv_check(out[0])
            return out
        if "above" in it:
            ref = self.placed[it["above"]]
            side = ref["wall"] or "back"
            z = ref["z_in"] + ref["h_in"] + it.get("gap_in", 8)
            if it["k"] == "hood":
                z = ref["z_in"] + ref["h_in"] + it.get("gap_in", 30)
            x, y = ref["x"], ref["y"]
            if side in ("front", "back"):
                y = self._wall_pos(side, 0, d, 0)[1]
            else:
                x = self._wall_pos(side, 0, d, 0)[0]
            p = self._item(it, x, y, ref["rot"], z, "wall", side)
            if it["p"].startswith("decor_painting") or it["p"].startswith("decor_mirror"):
                if w > ref["w_in"] * 1.0 + 0.01:
                    p["issues"].append(("DECOR", f"{self.rid}.{it['k']}", f"art {w:.0f} in wider than {ref['k']} {ref['w_in']:.0f} in"))
            return [p]
        if "under" in it:
            ref = self.placed[it["under"]]
            if it.get("k") == "disposer":
                return [self._item(it, ref["x"], ref["y"], ref["rot"], ref["z_in"] - ht, "in", ref.get("wall"))]
            rot = ref["rot"]
            x, y = ref["x"], ref["y"]
            if it.get("from_foot"):
                # rug starts margin_in below the headboard and runs past the foot
                ux, uy = INWARD[ref["wall"]]
                head = (ref["x"] - ux * ref["d_in"] / 2 * IN, ref["y"] - uy * ref["d_in"] / 2 * IN)
                rd = d if rot in (0, 180) else w
                rd = max(w, d)
                c = it.get("margin_in", 18) * IN + rd * IN / 2
                x, y = head[0] + ux * c, head[1] + uy * c
                # long side of the rug runs across the bed
                rot2 = rot
                ww, dd = max(w, d), min(w, d)
                p = self._item(it, x, y, rot2, 0.0, "rug", None, w_in=ww)
                p["d_in"] = dd
                hw, hd = (ww, dd) if rot2 in (0, 180) else (dd, ww)
                p["rect"] = (x - hw * IN / 2, y - hd * IN / 2, x + hw * IN / 2, y + hd * IN / 2)
                return [p]
            p = self._item(it, x, y, rot if ref["w_in"] >= ref["d_in"] else (rot + 90) % 360, 0.0, "rug")
            m = it.get("margin_in", 24)
            need_w, need_d = ref["w_in"] + 2 * m, ref["d_in"] + 2 * m
            rw, rd = max(w, d), min(w, d)
            if rw + 0.01 < max(need_w, need_d) or rd + 0.01 < min(need_w, need_d):
                p["issues"].append(("DECOR_RUG", f"{self.rid}.{it['k']}", f"rug {rw:.0f}x{rd:.0f} under {ref['k']} needs {max(need_w, need_d):.0f}x{min(need_w, need_d):.0f}"))
            return [p]
        if "front_of" in it:
            ref = self.placed[it["front_of"]]
            ux, uy = _facing_vec(ref["rot"])
            dist = it.get("dist_in", 18)
            lay = "rug" if it.get("floor") else "floor"
            kw = {}
            if lay == "rug" and ref["rot"] in (0, 180) and d > w or lay == "rug" and ref["rot"] in (90, 270) and w > d:
                w, d = d, w  # long side of the rug runs along the seat
                kw = {"w_in": w, "d_in_": d}
            front = ref["seat_d"] - ref["d_in"] / 2
            c = (front + dist + d / 2) * IN
            x, y = ref["x"] + ux * c, ref["y"] + uy * c
            z = it.get("h_in", 0) if it["k"] == "rod" else 0.0
            if it["k"] == "rod":
                lay = "wall"
            crook = ref["seat_d"] < ref["d_in"] - 0.01  # inside an L sectional's crook
            return [self._item(it, x, y, ref["rot"], z, lay, None, stack_ok=ref["k"] if crook else None, **kw)]
        if "facing" in it:
            ref = self.placed[it["facing"]]
            ux, uy = _facing_vec(ref["rot"])
            seat_d = self.h.home["items"].get(it["p"], {}).get("seat_d_in", d)
            c = (ref["d_in"] / 2 + it.get("dist_in", 96) + seat_d - d / 2) * IN
            off = it.get("offset_in", 0) * IN
            px, py = -uy, ux
            x = ref["x"] + ux * c + px * off
            y = ref["y"] + uy * c + py * off
            return [self._item(it, x, y, (ref["rot"] + 180) % 360, 0.0, "floor")]
        if "corner" in it:
            fb, lr = it["corner"].split("_")
            g = it.get("gap_in", 1) * IN
            x = cx0 + g + w * IN / 2 if lr == "left" else cx1 - g - w * IN / 2
            y = cy0 + g + d * IN / 2 if fb == "front" else cy1 - g - d * IN / 2
            rot = ROT["front"] if fb == "front" else ROT["back"]
            return [self._item(it, x, y, rot, 0.0, layer, fb)]
        if it.get("center") or it.get("zone"):
            x, y = (cx0 + cx1) / 2, (cy0 + cy1) / 2
            if it.get("zone") == "back_half":
                y = (cy0 + cy1) / 2 + (cy1 - cy0) / 4
            if it["p"].startswith("veh_"):
                # a car parks nose-in, centred on the overhead door (front wall), rear bumper 18 in inside the closed door:
                # the back of the bay stays free for the workbench and the walkway between the service and house doors
                x = cx0 + (cx1 - cx0) / 2
                L = max(w, d) * IN
                y = min(cy0 + self.h.rules["clearance"]["garage_door_to_bumper_in"] * IN + L / 2, y)
                return [self._item(it, x, y, 180, 0.0, "vehicle")]
            room_long_x = (cx1 - cx0) >= (cy1 - cy0)
            item_long_w = w >= d
            rot = 0 if room_long_x == item_long_w else 90
            return [self._item(it, x, y, rot, 0.0, layer)]
        if "windows" in it:
            out = []
            for o in self.h.openings_in(self.rid, kinds=("window", "door_patio")):
                a, b, sill, head = self.h.opening_span(o)
                rx0, ry0, *_ = self.h.rect(self.rid)
                side = o["side"]
                mid = (a + b) / 2
                c_along = (rx0 + mid - cx0) if side in ("front", "back") else (ry0 + mid - cy0)
                x, y = self._wall_pos(side, c_along, 4, 0)
                width = (b - a) * 12 + 2 * self.h.rules["decor"]["curtain"]["rod_past_frame_each_side_in"] if "curtain" in self.h.rules.get("decor", {}) else (b - a) * 12 + 20
                out.append(self._item(dict(it, k=f"{it['k']}_{o['id']}"), x, y, ROT[side], 0.0, "wall", side, w_in=width, window=o["id"]))
            return out
        if "ceiling" in it:
            ceil = self.h.ceiling_in(self.lv)
            x, y = (cx0 + cx1) / 2, (cy0 + cy1) / 2
            if it["ceiling"] == "near_door":
                doors = [o for o in self.h.openings_in(self.rid) if o["type"].startswith("door") and o.get("into") != "closet"]
                if doors:
                    o = doors[0]
                    a, b, *_ = self.h.opening_span(o)
                    rx0, ry0, *_ = self.h.rect(self.rid)
                    s = o["side"]
                    mid = (a + b) / 2
                    px, py = (rx0 + mid, {"front": cy0, "back": cy1}[s]) if s in ("front", "back") else ({"left": cx0, "right": cx1}[s], ry0 + mid)
                    ux, uy = INWARD[s]
                    x, y = px + ux * 3.0, py + uy * 3.0
            return [self._item(it, x, y, 0, ceil - ht, "ceiling")]
        if "ceiling_over" in it:
            ref = self.placed[it["ceiling_over"]] if it["ceiling_over"] in self.placed else None
            if ref is None and it["ceiling_over"] == "island":
                K = self.h.kitchen()
                if not K["island"]:
                    return []                                  # no island, no pendants (the recessed grid lights the kitchen)
                ix0, iy0, ix1, iy1 = K["island"]
                ref = {"x": (ix0 + ix1) / 2, "y": (iy0 + iy1) / 2, "w_in": (ix1 - ix0) * 12, "rot": 0, "z_in": 0, "h_in": 36}
            n = it.get("count", 1)
            z = ref["z_in"] + ref["h_in"] + it.get("drop_to_in", 32)
            out = []
            for i in range(n):
                f = 0 if n == 1 else (i - (n - 1) / 2) * (ref["w_in"] / n) * IN
                x = ref["x"] + (f if ref["rot"] in (0, 180) else 0)
                y = ref["y"] + (0 if ref["rot"] in (0, 180) else f)
                out.append(self._item(dict(it, k=it["k"] if n == 1 else f"{it['k']}_{i}"), x, y, 0, z, "ceiling", drop_in=self.h.ceiling_in(self.lv) - z - ht))
            return out
        if "around" in it:
            ref = self.placed[it["around"]]
            n = it.get("count", 4)
            out = []
            long_ = max(ref["w_in"], ref["d_in"])
            per_side = (n - 2) // 2
            ux, uy = (1, 0) if ref["rot"] in (0, 180) else (0, 1)  # along the long side
            px, py = -uy, ux
            for i in range(per_side):
                t = (i - (per_side - 1) / 2) * (long_ / per_side) * IN
                for sgn in (-1, 1):
                    c = (min(ref["w_in"], ref["d_in"]) / 2 + 4) * IN
                    x = ref["x"] + ux * t + px * c * sgn
                    y = ref["y"] + uy * t + py * c * sgn
                    rot = (ref["rot"] + (180 if sgn > 0 else 0)) % 360
                    out.append(self._item(dict(it, k=f"{it['k']}_{len(out)}"), x, y, rot, 0.0, "floor", None, stack_ok=it["around"]))
            for sgn in (-1, 1):
                c = (long_ / 2 + 4) * IN
                x, y = ref["x"] + ux * c * sgn, ref["y"] + uy * c * sgn
                out.append(self._item(dict(it, k=f"{it['k']}_{len(out)}"), x, y, (ref["rot"] + 90) % 360, 0.0, "floor", None, stack_ok=it["around"]))
            # chair pull-out: 36 in from the table edge to the nearest wall or obstacle
            clr = self.h.rules["clearance"]["dining_chair_pullout"] * IN
            r = ref["rect"]
            gaps = (r[0] - cx0, r[1] - cy0, cx1 - r[2], cy1 - r[3])
            if min(gaps) < clr - EPS:
                out[0]["issues"].append(("CLEARANCE", f"{self.rid}.{it['k']}", f"chair pull-out {min(gaps) * 12:.1f} in < 36"))
            return out
        if "along" in it:
            K = self.h.kitchen()
            if not K["island"]:
                return []
            ix0, iy0, ix1, iy1 = K["island"]
            n = min(it.get("count", K["stools"]), K["stools"])
            if n <= 0:
                return []                                      # the island lost its seating to the NKBA 44 in walkway
            pitch = it.get("pitch_in", 24) * IN
            out = []
            for i in range(n):
                x = (ix0 + ix1) / 2 + (i - (n - 1) / 2) * pitch
                y = iy0 - (d / 2 - 6) * IN  # 6 in under the 12 in overhang
                out.append(self._item(dict(it, k=f"{it['k']}_{i}"), x, y, 0, 0.0, "floor", None, stack_ok="island"))
            if n * it.get("pitch_in", 24) > (ix1 - ix0) * 12 + 0.01:
                out[0]["issues"].append(("NKBA_SEATING", f"{self.rid}.{it['k']}", f"{n} seats x {it.get('pitch_in', 24)} in > island {(ix1 - ix0) * 12:.0f} in"))
            return out
        if it.get("rule") in ("nkba_l_shape",):
            return [self._item(it, (cx0 + cx1) / 2, (cy0 + cy1) / 2, 0, 0.0, "group", w_in=0)]
        if it.get("rule") == "nkba_island":
            K = self.h.kitchen()
            if not K["island"]:
                return []
            ix0, iy0, ix1, iy1 = K["island"]
            p = self._item(it, (ix0 + ix1) / 2, (iy0 + iy1) / 2, 0, 0.0, "floor")
            return [p]
        if it.get("rule") == "service_clearance_30in":
            # furnace: centre of the mechanical room's back half, 30 in clear in front
            x, y = (cx0 + cx1) / 2 - 2.0, cy0 + (cy1 - cy0) * 0.35
            return [self._item(it, x, y, 0, 0.0, "floor", None)]
        if "inside_of" in it:
            o = next(o for o in self.h.openings if o["id"] == it["inside_of"])
            a, b, *_ = self.h.opening_span(o)
            rx0, ry0, *_ = self.h.rect(self.rid)
            s = o["side"]
            mid = (a + b) / 2
            x, y = (rx0 + mid, cy0 + d * IN / 2 + 3.2) if s == "front" else (rx0 + mid, cy1 - d * IN / 2)
            return [self._item(it, x, y, ROT[s], 0.0, "rug")]
        if "outlet" in it:
            ref = self.placed[it["outlet"].split(":")[1]]
            x, y = ref["x"], ref["y"]
            return [self._item(it, x, y, ref["rot"], 16.0, "wall", ref.get("wall"))]
        if "outside" in it:
            rx0, ry0, rx1, ry1 = self.h.rect(self.rid)
            n = it.get("count", 1)
            out = []
            for i in range(n):
                x = rx0 + 2 + i * (w * IN + 0.5)
                y = ry1 + d * IN / 2 + 0.5
                out.append(self._item(dict(it, k=f"{it['k']}_{i}"), x, y, 180, 0.0, "exterior"))
            return out
        raise ValueError(f"no anchor rule in {it}")

    def _slide(self, side, along, w_in, top, z0, L, avoid_windows=True) -> float:
        """Nearest position to `along` where the item covers no door (any height) and no window below its top."""
        half = w_in * IN / 2
        best = None
        for k in range(0, 400):
            for sgn in ((0,) if k == 0 else (1, -1)):
                c = along + sgn * k * 0.125
                if c - half < -EPS or c + half > L + EPS:
                    continue
                hits = self._blocked(side, c - half, c + half, top if avoid_windows else 1e9, z0)
                if not hits:
                    return c
                if best is None:
                    best = c
            if best is not None and k > 0 and False:
                break
        return min(max(along, half), L - half)

    def _usable_runs(self, side, top) -> list:
        L = self.h.side_len(self.rid, side)
        cuts = [(0.0, 0.0)]
        rx0, ry0, *_ = self.h.rect(self.rid)
        cx0, cy0, *_ = self.cl
        shift = (cx0 - rx0) if side in ("front", "back") else (cy0 - ry0)
        for o in self.h.openings_in(self.rid, side):
            a, b, sill, head = self.h.opening_span(o)
            if sill < top:
                cuts.append((a - shift - 4 * IN, b - shift + 4 * IN))
        cuts.append((L, L))
        cuts.sort()
        runs = []
        for (a0, b0), (a1, b1) in zip(cuts, cuts[1:]):
            if a1 - b0 > 1.0:
                runs.append((max(0, b0), min(L, a1)))
        return runs

    def _toilet(self, it, side) -> dict:
        """Toilet: centre >= 15 in from each side wall, >= 21 in clear in front (IPC 405.3.1)."""
        L = self.h.side_len(self.rid, side)
        w, d, ht, _ = self.h.dims_in(it["p"])
        along = it.get("at", 0.5) * L
        along = self._slide(side, along, max(w, 30), ht, 0, L)
        x, y = self._wall_pos(side, along, d, 0)
        p = self._item(it, x, y, ROT[side], 0.0, "floor", side)
        F = self.h.mep["fixtures_rules"]
        if along * 12 < F["toilet_center_to_side_in"] - 0.01 or (L - along) * 12 < F["toilet_center_to_side_in"] - 0.01:
            p["issues"].append(("IPC405", f"{self.rid}.{it['k']}", f"toilet centre {along * 12:.1f} in / {(L - along) * 12:.1f} in from side walls"))
        depth_room = (self.h.side_len(self.rid, "left") if side in ("front", "back") else self.h.side_len(self.rid, "front")) * 12
        if depth_room - d < F["toilet_front_clear_in"] - 0.01:
            p["issues"].append(("IPC405", f"{self.rid}.{it['k']}", f"{depth_room - d:.1f} in in front of the toilet"))
        return p

    def _in_cabinets(self, it) -> dict:
        ref = self.placed.get(it["in"])
        if it["in"] == "cabinets" or (ref and ref.get("layer") == "group"):
            K = self.h.kitchen()
            slot = it.get("slot")
            if slot:
                pc = next(p for p in K["pieces"] if p["kind"] in (slot, slot.replace("_base", "") + "_base") or p["kind"] == slot)
                x, y = pc["center"]
                side = pc["wall"]
                w, d, ht, _ = self.h.dims_in(it["p"])
                z = 36.0 - ht if it["p"].startswith("plumb_sink") else 0.0
                lay = "in" if it["p"].startswith("plumb_") else "appliance"
                return self._item(it, x, y, ROT[side], z, lay, side)
            x, y = K["pieces"][0]["center"]
            return self._item(it, x, y, 180, 0.0, "in", "back")
        # a sink set into a vanity
        w, d, ht, _ = self.h.dims_in(it["p"])
        p = self._item(it, ref["x"], ref["y"], ref["rot"], ref["z_in"] + ref["h_in"] - ht, "in", ref.get("wall"), on=ref["k"])
        if it.get("count", 1) > 1:
            p["count"] = it["count"]
        return p

    def _tv_check(self, tv) -> list:
        """Seat-to-screen distance within 1.5-2.5 x diagonal (SMPTE ~30 deg field)."""
        diag = self.h.home["items"].get(tv["product"], {}).get("diag", 65)
        seats = [p for k, p in self.placed.items() if p["product"].startswith(("home_sofa", "home_sectional"))]
        lo, hi = self.h.rules["clearance"]["tv_viewing_x_diag"]
        out = []
        for s in seats:
            ux, uy = _facing_vec(s["rot"])
            eye = (s["x"] - ux * (s["d_in"] / 2 - 18) * IN, s["y"] - uy * (s["d_in"] / 2 - 18) * IN)
            dist = math.dist(eye, (tv["x"], tv["y"])) * 12
            if not (lo * diag - 0.5 <= dist <= hi * diag + 0.5):
                out.append(("TV_DISTANCE", f"{self.rid}.tv", f"{dist:.0f} in from {s['k']} (want {lo * diag:.0f}-{hi * diag:.0f})"))
        return out


def _facing_vec(rot: int) -> tuple[int, int]:
    return {0: (0, 1), 180: (0, -1), 270: (1, 0), 90: (-1, 0)}[rot % 360]


# ====================================================================== electrical
class _Electrical:
    def __init__(self, h: House):
        self.h = h
        self.E = h.mep["electrical"]
        self.S = h.mep["switching"]
        self.issues: list = []
        self.devices: list = []

    def _dev(self, kind, rid, x, y, z, **kw):
        d = {"id": f"{kind[:2].upper()}-{rid}-{sum(1 for v in self.devices if v['room'] == rid and v['kind'] == kind) + 1}",
             "kind": kind, "room": rid, "level": self.h.rooms[rid]["level"] if rid in self.h.rooms else "ext",
             "x": round(x, 3), "y": round(y, 3), "z_in": z}
        d.update(kw)
        self.devices.append(d)
        return d

    def design(self) -> dict:
        h = self.h
        aff = h.rules["aff_in"]
        for rid, r in h.rooms.items():
            self._lights(rid)
            self._receptacles(rid)
            self._switches(rid)
        self._exterior()
        circuits = self._circuits()
        hw = self._hardware(circuits)
        self._check_switch_rules()
        return {"devices": self.devices, "circuits": circuits, "hardware": hw, "issues": self.issues,
                "panel": {"room": h.d["systems"]["electrical"]["panel_room"], "amps": self.E["service_a"],
                          "spaces": sum(2 if c.get("volts") == 240 else 1 for c in circuits)}}

    # ---------------------------------------------------------------- lights
    def _lights(self, rid):
        h = self.h
        f = h.finish(rid)
        cx0, cy0, cx1, cy1 = h.clear(rid)
        ceil = h.ceiling_in(h.rooms[rid]["level"])
        kinds = f["lighting"].split("+")
        fix = {p["k"]: p for p in h.placements() if p["room"] == rid}
        has_fan = any(p["product"].startswith("light_fan") for p in fix.values())
        has_chand = any(p["product"].startswith(("light_chandelier", "light_pendant")) for p in fix.values())
        for k in kinds:
            if k.startswith("recessed"):
                size_in = int(k.split("_")[1].rstrip("in"))
                spacing = ceil / 12 / 2  # rule of thumb: spacing = ceiling height / 2
                if size_in == 4:
                    spacing = 4.0
                nx = max(1, math.ceil((cx1 - cx0) / spacing - 0.25))
                ny = max(1, math.ceil((cy1 - cy0) / spacing - 0.25))
                if has_fan:  # a fan owns the centre: recessed ring around it
                    pts = [(cx0 + (cx1 - cx0) * fx, cy0 + (cy1 - cy0) * fy) for fx in (0.25, 0.75) for fy in (0.25, 0.75)]
                else:
                    pts = [(cx0 + (i + 0.5) * (cx1 - cx0) / nx, cy0 + (j + 0.5) * (cy1 - cy0) / ny) for i in range(nx) for j in range(ny)]
                for x, y in pts:
                    if self._over_stair(rid, x, y):
                        continue
                    self._dev("light", rid, x, y, ceil, product=f"light_recessed_{size_in}in", load_va=12, leg="recessed")
            elif k in ("flush_mount", "keyless_porcelain"):
                n = max(1, math.ceil(max(cx1 - cx0, cy1 - cy0) / 10))
                long_x = (cx1 - cx0) >= (cy1 - cy0)
                for i in range(n):
                    t = (i + 0.5) / n
                    x = cx0 + (cx1 - cx0) * (t if long_x else 0.5)
                    y = cy0 + (cy1 - cy0) * (0.5 if long_x else t)
                    if self._over_stair(rid, x, y):
                        y = cy0 + (cy1 - cy0) * 0.85 if not long_x else y
                    self._dev("light", rid, x, y, ceil, product=f"light_{k}", load_va=15, leg="main")
            elif k == "led_shop":
                n = max(2, math.ceil((cx1 - cx0) * (cy1 - cy0) / 120))
                for i in range(n):
                    x = cx0 + (cx1 - cx0) * (i + 0.5) / n
                    self._dev("light", rid, x, (cy0 + cy1) / 2, ceil, product="light_led_shop_4ft", load_va=40, leg="main")
            elif k == "ceiling_fan_light":
                fan = next((p for p in fix.values() if p["product"].startswith("light_fan")), None)
                if fan is None:
                    self.issues.append(("LIGHTING", rid, "finish calls for a fan light but no fan is placed"))
                    continue
                self._dev("light", rid, fan["x"], fan["y"], ceil, product=fan["product"], load_va=75, leg="fan_light", fan=True)
            elif k in ("chandelier", "pendants"):
                for p in fix.values():
                    if p["product"].startswith(("light_chandelier", "light_pendant")):
                        self._dev("light", rid, p["x"], p["y"], ceil, product=p["product"], load_va=60, leg=k)
            elif k == "vanity_bar":
                van = next((p for p in fix.values() if p["product"].startswith("home_vanity")), None)
                if van:
                    self._dev("light", rid, van["x"], van["y"], h.rules["aff_in"]["vanity_light"], product="light_vanity_bar_3", load_va=30, leg="vanity", wall=van["wall"])
        if has_fan and "ceiling_fan_light" not in kinds:
            fan = next(p for p in fix.values() if p["product"].startswith("light_fan"))
            self._dev("light", rid, fan["x"], fan["y"], ceil, product=fan["product"], load_va=75, leg="fan_light", fan=True)
        if "chandelier" not in kinds and "pendants" not in kinds and has_chand:
            for p in fix.values():
                if p["product"].startswith(("light_chandelier", "light_pendant")):
                    self._dev("light", rid, p["x"], p["y"], ceil, product=p["product"], load_va=60, leg="pendants")
        # closets and pantries: one light on a motion sensor if the plan says so
        # stairs: a light over each stair, switched 3-way
        for st in h.stairs():
            if st["from"] == h.rooms[rid]["level"] and h._room_at(st["from"], sum(st["x"]) / 2, (st["y_bot"] + st["y_top"]) / 2) == rid:
                self._dev("light", rid, sum(st["x"]) / 2, (st["y_bot"] + st["y_top"]) / 2, ceil, product="light_flush_mount", load_va=15, leg=f"stair:{st['id']}")

    def _over_stair(self, rid, x, y) -> bool:
        lv = self.h.rooms[rid]["level"]
        for s in self.h.stairs():
            if s["to"] == lv and s["x"][0] <= x <= s["x"][1] and s["opening_y"][0] <= y <= s["opening_y"][1]:
                return True
        return False

    # ---------------------------------------------------------------- receptacles
    def _receptacles(self, rid):
        h = self.h
        r = h.rooms[rid]
        fin = r["finish"]
        cx0, cy0, cx1, cy1 = h.clear(rid)
        aff = h.rules["aff_in"]
        if fin == "closet":
            return
        if fin == "bath":
            van = next((p for p in h.placements() if p["room"] == rid and p["product"].startswith("home_vanity")), None)
            if van:
                ux, uy = _facing_vec(van["rot"])
                px, py = -uy, ux
                off = (van["w_in"] / 2 + 6) * IN
                self._dev("receptacle", rid, van["x"] + px * off, van["y"] + py * off, 40, product="elec_receptacle_gfci", protect="gfci", circuit_group=f"bath_{r['level']}")
            return
        if rid == h.kitchen_spec["room"]:
            K = h.kitchen()
            for pc in K["pieces"]:
                if pc["kind"] in ("base", "corner_blind", "filler") and pc["w_in"] >= 12:
                    self._dev("receptacle", rid, pc["center"][0], pc["center"][1], aff["receptacle_counter"], product="elec_receptacle_gfci", protect="gfci_afci", circuit_group="kitchen_sa")
            ix0, iy0, ix1, iy1 = K["island"] or (0, 0, 0, 0)
            if K["island"]:
                self._dev("receptacle", rid, (ix0 + ix1) / 2, iy1, 30, product="elec_receptacle_gfci", protect="gfci_afci", circuit_group="kitchen_sa", note="island end panel")
            for app in ("fridge", "dishwasher", "range"):
                pc = next((p for p in K["pieces"] if p["kind"] == app), None)
                if pc:
                    self._dev("receptacle", rid, pc["center"][0], pc["center"][1], 12, product="elec_receptacle_duplex_20", dedicated=app)
            self._dev("receptacle", rid, K["pieces"][0]["center"][0], K["pieces"][0]["center"][1], 12, product="elec_receptacle_duplex_20", dedicated="disposal", note="under the sink")
            return
        maxft = self.E["receptacle_wall_max_ft"]
        minseg = self.E["receptacle_wall_min_seg_ft"]
        opens = h.open_sides(rid)
        for side in SIDES:
            if side in opens:
                continue
            L = h.side_len(rid, side)
            rx0, ry0, *_ = h.rect(rid)
            shift = (cx0 - rx0) if side in ("front", "back") else (cy0 - ry0)
            cuts = []
            for o in h.openings_in(rid, side):
                if o["type"].startswith("door") or o["type"] == "cased_opening":
                    a, b, *_ = h.opening_span(o)
                    cuts.append((a - shift, b - shift))
            cuts.sort()
            pos, pieces = 0.0, []
            for a, b in cuts:
                if a - pos >= minseg:
                    pieces.append((pos, a))
                pos = max(pos, b)
            if L - pos >= minseg:
                pieces.append((pos, L))
            for a, b in pieces:
                n = max(1, math.ceil((b - a - 2 * maxft) / (2 * maxft)) + 1) if (b - a) > 2 * maxft else 1
                for i in range(n):
                    t = a + (b - a) * (i + 0.5) / n
                    # avoid placing behind a door swing: shift off a window centre is fine at 16 in
                    x, y = h.side_point(rid, side, t)
                    prot = "afci"
                    if fin in ("utility", "garage") or r["level"] == "B" and fin == "utility":
                        prot = "gfci"
                    self._dev("receptacle", rid, x, y, aff["receptacle_garage"] if fin == "garage" else aff["receptacle"],      # 48 in above benches / car doors
                              product="elec_receptacle_duplex_15" if fin not in ("garage", "utility") else "elec_receptacle_gfci",
                              protect=prot, wall=side)
        # 16 in receptacle under the nightstand lamps / tv walls is covered by the 6 ft rule; add a switched half for lamps
        for p in h.placements():
            if p["room"] == rid and p["product"].startswith("light_lamp"):
                p["fed_by"] = "nearest_receptacle"

    # ---------------------------------------------------------------- switches
    def _switches(self, rid):
        h = self.h
        lights = [d for d in self.devices if d["room"] == rid and d["kind"] == "light"]
        plan = dict(self.S["plan"]).get(rid)
        doors = [o for o in h.openings_in(rid) if (o["type"].startswith("door") or o["type"] == "cased_opening")
                 and o.get("into") != "closet" and o["type"] != "door_overhead"]
        if rid == "garage":
            doors = [o for o in h.openings_in(rid) if o["type"] != "door_overhead"]
        cx0, cy0, cx1, cy1 = h.clear(rid)
        for s_ in sorted(h.open_sides(rid)):
            yy = cy0 if s_ == "front" else cy1
            doors.append({"id": f"open-{s_}", "virtual": True, "point": (cx1, yy)})
        aff = h.rules["aff_in"]["switch"]
        legs: dict = {}
        for L in lights:
            legs.setdefault(L["leg"].split(":")[0] if not L["leg"].startswith("stair") else L["leg"], []).append(L["id"])
        if not lights:
            return
        # stair legs: 3-way at the bottom and the top of each flight
        for leg in [k for k in legs if k.startswith("stair:")]:
            sid = leg.split(":")[1]
            st = next(s for s in h.stairs() if s["id"] == sid)
            xb = st["x"][0] - 0.3
            self._dev("switch", rid, xb, st["y_bot"], aff, product="elec_switch_3way", sw_type="three_way", controls=legs[leg], group=f"{rid}:{leg}", end="bottom")
            top_room = h._room_at(st["to"], sum(st["x"]) / 2, st["y_top"] + 1.0) or rid
            self._dev("switch", top_room, xb, st["y_top"], aff, product="elec_switch_3way", sw_type="three_way", controls=legs[leg], group=f"{rid}:{leg}", end="top")
            del legs[leg]
        if not legs:
            return
        sensors = [p for p in (plan or []) if p[0] in ("motion", "clap")]
        if sensors and not doors:
            doors = []
        # main legs on the switch at each entry; fan + light share a 2-gang
        typ = "single_pole"
        positions = doors[:]
        far = len(positions) >= 2 and self._far_apart(rid, positions)
        if far:
            typ = "three_way" if len(positions) == 2 else "three_way+four_way"
        if plan:
            kinds = [p[0] for p in plan]
            if "three_way" in kinds and "four_way" in kinds:
                typ = "three_way+four_way"
            elif "three_way" in kinds:
                typ = "three_way"
        controls = [i for k, ids in legs.items() if k not in ("fan_light",) for i in ids]
        fan_ids = legs.get("fan_light", [])
        if sensors:
            for s in sensors:
                cx0, cy0, cx1, cy1 = h.clear(rid)
                if s[0] == "motion":
                    self._dev("switch", rid, (cx0 + cx1) / 2, (cy0 + cy1) / 2, h.ceiling_in(h.rooms[rid]["level"]), product="elec_sensor_occupancy_ceiling",
                              sw_type="motion", controls=controls or fan_ids, group=f"{rid}:main", timeout_s=300)
                    if not doors:
                        return
                else:
                    lamp = next((p for p in h.placements() if p["room"] == rid and p["product"].startswith("light_lamp")), None)
                    if lamp:
                        self._dev("switch", rid, lamp["x"], lamp["y"], 16, product="elec_sensor_clap", sw_type="clap", controls=[f"lamp:{lamp['k']}"], group=f"{rid}:lamp")
            if all(s[0] == "motion" for s in sensors) and rid in ("b_storage", "l2_wic", "l1_pantry"):
                return
        if not positions:
            self.issues.append(("NEC210.70", rid, "lights but no entry for a switch"))
            return
        if len(positions) > 2 and "hall" in h.rooms[rid]["name"].lower():
            # halls: a 3-way pair at the two ends, not a switch at every doorway
            pts = [(o, self._latch_side(rid, o)) for o in positions]
            a, b = max(((p, q) for p in pts for q in pts), key=lambda pq: math.dist(pq[0][1], pq[1][1]))
            positions = [a[0], b[0]]
            typ = "three_way"
        n = len(positions)
        for i, o in enumerate(positions):
            x, y = self._latch_side(rid, o)
            if typ == "single_pole" and i > 0:
                break
            if typ == "single_pole":
                t = "dimmer" if rid in ("l1_living", "l1_dining", "l1_family") else "single_pole"
                prod = "elec_switch_dimmer" if t == "dimmer" else "elec_switch_single_pole"
            elif i in (0, n - 1):
                t, prod = "three_way", "elec_switch_3way"
            else:
                t, prod = "four_way", "elec_switch_4way"
            if t == "single_pole" and n > 1 and not far:
                pass
            self._dev("switch", rid, x, y, aff, product=prod, sw_type=t, controls=controls, group=f"{rid}:main", door=o["id"])
            if fan_ids and i == 0:
                self._dev("switch", rid, x, y, aff, product="elec_switch_fan_light_control", sw_type="single_pole", controls=fan_ids, group=f"{rid}:fan", door=o["id"], gang_with="main")
        # a 3-way group must have exactly two 3-ways
        grp = [d for d in self.devices if d.get("group") == f"{rid}:main" and d.get("sw_type") in ("three_way", "four_way")]
        if grp and sum(1 for d in grp if d["sw_type"] == "three_way") != 2:
            self.issues.append(("SWITCH_3WAY", rid, f"{sum(1 for d in grp if d['sw_type'] == 'three_way')} three-ways in one group"))

    def _far_apart(self, rid, ops) -> bool:
        pts = [self._latch_side(rid, o) for o in ops]
        return max(math.dist(a, b) for a in pts for b in pts) > 10.0

    def _latch_side(self, rid, o) -> tuple[float, float]:
        h = self.h
        if o.get("virtual"):
            return o["point"]
        a, b, *_ = h.opening_span(o)
        cx0, cy0, cx1, cy1 = h.clear(rid)
        rx0, ry0, *_ = h.rect(rid)
        s = o["side"]
        t = b + 4 * IN  # latch side: past the casing on the far end
        if s in ("front", "back"):
            x = rx0 + t
            if x > cx1:
                x = rx0 + a - 4 * IN
            return x, (cy0 if s == "front" else cy1)
        y = ry0 + t
        if y > cy1:
            y = ry0 + a - 4 * IN
        return (cx0 if s == "left" else cx1), y

    def _exterior(self):
        h = self.h
        fx0, fy0, fx1, fy1 = h.footprint()
        aff = h.rules["aff_in"]
        # GFCI weatherproof receptacle front and back (NEC 210.52(E)), lights at each exterior door
        self.devices.append({"id": "RE-ext-front", "kind": "receptacle", "room": "exterior", "level": "L1", "x": 12.0, "y": fy0, "z_in": 18,
                             "product": "elec_receptacle_gfci", "cover": "elec_receptacle_weatherproof_cover", "protect": "gfci"})
        self.devices.append({"id": "RE-ext-back", "kind": "receptacle", "room": "exterior", "level": "L1", "x": 6.0, "y": fy1, "z_in": 18,
                             "product": "elec_receptacle_gfci", "cover": "elec_receptacle_weatherproof_cover", "protect": "gfci"})
        for o in h.openings:
            if o["type"].startswith("door") and h.is_exterior(o["room"], o["side"]) and o["type"] != "door_overhead":
                rid = o["room"]
                a, b, *_ = h.opening_span(o)
                x0, y0, x1, y1 = h.rect(rid)
                if o["side"] in ("front", "back"):
                    px, py = x0 + b + 0.6, (y0 if o["side"] == "front" else y1)
                else:
                    px, py = (x0 if o["side"] == "left" else x1), y0 + b + 0.6
                lid = f"LI-ext-{o['id']}"
                self.devices.append({"id": lid, "kind": "light", "room": "exterior", "level": h.rooms[rid]["level"], "x": px, "y": py, "z_in": 72,
                                     "product": "light_wall_lantern", "load_va": 15, "leg": f"ext:{o['id']}"})
                sx, sy = self._latch_side(rid, o)
                self.devices.append({"id": f"SW-ext-{o['id']}", "kind": "switch", "room": rid, "level": h.rooms[rid]["level"], "x": sx, "y": sy, "z_in": aff["switch"],
                                     "product": "elec_switch_single_pole", "sw_type": "single_pole", "controls": [lid], "group": f"ext:{o['id']}"})
        # doorbell, garage opener receptacle, smoke/CO interconnect come from placements
        for p in h.placements():
            if p["product"].startswith("elec_smoke"):
                self.devices.append({"id": f"SM-{p['room']}", "kind": "alarm", "room": p["room"], "level": p["level"], "x": p["x"], "y": p["y"],
                                     "z_in": p["z_in"], "product": p["product"], "interconnect": True, "load_va": 5})
            if p["product"] == "elec_garage_opener":
                self.devices.append({"id": "RE-garage-opener", "kind": "receptacle", "room": p["room"], "level": p["level"], "x": p["x"], "y": p["y"],
                                     "z_in": p["z_in"], "product": "elec_receptacle_duplex_15", "protect": "gfci", "circuit_group": "garage"})
            if p["product"].startswith("hvac_bath_fan"):
                self.devices.append({"id": f"FN-{p['room']}", "kind": "fan", "room": p["room"], "level": p["level"], "x": p["x"], "y": p["y"],
                                     "z_in": p["z_in"], "product": p["product"], "load_va": 30})
                self.devices.append({"id": f"SW-fan-{p['room']}", "kind": "switch", "room": p["room"], "level": p["level"], "x": p["x"], "y": p["y"],
                                     "z_in": 48, "product": "elec_timer_switch_bath_fan", "sw_type": "single_pole", "controls": [f"FN-{p['room']}"], "group": f"{p['room']}:fan"})

    # ---------------------------------------------------------------- circuits
    def _circuits(self) -> list:
        h = self.h
        circ = []
        n = 0

        def new(**kw):
            nonlocal n
            n += 1
            c = {"id": f"C{n:02d}", "breaker": f"B{n:02d}", "devices": []}
            c.update(kw)
            circ.append(c)
            return c

        ded_rooms = {}
        for d in self.E["dedicated"]:
            c = new(name=d["id"], amps=d["amps"], wire=d["wire"], protect=d["protect"], room=d.get("room", "b_mech"), volts=d.get("volts", 120), dedicated=True)
            ded_rooms[d["id"]] = c
        # dedicated receptacles bind to their circuit
        for dev in self.devices:
            if dev.get("dedicated"):
                c = ded_rooms.get(dev["dedicated"]) or ded_rooms.get("disposal")
                dev["circuit"] = c["id"]
                c["devices"].append(dev["id"])
        groups: dict = {}
        for dev in self.devices:
            if dev.get("circuit") or dev["kind"] == "switch":
                continue
            g = dev.get("circuit_group")
            if g == "kitchen_sa":
                c = ded_rooms["kitchen_sa_1"] if len(ded_rooms["kitchen_sa_1"]["devices"]) <= len(ded_rooms["kitchen_sa_2"]["devices"]) else ded_rooms["kitchen_sa_2"]
                dev["circuit"] = c["id"]
                c["devices"].append(dev["id"])
                continue
            if g:
                groups.setdefault(g, []).append(dev)
                continue
            if dev["kind"] == "alarm":
                groups.setdefault("smoke_interconnect", []).append(dev)
                continue
            lv = dev["level"]
            bucket = "bed" if dev["room"] in h.rooms and "bed" in h.rooms[dev["room"]]["finish"] else "gen"
            groups.setdefault(f"{lv}:{bucket}", []).append(dev)
        maxsq = self.E["general_circuit_max_sqft"]
        for g, devs in sorted(groups.items()):
            amps = 20 if g.startswith(("bath", "garage")) or g.endswith(":gen") and devs and devs[0]["level"] == "B" else 15
            protect = "gfci" if g.startswith(("bath", "garage")) else "afci"
            # split general groups by area served (NEC: 3 VA/sqft; ~600 sqft per 15 A lighting circuit)
            rooms = sorted({d["room"] for d in devs})
            chunks, cur, area = [], [], 0.0
            for rid in rooms:
                a = 0.0
                if rid in h.rooms:
                    x0, y0, x1, y1 = h.rect(rid)
                    a = (x1 - x0) * (y1 - y0)
                if cur and area + a > maxsq:
                    chunks.append(cur)
                    cur, area = [], 0.0
                cur.append(rid)
                area += a
            if cur:
                chunks.append(cur)
            for ch in chunks:
                cdevs = [dv for dv in devs if dv["room"] in ch]
                for k0 in range(0, len(cdevs), 12):
                    part = cdevs[k0:k0 + 12]
                    c = new(name=f"{g}:{'+'.join(ch)}", amps=amps, wire="12/2" if amps == 20 else "14/2", protect=protect, room=ch[0], volts=120)
                    c["area_sqft"] = sum((lambda r: (r[2] - r[0]) * (r[3] - r[1]))(h.rect(rid)) for rid in {dv["room"] for dv in part} if rid in h.rooms)
                    for dev in part:
                        dev["circuit"] = c["id"]
                        c["devices"].append(dev["id"])
        # switches ride on the circuit of what they control; every switch box gets a neutral (NEC 404.2(C))
        ids = {d["id"]: d for d in self.devices}
        for sw in self.devices:
            if sw["kind"] != "switch":
                continue
            tgt = [ids[c] for c in sw.get("controls", []) if c in ids]
            if tgt:
                sw["circuit"] = tgt[0].get("circuit")
            sw["neutral"] = True
            sw["box"] = "elec_box_ceiling_fan_rated" if False else ("elec_box_2g_newwork" if sw.get("gang_with") else "elec_box_1g_newwork")
        va_sqft = self.E["general_lighting_va_per_sqft"]
        for c in circ:
            if c.get("dedicated"):
                c["load_va"] = c["amps"] * c.get("volts", 120) * 0.6
            else:
                c["load_va"] = round(c.get("area_sqft", 0) * va_sqft + sum(ids[d].get("load_va", 0) for d in c["devices"] if ids[d]["kind"] in ("fan", "alarm")))
            if len(c["devices"]) > 13:
                self.issues.append(("CIRCUIT_OUTLETS", c["id"], f"{len(c['devices'])} outlets"))
            cap = c["amps"] * c.get("volts", 120)
            if c["load_va"] > cap and not c.get("dedicated"):
                self.issues.append(("NEC210.19", c["id"], f"{c['load_va']} VA > {c['amps']} A"))
        sp = sum(2 if c.get("volts") == 240 else 1 for c in circ)
        if sp > self.E.get("panel_spaces", 40):
            self.issues.append(("PANEL", "spaces", f"{sp} > {self.E.get('panel_spaces', 40)} spaces"))
        return circ

    # ---------------------------------------------------------------- cable runs + hardware
    def _hardware(self, circuits) -> dict:
        h = self.h
        hw: dict = {}

        def add(pid, n=1):
            hw[pid] = hw.get(pid, 0) + n

        panel_room = h.d["systems"]["electrical"]["panel_room"]
        px0, py0, px1, py1 = h.clear(panel_room)
        panel = (px1, py0 + (py1 - py0) * 0.15)
        chase = tuple(h.d["systems"]["plumbing"]["stack_x_y"])
        ids = {d["id"]: d for d in self.devices}
        runs = []
        for c in circuits:
            devs = [ids[d] for d in c["devices"]]
            if not devs:
                continue
            # daisy chain: nearest-neighbour from the device closest to the chase, home run to the panel
            todo = devs[:]
            start = min(todo, key=lambda d: math.dist((d["x"], d["y"]), chase))
            chain = [start]
            todo.remove(start)
            while todo:
                nxt = min(todo, key=lambda d: abs(d["x"] - chain[-1]["x"]) + abs(d["y"] - chain[-1]["y"]))
                chain.append(nxt)
                todo.remove(nxt)
            L = 0.0
            for a, b in zip(chain, chain[1:]):
                L += abs(a["x"] - b["x"]) + abs(a["y"] - b["y"]) + abs(a["z_in"] - b["z_in"]) * IN
            lv = start["level"]
            plv = h.rooms[h.d["systems"]["electrical"]["panel_room"]]["level"]    # home runs drop/rise to the panel's level
            rise = abs(h.floor_z_in(lv) - h.floor_z_in(plv)) * IN + 9.0 if lv != plv else 0.0
            home = abs(start["x"] - chase[0]) + abs(start["y"] - chase[1]) + rise + abs(chase[0] - panel[0]) + abs(chase[1] - panel[1])
            total = L + home
            c["cable_ft"] = round(total * 1.1, 1)  # 10 % for drops and service loops
            wire = c["wire"].replace("/", "_")
            space = "unfinished_basement" if lv == "B" and devs[0]["room"] in ("b_mech", "b_storage") else "finished"
            method = h.install_method("wiring", "exterior" if devs[0]["room"] == "exterior" else space)
            c["method"] = method
            runs.append(c)
            if method.startswith("nm_cable"):
                add(f"elec_cable_nm_{wire}", math.ceil(c["cable_ft"]))
                sup = h.mep["support_spacing"]["nm_cable"]
                add("elec_cable_staple", math.ceil(c["cable_ft"] / sup["every_ft"]) + 2 * len(devs))
                add("elec_nm_clamp_connector", 2)  # panel knockout
            elif method.startswith("emt"):
                add("elec_conduit_emt_half", math.ceil(c["cable_ft"] / 10))
                add("elec_emt_coupling_setscrew", math.ceil(c["cable_ft"] / 10))
                add("elec_emt_connector_setscrew", 2 * len(devs))
                add("elec_strap_1hole", math.ceil(c["cable_ft"] / h.mep["support_spacing"]["emt"]["every_ft"]) + 2 * len(devs))
            elif method.startswith("pvc"):
                add("elec_conduit_pvc_1", math.ceil(c["cable_ft"] / 10))
                add("elec_pvc_coupling", math.ceil(c["cable_ft"] / 10))
                add("elec_strap_2hole", math.ceil(c["cable_ft"] / 3))
            add(self._breaker(c))
            for d in devs:
                if d["kind"] == "receptacle":
                    add(d["product"])
                    add("elec_box_weatherproof_1g" if d["room"] == "exterior" else "elec_box_1g_newwork")
                    if d.get("cover"):
                        add(d["cover"])
                    add("elec_wire_nut_set")
                elif d["kind"] == "light":
                    add(d["product"])
                    add("elec_box_ceiling_fan_rated" if d.get("fan") else ("elec_box_octagon" if not d["product"].startswith("light_recessed") else "elec_junction_box_cover"))
                    add("elec_wire_nut_set")
                elif d["kind"] in ("alarm", "fan"):
                    add(d["product"])
                    add("elec_box_octagon")
            # bored holes through studs: one every 16 in of horizontal run in walls (counted, not products)
            c["bored_holes"] = int(L * 12 / 16)
        for sw in [d for d in self.devices if d["kind"] == "switch"]:
            add(sw["product"])
            add(sw["box"])
            add("elec_cover_plate_set")
        add("elec_meter_base")
        add("elec_service_mast")
        add("elec_panel_200a")
        add("elec_ground_rod", 2)
        add("elec_ground_rod_clamp", 2)
        add("elec_disconnect_ac")
        add("elec_doorbell_button")
        add("elec_doorbell_chime")
        # every switch leg that leaves a switch box: 14/3 between 3-ways (travelers), 14/3 for fan + light
        threeways = [d for d in self.devices if d.get("sw_type") in ("three_way", "four_way")]
        add("elec_cable_nm_14_3", math.ceil(len(threeways) * 15))
        return hw

    @staticmethod
    def _breaker(c) -> str:
        if c.get("volts") == 240:
            return f"elec_breaker_2p_{c['amps']}"
        p = c.get("protect", "none")
        if p == "gfci_afci":
            return "elec_breaker_dual_function"
        if p == "afci":
            return "elec_breaker_afci"
        if p == "gfci":
            return "elec_breaker_gfci"
        return f"elec_breaker_1p_{c['amps']}"

    def _check_switch_rules(self):
        h = self.h
        sws = [d for d in self.devices if d["kind"] == "switch"]
        # every stair with 6+ risers: switch at top and bottom
        for st in h.stairs():
            if st["risers"] >= 6:
                ends = {d.get("end") for d in sws if d.get("group", "").endswith(f"stair:{st['id']}")}
                if ends != {"top", "bottom"}:
                    self.issues.append(("NEC210.70(A)(2)", st["id"], f"stair switches at {sorted(e for e in ends if e)}"))
        # every room with lights has a way to turn them on
        for rid in h.rooms:
            lights = [d for d in self.devices if d["room"] == rid and d["kind"] == "light"]
            ctl = {c for d in sws for c in d.get("controls", [])}
            for L in lights:
                if L["id"] not in ctl:
                    self.issues.append(("NEC210.70", L["id"], "light has no switch"))


def switch_network(types: list[str], positions: list[int]) -> bool:
    """Light state from real switch wiring. types: ['single_pole'] or ['three_way', ('four_way'...)*, 'three_way'];
    positions: 0/1 per switch. A 3-way connects common to traveller 1 or 2; a 4-way passes travellers straight (0) or
    crossed (1). The light is on when the path from the hot reaches the load."""
    if types == ["single_pole"] or types == ["dimmer"]:
        return bool(positions[0])
    assert types[0] == "three_way" and types[-1] == "three_way", types
    trav = positions[0]  # which traveller the hot is on leaving the first 3-way
    for t, p in zip(types[1:-1], positions[1:-1]):
        assert t == "four_way"
        if p:
            trav ^= 1
    return trav == positions[-1]


# ====================================================================== plumbing
class _Plumbing:
    MAP = {"plumb_toilet": "toilet", "plumb_sink_bath": "lavatory", "plumb_tub_shower": "tub_shower", "plumb_shower_stall": "shower",
           "plumb_sink_kitchen": "kitchen_sink", "home_dishwasher": "dishwasher", "home_washer": "washer", "plumb_laundry_sink": "laundry_sink",
           "home_fridge": "fridge_ice"}

    def __init__(self, h: House):
        self.h = h
        self.P = h.mep["plumbing"]
        self.issues: list = []

    def design(self) -> dict:
        h = self.h
        fixtures = []
        for p in h.placements():
            for pre, kind in self.MAP.items():
                if p["product"].startswith(pre):
                    for i in range(p.get("count", 1)):
                        fixtures.append({"id": f"{p['room']}.{p['k']}{'' if p.get('count', 1) == 1 else i}", "kind": kind, "room": p["room"],
                                         "level": p["level"], "x": p["x"], "y": p["y"], "temps": self.P["fixture_supply"][kind],
                                         "drains": kind != "fridge_ice"})
        stack = tuple(h.d["systems"]["plumbing"]["stack_x_y"])
        manifold = next((p for p in h.placements() if p["product"].startswith("plumb_pex_manifold")), None)
        supply, drains = [], []
        hw: dict = {}

        def add(pid, n=1):
            hw[pid] = hw.get(pid, 0) + n

        dfu_by_level: dict = {}
        for fx in fixtures:
            # supply: PEX home run per temperature from the manifold
            for t in fx["temps"]:
                L = abs(fx["x"] - manifold["x"]) + abs(fx["y"] - manifold["y"]) + abs(h.floor_z_in(fx["level"]) - h.floor_z_in(h.base_level())) * IN + 8
                supply.append({"fixture": fx["id"], "temp": t, "pipe": "pex_half", "len_ft": round(L, 1)})
                add("plumb_pex_half", math.ceil(L))
                add("plumb_pex_crimp_ring", 4)
                add("plumb_pex_stub_out_ell")
                add("plumb_valve_stop_angle")
                add("plumb_supply_line_braided" if fx["kind"] != "toilet" else "plumb_toilet_supply")
                add("plumb_pipe_strap", math.ceil(L / h.mep["support_spacing"]["pex"]["every_ft"]))
                add("plumb_escutcheon")
            if not fx["drains"]:
                continue
            dfu = self.P["dfu"][fx["kind"]]
            trap = self.P["trap_in"][fx["kind"]]
            arm = abs(fx["x"] - stack[0]) + abs(fx["y"] - stack[1])
            arm_max = self.P["trap_arm_max_ft"][f"{trap:.1f}" if trap != 1.25 else "1.25"]
            if arm <= arm_max:
                vent = "stack_vent"
            else:
                # beyond the trap arm: a revent rising 6 in above the flood rim tied to the stack, or an AAV where allowed
                vent = "aav" if fx["kind"] in ("kitchen_sink", "lavatory") and fx["level"] == "L1" else "revent"
            slope = self.P["slope_in_per_ft"]["small"] if trap < self.P["slope_in_per_ft"]["large_from_in"] else self.P["slope_in_per_ft"]["large"]
            fall_in = arm * slope
            drains.append({"fixture": fx["id"], "trap_in": trap, "dfu": dfu, "arm_ft": round(arm, 2), "arm_max_ft": arm_max,
                           "branch": f"branch_{fx['level']}", "slope_in_per_ft": slope, "fall_in": round(fall_in, 2), "vent": vent})
            dfu_by_level[fx["level"]] = dfu_by_level.get(fx["level"], 0) + dfu
            add("plumb_dwv_p_trap" if fx["kind"] not in ("toilet",) else "plumb_dwv_closet_flange")
            pipe = {1.25: "plumb_pvc_dwv_1_5", 1.5: "plumb_pvc_dwv_1_5", 2.0: "plumb_pvc_dwv_2", 3.0: "plumb_pvc_dwv_3"}[trap]
            add(pipe, math.ceil(arm + 2))
            add("plumb_dwv_sanitary_tee")
            add("plumb_dwv_long_sweep")
            add("plumb_pipe_hanger", math.ceil(arm / h.mep["support_spacing"]["pvc_dwv"]["every_ft"]))
            if vent == "aav":
                add("plumb_aav")
            elif vent == "revent":
                add("plumb_pvc_dwv_1_5", 10)
                add("plumb_dwv_wye")
        # sizes from DFU
        total = sum(dfu_by_level.values())
        def size_for(dfu):
            for lim, s in self.P["drain_size_by_dfu"]:
                if dfu <= lim:
                    return s
            return 4.0
        stack_in = max(self.P["stack_min_in"], size_for(total))
        add("plumb_pvc_dwv_3", 30)  # the stack: basement to roof
        add("plumb_vent_roof_boot")
        add("plumb_dwv_cleanout", 3)
        add("plumb_pvc_dwv_4", 25)
        add("plumb_dwv_test_tee")
        add("plumb_water_heater_50gal")
        add("plumb_expansion_tank")
        add("plumb_valve_prv")
        add("plumb_meter_water")
        add("plumb_valve_ball_main", 2)
        add("plumb_dielectric_union", 2)
        add("plumb_pex_manifold_12" if False else "plumb_pex_3q", 20)
        add("plumb_valve_washer_box")
        add("plumb_valve_ice_maker_box")
        # hose bibbs: frost-free sillcocks with vacuum breakers, cold trunk tee
        hbs = []
        for i, hb in enumerate(h.d["systems"]["plumbing"].get("hose_bibbs", [])):
            hbs.append({"id": f"HB-{i + 1}", "side": hb["side"], "at": hb.get("x", hb.get("y")), "h_in": hb.get("h_in", 18)})
            add("plumb_spigot_frostfree")
        irr = self._irrigation(add)
        # checks
        for dr in drains:
            if dr["fall_in"] > 12 and dr["vent"] == "stack_vent":
                self.issues.append(("IPC906", dr["fixture"], "trap arm fall exceeds one pipe diameter without a vent"))
        if len(manifold and [1] or []) == 0:
            self.issues.append(("PLUMB", "manifold", "no PEX manifold placed"))
        return {"fixtures": fixtures, "supply": supply, "drains": drains, "dfu_total": total, "stack_in": stack_in,
                "building_drain_in": self.P["building_drain_in"], "hose_bibbs": hbs, "irrigation": irr, "hardware": hw, "issues": self.issues}

    def _irrigation(self, add) -> dict:
        h = self.h
        I = h.mep["irrigation"]
        lot_w, lot_d = h.d["lot_ft"]
        ox, oy = h.d["house_origin_on_lot_ft"]
        fw, fd = h.d["footprint_ft"]
        areas = {"front_lawn": lot_w * oy * 0.7, "back_lawn_west": (lot_w / 2) * (lot_d - oy - fd) * 0.6,
                 "back_lawn_east": (lot_w / 2) * (lot_d - oy - fd) * 0.6,
                 "flower_beds_front": 3 * fw, "raised_beds": 4 * 32, "flower_beds_back": 3 * lot_w}
        zones = []
        for z in I["zones"]:
            a = areas[z["area"]]
            hd = I["heads"]["drip_emitter" if z["type"] == "drip" else z["type"]]
            if z["type"] == "drip":
                n = math.ceil(a * 144 / (hd["spacing_in"] ** 2))
                gpm = n * hd["gph"] / 60
                add("irr_drip_tubing", math.ceil(a / 3))
                add("irr_drip_emitter", n)
            else:
                r = hd["radius_ft"]
                n = max(4, math.ceil(a / (r * r * 0.866)))  # triangular head-to-head
                gpm = n * hd["gpm_full"] * 0.5  # mostly half/quarter arcs at the edges
                add("irr_head_spray_4in" if z["type"] == "spray" else "irr_head_rotor", n)
                add("irr_funny_pipe_swing", n)
                add("irr_pipe_pvc_1", math.ceil(math.sqrt(a) * 3))
                add("irr_tee_barbed", n)
            zones.append({"id": z["id"], "area": z["area"], "type": z["type"], "heads": n, "gpm": round(gpm, 2)})
            add("irr_zone_valve")
        add("irr_valve_manifold_3", 2)
        add("irr_valve_box", 2)
        add("irr_backflow_pvb")
        add("irr_controller_6zone_smart")
        add("irr_rain_sensor")
        return {"zones": zones, "zone_max_gpm": I["supply_gpm"] * I["zone_max_frac"], "controller": I["controller"]}


# ====================================================================== gas
class _Gas:
    def __init__(self, h: House):
        self.h = h
        self.G = h.mep["gas"]

    def design(self) -> dict:
        h = self.h
        meter = h.exterior_point(h.d["systems"]["gas"]["meter"])
        hw: dict = {}

        def add(pid, n=1):
            hw[pid] = hw.get(pid, 0) + n

        pos = {"furnace": "hvac_furnace", "water_heater": "plumb_water_heater", "range": "home_range", "dryer": "home_dryer"}
        apps = []
        longest = 0.0
        for a in h.d["systems"]["gas"]["appliances"]:
            p = next((q for q in h.placements() if q["product"].startswith(pos.get(a, "~"))), None)
            if p is None and a == "range":
                pc = next(q for q in h.kitchen()["pieces"] if q["kind"] == "range")
                p = {"x": pc["center"][0], "y": pc["center"][1], "level": "L1"}
            if p is None:  # the grill stub on the deck: back wall at the deck
                p = {"x": 6.0, "y": h.footprint()[3], "level": "L1"}
            L = abs(p["x"] - meter[0]) + abs(p["y"] - meter[1]) + abs(h.floor_z_in(p["level"]) - h.floor_z_in(h.base_level())) * IN + 6
            longest = max(longest, L)
            apps.append({"id": a, "btu": self.G["btu"][a], "len_ft": round(L, 1), "x": p["x"], "y": p["y"], "branch": "csst_branch",
                         "valve": True, "drip_leg": a != "grill_stub" or True})
        total = sum(a["btu"] for a in apps)
        # longest-length method, 0.5 in w.c. drop, black iron (IFGC table 402.4(2)) capacities in cfh at 1000 btu/cf
        cap = [(0.5, {10: 172, 20: 118, 30: 95, 40: 81, 50: 72, 60: 65, 80: 56, 100: 50}),
               (0.75, {10: 360, 20: 247, 30: 199, 40: 170, 50: 151, 60: 137, 80: 117, 100: 104}),
               (1.0, {10: 678, 20: 466, 30: 374, 40: 320, 50: 284, 60: 257, 80: 220, 100: 195}),
               (1.25, {10: 1390, 20: 957, 30: 768, 40: 657, 50: 583, 60: 528, 80: 452, 100: 400})]

        def size(cfh, L):
            row = min(k for k in cap[0][1] if k >= L) if L <= 100 else 100
            for d, t in cap:
                if t[row] >= cfh:
                    return d
            return 1.5
        main_in = size(total / 1000, longest)
        for a in apps:
            a["pipe_in"] = size(a["btu"] / 1000, longest)
            add("gas_valve_appliance")
            add("gas_flex_connector")
            add("gas_tee")
            add("gas_drip_leg_cap")
            add("gas_csst_half", math.ceil(a["len_ft"]))
            add("gas_csst_fitting", 2)
        add("gas_meter_regulator")
        add("gas_pipe_black_3q" if main_in <= 0.75 else "gas_pipe_black_3q", 20)
        add("gas_elbow", 6)
        add("gas_union", 2)
        add("gas_bond_clamp")
        add("gas_stub_quick_connect")
        return {"meter": meter, "total_btu": total, "longest_ft": round(longest, 1), "main_in": main_in, "appliances": apps,
                "hardware": hw, "issues": []}


# ====================================================================== HVAC
class _Hvac:
    def __init__(self, h: House):
        self.h = h
        self.V = h.mep["hvac"]

    def design(self) -> dict:
        h = self.h
        V = self.V
        cond = {rid: r for rid, r in h.rooms.items() if not r.get("outbuilding")}
        sq = {rid: (lambda x0, y0, x1, y1: (x1 - x0) * (y1 - y0))(*h.rect(rid)) for rid in cond}
        total_sq = sum(sq.values())
        above = sum(a for rid, a in sq.items() if h.rooms[rid]["level"] != "B")
        below = total_sq - above
        hb = V["heat_btu_per_sqft"]
        heat = above * hb["above_grade"] + below * hb["below_grade"]
        tons = max(1.5, round((above + 0.25 * below) / V["cool_sqft_per_ton"] * 2) / 2)
        cfm_total = tons * V["cfm_per_ton"]
        hw: dict = {}

        def add(pid, n=1):
            hw[pid] = hw.get(pid, 0) + n

        regs, returns, issues = [], [], []
        caps = sorted((int(k), v) for k, v in V["branch_cfm_by_dia"].items())
        # rooms that get supply: everything conditioned except closets/pantry/linen and the stair halls under 40 sqft
        served = {rid: a for rid, a in sq.items() if h.rooms[rid]["finish"] != "closet" and a >= 20}
        tot_served = sum(served.values())
        for rid, a in served.items():
            cfm = cfm_total * a / tot_served
            n = max(1, math.ceil(cfm / 130))
            per = cfm / n
            dia = next((d for d, c in caps if c >= per), caps[-1][0])
            wins = [o for o in h.openings if o["room"] == rid and o["type"].startswith("window")]
            lv = h.rooms[rid]["level"]
            for i in range(n):
                if wins:
                    o = wins[i % len(wins)]
                    a0, b0, *_ = h.opening_span(o)
                    x0, y0, *_ = h.rect(rid)
                    cx0, cy0, cx1, cy1 = h.clear(rid)
                    mid = (a0 + b0) / 2
                    s = o["side"]
                    x, y = (x0 + mid, cy0 + 0.5 if s == "front" else cy1 - 0.5) if s in ("front", "back") else ((cx0 + 0.5 if s == "left" else cx1 - 0.5), y0 + mid)
                    where = f"under {o['id']}"
                else:
                    cx0, cy0, cx1, cy1 = h.clear(rid)
                    x, y = (cx0 + cx1) / 2, cy0 + 0.6
                    where = "front wall"
                kind = "hvac_register_floor_4x10" if lv != "B" else "hvac_register_ceiling_6x10"
                regs.append({"id": f"SR-{rid}-{i + 1}", "room": rid, "level": lv, "x": round(x, 3), "y": round(y, 3), "cfm": round(per, 1),
                             "branch_dia_in": dia, "register": kind, "where": where})
                add(kind)
                add("hvac_boot_floor_4x10" if lv != "B" else "hvac_boot_ceiling_6")
                add(f"hvac_round_duct_{dia}" if dia in (6, 8) else "hvac_round_duct_6", 15 if lv == "B" else 25)
                add("hvac_takeoff_starting_collar")
                add("hvac_damper_manual")
                add("hvac_elbow_round_adjustable", 2)
                add("hvac_duct_hanger_strap", 3)
        # returns: one central per level, transfer grilles from every bedroom (door undercut alone is not enough)
        central = {"B": "b_rec", "L1": "l1_entry", "L2": "l2_hall"}             # Starter Home names; other plans: the level's hall
        for lv in h.levels:
            rid = central.get(lv) if central.get(lv) in h.rooms else next(
                (r for r in h.rooms if h.rooms[r]["level"] == lv and h.rooms[r]["finish"] in ("hall", "public")), None)
            if rid is None:
                continue
            returns.append({"id": f"RR-{lv}", "room": rid, "level": lv, "grille": "hvac_return_filter_grille_20x25", "path": "panned_joist_to_return_trunk"})
            add("hvac_return_filter_grille_20x25")
        for rid in h.rooms:
            if "bed" in h.rooms[rid]["finish"]:
                returns.append({"id": f"RT-{rid}", "room": rid, "level": h.rooms[rid]["level"], "grille": "hvac_transfer_grille_jump", "path": "jump_duct_to_hall"})
                add("hvac_transfer_grille_jump", 2)
        add("hvac_furnace_96_60k")
        add("hvac_evap_coil_3ton")
        add("hvac_condenser_3ton")
        add("hvac_condenser_pad")
        add("hvac_thermostat_smart")
        add("hvac_plenum_supply")
        add("hvac_plenum_return")
        add("hvac_trunk_rect_8x16", 4)
        add("hvac_trunk_rect_8x12", 2)
        add("hvac_lineset_3_8_7_8")
        add("hvac_line_cover")
        add("hvac_condensate_pump")
        add("hvac_condensate_trap")
        add("hvac_pvc_flue_intake_kit")
        add("hvac_concentric_vent")
        add("hvac_dryer_vent_hood")
        add("hvac_foil_tape", 4)
        add("hvac_mastic", 2)
        add("hvac_humidifier_bypass")
        # bath exhaust + range hood ducts to the outside
        for p in h.placements():
            if p["product"].startswith("hvac_bath_fan"):
                add("hvac_round_duct_6" if False else "hvac_flex_duct_6", 1)
        # checks: furnace size vs heat load, thermostat placement (interior wall, 54 in AFF)
        hv = h.d["systems"]["hvac"]                                    # a plan may size its own furnace (e.g. a 1950s 40k 65 % unit)
        btu_out = hv.get("furnace_btu", h.mep["gas"]["btu"]["furnace"]) * hv.get("furnace_afue", V["furnace_afue"])
        if btu_out < heat * 0.9:
            issues.append(("MANUAL_J", "furnace", f"{btu_out:.0f} btu/h out < load {heat:.0f}"))
        if btu_out > heat * 1.4:
            issues.append(("MANUAL_S", "furnace", f"{btu_out:.0f} btu/h oversized for {heat:.0f}"))
        # dryer vent equivalent length: from the dryer to the back wall
        dry = next((p for p in h.placements() if p["product"] == "home_dryer"), None)
        if dry:
            L = abs(h.footprint()[3] - dry["y"]) + 2 + 2 * V["dryer_vent_elbow_equiv_ft"]
            if L > V["dryer_vent_max_equiv_ft"]:
                issues.append(("M1502.4.5", "dryer vent", f"{L:.0f} ft equivalent"))
        return {"tons": tons, "cfm_total": cfm_total, "heat_load_btu": round(heat), "furnace_out_btu": round(btu_out),
                "registers": regs, "returns": returns, "thermostat": {"room": h.d["systems"]["hvac"]["thermostat_room"], "aff_in": V["thermostat_aff_in"]},
                "hardware": hw, "issues": issues}


# ====================================================================== smart home
class SmartHome:
    """Event -> condition -> action engine over the house's devices. State is a dict; time is minutes since midnight."""

    def __init__(self, house: House, now_min: int = 12 * 60, sun: tuple = (7 * 60, 17 * 60)):
        self.h = house
        S = house.smart["starter_home"]
        self.devices = {d["id"]: dict(d) for d in S["devices"]}
        self.autos = S["automations"]
        self.scenes = S["scenes"]
        self.classes = house.smart["device_classes"]
        self.state: dict = {}
        for did, d in self.devices.items():
            self.state[did] = dict(self.classes.get(d["class"], {}).get("state", {"on": False} if d["class"] == "clap" else {}))
            self.state[did].update(d.get("initial", {}))
        self.state.setdefault("irrigation", {})
        for z in house.mep["irrigation"]["zones"]:
            self.state[f"irrigation.{z['id']}"] = {"open": False}
        self.state["rain_sensor"] = "dry"
        self.mode = "home"
        self.now = now_min
        self.sunrise, self.sunset = sun
        self.timers: list = []  # (due_min, action)
        self.log: list = []
        self.home = True
        self.day = "mon"

    # ------------------------------------------------------------ helpers
    def lights(self) -> list[str]:
        return [d for d, v in self.devices.items() if v["class"] in ("on_off", "dimmable", "clap") and d != "sw_porch" or d == "sw_porch"]

    def _set(self, target: str, key: str, val):
        if target == "all_lights":
            for d in self.lights():
                if self.devices[d]["class"] in ("on_off", "dimmable", "clap"):
                    self.state[d]["on"] = val if key == "on" else self.state[d].get("on")
            return
        tgt = target.split(".load")[0]
        if tgt not in self.state:
            self.state[tgt] = {}
        if isinstance(self.state[tgt], dict):
            self.state[tgt][key] = val

    def do(self, action: dict, src: str = ""):
        (verb, arg), = action.items() if len(action) == 1 else [(k, v) for k, v in action.items() if k != "for_min"][:1]
        self.log.append((self.now, src, verb, arg))
        if verb == "turn_on":
            self._set(arg, "on", True)
        elif verb == "turn_off":
            self._set(arg, "on", False)
        elif verb == "toggle":
            self._set(arg, "on", not self.state.get(arg, {}).get("on", False))
        elif verb == "set_level":
            d, lvl = arg
            self._set(d, "level", lvl)
            self._set(d, "on", lvl > 0)
        elif verb == "set_thermostat":
            for k, v in arg.items():
                self.state["tstat"][k] = v
        elif verb == "lock":
            self._set(arg, "locked", True)
        elif verb == "close":
            if arg == "garage_door" and self.state.get("garage_beam_blocked"):
                self.log.append((self.now, src, "refused", "garage photo-eye blocked"))
                return
            self._set(arg, "open", False)
            if arg == "shade_family":
                self._set(arg, "position", 0)
        elif verb == "open":
            self._set(arg, "open", True)
            if "for_min" in action:
                self.timers.append((self.now + action["for_min"], {"close": arg}))
            if arg == "shade_family":
                self._set(arg, "position", 100)
        elif verb == "scene":
            for a in self.scenes[arg]:
                self.do(a, f"scene:{arg}")
        elif verb == "set_mode":
            self.mode = arg
        elif verb in ("notify", "chime"):
            pass
        elif verb == "unlock_manual_only":
            pass

    def _cond(self, c: dict) -> bool:
        (k, v), = c.items()
        if k == "mode_is":
            return self.mode == v
        if k == "sun_below_horizon":
            return (not (self.sunrise <= self.now < self.sunset)) == v
        if k == "state_is":
            d, val = v
            return self.state.get(d) == val
        if k == "day_of_week":
            return self.day in v
        if k == "someone_home":
            return self.home == v
        return True

    def _run(self, a: dict):
        if all(self._cond(c) for c in a.get("conditions", [])):
            acts = a["actions"]
            for i, act in enumerate(acts):
                if "delay" in act:
                    dl = act["delay"]
                    mins = 5 if dl == "timeout" else int(str(dl).rstrip("s")) / 60
                    t = self.now
                    for later in acts[i + 1:]:
                        self.timers.append((t + mins, later))
                    return
                self.do(act, a["id"])

    # ------------------------------------------------------------ inputs
    def event(self, dev, ev):
        for a in self.autos:
            tr = a["trigger"].get("device_event")
            if tr:
                devs = tr[0] if isinstance(tr[0], list) else [tr[0]]
                if dev in devs and ev == tr[1]:
                    self._run(a)

    def clap(self, room: str, claps: list[float], db: float = 80.0):
        """Raw clap impulses (seconds) -> a double-clap event when two land within 1.0 s, each over 70 dB."""
        if db < 70:
            return False
        for a, b in zip(claps, claps[1:]):
            if 0.1 <= b - a <= 1.0:
                dev = next((d for d, v in self.devices.items() if v["class"] == "clap" and v["room"] == room), None)
                if dev:
                    self.event(dev, "clap_double")
                    return True
        return False

    def voice(self, phrase):
        for a in self.autos:
            if a["trigger"].get("voice") == phrase:
                self._run(a)

    def button(self, name):
        for a in self.autos:
            if a["trigger"].get("button") == name:
                self._run(a)

    def presence(self, arrive: bool):
        self.home = arrive
        key = "presence_arrive" if arrive else "presence_leave"
        for a in self.autos:
            if key in a["trigger"]:
                self._run(a)

    def advance(self, minutes: float):
        end = self.now + minutes
        while True:
            due = sorted([t for t in self.timers if t[0] <= end], key=lambda t: t[0])
            # time / sun triggers between now and end
            evs = []
            for a in self.autos:
                tr = a["trigger"]
                if "time" in tr:
                    hh, mm = map(int, tr["time"].split(":"))
                    t = hh * 60 + mm
                    if self.now < t <= end:
                        evs.append((t, a))
                if "sunset" in tr:
                    t = self.sunset + tr["sunset"].get("offset_min", 0)
                    if self.now < t <= end:
                        evs.append((t, a))
            nxt = sorted([(t[0], "timer", t) for t in due] + [(t, "auto", a) for t, a in evs], key=lambda e: e[0])
            if not nxt:
                break
            t, kind, obj = nxt[0]
            self.now = t
            if kind == "timer":
                self.timers.remove(obj)
                self.do(obj[1], "timer")
            else:
                self._run(obj)
                # do not re-fire the same time trigger in this window
                end_guard = self.now
                self.now = end_guard
                if kind == "auto":
                    self.autos = [a for a in self.autos]  # no-op, fired once per crossing
                    self.now = t + 1e-6
        self.now = end

    # ------------------------------------------------------------ rule checks R1-R6
    def issues(self) -> list:
        out = []
        h = self.h
        E = h.electrical()
        devs = E["devices"]
        hub = self.devices.get("hub")
        pos = {}
        for did, d in self.devices.items():
            rid = d["room"]
            if rid in h.rooms:
                x0, y0, x1, y1 = h.rect(rid)
                pos[did] = ((x0 + x1) / 2, (y0 + y1) / 2, h.floor_z_in(h.rooms[rid]["level"]) * IN + 4)
            elif rid == "exterior":
                pos[did] = (17.0, -1.0, 4.0)
        for did, d in self.devices.items():
            if d["room"] not in h.rooms and d["room"] not in ("exterior", "all"):
                out.append(("SMART_ROOM", did, f"unknown room {d['room']}"))
        # R1 smart switches need a neutral in the box
        for did, d in self.devices.items():
            if d["class"] in ("on_off", "dimmable", "fan") and d["room"] in h.rooms:
                sws = [s for s in devs if s["kind"] == "switch" and s["room"] == d["room"]]
                if sws and not all(s.get("neutral") for s in sws):
                    out.append(("SMART_R1", did, "no neutral in the switch box"))
                if not sws and d.get("load") != "porch_lights":
                    out.append(("SMART_R1", did, f"no switch box in {d['room']} to replace"))
        # R3 mesh reach: BFS over mains-powered repeaters
        mains = {did for did, d in self.devices.items() if d["class"] in ("on_off", "dimmable", "fan", "hub", "thermostat", "garage_door", "valve", "doorbell", "clap", "cover")}
        hop = h.smart["hub"]["mesh_hop_ft"]
        maxh = h.smart["hub"]["max_hops"]
        dist = {"hub": 0}
        frontier = ["hub"]
        while frontier:
            nf = []
            for a in frontier:
                if a not in mains and a != "hub":
                    continue
                for b in pos:
                    if b in dist or a not in pos:
                        continue
                    if math.dist(pos[a], pos[b]) <= hop:
                        dist[b] = dist[a] + 1
                        nf.append(b)
            frontier = nf
        for did in pos:
            if did != "hub" and dist.get(did, 99) > maxh:
                out.append(("SMART_R3", did, f"{dist.get(did, 'unreachable')} hops from the hub"))
        # R4 no automation turns off or disables a life-safety device
        for a in self.autos:
            for act in a["actions"]:
                if any(str(v).startswith("smoke") for v in act.values()) and ("turn_off" in act or "close" in act):
                    out.append(("SMART_R4", a["id"], "touches a smoke alarm"))
                if "unlock" in act:
                    out.append(("SMART_R4", a["id"], "automatic unlock"))
        return out
