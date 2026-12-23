// musicScene.js: which music plays, and how loud, from where the player is and what is after them.

/** Track by scene. The .ogg loops are made and cut on the bar in scripts/audio/music/; the two .mp3 are ElevenLabs'. */
export const MUSIC = Object.freeze({
  day: '/music/day.mp3', night: '/music/night.ogg', fight: '/music/fight.ogg', boss: '/music/boss.mp3', temple: '/music/temple.ogg', pirate: '/music/pirate.ogg',
});

/** A fight's music by how many hunt the player: one is a skirmish, three or more the whole band. */
const FIGHT_LEVEL = [0, 0.65, 0.85, 1];
const PLACE = { bell: 'temple', mirror: 'temple', shrine: 'temple', tower: 'temple', pirate: 'pirate', maps: 'pirate' };

/** PURE. `{ track, level }` for the store's state. */
export function musicScene({ endingPending, bossActive, giantFight = null, fightSize = 0, missionHere, isDay }) {
  if (endingPending) return { track: 'day', level: 1 }; // it is morning in the ending's picture, whatever the hour was
  if (bossActive || (giantFight && missionHere === 'giant')) return { track: 'boss', level: 1 };
  if (fightSize > 0) return { track: 'fight', level: FIGHT_LEVEL[Math.min(3, fightSize)] };
  return { track: PLACE[missionHere] ?? (isDay ? 'day' : 'night'), level: 1 };
}

/** The fight goes on this long after the last hunter fell or lost the player, so one kill in a pack does not stop the band. */
export const FIGHT_LINGER_MS = 7000;
const HUNT_M = 26;

/** PURE. How many live hostiles hunt a player at `x`, `z`, at most three. */
export function countHunters(entities, x, z) {
  let n = 0;
  for (const e of entities || []) {
    if (e && e.health > 0 && !e.passive && e.isAggro && Math.hypot(e.position.x - x, e.position.z - z) < HUNT_M && ++n === 3) break;
  }
  return n;
}

/** The size of the fight at `now`, over one memory `{ size, at }`: it grows at once and ends only after FIGHT_LINGER_MS. */
export function fightSize(mem, hunters, now) {
  if (hunters > 0) { mem.size = Math.max(hunters, now - mem.at < FIGHT_LINGER_MS ? mem.size : 0); mem.at = now; }
  else if (now - mem.at >= FIGHT_LINGER_MS || now < mem.at) mem.size = 0;
  return mem.size;
}
