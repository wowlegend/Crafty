// birdShape.ts: the bird one stands before (world/birds.ts, birdLook.ts): a round head on its neck, a full breast, a folded wing laid over the flank with its bars and
// quills, a tail of six feathers, legs that step. A metre from tip to tip, it looks along -z; how it holds itself is worked out on the card.
import * as THREE from 'three';
import {
  Fn, abs, attribute, cameraPosition, cos, dot, float, floor, fract, length, max, min, mix, normalGeometry, normalize, positionGeometry, positionWorld, pow, select, sign, sin, smoothstep, step, varying,
  varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';

// three's TSL types do not follow a chain of swizzles.
type N = any;

/** What a point is part of: `part.z`. The shade is the soft dark on the ground under one that stands. */
const BODY = 0, TAIL = 3, LEG = 4, SHADE = 5;
/** Along the body from the beak's tip: how far along, its middle's height, half its width, how high its back and how deep its breast is from there. */
const RINGS = [
  [-0.3, 0.008, 0.003, 0.003, 0.003], [-0.268, 0.013, 0.011, 0.011, 0.011], [-0.256, 0.015, 0.026, 0.027, 0.023], [-0.225, 0.02, 0.041, 0.042, 0.037], [-0.186, 0.017, 0.042, 0.041, 0.043], [-0.15, 0.01, 0.05, 0.043, 0.056],
  [-0.11, 0.003, 0.066, 0.053, 0.073], [-0.055, -0.003, 0.078, 0.063, 0.082], [0.01, -0.001, 0.077, 0.06, 0.073], [0.075, 0.004, 0.061, 0.049, 0.053], [0.135, 0.01, 0.038, 0.03, 0.03], [0.19, 0.013, 0.018, 0.013, 0.013],
] as const;
/** Out along a wing that is spread: how far out, where its front edge is and where its back one. */
const WING = [[0.1, -0.1, 0.1], [0.24, -0.145, 0.112], [0.4, -0.168, 0.1], [0.56, -0.155, 0.085], [0.74, -0.105, 0.085], [0.9, -0.02, 0.09], [1, 0.05, 0.085]] as const;
const ROUND = 10, CHORD = 4, HIP = 0.024, SOLE = -0.118;

/** `part.x` how far out on a wing a point is, -1 to 1 and 0 on the rest; `part.y` how far back on it, or on the tail; `part.z` what it is. */
export function nearBird(): THREE.InstancedBufferGeometry {
  const at: number[] = [], part: number[] = [], index: number[] = [];
  const put = (x: number, y: number, z: number, a = 0, b = 0, c = BODY) => { at.push(x, y, z); part.push(a, b, c); return at.length / 3 - 1; };
  const middle = put(0, SOLE + 0.002, 0.015, 0, 0, SHADE);
  for (let s = 0; s < 8; s++) { const a = (s / 8) * Math.PI * 2, v = put(Math.sin(a) * 0.075, SOLE + 0.002, 0.015 + Math.cos(a) * 0.125, 0, 1, SHADE); index.push(middle, v, middle + 1 + ((s + 1) % 8)); }
  const first = at.length / 3;
  RINGS.forEach(([z, y, wide, up, down], k) => {
    for (let s = 0; s < ROUND; s++) {
      const a = (s / ROUND) * Math.PI * 2, c = Math.cos(a), o = first + k * ROUND, p = o - ROUND, n = (s + 1) % ROUND;
      put(Math.sin(a) * wide, y + c * (c > 0 ? up : down), z);
      if (k) index.push(p + s, o + s, p + n, p + n, o + s, o + n);
    }
  });
  const skin = at.length / 3;
  // The tail: six feathers from one root, each with a round end.
  const root = put(0, 0.018, 0.15, 0, 0, TAIL);
  let last = 0;
  for (let i = 0; i <= 12; i++) { const a = (i / 12 - 0.5) * 0.52, long = 0.215 - Math.abs(i / 12 - 0.5) * 0.03 - (i % 2 ? 0 : 0.014), v = put(Math.sin(a) * long, 0.014 - Math.abs(i - 6) * 0.001, 0.13 + Math.cos(a) * long, 0, 1, TAIL); if (i) index.push(root, last, v); last = v; }
  for (const side of [-1, 1]) {
    const x = side * HIP, [a, b, c, d, e, f] = [put(x - 0.005, -0.045, 0, 0, 0, LEG), put(x + 0.005, -0.045, 0, 0, 0, LEG), put(x - 0.004, SOLE, 0.004, 0, 0, LEG), put(x + 0.004, SOLE, 0.004, 0, 0, LEG), put(x, -0.045, 0.008, 0, 0, LEG), put(x, SOLE, 0.012, 0, 0, LEG)];
    index.push(a!, c!, b!, b!, c!, d!, b!, d!, e!, e!, d!, f!);
    for (const [dx, dz] of [[-0.02, -0.036], [0, -0.044], [0.02, -0.036], [0, 0.034]] as const) index.push(c!, put(x + dx, SOLE + 0.001, dz + 0.004, 0, 0, LEG), d!);
    let row: number[] = [];
    for (const [out, lead, trail] of WING) {
      const now = Array.from({ length: CHORD + 1 }, (_, j) => put(side * out * 0.5, 0.02, lead + ((trail - lead) * j) / CHORD, side * out, j / CHORD));
      if (row.length) for (let j = 0; j < CHORD; j++) index.push(row[j]!, row[j + 1]!, now[j]!, now[j]!, row[j + 1]!, now[j + 1]!);
      row = now;
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const normal = g.getAttribute('normal');
  // The skin's own normals look out, whichever way its rings were wound; all else is a leaf that lies level.
  for (let i = 0; i < normal.count; i++) {
    if (i < first || i >= skin) normal.setXYZ(i, 0, 1, 0);
    else if (normal.getX(i) * at[i * 3]! + normal.getY(i) * (at[i * 3 + 1]! - RINGS[Math.floor((i - first) / ROUND)]![1]) < 0) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

/** How a bird holds itself: its wings' beat and what their outer half adds, radians; `open` 0 folded, 1 spread; its step, how far it is in one and how much it walks at all. */
interface Held { beat: N; lag: N; open: N; stride: N; walks: N }
const vNormal = varyingProperty('vec3', 'vBirdNormal'), vOpen = varyingProperty('float', 'vBirdOpen');
/** A point of it and the way that point looks, in its own space. */
function held({ beat, lag, open, stride, walks }: Held): { p: N; n: N } {
  const p: N = positionGeometry, part: N = attribute('part', 'vec3'), out: N = abs(part.x), side = sign(part.x), wrist = 0.25, shut = float(1).sub(open);
  const r = out.mul(0.5), inner = min(r, wrist), outer = max(r.sub(wrist), 0), b = beat.add(lag), bends = select(r.greaterThan(wrist), b, beat), arch: N = sin(part.y.mul(3.1416)), up: N = inner.mul(sin(beat)).add(outer.mul(sin(b))), lifts: N = cos(stride);
  const spread = vec3(side.mul(inner.mul(cos(beat)).add(outer.mul(cos(b)))), up.add(0.02).add(arch.mul(out.oneMinus()).mul(0.014)), p.z.add(outer.mul(abs(lag)).mul(0.35)));
  // Folded it lies on the flank as the body is there, from over the shoulder to where its tip crosses the tail.
  const s = out.sub(0.1).div(0.9).toVar(), z = mix(float(-0.118), 0.245, s).add(part.y.mul(s.oneMinus()).mul(0.03)), round = mix(float(0.05), 0.083, smoothstep(-0.16, -0.06, z)).mul(smoothstep(0, 0.25, z).mul(0.78).oneMinus()).add(0.004);
  const bow = smoothstep(0, 0.16, s), turn = mix(mix(mix(float(0.75), 0.24, bow), 0.34, s), mix(mix(float(1.2), 1.72, bow), 1.25, s), part.y), fold = vec3(side.mul(sin(turn)).mul(round), cos(turn).mul(round).mul(0.84).add(s.mul(0.012)), z);
  // On the ground its head is up on its neck and level, goes forward and waits with every step, and its legs are out.
  const neck = smoothstep(-0.1, -0.2, p.z).mul(shut).toVar(), leg = step(LEG - 0.5, part.z), foot: N = (sin(stride) as N).mul(sign(p.x)).mul(walks), low = smoothstep(-0.05, SOLE, p.y);
  const isLeg = leg.mul(step(part.z, LEG + 0.5)), lift: N = max(lifts.mul(sign(p.x)), 0).mul(walks).mul(low).mul(isLeg).mul(0.022);
  const stood = vec3(
    p.x.mul(select(part.z.equal(TAIL), mix(float(0.55), 1.25, open), float(1))),
    p.y.add(neck.mul(0.06)).sub(max(p.z.add(0.2).negate(), 0).mul(neck).mul(0.42)),
    p.z.add(neck.mul((sin(stride.mul(2)) as N).mul(walks).mul(0.016).add(0.045))),
  ).add(vec3(0, lift, foot.mul(low).mul(isLeg).mul(0.034))).mul(mix(float(1), shut, leg));
  const wing = out.greaterThan(0.01);
  return {
    p: select(wing, mix(fold, spread, open), stood),
    n: select(wing, mix(vec3(side.mul(sin(turn)), cos(turn), 0.08), vec3(side.negate().mul(sin(bends)), cos(bends), 0), open), normalGeometry),
  };
}

const TAU = Math.PI * 2;
/** How one of a flock on the ground is, `clock` seconds on: it walks a few steps along a bow of its own, stands and looks about, pecks. All of it is in the moment, so nothing has to be kept. */
export function onFoot(clock: N, seed: N, other: N, third: N, span: N): { off: N; flat: N; facing: N; stride: N; walks: N } {
  const bout = clock.mul(other.mul(0.05).add(0.1)).add(seed.mul(37)).toVar(), f = fract(bout).toVar(), gone = floor(bout).add(smoothstep(0, 0.34, f)), way = select(other.lessThan(0.5), float(-1), float(1));
  const walks = smoothstep(0, 0.06, f).mul(smoothstep(0.35, 0.27, f)).toVar(), radius = third.mul(0.4).add(0.24), round = seed.mul(TAU).add(gone.mul(way).mul(1.15)).toVar();
  const beat = clock.mul(other.mul(0.5).add(0.55)).add(seed.mul(60)), pecks = smoothstep(0.25, 0.7, sin(beat)).mul(smoothstep(-0.3, 0.5, sin(beat.mul(9)))).mul(walks.oneMinus());
  const looks = round.add(sin(clock.mul(0.43).add(seed.mul(40))).mul(0.45).mul(walks.oneMinus())), flat = normalize(vec3(sin(looks).negate(), 0, cos(looks)).mul(way));
  return { off: vec3(cos(round), 0, sin(round)).mul(radius), flat, facing: normalize(flat.add(vec3(0, pecks.mul(-0.95).add(0.24), 0))), stride: gone.mul(1.15).mul(radius).div(span.max(0.1).mul(0.075)).mul(Math.PI), walks };
}

/** Puts a bird on its feet or in the air: `legs` lays what stands level, `body` the rest. */
export function standing(how: Held, body: (p: N) => N, legs: (p: N) => N): N {
  const { p, n } = held(how), level = attribute<'vec3'>('part', 'vec3').z.greaterThan(LEG - 0.5), pose = vec3(p).toVar();
  vNormal.assign(select(level, legs(n), body(n)));
  vOpen.assign(how.open);
  return select(level, legs(pose), body(pose));
}

/** Feathers by the eye: `back` and `tip` its colours, lit by the sun, the sky and the ground, and through a wing held against the sun. */
export const plumage = (back: N, tip: N, u: Record<string, N>): N => {
  const part: N = varying(attribute('part', 'vec3'), 'vBirdPart'), at: N = varying(positionGeometry, 'vBirdAt'), vBack: N = varying(back, 'vBirdBack'), vTip: N = varying(tip, 'vBirdTip');
  return Fn(() => {
    const out = abs(part.x).toVar(), wing = step(0.02, out), what = part.z, body = step(what, 0.5).mul(wing.oneMinus()), v = part.y;
    const straight: N = normalize(vNormal).toVar(), leaf = max(wing, step(TAIL - 0.5, what).mul(step(what, TAIL + 0.5)));
    const n: N = mix(straight, straight.mul(sign(dot(straight, cameraPosition.sub(positionWorld)))), leaf).toVar(); // a wing has two sides
    const pale = vBack.mul(0.6).add(0.28);
    const c: N = mix(vBack, pale, smoothstep(0, -0.045, at.y).mul(body)).toVar();
    // The head and neck lean a little to the wing's own colour, and short feathers lie over breast and back like scales.
    c.assign(mix(c, vTip, smoothstep(-0.12, -0.17, at.z).mul(body).mul(0.2)));
    const scale = (a: N, b: N) => { const row = floor(b), d = length(vec2(fract(a.add(row.mul(0.5))).sub(0.5), fract(b).sub(0.15))); return smoothstep(0.42, 0.62, d); };
    c.mulAssign(scale(at.x.mul(58), at.z.mul(46)).mul(body).mul(smoothstep(-0.17, -0.12, at.z)).mul(0.035).oneMinus());
    // The wing: small feathers over its shoulder, quills behind, two bars across them, and its far end dark. Spread, the quills lie side by side; folded they run along it, one under the other.
    const quills = abs(fract(mix(v.mul(6).add(out.mul(1.6)), out.mul(17).sub(v.mul(1.3)), vOpen)).sub(0.5)), line = smoothstep(0.36, 0.5, quills), over = mix(out.add(v.mul(0.16)), v, vOpen);
    const across = (d: number, w: number) => smoothstep(w, w * 0.6, abs(over.sub(d))), behind = mix(smoothstep(0.36, 0.42, over), smoothstep(0.44, 0.5, over), vOpen);
    const bars = mix(across(0.5, 0.035).add(across(0.66, 0.04)), across(0.6, 0.03).add(across(0.83, 0.035)).mul(smoothstep(0.62, 0.5, out)), vOpen);
    const worn: N = mix(vBack, vTip, max(smoothstep(0.62, 0.86, out), bars.mul(0.85))).mul(mix(scale(out.mul(13), v.mul(6)).mul(0.13), line.mul(0.26), behind).oneMinus()).mul(mix(float(1), 0.8, smoothstep(0.8, 1, v).mul(vOpen.oneMinus())));
    c.assign(mix(c, worn, wing));
    const tail: N = mix(vBack, vTip, smoothstep(0.7, 0.76, v).mul(0.75).add(0.16)).mul(smoothstep(0.36, 0.5, abs(fract(at.x.div(at.z.sub(0.13).max(0.01)).mul(11)).sub(0.5))).mul(0.3).oneMinus());
    c.assign(mix(c, tail, step(TAIL - 0.5, what).mul(step(what, TAIL + 0.5))));
    c.assign(mix(c, vec3(0.36, 0.16, 0.07), smoothstep(-0.262, -0.266, at.z).mul(body)));
    c.assign(mix(c, vec3(0.42, 0.1, 0.06), step(LEG - 0.5, what)));
    const eye = length(vec2(at.z.add(0.227), at.y.sub(0.028))), seen = body.mul(step(0.018, abs(at.x)));
    c.assign(mix(c, vec3(0.42, 0.13, 0.03), smoothstep(0.0095, 0.008, eye).mul(seen)));
    c.assign(mix(c, vec3(0.004), smoothstep(0.0066, 0.0055, eye).mul(seen)));
    const sun = dot(n, u.uTo), front = max(sun.add(0.18).div(1.18), 0), through = max(sun.negate(), 0).mul(0.42).mul(leaf);
    const lit = u.uKey.mul(front.mul(0.9).add(through).add(0.06)).add(mix(u.uGround, u.uSky, n.y.mul(0.5).add(0.5)));
    const glint = smoothstep(0.0035, 0.002, length(vec2(at.z.add(0.2285), at.y.sub(0.031)))).mul(seen);
    // Its shade on the ground, thick under the breast and gone at the rim.
    const shade = step(SHADE - 0.5, what);
    return vec4(mix(c.mul(lit).add(glint.mul(u.uSky).mul(1.5)), vec3(0), shade), mix(float(1), pow(v.oneMinus().max(0), 1.4).mul(0.5), shade));
  })();
};
