import sys, os, math
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from hb_helpers import *


def build_mirror_cabinet():
    reset_scene()
    root = bpy.data.objects.new("bath_mirror_cabinet", None)
    bpy.context.collection.objects.link(root)
    mc = make_mat("Mat_Cab_White", (0.94, 0.93, 0.90, 1.0), 0.65)
    mm = make_mat("Mat_Mirror", (0.88, 0.92, 0.94, 1.0), 0.08, 0.85)
    parent_to(add_beveled_box("Mirror_Body", (2.4, 0.45, 2.6), (0, 0.02, 1.3), mc, 0.02, 2), root)
    dl = add_beveled_box("Cabinet_Door_L", (1.16, 0.08, 2.46), (-0.59, -0.22, 1.3), mm, 0.015, 1)
    set_origin_to_point(dl, (-1.17, -0.22, 1.3)); parent_to(dl, root)
    dr = add_beveled_box("Cabinet_Door_R", (1.16, 0.08, 2.46), (0.59, -0.22, 1.3), mm, 0.015, 1)
    set_origin_to_point(dr, (1.17, -0.22, 1.3)); parent_to(dr, root)
    export_glb("bath_mirror_cabinet.glb", "bathroom")


def build_towel_rack():
    reset_scene()
    root = bpy.data.objects.new("bath_towel_rack", None)
    bpy.context.collection.objects.link(root)
    mb = make_mat("Mat_Brass", (0.78, 0.64, 0.36, 1.0), 0.35, 0.45)
    parent_to(add_cylinder("Rack_Bar", 0.04, 1.75, (0, -0.26, 0), (0, math.pi / 2, 0), mb), root)
    parent_to(add_beveled_box("Mount_L", (0.12, 0.28, 0.14), (-0.82, -0.14, 0), mb, 0.02, 1), root)
    parent_to(add_beveled_box("Mount_R", (0.12, 0.28, 0.14), (0.82, -0.14, 0), mb, 0.02, 1), root)
    export_glb("bath_towel_rack.glb", "bathroom")


def build_tile_trim():
    reset_scene()
    root = bpy.data.objects.new("bath_trim_tile_4", None)
    bpy.context.collection.objects.link(root)
    mt = make_mat("Mat_Tile_Sage", (0.74, 0.82, 0.78, 1.0), 0.45)
    parent_to(add_beveled_box("Tile_Panel", (4.0, 0.15, 4.0), (0, -0.075, 2.0), mt, 0.015, 1), root)
    export_glb("bath_trim_tile_4.glb", "bathroom")


if __name__ == "__main__":
    build_mirror_cabinet()
    build_towel_rack()
    build_tile_trim()
