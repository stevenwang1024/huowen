import * as THREE from 'three';
import { createSafeBloomComposer } from '../render3d/postSafe.js';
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

const $ = (id) => document.getElementById(id);

/* Dedicated 3D Warm Knight's Pavilion & Stone Sanctuary Showcase Stage
 * - Mounted cleanly INSIDE the center 3D showcase panel so hero & dais are 100% mathematically centered!
 * - Free 360° horizontal azimuth + free vertical polar orbit (25°–105°) via left-drag + silky wheel zoom!
 * - Displays real sculpted Meshy 3D weapons & standalone full-GLB outfits (e.g. serena_promoted.glb).
 */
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
    this.dist = 4.45;
    this.targetDist = 4.45;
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
    R.toneMappingExposure = 1.06;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.domElement.style.width = '100%';
    R.domElement.style.height = '100%';
    R.domElement.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(R.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#231e1b');
    scene.fog = new THREE.FogExp2(0x28211b, 0.052);
    const cam = new THREE.PerspectiveCamera(34, 1.1, 0.08, 60);

    this.envHandle = setupProceduralEnvironment(R, scene, 'ford', {
      envIntensity: 0.62,
      addSkyDome: true,
      skyRadius: 34,
    });

    const hemi = new THREE.HemisphereLight(0xfff5e4, 0x6f5e52, 1.15);
    const frontKey = new THREE.DirectionalLight(0xfff3de, 1.32);
    frontKey.position.set(1.8, 3.2, 4.6);
    frontKey.castShadow = true;
    frontKey.shadow.mapSize.set(1024, 1024);
    frontKey.shadow.bias = -0.0004;
    Object.assign(frontKey.shadow.camera, { left: -2.8, right: 2.8, top: 3.0, bottom: -0.5, near: 0.5, far: 14 });
    const frontFill = new THREE.DirectionalLight(0xd8e6ff, 0.52);
    frontFill.position.set(-2.8, 2.0, 3.6);
    const rim = new THREE.DirectionalLight(0xffcf88, 1.15);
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
    const velvetMat = new THREE.MeshToonMaterial({ color: 0x243b68, gradientMap: ramp });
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
      const b = createWavingBannerMesh(0.76, 1.85, '#224782', '#ebc664');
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
      width: 800,
      height: 640,
      strength: 0.14,
      radius: 0.42,
      threshold: 1.08,
    });

    this.R = R;
    this.scene = scene;
    this.cam = cam;
    this.composer = composer;
    this.bloom = bloom;

    const bindTarget = document.querySelector('#roster3d .r3-col-center') || this.container;
    const onPointerDown = (e) => {
      if (!this.active) return;
      if (e.target.closest && e.target.closest('button')) return;
      if (e.button === 0 || e.button === 2) {
        this.drag = { btn: e.button, x: e.clientX, y: e.clientY };
      }
    };
    const onWheel = (e) => {
      if (!this.active) return;
      e.preventDefault();
      e.stopPropagation();
      const factor = Math.exp(Math.max(-160, Math.min(160, e.deltaY)) * 0.0014);
      this.targetDist = Math.max(0.85, Math.min(5.8, this.targetDist * factor));
    };

    this.container.addEventListener('pointerdown', onPointerDown);
    if (bindTarget !== this.container) bindTarget.addEventListener('pointerdown', onPointerDown);
    this.container.addEventListener('wheel', onWheel, { passive: false });
    if (bindTarget !== this.container) bindTarget.addEventListener('wheel', onWheel, { passive: false });
    this.container.addEventListener('contextmenu', (e) => e.preventDefault());
    if (bindTarget !== this.container) bindTarget.addEventListener('contextmenu', (e) => e.preventDefault());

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
    // Calm, refined equipment confirmation aura (zero clumsy weapon-flailing!)
    this.burstT = 1.0;
  }

  triggerEquipGlow() {
    this.burstT = 0.85;
  }

  setCameraPreset(preset) {
    if (preset === 'full') {
      this.targetDist = 4.45;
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
    const w = Math.max(1, this.container.clientWidth || 600);
    const h = Math.max(1, this.container.clientHeight || 640);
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

/* === FE3H 3-Column Roster UI Controller === */
let stage3d = null;
let rosterMode = 'battle';
let rosterUnits = [];
let selIdx = 0;
let selWeaponRow = 0;
let curTab = 'weapons';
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

const eyeTopCache = new WeakMap();

/* Measure the actual top opaque pixel row of a portrait once so every hero's eyes land dead-center! */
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

/* Draw crisp horizontal eye/upper-face crop for FE3H 2-column ally strip (7/7 heroes show FULL clear eyes!) */
function drawEyeStripPortrait(canvas, img) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!img || !img.width || !img.height) return;
  const sw = img.width;
  const sh = img.height;
  const topFrac = getPortraitContentTopFrac(img);
  const contentH = sh * (1 - topFrac);
  // Frame squarely around eyebrows + full eyes + nose bridge + upper cheeks (7/7 heroes crystal clear!)
  const cropW = sw * 0.54;
  const cropH = cropW * (canvas.height / canvas.width);
  const sx = (sw - cropW) * 0.5;
  const eyeBandTop = sh * topFrac + contentH * 0.275;
  const sy = Math.max(0, Math.min(sh - cropH, eyeBandTop));
  g.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
}

