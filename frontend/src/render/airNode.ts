import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute, uniform, varying, uv, vec2, vec3, vec4, float, floor, fract, sin, cos, mix, max, abs, length, normalize, cross, smoothstep, fwidth,
  select, step, exp, positionGeometry, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, screenSize, dot,
} from 'three/tsl';
import * as THREE from 'three';
import { WIND_DIR, wind } from './wind.ts';
import { countryNow } from './countryAir.ts';
import { skyWeather, strikeNow } from './skyWeather.ts';
import { groundNode, groundEasedNode, readGround } from './groundMapNode.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { CLOUD_BASE } from './cloudShape.ts';
import { makeSeededRandom } from '../game/seededRandom.ts';
import type { GameState } from '../store/gameState.ts';
import type { SkyFrame } from './mood.ts';
import type { Tier } from './tierGovernor.ts';
import type { Float, PerChannel, Tint, Vec2, Vec3, Vec4 } from '../types/nodes.ts';

// What is in the air, under the WebGPU renderer: rain and its splashes, snow, blown sand, seeds and pollen in the sun,
// falling leaves, embers near the lair, birds far off, and lightning. Every piece is one instanced draw whose motion is
// worked out in the vertex shader from a seed and a clock, so a frame costs the CPU a few uniforms; a piece the weather
// has no use for is not drawn at all.

const TIER: Readonly<Record<Tier, number>> = { low: 0.3, med: 0.6, high: 1 };
/** The place and the hour, as what drifts asks of them: each 0 to 1. */
interface Scene { sunny: number; fair: number; dark: number; meadow: number; leafy: number; shed: number; lair: number }
/** One kind of thing in the air: how many at most, how much of it there should be now, and the least that is ever drawn of it. */
interface Fall { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; count: number; amount: { value: number }; wants(scene: Scene): number; floor: number }
const seeds = (name: string, count: number, n = 4) => {
  const r = makeSeededRandom(name);
  return new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * n }, () => r()), n);
};
export const quads = (name: string, count: number) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', seeds(name, count));
  g.setAttribute('seed2', seeds(`${name}-2`, count));
  g.instanceCount = 0;
  return g;
};
export const mesh = (geometry: THREE.InstancedBufferGeometry, material: MeshBasicNodeMaterial, order = 3) => {
  const m = new THREE.Mesh(geometry, material);
  m.name = 'in-the-air';
  m.frustumCulled = false;
  m.renderOrder = order;
  m.visible = false;
  return m;
};
export const see = (params?: ConstructorParameters<typeof MeshBasicNodeMaterial>[0]) => new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, ...params });
export const project = (world: Vec3) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
/** How wide `n` pixels of the picture are, metres, at `far` metres: a small screen's pixel is a wide one, and a drop of
 *  rain thinner than it is drawn as a row of dots. */
export const pixels = (n: number, far: Float) => far.mul(float(2 * n).div(cameraProjectionMatrix.element(1).y.mul(screenSize.y))) as Float;
/** The floored remainder: WGSL's own keeps the sign of a negative number. */
const wrap = ((v: Vec3, b: Vec3) => v.sub(floor(v.div(b)).mul(b))) as unknown as PerChannel;
/** A seed's place in a box that stands before the camera, carried along by `moved` metres: it leaves one side and enters
 *  the other. `edge` is 1 inside and falls to 0 at the box's sides, where that happens. */
const inBox = (seed: Vec3, box: Vec3, moved: Vec3) => {
  const centre = cameraPosition.add(vec3(u.ahead.x, 0, u.ahead.y).mul(box.x.mul(0.34)));
  const rel = wrap(seed.mul(box).add(moved).sub(centre), box).sub(box.mul(0.5)).toVar();
  const out = max(abs(rel.x), abs(rel.z)).div(box.x.mul(0.5));
  return { at: rel.add(centre).toVar(), edge: float(1).sub(smoothstep(0.72, 1, out)) };
};

const u = {
  time: uniform(0), blown: uniform(new THREE.Vector2()), swept: uniform(new THREE.Vector2()), // how far the wind has carried what drifts in it, and the rain, metres
  air: uniform(new THREE.Color(1, 1, 1)) as unknown as Tint, sun: uniform(new THREE.Vector3(0, 1, 0)), sunlight: uniform(new THREE.Color(1, 1, 1)) as unknown as Tint,
  gust: uniform(0.3), ahead: uniform(new THREE.Vector2(0, -1)),
  shed: uniform(new THREE.Color(1, 1, 1)) as unknown as Tint, // what a great ruin's tree sheds
};
const seed = attribute('seed', 'vec4');
const seed2 = attribute('seed2', 'vec4');
const dirXZ = vec2(...WIND_DIR);

