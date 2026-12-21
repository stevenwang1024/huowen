import { OUTFITS } from '../../data/constants.js';
import { WP, WT } from '../../data/weapons.js';
import { CHS } from '../../data/chapters.js';
import { WORLD_NODES, SIDE_CHAPTERS, CARAVAN_STOCK, buildSkirmishChapter } from '../../data/worldmap.js';
import { ctxState, esc } from '../engine/state.js';
import { getCamp, saveCamp, getPartyAvgLevel, unlockSkin, getFlag } from '../engine/camp.js';
import { WorldMap2D } from '../render3d/worldmap2d.js';
import { sfx } from '../audio/sfx.js';
import { MUS } from '../audio/bgm.js';

const $ = (id) => document.getElementById(id);

let map3d = null;
let selectedNode = WORLD_NODES[0];
let shopOpen = false;
let shopTab = 'weapons';
let shopMsg = '';
let callbacks = {
  onLaunchBattle: null,
  onOpenRoster: null,
  onToTitle: null,
};

function getNodeState(node) {
  const CAMP = getCamp();
  if (node.lockedExpansion) {
    return { unlocked: false, cleared: false, statusText: '后续资料片据点' };
  }
  if (node.type === 'main') {
    const unlocked = node.chIndex <= ctxState.PROG;
    const cleared = node.chIndex < ctxState.PROG;
    return {
      unlocked,
      cleared,
      statusText: cleared ? '已收复（可重战）' : unlocked ? '当前主线目标' : '通关上一章解锁',
    };
  }
  if (node.type === 'side') {
    const cleared = (CAMP.clearedSide || []).includes(node.sideId);
    const progOk = ctxState.PROG >= (node.unlockProg || 0);
    const flagOk = !node.needFlag || getFlag(node.needFlag) || ctxState.PROG >= 8;
    const unlocked = progOk && flagOk;
    return {
      unlocked,
      cleared,
      statusText: cleared
        ? '已通关（可重温）'
        : unlocked
          ? '可出征 · 专属秘宝'
          : node.needFlag
            ? '第 7 章信任尤利安解锁'
            : `通关第 ${node.unlockProg} 章解锁`,
    };
  }
  if (node.type === 'skirmish') {
    return {
      unlocked: true,
      cleared: false,
      statusText: '动态遭遇战 · 随时刷新',
    };
  }
  return { unlocked: true, cleared: false, statusText: '随时可补给整备' };
}

function typeLabel(t) {
  return t === 'main' ? '主线章节' : t === 'side' ? '支线外传' : t === 'skirmish' ? '打野遭遇战' : '随行商队';
}

