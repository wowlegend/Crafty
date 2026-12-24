import { Vector4 } from 'three';
import { Fn, If, uniform, vec2, vec3, float, sin, dot, exp, length, max, mix, smoothstep } from 'three/tsl';
import type { Vec2 } from '../types/nodes.ts';
import { WIND_DIR, wind } from './wind.ts';

// render/wind.js as nodes. WebGPU path only (three/tsl stays out of the boot bundle).
export const windTime = uniform(0).onFrameUpdate(() => wind.time);
export const windStrength = uniform(wind.strength).onFrameUpdate(() => wind.strength);
const blasts = wind.blasts.map((at) => uniform(new Vector4()).onFrameUpdate((_, self) => self.value.set(...at)));

/**
 * The wind at a world (x, z): xy its direction there (it wanders a little), z how hard it blows, 0 to 1. Gusts are broad
 * fronts some 30 m apart that travel downwind, with a slower lull over them; no texture is read. A plant bends by
 * `dir * gust * itsReach`, and adds its own quick flutter on top.
 */
export const windAt = Fn(([xz]: [Vec2]) => {
  const dir = vec2(...WIND_DIR);
  const along = dot(xz, dir);
  const across = dot(xz, vec2(-WIND_DIR[1], WIND_DIR[0]));
  const t = windTime;
  const front = sin(along.mul(0.21).sub(t.mul(1.7)).add(sin(across.mul(0.09).add(t.mul(0.23))).mul(1.6)));
  const lull = sin(along.mul(0.031).sub(t.mul(0.31)).add(across.mul(0.017)));
  const gust = smoothstep(-0.7, 1, front.mul(0.7).add(lull.mul(0.5)));
  const turn = sin(across.mul(0.05).add(t.mul(0.4))).mul(0.35);
  const d = vec2(dir.x.sub(dir.y.mul(turn)), dir.y.add(dir.x.mul(turn)));
  return vec3(d, mix(float(0.25), float(1), gust).mul(windStrength));
});

/** The same for what grows low, and what blows on the ground near by (wind.ts blow) drive over it: a ring that runs out, harder than any gust, with a
 *  pull inward behind its front. `z` can pass 2. */
export const stirredAt = Fn(([xz]: [Vec2]) => {
  const blows = windAt(xz).toVar();
  for (const blast of blasts) If(blast.w.greaterThan(0), () => {
    const off = xz.sub(blast.xy), r = max(length(off), 0.05).toVar(), k = r.sub(blast.z).div(0.8).toVar(), back = k.add(1.7);
    const flow = blows.xy.mul(blows.z).add(off.div(r).mul(exp(k.mul(k).negate()).sub(exp(back.mul(back).negate()).mul(0.45))).mul(blast.w)).toVar();
    const hard = max(length(flow), 0.001).toVar();
    blows.assign(vec3(flow.div(hard), hard));
  });
  return blows;
});