// ---- rain ----
/** Rain comes over the land in sheets, thick and thin, and one sees them come with the wind: how thick it falls at (x, z), about 1. */
const sheets = (xz: Vec2) => {
  const along = dot(xz, dirXZ), across = xz.x.mul(dirXZ.y).sub(xz.y.mul(dirXZ.x));
  const s = sin(along.mul(0.17).sub(u.time.mul(2.3)).add(sin(across.mul(0.09)).mul(1.9))).mul(sin(along.mul(0.053).sub(u.time.mul(0.9)).add(across.mul(0.031)))).mul(0.5).add(0.5);
  return mix(float(0.6), float(1.8), s.mul(s));
};
function rain(count: number): Fall {
  const amount = uniform(0);
  // Three depths: a few long drops close by, most in the middle, a fine grey fall beyond.
  const depth = select(seed.w.lessThan(0.16), float(9), select(seed.w.lessThan(0.6), float(24), float(56)));
  const box = vec3(depth, depth.mul(0.8).add(8), depth);
  const speed = seed2.x.mul(7).add(19);
  const slant = vec2(dirXZ).mul(u.gust.mul(u.gust).mul(13).add(1));
  const fall = vec3(slant.x, speed.negate(), slant.y);
  const { at, edge } = inBox(seed.xyz, box, vec3(u.swept.x, speed.negate().mul(u.time), u.swept.y));
  const along = normalize(fall);
  const away = at.sub(cameraPosition);
  const far = length(away);
  const side = normalize(cross(along, away));
  const wide = max(float(0.0075), max(far.mul(0.0014), pixels(1.5, far))).toVar();
  const long = depth.mul(0.012).add(0.62).mul(seed2.y.mul(0.5).add(0.75));
  const p = at.add(side.mul(positionGeometry.x).mul(wide)).add(along.mul(positionGeometry.y).mul(long));
  // A drop under a roof, or past the ground, is not there.
  const open = step(groundNode(at.xz), at.y);
  const near = smoothstep(0.6, 2.2, far).mul(edge);
  const vA = varying(near.mul(open).mul(float(0.0075).div(wide).mul(0.72).add(0.28)).mul(amount).mul(sheets(at.xz)).mul(smoothstep(2, 9, far).mul(0.4).add(0.6)), 'vRain');
  const m = see();
  m.vertexNode = project(p);
  const x = uv().x.sub(0.5).mul(2);
  const y = uv().y;
  m.colorNode = vec4(mix(u.air, vec3(0.86, 0.93, 1), 0.4).mul(1.12), float(1).sub(x.mul(x)).mul(smoothstep(0, 0.25, y)).mul(float(1).sub(smoothstep(0.7, 1, y))).mul(vA).mul(0.45));
  return { mesh: mesh(quads('rain', count), m), count, amount, wants: () => skyWeather.rain, floor: 0.35 };
}

/** The rain further off, too fine to see a drop of: grey veils that hang from the cloud, lean with the wind and drift by, one behind the other. */
function veils(count: number): Fall {
  const amount = uniform(0);
  const box = vec3(96, 1, 96);
  const { at, edge } = inBox(vec3(seed.x, 0, seed.z), box, vec3(u.swept.x.mul(0.6), 0, u.swept.y.mul(0.6)));
  const away = vec3(at.x.sub(cameraPosition.x), 0, at.z.sub(cameraPosition.z)), far = length(away);
  const side = normalize(vec3(away.z, 0, away.x.negate()));
  const wide = seed2.x.mul(9).add(12), tall = seed2.y.mul(8).add(20);
  const foot = groundEasedNode(at.xz);
  const up = positionGeometry.y.add(0.5);
  const p = vec3(at.x, foot.add(up.mul(tall)), at.z).add(side.mul(positionGeometry.x.mul(wide))).sub(vec3(dirXZ.x, 0, dirXZ.y).mul(up.mul(tall).mul(u.gust.mul(0.42))));
  const vA = varying(smoothstep(9, 24, far).mul(edge).mul(step(-60, foot)).mul(amount).mul(sheets(at.xz)), 'vVeil');
  const vAt = varying(vec3(positionGeometry.x.mul(wide), up.mul(tall), seed.w.mul(90)), 'vVeilAt');
  const m = see();
  m.vertexNode = project(p);
  const q = uv().sub(0.5).mul(2);
  // Combed by the fall: threads of it, that run down.
  const thread = (k: number, v: number) => sin(vAt.x.mul(k).add(vAt.z).add(sin(vAt.y.mul(0.21).add(u.time.mul(v)).add(vAt.x.mul(k * 0.31))).mul(1.7))).mul(0.5).add(0.5);
  const comb = thread(2.3, 5).mul(thread(5.9, 9)).mul(0.9).add(0.35);
  m.colorNode = vec4(u.air.mul(vec3(0.94, 1, 1.06)), float(1).sub(q.x.mul(q.x)).max(0).pow(1.5).mul(smoothstep(-1, -0.7, q.y)).mul(float(1).sub(smoothstep(0.1, 1, q.y))).mul(comb).mul(vA).mul(0.17));
  return { mesh: mesh(quads('veil', count), m, 2), count, amount, wants: () => smooth(0.3, 1, skyWeather.rain), floor: 0.4 };
}

