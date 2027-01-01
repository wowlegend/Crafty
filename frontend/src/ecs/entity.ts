/**
 * What stands in the world: monsters, the player's squad, the hub's people, and what a kill drops. A field a monster may carry
 * is named here, with the clock it runs on: `now` is performance.now, `world` is worldNow (game/worldClock.js), which stops
 * with the game.
 */
import type { Rarity } from '../game/weapons.ts';
import type { PlayerId } from '../net/messages.ts';
import type { CRATES_MADE, CrateHeld } from '../game/crates.ts';
import type { Camera, Vector3 } from 'three';
import type { ItemName } from '../data/items.ts';
import type { Affix, Trait } from '../game/traits.ts';
import type { EliteRank } from '../game/eliteRank.ts';
import type { Flat, Point, Triple } from '../types/place.ts';
import type { Line } from '../i18n/i18n.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import type { DamageKind } from '../GameMethods.ts';

export type EntityId = number | string;

/** What a mission marks its monsters with; the mark crosses to a friend's browser (net/mobSync.js). */
type Marks = { [mark: `quest${string}` | `mission${string}`]: string | number | boolean | undefined };

/** What every body has, whoever it fights for. */
interface Body extends Marks {
  id: EntityId;
  /** A key of MOB_TYPES (game/mobTypes.js), a hybrid's id, or 'villager'. */
  type: string;
  /** Its feet. */
  position: Vector3;
  rotation: number;
  color: string;
  health: number;
  maxHealth: number;
  speed: number;
  damage: number;
  isAggro: boolean;
  isMoving: boolean;
  /** Last struck, now. */
  lastHit: number;
  /** A shove it has yet to take: game/shove.ts moves it a set distance per unit and clears it. */
  knockback: Triple | null;
  /** The rest of a struck body's slide, in metres, `hard` where a wall would hurt it; its hop, from `at`; and when a wall last did (game/mobSlide.ts). */
  slide?: { x: number; z: number; hard?: boolean } | null;
  slammedAt?: number;
  toss?: { at: number; h: number; ms: number };
  /** It is becoming the next of its line, or has just become it (game/growing.ts). */
  change?: import('../game/growing.ts').Change;

  // Which list it is on: one of these three, never two (ecs/world.ts)
  isMob?: boolean;
  isAlly?: boolean;
  isCompanion?: boolean;
  /** The player's own, at home in the village (pets/homeCreatures.ts). */
  isResident?: boolean;

  // How it looks
  /** The rank of an elite, or none. */
  elite?: EliteRank | null;
  legMode?: string;
  /** The type whose body it is drawn with, where that is not its own. */
  baseType?: string;
  bodySize?: Triple;
  /** Born under falling stars: its colours are turned (game/starlit.ts). */
  starlit?: boolean;
  headSize?: Triple;
  /** Drawn at its exact place this frame, not eased to it. */
  snapSync?: boolean;
  /** Set down in another place then, world: a word on it from before says where it was (game/mobStateSync.ts). */
  setDownAt?: number;
  /** Its death's dissolve ends then, now; it is dead from the kill on and leaves the world after. */
  dyingUntil?: number;
  /** A blow of the player's holds it still until then, on the wall's clock; its slide waits as long (fight/ourBlows.ts). */
  heldUntil?: number;
  /** It stands where it is and begins nothing until then, world: a blow slipped at the last moment (fight/theirBlows.ts). */
  stillUntil?: number;
  /** How the blow that killed it threw it: its body falls that way (fight/rag.ts). */
  /** `y`: how high its middle is while it falls. */
  felled?: { dir: Point; away: Point; at: Point; force: number; y?: number };

