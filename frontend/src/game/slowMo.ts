// slowMo.ts: the slow motion of a killing blow. The world runs at `floor` and comes back to full speed over `ms`. The world's clock (game/worldClock.ts)
// takes both its speed and what it has lost from here, so everything slows together and the clock never runs backwards.

interface Ramp { readonly floor: number; readonly ms: number; readonly minGapMs: number }
export const SLOWMO: Ramp = { floor: 0.15, ms: 600, minGapMs: 10000 };

/** The world's speed at `now` for a ramp that starts at `start` (0: none). */
export function slowMoScale(now: number, start: number, { floor, ms }: Pick<Ramp, 'floor' | 'ms'> = SLOWMO): number {
  if (!(start > 0) || now < start) return 1;
  const t = now - start;
  return t >= ms ? 1 : floor + (1 - floor) * (t / ms);
}

/** The world ms the ramp has taken off the clock by `now`: the integral of 1 - speed. */
export function slowMoLost(now: number, start: number, { floor, ms }: Pick<Ramp, 'floor' | 'ms'> = SLOWMO): number {
  if (!(start > 0) || now <= start) return 0;
  const t = Math.min(now - start, ms);
  return (1 - floor) * t - ((1 - floor) * t * t) / (2 * ms);
}

/** Whether one may start: the player wants such things, and the last was a while ago. */
export function slowMoAllowed(now: number, lastStart: number, juice: number, { minGapMs }: Pick<Ramp, 'minGapMs'> = SLOWMO): boolean {
  if (!(juice > 0)) return false;
  return !(lastStart > 0) || now - lastStart >= minGapMs;
}

/** A hitstop during a ramp (or one scheduled to start) would fight it, so none is taken until it ends. */
export function slowMoBlocksHitstop(now: number, start: number, { ms }: Pick<Ramp, 'ms'> = SLOWMO): boolean {
  return start > 0 && now < start + ms;
}

/** The slain dragon's death clip, seconds of the world's clock (dragon/pose.ts). */
export const DRAGON_DEATH_S = 36 / 24;

/** How far of the way to the ground the slain dragon has fallen, 0 to 1, `t` world ms after the kill: eased over SLOWMO.ms, so the fall is the slow
 *  motion's to watch. */
export function dragonFalls(t: number, { ms }: Pick<Ramp, 'ms'> = SLOWMO) {
  const k = Math.min(1, Math.max(0, t / ms));
  return 1 - (1 - k) * (1 - k);
}
