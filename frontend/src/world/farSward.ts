import { Break, Fn, If, Loop, cameraPosition, clamp, dot, exp2, float, floor, int, log2, max, min, mix, mod, normalize, pow, select, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import * as THREE from 'three';
import type { Node } from 'three/webgpu';
import { SMALL } from '../render/small.ts';
import { TUFT_SIDE } from './farTextures.ts';
import { TOPS, cloths } from './farLandMaps.ts';
import { skyFrameRef } from '../render/mood.ts';
import { grassByNight, petalHue, petalNight, petalsGive } from '../render/petalLight.ts';
import { paleAt } from '../render/windNode.ts';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';
import { lawLook, SEAGRASS } from '../render/lawLook.ts';
import { breathes, landHue, living, wakes } from '../render/livingLight.ts';

// Grass from afar. Past the blades that are drawn one by one (render/sward), a meadow is still tufts with dark between them,
// tips the sun shines through, and a slope that never goes as dark as bare ground would: its blades stand every way, and some
// always face the light. The near ground (groundLook.ts) and the land past it (farGround.ts) both wear this, so a hill keeps its
// nap all the way out.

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
  // Every other size lies turned, whichever of the two it is read as, so what was the larger is itself still when it becomes the smaller.
  const odd = mod(floor(step), 2).greaterThan(0.5).toVar();
  const lie = (p: Vec2, turn: Node<'bool'>, aside: number) => select(turn, turned(p).add(aside), p) as unknown as Vec2;
  const read = (across: Float, turn: Node<'bool'>) => {
    const t = texture(cloths.tops, lie(xz.div(across) as Vec2, turn, 0.37)).depth(int(TOPS.tufts)).grad(lie(dx.div(across) as Vec2, turn, 0), lie(dy.div(across) as Vec2, turn, 0)).toVar(), lean = t.xy.mul(2).sub(1).toVar();
    return vec4(select(turn, vec2(lean.x.mul(C).add(lean.y.mul(S)), lean.y.mul(C).sub(lean.x.mul(S))), lean), t.zw).toVar();
  };
  const small = read(size, odd), large = read(size.mul(2) as Float, odd.not());
  // Two halves of unlike things are flatter than either: what the blend takes is given back.
  const back = max(over.mul(over).add(over.oneMinus().mul(over.oneMinus())), 0.5).sqrt();
  return vec4(mix(small.xy, large.xy, over).div(back), clamp(mix(small.zw, large.zw, over).sub(MEAN).div(back).add(MEAN), 0, 1)) as unknown as Vec4;
};

/** How tall a tuft stands for its breadth, how many times the look into the grass stops on its way down, and the furthest it goes along the ground, in tufts. */
const STANDS = 0.62, STOPS = SMALL ? 3 : 4, DEEP = 2.6;

/** How far ground of this colour is a river of flowers (world/blooms.ts, whose every kind has more blue in it than green): no other land is. */
export const flowering = (land: Vec3): Float => {
  const most = max(land.x, land.z);
  return smoothstep(0.1, 0.32, most.sub(land.y).div(max(most, 0.01))).mul(smoothstep(-0.01, 0.03, land.z.sub(land.y))) as unknown as Float;
};
/** The leaves that flowers stand in. */
export const LEAVES = vec3(0.2, 0.34, 0.1);

/**
 * What grass from afar does to a point: `tint` over its colour, and `bend` to add to its normal. `grown` 0 to 1 is how much of
 * the point is grass, `glow` the light it gives by itself, `land` its ground's own colour, `n` which way it faces. The gradients `dx`, `dy` of the position are taken before any branch.
 *
 * Grass stands: seen along the ground, the tufts in front hide the feet of those behind. So the look goes on from where it meets
 * the land's skin, which is taken for the grass's tops, down through them, and stops at the first tuft that reaches up to it.
 */
