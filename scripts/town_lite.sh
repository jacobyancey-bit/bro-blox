# Rebuilds public/models/town_lite.glb: lighter shapes for the town's own copies of models.
cd "$(dirname "$0")/.."
node node_modules/esbuild/bin/esbuild scripts/town_lite.entry.ts --bundle --platform=node --format=cjs --outfile=.work/town_lite.cjs --log-level=error "--define:import.meta.env={}" && node .work/town_lite.cjs && node scripts/town_lite.mjs