function splashes(count: number): Fall {
  const amount = uniform(0);
  const beat = u.time.mul(seed.w.mul(0.9).add(1.9)).add(seed.z.mul(7));
  const life = fract(beat);
  const turn = floor(beat);
  const hop = fract(sin(vec2(turn.mul(12.9898).add(seed.x.mul(78.2)), turn.mul(39.346).add(seed.y.mul(11.1)))).mul(43758.5453));
  const box = 26;
  const xz = wrap(hop.mul(box).sub(cameraPosition.xz), float(box)).sub(box / 2).add(cameraPosition.xz);
  const y = groundNode(xz);
  // Half lie flat as rings, half stand up as the crown of a drop.
  const crown = step(0.62, seed2.x);
  const size = mix(life.mul(0.34).add(0.03), float(0.1), crown).mul(seed2.y.mul(0.7).add(0.65));
  const away = normalize(vec3(cameraPosition.x.sub(xz.x), 0, cameraPosition.z.sub(xz.y)).add(vec3(1e-4, 0, 0)));
  const flat = vec3(positionGeometry.x, 0, positionGeometry.y).mul(size);
  const stood = vec3(away.z, 0, away.x.negate()).mul(positionGeometry.x).mul(size).add(vec3(0, positionGeometry.y.add(0.5).mul(size), 0));
  const p = vec3(xz.x, y.add(0.035), xz.y).add(mix(flat, stood, crown));
  const vLife = varying(vec3(life, crown, step(-100, y).mul(amount).mul(float(1).sub(smoothstep(8, 13, length(xz.sub(cameraPosition.xz)))))), 'vSplash');
  const m = see();
  m.vertexNode = project(p);
  const q = uv().sub(0.5).mul(2);
  const r = length(q);
  const ring = exp(r.sub(0.82).div(0.11).mul(r.sub(0.82).div(0.11)).negate()).mul(float(1).sub(vLife.x)).mul(0.6);
  // The crown: three beads thrown up and falling back.
  const t = vLife.x.mul(2.2).min(1);
  const bead = (x: number, h: number) => { const d = vec2(q.x.sub(x * 0.8).div(0.09), uv().y.sub(t.mul(float(1).sub(t)).mul(4 * h)).div(0.055)); return exp(dot(d, d).negate()); };
  const drop = bead(-1, 0.6).add(bead(0.1, 0.92)).add(bead(0.9, 0.7)).mul(float(1).sub(step(0.98, t))).mul(0.8);
  m.colorNode = vec4(mix(u.air, vec3(1), 0.5), mix(ring, drop, vLife.y).mul(vLife.z));
  return { mesh: mesh(quads('splash', count), m), count, amount, wants: () => skyWeather.rain, floor: 0.4 };
}

// ---- what drifts ----
interface Drifter {
  box: readonly [x: number, y: number, z: number];
  size: readonly [least: number, more: number];
  drop: number;
  drift: number;
  sway?: readonly [metres: number, speed: number];
  /** Drawn out this many times along the wind. */
  stretch?: number;
  /** Thinner than a pixel, it is fainter for it, and not a bar. */
  fine?: boolean;
  tumble?: number;
  /** Wing beats: radians a second. */
  flap?: number;
  /** 'rest': not there once it is under the ground. */
  ground?: 'rest' | 'any';
  /** Metres over the ground between which it thins away. */
  above?: readonly [from: number, to: number] | null;
  /** Kept this many metres over the ground, wherever the ground goes: for what lives by it. */
  hug?: readonly [from: number, to: number] | null;
  /** Drawn not where it is but as its own image lying in still water, as long as ripples draw out a lamp's. The same name gives it the same places. */
  gleam?: boolean;
  /** Metres from the eye between which it comes to be there: what shines must not sit on the lens. */
  clear?: readonly [from: number, to: number];
  params?: Parameters<typeof see>[0];
  wants: Fall['wants'];
  floor?: number;
  /** `q` runs from -1 to 1 across it, `a` how much of it is there, `s` its two seeds, how far it is toward the sun, and how it faces. */
  paint(q: Vec2, a: Float, s: Vec4): Vec4;
}
/**
 * A cloud of small things. `box` the space round the camera they fill, `size` [least, more] metres, `drop` their fall
 * (up when negative), `drift` how much of the wind they ride, `sway` [metres, speed], `paint` what one looks like.
 */
