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
  unlockSkin,
  equipUnitWeapon,
  getEquippedWeaponId,
  buildPersistentRoster,
  addW,
} from '../engine/camp.js';
import { getSupportsForUnit, unlockSupportRank } from '../engine/supports.js';
import { setupProceduralEnvironment } from '../render3d/env3d.js';
import { getPBRSet } from '../render3d/pbrTextures.js';
import { createCelFlameVFX, createWavingBannerMesh, getAnimeToonRamp, loadAnimePropGlb, hasAnimePropGlb } from '../render3d/animeFx.js';
import {
  buildRealisticHumanoid3D,
  resolveActorDescriptor,
  updateProceduralRigPose,
  updateGlbBonePose,
  tryUpgradeRigWithGlb,
  getRenderStyle,
  setRenderStyle,
} from '../render3d/character3d.js';
import { WeaponAttachmentSystem } from '../render3d/weapons3d.js';
import { sfx } from '../audio/sfx.js';
import { MUS } from '../audio/bgm.js';
import { portrait, clearArt } from './assets.js';
import { story } from './vn.js';

const $ = (id) => document.getElementById(id);

/* Dedicated 3D Warm Knight's Pavilion & Stone Sanctuary Showcase Stage
 * - Mounted cleanly INSIDE the left 56% showcase panel so hero & dais are 100% mathematically centered!
 * - Free 360° horizontal azimuth + free vertical polar orbit (25°–105°) via left-drag + silky wheel zoom!
 * - Warm torchlit stone sanctuary arches, waving Frost Crow banners, cel-shaded braziers & dust motes.
 */
