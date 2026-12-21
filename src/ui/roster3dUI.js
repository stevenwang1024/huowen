import * as THREE from 'three';
import { createSafeBloomComposer } from '../render3d/postSafe.js';
import {
  SK,
  SN,
  OUTFITS,
  BOOK_COST,
  TRAIN_COST,
  WUP_COST,
  WUP_ORE,
  PROM_LV,
  MAX_TRAIN_PER_CH,
} from '../../data/constants.js';
import { PCLS, COPT, SKILLS, SIG, PROMB } from '../../data/skills.js';
import { WP, WT } from '../../data/weapons.js';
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
  equipUnitWeapon,
  getEquippedWeaponId,
  buildPersistentRoster,
  addW,
} from '../engine/camp.js';
import { getSupportsForUnit, unlockSupportRank } from '../engine/supports.js';
import { setupProceduralEnvironment } from '../render3d/env3d.js';
import { getPBRSet } from '../render3d/pbrTextures.js';
import {
  createCelFlameVFX,
  createWavingBannerMesh,
  getAnimeToonRamp,
  loadAnimePropGlb,
  hasAnimePropGlb,
} from '../render3d/animeFx.js';
import {
  buildRealisticHumanoid3D,
  resolveActorDescriptor,
  updateProceduralRigPose,
  updateGlbBonePose,
  tryUpgradeRigWithGlb,
  hasUnitSkinGlb,
  getRenderStyle,
  setRenderStyle,
} from '../render3d/character3d.js';
import { preloadWeaponModels } from '../render3d/weapons3d.js';
import { sfx } from '../audio/sfx.js';
import { MUS } from '../audio/bgm.js';
import { portrait, clearArt } from './assets.js';
import { story } from './vn.js';
import {
  QUILL_SVG,
  CORNER_SVG,
  BAROQUE_FRAME_SVG,
  DEPLOY_SWORDS_SVG,
  RIBBON_STAR_SVG,
  FROST_CROW_SHIELD_SVG,
  getUnitCrestInfo,
  renderSkillBadgeSvg,
  renderDisciplineIconSvg,
  renderClassEmblemSvg,
} from './fe3hIcons.js';

const $ = (id) => document.getElementById(id);

/* Resolve parchment texture to absolute URL so bundled CSS in assets-bundle/ never 404s */
if (typeof document !== 'undefined') {
  try {
    const parchUrl = new URL('assets/img/ui/parchment_bg.webp', document.baseURI).href;
    document.documentElement.style.setProperty('--fe3h-parchment', `url("${parchUrl}")`);
  } catch {
    // fallback handled by CSS root variable
  }
}

const FE_TABS = [
  ['status', '状态'],
  ['weapons', '装备'],
  ['class', '兵种'],
  ['skills', '特技'],
  ['outfits', '换装'],
  ['support', '支援'],
];

const TAB_TITLES = {
  status: '角色状态',
  weapons: '装备与道具',
  class: '更改兵种',
  skills: '更改特技',
  outfits: '整套换装',
  support: '支援羁绊',
};

const PAR_CORNERS = `<div class="fe-corners" aria-hidden="true">
  <span class="fe-corner tl">${CORNER_SVG}</span>
  <span class="fe-corner tr">${CORNER_SVG}</span>
  <span class="fe-corner bl">${CORNER_SVG}</span>
  <span class="fe-corner br">${CORNER_SVG}</span>
</div>`;

/* ============================================================================
 * Dedicated Fullscreen 3D Sanctuary Stage (live behind floating parchment UI!)
 * - Crystal clear & interactive (360° orbit, polar tilt, wheel zoom) on 3D tabs
 * - Softly blurred warm monastery sanctuary backdrop on 2D parchment tabs
 * ============================================================================ */
class RosterStage3D {
  constructor(container) {
    this.container = container;
    this.active = false;
    this.raf = null;
    this.clock = new THREE.Clock();
    this.t = 0;
    this.azimuth = 0.22;
    this.targetAzimuth = 0.22;
    this.polar = 1.44;
    this.targetPolar = 1.44;
    this.dist = 4.25;
    this.targetDist = 4.25;
    this.lookY = 0.92;
    this.targetLookY = 0.92;
    this.drag = null;
    this.actorWrap = null;
    this.rig = null;
    this.animState = 'idle';
    this.animT = 0;
    this.animDur = 0.9;
    this.burstT = 0;
    this.celFlames = [];
    this.banners = [];
    this._init();
  }

