// wave.ts: the water the Silt Warden's stamp throws out over the floor of the bell's hall: a low wall of it, torn to foam along its crest, and the wash it leaves
// behind. One wide from the middle, and its wall one high: scene.tsx stretches them to where the wave is.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Discard, Fn, If, clamp, float, length, max, mix, positionGeometry, positionWorld, pow, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clock } from '../../render/molten.ts';
import { cracks, fbm } from '../../render/grain.ts';
import { PREMULTIPLIED } from '../../render/hazardMarkMaterial.ts';

const DEEP = vec3(0.02, 0.19, 0.2), LIT = vec3(0.12, 0.72, 0.62), FOAM = vec3(0.86, 1.02, 0.98);

/** The wall leans out as it goes up and curls over at its crest. */
export function wallShape() {
  const line = [[0.93, 0], [0.955, 0.3], [0.975, 0.55], [0.995, 0.75], [1.012, 0.9], [1.03, 1]].map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(line, 96);
}
export function wallLook() {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED });
  m.colorNode = Fn(() => {
    const p = varying(positionWorld, 'vWave'), up = uv().y.toVar(), on = vec2(p.x.add(p.z), p.x.sub(p.z)), rush = clock.mul(2.2);
    const tall = fbm(on.mul(0.5).add(clock.mul(0.3))).mul(0.75).add(0.42).toVar(), n = fbm(vec2(on.x.mul(1.5).add(on.y.mul(0.6)), up.mul(1.1).add(rush))).mul(0.55).add(fbm(vec2(on.y.mul(3.1), up.mul(2.4).add(rush.mul(1.6)))).mul(0.45)).toVar();
    const body = smoothstep(tall.add(0.1), tall.sub(0.08), up.add(n.sub(0.5).mul(0.5))).toVar(), crest = smoothstep(tall.sub(0.5), tall, up.add(n.sub(0.5).mul(0.9))).toVar();
    const white = clamp(crest.mul(0.9).add(smoothstep(0.55, 0.75, n).mul(0.6)).add(smoothstep(0.22, 0, up).mul(0.5)), 0, 1).toVar();
    const a = body.mul(mix(0.78, 1, white)).toVar();
    If(a.lessThan(0.02), () => { Discard(); });
    return vec4(mix(mix(DEEP, LIT, up.add(n.mul(0.5))), FOAM, white).mul(a), a);
  })();
  m.name = 'warden wave';
  return m;
}

/** The wash on the floor: lace of foam, thickest under the wall and gone a few steps behind it. */
export const washShape = () => new THREE.RingGeometry(0.02, 1, 96, 4).rotateX(-Math.PI / 2);
export function washLook(behind: Node<'float'>) {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED });
  m.colorNode = Fn(() => {
    const far = length(positionGeometry.xz), p = varying(positionWorld.xz, 'vWash'), bend = fbm(p.mul(0.8).sub(clock.mul(0.2))).sub(0.5).mul(1.4);
    const near = smoothstep(float(1).sub(behind), 1, far).toVar(), lace = cracks(fbm(p.mul(1.5).add(bend)), 5).add(cracks(fbm(p.mul(3.3).sub(bend)), 6).mul(0.5)).toVar();
    const a = clamp(max(lace.mul(near.mul(1.3)), pow(near, 4).mul(0.8)), 0, 0.95).toVar();
    If(a.lessThan(0.02), () => { Discard(); });
    return vec4(mix(LIT.mul(0.5), FOAM, smoothstep(0.15, 0.6, a)).mul(a), a);
  })();
  m.name = 'warden wash';
  return m;
}
