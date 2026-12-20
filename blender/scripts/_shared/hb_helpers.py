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
    bev.width = bevel_width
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
):
    """
    Builds a natural, rounded pneumatic tire (lathed curved sidewall + rounded tread shoulders)
    with recessed alloy rim, spokes, lug bolts, and center cap. Axle runs along X.
    Returns a list of created objects ready to parent_to(root).
    """
    created = []
    hw = width * 0.5
    shoulder_r = outer_r - (outer_r - rim_r) * 0.24
    sidewall_x = hw * 1.06

    # 1. Lathed pneumatic tire cross-section in (x_axial, r_radial), revolved around X axis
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

    # Optional subtle rounded off-road tread lugs
    if tread_blocks > 0:
        bm_t = bmesh.new()
        lug_r = outer_r + 0.025
        for i in range(tread_blocks):
            ang = (2.0 * math.pi * i) / tread_blocks
            cy, cz = lug_r * math.cos(ang), lug_r * math.sin(ang)
            m = (
                Matrix.Translation((0.0, cy, cz))
                @ Matrix.Rotation(ang, 4, 'X')
                @ Matrix.Diagonal((width * 0.72, 0.06, 0.14, 1.0))
            )
            bmesh.ops.create_cube(bm_t, size=1.0, matrix=m)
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

    # 2. Recessed alloy/steel barrel + inner face
    rim_barrel = add_cylinder(
        "Hardware_Rim_Barrel", rim_r, width * 0.72, (0, 0, 0),
        rot_euler=(0, math.radians(90), 0), mat=mat_rim, verts=segs
    )
    created.append(rim_barrel)

    # Outer & inner rim lip rings (slightly wider than barrel for a dish look)
    rim_lip = add_cylinder(
        "Hardware_Rim_Lip", rim_r * 1.02, width * 0.84, (0, 0, 0),
        rot_euler=(0, math.radians(90), 0), mat=mat_rim, verts=segs
    )
    created.append(rim_lip)

    # 3. Sculpted wheel spokes on both faces
    if spokes > 0:
        bm_s = bmesh.new()
        spoke_len = rim_r * 0.88
        for side in (-1, 1):
            sx = side * (width * 0.41)
            for i in range(spokes):
                ang = (2.0 * math.pi * i) / spokes
                cy = math.cos(ang) * (spoke_len * 0.5)
                cz = math.sin(ang) * (spoke_len * 0.5)
                m = (
                    Matrix.Translation((sx, cy, cz))
                    @ Matrix.Rotation(ang, 4, 'X')
                    @ Matrix.Diagonal((0.06, spoke_len, rim_r * 0.22, 1.0))
                )
                bmesh.ops.create_cube(bm_s, size=1.0, matrix=m)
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

    # 4. Rounded center hubcap + visible metallic brake rotor disc & caliper inside rim
    hub = add_cylinder(
        "Accent_Hub", rim_r * 0.30, width * 0.90, (0, 0, 0),
        rot_euler=(0, math.radians(90), 0), mat=mat_hub, verts=24
    )
    rotor = add_cylinder(
        "Hardware_BrakeRotor", rim_r * 0.72, width * 0.16, (0, 0, 0),
        rot_euler=(0, math.radians(90), 0), mat=mat_rim, verts=28
    )
    caliper = add_pillowy_box(
        "Accent_BrakeCaliper", (width * 0.24, rim_r * 0.34, rim_r * 0.46),
        (0, -rim_r * 0.56, 0.05), mat_hub, bevel_width=0.03, segments=2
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


def export_glb(filepath, phase_folder=None):
    if phase_folder is not None and not os.path.isabs(filepath):
        filepath = os.path.join(REPO_ROOT, "public", "models", phase_folder, filepath)
    os.makedirs(os.path.dirname(os.path.abspath(filepath)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_extras=True,
    )
    print(f"Exported {filepath}")