  _init() {
    const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.NeutralToneMapping;
    R.toneMappingExposure = 1.08;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.domElement.style.width = '100%';
    R.domElement.style.height = '100%';
    R.domElement.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(R.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#27211c');
    scene.fog = new THREE.FogExp2(0x2b231d, 0.048);
    const cam = new THREE.PerspectiveCamera(34, 1.6, 0.08, 60);

    this.envHandle = setupProceduralEnvironment(R, scene, 'ford', {
      envIntensity: 0.66,
      addSkyDome: true,
      skyRadius: 34,
    });

    const hemi = new THREE.HemisphereLight(0xfff5e4, 0x6f5e52, 1.18);
    const frontKey = new THREE.DirectionalLight(0xfff3de, 1.34);
    frontKey.position.set(1.8, 3.2, 4.6);
    frontKey.castShadow = true;
    frontKey.shadow.mapSize.set(1024, 1024);
    frontKey.shadow.bias = -0.0004;
    Object.assign(frontKey.shadow.camera, { left: -2.8, right: 2.8, top: 3.0, bottom: -0.5, near: 0.5, far: 14 });
    const frontFill = new THREE.DirectionalLight(0xd8e6ff, 0.54);
    frontFill.position.set(-2.8, 2.0, 3.6);
    const rim = new THREE.DirectionalLight(0xffcf88, 1.18);
    rim.position.set(-2.0, 2.8, -3.4);
    this.hemi = hemi;
    this.frontKey = frontKey;
    this.frontFill = frontFill;
    this.rim = rim;
    scene.add(hemi, frontKey, frontFill, rim);

    const stonePbr = getPBRSet('stone', 256);
    const woodPbr = getPBRSet('wood', 256);
    const ramp = getAnimeToonRamp();

    const daisMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      normalMap: stonePbr.normalMap,
      roughness: 0.74,
      metalness: 0.1,
      color: 0xc8b9a0,
    });
    const pillarMat = new THREE.MeshToonMaterial({ map: stonePbr.map, color: 0xd4c3a8, gradientMap: ramp });
    const timberMat = new THREE.MeshToonMaterial({ map: woodPbr.map, color: 0x7c5434, gradientMap: ramp });
    const velvetMat = new THREE.MeshToonMaterial({ color: 0x2a234e, gradientMap: ramp });
    const tentMat = new THREE.MeshToonMaterial({ color: 0xede0c4, gradientMap: ramp, side: THREE.DoubleSide });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe6be58,
      emissive: 0xa6741e,
      emissiveIntensity: 0.32,
      roughness: 0.25,
      metalness: 0.86,
    });

    const dais = new THREE.Group();
    const baseStep = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.48, 0.16, 36), daisMat);
    baseStep.position.y = -0.08;
    baseStep.receiveShadow = true;
    const topStep = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.12, 0.08, 36), daisMat);
    topStep.position.y = -0.01;
    topStep.receiveShadow = true;
    const carpetDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.015, 32), velvetMat);
    carpetDisc.position.y = 0.026;
    carpetDisc.receiveShadow = true;
    const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.02, 8, 56), goldMat);
    runeRing.rotation.x = Math.PI / 2;
    runeRing.position.y = 0.036;
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.016, 8, 56), goldMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.005;
    dais.add(baseStep, topStep, carpetDisc, runeRing, outerRing);
    scene.add(dais);
    this.runeRing = runeRing;

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 40),
      new THREE.MeshStandardMaterial({ map: stonePbr.map, color: 0x64594c, roughness: 0.86, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.16;
    floor.receiveShadow = true;
    scene.add(floor);

    const runner = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.02, 9.5), velvetMat);
    runner.position.set(0, -0.145, 1.4);
    runner.receiveShadow = true;
    const runnerTrimL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.024, 9.5), goldMat);
    runnerTrimL.position.set(-0.7, -0.144, 1.4);
    const runnerTrimR = runnerTrimL.clone();
    runnerTrimR.position.x = 0.7;
    scene.add(runner, runnerTrimL, runnerTrimR);

    for (const [px, pz] of [
      [-2.3, -2.5],
      [2.3, -2.5],
      [-4.2, -1.0],
      [4.2, -1.0],
    ]) {
      const colGrp = new THREE.Group();
      colGrp.position.set(px, -0.16, pz);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.68), pillarMat);
      plinth.position.y = 0.17;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.4, 12), pillarMat);
      shaft.position.y = 2.4;
      shaft.castShadow = shaft.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.26, 0.74), pillarMat);
      cap.position.y = 4.68;
      colGrp.add(plinth, shaft, cap);
      scene.add(colGrp);
    }

    const archRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.24, 10, 28, Math.PI), pillarMat);
    archRing.position.set(0, 3.05, -2.5);
    scene.add(archRing);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.22, 0.26), timberMat);
    beam.position.set(0, 4.55, -2.5);
    scene.add(beam);
    const canopyGeo = new THREE.PlaneGeometry(11.5, 8.2, 8, 6);
    const cp = canopyGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i);
      const y = cp.getY(i);
      cp.setZ(i, Math.cos((x / 5.75) * Math.PI * 0.5) * 0.65 - Math.abs(y) * 0.08);
    }
    canopyGeo.computeVertexNormals();
    const canopy = new THREE.Mesh(canopyGeo, tentMat);
    canopy.rotation.x = Math.PI * 0.52;
    canopy.position.set(0, 4.95, -0.6);
    scene.add(canopy);

    for (const bx of [-1.72, 1.72]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.92, 6), goldMat);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(bx, 3.45, -2.18);
      const b = createWavingBannerMesh(0.76, 1.85, '#332458', '#ebc664');
      b.mesh.position.set(bx, 3.43, -2.18);
      scene.add(rod, b.mesh);
      this.banners.push(b);
    }

    for (const [bx, bz] of [
      [-1.78, -1.25],
      [1.78, -1.25],
    ]) {
      const bGrp = new THREE.Group();
      bGrp.position.set(bx, -0.15, bz);
      scene.add(bGrp);
      if (hasAnimePropGlb('prop_brazier')) {
        loadAnimePropGlb('prop_brazier', 0.92, { outlineFactor: 0.0012 }).then((m) => {
          if (m) bGrp.add(m);
        });
      } else {
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.14, 0.82, 8), timberMat);
        bowl.position.y = 0.41;
        bGrp.add(bowl);
      }
      const flame = createCelFlameVFX(0.54, true);
      flame.group.position.set(0, 0.88, 0);
      bGrp.add(flame.group);
      this.celFlames.push(flame);
    }

    this.burstRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.03, 8, 36),
      new THREE.MeshBasicMaterial({
        color: 0xffe492,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
      })
    );
    this.burstRing.rotation.x = Math.PI / 2;
    this.burstRing.position.y = 0.25;
    scene.add(this.burstRing);

    const mCount = 72;
    const mGeo = new THREE.BufferGeometry();
    const mPos = new Float32Array(mCount * 3);
    for (let i = 0; i < mCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.7 + Math.random() * 2.6;
      mPos[i * 3] = Math.cos(a) * rad;
      mPos[i * 3 + 1] = Math.random() * 3.2;
      mPos[i * 3 + 2] = Math.sin(a) * rad;
    }
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    this.motes = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({
        color: 0xffe296,
        size: 0.035,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      })
    );
    scene.add(this.motes);

    const { composer, bloom } = createSafeBloomComposer(R, scene, cam, {
      width: 1280,
      height: 720,
      strength: 0.14,
      radius: 0.42,
      threshold: 1.08,
    });

    this.R = R;
    this.scene = scene;
    this.cam = cam;
    this.composer = composer;
    this.bloom = bloom;

    const onPointerDown = (e) => {
      if (!this.active) return;
      if (e.button === 0 || e.button === 2) {
        this.drag = { btn: e.button, x: e.clientX, y: e.clientY };
      }
    };
    const onWheel = (e) => {
      if (!this.active) return;
      e.preventDefault();
      e.stopPropagation();
      const factor = Math.exp(Math.max(-160, Math.min(160, e.deltaY)) * 0.0014);
      this.targetDist = Math.max(0.9, Math.min(5.6, this.targetDist * factor));
    };

    this.container.addEventListener('pointerdown', onPointerDown);
    this.container.addEventListener('wheel', onWheel, { passive: false });
    this.container.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('pointermove', (e) => {
      if (!this.drag || !this.active) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      if (this.drag.btn === 0) {
        this.targetAzimuth -= dx * 0.011;
        this.targetPolar = Math.max(0.436, Math.min(1.833, this.targetPolar - dy * 0.0085));
      } else if (this.drag.btn === 2) {
        this.targetLookY = Math.max(0.42, Math.min(1.68, this.targetLookY + dy * 0.0045));
      }
    });
    window.addEventListener('pointerup', () => {
      this.drag = null;
    });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.container);
    this.resize();
  }

  setUnit(u, playFlourish = false) {
    if (this.actorWrap) {
      this.scene.remove(this.actorWrap);
      this.actorWrap = null;
      this.rig = null;
    }
    const wrap = new THREE.Group();
    const rig = buildRealisticHumanoid3D(u, { dismounted: true });
    wrap.add(rig.root);
    wrap.position.y = 0.036;
    this.scene.add(wrap);
    this.actorWrap = wrap;
    this.rig = rig;

    tryUpgradeRigWithGlb(rig, u, wrap, {
      renderStyle: getRenderStyle(),
      useMocap: false,
      isCancelled: () => this.actorWrap !== wrap,
    });

    if (playFlourish) this.triggerFlourish();
  }

  triggerFlourish() {
    this.burstT = 1.0;
  }

  triggerEquipGlow() {
    this.burstT = 0.85;
  }

  setCameraPreset(preset) {
    if (preset === 'full') {
      this.targetDist = 4.25;
      this.targetLookY = 0.92;
      this.targetAzimuth = 0.22;
      this.targetPolar = 1.44;
    } else if (preset === 'half') {
      this.targetDist = 2.35;
      this.targetLookY = 1.22;
      this.targetAzimuth = 0.18;
      this.targetPolar = 1.46;
    } else if (preset === 'face') {
      this.targetDist = 1.38;
      this.targetLookY = 1.5;
      this.targetAzimuth = 0.14;
      this.targetPolar = 1.48;
    }
  }

  resize() {
    if (!this.R || !this.container) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight || 720);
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

      const damp = 1 - Math.exp(-8.5 * dt);
      this.azimuth += (this.targetAzimuth - this.azimuth) * damp;
      this.polar += (this.targetPolar - this.polar) * damp;
      this.dist += (this.targetDist - this.dist) * damp;
      this.lookY += (this.targetLookY - this.lookY) * damp;

      const sinP = Math.sin(this.polar);
      const cosP = Math.cos(this.polar);
      const cx = Math.sin(this.azimuth) * sinP * this.dist;
      const cy = Math.max(0.18, this.lookY + cosP * this.dist);
      const cz = Math.cos(this.azimuth) * sinP * this.dist;
      this.cam.position.set(cx, cy, cz);
      this.cam.lookAt(0, this.lookY, 0);

      if (this.actorWrap && this.rig) {
        this.actorWrap.rotation.y = 0;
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

      for (const cf of this.celFlames) cf.update(this.t, dt);
      for (const b of this.banners) b.update(this.t);

      if (this.burstT > 0) {
        this.burstT = Math.max(0, this.burstT - dt * 2.2);
        const k = 1 - this.burstT;
        this.burstRing.scale.setScalar(0.95 + k * 0.45);
        this.burstRing.position.y = 0.05 + k * 0.14;
        this.burstRing.material.opacity = this.burstT * 0.42;
      }

      const mp = this.motes.geometry.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        let y = mp.getY(i) + dt * (0.14 + (i % 4) * 0.04);
        if (y > 3.2) y = 0.08;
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

/* ============================================================================
 * FE3H Console Parchment Menu Controller (6 Subpages + Q/E/L/R/Arrow/Esc)
 * ============================================================================ */
let stage3d = null;
let rosterMode = 'battle';
let rosterUnits = [];
let selIdx = 0;
let selWeaponRow = 0;
let selClassKey = null;
let curTab = 'status';
let statusMsg = '';
let closeResolve = null;
let last3dSig = '';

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

const eyeTopCache = new WeakMap();

function getPortraitContentTopFrac(img) {
  if (!img || !img.width || !img.height) return 0.2;
  if (eyeTopCache.has(img)) return eyeTopCache.get(img);
  let topFrac = 0.2;
  try {
    const sw = 64;
    const sh = 80;
    const tmp = document.createElement('canvas');
    tmp.width = sw;
    tmp.height = sh;
    const ctx = tmp.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;
    outer: for (let y = 0; y < sh; y++) {
      for (let x = 8; x < sw - 8; x++) {
        if (data[(y * sw + x) * 4 + 3] > 28) {
          topFrac = y / sh;
          break outer;
        }
      }
    }
  } catch {
    topFrac = 0.2;
  }
  eyeTopCache.set(img, topFrac);
  return topFrac;
}

function drawEyeStripPortrait(canvas, img) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!img || !img.width || !img.height) return;
  const sw = img.width;
  const sh = img.height;
  const topFrac = getPortraitContentTopFrac(img);
  const contentH = sh * (1 - topFrac);
  const cropW = sw * 0.54;
  const cropH = cropW * (canvas.height / canvas.width);
  const sx = (sw - cropW) * 0.5;
  const eyeBandTop = sh * topFrac + contentH * 0.275;
  const sy = Math.max(0, Math.min(sh - cropH, eyeBandTop));
  g.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
}

function drawHeaderPortrait(canvas, img) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!img || !img.width || !img.height) return;
  const sw = img.width;
  const sh = img.height;
  const topFrac = getPortraitContentTopFrac(img);
  const contentH = sh * (1 - topFrac);
  const cropW = Math.min(sw * 0.62, contentH * 0.62);
  const cropH = cropW * (canvas.height / canvas.width);
  const sx = (sw - cropW) * 0.5;
  const sy = Math.max(0, Math.min(sh - cropH, sh * topFrac + contentH * 0.14));
  g.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
}