  // A fight
  hitDirection?: Vector3;
  /** Its blow lands then, world: the tell before it can be dodged. */
  windupUntil?: number;
  /** It neither moves nor strikes until then, world. */
  staggerUntil?: number;
  /** A parry turned its blow then, world. */
  parriedAt?: number;
  /** Beaten, and spared: it lies there until then, world, for whoever would bind it (game/spare.ts); set once in its life. */
  beatenUntil?: number;
  /** Held or thrown (powers/bodies.ts): the main thread owns where it is. */
  gripped?: boolean;
  /** This browser's player has struck it, so its spoils are theirs too, whoever ends it (night/bloodPay.ts). */
  fought?: boolean;
  /** Held in Everfrost's ice until then, world (game/frost.js). */
  frozenUntil?: number;
  /** The night sent it then, world: it comes together where it stands (render/burnAway.ts). */
  cameAt?: number;
  /** What the blow that ended it was of: its body burns away in that colour (render/burnAway.ts). */
  endedBy?: DamageKind;
  /** A great blow ended it: it bursts along its cracks into glowing pieces (render/burnAway.ts). */
  bursts?: boolean;
  /** Its ice broke with it inside: the shards are the body. */
  inPieces?: boolean;
  /** Its model is still on its way: it is not drawn, and it holds still until it is. */
  unmade?: boolean;
  // What it holds of the elements, and until when, world (powers/states.ts); one size, 1 to 3, for all of it
  burnUntil?: number;
  chargedUntil?: number;
  wetUntil?: number;
  /** Off its feet, hanging in the air. */
  /** A shade has its eye until then, and where the shade stands, at a player's eye (powers, Decoy); when it last leapt for its master (Point); it was raised, and until when (Rise). */
  lureUntil?: number;
  lureAt?: Point;
  leaptAt?: number;
  riseFor?: number;
  /** It was a blade that sent it up, and nothing of the void is in it. */
  thrownUp?: boolean;
  liftedUntil?: number;
  /** Cold gathering, 0 to 1, and when it last did. */
  chill?: number;
  chillAt?: number;
  stateSize?: number;
  grownAt?: number;
  /** Who lit it. */
  burnBy?: 'player' | 'friend' | 'ally' | 'world';
  /** What fills before a big body takes a state. */
  fillOf?: string;
  fill?: number;
  fillAt?: number;
  /** Safe from ice and from hanging until then. */
  steadyUntil?: number;
  /** A mighty one: the next break cracks its balance; what knocks it off balance counts double. */
  crackedUntil?: number;
  /** A body of fire, put out until then. */
  outUntil?: number;
  /** The share of its health it loses when its ice breaks; all of it for Everfrost's. */
  iceShare?: number;
  /** When lightning last ran through it. */
  ranAt?: number;
  /** When fire last melted the ice off it. */
  thawedAt?: number;
  /** When it last steamed. */
  steamedAt?: number;
  spellSlowMult?: number;
  spellSlowUntil?: number;
  /** What it is doing in a fight (game/mobBrain.ts): a move of game/mobMoves.ts, 'close' on its way in, '' for nothing. */
  act?: string;
  /** 'windup', 'go' for a body thrown at the player, 'rest'; since when, world; and the point it goes for. */
  actPhase?: string;
  actAt?: number;
  actX?: number;
  actZ?: number;
  /** This dash has met its player. */
  actHit?: boolean;
  /** Its next move, not before; and each move it is tired of, not before; world. */
  readyAt?: number;
  tired?: Readonly<Record<string, number>>;
  /** How long the tell it is in takes, ms. */
  windupMs?: number;
  /** When the dash began that a blow of the player's met in the air (game/mobSlide.ts): it hurts nobody. */
  foiledAt?: number;
  /** Its body is thrown: drawn close on its place, not eased to it. */
  rushing?: boolean;
  /** An archer whose arrow would have met a wall holds it until then, world. */
  blindUntil?: number;
  /** The player it goes for (game/mobPrey.ts). */
  prey?: number;
  /** What blows have worn off its poise, when the last landed, and until when it stands firmer; world (game/poise.ts). */
  pressed?: number;
  pressedAt?: number;
  firmUntil?: number;
  /** What makes it its own fight, and the mark of a rare one (game/traits.ts); when a mender mends next, world; one of the two that another split into. */
  trait?: Trait | null;
  affix?: Affix;
  mendsAt?: number;
  halfOf?: boolean;
  /** One with a name and a bar (game/greatOnes.ts): what the player's falls to it are counted under. */
  great?: string;
  /** Its balance, 0 to 1, as it was when a blow last went into it; and until when it is down, or stumbles: nothing else holds it. World. */
  balance?: number;
  balanceAt?: number;
  downUntil?: number;
  /** What has come off it in this moment, as a share of its health, and when that was reckoned; and when a plate of its hide last broke. World. */
  took?: number;
  tookAt?: number;
  plateAt?: number;
  /** Where it last stood on ground it could reach (game/localPath.ts). */
  footX?: number;
  footZ?: number;
  footY?: number;
  /** How high its drawn body and what it wears stand over its own point, metres (render/CharacterBody.jsx). */
  bodyTop?: number;
  /** When it last cried out (audio/voicePick.ts). */
  criedAt?: number;
  wanderRoll?: number;

