// hallNode.ts — a hall's stone: a photograph, the colour and the light its mason
// worked out for each corner, and the light the water throws on the walls over it.
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { Fn, abs, attribute, cos, exp, float, fract, length, mix, normalLocal, normalize, positionGeometry, positionWorld, pow, select, sin, smoothstep, texture, time, transformNormalToView, uniform, varying, vec2, vec3, clamp } from 'three/tsl';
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
  // Every stone is a flat face, so it is laid from the one side it looks to most, unstretched, and not from three at once.
  const p = at.div(tile), up = way.y.greaterThan(way.x).and(way.y.greaterThan(way.z)), east = way.x.mul(1.02).greaterThanEqual(way.z);
  const uv = select(up, p.xz.add(0.37), select(east, vec2(p.z.div(way.x), p.y), vec2(p.x.div(way.z).add(0.71), p.y)));
  const photo = mix(texture(map, uv).rgb.mul(2), vec3(1), water.clean ?? 0).toVar(), rel = texture(relief, uv).xyz.toVar(), slope = rel.xy.mul(2).sub(1).mul(bump).toVar();
  const bent = select(up, vec3(slope.x.add(n.x), n.y, slope.y.add(n.z)), select(east, vec3(n.x, slope.y.add(n.y), slope.x.add(n.z)), vec3(slope.x.add(n.x), slope.y.add(n.y), n.z)));
  const own = attribute<'vec3'>('tone', 'vec3').mul(FULL), baked = varying(attribute<'vec4'>('lit', 'vec4')), lit = baked.rgb.mul(FULL);
  const face = uniform(water.face).onRenderUpdate(() => water.face), over = positionWorld.y.sub(face);
  const wet = smoothstep(0.5, -0.1, over), dusk = uniform(0).onRenderUpdate(() => water.dusk ?? 0);
  m.colorNode = photo.mul(varying(own)).mul(mix(float(1), 0.72, wet)).mul(mix(vec3(1), vec3(0.24, 0.19, 0.52), dusk));
  m.normalNode = transformNormalToView(normalize(bent));
  m.roughnessNode = clamp(mix(float(1), rel.z.mul(2), 0.6).mul(rough).mul(mix(float(1), 0.6, wet.mul(n.y.greaterThan(-0.5).select(1, 0)))), 0.06, 1);
  // Bright under the face and just over it, on whatever looks down or sideways at the water, and gone some metres up.
  const lay = select(way.y.greaterThan(0.6), at.xz, vec2(at.x.add(at.z), at.y.mul(0.7)));
  const near = select(over.greaterThan(0), exp(over.div(-4.2)).mul(clamp(float(0.75).sub(n.y.mul(0.75)), 0, 1)), float(0.85)).mul(uniform(0).onRenderUpdate(() => (water.dry ? 0.25 : 1)));
  const sea = vec3(0.35, 1, 0.86).mul(caustic(lay, time.mul(0.55))).mul(near).mul(water.strength);
  m.emissiveNode = photo.mul(lit).mul(mix(vec3(1), vec3(0.16, 0.13, 0.3), dusk)).add(photo.mul(own).mul(sea));
  // No shadow map reaches down here well enough: the sun comes only where a corner can see the sky.
  m.receivedShadowNode = Fn(([shadow]: [Node<'float'>]) => shadow.mul(baked.a)) as unknown as () => Node; // its types leave out the shadow it is handed
  return m;
}