/* Circular antique sepia medallion portrait for Status Dossier (1:1 Image 3!) */
function drawSepiaPortrait(canvas, img) {
  const g = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  g.clearRect(0, 0, w, h);
  const bg = g.createRadialGradient(w * 0.5, h * 0.42, w * 0.1, w * 0.5, h * 0.5, w * 0.58);
  bg.addColorStop(0, '#efe6d0');
  bg.addColorStop(0.7, '#cfc0a0');
  bg.addColorStop(1, '#9a8664');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  if (!img || !img.width || !img.height) return;
  const sw = img.width;
  const sh = img.height;
  const topFrac = getPortraitContentTopFrac(img);
  const contentH = sh * (1 - topFrac);
  const crop = Math.min(sw * 0.58, contentH * 0.64);
  const sx = (sw - crop) * 0.5;
  const sy = Math.max(0, Math.min(sh - crop, sh * topFrac + contentH * 0.15));
  g.drawImage(img, sx, sy, crop, crop, 0, 0, w, h);
}

/* Compute realistic FE3H Weapon & Discipline Proficiencies for Status Page (Image 3 Right Column) */
function computeUnitProficiencies(u) {
  const opts = COPT[u.name] || [u.cls];
  const weaponTypes = new Set(u.wps.map((id) => WP[id] && WP[id].t).filter(Boolean));
  for (const ck of opts) {
    const add = (PCLS[ck] && PCLS[ck].add) || [];
    for (const wid of add) {
      if (WP[wid]) weaponTypes.add(WP[wid].t);
    }
  }
  const hasFly = opts.some((ck) => PCLS[ck] && PCLS[ck].mt === 'fly');
  const hasCav = opts.some((ck) => PCLS[ck] && PCLS[ck].mt === 'cav');
  const mainW = WP[getEquippedWeaponId(u)];
  const mainType = mainW ? mainW.t : 'sword';

  const ranks = ['E', 'D', 'C', 'B', 'A', 'S'];
  const scoreToRank = (score) => {
    const idx = Math.min(5, Math.max(0, Math.floor(score / 100)));
    const rem = 100 - (score % 100);
    return { rank: ranks[idx], pct: idx === 5 ? 100 : score % 100, rem: idx === 5 ? 0 : rem * 3 };
  };

  const baseLvScore = Math.min(180, u.lv * 18 + (u.prom ? 120 : 0));
  const disciplines = [
    ['sword', '剑术'],
    ['lance', '枪术'],
    ['axe', '斧术'],
    ['bow', '弓术'],
    ['anima', '理学'],
    ['light', '信仰'],
    ['auth', '指挥'],
    ['ride', '马术'],
    ['fly', '飞行'],
  ];

  return disciplines.map(([key, label]) => {
    let score = 22 + Math.min(45, u.lv * 4);
    let boon = false;
    let talent = false;

    if (key === mainType) {
      score = 215 + baseLvScore;
      boon = true;
      talent = true;
    } else if (weaponTypes.has(key) || (key === 'light' && weaponTypes.has('staff'))) {
      score = 135 + Math.round(baseLvScore * 0.72);
      boon = true;
    } else if (key === 'auth') {
      score = u.lord ? 230 + baseLvScore : 110 + Math.round(baseLvScore * 0.55);
      boon = !!u.lord;
      talent = !!u.lord;
    } else if (key === 'ride' && hasCav) {
      score = 205 + Math.round(baseLvScore * 0.85);
      boon = true;
    } else if (key === 'fly' && hasFly) {
      score = 215 + Math.round(baseLvScore * 0.85);
      boon = true;
      talent = true;
    }

    const r = scoreToRank(score);
    return { key, label, ...r, boon, talent };
  });
}

/* Shared Builders */
function buildTabStripHtml(totalSupReady) {
  return `
    <button class="fe-key-cap" data-r3-tab-step="-1" title="上一页签 (Q)">Q</button>
    ${FE_TABS.map(([id, label]) => {
      const badge = id === 'support' && totalSupReady ? `<em>✦</em>` : '';
      return `<button class="fe-tab-btn ${curTab === id ? 'sel' : ''}" data-r3-tab="${id}">${label}${badge}</button>`;
    }).join('')}
    <button class="fe-key-cap" data-r3-tab-step="1" title="下一页签 (E)">E</button>
  `;
}

function buildUnitHeadCardHtml(u, eqW) {
  return `
    <div class="fe-parch fe-unit-head">
      <div class="fe-uh-top"><span>${esc(u.name)}</span></div>
      <div class="fe-uh-body">
        <div class="fe-uh-meta">
          <div class="fe-uh-statline">
            <i>Lv.</i><b>${u.lv}</b>
            <i class="hp-gap">HP</i><b>${u.hp}/${u.mhp}</b>
          </div>
          <div class="fe-uh-clsline">
            <span class="ico" style="background:${WT[eqW.t][1]}">${WT[eqW.t][0]}</span>
            <span>${esc(cn(u))}</span>
          </div>
        </div>
        <div class="fe-uh-por-wrap"><canvas width="164" height="196" id="r3HeadPorCv"></canvas></div>
      </div>
    </div>
  `;
}

function buildAllyListHtml(us, singleCol = false) {
  return `<div class="fe-ally-list fe-scroll ${singleCol ? 'single' : ''}" id="r3RosterStrip">
    ${us
      .map((v, i) => {
        const hasSup = getSupportsForUnit(v.name).some((s) => s.unlockable);
        const isSel = i === selIdx;
        const isLead = !!v.lord;
        return `<button class="fe-ally-row ${isSel ? 'sel fe-row-sel' : ''}" data-r3-unit="${i}">
          ${isSel ? QUILL_SVG : ''}
          <span class="fe-eye-frame ${isLead ? 'leader' : ''}"><canvas width="136" height="72" data-r3-p="${i}"></canvas></span>
          ${DEPLOY_SWORDS_SVG}
          <span class="fe-ally-dot">◆</span>
          <span class="fe-ally-nm ${isLead ? 'leader' : ''}">${esc(v.name)}${hasSup ? '<em>✦</em>' : ''}</span>
          ${singleCol ? `<span class="fe-ally-lv">Lv. ${v.lv}</span>` : ''}
        </button>`;
      })
      .join('')}
  </div>`;
}

function buildMiniStatsHtml(u) {
  const defs = [
    ['str', u.str, 26],
    ['mag', u.mag, 26],
    ['dex', u.dex, 26],
    ['spd', u.spd, 26],
    ['lck', u.lck, 26],
    ['def', u.def, 26],
    ['res', u.res, 26],
    ['mov', u.mov, 10],
  ];
  return `<div class="fe-mini-stats">${defs
    .map(([k, val, cap]) => {
      const pct = Math.min(100, Math.round((val / cap) * 100));
      return `<div class="fe-ms-cell">
        <div class="fe-ms-top"><span>${SN[k]}</span><b>${val}</b></div>
        <div class="fe-ms-bar"><i style="width:${pct}%"></i></div>
      </div>`;
    })
    .join('')}</div>`;
}

/* ============================================================================
 * SUBPAGE RENDERERS
 * ============================================================================ */

