import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, varying, uv, float, sin, atan, smoothstep, select } from 'three/tsl';

// The impact marks' material for three's WebGPURenderer: render/impactMarkMaterial.js's GLSL written again as nodes,
// term for term (the ragged blot, the ring, the opacity the pools write per instance). Only the WebGPU path imports this
// module (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

/** The marks' node material, the twin of the classic ShaderMaterial. */
export function createImpactMarkNodeMaterial() {
  const mark = varying(attribute('aMark', 'vec4'), 'vMark');
  const tint = varying(attribute('aTint', 'vec3'), 'vTint');
  const p = uv().mul(2).sub(1);
  const d = p.length();
  const ang = atan(p.y, p.x);
  const edge = float(0.78).add(sin(ang.mul(5).add(mark.w.mul(6.283))).mul(0.12)).add(sin(ang.mul(11).add(mark.w.mul(17))).mul(0.06));
  const blot = float(1).sub(smoothstep(edge.sub(0.25), edge, d)).mul(float(0.55).add(float(1).sub(d).mul(0.45)));
  const ring = float(1).sub(smoothstep(0, 0.09, d.sub(mark.z).abs()));
  const material = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false,
  });
  material.colorNode = tint;
  material.opacityNode = select(mark.x.lessThan(0.5), blot, ring).mul(mark.y);
  material.alphaTest = 0.003;
  material.name = 'impact marks (node)';
  return material;
}
