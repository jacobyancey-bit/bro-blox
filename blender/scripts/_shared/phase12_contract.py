"""
phase12_contract.py — the single Blender 5.3.1 contract every phase12 builder uses.

Builders import the shared primitives from here (directly or via the managed
block that scripts/wire_phase12_contracts.py inserts):

    from phase12_contract import export_glb, finish, make_mat

Rules this module enforces so builders (and the auto-repair LLM) never have to:
  * Materials: type-based OUTPUT_MATERIAL / BSDF_PRINCIPLED lookup; node_tree is
    only enabled via the deprecated `use_nodes` when it is genuinely missing.
  * Smooth shading: mesh.polygons.foreach_set("use_smooth", ...) — never the
    object-mode shade-smooth operator (context-dependent in background mode).
  * glTF export: kwargs are filtered against the operator's RNA properties, and
    legacy flags (export_selected / export_all / export_mesh_type) are never sent.
  * Single-asset mode: `blender ... -- --asset <id> --output <path>` makes a
    multi-asset builder export ONLY <id>, to <path>; every other export is skipped.
    If only --output x/<id>.glb is given, <id> is inferred from the file stem.
"""
from __future__ import annotations

import sys
from contextlib import contextmanager
from pathlib import Path

import bmesh
import bpy

_SHARED_DIR = str(Path(__file__).resolve().parent)
if _SHARED_DIR not in sys.path:
    sys.path.insert(0, _SHARED_DIR)

# Tested primitives, re-exported so `from phase12_contract import ...` covers everything.
from hb_helpers import (  # noqa: E402,F401
    add_beveled_box,
    add_collider_box,
    trim_colliders,
    add_cylinder,
    add_empty,
    add_pillowy_box,
    add_rounded_tire,
    parent_to,
    reset_scene,
    set_origin_to_point,
)

CHASSIS_SHELL_PREFIXES = (
    "Lid_Hinge_Hood",
    "Fender_Front",
    "Accent_Grille",
    "Lamp_",
)

FORBIDDEN_GLTF_KWARGS = frozenset({"export_selected", "export_all", "export_mesh_type"})

DEFAULT_PHASE_FOLDER = "phase12_vehicles"

# Assets actually written during this Blender session (useful for callers/tests).
EXPORTED: list[Path] = []


def repo_root() -> Path:
    return Path(__file__).resolve().parents[3]


def default_out_dir() -> Path:
    return repo_root() / "public" / "models" / DEFAULT_PHASE_FOLDER


# ---------------------------------------------------------------------------
# CLI (args after Blender's "--")
# ---------------------------------------------------------------------------
def _script_args() -> list[str]:
    return sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def _flag_value(args: list[str], flag: str) -> str | None:
    if flag in args:
        idx = args.index(flag)
        if idx + 1 < len(args):
            return args[idx + 1]
    return None


def cli_target() -> tuple[str | None, Path | None]:
    """Return (asset_id, output_path) requested on the command line, if any."""
    args = _script_args()
    asset = _flag_value(args, "--asset")
    output = _flag_value(args, "--output")
    out_path: Path | None = None
    if output:
        out_path = Path(output)
        if not out_path.is_absolute():
            out_path = (repo_root() / out_path).resolve()
        if asset is None and out_path.suffix.lower() == ".glb":
            asset = out_path.stem
    return asset, out_path


def resolve_cli_output(default_path: str | Path) -> Path:
    """Back-compat: --output if given, else default_path (repo-relative allowed)."""
    _, out = cli_target()
    target = out or Path(default_path)
    if not target.is_absolute():
        target = (repo_root() / target).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    return target


# ---------------------------------------------------------------------------
# Scene helpers
# ---------------------------------------------------------------------------
def reset_scene_53() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.cursor.location = (0.0, 0.0, 0.0)


@contextmanager
def edit_bmesh(obj: bpy.types.Object):
    prev_active = bpy.context.view_layer.objects.active
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(obj.data)
    try:
        yield bm
    finally:
        bmesh.update_edit_mesh(obj.data)
        bpy.ops.object.mode_set(mode="OBJECT")
        bpy.context.view_layer.objects.active = prev_active


def strip_chassis_shells(aid: str) -> list[str]:
    """base_chassis_* ship without body shells (hood/fenders/grille/lamps are separate modules)."""
    if not aid.startswith("base_chassis_"):
        return []
    removed: list[str] = []
    for obj in list(bpy.data.objects):
        if obj.name.startswith(CHASSIS_SHELL_PREFIXES):
            removed.append(obj.name)
            bpy.data.objects.remove(obj, do_unlink=True)
    return removed


def smooth_shade(obj: bpy.types.Object) -> None:
    polys = obj.data.polygons
    if len(polys):
        polys.foreach_set("use_smooth", [True] * len(polys))
        obj.data.update()