/* 1. 「角色状态」— 1:1 Replica of Image 3 (3-Column Classical Parchment Dossier) */
function renderStatusPage(u, us, eqId, totalSupReady) {
  const crest = getUnitCrestInfo(u.name);
  const ownedWps = wps(u);
  const cha = Math.min(40, Math.round(9 + u.lck * 0.7 + u.lv * 1.15 + (u.lord ? 5 : 0)));
  const expVal = Math.min(99, u.exp || 0);
  const statPairs = [
    ['力量', u.str, '幸运', u.lck],
    ['魔力', u.mag, '防守', u.def],
    ['技巧', u.dex, '魔防', u.res],
    ['速度', u.spd, '魅力', cha],
  ];
  const profs = computeUnitProficiencies(u);
  const sig = SIG[u.name];
  const clsSkKey = PCLS[u.cls] && PCLS[u.cls].sk;

  const ledgerRows = [];
  for (const w of ownedWps) {
    const lv = (u.wup && u.wup[w.id]) || 0;
    const isEq = w.id === eqId;
    ledgerRows.push(`<button class="fe-ledger-row clickable" data-r3-tab="weapons">
      <span class="ico" style="background:${WT[w.t][1]}">${WT[w.t][0]}</span>
      <span>${esc(w.n)}${lv ? ` +${lv}` : ''}</span>
      ${isEq ? '<span class="fe-mini-e">E</span>' : ''}
      <span class="fe-ledger-val">${w.heal ? `愈 ${w.heal}` : `威 ${w.mt + lv}`} / 命 ${w.hit || 100}</span>
    </button>`);
  }
  ledgerRows.push(`<div class="fe-ledger-row">
    <span class="ico" style="background:#3e8e56">药</span>
    <span>伤药</span>
    <span class="fe-ledger-val">03 / 03</span>
  </div>`);
  while (ledgerRows.length < 7) {
    ledgerRows.push(`<div class="fe-ledger-row empty">&nbsp;</div>`);
  }

  const skillRows = [];
  if (sig) {
    skillRows.push(`<button class="fe-ledger-row clickable" data-r3-tab="skills">
      ${renderSkillBadgeSvg('personal')}
      <span>${esc(sig.n)}</span>
      <span class="fe-ledger-val">专属 · ${esc(sig.d)}</span>
    </button>`);
  }
  if (clsSkKey && SKILLS[clsSkKey]) {
    skillRows.push(`<button class="fe-ledger-row clickable" data-r3-tab="skills">
      ${renderSkillBadgeSvg(clsSkKey)}
      <span>${esc(SKILLS[clsSkKey].n)}</span>
      <span class="fe-ledger-val">兵种 · ${esc(SKILLS[clsSkKey].d)}</span>
    </button>`);
  }
  for (const skKey of u.eq || []) {
    if (!SKILLS[skKey]) continue;
    skillRows.push(`<button class="fe-ledger-row clickable" data-r3-tab="skills">
      ${renderSkillBadgeSvg(skKey)}
      <span>${esc(SKILLS[skKey].n)}</span>
      <span class="fe-ledger-val">${esc(SKILLS[skKey].d)}</span>
    </button>`);
  }
  while (skillRows.length < 4) {
    skillRows.push(`<button class="fe-ledger-row empty clickable" data-r3-tab="skills"><span style="color:#857258;font-size:12px">空特技槽（点击前往配置）</span></button>`);
  }

  return `
    <div class="fe-status-shell">
      <div class="fe-status-topbar">
        <div class="fe-status-nameplate">
          ${FROST_CROW_SHIELD_SVG}
          <b>${esc(u.name)}</b>
        </div>
        <div class="fe-status-tabs">
          ${buildTabStripHtml(totalSupReady)}
          <button id="r3GoBtnInline" class="fe-exit-seal" style="margin-left:10px;min-height:28px;padding:2px 12px;font-size:12px">${
            rosterMode === 'battle' ? '出击 ▶' : '返回'
          }</button>
        </div>
      </div>

      <div class="fe-parch fe-status-sheet">
        ${PAR_CORNERS}
        <!-- Left Column: Personal Info & Lavender Stat Bars -->
        <div class="fe-st-col fe-scroll">
          <div class="fe-sec-bar"><i>❖</i><span>个人情报</span></div>
          <div class="fe-bio-top">
            <div class="fe-sepia-portrait"><canvas width="180" height="180" id="feSepiaPor"></canvas></div>
            <div class="fe-bio-meta">
              <div class="fe-bio-line"><span>姓名</span><b>${esc(u.name)}</b></div>
              <div class="fe-bio-line"><span>性别</span><b>${crest.gender}</b></div>
              <div class="fe-bio-line"><span>年龄 / 身高</span><b>${crest.age} · ${crest.height}</b></div>
              <div class="fe-crest-row">
                <span style="font:700 12px 'Noto Serif SC',serif;color:#746044">纹章 · ${esc(crest.name)}</span>
                <span class="fe-crest-svg">${crest.svg}</span>
              </div>
            </div>
          </div>

          <div class="fe-cls-ledger">
            <div class="fe-cls-ledger-row"><span>职业</span><b>${esc(cn(u))}${u.prom ? ' ★' : ''}</b></div>
            <div class="fe-cls-ledger-row"><span>隶属</span><b>霜鸦骑团 · ${esc(crest.title)}</b></div>
            <div class="fe-lv-exp-grid">
              <div class="fe-metric-line"><i>Lv.</i><b>${u.lv}</b></div>
              <div class="fe-exp-wrap">
                <div class="fe-exp-head"><span>EXP</span><span>还差 ${100 - expVal}</span></div>
                <div class="fe-exp-track"><i style="width:${expVal}%"></i></div>
              </div>
              <div class="fe-hp-bar-dark"><i>HP</i><span>${u.hp} / ${u.mhp}</span></div>
              <div class="fe-metric-line"><i>MOV</i><b>${u.mov}</b></div>
            </div>
          </div>

          <div class="fe-sec-bar"><i>❖</i><span>能力</span></div>
          <div class="fe-lavender-stats">
            ${statPairs
              .map(
                ([l1, v1, l2, v2]) => `
              <div class="fe-lav-row">
                <span>${l1}</span>
                <div class="fe-lav-track"><i style="width:${Math.min(100, Math.round((v1 / 36) * 100))}%"></i></div>
                <b>${v1}</b>
              </div>
              <div class="fe-lav-row">
                <span>${l2}</span>
                <div class="fe-lav-track"><i style="width:${Math.min(100, Math.round((v2 / 36) * 100))}%"></i></div>
                <b>${v2}</b>
              </div>`
              )
              .join('')}
          </div>
        </div>

        <!-- Middle Column: Equipped Weapons Ledger & Equipped Skills -->
        <div class="fe-st-col fe-scroll">
          <div class="fe-sec-bar"><i>❖</i><span>持有兵器与道具</span></div>
          <div class="fe-ledger-table">${ledgerRows.join('')}</div>

          <div class="fe-sec-bar"><i>❖</i><span>已装备特技与奥义</span></div>
          <div class="fe-ledger-table">${skillRows.join('')}</div>
        </div>

        <!-- Right Column: Weapon & Discipline Proficiency Table -->
        <div class="fe-st-col fe-scroll">
          <div class="fe-sec-bar"><i>❖</i><span>技能等级</span></div>
          <div class="fe-prof-list">
            ${profs
              .map(
                (p) => `<div class="fe-prof-row">
                ${renderDisciplineIconSvg(p.key)}
                <span class="fe-prof-nm">${p.label}</span>
                <div class="fe-prof-bar-wrap">
                  <small>${p.rem ? `还差 ${p.rem}` : 'MAX'}</small>
                  <div class="fe-prof-track"><i style="width:${p.pct}%"></i></div>
                </div>
                <span class="fe-rank-medal r${p.rank}">${p.rank}</span>
                ${p.boon ? '<span class="fe-boon-up" title="擅长领域">▲</span>' : '<span></span>'}
                ${p.talent ? '<span class="fe-boon-star" title="才能绽放">★</span>' : '<span></span>'}
              </div>`
              )
              .join('')}
          </div>
          <button class="fe-jump-3d-btn" data-r3-tab="outfits">✦ 切入 3D 展示台 / 整套换装</button>
        </div>
      </div>

      <button class="fe-lr-arrow left" data-r3-unit-step="-1" title="上一位同伴 (←)"><span>L</span></button>
      <button class="fe-lr-arrow right" data-r3-unit-step="1" title="下一位同伴 (→)"><span>R</span></button>
    </div>
  `;
}

