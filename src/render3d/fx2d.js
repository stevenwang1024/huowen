import { TS } from '../../data/constants.js';
import { ctxState, K, KX, KY, eo } from '../engine/state.js';
import { dangerSet } from '../engine/pathfinding.js';

export const FX = [];
export const SCR = { shake: 0, flash: 0, fc: '255,255,255', st: 0, sd: 0.25, ft: 0 };

export function fx(o) {
  o.t0 = ctxState.T + (o.delay || 0);
  FX.push(o);
  return o;
}

export function burst(x, y, z, n, c, sp = 70, life = 0.5, g = 160, sz = 3) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = sp * (0.35 + Math.random() * 0.8);
    fx({
      k: 'p',
      x,
      y,
      z,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v * 0.45,
      vz: 20 + Math.random() * v,
      g,
      life: life * (0.6 + Math.random() * 0.6),
      c,
      sz: sz * (0.6 + Math.random() * 0.8),
    });
  }
}

export function motes(x, y, n, c, life = 1) {
  for (let i = 0; i < n; i++) {
    fx({
      k: 'p',
      x: x + (Math.random() - 0.5) * 30,
      y: y + (Math.random() - 0.5) * 10,
      z: Math.random() * 8,
      vx: (Math.random() - 0.5) * 6,
      vy: 0,
      vz: 22 + Math.random() * 30,
      g: -8,
      life: life * (0.6 + Math.random() * 0.6),
      c,
      sz: 1.8 + Math.random() * 2.4,
      tw: 1,
      delay: Math.random() * 0.35,
    });
  }
}

export function shake(a, d = 0.25) {
  SCR.shake = Math.max(SCR.shake, a);
  SCR.st = ctxState.T;
  SCR.sd = d;
}

export function flashScr(c, a = 0.6) {
  SCR.fc = c;
  SCR.flash = a;
  SCR.ft = ctxState.T;
}

