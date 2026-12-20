import * as THREE from 'three';
import { ctxState, clamp, K, unitAt } from '../engine/state.js';
import { pathTo } from '../engine/pathfinding.js';
import { G3, pick3D, getPanLimits } from '../render3d/renderer3d.js';
import { sfx } from '../audio/sfx.js';
import { showTer, showInfo, showForecastUI } from './hud.js';
import { advanceDialogue } from './dialogue.js';
import { isVnActive, vnAdvance, vnSkipAll } from './vn.js';

const $ = (id) => document.getElementById(id);

export function bindInput({ confirm, cancel, curW, rewind, endTurn }) {
  const cv = $('map');
  const stg = $('stage');

  function tileFromEv(e) {
    if (ctxState.use3D && G3.ok) return pick3D(e);
    const r = cv.getBoundingClientRect();
    return {
      x: clamp(Math.floor(((e.clientX - r.left) / r.width) * ctxState.COLS), 0, ctxState.COLS - 1),
      y: clamp(Math.floor(((e.clientY - r.top) / r.height) * ctxState.ROWS), 0, ctxState.ROWS - 1),
    };
  }

  function hover(x, y) {
    const S = ctxState.S;
    if (!S) return;
    if (S.cur.x === x && S.cur.y === y && S._h) return;
    S._h = 1;
    S.cur = { x, y };
    showTer(x, y);
    const u = unitAt(x, y);
    if (u && !['target', 'healt'].includes(S.mode)) showInfo(u);
    if (S.mode === 'move' && S.reachK.has(K(x, y))) S.path = pathTo(S.reach, K(x, y));
    else if (S.mode === 'move') S.path = null;
    if (S.mode === 'target' || S.mode === 'healt') {
      const i = S.targets.findIndex((t) => t.x === x && t.y === y);
      if (i >= 0 && i !== S.ti) {
        S.ti = i;
        S.wi = 0;
        showForecastUI(curW);
      }
    }
  }

  let drag = null;
  stg.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && (e.target === cv || e.target.id === 'gl')) {
      drag = { x: e.clientX, y: e.clientY, moved: false };
    }
  });
  window.addEventListener('pointerup', () => {
    if (drag && drag.moved) setTimeout(() => (drag = null), 0);
    else drag = null;
  });

  stg.addEventListener('pointermove', (e) => {
    const S = ctxState.S;
    if (!S) return;
    if (drag && ctxState.use3D && G3.ok && e.buttons & 1) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (drag.moved || Math.hypot(dx, dy) > 8) {
        drag.moved = true;
        drag.x = e.clientX;
        drag.y = e.clientY;
        const k = (G3.dist / G3.h) * 1.1;
        const cy = Math.cos(G3.yaw);
        const sy = Math.sin(G3.yaw);
        const { maxX, maxZ } = getPanLimits();
        G3.pan = G3.pan || new THREE.Vector3();
        G3.pan.x = clamp(G3.pan.x - (dx * cy + dy * sy) * k, -maxX, maxX);
        G3.pan.z = clamp(G3.pan.z - (-dx * sy + dy * cy) * k, -maxZ, maxZ);
        return;
      }
    }
    if (e.target !== cv && e.target.id !== 'gl') return;
    if (S.phase !== 'player' || S.mode === 'busy' || S.mode === 'dialog') return;
    const t = tileFromEv(e);
    if (t) hover(t.x, t.y);
  });

  stg.addEventListener(
    'wheel',
    (e) => {
      if (!ctxState.use3D || !G3.ok || (e.target !== cv && e.target.id !== 'gl')) return;
      e.preventDefault();
      G3.distT = clamp(G3.distT * (1 + Math.sign(e.deltaY) * 0.12), 7.5, G3.fit * 1.15);
      if (G3.distT > G3.fit * 0.85) G3.pan = null;
    },
    { passive: false }
  );

  stg.addEventListener('click', (e) => {
    const S = ctxState.S;
    if (!S) return;
    if (e.target !== cv && e.target.id !== 'gl') return;
    if (drag && drag.moved) return;
    if (S.mode === 'busy' || S.mode === 'dialog') return;
    const t = tileFromEv(e);
    if (!t) return;
    const touch = e.pointerType && e.pointerType !== 'mouse' && (S.mode === 'target' || S.mode === 'healt');
    if (!touch) {
      S._h = 0;
      hover(t.x, t.y);
    }
    confirm(t.x, t.y);
  });

  stg.addEventListener('contextmenu', (e) => {
    if (e.target !== cv && e.target.id !== 'gl') return;
    e.preventDefault();
    cancel();
  });

  document.addEventListener('keydown', (e) => {
    const k = e.key;
    if (isVnActive()) {
      if (['z', 'Z', 'Enter', ' '].includes(k)) {
        e.preventDefault();
        vnAdvance();
      } else if (k === 'Escape') {
        vnSkipAll();
      }
      return;
    }
    const S = ctxState.S;
    if (!S) return;
    if (S.mode === 'dialog') {
      if (['z', 'Z', 'Enter', ' '].includes(k)) {
        e.preventDefault();
        advanceDialogue();
      }
      return;
    }
    if ($('lvl').style.display === 'grid' && ['z', 'Z', 'Enter'].includes(k)) {
      $('lvl').click();
      return;
    }
    if (S.mode === 'busy' || S.mode === 'camp' || S.phase !== 'player' || S.over) return;

    let mv = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k];
    if (mv && ctxState.use3D && G3.ok && S.mode !== 'menu') {
      const c = Math.cos(G3.yawT);
      const s = Math.sin(G3.yawT);
      mv = [Math.round(mv[0] * c + mv[1] * s), Math.round(-mv[0] * s + mv[1] * c)];
    }

    if (S.mode === 'menu') {
      const m = $('menu');
      const bs = [...m.querySelectorAll('button')];
      if (mv && mv[1]) {
        e.preventDefault();
        m._k = (m._k + mv[1] + bs.length) % bs.length;
        bs.forEach((b, i) => b.classList.toggle('k', i === m._k));
        sfx.sel();
      } else if (['z', 'Z', 'Enter'].includes(k)) {
        e.preventDefault();
        bs[m._k].click();
      } else if (['x', 'X', 'Escape', 'Backspace'].includes(k)) {
        cancel();
      }
      return;
    }

    if ((S.mode === 'target' || S.mode === 'healt') && mv) {
      e.preventDefault();
      S.ti = (S.ti + (mv[0] + mv[1] > 0 ? 1 : -1) + S.targets.length) % S.targets.length;
      S.wi = 0;
      const t = S.targets[S.ti];
      S.cur = { x: t.x, y: t.y };
      showForecastUI(curW);
      sfx.sel();
      return;
    }
    if (S.mode === 'target' && (k === 'q' || k === 'Q')) {
      S.wi++;
      showForecastUI(curW);
      return;
    }
    if (mv) {
      e.preventDefault();
      S._h = 0;
      hover(clamp(S.cur.x + mv[0], 0, ctxState.COLS - 1), clamp(S.cur.y + mv[1], 0, ctxState.ROWS - 1));
      return;
    }
    if (['z', 'Z', 'Enter', ' '].includes(k)) {
      e.preventDefault();
      confirm(S.cur.x, S.cur.y);
    } else if (['x', 'X', 'Escape', 'Backspace'].includes(k)) cancel();
    else if (k === 'd' || k === 'D') $('bDanger').click();
    else if (k === 'r' || k === 'R') rewind();
    else if (k === 'e' || k === 'E') endTurn();
    else if (k === 'c' || k === 'C') $('bRot').click();
    else if (k === 'v' || k === 'V') $('bView').click();
  });
}
