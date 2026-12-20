import { SK, SN, SKIN, BOOK_COST, TRAIN_COST, WUP_COST, PROM_LV, MAX_TRAIN_PER_CH } from '../../data/constants.js';
import { PCLS, COPT, SKILLS } from '../../data/skills.js';
import { WP, PROMW } from '../../data/weapons.js';
import { SUPPORT_BONUSES, SUPPORT_RANK_NAMES } from '../../data/supports.js';
import { ctxState, esc, wps } from '../engine/state.js';
import {
  getCamp,
  cu,
  cn,
  saveCamp,
  saveParty,
  setClass,
  doPromote,
  getTrainLeft,
  useTrainCharge,
} from '../engine/camp.js';
import { getSupportsForUnit, unlockSupportRank } from '../engine/supports.js';
import { sfx } from '../audio/sfx.js';
import { MUS } from '../audio/bgm.js';
import { portrait, clearArt } from './assets.js';
import { story } from './vn.js';

const $ = (id) => document.getElementById(id);

let campSel = 0;
let campTab = 'equip'; // 'equip' | 'support'
let campRes = null;
let campMsg = '';

function campUnits() {
  return ctxState.S.units.filter((u) => u.team === 'p' && u.hp > 0);
}

export function openCamp() {
  return new Promise((r) => {
    campRes = r;
    ctxState.S.mode = 'camp';
    campSel = 0;
    campTab = 'equip';
    campMsg = '';
    $('camp').style.display = 'flex';
    drawCamp();
  });
}

function renderSupportPanel(u) {
  const list = getSupportsForUnit(u.name);
  if (!list.length) {
    return `<div class="sec"><h4>支援对话</h4><p class="muted">${esc(u.name)} 暂无已收录的支援对象。</p></div>`;
  }
  return `<div class="sec">
    <h4>支援对话 · 羁绊等级 <span class="muted">（战场内 3 格范围内提供命中/回避/必杀加成；并肩作战或治疗可提升羁绊）</span></h4>
    <div class="sup-list">${list
      .map((item) => {
        const b = SUPPORT_BONUSES[item.rank];
        const bonusTxt = item.rank
          ? `命中 +${b.hit} · 回避 +${b.avo} · 必杀 +${b.crit}`
          : '尚未建立支援等级';
        const pct = Math.min(100, Math.round((item.pts / item.nextGoal) * 100));
        const unlockBtn = item.unlockable
          ? `<button class="sup-go" data-sup-partner="${esc(item.partner)}" data-sup-rank="${item.unlockable}" data-sup-unlock="1">★ 观看 ${item.unlockableName} 支援对话（升级！）</button>`
          : item.rank >= 3
            ? `<span class="sup-max">✦ 羁绊已达最高 A 级</span>`
            : `<span class="muted">距离 ${SUPPORT_RANK_NAMES[item.rank + 1]} 级：${item.pts} / ${item.nextGoal}</span>`;
        const replays = [];
        for (let rk = 1; rk <= item.rank; rk++) {
          replays.push(
            `<button class="sup-re" data-sup-partner="${esc(item.partner)}" data-sup-rank="${rk}">重温 ${SUPPORT_RANK_NAMES[rk]}</button>`
          );
        }
        return `<div class="sup-card ${item.unlockable ? 'ready' : ''}">
          <div class="sup-top">
            <div><b>${esc(u.name)} × ${esc(item.partner)}</b> <span class="sup-title">「${esc(item.title)}」</span></div>
            <span class="sup-rank r${item.rank}">${item.rank ? `Rank ${item.rankName}` : '未解锁'}</span>
          </div>
          <div class="sup-bonus">${bonusTxt}</div>
          <div class="sup-bar"><i style="width:${pct}%"></i></div>
          <div class="sup-act">${unlockBtn}${replays.join('')}</div>
        </div>`;
      })
      .join('')}</div>
  </div>`;
}

