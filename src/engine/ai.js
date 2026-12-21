import { DIRS } from '../../data/constants.js';
import { WP } from '../../data/weapons.js';
import { ctxState, K, KX, KY, inb, md, alive, unitAt, atkW, inR, terAt, sleep, floatText } from './state.js';
import { reach, ends, pathTo } from './pathfinding.js';
import { forecast } from './combat.js';

/* Squad linked-defense: activating any enemy in a groupId wakes the entire squad simultaneously */
export function activateGroup(e, logFn) {
  const S = ctxState.S;
  if (!S || !e || !e.groupId) return;
  if (S.activatedGroups && S.activatedGroups[e.groupId]) return;
  if (!S.activatedGroups) S.activatedGroups = {};
  S.activatedGroups[e.groupId] = 1;
  let woke = 0;
  for (const ally of alive()) {
    if (ally.team === 'e' && ally.groupId === e.groupId && ally.ai === 'guard') {
      ally.ai = 'charge';
      woke++;
    }
  }
  if (woke > 0 && logFn) {
    logFn(`敌军联防小队进入警戒状态，全员协同出击！（${woke + 1} 名）`);
  }
}

async function moveTowardTile(e, targetX, targetY, walk, showInfo) {
  const F = reach(e, 999);
  const exactK = K(targetX, targetY);
  let tk = null;
  if (F.dist.has(exactK)) {
    tk = exactK;
  } else {
    let tc = 1e9;
    for (const [dx, dy] of DIRS) {
      const nx = targetX + dx;
      const ny = targetY + dy;
      const k = K(nx, ny);
      if (inb(nx, ny) && F.dist.has(k) && F.dist.get(k) < tc) {
        tc = F.dist.get(k);
        tk = k;
      }
    }
  }
  if (tk == null) return false;
  const path = pathTo(F, tk);
  let stop = 0;
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    if (F.dist.get(K(p.x, p.y)) > e.mov) break;
    const o = unitAt(p.x, p.y);
    if (!o || o === e) stop = i;
  }
  if (stop === 0) return false;
  showInfo(e);
  await walk(e, path.slice(0, stop + 1));
  await sleep(80);
  return true;
}

