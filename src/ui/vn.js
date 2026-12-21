import { PN, NPC } from '../../data/units.js';
import { buildEpilogueCards } from '../../data/story.js';
import { ctxState, esc, sleep } from '../engine/state.js';
import { getCamp, getFlags, setFlag, isTrueEndingMet } from '../engine/camp.js';
import { getSupportRank } from '../engine/supports.js';
import { BGDEF, MUS } from '../audio/bgm.js';
import { sfx } from '../audio/sfx.js';
import { resolveCutsceneBgKey } from '../render3d/cutscene3d.js';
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

/* Pure 2D Anime Movie Visual Novel Cutscene Engine (Fire Emblem Echoes / Unicorn Overlord style)
 * - Nano Banana 16:9 scenic painted backdrops (`assets/img/cutscene/bg_*.webp`) with subtle Ken Burns breathing
 * - Scene-matched 2D ambient particles (sunset gold dust, sunlit pollen, campfire embers, falling snow, crimson ash)
 * - 78 crisp transparent 6-expression 2D bust portraits on spacious Left/Right staging with smooth active highlight,
 *   gentle breathing float, and expressive emotion hop/tremble transitions!
 */

const FX_KIND_BY_STAGE = {
  ford: 'gold',
  forest: 'pollen',
  camp: 'ember',
  snow: 'snow',
  castle: 'ash',
};

let vnRes = null;
let vnSkip = false;
let vnAuto = false;
let vnChoiceOpen = false;
let curStageKey = 'ford';
let curFxOverride = null;
let curCgKey = null;
let slotState = {
  L: { who: '', expr: 'normal' },
  R: { who: '', expr: 'normal' },
};

// Lightweight 2D ambient particle animator
let fxRaf = null;
let fxParticles = [];
let fxLast = 0;

function ensureParticles() {
  if (fxParticles.length) return;
  for (let i = 0; i < 44; i++) {
    fxParticles.push({
      x: Math.random(),
      y: Math.random(),
      r: 1.2 + Math.random() * 2.8,
      vx: (Math.random() - 0.5) * 0.015,
      vy: 0.012 + Math.random() * 0.026,
      ph: Math.random() * Math.PI * 2,
      a: 0.25 + Math.random() * 0.55,
    });
  }
}

function startVnFx() {
  const cv = $('vnFxCanvas');
  if (!cv) return;
  ensureParticles();
  const resize = () => {
    cv.width = Math.max(1, window.innerWidth);
    cv.height = Math.max(1, window.innerHeight);
  };
  resize();
  fxLast = performance.now();
  const ctx = cv.getContext('2d');
  const tick = (now) => {
    if (!ctxState.vnOn) {
      fxRaf = null;
      return;
    }
    fxRaf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - fxLast) / 1000);
    fxLast = now;
    const t = now / 1000;
    const w = cv.width;
    const h = cv.height;
    ctx.clearRect(0, 0, w, h);

    const kind = curFxOverride || FX_KIND_BY_STAGE[curStageKey] || 'gold';
    for (const p of fxParticles) {
      if (kind === 'snow') {
        p.y += p.vy * dt * 1.65;
        p.x += (Math.sin(t * 1.1 + p.ph) * 0.018 + 0.008) * dt;
        if (p.y > 1.04) {
          p.y = -0.04;
          p.x = Math.random();
        }
        if (p.x > 1.04) p.x = -0.04;
      } else {
        p.y -= p.vy * dt * (kind === 'ember' ? 1.5 : 0.72);
        p.x += Math.sin(t * 0.9 + p.ph) * 0.014 * dt + p.vx * dt;
        if (p.y < -0.04) {
          p.y = 1.04;
          p.x = Math.random();
        }
      }
      const px = p.x * w;
      const py = p.y * h;
      const pulse = 0.6 + 0.4 * Math.sin(t * 2.6 + p.ph);
      const alpha = p.a * pulse;
      const rad = p.r * (w / 1280);
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      if (kind === 'snow') ctx.fillStyle = `rgba(244, 250, 255, ${alpha * 0.82})`;
      else if (kind === 'ember') ctx.fillStyle = `rgba(255, 168, 72, ${alpha * 0.92})`;
      else if (kind === 'ash') ctx.fillStyle = `rgba(255, 118, 92, ${alpha * 0.78})`;
      else if (kind === 'pollen') ctx.fillStyle = `rgba(232, 255, 198, ${alpha * 0.72})`;
      else ctx.fillStyle = `rgba(255, 224, 152, ${alpha * 0.82})`;
      ctx.fill();
    }
  };
  if (fxRaf) cancelAnimationFrame(fxRaf);
  fxRaf = requestAnimationFrame(tick);
}

