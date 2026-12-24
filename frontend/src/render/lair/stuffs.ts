// stuffs.ts — what the lair is made of: black glass with fire in its cracks, and a floor of cooled lava that has split over what still burns.
import type * as THREE from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { Discard, Fn, abs, attribute, clamp, cos, dFdx, dFdy, dot, exp, float, fract, fwidth, max, mix, normalLocal, normalView, normalize, positionGeometry, positionViewDirection, pow, reflectVector, select, sin, smoothstep, texture, time, transformNormalToView, varying, vec2, vec3 } from 'three/tsl';
import { photograph } from '../surface.ts';
import { skyGradientNode } from '../skyDomeNodeMaterial.ts';
import { ANY, FLOOR_M, HOT, RIM, VEIN_FROM, VEIN_H, VEIN_SPAN } from './fields.ts';

/** The fire in a crack, `into` 0 at its lip to 1 in its middle: dark red, then orange, and nearly white where it is hottest. */
const fire = (into: Node<'float'>, heat: Node<'float'>) => mix(vec3(0.55, 0.022, 0.006), vec3(3.6, 0.72, 0.14), into.mul(into)).mul(smoothstep(0, 0.12, into)).add(vec3(1.6, 1.05, 0.42).mul(smoothstep(0.75, 1, into)).mul(heat)).mul(heat);
/** It breathes: slow, and never the whole place at once. */
const breath = (at: Node<'vec2'>) => sin(at.x.mul(1.9).add(sin(at.y.mul(1.3).add(time.mul(0.4))).mul(1.7))).mul(sin(at.y.mul(2.3).sub(at.x.mul(0.8)).sub(time.mul(0.55)))).mul(0.3).add(1);
/** The sky as something smooth throws it back: the hour's own, in streaks as its cloud lies, and the dark ground under it. `rough` 0 to 1 takes it away. */
const mirrored = (rough: Node<'float'>) => {
  const r = reflectVector.toVar(), f = pow(clamp(float(1).sub(dot(normalView, positionViewDirection)), 0, 1), 5).mul(0.9).add(0.055);
  const cloud = texture(photograph('rock.color', true), vec2(r.x, r.y.mul(2.6)).add(r.z.mul(0.7)).mul(0.33)).g.mul(1.8).add(0.35);
  return skyGradientNode(normalize(vec3(r.x, max(r.y, 0.02), r.z))).mul(cloud).mul(smoothstep(-0.3, 0.12, r.y).mul(0.85).add(0.15)).mul(f).mul(pow(clamp(float(1).sub(rough), 0, 1), 1.5));
};

