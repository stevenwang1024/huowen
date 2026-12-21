import { TS, SK, SN, PROM_LV, GAME_TITLE, GAME_MODES } from '../../data/constants.js';
import { WP, WC, PROMW } from '../../data/weapons.js';
import { SKILLS, BOSS_PASSIVES } from '../../data/skills.js';
import { CHS } from '../../data/chapters.js';
import { STORY } from '../../data/story.js';
import { artOf, PL, RECRUIT_PL } from '../../data/units.js';
import {
  ctxState,
  setChapter,
  saveProg,
  K,
  KX,
  KY,
  md,
  clamp,
  sleep,
  wait,
  tween,
  eo,
  alive,
  unitAt,
  atkW,
  inR,
  terAt,
  esc,
  floatText,
  phaseBgm,
} from './state.js';
import { reach, ends, pathTo, rangeFrom, hasSkill, clearDangerCache } from './pathfinding.js';
import { calc, bestW, validW, sigOf } from './combat.js';
import {
  getCamp,
  saveCamp,
  saveParty,
  saveGlobalUnits,
  buildRoster,
  cn,
  addW,
  applyCamp,
  doPromote,
  mkEnemy,
  mkAllyFromTemplate,
  markFallen,
  markRecruited,
  unlockSkin,
  getFlag,
  setFlag,
  getFlags,
  cu,
  registerClearArt,
} from './camp.js';
import { snap, rewind as doRewind } from './snapshots.js';
import { aiAct, activateGroup } from './ai.js';
import { accrueNearbySupport } from './supports.js';
import { beep, sfx } from '../audio/sfx.js';
import { MUS } from '../audio/bgm.js';
import { FX, fx, burst, motes, shake, flashScr } from '../render3d/fx2d.js';
import { paintTerrain2D } from '../render3d/renderer2d.js';
import { G3, reset3D, init3D, focusCameraOn3D } from '../render3d/renderer3d.js';
import { getDuelArena3D } from '../render3d/duelArena3d.js';
import { preloadUnitModels } from '../render3d/character3d.js';
import { IMG, sprite, portrait, clearArt, clearAllArtCache, scache } from '../ui/assets.js';
import {
  log,
  syncHud,
  showInfo,
  hideAll,
  banner,
  tilePos,
  cbSet,
  cbUpdateHp,
  showForecastUI,
  critCut,
} from '../ui/hud.js';
import { say } from '../ui/dialogue.js';
import { story, showEpilogueScroll } from '../ui/vn.js';
import { openCamp } from '../ui/campUI.js';

const $ = (id) => document.getElementById(id);

/* Real-time tween unaffected by ctxState.AF (used for calibrated Fast-Mode 3-beat timing) */
function tweenReal(ms, f) {
  return new Promise((r) => {
    const t0 = performance.now();
    const step = () => {
      const k = ms <= 0 ? 1 : Math.min(1, (performance.now() - t0) / ms);
      f(k);
      if (k < 1) requestAnimationFrame(step);
      else r();
    };
    step();
  });
}

registerClearArt(clearArt);

let curW_cached = null;

let onEpilogueNav = { onWorldMap: null, onTitle: null };
export function registerEpilogueNav(cbs) {
  onEpilogueNav = { ...onEpilogueNav, ...cbs };
}

function won() {
  const S = ctxState.S;
  const CH = ctxState.CH;
  const w = CH.win;
  const foes = alive().some((v) => v.team === 'e' && !v.isCrystal);
  const pend = (CH.rf || []).some((r) => !S.rfDone[r[0]]);
  if (w.t === 'rout') return !foes && !pend;
  if (w.t === 'boss') return !alive().some((v) => v.team === 'e' && v.boss) || (!foes && !pend);
  if (w.t === 'survive') return !!S.bossKilled || (!foes && !pend);
  return false;
}

function setMapTile(x, y, ch) {
  ctxState.MAP[y][x] = ch;
  paintTerrain2D();
  if (ctxState.use3D && G3.ok && G3.props && G3.props.updateTileProp) {
    G3.props.updateTileProp(x, y, ch);
  }
}

function availableTalksFor(u) {
  const S = ctxState.S;
  const CH = ctxState.CH;
  if (!CH || !CH.talks || !CH.talks.length) return [];
  const res = [];
  for (let i = 0; i < CH.talks.length; i++) {
    if (S.talkDone && S.talkDone[i]) continue;
    const tk = CH.talks[i];
    if (!tk.from.includes(u.name)) continue;
    const target = alive().find(
      (v) => v !== u && md(u.x, u.y, v.x, v.y) === 1 && (v.name === tk.target || v.name.split(' ').pop() === tk.target)
    );
    if (target) res.push({ idx: i, tk, target });
  }
  return res;
}

function grantMapReward(u, reward) {
  if (!reward) return [];
  const CAMP = getCamp();
  const got = [];
  if (reward.pts) {
    CAMP.pts += reward.pts;
    got.push(`军功 +${reward.pts}`);
  }
  if (reward.weapon && WP[reward.weapon]) {
    addW(u, reward.weapon);
    got.push(`武器「${WP[reward.weapon].n}」`);
  }
  if (reward.book && SKILLS[reward.book]) {
    CAMP.books[reward.book] = (CAMP.books[reward.book] || 0) + 1;
    got.push(`技能书「${SKILLS[reward.book].n}」`);
  }
  if (reward.vul) {
    u.vul = (u.vul || 0) + reward.vul;
    got.push(`伤药 ×${reward.vul}`);
  }
  saveCamp();
  return got;
}

export function clearSel() {
  const S = ctxState.S;
  if (!S) return;
  S.sel = null;
  S.reach = null;
  S.reachK = null;
  S.atk = null;
  S.heal = null;
  S.path = null;
  S.targets = null;
  S.inspect = null;
  $('menu').style.display = 'none';
  $('fc').style.display = 'none';
}

export function select(u) {
  const S = ctxState.S;
  clearSel();
  S.sel = u;
  S.origin = { x: u.x, y: u.y };
  const R = reach(u);
  S.reach = R;
  S.reachK = new Set(ends(u, R));
  const ar = rangeFrom(S.reachK, atkW(u));
  for (const k of S.reachK) ar.delete(k);
  S.atk = ar;
  if (u.wps.includes('heal')) {
    S.heal = new Set([...rangeFrom(S.reachK, [WP.heal])].filter((k) => !S.reachK.has(k) && !ar.has(k)));
  }
  S.mode = 'move';
  sfx.sel();
}

export function inspect(u) {
  const S = ctxState.S;
  clearSel();
  const R = u.ai === 'hold' ? { dist: new Map([[K(u.x, u.y), 0]]) } : reach(u);
  const mv = new Set(ends(u, R));
  const a = rangeFrom(mv, atkW(u));
  for (const k of mv) a.delete(k);
  S.inspect = { u, mv, atk: a };
  sfx.sel();
}

export async function walk(u, path) {
  if (path.length < 2) return;
  const steps = path.length - 1;
  const is3D = !!(ctxState.use3D && G3.ok);

  // During enemy turn, smoothly glide camera onto distant moving units before they march
  if (is3D && u.team === 'e') {
    if (focusCameraOn3D(path[0].x + 0.5, path[0].y + 0.5)) {
      await sleep(190);
    }
  }

  // Weighty Fire Emblem marching pace: ~200ms per tile (5 tiles ≈ 1.0s) with gentle ease-in & braking
  const totalMs = steps * 200;
  const t0 = performance.now();
  let lastStep = -1;
  let midFocused = false;

  await new Promise((res) => {
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / totalMs);
      // Gentle ease-in startup, steady run cruise, smooth braking deceleration
      const smooth = k * k * (3 - 2 * k);
      const eased = 0.68 * k + 0.32 * smooth;
      const prog = eased * steps;
      const seg = Math.min(steps - 1, Math.floor(prog));
      const segK = prog - seg;
      const a = path[seg];
      const b = path[seg + 1];

      u.rx = a.x + (b.x - a.x) * segK;
      u.ry = a.y + (b.y - a.y) * segK;
      // Keep 3D stride grounded on RunFast Mo-Cap while retaining crisp 2D hop fallback
      u.hop = is3D ? Math.sin(segK * Math.PI) * 1.2 : Math.sin(segK * Math.PI) * 3.5;

      // Rhythmic footstep dust particles & crisp alternating step audio
      const stepIdx = Math.floor(prog / 0.62);
      if (stepIdx > lastStep && prog > 0.08 && prog < steps - 0.05) {
        lastStep = stepIdx;
        if (is3D && G3.combatCam && G3.combatCam.spawnFootstepDust3D) {
          G3.combatCam.spawnFootstepDust3D(u.rx + 0.5, u.ry + 0.5);
        }
        beep(stepIdx % 2 ? 255 : 305, 0.028, 'triangle', 0.024);
      }

      if (!midFocused && is3D && u.team === 'e' && steps >= 4 && k >= 0.45) {
        midFocused = true;
        focusCameraOn3D(path.at(-1).x + 0.5, path.at(-1).y + 0.5);
      }

      if (k < 1) requestAnimationFrame(tick);
      else res();
    };
    tick();
  });

  u.x = path.at(-1).x;
  u.y = path.at(-1).y;
  delete u.rx;
  delete u.ry;
  u.hop = 0;
}

function targetsFor(u, kind) {
  if (kind === 'atk') {
    const isHostile = (e) => (u.team === 'e' ? e.team === 'p' || e.team === 'a' : e.team === 'e');
    return alive().filter((e) => isHostile(e) && atkW(u).some((w) => inR(w, md(u.x, u.y, e.x, e.y))));
  }
  if (kind === 'heal') {
    const isFriendly = (e) => (u.team === 'e' ? e.team === 'e' : e.team === 'p' || e.team === 'a');
    return alive().filter((e) => isFriendly(e) && e !== u && e.hp < e.mhp && md(u.x, u.y, e.x, e.y) === 1);
  }
  return [];
}

export function curW() {
  const S = ctxState.S;
  const u = S.sel;
  const t = S.targets[S.ti];
  const v = validW(u, t);
  const b = bestW(u, t);
  if (S.wi === 0) return b;
  return v[(v.indexOf(b) + S.wi) % v.length];
}

function startTarget(kind) {
  const S = ctxState.S;
  const u = S.sel;
  S.mode = kind === 'atk' ? 'target' : 'healt';
  S.targets = targetsFor(u, kind);
  S.ti = 0;
  S.wi = 0;
  const t = S.targets[0];
  S.cur = { x: t.x, y: t.y };
  if (kind === 'atk') S.atk = rangeFrom([K(u.x, u.y)], atkW(u));
  else S.heal = rangeFrom([K(u.x, u.y)], [WP.heal]);
  showForecastUI(curW);
}

