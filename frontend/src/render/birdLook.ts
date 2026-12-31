// birdLook.ts: birds (world/birds.ts): one small body with two wings that beat, drawn many times in one draw. Where each one is, and how it holds itself,
// is worked out on the card from the moment its flock was scared, so a flock costs the page nothing while it sits and nothing while it flies.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, cos, cross, dFdx, dFdy, dot, exp, float, floor, fract, max, min, mix, normalize, positionGeometry, positionWorld, select, sign, sin, smoothstep,
  step, uniform, varying, vec3, vec4,
} from 'three/tsl';
import { lightDust, type DustUniforms } from './dustMaterial.ts';
import { FLIES } from '../world/birds.ts';

// three's TSL types do not follow a chain of swizzles.
type N = any;

/**
 * One bird, a metre from tip to tip, that looks along -z. `part.x` is how far out on a wing a point is, -1 to 1 and 0 on the body; `part.y` how far back on
 * it; `part.z` what it is: 0 back, 1 belly, 2 beak, 3 tail, 4 leg.
 */
export function birdGeometry(sides = 6): THREE.InstancedBufferGeometry {
  const at: number[] = [], part: number[] = [], index: number[] = [];
  const put = (x: number, y: number, z: number, a = 0, b = 0, c = 0) => { at.push(x, y, z); part.push(a, b, c); return at.length / 3 - 1; };
  // The body: rings along it, from the beak's tip to the root of the tail. One of few sides is for the sky, and stouter, or its wings are too thin to be drawn.
  const RINGS = sides > 4 ? [[-0.305, 0.002, 0.012], [-0.262, 0.016, 0.014], [-0.225, 0.04, 0.018], [-0.165, 0.042, 0.008], [-0.06, 0.068, -0.004], [0.06, 0.056, 0], [0.175, 0.022, 0.012]] : [[-0.29, 0.01, 0.01], [-0.05, 0.1, 0], [0.2, 0.03, 0.012]];
  RINGS.forEach(([z, r, y], k) => {
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2, up = Math.cos(a);
      put(Math.sin(a) * r!, y! + up * r!, z!, 0, 0, sides > 4 && k < 2 ? 2 : up < -0.2 ? 1 : 0);
      if (k > 0) { const n = (s + 1) % sides, o = k * sides, p = o - sides; index.push(p + s, o + s, p + n, p + n, o + s, o + n); }
    }
  });
  const root = [put(-0.02, 0.014, 0.15, 0, 0, 3), put(0.02, 0.014, 0.15, 0, 0, 3)], fan = [put(-0.075, 0.012, 0.325, 0, 1, 3), put(0, 0.016, 0.35, 0, 1, 3), put(0.075, 0.012, 0.325, 0, 1, 3)];
  index.push(root[0]!, fan[0]!, fan[1]!, root[0]!, fan[1]!, root[1]!, root[1]!, fan[1]!, fan[2]!);
  if (sides > 4) for (const x of [-0.026, 0.026]) { const a = put(x - 0.006, -0.03, 0, 0, 0, 4), b = put(x + 0.006, -0.03, 0, 0, 0, 4), c = put(x - 0.005, -0.135, -0.01, 0, 0, 4), d = put(x + 0.005, -0.135, -0.01, 0, 0, 4); index.push(a, c, b, b, c, d); }
  // The wings: out from the shoulder, broad to the wrist and drawn back to the tip.
  const ROWS = sides > 4 ? [[0.07, -0.1, 0.1], [0.3, -0.155, 0.105], [0.5, -0.165, 0.085], [0.76, -0.095, 0.085], [1, 0.045, 0.085]] : [[0.07, -0.15, 0.15], [0.5, -0.22, 0.14], [1, 0.05, 0.12]];
  for (const side of [-1, 1]) {
    let last: number[] | null = null;
    for (const [out, lead, trail] of ROWS) {
      const row = [put(side * out! * 0.5, 0.02, lead!, side * out!, 0), put(side * out! * 0.5, 0.02, trail!, side * out!, 1)];
      if (last) index.push(last[0]!, last[1]!, row[0]!, row[0]!, last[1]!, row[1]!);
      last = row;
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 3));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

const TAU = Math.PI * 2;

