import sys
import os
import math
import bpy
from mathutils import Vector, Matrix

sys.path.append(os.path.join(os.path.dirname(__file__), "..", "_shared"))
from hb_helpers import *

ASSET_ID = "avatar_base_blended"
OUT_PATH = f"{ASSET_ID}.glb"


def add_bone(arm_data, name, head, tail, parent_name=None):
    bone = arm_data.edit_bones.new(name)
    bone.head = Vector(head)
    bone.tail = Vector(tail)
    if parent_name:
        bone.parent = arm_data.edit_bones[parent_name]
    return bone


def attach_to_bone(obj, arm_obj, bone_name):
    """Rigidly bind a mesh or socket empty to a bone in the shared armature."""
    obj.parent = arm_obj
    obj.parent_type = 'BONE'
    obj.parent_bone = bone_name
    # Reset parent inverse so local placement matches world rest coordinates
    pose_bone = arm_obj.pose.bones[bone_name]
    bone_mat = arm_obj.matrix_world @ pose_bone.matrix
    # Shift along bone length (Blender parents to bone tail)
    tail_offset = Vector((0.0, pose_bone.length, 0.0))
    obj.matrix_parent_inverse = (bone_mat @ Matrix.Translation(tail_offset)).inverted()


def add_capsule_limb(name, radius, length, center, mat, segs=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=10, radius=radius, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (1.0, 1.0, length / (radius * 2.0))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    return obj


def build_avatar():
    reset_scene()

    # -----------------------------------------------------------------------
    # Shared Stylized-Realistic PBR Materials
    # -----------------------------------------------------------------------
    mat_skin   = make_mat("Mat_Avatar_Skin",   (0.92, 0.76, 0.65, 1.0), roughness=0.62)
    mat_hair   = make_mat("Mat_Avatar_Hair",   (0.32, 0.22, 0.14, 1.0), roughness=0.72)
    mat_eye    = make_mat("Mat_Avatar_Eye",    (0.14, 0.16, 0.18, 1.0), roughness=0.18)
    mat_shirt  = make_mat("Mat_Cloth_Shirt",   (0.36, 0.54, 0.46, 1.0), roughness=0.86)
    mat_pants  = make_mat("Mat_Cloth_Pants",   (0.24, 0.30, 0.40, 1.0), roughness=0.88)
    mat_shoes  = make_mat("Mat_Cloth_Shoes",   (0.40, 0.26, 0.18, 1.0), roughness=0.68)
    mat_sole   = make_mat("Mat_Shoe_Sole",     (0.90, 0.88, 0.84, 1.0), roughness=0.78)
    mat_brass  = make_mat("Mat_Glasses_Brass", (0.78, 0.64, 0.36, 1.0), roughness=0.35, metallic=0.45)

    # -----------------------------------------------------------------------
    # 1. Create Shared Armature (5.3 ft tall, 1.905 ft thigh-bottom/hip line)
    #    Blender Z-up, front faces -Y -> exports to glTF +Y up, +Z forward
    # -----------------------------------------------------------------------
    arm_data = bpy.data.armatures.new("Avatar_Armature")
    arm_obj = bpy.data.objects.new(ASSET_ID, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')

    # Core spine
    add_bone(arm_data, "Root",  (0, 0, 0.00), (0, 0, 0.25))
    add_bone(arm_data, "Hips",  (0, 0, 1.905), (0, 0, 2.35), "Root")
    add_bone(arm_data, "Spine", (0, 0, 2.35), (0, 0, 3.05), "Hips")
    add_bone(arm_data, "Chest", (0, 0, 3.05), (0, 0, 3.85), "Spine")
    add_bone(arm_data, "Neck",  (0, 0, 3.85), (0, 0, 4.15), "Chest")
    add_bone(arm_data, "Head",  (0, 0, 4.15), (0, 0, 5.25), "Neck")

    # Arms (A-pose slight downward angle for clean deformation & sleeves)
    for side, sx in (("L", -1.0), ("R", 1.0)):
        add_bone(arm_data, f"UpperArm_{side}", (sx * 0.62, 0, 3.72), (sx * 1.18, 0, 3.02), "Chest")
        add_bone(arm_data, f"LowerArm_{side}", (sx * 1.18, 0, 3.02), (sx * 1.56, 0, 2.32), f"UpperArm_{side}")
        add_bone(arm_data, f"Hand_{side}",     (sx * 1.56, 0, 2.32), (sx * 1.72, 0, 2.02), f"LowerArm_{side}")

    # Legs (hip socket aligns precisely with 1.905 ft seat offset)
    for side, sx in (("L", -1.0), ("R", 1.0)):
        add_bone(arm_data, f"Thigh_{side}", (sx * 0.30, 0, 1.905), (sx * 0.30, 0, 1.02), "Hips")
        add_bone(arm_data, f"Calf_{side}",  (sx * 0.30, 0, 1.02),  (sx * 0.30, 0, 0.24), f"Thigh_{side}")
        add_bone(arm_data, f"Foot_{side}",  (sx * 0.30, 0, 0.24),  (sx * 0.30, -0.46, 0.08), f"Calf_{side}")

    bpy.ops.object.mode_set(mode='OBJECT')

    # -----------------------------------------------------------------------
    # 2. Head, Face & Modular Hair
    # -----------------------------------------------------------------------
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.56, location=(0, 0, 4.68))
    head_mesh = bpy.context.active_object
    head_mesh.name = "Body_Head"
    head_mesh.scale = (0.94, 0.90, 1.04)  # slightly tapered stylized-realistic head
    bpy.ops.object.transform_apply(scale=True)
    head_mesh.data.materials.append(mat_skin)
    attach_to_bone(head_mesh, arm_obj, "Head")

    # Neck
    neck = add_cylinder("Body_Neck", 0.16, 0.34, (0, 0, 4.02), (0, 0, 0), mat_skin, 16)
    attach_to_bone(neck, arm_obj, "Neck")

    # Ears
    for side, sx in (("L", -0.52), ("R", 0.52)):
        ear = add_capsule_limb(f"Body_Ear_{side}", 0.09, 0.22, (sx, 0.02, 4.62), mat_skin, 12)
        attach_to_bone(ear, arm_obj, "Head")

    # Eyes (crisp glossy discs slightly proud of face curve for UV/expression swaps)
    for side, sx in (("L", -0.19), ("R", 0.19)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.075, location=(sx, -0.48, 4.68))
        eye = bpy.context.active_object
        eye.name = f"Face_Eye_{side}"
        eye.scale = (0.85, 0.45, 1.15)
        bpy.ops.object.transform_apply(scale=True)
        eye.data.materials.append(mat_eye)
        attach_to_bone(eye, arm_obj, "Head")

    # Stylized nose lobe
    nose = add_capsule_limb("Body_Nose", 0.06, 0.14, (0, -0.52, 4.56), mat_skin, 12)
    attach_to_bone(nose, arm_obj, "Head")

    # Swappable Hair Cap (styled layered crown)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=22, ring_count=14, radius=0.60, location=(0, 0.04, 4.78))
    hair_cap = bpy.context.active_object
    hair_cap.name = "Hair_Short_Layered"
    hair_cap.scale = (0.98, 0.96, 0.94)
    bpy.ops.object.transform_apply(scale=True)
    hair_cap.data.materials.append(mat_hair)
    attach_to_bone(hair_cap, arm_obj, "Head")

    # Front swept bang accent
    bang = add_beveled_box("Hair_Bangs_01", (0.72, 0.28, 0.24), (0.04, -0.36, 5.02), mat_hair, 0.08, 2)
    bang.rotation_euler = (0.28, -0.12, 0.10)
    attach_to_bone(bang, arm_obj, "Head")

    # -----------------------------------------------------------------------
    # 3. Torso & Layered Clothing (Shirt + Pants + Shoes)
    # -----------------------------------------------------------------------
    shirt_body = add_beveled_box("Cloth_Shirt_Torso", (1.12, 0.64, 1.48), (0, 0, 3.16), mat_shirt, 0.18, 3)
    attach_to_bone(shirt_body, arm_obj, "Chest")

    collar = add_cylinder("Cloth_Shirt_Collar", 0.28, 0.12, (0, 0, 3.88), (0, 0, 0), mat_shirt, 18)
    attach_to_bone(collar, arm_obj, "Chest")

    pants_hips = add_beveled_box("Cloth_Pants_Hips", (1.08, 0.62, 0.60), (0, 0, 2.16), mat_pants, 0.16, 3)
    attach_to_bone(pants_hips, arm_obj, "Hips")

    # Arms + Sleeves + Blended Stylized Hands (palm + thumb + finger block)
    for side, sx in (("L", -1.0), ("R", 1.0)):
        # Upper sleeve
        sleeve = add_capsule_limb(f"Cloth_Sleeve_{side}", 0.19, 0.88, (sx * 0.90, 0, 3.38), mat_shirt, 16)
        sleeve.rotation_euler = (0, sx * 0.68, 0)
        attach_to_bone(sleeve, arm_obj, f"UpperArm_{side}")

        # Forearm skin
        forearm = add_capsule_limb(f"Body_Forearm_{side}", 0.13, 0.80, (sx * 1.38, 0, 2.66), mat_skin, 16)
        forearm.rotation_euler = (0, sx * 0.50, 0)
        attach_to_bone(forearm, arm_obj, f"LowerArm_{side}")

        # Palm
        palm = add_beveled_box(f"Hand_Palm_{side}", (0.18, 0.22, 0.22), (sx * 1.66, 0, 2.15), mat_skin, 0.06, 2)
        palm.rotation_euler = (0, sx * 0.42, 0)
        attach_to_bone(palm, arm_obj, f"Hand_{side}")

        # Stylized thumb lobe
        thumb = add_capsule_limb(f"Hand_Thumb_{side}", 0.055, 0.18, (sx * 1.56, -0.10, 2.14), mat_skin, 10)
        thumb.rotation_euler = (0.45, sx * 0.20, 0)
        attach_to_bone(thumb, arm_obj, f"Hand_{side}")

        # Rounded finger block (reads cleaner than skinny separate tubes)
        fingers = add_beveled_box(f"Hand_Fingers_{side}", (0.14, 0.20, 0.18), (sx * 1.73, -0.02, 1.98), mat_skin, 0.05, 2)
        fingers.rotation_euler = (0.15, sx * 0.42, 0)
        attach_to_bone(fingers, arm_obj, f"Hand_{side}")

    # Legs + Chunky Stylized Shoes
    for side, sx in (("L", -1.0), ("R", 1.0)):
        thigh = add_capsule_limb(f"Cloth_Pant_Thigh_{side}", 0.24, 0.96, (sx * 0.30, 0, 1.48), mat_pants, 16)
        attach_to_bone(thigh, arm_obj, f"Thigh_{side}")

        calf = add_capsule_limb(f"Cloth_Pant_Calf_{side}", 0.21, 0.90, (sx * 0.30, 0, 0.64), mat_pants, 16)
        attach_to_bone(calf, arm_obj, f"Calf_{side}")

        shoe_upper = add_beveled_box(f"Cloth_Shoe_{side}", (0.42, 0.72, 0.26), (sx * 0.30, -0.14, 0.21), mat_shoes, 0.09, 2)
        shoe_sole  = add_beveled_box(f"Cloth_Shoe_Sole_{side}", (0.44, 0.75, 0.09), (sx * 0.30, -0.14, 0.045), mat_sole, 0.03, 1)
        attach_to_bone(shoe_upper, arm_obj, f"Foot_{side}")
        attach_to_bone(shoe_sole, arm_obj, f"Foot_{side}")

    # -----------------------------------------------------------------------
    # 4. Accessory & Holdable Prop Sockets (Empty Nodes)
    # -----------------------------------------------------------------------
    sock_head = add_empty("Socket_Head_Top", (0, 0, 5.26))
    attach_to_bone(sock_head, arm_obj, "Head")

    sock_eyes = add_empty("Socket_Face_Eyes", (0, -0.52, 4.68))
    attach_to_bone(sock_eyes, arm_obj, "Head")

    sock_hand_l = add_empty("Socket_Hand_L", (-1.68, -0.14, 2.04))
    attach_to_bone(sock_hand_l, arm_obj, "Hand_L")

    sock_hand_r = add_empty("Socket_Hand_R", (1.68, -0.14, 2.04))
    attach_to_bone(sock_hand_r, arm_obj, "Hand_R")

    # Optional starter glasses accessory (toggle visibility in React Three Fiber)
    glasses = add_beveled_box("Acc_Glasses_Round", (0.64, 0.05, 0.18), (0, -0.53, 4.68), mat_brass, 0.02, 1)
    attach_to_bone(glasses, arm_obj, "Head")

    # Export single rigged avatar GLB to public/models/avatar/
    export_glb(OUT_PATH, "avatar")


if __name__ == "__main__":
    build_avatar()