function openMenu() {
  const S = ctxState.S;
  const CH = ctxState.CH;
  const u = S.sel;
  const m = $('menu');
  S.mode = 'menu';
  S.path = null;
  S.reach = null;
  S.atk = null;
  S.heal = null;
  const opts = [];
  const talks = availableTalksFor(u);
  for (const item of talks) {
    opts.push([`说得 · ${item.target.name.split(' ').pop()}`, () => talkUnit(u, item)]);
  }
  const tileCh = ctxState.MAP[u.y][u.x];
  const vKey = `${u.x},${u.y}`;
  if (tileCh === 'V' && !(S.visited && S.visited[K(u.x, u.y)])) {
    opts.push(['访问村庄', () => visitVillage(u)]);
  }
  if (tileCh === 'C') {
    opts.push(['开启宝箱', () => openChest(u)]);
  }
  if (targetsFor(u, 'atk').length) opts.push(['攻击', () => startTarget('atk')]);
  if (u.wps.includes('heal') && targetsFor(u, 'heal').length) opts.push(['治疗', () => startTarget('heal')]);
  if (CH.win.t === 'seize' && u.lord && tileCh === 'G') opts.unshift(['压制', seize]);
  if (u.vul && u.hp < u.mhp) opts.push([`伤药 (${u.vul})`, useVul]);
  opts.push(['待机', () => finish(u)]);
  m.innerHTML = opts.map((o, i) => `<button data-i="${i}" class="${i ? '' : 'k'}">${o[0]}</button>`).join('');
  m._opts = opts;
  m._k = 0;
  const p = tilePos(u.x, u.y);
  const W = $('stage').clientWidth;
  m.style.display = 'flex';
  m.style.top = Math.max(4, Math.min(p.t - 10, $('stage').clientHeight - m.offsetHeight - 4)) + 'px';
  m.style.left = (p.l + TS * p.s * 1.2 + m.offsetWidth < W ? p.l + TS * p.s * 1.2 : p.l - m.offsetWidth - 6) + 'px';
}

export async function visitVillage(u) {
  const S = ctxState.S;
  const CH = ctxState.CH;
  S.mode = 'busy';
  clearSel();
  const k = K(u.x, u.y);
  S.visited[k] = 1;
  const vData = CH.villages && CH.villages[`${u.x},${u.y}`];
  sfx.lv();
  fx({ k: 'pillar', x: u.x * TS + 24, y: u.y * TS + 24, c: '255,220,120', life: 0.9 });
  if (ctxState.use3D && G3.ok) G3.combatCam.spawnPillar3D(u.x + 0.5, u.y + 0.5, 0xffe488, 0.9);
  if (vData && vData.lines) {
    await say(vData.lines);
    S.mode = 'busy';
  }
  const got = grantMapReward(u, (vData && vData.reward) || { pts: 100 });
  const txt = got.length ? got.join(' · ') : '军功 +100';
  floatText(u, `访问：${txt}`, '#ffe488', 1);
  log(`${u.name} 访问了村庄，获得 ${txt}`);
  await wait(450);
  finish(u);
}

export async function openChest(u) {
  const S = ctxState.S;
  const CH = ctxState.CH;
  S.mode = 'busy';
  clearSel();
  const cData = CH.chests && CH.chests[`${u.x},${u.y}`];
  setMapTile(u.x, u.y, 'c');
  sfx.lv();
  fx({ k: 'ring', x: u.x * TS + 24, y: u.y * TS + 24, r0: 6, r1: 36, c: '255,220,100', life: 0.7 });
  motes(u.x * TS + 24, u.y * TS + 24, 18, '#ffe998', 1.0);
  const got = grantMapReward(u, (cData && cData.reward) || { pts: 180 });
  const label = (cData && cData.label) || '宝箱';
  const txt = got.length ? got.join(' · ') : '军功 +180';
  floatText(u, `${txt}`, '#ffd34a', 1);
  log(`${u.name} 开启了${label}，获得 ${txt}`);
  await wait(550);
  finish(u);
}

export async function talkUnit(u, item) {
  const S = ctxState.S;
  const CH = ctxState.CH;
  S.mode = 'busy';
  clearSel();
  S.talkDone[item.idx] = 1;
  await say(item.tk.lines);
  S.mode = 'busy';

  const convertUnit = (t) => {
    if (!t || t.team === 'p') return null;
    const shortName = t.name.split(' ').pop();
    const tpl = RECRUIT_PL[shortName] || PL.find((p) => p.name === shortName);
    t.team = 'p';
    t.boss = 0;
    t.name = shortName;
    t.done = false;
    t.exp = 0;
    t.ai = 'charge';
    if (tpl) {
      t.gr = [...tpl.gr];
      t.quote = tpl.quote;
      t.unitId = tpl.unitId;
    }
    applyCamp(t);
    clearArt(t);
    markRecruited(shortName);
    fx({ k: 'pillar', x: t.x * TS + 24, y: t.y * TS + 24, c: '130,200,255', life: 1.2 });
    if (ctxState.use3D && G3.ok) G3.combatCam.spawnPillar3D(t.x + 0.5, t.y + 0.5, 0x70b8ff, 1.2);
    floatText(t, '加入我军!', '#9fd0ff', 1);
    return shortName;
  };

  if (item.tk.recruit) {
    const targets = item.tk.recruitPair
      ? item.tk.recruitPair
          .map((nm) => alive().find((v) => v.name === nm || v.name.split(' ').pop() === nm))
          .filter(Boolean)
      : [item.target];
    const joined = [];
    for (const tgt of targets) {
      const nm = convertUnit(tgt);
      if (nm) joined.push(nm);
    }
    if (item.tk.recruitPair && CH.talks) {
      CH.talks.forEach((other, idx) => {
        if (item.tk.recruitPair.includes(other.target)) S.talkDone[idx] = 1;
      });
    }
    if (item.tk.flag) setFlag(item.tk.flag, true);
    if (joined.length) {
      sfx.lv();
      log(`★ ${u.name} 说得了 ${joined.join('、')}，正式加入霜鸦骑团！`);
      await wait(650);
    }
  }
  finish(u);
}

async function convoyEscape(e) {
  const S = ctxState.S;
  S.convoyEscaped = true;
  setFlag('savedLina', false);
  e.hp = 0;
  sfx.no();
  floatText(e, '囚车逃脱!', '#ff7850', 1);
  log('⚠ 囚车押运队长冲出了断潮峡道东口！莉娜被押往了白曜王城……');
  await say([
    ['囚车押运队长', '哈哈，晚了一步！这批薪柴归白曜王城收下了！', 'normal'],
    ['里昂', '莉娜！！可恶……再快一步就好了……', 'hurt'],
  ]);
  S.mode = 'busy';
  if (won()) {
    S.over = true;
    await gameOver(true);
  }
}

async function checkBossPhase2(u) {
  const S = ctxState.S;
  const CH = ctxState.CH;
  if (!u || !u.phase2Ready || u.phase2Done || u.team !== 'e') return false;
  if (u.hp > u.mhp * 0.5) return false;
  u.phase2Done = true;
  u.hp = Math.max(Math.round(u.mhp * 0.68), u.hp + 14);
  if (!u.wps.includes('meteor')) u.wps.unshift('meteor');
  if (!u.eq.includes('might')) u.eq.push('might');
  if (!u.bossPassives.some((p) => p.id === 'eclipse_awake') && BOSS_PASSIVES.eclipse_awake) {
    u.bossPassives.push({ id: 'eclipse_awake', ...BOSS_PASSIVES.eclipse_awake });
  }
  u.ai = 'charge';
  MUS.play('boss');
  flashScr('255,90,60', 0.72);
  shake(12, 0.55);
  sfx.crit();
  fx({ k: 'pillar', x: u.x * TS + 24, y: u.y * TS + 24, c: '255,95,70', life: 1.4 });
  if (ctxState.use3D && G3.ok) G3.combatCam.spawnPillar3D(u.x + 0.5, u.y + 0.5, 0xff5a3c, 1.35);
  floatText(u, '第二阶段·蚀日觉醒!', '#ff9268', 1);
  log('★ 伊索尔德触发第二阶段「蚀日觉醒」！古焰失控并解放「蚀焰陨星」！');
  if (CH && CH.phase2Lines) {
    await say(CH.phase2Lines);
    S.mode = 'busy';
  }
  return true;
}

export async function pillageTile(e, x, y, ch) {
  const S = ctxState.S;
  if (ch === 'V') {
    setMapTile(x, y, 'R');
    S.visited[K(x, y)] = 1;
    sfx.crit();
    burst(x * TS + 24, y * TS + 24, 16, 28, '#ff7a2a', 120, 0.8, 120, 3.2);
    if (ctxState.use3D && G3.ok) G3.combatCam.spawnImpactBurst3D(x + 0.5, y + 0.5, 0xff6622, 24, true);
    floatText(e, '村庄被焚毁!', '#ff7850', 1);
    log(`⚠ ${e.name} 纵火焚毁了村庄！村庄化为焦土废墟，失去奖励。`);
    await wait(550);
  } else if (ch === 'C') {
    setMapTile(x, y, 'c');
    sfx.no();
    floatText(e, '宝箱被夺!', '#ff9a60', 1);
    log(`⚠ ${e.name} 抢先撬走了宝箱内的财宝！`);
    await wait(450);
  }
}

async function useEnemyVul(e) {
  e.vul--;
  const h = Math.min(10, e.mhp - e.hp);
  e.hp += h;
  await healFx(e, h);
  log(`${e.name} 使用伤药，回复 ${h} HP`);
  await wait(300);
}

export function bindMenuClick() {
  $('menu').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    sfx.ok();
    const f = $('menu')._opts[+b.dataset.i][1];
    $('menu').style.display = 'none';
    f();
  });
}

async function confirmTarget() {
  const S = ctxState.S;
  const u = S.sel;
  const t = S.targets[S.ti];
  $('fc').style.display = 'none';
  S.mode = 'busy';
  S.atk = null;
  S.heal = null;
  S.targets = null;
  if (t.team === u.team) await doHeal(u, t);
  else await fight(u, t, curW_cached);
  if (!S.over) finish(u);
}

