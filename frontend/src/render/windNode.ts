import { Vector4 } from 'three';
import { Fn, If, uniform, vec2, vec3, float, sin, dot, exp, length, max, mix, smoothstep } from 'three/tsl';
import type { NodeBuilder } from 'three/webgpu';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import { GUST_PALE, WIND_DIR, wind, windBefore } from './wind.ts';

// render/wind.ts as nodes.
export const windTime = uniform(0).onFrameUpdate(() => wind.time);
const windStrength = uniform(wind.strength).onFrameUpdate(() => wind.strength);
/** Whether the picture being built is one of several that make one over time, and asks where each point was a frame ago (`positionPrevious`). */
export const looksBack = (builder: NodeBuilder) => (builder as NodeBuilder & { needsPreviousData(): boolean }).needsPreviousData();
/** The wind's time a frame ago. */
export const windTimeWas = uniform(0).onFrameUpdate(() => windBefore.time);
const strengthWas = uniform(wind.strength).onFrameUpdate(() => windBefore.strength);
const [blasts, blastsWas] = [wind, windBefore].map((w) => w.blasts.map((at) => uniform(new Vector4()).onFrameUpdate((_, self) => self.value.set(...at))));

/**
 * The wind at a world (x, z): xy its direction there (it wanders a little), z how hard it blows, 0 to 1. Gusts are broad
 * fronts some 30 m apart that travel downwind, with a slower lull over them; no texture is read. A plant bends by
 * `dir * gust * itsReach`, and adds its own quick flutter on top.
 */
const gusts = (xz: Vec2, t: Float) => {
  const along = dot(xz, vec2(...WIND_DIR)), across = dot(xz, vec2(-WIND_DIR[1], WIND_DIR[0]));
  const front = sin(along.mul(0.21).sub(t.mul(1.7)).add(sin(across.mul(0.09).add(t.mul(0.23))).mul(1.6)));
  const lull = sin(along.mul(0.031).sub(t.mul(0.31)).add(across.mul(0.017)));
  return { along, across, gust: smoothstep(-0.7, 1, front.mul(0.7).add(lull.mul(0.5))) };
};
const blowing = (t: Float, strength: Float) => Fn(([xz]: [Vec2]) => {
  const dir = vec2(...WIND_DIR), { across, gust } = gusts(xz, t);
  const turn = sin(across.mul(0.05).add(t.mul(0.4))).mul(0.35);
  const d = vec2(dir.x.sub(dir.y.mul(turn)), dir.y.add(dir.x.mul(turn)));
  return vec3(d, mix(float(0.25), float(1), gust).mul(strength));
});
export const windAt = blowing(windTime, windStrength), windWas = blowing(windTimeWas, strengthWas);
/** How pale grass is at a world (x, z), 0 to 1: where a gust lays it over it shows its backs, in waves of a few metres that run with it, so one sees the
 *  wind go over a hill. swardShaders.ts has the same sums. */
export const paleAt = (xz: Vec2): Float => {
  const { along, across, gust } = gusts(xz, windTime);
  return smoothstep(GUST_PALE, 1, gust).mul(smoothstep(-0.2, 0.95, sin(along.mul(0.78).sub(windTime.mul(6.3)).add(sin(across.mul(0.24).add(windTime.mul(0.5))).mul(1.9)))).mul(0.8).add(0.2)) as unknown as Float;
};

/** The same for what grows low, and what blows on the ground near by (wind.ts blow) drive over it: a ring that runs out, harder than any gust, with a
 *  pull inward behind its front. `z` can pass 2. */
const stirring = (blown: (xz: Vec2) => Vec3, blasts: typeof blastsWas) => Fn(([xz]: [Vec2]) => {
  const blows = blown(xz).toVar();
  for (const blast of blasts) If(blast.w.greaterThan(0), () => {
    const off = xz.sub(blast.xy), r = max(length(off), 0.05).toVar(), k = r.sub(blast.z).div(0.8).toVar(), back = k.add(1.7);
    const flow = blows.xy.mul(blows.z).add(off.div(r).mul(exp(k.mul(k).negate()).sub(exp(back.mul(back).negate()).mul(0.45))).mul(blast.w)).toVar();
    const hard = max(length(flow), 0.001).toVar();
    blows.assign(vec3(flow.div(hard), hard));
  });
  return blows;
});
export const stirredAt = stirring(windAt, blasts), stirredWas = stirring(windWas, blastsWas);
