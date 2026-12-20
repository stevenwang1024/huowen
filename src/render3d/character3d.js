import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import assetManifest from 'virtual:asset-manifest';
import { TEAM, TS } from '../../data/constants.js';
import { WP } from '../../data/weapons.js';
import { artOf, canonIdOf } from '../../data/units.js';
import { ctxState, mtOf } from '../engine/state.js';
import { H } from './terrain3d.js';

const glbProbeCache = new Map();
const availableUnitModels = new Set(assetManifest.unitModels || []);
let sharedLoader = null;

function getGltfLoader() {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    sharedLoader.setDRACOLoader(draco);
  }
  return sharedLoader;
}

async function probeAndLoadUnitGlb(candidateIds) {
  for (const id of candidateIds) {
    if (!id) continue;
    if (glbProbeCache.has(id)) {
      const cached = glbProbeCache.get(id);
      if (cached) return cached;
      continue;
    }
    if (!availableUnitModels.has(id)) {
      glbProbeCache.set(id, null);
      continue;
    }
    const url = `assets/models/units/${id}.glb`;
    try {
      const gltf = await getGltfLoader().loadAsync(url);
      glbProbeCache.set(id, gltf);
      return gltf;
    } catch {
      glbProbeCache.set(id, null);
    }
  }
  return null;
}

function makeStylizedMat(color, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: opts.roughness ?? 0.52,
    metalness: opts.metalness ?? 0.12,
    emissive: new THREE.Color(opts.emissive || 0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  return mat;
}

/* Enhance imported external GLB materials with stylized FE rim highlight & shadow casting */
function stylizeGlb(sceneObj, teamHex) {
  sceneObj.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (m.isMeshStandardMaterial) {
          m.roughness = Math.max(0.35, m.roughness ?? 0.55);
          m.emissive = new THREE.Color(teamHex);
          m.emissiveIntensity = 0.06;
        }
      });
    }
  });
}

function buildWeapon3D(weaponType, isPromoted, isStaffUser) {
  const g = new THREE.Group();
  const steelMat = makeStylizedMat(isPromoted ? '#f4f7fc' : '#cfd8e4', { roughness: 0.25, metalness: 0.82 });
  const goldMat = makeStylizedMat('#e0b44c', { roughness: 0.3, metalness: 0.85 });
  const woodMat = makeStylizedMat('#724c28', { roughness: 0.8 });

  if (weaponType === 'sword') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.12, 6), woodMat);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.032), goldMat);
    guard.position.y = 0.06;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.44, 0.012), steelMat);
    blade.position.y = 0.28;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.09, 4), steelMat);
    tip.position.y = 0.54;
    tip.rotation.y = Math.PI / 4;
    g.add(grip, guard, blade, tip);
  } else if (weaponType === 'lance') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.92, 6), woodMat);
    shaft.position.y = 0.25;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 6), goldMat);
    collar.position.y = 0.72;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.22, 4), steelMat);
    head.position.y = 0.84;
    const pennant = new THREE.Mesh(
      new THREE.PlaneGeometry(0.12, 0.07),
      makeStylizedMat('#d64538', { doubleSide: true })
    );
    pennant.position.set(0.06, 0.68, 0);
    g.add(shaft, collar, head, pennant);
  } else if (weaponType === 'axe') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.62, 6), woodMat);
    shaft.position.y = 0.22;
    const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.028), steelMat);
    axeHead.position.set(0.07, 0.48, 0);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.014), makeStylizedMat('#eef4fa', { metalness: 0.9, roughness: 0.2 }));
    edge.position.set(0.16, 0.48, 0);
    g.add(shaft, axeHead, edge);
  } else if (weaponType === 'bow') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 6, 12, Math.PI * 1.05), woodMat);
    arc.rotation.z = -Math.PI * 0.52;
    arc.position.set(0.06, 0.08, 0);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.46, 4), makeStylizedMat('#eee'));
    string.position.set(-0.02, 0.08, 0);
    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.36, 4), woodMat);
    arrow.rotation.z = Math.PI / 2;
    arrow.position.set(0.12, 0.08, 0);
    g.add(arc, string, arrow);
  } else if (weaponType === 'anima' || weaponType === 'light') {
    const coverCol = weaponType === 'light' ? '#e8cf72' : '#9c3224';
    const tome = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.045), makeStylizedMat(coverCol, { roughness: 0.45 }));
    tome.position.set(0.02, 0.08, 0.04);
    tome.rotation.y = 0.35;
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.065, 0),
      makeStylizedMat(weaponType === 'light' ? '#fff3b8' : '#ff7b38', {
        emissive: weaponType === 'light' ? '#ffd264' : '#ff521a',
        emissiveIntensity: 1.5,
      })
    );
    orb.position.set(0.03, 0.26, 0.05);
    g.add(tome, orb);
  } else if (weaponType === 'staff' || isStaffUser) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.85, 6), goldMat);
    shaft.position.y = 0.25;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 6, 12), goldMat);
    halo.position.y = 0.72;
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.05, 0),
      makeStylizedMat('#8ce2ff', { emissive: '#5ac8ff', emissiveIntensity: 1.6 })
    );
    gem.position.y = 0.72;
    g.add(shaft, halo, gem);
  }

  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