class RosterStage3D {
  constructor(container) {
    this.container = container;
    this.active = false;
    this.raf = null;
    this.clock = new THREE.Clock();
    this.t = 0;
    // Spherical orbit camera centered on (0, lookY, 0) inside the left 3D viewport!
    this.azimuth = 0.24;
    this.targetAzimuth = 0.24;
    this.polar = 1.44; // ~82.5° gentle heroic eye-level framing (range: 25°..105° = 0.44..1.83 rad)
    this.targetPolar = 1.44;
    this.dist = 4.65;
    this.targetDist = 4.65;
    this.lookY = 0.90;
    this.targetLookY = 0.90;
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
    // 34° portrait cinematic lens — zero fish-eye distortion, flattering anime hero proportions!
    const cam = new THREE.PerspectiveCamera(34, 1.6, 0.08, 60);

    this.envHandle = setupProceduralEnvironment(R, scene, 'ford', {
      envIntensity: 0.62,
      addSkyDome: true,
      skyRadius: 34,
    });

    // Warm Torchlit Medieval Sanctuary 3-Point + Candle Rim Lighting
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

    // Warm Carved Stone Sanctuary Floor, Dais & Heraldic Runner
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
    const pillarMat = new THREE.MeshToonMaterial({
      map: stonePbr.map,
      color: 0xd4c3a8,
      gradientMap: ramp,
    });
    const timberMat = new THREE.MeshToonMaterial({
      map: woodPbr.map,
      color: 0x7c5434,
      gradientMap: ramp,
    });
    const velvetMat = new THREE.MeshToonMaterial({
      color: 0x243b68,
      gradientMap: ramp,
    });
    const tentMat = new THREE.MeshToonMaterial({
      color: 0xede0c4,
      gradientMap: ramp,
      side: THREE.DoubleSide,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe6be58,
      emissive: 0xa6741e,
      emissiveIntensity: 0.32,
      roughness: 0.25,
      metalness: 0.86,
    });

    // Carved circular sanctuary dais with double golden filigree rings
    const dais = new THREE.Group();
    const baseStep = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.52, 0.16, 36), daisMat);
    baseStep.position.y = -0.08;
    baseStep.receiveShadow = true;
    const topStep = new THREE.Mesh(new THREE.CylinderGeometry(1.04, 1.14, 0.08, 36), daisMat);
    topStep.position.y = -0.01;
    topStep.receiveShadow = true;
    const carpetDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.015, 32), velvetMat);
    carpetDisc.position.y = 0.026;
    carpetDisc.receiveShadow = true;
    const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.02, 8, 56), goldMat);
    runeRing.rotation.x = Math.PI / 2;
    runeRing.position.y = 0.036;
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.34, 0.016, 8, 56), goldMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.005;
    dais.add(baseStep, topStep, carpetDisc, runeRing, outerRing);
    scene.add(dais);
    this.runeRing = runeRing;

    // Warm stone flagstone pavilion floor + royal carpet runner
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(14, 40),
      new THREE.MeshStandardMaterial({
        map: stonePbr.map,
        color: 0x64594c,
        roughness: 0.86,
        metalness: 0.08,
      })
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

    // Medieval Knight's Pavilion & Stone Sanctuary Colonnade + Draped Tent Canopy + Waving Banners
    for (const [px, pz] of [
      [-2.3, -2.5],
      [2.3, -2.5],
      [-4.2, -1.0],
      [4.2, -1.0],
      [-3.4, -5.2],
      [3.4, -5.2],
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

    // Grand stone gothic arch spanning the sanctuary behind the hero
    const archRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.24, 10, 28, Math.PI), pillarMat);
    archRing.position.set(0, 3.05, -2.5);
    scene.add(archRing);

    // Warm cream canvas Knight's Pavilion Canopy + timber crossbeam overhead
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

    // Twin GLSL Wind-Waving Frost Crow Royal Banners hanging on inner columns
    for (const bx of [-1.72, 1.72]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.92, 6), goldMat);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(bx, 3.45, -2.18);
      const b = createWavingBannerMesh(0.76, 1.85, '#224782', '#ebc664');
      b.mesh.position.set(bx, 3.43, -2.18);
      scene.add(rod, b.mesh);
      this.banners.push(b);
    }

    // Twin warm flickering iron braziers with GLSL cel flames & warm amber candle point lights!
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

    // Flourish / Equipment change golden burst ring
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

    // Floating warm golden sanctuary dust motes
    const mCount = 85;
    const mGeo = new THREE.BufferGeometry();
    const mPos = new Float32Array(mCount * 3);
    for (let i = 0; i < mCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.7 + Math.random() * 2.8;
      mPos[i * 3] = Math.cos(a) * rad;
      mPos[i * 3 + 1] = Math.random() * 3.2;
      mPos[i * 3 + 2] = Math.sin(a) * rad;
    }
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    this.motes = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({
        color: 0xffe296,
        size: 0.036,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
      })
    );
    scene.add(this.motes);

    const { composer, bloom } = createSafeBloomComposer(R, scene, cam, {
      width: 960,
      height: 640,
      strength: 0.16,
      radius: 0.42,
      threshold: 1.04,
    });

    this.R = R;
    this.scene = scene;
    this.cam = cam;
    this.composer = composer;
    this.bloom = bloom;
    this.applyLightingForStyle(getRenderStyle());

    // Bind Left-drag FREE 360° horizontal + vertical polar (25°–105°) orbit, Right-drag height pan, and silky wheel zoom!
    const bindTarget = document.querySelector('#roster3d .r3-left') || this.container;
    const onPointerDown = (e) => {
      if (!this.active) return;
      if (e.target.closest && e.target.closest('button')) return;
      if (e.button === 0 || e.button === 2) {
        this.drag = { btn: e.button, x: e.clientX, y: e.clientY };
      }
    };
    const onWheel = (e) => {
      if (!this.active) return;
      if (e.target.closest && e.target.closest('.r3-right')) return;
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
        // Free 360° horizontal orbit + vertical polar elevation (25°..105° = 0.436..1.833 rad)!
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

  applyLightingForStyle(styleMode) {
    if (!this.R || !this.hemi) return;
    if (styleMode === 'anime_cel') {
      this.R.toneMappingExposure = 1.06;
      if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 0.52;
      this.hemi.color.setHex(0xfff6e8);
      this.hemi.groundColor.setHex(0x887466);
      this.hemi.intensity = 1.15;
      this.frontKey.color.setHex(0xfff4e2);
      this.frontKey.intensity = 1.32;
      this.frontKey.position.set(1.8, 3.0, 4.4);
      this.frontFill.color.setHex(0xdce8ff);
      this.frontFill.intensity = 0.48;
      this.rim.color.setHex(0xffd28e);
      this.rim.intensity = 1.05;
      if (this.bloom) {
        this.bloom.threshold = 1.12;
        this.bloom.strength = 0.14;
      }
    } else {
      this.R.toneMappingExposure = 1.06;
      if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 0.96;
      this.hemi.color.setHex(0xfff4e6);
      this.hemi.groundColor.setHex(0x6e6056);
      this.hemi.intensity = 0.98;
      this.frontKey.color.setHex(0xfff1dc);
      this.frontKey.intensity = 1.48;
      this.frontKey.position.set(2.1, 3.0, 4.0);
      this.frontFill.color.setHex(0xdce8ff);
      this.frontFill.intensity = 0.58;
      this.rim.color.setHex(0xffcf88);
      this.rim.intensity = 1.32;
      if (this.bloom) {
        this.bloom.threshold = 1.06;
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
    wrap.position.y = 0.036;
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
    this.animDur = 0.96;
    this.burstT = 1.0;
  }

  setCameraPreset(preset) {
    if (preset === 'full') {
      this.targetDist = 4.65;
      this.targetLookY = 0.90;
      this.targetAzimuth = 0.24;
      this.targetPolar = 1.44;
    } else if (preset === 'half') {
      this.targetDist = 2.4;
      this.targetLookY = 1.24;
      this.targetAzimuth = 0.2;
      this.targetPolar = 1.46;
    } else if (preset === 'face') {
      this.targetDist = 1.38;
      this.targetLookY = 1.5;
      this.targetAzimuth = 0.14;
      this.targetPolar = 1.48;
    } else if (preset === 'grip') {
      this.focusRightHandGrip();
    }
  }

  focusRightHandGrip() {
    this.targetAzimuth = -0.38;
    this.targetPolar = 1.48;
    this.targetDist = 1.05;
    this.targetLookY = 0.94;
  }

  setZoomPreset(z) {
    this.setCameraPreset(z > 0.5 ? 'half' : 'full');
  }

  resize() {
    if (!this.R || !this.container) return;
    const w = Math.max(1, this.container.clientWidth || 720);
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

      // Exact spherical 3D orbit strictly centered on (0, lookY, 0) in the left 3D viewport!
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
        this.burstT = Math.max(0, this.burstT - dt * 1.6);
        const k = 1 - this.burstT;
        this.burstRing.scale.setScalar(0.8 + k * 1.25);
        this.burstRing.position.y = 0.15 + k * 1.6;
        this.burstRing.material.opacity = this.burstT * 0.85;
      }

      // Gently drift warm golden dust motes upward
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

  // Right Panel: Classical Fire Emblem Diamond Portrait Medallion Strip (face 100% centered, independent outer weapon badge!)
  const strip = $('r3RosterStrip');
  if (strip) {
    strip.innerHTML = us
      .map((v, i) => {
        const hasSup = getSupportsForUnit(v.name).some((s) => s.unlockable);
        const vw = WP[getEquippedWeaponId(v)] || WP.iron_sword;
        return `<button class="r3-av ${i === selIdx ? 'sel' : ''}" data-r3-unit="${i}">
          <div class="r3-dia-wrap">
            <div class="r3-dia"><canvas width="128" height="128" data-r3-p="${i}"></canvas></div>
            <i class="r3-av-wp" style="background:${WT[vw.t][1]}">${WT[vw.t][0]}</i>
          </div>
          <span>${esc(v.name)}${hasSup ? '<b>✦</b>' : ''}</span>
          <small>Lv.${v.lv}</small>
        </button>`;
      })
      .join('');
    strip.querySelectorAll('canvas[data-r3-p]').forEach((cv) => {
      const img = portrait(us[+cv.dataset.r3P]);
      const g = cv.getContext('2d');
      g.clearRect(0, 0, 128, 128);
      if (img && img.width && img.height) {
        // Object-fit: cover centered strictly on face (50% X, 22% Y) so every face sits dead-center in the diamond!
        const sw = img.width;
        const sh = img.height;
        const crop = Math.min(sw, sh) * 0.72;
        const sx = (sw - crop) * 0.5;
        const sy = Math.max(0, Math.min(sh - crop, sh * 0.08));
        g.drawImage(img, sx, sy, crop, crop, 0, 0, 128, 128);
      }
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

export function previewNamedActorInRoster(actorName) {
  if (!stage3d) return;
  const desc = resolveActorDescriptor(actorName);
  stage3d.setUnit(desc, false);
  const plate = $('r3HeroPlate');
  if (plate) {
    plate.innerHTML = `
      <div class="r3-hp-name">${esc(desc.name)} <span class="r3-lv">Boss / 核心</span></div>
      <div class="r3-hp-sub">纯日漫赛璐璐 · 30k 高精 3D 展示</div>
      <div class="r3-hp-chips">
        <span class="r3-out-chip">✦ 方案 A · 纯日漫赛璐璐</span>
      </div>
    `;
  }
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
      stage3d && stage3d.setCameraPreset('full');
      sfx.sel();
      return;
    }
    if (b.id === 'r3CamClose') {
      stage3d && stage3d.setCameraPreset('half');
      sfx.sel();
      return;
    }
    if (b.id === 'r3CamFace') {
      stage3d && stage3d.setCameraPreset('face');
      sfx.sel();
      return;
    }
    if (b.id === 'r3CamGrip') {
      stage3d && stage3d.setCameraPreset('grip');
      sfx.sel();
      return;
    }
    if (b.id === 'r3CamPose') {
      stage3d && stage3d.triggerFlourish();
      sfx.sel();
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