def connect_between(name: str, p0, p1, radius: float, mat=None, embed: float = 0.0, verts: int = 24):
    """Cylinder (rod, string, arm, shaft) whose end-cap centres sit exactly on p0 and p1.

    `embed` extends both ends by that distance so the rod sinks into what it connects.
    Never hand-compute Euler angles for a connector again.
    """
    from mathutils import Vector

    a, b = Vector(p0), Vector(p1)
    axis = b - a
    length = axis.length
    if length < 1e-6:
        raise ValueError(f"connect_between({name}): p0 and p1 coincide")
    d = axis.normalized()
    a, b = a - d * embed, b + d * embed
    obj = add_cylinder(name, radius, (b - a).length, (a + b) * 0.5, mat=mat, verts=verts)
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = d.to_track_quat("Z", "Y")
    bpy.context.view_layer.update()
    return obj


def pipe_route(name: str, points, radius: float, mat=None, embed: float = 0.02, verts: int = 24) -> list:
    """Bent pipe/hose/line through `points`: one connect_between per run + a sphere elbow at each bend.
    End runs sink `embed` into what they connect (port to port). Returns the created objects."""
    from mathutils import Vector

    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        raise ValueError(f"pipe_route({name}): needs >= 2 points")
    objs = []
    for i, (a, b) in enumerate(zip(pts, pts[1:]), 1):
        objs.append(connect_between(f"{name}_Run{i}", a, b, radius, mat=mat, embed=embed, verts=verts))
    for i, p in enumerate(pts[1:-1], 1):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=radius * 1.02, location=p, segments=24, ring_count=12)
        elbow = bpy.context.active_object
        elbow.name = f"{name}_Bend{i}"
        if mat:
            elbow.data.materials.append(mat)
        smooth_shade(elbow)
        objs.append(elbow)
    return objs


def write_product_sheet(aid: str, data: dict) -> Path:
    """Factory output next to the exported GLB: `<out_dir>/<aid>.product.json` (stock used, mass, interfaces, params).
    It lives in the attempt folder, so it is promoted to assets/built/<aid>/ only when the asset passes QA."""
    import json as _json

    want_asset, want_out = cli_target()
    out_dir = Path(want_out).parent if (want_out and want_asset == aid) else Path(__file__).resolve().parents[3] / ".work" / "products"
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"{aid}.product.json"
    path.write_text(_json.dumps({"asset": aid, **data}, indent=2), encoding="utf-8")
    return path


def built_socket(asset_id: str, socket: str):
    """World-free socket location (part-local, Blender coords) as exported, from the promoted geometry audit
    (assets/built/<id>/qa_report.json). Generated connectors read real port positions from here, so a port
    that moves in its builder moves the connector on the next build. Raises if the port isn't recorded."""
    import json as _json

    rep = Path(__file__).resolve().parents[3] / "assets" / "built" / asset_id / "qa_report.json"
    if not rep.is_file():
        raise RuntimeError(f"built_socket: no promoted report for {asset_id}; build it first (p12 build {asset_id})")
    st = (_json.loads(rep.read_text(encoding="utf-8")).get("geometry") or {}).get("socket_transforms") or {}
    if socket not in st:
        raise RuntimeError(f"built_socket: {asset_id} has no {socket} (have {sorted(st)}); rebuild {asset_id}")
    if any(abs(r) > 1e-4 for r in st[socket]["rot"]):
        raise RuntimeError(f"built_socket: {asset_id}.{socket} is rotated; connector routing assumes axis-aligned ports")
    return tuple(st[socket]["loc"])


def add_mount(name: str, location, rot_euler=(0.0, 0.0, 0.0)):
    """Anchor/socket empty for step-by-step assembly (Anchor_Mount on parts, Socket_* on parents)."""
    return add_empty(name, location, rot_euler)


def connectivity_report(aid: str) -> list[dict]:
    """Build-time connection check: same clustering as the post-render geometry audit, with part names."""
    audit_dir = str(Path(__file__).resolve().parents[1] / "audit")
    if audit_dir not in sys.path:
        sys.path.insert(0, audit_dir)
    import geometry_audit

    info = geometry_audit.audit_scene(list(bpy.context.scene.objects))
    for d in info.get("detached_unpaired", []):
        print(f"[{aid}] CONNECTIVITY WARNING: detached {', '.join(d['objects'])} -> nearest {d['nearest']} "
              f"gap {d['gap']} ft")
    return info.get("detached_unpaired", [])


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------
def ensure_principled_material(mat: bpy.types.Material):
    """Return (node_tree, principled_bsdf, material_output), linked, found by node *type*."""
    nt = getattr(mat, "node_tree", None)
    if nt is None:  # only legacy/empty materials need the deprecated toggle
        mat.use_nodes = True
        nt = mat.node_tree
    nodes = nt.nodes

    out = next((n for n in nodes if n.type == "OUTPUT_MATERIAL" and getattr(n, "is_active_output", False)), None) or next(
        (n for n in nodes if n.type == "OUTPUT_MATERIAL"), None
    )
    if out is None:
        out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")

    surface_in = out.inputs.get("Surface") or out.inputs[0]
    bsdf_out = next((s for s in bsdf.outputs if getattr(s, "type", "") == "SHADER"), None) or bsdf.outputs[0]
    if not any(l.from_node == bsdf and l.to_node == out and l.to_socket == surface_in for l in nt.links):
        nt.links.new(bsdf_out, surface_in)
    return nt, bsdf, out


