// dungeonGuardians.js — the cobblestone rooms are guarded (W3-A N9, encounters-siege plan Move G).
//
// The worker stamps a room in 2.5% of chunks (world/dungeonStamp.js isDungeonChunk), sealed stone with an altar, and
// nothing was ever in one. Once a second the watch asks for the room round the player; within GUARD_RADIUS_M of its
// centre and below GUARD_BELOW_Y it draws the `dungeon` context's group (night/encounters.js) and stands it on the
// room's floor, so the guardians are in place while the player is still digging toward the room. A room is guarded
// once per session.
//
// Guardians spawn out of sight, past the [28, 85] m visible-safe band the open-air spawns keep: the room is sealed
// stone, so they cannot be seen arriving. They go through the spawn door (systems/spawnMob.js) as source 'dungeon', so
// they spend the shared budget and stand at most one room's group past the cap (the refill may have filled it while the
// player dug down): a member the door refuses waits, in order, for a later second.
// No march anchor holds them: the walls do, and an anchor would cost each a floor grid on every AI tick.
import { pickEncounter, scaledStats } from './encounters.js';
import { dungeonSiteNear, DUNGEON_FLOOR_Y } from '../world/dungeonStamp.js';
import { zoneTier } from '../world/zoneTier.js';

/** Horizontal reach, metres from the room's centre, at which its guardians are placed: outside its 13 m walls. */
export const GUARD_RADIUS_M = 20;
/** Below this height the player is underground enough to be heading for a room; the room's floor is at 13. */
export const GUARD_BELOW_Y = 26;

// Where guardians stand, in blocks from the altar's centre: off the 3x3 altar (a step of 2 or more on one axis) and
// inside the pillars at the room's corners (at most 4 on each axis).
const SPOTS = Object.freeze([[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [3, -3], [-3, 3]]);

const keyOf = (site) => `${site.cx},${site.cz}`;

/** Whether `site`'s guardians are due for a player at `at`: near enough, deep enough, and not placed before. */
export function guardiansDue(at, site, cleared) {
  if (!site || !at || cleared.has(keyOf(site))) return false;
  return at.y < GUARD_BELOW_Y && Math.hypot(at.x - site.x, at.z - site.z) <= GUARD_RADIUS_M;
}

/** Where `n` guardians stand in `site`'s room, in world units, the leader first. */
export function guardianSpots(site, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const [dx, dz] = SPOTS[i % SPOTS.length];
    out.push({ x: site.x + dx, z: site.z + dz });
  }
  return out;
}

/**
 * The watch, over `deps`: { player() -> {x, y, z}, spawn(x, z, type, y, opts) -> id | null (the door), mobs() -> live
 * mobs, rng, chunkSize, built(x, z) -> whether the room the hash puts there was made }. `tick()` runs once a second; it
 * returns how many guardians stood this tick.
 */
export function makeDungeonGuardians({ player, spawn, mobs, rng = Math.random, chunkSize = 16, built = () => true }) {
  const cleared = new Set();
  let queue = []; // { x, z, member, tier, group }, leader first, room by room
  let serial = 0;

  const elitesAlive = () => {
    let n = 0;
    for (const e of mobs()) if (e.health > 0 && e.elite) n++;
    return n;
  };

  const guard = (site) => {
    cleared.add(keyOf(site));
    const tier = zoneTier(site.x, site.z);
    const group = pickEncounter({ context: 'dungeon', zoneTier: tier, rng, elitesAlive: elitesAlive() });
    if (!group) return;
    serial += 1;
    const tag = `${group.id}#d${serial}`;
    const spots = guardianSpots(site, group.members.length);
    group.members.forEach((member, i) => queue.push({ ...spots[i], member, tier, group: tag }));
  };

  function tick() {
    const at = player();
    if (at) {
      const site = dungeonSiteNear(at.x, at.z, chunkSize);
      if (guardiansDue(at, site, cleared) && built(site.x, site.z)) guard(site);
    }
    let stood = 0;
    while (queue.length) {
      const { x, z, member, tier, group } = queue[0];
      let added = null;
      const id = spawn(x, z, member.type, DUNGEON_FLOOR_Y, {
        source: 'dungeon', group, tag: member.elite ? { elite: member.elite } : undefined, onAdd: (m) => { added = m; },
      });
      // The door refused: the budget or the cap. The rest wait their turn, in order, for a later second.
      if (id == null) break;
      queue.shift();
      if (added) {
        const stats = scaledStats(member.type, tier, member.elite);
        added.health = stats.health;
        added.maxHealth = stats.health;
        added.damage = stats.damage;
      }
      stood += 1;
    }
    return stood;
  }

  return {
    tick,
    /** @internal how many guardians wait for the door, for tests. */
    get waiting() { return queue.length; },
  };
}
