// dragonMoves.ts: what the Shadow Dragon does, as a pure machine. Imported only by the dragon's lazy chunk.
//
// It fights from two stances. In the SKY it circles out of a sword's reach and works through a short programme (fireballs,
// swoops, a rain of fire once enraged), then lands. On the GROUND it hunts, picks its move by where the player stands (jaws
// ahead, tail behind, fire or a charge at a distance), then takes off again; in its second phase it never leaves the ground.
//
// One move at a time. A move winds up on the WORLD clock (a hitstop holds it) with its aim committed: the decal on the
// ground (dragon/marks.ts) and what it hits both come from that aim, so what the player reads is what lands.
// Then it strikes at once, or, with `strikeMs`, over a while: the breath, and the two dashes that hit what they run into.
// stepDragon mutates the shared record (game/bossCombat.js) and returns what happened as events the component applies.
// Parryable windups write windupUntil, which the perfect dodge reads; the rest write castUntil.
import type { Flat, Point, Triple } from '../types/place.ts';
import type { BossCombat } from './bossCombat.ts';
import { bossTierStats, type Trick } from './bossTier.ts';
import { shrineWard } from './frontier.ts';

/** The Shadow Dragon stands this many times as large as its model was carved: seventeen metres from horns to tail. */
export const DRAGON_GROWN = 1.5;
const DEG = Math.PI / 180;

/** A move's measures: metres, radians, ms. Each has the ones it needs. */
interface Move {
  readonly stance: 'sky' | 'ground' | 'any';
  readonly windupMs: number;
  readonly parryable: boolean;
  readonly cooldownMs?: number;
  readonly radius?: number;
  readonly reach?: number;
  readonly length?: number;
  readonly arc?: number;
  readonly reachY?: number;
  readonly speed?: number;
  readonly holdMs?: number;
  readonly touch?: number;
  readonly strikeMs?: number;
  readonly tickMs?: number;
  readonly turn?: number;
  readonly count?: number;
  readonly spread?: number;
  readonly hit?: number;
  readonly push?: number;
  readonly lift?: number;
  readonly dash?: true;
  readonly flyToAim?: true;
  readonly lands?: true;
  readonly placeAtStart?: true;
}
/** The moves and their numbers. `hit` is a share of the dragon's base damage in its phase. */
export const DRAGON_MOVES = {
  // From the sky. The fireball flies at `speed` to its mark and bursts there, hitting within `radius` of the mark and
  // `reachY` of its height. The swoop and the charge are dashes: `holdMs` lined up on the lane, then along it at `speed`,
  // through the player's place and out to `length`; windupUntil is when it gets to that place.
  fireball: { stance: 'sky', windupMs: 600, radius: 1.8, reachY: 2, speed: 20, parryable: false },
  swoop: { stance: 'sky', holdMs: 750, speed: 24, length: 32, touch: 3.6, windupMs: 1400, strikeMs: 900, hit: 1.2, push: 26, lift: 9, parryable: true, dash: true },
  barrage: { stance: 'sky', windupMs: 900, radius: 1.9, count: 9, spread: 9, parryable: false },
  // A returning dragon's: it marks the player's place, falls on it and is down.
  diveBomb: { stance: 'sky', windupMs: 1100, radius: 5.5, reachY: 3.5, hit: 1.5, push: 28, lift: 10, parryable: false, flyToAim: true, lands: true },
  // On the ground.
  bite: { stance: 'ground', windupMs: 560, reach: 7.4, arc: 90 * DEG, cooldownMs: 1300, hit: 1, parryable: true },
  tailSweep: { stance: 'ground', windupMs: 600, radius: 9.4, arc: 230 * DEG, cooldownMs: 2600, hit: 0.9, push: 24, lift: 8, parryable: true },
  breath: { stance: 'ground', windupMs: 800, reach: 16.5, arc: 46 * DEG, reachY: 3, strikeMs: 1760, tickMs: 280, turn: 38 * DEG, cooldownMs: 9000, hit: 0.2, parryable: false },
  charge: { stance: 'ground', holdMs: 650, speed: 17, length: 28, touch: 3.6, windupMs: 1300, strikeMs: 900, cooldownMs: 7000, hit: 1.3, push: 30, lift: 10, parryable: true, dash: true },
  roar: { stance: 'ground', windupMs: 900, radius: 11, cooldownMs: 9000, hit: 0.9, parryable: false },
  // 750 is the lava zone's own forming ring (dragon/Dragon.tsx): placed as the move starts, so its ring is the warning.
  lava: { stance: 'ground', windupMs: 750, radius: 2.75, reachY: 2, cooldownMs: 6500, parryable: false, placeAtStart: true },
  summon: { stance: 'ground', windupMs: 700, radius: 7, cooldownMs: 24000, parryable: false },
  // Its wings throw whoever is under them back, and it is up.
  takeoff: { stance: 'ground', windupMs: 700, radius: 8.5, push: 20, lift: 6, hit: 0, parryable: false },
  // A phase breaking: nothing stops it.
  rage: { stance: 'any', windupMs: 1300, radius: 13, push: 34, lift: 12, hit: 0, parryable: false },
} as const satisfies Record<string, Move>;
export type DragonMove = keyof typeof DRAGON_MOVES;
type With<Measure extends keyof Move> = { [K in DragonMove]: (typeof DRAGON_MOVES)[K] extends Record<Measure, unknown> ? K : never }[DragonMove];
/** The moves whose strike lasts. */
export type Strike = With<'strikeMs'>;
type Dash = With<'dash'>;
const lasts = (name: DragonMove): name is Strike => 'strikeMs' in DRAGON_MOVES[name];
export const isDash = (name: DragonMove): name is Dash => 'dash' in DRAGON_MOVES[name];

