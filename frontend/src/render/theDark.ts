// theDark.ts: the dark that stands round a fire and gives way as the fire is fed. It is a bank of black air some storeys high with the sky over it: within its reach
// the night is as it ever was, past it the land goes under in a few steps, and each step the fire takes throws it further off the land, a ring of its light running
// out before it. All that the air lies on asks here (heightFogNode.ts), the sky too, so nothing stands in it by mistake. What it does to whoever walks into it is the
// game's own business, by `darkAt`.
import { Vector4 } from 'three';
import { Fn, If, abs, cameraPosition, dot, exp, float, length, max, min, sqrt, smoothstep, uniform, vec3 } from 'three/tsl';
import { billowNode } from './cloudFieldNode.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Float, Vec3 } from '../types/nodes.ts';

/** Over how many metres it closes, how high its bank stands over the fire, and how wide the ring of light is that runs before it. */
const THICK_M = 8, BANK_M = 24, RING_M = 3.2;
/** How far its edge can lean into the light from where it is counted, metres: the most that `breath` and `curl` make below. */
const SWAY_M = 9;
/** Metres a second it gives way, and comes back at the least. */
const GIVES = 26, COMES = 2;

export const theDark = {
  /** Where the fire is, how far the dark is held off now and will be; Infinity for none. */
  x: 0, y: 0, z: 0, reach: Infinity, to: Infinity,
  /** Whether whoever looks has a star by them, and so sees further in it. */
  star: false,
  /** The ring of light that runs before it: how far out, and how bright. */
  ring: 0, glow: 0,
  /** It stands `reach` metres round the fire at (x, y, z). At once where there was none. */
  stands(at: { x: number; y: number; z: number }, reach: number) {
    if (this.to === Infinity || this.x !== at.x || this.z !== at.z) { this.reach = reach; this.glow = 0; }
    else if (reach > this.to) { this.ring = 2; this.glow = 1; }
    this.x = at.x; this.y = at.y; this.z = at.z; this.to = reach;
  },
  goes() { this.to = this.reach = Infinity; this.glow = 0; },
  step(dt: number) {
    if (this.to === Infinity) return;
    // The light runs ahead and the dark goes from before it.
    if (this.glow > 0) { this.ring += GIVES * 1.35 * Math.max(1, this.ring / 90) * dt; if (this.ring > this.to) this.glow = Math.max(0, this.glow - dt * 0.9); }
    const by = this.to - this.reach, most = (by > 0 ? GIVES * Math.max(1, this.reach / 90) : Math.max(COMES, -by)) * dt; // over far land it goes as fast to the eye
    if (by < 0 || this.glow === 0 || this.ring > this.reach) this.reach += Math.max(-most, Math.min(most, by));
  },
};
/** How deep in the dark a place is, 0 in the light to 1. */
export function darkAt(x: number, z: number): number {
  if (theDark.to === Infinity) return 0;
  const t = Math.min(1, Math.max(0, (Math.hypot(x - theDark.x, z - theDark.z) - theDark.reach) / 10));
  return t * t * (3 - 2 * t);
}

const place = uniform(new Vector4()).onRenderUpdate((_, u) => { u.value.set(theDark.x, theDark.y + BANK_M, theDark.z, theDark.to === Infinity ? 0 : theDark.reach); });
const wave = uniform(new Vector4()).onRenderUpdate((_, u) => { u.value.set(theDark.ring, theDark.glow, performance.now() / 1000 % 3600, theDark.star ? 2.6 : 1); });
/** The black of it, linear, and what the fire lends its near face. */
const BLACK = vec3(0.0015, 0.002, 0.005), LIT = vec3(0.05, 0.031, 0.034);

