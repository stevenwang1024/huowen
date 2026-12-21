#!/usr/bin/env node
/**
 * Meshy Pro OpenAPI v2 Shared Biped Mo-Cap Animation Library Fetcher
 * Fetches 10 real human Mo-Cap combat animations in ONE bundled API call using Serena's
 * existing Mixamo rig_task_id, strips duplicate mesh/texture payloads via @gltf-transform
 * so ONLY the lightweight animation tracks + skeleton remain (~150-350KB total!),
 * and saves to `public/assets/models/animations/mocap_shared.glb` for all 13 heroes to share!
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { prune } from '@gltf-transform/functions';

const API_BASE = 'https://api.meshy.ai';
const MANIFEST_PATH = path.resolve(process.cwd(), 'data/meshy_manifest.json');
const OUT_RAW = path.resolve(process.cwd(), 'public/assets/models/animations/mocap_shared_raw.glb');
const OUT_GLB = path.resolve(process.cwd(), 'public/assets/models/animations/mocap_shared.glb');
const OUT_META = path.resolve(process.cwd(), 'data/meshy_animations_manifest.json');

const SELECTED_ACTIONS = [
  { id: 89, role: 'idle', label: 'Combat_Stance' },
  { id: 16, role: 'move', label: 'RunFast' },
  { id: 219, role: 'attack_sword', label: 'Right_Hand_Sword_Slash' },
  { id: 102, role: 'attack_crit', label: 'Sword_Judgment' },
  { id: 240, role: 'attack_lance', label: 'Thrust_Slash' },
  { id: 237, role: 'attack_axe', label: 'Charged_Axe_Chop' },
  { id: 224, role: 'attack_bow', label: 'Archery_Shot' },
  { id: 125, role: 'cast', label: 'Charged_Spell_Cast' },
  { id: 178, role: 'hit', label: 'Hit_Reaction' },
  { id: 189, role: 'die', label: 'dying_backwards' },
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
      const m = line.trim().match(/^(?:export\s+)?MESHY_API_KEY\s*=\s*(.+)$/);
      if (m) return m[1].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return process.env.MESHY_API_KEY?.trim() || null;
}

async function meshyFetch(endpoint, { method = 'GET', body = null, apiKey }) {
  const headers = { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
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
  if (!res.ok) throw new Error(`Meshy ${method} ${endpoint} failed (${res.status}): ${json?.message || text.slice(0, 240)}`);
  return json;
}

async function main() {
  const apiKey = resolveApiKey();
  if (!apiKey) throw new Error('MESHY_API_KEY not found in ~/.env.meshy');

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const rigTaskId = manifest?.units?.serena?.riggingTaskId;
  if (!rigTaskId) throw new Error('Missing serena.riggingTaskId in data/meshy_manifest.json');

  // Verify selected action IDs against live library
  const lib = await meshyFetch('/openapi/v2/animations/library', { apiKey });
  const byId = new Map(lib.map((a) => [a.action_id, a]));
  const actionIds = [];
  const resolvedList = [];
  for (const item of SELECTED_ACTIONS) {
    const info = byId.get(item.id);
    if (!info) throw new Error(`Action id ${item.id} (${item.label}) not found in library`);
    actionIds.push(item.id);
    resolvedList.push({ action_id: item.id, key: info.key, name: info.name, role: item.role });
  }
  console.log('Requesting 10 Meshy Mo-Cap actions on rig_task_id:', rigTaskId);
  console.log(resolvedList.map((r) => `  [${r.role}] #${r.action_id} ${r.key} (${r.name})`).join('\n'));

  const created = await meshyFetch('/openapi/v2/animations', {
    method: 'POST',
    apiKey,
    body: {
      rig_task_id: rigTaskId,
      action_ids: actionIds,
    },
  });
  const taskId = created.id || created.result || created.task_id;
  if (!taskId) throw new Error('No animation task ID returned');
  console.log('[CREATED] animation bundle task:', taskId);

  let done = null;
  for (let i = 0; i < 120; i++) {
    const data = await meshyFetch(`/openapi/v2/tasks/${taskId}`, { apiKey });
    console.log(`  [mocap_shared] status=${data.status} ${data.progress ?? ''}%`);
    if (data.status === 'SUCCEEDED') {
      done = data;
      break;
    }
    if (data.status === 'FAILED' || data.status === 'EXPIRED' || data.status === 'CANCELED') {
      throw new Error(`Animation task ended ${data.status}: ${JSON.stringify(data.task_error || data)}`);
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  if (!done) throw new Error('Animation task timed out');

  const glbUrl =
    done?.output?.animation_glb_url ||
    done?.output?.model_urls?.glb ||
    done?.output?.glb_url ||
    done?.result?.animation_glb_url;
  if (!glbUrl) {
    console.log('Full task output keys:', JSON.stringify(done.output, null, 2));
    throw new Error('No animation_glb_url found in Meshy animation response');
  }

  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  const dl = await fetch(glbUrl);
  if (!dl.ok) throw new Error(`Failed downloading animation GLB (${dl.status})`);
  const rawBuf = new Uint8Array(await dl.arrayBuffer());
  fs.writeFileSync(OUT_RAW, rawBuf);
  console.log(`[DOWNLOADED] raw animation GLB: ${(rawBuf.length / 1024).toFixed(1)} KB`);

  // Strip meshes, skins, materials & textures so mocap_shared.glb stores ONLY the ultra-lightweight animation tracks!
  const io = new NodeIO();
  const doc = await io.read(OUT_RAW);
  const root = doc.getRoot();
  for (const node of root.listNodes()) {
    node.setMesh(null);
    node.setSkin(null);
  }
  for (const m of root.listMeshes()) m.dispose();
  for (const s of root.listSkins()) s.dispose();
  for (const mat of root.listMaterials()) mat.dispose();
  for (const tex of root.listTextures()) tex.dispose();
  await doc.transform(prune());

  const clipNames = root.listAnimations().map((a) => a.getName());
  await io.write(OUT_GLB, doc);
  fs.unlinkSync(OUT_RAW);

  const finalSize = fs.statSync(OUT_GLB).size;
  console.log(`[STRIPPED] mocap_shared.glb saved: ${(finalSize / 1024).toFixed(1)} KB, clips (${clipNames.length}):`, clipNames);

  fs.writeFileSync(
    OUT_META,
    JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        rigTaskId,
        animationTaskId: taskId,
        output: 'public/assets/models/animations/mocap_shared.glb',
        bytes: finalSize,
        clips: clipNames,
        actions: resolvedList,
      },
      null,
      2
    ) + '\n'
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
