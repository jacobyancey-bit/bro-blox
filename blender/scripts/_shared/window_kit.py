"""
Shared window hardware kit (rule R: every operable window gets its locks + operators here, so a fix lands everywhere).

  sash_cam_lock(upper, lower, x, z_meet, y_room, mat)
      Double-hung / single-hung meeting-rail lock: Sash_Lock_Keeper on the upper sash, Sash_Lock_Cam (base + cam +
      thumb lever) on the lower sash so it rides with it (ASTM F588 forced-entry class hardware, ~2-1/2 in base).
  casement_lock(sash_a, sash_b, x_meet, z, y_room, mat)
      Pair of casements: Sash_Lock_Handle (cam handle) on sash_a's meeting stile, Sash_Lock_Keeper on sash_b's.
  crank_operator(parent, x, z_sill, y_room, mat, name)
      Casement roto-operator on the sill: housing, crank arm + knob, the arm that pushes the sash out.
Frames: feet, +Z up; y_room is the room-side face plane of the sash (hardware sits room side of it, toward -Y).
"""
from __future__ import annotations

from hb_helpers import add_beveled_box, parent_to

IN = 1 / 12.0


def _p(ob, parent):
    parent_to(ob, parent)
    return ob


def sash_cam_lock(upper, lower, x, z_meet, y_room, mat):
    y = y_room - 0.35 * IN
    out = [_p(add_beveled_box("Sash_Lock_Keeper", (2.0 * IN, 0.7 * IN, 0.6 * IN), (x + 1.6 * IN, y, z_meet + 0.35 * IN), mat, 0.1 * IN, 2), upper),
           _p(add_beveled_box("Sash_Lock_Cam_Base", (2.5 * IN, 0.7 * IN, 0.5 * IN), (x - 1.0 * IN, y, z_meet - 0.3 * IN), mat, 0.1 * IN, 2), lower),
           _p(add_beveled_box("Sash_Lock_Cam", (1.6 * IN, 0.5 * IN, 0.25 * IN), (x + 0.5 * IN, y, z_meet + 0.05 * IN), mat, 0.08 * IN, 2), lower),
           _p(add_beveled_box("Sash_Lock_Lever", (0.4 * IN, 0.4 * IN, 1.4 * IN), (x - 2.0 * IN, y - 0.2 * IN, z_meet + 0.5 * IN), mat, 0.12 * IN, 2), lower)]
    return out


def casement_lock(sash_a, sash_b, x_meet, z, y_room, mat):
    y = y_room - 0.4 * IN
    return [_p(add_beveled_box("Sash_Lock_Handle_Base", (0.8 * IN, 0.8 * IN, 2.4 * IN), (x_meet - 0.9 * IN, y, z), mat, 0.12 * IN, 2), sash_a),
            _p(add_beveled_box("Sash_Lock_Handle", (0.5 * IN, 0.6 * IN, 3.0 * IN), (x_meet - 0.9 * IN, y - 0.6 * IN, z - 1.2 * IN), mat, 0.15 * IN, 2), sash_a),
            _p(add_beveled_box("Sash_Lock_Keeper", (0.7 * IN, 0.6 * IN, 1.6 * IN), (x_meet + 0.8 * IN, y, z), mat, 0.1 * IN, 2), sash_b)]


def crank_operator(parent, x, z_sill, y_room, mat, name="Crank_Operator"):
    y = y_room - 1.0 * IN
    return [_p(add_beveled_box(f"{name}_Housing", (3.0 * IN, 1.8 * IN, 1.2 * IN), (x, y, z_sill + 0.6 * IN), mat, 0.2 * IN, 2), parent),
            _p(add_beveled_box(f"{name}_Arm", (0.4 * IN, 2.6 * IN, 0.4 * IN), (x, y - 1.8 * IN, z_sill + 0.9 * IN), mat, 0.1 * IN, 2), parent),
            _p(add_beveled_box(f"{name}_Knob", (0.6 * IN, 0.6 * IN, 1.0 * IN), (x, y - 3.0 * IN, z_sill + 1.4 * IN), mat, 0.2 * IN, 2), parent),
            _p(add_beveled_box(f"{name}_Link", (4.0 * IN, 0.35 * IN, 0.3 * IN), (x, y_room + 0.4 * IN, z_sill + 0.9 * IN), mat, 0.08 * IN, 2), parent)]


def interior_casing(parent, x0, x1, z0, z1, y_wall, mat, w=3.5 * IN, t=0.75 * IN):
    """Room-side trim around a rough opening x0..x1, z0..z1 on the wall face y_wall (room toward -Y): side + head
    casings (3-1/2 in x 3/4 in, 3/16 in reveal), a stool on the sill and the apron under it (finish carpentry practice)."""
    rv = 3 / 16 * IN
    y = y_wall - t / 2
    out = [_p(add_beveled_box("Trim_Casing_L", (w, t, (z1 - z0) + w), (x0 - rv - w / 2 + rv * 2, y, (z0 + z1 + w) / 2), mat, 0.06 * IN, 2), parent),
           _p(add_beveled_box("Trim_Casing_R", (w, t, (z1 - z0) + w), (x1 + rv + w / 2 - rv * 2, y, (z0 + z1 + w) / 2), mat, 0.06 * IN, 2), parent),
           _p(add_beveled_box("Trim_Casing_Head", ((x1 - x0) + 2 * w, t, w), ((x0 + x1) / 2, y, z1 + w / 2), mat, 0.06 * IN, 2), parent),
           _p(add_beveled_box("Trim_Stool", ((x1 - x0) + 2 * w + 1.5 * IN, 3.0 * IN, 1.0 * IN), ((x0 + x1) / 2, y_wall - 1.0 * IN, z0 + 0.5 * IN), mat, 0.12 * IN, 2), parent),
           _p(add_beveled_box("Trim_Apron", ((x1 - x0) + 2 * w, t, 3.0 * IN), ((x0 + x1) / 2, y, z0 - 1.5 * IN), mat, 0.06 * IN, 2), parent)]
    return out