export function glass(veins: THREE.Texture, flakes: THREE.Texture) {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'lair glass';
  const p = varying(positionGeometry, 'vShard'), n = normalize(varying(normalLocal, 'vFace')), way = abs(n);
  const facet = varying(attribute<'vec2'>('facet', 'vec2')), dice = facet.y, v = varying(attribute<'vec4'>('vein', 'vec4'));
  const up = way.y.greaterThan(way.x).and(way.y.greaterThan(way.z)), east = way.x.greaterThanEqual(way.z);
  const uv = select(up, p.xz, select(east, p.zy, p.xy)).add(vec2(dice.mul(7), dice.mul(13))).toVar();
  const chip = texture(flakes, uv.div(vec2(7.5, 12))).toVar(), grain = texture(photograph('rock.normal', false), uv.div(2.3)).xyz.toVar();
  // Ash lies on what faces up, and has blown against the foot of everything.
  const lie = texture(photograph('rock.color', true), uv.div(5.1)).g, ash = clamp(smoothstep(0.35, 0.8, n.y.add(lie.sub(0.25).mul(0.7))).add(smoothstep(0.5, 0, p.y.sub(lie.mul(1.7)).add(chip.w.mul(0.5))).mul(0.55)), 0, 1).toVar();
  const lean = chip.xy.mul(2).sub(1).mul(0.11).add(grain.xy.mul(2).sub(1).mul(mix(float(0.1), 0.8, ash))).toVar();
  const bent = select(up, vec3(lean.x.add(n.x), n.y, lean.y.add(n.z)), select(east, vec3(n.x, lean.y.add(n.y), lean.x.add(n.z)), vec3(lean.x.add(n.x), lean.y.add(n.y), n.z)));
  // The edge of a face has a thin bevel, chipped here and there, and it is what draws a blade of glass.
  // From afar it is narrower than a point, and pays in light for being drawn as wide as one.
  const point = fwidth(facet.x), thin = max(point.mul(1.2), 0.035), bevel = smoothstep(thin.mul(chip.w.mul(1.4).add(0.5)), 0, facet.x).mul(clamp(float(0.022).div(point), 0.12, 1)).toVar();
  const crack = texture(veins, vec2(v.x.mul(0.5).add(0.5), v.y.div(VEIN_H))), one = select(v.w.lessThan(0.5), crack.x, select(v.w.lessThan(1.5), crack.y, select(v.w.lessThan(2.5), crack.z, crack.w)));
  const off = one.mul(VEIN_SPAN).sub(VEIN_FROM).add(grain.x.sub(0.5).mul(0.018)).toVar(), shown = v.z, wane = smoothstep(VEIN_H * 0.8, 0.5, v.y).mul(shown).toVar();
  const heat = breath(vec2(v.x, v.y.sub(time.mul(0.12)))).mul(wane).toVar();
  const into = clamp(off.negate().div(0.055), 0, 1);
  m.colorNode = mix(mix(vec3(0.011, 0.009, 0.014), vec3(0.042, 0.031, 0.047), dice.mul(0.5).add(chip.w.mul(0.5))).add(bevel.mul(vec3(0.11, 0.095, 0.12))), vec3(0.17, 0.145, 0.165).mul(lie.mul(1.6).add(0.5)), ash).mul(mix(float(1), smoothstep(-0.02, 0.09, off).mul(0.8).add(0.2), shown));
  m.normalNode = transformNormalToView(normalize(bent.add(n.mul(0.35))));
  const rough = clamp(mix(mix(float(0.1), 0.45, chip.w.mul(0.5).add(dice.mul(0.5))).add(grain.z.sub(0.5).mul(0.25)), 0.95, ash), 0.1, 1).toVar();
  m.roughnessNode = rough;
  // Glass is a little clear: what burns in it lights it from within, for some way round, and the floor's fire lights its foot.
  const within = exp(max(off, 0).mul(-9)).mul(0.36).add(exp(max(off, 0).mul(-2.6)).mul(0.07));
  m.emissiveNode = fire(into, float(1)).mul(heat).add(vec3(1, 0.11, 0.025).mul(within).mul(heat)).add(vec3(1, 0.16, 0.045).mul(exp(p.y.mul(-0.55)).mul(0.028))).add(mirrored(rough).mul(bevel.mul(1.5).add(1.6)));
  return m;
}

/** The heart over it all: it turns, and what is in it beats. */
export function heartstone() {
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.2, fog: false });
  m.name = 'lair heart';
  const a = time.mul(0.16), c = cos(a), s = sin(a), turned = (v: Node<'vec3'>) => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)));
  const facet = varying(attribute<'vec2'>('facet', 'vec2')), bevel = smoothstep(max(fwidth(facet.x).mul(1.3), 0.12), 0, facet.x), beat = pow(sin(time.mul(1.7)).mul(0.5).add(0.5), 6).mul(0.7).add(0.65);
  m.positionNode = turned(positionGeometry);
  m.normalNode = transformNormalToView(varying(turned(normalLocal)));
  const face = clamp(dot(normalView, positionViewDirection), 0, 1), deep = pow(face, 2.2);
  m.colorNode = vec3(0.09, 0.02, 0.16);
  m.emissiveNode = mix(vec3(0.05, 0.006, 0.16), vec3(1.25, 0.2, 2.1), deep.mul(facet.y.mul(facet.y).mul(0.85).add(0.15))).mul(beat).add(vec3(1.5, 0.75, 2.2).mul(bevel)).add(skyGradientNode(vec3(reflectVector.x, abs(reflectVector.y), reflectVector.z)).mul(0.25));
  return m;
}

