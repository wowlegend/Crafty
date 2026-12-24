import { Fn, If, cameraPosition, clamp, dot, exp2, floor, int, log2, max, mix, normalize, pow, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import * as THREE from 'three';
import { TUFT_SIDE } from './farTextures.ts';
import { TOPS, cloths } from './farLandMaps.ts';
import { skyFrameRef } from '../render/mood.ts';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';

// Grass from afar. Past the blades that are drawn one by one (render/sward), a meadow is still tufts with dark between them,
// tips the sun shines through, and a slope that never goes as dark as bare ground would: its blades stand every way, and some
// always face the light. The near ground (groundLook.ts) and the land past it (farGround.ts) both wear this, so a hill keeps its
// nap all the way out. Only the WebGPU path imports this module.

/** A tuft is this many metres across at the least, and this share of its distance from the eye: some ten points wide. */
const LEAST = 0.55, SEEN = 0.011;
const keyDir = uniform(new THREE.Vector3(0, 1, 0)).onRenderUpdate((_, self) => { self.value.fromArray(skyFrameRef.current.keyDir); }) as unknown as Vec3;

/** The picture's own mean, height and shade: what it fades to where its tufts are too fine to see. */
export const TUFT_MEAN = [0.45, 0.5] as const;
const MEAN = vec2(...TUFT_MEAN);
const TURN = 0.62, C = Math.cos(TURN), S = Math.sin(TURN);
/** The same tufts, turned, so that two sizes of them never line up. */
const turned = (p: Vec2) => vec2(p.x.mul(C).sub(p.y.mul(S)), p.x.mul(S).add(p.y.mul(C)));

/**
 * The tufts at world `xz`, `far` metres off: vec4(lean in x, lean in z, height, shade), each 0 to 1 but the leans. Two sizes are read, each twice the
 * other, and as you come nearer the smaller takes over: nothing pops, and there is always a tuft that the eye can make out.
 */
const tufts = (xz: Vec2, dx: Vec2, dy: Vec2, far: Float): Vec4 => {
  const step = log2(max(far.mul(SEEN), LEAST).div(LEAST)).toVar(), size = exp2(floor(step)).mul(LEAST * TUFT_SIDE).toVar(), over = step.sub(floor(step)).toVar();
  const small = texture(cloths.tops, xz.div(size)).depth(int(TOPS.tufts)).grad(dx.div(size), dy.div(size)).toVar();
  const large = texture(cloths.tops, turned(xz).div(size.mul(2)).add(0.37)).depth(int(TOPS.tufts)).grad(turned(dx).div(size.mul(2)), turned(dy).div(size.mul(2))).toVar();
  const a = small.xy.mul(2).sub(1), b0 = large.xy.mul(2).sub(1).toVar(), b = vec2(b0.x.mul(C).add(b0.y.mul(S)), b0.y.mul(C).sub(b0.x.mul(S)));
  // Two halves of unlike things are flatter than either: what the blend takes is given back.
  const back = max(over.mul(over).add(over.oneMinus().mul(over.oneMinus())), 0.5).sqrt();
  return vec4(mix(a, b, over).div(back), clamp(mix(small.zw, large.zw, over).sub(MEAN).div(back).add(MEAN), 0, 1)) as unknown as Vec4;
};

/**
 * What grass from afar does to a point: `tint` over its colour, and `bend` to add to its normal. `grown` 0 to 1 is how much of
 * the point is grass. The gradients `dx`, `dy` of the position are taken before any branch.
 */
export function farSward({ p, dx, dy, far, grown }: { p: Vec3; dx: Vec3; dy: Vec3; far: Float; grown: Float }): { tint: Vec3; bend: Vec3 } {
  const on = grown.mul(smoothstep(2, 14, far)).toVar('farGrown');
  const t = Fn(() => {
    const v = vec4(0, 0, MEAN).toVar();
    If(on.greaterThan(0.01), () => { v.assign(tufts(p.xz, dx.xz, dy.xz, far)); });
    return v;
  })().toVar('tuft');
  const view = p.sub(cameraPosition).div(max(far, 0.01));
  // Against the sun its light comes through the tips.
  const through = pow(max(dot(view, keyDir), 0), 3).mul(smoothstep(0.02, 0.2, keyDir.y)).toVar('through');
  const own = mix(vec3(0.88, 1, 1.02), vec3(1.14, 1.02, 0.86), t.w);
  const tip = mix(vec3(1.17, 1.24, 1.02), vec3(1.6, 1.66, 0.92), through).mul(own), root = vec3(0.42, 0.55, 0.5);
  const tint = mix(vec3(1), mix(root, tip, smoothstep(0.1, 0.8, t.z)), on) as unknown as Vec3;
  const bend = vec3(t.x.mul(0.8), 0, t.y.mul(0.8)).add(normalize(keyDir).mul(0.32)).mul(on) as unknown as Vec3;
  return { tint, bend };
}
