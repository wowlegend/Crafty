// fly.ts: its body goes where its step took it (step.ts), banks into its turns, noses down into a dive and goes round with its tail.
import { windupRamp } from '../game/attackTelegraph.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { DRAGON_MOVES } from '../game/dragonMoves.ts';
import type { Point } from '../types/place.ts';
import { dragonStep } from './step.ts';
import type { Frame, Self } from './self.ts';

/** The tail goes all the way round in this long. */
const SWEEP_MS = 380;
/** The longest step it flies out of sight, seconds. */
const AWAY_STEP_S = 0.1;

/** What its phase gives it. */
export interface Strength { speed: number; damage: number }

/** Sets `d.place` on the encounter's word, and from then on the encounter on `d.place`'s. */
function takePlace(d: Self) {
  const at = d.at.current!, p = d.place;
  p.x = at[0]; p.y = at[1]; p.z = at[2]; p.yaw = bossCombat.yaw;
  return p;
}

export function stepFlight(d: Self, f: Frame, { speed, damage }: Strength, eye: Point) {
  const rec = bossCombat, { now, delta, group } = f, at = takePlace(d), was = at.yaw, y = at.y;
  f.did = dragonStep(at, { tier: f.tier, phase: f.phase, speed, damage, eye }, now, delta);
  d.at.current = [at.x, at.y, at.z];
  group.position.set(at.x, at.y, at.z);
  const turned = Math.atan2(Math.sin(at.yaw - was), Math.cos(at.yaw - was)), { lean } = d;
  if (delta > 0) {
    const flying = rec.airborne, k = Math.min(1, delta * 6); // its stance is the leader's alone to know
    lean.roll += ((flying ? Math.max(-0.6, Math.min(0.6, -turned / delta * 0.28)) : 0) - lean.roll) * k;
    lean.pitch += ((flying ? Math.max(-0.5, Math.min(0.7, -(at.y - y) / delta * 0.045)) : 0) - lean.pitch) * k;
  }
  const swept = rec.released === 'tailSweep' ? (now - rec.releasedAt) / SWEEP_MS : 1;
  const round = swept < 1 ? Math.PI * 2 * (1 - (1 - swept) ** 3)
    : rec.move === 'tailSweep' ? -0.7 * windupRamp(now, rec.windupUntil, DRAGON_MOVES.tailSweep.windupMs) : 0;
  group.rotation.order = 'YXZ';
  group.rotation.set(lean.pitch, at.yaw + round, lean.roll);
}

/** The leader looks at another tab, and friends are still in the fight: it flies on for `dt` seconds, with nothing drawn or heard here. */
export function flyAway(d: Self, dt: number, tier: number, phase: number, { speed, damage }: Strength, eye: Point, now: number) {
  const at = takePlace(d);
  for (let left = Math.min(dt, 2); left > 1e-4; left -= AWAY_STEP_S) dragonStep(at, { tier, phase, speed, damage, eye, away: true }, now, Math.min(left, AWAY_STEP_S));
  d.at.current = [at.x, at.y, at.z];
}
