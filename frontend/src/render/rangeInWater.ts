import { Fn, If, dot, max, smoothstep, vec4 } from 'three/tsl';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';
import { fromAfarNode } from './heightFogNode.ts';
import { bandAt, rangeHere, rangeHides, rangeLight, rangeLit, rangePicture } from './rangeLook.ts';

/** The range as still water holds it: its light along `dir`, and how much of it there is. From its picture as it was painted, before a crown was cut out of it: whatever hangs
 *  in pieces over the land, in a lake the great mountain stands whole, as it was once and will be again. */
export const rangeInWater = Fn(([dir]: [Vec3]) => {
  const seen = vec4(0).toVar(), { up, at } = bandAt(dir), { hours, last, peak, from, key, sky } = rangeLight;
  If(rangeHere.greaterThan(0).and(up.lessThan(1)), () => {
    const painted = rangePicture.sample(at).level(1).toVar(), lit = rangeLit.sample(at).level(1).toVar(), sun = lit.mul(lit).toVar();
    const light = (key as unknown as Vec3).mul(dot(sun, hours)).add(sky as unknown as Vec3).add((peak as unknown as Vec3).mul(dot(sun, last).mul(0.84).add(0.16)).mul(smoothstep(from, from.add(0.09), dir.y)));
    const far = fromAfarNode(painted.rgb.mul(painted.rgb).mul(light) as unknown as Vec3, dir, max(painted.a, 0.35) as unknown as Float, smoothstep(0.075, -0.004, dir.y) as unknown as Float) as unknown as Vec4;
    seen.assign(vec4(far.rgb, far.a.mul(rangeHides(painted.a as unknown as Float)).mul(rangeHere).mul(smoothstep(1, 0.98, up))));
  });
  return seen;
});
