#!/usr/bin/env python3
import argparse, json, math, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageDraw

BLENDER_SNIPPET = """
import math, sys
import bpy
from mathutils import Vector

glb_path, out_png = sys.argv[sys.argv.index("--") + 1 :][:2]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path, disable_bone_shape=True)

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError(f"No meshes in {glb_path}")

corners = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
min_v = Vector((min(v.x for v in corners), min(v.y for v in corners), min(v.z for v in corners)))
max_v = Vector((max(v.x for v in corners), max(v.y for v in corners), max(v.z for v in corners)))
center = (min_v + max_v) * 0.5
extent = max(max_v.x - min_v.x, max_v.y - min_v.y, max_v.z - min_v.z, 0.05)

bpy.ops.mesh.primitive_plane_add(size=extent * 6, location=(center.x, center.y, min_v.z))
bpy.context.active_object.is_shadow_catcher = True

bpy.ops.object.light_add(type="SUN", location=(4, -4, 6))
sun = bpy.context.active_object
sun.data.energy = 2.5
sun.rotation_euler = (math.radians(45), 0, math.radians(35))

world = bpy.data.worlds.new("SheetWorld")
bpy.context.scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs["Color"].default_value = (0.16, 0.16, 0.18, 1.0)
    bg.inputs["Strength"].default_value = 0.7

cam_data = bpy.data.cameras.new("Cam")
cam = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam)
bpy.context.scene.camera = cam

dist = extent * 2.4
cam.location = center + Vector((dist * 0.75, -dist * 0.85, dist * 0.55))
cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 24
scene.render.resolution_x = 512
scene.render.resolution_y = 512
scene.render.filepath = out_png
bpy.ops.render.render(write_still=True)
"""

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--manifest", default="assets/catalog_manifest.json")
    p.add_argument("--blender-bin", default=r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
    p.add_argument("--out", default="assets/built/contact_sheet.png")
    p.add_argument("--cols", type=int, default=3)
    args = p.parse_args()

    manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    assets = manifest.get("assets", [])

    with tempfile.TemporaryDirectory(prefix="sheet_") as tmp:
        tmp_dir = Path(tmp)
        helper = tmp_dir / "render_one.py"
        helper.write_text(BLENDER_SNIPPET, encoding="utf-8")

        tiles = []
        for a in assets:
            aid = a["asset_id"]
            glb = Path(a["output_glb"])
            stats = a.get("last_stats", {})
            verts = stats.get("vertices", "?")
            mats = ",".join(stats.get("materials", [])) or "none"
            caption = f"{aid} | v={verts} | {mats}"

            out_png = tmp_dir / f"{aid}.png"
            if glb.is_file():
                subprocess.run([args.blender_bin, "--background", "--python", str(helper), "--", str(glb), str(out_png)], check=False, capture_output=True)
            img = Image.open(out_png).convert("RGB") if out_png.is_file() else Image.new("RGB", (512, 512), (60, 25, 25))

            bar_h = 44
            card = Image.new("RGB", (img.width, img.height + bar_h), (24, 24, 28))
            card.paste(img, (0, 0))
            ImageDraw.Draw(card).text((12, img.height + 12), caption, fill=(235, 235, 240))
            tiles.append(card)

        cols = max(1, args.cols)
        rows = math.ceil(len(tiles) / cols)
        tw, th = tiles[0].size
        sheet = Image.new("RGB", (cols * tw, rows * th), (18, 18, 20))
        for i, tile in enumerate(tiles):
            r, c = divmod(i, cols)
            sheet.paste(tile, (c * tw, r * th))

        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(out_path)
        print(f"Saved contact sheet: {out_path} ({sheet.size[0]}x{sheet.size[1]})")

if __name__ == "__main__":
    main()