/** Every dragon has these; the rest are a tier's tricks (game/bossTier.js), which the lit shrines take away. */
export const CORE_MOVES: readonly DragonMove[] = ['swoop', 'bite', 'tailSweep', 'breath', 'charge', 'roar', 'takeoff', 'rage'];
/** Moves a trick brings with it: the rain of fire is the fireball's. */
const COMES_WITH: Readonly<Partial<Record<DragonMove, Trick>>> = { barrage: 'fireball' };

/** What it does in the sky, by phase, before it lands. In phase two it flies only at a player it cannot walk to. */
const SKY: readonly (readonly DragonMove[])[] = [
  ['fireball', 'fireball', 'swoop', 'fireball', 'fireball', 'swoop'],
  ['fireball', 'fireball', 'swoop'],
  ['barrage', 'swoop', 'fireball', 'fireball', 'swoop'],
];
/** By phase: how long it stays on the ground, the breath it takes between moves, how many bites come in a row. */
const GROUND_MS = [13000, Infinity, 17000];
const GAP_MS = [850, 600, 420];
const SKY_GAP_MS = [700, 700, 450];
const BITES = [1, 2, 3];
const BITE_GAP_MS = 120;
/** A dragon brought down out of the sky lies there at least this long: the reward for the dodge or the shot that did it. */
export const FALLEN_MS = 3600;
/** How long it lies stunned by a wall it charged into. */
export const CRASH_MS = 3200;
/** A player this close for this long gets the roar: it is not a post to lean on. */
const CROWDED_M = 8.5, CROWDED_MS = 4500;
/** A player out of its reach this long, on a pillar or in a hole, is met from the air. */
const UNREACHED_MS = 4000;
/** How far to its side a player is at its tail and no longer ahead of its jaws. */
const BEHIND = 105 * DEG;

/** How far above or below the dragon a blow of its body still reaches. */
const BODY_REACH_Y = 4;
/** And how far what goes out from it in a ring does: the roar and the beat of its wings, up a slope but not through rock. */
const SHOVE_REACH_Y = 6;
/** How far over the aimed-at feet the fireball bursts: the height of a standing player's chest. */
export const FIREBALL_BURST_UP = 1.1;

