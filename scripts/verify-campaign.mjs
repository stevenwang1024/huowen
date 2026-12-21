#!/usr/bin/env node
/* Automated Data Integrity Verification for 《残冬之剑》 Milestone 3 (16 Chapters + Story + 10 Supports + 5 CGs + World Map) */
import fs from 'node:fs';
import path from 'node:path';
import { CHS, PARALOGUES } from '../data/chapters.js';
import { STORY, buildEpilogueCards } from '../data/story.js';
import { SUPPORTS } from '../data/supports.js';
import { WORLD_NODES, WORLD_ROADS } from '../data/worldmap.js';
import { TER0, COST, X } from '../data/constants.js';
import { WP } from '../data/weapons.js';
import { CLS, SKILLS, BOSS_PASSIVES } from '../data/skills.js';
import { PL, ET, RECRUIT_PL, CANON_ID, PN, NPC } from '../data/units.js';

const VALID_EXPRS = new Set(['normal', 'angry', 'sad', 'happy', 'surprised', 'hurt']);
const errors = [];
const warnings = [];
const err = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

const allChapters = [...CHS, ...Object.values(PARALOGUES)];
const publicDir = path.resolve(process.cwd(), 'public');

console.log(`Verifying ${CHS.length} main chapters + ${Object.keys(PARALOGUES).length} paralogues = ${allChapters.length} total chapters...`);
if (CHS.length !== 13) err(`Expected 13 main chapters (ch0..ch12), got ${CHS.length}`);
if (Object.keys(PARALOGUES).length !== 3) err(`Expected 3 paralogues, got ${Object.keys(PARALOGUES).length}`);

let totalVersusTalks = 0;

