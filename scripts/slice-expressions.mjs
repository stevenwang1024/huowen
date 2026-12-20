#!/usr/bin/env node
/**
 * Multi-Expression 3x2 Portrait Slicer & Edge Flood-Fill Alpha Matting Tool
 * For 《残冬之剑》 (Sword of Lingering Winter)
 *
 * Splits a 3x2 expression grid (Row 0: normal, angry, sad; Row 1: happy, surprised, hurt)
 * into 6 transparent-background .webp portraits using:
 *   1. Automatic gutter & divider-line detection and trimming
 *   2. Border-connected flood-fill background removal (preserves white/silver hair & ivory armor)
 *   3. Soft alpha matting + background color decontamination (zero pale fringe on dark VN backgrounds)
 *   4. Aspect-preserving bottom-aligned framing into 512x640 transparent WebP
 *
 * Usage:
 *   node scripts/slice-expressions.mjs --id serena --input /path/to/sheet.jpg
 *   node scripts/slice-expressions.mjs --pair serena=/path/a.jpg --pair isolde=/path/b.jpg
 *   node scripts/slice-expressions.mjs --batch manifest.json
 *
 * Options:
 *   --out <dir>      Output directory (default: public/assets/img/portraits)
 *   --width <px>     Output width (default: 512)
 *   --height <px>    Output height (default: 640)
 *   --tol <n>        Flood-fill color tolerance (default: 26)
 *   --feather <n>    Soft edge matting threshold (default: 54)
 *   --contact <path> Optional path to save a dark-background QA contact sheet PNG
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const EXPRS = ['normal', 'angry', 'sad', 'happy', 'surprised', 'hurt'];

function parseArgs(argv) {
  const args = {
    pairs: [],
    batch: null,
    out: path.resolve(process.cwd(), 'public/assets/img/portraits'),
    width: 512,
    height: 640,
    tol: 26,
    feather: 54,
    contact: null,
  };
  let singleId = null;
  let singleInput = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--id') singleId = argv[++i];
    else if (a === '--input' || a === '-i') singleInput = argv[++i];
    else if (a === '--pair') {
      const val = argv[++i] || '';
      const eq = val.indexOf('=');
      if (eq > 0) args.pairs.push({ id: val.slice(0, eq), input: val.slice(eq + 1) });
    } else if (a === '--batch') args.batch = argv[++i];
    else if (a === '--out' || a === '-o') args.out = path.resolve(argv[++i]);
    else if (a === '--width') args.width = Number(argv[++i]);
    else if (a === '--height') args.height = Number(argv[++i]);
    else if (a === '--tol') args.tol = Number(argv[++i]);
    else if (a === '--feather') args.feather = Number(argv[++i]);
    else if (a === '--contact') args.contact = path.resolve(argv[++i]);
  }
  if (singleId && singleInput) {
    args.pairs.push({ id: singleId, input: singleInput });
  }
  if (args.batch) {
    const data = JSON.parse(fs.readFileSync(args.batch, 'utf8'));
    const list = Array.isArray(data) ? data : Object.entries(data).map(([id, input]) => ({ id, input }));
    for (const item of list) {
      if (item.id && item.input) args.pairs.push(item);
    }
  }
  return args;
}

function probeImage(filePath) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', filePath],
    { encoding: 'utf8' }
  ).trim();
  const [w, h] = out.split(',').map(Number);
  if (!w || !h) throw new Error(`Failed to probe dimensions for ${filePath}`);
  return { w, h };
}

function decodeRgb(filePath) {
  const { w, h } = probeImage(filePath);
  const buf = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', filePath, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { maxBuffer: Math.max(64 * 1024 * 1024, w * h * 4) }
  );
  return { w, h, data: buf };
}

function encodeWebp(rgba, w, h, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-v',
      'error',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      `${w}x${h}`,
      '-i',
      '-',
      '-c:v',
      'libwebp',
      '-quality',
      '90',
      '-alpha_quality',
      '100',
      '-compression_level',
      '5',
      outPath,
    ],
    { input: rgba, maxBuffer: 16 * 1024 * 1024 }
  );
}

function encodePng(rgba, w, h, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-v',
      'error',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      `${w}x${h}`,
      '-i',
      '-',
      '-c:v',
      'png',
      outPath,
    ],
    { input: rgba, maxBuffer: 32 * 1024 * 1024 }
  );
}

function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/* Estimate pure interior background color from safe top-left & top-right corner patches */
function sampleCellBackground(rgb, W, x0, y0, cw, ch) {
  const rs = [];
  const gs = [];
  const bs = [];
  const inset = Math.min(28, Math.floor(cw * 0.08));
  const patch = 14;
  const regions = [
    [x0 + inset, y0 + inset],
    [x0 + cw - inset - patch, y0 + inset],
  ];
  for (const [rx, ry] of regions) {
    for (let dy = 0; dy < patch; dy++) {
      for (let dx = 0; dx < patch; dx++) {
        const idx = ((ry + dy) * W + (rx + dx)) * 3;
        rs.push(rgb[idx]);
        gs.push(rgb[idx + 1]);
        bs.push(rgb[idx + 2]);
      }
    }
  }
  return [median(rs), median(gs), median(bs)];
}