/** The roar's strength at `d` metres: 1 at the dragon, falling to 0.4 at its radius, and 0 beyond. */
export function roarFalloff(d: number) {
  const r = DRAGON_MOVES.roar.radius;
  if (!(d <= r)) return 0;
  return 1 - 0.6 * (Math.max(0, d) / r);
}
const ROAR_PUSH = 36, ROAR_LIFT = 14;

/** What a return learns on top of its tier's tricks. The ward never takes it: a return stays a harder fight. */
const LEARNED: readonly DragonMove[] = ['diveBomb'];

const TRICKS = new Map<string, readonly DragonMove[]>();
function tricksOf(tier: number, shrinesLit: number) {
  const key = `${tier}|${shrineWard(shrinesLit)}`;
  let t = TRICKS.get(key);
  if (!t) {
    const s = bossTierStats(tier, { shrinesLit });
    t = Object.freeze([...s.tricks, ...LEARNED.slice(0, s.tier)]);
    TRICKS.set(key, t);
  }
  return t;
}

/** The context a step reads. */
export interface DragonCtx {
  phase: number;
  /** The moves it knows past the core ones. */
  tricks: readonly DragonMove[];
  /** The player at this browser: what lands is judged against them. */
  player: Point;
  /** Whoever it hunts, a friend perhaps: what it starts is aimed at them. Null when nobody is left to hunt: it starts nothing. */
  prey: Point | null;
  /** Another browser flies it, and starts its moves. */
  follows: boolean;
  playerAlive: boolean;
  invincible: boolean;
  groundY: number;
  damage: number;
  /** Something as high as its chest stands right ahead of it. */
  wall: boolean;
  /** Old stone stands between the player and it: nothing its body does gets to them. */
  sheltered: boolean;
}
type CtxIn = Omit<DragonCtx, 'tricks' | 'prey' | 'follows' | 'wall' | 'sheltered'> & Partial<Pick<DragonCtx, 'prey' | 'follows' | 'wall' | 'sheltered'>> & { bossTier: number; shrinesLit?: number };

/** The context, written into `out` (a frame loop hands the same object every frame). */
export function dragonCtx({ bossTier, shrinesLit = 0, phase, player, prey = player, follows = false, playerAlive, invincible, groundY, damage, wall = false, sheltered = false }: CtxIn, out: Partial<DragonCtx> = {}): DragonCtx {
  out.phase = phase;
  out.tricks = tricksOf(bossTier, shrinesLit);
  out.player = player;
  out.prey = prey;
  out.follows = follows;
  out.playerAlive = playerAlive;
  out.invincible = invincible;
  out.groundY = groundY;
  out.damage = damage;
  out.wall = wall;
  out.sheltered = sheltered;
  return out as DragonCtx; // every field of it is written above
}

/** What a step did, for the component to show and to land. */
export type DragonEvent =
  | { type: 'windup'; move: DragonMove; until: number; at: Flat; heading: number; radius: number; arc?: number }
  | { type: 'release' | 'whiff' | 'crash'; move: DragonMove }
  | { type: 'strike'; move: DragonMove; damage: number; knockback: Point | null }
  | { type: 'launch'; move: 'fireball'; at: Point }
  | { type: 'lava'; at: Flat }
  | { type: 'barrage'; marks: ReturnType<typeof barrageMarks> }
  | { type: 'summon'; at: Flat[] }
  | { type: 'fall' };

/** One list for every step in which nothing happens; frozen, so whoever adds to what a step returned copies it first. */
const NO_EVENTS = Object.freeze<DragonEvent[]>([]) as DragonEvent[];
type Placed = { readonly position: Flat };
const flat = (rec: Placed, p: Flat) => Math.hypot(p.x - rec.position.x, p.z - rec.position.z);
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const bearing = (rec: Placed, p: Flat) => Math.atan2(p.x - rec.position.x, p.z - rec.position.z);
/** Where its windup began: what its decal is drawn from, though the bite lunges on. */
const _from = { position: { x: 0, z: 0 } };
const from = (rec: BossCombat) => { _from.position.x = rec.fromX; _from.position.z = rec.fromZ; return _from; };
const level = (rec: BossCombat, p: Point, reachY = BODY_REACH_Y) => Math.abs(p.y - rec.position.y) <= reachY;
const knows = (name: DragonMove, ctx: DragonCtx) => CORE_MOVES.includes(name) || ctx.tricks.includes(COMES_WITH[name] ?? name);
const open = (ctx: DragonCtx) => ctx.playerAlive && !ctx.invincible && !ctx.sheltered;

