#!/usr/bin/env node
/**
 * Meshy Pro OpenAPI v2 One-Call Text-to-3D Anime Weapons Pipeline
 * For 《残冬之剑》 (Sword of Lingering Winter) — Plan A Pure Japanese Cel-Shaded Anime
 *
 * Usage:
 *   node scripts/meshy-weapons-pipeline.mjs --all --parallel
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const API_BASE = 'https://api.meshy.ai';
const OUT_DIR = path.resolve(process.cwd(), 'public/assets/models/weapons');
const MANIFEST_PATH = path.resolve(process.cwd(), 'data/meshy_weapons_manifest.json');
const POLL_INTERVAL_MS = 5000;
const MAX_POLLS = 180;

export const ANIME_WEAPONS = [
  {
    id: 'weapon_sword',
    prompt:
      'Stylized Japanese anime fantasy ornate knight longsword with silver-gold winged crossguard, leather wrapped grip, sapphire crystal pommel and gleaming engraved double-edged steel blade, Fire Emblem Engage cel-shaded 3D game weapon asset, straight vertical orientation, clean silhouette',
    polycount: 10000,
  },
  {
    id: 'weapon_lance',
    prompt:
      'Stylized Japanese anime fantasy ornate royal steel knight lance halberd with sculpted silver spearhead, golden decorative collar, crimson silk tassel and dark-wood inlaid shaft, Fire Emblem Engage cel-shaded 3D game weapon asset, straight vertical orientation',
    polycount: 10000,
  },
  {
    id: 'weapon_axe',
    prompt:
      'Stylized Japanese anime fantasy ornate gothic battle axe with sweeping crescent steel-and-gold engraved double blade, wrapped leather grip and iron pommel, Fire Emblem Engage cel-shaded 3D game weapon asset, straight vertical orientation',
    polycount: 10000,
  },
  {
    id: 'weapon_bow',
    prompt:
      'Stylized Japanese anime fantasy ornate recurve royal ranger longbow crafted from dark polished wood with golden filigree limbs and taut bowstring, Fire Emblem Engage cel-shaded 3D game weapon asset, straight vertical orientation',
    polycount: 10000,
  },
  {
    id: 'weapon_staff',
    prompt:
      'Stylized Japanese anime fantasy ornate cleric dawn-seal magic staff with golden sunburst ring head, glowing pale-blue crystal core and ivory-and-gold carved wooden shaft, Fire Emblem Engage cel-shaded 3D game weapon asset, straight vertical orientation',
    polycount: 10000,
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

async function generateWeapon(wp, manifest, opts, apiKey) {
  const outFile = path.join(OUT_DIR, `${wp.id}.glb`);
  const rec = manifest.weapons[wp.id] || { id: wp.id, status: 'pending' };

  if (!opts.force && rec.status === 'completed' && fs.existsSync(outFile)) {
    console.log(`[SKIP] ${wp.id} already completed -> ${path.relative(process.cwd(), outFile)}`);
    return { status: 'skipped' };
  }

  let taskId = rec.taskId;
  if (!taskId || opts.force) {
    const payload = {
      prompt: wp.prompt,
      ai_model: 'latest',
      should_texture: true,
      texture_model: 'meshy-7',
      texture_resolution: '2k',
      enable_pbr: false,
      remove_lighting: true,
      should_remesh: true,
      topology: 'triangle',
      target_polycount: wp.polycount || 10000,
      target_formats: ['glb'],
      origin_at: 'bottom',
    };
    const created = await meshyFetch('/openapi/v2/text-to-3d', { method: 'POST', body: payload, apiKey });
    taskId = created.id || created.result || created.task_id;
    if (!taskId) throw new Error(`No task id returned for ${wp.id}`);
    rec.taskId = taskId;
    rec.status = 'generating';
    rec.updatedAt = new Date().toISOString();
    manifest.weapons[wp.id] = rec;
    saveJson(MANIFEST_PATH, manifest);
    console.log(`[CREATED] ${wp.id} -> task ${taskId}`);
  } else {
    console.log(`[RESUME] ${wp.id} -> task ${taskId}`);
  }

  const done = await pollTask(taskId, wp.id, apiKey);
  const glbUrl = done?.output?.model_urls?.glb || done?.output?.model_url || done?.model_urls?.glb;
  if (!glbUrl) throw new Error(`No GLB URL returned for ${wp.id}`);
  const bytes = await download(glbUrl, outFile);
  rec.status = 'completed';
  rec.output = path.relative(process.cwd(), outFile);
  rec.bytes = bytes;
  rec.updatedAt = new Date().toISOString();
  manifest.weapons[wp.id] = rec;
  saveJson(MANIFEST_PATH, manifest);
  console.log(`[DONE] ${wp.id} saved -> ${rec.output} (${(bytes / 1024).toFixed(1)} KB)`);
  return { status: 'completed', bytes };
}

async function main() {
  const argv = process.argv.slice(2);
  const opts = {
    all: argv.includes('--all'),
    parallel: argv.includes('--parallel'),
    force: argv.includes('--force'),
    weapon: null,
  };
  const wi = argv.indexOf('--weapon');
  if (wi >= 0 && argv[wi + 1]) opts.weapon = argv[++wi];

  const selected = opts.weapon ? ANIME_WEAPONS.filter((p) => p.id === opts.weapon) : opts.all ? ANIME_WEAPONS : [];
  if (!selected.length) {
    console.log('Usage: node scripts/meshy-weapons-pipeline.mjs --all [--parallel] [--force] | --weapon <id>');
    process.exit(0);
  }

  const { key: apiKey, source } = resolveApiKey();
  if (!apiKey) {
    console.error('Error: MESHY_API_KEY not found in ~/.env.meshy, .env.local, .env, or process.env.');
    process.exit(1);
  }
  console.log(`Loaded MESHY_API_KEY securely from ${source} (value redacted).`);

  const manifest = loadJson(MANIFEST_PATH, { updatedAt: null, weapons: {} });
  let failed = 0;

  if (opts.parallel) {
    const results = await Promise.allSettled(
      selected.map((p, idx) =>
        new Promise((r) => setTimeout(r, idx * 450)).then(() => generateWeapon(p, manifest, opts, apiKey))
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
        await generateWeapon(p, manifest, opts, apiKey);
      } catch (err) {
        failed++;
        console.error(`[FAIL] ${p.id}: ${err.message}`);
      }
    }
  }

  manifest.updatedAt = new Date().toISOString();
  saveJson(MANIFEST_PATH, manifest);
  console.log(`\nWeapons pipeline complete: total=${selected.length}, failed=${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
