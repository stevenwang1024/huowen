import { TS, SC, THEME, TEAM } from '../../data/constants.js';
import { ctxState, inb, rng } from '../engine/state.js';
import { IMG, sprite } from '../ui/assets.js';
import { drawOverlay, drawFX, drawFloaters, drawScreenFX, shakeOff } from './fx2d.js';

export const terrCanvas = document.createElement('canvas');

const isW = (x, y) => inb(x, y) && (ctxState.MAP[y][x] === 'W' || ctxState.MAP[y][x] === 'B');

function paintTile(g, x, y, c, r) {
  const px = x * TS;
  const py = y * TS;
  const theme = ctxState.CH.theme;
  const th = THEME[theme] || THEME.grass;

  if (c === 'W' || c === 'B') {
    g.fillStyle = '#4f88b3';
    g.fillRect(px, py, TS, TS);
    const gr = g.createLinearGradient(px, py, px, py + TS);
    gr.addColorStop(0, '#6fa3c7');
    gr.addColorStop(0.5, '#477fab');
    gr.addColorStop(1, '#6fa3c7');
    g.fillStyle = gr;
    g.fillRect(px, py, TS, TS);
    g.fillStyle = '#c9b98a';
    if (!isW(x, y - 1)) g.fillRect(px, py, TS, 4);
    if (!isW(x, y + 1)) g.fillRect(px, py + TS - 4, TS, 4);
    if (c === 'B') {
      g.fillStyle = '#5a3e22';
      g.fillRect(px + 6, py - 3, 36, TS + 6);
      g.fillStyle = '#a87d4a';
      g.fillRect(px + 8, py - 3, 32, TS + 6);
      g.strokeStyle = '#6a4a28';
      g.lineWidth = 1;
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.moveTo(px + 8, py - 1 + i * 6);
        g.lineTo(px + 40, py - 1 + i * 6);
        g.stroke();
      }
      g.fillStyle = '#4a321a';
      g.fillRect(px + 6, py - 3, 3, TS + 6);
      g.fillRect(px + 39, py - 3, 3, TS + 6);
    }
    return;
  }
  if (c === '#' || c === 'S' || c === 'G') {
    g.fillStyle = c === '#' ? '#8f8b82' : '#c2b9a6';
    g.fillRect(px, py, TS, TS);
    if (c === '#') {
      g.strokeStyle = '#5d5a54';
      g.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(px, py + i * 12);
        g.lineTo(px + TS, py + i * 12);
        g.stroke();
        for (let j = 0; j < 3; j++) {
          const ox = (i % 2) * 8 + j * 16;
          g.beginPath();
          g.moveTo(px + ox, py + i * 12);
          g.lineTo(px + ox, py + i * 12 + 12);
          g.stroke();
        }
      }
      g.fillStyle = 'rgba(255,255,255,.18)';
      g.fillRect(px, py, TS, 5);
      g.fillStyle = 'rgba(0,0,0,.15)';
      g.fillRect(px, py + TS - 5, TS, 5);
    } else {
      g.strokeStyle = 'rgba(90,80,60,.35)';
      g.strokeRect(px + 0.5, py + 0.5, 23, 23);
      g.strokeRect(px + 24.5, py + 0.5, 23, 23);
      g.strokeRect(px + 0.5, py + 24.5, 23, 23);
      g.strokeRect(px + 24.5, py + 24.5, 23, 23);
    }
    if (c === 'G') {
      g.fillStyle = '#8e2a2a';
      g.fillRect(px + 14, py, 20, TS);
      g.fillStyle = '#b88a2e';
      g.fillRect(px + 10, py + 4, 28, 26);
      g.fillStyle = '#7a1f2a';
      g.fillRect(px + 14, py + 8, 20, 22);
      g.fillStyle = '#e6c26a';
      g.beginPath();
      g.arc(px + 24, py + 6, 5, 0, 7);
      g.fill();
    }
    return;
  }
  if (c === 'D') {
    g.fillStyle = '#d8b878';
    g.fillRect(px, py, TS, TS);
    g.strokeStyle = 'rgba(150,110,50,.35)';
    g.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const yy = py + 10 + i * 13 + r() * 4;
      g.beginPath();
      g.moveTo(px + 2, yy);
      g.quadraticCurveTo(px + 24, yy - 6, px + 46, yy);
      g.stroke();
    }
    return;
  }
  if (c === 'P') {
    g.fillStyle = theme === 'desert' ? '#cdb48a' : '#b5ad9c';
    g.fillRect(px, py, TS, TS);
    g.strokeStyle = 'rgba(90,80,60,.3)';
    g.strokeRect(px + 0.5, py + 0.5, TS - 1, TS - 1);
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.beginPath();
    g.ellipse(px + 27, py + 30, 13, 8, 0, 0, 7);
    g.fill();
    g.fillStyle = '#8f8676';
    g.beginPath();
    g.arc(px + 24, py + 24, 12, 0, 7);
    g.fill();
    g.fillStyle = '#d6ccb6';
    g.beginPath();
    g.arc(px + 22, py + 22, 10, 0, 7);
    g.fill();
    return;
  }
  if (c === 'R') {
    g.fillStyle = th.base;
    g.fillRect(px, py, TS, TS);
    g.fillStyle = '#3a322d';
    g.beginPath();
    g.ellipse(px + 24, py + 28, 18, 12, 0, 0, 7);
    g.fill();
    g.strokeStyle = '#1c1816';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(px + 12, py + 32);
    g.lineTo(px + 22, py + 16);
    g.moveTo(px + 26, py + 18);
    g.lineTo(px + 36, py + 34);
    g.stroke();
    g.fillStyle = '#ff6a2b';
    g.beginPath();
    g.arc(px + 24, py + 26, 4, 0, 7);
    g.fill();
    return;
  }
  if (c === 'C' || c === 'c') {
    g.fillStyle = '#b9b09e';
    g.fillRect(px, py, TS, TS);
    g.fillStyle = c === 'C' ? '#8c5628' : '#5e4630';
    g.fillRect(px + 12, py + 18, 24, 16);
    g.strokeStyle = c === 'C' ? '#e8c456' : '#7a7a7a';
    g.lineWidth = 2;
    g.strokeRect(px + 12, py + 18, 24, 16);
    g.fillStyle = c === 'C' ? '#ffe072' : '#444';
    g.fillRect(px + 21, py + 23, 6, 5);
    return;
  }
  if (c === 'V') {
    g.fillStyle = th.base;
    g.fillRect(px, py, TS, TS);
    g.fillStyle = '#c8b48a';
    g.fillRect(px + 4, py + 30, 40, 14);
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.fillRect(px + 10, py + 12, 32, 22);
    g.fillStyle = '#efe2c4';
    g.fillRect(px + 7, py + 10, 32, 22);
    g.fillStyle = '#b5503a';
    g.beginPath();
    g.moveTo(px + 4, py + 21);
    g.lineTo(px + 23, py + 4);
    g.lineTo(px + 42, py + 21);
    g.lineTo(px + 42, py + 12);
    g.lineTo(px + 23, py - 2);
    g.lineTo(px + 4, py + 12);
    g.fill();
    g.fillStyle = '#5a3a22';
    g.fillRect(px + 19, py + 24, 8, 8);
    return;
  }
  if (c === 'F') {
    const snow = theme === 'snow';
    for (const [ox, oy, s] of [
      [12, 20, 12],
      [32, 16, 13],
      [22, 34, 13],
      [38, 36, 10],
    ]) {
      g.fillStyle = 'rgba(20,40,10,.3)';
      g.beginPath();
      g.ellipse(px + ox + 2, py + oy + s * 0.8, s * 0.9, s * 0.35, 0, 0, 7);
      g.fill();
      g.fillStyle = '#5a3a1e';
      g.fillRect(px + ox - 1.5, py + oy + s * 0.3, 3, s * 0.5);
      g.fillStyle = snow ? '#2f4f3c' : '#355f2f';
      g.beginPath();
      g.arc(px + ox, py + oy, s * 0.8, 0, 7);
      g.fill();
      g.fillStyle = snow ? '#e8eef2' : '#4f7d3a';
      g.beginPath();
      g.arc(px + ox - 2, py + oy - 2, s * 0.6, 0, 7);
      g.fill();
    }
    return;
  }
  if (c === 'M') {
    g.fillStyle = theme === 'snow' ? '#d8e0e6' : theme === 'desert' ? '#c8a46a' : theme === 'castle' ? '#7a7a68' : '#8fa45e';
    g.fillRect(px, py, TS, TS);
    const pk = (cx, h, w) => {
      g.fillStyle = '#7a6a52';
      g.beginPath();
      g.moveTo(px + cx - w, py + 44);
      g.lineTo(px + cx, py + 44 - h);
      g.lineTo(px + cx + w, py + 44);
      g.fill();
      g.fillStyle = '#b3a07a';
      g.beginPath();
      g.moveTo(px + cx - w, py + 44);
      g.lineTo(px + cx, py + 44 - h);
      g.lineTo(px + cx - w * 0.1, py + 44);
      g.fill();
      g.fillStyle = '#f4f1ea';
      g.beginPath();
      g.moveTo(px + cx - w * 0.32, py + 44 - h * 0.68);
      g.lineTo(px + cx, py + 44 - h);
      g.lineTo(px + cx + w * 0.32, py + 44 - h * 0.68);
      g.fill();
    };
    pk(32, 30, 16);
    pk(18, 38, 18);
    return;
  }
  if (c === 'T') {
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.beginPath();
    g.ellipse(px + 25, py + 42, 19, 5, 0, 0, 7);
    g.fill();
    g.fillStyle = '#8f8676';
    g.fillRect(px + 8, py + 16, 32, 26);
    g.fillStyle = '#b5ab97';
    g.fillRect(px + 8, py + 16, 16, 26);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? '#8f8676' : '#b5ab97';
      g.fillRect(px + 8 + i * 8, py + 10, 6, 7);
    }
    g.fillStyle = '#3a2a1a';
    g.beginPath();
    g.arc(px + 24, py + 36, 6, Math.PI, 0);
    g.fill();
    g.fillRect(px + 18, py + 36, 12, 6);
  }
}

