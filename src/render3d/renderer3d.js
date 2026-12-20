import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { THEME, TS } from '../../data/constants.js';
import { ctxState, clamp } from '../engine/state.js';
import { setupProceduralEnvironment } from './env3d.js';
import { buildTerrain3D, H } from './terrain3d.js';
import { buildProps3D } from './props3d.js';
import { buildWeather3D } from './weather3d.js';
import { Character3DManager } from './character3d.js';
import { CombatCamera3D } from './combatCamera.js';
import { drawOverlay, drawFX, drawFloaters, drawScreenFX, shakeOff } from './fx2d.js';

export const HAS3D = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
})();

ctxState.HAS3D = HAS3D;
ctxState.use3D = HAS3D;

export const G3 = {};
const PITCH = 1.02;

export function init3D() {
  if (G3.ok || !HAS3D || !ctxState.CH) return;

  const box = document.getElementById('stage');
  const cv = document.getElementById('map');
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;
  const th = THEME[ctxState.CH.theme] || THEME.grass;

  box.style.background = th.sky;

  const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.18;
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;

  const el = R.domElement;
  el.id = 'gl';
  box.insertBefore(el, cv.nextSibling);

  const hud = document.createElement('canvas');
  hud.id = 'hud';
  box.insertBefore(hud, el.nextSibling);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(th.fog, 0.0115);

  const cam = new THREE.PerspectiveCamera(32, 1.45, 0.1, 260);

  // Procedural PMREM HDRI Environment Map + Atmospheric Sky Dome
  const env = setupProceduralEnvironment(R, scene, ctxState.CH.theme || 'grass', {
    envIntensity: 0.95,
    skyRadius: 135,
    skyCenter: new THREE.Vector3(cols / 2, 0, rows / 2),
  });

  // EffectComposer Post-Processing Pipeline (RenderPass + Soft Cinematic UnrealBloomPass + OutputPass)
  const composer = new EffectComposer(R);
  const renderPass = new RenderPass(scene, cam);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(800, 550), 0.24, 0.45, 0.86);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  // Crisp Three Houses-style 3-Point Atmospheric Lighting: Sky Hemisphere + Sculpting Sun + Cool/Warm Rim
  const hemi = new THREE.HemisphereLight(th.hemiSky || 0xebf6ff, th.hemiGround || 0x627348, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(th.sunColor || 0xfff5e0, th.sunIntensity || 2.6);
  sun.position.set(cols * 0.18 - 8, 18, rows * 0.15 - 6);
  sun.target.position.set(cols / 2, 0, rows / 2);
  sun.castShadow = true;
  const shadowSpan = Math.max(cols, rows) * 0.85;
  Object.assign(sun.shadow.camera, {
    left: -shadowSpan,
    right: shadowSpan,
    top: shadowSpan,
    bottom: -shadowSpan,
    near: 1,
    far: 55,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const rim = new THREE.DirectionalLight(th.rimColor || 0xaad4ff, 0.78);
  rim.position.set(cols + 9, 10, rows + 9);
  scene.add(rim);

  // Blended PBR Terrain & Water
  const terrain = buildTerrain3D(scene, R);
  const picks = [terrain.ground];

  // Tactical Grid Overlay Mesh conforming cleanly to terrain height
  const ovc = document.createElement('canvas');
  ovc.width = cols * TS;
  ovc.height = rows * TS;
  const ovg = ovc.getContext('2d');
  const ovTex = new THREE.CanvasTexture(ovc);
  ovTex.colorSpace = THREE.SRGBColorSpace;
  const ov = new THREE.Mesh(
    terrain.geo,
    new THREE.MeshBasicMaterial({
      map: ovTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  ov.renderOrder = 2;
  scene.add(ov);

  // Medieval 3D Props (castle walls, bridges, watchtowers, villages, trees, ruins, throne)
  const props = buildProps3D(scene, picks);

  // Atmospheric Weather Particles
  const weather = buildWeather3D(scene);

  // 3D Articulated & GLB-ready Character Manager
  const chars = new Character3DManager(scene, picks);

  // Fire Emblem Close-Up 3D Combat Camera & Spatial VFX
  const combatCam = new CombatCamera3D(scene);

  Object.assign(G3, {
    ok: 1,
    R,
    composer,
    bloomPass,
    env,
    scene,
    cam,
    el,
    hud,
    hg: hud.getContext('2d'),
    ov,
    ovg,
    ovTex,
    terrain,
    props,
    weather,
    chars,
    combatCam,
    yaw: 0,
    yawT: 0,
    dist: 0,
    distT: 0,
    tgt: new THREE.Vector3(cols / 2, 0, rows / 2 + 0.35),
    ray: new THREE.Raycaster(),
    picks,
    pan: null,
    lastFrameTime: performance.now() / 1000,
  });

  const ro = new ResizeObserver(size3D);
  ro.observe(box);
  G3.ro = ro;
  size3D();
  G3.dist = G3.distT = G3.fit;
}

export function reset3D() {
  if (!G3.ok) return;
  G3.ro && G3.ro.disconnect();
  G3.chars && G3.chars.dispose();
  G3.combatCam && G3.combatCam.dispose();
  G3.env && G3.env.dispose();
  G3.composer && G3.composer.dispose();
  G3.el && G3.el.remove();
  G3.hud && G3.hud.remove();
  G3.scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (m.map && m.map.dispose) m.map.dispose();
        if (m.normalMap && m.normalMap.dispose) m.normalMap.dispose();
        if (m.roughnessMap && m.roughnessMap.dispose) m.roughnessMap.dispose();
        m.dispose();
      });
    }
  });
  G3.R.dispose();
  for (const k in G3) delete G3[k];
}

