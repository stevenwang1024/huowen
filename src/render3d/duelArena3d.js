import * as THREE from 'three';
import { createSafeBloomComposer } from './postSafe.js';
import { getPBRSet } from './pbrTextures.js';
import { setupAnimeSkybox, getAnimeToonRamp, createCelFlameVFX, loadAnimePropGlb, hasAnimePropGlb } from './animeFx.js';
import {
  buildRealisticHumanoid3D,
  updateProceduralRigPose,
  updateGlbBonePose,
  tryUpgradeRigWithGlb,
} from './character3d.js';
import { CombatCamera3D } from './combatCamera.js';
import { sfx, beep } from '../audio/sfx.js';

/* Independent Fullscreen 3D Combat Duel Arena (strictly modeled after Fire Emblem: Three Houses 3:14 PM ref!)
 * - Zero cluttered battlefield trees, roofs, or bystanders blocking the camera
 * - 5.4-unit wide open arena with low ancient ruined stone walls, grass tufts, towering distant mountains & anime skybox
 * - Full-body sprint-in -> weapon-specific slash/thrust/cleave -> 3D crescent blade ribbon -> 80ms hit-stop
 *   -> huge glowing white floating damage numeral -> defender recoil/dodge/parry -> acrobatic leap back!
 */

const DUEL_SPACING = 2.75; // Left at -2.75, Right at +2.75 -> 5.5 units apart!

const ARENA_THEMES = {
  grass: { sky: 'grass', ground: 'grass', groundTint: 0xc2d8a4, wallTint: 0xbcb6aa, fog: 0xb4d2ea, peakA: 0x6b7aa0, peakB: 0x8994b8, sun: 0xfff5e0 },
  ford: { sky: 'ford', ground: 'stone', groundTint: 0xd8cbb4, wallTint: 0xb8ad9e, fog: 0xcabca8, peakA: 0x686e8a, peakB: 0x8d8296, sun: 0xffe4bc },
  snow: { sky: 'snow', ground: 'snow', groundTint: 0xe6eff8, wallTint: 0x9aa4b2, fog: 0xc8dced, peakA: 0x6f86a4, peakB: 0xa4bcd4, sun: 0xf4faff },
  desert: { sky: 'desert', ground: 'desert', groundTint: 0xe8cc94, wallTint: 0xc9ab78, fog: 0xe4cfa4, peakA: 0xa87c52, peakB: 0xc89e6e, sun: 0xfff0d0 },
  castle: { sky: 'castle', ground: 'castle', groundTint: 0xcac2ce, wallTint: 0x8f8594, fog: 0x5c4a68, peakA: 0x4b3a58, peakB: 0x6e5478, sun: 0xffd2ac },
};

