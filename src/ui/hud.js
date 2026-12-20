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

export function log(s) {
  const p = document.createElement('p');
  p.textContent = s;
  $('log').prepend(p);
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

export function syncHud() {
  const S = ctxState.S;
  if (!S) return;
  $('obj').innerHTML = objText();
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

export function showInfo(u) {
  const el = $('info');
  if (!u) return;
  const expr = unitExpr(u, false);
  const passives = (u.bossPassives || []).map((p) => `<span class="chip boss-sk" title="${esc(p.d)}">◆${esc(p.n)}</span>`).join('');
  el.innerHTML = `<div class="uc"><canvas width="200" height="246"></canvas><div><div class="nm">${esc(u.name)}</div><div class="cls">${esc(cn(u))} · Lv ${u.lv}${u.team === 'p' ? ` · EXP ${u.exp}` : ''}</div>
  <div class="hpb ${u.team === 'e' ? 'e' : ''}"><i style="width:${(100 * u.hp) / u.mhp}%"></i></div><div><b>HP ${u.hp}</b> / ${u.mhp}${expr === 'hurt' ? ' <span class="dis">危急</span>' : ''}</div></div></div>
  <div class="stats">${['str', 'mag', 'dex', 'spd', 'lck', 'def', 'res', 'mov']
    .map((k) => `<div><span>${SN[k]}</span><b>${u[k]}</b></div>`)
    .join('')}</div>
  <div class="wl">${wps(u)
    .map((w) => {
      const up = (u.wup && u.wup[w.id]) || 0;
      return `<span class="chip">${ico(w.t)}${esc(w.n)}${up ? '+' + up : ''}${w.mt ? ` 威${w.mt + up}` : ''}</span>`;
    })
    .join('')}${[...new Set([...(u.eq || []), ...(PCLS[u.cls] && PCLS[u.cls].sk ? [PCLS[u.cls].sk] : [])])]
    .map((k) => `<span class="chip sk" title="${SKILLS[k].d}（${SKILLS[k].u}）">★${SKILLS[k].n}</span>`)
    .join('')}${passives}${u.vul ? `<span class="chip">伤药 ×${u.vul}</span>` : ''}</div>`;
  el.querySelector('canvas').getContext('2d').drawImage(portrait(u, false, expr), 0, 0, 200, 246);
}

export function showTer(x, y) {
  const t = terAt(x, y);
  $('ter').textContent = `地形：${t.n}　回避 +${t.avo}　防御 +${t.def}${t.heal ? '　回合开始回复 ' + Math.round(t.heal * 100) + '%' : ''}`;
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

export function cbSet(a, d, fa, fd) {
  const side = (u, f) =>
    `<div class="${u.team} r"><canvas width="208" height="256" data-u="${u.id}"></canvas><div><div class="n">${esc(u.name.split(' ').pop())}</div><div class="w">${
      f ? `${ico(f.w.t)} ${esc(f.w.n)} · 命中 ${f.hit} · 必杀 ${f.crit}` : '无法反击'
    }</div><div class="hpb ${u.team === 'e' ? 'e' : ''}"><i style="width:${(100 * u.hp) / u.mhp}%"></i></div><div class="hpn">${u.hp}<span class="w"> / ${u.mhp}</span></div></div></div>`;
  const P = a.team === 'p' ? [a, fa] : [d, fd];
  const E = a.team === 'p' ? [d, fd] : [a, fa];
  $('cb').innerHTML = side(...P) + side(...E);
  $('cb').style.display = 'grid';
  for (const c of $('cb').querySelectorAll('canvas')) {
    const u = ctxState.S.units.find((v) => v.id === c.dataset.u);
    if (u) c.getContext('2d').drawImage(portrait(u, true, unitExpr(u, true)), 0, 0, 208, 256);
  }
}

export function showForecastUI(curWFn) {
  const S = ctxState.S;
  const u = S.sel;
  const t = S.targets[S.ti];
  const fc = $('fc');
  showInfo(t);
  if (S.mode === 'healt') {
    fc.innerHTML = `<div class="fc-heads"><canvas width="84" height="104" data-u="${u.id}" data-e="happy"></canvas><span class="fc-vs" style="color:var(--green)">治疗</span><canvas width="84" height="104" data-u="${t.id}" data-e="${unitExpr(t, false)}"></canvas></div>
    <table><tr><th class="pb">${esc(u.name)}</th><th></th><th class="pr" style="color:var(--green)">${esc(t.name)}</th></tr><tr><td class="big">${u.hp}</td><td class="l">HP</td><td class="big">${t.hp} → ${Math.min(
      t.mhp,
      t.hp + WP.heal.heal + Math.floor(u.mag / 2)
    )}</td></tr></table><div class="hint">回复杖 · 点击目标确认</div>`;
  } else {
    const w = curWFn();
    const f = forecast(u, w, t);
    const A = f.a;
    const D = f.d;
    const nv = validW(u, t).length;
    const ta = A.tr > 0 ? '<span class="adv">▲</span>' : A.tr < 0 ? '<span class="dis">▼</span>' : '';
    const td = D ? (D.tr > 0 ? '<span class="adv">▲</span>' : D.tr < 0 ? '<span class="dis">▼</span>' : '') : '';
    const after = (hp, o) => (!o ? hp : Math.max(0, hp - o.dmg * (o.x2 ? 2 : 1)));
    const supLine =
      A.sup && (A.sup.hit || A.sup.avo || A.sup.crit)
        ? `<div class="hint" style="color:#2b639a">✦ 支援加成：命中 +${A.sup.hit} · 回避 +${A.sup.avo} · 必杀 +${A.sup.crit}（${esc(A.sup.partners.join('、'))}）</div>`
        : '';
    fc.innerHTML = `<div class="fc-heads"><canvas width="84" height="104" data-u="${u.id}" data-e="${unitExpr(u, true)}"></canvas><span class="fc-vs">VS</span><canvas width="84" height="104" data-u="${t.id}" data-e="${unitExpr(t, true)}"></canvas></div>
    <table><tr><th class="pb">${esc(u.name)}</th><th></th><th class="pr">${esc(t.name.split(' ').pop())}</th></tr>
    <tr><td>${ico(w.t)} ${esc(w.n)}${ta}${A.eff ? ' <b class="adv">特效</b>' : ''}</td><td class="l">武器</td><td>${D ? `${ico(D.w.t)} ${esc(D.w.n)}${td}` : '—'}</td></tr>
    <tr><td class="big">${u.hp}<span class="l"> → ${after(u.hp, D)}</span></td><td class="l">HP</td><td class="big">${t.hp}<span class="l"> → ${after(t.hp, A)}</span></td></tr>
    <tr><td class="big">${A.dmg}${A.x2 ? '<span class="x2">×2</span>' : ''}</td><td class="l">伤害</td><td class="big">${D ? D.dmg + (D.x2 ? '<span class="x2">×2</span>' : '') : '—'}</td></tr>
    <tr><td class="big">${A.hit}</td><td class="l">命中</td><td class="big">${D ? D.hit : '—'}</td></tr>
    <tr><td class="big">${A.crit}</td><td class="l">必杀</td><td class="big">${D ? D.crit : '—'}</td></tr></table>
    ${supLine}
    ${sigOf(u, w) ? `<div class="hint" style="color:#7a5414">★ 奥义「${esc(sigOf(u, w).n)}」发动率 ${sigRate(u)}%（伤害 ×1.5）</div>` : ''}
    <div class="hint">${S.targets.length > 1 ? '方向键切换目标 · ' : ''}${
      nv > 1 ? '<button id="sw" style="min-height:32px;padding:3px 10px;font-size:13px">换武器 (Q)</button> · ' : ''
    }点击目标确认攻击</div>`;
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
    if (cu) c.getContext('2d').drawImage(portrait(cu, false, c.dataset.e || 'normal'), 0, 0, 84, 104);
  }
  const p = tilePos(t.x, t.y);
  fc.style.display = 'block';
  const W = $('stage').clientWidth;
  fc.style.left = p.l > W / 2 ? '10px' : 'auto';
  fc.style.right = p.l > W / 2 ? 'auto' : '10px';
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
