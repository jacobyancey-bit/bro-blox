"""
Master Blender batch runner for Hearth & Beam interactive 3D assets (Phases 1-8).

Run headless from repo root:
  blender --background --python blender/scripts/export_all.py
"""
import os
import runpy

SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))

PHASE_MAP = {
    "phase1_arch": "arch",
    "phase2_kitchen": "kitchen",
    "phase3_living": "living",
    "phase4_bedroom": "bedroom",
    "phase5_bathroom": "bathroom",
    "phase6_outdoor": "outdoor",
    "phase7_props": "props",
    "phase8_avatar": "avatar",
    "phase9_structural": "structural",
    "phase10_architecture": "arch",
    "phase11_guitars": "phase11_guitars",
    "phase12_vehicles": "phase12_vehicles",
    "phase13_wall_decor": "phase13_wall_decor",
}


def run_all() -> None:
    count = 0
    for phase_dir in PHASE_MAP:
        full_dir = os.path.join(SCRIPTS_DIR, phase_dir)
        if not os.path.isdir(full_dir):
            continue
        for fname in sorted(os.listdir(full_dir)):
            if not fname.endswith(".py") or fname.startswith("_"):
                continue
            script_path = os.path.join(full_dir, fname)
            print(f"\n=== Running {phase_dir}/{fname} ===")
            runpy.run_path(script_path, run_name="__main__")
            count += 1
    print(f"\nCompleted {count} Blender builder scripts across {len(PHASE_MAP)} phases.")


if __name__ == "__main__":
    run_all()