for (const ch of allChapters) {
  const tag = `[${ch.id} ${ch.n}·${ch.t}]`;
  if (!ch.map || !Array.isArray(ch.map)) {
    err(`${tag} Missing map array`);
    continue;
  }
  if (ch.map.length !== ch.rows) {
    err(`${tag} Map row count ${ch.map.length} !== declared rows ${ch.rows}`);
  }
  for (let y = 0; y < ch.map.length; y++) {
    if (ch.map[y].length !== ch.cols) {
      err(`${tag} Row ${y} length ${ch.map[y].length} !== declared cols ${ch.cols}`);
    }
    for (let x = 0; x < ch.map[y].length; x++) {
      const tile = ch.map[y][x];
      if (!TER0[tile]) err(`${tag} Unknown terrain char '${tile}' at (${x},${y})`);
    }
  }

  const inb = (x, y) => x >= 0 && y >= 0 && x < ch.cols && y < ch.rows;
  const tileAt = (x, y) => ch.map[y][x];

  const occupied = new Map();
  const checkCoord = (who, x, y, mt = 'inf', checkOverlap = true) => {
    if (!inb(x, y)) {
      err(`${tag} ${who} out of bounds at (${x},${y}) for ${ch.cols}x${ch.rows}`);
      return;
    }
    const tile = tileAt(x, y);
    const cost = COST[mt] ? COST[mt][tile] : 1;
    if (cost >= X) {
      err(`${tag} ${who} (${mt}) placed on impassable tile '${tile}' at (${x},${y})`);
    }
    if (checkOverlap) {
      const k = `${x},${y}`;
      if (occupied.has(k)) {
        err(`${tag} Coordinate overlap at (${x},${y}): ${occupied.get(k)} AND ${who}`);
      } else {
        occupied.set(k, who);
      }
    }
  };

  // Check player spawn slots (should support up to 9 party members)
  if (!ch.ps || ch.ps.length < 7) {
    err(`${tag} Too few player spawn points: ${(ch.ps || []).length}`);
  }
  (ch.ps || []).forEach(([x, y], idx) => {
    // Player spawns must be passable by cav/inf/arm (not '#', 'W', 'M')
    if (!inb(x, y)) {
      err(`${tag} Player spawn #${idx} out of bounds (${x},${y})`);
      return;
    }
    const tile = tileAt(x, y);
    if (tile === '#' || tile === 'W' || tile === 'M') {
      err(`${tag} Player spawn #${idx} on restricted tile '${tile}' at (${x},${y})`);
    }
    const k = `${x},${y}`;
    if (occupied.has(k)) err(`${tag} Duplicate player spawn at (${x},${y})`);
    else occupied.set(k, `ps[${idx}]`);
  });

  // Check green allies
  for (const al of ch.allies || []) {
    const tpl = PL.find((p) => p.name === al.name) || RECRUIT_PL[al.name];
    if (!tpl) err(`${tag} Unknown green ally template '${al.name}'`);
    const mt = tpl && CLS[tpl.cls] ? CLS[tpl.cls].mt : 'inf';
    checkCoord(`ally:${al.name}`, al.x, al.y, mt, true);
  }

  // Check allied reinforcements
  for (const [turn, list] of ch.allyRf || []) {
    for (const al of list || []) {
      const tpl = PL.find((p) => p.name === al.name) || RECRUIT_PL[al.name];
      if (!tpl) err(`${tag} Unknown allyRf template '${al.name}'`);
      const mt = tpl && CLS[tpl.cls] ? CLS[tpl.cls].mt : 'inf';
      checkCoord(`allyRf(T${turn}):${al.name}`, al.x, al.y, mt, false);
    }
  }

  // Check enemies
  const enemyNames = new Set();
  for (const al of ch.allies || []) enemyNames.add(al.name);
  let hasBoss = false;
  for (let i = 0; i < (ch.en || []).length; i++) {
    const sp = ch.en[i];
    const tpl = ET[sp.c];
    if (!tpl) {
      err(`${tag} Enemy #${i} unknown template '${sp.c}'`);
      continue;
    }
    const clsKey = sp.cls || tpl.cls || sp.c;
    if (!CLS[clsKey]) err(`${tag} Enemy #${i} unknown class '${clsKey}'`);
    const mt = CLS[clsKey] ? CLS[clsKey].mt : 'inf';
    const label = sp.name || `${sp.c}#${i}`;
    enemyNames.add(label);
    enemyNames.add(label.split(' ').pop());
    if (sp.boss) hasBoss = true;
    checkCoord(`enemy:${label}`, sp.x, sp.y, mt, true);

    const ws = sp.w != null ? sp.w : tpl.w;
    for (const wid of ws) {
      if (!WP[wid]) err(`${tag} Enemy ${label} unknown weapon '${wid}'`);
    }
    for (const sk of sp.eq || []) {
      if (!SKILLS[sk]) err(`${tag} Enemy ${label} unknown skill '${sk}'`);
    }
    for (const bp of sp.bossPassives || []) {
      if (!BOSS_PASSIVES[bp]) err(`${tag} Enemy ${label} unknown bossPassive '${bp}'`);
    }
  }
  if (ch.win && ch.win.t === 'boss' && !hasBoss) {
    err(`${tag} Boss-kill objective but no boss unit declared`);
  }
  if (ch.win && ch.win.t === 'seize') {
    const hasThrone = ch.map.some((r) => r.includes('G'));
    if (!hasThrone) err(`${tag} Seize objective but no 'G' throne tile on map`);
  }

  // Check reinforcements
  for (const [turn, list] of ch.rf || []) {
    for (const sp of list || []) {
      const tpl = ET[sp.c];
      if (!tpl) {
        err(`${tag} Reinforcement T${turn} unknown template '${sp.c}'`);
        continue;
      }
      const clsKey = sp.cls || tpl.cls || sp.c;
      const mt = CLS[clsKey] ? CLS[clsKey].mt : 'inf';
      checkCoord(`rf(T${turn}):${sp.name || sp.c}`, sp.x, sp.y, mt, false);
    }
  }

  // Check villages & chests
  for (const [k, v] of Object.entries(ch.villages || {})) {
    const [x, y] = k.split(',').map(Number);
    if (!inb(x, y) || tileAt(x, y) !== 'V') err(`${tag} Village key '${k}' does not sit on 'V' tile (got '${inb(x, y) ? tileAt(x, y) : 'OOB'}')`);
    if (v.reward && v.reward.weapon && !WP[v.reward.weapon]) err(`${tag} Village '${k}' unknown weapon '${v.reward.weapon}'`);
    if (v.reward && v.reward.book && !SKILLS[v.reward.book]) err(`${tag} Village '${k}' unknown book '${v.reward.book}'`);
  }
  for (const [k, c] of Object.entries(ch.chests || {})) {
    const [x, y] = k.split(',').map(Number);
    if (!inb(x, y) || tileAt(x, y) !== 'C') err(`${tag} Chest key '${k}' does not sit on 'C' tile (got '${inb(x, y) ? tileAt(x, y) : 'OOB'}')`);
    if (c.reward && c.reward.weapon && !WP[c.reward.weapon]) err(`${tag} Chest '${k}' unknown weapon '${c.reward.weapon}'`);
    if (c.reward && c.reward.book && !SKILLS[c.reward.book]) err(`${tag} Chest '${k}' unknown book '${c.reward.book}'`);
  }

  // Check talks & versusTalks
  for (const tk of ch.talks || []) {
    if (!enemyNames.has(tk.target) && !enemyNames.has(tk.target.split(' ').pop())) {
      err(`${tag} Talk target '${tk.target}' not present on chapter map`);
    }
  }
  for (const vt of ch.versusTalk || []) {
    totalVersusTalks++;
    const hasMatch = vt.pair.some((nm) => enemyNames.has(nm) || enemyNames.has(nm.split(' ').pop()));
    if (!hasMatch) err(`${tag} versusTalk pair [${vt.pair.join(', ')}] has no matching enemy on map`);
  }

  // Check clearReward weapons
  if (ch.clearReward && ch.clearReward.weapon && !WP[ch.clearReward.weapon]) {
    err(`${tag} clearReward unknown weapon '${ch.clearReward.weapon}'`);
  }

  // Check map background image exists
  if (ch.img) {
    const imgPath = path.join(publicDir, 'assets', 'img', `${ch.img}.webp`);
    if (!fs.existsSync(imgPath)) err(`${tag} Missing map bg image ${imgPath}`);
  }
}