export async function aiAct(e, { showInfo, walk, fight, doHeal, useEnemyVul, pillageTile, convoyEscape, log }) {
  const S = ctxState.S;
  if (e.hp <= 0 || S.over || e.isCrystal) return;

  // Ch3 Convoy Escape AI: moves east toward escape exit each turn!
  if (e.ai === 'escape' && e.escortTarget) {
    const gx = e.escortTarget.x;
    const gy = e.escortTarget.y;
    const moved = await moveTowardTile(e, gx, gy, walk, showInfo);
    if (e.x >= gx - 1 || (ctxState.CH && ctxState.CH.convoyLimit && S.turn >= ctxState.CH.convoyLimit)) {
      if (convoyEscape) await convoyEscape(e);
      return;
    }
    if (moved) return;
  }

  // Boss / Hold active charge turn trigger
  if (e.ai === 'hold' && e.chargeTurn && S.turn >= e.chargeTurn) {
    e.ai = 'charge';
    if (log) log(`${e.name} 主动率军出击！`);
    floatText(e, '主动出击!', '#ffd34a', 1);
    await sleep(300);
  }

  /* 1. Enemy Healer AI: prioritize healing injured enemy allies (Bosses first) */
  if (e.ai === 'healer' && e.wps.includes('heal')) {
    const R = reach(e);
    const tiles = ends(e, R);
    let bestHeal = null;
    for (const k of tiles) {
      const tx = KX(k);
      const ty = KY(k);
      for (const ally of alive().filter((v) => v.team === 'e' && v !== e && v.hp < v.mhp)) {
        if (md(tx, ty, ally.x, ally.y) !== 1) continue;
        const missing = ally.mhp - ally.hp;
        const score = missing * 2 + (ally.boss ? 25 : 0) + terAt(tx, ty).avo * 0.05;
        if (!bestHeal || score > bestHeal.s) bestHeal = { s: score, k, ally };
      }
    }
    if (bestHeal) {
      S.cur = { x: e.x, y: e.y };
      showInfo(e);
      await walk(e, pathTo(R, bestHeal.k));
      await sleep(100);
      await doHeal(e, bestHeal.ally);
      return;
    }
    // Otherwise move closer to the most injured enemy ally
    const hurt = alive()
      .filter((v) => v.team === 'e' && v !== e && v.hp < v.mhp)
      .sort((a, b) => a.hp / a.mhp - b.hp / b.mhp)[0];
    if (hurt) {
      await moveTowardTile(e, hurt.x, hurt.y, walk, showInfo);
      return;
    }
    // If everyone healthy, fall through to guard-style opportunistic attack only if player walks into range
  }

  /* 2. Enemy Raider / Arsonist AI: rush to unvisited villages (V) to burn them, or unopened chests (C) to loot */
  if (e.ai === 'raider') {
    const targets = [];
    for (let y = 0; y < ctxState.ROWS; y++) {
      for (let x = 0; x < ctxState.COLS; x++) {
        const ch = ctxState.MAP[y][x];
        if ((ch === 'V' && !(S.visited && S.visited[K(x, y)])) || ch === 'C') {
          targets.push({ x, y, ch, dist: md(e.x, e.y, x, y) });
        }
      }
    }
    if (targets.length) {
      targets.sort((a, b) => a.dist - b.dist);
      const goal = targets[0];
      const R = reach(e);
      const gk = K(goal.x, goal.y);
      const occ = unitAt(goal.x, goal.y);
      if (R.dist.has(gk) && (!occ || occ === e)) {
        S.cur = { x: e.x, y: e.y };
        showInfo(e);
        await walk(e, pathTo(R, gk));
        await sleep(120);
        if (pillageTile) await pillageTile(e, goal.x, goal.y, goal.ch);
        return;
      }
      const moved = await moveTowardTile(e, goal.x, goal.y, walk, showInfo);
      if (moved) {
        if (e.x === goal.x && e.y === goal.y && pillageTile) {
          await pillageTile(e, goal.x, goal.y, goal.ch);
        }
        return;
      }
    } else {
      // No villages/chests left: join combat as charge unit
      e.ai = 'charge';
    }
  }

  /* 3. Boss / Elite Vulnerary Self-Heal when HP <= 45% */
  if (e.vul > 0 && e.hp <= e.mhp * 0.45 && useEnemyVul) {
    const R = e.ai === 'hold' ? { dist: new Map([[K(e.x, e.y), 0]]), prev: new Map() } : reach(e);
    const tiles = ends(e, R);
    // Pick safest tile with highest def/avo/heal away from players
    let safeK = K(e.x, e.y);
    let bestSafe = -1e9;
    for (const k of tiles) {
      const tx = KX(k);
      const ty = KY(k);
      const minD = Math.min(...alive().filter((v) => v.team === 'p').map((p) => md(tx, ty, p.x, p.y)), 9);
      const t = terAt(tx, ty);
      const sc = minD * 2 + t.def * 3 + t.avo * 0.1 + (t.heal ? 10 : 0);
      if (sc > bestSafe) {
        bestSafe = sc;
        safeK = k;
      }
    }
    if (safeK !== K(e.x, e.y)) {
      showInfo(e);
      await walk(e, pathTo(R, safeK));
      await sleep(80);
    }
    await useEnemyVul(e);
    return;
  }

  /* 4. Standard Combat Scoring & Squad Linked-Defense */
  const R = e.ai === 'hold' ? { dist: new Map([[K(e.x, e.y), 0]]), prev: new Map() } : reach(e);
  const tiles = ends(e, R);
  let best = null;
  for (const k of tiles) {
    const tx = KX(k);
    const ty = KY(k);
    for (const p of alive().filter((v) => v.team === 'p' || v.team === 'a')) {
      const d = md(tx, ty, p.x, p.y);
      for (const w of atkW(e)) {
        if (!inR(w, d)) continue;
        const f = forecast(e, w, p, tx, ty);
        const A = f.a;
        const D = f.d;
        const tot = A.dmg * (A.x2 ? 2 : 1);
        const s =
          (tot * A.hit) / 100 +
          (tot >= p.hp ? (42 * A.hit) / 100 : 0) +
          (p.lord ? 3.5 : 0) -
          (D ? ((D.dmg * (D.x2 ? 2 : 1) * D.hit) / 100) * 0.45 : 0) +
          terAt(tx, ty).avo * 0.04 -
          R.dist.get(k) * 0.01 +
          A.hit * 0.02;
        if (!best || s > best.s) best = { s, k, p, w };
      }
    }
  }

  if (e.ai === 'guard' || e.ai === 'healer') {
    if (!best) return;
    if (e.ai === 'guard') {
      e.ai = 'charge';
      activateGroup(e, log);
    }
  }

  if (best) {
    if (e.groupId) activateGroup(e, log);
    S.cur = { x: e.x, y: e.y };
    showInfo(e);
    await walk(e, pathTo(R, best.k));
    await sleep(120);
    await fight(e, best.p, best.w);
    return;
  }

  if (e.ai !== 'charge') return;

  // Advance toward nearest reachable player or green ally
  const F = reach(e, 999);
  let tk = null;
  let tc = 1e9;
  for (const p of alive().filter((v) => v.team === 'p' || v.team === 'a')) {
    for (const [dx, dy] of DIRS) {
      const k = K(p.x + dx, p.y + dy);
      if (inb(p.x + dx, p.y + dy) && F.dist.has(k) && F.dist.get(k) < tc) {
        tc = F.dist.get(k);
        tk = k;
      }
    }
  }
  if (tk == null) return;
  const path = pathTo(F, tk);
  let stop = 0;
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    if (F.dist.get(K(p.x, p.y)) > e.mov) break;
    const o = unitAt(p.x, p.y);
    if (!o || o === e) stop = i;
  }
  showInfo(e);
  await walk(e, path.slice(0, stop + 1));
  await sleep(80);
}
