import * as THREE from 'three';
import { THEME } from '../../data/constants.js';
import { ctxState, inb, rng } from '../engine/state.js';
import { H, OUTER_PAD } from './terrain3d.js';
import { getPBRSet } from './pbrTextures.js';
import {
  getAnimeToonRamp,
  hasAnimePropGlb,
  loadAnimePropGlb,
  createCelFlameVFX,
  createWavingBannerMesh,
} from './animeFx.js';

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
  const ramp = getAnimeToonRamp();

  // Plan A Cel-Shaded Anime Masonry & Environmental Materials
  const wallMat = new THREE.MeshToonMaterial({
    map: wallSet.map,
    color: themeKey === 'castle' ? 0xdccfc0 : themeKey === 'desert' ? 0xf0d8aa : 0xf4ead8,
    gradientMap: ramp,
  });
  const trimStoneMat = new THREE.MeshToonMaterial({
    map: stoneSet.map,
    color: themeKey === 'desert' ? 0xdec08c : themeKey === 'castle' ? 0xc4b4a4 : 0xd4c8b4,
    gradientMap: ramp,
  });
  const darkSlitMat = new THREE.MeshToonMaterial({
    color: 0x26202a,
    gradientMap: ramp,
  });
  const mountainMat = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: ramp,
  });
  const woodMat = new THREE.MeshToonMaterial({
    map: woodSet.map,
    gradientMap: ramp,
  });
  const darkWoodMat = new THREE.MeshToonMaterial({
    map: woodSet.map,
    color: 0x725034,
    gradientMap: ramp,
  });
  const charWoodMat = new THREE.MeshToonMaterial({
    color: 0x362d32,
    gradientMap: ramp,
  });
  const plasterMat = new THREE.MeshToonMaterial({
    color: 0xfaeed6,
    gradientMap: ramp,
  });
  const roofMat = new THREE.MeshToonMaterial({
    map: roofSet.map,
    color: themeKey === 'snow' ? 0xd26850 : 0xe26246,
    gradientMap: ramp,
  });
  const warmWinMat = new THREE.MeshBasicMaterial({
    color: 0xffe494,
  });
  const goldMat = new THREE.MeshToonMaterial({
    color: 0xf0c654,
    gradientMap: ramp,
  });
  const ironMat = new THREE.MeshToonMaterial({
    color: 0x4e5462,
    gradientMap: ramp,
  });
  const velvetMat = new THREE.MeshToonMaterial({
    color: 0xb62838,
    gradientMap: ramp,
  });
  const snowCapMat = new THREE.MeshToonMaterial({
    color: 0xf4faff,
    gradientMap: ramp,
  });
  const leafMatA = new THREE.MeshToonMaterial({ color: th.leaf[0], gradientMap: ramp });
  const leafMatB = new THREE.MeshToonMaterial({ color: th.leaf[1], gradientMap: ramp });
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff6228 });

  const animatedFlags = [];
  const wavingBanners = [];
  const celFlames = [];
  const flickeringFlames = [];
  const torchLights = [];
  const tileGroups = new Map(); // `${x},${y}` -> THREE.Group for dynamic tile updates (V->R, C->c)
  let propsPending = 0;

  let lightBudget = 6; // Cap PointLights per map so framerate stays locked at 60fps
  const canAddLight = () => {
    if (lightBudget <= 0) return false;
    lightBudget--;
    return true;
  };
  const addTorchLight = (parent, lx, ly, lz, intensity = 1.9, distance = 5.2) => {
    if (!canAddLight()) return null;
    const pl = new THREE.PointLight(0xffa448, intensity, distance, 1.8);
    pl.position.set(lx, ly, lz);
    parent.add(pl);
    torchLights.push({ light: pl, base: intensity, phase: lx * 3.1 + lz * 4.7 });
    return pl;
  };

  const mountGlbProp = (parent, propId, targetHeight, pos = [0, 0, 0], rotY = 0, opts = {}) => {
    if (!hasAnimePropGlb(propId)) return false;
    propsPending++;
    loadAnimePropGlb(propId, targetHeight, { outlineFactor: opts.outlineFactor ?? 0.0014 })
      .then((obj) => {
        if (!obj || !parent.parent) return;
        obj.position.set(pos[0], pos[1], pos[2]);
        obj.rotation.y = rotY;
        if (opts.scale) obj.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
        if (opts.tint) {
          const tintCol = new THREE.Color(opts.tint);
          obj.traverse((ch) => {
            if (ch.isMesh && !ch.userData._isAnimeOutline && ch.material && ch.material.color) {
              ch.material = ch.material.clone();
              ch.material.color.lerp(tintCol, opts.tintMix ?? 0.35);
            }
          });
        }
        parent.add(obj);
      })
      .finally(() => {
        propsPending = Math.max(0, propsPending - 1);
      });
    return true;
  };

  const isWall = (x, y) => inb(x, y) && ctxState.MAP[y][x] === '#';
  const isMtn = (x, y) => inb(x, y) && ctxState.MAP[y][x] === 'M';
  const isWater = (x, y) => inb(x, y) && ctxState.MAP[y][x] === 'W';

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

        // Corner bastion turret -> REAL Meshy anime watchtower GLB (zero blocky red cones!)
        if (exposedEdges.length >= 2 && (x + y) % 2 === 0 && hasAnimePropGlb('prop_watchtower')) {
          mountGlbProp(g, 'prop_watchtower', 1.85, [0, 0.1, 0], (x + y) * 0.5);
        } else if (exposedEdges.length >= 1 && (x * 3 + y * 5) % 4 === 0) {
          // Wall torch sconce with Plan A GLSL swaying cel flame
          const [, ox, oz] = exposedEdges[0];
          const sconce = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.24, 6), ironMat);
          sconce.position.set(ox * 1.28, 0.74, oz * 1.28);
          g.add(sconce);
          const fx = createCelFlameVFX(0.32, canAddLight());
          fx.group.position.set(ox * 1.28, 0.86, oz * 1.28);
          g.add(fx.group);
          celFlames.push(fx);
        }

        scene.add(g);
      }

      /* --- Stone Arch Bridge (B): REAL Meshy anime stone bridge GLB! --- */
      if (c === 'B') {
        const g = new THREE.Group();
        g.position.set(cx, 0, cz);
        scene.add(g);
        const horizWater = isWater(x - 1, y) || isWater(x + 1, y);
        const bridgeRotY = horizWater ? Math.PI / 2 : 0;
        if (!mountGlbProp(g, 'prop_stone_bridge', 0.56, [0, -0.1, 0], bridgeRotY, { scale: [1.05, 0.92, 1.05] })) {
          const deck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 1.06), woodMat);
          deck.position.y = 0.07;
          deck.castShadow = deck.receiveShadow = true;
          g.add(deck);
        }
      }

      /* --- Forts / Watchtowers (T): REAL Meshy anime watchtower + brazier GLSL flame + waving banner! --- */
      if (c === 'T') {
        const g = new THREE.Group();
        g.position.set(cx, gy, cz);
        scene.add(g);

        const base = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.08, 0.88), trimStoneMat);
        base.position.y = 0.04;
        base.receiveShadow = true;
        g.add(base);

        if (mountGlbProp(g, 'prop_watchtower', 1.12, [0, 0.05, -0.34], 0.15)) {
          // Real Meshy brazier + GLSL cel flame beside the tower gate
          if (mountGlbProp(g, 'prop_brazier', 0.42, [-0.34, 0.06, 0.28], 0)) {
            const fx = createCelFlameVFX(0.34, canAddLight());
            fx.group.position.set(-0.34, 0.44, 0.28);
            g.add(fx.group);
            celFlames.push(fx);
          }
          // GLSL wind-waving heraldic banner
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.82, 6), darkWoodMat);
          pole.position.set(0.34, 0.45, 0.24);
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), goldMat);
          bar.rotation.z = Math.PI / 2;
          bar.position.set(0.34, 0.84, 0.24);
          const bCol = themeKey === 'castle' || themeKey === 'ford' ? '#c83434' : '#2d66c4';
          const banner = createWavingBannerMesh(0.28, 0.52, bCol, '#f4d06a');
          banner.mesh.position.set(0.34, 0.83, 0.24);
          g.add(pole, bar, banner.mesh);
          wavingBanners.push(banner);
        } else {
          const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 0.74, 8), wallMat);
          tower.position.set(0, 0.47, -0.18);
          tower.castShadow = tower.receiveShadow = true;
          g.add(tower);
        }
      }

      /* --- Villages (V) & Burned Ruins (R) --- */
      if (c === 'V') {
        const g = buildVillageMesh(cx, cz, gy);
        scene.add(g);
        tileGroups.set(`${x},${y}`, g);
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

      /* --- Walkable Forest / Thicket Tiles (F): Knee-high Fire Emblem Three Houses leafy thickets! ---
       * Dense low organic shrub clusters (height 0.18-0.28m, ~35% of unit height) with rich deep-green leaf shadow
       * so standing units are 100% clear from knees/waist up while thickets read unmistakably like FE3H!
       */
      if (c === 'F') {
        const g = new THREE.Group();
        g.position.set(cx, gy, cz);
        scene.add(g);

        const bushColDeep =
          themeKey === 'snow' ? 0x22463a : themeKey === 'desert' ? 0x4c682c : themeKey === 'castle' ? 0x233c2a : 0x274d2c;
        const bushColMid =
          themeKey === 'snow' ? 0x356452 : themeKey === 'desert' ? 0x6b8a3c : themeKey === 'castle' ? 0x34563a : 0x3a6e38;
        const bushColHi =
          themeKey === 'snow' ? 0x558874 : themeKey === 'desert' ? 0x8ea84e : themeKey === 'castle' ? 0x4e744e : 0x558e46;
        const matDeep = new THREE.MeshToonMaterial({ color: bushColDeep, gradientMap: ramp });
        const matMid = new THREE.MeshToonMaterial({ color: bushColMid, gradientMap: ramp });
        const matHi = new THREE.MeshToonMaterial({ color: bushColHi, gradientMap: ramp });
        const blossomMat = new THREE.MeshToonMaterial({
          color: themeKey === 'snow' ? 0xeef7ff : themeKey === 'desert' ? 0xf2d478 : 0xf4e8a4,
          gradientMap: ramp,
        });

        // Soft mossy soil shadow pad grounding the thicket patch
        const pad = new THREE.Mesh(
          new THREE.CircleGeometry(0.44, 12),
          new THREE.MeshBasicMaterial({ color: 0x162918, transparent: true, opacity: 0.34, depthWrite: false })
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = 0.012;
        g.add(pad);

        // Rich irregular cluster of 10 low squashed multi-tone shrub puffs (knee-high, leaving center clear for feet!)
        const shrubSpots = [
          [-0.28, -0.26, 0.16, 0.21, matDeep],
          [0.02, -0.32, 0.17, 0.23, matMid],
          [0.3, -0.24, 0.15, 0.2, matDeep],
          [-0.33, 0.04, 0.15, 0.19, matMid],
          [0.33, 0.06, 0.16, 0.21, matDeep],
          [-0.26, 0.29, 0.16, 0.19, matDeep],
          [0.06, 0.32, 0.15, 0.18, matMid],
          [0.29, 0.27, 0.14, 0.18, matMid],
          [-0.14, -0.24, 0.12, 0.24, matHi],
          [0.18, -0.2, 0.11, 0.23, matHi],
        ];
        for (let bi = 0; bi < shrubSpots.length; bi++) {
          const [ox, oz, rad, hTarget, mat] = shrubSpots[bi];
          const jx = ox + (r() - 0.5) * 0.06;
          const jz = oz + (r() - 0.5) * 0.06;
          const s = 0.86 + r() * 0.26;
          const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(rad * s, 1), mat);
          puff.scale.set(1.18, (hTarget / rad) * 0.78, 1.12);
          puff.position.set(jx, hTarget * 0.42 * s, jz);
          puff.rotation.set(r() * 0.5, r() * Math.PI, r() * 0.5);
          puff.castShadow = true;
          puff.receiveShadow = true;
          g.add(puff);

          if (r() < 0.32) {
            const dot = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), blossomMat);
            dot.position.set(jx + (r() - 0.5) * 0.08, hTarget * 0.78 * s, jz + (r() - 0.5) * 0.08);
            g.add(dot);
          }
        }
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
      }

      /* --- Royal Throne / Citadel Stronghold (G): REAL Meshy castle keep backdrop + flanking GLB braziers + GLSL flames! --- */
      if (c === 'G') {
        const g = new THREE.Group();
        g.position.set(cx, gy, cz);
        scene.add(g);

        const dais = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 0.94), trimStoneMat);
        dais.position.y = 0.04;
        dais.receiveShadow = true;
        g.add(dais);

        const carpet = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.024, 0.98), velvetMat);
        carpet.position.set(0, 0.088, 0.04);
        g.add(carpet);

        // Majestic real Meshy anime castle keep crowning the northern fortress wall behind the throne (zero unit obstruction!)
        mountGlbProp(g, 'prop_castle_keep', 3.15, [0, 0.15, -0.95], 0);

        // Twin ornate Meshy iron braziers + custom GLSL cel flames flanking the throne
        for (const bx of [-0.42, 0.42]) {
          mountGlbProp(g, 'prop_brazier', 0.56, [bx, 0.06, -0.32], 0);
          const fx = createCelFlameVFX(0.38, bx < 0 && canAddLight());
          fx.group.position.set(bx, 0.56, -0.32);
          g.add(fx.group);
          celFlames.push(fx);
        }
      }
    }
  }

  // === Seamless Outer Extended Natural Landscape (15-tile scenic cliff rim, distant pine woods, mountain spires & distant forts!) ===
  {
    const outerGrp = new THREE.Group();
    scene.add(outerGrp);
    const pad = OUTER_PAD;

    // 1. Dramatic perimeter & distant alpine cliff crags framing North, West & East flanks (leaving southern view open!)
    const cragCount = 46;
    for (let i = 0; i < cragCount; i++) {
      const side = i % 4;
      let ox;
      let oz;
      if (side === 0) {
        // North ridge wall (most majestic backdrop!)
        ox = -pad + 2 + r() * (cols + pad * 2 - 4);
        oz = -2.2 - r() * (pad - 3.5);
      } else if (side === 1) {
        // West highlands
        ox = -2.4 - r() * (pad - 3.5);
        oz = -4 + r() * (rows + 10);
      } else if (side === 2) {
        // East cliffs
        ox = cols + 2.4 + r() * (pad - 3.5);
        oz = -4 + r() * (rows + 10);
      } else {
        // Far southwest / southeast canyon cliff shoulders (keep direct south-center clear for camera!)
        ox = r() < 0.5 ? -3 - r() * (pad - 4) : cols + 3 + r() * (pad - 4);
        oz = rows + 2 + r() * (pad - 5);
      }
      // Don't drop rocks inside extended river channel
      if (oz >= 0 && oz < rows) {
        const tz = Math.max(0, Math.min(rows - 1, Math.floor(oz)));
        const edgeCh = ox < 0 ? ctxState.MAP[tz][0] : ox >= cols ? ctxState.MAP[tz][cols - 1] : '.';
        if (edgeCh === 'W' || edgeCh === 'B') continue;
      }

      const gy = H(ox, oz);
      const distOut = Math.hypot(
        ox < 0 ? -ox : ox > cols ? ox - cols : 0,
        oz < 0 ? -oz : oz > rows ? oz - rows : 0
      );
      const scaleH = 1.4 + distOut * 0.28 + r() * 1.6;
      const scaleR = 1.15 + distOut * 0.14 + r() * 0.9;
      const cragGeo = buildCragPeakGeo(scaleR, scaleH, 6, 4, r, themeKey);
      const crag = new THREE.Mesh(cragGeo, mountainMat);
      crag.position.set(ox, gy - 0.35, oz);
      crag.rotation.y = r() * Math.PI * 2;
      crag.scale.set(1.0 + r() * 0.5, 1, 0.85 + r() * 0.5);
      crag.receiveShadow = true;
      outerGrp.add(crag);
    }

    // 2. Distant cel-shaded pine forest groves dotting the outer rolling hillsides (adds lush Fire Emblem depth!)
    if (themeKey !== 'desert') {
      const outerTrees = hasAnimePropGlb('prop_pine_tree') ? 48 : 32;
      for (let i = 0; i < outerTrees; i++) {
        const side = i % 3;
        let ox;
        let oz;
        if (side === 0) {
          ox = -8 + r() * (cols + 16);
          oz = -1.2 - r() * 8.5;
        } else if (side === 1) {
          ox = -1.2 - r() * 8.5;
          oz = -2 + r() * (rows + 5);
        } else {
          ox = cols + 1.2 + r() * 8.5;
          oz = -2 + r() * (rows + 5);
        }
        if (oz >= 0 && oz < rows) {
          const tz = Math.max(0, Math.min(rows - 1, Math.floor(oz)));
          const edgeCh = ox < 0 ? ctxState.MAP[tz][0] : ox >= cols ? ctxState.MAP[tz][cols - 1] : '.';
          if (edgeCh === 'W' || edgeCh === 'B') continue;
        }
        const gy = H(ox, oz);
        if (gy < -0.15) continue;
        const thH = 1.15 + r() * 0.85;
        if (hasAnimePropGlb('prop_pine_tree')) {
          mountGlbProp(
            outerGrp,
            'prop_pine_tree',
            thH,
            [ox, gy - 0.05, oz],
            r() * Math.PI * 2,
            themeKey === 'snow' ? { tint: '#d8f0ff', tintMix: 0.44, outlineFactor: 0.001 } : { outlineFactor: 0.001 }
          );
        }
      }
    }

    // 3. Distant horizon fortress / ancient watchtower silhouettes perched on outer cliffs!
    const landmarks = [
      [-6.5, -5.8, 'prop_watchtower', 3.4, 0.4],
      [cols + 6.2, -5.2, 'prop_castle_keep', 4.6, -0.35],
      [cols * 0.48, -9.8, 'prop_watchtower', 3.8, 0.1],
    ];
    for (const [lx, lz, pid, lh, rot] of landmarks) {
      if (hasAnimePropGlb(pid)) {
        const ly = H(lx, lz);
        mountGlbProp(outerGrp, pid, lh, [lx, ly - 0.15, lz], rot, { outlineFactor: 0.0009 });
      }
    }
  }

  return {
    get propsPending() {
      return propsPending;
    },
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
    update(t, dt = 0.016) {
      for (const f of animatedFlags) {
        const pos = f.mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const lx = pos.getX(i);
          pos.setZ(i, Math.sin(t * 5.2 + f.phase - lx * 9) * 0.055 * (lx / 0.38));
        }
        pos.needsUpdate = true;
      }
      for (const b of wavingBanners) {
        b.update(t);
      }
      for (const cf of celFlames) {
        cf.update(t, dt);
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