function renderWorldHud() {
  const CAMP = getCamp();
  const resEl = $('wmResources');
  if (resEl) {
    resEl.innerHTML = `
      <span class="wm-pill gold">军功 <b>${CAMP.pts}</b></span>
      <span class="wm-pill ore">强化矿石 <b>${CAMP.ore || 0}</b></span>
      <span class="wm-pill seal">转职印章 <b>${CAMP.seals || 0}</b></span>
    `;
  }

  // Quick node list on left
  const listEl = $('wmNodeList');
  if (listEl) {
    listEl.innerHTML = WORLD_NODES.filter((n) => !n.lockedExpansion)
      .map((n) => {
        const st = getNodeState(n);
        const sel = selectedNode && selectedNode.id === n.id;
        return `<button class="wm-node-btn ${n.type} ${sel ? 'sel' : ''} ${st.unlocked ? '' : 'locked'}" data-wm-node="${n.id}" ${
          st.unlocked ? '' : 'disabled'
        }>
          <span class="wm-dot ${n.type}"></span>
          <span><b>${esc(n.name)}</b><small>${esc(n.sub)}</small></span>
          ${st.cleared ? '<i class="wm-chk">✓</i>' : ''}
        </button>`;
      })
      .join('');
  }

  // Right inspector card
  const card = $('wmCard');
  if (card && selectedNode) {
    const n = selectedNode;
    const st = getNodeState(n);
    const avgLv = Math.round(getPartyAvgLevel());
    const recText =
      n.type === 'caravan'
        ? '全天候行商补给'
        : n.type === 'skirmish'
          ? `动态 Lv ${Math.max(n.recLv, avgLv)}`
          : `建议 Lv ${n.recLv}`;
    const btnLabel =
      n.type === 'caravan'
        ? '进入军需商队'
        : n.type === 'skirmish'
          ? '发起遭遇战 ▶'
          : st.cleared
            ? '再次出征 ▶'
            : '率军出征 ▶';
    card.innerHTML = `
      <div class="wm-badge-row">
        <span class="wm-type-badge ${n.type}">${typeLabel(n.type)}</span>
        <span class="wm-region">${esc(n.region)} · ${recText}</span>
      </div>
      <h3>${esc(n.name)}</h3>
      <div class="wm-sub">${esc(n.sub)} · <em>${esc(st.statusText)}</em></div>
      <p class="wm-desc">${esc(n.desc)}</p>
      <div class="wm-rew">
        <div class="wm-rew-lbl">战利品与特色</div>
        <div class="wm-rew-tags">${n.rewards.map((r) => `<span>✦ ${esc(r)}</span>`).join('')}</div>
      </div>
      <button id="wmLaunchBtn" class="wm-launch" ${st.unlocked ? '' : 'disabled'}>${st.unlocked ? btnLabel : '🔒 尚未解锁'}</button>
    `;
  }

  renderCaravanModal();
}

function renderCaravanModal() {
  const modal = $('wmShopModal');
  if (!modal) return;
  if (!shopOpen) {
    modal.style.display = 'none';
    return;
  }
  modal.style.display = 'grid';
  const CAMP = getCamp();

  let bodyHtml = '';
  if (shopTab === 'weapons') {
    bodyHtml = `<div class="shop-grid">${CARAVAN_STOCK.weapons
      .map((wid) => {
        const w = WP[wid];
        if (!w) return '';
        const owned = (CAMP.inventory || []).filter((x) => x === wid).length;
        const price = w.price || 200;
        return `<div class="shop-item">
          <div class="shop-top">
            <span class="ico" style="background:${WT[w.t][1]}">${WT[w.t][0]}</span>
            <b>${esc(w.n)}</b>
            ${owned ? `<span class="shop-own">军械库 ×${owned}</span>` : ''}
          </div>
          <div class="shop-meta">威力 ${w.mt || w.heal} · 命中 ${w.hit || 100} · 必杀 ${w.crit || 0} · 射程 ${w.r[0]}–${w.r[1]}</div>
          <div class="shop-act">
            <button data-buy-weapon="${wid}" ${CAMP.pts < price ? 'disabled' : ''}>购入 ${price} 军功</button>
            ${owned ? `<button class="sell" data-sell-weapon="${wid}">出售 +${Math.round(price * 0.6)}</button>` : ''}
          </div>
        </div>`;
      })
      .join('')}</div>`;
  } else if (shopTab === 'supplies') {
    bodyHtml = `<div class="shop-grid">${CARAVAN_STOCK.supplies
      .map(
        (sp) => `<div class="shop-item">
          <div class="shop-top"><b>${esc(sp.n)}</b></div>
          <div class="shop-meta">${esc(sp.desc)}</div>
          <div class="shop-act">
            <button data-buy-supply="${sp.id}" ${CAMP.pts < sp.cost ? 'disabled' : ''}>购入 ${sp.cost} 军功</button>
          </div>
        </div>`
      )
      .join('')}</div>`;
  } else {
    bodyHtml = `<div class="shop-grid">${CARAVAN_STOCK.skins
      .map((sid) => {
        const sk = OUTFITS[sid];
        if (!sk) return '';
        const unlocked = (CAMP.unlockedSkins || []).includes(sid);
        return `<div class="shop-item ${unlocked ? 'owned' : ''}">
          <div class="shop-top"><b>${esc(sk.n)}</b><span class="shop-own">${esc(sk.badge)}</span></div>
          <div class="shop-meta">${esc(sk.desc)}</div>
          <div class="shop-act">
            ${
              unlocked
                ? '<span class="shop-done">✓ 已解锁（全员可在 3D 换装界面穿戴）</span>'
                : `<button data-buy-skin="${sid}" ${CAMP.pts < sk.cost ? 'disabled' : ''}>解锁礼装 ${sk.cost} 军功</button>`
            }
          </div>
        </div>`;
      })
      .join('')}</div>`;
  }

  modal.innerHTML = `<div class="shop-box">
    <div class="shop-hd">
      <div><b>随行军需商队</b><small>购买兵器后可在「军团整备 3D 角色界面」一键装备给对应兵种</small></div>
      <span class="wm-pill gold">军功 <b>${CAMP.pts}</b></span>
      <span class="wm-pill ore">矿石 <b>${CAMP.ore || 0}</b></span>
      <span class="wm-pill seal">印章 <b>${CAMP.seals || 0}</b></span>
      <button id="wmShopClose" class="shop-x">关闭 ✕</button>
    </div>
    <div class="shop-tabs">
      <button data-shop-tab="weapons" class="${shopTab === 'weapons' ? 'sel' : ''}">兵器军械</button>
      <button data-shop-tab="supplies" class="${shopTab === 'supplies' ? 'sel' : ''}">矿石与转职印章</button>
      <button data-shop-tab="skins" class="${shopTab === 'skins' ? 'sel' : ''}">骑士礼装皮肤</button>
    </div>
    ${shopMsg ? `<div class="shop-msg">${esc(shopMsg)}</div>` : ''}
    <div class="shop-body">${bodyHtml}</div>
  </div>`;
}