function buildToweringPeak(radius, height, seed, hexCol) {
  const geo = new THREE.ConeGeometry(radius, height, 9, 5);
  geo.translate(0, height * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = vy / height;
    const ang = Math.atan2(vz, vx);
    if (t < 0.96) {
      const ridge = 1 + 0.22 * Math.cos(ang * 3 + seed) + 0.14 * Math.sin(ang * 5 - seed * 1.3);
      // Steep monumental Three Houses spire silhouette (broad shoulders + proud summit)
      const bulge = 1 + Math.sin(t * Math.PI) * 0.34;
      pos.setXYZ(i, vx * ridge * bulge, vy, vz * ridge * bulge * 0.72);
    } else {
      pos.setXYZ(i, vx + Math.sin(seed) * 0.8, vy, vz);
    }
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(
    geo,
    new THREE.MeshToonMaterial({
      color: hexCol,
      gradientMap: getAnimeToonRamp(),
    })
  );
}

class DuelArena3D {
  constructor() {
    this.host = document.getElementById('duelArena');
    this.canvasHost = document.getElementById('duelCanvasHost');
    this.dmgLayer = document.getElementById('duelDmgLayer');
    this.skipBtn = document.getElementById('duelSkipBtn');
    this.active = false;
    this.skipped = false;
    this.fast = false;
    this.raf = null;
    this.clock = new THREE.Clock();
    this.t = 0;
    this.hitStop = 0;
    this.shakeT = 0;
    this.shakeAmp = 0;
    this.stageGroup = null;
    this.envHandle = null;
    this.flames = [];
    this.fighters = { L: null, R: null }; // L = player team, R = enemy team
    this.camFocusX = 0;
    this.camTargetFocusX = 0;
    this.camZoom = 0;
    this.camTargetZoom = 0;
    this._inited = false;
  }

  _init() {
    if (this._inited || !this.canvasHost) return;
    this._inited = true;

    const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.NeutralToneMapping;
    R.toneMappingExposure = 1.1;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.domElement.style.width = '100%';
    R.domElement.style.height = '100%';
    R.domElement.style.display = 'block';
    this.canvasHost.innerHTML = '';
    this.canvasHost.appendChild(R.domElement);

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 220);

    const hemi = new THREE.HemisphereLight(0xf6fbff, 0x7c866e, 1.28);
    const sun = new THREE.DirectionalLight(0xfff5e0, 1.95);
    sun.position.set(5, 11, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 8, bottom: -4, near: 1, far: 32 });
    const fill = new THREE.DirectionalLight(0xdcebff, 0.62);
    fill.position.set(-5, 4, 7);
    const rim = new THREE.DirectionalLight(0xbce2ff, 1.15);
    rim.position.set(-3, 5, -9);
    scene.add(hemi, sun, fill, rim);

    const { composer, bloom } = createSafeBloomComposer(R, scene, cam, {
      width: 1280,
      height: 720,
      strength: 0.18,
      radius: 0.44,
      threshold: 0.96,
    });

    this.R = R;
    this.scene = scene;
    this.cam = cam;
    this.hemi = hemi;
    this.sun = sun;
    this.rim = rim;
    this.composer = composer;
    this.bloom = bloom;
    this.vfx = new CombatCamera3D(scene);

    if (this.skipBtn) {
      this.skipBtn.onclick = () => {
        if (!this.fast) {
          this.fast = true;
          this.skipBtn.classList.add('fast');
        } else {
          this.skipped = true;
        }
      };
    }

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvasHost);
    this.resize();
  }

  resize() {
    if (!this.R || !this.canvasHost) return;
    const w = Math.max(1, this.canvasHost.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvasHost.clientHeight || window.innerHeight);
    this.R.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  _buildArena(themeKey = 'grass', terChar = '.') {
    if (this.stageGroup) this.scene.remove(this.stageGroup);
    this.flames = [];
    const key = ARENA_THEMES[themeKey] ? themeKey : 'grass';
    const th = ARENA_THEMES[key];

    if (this.envHandle) this.envHandle.dispose();
    this.envHandle = setupAnimeSkybox(this.R, this.scene, th.sky, {
      envIntensity: 0.68,
      skyRadius: 150,
    });
    if (this.envHandle && this.envHandle.skyDome) {
      this.envHandle.skyDome.rotation.y = Math.PI * 0.45;
    }

    this.scene.fog = new THREE.FogExp2(th.fog, 0.0095);
    this.sun.color.setHex(th.sun);

    const g = new THREE.Group();
    this.stageGroup = g;
    this.scene.add(g);

    const ramp = getAnimeToonRamp();
    const isStoneFloor = terChar === 'B' || terChar === 'S' || terChar === 'G' || terChar === 'T' || key === 'castle' || key === 'ford';
    const pbrFloor = getPBRSet(isStoneFloor ? (key === 'castle' ? 'castle' : 'stone') : th.ground, 256);
    const floorMap = pbrFloor.map.clone();
    floorMap.repeat.set(14, 14);
    floorMap.needsUpdate = true;

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(34, 48),
      new THREE.MeshToonMaterial({
        map: floorMap,
        color: th.groundTint,
        gradientMap: ramp,
        emissive: new THREE.Color(th.groundTint),
        emissiveMap: floorMap,
        emissiveIntensity: 0.14,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    g.add(floor);

    // Subtle dusty dueling ground ring beneath combatants
    const ringMat = new THREE.MeshBasicMaterial({
      color: isStoneFloor ? 0xe8dcc2 : 0xc4b084,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const duelPad = new THREE.Mesh(new THREE.CircleGeometry(4.6, 36), ringMat);
    duelPad.rotation.x = -Math.PI / 2;
    duelPad.position.y = 0.012;
    g.add(duelPad);

    // Low Ancient Ruined Stone Parapet Wall behind the arena (iconic 3:14 PM Three Houses silhouette — NEVER obstructs sky!)
    const wallPbr = getPBRSet('wall', 256);
    const wallMat = new THREE.MeshToonMaterial({
      map: wallPbr.map,
      color: th.wallTint,
      gradientMap: ramp,
    });
    const wallSegments = [
      [-6.8, -5.8, 4.4, 1.35, 0.65, 0.08],
      [-2.0, -6.3, 4.2, 0.95, 0.62, -0.02],
      [2.8, -6.2, 4.4, 1.25, 0.65, 0.04],
      [7.4, -5.6, 4.2, 1.5, 0.68, -0.1],
    ];
    for (const [wx, wz, ww, wh, wd, rot] of wallSegments) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), wallMat);
      m.position.set(wx, wh * 0.5 - 0.04, wz);
      m.rotation.y = rot;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.14, 0.12, wd + 0.12), wallMat);
      cap.position.set(wx, wh, wz);
      cap.rotation.y = rot;
      g.add(cap);
    }

    // Monumental Distant Mountain Spires framed cleanly beneath open sunlit anime sky (mirrors 3:14 PM ref!)
    const peakConfigs = [
      [-15, -38, 9.5, 13.5, 0.7, th.peakB],
      [-6.5, -42, 6.2, 13.8, 1.9, th.peakA],
      [2.8, -46, 10.5, 17.5, 3.1, th.peakA],
      [15.5, -38, 10.2, 11.5, 4.2, th.peakB],
      [-23, -32, 11.5, 10.0, 2.4, th.peakB],
    ];
    for (const [px, pz, pr, ph, seed, col] of peakConfigs) {
      const pk = buildToweringPeak(pr, ph, seed, col);
      pk.position.set(px, -0.4, pz);
      g.add(pk);
    }

    // Distant ridge fortress / temple seated firmly onto the right hillside cliff (zero floating!)
    if (hasAnimePropGlb('prop_castle_keep')) {
      loadAnimePropGlb('prop_castle_keep', 4.4, { outlineFactor: 0.0008 }).then((m) => {
        if (m && this.stageGroup === g) {
          m.position.set(13.8, 1.15, -31.5);
          m.rotation.y = -0.35;
          g.add(m);
        }
      });
    }

    // Subtle foreground & mid-ground grass tufts along the bottom edge (adds depth without EVER blocking fighters!)
    if (key === 'grass' || key === 'ford') {
      const bladeMat = new THREE.MeshToonMaterial({ color: 0x5c8a3d, gradientMap: ramp, side: THREE.DoubleSide });
      const tuftSpots = [
        [-4.2, 2.1], [-2.4, 2.6], [-0.4, 2.8], [1.8, 2.5], [3.9, 2.2],
        [-5.2, -4.4], [5.4, -4.5], [-1.2, -5.2], [1.6, -5.1],
      ];
      for (const [tx, tz] of tuftSpots) {
        for (let b = 0; b < 4; b++) {
          const h = 0.24 + (b % 2) * 0.14;
          const blade = new THREE.Mesh(new THREE.ConeGeometry(0.035, h, 3), bladeMat);
          blade.position.set(tx + (b - 1.5) * 0.08, h * 0.45, tz + (b % 2) * 0.06);
          blade.rotation.z = (b - 1.5) * 0.22;
          g.add(blade);
        }
      }
    }

    // Distant pine trees far behind the wall on forest/snow maps (ZERO foreground occlusion!)
    if ((terChar === 'F' || key === 'snow') && hasAnimePropGlb('prop_pine_tree')) {
      for (const [tx, tz, thH] of [
        [-8.8, -9.5, 5.2],
        [-5.8, -11.2, 5.8],
        [6.8, -10.5, 5.5],
        [9.6, -9.2, 4.9],
      ]) {
        loadAnimePropGlb('prop_pine_tree', thH, { outlineFactor: 0.001 }).then((m) => {
          if (m && this.stageGroup === g) {
            m.position.set(tx, -0.1, tz);
            g.add(m);
          }
        });
      }
    }

    // Flickering castle braziers on castle battles
    if (key === 'castle') {
      for (const bx of [-4.4, 4.4]) {
        const fl = createCelFlameVFX(0.65, true);
        fl.group.position.set(bx, 1.15, -4.8);
        g.add(fl.group);
        this.flames.push(fl);
      }
    }
  }

  _clearFighters() {
    for (const s of ['L', 'R']) {
      if (this.fighters[s]) {
        this.scene.remove(this.fighters[s].wrap);
        this.fighters[s] = null;
      }
    }
  }

  async open(allyUnit, enemyUnit, themeKey = 'grass', terChar = '.') {
    this._init();
    this.skipped = false;
    this.fast = false;
    if (this.skipBtn) this.skipBtn.classList.remove('fast');
    if (this.dmgLayer) this.dmgLayer.innerHTML = '';

    this._buildArena(themeKey, terChar);
    this._clearFighters();

    // Spawn Left (Player team) at x = -2.75 facing +X, Right (Enemy team) at x = +2.75 facing -X
    const spawnSide = async (slot, u) => {
      const wrap = new THREE.Group();
      const homeX = slot === 'L' ? -DUEL_SPACING : DUEL_SPACING;
      const homeFace = slot === 'L' ? Math.PI * 0.5 : -Math.PI * 0.5;
      wrap.position.set(homeX, 0, 0);
      wrap.rotation.y = homeFace;

      const rig = buildRealisticHumanoid3D(u, { dismounted: false });
      wrap.add(rig.root);
      this.scene.add(wrap);

      // Soft contact shadow disc
      const sh = new THREE.Mesh(
        new THREE.CircleGeometry(0.55, 20),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false })
      );
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.015;
      wrap.add(sh);

      const rec = {
        slot,
        id: u.id,
        unit: u,
        wrap,
        rig,
        homeX,
        x: homeX,
        y: 0,
        z: 0,
        anim: 'idle',
        animT: 0,
        animDur: 0.6,
        flashT: 0,
        alpha: 1,
      };
      this.fighters[slot] = rec;

      await tryUpgradeRigWithGlb(rig, u, wrap, {
        isCancelled: () => this.fighters[slot] !== rec,
      });
      return rec;
    };

    await Promise.all([spawnSide('L', allyUnit), spawnSide('R', enemyUnit)]);

    this.camFocusX = 0;
    this.camTargetFocusX = 0;
    this.camZoom = 0;
    this.camTargetZoom = 0;
    this.active = true;
    this.clock.getDelta();
    if (this.host) {
      this.host.style.display = 'block';
      void this.host.offsetWidth;
      this.host.classList.add('show');
    }
    this.resize();
    this._startLoop();
  }

  _startLoop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    const tick = () => {
      if (!this.active) return;
      this.raf = requestAnimationFrame(tick);
      const rawDt = Math.min(0.05, this.clock.getDelta() || 0.016);
      const speedMul = this.fast ? 2.1 : 1.0;

      let dt = rawDt * speedMul;
      if (this.hitStop > 0) {
        this.hitStop = Math.max(0, this.hitStop - rawDt);
        dt = rawDt * 0.05;
      }
      this.t += dt;

      // Update camera tracking smoothly (low heroic Three Houses framing showing full fighters + soaring peaks + sky!)
      const damp = 1 - Math.exp(-7.5 * rawDt);
      this.camFocusX += (this.camTargetFocusX - this.camFocusX) * damp;
      this.camZoom += (this.camTargetZoom - this.camZoom) * damp;

      let sx = 0;
      let sy = 0;
      if (this.shakeT > 0) {
        this.shakeT = Math.max(0, this.shakeT - rawDt);
        const s = this.shakeAmp * (this.shakeT / 0.28);
        sx = (Math.random() - 0.5) * s;
        sy = (Math.random() - 0.5) * s;
      }

      const camZ = 6.9 - this.camZoom * 1.45;
      const camY = 1.42 - this.camZoom * 0.16;
      const driftX = Math.sin(this.t * 0.6) * 0.18;
      this.cam.position.set(this.camFocusX * 0.55 + driftX + sx, camY + sy, camZ);
      this.cam.lookAt(this.camFocusX * 0.65, 1.06, 0);

      for (const f of this.flames) f.update(this.t, dt);
      this.vfx.updateVFX(dt);

      for (const s of ['L', 'R']) {
        const f = this.fighters[s];
        if (!f) continue;
        f.wrap.position.set(f.x, f.y, f.z);
        if (f.anim !== 'idle' && f.anim !== 'move') {
          f.animT += dt;
          if (f.animDur > 0 && f.animT >= f.animDur && f.anim !== 'die') {
            f.anim = 'idle';
            f.animT = 0;
          }
        }
        if (f.flashT > 0) f.flashT = Math.max(0, f.flashT - rawDt);

        if (f.rig.mixer) {
          f.rig.mixer.update(dt);
        } else if (f.rig.glbRoot) {
          updateGlbBonePose(f.rig, f.anim, this.t, f.animT, f.animDur, s === 'L' ? 0 : 1.7, false);
        } else {
          updateProceduralRigPose(f.rig, f.anim, this.t, f.animT, f.animDur, s === 'L' ? 0 : 1.7, false);
        }

        // Hit white flash & death fade
        for (const item of f.rig.meshes) {
          const m = item.mesh.material;
          const baseEmI = item.origEmissiveIntensity ?? 0.14;
          if (f.flashT > 0) {
            m.emissive.setHex(0xffffff);
            m.emissiveIntensity = 0.85;
          } else {
            m.emissive.copy(item.origEmissive);
            m.emissiveIntensity = baseEmI;
          }
          if (f.alpha < 0.99) {
            m.transparent = true;
            m.opacity = f.alpha;
          }
        }
      }

      this.composer.render();
    };
    tick();
  }

  _wait(ms) {
    if (this.skipped) return Promise.resolve();
    const dur = ms / (this.fast ? 2.1 : 1.0);
    return new Promise((r) => setTimeout(r, dur));
  }

  _tween(ms, fn) {
    if (this.skipped) {
      fn(1);
      return Promise.resolve();
    }
    const dur = ms / (this.fast ? 2.1 : 1.0);
    return new Promise((r) => {
      const t0 = performance.now();
      const step = () => {
        if (this.skipped) {
          fn(1);
          r();
          return;
        }
        const k = dur <= 0 ? 1 : Math.min(1, (performance.now() - t0) / dur);
        fn(k);
        k < 1 ? requestAnimationFrame(step) : r();
      };
      step();
    });
  }

  /* Huge crisp Fire Emblem: Three Houses floating white/gold 3D damage numeral (like "12" in 3:14 PM ref!) */
  spawnDamageNumeral(worldX, worldY, text, kind = 'normal') {
    if (!this.dmgLayer || !this.cam) return;
    const v = new THREE.Vector3(worldX, worldY, 0).project(this.cam);
    const px = ((v.x + 1) / 2) * 100;
    const py = ((1 - v.y) / 2) * 100;
    const el = document.createElement('div');
    el.className = `duel-dmg ${kind}`;
    el.textContent = String(text);
    el.style.left = `${Math.max(14, Math.min(86, px))}%`;
    el.style.top = `${Math.max(16, Math.min(72, py))}%`;
    this.dmgLayer.appendChild(el);
    setTimeout(() => el.remove(), 1150);
  }

  /* Execute a complete Fire Emblem Three Houses strike sequence inside the open 3D Duel Arena! */
  async playStrike({ attackerId, weapon, hit, crit, sigName, dmg, hexCol, onImpact }) {
    const atk = this.fighters.L && this.fighters.L.id === attackerId ? this.fighters.L : this.fighters.R;
    const def = atk === this.fighters.L ? this.fighters.R : this.fighters.L;
    if (!atk || !def) {
      if (onImpact) onImpact();
      return;
    }

    const dir = atk === this.fighters.L ? 1 : -1;
    const isMagic = !!weapon.mag;
    const isBow = weapon.t === 'bow';
    const isRanged = isMagic || isBow || (weapon.r && weapon.r[1] > 1 && weapon.t !== 'sword');

    if (this.skipped) {
      if (onImpact) onImpact();
      return;
    }

    if (!isRanged) {
      // 1. MELEE SPRINT-IN across open arena!
      const strikeX = def.homeX - dir * 1.38;
      this.camTargetFocusX = (strikeX + def.homeX) * 0.5;
      this.camTargetZoom = 0.65;
      atk.anim = 'move';
      beep(340, 0.05, 'triangle', 0.03);
      await this._tween(360, (k) => {
        const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        atk.x = atk.homeX + (strikeX - atk.homeX) * ease;
        atk.y = Math.abs(Math.sin(k * Math.PI * 3)) * 0.08;
      });
      atk.y = 0;

      // 2. FULL-BODY WEAPON ATTACK CHOREOGRAPHY + 3D CRESCENT BLADE RIBBON!
      atk.anim = 'attack';
      atk.animT = 0;
      atk.animDur = 0.68;
      await this._wait(220);

      // Spawn sweeping 3D blade ribbon right on slash peak!
      if (!this.skipped) {
        const midX = (atk.x + def.x) * 0.5;
        if (weapon.t === 'lance') {
          this.vfx.spawnLanceSpiral3D(atk.x, 0, def.x, 0, hexCol);
        } else {
          this.vfx.spawnSlash3D(midX + dir * 0.25, 0, hexCol, crit ? 1.85 : 1.45, dir > 0 ? 0.3 : Math.PI - 0.3);
          this.vfx.spawnSlash3D(midX + dir * 0.25, 0, 0xffffff, crit ? 1.55 : 1.22, dir > 0 ? -0.25 : Math.PI + 0.25);
        }
      }
    } else {
      // RANGED / MAGIC CAST FROM FULL 5.5-UNIT DISTANCE!
      this.camTargetFocusX = atk.homeX * 0.35;
      this.camTargetZoom = 0.35;
      atk.anim = isMagic ? 'cast' : 'attack';
      atk.animT = 0;
      atk.animDur = 0.66;
      await this._wait(280);
      this.camTargetFocusX = def.homeX * 0.45;
      if (!this.skipped) {
        if (isMagic && (weapon.n === '雷霆' || weapon.t === 'light')) {
          this.vfx.spawnPillar3D(def.x, 0, weapon.n === '雷霆' ? 0xfff08a : 0xffe896, 0.55);
          beep(1200, 0.14, 'square', 0.035, -700);
          await this._wait(220);
        } else {
          const kind = isBow ? 'arrow' : isMagic ? 'fire' : 'spin';
          this.vfx.spawnProjectile3D(atk.x, 0, def.x, 0, kind, 0.32);
          beep(isBow ? 920 : 520, 0.15, 'triangle', 0.035, -450);
          await this._wait(310);
        }
      }
    }

    // 3. EXACT IMPACT MOMENT: 80ms Hit-Stop + Spark Burst + HUGE White/Gold Damage Numeral + Defender Recoil!
    if (onImpact) onImpact();

    if (!hit) {
      sfx.miss();
      def.anim = 'dodge';
      def.animT = 0;
      def.animDur = 0.44;
      this.spawnDamageNumeral(def.x, 1.55, 'MISS', 'miss');
      await this._tween(340, (k) => {
        def.z = Math.sin(k * Math.PI) * -0.58;
        def.x = def.homeX + dir * Math.sin(k * Math.PI) * 0.35;
      });
      def.z = 0;
      def.x = def.homeX;
    } else {
      if (!dmg) {
        beep(1550, 0.09, 'square', 0.035, -200);
        def.anim = 'guard';
        def.animT = 0;
        def.animDur = 0.42;
        this.spawnDamageNumeral(def.x, 1.55, '0', 'zero');
      } else {
        crit ? sfx.crit() : sfx.hit();
        def.anim = 'hit';
        def.animT = 0;
        def.animDur = 0.48;
        def.flashT = 0.18;
        this.hitStop = crit ? 0.11 : 0.08; // Crisp 80ms Hit-Stop!
        this.shakeT = 0.28;
        this.shakeAmp = crit ? 0.24 : dmg >= 10 ? 0.14 : 0.09;
        this.vfx.spawnImpactBurst3D(def.x - dir * 0.2, 0, crit ? 0xffd34a : hexCol, crit ? 32 : 20, crit || weapon.t === 'axe');
        const label = crit ? `${dmg}!` : sigName ? `${dmg}` : String(dmg);
        this.spawnDamageNumeral(def.x, 1.48, label, crit ? 'crit' : sigName ? 'sig' : 'normal');
      }
      await this._tween(290, (k) => {
        const e = Math.sin(k * Math.PI);
        def.x = def.homeX + dir * (crit ? 0.55 : dmg ? 0.34 : 0.14) * e;
      });
      def.x = def.homeX;
    }

    // 4. ACROBATIC LEAP BACK TO HOME POSITION (melee only)
    if (!isRanged) {
      await this._wait(140);
      const startX = atk.x;
      this.camTargetFocusX = 0;
      this.camTargetZoom = 0;
      await this._tween(310, (k) => {
        const ease = 1 - Math.pow(1 - k, 2);
        atk.x = startX + (atk.homeX - startX) * ease;
        atk.y = Math.sin(k * Math.PI) * 0.42;
      });
      atk.x = atk.homeX;
      atk.y = 0;
    } else {
      this.camTargetFocusX = 0;
      this.camTargetZoom = 0;
      await this._wait(200);
    }
    atk.anim = 'idle';
  }

  async playDeath(unitId) {
    const f = this.fighters.L && this.fighters.L.id === unitId ? this.fighters.L : this.fighters.R;
    if (!f || this.skipped) return;
    f.anim = 'die';
    f.animT = 0;
    f.animDur = 0.55;
    await this._tween(450, (k) => {
      f.alpha = 1 - k * 0.85;
    });
  }

  async close() {
    if (!this.active) return;
    if (this.host) this.host.classList.remove('show');
    await new Promise((r) => setTimeout(r, 160));
    this.active = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
    if (this.host) this.host.style.display = 'none';
    this._clearFighters();
    this.vfx && this.vfx.dispose();
  }
}

let sharedDuelArena = null;
export function getDuelArena3D() {
  if (!sharedDuelArena) sharedDuelArena = new DuelArena3D();
  return sharedDuelArena;
}
