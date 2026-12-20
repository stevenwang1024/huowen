import { SIG } from '../../data/skills.js';
import { ctxState, clamp, md, mtOf, terAt, atkW, inR } from './state.js';
import { hasSkill } from './pathfinding.js';

export const BEATS = { sword: 'axe', axe: 'lance', lance: 'sword' };

export const tri = (a, b) => (!a || !b ? 0 : BEATS[a.t] === b.t ? 1 : BEATS[b.t] === a.t ? -1 : 0);

export function calc(a, aw, d, dw, dx, dy) {
  const tr = tri(aw, dw);
  const ter = mtOf(d) === 'fly' ? { avo: 0, def: 0 } : terAt(dx, dy);
  const eff = !!(aw.eff && aw.eff.includes(mtOf(d)));
  const pow =
    (aw.mag ? a.mag : a.str) +
    (aw.mt + ((a.wup && a.wup[aw.id]) || 0)) * (eff ? 3 : 1) +
    tr +
    (hasSkill(a, 'might') ? 3 : 0);
  const dmg = Math.max(0, pow - ((aw.mag ? d.res : d.def) + ter.def) - (hasSkill(d, 'guard') ? 3 : 0));
  const hit = clamp(
    aw.hit +
      a.dex * 2 +
      Math.floor(a.lck / 2) +
      tr * 15 -
      (d.spd * 2 + d.lck + ter.avo) +
      (a.team === 'e' ? ctxState.DF.ehit : 0) +
      (hasSkill(a, 'aim') ? 15 : 0) -
      (hasSkill(d, 'wind') ? 15 : 0),
    0,
    100
  );
  const crit = hasSkill(d, 'lucky')
    ? 0
    : clamp(aw.crit + Math.floor(a.dex / 2) - d.lck + (hasSkill(a, 'keen') ? 15 : 0), 0, 100);
  return {
    dmg,
    hit,
    crit,
    x2: a.spd - d.spd >= (hasSkill(a, 'swift') ? 3 : 4),
    w: aw,
    eff,
    tr,
  };
}

export function forecast(a, aw, d, ax = a.x, ay = a.y) {
  const dist = md(ax, ay, d.x, d.y);
  const dw = atkW(d).find((w) => inR(w, dist)) || null;
  return {
    a: calc(a, aw, d, dw, d.x, d.y),
    d: dw ? calc(d, dw, a, aw, ax, ay) : null,
  };
}

export function bestW(a, d, ax = a.x, ay = a.y) {
  const dist = md(ax, ay, d.x, d.y);
  let b = null;
  let bs = -1;
  for (const w of atkW(a)) {
    if (inR(w, dist)) {
      const f = forecast(a, w, d, ax, ay).a;
      const s = f.dmg * f.hit * (f.x2 ? 2 : 1) + 1;
      if (s > bs) {
        bs = s;
        b = w;
      }
    }
  }
  return b;
}

export function validW(u, t) {
  const d = md(u.x, u.y, t.x, t.y);
  return atkW(u).filter((w) => inR(w, d));
}

export const sigOf = (u, w) => {
  const s = u && u.prom && u.team === 'p' && SIG[u.name];
  return s && (!s.need || (w && w.t === s.need)) ? s : null;
};

export const sigRate = (u) => clamp(10 + Math.floor(u.dex / 2), 0, 40);
