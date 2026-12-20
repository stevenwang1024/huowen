import { SUPPORTS, SUPPORT_THRESHOLDS, SUPPORT_RANK_NAMES, SUPPORT_BONUSES, pairKey } from '../../data/supports.js';
import { ctxState, md, alive } from './state.js';
import { getCamp, saveCamp } from './camp.js';

const SUPPORT_MAP = new Map(SUPPORTS.map((s) => [pairKey(s.pair[0], s.pair[1]), s]));

function ensureSupStore() {
  const CAMP = getCamp();
  if (!CAMP.sup) CAMP.sup = {};
  for (const s of SUPPORTS) {
    const k = pairKey(s.pair[0], s.pair[1]);
    if (!CAMP.sup[k]) {
      CAMP.sup[k] = { pts: s.initPts || 0, rank: 0 };
    }
  }
  return CAMP.sup;
}

export function getSupportEntry(nameA, nameB) {
  const k = pairKey(nameA, nameB);
  if (!SUPPORT_MAP.has(k)) return null;
  const store = ensureSupStore();
  return store[k];
}

export function getSupportRank(nameA, nameB) {
  const e = getSupportEntry(nameA, nameB);
  return e ? e.rank : 0;
}

export function addSupportPoints(nameA, nameB, delta = 8) {
  const k = pairKey(nameA, nameB);
  if (!SUPPORT_MAP.has(k)) return null;
  const store = ensureSupStore();
  const entry = store[k];
  const prevNext = nextUnlockableRank(entry);
  entry.pts = Math.min(100, (entry.pts || 0) + delta);
  const nowNext = nextUnlockableRank(entry);
  saveCamp();
  if (nowNext && nowNext !== prevNext) {
    return { pair: k, rank: nowNext, rankName: SUPPORT_RANK_NAMES[nowNext] };
  }
  return null;
}

export function nextUnlockableRank(entry) {
  if (!entry || entry.rank >= 3) return 0;
  const targetRank = entry.rank + 1;
  return entry.pts >= SUPPORT_THRESHOLDS[targetRank] ? targetRank : 0;
}

export function unlockSupportRank(nameA, nameB, rank) {
  const entry = getSupportEntry(nameA, nameB);
  if (!entry) return false;
  if (rank > entry.rank && rank <= 3 && entry.pts >= SUPPORT_THRESHOLDS[rank]) {
    entry.rank = rank;
    saveCamp();
    return true;
  }
  return false;
}

export function getSupportsForUnit(unitName) {
  const store = ensureSupStore();
  const list = [];
  for (const s of SUPPORTS) {
    if (!s.pair.includes(unitName)) continue;
    const partner = s.pair[0] === unitName ? s.pair[1] : s.pair[0];
    const k = pairKey(s.pair[0], s.pair[1]);
    const st = store[k];
    const unlockable = nextUnlockableRank(st);
    const nextGoal = st.rank < 3 ? SUPPORT_THRESHOLDS[st.rank + 1] : SUPPORT_THRESHOLDS[3];
    list.push({
      key: k,
      partner,
      title: s.title,
      pts: st.pts,
      rank: st.rank,
      rankName: SUPPORT_RANK_NAMES[st.rank] || '—',
      unlockable,
      unlockableName: unlockable ? SUPPORT_RANK_NAMES[unlockable] : '',
      nextGoal,
      scenes: s.scenes,
    });
  }
  return list;
}

/* Compute active in-battle support combat bonuses for unit u at (ux, uy) from bonded allies within 3 tiles */
export function supportBonusFor(u, ux = u.x, uy = u.y) {
  if (!u || u.team !== 'p' || !ctxState.S) return { hit: 0, avo: 0, crit: 0, partners: [] };
  ensureSupStore();
  let hit = 0;
  let avo = 0;
  let crit = 0;
  const partners = [];
  for (const ally of alive()) {
    if (ally.team !== 'p' || ally === u) continue;
    if (md(ux, uy, ally.x, ally.y) > 3) continue;
    const r = getSupportRank(u.name, ally.name);
    if (r > 0) {
      const b = SUPPORT_BONUSES[r];
      hit += b.hit;
      avo += b.avo;
      crit += b.crit;
      partners.push(`${ally.name}(${SUPPORT_RANK_NAMES[r]})`);
    }
  }
  return {
    hit: Math.min(30, hit),
    avo: Math.min(30, avo),
    crit: Math.min(20, crit),
    partners,
  };
}

/* Award support points to nearby allies (within 3 tiles) after combat or healing */
export function accrueNearbySupport(actor, delta = 8, onUnlock) {
  if (!actor || actor.team !== 'p' || !ctxState.S) return;
  for (const ally of alive()) {
    if (ally.team !== 'p' || ally === actor) continue;
    if (md(actor.x, actor.y, ally.x, ally.y) <= 3) {
      const res = addSupportPoints(actor.name, ally.name, delta);
      if (res && onUnlock) onUnlock(actor, ally, res);
    }
  }
}