/* Draw clean bust portrait inside the left unit header card (centered around face) */
function drawHeaderPortrait(canvas, img) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!img || !img.width || !img.height) return;
  const sw = img.width;
  const sh = img.height;
  const topFrac = getPortraitContentTopFrac(img);
  const crop = Math.min(sw, sh) * 0.72;
  const sx = (sw - crop) * 0.5;
  const sy = Math.max(0, Math.min(sh - crop, sh * topFrac + sh * (1 - topFrac) * 0.04));
  g.drawImage(img, sx, sy, crop, crop, 0, 0, canvas.width, canvas.height);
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
  const rawOutfitId = resolveUnitOutfit(u);
  const outfitId = hasUnitSkinGlb(u, rawOutfitId) ? rawOutfitId : 'trainee';
  const outfitObj = OUTFITS[outfitId] || OUTFITS.trainee;

  if (stage3d) stage3d.setUnit(u, playFlourish);

  // Top Header Ribbon
  const titleEl = $('r3Title');
  if (titleEl) {
    const tabTitleMap = {
      weapons: '装备与道具',
      outfits: '整套 3D 换装',
      class: '转职与晋升',
      skills: '技能与特训',
      support: '支援羁绊',
    };
    titleEl.textContent =
      rosterMode === 'battle' && ctxState.CH
        ? `${tabTitleMap[curTab] || '整备'} · ${ctxState.CH.n}`
        : `${tabTitleMap[curTab] || '军团整备'} · 霜鸦骑团`;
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

  // === LEFT COLUMN TOP: Classical FE3H Blue-Gold Unit Header Card ===
  const headEl = $('r3UnitHead');
  if (headEl) {
    headEl.innerHTML = `
      <div class="r3-uh-bar"><span>${esc(u.name)}</span><small>${u.prom ? '★ 晋升' : ''}</small></div>
      <div class="r3-uh-body">
        <div class="r3-uh-info">
          <div class="r3-uh-row"><i>Lv</i><b>${u.lv}</b><i class="hp-lbl">HP</i><b>${u.hp}/${u.mhp}</b></div>
          <div class="r3-uh-cls"><span class="ico" style="background:${WT[eqW.t][1]}">${WT[eqW.t][0]}</span> ${esc(cn(u))}</div>
        </div>
        <div class="r3-uh-por"><canvas width="144" height="144" id="r3HeadPorCv"></canvas></div>
      </div>
    `;
    const hcv = $('r3HeadPorCv');
    if (hcv) drawHeaderPortrait(hcv, portrait(u));
  }

  // === LEFT COLUMN EQUIPPED [E] BANNER (exact FE3H dark highlight bar with red [E]!) ===
  const eqEl = $('r3EqBanner');
  if (eqEl) {
    eqEl.innerHTML = `
      <span class="r3-e-badge">E</span>
      <span class="ico" style="background:${WT[eqW.t][1]}">${WT[eqW.t][0]}</span>
      <b class="r3-eq-name">${esc(eqW.n)}${eqUp ? ` <em>+${eqUp}</em>` : ''}</b>
      <span class="r3-eq-val">${eqW.heal ? `回复 ${eqW.heal}` : `威力 ${eqW.mt + eqUp}`}</span>
    `;
  }

  // Center Floating Subtle Plate
  const plate = $('r3HeroPlate');
  if (plate) {
    plate.innerHTML = `
      <div class="r3-hp-sub">✦ ${esc(outfitObj.n)} · 射程 ${eqW.r[0]}–${eqW.r[1]} · 命中 ${eqW.hit || 100}</div>
    `;
  }

  // === RIGHT COLUMN: Exact FE3H Two-Column Classical Parchment Ally List (Eye-Strip Portraits + Quill Cursor!) ===
  const strip = $('r3RosterStrip');
  if (strip) {
    strip.innerHTML = us
      .map((v, i) => {
        const hasSup = getSupportsForUnit(v.name).some((s) => s.unlockable);
        const isSel = i === selIdx;
        return `<button class="r3-ally-row ${isSel ? 'sel' : ''}" data-r3-unit="${i}">
          ${isSel ? '<span class="r3-quill" aria-hidden="true">✒</span>' : ''}
          <span class="r3-eye-strip"><canvas width="112" height="68" data-r3-p="${i}"></canvas></span>
          <span class="r3-ally-dot">◆</span>
          <span class="r3-ally-nm">${esc(v.name)}${hasSup ? '<b>✦</b>' : ''}</span>
        </button>`;
      })
      .join('');
    strip.querySelectorAll('canvas[data-r3-p]').forEach((cv) => {
      drawEyeStripPortrait(cv, portrait(us[+cv.dataset.r3P]));
    });
  }

  // Compact Visual Stat Grid inside right parchment footer
  const statsEl = $('r3Stats');
  if (statsEl) {
    const statDefs = [
      ['str', u.str, 26, '#c84b3a'],
      ['mag', u.mag, 26, '#7a4ec8'],
      ['dex', u.dex, 26, '#c98e2a'],
      ['spd', u.spd, 26, '#2b88b8'],
      ['lck', u.lck, 26, '#b89a28'],
      ['def', u.def, 26, '#486c9c'],
      ['res', u.res, 26, '#3c987c'],
      ['mov', u.mov, 10, '#8c6428'],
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

  // Bottom Purple-Gold Tabs
  const totalSupReady = us.reduce((a, v) => a + getSupportsForUnit(v.name).filter((s) => s.unlockable).length, 0);
  const tabsEl = $('r3Tabs');
  if (tabsEl) {
    const tabs = [
      ['weapons', '装备与道具'],
      ['outfits', '整套换装'],
      ['class', '转职与晋升'],
      ['skills', '技能与特训'],
      ['support', `支援羁绊${totalSupReady ? ` (${Math.ceil(totalSupReady / 2)})` : ''}`],
    ];
    tabsEl.innerHTML = tabs
      .map(([id, label]) => `<button class="${curTab === id ? 'sel' : ''}" data-r3-tab="${id}">${label}</button>`)
      .join('');
  }

  const msgEl = $('r3Msg');
  if (msgEl) {
    msgEl.style.display = statusMsg ? 'block' : 'none';
    msgEl.innerHTML = statusMsg;
  }

  // === LEFT COLUMN BODY ===
  const bodyEl = $('r3TabBody');
  if (!bodyEl) return;

  if (curTab === 'weapons') {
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
        return `<div class="r3-wp-row ${isEq ? 'eq' : ''} ${isCursor ? 'cur' : ''}" data-r3-row="${idx}">
          <button class="r3-wp-main" data-r3-equip="${w.id}" data-r3-row="${idx}">
            <span class="ico" style="background:${WT[w.t][1]}">${WT[w.t][0]}</span>
            <span class="r3-wp-nm">${esc(w.n)}${lv ? ` <em class="r3-plus">+${lv}</em>` : ''}</span>
            <span class="r3-wp-stat">${w.heal ? `愈${w.heal}` : `威${w.mt + lv}`}</span>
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
      ? `<div class="r3-list-sec">军械库可领兵器</div>` +
        convoyWps
          .map((wid, cIdx) => {
            const w = WP[wid];
            const rIdx = ownedWps.length + cIdx;
            const isCursor = rIdx === selWeaponRow;
            return `<div class="r3-wp-row convoy ${isCursor ? 'cur' : ''}" data-r3-row="${rIdx}">
              <button class="r3-wp-main" data-r3-take="${wid}" data-r3-row="${rIdx}">
                <span class="ico" style="background:${WT[w.t][1]}">${WT[w.t][0]}</span>
                <span class="r3-wp-nm">${esc(w.n)}</span>
                <span class="r3-wp-stat">领取</span>
              </button>
            </div>`;
          })
          .join('')
      : '';

    const itemFlavorHtml = `
      <div class="r3-list-sec">随身道具</div>
      <div class="r3-wp-row item-static">
        <div class="r3-wp-main static">
          <span class="ico" style="background:#3e8e56">药</span>
          <span class="r3-wp-nm">伤药</span>
          <span class="r3-wp-stat">03 / 03</span>
        </div>
      </div>
    `;

    bodyEl.innerHTML = `<div class="r3-list-sec">持有武器（点击即刻换持）</div>${ownedHtml}${convoyHtml}${itemFlavorHtml}`;
  } else if (curTab === 'outfits') {
    // True Standalone Full-GLB Outfit System — ZERO cheap procedural overlays!
    const skinOrder = ['trainee', 'promoted', 'frostcrow_royal', 'winter_cloak', 'obsidian_oath'];
    bodyEl.innerHTML = `<div class="r3-list-sec">整套独立 3D 服装（零外挂拼接）</div><div class="r3-skin-list">${skinOrder
      .map((oid) => {
        const o = OUTFITS[oid];
        const hasRealGlb = hasUnitSkinGlb(u, oid);
        const active = outfitId === oid;
        const unlocked = hasRealGlb && isOutfitUnlocked(u, oid);
        return `<div class="r3-skin-row ${active ? 'active' : ''} ${hasRealGlb ? '' : 'wip'}">
          <div class="r3-sk-top">
            <b>${esc(oid === 'trainee' ? `${u.name} · 默认专属战装` : o.n)}</b>
            <span class="r3-tag ${active ? 'eq' : ''}">${active ? '穿戴中' : hasRealGlb ? o.badge : '开发中'}</span>
          </div>
          <div class="r3-desc">${esc(hasRealGlb ? o.desc : '专属整套高精 3D 服装定制开发中，保持原精模完整造型')}</div>
          <div class="r3-c-acts">
            ${
              active
                ? '<span class="r3-max">✓ 当前 3D 实装造型</span>'
                : unlocked
                  ? `<button class="forge" data-r3-outfit="${oid}">✦ 立即换上整套盛装</button>`
                  : '<span class="r3-lock">定制服装开发中</span>'
            }
          </div>
        </div>`;
      })
      .join('')}</div>`;
  } else if (curTab === 'class') {
    const opts = COPT[u.name] || [u.cls];
    const canEarlyProm = !u.prom && u.lv >= 5 && (CAMP.seals || 0) > 0;
    bodyEl.innerHTML = `
      <div class="r3-prom-bar">
        <div><b>高阶晋升</b><small>${
          u.prom
            ? `已晋升「${esc(cn(u))}」`
            : `Lv ${PROM_LV} 自动晋升，或 Lv 5+ 消耗印章（余 ${CAMP.seals || 0}）`
        }</small></div>
        ${
          u.prom
            ? '<span class="r3-max">★ 已晋升</span>'
            : `<button class="forge" id="r3PromoteBtn" ${canEarlyProm ? '' : 'disabled'}>印章晋升</button>`
        }
      </div>
      <div class="r3-skin-list">${opts
        .map((k) => {
          const pc = PCLS[k];
          const isCur = u.cls === k;
          const mods = Object.entries(pc.mods || {})
            .map(([sk, dv]) => `${SN[sk]}${dv > 0 ? '+' + dv : dv}`)
            .join(' · ');
          return `<div class="r3-skin-row ${isCur ? 'active' : ''}">
            <div class="r3-sk-top"><b>${esc(u.prom ? pc.pn : pc.n)}</b>${isCur ? '<span class="r3-tag eq">当前</span>' : ''}</div>
            <div class="r3-desc">${esc(pc.d)} ${mods ? `(${esc(mods)})` : ''}</div>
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
        <div><b>军功特训</b><small>+50 EXP${rosterMode === 'world' ? '' : `（余 ${trainLeft}/${MAX_TRAIN_PER_CH}）`}</small></div>
        <button class="forge" id="r3TrainBtn" ${canTrain ? '' : 'disabled'}>特训 (${TRAIN_COST})</button>
      </div>
      <div class="r3-list-sec">已学会技能（最多装备 2 个）</div>
      <div class="r3-pills-row">${
        c.learn.length
          ? c.learn
              .map(
                (k) =>
                  `<button class="r3-sk-btn ${u.eq.includes(k) ? 'sel' : ''}" data-r3-eqsk="${k}">★ ${SKILLS[k].n} <small>${SKILLS[k].d}</small></button>`
              )
              .join('')
          : '<span class="r3-lock">尚未学会技能</span>'
      }</div>
      <div class="r3-list-sec">技能书库（${BOOK_COST}军功）</div>
      <div class="r3-grid compact">${Object.keys(SKILLS)
        .map((k) => {
          const n = CAMP.books[k] || 0;
          const lr = c.learn.includes(k);
          const S0 = SKILLS[k];
          return `<button class="r3-book ${lr ? 'done' : ''}" data-r3-book="${k}" ${lr || (!n && CAMP.pts < BOOK_COST) ? 'disabled' : ''}>
            <b>${S0.n}${n ? ` ×${n}` : ''}</b>
            <small>${S0.d}</small>
            <span>${lr ? '✓ 已学会' : n ? '免费' : `${BOOK_COST}`}</span>
          </button>`;
        })
        .join('')}</div>`;
  } else {
    const list = getSupportsForUnit(u.name);
    bodyEl.innerHTML = list.length
      ? `<div class="r3-skin-list">${list
          .map((item) => {
            const b = SUPPORT_BONUSES[item.rank];
            const pct = Math.min(100, Math.round((item.pts / item.nextGoal) * 100));
            const unlockBtn = item.unlockable
              ? `<button class="sup-go" data-r3-sup="${esc(item.partner)}" data-r3-rank="${item.unlockable}" data-r3-unlock="1">★ 观看 ${item.unlockableName} 级支援</button>`
              : item.rank >= 3
                ? '<span class="r3-max">✦ 最高 A 级</span>'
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
    preloadWeaponModels();
    rosterMode = mode;
    closeResolve = resolve;
    selIdx = 0;
    selWeaponRow = 0;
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
    renderPanel(false);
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

export function previewNamedActorInRoster(actorName) {
  if (!stage3d) return;
  const desc = resolveActorDescriptor(actorName);
  stage3d.setUnit(desc, false);
}

export function getRosterStage() {
  return stage3d;
}

export function bindRoster3DControls() {
  const root = $('roster3d');
  if (!root) return;

  // Classic FE3H keyboard Up/Down + Enter weapon selection!
  window.addEventListener('keydown', (e) => {
    if (root.style.display !== 'flex' || curTab !== 'weapons') return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'Enter') return;
    const rows = root.querySelectorAll('#r3TabBody .r3-wp-row[data-r3-row]');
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
      const targetRow = root.querySelector(`#r3TabBody .r3-wp-row[data-r3-row="${selWeaponRow}"] .r3-wp-main`);
      if (targetRow) targetRow.click();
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

    if (b.id === 'r3GoBtn') {
      if (rosterMode === 'battle') saveParty(ctxState.CHI);
      else saveGlobalUnits(rosterUnits);
      saveCamp();
      if (stage3d) stage3d.stop();
      root.style.display = 'none';
      sfx.ok();
      const r = closeResolve;
      closeResolve = null;
      if (r) r();
      return;
    }

    if (b.dataset.r3Unit != null) {
      selIdx = +b.dataset.r3Unit;
      selWeaponRow = 0;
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
      if (b.dataset.r3Row != null) selWeaponRow = +b.dataset.r3Row;
      equipUnitWeapon(u, b.dataset.r3Equip);
      statusMsg = `✦ 已换持「${esc(WP[b.dataset.r3Equip].n)}」`;
      sfx.ok();
      renderPanel(false);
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
      renderPanel(true);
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
      renderPanel(true);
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
      renderPanel(false);
      return;
    }
    if (b.dataset.r3Class) {
      setClass(u, b.dataset.r3Class);
      c.cls = b.dataset.r3Class;
      clearArt(u);
      saveCamp();
      statusMsg = `✦ 转职为「${esc(cn(u))}」`;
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
      statusMsg = `★ 晋升成功：${esc(r.old)} → <b>${esc(cn(u))}</b>`;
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
      statusMsg = up.length ? `升至 Lv ${u.lv}！${up.join('、')} +1` : `特训 +50 EXP（${u.exp}/100）`;
      if (!u.prom && u.lv >= PROM_LV) {
        doPromote(u);
        statusMsg += ` · ★ 自动晋升 ${esc(cn(u))}！`;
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
        statusMsg = '最多装备 2 个技能。';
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
      statusMsg = `✦ 学会了「${SKILLS[k].n}」`;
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
