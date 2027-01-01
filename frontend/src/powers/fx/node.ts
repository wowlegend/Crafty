// node.ts: the powers' materials (fx/looks.ts says what each draws).
import { MeshBasicNodeMaterial } from 'three/webgpu';
import * as TSL from 'three/tsl';
import * as THREE from 'three';
import { grain, SPAN } from '../../render/grain.ts';
import type { Looks } from './looks.ts';

// The shading language's own types lose track of a vector's size after two sums; the pictures are what is checked here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const {
  Fn, uniform, attribute, varying, uv, vec2, vec3, vec4, float, sin, cos, fract, mix, max, abs, pow, exp, length, normalize, clamp, atan, smoothstep, step, select, cross, dot,
  positionGeometry, positionLocal, positionView, modelViewMatrix, cameraProjectionMatrix, cameraPosition, cameraViewMatrix, texture, If,
} = TSL as Any;

/** Our instance attributes carry every place, so three's own instancing is left out. */
class Placed extends MeshBasicNodeMaterial {
  override setupPosition() { return positionLocal; }
}
const made = (name: string, uTime: { value: number }, vertex: Any, colour: Any) => {
  const m = new Placed({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  if (vertex) m.vertexNode = vertex;
  m.colorNode = colour;
  m.name = `powers ${name}`;
  return Object.assign(m, { uTime });
};

/** Its own level is named, so a branch may ask for it. */
const noise = (p: Any) => texture(grain(), p.div(SPAN)).level(0).r, fbm = (p: Any) => texture(grain(), p.div(SPAN)).level(0).g;
/** A kind that came through a varying is not quite the number it was. */
const is = (kind: Any, k: number) => abs(kind.sub(k)).lessThan(0.5);
const view = (p: Any) => modelViewMatrix.mul(vec4(p, 1));
const away = vec4(0, 0, -99999, 1);

export const looks: Looks = {
  motes() {
    const uTime = uniform(0);
    const pos = attribute('aPos', 'vec4') as Any, vel = attribute('aVel', 'vec4') as Any, tint = attribute('aTint', 'vec4') as Any, how = attribute('aHow', 'vec4') as Any;
    const age = uTime.sub(pos.w), u = age.div(max(vel.w, 0.001));
    const alive = age.greaterThanEqual(0).and(u.lessThan(1));
    const kind = how.w;
    const slow = exp(how.y.mul(age).negate());
    const gone = select(how.y.greaterThan(0.01), float(1).sub(slow).div(max(how.y, 0.01)), age);
    const sway = vec3(sin(age.mul(3.1).add(pos.w.mul(91))), 0, cos(age.mul(2.7).add(pos.w.mul(57)))).mul(select(kind.equal(2), age.mul(0.35), select(kind.equal(3), age.mul(0.2), float(0))));
    const at = pos.xyz.add(vel.xyz.mul(gone)).add(vec3(0, how.x.mul(age).mul(age).mul(-0.5), 0)).add(sway);
    const speed = vel.xyz.mul(slow).add(vec3(0, how.x.mul(age).negate(), 0));
    const mv = view(at);
    const dir = cameraViewMatrix.mul(vec4(speed, 0)).xy;
    const len = length(dir);
    const along = select(len.greaterThan(0.02), dir.div(max(len, 0.02)), vec2(0, 1));
    const grow = select(kind.equal(4), mix(float(0.45), float(1.7), pow(u, 0.5)), select(kind.equal(0), float(1).add(u.mul(0.5)), float(1).sub(u.mul(u))));
    // Right before the eye one would cover the view.
    const wide = tint.w.mul(grow).mul(smoothstep(0.1, 2.6, mv.z.negate()).mul(0.82).add(0.18)), long = wide.mul(float(1).add(how.z.mul(len)));
    const q = (positionGeometry as Any).xy;
    const turned = vec2(along.y, along.x.negate()).mul(q.x.mul(wide)).add(along.mul(q.y.mul(long)));
    const clip = cameraProjectionMatrix.mul(vec4(mv.xyz.add(vec3(turned, 0)), mv.w));
    const vU = varying(u, 'vU'), vKind = varying(kind, 'vKind'), vTint = varying(tint.xyz, 'vTint'), vSeed = varying(fract(pos.w.mul(13.7)), 'vSeed');
    const colour = Fn(() => {
      const p = uv().sub(0.5).mul(2), d = length(p), left = float(1).sub(vU);
      const soft = smoothstep(1, 0, d), out = vec4(0).toVar();
      // Smoke, which hides what is behind it.
      If(is(vKind, 4), () => {
        const cloud = fbm(p.mul(1.5).add(vec2(vSeed.mul(50), vU.mul(1.4))));
        const puff = smoothstep(0.12, 0.62, soft.mul(cloud.add(0.35))).mul(smoothstep(0, 0.12, vU)).mul(left.mul(left).mul(0.5).add(left.mul(0.5)));
        out.assign(vec4(vTint.mul(cloud.mul(0.55).add(0.62)).mul(puff).mul(0.5), puff.mul(0.5)));
      // Glow: a round light.
      }).ElseIf(is(vKind, 0), () => {
        const core = smoothstep(0.45, 0, d);
        out.assign(vec4(mix(vTint, vec3(1), core.mul(0.12)).mul(soft.mul(soft).mul(left.mul(left)).mul(0.775)), 0));
      // Sparks and drops: a hot line; flake: a small star.
      }).Else(() => {
        const core = smoothstep(0.45, 0, d);
        const star = max(float(1).sub(abs(p.x).mul(7)), float(1).sub(abs(p.y).mul(7))).clamp(0, 1).mul(soft).add(core);
        const flick = float(0.7).add(sin(vU.mul(60).add(vSeed.mul(40))).mul(0.3));
        const bright = select(is(vKind, 3), star, soft.mul(soft).mul(0.8).add(core.mul(1.6))).mul(select(is(vKind, 2), flick, float(1))).mul(left.mul(1.4).min(1));
        out.assign(vec4(mix(vTint, vec3(1), core.mul(0.6)).mul(bright).mul(1.9), select(is(vKind, 5), bright.mul(0.4), float(0))));
      });
      return out;
    })();
    return made('motes', uTime as Any, select(alive, clip, away), colour);
  },

  flames() {
    const uTime = uniform(0);
    const at = attribute('aAt', 'vec4') as Any, look = attribute('aLook', 'vec4') as Any, tint = attribute('aTint', 'vec4') as Any;
    const q = (positionGeometry as Any).xy;
    const to = cameraPosition.sub(at.xyz);
    const side = normalize(cross(vec3(0, 1, 0), vec3(to.x, 0.0001, to.z)));
    const world = at.xyz.add(side.mul(q.x.mul(look.x))).add(vec3(0, q.y.add(0.5).mul(look.y), 0)).add(side.mul(look.w.mul(q.y.add(0.5))));
    const clip = cameraProjectionMatrix.mul(view(world));
    // Between the eye and the hero one would be a wall: it thins out as the eye comes to it.
    const vLook = varying(vec3(look.x, look.y, look.z.mul(smoothstep(0.9, 3, length(to)))), 'vLook'), vTint = varying(tint, 'vTint'), vSeed = varying(at.w, 'vSeed');
    const colour = Fn(() => {
      const p = uv(), t = uTime.add(vSeed.mul(37));
      const y = p.y, x = p.x.sub(0.5).mul(2);
      // A great one is not a small one seen near: it has more tongues in it, and they climb slower for its height.
      const k = clamp(vLook.y, 0.5, 2.6).sqrt(), wide = vLook.x.div(vLook.y).mul(k);
      const n = fbm(vec2(x.mul(0.9).mul(wide).add(vSeed.mul(17)), y.mul(1.5).mul(k).sub(t.mul(1.5))));
      const bent = x.add(n.sub(0.5).mul(y.mul(2.1).add(0.12)));
      const n2 = fbm(vec2(bent.mul(2.4).mul(wide).sub(vSeed.mul(9)), y.mul(2.3).mul(k).sub(t.mul(2.5))));
      // A drop, round at its foot, torn into tongues the higher it goes.
      const half = y.div(0.2).clamp(0, 1).sqrt().mul(pow(float(1).sub(y).max(0), 0.7)).mul(0.84);
      const torn = float(1).sub(abs(bent).div(max(half, 0.02))).add(n2.sub(0.56).mul(y.mul(3.4).add(0.9))).sub(y.mul(0.2)).toVar();
      const a = smoothstep(0, 0.42, torn).mul(smoothstep(0, 0.22, y)).mul(smoothstep(1, 0.74, y)).mul(vLook.z);
      const heat = clamp(torn.mul(0.95).mul(float(1.1).sub(y.mul(0.9))).add(n2.sub(0.55).mul(1.1)), 0, 1);
      // Red where it is thin, its own colour through its body, hot only low down in the middle of it.
      const rim = vTint.xyz.mul(vec3(0.8, 0.3, 0.35));
      const body = mix(rim, vTint.xyz.mul(1.3), smoothstep(0.08, 0.42, heat));
      const c = mix(body, mix(vec3(1.65, 0.86, 0.2), vec3(0.8, 1.1, 1.6), vTint.w), smoothstep(0.4, 0.95, heat));
      return vec4(c.mul(a).mul(heat.mul(0.6).add(0.66)), a.mul(0.74));
    })();
    return made('flames', uTime as Any, clip, colour);
  },

  rings() {
    const uTime = uniform(0);
    const at = attribute('aAt', 'vec4') as Any, tint = attribute('aTint', 'vec4') as Any, how = attribute('aHow', 'vec4') as Any;
    const q = (positionGeometry as Any).xy.mul(2);
    // Lies on the slope whose normal leans (how.y, how.z).
    const x = q.x.mul(at.w), z = q.y.mul(at.w);
    const world = at.xyz.add(vec3(x, x.mul(how.y).add(z.mul(how.z)).negate(), z));
    const clip = cameraProjectionMatrix.mul(view(world));
    const vTint = varying(tint, 'vTint'), vHow = varying(how, 'vHow');
    const colour = Fn(() => {
      const p = uv().sub(0.5).mul(2), d = length(p), a = atan(p.y, p.x), u = vTint.w, left = float(1).sub(u).max(0);
      const kind = vHow.w, seed = vHow.x.mul(40);
      const out = float(1).sub(pow(left, 3)).mul(0.96);
      // A front that is torn, thick here and gone there: an even band was a hoop of neon.
      const round = vec2(cos(a), sin(a)).toVar(), jag = noise(round.mul(2.6).add(seed).add(u.mul(1.5))).sub(0.5).toVar(), shred = noise(round.mul(9).add(seed).sub(u.mul(4))).toVar();
      const at1 = select(is(kind, 3), float(1).sub(out).mul(0.96), out).add(jag.mul(0.13)).add(shred.sub(0.5).mul(0.05)).toVar();
      const front = smoothstep(shred.mul(0.085).add(0.012), 0, abs(d.sub(at1))).mul(smoothstep(1, 0.9, d)).mul(smoothstep(0.22, 0.62, shred.add(jag.mul(0.5)).add(left.mul(0.25)))).toVar();
      const trail = smoothstep(0.55, 0, at1.sub(d)).mul(select(d.lessThan(at1), float(1), float(0)));
      const rays = pow(noise(vec2(a.mul(9).add(seed), d.mul(2).sub(u.mul(2)))), 2);
      const scar = pow(float(1).sub(abs(noise(vec2(a.mul(2.6).add(seed), d.mul(5))).sub(0.5).mul(2))), 9);
      const wash = trail.mul(rays.mul(0.75).add(0.12));
      const lines = select(is(kind, 2), scar.mul(trail).mul(2.4), select(is(kind, 4), scar.mul(trail).mul(1.4), float(0)));
      const glow = front.mul(0.95).add(wash.mul(0.7)).add(lines).mul(left).mul(smoothstep(0, 0.06, u).add(0.4).min(1));
      const c = mix(vTint.xyz, vec3(1), pow(front, 3).mul(0.35).add(lines.mul(0.22)).min(0.6));
      return vec4(c.mul(glow).mul(1.5), glow.mul(select(is(kind, 4), float(0.4), float(0.12))).min(0.6));
    })();
    const m = made('rings', uTime as Any, clip, colour);
    m.polygonOffset = true;
    m.polygonOffsetFactor = -4;
    m.polygonOffsetUnits = -4;
    return m;
  },

  beams() {
    const uTime = uniform(0);
    const vUv = varying(attribute('aUv', 'vec2'), 'vBeam') as Any, vTint = varying(attribute('aTint', 'vec4'), 'vTint') as Any;
    const colour = Fn(() => {
      const x = abs(vUv.x), lit = abs(vTint.w), core = smoothstep(0.2, 0.04, x).mul(step(0, vTint.w)), glow = pow(float(1).sub(x).max(0), 2.6);
      const run = noise(vec2(vUv.y.mul(3).sub(uTime.mul(5)), vUv.x.mul(2))).mul(0.5).add(0.75);
      const c = mix(vTint.xyz, vec3(1), core.mul(0.85)).mul(core.mul(2).add(glow.mul(1.05).mul(run))).mul(lit);
      return vec4(c, core.mul(lit).mul(0.5).min(0.6));
    })();
    return made('beams', uTime as Any, cameraProjectionMatrix.mul(view(positionGeometry)), colour);
  },

  star() {
    const uTime = uniform(0);
    const at = attribute('aAt', 'vec4') as Any, how = attribute('aHow', 'vec4') as Any;
    const mv = view(at.xyz);
    const clip = cameraProjectionMatrix.mul(vec4(mv.xyz.add(vec3((positionGeometry as Any).xy.mul(at.w).mul(2), 0)), mv.w));
    const vHow = varying(how, 'vHow') as Any;
    const colour = Fn(() => {
      const p = uv().sub(0.5).mul(2), d = length(p), t = uTime.add(vHow.y.mul(20));
      const a = atan(p.y, p.x);
      // The dark heart, the ring of light bent round it, and what falls in going round, faster the nearer.
      const dark = smoothstep(0.27, 0.23, d);
      const rim = smoothstep(0.09, 0, abs(d.sub(0.285))).mul(1.7);
      const turn = a.add(float(1.1).div(max(d, 0.12))).sub(t.mul(2.6));
      const arms = pow(noise(vec2(cos(turn).mul(2).add(4), sin(turn).mul(2).add(d.mul(3)))), 2.2);
      const fall = smoothstep(1, 0.3, d).mul(arms).mul(1.5).add(pow(smoothstep(1, 0.25, d), 3).mul(0.35));
      const lit = max(rim, fall).mul(float(1).sub(dark)).mul(vHow.x);
      const c = mix(vec3(0.3, 0.05, 0.9), vec3(0.8, 0.45, 1), smoothstep(0.4, 1.6, lit));
      // It darkens what is round it, so it reads against a bright sky.
      return vec4(c.mul(lit).mul(1.25), dark.max(pow(smoothstep(1, 0.3, d), 1.5).mul(0.6)).mul(vHow.x).min(1));
    })();
    return made('star', uTime as Any, clip, colour);
  },

  stream() {
    const uTime = uniform(0) as Any, uTint = uniform(new THREE.Color()) as Any, uCore = uniform(new THREE.Color()) as Any, uHow = uniform(new THREE.Vector2()) as Any;
    const colour = Fn(() => {
      const x = uv().x, y = uv().y, t = uTime, kind = uHow.y;
      // It runs away from the steel in long folds, holes open in it, and its far edge is torn into tongues.
      const n = fbm(vec2(y.mul(3.1).add(x.mul(0.7)), x.mul(1.3).sub(t.mul(2.7)))), n2 = fbm(vec2(y.mul(7.3).sub(x.mul(1.1)).add(9), x.mul(2.6).sub(t.mul(4.9))));
      const ends = smoothstep(0, 0.14, y.add(n2.sub(0.5).mul(0.12))).mul(smoothstep(1, 0.86, y.add(n.sub(0.5).mul(0.2)).add(x.mul(0.1))));
      const torn = float(1.02).sub(x.mul(1.3)).add(n.sub(0.5).mul(1.5)).add(n2.sub(0.5).mul(0.95).mul(x.add(0.25)));
      const way = attribute('aWay', 'vec4') as Any, from = modelViewMatrix.mul(vec4(positionLocal, 1)).xyz;
      const faces = varying(way.w.mul(smoothstep(0.03, 0.32, abs(dot(normalize(cameraViewMatrix.mul(vec4(way.xyz, 0)).xyz), normalize(from))))), 'vFaces') as Any;
      const rim = smoothstep(0, 0.07, x).mul(smoothstep(1, 0.8, x)).mul(ends).mul(uHow.x).mul(faces).mul(smoothstep(0.35, 1.4, positionView.z.negate())); // thin at the lens
      const out = vec4(0).toVar();
      If(is(kind, 0), () => {
        const a = smoothstep(0.05, 0.5, torn).mul(rim), heat = clamp(torn.mul(0.95).sub(x.mul(0.3)).mul(ends), 0, 1);
        // Red where it is thin, its own colour through its body, hot only by the steel: a tongue's own colours (flames above).
        const body = mix(uTint.mul(vec3(0.85, 0.42, 0.5)), uTint.mul(1.25), smoothstep(0.05, 0.4, heat));
        const c = mix(body, vec3(1.5, 0.78, 0.16), smoothstep(0.42, 0.95, heat));
        out.assign(vec4(c.mul(a).mul(heat.mul(0.55).add(0.72)), a.mul(0.78)));
      }).ElseIf(is(kind, 3), () => {
        // A hole in the light, with its own colour only along the edges where it tears.
        const a = smoothstep(0.1, 0.6, torn).mul(rim), edge = a.mul(float(1).sub(smoothstep(0.35, 0.85, torn)));
        out.assign(vec4(uTint.mul(edge.mul(1.5).add(a.mul(0.1))), a.mul(0.72)));
      }).Else(() => {
        // Frost: breath with flakes in it. Storm: thin light with threads that writhe; jumping, they would strobe.
        const cold = smoothstep(0.15, 1.2, torn).mul(0.55).add(pow(noise(vec2(y.mul(21), x.mul(11).sub(t.mul(5)))), 7).mul(float(1).sub(x)).mul(3));
        const thread = (rate: number, slip: number, thin: number) => float(1).sub(abs(y.sub(noise(vec2(x.mul(5).add(slip), t.mul(rate))).mul(1.1).sub(0.05))).mul(thin)).max(0);
        const live = pow(float(1).sub(x).max(0), 2.6).mul(0.4).add(thread(4.3, 0, 16).mul(1.5)).add(thread(5.7, 4, 20)).mul(float(1).sub(x.mul(0.6)));
        const l = select(is(kind, 1), cold, live).mul(rim);
        out.assign(vec4(mix(uTint, uCore, smoothstep(0.5, 1.3, l)).mul(l).mul(1.35), l.mul(0.12).min(0.5)));
      });
      return out;
    })();
    return Object.assign(made('stream', uTime, null, colour), { uTint, uCore, uHow });
  },

  blade() {
    const uTime = uniform(0) as Any, uTint = uniform(new THREE.Color()) as Any, uCore = uniform(new THREE.Color()) as Any, uHow = uniform(new THREE.Vector2()) as Any;
    const colour = Fn(() => {
      const x = uv().x.sub(0.5).mul(2), y = uv().y, a = abs(x), t = uTime, kind = uHow.y;
      // Fire licks up it and off its point; frost lies still along it; storm runs over it in threads; void turns about it.
      const tongue = fbm(vec2(x.mul(1.4), y.mul(3.2).sub(t.mul(2.6)))).mul(0.62).add(fbm(vec2(x.mul(3).add(5), y.mul(7).sub(t.mul(4.3)))).mul(0.45));
      const fire = smoothstep(0, 0.5, tongue.add(0.36).sub(a.mul(1.05)).sub(pow(y.max(0), 3).mul(0.5)));
      const frost = smoothstep(1, 0.1, a.add(noise(vec2(x.mul(6), y.mul(15))).mul(0.5))).mul(0.75).add(pow(noise(vec2(x.mul(9), y.mul(22).add(t.mul(0.3)))), 6).mul(2));
      const thread = float(1).sub(abs(x.sub(noise(vec2(y.mul(7), t.mul(4.3))).sub(0.5).mul(1.5))).mul(7)).max(0);
      const thread2 = float(1).sub(abs(x.sub(noise(vec2(y.mul(11).add(4), t.mul(5.7))).sub(0.5).mul(1.8))).mul(9)).max(0);
      const storm = pow(float(1).sub(a).max(0), 2.4).mul(0.55).add(thread.mul(1.5)).add(thread2);
      const dark = pow(float(1).sub(a).max(0), 1.6).mul(noise(vec2(x.mul(2).add(y.mul(5)), y.mul(4).sub(t.mul(1.7)))).mul(1.1).add(0.25));
      const l = select(is(kind, 0), fire, select(is(kind, 1), frost, select(is(kind, 2), storm, dark))).mul(smoothstep(0, 0.1, y)).mul(smoothstep(1, 0.8, y)).mul(uHow.x);
      return vec4(mix(uTint, uCore, smoothstep(0.55, 1.4, l)).mul(l).mul(1.35), l.mul(select(is(kind, 0), float(0.45), float(0.08))).min(0.7));
    })();
    const m = made('blade', uTime, null, colour);
    return Object.assign(m, { uTint, uCore, uHow });
  },
};
