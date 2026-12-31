// updrafts.ts: where the air rises. A relit shrine warms the air over it, so every shrine the player relights becomes a
// place to take off from: open the kite in its light and it lifts past the shrine's own crown. And the sea wind climbs the
// hill to the watchtower: a column off its board, and a long lift out over the slope, which carries a first flight up to
// where the whole land shows. A pure function of the place and the relit list, the same on every friend's screen.
import type { ShrineKey } from '../store/gameState.ts';
import { landmarkAt } from '../world/shrines.js';
import { WATCHTOWER } from '../world/hubLayout.js';
import { riftCalmHere } from '../missions/rift/here.ts';
import { UNDER_Y } from '../missions/rift/site.ts';
import { smooth } from '../utils/maths.ts';
import { lawHere, surfaceBlockAt } from '../world/climate.ts';

export const UPDRAFT = { radius: 13, climb: 11, over: 16 } as const; // metres, m/s, metres past the crown
/** The height a relit shrine's air is good for, over ground at `surfaceY`: past its crown, and clear of the valley's mist. */
export const liftTop = (surfaceY: number) => Math.max(surfaceY + 58, 104);

/** The watchtower's wind: `x`, `z`, `radius` its column before the board, clear of anyone hopping under it; west of that to `far`, `half` a side, from `low` up. */
export const HILL_WIND = {
  x: WATCHTOWER.tip.x - 5, z: WATCHTOWER.z, radius: 8.5, climb: 12, far: WATCHTOWER.x - 72, half: 14,
  foot: WATCHTOWER.y + 3, low: WATCHTOWER.y + 4, top: WATCHTOWER.y + 46,
} as const;

/** The rising air of one relit shrine at height `y`, `d` metres from its middle, m/s: soft at its edge and its top. */
export function updraftOf(site: { surfaceY: number }, d: number, y: number) {
  if (d >= UPDRAFT.radius) return 0;
  const ceiling = liftTop(site.surfaceY) + UPDRAFT.over;
  return UPDRAFT.climb * smooth((UPDRAFT.radius - d) / 4) * smooth((ceiling - y) / 12);
}

/** The watchtower's rising air at a point, m/s. */
export function hillWindAt(x: number, y: number, z: number) {
  const w = HILL_WIND;
  if (x > w.x + w.radius || x < w.far || Math.abs(z - w.z) > w.half || y > w.top) return 0;
  const column = smooth((w.radius - Math.hypot(x - w.x, z - w.z)) / 3) * smooth((y - w.foot) / 2);
  const slope = smooth((w.x - x + 2) / 4) * smooth((x - w.far) / 20) * smooth((w.half - Math.abs(z - w.z)) / 5) * smooth((y - w.low) / 3);
  return w.climb * Math.max(column, slope) * smooth((w.top - y) / 16);
}

/** Under the great wind (world/law.ts) the air bears a kite everywhere: a leap and a second press lift one off where one stands, and high up it carries one on, no higher
 *  and no lower. Under the ground the air stands still, and under the Rift's isle, or it would hold a kite against the rock. */
const greatLift = (x: number, y: number, z: number) => (lawHere() === 'wind' && y > surfaceBlockAt(x, z).groundY - 2 && !(y < UNDER_Y && riftCalmHere(x, z)) ? 2.2 + 5.3 * (1 - smooth((y - 100) / 60)) - 2.2 * smooth((y - 170) / 40) : 0);

/** The air's own climb at a point, m/s, over the relit shrines (`${cx}_${cz}` keys) and before the watchtower. */
export function updraftAt(x: number, y: number, z: number, litShrines?: readonly ShrineKey[]) {
  let best = Math.max(greatLift(x, y, z), hillWindAt(x, y, z));
  if (!litShrines || litShrines.length === 0) return best;
  // The column is narrower than a chunk and a shrine stands at its chunk's middle: only the chunks about the point matter.
  const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
  for (const key of litShrines) {
    const at = key.indexOf('_', 1);
    const kx = Number(key.slice(0, at)), kz = Number(key.slice(at + 1));
    if (Math.abs(kx - cx) > 1 || Math.abs(kz - cz) > 1) continue;
    const site = landmarkAt(kx, kz);
    if (site) best = Math.max(best, updraftOf(site, Math.hypot(site.worldX - x, site.worldZ - z), y));
  }
  return best;
}
