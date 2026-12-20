import * as THREE from 'three';
import { createSafeBloomComposer } from './postSafe.js';
import { getPBRSet } from './pbrTextures.js';
import {
  setupAnimeSkybox,
  loadAnimePropGlb,
  createCelFlameVFX,
  createWavingBannerMesh,
  createTwilightRiverShader,
  getAnimeToonRamp,
} from './animeFx.js';
import {
  resolveActorDescriptor,
  buildRealisticHumanoid3D,
  updateProceduralRigPose,
  updateGlbBonePose,
  tryUpgradeRigWithGlb,
} from './character3d.js';

/* Cutscene3DStage — Plan A Pure Japanese Anime Live 3D Interactive Cutscene Engine
 * Zero blocky primitives: uses 4 high-res equirectangular anime skyboxes, Meshy 3D anime GLB props
 * (stone bridge, watchtower, castle keep, alpine pine trees, gothic braziers), custom GLSL cel-shaded
 * swaying flames + embers, and wind-waving heraldic banner shaders.
 */

const BG_TO_STAGE = {
  ford: 'ford',
  dawn: 'ford',
  camp: 'camp',
  night: 'camp',
  snow: 'snow',
  castle: 'castle',
  forest: 'forest',
  village: 'forest',
  desert: 'ford',
};

const STAGE_THEME = {
  ford: { env: 'ford', fog: 0xdba088, fogD: 0.011, sun: 0xffd2a4, sunI: 1.85, hemiSky: 0xffe8da, hemiG: 0x8e7ea0, rim: 0xffb482 },
  camp: { env: 'camp', fog: 0x262844, fogD: 0.016, sun: 0xc2d4ff, sunI: 1.05, hemiSky: 0x7688b8, hemiG: 0x484058, rim: 0xffa65c },
  snow: { env: 'snow', fog: 0xcce0f4, fogD: 0.012, sun: 0xf4faff, sunI: 1.75, hemiSky: 0xedf6ff, hemiG: 0x9ab2cc, rim: 0xbce2ff },
  castle: { env: 'castle', fog: 0x3b2640, fogD: 0.014, sun: 0xffcfa4, sunI: 1.65, hemiSky: 0xd2b0d8, hemiG: 0x6c4c6a, rim: 0xff9466 },
  forest: { env: 'forest', fog: 0xb8dcf0, fogD: 0.01, sun: 0xfff5dc, sunI: 1.85, hemiSky: 0xeaf8ff, hemiG: 0x7aa478, rim: 0xd0f0ff },
};

export class Cutscene3DStage {
  constructor(container) {
    this.container = container;
    this.active = false;
    this.raf = null;
    this.stageKey = 'forest';
    this.stageGen = 0;
    this.actors = { L: null, R: null };
    this.activeSlot = null;
    this.shotMode = 'two_shot';
    this.shotIndex = 0;
    this.camPos = new THREE.Vector3(0, 1.38, 3.35);
    this.camLook = new THREE.Vector3(0, 1.18, 0);
    this.targetCamPos = new THREE.Vector3(0, 1.38, 3.35);
    this.targetCamLook = new THREE.Vector3(0, 1.18, 0);
    this.clock = new THREE.Clock();
    this.t = 0;
    this.envHandle = null;
    this.stageGroup = null;
    this.dynamicUpdaters = [];
    this.propsPending = 0;
    this._initRenderer();
  }

  _initRenderer() {
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.NeutralToneMapping;
    R.toneMappingExposure = 1.06;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;

    const el = R.domElement;
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(el);

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 180);

