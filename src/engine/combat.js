import { SIG } from '../../data/skills.js';
import { ctxState, clamp, md, mtOf, terAt, atkW, inR } from './state.js';
import { hasSkill } from './pathfinding.js';
import { supportBonusFor } from './supports.js';

export const BEATS = { sword: 'axe', axe: 'lance', lance: 'sword' };

export const tri = (a, b) => (!a || !b ? 0 : BEATS[a.t] === b.t ? 1 : BEATS[b.t] === a.t ? -1 : 0);

export const hasBossPassive = (u, id) => !!(u && u.bossPassives && u.bossPassives.some((p) => p.id === id));

export function calc(a, aw, d, dw, dx, dy, ax = a.x, ay = a.y) {
  const tr = tri(aw, dw);
  const ter = mtOf(d) === 'fly' ? { avo: 0, def: 0 } : terAt(dx, dy);

  // Check weapon effectiveness & Boss passive overrides
  let eff = !!(aw.eff && aw.eff.includes(mtOf(d)));
  if (eff && mtOf(d) === 'fly' && hasBossPassive(d, 'sky_shield')) {
    eff = false; // 扎哈德「苍穹护盾」免疫弓箭飞行特效
  }
  const effMult = eff ? (hasBossPassive(d, 'armor_wall') ? 1.5 : 3) : 1; // 格伦瓦尔德「重甲壁垒」压低至 1.5×

  // C / B / A Support combat bonuses within 3 tiles
  const supA = supportBonusFor(a, ax, ay);
  const supD = supportBonusFor(d, dx, dy);

  const wMt = aw.mt + ((a.wup && a.wup[aw.id]) || 0);
  const pow = (aw.mag ? a.mag : a.str) + Math.round(wMt * effMult) + tr + (hasSkill(a, 'might') ? 3 : 0);
  let dmg = Math.max(
    0,
    pow -
      ((aw.mag ? d.res : d.def) + ter.def) -
      (hasSkill(d, 'guard') ? 3 : 0) -
      (!aw.mag && hasBossPassive(d, 'sky_shield') ? 2 : 0)
  );
  if (aw.mag && hasBossPassive(d, 'soul_ward')) {
    // Ch12 Isolde's soul_ward weakens as each of the 4 Memory Crystals is shattered!
    const broken = ctxState.CH && ctxState.CH.isFinale && ctxState.S ? ctxState.S.crystalsBroken || 0 : 0;
    const remRatio = Math.max(0, 4 - broken) / 4; // 1.0 -> 0.75 -> 0.5 -> 0.25 -> 0
    const mult = 1 - 0.5 * remRatio;
    dmg = Math.floor(dmg * mult);
  }

  const hit = clamp(
    aw.hit +
      a.dex * 2 +
      Math.floor(a.lck / 2) +
      tr * 15 +
      supA.hit -
      (d.spd * 2 + d.lck + ter.avo + supD.avo + (hasBossPassive(d, 'cold_edge') ? 10 : 0)) +
      (a.team === 'e' ? ctxState.DF.ehit : 0) +
      (hasSkill(a, 'aim') ? 15 : 0) -
      (hasSkill(d, 'wind') ? 15 : 0),
    0,
    100
  );

  const soulWardActive =
    hasBossPassive(d, 'soul_ward') &&
    !(ctxState.CH && ctxState.CH.isFinale && ctxState.S && (ctxState.S.crystalsBroken || 0) >= 4);
  const critImmune = hasSkill(d, 'lucky') || soulWardActive;
  const crit = critImmune
    ? 0
    : clamp(
        aw.crit +
          Math.floor(a.dex / 2) -
          d.lck +
          supA.crit +
          (hasSkill(a, 'keen') ? 15 : 0) +
          (hasBossPassive(a, 'cold_edge') ? 15 : 0),
        0,
        100
      );

  return {
    dmg,
    hit,
    crit,
    x2: a.spd - d.spd >= (hasSkill(a, 'swift') ? 3 : 4),
    w: aw,
    eff,
    tr,
    sup: supA,
  };
}

export function forecast(a, aw, d, ax = a.x, ay = a.y) {
  const dist = md(ax, ay, d.x, d.y);
  const dw = atkW(d).find((w) => inR(w, dist)) || null;
  return {
    a: calc(a, aw, d, dw, d.x, d.y, ax, ay),
    d: dw ? calc(d, dw, a, aw, ax, ay, d.x, d.y) : null,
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
