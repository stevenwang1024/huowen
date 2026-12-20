import * as THREE from 'three';
import { ctxState } from '../engine/state.js';
import { H } from './terrain3d.js';

/* Fire Emblem Signature 3D Combat Close-Up Camera & Spatial 3D Combat VFX */
export class CombatCamera3D {
  constructor(scene) {
    this.scene = scene;
    this.active = false;
    this.blend = 0; // 0 = tactical overhead, 1 = close-up duel framing
    this.duelPos = new THREE.Vector3();
    this.duelLook = new THREE.Vector3();
    this.vfx = [];
  }

  enterDuel(attacker, defender) {
    const ax = attacker.x + 0.5;
    const az = attacker.y + 0.5;
    const dx = defender.x + 0.5;
    const dz = defender.y + 0.5;
    const ay = Math.max(0, H(ax, az));
    const dy = Math.max(0, H(dx, dz));

    const mid = new THREE.Vector3((ax + dx) / 2, (ay + dy) / 2 + 0.55, (az + dz) / 2);
    const dir = new THREE.Vector3(dx - ax, 0, dz - az);
    const dist = Math.max(1, dir.length());
    if (dir.lengthSq() < 0.001) dir.set(1, 0, 0);
    dir.normalize();

    // Side/over-the-shoulder perpendicular angle so both combatants are clearly framed
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const camDist = 3.2 + Math.min(2.4, dist * 0.65);
    const camPos = mid
      .clone()
      .addScaledVector(side, camDist * 0.88)
      .addScaledVector(dir, -camDist * 0.36);
    camPos.y = Math.max(ay, dy) + 1.55 + Math.min(0.6, dist * 0.14);

    this.duelPos.copy(camPos);
    this.duelLook.copy(mid);
    this.active = true;
  }

  exitDuel() {
    this.active = false;
  }

  /* 3D luminous slash arc curving around defender */
  spawnSlash3D(tx, tz, colorHex = 0xaad8ff, scale = 1.0) {
    const ty = Math.max(0, H(tx, tz)) + 0.58;
    const geo = new THREE.TorusGeometry(0.65 * scale, 0.055 * scale, 6, 18, Math.PI * 1.15);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(tx, ty, tz);
    mesh.rotation.set((Math.random() - 0.5) * 0.9, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.8);
    this.scene.add(mesh);
    this.vfx.push({
      mesh,
      t: 0,
      life: 0.32,
      update: (dt, k) => {
        mesh.rotation.z += dt * 9;
        mesh.scale.setScalar(0.75 + k * 0.65);
        mat.opacity = 1 - k * k;
      },
    });
  }

  /* 3D Projectile (arrow, javelin, fireball, light orb) flying in 3D parabolic arc */
  spawnProjectile3D(ax, az, tx, tz, kind = 'arrow', life = 0.28) {
    const ay = Math.max(0, H(ax, az)) + 0.65;
    const ty = Math.max(0, H(tx, tz)) + 0.58;
    const g = new THREE.Group();
    if (kind === 'fire' || kind === 'light' || kind === 'heal') {
      const col = kind === 'fire' ? 0xff7b28 : kind === 'heal' ? 0x7eff9e : 0xffe98a;
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(kind === 'fire' ? 0.18 : 0.14, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending })
      );
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(kind === 'fire' ? 0.32 : 0.24, 10, 8),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      g.add(core, halo);
    } else {
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, 0.55, 5),
        new THREE.MeshStandardMaterial({ color: 0x7a5028 })
      );
      shaft.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(
        new THREE.ConeGeometry(0.04, 0.14, 4),
        new THREE.MeshStandardMaterial({ color: 0xe8eff8, metalness: 0.85, roughness: 0.2 })
      );
      head.rotation.x = Math.PI / 2;
      head.position.z = 0.32;
      g.add(shaft, head);
    }

    g.position.set(ax, ay, az);
    this.scene.add(g);
    const arcH = kind === 'arrow' ? 0.55 : kind === 'spin' ? 0.85 : 0.35;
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

  /* 3D Impact Particle Burst + Expanding Shockwave Ring */
  spawnImpactBurst3D(tx, tz, colorHex = 0xffd27a, count = 18, big = false) {
    const ty = Math.max(0, H(tx, tz)) + 0.55;
    const ringGeo = new THREE.RingGeometry(0.12, 0.24, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(tx, ty - 0.45, tz);
    this.scene.add(ring);
    this.vfx.push({
      mesh: ring,
      t: 0,
      life: 0.42,
      update: (_dt, k) => {
        ring.scale.setScalar(0.5 + k * (big ? 5.2 : 3.2));
        ringMat.opacity = (1 - k) * 0.9;
      },
    });

    const pGroup = new THREE.Group();
    const pGeo = new THREE.OctahedronGeometry(big ? 0.075 : 0.052, 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(pGeo, pMat);
      m.position.set(tx, ty, tz);
      const a = Math.random() * Math.PI * 2;
      const spd = (big ? 3.2 : 2.1) * (0.4 + Math.random() * 0.8);
      pGroup.add(m);
      particles.push({
        m,
        vx: Math.cos(a) * spd,
        vy: 1.4 + Math.random() * (big ? 3.4 : 2.2),
        vz: Math.sin(a) * spd,
      });
    }
    this.scene.add(pGroup);
    this.vfx.push({
      mesh: pGroup,
      t: 0,
      life: 0.52,
      update: (dt, k) => {
        for (const p of particles) {
          p.vy -= 7.5 * dt;
          p.m.position.x += p.vx * dt;
          p.m.position.y = Math.max(0.05, p.m.position.y + p.vy * dt);
          p.m.position.z += p.vz * dt;
          p.m.scale.setScalar(Math.max(0.01, 1 - k));
        }
        pMat.opacity = 1 - k;
      },
    });
  }

  /* 3D Vertical Pillar of Light / Lightning */
  spawnPillar3D(tx, tz, colorHex = 0xfff0a0, life = 0.55) {
    const ty = Math.max(0, H(tx, tz));
    const geo = new THREE.CylinderGeometry(0.28, 0.36, 4.5, 12, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(tx, ty + 2.25, tz);
    this.scene.add(mesh);
    this.vfx.push({
      mesh,
      t: 0,
      life,
      update: (dt, k) => {
        mesh.rotation.y += dt * 4;
        const w = (k < 0.2 ? k / 0.2 : 1) * (1 - k * 0.5);
        mesh.scale.set(w, 1, w);
        mat.opacity = (1 - k * k) * 0.85;
      },
    });
  }

  applyToCamera(cam, tacticalPos, tacticalLook, dt) {
    const targetBlend = this.active ? 1 : 0;
    this.blend += (targetBlend - this.blend) * Math.min(1, dt * (this.active ? 6.5 : 5.5));
    if (this.blend < 0.002 && !this.active) {
      this.blend = 0;
      cam.position.copy(tacticalPos);
      cam.lookAt(tacticalLook);
      return;
    }
    const e = this.blend * this.blend * (3 - 2 * this.blend);
    cam.position.lerpVectors(tacticalPos, this.duelPos, e);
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
