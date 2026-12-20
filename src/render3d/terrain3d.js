import * as THREE from 'three';
import { THEME } from '../../data/constants.js';
import { ctxState, clamp, inb, tch } from '../engine/state.js';
import { getPBRSet, heightToNormalCanvas } from './pbrTextures.js';

export const isWat = (x, y) => inb(x, y) && ctxState.MAP[y][x] === 'W';

/* Continuous terrain elevation function H(x, z) in tile-space units */
export function H(x, z) {
  let h = 0;
  const tx = Math.floor(x);
  const tz = Math.floor(z);

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const mx = tx + dx;
      const mz = tz + dz;
      if (!inb(mx, mz) || ctxState.MAP[mz][mx] !== 'M') continue;
      // Sharp angular ridge footing under 3D faceted crag meshes (no puffy round domes)
      const rx = Math.abs(x - mx - 0.5);
      const rz = Math.abs(z - mz - 0.5);
      const cheb = Math.max(rx, rz) * 0.72 + Math.hypot(rx, rz) * 0.28;
      if (cheb < 0.92) {
        const crease = 0.85 + 0.22 * Math.abs(Math.sin(x * 3.8 + z * 2.1) * Math.cos(z * 4.3 - x * 1.7));
        const cone = Math.max(0, 1 - cheb / 0.92);
        h = Math.max(h, 0.44 * crease * Math.pow(cone, 1.25));
      }
    }
  }

  const c = tch(tx, tz);
  if (c === 'W' && inb(tx, tz)) {
    const fx = x - tx;
    const fz = z - tz;
    let e = 1;
    if (!isWat(tx, tz - 1)) e = Math.min(e, fz);
    if (!isWat(tx, tz + 1)) e = Math.min(e, 1 - fz);
    if (!isWat(tx - 1, tz)) e = Math.min(e, fx);
    if (!isWat(tx + 1, tz)) e = Math.min(e, 1 - fx);
    const k = clamp(e / 0.3, 0, 1);
    h = -0.3 * k * k * (3 - 2 * k);
  }
  if (c === 'B') h = 0.06;
  if (c === 'S' || c === 'G') h = Math.max(h, 0.03);
  if (c === 'T') h = Math.max(h, 0.04);
  if (c === '.') {
    // subtle rolling meadow undulation
    h += Math.sin(x * 0.7) * Math.cos(z * 0.65) * 0.025;
  }
  return h;
}

/* Generates blended multi-material PBR Albedo, Normal & Roughness maps matching the chapter's tile layout
 * Uses 512px source textures + noise-perturbed biome blending to eliminate hard grid seams.
 */
