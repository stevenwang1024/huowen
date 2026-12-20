#!/usr/bin/env node
/**
 * Meshy Pro OpenAPI v2 Automated Image-to-3D + Mixamo Rigging Pipeline
 * For 《残冬之剑》 (Sword of Lingering Winter)
 *
 * Workflow per unit in data/meshy_roster.json:
 *   1. Convert local reference portrait/concept image to base64 Data URI
 *   2. POST /openapi/v2/image-to-3d (pose_mode: "a-pose", should_remesh: true, target_polycount, target_formats: ["glb"])
 *   3. Poll GET /openapi/v2/image-to-3d/:id until SUCCEEDED
 *   4. POST /openapi/v2/rigging (skeleton_template: "mixamo", height_meters)
 *   5. Poll GET /openapi/v2/rigging/:id until SUCCEEDED
 *   6. Download final rigged .glb to public/assets/models/units/<unitId>.glb
 *   7. Persist progress to data/meshy_manifest.json for automatic checkpoint resume
 *
 * Security:
 *   - Reads API key exclusively from process.env.MESHY_API_KEY
 *   - Never hardcodes, logs, or prints any secret token
 *
 * Usage:
 *   node scripts/meshy-pipeline.mjs --dry-run
 *   node scripts/meshy-pipeline.mjs --dry-run --unit serena
 *   MESHY_API_KEY=... node scripts/meshy-pipeline.mjs --unit serena
 *   MESHY_API_KEY=... node scripts/meshy-pipeline.mjs --all [--force]
 */

import fs from 'node:fs';
import path from 'node:path';

const API_BASE = 'https://api.meshy.ai';
const ROSTER_PATH = path.resolve(process.cwd(), 'data/meshy_roster.json');
const MANIFEST_PATH = path.resolve(process.cwd(), 'data/meshy_manifest.json');
const POLL_INTERVAL_MS = 5000;
const MAX_POLL_ATTEMPTS = 180; // up to 15 minutes per stage

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    all: false,
    force: false,
    unit: null,
    roster: ROSTER_PATH,
    manifest: MANIFEST_PATH,
    skipRig: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--all') opts.all = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--skip-rig') opts.skipRig = true;
    else if (a === '--unit' || a === '-u') opts.unit = argv[++i];
    else if (a === '--roster') opts.roster = path.resolve(argv[++i]);
    else if (a === '--manifest') opts.manifest = path.resolve(argv[++i]);
  }
  return opts;
}

function loadJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function saveJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function mimeFromExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.webp') return 'image/webp';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

function fileToDataUri(relOrAbsPath) {
  const full = path.resolve(process.cwd(), relOrAbsPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Reference image not found: ${full}`);
  }
  const buf = fs.readFileSync(full);
  const mime = mimeFromExt(full);
  return {
    fullPath: full,
    bytes: buf.length,
    mime,
    dataUri: `data:${mime};base64,${buf.toString('base64')}`,
  };
}

function buildImageTo3DPayload(unit, defaults, imageUrl) {
  return {
    image_url: imageUrl,
    ai_model: 'meshy-5',
    topology: 'triangle',
    pose_mode: defaults.pose_mode || 'a-pose',
    should_remesh: defaults.should_remesh !== false,
    target_polycount: unit.polycount || defaults.target_polycount || 10000,
    target_formats: defaults.target_formats || ['glb'],
    should_texture: true,
    enable_pbr: defaults.enable_pbr !== false,
    texture_prompt: unit.texturePrompt || unit.aPosePrompt || '',
  };
}

function buildRiggingPayload(unit, defaults, inputTaskId) {
  return {
    input_task_id: inputTaskId,
    skeleton_template: unit.skeletonTemplate || defaults.skeleton_template || 'mixamo',
    height_meters: unit.heightMeters || 1.75,
  };
}

async function meshyRequest(endpoint, { method = 'GET', body = null, apiKey }) {
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
  };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`Meshy API ${method} ${endpoint} failed (${res.status}): ${json?.message || text.slice(0, 200)}`);
  }
  return json;
}

async function pollTask(endpointPrefix, taskId, label, apiKey) {
  for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt++) {
    const data = await meshyRequest(`${endpointPrefix}/${taskId}`, { apiKey });
    const status = data.status || 'UNKNOWN';
    const prog = data.progress != null ? `${data.progress}%` : '';
    process.stdout.write(`  [${label}] status=${status} ${prog}\n`);
    if (status === 'SUCCEEDED') return data;
    if (status === 'FAILED' || status === 'EXPIRED' || status === 'CANCELED') {
      throw new Error(`Meshy task ${taskId} (${label}) ended with status=${status}: ${data.task_error?.message || ''}`);
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  throw new Error(`Meshy task ${taskId} (${label}) timed out after ${MAX_POLL_ATTEMPTS} polls`);
}

async function downloadFile(url, outPath) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download ${url} (${res.status})`);
  }
  const arr = new Uint8Array(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, arr);
  return arr.length;
}

