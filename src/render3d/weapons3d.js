import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import assetManifest from 'virtual:asset-manifest';
import { WP } from '../../data/weapons.js';
import { getAnimeToonRamp } from './animeFx.js';

/* WeaponAttachmentSystem — Sculpted Meshy 3D Anime Weapons + Plan A Cel-Shading + Forge Aura
 * Loads 5 sculpted, Draco-compressed Japanese anime 3D weapon GLBs from `public/assets/models/weapons/`:
 *   - weapon_sword.glb (longsword / Oath Frostscar / steel / silver)
 *   - weapon_lance.glb (royal knight halberd lance)
 *   - weapon_axe.glb   (gothic double-crescent battle axe / hammer)
 *   - weapon_bow.glb   (ornate recurve ranger longbow)
 *   - weapon_staff.glb (cleric dawn-seal sunburst staff / arcane mage staff)
 * Normalizes each weapon so y=0 sits dead-center on the leather grip inside the curled 5-finger fist!
 */

const RIGHT_HAND_BONE_NAMES = [
  'mixamorigRightHand',
  'mixamorig:RightHand',
  'RightHand',
  'hand_r',
  'Hand_R',
  'Right_Hand',
  'r_hand',
  'Bip01_R_Hand',
  'rightHandAnchor',
];

const LEFT_HAND_BONE_NAMES = [
  'mixamorigLeftHand',
  'mixamorig:LeftHand',
  'LeftHand',
  'hand_l',
  'Hand_L',
  'Left_Hand',
  'l_hand',
  'Bip01_L_Hand',
  'leftHandAnchor',
];

const availableWeaponModels = new Set(assetManifest.weaponModels || []);
const weaponGlbCache = new Map();
const weaponInFlight = new Map();
let sharedWeaponLoader = null;

function getWeaponLoader() {
  if (!sharedWeaponLoader) {
    sharedWeaponLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('assets/draco/');
    sharedWeaponLoader.setDRACOLoader(draco);
  }
  return sharedWeaponLoader;
}

/* Exact target length (meters) and grip fraction from bottom (0=bottom, 1=top) for each sculpted Meshy GLB */
const WEAPON_GLB_SPEC = {
  weapon_sword: { targetLen: 1.12, gripFrac: 0.145, flipY: true, bladeStart: 0.16, bladeEnd: 0.96 },
  weapon_lance: { targetLen: 2.12, gripFrac: 0.42, flipY: false, bladeStart: 0.85, bladeEnd: 1.24 },
  weapon_axe: { targetLen: 1.3, gripFrac: 0.31, flipY: false, bladeStart: 0.56, bladeEnd: 0.9 },
  weapon_bow: { targetLen: 1.26, gripFrac: 0.5, flipY: false, bladeStart: -0.55, bladeEnd: 0.55 },
  weapon_staff: { targetLen: 1.72, gripFrac: 0.43, flipY: false, bladeStart: 0.68, bladeEnd: 0.98 },
};

function resolveWeaponGlbId(weaponId) {
  const wp = WP[weaponId] || WP.iron_sword;
  if (wp.t === 'lance') return 'weapon_lance';
  if (wp.t === 'axe') return 'weapon_axe';
  if (wp.t === 'bow') return 'weapon_bow';
  if (wp.t === 'staff' || wp.t === 'anima' || wp.t === 'light') return 'weapon_staff';
  return 'weapon_sword';
}

/* Quality-tier material tint & subtle emissive shimmer over the sculpted Meshy textures */
function resolveTierTint(weaponId, wp) {
  if (weaponId === 'oath_frostscar' || weaponId === 'rapier') {
    return { tint: 0xdff4ff, em: 0x6ec8ff, emI: 0.26 };
  }
  if (weaponId && weaponId.startsWith('silver_')) {
    return { tint: 0xf4f8ff, em: 0xb8d4ff, emI: 0.2 };
  }
  if (weaponId && weaponId.startsWith('steel_')) {
    return { tint: 0xe6eef6, em: 0x000000, emI: 0.12 };
  }
  if (weaponId === 'thunder' || weaponId === 'elthunder') {
    return { tint: 0xdcf4ff, em: 0x60c8ff, emI: 0.34 };
  }
  if (wp && wp.t === 'anima') {
    return { tint: 0xffe4cc, em: 0xff8040, emI: 0.28 };
  }
  if (wp && (wp.t === 'light' || wp.t === 'staff')) {
    return { tint: 0xfff8e2, em: 0xffe088, emI: 0.24 };
  }
  return { tint: 0xffffff, em: 0x000000, emI: 0.14 };
}