/* Build articulated mount (warhorse / winged pegasus / armored wyvern) */
function buildMount3D(cls, teamColor) {
  const mount = new THREE.Group();
  const isWyvern = cls === 'wyvern';
  const isPeg = cls === 'peg' || cls === 'falcon' || cls === 'pegsis';
  const bodyCol = isWyvern ? '#3d593a' : isPeg ? '#f2f4fa' : '#70492e';
  const maneCol = isWyvern ? '#233222' : isPeg ? '#d9bc74' : '#3a2415';

  const bodyMat = makeStylizedMat(bodyCol, { roughness: isWyvern ? 0.55 : 0.7 });
  const accentMat = makeStylizedMat(maneCol, { roughness: 0.75 });
  const saddleMat = makeStylizedMat(teamColor, { roughness: 0.55 });

  // Torso barrel
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.56), bodyMat);
  body.position.set(0, 0.34, 0);
  body.castShadow = true;
  mount.add(body);

  // Barding / saddle cloth
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.28), saddleMat);
  saddle.position.set(0, 0.38, 0);
  mount.add(saddle);

  // Neck & head
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.14), bodyMat);
  neck.position.set(0, 0.52, 0.26);
  neck.rotation.x = 0.42;
  neck.castShadow = true;
  mount.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.24), bodyMat);
  head.position.set(0, 0.64, 0.36);
  head.rotation.x = 0.18;
  head.castShadow = true;
  mount.add(head);

  if (isWyvern) {
    // Wyvern horns & tail
    for (const sx of [-0.06, 0.06]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.14, 5), accentMat);
      horn.position.set(sx, 0.73, 0.32);
      horn.rotation.x = -0.5;
      mount.add(horn);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.44, 6), bodyMat);
    tail.position.set(0, 0.3, -0.44);
    tail.rotation.x = -1.35;
    mount.add(tail);
  } else {
    // Tail & mane
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.07), accentMat);
    tail.position.set(0, 0.28, -0.31);
    tail.rotation.x = -0.25;
    mount.add(tail);
  }

  // Articulated legs
  const legs = [];
  const legPos = [
    [-0.1, 0.22, 0.19],
    [0.1, 0.22, 0.19],
    [-0.1, 0.22, -0.19],
    [0.1, 0.22, -0.19],
  ];
  for (const [lx, ly, lz] of legPos) {
    const p = new THREE.Group();
    p.position.set(lx, ly, lz);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.26, 6), bodyMat);
    leg.position.y = -0.12;
    leg.castShadow = true;
    p.add(leg);
    mount.add(p);
    legs.push(p);
  }

  // Flapping wings for Pegasus / Wyvern
  const wings = [];
  if (isPeg || isWyvern) {
    const wingMat = makeStylizedMat(isWyvern ? '#4c6d45' : '#f7f9ff', {
      roughness: 0.5,
      doubleSide: true,
    });
    for (const side of [-1, 1]) {
      const wp = new THREE.Group();
      wp.position.set(side * 0.14, 0.44, 0.04);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.28), wingMat);
      wing.position.set(side * 0.23, 0.02, -0.02);
      wing.castShadow = true;
      wp.add(wing);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.2), wingMat);
      tip.position.set(side * 0.54, 0.06, -0.06);
      tip.rotation.z = side * 0.24;
      tip.castShadow = true;
      wp.add(tip);
      mount.add(wp);
      wings.push({ pivot: wp, side });
    }
  }

  return { mount, legs, wings, riderY: isWyvern || isPeg ? 0.54 : 0.48, hoverY: isWyvern || isPeg ? 0.28 : 0 };
}

