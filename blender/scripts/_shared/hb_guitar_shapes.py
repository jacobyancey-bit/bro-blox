"""
Shared luthier-grade Blender bmesh helpers for Hearth & Beam guitars.
Builds true smooth curved guitar silhouettes (zero Minecraft blocks!), rounded C-profile necks,
logarithmically spaced nickel frets, pearl inlays, sculpted bone nuts, vertical tuning posts,
and converging bridge -> nut -> tuner strings.
"""
import math
import bpy
import bmesh
from mathutils import Vector

from hb_helpers import add_beveled_box, add_cylinder, parent_to


def _apply_smooth(obj):
    if obj.data and hasattr(obj.data, "polygons"):
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))


def _catmull_rom_closed(pts, subs=6):
    """Subdivide a closed 2D control polygon into a smooth Catmull-Rom spline."""
    n = len(pts)
    out = []
    for i in range(n):
        p0 = pts[(i - 1) % n]
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        p3 = pts[(i + 2) % n]
        for s in range(subs):
            t = s / subs
            t2 = t * t
            t3 = t2 * t
            x = 0.5 * (
                (2 * p1[0])
                + (-p0[0] + p2[0]) * t
                + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
            )
            z = 0.5 * (
                (2 * p1[1])
                + (-p0[1] + p2[1]) * t
                + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
            )
            out.append((x, z))
    return out


def add_extruded_guitar_body(name, control_pts_xz, thickness=0.125, bevel_w=0.024, bevel_segs=3, mat=None, subs=5):
    """Extrude a smooth Catmull-Rom 2D (X, Z) guitar silhouette along Y centered at Y=0,
    with soft rounded front/back body contours (zero blocky corners)."""
    pts = _catmull_rom_closed(control_pts_xz, subs=subs)
    half_y = thickness * 0.5
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm = bmesh.new()

    front_verts = [bm.verts.new((x, -half_y, z)) for (x, z) in pts]
    back_verts = [bm.verts.new((x, half_y, z)) for (x, z) in pts]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front_verts[i], front_verts[j], back_verts[j], back_verts[i]))
    bm.faces.new(list(reversed(front_verts)))
    bm.faces.new(back_verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    if bevel_w > 0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = min(bevel_w, thickness * 0.38)
        bev.segments = bevel_segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(35)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier="Bevel")
    _apply_smooth(obj)
    return obj


# Classic luthier 2D (X, Z) body silhouettes — narrow realistic proportions!
PROFILE_STRAT = [
    (0.0, 0.04), (0.36, 0.08), (0.54, 0.28), (0.56, 0.54), (0.44, 0.72),
    (0.34, 0.86), (0.42, 1.06), (0.40, 1.24), (0.28, 1.22), (0.16, 1.12),
    (0.11, 1.28), (-0.11, 1.28), (-0.18, 1.14), (-0.30, 1.38), (-0.44, 1.36),
    (-0.48, 1.10), (-0.38, 0.86), (-0.48, 0.68), (-0.56, 0.46), (-0.50, 0.22),
    (-0.32, 0.07),
]

PROFILE_TELE = [
    (0.0, 0.04), (0.36, 0.08), (0.53, 0.28), (0.55, 0.54), (0.44, 0.74),
    (0.36, 0.90), (0.44, 1.12), (0.36, 1.24), (0.20, 1.12), (0.11, 1.26),
    (-0.11, 1.26), (-0.28, 1.28), (-0.46, 1.16), (-0.46, 0.96), (-0.38, 0.82),
    (-0.48, 0.64), (-0.55, 0.44), (-0.48, 0.20), (-0.30, 0.07),
]

PROFILE_LP = [
    (0.0, 0.03), (0.34, 0.06), (0.52, 0.24), (0.58, 0.48), (0.54, 0.70),
    (0.38, 0.88), (0.33, 1.02), (0.40, 1.18), (0.35, 1.30), (0.23, 1.16),
    (0.11, 1.24), (-0.11, 1.24), (-0.28, 1.28), (-0.45, 1.18), (-0.46, 0.98),
    (-0.36, 0.82), (-0.48, 0.62), (-0.58, 0.42), (-0.52, 0.20), (-0.34, 0.06),
]

