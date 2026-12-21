#!/usr/bin/env python3
"""
render_thumbnails.py

Headless Blender 5.3 script that imports a glTF 2.0 (.glb) asset, frames its
combined bounding box, lights it with a neutral 3-point + underside rig, and
renders 6 transparent-background EEVEE orbit views for multi-angle QA grading:
    front.png, back.png, left.png, right.png, top.png, bottom.png

Usage:
    blender --background --python blender/scripts/render_thumbnails.py -- \
        --input assets/_staging/item.glb \
        --output-dir assets/_staging/item \
        [--size 512]
"""

import argparse
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Render 6-angle EEVEE thumbnails from a .glb file.")
    parser.add_argument("--input", required=True, help="Path to input .glb file.")
    parser.add_argument("--output-dir", required=True, help="Directory to write angle PNGs into.")
    parser.add_argument("--size", type=int, default=512, help="Square render resolution in pixels.")
    parser.add_argument("--distance-mult", type=float, default=2.8, help="Camera distance multiplier from bounding radius.")
    return parser.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(glb_path: Path) -> None:
    if not glb_path.is_file():
        raise FileNotFoundError(f"GLB file not found: {glb_path}")
    bpy.ops.import_scene.gltf(filepath=str(glb_path))


def get_scene_bounds() -> tuple[Vector, float]:
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError("No mesh objects found in imported .glb.")

    depsgraph = bpy.context.evaluated_depsgraph_get()
    world_corners = []
    for obj in meshes:
        eval_obj = obj.evaluated_get(depsgraph)
        world_corners.extend(eval_obj.matrix_world @ Vector(corner) for corner in eval_obj.bound_box)

    min_v = Vector((min(v.x for v in world_corners), min(v.y for v in world_corners), min(v.z for v in world_corners)))
    max_v = Vector((max(v.x for v in world_corners), max(v.y for v in world_corners), max(v.z for v in world_corners)))

    center = (min_v + max_v) * 0.5
    radius = max((max_v - min_v).length * 0.5, 0.1)
    return center, radius


def add_area_light(name: str, location: Vector, target: Vector, energy: float, size: float) -> None:
    light_data = bpy.data.lights.new(name=name, type="AREA")
    light_data.energy = energy
    light_data.size = size
    light_obj = bpy.data.objects.new(name=name, object_data=light_data)
    bpy.context.scene.collection.objects.link(light_obj)
    light_obj.location = location
    direction = target - location
    light_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def setup_lighting(center: Vector, dist: float) -> None:
    # Neutral 3-point + underside fill so back/side/bottom textures grade accurately
    scale_energy = max(dist * dist * 12.0, 40.0)
    light_size = max(dist * 0.6, 0.5)

    add_area_light("KeyLight", center + Vector((dist, -dist, dist)), center, scale_energy * 1.2, light_size)
    add_area_light("FillLight", center + Vector((-dist, -dist * 0.6, dist * 0.4)), center, scale_energy * 0.6, light_size)
    add_area_light("RimLight", center + Vector((0.0, dist, dist * 0.8)), center, scale_energy * 0.8, light_size)
    add_area_light("BottomFill", center + Vector((0.0, 0.0, -dist)), center, scale_energy * 0.5, light_size)


def configure_render(scene: bpy.types.Scene, size: int) -> None:
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "AgX"


def create_camera(scene: bpy.types.Scene) -> bpy.types.Object:
    cam_data = bpy.data.cameras.new(name="TurntableCam")
    cam_data.lens = 50.0
    cam_data.clip_start = 0.01
    cam_data.clip_end = 1000.0
    cam_obj = bpy.data.objects.new(name="TurntableCam", object_data=cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return cam_obj


def render_angles(
    scene: bpy.types.Scene,
    cam_obj: bpy.types.Object,
    center: Vector,
    dist: float,
    output_dir: Path,
) -> None:
    # Small Y offset on top/bottom prevents gimbal lock in to_track_quat
    angles = {
        "front": Vector((0.0, -dist, 0.0)),
        "back": Vector((0.0, dist, 0.0)),
        "left": Vector((-dist, 0.0, 0.0)),
        "right": Vector((dist, 0.0, 0.0)),
        "top": Vector((0.0, -0.01, dist)),
        "bottom": Vector((0.0, -0.01, -dist)),
    }

    for name, offset in angles.items():
        cam_obj.location = center + offset
        direction = center - cam_obj.location
        cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

        out_path = output_dir / f"{name}.png"
        scene.render.filepath = str(out_path)
        bpy.ops.render.render(write_still=True)
        print(f"[render_thumbnails] Saved {out_path}")


def main() -> None:
    args = parse_args()
    input_glb = Path(args.input).resolve()
    output_dir = Path(args.output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    clear_scene()
    import_glb(input_glb)

    scene = bpy.context.scene
    center, radius = get_scene_bounds()
    dist = radius * args.distance_mult

    configure_render(scene, args.size)
    setup_lighting(center, dist)
    cam_obj = create_camera(scene)
    render_angles(scene, cam_obj, center, dist, output_dir)


if __name__ == "__main__":
    main()