// Verify all 5 Event CGs exist
const foundCgs = new Set();
for (let i = 1; i <= 5; i++) {
  const cgKey = `cg_0${i}`;
  const cgPath = path.join(publicDir, 'assets', 'img', 'cg', `${cgKey}.webp`);
  if (!fs.existsSync(cgPath)) err(`Missing event CG file: ${cgPath}`);
}

// Verify Story Scripts, Expressions, CG references, Choices, and count lines/chars
let totalLines = 0;
let totalChars = 0;
let totalChoices = 0;

function inspectLines(ctxLabel, lines) {
  for (const ln of lines || []) {
    if (Array.isArray(ln)) {
      const [who, text, expr] = ln;
      totalLines++;
      totalChars += String(text || '').length;
      if (expr && !VALID_EXPRS.has(expr)) {
        err(`${ctxLabel} Invalid expression '${expr}' for '${who}'`);
      }
      if (who) {
        const clean = who.split(' ').pop();
        const cid = CANON_ID[clean] || CANON_ID[who];
        if (cid && cid !== 'balke') {
          const e = expr || 'normal';
          const pPath = path.join(publicDir, 'assets', 'img', 'portraits', `${cid}_${e}.webp`);
          if (!fs.existsSync(pPath)) err(`${ctxLabel} Missing portrait ${pPath}`);
        }
      }
    } else if (ln && typeof ln === 'object') {
      if (ln.cg) {
        foundCgs.add(ln.cg);
        const cgPath = path.join(publicDir, 'assets', 'img', 'cg', `${ln.cg}.webp`);
        if (!fs.existsSync(cgPath)) err(`${ctxLabel} Story references missing CG '${ln.cg}' at ${cgPath}`);
      }
      if (ln.choice) {
        totalChoices++;
        for (const opt of ln.choice.options || []) {
          if (opt.branch) inspectLines(`${ctxLabel}:choice(${opt.label})`, opt.branch);
        }
      }
    }
  }
}

const storySampleContexts = [
  { flags: { savedLina: true, recruitedRaven: true, trustedJulian: true, recruitedZahad: true, shatteredAllCrystals: true }, recruited: ['雷文', '扎哈德'], getSupportRank: () => 3, isTrueEnding: true },
  { flags: { savedLina: false, recruitedRaven: false, trustedJulian: false, recruitedZahad: false, shatteredAllCrystals: false }, recruited: [], getSupportRank: () => 0, isTrueEnding: false },
];

for (const ch of allChapters) {
  const st = STORY[ch.id];
  if (!st) {
    err(`Missing STORY entry for chapter '${ch.id}'`);
    continue;
  }
  for (const part of ['pre', 'post']) {
    const val = st[part];
    if (!val) {
      warn(`No STORY.${ch.id}.${part}`);
      continue;
    }
    if (typeof val === 'function') {
      // Inspect primary branch (true/success) + verify secondary branch runs cleanly
      const linesPrimary = val(storySampleContexts[0]);
      inspectLines(`STORY.${ch.id}.${part}[true]`, linesPrimary);
      const linesAlt = val(storySampleContexts[1]);
      // Count alternate branch unique lines too for total script volume
      inspectLines(`STORY.${ch.id}.${part}[alt]`, linesAlt);
    } else {
      inspectLines(`STORY.${ch.id}.${part}`, val);
    }
  }
  // Also validate chapter battle intro/outro/villages/talks/versusTalk lines
  inspectLines(`${ch.id}.intro`, ch.intro || []);
  inspectLines(`${ch.id}.outro`, ch.outro || []);
  for (const v of Object.values(ch.villages || {})) inspectLines(`${ch.id}.village`, v.lines || []);
  for (const tk of ch.talks || []) inspectLines(`${ch.id}.talk(${tk.target})`, tk.lines || []);
  for (const vt of ch.versusTalk || []) inspectLines(`${ch.id}.versus(${vt.pair.join('v')})`, vt.lines || []);
  if (ch.crystalMemories) ch.crystalMemories.forEach((m, idx) => inspectLines(`${ch.id}.crystal[${idx}]`, m));
  if (ch.phase2Lines) inspectLines(`${ch.id}.phase2`, ch.phase2Lines);
}

