import * as THREE from 'three';
import { createSafeBloomComposer } from './postSafe.js';
import { THEME, TS } from '../../data/constants.js';
import { WP, WT } from '../../data/weapons.js';
import { ctxState, clamp, K } from '../engine/state.js';
import { getThreateningEnemies } from '../engine/pathfinding.js';
import { getEquippedWeaponId } from '../engine/camp.js';
import { setupAnimeSkybox } from './animeFx.js';
import { buildTerrain3D, H } from './terrain3d.js';
import { buildProps3D } from './props3d.js';
import { buildWeather3D } from './weather3d.js';
import { Character3DManager } from './character3d.js';
import { CombatCamera3D } from './combatCamera.js';
import { drawOverlay, drawFX, drawFloaters, drawScreenFX, shakeOff } from './fx2d.js';
import { portrait } from '../ui/assets.js';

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

// Pitch limits: 22° (low epic ground view) to 72° (tactical bird's-eye view)
const MIN_PITCH = (22 * Math.PI) / 180;
const MAX_PITCH = (72 * Math.PI) / 180;
const DEFAULT_PITCH = (44 * Math.PI) / 180;
const DEFAULT_YAW = 0.08;

function getDefaultCameraTarget() {
  const cols = ctxState.COLS || 16;
  const rows = ctxState.ROWS || 11;
  // Center cleanly on the battlefield while biasing slightly toward the player deployment zone on larger maps
  if (ctxState.CH && ctxState.CH.ps && ctxState.CH.ps.length) {
    let sx = 0;
    let sz = 0;
    for (const p of ctxState.CH.ps) {
      sx += p[0] + 0.5;
      sz += p[1] + 0.5;
    }
    const px = sx / ctxState.CH.ps.length;
    const pz = sz / ctxState.CH.ps.length;
    return new THREE.Vector3(cols * 0.5 * 0.65 + px * 0.35, 0, rows * 0.5 * 0.62 + pz * 0.38);
  }
  return new THREE.Vector3(cols / 2, 0, rows / 2);
}

