import assetManifest from 'virtual:asset-manifest';
import { TS, SC, TEAM, SKIN } from '../../data/constants.js';
import { WP } from '../../data/weapons.js';
import { CHS } from '../../data/chapters.js';
import { PN, CN, NPC, CANON_ID, artOf, canonIdOf } from '../../data/units.js';
import { mtOf } from '../engine/state.js';

export const IMG = {};
export const EXPR_IMG = new Map(); // cache key `${id}_${expr}` -> HTMLImageElement | null
export const pcache = {};
export const scache = {};

const availableImages = new Set(assetManifest.images || []);
const availablePortraits = new Set(assetManifest.portraits || []);

export const VALID_EXPRS = ['normal', 'angry', 'sad', 'happy', 'surprised', 'hurt'];

/* Aspect-preserving bottom-aligned draw helper so 512x640 portraits never stretch on 416x512 canvases */
export function drawPortraitFit(g, im, W, H) {
  const sw = im.naturalWidth || im.width || W;
  const sh = im.naturalHeight || im.height || H;
  if (!sw || !sh) return;
  const scale = Math.min(W / sw, H / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = (W - dw) / 2;
  const dy = H - dh;
  g.drawImage(im, dx, dy, dw, dh);
}

export function loadAssets(onProgress) {
  const keys = [
    'title',
    ...CHS.map((c) => c.img),
    ...[...Object.values(PN), ...Object.values(CN)].flatMap((k) => ['p_' + k, 's_' + k]),
    ...Object.values(PN).flatMap((k) => ['pp_' + k, 'ps_' + k, 'pa_' + k]),
    ...['raymond', 'morgan', 'sieg', 'hed', 'sephia'].map((k) => 'p_' + k),
    ...['night', 'village', 'camp', 'ford', 'snow', 'desert', 'castle', 'dawn'].map((k) => 'bg_' + k),
  ];
  const rawKeys = [...new Set(keys)];
  // Only request base images present in the build/dev manifest so missing optional variants never 404 on static hosts
  const uniqueKeys = availableImages.size ? rawKeys.filter((k) => availableImages.has(k)) : rawKeys;
  // Eagerly preload core expressions (normal, angry, hurt) for all manifest portraits so unit HUD/camp/cut-ins are instant
  const eagerPortraits = [...availablePortraits].filter((k) =>
    k.endsWith('_normal') || k.endsWith('_angry') || k.endsWith('_hurt')
  );
  const total = uniqueKeys.length + eagerPortraits.length;
  let n = 0;

  const jobs = [
    ...uniqueKeys.map((k) => () =>
      new Promise((res) => {
        const im = new Image();
        im.onload = () => {
          IMG[k] = im;
          onProgress(++n, total);
          res();
        };
        im.onerror = () => {
          onProgress(++n, total);
          res();
        };
        im.src = 'assets/img/' + k + '.webp';
      })
    ),
    ...eagerPortraits.map((pk) => () =>
      new Promise((res) => {
        const im = new Image();
        im.onload = () => {
          EXPR_IMG.set(pk, im);
          onProgress(++n, total);
          res();
        };
        im.onerror = () => {
          onProgress(++n, total);
          res();
        };
        im.src = `assets/img/portraits/${pk}.webp`;
      })
    ),
  ];

  // Bounded concurrency prevents HTTP/2 CDN burst throttling (e.g. GitHub Pages 503s) while staying fast
  const CONCURRENCY = 16;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      await job();
    }
  });
  return Promise.all(workers);
}

/* Lazy-load multi-expression portrait assets per chapter.
 * Looks up `assets/img/portraits/<canonId>_<expr>.webp` and `<legacyId>_<expr>.webp`.
 * Falls back seamlessly to `assets/img/p_<legacyId>.webp`.
 */

export async function preloadExpressionPortrait(whoName, expr = 'normal') {
  if (!whoName) return null;
  const e = VALID_EXPRS.includes(expr) ? expr : 'normal';
  const clean = whoName.split(' ').pop();
  const canon = CANON_ID[clean] || canonIdOf(clean);
  const legacy = PN[clean] || NPC[clean];
  const canonKey = canon ? `${canon}_${e}` : null;
  if (canonKey && EXPR_IMG.has(canonKey)) return EXPR_IMG.get(canonKey);
  const cleanKey = `${clean}_${e}`;
  if (EXPR_IMG.has(cleanKey)) return EXPR_IMG.get(cleanKey);

  // Check build/dev asset manifest first so missing optional portraits cause zero 404 noise
  const candidates = [];
  if (canon && availablePortraits.has(`${canon}_${e}`)) {
    candidates.push([`${canon}_${e}`, `assets/img/portraits/${canon}_${e}.webp`]);
  }
  if (legacy && legacy !== canon && availablePortraits.has(`${legacy}_${e}`)) {
    candidates.push([`${legacy}_${e}`, `assets/img/portraits/${legacy}_${e}.webp`]);
  }

  for (const [k, url] of candidates) {
    const im = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    if (im) {
      EXPR_IMG.set(k, im);
      EXPR_IMG.set(cleanKey, im);
      return im;
    }
  }
  EXPR_IMG.set(cleanKey, null);
  return null;
}

