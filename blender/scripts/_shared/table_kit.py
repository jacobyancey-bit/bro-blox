"""
Shared table kit (rule R: every four-leg table uses this, so a fix lands everywhere).

  apron_frame(root, legs, leg_size, z_under, *, h, t, mat, drawer_gap=0.0, reveal=0.03)
      Adds Apron_Front / Apron_Back / Apron_Left / Apron_Right: the rails that join the legs under the top and
      carry it (furniture practice: 3-5 in aprons, 3/4-1 in thick, set back ~3/8 in from the leg faces).
      legs: the four leg centres [(x, y), ...] in feet; leg_size: square leg side (ft); z_under: underside of
      the top (ft); h, t: apron height + thickness (ft); drawer_gap: width (ft) of a drawer opening centred in
      the front apron (splits it into Apron_Front_L / _R).
Frames: feet, +Z up, front -Y (the game frame used by the phase builders).
"""
from __future__ import annotations

from hb_helpers import add_beveled_box, parent_to


def apron_frame(root, legs, leg_size, z_under, *, h, t, mat, drawer_gap=0.0, reveal=0.03):
    xs = sorted({round(x, 4) for x, _ in legs})
    ys = sorted({round(y, 4) for _, y in legs})
    x0, x1, y0, y1 = xs[0], xs[-1], ys[0], ys[-1]
    half = leg_size / 2
    zc = z_under - h / 2
    out = []
    # rails between the legs, their outer face set back `reveal` from the leg faces
    yf, yb = y0 - half + reveal + t / 2, y1 + half - reveal - t / 2
    xl, xr = x0 - half + reveal + t / 2, x1 + half - reveal - t / 2
    run_x = (x1 - x0) - leg_size
    run_y = (y1 - y0) - leg_size
    if drawer_gap > 0:
        seg = (run_x - drawer_gap) / 2
        for side, cx in (("L", x0 + half + seg / 2), ("R", x1 - half - seg / 2)):
            out.append(add_beveled_box(f"Apron_Front_{side}", (seg, t, h), (cx, yf, zc), mat, 0.008, 2))
    else:
        out.append(add_beveled_box("Apron_Front", (run_x, t, h), ((x0 + x1) / 2, yf, zc), mat, 0.008, 2))
    out.append(add_beveled_box("Apron_Back", (run_x, t, h), ((x0 + x1) / 2, yb, zc), mat, 0.008, 2))
    out.append(add_beveled_box("Apron_Left", (t, run_y, h), (xl, (y0 + y1) / 2, zc), mat, 0.008, 2))
    out.append(add_beveled_box("Apron_Right", (t, run_y, h), (xr, (y0 + y1) / 2, zc), mat, 0.008, 2))
    for ob in out:
        parent_to(ob, root)
    return out