/** A point of the bird with its wings at an angle: `beat` the inner half's, `lag` what the outer half adds, radians; `open` 0 folded, 1 spread. In the bird's own space. */
const winged = (beat: N, lag: N, open: N): N => {
  const p: N = positionGeometry, part: N = attribute('part', 'vec3'), out: N = abs(part.x), r = out.mul(0.5), side = sign(part.x), wrist = 0.25;
  const inner = min(r, wrist), outer = max(r.sub(wrist), 0), a = beat, b = beat.add(lag);
  const spread = vec3(side.mul(inner.mul(cos(a)).add(outer.mul(cos(b)))), inner.mul(sin(a)).add(outer.mul(sin(b))).add(0.02), p.z.add(outer.mul(abs(lag)).mul(0.35)));
  const folded = vec3(side.mul(float(0.066).sub(out.mul(0.05))), float(0.042).sub(part.y.mul(0.05)).sub(out.mul(0.012)), p.z.mul(0.3).add(out.mul(0.25)).sub(0.045));
  // On the ground the head is up on its neck and the legs are out.
  const head = smoothstep(-0.12, -0.21, p.z).mul(float(1).sub(open)), leg = step(3.5, part.z);
  const stood = vec3(p.x, p.y.add(head.mul(0.085)), p.z.add(head.mul(0.05))).mul(mix(float(1), float(1).sub(open), leg));
  return select(out.greaterThan(0.01), mix(folded, spread, open), stood);
};

/** The bird's own space laid along `ahead` (world, a unit vector), leaned over by `bank`. */
const laid = (p: N, ahead: N, bank: N): N => {
  const right: N = normalize(cross(ahead, vec3(0, 1, 0))), up: N = cross(right, ahead), c = cos(bank), s = sin(bank);
  const r: N = right.mul(c).add(up.mul(s)), u: N = up.mul(c).sub(right.mul(s));
  return r.mul(p.x).add(u.mul(p.y)).sub(ahead.mul(p.z));
};

/** What both kinds of flock share: feathers lit by the sun, the sky and the ground, and the light that comes through a wing held against the sun. */
function feathers(m: MeshBasicNodeMaterial, back: N, tip: N, u: Record<string, N>) {
  const part: N = varying(attribute('part', 'vec3'), 'vBirdPart'), vBack: N = varying(back, 'vBirdBack'), vTip: N = varying(tip, 'vBirdTip');
  m.colorNode = Fn(() => {
    const flat: N = normalize(cross(dFdx(positionWorld), dFdy(positionWorld))).toVar(), n: N = flat.mul(sign(dot(flat, cameraPosition.sub(positionWorld)))).toVar(); // a wing has two sides
    const what = part.z, out = abs(part.x), wing = step(0.02, out);
    const feather: N = mix(vBack, vTip, max(smoothstep(0.5, 0.74, out), wing.mul(smoothstep(0.62, 0.95, part.y)).mul(0.7))).toVar();
    feather.assign(mix(feather, vBack.mul(0.62).add(0.26), step(0.5, what).mul(step(what, 1.5))));
    feather.assign(mix(feather, vec3(0.55, 0.3, 0.12), step(1.5, what).mul(step(what, 2.5))));
    feather.assign(mix(feather, mix(vBack, vTip, 0.55), step(2.5, what).mul(step(what, 3.5))));
    feather.assign(mix(feather, vec3(0.42, 0.13, 0.07), step(3.5, what)));
    const sun = dot(n, u.uTo), front = max(sun, 0), through = max(sun.negate(), 0).mul(0.42).mul(wing);
    const lit = u.uKey.mul(front.mul(0.85).add(through).add(0.12)).add(mix(u.uGround, u.uSky, n.y.mul(0.5).add(0.5)));
    return vec4(feather.mul(lit), 1);
  })();
}

function lights() {
  const uTime = uniform(0), uTo = uniform(new THREE.Vector3(0, 1, 0)), uKey = uniform(new THREE.Vector3(1, 1, 1)), uSky = uniform(new THREE.Vector3(1, 1, 1)), uGround = uniform(new THREE.Vector3(1, 1, 1));
  return { uTime, uTo, uKey, uSky, uGround };
}

export interface Birds { material: MeshBasicNodeMaterial; uniforms: DustUniforms }
const made = (name: string) => { const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true, side: THREE.DoubleSide }); m.name = name; return m; }; // `transparent` has the frame take them as they are now, and not smeared over time

