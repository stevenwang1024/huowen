import './styles/main.css';
import { DIFF, GAME_MODES } from '../data/constants.js';
import { CHS } from '../data/chapters.js';
import { STORY } from '../data/story.js';
import { ctxState, setChapter, setDifficulty, setGameMode, atkW } from './engine/state.js';
import { calc, forecast } from './engine/combat.js';
import { resetFallenForNewRun } from './engine/camp.js';
import { getSupportsForUnit } from './engine/supports.js';
import {
  initChapter,
  confirm,
  cancel,
  curW,
  rewind,
  endTurn,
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
} from './engine/game.js';
import { beep, sfx, toggleSfx } from './audio/sfx.js';
import { MUS } from './audio/bgm.js';
import { IMG, EXPR_IMG, loadAssets } from './ui/assets.js';
import { syncHud, hideAll } from './ui/hud.js';
import { bindDialogueControls } from './ui/dialogue.js';
import { story, bindVnControls, getCutsceneStage } from './ui/vn.js';
import { openCamp, openWorldRoster, bindCampControls, getRosterStage } from './ui/campUI.js';
import { refreshRosterRenderStyle, previewNamedActorInRoster } from './ui/roster3dUI.js';
import { getRenderStyle, setRenderStyle } from './render3d/character3d.js';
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
    .map(([k, d]) => `<button data-d="${k}" class="${k === ctxState.DK ? 'sel' : ''}">${d.n}<small>${d.d}</small></button>`)
    .join('');
  if ($('pMode')) {
    $('pMode').innerHTML = Object.entries(GAME_MODES)
      .map(
        ([k, m]) =>
          `<button data-m="${k}" class="${k === ctxState.MODE ? 'sel' : ''}">${m.n}<small>${m.d}</small></button>`
      )
      .join('');
  }
  $('pCh').innerHTML = CHS.map(
    (c, i) =>
      `<button data-c="${i}" class="${i === ctxState.SELCH ? 'sel' : ''}" ${
        i > ctxState.PROG ? 'disabled title="通关上一章后解锁"' : ''
      }>${c.n}<small>${i > ctxState.PROG ? '🔒 未解锁' : c.t}</small></button>`
  ).join('');
}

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
  ctxState.SELCH = +b.dataset.c;
  drawTitle();
  sfx.sel();
};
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
  if (ctxState.PROG > 0) enterWorldMap(`node_ch${ctxState.SELCH}`);
  else begin(ctxState.SELCH);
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
    STORY,
    openCamp,
    openWorldRoster,
    openWorldMap: enterWorldMap,
    closeWorldMap,
    getCutsceneStage,
    getWorldMapInstance,
    getRosterStage,
    getDuelArena3D,
    previewNamedActorInRoster,
    getRenderStyle,
    setRenderStyle: (s) => {
      setRenderStyle(s);
      refreshRosterRenderStyle(s);
    },
    getSupportsForUnit,
    gameOver,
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
  if (IMG.title) $('title').style.backgroundImage = `url(${IMG.title.src})`;
  $('ld').textContent = Object.keys(IMG).length ? '' : '素材未找到，使用内置绘制美术';
  $('bStart').disabled = false;
  if ($('bTitleWorld')) $('bTitleWorld').disabled = false;
});
