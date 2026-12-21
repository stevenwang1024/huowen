import { SN, TS } from '../../data/constants.js';
import { WT, WP } from '../../data/weapons.js';
import { PCLS, SKILLS } from '../../data/skills.js';
import { ctxState, esc, sleep, wait, terAt, wps, K } from '../engine/state.js';
import { cn } from '../engine/camp.js';
import { forecast, validW, sigOf, sigRate } from '../engine/combat.js';
import { G3, proj3D } from '../render3d/renderer3d.js';
import { H } from '../render3d/terrain3d.js';
import { flashScr } from '../render3d/fx2d.js';
import { beep, sfx } from '../audio/sfx.js';
import { portrait, preloadExpressionPortrait } from './assets.js';

const $ = (id) => document.getElementById(id);

export const ico = (t) => `<span class="ico" style="background:${WT[t][1]}">${WT[t][0]}</span>`;

let toastTimer = null;
export function log(s) {
  const el = $('log');
  if (el) {
    const p = document.createElement('p');
    p.textContent = s;
    el.prepend(p);
  }
  // Lightweight floating single-line combat toast that auto-fades after 3s
  const toast = $('logToast');
  if (toast && s) {
    toast.textContent = s;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  }
}

export function objText() {
  const CH = ctxState.CH;
  const S = ctxState.S;
  if (!CH) return '';
  const w = CH.win;
  const b = S && S.units.find((u) => u.boss);
  const bn = b ? b.name : '敌将';
  const v =
    w.t === 'rout'
      ? '击败全部敌军'
      : w.t === 'boss'
        ? `击败 ${bn}`
        : w.t === 'seize'
          ? '塞蕾娜抵达王座并「压制」'
          : `坚守至第 ${w.n} 回合结束（或击败 ${bn}）`;
  const extras = [];
  if (S) {
    let vLeft = 0;
    let cLeft = 0;
    for (let y = 0; y < ctxState.ROWS; y++) {
      for (let x = 0; x < ctxState.COLS; x++) {
        if (ctxState.MAP[y][x] === 'V' && !(S.visited && S.visited[K(x, y)])) vLeft++;
        if (ctxState.MAP[y][x] === 'C') cLeft++;
      }
    }
    if (vLeft) extras.push(`<li><b>次要：</b>访问村庄（余 ${vLeft} 座，防范纵火）</li>`);
    if (cLeft) extras.push(`<li><b>宝箱：</b>未开启宝箱 ${cLeft} 只</li>`);
    if (CH.convoyLimit && !S.convoyEscaped && aliveHasConvoy(S)) {
      extras.push(`<li><b>限时：</b>第 ${CH.convoyLimit} 回合前击破押运队长救出莉娜</li>`);
    }
    if (CH.isFinale) {
      const broken = S.crystalsBroken || 0;
      extras.push(`<li><b>祭坛：</b>已击碎记忆水晶 ${broken} / 4 座（削弱蚀魂结界）</li>`);
    }
    if (CH.talks && CH.talks.some((_, idx) => !(S.talkDone && S.talkDone[idx]))) {
      const tk = CH.talks.find((_, idx) => !(S.talkDone && S.talkDone[idx]));
      extras.push(`<li><b>说得：</b>${esc(tk.from.join('/'))} 可靠近说得「${esc(tk.target.split(' ').pop())}」</li>`);
    }
  }
  return (
    `<li><b>胜利：</b>${esc(v)}</li><li><b>败北：</b>塞蕾娜 阵亡</li>` +
    (w.t === 'survive' && S ? `<li><b>剩余：</b>${Math.max(0, w.n - S.turn + 1)} 回合</li>` : '') +
    extras.join('')
  );
}

function aliveHasConvoy(S) {
  return S.units.some((u) => u.hp > 0 && u.ai === 'escape');
}

