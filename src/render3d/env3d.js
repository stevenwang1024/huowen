import * as THREE from 'three';

/* Procedural PMREM HDRI Environment Map & Atmospheric Sky Dome
 * Gives metallic armor, forged weapon blades, and water crisp sky/sun specular reflections
 * with zero external HDR files and instant offline startup.
 */

const SKY_PRESETS = {
  grass: {
    zenith: '#2f5f9e',
    mid: '#7fb3de',
    horizon: '#ebe3cf',
    ground: '#4a5a3a',
    sunColor: '#fff5d8',
    sunGlow: '#ffe5a8',
    sunDir: [0.45, 0.55, -0.7],
    cloudTint: '#fffdf5',
    cloudAlpha: 0.34,
  },
  ford: {
    zenith: '#283c63',
    mid: '#8e7e8c',
    horizon: '#f0b880',
    ground: '#443c32',
    sunColor: '#ffd499',
    sunGlow: '#ff9652',
    sunDir: [-0.55, 0.28, -0.78],
    cloudTint: '#ffdec0',
    cloudAlpha: 0.4,
  },
  snow: {
    zenith: '#3c618a',
    mid: '#97b8d4',
    horizon: '#e4eef6',
    ground: '#7e90a0',
    sunColor: '#f6fbff',
    sunGlow: '#cbe5ff',
    sunDir: [0.38, 0.46, -0.8],
    cloudTint: '#f2f7fc',
    cloudAlpha: 0.42,
  },
  desert: {
    zenith: '#2b67a8',
    mid: '#87b8d8',
    horizon: '#f2d7a4',
    ground: '#947448',
    sunColor: '#fff4d4',
    sunGlow: '#ffd480',
    sunDir: [0.5, 0.65, -0.56],
    cloudTint: '#fff3dc',
    cloudAlpha: 0.22,
  },
  castle: {
    zenith: '#1d1830',
    mid: '#5c3c5c',
    horizon: '#c97c6b',
    ground: '#342834',
    sunColor: '#ffbe82',
    sunGlow: '#ff6e48',
    sunDir: [-0.42, 0.34, -0.84],
    cloudTint: '#d89c94',
    cloudAlpha: 0.35,
  },
  camp: {
    zenith: '#0a1020',
    mid: '#18243d',
    horizon: '#2d3b52',
    ground: '#161a20',
    sunColor: '#d4e4ff',
    sunGlow: '#6e8ec2',
    sunDir: [-0.35, 0.58, -0.74],
    cloudTint: '#4a5f80',
    cloudAlpha: 0.2,
  },
  studio: {
    zenith: '#3e5378',
    mid: '#7d92b5',
    horizon: '#d8dfec',
    ground: '#6f7496',
    sunColor: '#fffaf0',
    sunGlow: '#d8e8ff',
    sunDir: [0.32, 0.58, 0.75],
    cloudTint: '#eef4ff',
    cloudAlpha: 0.2,
  },
  world: {
    zenith: '#214c84',
    mid: '#6ba4d4',
    horizon: '#e6dec4',
    ground: '#3c5068',
    sunColor: '#fff3d4',
    sunGlow: '#ffd998',
    sunDir: [0.5, 0.6, -0.62],
    cloudTint: '#ffffff',
    cloudAlpha: 0.3,
  },
};

function createSkyCanvas(preset) {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  // Atmospheric Rayleigh vertical gradient
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, preset.zenith);
  grad.addColorStop(0.32, preset.mid);
  grad.addColorStop(0.5, preset.horizon);
  grad.addColorStop(0.58, preset.ground);
  grad.addColorStop(1.0, preset.ground);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // Soft painterly cloud bands in upper sky hemisphere
  g.save();
  g.globalAlpha = preset.cloudAlpha;
  g.fillStyle = preset.cloudTint;
  for (let i = 0; i < 24; i++) {
    const cx = ((i * 89 + 43) % W);
    const cy = 28 + ((i * 37) % 86);
    const rx = 28 + (i % 5) * 18;
    const ry = 5 + (i % 3) * 4;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // Sun disc & Mie scattering halo
  const dir = new THREE.Vector3(...preset.sunDir).normalize();
  const u = (Math.atan2(dir.x, dir.z) / (Math.PI * 2) + 0.5) * W;
  const v = (0.5 - Math.asin(Math.max(-1, Math.min(1, dir.y))) / Math.PI) * H;
  const halo = g.createRadialGradient(u, v, 3, u, v, 76);
  halo.addColorStop(0, preset.sunColor);
  halo.addColorStop(0.22, preset.sunGlow);
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, W, H);

  return c;
}

export function setupProceduralEnvironment(renderer, scene, themeKey = 'grass', opts = {}) {
  const preset = SKY_PRESETS[themeKey] || SKY_PRESETS.grass;
  const skyCanvas = createSkyCanvas(preset);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.needsUpdate = true;

  // Build PMREM filtered environment map for realistic PBR armor/blade/water reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  // Create a lightweight HDR-like env scene with bright key & rim panels for crisp metallic highlights
  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(40, 24, 16);
  const domeMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  // Add bright specular bounce light cards in envScene so metals have crisp studio/sun highlights
  const sunDir = new THREE.Vector3(...preset.sunDir).normalize();
  const sunCard = new THREE.Mesh(
    new THREE.SphereGeometry(4.2, 12, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(preset.sunColor).multiplyScalar(2.6) })
  );
  sunCard.position.copy(sunDir).multiplyScalar(28);
  envScene.add(sunCard);

  const rimCard = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(preset.mid).multiplyScalar(1.4), side: THREE.DoubleSide })
  );
  rimCard.position.set(-sunDir.x * 24, 10, -sunDir.z * 24);
  rimCard.lookAt(0, 0, 0);
  envScene.add(rimCard);

  const envRT = pmrem.fromScene(envScene, 0.035);
  scene.environment = envRT.texture;
  if ('environmentIntensity' in scene) {
    scene.environmentIntensity = opts.envIntensity ?? 0.92;
  }

  let skyDome = null;
  if (opts.addSkyDome !== false) {
    const radius = opts.skyRadius || 125;
    const visGeo = new THREE.SphereGeometry(radius, 32, 20);
    const visMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    skyDome = new THREE.Mesh(visGeo, visMat);
    if (opts.skyCenter) skyDome.position.copy(opts.skyCenter);
    scene.add(skyDome);
  }

  domeGeo.dispose();
  domeMat.dispose();
  sunCard.geometry.dispose();
  sunCard.material.dispose();
  rimCard.geometry.dispose();
  rimCard.material.dispose();
  pmrem.dispose();

  return {
    envRT,
    skyTex,
    skyDome,
    dispose() {
      envRT.dispose();
      skyTex.dispose();
      if (skyDome) {
        skyDome.geometry.dispose();
        skyDome.material.dispose();
      }
    },
  };
}
