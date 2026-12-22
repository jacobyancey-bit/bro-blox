"""LOD1 files for products over their depth-card triangle budget (rule D5; zoneStreaming 'lod' tier, 60-200 ft).

  python scripts/lod.py [ids...] [--all-over]   decimate each promoted GLB to 90% of its card budget with
                                                 blender/scripts/_shared/make_lod.py -> public/models/lod/<id>_lod1.glb
  python scripts/lod.py --check                  every listed LOD is newer than its source GLB and under budget

public/models/lod/index.json maps id -> {lod1 url, tris_full, tris_lod1, budget}; src/world/zoneStreaming.ts
assetUrlForTier() serves the LOD1 at the 'lod' tier and the full model at 'full'. Hero detail stays in the full model
(art direction: detailed wood + one hi-res leaf multiplied); the LOD is only what the far ring draws.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import depth_audit as D  # noqa: E402

BLENDER = os.environ.get("BLENDER", r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
LOD_DIR = ROOT / "public/models/lod"
INDEX = LOD_DIR / "index.json"


def _budget(aid, cards):
    card = D.card_for(aid, cards)
    if not card:
        return None
    return card.get("D5", {}).get("max_tris") or cards["budgets"].get(card.get("budget", "prop"), 30000)


def _tris(glb: Path) -> int:
    return sum(p["tris"] for p in D.parts_of(glb)["parts"])


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    cards = json.load(open(ROOT / "assets/standards/depth_cards.json", encoding="utf-8"))
    man = {e["asset_id"]: e for e in json.load(open(ROOT / "assets/catalog_manifest_phase12.json", encoding="utf-8"))["assets"]}
    index = json.load(open(INDEX, encoding="utf-8")) if INDEX.exists() else {}
    if "--check" in sys.argv:
        bad = []
        for aid, e in index.items():
            src, lod = ROOT / man[aid]["output_glb"], ROOT / e["lod1"].lstrip("/").replace("models/", "public/models/", 1)
            if not lod.exists() or lod.stat().st_mtime < src.stat().st_mtime or e["tris_lod1"] > e["budget"]:
                bad.append(aid)
        print("LOD stale/over budget:", bad or "none")
        return 1 if bad else 0
    ids = args or [a for a in man if (ROOT / man[a]["output_glb"]).exists() and _budget(a, cards)]
    LOD_DIR.mkdir(parents=True, exist_ok=True)
    for aid in ids:
        src = ROOT / man[aid]["output_glb"]
        budget = _budget(aid, cards)
        full = _tris(src)
        if budget is None or full <= budget:
            continue
        out = LOD_DIR / f"{aid}_lod1.glb"
        subprocess.run([BLENDER, "-b", "--factory-startup", "--python", str(ROOT / "blender/scripts/_shared/make_lod.py"),
                        "--", str(src), str(out), str(int(budget * 0.9))], check=True, capture_output=True)
        lod = _tris(out)
        index[aid] = {"lod1": f"/models/lod/{aid}_lod1.glb", "tris_full": full, "tris_lod1": lod, "budget": budget}
        print(f"{aid}: {full} -> {lod} tris (budget {budget})")
    INDEX.write_text(json.dumps(dict(sorted(index.items())), indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
