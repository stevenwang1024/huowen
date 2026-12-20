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

export function getPBRSet(kind, size = 128) {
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
        const blade = tileNoise(u, v * 2, 16, 37);
        const fine = fbmTile(u, v, 16, 2, 71);
        h = n1 * 0.55 + blade * 0.3 + fine * 0.15;
        const warm = kind === 'ford' ? 0.18 : 0;
        r = 74 + n1 * 48 + blade * 20 + warm * 40;
        g = 114 + n1 * 56 + blade * 24 - warm * 14;
        b = 52 + n1 * 22 + fine * 14;
        rough = 0.82 - blade * 0.12;
      } else if (kind === 'snow') {
        const drift = fbmTile(u * 0.8, v * 1.4, 4, 4, 19);
        const sparkle = hash2(x, y, 91) > 0.985 ? 1 : 0;
        h = drift * 0.8 + fbmTile(u, v, 12, 2, 53) * 0.2;
        r = 212 + drift * 34 + sparkle * 20;
        g = 222 + drift * 28 + sparkle * 18;
        b = 232 + drift * 22 + sparkle * 12;
        rough = sparkle ? 0.22 : 0.62 + (1 - drift) * 0.2;
      } else if (kind === 'desert') {
        const ripple = Math.sin((v * 8 + fbmTile(u, v, 4, 3, 23) * 1.6) * Math.PI * 2) * 0.5 + 0.5;
        const grain = fbmTile(u, v, 16, 3, 61);
        h = ripple * 0.65 + grain * 0.35;
        r = 196 + ripple * 26 + grain * 18;
        g = 162 + ripple * 22 + grain * 14;
        b = 104 + ripple * 14 + grain * 12;
        rough = 0.86 - grain * 0.1;
      } else if (kind === 'stone' || kind === 'castle') {
        const cols = 4;
        const rows = 4;
        const row = Math.floor(v * rows);
        const offset = (row % 2) * 0.5;
        const gx = (u * cols + offset) % 1;
        const gy = (v * rows) % 1;
        const mortar = gx < 0.06 || gx > 0.94 || gy < 0.06 || gy > 0.94 ? 1 : 0;
        const cellId = Math.floor(u * cols + offset) * 17 + row * 31;
        const shade = (hash2(cellId, row, 101) - 0.5) * 26;
        const grain = fbmTile(u, v, 12, 3, 131);
        h = mortar ? 0.12 : 0.65 + grain * 0.35;
        const base = kind === 'castle' ? 132 : 148;
        r = mortar ? 74 : base + shade + grain * 24;
        g = mortar ? 70 : base - 4 + shade + grain * 22;
        b = mortar ? 66 : base - 12 + shade + grain * 18;
        rough = mortar ? 0.96 : 0.72 + (1 - grain) * 0.16;
      } else if (kind === 'wall') {
        const rows = 6;
        const cols = 3;
        const row = Math.floor(v * rows);
        const off = (row % 2) * 0.5;
        const gx = (u * cols + off) % 1;
        const gy = (v * rows) % 1;
        const mortar = gx < 0.055 || gx > 0.945 || gy < 0.085 || gy > 0.915 ? 1 : 0;
        const bevel = !mortar && (gx < 0.1 || gx > 0.9 || gy < 0.14 || gy > 0.86) ? -0.14 : 0;
        const cid = Math.floor(u * cols + off) * 23 + row * 41;
        const tone = (hash2(cid, row, 151) - 0.5) * 34;
        const warmth = hash2(cid, row, 163) * 18;
        const grain = fbmTile(u, v, 10, 3, 173);
        h = mortar ? 0.06 : 0.76 + bevel + grain * 0.24;
        r = mortar ? 72 : 164 + tone + warmth + grain * 22;
        g = mortar ? 66 : 150 + tone + warmth * 0.65 + grain * 20;
        b = mortar ? 58 : 130 + tone + grain * 16;
        rough = mortar ? 0.96 : 0.72 + (1 - grain) * 0.16;
      } else if (kind === 'rock') {
        const strata = Math.sin((v * 7 + fbmTile(u, v, 4, 3, 211) * 1.9) * Math.PI * 2) * 0.5 + 0.5;
        const crag = fbmTile(u, v, 8, 4, 227);
        const crack = Math.abs(fbmTile(u * 1.3, v * 1.3, 12, 3, 239) - 0.5) < 0.055 ? -0.32 : 0;
        h = Math.max(0, strata * 0.48 + crag * 0.52 + crack);
        r = 68 + crag * 42 + strata * 18 + crack * 55;
        g = 72 + crag * 40 + strata * 17 + crack * 55;
        b = 76 + crag * 38 + strata * 16 + crack * 50;
        rough = 0.9 - strata * 0.14;
      } else if (kind === 'wood') {
        const planks = 6;
        const py = (v * planks) % 1;
        const seam = py < 0.06 || py > 0.94 ? 1 : 0;
        const grain = fbmTile(u * 0.4, v * 4, 8, 3, 241);
        h = seam ? 0.1 : 0.65 + grain * 0.35;
        r = seam ? 54 : 118 + grain * 42;
        g = seam ? 36 : 82 + grain * 30;
        b = seam ? 22 : 48 + grain * 18;
        rough = seam ? 0.95 : 0.74 + grain * 0.14;
      } else if (kind === 'roof') {
        const rows = 8;
        const cols = 6;
        const row = Math.floor(v * rows);
        const gx = (u * cols + (row % 2) * 0.5) % 1;
        const gy = (v * rows) % 1;
        const arch = Math.sin(gx * Math.PI);
        const edge = gy < 0.12 ? 0.25 : 1;
        const grain = fbmTile(u, v, 8, 2, 269);
        h = arch * 0.6 * edge + (1 - gy) * 0.4;
        r = 148 + arch * 36 * edge + grain * 20;
        g = 62 + arch * 18 * edge + grain * 12;
        b = 46 + arch * 12 * edge + grain * 10;
        rough = 0.68 + (1 - arch) * 0.2;
      } else if (kind === 'waterNormal') {
        const w1 = fbmTile(u, v, 6, 4, 307);
        const w2 = Math.sin((u * 4 + v * 3 + w1 * 1.4) * Math.PI * 2) * 0.5 + 0.5;
        h = w1 * 0.55 + w2 * 0.45;
        r = 70;
        g = 138;
        b = 186;
        rough = 0.14;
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