function drifters(name: string, count: number, { box, size, drop, drift, sway = [0, 1], stretch = 0, fine = false, tumble = 0, flap = 0, paint, ground = 'rest', above = null, hug = null, gleam = false, clear = [0.5, 1.8], params, wants, floor = 0.02 }: Drifter): Fall {
  const amount = uniform(0);
  const b = vec3(...box);
  const wander = vec3(
    sin(u.time.mul(sway[1]).mul(seed2.x.add(0.5)).add(seed.y.mul(40))), sin(u.time.mul(sway[1] * 0.7).add(seed.x.mul(33))).mul(0.5),
    cos(u.time.mul(sway[1]).mul(seed2.y.add(0.5)).add(seed.x.mul(40))),
  ).mul(sway[0]);
  const pace = seed2.z.mul(0.6).add(0.7);
  const moved = vec3(u.blown.x.mul(drift), u.time.mul(-drop), u.blown.y.mul(drift)).mul(pace);
  const { at: base, edge } = inBox(seed.xyz, b, moved);
  const free = base.add(wander).toVar();
  const g = (hug ? groundEasedNode(free.xz) : groundNode(free.xz)).toVar();
  const at = hug ? vec3(free.x, g.add(mix(hug[0], hug[1], seed.y)).add(wander.y.mul(0.4)), free.z).toVar() : free;
  // Its image is on the straight line from the eye to it, where the way down to the water is to the way up from it as their heights are.
  const eyeOver = cameraPosition.y.sub(SEA_LEVEL).max(0.05), image = mix(cameraPosition.xz, at.xz, eyeOver.div(eyeOver.add(at.y.sub(SEA_LEVEL).max(0.05)))).toVar();
  const away = at.sub(cameraPosition);
  const far = length(away);
  let there = smoothstep(clear[0], clear[1], far).mul(edge);
  if (hug) there = there.mul(step(-60, g.sub(cameraPosition.y)));
  else if (ground === 'rest') there = there.mul(step(g, at.y));
  if (gleam) there = there.mul(float(1).sub(smoothstep(0.02, 0.3, groundEasedNode(image).sub(SEA_LEVEL))));
  if (above) there = there.mul(float(1).sub(smoothstep(above[0], above[1], at.y.sub(g)))).mul(step(-100, g));
  const own = seed2.w.mul(size[1]).add(size[0]), s = max(own, far.mul(0.0013), pixels(1.4, far)).toVar();
  if (fine) there = there.mul(own.div(s).mul(0.8).add(0.2));
  const toEye = normalize(away);
  let right = normalize(cross(vec3(0, 1, 0), toEye));
  let up = cross(toEye, right);
  if (stretch) { // a grain drawn out along the wind
    const along = normalize(vec3(dirXZ.x, float(-drop * 0.02), dirXZ.y));
    right = along.mul(fine ? own.mul(stretch).div(s) : stretch);
    up = normalize(cross(along, toEye));
  }
  if (gleam) {
    const line = image.sub(cameraPosition.xz), long = length(line).max(0.5), along = line.div(long);
    right = vec3(along.y.negate(), 0, along.x).mul(0.5);
    up = vec3(along.x, 0, along.y).mul(long.mul(long).mul(0.09).div(eyeOver).clamp(0.4, 6));
  }
  const spin = flap ? sin(u.time.mul(1.3).add(seed.x.mul(60))).mul(0.35).add(seed2.y.sub(0.5)) : u.time.mul(tumble).mul(seed2.x.sub(0.5)).mul(2).add(seed.y.mul(6.28));
  const c = cos(spin);
  const n = sin(spin);
  const flip = tumble ? cos(spin.mul(1.7).add(seed.x.mul(9))).mul(0.8).add(0.25) : flap ? abs(sin(u.time.mul(flap).mul(seed2.x.mul(0.5).add(0.75)).add(seed.x.mul(50)))).mul(0.9).add(0.1) : float(1);
  // A leaf turns over about its own length and thins to a line with a point at either end, and wings fold about the body, which is seen at any slant: never about the screen's height.
  const lie = tumble ? vec2(positionGeometry.x, positionGeometry.y.mul(flip)) : flap ? vec2(positionGeometry.x.mul(flip), positionGeometry.y.mul(seed2.y.mul(0.55).add(0.45))) : positionGeometry.xy;
  const q = tumble || flap ? vec2(lie.x.mul(c).sub(lie.y.mul(n)), lie.x.mul(n).add(lie.y.mul(c))) : lie;
  const m = see(params);
  m.vertexNode = project((gleam ? vec3(image.x, SEA_LEVEL + 0.06, image.y) : flap ? at.sub(vec3(0, flip.mul(0.05), 0)) : at).add(right.mul(q.x).mul(s)).add(up.mul(q.y).mul(s)));
  const vThere = varying(there.mul(amount), `v${name}`);
  const vSeed = varying(vec4(seed2.x, seed2.y, dot(toEye, normalize(u.sun)), flip), `s${name}`);
  m.colorNode = paint(uv().sub(0.5).mul(2), vThere, vSeed);
  return { mesh: mesh(quads(name, count), m), count, amount, wants, floor };
}
const soft = (q: Vec2, k = 1) => { const r = max(float(1).sub(dot(q, q)), 0); return k === 1 ? r : r.pow(k); };

