import { TER0, THEME, DIFF, GAME_MODES, SK, TS } from '../../data/constants.js';
import { CHS } from '../../data/chapters.js';
import { CLS } from '../../data/skills.js';
import { WP } from '../../data/weapons.js';

/* Mutable runtime context shared cleanly across engine / render / ui modules */
export const ctxState = {
  S: null,
  CH: null,
  CHI: 0,
  DF: DIFF.normal,
  DK: 'normal',
  MODE: 'classic',
  COLS: 16,
  ROWS: 11,
  MAP: [],
  TER: {},
  T: 0,
  AF: 1,
  S_carry: 0,
  NOART: false,
  PROG: 0,
  SELCH: 0,
  use3D: true,
  HAS3D: true,
  vnOn: false,
};

try {
  ctxState.PROG = +localStorage.getItem('hw_prog') || 0;
  const savedDiff = localStorage.getItem('hw_diff') || 'normal';
  if (DIFF[savedDiff]) {
    ctxState.DK = savedDiff;
    ctxState.DF = DIFF[savedDiff];
  }
  const savedMode = localStorage.getItem('hw_mode') || 'classic';
  if (GAME_MODES[savedMode]) {
    ctxState.MODE = savedMode;
  }
} catch {
  // ignore
}
ctxState.SELCH = Math.min(ctxState.PROG, CHS.length - 1);

export function setGameMode(mode) {
  if (!GAME_MODES[mode]) return;
  ctxState.MODE = mode;
  try {
    localStorage.setItem('hw_mode', mode);
  } catch {
    // ignore
  }
}

export function saveProg(n) {
  if (n > ctxState.PROG) {
    ctxState.PROG = Math.min(n, CHS.length - 1);
    try {
      localStorage.setItem('hw_prog', String(ctxState.PROG));
    } catch {
      // ignore
    }
  }
}

export function setDifficulty(dk) {
  if (!DIFF[dk]) return;
  ctxState.DK = dk;
  ctxState.DF = DIFF[dk];
  try {
    localStorage.setItem('hw_diff', dk);
  } catch {
    // ignore
  }
}

export function setChapter(iOrObj) {
  let ch;
  if (typeof iOrObj === 'object' && iOrObj !== null) {
    ch = iOrObj;
    ctxState.CHI = ch.chIndex != null ? ch.chIndex : ctxState.PROG;
  } else {
    ctxState.CHI = iOrObj;
    ch = CHS[iOrObj];
  }
  ctxState.CH = ch;
  ctxState.MAP.length = 0;
  for (const r of ch.map) ctxState.MAP.push(r.split(''));
  ctxState.ROWS = ch.rows || ctxState.MAP.length;
  ctxState.COLS = ch.cols || (ctxState.MAP[0] ? ctxState.MAP[0].length : 16);
  const th = THEME[ch.theme] || THEME.grass;
  for (const k in TER0) {
    ctxState.TER[k] = { ...TER0[k], n: (th.names && th.names[k]) || TER0[k].n };
  }
}

/* Dynamic grid coordinate utilities (zero hardcoded COLS/ROWS) */
export const getCols = () => ctxState.COLS;
export const getRows = () => ctxState.ROWS;
export const K = (x, y) => y * ctxState.COLS + x;
export const KX = (k) => k % ctxState.COLS;
export const KY = (k) => Math.floor(k / ctxState.COLS);
export const inb = (x, y) => x >= 0 && y >= 0 && x < ctxState.COLS && y < ctxState.ROWS;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const wait = (ms) => sleep(ms * ctxState.AF);
export const md = (a, b, c, d) => Math.abs(a - c) + Math.abs(b - d);
export const eo = (k) => 1 - (1 - k) ** 3;

export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function tween(ms, f) {
  const dur = ms * ctxState.AF;
  return new Promise((r) => {
    const t0 = performance.now();
    const step = () => {
      const k = dur <= 0 ? 1 : Math.min(1, (performance.now() - t0) / dur);
      f(k);
      k < 1 ? requestAnimationFrame(step) : r();
    };
    step();
  });
}

export const st = (a) => Object.fromEntries(SK.map((k, i) => [k, a[i]]));
export const grow = (s, g, n) => s.map((v, i) => v + Math.round((g[i] * n) / 100));

let uidCounter = 0;
export function resetUid() {
  uidCounter = 0;
}
export function makeUnit(o) {
  const s = st(o.s);
  return Object.assign(
    { id: 'u' + uidCounter++, exp: 0, done: false, vul: 0, ai: 'charge', gr: null, ...s, mhp: s.hp },
    o,
    { s: undefined }
  );
}

export const alive = () => (ctxState.S ? ctxState.S.units.filter((u) => u.hp > 0) : []);
export const unitAt = (x, y) => (ctxState.S ? ctxState.S.units.find((u) => u.hp > 0 && u.x === x && u.y === y) : null);
export const mtOf = (u) => CLS[u.cls].mt;
export const terAt = (x, y) => ctxState.TER[ctxState.MAP[y][x]];
export const tch = (x, y) => ctxState.MAP[clamp(y, 0, ctxState.ROWS - 1)][clamp(x, 0, ctxState.COLS - 1)];
export const wps = (u) => u.wps.map((id) => WP[id]);
export const atkW = (u) => wps(u).filter((w) => w.t !== 'staff');
export const inR = (w, d) => d >= w.r[0] && d <= w.r[1];

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function floatText(u, s, c, big) {
  if (!ctxState.S) return;
  ctxState.S.fl.push({ x: u.x * TS + TS / 2, y: u.y * TS + 6, s, c, big, t: ctxState.T });
}

export const phaseBgm = (ph) =>
  ctxState.CH && (ctxState.CH.id === 'ch12' || ctxState.CH.id === 'ch4' || (ctxState.S && ctxState.S.bossBgm))
    ? 'boss'
    : ph === 'player'
      ? 'player'
      : 'enemy';