function selectNode(node, march = true) {
  const st = getNodeState(node);
  selectedNode = node;
  if (st.unlocked) {
    const CAMP = getCamp();
    CAMP.worldNode = node.id;
    saveCamp();
  }
  if (map3d) {
    map3d.placeHeroAt(node.id, !march);
  }
  renderWorldHud();
  sfx.sel();
}

function launchSelectedNode() {
  if (!selectedNode) return;
  const st = getNodeState(selectedNode);
  if (!st.unlocked) return;

  if (selectedNode.type === 'caravan') {
    shopOpen = true;
    shopMsg = '';
    renderCaravanModal();
    sfx.ok();
    return;
  }

  closeWorldMap();
  sfx.ok();

  if (selectedNode.type === 'main') {
    callbacks.onLaunchBattle && callbacks.onLaunchBattle(selectedNode.chIndex);
  } else if (selectedNode.type === 'side') {
    const ch = SIDE_CHAPTERS[selectedNode.sideId];
    if (ch && callbacks.onLaunchBattle) callbacks.onLaunchBattle(ch);
  } else if (selectedNode.type === 'skirmish') {
    const CAMP = getCamp();
    const ch = buildSkirmishChapter(selectedNode.skirmishKey, getPartyAvgLevel(), CAMP.skirmishSeed || 1);
    callbacks.onLaunchBattle && callbacks.onLaunchBattle(ch);
  }
}

export function openWorldMap(focusNodeId = null) {
  const el = $('worldmap');
  if (!el) return;
  el.style.display = 'flex';
  shopOpen = false;
  shopMsg = '';

  const CAMP = getCamp();
  const targetId =
    focusNodeId ||
    `node_ch${Math.min(ctxState.PROG, CHS.length - 1)}` ||
    CAMP.worldNode ||
    'node_ch0';
  const node = WORLD_NODES.find((n) => n.id === targetId) || WORLD_NODES[0];
  selectedNode = node;

  if (!map3d) {
    map3d = new WorldMap2D($('wmCanvasHost'), {
      onSelectNode: (n) => selectNode(n, true),
      getNodeState,
    });
  }
  map3d.start();
  map3d.placeHeroAt(selectedNode.id, true);
  map3d.refreshPins && map3d.refreshPins();
  renderWorldHud();
  MUS.play('calm');
}

