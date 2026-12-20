#!/usr/bin/env node
/**
 * Meshy Pro OpenAPI v2 One-Call Text-to-3D Anime Environment Props Pipeline
 * For 《残冬之剑》 (Sword of Lingering Winter) — Plan A Pure Japanese Cel-Shaded Anime
 *
 * Security:
 *   - Reads MESHY_API_KEY exclusively from ~/.env.meshy, ./.env.local, ./.env, or process.env
 *   - NEVER prints, logs, or commits any API key
 *
 * Usage:
 *   node scripts/meshy-props-pipeline.mjs --all [--parallel]
 *   node scripts/meshy-props-pipeline.mjs --prop prop_castle_keep [--force]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const API_BASE = 'https://api.meshy.ai';
const OUT_DIR = path.resolve(process.cwd(), 'public/assets/models/props');
const MANIFEST_PATH = path.resolve(process.cwd(), 'data/meshy_props_manifest.json');
const POLL_INTERVAL_MS = 5000;
const MAX_POLLS = 180;

export const ANIME_PROPS = [
  {
    id: 'prop_castle_keep',
    prompt:
      'Stylized Japanese anime fantasy medieval stone castle keep with slate-blue conical spires, warm cream stone masonry, arched gate and golden heraldic crest banners, Breath of the Wild and Fire Emblem Engage painterly cel-shaded game asset, clean silhouette, vibrant colors, no ground plane',
    polycount: 15000,
  },
  {
    id: 'prop_stone_bridge',
    prompt:
      'Stylized Japanese anime fantasy weathered arched medieval stone bridge with carved stone parapets and mossy edges, Genshin Impact and Fire Emblem Engage hand-painted cel-shaded 3D game prop, warm sunlit stone colors, clean geometry',
    polycount: 15000,
  },
  {
    id: 'prop_brazier',
    prompt:
      'Stylized Japanese anime fantasy ornate wrought-iron medieval standing fire brazier pedestal with gothic filigree bowl and iron legs, Fire Emblem Engage hand-painted game prop, clean dark iron and antique gold accents, empty bowl ready for VFX flame',
    polycount: 12000,
  },
  {
    id: 'prop_pine_tree',
    prompt:
      'Stylized Japanese anime fantasy lush alpine pine tree with rich layered emerald-teal painted foliage clusters and warm textured bark trunk, Breath of the Wild and Genshin Impact cel-shaded 3D environment asset, vibrant sunlit greens',
    polycount: 14000,
  },
  {
    id: 'prop_watchtower',
    prompt:
      'Stylized Japanese anime fantasy medieval stone watchtower fortress with timber battlements, red-slate peaked roof and hanging royal banner, Fire Emblem Engage painterly cel-shaded 3D game asset, vibrant clean hand-painted textures',
    polycount: 15000,
  },
];

function resolveApiKey() {
  const files = [
    path.join(os.homedir(), '.env.meshy'),
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env'),
  ];
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const raw = fs.readFileSync(file, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const m = t.match(/^(?:export\s+)?MESHY_API_KEY\s*=\s*(.+)$/);
      if (m) {
        const v = m[1].trim().replace(/^['"]|['"]$/g, '');
        if (v) return { key: v, source: path.basename(file) };
      }
    }
  }
  if (process.env.MESHY_API_KEY) return { key: process.env.MESHY_API_KEY.trim(), source: 'process.env' };
  return { key: null, source: null };
}

function loadJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function saveJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

async function meshyFetch(endpoint, { method = 'GET', body = null, apiKey }) {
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
    throw new Error(`Meshy ${method} ${endpoint} failed (${res.status}): ${json?.message || text.slice(0, 220)}`);
  }
  return json;
}

async function pollTask(taskId, label, apiKey) {
  for (let i = 1; i <= MAX_POLLS; i++) {
    const data = await meshyFetch(`/openapi/v2/tasks/${taskId}`, { apiKey });
    const status = data.status || 'UNKNOWN';
    const prog = data.progress != null ? `${data.progress}%` : '';
    process.stdout.write(`  [${label}] status=${status} ${prog}\n`);
    if (status === 'SUCCEEDED') return data;
    if (status === 'FAILED' || status === 'EXPIRED' || status === 'CANCELED') {
      throw new Error(`Task ${taskId} (${label}) ended ${status}: ${JSON.stringify(data.task_error || '')}`);
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  throw new Error(`Task ${taskId} (${label}) timed out`);
}

async function download(url, outFile) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const arr = new Uint8Array(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, arr);
  return arr.length;
}

async function generateProp(prop, manifest, opts, apiKey) {
  const outFile = path.join(OUT_DIR, `${prop.id}.glb`);
  const rec = manifest.props[prop.id] || { id: prop.id, status: 'pending' };

  if (!opts.force && rec.status === 'completed' && fs.existsSync(outFile)) {
    console.log(`[SKIP] ${prop.id} already completed -> ${path.relative(process.cwd(), outFile)}`);
    return { status: 'skipped' };
  }

  let taskId = rec.taskId;
  if (!taskId || opts.force) {
    const payload = {
      prompt: prop.prompt,
      ai_model: 'latest',
      should_texture: true,
      texture_model: 'meshy-7',
      texture_resolution: '2k',
      enable_pbr: false,
      remove_lighting: true,
      should_remesh: true,
      topology: 'triangle',
      target_polycount: prop.polycount || 15000,
      target_formats: ['glb'],
      origin_at: 'bottom',
    };
    const created = await meshyFetch('/openapi/v2/text-to-3d', { method: 'POST', body: payload, apiKey });
    taskId = created.id || created.result || created.task_id;
    if (!taskId) throw new Error(`No task id returned for ${prop.id}`);
    rec.taskId = taskId;
    rec.status = 'generating';
    rec.updatedAt = new Date().toISOString();
    manifest.props[prop.id] = rec;
    saveJson(MANIFEST_PATH, manifest);
    console.log(`[CREATED] ${prop.id} -> task ${taskId}`);
  } else {
    console.log(`[RESUME] ${prop.id} -> task ${taskId}`);
  }

  const done = await pollTask(taskId, prop.id, apiKey);
  const glbUrl = done?.output?.model_urls?.glb || done?.output?.model_url || done?.model_urls?.glb;
  if (!glbUrl) throw new Error(`No GLB URL returned for ${prop.id}`);
  const bytes = await download(glbUrl, outFile);
  rec.status = 'completed';
  rec.output = path.relative(process.cwd(), outFile);
  rec.bytes = bytes;
  rec.updatedAt = new Date().toISOString();
  manifest.props[prop.id] = rec;
  saveJson(MANIFEST_PATH, manifest);
  console.log(`[DONE] ${prop.id} saved -> ${rec.output} (${(bytes / 1024).toFixed(1)} KB)`);
  return { status: 'completed', bytes };
}

async function main() {
  const argv = process.argv.slice(2);
  const opts = {
    all: argv.includes('--all'),
    parallel: argv.includes('--parallel'),
    force: argv.includes('--force'),
    prop: null,
  };
  const pi = argv.indexOf('--prop');
  if (pi >= 0 && argv[pi + 1]) opts.prop = argv[pi + 1];

  const selected = opts.prop ? ANIME_PROPS.filter((p) => p.id === opts.prop) : opts.all ? ANIME_PROPS : [];
  if (!selected.length) {
    console.log('Usage: node scripts/meshy-props-pipeline.mjs --all [--parallel] [--force] | --prop <id>');
    process.exit(0);
  }

  const { key: apiKey, source } = resolveApiKey();
  if (!apiKey) {
    console.error('Error: MESHY_API_KEY not found in ~/.env.meshy, .env.local, .env, or process.env.');
    process.exit(1);
  }
  console.log(`Loaded MESHY_API_KEY securely from ${source} (value redacted).`);

  const manifest = loadJson(MANIFEST_PATH, { updatedAt: null, props: {} });
  let failed = 0;

  if (opts.parallel) {
    const results = await Promise.allSettled(
      selected.map((p, idx) =>
        new Promise((r) => setTimeout(r, idx * 450)).then(() => generateProp(p, manifest, opts, apiKey))
      )
    );
    results.forEach((res, idx) => {
      if (res.status === 'rejected') {
        failed++;
        console.error(`[FAIL] ${selected[idx].id}: ${res.reason?.message || res.reason}`);
      }
    });
  } else {
    for (const p of selected) {
      try {
        await generateProp(p, manifest, opts, apiKey);
      } catch (err) {
        failed++;
        console.error(`[FAIL] ${p.id}: ${err.message}`);
      }
    }
  }

  manifest.updatedAt = new Date().toISOString();
  saveJson(MANIFEST_PATH, manifest);
  console.log(`\nProps pipeline complete: total=${selected.length}, failed=${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