export async function loadWeaponGlb(glbId) {
  if (weaponGlbCache.has(glbId)) return weaponGlbCache.get(glbId);
  if (!availableWeaponModels.has(glbId)) {
    weaponGlbCache.set(glbId, null);
    return null;
  }
  if (weaponInFlight.has(glbId)) return weaponInFlight.get(glbId);
  const p = getWeaponLoader()
    .loadAsync(`assets/models/weapons/${glbId}.glb`)
    .then((gltf) => {
      weaponGlbCache.set(glbId, gltf.scene);
      return gltf.scene;
    })
    .catch(() => {
      weaponGlbCache.set(glbId, null);
      return null;
    })
    .finally(() => weaponInFlight.delete(glbId));
  weaponInFlight.set(glbId, p);
  return p;
}

/* Preload all 5 compact Meshy weapon GLBs (~1.1MB total) in background so swapping is instantaneous! */
export function preloadWeaponModels() {
  return Promise.all(Object.keys(WEAPON_GLB_SPEC).map((id) => loadWeaponGlb(id)));
}

function addEnchantmentAura(weaponGroup, upgradeLevel, bladeYStart, bladeYEnd, weaponType) {
  if (!upgradeLevel || upgradeLevel <= 0) return;

  const auraColors = {
    1: { core: 0x9cd4ff, glow: 0x6ab4ff, count: 4 },
    2: { core: 0xffe28a, glow: 0xffb84a, count: 8 },
    3: { core: 0xb8f0ff, glow: 0x5ae2ff, count: 12 },
  };
  const cfg = { ...(auraColors[Math.min(3, upgradeLevel)] || auraColors[1]) };
  if (weaponType === 'anima') {
    cfg.core = upgradeLevel >= 3 ? 0xffc66e : 0xff8a3c;
    cfg.glow = 0xff5a1f;
  } else if (weaponType === 'light' || weaponType === 'staff') {
    cfg.core = 0xfff3b8;
    cfg.glow = 0xffd25a;
  }

  const auraGroup = new THREE.Group();
  auraGroup.name = 'weaponEnchantAura';

  const len = Math.max(0.18, bladeYEnd - bladeYStart);
  const sheathGeo = new THREE.CylinderGeometry(0.012 + upgradeLevel * 0.003, 0.016 + upgradeLevel * 0.004, len, 8, 1, true);
  const sheathMat = new THREE.MeshBasicMaterial({
    color: cfg.glow,
    transparent: true,
    opacity: 0.14 + upgradeLevel * 0.06,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sheath = new THREE.Mesh(sheathGeo, sheathMat);
  sheath.position.y = (bladeYStart + bladeYEnd) * 0.5;
  auraGroup.add(sheath);

  const motes = [];
  const moteGeo = new THREE.OctahedronGeometry(0.012 + upgradeLevel * 0.002, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: cfg.core,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (let i = 0; i < cfg.count; i++) {
    const m = new THREE.Mesh(moteGeo, moteMat);
    const phase = (i / cfg.count) * Math.PI * 2;
    const rad = 0.048 + (i % 3) * 0.024;
    const yFrac = i / cfg.count;
    m.position.set(Math.cos(phase) * rad, bladeYStart + yFrac * len, Math.sin(phase) * rad);
    auraGroup.add(m);
    motes.push({ mesh: m, phase, rad, yFrac, speed: 2.2 + (i % 3) * 0.8 });
  }

  auraGroup.userData = {
    isEnchantAura: true,
    sheath,
    sheathMat,
    baseOpacity: 0.16 + upgradeLevel * 0.08,
    motes,
    yStart: bladeYStart,
    len,
    upgradeLevel,
  };
  weaponGroup.add(auraGroup);
  weaponGroup.userData.enchantAura = auraGroup;
}

/* Clone, normalize (y=0 at exact grip center), cel-shade & add crisp manga outline to a sculpted Meshy weapon GLB */
function buildSculptedGlbWeapon(templateScene, glbId, weaponId, upgradeLevel) {
  const wp = WP[weaponId] || WP.iron_sword;
  const spec = WEAPON_GLB_SPEC[glbId] || WEAPON_GLB_SPEC.weapon_sword;
  const tier = resolveTierTint(weaponId, wp);
  const ramp = getAnimeToonRamp();

  const root = new THREE.Group();
  root.name = `weapon_${weaponId}`;

  const clone = templateScene.clone(true);
  if (spec.flipY) clone.rotation.z = Math.PI;
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const rawLen = Math.max(0.01, box.max.y - box.min.y);
  const scale = spec.targetLen / rawLen;
  const cx = (box.min.x + box.max.x) * 0.5;
  const cz = (box.min.z + box.max.z) * 0.5;
  const gripY = box.min.y + rawLen * spec.gripFrac;

  clone.scale.setScalar(scale);
  clone.position.set(-cx * scale, -gripY * scale, -cz * scale);

  // Plan A Cel-Shading + fine crisp inverted-hull anime outline
  const outlineMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#231a2e'),
    side: THREE.BackSide,
    depthWrite: true,
  });
  const outlineWidth = rawLen * 0.0024;
  outlineMat.customProgramCacheKey = () => `wp_outline_v2_${outlineWidth.toFixed(5)}`;
  outlineMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWpOutW = { value: outlineWidth };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWpOutW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * uWpOutW;');
  };

  const targets = [];
  clone.traverse((o) => {
    if (!o.isMesh || o.userData._isAnimeOutline) return;
    o.castShadow = true;
    o.receiveShadow = false;
    targets.push(o);
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const nextMats = mats.map((orig) => {
      const toon = new THREE.MeshToonMaterial({
        color: new THREE.Color(tier.tint),
        map: orig.map || null,
        gradientMap: ramp,
        emissive: new THREE.Color(tier.em || 0xffffff),
        emissiveMap: tier.em ? null : orig.map || null,
        emissiveIntensity: tier.emI,
        side: orig.side ?? THREE.FrontSide,
      });
      return toon;
    });
    o.material = Array.isArray(o.material) ? nextMats : nextMats[0];
  });

  for (const m of targets) {
    if (!m.geometry) continue;
    const out = new THREE.Mesh(m.geometry, outlineMat);
    out.userData._isAnimeOutline = true;
    out.position.copy(m.position);
    out.quaternion.copy(m.quaternion);
    out.scale.copy(m.scale);
    out.castShadow = false;
    out.receiveShadow = false;
    if (m.parent) m.parent.add(out);
  }

  root.add(clone);
  addEnchantmentAura(root, upgradeLevel, spec.bladeStart, spec.bladeEnd, wp.t);
  return root;
}