async function runUnit(unit, defaults, manifest, opts, apiKey) {
  const outDir = path.resolve(process.cwd(), defaults.outputDir || 'public/assets/models/units');
  const outFile = path.join(outDir, `${unit.unitId}.glb`);
  const rec = manifest.units[unit.unitId] || { unitId: unit.unitId, status: 'pending' };

  if (!opts.dryRun && !opts.force && rec.status === 'completed' && fs.existsSync(outFile)) {
    console.log(`[SKIP] ${unit.unitId} (${unit.name}) already completed -> ${path.relative(process.cwd(), outFile)}`);
    return { status: 'skipped' };
  }

  const refInfo = fileToDataUri(unit.refImage);
  const img23dPayload = buildImageTo3DPayload(
    unit,
    defaults,
    opts.dryRun ? `<data-uri:${refInfo.mime};${refInfo.bytes}B>` : refInfo.dataUri
  );
  const rigPreviewPayload = buildRiggingPayload(unit, defaults, '<image_to_3d_task_id>');

  if (opts.dryRun) {
    console.log(
      `[DRY-RUN] ${unit.unitId.padEnd(10)} | ${unit.name.padEnd(10)} | ${unit.category.padEnd(5)} | h=${unit.heightMeters}m | poly=${img23dPayload.target_polycount} | ref=${path.relative(process.cwd(), refInfo.fullPath)} (${(refInfo.bytes / 1024).toFixed(1)}KB) | out=${path.relative(process.cwd(), outFile)}`
    );
    return {
      status: 'dry-run-ok',
      unitId: unit.unitId,
      imageTo3DPayload: img23dPayload,
      riggingPayload: rigPreviewPayload,
    };
  }

  console.log(`\n[START] ${unit.unitId} (${unit.name}) — height=${unit.heightMeters}m, poly=${img23dPayload.target_polycount}`);

  // Stage 1: Image-to-3D (resume if task already created)
  let meshTaskId = rec.imageTo3dTaskId;
  let meshResult = null;
  if (!meshTaskId || opts.force) {
    const created = await meshyRequest('/openapi/v2/image-to-3d', {
      method: 'POST',
      body: img23dPayload,
      apiKey,
    });
    meshTaskId = created.result;
    rec.imageTo3dTaskId = meshTaskId;
    rec.status = 'meshing';
    rec.updatedAt = new Date().toISOString();
    manifest.units[unit.unitId] = rec;
    saveJson(opts.manifest, manifest);
    console.log(`  [image-to-3d] created task ${meshTaskId}`);
  } else {
    console.log(`  [image-to-3d] resuming task ${meshTaskId}`);
  }

  meshResult = await pollTask('/openapi/v2/image-to-3d', meshTaskId, 'image-to-3d', apiKey);
  let finalGlbUrl = meshResult.model_urls?.glb;

  // Stage 2: Mixamo Auto-Rigging
  if (!opts.skipRig) {
    let rigTaskId = rec.riggingTaskId;
    if (!rigTaskId || opts.force) {
      const rigPayload = buildRiggingPayload(unit, defaults, meshTaskId);
      const createdRig = await meshyRequest('/openapi/v2/rigging', {
        method: 'POST',
        body: rigPayload,
        apiKey,
      });
      rigTaskId = createdRig.result;
      rec.riggingTaskId = rigTaskId;
      rec.status = 'rigging';
      rec.updatedAt = new Date().toISOString();
      manifest.units[unit.unitId] = rec;
      saveJson(opts.manifest, manifest);
      console.log(`  [rigging] created task ${rigTaskId}`);
    } else {
      console.log(`  [rigging] resuming task ${rigTaskId}`);
    }

    const rigResult = await pollTask('/openapi/v2/rigging', rigTaskId, 'rigging', apiKey);
    finalGlbUrl =
      rigResult.result?.rigged_character_glb_url ||
      rigResult.result?.glb_url ||
      rigResult.model_urls?.glb ||
      finalGlbUrl;
  }

  if (!finalGlbUrl) {
    throw new Error(`No GLB download URL returned for ${unit.unitId}`);
  }

  const bytes = await downloadFile(finalGlbUrl, outFile);
  rec.status = 'completed';
  rec.output = path.relative(process.cwd(), outFile);
  rec.bytes = bytes;
  rec.updatedAt = new Date().toISOString();
  manifest.units[unit.unitId] = rec;
  saveJson(opts.manifest, manifest);
  console.log(`[DONE] ${unit.unitId} saved -> ${rec.output} (${(bytes / 1024).toFixed(1)} KB)`);
  return { status: 'completed', bytes };
}