export function drawCamp() {
  const CAMP = getCamp();
  const CH = ctxState.CH;
  const us = campUnits();
  if (campSel >= us.length) campSel = 0;
  const u = us[campSel];
  const c = cu(u.name);
  const el = $('camp');
  const wpl = wps(u).filter((w) => w.t !== 'staff');
  const trainLeft = getTrainLeft(ctxState.CHI);

  // Count total unlockable supports across roster for badge indicator
  const totalReadySup = us.reduce(
    (acc, v) => acc + getSupportsForUnit(v.name).filter((s) => s.unlockable).length,
    0
  );
  const unitReadySup = getSupportsForUnit(u.name).filter((s) => s.unlockable).length;

  el.innerHTML = `<div class="ch"><b>出击准备 · ${esc(CH.n)}「${esc(CH.t)}」</b>
    <div class="ctabs">
      <button data-tab="equip" class="${campTab === 'equip' ? 'sel' : ''}">整备养成</button>
      <button data-tab="support" class="${campTab === 'support' ? 'sel' : ''}">支援对话${
        totalReadySup ? ` <span class="sup-dot">${Math.ceil(totalReadySup / 2)}</span>` : ''
      }</button>
    </div>
    <span class="pts">军功 <b>${CAMP.pts}</b></span><button id="cGo" class="go">出击 ▶</button></div>
  <div class="cb2"><div class="ul">${us
    .map((v, i) => {
      const hasReady = getSupportsForUnit(v.name).some((s) => s.unlockable);
      return `<button data-u="${i}" class="${i === campSel ? 'sel' : ''}"><canvas width="104" height="128" data-p="${i}"></canvas><span>${esc(
        v.name
      )}${hasReady ? ' <b style="color:#ffd34a">✦</b>' : ''}<small>Lv ${v.lv} · ${esc(cn(v))}</small></span></button>`;
    })
    .join('')}</div>
  <div class="det">
   <div class="sec top"><canvas width="208" height="256" id="cP"></canvas><div><div class="nm">${esc(u.name)}</div><div class="cls">${u.prom ? '★ ' : ''}${esc(cn(u))} · Lv ${u.lv} · EXP ${u.exp}${
     u.prom ? '' : ` · Lv ${PROM_LV} 自动晋升`
   }</div>
    <div class="stats">${['hp', 'str', 'mag', 'dex', 'spd', 'lck', 'def', 'res', 'mov']
      .map((k) => `<div><span>${SN[k]}</span><b>${k === 'hp' ? u.mhp : u[k]}</b></div>`)
      .join('')}</div>
    <div class="row">
      <button id="cTrain" ${CAMP.pts < TRAIN_COST || u.lv >= 20 || trainLeft <= 0 ? 'disabled' : ''}>特训 +50 EXP（${TRAIN_COST} 军功 · 本章剩余 ${trainLeft}/${MAX_TRAIN_PER_CH} 次）</button>
      ${
        campTab === 'equip' && unitReadySup
          ? `<button data-tab="support" class="sup-jump">✦ 有可解锁支援对话（${unitReadySup}）</button>`
          : ''
      }
    </div></div></div>
   ${campMsg ? `<div class="msg">${campMsg}</div>` : ''}
   ${
     campTab === 'support'
       ? renderSupportPanel(u)
       : `<div class="sec"><h4>职业</h4><div class="row">${(COPT[u.name] || [u.cls])
           .map(
             (k) =>
               `<button data-c="${k}" class="${u.cls === k ? 'sel' : ''}" title="${esc(PCLS[k].d)}">${esc(
                 u.prom ? PCLS[k].pn : PCLS[k].n
               )}<small>${esc(PCLS[k].d)}</small></button>`
           )
           .join('')}</div></div>
   <div class="sec"><h4>技能 <span class="muted">（最多装备 2 个${
     PCLS[u.cls] && PCLS[u.cls].sk ? `，职业自带「${SKILLS[PCLS[u.cls].sk].n}」` : ''
   }）</span></h4><div class="row">${
     c.learn.length
       ? c.learn
           .map(
             (k) =>
               `<button data-s="${k}" class="${u.eq.includes(k) ? 'sel' : ''}">${SKILLS[k].n}<small>${SKILLS[k].d}</small></button>`
           )
           .join('')
       : '<span class="muted">还没有学会技能。用下面的技能书学习。</span>'
   }</div>
    <p class="muted bkinfo">点击已学会的技能来装备或卸下。技能是被动效果，装备后在战斗中自动生效。</p>
    <h4>技能书 <span class="muted">（持有的书可免费学习，没有则花 ${BOOK_COST} 军功购买）</span></h4>
    <p class="muted bkinfo">使用技能书可让当前角色永久学会一个技能（每本只能给一人用）。每通关一章会随机获得一本。</p>
    <div class="row bk">${Object.keys(SKILLS)
      .map((k) => {
        const n = CAMP.books[k] || 0;
        const lr = c.learn.includes(k);
        const S0 = SKILLS[k];
        return `<button data-b="${k}" title="${S0.d}：${S0.u}" ${lr || (!n && CAMP.pts < BOOK_COST) ? 'disabled' : ''}><b>${S0.n}${
          n ? ` ×${n}` : ''
        }</b><small class="ef">${S0.d}</small><small class="us">${S0.u}</small><small>${
          lr ? '✓ 已学会' : n ? '▶ 点击学习（消耗 1 本）' : `▶ 购买并学习 ${BOOK_COST}`
        }</small></button>`;
      })
      .join('')}</div></div>
   <div class="sec"><h4>武器强化 <span class="muted">（每级 威力 +1，最多 +3）</span></h4><div class="row">${wpl
     .map((w) => {
       const n = u.wup[w.id] || 0;
       return `<button data-w="${w.id}" ${n >= 3 || CAMP.pts < WUP_COST[n] ? 'disabled' : ''}>${esc(w.n)}${
         n ? ' +' + n : ''
       }<small>${n >= 3 ? '已满级' : `强化 ${WUP_COST[n]}`}</small></button>`;
     })
     .join('')}</div></div>
   <div class="sec"><h4>皮肤</h4><div class="row">${SKIN.map(
     (s, i) => `<button data-k="${i}" class="${(u.skin || 0) === i ? 'sel' : ''}">${s.n}</button>`
   ).join('')}</div></div>`
   }
  </div></div>`;
  el.querySelectorAll('canvas[data-p]').forEach((cv) =>
    cv.getContext('2d').drawImage(portrait(us[+cv.dataset.p]), 0, 0, 104, 128)
  );
  $('cP').getContext('2d').drawImage(portrait(u), 0, 0, 208, 256);
}

