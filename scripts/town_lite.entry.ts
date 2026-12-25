/** Lists every model the town places by itself, with its file, for scripts/town_lite.mjs. */
import { writeFileSync } from 'node:fs';
import { getInteractiveAssetSpec } from '../src/data/assets';
import { TOWN_PIECES } from '../src/engine/downtown/layout';
const n = new Map<string, number>();
for (const p of TOWN_PIECES) n.set(p.specId, (n.get(p.specId) ?? 0) + 1);
writeFileSync('.work/town_lite.json', JSON.stringify([...n].map(([id, count]) => ({ id, count, url: getInteractiveAssetSpec(id)?.modelUrl }))));