async function seize() {
  const S = ctxState.S;
  const u = S.sel;
  S.mode = 'busy';
  clearSel();
  sfx.lv();
  fx({ k: 'pillar', x: u.x * TS + 24, y: u.y * TS + 24, c: '255,220,120', life: 1.4 });
  if (ctxState.use3D && G3.ok) G3.combatCam.spawnPillar3D(u.x + 0.5, u.y + 0.5, 0xffe488, 1.3);
  motes(u.x * TS + 24, u.y * TS + 30, 24, '#ffe9a0', 1.4);
  await sleep(900);
  log(`${u.name} 压制了王座`);
  S.over = true;
  await gameOver(true);
}

async function healFx(t, h) {
  const x = t.x * TS + 24;
  const y = t.y * TS + 24;
  fx({ k: 'ring', x, y: y + 16, r0: 4, r1: 30, c: '130,240,150', life: 0.6 });
  fx({ k: 'pillar', x, y: y + 16, c: '140,240,160', life: 0.7 });
  if (ctxState.use3D && G3.ok) G3.combatCam.spawnPillar3D(t.x + 0.5, t.y + 0.5, 0x86f09e, 0.7);
  motes(x, y + 16, 18, '#b8ffc0', 1.1);
  sfx.heal();
  floatText(t, '+' + h, '#8ff09a', 1);
  await tween(380, (k) => {
    const e = Math.sin(k * Math.PI);
    t.hop = e * 5;
    t.sy = 1 + 0.1 * e;
    t.sx = 1 - 0.05 * e;
  });
  t.hop = 0;
  t.sx = t.sy = 1;
}

async function useVul() {
  const u = ctxState.S.sel;
  ctxState.S.mode = 'busy';
  u.vul--;
  const h = Math.min(10, u.mhp - u.hp);
  u.hp += h;
  await tween(200, (k) => {
    u.sy = 1 - 0.08 * Math.sin(k * Math.PI);
  });
  await healFx(u, h);
  log(`${u.name} 使用伤药，回复 ${h} HP`);
  await wait(350);
  finish(u);
}

export async function doHeal(u, t) {
  const h = Math.min(WP.heal.heal + Math.floor(u.mag / 2), t.mhp - t.hp);
  const ax = u.x * TS + 24;
  const ay = u.y * TS + 24;
  if (ctxState.use3D && G3.ok) {
    G3.chars.faceUnitToward(u.id, t.x + 0.5, t.y + 0.5);
    G3.chars.playAnim(u.id, 'cast', 0.5);
    G3.combatCam.spawnProjectile3D(u.x + 0.5, u.y + 0.5, t.x + 0.5, t.y + 0.5, 'heal', 0.3);
  }
  fx({ k: 'ring', x: ax, y: ay + 16, r0: 6, r1: 24, c: '140,240,160', life: 0.5 });
  motes(ax, ay + 10, 8, '#b8ffc0', 0.6);
  await tween(260, (k) => {
    u.hop = Math.sin(k * Math.PI) * 6;
    u.sy = 1 + 0.06 * Math.sin(k * Math.PI);
  });
  u.hop = 0;
  u.sy = 1;
  fx({ k: 'proj', kind: 'heal', x0: ax, y0: ay, x1: t.x * TS + 24, y1: t.y * TS + 24, arc: 20, life: 0.3, trail: '#c8ffd0' });
  await wait(300);
  t.hp += h;
  await healFx(t, h);
  log(`${u.name} 为 ${t.name} 回复了 ${h} HP`);
  if (u.team === 'p') {
    accrueNearbySupport(u, 10, (x1, x2, res) => {
      log(`✦ ${x1.name} 与 ${x2.name} 的羁绊加深（可在营地解锁 ${res.rankName} 支援）`);
    });
  }
  await wait(250);
  if (u.team === 'p') await gainExp(u, 11);
}

function finish(u) {
  const S = ctxState.S;
  u.done = true;
  clearSel();
  S.mode = 'idle';
  showInfo(u);
  syncHud();
  if (!S.over && alive().filter((v) => v.team === 'p').every((v) => v.done)) {
    setTimeout(() => {
      if (S.mode === 'idle' && S.phase === 'player') endTurn();
    }, 350);
  }
}

export function cancel() {
  const S = ctxState.S;
  if (!S) return;
  if (S.mode === 'move') {
    clearSel();
    S.mode = 'idle';
    sfx.no();
  } else if (S.mode === 'menu') {
    const u = S.sel;
    S.hist.pop();
    u.x = S.origin.x;
    u.y = S.origin.y;
    select(u);
    S.cur = { x: u.x, y: u.y };
    sfx.no();
  } else if (S.mode === 'target' || S.mode === 'healt') {
    S.targets = null;
    S.atk = null;
    S.heal = null;
    $('fc').style.display = 'none';
    openMenu();
    sfx.no();
  } else if (S.inspect) {
    clearSel();
    sfx.no();
  }
}

export async function confirm(x, y) {
  const S = ctxState.S;
  if (!S || S.phase !== 'player' || S.over) return;
  const u = unitAt(x, y);
  if (S.mode === 'idle') {
    if (u && u.team === 'p' && !u.done) {
      select(u);
      return;
    }
    if (u && u.team === 'e') {
      S.inspect && S.inspect.u === u ? clearSel() : inspect(u);
      return;
    }
    clearSel();
    return;
  }
  if (S.mode === 'move') {
    const k = K(x, y);
    if (S.reachK.has(k)) {
      const sel = S.sel;
      snap();
      const path = pathTo(S.reach, k);
      S.mode = 'busy';
      S.path = null;
      S.reach = null;
      S.atk = null;
      S.heal = null;
      await walk(sel, path);
      openMenu();
      return;
    }
    if (u && u.team === 'p' && !u.done && u !== S.sel) {
      select(u);
      return;
    }
    if (u && u.team === 'e' && S.atk && S.atk.has(k)) {
      const sel = S.sel;
      let best = null;
      let bc = 1e9;
      for (const ek of S.reachK) {
        const ex = KX(ek);
        const ey = KY(ek);
        const d = md(ex, ey, x, y);
        if (atkW(sel).some((w) => inR(w, d))) {
          const c = S.reach.dist.get(ek) - terAt(ex, ey).avo / 10;
          if (c < bc) {
            bc = c;
            best = ek;
          }
        }
      }
      if (best != null) {
        snap();
        const path = pathTo(S.reach, best);
        S.mode = 'busy';
        S.path = null;
        S.reach = null;
        S.atk = null;
        await walk(sel, path);
        startTarget('atk');
        S.ti = Math.max(0, S.targets.indexOf(u));
        S.cur = { x, y };
        showForecastUI(curW);
        return;
      }
    }
    cancel();
    return;
  }
  if (S.mode === 'target' || S.mode === 'healt') {
    const i = S.targets.findIndex((t) => t.x === x && t.y === y);
    if (i < 0) {
      cancel();
      return;
    }
    if (i !== S.ti) {
      S.ti = i;
      S.wi = 0;
      showForecastUI(curW);
      sfx.sel();
      return;
    }
    curW_cached = S.mode === 'target' ? curW() : null;
    sfx.ok();
    await confirmTarget();
  }
}

/* Signature Moves (奥义) */
function ghost(a, ax, ay) {
  const c = sprite(a, false);
  fx({ k: 'ghost', img: c, x: ax + (a.ox || 0), y: ay + 22 + (a.oy || 0), z: a.hop || 0, sz: c._sz || TS, life: 0.32 });
}

