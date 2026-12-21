import { SK, PROM_LV, MAX_TRAIN_PER_CH } from '../../data/constants.js';
import { CLS, PCLS, COPT, PROMB, BOSS_PASSIVES } from '../../data/skills.js';
import { EXTRA_W, PROMW } from '../../data/weapons.js';
import { PL, ET, RECRUIT_PL } from '../../data/units.js';
import { ctxState, grow, makeUnit, resetUid } from './state.js';

let CAMP = null;
try {
  CAMP = JSON.parse(localStorage.getItem('hw_camp_v2') || 'null');
} catch {
  CAMP = null;
}
if (!CAMP) {
  CAMP = {
    pts: 650,
    ore: 4,
    seals: 1,
    books: {},
    u: {},
    sup: {},
    fallen: [],
    recruited: [],
    trainUsed: {},
    unlockedSkins: ['frostcrow_royal'],
    inventory: ['steel_sword', 'steel_lance', 'hunter_bow'],
    clearedSide: [],
    skirmishSeed: 1,
    worldNode: 'node_ch0',
    partyGlobal: {},
    flags: {},
  };
}
if (!CAMP.sup) CAMP.sup = {};
if (!CAMP.fallen) CAMP.fallen = [];
if (!CAMP.recruited) CAMP.recruited = [];
if (!CAMP.trainUsed) CAMP.trainUsed = {};
if (CAMP.ore == null) CAMP.ore = 4;
if (CAMP.seals == null) CAMP.seals = 1;
if (!CAMP.unlockedSkins) CAMP.unlockedSkins = ['frostcrow_royal'];
if (!CAMP.inventory) CAMP.inventory = ['steel_sword', 'steel_lance', 'hunter_bow'];
if (!CAMP.clearedSide) CAMP.clearedSide = [];
if (!CAMP.skirmishSeed) CAMP.skirmishSeed = 1;
if (!CAMP.worldNode) CAMP.worldNode = 'node_ch0';
if (!CAMP.partyGlobal) CAMP.partyGlobal = {};
if (!CAMP.flags) CAMP.flags = {};

export function getCamp() {
  return CAMP;
}

export function getFlags() {
  if (!CAMP.flags) CAMP.flags = {};
  return CAMP.flags;
}

export function getFlag(k) {
  return !!(CAMP.flags && CAMP.flags[k]);
}

export function setFlag(k, v = true) {
  if (!CAMP.flags) CAMP.flags = {};
  CAMP.flags[k] = v;
  if (ctxState.S) {
    if (!ctxState.S.flags) ctxState.S.flags = {};
    ctxState.S.flags[k] = v;
  }
  saveCamp();
  return v;
}

export function isTrueEndingMet() {
  const f = getFlags();
  if (!f.trustedJulian || !f.shatteredAllCrystals) return false;
  const score = [f.savedLina, f.recruitedRaven, f.trustedJulian, f.recruitedZahad, f.shatteredAllCrystals, f.gotWintersongBell].filter(Boolean).length;
  return score >= 3;
}

export function cu(name) {
  const rec = CAMP.u[name] || (CAMP.u[name] = { learn: [], eq: [], cls: null, skin: 0, wup: {} });
  if (!rec.wup) rec.wup = {};
  if (!rec.extraWps) rec.extraWps = [];
  if (!rec.outfit) rec.outfit = 'auto';
  return rec;
}

export function resolveUnitOutfit(u) {
  const c = cu(u.name);
  const chosen = u.outfit || c.outfit || 'auto';
  if (chosen === 'auto') return u.prom ? 'promoted' : 'trainee';
  return chosen;
}

export function isOutfitUnlocked(u, outfitId) {
  if (outfitId === 'trainee') return true;
  // Standalone full-GLB royal promoted attire (e.g., serena_promoted.glb) is immediately selectable!
  if (outfitId === 'promoted') return true;
  return CAMP.unlockedSkins.includes(outfitId);
}

export function unlockSkin(skinId) {
  if (!CAMP.unlockedSkins.includes(skinId)) {
    CAMP.unlockedSkins.push(skinId);
    saveCamp();
  }
}

export function equipUnitWeapon(u, weaponId) {
  if (!u || !weaponId || !u.wps.includes(weaponId)) return;
  const idx = u.wps.indexOf(weaponId);
  if (idx > 0) {
    u.wps.splice(idx, 1);
    u.wps.unshift(weaponId);
  }
  u.eqWeapon = weaponId;
  const c = cu(u.name);
  c.eqWeapon = weaponId;
  saveCamp();
}