/* 2. 「更改兵种」— 1:1 Replica of Image 1 (Silver/Gold/Amethyst Tiers + Gold Baroque Frames!) */
function renderClassPage(u, us, CAMP) {
  const opts = COPT[u.name] || [u.cls];
  const baseKey = opts[0];
  const advKeys = opts.slice(1);
  if (!selClassKey || !PCLS[selClassKey]) selClassKey = u.cls;

  // Build lush 3-tier matrices matching Image 1: unit's eligible classes first, plus order reference classes
  const midPool = [baseKey, ...['lord', 'fighter', 'cav', 'peg', 'archer', 'mage', 'priest'].filter((k) => k !== baseKey)].slice(0, 6);
  const advPool = [
    ...advKeys,
    ...['blade', 'guardk', 'berserk', 'paladin', 'falcon', 'sniper', 'sage', 'bishop'].filter((k) => !advKeys.includes(k)),
  ].slice(0, 6);
  const masterPool = [
    ...opts,
    ...['lord', 'blade', 'paladin', 'falcon', 'sage', 'bishop'].filter((k) => !opts.includes(k)),
  ].slice(0, 6);

  const curTier = u.prom ? 'master' : u.cls === baseKey ? 'mid' : 'adv';

  const renderStamp = (k, tier) => {
    const pc = PCLS[k];
    const isMaster = tier === 'master';
    const eligible = opts.includes(k);
    const isCurrent = isMaster ? !!u.prom && u.cls === k : !u.prom && u.cls === k;
    const isSelected = selClassKey === k && ((isMaster && curTier === 'master') || (!isMaster && curTier !== 'master') || selClassKey === k);
    const title = isMaster ? pc.pn : pc.n;
    const actionAttr = isMaster
      ? eligible
        ? `data-r3-master-class="${k}"`
        : ''
      : eligible
        ? `data-r3-class="${k}"`
        : '';

    return `<button class="fe-cls-stamp ${isCurrent ? 'sel' : ''} ${eligible ? '' : 'locked'}" ${actionAttr} data-r3-inspect-cls="${k}" data-r3-inspect-tier="${tier}" ${
      eligible ? '' : 'disabled title="该兵种非当前同伴转职路线"'
    }>
      ${BAROQUE_FRAME_SVG}
      ${isCurrent ? '<span class="fe-cls-star" title="当前兵种">★</span>' : ''}
      ${renderClassEmblemSvg(k, tier)}
      <span>${esc(title)}</span>
    </button>`;
  };

  const insp = PCLS[selClassKey] || PCLS[u.cls];
  const mods = Object.entries(insp.mods || {})
    .map(([sk, dv]) => `${SN[sk]}${dv > 0 ? '+' + dv : dv}`)
    .join(' · ');
  const promBonus = PROMB[u.name]
    ? Object.entries(PROMB[u.name])
        .map(([sk, dv]) => `${SN[sk]}+${dv}`)
        .join(' ')
    : '';
  const canEarlyProm = !u.prom && u.lv >= 5 && (CAMP.seals || 0) > 0;

  return `
    <div class="fe-class-layout">
      <!-- Left Parchment Sheet: Single-Column Roster with Quill Cursor (Image 1) -->
      <div class="fe-parch fe-class-left">
        ${PAR_CORNERS}
        ${buildAllyListHtml(us, true)}
      </div>

      <!-- Right Parchment Sheet: 3-Tier Silver / Gold / Amethyst Class Matrix (Image 1) -->
      <div class="fe-parch fe-class-right">
        ${PAR_CORNERS}
        ${statusMsg ? `<div class="fe-toast-msg">${statusMsg}</div>` : ''}
        <div class="fe-tier-stack fe-scroll">
          <div class="fe-tier-band ${curTier === 'mid' ? 'active-tier' : ''}">
            ${curTier === 'mid' ? QUILL_SVG : ''}
            <div class="fe-tier-banner silver"><b>中级</b></div>
            <div class="fe-stamp-grid">${midPool.map((k) => renderStamp(k, 'mid')).join('')}</div>
          </div>

          <div class="fe-tier-band ${curTier === 'adv' ? 'active-tier' : ''}">
            ${curTier === 'adv' ? QUILL_SVG : ''}
            <div class="fe-tier-banner gold"><b>高级</b></div>
            <div class="fe-stamp-grid">${advPool.map((k) => renderStamp(k, 'adv')).join('')}</div>
          </div>

          <div class="fe-tier-band ${curTier === 'master' ? 'active-tier' : ''}">
            ${curTier === 'master' ? QUILL_SVG : ''}
            <div class="fe-tier-banner purple"><b>最高级</b></div>
            <div class="fe-stamp-grid">${masterPool.map((k) => renderStamp(k, 'master')).join('')}</div>
          </div>
        </div>

        <div class="fe-class-footer">
          <div class="fe-class-footer-info">
            <b>${esc(u.prom ? insp.pn : insp.n)}</b>
            <span>${mods ? `补正：${esc(mods)}` : '基础均衡兵种'}</span>
            <p>${esc(insp.d)}${!u.prom ? ` · 晋升「${esc(insp.pn)}」奖励：${esc(promBonus)} · 需 Lv ${PROM_LV} 或 Lv 5+ 转职印章（余 ${CAMP.seals || 0}）` : ' · 已达最高级晋升阶位'}</p>
          </div>
          <div class="fe-class-footer-acts">
            ${
              u.prom
                ? '<span class="fe-seal-tag on" style="align-self:center;padding:5px 10px">★ 已晋升最高级</span>'
                : `<button class="fe-btn-gold" id="r3PromoteBtn" ${canEarlyProm ? '' : 'disabled'}>★ 印章晋升 (${CAMP.seals || 0})</button>`
            }
          </div>
        </div>
      </div>
    </div>
  `;
}

