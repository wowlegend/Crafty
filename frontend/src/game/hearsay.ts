// hearsay.ts: what Old Pike says to whoever asks him again what he has just told them: something good close by that they have not found. A new player asked him four times and had the
// same sentence four times; the kite over his own head, the fish and her ship she found by chance, and called them the best of the evening (playtest, 31 Dec 2026).
import type { Line } from '../i18n/i18n.ts';
import type { GameState } from '../store/gameState.ts';
import { worldNow } from './clock.ts';

type Known = Pick<GameState, 'travelGear' | 'fishBook' | 'ship' | 'squad' | 'worldLoadedAt'>;
const ROWS: readonly (readonly [Line, (s: Known) => boolean])[] = [
  ['hearsay.kite', (s) => !s.travelGear.glider],
  ['hearsay.leap', (s) => !!s.travelGear.glider && !s.travelGear.flown],
  ['hearsay.fish', (s) => !Object.keys(s.fishBook).length],
  ['hearsay.ship', (s) => !s.ship],
  ['hearsay.pat', (s) => s.squad.length > 0],
];

/** Whoever comes back after this long, ms, or in another world, has not just been told. */
const FORGETS_MS = 60_000;
let last: Line | null = null, told: Line[] = [], at = -Infinity, world: number | null = null;
/** What he answers when `road` is what comes next: that, and asked once more the next thing they have not found; and that again once there is no more. */
export function pikeSays(s: Known, road: Line): Line {
  const now = worldNow(), again = road === last && world === s.worldLoadedAt && now - at < FORGETS_MS;
  if (world !== s.worldLoadedAt) { world = s.worldLoadedAt; told = []; }
  at = now; last = road;
  if (!again) return road;
  const next = ROWS.find(([line, open]) => open(s) && !told.includes(line))?.[0];
  if (!next) { told = []; return road; }
  told.push(next);
  return next;
}
