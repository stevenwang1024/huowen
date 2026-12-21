import * as THREE from 'three';
import {
  resolveActorDescriptor,
  buildRealisticHumanoid3D,
  updateProceduralRigPose,
  updateGlbBonePose,
  tryUpgradeRigWithGlb,
} from './character3d.js';

/* Cutscene3DStage — Fire Emblem: Three Houses Cinematic 2D Nano Painted Backdrop + Transparent 3D Foreground Actors
 * - ZERO procedural fake 3D trees, brick walls, bridges, flags, or braziers!
 * - Renders unarmed 3D cel-shaded characters onto an alpha-transparent WebGL canvas directly over
 *   high-resolution Nano Banana 16:9 anime scenic backgrounds (`assets/img/cutscene/bg_*.webp`).
 * - Matches scene ambient/sun/rim lighting tint + subtle atmospheric particles (dusk gold dust,
 *   sunlit woodland pollen, campfire embers, drifting snow, crimson eclipse ash) + soft ground contact shadows.
 */

export const BG_TO_CUTSCENE = {
  ford: 'ford',
  dawn: 'ford',
  desert: 'ford',
  camp: 'camp',
  night: 'camp',
  snow: 'snow',
  castle: 'castle',
  forest: 'forest',
  village: 'forest',
};

const STAGE_LIGHTING = {
  ford: {
    hemiSky: 0xffe4cc,
    hemiG: 0x8a6d6a,
    hemiI: 1.32,
    sun: 0xffc88e,
    sunI: 1.82,
    sunPos: [4.2, 6.2, 5.5],
    fill: 0xffe8d6,
    fillI: 0.72,
    rim: 0xffa86a,
    rimI: 1.28,
    fxKind: 'gold',
  },
  forest: {
    hemiSky: 0xeefff2,
    hemiG: 0x6f9470,
    hemiI: 1.36,
    sun: 0xfff5d8,
    sunI: 1.78,
    sunPos: [3.8, 8.2, 6.0],
    fill: 0xe6f8ee,
    fillI: 0.76,
    rim: 0xc8f4da,
    rimI: 1.05,
    fxKind: 'pollen',
  },
  camp: {
    hemiSky: 0x8094c8,
    hemiG: 0x563c32,
    hemiI: 1.15,
    sun: 0xffa85a,
    sunI: 1.65,
    sunPos: [-1.8, 3.2, 4.8],
    fill: 0x9ab4f0,
    fillI: 0.68,
    rim: 0xff9442,
    rimI: 1.35,
    fxKind: 'ember',
  },
  snow: {
    hemiSky: 0xeaf6ff,
    hemiG: 0x8ea8c8,
    hemiI: 1.38,
    sun: 0xf4fbff,
    sunI: 1.72,
    sunPos: [4.5, 8.4, 6.0],
    fill: 0xd8ecff,
    fillI: 0.78,
    rim: 0xaad8ff,
    rimI: 1.18,
    fxKind: 'snow',
  },
  castle: {
    hemiSky: 0xdcb4c8,
    hemiG: 0x5c3648,
    hemiI: 1.22,
    sun: 0xffb28c,
    sunI: 1.68,
    sunPos: [3.6, 6.8, 5.8],
    fill: 0xc8a4d4,
    fillI: 0.65,
    rim: 0xff705c,
    rimI: 1.38,
    fxKind: 'ash',
  },
};

export function resolveCutsceneBgKey(rawKey) {
  return BG_TO_CUTSCENE[rawKey] || (STAGE_LIGHTING[rawKey] ? rawKey : 'forest');
}

export class Cutscene3DStage {
  constructor(container) {
    this.container = container;
    this.active = false;
    this.raf = null;
    this.stageKey = 'forest';
    this.actors = { L: null, R: null };
    this.activeSlot = null;
    this.dramaPulse = 0;
    this.camPos = new THREE.Vector3(0, 1.38, 5.15);
    this.camLook = new THREE.Vector3(0, 1.08, 0);
    this.targetCamPos = new THREE.Vector3(0, 1.38, 5.15);
    this.targetCamLook = new THREE.Vector3(0, 1.08, 0);
    this.clock = new THREE.Clock();
    this.t = 0;
    this.particles = [];
    this._initRenderer();
  }

  _initRenderer() {
    this.container.innerHTML = '';

    // 1. Subtle 2D atmospheric particle layer behind the 3D characters
    const fxCanvas = document.createElement('canvas');
    fxCanvas.className = 'vn-fx-canvas';
    fxCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;';
    this.container.appendChild(fxCanvas);
    this.fxCanvas = fxCanvas;
    this.fxCtx = fxCanvas.getContext('2d');

    // 2. Alpha-transparent WebGLRenderer for crisp foreground 3D character compositing over Nano 2D backgrounds!
    const R = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    R.setClearColor(0x000000, 0);
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.NeutralToneMapping;
    R.toneMappingExposure = 1.04;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;

    const el = R.domElement;
    el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;z-index:1;pointer-events:none;';
    this.container.appendChild(el);

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 60);