  // The night: where the siege sends it, and what the Hearth's light does to it
  /** Placed by the wild, not by a wave or a mission. */
  natural?: boolean;
  /** Struck in its sleep: it does not lie down again before this; world. */
  rousedUntil?: number;
  /** A night has let it go, and whoever runs it has not yet given it back what its kind is by day (night/encounters.ts asByDay). */
  letGo?: boolean;
  siegeRole?: string;
  siegeWave?: number;
  /** Of the siege, and after the players from the start: the rest go for the Hearth until struck. */
  hunts?: boolean;
  /** The shrine whose relighting it is here to stop. */
  holdKey?: string;
  marchX?: number;
  marchZ?: number;
  routed?: boolean;
  routUntil?: number;
  routFrom?: Flat;
  calmed?: boolean;

  // The hub's people
  isNPC?: boolean;
  /** Keeps its post: no AI, no knockback. */
  isStatic?: boolean;
  role?: NeighbourRole;
  npcName?: string;
  /** The line that says its own name in the player's language (game/creatureName.ts). */
  nameKey?: Line;
  glyph?: string;
  facing?: number;
  homeX?: number;
  homeZ?: number;
  /** What a neighbour does where they stand (world/hubErrands.ts), and the way they are turning to. */
  doing?: string | undefined;
  /** Stands and sings on the road (game/settlers.ts). */
  sings?: boolean;
  toward?: number;
  /** What a beast does with itself while nobody is after it (game/wildLife.ts): its picture's own, written each frame. */
  does?: 'sleep' | 'graze' | null;
  /** Until when it is glad, on the world's clock: it plays its joy, where it has one. */
  happyUntil?: number;
  /** A move they are given, done once, and since when, world (render/folk.ts). */
  plays?: string | null;
  playsFrom?: number;
  /** The player stands near enough to be greeted. */
  met?: boolean;
  /** They are saying something until then, world: their mouth moves (render/gaze.ts). */
  speaksUntil?: number;

  // The player's squad
  /** It is on its way to its place at the player's side (game/squadAI.ts). */
  comes?: boolean;
  hybridId?: string;
  creatureWins?: number;
  lastAllyAttack?: number;
  skillReadyAt?: number;
  toldAttack?: number;
  /** A friend's ally struck: shown once here. */
  swung?: boolean;

  // Friends' worlds: another browser runs it, and this one shows it
  remote?: boolean;
  /** The friend who struck it last. */
  hitBy?: number;

  // A mission's guardian
  mission?: string;
  /** The giant a wave of the Ember Rift is led by, and how many times the size of its kind it is. */
  missionBoss?: boolean;
  missionSize?: number;
  /** Made small until then, world clock, by each page for itself (powers/wonders.ts, game/mobSlide.ts smallness). */
  smallUntil?: number;
  /** The statue whose knight it is (missions/secrets/knight.ts), and whether his blade is lit. */
  missionSworn?: string;
  missionLit?: boolean;
  /** It is a shade of the one with this id (systems/secondAct.ts), and is gone when that one is. */
  shadeOf?: EntityId;
  /** Its second half has begun (systems/secondAct.ts), and whether the stamp to come is the second of two (missions/bell/warden.ts). */
  missionAct2?: boolean;
  missionAgain?: boolean;
  /** How far a mission's big creature strikes, where that is past its kind's own reach (m). */
  missionReach?: number;
  /** When somebody last struck what it sleeps by, world (missions/caves/caves.ts). */
  missionRung?: number;
  /** The height of the ground it never steps down from of its own will (game/localPath.ts floorsFor). */
  missionFloor?: number;
  warden?: boolean;
  /** Nothing gets through until the mission's own way cracks it. */
  crusted?: boolean;
  /** Its crust came off then, world: this browser's body of it saw it go, and reels (render/CharacterBody.tsx). */
  crackedAt?: number;
  crustBackAt?: number;
  bareUntil?: number;
  keeper?: boolean;
  /** Called back (missions/rematch.ts), for the how-manieth time. */
  again?: number;
  stampAt?: number;
  warnAt?: number;
  waveAt?: number;
  waveX?: number;
  waveZ?: number;
  clangAt?: number;
}