const snow = (count: number) => drifters('snow', count, {
  box: [44, 26, 44], size: [0.022, 0.05], drop: 1.7, drift: 1, sway: [0.35, 1.3], wants: () => skyWeather.snow, floor: 0.2,
  paint: (q, a) => vec4(mix(u.air, vec3(1), 0.65).mul(1.1), soft(q, 1.5).mul(a)),
});
const blizzard = (count: number) => drifters('gale', count, {
  box: [36, 16, 36], size: [0.02, 0.03], drop: 3, drift: 2.2, stretch: 9, wants: () => smooth(0.45, 1, skyWeather.snow),
  paint: (q, a) => vec4(mix(u.air, vec3(1), 0.7), soft(q).mul(a).mul(0.5)),
});
const sand = (count: number) => drifters('sand', count, {
  box: [40, 9, 40], size: [0.007, 0.012], drop: 0.4, drift: 2.4, sway: [0.3, 2], stretch: 60, fine: true, wants: () => skyWeather.dust,
  paint: (q, a) => vec4(u.air.mul(vec3(1.3, 1.12, 0.84)), soft(q).mul(a).mul(0.8)),
});
const dustRolls = (count: number) => drifters('rolls', count, {
  box: [70, 12, 70], size: [6, 9], drop: 0, drift: 1.6, sway: [1.2, 0.4], ground: 'any', wants: () => skyWeather.dust,
  paint: (q, a, s) => vec4(u.air.mul(vec3(1.06, 1, 0.9)).mul(s.x.mul(0.3).add(0.8)), soft(q, 2).mul(a).mul(0.26)),
});
/** Sand that a storm drives along the ground: long low sheets of it, combed by the wind, that stream over the crests one behind the other. */
function driven(count: number): Fall {
  const amount = uniform(0), box = vec3(64, 1, 64);
  const { at, edge } = inBox(vec3(seed.x, 0, seed.z), box, vec3(u.blown.x.mul(2.1), 0, u.blown.y.mul(2.1)).mul(seed2.z.mul(0.5).add(0.8)));
  const long = seed2.x.mul(9).add(9), tall = seed2.y.mul(1.1).add(0.7), up = positionGeometry.y.add(0.5);
  const xz = at.xz.add(dirXZ.mul(positionGeometry.x.mul(long))).toVar(), foot = groundNode(xz);
  // Its head leans on before its foot.
  const p = vec3(xz.x, foot.sub(0.12).add(up.mul(tall)), xz.y).add(vec3(dirXZ.x, 0, dirXZ.y).mul(up.mul(tall).mul(0.8)));
  const off = xz.sub(cameraPosition.xz), far = length(at.xz.sub(cameraPosition.xz)), endOn = abs(dot(normalize(off), dirXZ)); // from its end it is a line, and over a cliff's edge a string
  const vA = varying(smoothstep(1.5, 5, far).mul(smoothstep(0.93, 0.7, endOn)).mul(smoothstep(0.8, 0.4, abs(groundNode(at.xz.add(dirXZ.mul(long.mul(0.5)))).sub(groundNode(at.xz.sub(dirXZ.mul(long.mul(0.5)))))).div(long))).mul(edge).mul(step(-60, foot)).mul(amount), 'vDriven'), vAt = varying(vec3(positionGeometry.x.mul(long), up.mul(tall), seed.w.mul(90)), 'vDrivenAt');
  const m = see();
  m.vertexNode = project(p);
  const q = uv().sub(0.5).mul(2), run = vAt.x.sub(u.time.mul(7));
  // Threads that lie along the wind and wave a little.
  const thread = (k: number, w: number) => sin(vAt.y.mul(k).add(vAt.z).add(sin(run.mul(w).add(vAt.z)).mul(1.5))).mul(0.5).add(0.5);
  const comb = thread(11, 0.5).mul(thread(23, 0.9)).mul(0.9).add(0.25), puff = sin(run.mul(0.7).add(vAt.z)).mul(0.3).add(0.7);
  m.colorNode = vec4(u.air.mul(vec3(1.25, 1.1, 0.86)), float(1).sub(q.x.mul(q.x)).max(0).mul(float(1).sub(uv().y).pow(1.4)).mul(comb).mul(puff).mul(vA).mul(0.6));
  return { mesh: mesh(quads('driven', count), m, 2), count, amount, wants: () => skyWeather.dust, floor: 0.2 };
}
// Motes that show where the sun comes through them: bright toward it, nearly nothing away.
const lit = (s: Vec4) => smoothstep(-0.2, 0.95, s.z).mul(1.5).add(0.25);
const pollen = (count: number) => drifters('pollen', count, {
  box: [26, 10, 26], clear: [1.6, 4], size: [0.012, 0.022], drop: -0.06, drift: 0.25, sway: [0.5, 0.5], above: [2, 9], params: { blending: THREE.AdditiveBlending },
  wants: (s) => s.sunny, paint: (q, a, s) => vec4(u.sunlight.mul(vec3(1.1, 1, 0.66)), soft(q, 2).mul(a).mul(lit(s)).mul(0.6)),
});
const dandelions = (count: number) => drifters('seeds', count, {
  box: [40, 9, 40], size: [0.05, 0.04], drop: 0.05, drift: 0.55, sway: [0.8, 0.45], above: [2, 7], tumble: 0.6, wants: (s) => s.sunny * s.meadow,
  paint: (q, a, s) => {
    const r = length(q);
    const spokes = smoothstep(0.35, 1, abs(cos(q.y.atan(q.x).mul(4.5)))).mul(smoothstep(1, 0.7, r)).mul(smoothstep(0, 0.35, r));
    return vec4(u.sunlight, spokes.mul(0.75).add(smoothstep(0.26, 0.1, r)).mul(a).mul(lit(s).min(1)).mul(0.9));
  },
});
const leaves = (count: number) => drifters('leaves', count, {
  box: [34, 14, 34], clear: [1.4, 3.6], size: [0.07, 0.06], drop: 0.75, drift: 0.7, sway: [0.9, 1.1], tumble: 2.4, wants: (s) => s.leafy,
  paint: (q, a, s) => {
    const shape = smoothstep(0.06, 0, abs(q.y).sub(float(1).sub(q.x.mul(q.x)).mul(0.46)));
    const hue = mix(vec3(0.5, 0.56, 0.12), vec3(0.86, 0.42, 0.1), smoothstep(0.3, 0.8, s.x));
    return vec4(hue.mul(u.air.mul(0.3).add(u.sunlight.mul(0.75))).mul(abs(s.w).mul(0.4).add(0.6)), shape.mul(a));
  },
});
// Petals, or crimson leaves, out of the crown of a great ruin's tree.
const petals = (count: number) => drifters('petals', count, {
  box: [44, 26, 44], clear: [1.4, 3.6], size: [0.075, 0.07], drop: 0.85, drift: 0.8, sway: [1.1, 0.9], tumble: 1.9, wants: (s) => s.shed,
  paint: (q, a, s) => {
    const shape = smoothstep(0.08, 0, abs(q.y).sub(float(1).sub(q.x.mul(q.x)).mul(0.62)));
    return vec4(mix(u.shed, vec3(1), s.x.mul(0.35)).mul(u.air.mul(0.45).add(u.sunlight.mul(0.8))).mul(abs(s.w).mul(0.35).add(0.65)), shape.mul(a));
  },
});
const embers = (count: number) => drifters('embers', count, {
  box: [40, 22, 40], size: [0.05, 0.07], drop: -1.1, drift: 0.5, sway: [0.9, 1.4], params: { blending: THREE.AdditiveBlending }, ground: 'any',
  wants: (s) => s.lair,
  paint: (q, a, s) => vec4(mix(vec3(1.5, 0.22, 0.03), vec3(1.9, 0.62, 0.08), s.x).mul(sin(u.time.mul(s.y.mul(5).add(3)).add(s.x.mul(40))).mul(0.4).add(0.7)), soft(q, 3).mul(a)),
});

