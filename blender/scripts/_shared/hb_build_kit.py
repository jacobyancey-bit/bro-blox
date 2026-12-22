"""
Shared geometry kit for Hearth & Beam architecture / wall-decor builders.

- BoxBatch: many boxes merged into ONE mesh (one draw call) with box-projected UVs.
    uv_mode="world": 1 UV unit = 4 ft, so wallpaper / siding / fluted glass tile at true scale.
    uv_mode="fit":   every face spans 0..1 (art canvases, screens).
- extrude_profile: extrude an XZ outline (arches, half-round transoms) along Y.
- arc_points: points along a circular arc in the XZ plane.
- Every mesh built here gets eased hard edges + smooth weighted normals (ease_edges), as the plant gates expect.

Conventions: 1 unit = 1 ft, Blender Z-up, wall length along X, thickness along Y,
front face = -Y (exports to +Z in three.js via export_yup).
"""
import math
import bpy
import bmesh
from mathutils import Matrix, Vector

WORLD_UV_SCALE = 0.25  # 1 UV unit per 4 ft
EASE_FT = 0.012        # eased (rounded-over) edge on every hard corner, ~1/7 in: real stock is never knife-sharp
EASE_FRAC = 0.2        # ...but never more than this share of the thinnest part, so thin plates keep their faces
SHARP_DEG = 30.0       # only edges sharper than this get eased; arcs and curved runs stay as modelled


def _face_uv_axes(normal):
    ax, ay, az = abs(normal.x), abs(normal.y), abs(normal.z)
    if ay >= ax and ay >= az:
        return 0, 2  # front/back faces: u = x, v = z
    if ax >= ay and ax >= az:
        return 1, 2  # side faces: u = y, v = z
    return 0, 1      # top/bottom: u = x, v = y


def assign_box_uvs(bm, uv_mode="world"):
    uv_layer = bm.loops.layers.uv.verify()
    bm.normal_update()
    for face in bm.faces:
        ua, va = _face_uv_axes(face.normal)
        if uv_mode == "fit":
            us = [l.vert.co[ua] for l in face.loops]
            vs = [l.vert.co[va] for l in face.loops]
            u0, u1 = min(us), max(us)
            v0, v1 = min(vs), max(vs)
            du = (u1 - u0) or 1.0
            dv = (v1 - v0) or 1.0
            flip = face.normal[1] > 0.5 or face.normal[0] < -0.5
            for loop in face.loops:
                u = (loop.vert.co[ua] - u0) / du
                if flip:
                    u = 1.0 - u
                loop[uv_layer].uv = (u, (loop.vert.co[va] - v0) / dv)
        else:
            for loop in face.loops:
                loop[uv_layer].uv = (loop.vert.co[ua] * WORLD_UV_SCALE, loop.vert.co[va] * WORLD_UV_SCALE)


def ease_edges(bm, min_dim):
    """Bevel the hard edges (dihedral > SHARP_DEG) by EASE_FT, capped by EASE_FRAC of the thinnest part.
    Gives the smooth-normal rounding the plant geometry gate expects (A-rules) without changing silhouettes."""
    bm.normal_update()
    sharp = [e for e in bm.edges if len(e.link_faces) == 2
             and math.degrees(e.link_faces[0].normal.angle(e.link_faces[1].normal, 0.0)) > SHARP_DEG]
    width = min(EASE_FT, max(min_dim, 1e-4) * EASE_FRAC)
    if sharp and width > 1e-5:
        bmesh.ops.bevel(bm, geom=sharp, offset=width, offset_type="OFFSET", segments=2, profile=0.5,
                        affect="EDGES", clamp_overlap=True)


def _smooth_weighted(obj):
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    mod = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
    mod.keep_sharp = True
    prev = bpy.context.view_layer.objects.active
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.modifier_apply(modifier=mod.name)
    except RuntimeError:
        obj.modifiers.remove(mod)
    bpy.context.view_layer.objects.active = prev


