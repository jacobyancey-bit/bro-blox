"""
Shared Blender Python helper module for Hearth & Beam 3D interactive assets.

Engine & Scale Contract:
  - 1 Blender unit = 1 Three.js unit = 1 foot (ft)
  - Blender +Z up -> glTF exporter converts cleanly to Three.js +Y up, +Z front
  - Root origin (0, 0, 0) sits at bottom-center of footprint (flush on floor)
  - Every moving sub-part (Door_Leaf, Drawer_*, Cabinet_Door_*, Switch_Toggle, etc.)
    must have its object origin placed at its physical hinge or slide rail axis.
"""
from __future__ import annotations

import os
from typing import Iterable, Tuple

try:
    import bpy  # type: ignore
except ImportError:  # Allows importing outside Blender for linting/inspection
    bpy = None


PALETTE = {
    "oak_warm": ((0.58, 0.39, 0.23, 1.0), 0.74, 0.02),
    "walnut_deep": ((0.30, 0.19, 0.12, 1.0), 0.72, 0.03),
    "pine_light": ((0.76, 0.61, 0.42, 1.0), 0.76, 0.02),
    "plaster_cream": ((0.93, 0.89, 0.81, 1.0), 0.88, 0.0),
    "ceramic_white": ((0.96, 0.95, 0.93, 1.0), 0.35, 0.02),
    "sage_fabric": ((0.43, 0.56, 0.50, 1.0), 0.86, 0.0),
    "terracotta": ((0.74, 0.40, 0.27, 1.0), 0.84, 0.0),
    "brass_brushed": ((0.82, 0.65, 0.30, 1.0), 0.34, 0.45),
    "iron_matte": ((0.22, 0.23, 0.25, 1.0), 0.55, 0.38),
    "glass_cozy": ((0.68, 0.83, 0.91, 1.0), 0.15, 0.05),
    "lamp_emissive": ((1.0, 0.89, 0.65, 1.0), 0.40, 0.0),
}


def reset_scene() -> None:
    """Clear default Blender scene and set metric/foot-consistent 1:1 scale."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "IMPERIAL"
    scene.unit_settings.length_unit = "FEET"
    scene.unit_settings.scale_length = 1.0


def get_material(name: str, rgba: Tuple[float, float, float, float] | None = None, roughness: float = 0.78, metallic: float = 0.0):
    """Fetch or create a cozy stylized matte PBR Principled BSDF material."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    if rgba is None and name in PALETTE:
        rgba, roughness, metallic = PALETTE[name]
    elif rgba is None:
        rgba = (0.8, 0.8, 0.8, 1.0)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if name == "lamp_emissive" and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = rgba
            bsdf.inputs["Emission Strength"].default_value = 1.4
    return mat


def add_bevel(obj, width: float = 0.025, segments: int = 2) -> None:
    """Apply cozy chunky Nintendo bevels to a mesh object."""
    mod = obj.modifiers.new(name="CozyBevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def add_socket(name: str, location_ft: Tuple[float, float, float], rotation_euler: Tuple[float, float, float] = (0.0, 0.0, 0.0), parent=None):
    """Create a named Empty socket node (e.g., Socket_Seat_01, Socket_StandUse, Socket_ItemPlace_01)."""
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "ARROWS"
    empty.empty_display_size = 0.35
    empty.location = location_ft
    empty.rotation_euler = rotation_euler
    bpy.context.collection.objects.link(empty)
    if parent is not None:
        empty.parent = parent
    return empty


def add_collider_box(name: str, center_ft: Tuple[float, float, float], size_ft: Tuple[float, float, float], parent=None):
    """Create a non-rendered Collider_Box_* helper mesh for engine collision extraction."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center_ft)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size_ft
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.display_type = "WIRE"
    if parent is not None:
        obj.parent = parent
    return obj


def export_glb(output_path: str, objects: Iterable | None = None) -> str:
    """Export scene (or selected objects) to a Three.js-ready .glb file (+Y up)."""
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    use_selection = objects is not None
    if use_selection:
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        use_selection=use_selection,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
    )
    return output_path
