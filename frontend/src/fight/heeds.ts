// heeds.ts: what the hero's head turns to with no fight about. Link looks at the chest before his player has seen it, and that is how the player
// comes to see it: so a chest and a monster that has not noticed them hold the eyes, while a neighbour or an animal gets a glance in passing.
import type { Point } from '../types/place.ts';

/** `holds`: it is worth a player's while, and the eyes stay with it. `far`: how near it has to be, metres. */
export interface Heeded { of: object; at: Readonly<Point>; far: number; holds: boolean }

/** How far round the head goes after a thing, radians, and how much further before it lets go of one it has. */
const ROUND = 1.35, LETS_GO = 0.3;
/** How far over its reach one that is looked at may go. */
const GOES = 1.25;
/** A glance lasts so long, seconds, and that one gets no other for so long after. */
const GLANCE_S = 2.6, DULL_S = 14;
/** It looks about for something so often, seconds. */
const LOOKS_S = 0.25;
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export class Heeds {
  /** What it looks at now. The place is the thing's own, so it is followed as it goes. */
  now: Heeded | null = null;
  private t = 0;
  private since = 0;
  private asks = 0;
  private dull = new WeakMap<object, number>();

  private sees(h: Heeded, eye: Readonly<Point>, yaw: number, more = 0): number {
    const x = h.at.x - eye.x, z = h.at.z - eye.z, d = Math.hypot(x, z), far = h.far * (more ? GOES : 1);
    return d < far && d > 0.6 && Math.abs(h.at.y - eye.y) < 6 && Math.abs(wrap(Math.atan2(x, z) - yaw)) < ROUND + more ? d / far : Infinity;
  }

  /** One frame. `yaw` is the way the body faces, `about` what there is to see, asked for a few times a second. */
  step(dt: number, eye: Readonly<Point>, yaw: number, about: () => readonly Heeded[]): Heeded | null {
    this.t += dt; this.asks -= dt;
    const had = this.now;
    if (had && !had.holds && this.t - this.since > GLANCE_S) { this.dull.set(had.of, this.t + DULL_S); this.now = null; }
    if (this.asks > 0) return this.now;
    this.asks = LOOKS_S;
    let best: Heeded | null = null, least = Infinity;
    for (const h of about()) {
      const has = this.now?.of === h.of, near = this.sees(h, eye, yaw, has ? LETS_GO : 0);
      if (near === Infinity || (!h.holds && (this.dull.get(h.of) ?? 0) > this.t)) continue;
      const worth = near - (h.holds ? 2 : 0) - (has ? 0.25 : 0); // what it has it keeps, unless another is a good deal nearer
      if (worth < least) { least = worth; best = h; }
    }
    if (best?.of !== this.now?.of) this.since = this.t;
    return (this.now = best);
  }

  drop(): void { this.now = null; this.asks = 0; }
}