const SIGFX = {
  async falcon(a, d, o) {
    await tween(110, (k) => {
      a.ox = o.ux * 30 * k;
      a.oy = o.uy * 30 * k;
      ghost(a, o.ax, o.ay);
    });
    for (let i = 0; i < 3; i++) {
      fx({ k: 'slash', x: o.tx, y: o.ty, ang: o.ang + [-0.6, 0.7, 0][i], c: '255,236,170', life: 0.32, r: 20 + i * 5 });
      if (ctxState.use3D && G3.ok) G3.combatCam.spawnSlash3D(d.x + 0.5, d.y + 0.5, 0xffecaa, 1.2 + i * 0.15);
      burst(o.tx, o.ty, 26, 8, '#ffffff', 90, 0.6, -30, 2.2);
      beep(1300 - i * 200, 0.07, 'square', 0.03, -600);
      shake(3, 0.12);
      await tween(60, (k) => {
        a.ox = o.ux * (30 + (i % 2 ? 6 : -4) * Math.sin(k * Math.PI));
        a.hop = Math.sin(k * Math.PI) * 4;
      });
      await wait(50);
    }
    fx({ k: 'ring', x: o.tx, y: o.ty + 16, r0: 8, r1: 46, c: '255,220,120', life: 0.5 });
    motes(o.tx, o.ty, 16, '#fff4d0', 0.8);
  },
  async smash(a, d, o) {
    beep(220, 0.3, 'sawtooth', 0.04, 300);
    await tween(280, (k) => {
      a.hop = Math.sin((k * Math.PI) / 2) * 48;
      a.ox = o.ux * 26 * k;
      a.oy = o.uy * 26 * k;
      a.sy = 1 + 0.1 * k;
    });
    await tween(90, (k) => {
      a.hop = 48 * (1 - k * k);
      a.sy = 1.15 - 0.25 * k;
      a.sx = 1 + 0.15 * k;
    });
    a.hop = 0;
    if (ctxState.use3D && G3.ok) G3.combatCam.spawnImpactBurst3D(d.x + 0.5, d.y + 0.5, 0xffaa50, 26, true);
    fx({ k: 'ring', x: o.tx, y: o.ty + 18, r0: 6, r1: 54, c: '255,160,80', life: 0.55, w: 7 });
    burst(o.tx, o.ty + 14, 4, 34, '#8a6a4a', 150, 0.7, 320, 3.2);
    beep(70, 0.45, 'sawtooth', 0.09, -30);
  },
  async charge(a, d, o) {
    await tween(140, (k) => {
      a.ox = -o.ux * 10 * k;
      a.oy = -o.uy * 10 * k;
    });
    beep(500, 0.25, 'sawtooth', 0.03, 700);
    await tween(150, (k) => {
      a.ox = o.ux * (-10 + 42 * k);
      a.oy = o.uy * (-10 + 42 * k);
      ghost(a, o.ax, o.ay);
    });
    for (let i = 0; i < 2; i++) {
      fx({ k: 'thrust', x: o.tx, y: o.ty, ang: o.ang, c: '170,220,255', life: 0.3, r: 34 });
      if (ctxState.use3D && G3.ok) G3.combatCam.spawnSlash3D(d.x + 0.5, d.y + 0.5, 0xaadcff, 1.15);
      burst(o.tx, o.ty, 22, 10, '#d0ecff', 130, 0.4, 150, 2.4);
      await wait(90);
    }
  },
  async dive(a, d, o) {
    beep(700, 0.3, 'sine', 0.03, 600);
    await tween(260, (k) => {
      a.hop = Math.sin((k * Math.PI) / 2) * 64;
      a.ox = -o.ux * 10 * k;
      a.oy = -o.uy * 10 * k;
    });
    await tween(110, (k) => {
      a.hop = 64 * (1 - k);
      a.ox = o.ux * (-10 + 40 * k);
      a.oy = o.uy * (-10 + 40 * k);
    });
    a.hop = 0;
    if (ctxState.use3D && G3.ok) G3.combatCam.spawnImpactBurst3D(d.x + 0.5, d.y + 0.5, 0xdcf0ff, 22, true);
    fx({ k: 'ring', x: o.tx, y: o.ty + 16, r0: 6, r1: 44, c: '220,240,255', life: 0.5 });
    burst(o.tx, o.ty, 22, 12, '#e8f6ff', 120, 0.4, 150, 2.4);
  },
  async rain(a, d, o) {
    await tween(180, (k) => {
      a.ox = -o.ux * 6 * k;
      a.oy = -o.uy * 6 * k;
    });
    for (let i = 0; i < 6; i++) {
      fx({
        k: 'proj',
        kind: 'arrow',
        x0: o.tx - 70 + i * 12,
        y0: o.ty - 40,
        x1: o.tx + (i - 2.5) * 7,
        y1: o.ty + (i % 2 ? 6 : -4),
        z0: 240,
        z1: 14,
        life: 0.3,
        delay: i * 0.06,
        trail: '#fff6c0',
      });
    }
    if (ctxState.use3D && G3.ok) G3.combatCam.spawnProjectile3D(a.x + 0.5, a.y + 0.5, d.x + 0.5, d.y + 0.5, 'arrow', 0.35);
    beep(900, 0.3, 'triangle', 0.03, -600);
    await wait(520);
    burst(o.tx, o.ty, 16, 20, '#f0f4c0', 120, 0.45, 200, 2.4);
  },
  async meteor(a, d, o) {
    fx({ k: 'ring', x: o.ax, y: o.ay + 16, r0: 6, r1: 32, c: '255,120,40', life: 0.6 });
    await tween(260, (k) => {
      a.hop = Math.sin(k * Math.PI) * 9;
    });
    a.hop = 0;
    if (ctxState.use3D && G3.ok) G3.combatCam.spawnProjectile3D(a.x + 0.5, a.y + 0.5, d.x + 0.5, d.y + 0.5, 'fire', 0.45);
    fx({ k: 'proj', kind: 'fire', sc: 2.2, x0: o.tx - 130, y0: o.ty - 50, x1: o.tx, y1: o.ty, z0: 300, z1: 14, life: 0.45, trail: '#ff7a2a' });
    beep(300, 0.5, 'sawtooth', 0.05, -200);
    await wait(460);
    if (ctxState.use3D && G3.ok) G3.combatCam.spawnImpactBurst3D(d.x + 0.5, d.y + 0.5, 0xff7b28, 32, true);
    burst(o.tx, o.ty, 20, 46, '#ff8a2a', 170, 0.8, 60, 3.8);
    flashScr('255,170,90', 0.45);
    beep(60, 0.6, 'sawtooth', 0.1, -20);
  },
  async judge(a, d, o) {
    await tween(280, (k) => {
      a.hop = Math.sin(k * Math.PI) * 8;
    });
    a.hop = 0;
    if (ctxState.use3D && G3.ok) G3.combatCam.spawnPillar3D(d.x + 0.5, d.y + 0.5, 0xfff0a0, 0.85);
    [
      [-18, -8],
      [18, -6],
      [0, 12],
    ].forEach(([dx, dy], i) => fx({ k: 'pillar', x: o.tx + dx, y: o.ty + 16 + dy, c: '255,236,160', life: 0.5, delay: i * 0.12 }));
    [523, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.2, 'sine', 0.04), i * 120));
    await wait(420);
    burst(o.tx, o.ty, 22, 26, '#fff0b0', 120, 0.6, -20, 2.6);
    flashScr('255,250,220', 0.4);
  },
};

const W_HEX = {
  sword: 0x96c8ff,
  lance: 0x8ce6be,
  axe: 0xffaa5a,
  bow: 0xe6f0aa,
  anima: 0xff8c3c,
  light: 0xffe68c,
  staff: 0x8cf0a0,
};

async function strike(a, d, f, st) {
  const w = f.w;
  const dist = md(a.x, a.y, d.x, d.y);
  const L = Math.hypot(d.x - a.x, d.y - a.y) || 1;
  const ux = (d.x - a.x) / L;
  const uy = (d.y - a.y) / L;
  const ang = Math.atan2(uy * 0.6, ux);
  const ax = a.x * TS + 24;
  const ay = a.y * TS + 24;
  const tx = d.x * TS + 24;
  const ty = d.y * TS + 24;
  const col = (a.prom ? '255,230,150' : WC[w.t]) || '255,255,255';
  const hexCol = a.prom ? 0xffe696 : W_HEX[w.t] || 0xffffff;

  const hit = (Math.random() * 100 + Math.random() * 100) / 2 < f.hit;
  const cr = hit && Math.random() * 100 < f.crit;
  const sg = hit && sigOf(a, w);
  const sig = sg && (cr || Math.random() * 100 < clamp(10 + Math.floor(a.dex / 2), 0, 40));

  if (sig) await critCut(a, (cr ? '必杀·' : '奥义·') + sg.n);
  else if (cr) await critCut(a);

  if (a.prom && IMG['pa_' + artOf(a)]) a.pose = 1;
  const magic = !!w.mag;
  const ranged = !magic && (dist > 1 || w.t === 'bow');
  const in3D = ctxState.use3D && G3.ok;

  if (in3D) {
    G3.chars.faceUnitToward(a.id, d.x + 0.5, d.y + 0.5);
    G3.chars.faceUnitToward(d.id, a.x + 0.5, a.y + 0.5);
    G3.chars.playAnim(a.id, magic ? 'cast' : 'attack', 0.62 * ctxState.AF);
  }

  // Wind-up & delivery
  if (sig) {
    await SIGFX[sg.k](a, d, { ax, ay, tx, ty, ux, uy, ang, cr });
  } else if (magic) {
    fx({ k: 'ring', x: ax, y: ay + 16, r0: 6, r1: 26, c: col, life: 0.5 });
    motes(ax, ay + 18, 10, `rgb(${col})`, 0.6);
    await tween(240, (k) => {
      a.hop = Math.sin(k * Math.PI) * 7;
      a.sy = 1 + 0.08 * Math.sin(k * Math.PI);
    });
    a.hop = 0;
    a.sy = 1;
    if (w.n === '雷霆') {
      flashScr('255,240,180', 0.35);
      beep(1400, 0.08, 'square', 0.03, -900);
      await wait(80);
      fx({ k: 'bolt', x: tx + (hit ? 0 : 16), y: ty + (hit ? 0 : 10), life: 0.38, seed: Math.random() * 9 });
      if (in3D) G3.combatCam.spawnPillar3D(d.x + 0.5, d.y + 0.5, 0xfff08a, 0.38);
    } else if (w.t === 'light') {
      fx({ k: 'pillar', x: tx + (hit ? 0 : 16), y: ty + 16, c: '255,230,150', life: 0.6 });
      if (in3D) G3.combatCam.spawnPillar3D(d.x + 0.5, d.y + 0.5, 0xffe896, 0.6);
      await wait(160);
    } else {
      const tr = w.t === 'anima' ? '#ff8a3a' : '#ffe9a0';
      fx({ k: 'proj', kind: 'fire', x0: ax, y0: ay, x1: tx + (hit ? 0 : 22), y1: ty + (hit ? 0 : 10), arc: 10, life: 0.3, trail: tr });
      if (in3D) G3.combatCam.spawnProjectile3D(a.x + 0.5, a.y + 0.5, d.x + 0.5, d.y + 0.5, 'fire', 0.3);
      beep(500, 0.25, 'sawtooth', 0.03, -300);
      await wait(300);
    }
  } else if (ranged) {
    await tween(160, (k) => {
      a.ox = -ux * 5 * k;
      a.oy = -uy * 5 * k;
    });
    const kind = w.t === 'bow' ? 'arrow' : 'spin';
    beep(kind === 'arrow' ? 900 : 400, 0.12, 'triangle', 0.03, -500);
    fx({
      k: 'proj',
      kind,
      x0: ax,
      y0: ay,
      x1: tx + (hit ? 0 : 26 * -uy + ux * 20),
      y1: ty + (hit ? 0 : 26 * ux + uy * 20),
      arc: kind === 'arrow' ? 10 * dist : 28,
      life: kind === 'arrow' ? 0.24 : 0.34,
    });
    if (in3D) G3.combatCam.spawnProjectile3D(a.x + 0.5, a.y + 0.5, d.x + 0.5, d.y + 0.5, kind, kind === 'arrow' ? 0.24 : 0.34);
    tween(160, (k) => {
      a.ox = -ux * 5 * (1 - k);
      a.oy = -uy * 5 * (1 - k);
    });
    await wait(kind === 'arrow' ? 240 : 340);
  } else {
    await tween(150, (k) => {
      a.ox = -ux * 7 * eo(k);
      a.oy = -uy * 7 * eo(k);
    });
    await tween(85, (k) => {
      a.ox = -ux * 7 + ux * 31 * k;
      a.oy = -uy * 7 + uy * 31 * k;
    });
  }

  // Impact
  if (!hit) {
    const px = -uy;
    const py = ux;
    sfx.miss();
    floatText(d, 'MISS', '#d8e4f0');
    if (in3D) G3.chars.playAnim(d.id, 'dodge', 0.35 * ctxState.AF);
    await tween(150, (k) => {
      d.ox = px * 12 * eo(k);
      d.oy = py * 12 * eo(k);
      d.hop = Math.sin(k * Math.PI) * 5;
    });
    st.log.push(`${a.name.split(' ').pop()} 未命中`);
    tween(200, (k) => {
      d.ox = px * 12 * (1 - k);
      d.oy = py * 12 * (1 - k);
    }).then(() => {
      d.ox = d.oy = 0;
      d.hop = 0;
    });
  } else {
    const dm = Math.round(f.dmg * (cr ? 3 : sig ? 1.5 : 1));
    d.hp = Math.max(0, d.hp - dm);
    st.hits[a.id] = 1;
    floatText(
      d,
      cr ? `必杀! ${dm}` : sig ? `${sg.n}! ${dm}` : dm ? String(dm) : '无伤害',
      cr || sig ? '#ffd34a' : dm ? '#fff' : '#b8c4d0',
      cr || sig || dm >= 10
    );

    if (in3D) {
      G3.chars.triggerHitStop(cr ? 0.11 : 0.08); // 80ms crisp hit-stop freeze frame!
      G3.chars.playAnim(d.id, dm === 0 ? 'guard' : 'hit', 0.42 * ctxState.AF);
      const strikeYaw = Math.atan2(d.x - a.x, d.y - a.y);
      if (dm && !magic && !ranged) {
        if (w.t === 'lance') {
          G3.combatCam.spawnLanceSpiral3D(a.x + 0.5, a.y + 0.5, d.x + 0.5, d.y + 0.5, hexCol);
        } else {
          G3.combatCam.spawnSlash3D(d.x + 0.5, d.y + 0.5, hexCol, cr ? 1.55 : w.t === 'axe' ? 1.35 : 1.18, strikeYaw);
          if (cr || w.t === 'sword') {
            G3.combatCam.spawnSlash3D(d.x + 0.5, d.y + 0.5, 0xffffff, cr ? 1.35 : 0.96, strikeYaw + 0.35);
          }
        }
      }
      if (dm) {
        G3.combatCam.spawnImpactBurst3D(
          d.x + 0.5,
          d.y + 0.5,
          cr ? 0xffd34a : hexCol,
          cr ? 30 : w.t === 'axe' ? 26 : 18,
          cr || w.t === 'axe'
        );
      }
    }

    if (!dm) {
      beep(1600, 0.08, 'square', 0.03, -200);
      burst(tx, ty, 22, 6, '#e8eef4', 50, 0.3, 0, 2);
    } else {
      cr ? sfx.crit() : sfx.hit();
    }
    if (dm && sig) {
      shake(cr ? 11 : 7, 0.45);
      flashScr('255,248,220', cr ? 0.6 : 0.3);
    } else if (dm) {
      if (!magic && !ranged) {
        if (w.t === 'lance') fx({ k: 'thrust', x: tx, y: ty, ang, c: col, life: 0.28, r: 28 });
        else fx({ k: 'slash', x: tx, y: ty, ang: ang + (w.t === 'axe' ? 0.4 : -0.2), c: col, life: 0.3, r: w.t === 'axe' ? 22 : 18 });
      }
      if (w.t === 'anima' && w.n !== '雷霆') {
        burst(tx, ty, 22, cr ? 36 : 24, '#ff8a2a', 120, 0.6, 40, 3.6);
        fx({ k: 'ring', x: tx, y: ty + 16, r0: 6, r1: 40, c: '255,140,60', life: 0.5 });
      } else {
        burst(tx, ty, 22, cr ? 30 : 16, `rgb(${col})`, cr ? 170 : 120, 0.45, 220, cr ? 3.2 : 2.6);
      }
      shake(cr ? 9 : dm >= 10 ? 4 : 2.5, cr ? 0.4 : 0.22);
      if (cr) flashScr('255,250,230', 0.55);
    }

    // Hit-stop freeze frame
    await wait(cr ? 150 : 75);
    const kb = dm ? (cr ? 14 : 7) : 3;
    await tween(cr ? 320 : 220, (k) => {
      const e = Math.sin(k * Math.PI);
      d.ox = ux * kb * e + (k < 0.5 ? (Math.random() - 0.5) * 4 : 0);
      d.oy = uy * kb * e;
      d.flash = 1 - k;
    });
    d.ox = d.oy = 0;
    d.flash = 0;
    st.log.push(`${a.name.split(' ').pop()}${sig ? `「${sg.n}」` : ''}${cr ? ' 必杀' : ''}造成 ${dm} 伤害`);
    if (hasSkill(a, 'drain') && dm && a.hp < a.mhp) {
      const h = Math.min(a.mhp - a.hp, Math.ceil(dm / 2));
      a.hp += h;
      fx({ k: 'proj', kind: 'heal', x0: tx, y0: ty, x1: ax, y1: ay, arc: 16, life: 0.3, trail: '#e0a0ff' });
      await wait(300);
      floatText(a, '吸星 +' + h, '#e0b0ff');
      st.log.push(`吸取 ${h} HP`);
    }
  }

  // Recover
  const ox = a.ox || 0;
  const oy = a.oy || 0;
  const oh = a.hop || 0;
  if (ox || oy || oh) {
    await tween(170, (k) => {
      const e = 1 - eo(k);
      a.ox = ox * e;
      a.oy = oy * e;
      a.hop = oh * e;
    });
  }
  a.ox = a.oy = 0;
  a.hop = 0;
  a.pose = 0;
  await wait(240);
}

