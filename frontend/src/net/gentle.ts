// gentle.ts: how much the other players, all of them together, may flash, shake and sound on this player's page. Light that comes and goes
// more than three times a second can set off a fit, and another's page may be a changed one, so no word of theirs is trusted with it:
// everything of theirs that lights up, shakes or sounds asks here first, a friend's as much as a stranger's. What the player's own doing has
// lit counts too (game/flashes.ts).
import { mayLight, type Whose } from '../game/flashes.ts';
import type { Point } from '../types/place.ts';
import { me } from './players.ts';

/** From the start of one flash of theirs, or one shake, to the next, ms. */
const APART_MS = 420;
/** What is too small in the view to be a flash, as (reach / distance) squared, all of it in APART_MS taken together. */
const FAINT = 0.005;
/** Sounds of theirs that may begin in a second. */
const SOUNDS = 20;

const small = { at: -Infinity, sum: 0 };
let shookAt = -Infinity, bloomedAt = -Infinity, heardAt = -Infinity, sounds = SOUNDS;
const last = new Map<string, number[]>();

/** Whether something of theirs that is `r` metres of light at `at` may show now; with no place, one that lights the whole view. */
export function mayFlash(at?: Point, r = 1): 'whole' | 'faint' | false {
  const now = performance.now();
  if (now - small.at > APART_MS) { small.at = now; small.sum = 0; }
  const size = at ? inView(at, r) : 1;
  if (small.sum + size <= FAINT) { small.sum += size; return 'faint'; }
  return mayLight('theirs', now) && 'whole';
}
/** How much of the view `r` metres of light at `at` may fill, as FAINT has it. */
function inView(at: Point, r: number) {
  const m = me();
  return Math.min(1, (r / Math.max(0.1, Math.hypot(at.x - m.x, at.y - m.y, at.z - m.z))) ** 2);
}
/** Whether what is not theirs may light up now, at `at` and `r` metres of it: what is far off asks nobody. */
export const mayLightHere = (whose: Whose, at: Point, r: number, now = performance.now()) => inView(at, r) <= FAINT || mayLight(whose, now);

/** Whether theirs may brighten the whole picture now: once in a flash. */
export function mayBloom() {
  const now = performance.now();
  if (now - bloomedAt < APART_MS || !mayFlash()) return false;
  bloomedAt = now;
  return true;
}

/** Whether theirs may shake this player's view now. */
export function mayShake() {
  const now = performance.now();
  if (now - shookAt < APART_MS) return false;
  shookAt = now;
  return true;
}

/** Whether a sound of theirs may begin now. */
export function maySound() {
  const now = performance.now();
  sounds = Math.min(SOUNDS, sounds + Math.max(0, now - heardAt) / 1000 * SOUNDS);
  heardAt = now;
  if (sounds < 1) return false;
  sounds -= 1;
  return true;
}

/** Whether `what` may happen again, whoever asks for it: `times` in `ms`. What comes and goes, as night does, is two of them for a flash. */
export function mayAgain(what: string, ms: number, times = 1) {
  const now = performance.now(), was = (last.get(what) ?? []).filter((t) => now - t < ms);
  if (was.length >= times) return false;
  last.set(what, [...was, now]);
  return true;
}
