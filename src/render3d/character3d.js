import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import assetManifest from 'virtual:asset-manifest';
import { TEAM, TS, OUTFITS } from '../../data/constants.js';
import { WP } from '../../data/weapons.js';
import { artOf, canonIdOf, PL, NPC, RECRUIT_PL } from '../../data/units.js';
import { ctxState, mtOf } from '../engine/state.js';
import { resolveUnitOutfit, getEquippedWeaponId } from '../engine/camp.js';
import { H } from './terrain3d.js';
import { WeaponAttachmentSystem } from './weapons3d.js';

const glbProbeCache = new Map();
const availableUnitModels = new Set(assetManifest.unitModels || []);
let sharedLoader = null;

/* Shared Meshy Official Mo-Cap Animation Library (`public/assets/models/animations/mocap_shared.glb`)
 * Loaded once (~491KB) and retargeted by bone name onto ALL 13+ Mixamo heroes!
 */
let sharedMocapClips = null;
let sharedMocapPromise = null;

export async function preloadSharedMocap() {
  if (sharedMocapClips) return sharedMocapClips;
  if (sharedMocapPromise) return sharedMocapPromise;
  sharedMocapPromise = getGltfLoader()
    .loadAsync('assets/models/animations/mocap_shared.glb')
    .then((gltf) => {
      const rawClips = (gltf && gltf.animations) || [];
      // Detect source Armature root rotation (e.g. +90 deg X on Meshy animation exports) so Hips stands 100% upright
      // on unit GLBs whose Armature is identity Y-up!
      const srcArmQ = new THREE.Quaternion();
      if (gltf && gltf.scene) {
        gltf.scene.traverse((o) => {
          if (/^Armature$/i.test(o.name)) {
            srcArmQ.copy(o.quaternion);
          }
        });
      }
      const needsArmFix = Math.abs(srcArmQ.x) > 0.01 || Math.abs(srcArmQ.y) > 0.01 || Math.abs(srcArmQ.z) > 0.01;
      const tmpQ = new THREE.Quaternion();

      const byName = new Map();
      for (const clip of rawClips) {
        // Pure rotational Mo-Cap retargeting: keep ONLY `.quaternion` tracks so ANY height/proportion Mixamo hero
        // plays true human Mo-Cap with ZERO limb stretching and ZERO root XZ drift!
        const rotTracks = [];
        for (const tr of clip.tracks) {
          if (!tr.name.endsWith('.quaternion')) continue;
          const cloned = tr.clone();
          if (needsArmFix && /hips\.quaternion$/i.test(cloned.name)) {
            const vals = cloned.values;
            for (let i = 0; i < vals.length; i += 4) {
              tmpQ.set(vals[i], vals[i + 1], vals[i + 2], vals[i + 3]);
              tmpQ.premultiply(srcArmQ).normalize();
              vals[i] = tmpQ.x;
              vals[i + 1] = tmpQ.y;
              vals[i + 2] = tmpQ.z;
              vals[i + 3] = tmpQ.w;
            }
          }
          rotTracks.push(cloned);
        }
        if (!rotTracks.length) continue;
        const cleanClip = new THREE.AnimationClip(clip.name, clip.duration, rotTracks);
        byName.set(clip.name, cleanClip);
      }
      sharedMocapClips = byName;
      return byName;
    })
    .catch(() => {
      sharedMocapClips = new Map();
      return sharedMocapClips;
    });
  return sharedMocapPromise;
}

export function getLoadedMocapClipNames() {
  return sharedMocapClips ? [...sharedMocapClips.keys()] : [];
}

function bindSharedMocapToRig(rig, model, mocapMap) {
  if (!mocapMap || !mocapMap.size || !model) return false;
  // Map normalized bone name -> exact scene bone name so `mixamorig:Hips` / `mixamorigHips` always bind 100%!
  const norm = (s) => String(s || '').replace(/^mixamorig:?/i, '').toLowerCase();
  const boneNameMap = new Map();
  model.traverse((o) => {
    if (o.isBone) boneNameMap.set(norm(o.name), o.name);
  });
  if (!boneNameMap.size) return false;

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const [clipName, srcClip] of mocapMap.entries()) {
    const boundTracks = [];
    for (const tr of srcClip.tracks) {
      const dotIdx = tr.name.lastIndexOf('.');
      const rawBone = tr.name.slice(0, dotIdx);
      const prop = tr.name.slice(dotIdx);
      const targetBone = boneNameMap.get(norm(rawBone));
      if (!targetBone) continue;
      const cloned = tr.clone();
      cloned.name = `${targetBone}${prop}`;
      boundTracks.push(cloned);
    }
    if (!boundTracks.length) continue;
    const clip = new THREE.AnimationClip(clipName, srcClip.duration, boundTracks);
    actions[clipName] = mixer.clipAction(clip);
  }
  if (!Object.keys(actions).length) return false;

  rig.mixer = mixer;
  rig.glbActions = actions;
  rig.mocapReady = true;
  if (actions.Combat_Stance) {
    actions.Combat_Stance.setLoop(THREE.LoopRepeat, Infinity).play();
    rig.curGlbAction = actions.Combat_Stance;
  }
  return true;
}

export function playUnitGlbAnim(rig, state, opts = {}) {
  if (!rig || !rig.mixer || !rig.glbActions) return false;
  const acts = rig.glbActions;
  const wp = rig.weaponType || 'sword';

  let clipKey = 'Combat_Stance';
  let oneShot = false;
  if (state === 'move') {
    clipKey = 'RunFast';
  } else if (state === 'attack_crit') {
    clipKey = wp === 'axe' ? 'Charged_Axe_Chop' : wp === 'lance' ? 'Thrust_Slash' : wp === 'bow' ? 'Archery_Shot' : 'Sword_Judgment';
    oneShot = true;
  } else if (state === 'attack') {
    if (wp === 'lance') clipKey = 'Thrust_Slash';
    else if (wp === 'axe') clipKey = 'Charged_Axe_Chop';
    else if (wp === 'bow') clipKey = 'Archery_Shot';
    else if (wp === 'anima' || wp === 'light' || wp === 'staff') clipKey = 'Charged_Spell_Cast';
    else clipKey = 'Right_Hand_Sword_Slash';
    oneShot = true;
  } else if (state === 'cast') {
    clipKey = 'Charged_Spell_Cast';
    oneShot = true;
  } else if (state === 'hit' || state === 'guard' || state === 'dodge') {
    clipKey = 'Hit_Reaction';
    oneShot = true;
  } else if (state === 'die') {
    clipKey = 'dying_backwards';
    oneShot = true;
  }

  const next = acts[clipKey] || acts.Combat_Stance;
  if (!next) return false;

  if (oneShot) {
    next.reset();
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = state === 'die';
    if (opts.duration && next.getClip().duration > 0) {
      // Scale playback speed smoothly so impact aligns crisply with choreography timing
      const ratio = next.getClip().duration / Math.max(0.35, opts.duration);
      next.timeScale = Math.max(0.85, Math.min(2.1, ratio));
    } else {
      next.timeScale = 1.25;
    }
    if (rig.curGlbAction && rig.curGlbAction !== next) {
      rig.curGlbAction.crossFadeTo(next, 0.08, false);
    }
    next.play();
    rig.curGlbAction = next;
  } else {
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.timeScale = state === 'move' ? 1.05 : 1.0;
    if (rig.curGlbAction !== next) {
      next.reset();
      if (rig.curGlbAction) rig.curGlbAction.crossFadeTo(next, 0.14, false);
      next.play();
      rig.curGlbAction = next;
    }
  }
  return true;
}

/* Check whether a character has a dedicated standalone full-outfit rigged GLB for a given skin/outfit ID */
export function hasUnitSkinGlb(unitOrId, outfitId) {
  if (!outfitId || outfitId === 'trainee') return true;
  const cid = typeof unitOrId === 'string' ? unitOrId : canonIdOf(unitOrId);
  if (!cid) return false;
  return availableUnitModels.has(`${cid}_${outfitId}`);
}

/* Plan A Locked Default: 100% Pure Japanese Cel-Shaded Anime + Fine Skeletal Outline */
let currentRenderStyle = 'anime_cel';

export function getRenderStyle() {
  return currentRenderStyle;
}

export function setRenderStyle(style) {
  if (style === 'realistic' || style === 'realistic_pbr') currentRenderStyle = 'realistic_pbr';
  else currentRenderStyle = 'anime_cel';
  return currentRenderStyle;
}

let cachedToonGradient = null;
function getAnimeToonGradientMap() {
  if (cachedToonGradient) return cachedToonGradient;
  // Clean 3-band luminous anime cel ramp (shadow 0.76 -> mid 0.92 -> lit 1.00, zero muddy gray!)
  const data = new Uint8Array([
    194, 194, 194, 255,
    236, 236, 236, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonGradient = tex;
  return tex;
}

/* Realistic 7.5-head character target heights (meters, normalized to 1.75-1.95 range) */
export const UNIT_HEIGHTS = {
  serena: 1.76,
  gareth: 1.92,
  duran: 1.88,
  fiona: 1.75,
  leon: 1.8,
  julian: 1.83,
  cecilia: 1.75,
  raven: 1.86,
  baldwin: 1.9,
  isolde: 1.79,
  grunwald: 1.94,
  balke: 1.9,
  zahad: 1.89,
  freya: 1.78,
};

function getGltfLoader() {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('assets/draco/');
    sharedLoader.setDRACOLoader(draco);
  }
  return sharedLoader;
}

/* Subtle floating lazy-load toast for on-demand 3D character models (never loads all 13+ models on startup!) */
let activeLoads = 0;
let batchTotal = 0;
let batchDone = 0;
let toastHideTimer = null;

function syncLoadToast() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('glbLoadToast');
  if (!el) return;
  if (activeLoads > 0) {
    if (toastHideTimer) {
      clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }
    const pct = batchTotal > 0 ? Math.min(100, Math.round((batchDone / batchTotal) * 100)) : 0;
    el.textContent = `✦ 正在载入当前章节 3D 角色 (${batchDone}/${batchTotal} · ${pct}%)`;
    el.classList.add('show');
  } else if (batchTotal > 0) {
    el.textContent = `✦ 3D 角色已就绪`;
    toastHideTimer = setTimeout(() => {
      el.classList.remove('show');
      batchTotal = 0;
      batchDone = 0;
    }, 650);
  }
}

const inFlightGlbs = new Map();

async function loadSingleUnitGlb(id) {
  if (glbProbeCache.has(id)) return glbProbeCache.get(id);
  if (!availableUnitModels.has(id)) {
    glbProbeCache.set(id, null);
    return null;
  }
  if (inFlightGlbs.has(id)) return inFlightGlbs.get(id);

  activeLoads++;
  batchTotal++;
  syncLoadToast();

  const url = `assets/models/units/${id}.glb`;
  const p = getGltfLoader()
    .loadAsync(url)
    .then((gltf) => {
      glbProbeCache.set(id, gltf);
      return gltf;
    })
    .catch(() => {
      glbProbeCache.set(id, null);
      return null;
    })
    .finally(() => {
      inFlightGlbs.delete(id);
      activeLoads = Math.max(0, activeLoads - 1);
      batchDone++;
      syncLoadToast();
    });
  inFlightGlbs.set(id, p);
  return p;
}

async function probeAndLoadUnitGlb(candidateIds) {
  for (const id of candidateIds) {
    if (!id) continue;
    const gltf = await loadSingleUnitGlb(id);
    if (gltf) return gltf;
  }
  return null;
}

/* Lazy per-chapter / per-scene preloader: ONLY fetches unique available GLBs referenced in the active scene */
export async function preloadUnitModels(unitsOrNames = [], onProgress = null) {
  const uniqueIds = new Set();
  for (const item of unitsOrNames) {
    if (!item) continue;
    const cid =
      typeof item === 'string'
        ? canonIdOf(item) || item
        : item.unitId || canonIdOf(item.name) || artOf(item);
    if (cid && availableUnitModels.has(cid) && !glbProbeCache.has(cid)) {
      uniqueIds.add(cid);
    }
  }
  const list = [...uniqueIds];
  if (!list.length) {
    if (onProgress) onProgress(1, 1);
    return;
  }
  let done = 0;
  await Promise.all(
    list.map((id) =>
      loadSingleUnitGlb(id).finally(() => {
        done++;
        if (onProgress) onProgress(done, list.length);
      })
    )
  );
}

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: opts.roughness ?? 0.5,
    metalness: opts.metalness ?? 0.15,
    emissive: new THREE.Color(opts.emissive || 0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function getOutfitConfig(u, explicitOutfit) {
  const id = explicitOutfit || (u && u.team === 'p' ? resolveUnitOutfit(u) : u && u.prom ? 'promoted' : 'trainee');
  return OUTFITS[id] || OUTFITS.trainee;
}

/* Resolve a named character (player or NPC/boss) into a clean unit descriptor for Cutscenes / World Map */
export function resolveActorDescriptor(name) {
  const clean = String(name || '').split(' ').pop();
  // Check active battle units first
  if (ctxState.S && ctxState.S.units) {
    const live = ctxState.S.units.find((u) => u.name === name || u.name.split(' ').pop() === clean);
    if (live) return live;
  }
  const fromPl = PL.find((p) => p.name === clean) || (RECRUIT_PL[clean] ? RECRUIT_PL[clean] : null);
  if (fromPl) {
    return {
      ...fromPl,
      id: `actor_${fromPl.unitId}`,
      team: 'p',
      wup: {},
    };
  }
  const presets = {
    巴尔德温: {
      unitId: 'baldwin',
      name: '巴尔德温',
      cls: 'lord',
      team: 'p',
      prom: 1,
      wps: ['silver_sword'],
      look: { hair: '#e4e8f0', eye: '#4a7bb8', armor: '#d8dee8', style: 0, acc: 'circlet' },
    },
    伊索尔德: {
      unitId: 'isolde',
      name: '伊索尔德',
      cls: 'mage',
      team: 'e',
      boss: 1,
      prom: 1,
      wps: ['arcane_staff'],
      look: { hair: '#1d1c24', eye: '#e09a3a', armor: '#5a1e2a', style: 1, acc: 'crown' },
    },
    格伦瓦尔德: {
      unitId: 'grunwald',
      name: '格伦瓦尔德',
      cls: 'count',
      team: 'e',
      boss: 1,
      prom: 1,
      wps: ['steel_lance'],
      look: { hair: '#b8bcc4', eye: '#a83a2a', armor: '#3a3b42', style: 0, acc: 'scar' },
    },
    巴尔克: {
      unitId: 'balke',
      name: '巴尔克',
      cls: 'fighter',
      team: 'e',
      boss: 1,
      wps: ['battle_axe'],
      look: { hair: '#4a2d1b', eye: '#553322', armor: '#6e4934', style: 3, acc: 'band' },
    },
    扎哈德: {
      unitId: 'zahad',
      name: '扎哈德',
      cls: 'wyvern',
      team: 'e',
      boss: 1,
      prom: 1,
      wps: ['battle_axe'],
      look: { hair: '#2a221d', eye: '#c48a34', armor: '#4c523c', style: 3, acc: 'helm' },
    },
    芙蕾雅: {
      unitId: 'freya',
      name: '芙蕾雅',
      cls: 'falcon',
      team: 'p',
      prom: 1,
      wps: ['silver_lance'],
      look: { hair: '#b6d4f0', eye: '#3c78b8', armor: '#e2eaf4', style: 1, acc: 'circlet' },
    },
    村长: {
      unitId: 'villager',
      name: '村长',
      cls: 'priest',
      team: 'p',
      wps: ['heal'],
      look: { hair: '#9a968e', eye: '#5a4a3a', armor: '#7a6852', style: 0 },
    },
    老猎户: {
      unitId: 'hunter_npc',
      name: '老猎户',
      cls: 'archer',
      team: 'p',
      wps: ['hunter_bow'],
      look: { hair: '#6a5b4a', eye: '#4a3d2a', armor: '#5a6342', style: 0 },
    },
  };
  if (presets[clean]) {
    return { id: `actor_${presets[clean].unitId}`, wup: {}, ...presets[clean] };
  }
  return {
    id: `actor_${clean || 'knight'}`,
    unitId: NPC[clean] || 'soldier',
    name: clean || '骑士',
    cls: 'soldier',
    team: 'e',
    wps: ['iron_lance'],
    wup: {},
    look: { hair: '#4a3b2c', eye: '#444', armor: '#68544c', style: 0, acc: 'helm' },
  };
}

/* Guard MeshStandardMaterial against degenerate-UV tangent NaN/Inf in perturbNormal2Arb (GLSL ES 1.00 safe!) */
function applyPbrNanGuard(mat, cacheTag = 'pbr_nan_guard_v3') {
  if (!mat || mat.userData._hasNanGuard) return;
  mat.userData._hasNanGuard = true;
  const prevCompile = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => cacheTag;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `gl_FragColor.rgb = vec3(
         (gl_FragColor.r >= 0.0 && gl_FragColor.r <= 65000.0) ? gl_FragColor.r : diffuseColor.r,
         (gl_FragColor.g >= 0.0 && gl_FragColor.g <= 65000.0) ? gl_FragColor.g : diffuseColor.g,
         (gl_FragColor.b >= 0.0 && gl_FragColor.b <= 65000.0) ? gl_FragColor.b : diffuseColor.b
       );
       #include <dithering_fragment>`
    );
  };
  mat.needsUpdate = true;
}

