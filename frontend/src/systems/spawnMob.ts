// spawnMob.js — the one door a mob enters the world by (W3-A N2, encounters-siege plan Moves B and C).
//
// SpawnerSystem publishes the spawnMob this makes on the store. A caller that names a source (ambient, boot, siege,
// kindle, dungeon, shrine) is a game spawn and meets four rules; a caller that names none is a dev, test or fixture
// placement and meets none, because those stage a scene on purpose.
// - One budget: at most SPAWNS_PER_SECOND game spawns a second, whatever their source, so a siege and the refill can
//   never stack into a spike. The boot ring is the exception: it fills an empty world once, bounded by the cap.
// - The cap: a game spawn never takes the live count past siegeParams' maxMobs at the player's zone tier. A room's
//   guardians (`dungeon`) may stand up to ROOM_HEADROOM past it: the ambient refill fills the cap while the player digs
//   down, and a guardian refused at a full cap left the sealed room empty (dungeon-guardians e2e, 11 mobs at its door).
// - The ward: a natural spawn (ambient, boot) never puts a hostile within a lit light's ward (game/lights.js); the
//   siege and the kindle are the night's own and are admitted.
// - The kindle window: while the Hearth is cold (a fresh profile before its kindle, W3-A D2), a natural spawn places
//   only passives within KINDLE_CALM_M of the brazier, so the first minute is the first fight's own
//   (the `kindle` source).
// - A mission's guardians (`mission`), the first fight (`kindle`, night/firstFight.js) and a legendary on its walk (`legend`,
//   creatures/legendWalk.ts) are placed whole, past the budget and the cap: a boss refused is a door that never opens.
// - None stands on the bed of the sea or a lake: a siege once shot at a ship out of the water.
// Each game spawn is written to a 64-entry log (`recent()`), which the e2e and the lookbook seam read. It returns the
// new mob's id, which starts at 1 so it is always truthy, or null.
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import type { GameState, SpawnOptions } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import type { Rng } from '../game/simRandom.ts';
import { MOB_TYPES, mobEntity } from '../game/mobTypes.ts';
import { siegeParams } from '../game/dayNight.ts';
import { zoneTier } from '../world/zoneTier.ts';
import { weightedPick } from '../game/spawnWeights.ts';
import { whaleCalm } from '../missions/secrets/whaleHere.ts';
import { seaCalm } from '../sea/seaCalm.ts';
import { onGiantsIsle } from '../sea/seaHere.js';
import { landTop, riftCalmHere } from '../missions/rift/here.ts';
import { surfaceBlockAt } from '../world/climate.js';
import { net } from '../net/role.ts';
import { spawnGroundAt } from '../game/mobFloor.ts';
import { litLights, isWarded } from '../game/lights.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';

export const SPAWNS_PER_SECOND = 3;
/** Around a cold Hearth, and a burning one by day, no natural hostile nearer than this, metres from the brazier. */
export const KINDLE_CALM_M = 32;

/**
 * Whether the Hearth's calm holds. A kindled Hearth by day keeps it: only the 16 m ward is left at night, and lighting the
 * fire must not let the day's hostiles in closer than the cold one did (J1 on 7210811e: a skeleton placed 28 m off the
 * lit brazier shot the player at home through the first day, five deaths before the horn). A doused one keeps nothing.
 */
export function homeCalm({ hearthLit, hearthFlame, isDay }: Pick<GameState, 'hearthLit' | 'hearthFlame' | 'isDay'>): boolean {
  return hearthLit === false || (hearthLit === true && isDay === true && hearthFlame > 0);
}
const LOG_SIZE = 64;
/** Who asks for a mob. */
export type SpawnSource = 'ambient' | 'boot' | 'siege' | 'kindle' | 'dungeon' | 'shrine' | 'mission' | 'legend';
const NATURAL: ReadonlySet<SpawnSource | null> = new Set<SpawnSource>(['ambient', 'boot']);
const UNBUDGETED: ReadonlySet<SpawnSource> = new Set<SpawnSource>(['boot', 'mission', 'kindle', 'legend']);
/** Who is placed where a mission or a sealed room has made a floor, whatever the land over it is. */
const INDOORS: ReadonlySet<SpawnSource> = new Set<SpawnSource>(['mission', 'dungeon']);
/** How far past the cap a room's guardians may stand: one room's largest group (night/dungeonGuardians.js SPOTS). */
export const ROOM_HEADROOM = 8;

