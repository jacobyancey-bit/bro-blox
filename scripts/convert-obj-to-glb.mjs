/**
 * Repeatable OBJ+MTL -> optimized Meshopt+WebP GLB converter for Hearth & Beam.
 *
 * Pipeline per .obj:
 *   obj2gltf (binary GLB) -> dedup -> weld -> flatten -> join (merge meshes sharing material)
 *   -> palette (merge flat-color materials into 1 draw call without changing look)
 *   -> WebP texture compression (via sharp) -> quantize + Meshopt compression
 *
 * Usage:
 *   node scripts/convert-obj-to-glb.mjs [rootDir]
 * Defaults to `public/packs`. Writes `<name>.glb` next to each `<name>.obj`.
 */
import fs from 'node:fs';
import path from 'node:path';
import obj2gltf from 'obj2gltf';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  flatten,
  join,
  meshopt,
  palette,
  prune,
  textureCompress,
  weld,
} from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

function walkObjFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkObjFiles(full));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.obj')) out.push(full);
  }
  return out;
}

function countPrimitives(doc) {
  let count = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    count += mesh.listPrimitives().length;
  }
  return count;
}

async function main() {
  const targetDir = path.resolve(process.cwd(), process.argv[2] ?? 'public/packs');
  const objFiles = walkObjFiles(targetDir);
  if (objFiles.length === 0) {
    console.log(`No .obj files found under ${targetDir}`);
    return;
  }

  await MeshoptEncoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

  let totalBeforeBytes = 0;
  let totalAfterBytes = 0;
  let totalPrimsBefore = 0;
  let totalPrimsAfter = 0;
  let converted = 0;
  const failures = [];

  for (const objPath of objFiles) {
    const mtlPath = objPath.replace(/\.obj$/i, '.mtl');
    const glbPath = objPath.replace(/\.obj$/i, '.glb');
    const beforeBytes =
      fs.statSync(objPath).size + (fs.existsSync(mtlPath) ? fs.statSync(mtlPath).size : 0);
    totalBeforeBytes += beforeBytes;

    try {
      const obj2gltfOpts = { binary: true };
      if (fs.existsSync(mtlPath)) {
        // Ensure obj2gltf resolves the sibling .mtl even if the .obj's mtllib line has spaces
        obj2gltfOpts.overridingTextures = undefined;
      }
      // If the .obj's mtllib line points to a missing filename (e.g. spaces vs underscores),
      // temporarily feed a patched copy in OS temp or pass mtl directly
      let sourceObj = objPath;
      let tmpObj = null;
      if (fs.existsSync(mtlPath)) {
        const rawObjText = fs.readFileSync(objPath, 'utf8');
        const expectedMtlName = path.basename(mtlPath);
        const mtlLineMatch = rawObjText.match(/^mtllib\s+(.+)$/m);
        if (mtlLineMatch && mtlLineMatch[1].trim() !== expectedMtlName) {
          tmpObj = objPath.replace(/\.obj$/i, '.__tmp_convert.obj');
          fs.writeFileSync(tmpObj, rawObjText.replace(/^mtllib\s+.+$/m, `mtllib ${expectedMtlName}`));
          sourceObj = tmpObj;
        }
      }
      let rawGlb;
      try {
        rawGlb = await obj2gltf(sourceObj, obj2gltfOpts);
      } finally {
        if (tmpObj && fs.existsSync(tmpObj)) fs.unlinkSync(tmpObj);
      }
      const doc = await io.readBinary(new Uint8Array(rawGlb));
      const primsBefore = countPrimitives(doc);
      totalPrimsBefore += primsBefore;

      await doc.transform(
        dedup(),
        weld(),
        flatten(),
        join({ keepNamed: false }),
        palette({ min: 3 }),
        dedup(),
        join({ keepNamed: false }),
        prune()
      );

      // Compress any embedded textures to WebP
      if (doc.getRoot().listTextures().length > 0) {
        await doc.transform(
          textureCompress({
            encoder: sharp,
            targetFormat: 'webp',
            quality: 85,
          })
        );
      }

      // Meshopt compression (includes quantization)
      await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));

      const primsAfter = countPrimitives(doc);
      totalPrimsAfter += primsAfter;

      const outBuf = await io.writeBinary(doc);
      fs.writeFileSync(glbPath, outBuf);
      totalAfterBytes += outBuf.byteLength;
      converted++;
    } catch (err) {
      failures.push({ file: path.relative(process.cwd(), objPath), error: String(err) });
    }
  }

  const pctSaved =
    totalBeforeBytes > 0 ? (((totalBeforeBytes - totalAfterBytes) / totalBeforeBytes) * 100).toFixed(1) : '0.0';
  const primSaved =
    totalPrimsBefore > 0 ? (((totalPrimsBefore - totalPrimsAfter) / totalPrimsBefore) * 100).toFixed(1) : '0.0';

  console.log(`\nConverted ${converted}/${objFiles.length} OBJ models -> Meshopt+WebP GLB`);
  console.log(
    `Size:       ${(totalBeforeBytes / 1024 / 1024).toFixed(2)} MB -> ${(totalAfterBytes / 1024 / 1024).toFixed(2)} MB (-${pctSaved}%)`
  );
  console.log(`Primitives: ${totalPrimsBefore} -> ${totalPrimsAfter} (-${primSaved}% draw-call primitives)`);
  if (failures.length > 0) {
    console.error(`Failures (${failures.length}):`);
    for (const f of failures) console.error(`  - ${f.file}: ${f.error}`);
    process.exitCode = 1;
  }
}

main();