/** Whether a player at `p` stands in a sector `arc` wide about `heading`, `reach` metres long, in front of `rec`. */
function inSector(rec: Placed, p: Flat, heading: number, arc: number, reach: number) {
  const d = flat(rec, p);
  return d <= reach && (d < 1e-6 || Math.abs(wrapAngle(bearing(rec, p) - heading)) <= arc / 2);
}

/** Whether the bite winding up on `rec` lands on a player at `p`. */
function biteLands(rec: BossCombat, p: Point) {
  const m = DRAGON_MOVES.bite;
  return level(rec, p) && inSector(from(rec), p, rec.aimHeading, m.arc, m.reach);
}
/** Whether the tail, sweeping behind the way it faces, lands on a player at `p`. */
function sweepLands(rec: BossCombat, p: Point) {
  const m = DRAGON_MOVES.tailSweep;
  return level(rec, p) && inSector(from(rec), p, rec.aimHeading + Math.PI, m.arc, m.radius);
}
/** Whether the fire it breathes, the way it faces now, is on a player at `p`. */
export function breathLands(rec: BossCombat, p: Point) {
  const m = DRAGON_MOVES.breath;
  return level(rec, p, m.reachY) && inSector(rec, p, rec.yaw, m.arc, m.reach);
}
/** Whether an armed lava zone centred at `at` burns a player at `p`: a jump does not clear it, a pillar does. */
export function lavaBurns(at: Point, p: Point) {
  const m = DRAGON_MOVES.lava;
  return Math.hypot(p.x - at.x, p.z - at.z) < m.radius && Math.abs(p.y - at.y) <= m.reachY;
}
/** Whether a dive-bomb aimed at `at` lands on a player at `p`. */
function diveBombLands(at: Point, p: Point) {
  const m = DRAGON_MOVES.diveBomb;
  return Math.hypot(p.x - at.x, p.z - at.z) <= m.radius && Math.abs(p.y - at.y) <= m.reachY;
}
/** Whether a fireball aimed at `at` hits a player at `p` when it bursts. */
function fireballLands(at: Point, p: Point) {
  const m = DRAGON_MOVES.fireball;
  return Math.hypot(p.x - at.x, p.z - at.z) <= m.radius && Math.abs(p.y - at.y) <= m.reachY;
}

/** How long `name` winds up on a player at `d` metres: a dash takes as long as the way to where it touches them, so its end is the blow. */
export function windupMsFor(name: DragonMove, d: number) {
  const m = DRAGON_MOVES[name];
  return 'dash' in m ? m.holdMs + (Math.max(0, Math.min(d, m.length) - m.touch) / m.speed) * 1000 : m.windupMs;
}

/**
 * Wind `name` up on `rec`, due at `until`, aimed at `aim` (the feet it aims at): the record's move, its end and its
 * committed aim. Returns the windup event, which carries what the decal shows. The machine's start, a friend's browser
 * told of a move, and the tests' planted moves all come through here.
 */
