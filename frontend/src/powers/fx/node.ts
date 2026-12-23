// node.ts: the powers' materials for three's WebGPURenderer (fx/looks.ts says what each draws).
import { MeshBasicNodeMaterial } from 'three/webgpu';
import * as TSL from 'three/tsl';
import * as THREE from 'three';
import type { Looks } from './looks.ts';

// The shading language's own types lose track of a vector's size after two sums; the pictures are what is checked here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const {
  Fn, uniform, attribute, varying, uv, vec2, vec3, vec4, float, sin, cos, fract, floor, mix, min, max, abs, pow, exp, length, dot, normalize, clamp, atan, smoothstep, select, cross,
  positionGeometry, positionLocal, modelViewMatrix, cameraProjectionMatrix, cameraPosition, cameraViewMatrix,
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
  m.name = `powers ${name} (node)`;
  return Object.assign(m, { uTime });
};

const hash = Fn(([p]: Any) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)));
const noise = Fn(([p]: Any) => {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(float(3).sub(f.mul(2)));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), u.x), u.y);
});
const fbm = Fn(([p]: Any) => noise(p).mul(0.55).add(noise(p.mul(2.03).add(7.1)).mul(0.3)).add(noise(p.mul(4.1).add(3.7)).mul(0.15)));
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
    const wide = tint.w.mul(grow), long = wide.mul(float(1).add(how.z.mul(len)));
    const q = (positionGeometry as Any).xy;
    const turned = vec2(along.y, along.x.negate()).mul(q.x.mul(wide)).add(along.mul(q.y.mul(long)));
    const clip = cameraProjectionMatrix.mul(vec4(mv.xyz.add(vec3(turned, 0)), mv.w));
    const vU = varying(u, 'vU'), vKind = varying(kind, 'vKind'), vTint = varying(tint.xyz, 'vTint'), vSeed = varying(fract(pos.w.mul(13.7)), 'vSeed');
    const colour = Fn(() => {
      const p = uv().sub(0.5).mul(2), d = length(p), left = float(1).sub(vU);
      const soft = smoothstep(1, 0, d);
      const core = smoothstep(0.45, 0, d);
      // Sparks and drops: a hot line; glow: a round light; flake: a small star; puff: smoke, which hides what is behind it.
      const light = soft.mul(soft).mul(0.8).add(core.mul(1.6));
      const flick = float(0.7).add(sin(vU.mul(60).add(vSeed.mul(40))).mul(0.3));
      const star = max(float(1).sub(abs(p.x).mul(7)), float(1).sub(abs(p.y).mul(7))).clamp(0, 1).mul(soft).add(core);
      const cloud = fbm(p.mul(1.5).add(vec2(vSeed.mul(50), vU.mul(1.4))));
      const puff = smoothstep(0.12, 0.62, soft.mul(cloud.add(0.35))).mul(smoothstep(0, 0.12, vU)).mul(left.mul(left).mul(0.5).add(left.mul(0.5)));
      const isPuff = vKind.equal(4);
      const bright = select(vKind.equal(3), star, light).mul(select(vKind.equal(2), flick, float(1))).mul(select(vKind.equal(0), left.mul(left), left.mul(1.4).min(1)));
      const hot = mix(vTint, vec3(1), core.mul(0.65)).mul(bright).mul(1.9);
      const shade = vTint.mul(cloud.mul(0.55).add(0.62));
      return vec4(select(isPuff, shade.mul(puff).mul(0.8), hot), select(isPuff, puff.mul(0.8), select(vKind.equal(5), bright.mul(0.4), float(0))));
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
    const vLook = varying(look, 'vLook'), vTint = varying(tint, 'vTint'), vSeed = varying(at.w, 'vSeed');
    const colour = Fn(() => {
      const p = uv(), t = uTime.add(vSeed.mul(37));
      const y = p.y, x = p.x.sub(0.5).mul(2);
      const n = fbm(vec2(x.mul(1.7).add(vSeed.mul(17)), y.mul(1.9).sub(t.mul(1.9))));
      const n2 = fbm(vec2(x.mul(3.6).sub(vSeed.mul(9)), y.mul(3.4).sub(t.mul(3.1))));
      // A tongue: wide at the foot, licking from side to side the higher it goes, torn at its top.
      const bend = n.sub(0.5).mul(y.mul(1.5).add(0.15));
      const wide = pow(float(1).sub(y), 0.75).mul(0.86).mul(smoothstep(0, 0.16, y).mul(0.35).add(0.65));
      const body = float(1).sub(abs(x.add(bend)).div(max(wide, 0.02)));
      const torn = body.add(n2.sub(0.55).mul(0.9)).sub(y.mul(0.55));
      const a = smoothstep(0, 0.34, torn).mul(smoothstep(0, 0.06, y)).mul(smoothstep(1, 0.72, y)).mul(vLook.z);
      const heat = clamp(torn.mul(1.35).sub(y.mul(0.35)), 0, 1);
      const edge = vTint.xyz;
      const warm = mix(edge, mix(edge, vec3(1, 0.9, 0.62), 0.72), smoothstep(0.1, 0.6, heat));
      const c = mix(warm, mix(vec3(1, 0.97, 0.88), vec3(0.75, 0.86, 1), vTint.w), smoothstep(0.55, 1, heat));
      return vec4(c.mul(a).mul(heat.mul(1.5).add(0.95)), a.mul(0.55));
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
      const p = uv().sub(0.5).mul(2), d = length(p), a = atan(p.y, p.x), u = vTint.w, left = float(1).sub(u);
      const kind = vHow.w, seed = vHow.x.mul(40);
      const out = float(1).sub(pow(left, 3)).mul(0.96);
      const jag = noise(vec2(a.mul(3.2).add(seed), u.mul(3))).sub(0.5);
      const at1 = select(kind.equal(3), float(1).sub(out).mul(0.96), out).add(jag.mul(0.06));
      const front = smoothstep(0.16, 0, abs(d.sub(at1))).mul(smoothstep(1, 0.9, d));
      const trail = smoothstep(0.55, 0, at1.sub(d)).mul(select(d.lessThan(at1), float(1), float(0)));
      const rays = pow(noise(vec2(a.mul(9).add(seed), d.mul(2).sub(u.mul(2)))), 2);
      const scar = pow(float(1).sub(abs(noise(vec2(a.mul(2.6).add(seed), d.mul(5))).sub(0.5).mul(2))), 9);
      const wash = trail.mul(rays.mul(0.75).add(0.12));
      const lines = select(kind.equal(2), scar.mul(trail).mul(2.4), select(kind.equal(4), scar.mul(trail).mul(1.4), float(0)));
      const glow = front.mul(1.5).add(wash).add(lines).mul(left).mul(smoothstep(0, 0.06, u).add(0.4).min(1));
      const c = mix(vTint.xyz, vec3(1), front.mul(0.5).add(lines.mul(0.3)).min(0.85));
      return vec4(c.mul(glow).mul(1.6), glow.mul(select(kind.equal(4), float(0.4), float(0.12))).min(0.6));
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
      const x = abs(vUv.x), core = smoothstep(0.26, 0.05, x), glow = pow(float(1).sub(x).max(0), 2.6);
      const run = noise(vec2(vUv.y.mul(3).sub(uTime.mul(26)), vUv.x.mul(2))).mul(0.5).add(0.75);
      const c = mix(vTint.xyz, vec3(1), core).mul(core.mul(2.6).add(glow.mul(0.9).mul(run))).mul(vTint.w);
      return vec4(c, core.mul(vTint.w).mul(0.5).min(0.6));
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
      const c = mix(vec3(0.34, 0.08, 0.95), vec3(0.95, 0.75, 1), smoothstep(0.3, 1.5, lit));
      return vec4(c.mul(lit).mul(1.7), dark.mul(vHow.x).max(lit.mul(0.35)).min(1));
    })();
    return made('star', uTime as Any, clip, colour);
  },
};