export function shakeOff() {
  if (!SCR.shake) return [0, 0];
  const k = (ctxState.T - SCR.st) / SCR.sd;
  if (k >= 1) {
    SCR.shake = 0;
    return [0, 0];
  }
  const a = SCR.shake * (1 - k);
  return [(Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * 2 * a];
}

function fillTiles(g, set, col, stroke, glow = null) {
  g.save();
  g.fillStyle = col;
  g.strokeStyle = stroke;
  g.lineWidth = 2;
  if (glow) {
    g.shadowColor = glow;
    g.shadowBlur = 8;
  }
  for (const k of set) {
    const x = KX(k) * TS;
    const y = KY(k) * TS;
    g.fillRect(x + 1.5, y + 1.5, TS - 3, TS - 3);
    g.strokeRect(x + 2, y + 2, TS - 4, TS - 4);
  }
  g.restore();
}

export function drawOverlay(g) {
  const S = ctxState.S;
  if (!S) return;
  if (S.danger) {
    fillTiles(
      g,
      [...dangerSet()].filter((k) => ctxState.MAP[KY(k)][KX(k)] !== '#'),
      'rgba(175,44,195,.26)',
      'rgba(220,90,240,.68)'
    );
  }
  if (S.inspect) {
    fillTiles(g, S.inspect.atk, 'rgba(225,58,52,.36)', 'rgba(255,100,90,.82)');
    fillTiles(g, S.inspect.mv, 'rgba(56,120,238,.36)', 'rgba(116,178,255,.78)');
  }
  // Fire Emblem Three Houses translucent sapphire move tiles + crisp crimson attack tiles
  if (S.atk) fillTiles(g, S.atk, 'rgba(224,52,52,.36)', 'rgba(255,112,102,.84)');
  if (S.heal) fillTiles(g, S.heal, 'rgba(64,198,108,.38)', 'rgba(138,242,168,.84)');
  if (S.reach) fillTiles(g, S.reachK, 'rgba(52,108,238,.40)', 'rgba(138,188,255,.84)');
  if (S.targets) {
    const t = S.targets[S.ti];
    if (t) fillTiles(g, [K(t.x, t.y)], 'rgba(255,82,66,.52)', '#fff5c8', 'rgba(255,120,80,.9)');
  }
  // Fire Emblem Three Houses glowing golden 3D-feel path arrow + luminous destination tile
  if (S.path && S.path.length > 1) {
    const dest = S.path[S.path.length - 1];
    const prev = S.path[S.path.length - 2];
    const pulse = 0.82 + 0.18 * Math.sin(ctxState.T * 6.5);

    // Glowing golden border on destination tile
    g.save();
    g.fillStyle = `rgba(255,232,120,${0.26 * pulse})`;
    g.strokeStyle = '#fff5b8';
    g.lineWidth = 4.5;
    g.shadowColor = '#ffd440';
    g.shadowBlur = 14;
    g.strokeRect(dest.x * TS + 3, dest.y * TS + 3, TS - 6, TS - 6);
    g.fillRect(dest.x * TS + 3, dest.y * TS + 3, TS - 6, TS - 6);
    g.restore();

    // Glowing golden arrow body
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.shadowColor = 'rgba(255,212,48,0.95)';
    g.shadowBlur = 14;

    // Outer radiant gold halo
    g.strokeStyle = `rgba(255,220,76,${0.78 * pulse})`;
    g.lineWidth = 14;
    g.beginPath();
    S.path.forEach((p, i) => {
      const px = p.x * TS + 24;
      const py = p.y * TS + 24;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    });
    g.stroke();

    // Bright pure yellow-white inner core
    g.strokeStyle = '#fff8c8';
    g.lineWidth = 6.5;
    g.stroke();

    // Crisp luminous golden arrowhead
    const ang = Math.atan2(dest.y - prev.y, dest.x - prev.x);
    g.translate(dest.x * TS + 24, dest.y * TS + 24);
    g.rotate(ang);
    g.fillStyle = '#fff6b8';
    g.strokeStyle = '#d49a24';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(15, 0);
    g.lineTo(-7, -13);
    g.lineTo(-3, 0);
    g.lineTo(-7, 13);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
  if (!S.over && S.phase === 'player') {
    const c = S.cur;
    const p = (Math.sin(ctxState.T * 6) + 1) * 1.4;
    const x = c.x * TS;
    const y = c.y * TS;
    g.save();
    g.strokeStyle = '#fff3b0';
    g.lineWidth = 3.2;
    g.shadowColor = '#ffd24a';
    g.shadowBlur = 10;
    const L = 13;
    for (const [sx, sy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const cx = x + sx * TS + (sx ? p : -p);
      const cy = y + sy * TS + (sy ? p : -p);
      const dx = sx ? -1 : 1;
      const dy = sy ? -1 : 1;
      g.beginPath();
      g.moveTo(cx + dx * L, cy);
      g.lineTo(cx, cy);
      g.lineTo(cx, cy + dy * L);
      g.stroke();
    }
    g.restore();
  }
}

export function drawFloaters(g, proj) {
  const S = ctxState.S;
  if (!S) return;
  const T = ctxState.T;
  S.fl = S.fl.filter((f) => T - f.t < 1.2);
  for (const f of S.fl) {
    const k = T - f.t;
    const p = proj(f);
    if (!p) continue;
    const pop = 1 + Math.max(0, 1 - k / 0.16) * (f.big ? 0.9 : 0.5);
    g.globalAlpha = Math.min(1, 2.4 - k * 2);
    g.font = `900 ${Math.round((f.big ? 24 : 17) * pop)}px "Noto Sans SC",sans-serif`;
    g.textAlign = 'center';
    g.lineWidth = 4;
    g.strokeStyle = '#1a1208';
    g.fillStyle = f.c;
    const yy = p.y - (k < 0.16 ? (k / 0.16) * 14 : 14 + (k - 0.16) * 16);
    g.strokeText(f.s, p.x, yy);
    g.fillText(f.s, p.x, yy);
  }
  g.globalAlpha = 1;
}

export function drawFX(g, P) {
  const T = ctxState.T;
  for (let i = FX.length - 1; i >= 0; i--) {
    const f = FX[i];
    const t = T - f.t0;
    if (t < 0) continue;
    const k = t / f.life;
    if (k >= 1) {
      FX.splice(i, 1);
      continue;
    }
    g.save();
    if (f.k === 'p') {
      const z = f.z + f.vz * t - 0.5 * f.g * t * t;
      const p = P(f.x + f.vx * t, f.y + f.vy * t, Math.max(0, z));
      if (p) {
        const r = Math.max(0.6, f.sz * 1.7 * p.s * (f.tw ? 1 : 1 - k * 0.5));
        g.globalAlpha = (1 - k * k) * (f.tw ? 0.65 + 0.35 * Math.sin(t * 20 + i) : 1);
        g.fillStyle = f.c;
        g.shadowColor = f.c;
        g.shadowBlur = 6 * p.s;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, 7);
        g.fill();
        if (r > 2.5) {
          g.shadowBlur = 0;
          g.fillStyle = 'rgba(255,255,255,.7)';
          g.beginPath();
          g.arc(p.x, p.y, r * 0.45, 0, 7);
          g.fill();
        }
      }
    } else if (f.k === 'ring') {
      const p = P(f.x, f.y, 2);
      if (p) {
        const r = (f.r0 + (f.r1 - f.r0) * eo(k)) * p.s;
        g.globalAlpha = 1 - k;
        g.strokeStyle = `rgb(${f.c})`;
        g.lineWidth = (f.w || 4.5) * p.s * (1 - k * 0.6);
        g.shadowColor = `rgb(${f.c})`;
        g.shadowBlur = 12 * p.s;
        g.beginPath();
        g.ellipse(p.x, p.y, r, r * 0.45, 0, 0, 7);
        g.stroke();
      }
    } else if (f.k === 'slash') {
      const p = P(f.x, f.y, f.z ?? 22);
      if (p) {
        const R = (f.r || 20) * 1.5 * p.s;
        const a0 = f.ang - 1.3;
        const sw = 2.6 * eo(Math.min(1, k * 2.4));
        const a1 = a0 + sw;
        const ta = a0 + sw * Math.min(1, k * 1.6);
        g.globalAlpha = 1 - k * k;
        g.lineCap = 'round';
        g.shadowColor = `rgb(${f.c})`;
        g.shadowBlur = 14 * p.s;
        g.fillStyle = `rgba(${f.c},.85)`;
        g.beginPath();
        g.arc(p.x, p.y, R, ta, a1);
        g.arc(p.x, p.y, R * 0.72, a1, ta, true);
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
        g.strokeStyle = '#fff';
        g.lineWidth = 3.5 * p.s;
        g.beginPath();
        g.arc(p.x, p.y, R * 0.9, ta, a1);
        g.stroke();
      }
    } else if (f.k === 'thrust') {
      const p = P(f.x, f.y, 22);
      if (p) {
        const L = (f.r || 26) * 1.5 * p.s * eo(Math.min(1, k * 2.5));
        const ca = Math.cos(f.ang);
        const sa = Math.sin(f.ang) * 0.6;
        g.globalAlpha = 1 - k * k;
        g.lineCap = 'round';
        g.shadowColor = `rgb(${f.c})`;
        g.shadowBlur = 12 * p.s;
        g.strokeStyle = `rgba(${f.c},.85)`;
        g.lineWidth = 10 * p.s;
        g.beginPath();
        g.moveTo(p.x - ca * L, p.y - sa * L);
        g.lineTo(p.x + ca * L * 0.4, p.y + sa * L * 0.4);
        g.stroke();
        g.strokeStyle = '#fff';
        g.lineWidth = 2.5 * p.s;
        g.stroke();
      }
    } else if (f.k === 'proj') {
      const e = f.kind === 'arrow' ? k : eo(k);
      const Z0 = f.z0 ?? 22;
      const Z1 = f.z1 ?? 22;
      const zf = (v) => Z0 + (Z1 - Z0) * v + Math.sin(Math.PI * v) * (f.arc || 0);
      const x = f.x0 + (f.x1 - f.x0) * e;
      const y = f.y0 + (f.y1 - f.y0) * e;
      const z = zf(e);
      const p = P(x, y, z);
      if (p) {
        const e2 = Math.max(0, e - 0.08);
        const q = P(f.x0 + (f.x1 - f.x0) * e2, f.y0 + (f.y1 - f.y0) * e2, zf(e2)) || p;
        const ang = Math.atan2(p.y - q.y, p.x - q.x);
        g.translate(p.x, p.y);
        if (f.kind === 'arrow') {
          g.rotate(ang);
          g.strokeStyle = '#5a3a1a';
          g.lineWidth = 2 * p.s;
          g.beginPath();
          g.moveTo(-14 * p.s, 0);
          g.lineTo(6 * p.s, 0);
          g.stroke();
          g.fillStyle = '#e8eef4';
          g.beginPath();
          g.moveTo(10 * p.s, 0);
          g.lineTo(4 * p.s, -3 * p.s);
          g.lineTo(4 * p.s, 3 * p.s);
          g.fill();
          g.fillStyle = '#f4f0e6';
          g.fillRect(-15 * p.s, -2.5 * p.s, 4 * p.s, 5 * p.s);
        } else if (f.kind === 'spin') {
          g.rotate(t * 24);
          g.strokeStyle = '#7a5434';
          g.lineWidth = 2.4 * p.s;
          g.beginPath();
          g.moveTo(-9 * p.s, 0);
          g.lineTo(9 * p.s, 0);
          g.stroke();
          g.fillStyle = '#d6dde4';
          g.beginPath();
          g.moveTo(9 * p.s, 0);
          g.lineTo(4 * p.s, -5 * p.s);
          g.lineTo(4 * p.s, 5 * p.s);
          g.fill();
        } else {
          const rr = (f.kind === 'fire' ? 14 : 10) * (f.sc || 1) * p.s;
          const gr = g.createRadialGradient(0, 0, 0, 0, 0, rr * 2);
          const c =
            f.kind === 'fire'
              ? ['#fff6c0', '#ff9a3a', 'rgba(220,60,20,0)']
              : f.kind === 'heal'
                ? ['#fff', '#9ff0a8', 'rgba(80,200,110,0)']
                : ['#fff', '#ffe9a0', 'rgba(255,220,120,0)'];
          gr.addColorStop(0, c[0]);
          gr.addColorStop(0.35, c[1]);
          gr.addColorStop(1, c[2]);
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = gr;
          g.beginPath();
          g.arc(0, 0, rr * 2, 0, 7);
          g.fill();
        }
      }
      if (f.trail && Math.random() < 0.7) {
        fx({
          k: 'p',
          x,
          y,
          z,
          vx: (Math.random() - 0.5) * 20,
          vy: (Math.random() - 0.5) * 10,
          vz: Math.random() * 20,
          g: 0,
          life: 0.35,
          c: f.trail,
          sz: 2.5,
        });
      }
    } else if (f.k === 'ghost') {
      const p = P(f.x, f.y, f.z || 0);
      if (p) {
        const w = f.sz * p.s;
        g.globalAlpha = (1 - k) * 0.45;
        g.drawImage(f.img, p.x - w / 2, p.y - w, w, w);
      }
    } else if (f.k === 'bolt') {
      const p0 = P(f.x, f.y, 0);
      const p1 = P(f.x, f.y, 240);
      if (p0 && p1) {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = k < 0.5 ? 1 : (1 - k) * 2;
        for (let j = 0; j < 2; j++) {
          g.strokeStyle = j ? '#fff' : 'rgba(255,230,120,.8)';
          g.lineWidth = (j ? 2.5 : 8) * p0.s;
          g.shadowColor = '#ffe680';
          g.shadowBlur = 16;
          g.beginPath();
          const N = 8;
          let sd = f.seed;
          for (let n = 0; n <= N; n++) {
            const a = n / N;
            const jx = n && n < N ? Math.sin((sd += 1.7)) * 12 * p0.s : 0;
            const x = p1.x + (p0.x - p1.x) * a + jx;
            const y = p1.y + (p0.y - p1.y) * a;
            n ? g.lineTo(x, y) : g.moveTo(x, y);
          }
          g.stroke();
        }
      }
    } else if (f.k === 'pillar') {
      const p0 = P(f.x, f.y, 0);
      const p1 = P(f.x, f.y, 150);
      if (p0 && p1) {
        const w = 22 * p0.s * (k < 0.2 ? k / 0.2 : 1) * (1 - k * 0.4);
        const gr = g.createLinearGradient(0, p1.y, 0, p0.y);
        gr.addColorStop(0, `rgba(${f.c},0)`);
        gr.addColorStop(0.6, `rgba(${f.c},.55)`);
        gr.addColorStop(1, `rgba(${f.c},.9)`);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 1 - k * k;
        g.fillStyle = gr;
        g.fillRect(p0.x - w, p1.y, w * 2, p0.y - p1.y);
        g.fillStyle = 'rgba(255,255,255,.5)';
        g.fillRect(p0.x - w * 0.3, p1.y, w * 0.6, p0.y - p1.y);
      }
    }
    g.restore();
  }
}

export function drawScreenFX(g, w, h) {
  if (SCR.flash > 0) {
    const k = (ctxState.T - SCR.ft) / 0.35;
    if (k >= 1) SCR.flash = 0;
    else {
      g.fillStyle = `rgba(${SCR.fc},${SCR.flash * (1 - k)})`;
      g.fillRect(0, 0, w, h);
    }
  }
}