export interface SpawnDeps {
  getState: () => GameState;
  /** Enters an entity into the world. */
  add: (mob: Mob) => void;
  /** The mobs alive now. */
  liveCount: () => number;
  /** Where the player's body is. */
  player: () => Flat;
  /** Milliseconds. */
  now?: () => number;
  /** The run's own dice (game/simRandom.ts), as for all that has one: with the page's, `?seed=` would not play a night again. */
  rng: Rng;
  /** The lights that keep monsters off. */
  lights?: typeof litLights;
  /** Added to every id: friends' browsers each take a range (net/). */
  idBase?: () => number;
}

export function makeSpawnMob({ getState, add, liveCount, player, now = () => performance.now(), rng, lights = litLights, idBase = () => 0 }: SpawnDeps) {
  let nextId = 1;
  let tokens = SPAWNS_PER_SECOND;
  let filledAt: number | null = null;
  const log: { t: number; source: SpawnSource; group: string | number | null; id: number; type: string; x: number; z: number; elite: string | null; tier: number; isDay: boolean }[] = [];

  const refill = () => {
    const t = now();
    if (filledAt !== null) tokens = Math.min(SPAWNS_PER_SECOND, tokens + ((t - filledAt) / 1000) * SPAWNS_PER_SECOND);
    filledAt = t;
  };

  /** Where a sourced spawn is refused before any ground is probed: the budget and the cap. */
  const refusedUpFront = (source: SpawnSource, store: GameState, tag?: SpawnOptions['tag']) => {
    if (!UNBUDGETED.has(source)) {
      refill();
      if (tokens < 1) return true;
    }
    // A mission's own few, for a player who has come for them (missions/), a new player's first fight, a legendary, and the one whose fall ends the night.
    if (source === 'mission' || source === 'kindle' || source === 'legend' || tag?.siegeRole === 'captain') return false;
    const p = player();
    const tier = zoneTier(p.x, p.z);
    const { maxMobs } = siegeParams(store.isDay ? 0 : store.nightCount, tier);
    return liveCount() >= maxMobs + (source === 'dungeon' ? ROOM_HEADROOM : 0);
  };

  // The creature roster is placed by the lands of the column (game/creatures.js), ahead of the generic pick, which never
  // rolls a creature (their weight is 0). The pick is on the store once the creature chunk is in
  // (creatures/creatureChunk.js); before then only the generic pick runs.
  const pickCreature = (store: GameState, x: number, z: number): string | null => store.creatureSpawn?.({
    biome: surfaceBlockAt(x, z).biome, isDay: store.isDay, rolls: [rng(), rng()],
  }) ?? null;

  const pickType = (store: GameState, x: number, z: number): string | null => {
    const creature = pickCreature(store, x, z);
    if (creature) return creature;
    // At night the hostile bias ramps with nightCount and the spawn point's zone tier (siegeParams); a weighted pick,
    // so a 220 hp brute does not roll like a husk.
    // Until the night chunk's encounter table is in, the refill picks alone; it keeps the table's tier floor, so the
    // first seconds of a game cannot stand a brute beside the Hearth.
    const tier = zoneTier(x, z);
    const keys = Object.keys(MOB_TYPES).filter((k) => (MOB_TYPES[k].minTier ?? 0) <= tier);
    const entriesFor = (ks: string[]) => ks.map((k) => [k, MOB_TYPES[k].weight ?? 1] as const);
    if (!store.isDay && rng() < siegeParams(store.nightCount, tier).hostileChance) {
      return weightedPick(entriesFor(keys.filter((k) => !MOB_TYPES[k].passive)), rng());
    }
    return weightedPick(entriesFor(keys), rng());
  };

  /** Whether a natural source (ambient, boot) is kept from standing a hostile at (x, z): a lit light's ward, or the
   *  calm round the Hearth, held while it is cold and by day while it burns, or the pirate sea and its cove (sea/seaCalm.ts). The siege and the kindle are the night's
   *  own and are never kept out. */
  const wardedFromNature = (store: GameState, x: number, z: number, source: SpawnSource | null) => NATURAL.has(source)
    && (isWarded(x, z, lights(store)) || seaCalm(x, z)
      || (homeCalm(store) && Math.hypot(x - HEARTH_BRAZIER.x, z - HEARTH_BRAZIER.z) < KINDLE_CALM_M));

  /**
   * Place a mob at (x, z): of `forceType`, else picked; at `explicitY`, else on the ground. `opts.tag` is merged onto it
   * before it enters the world, `opts.onAdd(entity)` hears it, and `opts.source` makes it a game spawn (`opts.group`
   * names its group in the log). With `opts.creatureOnly` it places only what the creature roster picks here, if
   * anything. Returns its id, or null.
   */
  function spawnMob(x: number, z: number, forceType: string | null = null, explicitY: number | null = null, opts: SpawnOptions | null = null): number | null {
    const store = getState();
    const source = opts?.source ?? null;
    if (source && refusedUpFront(source, store, opts?.tag)) return null;
    if (source && source !== 'mission' && onGiantsIsle(x, z)) return null;
    if (NATURAL.has(source) && (riftCalmHere(x, z) || whaleCalm(x, z)) || source && !INDOORS.has(source) && surfaceBlockAt(x, z).isWater) return null;
    const creature = opts?.creatureOnly ? pickCreature(store, x, z) : null;
    if (opts?.creatureOnly && !creature) return null;
    let y = explicitY;
    if (y === null) {
      if (!store.getMobGroundLevel) return null;
      // Ground only: never on or under a canopy, a roof or a bridge (R7.9b; game/mobFloor.js).
      y = spawnGroundAt(store.getMobFloor, landTop(store.getMobGroundLevel, store.getMobFloor), x, z);
      // Beside a friend, past the ground loaded here: at the land's own height, and theirs to walk within the second.
      if ((y === null || Number.isNaN(y)) && net.groundFor?.(x, z)) { const s = surfaceBlockAt(x, z); y = s.isWater ? null : s.surfaceY + 1; }
      if (y === null || Number.isNaN(y)) return null;
    }
    const type = forceType || creature || pickType(store, x, z);
    const config = type && MOB_TYPES[type];
    if (!config) return null; // an unknown key spawns nothing, rather than an undefined mob (a NaN cascade)
    if (source && !config.passive && wardedFromNature(store, x, z, source)) return null;
    // Explicit-Y placement (the lookbook's, a spec's) faces the mob toward +Z, so the camera posed on the +Z side sees
    // its front; game spawns face anywhere.
    const mob = mobEntity(type, idBase() + nextId++, new THREE.Vector3(x, y + 0.5, z),
      explicitY !== null ? 0 : rng() * Math.PI * 2, rng() * 3);
    if (opts?.tag) Object.assign(mob, opts.tag);
    // The Hearth's calm turns only the day's own hostiles away (night/hearthCalm.js), never the night's.
    if (NATURAL.has(source)) mob.natural = true;
    add(mob);
    opts?.onAdd?.(mob);
    if (source) {
      if (!UNBUDGETED.has(source)) tokens -= 1;
      log.push({ t: now(), source, group: opts?.group ?? null, id: mob.id, type, x, z, elite: mob.elite ?? null, tier: zoneTier(x, z), isDay: !!store.isDay });
      if (log.length > LOG_SIZE) log.shift();
    }
    return mob.id;
  }

  /**
   * The door's verdict on a hostile at (x, z) for `source`, placing nothing and spending no budget: [x, z] when a game
   * spawn there would stand a hostile (ground under it, a hostile picked as the door picks, and not kept out by the
   * ward or the kindle calm), else null. The budget and the cap are left out because they say when, not where. The DEV
   * hook ambientAttempts reads it (systems/SpawnerSystem.jsx), so beat (g) reads the ward the door applies.
   */
  function hostileAt(x: number, z: number, source: SpawnSource = 'ambient'): [number, number] | null {
    const store = getState();
    if (!store.getMobGroundLevel) return null;
    const y = spawnGroundAt(store.getMobFloor, landTop(store.getMobGroundLevel, store.getMobFloor), x, z);
    if (y === null || Number.isNaN(y)) return null;
    const type = pickCreature(store, x, z) || pickType(store, x, z);
    const config = type && MOB_TYPES[type];
    if (!config || config.passive || wardedFromNature(store, x, z, source)) return null;
    return [x, z];
  }

  return {
    spawnMob,
    hostileAt,
    /** An id from the same series, for an entity placed another way (the hub NPCs). */
    takeId: () => idBase() + nextId++,
    /** The last 64 game spawns, oldest first. */
    recent: () => log.slice(),
  };
}