/* Lightweight instant fallback silhouette used ONLY during the first ~40ms before GLB cache populates */
export function buildDetailedWeapon3D(weaponId = 'iron_sword', upgradeLevel = 0) {
  const glbId = resolveWeaponGlbId(weaponId);
  const cached = weaponGlbCache.get(glbId);
  if (cached) {
    return buildSculptedGlbWeapon(cached, glbId, weaponId, upgradeLevel);
  }
  const g = new THREE.Group();
  g.name = `weapon_placeholder_${weaponId}`;
  return g;
}

export class WeaponAttachmentSystem {
  static findRightHandSocket(rootObj) {
    if (!rootObj) return null;
    let exact = null;
    let fuzzy = null;
    rootObj.traverse((o) => {
      if (exact) return;
      const n = o.name || '';
      if (RIGHT_HAND_BONE_NAMES.includes(n)) {
        exact = o;
      } else if (!fuzzy && (o.isBone || o.isGroup) && /right.?hand|hand.?r\b|r.?hand/i.test(n) && !/thumb|index|middle|ring|pinky/i.test(n)) {
        fuzzy = o;
      }
    });
    return exact || fuzzy;
  }

  static findLeftHandSocket(rootObj) {
    if (!rootObj) return null;
    let exact = null;
    let fuzzy = null;
    rootObj.traverse((o) => {
      if (exact) return;
      const n = o.name || '';
      if (LEFT_HAND_BONE_NAMES.includes(n)) {
        exact = o;
      } else if (!fuzzy && (o.isBone || o.isGroup) && /left.?hand|hand.?l\b|l.?hand/i.test(n) && !/thumb|index|middle|ring|pinky/i.test(n)) {
        fuzzy = o;
      }
    });
    return exact || fuzzy;
  }

  static _clearSocketWeapons(socket) {
    if (!socket) return;
    for (let i = socket.children.length - 1; i >= 0; i--) {
      if (socket.children[i].userData && socket.children[i].userData.isAttachedWeapon) {
        const old = socket.children[i];
        socket.remove(old);
      }
    }
  }

