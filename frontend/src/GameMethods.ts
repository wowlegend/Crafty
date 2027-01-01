/**
 * What one system asks another to do inside a frame, without React and without the store. A system installs its own when it
 * mounts, so before that, and in a test, a method is missing: every one is optional.
 */
import type { Rarity } from './game/weapons.ts';
import type { PlayerId } from './net/messages.ts';
import type { Ways } from './net/ways.ts';
import type { Weapon } from './game/weapons.ts';
import type { Line } from './i18n/i18n.ts';
import type { Color } from 'three';
import type { CrateMade, EntityId, LootDrop, Mob } from './ecs/entity.ts';
import type { ChestKind } from './drops/chestFind.ts';
import type { Rng } from './game/simRandom.ts';
import type { RelicName } from './game/relics.ts';
import type { ItemName } from './data/items.ts';
import type { BuildHit, MissionDoor } from './missions/types.ts';
import type { PowersDoor } from './powers/PowersRig.tsx';
import type { Scatter } from './scatter/scatter.ts';
import type { Load } from './game/vigil.ts';
import type { ShipDoor } from './ship/ship.ts';
import type { LordDoor } from './night/lords/run.ts';
import type { Flat, Place, Point, SavedSpot, Triple } from './types/place.ts';
import type { createCellEdits } from './world/cellEdits.js';
import type { FelledTree } from './world/landMessages.ts';
import type { createPlacedCellColliders } from './world/placedCellColliders.js';

/** What a blow is made of: the colour it bursts in, and what it does to what it hits (CombatSystem.tsx damageMob). */
export const DAMAGE_KINDS = ['physical', 'fireball', 'iceball', 'lightning', 'arcane'] as const;
export type DamageKind = (typeof DAMAGE_KINDS)[number];
/** Who is behind a blow: only the player's own pay XP and count for their quests (combat/damageSource.ts). */
export type DamageSource = 'player' | 'player-blade' | 'player-dot' | 'ally' | 'friend' | 'hazard';
/** What of a blow only the page that struck it can tell (net/mobSync.ts), for whoever runs the monster has no more than what is left of it. `great`: to a
 *  lord, it was a great one by the striker's own light blow; to a shield, it broke it. Left out by a page of before, and asked of the damage then.
 *  `wanted`: they would have this creature, so that it is beaten and not killed (game/spare.ts). */
export interface Judged { great?: boolean; wanted?: boolean }
export type Power = 'toll' | 'mirror' | 'glider' | 'hook';
export type Tint = string | number | Color;

interface Methods {
  /** Whether a creature of the squad is there for somebody beside the player to play (pets/playedCreature.ts). */
  playable(): boolean;
  /** The creature that carries a friend: its type and where it stands under them; null where nothing of the squad does (pets/creatureRide.ts). */
  underRider(f: { x: number; y: number; z: number; ways: Ways }): { type: string; x: number; y: number; z: number } | null;
  // systems/CombatSystem.tsx
  /** The mob it hurt, the dragon's combat record for the dragon, or null when the blow did nothing. `seeps`: nothing struck it, it burns or
   *  freezes: it takes the hurt and shows no blow. `told`: it was struck on another page, which has judged what the monster wears. */
  damageMob(id: EntityId, damage?: number, type?: DamageKind, source?: DamageSource, seeps?: boolean, told?: Judged): { id?: EntityId; health: number } | null;
  /** Its death as this browser shows and pays it. */
  killMob(mob: Mob, source?: DamageSource): void;
  captureMob(id: EntityId): Mob | null;
  /** One that splits fell on the page of a friend who ran it: the leader stands its two up all the same (systems/traitFight.ts). Their ids. */
  comesApart(mob: Mob): number[];
  /** Fire of the player's touches it, as the powers' own does (powers/states.ts): it burns, or what it holds answers. `amount` is how much fire
   *  that is, 1 what a man's body takes in at once. */
  burnMob(e: Mob, amount?: number): void;
  /** A great one's balance is gone (game/greatOnes.ts): it is heard and felt. */
  toppled(mob: Mob): void;
  /** A plate of the dragon's hide goes (dragon/encounter.ts, which comes with the title and so knows no three), or of a lord's. */
  dragonPlate(now: number): void;
  plateCracks(mob: Mob, now: number): void;
  /** Puts a relic just picked up where it does the most (arms/relicPowers.ts): false when it is not up yet. */
  takeRelic(name: string): boolean;
  /** Lets a beast form's own power go (arms/beastPower.ts): false while the last one rests. */
  beastPower(form: string, dealt: number, camera: unknown): boolean;
  /** The nearest mob a shot at `pos` hits. */
  checkMobCollision(pos: Point, range?: number): Mob | null;
  checkMobsInMeleeCone(playerPos: Point, lookDir: Point, range?: number, angleRad?: number): Mob[];

