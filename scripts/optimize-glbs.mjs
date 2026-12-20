#!/usr/bin/env node
/**
 * Lossless-grade GLB Optimizer for Sword of Lingering Winter (Plan A Anime 3D)
 * Uses @gltf-transform + Draco geometry compression + high-quality WebP texture compression
 * while preserving sharp anime eyes, 1536–2048px diffuse clarity, and Mixamo skeletal rigs.
 *
 * Usage:
 *   node scripts/optimize-glbs.mjs                      # Optimize all units & props in public/assets/models/
 *   node scripts/optimize-glbs.mjs --file <path.glb>    # Optimize a single GLB
 *   node scripts/optimize-glbs.mjs --report <out.json>  # Save before/after JSON report
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import draco3d from 'draco3dgltf';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, draco, textureCompress } from '@gltf-transform/functions';

const ROOT = process.cwd();

function parseArgs(argv) {
  const args = { file: null, report: null, maxTex: 2048, propMaxTex: 1536, quality: 94 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--file' && argv[i + 1]) args.file = argv[++i];
    else if (a === '--report' && argv[i + 1]) args.report = argv[++i];
    else if (a === '--max-tex' && argv[i + 1]) args.maxTex = Number(argv[++i]);
    else if (a === '--prop-max-tex' && argv[i + 1]) args.propMaxTex = Number(argv[++i]);
    else if (a === '--quality' && argv[i + 1]) args.quality = Number(argv[++i]);
  }
  return args;
}

function docStats(doc) {
  const r = doc.getRoot();
  const meshes = r.listMeshes();
  let verts = 0;
  for (const m of meshes) {
    for (const p of m.listPrimitives()) {
      verts += p.getAttribute('POSITION')?.getCount() || 0;
    }
  }
  return {
    meshes: meshes.length,
    verts,
    skins: r.listSkins().length,
    textures: r.listTextures().length,
  };
}

function fmtMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function createIO() {
  const io = new NodeIO()
    .registerExtensions([KHRDracoMeshCompression, EXTTextureWebP])
    .registerDependencies({
      'draco3d.decoder': await draco3d.createDecoderModule(),
      'draco3d.encoder': await draco3d.createEncoderModule(),
    });
  return io;
}

async function optimizeOne(io, filePath, opts) {
  const beforeBytes = fs.statSync(filePath).size;
  const isProp = filePath.includes(`${path.sep}props${path.sep}`);
  const maxDim = isProp ? opts.propMaxTex : opts.maxTex;

  const doc = await io.read(filePath);
  const beforeStat = docStats(doc);

  // Deduplicate buffers/accessors, compress textures to near-lossless WebP (2K native for heroes!), and Draco-compress geometry.
  // Intentionally omit prune() because Meshy rigged GLBs may omit glTF default scene index and prune() can drop valid meshes.
  await doc.transform(
    dedup(),
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      quality: isProp ? Math.min(90, opts.quality) : opts.quality,
      resize: [maxDim, maxDim],
    }),
    draco({
      method: 'edgebreaker',
      encodeSpeed: 5,
      decodeSpeed: 5,
      quantizePosition: 14,
      quantizeNormal: 10,
      quantizeTexcoord: 12,
      quantizeGeneric: 12,
    })
  );

  const afterStat = docStats(doc);
  if (
    afterStat.verts < 500 ||
    afterStat.skins !== beforeStat.skins ||
    afterStat.textures !== beforeStat.textures ||
    afterStat.meshes === 0
  ) {
    throw new Error(
      `Integrity check failed for ${filePath}: before=${JSON.stringify(beforeStat)} after=${JSON.stringify(afterStat)}`
    );
  }

  // Always serialize as binary GLB via io.writeBinary (never rely on filename extension)
  const tmpPath = `${filePath}.opt.tmp`;
  const bin = await io.writeBinary(doc);
  fs.writeFileSync(tmpPath, bin);
  const afterBytes = bin.byteLength;

  // Verify round-trip read + realistic compressed size (> 100 KB) before replacing original
  if (afterBytes >= 100_000 && afterBytes <= beforeBytes) {
    const verifyDoc = await io.readBinary(bin);
    const vStat = docStats(verifyDoc);
    if (vStat.verts < 500 || vStat.skins !== beforeStat.skins || vStat.textures !== beforeStat.textures) {
      fs.unlinkSync(tmpPath);
      throw new Error(`Round-trip verification failed for ${filePath}`);
    }
    fs.renameSync(tmpPath, filePath);
  } else {
    fs.unlinkSync(tmpPath);
    return {
      file: path.relative(ROOT, filePath),
      category: isProp ? 'prop' : 'unit',
      beforeBytes,
      afterBytes: beforeBytes,
      savedPct: 0,
      verts: beforeStat.verts,
      skins: beforeStat.skins,
      skipped: true,
    };
  }

  const savedPct = Number((((beforeBytes - afterBytes) / beforeBytes) * 100).toFixed(1));
  return {
    file: path.relative(ROOT, filePath),
    category: isProp ? 'prop' : 'unit',
    beforeBytes,
    afterBytes,
    savedPct,
    verts: afterStat.verts,
    skins: afterStat.skins,
    skipped: false,
  };
}

async function main() {
  const opts = parseArgs(process.argv);
  const io = await createIO();

  const targets = [];
  if (opts.file) {
    targets.push(path.resolve(ROOT, opts.file));
  } else {
    for (const sub of ['units', 'props']) {
      const dir = path.join(ROOT, 'public/assets/models', sub);
      if (!fs.existsSync(dir)) continue;
      const files = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.glb'))
        .sort();
      for (const f of files) targets.push(path.join(dir, f));
    }
  }

  console.log(`=== Optimizing ${targets.length} GLB asset(s) (Draco + WebP q=${opts.quality}, units=${opts.maxTex}px, props=${opts.propMaxTex}px) ===`);
  const results = [];
  let totalBefore = 0;
  let totalAfter = 0;

  for (const fp of targets) {
    const r = await optimizeOne(io, fp, opts);
    results.push(r);
    totalBefore += r.beforeBytes;
    totalAfter += r.afterBytes;
    console.log(
      `  ${r.file.padEnd(48)} ${fmtMB(r.beforeBytes).padStart(9)} -> ${fmtMB(r.afterBytes).padStart(9)}  (-${r.savedPct.toFixed(1)}%)`
    );
  }

  const totalPct = totalBefore > 0 ? (((totalBefore - totalAfter) / totalBefore) * 100).toFixed(1) : '0.0';
  console.log('--------------------------------------------------------------------------------');
  console.log(
    `  TOTAL (${results.length} files)`.padEnd(50) +
      `${fmtMB(totalBefore).padStart(9)} -> ${fmtMB(totalAfter).padStart(9)}  (-${totalPct}%)`
  );

  if (opts.report) {
    const outPath = path.resolve(ROOT, opts.report);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(
      outPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          settings: { quality: opts.quality, maxTex: opts.maxTex, propMaxTex: opts.propMaxTex },
          totalBefore,
          totalAfter,
          totalSavedPct: Number(totalPct),
          files: results,
        },
        null,
        2
      ) + '\n'
    );
    console.log(`Saved report to ${opts.report}`);
  }
}

main().catch((err) => {
  console.error('[optimize-glbs ERROR]', err);
  process.exit(1);
});