export function windUp(name: DragonMove, rec: BossCombat, aim: Point, until: number, now = 0): Extract<DragonEvent, { type: 'windup' }> {
  const m = DRAGON_MOVES[name];
  rec.move = name;
  rec.moveFrom = now;
  if (m.parryable) { rec.windupUntil = until; rec.castUntil = 0; } else { rec.castUntil = until; rec.windupUntil = 0; }
  const p = rec.position;
  rec.aimX = aim.x; rec.aimY = aim.y; rec.aimZ = aim.z;
  rec.fromX = p.x; rec.fromZ = p.z;
  // The tail goes round behind it, so it stays facing as it does; every other move turns to its mark.
  rec.aimHeading = name === 'tailSweep' ? rec.yaw || 0 : Math.atan2(aim.x - p.x, aim.z - p.z);
  rec.struck = false;
  const radius = 'reach' in m ? m.reach : 'radius' in m ? m.radius : m.length;
  const ev: Extract<DragonEvent, { type: 'windup' }> = { type: 'windup', move: name, until, at: { x: p.x, z: p.z }, heading: rec.aimHeading, radius };
  if ('arc' in m) ev.arc = m.arc;
  if (name === 'tailSweep') ev.heading = wrapAngle(rec.aimHeading + Math.PI);
  if (name === 'fireball' || name === 'diveBomb' || name === 'lava' || name === 'barrage') ev.at = { x: aim.x, z: aim.z };
  if (name === 'barrage') ev.radius = DRAGON_MOVES.barrage.spread;
  return ev;
}

/** How long the tell now showing is, ms: a dash's own, from as far off as it began. */
export function tellMs(rec: Pick<BossCombat, 'move' | 'windupUntil' | 'castUntil'> & { moveFrom?: number }) {
  const until = rec.windupUntil || rec.castUntil;
  return rec.move && until > 0 ? (rec.moveFrom ? until - rec.moveFrom : DRAGON_MOVES[rec.move].windupMs) : 0;
}

function start(name: DragonMove, rec: BossCombat, ctx: DragonCtx, now: number): DragonEvent[] {
  const m: Move = DRAGON_MOVES[name];
  const prey = ctx.prey ?? ctx.player;
  if (m.cooldownMs) rec.cooldowns[name] = now + m.cooldownMs;
  const ev = windUp(name, rec, prey, now + windupMsFor(name, flat(rec, prey)), now);
  return m.placeAtStart ? [ev, { type: 'lava', at: { x: prey.x, z: prey.z } }] : [ev];
}

/** The way the dragon would face this frame: through a windup its committed heading, else its way; null keeps the last. */
export function dragonYaw(rec: BossCombat, toPlayerX: number, toPlayerZ: number, pathX: number, pathZ: number) {
  if (rec.move && rec.move !== 'takeoff' && rec.move !== 'rage') return rec.aimHeading;
  const x = rec.pinned || rec.stance === 'ground' ? toPlayerX : pathX;
  const z = rec.pinned || rec.stance === 'ground' ? toPlayerZ : pathZ;
  return Math.hypot(x, z) > 0.1 ? Math.atan2(x, z) : null;
}

/** A fireball in flight: where it is, its direction, the metres left to its burst, and its mark. */
export interface Flight extends Point { dx: number; dy: number; dz: number; left: number; at: Point }
/** A fireball from `from` to FIREBALL_BURST_UP over `at`, its mark, written into `out`. */
export function launchFireball(from: Point, at: Point, out: Flight = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, left: 0, at }): Flight {
  const dx = at.x - from.x, dy = at.y + FIREBALL_BURST_UP - from.y, dz = at.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  out.x = from.x; out.y = from.y; out.z = from.z;
  out.dx = len > 0 ? dx / len : 0; out.dy = len > 0 ? dy / len : 0; out.dz = len > 0 ? dz / len : 0;
  out.left = len;
  out.at = at;
  return out;
}

/** How far back along its flight a burst fireball's hit is shown from, so the glow points the way it came. */
const FIREBALL_SOURCE_BACK_M = 4;
export function fireballSource(f: Flight): Triple {
  const b = FIREBALL_SOURCE_BACK_M;
  return [f.x - f.dx * b, f.y - f.dy * b, f.z - f.dz * b];
}

const _next = { x: 0, y: 0, z: 0 };
/** Advance a launched fireball `dt` seconds: 'flying' until it arrives, then 'hit' or 'miss' on a player at `p`. It bursts on its mark, or on old
 *  stone in its way, where it harms nobody: its mark is what tells them where it will. `wallBetween`: how far off such a stone is, on the way from one
 *  place to another (GameMethods). */
