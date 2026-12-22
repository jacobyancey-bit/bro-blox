"""
Retail catalog expander (retail rules RT1-RT6): retail_standards.json -> every SKU (type x make x model options) and the
geometry products the factories build. Pure Python (no bpy) so the plant (scripts/plant.py) and the Blender factories
share one expansion.

    skus()               -> list of SKU dicts (sku, type, department, make, model, name, product, factory, spec, palette)
    geometry_products()  -> {product_id: {"factory", "kind", ...dims in inches}}  one geometry per container/shape class
    product(pid)         -> one geometry product's params (KeyError if the SSOT does not define it)

RT2: makes never fork geometry - a make is a material variant (palette) on the shared product; models are option sets.
"""
from __future__ import annotations

import re
from functools import lru_cache

import standards

MM = 1 / 25.4


def _code(make_id: str) -> str:
    parts = make_id.split("_")
    return "".join(p[0] for p in parts).upper() if len(parts) > 1 else make_id[:3].upper()


def _tok(s) -> str:
    return re.sub(r"[^A-Z0-9]+", "", str(s).upper())


def _sel(want, have):
    """'*' -> all of `have` (in SSOT order); a list -> its members that exist in `have`."""
    have = list(have)
    return have if want in ("*", None) else [x for x in have if x in want]


def container(key: str) -> tuple[str, dict]:
    c = standards.retail()["containers"]
    for group, items in c.items():
        if not group.startswith("_") and key in items:
            return group, items[key]
    raise KeyError(f"container {key!r} not in retail_standards.json containers")


# --------------------------------------------------------------------------- per-type expanders
def _bulbs(t, makes):
    L = standards.retail()["lighting"]
    out = []
    for mid, cfg in t["makes"].items():
        for tech in cfg["tech"]:
            tk = L["technologies"][tech]
            for shape in _sel(cfg.get("shapes", "*"), L["shapes"]):
                sh = L["shapes"][shape]
                tube = sh["profile"] == "tube"
                if "shapes" in tk and shape not in tk["shapes"]:
                    continue
                if tube and tech not in ("led", "fluorescent"):
                    continue
                for style in [s for s in tk["styles"] if s in cfg["styles"]]:
                    st = L["styles"][style]
                    if st["shapes"] != "*" and shape not in st["shapes"]:
                        continue
                    ccts = ["tunable"] if st.get("smart") else ([tk["cct_fixed"]] if "cct_fixed" in tk else cfg["cct"])
                    for eq in sh["equivalents_w"]:
                        lm = L["lumens_for_equivalent_w"][str(eq)]
                        eff = tk.get("tube_efficacy_lm_w", tk["efficacy_lm_w"]) if tube else tk["efficacy_lm_w"]
                        for cct in ccts:
                            cname = "Tunable Color" if cct == "tunable" else L["cct_k"][str(cct)]
                            model = f"{_code(mid)}-{shape}-{lm}-{'RGB' if cct == 'tunable' else str(cct)[:2] + 'K'}-{_tok(style)[:2]}{_tok(tech)[:3]}"
                            out.append({
                                "type": "light_bulb", "make": mid, "model": model,
                                "name": f"{makes[mid]['name']} {shape} {eq}W-equivalent {cname} {style.replace('_', ' ')} {tech}",
                                "product": t["product_id"].format(shape=shape.lower(), base=sh["base"].lower()),
                                "spec": {"shape": shape, "base": sh["base"], "tech": tech, "style": style, "cct_k": cct,
                                         "lumens": lm, "equivalent_w": eq, "watts": round(lm / eff, 1),
                                         "life_h": tk["life_h"], "packs": cfg["packs"]}})
    return out


def _batteries(t, makes):
    B = standards.retail()["batteries"]
    out = []
    for mid, cfg in t["makes"].items():
        for chem in cfg["chem"]:
            ch = B["chemistries"][chem]
            for size in _sel(cfg.get("sizes", "*"), ch["sizes"]):
                mah, g = ch["sizes"][size]
                sz = B["sizes"][size]
                # IEC 60086 designation: [cells] + chemistry letter + size (LR6, FR6, HR6, 6LR61); coin cells carry it whole
                iec = size if chem == "lithium_coin" else f"{sz.get('cells', '') or ''}{ch['prefix']}{sz['iec']}"
                out.append({"type": "battery", "make": mid, "model": f"{_code(mid)}-{_tok(size)}-{_tok(chem)[:4]}",
                            "name": f"{makes[mid]['name']} {size} {chem.replace('_', ' ')} battery",
                            "product": t["product_id"].format(size=size.lower()),
                            "spec": {"size": size, "iec": iec, "chemistry": chem, "v": ch["v"], "mah": mah, "mass_g": g,
                                     "rechargeable": bool(ch.get("rechargeable")), "packs": cfg["packs"]}})
    return out


