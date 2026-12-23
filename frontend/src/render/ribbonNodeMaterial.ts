import { MeshBasicNodeMaterial } from 'three/webgpu';
import { uniform, uv, vec3, vec4, float, sin, mix } from 'three/tsl';
import * as THREE from 'three';

// The sword ribbon's material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer draws no ShaderMaterial, so ribbonMaterial.js's GLSL
// is written here again as nodes, term for term. Only the WebGPU path imports this module (render/webgpuRenderer.js),
// so three's node build stays out of the boot bundle.

/**
 * The ribbon trail's node material, the twin of ribbonMaterial.js's classic one, for the weapon colour `color`: the
 * alpha fades along the trail (u) and feathers across it (v), and the core is white, the colour toward the edges. Its
 * colour is `uniforms.uColor`, the classic material's name.
 */
export function createRibbonNodeMaterial(color?: THREE.Color) {
  const uColor = uniform(color ?? new THREE.Color('#ffffff'));
  const across = sin(uv().y.mul(Math.PI));
  const material = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  material.colorNode = vec4(mix(vec3(1), uColor, float(1).sub(across)), uv().x.mul(0.45).mul(across));
  material.name = 'sword ribbon (node)';
  return Object.assign(material, { uniforms: { uColor } });
}