export function syncHud() {
  const S = ctxState.S;
  if (!S) return;
  if ($('obj')) $('obj').innerHTML = objText();
  if ($('objShort') && ctxState.CH) {
    const w = ctxState.CH.win;
    const b = S.units.find((u) => u.boss);
    const bn = b ? b.name.split(' ').pop() : '敌将';
    $('objShort').textContent =
      w.t === 'rout'
        ? '胜利：击败全部敌军'
        : w.t === 'boss'
          ? `胜利：击败 ${bn}`
          : w.t === 'seize'
            ? '胜利：压制王座'
            : `胜利：坚守 ${Math.max(0, w.n - S.turn + 1)} 回合`;
  }
  $('tn').textContent = S.turn;
  $('ph').textContent = S.phase === 'player' ? '我军' : '敌军';
  $('pc').textContent = S.pulse;
  $('bPulse').disabled = !S.hist.length || !S.pulse || S.phase !== 'player';
  $('bEnd').disabled = S.phase !== 'player';
  $('bDanger').classList.toggle('on', S.danger);
}

export function unitExpr(u, combat = false) {
  if (!u) return 'normal';
  if (u.hp > 0 && u.hp / u.mhp < 0.3) return 'hurt';
  return combat ? 'angry' : 'normal';
}

let lastTerText = '地形：—';
export function showInfo(u) {
  const el = $('info');
  if (!el) return;
  if (!u) {
    el.classList.remove('show');
    return;
  }
  const expr = unitExpr(u, false);
  const wList = wps(u);
  const eqW = wList[0];
  const up = eqW && u.wup ? u.wup[eqW.id] || 0 : 0;
  const passives = (u.bossPassives || []).map((p) => `<span class="chip boss-sk" title="${esc(p.d)}">◆${esc(p.n)}</span>`).join('');
  el.innerHTML = `<div class="uf-top">
    <div class="uf-dia ${u.team}"><canvas width="128" height="128"></canvas></div>
    <div class="uf-meta">
      <div class="uf-nm">${esc(u.name)} <small>Lv.${u.lv}</small></div>
      <div class="uf-cls">${esc(cn(u))}${u.team === 'p' ? ` · EXP ${u.exp}` : ''}</div>
      <div class="uf-hp-row">
        <div class="hpb ${u.team === 'e' ? 'e' : ''}"><i style="width:${(100 * u.hp) / u.mhp}%"></i></div>
        <b>${u.hp}/${u.mhp}</b>
      </div>
    </div>
  </div>
  <div class="uf-stats">${['str', 'mag', 'dex', 'spd', 'def', 'res', 'mov']
    .map((k) => `<span><i>${SN[k]}</i><b>${u[k]}</b></span>`)
    .join('')}</div>
  <div class="uf-foot">
    ${eqW ? `<span class="uf-wp">${ico(eqW.t)}${esc(eqW.n)}${up ? '+' + up : ''}</span>` : ''}
    ${passives}
    <span class="uf-ter">${esc(lastTerText)}</span>
  </div>`;
  const cv = el.querySelector('canvas');
  const img = portrait(u, false, expr);
  if (cv && img && img.width && img.height) {
    const g = cv.getContext('2d');
    const crop = Math.min(img.width, img.height) * 0.72;
    const sx = (img.width - crop) * 0.5;
    const sy = Math.max(0, Math.min(img.height - crop, img.height * 0.08));
    g.drawImage(img, sx, sy, crop, crop, 0, 0, 128, 128);
  }
  el.classList.add('show');
}

export function showTer(x, y) {
  const t = terAt(x, y);
  lastTerText = `${t.n} · 避+${t.avo} 防+${t.def}${t.heal ? ' 回' + Math.round(t.heal * 100) + '%' : ''}`;
  if ($('ter')) $('ter').textContent = `地形：${lastTerText}`;
  const ft = document.querySelector('#info .uf-ter');
  if (ft) ft.textContent = lastTerText;
}

export function hideAll() {
  $('menu').style.display = 'none';
  $('fc').style.display = 'none';
  $('cb').style.display = 'none';
  $('dlg').style.display = 'none';
  $('lvl').style.display = 'none';
}

