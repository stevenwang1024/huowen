import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  SK,
  SN,
  OUTFITS,
  OUTFIT_ORDER,
  BOOK_COST,
  TRAIN_COST,
  WUP_COST,
  WUP_ORE,
  PROM_LV,
  MAX_TRAIN_PER_CH,
} from '../../data/constants.js';
import { PCLS, COPT, SKILLS } from '../../data/skills.js';
import { WP, WT, PROMW } from '../../data/weapons.js';
import { SUPPORT_BONUSES, SUPPORT_RANK_NAMES } from '../../data/supports.js';
import { ctxState, esc, wps } from '../engine/state.js';
import {
  getCamp,
  cu,
  cn,
  saveCamp,
  saveParty,
  saveGlobalUnits,
  setClass,
  doPromote,
  getTrainLeft,
  useTrainCharge,
  resolveUnitOutfit,
  isOutfitUnlocked,
  unlockSkin,
  equipUnitWeapon,
  getEquippedWeaponId,
  buildPersistentRoster,
  addW,
} from '../engine/camp.js';
import { getSupportsForUnit, unlockSupportRank } from '../engine/supports.js';
import { setupProceduralEnvironment } from '../render3d/env3d.js';
import { getPBRSet } from '../render3d/pbrTextures.js';
import {
  buildRealisticHumanoid3D,
  updateProceduralRigPose,
  updateGlbBonePose,
  tryUpgradeRigWithGlb,
  getRenderStyle,
  setRenderStyle,
} from '../render3d/character3d.js';
import { sfx } from '../audio/sfx.js';
import { MUS } from '../audio/bgm.js';
import { portrait, clearArt } from './assets.js';
import { story } from './vn.js';

const $ = (id) => document.getElementById(id);

/* Dedicated 3D Pedestal Showcase Stage for Real-Time Dress-Up & Weapon Inspection */
class RosterStage3D {
  constructor(container) {
    this.container = container;
    this.active = false;
    this.raf = null;
    this.clock = new THREE.Clock();
    this.t = 0;
    this.yaw = 0.28;
    this.targetYaw = 0.28;
    this.zoom = 0; // 0 = full body, 1 = upper body close-up
    this.targetZoom = 0;
    this.drag = null;
    this.actorWrap = null;
    this.rig = null;
    this.animState = 'idle';
    this.animT = 0;
    this.animDur = 0.9;
    this.burstT = 0;
    this._init();
  }