/* Build full articulated stylized 3D humanoid Fire Emblem character */
function buildProceduralCharacter3D(u) {
  const root = new THREE.Group();
  const L = u.look || { hair: '#8a6a4a', eye: '#333', armor: '#8a8a8a', style: 0 };
  const teamCol = TEAM[u.team].c;
  const moveType = mtOf(u);
  const isMount = moveType === 'cav' || moveType === 'fly';
  const isArmor = moveType === 'arm' || u.cls === 'count';
  const scaleMod = u.boss ? 1.15 : isArmor ? 1.08 : 1.0;

  let mountRig = null;
  if (isMount) {
    mountRig = buildMount3D(u.cls, teamCol);
    root.add(mountRig.mount);
  }

  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = mountRig ? mountRig.riderY : 0;
  bodyRoot.scale.setScalar(scaleMod);
  root.add(bodyRoot);

  const armorMat = makeStylizedMat(L.armor || '#99a0aa', { roughness: isArmor ? 0.36 : 0.55, metalness: isArmor ? 0.58 : 0.25 });
  const teamMat = makeStylizedMat(teamCol, { roughness: 0.65, doubleSide: true });
  const skinMat = makeStylizedMat(u.boss ? '#e4c5a8' : '#f4dac2', { roughness: 0.72 });
  const hairMat = makeStylizedMat(L.hair || '#4a3525', { roughness: 0.65 });
  const goldMat = makeStylizedMat('#dfb44c', { roughness: 0.3, metalness: 0.85 });
  const bootMat = makeStylizedMat('#3a2b1e', { roughness: 0.82 });
  const darkMat = makeStylizedMat('#221a16', { roughness: 0.6 });

  // Legs (shorter when riding mount)
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  leftLeg.position.set(-0.07, 0.28, 0);
  rightLeg.position.set(0.07, 0.28, 0);

  if (!isMount) {
    for (const lg of [leftLeg, rightLeg]) {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.18, 6), armorMat);
      thigh.position.y = -0.09;
      thigh.castShadow = true;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.12, 0.11), bootMat);
      boot.position.set(0, -0.22, 0.015);
      boot.castShadow = true;
      lg.add(thigh, boot);
    }
    bodyRoot.add(leftLeg, rightLeg);
  }

  // Torso + Armor + Pauldrons
  const torso = new THREE.Group();
  torso.position.y = isMount ? 0.04 : 0.28;
  bodyRoot.add(torso);

  const chestW = isArmor ? 0.34 : 0.24;
  const chestD = isArmor ? 0.22 : 0.15;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(chestW, 0.28, chestD), armorMat);
  chest.position.y = 0.14;
  chest.castShadow = true;
  torso.add(chest);

  // Tabard / Waist skirt
  const tabard = new THREE.Mesh(new THREE.CylinderGeometry(chestW * 0.48, chestW * 0.64, 0.16, 6), teamMat);
  tabard.position.y = 0.02;
  torso.add(tabard);

  // Belt & emblem buckle
  const belt = new THREE.Mesh(new THREE.BoxGeometry(chestW + 0.02, 0.04, chestD + 0.02), bootMat);
  belt.position.y = 0.05;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 0.03), goldMat);
  buckle.position.set(0, 0.05, chestD / 2 + 0.015);
  torso.add(belt, buckle);

  // Shoulder pauldrons
  const pRad = isArmor ? 0.1 : 0.065;
  for (const sx of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(pRad, 8, 6), u.prom ? goldMat : armorMat);
    pauldron.position.set(sx * (chestW * 0.56), 0.24, 0);
    pauldron.scale.set(1, 0.85, 1.05);
    pauldron.castShadow = true;
    torso.add(pauldron);
  }

  // Flowing Cape
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.26, -chestD * 0.52);
  const capeMesh = new THREE.Mesh(new THREE.BoxGeometry(chestW * 0.92, 0.36, 0.025), teamMat);
  capeMesh.position.set(0, -0.18, -0.02);
  capeMesh.rotation.x = 0.16;
  capeMesh.castShadow = true;
  capePivot.add(capeMesh);
  torso.add(capePivot);

  // Head + Stylized Eyes + Hair / Helmet / Accessories
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.36;
  torso.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  // Stylized anime eyes
  const eyeMat = makeStylizedMat(L.eye || '#224488', { roughness: 0.2 });
  for (const ex of [-0.038, 0.038]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.032, 0.018), eyeMat);
    eye.position.set(ex, 0.0, 0.105);
    headGroup.add(eye);
  }

  if (L.acc === 'helm' || isArmor) {
    const helmMat = makeStylizedMat('#8c929a', { roughness: 0.32, metalness: 0.72 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.132, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), helmMat);
    dome.position.y = 0.01;
    dome.castShadow = true;
    headGroup.add(dome);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.035, 0.09), helmMat);
    visor.position.set(0, 0.02, 0.08);
    headGroup.add(visor);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 6), teamMat);
    plume.position.set(0, 0.16, -0.03);
    plume.rotation.x = -0.35;
    headGroup.add(plume);
  } else {
    // Hair cap + bangs
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.126, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.64), hairMat);
    crown.position.set(0, 0.015, -0.008);
    crown.castShadow = true;
    headGroup.add(crown);

    if (L.style === 1) {
      // Long flowing back hair
      const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.08), hairMat);
      backHair.position.set(0, -0.08, -0.08);
      headGroup.add(backHair);
    } else if (L.style === 2) {
      // High ponytail
      const pony = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 6), hairMat);
      pony.position.set(0, 0.04, -0.15);
      pony.rotation.x = -0.8;
      headGroup.add(pony);
    } else if (L.style === 3) {
      // Spiky warrior hair
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 5), hairMat);
        sp.position.set((i - 1.5) * 0.055, 0.13, -0.02);
        sp.rotation.z = (1.5 - i) * 0.22;
        headGroup.add(sp);
      }
    }

    if (L.acc === 'circlet' || u.lord) {
      const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.014, 6, 16), goldMat);
      circlet.rotation.x = Math.PI / 2;
      circlet.position.y = 0.06;
      headGroup.add(circlet);
    } else if (L.acc === 'band') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.032, 12), makeStylizedMat('#b83428'));
      band.position.y = 0.05;
      headGroup.add(band);
    } else if (L.acc === 'hood') {
      const hood = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), makeStylizedMat('#f4efe4', { roughness: 0.85 }));
      hood.position.set(0, 0.01, -0.02);
      headGroup.add(hood);
    }
  }

  if (u.boss) {
    // Boss crown / dark crest
    const bossCrown = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 6, 12), goldMat);
    bossCrown.rotation.x = Math.PI / 2;
    bossCrown.position.y = 0.11;
    headGroup.add(bossCrown);
  }

  // Arms & Weapon
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  leftArm.position.set(-(chestW * 0.54), 0.22, 0);
  rightArm.position.set(chestW * 0.54, 0.22, 0);

  for (const arm of [leftArm, rightArm]) {
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.032, 0.2, 6), armorMat);
    upper.position.y = -0.1;
    upper.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), skinMat);
    hand.position.y = -0.21;
    arm.add(upper, hand);
  }
  torso.add(leftArm, rightArm);

  // Shield on left arm for knights/armors
  if (isArmor || u.cls === 'cav' || u.cls === 'paladin' || u.cls === 'guardk') {
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.18), u.prom ? goldMat : teamMat);
    shield.position.set(-0.05, -0.14, 0.06);
    shield.castShadow = true;
    leftArm.add(shield);
  }

  const primaryW = WP[u.wps.find((id) => id !== 'heal') || u.wps[0]];
  const weaponMesh = buildWeapon3D(primaryW ? primaryW.t : 'sword', !!u.prom, u.wps.includes('heal'));
  weaponMesh.position.set(0, -0.21, 0.04);
  weaponMesh.rotation.x = Math.PI * 0.36;
  rightArm.add(weaponMesh);

  // Store original materials for hit-flash / greyed-out done state
  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh && o.material && o.material.isMeshStandardMaterial) {
      meshes.push({ mesh: o, origColor: o.material.color.clone(), origEmissive: o.material.emissive.clone() });
    }
  });

  return {
    root,
    bodyRoot,
    torso,
    headGroup,
    capePivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    mountRig,
    weaponType: primaryW ? primaryW.t : 'sword',
    meshes,
  };
}