export function paintTerrain2D() {
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;
  const cv = document.getElementById('map');
  terrCanvas.width = cols * TS * SC;
  terrCanvas.height = rows * TS * SC;
  if (cv) {
    cv.width = cols * TS * SC;
    cv.height = rows * TS * SC;
  }
  const g = terrCanvas.getContext('2d');
  g.setTransform(SC, 0, 0, SC, 0, 0);
  const r = rng(7);
  const th = THEME[ctxState.CH.theme] || THEME.grass;
  const im = !ctxState.NOART && IMG[ctxState.CH.img];
  g.clearRect(0, 0, cols * TS, rows * TS);
  if (im) {
    g.drawImage(im, 0, 0, cols * TS, rows * TS);
  } else {
    g.fillStyle = th.base;
    g.fillRect(0, 0, cols * TS, rows * TS);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `hsla(${th.hue + r() * 30},${th.sat + r() * 20}%,${th.lit + r() * 15}%,.18)`;
      g.beginPath();
      g.arc(r() * cols * TS, r() * rows * TS, 3 + r() * 12, 0, 7);
      g.fill();
    }
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) paintTile(g, x, y, ctxState.MAP[y][x], r);
    }
  }
  if (ctxState.NOART) return;
  g.strokeStyle = 'rgba(40,50,20,.10)';
  g.lineWidth = 1;
  for (let x = 1; x < cols; x++) {
    g.beginPath();
    g.moveTo(x * TS, 0);
    g.lineTo(x * TS, rows * TS);
    g.stroke();
  }
  for (let y = 1; y < rows; y++) {
    g.beginPath();
    g.moveTo(0, y * TS);
    g.lineTo(cols * TS, y * TS);
    g.stroke();
  }
}