function validateRoster(roster) {
  const errors = [];
  if (!roster || !Array.isArray(roster.units) || !roster.units.length) {
    errors.push('Roster must contain a non-empty units array.');
    return errors;
  }
  const seen = new Set();
  for (const u of roster.units) {
    if (!u.unitId) errors.push('Unit missing unitId');
    else if (seen.has(u.unitId)) errors.push(`Duplicate unitId: ${u.unitId}`);
    seen.add(u.unitId);

    if (!u.name) errors.push(`${u.unitId}: missing name`);
    if (typeof u.heightMeters !== 'number' || u.heightMeters < 0.8 || u.heightMeters > 3.0) {
      errors.push(`${u.unitId}: invalid heightMeters (${u.heightMeters})`);
    }
    if (typeof u.polycount !== 'number' || u.polycount < 1000 || u.polycount > 50000) {
      errors.push(`${u.unitId}: invalid polycount (${u.polycount})`);
    }
    if (!u.refImage) errors.push(`${u.unitId}: missing refImage`);
    else if (!fs.existsSync(path.resolve(process.cwd(), u.refImage))) {
      errors.push(`${u.unitId}: refImage file missing (${u.refImage})`);
    }
    if (!u.aPosePrompt || u.aPosePrompt.length < 30) {
      errors.push(`${u.unitId}: aPosePrompt too short`);
    }
  }
  return errors;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const roster = loadJson(opts.roster);
  if (!roster) {
    console.error(`Roster file not found: ${opts.roster}`);
    process.exit(1);
  }

  const validationErrors = validateRoster(roster);
  if (validationErrors.length) {
    console.error('Roster validation failed:');
    validationErrors.forEach((e) => console.error('  -', e));
    process.exit(1);
  }

  let targets = roster.units;
  if (opts.unit) {
    targets = roster.units.filter((u) => u.unitId === opts.unit);
    if (!targets.length) {
      console.error(`Unit "${opts.unit}" not found in roster.`);
      process.exit(1);
    }
  } else if (!opts.all && !opts.dryRun) {
    console.error('Specify --dry-run, --unit <id>, or --all');
    process.exit(1);
  }

  const apiKey = process.env.MESHY_API_KEY || '';
  if (!opts.dryRun && !apiKey) {
    console.error('MESHY_API_KEY environment variable is required for live API calls (use --dry-run to validate offline).');
    process.exit(1);
  }

  const manifest = loadJson(opts.manifest, {
    project: roster.project,
    apiVersion: roster.apiVersion,
    units: {},
  });

  const coreCnt = roster.units.filter((u) => u.category === 'core').length;
  const troopCnt = roster.units.filter((u) => u.category === 'troop').length;
  console.log(
    `=== Meshy Pro v2 Pipeline (${opts.dryRun ? 'DRY-RUN' : 'LIVE'}) | Roster: ${roster.units.length} units (${coreCnt} core + ${troopCnt} troops) | Running: ${targets.length} ===`
  );
  console.log(`API Key status: ${apiKey ? 'configured via MESHY_API_KEY (hidden)' : 'not set (ok for --dry-run)'}`);

  let okCount = 0;
  let sampleDry = null;
  for (const unit of targets) {
    const res = await runUnit(unit, roster.defaults || {}, manifest, opts, apiKey);
    if (!sampleDry && res.imageTo3DPayload) sampleDry = res;
    okCount++;
  }

  if (opts.dryRun && sampleDry) {
    console.log('\nSample validated payloads (first target):');
    console.log('  POST /openapi/v2/image-to-3d:', JSON.stringify(sampleDry.imageTo3DPayload));
    console.log('  POST /openapi/v2/rigging:    ', JSON.stringify(sampleDry.riggingPayload));
  }

  console.log(`\nSummary: ${okCount}/${targets.length} units validated/processed with 0 errors.`);
}

main().catch((err) => {
  console.error('[ERROR]', err.message);
  process.exit(1);
});
