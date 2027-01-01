// musicScene.ts: which music plays, and how loud, from where the player is and what is after them.
import { HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import type { Mob } from '../ecs/entity.ts';
import type { Step } from '../game/story.ts';
import type { GameState } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';

/** Track by scene. The .ogg loops are cut on the bar in scripts/audio/music/; day and boss are ElevenLabs' tracks, the rest are made there. */
export const MUSIC = Object.freeze({
  day: '/music/day.mp3', night: '/music/night.ogg', fight: '/music/fight.ogg', boss: '/music/boss.ogg', temple: '/music/temple.ogg', pirate: '/music/pirate.ogg',
});
export type Track = keyof typeof MUSIC;

/** A fight's music by how many hunt the player: one is a skirmish, three or more the whole band. */
const FIGHT_LEVEL = [0, 0.65, 0.85, 1];
/** The missions with a music of their own. */
const PLACE: Readonly<Partial<Record<Step, Track>>> = { bell: 'temple', mirror: 'temple', tower: 'temple', maps: 'pirate' };

/** PURE. `{ track, level }` for the store's state. */
export function musicScene({ endingPending, dragonHere, giantFight = null, fightSize = 0, missionHere, shipState, isDay, hearthFlame, raid = null }: Partial<Pick<GameState, 'raid' | 'hearthFlame' | 'endingPending' | 'dragonHere' | 'giantFight' | 'fightSize' | 'missionHere' | 'shipState' | 'isDay'>>): { track: Track; level: number } {
  if (endingPending) return { track: 'day', level: 1 }; // it is morning in the ending's picture, whatever the hour was
  if (dragonHere || fightSize > 3 || (giantFight && missionHere === 'giant')) return { track: 'boss', level: 1 };
  if (raid) return { track: 'fight', level: 1 };
  if (fightSize > 0) return { track: 'fight', level: FIGHT_LEVEL[Math.min(3, fightSize)] };
  const track = PLACE[missionHere as Step] ?? (shipState === 'wheel' || shipState === 'gun' ? 'pirate' : isDay ? 'day' : 'night');
  return { track, level: track === 'night' && hearthFlame === 0 ? 0.12 : 1 }; // with the last fire out the night has nothing to say
}

/** How far ahead of a place its music is fetched, metres: past the edge of a mission's own ground a run of some seven seconds, for 600 KB on a phone's line, and from
 *  the dragon's lair, which has none. From farther off a new player's first minute fetched the temple's and the keeper's, a day or more before either was heard. */
export const AHEAD_M = 60, LAIR_M = 280;
/** PURE. What may be wanted soon by where the player is: `nearing`, the missions within AHEAD_M, and `lair`, where the dragon waits. A mission's
 *  keeper has the boss's music too. The night's and the day's come most of a minute before their hour; a new player's first day waits just before that (FIRST_DAY_WAITS_AT). */
export function musicAhead({ playerPosition: p, shipState, gameTime = 0, hearthLit }: Partial<Pick<GameState, 'playerPosition' | 'shipState' | 'gameTime' | 'hearthLit'>>, nearing: readonly string[], lair: Readonly<Flat>): Track[] {
  const out = new Set<Track>(), half = (gameTime / HALF_CYCLE_UNITS) % 2; // the day, then the night
  if (half > 0.8 && half < 1.8) out.add('night'); else out.add('day');
  for (const id of hearthLit === false ? [] : nearing) { // nobody goes there before their first fight
    const own = PLACE[id as Step];
    if (own) out.add(own);
    if (id !== 'pup') out.add('boss');
  }
  if (shipState && shipState !== 'sky') out.add('pirate');
  if (p && Math.hypot(p.x - lair.x, p.z - lair.z) < LAIR_M) out.add('boss');
  return [...out];
}

/** The fight goes on this long after the last hunter fell or lost the player, so one kill in a pack does not stop the band. */
export const FIGHT_LINGER_MS = 7000;
const HUNT_M = 26;

/** PURE. How many live hostiles hunt a player at `x`, `z`, at most three; four where a mission's keeper or a giant of the Ember
 *  Rift is one of them, which has the boss's music. */
export function countHunters(entities: Iterable<Mob> | null | undefined, x: number, z: number) {
  let n = 0;
  for (const e of entities || []) {
    if (!e || !(e.health > 0) || e.passive || !e.isAggro || Math.hypot(e.position.x - x, e.position.z - z) >= HUNT_M) continue;
    if (e.missionBoss || e.keeper) return 4;
    n += 1;
  }
  return Math.min(3, n);
}

/** The size of the fight at `now`, over one memory `{ size, at }`: it grows at once and ends only after FIGHT_LINGER_MS. */
export function fightSize(mem: { size: number; at: number }, hunters: number, now: number) {
  if (hunters > 0) { mem.size = Math.max(hunters, now - mem.at < FIGHT_LINGER_MS ? mem.size : 0); mem.at = now; }
  else if (now - mem.at >= FIGHT_LINGER_MS || now < mem.at) mem.size = 0;
  return mem.size;
}
