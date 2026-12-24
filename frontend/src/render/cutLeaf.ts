import { Fn, If, vec3, float, abs, floor, fract, sin, cos, fwidth, max, min, mix, pow, smoothstep, select, clamp } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';

// Great leaves whose edge, slits and veins are cut in the picture and not in corners: a frond of thirty leaflets is a strip of a few triangles
// (coverModels.ts `leaf`, its `cut`). Such a strip tells every corner its place on the leaf, across from 0 to 1 and along from its foot to its tip,
// and in the third number which leaf it is, less than -2, with the leaf's own dice behind the point.

export const CUTS = Object.freeze({ frond: 2, banana: 3, monstera: 4 });
export type Cut = keyof typeof CUTS;

const chance = (n: Float) => fract(sin(n.mul(12.9898)).mul(43758.547));

/** x: above nought where there is leaf. y: how light its green is there. z: how much of a pale rib it is. All else is leaf, as light as it was. */
export const cutLeaf = (at: Vec3) => Fn(() => {
  const step = max(max(fwidth(at.x), fwidth(at.y)), 1e-4).toVar();
  const told = vec3(1, 1, 0).toVar();
  If(at.z.lessThan(-1.5), () => {
    const which = floor(at.z.negate()).toVar(), own = fract(at.z.negate()).toVar(), side = select(at.x.lessThan(0.5), float(0), float(1)).toVar();
    const x = abs(at.x.sub(0.5)).mul(2).toVar(), t = at.y.toVar(), near = float(1).sub(smoothstep(0.012, 0.045, step)).toVar();
    If(which.lessThan(2.5), () => {
      // A fern's frond: leaflets swept toward its tip, scalloped, each with a rib of its own.
      const s = t.sub(x.mul(0.085)).mul(17).add(side.mul(0.5)).toVar(), foot = clamp(floor(s).add(0.5).sub(side.mul(0.5)).div(17), 0, 1).toVar(), off = abs(fract(s).sub(0.5)).mul(2).toVar();
      const long = pow(max(sin(min(foot.mul(0.84).add(0.17), 1).mul(3.1416)), 0), 0.75).mul(float(1).sub(foot.mul(0.25))).toVar(), out = x.div(max(long, 0.02)).toVar();
      const thick = mix(float(0.96), pow(max(float(1).sub(out), 0), 0.55).mul(float(0.84).add(cos(x.mul(62)).mul(0.2))), near);
      told.x.assign(max(min(thick.sub(off), float(1).sub(out)), float(0.05).sub(x)));
      told.z.assign(max(float(1).sub(smoothstep(0.03, 0.06, x)).mul(0.8), float(1).sub(smoothstep(0.05, 0.16, off)).mul(0.4)).mul(near));
      told.y.assign(mix(float(0.86), float(1.12), off.mul(near).oneMinus()).mul(mix(0.82, 1.12, x)));
    }).ElseIf(which.lessThan(3.5), () => {
      // A banana's: ribs side by side from its spine to its edge, and the wind has torn it along some of them.
      const s = t.sub(x.mul(0.1)).mul(13).add(side.mul(0.37)).toVar(), seam = floor(s.add(0.5)).toVar(), h = chance(seam.add(side.mul(31)).add(own.mul(97))).toVar();
      const gap = x.sub(mix(0.12, 1.5, h)).mul(mix(0.1, 0.36, chance(h.mul(71))));
      told.x.assign(select(t.greaterThan(0.93).or(t.lessThan(0.06)), float(1), abs(fract(s.add(0.5)).sub(0.5)).sub(max(gap, 0)).add(select(gap.lessThan(0), float(1), float(0)))));
      const spine = float(1).sub(smoothstep(0.045, 0.085, x));
      told.z.assign(spine);
      told.y.assign(float(1).add(sin(s.mul(37.7)).mul(0.13).mul(near)).mul(mix(0.88, 1.1, smoothstep(0, 0.8, x))).mul(mix(1, 0.8, float(1).sub(smoothstep(0.085, 0.2, x)))));
    }).Else(() => {
      // A monstera's: fingers with deep bays between them, and holes by the rib.
      const s = t.sub(0.1).sub(x.mul(0.3)).mul(7).add(side.mul(0.4)).toVar(), h = chance(floor(s.add(0.5)).add(side.mul(17)).add(own.mul(53))).toVar(), bay = abs(fract(s.add(0.5)).sub(0.5)).toVar();
      const open = smoothstep(0, 0.4, x.sub(mix(0.34, 0.62, h))).mul(0.24), whole = t.lessThan(0.1).or(t.greaterThan(0.94));
      const hole = pow(x.sub(0.23).div(0.085), 2).add(pow(bay.div(0.2), 2)).sub(1).add(select(h.lessThan(0.45), float(9), float(0)));
      told.x.assign(select(whole, float(1), min(bay.sub(open).add(select(open.lessThanEqual(0), float(1), float(0))), hole)));
      told.z.assign(max(float(1).sub(smoothstep(0.02, 0.05, x)), smoothstep(0.455, 0.49, bay).mul(near).mul(0.55)));
      told.y.assign(mix(0.86, 1.1, bay.mul(2)).mul(mix(0.9, 1.08, x)));
    });
  });
  return told;
})() as unknown as Vec3;
