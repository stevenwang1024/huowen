import { WORLD_NODES, WORLD_ROADS } from '../../data/worldmap.js';
import { PL } from '../../data/units.js';
import { clamp, esc } from '../engine/state.js';
import { portrait } from '../ui/assets.js';

/* Grand 2K Hand-Painted 2.5D Interactive Valdland Continent World Map
 * - Full-bleed museum-grade hand-painted parchment cartography (assets/img/worldmap_valderan.webp)
 * - Exact percentage-anchored landmark emblems (strictly locked to buildings at ANY zoom 1.0x–2.2x!)
 * - Silky left-drag pan + mouse-wheel zoom clamped strictly so ZERO black edges ever appear
 * - Classical gilded dashed spline roads, drifting soft cloud shadows & ocean shimmer, Serena marching banner pawn!
 */

const IMG_ASPECT = 1344 / 756; // 16:9 native 2K map ratio

export class WorldMap2D {
  constructor(container, { onSelectNode, getNodeState }) {
    this.container = container;
    this.onSelectNode = onSelectNode;
    this.getNodeState = getNodeState;
    this.active = false;
    this.raf = null;
    this.t = 0;

    // Camera state in normalized map coordinates (panX, panY in [-0.5..0.5], zoom in [1.0..2.2])
    this.zoom = 1.08;
    this.targetZoom = 1.08;
    this.panX = 0;
    this.panY = 0;
    this.targetPanX = 0;
    this.targetPanY = 0;

    this.drag = null;
    this.heroPos = { x: 31, y: 74 };
    this.heroStart = { x: 31, y: 74 };
    this.heroTarget = { x: 31, y: 74 };
    this.marchT = 1;
    this.selectedId = WORLD_NODES[0].id;

    this._buildDom();
    this._bindEvents();
  }

  _buildDom() {
    this.container.innerHTML = `
      <div class="wm2-viewport">
        <div class="wm2-stage" id="wm2Stage">
          <img class="wm2-img" src="assets/img/worldmap_valderan.webp" alt="瓦尔德兰大陆" draggable="false" />
          <canvas class="wm2-fx" width="1344" height="756"></canvas>
          <svg class="wm2-roads" viewBox="0 0 100 100" preserveAspectRatio="none"></svg>
          <div class="wm2-pins"></div>
          <div class="wm2-hero" id="wm2Hero">
            <div class="wm2-hero-flag">
              <div class="wm2-hero-dia"><canvas width="88" height="88"></canvas></div>
              <span class="wm2-hero-tag">霜鸦骑团</span>
            </div>
            <div class="wm2-hero-shadow"></div>
          </div>
        </div>
      </div>
    `;
    this.viewport = this.container.querySelector('.wm2-viewport');
    this.stage = this.container.querySelector('.wm2-stage');
    this.fxCanvas = this.container.querySelector('.wm2-fx');
    this.fxCtx = this.fxCanvas.getContext('2d');
    this.roadsSvg = this.container.querySelector('.wm2-roads');
    this.pinsLayer = this.container.querySelector('.wm2-pins');
    this.heroEl = this.container.querySelector('#wm2Hero');

    // Paint Serena's crisp centered face inside her marching pawn medallion using portrait()
    const hcv = this.heroEl.querySelector('canvas');
    const paintHero = () => {
      const serenaTpl = PL[0];
      const img = serenaTpl ? portrait({ ...serenaTpl, team: 'p' }, false, 'normal') : null;
      if (img && img.width && img.height) {
        const g = hcv.getContext('2d');
        g.clearRect(0, 0, 88, 88);
        const crop = Math.min(img.width, img.height) * 0.72;
        const sx = (img.width - crop) * 0.5;
        const sy = Math.max(0, Math.min(img.height - crop, img.height * 0.08));
        g.drawImage(img, sx, sy, crop, crop, 0, 0, 88, 88);
      } else {
        setTimeout(paintHero, 350);
      }
    };
    paintHero();

    this._renderRoads();
    this._renderPins();
    this._layoutBaseStage();
  }

  _getPct(node) {
    if (node.mapPct) return node.mapPct;
    return [50, 50];
  }