  // systems/_npcShared.ts, SimpleExperienceSystem.tsx
  spawnLootDrop(item: ItemName, xp: number, pos: Triple | null, wait?: number): void;
  grantXP(amount: number, reason?: string): void;

  // night/night.ts, which comes a moment after the land: a weapon crate out of what stands at `at`, `wait` seconds from now; and the relic the next one is
  dropCrate(at: Triple, wait?: number, made?: CrateMade, how?: { away?: Flat; least?: Rarity; plus?: number }): void;
  nextRelic(roll: number): RelicName;

  // drops/useTreasureChests.ts: a blade comes round from (x, z) along `yaw`: a chest in its way is opened by it, and what only looks like one is struck
  strikeChest(x: number, z: number, yaw: number): void;
  /** A blow from (x, z) the way `yaw` on the weapon crates there; the one to be struck from where the player stands; and the bag's laid out before them, how many (night/crateBreak.ts). */
  strikeCrates(x: number, z: number, yaw: number, reach?: number): void;
  crateNear(calm?: boolean): LootDrop | null;
  layCrates(): number;
  /** A friend's blow on a crate of theirs, for this page to show. */
  friendCrate(of: PlayerId, at: Point, spin: number, n: number, weapon: Weapon, made?: CrateMade): void;

  // SimplifiedNPCSystem.tsx: words and bursts over the world
  spawnPerfectText(position: Point): void;

  // drops/DropsView.tsx: a thing is in the bag, a wisp is in, a monster gives up its light as it falls
  spawnLootPop(position: Point, color: Tint): void;
  spawnWispPop(position: Point): void;
  spawnDeathFx(body: { position: Point; bodyTop?: number; type?: string; isAlly?: boolean; passive?: boolean; mission?: unknown }): void;
  /** Lets what a chest of `kind` holds out at `at` (drops/pour.ts), and says which things. */
  pour(kind: ChestKind, at: Triple, roll: Rng, wait: number, banked?: boolean): ItemName[];

  // scatter/ScatterView.tsx: dust, water thrown up, and what a block falls into
  scatter: Scatter;

  // render/TreeField.tsx: a blow that lands on the tree at (x, z), driving it along (dx, dz), and a tree that comes down that way
  trees: { strike(x: number, z: number, dx: number, dz: number): void; brush(x: number, z: number, dx: number, dz: number): void; fell(tree: FelledTree, dx: number, dz: number): void };

  // world/Terrain.tsx
  /** The colliders of cells placed since the last physics step, which a sweep cannot see yet. */
  placedCells: ReturnType<typeof createPlacedCellColliders>;
  editCells: ReturnType<typeof createCellEdits>['request'];
  castBuildRay(): BuildHit;
  /** The ground or a build along a ray, never the player: how far, or null. */
  castWorldRay(origin: Point, dir: Point, maxToi: number): { toi: number } | null;
  /** How far from `a` a house, an arch or a tower stands on the way to `b`, or null: the land's own index does not know them. */
  wallBetween(a: Point, b: Point): number | null;
  terrainVerbs: { mine(hit: BuildHit): void; place(hit: BuildHit): void; open(hit: BuildHit): void };

