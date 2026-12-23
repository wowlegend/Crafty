// creatureSkills.ts — each roster creature's squad skill: what it does at the player's side, on its own cooldown, beside
// the squad's ordinary strike (game/squadAI.js). Pure: stepCreatureSkills reads the squad, the foes and the loot and
// returns what to do; the creature chunk's runner (creatures/creatureSkillRunner.js) does it.
//
// A skill is one of a few kinds, tuned by its numbers:
// - strike: one foe, the nearest to the creature within `range` (or the weakest, under `below` of its health);
// - multi:  up to `n` foes, the nearest first;
// - chain:  a first foe within `range`, then hops of `hop` metres to the nearest foe not yet hit, `falloff` a hop;
// - burst:  every foe within `radius` of the creature or of the player (`at`);
// - line:   every foe within `width` of the line from the creature toward its nearest foe, `range` long;
// - heal:   the player and the squad, when someone is hurt;
// - fetch:  the loot drop nearest the creature within `range`, carried to the player.
// What lands on a foe: `damage`; `burn` [seconds, damage a second]; `slow` [speed multiplier, seconds] (0 holds it in
// place); `stun` milliseconds, in which it neither moves nor strikes. `blink` sets the creature down behind the last foe
// it struck. `heal` (hit points) and `allyHeal` (a share of each squad member's health) ride a burst or a heal.
import type { Ally, EntityId, LootDrop, Mob } from '../ecs/entity.ts';
import type { Flat, Point } from '../types/place.ts';
import type { CreatureId } from './creatureIds.ts';
import { ENGAGE_RADIUS, type Target } from './squadAI.ts';
import { BOSS_TARGET_ID, bossTargets, ON_THE_GROUND, type createBossCombat } from './bossCombat.ts';

type Burn = readonly [seconds: number, damageASecond: number];
type Slow = readonly [speed: number, seconds: number];
interface Blow { readonly damage?: number; readonly burn?: Burn; readonly slow?: Slow; readonly stun?: number; readonly blink?: boolean }
interface Mend { readonly heal?: number; readonly allyHeal?: number }
type Aim =
  | { readonly kind: 'strike'; readonly range: number; readonly pick?: undefined }
  | { readonly kind: 'strike'; readonly range: number; readonly pick: 'weakest'; readonly below: number }
  | { readonly kind: 'multi'; readonly range: number; readonly n: number }
  | { readonly kind: 'chain'; readonly range: number; readonly n: number; readonly hop: number; readonly falloff: number }
  | { readonly kind: 'burst'; readonly at: 'self' | 'player'; readonly radius: number }
  | { readonly kind: 'line'; readonly range: number; readonly width: number };
type Attack = Aim & Blow & Mend;
/** `every` seconds. */
export type CreatureSkill = { readonly every: number } & (Attack | ({ readonly kind: 'heal' } & Required<Mend>) | { readonly kind: 'fetch'; readonly range: number });

/** What a skill does: the runner reads each by its `type`. */
export type Effect =
  | { type: 'hit'; id: EntityId; damage: number; burn: Burn | null; slow: Slow | null; stun: number }
  | { type: 'heal'; heal: number; allyHeal: number }
  | { type: 'fetch'; drop: LootDrop; x: number; z: number }
  | { type: 'blink'; x: number; z: number };
export interface Cast { ally: Ally; type: CreatureId; effects: Effect[]; readyAt: number }

