import * as THREE from 'three';
import { THEME } from '../../data/constants.js';
import { ctxState, clamp, inb, tch } from '../engine/state.js';
import { getPBRSet } from './pbrTextures.js';

export const OUTER_PAD = 15; // 15-tile seamless natural landscape ring outside playable battlefield!

export const isWat = (x, y) => inb(x, y) && ctxState.MAP[y][x] === 'W';

/* Check if an extended-world coordinate lies in a natural extended river channel */
function isExtendedRiver(x, z) {
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;
  const tz = clamp(Math.floor(z), 0, rows - 1);
  if (x < 0 && (ctxState.MAP[tz][0] === 'W' || ctxState.MAP[tz][0] === 'B')) return true;
  if (x >= cols && (ctxState.MAP[tz][cols - 1] === 'W' || ctxState.MAP[tz][cols - 1] === 'B')) return true;
  return false;
}

/* Continuous elevation H(x, z) across BOTH playable arena [0..cols, 0..rows] AND seamless 15-tile outer landscape! */
export function H(x, z) {
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;

  // Distance outside playable rectangle (0 inside playable arena)
  const ox = x < 0 ? -x : x > cols ? x - cols : 0;
  const oz = z < 0 ? -z : z > rows ? z - rows : 0;
  const outDist = Math.hypot(ox, oz);

  let h = 0;
  const tx = Math.floor(x);
  const tz = Math.floor(z);

  if (outDist <= 0.001) {
    // Inside playable battlefield
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const mx = tx + dx;
        const mz = tz + dz;
        if (!inb(mx, mz) || ctxState.MAP[mz][mx] !== 'M') continue;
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
      h = -0.32 * k * k * (3 - 2 * k);
    }
    if (c === 'B') h = 0.06;
    if (c === 'S' || c === 'G') h = Math.max(h, 0.03);
    if (c === 'T') h = Math.max(h, 0.04);
    if (c === '.') {
      h += Math.sin(x * 0.7) * Math.cos(z * 0.65) * 0.028;
    }
    return h;
  }

  // Seamless outer natural world terrain (15-tile surrounding valley, cliffs, canyon & extending river!)
  const cxEdge = clamp(x, 0.01, cols - 0.01);
  const czEdge = clamp(z, 0.01, rows - 0.01);
  const edgeH = H(cxEdge, czEdge);

  if (isExtendedRiver(x, z)) {
    // Keep the river bed carved deep and meandering gently out toward the horizon!
    const meander = Math.sin(x * 0.22) * 0.15;
    return -0.34 + meander * 0.08;
  }

  // Smooth fade from exact playable boundary height into sweeping Fire Emblem Three Houses cliffs & ridges
  const blend = clamp(outDist / 3.2, 0, 1);
  const s = blend * blend * (3 - 2 * blend);

  // Layered natural rolling mountain ridges + rocky cliff shelves (dramatic northern/flank peaks, scenic southern canyon valley)
  const ridge1 = Math.sin(x * 0.21 + z * 0.16) * Math.cos(z * 0.24 - x * 0.12);
  const ridge2 = Math.abs(Math.sin(x * 0.38 - z * 0.29)) * 0.75 + Math.cos(x * 0.14 + z * 0.31) * 0.45;
  const strata = Math.sin(outDist * 0.9 + ridge1 * 2.4) * 0.18;

  // Northern & lateral edges rise into dramatic highland cliffs; far southern foreground gently dips into a valley/chasm
  // so camera views from the south are NEVER blocked by foreground hills!
  let macroH;
  if (z > rows + 1.5 && ox < 3.0) {
    // Scenic southern cliff drop / ravine (like FE3H cliff overlook!)
    const southD = clamp((z - rows - 1.5) / 8.5, 0, 1);
    macroH = -southD * (2.4 + 0.9 * Math.abs(ridge1)) + strata * 0.4;
  } else {
    // Rising mountain walls, terraced cliff ledges, and distant alpine peaks framing the battlefield
    const rise = Math.pow(clamp(outDist / 11.0, 0, 1.4), 1.32);
    const northBoost = z < 0 ? 1.45 : 0.92;
    macroH = (0.35 + rise * 4.6 * northBoost) * (0.62 + 0.55 * ridge2) + strata;
  }

  return edgeH * (1 - s) + (edgeH * 0.35 + macroH) * s;
}

