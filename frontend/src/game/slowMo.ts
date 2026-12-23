// slowMo.ts — the slow-motion killing blow (Shadow Dragon plan, Unit 6). After the kill's hitstop the world runs at
// SLOWMO.floor and ramps back to full speed over SLOWMO.ms, so the dragon's collapse plays out instead of a cut. Pure:
// the world clock (game/worldClock.js) multiplies its scale by slowMoScale and takes slowMoLost off its reading, so
// every consumer of worldDelta and worldNow slows together and the clock never runs backwards.

interface Ramp { readonly floor: number; readonly ms: number; readonly minGapMs: number }
export const SLOWMO: Ramp = { floor: 0.15, ms: 600, minGapMs: 10000 };

/** The world's speed at `now` for a ramp that starts at `start` (0: none): 1 before it, `floor` rising linearly to 1
 *  across `ms`, then 1. */
export function slowMoScale(now: number, start: number, { floor, ms }: Pick<Ramp, 'floor' | 'ms'> = SLOWMO): number {
  if (!(start > 0) || now < start) return 1;
  const t = now - start;
  return t >= ms ? 1 : floor + (1 - floor) * (t / ms);
}

/** World ms the ramp has taken off the clock by `now`: the integral of (1 - scale), closed form. A full ramp takes
 *  (1 - floor) * ms / 2, 255 ms at the defaults. */
export function slowMoLost(now: number, start: number, { floor, ms }: Pick<Ramp, 'floor' | 'ms'> = SLOWMO): number {
  if (!(start > 0) || now <= start) return 0;
  const t = Math.min(now - start, ms);
  return (1 - floor) * t - ((1 - floor) * t * t) / (2 * ms);
}

/** A ramp may start at `now`: the juice dial is on and the last one began at least minGapMs ago. */
export function slowMoAllowed(now: number, lastStart: number, juice: number, { minGapMs }: Pick<Ramp, 'minGapMs'> = SLOWMO): boolean {
  if (!(juice > 0)) return false;
  return !(lastStart > 0) || now - lastStart >= minGapMs;
}

/** A hitstop during a ramp (or one scheduled to start) would fight it, so none is taken until it ends. */
export function slowMoBlocksHitstop(now: number, start: number, { ms }: Pick<Ramp, 'ms'> = SLOWMO): boolean {
  return start > 0 && now < start + ms;
}

/** The slain dragon's death clip, seconds of the world's clock (render/dragonPose.js). */
export const DRAGON_DEATH_S = 36 / 24;

/** The slain dragon's collapse `t` world ms after the kill: its pitch (radians, nose down), its wings' fold (the
 *  stagger's z) and how far of the way to the ground it has fallen, 0..1, all eased over SLOWMO.ms so the collapse is
 *  the slow motion's to watch. */
export function dragonCollapse(t: number, { ms }: Pick<Ramp, 'ms'> = SLOWMO) {
  const k = Math.min(1, Math.max(0, t / ms));
  const ease = 1 - (1 - k) * (1 - k);
  return { pitch: 0.3 + 0.6 * ease, wingZ: 1.0 + 0.4 * ease, fall: ease };
}
