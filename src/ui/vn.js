import { PN, NPC } from '../../data/units.js';
import { ctxState, esc, sleep } from '../engine/state.js';
import { BGDEF, MUS } from '../audio/bgm.js';
import { sfx } from '../audio/sfx.js';
import { HAS3D } from '../render3d/renderer3d.js';
import { Cutscene3DStage } from '../render3d/cutscene3d.js';
import {
  IMG,
  VALID_EXPRS,
  portrait,
  drawPortraitFit,
  preloadChapterExpressions,
  preloadExpressionPortrait,
  getExpressionPortraitSync,
} from './assets.js';

const $ = (id) => document.getElementById(id);

let vnRes = null;
let vnSkip = false;
let vnAuto = false;
let stage3d = null;
let slotWho = { L: '', R: '' };

function ensureStage3D() {
  if (!HAS3D) return null;
  if (!stage3d) {
    const host = $('vnStage3d');
    if (host) stage3d = new Cutscene3DStage(host);
  }
  return stage3d;
}

export function getCutsceneStage() {
  return stage3d;
}

export function isVnActive() {
  return ctxState.vnOn;
}

export function vnAdvance() {
  if (vnRes) vnRes();
}

export function vnSkipAll() {
  vnSkip = true;
  if (vnRes) vnRes();
}

function vnSrc(name, expr = 'normal') {
  const exprIm = getExpressionPortraitSync(name, expr);
  if (exprIm) return exprIm;
  if (PN[name]) {
    const u = ctxState.S && ctxState.S.units && ctxState.S.units.find((v) => v.name === name && v.team === 'p');
    return u ? portrait(u, true, expr) : IMG['p_' + PN[name]];
  }
  const k = NPC[name];
  return k ? IMG['p_' + k] : null;
}

function vnWait(ms) {
  return new Promise((r) => {
    const t = setTimeout(() => {
      vnRes = null;
      r();
    }, ms);
    vnRes = () => {
      clearTimeout(t);
      vnRes = null;
      r();
    };
  });
}

async function vnBg(k) {
  const st = ensureStage3D();
  const b = $('vnBg');
  if (st) {
    st.setStage(k);
    if (b) b.style.opacity = 0;
    await sleep(200);
    return;
  }
  const im = IMG['bg_' + k] || IMG[k];
  b.style.opacity = 0;
  await sleep(320);
  b.style.backgroundImage = im ? `url(${im.src})` : 'none';
  b.style.opacity = 1;
  await sleep(320);
}

function vnClear() {
  slotWho = { L: '', R: '' };
  const st = ensureStage3D();
  if (st) st.clearActors();
  const inset = $('vnInsetWrap');
  if (inset) inset.classList.remove('show');
}

async function vnCard([a, b]) {
  const c = $('vnCard');
  c.innerHTML = `<div><h3>${esc(a)}</h3><p>${esc(b)}</p></div>`;
  vnClear();
  $('vnBox').style.opacity = 0;
  c.style.opacity = 1;
  await sleep(480);
  if (!vnSkip) await vnWait(2000);
  c.style.opacity = 0;
  await sleep(380);
}

function vnShake(intensity = 8) {
  const v = $('vn');
  v.style.setProperty('--vn-shake', `${intensity}px`);
  v.classList.remove('vn-shaking');
  void v.offsetWidth;
  v.classList.add('vn-shaking');
  setTimeout(() => v.classList.remove('vn-shaking'), 420);
}

function vnFlash(color = 'rgba(255,255,255,0.75)') {
  const f = $('vnFlash');
  if (!f) return;
  f.style.background = color;
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
}

async function vnShowCg(cgKey) {
  const cg = $('vnCg');
  if (!cg) return;
  if (!cgKey) {
    cg.classList.remove('show');
    await sleep(300);
    return;
  }
  const im = IMG['cg_' + cgKey] || IMG['bg_' + cgKey] || IMG[cgKey];
  if (im) {
    cg.style.backgroundImage = `url(${im.src})`;
  } else {
    cg.style.backgroundImage = `url(assets/img/cg_${cgKey}.webp)`;
  }
  cg.classList.add('show');
  await sleep(400);
}

function renderInsetPortrait(src, who, expr, sameSpeaker) {
  const wrap = $('vnInsetWrap');
  const cv = $('vnInset');
  if (!wrap || !cv) return;
  if (!src || !who) {
    wrap.classList.remove('show');
    return;
  }
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  drawPortraitFit(g, src, cv.width, cv.height);
  wrap.classList.add('show');
  wrap.classList.remove('expr-hop', 'expr-tremble', 'expr-swap');
  void wrap.offsetWidth;
  if (sameSpeaker) {
    if (expr === 'angry' || expr === 'hurt') wrap.classList.add('expr-tremble');
    else if (expr === 'happy' || expr === 'surprised') wrap.classList.add('expr-hop');
    else wrap.classList.add('expr-swap');
  } else {
    wrap.classList.add('expr-swap');
  }
}