// Butterflies: two pairs of wings that open and shut. Each wing is a lobe that grows from the body: how far along it `u` is and how far to its side `v`.
const lobe = (x: Float, y: Float, turn: number, long: number, wide: number, narrow: number) => {
  const u = x.mul(Math.cos(turn)).add(y.mul(Math.sin(turn))).div(long), v = y.mul(Math.cos(turn)).sub(x.mul(Math.sin(turn)));
  const half = u.max(0).pow(narrow).mul(float(1).sub(u.clamp(0, 1).pow(5)).max(0).sqrt()).mul(wide);
  const out = abs(v).div(half.max(0.02)).toVar();
  return { u, v: v.div(half.max(0.02)), there: float(1).sub(out).div(fwidth(out).clamp(0.04, 1.2)).add(0.5).clamp(0, 1).mul(step(0, u)).mul(step(u, 1)) }; // its edge is a pixel wide, however far off it flies
};
const wings = (count: number) => drifters('wings', count, {
  box: [20, 20, 20], clear: [1, 2.4], size: [0.13, 0.08], drop: 0, drift: 0.12, sway: [1.5, 0.8], flap: 13, hug: [0.7, 2.2], wants: (s) => s.sunny * countryNow.wings,
  paint: (q, a, s) => {
    const x = abs(q.x).toVar(), y = q.y, fore = lobe(x, y.add(0.02), 0.62, 1.2, 0.6, 0.62), hind = lobe(x, y.add(0.02), -0.72, 0.84, 0.6, 0.5), body = length(vec2(q.x.div(0.055), y.sub(0.02).div(0.4)));
    const on = fore.there, out = mix(hind.u, fore.u, on), v = mix(hind.v, fore.v, on);
    // White, orange, blue and red ones.
    const orange = step(0.3, s.x), blue = step(0.55, s.x), red = step(0.8, s.x), hue = mix(mix(vec3(0.96, 0.94, 0.8), vec3(1, 0.42, 0.03), orange), mix(vec3(0.05, 0.36, 1), vec3(0.9, 0.12, 0.1), red), blue);
    // Dark along the edge and thinly down the veins, with a row of pale dots in the dark; a white one has only its tips dipped in grey.
    const rim = smoothstep(0.7, 0.9, out.max(abs(v).mul(0.86))), veins = smoothstep(0.2, 0.04, abs(fract(v.mul(1.9).add(0.5)).sub(0.5))).mul(smoothstep(0.25, 0.6, out)).mul(0.5), dots = smoothstep(0.2, 0.08, length(vec2(out.sub(0.87).mul(4), fract(v.mul(2.4)).sub(0.5))));
    // From where a wing is a few pixels its veins and dots are one tone: each drawn for itself, they were a ragged rim of black and white.
    const near = smoothstep(0.24, 0.1, fwidth(q.y));
    const dark = mix(smoothstep(0.72, 1, out).mul(on).mul(0.7), mix(smoothstep(0.5, 1.1, out).mul(0.5), rim.max(veins), near), orange), bright = mix(hue.mul(0.62), hue, smoothstep(0, 0.5, out));
    const tone = mix(mix(bright, vec3(0.035, 0.028, 0.03), dark), vec3(1, 0.96, 0.88), dots.mul(orange).mul(0.85).mul(near));
    return vec4(mix(tone, vec3(0.05, 0.04, 0.03), smoothstep(1, 0.7, body)).mul(u.air.mul(0.5).add(u.sunlight.mul(mix(0.25, 0.9, s.w)))), fore.there.max(hind.there).max(smoothstep(1, 0.75, body)).mul(a));
  },
});
// Lights over a swamp, that go out as one comes near. There by day too, hardly seen.
const wisps = (count: number, gleam: boolean) => drifters('wisps', count, {
  gleam,
  box: [46, 46, 46], size: [1.3, 1.1], drop: 0, drift: 0.05, sway: [1.6, 0.22], hug: [1.6, 3.4], params: { blending: THREE.AdditiveBlending }, wants: (s) => (0.35 + 0.65 * s.dark) * countryNow.wisps,
  paint: (q, a, s) => {
    const r2 = dot(q, q), breath = sin(u.time.mul(s.y.mul(0.7).add(0.5)).add(s.x.mul(40))).mul(0.4).add(0.6);
    const glow = gleam ? exp(r2.mul(-6)).sub(0.0025).max(0) : exp(r2.mul(-7)).mul(0.8).add(exp(r2.mul(-70)).mul(6)).sub(0.0004).max(0);
    return vec4(mix(vec3(0.24, 1, 0.3), vec3(0.16, 0.8, 1), smoothstep(0.55, 0.75, s.x)).mul(glow).mul(breath), a);
  },
});
// Ice too fine to fall, that flashes as it turns in the sun or the moon; none by the eye itself, where one flash would be a white disc on the picture.
const glints = (count: number) => drifters('glints', count, {
  box: [24, 11, 24], clear: [2.5, 9], size: [0.04, 0.03], drop: 0.12, drift: 0.2, sway: [0.4, 0.4], params: { blending: THREE.AdditiveBlending }, wants: (s) => s.fair * countryNow.glint,
  paint: (q, a, s) => vec4(u.sunlight.mul(0.8).add(u.air.mul(0.5)).mul(sin(u.time.mul(s.x.mul(2.5).add(1.4)).add(s.y.mul(90))).max(0).pow(6).mul(40)), soft(q, 2).mul(a).mul(lit(s))),
});
// Sand that runs along the dunes on a fair day: a stir in the air over them, no paler than the land it came from, so in shade it is no row of stripes.
const skims = (count: number) => drifters('skims', count, {
  box: [36, 36, 36], clear: [2.5, 10], size: [0.12, 0.16], drop: 0, drift: 1.7, sway: [0.25, 1.6], stretch: 11, hug: [0.02, 0.45], wants: (s) => s.fair * countryNow.skim,
  paint: (q, a) => vec4(u.air.mul(0.55).add(u.sunlight.mul(vec3(0.6, 0.48, 0.33))), soft(q, 2).mul(a).mul(0.17)),
});