PROFILE_OFFSET = [
    (0.02, 0.04), (0.38, 0.12), (0.56, 0.34), (0.54, 0.58), (0.40, 0.76),
    (0.36, 0.94), (0.44, 1.14), (0.36, 1.22), (0.20, 1.10), (0.11, 1.28),
    (-0.11, 1.28), (-0.20, 1.16), (-0.34, 1.42), (-0.48, 1.36), (-0.48, 1.06),
    (-0.36, 0.82), (-0.46, 0.56), (-0.54, 0.30), (-0.42, 0.08), (-0.22, 0.02),
]

# Modern ergonomic chamfered headless body inspired by Strandberg-style desktop reference photo
PROFILE_SUPERSTRAT = [
    (-0.16, 0.02), (0.04, 0.06), (0.22, 0.22), (0.32, 0.14), (0.56, 0.36),
    (0.38, 0.58), (0.34, 0.80), (0.48, 1.04), (0.46, 1.12), (0.20, 1.12),
    (0.11, 1.26), (-0.11, 1.26), (-0.18, 1.14), (-0.38, 1.50), (-0.44, 1.48),
    (-0.34, 1.08), (-0.36, 0.80), (-0.54, 0.48), (-0.44, 0.18), (-0.30, 0.04),
]

PROFILE_SEMI_HOLLOW = [
    (0.0, 0.04), (0.42, 0.09), (0.62, 0.30), (0.64, 0.58), (0.46, 0.82),
    (0.38, 0.96), (0.50, 1.20), (0.42, 1.36), (0.24, 1.24), (0.12, 1.34),
    (-0.12, 1.34), (-0.24, 1.24), (-0.42, 1.36), (-0.50, 1.20), (-0.38, 0.96),
    (-0.46, 0.82), (-0.64, 0.58), (-0.62, 0.30), (-0.42, 0.09),
]

PROFILE_ARCHTOP = [
    (0.0, 0.04), (0.46, 0.10), (0.68, 0.34), (0.68, 0.64), (0.48, 0.88),
    (0.42, 1.02), (0.52, 1.24), (0.36, 1.40), (0.14, 1.38), (-0.14, 1.38),
    (-0.36, 1.40), (-0.52, 1.24), (-0.42, 1.02), (-0.48, 0.88), (-0.68, 0.64),
    (-0.68, 0.34), (-0.46, 0.10),
]

PROFILE_DREADNOUGHT = [
    (0.0, 0.04), (0.48, 0.08), (0.70, 0.30), (0.72, 0.64), (0.56, 0.94),
    (0.52, 1.10), (0.58, 1.34), (0.44, 1.50), (0.16, 1.52), (-0.16, 1.52),
    (-0.44, 1.50), (-0.58, 1.34), (-0.52, 1.10), (-0.56, 0.94), (-0.72, 0.64),
    (-0.70, 0.30), (-0.48, 0.08),
]

PROFILE_PARLOR = [
    (0.0, 0.04), (0.38, 0.08), (0.58, 0.28), (0.58, 0.56), (0.40, 0.80),
    (0.38, 0.96), (0.46, 1.18), (0.34, 1.34), (0.14, 1.36), (-0.14, 1.36),
    (-0.34, 1.34), (-0.46, 1.18), (-0.38, 0.96), (-0.40, 0.80), (-0.58, 0.56),
    (-0.58, 0.28), (-0.38, 0.08),
]


