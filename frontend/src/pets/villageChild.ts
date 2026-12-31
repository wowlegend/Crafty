// villageChild.ts: Tansy (pets/childLife.ts) in the running world: the ground under her, who is about, what she sees them do and what she says.
// Drawn by VillageChildView.tsx, and there only while somebody of this page is near enough to see her.
import { floorUnderPoint } from '../game/mobFloor.ts';
import { treasureTaken } from '../game/story.ts';
import { leaderNow, worldNow } from '../game/worldClock.ts';
import type { Line } from '../i18n/i18n.ts';
import { me, players } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import { atHand } from './atHand.ts';
import { deedAt, makeChild, sees, stepChild } from './childLife.ts';
import { playerFeet } from './petBrain.ts';
import { flagsAt } from './villageFloor.ts';
import type { Animal } from './villageLife.ts';

export const tansy = makeChild();
const NEAR_M = 62, GONE_M = 75, HEARD_M = 18, REACH_M = 2.9;
/** She is seen to come and go from no further than this; and she waits no longer than this at her door for you to look away, seconds. */
const SEEN_M = 26, WAITS_S = 4;
/** Up faster than this it is a leap, metres a second. */
const LEAPS_MPS = 3.5;

let here = false, waited = 0, high = NaN, said = -1;

/** Whether this page's player would see somebody of the house where they stand, at their door. */
export function watched(s: GameState, who: Flat): boolean {
  const c = s.gameCamera, p = me();
  if (!c || Math.hypot(p.x - who.x, p.z - who.z) > SEEN_M) return false;
  const m = c.matrixWorld.elements, dx = who.x - m[12], dz = who.z - m[14];
  return -m[8] * dx - m[10] * dz > 0.35 * Math.hypot(dx, dz) * (Math.hypot(m[8], m[10]) || 1);
}

function heard() {
  const p = me();
  if (Math.hypot(p.x - tansy.x, p.z - tansy.z) < HEARD_M) useGameStore.getState().playSpatialSound?.('railKnock', [tansy.x, tansy.y + 0.7, tansy.z], 0.94 + Math.random() * 0.12, HEARD_M * 0.7);
}

/** The ground under one of them, eased as they go over a step. */
export function stand(s: GameState, who: Flat & { y: number }, dt: number): void {
  if (!s.getMobGroundLevel) return;
  const floor = floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, who.x, who.z, Number.isFinite(who.y) ? who.y + 0.6 : 80);
  if (floor === null || !Number.isFinite(floor)) return;
  const y = floor + flagsAt(who.x, who.z);
  who.y = Number.isFinite(who.y) ? who.y + (y - who.y) * (1 - Math.exp(-12 * dt)) : y;
}

/** One frame of her, `dt` world seconds on; `animals` are those she runs after, and `called` is whether her father has called her in. */
export function stepTansy(dt: number, animals: readonly Animal[], called = false): void {
  const p = me(), far = Math.hypot(p.x, p.z), s = useGameStore.getState();
  here = far < (here ? GONE_M : NEAR_M);
  if (!here) { tansy.out = false; high = NaN; return; }
  const indoors = called || s.isDay === false || !!s.siege || !!s.coach, feet = playerFeet().y;
  if (dt > 0) {
    if (Number.isFinite(high) && (feet - high) / dt > LEAPS_MPS && (feet - high) / dt < 30 && tansy.with === p.id) sees(tansy, 'leap');
    high = feet;
  }
  waited = tansy.out && indoors && tansy.way.length === 0 ? waited + dt : 0;
  const abroad = animals.filter((a) => a.placed);
  stepChild(tansy, { t: leaderNow() / 1000, wnow: worldNow(), dt, indoors, watched: waited < WAITS_S && watched(s, tansy), people: players(), hens: abroad.filter((a) => a.kind === 'hen'), cat: abroad.find((a) => a.kind === 'cat') ?? null, heard });
  if (tansy.out) stand(s, tansy, dt);
}

/** Whether she is there to be drawn. */
export const tansyHere = () => tansy.out;

/** A blow of this page's player: she has a go at it too. */
export const tansySees = () => { if (here && tansy.with === me().id) sees(tansy, 'blow'); };

/** What she has to say, the newest thing first; each press says the next. */
function lines(s: GameState): Line[] {
  const all: Line[] = [];
  if (treasureTaken(s.missions)) all.push('tansy.won');
  if (s.pup) all.push('tansy.pup');
  if (s.nightCount > 1) all.push('tansy.night');
  else all.push('tansy.keeper');
  if (deedAt(leaderNow() / 1000) === 'cat') all.push('tansy.cat');
  all.push('tansy.copy', 'tansy.hens');
  return all;
}

/** The line for what talkToTansy would do from here, or null. */
export const tansyOffer = (): Line | null => (tansy.out && atHand(tansy, REACH_M) ? 'act.tansy' : null);

/** The talk verb beside her. True when the press was hers. */
export function talkToTansy(): boolean {
  if (!tansyOffer()) return false;
  const s = useGameStore.getState(), all = lines(s);
  said = (said + 1) % all.length;
  s.addNotification?.(all[said], 'quest', { each: true });
  tansy.speaksUntil = worldNow() + 3600;
  return true;
}
/** Another world: she has it all to say again. */
export const forgetTansy = () => { said = -1; tansy.out = false; };
