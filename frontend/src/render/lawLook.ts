// lawLook.ts: what a law (world/law.ts) does to what grows, for the shaders that draw it: near leaves (sward/leafShaders.ts), trees, far trees and the far woods' roof.
import { Color } from 'three';
import { clamp, dot, fract, mix, select, uniform, vec3 } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';

/** `bloom` 1: every tree is in blossom. lawSky.ts says so, once a frame. */
export const lawLook = { bloom: uniform(0) };

/** The blossoms there are, one kind to a tree, each in the share of trees up to its number. */
const KINDS = [[0.4, '#FFBCD8'], [0.66, '#FF7FB0'], [0.88, '#FFF0F4'], [1.1, '#D3A8FF']] as const;
const linear = (hex: string) => new Color(hex).toArray();
/** A leaf's own colour `c` as it is under the law. `own` is what sets a tree apart from the next: its hue, -1 to 1. */
export const inBlossom = (c: Vec3, own: Float): Vec3 => {
  const lot = fract(own.mul(3.7).add(8)), light = dot(c, vec3(0.3, 0.6, 0.1)).mul(6.5), kind = KINDS.reduceRight<Vec3>((rest, [upTo, hex]) => select(lot.lessThan(upTo), vec3(...linear(hex)).mul(clamp(light, 0.22, 1.05)), rest), c);
  return mix(c, kind, lawLook.bloom) as unknown as Vec3;
};
/** The same for a wood seen from afar, where kinds stand side by side: `lot` 0 to 1 over the land. */
export const woodInBlossom = (c: Vec3, lot: Float): Vec3 => {
  const light = clamp(dot(c, vec3(0.3, 0.6, 0.1)).mul(6), 0.2, 1);
  return mix(c, mix(vec3(...linear('#FF8AB8')), vec3(...linear('#FFDDEA')), lot).mul(light), lawLook.bloom.mul(0.88)) as unknown as Vec3;
};
/** And in the leaves' own language: `blossom(c, own, much)`. */
export const BLOSSOM_WGSL = /* wgsl */ `
fn blossom(c: vec3f, own: f32, much: f32) -> vec3f {
  if (much <= 0.) { return c; }
  let lot = fract(own * 3.7 + 8.); let light = clamp(dot(c, vec3f(.3, .6, .1)) * 6.5, .22, 1.05); var kind = c;
${[...KINDS].reverse().map(([upTo, hex]) => `  if (lot < ${upTo}) { kind = vec3f(${linear(hex).map((v) => v.toFixed(4)).join(', ')}) * light; }`).join('\n')}
  return mix(c, kind, much);
}`;
