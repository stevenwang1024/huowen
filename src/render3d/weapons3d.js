import * as THREE from 'three';
import { WP } from '../../data/weapons.js';
import { getAnimeToonRamp } from './animeFx.js';

/* WeaponAttachmentSystem
 * High-detail multi-part 3D weapons scaled to 1:1 realistic 7.5-head character proportions (~1.82m tall).
 * Supports skeletal right-hand bone attachment (Mixamo / generic GLB / procedural anchor)
 * and dynamic +1/+2/+3 forge enchantment aura & particle motes.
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

/* Plan A Japanese Cel-Shaded Weapon Materials (crisp toon shading + zero oily PBR glare) */
function matMetal(color, _roughness = 0.24, _metalness = 0.88, opts = {}) {
  return new THREE.MeshToonMaterial({
    color: new THREE.Color(color),
    gradientMap: getAnimeToonRamp(),
    emissive: new THREE.Color(opts.emissive || color),
    emissiveIntensity: opts.emissive ? (opts.emissiveIntensity ?? 0.5) : 0.14,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function matCraft(color, _roughness = 0.72, _metalness = 0.08, opts = {}) {
  return new THREE.MeshToonMaterial({
    color: new THREE.Color(color),
    gradientMap: getAnimeToonRamp(),
    emissive: new THREE.Color(opts.emissive || color),
    emissiveIntensity: opts.emissive ? (opts.emissiveIntensity ?? 0.35) : 0.1,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function addWeaponAnimeOutline(weaponGroup) {
  const outlineMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#231a2e'),
    side: THREE.BackSide,
    depthWrite: true,
  });
  const meshes = [];
  weaponGroup.traverse((o) => {
    if (o.isMesh && !o.userData.isEnchantAura && !o.userData._isAnimeOutline) meshes.push(o);
  });
  for (const m of meshes) {
    if (!m.geometry) continue;
    const out = new THREE.Mesh(m.geometry, outlineMat);
    out.userData._isAnimeOutline = true;
    out.position.copy(m.position);
    out.quaternion.copy(m.quaternion);
    out.scale.copy(m.scale).multiplyScalar(1.07);
    out.castShadow = false;
    out.receiveShadow = false;
    if (m.parent) m.parent.add(out);
  }
}

function addEnchantmentAura(weaponGroup, upgradeLevel, bladeYStart, bladeYEnd, weaponType) {
  if (!upgradeLevel || upgradeLevel <= 0) return;

  const auraColors = {
    1: { core: 0x9cd4ff, glow: 0x6ab4ff, intensity: 0.7, count: 4 },
    2: { core: 0xffe28a, glow: 0xffb84a, intensity: 1.25, count: 8 },
    3: { core: 0xb8f0ff, glow: 0x5ae2ff, intensity: 1.9, count: 12 },
  };
  const cfg = auraColors[Math.min(3, upgradeLevel)] || auraColors[1];
  if (weaponType === 'anima') {
    cfg.core = upgradeLevel >= 3 ? 0xffc66e : 0xff8a3c;
    cfg.glow = 0xff5a1f;
  } else if (weaponType === 'light' || weaponType === 'staff') {
    cfg.core = 0xfff3b8;
    cfg.glow = 0xffd25a;
  }

  const auraGroup = new THREE.Group();
  auraGroup.name = 'weaponEnchantAura';

  // Delicate luminous energy sheath hugging the blade (keeps crisp metallic blade silhouette visible!)
  const len = Math.max(0.18, bladeYEnd - bladeYStart);
  const sheathGeo = new THREE.CylinderGeometry(0.01 + upgradeLevel * 0.003, 0.015 + upgradeLevel * 0.004, len, 8, 1, true);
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

  // Orbiting enchanted sword-spirit particles
  const motes = [];
  const moteGeo = new THREE.OctahedronGeometry(0.011 + upgradeLevel * 0.002, 0);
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
    const rad = 0.045 + (i % 3) * 0.024;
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

export function buildDetailedWeapon3D(weaponId = 'iron_sword', upgradeLevel = 0) {
  const wp = WP[weaponId] || WP.iron_sword;
  const g = new THREE.Group();
  g.name = `weapon_${weaponId}`;

  const ironMat = matMetal('#aeb8c4', 0.34, 0.8);
  const steelMat = matMetal('#d4dfec', 0.22, 0.9);
  const silverMat = matMetal('#eef5ff', 0.14, 0.95, { emissive: '#6a8ab8', emissiveIntensity: 0.12 });
  const darkIronMat = matMetal('#4d5561', 0.42, 0.78);
  const goldMat = matMetal('#e6be58', 0.22, 0.92);
  const bronzeMat = matMetal('#b58246', 0.34, 0.82);
  const leatherMat = matCraft('#4a2d1b', 0.82, 0.05);
  const woodMat = matCraft('#6e4826', 0.78, 0.04);
  const darkWoodMat = matCraft('#442c18', 0.84, 0.04);

  let bladeStart = 0.14;
  let bladeEnd = 0.96;

  if (wp.t === 'sword') {
    const isOath = weaponId === 'oath_frostscar' || weaponId === 'rapier';
    const isSilver = weaponId === 'silver_sword';
    const isSteel = weaponId === 'steel_sword';
    const bladeMat = isOath
      ? matMetal('#e2f2ff', 0.12, 0.96, { emissive: '#56b4ff', emissiveIntensity: 0.32 })
      : isSilver
        ? silverMat
        : isSteel
          ? steelMat
          : ironMat;
    const guardMat = isOath || isSilver ? goldMat : isSteel ? darkIronMat : bronzeMat;

    // Pommel + tactile leather-wrapped hilt grip (sized to fill curled 5-finger fist cleanly)
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), guardMat);
    pommel.position.y = -0.155;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.023, 0.24, 10), leatherMat);
    grip.position.y = -0.02;
    g.add(pommel, grip);

    // Ornate crossguard
    if (isOath) {
      const guardCore = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.036, 0.042), goldMat);
      guardCore.position.y = 0.1;
      g.add(guardCore);
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.11, 4), goldMat);
        wing.position.set(sx * 0.11, 0.13, 0);
        wing.rotation.z = -sx * 0.88;
        g.add(wing);
      }
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.028, 0),
        matMetal('#7ce8ff', 0.1, 0.2, { emissive: '#48c8ff', emissiveIntensity: 1.5 })
      );
      gem.position.set(0, 0.105, 0.022);
      g.add(gem);
    } else {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(isSilver ? 0.22 : 0.19, 0.03, 0.036), guardMat);
      guard.position.y = 0.095;
      g.add(guard);
    }

    // Tapered double-edged blade + fuller + sharp point
    const bLen = isOath ? 0.86 : isSilver ? 0.84 : isSteel ? 0.8 : 0.74;
    const bW = isOath ? 0.048 : isSteel ? 0.062 : 0.054;
    const bladeGeo = new THREE.BoxGeometry(bW, bLen, 0.014);
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.y = 0.11 + bLen * 0.5;
    // Central ridge / frost rune fuller
    const fuller = new THREE.Mesh(
      new THREE.BoxGeometry(bW * 0.34, bLen * 0.82, 0.019),
      isOath
        ? matMetal('#78d8ff', 0.15, 0.4, { emissive: '#38b4ff', emissiveIntensity: 1.25 })
        : darkIronMat
    );
    fuller.position.y = 0.11 + bLen * 0.45;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(bW * 0.52, 0.14, 4), bladeMat);
    tip.position.y = 0.11 + bLen + 0.07;
    tip.rotation.y = Math.PI / 4;
    tip.scale.set(1, 1, 0.32);
    g.add(blade, fuller, tip);

    bladeStart = 0.12;
    bladeEnd = 0.12 + bLen + 0.12;
  } else if (wp.t === 'lance') {
    const isSilver = weaponId === 'silver_lance';
    const isSteel = weaponId === 'steel_lance' || weaponId === 'heavy_spear';
    const headMat = isSilver ? silverMat : isSteel ? steelMat : ironMat;

    const butt = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.09, 6), darkIronMat);
    butt.position.y = -0.68;
    butt.rotation.x = Math.PI;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 1.82, 8), isSilver ? darkWoodMat : woodMat);
    shaft.position.y = 0.22;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.08, 8), isSilver || isSteel ? goldMat : bronzeMat);
    collar.position.y = 1.14;

    // Winged spearhead
    const head = new THREE.Mesh(new THREE.ConeGeometry(isSteel ? 0.068 : 0.055, 0.38, 4), headMat);
    head.position.y = 1.36;
    head.rotation.y = Math.PI / 4;
    head.scale.set(1, 1, 0.45);
    g.add(butt, shaft, collar, head);

    if (isSteel || isSilver) {
      const flange = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.028, 0.022), goldMat);
      flange.position.y = 1.18;
      g.add(flange);
      const pennant = new THREE.Mesh(
        new THREE.PlaneGeometry(0.24, 0.13),
        matCraft(isSilver ? '#2a5ea8' : '#b8322c', 0.65, 0.05, { doubleSide: true })
      );
      pennant.position.set(0.13, 1.06, 0);
      g.add(pennant);
    }

    bladeStart = 1.12;
    bladeEnd = 1.56;
  } else if (weaponId === 'hammer') {
    // Armor-piercing Warhammer (破甲锤)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.024, 1.24, 8), darkWoodMat);
    shaft.position.y = 0.38;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8), darkIronMat);
    band.position.y = 0.96;
    const headBlock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.16), steelMat);
    headBlock.position.y = 0.98;
    // Striking face + back beak spike
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.18), goldMat);
    face.position.set(0.17, 0.98, 0);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 4), darkIronMat);
    beak.position.set(-0.24, 0.98, 0);
    beak.rotation.z = Math.PI / 2;
    const crownSpike = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 4), steelMat);
    crownSpike.position.set(0, 1.12, 0);
    g.add(shaft, band, headBlock, face, beak, crownSpike);

    bladeStart = 0.85;
    bladeEnd = 1.18;
  } else if (wp.t === 'axe') {
    // Battle Axe (战斧 / 铁斧 / 银斧)
    const isSilver = weaponId === 'silver_axe';
    const isBattle = weaponId === 'battle_axe' || isSilver;
    const headMat = isSilver ? silverMat : isBattle ? steelMat : ironMat;

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 1.22, 8), darkWoodMat);
    shaft.position.y = 0.36;
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.18, 8), isSilver ? goldMat : darkIronMat);
    socket.position.y = 0.88;
    g.add(shaft, socket);

    // Sculpted bearded crescent blade
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.034), darkIronMat);
    cheek.position.set(0.12, 0.88, 0);
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.022, 10, 1, false, -0.9, 1.8), headMat);
    edge.rotation.x = Math.PI / 2;
    edge.position.set(0.14, 0.88, 0);
    g.add(cheek, edge);

    if (isBattle) {
      // Double-headed or spiked counter-blade
      const backSpike = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 4), headMat);
      backSpike.position.set(-0.12, 0.88, 0);
      backSpike.rotation.z = Math.PI / 2;
      const topSpike = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.14, 4), headMat);
      topSpike.position.set(0, 1.06, 0);
      g.add(backSpike, topSpike);
    }

    bladeStart = 0.7;
    bladeEnd = 1.1;
  } else if (wp.t === 'bow') {
    // Recurve Hunter Bow (猎弓 / 铁弓 / 银弓)
    const isSilver = weaponId === 'silver_bow';
    const isHunter = weaponId === 'hunter_bow';
    const limbMat = isSilver ? silverMat : isHunter ? darkWoodMat : woodMat;

    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.022, 8, 22, Math.PI * 1.12), limbMat);
    arc.rotation.z = -Math.PI * 0.56;
    arc.position.set(0.16, 0.12, 0);
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.18, 8), leatherMat);
    riser.position.set(0.0, 0.12, 0);
    // Gold/iron limb tips
    for (const sy of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.09, 6), isSilver || isHunter ? goldMat : bronzeMat);
      tip.position.set(-0.08, 0.12 + sy * 0.5, 0);
      tip.rotation.z = sy * 0.4;
      g.add(tip);
    }
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.98, 4), matCraft('#eee6d2', 0.9));
    string.position.set(-0.07, 0.12, 0);
    // Nocked arrow
    const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.78, 5), woodMat);
    arrowShaft.rotation.z = Math.PI / 2;
    arrowShaft.position.set(0.24, 0.12, 0);
    const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.09, 4), steelMat);
    arrowHead.rotation.z = -Math.PI / 2;
    arrowHead.position.set(0.64, 0.12, 0);
    const fletch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.008), matCraft('#e8f0f8', 0.8));
    fletch.position.set(-0.08, 0.12, 0);
    g.add(arc, riser, string, arrowShaft, arrowHead, fletch);

    bladeStart = -0.35;
    bladeEnd = 0.6;
  } else if (wp.t === 'anima') {
    // Arcane Mage Staff (法杖 / 火焰 / 雷霆 / 烈焰)
    const isThunder = weaponId === 'thunder';
    const orbCol = isThunder ? '#74d6ff' : '#ff8a38';
    const emCol = isThunder ? '#3eaaff' : '#ff4d18';

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 1.56, 8), darkWoodMat);
    shaft.position.y = 0.36;
    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.026, 0.12, 8), goldMat);
    crownBase.position.y = 1.16;
    g.add(shaft, crownBase);

    // Three curved arcane prongs holding levitating elemental crystal
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.016, 0.24, 6), goldMat);
      prong.position.set(Math.cos(a) * 0.055, 1.29, Math.sin(a) * 0.055);
      prong.rotation.z = -Math.cos(a) * 0.28;
      prong.rotation.x = Math.sin(a) * 0.28;
      g.add(prong);
    }
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.085, 0),
      matMetal(orbCol, 0.1, 0.15, { emissive: emCol, emissiveIntensity: 1.75 })
    );
    crystal.position.y = 1.32;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.125, 0.012, 6, 18),
      matMetal('#ffe088', 0.2, 0.9, { emissive: emCol, emissiveIntensity: 0.5 })
    );
    ring.position.y = 1.32;
    ring.rotation.x = 0.65;
    g.add(crystal, ring);

    bladeStart = 1.12;
    bladeEnd = 1.48;
  } else {
    // Holy Dawn Staff (圣光杖 / 回复杖 / 圣光 / 初晓圣耀)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 1.58, 8), matCraft('#e8dfd0', 0.45, 0.2));
    shaft.position.y = 0.36;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.026, 0.12, 8), goldMat);
    collar.position.y = 1.16;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 8, 24), goldMat);
    halo.position.y = 1.34;
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.26, 0.022), goldMat);
    crossV.position.y = 1.34;
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.022), goldMat);
    crossH.position.y = 1.34;
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.072, 0),
      matMetal('#fff7cc', 0.08, 0.1, { emissive: '#ffcf54', emissiveIntensity: 1.85 })
    );
    gem.position.y = 1.34;
    g.add(shaft, collar, halo, crossV, crossH, gem);

    bladeStart = 1.14;
    bladeEnd = 1.52;
  }

  g.traverse((o) => {
    if (o.isMesh && !o.userData.isEnchantAura) {
      o.castShadow = true;
    }
  });

  addWeaponAnimeOutline(g);
  addEnchantmentAura(g, upgradeLevel, bladeStart, bladeEnd, wp.t);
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
        old.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            ms.forEach((m) => m.dispose());
          }
        });
      }
    }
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

    const wpMesh = buildDetailedWeapon3D(weaponId, upgradeLevel);
    wpMesh.userData.isAttachedWeapon = true;
    wpMesh.userData.weaponId = weaponId;
    wpMesh.userData.upgradeLevel = upgradeLevel;

    const isGlbBone = !!socket.isBone;
    if (isGlbBone) {
      // Ensure world matrices are fresh
      rootObj.updateMatrixWorld(true);
      const worldScale = new THREE.Vector3(1, 1, 1);
      socket.getWorldScale(worldScale);
      const rootScale = new THREE.Vector3(1, 1, 1);
      rootObj.getWorldScale(rootScale);
      const relScale = worldScale.y > 0.0001 ? rootScale.y / worldScale.y : 1;
      wpMesh.scale.setScalar((opts.scale || 1.0) * relScale);

      // Align weapon hilt directly into the EXACT center of the curled 5-finger fist hollow!
      // In Mixamo RightHand local space:
      //   +Y = wrist -> knuckles (knuckle/palm grip center at y = 0.092m)
      //   -X = inner palm hollow (fist center at x = -0.024m; mirrored +0.024m for LeftHand)
      //   +Z = thumb/index side (blade exits cleanly out thumb/index side of curled fist!)
      //   -Z = pinky side (pommel exits cleanly out pinky side!)
      if (useLeft) {
        // Archer holds bow riser firmly in curled LeftHand
        wpMesh.position.set(0.024 * relScale, 0.090 * relScale, 0.006 * relScale);
        wpMesh.rotation.set(1.48, 0.15, -0.08);
      } else if (wp.t === 'lance') {
        wpMesh.position.set(-0.024 * relScale, 0.092 * relScale, 0.004 * relScale);
        wpMesh.rotation.set(1.42, 0.0, 0.04);
      } else if (wp.t === 'staff' || wp.t === 'anima' || wp.t === 'light') {
        wpMesh.position.set(-0.024 * relScale, 0.092 * relScale, 0.004 * relScale);
        wpMesh.rotation.set(1.42, 0.0, 0.04);
      } else if (wp.t === 'axe') {
        wpMesh.position.set(-0.024 * relScale, 0.092 * relScale, 0.004 * relScale);
        wpMesh.rotation.set(1.38, -Math.PI * 0.45, 0.06);
      } else if (wp.t === 'bow') {
        wpMesh.position.set(-0.024 * relScale, 0.092 * relScale, 0.004 * relScale);
        wpMesh.rotation.set(1.45, Math.PI * 0.5, 0.0);
      } else {
        // Sword: hilt locked dead-center inside curled 5-finger fist, blade exiting thumb/index side cleanly!
        wpMesh.position.set(-0.024 * relScale, 0.092 * relScale, 0.006 * relScale);
        wpMesh.rotation.set(1.36, 0.0, 0.06);
      }
    } else {
      wpMesh.scale.setScalar(opts.scale || 1.0);
      wpMesh.rotation.set(Math.PI * 0.36, 0, 0);
    }
    if (opts.offset) wpMesh.position.add(opts.offset);

    socket.add(wpMesh);
    return wpMesh;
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