async function campAct(e) {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const CAMP = getCamp();
  const us = campUnits();
  const u = us[campSel];
  const c = cu(u.name);
  campMsg = '';

  if (b.id === 'cGo') {
    $('camp').style.display = 'none';
    saveParty(ctxState.CHI);
    saveCamp();
    sfx.ok();
    const r = campRes;
    campRes = null;
    if (r) r();
    return;
  }
  if (b.dataset.tab) {
    campTab = b.dataset.tab;
    sfx.sel();
    drawCamp();
    return;
  }
  if (b.dataset.supPartner && b.dataset.supRank) {
    const partner = b.dataset.supPartner;
    const rank = +b.dataset.supRank;
    const isUnlock = !!b.dataset.supUnlock;
    const item = getSupportsForUnit(u.name).find((s) => s.partner === partner);
    if (item && item.scenes && item.scenes[rank]) {
      sfx.ok();
      await story(item.scenes[rank]);
      MUS.play('prep');
      if (isUnlock && unlockSupportRank(u.name, partner, rank)) {
        const bns = SUPPORT_BONUSES[rank];
        campMsg = `✦ ${esc(u.name)} 与 ${esc(partner)} 的支援等级提升至 <b>${SUPPORT_RANK_NAMES[rank]}</b>！（3 格内命中 +${bns.hit} / 回避 +${bns.avo} / 必杀 +${bns.crit}）`;
        sfx.lv();
      }
      drawCamp();
    }
    return;
  }
  if (b.dataset.u != null) {
    campSel = +b.dataset.u;
  } else if (b.dataset.c) {
    setClass(u, b.dataset.c);
    c.cls = b.dataset.c;
    clearArt(u);
    campMsg = `${u.name} 转职为「${cn(u)}」`;
  } else if (b.dataset.s) {
    const k = b.dataset.s;
    if (u.eq.includes(k)) u.eq = u.eq.filter((x) => x !== k);
    else if (u.eq.length < 2) u.eq.push(k);
    else {
      campMsg = '最多装备 2 个技能，先卸下一个';
      sfx.no();
    }
    c.eq = [...u.eq];
  } else if (b.dataset.b) {
    const k = b.dataset.b;
    if (CAMP.books[k]) CAMP.books[k]--;
    else CAMP.pts -= BOOK_COST;
    c.learn.push(k);
    if (u.eq.length < 2) {
      u.eq.push(k);
      c.eq = [...u.eq];
    }
    campMsg = `${u.name} 学会了「${SKILLS[k].n}」`;
    sfx.lv();
  } else if (b.dataset.w) {
    const id = b.dataset.w;
    const n = u.wup[id] || 0;
    CAMP.pts -= WUP_COST[n];
    u.wup[id] = n + 1;
    c.wup = { ...u.wup };
    campMsg = `${WP[id].n} 强化到 +${n + 1}`;
    sfx.ok();
  } else if (b.dataset.k != null) {
    u.skin = +b.dataset.k;
    c.skin = u.skin;
    clearArt(u);
  } else if (b.id === 'cTrain') {
    if (getTrainLeft(ctxState.CHI) <= 0) {
      campMsg = `本章特训次数已用完（每章上限 ${MAX_TRAIN_PER_CH} 次）`;
      sfx.no();
      drawCamp();
      return;
    }
    CAMP.pts -= TRAIN_COST;
    useTrainCharge(ctxState.CHI);
    u.exp += 50;
    const up = [];
    while (u.exp >= 100 && u.lv < 20) {
      u.exp -= 100;
      u.lv++;
      SK.forEach((k, i) => {
        if (Math.random() * 100 < u.gr[i] + ctxState.DF.gr) {
          up.push(SN[k]);
          if (k === 'hp') {
            u.mhp++;
            u.hp++;
          } else u[k]++;
        }
      });
    }
    campMsg =
      up.length || u.exp < 50
        ? `升到 Lv ${u.lv}！${up.length ? up.join('、') + ' +1' : '（这次没有成长）'}`
        : `获得 50 EXP（${u.exp}/100）`;
    if (!u.prom && u.lv >= PROM_LV) {
      const r = doPromote(u);
      campMsg += `<br>★ 晋升！${esc(r.old)} → ${esc(cn(u))}：${Object.entries(r.b)
        .map(([k, v]) => SN[k] + '+' + v)
        .join(' ')} 移动+1，获得「${WP[PROMW[u.name]].n}」`;
    }
    sfx.lv();
  }
  saveCamp();
  drawCamp();
  if (!b.dataset.u) sfx.sel();
}

export function bindCampControls() {
  $('camp').addEventListener('click', campAct);
}
