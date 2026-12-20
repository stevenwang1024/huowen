import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { WORLD_NODES, WORLD_ROADS } from '../../data/worldmap.js';
import { setupProceduralEnvironment } from './env3d.js';
import { getPBRSet } from './pbrTextures.js';
import {
  buildRealisticHumanoid3D,
  resolveActorDescriptor,
  updateProceduralRigPose,
  updateGlbBonePose,
  tryUpgradeRigWithGlb,
} from './character3d.js';

/* WorldMap3D — Interactive 3D Valdland Continent Diorama
 * Sculpted biomes, miniature 3D landmarks (White-Obsidian Capital, Snow Peaks, Elm Forest,
 * Desert Oasis, Scorched Winter-Song Ruins), glowing parchment roads, 4 node beacon types,
 * and Serena's 3D marching lord piece + Frost-Crow banner.
 */

function continentHeight(x, z) {
  // Organic landmass mask (elliptical continent + peninsulas)
  const nx = x / 8.2;
  const nz = z / 6.7;
  const r2 = nx * nx + nz * nz;
  const coastWarp =
    0.16 * Math.sin(x * 0.55 + z * 0.35) +
    0.11 * Math.cos(z * 0.72 - x * 0.42) +
    0.07 * Math.sin((x + z) * 1.1);
  const landMask = Math.max(0, 1.12 - r2 + coastWarp);
  if (landMask <= 0.02) return -0.55;

  let h = Math.min(0.55, landMask * 0.65);

  // Northern Frostspine Snow Mountain Range (z < -2.6)
  if (z < -2.0) {
    const north = Math.max(0, (-2.0 - z) / 4.2);
    const peaks =
      Math.abs(Math.sin(x * 0.95 + 0.4) * Math.cos(z * 0.85)) * 1.55 +
      Math.max(0, Math.cos((x - 1.4) * 0.55)) * 0.65;
    h += north * peaks * Math.min(1, landMask * 1.6);
  }

  // Central Tidalbreak Great River channel carving gently through z ~ 1.4 + sin(x * 0.35)
  const riverZ = 1.6 + Math.sin(x * 0.38) * 1.15;
  const distRiver = Math.abs(z - riverZ);
  if (distRiver < 0.75 && x > -6.5 && x < 5.5) {
    const carve = Math.cos((distRiver / 0.75) * Math.PI * 0.5);
    h -= carve * 0.42;
  }

  // Southeastern Desert Dunes (x > 2.0, z > 0.8)
  if (x > 1.8 && z > 0.5) {
    const dune = Math.sin(x * 1.5 + z * 0.9) * 0.14;
    h += dune * Math.min(1, landMask);
  }

  // Gentle central highland plateau around White-Obsidian Capital (0.3, -0.5)
  const capD = Math.hypot(x - 0.3, z + 0.5);
  if (capD < 2.2) {
    h = Math.max(h, 0.52 + (1 - capD / 2.2) * 0.32);
  }

  return h;
}

function makeLabelSprite(title, sub, badgeColor = '#e6c784') {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 96;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 320, 96);

  // Elegant dark translucent parchment plaque
  g.fillStyle = 'rgba(14, 18, 28, 0.84)';
  g.strokeStyle = badgeColor;
  g.lineWidth = 3;
  const rx = 14;
  const x = 10;
  const y = 10;
  const w = 300;
  const h = 76;
  g.beginPath();
  g.moveTo(x + rx, y);
  g.arcTo(x + w, y, x + w, y + h, rx);
  g.arcTo(x + w, y + h, x, y + h, rx);
  g.arcTo(x, y + h, x, y, rx);
  g.arcTo(x, y, x + w, y, rx);
  g.closePath();
  g.fill();
  g.stroke();

  g.fillStyle = '#fff5dc';
  g.font = '900 28px "Noto Serif SC", serif';
  g.textAlign = 'center';
  g.fillText(title, 160, 46);

  g.fillStyle = badgeColor;
  g.font = '700 18px "Noto Sans SC", sans-serif';
  g.fillText(sub, 160, 72);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  spr.scale.set(1.88, 0.56, 1);
  spr.renderOrder = 20;
  return spr;
}

