// Writes every spoken line of downtown to .work/voices/lines.json, for record.py. Run from the repo root: node scripts/voices/lines.mjs
import { build } from 'esbuild'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
fs.mkdirSync('.work/voices', { recursive: true });
await build({ stdin: { contents: `export { allSpoken } from './src/engine/downtown/chats'; export { castById, castLook } from './src/engine/downtown/cast'; export { lookFor } from './src/engine/avatarRules'; export { feelingFor } from './src/engine/faceRig'; export { lineKey } from './src/engine/avatarVoice';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: '.work/voices/lines.bundle.mjs', external: ['three'], logLevel: 'error', loader: { '.json': 'json' } });
const m = await import(pathToFileURL('.work/voices/lines.bundle.mjs').href);
const out = m.allSpoken().map((q) => { const c = m.castById(q.npc); return { npc: q.npc, name: c.name, female: (q.npc === 'moss' ? m.lookFor('Moss', 'jacket') : m.castLook(c)).head === 'girl', text: q.text, feeling: q.feeling ?? m.feelingFor(q.text), key: m.lineKey(c.name, q.text) }; });
fs.writeFileSync('.work/voices/lines.json', JSON.stringify(out, null, 1)); console.log(out.length, 'lines', new Set(out.map((q) => q.key)).size, 'keys', JSON.stringify(Object.fromEntries(out.map((q) => [q.npc, q.female]))));
