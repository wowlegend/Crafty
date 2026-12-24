// hallNode.ts — a hall's stone for three's WebGPURenderer: a photograph laid from three sides, the colour and the light its mason
// worked out for each corner, and the light the water throws on the walls over it. Only the WebGPU path imports it.
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { Fn, abs, attribute, cos, dot, exp, float, fract, length, mix, normalLocal, normalize, positionGeometry, positionWorld, pow, select, sin, smoothstep, texture, time, transformNormalToView, uniform, varying, vec2, vec3, clamp } from 'three/tsl';
import { DoubleSide, FrontSide, type Texture } from 'three';
import { FULL } from './bake.ts';
import type { Water } from './look.ts';

export interface Cut { map: Texture; relief: Texture; tile: number; bump: number; rough: number; metal: number; /** Seen from both sides: a leaf. */ thin?: boolean }

/** Light through moving water, on a plane: four waves that bend one another. */
const caustic = Fn(([at, t]: [Node<'vec2'>, Node<'float'>]) => {
  const p = fract(at.mul(0.2)).mul(Math.PI * 2).sub(250).toVar(), i = p.toVar(), c = float(1).toVar();
  for (let n = 1; n <= 3; n++) {
    const s = t.mul(1 - 3.5 / (n + 1)).toVar();
    i.assign(p.add(vec2(cos(s.sub(i.x)).add(sin(s.add(i.y))), sin(s.sub(i.y)).add(cos(s.add(i.x))))));
    c.addAssign(float(1).div(length(vec2(p.x.div(sin(i.x.add(s)).div(0.005)), p.y.div(cos(i.y.add(s)).div(0.005))))));
  }
  return clamp(pow(abs(float(1.17).sub(pow(c.div(3), 1.4))), 8), 0, 1.6);
});

export function hallNode({ map, relief, tile, bump, rough, metal, thin = false }: Cut, water: Water) {
  const m = new MeshStandardNodeMaterial({ metalness: metal, side: thin ? DoubleSide : FrontSide });
  const at = varying(positionGeometry, 'vHall'), n = normalize(varying(normalLocal, 'vWay')), way = abs(n);
  const p = at.div(tile), sharp = pow(way, vec3(8)), w = sharp.div(dot(sharp, vec3(1)));
  const uv = [p.zy, p.xz.add(0.37), p.xy.add(0.71)];
  const [ca, cb, cc] = uv.map((u) => texture(map, u).rgb), [ra, rb, rc] = uv.map((u) => texture(relief, u).xyz);
  const slope = (t: Node<'vec3'>) => t.xy.mul(2).sub(1).mul(bump), a = slope(ra), b = slope(rb), c = slope(rc);
  const bent = vec3(n.x, a.y.add(n.y), a.x.add(n.z)).mul(w.x).add(vec3(b.x.add(n.x), n.y, b.y.add(n.z)).mul(w.y)).add(vec3(c.x.add(n.x), c.y.add(n.y), n.z).mul(w.z));
  const photo = ca.mul(w.x).add(cb.mul(w.y)).add(cc.mul(w.z)).mul(2).toVar();
  const own = attribute<'vec3'>('tone', 'vec3').mul(FULL), lit = attribute<'vec3'>('lit', 'vec3').mul(FULL);
  const face = uniform(water.face).onRenderUpdate(() => water.face), over = positionWorld.y.sub(face);
  const wet = smoothstep(0.5, -0.1, over);
  m.colorNode = photo.mul(varying(own)).mul(mix(float(1), 0.72, wet));
  m.normalNode = transformNormalToView(normalize(bent));
  m.roughnessNode = clamp(mix(float(1), ra.z.mul(w.x).add(rb.z.mul(w.y)).add(rc.z.mul(w.z)).mul(2), 0.6).mul(rough).mul(mix(float(1), 0.45, wet)), 0.06, 1);
  // Bright under the face and just over it, on whatever looks down or sideways at the water, and gone some metres up.
  const lay = select(way.y.greaterThan(0.6), at.xz, vec2(at.x.add(at.z), at.y.mul(0.7)));
  const near = select(over.greaterThan(0), exp(over.div(-4.2)).mul(clamp(float(0.75).sub(n.y.mul(0.75)), 0, 1)), float(0.85)).mul(uniform(0).onRenderUpdate(() => (water.dry ? 0.25 : 1)));
  const sea = vec3(0.35, 1, 0.86).mul(caustic(lay, time.mul(0.55))).mul(near).mul(water.strength);
  m.emissiveNode = photo.mul(varying(lit)).add(photo.mul(own).mul(sea));
  return m;
}