  static _orientWeaponOnSocket(wpMesh, rootObj, socket, wp, useLeft, opts) {
    const isGlbBone = !!socket.isBone;
    if (isGlbBone) {
      rootObj.updateMatrixWorld(true);
      const worldScale = new THREE.Vector3(1, 1, 1);
      socket.getWorldScale(worldScale);
      const rootScale = new THREE.Vector3(1, 1, 1);
      rootObj.getWorldScale(rootScale);
      const relScale = worldScale.y > 0.0001 ? rootScale.y / worldScale.y : 1;
      wpMesh.scale.setScalar((opts.scale || 1.0) * relScale);

      // Exact Mixamo hand palm hollow grip alignment!
      // RightHand local: +Y along fingers, -X into palm hollow, +Z thumb side -> blade exits cleanly out thumb/index side!
      if (useLeft) {
        // Recurve Bow held cleanly vertical in curled LeftHand
        wpMesh.position.set(0.024 * relScale, 0.09 * relScale, 0.006 * relScale);
        wpMesh.rotation.set(1.52, Math.PI * 0.5, -0.06);
      } else if (wp.t === 'lance') {
        // Royal Knight Lance held proudly upright / angled slightly forward-right!
        wpMesh.position.set(-0.024 * relScale, 0.092 * relScale, 0.005 * relScale);
        wpMesh.rotation.set(1.48, 0.0, -0.06);
      } else if (wp.t === 'staff' || wp.t === 'anima' || wp.t === 'light') {
        // Dawn-Seal Staff held gracefully upright
        wpMesh.position.set(-0.024 * relScale, 0.092 * relScale, 0.005 * relScale);
        wpMesh.rotation.set(1.48, 0.0, -0.04);
      } else if (wp.t === 'axe') {
        // Gothic Battle Axe angled cleanly down-forward with broad blade facing forward!
        wpMesh.position.set(-0.024 * relScale, 0.092 * relScale, 0.006 * relScale);
        wpMesh.rotation.set(1.42, Math.PI * 0.5, 0.04);
      } else {
        // Ornate Knight Longsword angled heroically down-right (matching Fire Emblem Three Houses stance!)
        wpMesh.position.set(-0.024 * relScale, 0.092 * relScale, 0.006 * relScale);
        wpMesh.rotation.set(1.38, Math.PI * 0.5, 0.04);
      }
    } else {
      wpMesh.scale.setScalar(opts.scale || 1.0);
      wpMesh.rotation.set(Math.PI * 0.36, 0, 0);
    }
    if (opts.offset) wpMesh.position.add(opts.offset);
  }

  static attach(rootObj, weaponId, upgradeLevel = 0, opts = {}) {
    const rightSocket = WeaponAttachmentSystem.findRightHandSocket(rootObj);
    const leftSocket = WeaponAttachmentSystem.findLeftHandSocket(rootObj);
    WeaponAttachmentSystem._clearSocketWeapons(rightSocket);
    WeaponAttachmentSystem._clearSocketWeapons(leftSocket);

    const wp = WP[weaponId] || WP.iron_sword;
    const useLeft = wp.t === 'bow' && leftSocket && leftSocket.isBone;
    const socket = useLeft ? leftSocket : rightSocket;
    if (!socket) return null;

    const glbId = resolveWeaponGlbId(weaponId);
    const holder = new THREE.Group();
    holder.userData.isAttachedWeapon = true;
    holder.userData.weaponId = weaponId;
    holder.userData.upgradeLevel = upgradeLevel;
    const token = Symbol('wpAttach');
    socket.userData._wpAttachToken = token;

    WeaponAttachmentSystem._orientWeaponOnSocket(holder, rootObj, socket, wp, useLeft, opts);
    socket.add(holder);

    const populate = (templateScene) => {
      if (!templateScene || socket.userData._wpAttachToken !== token || !holder.parent) return;
      const sculpted = buildSculptedGlbWeapon(templateScene, glbId, weaponId, upgradeLevel);
      holder.add(sculpted);
      holder.userData.enchantAura = sculpted.userData.enchantAura || null;
    };

    const cached = weaponGlbCache.get(glbId);
    if (cached) {
      populate(cached);
    } else {
      loadWeaponGlb(glbId).then((tpl) => populate(tpl));
    }

    return holder;
  }

  static updateAura(weaponObj, t) {
    if (!weaponObj || !weaponObj.userData || !weaponObj.userData.enchantAura) return;
    const aura = weaponObj.userData.enchantAura;
    const u = aura.userData;
    if (!u) return;
    u.sheathMat.opacity = u.baseOpacity * (0.75 + 0.35 * Math.sin(t * 5.2));
    for (const m of u.motes) {
      const a = m.phase + t * m.speed;
      const yLoop = (m.yFrac + t * 0.45) % 1;
      m.mesh.position.set(Math.cos(a) * m.rad, u.yStart + yLoop * u.len, Math.sin(a) * m.rad);
      m.mesh.rotation.y = a * 2;
      m.mesh.rotation.x = t * 3;
      const s = 0.7 + 0.45 * Math.sin(yLoop * Math.PI);
      m.mesh.scale.setScalar(s);
    }
  }
}