/* 3. 「更改特技」— 1:1 Replica of Image 2 (Personal / Class / Customize + 2-Col Roster) */
function renderSkillsPage(u, us, c, CAMP, eqW) {
  const sig = SIG[u.name];
  const clsSkKey = PCLS[u.cls] && PCLS[u.cls].sk;
  const clsInnateLabel = clsSkKey && SKILLS[clsSkKey]
    ? { key: clsSkKey, name: SKILLS[clsSkKey].n, desc: SKILLS[clsSkKey].d }
    : u.cls === 'peg' || u.cls === 'falcon' || u.cls === 'pegsis'
      ? { key: 'class_innate', name: '苍穹飞行', desc: '无视地形阻碍' }
      : u.cls === 'cav' || u.cls === 'paladin' || u.cls === 'horsearch'
        ? { key: 'class_innate', name: '骑士机动', desc: '高移动平原突进' }
        : { key: 'class_innate', name: '骑士素养', desc: '霜鸦骑团基础战法' };

  const trainLeft = rosterMode === 'world' ? 99 : getTrainLeft(ctxState.CHI);
  const canTrain = CAMP.pts >= TRAIN_COST && u.lv < 20 && trainLeft > 0;

  // Build 5 Customize slots just like Image 2 (2 active equipped + up to 3 learned/empty slots)
  const unequippedLearned = (c.learn || []).filter((k) => !u.eq.includes(k));
  const customSlots = [];
  for (const k of u.eq || []) {
    if (!SKILLS[k]) continue;
    customSlots.push(`<button class="fe-sk-slot-row boxed equipped" data-r3-eqsk="${k}" title="点击卸下此特技">
      ${renderSkillBadgeSvg(k, 'E')}
      <span class="fe-sk-name">${esc(SKILLS[k].n)}</span>
      <span class="fe-sk-sub">${esc(SKILLS[k].d)} · 已装备</span>
    </button>`);
  }
  for (const k of unequippedLearned.slice(0, 3)) {
    if (!SKILLS[k]) continue;
    customSlots.push(`<button class="fe-sk-slot-row boxed" data-r3-eqsk="${k}" title="点击装备此特技">
      ${renderSkillBadgeSvg(k)}
      <span class="fe-sk-name">${esc(SKILLS[k].n)}</span>
      <span class="fe-sk-sub">已习得 · 点击装备</span>
    </button>`);
  }
  while (customSlots.length < 5) {
    customSlots.push(`<div class="fe-sk-slot-row boxed" style="opacity:0.55;cursor:default">
      <span class="fe-sk-empty-sq"></span>
      <span class="fe-sk-name" style="color:#8a785c;font-size:13px">${customSlots.length < 2 ? '可装备特技槽（右侧习得）' : '备选特技槽'}</span>
    </div>`);
  }

  return `
    <div class="fe-skills-layout">
      <!-- Left Stack: Deep Blue-Gold Unit Header Card + Personal / Class / Customize Slots (Image 2) -->
      <div class="fe-skills-left">
        ${buildUnitHeadCardHtml(u, eqW)}
        <div class="fe-parch fe-skills-slots-parch fe-scroll">
          ${PAR_CORNERS}
          <div class="fe-sk-group-lbl">Personal</div>
          <div class="fe-sk-slot-row">
            ${renderSkillBadgeSvg('personal', '★')}
            <span class="fe-sk-name">${esc(sig ? sig.n : '霜鸦意志')}</span>
            <span class="fe-sk-sub">${esc(sig ? sig.d : '专属奥义')}</span>
          </div>

          <div class="fe-sk-group-lbl">Class</div>
          <div class="fe-sk-slot-row">
            ${renderSkillBadgeSvg(clsInnateLabel.key)}
            <span class="fe-sk-name">${esc(clsInnateLabel.name)}</span>
            <span class="fe-sk-sub">${esc(clsInnateLabel.desc)}</span>
          </div>
          <div class="fe-sk-slot-row"><span class="fe-sk-empty-sq"></span><span class="fe-sk-sub">兵种精通槽</span></div>

          <div class="fe-sk-group-lbl">Customize（已装备 ${u.eq.length} / 2）</div>
          ${customSlots.join('')}
        </div>
      </div>

      <!-- Right Parchment Sheet: 2-Column Ally Roster + Colorful RPG Skill Library & Training -->
      <div class="fe-parch fe-skills-right">
        ${PAR_CORNERS}
        ${statusMsg ? `<div class="fe-toast-msg">${statusMsg}</div>` : ''}
        <div class="fe-skills-roster-wrap fe-scroll">
          ${buildAllyListHtml(us, false)}
        </div>
        <div class="fe-skills-lib-wrap">
          <div class="fe-lib-head">
            <div><h4>特技书库</h4><small>点击习得或一键切换装备（${BOOK_COST} 军功 / 免费消耗技能书）</small></div>
            <button class="fe-btn-gold" id="r3TrainBtn" ${canTrain ? '' : 'disabled'} style="min-height:30px;padding:3px 12px;font-size:12px">
              ✦ 军功特训 +50 EXP (${TRAIN_COST})
            </button>
          </div>
          <div class="fe-book-grid fe-scroll">
            ${Object.keys(SKILLS)
              .map((k) => {
                const S0 = SKILLS[k];
                const books = CAMP.books[k] || 0;
                const learned = c.learn.includes(k);
                const equipped = u.eq.includes(k);
                const canLearn = learned || books > 0 || CAMP.pts >= BOOK_COST;
                const tag = equipped ? '已装备' : learned ? '点击装备' : books ? `书×${books}` : `${BOOK_COST}军功`;
                return `<button class="fe-book-card ${learned ? 'learned' : ''} ${equipped ? 'equipped' : ''}" ${
                  learned ? `data-r3-eqsk="${k}"` : `data-r3-book="${k}"`
                } ${canLearn ? '' : 'disabled'} title="${esc(S0.u)}">
                  ${renderSkillBadgeSvg(k, equipped ? 'E' : '')}
                  <div class="fe-book-meta">
                    <b>${esc(S0.n)}</b>
                    <small>${esc(S0.d)}</small>
                  </div>
                  <span class="fe-book-tag">${tag}</span>
                </button>`;
              })
              .join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

/* 4. 「装备与道具」— Floating Parchment Left & Right + Center Unobstructed 3D Hero! */
function renderWeaponsPage(u, us, CAMP, eqId, eqW, eqUp, outfitObj) {
  const ownedWps = wps(u);
  const convoyWps = [...new Set((CAMP.inventory || []).filter((id) => !u.wps.includes(id) && canUseWeapon(u, id)))];
  const totalRows = ownedWps.length + convoyWps.length;
  if (selWeaponRow >= totalRows) selWeaponRow = 0;

  const ownedHtml = ownedWps
    .map((w, idx) => {
      const isEq = w.id === eqId;
      const isCursor = idx === selWeaponRow;
      const lv = (u.wup && u.wup[w.id]) || 0;
      const canForge = w.t !== 'staff' && lv < 3;
      const ptsCost = WUP_COST[lv] || 999;
      const oreCost = WUP_ORE[lv] || 99;
      const useOre = (CAMP.ore || 0) >= oreCost;
      const canAfford = useOre || CAMP.pts >= ptsCost;
      return `<div class="fe-wp-item ${isEq ? 'eq' : ''} ${isCursor ? 'fe-row-sel' : ''}" data-r3-row="${idx}">
        ${isCursor ? QUILL_SVG : ''}
        <button class="fe-wp-btn" data-r3-equip="${w.id}" data-r3-row="${idx}">
          <span class="ico" style="background:${WT[w.t][1]}">${WT[w.t][0]}</span>
          <span class="fe-wp-nm" style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(w.n)}${
            lv ? ` <em class="r3-plus">+${lv}</em>` : ''
          }</span>
          <span class="r3-wp-stat">${w.heal ? `愈 ${w.heal}` : `威 ${w.mt + lv}`}</span>
        </button>
        ${
          canForge
            ? `<button class="r3-mini-forge" data-r3-forge="${w.id}" ${canAfford ? '' : 'disabled'} title="${
                useOre ? `消耗矿石×${oreCost}` : `消耗${ptsCost}军功`
              }">锻造</button>`
            : w.t !== 'staff'
              ? '<span class="r3-mini-max">MAX</span>'
              : ''
        }
      </div>`;
    })
    .join('');

  const convoyHtml = convoyWps.length
    ? `<div class="r3-list-sec" style="margin-top:8px">军械库可领兵器</div>` +
      convoyWps
        .map((wid, cIdx) => {
          const w = WP[wid];
          const rIdx = ownedWps.length + cIdx;
          const isCursor = rIdx === selWeaponRow;
          return `<div class="fe-wp-item ${isCursor ? 'fe-row-sel' : ''}" data-r3-row="${rIdx}">
            ${isCursor ? QUILL_SVG : ''}
            <button class="fe-wp-btn" data-r3-take="${wid}" data-r3-row="${rIdx}">
              <span class="ico" style="background:${WT[w.t][1]}">${WT[w.t][0]}</span>
              <span class="fe-wp-nm" style="flex:1">${esc(w.n)}</span>
              <span class="r3-wp-stat">领取</span>
            </button>
          </div>`;
        })
        .join('')
    : '';

  return `
    <div class="fe-3d-layout">
      <div class="fe-3d-left">
        ${buildUnitHeadCardHtml(u, eqW)}
        <div class="fe-parch fe-equip-parch">
          ${PAR_CORNERS}
          <div class="fe-eq-darkbar">
            <span class="fe-e-diamond">E</span>
            <span class="ico" style="background:${WT[eqW.t][1]}">${WT[eqW.t][0]}</span>
            <b class="r3-eq-name">${esc(eqW.n)}${eqUp ? ` <em>+${eqUp}</em>` : ''}</b>
            <span class="r3-eq-val">${eqW.heal ? `回复 ${eqW.heal}` : `威力 ${eqW.mt + eqUp}`}</span>
          </div>
          ${statusMsg ? `<div class="fe-toast-msg">${statusMsg}</div>` : ''}
          <div class="fe-eq-scroll fe-scroll">
            <div class="r3-list-sec">持有兵器（点击即刻 3D 换持）</div>
            ${ownedHtml}
            ${convoyHtml}
            <div class="r3-list-sec" style="margin-top:8px">随身道具</div>
            <div class="fe-wp-item">
              <div class="fe-wp-btn" style="opacity:0.72;cursor:default">
                <span class="ico" style="background:#3e8e56">药</span>
                <span style="flex:1">伤药</span>
                <span class="r3-wp-stat">03 / 03</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="fe-3d-center">
        <div class="fe-cam-pills">
          <button data-r3-cam="full">全身仪仗</button>
          <button data-r3-cam="half">半身近景</button>
          <button data-r3-cam="face">面容特写</button>
        </div>
        <div class="fe-3d-plate">✦ ${esc(outfitObj.n)} · 射程 ${eqW.r[0]}–${eqW.r[1]} · 命中 ${eqW.hit || 100}</div>
      </div>

      <div class="fe-parch fe-3d-right">
        ${PAR_CORNERS}
        <div class="fe-panel-hd"><span>霜鸦骑团 · 同伴名录</span><small>点击切换同伴</small></div>
        <div style="flex:1;min-height:0;overflow-y:auto" class="fe-scroll">${buildAllyListHtml(us, false)}</div>
        ${buildMiniStatsHtml(u)}
      </div>
    </div>
  `;
}

/* 5. 「整套换装」— Luxury 3D Dress-Up Stage (Serena serena_promoted.glb + Full Orbit!) */
function renderOutfitsPage(u, us, outfitId, outfitObj, eqW) {
  const skinOrder = ['trainee', 'promoted', 'frostcrow_royal', 'winter_cloak', 'obsidian_oath'];
  const cardsHtml = skinOrder
    .map((oid) => {
      const o = OUTFITS[oid];
      const hasRealGlb = hasUnitSkinGlb(u, oid);
      const active = outfitId === oid;
      const unlocked = hasRealGlb && isOutfitUnlocked(u, oid);
      return `<div class="fe-outfit-card ${active ? 'active' : ''} ${hasRealGlb ? '' : 'wip'}">
        <div class="fe-outfit-top">
          <b>${esc(oid === 'trainee' ? `${u.name} · 默认专属战装` : o.n)}</b>
          <span class="fe-seal-tag ${active ? 'on' : ''}">${active ? '穿戴中' : hasRealGlb ? o.badge : '定制中'}</span>
        </div>
        <div class="r3-desc">${esc(hasRealGlb ? o.desc : '专属整套高精 3D 服装定制开发中，保持原精模完整造型')}</div>
        <div class="r3-c-acts" style="margin-top:4px">
          ${
            active
              ? '<span class="r3-max">✓ 当前 3D 实装造型</span>'
              : unlocked
                ? `<button class="fe-btn-gold" data-r3-outfit="${oid}" style="min-height:28px;padding:3px 10px;font-size:12px">✦ 换上整套盛装</button>`
                : '<span class="r3-lock">定制服装开发中</span>'
          }
        </div>
      </div>`;
    })
    .join('');

  return `
    <div class="fe-3d-layout">
      <div class="fe-3d-left">
        ${buildUnitHeadCardHtml(u, eqW)}
        <div class="fe-parch fe-equip-parch">
          ${PAR_CORNERS}
          <div class="fe-panel-hd"><span>整套独立 3D 盛装</span><small>实装换装</small></div>
          ${statusMsg ? `<div class="fe-toast-msg">${statusMsg}</div>` : ''}
          <div class="fe-eq-scroll fe-scroll" style="padding-left:0">${cardsHtml}</div>
        </div>
      </div>

      <div class="fe-3d-center">
        <div class="fe-cam-pills">
          <button data-r3-cam="full">全身仪仗</button>
          <button data-r3-cam="half">半身近景</button>
          <button data-r3-cam="face">面容特写</button>
        </div>
        <div class="fe-3d-plate">✦ ${esc(u.name)} · ${esc(outfitObj.n)}（左键 360° 自由旋转 · 滚轮缩放）</div>
      </div>

      <div class="fe-parch fe-3d-right">
        ${PAR_CORNERS}
        <div class="fe-panel-hd"><span>霜鸦骑团 · 同伴名录</span><small>点击切换试穿</small></div>
        <div style="flex:1;min-height:0;overflow-y:auto" class="fe-scroll">${buildAllyListHtml(us, false)}</div>
        ${buildMiniStatsHtml(u)}
      </div>
    </div>
  `;
}

/* 6. 「支援羁绊」— Parchment Bond Ledger + Wax-Seal Rank Badges */
function renderSupportPage(u, us, eqW) {
  const list = getSupportsForUnit(u.name);
  const cardsHtml = list.length
    ? list
        .map((item) => {
          const b = SUPPORT_BONUSES[item.rank];
          const pct = Math.min(100, Math.round((item.pts / item.nextGoal) * 100));
          const unlockBtn = item.unlockable
            ? `<button class="fe-btn-gold" data-r3-sup="${esc(item.partner)}" data-r3-rank="${item.unlockable}" data-r3-unlock="1" style="min-height:29px;padding:3px 12px;font-size:12px">★ 观看 ${item.unlockableName} 级支援对话</button>`
            : item.rank >= 3
              ? '<span class="r3-max">✦ 最高 A 级羁绊</span>'
              : `<span class="r3-lock">距 ${SUPPORT_RANK_NAMES[item.rank + 1]} 级：${item.pts} / ${item.nextGoal}</span>`;
          const replays = [];
          for (let rk = 1; rk <= item.rank; rk++) {
            replays.push(
              `<button class="fe-btn-royal" data-r3-sup="${esc(item.partner)}" data-r3-rank="${rk}" style="min-height:28px;padding:2px 10px;font-size:11.5px">重温 ${SUPPORT_RANK_NAMES[rk]}</button>`
            );
          }
          return `<div class="fe-sup-item ${item.unlockable ? 'ready' : ''}">
            <div class="fe-sup-top">
              <b>${esc(u.name)} × ${esc(item.partner)}</b>
              <span class="fe-wax-seal r${item.rank}">${item.rank ? item.rankName : '—'}</span>
            </div>
            <div class="r3-desc" style="color:#463722">${
              item.rank ? `羁绊加成：命中 +${b.hit} · 回避 +${b.avo} · 必杀 +${b.crit}` : esc(item.title)
            }</div>
            <div class="fe-lav-track" style="height:6px"><i style="width:${pct}%"></i></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${unlockBtn}${replays.join('')}</div>
          </div>`;
        })
        .join('')
    : `<div class="r3-lock" style="padding:18px 4px">${esc(u.name)} 暂无支援羁绊记录。</div>`;

  return `
    <div class="fe-support-layout">
      <div class="fe-sup-left">
        ${buildUnitHeadCardHtml(u, eqW)}
        <div class="fe-parch fe-sup-scroll-parch fe-scroll">
          ${PAR_CORNERS}
          <div class="fe-panel-hd"><span>支援羁绊录</span><small>点击切入 2D 支援演出</small></div>
          ${statusMsg ? `<div class="fe-toast-msg">${statusMsg}</div>` : ''}
          ${cardsHtml}
        </div>
      </div>
      <div class="fe-parch fe-skills-right">
        ${PAR_CORNERS}
        <div class="fe-panel-hd"><span>霜鸦骑团 · 同伴名录</span><small>金色 ✦ 表示可解锁支援</small></div>
        <div style="flex:1;min-height:0;overflow-y:auto" class="fe-scroll">${buildAllyListHtml(us, false)}</div>
      </div>
    </div>
  `;
}

function getBottomHintText(u) {
  const opts = COPT[u.name] || [u.cls];
  if (curTab === 'status') return `${u.name} 的霜鸦骑团军籍总览 · 按 [Q/E] 切换整备页签，或点击左右紫金箭头切换同伴。`;
  if (curTab === 'class') return `持有 ${opts.length} 种可转职兵种资格 · 点击右侧巴洛克纹章方框转职或消耗印章晋升最高级。`;
  if (curTab === 'skills') return `更改单位的装备特技 · 左侧为个人/兵种/自定义槽位，右侧书库点击即可习得与配置。`;
  if (curTab === 'weapons') return `点击兵器即刻在中央 3D 展示台换持 · 左键拖拽 360° 旋转视角，滚轮缩放细节。`;
  if (curTab === 'outfits') return `整套独立 3D 服装实时试穿 · 左键拖拽自由俯仰与旋转，右侧名录可秒切同伴。`;
  return `深化同伴间羁绊可获得命中、回避与必杀加成 · 点击可观看纯 2D 电影级支援对话。`;
}

function renderPanel(playFlourish = false, force3d = false) {
  const us = getActiveUnits();
  if (!us.length) return;
  if (selIdx >= us.length) selIdx = 0;
  const u = us[selIdx];
  const c = cu(u.name);
  const CAMP = getCamp();
  const eqId = getEquippedWeaponId(u);
  const eqW = WP[eqId] || WP.iron_sword;
  const eqUp = (u.wup && u.wup[eqId]) || 0;
  const rawOutfitId = resolveUnitOutfit(u);
  const outfitId = hasUnitSkinGlb(u, rawOutfitId) ? rawOutfitId : 'trainee';
  const outfitObj = OUTFITS[outfitId] || OUTFITS.trainee;

  const root = $('roster3d');
  if (root) {
    root.dataset.tab = curTab;
    const is3dClearTab = curTab === 'weapons' || curTab === 'outfits';
    root.classList.toggle('mode-blurred', !is3dClearTab);
  }

  // Only rebuild 3D actor when unit / class / weapon / outfit / renderStyle actually changed!
  const sig3d = `${u.name}|${u.cls}|${u.prom ? 1 : 0}|${outfitId}|${eqId}|${getRenderStyle()}`;
  if (stage3d && (force3d || sig3d !== last3dSig)) {
    last3dSig = sig3d;
    stage3d.setUnit(u, playFlourish);
  } else if (stage3d && playFlourish) {
    stage3d.triggerFlourish();
  }

  // Diagonal Ribbon Title
  const titleEl = $('r3Title');
  if (titleEl) titleEl.textContent = TAB_TITLES[curTab] || '军团整备';

  // Floating Top-Right Tabs & Resource Crests
  const totalSupReady = us.reduce((a, v) => a + getSupportsForUnit(v.name).filter((s) => s.unlockable).length, 0);
  const tabsEl = $('r3Tabs');
  if (tabsEl) tabsEl.innerHTML = buildTabStripHtml(totalSupReady);

  const resEl = $('r3Res');
  if (resEl) {
    resEl.innerHTML = `
      <span class="fe-res-pill gold">军功 <b>${CAMP.pts}</b></span>
      <span class="fe-res-pill ore">矿石 <b>${CAMP.ore || 0}</b></span>
      <span class="fe-res-pill seal">印章 <b>${CAMP.seals || 0}</b></span>
    `;
  }
  const goBtn = $('r3GoBtn');
  if (goBtn) goBtn.textContent = rosterMode === 'battle' ? '整备完毕 · 出击 ▶' : '返回大地图';

  // Render Active Subpage Viewport
  const vp = $('feMainViewport');
  if (vp) {
    if (curTab === 'status') vp.innerHTML = renderStatusPage(u, us, eqId, totalSupReady);
    else if (curTab === 'class') vp.innerHTML = renderClassPage(u, us, CAMP);
    else if (curTab === 'skills') vp.innerHTML = renderSkillsPage(u, us, c, CAMP, eqW);
    else if (curTab === 'weapons') vp.innerHTML = renderWeaponsPage(u, us, CAMP, eqId, eqW, eqUp, outfitObj);
    else if (curTab === 'outfits') vp.innerHTML = renderOutfitsPage(u, us, outfitId, outfitObj, eqW);
    else vp.innerHTML = renderSupportPage(u, us, eqW);

    // Paint Portraits into newly rendered canvases
    const hcv = $('r3HeadPorCv');
    if (hcv) drawHeaderPortrait(hcv, portrait(u));
    const sepiaCv = $('feSepiaPor');
    if (sepiaCv) drawSepiaPortrait(sepiaCv, portrait(u));
    vp.querySelectorAll('canvas[data-r3-p]').forEach((cv) => {
      const targetUnit = us[+cv.dataset.r3P];
      if (targetUnit) drawEyeStripPortrait(cv, portrait(targetUnit));
    });
  }

  // Bottom Floating Swallowtail Double-Star Hint Ribbon + Console Prompts
  const bot = $('feBottomDock');
  if (bot) {
    bot.innerHTML = `
      <div class="fe-hint-ribbon">
        ${RIBBON_STAR_SVG}
        <span class="fe-hint-text">${esc(getBottomHintText(u))}</span>
        ${RIBBON_STAR_SVG}
      </div>
      <div class="fe-console-prompts">
        <span class="fe-prompt-chip"><kbd>Q/E</kbd> 切换页签</span>
        <span class="fe-prompt-chip"><kbd>↑/↓</kbd> 选择</span>
        <span class="fe-prompt-chip"><kbd>ESC</kbd> 返回</span>
      </div>
    `;
  }
}

function closeRosterUI() {
  const root = $('roster3d');
  if (!root || root.style.display !== 'flex') return;
  if (rosterMode === 'battle') saveParty(ctxState.CHI);
  else saveGlobalUnits(rosterUnits);
  saveCamp();
  if (stage3d) stage3d.stop();
  root.style.display = 'none';
  sfx.ok();
  const r = closeResolve;
  closeResolve = null;
  if (r) r();
}

function openRosterUI(mode = 'battle', initialTab = 'weapons') {
  return new Promise((resolve) => {
    preloadWeaponModels();
    rosterMode = mode;
    closeResolve = resolve;
    selIdx = 0;
    selWeaponRow = 0;
    selClassKey = null;
    curTab = initialTab === 'equip' ? 'weapons' : FE_TABS.some(([id]) => id === initialTab) ? initialTab : 'status';
    statusMsg = '';
    last3dSig = '';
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
    renderPanel(false, true);
  });
}

export function openCamp() {
  return openRosterUI('battle', 'status');
}

export function openWorldRoster(initialTab = 'status', onClose = null) {
  return openRosterUI('world', initialTab).then(() => {
    if (onClose) onClose();
  });
}

export function refreshRosterRenderStyle(style) {
  setRenderStyle(style);
  if (stage3d) renderPanel(false, true);
}

export function previewNamedActorInRoster(actorName) {
  if (!stage3d) return;
  const desc = resolveActorDescriptor(actorName);
  last3dSig = '';
  stage3d.setUnit(desc, false);
}

export function getRosterStage() {
  return stage3d;
}

export function bindRoster3DControls() {
  const root = $('roster3d');
  if (!root) return;

  // Full Console Keyboard Navigation: Q/E Tabs · ←/→ Unit Switch · ↑/↓/Enter Selection · ESC Close
  window.addEventListener('keydown', (e) => {
    if (root.style.display !== 'flex') return;
    // Ignore when VN cutscene overlay is on top (e.g. Support conversation)
    const vn = $('vn');
    if (vn && vn.style.display && vn.style.display !== 'none') return;

    const key = e.key.toLowerCase();
    if (key === 'q' || key === 'e') {
      e.preventDefault();
      const idx = FE_TABS.findIndex(([id]) => id === curTab);
      const next = (idx + (key === 'e' ? 1 : -1) + FE_TABS.length) % FE_TABS.length;
      curTab = FE_TABS[next][0];
      statusMsg = '';
      sfx.sel();
      renderPanel(false);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeRosterUI();
      return;
    }
    const us = getActiveUnits();
    if (!us.length) return;

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (curTab === 'status' || curTab === 'class' || curTab === 'skills') {
        e.preventDefault();
        selIdx = (selIdx + (e.key === 'ArrowRight' ? 1 : -1) + us.length) % us.length;
        selWeaponRow = 0;
        selClassKey = null;
        statusMsg = '';
        sfx.sel();
        renderPanel(false);
      }
      return;
    }

    if (curTab === 'weapons') {
      const rows = root.querySelectorAll('.fe-wp-item[data-r3-row]');
      if (!rows.length) return;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        selWeaponRow = (selWeaponRow - 1 + rows.length) % rows.length;
        sfx.sel();
        renderPanel(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        selWeaponRow = (selWeaponRow + 1) % rows.length;
        sfx.sel();
        renderPanel(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const targetBtn = root.querySelector(`.fe-wp-item[data-r3-row="${selWeaponRow}"] .fe-wp-btn`);
        if (targetBtn) targetBtn.click();
      }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      selIdx = (selIdx + (e.key === 'ArrowDown' ? 1 : -1) + us.length) % us.length;
      selWeaponRow = 0;
      selClassKey = null;
      statusMsg = '';
      sfx.sel();
      renderPanel(false);
    }
  });

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const us = getActiveUnits();
    const u = us[selIdx];
    const c = u && cu(u.name);
    const CAMP = getCamp();
    statusMsg = '';

    if (b.id === 'r3GoBtn' || b.id === 'r3GoBtnInline') {
      closeRosterUI();
      return;
    }

    if (b.dataset.r3TabStep) {
      const idx = FE_TABS.findIndex(([id]) => id === curTab);
      const next = (idx + +b.dataset.r3TabStep + FE_TABS.length) % FE_TABS.length;
      curTab = FE_TABS[next][0];
      sfx.sel();
      renderPanel(false);
      return;
    }

    if (b.dataset.r3UnitStep) {
      if (!us.length) return;
      selIdx = (selIdx + +b.dataset.r3UnitStep + us.length) % us.length;
      selWeaponRow = 0;
      selClassKey = null;
      sfx.sel();
      renderPanel(false);
      return;
    }

    if (b.dataset.r3Cam) {
      stage3d && stage3d.setCameraPreset(b.dataset.r3Cam);
      sfx.sel();
      return;
    }

    if (b.dataset.r3Unit != null) {
      selIdx = +b.dataset.r3Unit;
      selWeaponRow = 0;
      selClassKey = null;
      sfx.sel();
      renderPanel(false);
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
      selWeaponRow = 0;
      statusMsg = `✦ 已换持「${esc(WP[b.dataset.r3Equip].n)}」`;
      sfx.ok();
      renderPanel(false, true);
      stage3d && stage3d.triggerEquipGlow();
      return;
    }
    if (b.dataset.r3Take) {
      const wid = b.dataset.r3Take;
      const idx = (CAMP.inventory || []).indexOf(wid);
      if (idx >= 0) CAMP.inventory.splice(idx, 1);
      addW(u, wid);
      if (!c.extraWps.includes(wid)) c.extraWps.push(wid);
      equipUnitWeapon(u, wid);
      selWeaponRow = 0;
      saveCamp();
      statusMsg = `✦ 从军械库装备「${esc(WP[wid].n)}」`;
      sfx.lv();
      renderPanel(true, true);
      return;
    }
    if (b.dataset.r3Forge) {
      const wid = b.dataset.r3Forge;
      const lv = (u.wup && u.wup[wid]) || 0;
      if (lv >= 3) return;
      const oreCost = WUP_ORE[lv];
      const ptsCost = WUP_COST[lv];
      if ((CAMP.ore || 0) >= oreCost) CAMP.ore -= oreCost;
      else if (CAMP.pts >= ptsCost) CAMP.pts -= ptsCost;
      else return;
      u.wup[wid] = lv + 1;
      c.wup = { ...u.wup };
      equipUnitWeapon(u, wid);
      saveCamp();
      statusMsg = `✦ 「${esc(WP[wid].n)}」锻造至 <b>+${lv + 1}</b>`;
      sfx.lv();
      renderPanel(true, true);
      return;
    }
    if (b.dataset.r3Outfit) {
      const oid = b.dataset.r3Outfit;
      if (!hasUnitSkinGlb(u, oid)) return;
      u.outfit = oid;
      c.outfit = oid;
      clearArt(u);
      saveCamp();
      statusMsg = `✦ 已换上整套 3D 盛装「${esc(OUTFITS[oid].n)}」`;
      sfx.lv();
      renderPanel(true, true);
      return;
    }
    if (b.dataset.r3Class) {
      const targetCls = b.dataset.r3Class;
      selClassKey = targetCls;
      if (u.cls !== targetCls) {
        setClass(u, targetCls);
        c.cls = targetCls;
        clearArt(u);
        saveCamp();
        statusMsg = `✦ 转职为「${esc(cn(u))}」`;
        sfx.lv();
        renderPanel(true, true);
      } else {
        sfx.sel();
        renderPanel(false);
      }
      return;
    }
    if (b.dataset.r3MasterClass) {
      const targetCls = b.dataset.r3MasterClass;
      selClassKey = targetCls;
      if (u.prom) {
        if (u.cls !== targetCls) {
          setClass(u, targetCls);
          c.cls = targetCls;
          clearArt(u);
          saveCamp();
          statusMsg = `✦ 切换最高级兵种为「${esc(cn(u))}」`;
          sfx.lv();
          renderPanel(true, true);
        } else {
          sfx.sel();
          renderPanel(false);
        }
      } else if (u.lv >= 5 && (CAMP.seals || 0) > 0) {
        if (u.cls !== targetCls) {
          setClass(u, targetCls);
          c.cls = targetCls;
        }
        CAMP.seals--;
        const r = doPromote(u);
        saveGlobalUnits(us);
        saveCamp();
        statusMsg = `★ 最高级晋升成功：${esc(r.old)} → <b>${esc(cn(u))}</b>`;
        sfx.lv();
        renderPanel(true, true);
      } else {
        statusMsg = `晋升「${esc(PCLS[targetCls].pn)}」需达到 Lv ${PROM_LV}，或 Lv 5+ 消耗转职印章（余 ${CAMP.seals || 0}）。`;
        sfx.no();
        renderPanel(false);
      }
      return;
    }
    if (b.id === 'r3PromoteBtn') {
      if (u.prom || u.lv < 5 || (CAMP.seals || 0) <= 0) return;
      CAMP.seals--;
      const r = doPromote(u);
      saveGlobalUnits(us);
      saveCamp();
      statusMsg = `★ 晋升成功：${esc(r.old)} → <b>${esc(cn(u))}</b>`;
      sfx.lv();
      renderPanel(true, true);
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
      statusMsg = up.length ? `升至 Lv ${u.lv}！${up.join('、')} +1` : `特训 +50 EXP（${u.exp}/100）`;
      if (!u.prom && u.lv >= PROM_LV) {
        doPromote(u);
        statusMsg += ` · ★ 自动晋升 ${esc(cn(u))}！`;
      }
      saveGlobalUnits(us);
      saveCamp();
      sfx.lv();
      renderPanel(true, false);
      return;
    }
    if (b.dataset.r3Eqsk) {
      const k = b.dataset.r3Eqsk;
      if (u.eq.includes(k)) u.eq = u.eq.filter((x) => x !== k);
      else if (u.eq.length < 2) u.eq.push(k);
      else {
        statusMsg = '最多装备 2 个自定义特技，请先点击左侧已装备特技卸下。';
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
      statusMsg = `✦ 学会并配置了特技「${SKILLS[k].n}」`;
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
          statusMsg = `✦ 支援升至 ${SUPPORT_RANK_NAMES[rank]} 级（命+${bns.hit}/避+${bns.avo}）`;
          sfx.lv();
        }
        if (stage3d) stage3d.start();
        renderPanel(false);
      }
    }
  });
}