export function size3D() {
  if (!G3.ok) return;
  const b = document.getElementById('stage');
  const w = Math.max(1, b.clientWidth);
  const h = Math.max(1, b.clientHeight);
  G3.R.setSize(w, h, false);
  if (G3.composer) G3.composer.setSize(w, h);
  if (G3.bloomPass) G3.bloomPass.setSize(w, h);
  G3.cam.aspect = w / h;
  G3.cam.updateProjectionMatrix();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  G3.hud.width = Math.round(w * dpr);
  G3.hud.height = Math.round(h * dpr);
  G3.hg.setTransform(dpr, 0, 0, dpr, 0, 0);
  G3.w = w;
  G3.h = h;
  const span = Math.max(ctxState.COLS, ctxState.ROWS * 1.45);
  G3.fit = clamp((span * 1.42 * 1.45) / (w / h), 17, 42);
}

function camUpdate(dt) {
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;
  const S = ctxState.S;
  G3.yaw += (G3.yawT - G3.yaw) * Math.min(1, dt * 8);
  G3.dist += (G3.distT - G3.dist) * Math.min(1, dt * 8);

  const zoom = G3.dist < G3.fit * 0.85;
  const want = G3.foc
    ? G3.foc.clone()
    : zoom && S
      ? new THREE.Vector3(S.cur.x + 0.5, 0, S.cur.y + 0.5)
      : new THREE.Vector3(cols / 2, 0, rows / 2 + 0.35);
  if (G3.pan && !G3.foc) want.add(G3.pan);
  G3.tgt.lerp(want, Math.min(1, dt * 6));

  const c = Math.cos(PITCH);
  const tacticalPos = new THREE.Vector3(
    G3.tgt.x + Math.sin(G3.yaw) * c * G3.dist,
    Math.sin(PITCH) * G3.dist,
    G3.tgt.z + Math.cos(G3.yaw) * c * G3.dist
  );

  G3.combatCam.applyToCamera(G3.cam, tacticalPos, G3.tgt, dt);
}

export function draw3D() {
  if (!G3.ok || !ctxState.S) return;
  const T = ctxState.T;
  const dt = Math.min(0.05, Math.max(0.001, T - G3.lastFrameTime));
  G3.lastFrameTime = T;

  camUpdate(dt);
  {
    const [a, b] = shakeOff();
    if (a || b) {
      G3.cam.position.x += a * 0.025;
      G3.cam.position.y += b * 0.025;
    }
  }

  // Update overlay texture
  const g = G3.ovg;
  g.clearRect(0, 0, ctxState.COLS * TS, ctxState.ROWS * TS);
  drawOverlay(g);
  G3.ovTex.needsUpdate = true;

  // Update animated water, flags, weather, 3D articulated characters, and 3D spatial VFX
  G3.terrain.update(T);
  G3.props.update(T);
  G3.weather.update(T);
  G3.chars.update(T, G3.combatCam.blend > 0.35);
  G3.combatCam.updateVFX(dt);

  if (G3.composer) {
    G3.composer.render();
  } else {
    G3.R.render(G3.scene, G3.cam);
  }

  // Draw crisp 2D HUD overlay for floating damage numbers & screen flashes
  const hg = G3.hg;
  hg.clearRect(0, 0, G3.w, G3.h);
  {
    const c = proj3D(ctxState.COLS / 2, 0, ctxState.ROWS / 2);
    const d = proj3D(ctxState.COLS / 2 + 1, 0, ctxState.ROWS / 2);
    G3.ppx = c && d ? Math.hypot(d.x - c.x, d.y - c.y) / TS : 1;
  }
  drawFX(hg, (x, y, z) => {
    const wx = x / TS;
    const wz = y / TS;
    const p = proj3D(wx, Math.max(0, H(wx, wz)) + z / TS, wz);
    if (p) p.s = G3.ppx;
    return p;
  });
  drawFloaters(hg, (f) => {
    const tx = (f.x - 24) / TS;
    const ty = (f.y - 6) / TS;
    return proj3D(tx + 0.5, Math.max(0, H(tx + 0.5, ty + 0.5)) + 1.35, ty + 0.5);
  });
  drawScreenFX(hg, G3.w, G3.h);
}

export function proj3D(x, y, z) {
  if (!G3.ok) return null;
  const v = new THREE.Vector3(x, y, z).project(G3.cam);
  if (v.z > 1) return null;
  return { x: ((v.x + 1) / 2) * G3.w, y: ((1 - v.y) / 2) * G3.h };
}

export function pick3D(e) {
  if (!G3.ok || !ctxState.S) return null;
  const r = G3.el.getBoundingClientRect();
  const m = new THREE.Vector2(
    ((e.clientX - r.left) / r.width) * 2 - 1,
    -((e.clientY - r.top) / r.height) * 2 + 1
  );
  G3.ray.setFromCamera(m, G3.cam);
  const hits = G3.ray.intersectObjects(G3.picks, false);
  for (const h of hits) {
    if (h.object.userData && h.object.userData.uid) {
      const u = ctxState.S.units.find((v) => v.id === h.object.userData.uid && v.hp > 0);
      if (u) return { x: u.x, y: u.y };
    } else {
      return {
        x: clamp(Math.floor(h.point.x), 0, ctxState.COLS - 1),
        y: clamp(Math.floor(h.point.z), 0, ctxState.ROWS - 1),
      };
    }
  }
  return null;
}

export function getPanLimits() {
  return {
    maxX: Math.max(4, ctxState.COLS * 0.45),
    maxZ: Math.max(3, ctxState.ROWS * 0.45),
  };
}