export function farSward({ p, n, dx, dy, far, grown, land }: { p: Vec3; n: Vec3; dx: Vec3; dy: Vec3; far: Float; grown: Float; land: Vec3 }): { tint: Vec3; bend: Vec3; glow: Vec3 } {
  const on = grown.mul(smoothstep(2, 14, far)).toVar('farGrown');
  const view = p.sub(cameraPosition).div(max(far, 0.01));
  const t = Fn(() => {
    const v = vec4(0, 0, MEAN).toVar();
    If(on.greaterThan(0.01), () => {
      const across = max(far.mul(SEEN), LEAST), steep = max(dot(view, n).negate(), 0.05), along = view.xz.div(steep).mul(STANDS).toVar(), long = along.length();
      along.mulAssign(min(float(1), float(DEEP).div(max(long, 0.01))).mul(across).div(STOPS));
      const at = p.xz.toVar(), stopped = float(0).toVar();
      v.assign(vec4(0));
      Loop(STOPS, ({ i }: { i: Node<'int'> }) => {
        const k = float(i), s = tufts(at.add(along.mul(k)) as Vec2, dx.xz, dy.xz, far).toVar(), high = float(0.86).sub(k.mul(0.86 / (STOPS - 1))).toVar();
        const meets = select(i.equal(STOPS - 1), float(1), smoothstep(high.sub(0.1), high.add(0.04), s.z)), new_ = meets.mul(stopped.oneMinus()).toVar();
        // z: how light it is there, for how high the look stopped and how high the tuft itself stands
        v.addAssign(vec4(s.xy, s.z.mul(0.45).add(high.mul(0.55)), s.w).mul(new_));
        stopped.addAssign(new_);
        If(stopped.greaterThan(0.999), () => { Break(); }); // no light comes from under a tuft that hides all
      });
    });
    return v;
  })().toVar('tuft');
  // Against the sun its light comes through the tips.
  const through = pow(max(dot(view, keyDir), 0), 3).mul(smoothstep(0.02, 0.2, keyDir.y)).toVar('through');
  const own = mix(vec3(0.76, 0.9, 0.98), vec3(1.22, 1.06, 0.8), t.w);
  const tip = mix(vec3(1.12, 1.16, 1), vec3(1.6, 1.66, 0.92), through).mul(own), root = vec3(0.42, 0.55, 0.5);
  // Flowers stand on the tallest tufts, in green.
  const petals = mix(LEAVES.div(max(land, vec3(0.02))), vec3(1.4), smoothstep(0.1, 0.36, t.z)).mul(mix(vec3(1), petalHue(land).div(max(land, vec3(0.02))).mul(0.6), petalNight));
  const gust = mix(vec3(0.93), vec3(1.55, 1.5, 1.7), paleAt(p.xz as unknown as Vec2)); // no far hill lies still
  const tint = mix(vec3(1), mix(root, tip, smoothstep(0.12, 0.95, t.z)).mul(gust).mul(mix(vec3(1), petals, flowering(land))), on).mul(mix(float(1), grassByNight, grown)).mul(mix(vec3(1), vec3(0.86, 0.52, 0.15).mul(dot(land, vec3(0.3, 0.6, 0.1)).mul(3)).div(max(land, vec3(0.015))), lawLook.gold.mul(grown).mul(flowering(land).oneMinus()).mul(0.85))).mul(mix(vec3(1), SEAGRASS, lawLook.deep.mul(grown).mul(flowering(land).oneMinus()))) as unknown as Vec3;
  const bend = vec3(t.x.mul(0.8), 0, t.y.mul(0.8)).add(normalize(keyDir).mul(0.32)).mul(on) as unknown as Vec3;
  // By night the petals shine (render/petalLight.ts), and the leaves between them stay dark.
  const glow = Fn(() => {
    const g = vec3(0).toVar();
    If(petalNight.greaterThan(0.01), () => { g.assign(petalHue(land).mul(flowering(land)).mul(smoothstep(0.3, 0.85, t.z)).mul(on).mul(petalsGive(p.xz as unknown as Vec2))); });
    If(living.greaterThan(0.01), () => { const xz = p.xz as unknown as Vec2; g.addAssign(landHue(xz).mul(smoothstep(0.2, 0.9, t.z)).mul(on).mul(breathes(xz).add(wakes(xz))).mul(mix(0.95, 0.4, lawLook.deep))); }); // in the night without end all grass does
    return g;
  })().toVar('petalGlow') as unknown as Vec3;
  return { tint, bend, glow };
}
