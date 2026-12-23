// creatures.js — the rules of Crafty's creature roster: what each creature is in play (its stats, size and evolution),
// where it lives, and the MOB_TYPES entries the spawner, the AI, the squad and the renderer read it through. The looks
// and the Field Guide text are game/creatureRoster.js. Pure.
//
// A creature lives as a mob: it spawns calm in its element's lands by day, turns on whoever strikes it (so Soulbind,
// which only takes a fighting foe, can bind it), and joins the squad the way a bound monster does. A squad creature
// evolves after enough victories at the player's side.
import type { Element } from '../store/gameState.ts';
import type { Triple } from '../types/place.ts';
import type { BIOMES } from '../world/biomeTable.js';
import type { CreatureId } from './creatureIds.ts';
import { CREATURE_DEFS, type CreatureDef } from './creatureRoster.ts';
import { shapeBounds } from './creatureShape.ts';
import { MOB_TYPES, type MobType } from './mobTypes.ts';

type Biome = keyof typeof BIOMES;
interface Stats { readonly health: number; readonly damage: number; readonly speed: number; readonly xp: number }
type Size = 1 | 2 | 3 | 'legend';
export interface Creature extends Stats {
  readonly id: CreatureId;
  readonly name: string;
  readonly element: Element;
  readonly line: CreatureDef['line'];
  /** 0 for a legendary. */
  readonly stage: CreatureDef['stage'];
  readonly legend: boolean;
  readonly starter: boolean;
  readonly float: boolean;
  /** Metres to a model unit. */
  readonly scale: number;
  readonly bodySize: Triple;
  /** What it becomes, and after how many victories; both null where it does not evolve. */
  readonly evolvesTo: CreatureId | null;
  readonly evolveWins: number | null;
}

/** Which element's creatures a biome holds (world/climate.js biome names). */
export const BIOME_ELEMENT: Readonly<Record<Biome, Element>> = {
  desert: 'fire', mesa: 'fire', savanna: 'fire',
  snow: 'ice', taiga: 'ice',
  plains: 'lightning', meadow: 'lightning',
  forest: 'arcane', jungle: 'arcane', swamp: 'arcane',
};

// The longest side of each stage in metres (the Field Guide's Size), so a line grows as it evolves and a legendary
// stands over the player.
export const STAGE_SIZE_M: Readonly<Record<Size, number>> = { 1: 1.0, 2: 1.5, 3: 2.3, legend: 3.6 };

// Starting values, tuned against the mobs they share the world with: a first stage is a Boar's weight, a final stage a
// Moss Brute's, a legendary a fight that needs the squad.
const STAGE_STATS: Readonly<Record<Size, Stats>> = {
  1: { health: 45, damage: 6, speed: 2.4, xp: 15 },
  2: { health: 100, damage: 12, speed: 2.6, xp: 35 },
  3: { health: 200, damage: 22, speed: 2.3, xp: 70 },
  legend: { health: 650, damage: 30, speed: 2.1, xp: 300 },
};

/** Victories in the squad that evolve a creature of each stage; a final stage and a legendary do not evolve. */
export const EVOLVE_WINS: Readonly<Record<number, number>> = { 1: 10, 2: 25 };

// How often each stage turns up in the wild, against the others of its element.
const STAGE_RARITY: Readonly<Record<number, number>> = { 1: 6, 2: 2, 3: 0.5 };

const stageKey = (def: CreatureDef): Size => (def.legend ? 'legend' : def.stage);

function deriveCreature(def: CreatureDef, i: number, all: readonly CreatureDef[]): Creature {
  const { min, max } = shapeBounds(def);
  const extent: Triple = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const scale = STAGE_SIZE_M[stageKey(def)] / Math.max(...extent);
  const next = !def.legend && def.stage < 3 ? all[i + 1] : null;
  return {
    id: def.id,
    name: def.name,
    element: def.el,
    line: def.line,
    stage: def.stage,
    legend: !!def.legend,
    starter: !!def.starter,
    float: !!def.float,
    scale,
    // The body the rest of the game sizes the creature by (a nametag, a telegraph, a hit): its bounds at its scale.
    bodySize: extent.map((e) => +(e * scale).toFixed(3)) as unknown as Triple,
    evolvesTo: next && next.line === def.line ? next.id : null,
    evolveWins: next && next.line === def.line ? EVOLVE_WINS[def.stage] : null,
    ...STAGE_STATS[stageKey(def)],
  };
}