export async function fight(a, d, aw) {
  const S = ctxState.S;
  const CH = ctxState.CH;
  // Squad linked-defense: attacking any squad member activates their whole groupId
  if (d.team === 'e' && d.groupId) activateGroup(d, log);
  if (a.team === 'e' && a.groupId) activateGroup(a, log);

  // Check character-specific versusTalk (宿敌交战专属台词)
  let didVersus = false;
  if (CH.versusTalk && CH.versusTalk.length) {
    const aShort = a.name.split(' ').pop();
    const dShort = d.name.split(' ').pop();
    for (let i = 0; i < CH.versusTalk.length; i++) {
      if (S.vTalkDone && S.vTalkDone[i]) continue;
      const vt = CH.versusTalk[i];
      if (
        (vt.pair[0] === aShort && vt.pair[1] === dShort) ||
        (vt.pair[1] === aShort && vt.pair[0] === dShort)
      ) {
        S.vTalkDone[i] = 1;
        didVersus = true;
        const bo = a.boss ? a : d.boss ? d : null;
        if (bo) {
          S.bossTalk = true;
          S.bossBgm = true;
          MUS.play('boss');
        }
        await say(vt.lines);
        S.mode = 'busy';
        break;
      }
    }
  }

  const bo = a.boss ? a : d.boss ? d : null;
  if (!didVersus && bo && !S.bossTalk) {
    S.bossTalk = true;
    S.bossBgm = true;
    MUS.play('boss');
    await say(CH.bossTalk.map((t) => [bo, t, 'angry']));
    S.mode = 'busy';
  }
  const dist = md(a.x, a.y, d.x, d.y);
  const dw = atkW(d).find((w) => inR(w, dist)) || null;
  const fa = calc(a, aw, d, dw, d.x, d.y);
  const fd = dw ? calc(d, dw, a, aw, a.x, a.y) : null;
  const seq = [[a, d, fa]];
  if (fd) seq.push([d, a, fd]);
  if (fa.x2) seq.push([a, d, fa]);
  else if (fd && fd.x2) seq.push([d, a, fd]);

  // Use Independent Open 3D Duel Arena in 3D standard animation mode (skip for stationary Memory Crystals!)
  const useArena = ctxState.use3D && G3.ok && ctxState.AF >= 0.8 && !a.isCrystal && !d.isCrystal;
  const arena = useArena ? getDuelArena3D() : null;
  const allyUnit = a.team === 'p' ? a : d;
  const enemyUnit = a.team === 'p' ? d : a;

  if (arena) {
    const tileCh = ctxState.MAP[d.y] ? ctxState.MAP[d.y][d.x] : '.';
    await arena.open(allyUnit, enemyUnit, (ctxState.CH && ctxState.CH.theme) || 'grass', tileCh);
    cbSet(a, d, fa, fd);
    await wait(320);

    const st = { hits: {}, log: [] };
    for (const [x, y, f] of seq) {
      if (x.hp <= 0 || y.hp <= 0) break;
      const w = f.w;
      const hexCol = x.prom ? 0xffe696 : W_HEX[w.t] || 0xffffff;
      const hit = (Math.random() * 100 + Math.random() * 100) / 2 < f.hit;
      const cr = hit && Math.random() * 100 < f.crit;
      const sg = hit && sigOf(x, w);
      const sig = sg && (cr || Math.random() * 100 < clamp(10 + Math.floor(x.dex / 2), 0, 40));

      if (!arena.skipped) {
        if (sig) await critCut(x, (cr ? '必杀·' : '奥义·') + sg.n);
        else if (cr) await critCut(x);
      }

      const dm = hit ? Math.round(f.dmg * (cr ? 3 : sig ? 1.5 : 1)) : 0;
      await arena.playStrike({
        attackerId: x.id,
        weapon: w,
        hit,
        crit: cr,
        sigName: sig ? sg.n : null,
        dmg: dm,
        hexCol,
        showCrest: !!(cr || sig || hasSkill(x, 'drain') || x.lord || x.boss),
        onImpact: () => {
          if (!hit) {
            st.log.push(`${x.name.split(' ').pop()} 未命中`);
          } else {
            y.hp = Math.max(0, y.hp - dm);
            st.hits[x.id] = 1;
            st.log.push(`${x.name.split(' ').pop()}${sig ? `「${sg.n}」` : ''}${cr ? ' 必杀' : ''}造成 ${dm} 伤害`);
            if (hasSkill(x, 'drain') && dm && x.hp < x.mhp) {
              const h = Math.min(x.mhp - x.hp, Math.ceil(dm / 2));
              x.hp += h;
              arena.spawnHealNumeral(x.id, h);
              st.log.push(`吸取 ${h} HP`);
            }
          }
          cbSet(a, d, fa, fd);
        },
      });
      if (y.hp <= 0) await arena.playDeath(y.id);
    }

    log(`${a.name} → ${d.name}：${st.log.join('，')}`);
    await wait(320);
    $('cb').style.display = 'none';
    await arena.close();

    const p = a.team === 'p' ? a : d;
    const e = a.team === 'p' ? d : a;
    for (const u of [a, d]) {
      if (u.phase2Ready && !u.phase2Done && u.hp <= u.mhp * 0.5) {
        if (u.hp <= 0) u.hp = 1;
        await checkBossPhase2(u);
      }
    }
    for (const u of [a, d]) if (u.hp <= 0) await die(u);
    if (S.over) return;
    if (p.hp > 0) {
      accrueNearbySupport(p, 8, (x1, x2, res) => {
        floatText(x1, `羁绊 ${res.rankName} 可解锁!`, '#9fd0ff');
        log(`✦ ${x1.name} 与 ${x2.name} 的羁绊加深（可在营地解锁 ${res.rankName} 支援）`);
      });
      const ld = e.lv - p.lv;
      let xp = 1;
      if (e.hp <= 0) xp = Math.round(Math.max(1, (31 + ld) / 3) + 20 + ld * 3 + (e.boss ? 40 : 0));
      else if (st.hits[p.id]) xp = Math.round(Math.max(1, (31 + ld) / 3));
      await gainExp(p, clamp(xp, 1, 100));
    }
    return;
  }

  // === FAST MODE (Readable 3-Beat On-Map Fire Emblem Combat — ZERO scene switch!) ===
  const isFast3D = ctxState.use3D && G3.ok && ctxState.AF < 0.8;
  if (isFast3D) {
    if ($('info')) $('info').classList.remove('show');
    a._dispHp = a.hp;
    d._dispHp = d.hp;
    G3.chars.faceUnitToward(a.id, d.x + 0.5, d.y + 0.5);
    G3.chars.faceUnitToward(d.id, a.x + 0.5, a.y + 0.5);
    focusCameraOn3D((a.x + d.x) * 0.5 + 0.5, (a.y + d.y) * 0.5 + 0.5);
    cbSet(a, d, fa, fd);
    // Intro prep (~180ms): units turn to face each other and combat banner settles in
    await sleep(180);

    const st = { hits: {}, log: [] };
    for (let si = 0; si < seq.length; si++) {
      const [x, y, f] = seq[si];
      if (x.hp <= 0 || y.hp <= 0) break;
      const w = f.w;
      const hexCol = x.prom ? 0xffe696 : W_HEX[w.t] || 0xffffff;
      const hit = (Math.random() * 100 + Math.random() * 100) / 2 < f.hit;
      const cr = hit && Math.random() * 100 < f.crit;
      const sg = hit && sigOf(x, w);
      const sig = sg && (cr || Math.random() * 100 < clamp(10 + Math.floor(x.dex / 2), 0, 40));
      const dm = hit ? Math.round(f.dmg * (cr ? 3 : sig ? 1.5 : 1)) : 0;

      const L = Math.hypot(y.x - x.x, y.y - x.y) || 1;
      const ux = (y.x - x.x) / L;
      const uy = (y.y - x.y) / L;
      const magic = !!w.mag;
      const ranged = !magic && (md(x.x, x.y, y.x, y.y) > 1 || w.t === 'bow');

      G3.chars.faceUnitToward(x.id, y.x + 0.5, y.y + 0.5);
      G3.chars.faceUnitToward(y.id, x.x + 0.5, x.y + 0.5);

      // Beat 1: Wind-up & forward lunge / projectile / spell (~240ms)
      G3.chars.playAnim(x.id, magic ? 'cast' : cr || sig ? 'attack_crit' : 'attack', 0.68);
      if (!magic && !ranged) {
        await tweenReal(240, (k) => {
          const e = 1 - Math.pow(1 - k, 2.2);
          x.ox = ux * 22 * e;
          x.oy = uy * 22 * e;
        });
        if (w.t === 'lance') {
          G3.combatCam.spawnLanceSpiral3D(x.x + 0.5, x.y + 0.5, y.x + 0.5, y.y + 0.5, hexCol);
        } else {
          G3.combatCam.spawnSlash3D(y.x + 0.5, y.y + 0.5, hexCol, cr ? 1.55 : 1.22, Math.atan2(uy, ux));
        }
      } else if (magic) {
        await sleep(75);
        G3.combatCam.spawnPillar3D(y.x + 0.5, y.y + 0.5, hexCol, 0.56);
        await sleep(165);
      } else {
        await sleep(60);
        G3.combatCam.spawnProjectile3D(x.x + 0.5, x.y + 0.5, y.x + 0.5, y.y + 0.5, w.t === 'bow' ? 'arrow' : 'spin', 0.18);
        await sleep(180);
      }

      // Beat 2: Impact 90ms Hit-Stop + readable damage numeral + 320ms smooth HP bar & foot-ring drain (~420ms)
      if (!hit) {
        sfx.miss();
        G3.chars.playAnim(y.id, 'dodge', 0.42);
        floatText(y, 'MISS', '#e6f0ff', 1);
        st.log.push(`${x.name.split(' ').pop()} 未命中`);
        await sleep(420);
      } else {
        const yHpBefore = y.hp;
        const xHpBefore = x.hp;
        y.hp = Math.max(0, y.hp - dm);
        st.hits[x.id] = 1;
        cr ? sfx.crit() : dm ? sfx.hit() : beep(1500, 0.08, 'square', 0.03);
        G3.chars.playAnim(y.id, dm ? 'hit' : 'guard', 0.48);
        if (dm) {
          G3.combatCam.spawnImpactBurst3D(y.x + 0.5, y.y + 0.5, cr ? 0xffd34a : hexCol, cr ? 26 : 16, cr);
          G3.chars.triggerHitStop(0.09);
          shake(cr ? 6 : 3, cr ? 0.18 : 0.12);
        }
        floatText(y, cr ? `${dm}!` : `${dm}`, cr ? '#ffe26a' : dm ? '#ffffff' : '#c0c8d4', 1);
        st.log.push(`${x.name.split(' ').pop()}${sig ? `「${sg.n}」` : ''}${cr ? ' 必杀' : ''}造成 ${dm} 伤害`);
        let healAmt = 0;
        if (hasSkill(x, 'drain') && dm && x.hp < x.mhp) {
          healAmt = Math.min(x.mhp - x.hp, Math.ceil(dm / 2));
          x.hp += healAmt;
          floatText(x, `+${healAmt}`, '#72ff94', 1);
          st.log.push(`吸取 ${healAmt} HP`);
        }
        await sleep(95);
        const yHpTarget = y.hp;
        const xHpTarget = x.hp;
        await tweenReal(320, (k) => {
          const e = 1 - Math.pow(1 - k, 2);
          y._dispHp = yHpBefore + (yHpTarget - yHpBefore) * e;
          if (healAmt > 0) x._dispHp = xHpBefore + (xHpTarget - xHpBefore) * e;
          cbUpdateHp([a, d]);
        });
        y._dispHp = yHpTarget;
        if (healAmt > 0) x._dispHp = xHpTarget;
        cbUpdateHp([a, d]);
      }

      // Beat 3: Return glide & breathing pause before counter/follow-up (~240ms)
      const hasMore = si < seq.length - 1 && a.hp > 0 && d.hp > 0;
      if (!magic && !ranged) {
        await tweenReal(150, (k) => {
          const e = 1 - k * k;
          x.ox = ux * 22 * e;
          x.oy = uy * 22 * e;
        });
        x.ox = x.oy = 0;
        if (hasMore) await sleep(90);
      } else if (hasMore) {
        await sleep(220);
      }
    }

    log(`${a.name} → ${d.name}：${st.log.join('，')}`);

    // Outro settle (~360ms): keep banner visible during defeat fall/dissolve and final HP readout
    for (const u of [a, d]) {
      if (u.phase2Ready && !u.phase2Done && u.hp <= u.mhp * 0.5) {
        if (u.hp <= 0) u.hp = 1;
      }
    }
    const defeated = [a, d].filter((u) => u.hp <= 0);
    const hasDefeatDialogue = defeated.some((u) => u.team === 'p' || u.boss || u.lord || u.isCrystal);
    if (defeated.length && !hasDefeatDialogue) {
      for (const u of defeated) await die(u);
      await sleep(350);
      $('cb').style.display = 'none';
      delete a._dispHp;
      delete d._dispHp;
    } else {
      await sleep(360);
      $('cb').style.display = 'none';
      delete a._dispHp;
      delete d._dispHp;
      for (const u of [a, d]) {
        if (u.phase2Ready && !u.phase2Done && u.hp <= u.mhp * 0.5) {
          await checkBossPhase2(u);
        }
      }
      for (const u of defeated) await die(u);
    }

    if (S.over) return;
    const p = a.team === 'p' ? a : d;
    const e = a.team === 'p' ? d : a;
    if (p.hp > 0) {
      accrueNearbySupport(p, 8, (x1, x2, res) => {
        floatText(x1, `羁绊 ${res.rankName} 可解锁!`, '#9fd0ff');
        log(`✦ ${x1.name} 与 ${x2.name} 的羁绊加深（可在营地解锁 ${res.rankName} 支援）`);
      });
      const ld = e.lv - p.lv;
      let xp = 1;
      if (e.hp <= 0) xp = Math.round(Math.max(1, (31 + ld) / 3) + 20 + ld * 3 + (e.boss ? 40 : 0));
      else if (st.hits[p.id]) xp = Math.round(Math.max(1, (31 + ld) / 3));
      await gainExp(p, clamp(xp, 1, 100));
    }
    return;
  }

  // Fallback 2D combat on tactical map
  const cam = ctxState.use3D && G3.ok;
  if (cam) {
    G3.chars.faceUnitToward(a.id, d.x + 0.5, d.y + 0.5);
    G3.chars.faceUnitToward(d.id, a.x + 0.5, a.y + 0.5);
    G3.combatCam.enterDuel(a, d);
  }
  cbSet(a, d, fa, fd);
  await wait(cam ? 460 : 250);

  const st = { hits: {}, log: [] };
  for (const [x, y, f] of seq) {
    if (x.hp <= 0 || y.hp <= 0) break;
    await strike(x, y, f, st);
    cbSet(a, d, fa, fd);
  }
  log(`${a.name} → ${d.name}：${st.log.join('，')}`);
  await wait(320);
  $('cb').style.display = 'none';
  if (cam && G3.ok) {
    G3.combatCam.exitDuel();
  }

  const p = a.team === 'p' ? a : d;
  const e = a.team === 'p' ? d : a;
  for (const u of [a, d]) {
    if (u.phase2Ready && !u.phase2Done && u.hp <= u.mhp * 0.5) {
      if (u.hp <= 0) u.hp = 1;
      await checkBossPhase2(u);
    }
  }
  for (const u of [a, d]) if (u.hp <= 0) await die(u);
  if (S.over) return;
  if (p.hp > 0) {
    accrueNearbySupport(p, 8, (x1, x2, res) => {
      floatText(x1, `羁绊 ${res.rankName} 可解锁!`, '#9fd0ff');
      log(`✦ ${x1.name} 与 ${x2.name} 的羁绊加深（可在营地解锁 ${res.rankName} 支援）`);
    });
    const ld = e.lv - p.lv;
    let xp = 1;
    if (e.hp <= 0) xp = Math.round(Math.max(1, (31 + ld) / 3) + 20 + ld * 3 + (e.boss ? 40 : 0));
    else if (st.hits[p.id]) xp = Math.round(Math.max(1, (31 + ld) / 3));
    await gainExp(p, clamp(xp, 1, 100));
  }
}

