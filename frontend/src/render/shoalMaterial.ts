// shoalMaterial.ts: a shoal swims by itself (world/shoals.ts, Shoals.tsx): every fish follows one winding round, each a little behind, beside, over or under
// the next, beats its tail as it goes, and opens a way for whoever swims in among them. All of it is worked out from the clock, a fish at a time.
import * as THREE from 'three';
import { abs, attribute, cos, cross, float, Fn, length, max, mix, normalize, positionGeometry, positionPrevious, sin, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { NodeBuilder } from 'three/webgpu';
import type { Float, Vec3 } from '../types/nodes.ts';
import { CoverNodeMaterial, coverVaryings, eye } from './coverNodes.ts';
import { looksBack, windTime, windTimeWas } from './windNode.ts';

/** Floats of a fish: the round's middle and width; its rise, where in it, how fast round, how far behind; beside, over, how tall, metres long; the back's colour, a dice; the side's, how barred; the bars'. */
export const FISH_STRIDE = 24;
/** No fish is seen from further off, metres: they come up out of the blue. */
export const SEEN_M = 44;
export const who = uniform(new THREE.Vector3(0, -1e3, 0)), whoWas = uniform(new THREE.Vector3(0, -1e3, 0));

/** `wings`: it flies through the water on its fins, as a manta and a turtle do, and its tail only follows. */
export function createShoalMaterial(wings = false) {
  return new CoverNodeMaterial('shoals', Fn((_: unknown, builder: NodeBuilder) => {
    const home = attribute('iHome', 'vec4'), round = attribute('iRound', 'vec4'), own = attribute('iOwn', 'vec4');
    const back = attribute('iBack', 'vec4'), side = attribute('iSide', 'vec4'), bars = attribute('iBars', 'vec4'), paint = attribute('color', 'vec4');
    const dice = back.w, long = own.w, wide = home.w;
    const path = (s: Float) => vec3(sin(s).add(sin(s.mul(2.3).add(round.y)).mul(0.35)).mul(wide).mul(0.74), sin(s.mul(0.7).add(round.y)).mul(round.x), cos(s.mul(0.9).add(round.y)).add(cos(s.mul(1.7)).mul(0.35)).mul(wide).mul(0.74));
    const swims = (t: Float, from: Vec3) => {
      const s = t.mul(round.z).add(round.y).sub(round.w).toVar(), here = path(s).toVar(), way = normalize(path(s.add(0.03)).sub(here).mul(vec3(1, 0.6, 1)).add(vec3(1e-4, 0, 0))).toVar();
      const right = normalize(vec3(way.z.negate(), 0, way.x)).toVar(), up = cross(right, way).toVar();
      // None keeps its place to the inch.
      const drift = vec2(sin(t.mul(0.61).add(dice.mul(40))), sin(t.mul(0.47).add(dice.mul(71)))).mul(0.16);
      const at = home.xyz.add(here).add(right.mul(own.x.add(drift.x))).add(vec3(0, own.y.add(drift.y), 0)).toVar();
      const off = at.sub(from), near = float(1).sub(smoothstep(0.4, 3, length(off))).toVar();
      at.addAssign(normalize(off.mul(vec3(1, 0.5, 1)).add(right.mul(0.01))).mul(near.mul(1.7)));
      const g = positionGeometry, beat = t.mul(float(7).add(dice.mul(3))).add(dice.mul(60)), swing = sin(beat.sub(g.z.mul(5))).mul(smoothstep(-0.35, 0.55, g.z)).mul(0.11);
      const grow = float(1).sub(smoothstep(SEEN_M * 0.72, SEEN_M, length(at.sub(eye)))).mul(long);
      const out = abs(g.x), flap = sin(t.mul(float(1.7).add(dice.mul(0.4))).add(dice.mul(60)).sub(out.mul(2.6))).mul(smoothstep(0.08, 0.5, out)).mul(out).mul(0.62);
      const p = (wings ? vec3(g.x, g.y.add(flap), g.z) : vec3(g.x.add(swing), g.y.mul(own.z), g.z)).mul(grow);
      return { p: at.add(right.mul(p.x)).add(up.mul(p.y)).sub(way.mul(p.z)), right, up, way };
    };
    if (looksBack(builder)) positionPrevious.assign(swims(windTimeWas, whoWas).p);
    const { p, right, up, way } = swims(windTime, who), { albedo, normal, world, fx } = coverVaryings, n = attribute('normal', 'vec3');
    // `color`: how far down its side, how much of a bar, how much of its eye, and how thin (a fin).
    const skin = mix(mix(back.rgb, side.rgb, paint.x), bars.rgb, paint.y.mul(side.w)).mul(float(0.88).add(dice.mul(0.24)));
    albedo.assign(mix(skin, vec3(0.012), paint.z));
    normal.assign(normalize(right.mul(n.x).add(up.mul(n.y)).sub(way.mul(n.z))));
    world.assign(p);
    // Scales flash as a side turns to the sun.
    fx.assign(vec4(paint.w.mul(0.6).add(0.08), max(float(1.3).sub(paint.w), 0.2), 1, float(0.05)));
    return p;
  }), undefined, true);
}