/** Every creature by id, in roster order. */
export const CREATURES = Object.fromEntries(CREATURE_DEFS.map((d, i, all) => [d.id, deriveCreature(d, i, all)])) as Readonly<Record<CreatureId, Creature>>;
export const CREATURE_IDS = Object.keys(CREATURES) as readonly CreatureId[];

/** Whether a mob type is one of the roster's creatures. */
export const isCreature = (type: string): type is CreatureId => Object.prototype.hasOwnProperty.call(CREATURES, type);

/**
 * The MOB_TYPES entries of the roster (game/mobTypes.js). Each spawns calm (`passive`) and has weight 0, so the
 * generic pick never rolls one: the spawner places creatures by biome (pickCreature). `creature` tells the renderer to
 * draw it from the roster.
 */
export const CREATURE_MOB_TYPES = Object.fromEntries(CREATURE_DEFS.map((def): [CreatureId, MobType] => {
  const c = CREATURES[def.id];
  return [def.id, {
    bank: 8, color: def.pal.a, health: c.health, speed: c.speed, damage: c.damage, xp: c.xp, passive: true,
    bodySize: c.bodySize, headSize: [0, 0, 0], weight: 0, displayName: c.name, creature: true, float: c.float,
  }];
})) as Readonly<Record<CreatureId, MobType>>;

/** Add the roster to MOB_TYPES, once the creature chunk is in (creatures/creatureChunk.js). */
export const registerCreatureTypes = () => Object.assign(MOB_TYPES, CREATURE_MOB_TYPES);

/** The element a biome's creatures belong to, or null where none live (water, an unknown biome). */
export const elementForBiome = (biome: string): Element | null => BIOME_ELEMENT[biome as Biome] ?? null;

/**
 * The creature that turns up in `element`'s lands for roll `r` in [0, 1): a weighted pick over the element's lines,
 * first stages common and final stages rare. `night` picks the element's legendary instead. Null for no element.
 */
export function pickCreature(element: Element | null, r: number, { night = false } = {}): CreatureId | null {
  if (!element) return null;
  const pool = CREATURE_IDS.filter((id) => CREATURES[id].element === element && CREATURES[id].legend === night);
  if (!pool.length) return null;
  const weights = pool.map((id) => (night ? 1 : STAGE_RARITY[CREATURES[id].stage]));
  let roll = Math.min(Math.max(r, 0), 0.999999) * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/**
 * What a creature in the squad becomes after its `wins`-th victory: the id it evolves into, or null while it has not
 * earned it (or never will).
 */
export function evolutionAfter(type: string, wins: number): CreatureId | null {
  const c = isCreature(type) ? CREATURES[type] : null;
  if (!c || !c.evolvesTo || !(wins >= (c.evolveWins ?? Infinity))) return null;
  return c.evolvesTo;
}

// Of the spawns the day makes, the share that are creatures; the rest are the ordinary mobs. By night a spawn
// in an element's lands is the element's legendary this rarely, while none of it walks the world.
export const CREATURE_DAY_SHARE = 0.4;
export const LEGEND_NIGHT_CHANCE = 0.015;

/**
 * The creature a spawn at a column of `biome` makes, or null for the ordinary pick. `rolls` are two numbers in [0, 1):
 * whether it is a creature, then which. `liveTypes` holds the types alive now, so a legendary walks once at a time.
 */
export function creatureForSpawn({ biome, isDay, rolls, liveTypes = new Set() }: { biome: string; isDay: boolean; rolls: readonly [number, number]; liveTypes?: ReadonlySet<string> }): CreatureId | null {
  const element = elementForBiome(biome);
  if (!element) return null;
  if (isDay) return rolls[0] < CREATURE_DAY_SHARE ? pickCreature(element, rolls[1]) : null;
  if (rolls[0] >= LEGEND_NIGHT_CHANCE) return null;
  const legend = pickCreature(element, rolls[1], { night: true });
  return legend && liveTypes.has(legend) ? null : legend;
}
