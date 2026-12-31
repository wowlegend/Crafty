// lawLook.ts: what a law (world/law.ts) does to what grows, for the shaders that draw it: near leaves (sward/leafShaders.ts), trees, far trees and the far woods' roof.
import { Color } from 'three';
import { clamp, dot, fract, max, min, mix, select, smoothstep, step, uniform, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';

/** `bloom` 1: every tree is in blossom; `gold` 1: the year is at its end, every tree in autumn and the grass ripe; `caps` 1: every tree is a mushroom; `deep` 1: the sea stands over the land, and the woods have its colours. lawSky.ts says so, once a frame. */
export const lawLook = { bloom: uniform(0), gold: uniform(0), caps: uniform(0), deep: uniform(0) };

/** The blossoms there are, one kind to a tree, each in the share of trees up to its number; and the same tree's leaves in autumn and in the sea. */
const KINDS = [[0.4, '#FFBCD8', '#FFB02E', '#35B79A'], [0.66, '#FF7FB0', '#F2701D', '#FF7F6A'], [0.88, '#FFF0F4', '#FFD65A', '#D9B848'], [1.1, '#D3A8FF', '#C93A22', '#A97CFF']] as const;
const linear = (hex: string) => new Color(hex).toArray(), wgsl = (hex: string) => linear(hex).map((v) => v.toFixed(4)).join(', ');
/** A leaf's own colour `c` as it is under the law. `own` is what sets a tree apart from the next: its hue, -1 to 1. */
export const inBlossom = (c: Vec3, own: Float): Vec3 => {
  const lot = fract(own.mul(3.7).add(8)), light = dot(c, vec3(0.3, 0.6, 0.1)).mul(6.5), kind = KINDS.reduceRight<Vec3>((rest, [upTo, hex, ripe, sunk]) => select(lot.lessThan(upTo), mix(mix(vec3(...linear(hex)), vec3(...linear(ripe)), lawLook.gold), vec3(...linear(sunk)), lawLook.deep).mul(clamp(light, 0.22, 1.05)), rest), c);
  return mix(c, kind, max(max(lawLook.bloom, lawLook.deep.mul(0.9)), lawLook.gold.mul(0.92))) as unknown as Vec3;
};
/** In the sea a tree is all of one colour, as a coral is: what sets it apart is then how light it is, which its twigs share. */
export const sunkOwn = (hue: Float, light: Float) => mix(hue, light.mul(3), lawLook.deep) as unknown as Float;
/** And what grass is multiplied by there. */
export const SEAGRASS = vec3(0.5, 0.94, 1.9);
const COATS = ['#FF6FA0', '#3CCFC0', '#6E9BFF'].map((hex) => vec3(...(new Color(hex).toArray() as [number, number, number]))) as unknown as [Vec3, Vec3, Vec3];
/** Where every tree is a mushroom they come in more colours than the swamp's: some are rose, turquoise or sky blue. What is pale on them stays so. */
export const capCoat = (c: Vec3, own: Float): Vec3 => {
  const lot = fract(own.mul(5.3).add(8)), top = max(c.r, max(c.g, c.b)), pale = min(c.r, min(c.g, c.b)).div(max(top, 0.01)), coat = select(lot.lessThan(0.7), COATS[0], select(lot.lessThan(0.86), COATS[1], COATS[2]));
  return mix(c, mix(coat.mul(top.mul(0.95)), c, smoothstep(0.16, 0.5, pale)), step(0.46, lot).mul(lawLook.caps)) as unknown as Vec3;
};
/** The same for a wood seen from afar, where kinds stand side by side: `lot` 0 to 1 over the land. */
export const woodInBlossom = (c: Vec3, lot: Float): Vec3 => {
  const light = clamp(dot(c, vec3(0.3, 0.6, 0.1)).mul(6), 0.2, 1);
  const other = mix(mix(vec3(...linear('#D8442E')), vec3(...linear('#7E5AD6')), smoothstep(0.35, 0.65, lot)), mix(vec3(...linear('#2FA88E')), vec3(...linear('#E8806A')), smoothstep(0.4, 0.8, lot)), lawLook.deep), is = max(lawLook.caps, lawLook.deep);
  return mix(c, mix(mix(mix(vec3(...linear('#FF8AB8')), vec3(...linear('#FFDDEA')), lot), mix(vec3(...linear('#E8641C')), vec3(...linear('#FFC040')), lot), lawLook.gold), other, is).mul(light), max(max(lawLook.bloom, lawLook.gold), is).mul(0.88)) as unknown as Vec3;
};
/** And in the leaves' own language: `blossom(c, own, much)`; over 1 it is autumn that has come so far, over 2 the sea. */
export const BLOSSOM_WGSL = /* wgsl */ `
fn blossom(c: vec3f, own: f32, much: f32) -> vec3f {
  if (much <= 0.) { return c; }
  let lot = fract(own * 3.7 + 8.); let light = clamp(dot(c, vec3f(.3, .6, .1)) * 6.5, .22, 1.05); var kind = c;
${[...KINDS].reverse().map(([upTo, hex, ripe, sunk]) => `  if (lot < ${upTo}) { kind = select(select(vec3f(${wgsl(hex)}), vec3f(${wgsl(ripe)}), much > 1.), vec3f(${wgsl(sunk)}), much > 2.) * light; }`).join('\n')}
  return mix(c, kind, select(select(much, much - 1., much > 1.), much - 2., much > 2.));
}`;