export function getEquippedWeaponId(u) {
  if (!u || !u.wps || !u.wps.length) return 'iron_sword';
  if (u.eqWeapon && u.wps.includes(u.eqWeapon)) return u.eqWeapon;
  const c = u.team === 'p' ? cu(u.name) : null;
  if (c && c.eqWeapon && u.wps.includes(c.eqWeapon)) return c.eqWeapon;
  return u.wps.find((id) => id !== 'heal') || u.wps[0];
}

export function saveCamp() {
  try {
    localStorage.setItem('hw_camp_v2', JSON.stringify(CAMP));
  } catch {
    // ignore
  }
}

export function getTrainLeft(chIndex = ctxState.CHI) {
  const used = (CAMP.trainUsed && CAMP.trainUsed[chIndex]) || 0;
  return Math.max(0, MAX_TRAIN_PER_CH - used);
}

export function useTrainCharge(chIndex = ctxState.CHI) {
  if (!CAMP.trainUsed) CAMP.trainUsed = {};
  CAMP.trainUsed[chIndex] = (CAMP.trainUsed[chIndex] || 0) + 1;
  saveCamp();
}

export function markFallen(name) {
  if (ctxState.MODE !== 'classic') return;
  if (!CAMP.fallen.includes(name)) {
    CAMP.fallen.push(name);
    saveCamp();
  }
}

export function resetFallenForNewRun() {
  CAMP.fallen = [];
  CAMP.trainUsed = {};
  saveCamp();
}

