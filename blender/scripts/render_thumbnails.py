#!/usr/bin/env python3
"""
render_thumbnails.py

Headless Blender 5.3 script that imports a glTF 2.0 (.glb) asset, frames each
view to the combined bounding box (colliders excluded), lights it with a neutral 3-point + underside rig, and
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
    parser.add_argument("--distance-mult", type=float, default=2.8, help="Camera distance multiplier from bounding radius (--framing sphere only).")
    parser.add_argument(
        "--framing",
        choices=("fit", "sphere"),
        default="fit",
        help="fit: per-view distance so the object's projected extent fills --fill of the frame; "
        "sphere: legacy fixed distance = bounding radius * --distance-mult for every view.",
    )
    parser.add_argument("--fill", type=float, default=0.85, help="Fraction of the frame the larger projected extent fills (fit).")
    return parser.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(glb_path: Path) -> None:
    if not glb_path.is_file():
        raise FileNotFoundError(f"GLB file not found: {glb_path}")
    bpy.ops.import_scene.gltf(filepath=str(glb_path), disable_bone_shape=True)  # skinned GLBs: no bone-shape mesh in renders


COLLIDER_PREFIXES = ("Collider_", "UCX_", "COL_")


def hide_colliders() -> list[str]:
    """Collision proxies are exported to glTF but must not be rendered or framed."""
    hidden = []
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.name.startswith(COLLIDER_PREFIXES):
            obj.hide_render = True
            hidden.append(obj.name)
    return hidden


def get_scene_bounds() -> tuple[Vector, Vector, float]:
    meshes = [
        obj for obj in bpy.context.scene.objects
        if obj.type == "MESH" and not obj.name.startswith(COLLIDER_PREFIXES)
    ]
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
    half = (max_v - min_v) * 0.5
    radius = max(half.length, 0.1)
    return center, half, radius


# view -> (camera offset direction, image-plane axis indices (horizontal, vertical), depth axis index)
VIEWS = {
    "front": (Vector((0.0, -1.0, 0.0)), (0, 2), 1),
    "back": (Vector((0.0, 1.0, 0.0)), (0, 2), 1),
    "left": (Vector((-1.0, 0.0, 0.0)), (1, 2), 0),
    "right": (Vector((1.0, 0.0, 0.0)), (1, 2), 0),
    "top": (Vector((0.0, -0.0001, 1.0)), (0, 1), 2),
    "bottom": (Vector((0.0, -0.0001, -1.0)), (0, 1), 2),
}


def fit_distance(half: Vector, view: str, cam_data, fill: float) -> float:
    """Distance from bbox center so the view's larger projected half-extent fills `fill` of the frame."""
    _, (ih, iv), depth_axis = VIEWS[view]
    tan_half = (cam_data.sensor_width * 0.5) / cam_data.lens  # square render => same FOV both axes
    # Floor only guards against a zero extent; a 0.05 ft floor mis-framed every part under 1.2 in (coin cells, nuts).
    # Camera clip_start (0.01) stays inside the nearest face for any object larger than ~0.01 ft.
    extent = max(half[ih], half[iv], 0.002)
    return half[depth_axis] + extent / (tan_half * max(min(fill, 0.98), 0.1))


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
    distances: dict[str, float],
    output_dir: Path,
) -> None:
    for name, (direction, _, _) in VIEWS.items():
        dist = distances[name]
        cam_obj.location = center + direction.normalized() * dist
        cam_obj.data.clip_end = max(1000.0, dist * 4.0)
        look = center - cam_obj.location
        cam_obj.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()

        out_path = output_dir / f"{name}.png"
        scene.render.filepath = str(out_path)
        bpy.ops.render.render(write_still=True)
        print(f"[render_thumbnails] Saved {out_path} (dist={dist:.3f})")


def main() -> None:
    args = parse_args()
    input_glb = Path(args.input).resolve()
    output_dir = Path(args.output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    # Measured geometry audit in the same Blender session (writes geometry.json next to the renders)
    import json

    sys.path.insert(0, str(Path(__file__).resolve().parent / "audit"))
    import geometry_audit

    (output_dir / "geometry.json").write_text(json.dumps(geometry_audit.audit(input_glb), indent=2), encoding="utf-8")

    clear_scene()
    import_glb(input_glb)

    scene = bpy.context.scene
    hidden = hide_colliders()
    if hidden:
        print(f"[render_thumbnails] Hidden collision proxies: {hidden}")
    center, half, radius = get_scene_bounds()

    configure_render(scene, args.size)
    cam_obj = create_camera(scene)
    if args.framing == "fit":
        distances = {v: fit_distance(half, v, cam_obj.data, args.fill) for v in VIEWS}
    else:
        distances = {v: radius * args.distance_mult for v in VIEWS}
    setup_lighting(center, radius * args.distance_mult)  # lighting rig unchanged across framing modes
    render_angles(scene, cam_obj, center, distances, output_dir)

    (output_dir / "framing.json").write_text(json.dumps({
        "mode": args.framing,
        "fill": args.fill if args.framing == "fit" else None,
        "bbox_center": [round(c, 4) for c in center],
        "bbox_size": [round(h * 2, 4) for h in half],
        "bounding_radius": round(radius, 4),
        "camera_lens_mm": cam_obj.data.lens,
        "camera_sensor_mm": cam_obj.data.sensor_width,
        "camera_distance": {k: round(v, 4) for k, v in distances.items()},
        "hidden_colliders": hidden,
        "resolution": args.size,
    }, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
