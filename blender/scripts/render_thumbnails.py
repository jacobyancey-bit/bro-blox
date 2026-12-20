"""
Batch-render crisp 256x256 transparent isometric thumbnails for all placeable
Hearth & Beam 3D assets in public/models/** -> public/thumbnails/assets/<id>.png.

Run with:
  blender --background --python blender/scripts/render_thumbnails.py
"""
import os
import math
import glob
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
MODELS_ROOT = os.path.join(REPO_ROOT, "public", "models")
OUT_DIR = os.path.join(REPO_ROOT, "public", "thumbnails", "assets")

SKIP_FOLDERS = {"avatar"}


def pick_engine(scene):
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT", "BLENDER_WORKBENCH"):
        try:
            scene.render.engine = eng
            return eng
        except Exception:
            continue
    return scene.render.engine


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    eng = pick_engine(scene)

    scene.render.resolution_x = 256
    scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'

    if hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 16
        if hasattr(scene.eevee, "use_gtao"):
            scene.eevee.use_gtao = True

    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0.15

    # Soft warm world fill so shadows stay cozy and readable
    world = bpy.data.worlds.new("ThumbWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.98, 0.95, 0.89, 1.0)
        bg.inputs[1].default_value = 0.72

    # Warm key sun + cool-cream rim sun
    key_data = bpy.data.lights.new("KeySun", type='SUN')
    key_data.energy = 2.6
    key_data.color = (1.0, 0.96, 0.88)
    key_obj = bpy.data.objects.new("KeySun", key_data)
    key_obj.rotation_euler = (math.radians(48), math.radians(16), math.radians(-35))
    bpy.context.collection.objects.link(key_obj)

    fill_data = bpy.data.lights.new("FillSun", type='SUN')
    fill_data.energy = 1.15
    fill_data.color = (0.90, 0.95, 1.0)
    fill_obj = bpy.data.objects.new("FillSun", fill_data)
    fill_obj.rotation_euler = (math.radians(62), math.radians(-10), math.radians(145))
    bpy.context.collection.objects.link(fill_obj)

    # Orthographic isometric camera
    cam_data = bpy.data.cameras.new("IsoCam")
    cam_data.type = 'ORTHO'
    cam_data.clip_start = 0.05
    cam_data.clip_end = 250.0
    cam_obj = bpy.data.objects.new("IsoCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    return scene, cam_obj, eng


def clear_imported(keep_names):
    for obj in list(bpy.data.objects):
        if obj.name not in keep_names:
            bpy.data.objects.remove(obj, do_unlink=True)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def frame_isometric(cam_obj, meshes):
    # Compute combined world-space bounding box of visible meshes
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    for obj in meshes:
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)

    center = (min_v + max_v) * 0.5
    size = max_v - min_v
    radius = max(size.length * 0.5, 0.25)

    # Front-right-top isometric angle (Blender: -Y is front, +X is right, +Z is up)
    cam_dir = Vector((0.72, -0.82, 0.62)).normalized()
    cam_obj.location = center + cam_dir * (radius * 4.5 + 2.0)
    direction = (center - cam_obj.location).normalized()
    cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    # Project all 8 bbox corners onto camera local XY to get tight ortho scale
    bpy.context.view_layer.update()
    inv_cam = cam_obj.matrix_world.inverted()
    max_xy = 0.1
    for dx in (min_v.x, max_v.x):
        for dy in (min_v.y, max_v.y):
            for dz in (min_v.z, max_v.z):
                local = inv_cam @ Vector((dx, dy, dz))
                max_xy = max(max_xy, abs(local.x), abs(local.y))

    cam_obj.data.ortho_scale = max_xy * 2.28


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    scene, cam_obj, eng = setup_scene()
    keep_names = {"KeySun", "FillSun", "IsoCam"}
    print(f"[render_thumbnails] Using engine: {eng}")

    glb_paths = sorted(glob.glob(os.path.join(MODELS_ROOT, "*", "*.glb")))
    rendered = 0

    for glb_path in glb_paths:
        folder = os.path.basename(os.path.dirname(glb_path))
        if folder in SKIP_FOLDERS:
            continue
        asset_id = os.path.splitext(os.path.basename(glb_path))[0]
        # Skip modular sub-part pieces (they're picked inside the Structural Customizer, not the dock)
        if asset_id.startswith("part_"):
            continue

        out_png = os.path.join(OUT_DIR, f"{asset_id}.png")
        if os.environ.get("SKIP_EXISTING") == "1" and os.path.exists(out_png):
            continue

        clear_imported(keep_names)
        bpy.ops.import_scene.gltf(filepath=glb_path)

        visible_meshes = []
        for obj in list(bpy.data.objects):
            if obj.name in keep_names:
                continue
            if obj.type == 'MESH':
                if obj.name.startswith("Collider_") or "Collider" in obj.name:
                    obj.hide_render = True
                    obj.hide_viewport = True
                else:
                    visible_meshes.append(obj)

        if not visible_meshes:
            continue

        frame_isometric(cam_obj, visible_meshes)
        out_png = os.path.join(OUT_DIR, f"{asset_id}.png")
        scene.render.filepath = out_png
        bpy.ops.render.render(write_still=True)
        rendered += 1

    print(f"[render_thumbnails] Rendered {rendered} isometric thumbnails to {OUT_DIR}")


if __name__ == "__main__":
    main()
