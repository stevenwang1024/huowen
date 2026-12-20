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

/* Build a jagged, angular, stratified mountain rock spire geometry with steep-cliff vs ridge-ledge vertex colors */
function buildCragPeakGeo(radius, height, radialSegs, heightSegs, seedFn, themeKey) {
  const geo = new THREE.ConeGeometry(radius, height, radialSegs, heightSegs, false);
  geo.translate(0, height * 0.5, 0);
  const nonIndexed = geo.toNonIndexed();
  geo.dispose();

  const pos = nonIndexed.attributes.position;
  // Displace vertices deterministically into angular rock ridges & stepped strata shelves
  const ridgeAngles = [seedFn() * Math.PI * 2, seedFn() * Math.PI * 2, seedFn() * Math.PI * 2];
  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);
    const t = Math.max(0, Math.min(1, vy / height));
    const ang = Math.atan2(vz, vx);
    const rad = Math.hypot(vx, vz);

    if (rad > 0.001) {
      // Sharp folded mountain spines + stepped rock strata ledges
      const spine =
        0.18 * Math.cos(ang * 3 + ridgeAngles[0]) +
        0.12 * Math.sin(ang * 5 + ridgeAngles[1]) +
        0.08 * Math.cos(t * Math.PI * 5 + ang * 2 + ridgeAngles[2]);
      const terrace = Math.sin(t * Math.PI * 4) * 0.055 * (1 - t);
      const scaleR = Math.max(0.45, 1 + (spine + terrace) * (0.4 + 0.6 * (1 - t)));
      vx *= scaleR;
      vz *= scaleR;
    } else if (t > 0.95) {
      // Slightly asymmetrical sharp peak crest
      vx += (seedFn() - 0.5) * 0.08;
      vz += (seedFn() - 0.5) * 0.08;
    }
    pos.setXYZ(i, vx, vy, vz);
  }

  nonIndexed.computeVertexNormals();
  const norm = nonIndexed.attributes.normal;
  const colors = new Float32Array(pos.count * 3);

  // Theme rock strata palettes (deep slate cliff faces, warm granite mid-ledges, crisp snow dusting only on gentle high crests)
  const darkRock =
    themeKey === 'desert'
      ? new THREE.Color(0x7a5738)
      : themeKey === 'castle'
        ? new THREE.Color(0x413c46)
        : themeKey === 'snow'
          ? new THREE.Color(0x475361)
          : new THREE.Color(0x464d54);
  const midRock =
    themeKey === 'desert'
      ? new THREE.Color(0xb28352)
      : themeKey === 'snow'
        ? new THREE.Color(0x6d7987)
        : new THREE.Color(0x6d6a62);
  const ridgeCap =
    themeKey === 'desert'
      ? new THREE.Color(0xd1ab77)
      : themeKey === 'castle'
        ? new THREE.Color(0x7a7178)
        : new THREE.Color(0xdce6ef);

  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i);
    const ny = norm.getY(i);
    const t = Math.max(0, Math.min(1, vy / height));

    // Stratified rock banding along height
    const band = Math.sin(t * Math.PI * 6) * 0.5 + 0.5;
    tmp.copy(darkRock).lerp(midRock, 0.25 + band * 0.55);

    // Steep rock faces stay deep angular slate; only gentle upward-facing upper facets get snow/light ridge dusting
    const snowAllow = themeKey === 'snow' ? 0.42 : themeKey === 'grass' || themeKey === 'ford' ? 0.62 : 0.72;
    if (t > snowAllow && ny > 0.44) {
      const dust = Math.min(1, ((t - snowAllow) / (1 - snowAllow)) * ((ny - 0.42) / 0.4));
      tmp.lerp(ridgeCap, dust * (themeKey === 'snow' ? 0.92 : 0.62));
    }

    // Subtle ambient occlusion near the mountain base
    const ao = 0.74 + 0.26 * Math.min(1, t * 2.2);
    colors[i * 3] = tmp.r * ao;
    colors[i * 3 + 1] = tmp.g * ao;
    colors[i * 3 + 2] = tmp.b * ao;
  }

  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIndexed;
}