/* Inject a subtle, crisp Japanese 3D anime Fresnel rim light into MeshStandardMaterial (GLSL ES 1.00 safe!) */
function applyAnimeFresnelRim(mat, rimHex = 0xdff0ff, rimPower = 3.2, rimStrength = 0.24) {
  if (!mat || mat.userData._hasAnimeRim) return;
  mat.userData._hasAnimeRim = true;
  const rimCol = new THREE.Color(rimHex);
  mat.customProgramCacheKey = () => `anime_fresnel_rim_v3_${rimHex}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAnimeRimColor = { value: rimCol };
    shader.uniforms.uAnimeRimPower = { value: rimPower };
    shader.uniforms.uAnimeRimStrength = { value: rimStrength };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uAnimeRimColor;
        uniform float uAnimeRimPower;
        uniform float uAnimeRimStrength;`
      )
      .replace(
        '#include <dithering_fragment>',
        `gl_FragColor.rgb = vec3(
           (gl_FragColor.r >= 0.0 && gl_FragColor.r <= 65000.0) ? gl_FragColor.r : diffuseColor.r,
           (gl_FragColor.g >= 0.0 && gl_FragColor.g <= 65000.0) ? gl_FragColor.g : diffuseColor.g,
           (gl_FragColor.b >= 0.0 && gl_FragColor.b <= 65000.0) ? gl_FragColor.b : diffuseColor.b
         );
         vec3 animeRimN = normalize(normal);
         vec3 animeRimV = normalize(vViewPosition);
         float animeNdotV = dot(animeRimN, animeRimV);
         if (animeNdotV >= -1.0 && animeNdotV <= 1.0) {
           float animeFresnel = pow(1.0 - max(animeNdotV, 0.0), uAnimeRimPower);
           gl_FragColor.rgb += uAnimeRimColor * animeFresnel * uAnimeRimStrength;
         }
         #include <dithering_fragment>`
      );
  };
  mat.needsUpdate = true;
}

/* Build a subtle Inverted-Hull Anime Outline SkinnedMesh locked to the same skeleton */
function addAnimeOutlineToModel(sceneObj) {
  const outlineMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#271e32'),
    side: THREE.BackSide,
    depthWrite: true,
  });

  const targets = [];
  sceneObj.traverse((o) => {
    if (o.isMesh && !o.userData._isAnimeOutline) targets.push(o);
  });

  for (const mesh of targets) {
    if (!mesh.geometry) continue;
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    const geoH = bb ? Math.max(0.01, bb.max.y - bb.min.y) : 1.75;
    // Ultra-fine proportional outline (~0.18% of character geometry height -> crisp ~3mm manga line!)
    const width = geoH * 0.0018;

    const mat = outlineMat.clone();
    mat.customProgramCacheKey = () => `anime_outline_v1_${width.toFixed(5)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uOutlineWidth = { value: width };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uOutlineWidth;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normalize(objectNormal) * uOutlineWidth;`);
    };

    let outlineMesh;
    if (mesh.isSkinnedMesh) {
      outlineMesh = new THREE.SkinnedMesh(mesh.geometry, mat);
      outlineMesh.bind(mesh.skeleton, mesh.bindMatrix);
    } else {
      outlineMesh = new THREE.Mesh(mesh.geometry, mat);
    }
    outlineMesh.name = `${mesh.name}_animeOutline`;
    outlineMesh.userData._isAnimeOutline = true;
    outlineMesh.position.copy(mesh.position);
    outlineMesh.quaternion.copy(mesh.quaternion);
    outlineMesh.scale.copy(mesh.scale);
    outlineMesh.castShadow = false;
    outlineMesh.receiveShadow = false;
    if (mesh.parent) mesh.parent.add(outlineMesh);
  }
}

/* Enhance imported external GLB materials according to active art direction style:
 * - 'anime_cel'     (Plan A): Pure Japanese cel-shaded MeshToonMaterial + 3-step luminous ramp + fine Inverted-Hull Outline
 * - 'realistic_pbr' (Plan B): Pure refined adult dark-fantasy MeshStandardMaterial + crisp PBR metal/leather/skin + PMREM (NO outline)
 * - 'auto'          : Balanced luminous anime+PBR hybrid
 */
function stylizeGlb(sceneObj, teamHex, outfitCfg, styleMode = currentRenderStyle) {
  const pal = outfitCfg && outfitCfg.palette;
  const isPureAnime = styleMode === 'anime_cel';
  const isPureRealistic = styleMode === 'realistic_pbr';

  sceneObj.traverse((o) => {
    if (!o.isMesh || o.userData._isAnimeOutline) return;
    o.castShadow = true;
    o.receiveShadow = false;
    if (!o.material) return;

    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const nextMats = mats.map((orig) => {
      if (isPureAnime) {
        // Plan A: 100% pure Japanese cel-shaded anime (NO PBR oiliness, NO normal noise!)
        const toon = new THREE.MeshToonMaterial({
          color: orig.color ? orig.color.clone() : new THREE.Color(0xffffff),
          map: orig.map || null,
          gradientMap: getAnimeToonGradientMap(),
          emissive: new THREE.Color(0xffffff),
          emissiveMap: orig.map || null,
          emissiveIntensity: 0.14,
          transparent: !!orig.transparent,
          opacity: orig.opacity ?? 1,
          side: orig.side ?? THREE.FrontSide,
        });
        return toon;
      }

      const m = orig.clone();
      if (m.isMeshStandardMaterial) {
        if (isPureRealistic) {
          // Plan B: 100% cohesive adult realistic dark fantasy PBR (BDO / FFXVI) — zero cartoon cel shading, zero outline!
          if (m.map) {
            m.emissiveMap = m.map;
            m.emissive = new THREE.Color(0xffffff);
            m.emissiveIntensity = 0.06; // subtle gentle shadow lift without flattening natural skin anatomy
          }
          if (m.normalMap && m.normalScale) {
            m.normalScale.set(0.72, 0.72);
          }
          // Guard against degenerate-UV perturbNormal2Arb / GGX NaN singularities on 30k remeshed GLBs
          m.roughness = Math.max(0.38, m.roughness ?? 0.65);
          m.metalness = Math.min(0.92, m.metalness ?? 0.35);
          m.envMapIntensity = 1.18;
          applyPbrNanGuard(m, 'realistic_pbr_nan_guard');
          return m;
        }

        // Default 'auto' luminous anime + PBR hybrid
        const idStr = `${o.name || ''} ${m.name || ''}`;
        const isSkinOrFace = /face|skin|head|cheek|eye|mouth|body_skin/i.test(idStr);
        const isHair = /hair|bang|pony|braid/i.test(idStr);
        if (m.map) {
          m.emissiveMap = m.map;
          m.emissive = new THREE.Color(0xffffff);
          m.emissiveIntensity = isSkinOrFace ? 0.2 : 0.16;
        } else {
          m.emissive = new THREE.Color(pal && pal.glowTrim ? pal.glowTrim : 0x303848);
          m.emissiveIntensity = pal && pal.glowTrim ? 0.16 : 0.08;
        }
        if (m.normalMap && m.normalScale) m.normalScale.set(0.35, 0.35);
        if (isSkinOrFace) {
          m.metalness = 0.0;
          m.roughness = 0.78;
          m.envMapIntensity = 0.45;
        } else if (isHair) {
          m.metalness = 0.05;
          m.roughness = 0.48;
          m.envMapIntensity = 0.78;
        } else {
          m.roughness = Math.max(0.46, Math.min(0.85, m.roughness ?? 0.62));
          m.envMapIntensity = 1.1;
          if (pal && pal.armor && /armor|plate|chest|cloth|cape/i.test(idStr)) {
            m.color.lerp(new THREE.Color(pal.armor), 0.38);
          }
        }
        applyAnimeFresnelRim(m, 0xdff2ff, 3.6, 0.16);
      }
      return m;
    });
    o.material = Array.isArray(o.material) ? nextMats : nextMats[0];
  });

  if (isPureAnime) {
    addAnimeOutlineToModel(sceneObj);
  }
}

/* Realistic Proportioned 3D Mount (Tall Warhorse / Winged Pegasus / Armored Wyvern)
 * Scaled cleanly to 1:1 realistic human rider (~1.82m tall).
 */
function buildRealisticMount3D(cls, teamColor, outfitCfg) {
  const mount = new THREE.Group();
  const isWyvern = cls === 'wyvern';
  const isPeg = cls === 'peg' || cls === 'falcon' || cls === 'pegsis';
  const pal = outfitCfg && outfitCfg.palette;
  const bodyCol = isWyvern ? '#385239' : isPeg ? '#f0f4fc' : '#654128';
  const maneCol = isWyvern ? '#1f2d21' : isPeg ? '#dcc27c' : '#2c1b10';
  const bardingCol = (pal && pal.cape) || teamColor;

  const bodyMat = makeMat(bodyCol, { roughness: isWyvern ? 0.5 : 0.62, metalness: isWyvern ? 0.12 : 0.04 });
  const accentMat = makeMat(maneCol, { roughness: 0.72 });
  const bardingMat = makeMat(bardingCol, { roughness: 0.5, metalness: 0.18, doubleSide: true });
  const steelMat = makeMat((pal && pal.trim) || '#cfd8e4', { roughness: 0.25, metalness: 0.85 });

  // Sculpted muscular barrel torso (capsule-like stretched sphere + chest/haunch mass)
  const chestMass = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), bodyMat);
  chestMass.scale.set(0.88, 1.0, 1.15);
  chestMass.position.set(0, 1.08, 0.34);
  chestMass.castShadow = true;

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.27, 0.92, 14), bodyMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 1.07, 0);
  barrel.castShadow = true;

  const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.31, 14, 12), bodyMat);
  haunch.scale.set(0.88, 1.0, 1.1);
  haunch.position.set(0, 1.07, -0.38);
  haunch.castShadow = true;
  mount.add(chestMass, barrel, haunch);

  // Armored caparison / saddle cloth + gold-trimmed saddle
  const barding = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.34, 0.72, 14, 1, false, -Math.PI * 0.75, Math.PI * 1.5), bardingMat);
  barding.rotation.z = Math.PI / 2;
  barding.rotation.y = Math.PI / 2;
  barding.position.set(0, 1.08, -0.02);
  const breastPlate = new THREE.Mesh(new THREE.SphereGeometry(0.33, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), steelMat);
  breastPlate.rotation.x = Math.PI * 0.45;
  breastPlate.position.set(0, 1.08, 0.42);
  mount.add(barding, breastPlate);

  // Arched sculpted neck + equine/draconic head + chamfron armor
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.66, 12), bodyMat);
  neck.position.set(0, 1.42, 0.62);
  neck.rotation.x = 0.48;
  neck.castShadow = true;
  mount.add(neck);

  const headGrp = new THREE.Group();
  headGrp.position.set(0, 1.72, 0.86);
  headGrp.rotation.x = 0.28;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), bodyMat);
  skull.scale.set(0.82, 0.92, 1.35);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.095, 0.28, 10), bodyMat);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, -0.04, 0.19);
  const chamfron = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 6), steelMat);
  chamfron.rotation.x = Math.PI * 0.45;
  chamfron.position.set(0, 0.06, 0.14);
  headGrp.add(skull, muzzle, chamfron);

  if (isWyvern) {
    for (const sx of [-0.07, 0.07]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.34, 6), accentMat);
      horn.position.set(sx, 0.14, -0.08);
      horn.rotation.set(-0.75, 0, sx * 2.2);
      headGrp.add(horn);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 1.18, 8), bodyMat);
    tail.position.set(0, 0.96, -1.04);
    tail.rotation.x = -1.35;
    mount.add(tail);
  } else {
    // Ears, flowing mane, flowing horse tail
    for (const sx of [-0.06, 0.06]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.11, 5), bodyMat);
      ear.position.set(sx, 0.14, -0.04);
      headGrp.add(ear);
    }
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.56, 0.14), accentMat);
    mane.position.set(0, 1.46, 0.48);
    mane.rotation.x = 0.48;
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.72, 8), accentMat);
    tail.position.set(0, 0.84, -0.78);
    tail.rotation.x = -0.35;
    mount.add(mane, tail);
  }
  mount.add(headGrp);

  // Slender articulated equine legs (upper leg + cannon bone + hoof)
  const legs = [];
  const legPos = [
    [-0.17, 0.88, 0.42],
    [0.17, 0.88, 0.42],
    [-0.17, 0.88, -0.44],
    [0.17, 0.88, -0.44],
  ];
  const hoofMat = makeMat('#241c17', { roughness: 0.65 });
  for (const [lx, ly, lz] of legPos) {
    const p = new THREE.Group();
    p.position.set(lx, ly, lz);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.048, 0.44, 8), bodyMat);
    upper.position.y = -0.22;
    upper.castShadow = true;
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.4, 8), bodyMat);
    lower.position.y = -0.62;
    lower.castShadow = true;
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.07, 8), hoofMat);
    hoof.position.y = -0.84;
    p.add(upper, lower, hoof);
    mount.add(p);
    legs.push(p);
  }

  // Sweeping layered wings for Pegasus & Wyvern
  const wings = [];
  if (isPeg || isWyvern) {
    const wingMat = makeMat(isWyvern ? '#4a6842' : '#f6f9ff', { roughness: 0.42, doubleSide: true });
    const wingEdgeMat = makeMat(isWyvern ? '#2c3d29' : '#dce8fa', { roughness: 0.45, doubleSide: true });
    for (const side of [-1, 1]) {
      const wp = new THREE.Group();
      wp.position.set(side * 0.24, 1.24, 0.14);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.038, 0.5), wingMat);
      inner.position.set(side * 0.42, 0.08, -0.08);
      inner.rotation.z = side * 0.18;
      inner.castShadow = true;
      const outer = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.03, 0.36), wingEdgeMat);
      outer.position.set(side * 1.06, 0.22, -0.22);
      outer.rotation.z = side * 0.32;
      outer.rotation.y = -side * 0.18;
      outer.castShadow = true;
      wp.add(inner, outer);
      mount.add(wp);
      wings.push({ pivot: wp, side });
    }
  }

  return {
    mount,
    legs,
    wings,
    riderY: 1.28,
    hoverY: isWyvern || isPeg ? 0.42 : 0,
  };
}