    // Luminous Plan A Anime Studio Cutscene Lighting
    const hemi = new THREE.HemisphereLight(0xfff8f2, 0x9ca6c8, 1.28);
    const sun = new THREE.DirectionalLight(0xfff4e2, 1.8);
    sun.position.set(4.5, 8.5, 6.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    const frontFill = new THREE.DirectionalLight(0xf4f6ff, 0.72);
    frontFill.position.set(-2.5, 2.2, 5.5);
    const rim = new THREE.DirectionalLight(0xc2e4ff, 1.15);
    rim.position.set(-3.5, 4.2, -5.5);
    scene.add(hemi, sun, frontFill, rim);

    const { composer, bloom } = createSafeBloomComposer(R, scene, cam, {
      width: 800,
      height: 450,
      strength: 0.16,
      radius: 0.42,
      threshold: 1.08,
    });

    this.R = R;
    this.scene = scene;
    this.cam = cam;
    this.hemi = hemi;
    this.sun = sun;
    this.rim = rim;
    this.composer = composer;
    this.bloom = bloom;

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.container);
    this.resize();
    this.setStage('forest');
  }

  resize() {
    if (!this.R || !this.container) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.R.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  _placeGlbProp(parent, gen, propId, targetHeight, pos, rotY = 0, scaleMul = 1.0) {
    this.propsPending++;
    loadAnimePropGlb(propId, targetHeight * scaleMul).then((mesh) => {
      this.propsPending = Math.max(0, this.propsPending - 1);
      if (!mesh || gen !== this.stageGen || !parent.parent) return;
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.rotation.y = rotY;
      parent.add(mesh);
    });
  }

  _placeBrazierWithFlame(parent, gen, pos, height = 1.25, withLight = true) {
    this._placeGlbProp(parent, gen, 'prop_brazier', height, pos, pos[0] * 0.5);
    const flame = createCelFlameVFX(height * 0.72, withLight);
    flame.group.position.set(pos[0], pos[1] + height * 0.84, pos[2]);
    parent.add(flame.group);
    this.dynamicUpdaters.push((t, dt) => flame.update(t, dt));
  }

  _placeWavingBanner(parent, pos, primaryHex = '#2a569c', trimHex = '#f2cc6c') {
    const poleMat = new THREE.MeshToonMaterial({ color: 0x6b4b30, gradientMap: getAnimeToonRamp() });
    const goldMat = new THREE.MeshToonMaterial({ color: 0xebc25a, gradientMap: getAnimeToonRamp() });
    const grp = new THREE.Group();
    grp.position.set(pos[0], pos[1], pos[2]);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 3.6, 8), poleMat);
    pole.position.y = 1.8;
    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.92, 6), goldMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0, 3.42, 0.06);
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), goldMat);
    finial.position.y = 3.68;
    grp.add(pole, cross, finial);

    const banner = createWavingBannerMesh(0.76, 1.72, primaryHex, trimHex);
    banner.mesh.position.set(0, 3.4, 0.08);
    grp.add(banner.mesh);
    parent.add(grp);
    this.dynamicUpdaters.push((t) => banner.update(t));
  }

  setStage(rawBgKey) {
    const key = BG_TO_STAGE[rawBgKey] || (STAGE_THEME[rawBgKey] ? rawBgKey : 'forest');
    this.stageKey = key;
    const gen = ++this.stageGen;
    this.propsPending = 0;
    const th = STAGE_THEME[key] || STAGE_THEME.forest;

    if (this.stageGroup) {
      this.scene.remove(this.stageGroup);
    }
    this.dynamicUpdaters = [];

    if (this.envHandle) this.envHandle.dispose();
    this.envHandle = setupAnimeSkybox(this.R, this.scene, th.env, {
      envIntensity: 0.65,
      skyRadius: 95,
    });
    // Rotate skybox dome so equirectangular seam faces cleanly behind camera!
    if (this.envHandle && this.envHandle.skyDome) {
      this.envHandle.skyDome.rotation.y = Math.PI * 0.5;
    }

    this.scene.fog = new THREE.FogExp2(th.fog, th.fogD);
    this.hemi.color.setHex(th.hemiSky);
    this.hemi.groundColor.setHex(th.hemiG);
    this.sun.color.setHex(th.sun);
    this.sun.intensity = th.sunI;
    this.rim.color.setHex(th.rim);

    const g = new THREE.Group();
    this.stageGroup = g;
    this.scene.add(g);

    const makeToonGround = (kind, repeat = 10, tint = 0xffffff) => {
      const pbr = getPBRSet(kind, 256);
      const map = pbr.map.clone();
      map.repeat.set(repeat, repeat);
      map.needsUpdate = true;
      const mesh = new THREE.Mesh(
        new THREE.CircleGeometry(28, 40),
        new THREE.MeshToonMaterial({
          map,
          color: tint,
          gradientMap: getAnimeToonRamp(),
          emissive: new THREE.Color(tint),
          emissiveMap: map,
          emissiveIntensity: 0.14,
        })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.receiveShadow = true;
      return mesh;
    };

    if (key === 'ford') {
      // Sunset Tidalbreak Ford: Stone bridgehead quay + shimmering twilight river beyond the bridge arch!
      const pbrStone = getPBRSet('stone', 256);
      const stoneMap = pbrStone.map.clone();
      stoneMap.repeat.set(9, 4);
      stoneMap.needsUpdate = true;
      const quay = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 9.5),
        new THREE.MeshToonMaterial({
          map: stoneMap,
          color: 0xeee2ce,
          gradientMap: getAnimeToonRamp(),
          emissive: new THREE.Color(0xeee2ce),
          emissiveMap: stoneMap,
          emissiveIntensity: 0.14,
        })
      );
      quay.rotation.x = -Math.PI / 2;
      quay.position.set(0, 0, 1.9);
      quay.receiveShadow = true;
      g.add(quay);

      // Flowing shimmering GLSL cel-shaded twilight river stretching beyond the stone arch!
      const riverFx = createTwilightRiverShader(96, 62);
      riverFx.mesh.position.set(0, -0.06, -32.8);
      g.add(riverFx.mesh);
      this.dynamicUpdaters.push((t) => riverFx.update(t));

      // Layered misty distant alpine mountain silhouettes visible cleanly through the stone bridge arch
      const buildMistyRidge = (width, maxH, zPos, hexCol, opacity, seed) => {
        const segs = 36;
        const geo = new THREE.PlaneGeometry(width, maxH, segs, 2);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          if (y > 0) {
            const nx = x / (width * 0.5);
            const hFactor =
              0.38 +
              0.34 * Math.abs(Math.sin(nx * 4.5 + seed)) +
              0.22 * Math.cos(nx * 9.2 - seed * 1.3) +
              0.12 * Math.sin(nx * 15.0 + seed * 0.7);
            pos.setY(i, Math.max(0.25, hFactor * maxH));
          } else {
            pos.setY(i, -0.4);
          }
        }
        geo.computeVertexNormals();
        const mat = new THREE.MeshBasicMaterial({
          color: hexCol,
          transparent: true,
          opacity,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, -0.05, zPos);
        return mesh;
      };
      g.add(buildMistyRidge(68, 5.2, -34, 0x6c6588, 0.72, 0.9));
      g.add(buildMistyRidge(76, 7.6, -46, 0x9b7e96, 0.52, 2.4));

      // Real Meshy 3D Anime Props framing the cinematic confrontation
      this._placeGlbProp(g, gen, 'prop_stone_bridge', 3.4, [0.0, -0.05, -6.4], 0.08);
      this._placeGlbProp(g, gen, 'prop_watchtower', 6.8, [-5.6, -0.08, -7.8], 0.35);
      this._placeGlbProp(g, gen, 'prop_watchtower', 6.2, [5.8, -0.08, -8.2], -0.4);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 5.4, [-3.8, -0.05, -5.2], 0.8);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 5.8, [4.1, -0.05, -5.6], -1.1);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 4.6, [-7.2, -0.05, -4.4], 2.1);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 4.9, [7.0, -0.05, -4.6], 1.4);

      // Ornate wrought-iron braziers with custom GLSL swaying cel flames & rising embers!
      this._placeBrazierWithFlame(g, gen, [-2.15, 0, -2.25], 1.25, true);
      this._placeBrazierWithFlame(g, gen, [2.15, 0, -2.25], 1.25, true);

      // Wind-waving Frost-Crow & Tidalbreak banners (zero stiff boxes!)
      this._placeWavingBanner(g, [-3.15, 0, -3.1], '#275498', '#f2cc6c');
      this._placeWavingBanner(g, [3.15, 0, -3.1], '#9a262c', '#f2cc6c');
    } else if (key === 'camp') {
      // Nighttime Frost-Crow Camp with central GLSL cel campfire, watchtower & pine trees
      g.add(makeToonGround('grass', 12, 0x90a48a));
      this._placeBrazierWithFlame(g, gen, [0, 0, -2.1], 1.15, true);
      this._placeGlbProp(g, gen, 'prop_watchtower', 6.5, [-5.2, 0, -7.2], 0.45);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 5.6, [-3.6, 0, -4.6], 0.4);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 5.8, [3.8, 0, -4.8], -0.9);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 6.2, [0.8, 0, -7.8], 1.7);
      this._placeWavingBanner(g, [-2.6, 0, -2.9], '#275498', '#f2cc6c');
      this._placeWavingBanner(g, [2.6, 0, -2.9], '#275498', '#f2cc6c');
    } else if (key === 'snow') {
      // Frostspine Alpine Pass with snow skybox, castle keep, watchtowers, snow pines & braziers
      g.add(makeToonGround('snow', 12, 0xf2f7ff));
      this._placeGlbProp(g, gen, 'prop_castle_keep', 8.5, [0.4, -0.1, -11.5], 0.1);
      this._placeGlbProp(g, gen, 'prop_watchtower', 6.4, [-4.8, 0, -6.5], 0.35);
      this._placeGlbProp(g, gen, 'prop_watchtower', 6.4, [5.0, 0, -6.8], -0.35);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 5.4, [-3.2, 0, -4.4], 0.7);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 5.0, [3.6, 0, -4.6], -1.2);
      this._placeBrazierWithFlame(g, gen, [-2.2, 0, -2.2], 1.25, true);
      this._placeBrazierWithFlame(g, gen, [2.2, 0, -2.2], 1.25, true);
      this._placeWavingBanner(g, [-3.1, 0, -3.0], '#275498', '#e6f0ff');

      // Drifting anime snowflakes
      const sCount = 120;
      const sGeo = new THREE.BufferGeometry();
      const sPos = new Float32Array(sCount * 3);
      for (let i = 0; i < sCount; i++) {
        sPos[i * 3] = (Math.random() - 0.5) * 14;
        sPos[i * 3 + 1] = Math.random() * 6;
        sPos[i * 3 + 2] = (Math.random() - 0.5) * 10;
      }
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      const snowPts = new THREE.Points(
        sGeo,
        new THREE.PointsMaterial({ color: 0xffffff, size: 0.08, transparent: true, opacity: 0.85 })
      );
      g.add(snowPts);
      this.dynamicUpdaters.push((t, dt) => {
        const p = sGeo.attributes.position;
        for (let i = 0; i < sCount; i++) {
          let y = p.getY(i) - dt * 0.9;
          let x = p.getX(i) + Math.sin(t + i) * dt * 0.35;
          if (y < 0) y = 5.8;
          p.setXYZ(i, x, y, p.getZ(i));
        }
        p.needsUpdate = true;
      });
    } else if (key === 'castle') {
      // White-Obsidian Royal Eclipse Great Hall with crimson carpet, castle keep & glowing braziers
      g.add(makeToonGround('castle', 10, 0xd8d0dc));
      const carpet = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 0.025, 18),
        new THREE.MeshToonMaterial({ color: 0x8e1e2c, gradientMap: getAnimeToonRamp() })
      );
      carpet.position.set(0, 0.015, -2);
      const goldEdge = new THREE.Mesh(
        new THREE.BoxGeometry(3.05, 0.018, 18),
        new THREE.MeshToonMaterial({ color: 0xefc65c, gradientMap: getAnimeToonRamp() })
      );
      goldEdge.position.set(0, 0.01, -2);
      g.add(goldEdge, carpet);

      this._placeGlbProp(g, gen, 'prop_castle_keep', 10.2, [0, 0, -11.5], 0);
      this._placeBrazierWithFlame(g, gen, [-2.2, 0, -2.4], 1.35, true);
      this._placeBrazierWithFlame(g, gen, [2.2, 0, -2.4], 1.35, true);
      this._placeBrazierWithFlame(g, gen, [-3.0, 0, -5.8], 1.35, false);
      this._placeBrazierWithFlame(g, gen, [3.0, 0, -5.8], 1.35, false);
      this._placeWavingBanner(g, [-3.2, 0, -3.4], '#8f1f2b', '#f2cc6c');
      this._placeWavingBanner(g, [3.2, 0, -3.4], '#8f1f2b', '#f2cc6c');
    } else {
      // White-Elm Sunlit Woodland Road (Breath of the Wild / Genshin vibe)
      g.add(makeToonGround('grass', 12, 0xd8f0c8));
      this._placeGlbProp(g, gen, 'prop_stone_bridge', 3.0, [0.2, -0.05, -7.2], 0.12);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 5.8, [-3.4, 0, -3.8], 0.4);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 6.2, [3.6, 0, -4.1], -0.9);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 5.2, [-5.4, 0, -6.5], 1.8);
      this._placeGlbProp(g, gen, 'prop_pine_tree', 5.5, [5.6, 0, -6.4], -2.0);
      this._placeGlbProp(g, gen, 'prop_watchtower', 6.4, [4.6, 0, -9.8], -0.5);
    }
  }

  clearActors() {
    for (const s of ['L', 'R']) {
      if (this.actors[s]) {
        this.scene.remove(this.actors[s].wrap);
        this.actors[s] = null;
      }
    }
    this.activeSlot = null;
  }

  setSpeaker(slot, name, expr = 'normal', isNarrator = false) {
    if (isNarrator || !name) {
      this.activeSlot = null;
      this._updateShot('two_shot');
      return;
    }

    const existing = this.actors[slot];
    if (!existing || existing.name !== name) {
      if (existing) this.scene.remove(existing.wrap);
      const desc = resolveActorDescriptor(name);
      const wrap = new THREE.Group();
      const baseX = slot === 'L' ? -0.9 : 0.9;
      const baseZ = 0.0;
      wrap.position.set(baseX, 0, baseZ);
      wrap.rotation.y = slot === 'L' ? Math.PI * 0.34 : -Math.PI * 0.34;

      const rig = buildRealisticHumanoid3D(desc, { dismounted: true });
      wrap.add(rig.root);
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
        isCancelled: () => rec.cancelled || this.actors[slot] !== rec,
      });
    }

    this.activeSlot = slot;
    const act = this.actors[slot];
    if (act) {
      act.emotion = expr;
      act.animT = 0;
    }

    this.shotIndex++;
    const hasBoth = !!(this.actors.L && this.actors.R);
    if (!hasBoth) {
      this._updateShot(slot === 'L' ? 'closeup_L' : 'closeup_R');
    } else if (expr === 'angry' || expr === 'surprised' || expr === 'hurt') {
      this._updateShot(slot === 'L' ? 'closeup_L' : 'closeup_R');
    } else if (this.shotIndex % 3 === 1) {
      this._updateShot('two_shot');
    } else {
      this._updateShot(slot === 'L' ? 'ots_L' : 'ots_R');
    }
  }

  _updateShot(mode) {
    this.shotMode = mode;
    if (mode === 'two_shot') {
      this.targetCamPos.set(0, 1.38, 3.38);
      this.targetCamLook.set(0, 1.18, 0.0);
    } else if (mode === 'ots_L') {
      this.targetCamPos.set(1.62, 1.56, 2.38);
      this.targetCamLook.set(-0.78, 1.38, -0.05);
    } else if (mode === 'ots_R') {
      this.targetCamPos.set(-1.62, 1.56, 2.38);
      this.targetCamLook.set(0.78, 1.38, -0.05);
    } else if (mode === 'closeup_L') {
      this.targetCamPos.set(-0.18, 1.54, 2.22);
      this.targetCamLook.set(-0.9, 1.44, 0.0);
    } else if (mode === 'closeup_R') {
      this.targetCamPos.set(0.18, 1.54, 2.22);
      this.targetCamLook.set(0.9, 1.44, 0.0);
    }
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

      this.camPos.lerp(this.targetCamPos, Math.min(1, dt * 4.5));
      this.camLook.lerp(this.targetCamLook, Math.min(1, dt * 5.0));
      this.cam.position.set(
        this.camPos.x + Math.sin(this.t * 0.65) * 0.03,
        this.camPos.y + Math.cos(this.t * 0.5) * 0.018,
        this.camPos.z
      );
      this.cam.lookAt(this.camLook);

      for (const fn of this.dynamicUpdaters) fn(this.t, dt);

      for (const s of ['L', 'R']) {
        const a = this.actors[s];
        if (!a) continue;
        a.animT += dt;
        const isSpeaking = this.activeSlot === s;
        const pose = isSpeaking ? (a.emotion === 'normal' ? 'talk' : a.emotion) : 'idle';
        const stepOffset =
          isSpeaking && a.emotion === 'angry'
            ? (s === 'L' ? 0.14 : -0.14)
            : isSpeaking && (a.emotion === 'surprised' || a.emotion === 'hurt')
              ? (s === 'L' ? -0.14 : 0.14)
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

      this.composer.render();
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
    if (this.envHandle) this.envHandle.dispose();
    if (this.composer) this.composer.dispose();
    if (this.R) this.R.dispose();
  }
}
