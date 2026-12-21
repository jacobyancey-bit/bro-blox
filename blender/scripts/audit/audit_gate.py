import os, sys, json
from pathlib import Path

WORKSPACE = Path("blender/audit_workspace")
REFS = WORKSPACE / "refs"
RENDERS = WORKSPACE / "renders"
REPORTS = WORKSPACE / "reports"
QUARANTINE = WORKSPACE / "quarantine"

if __name__ == "__main__":
    print("[audit_gate] Workspace ready:")
    for p in (REFS, RENDERS, REPORTS, QUARANTINE):
        print(f"  - {p} (exists={p.exists()})")
    print("Drop reference PNGs into blender/audit_workspace/refs/ to start auditing.")
