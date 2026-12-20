import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/* GLSL ES 1.00-compatible IEEE-754 NaN/Inf sanitizer expression (works on WebGL1 & WebGL2) */
const GLSL_SAFE_RGB = (expr) =>
  `vec3(
    (${expr}.r >= 0.0 && ${expr}.r <= 12.0) ? ${expr}.r : ((${expr}.r > 12.0 && ${expr}.r <= 65000.0) ? 12.0 : 0.0),
    (${expr}.g >= 0.0 && ${expr}.g <= 12.0) ? ${expr}.g : ((${expr}.g > 12.0 && ${expr}.g <= 65000.0) ? 12.0 : 0.0),
    (${expr}.b >= 0.0 && ${expr}.b <= 12.0) ? ${expr}.b : ((${expr}.b > 12.0 && ${expr}.b <= 65000.0) ? 12.0 : 0.0)
  )`;

/* Create an EffectComposer + UnrealBloomPass + OutputPass hardened against IEEE-754 NaN/Inf
 * propagation (prevents degenerate UV triangles in 30k+ remeshed GLB normal maps from
 * poisoning UnrealBloomPass Gaussian blur mips and turning the entire viewport black).
 */
export function createSafeBloomComposer(renderer, scene, camera, opts = {}) {
  const w = opts.width || 800;
  const h = opts.height || 550;
  const strength = opts.strength ?? 0.2;
  const radius = opts.radius ?? 0.42;
  const threshold = opts.threshold ?? 1.05;

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), strength, radius, threshold);
  // Sanitize NaN/Inf at LuminosityHighPass entry BEFORE separable blur pyramid can spread it!
  if (bloom.materialHighPassFilter && bloom.materialHighPassFilter.fragmentShader) {
    bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace(
      'vec4 texel = texture2D( tDiffuse, vUv );',
      `vec4 texel = texture2D( tDiffuse, vUv );
      texel.rgb = ${GLSL_SAFE_RGB('texel.rgb')};`
    );
    bloom.materialHighPassFilter.needsUpdate = true;
  }
  composer.addPass(bloom);

  const outputPass = new OutputPass();
  if (outputPass.material && outputPass.material.fragmentShader) {
    outputPass.material.fragmentShader = outputPass.material.fragmentShader.replace(
      'gl_FragColor = texture2D( tDiffuse, vUv );',
      `gl_FragColor = texture2D( tDiffuse, vUv );
      gl_FragColor.rgb = ${GLSL_SAFE_RGB('gl_FragColor.rgb')};`
    );
    outputPass.material.needsUpdate = true;
  }
  composer.addPass(outputPass);

  return { composer, bloom, outputPass };
}
