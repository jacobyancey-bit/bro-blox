import os, sys, math, bpy, bmesh

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

from hb_helpers import (
    reset_scene, make_mat, add_pillowy_box,
    add_empty, add_collider_box, set_origin_to_point, parent_to, export_glb,
)

ASSET_ID = "mod_truck_cab_crew"
OUT_PATH = os.path.join(REPO_ROOT, "public", "models", "workshop", f"{ASSET_ID}.glb")


def build():
    reset_scene()
    root = add_empty(ASSET_ID, (0, 0, 0))

    mat_paint = make_mat("Body_Paint_SlateBlue", (0.28, 0.40, 0.52, 1.0), roughness=0.34, metallic=0.18)
    mat_glass = make_mat("Glass_Tint_Auto", (0.28, 0.38, 0.46, 0.36), roughness=0.08, metallic=0.12, alpha=0.36)
    mat_trim = make_mat("Accent_Trim_Black", (0.15, 0.16, 0.18, 1.0), roughness=0.58)
    mat_hw = make_mat("Hardware_Chrome_Handle", (0.80, 0.82, 0.86, 1.0), roughness=0.22, metallic=0.88)
    mat_bedlight = make_mat("Lamp_BedLight_Emissive", (1.0, 0.96, 0.86, 1.0), roughness=0.20)

    # Open-cavity Nintendo-smooth crew cab with sealed full-height door jambs (zero exposed interior gaps!)
    floor = add_pillowy_box("Body_CabFloor", (5.92, 5.76, 0.26), (0, 0.08, 0.13), mat_trim, bevel_width=0.08, segments=4)
    firewall = add_pillowy_box("Body_CabFirewall", (6.02, 0.62, 2.04), (0, -2.52, 1.04), mat_paint, bevel_width=0.22, segments=5)
    rear_wall = add_pillowy_box("Body_CabRearWall", (6.02, 0.52, 2.08), (0, 2.72, 1.06), mat_paint, bevel_width=0.22, segments=5)
    rocker_l = add_pillowy_box("Body_Rocker_L", (0.40, 5.66, 0.40), (-2.84, 0.08, 0.22), mat_paint, bevel_width=0.12, segments=5)
    rocker_r = add_pillowy_box("Body_Rocker_R", (0.40, 5.66, 0.40), (2.84, 0.08, 0.22), mat_paint, bevel_width=0.12, segments=5)

    # Full-height sealed B-pillar & C-pillar lower jamb posts so NO interior seat/cabin peeks through door seams
    bpost_l = add_pillowy_box("Body_BPost_Lower_L", (0.34, 0.42, 2.02), (2.82, 0.42, 1.18), mat_trim, bevel_width=0.08, segments=4)
    bpost_r = add_pillowy_box("Body_BPost_Lower_R", (0.34, 0.42, 2.02), (-2.82, 0.42, 1.18), mat_trim, bevel_width=0.08, segments=4)
    apost_l = add_pillowy_box("Body_APost_Lower_L", (0.36, 0.42, 2.02), (2.82, -2.26, 1.18), mat_paint, bevel_width=0.10, segments=4)
    apost_r = add_pillowy_box("Body_APost_Lower_R", (0.36, 0.42, 2.02), (-2.82, -2.26, 1.18), mat_paint, bevel_width=0.10, segments=4)
    cpost_l = add_pillowy_box("Body_CPost_Lower_L", (0.36, 0.44, 2.04), (2.82, 2.66, 1.18), mat_paint, bevel_width=0.10, segments=4)
    cpost_r = add_pillowy_box("Body_CPost_Lower_R", (0.36, 0.44, 2.04), (-2.82, 2.66, 1.18), mat_paint, bevel_width=0.10, segments=4)

    # Smooth rounded door sill trim & rain drip rails along the roof edge
    sill_l = add_pillowy_box("Accent_DoorSill_L", (0.14, 5.42, 0.12), (3.02, 0.08, 0.34), mat_trim, bevel_width=0.04, segments=4)
    sill_r = add_pillowy_box("Accent_DoorSill_R", (0.14, 5.42, 0.12), (-3.02, 0.08, 0.34), mat_trim, bevel_width=0.04, segments=4)
    drip_l = add_pillowy_box("Hardware_RoofDrip_L", (0.10, 4.98, 0.08), (2.84, 0.46, 3.64), mat_hw, bevel_width=0.03, segments=4)
    drip_r = add_pillowy_box("Hardware_RoofDrip_R", (0.10, 4.98, 0.08), (-2.84, 0.46, 3.64), mat_hw, bevel_width=0.03, segments=4)

    # Extra-smooth rounded roof cap + flush upper A/B/C pillars + rear-header cargo bed light bar
    roof = add_pillowy_box("Body_CabRoof", (5.72, 5.06, 0.42), (0, 0.48, 3.74), mat_paint, bevel_width=0.20, segments=6)
    bed_light_housing = add_pillowy_box("Accent_BedLight_Housing", (1.42, 0.18, 0.20), (0, 2.92, 3.62), mat_trim, bevel_width=0.06, segments=4)
    bed_light_lens = add_pillowy_box("Lamp_BedLight_Bar", (1.20, 0.08, 0.12), (0, 3.00, 3.60), mat_bedlight, bevel_width=0.03, segments=3)

    p_fl = add_pillowy_box("Body_Pillar_FL", (0.28, 0.30, 1.94), (-2.74, -1.96, 2.86), mat_paint, bevel_width=0.09, segments=4)
    p_fl.rotation_euler = (math.radians(-16), 0, 0)
    p_fr = add_pillowy_box("Body_Pillar_FR", (0.28, 0.30, 1.94), (2.74, -1.96, 2.86), mat_paint, bevel_width=0.09, segments=4)
    p_fr.rotation_euler = (math.radians(-16), 0, 0)
    p_bl = add_pillowy_box("Body_Pillar_BL", (0.28, 0.34, 1.88), (-2.76, 0.42, 2.86), mat_trim, bevel_width=0.08, segments=4)
    p_br = add_pillowy_box("Body_Pillar_BR", (0.28, 0.34, 1.88), (2.76, 0.42, 2.86), mat_trim, bevel_width=0.08, segments=4)
    p_rl = add_pillowy_box("Body_Pillar_RL", (0.34, 0.42, 1.88), (-2.76, 2.66, 2.86), mat_paint, bevel_width=0.11, segments=5)
    p_rr = add_pillowy_box("Body_Pillar_RR", (0.34, 0.42, 1.88), (2.76, 2.66, 2.86), mat_paint, bevel_width=0.11, segments=5)

    # Sloped cozy front windshield + clear rear windshield with rounded rubber gasket trim
    windshield = add_pillowy_box("Glass_Windshield", (5.16, 0.10, 1.62), (0, -2.02, 2.86), mat_glass, bevel_width=0.03, segments=3)
    windshield.rotation_euler = (math.radians(-16), 0, 0)
    ws_trim = add_pillowy_box("Accent_WindshieldGasket", (5.38, 0.14, 0.10), (0, -1.78, 3.64), mat_trim, bevel_width=0.04, segments=3)
    rear_win = add_pillowy_box("Glass_RearWindow", (4.94, 0.10, 1.42), (0, 2.74, 2.88), mat_glass, bevel_width=0.03, segments=3)
    rw_trim = add_pillowy_box("Accent_RearWinTrim", (5.16, 0.14, 0.09), (0, 2.74, 2.14), mat_trim, bevel_width=0.03, segments=3)

    # Helper to build a tightly-sealed, pillowy-rounded hinged door (front doors follow the -16° windshield slant!)
    def make_trimmed_door(name, side_sign, y_center, y_len, hinge_y, has_mirror=False):
        sx = side_sign * 2.92
        d = add_pillowy_box(name, (0.28, y_len, 1.82), (sx, y_center, 1.24), mat_paint, bevel_width=0.11, segments=5)
        # Smooth flush exterior trim: chrome beltline, rounded lower body cladding & handle
        handle = add_pillowy_box(f"Hardware_Handle_{name}", (0.10, 0.38, 0.12), (side_sign * 3.09, y_center + y_len * 0.30, 1.72), mat_hw, bevel_width=0.04, segments=4)
        belt = add_pillowy_box(f"Hardware_BeltTrim_{name}", (0.08, y_len - 0.08, 0.08), (side_sign * 3.05, y_center, 2.09), mat_hw, bevel_width=0.03, segments=4)
        clad = add_pillowy_box(f"Accent_DoorClad_{name}", (0.09, y_len - 0.12, 0.24), (side_sign * 3.06, y_center, 0.64), mat_trim, bevel_width=0.045, segments=4)
        children = [handle, belt, clad]

        if has_mirror:
            # Front doors: slanted A-pillar outer door stile & matching trapezoidal front door glass
            y_back = y_center + y_len * 0.5 - 0.05
            y_front_bot = y_center - y_len * 0.5 + 0.08
            z_bot = 2.12
            z_top = 3.46
            y_front_top = y_front_bot + (z_top - z_bot) * math.tan(math.radians(16))

            mesh_g = bpy.data.meshes.new(f"Glass_Win_{name}_Mesh")
            bm = bmesh.new()
            gx = side_sign * 2.86
            half_t = 0.035
            v0 = bm.verts.new((gx - half_t, y_front_bot + 0.06, z_bot))
            v1 = bm.verts.new((gx - half_t, y_back - 0.05, z_bot))
            v2 = bm.verts.new((gx - half_t, y_back - 0.05, z_top - 0.04))
            v3 = bm.verts.new((gx - half_t, y_front_top + 0.05, z_top - 0.04))
            v4 = bm.verts.new((gx + half_t, y_front_bot + 0.06, z_bot))
            v5 = bm.verts.new((gx + half_t, y_back - 0.05, z_bot))
            v6 = bm.verts.new((gx + half_t, y_back - 0.05, z_top - 0.04))
            v7 = bm.verts.new((gx + half_t, y_front_top + 0.05, z_top - 0.04))
            bm.faces.new((v0, v1, v2, v3))
            bm.faces.new((v7, v6, v5, v4))
            bm.faces.new((v0, v4, v5, v1))
            bm.faces.new((v1, v5, v6, v2))
            bm.faces.new((v2, v6, v7, v3))
            bm.faces.new((v3, v7, v4, v0))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(mesh_g)
            bm.free()
            win = bpy.data.objects.new(f"Glass_Win_{name}", mesh_g)
            bpy.context.collection.objects.link(win)
            win.data.materials.append(mat_glass)

            top_len = y_back - y_front_top + 0.14
            win_frame_top = add_pillowy_box(f"Accent_WinFrameTop_{name}", (0.16, top_len, 0.13), (side_sign * 2.86, (y_front_top + y_back) * 0.5, z_top), mat_paint, bevel_width=0.05, segments=4)
            stile_len = math.hypot(y_front_top - y_front_bot, z_top - z_bot) + 0.12
            win_frame_front = add_pillowy_box(f"Accent_WinFrameFront_{name}", (0.16, 0.14, stile_len), (side_sign * 2.86, (y_front_bot + y_front_top) * 0.5, (z_bot + z_top) * 0.5), mat_paint, bevel_width=0.05, segments=4)
            win_frame_front.rotation_euler = (math.radians(-16), 0, 0)
            win_frame_rear = add_pillowy_box(f"Accent_WinFrameRear_{name}", (0.16, 0.13, z_top - z_bot + 0.04), (side_sign * 2.86, y_back, (z_bot + z_top) * 0.5), mat_trim, bevel_width=0.04, segments=4)

            # True automotive side-view mirror angled +18° inward toward driver
            my = y_center - y_len * 0.34
            mx = side_sign * 3.48
            mz = 2.26
            mirror_yaw = side_sign * math.radians(18)
            mirror_sail = add_pillowy_box(f"Accent_MirrorSail_{name}", (0.14, 0.36, 0.32), (side_sign * 2.98, my + 0.02, mz - 0.02), mat_trim, bevel_width=0.05, segments=4)
            mirror_arm = add_pillowy_box(f"Accent_MirrorArm_{name}", (0.44, 0.14, 0.10), (side_sign * 3.16, my, mz - 0.05), mat_trim, bevel_width=0.04, segments=4)
            mirror = add_pillowy_box(f"Accent_Mirror_{name}", (0.64, 0.12, 0.40), (mx, my, mz), mat_trim, bevel_width=0.055, segments=4)
            mirror.rotation_euler = (0, 0, mirror_yaw)
            mirror_cap = add_pillowy_box(f"Hardware_MirrorCap_{name}", (0.62, 0.08, 0.38), (mx - side_sign * 0.015, my - 0.045, mz + 0.01), mat_paint, bevel_width=0.06, segments=4)
            mirror_cap.rotation_euler = (0, 0, mirror_yaw)
            mirror_glass_name = "Mirror_Surface_Side_L" if side_sign > 0 else "Mirror_Surface_Side_R"
            g_off_x = -math.sin(mirror_yaw) * 0.058
            g_off_y = math.cos(mirror_yaw) * 0.058
            mirror_glass = add_pillowy_box(mirror_glass_name, (0.56, 0.022, 0.32), (mx + g_off_x, my + g_off_y, mz), mat_hw, bevel_width=0.008, segments=2)
            mirror_glass.rotation_euler = (0, 0, mirror_yaw)

            children.extend([win, win_frame_top, win_frame_front, win_frame_rear, mirror_sail, mirror_arm, mirror, mirror_cap, mirror_glass])
        else:
            # Rear doors: fully framed rounded window surround (top + front B-pillar stile + rear C-pillar stile)
            y_f = y_center - y_len * 0.5 + 0.06
            y_b = y_center + y_len * 0.5 - 0.06
            z_bot = 2.12
            z_top = 3.46
            win_frame_top = add_pillowy_box(f"Accent_WinFrameTop_{name}", (0.16, y_len - 0.04, 0.13), (side_sign * 2.86, y_center, z_top), mat_paint, bevel_width=0.05, segments=4)
            win_frame_front = add_pillowy_box(f"Accent_WinFrameFront_{name}", (0.16, 0.13, z_top - z_bot + 0.04), (side_sign * 2.86, y_f, (z_bot + z_top) * 0.5), mat_trim, bevel_width=0.04, segments=4)
            win_frame_rear = add_pillowy_box(f"Accent_WinFrameRear_{name}", (0.16, 0.14, z_top - z_bot + 0.04), (side_sign * 2.86, y_b, (z_bot + z_top) * 0.5), mat_paint, bevel_width=0.045, segments=4)
            win = add_pillowy_box(f"Glass_Win_{name}", (0.07, y_len - 0.24, 1.28), (side_sign * 2.86, y_center, 2.78), mat_glass, bevel_width=0.02, segments=2)
            children.extend([win_frame_top, win_frame_front, win_frame_rear, win])

        for ch in children:
            parent_to(ch, d)
        set_origin_to_point(d, (sx, hinge_y, 1.24))
        return d

    # Front doors (+X = Left/Driver, -X = Right/Passenger), tightly spanning Y = -2.27..+0.39
    door_fl = make_trimmed_door("Door_Leaf_Driver", 1, -0.94, 2.66, -2.22, has_mirror=True)
    door_fr = make_trimmed_door("Door_Leaf_Passenger", -1, -0.94, 2.66, -2.22, has_mirror=True)

    # Rear Passenger Doors (+X = Rear Left, -X = Rear Right), tightly spanning Y = +0.42..+2.66
    door_rl = make_trimmed_door("Door_Leaf_Rear_L", 1, 1.54, 2.24, 0.46, has_mirror=False)
    door_rr = make_trimmed_door("Door_Leaf_Rear_R", -1, 1.54, 2.24, 0.46, has_mirror=False)

    s_interior = add_empty("Socket_Interior", (0.0, -0.45, 0.24))
    s_seat = add_empty("Socket_Seat_01", (1.30, -0.55, 0.85))
    s_seat_rl = add_empty("Socket_Seat_Rear_L", (1.30, 1.55, 0.85))
    s_seat_rr = add_empty("Socket_Seat_Rear_R", (-1.30, 1.55, 0.85))
    # Batch B modular interior sub-sockets (front/rear seats, seatbelts, center console, shifter, pedals)
    s_seat_fl = add_empty("Socket_Seat_FL", (1.32, -0.20, 0.24))
    s_seat_fr = add_empty("Socket_Seat_FR", (-1.32, -0.20, 0.24))
    s_seat_rear = add_empty("Socket_Seat_Rear", (0.0, 1.60, 0.24))
    s_belt_fl = add_empty("Socket_Seatbelt_FL", (1.32, -0.20, 0.24))
    s_console = add_empty("Socket_CenterConsole", (0.0, -0.55, 0.24))
    s_shifter = add_empty("Socket_Shifter", (0.0, -1.10, 0.92))
    s_pedals = add_empty("Socket_Pedals", (1.30, -1.85, 0.28))
    col = add_collider_box("Collider_Box_01", (6.1, 5.9, 4.0), (0, 0, 2.0))

    for obj in [
        floor, firewall, rear_wall, rocker_l, rocker_r,
        bpost_l, bpost_r, apost_l, apost_r, cpost_l, cpost_r,
        sill_l, sill_r, drip_l, drip_r,
        roof, bed_light_housing, bed_light_lens,
        p_fl, p_fr, p_bl, p_br, p_rl, p_rr,
        windshield, ws_trim, rear_win, rw_trim,
        door_fl, door_fr, door_rl, door_rr,
        s_interior, s_seat, s_seat_rl, s_seat_rr,
        s_seat_fl, s_seat_fr, s_seat_rear, s_belt_fl, s_console, s_shifter, s_pedals, col,
    ]:
        parent_to(obj, root)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    export_glb(OUT_PATH)


if __name__ == "__main__":
    build()
