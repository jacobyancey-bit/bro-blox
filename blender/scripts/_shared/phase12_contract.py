from __future__ import annotations

import sys
from contextlib import contextmanager
from pathlib import Path
import bmesh
import bpy

CHASSIS_SHELL_PREFIXES = (
    "Lid_Hinge_Hood",
    "Fender_Front",
    "Accent_Grille",
    "Lamp_",
)

def repo_root() -> Path:
    return Path(__file__).resolve().parents[3]

def resolve_cli_output(default_path: str | Path) -> Path:
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        if "--output" in args:
            idx = args.index("--output")
            if idx + 1 < len(args):
                out = Path(args[idx + 1])
                if not out.is_absolute():
                    out = (repo_root() / out).resolve()
                out.parent.mkdir(parents=True, exist_ok=True)
                return out
    out = Path(default_path)
    if not out.is_absolute():
        out = (repo_root() / out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    return out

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
    if not aid.startswith("base_chassis_"):
        return []
    removed: list[str] = []
    for obj in list(bpy.data.objects):
        if obj.name.startswith(CHASSIS_SHELL_PREFIXES):
            removed.append(obj.name)
            bpy.data.objects.remove(obj, do_unlink=True)
    return removed

def export_glb_safe(filepath: str | Path) -> Path:
    target = Path(filepath)
    if not target.is_absolute():
        target = (repo_root() / target).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB")
    return target