/* Build True 7.5-Head Realistic Dark-Fantasy Anime 3D Humanoid Character
 * Total standing height: 1.75–1.95 units (7.5–7.8 head-to-body ratio, NO chibi/blocky shapes).
 */
export function buildRealisticHumanoid3D(u, opts = {}) {
  const root = new THREE.Group();
  const L = u.look || { hair: '#8a6a4a', eye: '#3b6ea8', armor: '#96a0ac', style: 0 };
  const teamCol = (TEAM[u.team] || TEAM.p).c;
  const moveType = u.cls ? mtOf(u) : 'inf';
  const isMount = !opts.dismounted && (moveType === 'cav' || moveType === 'fly');
  const isArmor = moveType === 'arm' || u.cls === 'count';
  const cid = canonIdOf(u);
  const targetH = UNIT_HEIGHTS[cid] || (u.boss ? 1.92 : isArmor ? 1.88 : 1.82);
  const outfitCfg = getOutfitConfig(u, opts.outfit);
  const pal = outfitCfg.palette || null;
  const isPromotedLook = outfitCfg.id !== 'trainee' || !!u.prom;

  let mountRig = null;
  if (isMount) {
    mountRig = buildRealisticMount3D(u.cls, teamCol, outfitCfg);
    root.add(mountRig.mount);
  }

  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = mountRig ? mountRig.riderY : 0;
  // Scale body so standing human is exact realistic height (1.75 - 1.95m)
  const heightScale = targetH / 1.82;
  bodyRoot.scale.setScalar(heightScale);
  root.add(bodyRoot);

  // Outfit-aware PBR materials
  const armorHex = (pal && pal.armor) || L.armor || '#98a2ae';
  const capeHex = (pal && pal.cape) || teamCol;
  const trimHex = (pal && pal.trim) || (isPromotedLook ? '#e6be58' : '#b4beca');
  const accentHex = (pal && pal.accent) || (u.team === 'e' ? '#582224' : '#273a58');

  const armorMat = makeMat(armorHex, {
    roughness: pal?.roughness ?? (isArmor ? 0.28 : 0.4),
    metalness: pal?.metalness ?? (isArmor ? 0.72 : 0.45),
  });
  const undersuitMat = makeMat(accentHex, { roughness: 0.74, metalness: 0.06 });
  const capeMat = makeMat(capeHex, { roughness: 0.68, metalness: 0.06, doubleSide: true });
  const trimMat = makeMat(trimHex, {
    roughness: 0.24,
    metalness: 0.88,
    emissive: pal?.glowTrim || '#000000',
    emissiveIntensity: pal?.glowTrim ? 0.35 : 0,
  });
  // Soft Japanese 3D anime skin (luminous warm subsurface feel) + silky anime hair + crisp PBR metal armor
  const skinMat = makeMat(u.boss ? '#f2d6c0' : '#fce4d2', {
    roughness: 0.72,
    metalness: 0.0,
    emissive: '#4d2e22',
    emissiveIntensity: 0.14,
  });
  skinMat.envMapIntensity = 0.42;
  const hairMat = makeMat(L.hair || '#4a3525', {
    roughness: 0.42,
    metalness: 0.08,
    emissive: L.hair || '#4a3525',
    emissiveIntensity: 0.06,
  });
  const bootMat = makeMat('#2d221c', { roughness: 0.58, metalness: 0.16 });
  const furMat = makeMat((pal && pal.furTrim) || '#e6ecf2', { roughness: 0.92, metalness: 0.0 });

  // Pelvis / Hip anchor at y = 0.94 (long realistic legs: 0.94 / 1.82 = 51.6% of total height!)
  const pelvisY = isMount ? 0.06 : 0.94;

  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  leftLeg.position.set(-0.105, pelvisY, 0);
  rightLeg.position.set(0.105, pelvisY, 0);

  const thighRTop = isArmor ? 0.095 : 0.078;
  const thighRBot = isArmor ? 0.078 : 0.062;
  const calfRTop = isArmor ? 0.072 : 0.056;
  const calfRBot = isArmor ? 0.052 : 0.042;

  for (const [idx, lg] of [leftLeg, rightLeg].entries()) {
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(thighRTop, thighRBot, 0.44, 10), undersuitMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;

    // Armored cuisse (thigh plate)
    const cuisse = new THREE.Mesh(new THREE.CylinderGeometry(thighRTop * 1.06, thighRBot * 1.04, 0.26, 10), armorMat);
    cuisse.position.y = -0.2;
    cuisse.castShadow = true;

    // Sculpted knee poleyn
    const knee = new THREE.Mesh(new THREE.SphereGeometry(thighRBot * 1.06, 10, 8), trimMat);
    knee.position.set(0, -0.45, 0.025);
    knee.scale.set(0.95, 1.05, 0.88);

    // Tapered shin greave
    const greave = new THREE.Mesh(new THREE.CylinderGeometry(calfRTop, calfRBot, 0.38, 10), armorMat);
    greave.position.y = -0.65;
    greave.castShadow = true;

    // Sculpted knight riding boot
    const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.22), bootMat);
    bootFoot.position.set(0, -0.885, 0.048);
    bootFoot.castShadow = true;
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), trimMat);
    toeCap.scale.set(0.95, 0.72, 1.35);
    toeCap.position.set(0, -0.895, 0.15);

    lg.add(thigh, cuisse, knee, greave, bootFoot, toeCap);
    if (isMount) {
      lg.rotation.x = -0.58;
      lg.rotation.z = idx === 0 ? 0.34 : -0.34;
    }
  }
  bodyRoot.add(leftLeg, rightLeg);

  // Torso group anchored at pelvis (y = 0.94 -> shoulders at +0.52 = 1.46)
  const torso = new THREE.Group();
  torso.position.y = pelvisY;
  bodyRoot.add(torso);

  const hipW = isArmor ? 0.22 : 0.165;
  const waistW = isArmor ? 0.19 : 0.135;
  const chestW = isArmor ? 0.28 : 0.205;

  // Sculpted tapered abdomen / waist corset
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(waistW * 1.08, hipW * 0.96, 0.24, 12), undersuitMat);
  waist.scale.set(1.12, 1, 0.74);
  waist.position.y = 0.12;
  waist.castShadow = true;
  torso.add(waist);

  // Sculpted chest cuirass (tapered athletic V-silhouette)
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(chestW, waistW * 1.04, 0.32, 12), armorMat);
  chest.scale.set(1.15, 1, 0.72);
  chest.position.y = 0.38;
  chest.castShadow = true;
  torso.add(chest);

  // Chest crest emblem & gorget collar
  const gorget = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 8, 16), trimMat);
  gorget.rotation.x = Math.PI / 2;
  gorget.position.set(0, 0.535, 0.01);
  const chestCrest = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), trimMat);
  chestCrest.scale.set(0.9, 1.35, 0.35);
  chestCrest.position.set(0, 0.42, chestW * 0.72);
  torso.add(gorget, chestCrest);

  // Sculpted waist belt + buckle + split battle skirt / armored faulds (tassets)
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(waistW * 1.15, waistW * 1.18, 0.06, 12), bootMat);
  belt.scale.set(1.12, 1, 0.78);
  belt.position.y = 0.12;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.068, 0.032), trimMat);
  buckle.position.set(0, 0.12, waistW * 0.92);
  torso.add(belt, buckle);

  // Flowing split battle tassets & front/back tabard panels
  const tabardFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.38, 0.022), capeMat);
  tabardFront.position.set(0, -0.07, hipW * 0.76);
  tabardFront.rotation.x = -0.1;
  const tabardTrim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.026), trimMat);
  tabardTrim.position.set(0, -0.25, hipW * 0.79);
  torso.add(tabardFront, tabardTrim);

  for (const sx of [-1, 1]) {
    const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.28, 0.19), armorMat);
    tasset.position.set(sx * (hipW * 0.92), -0.04, 0);
    tasset.rotation.z = -sx * 0.16;
    tasset.castShadow = true;
    torso.add(tasset);
  }

  // Layered Shoulder Pauldrons (scales dynamically with Promoted / Royal / Obsidian outfits)
  const pScale = (pal && pal.pauldronScale) || (isArmor ? 1.25 : 1.0);
  const pRad = (isArmor ? 0.12 : 0.088) * pScale;
  for (const sx of [-1, 1]) {
    const pGrp = new THREE.Group();
    pGrp.position.set(sx * (chestW * 1.12), 0.5, 0);
    const mainDome = new THREE.Mesh(new THREE.SphereGeometry(pRad, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), armorMat);
    mainDome.scale.set(1.12, 0.85, 1.1);
    mainDome.rotation.z = -sx * 0.32;
    mainDome.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(pRad * 0.95, 0.014, 6, 14), trimMat);
    rim.rotation.x = Math.PI / 2;
    rim.rotation.y = sx * 0.32;
    rim.position.y = -0.01;
    pGrp.add(mainDome, rim);

    if (isPromotedLook || isArmor) {
      // Secondary layered winged pauldron tier
      const tier2 = new THREE.Mesh(new THREE.SphereGeometry(pRad * 0.78, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58), trimMat);
      tier2.position.set(sx * 0.03, 0.055, 0);
      tier2.rotation.z = -sx * 0.45;
      pGrp.add(tier2);
    }
    torso.add(pGrp);
  }

  // Fur mantle collar for Winter Cloak / Northern Knights
  if (pal && pal.furTrim) {
    const furCollar = new THREE.Mesh(new THREE.TorusGeometry(chestW * 0.98, 0.068, 10, 18), furMat);
    furCollar.rotation.x = Math.PI / 2;
    furCollar.scale.set(1.12, 0.85, 1);
    furCollar.position.set(0, 0.54, -0.01);
    torso.add(furCollar);
  }

  // Sweeping Tapered Hero Cape / Mantle (multi-panel cloth silhouette)
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.53, -chestW * 0.74);
  const capeLen = (pal?.capeScale || (isPromotedLook ? 1.28 : 0.92)) * 0.82;
  const capeGeo = new THREE.PlaneGeometry(chestW * 2.15, capeLen, 4, 6);
  // Taper top narrower than billowing hem
  const cPos = capeGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const cy = cPos.getY(i);
    const frac = (capeLen * 0.5 - cy) / capeLen; // 0 at shoulders, 1 at hem
    cPos.setX(i, cPos.getX(i) * (0.68 + frac * 0.56));
    cPos.setZ(i, -Math.sin(frac * Math.PI) * 0.07 - frac * 0.08);
  }
  capeGeo.computeVertexNormals();
  const capeMesh = new THREE.Mesh(capeGeo, capeMat);
  capeMesh.position.set(0, -capeLen * 0.5, -0.02);
  capeMesh.castShadow = true;
  capePivot.add(capeMesh);
  torso.add(capePivot);

  // === Sculpted 7.5-Head Realistic Anime Head (head height ~0.235 out of 1.82!) ===
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.11, 10), skinMat);
  neck.position.y = 0.57;
  torso.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 0.725; // Top of head reaches ~0.725 + 0.155 + 0.94 = 1.82m!
  torso.add(headGroup);

  // Slender oval cranium + gently tapered anime jawline (NOT a round chibi ball!)
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 14), skinMat);
  cranium.scale.set(0.88, 1.04, 0.94);
  cranium.position.y = 0.02;
  cranium.castShadow = true;
  const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.11, 12), skinMat);
  jaw.rotation.x = Math.PI;
  jaw.scale.set(0.92, 1, 0.85);
  jaw.position.set(0, -0.058, 0.012);
  headGroup.add(cranium, jaw);

  // Refined Fire Emblem Japanese 3D anime face (expressive eyes + lash line + catchlight + delicate mouth)
  const scleraMat = makeMat('#ffffff', { roughness: 0.15, emissive: '#ffffff', emissiveIntensity: 0.25 });
  const irisMat = makeMat(L.eye || '#3468a8', { roughness: 0.12, emissive: L.eye || '#3468a8', emissiveIntensity: 0.32 });
  const lashMat = makeMat('#1f181c', { roughness: 0.6 });
  const highlightMat = makeMat('#ffffff', { roughness: 0.05, emissive: '#ffffff', emissiveIntensity: 0.9 });
  const browMat = makeMat(L.hair || '#3a2a1e', { roughness: 0.65 });
  const blushMat = makeMat('#f09a96', { roughness: 0.85, emissive: '#e07a74', emissiveIntensity: 0.12 });
  for (const sx of [-1, 1]) {
    const scl = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.026, 0.01), scleraMat);
    scl.position.set(sx * 0.038, 0.002, 0.094);
    const iris = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.012), irisMat);
    iris.position.set(sx * 0.037, 0.0, 0.097);
    const catchlight = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.014), highlightMat);
    catchlight.position.set(sx * 0.033, 0.007, 0.098);
    const lash = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.006, 0.013), lashMat);
    lash.position.set(sx * 0.039, 0.016, 0.096);
    lash.rotation.z = -sx * 0.07;
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.006, 0.01), browMat);
    brow.position.set(sx * 0.038, 0.029, 0.096);
    brow.rotation.z = -sx * 0.08;
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), blushMat);
    cheek.scale.set(1.2, 0.6, 0.3);
    cheek.position.set(sx * 0.052, -0.022, 0.088);
    headGroup.add(scl, iris, catchlight, lash, brow, cheek);
  }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0045, 0.008), makeMat('#c4746e', { roughness: 0.6 }));
  mouth.position.set(0, -0.048, 0.086);
  headGroup.add(mouth);

  // Hair / Knight Helmet / Royal Circlet / Cleric Veil
  if (L.acc === 'helm' || (isArmor && !u.boss)) {
    const helmMat = makeMat(pal?.armor || '#8a929e', { roughness: 0.26, metalness: 0.82 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), helmMat);
    dome.scale.set(0.92, 1.05, 0.98);
    dome.position.y = 0.025;
    dome.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.042, 0.11), trimMat);
    visor.position.set(0, 0.025, 0.068);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.24, 6), capeMat);
    crest.position.set(0, 0.18, -0.04);
    crest.rotation.x = -0.45;
    headGroup.add(dome, visor, crest);
  } else {
    // Sculpted layered hair crown + side locks + front bangs
    const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.68), hairMat);
    hairCrown.scale.set(0.94, 1.06, 1.0);
    hairCrown.position.set(0, 0.028, -0.008);
    hairCrown.castShadow = true;
    headGroup.add(hairCrown);

    // Side face-framing hair locks
    for (const sx of [-1, 1]) {
      const sideLock = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.22, 6), hairMat);
      sideLock.rotation.x = Math.PI;
      sideLock.position.set(sx * 0.092, -0.035, 0.032);
      sideLock.rotation.z = sx * 0.12;
      headGroup.add(sideLock);
    }

    // Layered front bangs
    for (let i = -2; i <= 2; i++) {
      const bang = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.095, 5), hairMat);
      bang.rotation.x = Math.PI * 0.92;
      bang.position.set(i * 0.032, 0.052, 0.094 - Math.abs(i) * 0.01);
      bang.rotation.z = i * 0.08;
      headGroup.add(bang);
    }

    if (L.style === 1) {
      // Flowing shoulder/mid-back hair curtain
      const backHair = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.135, 0.38, 10, 1, false, Math.PI * 0.55, Math.PI * 0.9), hairMat);
      backHair.position.set(0, -0.14, -0.02);
      backHair.castShadow = true;
      headGroup.add(backHair);
    } else if (L.style === 2) {
      // Dynamic high ponytail
      const pony = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.34, 8), hairMat);
      pony.position.set(0, 0.02, -0.17);
      pony.rotation.x = -0.85;
      headGroup.add(pony);
    } else if (L.style === 3) {
      // Swept warrior spikes
      for (let i = 0; i < 5; i++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.15, 5), hairMat);
        sp.position.set((i - 2) * 0.044, 0.14, -0.02);
        sp.rotation.z = (2 - i) * 0.24;
        sp.rotation.x = -0.25;
        headGroup.add(sp);
      }
    }

    if (L.acc === 'circlet' || u.lord || (pal && pal.crown)) {
      const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.013, 6, 18), trimMat);
      circlet.rotation.x = Math.PI / 2;
      circlet.position.set(0, 0.072, 0);
      const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.02, 0), makeMat('#78d8ff', { emissive: '#48b8ff', emissiveIntensity: 1.1 }));
      jewel.position.set(0, 0.075, 0.115);
      headGroup.add(circlet, jewel);
    } else if (L.acc === 'band') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.122, 0.032, 14), makeMat('#a83228'));
      band.position.y = 0.068;
      headGroup.add(band);
    } else if (L.acc === 'hood') {
      const veil = new THREE.Mesh(
        new THREE.SphereGeometry(0.138, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.72),
        makeMat('#f4efe4', { roughness: 0.78, doubleSide: true })
      );
      veil.position.set(0, 0.035, -0.024);
      headGroup.add(veil);
    }
  }

  if (u.boss || L.acc === 'crown') {
    const bossCrown = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.018, 6, 14), trimMat);
    bossCrown.rotation.x = Math.PI / 2;
    bossCrown.position.y = 0.12;
    headGroup.add(bossCrown);
  }

  // === Articulated Slender Arms + Forearm Bracers + Right-Hand Weapon Socket ===
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  leftArm.position.set(-(chestW * 1.16), 0.47, 0);
  rightArm.position.set(chestW * 1.16, 0.47, 0);

  const armR = isArmor ? 0.056 : 0.044;
  for (const [idx, arm] of [leftArm, rightArm].entries()) {
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(armR, armR * 0.86, 0.29, 8), undersuitMat);
    upper.position.y = -0.145;
    upper.castShadow = true;
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(armR * 0.94, 8, 6), trimMat);
    elbow.position.y = -0.29;
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(armR * 0.88, armR * 0.72, 0.26, 8), armorMat);
    forearm.position.y = -0.42;
    forearm.castShadow = true;
    const gauntlet = new THREE.Mesh(new THREE.SphereGeometry(armR * 0.82, 8, 6), bootMat);
    gauntlet.position.y = -0.56;
    arm.add(upper, elbow, forearm, gauntlet);

    if (idx === 1) {
      const rightHandAnchor = new THREE.Group();
      rightHandAnchor.name = 'rightHandAnchor';
      rightHandAnchor.position.set(0, -0.56, 0.04);
      arm.add(rightHandAnchor);
    }
  }
  torso.add(leftArm, rightArm);

  // Kite Shield on left arm for knights / armors / paladins
  if (isArmor || u.cls === 'cav' || u.cls === 'paladin' || u.cls === 'guardk') {
    const shield = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.46, 0.3), capeMat);
    const border = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.5, 0.34), trimMat);
    shield.add(border, plate);
    shield.position.set(-0.075, -0.36, 0.08);
    shield.castShadow = true;
    leftArm.add(shield);
  }

  // Attach initial equipped 3D weapon via WeaponAttachmentSystem (skipped when hideWeapon is true for unarmed cutscenes!)
  const eqId = getEquippedWeaponId(u);
  const upLv = (u.wup && u.wup[eqId]) || 0;
  const hideWeapon = !!opts.hideWeapon;
  const attachedWeapon = hideWeapon ? null : WeaponAttachmentSystem.attach(root, eqId, upLv, { scale: 1.0 });

  // Collect standard meshes for hit-flash / greyed-out done state
  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh && o.material && o.material.isMeshStandardMaterial) {
      meshes.push({
        mesh: o,
        origColor: o.material.color.clone(),
        origEmissive: o.material.emissive.clone(),
      });
    }
  });

  const rig = {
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
    pelvisY,
    targetH,
    weaponId: eqId,
    upgradeLevel: upLv,
    weaponType: (WP[eqId] && WP[eqId].t) || 'sword',
    unarmed: hideWeapon,
    attachedWeapon,
    outfitId: outfitCfg.id,
    meshes,
    glbRoot: null,
    mixer: null,
    glbActions: null,
    curGlbAction: null,
    setWeapon(weaponId, upgradeLv = 0) {
      const targetRoot = this.glbRoot || this.root;
      this.weaponId = weaponId;
      this.upgradeLevel = upgradeLv;
      this.weaponType = (WP[weaponId] && WP[weaponId].t) || 'sword';
      if (this.unarmed) {
        this.attachedWeapon = null;
        return;
      }
      this.attachedWeapon = WeaponAttachmentSystem.attach(targetRoot, weaponId, upgradeLv, { scale: 1.0 });
    },
  };

  return rig;
}