/* Crisp vector weapon silhouette icons for overhead diamond unit badges (FE3H style) */
function drawWeaponGlyph(g, type, cx, cy, r) {
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = '#f8f2e0';
  g.fillStyle = '#f8f2e0';
  g.lineWidth = 1.5;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (type === 'sword') {
    g.beginPath();
    g.moveTo(-r * 0.62, r * 0.62);
    g.lineTo(r * 0.68, -r * 0.68);
    g.moveTo(-r * 0.42, r * 0.02);
    g.lineTo(-r * 0.02, r * 0.42);
    g.stroke();
  } else if (type === 'lance') {
    g.beginPath();
    g.moveTo(-r * 0.66, r * 0.66);
    g.lineTo(r * 0.52, -r * 0.52);
    g.stroke();
    g.beginPath();
    g.moveTo(r * 0.78, -r * 0.78);
    g.lineTo(r * 0.2, -r * 0.52);
    g.lineTo(r * 0.52, -r * 0.2);
    g.closePath();
    g.fill();
  } else if (type === 'axe') {
    g.beginPath();
    g.moveTo(-r * 0.62, r * 0.68);
    g.lineTo(r * 0.5, -r * 0.46);
    g.stroke();
    g.beginPath();
    g.arc(r * 0.16, -r * 0.2, r * 0.48, -Math.PI * 0.7, Math.PI * 0.25);
    g.lineTo(r * 0.2, -r * 0.2);
    g.closePath();
    g.fill();
  } else if (type === 'bow') {
    g.beginPath();
    g.arc(-r * 0.1, 0, r * 0.62, -Math.PI * 0.45, Math.PI * 0.45);
    g.stroke();
    g.beginPath();
    g.moveTo(-r * 0.02, -r * 0.58);
    g.lineTo(-r * 0.02, r * 0.58);
    g.moveTo(-r * 0.48, 0);
    g.lineTo(r * 0.68, 0);
    g.stroke();
  } else if (type === 'anima' || type === 'light') {
    g.beginPath();
    g.rect(-r * 0.5, -r * 0.55, r * 1.0, r * 1.1);
    g.stroke();
    g.beginPath();
    g.moveTo(-r * 0.18, -r * 0.55);
    g.lineTo(-r * 0.18, r * 0.55);
    g.stroke();
  } else {
    // staff
    g.beginPath();
    g.moveTo(-r * 0.58, r * 0.65);
    g.lineTo(r * 0.34, -r * 0.34);
    g.stroke();
    g.beginPath();
    g.arc(r * 0.45, -r * 0.45, r * 0.26, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

/* Fire Emblem Three Houses Overhead Diamond Portrait Badges + Weapon Type Corner Icon */
function drawUnitDiamondBadges(hg) {
  const S = ctxState.S;
  if (!S || !G3.ok) return;
  if (G3.combatCam && G3.combatCam.blend > 0.22) return;

  // Sort back-to-front by camera distance so foreground badges layer naturally over background ones
  const units = S.units.filter((u) => u.hp > 0 && (u.fade ?? 1) > 0.35);
  const items = [];
  for (const u of units) {
    const wx = (u.rx ?? u.x) + 0.5 + (u.ox || 0) / TS;
    const wz = (u.ry ?? u.y) + 0.5 + (u.oy || 0) / TS;
    const wy = Math.max(0, H(wx, wz)) + (u.hop || 0) / TS;
    const headY = wy + (u.boss ? 1.04 : 0.94);
    const p = proj3D(wx, headY, wz);
    if (!p) continue;
    if (p.x < -40 || p.x > G3.w + 40 || p.y < -40 || p.y > G3.h + 40) continue;
    const camD = G3.cam.position.distanceTo(new THREE.Vector3(wx, headY, wz));
    items.push({ u, p, camD });
  }
  items.sort((a, b) => b.camD - a.camD);

  for (const { u, p, camD } of items) {
    // Sleek Fire Emblem: Three Houses diamond proportion (matches 2:21 PM ref!)
    const scale = clamp(16.5 / Math.max(8, camD), 0.68, 1.08);
    const half = Math.round(13.5 * scale);
    const cx = p.x;
    const cy = p.y - half * 0.85;
    const isAlly = u.team === 'p';
    const isSel = S.sel && S.sel.id === u.id;
    const isGrey = u.done && isAlly && S.phase === 'player';

    hg.save();
    hg.globalAlpha = isGrey ? 0.58 : (u.fade ?? 1) * 0.97;

    // Subtle soft shadow behind diamond
    hg.shadowColor = 'rgba(8, 10, 18, 0.72)';
    hg.shadowBlur = 8 * scale;
    hg.shadowOffsetY = 2 * scale;

    // Outer metallic diamond bezel
    hg.beginPath();
    hg.moveTo(cx, cy - half - 2.5);
    hg.lineTo(cx + half + 2.5, cy);
    hg.lineTo(cx, cy + half + 2.5);
    hg.lineTo(cx - half - 2.5, cy);
    hg.closePath();
    hg.fillStyle = isSel ? '#ffe282' : u.boss ? '#e8bd58' : isAlly ? '#4688e8' : '#d6443e';
    hg.fill();
    hg.shadowBlur = 0;
    hg.shadowOffsetY = 0;

    // Dark inner matte rim
    hg.beginPath();
    hg.moveTo(cx, cy - half);
    hg.lineTo(cx + half, cy);
    hg.lineTo(cx, cy + half);
    hg.lineTo(cx - half, cy);
    hg.closePath();
    hg.fillStyle = isAlly ? '#182b4c' : '#42181d';
    hg.fill();

    // Clipped upright character portrait inside the 45° diamond
    hg.save();
    hg.beginPath();
    hg.moveTo(cx, cy - half + 1.8);
    hg.lineTo(cx + half - 1.8, cy);
    hg.lineTo(cx, cy + half - 1.8);
    hg.lineTo(cx - half + 1.8, cy);
    hg.closePath();
    hg.clip();

    const img = portrait(u, false, u.hp / u.mhp < 0.3 ? 'hurt' : 'normal');
    if (img && img.width && img.height) {
      // Exact centered face crop (50% X, 18% Y) so EVERY unit's face sits dead-center inside the diamond!
      const sw = img.width;
      const sh = img.height;
      const crop = Math.min(sw, sh) * 0.72;
      const sx = (sw - crop) * 0.5;
      const sy = Math.max(0, Math.min(sh - crop, sh * 0.08));
      const dSize = half * 2.04;
      hg.drawImage(img, sx, sy, crop, crop, cx - dSize * 0.5, cy - dSize * 0.5, dSize, dSize);
    }
    hg.restore();

    // Crisp gilded inner diamond line
    hg.beginPath();
    hg.moveTo(cx, cy - half);
    hg.lineTo(cx + half, cy);
    hg.lineTo(cx, cy + half);
    hg.lineTo(cx - half, cy);
    hg.closePath();
    hg.strokeStyle = isSel ? '#fff4b8' : u.boss ? '#ffd974' : isAlly ? '#a2d0ff' : '#ff988e';
    hg.lineWidth = isSel ? 2.0 : 1.4;
    hg.stroke();

    // Independent top-left weapon type square badge positioned strictly OUTSIDE the diamond edge!
    const eqId = getEquippedWeaponId(u);
    const wObj = WP[eqId] || WP.iron_sword;
    const wType = (wObj && wObj.t) || 'sword';
    const wCol = (WT[wType] && WT[wType][1]) || '#5a6678';
    const bSz = Math.round(11.5 * scale);
    const bx = cx - half * 0.96;
    const by = cy - half * 0.96;
    hg.fillStyle = '#1f1b16';
    hg.fillRect(bx - bSz * 0.5 - 1, by - bSz * 0.5 - 1, bSz + 2, bSz + 2);
    hg.fillStyle = wCol;
    hg.globalAlpha = (isGrey ? 0.6 : 0.94);
    hg.fillRect(bx - bSz * 0.5, by - bSz * 0.5, bSz, bSz);
    hg.strokeStyle = '#e8cf90';
    hg.lineWidth = 1;
    hg.strokeRect(bx - bSz * 0.5, by - bSz * 0.5, bSz, bSz);
    drawWeaponGlyph(hg, wType, bx, by, bSz * 0.44);

    // Boss golden crown diamond pip at top tip
    if (u.boss) {
      hg.fillStyle = '#ffe078';
      hg.strokeStyle = '#5a3808';
      hg.lineWidth = 1.2;
      hg.beginPath();
      hg.moveTo(cx, cy - half - 9 * scale);
      hg.lineTo(cx + 4.5 * scale, cy - half - 4 * scale);
      hg.lineTo(cx, cy - half + 1 * scale);
      hg.lineTo(cx - 4.5 * scale, cy - half - 4 * scale);
      hg.closePath();
      hg.fill();
      hg.stroke();
    }

    hg.restore();
  }
}

/* 3D Enemy Aggro Warning Red Parabolic Arcs (FE3H signature crimson curves!) */
function createAggroLinesSystem(scene) {
  const group = new THREE.Group();
  group.renderOrder = 9;
  scene.add(group);

  let lastKey = '';
  let entries = [];

  const clear = () => {
    for (const item of entries) {
      group.remove(item.tube, item.core, item.pulse);
      item.tube.geometry.dispose();
      item.tube.material.dispose();
      item.core.geometry.dispose();
      item.core.material.dispose();
      item.pulse.geometry.dispose();
      item.pulse.material.dispose();
    }
    entries = [];
  };

  return {
    update(t) {
      const S = ctxState.S;
      if (!S || S.phase !== 'player' || (G3.combatCam && G3.combatCam.blend > 0.2)) {
        if (lastKey !== '') {
          clear();
          lastKey = '';
        }
        return;
      }

      // Determine the tile being threatened:
      // 1. In 'move' mode: hovered reachable tile if valid, otherwise selected unit's tile
      // 2. In 'target' mode: selected unit's current tile
      // 3. In 'idle' mode: if hovering a player unit, show who threatens them
      let tx = -1;
      let ty = -1;
      if (S.mode === 'move' && S.sel) {
        if (S.reachK && S.reachK.has(K(S.cur.x, S.cur.y))) {
          tx = S.cur.x;
          ty = S.cur.y;
        } else {
          tx = S.sel.x;
          ty = S.sel.y;
        }
      } else if (S.mode === 'target' && S.sel) {
        tx = S.sel.x;
        ty = S.sel.y;
      } else if (S.mode === 'idle') {
        const hovered = S.units.find((u) => u.hp > 0 && u.team === 'p' && u.x === S.cur.x && u.y === S.cur.y);
        if (hovered) {
          tx = hovered.x;
          ty = hovered.y;
        }
      }

      if (tx < 0) {
        if (lastKey !== '') {
          clear();
          lastKey = '';
        }
        return;
      }

      const foes = getThreateningEnemies(tx, ty);
      const key = `${tx},${ty}|${foes.map((e) => `${e.id}:${e.x},${e.y}`).join('|')}`;
      if (key !== lastKey) {
        clear();
        lastKey = key;
        const dx = tx + 0.5;
        const dz = ty + 0.5;
        const dy = Math.max(0, H(dx, dz)) + 0.52;

        for (let i = 0; i < foes.length; i++) {
          const e = foes[i];
          const ex = e.x + 0.5;
          const ez = e.y + 0.5;
          const ey = Math.max(0, H(ex, ez)) + 1.25;
          const span = Math.hypot(dx - ex, dz - ez);
          const peakH = Math.max(ey, dy) + clamp(1.25 + span * 0.34, 1.5, 4.2);

          // Graceful sideways curve offset when multiple enemies threaten the same tile
          const perpX = -(dz - ez) / Math.max(0.1, span);
          const perpZ = (dx - ex) / Math.max(0.1, span);
          const sideOff = ((i % 2 === 0 ? 1 : -1) * Math.floor((i + 1) / 2)) * 0.24;

          const p0 = new THREE.Vector3(ex, ey, ez);
          const p1 = new THREE.Vector3((ex + dx) * 0.5 + perpX * sideOff, peakH, (ez + dz) * 0.5 + perpZ * sideOff);
          const p2 = new THREE.Vector3(dx, dy, dz);
          const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);

          // Outer crimson glow tube
          const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.048, 8, false);
          const tubeMat = new THREE.MeshBasicMaterial({
            color: 0xff2b48,
            transparent: true,
            opacity: 0.68,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const tube = new THREE.Mesh(tubeGeo, tubeMat);
          tube.renderOrder = 9;

          // Bright rose-white inner filament
          const coreGeo = new THREE.TubeGeometry(curve, 28, 0.018, 6, false);
          const coreMat = new THREE.MeshBasicMaterial({
            color: 0xffd0da,
            transparent: true,
            opacity: 0.92,
            depthWrite: false,
          });
          const core = new THREE.Mesh(coreGeo, coreMat);
          core.renderOrder = 10;

          // Traveling danger spark bead racing along the curve from enemy -> player tile
          const pulseGeo = new THREE.SphereGeometry(0.085, 8, 8);
          const pulseMat = new THREE.MeshBasicMaterial({
            color: 0xffe4ea,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const pulse = new THREE.Mesh(pulseGeo, pulseMat);
          pulse.renderOrder = 11;

          group.add(tube, core, pulse);
          entries.push({ curve, tube, core, pulse, phase: i * 0.37 });
        }
      }

      // Animate flowing danger pulse along each red arc
      for (const item of entries) {
        const u = (t * 0.95 + item.phase) % 1;
        item.curve.getPoint(u, item.pulse.position);
        const s = 0.7 + 0.45 * Math.sin(u * Math.PI);
        item.pulse.scale.setScalar(s);
        item.tube.material.opacity = 0.56 + 0.2 * Math.sin(t * 5.2 + item.phase * 6);
      }
    },
    dispose() {
      clear();
      scene.remove(group);
    },
  };
}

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
  R.toneMapping = THREE.NeutralToneMapping;
  R.toneMappingExposure = 1.12;
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;

  const el = R.domElement;
  el.id = 'gl';
  box.insertBefore(el, cv.nextSibling);

  const hud = document.createElement('canvas');
  hud.id = 'hud';
  box.insertBefore(hud, el.nextSibling);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(th.fog, 0.0068);

  const cam = new THREE.PerspectiveCamera(34, 1.45, 0.1, 320);

  // Plan A High-Resolution Equirectangular Anime Skybox + PMREM Environment
  const env = setupAnimeSkybox(R, scene, ctxState.CH.theme || 'grass', {
    envIntensity: 0.68,
    skyRadius: 185,
    skyCenter: new THREE.Vector3(cols / 2, 0, rows / 2),
  });
  if (env.skyDome) env.skyDome.rotation.y = Math.PI * 0.5;

  // NaN-Safe EffectComposer Post-Processing Pipeline
  const { composer, bloom: bloomPass } = createSafeBloomComposer(R, scene, cam, {
    width: 800,
    height: 550,
    strength: 0.18,
    radius: 0.42,
    threshold: 0.88,
  });

  // Crisp Fire Emblem Daylight 3-Point Lighting
  const hemi = new THREE.HemisphereLight(th.hemiSky || 0xf4faff, th.hemiGround || 0x728a62, 1.32);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(th.sunColor || 0xfff7e6, Math.min(2.2, (th.sunIntensity || 2.4) * 0.88));
  sun.position.set(cols * 0.18 - 10, 22, rows * 0.15 - 8);
  sun.target.position.set(cols / 2, 0, rows / 2);
  sun.castShadow = true;
  const shadowSpan = Math.max(cols, rows) * 0.88;
  Object.assign(sun.shadow.camera, {
    left: -shadowSpan,
    right: shadowSpan,
    top: shadowSpan,
    bottom: -shadowSpan,
    near: 1,
    far: 75,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const rim = new THREE.DirectionalLight(th.rimColor || 0xaad4ff, 0.78);
  rim.position.set(cols + 12, 12, rows + 12);
  scene.add(rim);

  // Seamless Extended Natural PBR Terrain & Water
  const terrain = buildTerrain3D(scene, R);
  const picks = [terrain.ground];

  // Tactical Grid Overlay Mesh conforming cleanly to playable terrain height
  const ovc = document.createElement('canvas');
  ovc.width = cols * TS;
  ovc.height = rows * TS;
  const ovg = ovc.getContext('2d');
  const ovTex = new THREE.CanvasTexture(ovc);
  ovTex.colorSpace = THREE.SRGBColorSpace;
  const ov = new THREE.Mesh(
    terrain.playGeo,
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

  // Medieval 3D Props (castle walls, bridges, watchtowers, villages, trees, ruins, throne + outer natural landscape!)
  const props = buildProps3D(scene, picks);

  // Atmospheric Weather Particles
  const weather = buildWeather3D(scene);

  // 3D Articulated & GLB-ready Character Manager
  const chars = new Character3DManager(scene, picks);

  // Fire Emblem Close-Up 3D Combat Camera & Spatial VFX
  const combatCam = new CombatCamera3D(scene);

  // Fire Emblem Three Houses Enemy Aggro Warning Red Parabolic Arcs
  const aggro = createAggroLinesSystem(scene);

  const defTarget = getDefaultCameraTarget();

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
    aggro,
    yaw: DEFAULT_YAW,
    yawT: DEFAULT_YAW,
    pitch: DEFAULT_PITCH,
    pitchT: DEFAULT_PITCH,
    dist: 0,
    distT: 0,
    tgt: defTarget.clone(),
    camTargetT: defTarget.clone(),
    keysHeld: new Set(),
    ray: new THREE.Raycaster(),
    picks,
    lastFrameTime: performance.now() / 1000,
  });

  const ro = new ResizeObserver(size3D);
  ro.observe(box);
  G3.ro = ro;
  size3D();
  // Default comfortable Fire Emblem tactical zoom distance (airy, spacious view of 22x15 battlefield!)
  G3.dist = G3.distT = clamp(G3.fit * 0.64, 12.5, 19.5);
  // Immediately position camera cleanly on frame 0
  camUpdate(1);
}

export function reset3D() {
  if (!G3.ok) return;
  G3.ro && G3.ro.disconnect();
  G3.chars && G3.chars.dispose();
  G3.combatCam && G3.combatCam.dispose();
  G3.aggro && G3.aggro.dispose();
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
  G3.fit = clamp((span * 1.38 * 1.45) / (w / h), 18, 44);
}

export function getPanBounds() {
  const cols = ctxState.COLS || 16;
  const rows = ctxState.ROWS || 11;
  return {
    minX: -1.5,
    maxX: cols + 1.5,
    minZ: -1.5,
    maxZ: rows + 1.5,
  };
}

export function panCamera3D(dx, dy) {
  if (!G3.ok) return;
  const speed = (G3.dist / Math.max(300, G3.h || 600)) * 1.15;
  const cy = Math.cos(G3.yaw);
  const sy = Math.sin(G3.yaw);
  // Screen-right = (cos(yaw), -sin(yaw)), screen-down (forward-back along ground) = (sin(yaw), cos(yaw))
  const moveX = -(dx * cy + dy * sy) * speed;
  const moveZ = -(-dx * sy + dy * cy) * speed;
  const b = getPanBounds();
  G3.camTargetT.x = clamp(G3.camTargetT.x + moveX, b.minX, b.maxX);
  G3.camTargetT.z = clamp(G3.camTargetT.z + moveZ, b.minZ, b.maxZ);
}

export function orbitCamera3D(dx, dy) {
  if (!G3.ok) return;
  // Smooth 360° unbounded horizontal orbit + vertical pitch (22°–72°)
  G3.yawT -= dx * 0.0068;
  G3.pitchT = clamp(G3.pitchT + dy * 0.0052, MIN_PITCH, MAX_PITCH);
}

export function zoomCamera3D(deltaY) {
  if (!G3.ok) return;
  const factor = Math.exp(clamp(deltaY, -160, 160) * 0.00125);
  G3.distT = clamp(G3.distT * factor, 6.2, G3.fit * 1.38);
}

export function resetCamera3D() {
  if (!G3.ok) return;
  G3.yawT = DEFAULT_YAW;
  G3.pitchT = DEFAULT_PITCH;
  G3.distT = clamp(G3.fit * 0.72, 13.5, 25.0);
  G3.camTargetT.copy(getDefaultCameraTarget());
}

export function focusCameraOn3D(wx, wz) {
  if (!G3.ok) return false;
  const dist = Math.hypot(G3.camTargetT.x - wx, G3.camTargetT.z - wz);
  if (dist < 3.6) return false;
  const b = getPanBounds();
  G3.camTargetT.set(clamp(wx, b.minX, b.maxX), 0, clamp(wz, b.minZ, b.maxZ));
  return true;
}

export function setCameraKey(key, pressed) {
  if (!G3.ok || !G3.keysHeld) return;
  if (pressed) G3.keysHeld.add(key);
  else G3.keysHeld.delete(key);
}

function camUpdate(dt) {
  // Keyboard smooth damped WASD pan + Q/E 360° orbit
  if (G3.keysHeld && G3.keysHeld.size > 0 && (!G3.combatCam || !G3.combatCam.active)) {
    const panSpd = (G3.dist * 0.62) * dt;
    const cy = Math.cos(G3.yaw);
    const sy = Math.sin(G3.yaw);
    let forward = 0;
    let right = 0;
    if (G3.keysHeld.has('w')) forward += 1;
    if (G3.keysHeld.has('s')) forward -= 1;
    if (G3.keysHeld.has('d')) right += 1;
    if (G3.keysHeld.has('a')) right -= 1;
    if (forward || right) {
      const len = Math.hypot(forward, right);
      forward /= len;
      right /= len;
      const b = getPanBounds();
      G3.camTargetT.x = clamp(G3.camTargetT.x + (right * cy - forward * sy) * panSpd, b.minX, b.maxX);
      G3.camTargetT.z = clamp(G3.camTargetT.z + (-right * sy - forward * cy) * panSpd, b.minZ, b.maxZ);
    }
    if (G3.keysHeld.has('q')) G3.yawT += 1.65 * dt;
    if (G3.keysHeld.has('e')) G3.yawT -= 1.65 * dt;
  }

  // Smooth critically-damped inertia interpolation (ZERO hover-tracking!)
  const damp = 1 - Math.exp(-10 * dt);
  G3.yaw += (G3.yawT - G3.yaw) * damp;
  G3.pitch += (G3.pitchT - G3.pitch) * damp;
  G3.dist += (G3.distT - G3.dist) * damp;
  G3.tgt.lerp(G3.camTargetT, damp);

  // Subtle ground elevation follow under camera target
  const targetY = Math.max(0, H(G3.tgt.x, G3.tgt.z)) * 0.45;
  const lookAt = new THREE.Vector3(G3.tgt.x, targetY, G3.tgt.z);

  const cosP = Math.cos(G3.pitch);
  const sinP = Math.sin(G3.pitch);
  const tacticalPos = new THREE.Vector3(
    lookAt.x + Math.sin(G3.yaw) * cosP * G3.dist,
    lookAt.y + sinP * G3.dist,
    lookAt.z + Math.cos(G3.yaw) * cosP * G3.dist
  );

  G3.combatCam.applyToCamera(G3.cam, tacticalPos, lookAt, dt);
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

  // Update tactical overlay texture (move/attack tiles + luminous yellow path arrow)
  const g = G3.ovg;
  g.clearRect(0, 0, ctxState.COLS * TS, ctxState.ROWS * TS);
  drawOverlay(g);
  G3.ovTex.needsUpdate = true;

  // Update animated water, props, weather, 3D characters, 3D aggro warning arcs, and combat VFX
  G3.terrain.update(T);
  G3.props.update(T, dt);
  G3.weather.update(T);
  G3.chars.update(T, G3.combatCam.blend > 0.25, G3.cam, G3.combatCam.duelIds);
  G3.aggro.update(T);
  G3.combatCam.updateVFX(dt);

  if (G3.composer) {
    G3.composer.render();
  } else {
    G3.R.render(G3.scene, G3.cam);
  }

  // Draw crisp Retina 2D HUD overlay: FE3H Diamond Unit Badges, Combat FX, Floaters & Screen Flash
  const hg = G3.hg;
  hg.clearRect(0, 0, G3.w, G3.h);
  {
    const c = proj3D(ctxState.COLS / 2, 0, ctxState.ROWS / 2);
    const d = proj3D(ctxState.COLS / 2 + 1, 0, ctxState.ROWS / 2);
    G3.ppx = c && d ? Math.hypot(d.x - c.x, d.y - c.y) / TS : 1;
  }

  // Fire Emblem Three Houses overhead diamond portrait badges
  drawUnitDiamondBadges(hg);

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
    return proj3D(tx + 0.5, Math.max(0, H(tx + 0.5, ty + 0.5)) + 1.45, ty + 0.5);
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
      // Only return playable battlefield tiles (outer extended terrain acts as natural air-wall)
      const tx = Math.floor(h.point.x);
      const tz = Math.floor(h.point.z);
      if (tx >= 0 && tx < ctxState.COLS && tz >= 0 && tz < ctxState.ROWS) {
        return { x: tx, y: tz };
      }
      return {
        x: clamp(tx, 0, ctxState.COLS - 1),
        y: clamp(tz, 0, ctxState.ROWS - 1),
      };
    }
  }
  return null;
}

export function getPanLimits() {
  return {
    maxX: Math.max(6, ctxState.COLS * 0.55),
    maxZ: Math.max(5, ctxState.ROWS * 0.55),
  };
}
