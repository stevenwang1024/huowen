import './styles/main.css';
import './styles/fe3hMenu.css';
import { DIFF, GAME_MODES } from '../data/constants.js';
import { CHS, PARALOGUES } from '../data/chapters.js';
import { STORY } from '../data/story.js';
import { ctxState, setChapter, setDifficulty, setGameMode, atkW } from './engine/state.js';
import { calc, forecast } from './engine/combat.js';
import { resetFallenForNewRun, getFlags, setFlag, isTrueEndingMet } from './engine/camp.js';
import { getSupportsForUnit } from './engine/supports.js';
import {
  initChapter,
  confirm,
  cancel,
  curW,
  rewind,
  endTurn,
  walk,
  fight,
  doHeal,
  die,
  gainExp,
  gameOver,
  visitVillage,
  openChest,
  talkUnit,
  pillageTile,
  bindMenuClick,
  registerEpilogueNav,
} from './engine/game.js';
import { beep, sfx, toggleSfx } from './audio/sfx.js';
import { MUS } from './audio/bgm.js';
import { IMG, EXPR_IMG, loadAssets } from './ui/assets.js';
import { syncHud, hideAll } from './ui/hud.js';
import { bindDialogueControls } from './ui/dialogue.js';
import { story, showEpilogueScroll, bindVnControls, getCutsceneStage } from './ui/vn.js';
import { openCamp, openWorldRoster, bindCampControls, getRosterStage } from './ui/campUI.js';
import { refreshRosterRenderStyle, previewNamedActorInRoster } from './ui/roster3dUI.js';
import { getRenderStyle, setRenderStyle, preloadSharedMocap, getLoadedMocapClipNames } from './render3d/character3d.js';
import {
  openWorldMap,
  closeWorldMap,
  bindWorldMapControls,
  getWorldMapInstance,
} from './ui/worldmapUI.js';
import { bindInput } from './ui/input.js';
import { paintTerrain2D, draw2D, terrCanvas } from './render3d/renderer2d.js';
import { HAS3D, G3, init3D, draw3D, resetCamera3D } from './render3d/renderer3d.js';
import { getDuelArena3D } from './render3d/duelArena3d.js';
import { preloadWeaponModels } from './render3d/weapons3d.js';

const $ = (id) => document.getElementById(id);

function setView() {
  $('stage').classList.toggle('d3', ctxState.use3D);
  if (G3.ok) {
    G3.el.style.display = G3.hud.style.display = ctxState.use3D ? 'block' : 'none';
  }
  $('bView').textContent = ctxState.use3D ? '🎥 3D 视角' : '🎥 2D 视角';
  $('bRot').disabled = !ctxState.use3D;
  $('bView').disabled = !HAS3D;
}

function draw() {
  if (!ctxState.S) return;
  if (ctxState.use3D) {
    init3D();
    draw3D();
  } else {
    draw2D();
  }
}

let looping = false;
function loop(t) {
  ctxState.T = t / 1000;
  draw();
  requestAnimationFrame(loop);
}

function drawTitle() {
  $('pDiff').innerHTML = Object.entries(DIFF)
    .map(([k, d]) => `<button data-d="${k}" class="${k === ctxState.DK ? 'sel' : ''}" title="${d.d}">${d.n}</button>`)
    .join('');
  if ($('pMode')) {
    $('pMode').innerHTML = Object.entries(GAME_MODES)
      .map(
        ([k, m]) =>
          `<button data-m="${k}" class="${k === ctxState.MODE ? 'sel' : ''}" title="${m.d}">${m.n}</button>`
      )
      .join('');
  }
  const highlightSet = new Set([0, 4, 6, 7, 10, 12]);
  const mainBtns = CHS.map(
    (c, i) =>
      `<button data-c="${i}" class="${i === ctxState.SELCH ? 'sel' : ''} ${highlightSet.has(i) ? 'hl' : ''}" title="${
        i <= ctxState.PROG ? '已解锁' : '鉴赏直跳试玩'
      }">${c.n}${highlightSet.has(i) ? ' ★' : ''}<small>${c.t}</small></button>`
  ).join('');
  const paraBtns = Object.values(PARALOGUES)
    .map(
      (p) =>
        `<button data-side="${p.sideId}" class="side-jump" title="外传鉴赏直跳">${p.n} ✦<small>${p.t}</small></button>`
    )
    .join('');
  $('pCh').innerHTML = `<div class="ch-jump-hd">主线 13 章 + 3 外传 · 章节快速跳转 / 鉴赏试玩（点击任意关即刻试玩）</div><div class="ch-jump-grid">${mainBtns}${paraBtns}</div>`;
  const chBtn = $('bTitleChToggle');
  if (chBtn && CHS[ctxState.SELCH]) {
    chBtn.textContent = `章节快速跳转：${CHS[ctxState.SELCH].n} ▾`;
  }
}