/* Shared animation driver for procedural 7.5-head rigs (Battlefield, Cutscene Stage, Roster 3D Showcase) */
export function updateProceduralRigPose(rig, state, t, animT = 0, animDur = 0.5, phaseOffset = 0, grey = false) {
  const phase = t * 2.8 + phaseOffset;
  const hover = rig.mountRig ? rig.mountRig.hoverY + Math.sin(t * 4.2 + phaseOffset) * 0.06 : 0;

  // Reset neutral heroic posture
  rig.torso.rotation.set(0, 0, 0);
  rig.torso.position.y = rig.pelvisY;
  rig.headGroup.rotation.set(0, 0, 0);
  rig.leftArm.rotation.set(0.06, 0, 0.14);
  rig.rightArm.rotation.set(-0.24, 0, -0.14);
  if (!rig.mountRig) {
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.rightLeg.rotation.set(0, 0, 0);
  }
  rig.capePivot.rotation.x = 0.1 + Math.sin(t * 3.1 + phaseOffset) * 0.08;

  if (rig.mountRig) {
    for (const w of rig.mountRig.wings) {
      const spd = state === 'move' || state === 'attack' ? 11 : 4.8;
      w.pivot.rotation.z = w.side * (0.18 + Math.sin(t * spd + phaseOffset) * 0.42);
    }
    rig.mountRig.legs.forEach((lg, idx) => {
      lg.rotation.x = state === 'move' ? Math.sin(t * 14 + idx * Math.PI * 0.5) * 0.52 : 0;
    });
  }

  if (state === 'idle') {
    const br = grey ? 0 : Math.sin(phase) * 0.022;
    rig.torso.position.y += br;
    rig.rightArm.rotation.x = -0.22 + br * 2.0;
    rig.leftArm.rotation.x = 0.08 - br * 1.4;
    rig.headGroup.rotation.y = Math.sin(phase * 0.45) * 0.06;
  } else if (state === 'move') {
    const stride = Math.sin(t * 14);
    if (!rig.mountRig) {
      rig.leftLeg.rotation.x = stride * 0.62;
      rig.rightLeg.rotation.x = -stride * 0.62;
    }
    rig.leftArm.rotation.x = -stride * 0.46;
    rig.rightArm.rotation.x = stride * 0.32 - 0.34;
    rig.torso.rotation.x = 0.14;
    rig.torso.position.y += Math.abs(Math.cos(t * 14)) * 0.045;
    rig.capePivot.rotation.x = 0.52 + Math.sin(t * 11) * 0.14;
  } else if (state === 'attack') {
    const k = Math.min(1, animT / Math.max(0.1, animDur));
    if (rig.weaponType === 'bow') {
      const draw = Math.sin(k * Math.PI);
      rig.torso.rotation.y = -0.48 * draw;
      rig.leftArm.rotation.x = -1.35 * draw;
      rig.rightArm.rotation.x = -1.2 * draw;
    } else if (rig.weaponType === 'lance') {
      const thrust = k < 0.35 ? -k / 0.35 : Math.sin(((k - 0.35) / 0.65) * Math.PI);
      rig.torso.rotation.x = 0.24 * Math.max(0, thrust);
      rig.rightArm.rotation.x = -1.38 * thrust - 0.24;
    } else {
      const swing = k < 0.35 ? -k / 0.35 : 1 - ((k - 0.35) / 0.65) * 2.1;
      rig.torso.rotation.y = swing * 0.56;
      rig.torso.rotation.x = k > 0.35 ? 0.2 : -0.1;
      rig.rightArm.rotation.x = k < 0.35 ? -2.1 * (k / 0.35) : -2.1 + ((k - 0.35) / 0.65) * 2.95;
      rig.capePivot.rotation.x = 0.68;
    }
  } else if (state === 'flourish') {
    // Stylish weapon draw / inspection flourish for 3D Dress-up Roster UI
    const k = Math.min(1, animT / Math.max(0.2, animDur));
    const arc = Math.sin(k * Math.PI);
    rig.torso.rotation.y = Math.sin(k * Math.PI * 2) * 0.35;
    rig.rightArm.rotation.x = -0.24 - arc * 1.45;
    rig.rightArm.rotation.z = -0.14 - arc * 0.55;
    rig.leftArm.rotation.x = -0.2 * arc;
    rig.capePivot.rotation.x = 0.15 + arc * 0.48;
  } else if (state === 'cast') {
    const k = Math.min(1, animT / Math.max(0.1, animDur));
    const lift = Math.sin(k * Math.PI);
    rig.torso.position.y += lift * 0.08;
    rig.rightArm.rotation.x = -2.0 * lift;
    rig.leftArm.rotation.x = -1.35 * lift;
    rig.capePivot.rotation.x = 0.45 * lift;
  } else if (state === 'hit') {
    const k = Math.min(1, animT / Math.max(0.1, animDur));
    const recoil = Math.sin(k * Math.PI);
    rig.torso.rotation.x = -0.4 * recoil;
    rig.headGroup.rotation.x = -0.3 * recoil;
    rig.leftArm.rotation.z = 0.55 * recoil;
    rig.rightArm.rotation.z = -0.55 * recoil;
  } else if (state === 'dodge') {
    const k = Math.min(1, animT / Math.max(0.1, animDur));
    const lean = Math.sin(k * Math.PI);
    rig.torso.rotation.z = 0.38 * lean;
    rig.torso.rotation.y = 0.35 * lean;
  } else if (state === 'die') {
    const k = Math.min(1, animT / Math.max(0.1, animDur || 0.5));
    rig.root.rotation.x = -k * 1.45;
  } else if (state === 'talk' || state === 'normal') {
    const br = Math.sin(t * 2.5 + phaseOffset) * 0.02;
    rig.torso.position.y += br;
    rig.headGroup.rotation.x = Math.sin(t * 3.4 + phaseOffset) * 0.055;
    rig.leftArm.rotation.x = -0.25 + Math.sin(t * 2.8 + phaseOffset) * 0.14;
    rig.rightArm.rotation.x = -0.22 + Math.cos(t * 2.4 + phaseOffset) * 0.08;
  } else if (state === 'angry') {
    const pulse = Math.sin(t * 5.2 + phaseOffset);
    rig.torso.rotation.x = 0.14;
    rig.torso.rotation.y = 0.18;
    rig.headGroup.rotation.x = -0.06;
    rig.rightArm.rotation.x = -0.78 + pulse * 0.16;
    rig.leftArm.rotation.x = -0.52 + pulse * 0.12;
    rig.leftLeg.rotation.x = -0.18;
    rig.rightLeg.rotation.x = 0.22;
    rig.capePivot.rotation.x = 0.28 + Math.abs(pulse) * 0.14;
  } else if (state === 'sad') {
    rig.torso.rotation.x = 0.18;
    rig.headGroup.rotation.x = 0.28;
    rig.leftArm.rotation.z = 0.04;
    rig.rightArm.rotation.z = -0.04;
    rig.leftArm.rotation.x = 0.1;
    rig.rightArm.rotation.x = 0.05;
    rig.torso.position.y -= 0.03 + Math.sin(t * 1.6) * 0.015;
  } else if (state === 'surprised') {
    const j = Math.sin(Math.min(1, animT * 2.5) * Math.PI);
    rig.torso.rotation.x = -0.18 - j * 0.12;
    rig.headGroup.rotation.x = -0.12;
    rig.leftArm.rotation.x = -0.65;
    rig.leftArm.rotation.z = 0.36;
    rig.rightArm.rotation.x = -0.58;
    rig.rightArm.rotation.z = -0.32;
  } else if (state === 'happy') {
    const lift = Math.abs(Math.sin(t * 3.8 + phaseOffset));
    rig.torso.position.y += 0.02 + lift * 0.025;
    rig.headGroup.rotation.x = -0.08 + Math.sin(t * 4.2) * 0.06;
    rig.leftArm.rotation.x = -0.45 - lift * 0.12;
    rig.leftArm.rotation.z = 0.26;
    rig.rightArm.rotation.x = -0.36;
  } else if (state === 'hurt') {
    rig.torso.position.y -= 0.14;
    rig.torso.rotation.x = 0.34;
    rig.headGroup.rotation.x = 0.22;
    rig.leftArm.rotation.x = -0.95;
    rig.leftArm.rotation.z = -0.48;
    rig.rightArm.rotation.x = -0.32;
    if (!rig.mountRig) {
      rig.leftLeg.rotation.x = -0.32;
      rig.rightLeg.rotation.x = 0.24;
    }
  }

  if (rig.attachedWeapon) {
    WeaponAttachmentSystem.updateAura(rig.attachedWeapon, t);
  }

  return hover;
}

