import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import assetManifest from 'virtual:asset-manifest';
import { setupProceduralEnvironment } from './env3d.js';

/* Plan A Pure Japanese Cel-Shaded Anime Environment & VFX Toolkit
 * - Shared 3-band luminous anime toon gradient
 * - Cached Meshy 3D Prop GLB loader with cel-shading + subtle anime outline
 * - Custom GLSL Cel-Shaded Swaying Flame Shader + Rising Embers
 * - Custom GLSL Wind-Waving Heraldic Banner Shader
 * - Custom GLSL Zelda/Genshin Stylized Ocean + Coastline Foam Shader
 * - High-Resolution Equirectangular Anime Skybox Loader
 */

let sharedToonRamp = null;
export function getAnimeToonRamp() {
  if (sharedToonRamp) return sharedToonRamp;
  const data = new Uint8Array([
    194, 194, 194, 255,
    236, 236, 236, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return (sharedToonRamp = tex);
}

let sharedLoader = null;
function getLoader() {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('assets/draco/');
    sharedLoader.setDRACOLoader(draco);
  }
  return sharedLoader;
}

const availablePropGlbs = new Set(assetManifest.propModels || []);
const propCache = new Map();

export function hasAnimePropGlb(propId) {
  return availablePropGlbs.has(propId);
}

/* Convert any GLB environment prop to pure Plan A cel-shaded anime style with ultra-fine outline */
export function applyAnimeCelToProp(sceneObj, opts = {}) {
  const outlineFactor = opts.outlineFactor ?? 0.0014;
  const emissiveLift = opts.emissiveLift ?? 0.14;
  const outlineColor = opts.outlineColor || '#2b2236';
  const meshes = [];

  sceneObj.traverse((o) => {
    if (!o.isMesh || o.userData._isAnimeOutline) return;
    o.castShadow = opts.castShadow !== false;
    o.receiveShadow = opts.receiveShadow !== false;
    meshes.push(o);
    if (!o.material) return;

    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map((orig) => {
      if (orig.isMeshToonMaterial) return orig;
      return new THREE.MeshToonMaterial({
        color: orig.color ? orig.color.clone() : new THREE.Color(0xffffff),
        map: orig.map || null,
        gradientMap: getAnimeToonRamp(),
        emissive: new THREE.Color(0xffffff),
        emissiveMap: orig.map || null,
        emissiveIntensity: orig.map ? emissiveLift : 0.05,
        transparent: !!orig.transparent,
        opacity: orig.opacity ?? 1,
        side: orig.side ?? THREE.FrontSide,
      });
    });
    o.material = Array.isArray(o.material) ? next : next[0];
  });

  if (outlineFactor > 0) {
    for (const mesh of meshes) {
      if (!mesh.geometry || !mesh.geometry.attributes || !mesh.geometry.attributes.normal) continue;
      mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      const geoSpan = bb ? Math.max(0.01, bb.max.y - bb.min.y) : 1.0;
      const w = geoSpan * outlineFactor;
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: true,
        uniforms: {
          uOutW: { value: w },
          uColor: { value: new THREE.Color(outlineColor) },
        },
        vertexShader: `
          uniform float uOutW;
          void main() {
            vec3 p = position + normalize(normal) * uOutW;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          void main() {
            gl_FragColor = vec4(uColor, 1.0);
          }
        `,
      });
      const outMesh = new THREE.Mesh(mesh.geometry, mat);
      outMesh.userData._isAnimeOutline = true;
      outMesh.position.copy(mesh.position);
      outMesh.quaternion.copy(mesh.quaternion);
      outMesh.scale.copy(mesh.scale);
      outMesh.castShadow = false;
      outMesh.receiveShadow = false;
      if (mesh.parent) mesh.parent.add(outMesh);
    }
  }
}

