import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { setupProceduralEnvironment } from './env3d.js';
import { getPBRSet } from './pbrTextures.js';
import {
  resolveActorDescriptor,
  buildRealisticHumanoid3D,
  updateProceduralRigPose,
  updateGlbBonePose,
  tryUpgradeRigWithGlb,
} from './character3d.js';

/* Cutscene3DStage — Fire Emblem Three Houses Live 3D Interactive Cutscene Engine
 * 5 handcrafted 3D stages (ford / camp / snow / castle / forest), real 7.5-head 3D actors
 * with emotion choreography, and smooth shot / reverse-shot / dramatic push-in cinematography.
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
  ford: { env: 'ford', fog: 0x8a6d62, fogD: 0.022, sun: 0xffb874, sunI: 3.1, hemiSky: 0xe8d0d8, hemiG: 0x4e3c30, rim: 0xff8a4c },
  camp: { env: 'camp', fog: 0x121928, fogD: 0.04, sun: 0x8eaee0, sunI: 1.0, hemiSky: 0x354d75, hemiG: 0x221a14, rim: 0xff9248 },
  snow: { env: 'snow', fog: 0xbdd2e4, fogD: 0.028, sun: 0xf0f8ff, sunI: 2.5, hemiSky: 0xe6f2ff, hemiG: 0x6f8296, rim: 0x9ecaff },
  castle: { env: 'castle', fog: 0x281e30, fogD: 0.028, sun: 0xffcca0, sunI: 2.2, hemiSky: 0x9a82b0, hemiG: 0x3d2e34, rim: 0xff8448 },
  forest: { env: 'grass', fog: 0x8eb2be, fogD: 0.025, sun: 0xfff0cc, sunI: 2.7, hemiSky: 0xdcf0ff, hemiG: 0x4c6038, rim: 0xc2e6ff },
};

export class Cutscene3DStage {
  constructor(container) {
    this.container = container;
    this.active = false;
    this.raf = null;
    this.stageKey = 'forest';
    this.actors = { L: null, R: null };
    this.activeSlot = null;
    this.shotMode = 'two_shot';
    this.shotIndex = 0;
    this.camPos = new THREE.Vector3(0, 1.5, 4.1);
    this.camLook = new THREE.Vector3(0, 1.28, 0);
    this.targetCamPos = new THREE.Vector3(0, 1.5, 4.1);
    this.targetCamLook = new THREE.Vector3(0, 1.28, 0);
    this.clock = new THREE.Clock();
    this.t = 0;
    this.envHandle = null;
    this.stageGroup = null;
    this.dynamicUpdaters = [];
    this._initRenderer();
  }

  _initRenderer() {
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.NeutralToneMapping;
    R.toneMappingExposure = 1.12;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;

    const el = R.domElement;
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(el);

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 140);

    // 3-Point Luminous Anime Cutscene Lighting (soft bright hemisphere + front face fill + sun key + crisp rim)
    const hemi = new THREE.HemisphereLight(0xfff8f2, 0x9aa4c4, 1.32);
    const sun = new THREE.DirectionalLight(0xfff4e2, 1.95);
    sun.position.set(4.5, 8.5, 6.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
    const frontFill = new THREE.DirectionalLight(0xf2f4ff, 0.85);
    frontFill.position.set(-2.5, 2.2, 5.5);
    const rim = new THREE.DirectionalLight(0xbbe0ff, 1.35);
    rim.position.set(-3.5, 4.2, -5.5);
    scene.add(hemi, sun, frontFill, rim);

    const composer = new EffectComposer(R);
    composer.addPass(new RenderPass(scene, cam));
    const bloom = new UnrealBloomPass(new THREE.Vector2(800, 450), 0.16, 0.42, 1.05);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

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

  setStage(rawBgKey) {
    const key = BG_TO_STAGE[rawBgKey] || (STAGE_THEME[rawBgKey] ? rawBgKey : 'forest');
    this.stageKey = key;
    const th = STAGE_THEME[key] || STAGE_THEME.forest;

    if (this.stageGroup) {
      this.scene.remove(this.stageGroup);
      this.stageGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => m.dispose());
        }
      });
    }
    this.dynamicUpdaters = [];

    if (this.envHandle) this.envHandle.dispose();
    this.envHandle = setupProceduralEnvironment(this.R, this.scene, th.env, {
      envIntensity: 0.95,
      skyRadius: 75,
    });

    this.scene.fog = new THREE.FogExp2(th.fog, th.fogD);
    this.hemi.color.setHex(th.hemiSky);
    // Keep upward bounce soft lavender/warm (never muddy dark brown/black on anime faces!)
    this.hemi.groundColor.setHex(th.hemiG).lerp(new THREE.Color(0x9ca6c8), 0.55);
    this.sun.color.setHex(th.sun);
    this.sun.intensity = Math.min(2.15, th.sunI * 0.78);
    this.rim.color.setHex(th.rim);

    const g = new THREE.Group();
    this.stageGroup = g;
    this.scene.add(g);

    const stoneSet = getPBRSet('stone', 256);
    const wallSet = getPBRSet('wall', 256);
    const woodSet = getPBRSet('wood', 256);
    const rockSet = getPBRSet('rock', 256);

    const makeGround = (kind, repeat = 6, tint = 0xffffff) => {
      const pbr = getPBRSet(kind, 256);
      const map = pbr.map.clone();
      const norm = pbr.normalMap.clone();
      map.repeat.set(repeat, repeat);
      norm.repeat.set(repeat, repeat);
      map.needsUpdate = norm.needsUpdate = true;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(36, 36),
        new THREE.MeshStandardMaterial({ map, normalMap: norm, color: tint, roughness: 0.88 })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.receiveShadow = true;
      return mesh;
    };

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallSet.map,
      normalMap: wallSet.normalMap,
      roughness: 0.82,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stoneSet.map,
      normalMap: stoneSet.normalMap,
      roughness: 0.78,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: woodSet.map,
      normalMap: woodSet.normalMap,
      roughness: 0.84,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      map: rockSet.map,
      normalMap: rockSet.normalMap,
      roughness: 0.9,
    });

    if (key === 'ford') {
      // Sunset Broken Bridge & Tidalbreak Riverbank with dramatic sunset light & glowing braziers
      g.add(makeGround('ford', 8, 0xd8cbb6));
      const river = new THREE.Mesh(
        new THREE.PlaneGeometry(46, 16),
        new THREE.MeshStandardMaterial({
          color: 0x325b7a,
          roughness: 0.08,
          metalness: 0.72,
          envMapIntensity: 1.75,
        })
      );
      river.rotation.x = -Math.PI / 2;
      river.position.set(0, -0.04, -8.5);
      g.add(river);

      // Broken stone bridge arches & battlements framing the dusk horizon
      const warmStone = wallMat.clone();
      warmStone.color.setHex(0xc8b49c);
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.6, 2.2), warmStone);
        pier.position.set(i * 2.55, 1.1, -5.2);
        pier.castShadow = pier.receiveShadow = true;
        g.add(pier);
        if (i !== -1) {
          const deck = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.48, 2.35), stoneMat);
          deck.position.set(i * 2.55 + 1.25, 2.35, -5.2);
          deck.castShadow = true;
          g.add(deck);
        }
      }
      // Flanking war banners & ember braziers on riverbank
      const flagMat = new THREE.MeshStandardMaterial({ color: 0x8f2422, roughness: 0.7, side: THREE.DoubleSide });
      const goldB = new THREE.MeshStandardMaterial({ color: 0xb88942, roughness: 0.35, metalness: 0.8 });
      for (const sx of [-2.8, 2.8]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 3.4, 6), woodMat);
        pole.position.set(sx, 1.7, -3.1);
        const ban = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.45), flagMat);
        ban.position.set(sx + (sx < 0 ? 0.36 : -0.36), 2.55, -3.1);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.16, 0.72, 8), goldB);
        bowl.position.set(sx * 0.76, 0.36, -2.5);
        const fl = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.55, 6), new THREE.MeshBasicMaterial({ color: 0xffa038 }));
        fl.position.set(sx * 0.76, 0.92, -2.5);
        const pt = new THREE.PointLight(0xff8430, 3.8, 9, 1.6);
        pt.position.set(sx * 0.76, 1.3, -2.5);
        g.add(pole, ban, bowl, fl, pt);
      }
      // Distant silhouetted ridge peaks across the river
      const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x4b424e, roughness: 0.92, flatShading: true });
      for (const [mx, mz, h] of [[-11, -18, 8.5], [-3, -21, 10.5], [6, -19, 9.2], [13, -17, 7.5]]) {
        const pk = new THREE.Mesh(new THREE.ConeGeometry(h * 0.72, h, 7), ridgeMat);
        pk.position.set(mx, h * 0.36, mz);
        g.add(pk);
      }
      for (const [bx, bz, s] of [[-4.2, -2.6, 0.9], [4.0, -2.4, 1.1], [-2.5, -3.7, 0.65], [2.6, -3.6, 0.75]]) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
        rock.position.set(bx, s * 0.42, bz);
        rock.scale.set(1.3, 0.72, 1.1);
        rock.castShadow = true;
        g.add(rock);
      }
      // Drifting warm dusk battle embers
      const ec = 44;
      const eGeo = new THREE.BufferGeometry();
      const ePos = new Float32Array(ec * 3);
      for (let i = 0; i < ec; i++) {
        ePos[i * 3] = (Math.random() - 0.5) * 8;
        ePos[i * 3 + 1] = 0.2 + Math.random() * 3.4;
        ePos[i * 3 + 2] = -3.5 + Math.random() * 5;
      }
      eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
      const embers = new THREE.Points(
        eGeo,
        new THREE.PointsMaterial({ color: 0xffb858, size: 0.055, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending })
      );
      g.add(embers);
      this.dynamicUpdaters.push((t, dt) => {
        const p = eGeo.attributes.position;
        for (let i = 0; i < ec; i++) {
          let y = p.getY(i) + dt * (0.28 + (i % 4) * 0.08);
          let x = p.getX(i) + dt * 0.22;
          if (y > 3.6) y = 0.2;
          if (x > 4.2) x = -4.2;
          p.setXY(i, x, y);
        }
        p.needsUpdate = true;
      });
    } else if (key === 'camp') {
      // Nighttime Campfire & War Tents
      g.add(makeGround('dirt', 8, 0x7c7468));

      // Crackling 3D Campfire at center-front-back
      const fireRing = new THREE.Group();
      fireRing.position.set(0, 0, -1.65);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), rockMat);
        st.position.set(Math.cos(a) * 0.52, 0.08, Math.sin(a) * 0.52);
        fireRing.add(st);
      }
      for (let i = 0; i < 4; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.75, 6), woodMat);
        log.position.y = 0.14;
        log.rotation.set(0.45, i * 0.8, 0.75);
        fireRing.add(log);
      }
      const flame1 = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.72, 6),
        new THREE.MeshBasicMaterial({ color: 0xff9d36 })
      );
      flame1.position.y = 0.42;
      const flame2 = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.48, 6),
        new THREE.MeshBasicMaterial({ color: 0xffe488 })
      );
      flame2.position.y = 0.34;
      const fireLight = new THREE.PointLight(0xff8a30, 6.5, 14, 1.5);
      fireLight.position.set(0, 0.85, 0);
      fireLight.castShadow = true;
      fireRing.add(flame1, flame2, fireLight);
      g.add(fireRing);

      // Rising campfire embers
      const emberGeo = new THREE.BufferGeometry();
      const ec = 36;
      const ePos = new Float32Array(ec * 3);
      for (let i = 0; i < ec; i++) {
        ePos[i * 3] = (Math.random() - 0.5) * 0.7;
        ePos[i * 3 + 1] = Math.random() * 2.6;
        ePos[i * 3 + 2] = -1.65 + (Math.random() - 0.5) * 0.7;
      }
      emberGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
      const embers = new THREE.Points(
        emberGeo,
        new THREE.PointsMaterial({ color: 0xffb24c, size: 0.06, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
      );
      g.add(embers);

      this.dynamicUpdaters.push((t, dt) => {
        const fl = 0.9 + Math.sin(t * 14) * 0.12 + Math.cos(t * 21) * 0.08;
        flame1.scale.set(1, fl, 1);
        flame2.scale.set(1, 1.05 - (fl - 0.9), 1);
        fireLight.intensity = 6.0 * fl;
        const p = emberGeo.attributes.position;
        for (let i = 0; i < ec; i++) {
          let y = p.getY(i) + dt * (0.6 + (i % 4) * 0.18);
          if (y > 2.8) y = 0.25;
          p.setY(i, y);
          p.setX(i, Math.sin(t * 2 + i) * 0.35);
        }
        p.needsUpdate = true;
      });

      // War Tents in background
      const tentMat = new THREE.MeshStandardMaterial({ color: 0xd8cdb8, roughness: 0.88, side: THREE.DoubleSide });
      const bannerMat = new THREE.MeshStandardMaterial({ color: 0x264d8c, roughness: 0.7 });
      for (const [tx, tz, ry] of [[-3.6, -4.6, 0.45], [3.8, -4.4, -0.45]]) {
        const tent = new THREE.Group();
        tent.position.set(tx, 0, tz);
        tent.rotation.y = ry;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.5, 6), tentMat);
        cone.position.y = 1.25;
        cone.castShadow = true;
        const trim = new THREE.Mesh(new THREE.CylinderGeometry(1.76, 1.78, 0.24, 6), bannerMat);
        trim.position.y = 0.14;
        tent.add(cone, trim);
        g.add(tent);
      }
    } else if (key === 'snow') {
      // Frostspine Ramparts & Falling Snow
      g.add(makeGround('stone', 8, 0xd8e4f0));

      // Crenellated Castle Battlement Wall behind actors
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(18, 1.35, 1.2), wallMat);
      parapet.position.set(0, 0.68, -3.4);
      parapet.castShadow = parapet.receiveShadow = true;
      g.add(parapet);
      const snowMat = new THREE.MeshStandardMaterial({ color: 0xf0f6fc, roughness: 0.65 });
      for (let x = -7.5; x <= 7.5; x += 1.5) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.75, 1.25), wallMat);
        merlon.position.set(x, 1.72, -3.4);
        merlon.castShadow = true;
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 1.3), snowMat);
        cap.position.set(x, 2.14, -3.4);
        g.add(merlon, cap);
      }
      // Distant snow peaks
      for (const [mx, mz, h] of [[-9, -14, 9], [0, -17, 12], [10, -13, 8.5]]) {
        const pk = new THREE.Mesh(new THREE.ConeGeometry(h * 0.65, h, 7), snowMat);
        pk.position.set(mx, h * 0.35, mz);
        g.add(pk);
      }
      // Falling 3D snowflakes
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
      // White-Obsidian Royal Eclipse Great Hall
      g.add(makeGround('castle', 8, 0xb8aeb8));
      const carpet = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 0.025, 16),
        new THREE.MeshStandardMaterial({ color: 0x7e1c28, roughness: 0.78 })
      );
      carpet.position.set(0, 0.015, -2);
      const goldEdge = new THREE.Mesh(
        new THREE.BoxGeometry(3.05, 0.018, 16),
        new THREE.MeshStandardMaterial({ color: 0xd9ae48, roughness: 0.32, metalness: 0.82 })
      );
      goldEdge.position.set(0, 0.01, -2);
      g.add(goldEdge, carpet);

      // Colonnade marble pillars + glowing bronze braziers
      const marbleMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d8, roughness: 0.42, metalness: 0.08 });
      const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x9c7238, roughness: 0.32, metalness: 0.85 });
      const braziers = [];
      for (const sx of [-3.2, 3.2]) {
        for (let z = -8; z <= 1; z += 3.0) {
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 7.2, 12), marbleMat);
          pillar.position.set(sx, 3.6, z);
          pillar.castShadow = true;
          g.add(pillar);
        }
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.2, 0.9, 8), bronzeMat);
        bowl.position.set(sx * 0.72, 0.45, -2.8);
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.24, 0.65, 6),
          new THREE.MeshBasicMaterial({ color: 0xffa638 })
        );
        flame.position.set(sx * 0.72, 1.15, -2.8);
        const pLight = new THREE.PointLight(0xff8432, 4.5, 11, 1.6);
        pLight.position.set(sx * 0.72, 1.5, -2.8);
        g.add(bowl, flame, pLight);
        braziers.push({ flame, pLight, ph: sx });
      }
      // Eclipse stained rose window behind throne dais
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 8, 0.8), wallMat);
      backWall.position.set(0, 4, -9.5);
      const eclipseRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.75, 0.14, 10, 32),
        new THREE.MeshBasicMaterial({ color: 0xffba5a })
      );
      eclipseRing.position.set(0, 3.8, -9.0);
      g.add(backWall, eclipseRing);

      this.dynamicUpdaters.push((t) => {
        for (const b of braziers) {
          const fl = 0.9 + Math.sin(t * 12 + b.ph) * 0.16;
          b.flame.scale.set(1, fl, 1);
          b.pLight.intensity = 4.4 * fl;
        }
      });
    } else {
      // White-Elm Woodland Road (forest)
      g.add(makeGround('grass', 8));
      const road = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 26),
        new THREE.MeshStandardMaterial({ map: getPBRSet('dirt', 256).map, roughness: 0.92 })
      );
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0.01, -2);
      road.receiveShadow = true;
      g.add(road);

      const leafA = new THREE.MeshStandardMaterial({ color: 0x2f6834, roughness: 0.82, flatShading: true });
      const leafB = new THREE.MeshStandardMaterial({ color: 0x528d40, roughness: 0.78, flatShading: true });
      const treeCoords = [
        [-4.2, -2.4, 1.25],
        [4.4, -2.8, 1.3],
        [-2.8, -5.8, 1.45],
        [2.9, -6.2, 1.35],
        [-6.2, -5.0, 1.5],
        [6.0, -4.8, 1.4],
        [0.4, -8.5, 1.6],
      ];
      for (const [tx, tz, s] of treeCoords) {
        const tree = new THREE.Group();
        tree.position.set(tx, 0, tz);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.3 * s, 2.4 * s, 8), woodMat);
        trunk.position.y = 1.2 * s;
        trunk.castShadow = true;
        tree.add(trunk);
        for (const [bx, by, bz, r, mat] of [
          [0, 2.9, 0, 1.15, leafA],
          [0.65, 2.55, 0.35, 0.82, leafB],
          [-0.6, 2.65, -0.3, 0.88, leafA],
          [0.15, 3.6, -0.15, 0.76, leafB],
        ]) {
          const fol = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), mat);
          fol.scale.set(1.15, 0.82, 1.1);
          fol.position.set(bx * s, by * s, bz * s);
          fol.castShadow = true;
          tree.add(fol);
        }
        g.add(tree);
      }

      // Drifting golden woodland motes
      const mCount = 48;
      const mGeo = new THREE.BufferGeometry();
      const mPos = new Float32Array(mCount * 3);
      for (let i = 0; i < mCount; i++) {
        mPos[i * 3] = (Math.random() - 0.5) * 10;
        mPos[i * 3 + 1] = 0.4 + Math.random() * 3.5;
        mPos[i * 3 + 2] = -4 + Math.random() * 6;
      }
      mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
      const motes = new THREE.Points(
        mGeo,
        new THREE.PointsMaterial({ color: 0xffeaa8, size: 0.06, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending })
      );
      g.add(motes);
      this.dynamicUpdaters.push((t, dt) => {
        const p = mGeo.attributes.position;
        for (let i = 0; i < mCount; i++) {
          let x = p.getX(i) + Math.sin(t * 0.7 + i) * dt * 0.25;
          let y = p.getY(i) + Math.cos(t * 0.9 + i) * dt * 0.12;
          p.setXY(i, x, y);
        }
        p.needsUpdate = true;
      });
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
      const baseX = slot === 'L' ? -0.92 : 0.92;
      const baseZ = 0.0;
      wrap.position.set(baseX, 0, baseZ);
      // Stand facing each other angled 3/4 toward camera for classic cinematic dialogue blocking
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

    // Choose Fire Emblem Three Houses shot/reverse-shot framing dynamically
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
      this.targetCamPos.set(0, 1.38, 3.35);
      this.targetCamLook.set(0, 1.18, 0.0);
    } else if (mode === 'ots_L') {
      // Camera over Right actor's shoulder looking cleanly at Left speaker
      this.targetCamPos.set(1.62, 1.56, 2.38);
      this.targetCamLook.set(-0.78, 1.38, -0.05);
    } else if (mode === 'ots_R') {
      // Camera over Left actor's shoulder looking cleanly at Right speaker
      this.targetCamPos.set(-1.62, 1.56, 2.38);
      this.targetCamLook.set(0.78, 1.38, -0.05);
    } else if (mode === 'closeup_L') {
      this.targetCamPos.set(-0.18, 1.54, 2.22);
      this.targetCamLook.set(-0.92, 1.44, 0.0);
    } else if (mode === 'closeup_R') {
      this.targetCamPos.set(0.18, 1.54, 2.22);
      this.targetCamLook.set(0.92, 1.44, 0.0);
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

      // Smooth cinematic camera glide + gentle handheld breathing sway
      this.camPos.lerp(this.targetCamPos, Math.min(1, dt * 4.5));
      this.camLook.lerp(this.targetCamLook, Math.min(1, dt * 5.0));
      this.cam.position.set(
        this.camPos.x + Math.sin(this.t * 0.65) * 0.035,
        this.camPos.y + Math.cos(this.t * 0.5) * 0.02,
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
        // Subtle step-in on anger or recoil on surprised/hurt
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