/** What an eye at `eye` sees of `rgb`, `far` metres off along `dir`, with the dark between: nothing changes while there is none. */
const drawn = Fn(([rgb, eye, dir, far]: [Vec3, Vec3, Vec3, Float]) => {
  const seen = rgb.toVar();
  If(place.w.greaterThan(0), () => {
    const flat = length(dir.xz).max(1e-4).toVar(), way = dir.xz.div(flat).toVar(), from = eye.xz.sub(place.xz).toVar(), long = far.mul(flat).toVar();
    // Between two places well inside the light there is none of it, and half of all that a village shows is that near: only the ring of light is asked for there.
    const cc = dot(from, from).toVar(), at = length(from.add(way.mul(long))).toVar(), gone = float(0).toVar();
    If(max(at, sqrt(cc)).greaterThan(place.w.sub(SWAY_M)), () => {
      // Where the line of sight comes into the light and leaves it. Its edge is no line: it swells and draws back like breath, by the place where one looks through it.
      const b = dot(from, way).toVar(), edge = place.w.toVar();
      const lean = sqrt(max(edge.mul(edge).sub(cc).add(b.mul(b)), 0)), out0 = min(lean.sub(b).max(0), long).toVar(), p = eye.xz.add(way.mul(out0)).toVar(), t = wave.z, rises = dir.y.div(flat).toVar(), y = eye.y.add(rises.mul(min(out0, 400))).toVar();
      // It is made as smoke is: great slow heads of it, and smaller ones that climb over them.
      const heads = billowNode(vec3(p.x, y.mul(1.2).sub(t.mul(0.9)), p.y).div(58).add(vec3(0.13, t.mul(0.004), 0.7))).x.toVar(), fine = billowNode(vec3(p.x, y.sub(t.mul(1.7)), p.y).div(19).add(heads.mul(0.12))).toVar();
      const breath = heads.sub(0.62).mul(3.2).clamp(-1, 1.4).toVar(), curl = fine.x.sub(0.62).mul(2.6).add(fine.y.sub(0.6).mul(0.7)).clamp(-1.2, 1.4).toVar(); // held in, so that the bank never sinks under an eye, whatever they are
      edge.addAssign(breath.mul(-4.2).sub(curl.mul(1.6)));
      const root = sqrt(max(edge.mul(edge).sub(cc).add(b.mul(b)), 0)).toVar(), hits = edge.mul(edge).sub(cc).add(b.mul(b)).greaterThan(0);
      const into = hits.select(max(b.negate().sub(root), 0), 1e5), out = hits.select(max(root.sub(b), 0), 1e5);
      // Up out of the bank the sky is clear: its top is as uneven as its edge.
      const top = place.y.add(breath.mul(9).add(curl.mul(3)).mul(smoothstep(6, -2, sqrt(cc).sub(place.w)).mul(0.9).add(0.1))), over = eye.y.sub(top).toVar(), clear = rises.greaterThan(1e-3).select(max(over.negate(), 0).div(max(rises, 1e-3)), 1e5);
      // Seen from within the light its top is in heads; to whoever is out in it, or over it, it lies level. Who flies over it looks down into it, and level or up past it.
      const start = over.greaterThan(0).select(rises.lessThan(-1e-3).select(over.div(max(rises.negate(), 1e-3)), 1e5), 0).toVar(), end = over.greaterThan(0).select(long, min(long, clear)).toVar();
      const before = max(min(end, into).sub(start), 0), after = max(end.sub(max(out, start)), 0), deep = before.mul(hits.select(1, 0)).add(after).add(hits.select(0, max(end.sub(start), 0))).toVar();
      gone.assign(float(1).sub(exp(deep.div(wave.w.mul(-THICK_M)).mul(deep.div(wave.w.mul(THICK_M)).mul(0.12).add(1)))));
      // Its near face takes a little of the fire, low down and on the heads that stand out of it, and more while it is driven off.
      const heap = max(curl.mul(1.1).add(breath.mul(1.1)).add(0.3), 0).toVar(), face = gone.mul(heap.mul(heap).add(0.02)).mul(exp(max(y.sub(place.y.sub(BANK_M)), 0).div(-13))).mul(smoothstep(150, 20, edge)).mul(smoothstep(2, -7, sqrt(cc).sub(edge))).mul(wave.y.mul(3).add(1));
      seen.assign(rgb.mul(float(1).sub(gone)).add(BLACK.mul(gone)).add(LIT.mul(face)));
      // Out in the dark one thing shows: the fire itself, a warm light low over the land where home is.
      const by = max(cc.sub(b.mul(b)), 0), up = eye.y.add(rises.mul(b.negate())).sub(place.y.sub(BANK_M - 3)), lost = smoothstep(0, 12, sqrt(cc).sub(edge)).mul(b.lessThan(0).select(1, 0)).mul(long.greaterThan(b.negate().sub(6)).select(1, 0));
      seen.addAssign(vec3(1, 0.42, 0.11).mul(exp(by.div(-150)).mul(exp(up.mul(up).div(-70))).mul(0.5).add(exp(by.div(-1400)).mul(exp(up.mul(up).div(-500))).mul(0.07))).mul(lost).mul(exp(sqrt(cc).sub(edge).max(0).div(-160))));
    });
    // The light that runs before it lies on the land.
    const ring = abs(at.sub(wave.x)).div(at.sub(wave.x).greaterThan(0).select(RING_M * 0.35, RING_M));
    seen.addAssign(vec3(1.25, 0.62, 0.16).mul(exp(ring.mul(ring).negate())).mul(wave.y).mul(dot(rgb, vec3(0.3, 0.5, 0.2)).mul(5).add(0.12)).mul(float(1).sub(gone)).mul(far.lessThan(1500).select(1, 0)));
  });
  return seen;
});
/** Only a world whose night is held has it (game/vigil.ts): in any other no material has a line of it. */
const ASKED = new URLSearchParams(globalThis.location?.search ?? '').get('dark');
if (ASKED) theDark.stands({ x: 0.5, y: 53, z: -3.9 }, Number(ASKED));
const isDarkWorld = () => ASKED !== null || useGameStore.getState().vigil !== null;
export const throughDark = (rgb: Vec3, eye: Vec3, dir: Vec3, far: Float): Vec3 => (isDarkWorld() ? drawn(rgb, eye, dir, far) as unknown as Vec3 : rgb);
/** Its own of a view into the open sky, and of what stands past all land. */
export const skyInDark = (rgb: Vec3, dir: Vec3) => throughDark(rgb, cameraPosition, dir, float(4000));