export function stepFireball(f: Flight, dt: number, p: Point, wallBetween?: (a: Point, b: Point) => number | null): 'flying' | 'hit' | 'miss' {
  let step = Math.min(DRAGON_MOVES.fireball.speed * dt, f.left);
  _next.x = f.x + f.dx * step; _next.y = f.y + f.dy * step; _next.z = f.z + f.dz * step;
  const stone = wallBetween?.(f, _next) ?? null;
  if (stone !== null) step = stone;
  f.x += f.dx * step; f.y += f.dy * step; f.z += f.dz * step;
  f.left -= step;
  if (stone !== null) return 'miss';
  if (f.left > 1e-9) return 'flying';
  return fireballLands(f.at, p) ? 'hit' : 'miss';
}

/** Where the rain of fire falls round `aim`: one on the player's place, the rest about it, the same for every browser that
 *  was told the aim. */
export function barrageMarks(aim: Point) {
  const m = DRAGON_MOVES.barrage;
  const turn = (aim.x * 12.9898 + aim.z * 78.233) % (Math.PI * 2);
  return Array.from({ length: m.count }, (_, i) => {
    const a = turn + i * 2.39996, r = i === 0 ? 0 : m.spread * Math.sqrt(i / (m.count - 1));
    return { x: aim.x + Math.cos(a) * r, y: aim.y, z: aim.z + Math.sin(a) * r, afterMs: Math.floor(i / 2) * 360 }; // two at a time: one after another they would light the ground five times a second
  });
}

/** A strike of `mult` times the base hit that throws the player out from (x, z), `push` across and `lift` up. */
function shove(move: DragonMove, ctx: DragonCtx, x: number, z: number, mult: number, push: number, lift: number): DragonEvent {
  const dx = ctx.player.x - x, dz = ctx.player.z - z;
  const d = Math.hypot(dx, dz);
  const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
  return { type: 'strike', move, damage: ctx.damage * mult, knockback: { x: nx * push, y: lift, z: nz * push } };
}

function resolve(name: DragonMove, rec: BossCombat, ctx: DragonCtx, now: number): DragonEvent[] {
  if ('lands' in DRAGON_MOVES[name]) land(rec, ctx, now);
  if (lasts(name)) {
    rec.strike = name; rec.strikeUntil = now + DRAGON_MOVES[name].strikeMs; rec.nextTickAt = now;
    return isDash(name) ? NO_EVENTS : [{ type: 'release', move: name }];
  }
  if (name === 'lava') return NO_EVENTS;
  if (name === 'fireball') return [{ type: 'launch', move: 'fireball', at: { x: rec.aimX, y: rec.aimY, z: rec.aimZ } }];
  if (name === 'barrage') return [{ type: 'barrage', marks: barrageMarks({ x: rec.aimX, y: rec.aimY, z: rec.aimZ }) }];
  const p = rec.position;
  if (name === 'summon') {
    const m = DRAGON_MOVES.summon;
    const a = Math.atan2((ctx.prey ?? ctx.player).z - p.z, (ctx.prey ?? ctx.player).x - p.x) + Math.PI / 2;
    return [{ type: 'summon', at: [{ x: p.x + Math.cos(a) * m.radius, z: p.z + Math.sin(a) * m.radius }, { x: p.x - Math.cos(a) * m.radius, z: p.z - Math.sin(a) * m.radius }] }];
  }
  const m = DRAGON_MOVES[name];
  if (name === 'takeoff') { rec.stance = 'sky'; rec.step = 0; rec.nextAt = now + SKY_GAP_MS[ctx.phase] + 600; }
  const d = flat(rec, ctx.player);
  const lands = open(ctx) && (name === 'bite' ? biteLands(rec, ctx.player)
    : name === 'tailSweep' ? sweepLands(rec, ctx.player)
      : name === 'diveBomb' ? diveBombLands({ x: rec.aimX, y: rec.aimY, z: rec.aimZ }, ctx.player)
        : d <= DRAGON_MOVES[name].radius && level(rec, ctx.player, SHOVE_REACH_Y));
  if (!lands) return [{ type: 'whiff', move: name }];
  if (name === 'bite') return [{ type: 'strike', move: name, damage: ctx.damage * m.hit, knockback: null }];
  if (name === 'roar') { const f = roarFalloff(d); return [shove(name, ctx, p.x, p.z, m.hit * f, ROAR_PUSH * f, ROAR_LIFT * f)]; }
  const { hit, push, lift } = DRAGON_MOVES[name];
  return [name === 'diveBomb' ? shove(name, ctx, rec.aimX, rec.aimZ, hit, push, lift) : shove(name, ctx, p.x, p.z, hit, push, lift)];
}

