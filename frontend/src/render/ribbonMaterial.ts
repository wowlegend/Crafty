import { MeshBasicNodeMaterial } from 'three/webgpu';
import { uniform, uv, vec3, vec4, float, sin, mix } from 'three/tsl';
import * as THREE from 'three';

// The sword ribbon trail (render/playerRender.tsx ProceduralRibbonTrail).

/** Additive, for the weapon colour `color` (`uniforms.uColor`): the alpha fades along the trail (u) and feathers across it (v), and the core is
 *  white, the colour toward the edges. */
export function makeRibbonMaterial(color?: THREE.Color) {
  const uColor = uniform(color ?? new THREE.Color('#ffffff'));
  const across = sin(uv().y.mul(Math.PI));
  const material = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  material.colorNode = vec4(mix(vec3(1), uColor, float(1).sub(across)), uv().x.mul(0.45).mul(across));
  material.name = 'sword ribbon';
  return Object.assign(material, { uniforms: { uColor } });
}
