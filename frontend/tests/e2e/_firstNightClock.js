// _firstNightClock.js — how beats (c), (d) and (e) of tests/e2e/first-night.spec.js read time on a slow page. Pure, so
// tests/gates/first-night-clock-gates.test.js drives each on logs whose answer is known by construction.
//
// CI's software renderer draws a frame seconds long and fires a 1 s interval every 1 to 2 s. A beat that read a wall
// second there read one frame of easing, a tick short of a rate, or three ticks of a four-tick rush. Each reading here
// is in the time the game itself runs on: the world's stepped time and drawn frames, the ticks that credit health, and
// the day clock's own ticks.

/**
 * (c) The first frame of `log` at least `simS` seconds of the world's stepped time and `frames` drawn frames after
 * `end`, or null. A frame is `{ at, sim, n }`: wall ms, stepped seconds and frames drawn since load.
 */
export function settledAfter(log, end, simS, frames) {
  if (!end || end.sim == null || end.n == null) return null;
  return (log || []).find((f) => f.at > end.at && f.sim - end.sim >= simS && f.n - end.n >= frames) ?? null;
}

/**
 * (d) The regeneration rate a run of readings shows, HP a second of paid calm. `calm` is the readings after the hit,
 * each `{ at, health, max }` (world ms); `first` the reading at the hit. The rate is read between the first and last
 * readings at or past `fromS` of calm where the health just CHANGED (each lands on a tick, which credits the calm world
 * time up to it), short of a full bar (the last tick is clipped by the room). Each gap between readings counts up to
 * `maxSpanMs`, the most one tick pays (game/vitality.js), so a stall is read for the time the game pays for it.
 * Returns { rate, paid, a, b, changed }; rate is null under 2 s of paid time, too short to read one.
 */
export function paidRate(calm, first, fromS, maxSpanMs) {
  const list = calm || [];
  const sec = (h) => (h.at - first.at) / 1000;
  const changed = list.filter((h, i) => sec(h) >= fromS && h.health < h.max && h.health !== (i ? list[i - 1].health : first.health));
  const a = changed[0] ?? null;
  const b = changed[changed.length - 1] ?? null;
  let paid = 0;
  if (a && b) {
    for (let i = list.indexOf(a) + 1; i <= list.indexOf(b); i++) paid += Math.min(list[i].at - list[i - 1].at, maxSpanMs) / 1000;
  }
  return { rate: paid >= 2 ? (b.health - a.health) / paid : null, paid, a, b, changed: changed.length };
}

/**
 * (e) How many steps of the day clock it took from `t` (wall ms) to the dawn: the steps after `t` taken at night, the
 * dawn's own included. A step is `{ at, dayBefore }`, logged as the store's gameTime changed.
 */
export const ticksToDay = (clock, t) => (clock || []).filter((c) => c.at > t && !c.dayBefore).length;
