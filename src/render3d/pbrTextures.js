import * as THREE from 'three';

/* Procedural seamless PBR texture generator (Albedo + Normal + Roughness)
 * Zero external dependencies, instant offline loading, crisp lighting relief.
 */

function hash2(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const n00 = hash2(ix0, iy0, seed);
  const n10 = hash2(ix1, iy0, seed);
  const n01 = hash2(ix0, iy1, seed);
  const n11 = hash2(ix1, iy1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTile(u, v, basePeriod, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u, v, p, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

export function heightToNormalCanvas(heightField, size, strength = 2.6) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  const at = (x, y) => heightField[((y + size) % size) * size + ((x + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

const pbrCache = {};

function makeTexture(canvas, isColor = false, repeat = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function getPBRSet(kind, size = 512) {
  const key = `${kind}_${size}`;
  if (pbrCache[key]) return pbrCache[key];

  const albCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  albCanvas.width = albCanvas.height = size;
  roughCanvas.width = roughCanvas.height = size;
  const ag = albCanvas.getContext('2d');
  const rg = roughCanvas.getContext('2d');
  const aImg = ag.createImageData(size, size);
  const rImg = rg.createImageData(size, size);
  const hField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      let r = 128;
      let g = 128;
      let b = 128;
      let h = 0.5;
      let rough = 0.85;

      if (kind === 'grass' || kind === 'ford') {
        const n1 = fbmTile(u, v, 4, 4, 11);
        const dirtPatch = Math.max(0, fbmTile(u, v, 3, 3, 29) - 0.56) * 2.1;
        const blade = tileNoise(u, v * 2.5, 24, 37);
        const fine = fbmTile(u, v, 24, 2, 71);
        const clover = hash2(x >> 1, y >> 1, 97) > 0.992 ? 1 : 0;
        h = n1 * 0.45 + blade * 0.35 + fine * 0.2 - dirtPatch * 0.25;
        const warm = kind === 'ford' ? 0.22 : 0;
        const gR = 66 + n1 * 48 + blade * 24 + warm * 44;
        const gG = 104 + n1 * 56 + blade * 26 - warm * 16;
        const gB = 46 + n1 * 22 + fine * 14;
        // Blend subtle earthy soil patches into meadow for natural realism
        const dR = 112 + fine * 28;
        const dG = 92 + fine * 22;
        const dB = 64 + fine * 16;
        const dp = Math.min(0.65, dirtPatch);
        r = gR * (1 - dp) + dR * dp + clover * 28;
        g = gG * (1 - dp) + dG * dp + clover * 30;
        b = gB * (1 - dp) + dB * dp + clover * 12;
        rough = 0.84 - blade * 0.14 + dp * 0.08;
      } else if (kind === 'dirt') {
        const n1 = fbmTile(u, v, 4, 4, 41);
        const pebbles = tileNoise(u, v, 28, 83);
        const fine = fbmTile(u, v, 16, 3, 107);
        h = n1 * 0.5 + pebbles * 0.3 + fine * 0.2;
        r = 118 + n1 * 42 + pebbles * 20;
        g = 94 + n1 * 34 + pebbles * 16;
        b = 66 + n1 * 24 + pebbles * 12;
        rough = 0.9 - pebbles * 0.12;
      } else if (kind === 'snow') {
        const drift = fbmTile(u * 0.75, v * 1.5, 4, 4, 19);
        const windRipple = Math.sin((u * 3 + v * 7 + drift * 1.8) * Math.PI * 2) * 0.5 + 0.5;
        const sparkle = hash2(x, y, 91) > 0.988 ? 1 : 0;
        h = drift * 0.65 + windRipple * 0.2 + fbmTile(u, v, 16, 2, 53) * 0.15;
        r = 206 + drift * 34 + windRipple * 12 + sparkle * 22;
        g = 218 + drift * 28 + windRipple * 10 + sparkle * 20;
        b = 232 + drift * 20 + windRipple * 8 + sparkle * 14;
        rough = sparkle ? 0.16 : 0.55 + (1 - drift) * 0.24;
      } else if (kind === 'desert') {
        const warp = fbmTile(u, v, 4, 3, 23);
        const ripple = Math.sin((v * 12 + warp * 2.1) * Math.PI * 2) * 0.5 + 0.5;
        const grain = fbmTile(u, v, 24, 3, 61);
        h = ripple * 0.65 + grain * 0.35;
        r = 194 + ripple * 28 + grain * 18;
        g = 158 + ripple * 24 + grain * 14;
        b = 98 + ripple * 16 + grain * 12;
        rough = 0.85 - grain * 0.12;
      } else if (kind === 'stone' || kind === 'castle') {
        const cols = 6;
        const rows = 6;
        const row = Math.floor(v * rows);
        const offset = (row % 2) * 0.5;
        const gx = (u * cols + offset) % 1;
        const gy = (v * rows) % 1;
        const mortar = gx < 0.055 || gx > 0.945 || gy < 0.055 || gy > 0.945 ? 1 : 0;
        const bevel = !mortar && (gx < 0.11 || gx > 0.89 || gy < 0.11 || gy > 0.89) ? -0.14 : 0;
        const cellId = Math.floor(u * cols + offset) * 17 + row * 31;
        const shade = (hash2(cellId, row, 101) - 0.5) * 30;
        const grain = fbmTile(u, v, 16, 4, 131);
        const moss = mortar && fbmTile(u, v, 6, 2, 149) > 0.62 ? 1 : 0;
        h = mortar ? 0.08 : 0.72 + bevel + grain * 0.28;
        const base = kind === 'castle' ? 136 : 150;
        r = mortar ? (moss ? 62 : 70) : base + shade + grain * 24;
        g = mortar ? (moss ? 86 : 68) : base - 3 + shade + grain * 22;
        b = mortar ? (moss ? 48 : 64) : base - 10 + shade + grain * 18;
        rough = mortar ? 0.96 : 0.68 + (1 - grain) * 0.2;
      } else if (kind === 'wall') {
        const rows = 8;
        const cols = 4;
        const row = Math.floor(v * rows);
        const off = (row % 2) * 0.5;
        const gx = (u * cols + off) % 1;
        const gy = (v * rows) % 1;
        const mortar = gx < 0.05 || gx > 0.95 || gy < 0.08 || gy > 0.92 ? 1 : 0;
        const bevel = !mortar && (gx < 0.1 || gx > 0.9 || gy < 0.14 || gy > 0.86) ? -0.16 : 0;
        const cid = Math.floor(u * cols + off) * 23 + row * 41;
        const tone = (hash2(cid, row, 151) - 0.5) * 34;
        const warmth = hash2(cid, row, 163) * 18;
        const grain = fbmTile(u, v, 14, 4, 173);
        h = mortar ? 0.05 : 0.78 + bevel + grain * 0.22;
        r = mortar ? 68 : 162 + tone + warmth + grain * 24;
        g = mortar ? 63 : 148 + tone + warmth * 0.65 + grain * 22;
        b = mortar ? 56 : 128 + tone + grain * 18;
        rough = mortar ? 0.96 : 0.7 + (1 - grain) * 0.18;
      } else if (kind === 'rock') {
        const strata = Math.sin((v * 9 + fbmTile(u, v, 5, 4, 211) * 2.2) * Math.PI * 2) * 0.5 + 0.5;
        const crag = fbmTile(u, v, 10, 4, 227);
        const crack = Math.abs(fbmTile(u * 1.4, v * 1.4, 16, 3, 239) - 0.5) < 0.048 ? -0.36 : 0;
        h = Math.max(0, strata * 0.48 + crag * 0.52 + crack);
        r = 66 + crag * 44 + strata * 20 + crack * 58;
        g = 70 + crag * 42 + strata * 18 + crack * 58;
        b = 75 + crag * 40 + strata * 18 + crack * 52;
        rough = 0.88 - strata * 0.16;
      } else if (kind === 'wood') {
        const planks = 6;
        const py = (v * planks) % 1;
        const seam = py < 0.055 || py > 0.945 ? 1 : 0;
        const grain = fbmTile(u * 0.4, v * 5, 10, 4, 241);
        h = seam ? 0.08 : 0.66 + grain * 0.34;
        r = seam ? 50 : 118 + grain * 44;
        g = seam ? 34 : 82 + grain * 32;
        b = seam ? 20 : 48 + grain * 18;
        rough = seam ? 0.95 : 0.72 + grain * 0.16;
      } else if (kind === 'roof') {
        const rows = 10;
        const cols = 8;
        const row = Math.floor(v * rows);
        const gx = (u * cols + (row % 2) * 0.5) % 1;
        const gy = (v * rows) % 1;
        const arch = Math.sin(gx * Math.PI);
        const edge = gy < 0.12 ? 0.25 : 1;
        const grain = fbmTile(u, v, 10, 3, 269);
        h = arch * 0.6 * edge + (1 - gy) * 0.4;
        r = 148 + arch * 38 * edge + grain * 20;
        g = 62 + arch * 20 * edge + grain * 12;
        b = 46 + arch * 14 * edge + grain * 10;
        rough = 0.66 + (1 - arch) * 0.22;
      } else if (kind === 'waterNormal') {
        const w1 = fbmTile(u, v, 8, 4, 307);
        const w2 = Math.sin((u * 5 + v * 4 + w1 * 1.6) * Math.PI * 2) * 0.5 + 0.5;
        h = w1 * 0.55 + w2 * 0.45;
        r = 68;
        g = 136;
        b = 186;
        rough = 0.1;
      }

      hField[idx] = h;
      aImg.data[p] = Math.max(0, Math.min(255, Math.round(r)));
      aImg.data[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
      aImg.data[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
      aImg.data[p + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(rough * 255)));
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }

  ag.putImageData(aImg, 0, 0);
  rg.putImageData(rImg, 0, 0);
  const normalCanvas = heightToNormalCanvas(hField, size, kind === 'waterNormal' ? 1.8 : 2.8);

  const set = {
    albCanvas,
    normalCanvas,
    roughCanvas,
    heightField: hField,
    map: makeTexture(albCanvas, true),
    normalMap: makeTexture(normalCanvas, false),
    roughnessMap: makeTexture(roughCanvas, false),
  };
  pbrCache[key] = set;
  return set;
}
