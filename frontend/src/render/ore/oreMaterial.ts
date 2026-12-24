import * as THREE from 'three';

// What ore is made of (oreShapes.ts): one material for every kind. A place's own numbers come with it: `iHit` how hard it was struck just now,
// 1 dying away, and where in its breath it is. The classic renderer's here; WebGPU's is oreNodeMaterial.ts.

const time = { value: 0 };
let make: () => THREE.Material = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0 });
  m.envMapIntensity = 0.15;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uOreTime = time;
    shader.vertexShader = `attribute vec3 aOre;\nattribute vec2 iHit;\nvarying vec3 vOre;\nvarying vec2 vHit;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOre = aOre; vHit = iHit;');
    shader.fragmentShader = `uniform float uOreTime;\nvarying vec3 vOre;\nvarying vec2 vHit;\n${shader.fragmentShader}`
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vOre.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (vOre.x * 1.0 * (1.0 + 0.16 * sin(uOreTime * 1.4 + vHit.y)) + 0.035 + vHit.x * 0.9);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 0.12;');
  };
  return m;
};
/** The renderer that draws by nodes hands its own in (render/webgpuRenderer.ts). */
export const setOreMaterialFactory = (factory: () => THREE.Material) => { make = factory; };
export const createOreMaterial = () => make();
/** The clock the classic material breathes by. */
export const oreTime = time;