/* Detect and trim uniform gutter margins / grid divider lines around a cell */
function trimCellBorders(rgb, W, x0, y0, cw, ch, bg, row, col) {
  const maxTrim = 24;

  const rowDiffFromBg = (y) => {
    let diffCnt = 0;
    let uniformCnt = 0;
    const baseIdx = (y * W + x0 + Math.floor(cw * 0.5)) * 3;
    const br = rgb[baseIdx];
    const bgc = rgb[baseIdx + 1];
    const bb = rgb[baseIdx + 2];
    const start = x0 + 20;
    const end = x0 + cw - 20;
    const total = Math.max(1, end - start);
    for (let x = start; x < end; x++) {
      const idx = (y * W + x) * 3;
      const r = rgb[idx];
      const g = rgb[idx + 1];
      const b = rgb[idx + 2];
      if (colorDist(r, g, b, bg[0], bg[1], bg[2]) > 14) diffCnt++;
      if (colorDist(r, g, b, br, bgc, bb) < 16) uniformCnt++;
    }
    return { diffFrac: diffCnt / total, uniformFrac: uniformCnt / total };
  };

  const colDiffFromBg = (x) => {
    let diffCnt = 0;
    let uniformCnt = 0;
    const baseIdx = ((y0 + 30) * W + x) * 3;
    const br = rgb[baseIdx];
    const bgc = rgb[baseIdx + 1];
    const bb = rgb[baseIdx + 2];
    const start = y0 + 20;
    const end = y0 + ch - 20;
    const total = Math.max(1, end - start);
    for (let y = start; y < end; y++) {
      const idx = (y * W + x) * 3;
      const r = rgb[idx];
      const g = rgb[idx + 1];
      const b = rgb[idx + 2];
      if (colorDist(r, g, b, bg[0], bg[1], bg[2]) > 14) diffCnt++;
      if (colorDist(r, g, b, br, bgc, bb) < 16) uniformCnt++;
    }
    return { diffFrac: diffCnt / total, uniformFrac: uniformCnt / total };
  };

  let top = 0;
  for (let i = 0; i < maxTrim; i++) {
    const s = rowDiffFromBg(y0 + i);
    if (s.diffFrac > 0.6 && s.uniformFrac > 0.7) top = i + 1;
    else break;
  }

  let bottom = 0;
  for (let i = 0; i < maxTrim; i++) {
    const s = rowDiffFromBg(y0 + ch - 1 - i);
    if (s.diffFrac > 0.78 && s.uniformFrac > 0.85) bottom = i + 1;
    else break;
  }

  let left = 0;
  for (let i = 0; i < maxTrim; i++) {
    const s = colDiffFromBg(x0 + i);
    if (s.diffFrac > 0.6 && s.uniformFrac > 0.7) left = i + 1;
    else break;
  }

  let right = 0;
  for (let i = 0; i < maxTrim; i++) {
    const s = colDiffFromBg(x0 + cw - 1 - i);
    if (s.diffFrac > 0.6 && s.uniformFrac > 0.7) right = i + 1;
    else break;
  }

  // Always shave interior grid divider borders cleanly (4px safety against JPEG divider bleed)
  top = Math.max(top > 0 ? top + 2 : 0, row > 0 ? 5 : 2);
  bottom = Math.max(bottom > 0 ? bottom + 1 : 0, row === 0 ? 5 : 2);
  left = Math.max(left > 0 ? left + 2 : 0, col > 0 ? 5 : 2);
  right = Math.max(right > 0 ? right + 2 : 0, col < 2 ? 5 : 2);

  return {
    x: x0 + left,
    y: y0 + top,
    w: cw - left - right,
    h: ch - top - bottom,
  };
}