    // Scene-harmonized anime character studio lighting
    const hemi = new THREE.HemisphereLight(0xfff8f2, 0x8ea0b8, 1.32);
    const sun = new THREE.DirectionalLight(0xfff4e2, 1.78);
    sun.position.set(4.2, 7.6, 5.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -1.5, near: 1, far: 22 });
    const frontFill = new THREE.DirectionalLight(0xf4f6ff, 0.72);
    frontFill.position.set(-2.5, 2.2, 5.5);
    const rim = new THREE.DirectionalLight(0xc2e4ff, 1.15);
    rim.position.set(-3.2, 4.0, -5.2);
    scene.add(hemi, sun, frontFill, rim);

    // Transparent shadow-catching floor plane so foreground 3D characters cast soft grounded shadows onto the 2D backdrop!
    const shadowFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 10),
      new THREE.ShadowMaterial({ opacity: 0.3 })
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = 0;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    this.R = R;
    this.scene = scene;
    this.cam = cam;
    this.hemi = hemi;
    this.sun = sun;
    this.frontFill = frontFill;
    this.rim = rim;

    this._seedParticles();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.container);
    this.resize();
    this.setStage('forest');
  }

  _seedParticles() {
    this.particles = [];
    for (let i = 0; i < 42; i++) {
      this.particles.push({
        x: Math.random(),
        y: Math.random(),
        r: 1.1 + Math.random() * 2.6,
        vx: (Math.random() - 0.5) * 0.015,
        vy: 0.012 + Math.random() * 0.025,
        phase: Math.random() * Math.PI * 2,
        a: 0.25 + Math.random() * 0.55,
      });
    }
  }

  _drawParticles(dt) {
    const ctx = this.fxCtx;
    const cv = this.fxCanvas;
    if (!ctx || !cv || !cv.width || !cv.height) return;
    const w = cv.width;
    const h = cv.height;
    ctx.clearRect(0, 0, w, h);

    const th = STAGE_LIGHTING[this.stageKey] || STAGE_LIGHTING.forest;
    const kind = th.fxKind;

    for (const p of this.particles) {
      if (kind === 'snow') {
        p.y += p.vy * dt * 1.65;
        p.x += (Math.sin(this.t * 1.1 + p.phase) * 0.018 + 0.008) * dt;
        if (p.y > 1.03) {
          p.y = -0.03;
          p.x = Math.random();
        }
        if (p.x > 1.03) p.x = -0.03;
      } else {
        // Gentle rising embers / dusk gold motes / sunlit pollen
        p.y -= p.vy * dt * (kind === 'ember' ? 1.55 : 0.72);
        p.x += Math.sin(this.t * 0.9 + p.phase) * 0.014 * dt + p.vx * dt;
        if (p.y < -0.04) {
          p.y = 1.04;
          p.x = Math.random();
        }
      }
      const px = p.x * w;
      const py = p.y * h;
      const flicker = 0.65 + 0.35 * Math.sin(this.t * 2.8 + p.phase);
      const alpha = p.a * flicker;
      const rad = p.r * (w / 1280);

      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      if (kind === 'snow') {
        ctx.fillStyle = `rgba(244, 250, 255, ${alpha * 0.8})`;
      } else if (kind === 'ember') {
        ctx.fillStyle = `rgba(255, 168, 72, ${alpha * 0.9})`;
      } else if (kind === 'ash') {
        ctx.fillStyle = `rgba(255, 118, 92, ${alpha * 0.75})`;
      } else if (kind === 'pollen') {
        ctx.fillStyle = `rgba(232, 255, 198, ${alpha * 0.7})`;
      } else {
        ctx.fillStyle = `rgba(255, 224, 152, ${alpha * 0.78})`;
      }
      ctx.fill();
    }
  }

  resize() {
    if (!this.R || !this.container) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.R.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    if (this.fxCanvas) {
      this.fxCanvas.width = w;
      this.fxCanvas.height = h;
    }
  }

  setStage(rawBgKey) {
    const key = resolveCutsceneBgKey(rawBgKey);
    this.stageKey = key;
    const th = STAGE_LIGHTING[key] || STAGE_LIGHTING.forest;
    this.hemi.color.setHex(th.hemiSky);
    this.hemi.groundColor.setHex(th.hemiG);
    this.hemi.intensity = th.hemiI;
    this.sun.color.setHex(th.sun);
    this.sun.intensity = th.sunI;
    this.sun.position.set(th.sunPos[0], th.sunPos[1], th.sunPos[2]);
    this.frontFill.color.setHex(th.fill);
    this.frontFill.intensity = th.fillI;
    this.rim.color.setHex(th.rim);
    this.rim.intensity = th.rimI;
    return key;
  }

  clearActors() {
    for (const s of ['L', 'R']) {
      if (this.actors[s]) {
        this.actors[s].cancelled = true;
        this.scene.remove(this.actors[s].wrap);
        this.actors[s] = null;
      }
    }
    this.activeSlot = null;
  }

  setSpeaker(slot, name, expr = 'normal', isNarrator = false) {
    if (isNarrator || !name) {
      this.activeSlot = null;
      this.targetCamPos.set(0, 1.38, 5.15);
      this.targetCamLook.set(0, 1.08, 0.0);
      return;
    }

    const existing = this.actors[slot];
    if (!existing || existing.name !== name) {
      if (existing) {
        existing.cancelled = true;
        this.scene.remove(existing.wrap);
      }
      const desc = resolveActorDescriptor(name);
      const wrap = new THREE.Group();
      // Spacious Fire Emblem: Three Houses dialogue spacing (~3.04 units apart, natural conversational turn)
      const baseX = slot === 'L' ? -1.52 : 1.52;
      const baseZ = 0.0;
      wrap.position.set(baseX, 0, baseZ);
      wrap.rotation.y = slot === 'L' ? Math.PI * 0.22 : -Math.PI * 0.22;

      // Always UNARMED (`hideWeapon: true`) during story dialogue — relaxed open hands & natural conversation!
      const rig = buildRealisticHumanoid3D(desc, { dismounted: true, hideWeapon: true });
      wrap.add(rig.root);

      // Soft radial foot contact shadow disc to anchor the 3D hero smoothly onto the 2D painted road/floor
      const sh = new THREE.Mesh(
        new THREE.CircleGeometry(0.46, 24),
        new THREE.MeshBasicMaterial({ color: 0x0a0812, transparent: true, opacity: 0.28, depthWrite: false })
      );
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.01;
      wrap.add(sh);

      this.scene.add(wrap);

      const rec = {
        name,
        slot,
        wrap,
        rig,
        baseX,
        baseZ,
        emotion: expr,
        animT: 0,
        cancelled: false,
      };
      this.actors[slot] = rec;

      tryUpgradeRigWithGlb(rig, desc, wrap, {
        hideWeapon: true,
        isCancelled: () => rec.cancelled || this.actors[slot] !== rec,
      });
    }

    this.activeSlot = slot;
    const act = this.actors[slot];
    if (act) {
      act.emotion = expr;
      act.animT = 0;
    }

    // Calm, dignified steady medium-wide master framing showcasing both unarmed heroes & Nano 2D scenic backdrop!
    const hasBoth = !!(this.actors.L && this.actors.R);
    if (!hasBoth) {
      const sx = slot === 'L' ? -0.88 : 0.88;
      this.targetCamPos.set(sx * 0.42, 1.38, 4.95);
      this.targetCamLook.set(sx * 0.62, 1.08, 0.0);
    } else {
      const biasX = slot === 'L' ? -0.18 : 0.18;
      this.targetCamPos.set(biasX, 1.38, 5.15);
      this.targetCamLook.set(biasX * 0.6, 1.08, 0.0);
    }
  }

  triggerDramaPulse() {
    this.dramaPulse = 1.0;
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.clock.getDelta();
    this.resize();
    const tick = () => {
      if (!this.active) return;
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, this.clock.getDelta() || 0.016);
      this.t += dt;

      if (this.dramaPulse > 0) this.dramaPulse = Math.max(0, this.dramaPulse - dt * 0.85);
      const dramaPush = Math.sin(this.dramaPulse * Math.PI) * 0.42;

      this.camPos.lerp(this.targetCamPos, Math.min(1, dt * 2.4));
      this.camLook.lerp(this.targetCamLook, Math.min(1, dt * 2.8));
      this.cam.position.set(
        this.camPos.x + Math.sin(this.t * 0.42) * 0.025,
        this.camPos.y + Math.cos(this.t * 0.35) * 0.012,
        this.camPos.z - dramaPush
      );
      this.cam.lookAt(this.camLook);

      for (const s of ['L', 'R']) {
        const a = this.actors[s];
        if (!a) continue;
        a.animT += dt;
        const isSpeaking = this.activeSlot === s;
        const pose = isSpeaking ? (a.emotion === 'normal' ? 'talk' : a.emotion) : 'idle';
        const stepOffset =
          isSpeaking && a.emotion === 'angry'
            ? (s === 'L' ? 0.12 : -0.12)
            : isSpeaking && (a.emotion === 'surprised' || a.emotion === 'hurt')
              ? (s === 'L' ? -0.12 : 0.12)
              : 0;
        a.wrap.position.x += (a.baseX + stepOffset - a.wrap.position.x) * Math.min(1, dt * 6);

        if (a.rig.mixer) {
          a.rig.mixer.update(dt);
        } else if (a.rig.glbRoot) {
          updateGlbBonePose(a.rig, pose, this.t, a.animT, 0.8, s === 'L' ? 0 : 2.1, false);
        } else {
          updateProceduralRigPose(a.rig, pose, this.t, a.animT, 0.8, s === 'L' ? 0 : 2.1, false);
        }
      }

      this._drawParticles(dt);
      this.R.clear();
      this.R.render(this.scene, this.cam);
    };
    tick();
  }

  stop() {
    this.active = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  dispose() {
    this.stop();
    if (this.ro) this.ro.disconnect();
    if (this.R) this.R.dispose();
  }
}