export class Character3DManager {
  constructor(scene, pickTargets) {
    this.scene = scene;
    this.pickTargets = pickTargets;
    this.entries = new Map();
    this.clock = new THREE.Clock();
  }

  _createEntry(u) {
    const holder = new THREE.Group();
    const rig = buildProceduralCharacter3D(u);
    holder.add(rig.root);

    // Invisible raycast hitbox cylinder for effortless clicking
    const hitGeo = new THREE.CylinderGeometry(0.38, 0.38, 1.15, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitbox = new THREE.Mesh(hitGeo, hitMat);
    hitbox.position.y = 0.58;
    hitbox.userData.uid = u.id;
    holder.add(hitbox);
    this.pickTargets.push(hitbox);

    // Ground aura ring & soft shadow blob
    const blob = new THREE.Mesh(
      new THREE.CircleGeometry(0.34, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.015;
    holder.add(blob);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.43, 32),
      new THREE.MeshBasicMaterial({
        color: u.boss ? 0xe6be5a : TEAM[u.team].hex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.022;
    holder.add(ring);

    const promRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.5, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd76e, transparent: true, opacity: 0.85, depthWrite: false })
    );
    promRing.rotation.x = -Math.PI / 2;
    promRing.position.y = 0.025;
    promRing.visible = !!u.prom;
    holder.add(promRing);

    // 3D Floating HP Bar
    const hpCanvas = document.createElement('canvas');
    hpCanvas.width = 96;
    hpCanvas.height = 16;
    const hpTex = new THREE.CanvasTexture(hpCanvas);
    hpTex.colorSpace = THREE.SRGBColorSpace;
    const hpSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: hpTex, depthTest: false, transparent: true }));
    hpSprite.scale.set(0.76, 0.13, 1);
    hpSprite.position.y = rig.mountRig ? 1.56 : 1.18;
    hpSprite.renderOrder = 12;
    holder.add(hpSprite);

    this.scene.add(holder);

    const entry = {
      id: u.id,
      holder,
      rig,
      hitbox,
      blob,
      ring,
      promRing,
      hpSprite,
      hpCanvas,
      lastHp: -1,
      lastMaxHp: -1,
      lastCls: u.cls,
      lastProm: !!u.prom,
      lastTeam: u.team,
      facing: u.team === 'p' ? Math.PI : 0, // player starts facing north (-z -> PI), enemy faces south (+z -> 0)
      targetFacing: u.team === 'p' ? Math.PI : 0,
      lastWx: u.x + 0.5,
      lastWz: u.y + 0.5,
      anim: 'idle',
      animT: 0,
      animDur: 0,
      mixer: null,
      glbActions: null,
      glbRoot: null,
    };

    // Async probe for external Milestone 2 rigged GLB (assets/models/units/<unitId>.glb)
    const cands = [canonIdOf(u), u.part, artOf(u)].filter(Boolean);
    probeAndLoadUnitGlb(cands).then((gltf) => {
      if (!gltf || !this.entries.has(u.id)) return;
      const model = gltf.scene.clone(true);
      stylizeGlb(model, TEAM[u.team].hex);
      // Normalize height to ~0.95 tiles
      const box = new THREE.Box3().setFromObject(model);
      const h = box.max.y - box.min.y || 1;
      const s = 0.95 / h;
      model.scale.setScalar(s);
      model.position.y = -box.min.y * s;
      holder.remove(rig.root);
      holder.add(model);
      entry.glbRoot = model;

      if (gltf.animations && gltf.animations.length) {
        const mixer = new THREE.AnimationMixer(model);
        const actions = {};
        const mapClip = (keys) => {
          const clip = gltf.animations.find((c) => keys.some((k) => c.name.toLowerCase().includes(k)));
          return clip ? mixer.clipAction(clip) : null;
        };
        actions.idle = mapClip(['idle', 'stand', 'breath']) || mixer.clipAction(gltf.animations[0]);
        actions.move = mapClip(['walk', 'run', 'move']) || actions.idle;
        actions.attack = mapClip(['attack', 'slash', 'swing', 'strike']) || actions.idle;
        actions.cast = mapClip(['cast', 'magic', 'spell']) || actions.attack;
        actions.hit = mapClip(['hit', 'hurt', 'damage']) || actions.idle;
        actions.die = mapClip(['die', 'death', 'fall']) || actions.hit;
        actions.idle.play();
        entry.mixer = mixer;
        entry.glbActions = actions;
        entry.curGlbAction = actions.idle;
      }
    });

    this.entries.set(u.id, entry);
    return entry;
  }

  /* Trigger an explicit animation state on a unit (called by combat & movement systems) */
  playAnim(unitId, state, duration = 0.45) {
    const entry = this.entries.get(unitId);
    if (!entry) return;
    entry.anim = state;
    entry.animT = 0;
    entry.animDur = duration;

    if (entry.glbActions && entry.glbActions[state]) {
      const next = entry.glbActions[state];
      if (next !== entry.curGlbAction) {
        next.reset().fadeIn(0.12).play();
        if (entry.curGlbAction) entry.curGlbAction.fadeOut(0.12);
        entry.curGlbAction = next;
      }
    }
  }

  faceUnitToward(unitId, targetX, targetZ) {
    const entry = this.entries.get(unitId);
    if (!entry) return;
    const dx = targetX - entry.holder.position.x;
    const dz = targetZ - entry.holder.position.z;
    if (Math.hypot(dx, dz) > 0.01) {
      entry.targetFacing = Math.atan2(dx, dz);
    }
  }

  getWorldPos(u) {
    const wx = (u.rx ?? u.x) + 0.5 + (u.ox || 0) / TS;
    const wz = (u.ry ?? u.y) + 0.5 + (u.oy || 0) / TS;
    const wy = Math.max(0, H(wx, wz)) + (u.hop || 0) / TS;
    return new THREE.Vector3(wx, wy, wz);
  }

  update(t, hideHpBars = false) {
    const dt = Math.min(0.05, this.clock.getDelta() || 0.016);
    const S = ctxState.S;
    if (!S) return;

    const seen = new Set();
    for (const u of S.units) {
      if (!(u.hp > 0 || u.fade)) continue;
      seen.add(u.id);
      let entry = this.entries.get(u.id);
      if (entry && (entry.lastCls !== u.cls || entry.lastProm !== !!u.prom || entry.lastTeam !== u.team)) {
        this._removeEntry(u.id);
        entry = null;
      }
      if (!entry) entry = this._createEntry(u);

      const wx = (u.rx ?? u.x) + 0.5 + (u.ox || 0) / TS;
      const wz = (u.ry ?? u.y) + 0.5 + (u.oy || 0) / TS;
      const groundH = Math.max(0, H(wx, wz));
      const hopY = (u.hop || 0) / TS;

      // Auto-face movement direction
      const dmx = wx - entry.lastWx;
      const dmz = wz - entry.lastWz;
      const moving = u.rx != null || Math.hypot(dmx, dmz) > 0.004;
      if (Math.hypot(dmx, dmz) > 0.005 && entry.anim !== 'hit' && entry.anim !== 'dodge') {
        entry.targetFacing = Math.atan2(dmx, dmz);
      }
      entry.lastWx = wx;
      entry.lastWz = wz;

      // Shortest-angle yaw lerp
      let diff = entry.targetFacing - entry.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      entry.facing += diff * Math.min(1, dt * 14);

      entry.holder.position.set(wx, groundH, wz);

      // Determine active animation state
      if (entry.anim !== 'idle' && entry.anim !== 'move') {
        entry.animT += dt;
        if (entry.animDur > 0 && entry.animT >= entry.animDur && entry.anim !== 'die') {
          entry.anim = 'idle';
          entry.animT = 0;
        }
      } else {
        entry.anim = moving ? 'move' : 'idle';
      }

      const rig = entry.rig;
      const phase = t * 3.2 + u.x * 1.3 + u.y * 0.9;
      const grey = u.done && u.team === 'p' && S.phase === 'player';
      const alpha = u.fade ?? 1;

      if (entry.mixer) {
        entry.mixer.update(dt);
        if (entry.glbRoot) {
          entry.glbRoot.rotation.y = entry.facing;
          entry.glbRoot.position.y = hopY;
        }
      } else {
        rig.root.rotation.y = entry.facing;
        const hover = rig.mountRig ? rig.mountRig.hoverY + Math.sin(t * 4.5 + phase) * 0.05 : 0;
        rig.root.position.y = hopY + hover;

        // Reset joints
        rig.torso.rotation.set(0, 0, 0);
        rig.torso.position.y = rig.mountRig ? 0.04 : 0.28;
        rig.leftArm.rotation.set(0, 0, 0.14);
        rig.rightArm.rotation.set(-0.25, 0, -0.14);
        rig.leftLeg.rotation.set(0, 0, 0);
        rig.rightLeg.rotation.set(0, 0, 0);
        rig.capePivot.rotation.x = 0.12 + Math.sin(t * 3.6 + phase) * 0.09;

        if (rig.mountRig) {
          // Wing beats for Pegasus / Wyvern
          for (const w of rig.mountRig.wings) {
            const spd = entry.anim === 'move' || entry.anim === 'attack' ? 12 : 5.5;
            w.pivot.rotation.z = w.side * (0.2 + Math.sin(t * spd + phase) * 0.42);
          }
          rig.mountRig.legs.forEach((lg, idx) => {
            lg.rotation.x = entry.anim === 'move' ? Math.sin(t * 16 + idx * Math.PI * 0.5) * 0.55 : 0;
          });
        }

        // Procedural joint choreography by state
        if (entry.anim === 'idle') {
          const br = grey ? 0 : Math.sin(phase) * 0.025;
          rig.torso.position.y += br;
          rig.rightArm.rotation.x = -0.22 + br * 2.4;
          rig.leftArm.rotation.x = -br * 1.8;
        } else if (entry.anim === 'move') {
          const stride = Math.sin(t * 15);
          rig.leftLeg.rotation.x = stride * 0.65;
          rig.rightLeg.rotation.x = -stride * 0.65;
          rig.leftArm.rotation.x = -stride * 0.5;
          rig.rightArm.rotation.x = stride * 0.35 - 0.3;
          rig.torso.rotation.x = 0.14;
          rig.torso.position.y += Math.abs(Math.cos(t * 15)) * 0.04;
          rig.capePivot.rotation.x = 0.5 + Math.sin(t * 12) * 0.14;
        } else if (entry.anim === 'attack') {
          const k = Math.min(1, entry.animT / Math.max(0.1, entry.animDur));
          if (rig.weaponType === 'bow') {
            const draw = Math.sin(k * Math.PI);
            rig.torso.rotation.y = -0.45 * draw;
            rig.leftArm.rotation.x = -1.35 * draw;
            rig.rightArm.rotation.x = -1.2 * draw;
          } else if (rig.weaponType === 'lance') {
            const thrust = k < 0.35 ? -k / 0.35 : Math.sin(((k - 0.35) / 0.65) * Math.PI);
            rig.torso.rotation.x = 0.25 * Math.max(0, thrust);
            rig.rightArm.rotation.x = -1.35 * thrust - 0.2;
          } else {
            // Sword / Axe sweeping slash
            const swing = k < 0.35 ? -k / 0.35 : 1 - ((k - 0.35) / 0.65) * 2.1;
            rig.torso.rotation.y = swing * 0.55;
            rig.torso.rotation.x = k > 0.35 ? 0.22 : -0.12;
            rig.rightArm.rotation.x = k < 0.35 ? -2.2 * (k / 0.35) : -2.2 + ((k - 0.35) / 0.65) * 3.1;
            rig.capePivot.rotation.x = 0.65;
          }
        } else if (entry.anim === 'cast') {
          const k = Math.min(1, entry.animT / Math.max(0.1, entry.animDur));
          const lift = Math.sin(k * Math.PI);
          rig.torso.position.y += lift * 0.09;
          rig.rightArm.rotation.x = -2.1 * lift;
          rig.leftArm.rotation.x = -1.4 * lift;
          rig.capePivot.rotation.x = 0.45 * lift;
        } else if (entry.anim === 'hit') {
          const k = Math.min(1, entry.animT / Math.max(0.1, entry.animDur));
          const recoil = Math.sin(k * Math.PI);
          rig.torso.rotation.x = -0.45 * recoil;
          rig.headGroup.rotation.x = -0.35 * recoil;
          rig.leftArm.rotation.z = 0.6 * recoil;
          rig.rightArm.rotation.z = -0.6 * recoil;
        } else if (entry.anim === 'dodge') {
          const k = Math.min(1, entry.animT / Math.max(0.1, entry.animDur));
          const lean = Math.sin(k * Math.PI);
          rig.torso.rotation.z = 0.42 * lean;
          rig.torso.rotation.y = 0.35 * lean;
        } else if (entry.anim === 'die') {
          const k = Math.min(1, entry.animT / Math.max(0.1, entry.animDur || 0.5));
          rig.root.rotation.x = -k * 1.45;
          rig.root.position.y = Math.max(0, (1 - k) * 0.12);
        }

        // Apply hit flash or grey-out done tint
        const fl = u.flash || 0;
        for (const item of rig.meshes) {
          const m = item.mesh.material;
          if (fl > 0.05) {
            m.emissive.setRGB(fl, fl * 0.35, fl * 0.25);
            m.emissiveIntensity = 1.2;
          } else if (grey) {
            const gVal = item.origColor.r * 0.3 + item.origColor.g * 0.59 + item.origColor.b * 0.11;
            m.color.setRGB(gVal * 0.68, gVal * 0.68, gVal * 0.72);
            m.emissive.copy(item.origEmissive);
            m.emissiveIntensity = 0;
          } else {
            m.color.copy(item.origColor);
            m.emissive.copy(item.origEmissive);
            m.emissiveIntensity = item.origEmissive.r + item.origEmissive.g + item.origEmissive.b > 0 ? 1.3 : 0;
          }
          m.transparent = alpha < 0.99;
          m.opacity = alpha;
        }
      }

      // Rings & HP bar updates
      entry.blob.material.opacity = 0.32 * alpha;
      entry.ring.material.opacity = (grey ? 0.45 : 0.92) * alpha;
      entry.ring.material.color.set(u.boss ? 0xe6be5a : TEAM[u.team].hex);
      entry.promRing.visible = !!u.prom;
      entry.promRing.material.opacity = (0.65 + 0.3 * Math.sin(t * 3.5)) * alpha;
      entry.hpSprite.visible = u.hp > 0 && !hideHpBars;

      if (entry.lastHp !== u.hp || entry.lastMaxHp !== u.mhp) {
        entry.lastHp = u.hp;
        entry.lastMaxHp = u.mhp;
        const g = entry.hpCanvas.getContext('2d');
        g.clearRect(0, 0, 96, 16);
        g.fillStyle = 'rgba(12, 16, 22, 0.82)';
        g.beginPath();
        g.roundRect(1, 1, 94, 14, 4);
        g.fill();
        g.strokeStyle = u.boss ? '#e6be5a' : 'rgba(255,255,255,0.45)';
        g.lineWidth = 1.5;
        g.stroke();
        const ratio = Math.max(0, Math.min(1, u.hp / u.mhp));
        g.fillStyle = u.team === 'p' ? '#63d471' : '#eb5e55';
        if (ratio > 0) {
          g.beginPath();
          g.roundRect(3, 3, Math.max(3, 90 * ratio), 10, 2.5);
          g.fill();
        }
        entry.hpSprite.material.map.needsUpdate = true;
      }
    }

    for (const id of [...this.entries.keys()]) {
      if (!seen.has(id)) this._removeEntry(id);
    }
  }

  _removeEntry(id) {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.scene.remove(entry.holder);
    const idx = this.pickTargets.indexOf(entry.hitbox);
    if (idx >= 0) this.pickTargets.splice(idx, 1);
    this.entries.delete(id);
  }

  dispose() {
    for (const id of [...this.entries.keys()]) this._removeEntry(id);
  }
}