/* Extract trimmed cell and apply border-connected flood-fill + soft alpha matting + color de-fringing */
function matteCell(rgb, W, crop, bg, tol, feather) {
  const { x: cx, y: cy, w, h } = crop;
  const n = w * h;
  const rgba = new Uint8Array(n * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((cy + y) * W + (cx + x)) * 3;
      const di = (y * w + x) * 4;
      rgba[di] = rgb[si];
      rgba[di + 1] = rgb[si + 1];
      rgba[di + 2] = rgb[si + 2];
      rgba[di + 3] = 255;
    }
  }

  const [bgR, bgG, bgB] = bg;
  const bgMask = new Uint8Array(n); // 1 = definite exterior background
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const trySeed = (x, y) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    const p = idx * 4;
    const d = colorDist(rgba[p], rgba[p + 1], rgba[p + 2], bgR, bgG, bgB);
    if (d <= tol + 4) {
      visited[idx] = 1;
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // Seed along top edge and left/right edges (pure exterior border connectivity)
  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
    trySeed(x, 1);
  }
  for (let y = 0; y < h; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  const dx4 = [1, -1, 0, 0];
  const dy4 = [0, 0, 1, -1];
  const stepTol = 20;

  // 4-connected BFS flood fill: stops cleanly at character ink outlines, never touches interior silver/white hair
  while (head < tail) {
    const cur = queue[head++];
    const x = cur % w;
    const y = (cur - x) / w;
    const cp = cur * 4;
    const cr = rgba[cp];
    const cg = rgba[cp + 1];
    const cb = rgba[cp + 2];

    for (let d = 0; d < 4; d++) {
      const nx = x + dx4[d];
      const ny = y + dy4[d];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (visited[nIdx]) continue;
      const np = nIdx * 4;
      const nr = rgba[np];
      const ng = rgba[np + 1];
      const nb = rgba[np + 2];
      const distBg = colorDist(nr, ng, nb, bgR, bgG, bgB);
      const distStep = colorDist(nr, ng, nb, cr, cg, cb);
      if (distBg <= tol && distStep <= stepTol) {
        visited[nIdx] = 1;
        bgMask[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  // Detect small enclosed exterior-bg pockets trapped between dark hair strands and cloak (e.g. Isolde)
  // Strictly requires exact background color match AND dark surrounding boundary (mean lum < 120),
  // so bright hair/veils/silver armor (Serena, Cecilia, Fiona, Freya, Baldwin) are 100% protected!
  const pocketVisited = new Uint8Array(n);
  const pocketQueue = new Int32Array(n);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const startIdx = y * w + x;
      if (bgMask[startIdx] || pocketVisited[startIdx]) continue;
      const sp = startIdx * 4;
      if (colorDist(rgba[sp], rgba[sp + 1], rgba[sp + 2], bgR, bgG, bgB) > 26) continue;

      let pHead = 0;
      let pTail = 0;
      pocketVisited[startIdx] = 1;
      pocketQueue[pTail++] = startIdx;
      const comp = [];
      let borderLumSum = 0;
      let borderCnt = 0;
      let touchesBottom = false;

      while (pHead < pTail) {
        const cur = pocketQueue[pHead++];
        comp.push(cur);
        const cx2 = cur % w;
        const cy2 = (cur - cx2) / w;
        if (cy2 >= h - 2) touchesBottom = true;

        for (let d = 0; d < 4; d++) {
          const nx = cx2 + dx4[d];
          const ny = cy2 + dy4[d];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nIdx = ny * w + nx;
          if (bgMask[nIdx] || pocketVisited[nIdx]) continue;
          const np = nIdx * 4;
          const distBg = colorDist(rgba[np], rgba[np + 1], rgba[np + 2], bgR, bgG, bgB);
          if (distBg <= 24) {
            pocketVisited[nIdx] = 1;
            pocketQueue[pTail++] = nIdx;
          } else {
            // Sample 2px outward past the 1px JPEG anti-aliased fringe to measure the true enclosing color
            const nx2 = Math.max(0, Math.min(w - 1, cx2 + dx4[d] * 3));
            const ny2 = Math.max(0, Math.min(h - 1, cy2 + dy4[d] * 3));
            const np2 = (ny2 * w + nx2) * 4;
            borderLumSum += rgba[np2] * 0.299 + rgba[np2 + 1] * 0.587 + rgba[np2 + 2] * 0.114;
            borderCnt++;
          }
        }
      }

      const meanBorderLum = borderCnt ? borderLumSum / borderCnt : 255;
      if (comp.length >= 6 && comp.length < n * 0.04 && meanBorderLum < 128 && (!touchesBottom || meanBorderLum < 115)) {
        for (const idx of comp) bgMask[idx] = 1;
      }
    }
  }

  // Zero out definite background
  for (let i = 0; i < n; i++) {
    if (bgMask[i]) {
      rgba[i * 4 + 3] = 0;
    }
  }

  // Pass 1: Distance-based soft alpha matting + background color decontamination on 2px exterior boundary
  const distFromBg = new Uint8Array(n);
  distFromBg.fill(255);
  for (let i = 0; i < n; i++) if (bgMask[i]) distFromBg[i] = 0;

  for (let ring = 1; ring <= 2; ring++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (distFromBg[idx] !== 255) continue;
        let touchesPrev = false;
        for (let dy = -1; dy <= 1 && !touchesPrev; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            if (distFromBg[ny * w + nx] === ring - 1) {
              touchesPrev = true;
              break;
            }
          }
        }
        if (touchesPrev) distFromBg[idx] = ring;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const ring = distFromBg[i];
    if (ring === 0 || ring > 2) continue;
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const d = colorDist(r, g, b, bgR, bgG, bgB);

    if (ring === 1) {
      if (d <= tol * 0.72) {
        rgba[p + 3] = 0;
      } else if (d < feather) {
        const a = Math.max(0, Math.min(1, (d - tol * 0.72) / (feather - tol * 0.72)));
        // Smoothstep curve for crisp yet anti-aliased edge
        const sa = a * a * (3 - 2 * a);
        rgba[p + 3] = Math.round(sa * 255);
        // Color decontamination: remove pale gray background spill from semi-transparent edge pixels
        if (sa > 0.05 && sa < 0.98) {
          const denom = Math.max(sa, 0.35);
          rgba[p] = Math.max(0, Math.min(255, Math.round((r - (1 - sa) * bgR) / denom)));
          rgba[p + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - sa) * bgG) / denom)));
          rgba[p + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - sa) * bgB) / denom)));
        }
      }
    } else if (ring === 2 && d < tol * 1.15) {
      // Gentle secondary fringe softening for JPEG anti-aliasing halos
      const a = Math.max(0.45, Math.min(1, (d - tol * 0.5) / (tol * 0.65)));
      rgba[p + 3] = Math.round(a * 255);
      if (a < 0.96) {
        rgba[p] = Math.max(0, Math.min(255, Math.round((r - (1 - a) * bgR) / Math.max(a, 0.5))));
        rgba[p + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - a) * bgG) / Math.max(a, 0.5))));
        rgba[p + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - a) * bgB) / Math.max(a, 0.5))));
      }
    }
  }

  return { rgba, w, h };
}