def _contents(tid, t, makes):
    out = []
    for mid, cfg in t["makes"].items():
        for cname in _sel(cfg.get("contents", "*"), t["contents"]):
            c = t["contents"][cname]
            conts = c.get("containers") or [c.get("can") or c.get("box") or c["container"]]
            for cont in conts:
                group, spec = container(cont)
                for flav in c.get("flavors", ["plain"]):
                    out.append({"type": tid, "make": mid,
                                "model": f"{_code(mid)}-{_tok(cname)[:6]}-{_tok(flav)[:6]}-{_tok(cont)[-6:]}",
                                "name": f"{makes[mid]['name']} {cname.replace('_', ' ')} - {flav.replace('_', ' ')} ({cont.replace('_', ' ')})",
                                "product": t["product_id"].format(container=cont),
                                "spec": {"content": cname, "flavor": flav, "container": cont, "container_group": group,
                                         **({"net_oz": c["net_oz"]} if "net_oz" in c else {}),
                                         **({"fl_oz": spec["fl_oz"]} if "fl_oz" in spec else {})}})
    return out


def _tableware(t, makes):
    T = standards.retail()["tableware"]
    out = []
    for mid, cfg in t["makes"].items():
        for piece in _sel(cfg.get("pieces", "*"), T["pieces"]):
            flat = T["pieces"][piece]["kind"] == "spoon"
            material = T["flatware_material"] if flat else cfg["material"]
            for glaze in (["brushed"] if flat else cfg["glazes"]):
                out.append({"type": "tableware", "make": mid, "model": f"{_code(mid)}-{_tok(piece)[:5]}-{_tok(glaze)[:6]}",
                            "name": f"{makes[mid]['name']} {piece} - {glaze.replace('_', ' ')} {material.replace('_', ' ')}",
                            "product": t["product_id"].format(piece=piece),
                            "spec": {"piece": piece, "material": material, "glaze": glaze, "rgba": t["glazes"][glaze],
                                     **({"capacity_fl_oz": T["pieces"][piece]["capacity_fl_oz"]} if "capacity_fl_oz" in T["pieces"][piece] else {})}})
    return out


LINEN_ITEMS = {   # category -> (standards table, product-id key fn); one geometry per standard size class (RT2)
    "sheet_set": "mattress_in", "duvet": "duvet_for", "pillow": "pillow_in", "towel": "towel_in",
    "curtain": "curtain_panel", "rug": "rug_ft", "tablecloth": "tablecloth_in"}


def _linen_sizes(cat):
    L = standards.retail()["linen"]
    if cat == "curtain":
        return [str(n) for n in L["curtain_panel"]["lengths_in"]]
    return list(L[LINEN_ITEMS[cat]])


def _linen(t, makes):
    out = []
    for mid, cfg in t["makes"].items():
        for cat in _sel(cfg.get("items", "*"), {k: 1 for k in LINEN_ITEMS}):
            fiber = "cotton" if cat == "towel" and cfg["fiber"] == "linen" else cfg["fiber"]   # towels are terry cotton
            for size in _linen_sizes(cat):
                for cw in cfg["colorways"]:
                    item = {"sheet_set": "sheets"}.get(cat, cat)
                    out.append({"type": "linen", "make": mid,
                                "model": f"{_code(mid)}-{_tok(cat)[:4]}-{_tok(size)[:8]}-{_tok(cw)[:6]}",
                                "name": f"{makes[mid]['name']} {cat.replace('_', ' ')} {size.replace('_', ' ')} - {cw.replace('_', ' ')} {fiber}",
                                "product": t["product_id"].format(item=f"{item}_{size}"),
                                "spec": {"category": cat, "size": size, "fiber": fiber, "weave": cfg["weave"], "colorway": cw,
                                         "rgba": t["colorways"][cw]}})
    return out