/** What the wild, the night, the hub or a mission put here (game/mobTypes.js mobEntity). */
export interface Mob extends Body {
  id: number;
  passive: boolean;
  targetX: number;
  targetZ: number;
  moveTimer: number;
  /** When it last began a blow, world. */
  lastAttackTime: number;
}

/** One of a player's squad: bound from a mob, whose fields it keeps, or born of two (game/hybrids.js). */
export interface Ally extends Body, Partial<Omit<Mob, keyof Body>> { /** What its player calls it. */ givenName?: string | undefined; /** Its player sits on it: puts it under them, each frame it is drawn (pets/creatureRide.ts). */ carries?: ((camera: Camera) => void) | null; /** Somebody beside the player plays it, and would have it do what its kind can (pets/playedCreature.ts). */ played?: boolean; wantsSkill?: boolean }

/** What one step of a pickup came to: `expired` is banked from out of reach, `landed` the one step it came down in. */
export interface Stepped { collected: boolean; expired?: boolean; landed?: boolean }
export type DropStep = (drop: LootDrop, delta: number, ctx: { playerPos: Point; groundYAt: (x: number, z: number, y: number) => number | null; /** Whether a house stands there at that height, which no ground tells of. */ wallAt?: (x: number, z: number, y: number) => boolean }) => Stepped;

/** What lies on the ground or hangs over it to be picked up; game/xpOrbStepper.ts moves it. */
type Pickup = {
  id: EntityId;
  position: Vector3;
  velocity: Vector3;
  /** Seconds since it was let go; below zero it is still in the body it comes out of. */
  age: number;
  /** Called in: it flies to the player from wherever it lies. */
  called?: boolean;
  /** Its own turn, radians. */
  spin?: number;
  /** Seconds it has been flying to the player. */
  flying?: number;
  /** Its age when it came down. */
  landedAt?: number;
  /** The floor under it, and its age when that was last asked. */
  floor?: number;
  askedAt?: number;
};

/** The crate of the forge, or one of the place it came from. */
export type CrateMade = (typeof CRATES_MADE)[number];
export type LootDrop = Pickup & {
  isLootDrop: true;
  item: ItemName;
  xp: number;
  // A drop with a fall and a welcome of its own: a blood lord's crate (night/spoils.ts, drawn by night/spoilsViews.tsx)
  crate?: boolean;
  /** Where a crate came from, which is how it is made (render/CrateModel.tsx). */
  made?: CrateMade;
  /** What it holds is no less than this. */
  least?: Rarity;
  /** How strong the dark has made it (game/plus.ts). */
  plus?: number;
  step?: DropStep;
  /** The player's blows on it: how many, its age at the last, what it holds, its age as it broke, whether that was told, and whether a friend's goes without its light (night/crateBreak.ts). */
  strike?: { n: number; at: number; readonly won: CrateHeld; burstAt?: number; told?: boolean; dim?: boolean };
  /** One that bites, awake (night/crateBites.ts): its age at its next bite, and whether it is coming after somebody. */
  bites?: { next: number; hops?: boolean };
  /** One on its way to its player (night/crateHops.ts): this hop, and its age as it came down from the last one, without end for one that was laid where it is. */
  hop?: { from: Point; to: Point; at: number } | undefined; hoppedAt?: number;
  /** A friend's crate, whose blows are theirs: this page only shows them. */
  of?: PlayerId;
  landed?(drop: LootDrop, playerPos: Flat): void;
  /** Puts it in the bag: by the player's own hand, or banked. */
  taken?(drop: LootDrop, inHand: boolean): void;
};

export type XpOrb = Pickup & {
  isXPOrb: true;
  /** It pays the purse, not the level (drops/spill.ts). */
  coin?: boolean;
  amount: number;
  /** The place of the body it is drawn out of, which may be flying, and how high in it. */
  body?: Point;
  rise?: number;
};

/** Any of them, as the world holds it: a query says which fields it can count on. */
export interface Entity extends Partial<Omit<Mob, 'id'>>, Partial<Omit<LootDrop, keyof Mob>>, Partial<Omit<XpOrb, keyof Mob | keyof LootDrop>> { id?: EntityId }