function stopVnFx() {
  if (fxRaf) {
    cancelAnimationFrame(fxRaf);
    fxRaf = null;
  }
}

export function getCutsceneStage() {
  return {
    mode: curCgKey ? 'event_cg' : '2d_cinematic',
    stageKey: curStageKey,
    cgKey: curCgKey,
    choiceOpen: vnChoiceOpen,
    slots: { L: { ...slotState.L }, R: { ...slotState.R } },
  };
}

export function isVnActive() {
  return ctxState.vnOn;
}

export function vnAdvance() {
  if (vnChoiceOpen) return;
  if (vnRes) vnRes();
}

export function vnSkipAll() {
  if (vnChoiceOpen) return;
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
  curStageKey = resolveCutsceneBgKey(k);
  const b = $('vnBg');
  if (!b) return;
  const bgUrl = `assets/img/cutscene/bg_${curStageKey}.webp`;
  b.style.opacity = 0;
  await sleep(160);
  b.style.backgroundImage = `url("${bgUrl}")`;
  b.style.opacity = 1;
  await sleep(220);
}

function vnClear() {
  slotState = {
    L: { who: '', expr: 'normal' },
    R: { who: '', expr: 'normal' },
  };
  for (const s of ['L', 'R']) {
    const el = $('vnSlot' + s);
    const cv = $('vnPor' + s);
    if (el) el.classList.remove('show', 'active', 'dim', 'expr-hop', 'expr-tremble', 'expr-swap');
    if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
  }
}

function render2DSlot(slot, src, who, expr, sameSpeaker) {
  const el = $('vnSlot' + slot);
  const cv = $('vnPor' + slot);
  if (!el || !cv) return;
  if (!src || !who) {
    el.classList.remove('show', 'active', 'dim');
    return;
  }
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  g.save();
  // Mirror left-side portrait gently so Left & Right speakers face inward toward each other naturally!
  if (slot === 'R') {
    g.translate(cv.width, 0);
    g.scale(-1, 1);
  }
  drawPortraitFit(g, src, cv.width, cv.height);
  g.restore();

  el.classList.add('show');
  el.classList.remove('expr-hop', 'expr-tremble', 'expr-swap');
  void el.offsetWidth;
  if (sameSpeaker) {
    if (expr === 'angry' || expr === 'hurt') el.classList.add('expr-tremble');
    else if (expr === 'happy' || expr === 'surprised') el.classList.add('expr-hop');
    else el.classList.add('expr-swap');
  } else {
    el.classList.add('expr-swap');
  }
}

