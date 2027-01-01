// tracks.ts: where the feet of whoever walks come down in snow and sand: the hero, friends, allies, monsters and the great herds, each with their own feet. One foot follows
// the other, a faster walk is a longer one, the shins plough a shallow way between, and who comes down from a height leaves a hollow. render/trodden.ts presses what it says
// into the ground; a print asks the ground once, when it is made.
import type { Foot } from '../render/ahead/tracksSheet.ts';

/** Whoever is further from the eye than this leaves none. */
export const SEEN_M = 44;
/** How deep a print is, which is how long it lasts: by the water's edge the sea takes it. */
const DEEP = { snow: 1, sand: 0.8 } as const, SHORE = 0.35;
/** Metres one has to come down for a hollow. */
const FALL_M = 2.2;

/** The ground right under a foot: how high, what it is, and whether waves reach it. Null where a foot leaves no print. */
export type Loose = (x: number, z: number, y: number) => { y: number; kind: 'snow' | 'sand'; shore: boolean } | null;
export type Height = (x: number, z: number, y: number) => number | null;
export interface Walker { x: number; /** Its soles. */ y: number; z: number; foot: Foot; /** A foot's length, metres. */ size: number; /** From its middle to a foot, across; and to its fore feet, along: 0 on two legs. */ wide: number; long: number }
/** What is pressed into the ground: by a foot, or a plain round one. `fx`, `fz`: the way it points; `long` and `wide`: half its size, metres; `deep`: 0 to 1. */
export interface Tread { x: number; z: number; fx: number; fz: number; long: number; wide: number; deep: number; foot: Foot | null }
interface Went { x: number; z: number; /** Where it last set a foot. */ px: number; pz: number; /** Metres since. */ since: number; side: 1 | -1; seen: number; /** The highest it has been over the ground since it left it. */ top: number }

export class Tracks {
  private readonly went = new Map<unknown, Went>();
  private time = 0;
  private dt = 1 / 60;
  private readonly loose: Loose;
  private readonly height: Height;
  private readonly press: (t: Tread) => void;
  constructor(loose: Loose, height: Height, press: (t: Tread) => void) { this.loose = loose; this.height = height; this.press = press; }

  /** `who` stands here now. The way it went since it was last seen is the way its feet point. */
  walks(who: unknown, w: Walker) {
    const was = this.went.get(who);
    if (!was) { this.went.set(who, { x: w.x, z: w.z, px: w.x, pz: w.z, since: 0, side: 1, seen: this.time, top: w.y }); return; }
    was.seen = this.time;
    was.top = Math.max(was.top, w.y);
    const dx = w.x - was.x, dz = w.z - was.z, d = Math.hypot(dx, dz);
    if (d > 3) { was.x = was.px = w.x; was.z = was.pz = w.z; was.since = 0; was.top = w.y; return; } // set down somewhere else
    if (was.top - w.y > FALL_M) {
      const on = this.loose(w.x, w.z, w.y);
      if (on && Math.abs(on.y - w.y) < 0.3) { this.press({ x: w.x, z: w.z, fx: 0, fz: 1, long: w.size * 1.5, wide: w.size * 1.5, deep: Math.min(1, (was.top - w.y) / 6 + 0.35), foot: null }); was.top = w.y; }
    }
    if (d < 0.02) return; // it stands, and sways
    was.x = w.x; was.z = w.z;
    was.since += d;
    // A faster walk is a longer one.
    const stride = w.size * 1.4 + Math.min(0.6, (d / Math.max(0.004, this.dt)) * 0.07) + w.long * 0.4;
    if (was.since < stride) return;
    was.since = 0;
    was.side = was.side === 1 ? -1 : 1;
    const fx = dx / d, fz = dz / d, on = this.foot(w, fx, fz, w.long, was.side);
    if (w.long) this.foot(w, fx, fz, -w.long, was.side === 1 ? -1 : 1);
    const bx = w.x - was.px, bz = w.z - was.pz, far = Math.hypot(bx, bz);
    if (on) {
      was.top = w.y;
      if (far > 0.2 && far < 2.5) this.press({ x: w.x - bx / 2, z: w.z - bz / 2, fx: bx / far, fz: bz / far, long: far * 0.62, wide: w.wide + w.size * 0.3, deep: on === 'snow' ? 0.34 : 0.16, foot: null });
    } else if (was.top - w.y > 0.5 && Math.abs((this.height(w.x, w.z, w.y + 0.4) ?? Infinity) - w.y) < 0.45) was.top = w.y; // down a hill of grass or rock is no fall
    was.px = w.x; was.pz = w.z;
  }

  private foot(w: Walker, fx: number, fz: number, along: number, side: number) {
    const x = w.x + fx * along - fz * w.wide * side, z = w.z + fz * along + fx * w.wide * side, on = this.loose(x, z, w.y);
    if (!on || Math.abs(on.y - w.y) > 0.45) return null; // in the air, or on something that stands on the ground
    const e = Math.max(0.12, w.size * 0.5), h = (a: number, b: number) => this.height(x + a, z + b, on.y + 0.3) ?? on.y;
    if (Math.hypot(h(-e, 0) - h(e, 0), h(0, -e) - h(0, e)) > 2.2 * e) return null; // a wall or an edge
    const out = 0.12 * side; // feet turn a little outward
    this.press({ x, z, fx: fx - fz * out, fz: fz + fx * out, long: w.size / 2, wide: w.size / 2, deep: on.shore ? SHORE : DEEP[on.kind], foot: w.foot });
    return on.kind;
  }

  step(dt: number) {
    this.time += dt;
    this.dt = dt || this.dt;
    for (const [who, w] of this.went) if (this.time - w.seen > 2) this.went.delete(who);
  }
}