export class WorldMap3D {
  constructor(container, { onSelectNode, getNodeState }) {
    this.container = container;
    this.onSelectNode = onSelectNode;
    this.getNodeState = getNodeState;
    this.active = false;
    this.raf = null;
    this.clock = new THREE.Clock();
    this.t = 0;

    // Camera orbit controls
    this.yaw = 0.08;
    this.targetYaw = 0.08;
    this.pitch = 0.72;
    this.targetPitch = 0.72;
    this.dist = 17.5;
    this.targetDist = 17.5;
    this.focus = new THREE.Vector3(-0.6, 0.3, 0.6);
    this.targetFocus = new THREE.Vector3(-0.6, 0.3, 0.6);
    this.drag = null;

    this.nodeMeshes = new Map();
    this.pickTargets = [];
    this.ray = new THREE.Raycaster();
    this.selectedId = 'node_ch0';
    this.heroPos = new THREE.Vector3(-4.6, 0.5, 4.4);
    this.marchPath = null;
    this.marchT = 0;
    this.marchOnArrive = null;

    this._init();
  }

  _init() {
    const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = 1.14;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.domElement.style.width = '100%';
    R.domElement.style.height = '100%';
    R.domElement.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(R.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x9ab8ce, 0.014);
    const cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.2, 200);

    this.envHandle = setupProceduralEnvironment(R, scene, 'world', {
      envIntensity: 0.95,
      skyRadius: 95,
    });