export function draw2D() {
  const cv = document.getElementById('map');
  if (!cv || !ctxState.S) return;
  const ctx = cv.getContext('2d');
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;
  const T = ctxState.T;
  const S = ctxState.S;
  const [shx, shy] = shakeOff();
  ctx.setTransform(SC, 0, 0, SC, shx * SC, shy * SC);
  ctx.drawImage(terrCanvas, 0, 0, cols * TS, rows * TS);
  drawOverlay(ctx);

  const us = S.units.filter((u) => u.hp > 0 || u.fade).sort((a, b) => (a.ry ?? a.y) - (b.ry ?? b.y));
  for (const u of us) {
    const x = (u.rx ?? u.x) * TS + (u.ox || 0);
    const y = (u.ry ?? u.y) * TS + (u.oy || 0);
    ctx.globalAlpha = u.fade ?? 1;
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath();
    ctx.ellipse(x + 24, y + 43, 14, 4.5, 0, 0, 7);
    ctx.fill();
    ctx.strokeStyle = TEAM[u.team].c;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(x + 24, y + 43, 15, 5, 0, 0, 7);
    ctx.stroke();
    if (u.prom) {
      ctx.strokeStyle = `rgba(255,215,110,${0.65 + 0.3 * Math.sin(T * 3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(x + 24, y + 43, 18.5, 6.5, 0, 0, 7);
      ctx.stroke();
    }
    if (u.boss) {
      ctx.fillStyle = 'rgba(230,190,90,.35)';
      ctx.beginPath();
      ctx.ellipse(x + 24, y + 43, 19, 7, 0, 0, 7);
      ctx.fill();
    }
    const grey = u.done && u.team === 'p' && S.phase === 'player';
    const bob = grey || u.rx != null ? 0 : Math.sin(T * 3 + u.x * 1.3 + u.y) * 1.2;
    const br = grey ? 1 : 1 + Math.sin(T * 2.4 + u.x + u.y * 0.7) * 0.015;
    const sp = sprite(u, grey);
    const sz = sp._sz || TS;
    if (sp._dim && grey) ctx.globalAlpha = 0.55;
    ctx.save();
    ctx.translate(x + 24, y + 46 + bob - (u.hop || 0));
    ctx.scale(u.sx || 1, (u.sy || 1) * br);
    if (sp._sz) ctx.drawImage(sp, -sz / 2, -sz, sz, sz);
    else ctx.drawImage(sp, -24, -48, TS, TS);
    ctx.restore();
    ctx.globalAlpha = 1;
    if (u.hp > 0) {
      ctx.fillStyle = '#000a';
      ctx.fillRect(x + 8, y + 45, 32, 4);
      ctx.fillStyle = u.team === 'p' ? '#6fd07a' : '#f07060';
      ctx.fillRect(x + 8, y + 45, (32 * u.hp) / u.mhp, 4);
    }
  }
  drawFX(ctx, (x, y, z) => ({ x, y: y - z, s: 1 }));
  drawFloaters(ctx, (f) => ({ x: f.x, y: f.y }));
  ctx.setTransform(SC, 0, 0, SC, 0, 0);
  drawScreenFX(ctx, cols * TS, rows * TS);
}
