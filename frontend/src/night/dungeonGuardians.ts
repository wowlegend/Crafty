// dungeonGuardians.js — the cobblestone rooms are guarded (W3-A N9, encounters-siege plan Move G).
//
// The worker stamps a room in 2.5% of chunks (world/dungeonStamp.js isDungeonChunk), sealed stone with an altar, and
// nothing was ever in one. Once a second the watch asks for the room round the player; within GUARD_RADIUS_M of its
// centre and below GUARD_BELOW_Y it draws the `dungeon` context's group (night/encounters.js) and stands it on the
// room's floor, so the guardians are in place while the player is still digging toward the room. A guardian slain or
// bound is gone for the session; one the world drops behind players who went off stands at its post again when they return.
// With the last of them gone the room is won, for good (night/roomPrize.ts), and nothing stands in it again.
//
// Guardians spawn out of sight, past the [28, 85] m visible-safe band the open-air spawns keep: the room is sealed
// stone, so they cannot be seen arriving. They go through the spawn door (systems/spawnMob.js) as source 'dungeon', so
// they spend the shared budget and stand at most one room's group past the cap (the refill may have filled it while the
// player dug down): one the door refuses is asked for again, in order, each second somebody is near.
// No march anchor holds them: the walls do, and an anchor would cost each a floor grid on every AI tick.
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { Rng } from '../game/simRandom.ts';
import type { Flat, Point } from '../types/place.ts';
import { pickEncounter, scaledStats, type GroupMember } from './encounters.ts';
import type { Spawn } from './groupPlacement.ts';
import { dungeonSiteNear, DUNGEON_FLOOR_Y } from '../world/dungeonStamp.js';
import { zoneTier } from '../world/zoneTier.ts';
import { worldNow } from '../game/worldClock.ts';

/** A sealed room: its chunk, and its altar's centre. */
interface Site extends Flat { cx: number; cz: number }
/** Where a guardian stands: who stands there now, and whether it is gone for good. */
interface Post extends Flat { member: GroupMember; tier: number; group: string; id: EntityId | null; gone: boolean }
/** A room's posts, leader first, and the world time somebody was last in it. */
interface Room { posts: Post[]; at: number }

/** Horizontal reach, metres from the room's centre, at which its guardians are placed: outside its 13 m walls. */
export const GUARD_RADIUS_M = 20;
/** A room looked at this lately has somebody in it still, ms. */
const WATCHED_MS = 2500;
/** Below this height the player is underground enough to be heading for a room; the room's floor is at 13. */
export const GUARD_BELOW_Y = 26;

// Where guardians stand, in blocks from the altar's centre: off the 3x3 altar (a step of 2 or more on one axis) and
// inside the pillars at the room's corners (at most 4 on each axis).
const SPOTS = Object.freeze<[dx: number, dz: number][]>([[3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [3, -3], [-3, 3]]);

export const keyOf = (site: Pick<Site, 'cx' | 'cz'>) => `${site.cx},${site.cz}`;

/** Whether `site`'s guardians are due for a player at `at`: near enough, and deep enough. */
export function guardiansDue(at: Point, site: Site): boolean {
  return at.y < GUARD_BELOW_Y && Math.hypot(at.x - site.x, at.z - site.z) <= GUARD_RADIUS_M;
}

/** Where `n` guardians stand in `site`'s room, in world units, the leader first. */
export function guardianSpots(site: Flat, n: number): Flat[] {
  const out: Flat[] = [];
  for (let i = 0; i < n; i++) {
    const [dx, dz] = SPOTS[i % SPOTS.length];
    out.push({ x: site.x + dx, z: site.z + dz });
  }
  return out;
}

export interface GuardianDeps {
  player: () => Point | null | undefined;
  spawn: Spawn;
  mobs: () => Iterable<Mob>;
  rng?: Rng;
  chunkSize?: number;
  now?: () => number;
  /** Whether the room the hash puts there was made. */
  built?: (x: number, z: number) => boolean;
  /** Whether a mob that is not among `mobs` lives still, in a friend's browser. */
  runs?: (id: EntityId) => boolean;
  won?: (site: Site) => boolean;
  /** The last of a room's guardians is gone. */
  win?: (site: Site) => void;
}

/** The watch. `tick()` runs once a second; it returns how many guardians stood this tick. `kill(mob)` hears every mob slain. */
export function makeDungeonGuardians({ player, spawn, mobs, rng = Math.random, chunkSize = 16, now = worldNow, built = () => true, runs = () => false, won = () => false, win }: GuardianDeps) {
  const rooms = new Map<string, Room>();

  const draw = (site: Site): Room => {
    let elitesAlive = 0;
    for (const e of mobs()) if (e.health > 0 && e.elite) elitesAlive++;
    const tier = zoneTier(site.x, site.z);
    const group = pickEncounter({ context: 'dungeon', zoneTier: tier, rng, elitesAlive });
    const spots = guardianSpots(site, group?.members.length ?? 0);
    const posts = spots.map((at, i) => ({ ...at, member: group!.members[i], tier, group: `${group!.id}#d${rooms.size + 1}`, id: null, gone: false }));
    const room = { posts, at: -Infinity };
    rooms.set(keyOf(site), room);
    return room;
  };

  function tick() {
    const at = player();
    const site: Site | null = at ? dungeonSiteNear(at.x, at.z, chunkSize) : null;
    if (!at || !site || !guardiansDue(at, site) || won(site) || !built(site.x, site.z)) return 0;
    const room = rooms.get(keyOf(site)) ?? draw(site);
    const watched = now() - room.at < WATCHED_MS;
    room.at = now();
    const standing = new Set<EntityId | null>();
    for (const e of mobs()) if (e.health > 0) standing.add(e.id);
    for (const post of room.posts) {
      if (post.id === null || standing.has(post.id) || runs(post.id)) continue;
      // One gone from under their eyes was not dropped by the world: it was slain or bound.
      if (watched) post.gone = true; else post.id = null;
    }
    if (room.posts.length && room.posts.every((post) => post.gone)) { win?.(site); return 0; }
    let stood = 0;
    for (const post of room.posts) {
      if (post.gone || post.id !== null) continue;
      const { x, z, member, tier, group } = post;
      const stats = scaledStats(member.type, tier, member.elite);
      const id = spawn(x, z, member.type, DUNGEON_FLOOR_Y, {
        source: 'dungeon', group, tag: member.elite ? { elite: member.elite } : undefined,
        onAdd: (m) => { m.health = stats.health; m.maxHealth = stats.health; m.damage = stats.damage; },
      });
      // The door refused: the budget or the cap.
      if (id == null) break;
      post.id = id;
      stood += 1;
    }
    return stood;
  }

  return {
    tick,
    kill(mob: Pick<Mob, 'id'> | null | undefined) {
      for (const { posts } of rooms.values()) for (const post of posts) if (mob && post.id === mob.id) post.gone = true;
    },
    /** Another world was loaded: its rooms are not these. */
    reset() { rooms.clear(); },
  };
}