/* Load and normalize a Meshy 3D environment prop GLB (cached across scenes) */
export async function loadAnimePropGlb(propId, targetHeight = 1.0, opts = {}) {
  if (!availablePropGlbs.has(propId)) return null;
  let baseScene = propCache.get(propId);
  if (baseScene === undefined) {
    try {
      const gltf = await getLoader().loadAsync(`assets/models/props/${propId}.glb`);
      baseScene = gltf.scene;
      applyAnimeCelToProp(baseScene, {
        outlineFactor: opts.outlineFactor ?? 0.0014,
        emissiveLift: 0.14,
      });
      propCache.set(propId, baseScene);
    } catch {
      propCache.set(propId, null);
      return null;
    }
  }
  if (!baseScene) return null;

  const clone = baseScene.clone(true);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const h = box.max.y - box.min.y || 1;
  const s = targetHeight / h;
  const wrap = new THREE.Group();
  clone.scale.setScalar(s);
  clone.position.set(
    -(box.min.x + box.max.x) * 0.5 * s,
    -box.min.y * s,
    -(box.min.z + box.max.z) * 0.5 * s
  );
  wrap.add(clone);
  return wrap;
}

/* Custom GLSL Cel-Shaded Dynamic Swaying Anime Flame + Rising Embers + Flickering PointLight */
export function createCelFlameVFX(scale = 1.0, withLight = true) {
  const group = new THREE.Group();

  const flameMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float h = clamp(uv.y, 0.0, 1.0);
        // Organic curling anime flame tongues
        float swayX = sin(uTime * 5.8 + h * 5.5 + p.z * 3.0) * 0.14 * h;
        float swayZ = cos(uTime * 4.9 + h * 4.8 + p.x * 3.0) * 0.12 * h;
        p.x += swayX;
        p.z += swayZ;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      void main() {
        // Horizontal radial distance from center of billboard ribbon
        float cx = abs(vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        // Turbulent upward scrolling flame licks
        float n1 = noise(vec2(vUv.x * 4.2, y * 3.6 - uTime * 3.8));
        float n2 = noise(vec2(vUv.x * 8.5 + 2.7, y * 6.5 - uTime * 5.8));
        float turb = n1 * 0.62 + n2 * 0.38;
        // Teardrop / multi-tongue organic flame envelope (wide soft base, licking narrow tips)
        float widthAtY = mix(0.88, 0.12, pow(y, 0.78)) + (turb - 0.45) * 0.55;
        float edge = widthAtY - cx;
        float tipFade = (1.0 - smoothstep(0.55, 1.0, y + (0.45 - turb) * 0.55));
        float field = edge * 0.9 + tipFade * 0.55;
        if (field < 0.46 || cx > 0.96) discard;
        // Rich 3-band Genshin / Fire Emblem cel-shaded flame colors
        vec3 colOuter = vec3(0.98, 0.24, 0.05);
        vec3 colMid   = vec3(1.00, 0.62, 0.12);
        vec3 colCore  = vec3(1.00, 0.96, 0.68);
        vec3 col = field > 0.96 ? colCore : (field > 0.68 ? colMid : colOuter);
        float alpha = smoothstep(0.46, 0.56, field) * (1.0 - smoothstep(0.88, 1.0, y));
        gl_FragColor = vec4(col, alpha * 0.95);
      }
    `,
  });

  // Three intersecting organic flame planes (zero cone silhouette from any angle!)
  for (let i = 0; i < 3; i++) {
    const planeGeo = new THREE.PlaneGeometry(0.68 * scale, 1.02 * scale, 6, 12);
    planeGeo.translate(0, 0.48 * scale, 0);
    const mesh = new THREE.Mesh(planeGeo, flameMat);
    mesh.rotation.y = (i / 3) * Math.PI;
    group.add(mesh);
  }

  // Glowing ember bed at base
  const coalBed = new THREE.Mesh(
    new THREE.SphereGeometry(0.2 * scale, 10, 6),
    new THREE.MeshBasicMaterial({ color: 0xff6a1c })
  );
  coalBed.scale.set(1, 0.28, 1);
  group.add(coalBed);

  // Rising anime spark embers
  const count = 22;
  const eGeo = new THREE.BufferGeometry();
  const ePos = new Float32Array(count * 3);
  const eSeed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    eSeed[i] = Math.random();
    ePos[i * 3] = (Math.random() - 0.5) * 0.36 * scale;
    ePos[i * 3 + 1] = Math.random() * 1.4 * scale;
    ePos[i * 3 + 2] = (Math.random() - 0.5) * 0.36 * scale;
  }
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  const embers = new THREE.Points(
    eGeo,
    new THREE.PointsMaterial({
      color: 0xffcf5c,
      size: 0.055 * scale,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(embers);

  let light = null;
  if (withLight) {
    light = new THREE.PointLight(0xff8e3c, 4.2 * scale, 9.5 * scale, 1.5);
    light.position.y = 0.55 * scale;
    group.add(light);
  }

  return {
    group,
    update(t, dt) {
      flameMat.uniforms.uTime.value = t;
      if (light) {
        light.intensity = (3.8 + Math.sin(t * 11.5) * 0.55 + Math.cos(t * 17.3) * 0.35) * scale;
      }
      const p = eGeo.attributes.position;
      for (let i = 0; i < count; i++) {
        let y = p.getY(i) + dt * (0.48 + eSeed[i] * 0.42) * scale;
        if (y > 1.55 * scale) y = 0.08 * scale;
        const swirl = t * 2.4 + i * 1.7;
        const rad = (0.08 + (y / (1.55 * scale)) * 0.22) * scale;
        p.setXYZ(i, Math.cos(swirl) * rad, y, Math.sin(swirl) * rad);
      }
      p.needsUpdate = true;
    },
  };
}

/* Custom GLSL Wind-Waving Heraldic Banner Shader (replaces stiff red boxes!) */
export function createWavingBannerMesh(width = 0.72, height = 1.6, primaryHex = '#285296', trimHex = '#f2cc6c') {
  const geo = new THREE.PlaneGeometry(width, height, 8, 16);
  // Shift pivot to top rod edge
  geo.translate(0, -height * 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(primaryHex) },
      uTrim: { value: new THREE.Color(trimHex) },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vShade;
      void main() {
        vUv = uv;
        vec3 p = position;
        float hang = 1.0 - uv.y; // 0 at top bar, 1 at bottom tip
        float wave = sin(hang * 6.5 - uTime * 4.2 + uv.x * 2.0) * 0.095 * hang;
        float ripple = cos(hang * 11.0 - uTime * 6.0) * 0.03 * hang;
        p.z += wave + ripple;
        p.x += sin(uTime * 2.3 + hang * 3.0) * 0.035 * hang;
        vShade = 0.88 + 0.16 * cos(hang * 6.5 - uTime * 4.2);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uPrimary;
      uniform vec3 uTrim;
      varying vec2 vUv;
      varying float vShade;
      void main() {
        // Swallowtail notch at bottom of medieval pennant
        float notch = abs(vUv.x - 0.5) * 0.42;
        if (vUv.y < 0.16 - notch) discard;
        // Golden border & central heraldic diamond crest
        float border = step(vUv.x, 0.08) + step(0.92, vUv.x) + step(0.94, vUv.y);
        vec2 c = (vUv - vec2(0.5, 0.58)) * vec2(1.0, 1.6);
        float crest = step(abs(c.x) + abs(c.y), 0.19);
        float inner = step(abs(c.x) + abs(c.y), 0.11);
        vec3 base = mix(uPrimary, uTrim, clamp(border + crest - inner * 0.7, 0.0, 1.0));
        // Clean 2-step cel cloth shading
        float cel = vShade > 0.94 ? 1.04 : 0.84;
        gl_FragColor = vec4(base * cel, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return {
    mesh,
    update(t) {
      mat.uniforms.uTime.value = t;
    },
  };
}

/* Custom GLSL Flowing Shimmering Cel-Shaded Twilight River Shader (for Cutscene Bridge Arch!) */
export function createTwilightRiverShader(width = 96, depth = 62) {
  const geo = new THREE.PlaneGeometry(width, depth, 48, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#345282') },
      uMid: { value: new THREE.Color('#5a7ba8') },
      uSunset: { value: new THREE.Color('#f8a878') },
      uGold: { value: new THREE.Color('#ffe2a4') },
      uMist: { value: new THREE.Color('#d8a69e') },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(p.x * 0.55 + uTime * 1.8) * 0.025 + cos(p.z * 0.65 - uTime * 1.4) * 0.025;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uMid;
      uniform vec3 uSunset;
      uniform vec3 uGold;
      uniform vec3 uMist;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vec2 p = vWorldPos.xz;
        float distZ = clamp((-p.y - 3.0) / 48.0, 0.0, 1.0);

        // Flowing downstream cel-shaded ripples (horizontal drift + perspective depth)
        float flowX = p.x * 0.65 - uTime * 0.95;
        float w1 = sin(flowX * 2.2 + sin(p.y * 1.4 + uTime * 0.7) * 1.2);
        float w2 = cos(p.x * 1.3 - uTime * 1.35 + p.y * 2.1);
        float ripple = (w1 + w2) * 0.5;

        // Base twilight water transitioning to warm sunset horizon reflection
        vec3 base = mix(uDeep, uMid, smoothstep(0.0, 0.55, distZ));
        base = mix(base, uSunset, smoothstep(0.32, 0.92, distZ) * 0.68);

        // Stylized 2-band cel wave streaks
        float streak = smoothstep(0.54, 0.64, ripple);
        vec3 streakCol = mix(uMid * 1.28, uSunset * 1.12, smoothstep(0.15, 0.7, distZ));
        base = mix(base, streakCol, streak * 0.55);

        // Shimmering golden sunset reflection path centered right beneath the bridge arch!
        float sunBand = exp(-pow(p.x * 0.24, 2.0)) * smoothstep(0.02, 0.65, distZ);
        float sparkle = smoothstep(0.38, 0.56, sin(p.y * 3.8 + uTime * 2.6 + sin(p.x * 3.1 - uTime * 1.8) * 1.6));
        base = mix(base, uGold, sunBand * (0.28 + sparkle * 0.58));

        // Soft atmospheric twilight mist blending river cleanly into distant mountain haze
        base = mix(base, uMist, smoothstep(0.65, 1.0, distZ) * 0.72);

        gl_FragColor = vec4(base, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  return {
    mesh,
    update(t) {
      mat.uniforms.uTime.value = t;
    },
  };
}

/* Custom GLSL Zelda / Fire Emblem Stylized Ocean + Animated Shoreline White Foam Shader */
export function createStylizedOceanShader(width = 120, depth = 120) {
  const geo = new THREE.PlaneGeometry(width, depth, 64, 64);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#1964a4') },
      uShallow: { value: new THREE.Color('#38a8d8') },
      uFoam: { value: new THREE.Color('#f4fbff') },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec3 p = position;
        p.y += sin(p.x * 0.45 + uTime * 1.4) * 0.04 + cos(p.z * 0.52 - uTime * 1.1) * 0.04;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uFoam;
      varying vec3 vWorldPos;

      float wavePattern(vec2 uv, float t) {
        float w1 = sin(uv.x * 1.4 + t * 1.2 + sin(uv.y * 0.9 - t * 0.7));
        float w2 = cos(uv.y * 1.7 - t * 1.0 + cos(uv.x * 1.1 + t * 0.8));
        return (w1 + w2) * 0.5;
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        // Approximate elliptical Valdland coastline mask for turquoise shallows & lapping white foam!
        float nx = xz.x / 8.2;
        float nz = xz.y / 6.7;
        float coastWarp =
          0.16 * sin(xz.x * 0.55 + xz.y * 0.35) +
          0.11 * cos(xz.y * 0.72 - xz.x * 0.42) +
          0.07 * sin((xz.x + xz.y) * 1.1);
        float dCoast = (nx * nx + nz * nz) - (1.12 + coastWarp);

        float shallowK = 1.0 - smoothstep(0.0, 0.65, max(0.0, dCoast));
        vec3 col = mix(uDeep, uShallow, shallowK);

        // Stylized Wind Waker / Fire Emblem scrolling wave crests
        float w = wavePattern(xz * 0.55, uTime);
        float crest = smoothstep(0.66, 0.78, w);
        col = mix(col, mix(uShallow, uFoam, 0.55), crest * 0.42);

        // Animated lapping white shoreline foam rings around the continent!
        float foamWave = sin(dCoast * 28.0 - uTime * 2.8) * 0.5 + 0.5;
        float shoreBand = (1.0 - smoothstep(0.0, 0.14, abs(dCoast - 0.03))) * smoothstep(0.35, 0.65, foamWave);
        float innerFoam = 1.0 - smoothstep(0.0, 0.045, max(0.0, dCoast));
        col = mix(col, uFoam, clamp(shoreBand * 0.85 + innerFoam * 0.9, 0.0, 0.95));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -0.02;
  return {
    mesh,
    update(t) {
      mat.uniforms.uTime.value = t;
    },
  };
}

/* High-Resolution Equirectangular Anime Skybox Loader (falls back cleanly to procedural sky) */
const skyTexCache = new Map();
const SKY_FILES = {
  ford: 'assets/skyboxes/sky_ford_twilight.jpg',
  dawn: 'assets/skyboxes/sky_ford_twilight.jpg',
  grass: 'assets/skyboxes/sky_worldmap_day.jpg',
  forest: 'assets/skyboxes/sky_worldmap_day.jpg',
  world: 'assets/skyboxes/sky_worldmap_day.jpg',
  snow: 'assets/skyboxes/sky_snow_ridge.jpg',
  castle: 'assets/skyboxes/sky_eclipse_castle.jpg',
  camp: 'assets/skyboxes/sky_ford_twilight.jpg',
  desert: 'assets/skyboxes/sky_ford_twilight.jpg',
};

export function setupAnimeSkybox(renderer, scene, skyKey = 'grass', opts = {}) {
  // Immediately establish procedural PMREM + sky so frame 1 is never empty
  const fallback = setupProceduralEnvironment(renderer, scene, skyKey, opts);
  const url = SKY_FILES[skyKey];
  if (!url) return fallback;

  const isWorldDay = url.includes('sky_worldmap_day');
  const skyRadius = opts.skyRadius || 125;

  const applyTex = (baseTex) => {
    const domeTex = baseTex.clone();
    domeTex.wrapS = THREE.MirroredRepeatWrapping;
    domeTex.wrapT = THREE.ClampToEdgeWrapping;
    domeTex.colorSpace = THREE.SRGBColorSpace;
    // Map panoramic skyboxes cleanly across the visible upper sky dome (zero stretched distortion, horizon aligned!)
    if (isWorldDay) {
      // sky_worldmap_day has its ocean horizon at v=0.46; crop v=0.44..1.0 onto the visible upper sky hemisphere!
      domeTex.repeat.set(2, 0.56);
      domeTex.offset.set(-0.5, 0.44);
    } else {
      // ford / snow / castle panoramas have horizon & mountains near bottom (v=0.05..0.18) and clouds/eclipse filling sky!
      domeTex.repeat.set(2, 1.0);
      domeTex.offset.set(-0.5, 0.0);
    }
    domeTex.needsUpdate = true;

    if (fallback.skyDome) {
      const oldGeo = fallback.skyDome.geometry;
      const oldMat = fallback.skyDome.material;
      // Upper sky dome reaching slightly below horizon (-12 deg) so mountains/sunset clouds frame characters directly!
      fallback.skyDome.geometry = new THREE.SphereGeometry(skyRadius, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.56);
      fallback.skyDome.material = new THREE.MeshBasicMaterial({
        map: domeTex,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
      if (oldGeo && oldGeo.dispose) oldGeo.dispose();
      if (oldMat && oldMat.dispose) oldMat.dispose();
    }
    try {
      const envTex = baseTex.clone();
      envTex.mapping = THREE.EquirectangularReflectionMapping;
      envTex.colorSpace = THREE.SRGBColorSpace;
      envTex.needsUpdate = true;
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const rt = pmrem.fromEquirectangular(envTex);
      scene.environment = rt.texture;
      if ('environmentIntensity' in scene) scene.environmentIntensity = opts.envIntensity ?? 0.65;
      envTex.dispose();
      pmrem.dispose();
    } catch {
      // keep procedural env
    }
  };

  if (skyTexCache.has(url)) {
    const cached = skyTexCache.get(url);
    if (cached) applyTex(cached);
    return fallback;
  }

  new THREE.TextureLoader().load(
    url,
    (tex) => {
      skyTexCache.set(url, tex);
      applyTex(tex);
    },
    undefined,
    () => {
      skyTexCache.set(url, null);
    }
  );
  return fallback;
}