export async function preloadChapterExpressions(lines) {
  if (!lines || !lines.length) return;
  const pairs = new Set();
  for (const ln of lines) {
    if (Array.isArray(ln) && ln[0]) {
      const who = ln[0];
      const expr = ln[2] || 'normal';
      pairs.add(`${who}|||${expr}`);
    }
  }
  await Promise.all(
    [...pairs].map((p) => {
      const [who, expr] = p.split('|||');
      return preloadExpressionPortrait(who, expr);
    })
  );
}

export function getExpressionPortraitSync(whoName, expr = 'normal') {
  if (!whoName) return null;
  const e = VALID_EXPRS.includes(expr) ? expr : 'normal';
  const clean = whoName.split(' ').pop();
  const canon = CANON_ID[clean] || canonIdOf(clean);
  if (canon) {
    const cHit = EXPR_IMG.get(`${canon}_${e}`) || EXPR_IMG.get(`${canon}_normal`);
    if (cHit) return cHit;
  }
  const hit = EXPR_IMG.get(`${clean}_${e}`) || EXPR_IMG.get(`${clean}_normal`);
  if (hit) return hit;
  // Fallback to base portrait p_<legacyId>.webp
  const legacy = PN[clean] || NPC[clean];
  if (legacy && IMG['p_' + legacy]) return IMG['p_' + legacy];
  return null;
}

export function shade(hex, p) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const f = p < 0 ? 0 : 255;
  const t = Math.abs(p);
  r = Math.round((f - r) * t + r);
  g = Math.round((f - g) * t + g);
  b = Math.round((f - b) * t + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

export function recolor(g, w, h, sk) {
  const S0 = SKIN[sk];
  if (!S0 || (!S0.h && !S0.dark && !S0.silver)) return;
  try {
    const id = g.getImageData(0, 0, w, h);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 10) continue;
      const r = d[i] / 255;
      const gg = d[i + 1] / 255;
      const b = d[i + 2] / 255;
      const mx = Math.max(r, gg, b);
      const mn = Math.min(r, gg, b);
      const l = (mx + mn) / 2;
      const dl = mx - mn;
      let s = dl ? dl / (1 - Math.abs(2 * l - 1)) : 0;
      let hh = 0;
      if (dl) {
        hh = mx === r ? ((gg - b) / dl) % 6 : mx === gg ? (b - r) / dl + 2 : (r - gg) / dl + 4;
        hh *= 60;
        if (hh < 0) hh += 360;
      }
      const skin = hh >= 4 && hh <= 48 && s > 0.06 && l > 0.5;
      if (skin) continue;
      let L = l;
      if (S0.h) {
        if (s < 0.2) continue;
        const k = Math.min(1, (s - 0.2) / 0.15);
        hh = (hh + S0.h * k + 360) % 360;
      } else if (S0.dark) {
        L = l * (0.58 + 0.2 * l * l);
        s *= 0.85;
      } else {
        s *= 0.12;
        L = l * 0.85 + 0.12;
      }
      const C = (1 - Math.abs(2 * L - 1)) * s;
      const X0 = C * (1 - Math.abs(((hh / 60) % 2) - 1));
      const m = L - C / 2;
      const seg = Math.floor(hh / 60) % 6;
      const [R, G, B] = [
        [C, X0, 0],
        [X0, C, 0],
        [0, C, X0],
        [0, X0, C],
        [X0, 0, C],
        [C, 0, X0],
      ][seg];
      d[i] = (R + m) * 255;
      d[i + 1] = (G + m) * 255;
      d[i + 2] = (B + m) * 255;
    }
    g.putImageData(id, 0, 0);
  } catch {
    // ignore
  }
}

export const skinKey = (u) => (u.skin ? 's' + u.skin : '');

export function clearArt(u) {
  for (const c of [scache, pcache]) {
    for (const k in c) if (k.startsWith(u.id)) delete c[k];
  }
}

