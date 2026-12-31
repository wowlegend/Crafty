import { Fn, If, atan, dot, length, vec2, vec3, vec4, float, abs, floor, fract, sin, cos, fwidth, max, min, mix, pow, smoothstep, select, clamp } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';

// Great leaves whose edge, slits and veins are cut in the picture and not in corners: a frond of thirty leaflets is a strip of a few triangles
// (coverModels.ts `leaf`, its `cut`). Such a strip tells every corner its place on the leaf, across from 0 to 1 and along from its foot to its tip,
// and in the third number which leaf it is, less than -2, with the leaf's own dice behind the point.

export const CUTS = Object.freeze({ frond: 2, banana: 3, monstera: 4,
  /** A cactus's skin: across in ribs, a whole number on a crest, and along in metres; its dice are a rib's width in fifths of a metre. Spines and felt are painted on. */
  cactus: 5,
  /** The spines that stand off a crest: a ribbon along it, across from the skin outward, along in metres. */
  spines: 6,
  /** A blade of kelp, its float at its foot, crinkled, with an edge in ruffles. */
  kelp: 7,
  /** A fallen leaf: its stalk at its foot, toothed or in lobes, with a rib and veins, spotted and browned at its rim. */
  fallen: 8,
  /** The sawn end of a log, -1 to 1 each way about its heart: its years, and the cracks it dried in. */
  rings: 9,
  /** A cress: with dice under a half one flower of four round petals, over it a bank of them, a whole number to a flower either way, with dark between. */
  cress: 10 });
export type Cut = keyof typeof CUTS;

/** A surface that winds through space with a channel on either side of it, -1.5 to 1.5: where a skin cuts it, the folds of a coral or of a weed. */
export const weave = (at: Vec3) => { const p = at.add(sin(at.yzx.mul(0.53).add(1.7)).mul(1.3)).add(sin(at.zxy.mul(1.31)).mul(0.6)); return dot(sin(p), cos(p.yzx)) as Float; };

/** Three of them at once for the price of one, which is a tenth of a true noise's: for a slope. */
export const weaves = (at: Vec3) => { const p = at.add(sin(at.yzx.mul(0.53).add(1.7)).mul(1.3)).add(sin(at.zxy.mul(1.31)).mul(0.6)).toVar(); return sin(p).mul(cos(p.yzx)) as unknown as Vec3; };

/** The same channels with the way they rise (xyz) beside how high (w): cushions, dark between them, that stand out as they are lit. */
export const cushions = (at: Vec3) => { const p = at.add(sin(at.yzx.mul(0.53).add(1.7)).mul(1.3)).add(sin(at.zxy.mul(1.31)).mul(0.6)).toVar(), s = sin(p).toVar(), c = cos(p).toVar(); return vec4(c.mul(c.yzx).sub(s.zxy.mul(s)), dot(s, c.yzx)); };

/** Moss by arm's reach: tufts of three sizes, about nought. */
export const tufts = (at: Vec3) => weave(at.mul(43)).mul(0.45).add(weave(at.mul(118)).mul(0.5)).add(weave(at.mul(260)).mul(0.45)) as Float;

const chance = (n: Float) => fract(sin(n.mul(12.9898)).mul(43758.547));