  _init() {
    const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.NeutralToneMapping;
    R.toneMappingExposure = 1.04;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.domElement.style.width = '100%';
    R.domElement.style.height = '100%';
    R.domElement.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(R.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#192234');
    scene.fog = new THREE.FogExp2(0x192234, 0.065);
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 60);

    this.envHandle = setupProceduralEnvironment(R, scene, 'studio', {
      envIntensity: 0.72,
      addSkyDome: false,
    });

    // Luminous 3-Point Japanese Anime Studio Lighting (crisp silver hair strands + porcelain face, zero blowout!)
    const hemi = new THREE.HemisphereLight(0xfff9f4, 0x9aa4c8, 1.05);
    const frontKey = new THREE.DirectionalLight(0xfff7ee, 1.12);
    frontKey.position.set(1.2, 2.5, 4.4);
    frontKey.castShadow = true;
    frontKey.shadow.mapSize.set(1024, 1024);
    frontKey.shadow.bias = -0.0004;
    Object.assign(frontKey.shadow.camera, { left: -2.2, right: 2.2, top: 2.6, bottom: -0.5, near: 0.5, far: 12 });
    const frontFill = new THREE.DirectionalLight(0xe4eeff, 0.56);
    frontFill.position.set(-2.6, 1.8, 3.4);
    const rim = new THREE.DirectionalLight(0xb8e0ff, 1.25);
    rim.position.set(-1.6, 2.7, -3.6);
    this.hemi = hemi;
    this.frontKey = frontKey;
    this.frontFill = frontFill;
    this.rim = rim;
    scene.add(hemi, frontKey, frontFill, rim);

    // Carved Stone Dais Pedestal + Golden Runic Inlay Ring
    const stonePbr = getPBRSet('stone', 256);
    const daisMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      normalMap: stonePbr.normalMap,
      roughness: 0.72,
      metalness: 0.12,
      color: 0x9aa0aa,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe6be58,
      emissive: 0xb68424,
      emissiveIntensity: 0.38,
      roughness: 0.25,
      metalness: 0.88,
    });

    const dais = new THREE.Group();
    const baseStep = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.32, 0.18, 32), daisMat);
    baseStep.position.y = -0.09;
    baseStep.receiveShadow = true;
    const topStep = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.02, 0.1, 32), daisMat);
    topStep.position.y = -0.02;
    topStep.receiveShadow = true;
    const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.018, 8, 48), goldMat);
    runeRing.rotation.x = Math.PI / 2;
    runeRing.position.y = 0.032;
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.014, 8, 48), goldMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = -0.02;
    dais.add(baseStep, topStep, runeRing, outerRing);
    scene.add(dais);
    this.runeRing = runeRing;

    // Subtle armory background stone floor + gothic pillars
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(10, 32),
      new THREE.MeshStandardMaterial({ color: 0x19202d, roughness: 0.85, metalness: 0.1 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.18;
    floor.receiveShadow = true;
    scene.add(floor);

    for (const sx of [-2.4, 2.4]) {
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 5.2, 10), daisMat);
      pil.position.set(sx, 2.4, -3.2);
      scene.add(pil);
    }

    // Flourish / Equipment change golden burst ring
    this.burstRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.65, 0.032, 8, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffe088,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
      })
    );
    this.burstRing.rotation.x = Math.PI / 2;
    this.burstRing.position.y = 0.25;
    scene.add(this.burstRing);

    // Rising golden dust motes around the pedestal
    const mCount = 64;
    const mGeo = new THREE.BufferGeometry();
    const mPos = new Float32Array(mCount * 3);
    for (let i = 0; i < mCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.55 + Math.random() * 1.4;
      mPos[i * 3] = Math.cos(a) * rad;
      mPos[i * 3 + 1] = Math.random() * 2.5;
      mPos[i * 3 + 2] = Math.sin(a) * rad;
    }
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    this.motes = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({
        color: 0xffdf8c,
        size: 0.038,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
      })
    );
    scene.add(this.motes);

    const composer = new EffectComposer(R);
    composer.addPass(new RenderPass(scene, cam));
    // High bloom threshold (1.08) so only enchanted sword aura & runic gold glow—never white hair or porcelain skin!
    const bloom = new UnrealBloomPass(new THREE.Vector2(600, 600), 0.16, 0.4, 1.08);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    this.R = R;
    this.scene = scene;
    this.cam = cam;
    this.composer = composer;
    this.bloom = bloom;
    this.applyLightingForStyle(getRenderStyle());

    // 360-degree drag orbit & wheel zoom
    R.domElement.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX };
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.drag || !this.active) return;
      const dx = e.clientX - this.drag.x;
      this.targetYaw += dx * 0.012;
      this.drag.x = e.clientX;
    });
    window.addEventListener('pointerup', () => {
      this.drag = null;
    });
    R.domElement.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        this.targetZoom = Math.max(0, Math.min(1, this.targetZoom - Math.sign(e.deltaY) * 0.25));
      },
      { passive: false }
    );

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.container);
    this.resize();
  }

  applyLightingForStyle(styleMode) {
    if (!this.R || !this.hemi) return;
    if (styleMode === 'anime_cel') {
      // Plan A: Crisp vibrant Japanese cel-shaded anime studio lighting
      this.R.toneMappingExposure = 1.04;
      if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 0.45;
      this.hemi.color.setHex(0xfffdf8);
      this.hemi.groundColor.setHex(0xb4c2e0);
      this.hemi.intensity = 1.12;
      this.frontKey.color.setHex(0xfffaf2);
      this.frontKey.intensity = 1.28;
      this.frontKey.position.set(1.4, 2.8, 4.2);
      this.frontFill.color.setHex(0xebf2ff);
      this.frontFill.intensity = 0.46;
      this.rim.color.setHex(0xffffff);
      this.rim.intensity = 0.72;
      if (this.bloom) {
        this.bloom.threshold = 1.18;
        this.bloom.strength = 0.12;
      }
    } else if (styleMode === 'realistic_pbr') {
      // Plan B: Refined adult dark-fantasy 3-point PBR RPG studio lighting (BDO / FFXVI)
      this.R.toneMappingExposure = 1.06;
      if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 1.08;
      this.hemi.color.setHex(0xfff8f0);
      this.hemi.groundColor.setHex(0x6e7896);
      this.hemi.intensity = 0.94;
      this.frontKey.color.setHex(0xfff4e4);
      this.frontKey.intensity = 1.52;
      this.frontKey.position.set(2.1, 3.0, 3.8);
      this.frontFill.color.setHex(0xdce8ff);
      this.frontFill.intensity = 0.62;
      this.rim.color.setHex(0xc4e2ff);
      this.rim.intensity = 1.48;
      if (this.bloom) {
        this.bloom.threshold = 1.08;
        this.bloom.strength = 0.14;
      }
    } else {
      this.R.toneMappingExposure = 1.04;
      if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 0.72;
      this.hemi.color.setHex(0xfff9f4);
      this.hemi.groundColor.setHex(0x9aa4c8);
      this.hemi.intensity = 1.05;
      this.frontKey.color.setHex(0xfff7ee);
      this.frontKey.intensity = 1.12;
      this.frontKey.position.set(1.2, 2.5, 4.4);
      this.frontFill.color.setHex(0xe4eeff);
      this.frontFill.intensity = 0.56;
      this.rim.color.setHex(0xb8e0ff);
      this.rim.intensity = 1.25;
      if (this.bloom) {
        this.bloom.threshold = 1.08;
        this.bloom.strength = 0.14;
      }
    }
  }

  setUnit(u, playFlourish = false) {
    this.applyLightingForStyle(getRenderStyle());
    if (this.actorWrap) {
      this.scene.remove(this.actorWrap);
      this.actorWrap = null;
      this.rig = null;
    }
    const wrap = new THREE.Group();
    const rig = buildRealisticHumanoid3D(u, { dismounted: true });
    wrap.add(rig.root);
    wrap.position.y = 0.03;
    this.scene.add(wrap);
    this.actorWrap = wrap;
    this.rig = rig;

    tryUpgradeRigWithGlb(rig, u, wrap, {
      renderStyle: getRenderStyle(),
      isCancelled: () => this.actorWrap !== wrap,
    });

    if (playFlourish) this.triggerFlourish();
  }

  triggerFlourish() {
    this.animState = 'flourish';
    this.animT = 0;
    this.animDur = 0.92;
    this.burstT = 1.0;
  }

  setZoomPreset(z) {
    this.targetZoom = z;
  }

  resize() {
    if (!this.R || !this.container) return;
    const w = Math.max(1, this.container.clientWidth || 560);
    const h = Math.max(1, this.container.clientHeight || 540);
    this.R.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.clock.getDelta();
    this.resize();

    const loop = () => {
      if (!this.active) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, this.clock.getDelta() || 0.016);
      this.t += dt;

      this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 8);
      this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * 7);

      const camDist = 3.45 - this.zoom * 1.88;
      const camY = 1.16 + this.zoom * 0.34;
      const lookY = 0.96 + this.zoom * 0.48;
      this.cam.position.set(0, camY, camDist);
      this.cam.lookAt(0, lookY, 0);

      if (this.actorWrap && this.rig) {
        this.actorWrap.rotation.y = this.yaw;
        if (this.animState !== 'idle') {
          this.animT += dt;
          if (this.animT >= this.animDur) {
            this.animState = 'idle';
            this.animT = 0;
          }
        }
        if (this.rig.mixer) {
          this.rig.mixer.update(dt);
        } else if (this.rig.glbRoot) {
          updateGlbBonePose(this.rig, this.animState, this.t, this.animT, this.animDur, 0, false);
        } else {
          updateProceduralRigPose(this.rig, this.animState, this.t, this.animT, this.animDur, 0, false);
        }
      }

      if (this.burstT > 0) {
        this.burstT = Math.max(0, this.burstT - dt * 1.6);
        const k = 1 - this.burstT;
        this.burstRing.scale.setScalar(0.8 + k * 1.25);
        this.burstRing.position.y = 0.15 + k * 1.6;
        this.burstRing.material.opacity = this.burstT * 0.85;
      }

      // Gently drift dust motes upward
      const mp = this.motes.geometry.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        let y = mp.getY(i) + dt * (0.18 + (i % 4) * 0.05);
        if (y > 2.6) y = 0.05;
        mp.setY(i, y);
      }
      mp.needsUpdate = true;

      this.composer.render();
    };
    loop();
  }

  stop() {
    this.active = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }
}