  _renderRoads() {
    const byId = Object.fromEntries(WORLD_NODES.map((n) => [n.id, n]));
    const paths = [];
    for (const [aId, bId] of WORLD_ROADS) {
      const a = byId[aId];
      const b = byId[bId];
      if (!a || !b) continue;
      const [ax, ay] = this._getPct(a);
      const [bx, by] = this._getPct(b);
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5;
      // Gentle natural cartographic road curve
      const dx = bx - ax;
      const dy = by - ay;
      const cx = mx - dy * 0.1;
      const cy = my + dx * 0.1;
      const stA = this.getNodeState ? this.getNodeState(a) : { unlocked: true };
      const stB = this.getNodeState ? this.getNodeState(b) : { unlocked: true };
      const isLockedRoad = a.lockedExpansion || b.lockedExpansion || !stA.unlocked || !stB.unlocked;
      paths.push(
        `<path class="wm2-road-glow ${isLockedRoad ? 'locked' : ''}" d="M ${ax} ${ay} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${bx} ${by}" />`,
        `<path class="wm2-road-dash ${isLockedRoad ? 'locked' : ''}" d="M ${ax} ${ay} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${bx} ${by}" />`
      );
    }
    this.roadsSvg.innerHTML = paths.join('');
  }

  _renderPins() {
    this.pinsLayer.innerHTML = WORLD_NODES.map((n) => {
      const [px, py] = this._getPct(n);
      const st = this.getNodeState ? this.getNodeState(n) : { unlocked: true, cleared: false };
      const isSel = n.id === this.selectedId;
      const icon =
        n.type === 'main' ? '♛' : n.type === 'side' ? '✦' : n.type === 'skirmish' ? '⚔' : '⚖';
      return `<button class="wm2-pin ${n.type} ${isSel ? 'sel' : ''} ${st.unlocked ? '' : 'locked'} ${st.cleared ? 'cleared' : ''}"
        data-pin-id="${n.id}" style="left:${px}%;top:${py}%">
        <span class="wm2-pin-pulse"></span>
        <span class="wm2-pin-dia"><i>${icon}</i></span>
        <span class="wm2-pin-lbl">${esc(n.name)}${st.cleared ? ' ✓' : ''}</span>
      </button>`;
    }).join('');
  }

  refreshPins() {
    this._renderRoads();
    this._renderPins();
  }

  _layoutBaseStage() {
    const vw = Math.max(1, this.container.clientWidth || window.innerWidth);
    const vh = Math.max(1, this.container.clientHeight || window.innerHeight);
    // Cover viewport completely with exact 16:9 aspect ratio so zoom=1.0 NEVER reveals black bars!
    let sw = vw;
    let sh = vw / IMG_ASPECT;
    if (sh < vh) {
      sh = vh;
      sw = vh * IMG_ASPECT;
    }
    this.baseW = sw;
    this.baseH = sh;
    this.vw = vw;
    this.vh = vh;
    this.stage.style.width = `${sw}px`;
    this.stage.style.height = `${sh}px`;
    this._clampPan();
  }

  _clampPan() {
    const z = this.targetZoom;
    const maxPx = Math.max(0, (this.baseW * z - this.vw) * 0.5);
    const maxPy = Math.max(0, (this.baseH * z - this.vh) * 0.5);
    this.targetPanX = clamp(this.targetPanX, -maxPx, maxPx);
    this.targetPanY = clamp(this.targetPanY, -maxPy, maxPy);
    const curMaxX = Math.max(0, (this.baseW * this.zoom - this.vw) * 0.5);
    const curMaxY = Math.max(0, (this.baseH * this.zoom - this.vh) * 0.5);
    this.panX = clamp(this.panX, -curMaxX, curMaxX);
    this.panY = clamp(this.panY, -curMaxY, curMaxY);
  }