  /** ui/useNotices.ts: a line of news or something just won is up, for the player to read. */
  telling(): boolean;

  /** powers/stones/stones.ts: a rune's stone that a press of Talk would take. */
  stones: { here(): boolean; take(): boolean };
  // powers/PowersRig.tsx: the elements, the runes and the Heart. Missing until its chunk is in, and then a blow is a blow.
  powers: PowersDoor;
  /** The body throws a spell, `move` its clip's name (motion/casts.ts), and the view feels it (player/Player.tsx). */
  castPose(move: string): void;
  /** Send the player's own body up or down at once, metres a second (player/footing.ts). */
  loft(speed: number): void;
  /** Turn into the beast, as holding the roar's key does: false when the fire does not pay for it. */
  roar(): boolean;
  /** The beast that is worn stays for at least `sec` more. */
  feedForm(sec: number): void;
  /** Put the player's body, and its collider with it, at `p`: a power carries it. */
  carry(p: Point): void;
  /** Where a player who fell at `fell` will rise, or null for home (player/place.ts). */
  wakesAt(fell: Point): SavedSpot | null;

  // systems/MobHazardSystem.tsx
  /** Plays the monsters' marks and fire on by `ms`, for a look at one moment of them (render/lookbookSeam.ts). */
  runHazards(ms: number): void;

  // missions/missions.ts
  mission: MissionDoor;
  /** A blow of the player's own landed: once a swing, on the first it reached (missions/rift/run.ts). */
  blowLanded(mob: Mob): void;
  /** A thing picked up in the Ember Rift, told with the rest of its wave (missions/rift/run.ts). */
  riftLoot(item: ItemName): void;
  hasPower(name: Power): boolean;

  // player/borne.ts: a friend on this player's shoulders, or this player on a friend's
  shoulders: {
    /** The line for what `use` would do, and with whom, or null. */
    offer(): { line: Line; who?: string } | null;
    /** They have somebody up, or are up themselves. */
    full(): boolean;
    /** They have somebody up. */
    bears(): boolean;
    /** The talk key: take the friend beside them up, set them down, or get off. False when there is nobody. */
    use(): boolean;
    /** They hang, climb, fly or wear another body, so nobody takes them up. */
    busy(): boolean;
    /** A blow with a friend up there is a throw: true when it was one. */
    throws(): boolean;
    /** What a friend up there leaves of the walk, 0 to 1. */
    walk(): number;
  };
  // vigil/run.ts: what is carried to a fire that is held, and thrown. Missing in a world that tells the story
  vigil: {
    /** The talk key: pick up what lies here, or put down what is in hand. False when there is neither. */
    use(): boolean;
    /** The line for what `use` would do, or null. */
    offer(): Line | null;
    /** A blow with full hands is a throw: true when it was one. */
    throws(): boolean;
    /** What this player has in hand for the fire. */
    hand(): Load | null;
    /** What the load leaves of the walk, 0 to 1. */
    walk(): number;
    /** This player felled a tree that stood at `at`. */
    felled(tree: FelledTree): void;
  };

  // night/lords/run.ts: whoever ends the night, and what a blow does to it
  lords: LordDoor;
  // arms/lordGifts.ts: what a lord's gift leaves of a wound, and whether it keeps its wearer from a fall
  gifts: { bears(wound: number, source: string, from: Place | null): number; catches(): boolean; parried(from: Flat | null): void };

  // ship/ship.ts
  ship: ShipDoor;

  // fishing/fishing.ts
  fishing: {
    press(): boolean;
    release(): void;
    /** The use key's or the prompt's: false when there was nothing to do with a rod here. */
    use(): boolean;
    /** The line is in the water, and has the hands. */
    out(): boolean;
    /** Whether the player looks down at water that a cast would reach. */
    eyed(): boolean;
    step(dt: number): void;
  };
}

export const GameMethods: Partial<Methods> = {};

