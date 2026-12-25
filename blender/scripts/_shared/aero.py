"""
Light-aircraft model (pure Python, no Blender) from assets/standards/aero_standards.json.

One function chain shared by the airframe factory (geometry) and the Plant tests (physics), so the aircraft you see is
the aircraft whose wing loading, stall speed and CG are checked:
  naca4()        NACA 4-digit section coordinates (Report 460 closed form)
  planform()     root/tip chord from span, area and taper; MAC and its spanwise station
  tail()         horizontal/vertical tail areas from the tail volume coefficients and the tail arm
  layout()       component masses + stations; wing leading-edge station solved so the loaded CG sits at 25% MAC
  cg_mac()       CG as a fraction of MAC for a loading case (empty / pilot only / full)
  stall_kt()     Vs = sqrt(2W / (rho S CLmax))
Frame: x from the nose aft (ft), z up from the fuselage centreline.
"""
from __future__ import annotations

import json
import math
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


@lru_cache(maxsize=None)
def spec() -> dict:
    return json.loads((ROOT / "assets/standards/aero_standards.json").read_text(encoding="utf-8"))


def aircraft(aid: str) -> dict:
    return dict(spec()["aircraft"][aid], id=aid)


# --------------------------------------------------------------------------- airfoils
def naca4(code: str, n: int = 24, closed_te: bool = True) -> list[tuple[float, float]]:
    """Closed loop (x, z) for chord 1: upper surface TE -> LE, lower LE -> TE (cosine spacing)."""
    m, p, t = int(code[0]) / 100, int(code[1]) / 10, int(code[2:]) / 100
    a4 = -0.1036 if closed_te else -0.1015
    up, lo = [], []
    for i in range(n + 1):
        x = (1 - math.cos(math.pi * i / n)) / 2
        yt = 5 * t * (0.2969 * math.sqrt(x) - 0.126 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 + a4 * x ** 4)
        if m and x < p:
            yc, dy = m / p ** 2 * (2 * p * x - x * x), 2 * m / p ** 2 * (p - x)
        elif m:
            yc, dy = m / (1 - p) ** 2 * ((1 - 2 * p) + 2 * p * x - x * x), 2 * m / (1 - p) ** 2 * (p - x)
        else:
            yc, dy = 0.0, 0.0
        th = math.atan(dy)
        up.append((x - yt * math.sin(th), yc + yt * math.cos(th)))
        lo.append((x + yt * math.sin(th), yc - yt * math.cos(th)))
    return up[::-1] + lo[1:-1]           # TE(upper) .. LE .. lower, TE point shared -> closed ring


# --------------------------------------------------------------------------- sizing
def planform(ac: dict) -> dict:
    b, S, lam = ac["span_ft"], ac["area_ft2"], ac["taper"]
    cr = 2 * S / (b * (1 + lam))
    ct = lam * cr
    mac = 2 / 3 * cr * (1 + lam + lam ** 2) / (1 + lam)
    y_mac = b / 6 * (1 + 2 * lam) / (1 + lam)
    return {"cr": cr, "ct": ct, "mac": mac, "y_mac": y_mac, "ar": b * b / S}


def tail(ac: dict) -> dict:
    pf = planform(ac)
    L = ac["length_ft"]
    arm = 0.55 * L if not ac.get("boom") else 0.6 * L          # wing 25% MAC -> tail 25% MAC
    sh = ac["vh"] * ac["area_ft2"] * pf["mac"] / arm
    sv = ac["vv"] * ac["area_ft2"] * ac["span_ft"] / arm
    bh = math.sqrt(4.2 * sh)                                     # horizontal tail AR ~ 4.2
    hv = math.sqrt(1.5 * sv)                                     # vertical tail AR ~ 1.5 (height)
    return {"arm": arm, "sh": sh, "sv": sv, "bh": bh, "ch": sh / bh, "hv": hv, "cv": sv / hv}


def _masses(ac: dict) -> dict:
    S = spec()
    mf = S["mass_fractions"]
    eng = S["engines"][ac["engine"]]["dry_lb"] * mf["engine_install_factor"] if ac.get("engine") else 0.0
    rest = ac["empty_lb"] - eng
    return {"engine": eng, **{k: rest * v[0] for k, v in mf["rest"].items()}}


def full_fuel_lb(ac: dict) -> float:
    """Fuel for the 'full' case: all seats filled, fuel topped up only to MTOW (real 4-seaters trade fuel for people)."""
    S = spec()
    return max(0.0, min(ac["fuel_gal"] * S["fuel_lb_gal"], ac["mtow_lb"] - ac["empty_lb"] - ac["seats"] * S["person_lb"]))