/** The floor, seen from above: its pictures' middle is the lair's. */
export function lava(split: THREE.Texture, plates: THREE.Texture) {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'lair floor';
  const p = varying(positionGeometry.xz, 'vFloor'), uv = p.div(FLOOR_M).add(0.5);
  const s = texture(split, uv).toVar(), id = texture(plates, uv).r.mul(255).add(0.5).floor().toVar(), dice = (k: number) => fract(sin(id.mul(k)).mul(43758.5));
  // Each plate is a stone of its own: its photograph lies its own way, and it has tipped a little as it cooled.
  const a = dice(12.9898).mul(Math.PI * 2), c = cos(a).toVar(), sn = sin(a).toVar(), turn = (v: Node<'vec2'>) => vec2(v.x.mul(c).sub(v.y.mul(sn)), v.x.mul(sn).add(v.y.mul(c)));
  const q = p.div(3.1), at = turn(q).add(vec2(dice(78.233), dice(37.719)).mul(9)).toVar(), dx = turn(dFdx(q)).toVar(), dy = turn(dFdy(q)).toVar();
  const photo = texture(photograph('rock.color', true), at).grad(dx, dy).rgb, relief = texture(photograph('rock.normal', false), at).grad(dx, dy).xyz.toVar();
  const broad = texture(photograph('rock.color', true), p.div(17)).g, drift = texture(photograph('rock.color', true), p.div(6.3).add(0.4)).g;
  const hot = s.x.mul(HOT[0] + HOT[1]).sub(HOT[0]).add(relief.x.sub(0.5).mul(0.05)).toVar(), any = s.y.mul(ANY[0] + ANY[1]).sub(ANY[0]).add(relief.y.sub(0.5).mul(0.03)).toVar();
  // Ash fills the lesser cracks and lies in the hollows; the great ones burn it off.
  const ash = clamp(smoothstep(0.1, -0.02, any).mul(0.7).add(smoothstep(0.42, 0.66, broad.add(drift.mul(0.55)).add(dice(5.17).mul(0.14)))), 0, 1).mul(smoothstep(0.05, 0.75, hot)).toVar();
  const lip = smoothstep(0.0, 0.07, any), bevel = smoothstep(0.11, 0.02, any).mul(smoothstep(-0.03, 0.02, any)), fine = texture(photograph('rock.color', true), p.div(0.9)).g;
  const stone = photo.mul(photo.g).mul(6).mul(fine.mul(1.6).add(0.35)).mul(mix(vec3(0.03, 0.026, 0.033), vec3(0.11, 0.092, 0.106), dice(17.3)));
  m.colorNode = mix(stone.mul(lip.mul(0.85).add(0.15)), vec3(0.23, 0.2, 0.225).mul(drift.mul(1.5).add(0.4)), ash.mul(0.8)).mul(smoothstep(-0.1, 0.35, hot).mul(0.75).add(0.25));
  const lean = relief.xy.mul(2).sub(1).mul(mix(float(1.5), 0.5, ash)).toVar(), slope = vec2(lean.x.mul(c).add(lean.y.mul(sn)), lean.y.mul(c).sub(lean.x.mul(sn))).add(vec2(dice(93.1), dice(51.7)).sub(0.5).mul(0.24).mul(lip));
  // A plate's edge rounds down into the crack beside it.
  const e = vec2(dFdx(any), dFdy(any)), px = dFdx(p).toVar(), py = dFdy(p).toVar(), det = px.x.mul(py.y).sub(px.y.mul(py.x)).toVar();
  const down = vec2(e.x.mul(py.y).sub(e.y.mul(px.y)), e.y.mul(px.x).sub(e.x.mul(py.x))).div(select(abs(det).lessThan(1e-9), 1e-9, det)).mul(bevel).mul(-0.6);
  m.normalNode = transformNormalToView(normalize(vec3(slope.x.add(clamp(down.x, -1, 1)), 1, slope.y.add(clamp(down.y, -1, 1)))));
  const rough = clamp(mix(mix(float(1), relief.z.mul(2), 0.6).mul(0.55), 0.97, ash), 0.12, 1).toVar();
  m.roughnessNode = rough;
  // It has a skin, dark where it has cooled, that drifts and tears.
  const crust = texture(photograph('rock.color', true), p.div(1.9).add(vec2(time.mul(0.012), time.mul(0.007)))).g.mul(texture(photograph('rock.color', true), p.div(3.3).sub(time.mul(0.01))).g).mul(4);
  const heat = s.z.mul(breath(p.mul(0.22))).toVar(), into = clamp(hot.negate().div(0.24), 0, 1).mul(smoothstep(0.25, 1.05, crust).mul(0.75).add(0.25));
  m.emissiveNode = fire(into, float(1)).mul(heat).add(vec3(1, 0.12, 0.028).mul(exp(max(hot, 0).mul(-4.2)).mul(0.16).add(exp(max(hot, 0).mul(-1.3)).mul(0.035))).mul(heat)).add(mirrored(max(rough, 0.35)).mul(lip).mul(0.8));
  // Toward the walls it is broken, and what is not there is the land.
  const rim = s.w.mul(RIM[0] + RIM[1]).sub(RIM[0]);
  m.opacityNode = Fn(() => { Discard(rim.lessThan(0)); return float(1); })();
  return m;
}