/* Generates blended multi-material PBR Albedo, Normal & Roughness maps across the FULL extended world */
function buildBlendedWorldTerrainMaps(cols, rows, pad, themeKey) {
  const totalCols = cols + pad * 2;
  const totalRows = rows + pad * 2;
  // High crisp texel density (28px/tile across 52x45 = ~1456x1260 crisp PBR texture)
  const pxPerTile = 28;
  const W = totalCols * pxPerTile;
  const Hpx = totalRows * pxPerTile;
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
    if (x < 0 || x >= cols || y < 0 || y >= rows) {
      if (isExtendedRiver(x + 0.5, y + 0.5)) return 'W';
      return '.';
    }
    return ctxState.MAP[y][x];
  };

  for (let py = 0; py < Hpx; py++) {
    const wz = py / pxPerTile - pad;
    const tv = ((py * 3) % SRC + SRC) % SRC;

    for (let px = 0; px < W; px++) {
      const wx = px / pxPerTile - pad;
      const inPlay = wx >= 0 && wx < cols && wz >= 0 && wz < rows;
      const warpX = Math.sin(wz * 4.2 + wx * 2.1) * 0.14;
      const warpZ = Math.cos(wx * 4.1 - wz * 2.3) * 0.14;
      const tx = Math.floor(wx + warpX - 0.5);
      const ty = Math.floor(wz + warpZ - 0.5);
      const fx = clamp(wx + warpX - 0.5 - tx, 0, 1);
      const fy = clamp(wz + warpZ - 0.5 - ty, 0, 1);
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const tu = ((px * 3) % SRC + SRC) % SRC;
      const sIdx = tv * SRC + tu;
      const sp = sIdx * 4;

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

      // Compute slope so cliffs, canyons & outer mountain walls expose dramatic stratified cliff stone!
      const elev = H(wx, wz);
      const slopeX = (H(wx + 0.14, wz) - H(wx - 0.14, wz)) / 0.28;
      const slopeZ = (H(wx, wz + 0.14) - H(wx, wz - 0.14)) / 0.28;
      const slope = Math.hypot(slopeX, slopeZ);
      const steepRock = clamp((slope - 0.28) * 1.55, 0, 0.92);

      // Subtle snow dusting on alpine snow maps or very high outer peaks
      const snowCap =
        (themeKey === 'snow' && elev > 0.25 && slope < 0.6) || elev > 3.1
          ? clamp((elev - (themeKey === 'snow' ? 0.25 : 3.1)) / 1.4, 0, themeKey === 'snow' ? 0.72 : 0.52)
          : 0;

      let r =
        tex.base.alb[sp] * wBase +
        tex.stone.alb[sp] * wStone +
        tex.rock.alb[sp] * wRock +
        tex.sand.alb[sp] * wSand +
        56 * wWater;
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
        84 * wWater;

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
        r = r * (1 - steepRock) + tex.rock.alb[sp] * 0.92 * steepRock;
        g = g * (1 - steepRock) + tex.rock.alb[sp + 1] * 0.92 * steepRock;
        b = b * (1 - steepRock) + tex.rock.alb[sp + 2] * 0.94 * steepRock;
        hv = hv * (1 - steepRock) + tex.rock.h[sIdx] * steepRock;
      }

      if (wScorch > 0.05) {
        const sk = 1 - wScorch * 0.55;
        r *= sk;
        g *= sk * 0.92;
        b *= sk * 0.88;
      }

      if (wForest > 0.05) {
        const fk = wForest * 0.36;
        r = r * (1 - fk) + tex.dirt.alb[sp] * 0.72 * fk;
        g = g * (1 - fk) + tex.dirt.alb[sp + 1] * 0.82 * fk;
        b = b * (1 - fk) + tex.dirt.alb[sp + 2] * 0.68 * fk;
      }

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

      // Ultra-lightweight translucent tactical grid ONLY inside playable zone (never harsh seams!)
      if (inPlay) {
        const gx = ((px % pxPerTile) + pxPerTile) % pxPerTile;
        const gy = ((py % pxPerTile) + pxPerTile) % pxPerTile;
        if (gx === 0 || gy === 0) {
          r *= 0.968;
          g *= 0.968;
          b *= 0.968;
        }
      } else {
        // Subtle natural atmospheric depth darkening on deep canyon walls
        const ox = wx < 0 ? -wx : wx > cols ? wx - cols : 0;
        const oz = wz < 0 ? -wz : wz > rows ? wz - rows : 0;
        const od = Math.hypot(ox, oz);
        if (elev < -0.5) {
          const dk = clamp(1 + elev * 0.14, 0.58, 1);
          r *= dk;
          g *= dk;
          b *= dk * 1.04;
        }
        // Soft natural ground tone outside playable area so playable zone reads effortlessly
        const mute = clamp(od / 8, 0, 0.12);
        r *= 1 - mute * 0.5;
        g *= 1 - mute * 0.4;
        b *= 1 - mute * 0.25;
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

  const nCanvas = document.createElement('canvas');
  nCanvas.width = W;
  nCanvas.height = Hpx;
  const ng = nCanvas.getContext('2d');
  const nImg = ng.createImageData(W, Hpx);
  const nd = nImg.data;
  const at = (x, y) => heightField[clamp(y, 0, Hpx - 1) * W + clamp(x, 0, W - 1)];
  for (let y = 0; y < Hpx; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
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
  const pad = OUTER_PAD;

  // 1. Seamless Extended Natural World Terrain Mesh (ZERO floating cake-box skirt!)
  const totalCols = cols + pad * 2;
  const totalRows = rows + pad * 2;
  const worldSegX = Math.min(220, totalCols * 4);
  const worldSegZ = Math.min(200, totalRows * 4);

  const worldGeo = new THREE.PlaneGeometry(totalCols, totalRows, worldSegX, worldSegZ);
  worldGeo.rotateX(-Math.PI / 2);
  worldGeo.translate(cols / 2, 0, rows / 2);

  const pos = worldGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, H(pos.getX(i), pos.getZ(i)));
  }
  worldGeo.computeVertexNormals();

  const { albedoMap, normalMap, roughnessMap } = buildBlendedWorldTerrainMaps(cols, rows, pad, themeKey);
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

  const ground = new THREE.Mesh(worldGeo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  // 2. Playable-zone conforming geometry for tactical tile overlay canvas (exact [0..cols] x [0..rows])
  const playGeo = new THREE.PlaneGeometry(cols, rows, cols * 6, rows * 6);
  playGeo.rotateX(-Math.PI / 2);
  playGeo.translate(cols / 2, 0, rows / 2);
  const pPos = playGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    pPos.setY(i, H(pPos.getX(i), pPos.getZ(i)) + 0.014);
  }
  playGeo.computeVertexNormals();

  // 3. Subtle translucent perimeter boundary inlay framing playable arena (delicate, breathable)
  const borderPts = [];
  const step = 0.5;
  for (let x = 0; x <= cols; x += step) borderPts.push(new THREE.Vector3(x, H(x, 0) + 0.045, 0));
  for (let z = 0; z <= rows; z += step) borderPts.push(new THREE.Vector3(cols, H(cols, z) + 0.045, z));
  for (let x = cols; x >= 0; x -= step) borderPts.push(new THREE.Vector3(x, H(x, rows) + 0.045, rows));
  for (let z = rows; z >= 0; z -= step) borderPts.push(new THREE.Vector3(0, H(0, z) + 0.045, z));
  const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
  const borderLine = new THREE.Line(
    borderGeo,
    new THREE.LineBasicMaterial({ color: 0xf4dca0, transparent: true, opacity: 0.28, depthWrite: false })
  );
  borderLine.renderOrder = 3;
  scene.add(borderLine);

  // 4. Distant seamless horizon skirt far outside the extended 15-tile landscape (blends into fog!)
  const farGeo = new THREE.RingGeometry(Math.max(totalCols, totalRows) * 0.45, 195, 48);
  farGeo.rotateX(-Math.PI / 2);
  const farMat = new THREE.MeshStandardMaterial({
    color: th.out,
    roughness: 0.98,
    metalness: 0.0,
  });
  const farPlane = new THREE.Mesh(farGeo, farMat);
  farPlane.position.set(cols / 2, -2.6, rows / 2);
  scene.add(farPlane);

  // 5. Animated normal-mapped reflective water extending seamlessly beyond map borders!
  const waterSet = getPBRSet('waterNormal', 256);
  const waterNorm = waterSet.normalMap.clone();
  waterNorm.wrapS = waterNorm.wrapT = THREE.RepeatWrapping;
  waterNorm.repeat.set((cols + pad * 2) * 0.75, 1.5);
  waterNorm.needsUpdate = true;

  const waterColor = themeKey === 'desert' ? 0x2a86a3 : themeKey === 'castle' ? 0x264b70 : 0x2f82c4;
  const waterMat = new THREE.MeshStandardMaterial({
    color: waterColor,
    normalMap: waterNorm,
    normalScale: new THREE.Vector2(0.78, 0.78),
    roughness: 0.08,
    metalness: 0.62,
    envMapIntensity: 1.6,
    transparent: true,
    opacity: 0.84,
  });

  const waterMeshes = [];
  for (let y = 0; y < rows; y++) {
    let runStart = -1;
    const extLeft = ctxState.MAP[y][0] === 'W' || ctxState.MAP[y][0] === 'B';
    const extRight = ctxState.MAP[y][cols - 1] === 'W' || ctxState.MAP[y][cols - 1] === 'B';
    const xMin = extLeft ? -pad : 0;
    const xMax = extRight ? cols + pad : cols;

    for (let x = xMin; x <= xMax; x++) {
      const isW =
        x < xMax &&
        (x < 0
          ? extLeft
          : x >= cols
            ? extRight
            : ctxState.MAP[y][x] === 'W' || ctxState.MAP[y][x] === 'B');
      if (isW && runStart < 0) runStart = x;
      if (!isW && runStart >= 0) {
        const len = x - runStart;
        const wg = new THREE.PlaneGeometry(len + 0.08, 1.12, Math.min(64, len * 2), 4);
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
    geo: worldGeo,
    playGeo,
    waterMeshes,
    waterNorm,
    update(t) {
      waterNorm.offset.x = (t * 0.065) % 1;
      waterNorm.offset.y = Math.sin(t * 0.35) * 0.08;
      for (let i = 0; i < waterMeshes.length; i++) {
        waterMeshes[i].position.y = -0.085 + Math.sin(t * 1.4 + i) * 0.012;
      }
    },
  };
}