export async function story(lines) {
  if (!lines || !lines.length) return;
  await preloadChapterExpressions(lines);

  const v = $('vn');
  ctxState.vnOn = true;
  vnSkip = false;
  v.style.display = 'block';
  v.style.opacity = 0;
  void v.offsetWidth;
  v.style.opacity = 1;

  const st = ensureStage3D();
  if (st) {
    st.clearActors();
    st.start();
  }
  if ($('vnBg')) $('vnBg').style.backgroundImage = 'none';
  const cg = $('vnCg');
  if (cg) cg.classList.remove('show');
  vnClear();

  let prev = null;
  let lastSpeakerName = '';
  for (let idx = 0; idx < lines.length; idx++) {
    if (vnSkip) break;
    const ln = lines[idx];

    if (!Array.isArray(ln)) {
      if (ln.bgm) {
        MUS.play(ln.bgm);
        continue;
      }
      if (ln.bg) {
        const nx = lines[idx + 1];
        if (!(nx && !Array.isArray(nx) && nx.bgm)) MUS.play(BGDEF[ln.bg]);
        vnClear();
        if (cg) cg.classList.remove('show');
        prev = null;
        lastSpeakerName = '';
        await vnBg(ln.bg);
        continue;
      }
      if (ln.card) {
        await vnCard(ln.card);
        continue;
      }
      if (ln.shake) {
        vnShake(typeof ln.shake === 'number' ? ln.shake : 9);
        if (st && st.triggerDramaPulse) st.triggerDramaPulse();
        continue;
      }
      if (ln.flash) {
        vnFlash(typeof ln.flash === 'string' ? ln.flash : 'rgba(255,255,255,0.75)');
        if (st && st.triggerDramaPulse) st.triggerDramaPulse();
        continue;
      }
      if (ln.cg !== undefined) {
        await vnShowCg(ln.cg);
        continue;
      }
      continue;
    }

    const who = ln[0];
    const text = ln[1];
    const rawExpr = ln[2] || 'normal';
    const expr = VALID_EXPRS.includes(rawExpr) ? rawExpr : 'normal';

    if (who) {
      await preloadExpressionPortrait(who, expr);
    }

    const src = who && vnSrc(who, expr);
    const box = $('vnBox');
    box.style.opacity = 1;

    if (who) {
      const slot =
        slotWho.L === who
          ? 'L'
          : slotWho.R === who
            ? 'R'
            : prev && slotWho.L === prev
              ? 'R'
              : prev && slotWho.R === prev
                ? 'L'
                : PN[who]
                  ? 'L'
                  : 'R';
      slotWho[slot] = who;
      if (st) st.setSpeaker(slot, who, expr, false);
      renderInsetPortrait(src, who, expr, lastSpeakerName === who);
      lastSpeakerName = who;
    } else {
      if (st) st.setSpeaker(null, '', 'normal', true);
      renderInsetPortrait(null, '', 'normal', false);
    }

    box.classList.toggle('nar', !who);
    $('vnNm').textContent = who || '';
    const badge = $('vnExprBadge');
    if (badge) {
      const exprLabels = {
        normal: '',
        angry: '怒',
        sad: '哀',
        happy: '喜',
        surprised: '惊',
        hurt: '痛',
      };
      badge.textContent = who && exprLabels[expr] ? exprLabels[expr] : '';
      badge.dataset.expr = expr;
    }

    const el = $('vnTx');
    el.textContent = '';
    let i = 0;
    let done = false;
    await new Promise((res) => {
      const tick = () => {
        if (vnSkip) {
          res();
          return;
        }
        if (done) return;
        el.textContent = text.slice(0, ++i);
        if (i < text.length) setTimeout(tick, 22);
        else {
          done = true;
          vnRes = res;
          if (vnAuto) setTimeout(() => vnRes === res && res(), 900 + text.length * 45);
        }
      };
      vnRes = () => {
        done = true;
        el.textContent = text;
        vnRes = res;
        if (vnAuto) setTimeout(() => vnRes === res && res(), 900 + text.length * 45);
      };
      tick();
    });
    vnRes = null;
    if (who) prev = who;
    sfx.sel();
  }

  v.style.opacity = 0;
  await sleep(360);
  if (st) st.stop();
  v.style.display = 'none';
  ctxState.vnOn = false;
  vnRes = null;
}

export function bindVnControls() {
  $('vn').addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    vnAdvance();
  });
  $('vnSkip').onclick = () => vnSkipAll();
  $('vnAuto').onclick = () => {
    vnAuto = !vnAuto;
    $('vnAuto').classList.toggle('on', vnAuto);
    if (vnAuto && vnRes) vnRes();
  };
}
