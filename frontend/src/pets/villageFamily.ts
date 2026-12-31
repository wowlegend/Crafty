// villageFamily.ts: Fern and Odo (pets/familyLife.ts) in the running world, and what whoever of the family is looked at has to say. Drawn by
// VillageChildView.tsx beside their daughter, and there only while somebody of this page is near enough to see them.
import { CYCLE_UNITS, GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { treasureTaken } from '../game/story.ts';
import { leaderNow, worldNow } from '../game/worldClock.ts';
import type { Line } from '../i18n/i18n.ts';
import { me, players } from '../net/players.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat } from '../types/place.ts';
import { cheering } from '../world/villageCheer.ts';
import { atHand } from './atHand.ts';
import { familyDeed, grainAt, hasCalled, makeParents, stepFamily, type Parent } from './familyLife.ts';
import { forgetTansy, stand, talkToTansy, tansy, tansyOffer, watched } from './villageChild.ts';

export const parents = makeParents();
const NEAR_M = 62, GONE_M = 75, REACH_M = 2.9, HEARD_M = 34;
/** So long before nightfall he calls them in, and she runs home though he has not, seconds. */
const DUSK_S = 44, LATE_S = 9;

let here = false;
const said: Record<Parent['id'], number> = { mother: -1, father: -1 };

/** Seconds of daylight left. */
const daylight = (s: GameState) => (HALF_CYCLE_UNITS - (s.gameTime % CYCLE_UNITS)) / GAME_UNITS_PER_SECOND;
/** Whether Tansy is wanted indoors though it is still day. */
export const calledIn = (): boolean => here && (hasCalled(parents) || daylight(useGameStore.getState()) < LATE_S);
/** Where the hens are fed now. */
export const grain = (): Flat | null => (here ? grainAt(parents, leaderNow() / 1000) : null);

/** One frame of them, `dt` world seconds on. */
export function stepParents(dt: number): void {
  const p = me(), s = useGameStore.getState();
  here = Math.hypot(p.x, p.z) < (here ? GONE_M : NEAR_M);
  if (!here) { for (const q of parents) q.out = false; return; }
  stepFamily(parents, {
    t: leaderNow() / 1000, wnow: worldNow(), dt, indoors: s.isDay === false || !!s.siege || !!s.coach, dusk: daylight(s) < DUSK_S, watched: (q) => watched(s, q), people: players(), child: tansy.out, cheers: (q) => cheering(q.first ? 5 : 6),
    heard: (q) => { s.playSpatialSound?.('whistleHome', [q.x, q.y + 1.6, q.z], 1, HEARD_M); },
  });
  for (const q of parents) if (q.out) stand(s, q, dt);
}

/** What each has to say, the newest thing first; each press says the next. */
function lines(who: Parent['id'], s: GameState): Line[] {
  const { does, to } = familyDeed(who, leaderNow() / 1000);
  const won = treasureTaken(s.missions), nights = s.nightCount > 1;
  return who === 'mother'
    ? [...(won ? ['fern.won'] as const : []), ...(nights ? ['fern.night', 'fern.mend'] as const : ['fern.new'] as const), ...(does === 'work' ? [to.x < 10 ? 'fern.cart' : 'fern.fence'] as const : does === 'watch' ? ['fern.watch'] as const : []), 'fern.sword', 'fern.odo']
    : [...(won ? ['odo.won'] as const : []), ...(nights ? ['odo.night'] as const : ['odo.new'] as const), 'odo.hens', ...(does === 'work' ? ['odo.washing'] as const : []), ...(s.pup ? ['odo.pup'] as const : []), 'odo.fern'];
}

const offers = { mother: 'act.fern', father: 'act.odo' } as const;
const atHandNow = () => parents.find((p) => p.out && atHand(p, REACH_M));
/** The line for what talkToFamily would do from here, or null. */
export const familyOffer = (): Line | null => { const p = atHandNow(); return tansyOffer() ?? (p ? offers[p.id] : null); };

/** The talk verb beside one of them. True when the press was theirs. */
export function talkToFamily(): boolean {
  if (talkToTansy()) return true;
  const p = atHandNow();
  if (!p) return false;
  const s = useGameStore.getState(), all = lines(p.id, s);
  said[p.id] = (said[p.id] + 1) % all.length;
  s.addNotification?.(all[said[p.id]], 'quest', { each: true });
  p.speaksUntil = worldNow() + 3600;
  return true;
}
/** Another world: they have it all to say again. */
export const forgetFamily = () => { forgetTansy(); said.mother = said.father = -1; for (const p of parents) p.out = false; };