/** x: above nought where there is leaf. y: how light its green is there. z: how much of a pale rib it is, or below nought how brown and dry. All else is leaf, as light as it was. */
export const cutLeaf = (at: Vec3) => Fn(() => {
  const step = max(max(fwidth(at.x), fwidth(at.y)), 1e-4).toVar();
  // A frond's leaflets lie side by side along it alone: one seen from its side is a few points across, and they are still far apart.
  const along = fwidth(at.y.sub(abs(at.x.sub(0.5)).mul(0.17))).toVar();
  const told = vec3(1, 1, 0).toVar();
  If(at.z.lessThan(-1.5), () => {
    const which = floor(at.z.negate()).toVar(), own = fract(at.z.negate()).toVar(), side = select(at.x.lessThan(0.5), float(0), float(1)).toVar();
    const x = abs(at.x.sub(0.5)).mul(2).toVar(), t = at.y.toVar(), near = float(1).sub(smoothstep(0.012, 0.045, step)).toVar();
    If(which.lessThan(2.5), () => {
      // A fern's frond: leaflets swept toward its tip, scalloped, each with a rib of its own.
      const apart = float(1).sub(smoothstep(0.02, 0.062, along)).toVar();
      const s = t.sub(x.mul(0.085)).mul(17).add(side.mul(0.5)).toVar(), foot = clamp(floor(s).add(0.5).sub(side.mul(0.5)).div(17), 0, 1).toVar(), off = abs(fract(s).sub(0.5)).mul(2).toVar();
      const long = pow(max(sin(min(foot.mul(0.84).add(0.17), 1).mul(3.1416)), 0), 0.75).mul(float(1).sub(foot.mul(0.25))).toVar(), out = x.div(max(long, 0.02)).toVar();
      const thick = mix(float(0.96), pow(max(float(1).sub(out), 0), 0.55).mul(float(0.84).add(cos(x.mul(62)).mul(0.2).mul(near))), apart);
      told.x.assign(max(min(thick.sub(off), float(1).sub(out)), float(0.05).sub(x)));
      told.z.assign(max(float(1).sub(smoothstep(0.022, 0.045, x)).mul(0.5).mul(near), float(1).sub(smoothstep(0.05, 0.16, off)).mul(0.3).mul(apart)));
      told.y.assign(mix(float(0.86), float(1.12), off.mul(apart).oneMinus()).mul(mix(0.82, 1.12, x)));
    }).ElseIf(which.lessThan(3.5), () => {
      // A banana's: ribs side by side from its spine to its edge, and the wind has torn it along some of them.
      const s = t.sub(x.mul(0.1)).mul(13).add(side.mul(0.37)).toVar(), seam = floor(s.add(0.5)).toVar(), h = chance(seam.add(side.mul(31)).add(own.mul(97))).toVar();
      const gap = x.sub(mix(0.1, 1.35, h)).mul(mix(0.06, 0.4, chance(h.mul(71))));
      told.x.assign(select(t.greaterThan(0.93).or(t.lessThan(0.06)), float(1), abs(fract(s.add(0.5)).sub(0.5)).sub(max(gap, 0)).add(select(gap.lessThan(0), float(1), float(0)))));
      const spine = float(1).sub(smoothstep(0.045, 0.085, x));
      // And its rim has gone brown, here a finger wide and there not at all.
      const rim = smoothstep(0.05, 0.13, x.sub(0.94).add(sin(s.mul(2.1).add(own.mul(40))).mul(0.055)).add(sin(s.mul(5.3).add(side)).mul(0.035)).add(smoothstep(0.86, 1, t).mul(0.16)));
      told.z.assign(select(spine.greaterThan(rim), spine, rim.negate()));
      told.y.assign(float(1).add(sin(s.mul(37.7)).mul(0.13).mul(near)).mul(mix(0.88, 1.1, smoothstep(0, 0.8, x))).mul(mix(1, 0.8, float(1).sub(smoothstep(0.085, 0.2, x)))));
    }).ElseIf(which.greaterThan(9.5), () => {
      const bank = own.greaterThan(0.5).toVar(), cell = floor(at.xy).toVar(), lot = chance(cell.x.add(cell.y.mul(57))).toVar(), seen = float(1).sub(smoothstep(0.16, 0.5, step)).toVar();
      const by = vec2(lot, chance(lot.mul(91))).sub(0.5).mul(0.7), turn = lot.mul(6.2832), q = select(bank, fract(at.xy).sub(0.5).add(by.mul(0.6)).mul(2.1), at.xy.mul(2).sub(1)).toVar();
      const p = select(bank, vec2(q.x.mul(cos(turn)).sub(q.y.mul(sin(turn))), q.x.mul(sin(turn)).add(q.y.mul(cos(turn)))), q).abs().toVar(), r = length(q), inside = float(0.46).sub(length(vec2(max(p.x, p.y).sub(0.5), min(p.x, p.y)))).toVar();
      const petal = mix(float(0.6), float(1.12), smoothstep(0.05, 0.75, r)).mul(smoothstep(0, 0.1, inside).mul(0.22).add(0.78));
      told.x.assign(select(bank, float(1), inside));
      told.y.assign(select(bank, mix(float(0.7), select(inside.greaterThan(0).and(lot.lessThan(0.86)), petal.mul(lot.mul(0.5).add(0.6)), float(0.3)), seen), petal));
      told.z.assign(smoothstep(0.17, 0.11, r).mul(select(bank, seen.mul(0.6), float(0.9))));
    }).ElseIf(which.greaterThan(8.5), () => {
      const p = at.xy.mul(2).sub(1).toVar(), turn = atan(p.y, p.x).toVar(), r = length(p).mul(sin(turn.mul(3).add(own.mul(20))).mul(0.035).add(sin(turn.mul(7).add(own.mul(50))).mul(0.014)).add(1)).toVar(), seen = float(1).sub(smoothstep(0.25, 0.7, fwidth(r).mul(15)));
      const years = sin(r.mul(94).add(sin(r.mul(11).add(own.mul(30))).mul(2.2))).mul(0.5).add(0.5), arms = turn.mul(5 / 6.2832).add(own.mul(3)).toVar(), crack = abs(fract(arms).sub(0.5)).mul(r).mul(1.25), long = mix(0.35, 0.95, chance(floor(arms).add(own.mul(17))));
      told.y.assign(float(1.06).sub(years.mul(years).mul(0.42).mul(seen)).mul(select(crack.lessThan(float(0.012).add(fwidth(r).mul(0.3))).and(r.lessThan(long)).and(r.greaterThan(0.06)), float(0.4), float(1))));
      told.z.assign(smoothstep(0.88, 0.96, r).mul(-0.75));
    }).ElseIf(which.greaterThan(7.5), () => {
      const u = clamp(t.sub(0.14).div(0.86), 0, 1).toVar(), lobed = smoothstep(0.42, 0.5, own).toVar(), wave = own.mul(43).add(side.mul(0.9));
      const body = pow(max(sin(pow(u, 0.82).mul(3.1416)), 0), 0.8), teeth = abs(sin(u.mul(31).add(wave))).mul(0.09), lobes = pow(abs(sin(u.mul(8.4).add(0.5).add(wave.mul(0.12)))), 0.7).mul(0.55).add(0.5);
      const half = max(body.mul(mix(float(0.7).add(teeth), lobes, lobed)), select(t.lessThan(0.2), float(0.045), float(0))).toVar();
      told.x.assign(half.sub(x));
      const vein = abs(fract(u.sub(x.mul(0.3)).mul(7).add(side.mul(0.4))).sub(0.5)).mul(2);
      told.z.assign(max(float(1).sub(smoothstep(0.02, 0.055, x)).mul(0.75), smoothstep(0.86, 0.97, vein).mul(0.35)).mul(near));
      const blot = sin(x.mul(9).add(wave)).add(sin(u.mul(17).add(wave.mul(1.3)))).add(sin(x.mul(23).sub(u.mul(29)).add(wave.mul(2)))).div(3);
      told.y.assign(mix(1.12, 0.62, smoothstep(0.55, 1, x.div(max(half, 0.01)))).mul(float(1).sub(smoothstep(0.25, 0.7, blot).mul(0.42))));
    }).ElseIf(which.greaterThan(6.5), () => {
      const wave = own.mul(61).add(side.mul(2.3)), ruffle = sin(t.mul(41).add(wave)).mul(0.07).add(sin(t.mul(77).add(wave.mul(1.7))).mul(0.045)).mul(near);
      const body = pow(max(sin(clamp(t.sub(0.09).mul(1.11), 0, 1).mul(3.1416)), 0), 0.62).mul(mix(0.92, 0.6, t.mul(t))), bulb = max(float(1).sub(pow(t.sub(0.055).div(0.05), 2)), 0).sqrt().mul(0.3);
      told.x.assign(max(body.add(ruffle.mul(body)), bulb).sub(x));
      told.y.assign(mix(1.15, 0.92, smoothstep(0.02, 0.2, x)).mul(select(t.lessThan(0.105), float(1.35), float(1))));
      // Puckered between its edge and its middle, with fine creases on that; both lie on the blade and go with it. Too fine to see from afar, and not worked out there.
      If(near.greaterThan(0.02).and(told.x.greaterThan(0)), () => {
        const pucker = weave(vec3(x.mul(5), t.mul(46).sub(x.mul(4)), own.mul(50).add(side.mul(7)))), crease = weave(vec3(x.mul(19), t.mul(118), own.mul(31)));
        told.y.mulAssign(mix(float(1), smoothstep(-1, 1.2, pucker).mul(0.75).add(0.6).mul(crease.mul(0.13).add(1)), smoothstep(0.03, 0.16, x).mul(near)));
      });
      told.z.assign(float(1).sub(smoothstep(0.02, 0.07, x)).mul(0.16).mul(near));
    }).ElseIf(which.greaterThan(5.5), () => {
      const px = fwidth(at.y).toVar(), v = fract(t.div(0.034)).sub(0.5).mul(0.034), out = at.x.mul(0.036), n = floor(t.div(0.034)), lean = chance(n.add(own.mul(91))).sub(0.5).mul(0.5);
      const ray = (slope: number, long: number) => max(abs(v.sub(out.mul(lean.add(slope)))), select(at.x.greaterThan(long), float(1), float(0)));
      // afar each is as wide as a point can show, and fewer of them stand for all
      told.x.assign(select(chance(n.mul(3.7).add(own.mul(53))).greaterThan(float(0.0022).div(px)).or(px.greaterThan(0.012)), float(-1), max(px.mul(0.4), 0.0009).mul(at.x.mul(-0.7).add(1)).sub(min(min(ray(0, 1), ray(0.55, 0.75)), ray(-0.6, 0.8)))));
    }).ElseIf(which.greaterThan(4.5), () => {
      const rib = floor(at.x.add(0.5)).toVar(), wide = own.mul(0.2), pitch = 0.05, v = t.div(pitch).add(chance(rib)).toVar();
      const d = vec2(at.x.sub(rib).mul(wide), fract(v).sub(0.5).mul(pitch)).toVar(), far = length(d).toVar(), px = fwidth(t).toVar(), by = float(1).sub(smoothstep(0.004, 0.012, px)).toVar();
      const turn = fract(atan(d.y, d.x).mul(9 / 6.2832).add(chance(floor(v).add(rib.mul(7))))).sub(0.5).abs(), ray = float(0.0009).add(px.mul(0.18)).sub(turn.mul(6.2832 / 9).mul(far)).greaterThan(0).and(far.lessThan(0.024));
      const felt = float(1).sub(smoothstep(max(px.mul(0.5), 0.0035), max(px, 0.006), far)), crest = float(1).sub(smoothstep(0, 0.014, abs(d.x))).mul(0.3);
      told.z.assign(mix(crest, max(felt.mul(0.9), select(ray, float(0.6), float(0))), by));
      told.y.assign(sin(t.mul(47).add(sin(at.x.mul(9)).mul(2))).mul(0.05).add(1));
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