/* Standalone Full-GLB Outfit System:
 * ZERO cheap procedural floating shoulder balls, chest rhombuses, or cardboard plane capes!
 * Real skins load complete standalone rigged GLBs (`public/assets/models/units/<unitId>_<skinId>.glb`).
 */

/* Capture Mixamo bone references & rest quaternions for live procedural skeletal animation on GLBs */
function collectGlbBones(model) {
  const find = (re) => {
    let found = null;
    model.traverse((o) => {
      if (!found && o.isBone && re.test(o.name)) found = o;
    });
    return found;
  };
  const map = {
    hips: find(/^(mixamorig:?)?Hips$/i),
    spine: find(/^(mixamorig:?)?Spine$/i),
    spine1: find(/^(mixamorig:?)?(Spine01|Spine1)$/i),
    spine2: find(/^(mixamorig:?)?(Spine02|Spine2)$/i),
    neck: find(/^(mixamorig:?)?Neck$/i),
    head: find(/^(mixamorig:?)?Head$/i),
    leftShoulder: find(/^(mixamorig:?)?LeftShoulder$/i),
    leftArm: find(/^(mixamorig:?)?LeftArm$/i),
    leftForeArm: find(/^(mixamorig:?)?LeftForeArm$/i),
    leftHand: find(/^(mixamorig:?)?LeftHand$/i),
    rightShoulder: find(/^(mixamorig:?)?RightShoulder$/i),
    rightArm: find(/^(mixamorig:?)?RightArm$/i),
    rightForeArm: find(/^(mixamorig:?)?RightForeArm$/i),
    rightHand: find(/^(mixamorig:?)?RightHand$/i),
    leftUpLeg: find(/^(mixamorig:?)?LeftUpLeg$/i),
    leftLeg: find(/^(mixamorig:?)?LeftLeg$/i),
    leftFoot: find(/^(mixamorig:?)?LeftFoot$/i),
    rightUpLeg: find(/^(mixamorig:?)?RightUpLeg$/i),
    rightLeg: find(/^(mixamorig:?)?RightLeg$/i),
    rightFoot: find(/^(mixamorig:?)?RightFoot$/i),
  };

  // Also collect all Mixamo finger bones if present on full-hand rigs (Thumb1..3, Index1..3, Middle1..3, Ring1..3, Pinky1..3)
  const rightFingers = [];
  const leftFingers = [];
  model.traverse((o) => {
    if (!o.isBone) return;
    if (/^(mixamorig:?)?RightHand(Thumb|Index|Middle|Ring|Pinky)[123]$/i.test(o.name)) {
      rightFingers.push({ bone: o, name: o.name, restQ: o.quaternion.clone() });
    } else if (/^(mixamorig:?)?LeftHand(Thumb|Index|Middle|Ring|Pinky)[123]$/i.test(o.name)) {
      leftFingers.push({ bone: o, name: o.name, restQ: o.quaternion.clone() });
    }
  });

  // Compute rest local & character-space world quaternions so ALL animations run cleanly in character space (+X=left, +Y=up, +Z=forward)!
  model.updateMatrixWorld(true);
  const rootWorldQ = new THREE.Quaternion();
  model.getWorldQuaternion(rootWorldQ);
  const invRootWorldQ = rootWorldQ.clone().invert();

  const rest = {};
  const restCharQ = {};
  const invRestCharQ = {};
  const restPos = {};
  const tmpW = new THREE.Quaternion();
  for (const [k, bone] of Object.entries(map)) {
    if (!bone) continue;
    rest[k] = bone.quaternion.clone();
    restPos[k] = bone.position.clone();
    bone.getWorldQuaternion(tmpW);
    const cq = invRootWorldQ.clone().multiply(tmpW);
    restCharQ[k] = cq;
    invRestCharQ[k] = cq.clone().invert();
  }
  return { map, rest, restPos, restCharQ, invRestCharQ, rightFingers, leftFingers };
}

/* Programmatically curl 5 fingers on BOTH:
 * 1) Full-hand Mixamo finger bones (Thumb1..3, Index1..3, Middle1..3, Ring1..3, Pinky1..3), AND
 * 2) Meshy lite-rig SkinnedMesh hand geometry (626 vertices skinned to mixamorig:RightHand) via C1-continuous cylindrical fist curl!
 * Result: genuine 5-finger closed fist gripping the weapon hilt with thumb locked over the knuckles!
 */
function curlGlbHandGeometry(model, leftFullGrip = false, unarmed = false) {
  const curledFlag = '_handGripCurled';
  model.traverse((o) => {
    if (!o.isSkinnedMesh || !o.geometry || !o.skeleton || o.userData[curledFlag]) return;
    const joints = o.skeleton.bones;
    const invs = o.skeleton.boneInverses;
    const rhIdx = joints.findIndex((b) => /^(mixamorig:?)?RightHand$/i.test(b.name));
    const lhIdx = joints.findIndex((b) => /^(mixamorig:?)?LeftHand$/i.test(b.name));
    if (rhIdx < 0 && lhIdx < 0) return;

    // Only curl geometry if the skeleton lacks individual finger bones (lite Mixamo rig)
    const hasRightFingerBones = joints.some((b) => /^(mixamorig:?)?RightHand(Index|Middle)[12]$/i.test(b.name));
    if (hasRightFingerBones) return;

    const geo = o.geometry.clone();
    o.geometry = geo;
    o.userData[curledFlag] = true;

    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const jAttr = geo.attributes.skinIndex;
    const wAttr = geo.attributes.skinWeight;
    if (!pos || !jAttr || !wAttr) return;

    const vBind = new THREE.Vector3();
    const vLoc = new THREE.Vector3();
    const nLoc = new THREE.Vector3();

    const curlHand = (boneIdx, isRight, gripStrength) => {
      if (boneIdx < 0 || !invs[boneIdx]) return;
      const toLocal = invs[boneIdx];
      const toBind = toLocal.clone().invert();
      const sign = isRight ? 1 : -1; // RightHand inner palm = -X; LeftHand inner palm = +X
      const cx = -0.023 * sign; // exact hollow center of fist along palm normal
      const cy = 0.091; // MCP knuckle line along bone +Y
      const curlRadiusDiv = gripStrength > 0.8 ? 0.0285 : gripStrength > 0.35 ? 0.056 : 0.082;
      const maxTheta = gripStrength > 0.8 ? Math.PI * 1.32 : gripStrength > 0.35 ? Math.PI * 0.42 : Math.PI * 0.24;

      for (let i = 0; i < pos.count; i++) {
        let w = 0;
        if (jAttr.getX(i) === boneIdx) w += wAttr.getX(i);
        if (jAttr.getY(i) === boneIdx) w += wAttr.getY(i);
        if (jAttr.getZ(i) === boneIdx) w += wAttr.getZ(i);
        if (jAttr.getW(i) === boneIdx) w += wAttr.getW(i);
        if (w < 0.35) continue;

        vBind.fromBufferAttribute(pos, i);
        vLoc.copy(vBind).applyMatrix4(toLocal);

        const lx = vLoc.x * sign; // normalized so inner palm is -X, back of hand is +X
        const ly = vLoc.y;
        const lz = vLoc.z;

        let changed = false;
        let rotAng = 0;

        // 1. Four fingers past MCP knuckle line (ly > 0.091) -> C1-continuous circular curl around weapon hilt!
        if (ly > cy && lx > -0.022) {
          const s = ly - cy;
          const R = Math.max(0.014, lx - -0.023);
          const theta = Math.min(maxTheta, s / curlRadiusDiv);
          const nx = -0.023 + R * Math.cos(theta);
          const ny = cy + R * Math.sin(theta);
          // Slight natural finger taper inward toward palm center for tight grip
          const nz = lz * (1 - 0.06 * Math.min(1, theta / Math.PI));
          vLoc.set(nx * sign, ny, nz);
          rotAng = theta;
          changed = true;
        }
        // 2. Thumb opposing across the front of the weapon grip (lx < -0.015, ly > 0.045)
        else if (lx < -0.015 && ly > 0.045 && gripStrength > 0.6) {
          const tFrac = Math.min(1, Math.max(0, (ly - 0.045) / 0.085));
          const ease = tFrac * tFrac * (3 - 2 * tFrac);
          // Pull thumb tip snugly across the outer face of the index/middle knuckles (-Z & slightly inward)
          const tx = lx + ease * 0.014;
          const ty = ly - ease * 0.016;
          const tz = lz - ease * 0.026;
          vLoc.set(tx * sign, ty, tz);
          rotAng = -ease * 0.65;
          changed = true;
        }

        if (changed) {
          vBind.copy(vLoc).applyMatrix4(toBind);
          pos.setXYZ(i, vBind.x, vBind.y, vBind.z);
          if (norm) {
            nLoc.fromBufferAttribute(norm, i).transformDirection(toLocal);
            const cosA = Math.cos(rotAng);
            const sinA = Math.sin(rotAng);
            const rx = nLoc.x * sign;
            const ry = nLoc.y;
            nLoc.set((rx * cosA - ry * sinA) * sign, rx * sinA + ry * cosA, nLoc.z);
            nLoc.transformDirection(toBind).normalize();
            norm.setXYZ(i, nLoc.x, nLoc.y, nLoc.z);
          }
        }
      }
    };

    // When unarmed (cutscenes), keep both hands naturally relaxed & softly open (NEVER clenched fists!)
    if (unarmed) {
      curlHand(rhIdx, true, 0.24);
      curlHand(lhIdx, false, 0.24);
    } else {
      // Always full 5-finger fist curl on RightHand; full bow-grip or natural relaxed half-curl on LeftHand
      curlHand(rhIdx, true, 1.0);
      curlHand(lhIdx, false, leftFullGrip ? 1.0 : 0.45);
    }
    pos.needsUpdate = true;
    if (norm) norm.needsUpdate = true;
  });

  // Ensure any inverted-hull outline SkinnedMesh shares the freshly curled geometry!
  let mainGeo = null;
  model.traverse((o) => {
    if (o.isSkinnedMesh && !o.userData._isAnimeOutline && o.userData[curledFlag]) mainGeo = o.geometry;
  });
  if (mainGeo) {
    model.traverse((o) => {
      if (o.isSkinnedMesh && o.userData._isAnimeOutline) o.geometry = mainGeo;
    });
  }
}

const _tmpQ = new THREE.Quaternion();
const _tmpE = new THREE.Euler();
const _charQ = new THREE.Quaternion();

/* Apply rotation delta expressed cleanly in CHARACTER SPACE (+X=left, +Y=up, +Z=forward)!
 * Guarantees anatomically exact, A-pose-free posing across ALL 13 Mixamo GLB characters!
 */
function applyCharDelta(bones, key, rx, ry, rz) {
  const b = bones.map[key];
  const r = bones.rest[key];
  const cq = bones.restCharQ[key];
  const icq = bones.invRestCharQ[key];
  if (!b || !r || !cq || !icq) return;
  _tmpE.set(rx, ry, rz, 'YXZ');
  _charQ.setFromEuler(_tmpE);
  // localDelta = inv(restCharQ) * charQ * restCharQ
  _tmpQ.copy(icq).multiply(_charQ).multiply(cq);
  b.quaternion.copy(r).multiply(_tmpQ);
}

/* Apply Mixamo finger bone curls for full-hand skeletons (no-op on lite rigs already geometry-curled) */
function applyMixamoFingerCurl(bones, rightCurl = 1.0, leftCurl = 0.35) {
  const curlList = (list, strength, sign) => {
    for (const f of list) {
      const isThumb = /Thumb/i.test(f.name);
      const isSeg1 = /1$/i.test(f.name);
      const ang = (isThumb ? 0.58 : isSeg1 ? 1.05 : 1.25) * strength;
      _tmpE.set(isThumb ? ang * 0.6 : 0, isThumb ? -ang * 0.5 * sign : 0, ang * sign, 'XYZ');
      _tmpQ.setFromEuler(_tmpE);
      f.bone.quaternion.copy(f.restQ).multiply(_tmpQ);
    }
  };
  if (bones.rightFingers.length) curlList(bones.rightFingers, rightCurl, 1);
  if (bones.leftFingers.length) curlList(bones.leftFingers, leftCurl, -1);
}

/* Full-Body Character-Space Mixamo Skeletal Animation State Machine
 * ZERO A-pose! Supports weapon-specific combat choreography (sword/lance/axe/bow/magic),
 * athletic run strides, hit/guard/dodge/die, heroic roster stance & cutscene emotions.
 */
