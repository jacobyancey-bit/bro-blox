"""
Shared Hearth & Beam Vehicle Body Profile & Smooth-Seam Geometry Helpers.

Single source of truth for exterior body contours (Fenders <-> Doors <-> Bed <-> Bumpers)
and wrap-around interior transitions (Dash <-> Door Cards <-> Center Console) so every
modular vehicle piece meets flush with continuous weighted normals and zero step-offs.
"""

import math
import bpy
import bmesh
from hb_helpers import add_pillowy_box, add_beveled_box, _apply_smooth_weighted_normals

# Standardized vehicle exterior & interior cross-section constants (feet, Blender Z-up, -Y forward)
VEHICLE_BODY_PROFILE = {
    "half_width_outer": 3.06,       # Outer body skin at beltline (doors, fenders, bed sides)
    "half_width_roof": 2.86,        # Tumblehome inward taper at roof drip rail
    "rocker_z": 0.22,               # Lower rocker bottom height (cab local)
    "beltline_z": 2.09,             # Window beltline trim height (cab local)
    "roof_z": 3.74,                 # Cab roof crown height (cab local)
    "windshield_rake_deg": 16.0,    # Shared front windshield & A-pillar door slant
    "steering_rake_deg": 112.0,     # Mild 22° automotive steering wheel rake (bottom closer to driver)
    "outer_bevel": 0.14,            # Generous Nintendo-smooth bevel on exposed corners
    "seam_bevel": 0.032,            # Crisp flush automotive shut-line bevel at mating edges
    "dash_front_y": -1.12,          # Driver-facing dash plane (interior local)
    "dash_top_z": 1.78,             # Dash top pad height (interior local)
    "console_width": 0.84,          # Standard center console tunnel width
    "seat_x": 1.32,                 # Driver (+X) and front passenger (-X) centerline
    "seat_front_y": 0.25,           # Front seat cushion center Y (interior local)
    "seat_rear_y": 2.05,            # Rear seat cushion center Y (interior local)
}


def add_flush_panel(name, size, center, mat, is_outer=True):
    """
    Creates a smooth weighted-normal panel using either the generous outer bevel
    or tight automotive shut-line bevel so adjacent modular parts transition seamlessly.
    """
    bev = VEHICLE_BODY_PROFILE["outer_bevel"] if is_outer else VEHICLE_BODY_PROFILE["seam_bevel"]
    segs = 5 if is_outer else 3
    return add_pillowy_box(name, size, center, mat, bevel_width=bev, segments=segs)


def add_contoured_console_waterfall(name, width, y_back, y_front, z_low, z_high, mat):
    """
    Builds a smooth curved waterfall transition from a horizontal center console
    sweeping seamlessly up into the lower dashboard / radio stack (zero sharp box step).
    """
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()
    hw = width * 0.5
    steps = 8
    rings = []
    for i in range(steps + 1):
        t = i / steps
        # Smooth cubic ease from horizontal tunnel up into dash plane
        s = t * t * (3 - 2 * t)
        y = y_back + (y_front - y_back) * t
        z_top = z_low + (z_high - z_low) * s
        # Slight inward taper near the top for a sculpted automotive fit
        w_cur = hw * (1.0 - 0.06 * s)
        v_bl = bm.verts.new((-w_cur, y, 0.06))
        v_br = bm.verts.new((w_cur, y, 0.06))
        v_tr = bm.verts.new((w_cur * 0.94, y, z_top))
        v_tl = bm.verts.new((-w_cur * 0.94, y, z_top))
        rings.append((v_bl, v_br, v_tr, v_tl))

    for i in range(steps):
        r0 = rings[i]
        r1 = rings[i + 1]
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    # Cap front & back ends
    bm.faces.new((rings[0][3], rings[0][2], rings[0][1], rings[0][0]))
    bm.faces.new((rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bev = obj.modifiers.new(name="Bevel", type='BEVEL')
    bev.width = 0.055
    bev.segments = 4
    bev.limit_method = 'ANGLE'
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=bev.name)
    _apply_smooth_weighted_normals(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_sculpted_seat_bolster(name, width, depth, height, center, mat, bevel_width=0.14):
    """Smooth pillowy seat cushion/backrest with continuous rounded edge highlights."""
    return add_pillowy_box(name, (width, depth, height), center, mat, bevel_width=bevel_width, segments=5)