export function markRecruited(name) {
  if (!CAMP.recruited.includes(name)) {
    CAMP.recruited.push(name);
    saveCamp();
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
  for (const ew of c.extraWps || []) {
    if (!u.bw.includes(ew)) u.bw.push(ew);
    if (!u.wps.includes(ew)) u.wps.push(ew);
  }
  u.baseCls = u.cls;
  u.eq = [...c.eq];
  u.skin = c.skin || 0;
  u.outfit = c.outfit || 'auto';
  u.wup = { ...c.wup };
  if (c.cls && c.cls !== u.cls && COPT[u.name] && COPT[u.name].includes(c.cls)) {
    setClass(u, c.cls);
  }
  if (c.eqWeapon && u.wps.includes(c.eqWeapon)) {
    const idx = u.wps.indexOf(c.eqWeapon);
    if (idx > 0) {
      u.wps.splice(idx, 1);
      u.wps.unshift(c.eqWeapon);
    }
    u.eqWeapon = c.eqWeapon;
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
  const c = cu(u.name);
  if (PROMW[u.name] && !c.extraWps.includes(PROMW[u.name])) c.extraWps.push(PROMW[u.name]);
  if (c.outfit === 'auto' || c.outfit === 'trainee') {
    c.outfit = 'promoted';
    u.outfit = 'promoted';
  }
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

export function saveGlobalUnits(units) {
  if (!CAMP.partyGlobal) CAMP.partyGlobal = {};
  for (const u of units.filter((x) => x.team === 'p')) {
    if (ctxState.MODE === 'classic' && u.hp <= 0) continue;
    CAMP.partyGlobal[u.name] = { lv: u.lv, exp: u.exp, s: baseStats(u), prom: u.prom ? 1 : 0 };
    const c = cu(u.name);
    c.outfit = u.outfit || c.outfit || 'auto';
    c.wup = { ...(u.wup || {}) };
    c.eq = [...(u.eq || [])];
    c.eqWeapon = getEquippedWeaponId(u);
  }
  saveCamp();
}

export function saveParty(i) {
  if (!ctxState.S) return;
  const o = {};
  for (const u of ctxState.S.units.filter((u) => u.team === 'p')) {
    if (ctxState.MODE === 'classic' && u.hp <= 0) continue;
    o[u.name] = { lv: u.lv, exp: u.exp, s: baseStats(u), prom: u.prom ? 1 : 0 };
  }
  saveGlobalUnits(ctxState.S.units);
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
  const passives = (sp.bossPassives || [])
    .filter((k) => BOSS_PASSIVES[k])
    .map((k) => ({ id: k, ...BOSS_PASSIVES[k] }));
  const e = makeUnit({
    unitId: sp.unitId || t.unitId || sp.c,
    name: sp.name || t.n,
    cls: sp.cls || t.cls || sp.c,
    team: sp.team || 'e',
    x: sp.x,
    y: sp.y,
    lv,
    s: sp.s || grow(t.s, t.g, lv - t.lv),
    mov: sp.mov != null ? sp.mov : t.mov,
    wps: sp.w != null ? [...sp.w] : [...t.w],
    ai: sp.ai || 'charge',
    groupId: sp.groupId || null,
    chargeTurn: sp.chargeTurn || 0,
    vul: sp.vul || 0,
    eq: sp.eq ? [...sp.eq] : [],
    bossPassives: passives,
    boss: sp.boss,
    part: sp.part,
    look: sp.look || t.look,
    isCrystal: !!sp.isCrystal,
    crystalIdx: sp.crystalIdx != null ? sp.crystalIdx : null,
    escortTarget: sp.escortTarget || null,
    phase2Ready: !!sp.phase2Ready,
    phase2Done: false,
  });
  if (!e.isCrystal && e.team === 'e') {
    e.hp = e.mhp = Math.max(8, Math.round(e.mhp * DF.ehp));
    for (const k of ['str', 'mag']) if (e[k] > 0) e[k] = Math.max(1, e[k] + DF.eatk);
    e.spd = Math.max(0, e.spd + DF.espd);
    e.dex = Math.max(0, e.dex + DF.espd);
    e.def = Math.max(0, e.def + DF.edef);
    e.res = Math.max(0, e.res + DF.edef);
    if (DF.guard && e.ai === 'charge' && !e.boss && !sp.rf) e.ai = 'guard';
  }
  return e;
}

export function mkAllyFromTemplate(name, x, y, plv = 0, team = 'a') {
  const tpl = PL.find((p) => p.name === name) || RECRUIT_PL[name];
  if (!tpl) return null;
  const o = JSON.parse(JSON.stringify(tpl));
  const lvBoost = Math.max(0, plv);
  o.s = grow(o.s, o.gr, lvBoost);
  o.lv += lvBoost;
  const u = makeUnit({ ...o, team, x, y, vul: ctxState.DF.vul });
  applyCamp(u);
  if (!u.prom && u.lv >= PROM_LV) doPromote(u);
  return u;
}

export function buildPersistentRoster(minPlv = 0) {
  const prog = ctxState.PROG || 0;
  const templates = PL.filter(
    (p) => (p.joinCh || 0) <= prog || (CAMP.recruited && CAMP.recruited.includes(p.name))
  );
  if (CAMP.recruited && CAMP.recruited.includes('雷文') && RECRUIT_PL.雷文) {
    templates.push(RECRUIT_PL.雷文);
  }
  if (CAMP.recruited && CAMP.recruited.includes('扎哈德') && RECRUIT_PL.扎哈德) {
    templates.push(RECRUIT_PL.扎哈德);
  }
  const activeTemplates = templates.filter(
    (p) => p.lord || ctxState.MODE !== 'classic' || !(CAMP.fallen && CAMP.fallen.includes(p.name))
  );
  const gParty = CAMP.partyGlobal || {};
  return activeTemplates.map((p, i) => {
    const o = JSON.parse(JSON.stringify(p));
    const lvBoost = Math.max(0, minPlv - (p.joinCh || 0));
    o.s = grow(o.s, o.gr, lvBoost);
    o.lv += lvBoost;
    const saved = gParty[o.name];
    if (saved && (saved.lv >= o.lv || saved.prom)) {
      o.lv = Math.max(saved.lv, o.lv);
      o.exp = saved.exp || 0;
      o.s = saved.s.map((v, k) => Math.max(v, o.s[k]));
      if (saved.prom) {
        o.prom = 1;
        o.mov++;
        if (!o.wps.includes(PROMW[o.name])) o.wps.push(PROMW[o.name]);
      }
    }
    const x = EXTRA_W[o.name];
    if (x && ctxState.PROG >= x[0] && !o.wps.includes(x[1])) o.wps.push(x[1]);
    const u = makeUnit({ ...o, team: 'p', x: i, y: 0, vul: ctxState.DF.vul });
    applyCamp(u);
    if (!u.prom && u.lv >= PROM_LV) doPromote(u);
    return u;
  });
}

export function getPartyAvgLevel() {
  const us = buildPersistentRoster(0);
  if (!us.length) return 3;
  return us.reduce((s, u) => s + u.lv, 0) / us.length;
}

export function buildRoster() {
  resetUid();
  const CH = ctxState.CH;
  const CHI = ctxState.CHI;
  const DF = ctxState.DF;
  const ps = CH.ps;
  const party = loadParty(CHI);
  const gParty = CAMP.partyGlobal || {};
  ctxState.S_carry = 0;

  const isMain = !CH.isSide && !CH.isSkirmish;
  const mapAllyNames = new Set((CH.allies || []).map((a) => a.name));
  const allyRfNames = new Set((CH.allyRf || []).flatMap((r) => (r[1] || []).map((a) => a.name)));

  // Progressive Fire Emblem recruitment arc:
  // - Main chapters: include units with joinCh < CHI (or joinCh === 0), plus any units already recruited EXCEPT ones arriving on-map as green allies or turn-reinforcements this chapter!
  // - Side/Skirmish: include units joined up to PROG or side minJoinCh, plus recruited allies.
  const effectiveIdx = isMain ? CHI : Math.max(ctxState.PROG, CH.minJoinCh || 4);
  let templates = [];

  if (CH.forcedParty && CH.forcedParty.length) {
    for (const nm of CH.forcedParty) {
      const tpl = PL.find((p) => p.name === nm) || RECRUIT_PL[nm];
      if (tpl) templates.push(tpl);
    }
  } else {
    templates = PL.filter((p) => {
      if (mapAllyNames.has(p.name) || allyRfNames.has(p.name)) return false;
      const jc = p.joinCh || 0;
      if (isMain) {
        if (jc === 0) return true;
        return jc < CHI;
      }
      return jc <= effectiveIdx || (CAMP.recruited && CAMP.recruited.includes(p.name));
    });

    const wantRaven =
      (CAMP.recruited && CAMP.recruited.includes('雷文')) ||
      (CAMP.flags && CAMP.flags.recruitedRaven) ||
      (CH.includeRecruits && CH.includeRecruits.includes('雷文'));
    if (wantRaven && (!isMain || CHI >= 7) && RECRUIT_PL.雷文 && !mapAllyNames.has('雷文')) {
      templates.push(RECRUIT_PL.雷文);
    }
    const wantZahad =
      (CAMP.recruited && CAMP.recruited.includes('扎哈德')) ||
      (CAMP.flags && CAMP.flags.recruitedZahad) ||
      (CH.includeRecruits && CH.includeRecruits.includes('扎哈德'));
    if (wantZahad && (!isMain || CHI >= 9) && RECRUIT_PL.扎哈德 && !mapAllyNames.has('扎哈德')) {
      templates.push(RECRUIT_PL.扎哈德);
    }
  }

  // Chapter 7 special branch: if player chose to confine Julian (`flags.trustedJulian === false`), Julian sits out Ch7!
  if (CH.id === 'ch7' && CAMP.flags && CAMP.flags.trustedJulian === false) {
    templates = templates.filter((p) => p.name !== '尤利安');
  }

  const activeTemplates = templates.filter(
    (p) => p.lord || ctxState.MODE !== 'classic' || !(CAMP.fallen && CAMP.fallen.includes(p.name))
  );

  const P = activeTemplates.map((p, i) => {
    const o = JSON.parse(JSON.stringify(p));
    const lvBoost = Math.max(0, (CH.plv || 0) - Math.min(4, p.joinCh || 0));
    o.s = grow(o.s, o.gr, lvBoost);
    o.lv += lvBoost;
    const c =
      gParty[o.name] && (!party || !party[o.name] || gParty[o.name].lv >= party[o.name].lv)
        ? gParty[o.name]
        : party && party[o.name];
    if (c && (c.lv >= o.lv || c.prom)) {
      o.lv = Math.max(c.lv, o.lv);
      o.exp = c.exp || 0;
      o.s = c.s.map((v, k) => Math.max(v, o.s[k]));
      ctxState.S_carry = 1;
      if (c.prom) {
        o.prom = 1;
        o.mov++;
        if (!o.wps.includes(PROMW[o.name])) o.wps.push(PROMW[o.name]);
      }
    }
    const x = EXTRA_W[o.name];
    if (x && Math.max(CHI, ctxState.PROG) >= x[0] && !o.wps.includes(x[1])) o.wps.push(x[1]);
    const spawn = ps[i] || ps[ps.length - 1];
    const u = makeUnit({ ...o, team: 'p', x: spawn[0], y: spawn[1], vul: DF.vul });
    applyCamp(u);
    if (!u.prom && u.lv >= PROM_LV) doPromote(u);
    return u;
  });

  // Green / neutral battlefield allies waiting to be recruited via Talk (e.g. Ch1 Leon, Ch2 Julian & Cecilia)
  const A = (CH.allies || [])
    .map((al) => mkAllyFromTemplate(al.name, al.x, al.y, al.lvBoost || 0, 'a'))
    .filter(Boolean);

  return [...P, ...A, ...CH.en.map(mkEnemy)];
}
