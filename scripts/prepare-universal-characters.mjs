/**
 * Packs Quaternius Universal Base Characters (CC0 1.0) from extracted scratch glTFs
 * into Meshopt + WebP compressed GLBs under `public/packs/universal-characters/`.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const SCRATCH = 'C:/Users/jacob/.gemini/antigravity/brain/ed509e7a-4c90-40eb-8840-5bc63ea4f91d/scratch/ubc';
const OUT_DIR = path.resolve(process.cwd(), 'public/packs/universal-characters');
fs.mkdirSync(OUT_DIR, { recursive: true });

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const jobs = [
  { src: `${SCRATCH}/base/Superhero_Female_FullBody.gltf`, out: 'Base_Female.glb' },
  { src: `${SCRATCH}/base/Superhero_Male_FullBody.gltf`, out: 'Base_Male.glb' },
  { src: `${SCRATCH}/hair/Hair_Buns.gltf`, out: 'Hair_Buns.glb' },
  { src: `${SCRATCH}/hair/Hair_Long.gltf`, out: 'Hair_Long.glb' },
  { src: `${SCRATCH}/hair/Hair_SimpleParted.gltf`, out: 'Hair_SimpleParted.glb' },
  { src: `${SCRATCH}/hair/Hair_Buzzed.gltf`, out: 'Hair_Buzzed.glb' },
  { src: `${SCRATCH}/hair/Hair_BuzzedFemale.gltf`, out: 'Hair_BuzzedFemale.glb' },
  { src: `${SCRATCH}/hair/Hair_Beard.gltf`, out: 'Hair_Beard.glb' },
  { src: `${SCRATCH}/hair/Eyebrows_Female.gltf`, out: 'Eyebrows_Female.glb' },
  { src: `${SCRATCH}/hair/Eyebrows_Regular.gltf`, out: 'Eyebrows_Regular.glb' },
];

let totalOut = 0;
for (const job of jobs) {
  // Normalize Godot-exported `*_png.png` image URIs if the actual file lacks `_png`
  const dir = path.dirname(job.src);
  const rawJson = JSON.parse(fs.readFileSync(job.src, 'utf8'));
  let patched = false;
  for (const img of rawJson.images ?? []) {
    if (img.uri && !fs.existsSync(path.join(dir, img.uri))) {
      const alt = img.uri.replace(/_png\.png$/i, '.png');
      if (fs.existsSync(path.join(dir, alt))) {
        img.uri = alt;
        patched = true;
      }
    }
  }
  if (patched) fs.writeFileSync(job.src, JSON.stringify(rawJson));

  const doc = await io.read(job.src);
  await doc.transform(
    dedup(),
    weld(),
    prune(),
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      resize: [1024, 1024],
      quality: 84,
    }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
  );
  const bin = await io.writeBinary(doc);
  const outPath = path.join(OUT_DIR, job.out);
  fs.writeFileSync(outPath, bin);
  totalOut += bin.byteLength;
  console.log(`${job.out.padEnd(26)} ${(bin.byteLength / 1024).toFixed(1)} KB`);
}
console.log(`Total packed Universal Base Characters: ${(totalOut / 1024 / 1024).toFixed(2)} MB`);
