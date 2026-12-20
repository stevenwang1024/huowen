import * as THREE from 'three';
import { createSafeBloomComposer } from './postSafe.js';
import { WORLD_NODES, WORLD_ROADS } from '../../data/worldmap.js';
import {
  setupAnimeSkybox,
  loadAnimePropGlb,
  createStylizedOceanShader,
  getAnimeToonRamp,
  createWavingBannerMesh,
} from './animeFx.js';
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
    this.propsPending = 0;
    this.wavingBanners = [];

    this._init();
  }

  _init() {
    const R = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.NeutralToneMapping;
    R.toneMappingExposure = 1.12;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.domElement.style.width = '100%';
    R.domElement.style.height = '100%';
    R.domElement.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(R.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x9bd6f8, 0.0085);
    const cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.2, 220);

    this.envHandle = setupAnimeSkybox(R, scene, 'world', {
      envIntensity: 0.65,
      skyRadius: 115,
    });
    if (this.envHandle && this.envHandle.skyDome) {
      this.envHandle.skyDome.rotation.y = Math.PI * 0.5;
    }

    const hemi = new THREE.HemisphereLight(0xf6fbff, 0x628e58, 1.32);
    const sun = new THREE.DirectionalLight(0xfff8e8, 2.05);
    sun.position.set(14, 22, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 2, far: 55 });
    const rim = new THREE.DirectionalLight(0x9cd8ff, 0.72);
    rim.position.set(-14, 9, -12);
    scene.add(hemi, sun, rim);

    const { composer, bloom } = createSafeBloomComposer(R, scene, cam, {
      width: 960,
      height: 600,
      strength: 0.16,
      radius: 0.4,
      threshold: 0.88,
    });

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

    const cSnow = new THREE.Color('#f4faff');
    const cRock = new THREE.Color('#74869c');
    const cScorch = new THREE.Color('#5a4e5e');
    const cGrass = new THREE.Color('#64ba56');
    const cForest = new THREE.Color('#3a8c4a');
    const cSand = new THREE.Color('#eed486');
    const cShore = new THREE.Color('#f4e4ae');
    const cRiver = new THREE.Color('#36a4de');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = continentHeight(x, z);
      pos.setY(i, h);

      // Vibrant Breath of the Wild / Fire Emblem Engage biome vertex coloring
      if (h < -0.05) {
        tmp.copy(cRiver);
      } else if (h < 0.09) {
        tmp.copy(cShore);
      } else if (z < -2.2 && h > 0.68) {
        tmp.copy(cRock).lerp(cSnow, Math.min(1, (h - 0.68) / 0.6));
      } else if (x < -3.2 && z < -1.2) {
        tmp.copy(cScorch).lerp(cSnow, Math.max(0, (-2.8 - z) * 0.22));
      } else if (x > 2.0 && z > 0.7) {
        tmp.copy(cSand);
      } else if (x < -0.8 && z > 2.5) {
        tmp.copy(cForest).lerp(cGrass, 0.38);
      } else {
        tmp.copy(cGrass).lerp(cRock, Math.max(0, (h - 0.75) * 0.5));
      }

      const v = 0.96 + Math.sin(x * 2.1) * Math.cos(z * 2.0) * 0.04;
      cols[i * 3] = Math.min(1, tmp.r * v);
      cols[i * 3 + 1] = Math.min(1, tmp.g * v);
      cols[i * 3 + 2] = Math.min(1, tmp.b * v);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();

    const landMat = new THREE.MeshToonMaterial({
      vertexColors: true,
      gradientMap: getAnimeToonRamp(),
    });
    const land = new THREE.Mesh(geo, landMat);
    land.receiveShadow = true;
    land.castShadow = true;
    this.scene.add(land);
  }

  _buildOceanAndClouds() {
    this.oceanShader = createStylizedOceanShader(125, 125);
    this.scene.add(this.oceanShader.mesh);
    // High-res anime clouds are rendered cleanly by sky_worldmap_day.jpg skybox (no low hovering blobs occluding castle/labels)
    this.clouds = [];
  }

  _buildLandmarks() {
    const ramp = getAnimeToonRamp();
    const slateMat = new THREE.MeshToonMaterial({ color: 0x677c96, gradientMap: ramp });
    const snowMat = new THREE.MeshToonMaterial({ color: 0xf4faff, gradientMap: ramp });
    const ruinMat = new THREE.MeshToonMaterial({ color: 0x5c5868, gradientMap: ramp });
    const sandColMat = new THREE.MeshToonMaterial({ color: 0xe6cb94, gradientMap: ramp });

    const placeGlb = (propId, targetH, x, y, z, rotY = 0) => {
      this.propsPending++;
      loadAnimePropGlb(propId, targetH, { outlineFactor: 0.0013 })
        .then((obj) => {
          if (!obj) return;
          obj.position.set(x, y, z);
          obj.rotation.y = rotY;
          this.scene.add(obj);
        })
        .finally(() => {
          this.propsPending = Math.max(0, this.propsPending - 1);
        });
    };

    // 1. White-Obsidian Royal Capital Citadel at (0.3, -0.5) — REAL Meshy anime castle keep GLB!
    const cy = Math.max(0.3, continentHeight(0.3, -0.5));
    placeGlb('prop_castle_keep', 2.45, 0.3, cy - 0.04, -0.5, 0.22);

    // 2. Fortress Watchtowers at Rimspine Pass, Black-Iron Mine & Tidalbreak Ford
    const towerSpots = [
      [1.4, -4.6, 1.38, -0.4],
      [3.2, -1.6, 1.18, 0.6],
      [-0.35, 1.25, 1.12, 0.25],
    ];
    for (const [tx, tz, th, tr] of towerSpots) {
      const ty = Math.max(0.12, continentHeight(tx, tz));
      placeGlb('prop_watchtower', th, tx, ty - 0.03, tz, tr);
    }

    // 3. Real Meshy Stone Bridge spanning Tidalbreak Great River at Tidalbreak Ford
    const bY = Math.max(0.05, continentHeight(-1.2, 1.8));
    placeGlb('prop_stone_bridge', 0.64, -1.2, bY - 0.06, 1.8, 0.42);

    // 4. White-Elm Lush Alpine Pine Groves — REAL Meshy anime pine tree GLBs!
    const pineSpots = [
      [-5.3, 3.7, 0.92, 0.2],
      [-4.6, 4.9, 1.05, 1.4],
      [-3.8, 3.6, 0.88, 2.3],
      [-3.2, 4.6, 1.02, 0.8],
      [-2.3, 4.2, 0.95, 3.1],
      [-5.0, 2.7, 0.85, 1.9],
      [-1.7, 5.1, 0.92, 4.0],
      [-4.1, 5.4, 0.82, 2.7],
      [-2.5, 2.9, 0.86, 0.5],
      [1.2, 3.5, 0.82, 1.1],
      [-2.6, -2.2, 0.92, 2.2],
      [2.1, -3.2, 0.88, 3.8],
    ];
    for (const [px, pz, ph, pr] of pineSpots) {
      const py = continentHeight(px, pz);
      if (py < 0.04) continue;
      placeGlb('prop_pine_tree', ph, px, py - 0.02, pz, pr);
    }

    // 5. Sculpted Organic Northern Frostspine Alpine Ridges (irregular faceted crags, NO sharp cones!)
    const ridgeGeo = (rad, h, seed) => {
      const g = new THREE.DodecahedronGeometry(1, 1);
      const pos = g.attributes.position;
      const colArr = new Float32Array(pos.count * 3);
      const cSlate = new THREE.Color('#647b98');
      const cMid = new THREE.Color('#8ca0b8');
      const cSnow = new THREE.Color('#f4faff');
      const tmpC = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        let vx = pos.getX(i);
        let vy = pos.getY(i);
        let vz = pos.getZ(i);
        const y01 = Math.max(0, (vy + 1) * 0.5);
        const ang = Math.atan2(vz, vx);
        const fold = 1 + 0.24 * Math.sin(ang * 3 + seed) + 0.15 * Math.cos(ang * 5 - seed * 1.4);
        const taper = Math.pow(1 - y01 * 0.68, 0.85);
        vx = vx * rad * fold * taper;
        vz = vz * rad * 0.82 * fold * taper;
        vy = y01 * h * (0.9 + 0.15 * Math.sin(ang * 2 + seed));
        pos.setXYZ(i, vx, vy, vz);
        tmpC.copy(cSlate).lerp(cMid, y01 * 0.7);
        if (y01 > 0.52) tmpC.lerp(cSnow, Math.min(1, (y01 - 0.52) * 2.2));
        colArr[i * 3] = tmpC.r;
        colArr[i * 3 + 1] = tmpC.g;
        colArr[i * 3 + 2] = tmpC.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      g.computeVertexNormals();
      return g;
    };
    const ridgeMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
    const peakSpots = [
      [-3.5, -4.8, 1.05, 1.15],
      [-0.8, -5.3, 1.25, 1.38],
      [2.5, -5.2, 1.28, 1.42],
      [4.2, -4.5, 1.08, 1.15],
      [-1.9, -3.9, 0.85, 0.88],
      [0.6, -5.0, 1.12, 1.18],
    ];
    for (let idx = 0; idx < peakSpots.length; idx++) {
      const [mx, mz, rad, mh] = peakSpots[idx];
      const my = Math.max(0.18, continentHeight(mx, mz));
      const m = new THREE.Mesh(ridgeGeo(rad, mh, idx * 2.3 + 0.7), ridgeMat);
      m.position.set(mx, my - 0.14, mz);
      m.rotation.y = idx * 1.1;
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Luminous Zelda-style turquoise Tidalbreak Great River ribbon
    const rPts = [];
    for (let x = -6.2; x <= 4.8; x += 0.55) {
      const rz = 1.6 + Math.sin(x * 0.38) * 1.15;
      rPts.push(new THREE.Vector3(x, Math.max(0.03, continentHeight(x, rz)) + 0.06, rz));
    }
    const riverRibbon = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rPts), 42, 0.16, 6, false),
      new THREE.MeshBasicMaterial({ color: 0x3ebcf0 })
    );
    riverRibbon.scale.set(1, 0.16, 1);
    this.scene.add(riverRibbon);

    // 6. Northwestern Scorched Winter-Song Ruins monoliths
    for (const [rx, rz] of [[-5.9, -3.1], [-5.2, -3.9], [-6.1, -3.8]]) {
      const ry = Math.max(0.1, continentHeight(rx, rz));
      const ob = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.16), ruinMat);
      ob.position.set(rx, ry + 0.24, rz);
      ob.rotation.z = 0.12;
      ob.castShadow = true;
      this.scene.add(ob);
    }

    // 7. Southeastern Desert Oasis & Sunken Temple Columns
    const oasisY = Math.max(0.12, continentHeight(4.8, 3.8));
    const oasis = new THREE.Mesh(
      new THREE.CircleGeometry(0.58, 18),
      new THREE.MeshBasicMaterial({ color: 0x3ac8dc })
    );
    oasis.rotation.x = -Math.PI / 2;
    oasis.position.set(4.8, oasisY + 0.05, 3.8);
    this.scene.add(oasis);
    for (const [px, pz] of [[5.8, 3.0], [5.1, 2.8], [5.6, 3.6]]) {
      const py = Math.max(0.15, continentHeight(px, pz));
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.48, 7), sandColMat);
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

    // Tall Frost-Crow heraldic standard beside Serena (GLSL wind-waving swallowtail pennant)
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.026, 1.72, 6),
      new THREE.MeshToonMaterial({ color: 0xf0ca62, gradientMap: getAnimeToonRamp() })
    );
    pole.position.set(-0.42, 0.86, -0.15);
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.44, 6),
      new THREE.MeshToonMaterial({ color: 0xf0ca62, gradientMap: getAnimeToonRamp() })
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.set(-0.42, 1.68, -0.15);
    const banner = createWavingBannerMesh(0.42, 0.72, '#2864cc', '#f6d46c');
    banner.mesh.position.set(-0.42, 1.67, -0.15);
    this.wavingBanners.push(banner);
    heroWrap.add(pole, bar, banner.mesh);

    this.scene.add(heroWrap);
    this.heroWrap = heroWrap;
    this.heroRig = rig;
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

      // Animate GLSL Zelda-style ocean foam & drifting anime clouds
      if (this.oceanShader) this.oceanShader.update(this.t);
      for (const b of this.wavingBanners) b.update(this.t);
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
