// petAboard.ts: the storm pup on its player's ship. It walks her decks in her own space (ship/deck.ts), where they stand still whatever she
// does, keeps near its player, and while they are at the wheel has a place of its own: small, beside them; full grown, up at the bow.
import { GameMethods } from '../GameMethods.ts';
import type { ShipDoor } from '../ship/ship.ts';
import type { Stage } from './pup.ts';

/** Where it stands in her space, which way it looks there, and how fast it goes on her planks. */
export const deckPet = { on: false, x: 0, y: 0, z: 0, yaw: 0, mps: 0 };
const feet = { x: 0, y: 0, z: 0, grounded: true };

/** Its place while its player steers, by its age. */
const POSTS: Readonly<Record<Stage, { x: number; z: number; yaw: number }>> = {
  1: { x: 1.25, z: 5.7, yaw: Math.PI - 0.35 }, 2: { x: -1.45, z: 5.9, yaw: Math.PI + 0.3 }, 3: { x: 0.95, z: -5.6, yaw: Math.PI },
};
/** The steps between her decks: where they lie across her, and their foot and head along her (ship/shipShape.ts STEPS). */
const WAIST_FROM = -4.6, WAIST_TO = 3.2;
const PACE: Readonly<Record<Stage, number>> = { 1: 3.4, 2: 3.8, 3: 3.6 };
const NEAR_M: Readonly<Record<Stage, number>> = { 1: 1.5, 2: 1.9, 3: 2.6 };
const STUCK_S = 1.6, NEST_M = 8;
let going = false, stuck = 0;

const deckOf = (z: number) => (z < WAIST_FROM ? -1 : z > WAIST_TO ? 1 : 0);
/** What it goes straight at on its way to (x, z): that, or the next end of the steps in between. */
function next(x: number, z: number) {
  const from = deckOf(feet.z), to = deckOf(z);
  if (from === to) return { x, z };
  const fore = from + to < 0, across = fore ? 0 : feet.x < 0 ? -1.7 : 1.7, low = fore ? -3.1 : 0.8, high = fore ? -5.0 : 3.7;
  const up = Math.abs(to) > Math.abs(from), first = up ? low : high, then = up ? high : low;
  // Between the two ends it is on the steps already.
  const onSteps = Math.abs(feet.x - across) < 0.4 && Math.min(low, high) - 0.15 < feet.z && feet.z < Math.max(low, high) + 0.15;
  return { x: across, z: onSteps ? then : first };
}

function place(walk: ShipDoor['walkDeck'], by: { x: number; y: number; z: number }, stage: Stage) {
  const p = by.y > NEST_M ? { x: 0.9, y: 1.45, z: 0.4 } : by; // under a player up in the nest it waits on the deck
  // As far to a side of them as there are planks.
  let most = -1;
  for (const [dx, dz] of [[0.9, 0.6], [-0.9, 0.6], [0.9, -0.6], [-0.9, -0.6]]) {
    const at = { x: p.x, y: p.y, z: p.z, grounded: true };
    if (!walk(at, { x: dx * NEAR_M[stage], y: 0, z: dz * NEAR_M[stage] })) continue;
    const got = Math.hypot(at.x - p.x, at.z - p.z);
    if (got > most && Math.abs(at.y - p.y) < 0.6) { most = got; Object.assign(feet, at); }
  }
  if (most < 0) Object.assign(feet, { x: p.x, y: p.y, z: p.z });
  stuck = 0;
}

/** One frame of it aboard, `dt` world seconds; `still` while a film holds it. False when its player is not on her. */
export function stepAboard(stage: Stage, dt: number, still: boolean): boolean {
  const ship = GameMethods.ship, p = ship?.aboard() ? ship.deckPlace() : null;
  if (!ship || !p) { deckPet.on = false; return false; }
  if (!deckPet.on || Math.hypot(p.x - feet.x, p.z - feet.z) > 22) { place(ship.walkDeck, p, stage); deckPet.on = true; deckPet.yaw = p.yaw; deckPet.mps = 0; going = false; }
  if (dt > 0) {
    const post = ship.steering() ? POSTS[stage] : null, to = post ?? p, d = Math.hypot(to.x - feet.x, to.z - feet.z), near = post ? 0.25 : NEAR_M[stage];
    // Off once they are well away, and on until it is by them; up in the nest there is no way for it.
    going = !still && p.y < NEST_M && (going ? d > near : d > near + (post ? 0.3 : 1.3));
    const at = going ? next(to.x, to.z) : null, dx = at ? at.x - feet.x : 0, dz = at ? at.z - feet.z : 0, far = Math.hypot(dx, dz);
    const was = { x: feet.x, z: feet.z }, step = at ? Math.min(far, PACE[stage] * dt) : 0;
    ship.walkDeck(feet, { x: far ? (dx / far) * step : 0, y: -5 * dt, z: far ? (dz / far) * step : 0 });
    const went = Math.hypot(feet.x - was.x, feet.z - was.z);
    stuck = at && went < step * 0.3 ? stuck + dt : 0;
    if (stuck > STUCK_S) place(ship.walkDeck, post ? { ...post, y: feet.y > 2.6 ? feet.y : 3 } : p, stage);
    const face = went > 0.2 * dt ? Math.atan2(feet.x - was.x, feet.z - was.z) : post && !going ? post.yaw : null;
    if (face !== null) { const turn = face - deckPet.yaw; deckPet.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8); }
    deckPet.mps += (went / dt - deckPet.mps) * Math.min(1, dt * 12);
  }
  deckPet.x = feet.x; deckPet.y = feet.y; deckPet.z = feet.z;
  return true;
}
