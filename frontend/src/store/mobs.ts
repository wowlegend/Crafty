// mobs.ts: the monsters and the creatures the player keeps: what places them, what is known of them, and who is bound. The bodies are in
// ecs/world.ts.
import type { ArrowShot } from '../game/enemyProjectiles.ts';
import { EMPTY_GUIDE, noteInGuide } from '../game/fieldGuide.ts';
import type { Pup } from '../pets/pup.ts';
import type { Flat, Triple } from '../types/place.ts';
import type { Ally, Element, GroupOptions, Published, SetState, Slice, SpawnOptions } from './gameState.ts';

export interface MobsFields {
  squad: Ally[];
  /** The storm pup, or null before its mission gave it. */
  pup: Pup | null;
  /** Stands a group from the encounter table at (x, z): how many stood, or null when none did (night/groupPlacement.js). */
  ambientGroups: { place: (x: number, z: number, options: GroupOptions) => number | null } | null;
  /** Stands a mob at (x, z), on the ground unless told a height; its id, or null where nothing would take it. */
  spawnMob: Published<(x: number, z: number, type?: string | null, y?: number | null, options?: SpawnOptions | null) => number | null>;
  recentSpawns: Published<() => { t: number; source: string; group: string | number | null; id: number; type: string; x: number; z: number; elite: string | null; tier: number; isDay: boolean }[]>;
  /** An archer at `from`, a mob's place, looses at `at`: false when solid ground stands in the way or the air is full of arrows. */
  spawnEnemyProjectile: Published<(from: Triple, at: Triple, shot?: ArrowShot) => boolean>;
  /** Whether an arrow from there would get to there. */
  arrowFlies: Published<(from: Triple, at: Triple) => boolean>;
  /** The creature that turns up here now, or null; the roster's chunk brings these four. */
  creatureSpawn: Published<(at: { biome: string; isDay: boolean; rolls: [number, number] }) => string | null>;
  creatureSkillStep: Published<() => void>;
  /** Once a second, with the player at this browser: brings a legendary by (creatures/legendWalk.ts). */
  legendWalk: Published<(here: Flat) => void>;
  /** The colour a form of this element burns with while its legendary is bound. */
  legendCrest: Published<(element: Element, bound: string[] | undefined) => string | null>;
}
export interface MobsTakes {
  noteCreatures: [seen: string[], bound: string[]];
}

export const mobs = (set: SetState) => ({
  // The spawner's, null until it mounts; `recentSpawns` is its last 64 (systems/spawnMob.ts).
  spawnMob: null,
  recentSpawns: null,
  // Stands a whole group (night/groupPlacement.ts), once the night's chunk is in.
  ambientGroups: null,
  // systems/EnemyProjectileSystem.tsx
  spawnEnemyProjectile: null,
  arrowFlies: null,
  // How many hunt the player, 0 to 3, or 4 with a boss among them, a while after the last (audio/musicScene.ts).
  fightSize: 0,

  // The bound squad as the save keeps it, one { type } a creature (game/squadRoster.ts). world/squadPersistence.ts writes it at every bind,
  // fusion and release, and makes the bodies from it as a world loads.
  squad: [],
  // What this world has seen and bound (game/fieldGuide.ts).
  fieldGuide: EMPTY_GUIDE,
  noteCreatures: (seen, bound) => set((s) => {
    const fieldGuide = noteInGuide(s.fieldGuide, seen, bound);
    return fieldGuide === s.fieldGuide ? s : { fieldGuide };
  }),
  // The storm pup (pets/pup.ts), or null before its mission gave it.
  pup: null,

  // The creatures' chunk (creatures/creatureChunk.ts): which one turns up, the squad's skills, a bound legend's crest on the beast.
  creatureSpawn: null,
  creatureSkillStep: null,
  legendWalk: null,
  legendCrest: null,
  creaturesReady: false,
}) satisfies Slice;