function buildBlendedTerrainMaps(cols, rows, themeKey) {
  const pxPerTile = 48;
  const W = cols * pxPerTile;
  const Hpx = rows * pxPerTile;
  const SRC = 512;

  const baseKind =
    themeKey === 'snow'
      ? 'snow'
      : themeKey === 'desert'
        ? 'desert'
        : themeKey === 'ford'
          ? 'ford'
          : 'grass';

  const sets = {
    base: getPBRSet(baseKind, SRC),
    stone: getPBRSet(themeKey === 'castle' ? 'castle' : 'stone', SRC),
    rock: getPBRSet('rock', SRC),
    sand: getPBRSet('desert', SRC),
    snow: getPBRSet('snow', SRC),
    dirt: getPBRSet('dirt', SRC),
  };

  const getData = (set) => ({
    alb: set.albCanvas.getContext('2d').getImageData(0, 0, SRC, SRC).data,
    rgh: set.roughCanvas.getContext('2d').getImageData(0, 0, SRC, SRC).data,
    h: set.heightField,
  });

  const tex = {
    base: getData(sets.base),
    stone: getData(sets.stone),
    rock: getData(sets.rock),
    sand: getData(sets.sand),
    snow: getData(sets.snow),
    dirt: getData(sets.dirt),
  };

  const albCanvas = document.createElement('canvas');
  const rghCanvas = document.createElement('canvas');
  albCanvas.width = rghCanvas.width = W;
  albCanvas.height = rghCanvas.height = Hpx;
  const ag = albCanvas.getContext('2d');
  const rg = rghCanvas.getContext('2d');
  const aImg = ag.createImageData(W, Hpx);
  const rImg = rg.createImageData(W, Hpx);
  const heightField = new Float32Array(W * Hpx);

  const sampleTile = (x, y) => {
    const cx = clamp(x, 0, cols - 1);
    const cy = clamp(y, 0, rows - 1);
    return ctxState.MAP[cy][cx];
  };

  // Compute smooth organic per-pixel material weights (noise-warped transitions remove boxy seams)
  for (let py = 0; py < Hpx; py++) {
    const wzRaw = py / pxPerTile;
    const tv = ((py * 2) % SRC + SRC) % SRC;

    for (let px = 0; px < W; px++) {
      const wxRaw = px / pxPerTile;
      const warpX = Math.sin(wzRaw * 4.2 + wxRaw * 2.1) * 0.14;
      const warpZ = Math.cos(wxRaw * 4.1 - wzRaw * 2.3) * 0.14;
      const wx = wxRaw;
      const wz = wzRaw;
      const tx = Math.floor(wxRaw + warpX - 0.5);
      const ty = Math.floor(wzRaw + warpZ - 0.5);
      const fx = clamp(wxRaw + warpX - 0.5 - tx, 0, 1);
      const fy = clamp(wzRaw + warpZ - 0.5 - ty, 0, 1);
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const tu = ((px * 2) % SRC + SRC) % SRC;
      const sIdx = tv * SRC + tu;
      const sp = sIdx * 4;

      // 4 neighboring tile centers for smooth material transitions
      const corners = [
        [sampleTile(tx, ty), (1 - sx) * (1 - sy)],
        [sampleTile(tx + 1, ty), sx * (1 - sy)],
        [sampleTile(tx, ty + 1), (1 - sx) * sy],
        [sampleTile(tx + 1, ty + 1), sx * sy],
      ];

      let wBase = 0;
      let wStone = 0;
      let wRock = 0;
      let wSand = 0;
      let wWater = 0;
      let wForest = 0;
      let wScorch = 0;

      for (const [ch, weight] of corners) {
        if (ch === 'S' || ch === '#' || ch === 'G' || ch === 'T' || ch === 'P' || ch === 'B' || ch === 'C' || ch === 'c') {
          wStone += weight;
        } else if (ch === 'M') {
          wRock += weight;
        } else if (ch === 'D') {
          wSand += weight;
        } else if (ch === 'W') {
          wWater += weight;
        } else if (ch === 'F') {
          wBase += weight;
          wForest += weight;
        } else if (ch === 'V') {
          wBase += weight * 0.55;
          wStone += weight * 0.45;
        } else if (ch === 'R') {
          wRock += weight * 0.6;
          wScorch += weight;
        } else {
          wBase += weight;
        }
      }

      // Compute local terrain slope so steep mountain foothills expose stratified cliff rock
      const elev = H(wx, wz);
      const slopeX = (H(wx + 0.08, wz) - H(wx - 0.08, wz)) / 0.16;
      const slopeZ = (H(wx, wz + 0.08) - H(wx, wz - 0.08)) / 0.16;
      const slope = Math.hypot(slopeX, slopeZ);
      const steepRock = clamp((slope - 0.32) * 1.4, 0, 0.85);

      // Only subtle snow dusting on alpine snow maps at gentle ridge ledges (never white balls on grass/ford)
      const snowCap =
        themeKey === 'snow' && elev > 0.25 && slope < 0.55
          ? clamp((elev - 0.25) / 0.22, 0, 0.65)
          : 0;

      // Blend albedo, roughness, height
      let r =
        tex.base.alb[sp] * wBase +
        tex.stone.alb[sp] * wStone +
        tex.rock.alb[sp] * wRock +
        tex.sand.alb[sp] * wSand +
        58 * wWater;
      let g =
        tex.base.alb[sp + 1] * wBase +
        tex.stone.alb[sp + 1] * wStone +
        tex.rock.alb[sp + 1] * wRock +
        tex.sand.alb[sp + 1] * wSand +
        76 * wWater;
      let b =
        tex.base.alb[sp + 2] * wBase +
        tex.stone.alb[sp + 2] * wStone +
        tex.rock.alb[sp + 2] * wRock +
        tex.sand.alb[sp + 2] * wSand +
        82 * wWater;

      let rough =
        tex.base.rgh[sp] * wBase +
        tex.stone.rgh[sp] * wStone +
        tex.rock.rgh[sp] * wRock +
        tex.sand.rgh[sp] * wSand +
        145 * wWater;

      let hv =
        tex.base.h[sIdx] * wBase +
        tex.stone.h[sIdx] * wStone +
        tex.rock.h[sIdx] * wRock +
        tex.sand.h[sIdx] * wSand +
        0.2 * wWater;

      if (steepRock > 0.02) {
        r = r * (1 - steepRock) + tex.rock.alb[sp] * 0.88 * steepRock;
        g = g * (1 - steepRock) + tex.rock.alb[sp + 1] * 0.88 * steepRock;
        b = b * (1 - steepRock) + tex.rock.alb[sp + 2] * 0.9 * steepRock;
        hv = hv * (1 - steepRock) + tex.rock.h[sIdx] * steepRock;
      }

      if (wScorch > 0.05) {
        const sk = 1 - wScorch * 0.55;
        r *= sk;
        g *= sk * 0.92;
        b *= sk * 0.88;
      }

      // Forest floor moss/humus soil natural blending
      if (wForest > 0.05) {
        const fk = wForest * 0.36;
        r = r * (1 - fk) + tex.dirt.alb[sp] * 0.72 * fk;
        g = g * (1 - fk) + tex.dirt.alb[sp + 1] * 0.82 * fk;
        b = b * (1 - fk) + tex.dirt.alb[sp + 2] * 0.68 * fk;
      }

      // Snow ridge blending on snow maps
      if (snowCap > 0) {
        r = r * (1 - snowCap) + tex.snow.alb[sp] * snowCap;
        g = g * (1 - snowCap) + tex.snow.alb[sp + 1] * snowCap;
        b = b * (1 - snowCap) + tex.snow.alb[sp + 2] * snowCap;
        rough = rough * (1 - snowCap) + tex.snow.rgh[sp] * snowCap;
      }

      // Riverbank pebble/sand edge transition
      if (wWater > 0.06 && wWater < 0.76) {
        const edge = Math.sin(((wWater - 0.06) / 0.7) * Math.PI) * 0.55;
        r = r * (1 - edge) + tex.dirt.alb[sp] * 1.15 * edge;
        g = g * (1 - edge) + tex.dirt.alb[sp + 1] * 1.12 * edge;
        b = b * (1 - edge) + tex.dirt.alb[sp + 2] * 1.05 * edge;
      }

      // Ultra-subtle etched tactical grid (visible on inspection, never harsh grid seams)
      const gx = px % pxPerTile;
      const gy = py % pxPerTile;
      if (gx === 0 || gy === 0) {
        r *= 0.955;
        g *= 0.955;
        b *= 0.955;
      }

      const oIdx = py * W + px;
      const op = oIdx * 4;
      aImg.data[op] = clamp(Math.round(r), 0, 255);
      aImg.data[op + 1] = clamp(Math.round(g), 0, 255);
      aImg.data[op + 2] = clamp(Math.round(b), 0, 255);
      aImg.data[op + 3] = 255;

      const rv = clamp(Math.round(rough), 0, 255);
      rImg.data[op] = rv;
      rImg.data[op + 1] = rv;
      rImg.data[op + 2] = rv;
      rImg.data[op + 3] = 255;
      heightField[oIdx] = hv;
    }
  }

  ag.putImageData(aImg, 0, 0);
  rg.putImageData(rImg, 0, 0);

  // Convert blended heightField to normal map
  const nCanvas = document.createElement('canvas');
  nCanvas.width = W;
  nCanvas.height = Hpx;
  const ng = nCanvas.getContext('2d');
  const nImg = ng.createImageData(W, Hpx);
  const nd = nImg.data;
  const at = (x, y) => heightField[clamp(y, 0, Hpx - 1) * W + clamp(x, 0, W - 1)];
  for (let y = 0; y < Hpx; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.4;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.4;
      const dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const p = (y * W + x) * 4;
      nd[p] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nd[p + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      nd[p + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      nd[p + 3] = 255;
    }
  }
  ng.putImageData(nImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = 8;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rghCanvas);
  roughnessMap.anisotropy = 4;

  return { albedoMap, normalMap, roughnessMap };
}

export function buildTerrain3D(scene, renderer) {
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;
  const themeKey = ctxState.CH.theme || 'grass';
  const th = THEME[themeKey] || THEME.grass;

  const SEG = 10;
  const geo = new THREE.PlaneGeometry(cols, rows, cols * SEG, rows * SEG);
  geo.rotateX(-Math.PI / 2);
  geo.translate(cols / 2, 0, rows / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, H(pos.getX(i), pos.getZ(i)));
  }
  geo.computeVertexNormals();

  const { albedoMap, normalMap, roughnessMap } = buildBlendedTerrainMaps(cols, rows, themeKey);
  const maxAniso = renderer ? renderer.capabilities.getMaxAnisotropy() : 4;
  albedoMap.anisotropy = maxAniso;

  const groundMat = new THREE.MeshStandardMaterial({
    map: albedoMap,
    normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });

  const ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  // Tabletop diorama skirt & distant horizon ground
  const outGeo = new THREE.PlaneGeometry(160, 160);
  outGeo.rotateX(-Math.PI / 2);
  const outMat = new THREE.MeshStandardMaterial({
    color: th.out,
    roughness: 0.96,
    metalness: 0.0,
  });
  const out = new THREE.Mesh(outGeo, outMat);
  out.position.set(cols / 2, -0.82, rows / 2);
  out.receiveShadow = true;
  scene.add(out);

  const skirtMat = new THREE.MeshStandardMaterial({
    color: th.skirt,
    roughness: 0.9,
    metalness: 0.05,
  });
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(cols + 0.08, 0.68, rows + 0.08), skirtMat);
  skirt.position.set(cols / 2, -0.58, rows / 2);
  skirt.receiveShadow = true;
  scene.add(skirt);

  // Animated normal-mapped reflective water for river / oasis / castle moat tiles
  const waterSet = getPBRSet('waterNormal', 256);
  const waterNorm = waterSet.normalMap.clone();
  waterNorm.wrapS = waterNorm.wrapT = THREE.RepeatWrapping;
  waterNorm.repeat.set(cols * 0.9, 1.5);
  waterNorm.needsUpdate = true;

  const waterColor = themeKey === 'desert' ? 0x2a86a3 : themeKey === 'castle' ? 0x264b70 : 0x2f7cb8;
  const waterMat = new THREE.MeshStandardMaterial({
    color: waterColor,
    normalMap: waterNorm,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.08,
    metalness: 0.62,
    envMapIntensity: 1.55,
    transparent: true,
    opacity: 0.82,
  });

  const waterMeshes = [];
  for (let y = 0; y < rows; y++) {
    let runStart = -1;
    for (let x = 0; x <= cols; x++) {
      const isW = x < cols && (ctxState.MAP[y][x] === 'W' || ctxState.MAP[y][x] === 'B');
      if (isW && runStart < 0) runStart = x;
      if (!isW && runStart >= 0) {
        const len = x - runStart;
        const wg = new THREE.PlaneGeometry(len + 0.04, 1.04, len * 4, 4);
        wg.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(wg, waterMat);
        m.position.set(runStart + len / 2, -0.08, y + 0.5);
        m.receiveShadow = true;
        scene.add(m);
        waterMeshes.push(m);
        runStart = -1;
      }
    }
  }

  return {
    ground,
    geo,
    waterMeshes,
    waterNorm,
    update(t) {
      waterNorm.offset.x = (t * 0.06) % 1;
      waterNorm.offset.y = Math.sin(t * 0.35) * 0.08;
      for (let i = 0; i < waterMeshes.length; i++) {
        waterMeshes[i].position.y = -0.085 + Math.sin(t * 1.4 + i) * 0.012;
      }
    },
  };
}