function land(rec: BossCombat, ctx: DragonCtx, now: number) {
  rec.stance = 'ground'; rec.stanceUntil = now + GROUND_MS[ctx.phase]; rec.closeSince = 0;
}

/** A dash under way: it hits what it runs into, once, and a charge that meets a wall is stunned by it. */
function dashing(name: Dash, rec: BossCombat, ctx: DragonCtx, now: number): DragonEvent[] {
  const m = DRAGON_MOVES[name];
  if (name === 'charge' && ctx.wall && !ctx.follows) {
    clearMove(rec);
    rec.staggerUntil = now + CRASH_MS;
    return [{ type: 'crash', move: name }];
  }
  if (rec.struck || !open(ctx) || !level(rec, ctx.player) || flat(rec, ctx.player) > m.touch) return NO_EVENTS;
  rec.struck = true;
  return [shove(name, ctx, rec.position.x, rec.position.z, m.hit, m.push, m.lift)];
}

/** Whether the dash winding up on `rec` has left its mark and is on its way. */
export const dashUnderWay = (rec: BossCombat, now: number) => !!rec.move && isDash(rec.move) && now >= rec.moveFrom + DRAGON_MOVES[rec.move].holdMs;

function clearMove(rec: BossCombat) {
  rec.move = null; rec.windupUntil = 0; rec.castUntil = 0; rec.strike = null; rec.strikeUntil = 0;
}

function nextInSky(rec: BossCombat, ctx: DragonCtx, now: number): DragonMove | null {
  const list = SKY[ctx.phase];
  while (rec.step < list.length && !knows(list[rec.step], ctx)) rec.step += 1;
  if (rec.step >= list.length) { land(rec, ctx, now); rec.nextAt = now + 900; return null; }
  const last = rec.step === list.length - 1;
  rec.step += 1;
  return last && knows('diveBomb', ctx) ? 'diveBomb' : list[rec.step - 1];
}

function nextOnGround(rec: BossCombat, ctx: DragonCtx, prey: Point, now: number): DragonMove | null {
  const d = flat(rec, prey);
  const ready = (name: DragonMove) => knows(name, ctx) && now >= (rec.cooldowns[name] || 0);
  if (!(d < CROWDED_M)) rec.closeSince = 0;
  else if (!rec.closeSince) rec.closeSince = now;
  if (level(rec, prey) || rec.airborne) rec.unreachedSince = 0;
  else if (!rec.unreachedSince) rec.unreachedSince = now;
  if (now >= rec.stanceUntil || (rec.unreachedSince && now - rec.unreachedSince > UNREACHED_MS)) { rec.unreachedSince = 0; return 'takeoff'; }
  if (rec.airborne) return null;
  if (level(rec, prey)) {
    const off = Math.abs(wrapAngle(bearing(rec, prey) - (rec.yaw || 0)));
    if (off > BEHIND && d <= DRAGON_MOVES.tailSweep.radius) return ready('tailSweep') ? 'tailSweep' : null;
    if (rec.closeSince && now - rec.closeSince > CROWDED_MS && ready('roar')) return 'roar';
    if (ctx.phase === 2 && ready('summon')) return 'summon';
    if (ctx.phase === 2 && ready('lava')) return 'lava';
    if (d <= DRAGON_MOVES.bite.reach && off < DRAGON_MOVES.bite.arc / 2 && (rec.bites > 0 || ready('bite'))) return 'bite';
    if (d > 4 && d < 12 && off < 0.6 && ready('breath')) return 'breath';
  }
  if (d > 8 && ready('charge')) return 'charge';
  return null;
}

