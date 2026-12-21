import * as THREE from 'three';
import { H } from './terrain3d.js';

/* Build a tapered volumetric 3D Crescent Sword-Slash Ribbon geometry (FE: Three Houses iconic sweeping blade arc!) */
function buildCrescentRibbonGeo(innerR, outerR, arcAngle, segs = 28) {
  const geo = new THREE.BufferGeometry();
  const verts = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = -arcAngle * 0.5 + u * arcAngle;
    // Taper ribbon width gracefully to razor-sharp tips at head & tail
    const taper = Math.sin(u * Math.PI);
    const widthBoost = 0.25 + 0.75 * Math.pow(taper, 0.65);
    const rOut = innerR + (outerR - innerR) * widthBoost;
    const rIn = innerR + (outerR - innerR) * (1 - widthBoost) * 0.22;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Gentle 3D sculptural wave in Y so the slash catches dynamic perspective
    const waveY = Math.sin(u * Math.PI) * 0.06;
    verts.push(ca * rIn, waveY * 0.3, sa * rIn);
    verts.push(ca * rOut, waveY, sa * rOut);
    uvs.push(u, 0);
    uvs.push(u, 1);
    if (i < segs) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* Fire Emblem Signature Low-Angle 3D Combat Close-Up Camera & Cinematic Weapon Ribbon VFX */
export class CombatCamera3D {
  constructor(scene) {
    this.scene = scene;
    this.active = false;
    this.blend = 0; // 0 = tactical overhead, 1 = cinematic low-angle 3D duel framing
    this.duelPos = new THREE.Vector3();
    this.duelLook = new THREE.Vector3();
    this.duelTime = 0;
    this.duelIds = null;
    this.sideVec = new THREE.Vector3(1, 0, 0);
    this.vfx = [];
  }

  enterDuel(attacker, defender) {
    const ax = attacker.x + 0.5;
    const az = attacker.y + 0.5;
    const dx = defender.x + 0.5;
    const dz = defender.y + 0.5;
    const ay = Math.max(0, H(ax, az));
    const dy = Math.max(0, H(dx, dz));

    const mid = new THREE.Vector3((ax + dx) / 2, (ay + dy) / 2 + 0.62, (az + dz) / 2);
    const dir = new THREE.Vector3(dx - ax, 0, dz - az);
    const dist = Math.max(1, dir.length());
    if (dir.lengthSq() < 0.001) dir.set(1, 0, 0);
    dir.normalize();

    // Epic low-angle Three Houses over-the-shoulder / side-angle framing showing real sky, trees, ruins & both full-body 3D fighters!
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    this.sideVec.copy(side);
    const camDist = 2.75 + Math.min(2.1, dist * 0.58);
    const camPos = mid
      .clone()
      .addScaledVector(side, camDist * 0.92)
      .addScaledVector(dir, -camDist * 0.42);
    // Low heroic eye-level camera (~1.05m above ground) so combatants look tall and dramatic against the sky!
    camPos.y = Math.max(ay, dy) + 1.02 + Math.min(0.45, dist * 0.1);

    this.duelPos.copy(camPos);
    this.duelLook.copy(mid);
    this.duelTime = 0;
    this.duelIds = new Set([attacker.id, defender.id]);
    this.active = true;
  }

  exitDuel() {
    this.active = false;
  }

  /* Subtle warm footstep dust puff kicked up along tactical march paths */
  spawnFootstepDust3D(wx, wz) {
    const wy = Math.max(0, H(wx, wz)) + 0.04;
    const grp = new THREE.Group();
    grp.position.set(wx, wy, wz);
    const puffs = [];
    const geo = new THREE.IcosahedronGeometry(0.055, 0);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 ? 0xe5dac2 : 0xcabca0,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      const a = (i / 4) * Math.PI * 2 + Math.random() * 0.8;
      const spd = 0.25 + Math.random() * 0.35;
      m.position.set(Math.cos(a) * 0.08, 0.02, Math.sin(a) * 0.08);
      grp.add(m);
      puffs.push({ mesh: m, mat, vx: Math.cos(a) * spd, vy: 0.35 + Math.random() * 0.25, vz: Math.sin(a) * spd });
    }
    this.scene.add(grp);
    this.vfx.push({
      mesh: grp,
      t: 0,
      life: 0.34,
      update: (dt, k) => {
        for (const p of puffs) {
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.vy *= 0.92;
          p.mesh.scale.setScalar(0.8 + k * 1.45);
          p.mat.opacity = 0.56 * (1 - k * k);
        }
      },
    });
  }

  /* Signature Fire Emblem 3D Blazing Crescent Sword Slash Ribbon Trail (pure white core + luminous cyan/gold outer aura!) */
  spawnSlash3D(tx, tz, colorHex = 0x9edcff, scale = 1.0, yawAngle = null) {
    const ty = Math.max(0, H(tx, tz)) + 0.68;
    const grp = new THREE.Group();
    grp.position.set(tx, ty, tz);
    grp.rotation.order = 'YXZ';
    const baseYaw = yawAngle != null ? yawAngle : Math.random() * Math.PI * 2;
    grp.rotation.set((Math.random() - 0.5) * 0.32, baseYaw, (Math.random() - 0.5) * 0.42);

    // Outer luminous colored crescent ribbon
    const outerGeo = buildCrescentRibbonGeo(0.32 * scale, 1.18 * scale, Math.PI * 1.18, 28);
    const outerMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outerRibbon = new THREE.Mesh(outerGeo, outerMat);

    // Blazing pure white inner sword-edge ribbon core (matches FE3H bright white slash trail!)
    const coreGeo = buildCrescentRibbonGeo(0.58 * scale, 1.12 * scale, Math.PI * 1.06, 26);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreRibbon = new THREE.Mesh(coreGeo, coreMat);
    coreRibbon.position.y = 0.01;

    grp.add(outerRibbon, coreRibbon);
    this.scene.add(grp);

    this.vfx.push({
      mesh: grp,
      t: 0,
      life: 0.42,
      update: (dt, k) => {
        grp.rotation.y += dt * 7.8;
        const grow = 0.72 + Math.sin(Math.min(1, k * 2.2) * Math.PI * 0.5) * 0.48;
        grp.scale.set(grow, 1.0, grow);
        const fade = k < 0.25 ? 1 : Math.max(0, 1 - Math.pow((k - 0.25) / 0.75, 1.6));
        outerMat.opacity = 0.88 * fade;
        coreMat.opacity = 0.98 * fade;
      },
    });
  }

  /* Lance Spiral Piercing Wind Cone VFX */
  spawnLanceSpiral3D(ax, az, tx, tz, colorHex = 0x9cf0d4) {
    const ay = Math.max(0, H(ax, az)) + 0.68;
    const ty = Math.max(0, H(tx, tz)) + 0.68;
    const grp = new THREE.Group();
    grp.position.set((ax + tx) * 0.5, (ay + ty) * 0.5, (az + tz) * 0.5);
    grp.lookAt(tx, ty, tz);

    const coneGeo = new THREE.ConeGeometry(0.38, 1.45, 16, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const cone = new THREE.Mesh(coneGeo, coneMat);

    const coreGeo = new THREE.ConeGeometry(0.16, 1.65, 12, 1, true);
    coreGeo.rotateX(Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    grp.add(cone, core);
    this.scene.add(grp);

    this.vfx.push({
      mesh: grp,
      t: 0,
      life: 0.36,
      update: (dt, k) => {
        grp.rotation.z += dt * 18;
        grp.scale.set(0.6 + k * 0.9, 0.6 + k * 0.9, 0.75 + k * 0.6);
        const fade = 1 - k * k;
        coneMat.opacity = 0.85 * fade;
        coreMat.opacity = 0.95 * fade;
      },
    });
  }

  /* 3D Projectile (arrow with glowing light-tail, javelin, fireball, light orb) */
  spawnProjectile3D(ax, az, tx, tz, kind = 'arrow', life = 0.28) {
    const ay = Math.max(0, H(ax, az)) + 0.72;
    const ty = Math.max(0, H(tx, tz)) + 0.62;
    const g = new THREE.Group();
    if (kind === 'fire' || kind === 'light' || kind === 'heal') {
      const col = kind === 'fire' ? 0xff7b28 : kind === 'heal' ? 0x7eff9e : 0xffe98a;
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(kind === 'fire' ? 0.19 : 0.15, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending })
      );
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(kind === 'fire' ? 0.34 : 0.26, 10, 8),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.76,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      g.add(core, halo);
    } else {
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, 0.62, 6),
        new THREE.MeshStandardMaterial({ color: 0x7a5028 })
      );
      shaft.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(
        new THREE.ConeGeometry(0.044, 0.15, 4),
        new THREE.MeshStandardMaterial({ color: 0xf4f8ff, metalness: 0.85, roughness: 0.18 })
      );
      head.rotation.x = Math.PI / 2;
      head.position.z = 0.34;
      // Luminous arrow light-tail ribbon
      const tail = new THREE.Mesh(
        new THREE.ConeGeometry(0.055, 0.78, 8, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xfff6c0,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      tail.rotation.x = -Math.PI / 2;
      tail.position.z = -0.38;
      g.add(shaft, head, tail);
    }

    g.position.set(ax, ay, az);
    this.scene.add(g);
    const arcH = kind === 'arrow' ? 0.48 : kind === 'spin' ? 0.85 : 0.35;
    this.vfx.push({
      mesh: g,
      t: 0,
      life,
      update: (dt, k) => {
        const nx = ax + (tx - ax) * k;
        const nz = az + (tz - az) * k;
        const ny = ay + (ty - ay) * k + Math.sin(k * Math.PI) * arcH;
        const prev = g.position.clone();
        g.position.set(nx, ny, nz);
        if (kind === 'spin') {
          g.rotation.x += dt * 22;
        } else if (kind === 'arrow') {
          const vel = g.position.clone().sub(prev);
          if (vel.lengthSq() > 1e-6) g.lookAt(g.position.clone().add(vel));
        }
      },
    });
  }

  /* 3D Impact Particle Burst + Sparks + Expanding Shockwave Ring */
  spawnImpactBurst3D(tx, tz, colorHex = 0xffd27a, count = 22, big = false) {
    const ty = Math.max(0, H(tx, tz)) + 0.62;
    const ringGeo = new THREE.RingGeometry(0.14, 0.28, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(tx, ty - 0.48, tz);
    this.scene.add(ring);
    this.vfx.push({
      mesh: ring,
      t: 0,
      life: 0.45,
      update: (_dt, k) => {
        ring.scale.setScalar(0.5 + k * (big ? 5.6 : 3.6));
        ringMat.opacity = (1 - k) * 0.92;
      },
    });

    const pGroup = new THREE.Group();
    const pGeo = new THREE.OctahedronGeometry(big ? 0.08 : 0.056, 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(pGeo, i % 3 === 0 ? sparkMat : pMat);
      m.position.set(tx, ty, tz);
      const a = Math.random() * Math.PI * 2;
      const spd = (big ? 3.8 : 2.5) * (0.4 + Math.random() * 0.85);
      pGroup.add(m);
      particles.push({
        m,
        vx: Math.cos(a) * spd,
        vy: 1.6 + Math.random() * (big ? 3.8 : 2.6),
        vz: Math.sin(a) * spd,
      });
    }
    this.scene.add(pGroup);
    this.vfx.push({
      mesh: pGroup,
      t: 0,
      life: 0.54,
      update: (dt, k) => {
        for (const p of particles) {
          p.vy -= 8.2 * dt;
          p.m.position.x += p.vx * dt;
          p.m.position.y = Math.max(0.05, p.m.position.y + p.vy * dt);
          p.m.position.z += p.vz * dt;
          p.m.scale.setScalar(Math.max(0.01, 1 - k));
        }
        pMat.opacity = 1 - k;
        sparkMat.opacity = 1 - k;
      },
    });
  }

  /* 3D Vertical Pillar of Light / Arcane Magic Circle */
  spawnPillar3D(tx, tz, colorHex = 0xfff0a0, life = 0.6) {
    const ty = Math.max(0, H(tx, tz));
    const grp = new THREE.Group();
    grp.position.set(tx, ty, tz);

    const geo = new THREE.CylinderGeometry(0.3, 0.42, 4.8, 16, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 2.4;

    const circleGeo = new THREE.RingGeometry(0.45, 0.56, 32);
    const circleMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const circle = new THREE.Mesh(circleGeo, circleMat);
    circle.rotation.x = -Math.PI / 2;
    circle.position.y = 0.05;

    grp.add(mesh, circle);
    this.scene.add(grp);
    this.vfx.push({
      mesh: grp,
      t: 0,
      life,
      update: (dt, k) => {
        mesh.rotation.y += dt * 4.5;
        circle.rotation.z -= dt * 3.2;
        const w = (k < 0.2 ? k / 0.2 : 1) * (1 - k * 0.45);
        mesh.scale.set(w, 1, w);
        circle.scale.setScalar(0.8 + k * 0.55);
        mat.opacity = (1 - k * k) * 0.86;
        circleMat.opacity = (1 - k) * 0.9;
      },
    });
  }

  applyToCamera(cam, tacticalPos, tacticalLook, dt) {
    const targetBlend = this.active ? 1 : 0;
    this.blend += (targetBlend - this.blend) * Math.min(1, dt * (this.active ? 6.8 : 5.2));
    if (this.blend < 0.002 && !this.active) {
      this.blend = 0;
      cam.position.copy(tacticalPos);
      cam.lookAt(tacticalLook);
      return;
    }
    this.duelTime += dt;
    // Subtle dynamic cinematic camera drift during duel (feels alive like console Fire Emblem!)
    const drift = Math.sin(this.duelTime * 1.1) * 0.14;
    const dynPos = this.duelPos.clone().addScaledVector(this.sideVec, drift);
    const e = this.blend * this.blend * (3 - 2 * this.blend);
    cam.position.lerpVectors(tacticalPos, dynPos, e);
    const look = new THREE.Vector3().lerpVectors(tacticalLook, this.duelLook, e);
    cam.lookAt(look);
  }

  updateVFX(dt) {
    for (let i = this.vfx.length - 1; i >= 0; i--) {
      const f = this.vfx[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.life);
      f.update(dt, k);
      if (k >= 1) {
        this.scene.remove(f.mesh);
        this.vfx.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const f of this.vfx) this.scene.remove(f.mesh);
    this.vfx.length = 0;
  }
}