/* Gentle floating golden dust motes over the Fortune's Weave full-screen key art */
let titleFxRaf = null;
function startTitleParticles() {
  const cv = $('titleFx');
  const host = $('title');
  if (!cv || !host) return;
  const ctx = cv.getContext('2d');
  const motes = Array.from({ length: 46 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.0 + Math.random() * 2.5,
    vy: 0.01 + Math.random() * 0.022,
    vx: (Math.random() - 0.5) * 0.012,
    ph: Math.random() * Math.PI * 2,
    a: 0.22 + Math.random() * 0.52,
  }));
  let last = performance.now();
  const resize = () => {
    cv.width = Math.max(1, host.clientWidth || window.innerWidth);
    cv.height = Math.max(1, host.clientHeight || window.innerHeight);
  };
  resize();
  window.addEventListener('resize', resize);

  const tick = (now) => {
    titleFxRaf = requestAnimationFrame(tick);
    if (host.style.display === 'none') return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now / 1000;
    const w = cv.width;
    const h = cv.height;
    ctx.clearRect(0, 0, w, h);
    for (const m of motes) {
      m.y -= m.vy * dt;
      m.x += (Math.sin(t * 0.8 + m.ph) * 0.012 + m.vx) * dt;
      if (m.y < -0.04) {
        m.y = 1.04;
        m.x = Math.random();
      }
      if (m.x < -0.04) m.x = 1.04;
      if (m.x > 1.04) m.x = -0.04;
      const pulse = 0.55 + 0.45 * Math.sin(t * 2.4 + m.ph);
      const px = m.x * w;
      const py = m.y * h;
      const rad = m.r * (w / 1280);
      const grad = ctx.createRadialGradient(px, py, 0, px, py, rad * 3.2);
      grad.addColorStop(0, `rgba(255, 245, 200, ${m.a * pulse})`);
      grad.addColorStop(0.45, `rgba(244, 198, 96, ${m.a * pulse * 0.55})`);
      grad.addColorStop(1, 'rgba(244, 198, 96, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, rad * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  if (titleFxRaf) cancelAnimationFrame(titleFxRaf);
  titleFxRaf = requestAnimationFrame(tick);
}
startTitleParticles();

function begin(iOrChapterObj) {
  if (iOrChapterObj === 0) resetFallenForNewRun();
  closeWorldMap();
  $('title').style.display = 'none';
  $('end').style.display = 'none';
  beep(660, 0.05, 'triangle');
  initChapter(iOrChapterObj);
  if (!looping) {
    looping = true;
    requestAnimationFrame(loop);
  }
}

function enterWorldMap(focusNodeId = null) {
  $('title').style.display = 'none';
  $('end').style.display = 'none';
  hideAll();
  beep(580, 0.05, 'triangle');
  openWorldMap(focusNodeId);
}

function toTitle() {
  const S = ctxState.S;
  if (S && S.mode !== 'idle' && S.mode !== 'move' && !S.over) return;
  if (S) S.over = true;
  closeWorldMap();
  ctxState.SELCH = Math.min(ctxState.PROG, CHS.length - 1);
  drawTitle();
  hideAll();
  $('end').style.display = 'none';
  $('title').style.display = 'grid';
  MUS.play('title');
}

// Bind all interactive controls
bindMenuClick();
bindDialogueControls();
bindVnControls();
bindCampControls();
bindWorldMapControls({
  onLaunchBattle: (chOrIdx) => begin(chOrIdx),
  onOpenRoster: (tab, onClose) => openWorldRoster(tab, onClose),
  onToTitle: () => toTitle(),
});
registerEpilogueNav({
  onWorldMap: () => enterWorldMap(),
  onTitle: () => toTitle(),
});
bindInput({ confirm, cancel, curW, rewind, endTurn });

if ($('bWorld')) {
  $('bWorld').onclick = () => {
    const S = ctxState.S;
    if (S && S.mode !== 'idle' && S.mode !== 'move' && !S.over) return;
    enterWorldMap();
  };
}

$('bDanger').onclick = () => {
  if (!ctxState.S) return;
  ctxState.S.danger = !ctxState.S.danger;
  syncHud();
};
$('bPulse').onclick = rewind;
$('bEnd').onclick = () => {
  if (ctxState.S && (ctxState.S.mode === 'idle' || ctxState.S.mode === 'move')) endTurn();
};
$('bView').onclick = () => {
  if (!HAS3D) return;
  ctxState.use3D = !ctxState.use3D;
  setView();
};
$('bRot').onclick = () => {
  if (ctxState.use3D && G3.ok) resetCamera3D();
};
setView();

if ($('bSysMenu') && $('sysMenuPop')) {
  $('bSysMenu').onclick = (e) => {
    e.stopPropagation();
    $('sysMenuPop').classList.toggle('open');
  };
  document.addEventListener('click', (e) => {
    if ($('sysMenuPop') && !e.target.closest('#hudTopRight')) {
      $('sysMenuPop').classList.remove('open');
    }
  });
}

$('bBgm').textContent = '🎵 BGM：' + (MUS.on ? '开' : '关');
$('bBgm').onclick = () => {
  $('bBgm').textContent = '🎵 BGM：' + (MUS.toggle() ? '开' : '关');
};
document.addEventListener(
  'pointerdown',
  () => {
    if ($('title').style.display !== 'none' && !MUS.name) MUS.play('title');
  },
  { once: true }
);
$('bSnd').onclick = () => {
  $('bSnd').textContent = '🔊 音效：' + (toggleSfx() ? '开' : '关');
};

$('pDiff').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  setDifficulty(b.dataset.d);
  drawTitle();
  sfx.sel();
};
if ($('pMode')) {
  $('pMode').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    setGameMode(b.dataset.m);
    drawTitle();
    sfx.sel();
  };
}
$('pCh').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.side && PARALOGUES[b.dataset.side]) {
    if ($('titleChPop')) $('titleChPop').classList.remove('open');
    sfx.ok();
    begin(PARALOGUES[b.dataset.side]);
    return;
  }
  ctxState.SELCH = +b.dataset.c;
  drawTitle();
  if ($('titleChPop')) $('titleChPop').classList.remove('open');
  sfx.ok();
  begin(ctxState.SELCH);
};
if ($('bTitleChToggle') && $('titleChPop')) {
  $('bTitleChToggle').onclick = (e) => {
    e.stopPropagation();
    $('titleChPop').classList.toggle('open');
    sfx.sel();
  };
  document.addEventListener('click', (e) => {
    if ($('titleChPop') && !e.target.closest('#titleChPop') && !e.target.closest('#bTitleChToggle')) {
      $('titleChPop').classList.remove('open');
    }
  });
}
drawTitle();

