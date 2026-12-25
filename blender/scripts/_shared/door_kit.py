"""
Shared PREHUNG DOOR KIT - the real parts every hinged entry door frame carries, so each door factory gets them from one place
(Q4 / K1: a fix two factories need lives in a shared helper).

Parts (ANSI/BHMA A156 hardware + typical prehung exterior door practice):
  - wood jamb lining L / R + head jamb inside the rough opening, with a door stop behind the leaf
  - 3 butt hinges (leaf plate on the jamb, plate on the door, barrel), 7 in from the top, 11 in from the bottom, one centred
  - strike plate for the latch at lockset height, deadbolt (cylinder outside, thumb turn inside, bolt strike) 5.5 in above it
  - weatherstrip on both jamb stops + head, door sweep on the leaf bottom, threshold on the floor

Works in any unit: pass `u` = scene units per inch (1/12 for the old feet-as-units arch scripts, 0.0254 for metres).
Frame: opening centred on x = 0, floor at z = 0, wall plane at y = 0, outside toward -y.
"""
from __future__ import annotations

import bpy


def _box(name, size, center, mat, parent):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = o.modifiers.new(name="Bevel", type='BEVEL')
    bev.width = min(size) * 0.18
    bev.segments = 2
    bev.limit_method = 'ANGLE'
    bpy.ops.object.modifier_apply(modifier=bev.name)
    if mat:
        o.data.materials.append(mat)
    _parent(o, parent)
    return o