export function clearAllArtCache() {
  for (const k in scache) delete scache[k];
  for (const k in pcache) delete pcache[k];
}

export function drawPortrait(g, u, W, H, expr = 'normal') {
  const L = u.look;
  const tc = TEAM[u.team];
  g.save();
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, tc.bg[0]);
  bg.addColorStop(1, tc.bg[1]);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  const cx = W * 0.5;
  const fy = H * 0.42;
  const fs = W * 0.2;
  const skin = u.boss ? '#e6c9b0' : '#f6dcc6';

  g.fillStyle = shade(L.hair, -0.12);
  if (L.style === 1 && L.acc !== 'hood') {
    g.beginPath();
    g.moveTo(cx - fs * 1.25, fy - fs * 0.4);
    g.quadraticCurveTo(cx - fs * 1.6, fy + fs * 2, cx - fs * 1.3, fy + fs * 2.6);
    g.lineTo(cx + fs * 1.3, fy + fs * 2.6);
    g.quadraticCurveTo(cx + fs * 1.6, fy + fs * 2, cx + fs * 1.25, fy - fs * 0.4);
    g.fill();
  }
  if (L.style === 2) {
    g.beginPath();
    g.ellipse(cx + fs * 1.25, fy + fs * 0.4, fs * 0.45, fs * 1.3, -0.3, 0, 7);
    g.fill();
  }
  if (L.acc === 'hood') {
    g.fillStyle = '#f6f2ea';
    g.beginPath();
    g.ellipse(cx, fy, fs * 1.55, fs * 1.75, 0, 0, 7);
    g.fill();
  }

  const ar = L.armor;
  g.fillStyle = tc.c;
  g.beginPath();
  g.moveTo(cx - W * 0.48, H);
  g.quadraticCurveTo(cx - W * 0.42, H * 0.74, cx - fs * 0.8, H * 0.72);
  g.lineTo(cx + fs * 0.8, H * 0.72);
  g.quadraticCurveTo(cx + W * 0.42, H * 0.74, cx + W * 0.48, H);
  g.fill();
  g.fillStyle = ar;
  g.beginPath();
  g.moveTo(cx - W * 0.4, H);
  g.quadraticCurveTo(cx - W * 0.36, H * 0.76, cx - fs * 0.7, H * 0.73);
  g.lineTo(cx + fs * 0.7, H * 0.73);
  g.quadraticCurveTo(cx + W * 0.36, H * 0.76, cx + W * 0.4, H);
  g.fill();
  g.fillStyle = shade(skin, -0.12);
  g.fillRect(cx - fs * 0.32, fy + fs * 0.8, fs * 0.64, fs * 1.1);
  g.fillStyle = skin;
  g.beginPath();
  g.moveTo(cx - fs, fy - fs * 0.2);
  g.quadraticCurveTo(cx - fs * 0.98, fy + fs * 0.85, cx, fy + fs * 1.22);
  g.quadraticCurveTo(cx + fs * 0.98, fy + fs * 0.85, cx + fs, fy - fs * 0.2);
  g.arc(cx, fy - fs * 0.2, fs, 0, Math.PI, true);
  g.fill();

  const stern = u.team === 'e' || expr === 'angry';
  for (const s of [-1, 1]) {
    const ex = cx + s * fs * 0.42;
    const ey = fy + fs * 0.22;
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(ex, ey, fs * 0.24, fs * (stern ? 0.15 : expr === 'surprised' ? 0.25 : 0.21), 0, 0, 7);
    g.fill();
    g.fillStyle = L.eye;
    g.beginPath();
    g.ellipse(ex + s * fs * 0.02, ey + fs * 0.02, fs * 0.15, fs * (stern ? 0.15 : 0.19), 0, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(ex - fs * 0.04, ey - fs * 0.06, fs * 0.05, 0, 7);
    g.fill();
  }
  g.strokeStyle = '#9a5048';
  g.lineWidth = fs * 0.05;
  g.beginPath();
  if (stern || expr === 'sad' || expr === 'hurt') {
    g.moveTo(cx - fs * 0.18, fy + fs * 0.86);
    g.quadraticCurveTo(cx, fy + fs * 0.78, cx + fs * 0.18, fy + fs * 0.86);
  } else if (expr === 'happy') {
    g.moveTo(cx - fs * 0.18, fy + fs * 0.8);
    g.quadraticCurveTo(cx, fy + fs * 0.96, cx + fs * 0.18, fy + fs * 0.8);
  } else {
    g.moveTo(cx - fs * 0.15, fy + fs * 0.82);
    g.quadraticCurveTo(cx, fy + fs * 0.9, cx + fs * 0.15, fy + fs * 0.82);
  }
  g.stroke();

  g.fillStyle = L.hair;
  g.beginPath();
  g.ellipse(cx, fy - fs * 0.38, fs * 1.13, fs * 0.95, 0, Math.PI, 0);
  g.fill();
  g.restore();
}