export const CREATURE_SKILLS: Readonly<Record<CreatureId, CreatureSkill>> = {
  scorchnewt: { kind: 'strike', every: 4, range: 2.6, damage: 8, burn: [3, 3] },
  slagrunner: { kind: 'multi', every: 6, range: 6, n: 3, damage: 8, burn: [3, 4], blink: true },
  calderox: { kind: 'strike', every: 8, range: 5, damage: 24, burn: [3, 5], stun: 900, blink: true },
  coalkid: { kind: 'heal', every: 6, heal: 5, allyHeal: 0.1 },
  braziram: { kind: 'strike', every: 6, range: 3, damage: 16, burn: [4, 4] },
  pyrehorn: { kind: 'burst', every: 3, at: 'self', radius: 3.5, burn: [2, 4] },
  rimelet: { kind: 'burst', every: 4, at: 'self', radius: 3, slow: [0.6, 2] },
  shardshell: { kind: 'burst', every: 4, at: 'self', radius: 3.5, damage: 6, slow: [0.4, 2.5] },
  geodolith: { kind: 'burst', every: 12, at: 'player', radius: 4.5, damage: 8, stun: 1500 },
  frostkit: { kind: 'strike', every: 4, range: 4, damage: 8, slow: [0.5, 2], blink: true },
  rimelynx: { kind: 'strike', every: 6, range: 12, pick: 'weakest', below: 0.5, damage: 14, slow: [0, 2], blink: true },
  glacimane: { kind: 'burst', every: 10, at: 'self', radius: 5, damage: 12, slow: [0, 1.5] },
  coilet: { kind: 'chain', every: 4, range: 6, n: 2, hop: 5, damage: 10, falloff: 0.7 },
  spindyn: { kind: 'chain', every: 6, range: 7, n: 4, hop: 5, damage: 14, falloff: 0.8 },
  dynamollusk: { kind: 'multi', every: 6, range: 14, n: 3, damage: 18 },
  nimbell: { kind: 'burst', every: 8, at: 'self', radius: 4, damage: 4, stun: 600 },
  stormbell: { kind: 'strike', every: 5, range: 6, damage: 10, stun: 1000 },
  tempestine: { kind: 'burst', every: 8, at: 'self', radius: 6, damage: 16, stun: 500 },
  runekit: { kind: 'strike', every: 5, range: 8, damage: 12, blink: true },
  jackalumen: { kind: 'multi', every: 7, range: 8, n: 3, damage: 14, blink: true },
  astralope: { kind: 'burst', every: 9, at: 'player', radius: ENGAGE_RADIUS, damage: 12 },
  coffret: { kind: 'fetch', every: 2, range: 12 },
  lockjaw: { kind: 'strike', every: 6, range: 3, damage: 18, slow: [0, 2] },
  vaultmaw: { kind: 'strike', every: 10, range: 3, damage: 24, stun: 2000 },
  ashwhale: { kind: 'burst', every: 8, at: 'player', radius: 8, damage: 10, burn: [4, 6] },
  aurorel: { kind: 'burst', every: 8, at: 'player', radius: 6, slow: [0.6, 3], heal: 10, allyHeal: 0.2 },
  thunderstilt: { kind: 'line', every: 7, range: 14, width: 1.2, damage: 40 },
  orrery: { kind: 'burst', every: 10, at: 'player', radius: 10, slow: [0.3, 4] },
};

// Where a blink sets the creature down: this far past the foe, on the far side from where it stood.
const BLINK_PAST_M = 1.2;
// The player's own magnet takes a loot drop within this of them (game/xpOrbStepper.js DROP_PARAMS), so a drop already
// that close is left to it, and a fetched one is set down this far short of them.
const PLAYER_MAGNET_M = 7;
const FETCH_SET_DOWN_M = 1.5;

// A skill reaches this far up and down, metres: over a step or down a bank, and not through a floor.
const REACH_UP_M = 4;

const dist2 = (a: Flat, b: Flat) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const level = (from: Point, f: { position: Point; bodyRadius?: number }) => Math.abs(f.position.y - from.y) <= REACH_UP_M + (f.bodyRadius || 0);

/** The foes the squad's skills can reach: alive, fighting and within the squad's engage radius of the player. */
export function engagedFoes(hostiles: readonly Target[], playerPos: Flat): Target[] {
  const r2 = ENGAGE_RADIUS * ENGAGE_RADIUS;
  return hostiles.filter((h) => h && !h.passive && h.health > 0 && h.position && dist2(h.position, playerPos) <= r2);
}

// The dragon is reached at its edge, where the squad stops to strike it (game/squadAI.js), not at its middle.
const nearestTo = <T extends { position: Point; bodyRadius?: number }>(from: Point, foes: readonly T[], range: number): T[] => foes
  .filter((f) => level(from, f))
  .map((f) => ({ f, d: dist2(from, f.position) }))
  .filter((x) => x.d <= (range + (x.f.bodyRadius ?? 0)) ** 2)
  .sort((a, b) => a.d - b.d)
  .map((x) => x.f);

/** The share of its health a foe has left; whole where nobody says how much it had. */
const left = (f: Target) => (f.maxHealth ? f.health / f.maxHealth : 1);

function pickTargets(skill: Attack, self: Point, foes: readonly Target[], playerPos: Point): Target[] {
  switch (skill.kind) {
    case 'strike': {
      const near = nearestTo(self, foes, skill.range);
      if (skill.pick !== 'weakest') return near.slice(0, 1);
      const weak = near.filter((f) => left(f) < skill.below);
      return weak.sort((a, b) => left(a) - left(b)).slice(0, 1);
    }
    case 'multi':
      return nearestTo(self, foes, skill.range).slice(0, skill.n);
    case 'chain': {
      const first = nearestTo(self, foes, skill.range)[0];
      if (!first) return [];
      const hit = [first];
      while (hit.length < skill.n) {
        const next = nearestTo(hit[hit.length - 1].position, foes.filter((f) => !hit.includes(f)), skill.hop)[0];
        if (!next) break;
        hit.push(next);
      }
      return hit;
    }
    case 'burst':
      return nearestTo(skill.at === 'player' ? playerPos : self, foes, skill.radius);
    case 'line': {
      const aim = nearestTo(self, foes, skill.range)[0];
      if (!aim) return [];
      const dx = aim.position.x - self.x, dz = aim.position.z - self.z;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len;
      return foes.filter((f) => {
        const px = f.position.x - self.x, pz = f.position.z - self.z;
        const along = px * ux + pz * uz;
        return level(self, f) && along >= 0 && along <= skill.range + (f.bodyRadius ?? 0) && Math.abs(px * uz - pz * ux) <= skill.width + (f.bodyRadius ?? 0);
      });
    }
    default:
      return [];
  }
}

