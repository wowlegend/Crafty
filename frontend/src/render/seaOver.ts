// seaOver.ts: the law of the sea overhead (world/law.ts): its face seen from below, for the sky (skyDomeNodeMaterial.ts), and the web of light its waves
// throw over all that stands under them, for the land (cloudFieldNode.ts).
import { cameraPosition, clamp, cos, exp, float, length, max, mix, pow, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import { windTime } from './windNode.ts';

/** How high its face stands, metres. */
const FACE = 150;

/** Light through waves at `at`, metres: bright threads that close and open, 0 to about 1. */
export function lightWeb(at: Vec2, turns = 3): Float {
  const p = at.toVar(), q = p.toVar(), web = float(0).toVar(), t = windTime.mul(0.5);
  for (let k = 1; k <= turns; k++) {
    const a = t.mul(1 + 0.31 * k), b = t.mul(1.1 - 0.17 * k);
    q.assign(p.add(vec2(cos(a.sub(q.x)).add(sin(b.add(q.y))), sin(b.sub(q.y)).add(cos(a.add(q.x))))));
    web.addAssign(float(1).div(max(length(vec2(sin(q.x.add(a)), cos(q.y.add(b)))), 0.035)));
  }
  return clamp(web.div(turns).sub(0.72).mul(0.3), 0, 1).pow(1.3) as unknown as Float;
}

/** How bright that web lies on `at`, of the sun's own light. */
export const webOnLand = (at: Vec3, sun: Vec3, up: Float) => mix(0.55, 2.6, lightWeb(at.xz.add(sun.xz.mul(float(FACE).sub(at.y).div(up))).mul(0.42))) as unknown as Float;

/** The sky's colour `col` along `dir` with the sea for a sky. */
export function faceFromBelow(col: Vec3, dir: Vec3, sun: Vec3, day: Float): Vec3 {
  const h = max(dir.y, 0.04), off = float(FACE).sub(cameraPosition.y.mul(0.5)).div(h), at = cameraPosition.xz.add(dir.xz.mul(off)).mul(0.055);
  const near = exp(off.sub(FACE).mul(-0.0042)), web = lightWeb(at).mul(0.75).add(lightWeb(at.mul(2.7).add(9), 2).mul(0.4));
  const s = max(dir.dot(sun), 0), shine = pow(s, 6).mul(0.5).add(pow(s, 40).mul(1.3)).mul(web.mul(1.3).add(0.5));
  // Shafts come down from the brightest of it.
  return col.add(vec3(0.62, 1, 0.94).mul(web.mul(0.55).add(shine)).mul(near).mul(smoothstep(0.02, 0.4, h)).mul(day)) as unknown as Vec3;
}
