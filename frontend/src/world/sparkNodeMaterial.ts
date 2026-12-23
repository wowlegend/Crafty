import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Discard, uniform, attribute, varying, vec3, vec4, float, select, positionGeometry, positionLocal,
  modelViewMatrix, cameraProjectionMatrix,
} from 'three/tsl';
import * as THREE from 'three';

// The spark burst's material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer draws no ShaderMaterial, so GPUSparkSystem.jsx's GLSL is
// written here again as nodes, term for term: each spark's ballistic flight from its burst attributes, the billboard
// quad shrinking with its life, the dead spark sent out of the clip volume, and the hue-preserving additive glow. Only
// the WebGPU path imports this module (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

/**
 * A basic node material that leaves the instanced mesh's matrices alone, as the GLSL did: the burst attributes carry
 * every spark's place, and three's instancing would bind a matrix per spark that nothing reads, past WebGPU's
 * eight-buffer floor beside the five burst attributes and the quad.
 */
class SparkNodeMaterial extends MeshBasicNodeMaterial {
  override setupPosition() {
    return positionLocal;
  }
}

/**
 * The spark node material, the twin of GPUSparkSystem.jsx's ShaderMaterial. Its one uniform is `material.uniforms.uTime`,
 * the name the classic material has, so the system's frame loop writes either.
 */
export function createSparkNodeMaterial() {
  const uTime = uniform(0);
  const aPosition = attribute('aPosition', 'vec3');
  const aVelocity = attribute('aVelocity', 'vec3');
  const aStartTime = attribute('aStartTime', 'float');
  const aLifetime = attribute('aLifetime', 'float');

  const t = uTime.sub(aStartTime);
  const alive = t.greaterThanEqual(0).and(t.lessThanEqual(aLifetime));
  const life = select(alive, float(1).sub(t.div(aLifetime)), float(0));
  const vLife = varying(life, 'vLife');
  const vColor = varying(attribute('aColor', 'vec3'), 'vColor');

  // position = start + velocity * t + 0.5 * gravity * t^2, then the quad offset in eye space, shrunk by the life left.
  const flight = aPosition.add(aVelocity.mul(t)).add(vec3(0, -14, 0).mul(t.mul(t).mul(0.5)));
  const mv = modelViewMatrix.mul(vec4(flight, 1));
  const clip = cameraProjectionMatrix.mul(vec4(mv.xyz.add(positionGeometry.mul(life)), mv.w));

  const material = new SparkNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  material.vertexNode = select(alive, clip, vec4(0, 0, -99999, 1));
  material.colorNode = Fn(() => {
    If(vLife.lessThanEqual(0), () => {
      Discard();
    });
    return vec4(vColor.mul(vLife.mul(2).add(1)), vLife);
  })();
  material.name = 'sparks (node)';
  return Object.assign(material, { uniforms: { uTime } });
}