def add_guitar_segment_string(name, p1, p2, radius, mat):
    """Create a taut cylindrical guitar string directly between two 3D points p1 -> p2."""
    v1 = Vector(p1)
    v2 = Vector(p2)
    diff = v2 - v1
    length = diff.length
    if length < 1e-5:
        return None
    mid = (v1 + v2) * 0.5
    quat = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=radius, depth=length, location=mid)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = quat
    _apply_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_fretboard_details(root, fb_len, fb_w_heel, fb_w_nut, y_face, mat_fret, mat_inlay, mat_nut, n_frets=18, inlay_style="dots"):
    """Add sculpted bone/ivory Nut at the top of the fretboard, 18 logarithmically spaced
    nickel fret wires, and pearloid position inlays ('dots' or LP-style 'trapezoid' blocks)."""
    # Bone / Ivory Nut right at Z = fb_len where fretboard meets headstock
    nut = add_beveled_box(
        "Hardware_GuitarNut",
        (fb_w_nut + 0.008, 0.024, 0.022),
        (0.0, y_face - 0.012, fb_len - 0.005),
        bevel_width=0.004,
        segments=2,
        mat=mat_nut,
    )
    parent_to(nut, root)

    # Logarithmically spaced frets (authentic 12th-root-of-2 scale!)
    scale_len = fb_len * 1.48
    fret_zs = []
    for f in range(1, n_frets + 1):
        dist_from_nut = scale_len * (1.0 - 2.0 ** (-f / 12.0))
        z = fb_len - dist_from_nut
        if z < 0.06:
            continue
        t = max(0.0, min(1.0, z / fb_len))
        w = fb_w_heel * (1.0 - t) + fb_w_nut * t
        wire = add_cylinder(
            f"Hardware_Fret_{f:02d}",
            0.0038,
            w,
            (0.0, y_face - 0.003, z),
            rot_euler=(0, math.radians(90), 0),
            mat=mat_fret,
            verts=8,
        )
        parent_to(wire, root)
        fret_zs.append((f, z))

    # Pearloid dot or LP trapezoid/block inlays at frets 3, 5, 7, 9, 12, 15, 17
    inlay_frets = {3, 5, 7, 9, 12, 15, 17}
    for idx in range(1, len(fret_zs)):
        f_num, z_cur = fret_zs[idx]
        if f_num not in inlay_frets:
            continue
        z_prev = fret_zs[idx - 1][1]
        z_mid = (z_prev + z_cur) * 0.5
        if inlay_style == "trapezoid":
            t = max(0.0, min(1.0, z_mid / fb_len))
            iw = (fb_w_heel * (1.0 - t) + fb_w_nut * t) * 0.62
            ih = max(0.022, abs(z_prev - z_cur) * 0.44)
            trap = add_beveled_box(
                f"Accent_InlayTrap_{f_num:02d}",
                (iw, 0.004, ih),
                (0.0, y_face - 0.002, z_mid),
                bevel_width=0.001,
                segments=1,
                mat=mat_inlay,
            )
            parent_to(trap, root)
        elif f_num == 12:
            for sx in (-0.032, 0.032):
                dot = add_cylinder(f"Accent_Inlay_12_{sx:+.2f}", 0.011, 0.004, (sx, y_face - 0.002, z_mid), rot_euler=(math.radians(90), 0, 0), mat=mat_inlay, verts=12)
                parent_to(dot, root)
        else:
            dot = add_cylinder(f"Accent_Inlay_{f_num:02d}", 0.012, 0.004, (0.0, y_face - 0.002, z_mid), rot_euler=(math.radians(90), 0, 0), mat=mat_inlay, verts=12)
            parent_to(dot, root)


def add_tuner_assembly(root, name_prefix, post_pos, key_dir_x, mat_hw):
    """Add a realistic tuning machine: vertical chrome string post protruding through the
    headstock face (-Y), hex bushing nut, and side-extending butterfly tuning key."""
    px, py, pz = post_pos
    post = add_cylinder(f"Hardware_TunerPost_{name_prefix}", 0.012, 0.068, (px, py - 0.032, pz), rot_euler=(math.radians(90), 0, 0), mat=mat_hw, verts=12)
    bushing = add_cylinder(f"Hardware_TunerBush_{name_prefix}", 0.019, 0.012, (px, py - 0.008, pz), rot_euler=(math.radians(90), 0, 0), mat=mat_hw, verts=8)
    shaft = add_cylinder(f"Hardware_TunerShaft_{name_prefix}", 0.009, 0.085, (px + key_dir_x * 0.055, py + 0.012, pz), rot_euler=(0, math.radians(90), 0), mat=mat_hw, verts=10)
    button = add_beveled_box(f"Hardware_TunerKey_{name_prefix}", (0.048, 0.022, 0.036), (px + key_dir_x * 0.105, py + 0.012, pz), bevel_width=0.008, segments=2, mat=mat_hw)
    for o in (post, bushing, shaft, button):
        parent_to(o, root)