export function updateGlbBonePose(rig, state, t, animT = 0, animDur = 0.5, phaseOffset = 0, grey = false, fingerOnly = false) {
  const bones = rig.glbBones;
  if (!bones) return;

  const wp = rig.weaponType || 'sword';
  const isUnarmed = !!rig.unarmed;
  const isPolearm = !isUnarmed && (wp === 'lance' || wp === 'staff' || wp === 'anima' || wp === 'light');
  const isBow = !isUnarmed && wp === 'bow';
  const isAxe = !isUnarmed && wp === 'axe';

  // When AnimationMixer drives full-body Meshy Mo-Cap, ONLY enforce 5-finger grip lock + weapon aura!
  if (fingerOnly) {
    if (isUnarmed) applyMixamoFingerCurl(bones, 0.22, 0.22);
    else applyMixamoFingerCurl(bones, isBow ? 0.45 : 1.0, isBow ? 1.0 : 0.35);
    if (rig.attachedWeapon) WeaponAttachmentSystem.updateAura(rig.attachedWeapon, t);
    return;
  }

  // Reset all tracked bones to bind pose first
  for (const [k, r] of Object.entries(bones.rest)) {
    if (bones.map[k]) {
      bones.map[k].quaternion.copy(r);
      if (bones.restPos[k]) bones.map[k].position.copy(bones.restPos[k]);
    }
  }
  if (rig.glbRoot) rig.glbRoot.rotation.x = 0;

  // Apply 5-finger Mixamo bone curl if skeleton has finger bones (relaxed natural open fingers when unarmed!)
  if (isUnarmed) {
    applyMixamoFingerCurl(bones, 0.22, 0.22);
  } else {
    applyMixamoFingerCurl(bones, isBow ? 0.45 : 1.0, isBow ? 1.0 : 0.35);
  }

  const phase = t * 2.5 + phaseOffset;
  const br = grey ? 0 : Math.sin(phase) * 0.028;
  const brSlow = grey ? 0 : Math.sin(phase * 0.5) * 0.032;

  // === BASELINE HEROIC STANCE (Completely eliminates stiff A-pose!) ===
  // Subtle contrapposto hip turn + unlocked knees + shoulders relaxed
  applyCharDelta(bones, 'hips', 0.02, isUnarmed ? -0.08 : -0.14, 0);
  applyCharDelta(bones, 'spine', 0.02 + br * 0.6, isUnarmed ? 0.04 : 0.06, 0);
  applyCharDelta(bones, 'spine1', br * 0.5, 0.03, 0);
  applyCharDelta(bones, 'spine2', -0.02 + br * 0.4, 0.04 + brSlow * 0.4, 0);
  applyCharDelta(bones, 'neck', -br * 0.3, -0.02, 0);
  applyCharDelta(bones, 'head', -br * 0.3, 0.04 + Math.sin(phase * 0.42) * 0.04, 0);

  // Natural stance legs (slight forward/back offset, knees gently unlocked — never stiff parallel tubes!)
  applyCharDelta(bones, 'leftUpLeg', isUnarmed ? -0.05 : -0.09, 0.08, 0.03);
  applyCharDelta(bones, 'leftLeg', isUnarmed ? 0.08 : 0.14, 0, 0);
  applyCharDelta(bones, 'leftFoot', -0.04, 0, 0);
  applyCharDelta(bones, 'rightUpLeg', isUnarmed ? 0.05 : 0.08, -0.06, -0.03);
  applyCharDelta(bones, 'rightLeg', isUnarmed ? 0.07 : 0.1, 0, 0);
  applyCharDelta(bones, 'rightFoot', -0.05, 0, 0);

  // === ANATOMICALLY VERIFIED OUTWARD-ELBOW STANCES (ZERO chicken-wing inward elbow kink!) ===
  // In Mixamo A-pose, forearm has +18 deg outward valgus; upper arm stays naturally outside shoulder
  // while forearm applies counter-valgus (+0.52..0.66 right, -0.52..-0.58 left) so elbows ALWAYS point outward/back!
  if (isUnarmed) {
    // Graceful relaxed unarmed conversation stance: natural hanging arms, soft elbows outside torso
    applyCharDelta(bones, 'leftShoulder', 0, 0, -0.04);
    applyCharDelta(bones, 'leftArm', 0.02 - br * 0.3, 0.04, -0.16);
    applyCharDelta(bones, 'leftForeArm', -0.14, 0.04, -0.52);
    applyCharDelta(bones, 'leftHand', 0.04, 0, 0.04);
    applyCharDelta(bones, 'rightShoulder', 0, 0, 0.04);
    applyCharDelta(bones, 'rightArm', 0.02 + br * 0.3, -0.04, 0.16);
    applyCharDelta(bones, 'rightForeArm', -0.14, -0.04, 0.52);
    applyCharDelta(bones, 'rightHand', 0.04, 0, -0.04);
  } else if (isBow) {
    // Archer ready stance: left arm naturally outward holding bow, right arm relaxed at side
    applyCharDelta(bones, 'leftShoulder', 0, 0, -0.04);
    applyCharDelta(bones, 'leftArm', -0.18, 0.1, -0.08);
    applyCharDelta(bones, 'leftForeArm', -0.28, 0.08, -0.44);
    applyCharDelta(bones, 'rightShoulder', 0, 0, 0.04);
    applyCharDelta(bones, 'rightArm', 0.04 + br * 0.4, -0.06, 0.12);
    applyCharDelta(bones, 'rightForeArm', -0.22, -0.04, 0.54);
  } else if (isPolearm) {
    // Royal Knight Lance / Sage Staff Stance: elbow cleanly OUTSIDE ribs, forearm poised forward-right, lance upright!
    applyCharDelta(bones, 'leftShoulder', 0, 0, -0.04);
    applyCharDelta(bones, 'leftArm', 0.04, 0.04, -0.1);
    applyCharDelta(bones, 'leftForeArm', -0.24, 0.06, -0.56);
    applyCharDelta(bones, 'rightShoulder', 0, 0, 0.04);
    applyCharDelta(bones, 'rightArm', -0.08 + br * 0.4, -0.06, 0.02);
    applyCharDelta(bones, 'rightForeArm', -0.52 + br * 0.3, -0.04, 0.66);
    applyCharDelta(bones, 'rightHand', -0.18, 0.0, -0.08);
  } else if (isAxe) {
    // Heavy Warrior Battle-Axe Stance: wide heroic shoulders, axe angled cleanly down-right
    applyCharDelta(bones, 'leftShoulder', 0, 0, -0.04);
    applyCharDelta(bones, 'leftArm', 0.04, 0.04, -0.08);
    applyCharDelta(bones, 'leftForeArm', -0.26, 0.06, -0.56);
    applyCharDelta(bones, 'rightShoulder', 0, 0, 0.04);
    applyCharDelta(bones, 'rightArm', 0.04 + br * 0.4, -0.06, 0.04);
    applyCharDelta(bones, 'rightForeArm', -0.34 + br * 0.3, -0.04, 0.58);
    applyCharDelta(bones, 'rightHand', 0.22, 0.0, 0.04);
  } else {
    // Signature Fire Emblem: Three Houses Hero Sword Stance (exact Ref 2 anatomy!)
    // Right arm hangs relaxed & slightly out, elbow cleanly outward, longsword angled heroically down-right!
    applyCharDelta(bones, 'leftShoulder', 0, 0, -0.04);
    applyCharDelta(bones, 'leftArm', 0.06 - br * 0.3, 0.04, -0.1);
    applyCharDelta(bones, 'leftForeArm', -0.22, 0.06, -0.58);
    applyCharDelta(bones, 'rightShoulder', 0, 0, 0.04);
    applyCharDelta(bones, 'rightArm', 0.08 + br * 0.4, -0.05, 0.06);
    applyCharDelta(bones, 'rightForeArm', -0.24 + br * 0.3, -0.04, 0.56);
    applyCharDelta(bones, 'rightHand', 0.32, 0.06, 0.04);
  }

  // === DYNAMIC FULL-BODY STATE OVERRIDES ===
  if (state === 'move') {
    // Athletic full-body running march with real knee lift, ankle push-off & arm swing!
    const cyc = t * 13.5;
    const s = Math.sin(cyc);
    const c = Math.cos(cyc);
    if (bones.map.hips && bones.restPos.hips) {
      bones.map.hips.position.y = bones.restPos.hips.y + Math.abs(c) * 0.045 - 0.02;
    }
    applyCharDelta(bones, 'hips', 0.1, -s * 0.12, 0);
    applyCharDelta(bones, 'spine', 0.16, s * 0.14, 0);
    applyCharDelta(bones, 'spine2', 0.08, s * 0.12, 0);
    applyCharDelta(bones, 'head', -0.18, -s * 0.08, 0);
    // Authentic thigh swing + backward knee flexion (only positive knee bend!)
    applyCharDelta(bones, 'leftUpLeg', -s * 0.68 - 0.12, 0, 0.02);
    applyCharDelta(bones, 'leftLeg', Math.max(0.08, (c + 0.55) * 0.85), 0, 0);
    applyCharDelta(bones, 'leftFoot', -0.15 + s * 0.25, 0, 0);
    applyCharDelta(bones, 'rightUpLeg', s * 0.68 - 0.12, 0, -0.02);
    applyCharDelta(bones, 'rightLeg', Math.max(0.08, (-c + 0.55) * 0.85), 0, 0);
    applyCharDelta(bones, 'rightFoot', -0.15 - s * 0.25, 0, 0);
    // Counter-swinging arms with weapon carried safely out
    applyCharDelta(bones, 'leftArm', s * 0.55 - 0.12, 0.08, -0.42);
    applyCharDelta(bones, 'leftForeArm', -0.78, 0.1, 0);
    applyCharDelta(bones, 'rightArm', -s * 0.35 - 0.18, -0.15, 0.34);
    applyCharDelta(bones, 'rightForeArm', -0.62, -0.12, 0);
  } else if (state === 'attack') {
    const k = Math.min(1, animT / Math.max(0.1, animDur));
    if (isBow) {
      // Archer draw-to-cheek -> release recoil!
      const draw = k < 0.62 ? Math.sin((k / 0.62) * Math.PI * 0.5) : Math.max(0, 1 - (k - 0.62) / 0.22);
      const recoil = k >= 0.62 ? Math.sin(Math.min(1, (k - 0.62) / 0.38) * Math.PI) : 0;
      applyCharDelta(bones, 'hips', 0.04, -0.82 * draw, 0);
      applyCharDelta(bones, 'spine', 0.04, -0.22 * draw, 0);
      applyCharDelta(bones, 'head', 0, 0.92 * draw, 0);
      applyCharDelta(bones, 'leftUpLeg', -0.24 * draw, 0.2, 0.08);
      applyCharDelta(bones, 'leftLeg', 0.28 * draw, 0, 0);
      applyCharDelta(bones, 'rightUpLeg', 0.18 * draw, -0.15, -0.08);
      // Left arm extends straight forward aiming the bow
      applyCharDelta(bones, 'leftArm', -1.42 * draw, 0.88 * draw, -0.25);
      applyCharDelta(bones, 'leftForeArm', -0.12, 0, 0);
      // Right arm pulls bowstring back to cheek then snaps back on release
      applyCharDelta(bones, 'rightArm', -1.32 * draw + recoil * 0.35, -0.65 * draw, 0.15);
      applyCharDelta(bones, 'rightForeArm', -1.45 * draw + recoil * 0.7, -0.2, 0);
    } else if (wp === 'lance') {
      // Deep lowered center-of-gravity -> explosive full-body spear thrust!
      const wind = k < 0.36 ? Math.sin((k / 0.36) * Math.PI * 0.5) : 0;
      const thrust = k >= 0.36 ? Math.sin(Math.min(1, (k - 0.36) / 0.44) * Math.PI) : 0;
      if (bones.map.hips && bones.restPos.hips) {
        bones.map.hips.position.y = bones.restPos.hips.y - (wind * 0.1 + thrust * 0.14);
      }
      applyCharDelta(bones, 'hips', 0.14 * (wind + thrust), -0.45 * wind + 0.32 * thrust, 0);
      applyCharDelta(bones, 'spine', 0.24 * thrust - 0.08 * wind, -0.32 * wind + 0.35 * thrust, 0);
      applyCharDelta(bones, 'leftUpLeg', -0.58 * thrust - 0.22 * wind, 0, 0.05);
      applyCharDelta(bones, 'leftLeg', 0.68 * thrust + 0.3 * wind, 0, 0);
      applyCharDelta(bones, 'rightUpLeg', 0.42 * thrust + 0.2 * wind, 0, -0.05);
      applyCharDelta(bones, 'rightArm', 0.35 * wind - 1.52 * thrust, -0.25 * wind + 0.18 * thrust, 0.25);
      applyCharDelta(bones, 'rightForeArm', -1.25 * wind - 0.18 * thrust, 0, 0);
      applyCharDelta(bones, 'rightHand', 0.35 * thrust, 0, 0);
      applyCharDelta(bones, 'leftArm', -0.45 * wind + 0.25 * thrust, 0.2, -0.35);
    } else if (isAxe) {
      // Overhead battle-axe high-lift -> crushing downward cleave slam!
      const lift = k < 0.42 ? Math.sin((k / 0.42) * Math.PI * 0.5) : 0;
      const slam = k >= 0.42 ? Math.min(1, (k - 0.42) / 0.26) : 0;
      const rec = k > 0.68 ? (k - 0.68) / 0.32 : 0;
      const slamAmt = slam * (1 - rec * 0.55);
      if (bones.map.hips && bones.restPos.hips) {
        bones.map.hips.position.y = bones.restPos.hips.y + lift * 0.08 - slamAmt * 0.14;
      }
      applyCharDelta(bones, 'spine', -0.26 * lift + 0.42 * slamAmt, -0.28 * lift + 0.24 * slamAmt, 0);
      applyCharDelta(bones, 'spine2', -0.18 * lift + 0.24 * slamAmt, 0, 0);
      applyCharDelta(bones, 'leftUpLeg', -0.48 * slamAmt, 0, 0.05);
      applyCharDelta(bones, 'leftLeg', 0.56 * slamAmt, 0, 0);
      applyCharDelta(bones, 'rightArm', -2.55 * lift - 0.35 * slamAmt, -0.12 * lift, 0.18);
      applyCharDelta(bones, 'rightForeArm', -0.65 * lift - 0.35 * slamAmt, 0, 0);
      applyCharDelta(bones, 'leftArm', -1.95 * lift + 0.3 * slamAmt, 0.35 * lift, -0.22);
    } else {
      // Iconic Fire Emblem Sword Slash: coiled side wind-up -> explosive lunge diagonal slash -> follow-through!
      let wAmt = 0;
      let sAmt = 0;
      if (k < 0.32) {
        wAmt = Math.sin((k / 0.32) * Math.PI * 0.5);
      } else if (k < 0.64) {
        const p = (k - 0.32) / 0.32;
        const ease = 1 - Math.pow(1 - p, 3);
        wAmt = 1 - ease;
        sAmt = ease;
      } else {
        const p = (k - 0.64) / 0.36;
        sAmt = 1 - p * 0.45;
      }
      if (bones.map.hips && bones.restPos.hips) {
        bones.map.hips.position.y = bones.restPos.hips.y - (wAmt * 0.06 + sAmt * 0.11);
      }
      applyCharDelta(bones, 'hips', 0.12 * sAmt, -0.58 * wAmt + 0.52 * sAmt, 0);
      applyCharDelta(bones, 'spine', -0.1 * wAmt + 0.24 * sAmt, -0.45 * wAmt + 0.48 * sAmt, 0);
      applyCharDelta(bones, 'spine2', -0.08 * wAmt + 0.14 * sAmt, -0.25 * wAmt + 0.32 * sAmt, 0);
      applyCharDelta(bones, 'head', 0.05, 0.45 * wAmt - 0.42 * sAmt, 0);
      applyCharDelta(bones, 'leftUpLeg', -0.52 * sAmt - 0.15 * wAmt, 0.12, 0.05);
      applyCharDelta(bones, 'leftLeg', 0.58 * sAmt + 0.2 * wAmt, 0, 0);
      applyCharDelta(bones, 'rightUpLeg', 0.38 * sAmt + 0.12 * wAmt, -0.1, -0.05);
      // Right arm sweeps dramatically from high right-back across torso to low left-front!
      applyCharDelta(bones, 'rightArm', -1.85 * wAmt - 0.58 * sAmt, -0.68 * wAmt + 0.92 * sAmt, 0.12 * wAmt + 0.32 * sAmt);
      applyCharDelta(bones, 'rightForeArm', -0.78 * wAmt - 0.28 * sAmt, -0.2, 0);
      applyCharDelta(bones, 'rightHand', 0.42 * sAmt, 0, -0.25 * sAmt);
      // Left arm balances sweep cleanly
      applyCharDelta(bones, 'leftArm', -0.42 * wAmt + 0.38 * sAmt, 0.35, -0.35);
      applyCharDelta(bones, 'leftForeArm', -0.65, 0.1, 0);
    }
  } else if (state === 'flourish') {
    // Stylish console-grade sword / weapon flourish for Roster 3D Showcase!
    const k = Math.min(1, animT / Math.max(0.2, animDur));
    const arc = Math.sin(k * Math.PI);
    const twist = Math.sin(k * Math.PI * 2);
    applyCharDelta(bones, 'hips', 0.04 * arc, -0.22 + twist * 0.28, 0);
    applyCharDelta(bones, 'spine', -0.06 * arc, twist * 0.3, 0);
    applyCharDelta(bones, 'rightArm', -0.25 - arc * 1.45, -0.2 + twist * 0.52, 0.36 - arc * 0.24);
    applyCharDelta(bones, 'rightForeArm', -0.52 - arc * 0.45, -0.15, 0);
    applyCharDelta(bones, 'rightHand', 0.32 * arc, 0, 0.2 * twist);
    applyCharDelta(bones, 'leftArm', -0.2 * arc, 0.18, -0.42);
  } else if (state === 'cast') {
    // Two-handed arcane channeling lift -> dramatic spell release push!
    const k = Math.min(1, animT / Math.max(0.1, animDur));
    const lift = k < 0.5 ? Math.sin((k / 0.5) * Math.PI * 0.5) : 1 - (k - 0.5) / 0.5;
    const push = k >= 0.45 ? Math.sin(Math.min(1, (k - 0.45) / 0.55) * Math.PI) : 0;
    applyCharDelta(bones, 'spine', -0.14 * lift + 0.18 * push, 0, 0);
    applyCharDelta(bones, 'head', -0.12 * lift + 0.08 * push, 0, 0);
    applyCharDelta(bones, 'rightArm', -1.85 * lift - 1.15 * push, -0.1, 0.18);
    applyCharDelta(bones, 'rightForeArm', -0.52 * lift - 0.15 * push, 0, 0);
    applyCharDelta(bones, 'leftArm', -1.45 * lift - 1.05 * push, 0.15, -0.2);
    applyCharDelta(bones, 'leftForeArm', -0.45 * lift, 0, 0);
  } else if (state === 'hit') {
    // Authentic heavy impact stagger-back recoil
    const k = Math.min(1, animT / Math.max(0.1, animDur));
    const r = Math.sin(k * Math.PI);
    applyCharDelta(bones, 'hips', -0.14 * r, 0.15 * r, 0);
    applyCharDelta(bones, 'spine', -0.34 * r, 0.18 * r, 0.08 * r);
    applyCharDelta(bones, 'head', -0.32 * r, -0.12 * r, 0);
    applyCharDelta(bones, 'leftArm', -0.35 * r, 0, -0.18);
    applyCharDelta(bones, 'rightArm', -0.45 * r, 0, 0.18);
    applyCharDelta(bones, 'leftUpLeg', -0.22 * r, 0, 0.06);
    applyCharDelta(bones, 'leftLeg', 0.32 * r, 0, 0);
  } else if (state === 'guard') {
    // Crisp weapon-raised defensive parry!
    const k = Math.min(1, animT / Math.max(0.1, animDur));
    const g = Math.sin(k * Math.PI);
    applyCharDelta(bones, 'spine', 0.12 * g, -0.35 * g, 0);
    applyCharDelta(bones, 'rightArm', -1.15 * g, 0.55 * g, 0.2);
    applyCharDelta(bones, 'rightForeArm', -1.05 * g, 0.3 * g, 0);
    applyCharDelta(bones, 'leftArm', -0.85 * g, -0.4 * g, -0.2);
    applyCharDelta(bones, 'leftForeArm', -0.9 * g, 0, 0);
  } else if (state === 'dodge') {
    // Agile sidestep evasion lean
    const k = Math.min(1, animT / Math.max(0.1, animDur));
    const d = Math.sin(k * Math.PI);
    applyCharDelta(bones, 'hips', 0.1 * d, 0.52 * d, -0.18 * d);
    applyCharDelta(bones, 'spine', 0.14 * d, 0.25 * d, -0.22 * d);
    applyCharDelta(bones, 'leftUpLeg', -0.35 * d, 0, 0.15 * d);
    applyCharDelta(bones, 'leftLeg', 0.45 * d, 0, 0);
  } else if (state === 'talk' || state === 'normal') {
    const speakWave = Math.sin(t * 2.7 + phaseOffset);
    const speakWave2 = Math.cos(t * 1.9 + phaseOffset);
    applyCharDelta(bones, 'spine', 0.04, speakWave2 * 0.05, 0);
    applyCharDelta(bones, 'head', Math.sin(t * 3.1 + phaseOffset) * 0.055, speakWave2 * 0.075, speakWave * 0.03);
    if (isUnarmed) {
      // Natural expressive conversational gesture with outward elbow anatomy
      applyCharDelta(bones, 'rightArm', -0.22 + speakWave * 0.08, -0.08, 0.08);
      applyCharDelta(bones, 'rightForeArm', -0.58 + speakWave * 0.1, -0.08, 0.56);
      applyCharDelta(bones, 'rightHand', 0.12 + speakWave * 0.08, 0.08, -0.06);
      applyCharDelta(bones, 'leftArm', 0.0 + speakWave2 * 0.04, 0.06, -0.16);
      applyCharDelta(bones, 'leftForeArm', -0.22, 0.06, -0.52);
    } else {
      applyCharDelta(bones, 'leftArm', -0.18 + Math.sin(t * 2.4) * 0.06, 0.08, -0.12);
      applyCharDelta(bones, 'leftForeArm', -0.42, 0.08, -0.52);
    }
  } else if (state === 'angry') {
    const pulse = Math.sin(t * 4.4 + phaseOffset);
    applyCharDelta(bones, 'spine', 0.14, 0.12, 0);
    applyCharDelta(bones, 'head', -0.04, -0.06, 0);
    if (isUnarmed) {
      // Emphatic leaning forward + open-hand gesture (outward elbows!)
      applyCharDelta(bones, 'rightArm', -0.38 + pulse * 0.1, -0.1, 0.06);
      applyCharDelta(bones, 'rightForeArm', -0.68 + pulse * 0.08, -0.08, 0.56);
      applyCharDelta(bones, 'leftArm', -0.14 + pulse * 0.06, 0.1, -0.12);
      applyCharDelta(bones, 'leftForeArm', -0.42, 0.08, -0.52);
    } else {
      applyCharDelta(bones, 'rightArm', -0.42 + pulse * 0.1, -0.1, 0.04);
      applyCharDelta(bones, 'rightForeArm', -0.52, -0.08, 0.56);
      applyCharDelta(bones, 'leftArm', -0.22 + pulse * 0.08, 0.08, -0.1);
    }
  } else if (state === 'sad') {
    applyCharDelta(bones, 'spine', 0.14, 0, 0);
    applyCharDelta(bones, 'head', 0.24, 0.06, 0.05);
    if (isUnarmed) {
      applyCharDelta(bones, 'leftArm', -0.08, 0.1, -0.14);
      applyCharDelta(bones, 'leftForeArm', -0.42, 0.12, -0.58);
      applyCharDelta(bones, 'rightArm', -0.08, -0.1, 0.14);
      applyCharDelta(bones, 'rightForeArm', -0.42, -0.12, 0.58);
    }
  } else if (state === 'surprised') {
    applyCharDelta(bones, 'spine', -0.14, 0, 0);
    applyCharDelta(bones, 'head', -0.1, 0, 0);
    applyCharDelta(bones, 'leftArm', -0.34, 0.08, -0.08);
    applyCharDelta(bones, 'leftForeArm', -0.62, 0.08, -0.52);
    applyCharDelta(bones, 'rightArm', -0.34, -0.08, 0.08);
    applyCharDelta(bones, 'rightForeArm', -0.62, -0.08, 0.52);
  } else if (state === 'happy') {
    const cheer = Math.sin(t * 3.6 + phaseOffset);
    applyCharDelta(bones, 'spine', -0.04, cheer * 0.05, 0);
    applyCharDelta(bones, 'head', -0.06 + cheer * 0.05, 0, cheer * 0.04);
    applyCharDelta(bones, 'leftArm', -0.2, 0.08, -0.12);
    applyCharDelta(bones, 'leftForeArm', -0.48, 0.08, -0.52);
    if (isUnarmed) {
      applyCharDelta(bones, 'rightArm', -0.24 + cheer * 0.06, -0.08, 0.1);
      applyCharDelta(bones, 'rightForeArm', -0.54, -0.08, 0.54);
    }
  } else if (state === 'hurt') {
    applyCharDelta(bones, 'spine', 0.26, 0, 0);
    applyCharDelta(bones, 'head', 0.18, 0, 0);
    applyCharDelta(bones, 'leftArm', -0.52, 0.2, -0.12);
    applyCharDelta(bones, 'leftForeArm', -0.78, 0.16, -0.56);
  } else if (state === 'die') {
    const k = Math.min(1, animT / Math.max(0.1, animDur || 0.5));
    const e = k * k;
    applyCharDelta(bones, 'spine', -0.45 * e, 0.2 * e, 0);
    applyCharDelta(bones, 'leftLeg', 0.9 * e, 0, 0);
    applyCharDelta(bones, 'rightLeg', 0.85 * e, 0, 0);
    if (rig.glbRoot) rig.glbRoot.rotation.x = -e * 1.42;
  }

  if (rig.attachedWeapon) {
    WeaponAttachmentSystem.updateAura(rig.attachedWeapon, t);
  }
}

