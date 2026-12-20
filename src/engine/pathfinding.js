import { COST, DIRS, X } from '../../data/constants.js';
import { PCLS } from '../../data/skills.js';
import { ctxState, K, KX, KY, inb, unitAt, mtOf, alive, atkW } from './state.js';

export const hasSkill = (u, k) => !!(u && ((u.eq && u.eq.includes(k)) || (PCLS[u.cls] && PCLS[u.cls].sk === k)));

export function reach(u, limit = u.mov + (hasSkill(u, 'light') ? 1 : 0)) {
  const c = COST[mtOf(u)];
  const dist = new Map();
  const prev = new Map();
  const open = [[0, u.x, u.y]];
  dist.set(K(u.x, u.y), 0);

  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = open.shift();
    if (d > dist.get(K(x, y))) continue;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inb(nx, ny)) continue;
      const cc = c[ctxState.MAP[ny][nx]];
      if (cc >= X) continue;
      const nd = d + cc;
      if (nd > limit) continue;
      const o = unitAt(nx, ny);
      if (o && o.team !== u.team) continue;
      const nk = K(nx, ny);
      if (!dist.has(nk) || nd < dist.get(nk)) {
        dist.set(nk, nd);
        prev.set(nk, K(x, y));
        open.push([nd, nx, ny]);
      }
    }
  }
  return { dist, prev };
}

export const ends = (u, R) =>
  [...R.dist.keys()].filter((k) => {
    const o = unitAt(KX(k), KY(k));
    return !o || o === u;
  });

export function pathTo(R, k) {
  const p = [k];
  while (R.prev.has(p[0])) p.unshift(R.prev.get(p[0]));
  return p.map((key) => ({ x: KX(key), y: KY(key) }));
}

export function rangeFrom(tiles, ws) {
  const s = new Set();
  for (const k of tiles) {
    const x = KX(k);
    const y = KY(k);
    for (const w of ws) {
      for (let dy = -w.r[1]; dy <= w.r[1]; dy++) {
        for (let dx = -w.r[1]; dx <= w.r[1]; dx++) {
          const d = Math.abs(dx) + Math.abs(dy);
          if (d < w.r[0] || d > w.r[1]) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (inb(nx, ny)) s.add(K(nx, ny));
        }
      }
    }
  }
  return s;
}

let dzCache = { k: '', s: null, byEnemy: null };
export function clearDangerCache() {
  dzCache = { k: '', s: null, byEnemy: null };
}

function buildDangerCache() {
  const key =
    ctxState.CHI +
    '|' +
    alive()
      .map((u) => u.id + ':' + u.x + ',' + u.y)
      .join('|');
  if (dzCache.k === key && dzCache.s) return dzCache;
  const s = new Set();
  const byEnemy = [];
  for (const e of alive().filter((u) => u.team === 'e')) {
    const ws = atkW(e);
    if (!ws.length) continue;
    const R = e.ai === 'hold' ? { dist: new Map([[K(e.x, e.y), 0]]) } : reach(e);
    const atkTiles = rangeFrom(new Set(ends(e, R)), ws);
    for (const k of atkTiles) s.add(k);
    byEnemy.push({ enemy: e, tiles: atkTiles });
  }
  dzCache = { k: key, s, byEnemy };
  return dzCache;
}

export function dangerSet() {
  return buildDangerCache().s;
}

/* Returns all living enemies capable of attacking tile (tx, ty) on their next turn (for FE3H Aggro Lines) */
export function getThreateningEnemies(tx, ty) {
  const cache = buildDangerCache();
  if (!cache.byEnemy) return [];
  const targetK = K(tx, ty);
  const res = [];
  for (const item of cache.byEnemy) {
    if (item.tiles.has(targetK)) res.push(item.enemy);
  }
  return res;
}
