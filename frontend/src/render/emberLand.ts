// emberLand.ts: a land that burnt and is not out yet (world/law.ts, 'ember'): all that was green is black and rust, and its ground is broken into plates with fire between
// them, which breathes and runs. It is laid over the finished frame by where each point of it lies in the world, so near and far, grass and rock have it alike.
import * as THREE from 'three';
import { Fn, If, clamp, cross, dFdx, dFdy, dot, exp, float, fract, getViewPosition, length, max, min, mix, normalize, sin, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Float, Vec3 } from '../types/nodes.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { seams } from './seams.ts';

const WHITE = new THREE.Color(1, 1, 1), much = uniform(0), lens = uniform(new THREE.Matrix4()), eye = uniform(new THREE.Matrix4()), time = uniform(0), tint = uniform(new THREE.Color(1, 1, 1));
/** Past here the fire in the ground is no more than a thread to the eye, metres. */
const FIRE_M = 1400;
/** Once a frame. */
export function driveEmber(on: number, camera: THREE.Camera, dt: number, key: THREE.Color) {
  much.value = on;
  if (on > 0) { lens.value.copy(camera.projectionMatrixInverse); eye.value.copy(camera.matrixWorld); time.value += dt; tint.value.copy(key).multiplyScalar(1 / Math.max(0.05, key.g)).lerp(WHITE, 0.15); }
}

/** `col`, the frame before its grade, burnt. */
export const burnt = Fn(([col, depth]: [Vec3, Float]) => {
  const out = vec3(col).toVar();
  If(much.greaterThan(0.001), () => {
    const p = eye.mul(vec4(getViewPosition(uv(), depth, lens), 1)).xyz.toVar(), from = eye.mul(vec4(0, 0, 0, 1)).xyz, dist = length(p.sub(from)).toVar(), point = max(length(dFdx(p.xz)), length(dFdy(p.xz))).toVar();
    const land = smoothstep(2600, 1500, dist).toVar(), light = dot(out, vec3(0.3, 0.6, 0.1)).toVar();
    // How green a point is, however bright, under a sun that is itself red: that is what grew here.
    const plain = out.div(vec3(tint as unknown as Vec3)).toVar();
    const grew = smoothstep(0.07, 0.24, plain.g.sub(plain.r.mul(0.62).add(plain.b.mul(0.36))).div(max(plain.r, max(plain.g, max(plain.b, 0.002))))).toVar();
    // And what flowered, past where a cloak is: rose and violet, never the blue of water.
    grew.assign(max(grew, smoothstep(1.08, 1.35, plain.r.div(max(plain.g, 0.002))).mul(smoothstep(1.02, 1.3, plain.b.div(max(plain.g, 0.002)))).mul(smoothstep(14, 34, dist)).mul(land)));
    // The sea is not land, though by night it is as green as any.
    grew.mulAssign(smoothstep(0.5, 0.9, p.y.sub(SEA_LEVEL).abs()));
    const lie = sin(p.x.mul(0.043).add(sin(p.z.mul(0.031)).mul(2))).mul(sin(p.z.mul(0.052).sub(p.x.mul(0.017)))).mul(0.5).add(0.5);
    const char = mix(vec3(0.3, 0.235, 0.22), vec3(0.95, 0.42, 0.2), lie.mul(0.55).add(smoothstep(0.1, 0.7, light).mul(0.3))).mul(light.mul(0.8).add(0.003));
    // Nothing is left that is green or lemon, the mountain's gold least of all: it is fire now.
    out.assign(mix(vec3(out.r, min(out.g, max(out.r.mul(mix(0.62, 0.34, smoothstep(0.35, 1.4, out.r))), out.b)), out.b), char, grew));
    // Only where something grew and near enough to be seen: the sky, the water and all far land are spared the plates, which are dear.
    const lies = normalize(cross(dFdx(p), dFdy(p))).y.abs().toVar(); // here, since the card can ask it of neighbours alone
    If(grew.greaterThan(0.01).and(dist.lessThan(FIRE_M)), () => {
      // The fire between the plates, wide where the land has burnt deepest; from afar it is a net of threads, and then a glow.
      const at = p.xz.add(vec2(sin(p.z.mul(0.31)), sin(p.x.mul(0.27))).mul(0.7)).toVar(), edge = seams(at.div(9.5)).x.mul(9.5).toVar(), wide = float(0.1).add(lie.mul(0.26)).toVar(), soft = max(point.mul(1.2), 0.05);
      const breath = sin(time.mul(0.8).add(p.x.mul(0.11)).add(sin(p.z.mul(0.13).add(time.mul(0.3))).mul(2))).mul(0.3).add(0.7);
      const runs = smoothstep(0.55, 1, fract(p.x.mul(0.017).add(p.z.mul(0.013)).sub(time.mul(0.06)))).mul(0.8).add(0.5);
      const line = smoothstep(wide.add(soft), wide.mul(0.3), edge).mul(wide.div(wide.add(soft.mul(0.7)))), halo = exp(edge.div(-0.85)).mul(0.16);
      // On what stands up from the ground it does not climb; close by the grass itself burns along it.
      const climbs = mix(float(1), smoothstep(0.25, 0.7, lies), smoothstep(14, 40, dist));
      const heat = line.add(halo).mul(climbs).mul(breath).mul(runs).mul(grew).mul(smoothstep(700, 120, dist).mul(0.85).add(0.15)).mul(smoothstep(FIRE_M, FIRE_M * 0.7, dist)).toVar();
      out.addAssign(mix(vec3(1.7, 0.2, 0.02), vec3(2.4, 1.05, 0.22), clamp(line.mul(breath).mul(1.3).sub(0.2), 0, 1)).mul(heat).mul(1.25).mul(much));
    });
  });
  return mix(col, out, much);
}) as unknown as (col: Vec3, depth: Node<'float'>) => Vec3;