export function buildProps3D(scene, pickTargets) {
  const cols = ctxState.COLS;
  const rows = ctxState.ROWS;
  const themeKey = ctxState.CH.theme || 'grass';
  const th = THEME[themeKey] || THEME.grass;
  const r = rng(17 + ctxState.CHI * 97);

  const wallSet = getPBRSet('wall', 512);
  const woodSet = getPBRSet('wood', 512);
  const roofSet = getPBRSet('roof', 512);
  const stoneSet = getPBRSet('stone', 512);
  const rockSet = getPBRSet('rock', 512);

  // Warm dressed sandstone / limestone masonry for castle walls & bastions
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallSet.map,
    normalMap: wallSet.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: wallSet.roughnessMap,
    color: themeKey === 'castle' ? 0xd2c4b4 : themeKey === 'desert' ? 0xe5cca0 : 0xebe0cc,
    roughness: 0.84,
    metalness: 0.05,
  });
  const trimStoneMat = new THREE.MeshStandardMaterial({
    map: stoneSet.map,
    normalMap: stoneSet.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    color: themeKey === 'desert' ? 0xd4ad76 : themeKey === 'castle' ? 0xb7a696 : 0xc6baa4,
    roughness: 0.8,
    metalness: 0.06,
  });
  const darkSlitMat = new THREE.MeshStandardMaterial({
    color: 0x221b18,
    roughness: 0.95,
  });
  const mountainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    normalMap: rockSet.normalMap,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughnessMap: rockSet.roughnessMap,
    roughness: 0.9,
    metalness: 0.04,
    flatShading: true,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodSet.map,
    normalMap: woodSet.normalMap,
    roughnessMap: woodSet.roughnessMap,
    roughness: 0.82,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: woodSet.map,
    color: 0x5c3d24,
    roughness: 0.88,
  });
  const charWoodMat = new THREE.MeshStandardMaterial({
    color: 0x2b2320,
    roughness: 0.96,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    color: 0xf4e8ce,
    roughness: 0.9,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofSet.map,
    normalMap: roofSet.normalMap,
    roughnessMap: roofSet.roughnessMap,
    color: themeKey === 'snow' ? 0xc86048 : 0xd85c40,
    roughness: 0.7,
  });
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0xffdf8a,
    emissive: 0xffa430,
    emissiveIntensity: 1.55,
    roughness: 0.25,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe2b84c,
    roughness: 0.28,
    metalness: 0.85,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x454952,
    roughness: 0.45,
    metalness: 0.72,
  });
  const velvetMat = new THREE.MeshStandardMaterial({
    color: 0x94202e,
    roughness: 0.78,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    color: themeKey === 'castle' || themeKey === 'ford' ? 0xc2382c : 0x3266b4,
    roughness: 0.68,
    side: THREE.DoubleSide,
  });
  const snowCapMat = new THREE.MeshStandardMaterial({
    color: 0xf0f6fc,
    roughness: 0.72,
  });
  const leafMatA = new THREE.MeshStandardMaterial({ color: th.leaf[0], roughness: 0.85, flatShading: true });
  const leafMatB = new THREE.MeshStandardMaterial({ color: th.leaf[1], roughness: 0.8, flatShading: true });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb242 });
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff5a22 });

  const animatedFlags = [];
  const flickeringFlames = [];
  const torchLights = [];
  const propAnchors = [];
  const tileGroups = new Map(); // `${x},${y}` -> THREE.Group for dynamic tile updates (V->R, C->c)

  let lightBudget = 6; // Cap PointLights per map so framerate stays locked at 60fps
  const addTorchLight = (parent, lx, ly, lz, intensity = 1.9, distance = 5.2) => {
    if (lightBudget <= 0) return null;
    lightBudget--;
    const pl = new THREE.PointLight(0xffa448, intensity, distance, 1.8);
    pl.position.set(lx, ly, lz);
    parent.add(pl);
    torchLights.push({ light: pl, base: intensity, phase: lx * 3.1 + lz * 4.7 });
    return pl;
  };

  const isWall = (x, y) => inb(x, y) && ctxState.MAP[y][x] === '#';
  const isMtn = (x, y) => inb(x, y) && ctxState.MAP[y][x] === 'M';

  const buildVillageMesh = (cx, cz, gy) => {
    const g = new THREE.Group();
    g.position.set(cx, gy, cz);

    const walls = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.34, 0.44), plasterMat);
    walls.position.set(0, 0.17, -0.16);
    walls.castShadow = walls.receiveShadow = true;
    g.add(walls);

    for (const sx of [-0.29, 0, 0.29]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.35, 0.46), darkWoodMat);
      beam.position.set(sx, 0.17, -0.16);
      g.add(beam);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.035, 0.46), darkWoodMat);
    cross.position.set(0, 0.2, -0.16);
    g.add(cross);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.49, 0.34, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.05, 1, 0.8);
    roof.position.set(0, 0.5, -0.16);
    roof.castShadow = true;
    g.add(roof);

    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.1), wallMat);
    chim.position.set(0.16, 0.56, -0.24);
    chim.castShadow = true;
    g.add(chim);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.04), darkWoodMat);
    door.position.set(0, 0.1, 0.06);
    g.add(door);

    for (const wx of [-0.17, 0.17]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.04), warmWinMat);
      win.position.set(wx, 0.19, 0.06);
      g.add(win);
    }

    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.03, 8), trimStoneMat);
    yard.position.set(0, 0.015, 0.24);
    yard.receiveShadow = true;
    g.add(yard);

    return g;
  };

  const buildRuinsMesh = (cx, cz, gy) => {
    const g = new THREE.Group();
    g.position.set(cx, gy, cz);
    const ash = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.04, 8), charWoodMat);
    ash.position.set(0, 0.02, -0.1);
    g.add(ash);
    for (const [bx, by, bz, rz] of [
      [-0.22, 0.12, -0.22, 0.18],
      [0.2, 0.1, -0.18, -0.35],
      [0.02, 0.07, -0.04, 1.32],
    ]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.28, 0.07), charWoodMat);
      beam.position.set(bx, by, bz);
      beam.rotation.z = rz;
      beam.castShadow = true;
      g.add(beam);
    }
    const ember = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.14, 5), emberMat);
    ember.position.set(0, 0.09, -0.12);
    g.add(ember);
    flickeringFlames.push({ mesh: ember, baseY: 0.09, phase: cx * 7 + cz * 5 });
    return g;
  };

  const buildChestMesh = (cx, cz, gy, opened) => {
    const g = new THREE.Group();
    g.position.set(cx, gy, cz);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.44), trimStoneMat);
    plinth.position.y = 0.025;
    plinth.receiveShadow = true;
    g.add(plinth);

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.28), woodMat);
    base.position.y = 0.14;
    base.castShadow = true;
    g.add(base);

    // Gold/iron trim straps
    for (const sx of [-0.15, 0.15]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.21, 0.3), opened ? ironMat : goldMat);
      strap.position.set(sx, 0.14, 0);
      g.add(strap);
    }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.04), goldMat);
    lock.position.set(0, 0.18, 0.15);
    g.add(lock);

    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.24, -0.14);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.09, 0.29), woodMat);
    lid.position.set(0, 0.045, 0.14);
    lid.castShadow = true;
    lidPivot.add(lid);
    if (opened) {
      lidPivot.rotation.x = -1.25;
    } else {
      const shimmer = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), warmWinMat);
      shimmer.position.set(0, 0.36, 0);
      g.add(shimmer);
      flickeringFlames.push({ mesh: shimmer, baseY: 0.36, phase: cx * 4 + cz * 9 });
    }
    g.add(lidPivot);
    return g;
  };

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const c = ctxState.MAP[y][x];
      const cx = x + 0.5;
      const cz = y + 0.5;
      const gy = Math.max(0, H(cx, cz));

      /* --- Mountain Ridges (M): Layered angular faceted rock crags (no round cloud balls!) --- */
      if (c === 'M') {
        const g = new THREE.Group();
        const neighM =
          (isMtn(x - 1, y) ? 1 : 0) +
          (isMtn(x + 1, y) ? 1 : 0) +
          (isMtn(x, y - 1) ? 1 : 0) +
          (isMtn(x, y + 1) ? 1 : 0);
        const coreScale = neighM >= 3 ? 1.32 : neighM >= 2 ? 1.12 : 0.88;
        const baseY = Math.max(0, gy - 0.12);
        g.position.set(cx, baseY, cz);

        // Primary angular spire
        const mainH = (0.98 + r() * 0.45) * coreScale;
        const mainR = 0.56 + r() * 0.14;
        const mainGeo = buildCragPeakGeo(mainR, mainH, 6, 4, r, themeKey);
        const mainPeak = new THREE.Mesh(mainGeo, mountainMat);
        mainPeak.rotation.y = r() * Math.PI * 2;
        mainPeak.scale.set(1.0 + (r() - 0.5) * 0.25, 1, 0.85 + r() * 0.3);
        mainPeak.castShadow = mainPeak.receiveShadow = true;
        g.add(mainPeak);

        // 2 flanking angular shoulder crags to create overlapping layered ridges
        const shoulders = [
          [0.24 + r() * 0.12, -0.2 + (r() - 0.5) * 0.16, 0.58 + r() * 0.22, 0.36 + r() * 0.1],
          [-0.26 - r() * 0.1, 0.2 + (r() - 0.5) * 0.16, 0.48 + r() * 0.24, 0.34 + r() * 0.1],
        ];
        for (const [ox, oz, sh, sr] of shoulders) {
          const subGeo = buildCragPeakGeo(sr, sh * coreScale, 5, 3, r, themeKey);
          const sub = new THREE.Mesh(subGeo, mountainMat);
          sub.position.set(ox, -0.05, oz);
          sub.rotation.y = r() * Math.PI * 2;
          sub.castShadow = sub.receiveShadow = true;
          g.add(sub);
        }

        scene.add(g);
        propAnchors.push({ type: 'mountain', group: g });
      }

      /* --- Warm Stone Castle Walls (#): chamfered stone plinth, crenellations, turrets & wall torches --- */
      if (c === '#') {
        const g = new THREE.Group();
        g.position.set(cx, 0, cz);

        // Battered lower stone plinth
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.18, 1.04), trimStoneMat);
        plinth.position.y = 0.09;
        plinth.castShadow = plinth.receiveShadow = true;
        g.add(plinth);

        const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.84, 1.0), wallMat);
        body.position.y = 0.54;
        body.castShadow = body.receiveShadow = true;
        g.add(body);
        pickTargets.push(body);

        // Warm stone cornice molding
        const rim = new THREE.Mesh(new THREE.BoxGeometry(1.07, 0.09, 1.07), trimStoneMat);
        rim.position.y = 0.96;
        rim.castShadow = rim.receiveShadow = true;
        g.add(rim);

        const edges = [
          [!isWall(x, y - 1), 0, -0.42, 0],
          [!isWall(x, y + 1), 0, 0.42, Math.PI],
          [!isWall(x - 1, y), -0.42, 0, Math.PI / 2],
          [!isWall(x + 1, y), 0.42, 0, -Math.PI / 2],
        ];
        const exposedEdges = edges.filter((e) => e[0]);
        for (const [, ox, oz] of exposedEdges) {
          const horiz = oz !== 0;
          // Recessed dark arrow slit
          const slit = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 0.08 : 0.04, 0.24, horiz ? 0.04 : 0.08), darkSlitMat);
          slit.position.set(horiz ? 0 : ox * 1.18, 0.58, horiz ? oz * 1.18 : 0);
          g.add(slit);

          // Crenellation merlons with capstone bevels
          for (const s of [-0.28, 0.28]) {
            const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.18), wallMat);
            merlon.position.set(horiz ? s : ox, 1.12, horiz ? oz : s);
            if (!horiz) merlon.rotation.y = Math.PI / 2;
            merlon.castShadow = true;
            g.add(merlon);
            const cap = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.045, 0.21), trimStoneMat);
            cap.position.set(horiz ? s : ox, 1.25, horiz ? oz : s);
            if (!horiz) cap.rotation.y = Math.PI / 2;
            g.add(cap);
          }
        }

        // Corner bastion turret + warm flickering torch sconce
        if (exposedEdges.length >= 2 && (x + y) % 2 === 0) {
          const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.39, 1.42, 8), wallMat);
          turret.position.y = 0.71;
          turret.castShadow = turret.receiveShadow = true;
          g.add(turret);
          const corbel = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.34, 0.12, 8), trimStoneMat);
          corbel.position.y = 1.44;
          g.add(corbel);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(0.43, 0.44, 8), roofMat);
          cap.position.y = 1.72;
          cap.castShadow = true;
          g.add(cap);
        } else if (exposedEdges.length >= 1 && (x * 3 + y * 5) % 4 === 0) {
          // Wall torch sconce on exposed southern/front masonry
          const [, ox, oz] = exposedEdges[0];
          const sconce = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.22, 5), ironMat);
          sconce.position.set(ox * 1.28, 0.74, oz * 1.28);
          g.add(sconce);
          const flame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 5), flameMat);
          flame.position.set(ox * 1.28, 0.91, oz * 1.28);
          g.add(flame);
          flickeringFlames.push({ mesh: flame, baseY: 0.91, phase: x * 5.1 + y * 3.7 });
          addTorchLight(g, ox * 1.45, 1.02, oz * 1.45, themeKey === 'castle' ? 2.6 : 1.7, 5.5);
        }

        scene.add(g);
        propAnchors.push({ type: 'wall', group: g });
      }

      /* --- Stone Arch Bridge (B) --- */
      if (c === 'B') {
        const g = new THREE.Group();
        g.position.set(cx, 0, cz);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 1.06), woodMat);
        deck.position.y = 0.07;
        deck.castShadow = deck.receiveShadow = true;
        g.add(deck);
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
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.22), wallMat);
          pier.position.set(sx, -0.1, 0);
          g.add(pier);
        }
        scene.add(g);
        propAnchors.push({ type: 'bridge', group: g });
      }

      /* --- Forts / Watchtowers (T): warm stone keep, torch brazier & fluttering war banner --- */
      if (c === 'T') {
        const g = new THREE.Group();
        g.position.set(cx, gy, cz);

        const base = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.16, 0.84), trimStoneMat);
        base.position.y = 0.08;
        base.receiveShadow = true;
        g.add(base);

        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 0.74, 8), wallMat);
        tower.position.set(0, 0.47, -0.18);
        tower.castShadow = tower.receiveShadow = true;
        g.add(tower);

        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.14, 8), trimStoneMat);
        crown.position.set(0, 0.88, -0.18);
        crown.castShadow = true;
        g.add(crown);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.11), wallMat);
          b.position.set(Math.cos(a) * 0.29, 1.0, -0.18 + Math.sin(a) * 0.29);
          b.castShadow = true;
          g.add(b);
        }

        const gate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.08), darkWoodMat);
        gate.position.set(0, 0.22, 0.12);
        g.add(gate);

        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.15, 0.06), warmWinMat);
        slit.position.set(0, 0.56, 0.11);
        g.add(slit);

        // Watchtower brazier flame + warm point light
        const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.14, 6), ironMat);
        brazier.position.set(-0.24, 0.24, 0.22);
        g.add(brazier);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.15, 5), flameMat);
        flame.position.set(-0.24, 0.36, 0.22);
        g.add(flame);
        flickeringFlames.push({ mesh: flame, baseY: 0.36, phase: x * 3 + y * 7 });
        addTorchLight(g, -0.24, 0.58, 0.22, 1.85, 5.2);

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.62, 6), darkWoodMat);
        pole.position.set(0.18, 1.26, -0.18);
        g.add(pole);

        const flagGeo = new THREE.PlaneGeometry(0.38, 0.2, 6, 2);
        flagGeo.translate(0.19, 0, 0);
        const flag = new THREE.Mesh(flagGeo, bannerMat);
        flag.position.set(0.18, 1.44, -0.18);
        flag.castShadow = true;
        g.add(flag);
        animatedFlags.push({ mesh: flag, phase: x * 1.7 + y * 2.3 });

        scene.add(g);
        propAnchors.push({ type: 'tower', group: g });
      }

      /* --- Villages (V) & Burned Ruins (R) --- */
      if (c === 'V') {
        const g = buildVillageMesh(cx, cz, gy);
        scene.add(g);
        tileGroups.set(`${x},${y}`, g);
        propAnchors.push({ type: 'house', group: g });
      }
      if (c === 'R') {
        const g = buildRuinsMesh(cx, cz, gy);
        scene.add(g);
        tileGroups.set(`${x},${y}`, g);
      }

      /* --- Treasure Chests (C / c) --- */
      if (c === 'C' || c === 'c') {
        const g = buildChestMesh(cx, cz, gy, c === 'c');
        scene.add(g);
        tileGroups.set(`${x},${y}`, g);
      }

      /* --- Forests (F) --- */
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
            // Multi-tiered realistic alpine spruce with flared trunk & frosted boughs
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.068 * s, 0.34 * s, 7), darkWoodMat);
            trunk.position.y = 0.17 * s;
            trunk.castShadow = true;
            tree.add(trunk);
            for (let tier = 0; tier < 4; tier++) {
              const rad = (0.27 - tier * 0.052) * s;
              const ht = (0.28 - tier * 0.028) * s;
              const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, ht, 8), tier % 2 ? leafMatA : leafMatB);
              cone.position.y = (0.3 + tier * 0.16) * s;
              cone.rotation.y = tier * 0.65 + r();
              cone.castShadow = cone.receiveShadow = true;
              tree.add(cone);
              const snow = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.74, ht * 0.42, 8), snowCapMat);
              snow.position.y = (0.38 + tier * 0.16) * s;
              snow.rotation.y = cone.rotation.y;
              tree.add(snow);
            }
          } else if (themeKey === 'desert') {
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * s, 0.062 * s, 0.68 * s, 7), woodMat);
            trunk.position.y = 0.34 * s;
            trunk.rotation.z = (r() - 0.5) * 0.22;
            trunk.castShadow = true;
            tree.add(trunk);
            for (let f = 0; f < 6; f++) {
              const a = (f / 6) * Math.PI * 2 + r();
              const frond = new THREE.Mesh(new THREE.ConeGeometry(0.08 * s, 0.4 * s, 5), f % 2 ? leafMatB : leafMatA);
              frond.position.set(Math.cos(a) * 0.15 * s, 0.66 * s, Math.sin(a) * 0.15 * s);
              frond.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
              frond.castShadow = true;
              tree.add(frond);
            }
          } else {
            // Layered sculpted broad-leaf White-Elm / Oak with visible bark branches & rich multi-cluster canopy
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.042 * s, 0.088 * s, 0.42 * s, 7), darkWoodMat);
            trunk.position.y = 0.21 * s;
            trunk.castShadow = true;
            tree.add(trunk);
            for (const bAng of [0.6, 2.7, 4.8]) {
              const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.016 * s, 0.032 * s, 0.26 * s, 5), darkWoodMat);
              limb.position.set(Math.cos(bAng) * 0.08 * s, 0.4 * s, Math.sin(bAng) * 0.08 * s);
              limb.rotation.z = -Math.cos(bAng) * 0.58;
              limb.rotation.x = Math.sin(bAng) * 0.58;
              tree.add(limb);
            }
            const clusters = [
              [0, 0.54, 0, 0.22, leafMatA],
              [0.13, 0.48, 0.08, 0.16, leafMatB],
              [-0.12, 0.5, -0.08, 0.17, leafMatA],
              [0.05, 0.66, -0.04, 0.15, leafMatB],
              [-0.06, 0.44, 0.11, 0.14, leafMatB],
              [0.09, 0.58, -0.1, 0.13, leafMatA],
            ];
            for (const [bx, by, bz, br, mat] of clusters) {
              const foliage = new THREE.Mesh(new THREE.IcosahedronGeometry(br * s, 1), mat);
              foliage.scale.set(1.12, 0.84, 1.08);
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
        const fallen = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.24, 8), trimStoneMat);
        fallen.position.set(0.24, 0.09, 0.2);
        fallen.rotation.set(0.2, r() * 2, 1.48);
        fallen.castShadow = true;
        g.add(fallen);

        scene.add(g);
        propAnchors.push({ type: 'pillar', group: g });
      }

      /* --- Royal Throne (G): stepped dais, carpet runner, gilded throne, flanking braziers + warm light --- */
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
        addTorchLight(g, 0, 0.75, -0.22, 2.5, 6.2);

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
    updateTileProp(x, y, newChar) {
      const key = `${x},${y}`;
      const old = tileGroups.get(key);
      if (old) {
        scene.remove(old);
        tileGroups.delete(key);
      }
      const cx = x + 0.5;
      const cz = y + 0.5;
      const gy = Math.max(0, H(cx, cz));
      let next = null;
      if (newChar === 'V') next = buildVillageMesh(cx, cz, gy);
      else if (newChar === 'R') next = buildRuinsMesh(cx, cz, gy);
      else if (newChar === 'C') next = buildChestMesh(cx, cz, gy, false);
      else if (newChar === 'c') next = buildChestMesh(cx, cz, gy, true);
      if (next) {
        scene.add(next);
        tileGroups.set(key, next);
      }
    },
    update(t) {
      for (const f of animatedFlags) {
        const pos = f.mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const lx = pos.getX(i);
          pos.setZ(i, Math.sin(t * 5.2 + f.phase - lx * 9) * 0.055 * (lx / 0.38));
        }
        pos.needsUpdate = true;
      }
      for (const fl of flickeringFlames) {
        const s = 0.88 + Math.sin(t * 14 + fl.phase) * 0.16;
        fl.mesh.scale.set(1, s, 1);
        fl.mesh.position.y = fl.baseY + (s - 1) * 0.05;
      }
      for (const tl of torchLights) {
        tl.light.intensity = tl.base * (0.9 + Math.sin(t * 11 + tl.phase) * 0.1 + Math.cos(t * 17 + tl.phase) * 0.06);
      }
    },
  };
}
