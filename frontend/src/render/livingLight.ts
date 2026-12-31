// livingLight.ts: THE NIGHT WITHOUT END (world/law.ts, 'night'). Where the sun never comes up, what grows gives the light: grass at its tips, every crown, the far hills'
// woods. It breathes along the land in slow waves, its colour wanders from one valley to the next, it runs from crown to crown, and round the hero it wakes: rings of it run out over
// the grass from where they walk.
import { Color } from 'three';
import { exp, Fn, fract, If, length, mix, sin, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { lawHere } from '../world/climate.ts';
import { skyFrameRef } from './mood.ts';
import { windTime } from './windNode.ts';

/** 1 under that law; and once the sun is down some of it on the bed of the sea overhead. */
export const living = uniform(0).onRenderUpdate(() => { const law = lawHere(); return law === 'night' ? 1 : law === 'deep' ? 1 - skyFrameRef.current.daylight : 0; });
const heroX = uniform(0).onRenderUpdate(() => { const p = useGameStore.getState().playerRigidBodyRef?.current?.translation(); if (p) { heroZ.value = p.z; return p.x; } return undefined; });
const heroZ = uniform(0);

const lin = (hex: string) => vec3(...new Color(hex).toArray());
const TEAL = lin('#00E0B0'), AZURE = lin('#1668FF'), VIOLET = lin('#8A24FF'), ROSE = lin('#FF2C9C'), LIME = lin('#9CFF2E');

/** The colour of what grows on the ground at a world (x, z). */
export const landHue = (xz: Vec2): Vec3 => {
  const w = sin(xz.x.mul(0.0061).add(sin(xz.y.mul(0.0043)).mul(2.1))), v = sin(xz.y.mul(0.0083).sub(xz.x.mul(0.0031)).sub(0.7));
  return mix(mix(TEAL, AZURE, smoothstep(-0.3, 0.6, w)), VIOLET, smoothstep(0.45, 0.95, v)) as unknown as Vec3;
};
/** A crown's: it runs from one to the next over the wood, so that a tree keeps it whoever draws it, near or far. */
export const crownHue = (xz: Vec2): Vec3 => {
  const lot = fract(sin(xz.x.mul(0.19).add(sin(xz.y.mul(0.083)).mul(2.3))).mul(0.31).add(sin(xz.y.mul(0.23).sub(xz.x.mul(0.071))).mul(0.29)).add(0.55));
  return mix(mix(mix(TEAL, AZURE, smoothstep(0.26, 0.38, lot)), VIOLET, smoothstep(0.5, 0.62, lot)), mix(ROSE, LIME, smoothstep(0.9, 0.96, lot)), smoothstep(0.76, 0.86, lot)) as unknown as Vec3;
};
/** How far it is up at a world (x, z), 0 to 1. */
export const breathes = (xz: Vec2): Float => {
  const t = windTime, slow = sin(xz.x.mul(0.043).add(xz.y.mul(0.031)).sub(t.mul(0.5)).add(sin(xz.y.mul(0.021).add(t.mul(0.17))).mul(2.4))).mul(0.5).add(0.5);
  return slow.mul(slow).mul(0.7).add(0.18) as unknown as Float;
};
/** And round the hero: a pool of it, and the rings that leave it. */
export const wakes = (xz: Vec2): Float => {
  const d = length(xz.sub(vec2(heroX, heroZ))), ring = sin(d.mul(1.35).sub(windTime.mul(3.2))).mul(0.5).add(0.5);
  return exp(d.mul(d).div(-14)).mul(0.9).add(ring.mul(ring).mul(ring).mul(exp(d.div(-7))).mul(1.1)) as unknown as Float;
};
/** What a tree that stands at `xz` gives, worked out once for each of its corners and not for each point of the picture. */
export const treeGives = (xz: Vec2): Vec3 => varying(crownHue(xz).mul(breathes(xz)).mul(living), 'vLiving').setInterpolation('flat') as unknown as Vec3;
/** `of`, a colour and how far it is up, for a point of the picture, where there is this law and nothing where there is none: a land without it pays nothing. */
export const livingAt = (of: () => Node<'vec4'>): Node<'vec4'> => Fn(() => { const out = vec4(0).toVar(); If(living.greaterThan(0.01), () => { out.assign(of()); }); return out; })() as unknown as Node<'vec4'>;