const isBoss = (f: Target) => f.id === BOSS_TARGET_ID;

/** What lands on foe `f`, the `i`-th the skill reaches: the dragon takes the damage and the burn, never a hold. */
function hitOn(skill: Attack, f: Target, i: number): Effect {
  const damage = skill.damage ? Math.round(skill.damage * (skill.kind === 'chain' ? skill.falloff ** i : 1)) : 0;
  return {
    type: 'hit', id: f.id, damage,
    burn: skill.burn || null,
    slow: !isBoss(f) && skill.slow ? skill.slow : null,
    stun: !isBoss(f) && skill.stun ? skill.stun : 0,
  };
}

interface SkillOptions {
  now: number;
  playerPos: Point;
  playerAlive?: boolean;
  hurt?: boolean;
  drops?: readonly LootDrop[];
  skills?: Readonly<Partial<Record<string, CreatureSkill>>>;
}

/**
 * The squad creatures whose skill is ready and has something to do at world time `now` (ms), and what each does.
 * `allies` are the squad's ECS entities (a creature's `skillReadyAt` is when its skill is next ready, unset at first);
 * `hostiles` what the squad fights (mobs and the dragon, game/bossCombat.js bossTargets); `drops` the loot drops (each
 * with an id and a position); `hurt` whether the player is under full health. Returns one cast for each skill that
 * fires: the creature, its type, what it does and when it is next ready. Nothing when the player is dead.
 */
export function stepCreatureSkills(allies: readonly Ally[], hostiles: readonly Target[], { now, playerPos, playerAlive = true, hurt = false, drops = [], skills = CREATURE_SKILLS }: SkillOptions): Cast[] {
  const casts: Cast[] = [];
  if (!playerAlive || !playerPos) return casts;
  const foes = engagedFoes(hostiles, playerPos);
  for (const a of allies) {
    const skill = a && a.health > 0 && a.position ? skills[a.type] : null;
    if (!skill || (a.skillReadyAt || 0) > now) continue;
    const effects: Effect[] = [];
    if (skill.kind === 'heal') {
      const squadHurt = allies.some((o) => o && o.maxHealth > 0 && o.health > 0 && o.health < o.maxHealth);
      if (!hurt && !squadHurt) continue;
      effects.push({ type: 'heal', heal: skill.heal || 0, allyHeal: skill.allyHeal || 0 });
    } else if (skill.kind === 'fetch') {
      const drop = nearestTo(a.position, drops.filter((d) => d && d.position && dist2(d.position, playerPos) > PLAYER_MAGNET_M ** 2), skill.range)[0];
      if (!drop) continue;
      const dx = drop.position.x - playerPos.x, dz = drop.position.z - playerPos.z;
      const k = FETCH_SET_DOWN_M / (Math.hypot(dx, dz) || 1);
      effects.push({ type: 'fetch', drop, x: playerPos.x + dx * k, z: playerPos.z + dz * k });
    } else {
      const targets = pickTargets(skill, a.position, foes, playerPos);
      if (!targets.length) continue;
      targets.forEach((f, i) => effects.push(hitOn(skill, f, i)));
      if (skill.heal || skill.allyHeal) effects.push({ type: 'heal', heal: skill.heal || 0, allyHeal: skill.allyHeal || 0 });
      if (skill.blink) {
        const last = targets[targets.length - 1].position;
        const dx = last.x - a.position.x, dz = last.z - a.position.z;
        const k = BLINK_PAST_M / (Math.hypot(dx, dz) || 1);
        effects.push({ type: 'blink', x: last.x + dx * k, z: last.z + dz * k });
      }
    }
    casts.push({ ally: a, type: a.type as CreatureId, effects, readyAt: now + skill.every * 1000 });
  }
  return casts;
}

// A creature's skill lands on the dragon only when the dragon is down where the squad fights on foot (bossCombat).
/** stepCreatureSkills over `mobs` and the dragon's record while it fights on the ground: what the runner calls a tick. */
export function creatureSkillCasts(allies: readonly Ally[], mobs: readonly Mob[], opts: SkillOptions, rec?: ReturnType<typeof createBossCombat>): Cast[] {
  return stepCreatureSkills(allies, bossTargets(mobs, rec, ON_THE_GROUND), opts);
}