/**
 * One step of the dragon at world time `now`: (1) a phase just broken, it rages, whatever it was doing; (2) staggered or
 * knocked down, it drops what it was at, and one hit out of the sky stays down; (3) a windup runs to its end, a strike
 * runs its length; (4) free, and with its breath back, it picks its next move. A windup a perfect dodge zeroed is over.
 */
export function stepDragon(rec: BossCombat, ctx: DragonCtx, now: number): DragonEvent[] {
  if (!Array.isArray(ctx.tricks)) throw new TypeError(`stepDragon: ctx.tricks must be a list of moves, got ${JSON.stringify(ctx.tricks)}`);
  if (rec.enraged && !ctx.follows) {
    rec.enraged = false;
    clearMove(rec);
    rec.staggerUntil = 0; rec.knockdownUntil = 0;
    land(rec, ctx, now);
    rec.bites = 0;
    return start('rage', rec, ctx, now);
  }
  if (rec.staggerUntil > now || rec.knockdownUntil > now) {
    clearMove(rec);
    if (rec.stance === 'sky' && !ctx.follows) {
      rec.staggerUntil = Math.max(rec.staggerUntil, now + FALLEN_MS);
      land(rec, ctx, rec.staggerUntil);
      return [{ type: 'fall' }];
    }
    rec.nextAt = now + 500;
    return NO_EVENTS;
  }
  if (rec.move) {
    const name = rec.move;
    const m = DRAGON_MOVES[name];
    const until = m.parryable ? rec.windupUntil : rec.castUntil;
    if (!(until > 0)) { clearMove(rec); return NO_EVENTS; }
    if (now < until) return isDash(name) && dashUnderWay(rec, now) ? dashing(name, rec, ctx, now) : NO_EVENTS;
    clearMove(rec);
    rec.released = name; rec.releasedAt = now;
    if (name === 'bite') rec.bites = (rec.bites > 0 ? rec.bites : BITES[ctx.phase]) - 1;
    if (name !== 'takeoff') rec.nextAt = now + (name === 'bite' && rec.bites > 0 ? BITE_GAP_MS : (rec.stance === 'sky' ? SKY_GAP_MS : GAP_MS)[ctx.phase]);
    if (name === 'rage') rec.stanceUntil = ctx.phase === 2 ? now : Infinity; // its last phase opens from the air
    return resolve(name, rec, ctx, now);
  }
  if (rec.strike) {
    const name = rec.strike;
    if (now >= rec.strikeUntil) {
      rec.strike = null; rec.strikeUntil = 0;
      rec.nextAt = now + (rec.stance === 'sky' ? SKY_GAP_MS : GAP_MS)[ctx.phase];
      return rec.struck ? NO_EVENTS : [{ type: 'whiff', move: name }];
    }
    if (isDash(name)) return dashing(name, rec, ctx, now);
    if (now < rec.nextTickAt) return NO_EVENTS;
    rec.nextTickAt += DRAGON_MOVES[name].tickMs; // from the last one due and not from this frame: as many licks on a slow machine
    if (!open(ctx) || !breathLands(rec, ctx.player)) return NO_EVENTS;
    rec.struck = true;
    return [{ type: 'strike', move: name, damage: ctx.damage * DRAGON_MOVES[name].hit, knockback: null }];
  }
  if (ctx.follows || !ctx.prey || now < rec.nextAt) return NO_EVENTS;
  const name = rec.stance === 'sky' ? nextInSky(rec, ctx, now) : nextOnGround(rec, ctx, ctx.prey, now);
  if (rec.stance === 'ground' && name !== 'bite') rec.bites = 0;
  return name ? start(name, rec, ctx, now) : NO_EVENTS;
}