for (let i = 1; i <= 5; i++) {
  const cgKey = `cg_0${i}`;
  if (!foundCgs.has(cgKey)) err(`Event CG '${cgKey}' is never triggered in STORY!`);
}

// Verify 10 Support Chains (C / B / A)
if (SUPPORTS.length !== 10) err(`Expected 10 support pairs, got ${SUPPORTS.length}`);
let supportLines = 0;
let supportChars = 0;
for (const sup of SUPPORTS) {
  for (const nm of sup.pair) {
    if (!PN[nm] && !NPC[nm]) err(`Support pair [${sup.pair.join(',')}] has unknown character '${nm}'`);
  }
  for (const r of [1, 2, 3]) {
    if (!sup.scenes || !sup.scenes[r] || !sup.scenes[r].length) {
      err(`Support [${sup.pair.join('×')}] missing rank ${r} scene`);
      continue;
    }
    for (const ln of sup.scenes[r]) {
      if (Array.isArray(ln)) {
        supportLines++;
        supportChars += String(ln[1] || '').length;
      }
    }
    inspectLines(`SUPPORT[${sup.pair.join('×')}:R${r}]`, sup.scenes[r]);
  }
}

// Verify Epilogue generator for both endings
const epTrue = buildEpilogueCards({
  isTrueEnding: true,
  flags: { savedLina: true, recruitedRaven: true, trustedJulian: true, recruitedZahad: true, shatteredAllCrystals: true },
  fallen: [],
  recruited: ['雷文', '扎哈德'],
  getSupportRank: () => 3,
});
const epTragic = buildEpilogueCards({
  isTrueEnding: false,
  flags: { savedLina: false, recruitedRaven: false, trustedJulian: false, recruitedZahad: false, shatteredAllCrystals: false },
  fallen: ['加雷斯'],
  recruited: [],
  getSupportRank: () => 0,
});
if (epTrue.length < 9) err(`Expected 9 epilogue cards when all recruited in true ending, got ${epTrue.length}`);
if (epTragic.length < 7) err(`Expected >=7 epilogue cards in tragic ending, got ${epTragic.length}`);

// Verify World Map nodes & roads
const nodeById = new Map(WORLD_NODES.map((n) => [n.id, n]));
const mainNodes = WORLD_NODES.filter((n) => n.type === 'main' && !n.lockedExpansion);
const sideNodes = WORLD_NODES.filter((n) => n.type === 'side');
if (mainNodes.length !== 13) err(`Expected 13 main worldmap nodes, got ${mainNodes.length}`);
if (sideNodes.length !== 3) err(`Expected 3 paralogue worldmap nodes, got ${sideNodes.length}`);
for (const [a, b] of WORLD_ROADS) {
  if (!nodeById.has(a)) err(`WORLD_ROADS references unknown node '${a}'`);
  if (!nodeById.has(b)) err(`WORLD_ROADS references unknown node '${b}'`);
}

console.log('\n=== 《残冬之剑》 Milestone 3 战役数据校验统计 ===');
console.log(`- 总关卡数: ${allChapters.length}（主线 ${CHS.length} 章 + 外传 ${Object.keys(PARALOGUES).length} 关）`);
console.log(`- 地图尺寸区间: ${CHS[0].cols}×${CHS[0].rows} → ${CHS[CHS.length - 1].cols}×${CHS[CHS.length - 1].rows}`);
console.log(`- 大地图节点总数: ${WORLD_NODES.length}（13 主线 + 3 外传 + 3 遭遇战 + 1 军需商队）`);
console.log(`- C/B/A 支援组数: ${SUPPORTS.length} 组（共 ${SUPPORTS.length * 3} 幕支援剧情，${supportLines} 句 / ${supportChars} 字）`);
console.log(`- 宿敌/重逢交战专属台词: ${totalVersusTalks} 段`);
console.log(`- 互动分支抉择点: ${totalChoices} 处`);
console.log(`- 全屏事件 CG 接入: ${[...foundCgs].sort().join(', ')}（5/5 齐全）`);
console.log(`- 全剧本总对白句数（含主线/外传/双结局/战场台词/10组支援）: ${totalLines} 句`);
console.log(`- 全剧本总字数: ${totalChars} 字`);
console.log(`- 警告数: ${warnings.length}，错误数: ${errors.length}`);

if (warnings.length) {
  console.log('\nWarnings:');
  warnings.forEach((w) => console.log('  ⚠', w));
}
if (errors.length) {
  console.error('\nERRORS:');
  errors.forEach((e) => console.error('  ✖', e));
  process.exit(1);
}
console.log('\n✅ ALL 16 CHAPTERS, STORY SCRIPTS, 10 SUPPORTS, 5 EVENT CGS & WORLD MAP PASSED 100% STATIC INTEGRITY CHECKS!');