    const hemi = new THREE.HemisphereLight(0xeef6ff, 0x4c5d42, 1.05);
    const sun = new THREE.DirectionalLight(0xfff0d4, 2.55);
    sun.position.set(14, 22, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 2, far: 55 });
    const rim = new THREE.DirectionalLight(0x9ec8ff, 0.72);
    rim.position.set(-14, 9, -12);
    scene.add(hemi, sun, rim);

    const composer = new EffectComposer(R);
    composer.addPass(new RenderPass(scene, cam));
    const bloom = new UnrealBloomPass(new THREE.Vector2(960, 600), 0.25, 0.5, 0.84);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    this.R = R;
    this.scene = scene;
    this.cam = cam;
    this.composer = composer;
    this.bloom = bloom;

    this._buildContinent();
    this._buildOceanAndClouds();
    this._buildLandmarks();
    this._buildRoadsAndNodes();
    this._buildHeroPiece();
    this._bindPointer();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.container);
    this.resize();
  }

  _buildContinent() {
    const segX = 128;
    const segZ = 104;
    const geo = new THREE.PlaneGeometry(22, 18, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);

    const cSnow = new THREE.Color('#e8eff7');
    const cRock = new THREE.Color('#6b727a');
    const cScorch = new THREE.Color('#4a4344');
    const cGrass = new THREE.Color('#5a8646');
    const cForest = new THREE.Color('#346032');
    const cSand = new THREE.Color('#d4b172');
    const cShore = new THREE.Color('#c8b78b');
    const cRiver = new THREE.Color('#3a7396');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = continentHeight(x, z);
      pos.setY(i, h);

      // Biome vertex coloring
      if (h < -0.05) {
        tmp.copy(cRiver);
      } else if (h < 0.08) {
        tmp.copy(cShore);
      } else if (z < -2.3 && h > 0.72) {
        tmp.copy(cRock).lerp(cSnow, Math.min(1, (h - 0.72) / 0.65));
      } else if (x < -3.2 && z < -1.2) {
        // Scorched Winter-Song Ruins region
        tmp.copy(cScorch).lerp(cSnow, Math.max(0, (-2.8 - z) * 0.2));
      } else if (x > 2.1 && z > 0.8) {
        // Sunken Sand Desert
        tmp.copy(cSand);
      } else if (x < -1.0 && z > 2.6) {
        // White-Elm Deep Forest
        tmp.copy(cForest).lerp(cGrass, 0.35);
      } else {
        tmp.copy(cGrass).lerp(cRock, Math.max(0, (h - 0.7) * 0.6));
      }

      // Subtle parchment contour variation
      const v = 0.94 + Math.sin(x * 2.2) * Math.cos(z * 2.1) * 0.06;
      cols[i * 3] = tmp.r * v;
      cols[i * 3 + 1] = tmp.g * v;
      cols[i * 3 + 2] = tmp.b * v;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();

    const landMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.04,
      flatShading: false,
    });
    const land = new THREE.Mesh(geo, landMat);
    land.receiveShadow = true;
    land.castShadow = true;
    this.scene.add(land);
  }

  _buildOceanAndClouds() {
    const waterPbr = getPBRSet('waterNormal', 256);
    this.oceanNorm = waterPbr.normalMap.clone();
    this.oceanNorm.repeat.set(16, 16);
    this.oceanNorm.needsUpdate = true;

    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      new THREE.MeshStandardMaterial({
        color: 0x1e5782,
        normalMap: this.oceanNorm,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.12,
        metalness: 0.58,
        envMapIntensity: 1.45,
      })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.04;
    ocean.receiveShadow = true;
    this.scene.add(ocean);

    // Drifting subtle translucent clouds along outer borders (never occluding map nodes)
    this.clouds = [];
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf7fbff,
      roughness: 0.95,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    for (let i = 0; i < 6; i++) {
      const cl = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.42 + (p % 2) * 0.22, 10, 8), cloudMat);
        puff.scale.set(1.6, 0.36, 1.0);
        puff.position.set((p - 1) * 0.48, (p % 2) * 0.08, (p % 2) * 0.14);
        cl.add(puff);
      }
      const edgeZ = i % 2 === 0 ? -7.2 - (i % 3) * 0.6 : 6.8 + (i % 3) * 0.5;
      cl.position.set(-11 + i * 4.4, 3.8 + (i % 2) * 0.5, edgeZ);
      this.scene.add(cl);
      this.clouds.push({ mesh: cl, speed: 0.14 + (i % 3) * 0.04 });
    }
  }

  _buildLandmarks() {
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.45, metalness: 0.12 });
    const roofBlue = new THREE.MeshStandardMaterial({ color: 0x2a4f8a, roughness: 0.48, metalness: 0.25 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6be58, roughness: 0.25, metalness: 0.88 });
    const leafA = new THREE.MeshStandardMaterial({ color: 0x27572a, roughness: 0.85, flatShading: true });
    const leafB = new THREE.MeshStandardMaterial({ color: 0x457c38, roughness: 0.82, flatShading: true });
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x563922, roughness: 0.9 });
    const ruinMat = new THREE.MeshStandardMaterial({ color: 0x4b484c, roughness: 0.9 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf0f6fc, roughness: 0.7 });

    // 1. White-Obsidian Royal Capital Citadel at (0.3, -0.5)
    const cap = new THREE.Group();
    const cy = Math.max(0.3, continentHeight(0.3, -0.5));
    cap.position.set(0.3, cy, -0.5);
    const keep = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.75, 0.85), marbleMat);
    keep.position.y = 0.37;
    keep.castShadow = true;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 6), roofBlue);
    spire.position.y = 1.18;
    spire.castShadow = true;
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), goldMat);
    finial.position.y = 1.72;
    cap.add(keep, spire, finial);
    for (const [tx, tz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) {
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.72, 8), marbleMat);
      tw.position.set(tx, 0.36, tz);
      const rf = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.36, 8), roofBlue);
      rf.position.set(tx, 0.88, tz);
      cap.add(tw, rf);
    }
    this.scene.add(cap);

    // 2. White-Elm Miniature Forest Groves (South-West)
    const forestSpots = [
      [-5.4, 3.8], [-4.8, 5.1], [-3.8, 3.7], [-3.3, 4.7], [-2.2, 4.4], [-5.2, 2.7], [-1.7, 5.3], [-4.1, 5.5],
    ];
    for (const [fx, fz] of forestSpots) {
      const fy = continentHeight(fx, fz);
      if (fy < 0.05) continue;
      for (let k = 0; k < 3; k++) {
        const px = fx + (k - 1) * 0.28;
        const pz = fz + ((k % 2) - 0.5) * 0.25;
        const t = new THREE.Group();
        t.position.set(px, Math.max(0.05, continentHeight(px, pz)), pz);
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.22, 5), barkMat);
        tr.position.y = 0.11;
        const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), k % 2 ? leafA : leafB);
        cr.position.y = 0.28;
        cr.castShadow = true;
        t.add(tr, cr);
        this.scene.add(t);
      }
    }

    // 3. Northern Frostspine Jagged Slate-and-Snow Mountain Peaks (NO smooth white cones!)
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x525c68, roughness: 0.88, flatShading: true });
    const peakSpots = [
      [-3.5, -4.8, 1.25], [-0.8, -5.3, 1.55], [2.4, -5.2, 1.6], [4.2, -4.5, 1.35], [-1.8, -3.7, 0.95], [0.5, -4.9, 1.3],
    ];
    for (const [mx, mz, mh] of peakSpots) {
      const my = Math.max(0.2, continentHeight(mx, mz));
      const mt = new THREE.Group();
      mt.position.set(mx, my, mz);
      const base = new THREE.Mesh(new THREE.ConeGeometry(mh * 0.56, mh, 7), slateMat);
      base.position.y = mh * 0.35;
      base.rotation.y = mx * 1.7;
      base.castShadow = true;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(mh * 0.31, mh * 0.5, 7), snowMat);
      cap.position.y = mh * 0.62;
      cap.rotation.y = base.rotation.y;
      const spur = new THREE.Mesh(new THREE.ConeGeometry(mh * 0.34, mh * 0.62, 6), slateMat);
      spur.position.set(mh * 0.26, mh * 0.22, mh * 0.14);
      spur.castShadow = true;
      mt.add(base, cap, spur);
      this.scene.add(mt);
    }

    // Glowing Tidalbreak Great River ribbon winding across central continent
    const rPts = [];
    for (let x = -6.2; x <= 4.8; x += 0.55) {
      const rz = 1.6 + Math.sin(x * 0.38) * 1.15;
      rPts.push(new THREE.Vector3(x, Math.max(0.03, continentHeight(x, rz)) + 0.05, rz));
    }
    const riverRibbon = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rPts), 40, 0.14, 6, false),
      new THREE.MeshStandardMaterial({ color: 0x3b8ac4, roughness: 0.12, metalness: 0.58 })
    );
    riverRibbon.scale.set(1, 0.18, 1);
    this.scene.add(riverRibbon);

    // 4. Northwestern Scorched Winter-Song Ruins (monoliths + eerie embers)
    for (const [rx, rz] of [[-5.9, -3.1], [-5.2, -3.9], [-6.1, -3.8]]) {
      const ry = Math.max(0.1, continentHeight(rx, rz));
      const ob = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.16), ruinMat);
      ob.position.set(rx, ry + 0.24, rz);
      ob.rotation.z = 0.12;
      ob.castShadow = true;
      this.scene.add(ob);
    }

    // 5. Southeastern Desert Oasis & Sunken Temple Columns
    const oasisY = Math.max(0.12, continentHeight(4.8, 3.8));
    const oasis = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 18),
      new THREE.MeshStandardMaterial({ color: 0x2ca2b8, roughness: 0.12, metalness: 0.45 })
    );
    oasis.rotation.x = -Math.PI / 2;
    oasis.position.set(4.8, oasisY + 0.04, 3.8);
    this.scene.add(oasis);
    for (const [px, pz] of [[5.8, 3.0], [5.1, 2.8], [5.6, 3.6]]) {
      const py = Math.max(0.15, continentHeight(px, pz));
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.48, 7), new THREE.MeshStandardMaterial({ color: 0xd8bd88, roughness: 0.78 }));
      col.position.set(px, py + 0.24, pz);
      col.castShadow = true;
      this.scene.add(col);
    }
  }

  _buildRoadsAndNodes() {
    const nodeMap = Object.fromEntries(WORLD_NODES.map((n) => [n.id, n]));

    // Golden parchment spline paths connecting nodes
    const roadMat = new THREE.MeshBasicMaterial({
      color: 0xf4d482,
      transparent: true,
      opacity: 0.8,
    });
    for (const [aId, bId] of WORLD_ROADS) {
      const a = nodeMap[aId];
      const b = nodeMap[bId];
      if (!a || !b) continue;
      const pts = [];
      const steps = 16;
      const midX = (a.pos[0] + b.pos[0]) * 0.5 + (b.pos[1] - a.pos[1]) * 0.08;
      const midZ = (a.pos[1] + b.pos[1]) * 0.5 - (b.pos[0] - a.pos[0]) * 0.08;
      for (let i = 0; i <= steps; i++) {
        const k = i / steps;
        const x = (1 - k) * (1 - k) * a.pos[0] + 2 * (1 - k) * k * midX + k * k * b.pos[0];
        const z = (1 - k) * (1 - k) * a.pos[1] + 2 * (1 - k) * k * midZ + k * k * b.pos[1];
        const y = Math.max(0.06, continentHeight(x, z)) + 0.07;
        pts.push(new THREE.Vector3(x, y, z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.042, 6, false), roadMat);
      this.scene.add(tube);
    }

    // 4 Node Type Beacons
    const typeStyle = {
      main: { hex: 0xffcf5a, css: '#ffd364', tag: '主线' },
      side: { hex: 0x5ac4ff, css: '#6ad0ff', tag: '外传' },
      skirmish: { hex: 0xff5a4a, css: '#ff7060', tag: '遭遇战' },
      caravan: { hex: 0x62e092, css: '#72ea9e', tag: '商队' },
    };

    for (const node of WORLD_NODES) {
      const st = typeStyle[node.type] || typeStyle.main;
      const [nx, nz] = node.pos;
      const ny = Math.max(0.1, continentHeight(nx, nz));
      const g = new THREE.Group();
      g.position.set(nx, ny, nz);

      // Glowing pedestal ring
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.28, 0.42, 24),
        new THREE.MeshBasicMaterial({ color: st.hex, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      g.add(ring);

      // Type-specific 3D emblem
      const emblem = new THREE.Group();
      emblem.position.y = 0.56;
      const emMat = new THREE.MeshStandardMaterial({
        color: st.hex,
        emissive: st.hex,
        emissiveIntensity: 0.72,
        roughness: 0.22,
        metalness: 0.75,
      });
      if (node.type === 'main') {
        const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), emMat);
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 6, 18), emMat);
        halo.rotation.x = Math.PI / 2;
        emblem.add(crown, halo);
      } else if (node.type === 'side') {
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), emMat);
        star.scale.set(0.85, 1.35, 0.85);
        emblem.add(star);
      } else if (node.type === 'skirmish') {
        for (const ang of [-0.65, 0.65]) {
          const axe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.04), emMat);
          axe.rotation.z = ang;
          emblem.add(axe);
        }
      } else {
        // Merchant wagon canopy + lantern
        const wagon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.34, 8, 1, false, 0, Math.PI), emMat);
        wagon.rotation.z = Math.PI / 2;
        emblem.add(wagon);
      }
      g.add(emblem);

      // Invisible generous raycast click sphere
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hit.position.y = 0.45;
      hit.userData.nodeId = node.id;
      g.add(hit);
      this.pickTargets.push(hit);

      // Floating nameplate
      const label = makeLabelSprite(node.name, `${st.tag} · ${node.sub.split(' · ')[0]}`, st.css);
      label.position.set(0, 1.28, 0);
      g.add(label);

      this.scene.add(g);
      this.nodeMeshes.set(node.id, { node, group: g, emblem, ring, label, baseY: ny });
    }
  }

  _buildHeroPiece() {
    const heroWrap = new THREE.Group();
    const serenaDesc = resolveActorDescriptor('塞蕾娜');
    const actorScaleWrap = new THREE.Group();
    actorScaleWrap.scale.setScalar(0.62);
    const rig = buildRealisticHumanoid3D(serenaDesc, { dismounted: true });
    actorScaleWrap.add(rig.root);
    heroWrap.add(actorScaleWrap);

    tryUpgradeRigWithGlb(rig, serenaDesc, actorScaleWrap);

    // Tall Frost-Crow banner pole beside Serena
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.026, 1.55, 6),
      new THREE.MeshStandardMaterial({ color: 0xe6be58, metalness: 0.85, roughness: 0.25 })
    );
    pole.position.set(-0.36, 0.78, -0.15);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.36, 5, 2),
      new THREE.MeshStandardMaterial({
        color: 0x2b62b8,
        emissive: 0x1a3e7a,
        emissiveIntensity: 0.35,
        side: THREE.DoubleSide,
      })
    );
    flag.position.set(-0.08, 1.32, -0.15);
    heroWrap.add(pole, flag);

    this.scene.add(heroWrap);
    this.heroWrap = heroWrap;
    this.heroRig = rig;
    this.heroFlag = flag;
  }

  refreshStates() {
    for (const [id, item] of this.nodeMeshes.entries()) {
      const state = this.getNodeState ? this.getNodeState(item.node) : { unlocked: true, cleared: false };
      const dim = !state.unlocked;
      item.ring.material.opacity = dim ? 0.22 : id === this.selectedId ? 1.0 : 0.78;
      item.emblem.scale.setScalar(dim ? 0.65 : id === this.selectedId ? 1.25 : 1.0);
      item.label.material.opacity = dim ? 0.42 : 1.0;
    }
  }

  placeHeroAt(nodeId, instant = false, onArrive = null) {
    const item = this.nodeMeshes.get(nodeId);
    if (!item) return;
    this.selectedId = nodeId;
    const [nx, nz] = item.node.pos;
    const dest = new THREE.Vector3(nx + 0.45, Math.max(0.1, continentHeight(nx + 0.45, nz + 0.25)), nz + 0.25);

    this.targetFocus.set(nx * 0.45, 0.3, nz * 0.45);
    this.refreshStates();

    if (instant || this.heroPos.distanceTo(dest) < 0.2) {
      this.heroPos.copy(dest);
      this.heroWrap.position.copy(dest);
      this.marchPath = null;
      if (onArrive) onArrive();
      return;
    }

    const mid = this.heroPos.clone().lerp(dest, 0.5);
    mid.y = Math.max(0.2, continentHeight(mid.x, mid.z)) + 0.22;
    this.marchPath = new THREE.QuadraticBezierCurve3(this.heroPos.clone(), mid, dest);
    this.marchT = 0;
    this.marchOnArrive = onArrive;
  }

  _bindPointer() {
    const el = this.R.domElement;
    el.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.drag || !this.active) return;
      const dx = e.clientX - this.drag.x;
      const dy = e.clientY - this.drag.y;
      if (Math.hypot(dx, dy) > 5) this.drag.moved = true;
      if (this.drag.moved) {
        this.targetYaw -= dx * 0.006;
        this.targetPitch = Math.max(0.42, Math.min(1.18, this.targetPitch + dy * 0.005));
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
      }
    });
    window.addEventListener('pointerup', (e) => {
      if (!this.drag) return;
      const wasClick = !this.drag.moved;
      this.drag = null;
      if (wasClick && this.active) {
        const rect = el.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        this.ray.setFromCamera(ndc, this.cam);
        const hits = this.ray.intersectObjects(this.pickTargets, false);
        if (hits.length) {
          const nid = hits[0].object.userData.nodeId;
          const item = this.nodeMeshes.get(nid);
          if (item && this.onSelectNode) this.onSelectNode(item.node);
        }
      }
    });
    el.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        this.targetDist = Math.max(10.5, Math.min(25, this.targetDist + Math.sign(e.deltaY) * 1.4));
      },
      { passive: false }
    );
  }

  resize() {
    if (!this.R || !this.container) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.R.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.clock.getDelta();
    this.resize();
    this.refreshStates();

    const loop = () => {
      if (!this.active) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, this.clock.getDelta() || 0.016);
      this.t += dt;

      this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 7);
      this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 7);
      this.dist += (this.targetDist - this.dist) * Math.min(1, dt * 7);
      this.focus.lerp(this.targetFocus, Math.min(1, dt * 5));

      const c = Math.cos(this.pitch);
      this.cam.position.set(
        this.focus.x + Math.sin(this.yaw) * c * this.dist,
        Math.sin(this.pitch) * this.dist,
        this.focus.z + Math.cos(this.yaw) * c * this.dist
      );
      this.cam.lookAt(this.focus);

      // Animate ocean & drifting clouds
      this.oceanNorm.offset.x = (this.t * 0.025) % 1;
      this.oceanNorm.offset.y = (this.t * 0.015) % 1;
      for (const cl of this.clouds) {
        cl.mesh.position.x += cl.speed * dt;
        if (cl.mesh.position.x > 14) cl.mesh.position.x = -14;
      }

      // Animate node beacons
      for (const [id, item] of this.nodeMeshes.entries()) {
        item.emblem.rotation.y = this.t * 1.4;
        item.emblem.position.y = 0.56 + Math.sin(this.t * 2.8 + item.node.pos[0]) * 0.09;
        const pulse = id === this.selectedId ? 1.15 + Math.sin(this.t * 5) * 0.14 : 1.0;
        item.ring.scale.setScalar(pulse);
      }

      // March Serena smoothly along continent route
      let moving = false;
      if (this.marchPath) {
        moving = true;
        this.marchT = Math.min(1, this.marchT + dt * 1.35);
        const pt = this.marchPath.getPoint(this.marchT);
        const groundY = Math.max(0.08, continentHeight(pt.x, pt.z));
        pt.y = groundY;
        const dx = pt.x - this.heroPos.x;
        const dz = pt.z - this.heroPos.z;
        if (Math.hypot(dx, dz) > 0.002) {
          this.heroWrap.rotation.y = Math.atan2(dx, dz);
        }
        this.heroPos.copy(pt);
        this.heroWrap.position.copy(pt);
        if (this.marchT >= 1) {
          this.marchPath = null;
          const cb = this.marchOnArrive;
          this.marchOnArrive = null;
          if (cb) cb();
        }
      }

      if (this.heroRig.glbRoot) {
        updateGlbBonePose(this.heroRig, moving ? 'move' : 'idle', this.t, 0, 0.5, 0, false);
      } else {
        updateProceduralRigPose(this.heroRig, moving ? 'move' : 'idle', this.t, 0, 0.5, 0, false);
      }

      // Flutter Frost-Crow banner
      const fp = this.heroFlag.geometry.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const lx = fp.getX(i);
        fp.setZ(i, Math.sin(this.t * 6 - lx * 7) * 0.045 * ((lx + 0.27) / 0.54));
      }
      fp.needsUpdate = true;

      this.composer.render();
    };
    loop();
  }

  stop() {
    this.active = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  dispose() {
    this.stop();
    if (this.ro) this.ro.disconnect();
    if (this.envHandle) this.envHandle.dispose();
    if (this.composer) this.composer.dispose();
    if (this.R) this.R.dispose();
  }
}
