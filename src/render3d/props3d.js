import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import assetManifest from 'virtual:asset-manifest';
import { THEME } from '../../data/constants.js';
import { ctxState, inb, rng } from '../engine/state.js';
import { H } from './terrain3d.js';
import { getPBRSet } from './pbrTextures.js';

const propGlbCache = new Map();
const availableProps = new Set(assetManifest.propModels || []);
let sharedLoader = null;

function getGltfLoader() {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    sharedLoader.setDRACOLoader(draco);
  }
  return sharedLoader;
}

/* Optional external GLB prop override loader (assets/models/props/<name>.glb).
 * Uses build/dev asset manifest so missing optional GLBs generate zero 404 requests.
 */
async function tryLoadPropGlb(name) {
  if (propGlbCache.has(name)) return propGlbCache.get(name);
  if (!availableProps.has(name)) {
    propGlbCache.set(name, null);
    return null;
  }
  const url = `assets/models/props/${name}.glb`;
  try {
    const gltf = await getGltfLoader().loadAsync(url);
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    propGlbCache.set(name, gltf.scene);
    return gltf.scene;
  } catch {
    propGlbCache.set(name, null);
    return null;
  }
}

export function buildProps3D(scene, pickTargets) {
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;
  const themeKey = ctxState.CH.theme || 'grass';
  const th = THEME[themeKey] || THEME.grass;
  const r = rng(17 + ctxState.CHI * 97);

  const wallSet = getPBRSet('wall', 128);
  const woodSet = getPBRSet('wood', 128);
  const roofSet = getPBRSet('roof', 128);
  const stoneSet = getPBRSet('stone', 128);

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallSet.map,
    normalMap: wallSet.normalMap,
    roughnessMap: wallSet.roughnessMap,
    color: themeKey === 'castle' ? 0xbab4ae : 0xd8d2c6,
    roughness: 0.88,
    metalness: 0.05,
  });
  const trimStoneMat = new THREE.MeshStandardMaterial({
    map: stoneSet.map,
    normalMap: stoneSet.normalMap,
    color: themeKey === 'desert' ? 0xc8a472 : 0xa8a092,
    roughness: 0.84,
    metalness: 0.06,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodSet.map,
    normalMap: woodSet.normalMap,
    roughnessMap: woodSet.roughnessMap,
    roughness: 0.85,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: woodSet.map,
    color: 0x5c3d24,
    roughness: 0.9,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    color: 0xf0e4c8,
    roughness: 0.92,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofSet.map,
    normalMap: roofSet.normalMap,
    roughnessMap: roofSet.roughnessMap,
    color: themeKey === 'snow' ? 0xc46048 : 0xd25a40,
    roughness: 0.72,
  });
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0xffd57a,
    emissive: 0xff9e2c,
    emissiveIntensity: 1.35,
    roughness: 0.3,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd8ae44,
    roughness: 0.32,
    metalness: 0.82,
  });
  const velvetMat = new THREE.MeshStandardMaterial({
    color: 0x8e1e2b,
    roughness: 0.8,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    color: themeKey === 'castle' || themeKey === 'ford' ? 0xb5342a : 0x2f5fa8,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const snowCapMat = new THREE.MeshStandardMaterial({
    color: 0xedf4fa,
    roughness: 0.75,
  });
  const leafMatA = new THREE.MeshStandardMaterial({ color: th.leaf[0], roughness: 0.88, flatShading: true });
  const leafMatB = new THREE.MeshStandardMaterial({ color: th.leaf[1], roughness: 0.84, flatShading: true });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa63a });

  const animatedFlags = [];
  const flickeringFlames = [];
  const propAnchors = []; // { type, group } for optional GLB hot-swap

  const isWall = (x, y) => inb(x, y) && ctxState.MAP[y][x] === '#';

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const c = ctxState.MAP[y][x];
      const cx = x + 0.5;
      const cz = y + 0.5;
      const gy = Math.max(0, H(cx, cz));

      /* --- Castle Walls (#): crenellated battlements & corner bastion turrets --- */
      if (c === '#') {
        const g = new THREE.Group();
        g.position.set(cx, 0, cz);
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.92, 1.0), wallMat);
        body.position.y = 0.46;
        body.castShadow = body.receiveShadow = true;
        g.add(body);
        pickTargets.push(body);

        // Stone parapet rim
        const rim = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.08, 1.04), trimStoneMat);
        rim.position.y = 0.92;
        rim.castShadow = rim.receiveShadow = true;
        g.add(rim);

        // Crenellations on exposed edges
        const edges = [
          [!isWall(x, y - 1), 0, -0.4],
          [!isWall(x, y + 1), 0, 0.4],
          [!isWall(x - 1, y), -0.4, 0],
          [!isWall(x + 1, y), 0.4, 0],
        ];
        const exposedCount = edges.filter((e) => e[0]).length;
        for (const [exp, ox, oz] of edges) {
          if (!exp) continue;
          const horiz = oz !== 0;
          for (const s of [-0.26, 0.26]) {
            const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.18), wallMat);
            merlon.position.set(horiz ? s : ox, 1.06, horiz ? oz : s);
            if (!horiz) merlon.rotation.y = Math.PI / 2;
            merlon.castShadow = true;
            g.add(merlon);
          }
        }

        // Corner bastion tower if 2+ adjacent sides exposed
        if (exposedCount >= 2 && (x + y) % 2 === 0) {
          const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.38, 8), wallMat);
          turret.position.y = 0.69;
          turret.castShadow = turret.receiveShadow = true;
          g.add(turret);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.42, 8), roofMat);
          cap.position.y = 1.58;
          cap.castShadow = true;
          g.add(cap);
        }

        scene.add(g);
        propAnchors.push({ type: 'wall', group: g });
      }

      /* --- Stone Arch Bridge (B) --- */
      if (c === 'B') {
        const g = new THREE.Group();
        g.position.set(cx, 0, cz);
        // Wooden bridge deck
        const deck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 1.06), woodMat);
        deck.position.y = 0.07;
        deck.castShadow = deck.receiveShadow = true;
        g.add(deck);
        // Stone side parapets & arches
        for (const sx of [-0.38, 0.38]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 1.06), trimStoneMat);
          rail.position.set(sx, 0.15, 0);
          rail.castShadow = rail.receiveShadow = true;
          g.add(rail);
          for (const pz of [-0.42, 0, 0.42]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.34, 0.15), wallMat);
            post.position.set(sx, 0.19, pz);
            post.castShadow = true;
            g.add(post);
          }
          // Under-arch stone pier
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.22), wallMat);
          pier.position.set(sx, -0.1, 0);
          g.add(pier);
        }
        scene.add(g);
        propAnchors.push({ type: 'bridge', group: g });
      }

      /* --- Forts / Watchtowers (T): stone keep + arched gate + fluttering war banner --- */
      if (c === 'T') {
        const g = new THREE.Group();
        g.position.set(cx, gy, cz);

        // Stepped stone foundation
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.16, 0.82), trimStoneMat);
        base.position.y = 0.08;
        base.receiveShadow = true;
        g.add(base);

        // Tower keep (shifted slightly back so unit stands cleanly in front)
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.72, 8), wallMat);
        tower.position.set(0, 0.46, -0.18);
        tower.castShadow = tower.receiveShadow = true;
        g.add(tower);

        // Battlement crown
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.3, 0.14, 8), trimStoneMat);
        crown.position.set(0, 0.86, -0.18);
        crown.castShadow = true;
        g.add(crown);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), wallMat);
          b.position.set(Math.cos(a) * 0.29, 0.98, -0.18 + Math.sin(a) * 0.29);
          b.castShadow = true;
          g.add(b);
        }

        // Arched timber gate
        const gate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.08), darkWoodMat);
        gate.position.set(0, 0.22, 0.12);
        g.add(gate);

        // Warm arrow-slit window
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.06), warmWinMat);
        slit.position.set(0, 0.56, 0.11);
        g.add(slit);

        // Flagpole & animated fluttering war banner
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.62, 6), darkWoodMat);
        pole.position.set(0.18, 1.24, -0.18);
        g.add(pole);

        const flagGeo = new THREE.PlaneGeometry(0.38, 0.2, 6, 2);
        flagGeo.translate(0.19, 0, 0);
        const flag = new THREE.Mesh(flagGeo, bannerMat);
        flag.position.set(0.18, 1.42, -0.18);
        flag.castShadow = true;
        g.add(flag);
        animatedFlags.push({ mesh: flag, phase: x * 1.7 + y * 2.3 });

        scene.add(g);
        propAnchors.push({ type: 'tower', group: g });
      }

      /* --- Villages (V): Half-timbered cottages, red tiled pitched roof, chimney, glowing windows --- */
      if (c === 'V') {
        const g = new THREE.Group();
        g.position.set(cx, gy, cz);

        // Main cottage body
        const walls = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.34, 0.44), plasterMat);
        walls.position.set(0, 0.17, -0.16);
        walls.castShadow = walls.receiveShadow = true;
        g.add(walls);

        // Half-timber framing beams
        for (const sx of [-0.29, 0, 0.29]) {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.35, 0.46), darkWoodMat);
          beam.position.set(sx, 0.17, -0.16);
          g.add(beam);
        }
        const cross = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.035, 0.46), darkWoodMat);
        cross.position.set(0, 0.2, -0.16);
        g.add(cross);

        // Pitched terracotta roof
        const roofGeo = new THREE.ConeGeometry(0.49, 0.34, 4);
        const roof = new THREE.Mesh(roofGeo, roofMat);
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.05, 1, 0.8);
        roof.position.set(0, 0.5, -0.16);
        roof.castShadow = true;
        g.add(roof);

        // Stone chimney
        const chim = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.1), wallMat);
        chim.position.set(0.16, 0.56, -0.24);
        chim.castShadow = true;
        g.add(chim);

        // Wooden door + warm glowing windows
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.04), darkWoodMat);
        door.position.set(0, 0.1, 0.06);
        g.add(door);

        for (const wx of [-0.17, 0.17]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.04), warmWinMat);
          win.position.set(wx, 0.19, 0.06);
          g.add(win);
        }

        // Cobble courtyard stone
        const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.03, 8), trimStoneMat);
        yard.position.set(0, 0.015, 0.24);
        yard.receiveShadow = true;
        g.add(yard);

        scene.add(g);
        propAnchors.push({ type: 'house', group: g });
      }

      /* --- Forests (F): Layered conifers (snow) / lush multi-tier oaks (grass) / oasis palms (desert) --- */
      if (c === 'F') {
        const g = new THREE.Group();
        const spots = [
          [-0.28, -0.26],
          [0.28, -0.22],
          [-0.24, 0.28],
          [0.26, 0.26],
        ];
        for (const [ox, oz] of spots) {
          if (r() < 0.22) continue;
          const px = cx + ox + (r() - 0.5) * 0.08;
          const pz = cz + oz + (r() - 0.5) * 0.08;
          const py = Math.max(0, H(px, pz));
          const s = 0.78 + r() * 0.44;
          const tree = new THREE.Group();
          tree.position.set(px, py, pz);

          if (themeKey === 'snow') {
            // Layered Nordic pine with snow-laden boughs
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * s, 0.06 * s, 0.26 * s, 6), darkWoodMat);
            trunk.position.y = 0.13 * s;
            trunk.castShadow = true;
            tree.add(trunk);
            for (let tier = 0; tier < 3; tier++) {
              const rad = (0.24 - tier * 0.055) * s;
              const ht = (0.28 - tier * 0.03) * s;
              const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, ht, 7), leafMatA);
              cone.position.y = (0.3 + tier * 0.17) * s;
              cone.rotation.y = tier * 0.8 + r();
              cone.castShadow = true;
              tree.add(cone);
              const snow = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.72, ht * 0.45, 7), snowCapMat);
              snow.position.y = (0.38 + tier * 0.17) * s;
              tree.add(snow);
            }
          } else if (themeKey === 'desert') {
            // Oasis palm tree
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * s, 0.055 * s, 0.62 * s, 6), woodMat);
            trunk.position.y = 0.31 * s;
            trunk.rotation.z = (r() - 0.5) * 0.2;
            trunk.castShadow = true;
            tree.add(trunk);
            for (let f = 0; f < 5; f++) {
              const a = (f / 5) * Math.PI * 2 + r();
              const frond = new THREE.Mesh(new THREE.ConeGeometry(0.08 * s, 0.36 * s, 4), f % 2 ? leafMatB : leafMatA);
              frond.position.set(Math.cos(a) * 0.14 * s, 0.6 * s, Math.sin(a) * 0.14 * s);
              frond.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
              frond.castShadow = true;
              tree.add(frond);
            }
          } else {
            // Multi-cluster stylized medieval oak
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s, 0.075 * s, 0.34 * s, 6), darkWoodMat);
            trunk.position.y = 0.17 * s;
            trunk.castShadow = true;
            tree.add(trunk);
            const clusters = [
              [0, 0.42, 0, 0.21, leafMatA],
              [0.09, 0.38, 0.07, 0.15, leafMatB],
              [-0.08, 0.4, -0.06, 0.15, leafMatA],
              [0.02, 0.54, -0.02, 0.14, leafMatB],
            ];
            for (const [bx, by, bz, br, mat] of clusters) {
              const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(br * s, 0), mat);
              foliage.position.set(bx * s, by * s, bz * s);
              foliage.rotation.set(r() * 3, r() * 3, 0);
              foliage.castShadow = foliage.receiveShadow = true;
              tree.add(foliage);
            }
          }
          g.add(tree);
        }
        scene.add(g);
        propAnchors.push({ type: themeKey === 'snow' ? 'tree_pine' : 'tree_oak', group: g });
      }

      /* --- Ruined Stone Pillars (P) --- */
      if (c === 'P') {
        const g = new THREE.Group();
        g.position.set(cx, gy, cz);
        const h = 0.52 + r() * 0.34;
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.3), trimStoneMat);
        plinth.position.set(-0.22, 0.04, -0.22);
        plinth.castShadow = plinth.receiveShadow = true;
        g.add(plinth);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, h, 10), trimStoneMat);
        shaft.position.set(-0.22, 0.08 + h / 2, -0.22);
        shaft.castShadow = shaft.receiveShadow = true;
        g.add(shaft);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.32), wallMat);
        cap.position.set(-0.22, 0.08 + h + 0.04, -0.22);
        cap.castShadow = true;
        g.add(cap);
        // Fallen broken drum on opposite corner
        const fallen = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.24, 8), trimStoneMat);
        fallen.position.set(0.24, 0.09, 0.2);
        fallen.rotation.set(0.2, r() * 2, 1.48);
        fallen.castShadow = true;
        g.add(fallen);

        scene.add(g);
        propAnchors.push({ type: 'pillar', group: g });
      }

      /* --- Royal Throne (G): stepped dais, carpet runner, gilded throne, flanking braziers --- */
      if (c === 'G') {
        const g = new THREE.Group();
        g.position.set(cx, gy, cz);

        const dais = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.92), trimStoneMat);
        dais.position.y = 0.04;
        dais.receiveShadow = true;
        g.add(dais);

        const carpet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.96), velvetMat);
        carpet.position.set(0, 0.085, 0.04);
        g.add(carpet);

        const back = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.1), goldMat);
        back.position.set(0, 0.47, -0.34);
        back.castShadow = true;
        g.add(back);

        const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), velvetMat);
        crest.position.set(0, 0.88, -0.34);
        g.add(crest);

        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.32), velvetMat);
        seat.position.set(0, 0.15, -0.18);
        seat.castShadow = true;
        g.add(seat);

        // Twin braziers with flickering embers
        for (const bx of [-0.36, 0.36]) {
          const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.05, 0.22, 6), goldMat);
          bowl.position.set(bx, 0.19, -0.28);
          bowl.castShadow = true;
          g.add(bowl);
          const flame = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.16, 5), flameMat);
          flame.position.set(bx, 0.36, -0.28);
          g.add(flame);
          flickeringFlames.push({ mesh: flame, baseY: 0.36, phase: bx * 10 });
        }

        scene.add(g);
        propAnchors.push({ type: 'throne', group: g });
      }
    }
  }

  // Asynchronous external GLB prop override pass (non-blocking)
  const uniqueTypes = [...new Set(propAnchors.map((a) => a.type))];
  uniqueTypes.forEach((type) => {
    tryLoadPropGlb(type).then((glbModel) => {
      if (!glbModel) return;
      for (const anchor of propAnchors) {
        if (anchor.type !== type || !anchor.group.parent) continue;
        while (anchor.group.children.length) anchor.group.remove(anchor.group.children[0]);
        anchor.group.add(glbModel.clone(true));
      }
    });
  });

  return {
    update(t) {
      // Animate war banners waving in the wind
      for (const f of animatedFlags) {
        const pos = f.mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const lx = pos.getX(i);
          pos.setZ(i, Math.sin(t * 5.2 + f.phase - lx * 9) * 0.055 * (lx / 0.38));
        }
        pos.needsUpdate = true;
      }
      // Flicker throne braziers
      for (const fl of flickeringFlames) {
        const s = 0.88 + Math.sin(t * 14 + fl.phase) * 0.16;
        fl.mesh.scale.set(1, s, 1);
        fl.mesh.position.y = fl.baseY + (s - 1) * 0.05;
      }
    },
  };
}