$('bRe').onclick = () => begin(ctxState.CH && (ctxState.CH.isSide || ctxState.CH.isSkirmish) ? ctxState.CH : ctxState.CHI);
$('bNext').onclick = () => enterWorldMap();
$('bTitle').onclick = toTitle;
$('bMenu').onclick = toTitle;
$('bSpd').onclick = () => {
  ctxState.AF = ctxState.AF === 1 ? 0.55 : 1;
  $('bSpd').textContent = '⚔ 动画：' + (ctxState.AF === 1 ? '标准' : '快速');
};
$('bStart').onclick = () => {
  begin(ctxState.SELCH);
};
if ($('bTitleWorld')) {
  $('bTitleWorld').onclick = () => enterWorldMap(`node_ch${ctxState.SELCH}`);
}

// Public debug & verification handle
window.HW = {
  ref: (i) => {
    setChapter(i);
    ctxState.NOART = true;
    paintTerrain2D();
    ctxState.NOART = false;
    return terrCanvas.toDataURL('image/png');
  },
  t: {
    S: () => ctxState.S,
    ctx: ctxState,
    G3: () => G3,
    EXPR_IMG,
    MUS,
    story,
    showEpilogueScroll,
    STORY,
    CHS,
    PARALOGUES,
    getFlags,
    setFlag,
    isTrueEndingMet,
    openCamp,
    openWorldRoster,
    openWorldMap: enterWorldMap,
    closeWorldMap,
    getCutsceneStage,
    getWorldMapInstance,
    getRosterStage,
    getDuelArena3D,
    getLoadedMocapClipNames,
    previewNamedActorInRoster,
    getRenderStyle,
    setRenderStyle: (s) => {
      setRenderStyle(s);
      refreshRosterRenderStyle(s);
    },
    getSupportsForUnit,
    gameOver,
    walk,
    fight,
    doHeal,
    visitVillage,
    openChest,
    talkUnit,
    pillageTile,
    atkW,
    die,
    gainExp,
    forecast,
    calc,
    confirm,
    cancel,
    begin,
    setView: (v) => {
      ctxState.use3D = v;
      setView();
    },
  },
};

loadAssets((n, t) => {
  $('ld').textContent = `正在载入素材 ${n} / ${t}`;
}).then(() => {
  preloadWeaponModels();
  preloadSharedMocap();
  if ($('titleArt')) $('titleArt').style.backgroundImage = `url("assets/img/title_keyart.webp")`;
  $('ld').textContent = '';
  $('bStart').disabled = false;
  if ($('bTitleWorld')) $('bTitleWorld').disabled = false;
});
