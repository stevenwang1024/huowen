import { DIRS } from '../../data/constants.js';
import { ctxState, K, KX, KY, inb, md, alive, unitAt, atkW, inR, terAt, sleep } from './state.js';
import { reach, ends, pathTo } from './pathfinding.js';
import { forecast } from './combat.js';

export async function aiAct(e, { showInfo, walk, fight }) {
  const S = ctxState.S;
  if (e.hp <= 0 || S.over) return;
  const R = e.ai === 'hold' ? { dist: new Map([[K(e.x, e.y), 0]]), prev: new Map() } : reach(e);
  const tiles = ends(e, R);
  let best = null;
  for (const k of tiles) {
    const tx = KX(k);
    const ty = KY(k);
    for (const p of alive().filter((v) => v.team === 'p')) {
      const d = md(tx, ty, p.x, p.y);
      for (const w of atkW(e)) {
        if (!inR(w, d)) continue;
        const f = forecast(e, w, p, tx, ty);
        const A = f.a;
        const D = f.d;
        const tot = A.dmg * (A.x2 ? 2 : 1);
        const s =
          (tot * A.hit) / 100 +
          (tot >= p.hp ? (40 * A.hit) / 100 : 0) +
          (p.lord ? 3 : 0) -
          (D ? ((D.dmg * (D.x2 ? 2 : 1) * D.hit) / 100) * 0.45 : 0) +
          terAt(tx, ty).avo * 0.04 -
          R.dist.get(k) * 0.01 +
          A.hit * 0.02;
        if (!best || s > best.s) best = { s, k, p, w };
      }
    }
  }
  if (e.ai === 'guard') {
    if (!best) return;
    e.ai = 'charge';
  }
  if (best) {
    S.cur = { x: e.x, y: e.y };
    showInfo(e);
    await walk(e, pathTo(R, best.k));
    await sleep(120);
    await fight(e, best.p, best.w);
    return;
  }
  if (e.ai !== 'charge') return;
  const F = reach(e, 999);
  let tk = null;
  let tc = 1e9;
  for (const p of alive().filter((v) => v.team === 'p')) {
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