def _linen_geometry(sp):
    """Dims (in), fit and mass from the linen SSOT: sheets/duvets derive from the mattress they serve (interface fit)."""
    L = standards.retail()["linen"]
    cat, size, g = sp["category"], sp["size"], {"kind": "linen", "category": sp["category"], "size": sp["size"]}
    m2 = lambda w, l: w * l * 0.00064516  # noqa: E731  (in^2 -> m^2)
    if cat == "sheet_set":
        w, l = L["mattress_in"][size]
        pk = L["sheet_pocket_in"]
        fitted = (w + 2 * pk, l + 2 * pk)
        dp = L["mattress_depth_in"]
        flat = (w + 2 * (dp + 3), l + dp + 10)       # side drop + tuck, head fold-over (queen -> 90 x 102, US standard)
        g.update(fits_mattress_in=[w, l], fitted_in=list(fitted), flat_in=list(flat), fold_in=L["fold"]["sheet_set"],
                 layers=8 + w // 20, gsm=L["gsm"]["percale"], area_m2=round(m2(*fitted) + m2(*flat), 3))
    elif cat == "duvet":
        w, l = L["mattress_in"][L["duvet_for"][size]]
        d = L["duvet_drop_in"]
        g.update(fits_mattress_in=[w, l], cover_in=[w + 2 * d, l + d], fold_in=L["fold"]["duvet"], layers=6,
                 gsm=L["gsm"]["duvet"], area_m2=round(m2(w + 2 * d, l + d), 3))
    elif cat == "pillow":
        w, l = L["pillow_in"][size]
        g.update(pillow_in=[w, l], loft_in=L["pillow_loft_in"], gsm=L["gsm"]["pillow_total"], area_m2=round(2 * m2(w, l), 3))
    elif cat == "towel":
        w, l = L["towel_in"][size]
        n = L["towel_stack"][size]
        fw = L["fold"]["towel_fold"]
        g.update(towel_in=[w, l], stack=n, folded_in=[round(w / fw[0], 2), round(l / fw[1], 2)], gsm=L["gsm"]["towel_plush"],
                 area_m2=round(n * m2(w, l), 3), fold_layers=fw[0] * fw[1])
    elif cat == "curtain":
        C = L["curtain_panel"]
        g.update(panel_in=[C["width_in"], int(size)], rod_pocket_in=C["rod_pocket_in"], gsm=L["gsm"]["curtain"],
                 area_m2=round(m2(C["width_in"], int(size)), 3))
    elif cat == "rug":
        w, l = L["rug_ft"][size]
        g.update(rug_in=[w * 12, l * 12], pile_in=L["rug_pile_in"], gsm=L["gsm"]["rug_pile"], area_m2=round(m2(w * 12, l * 12), 3))
    elif cat == "tablecloth":
        w, l = L["tablecloth_in"][size]
        g.update(cloth_in=[w, l], round=size.startswith("round"), fold_in=L["fold"]["tablecloth"], layers=12,
                 gsm=L["gsm"]["tablecloth"], area_m2=round(m2(w, l) * (0.785 if size.startswith("round") else 1), 3))
    g["mass_lb"] = round(g["gsm"] * g["area_m2"] / 453.592, 3)
    return g


def _models(tid, t, makes):
    out = []
    for mid in t["makes"]:
        for m in t["models"]:
            for ln in m["len_ft"]:
                out.append({"type": tid, "make": mid, "model": f"{_code(mid)}-EXT-{m['awg']}-{ln}",
                            "name": f"{makes[mid]['name']} {ln} ft {m['awg']}/3 extension cord ({m['amps']} A, NEMA 5-15)",
                            "product": t["product_id"].format(awg=m["awg"]),
                            "spec": {"awg": m["awg"], "conductors": 3, "amps": m["amps"], "length_ft": ln, "plug": "NEMA 5-15P"}})
    return out


@lru_cache(maxsize=None)
def _skus() -> tuple:
    R = standards.retail()
    makes = {k: v for k, v in R["makes"].items() if not k.startswith("_")}
    out = []
    for tid, t in R["types"].items():
        if tid.startswith("_"):
            continue
        if tid == "light_bulb":
            rows = _bulbs(t, makes)
        elif tid == "battery":
            rows = _batteries(t, makes)
        elif tid == "tableware":
            rows = _tableware(t, makes)
        elif tid == "linen":
            rows = _linen(t, makes)
        elif "models" in t:
            rows = _models(tid, t, makes)
        else:
            rows = _contents(tid, t, makes)
        for r in rows:
            r.update({"sku": f"RTL-{r['model']}", "department": t["department"], "factory": t["factory"],
                      "make_name": makes[r["make"]]["name"], "tier": makes[r["make"]]["tier"],
                      "palette": makes[r["make"]]["palette"]})
            out.append(r)
    seen = {}
    for r in out:                                          # model codes must be unique (RT3)
        if r["sku"] in seen:
            raise ValueError(f"duplicate retail SKU {r['sku']}: {seen[r['sku']]} / {r['name']}")
        seen[r["sku"]] = r["name"]
    return tuple(out)


def skus() -> list[dict]:
    return [dict(r) for r in _skus()]


# --------------------------------------------------------------------------- geometry products
def _geometry(pid: str, row: dict) -> dict:
    R = standards.retail()
    sp = row["spec"]
    if row["type"] == "light_bulb":
        L = R["lighting"]
        sh, base = L["shapes"][sp["shape"]], L["bases"][sp["base"]]
        g = {"kind": "bulb", "shape": sp["shape"], "profile": sh["profile"], "d_in": standards.ansi_diameter_in(sp["shape"]),
             "base": sp["base"], "base_spec": base}
        g["mol_in" if "mol_in" in sh else "length_in"] = sh.get("mol_in", sh.get("length_in"))
        return g
    if row["type"] == "battery":
        sz = R["batteries"]["sizes"][sp["size"]]
        return {"kind": "battery", "size": sp["size"], "shape": sz["shape"],
                **{k.replace("_mm", "_in"): round(v * MM, 4) for k, v in sz.items() if k.endswith("_mm")}}
    if row["type"] == "extension_cord":
        H = R["hardware"]
        a = str(sp["awg"])
        return {"kind": "ext_cord", "awg": sp["awg"], "jacket_od_in": H["cord_jacket"]["od_in"][a],
                "jacket_rgba": H["cord_jacket"]["rgba"][a], "coil": H["coil"], "nema": H["nema_5_15"]}
    if row["type"] == "tableware":
        T = R["tableware"]
        pc = dict(T["pieces"][sp["piece"]])
        if pc.get("well_fits"):                         # saucer well = the foot of the piece it carries (interface fit)
            fit = T["pieces"][pc["well_fits"]]
            pc["well_d_in"] = round(fit["od_in"] * fit["foot_frac"], 4)
        return {**pc, "piece": sp["piece"], "materials": T["materials"]}
    if row["type"] == "linen":
        return _linen_geometry(sp)
    group, spec = container(sp["container"])
    if group == "cans":
        d, h = standards.can_code(sp["container"])
        return {"kind": "can", "code": sp["container"], "d_in": d, "h_in": h, "style": spec.get("style", "food")}
    if group == "beverage" and spec["shape"] == "bev_can":
        d, h = standards.can_code(f"{spec['body_code']}x{spec['h_code']}")
        return {"kind": "bev_can", "d_in": d, "h_in": h, "end_d_in": standards.can_code(f"{spec['end_code']}x000")[0], "fl_oz": spec["fl_oz"]}
    return {"kind": {"beverage": "pet_bottle", "boxes": "box", "jugs": "jug", "cartons": "carton", "rolls": "roll"}[group],
            **{k: v for k, v in spec.items() if k != "shape"}}


@lru_cache(maxsize=None)
def _products() -> dict:
    out: dict[str, dict] = {}
    for r in _skus():
        p = out.get(r["product"])
        if p is None:
            p = out[r["product"]] = {"factory": r["factory"], **_geometry(r["product"], r), "skus": 0, "makes": [],
                                      "rep": dict(r["spec"])}   # first SKU = representative for mass / defaults
        p["skus"] += 1
        if r["make"] not in p["makes"]:
            p["makes"].append(r["make"])
    return out


def geometry_products(factory: str | None = None) -> dict[str, dict]:
    return {k: dict(v) for k, v in _products().items() if factory in (None, v["factory"])}


def product(pid: str) -> dict:
    return dict(_products()[pid])


def palettes(pid: str) -> dict[str, list]:
    """Material variants for one geometry product: make id -> palette (RT2)."""
    m = standards.retail()["makes"]
    return {mk: m[mk]["palette"] for mk in _products()[pid]["makes"]}
