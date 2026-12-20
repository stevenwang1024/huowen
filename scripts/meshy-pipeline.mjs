#!/usr/bin/env node
/**
 * Meshy Pro OpenAPI Automated Image-to-3D + Mixamo Rigging Pipeline
 * For 《残冬之剑》 (Sword of Lingering Winter)
 *
 * Security:
 *   - Loads MESHY_API_KEY automatically from ~/.env.meshy, ./.env.local, ./.env, or process.env.MESHY_API_KEY
 *   - NEVER prints, logs, or commits any API key or token
 *
 * Endpoint Resilience:
 *   - Uses Meshy OpenAPI v1 (/openapi/v1/image-to-3d + /openapi/v1/rigging) which supports
 *     pose_mode ("a-pose"), should_remesh, target_polycount, enable_pbr, and Mixamo auto-rigging
 *     returning rigged_character_glb_url directly, with automatic v2 task-endpoint handling if needed.
 *
 * Usage:
 *   node scripts/meshy-pipeline.mjs --dry-run
 *   node scripts/meshy-pipeline.mjs --unit serena
 *   node scripts/meshy-pipeline.mjs --unit grunwald
 *   node scripts/meshy-pipeline.mjs --all [--force]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const API_BASE = 'https://api.meshy.ai';
const ROSTER_PATH = path.resolve(process.cwd(), 'data/meshy_roster.json');
const MANIFEST_PATH = path.resolve(process.cwd(), 'data/meshy_manifest.json');
const POLL_INTERVAL_MS = 5000;
const MAX_POLL_ATTEMPTS = 180; // up to 15 minutes per stage

/* Load MESHY_API_KEY securely from ~/.env.meshy, .env.local, .env, or process.env */
function resolveApiKey() {
  const envFiles = [
    path.join(os.homedir(), '.env.meshy'),
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env'),
  ];
  for (const file of envFiles) {
    if (!fs.existsSync(file)) continue;
    const raw = fs.readFileSync(file, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const m = trimmed.match(/^(?:export\s+)?MESHY_API_KEY\s*=\s*(.+)$/);
      if (m) {
        const val = m[1].trim().replace(/^['"]|['"]$/g, '');
        if (val) return { key: val, source: path.basename(file) };
      }
    }
  }
  if (process.env.MESHY_API_KEY) {
    return { key: process.env.MESHY_API_KEY.trim(), source: 'process.env' };
  }
  return { key: null, source: null };
}

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    all: false,
    force: false,
    unit: null,
    roster: ROSTER_PATH,
    manifest: MANIFEST_PATH,
    skipRig: false,
    apiVer: 'v2', // default to flagship OpenAPI v2 (Meshy 7.5 + Meshy-7 2K Texture)
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--all') opts.all = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--skip-rig') opts.skipRig = true;
    else if (a === '--v2') opts.apiVer = 'v2';
    else if (a === '--v1') opts.apiVer = 'v1';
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

function getUnitRefImage(unit) {
  return unit.referenceImage || unit.refImage;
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

function buildImageTo3DPayload(unit, defaults, imageUrl, isV2 = true) {
  const enablePbr = unit.enablePbr !== undefined ? unit.enablePbr : defaults.enable_pbr !== false;
  const base = {
    image_url: imageUrl,
    ai_model: unit.aiModel || defaults.ai_model || 'latest',
    topology: 'triangle',
    pose_mode: defaults.pose_mode || 'a-pose',
    should_remesh: defaults.should_remesh !== false,
    target_polycount: unit.polycount || defaults.target_polycount || 30000,
    target_formats: defaults.target_formats || ['glb'],
    should_texture: true,
    enable_pbr: enablePbr,
    texture_prompt: unit.texturePrompt || unit.aPosePrompt || '',
  };
  if (isV2) {
    base.geometry_resolution = unit.geometryResolution || defaults.geometry_resolution || '2k';
    base.texture_model = unit.textureModel || defaults.texture_model || 'meshy-7';
    base.texture_resolution = unit.textureResolution || defaults.texture_resolution || '2k';
    base.remove_lighting = true;
    base.image_enhancement = true;
    base.origin_at = 'bottom';
  }
  return base;
}

function buildRiggingPayload(unit, defaults, inputTaskId, isV2 = true) {
  const base = {
    input_task_id: inputTaskId,
    height_meters: unit.heightMeters || 1.8,
  };
  if (isV2) {
    base.animation_type = 'biped';
    base.skeleton_template = unit.skeletonTemplate || defaults.skeleton_template || 'mixamo';
  }
  return base;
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
    throw new Error(`Meshy API ${method} ${endpoint} failed (${res.status}): ${json?.message || text.slice(0, 240)}`);
  }
  return json;
}

async function createTaskWithFallback(v1Path, v2Path, payloadV2, payloadV1, apiKey, preferV2 = true) {
  const order = preferV2
    ? [
        { ep: v2Path, body: payloadV2, isV2: true },
        { ep: v1Path, body: payloadV1, isV2: false },
      ]
    : [
        { ep: v1Path, body: payloadV1, isV2: false },
        { ep: v2Path, body: payloadV2, isV2: true },
      ];
  let lastErr = null;
  for (const item of order) {
    try {
      const resp = await meshyRequest(item.ep, { method: 'POST', body: item.body, apiKey });
      const taskId = resp.result || resp.id || resp.task_id;
      if (!taskId) throw new Error(`Missing task ID in response from ${item.ep}`);
      return {
        taskId,
        endpoint: item.ep,
        pollUrl: item.isV2 ? `/openapi/v2/tasks/${taskId}` : `${item.ep}/${taskId}`,
        isV2: item.isV2,
      };
    } catch (err) {
      lastErr = err;
      if (String(err.message).includes('(404)') || String(err.message).includes('(400)') || String(err.message).includes('(422)')) {
        console.log(`  [fallback] ${item.ep} rejected (${err.message.slice(0, 140)}), trying next endpoint...`);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function pollTask(pollUrl, label, apiKey) {
  for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt++) {
    const data = await meshyRequest(pollUrl, { apiKey });
    const status = data.status || 'UNKNOWN';
    const prog = data.progress != null ? `${data.progress}%` : '';
    process.stdout.write(`  [${label}] status=${status} ${prog}\n`);
    if (status === 'SUCCEEDED') return data;
    if (status === 'FAILED' || status === 'EXPIRED' || status === 'CANCELED') {
      throw new Error(`Meshy task (${label}) ended with status=${status}: ${data.task_error?.message || JSON.stringify(data.task_error || '')}`);
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  throw new Error(`Meshy task (${label}) timed out after ${MAX_POLL_ATTEMPTS} polls`);
}

function extractGlbUrl(data) {
  return (
    data?.output?.rigged_character_glb_url ||
    data?.output?.model_urls?.glb ||
    data?.output?.model_url ||
    data?.result?.rigged_character_glb_url ||
    data?.result?.glb_url ||
    data?.model_urls?.glb ||
    null
  );
}

async function downloadFile(url, outPath) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download asset (${res.status})`);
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

  const refPath = getUnitRefImage(unit);
  const refInfo = fileToDataUri(refPath);
  const imgUrl = opts.dryRun ? `<data-uri:${refInfo.mime};${refInfo.bytes}B>` : refInfo.dataUri;
  const img23dPayloadV2 = buildImageTo3DPayload(unit, defaults, imgUrl, true);
  const img23dPayloadV1 = buildImageTo3DPayload(unit, defaults, imgUrl, false);
  const rigPreviewPayload = buildRiggingPayload(unit, defaults, '<image_to_3d_task_id>', true);

  if (opts.dryRun) {
    console.log(
      `[DRY-RUN] ${unit.unitId.padEnd(10)} | ${unit.name.padEnd(10)} | model=${img23dPayloadV2.ai_model} | tex=${img23dPayloadV2.texture_model}/${img23dPayloadV2.texture_resolution} | h=${unit.heightMeters}m | poly=${img23dPayloadV2.target_polycount} | ref=${path.relative(process.cwd(), refInfo.fullPath)} (${(refInfo.bytes / 1024).toFixed(1)}KB) | out=${path.relative(process.cwd(), outFile)}`
    );
    return {
      status: 'dry-run-ok',
      unitId: unit.unitId,
      imageTo3DPayload: img23dPayloadV2,
      riggingPayload: rigPreviewPayload,
    };
  }

  console.log(`\n[START] ${unit.unitId} (${unit.name}) — model=${img23dPayloadV2.ai_model}, tex=${img23dPayloadV2.texture_model}/${img23dPayloadV2.texture_resolution}, height=${unit.heightMeters}m, poly=${img23dPayloadV2.target_polycount}, ref=${refPath}`);

  // Stage 1: Image-to-3D (resume if task already created)
  let meshTaskId = rec.imageTo3dTaskId;
  let meshPollUrl = rec.imageTo3dPollUrl;
  if (!meshTaskId || opts.force) {
    const created = await createTaskWithFallback(
      '/openapi/v1/image-to-3d',
      '/openapi/v2/image-to-3d',
      img23dPayloadV2,
      img23dPayloadV1,
      apiKey,
      opts.apiVer === 'v2'
    );
    meshTaskId = created.taskId;
    meshPollUrl = created.pollUrl;
    rec.imageTo3dTaskId = meshTaskId;
    rec.imageTo3dPollUrl = meshPollUrl;
    rec.status = 'meshing';
    rec.updatedAt = new Date().toISOString();
    manifest.units[unit.unitId] = rec;
    saveJson(opts.manifest, manifest);
    console.log(`  [image-to-3d] created task ${meshTaskId} via ${created.endpoint}`);
  } else {
    meshPollUrl = meshPollUrl || `/openapi/v2/tasks/${meshTaskId}`;
    console.log(`  [image-to-3d] resuming task ${meshTaskId}`);
  }

  const meshResult = await pollTask(meshPollUrl, `${unit.unitId}:image-to-3d`, apiKey);
  let finalGlbUrl = extractGlbUrl(meshResult);

  // Stage 2: Mixamo Auto-Rigging
  if (!opts.skipRig) {
    let rigTaskId = rec.riggingTaskId;
    let rigPollUrl = rec.riggingPollUrl;
    if (!rigTaskId || opts.force) {
      const rigPayloadV2 = buildRiggingPayload(unit, defaults, meshTaskId, true);
      const rigPayloadV1 = buildRiggingPayload(unit, defaults, meshTaskId, false);
      const createdRig = await createTaskWithFallback(
        '/openapi/v1/rigging',
        '/openapi/v2/rigging',
        rigPayloadV2,
        rigPayloadV1,
        apiKey,
        opts.apiVer === 'v2'
      );
      rigTaskId = createdRig.taskId;
      rigPollUrl = createdRig.pollUrl;
      rec.riggingTaskId = rigTaskId;
      rec.riggingPollUrl = rigPollUrl;
      rec.status = 'rigging';
      rec.updatedAt = new Date().toISOString();
      manifest.units[unit.unitId] = rec;
      saveJson(opts.manifest, manifest);
      console.log(`  [rigging] created task ${rigTaskId} via ${createdRig.endpoint}`);
    } else {
      rigPollUrl = rigPollUrl || `/openapi/v2/tasks/${rigTaskId}`;
      console.log(`  [rigging] resuming task ${rigTaskId}`);
    }

    const rigResult = await pollTask(rigPollUrl, `${unit.unitId}:rigging`, apiKey);
    const rigGlb = extractGlbUrl(rigResult);
    if (rigGlb) finalGlbUrl = rigGlb;
    const anims = rigResult?.result?.basic_animations || rigResult?.output?.animations || null;
    if (anims) rec.basicAnimations = Object.keys(anims);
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

function validateRoster(roster, selectedIds = null) {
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

    if (selectedIds && !selectedIds.has(u.unitId)) continue;
    if (!u.name) errors.push(`${u.unitId}: missing name`);
    if (typeof u.heightMeters !== 'number' || u.heightMeters < 0.8 || u.heightMeters > 3.0) {
      errors.push(`${u.unitId}: invalid heightMeters (${u.heightMeters})`);
    }
    if (typeof u.polycount !== 'number' || u.polycount < 1000 || u.polycount > 50000) {
      errors.push(`${u.unitId}: invalid polycount (${u.polycount})`);
    }
    const refPath = getUnitRefImage(u);
    if (!refPath) errors.push(`${u.unitId}: missing referenceImage/refImage`);
    else if (!fs.existsSync(path.resolve(process.cwd(), refPath))) {
      errors.push(`${u.unitId}: refImage file missing (${refPath})`);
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

  const selectedIds = opts.unit ? new Set([opts.unit]) : null;
  const errors = validateRoster(roster, selectedIds);
  if (errors.length) {
    console.error('Roster validation failed:');
    errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }

  let selected = roster.units;
  if (opts.unit) {
    selected = roster.units.filter((u) => u.unitId === opts.unit);
    if (!selected.length) {
      console.error(`Unit "${opts.unit}" not found in roster.`);
      process.exit(1);
    }
  } else if (!opts.all && !opts.dryRun) {
    console.log('Specify --dry-run, --unit <unitId>, or --all.');
    process.exit(0);
  }

  const { key: apiKey, source: keySource } = resolveApiKey();
  if (!opts.dryRun && !apiKey) {
    console.error('Error: MESHY_API_KEY not found in ~/.env.meshy, .env.local, .env, or process.env.');
    process.exit(1);
  }
  if (!opts.dryRun) {
    console.log(`Loaded MESHY_API_KEY securely from ${keySource} (value redacted).`);
  }

  const manifest = loadJson(opts.manifest, {
    project: roster.project,
    apiVersion: roster.apiVersion,
    updatedAt: null,
    units: {},
  });

  console.log(`=== Meshy Pro Pipeline (${opts.dryRun ? 'DRY-RUN' : 'LIVE'}) — ${selected.length} unit(s) ===`);

  const summary = { ok: 0, skipped: 0, failed: 0 };
  for (const unit of selected) {
    try {
      const r = await runUnit(unit, roster.defaults || {}, manifest, opts, apiKey);
      if (r.status === 'skipped') summary.skipped++;
      else summary.ok++;
    } catch (err) {
      summary.failed++;
      console.error(`[FAIL] ${unit.unitId}: ${err.message}`);
      if (!opts.dryRun) {
        manifest.units[unit.unitId] = {
          ...(manifest.units[unit.unitId] || { unitId: unit.unitId }),
          status: 'failed',
          error: err.message,
          updatedAt: new Date().toISOString(),
        };
        saveJson(opts.manifest, manifest);
      }
    }
  }

  console.log(`\nSummary: ok=${summary.ok}, skipped=${summary.skipped}, failed=${summary.failed}`);
  if (summary.failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