/* Async GLB upgrade helper shared by Battlefield, Cutscene Stage, and Roster Showcase
 * Supports true full-GLB standalone outfit swapping (`<unitId>_<outfitId>.glb`, e.g. `serena_promoted.glb`).
 */
export async function tryUpgradeRigWithGlb(rig, u, parentGroup, opts = {}) {
  const styleMode = opts.renderStyle || currentRenderStyle;
  const cid = canonIdOf(u);
  const outfitCfg = getOutfitConfig(u, opts.outfit);
  const skinGlbId = cid && outfitCfg && outfitCfg.id !== 'trainee' ? `${cid}_${outfitCfg.id}` : null;
  const cands = [
    skinGlbId && availableUnitModels.has(skinGlbId) ? skinGlbId : null,
    cid,
    u.part,
    u.cls && artOf(u),
  ].filter(Boolean);
  const gltf = await probeAndLoadUnitGlb(cands);
  if (!gltf) return false;
  if (opts.isCancelled && opts.isCancelled()) return false;

  // Use SkeletonUtils.clone so SkinnedMesh skeletons remain 100% independent across instances!
  const model = SkeletonUtils.clone(gltf.scene);
  stylizeGlb(model, (TEAM[u.team] || TEAM.p).hex, outfitCfg, styleMode);

  const hideWeapon = !!opts.hideWeapon || !!rig.unarmed;
  rig.unarmed = hideWeapon;

  // Curl fingers into weapon grip for battle/roster, OR keep softly open relaxed natural hands for unarmed cutscenes!
  curlGlbHandGeometry(model, !hideWeapon && rig.weaponType === 'bow', hideWeapon);

  // Normalize external GLB strictly to 1.75-1.95 realistic 7.5-head height
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const rawH = box.max.y - box.min.y || 1;
  const scale = rig.targetH / rawH;
  model.scale.setScalar(scale);
  model.position.set(
    -(box.min.x + box.max.x) * 0.5 * scale,
    -box.min.y * scale,
    -(box.min.z + box.max.z) * 0.5 * scale
  );

  // Collect full 20-bone Mixamo skeleton + rest world quaternions BEFORE swapping
  rig.glbBones = collectGlbBones(model);

  parentGroup.remove(rig.root);
  parentGroup.add(model);
  rig.glbRoot = model;

  // Collect GLB meshes for hit-flash / greyed-out done shading (supports both MeshStandardMaterial & MeshToonMaterial!)
  rig.meshes = [];
  model.traverse((o) => {
    if (o.isMesh && !o.userData._isAnimeOutline && o.material && (o.material.isMeshStandardMaterial || o.material.isMeshToonMaterial)) {
      rig.meshes.push({
        mesh: o,
        origColor: o.material.color.clone(),
        origEmissive: o.material.emissive.clone(),
        origEmissiveIntensity: o.material.emissiveIntensity,
      });
    }
  });

  // Re-attach 3D weapon cleanly inside the curled 5-finger fist hollow (omitted during unarmed cutscenes!)
  rig.attachedWeapon = hideWeapon
    ? null
    : WeaponAttachmentSystem.attach(model, rig.weaponId, rig.upgradeLevel, { scale: 1.0 });

  // Immediately apply heroic stance on frame 0 so A-pose NEVER flashes even for 1 frame!
  updateGlbBonePose(rig, 'idle', 0, 0, 0.5, 0, false);

  // Bind shared Meshy Official Mo-Cap Animation Library (unless disabled for static showcase posing!)
  const useMocap = opts.useMocap !== false && !hideWeapon;
  if (useMocap) {
    const mocapMap = await preloadSharedMocap();
    if (!(opts.isCancelled && opts.isCancelled())) {
      bindSharedMocapToRig(rig, model, mocapMap);
    }
  }
  return true;
}

