import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.78, metallic=0.0, alpha=1.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = 'BLEND'
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def _apply_smooth_weighted_normals(obj):
    polys = obj.data.polygons
    if len(polys) > 0:
        polys.foreach_set("use_smooth", [True] * len(polys))
    try:
        wn = obj.modifiers.new(name="WeightedNormal", type='WEIGHTED_NORMAL')
        wn.keep_sharp = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=wn.name)
    except Exception:
        pass


def add_beveled_box(name, size, center, mat, bevel_width=0.025, segments=3):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = obj.modifiers.new(name="Bevel", type='BEVEL')
    # A bevel >= half the thinnest side collapses faces (zero-area polys); cap it like add_pillowy_box does.
    bev.width = min(bevel_width, min(size) * 0.42)
    bev.segments = max(segments, 3)
    bev.limit_method = 'ANGLE'
    bpy.ops.object.modifier_apply(modifier=bev.name)
    _apply_smooth_weighted_normals(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_cylinder(name, radius, depth, center, rot_euler=(0, 0, 0), mat=None, verts=32):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=max(verts, 32), radius=radius, depth=depth, location=center, rotation=rot_euler
    )
    obj = bpy.context.active_object
    obj.name = name
    _apply_smooth_weighted_normals(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_pillowy_box(name, size, center, mat, bevel_width=0.22, segments=5):
    """Nintendo-style soft-rounded body block with generous multi-segment bevel + smooth normals."""
    max_bev = min(size[0], size[1], size[2]) * 0.42
    bw = min(bevel_width, max_bev)
    return add_beveled_box(name, size, center, mat, bevel_width=bw, segments=max(segments, 4))


def add_rounded_tire(
    outer_r,
    width,
    rim_r,
    mat_tire,
    mat_rim,
    mat_hub,
    spokes=5,
    tread_blocks=0,
    segs=36,
    tread_style=None,
    rim_style=None,
    caliper_color=(0.78, 0.14, 0.14, 1.0),
    beadlock=False,
):
    """
    Builds a natural, rounded pneumatic tire with real sculpted tread thickness/patterns AND a
    TRUE HOLLOW PASS-THROUGH RIM BARREL so you can see the ventilated brake rotor, painted brake
    caliper, and daylight straight through the open rim spokes! Axle runs along X.
    - tread_style: 'mud' | 'all_terrain' | 'street' | 'classic'
    - rim_style:   'star5' | 'split_y' | 'mesh' | 'steelie'
    """
    created = []
    hw = width * 0.5
    shoulder_r = outer_r - (outer_r - rim_r) * 0.24
    sidewall_x = hw * 1.06

    # Auto-infer styles for backward compatibility when callers pass legacy spokes/tread_blocks
    if tread_style is None:
        tread_style = "mud" if tread_blocks >= 18 else ("all_terrain" if tread_blocks > 0 else "street")
    if rim_style is None:
        rim_style = "steelie" if spokes == 0 else ("mesh" if spokes >= 8 else "star5")

    # 1. Lathed pneumatic tire carcass cross-section in (x_axial, r_radial), revolved around X axis
    #    For 'street' & 'classic', carve subtle circumferential rain channels directly into the crown!
    if tread_style == "street":
        gr = outer_r - 0.022
        profile = [
            (-hw * 0.86, rim_r * 0.96),
            (-hw * 0.96, rim_r + (outer_r - rim_r) * 0.24),
            (-sidewall_x, rim_r + (outer_r - rim_r) * 0.54),
            (-hw * 0.96, shoulder_r),
            (-hw * 0.78, outer_r * 0.992),
            (-hw * 0.48, outer_r),
            (-hw * 0.40, gr), (-hw * 0.32, gr),
            (-hw * 0.24, outer_r), (-hw * 0.05, outer_r),
            (-hw * 0.03, gr), (hw * 0.03, gr),
            (hw * 0.05, outer_r), (hw * 0.24, outer_r),
            (hw * 0.32, gr), (hw * 0.40, gr),
            (hw * 0.48, outer_r),
            (hw * 0.78, outer_r * 0.992),
            (hw * 0.96, shoulder_r),
            (sidewall_x, rim_r + (outer_r - rim_r) * 0.54),
            (hw * 0.96, rim_r + (outer_r - rim_r) * 0.24),
            (hw * 0.86, rim_r * 0.96),
        ]
    else:
        profile = [
            (-hw * 0.86, rim_r * 0.96),
            (-hw * 0.96, rim_r + (outer_r - rim_r) * 0.22),
            (-sidewall_x, rim_r + (outer_r - rim_r) * 0.52),
            (-hw * 0.98, shoulder_r),
            (-hw * 0.78, outer_r * 0.988),
            (-hw * 0.45, outer_r),
            (hw * 0.45, outer_r),
            (hw * 0.78, outer_r * 0.988),
            (hw * 0.98, shoulder_r),
            (sidewall_x, rim_r + (outer_r - rim_r) * 0.52),
            (hw * 0.96, rim_r + (outer_r - rim_r) * 0.22),
            (hw * 0.86, rim_r * 0.96),
        ]
    bm = bmesh.new()
    rings = []
    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ring = [bm.verts.new((px, pr * ca, pr * sa)) for px, pr in profile]
        rings.append(ring)
    n_prof = len(profile)
    for i in range(segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % segs]
        for j in range(n_prof):
            jn = (j + 1) % n_prof
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("Body_Tire")
    bm.to_mesh(me)
    bm.free()
    tire_obj = bpy.data.objects.new("Body_Tire", me)
    bpy.context.collection.objects.link(tire_obj)
    tire_obj.data.polygons.foreach_set("use_smooth", [True] * len(tire_obj.data.polygons))
    if mat_tire:
        tire_obj.data.materials.append(mat_tire)
    created.append(tire_obj)

    # 1b. Sculpted multi-row tread blocks & sidewall biters per tread_style!
    bm_t = bmesh.new()
    if tread_style == "mud":
        n_lugs = max(tread_blocks, 22)
        for i in range(n_lugs):
            ang = (2.0 * math.pi * i) / n_lugs
            # Left & right staggered angled chevron crown lugs (thick 0.075 ft mud-terrain depth!)
            for side in (-1, 1):
                a_off = ang + (0.07 if side > 0 else 0.0)
                cy, cz = (outer_r + 0.028) * math.cos(a_off), (outer_r + 0.028) * math.sin(a_off)
                m = (
                    Matrix.Translation((side * width * 0.22, cy, cz))
                    @ Matrix.Rotation(a_off, 4, 'X')
                    @ Matrix.Rotation(side * math.radians(22), 4, 'Z')
                    @ Matrix.Diagonal((width * 0.36, 0.075, 0.135, 1.0))
                )
                bmesh.ops.create_cube(bm_t, size=1.0, matrix=m)
                # Alternating aggressive sidewall shoulder biters wrapping down the tire edge
                if i % 2 == (0 if side > 0 else 1):
                    sy, sz = (outer_r - 0.045) * math.cos(a_off), (outer_r - 0.045) * math.sin(a_off)
                    ms = (
                        Matrix.Translation((side * width * 0.48, sy, sz))
                        @ Matrix.Rotation(a_off, 4, 'X')
                        @ Matrix.Diagonal((0.065, 0.14, 0.11, 1.0))
                    )
                    bmesh.ops.create_cube(bm_t, size=1.0, matrix=ms)
    elif tread_style == "all_terrain":
        n_lugs = max(tread_blocks, 24)
        for i in range(n_lugs):
            ang = (2.0 * math.pi * i) / n_lugs
            # Center interlocking rib block + twin staggered outer shoulder blocks
            cy, cz = (outer_r + 0.018) * math.cos(ang), (outer_r + 0.018) * math.sin(ang)
            mc = (
                Matrix.Translation((0.0, cy, cz))
                @ Matrix.Rotation(ang, 4, 'X')
                @ Matrix.Diagonal((width * 0.22, 0.045, 0.11, 1.0))
            )
            bmesh.ops.create_cube(bm_t, size=1.0, matrix=mc)
            for side in (-1, 1):
                a2 = ang + (math.pi / n_lugs if side > 0 else 0.0)
                sy, sz = (outer_r + 0.016) * math.cos(a2), (outer_r + 0.016) * math.sin(a2)
                ms = (
                    Matrix.Translation((side * width * 0.31, sy, sz))
                    @ Matrix.Rotation(a2, 4, 'X')
                    @ Matrix.Diagonal((width * 0.24, 0.045, 0.10, 1.0))
                )
                bmesh.ops.create_cube(bm_t, size=1.0, matrix=ms)
    elif tread_style in ("street", "classic"):
        # Crisp diagonal sipes/tread shoulder blocks along outer ribs
        n_lugs = 28
        for i in range(n_lugs):
            ang = (2.0 * math.pi * i) / n_lugs
            for side in (-1, 1):
                cy, cz = (outer_r + 0.008) * math.cos(ang), (outer_r + 0.008) * math.sin(ang)
                m = (
                    Matrix.Translation((side * width * 0.34, cy, cz))
                    @ Matrix.Rotation(ang, 4, 'X')
                    @ Matrix.Rotation(side * math.radians(16), 4, 'Z')
                    @ Matrix.Diagonal((width * 0.18, 0.022, 0.075, 1.0))
                )
                bmesh.ops.create_cube(bm_t, size=1.0, matrix=m)
    if len(bm_t.verts) > 0:
        bmesh.ops.recalc_face_normals(bm_t, faces=bm_t.faces[:])
        me_t = bpy.data.meshes.new("Body_Tire_Treads")
        bm_t.to_mesh(me_t)
        bm_t.free()
        tread_obj = bpy.data.objects.new("Body_Tire_Treads", me_t)
        bpy.context.collection.objects.link(tread_obj)
        tread_obj.data.polygons.foreach_set("use_smooth", [True] * len(tread_obj.data.polygons))
        if mat_tire:
            tread_obj.data.materials.append(mat_tire)
        created.append(tread_obj)
    else:
        bm_t.free()

    # 2. TRUE HOLLOW PASS-THROUGH RIM BARREL (lathed open tube: 100% see-through between spokes!)
    bm_b = bmesh.new()
    barrel_hw = width * 0.43
    r_in = rim_r * 0.88
    r_mid = rim_r * 0.96
    r_lip = rim_r * 1.03
    barrel_prof = [
        (-barrel_hw, r_lip),
        (-barrel_hw * 0.88, r_mid),
        (barrel_hw * 0.88, r_mid),
        (barrel_hw, r_lip),
        (barrel_hw, r_in),
        (barrel_hw * 0.82, r_in * 0.97),
        (-barrel_hw * 0.82, r_in * 0.97),
        (-barrel_hw, r_in),
    ]
    b_rings = []
    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        b_rings.append([bm_b.verts.new((px, pr * ca, pr * sa)) for px, pr in barrel_prof])
    nb = len(barrel_prof)
    for i in range(segs):
        r0 = b_rings[i]
        r1 = b_rings[(i + 1) % segs]
        for j in range(nb):
            jn = (j + 1) % nb
            bm_b.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces[:])
    me_b = bpy.data.meshes.new("Hardware_Rim_Barrel")
    bm_b.to_mesh(me_b)
    bm_b.free()
    barrel_obj = bpy.data.objects.new("Hardware_Rim_Barrel", me_b)
    bpy.context.collection.objects.link(barrel_obj)
    barrel_obj.data.polygons.foreach_set("use_smooth", [True] * len(barrel_obj.data.polygons))
    if mat_rim:
        barrel_obj.data.materials.append(mat_rim)
    created.append(barrel_obj)

    # 3. Sculpted OPEN-SPOKE rim faces (leaving wide pass-through windows to see brake rotor/caliper & daylight!)
    bm_s = bmesh.new()
    hub_r = rim_r * 0.28
    spoke_span = r_in - hub_r + 0.05
    spoke_mid_r = hub_r + spoke_span * 0.48
    for side in (-1, 1):
        sx = side * (width * 0.34)
        if rim_style == "split_y":
            # 5 pairs of sleek V/Y-spokes (10 slim arms -> ultra-open pass-through view of brake rotor & caliper!)
            for i in range(5):
                base_ang = (2.0 * math.pi * i) / 5
                for fork in (-1, 1):
                    ang = base_ang + fork * 0.16
                    cy = math.cos(ang) * spoke_mid_r
                    cz = math.sin(ang) * spoke_mid_r
                    m = (
                        Matrix.Translation((sx, cy, cz))
                        @ Matrix.Rotation(ang + fork * 0.12, 4, 'X')
                        @ Matrix.Diagonal((0.065, spoke_span, rim_r * 0.095, 1.0))
                    )
                    bmesh.ops.create_cube(bm_s, size=1.0, matrix=m)
        elif rim_style == "mesh":
            # 10 slim turbine/mesh spokes with generous gaps between them
            for i in range(10):
                ang = (2.0 * math.pi * i) / 10
                cy = math.cos(ang) * spoke_mid_r
                cz = math.sin(ang) * spoke_mid_r
                m = (
                    Matrix.Translation((sx, cy, cz))
                    @ Matrix.Rotation(ang, 4, 'X')
                    @ Matrix.Diagonal((0.06, spoke_span, rim_r * 0.09, 1.0))
                )
                bmesh.ops.create_cube(bm_s, size=1.0, matrix=m)
        elif rim_style == "steelie":
            # 8 sturdy steelie web ribs forming 8 classic open D-window pass-through cutouts!
            for i in range(8):
                ang = (2.0 * math.pi * i) / 8
                cy = math.cos(ang) * spoke_mid_r
                cz = math.sin(ang) * spoke_mid_r
                m = (
                    Matrix.Translation((sx, cy, cz))
                    @ Matrix.Rotation(ang, 4, 'X')
                    @ Matrix.Diagonal((0.07, spoke_span, rim_r * 0.17, 1.0))
                )
                bmesh.ops.create_cube(bm_s, size=1.0, matrix=m)
        else:
            # 'star5': 5 bold off-road tapered spokes with wide open pass-through windows
            n_sp = max(spokes, 5)
            for i in range(n_sp):
                ang = (2.0 * math.pi * i) / n_sp
                cy = math.cos(ang) * spoke_mid_r
                cz = math.sin(ang) * spoke_mid_r
                m = (
                    Matrix.Translation((sx, cy, cz))
                    @ Matrix.Rotation(ang, 4, 'X')
                    @ Matrix.Diagonal((0.075, spoke_span, rim_r * 0.19, 1.0))
                )
                bmesh.ops.create_cube(bm_s, size=1.0, matrix=m)
        # Optional beadlock perimeter bolts around outer rim lip
        if beadlock:
            for bi in range(12):
                ba = (2.0 * math.pi * bi) / 12
                by, bz = (rim_r * 0.96) * math.cos(ba), (rim_r * 0.96) * math.sin(ba)
                mb = (
                    Matrix.Translation((side * (barrel_hw + 0.015), by, bz))
                    @ Matrix.Diagonal((0.035, 0.042, 0.042, 1.0))
                )
                bmesh.ops.create_cube(bm_s, size=1.0, matrix=mb)
    bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces[:])
    me_s = bpy.data.meshes.new("Hardware_Rim_Spokes")
    bm_s.to_mesh(me_s)
    bm_s.free()
    spokes_obj = bpy.data.objects.new("Hardware_Rim_Spokes", me_s)
    bpy.context.collection.objects.link(spokes_obj)
    spokes_obj.data.polygons.foreach_set("use_smooth", [True] * len(spokes_obj.data.polygons))
    if mat_rim:
        spokes_obj.data.materials.append(mat_rim)
    created.append(spokes_obj)

    # 4. Center hub + 5 lug nuts + clearly visible slim ventilated Brake Rotor & Painted Caliper INSIDE the hollow rim!
    mat_rotor = make_mat("Hardware_BrakeRotor_Steel", (0.74, 0.76, 0.80, 1.0), roughness=0.28, metallic=0.92)
    mat_caliper = make_mat("Accent_BrakeCaliper_Paint", caliper_color, roughness=0.32, metallic=0.25)
    hub = add_cylinder(
        "Accent_Hub", hub_r, width * 0.82, (0, 0, 0),
        rot_euler=(0, math.radians(90), 0), mat=mat_hub, verts=24
    )
    rotor = add_cylinder(
        "Hardware_BrakeRotor", rim_r * 0.66, 0.055, (0, 0, 0),
        rot_euler=(0, math.radians(90), 0), mat=mat_rotor, verts=32
    )
    caliper = add_pillowy_box(
        "Accent_BrakeCaliper", (0.20, rim_r * 0.28, rim_r * 0.44),
        (0, -rim_r * 0.54, rim_r * 0.16), mat_caliper, bevel_width=0.035, segments=3
    )
    created.extend([hub, rotor, caliper])

    return created