/**
 * The flocks that feed on the ground. A bird is `home`, where it sits and a number of its own, `off`, the moment it takes wing (far ahead while it feeds), which way it
 * goes and how high, and `look` and `tip`, its colours, with its span in `look.w` and its flock's turn in `tip.w`.
 */
export function flockMaterial(): Birds {
  const m = made('birds'), u = lights();
  const home: N = attribute('home', 'vec4'), off: N = attribute('off', 'vec4'), look: N = attribute('look', 'vec4'), tip: N = attribute('tip', 'vec4');
  const seed = home.w, other = fract(seed.mul(57.31)), third = fract(seed.mul(131.7));
  m.positionNode = Fn(() => {
    const t: N = max(u.uTime.sub(off.x), 0).toVar(), up = step(0.0001, t), way: N = normalize(vec3(off.y, 0, off.z)), side: N = vec3(way.z.negate(), 0, way.x);
    // Off it goes: a leap, then a climb that levels out, and the whole flock turns one way as it draws off.
    const path = (at: N): N => {
      const gone = float(1).sub(exp(at.mul(-2.6))), run = at.sub(gone.div(2.6)).mul(other.mul(2.2).add(6.4)).add(gone.mul(0.7));
      const sway = sin(at.mul(third.mul(1.1).add(1.7)).add(seed.mul(40))).mul(min(at, 2.5)).mul(0.34);
      return way.mul(run).add(side.mul(run.mul(run).mul(tip.w).mul(0.0052).add(sway).add(third.sub(0.5).mul(run).mul(0.34))))
        .add(vec3(0, off.w.mul(float(1).sub(exp(at.mul(-0.42)))).add(gone.mul(1.1)).add(sin(at.mul(2.3).add(seed.mul(23))).mul(0.22).mul(min(at, 1))), 0));
    };
    const here: N = path(t).toVar(), next: N = path(t.add(0.07)).toVar(), flown: N = normalize(next.sub(here).add(way.mul(0.0001))).toVar();
    // While it feeds: a look about, a few pecks, a turn now and then.
    const beat = u.uTime.mul(other.mul(0.5).add(0.55)).add(seed.mul(60)), turnAt = floor(beat.mul(0.3)), rest = seed.mul(TAU).add(fract(sin(turnAt.mul(12.9).add(seed.mul(78.2))).mul(43758.5)).mul(2.4));
    const pecks = smoothstep(0.25, 0.7, sin(beat)).mul(smoothstep(-0.3, 0.5, sin(beat.mul(9)))), facing: N = normalize(vec3(sin(rest), float(-0.75).mul(pecks).add(0.26), cos(rest)));
    const quick = exp(t.mul(-0.55)), phase = t.mul(6.2).add(float(1).sub(quick).mul(9)).mul(TAU).add(seed.mul(9)), rests = smoothstep(0.35, 0.75, sin(t.mul(1.15).add(seed.mul(31)))).mul(float(1).sub(quick.mul(1.4).clamp(0, 1)));
    const wing = sin(phase).mul(mix(0.62, 1.12, quick)).mul(float(1).sub(rests)).add(mix(0.12, 0.2, rests)), lag = cos(phase).mul(-0.62).mul(float(1).sub(rests)).sub(rests.mul(0.12));
    const pose: N = winged(wing.mul(up), lag.mul(up), up.mul(smoothstep(0, 0.1, t)));
    const size = look.w.mul(smoothstep(FLIES, FLIES - 2.5, t));
    const lean = tip.w.mul(-0.32).mul(smoothstep(0.4, 2, t)).add(sin(t.mul(2.9).add(seed.mul(17))).mul(0.2));
    const sat: N = laid(pose, facing, float(0)).add(vec3(0, 0.125, 0)), flying: N = laid(pose, flown, lean);
    return home.xyz.add(here.mul(up)).add(mix(sat, flying, up).mul(size));
  })();
  feathers(m, look.xyz, tip.xyz, u);
  return { material: m, uniforms: u };
}

/** How the great flock of dusk lies in the air, metres from its middle to its rim along each axis. */
const LONG = 46, HIGH = 14, DEEP = 27;

/**
 * The great flock of dusk, and before it the few that sail in circles all day. A bird is `home`, its place in the flock's ball and a number of its own; one with
 * `home.w` over 1 is no part of it but sails round `uRound`. `uGather` is 0 when they come in from all sides and 1 when all are there.
 */