// ---- birds ----
const FLOCKS = 3;
const BIRDS = 11;
function birds() {
  const g = new THREE.InstancedBufferGeometry();
  // Two bent wings and a sliver of body; z is along the flight, x out to the wing tip.
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, 0, 0.3, 0, 0, -0.34, 0.52, 0, 0.1, 0.52, 0, -0.16, 1.1, 0, -0.2,
    -0.52, 0, 0.1, -0.52, 0, -0.16, -1.1, 0, -0.2,
  ]), 3));
  g.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 0, 1, 5, 1, 6, 5, 5, 6, 7]);
  g.setAttribute('seed', seeds('birds', FLOCKS * BIRDS));
  g.instanceCount = FLOCKS * BIRDS;
  const homes = Array.from({ length: FLOCKS }, () => new THREE.Vector4(0, -500, 0, 60));
  const home = Array.from(homes, (h) => uniform(h));
  const which = attribute('flock', 'float');
  g.setAttribute('flock', new THREE.InstancedBufferAttribute(Float32Array.from({ length: FLOCKS * BIRDS }, (_, i) => Math.floor(i / BIRDS)), 1));
  const h = select(which.lessThan(0.5), home[0], select(which.lessThan(1.5), home[1], home[2]));
  const t = u.time;
  const way = select(which.greaterThan(0.5).and(which.lessThan(1.5)), float(-1), float(1));
  const a = t.mul(float(7).div(h.w)).add(seed.x.mul(1.7)).mul(way);
  const r = h.w.mul(seed.y.mul(0.5).add(0.8));
  const at = h.xyz.add(vec3(cos(a).mul(r), sin(t.mul(0.31).add(seed.z.mul(6))).mul(5).add(seed.w.mul(16)), sin(a).mul(r)));
  const ahead = vec3(sin(a).negate(), 0, cos(a)).mul(way);
  const out = vec3(cos(a), 0, sin(a)).mul(way);
  // They flap in bursts and glide between.
  const burst = smoothstep(-0.2, 0.5, sin(t.mul(0.7).add(seed.z.mul(20))));
  const beat = sin(t.mul(seed.x.mul(3).add(9)).add(seed.w.mul(20))).mul(burst).mul(0.55).add(0.16);
  const p = positionGeometry;
  const wing = abs(p.x);
  const local = out.mul(p.x).add(ahead.mul(p.z)).add(vec3(0, wing.mul(beat).sub(smoothstep(0.5, 1.1, wing).mul(0.16)).add(p.x.mul(-0.22)), 0));
  const m = new MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  m.positionNode = at.add(local.mul(1.15));
  const far = length(at.sub(cameraPosition));
  m.colorNode = vec4(mix(vec3(0.035, 0.045, 0.075), u.air, smoothstep(60, 900, far).mul(0.62)), 1);
  const b = mesh(g, m, 0);
  return {
    mesh: b,
    update(eye: THREE.Vector3, wants: number) {
      b.visible = wants > 0.3;
      homes.forEach((o, i) => {
        if (Math.hypot(o.x - eye.x, o.z - eye.z) < 620 && o.y > 0) return;
        const turn = Math.random() * Math.PI * 2;
        const d = 170 + Math.random() * 330;
        o.set(eye.x + Math.cos(turn) * d, Math.max(eye.y, 40) + 38 + i * 16 + Math.random() * 30, eye.z + Math.sin(turn) * d, 34 + Math.random() * 46);
      });
    },
  };
}

// ---- lightning ----
const SEGMENTS = 1600;
/** A bolt as a path that forks: each piece between two points is broken at its middle and pushed aside, again and again. */
function forge(rand: () => number, top: THREE.Vector3, foot: THREE.Vector3) {
  const out: [from: THREE.Vector3, to: THREE.Vector3, width: number][] = [];
  const limb = (a: THREE.Vector3, b: THREE.Vector3, depth: number, width: number, forks: number) => {
    let path = [a, b];
    let push = a.distanceTo(b) * 0.13;
    for (let n = 0; n < depth; n++) {
      const next = [path[0]];
      for (let i = 1; i < path.length; i++) {
        const mid = path[i - 1].clone().lerp(path[i], 0.4 + rand() * 0.2);
        mid.x += (rand() - 0.5) * push * 2; mid.z += (rand() - 0.5) * push * 2; mid.y += (rand() - 0.5) * push * 0.5;
        next.push(mid, path[i]);
      }
      path = next;
      push *= 0.61; // it is as crooked near by as it is from afar: at a half it was a few straight strokes
    }
    for (let i = 1; i < path.length && out.length < SEGMENTS; i++) out.push([path[i - 1], path[i], width * (1 - 0.35 * (i / path.length))]);
    for (let n = 0; n < forks; n++) {
      const i = Math.floor((0.2 + rand() * 0.7) * (path.length - 1)); // low enough to be seen: most of a stroke is over one's head
      const from = path[i];
      const run = b.clone().sub(a).multiplyScalar(0.12 + rand() * 0.26);
      const side = run.length() * 0.85;
      const end = from.clone().add(run).add(new THREE.Vector3((rand() - 0.5) * 2 * side, 0, (rand() - 0.5) * 2 * side));
      limb(from, end, Math.max(3, depth - 1), width * 0.5, forks > 3 ? 3 : forks > 1 ? 1 : 0);
    }
  };
  limb(top, foot, 7, 1, 7);
  return out;
}
function bolt() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const from = new THREE.InstancedBufferAttribute(new Float32Array(SEGMENTS * 4), 4);
  const to = new THREE.InstancedBufferAttribute(new Float32Array(SEGMENTS * 3), 3);
  g.setAttribute('legA', from);
  g.setAttribute('legB', to);
  g.instanceCount = 0;
  const power = uniform(0);
  const a = attribute('legA', 'vec4');
  const b = attribute('legB', 'vec3');
  const at = mix(a.xyz, b, positionGeometry.y);
  const away = at.sub(cameraPosition);
  const side = normalize(cross(b.sub(a.xyz), away));
  const wide = length(away).mul(0.014).mul(a.w.mul(0.7).add(0.3));
  const m = see({ blending: THREE.AdditiveBlending });
  m.vertexNode = project(at.add(side.mul(positionGeometry.x).mul(wide)));
  const x = varying(positionGeometry.x, 'vBoltX');
  const w = varying(a.w, 'vBoltW');
  const core = exp(x.div(0.075).mul(x.div(0.075)).negate()).mul(9);
  const glow = exp(abs(x).mul(-4.6)).sub(0.01).max(0).mul(0.75);
  m.colorNode = vec4(vec3(0.72, 0.8, 1.25).mul(core.add(glow)).mul(power).mul(w.mul(0.8).add(0.2)), 1);
  const line = mesh(g, m, 4);
  let drawn = 0;
  return {
    mesh: line,
    update() {
      const s = strikeNow;
      if (s.id !== drawn && s.bolt) {
        drawn = s.id;
        const foot = new THREE.Vector3(s.x, s.ground, s.z);
        const top = new THREE.Vector3(s.x + (Math.random() - 0.5) * s.dist * 0.3, CLOUD_BASE + 40, s.z + (Math.random() - 0.5) * s.dist * 0.3);
        const pieces = forge(Math.random, top, foot);
        pieces.forEach(([p, q, width], i) => { from.setXYZW(i, p.x, p.y, p.z, width); to.setXYZ(i, q.x, q.y, q.z); });
        from.needsUpdate = true;
        to.needsUpdate = true;
        g.instanceCount = pieces.length;
      }
      power.value = s.bolt ? s.flash : 0;
      line.visible = power.value > 0.02;
    },
  };
}