def add_empty(name, location, rot_euler=(0, 0, 0)):
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_type = 'PLAIN_AXES'
    emp.empty_display_size = 0.25
    emp.location = location
    emp.rotation_euler = rot_euler
    bpy.context.collection.objects.link(emp)
    return emp


def add_collider_box(name, size, center):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    col = bpy.context.active_object
    col.name = name
    col.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    col.display_type = 'WIRE'
    col.hide_render = True
    return col


def set_origin_to_point(obj, world_point):
    bpy.context.scene.cursor.location = Vector(world_point)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.context.scene.cursor.location = Vector((0.0, 0.0, 0.0))


def parent_to(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


def _ease_hard_edges(obj, hard_deg=60.0, coarse_deg=40.0, ease_ft=0.012, frac=0.2):
    """Geometry-gate easing: true hard edges (> hard_deg, unbeveled box corners) get a 2-segment eased bevel; single
    chamfers (coarse_deg..hard_deg) are split in two so no smooth edge exceeds the coarse-curvature limit."""
    import bmesh
    import math
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # bevel clamp pattern: a builder bevel >= half a part's thickness meets itself -> coincident verts / zero-area faces
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-5)
    hard = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0.0) > math.radians(hard_deg)]
    if hard:
        dims = sorted(d for d in obj.dimensions if d > 1e-6) or [ease_ft / frac]
        bmesh.ops.bevel(bm, geom=hard, offset=min(ease_ft, dims[0] * frac), segments=2, profile=0.5,
                        affect='EDGES', clamp_overlap=True)
    bm.normal_update()
    soft = [e for e in bm.edges if e.is_manifold and math.radians(coarse_deg) < e.calc_face_angle(0.0) <= math.radians(hard_deg)]
    if soft:   # single-segment chamfers: split each in two, sized from its own chamfer faces (no slivers)
        bmesh.ops.bevel(bm, geom=soft, offset=25.0, offset_type='PERCENT', segments=1, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(obj.data)
    bm.free()


def _finish_targets(only_flat):
    for obj in list(bpy.context.scene.objects):
        if obj.type != 'MESH' or obj.hide_render or obj.name.lower().startswith("collider") or not obj.data.polygons:
            continue
        if only_flat:
            polys = obj.data.polygons
            smooth = sum(p.area for p in polys if p.use_smooth)
            if smooth >= 0.5 * max(sum(p.area for p in polys), 1e-12):
                _clean_degenerate(obj)            # already shaded by its builder: only remove collapsed faces
                continue
        yield obj


def _clean_degenerate(obj):
    """Bevel clamp pattern: merge coincident verts and dissolve zero-area faces, only where some exist."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if any(f.calc_area() < 1e-10 for f in bm.faces):
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-5)
        bm.to_mesh(obj.data)
    bm.free()


def finish_smooth(only_flat=False):
    """Kit finishing pass: every visible mesh is eased (_ease_hard_edges) and gets smooth faces + an applied
    WeightedNormal (keep_sharp), so beveled boxes read as eased solids and flat faces stay flat. Colliders
    (hide_render) are left alone. Same finish as hb_build_kit._smooth_weighted. only_flat=True (export_glb's
    pre-export pass) touches only meshes their builder left flat-shaded, e.g. raw bpy.ops spheres/tori/cones."""
    prev = bpy.context.view_layer.objects.active
    for obj in _finish_targets(only_flat):
        _ease_hard_edges(obj)
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        mod = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
        mod.keep_sharp = True
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except RuntimeError:
            obj.modifiers.remove(mod)
    bpy.context.view_layer.objects.active = prev


def _plant_target():
    """(asset_id, output_path) from `blender ... -- --asset X --output Y` (the plant's single-asset build), else (None, None)."""
    import sys
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    val = lambda flag: argv[argv.index(flag) + 1] if flag in argv and argv.index(flag) + 1 < len(argv) else None  # noqa: E731
    out = val("--output")
    asset = val("--asset") or (os.path.splitext(os.path.basename(out))[0] if out and out.lower().endswith(".glb") else None)
    return asset, out


_HELPER_PREFIX = ("Collider_", "Socket_", "Mount_", "Anchor_", "Port_")


def visual_bbox():
    """World-space bounds of every rendered mesh in the scene (the export scope), helpers and colliders excluded."""
    lo, hi = [float("inf")] * 3, [float("-inf")] * 3
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH" or ob.hide_render or ob.name.startswith(_HELPER_PREFIX):
            continue
        for c in ob.bound_box:
            w = ob.matrix_world @ Vector(c)
            for k in range(3):
                lo[k], hi[k] = min(lo[k], w[k]), max(hi[k], w[k])
    return None if lo[0] == float("inf") else (lo, hi)


def trim_colliders(tol=1e-4):
    """Clamp every Collider_* box to the visible mesh just before export (all builders, legacy and contract).
    Bot finding (fix wave 1): typed collider sizes stuck out past the mesh - invisible walls, e.g. the avatar stood
    on air 5 in above the toy chest. Colliders smaller than the mesh (trunk-only trees, walk-under canopies) are
    kept as they are; a collider that does not overlap the mesh at all is left alone. Returns names trimmed."""
    vb = visual_bbox()
    if vb is None:
        return []
    lo, hi = vb
    trimmed = []
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH" or not ob.name.startswith("Collider_"):
            continue
        mw = ob.matrix_world
        pts = [mw @ v.co for v in ob.data.vertices]
        if not pts:
            continue
        clo = [min(p[k] for p in pts) for k in range(3)]
        chi = [max(p[k] for p in pts) for k in range(3)]
        if any(min(chi[k], hi[k]) - max(clo[k], lo[k]) <= tol for k in range(3)):
            continue  # no overlap with the mesh: leave it
        if all(clo[k] >= lo[k] - tol and chi[k] <= hi[k] + tol for k in range(3)):
            continue  # already inside
        inv = mw.inverted()
        for v, p in zip(ob.data.vertices, pts):
            v.co = inv @ Vector(tuple(min(max(p[k], lo[k]), hi[k]) for k in range(3)))
        ob.data.update()
        trimmed.append(ob.name)
    if trimmed:
        print(f"[hb_helpers] trimmed colliders to the visible mesh: {trimmed}")
    return trimmed


def export_glb(filepath, phase_folder=None):
    """Export the scene as GLB. Under a plant build (--asset/--output) every legacy builder behaves like the contract:
    only the target asset is written, to the sandbox --output path; sibling products are skipped (P4)."""
    if phase_folder is not None and not os.path.isabs(filepath):
        filepath = os.path.join(REPO_ROOT, "public", "models", phase_folder, filepath)
    want, out = _plant_target()
    if want is not None:
        aid = os.path.splitext(os.path.basename(filepath))[0]
        if aid != want:
            print(f"[hb_helpers] skip export {aid} (target is {want})")
            return None
        if out:
            filepath = out if os.path.isabs(out) else os.path.join(REPO_ROOT, out)
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    trim_colliders()                # bot fix wave 1: no invisible walls past the mesh
    finish_smooth(only_flat=True)   # raw primitives a builder never shaded + collapsed bevels (geometry gate, G1)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_extras=True,
    )
    print(f"Exported {filepath}")