export function banner(txt, cls) {
  const b = $('bn');
  b.className = cls;
  b.textContent = txt;
  void b.offsetWidth;
  b.classList.add('show');
  return sleep(1250);
}

export function tilePos(x, y) {
  if (ctxState.use3D && G3.ok) {
    const h = Math.max(0, H(x + 0.5, y + 0.5)) + 0.45;
    const p = proj3D(x + 0.5, h, y + 0.5);
    const q = proj3D(x + 1.5, h, y + 0.5);
    const w = q && p ? Math.max(24, Math.hypot(q.x - p.x, q.y - p.y)) : 40;
    return p ? { l: p.x - w / 2, t: p.y - w / 2, s: w / TS } : { l: 0, t: 0, s: 1 };
  }
  const cv = $('map');
  const r = cv.getBoundingClientRect();
  const s = r.width / (ctxState.COLS * TS);
  return { l: x * TS * s, t: y * TS * s, s };
}

/* Fire Emblem: Three Houses Symmetrical Blue-Gold / Red-Gold 3D Combat Close-Up HUD Banners */
export function cbSet(a, d, fa, fd) {
  const side = (u, f) => {
    const isAlly = u.team === 'p';
    const curHp = u._dispHp != null ? u._dispHp : u.hp;
    const pct = Math.max(0, Math.min(100, (100 * curHp) / Math.max(1, u.mhp)));
    const shortName = esc(u.name.split(' ').pop());
    const wpHtml = f
      ? `${ico(f.w.t)} <span>${esc(f.w.n)}</span>${f.x2 ? '<em class="fe-x2">×2</em>' : ''}`
      : '<span class="fe-nocnt">无法反击</span>';
    return `<div class="fe-cb-wing ${isAlly ? 'p' : 'e'}" data-cb-uid="${u.id}">
      <div class="fe-cb-namebar"><i class="fe-dia"></i><span>${shortName}</span><i class="fe-dia"></i></div>
      <div class="fe-cb-hprow">
        <div class="fe-hp-dia"><b>${Math.round(curHp)}</b></div>
        <div class="fe-hp-track"><i style="width:${pct}%"></i></div>
      </div>
      <div class="fe-cb-weapon"><i class="fe-dot"></i>${wpHtml}<i class="fe-dot"></i></div>
      <div class="fe-cb-stats">
        <div class="fe-stat-col"><span>威力</span><b>${f ? f.dmg : '—'}</b></div>
        <div class="fe-stat-col"><span>命中</span><b>${f ? f.hit : '—'}</b></div>
        <div class="fe-stat-col"><span>必杀</span><b>${f ? f.crit : '—'}</b></div>
      </div>
    </div>`;
  };
  const P = a.team === 'p' ? [a, fa] : [d, fd];
  const E = a.team === 'p' ? [d, fd] : [a, fa];
  $('cb').innerHTML = side(...P) + side(...E);
  $('cb').style.display = 'flex';
}

/* Smoothly update combat banner HP bar & counter in-place (zero DOM rebuild flicker!) */
export function cbUpdateHp(units) {
  const cb = $('cb');
  if (!cb || cb.style.display === 'none') return;
  for (const u of units) {
    const wing = cb.querySelector(`.fe-cb-wing[data-cb-uid="${u.id}"]`);
    if (!wing) continue;
    const curHp = u._dispHp != null ? u._dispHp : u.hp;
    const pct = Math.max(0, Math.min(100, (100 * curHp) / Math.max(1, u.mhp)));
    const numEl = wing.querySelector('.fe-hp-dia b');
    const barEl = wing.querySelector('.fe-hp-track i');
    if (numEl) numEl.textContent = String(Math.max(0, Math.round(curHp)));
    if (barEl) {
      barEl.style.transition = 'none';
      barEl.style.width = `${pct.toFixed(2)}%`;
    }
  }
}