export async function die(u) {
  const S = ctxState.S;
  if (u.team === 'p') {
    await say([[u, u.quote || '……', 'hurt']]);
    S.mode = 'busy';
  }
  const dx = u.x * TS + 24;
  const dy = u.y * TS + 24;
  if (ctxState.use3D && G3.ok) G3.chars.playAnim(u.id, 'die', 0.6);
  await tween(260, (k) => {
    u.flash = Math.abs(Math.sin(k * Math.PI * 3));
    u.ox = (Math.random() - 0.5) * 4 * (1 - k);
  });
  u.ox = 0;
  if (u.team === 'e') {
    burst(dx, dy, 20, 26, '#5a5050', 70, 0.9, -30, 3.5);
    burst(dx, dy, 20, 12, '#ffb070', 90, 0.6, -20, 2);
    beep(90, 0.4, 'sawtooth', 0.06, -50);
  } else {
    motes(dx, dy + 10, 22, '#9fd0ff', 1.1);
    beep(500, 0.5, 'sine', 0.04, -300);
  }
  await tween(480, (k) => {
    u.fade = 1 - k;
    u.flash = (1 - k) * 0.6;
  });
  delete u.fade;
  u.flash = 0;
  if (u.team === 'p') {
    if (ctxState.MODE === 'classic' && !u.lord) {
      markFallen(u.name);
      log(`✝ ${u.name} 战死了（经典模式：永久退场）`);
    } else {
      log(`${u.name} 负伤撤退了（轻松模式：下章归队）`);
    }
  } else {
    log(`${u.name} 被击败`);
    S.gain = (S.gain || 0) + (u.boss ? 120 : 20);
  }
  if (u.lord) {
    S.over = true;
    await gameOver(false);
    return;
  }
  if (u.isCrystal) {
    S.crystalsBroken = (S.crystalsBroken || 0) + 1;
    flashScr('170,225,255', 0.65);
    shake(7, 0.35);
    sfx.lv();
    log(`★ 击碎「${u.name}」（${S.crystalsBroken} / 4）！伊索尔德的蚀魂结界进一步削弱！`);
    const memLines = ctxState.CH && ctxState.CH.crystalMemories && ctxState.CH.crystalMemories[u.crystalIdx];
    if (memLines) {
      await say(memLines);
      S.mode = 'busy';
    }
    if (S.crystalsBroken >= 4) {
      setFlag('shatteredAllCrystals', true);
      const boss = alive().find((v) => v.team === 'e' && v.boss);
      if (boss && boss.bossPassives) {
        boss.bossPassives = boss.bossPassives.filter((p) => p.id !== 'soul_ward');
      }
      log('✦ 全部 4 座记忆水晶已击碎！伊索尔德的「蚀魂结界」彻底崩解！');
    }
    syncHud();
    return;
  }
  if (u.ai === 'escape' && !S.convoyEscaped) {
    setFlag('savedLina', true);
    sfx.lv();
    floatText(u, '救出莉娜!', '#ffe488', 1);
    log('★ 及时击破囚车押运队长，成功救出里昂的妹妹莉娜！（关键旗标已点亮）');
  }
  if (u.boss && u.team === 'e') {
    S.bossKilled = true;
    await say([[u, ctxState.CH.bossDie, 'hurt']]);
    S.mode = 'busy';
  }
  if (won()) {
    S.over = true;
    await gameOver(true);
  }
}