/* === Roster 3D UI Controller === */
let stage3d = null;
let rosterMode = 'battle'; // 'battle' (pre-battle prep) | 'world' (from 3D World Map)
let rosterUnits = [];
let selIdx = 0;
let curTab = 'weapons'; // 'weapons' | 'outfits' | 'class' | 'skills' | 'support'
let statusMsg = '';
let closeResolve = null;

function canUseWeapon(u, wid) {
  const w = WP[wid];
  if (!w) return false;
  if (u.wps.includes(wid)) return true;
  const types = new Set(u.wps.map((id) => WP[id] && WP[id].t));
  return types.has(w.t);
}

function getActiveUnits() {
  if (rosterMode === 'battle' && ctxState.S && ctxState.S.units) {
    return ctxState.S.units.filter((u) => u.team === 'p' && u.hp > 0);
  }
  return rosterUnits;
}

function renderPanel(playFlourish = false) {
  const us = getActiveUnits();
  if (!us.length) return;
  if (selIdx >= us.length) selIdx = 0;
  const u = us[selIdx];
  const c = cu(u.name);
  const CAMP = getCamp();
  const eqId = getEquippedWeaponId(u);
  const eqW = WP[eqId] || WP.iron_sword;
  const eqUp = (u.wup && u.wup[eqId]) || 0;
  const outfitId = resolveUnitOutfit(u);
  const outfitObj = OUTFITS[outfitId] || OUTFITS.trainee;

  // Update 3D Showcase
  if (stage3d) stage3d.setUnit(u, playFlourish);

  // Header bar
  const titleEl = $('r3Title');
  if (titleEl) {
    titleEl.textContent =
      rosterMode === 'battle' && ctxState.CH
        ? `出击准备 · ${ctxState.CH.n}「${ctxState.CH.t}」`
        : '霜鸦骑团 · 3D 军团整备与实时换装';
  }
  const resEl = $('r3Res');
  if (resEl) {
    resEl.innerHTML = `
      <span class="wm-pill gold">军功 <b>${CAMP.pts}</b></span>
      <span class="wm-pill ore">矿石 <b>${CAMP.ore || 0}</b></span>
      <span class="wm-pill seal">印章 <b>${CAMP.seals || 0}</b></span>
    `;
  }
  const goBtn = $('r3GoBtn');
  if (goBtn) goBtn.textContent = rosterMode === 'battle' ? '整备完毕 · 出击 ▶' : '返回瓦尔德兰大地图';

  // Left 3D Stage Floating Hero Plate
  const plate = $('r3HeroPlate');
  if (plate) {
    plate.innerHTML = `
      <div class="r3-hp-name">${esc(u.name)} <span class="r3-lv">Lv ${u.lv}</span></div>
      <div class="r3-hp-sub">${u.prom ? '★ ' : ''}${esc(cn(u))} · EXP ${u.exp}/100</div>
      <div class="r3-hp-chips">
        <span><i class="ico" style="background:${WT[eqW.t][1]}">${WT[eqW.t][0]}</i> ${esc(eqW.n)}${eqUp ? ` +${eqUp}` : ''}</span>
        <span class="r3-out-chip">✦ ${esc(outfitObj.n)}</span>
      </div>
    `;
  }

  // Right Panel: Character Strip
  const strip = $('r3RosterStrip');
  if (strip) {
    strip.innerHTML = us
      .map((v, i) => {
        const hasSup = getSupportsForUnit(v.name).some((s) => s.unlockable);
        return `<button class="r3-av ${i === selIdx ? 'sel' : ''}" data-r3-unit="${i}">
          <canvas width="76" height="92" data-r3-p="${i}"></canvas>
          <span>${esc(v.name)}${hasSup ? '<b>✦</b>' : ''}</span>
          <small>Lv${v.lv}</small>
        </button>`;
      })
      .join('');
    strip.querySelectorAll('canvas[data-r3-p]').forEach((cv) => {
      cv.getContext('2d').drawImage(portrait(us[+cv.dataset.r3P]), 0, 0, 76, 92);
    });
  }

  // Compact Visual Stat Bars
  const statsEl = $('r3Stats');
  if (statsEl) {
    const statDefs = [
      ['hp', u.mhp, 55, '#59cc76'],
      ['str', u.str, 26, '#eb6b56'],
      ['mag', u.mag, 26, '#b078f0'],
      ['dex', u.dex, 26, '#f0b84a'],
      ['spd', u.spd, 26, '#52c4e8'],
      ['lck', u.lck, 26, '#e8d868'],
      ['def', u.def, 26, '#7a9ec8'],
      ['res', u.res, 26, '#8ee0c8'],
      ['mov', u.mov, 10, '#e6c784'],
    ];
    statsEl.innerHTML = statDefs
      .map(([k, val, cap, col]) => {
        const pct = Math.min(100, Math.round((val / cap) * 100));
        return `<div class="r3-stat">
          <div class="r3-st-top"><span>${SN[k]}</span><b>${val}</b></div>
          <div class="r3-st-bar"><i style="width:${pct}%;background:${col}"></i></div>
        </div>`;
      })
      .join('');
  }

  // Tabs bar
  const totalSupReady = us.reduce((a, v) => a + getSupportsForUnit(v.name).filter((s) => s.unlockable).length, 0);
  const tabsEl = $('r3Tabs');
  if (tabsEl) {
    const tabs = [
      ['weapons', '装备与武器'],
      ['outfits', '外观与皮肤'],
      ['class', '转职与晋升'],
      ['skills', '技能与特训'],
      ['support', `支援羁绊${totalSupReady ? ` (${Math.ceil(totalSupReady / 2)})` : ''}`],
    ];
    tabsEl.innerHTML = tabs
      .map(([id, label]) => `<button class="${curTab === id ? 'sel' : ''}" data-r3-tab="${id}">${label}</button>`)
      .join('');
  }

  // Status banner
  const msgEl = $('r3Msg');
  if (msgEl) {
    msgEl.style.display = statusMsg ? 'block' : 'none';
    msgEl.innerHTML = statusMsg;
  }

  // Tab body
  const bodyEl = $('r3TabBody');
  if (!bodyEl) return;

  if (curTab === 'weapons') {
    const ownedCards = wps(u)
      .map((w) => {
        const isEq = w.id === eqId;
        const lv = (u.wup && u.wup[w.id]) || 0;
        const canForge = w.t !== 'staff' && lv < 3;
        const ptsCost = WUP_COST[lv] || 999;
        const oreCost = WUP_ORE[lv] || 99;
        const useOre = (CAMP.ore || 0) >= oreCost;
        const canAfford = useOre || CAMP.pts >= ptsCost;
        return `<div class="r3-card ${isEq ? 'active' : ''}">
          <div class="r3-c-top">
            <span class="ico" style="background:${WT[w.t][1]}">${WT[w.t][0]}</span>
            <b>${esc(w.n)}${lv ? ` <em class="r3-plus">+${lv}</em>` : ''}</b>
            ${isEq ? '<span class="r3-tag eq">已手持</span>' : ''}
          </div>
          <div class="r3-pills">
            <span>${w.heal ? `回复 ${w.heal}` : `威力 ${w.mt + lv}`}</span>
            ${w.hit ? `<span>命中 ${w.hit}</span>` : ''}
            ${w.crit ? `<span>必杀 ${w.crit}</span>` : ''}
            <span>射程 ${w.r[0]}–${w.r[1]}</span>
          </div>
          <div class="r3-c-acts">
            ${!isEq ? `<button data-r3-equip="${w.id}">切换手持</button>` : ''}
            ${
              canForge
                ? `<button class="forge" data-r3-forge="${w.id}" ${canAfford ? '' : 'disabled'}>✦ 锻造 +${lv + 1} (${
                    useOre ? `矿石×${oreCost}` : `${ptsCost}军功`
                  })</button>`
                : w.t !== 'staff'
                  ? '<span class="r3-max">✦ 满级剑气</span>'
                  : ''
            }
          </div>
        </div>`;
      })
      .join('');

    // Compatible weapons stored in Army Convoy
    const convoyWps = [...new Set((CAMP.inventory || []).filter((id) => !u.wps.includes(id) && canUseWeapon(u, id)))];
    const convoyHtml = convoyWps.length
      ? `<div class="r3-subhd">军械库可用兵器（点击立即领取并手持）</div><div class="r3-grid">${convoyWps
          .map((wid) => {
            const w = WP[wid];
            return `<div class="r3-card convoy">
              <div class="r3-c-top"><span class="ico" style="background:${WT[w.t][1]}">${WT[w.t][0]}</span><b>${esc(w.n)}</b></div>
              <div class="r3-pills"><span>威力 ${w.mt || w.heal}</span><span>命中 ${w.hit || 100}</span></div>
              <div class="r3-c-acts"><button data-r3-take="${wid}">从军械库装备</button></div>
            </div>`;
          })
          .join('')}</div>`
      : '';

    bodyEl.innerHTML = `<div class="r3-grid">${ownedCards}</div>${convoyHtml}`;
  } else if (curTab === 'outfits') {
    bodyEl.innerHTML = `<div class="r3-grid">${OUTFIT_ORDER.map((oid) => {
      const o = OUTFITS[oid];
      const unlocked = isOutfitUnlocked(u, oid);
      const active = outfitId === oid;
      const canBuy = !unlocked && o.unlockType === 'shop' && CAMP.pts >= o.cost;
      return `<div class="r3-card outfit ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}">
        <div class="r3-c-top">
          <span class="r3-swatch" style="background:${(o.palette && o.palette.armor) || u.look.armor};border-color:${
            (o.palette && o.palette.trim) || '#e6c784'
          }"></span>
          <b>${esc(o.n)}</b>
          <span class="r3-tag">${esc(o.badge)}</span>
        </div>
        <div class="r3-desc">${esc(o.desc)}</div>
        <div class="r3-c-acts">
          ${
            active
              ? '<span class="r3-max">✓ 当前穿戴中（战场/过场同步生效）</span>'
              : unlocked
                ? `<button data-r3-outfit="${oid}">立即换装</button>`
                : o.unlockType === 'promoted'
                  ? '<span class="r3-lock">🔒 角色晋升（Lv10 或转职印章）解锁</span>'
                  : `<button class="forge" data-r3-unlock-skin="${oid}" ${canBuy ? '' : 'disabled'}>解锁皮肤（${o.cost} 军功）</button>`
          }
        </div>
      </div>`;
    }).join('')}</div>`;
  } else if (curTab === 'class') {
    const opts = COPT[u.name] || [u.cls];
    const canEarlyProm = !u.prom && u.lv >= 5 && (CAMP.seals || 0) > 0;
    bodyEl.innerHTML = `
      <div class="r3-prom-bar">
        <div><b>高阶晋升</b><small>${
          u.prom
            ? `已晋升为「${esc(cn(u))}」（全属性提升 + 移动+1 + 晋升重甲解锁）`
            : `Lv ${PROM_LV} 自动晋升，或 Lv 5+ 消耗 1 枚转职印章提前晋升（持有 ${CAMP.seals || 0} 枚）`
        }</small></div>
        ${
          u.prom
            ? '<span class="r3-max">★ 已晋升</span>'
            : `<button class="forge" id="r3PromoteBtn" ${canEarlyProm ? '' : 'disabled'}>★ 使用印章晋升</button>`
        }
      </div>
      <div class="r3-grid">${opts
        .map((k) => {
          const pc = PCLS[k];
          const isCur = u.cls === k;
          const mods = Object.entries(pc.mods || {})
            .map(([sk, dv]) => `${SN[sk]}${dv > 0 ? '+' + dv : dv}`)
            .join(' · ');
          return `<div class="r3-card ${isCur ? 'active' : ''}">
            <div class="r3-c-top"><b>${esc(u.prom ? pc.pn : pc.n)}</b>${isCur ? '<span class="r3-tag eq">当前</span>' : ''}</div>
            <div class="r3-desc">${esc(pc.d)}</div>
            <div class="r3-pills">${mods ? `<span>${esc(mods)}</span>` : '<span>均衡基础成长</span>'}${
              pc.add ? `<span>+${pc.add.map((w) => WP[w]?.n).join('/')}</span>` : ''
            }</div>
            <div class="r3-c-acts">${
              isCur ? '<span class="r3-max">当前职业</span>' : `<button data-r3-class="${k}">切换职业</button>`
            }</div>
          </div>`;
        })
        .join('')}</div>`;
  } else if (curTab === 'skills') {
    const trainLeft = rosterMode === 'world' ? 99 : getTrainLeft(ctxState.CHI);
    const canTrain = CAMP.pts >= TRAIN_COST && u.lv < 20 && trainLeft > 0;
    bodyEl.innerHTML = `
      <div class="r3-prom-bar">
        <div><b>军功特训</b><small>+50 EXP 实战演练${rosterMode === 'world' ? '（大地图不限次）' : `（本章余 ${trainLeft}/${MAX_TRAIN_PER_CH} 次）`}</small></div>
        <button class="forge" id="r3TrainBtn" ${canTrain ? '' : 'disabled'}>特训 +50 EXP（${TRAIN_COST} 军功）</button>
      </div>
      <div class="r3-subhd">已学会技能（点击装备/卸下，最多 2 个）</div>
      <div class="r3-pills-row">${
        c.learn.length
          ? c.learn
              .map(
                (k) =>
                  `<button class="r3-sk-btn ${u.eq.includes(k) ? 'sel' : ''}" data-r3-eqsk="${k}">★ ${SKILLS[k].n} <small>${SKILLS[k].d}</small></button>`
              )
              .join('')
          : '<span class="r3-lock">尚未学会技能，点击下方技能书学习</span>'
      }</div>
      <div class="r3-subhd">技能书库（持书免费，否则 ${BOOK_COST} 军功）</div>
      <div class="r3-grid compact">${Object.keys(SKILLS)
        .map((k) => {
          const n = CAMP.books[k] || 0;
          const lr = c.learn.includes(k);
          const S0 = SKILLS[k];
          return `<button class="r3-book ${lr ? 'done' : ''}" data-r3-book="${k}" ${lr || (!n && CAMP.pts < BOOK_COST) ? 'disabled' : ''}>
            <b>${S0.n}${n ? ` ×${n}` : ''}</b>
            <small>${S0.d}</small>
            <span>${lr ? '✓ 已学会' : n ? '免费学习' : `${BOOK_COST} 军功`}</span>
          </button>`;
        })
        .join('')}</div>`;
  } else {
    const list = getSupportsForUnit(u.name);
    bodyEl.innerHTML = list.length
      ? `<div class="sup-list">${list
          .map((item) => {
            const b = SUPPORT_BONUSES[item.rank];
            const pct = Math.min(100, Math.round((item.pts / item.nextGoal) * 100));
            const unlockBtn = item.unlockable
              ? `<button class="sup-go" data-r3-sup="${esc(item.partner)}" data-r3-rank="${item.unlockable}" data-r3-unlock="1">★ 观看 ${item.unlockableName} 级 3D 支援对话</button>`
              : item.rank >= 3
                ? '<span class="sup-max">✦ 最高 A 级羁绊</span>'
                : `<span class="r3-lock">距 ${SUPPORT_RANK_NAMES[item.rank + 1]} 级：${item.pts}/${item.nextGoal}</span>`;
            const replays = [];
            for (let rk = 1; rk <= item.rank; rk++) {
              replays.push(
                `<button class="sup-re" data-r3-sup="${esc(item.partner)}" data-r3-rank="${rk}">重温 ${SUPPORT_RANK_NAMES[rk]}</button>`
              );
            }
            return `<div class="sup-card ${item.unlockable ? 'ready' : ''}">
              <div class="sup-top"><b>${esc(u.name)} × ${esc(item.partner)}</b><span class="sup-rank r${item.rank}">${
                item.rank ? `Rank ${item.rankName}` : '未解锁'
              }</span></div>
              <div class="sup-bonus">${item.rank ? `命中 +${b.hit} · 回避 +${b.avo} · 必杀 +${b.crit}` : item.title}</div>
              <div class="sup-bar"><i style="width:${pct}%"></i></div>
              <div class="sup-act">${unlockBtn}${replays.join('')}</div>
            </div>`;
          })
          .join('')}</div>`
      : `<div class="r3-lock">${esc(u.name)} 暂无支援记录。</div>`;
  }
}