function syncActiveSpeakerFocus(activeSlot) {
  for (const s of ['L', 'R']) {
    const el = $('vnSlot' + s);
    if (!el || !el.classList.contains('show')) continue;
    el.classList.toggle('active', activeSlot === s);
    el.classList.toggle('dim', activeSlot !== null && activeSlot !== s);
  }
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

async function vnShowCg(cgKey, fxKind = null) {
  const v = $('vn');
  const cg = $('vnCg');
  if (!cg) return;
  if (!cgKey) {
    curCgKey = null;
    curFxOverride = null;
    cg.classList.remove('show');
    if (v) v.classList.remove('cg-mode');
    await sleep(320);
    return;
  }
  curCgKey = cgKey;
  curFxOverride = fxKind || (cgKey === 'cg_03' || cgKey === 'cg_05' ? 'snow' : cgKey === 'cg_01' || cgKey === 'cg_04' ? 'ember' : 'ash');
  vnClear();
  const url = cgKey.startsWith('cg_') ? `assets/img/cg/${cgKey}.webp` : `assets/img/cg/cg_${cgKey}.webp`;
  await new Promise((resolve) => {
    const pre = new Image();
    pre.onload = resolve;
    pre.onerror = resolve;
    pre.src = url;
  });
  cg.style.backgroundImage = `url("${url}")`;
  cg.classList.add('show');
  if (v) v.classList.add('cg-mode');
  await sleep(420);
}

function vnShowChoice(choiceCfg) {
  return new Promise((resolve) => {
    const ov = $('vnChoice');
    if (!ov || !choiceCfg || !choiceCfg.options || !choiceCfg.options.length) {
      resolve(null);
      return;
    }
    vnChoiceOpen = true;
    vnRes = null;
    ov.innerHTML = `<div class="vn-choice-card">
      <div class="vn-choice-kicker">❖ 宿 命 抉 择 ❖</div>
      <h3 class="vn-choice-title">${esc(choiceCfg.prompt || '请做出抉择')}</h3>
      ${choiceCfg.sub ? `<p class="vn-choice-sub">${esc(choiceCfg.sub)}</p>` : ''}
      <div class="vn-choice-opts">
        ${choiceCfg.options
          .map(
            (opt, idx) => `<button type="button" class="vn-choice-btn" data-choice-idx="${idx}">
              <b>${esc(opt.label)}</b>
              ${opt.desc ? `<small>${esc(opt.desc)}</small>` : ''}
            </button>`
          )
          .join('')}
      </div>
    </div>`;
    ov.classList.add('show');
    const onClick = (e) => {
      e.stopPropagation();
      const btn = e.target.closest('[data-choice-idx]');
      if (!btn) return;
      const opt = choiceCfg.options[+btn.dataset.choiceIdx];
      ov.removeEventListener('click', onClick);
      ov.classList.remove('show');
      ov.innerHTML = '';
      vnChoiceOpen = false;
      sfx.ok();
      if (opt) {
        if (opt.flag) setFlag(opt.flag, opt.value !== undefined ? opt.value : true);
        if (opt.flags && typeof opt.flags === 'object') {
          for (const [fk, fv] of Object.entries(opt.flags)) setFlag(fk, fv);
        }
      }
      resolve(opt || null);
    };
    ov.addEventListener('click', onClick);
  });
}

export function showEpilogueScroll({ onWorldMap, onTitle } = {}) {
  const ov = $('epilogueScroll');
  if (!ov) return Promise.resolve();
  const CAMP = getCamp();
  const flags = getFlags();
  const isTrue = isTrueEndingMet();
  const cards = buildEpilogueCards({
    isTrueEnding: isTrue,
    flags,
    fallen: CAMP.fallen || [],
    recruited: CAMP.recruited || [],
    getSupportRank,
  });

  const flagBadges = [
    ['savedLina', '救出莉娜'],
    ['recruitedRaven', '说得寒刃雷文'],
    ['trustedJulian', '信任尤利安'],
    ['recruitedZahad', '招降沙海扎哈德'],
    ['gotWintersongBell', '寻获冬歌银铃'],
    ['shatteredAllCrystals', '碎全 4 座记忆水晶'],
  ];

  ov.innerHTML = `<div class="ep-scroll">
    <div class="ep-header ${isTrue ? 'true' : 'tragic'}">
      <div class="ep-kicker">VALDERAN CHRONICLES · EPILOGUE</div>
      <h2>《残冬之剑》全员后日谈 · ${isTrue ? '真结局《破晓无烬》' : '宿命结局《霜鸦独行》'}</h2>
      <div class="ep-flags">
        ${flagBadges
          .map(([k, lbl]) => `<span class="ep-flag ${flags[k] ? '' : 'miss'}">${flags[k] ? '✦' : '◇'} ${esc(lbl)}</span>`)
          .join('')}
      </div>
    </div>
    <div class="ep-grid">
      ${cards
        .map(
          (c) => `<article class="ep-card">
            <div class="ep-por"><img src="assets/img/portraits/${esc(c.unitId)}_${c.fate.includes('阵亡') || c.fate.includes('献祭') ? 'sad' : 'happy'}.webp" alt="${esc(c.name)}" /></div>
            <div class="ep-body">
              <div class="ep-card-top">
                <b>${esc(c.title)}</b>
                <span class="${c.fate.includes('阵亡') || c.fate.includes('献祭') ? 'fallen' : ''}">${esc(c.fate)}</span>
              </div>
              <p>${esc(c.text)}</p>
            </div>
          </article>`
        )
        .join('')}
    </div>
    <div class="ep-foot">
      <button type="button" class="ep-pri" id="epBtnWorld">前往瓦尔德兰大地图 ▶</button>
      <button type="button" id="epBtnTitle">返回标题画卷</button>
    </div>
  </div>`;

  ov.classList.add('show');
  return new Promise((resolve) => {
    const close = (cb) => {
      ov.classList.remove('show');
      sfx.ok();
      resolve();
      if (cb) cb();
    };
    const bw = $('epBtnWorld');
    const bt = $('epBtnTitle');
    if (bw) bw.onclick = () => close(onWorldMap);
    if (bt) bt.onclick = () => close(onTitle);
  });
}

export async function story(linesOrFn) {
  let rawLines = linesOrFn;
  if (typeof linesOrFn === 'function') {
    const CAMP = getCamp();
    rawLines = linesOrFn({
      flags: getFlags(),
      camp: CAMP,
      recruited: CAMP.recruited || [],
      getSupportRank,
      isTrueEnding: isTrueEndingMet(),
    });
  }
  if (!rawLines || !rawLines.length) return;
  const lines = [...rawLines];
  await preloadChapterExpressions(lines);

  const v = $('vn');
  ctxState.vnOn = true;
  vnSkip = false;
  vnChoiceOpen = false;
  curCgKey = null;
  curFxOverride = null;
  v.classList.remove('cg-mode');
  v.style.display = 'block';
  v.style.opacity = 0;
  void v.offsetWidth;
  v.style.opacity = 1;

  if ($('vnBg')) {
    $('vnBg').style.backgroundImage = `url("assets/img/cutscene/bg_${curStageKey}.webp")`;
    $('vnBg').style.opacity = 1;
  }
  const cg = $('vnCg');
  if (cg) cg.classList.remove('show');
  vnClear();
  startVnFx();

  let prev = null;
  for (let idx = 0; idx < lines.length; idx++) {
    const ln = lines[idx];
    // Never silently skip past an upcoming interactive choice block — fast-forward straight to it!
    if (vnSkip) {
      if (!Array.isArray(ln) && ln.choice) {
        vnSkip = false;
      } else if (lines.slice(idx + 1).some((x) => !Array.isArray(x) && x.choice)) {
        // Apply scene background/bgm while fast-forwarding to the interactive choice
        if (!Array.isArray(ln) && ln.bg) {
          curStageKey = resolveCutsceneBgKey(ln.bg);
          if ($('vnBg')) {
            $('vnBg').style.backgroundImage = `url("assets/img/cutscene/bg_${curStageKey}.webp")`;
            $('vnBg').style.opacity = 1;
          }
        }
        continue;
      } else {
        break;
      }
    }

    if (!Array.isArray(ln)) {
      if (ln.bgm) {
        MUS.play(ln.bgm);
        continue;
      }
      if (ln.bg) {
        const nx = lines[idx + 1];
        if (!(nx && !Array.isArray(nx) && nx.bgm)) MUS.play(BGDEF[ln.bg]);
        vnClear();
        curCgKey = null;
        curFxOverride = null;
        if (cg) cg.classList.remove('show');
        v.classList.remove('cg-mode');
        prev = null;
        await vnBg(ln.bg);
        continue;
      }
      if (ln.card) {
        await vnCard(ln.card);
        continue;
      }
      if (ln.shake) {
        vnShake(typeof ln.shake === 'number' ? ln.shake : 9);
        continue;
      }
      if (ln.flash) {
        vnFlash(typeof ln.flash === 'string' ? ln.flash : 'rgba(255,255,255,0.75)');
        continue;
      }
      if (ln.cg !== undefined) {
        await vnShowCg(ln.cg, ln.fx || null);
        continue;
      }
      if (ln.choice) {
        vnSkip = false;
        const chosen = await vnShowChoice(ln.choice);
        if (chosen && chosen.branch && chosen.branch.length) {
          await preloadChapterExpressions(chosen.branch);
          lines.splice(idx + 1, 0, ...chosen.branch);
        }
        continue;
      }
      continue;
    }

    const who = ln[0];
    const text = ln[1];
    const rawExpr = ln[2] || 'normal';
    const expr = VALID_EXPRS.includes(rawExpr) ? rawExpr : 'normal';

    if (who && !curCgKey) {
      await preloadExpressionPortrait(who, expr);
    }

    const src = who && !curCgKey && vnSrc(who, expr);
    const box = $('vnBox');
    box.style.opacity = 1;

    if (who && !curCgKey) {
      const slot =
        slotState.L.who === who
          ? 'L'
          : slotState.R.who === who
            ? 'R'
            : prev && slotState.L.who === prev
              ? 'R'
              : prev && slotState.R.who === prev
                ? 'L'
                : PN[who]
                  ? 'L'
                  : 'R';
      const sameSpeaker = slotState[slot].who === who;
      slotState[slot] = { who, expr };
      render2DSlot(slot, src, who, expr, sameSpeaker);
      syncActiveSpeakerFocus(slot);
    } else {
      syncActiveSpeakerFocus(null);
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
      badge.textContent = who && !curCgKey && exprLabels[expr] ? exprLabels[expr] : '';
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
  stopVnFx();
  curCgKey = null;
  curFxOverride = null;
  v.classList.remove('cg-mode');
  v.style.display = 'none';
  ctxState.vnOn = false;
  vnRes = null;
}

export function bindVnControls() {
  $('vn').addEventListener('click', (e) => {
    if (e.target.closest('button') || e.target.closest('.vn-choice-overlay')) return;
    vnAdvance();
  });
  $('vnSkip').onclick = () => vnSkipAll();
  $('vnAuto').onclick = () => {
    vnAuto = !vnAuto;
    $('vnAuto').classList.toggle('on', vnAuto);
    if (vnAuto && vnRes) vnRes();
  };
}