export function closeWorldMap() {
  const el = $('worldmap');
  if (el) el.style.display = 'none';
  if (map3d) map3d.stop();
}

export function isWorldMapOpen() {
  const el = $('worldmap');
  return !!(el && el.style.display !== 'none' && el.style.display !== '');
}

export function getWorldMapInstance() {
  return map3d;
}

export function bindWorldMapControls(cbs) {
  callbacks = { ...callbacks, ...cbs };
  const root = $('worldmap');
  if (!root) return;

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const CAMP = getCamp();

    if (b.dataset.wmNode) {
      const n = WORLD_NODES.find((x) => x.id === b.dataset.wmNode);
      if (n) selectNode(n, true);
      return;
    }
    if (b.id === 'wmLaunchBtn') {
      launchSelectedNode();
      return;
    }
    if (b.id === 'wmBtnRoster') {
      sfx.ok();
      callbacks.onOpenRoster && callbacks.onOpenRoster('equip', () => renderWorldHud());
      return;
    }
    if (b.id === 'wmBtnSupport') {
      sfx.ok();
      callbacks.onOpenRoster && callbacks.onOpenRoster('support', () => renderWorldHud());
      return;
    }
    if (b.id === 'wmBtnCaravan') {
      shopOpen = true;
      shopMsg = '';
      renderCaravanModal();
      sfx.ok();
      return;
    }
    if (b.id === 'wmBtnTitle') {
      closeWorldMap();
      sfx.sel();
      callbacks.onToTitle && callbacks.onToTitle();
      return;
    }
    if (b.id === 'wmShopClose') {
      shopOpen = false;
      renderCaravanModal();
      sfx.sel();
      return;
    }
    if (b.dataset.shopTab) {
      shopTab = b.dataset.shopTab;
      shopMsg = '';
      renderCaravanModal();
      sfx.sel();
      return;
    }
    if (b.dataset.buyWeapon) {
      const wid = b.dataset.buyWeapon;
      const w = WP[wid];
      if (!w || CAMP.pts < w.price) return;
      CAMP.pts -= w.price;
      if (!CAMP.inventory) CAMP.inventory = [];
      CAMP.inventory.push(wid);
      saveCamp();
      shopMsg = `购入「${w.n}」并存入军械库！可在 3D 角色界面装备。`;
      sfx.ok();
      renderWorldHud();
      return;
    }
    if (b.dataset.sellWeapon) {
      const wid = b.dataset.sellWeapon;
      const w = WP[wid];
      const idx = (CAMP.inventory || []).indexOf(wid);
      if (idx >= 0 && w) {
        CAMP.inventory.splice(idx, 1);
        const refund = Math.round((w.price || 200) * 0.6);
        CAMP.pts += refund;
        saveCamp();
        shopMsg = `出售「${w.n}」，获得 ${refund} 军功。`;
        sfx.sel();
        renderWorldHud();
      }
      return;
    }
    if (b.dataset.buySupply) {
      const sp = CARAVAN_STOCK.supplies.find((x) => x.id === b.dataset.buySupply);
      if (!sp || CAMP.pts < sp.cost) return;
      CAMP.pts -= sp.cost;
      if (sp.ore) CAMP.ore = (CAMP.ore || 0) + sp.ore;
      if (sp.seals) CAMP.seals = (CAMP.seals || 0) + sp.seals;
      saveCamp();
      shopMsg = `购入「${sp.n}」！`;
      sfx.ok();
      renderWorldHud();
      return;
    }
    if (b.dataset.buySkin) {
      const sid = b.dataset.buySkin;
      const sk = OUTFITS[sid];
      if (!sk || CAMP.pts < sk.cost) return;
      CAMP.pts -= sk.cost;
      unlockSkin(sid);
      shopMsg = `解锁全员外观皮肤「${sk.n}」！可在 3D 角色界面立即换装。`;
      sfx.lv();
      renderWorldHud();
    }
  });
}
