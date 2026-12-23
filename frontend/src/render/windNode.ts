import { Fn, uniform, vec2, vec3, float, sin, dot, mix, smoothstep } from 'three/tsl';
import type { Vec2 } from '../types/nodes.ts';
import { WIND_DIR, wind } from './wind.ts';

// render/wind.js as nodes. WebGPU path only (three/tsl stays out of the boot bundle).
export const windTime = uniform(0).onFrameUpdate(() => wind.time);
export const windStrength = uniform(wind.strength).onFrameUpdate(() => wind.strength);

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
