import * as THREE from 'three';
import { createSafeBloomComposer } from './postSafe.js';
import { getPBRSet } from './pbrTextures.js';
import {
  setupAnimeSkybox,
  getAnimeToonRamp,
  createCelFlameVFX,
  loadAnimePropGlb,
  hasAnimePropGlb,
} from './animeFx.js';
import {
  buildRealisticHumanoid3D,
  updateProceduralRigPose,
  updateGlbBonePose,
  tryUpgradeRigWithGlb,
  playUnitGlbAnim,
} from './character3d.js';
import { CombatCamera3D } from './combatCamera.js';
import { sfx, beep } from '../audio/sfx.js';

/* Action-Movie Multi-Angle 3D Combat Duel Arena (strictly modeled after Fire Emblem: Three Houses!)
 * - ZERO flat 90° 2D side-scroller camera! Uses 3-Act Action-Cinema Camera Choreography:
 *   Shot 1: Low-angle heroic 3/4 intro close-up on attacker against soaring clouds & medieval silhouettes
 *   Shot 2: Low-angle 35° deep-perspective over-the-shoulder diagonal slash + glowing golden Heraldic Crest Sigil
 *           + Meshy Mo-Cap combat animations + crescent blade ribbon + 80ms hit-stop + large crisp white/gold/green damage numerals
 *   Shot 3: Reverse diagonal counter-attack camera if defender counters!
 * - ZERO ugly brick wall blocks! Natural rolling meadow/cobble arena framed by distant Meshy castle keep, watchtowers & pines.
 */

const DUEL_SPACING = 2.75; // 5.5 units open arena spacing

const ARENA_THEMES = {
  grass: { sky: 'grass', ground: 'grass', groundTint: 0xbcd69a, hillTint: 0x7aa05a, fog: 0xc2dbf0, fogD: 0.0085, sun: 0xfff5e0 },
  ford: { sky: 'ford', ground: 'stone', groundTint: 0xd8cbb4, hillTint: 0x869062, fog: 0xd4bfac, fogD: 0.0088, sun: 0xffe4bc },
  snow: { sky: 'snow', ground: 'snow', groundTint: 0xe6eff8, hillTint: 0xbcd0e2, fog: 0xd0e2f2, fogD: 0.009, sun: 0xf4faff },
  desert: { sky: 'desert', ground: 'desert', groundTint: 0xe8cc94, hillTint: 0xc8a468, fog: 0xe6d2ac, fogD: 0.0085, sun: 0xfff0d0 },
  castle: { sky: 'castle', ground: 'castle', groundTint: 0xcac2ce, hillTint: 0x62526e, fog: 0x584664, fogD: 0.01, sun: 0xffd2ac },
};