const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

/** Everything in the air, as one group. `update` once a frame. */
export class AirLife {
  group = new THREE.Group();
  falls = [
    rain(12000), veils(26), splashes(700), snow(9000), blizzard(4200), sand(5200), dustRolls(44), driven(90), pollen(420), dandelions(40), leaves(90), petals(1100), embers(520), wings(44), wisps(22, false), wisps(22, true), glints(900), skims(700),
  ];
  birds = birds();
  bolt = bolt();
  constructor() {
    for (const f of this.falls) this.group.add(f.mesh);
    this.group.add(this.birds.mesh, this.bolt.mesh);
  }

  /** `scene`: { eye, ahead (the camera's level facing, x and z), delta, tier, sky (the sky frame), daylight, groundAt, meadow, leafy, lair (each 0..1), shed (how thick the petals of a great tree fall, and their colour) }. */
  update({ eye, ahead, delta, tier, sky, groundAt, meadow = 1, leafy = 0, shed, lair = 0 }: { eye: THREE.Vector3; ahead?: THREE.Vector2; delta: number; tier: Tier; sky: SkyFrame; groundAt: GameState['getMobGroundLevel']; meadow?: number; leafy?: number; shed?: { much: number; colour: string }; lair?: number }) {
    const w = skyWeather;
    u.time.value = (u.time.value + delta) % 7200;
    const v = (wind.strength * wind.strength * 9 + 0.5) * delta;
    u.blown.value.x += WIND_DIR[0] * v;
    u.blown.value.y += WIND_DIR[1] * v;
    // Summed, as the slant is not the same from frame to frame: its change times all the time played throws every drop sideways.
    const s = (wind.strength * wind.strength * 13 + 1) * delta;
    u.swept.value.x += WIND_DIR[0] * s;
    u.swept.value.y += WIND_DIR[1] * s;
    u.gust.value = wind.strength;
    if (ahead) u.ahead.value.set(ahead.x, ahead.y).normalize();
    u.air.value.copy(sky.skyHorizon);
    u.sun.value.fromArray(sky.sunDir);
    u.sunlight.value.copy(sky.sunColor).multiplyScalar(0.35 + 0.65 * sky.daylight);
    const fair = (1 - Math.min(1, w.storm * 2.2)) * (1 - w.cold) * (1 - w.dry);
    const quiet = 1 - Math.min(1, w.storm * 2.2 + w.dust + w.snow * 2);
    const state = { fair: quiet, dark: 1 - sky.daylight, sunny: smooth(-0.02, 0.12, sky.sunDir[1]) * fair, meadow, leafy: leafy * (1 - 0.7 * w.rain), shed: (shed?.much ?? 0) * (1 - 0.7 * w.rain), lair };
    if (shed && shed.much > 0) u.shed.value.set(shed.colour);
    const share = TIER[tier] ?? TIER.med;
    let any = false;
    for (const f of this.falls) {
      const a = Math.min(1, Math.max(0, f.wants(state)));
      f.amount.value = Math.min(1, a / Math.max(f.floor, 0.05));
      f.mesh.visible = a > 0.01;
      f.mesh.geometry.instanceCount = Math.ceil(f.count * share * Math.min(1, Math.max(a, f.floor)));
      any ||= f.mesh.visible;
    }
    this.birds.update(eye, state.sunny);
    this.bolt.update();
    readGround(groundAt, eye.x, eye.z, w.rain + w.snow > 0.02 ? 30 : any || sky.motes > 0.02 ? 10 : 2);
  }

  dispose() {
    this.group.traverse((o: THREE.Object3D & { geometry?: THREE.BufferGeometry; material?: THREE.Material }) => { o.geometry?.dispose(); o.material?.dispose(); });
  }
}
