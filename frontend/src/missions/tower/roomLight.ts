// roomLight.ts: the sun in the tower's rooms. No shadow map reaches them, so it is asked of the windows themselves: whoever looks from a point toward the
// sun looks through one or does not, and through which of its panes. So the glass lies on floor, books and tortoise in its own colours and leads, and moves
// with nothing. What it falls on gives light back to the room; the polished floor mirrors every window; and the dust in the air shows the way it takes.
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, If, Loop, abs, attribute, atan, cameraPosition, cameraViewMatrix, clamp, diffuseColor, dot, float, floor, fract, int, length, materialEmissive, max, min, mix, mx_noise_float, normalView, normalWorld,
  normalWorldGeometry, normalize, positionView, positionViewDirection, positionWorld, pow, reflect, select, sin, smoothstep, texture, time, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { GALLERY, ROOMS, type RoomName } from './plan.ts';
import { SUN, WINDOWS, falls, placed, sunlit, type Kind, type Window } from './windows.ts';
import { PALE, laidStone } from './laidStone.ts';
import type { V3 } from './shapes.ts';

// three's node types cannot follow a graph this size.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Turns the world into the tower's own frame, whichever way up it stands: scene.tsx writes it. */
export const ownFrame = { value: new THREE.Matrix4() };
/** The nodes, made when the first of them is asked for. */
const nodes = () => {
  const pick: N = select;
const toOwn: N = uniform(new THREE.Matrix4()).onRenderUpdate((_: unknown, self: N) => self.value.copy(ownFrame.value));
const L: N = vec3(...SUN), own: N = toOwn.mul(vec4(positionWorld, 1)).xyz, turned = (v: N): N => toOwn.mul(vec4(v, 0)).xyz;

const HOT: N = vec3(1.4, 0.94, 0.36), AMBER: N = vec3(1.15, 0.4, 0.05), BLUE: N = vec3(0.16, 0.55, 1.25), ROSE: N = vec3(1.05, 0.16, 0.1);
/** The light of the sun on a surface that faces it, through clear glass; what comes back from where it falls; and what a window's own glow is in the floor. */
const DIRECT = 1.9, BACK = 0.52;

const KINDS: readonly Kind[] = ['arch', 'round', 'rose'], ORDER: readonly RoomName[] = ['attic', 'library', 'works', 'hall'];
const table = ORDER.map((room) => { const all = WINDOWS.filter((w) => w.room === room); return [...all.filter(sunlit), ...all.filter((w) => !sunlit(w))]; });
const middle = (w: Window): V3 => { const { at } = placed(w); return [at[0], at[1] + (w.kind === 'arch' ? w.h / 2 : 0), at[2]]; };
const rows = table.flat(), firsts = table.map((_, i) => table.slice(0, i).flat().length);
const four = (a: readonly number[]) => new THREE.Vector4(...a as [number, number, number, number]);
const A: N = uniformArray(rows.map((w) => four([...placed(w).at, w.w / 2])), 'vec4');
const B: N = uniformArray(rows.map((w) => four([placed(w).along[0], placed(w).along[2], w.h, KINDS.indexOf(w.kind)])), 'vec4');
const C: N = uniformArray(rows.map((w) => four([...falls(w.room, middle(w)), sunlit(w) ? w.w * w.h * placed(w).out.reduce((s, o, i) => s + o * SUN[i], 0) : 0])), 'vec4');
/** By room: its first window, the first the sun does not stand before, and the first of the next room. */
const R: N = uniformArray(table.map((t, i) => four([firsts[i], firsts[i] + t.filter(sunlit).length, firsts[i] + t.length, ROOMS[ORDER[i]].a])), 'vec4');
const roomAt = (n: N): N => R.element(int(pick(n.greaterThan(36), 0, pick(n.greaterThan(23), 1, pick(n.greaterThan(11), 2, 3)))));

/** The light that comes along `way` to `p` through window `i`, in its colours; `spread`: how much a metre of its way blurs it. */
const through = Fn(([p, way, i, spread]: N[]): N => {
  const a = A.element(i), b = B.element(i), along = vec3(b.x, 0, b.y), out = vec3(b.y, 0, b.x.negate());
  const face = dot(way, out), t = dot(a.xyz.sub(p), out).div(max(face, 0.001)).toVar();
  const q = p.add(way.mul(t)).sub(a.xyz), u = dot(q, along).toVar(), v = q.y.toVar(), half = a.w, soft = t.mul(spread).add(0.012).toVar();
  const arched = b.w.lessThan(0.5), top = b.z.sub(half);
  const off = pick(arched, pick(v.greaterThan(top), length(vec2(u, v.sub(top))), abs(u)), length(vec2(u, v)));
  const got: N = vec3(0).toVar();
  // Most of what is asked looks past a window, and what a pane shows is worked out only for who looks through it.
  If(face.greaterThan(0.02).and(t.greaterThan(0)).and(off.lessThan(half.add(soft))).and(arched.not().or(v.greaterThan(soft.negate()))), () => {
    const lit = smoothstep(half.add(soft), half.sub(soft), off).mul(pick(arched, smoothstep(soft.negate(), soft, v), 1));
    // Its panes: leads that a longer way blurs away, a string of blue up an arch, rings and petals in a rose.
    const pane = pick(b.w.greaterThan(1.5), 9, half.mul(2).div(pick(half.greaterThan(0.5), 5, 3))), wide = max(soft, 0.018);
    const lead = (x: N, step: N): N => { const d = abs(fract(x.div(step).add(0.5)).sub(0.5)).mul(step); return smoothstep(wide, 0, d).mul(min(float(0.034).div(wide), 1)); };
    const step = pick(arched, max(b.z.div(9), 0.4), pane), r = off.div(half).toVar();
    If(b.w.greaterThan(1.5), () => {
      const petal = sin(atan(v, u).mul(5)), rose = mix(HOT, mix(AMBER.mul(1.25), mix(BLUE.mul(1.2), ROSE.mul(1.3), smoothstep(-0.12, 0.12, petal)), smoothstep(0.57, 0.63, r)), smoothstep(0.21, 0.27, r));
      const ring = max(smoothstep(0.05, 0.02, abs(r.sub(0.24))), smoothstep(0.05, 0.02, abs(r.sub(0.6)))).max(smoothstep(0.16, 0.03, abs(petal)).mul(smoothstep(0.24, 0.3, r)));
      got.assign(rose.mul(ring.mul(0.8).oneMinus()).mul(lit));
    }).Else(() => {
      const leads = max(lead(u.add(half), pane), lead(pick(arched, v, v.add(half)), step)).mul(0.75);
      const honey = mix(AMBER, HOT, clamp(float(1.15).sub(length(vec2(u.div(half), v.sub(b.z.mul(0.5)).div(b.z.mul(0.6))))), 0, 1)).toVar();
      const gem = abs(u).div(pane.mul(0.55)).add(abs(fract(v.div(step.mul(2))).sub(0.5)).mul(2).mul(step).div(pane.mul(0.66)));
      honey.assign(pick(arched, mix(BLUE.mul(1.25), honey, smoothstep(0.85, 1.15, gem)), honey));
      got.assign(honey.mul(leads.oneMinus()).mul(lit));
    });
  });
  return got;
});

/** 1 in the rooms, 0 outside them. */
const within: N = pick(max(max(abs(own.x), abs(own.z).sub(pick(own.y.lessThan(11), 6, 0))), abs(own.x).add(abs(own.z)).mul(Math.SQRT1_2).sub(pick(own.y.lessThan(11), 5, 0))).lessThan(roomAt(own.y).w.add(0.2)).and(own.y.greaterThan(-0.2)).and(own.y.lessThan(43.2)), 1, 0);
/** What of the sun comes to `p`, whose face looks along `n`, straight and by way of the room. */
const sunHere = Fn(([p, n]: N[]): N => {
  const sum: N = vec3(0).toVar(), room = roomAt(p.y).toVar(), inside = max(max(abs(p.x), abs(p.z)), abs(p.x).add(abs(p.z)).mul(Math.SQRT1_2)).lessThan(room.w.add(0.2));
  If(inside, () => {
    // The gallery stands in its way, and the great glass.
    const up = float((GALLERY.n[0] + GALLERY.n[1]) / 2).sub(p.y).div(SUN[1]), under = up.greaterThan(0).and(p.x.add(up.mul(SUN[0])).lessThan(GALLERY.x[1])).and(p.y.greaterThan(23));
    const flat = Math.hypot(SUN[0], SUN[2]), past = abs(p.x.mul(SUN[2]).sub(p.z.mul(SUN[0]))).div(flat), before = p.x.mul(SUN[0]).add(p.z.mul(SUN[2])).lessThan(0);
    const pillar = pick(p.y.greaterThan(36).and(before), smoothstep(0.55, 0.8, past), 1), open = pick(under, 0, 1).mul(pillar).mul(max(dot(n, L), 0)).mul(DIRECT).toVar();
    Loop({ start: int(room.x), end: int(room.y), type: 'int', condition: '<' }, ({ i }: N) => {
      If(open.greaterThan(0.001), () => { sum.addAssign(through(p, L, i, float(0.011)).mul(open)); });
      // Where it falls the stone is a lamp: warm, and brightest on what stands by.
      const c = C.element(i), to = c.xyz.sub(p), d2 = dot(to, to), facing = dot(n, to.div(max(d2.sqrt(), 0.01))).mul(0.5).add(0.5);
      sum.addAssign(vec3(1, 0.66, 0.3).mul(c.w).mul(facing.mul(facing)).div(d2.add(3)).mul(BACK));
    });
  });
  return sum;
});
/** The windows in a polished floor, along the way back from the eye. */
const mirrored = Fn(([p, n, rough]: N[]): N => {
  const sum: N = vec3(0).toVar(), room = roomAt(p.y).toVar(), eye = normalize(p.sub(toOwn.mul(vec4(cameraPosition, 1)).xyz)), way = normalize(reflect(eye, n)).toVar();
  const shine = pow(float(1).sub(max(dot(eye.negate(), n), 0)), 4).mul(0.8).add(0.05).toVar();
  // At one's own feet a floor mirrors next to nothing.
  If(within.greaterThan(0.5).and(shine.greaterThan(0.07)), () => { Loop({ start: int(room.x), end: int(room.z), type: 'int', condition: '<' }, ({ i }: N) => { sum.addAssign(through(p, way, i, rough)); }); });
  return sum.mul(shine.sub(0.07).max(0).mul(1.03));
});

/** Has the rooms' sun fall on a surface; `gloss`: how well it mirrors the windows, 0 not at all. */
function inRoomLight(gloss = 0): N {
  const n = turned(normalWorld).toVar(), sum = diffuseColor.rgb.mul(sunHere(own, n)).toVar();
  return materialEmissive.add(gloss > 0 ? sum.add(mirrored(own, normalize(mix(vec3(0, sign1(n.y), 0), n, 0.35)), float(0.05)).mul(gloss).mul(smoothstep(0.7, 0.9, abs(n.y)))) : sum);
}
const sign1 = (v: N): N => pick(v.greaterThan(0), 1, -1);

/** The rooms' walls: cut stone in courses (laidStone.ts). */
const courses = (map: THREE.Texture, relief: THREE.Texture) => laidStone({ map, relief, at: own, faces: normalize(turned(normalWorldGeometry)), toEye: (n) => cameraViewMatrix.mul(vec4(vec4(n, 0).mul(toOwn).xyz, 0)).xyz, cut: 0.5, chipped: 0.02 });

/** A sky of blue stone, in the tower's own frame: drifts of paler and of violet stone, the pale way across it, two gold rings with their marks, and stars that glint one after another. */
function heaven(): { colour: N; shining: N } {
  const p: N = own.xz, r: N = length(p), a = roomAt(own.y).w, drift: N = mx_noise_float(vec3(p.mul(0.34), own.y)).toVar(), fine: N = mx_noise_float(vec3(p.mul(1.3), own.y.add(9))).toVar();
  const way: N = smoothstep(2.6, 0, abs(p.x.mul(0.62).add(p.y.mul(0.78)).add(drift.mul(2.2)))).mul(fine.mul(0.7).add(0.8));
  const stone = mix(mix(vec3(0.012, 0.035, 0.17), vec3(0.03, 0.15, 0.46), smoothstep(-0.45, 0.5, drift.add(fine.mul(0.4)))), vec3(0.17, 0.07, 0.36), smoothstep(0.05, 0.6, fine.sub(drift.mul(0.6))).mul(0.55)).add(vec3(0.2, 0.27, 0.42).mul(way.mul(way)).mul(0.5));
  const line = (at: N, wide: number): N => smoothstep(wide, wide * 0.55, abs(r.sub(at))), turn: N = atan(p.x, p.y).div(Math.PI * 2), tick = (n: number): N => smoothstep(0.02, 0.011, abs(fract(turn.mul(n)).sub(0.5)).div(n).mul(r).mul(Math.PI * 2));
  const outer = a.mul(0.6), gold: N = max(max(line(outer, 0.022), line(outer.add(0.2), 0.014)), max(line(a.mul(0.33), 0.018), tick(72).mul(smoothstep(0.1, 0.09, abs(r.sub(outer.add(0.1)))))));
  const cell = (size: number, big: number): N => {
    const at: N = p.div(size), id: N = floor(at), h = (k: number): N => fract(sin(dot(id, vec2(127.1, 311.7)).add(k)).mul(43758.5453));
    const o: N = fract(at).sub(0.5).sub(vec2(h(1), h(2)).sub(0.5).mul(0.7)).mul(size), s: N = pow(h(3), 5).mul(big).add(0.007), d: N = min(length(o), abs(o.x).mul(abs(o.y)).mul(14).sqrt().add(length(o).mul(0.3)));
    return smoothstep(s, s.mul(0.35), d).mul(sin(time.mul(h(4).add(0.5)).add(h(5).mul(6.28))).mul(0.4).add(0.6));
  };
  return { colour: mix(stone, vec3(0.95, 0.62, 0.2), gold), shining: vec3(1.5, 1.06, 0.5).mul(cell(0.5, 0.05).add(cell(0.23, 0.012).mul(way.mul(0.8).add(0.25)))).add(stone.mul(0.35)).add(vec3(0.5, 0.3, 0.08).mul(gold).mul(0.4)) };
}

/** A window's glass: the sun flares behind it for whoever looks that way, and on the far side of the room it is only sky. */
function paneMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial(), eye: N = normalize(own.sub(toOwn.mul(vec4(cameraPosition, 1)).xyz)), n: N = turned(normalWorldGeometry);
  const flare: N = pow(max(dot(eye, L), 0), 14), sunny: N = smoothstep(-0.05, 0.5, dot(n, L).negate());
  // Old glass: no pane quite flat, and none quite like the next.
  const swirl = mx_noise_float(own.mul(vec3(3.1, 2.3, 3.1))).mul(0.22).add(mx_noise_float(own.mul(11)).mul(0.12)).add(1);
  const glass: N = attribute<'vec3'>('color', 'vec3'), sky = vec3(0.2, 0.34, 0.62).mul(dot(glass, vec3(0.3, 0.5, 0.4)).mul(0.62).add(0.12));
  m.colorNode = mix(sky, glass, sunny.mul(0.8).add(0.2)).mul(swirl).mul(mix(vec3(0.8), vec3(1.25, 1.12, 1), sunny)).mul(flare.mul(2.6).add(1));
  return m;
}

function shaftMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  const edge: N = pow(abs(dot(normalize(normalView), positionViewDirection)) as N, 2.2), slow: N = vec3(time.mul(0.05), time.mul(-0.03), time.mul(0.04));
  // Clouds of dust, from sines that bend each other: a shaft lies over another, and real noise in each cost more than the room.
  const q: N = own.mul(1.7).add(slow.mul(2)), bent: N = q.add(sin(q.yzx.mul(1.3)).mul(1.2)), dust: N = sin(bent.x).mul(sin(bent.y)).mul(sin(bent.z)).mul(0.5).add(sin(bent.x.mul(2.9).add(bent.y.mul(2.3)).add(bent.z)).mul(0.14)).add(0.8);
  m.colorNode = attribute<'vec3'>('color', 'vec3').mul(edge).mul(dust).mul(smoothstep(0.4, 4, positionView.z.negate())).mul(0.2);
  return m;
}
  /** The game's own light in here: the sun it moves over the land does not come in, and the sky's hardly. */
  const shut = (m: N) => { m.receivedShadowNode = Fn(([shadow]: N[]) => shadow.mul(within.oneMinus())); m.aoNode = mix(float(1), 0.52, within); };
  const bleached = (map: THREE.Texture, tint: THREE.Color): N => mix(texture(map).rgb, vec3(...PALE), 0.5).mul(vec3(tint.r, tint.g, tint.b));
  return { shut, bleached, heaven, inRoomLight, courses, paneMaterial, shaftMaterial };
};
let made: ReturnType<typeof nodes> | null = null;
const room = () => (made ??= nodes());
type Sunned = MeshStandardNodeMaterial & THREE.MeshStandardMaterial;
/** A material the rooms' sun falls on; `gloss`: how well it mirrors the windows. */
export function sunned(params: THREE.MeshStandardMaterialParameters, gloss = 0): Sunned {
  const m = new MeshStandardNodeMaterial(params as ConstructorParameters<typeof MeshStandardNodeMaterial>[0]);
  m.emissiveNode = room().inRoomLight(gloss);
  room().shut(m);
  return m as Sunned;
}
/** The rooms' walls: pale stone cut and laid in courses. */
export function coursed(map: THREE.Texture, relief: THREE.Texture): Sunned {
  const m = sunned({ vertexColors: true }), { colour, normal, rough } = room().courses(map, relief);
  m.colorNode = colour; m.normalNode = normal; m.roughnessNode = rough;
  m.userData.pictures = [map, relief];
  return m;
}
/** The painted skies: polished blue stone with stars and rings let into it in gold. Turned over it is a floor. */
export function heavenly(): Sunned {
  const m = sunned({ roughness: 0.3 }), { colour, shining } = room().heaven();
  m.colorNode = colour; m.emissiveNode = room().inRoomLight(0.8).add(shining);
  return m;
}
/** Has the bands of a stone's photograph paled, as the walls' are. */
export const bleach = (m: THREE.MeshStandardMaterial) => { (m as Sunned).colorNode = room().bleached(m.map!, m.color); };
export const paneMaterial = () => room().paneMaterial();
export const shaftMaterial = () => room().shaftMaterial();