export function portrait(u, bare = false, expr = 'normal') {
  const e = VALID_EXPRS.includes(expr) ? expr : 'normal';
  const exprImg = getExpressionPortraitSync(u.name, e);
  const key = u.id + (bare ? 'b' : '') + skinKey(u) + (u.prom ? 'P' : '') + '_' + e + (exprImg ? 'E' : '');
  if (!pcache[key]) {
    const c = document.createElement('canvas');
    c.width = 416;
    c.height = 512;
    const g = c.getContext('2d');
    const im =
      exprImg ||
      (u.prom && IMG['pp_' + artOf(u)]) ||
      IMG['p_' + (u.part || artOf(u))] ||
      IMG['p_' + artOf(u)];
    if (im) {
      if (!bare) {
        const tc = TEAM[u.team];
        const bg = g.createLinearGradient(0, 0, 0, 512);
        bg.addColorStop(0, tc.bg[0]);
        bg.addColorStop(1, tc.bg[1]);
        g.fillStyle = bg;
        g.fillRect(0, 0, 416, 512);
      }
      if (u.team === 'e') {
        g.translate(416, 0);
        g.scale(-1, 1);
      }
      if (u.skin && !bare) {
        const t = document.createElement('canvas');
        t.width = 416;
        t.height = 512;
        const tg = t.getContext('2d');
        drawPortraitFit(tg, im, 416, 512);
        recolor(tg, 416, 512, u.skin);
        g.drawImage(t, 0, 0);
      } else {
        drawPortraitFit(g, im, 416, 512);
        if (u.skin) recolor(g, 416, 512, u.skin);
      }
    } else {
      g.scale(416 / 200, 512 / 250);
      drawPortrait(g, u, 200, 250, e);
    }
    pcache[key] = c;
  }
  return pcache[key];
}

export function sprite(u, grey) {
  const pa = u.pose && u.prom && IMG['pa_' + artOf(u)];
  const key = u.id + (grey ? 'g' : '') + skinKey(u) + (u.prom ? 'P' : '') + (pa ? 'A' : '');
  if (scache[key]) return scache[key];
  const im = pa || (u.prom && IMG['ps_' + artOf(u)]) || IMG['s_' + artOf(u)];
  if (im) {
    const c = document.createElement('canvas');
    c.width = c.height = 192;
    const g = c.getContext('2d');
    if (u.team === 'e') {
      g.translate(192, 0);
      g.scale(-1, 1);
    }
    g.drawImage(im, 0, 0);
    c._sz = 64;
    if (u.skin) recolor(g, 192, 192, u.skin);
    if (grey) {
      try {
        const id = g.getImageData(0, 0, 192, 192);
        const d = id.data;
        for (let i = 0; i < d.length; i += 4) {
          const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
          d[i] = d[i + 1] = d[i + 2] = l * 0.75 + 15;
        }
        g.putImageData(id, 0, 0);
      } catch {
        c._dim = 1;
      }
    }
    return (scache[key] = c);
  }

  // Fallback procedural 2D sprite if webp not loaded
  const c = document.createElement('canvas');
  c.width = TS * SC;
  c.height = TS * SC;
  const g = c.getContext('2d');
  g.scale(SC, SC);
  const L = u.look;
  const tc = TEAM[u.team].c;
  const m = mtOf(u);
  const w = WP[u.wps.find((i) => i !== 'heal') || u.wps[0]];
  if (u.team === 'e') {
    g.translate(TS, 0);
    g.scale(-1, 1);
  }
  const mount = m === 'cav' || m === 'fly';
  const ry = mount ? -8 : 0;
  g.fillStyle = tc;
  g.fillRect(16, 22 + ry, 16, 16);
  g.fillStyle = '#f6dcc6';
  g.beginPath();
  g.arc(24, 15 + ry, 7, 0, 7);
  g.fill();
  g.fillStyle = L.hair;
  g.beginPath();
  g.arc(24, 13 + ry, 7.5, Math.PI, 0);
  g.fill();
  if (w && w.t === 'sword') {
    g.strokeStyle = '#e8eef4';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(32, 28 + ry);
    g.lineTo(40, 14 + ry);
    g.stroke();
  }
  return (scache[key] = c);
}