export async function gainExp(u, xp) {
  if (u.team !== 'p' || u.lv >= 20) return;
  xp = Math.min(100, Math.round(xp * ctxState.DF.xp));
  floatText(u, `EXP +${xp}`, '#9fd0ff');
  u.exp += xp;
  await wait(500);
  if (u.exp >= 100) {
    u.exp -= 100;
    u.lv++;
    const up = {};
    SK.forEach((k, i) => {
      if (Math.random() * 100 < u.gr[i] + ctxState.DF.gr) {
        up[k] = 1;
        if (k === 'hp') {
          u.mhp++;
          u.hp++;
        } else u[k]++;
      }
    });
    if (!Object.keys(up).length) {
      const k = SK[Math.floor(Math.random() * 8)];
      up[k] = 1;
      if (k === 'hp') {
        u.mhp++;
        u.hp++;
      } else u[k]++;
    }
    sfx.lv();
    log(`${u.name} 升到了 Lv ${u.lv}`);
    const x = u.x * TS + 24;
    const y = u.y * TS + 40;
    fx({ k: 'pillar', x, y, c: '255,215,110', life: 0.9 });
    if (ctxState.use3D && G3.ok) G3.combatCam.spawnPillar3D(u.x + 0.5, u.y + 0.5, 0xffd76e, 0.9);
    motes(x, y, 26, '#ffe9a0', 1.2);
    floatText(u, 'LEVEL UP!', '#ffd34a', 1);
    await tween(450, (k) => {
      u.hop = Math.sin(k * Math.PI) * 10;
    });
    u.hop = 0;
    await wait(250);
    $('lvb').innerHTML = `<h2>LEVEL UP!</h2><div style="text-align:center;margin-bottom:8px"><b>${esc(u.name)}</b> · ${esc(
      cn(u)
    )} · Lv ${u.lv}</div><div class="g">${SK.map(
      (k) => `<div class="${up[k] ? 'up' : ''}"><span>${SN[k]}</span><span>${k === 'hp' ? u.mhp : u[k]}${up[k] ? ' ▲+1' : ''}</span></div>`
    ).join('')}</div>`;
    $('lvl').style.display = 'grid';
    await new Promise((r) => {
      const f = () => {
        $('lvl').removeEventListener('click', f);
        clearTimeout(tm);
        r();
      };
      const tm = setTimeout(f, 2600);
      $('lvl').addEventListener('click', f);
    });
    $('lvl').style.display = 'none';
  }
  if (!u.prom && u.lv >= PROM_LV && u.hp > 0) await promoteSeq(u);
  showInfo(u);
}

async function promoteSeq(u) {
  const x = u.x * TS + 24;
  const y = u.y * TS + 40;
  sfx.lv();
  fx({ k: 'pillar', x, y, c: '255,225,140', life: 1.8 });
  if (ctxState.use3D && G3.ok) G3.combatCam.spawnPillar3D(u.x + 0.5, u.y + 0.5, 0xffe18c, 1.8);
  await tween(900, (k) => {
    u.hop = Math.sin(k * Math.PI) * 16;
    u.flash = k;
  });
  const r = doPromote(u);
  flashScr('255,250,225', 0.8);
  shake(5, 0.3);
  burst(x, y - 10, 20, 36, '#ffd34a', 150, 0.8, 60, 3.2);
  await tween(350, (k) => {
    u.hop = 16 * (1 - eo(k));
    u.flash = 1 - k;
  });
  u.hop = 0;
  u.flash = 0;
  const c = $('cut');
  c.className = 'cut show p pr';
  c.querySelector('b').textContent = '晋升!';
  const g = c.querySelector('canvas').getContext('2d');
  g.clearRect(0, 0, 416, 512);
  g.drawImage(portrait(u, true, 'happy'), 0, 0);
  void c.offsetWidth;
  c.classList.add('go');
  [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => beep(f, 0.18, 'triangle', 0.06), i * 80));
  await wait(700);
  c.className = 'cut';
  c.querySelector('b').textContent = '必杀!';
  log(`★ ${u.name} 晋升为「${cn(u)}」`);
  $('lvb').innerHTML = `<h2>CLASS UP!</h2><div style="text-align:center;margin-bottom:8px"><b>${esc(u.name)}</b> · ${esc(
    r.old
  )} → <b style="color:#7a5414">${esc(cn(u))}</b></div><div class="g">${SK.map(
    (k) => `<div class="${r.b[k] ? 'up' : ''}"><span>${SN[k]}</span><span>${k === 'hp' ? u.mhp : u[k]}${r.b[k] ? ' ▲+' + r.b[k] : ''}</span></div>`
  ).join('')}<div class="up"><span>移动</span><span>${u.mov} ▲+1</span></div></div><div style="text-align:center;margin-top:8px">获得新武器「${esc(
    WP[PROMW[u.name]].n
  )}」</div>`;
  $('lvl').style.display = 'grid';
  await new Promise((r2) => {
    const f = () => {
      $('lvl').removeEventListener('click', f);
      clearTimeout(tm);
      r2();
    };
    const tm = setTimeout(f, 4000);
    $('lvl').addEventListener('click', f);
  });
  $('lvl').style.display = 'none';
}

async function turnHeal(team) {
  for (const u of alive().filter((v) => v.team === team)) {
    const t = terAt(u.x, u.y);
    const rate = Math.max(t.heal || 0, hasSkill(u, 'regen') ? 0.2 : 0);
    if (rate && u.hp < u.mhp) {
      const h = Math.min(u.mhp - u.hp, Math.ceil(u.mhp * rate));
      u.hp += h;
      fx({ k: 'ring', x: u.x * TS + 24, y: u.y * TS + 40, r0: 4, r1: 24, c: '130,240,150', life: 0.5 });
      motes(u.x * TS + 24, u.y * TS + 40, 10, '#b8ffc0', 0.8);
      floatText(u, '+' + h, '#8ff09a');
      sfx.heal();
      await wait(380);
    }
  }
}

async function reinforce(turn) {
  const S = ctxState.S;
  const CH = ctxState.CH;
  for (const r of CH.rf || []) {
    if (r[0] !== turn || S.rfDone[turn]) continue;
    S.rfDone[turn] = 1;
    let n = 0;
    r[1].forEach((sp, i) => {
      if (ctxState.DF.rf < 1 && i % 2) return;
      if (unitAt(sp.x, sp.y)) return;
      const e = mkEnemy({ ...sp, rf: 1 });
      S.units.push(e);
      n++;
      fx({ k: 'ring', x: sp.x * TS + 24, y: sp.y * TS + 40, r0: 4, r1: 30, c: '230,80,60', life: 0.7 });
      burst(sp.x * TS + 24, sp.y * TS + 40, 0, 14, '#c9b9a0', 50, 0.6, 60, 3);
    });
    if (n) {
      log(`敌方援军出现了！（${n} 名）`);
      beep(220, 0.25, 'sawtooth', 0.05, 80);
      await sleep(700);
    }
  }
}