/* High-quality bilinear resample with premultiplied alpha into bottom-aligned target canvas.
 * Uses a shared uniform bounding box across all 6 expressions of a character so head/eye positions
 * never jump or rescale when switching expressions in VN!
 */
function computeBBox(src) {
  const { rgba, w: sw, h: sh } = src;
  let minX = sw;
  let maxX = 0;
  let minY = sh;
  let maxY = 0;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (rgba[(y * sw + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, maxX, minY, maxY };
}

function framePortrait(src, outW, outH, sharedBox) {
  const { rgba, w: sw, h: sh } = src;
  const { minX, maxX, minY, maxY } = sharedBox;
  if (minX >= maxX || minY >= maxY) {
    return new Uint8Array(outW * outH * 4);
  }

  const fgW = maxX - minX + 1;
  const fgH = maxY - minY + 1;

  // Preserve exact 1:1 aspect ratio: fit width to ~98% of outW and height to <= 92% of outH, bottom-aligned
  const scale = Math.min((outW * 0.98) / fgW, (outH * 0.92) / fgH);
  const drawW = fgW * scale;
  const drawH = fgH * scale;
  const offX = (outW - drawW) / 2;
  const offY = outH - drawH; // Flush with bottom edge so VN bust never floats

  const dst = new Uint8Array(outW * outH * 4);

  for (let dy = 0; dy < outH; dy++) {
    const syF = (dy - offY) / scale + minY;
    if (syF < 0 || syF >= sh - 1) continue;
    const y0 = Math.floor(syF);
    const y1 = Math.min(sh - 1, y0 + 1);
    const fy = syF - y0;

    for (let dx = 0; dx < outW; dx++) {
      const sxF = (dx - offX) / scale + minX;
      if (sxF < 0 || sxF >= sw - 1) continue;
      const x0 = Math.floor(sxF);
      const x1 = Math.min(sw - 1, x0 + 1);
      const fx = sxF - x0;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const a00 = rgba[i00 + 3] / 255;
      const a10 = rgba[i10 + 3] / 255;
      const a01 = rgba[i01 + 3] / 255;
      const a11 = rgba[i11 + 3] / 255;

      const a = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
      if (a <= 0.002) continue;

      const pr =
        rgba[i00] * a00 * w00 + rgba[i10] * a10 * w10 + rgba[i01] * a01 * w01 + rgba[i11] * a11 * w11;
      const pg =
        rgba[i00 + 1] * a00 * w00 +
        rgba[i10 + 1] * a10 * w10 +
        rgba[i01 + 1] * a01 * w01 +
        rgba[i11 + 1] * a11 * w11;
      const pb =
        rgba[i00 + 2] * a00 * w00 +
        rgba[i10 + 2] * a10 * w10 +
        rgba[i01 + 2] * a01 * w01 +
        rgba[i11 + 2] * a11 * w11;

      const di = (dy * outW + dx) * 4;
      dst[di] = Math.max(0, Math.min(255, Math.round(pr / a)));
      dst[di + 1] = Math.max(0, Math.min(255, Math.round(pg / a)));
      dst[di + 2] = Math.max(0, Math.min(255, Math.round(pb / a)));
      dst[di + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
    }
  }

  return dst;
}

function processSheet({ id, input }, opts) {
  if (!fs.existsSync(input)) {
    throw new Error(`Input sheet not found: ${input}`);
  }
  const { w: W, h: H, data: rgb } = decodeRgb(input);
  const cellW = Math.floor(W / 3);
  const cellH = Math.floor(H / 2);

  // Pass 1: trim + matte all 6 cells, compute union bounding box for consistent framing across expressions
  const rawCells = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const expr = EXPRS[row * 3 + col];
      const x0 = col * cellW;
      const y0 = row * cellH;
      const bg = sampleCellBackground(rgb, W, x0, y0, cellW, cellH);
      const crop = trimCellBorders(rgb, W, x0, y0, cellW, cellH, bg, row, col);
      const matted = matteCell(rgb, W, crop, bg, opts.tol, opts.feather);
      const bbox = computeBBox(matted);
      rawCells.push({ expr, matted, bbox });
    }
  }

  const sharedBox = {
    minX: Math.min(...rawCells.map((c) => c.bbox.minX)),
    maxX: Math.max(...rawCells.map((c) => c.bbox.maxX)),
    minY: Math.min(...rawCells.map((c) => c.bbox.minY)),
    maxY: Math.max(...rawCells.map((c) => c.bbox.maxY)),
  };

  // Pass 2: frame & encode uniformly
  const outputs = [];
  for (const cell of rawCells) {
    const framed = framePortrait(cell.matted, opts.width, opts.height, sharedBox);
    const outFile = path.join(opts.out, `${id}_${cell.expr}.webp`);
    encodeWebp(framed, opts.width, opts.height, outFile);

    let transparent = 0;
    for (let i = 3; i < framed.length; i += 4) if (framed[i] < 10) transparent++;
    const pct = ((transparent / (opts.width * opts.height)) * 100).toFixed(1);
    outputs.push({ id, expr: cell.expr, outFile, pct, framed });
  }
  console.log(
    `[OK] ${id.padEnd(10)} -> 6 portraits (${outputs.map((o) => `${o.expr}:${o.pct}%bg`).join(', ')})`
  );
  return outputs;
}

/* Optional QA contact sheet: composites first 2 expressions of each character onto dark navy-slate background */
function writeContactSheet(allResults, outPath, thumbW = 160, thumbH = 200) {
  const samples = allResults.flatMap((group) => [group[0], group[1]]); // normal + angry per character
  const cols = 6;
  const rows = Math.ceil(samples.length / cols);
  const W = cols * thumbW;
  const H = rows * thumbH;
  const buf = new Uint8Array(W * H * 4);
  // Dark slate checkerboard background so halos or holes pop immediately
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const chk = ((x >> 4) + (y >> 4)) & 1;
      const p = (y * W + x) * 4;
      buf[p] = chk ? 26 : 18;
      buf[p + 1] = chk ? 32 : 23;
      buf[p + 2] = chk ? 44 : 33;
      buf[p + 3] = 255;
    }
  }

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const gx = (i % cols) * thumbW;
    const gy = Math.floor(i / cols) * thumbH;
    const srcW = 512;
    const srcH = 640;
    for (let y = 0; y < thumbH; y++) {
      const sy = Math.min(srcH - 1, Math.floor((y * srcH) / thumbH));
      for (let x = 0; x < thumbW; x++) {
        const sx = Math.min(srcW - 1, Math.floor((x * srcW) / thumbW));
        const sp = (sy * srcW + sx) * 4;
        const a = s.framed[sp + 3] / 255;
        if (a <= 0) continue;
        const dp = ((gy + y) * W + (gx + x)) * 4;
        buf[dp] = Math.round(s.framed[sp] * a + buf[dp] * (1 - a));
        buf[dp + 1] = Math.round(s.framed[sp + 1] * a + buf[dp + 1] * (1 - a));
        buf[dp + 2] = Math.round(s.framed[sp + 2] * a + buf[dp + 2] * (1 - a));
      }
    }
  }
  encodePng(buf, W, H, outPath);
  console.log(`[QA] Contact sheet saved to ${outPath}`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.pairs.length) {
    console.error(
      'Usage: node scripts/slice-expressions.mjs --id <unitId> --input <sheet.jpg> [--out dir] [--width 512 --height 640]'
    );
    process.exit(1);
  }
  const all = [];
  for (const pair of args.pairs) {
    all.push(processSheet(pair, args));
  }
  if (args.contact) {
    writeContactSheet(all, args.contact);
  }
  console.log(`Done! Generated ${all.length * 6} transparent .webp portraits in ${args.out}`);
}

main();