export function skyFlockMaterial() {
  const m = made('sky birds'), u = lights(), uMiddle = uniform(new THREE.Vector3(0, 90, 0)), uRound = uniform(new THREE.Vector4(0, 60, 0, 30)), uGather = uniform(0), uTint = uniform(new THREE.Vector3(1, 1, 1)), uTintTip = uniform(new THREE.Vector3(0.1, 0.1, 0.1)), uSail = uniform(1);
  const home: N = attribute('home', 'vec4'), sails = step(1, home.w), seed = fract(home.w), other = fract(seed.mul(57.31));
  m.positionNode = Fn(() => {
    const t: N = u.uTime;
    // The ball turns, faster within than without, is drawn long and flat, and slow waves run through it: that is all it takes for bands and folds to come and go.
    const swarm = (at: N): N => {
      const deep = home.xyz.length(), a = at.mul(float(0.62).sub(deep.mul(0.34))).add(sin(at.mul(0.11)).mul(1.4)), c = cos(a), s = sin(a), out = mix(float(4.5), float(1), uGather);
      const p: N = vec3(home.x.mul(c).sub(home.z.mul(s)).mul(sin(at.mul(0.19)).mul(0.28).add(1)).mul(LONG), home.y.mul(sin(at.mul(0.31).add(1)).mul(0.4).add(1)).mul(HIGH), home.x.mul(s).add(home.z.mul(c)).mul(sin(at.mul(0.15).add(2)).mul(0.3).add(1)).mul(DEEP)).toVar();
      p.addAssign(vec3(sin(p.y.mul(0.07).add(p.z.mul(0.05)).add(at.mul(0.83))).mul(11), sin(p.x.mul(0.055).add(at.mul(0.71))).mul(12).add(sin(p.z.mul(0.09).sub(at.mul(0.9))).mul(5)), sin(p.x.mul(0.048).sub(at.mul(0.57))).mul(13)));
      p.addAssign(vec3(sin(p.z.mul(0.17).add(at.mul(1.3))), sin(p.x.mul(0.15).add(at.mul(1.1)).add(2)).mul(1.4), sin(p.y.mul(0.21).sub(at.mul(1.2)))).mul(2.6));
      return uMiddle.add(p.mul(out)).add(vec3(sin(at.mul(0.093)).mul(34), sin(at.mul(0.127).add(1)).mul(9), cos(at.mul(0.081)).mul(26)));
    };
    const sail = (at: N): N => {
      const wide = uRound.w.mul(other.mul(0.8).add(0.55)), a = at.mul(float(7).div(wide)).add(seed.mul(TAU));
      return vec3(uRound.x.add(cos(a).mul(wide)), uRound.y.add(other.mul(16)).add(sin(at.mul(0.23).add(seed.mul(20))).mul(3)), uRound.z.add(sin(a).mul(wide)));
    };
    const path = (at: N): N => mix(swarm(at), sail(at), sails), here: N = path(t).toVar(), ahead: N = normalize(path(t.add(0.12)).sub(here)).toVar();
    const phase = t.mul(other.mul(1.4).add(5.2)).mul(TAU).add(seed.mul(90)), glides = max(sails.mul(smoothstep(-0.94, -0.7, sin(t.mul(0.31).add(seed.mul(44))))), 0), slow = sails.mul(0.55);
    const beat = sin(phase.mul(float(1).sub(slow))).mul(0.7).mul(float(1).sub(glides)).add(glides.mul(0.13)), lag = cos(phase.mul(float(1).sub(slow))).mul(-0.45).mul(float(1).sub(glides)).sub(glides.mul(0.08));
    const size = mix(max(float(0.7), here.sub(cameraPosition).length().mul(0.0125)).mul(smoothstep(0, 0.25, uGather)), uSail, sails), pose: N = winged(beat, lag, float(1));
    return here.add(laid(pose, ahead, mix(sin(t.mul(0.9).add(seed.mul(8))).mul(0.5), float(0.36), sails)).mul(size));
  })();
  const flock = vec3(0.055, 0.05, 0.06);
  feathers(m, mix(flock, uTint, sails), mix(flock, uTintTip, sails), u);
  return { material: m, uniforms: { ...u, uMiddle, uRound, uGather, uTint, uTintTip, uSail } };
}
export { lightDust as lightBirds };