async function allyReinforce(turn) {
  const S = ctxState.S;
  const CH = ctxState.CH;
  for (const r of CH.allyRf || []) {
    if (r[0] !== turn || (S.allyRfDone && S.allyRfDone[turn])) continue;
    if (!S.allyRfDone) S.allyRfDone = {};
    S.allyRfDone[turn] = 1;
    const spawned = [];
    for (const sp of r[1] || []) {
      if (S.units.some((v) => v.name === sp.name && v.hp > 0)) continue;
      let sx = sp.x;
      let sy = sp.y;
      if (unitAt(sx, sy)) sx = Math.min(ctxState.COLS - 1, sx + 1);
      const ally = mkAllyFromTemplate(sp.name, sx, sy, sp.lvBoost || 0, 'p');
      if (ally) {
        S.units.push(ally);
        markRecruited(ally.name);
        spawned.push(ally);
        fx({ k: 'pillar', x: sx * TS + 24, y: sy * TS + 24, c: '130,200,255', life: 1.1 });
        if (ctxState.use3D && G3.ok) G3.combatCam.spawnPillar3D(sx + 0.5, sy + 0.5, 0x70b8ff, 1.1);
      }
    }
    if (spawned.length) {
      if (ctxState.use3D) preloadUnitModels(spawned);
      sfx.lv();
      log(`★ 友军援兵抵达：${spawned.map((v) => v.name).join('、')} 加入霜鸦骑团！`);
      if (r[2] && r[2].length) {
        await say(r[2]);
        S.mode = 'busy';
      }
    }
  }
}

export async function endTurn() {
  const S = ctxState.S;
  const CH = ctxState.CH;
  if (!S || S.phase !== 'player' || S.over) return;
  clearSel();
  S.mode = 'busy';
  S.phase = 'enemy';
  syncHud();
  MUS.play(phaseBgm('enemy'));
  await banner('敌 军 回 合', 'e');
  await turnHeal('e');
  for (const e of S.units.filter((u) => u.team === 'e')) {
    await aiAct(e, { showInfo, walk, fight, doHeal, useEnemyVul, pillageTile, convoyEscape, log });
    if (S.over) return;
    await sleep(60);
  }
  await reinforce(S.turn + 1);
  // Surviving green allies recover slightly each turn so they can hold until player talks to them
  await turnHeal('a');
  S.turn++;
  S.phase = 'player';
  for (const u of S.units) u.done = false;
  syncHud();
  if (!(CH.win.t === 'survive' && S.turn > CH.win.n)) MUS.play(phaseBgm('player'));
  if (CH.win.t === 'survive' && S.turn > CH.win.n) {
    await banner('坚 守 成 功', 'g');
    S.over = true;
    await gameOver(true);
    return;
  }
  await banner(`我 军 回 合 · ${S.turn}`, 'p');
  await allyReinforce(S.turn);
  await turnHeal('p');
  const lord = S.units.find((u) => u.lord);
  if (lord) S.cur = { x: lord.x, y: lord.y };
  S.mode = 'idle';
  syncHud();
}

export async function gameOver(win) {
  const S = ctxState.S;
  const CH = ctxState.CH;
  const CHI = ctxState.CHI;
  const CAMP = getCamp();
  S.mode = 'over';
  $('cb').style.display = 'none';
  MUS.play(win ? 'win' : 'lose');
  if (win) {
    // Auto-recruit any surviving green story allies (e.g., Leon in Ch1, Julian & Cecilia in Ch2)
    for (const al of S.units.filter((v) => v.team === 'a' && v.hp > 0)) {
      al.team = 'p';
      markRecruited(al.name);
    }
    await say(
      (CH.outro || []).filter((l) => {
        const u = S.units.find((v) => v.name === l[0]);
        return !u || u.hp > 0;
      })
    );
    saveGlobalUnits(S.units);
    const alive7 = S.units.filter((u) => u.team === 'p' && u.hp > 0).length;
    if (CH.isSide || CH.isSkirmish) {
      const cr = CH.clearReward || {};
      const gotPts = (cr.pts || 220) + (S.gain || 0) + alive7 * 15;
      CAMP.pts += gotPts;
      if (cr.ore) CAMP.ore = (CAMP.ore || 0) + cr.ore;
      if (cr.seals) CAMP.seals = (CAMP.seals || 0) + cr.seals;
      if (cr.skin) unlockSkin(cr.skin);
      if (cr.flag) setFlag(cr.flag, true);
      if (cr.weapon && WP[cr.weapon]) {
        if (cr.weaponTo) {
          const rec = cu(cr.weaponTo);
          if (!rec.extraWps.includes(cr.weapon)) rec.extraWps.push(cr.weapon);
        } else {
          if (!CAMP.inventory) CAMP.inventory = [];
          CAMP.inventory.push(cr.weapon);
        }
      }
      if (CH.isSide && CH.sideId && !CAMP.clearedSide.includes(CH.sideId)) {
        CAMP.clearedSide.push(CH.sideId);
      }
      if (CH.isSkirmish) {
        CAMP.skirmishSeed = (CAMP.skirmishSeed || 1) + 1;
      }
      saveCamp();
      S.reward = `获得军功 ${gotPts}${cr.ore ? ` · 强化矿石 ×${cr.ore}` : ''}${cr.seals ? ` · 转职印章 ×${cr.seals}` : ''}${
        cr.weapon && WP[cr.weapon] ? ` · 武器「${WP[cr.weapon].n}」` : ''
      }${cr.skin ? ' · 解锁专属皮肤！' : ''}`;
    } else {
      saveProg(CHI + 1);
      if (CHI + 1 < CHS.length) saveParty(CHI + 1);
      const got = 200 + (S.gain || 0) + alive7 * 20;
      const bk = Object.keys(SKILLS)[Math.floor(Math.random() * 10)];
      CAMP.pts += got;
      CAMP.ore = (CAMP.ore || 0) + 2;
      CAMP.books[bk] = (CAMP.books[bk] || 0) + 1;
      if (CHI === CHS.length - 1) unlockSkin('frostcrow_royal');
      saveCamp();
      S.reward = `获得军功 ${got} · 强化矿石 ×2 · 技能书「${SKILLS[bk].n}」（${SKILLS[bk].d}）`;
    }
  }
  await banner(win ? '胜 利' : '败 北', win ? 'g' : 'e');
  if (win && STORY[CH.id] && STORY[CH.id].post) await story(STORY[CH.id].post);
  if (win) MUS.play('calm');
  const last = !CH.isSide && !CH.isSkirmish && (CHI === CHS.length - 1 || CH.isFinale);
  if (win && last) {
    await showEpilogueScroll(onEpilogueNav);
    return;
  }
  $('eh').textContent = win ? '胜利' : '败北';
  const n = S.units.filter((u) => u.team === 'p' && u.hp > 0).length;
  const totP = S.units.filter((u) => u.team === 'p').length;
  const modeLabel = (GAME_MODES[ctxState.MODE] && GAME_MODES[ctxState.MODE].n) || '经典模式';
  $('ep').textContent = win
    ? `${CH.n}「${CH.t}」完成 · ${ctxState.DF.n} / ${modeLabel} · 用时 ${S.turn} 回合 · 存活 ${n} / ${totP} 名队员` +
      (last ? ' · 全部主线章节通关！' : '') +
      '\n' +
      (S.reward || '')
    : '塞蕾娜倒下了……霜鸦骑团被迫撤退。再试一次吧（可以在标题画面调整难度或模式）。';
  $('bNext').style.display = win ? '' : 'none';
  $('bNext').textContent = '前往瓦尔德兰大地图 ▶';
  $('bRe').textContent = win ? '重玩本战' : '重新开始';
  $('end').style.display = 'grid';
}

export function rewind() {
  doRewind({
    clearSel,
    clearSpriteCache: () => {
      for (const k in scache) delete scache[k];
    },
    syncMapTiles: (x, y, ch) => {
      paintTerrain2D();
      if (ctxState.use3D && G3.ok && G3.props && G3.props.updateTileProp) {
        G3.props.updateTileProp(x, y, ch);
      }
    },
    log,
    syncHud,
  });
}

export async function initChapter(i = ctxState.CHI) {
  setChapter(i);
  clearDangerCache();
  reset3D();
  const CH = ctxState.CH;
  ctxState.S = {
    turn: 1,
    phase: 'player',
    units: buildRoster(),
    mode: 'busy',
    sel: null,
    cur: { x: CH.ps[0][0], y: CH.ps[0][1] },
    reach: null,
    atk: null,
    heal: null,
    path: null,
    targets: null,
    ti: 0,
    wi: 0,
    danger: false,
    hist: [],
    pulse: ctxState.DF.pulse,
    fl: [],
    over: false,
    bossTalk: false,
    bossKilled: false,
    inspect: null,
    rfDone: {},
    visited: {},
    vTalkDone: {},
    talkDone: {},
    activatedGroups: {},
    allyRfDone: {},
    crystalsBroken: 0,
    convoyEscaped: false,
    flags: getFlags(),
  };
  FX.length = 0;
  $('log').innerHTML = '';
  hideAll();
  $('end').style.display = 'none';
  $('chn').textContent = `${CH.n} · ${CH.t}`;
  document.title = `${GAME_TITLE} · ${CH.t}`;
  const modeShort = ctxState.MODE === 'classic' ? '经典' : '轻松';
  $('dfn').textContent = `${ctxState.DF.n} · ${modeShort}`;
  syncHud();
  await startChapterFlow();
}

async function startChapterFlow() {
  paintTerrain2D();
  // Lazy per-chapter 3D model preload (fetches ONLY heroes & bosses in this chapter, non-blocking)
  if (ctxState.use3D && ctxState.S && ctxState.S.units) {
    preloadUnitModels(ctxState.S.units);
  }
  if (ctxState.use3D) init3D();
  clearAllArtCache();
  const CH = ctxState.CH;
  ctxState.S.mode = 'busy';
  await story(STORY[CH.id] && STORY[CH.id].pre);
  // Sync Ch7 pre-battle choice: if player chose to keep Julian confined, remove him from Ch7 deployment!
  if (CH.id === 'ch7' && ctxState.S) {
    const trusted = getFlag('trustedJulian');
    const hasJ = ctxState.S.units.some((u) => u.name === '尤利安' && u.team === 'p');
    if (!trusted && hasJ) {
      ctxState.S.units = ctxState.S.units.filter((u) => u.name !== '尤利安');
    } else if (trusted && !hasJ) {
      const sp = CH.ps[Math.min(CH.ps.length - 1, ctxState.S.units.filter((u) => u.team === 'p').length)];
      const ju = mkAllyFromTemplate('尤利安', sp[0], sp[1], Math.max(0, (CH.plv || 7) - 2), 'p');
      if (ju) ctxState.S.units.push(ju);
    }
  }
  MUS.play('prep');
  await banner(`${CH.n} · ${CH.t}`, 'g');
  if (ctxState.S_carry) log('队伍继承了上一章结束时的等级与能力');
  await say(CH.intro);
  await openCamp();
  MUS.play(phaseBgm('player'));
  await banner('我 军 回 合 · 1', 'p');
  ctxState.S.mode = 'idle';
  syncHud();
  showInfo(ctxState.S.units[0]);
}
