import { SK, PROM_LV } from '../../data/constants.js';
import { CLS, PCLS, COPT, PROMB } from '../../data/skills.js';
import { EXTRA_W, PROMW } from '../../data/weapons.js';
import { PL, ET } from '../../data/units.js';
import { ctxState, grow, makeUnit, resetUid } from './state.js';

let CAMP = null;
try {
  CAMP = JSON.parse(localStorage.getItem('hw_camp_v2') || 'null');
} catch {
  CAMP = null;
}
if (!CAMP) CAMP = { pts: 600, books: {}, u: {} };

export function getCamp() {
  return CAMP;
}

export function cu(name) {
  return CAMP.u[name] || (CAMP.u[name] = { learn: [], eq: [], cls: null, skin: 0, wup: {} });
}

export function saveCamp() {
  try {
    localStorage.setItem('hw_camp_v2', JSON.stringify(CAMP));
  } catch {
    // ignore
  }
}

export const cn = (u) => (u.prom && PCLS[u.cls] && PCLS[u.cls].pn ? PCLS[u.cls].pn : CLS[u.cls].n);
export const clsMods = (c) => (PCLS[c] && PCLS[c].mods) || {};

export function addW(u, w) {
  if (!w) return;
  if (u.bw && !u.bw.includes(w)) u.bw.push(w);
  if (!u.wps.includes(w)) u.wps.push(w);
}

export function setClass(u, c) {
  const o = clsMods(u.cls);
  const n = clsMods(c);
  for (const k of [...SK, 'mov']) {
    const d = (n[k] || 0) - (o[k] || 0);
    if (!d) continue;
    if (k === 'hp') {
      u.mhp += d;
      u.hp = Math.max(1, Math.min(u.mhp, u.hp + d));
    } else {
      u[k] = Math.max(0, u[k] + d);
    }
  }
  u.cls = c;
  u.wps = [...u.bw, ...((PCLS[c] && PCLS[c].add) || []).filter((w) => !u.bw.includes(w))];
}

export function baseStats(u) {
  const m = clsMods(u.cls);
  return SK.map((k) => (k === 'hp' ? u.mhp : u[k]) - (m[k] || 0));
}

export function applyCamp(u) {
  const c = cu(u.name);
  u.bw = [...u.wps];
  u.baseCls = u.cls;
  u.eq = [...c.eq];
  u.skin = c.skin || 0;
  u.wup = { ...c.wup };
  if (c.cls && c.cls !== u.cls && COPT[u.name] && COPT[u.name].includes(c.cls)) {
    setClass(u, c.cls);
  }
}

let onClearArt = null;
export function registerClearArt(fn) {
  onClearArt = fn;
}

export function doPromote(u) {
  const b = PROMB[u.name] || {};
  const old = cn(u);
  u.prom = 1;
  for (const k in b) {
    if (k === 'hp') {
      u.mhp += b.hp;
      u.hp += b.hp;
    } else {
      u[k] += b[k];
    }
  }
  u.mov++;
  addW(u, PROMW[u.name]);
  if (onClearArt) onClearArt(u);
  return { old, b };
}

export function loadParty(i) {
  try {
    return JSON.parse(localStorage.getItem('hw_party_v2_' + i) || 'null');
  } catch {
    return null;
  }
}

export function saveParty(i) {
  if (!ctxState.S) return;
  const o = {};
  for (const u of ctxState.S.units.filter((u) => u.team === 'p')) {
    o[u.name] = { lv: u.lv, exp: u.exp, s: baseStats(u), prom: u.prom ? 1 : 0 };
  }
  try {
    localStorage.setItem('hw_party_v2_' + i, JSON.stringify(o));
  } catch {
    // ignore
  }
}

export function mkEnemy(sp) {
  const t = ET[sp.c] || ET.armor;
  const lv = sp.lv ?? t.lv;
  const DF = ctxState.DF;
  const e = makeUnit({
    unitId: sp.unitId || t.unitId || sp.c,
    name: sp.name || t.n,
    cls: sp.cls || sp.c,
    team: 'e',
    x: sp.x,
    y: sp.y,
    lv,
    s: sp.s || grow(t.s, t.g, lv - t.lv),
    mov: sp.mov || t.mov,
    wps: sp.w || t.w,
    ai: sp.ai || 'charge',
    boss: sp.boss,
    part: sp.part,
    look: sp.look || t.look,
  });
  e.hp = e.mhp = Math.max(8, Math.round(e.mhp * DF.ehp));
  for (const k of ['str', 'mag']) if (e[k] > 0) e[k] = Math.max(1, e[k] + DF.eatk);
  e.spd = Math.max(0, e.spd + DF.espd);
  e.dex = Math.max(0, e.dex + DF.espd);
  e.def = Math.max(0, e.def + DF.edef);
  e.res = Math.max(0, e.res + DF.edef);
  if (DF.guard && e.ai === 'charge' && !e.boss && !sp.rf) e.ai = 'guard';
  return e;
}

export function buildRoster() {
  resetUid();
  const CH = ctxState.CH;
  const CHI = ctxState.CHI;
  const DF = ctxState.DF;
  const ps = CH.ps;
  const party = loadParty(CHI);
  ctxState.S_carry = 0;

  const P = PL.map((p, i) => {
    const o = JSON.parse(JSON.stringify(p));
    o.s = grow(o.s, o.gr, CH.plv);
    o.lv += CH.plv;
    const c = party && party[o.name];
    if (c && (c.lv >= o.lv || c.prom)) {
      o.lv = Math.max(c.lv, o.lv);
      o.exp = c.exp;
      o.s = c.s.map((v, k) => Math.max(v, o.s[k]));
      ctxState.S_carry = 1;
      if (c.prom) {
        o.prom = 1;
        o.mov++;
        if (!o.wps.includes(PROMW[o.name])) o.wps.push(PROMW[o.name]);
      }
    }
    const x = EXTRA_W[o.name];
    if (x && CHI >= x[0] && !o.wps.includes(x[1])) o.wps.push(x[1]);
    const u = makeUnit({ ...o, team: 'p', x: ps[i][0], y: ps[i][1], vul: DF.vul });
    applyCamp(u);
    if (!u.prom && u.lv >= PROM_LV) doPromote(u);
    return u;
  });

  return [...P, ...CH.en.map(mkEnemy)];
}
