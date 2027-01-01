// hallNode.ts — a hall's stone: a photograph, the colour and the light its mason worked out for each corner, and the light the water
// throws on the walls over it.
import { MeshStandardNodeMaterial, type Node, type TextureNode } from 'three/webgpu';
import { Fn, abs, attribute, exp, float, mix, normalLocal, normalize, positionGeometry, positionWorld, select, smoothstep, texture, time, transformNormalToView, uniform, varying, vec2, vec3, clamp } from 'three/tsl';
import { DoubleSide, FrontSide } from 'three';
import { FULL } from './bake.ts';
import type { Water } from './look.ts';
import { water as sea } from '../../render/waterNodes.ts';

export interface Cut { map: TextureNode; relief: TextureNode; tile: number; bump: number; rough: number; metal: number; /** Seen from both sides: a leaf. */ thin?: boolean }

/** Light through moving water, on a plane: two of the sea's own webs that slide over each other. */
const caustic = (at: Node<'vec2'>, t: Node<'float'>) => {
  const a = texture(sea.webs, at.div(6.4).add(vec2(t.mul(0.034), t.mul(0.021)))).r, b = texture(sea.webs, vec2(at.y, at.x.negate()).div(8.3).add(vec2(t.mul(-0.027), t.mul(0.031)))).r;
  return a.mul(b).mul(3).add(a.add(b).mul(0.16));
};

export function hallNode({ map, relief, tile, bump, rough, metal, thin = false }: Cut, water: Water) {
  const m = new MeshStandardNodeMaterial({ metalness: metal, side: thin ? DoubleSide : FrontSide });
  const at = varying(positionGeometry, 'vHall'), n = normalize(varying(normalLocal, 'vWay')), way = abs(n);
  // Every stone is a flat face, so it is laid from the one side it looks to most, unstretched, and not from three at once.
  const p = at.div(tile), up = way.y.greaterThan(way.x).and(way.y.greaterThan(way.z)), east = way.x.mul(1.02).greaterThanEqual(way.z);
  const uv = select(up, p.xz.add(0.37), select(east, vec2(p.z.div(way.x), p.y), vec2(p.x.div(way.z).add(0.71), p.y)));
  const photo = mix(texture(map, uv).rgb.mul(2), vec3(1), water.clean ?? 0).toVar(), rel = texture(relief, uv).xyz.toVar(), slope = rel.xy.mul(2).sub(1).mul(bump).toVar();
  const bent = select(up, vec3(slope.x.add(n.x), n.y, slope.y.add(n.z)), select(east, vec3(n.x, slope.y.add(n.y), slope.x.add(n.z)), vec3(slope.x.add(n.x), slope.y.add(n.y), n.z)));
  const own = attribute<'vec3'>('tone', 'vec3').mul(FULL), baked = varying(attribute<'vec4'>('lit', 'vec4')), lit = baked.rgb.mul(FULL);
  // What a hall has none of costs its points nothing: no water here, no dark that lifts there.
  const dark = water.dusk === undefined ? null : uniform(0).onRenderUpdate(() => water.dusk ?? 0), under = (deep: readonly [number, number, number]) => (dark ? mix(vec3(1), vec3(...deep), dark) : vec3(1));
  let colour = photo.mul(varying(own)).mul(under([0.24, 0.19, 0.52])), glow = photo.mul(lit).mul(under([0.16, 0.13, 0.3])), shine = mix(float(1), rel.z.mul(2), 0.6).mul(rough);
  if (water.strength > 0) {
    const over = positionWorld.y.sub(uniform(water.face).onRenderUpdate(() => water.face)), wet = smoothstep(0.5, -0.1, over);
    colour = colour.mul(mix(float(1), 0.72, wet));
    shine = shine.mul(mix(float(1), 0.6, wet.mul(n.y.greaterThan(-0.5).select(1, 0))));
    // Bright under the face and just over it, on whatever looks down or sideways at the water, and gone some metres up.
    const lay = select(way.y.greaterThan(0.6), at.xz, vec2(at.x.add(at.z), at.y.mul(0.7)));
    // Under it the web lies on the floor, and walls, which the light only grazes, have a breath of it: as bright there, it hid their stone like white lightning.
    const near = select(over.greaterThan(0), exp(over.div(-4.2)).mul(clamp(float(0.75).sub(n.y.mul(0.75)), 0, 1)), mix(float(0.18), float(0.46), smoothstep(0.1, 0.8, n.y))).mul(uniform(0).onRenderUpdate(() => (water.dry ? 0.25 : 1)));
    glow = glow.add(photo.mul(own).mul(vec3(0.35, 1, 0.86)).mul(caustic(lay, time)).mul(near).mul(water.strength));
  }
  m.colorNode = colour;
  m.normalNode = transformNormalToView(normalize(bent));
  m.roughnessNode = clamp(shine, 0.06, 1);
  m.emissiveNode = glow;
  // No shadow map reaches down here well enough: the sun comes only where a corner can see the sky.
  m.receivedShadowNode = Fn(([shadow]: [Node<'float'>]) => shadow.mul(baked.a)) as unknown as () => Node; // its types leave out the shadow it is handed
  return m;
}