function openRosterUI(mode = 'battle', initialTab = 'weapons') {
  return new Promise((resolve) => {
    rosterMode = mode;
    closeResolve = resolve;
    selIdx = 0;
    curTab = initialTab === 'equip' ? 'weapons' : initialTab;
    statusMsg = '';
    if (mode === 'world') {
      rosterUnits = buildPersistentRoster(0);
    } else if (ctxState.S) {
      ctxState.S.mode = 'camp';
    }

    const host = $('roster3d');
    if (host) host.style.display = 'flex';

    if (!stage3d && $('r3StageHost')) {
      stage3d = new RosterStage3D($('r3StageHost'));
    }
    if (stage3d) stage3d.start();
    renderPanel(true);
  });
}

export function openCamp() {
  return openRosterUI('battle', 'weapons');
}

export function openWorldRoster(initialTab = 'weapons', onClose = null) {
  return openRosterUI('world', initialTab).then(() => {
    if (onClose) onClose();
  });
}

export function refreshRosterRenderStyle(style) {
  setRenderStyle(style);
  if (stage3d) renderPanel(false);
}

export function getRosterStage() {
  return stage3d;
}

export function bindRoster3DControls() {
  const root = $('roster3d');
  if (!root) return;

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const us = getActiveUnits();
    const u = us[selIdx];
    const c = u && cu(u.name);
    const CAMP = getCamp();
    statusMsg = '';

    if (b.id === 'r3GoBtn') {
      if (rosterMode === 'battle') {
        saveParty(ctxState.CHI);
      } else {
        saveGlobalUnits(rosterUnits);
      }
      saveCamp();
      if (stage3d) stage3d.stop();
      root.style.display = 'none';
      sfx.ok();
      const r = closeResolve;
      closeResolve = null;
      if (r) r();
      return;
    }

    if (b.id === 'r3CamFull') {
      stage3d && stage3d.setZoomPreset(0);
      sfx.sel();
      return;
    }
    if (b.id === 'r3CamClose') {
      stage3d && stage3d.setZoomPreset(1);
      sfx.sel();
      return;
    }
    if (b.id === 'r3CamPose') {
      stage3d && stage3d.triggerFlourish();
      sfx.sel();
      return;
    }
    if (b.id === 'r3StyleAnime') {
      setRenderStyle('anime_cel');
      sfx.sel();
      renderPanel(false);
      return;
    }
    if (b.id === 'r3StyleReal') {
      setRenderStyle('realistic_pbr');
      sfx.sel();
      renderPanel(false);
      return;
    }

    if (b.dataset.r3Unit != null) {
      selIdx = +b.dataset.r3Unit;
      sfx.sel();
      renderPanel(true);
      return;
    }
    if (b.dataset.r3Tab) {
      curTab = b.dataset.r3Tab;
      sfx.sel();
      renderPanel(false);
      return;
    }
    if (!u || !c) return;

    if (b.dataset.r3Equip) {
      equipUnitWeapon(u, b.dataset.r3Equip);
      statusMsg = `✦ ${esc(u.name)} 已切换手持「${esc(WP[b.dataset.r3Equip].n)}」`;
      sfx.ok();
      renderPanel(true);
      return;
    }
    if (b.dataset.r3Take) {
      const wid = b.dataset.r3Take;
      const idx = (CAMP.inventory || []).indexOf(wid);
      if (idx >= 0) CAMP.inventory.splice(idx, 1);
      addW(u, wid);
      if (!c.extraWps.includes(wid)) c.extraWps.push(wid);
      equipUnitWeapon(u, wid);
      saveCamp();
      statusMsg = `✦ 从军械库装备了「${esc(WP[wid].n)}」！`;
      sfx.lv();
      renderPanel(true);
      return;
    }
    if (b.dataset.r3Forge) {
      const wid = b.dataset.r3Forge;
      const lv = (u.wup && u.wup[wid]) || 0;
      if (lv >= 3) return;
      const oreCost = WUP_ORE[lv];
      const ptsCost = WUP_COST[lv];
      if ((CAMP.ore || 0) >= oreCost) {
        CAMP.ore -= oreCost;
      } else if (CAMP.pts >= ptsCost) {
        CAMP.pts -= ptsCost;
      } else return;
      u.wup[wid] = lv + 1;
      c.wup = { ...u.wup };
      equipUnitWeapon(u, wid);
      saveCamp();
      statusMsg = `✦ 「${esc(WP[wid].n)}」锻造至 <b>+${lv + 1}</b>，武器附魔剑气已觉醒！`;
      sfx.lv();
      renderPanel(true);
      return;
    }
    if (b.dataset.r3Outfit) {
      const oid = b.dataset.r3Outfit;
      u.outfit = oid;
      c.outfit = oid;
      clearArt(u);
      saveCamp();
      statusMsg = `✦ ${esc(u.name)} 换装为「${esc(OUTFITS[oid].n)}」`;
      sfx.ok();
      renderPanel(true);
      return;
    }
    if (b.dataset.r3UnlockSkin) {
      const oid = b.dataset.r3UnlockSkin;
      const o = OUTFITS[oid];
      if (!o || CAMP.pts < o.cost) return;
      CAMP.pts -= o.cost;
      unlockSkin(oid);
      u.outfit = oid;
      c.outfit = oid;
      saveCamp();
      statusMsg = `✦ 已解锁并穿戴全员皮肤「${esc(o.n)}」！`;
      sfx.lv();
      renderPanel(true);
      return;
    }
    if (b.dataset.r3Class) {
      setClass(u, b.dataset.r3Class);
      c.cls = b.dataset.r3Class;
      clearArt(u);
      saveCamp();
      statusMsg = `✦ ${esc(u.name)} 转职为「${esc(cn(u))}」`;
      sfx.lv();
      renderPanel(true);
      return;
    }
    if (b.id === 'r3PromoteBtn') {
      if (u.prom || u.lv < 5 || (CAMP.seals || 0) <= 0) return;
      CAMP.seals--;
      const r = doPromote(u);
      saveGlobalUnits(us);
      saveCamp();
      statusMsg = `★ 晋升成功！${esc(r.old)} → <b>${esc(cn(u))}</b>，解锁「晋升重甲披风」与「${esc(WP[PROMW[u.name]].n)}」！`;
      sfx.lv();
      renderPanel(true);
      return;
    }
    if (b.id === 'r3TrainBtn') {
      if (CAMP.pts < TRAIN_COST || u.lv >= 20) return;
      CAMP.pts -= TRAIN_COST;
      if (rosterMode === 'battle') useTrainCharge(ctxState.CHI);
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
      statusMsg = up.length ? `升至 Lv ${u.lv}！${up.join('、')} +1` : `特训获得 +50 EXP（${u.exp}/100）`;
      if (!u.prom && u.lv >= PROM_LV) {
        const r = doPromote(u);
        statusMsg += ` · ★ 自动晋升为 ${esc(cn(u))}！`;
      }
      saveGlobalUnits(us);
      saveCamp();
      sfx.lv();
      renderPanel(true);
      return;
    }
    if (b.dataset.r3Eqsk) {
      const k = b.dataset.r3Eqsk;
      if (u.eq.includes(k)) u.eq = u.eq.filter((x) => x !== k);
      else if (u.eq.length < 2) u.eq.push(k);
      else {
        statusMsg = '最多装备 2 个技能，请先卸下一个。';
        sfx.no();
      }
      c.eq = [...u.eq];
      saveCamp();
      sfx.sel();
      renderPanel(false);
      return;
    }
    if (b.dataset.r3Book) {
      const k = b.dataset.r3Book;
      if (CAMP.books[k]) CAMP.books[k]--;
      else CAMP.pts -= BOOK_COST;
      c.learn.push(k);
      if (u.eq.length < 2) {
        u.eq.push(k);
        c.eq = [...u.eq];
      }
      saveCamp();
      statusMsg = `✦ ${esc(u.name)} 学会了「${SKILLS[k].n}」`;
      sfx.lv();
      renderPanel(false);
      return;
    }
    if (b.dataset.r3Sup && b.dataset.r3Rank) {
      const partner = b.dataset.r3Sup;
      const rank = +b.dataset.r3Rank;
      const isUnlock = !!b.dataset.r3Unlock;
      const item = getSupportsForUnit(u.name).find((s) => s.partner === partner);
      if (item && item.scenes && item.scenes[rank]) {
        if (stage3d) stage3d.stop();
        sfx.ok();
        await story(item.scenes[rank]);
        MUS.play(rosterMode === 'battle' ? 'prep' : 'calm');
        if (isUnlock && unlockSupportRank(u.name, partner, rank)) {
          const bns = SUPPORT_BONUSES[rank];
          statusMsg = `✦ ${esc(u.name)} × ${esc(partner)} 支援提升至 <b>${SUPPORT_RANK_NAMES[rank]}</b>！（命中 +${bns.hit} / 回避 +${bns.avo} / 必杀 +${bns.crit}）`;
          sfx.lv();
        }
        if (stage3d) stage3d.start();
        renderPanel(false);
      }
    }
  });
}
