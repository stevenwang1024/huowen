import * as THREE from 'three';
import { THEME } from '../../data/constants.js';
import { ctxState } from '../engine/state.js';

export function buildWeather3D(scene) {
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;
  const themeKey = ctxState.CH.theme || 'grass';
  const th = THEME[themeKey] || THEME.grass;
  const kind = th.weather || 'leaves';

  const count = kind === 'snow' ? 240 : kind === 'embers' ? 180 : kind === 'sand' ? 200 : 110;
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count * 3);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.15) * (cols + 6);
    positions[i * 3 + 1] = Math.random() * 8 + 0.2;
    positions[i * 3 + 2] = (Math.random() - 0.15) * (rows + 6);
    phases[i] = Math.random() * Math.PI * 2;

    if (kind === 'snow') {
      speeds[i * 3] = -0.35 - Math.random() * 0.4;
      speeds[i * 3 + 1] = -0.8 - Math.random() * 0.6;
      speeds[i * 3 + 2] = 0.2 + Math.random() * 0.3;
    } else if (kind === 'embers') {
      speeds[i * 3] = 0.25 + Math.random() * 0.45;
      speeds[i * 3 + 1] = 0.55 + Math.random() * 0.7;
      speeds[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
    } else if (kind === 'sand') {
      speeds[i * 3] = 2.1 + Math.random() * 1.4;
      speeds[i * 3 + 1] = -0.15 + Math.random() * 0.25;
      speeds[i * 3 + 2] = 0.4 + Math.random() * 0.5;
    } else {
      speeds[i * 3] = 0.22 + Math.random() * 0.25;
      speeds[i * 3 + 1] = -0.25 - Math.random() * 0.25;
      speeds[i * 3 + 2] = 0.15 + Math.random() * 0.2;
    }
  }

  // Soft circular sprite texture for particles
  const pCanvas = document.createElement('canvas');
  pCanvas.width = pCanvas.height = 32;
  const g = pCanvas.getContext('2d');
  const gr = g.createRadialGradient(16, 16, 1, 16, 16, 15);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  const spriteTex = new THREE.CanvasTexture(pCanvas);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const colorMap = {
    snow: 0xf0f6ff,
    embers: 0xff8c38,
    sand: 0xe8c98a,
    leaves: 0xe6f2b0,
  };

  const mat = new THREE.PointsMaterial({
    color: colorMap[kind] || 0xffffff,
    map: spriteTex,
    size: kind === 'snow' ? 0.19 : kind === 'embers' ? 0.16 : kind === 'sand' ? 0.22 : 0.14,
    transparent: true,
    opacity: kind === 'sand' ? 0.45 : kind === 'embers' ? 0.85 : 0.72,
    depthWrite: false,
    blending: kind === 'embers' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  const points = new THREE.Points(geo, mat);
  scene.add(points);

  let lastT = 0;
  return {
    points,
    update(t) {
      const dt = Math.min(0.05, Math.max(0.001, t - lastT));
      lastT = t;
      const arr = geo.attributes.position.array;
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const ph = phases[i];
        arr[i3] += (speeds[i3] + Math.sin(t * 1.6 + ph) * 0.22) * dt;
        arr[i3 + 1] += speeds[i3 + 1] * dt;
        arr[i3 + 2] += (speeds[i3 + 2] + Math.cos(t * 1.4 + ph) * 0.18) * dt;

        if (arr[i3] < -3) arr[i3] = cols + 3;
        if (arr[i3] > cols + 3) arr[i3] = -3;
        if (arr[i3 + 2] < -3) arr[i3 + 2] = rows + 3;
        if (arr[i3 + 2] > rows + 3) arr[i3 + 2] = -3;

        if (kind === 'embers') {
          if (arr[i3 + 1] > 7.5) {
            arr[i3 + 1] = 0.1;
            arr[i3] = Math.random() * cols;
            arr[i3 + 2] = Math.random() * rows;
          }
        } else {
          if (arr[i3 + 1] < 0) {
            arr[i3 + 1] = 7.5 + Math.random() * 1.5;
            arr[i3] = Math.random() * (cols + 4) - 2;
            arr[i3 + 2] = Math.random() * (rows + 4) - 2;
          }
        }
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
