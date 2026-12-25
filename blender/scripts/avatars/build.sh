#!/usr/bin/env bash
# Rebuilds every avatar body and head. Usage: bash blender/scripts/avatars/build.sh
set -e
R=$(cygpath -m "$PWD"); B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"; S=blender/scripts/avatars; W=$R/.work/avatars
ids=$(python -c "import json;print(*json.load(open('$S/figures.json'))['bodies'])")
"$B" -b --factory-startup -P $S/dump_figure.py -- $W $R/$S/figures.json $ids 2>&1 | grep -E "DUMP|Error" &
H=$R/assets/imported/hair
"$B" -b --factory-startup -P $S/dump_raw.py -- $W "tee|$W/n/tee.blend" "girl|$W/n/girl.blend" "bust|$W/n/bust.blend" "red|$W/n/red.blend" 2>&1 | grep -E "RAW|Error" &
"$B" -b --factory-startup -P $S/dump_raw.py -- $W "spiky|$H/anime-boy-spiky-hairstyle.fbx" "long|$H/anime-girl-long-hairstyle.fbx" "tails|$H/anime-girl-twin-tails-hairstyle.fbx" "bob|$H/bob-haircut.fbx" 2>&1 | grep -E "RAW|Error" &
wait
python $S/heads.py .work/avatars $S/figures.json &
wait
for i in $ids; do python $S/weights.py .work/avatars $S/figures.json $i & done; wait
for i in jacket leather pilot police; do python $S/female.py .work/avatars $i & done; wait
python $S/pack.py .work/avatars $S/figures.json public/models/avatars
python $S/hats.py .work/avatars $S/figures.json public/models/avatars
python $S/wear.py .work/avatars $S/figures.json public/models/avatars