/* Classical Fire Emblem: Three Houses Ivory Parchment & Dual-Diamond Forecast Panel */
export function showForecastUI(curWFn) {
  const S = ctxState.S;
  const u = S.sel;
  const t = S.targets[S.ti];
  const fc = $('fc');
  showInfo(t);

  if (S.mode === 'healt') {
    const afterHp = Math.min(t.mhp, t.hp + WP.heal.heal + Math.floor(u.mag / 2));
    fc.innerHTML = `
      <div class="fe-fc-banner p"><span>${esc(u.name)}</span></div>
      <div class="fe-fc-strip">${ico('staff')} <span>回复杖 · 圣光疗愈</span></div>
      <div class="fe-fc-duel">
        <div class="fe-fc-dia p"><canvas width="128" height="128" data-u="${u.id}" data-e="happy"></canvas></div>
        <div class="fe-fc-dia g"><canvas width="128" height="128" data-u="${t.id}" data-e="${unitExpr(t, false)}"></canvas></div>
      </div>
      <div class="fe-fc-hpbar">
        <span class="fe-hp-num">${u.hp}</span>
        <div class="fe-hp-half p"><i style="width:${(100 * u.hp) / u.mhp}%"></i></div>
        <div class="fe-hp-badge"><span>HP</span></div>
        <div class="fe-hp-half g"><i style="width:${(100 * afterHp) / t.mhp}%"></i></div>
        <span class="fe-hp-num">${afterHp}</span>
      </div>
      <div class="fe-fc-hint">点击目标确认治疗 · 回复 +${afterHp - t.hp} HP</div>
    `;
  } else {
    const w = curWFn();
    const f = forecast(u, w, t);
    const A = f.a;
    const D = f.d;
    const nv = validW(u, t).length;
    const ta = A.tr > 0 ? '<span class="adv">▲</span>' : A.tr < 0 ? '<span class="dis">▼</span>' : '';
    const td = D ? (D.tr > 0 ? '<span class="adv">▲</span>' : D.tr < 0 ? '<span class="dis">▼</span>' : '') : '';
    const after = (hp, o) => (!o ? hp : Math.max(0, hp - o.dmg * (o.x2 ? 2 : 1)));
    const aAfter = after(u.hp, D);
    const dAfter = after(t.hp, A);
    const aCurPct = Math.round((100 * u.hp) / u.mhp);
    const aAftPct = Math.round((100 * aAfter) / u.mhp);
    const dCurPct = Math.round((100 * t.hp) / t.mhp);
    const dAftPct = Math.round((100 * dAfter) / t.mhp);

    const supHtml =
      A.sup && (A.sup.hit || A.sup.avo || A.sup.crit)
        ? `<div class="fe-fc-sup">✦ 支援：命+${A.sup.hit} 避+${A.sup.avo} 必+${A.sup.crit}（${esc(A.sup.partners.join('、'))}）</div>`
        : '';
    const sigHtml = sigOf(u, w)
      ? `<div class="fe-fc-sig">★ 奥义「${esc(sigOf(u, w).n)}」${sigRate(u)}%</div>`
      : '';

    fc.innerHTML = `
      <div class="fe-fc-banner p"><span>${esc(u.name)}</span></div>
      <div class="fe-fc-strip">
        ${ico(w.t)} <b>${esc(w.n)}</b>${ta}${A.eff ? '<em class="fe-eff">特效</em>' : ''}
        ${nv > 1 ? '<button id="sw" class="fe-sw-btn">换武器 (Q)</button>' : ''}
      </div>
      <div class="fe-fc-duel">
        <div class="fe-fc-side">
          <div class="fe-fc-dia p"><canvas width="128" height="128" data-u="${u.id}" data-e="${unitExpr(u, true)}"></canvas></div>
          <div class="fe-fc-after ${aAfter === 0 ? 'ko' : ''}">${aAfter}</div>
        </div>
        <div class="fe-fc-side">
          <div class="fe-fc-dia e"><canvas width="128" height="128" data-u="${t.id}" data-e="${unitExpr(t, true)}"></canvas></div>
          <div class="fe-fc-after ${dAfter === 0 ? 'ko' : ''}">${dAfter}</div>
        </div>
      </div>
      <div class="fe-fc-hpbar">
        <span class="fe-hp-num">${u.hp}</span>
        <div class="fe-hp-half p">
          <em style="width:${aCurPct}%"></em>
          <i style="width:${aAftPct}%"></i>
        </div>
        <div class="fe-hp-badge"><span>HP</span></div>
        <div class="fe-hp-half e">
          <em style="width:${dCurPct}%"></em>
          <i style="width:${dAftPct}%"></i>
        </div>
        <span class="fe-hp-num">${t.hp}</span>
      </div>
      <div class="fe-fc-parch">
        <div class="fe-fc-col p">
          <div><b>${A.dmg}</b>${A.x2 ? '<em class="fe-x2">×2</em>' : ''}</div>
          <div class="fe-hit">${A.hit}</div>
          <div>${A.crit}</div>
        </div>
        <div class="fe-fc-mid">
          <span>威力</span>
          <span>命中</span>
          <span>必杀</span>
        </div>
        <div class="fe-fc-col e">
          <div><b>${D ? D.dmg : '—'}</b>${D && D.x2 ? '<em class="fe-x2">×2</em>' : ''}</div>
          <div class="fe-hit">${D ? D.hit : '—'}</div>
          <div>${D ? D.crit : '—'}</div>
        </div>
      </div>
      ${supHtml}${sigHtml}
      <div class="fe-fc-banner e"><span>${esc(t.name.split(' ').pop())}</span></div>
      <div class="fe-fc-strip e">${D ? `${ico(D.w.t)} <b>${esc(D.w.n)}</b>${td}` : '<span>无法反击</span>'}</div>
      <div class="fe-fc-hint">${S.targets.length > 1 ? '方向键切目标 · ' : ''}点击目标确认交战</div>
    `;
    const sw = fc.querySelector('#sw');
    if (sw) {
      sw.onclick = (e) => {
        e.stopPropagation();
        S.wi++;
        showForecastUI(curWFn);
        sfx.sel();
      };
    }
  }
  for (const c of fc.querySelectorAll('canvas[data-u]')) {
    const cu = ctxState.S.units.find((v) => v.id === c.dataset.u);
    if (cu) {
      const img = portrait(cu, false, c.dataset.e || 'normal');
      if (img && img.width && img.height) {
        const g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        const crop = Math.min(img.width, img.height) * 0.72;
        const sx = (img.width - crop) * 0.5;
        const sy = Math.max(0, Math.min(img.height - crop, img.height * 0.08));
        g.drawImage(img, sx, sy, crop, crop, 0, 0, c.width, c.height);
      }
    }
  }
  const p = tilePos(t.x, t.y);
  fc.style.display = 'block';
  const W = $('stage').clientWidth;
  fc.style.left = p.l > W / 2 ? '12px' : 'auto';
  fc.style.right = p.l > W / 2 ? 'auto' : '12px';
}

/* Crit / Signature Cut-in with angry/special expression portrait */
export async function critCut(u, txt) {
  await preloadExpressionPortrait(u.name, 'angry');
  const c = $('cut');
  c.className = 'cut show ' + u.team + (txt ? ' pr' : '');
  c.querySelector('b').textContent = txt || '必杀!';
  const cv2 = c.querySelector('canvas');
  const g = cv2.getContext('2d');
  g.clearRect(0, 0, 416, 512);
  g.drawImage(portrait(u, true, 'angry'), 0, 0);
  void c.offsetWidth;
  c.classList.add('go');
  beep(300, 0.35, 'sawtooth', 0.05, 900);
  flashScr('255,255,255', 0.35);
  await wait(620);
  c.className = 'cut';
}