/* Paint crisp Fire Emblem: Three Houses curved glowing blue/red/green foot HP arc onto a ground ring texture */
function paintFootHpArc(canvas, pct, team, isBoss, isSelected) {
  const g = canvas.getContext('2d');
  const S = canvas.width;
  const cx = S * 0.5;
  const cy = S * 0.5;
  const r = S * 0.4;
  g.clearRect(0, 0, S, S);

  // Curved front-facing Three Houses arc spanning ~215 degrees around the unit's feet
  const span = Math.PI * 1.18;
  const a0 = Math.PI * 0.5 - span * 0.5;
  const a1 = a0 + span;

  // Subtle dark slate backing groove
  g.save();
  g.lineCap = 'round';
  g.beginPath();
  g.arc(cx, cy, r, a0, a1);
  g.strokeStyle = 'rgba(12, 16, 26, 0.72)';
  g.lineWidth = 17;
  g.stroke();

  // Outer glowing faction halo (sapphire blue for player, emerald for green ally, crimson for enemy)
  const fillEnd = a0 + span * Math.max(0.03, Math.min(1, pct));
  const isAlly = team === 'p' || team === true;
  const isGreen = team === 'a';
  const glowCol = isSelected ? '#ffe878' : isGreen ? '#56e286' : isAlly ? '#48a4ff' : '#ff4642';
  const mainCol = isGreen ? '#5ae88a' : isAlly ? '#5ec2ff' : '#ff5850';
  const coreCol = isGreen ? '#dcffe8' : isAlly ? '#dff4ff' : '#ffd8d6';

  g.shadowColor = glowCol;
  g.shadowBlur = isSelected ? 18 : 13;
  g.beginPath();
  g.arc(cx, cy, r, a0, fillEnd);
  g.strokeStyle = mainCol;
  g.lineWidth = 11.5;
  g.stroke();

  // Crisp bright white-tinted inner luminous core (signature FE3H foot ring!)
  g.shadowBlur = 0;
  g.beginPath();
  g.arc(cx, cy, r, a0, fillEnd);
  g.strokeStyle = coreCol;
  g.lineWidth = 4.2;
  g.stroke();

  // Subtle metallic bevel edge around full track
  g.beginPath();
  g.arc(cx, cy, r + 6.5, a0, a1);
  g.strokeStyle = isBoss ? 'rgba(255,218,112,0.85)' : 'rgba(255,255,255,0.42)';
  g.lineWidth = 1.6;
  g.stroke();
  g.restore();
}

export class Character3DManager {
  constructor(scene, pickTargets) {
    this.scene = scene;
    this.pickTargets = pickTargets;
    this.entries = new Map();
    this.clock = new THREE.Clock();
    this.hitStopTimer = 0;
  }

  triggerHitStop(sec = 0.08) {
    this.hitStopTimer = Math.max(this.hitStopTimer, sec);
  }

  _createEntry(u) {
    const holder = new THREE.Group();
    const actorWrap = new THREE.Group();
    // Airy Fire Emblem: Three Houses tile-to-unit proportions (~65% of previous scale: shoulder ~40% of tile, height ~1.25x!)
    const tileScale = u.isCrystal ? 0.62 : u.boss ? 0.49 : 0.44;
    actorWrap.scale.setScalar(tileScale);
    holder.add(actorWrap);

    let rig;
    if (u.isCrystal) {
      // Glowing floating Memory Crystal obelisk for Ch12 Eclipse Altar!
      const root = new THREE.Group();
      const crystalMat = new THREE.MeshStandardMaterial({
        color: 0x7fd4ff,
        emissive: 0x3894ff,
        emissiveIntensity: 0.95,
        roughness: 0.14,
        metalness: 0.25,
        transparent: true,
        opacity: 0.92,
      });
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), crystalMat);
      core.scale.set(0.75, 1.95, 0.75);
      core.position.y = 1.25;
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xe6c878,
        emissive: 0xc28a2e,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.85,
      });
      const halo1 = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.035, 8, 32), ringMat);
      halo1.position.y = 1.18;
      halo1.rotation.x = Math.PI * 0.35;
      const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.028, 8, 28), ringMat);
      halo2.position.y = 1.25;
      halo2.rotation.y = Math.PI * 0.4;
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.48, 0.26, 8),
        new THREE.MeshStandardMaterial({ color: 0x484256, roughness: 0.72, metalness: 0.2 })
      );
      plinth.position.y = 0.13;
      root.add(plinth, core, halo1, halo2);
      actorWrap.add(root);
      rig = {
        root,
        isCrystalRig: true,
        core,
        halo1,
        halo2,
        outfitId: 'crystal',
        weaponId: null,
        upgradeLevel: 0,
        setWeapon: () => {},
        meshes: [
          { mesh: core, origColor: crystalMat.color.clone(), origEmissive: crystalMat.emissive.clone(), origEmissiveIntensity: 0.95 },
          { mesh: halo1, origColor: ringMat.color.clone(), origEmissive: ringMat.emissive.clone(), origEmissiveIntensity: 0.65 },
        ],
      };
    } else {
      rig = buildRealisticHumanoid3D(u);
      actorWrap.add(rig.root);
    }

    // Invisible raycast hitbox cylinder scaled to unit
    const hitGeo = new THREE.CylinderGeometry(0.32, 0.32, 1.05, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitbox = new THREE.Mesh(hitGeo, hitMat);
    hitbox.position.y = 0.52;
    hitbox.userData.uid = u.id;
    holder.add(hitbox);
    this.pickTargets.push(hitbox);

    // Soft contact shadow blob
    const blob = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.36, depthWrite: false })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.015;
    holder.add(blob);

    // Fire Emblem: Three Houses curved glowing blue/red/green foot HP arc ring (radius ~0.35 tile -> ZERO overlap between adjacent tiles!)
    const arcCanvas = document.createElement('canvas');
    arcCanvas.width = 256;
    arcCanvas.height = 256;
    paintFootHpArc(arcCanvas, u.hp / Math.max(1, u.mhp), u.team, !!u.boss, false);
    const arcTex = new THREE.CanvasTexture(arcCanvas);
    arcTex.colorSpace = THREE.SRGBColorSpace;
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.76),
      new THREE.MeshBasicMaterial({
        map: arcTex,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.032;
    ring.renderOrder = 4;
    holder.add(ring);

    const promRing = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.395, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd76e, transparent: true, opacity: 0.72, depthWrite: false })
    );
    promRing.rotation.x = -Math.PI / 2;
    promRing.position.y = 0.025;
    promRing.visible = !!u.prom;
    holder.add(promRing);

    this.scene.add(holder);

    const entry = {
      id: u.id,
      holder,
      actorWrap,
      tileScale,
      rig,
      hitbox,
      blob,
      ring,
      arcCanvas,
      arcTex,
      promRing,
      lastHp: u.hp,
      lastMaxHp: u.mhp,
      lastSel: false,
      lastCls: u.cls,
      lastProm: !!u.prom,
      lastTeam: u.team,
      lastOutfit: rig.outfitId,
      lastWeaponId: rig.weaponId,
      lastUpgradeLv: rig.upgradeLevel,
      facing: u.team === 'p' ? Math.PI : 0,
      targetFacing: u.team === 'p' ? Math.PI : 0,
      lastWx: u.x + 0.5,
      lastWz: u.y + 0.5,
      anim: 'idle',
      animT: 0,
      animDur: 0,
    };

    if (!u.isCrystal) {
      tryUpgradeRigWithGlb(rig, u, actorWrap, {
        isCancelled: () => !this.entries.has(u.id),
      });
    }

    this.entries.set(u.id, entry);
    return entry;
  }

  playAnim(unitId, state, duration = 0.45) {
    const entry = this.entries.get(unitId);
    if (!entry) return;
    entry.anim = state;
    entry.animT = 0;
    entry.animDur = duration;
    playUnitGlbAnim(entry.rig, state, { duration });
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

  update(t, hideHpBars = false, camRef = null, duelIds = null) {
    const rawDt = Math.min(0.05, this.clock.getDelta() || 0.016);
    // 80ms crisp Hit-Stop freeze frame during combat impact!
    let dt = rawDt;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      dt = rawDt * 0.06;
    }
    const S = ctxState.S;
    if (!S) return;

    const seen = new Set();
    for (const u of S.units) {
      if (!(u.hp > 0 || u.fade)) continue;
      seen.add(u.id);
      let entry = this.entries.get(u.id);
      const curOutfit = getOutfitConfig(u).id;
      if (
        entry &&
        (entry.lastCls !== u.cls ||
          entry.lastProm !== !!u.prom ||
          entry.lastTeam !== u.team ||
          entry.lastOutfit !== curOutfit)
      ) {
        this._removeEntry(u.id);
        entry = null;
      }
      if (!entry) entry = this._createEntry(u);

      // Live weapon attachment swap & enchantment glow update
      const eqW = getEquippedWeaponId(u);
      const upLv = (u.wup && u.wup[eqW]) || 0;
      if (entry.lastWeaponId !== eqW || entry.lastUpgradeLv !== upLv) {
        entry.rig.setWeapon(eqW, upLv);
        entry.lastWeaponId = eqW;
        entry.lastUpgradeLv = upLv;
      }

      const wx = (u.rx ?? u.x) + 0.5 + (u.ox || 0) / TS;
      const wz = (u.ry ?? u.y) + 0.5 + (u.oy || 0) / TS;
      const groundH = Math.max(0, H(wx, wz));
      const hopY = (u.hop || 0) / TS;

      const dmx = wx - entry.lastWx;
      const dmz = wz - entry.lastWz;
      const moving = u.rx != null || Math.hypot(dmx, dmz) > 0.004;
      if (Math.hypot(dmx, dmz) > 0.005 && entry.anim !== 'hit' && entry.anim !== 'dodge') {
        entry.targetFacing = Math.atan2(dmx, dmz);
      }
      entry.lastWx = wx;
      entry.lastWz = wz;

      let diff = entry.targetFacing - entry.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      entry.facing += diff * Math.min(1, dt * 11);

      entry.holder.position.set(wx, groundH, wz);

      if (entry.anim !== 'idle' && entry.anim !== 'move') {
        entry.animT += dt;
        if (entry.animDur > 0 && entry.animT >= entry.animDur && entry.anim !== 'die') {
          entry.anim = 'idle';
          entry.animT = 0;
          playUnitGlbAnim(entry.rig, 'idle');
        }
      } else {
        const nextBase = moving ? 'move' : 'idle';
        if (entry.anim !== nextBase) {
          entry.anim = nextBase;
          playUnitGlbAnim(entry.rig, nextBase);
        }
      }

      const rig = entry.rig;
      const grey = u.done && u.team === 'p' && S.phase === 'player';
      const alpha = u.fade ?? 1;

      if (rig.isCrystalRig) {
        rig.core.position.y = 1.25 + Math.sin(t * 2.4 + u.x) * 0.12;
        rig.core.rotation.y = t * 0.85;
        rig.halo1.rotation.z = t * 1.1;
        rig.halo2.rotation.x = t * 0.9;
      } else if (rig.mixer) {
        rig.mixer.update(dt);
        if (rig.glbRoot) {
          rig.glbRoot.rotation.y = entry.facing;
          rig.glbRoot.position.y = hopY / entry.tileScale;
        }
        // Re-lock 5-finger weapon grip & update weapon enchantment aura on top of Mo-Cap bones
        updateGlbBonePose(rig, entry.anim, t, entry.animT, entry.animDur, u.x * 1.3 + u.y * 0.9, grey, true);
      } else if (rig.glbRoot) {
        rig.glbRoot.rotation.y = entry.facing;
        rig.glbRoot.position.y = hopY / entry.tileScale;
        updateGlbBonePose(rig, entry.anim, t, entry.animT, entry.animDur, u.x * 1.3 + u.y * 0.9, grey);
      } else {
        rig.root.rotation.y = entry.facing;
        const hover = updateProceduralRigPose(rig, entry.anim, t, entry.animT, entry.animDur, u.x * 1.3 + u.y * 0.9, grey);
        rig.root.position.y = hopY / entry.tileScale + hover;
      }

      // Hit-flash / greyed-out done shading (preserves GLB anime emissive lift!)
      const hitFlash = entry.anim === 'hit' && entry.animT < 0.14;
      for (const item of rig.meshes) {
        const m = item.mesh.material;
        const baseEmI = item.origEmissiveIntensity ?? (item.origEmissive.getHex() ? 0.35 : 0);
        if (hitFlash) {
          m.emissive.setHex(0xffffff);
          m.emissiveIntensity = 0.78;
        } else if (grey) {
          m.color.copy(item.origColor).multiplyScalar(0.55);
          m.emissive.copy(item.origEmissive);
          m.emissiveIntensity = baseEmI * 0.35;
        } else {
          m.color.copy(item.origColor);
          m.emissive.copy(item.origEmissive);
          m.emissiveIntensity = baseEmI;
        }
        if (alpha < 0.99) {
          m.transparent = true;
          m.opacity = alpha;
        } else if (m.transparent && m.opacity !== 1) {
          m.transparent = false;
          m.opacity = 1;
        }
      }

      // Hide non-combatant bystanders who stand right in front of the 3D duel close-up camera lens!
      let bystanderHide = false;
      if (hideHpBars && camRef && duelIds && !duelIds.has(u.id)) {
        const dCam = camRef.position.distanceTo(entry.holder.position);
        if (dCam < 2.85) bystanderHide = true;
      }
      entry.holder.visible = !bystanderHide;

      // Update Fire Emblem Three Houses glowing curved foot HP arc (uses smooth animated _dispHp during fast combat!)
      const isSel = !!(S.sel && S.sel.id === u.id);
      const dispHp = u._dispHp != null ? u._dispHp : u.hp;
      if (Math.abs(entry.lastHp - dispHp) > 0.05 || entry.lastMaxHp !== u.mhp || entry.lastSel !== isSel) {
        entry.lastHp = dispHp;
        entry.lastMaxHp = u.mhp;
        entry.lastSel = isSel;
        paintFootHpArc(entry.arcCanvas, dispHp / Math.max(1, u.mhp), u.team, !!u.boss, isSel);
        entry.arcTex.needsUpdate = true;
      }
      const pulseRing = 1 + (isSel ? 0.08 + Math.sin(t * 7) * 0.05 : 0);
      entry.ring.scale.setScalar(pulseRing);
      entry.ring.visible = !hideHpBars && u.hp > 0 && alpha > 0.25;
      entry.ring.material.opacity = (grey ? 0.55 : 0.96) * alpha;
      entry.blob.material.opacity = 0.36 * alpha;
      entry.promRing.visible = !hideHpBars && !!u.prom && alpha > 0.2;
    }

    for (const id of [...this.entries.keys()]) {
      if (!seen.has(id)) this._removeEntry(id);
    }
  }

  _removeEntry(id) {
    const entry = this.entries.get(id);
    if (!entry) return;
    const idx = this.pickTargets.indexOf(entry.hitbox);
    if (idx >= 0) this.pickTargets.splice(idx, 1);
    this.scene.remove(entry.holder);
    if (entry.arcTex) entry.arcTex.dispose();
    if (entry.ring && entry.ring.material) entry.ring.material.dispose();
    if (entry.ring && entry.ring.geometry) entry.ring.geometry.dispose();
    this.entries.delete(id);
  }

  dispose() {
    for (const id of [...this.entries.keys()]) this._removeEntry(id);
  }
}