  _bindEvents() {
    this.pinsLayer.addEventListener('click', (e) => {
      const pin = e.target.closest('[data-pin-id]');
      if (!pin) return;
      if (this.drag && this.drag.moved) return;
      const node = WORLD_NODES.find((n) => n.id === pin.dataset.pinId);
      if (node && this.onSelectNode) this.onSelectNode(node);
    });

    this.container.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.drag = { startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false };
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.drag || !this.active) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      if (!this.drag.moved && Math.hypot(e.clientX - this.drag.startX, e.clientY - this.drag.startY) >= 5) {
        this.drag.moved = true;
      }
      if (this.drag.moved) {
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
        this.targetPanX += dx;
        this.targetPanY += dy;
        this._clampPan();
      }
    });

    window.addEventListener('pointerup', () => {
      if (this.drag && this.drag.moved) {
        const d = this.drag;
        setTimeout(() => {
          if (this.drag === d) this.drag = null;
        }, 0);
      } else {
        this.drag = null;
      }
    });

    this.container.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        const factor = Math.exp(-clamp(e.deltaY, -160, 160) * 0.0016);
        this.targetZoom = clamp(this.targetZoom * factor, 1.0, 2.2);
        this._clampPan();
      },
      { passive: false }
    );

    this.ro = new ResizeObserver(() => this._layoutBaseStage());
    this.ro.observe(this.container);
  }

  placeHeroAt(nodeId, instant = false) {
    const node = WORLD_NODES.find((n) => n.id === nodeId) || WORLD_NODES[0];
    this.selectedId = node.id;
    const [px, py] = this._getPct(node);
    if (instant) {
      this.heroPos = { x: px, y: py };
      this.heroStart = { x: px, y: py };
      this.heroTarget = { x: px, y: py };
      this.marchT = 1;
    } else {
      this.heroStart = { ...this.heroPos };
      this.heroTarget = { x: px, y: py };
      this.marchT = 0;
    }

    // Gently focus camera onto selected landmark while keeping the full continent glorious!
    this._layoutBaseStage();
    this.targetZoom = instant ? 1.06 : Math.max(this.targetZoom, 1.24);
    const nx = (0.5 - px / 100) * this.baseW * this.targetZoom;
    const ny = (0.5 - py / 100) * this.baseH * this.targetZoom;
    this.targetPanX = nx;
    this.targetPanY = ny;
    this._clampPan();
    this._renderPins();
  }

  _drawAtmosphere(t) {
    const g = this.fxCtx;
    const W = 1344;
    const H = 756;
    g.clearRect(0, 0, W, H);

    // Subtle ocean sunlight sparkles along coastal margins
    g.save();
    for (let i = 0; i < 18; i++) {
      const sx = ((i * 197 + 90) % W);
      const sy = i % 2 === 0 ? 640 + ((i * 37) % 90) : 70 + ((i * 41) % 85);
      const a = (Math.sin(t * 2.4 + i * 1.7) * 0.5 + 0.5) * 0.28;
      g.fillStyle = `rgba(255, 248, 220, ${a.toFixed(3)})`;
      g.beginPath();
      g.ellipse(sx, sy, 10 + (i % 4) * 4, 2, 0, 0, Math.PI * 2);
      g.fill();
    }

    // Drifting soft translucent parchment cloud shadows across the continent
    for (let i = 0; i < 6; i++) {
      const speed = 14 + (i % 3) * 7;
      const cx = ((t * speed + i * 260) % (W + 380)) - 190;
      const cy = 110 + i * 105 + Math.sin(t * 0.3 + i) * 14;
      const rx = 120 + (i % 3) * 45;
      const ry = 36 + (i % 2) * 16;
      const grad = g.createRadialGradient(cx, cy, 10, cx, cy, rx);
      grad.addColorStop(0, 'rgba(255, 250, 236, 0.16)');
      grad.addColorStop(0.55, 'rgba(240, 235, 222, 0.08)');
      grad.addColorStop(1, 'rgba(255, 250, 236, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.ellipse(cx, cy, rx, ry, -0.08, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  start() {
    if (this.active) return;
    this.active = true;
    this._layoutBaseStage();
    let prev = performance.now();
    const tick = (now) => {
      if (!this.active) return;
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
      prev = now;
      this.t += dt;

      const damp = 1 - Math.exp(-7.5 * dt);
      this.zoom += (this.targetZoom - this.zoom) * damp;
      this.panX += (this.targetPanX - this.panX) * damp;
      this.panY += (this.targetPanY - this.panY) * damp;
      this._clampPan();

      this.stage.style.transform = `translate3d(${this.panX.toFixed(2)}px, ${this.panY.toFixed(2)}px, 0) scale(${this.zoom.toFixed(4)})`;

      // Smooth Serena pawn march along the map road!
      if (this.marchT < 1) {
        this.marchT = Math.min(1, this.marchT + dt * 1.45);
        const e = this.marchT * this.marchT * (3 - 2 * this.marchT);
        this.heroPos.x = this.heroStart.x + (this.heroTarget.x - this.heroStart.x) * e;
        this.heroPos.y = this.heroStart.y + (this.heroTarget.y - this.heroStart.y) * e;
      }
      const hop = this.marchT < 1 ? Math.abs(Math.sin(this.marchT * Math.PI * 5)) * 6 : Math.sin(this.t * 3.2) * 2;
      this.heroEl.style.left = `${this.heroPos.x}%`;
      this.heroEl.style.top = `${this.heroPos.y}%`;
      this.heroEl.style.setProperty('--hop', `${-hop.toFixed(1)}px`);

      this._drawAtmosphere(this.t);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    this.active = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }
}
