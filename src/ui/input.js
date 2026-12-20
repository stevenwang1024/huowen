import { ctxState, clamp, K, unitAt } from '../engine/state.js';
import { pathTo } from '../engine/pathfinding.js';
import { G3, pick3D, panCamera3D, orbitCamera3D, zoomCamera3D, resetCamera3D, setCameraKey } from '../render3d/renderer3d.js';
import { sfx } from '../audio/sfx.js';
import { showTer, showInfo, showForecastUI } from './hud.js';
import { advanceDialogue } from './dialogue.js';
import { isVnActive, vnAdvance, vnSkipAll } from './vn.js';

const $ = (id) => document.getElementById(id);

export function bindInput({ confirm, cancel, curW, rewind, endTurn }) {
  const cv = $('map');
  const stg = $('stage');

  function isMapTarget(el) {
    return el === cv || (el && el.id === 'gl');
  }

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
    if (!['target', 'healt'].includes(S.mode)) {
      if (u) showInfo(u);
      else if (S.sel) showInfo(S.sel);
      else showInfo(null);
    }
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

  // Professional strategy 3D camera pointer controls:
  // - Left-click (< 6px): select tile/unit/confirm
  // - Left-drag (>= 6px): damped planar pan
  // - Right-drag (>= 5px) or Middle-drag: 360° free horizontal orbit + vertical pitch (22°–72°)
  // - Right-click without drag (< 5px): cancel action
  // - Hover (mousemove with no button): NEVER moves camera!
  let drag = null;
  let suppressNextContextCancel = false;

  stg.addEventListener('pointerdown', (e) => {
    if (!isMapTarget(e.target)) return;
    if (e.button === 0 || e.button === 1 || e.button === 2) {
      drag = {
        btn: e.button,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
      };
      if (e.button === 1) e.preventDefault();
    }
  });

  window.addEventListener('pointerup', () => {
    if (drag) {
      if (drag.btn === 2 && drag.moved) {
        suppressNextContextCancel = true;
        setTimeout(() => {
          suppressNextContextCancel = false;
        }, 60);
      }
      if (drag.moved) {
        const finished = drag;
        setTimeout(() => {
          if (drag === finished) drag = null;
        }, 0);
      } else {
        drag = null;
      }
    }
  });

  window.addEventListener('pointermove', (e) => {
    const S = ctxState.S;
    if (!S) return;

    if (drag && ctxState.use3D && G3.ok) {
      const isLeft = drag.btn === 0 && (e.buttons & 1);
      const isRight = drag.btn === 2 && (e.buttons & 2);
      const isMid = drag.btn === 1 && (e.buttons & 4);
      if (isLeft || isRight || isMid) {
        const totalDist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
        const threshold = isLeft ? 6 : 5;
        if (drag.moved || totalDist >= threshold) {
          drag.moved = true;
          const dx = e.clientX - drag.lastX;
          const dy = e.clientY - drag.lastY;
          drag.lastX = e.clientX;
          drag.lastY = e.clientY;
          if (isLeft) {
            panCamera3D(dx, dy);
          } else {
            orbitCamera3D(dx, dy);
          }
          return;
        }
      }
    }

    // Pure hover only updates hovered tile cursor — camera NEVER moves!
    if (!isMapTarget(e.target)) return;
    if (S.phase !== 'player' || S.mode === 'busy' || S.mode === 'dialog') return;
    const t = tileFromEv(e);
    if (t) hover(t.x, t.y);
  });

  stg.addEventListener(
    'wheel',
    (e) => {
      if (!ctxState.use3D || !G3.ok || !isMapTarget(e.target)) return;
      e.preventDefault();
      zoomCamera3D(e.deltaY);
    },
    { passive: false }
  );

  stg.addEventListener('click', (e) => {
    const S = ctxState.S;
    if (!S) return;
    if (!isMapTarget(e.target)) return;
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
    if (!isMapTarget(e.target)) return;
    e.preventDefault();
    if (suppressNextContextCancel || (drag && drag.btn === 2 && drag.moved)) return;
    cancel();
  });

  // Continuous damped WASD pan & Q/E 360° orbit camera keys
  const CAM_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e']);
  window.addEventListener('keyup', (e) => {
    const lk = e.key.toLowerCase();
    if (CAM_KEYS.has(lk)) setCameraKey(lk, false);
  });
  window.addEventListener('blur', () => {
    for (const k of CAM_KEYS) setCameraKey(k, false);
    drag = null;
  });

  document.addEventListener('keydown', (e) => {
    const k = e.key;
    const lk = k.toLowerCase();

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

    // 3D Camera smooth continuous WASD pan + Q/E 360° orbit
    if (ctxState.use3D && G3.ok && S.mode !== 'menu') {
      if (lk === 'w' || lk === 'a' || lk === 's' || lk === 'd') {
        e.preventDefault();
        setCameraKey(lk, true);
        return;
      }
      if ((lk === 'q' || lk === 'e') && S.mode !== 'target') {
        e.preventDefault();
        setCameraKey(lk, true);
        return;
      }
    }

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
    if (S.mode === 'target' && (lk === 'q' || k === 'Tab')) {
      e.preventDefault();
      S.wi++;
      showForecastUI(curW);
      sfx.sel();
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
    else if (lk === 'g') $('bDanger').click();
    else if (lk === 'r') rewind();
    else if (lk === 'f') endTurn();
    else if (lk === 'c') resetCamera3D();
    else if (lk === 'v') $('bView').click();
  });
}