def _cyl(name, r, depth, center, rot, mat, parent, verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=center, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    if mat:
        o.data.materials.append(mat)
    _parent(o, parent)
    return o


def _parent(child, parent):
    if parent is not None:
        child.parent = parent
        child.matrix_parent_inverse = parent.matrix_world.inverted()


def _mat(name, rgba, rough, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name=name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = rgba
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def prehung_parts(root, leaf, *, u: float, open_w: float, open_h: float, wall_d: float, leaf_y: float, leaf_t: float,
                  lock_x: float, lock_z: float, hinge_side: str = "L", sill_z: float = 0.0,
                  mat_wood=None, mat_metal=None, threshold: bool = True) -> dict:
    """Add jambs, stops, hinges, strike, deadbolt, weatherstrip, sweep (+ threshold) around an existing leaf.

    open_w / open_h: clear opening (scene units); wall_d: wall depth; leaf_y / leaf_t: leaf centre y and thickness;
    lock_x / lock_z: lockset spindle position. Hardware that swings is parented to `leaf`, the rest to `root`.
    """
    mat_wood = mat_wood or _mat("Mat_Jamb_Wood", (0.80, 0.70, 0.55, 1.0), 0.6)
    mat_metal = mat_metal or _mat("Mat_Hinge_Brass", (0.78, 0.64, 0.36, 1.0), 0.38, 0.6)
    mat_rubber = _mat("Mat_Weatherstrip_Rubber", (0.08, 0.08, 0.09, 1.0), 0.9)
    hw, top = open_w / 2, sill_z + open_h
    jt = 0.75 * u                                               # 3/4 in jamb lining, the leaf keeps its clearance gap
    s = 1 if hinge_side == "L" else -1                          # hinge edge at x = -s * hw
    out = {}
    # jamb lining + head jamb (inside the opening, full wall depth)
    out["jamb_l"] = _box("Door_Jamb_L", (jt * 0.2, wall_d, open_h), (-hw + jt * 0.1, 0, sill_z + open_h / 2), mat_wood, root)
    out["jamb_r"] = _box("Door_Jamb_R", (jt * 0.2, wall_d, open_h), (hw - jt * 0.1, 0, sill_z + open_h / 2), mat_wood, root)
    out["head"] = _box("Door_Head_Jamb", (open_w, wall_d, jt * 0.2), (0, 0, top - jt * 0.1), mat_wood, root)
    # door stop on the inside face of the leaf (1/2 x 1-1/4 in) + weatherstrip on it
    sy = leaf_y + leaf_t / 2 + 0.5 * u                     # 1/4 in weatherstrip gap between leaf and stop
    stop_w = 1.25 * u
    for nm, size, c in (("L", (stop_w * 0.4, 0.5 * u, open_h), (-hw + stop_w * 0.2 + jt * 0.2, sy, sill_z + open_h / 2)),
                        ("R", (stop_w * 0.4, 0.5 * u, open_h), (hw - stop_w * 0.2 - jt * 0.2, sy, sill_z + open_h / 2)),
                        ("Head", (open_w, 0.5 * u, stop_w * 0.4), (0, sy, top - stop_w * 0.2 - jt * 0.2))):
        _box(f"Jamb_Stop_{nm}", size, c, mat_wood, root)
        ws = (size[0], 0.25 * u, size[2])
        _box(f"Weatherstrip_{nm}", ws, (c[0], sy - 0.375 * u, c[2]), mat_rubber, root)
    # three butt hinges 3.5 x 3.5 in: 7 in from the top, 11 in from the bottom, one centred
    hx = -s * hw
    z_bot, z_top = sill_z + 11 * u, top - 7 * u
    for i, hz in enumerate((z_bot, (z_bot + z_top) / 2, z_top), start=1):
        bz = hz + 1.75 * u
        _box(f"Hinge_{i}_Plate_Jamb", (0.1 * u, 1.6 * u, 3.5 * u), (hx + s * 0.05 * u, leaf_y - leaf_t / 2 + 0.8 * u, bz), mat_metal, root)
        _box(f"Hinge_{i}_Plate_Door", (0.1 * u, 1.6 * u, 3.5 * u), (hx + s * 0.25 * u, leaf_y - leaf_t / 2 + 0.8 * u, bz), mat_metal, leaf)
        _cyl(f"Hinge_{i}_Barrel", 0.3 * u, 3.5 * u, (hx + s * 0.15 * u, leaf_y - leaf_t / 2 - 0.15 * u, bz), (0, 0, 0), mat_metal, root)
        _cyl(f"Hinge_{i}_Pin_Cap", 0.32 * u, 0.2 * u, (hx + s * 0.15 * u, leaf_y - leaf_t / 2 - 0.15 * u, bz + 1.85 * u), (0, 0, 0), mat_metal, root)
    # latch strike on the lock jamb (1-1/4 x 2-3/4 in) + deadbolt strike 5.5 in above
    lx = s * hw
    dz = lock_z + 5.5 * u
    _box("Strike_Plate_Latch", (0.08 * u, 1.25 * u, 2.75 * u), (lx - s * 0.04 * u, leaf_y, lock_z), mat_metal, root)
    _box("Strike_Plate_Deadbolt", (0.08 * u, 1.25 * u, 2.75 * u), (lx - s * 0.04 * u, leaf_y, dz), mat_metal, root)
    # deadbolt on the leaf: keyed cylinder outside, thumb turn inside, bolt edge plate
    yo, yi = leaf_y - leaf_t / 2, leaf_y + leaf_t / 2
    _cyl("Deadbolt_Rose_Out", 1.1 * u, 0.3 * u, (lock_x, yo - 0.15 * u, dz), (1.5708, 0, 0), mat_metal, leaf, 24)
    _cyl("Deadbolt_Cylinder_Out", 0.55 * u, 0.4 * u, (lock_x, yo - 0.5 * u, dz), (1.5708, 0, 0), mat_metal, leaf)
    _cyl("Deadbolt_Rose_In", 1.1 * u, 0.3 * u, (lock_x, yi + 0.15 * u, dz), (1.5708, 0, 0), mat_metal, leaf, 24)
    _box("Deadbolt_ThumbTurn_In", (1.4 * u, 0.4 * u, 0.45 * u), (lock_x, yi + 0.5 * u, dz), mat_metal, leaf)
    _box("Deadbolt_Bolt_Faceplate", (0.08 * u, 1.0 * u, 2.25 * u), (lx - s * 0.2 * u, leaf_y, dz), mat_metal, leaf)
    _box("Latch_Faceplate", (0.08 * u, 1.0 * u, 2.25 * u), (lx - s * 0.2 * u, leaf_y, lock_z), mat_metal, leaf)
    # door sweep along the leaf bottom (inside face) + threshold
    _box("Door_Sweep", (open_w - 2 * u, 0.35 * u, 1.2 * u), (0, yi + 0.18 * u, sill_z + 0.9 * u), mat_rubber, leaf)
    if threshold:
        out["threshold"] = _box("Threshold_Sill", (open_w, wall_d + 1.0 * u, 0.6 * u), (0, 0, 0.3 * u), mat_metal, root)
    return out