def bm_to_object(bm, name, mat=None, uv_mode="world", min_dim=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if min_dim is not None:
        ease_edges(bm, min_dim)
    assign_box_uvs(bm, uv_mode)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    if min_dim is not None:
        _smooth_weighted(obj)
    return obj


class BoxBatch:
    """Accumulates axis-aligned or rotated boxes into a single mesh."""

    def __init__(self, name, mat=None, uv_mode="world"):
        self.name = name
        self.mat = mat
        self.uv_mode = uv_mode
        self.bm = bmesh.new()
        self.count = 0
        self.min_dim = float("inf")

    def add(self, size, center, rot=(0.0, 0.0, 0.0)):
        sx, sy, sz = size
        if sx <= 0 or sy <= 0 or sz <= 0:
            return self
        m = (
            Matrix.Translation(Vector(center))
            @ Matrix.Rotation(rot[2], 4, 'Z')
            @ Matrix.Rotation(rot[1], 4, 'Y')
            @ Matrix.Rotation(rot[0], 4, 'X')
            @ Matrix.Diagonal((sx, sy, sz, 1.0))
        )
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        self.count += 1
        self.min_dim = min(self.min_dim, sx, sy, sz)
        return self

    def add_span(self, x0, x1, y0, y1, z0, z1):
        """Box from min/max corners."""
        return self.add((x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))

    def build(self):
        if self.count == 0:
            self.bm.free()
            return None
        return bm_to_object(self.bm, self.name, self.mat, self.uv_mode, min_dim=self.min_dim)


def arc_points(cx, cz, r, a0, a1, segs):
    """Points on an arc in XZ from angle a0 to a1 (radians, 0 = +X, pi/2 = +Z)."""
    return [
        (cx + r * math.cos(a0 + (a1 - a0) * i / segs), cz + r * math.sin(a0 + (a1 - a0) * i / segs))
        for i in range(segs + 1)
    ]


def extrude_profile(name, outline_xz, y0, y1, mat=None, uv_mode="world"):
    """Extrude a simple (possibly concave) XZ polygon between Y = y0 and Y = y1."""
    bm = bmesh.new()
    front = [bm.verts.new((x, y0, z)) for x, z in outline_xz]
    back = [bm.verts.new((x, y1, z)) for x, z in outline_xz]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(outline_xz)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    return bm_to_object(bm, name, mat, uv_mode, min_dim=abs(y1 - y0))


def wall_infill(batch, opening, width=4.0, height=8.0, thick=0.5):
    """Add the wall around a rectangular opening (x0, x1, z0, z1) to a BoxBatch."""
    x0, x1, z0, z1 = opening
    hw, ht = width / 2.0, thick / 2.0
    batch.add_span(-hw, hw, -ht, ht, 0.0, z0)
    batch.add_span(-hw, hw, -ht, ht, z1, height)
    batch.add_span(-hw, x0, -ht, ht, z0, z1)
    batch.add_span(x1, hw, -ht, ht, z0, z1)
    return batch


def frame_ring(batch, x0, x1, z0, z1, member, y0, y1):
    """Rectangular frame of square members inside the bounds (x0..x1, z0..z1)."""
    batch.add_span(x0, x1, y0, y1, z0, z0 + member)
    batch.add_span(x0, x1, y0, y1, z1 - member, z1)
    batch.add_span(x0, x0 + member, y0, y1, z0 + member, z1 - member)
    batch.add_span(x1 - member, x1, y0, y1, z0 + member, z1 - member)
    return batch


def extrude_plan(name, outline_xy, z0, z1, mat=None, uv_mode="world"):
    """Extrude a simple (possibly concave) XY floor-plan polygon between Z = z0 and Z = z1."""
    bm = bmesh.new()
    bottom = [bm.verts.new((x, y, z0)) for x, y in outline_xy]
    top = [bm.verts.new((x, y, z1)) for x, y in outline_xy]
    bm.faces.new(bottom)
    bm.faces.new(list(reversed(top)))
    n = len(outline_xy)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bottom[i], bottom[j], top[j], top[i]))
    return bm_to_object(bm, name, mat, uv_mode, min_dim=abs(z1 - z0))
