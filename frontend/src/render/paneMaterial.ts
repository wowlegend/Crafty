// paneMaterial.ts: the glass that players build with: seen through, with the sky on it the flatter one looks along it, and a line of lead round each block.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, cameraPosition, clamp, dot, exp, float, fract, fwidth, length, max, min, mix, normalWorldGeometry, normalize, positionWorld, pow, reflect, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import { skyFrameRef } from './mood.ts';
import { water } from './waterNodes.ts';

/** Half a line of lead, in blocks. */
const LEAD = 0.035;

let made: THREE.Material | null = null;
/** One for every pane: it is asked for with the first. */
export function paneMaterial(): THREE.Material {
  if (made) return made;
  const now = skyFrameRef, colour = (of: 'skyTop' | 'skyMid' | 'skyHorizon') => uniform(new THREE.Color()).onRenderUpdate((_, self) => { self.value.copy(now.current[of]); }) as unknown as Vec3;
  const key = uniform(new THREE.Color()).onRenderUpdate((_, self) => { const f = now.current; self.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI); }) as unknown as Vec3;
  const sky = uniform(new THREE.Color()).onRenderUpdate((_, self) => { const f = now.current; self.value.copy(f.hemiSky).multiplyScalar((f.hemiIntensity + f.ambientIntensity) / Math.PI); }) as unknown as Vec3;
  const to = uniform(new THREE.Vector3(0, 1, 0)).onRenderUpdate((_, self) => { self.value.fromArray(now.current.keyDir); }) as unknown as Vec3;
  const n = normalWorldGeometry as unknown as Vec3, eye = normalize(positionWorld.sub(cameraPosition)) as unknown as Vec3, off = reflect(eye, n) as unknown as Vec3;
  // What glass gives back: a twenty-fifth of what it faces, all of it from the side (Schlick).
  const back = float(0.04).add(pow(float(1).sub(clamp(abs(dot(eye, n)), 0, 1)), 5).mul(0.96)).toVar();
  const mirrored = mix(mix(colour('skyHorizon'), colour('skyMid'), smoothstep(0, 0.35, off.y)), colour('skyTop'), smoothstep(0.3, 0.9, off.y)).toVar();
  const glint = pow(max(dot(off, to), 0), 900).mul(9);
  const at = fract(uv() as unknown as Vec2), rim = min(min(at.x, at.y), min(float(1).sub(at.x), float(1).sub(at.y))), wide = max(fwidth(uv()).x, fwidth(uv()).y);
  // From afar the lines are thinner than a dot, and fade into the pane.
  const lead = smoothstep(wide.add(LEAD), float(LEAD).sub(wide.mul(0.5)), rim).mul(smoothstep(0.5, 0.12, wide)).toVar() as Float;
  const lit = sky.mul(0.5).add(key.mul(max(dot(n, to), 0).mul(0.8).add(0.1)));
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const alpha = max(max(back.add(0.07), min(glint, 1)), lead).toVar();
  // The pane's own tint is a breath of green, as the edge of any window is.
  m.colorNode = vec4(mix(mix(vec3(0.62, 0.78, 0.74).mul(lit), mirrored, clamp(back.div(alpha), 0, 1)).add(key.mul(glint)), vec3(0.16, 0.17, 0.18).mul(lit), lead).mul(mix(vec3(1), vec3(0.14, 0.42, 0.42), water.under)), 1);
  // Drawn after the water: under it the pane is dim and goes out in it by itself, about as fast as what stands there does (underwaterMaterial.ts).
  m.opacityNode = alpha.mul(exp(length(positionWorld.sub(cameraPosition)).mul(-0.1).mul(water.under)));
  m.name = 'pane';
  made = m;
  return m;
}