def layout(ac: dict) -> dict:
    """Stations (ft from nose). The wing leading edge is placed so the CG range between pilot-only and full load is
    centred on 25% MAC (the designer's choice that keeps both flyable cases inside the band)."""
    S = spec()
    mf = S["mass_fractions"]
    L, pf = ac["length_ft"], planform(ac)
    m = _masses(ac)
    st = {k: (v[1] * L if v[1] != "wing" else None) for k, v in mf["rest"].items()}
    st["engine"] = (mf["pusher_engine_station"] if ac.get("pusher") else mf["engine_station"]) * L
    people = [(S["person_lb"], mf["seat_rows"][min(i // 2, 1)] * L) for i in range(ac["seats"])]
    fuel = full_fuel_lb(ac)
    # x_mac_le: CG(full) = x_le + 0.25 mac, with wing + fuel at x_le + 0.4 mac / 0.35 mac
    fixed = sum(m[k] * st[k] for k in m if st.get(k) is not None) + sum(w * x for w, x in people)
    wfix = sum(m[k] for k in m if st.get(k) is not None) + sum(w for w, _ in people)
    W = wfix + m["wing"] + fuel
    # solve (fixed + m_w (x + 0.4c) + f (x + 0.35c)) / W = x + 0.25c  for x:
    #   x (W - m_w - f) = fixed + 0.4c m_w + 0.35c f - 0.25c W
    c = pf["mac"]
    x_full = (fixed + 0.4 * c * m["wing"] + 0.35 * c * fuel - 0.25 * c * W) / (W - m["wing"] - fuel)
    # pilot-only case with the same equation (pilot + empty), then centre the range on 25% MAC
    pfix = sum(m[k] * st[k] for k in m if st.get(k) is not None) + people[0][0] * people[0][1]
    pw = sum(m[k] for k in m if st.get(k) is not None) + people[0][0]
    x_pilot = (pfix + 0.4 * c * m["wing"] - 0.25 * c * (pw + m["wing"])) / pw
    x_le = (x_full + x_pilot) / 2
    st["wing"] = x_le + 0.4 * pf["mac"]
    return {"masses": m, "stations": st, "people": people, "fuel_lb": fuel, "x_mac_le": x_le, "mac": pf["mac"]}


def cg_mac(ac: dict, case: str = "full") -> float:
    lo = layout(ac)
    m, st = lo["masses"], lo["stations"]
    items = [(m[k], st[k]) for k in m]
    if case in ("pilot", "full"):
        items += lo["people"][:1] if case == "pilot" else lo["people"]
    if case == "full":
        items.append((lo["fuel_lb"], lo["x_mac_le"] + 0.35 * lo["mac"]))   # MTOW-limited fuel
    W = sum(w for w, _ in items)
    x = sum(w * s for w, s in items) / W
    return (x - lo["x_mac_le"]) / lo["mac"]


def loaded_lb(ac: dict) -> float:
    S = spec()
    return ac["empty_lb"] + ac["seats"] * S["person_lb"] + full_fuel_lb(ac)


def stall_kt(ac: dict, weight_lb: float | None = None) -> float:
    S = spec()
    W = weight_lb if weight_lb is not None else ac["mtow_lb"]
    v = math.sqrt(2 * W / (S["rho_slug_ft3"] * ac["area_ft2"] * ac["cl_max"]))
    return v * S["kt_per_fps"]


def report(aid: str) -> dict:
    ac = aircraft(aid)
    B = spec()["bands"]
    return {"aircraft": aid, "wing_loading": round(ac["mtow_lb"] / ac["area_ft2"], 2),
            "wing_loading_band": B["wing_loading_lb_ft2"][ac["class"]],
            "stall_kt": round(stall_kt(ac), 1), "stall_kt_max": B["stall_kt_max"][ac["class"]],
            "cg_mac": {c: round(cg_mac(ac, c), 3) for c in ("empty", "pilot", "full")}, "cg_band": B["cg_mac"],
            "loaded_lb": loaded_lb(ac), "mtow_lb": ac["mtow_lb"], "planform": {k: round(v, 3) for k, v in planform(ac).items()},
            "tail": {k: round(v, 3) for k, v in tail(ac).items()}, "x_mac_le": round(layout(ac)["x_mac_le"], 3)}