/* Build glowing Fire Emblem-style golden Heraldic Crest Sigil texture (matches Ref 3 blazing crest!) */
let cachedCrestTex = null;
function getCrestSigilTexture() {
  if (cachedCrestTex) return cachedCrestTex;
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const g = cv.getContext('2d');
  const cx = 256;
  const cy = 256;

  // Radiant golden bloom backdrop
  const halo = g.createRadialGradient(cx, cy, 18, cx, cy, 230);
  halo.addColorStop(0, 'rgba(255, 250, 210, 0.92)');
  halo.addColorStop(0.32, 'rgba(255, 206, 86, 0.56)');
  halo.addColorStop(0.68, 'rgba(255, 152, 42, 0.16)');
  halo.addColorStop(1, 'rgba(255, 152, 42, 0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, 512, 512);

  // Sculpted symmetrical winged Frost-Crow / Heraldic Crest Glyph
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = '#fff9d6';
  g.fillStyle = '#ffe588';
  g.shadowColor = '#ffaa28';
  g.shadowBlur = 24;
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // Central sword-flame spire
  g.beginPath();
  g.moveTo(0, -172);
  g.quadraticCurveTo(36, -64, 18, 86);
  g.lineTo(0, 156);
  g.lineTo(-18, 86);
  g.quadraticCurveTo(-36, -64, 0, -172);
  g.closePath();
  g.fill();
  g.stroke();

  // Symmetrical sweeping double heraldic wings (iconic FE3H Crest silhouette!)
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 24, 34);
    g.bezierCurveTo(s * 88, 12, s * 155, -52, s * 176, -138);
    g.bezierCurveTo(s * 124, -92, s * 96, -34, s * 66, -12);
    g.bezierCurveTo(s * 128, -22, s * 186, -6, s * 204, -56);
    g.bezierCurveTo(s * 172, 34, s * 116, 76, s * 44, 78);
    g.bezierCurveTo(s * 96, 102, s * 136, 124, s * 152, 162);
    g.bezierCurveTo(s * 92, 146, s * 46, 118, s * 18, 86);
    g.closePath();
    g.fill();
    g.stroke();
  }

  // Ornate inner diamond halo ring
  g.lineWidth = 5;
  g.beginPath();
  g.arc(0, 0, 134, 0, Math.PI * 2);
  g.stroke();
  g.restore();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedCrestTex = tex;
  return tex;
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
    this.fighters = { L: null, R: null };
    this.crestFx = null;
    // Cinematic multi-angle 3D camera vectors
    this.camPos = new THREE.Vector3(0, 1.35, 6.2);
    this.camLook = new THREE.Vector3(0, 1.08, 0);
    this.targetCamPos = new THREE.Vector3(0, 1.35, 6.2);
    this.targetCamLook = new THREE.Vector3(0, 1.08, 0);
    this.camDamp = 6.5;
    this.camDriftAmp = 0.08;
    this._inited = false;
  }

  _init() {
    if (this._inited || !this.canvasHost) return;
    this._inited = true;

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
    this.canvasHost.innerHTML = '';
    this.canvasHost.appendChild(R.domElement);

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 220);

    const hemi = new THREE.HemisphereLight(0xf6fbff, 0x7c866e, 1.28);
    const sun = new THREE.DirectionalLight(0xfff5e0, 1.95);
    sun.position.set(5, 11, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 8, bottom: -4, near: 1, far: 32 });
    const fill = new THREE.DirectionalLight(0xdcebff, 0.62);
    fill.position.set(-5, 4, 7);
    const rim = new THREE.DirectionalLight(0xbce2ff, 1.18);
    rim.position.set(-3, 5, -9);
    scene.add(hemi, sun, fill, rim);

    const { composer, bloom } = createSafeBloomComposer(R, scene, cam, {
      width: 1280,
      height: 720,
      strength: 0.24,
      radius: 0.48,
      threshold: 0.92,
    });

    // Reusable blazing golden Heraldic Crest Sigil floating billboard mesh
    const crestMat = new THREE.MeshBasicMaterial({
      map: getCrestSigilTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const crestMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65), crestMat);
    crestMesh.visible = false;
    scene.add(crestMesh);
    this.crestFx = { mesh: crestMesh, mat: crestMat, life: 0, maxLife: 0.85, basePos: new THREE.Vector3() };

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

  _setCameraCut(pos, look, nextTargetPos = null, nextTargetLook = null, damp = 5.5) {
    this.camPos.set(pos[0], pos[1], pos[2]);
    this.camLook.set(look[0], look[1], look[2]);
    if (nextTargetPos) this.targetCamPos.set(nextTargetPos[0], nextTargetPos[1], nextTargetPos[2]);
    else this.targetCamPos.copy(this.camPos);
    if (nextTargetLook) this.targetCamLook.set(nextTargetLook[0], nextTargetLook[1], nextTargetLook[2]);
    else this.targetCamLook.copy(this.camLook);
    this.camDamp = damp;
  }

  _spawnCrestSigil(worldX, worldY, worldZ) {
    if (!this.crestFx) return;
    this.crestFx.basePos.set(worldX, worldY, worldZ);
    this.crestFx.mesh.position.copy(this.crestFx.basePos);
    this.crestFx.mesh.visible = true;
    this.crestFx.life = this.crestFx.maxLife;
  }

  _buildArena(themeKey = 'grass', terChar = '.') {
    if (this.stageGroup) this.scene.remove(this.stageGroup);
    this.flames = [];
    const key = ARENA_THEMES[themeKey] ? themeKey : 'grass';
    const th = ARENA_THEMES[key];

    if (this.envHandle) this.envHandle.dispose();
    this.envHandle = setupAnimeSkybox(this.R, this.scene, th.sky, {
      envIntensity: 0.7,
      skyRadius: 155,
    });
    if (this.envHandle && this.envHandle.skyDome) {
      this.envHandle.skyDome.rotation.y = Math.PI * 0.42;
    }

    this.scene.fog = new THREE.FogExp2(th.fog, th.fogD ?? 0.0085);
    this.sun.color.setHex(th.sun);

    const g = new THREE.Group();
    this.stageGroup = g;
    this.scene.add(g);

    const ramp = getAnimeToonRamp();
    const isStoneFloor = terChar === 'B' || terChar === 'S' || terChar === 'G' || terChar === 'T' || key === 'castle' || key === 'ford';
    const pbrFloor = getPBRSet(isStoneFloor ? (key === 'castle' ? 'castle' : 'stone') : th.ground, 256);
    const floorMap = pbrFloor.map.clone();
    floorMap.repeat.set(16, 16);
    floorMap.needsUpdate = true;

    // Undulating organic natural meadow/road terrain (flat center dueling ground, gently rolling outer hills!)
    const floorGeo = new THREE.PlaneGeometry(88, 88, 44, 44);
    floorGeo.rotateX(-Math.PI / 2);
    const fPos = floorGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const fx = fPos.getX(i);
      const fz = fPos.getZ(i);
      const dist = Math.hypot(fx, fz);
      if (dist > 6.8) {
        const edge = Math.min(1, (dist - 6.8) / 14);
        const roll =
          (Math.sin(fx * 0.14) * Math.cos(fz * 0.13) * 1.45 +
            Math.sin(fx * 0.27 + fz * 0.21) * 0.6 +
            0.75) *
          edge *
          edge;
        fPos.setY(i, Math.max(-0.25, roll));
      }
    }
    floorGeo.computeVertexNormals();

    const floor = new THREE.Mesh(
      floorGeo,
      new THREE.MeshToonMaterial({
        map: floorMap,
        color: th.groundTint,
        gradientMap: ramp,
        emissive: new THREE.Color(th.groundTint),
        emissiveMap: floorMap,
        emissiveIntensity: 0.15,
      })
    );
    floor.receiveShadow = true;
    g.add(floor);

    // Subtle dusty battle clearing circle underfoot
    const duelPad = new THREE.Mesh(
      new THREE.CircleGeometry(4.8, 36),
      new THREE.MeshBasicMaterial({
        color: isStoneFloor ? 0xe8dcc2 : 0xc4b084,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      })
    );
    duelPad.rotation.x = -Math.PI / 2;
    duelPad.position.y = 0.012;
    g.add(duelPad);

    // Scenic distant medieval battlefield landmarks (ZERO ugly brick blocks! Real Meshy sculpted castle/towers/pines!)
    const mountScenic = (propId, h, pos, rotY = 0) => {
      if (!hasAnimePropGlb(propId)) return;
      loadAnimePropGlb(propId, h, { outlineFactor: 0.0009 }).then((m) => {
        if (m && this.stageGroup === g) {
          m.position.set(pos[0], pos[1], pos[2]);
          m.rotation.y = rotY;
          g.add(m);
        }
      });
    };

    // Scenic perimeter architecture & pine groves visible across ALL 3 action-movie angles (never obstructing center!)
    mountScenic('prop_castle_keep', 8.2, [-8.5, 0.2, -16.5], 0.32);
    mountScenic('prop_watchtower', 6.4, [10.8, 0.1, -13.5], -0.45);
    mountScenic('prop_watchtower', 5.8, [-13.5, 0.15, 11.2], 2.4);
    if (key === 'ford') {
      mountScenic('prop_stone_bridge', 3.4, [1.5, -0.05, -13.2], 0.08);
    }

    if (key !== 'desert') {
      const pineSpots = [
        [-12.5, 0.2, -9.8, 5.2],
        [-5.2, 0.25, -13.8, 4.8],
        [6.8, 0.2, -12.4, 5.6],
        [13.4, 0.25, -7.8, 4.9],
        [-14.2, 0.2, 4.2, 5.1],
        [14.0, 0.2, 5.6, 5.3],
      ];
      for (const [px, py, pz, ph] of pineSpots) {
        mountScenic('prop_pine_tree', ph, [px, py, pz], px * 0.7);
      }
    }

    // Subtle low wildflowers & grass blades around the clearing rim for foreground parallax
    if (key === 'grass' || key === 'ford') {
      const bladeMat = new THREE.MeshToonMaterial({ color: 0x5c8a3d, gradientMap: ramp, side: THREE.DoubleSide });
      const tuftSpots = [
        [-4.5, 2.4], [-2.1, 3.1], [0.2, 3.3], [2.4, 2.9], [4.6, 2.5],
        [-5.4, -3.8], [5.4, -3.9], [-1.8, -4.4], [2.2, -4.2],
      ];
      for (const [tx, tz] of tuftSpots) {
        for (let b = 0; b < 4; b++) {
          const h = 0.22 + (b % 2) * 0.12;
          const blade = new THREE.Mesh(new THREE.ConeGeometry(0.032, h, 3), bladeMat);
          blade.position.set(tx + (b - 1.5) * 0.08, h * 0.45, tz + (b % 2) * 0.06);
          blade.rotation.z = (b - 1.5) * 0.22;
          g.add(blade);
        }
      }
    }

    if (key === 'castle') {
      for (const bx of [-4.6, 4.6]) {
        const fl = createCelFlameVFX(0.68, true);
        fl.group.position.set(bx, 1.0, -5.2);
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

  _triggerFighterAnim(f, state, dur = 0.72) {
    f.anim = state;
    f.animT = 0;
    f.animDur = dur;
    playUnitGlbAnim(f.rig, state, { duration: dur });
  }

  async open(allyUnit, enemyUnit, themeKey = 'grass', terChar = '.') {
    this._init();
    this.skipped = false;
    this.fast = false;
    if (this.skipBtn) this.skipBtn.classList.remove('fast');
    if (this.dmgLayer) this.dmgLayer.innerHTML = '';
    if (this.crestFx) {
      this.crestFx.life = 0;
      this.crestFx.mesh.visible = false;
    }

    this._buildArena(themeKey, terChar);
    this._clearFighters();

    const spawnSide = async (slot, u) => {
      const wrap = new THREE.Group();
      const homeX = slot === 'L' ? -DUEL_SPACING : DUEL_SPACING;
      const homeFace = slot === 'L' ? Math.PI * 0.5 : -Math.PI * 0.5;
      wrap.position.set(homeX, 0, 0);
      wrap.rotation.y = homeFace;

      const rig = buildRealisticHumanoid3D(u, { dismounted: false });
      wrap.add(rig.root);
      this.scene.add(wrap);

      const sh = new THREE.Mesh(
        new THREE.CircleGeometry(0.54, 20),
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
      playUnitGlbAnim(rig, 'idle');
      return rec;
    };

    await Promise.all([spawnSide('L', allyUnit), spawnSide('R', enemyUnit)]);

    // Dramatic opening establishing low diagonal shot
    this._setCameraCut([-1.4, 1.32, 5.8], [0, 1.12, 0], [-0.4, 1.28, 5.4], [0, 1.12, 0], 4.0);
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
        dt = rawDt * 0.04;
      }
      this.t += dt;

      const damp = 1 - Math.exp(-this.camDamp * rawDt);
      this.camPos.lerp(this.targetCamPos, damp);
      this.camLook.lerp(this.targetCamLook, damp);

      let sx = 0;
      let sy = 0;
      if (this.shakeT > 0) {
        this.shakeT = Math.max(0, this.shakeT - rawDt);
        const s = this.shakeAmp * (this.shakeT / 0.28);
        sx = (Math.random() - 0.5) * s;
        sy = (Math.random() - 0.5) * s;
      }

      const driftX = Math.sin(this.t * 0.7) * this.camDriftAmp;
      const driftY = Math.cos(this.t * 0.55) * (this.camDriftAmp * 0.35);
      this.cam.position.set(this.camPos.x + driftX + sx, this.camPos.y + driftY + sy, this.camPos.z);
      this.cam.lookAt(this.camLook);

      // Update glowing golden Heraldic Crest Sigil billboard!
      if (this.crestFx && this.crestFx.life > 0) {
        this.crestFx.life = Math.max(0, this.crestFx.life - rawDt);
        const p = 1 - this.crestFx.life / this.crestFx.maxLife;
        const fadeIn = Math.min(1, p / 0.16);
        const fadeOut = p > 0.68 ? Math.max(0, 1 - (p - 0.68) / 0.32) : 1;
        this.crestFx.mat.opacity = fadeIn * fadeOut * 0.96;
        const sc = 0.65 + fadeIn * 0.48 + p * 0.14;
        this.crestFx.mesh.scale.setScalar(sc);
        this.crestFx.mesh.position.set(
          this.crestFx.basePos.x,
          this.crestFx.basePos.y + Math.sin(this.t * 4) * 0.04,
          this.crestFx.basePos.z
        );
        this.crestFx.mesh.lookAt(this.cam.position);
        if (this.crestFx.life <= 0) this.crestFx.mesh.visible = false;
      }

      for (const f of this.flames) f.update(this.t, dt);
      this.vfx.updateVFX(dt);

      for (const s of ['L', 'R']) {
        const f = this.fighters[s];
        if (!f) continue;
        f.wrap.position.set(f.x, f.y, f.z);
        if (f.anim !== 'idle' && f.anim !== 'move') {
          f.animT += dt;
          if (f.animDur > 0 && f.animT >= f.animDur && f.anim !== 'die') {
            this._triggerFighterAnim(f, 'idle');
          }
        }
        if (f.flashT > 0) f.flashT = Math.max(0, f.flashT - rawDt);

        if (f.rig.mixer) {
          f.rig.mixer.update(dt);
          // Re-apply right-hand 5-finger grip lock after Mo-Cap bone evaluation
          updateGlbBonePose(f.rig, f.anim, this.t, f.animT, f.animDur, s === 'L' ? 0 : 1.7, false, true);
        } else if (f.rig.glbRoot) {
          updateGlbBonePose(f.rig, f.anim, this.t, f.animT, f.animDur, s === 'L' ? 0 : 1.7, false);
        } else {
          updateProceduralRigPose(f.rig, f.anim, this.t, f.animT, f.animDur, s === 'L' ? 0 : 1.7, false);
        }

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

  spawnDamageNumeral(worldX, worldY, text, kind = 'normal', worldZ = 0) {
    if (!this.dmgLayer || !this.cam) return;
    const v = new THREE.Vector3(worldX, worldY, worldZ).project(this.cam);
    const px = ((v.x + 1) / 2) * 100;
    const py = ((1 - v.y) / 2) * 100;
    const el = document.createElement('div');
    el.className = `duel-dmg ${kind}`;
    el.textContent = String(text);
    el.style.left = `${Math.max(16, Math.min(84, px))}%`;
    el.style.top = `${Math.max(16, Math.min(68, py))}%`;
    this.dmgLayer.appendChild(el);
    setTimeout(() => el.remove(), 1250);
  }

  spawnHealNumeral(unitId, amount) {
    const f = this.fighters.L && this.fighters.L.id === unitId ? this.fighters.L : this.fighters.R;
    if (!f || !amount) return;
    this.spawnDamageNumeral(f.x, 1.75, `${amount}`, 'heal', f.z);
  }

  /* Execute 3-Act Action-Movie Strike Sequence inside the Open 3D Duel Arena! */
  async playStrike({ attackerId, weapon, hit, crit, sigName, dmg, hexCol, showCrest = false, onImpact }) {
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

    // === SHOT 1: HEROIC LOW-ANGLE 3/4 INTRO CLOSE-UP ON ATTACKER (matches FE3H Ref 2!) ===
    this._setCameraCut(
      [atk.homeX + dir * 2.05, 1.06, 2.25],
      [atk.homeX + dir * 0.12, 1.24, 0],
      [atk.homeX + dir * 1.82, 1.12, 2.02],
      [atk.homeX + dir * 0.1, 1.28, 0],
      4.2
    );
    if (showCrest || crit || sigName) {
      this._spawnCrestSigil(atk.homeX - dir * 0.65, 1.52, -0.35);
      beep(880, 0.14, 'sine', 0.04, 240);
    }
    await this._wait(440);

    // === SHOT 2: DYNAMIC LOW-ANGLE 35° DEEP-PERSPECTIVE DIAGONAL STRIKE (matches FE3H Ref 3!) ===
    const strikeX = isRanged ? atk.homeX : def.homeX - dir * 1.42;
    const midX = (strikeX + def.homeX) * 0.5;
    // Place camera low & diagonal behind-beside the defender looking across at the charging attacker!
    this._setCameraCut(
      [def.homeX + dir * 2.35, 1.02, 3.25],
      [midX - dir * 0.2, 1.12, -0.1],
      [def.homeX + dir * 1.75, 1.1, 2.85],
      [midX, 1.15, -0.15],
      5.5
    );

    if (!isRanged) {
      // Sprint-in across the diagonal clearing using real Mo-Cap RunFast!
      this._triggerFighterAnim(atk, 'move', 0.5);
      beep(340, 0.05, 'triangle', 0.03);
      await this._tween(340, (k) => {
        const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        atk.x = atk.homeX + (strikeX - atk.homeX) * ease;
        atk.y = Math.abs(Math.sin(k * Math.PI * 2.5)) * 0.06;
      });
      atk.y = 0;

      // Full-body Mo-Cap weapon slash / thrust / axe chop + sweeping 3D crescent ribbon + blazing Crest Sigil!
      const atkState = crit || sigName ? 'attack_crit' : 'attack';
      this._triggerFighterAnim(atk, atkState, 0.85);
      if (showCrest || crit || sigName) {
        this._spawnCrestSigil(atk.x - dir * 0.62, 1.48, -0.42);
      }
      await this._wait(260);

      if (!this.skipped) {
        const slashMid = (atk.x + def.x) * 0.5;
        if (weapon.t === 'lance') {
          this.vfx.spawnLanceSpiral3D(atk.x, 0, def.x, 0, hexCol);
        } else {
          this.vfx.spawnSlash3D(slashMid + dir * 0.2, 0, hexCol, crit ? 1.95 : 1.55, dir > 0 ? 0.35 : Math.PI - 0.35);
          this.vfx.spawnSlash3D(slashMid + dir * 0.2, 0, 0xffffff, crit ? 1.65 : 1.28, dir > 0 ? -0.25 : Math.PI + 0.25);
        }
      }
    } else {
      // Ranged / Magic cast from oblique low angle -> sweep diagonally to target!
      this._triggerFighterAnim(atk, isMagic ? 'cast' : 'attack', 0.85);
      await this._wait(300);
      this.targetCamPos.set(def.homeX + dir * 1.9, 1.16, 3.1);
      this.targetCamLook.set(def.homeX, 1.12, 0);
      if (!this.skipped) {
        if (isMagic && (weapon.n === '雷霆' || weapon.t === 'light')) {
          this.vfx.spawnPillar3D(def.x, 0, weapon.n === '雷霆' ? 0xfff08a : 0xffe896, 0.55);
          beep(1200, 0.14, 'square', 0.035, -700);
          await this._wait(220);
        } else {
          const kind = isBow ? 'arrow' : isMagic ? 'fire' : 'spin';
          this.vfx.spawnProjectile3D(atk.x, 0, def.x, 0, kind, 0.32);
          beep(isBow ? 920 : 520, 0.15, 'triangle', 0.035, -450);
          await this._wait(300);
        }
      }
    }

    // === IMPACT MOMENT: 80ms Hit-Stop + Spark Burst + Huge Floating Damage Numeral + Mo-Cap Hit_Reaction! ===
    if (onImpact) onImpact();

    if (!hit) {
      sfx.miss();
      this._triggerFighterAnim(def, 'dodge', 0.45);
      this.spawnDamageNumeral(def.x, 1.62, 'MISS', 'miss');
      await this._tween(340, (k) => {
        def.z = Math.sin(k * Math.PI) * -0.58;
        def.x = def.homeX + dir * Math.sin(k * Math.PI) * 0.35;
      });
      def.z = 0;
      def.x = def.homeX;
    } else {
      if (!dmg) {
        beep(1550, 0.09, 'square', 0.035, -200);
        this._triggerFighterAnim(def, 'guard', 0.45);
        this.spawnDamageNumeral(def.x, 1.62, '0', 'zero');
      } else {
        crit ? sfx.crit() : sfx.hit();
        this._triggerFighterAnim(def, 'hit', 0.56);
        def.flashT = 0.18;
        this.hitStop = crit ? 0.11 : 0.08;
        this.shakeT = 0.28;
        this.shakeAmp = crit ? 0.24 : dmg >= 10 ? 0.14 : 0.09;
        this.vfx.spawnImpactBurst3D(def.x - dir * 0.2, 0, crit ? 0xffd34a : hexCol, crit ? 34 : 22, crit || weapon.t === 'axe');
        const label = crit ? `${dmg}!` : String(dmg);
        this.spawnDamageNumeral(def.x, 1.56, label, crit ? 'crit' : sigName ? 'sig' : 'normal');
      }
      await this._tween(300, (k) => {
        const e = Math.sin(k * Math.PI);
        def.x = def.homeX + dir * (crit ? 0.55 : dmg ? 0.34 : 0.14) * e;
      });
      def.x = def.homeX;
    }

    // Agile leap back to home stance
    if (!isRanged) {
      await this._wait(150);
      const startX = atk.x;
      await this._tween(300, (k) => {
        const ease = 1 - Math.pow(1 - k, 2);
        atk.x = startX + (atk.homeX - startX) * ease;
        atk.y = Math.sin(k * Math.PI) * 0.38;
      });
      atk.x = atk.homeX;
      atk.y = 0;
    } else {
      await this._wait(200);
    }
    this._triggerFighterAnim(atk, 'idle');
  }

  async playDeath(unitId) {
    const f = this.fighters.L && this.fighters.L.id === unitId ? this.fighters.L : this.fighters.R;
    if (!f || this.skipped) return;
    this._triggerFighterAnim(f, 'die', 0.9);
    await this._tween(560, (k) => {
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