def _set_input(bsdf, name: str, value) -> None:
    sock = bsdf.inputs.get(name)
    if sock is not None:
        sock.default_value = value


def make_mat(name, rgba, roughness=0.78, metallic=0.0, alpha=1.0, emission=None, emission_strength=0.0):
    """Drop-in replacement for hb_helpers.make_mat without name-based node lookups."""
    mat = bpy.data.materials.new(name=name)
    _, bsdf, _ = ensure_principled_material(mat)
    _set_input(bsdf, "Base Color", rgba)
    _set_input(bsdf, "Roughness", roughness)
    _set_input(bsdf, "Metallic", metallic)
    if alpha < 1.0:
        _set_input(bsdf, "Alpha", alpha)
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    if emission is not None:
        _set_input(bsdf, "Emission Color", emission)
        _set_input(bsdf, "Emission Strength", emission_strength)
    return mat


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------
def gltf_kwargs(filepath: str | Path) -> dict:
    """Blender 5.3.1-safe kwargs for bpy.ops.export_scene.gltf (filtered by RNA)."""
    desired = {
        "filepath": str(filepath),
        "export_format": "GLB",
        "use_selection": False,
        "use_visible": False,
        "export_yup": True,
        "export_apply": True,
        "export_extras": True,
    }
    op = bpy.ops.export_scene.gltf
    valid = set(op.get_rna_type().properties.keys())
    return {k: v for k, v in desired.items() if k in valid and k not in FORBIDDEN_GLTF_KWARGS}


def export_glb(filepath, phase_folder=None) -> Path | None:
    """Signature-compatible with hb_helpers.export_glb, plus single-asset CLI routing.

    Returns the written path, or None when this asset was skipped because the
    command line asked for a different one.
    """
    target = Path(filepath)
    if phase_folder is not None and not target.is_absolute():
        target = repo_root() / "public" / "models" / phase_folder / target
    aid = target.stem

    want_asset, want_out = cli_target()
    if want_asset is not None and aid != want_asset:
        print(f"[phase12_contract] skip export {aid} (target is {want_asset})")
        return None
    if want_out is not None:
        target = want_out
    if not target.is_absolute():
        target = (repo_root() / target).resolve()

    stripped = strip_chassis_shells(aid)
    if stripped:
        print(f"[{aid}] stripped shells: {stripped}")

    try:
        connectivity_report(aid)
    except Exception as exc:  # the check must never block an export
        print(f"[{aid}] connectivity check skipped: {exc}")

    trim_colliders()  # bot fix wave 1: no invisible walls past the mesh
    target.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(**gltf_kwargs(target))
    EXPORTED.append(target)
    print(f"Exported {target}")
    return target


def run_builders(builders) -> int:
    """Run every builder of a multi-asset script, isolating failures.

    Full batch (no --asset): any failure raises, as before.
    Single-asset mode: a failing *sibling* builder is logged and skipped, so one
    broken product (e.g. a connector whose upstream part is not built yet) can
    never kill the target. Raises only if the target itself was not exported.
    Returns the number of builders that ran cleanly.
    """
    want_asset, _ = cli_target()
    ok = 0
    errors: list[str] = []
    for fn in builders:
        try:
            fn()
            ok += 1
        except Exception as exc:
            if want_asset is None:
                raise
            errors.append(f"{fn.__name__}: {type(exc).__name__}: {exc}")
            print(f"[phase12_contract] sibling builder {fn.__name__} failed (target {want_asset}): {exc}")
    # export_glb skips every non-target asset in single-asset mode, so any export is the target
    if want_asset is not None and not EXPORTED:
        detail = "; ".join(errors) or "no builder exported it"
        raise RuntimeError(f"target {want_asset} was not exported ({detail})")
    return ok


def finish(root, aid, size=None, center=None, out_dir: str | Path | None = None) -> Path | None:
    """Standard builder tail: optional collider box parented to root, then export (export trims it to the mesh)."""
    if size is not None:
        parent_to(add_collider_box("Collider_Box_01", size, center or (0, 0, 0)), root)
    return export_glb(Path(out_dir or default_out_dir()) / f"{aid}.glb")
