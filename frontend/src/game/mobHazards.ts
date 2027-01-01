// mobHazards.ts: the danger monsters put on the ground. A slam's ring fills and strikes once, a lob's fire flies to its
// mark and burns there, a fire hurts whoever stands in it, a line shows where a charge will run. The rules and the live
// list; systems/MobHazardSystem.tsx steps them once a frame, draws them and hands the hits to the store.
//
// Each browser judges a hazard against its own player only, so a dodge is always the dodger's own. The browser that runs
// the mob casts it and tells the others (net/mobSync.ts), with times as ms still to go: no two clocks agree.
import { isDefeated } from '../combat/targeting.ts';
import type { Mob } from '../ecs/entity.ts';
import { DRAPE_STEP } from '../render/groundDrape.ts';
import { net } from '../net/role.ts';
import type { Point } from '../types/place.ts';
import { isStaggered } from './perfectDodge.ts';
import type { FloorAt } from './mobFloor.ts';
import { heldByIce } from './freeze.ts';
import { blowLands } from '../combat/blowPath.ts';

export type HazardKind = 'slam' | 'lob' | 'fire' | 'line';

/** What a caller gives; what it leaves out is in LIMITS. (x, z) is the middle of the ring, the landing spot, or the line's end. */
export interface HazardSpec {
  kind: HazardKind;
  x: number;
  /** About the height of the ground there; the mark finds the floor itself. A lob or a line may leave it out. */
  y?: number;
  z: number;
  /** Its radius, or half the line's width, metres. */
  r?: number;
  /** Until it strikes, lands or, for a line, is run, ms of world time. */
  warnMs?: number;
  damage?: number;
  /** The mob whose it is: it falls with it, and its hits share that mob's lockout. */
  owner?: number | null;
  /** Where a lob is thrown from, or a line starts: a lob and a line must have one. */
  from?: readonly number[] | null;
  /** How long a fire burns, or the one a lob leaves; 0 for a lob that leaves none. */
  ttlMs?: number;
  tickMs?: number;
  /** How far a lob's arc rises over the straight way, metres. */
  height?: number;
  /** What the fire a lob leaves costs a tick. */
  burn?: number;
}

/** One on the ground or in the air now. */
export interface Hazard {
  readonly id: number;
  readonly kind: HazardKind;
  readonly x: number;
  y: number;
  readonly z: number;
  readonly owner: number | null;
  readonly r: number;
  readonly damage: number;
  readonly warnMs: number;
  /** Where it was thrown from, or starts. */
  readonly fx: number;
  readonly fy: number;
  readonly fz: number;
  ttlMs: number;
  readonly tickMs: number;
  readonly height: number;
  readonly burn: number;
  /** Ms of world time it has lived: it strikes, lands or ends at `warnMs`, a fire at `ttlMs`. */
  age: number;
  /** A fire's burns so far, and the age it spares the player until. */
  ticks: number;
  spared: number;
  /** It has found its ground: at its first step. */
  laid?: boolean;
  /** Its mob was on this screen once. */
  seen: boolean;
  /** The drawing's own: its sheet, and how far along its age it has given off smoke. */
  slot: number;
  trail: number;
  /** Where a lob was at the last step. */
  px: number;
  py: number;
  pz: number;
}

/** How many can lie on the ground at once: marks (rings, lanes and landing spots), of them lobs in the air, and fires. */
export const MARK_CAP = 12;
export const LOB_CAP = 8;
export const FIRE_CAP = 8;

/** Feet this far over the ground or higher are over a slam or a fire: a jump timed to the strike clears both. */
export const CLEAR_M = 0.7;
/** The same for a lob's burst, which is a ball and not a ring: only a player well above it is clear. */
const BURST_UP_M = 1.8;
/** The share of a lob's way at each end where it is not stopped by a wall: the thrower's own hands, and the ground it lands on. */
const FREE_WAY = 0.12;
/** The lob a caller gives no `burn` for leaves a fire that costs this share of its hit each tick. */
const BURN_SHARE = 0.3;

const LIMITS: Record<'r' | 'warnMs' | 'ttlMs', Record<HazardKind, number>> = {
  r: { slam: 3, lob: 2.2, fire: 2, line: 1 },
  warnMs: { slam: 900, lob: 1100, fire: 0, line: 700 },
  ttlMs: { slam: 0, lob: 0, fire: 4000, line: 0 },
};

/** Every hazard alive now, in no order. Read it, never keep one: the bot and the HUD walk it each frame. */
export const hazards: Hazard[] = [];
let nextId = 1;

export const isHazardKind = (k: unknown): k is HazardKind => typeof k === 'string' && Object.hasOwn(LIMITS.r, k);
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const count = (fire: boolean, lobsOnly: boolean) => {
  let n = 0;
  for (const h of hazards) if (lobsOnly ? h.kind === 'lob' : fire ? h.kind === 'fire' && h.ttlMs > 0 : h.kind !== 'fire') n += 1;
  return n;
};

/**
 * Put a hazard in this browser's world. Null when it makes no sense or the ground already holds all it can, and then the
 * monster should not strike either: a blow with no mark is one nobody could have seen.
 */
export function spawnHazard(spec: HazardSpec): Hazard | null {
  const { kind, x, y = NaN, z, from = null, owner = null } = spec;
  if (!isHazardKind(kind) || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const start = from && from.length === 3 && from.every(Number.isFinite) ? from : null;
  const level = Number.isFinite(y) ? y : start ? start[1] : NaN;
  if (!Number.isFinite(level) || ((kind === 'lob' || kind === 'line') && !start)) return null;
  if (kind === 'fire') {
    if (count(true, false) >= FIRE_CAP) retireOldestFire();
  } else if (count(false, false) >= MARK_CAP || (kind === 'lob' && count(false, true) >= LOB_CAP)) return null;
  const damage = num(spec.damage, 0, 500, kind === 'fire' ? 4 : kind === 'line' ? 0 : 15);
  const way = start ? Math.hypot(x - start[0], z - start[2]) : 0;
  const h: Hazard = {
    id: nextId++, kind, x, y: level, z, owner,
    r: num(spec.r, 0.3, 14, LIMITS.r[kind]), damage,
    warnMs: num(spec.warnMs, 1, 20000, LIMITS.warnMs[kind]),
    fx: start ? start[0] : x, fy: start ? start[1] : level, fz: start ? start[2] : z,
    ttlMs: num(spec.ttlMs, 0, 60000, LIMITS.ttlMs[kind]), tickMs: num(spec.tickMs, 100, 10000, 500),
    height: num(spec.height, 0, 30, 1.5 + way * 0.22), burn: num(spec.burn, 0, 500, Math.max(1, Math.round(damage * BURN_SHARE))),
    age: 0, ticks: 0, spared: 0, laid: false, seen: false, slot: -1, trail: 0, px: 0, py: 0, pz: 0,
  };
  hazards.push(h);
  return h;
}

/** The one call the monsters' brain makes: here, and on every friend's screen. */
export function castHazard(spec: HazardSpec): Hazard | null {
  const h = spawnHazard(spec);
  if (h) net.hazard?.(h);
  return h;
}

/** Take every hazard out of the world, striking nobody. */
export function clearHazards() {
  hazards.length = 0;
}

/** The oldest fire goes out at the next step: a new one matters more, and the list is not cut while it is walked. */
function retireOldestFire() {
  let old: Hazard | null = null;
  for (const h of hazards) if (h.kind === 'fire' && h.ttlMs > 0 && (!old || h.age > old.age)) old = h;
  if (old) old.ttlMs = 0;
}

/** Where a lob is `k` (0..1) of its way along: a straight line lifted by a parabola. Written into `out`. */
export function lobAt<P extends Point>(h: Hazard, k: number, out: P): P {
  out.x = h.fx + (h.x - h.fx) * k;
  out.y = h.fy + (h.y - h.fy) * k + 4 * h.height * k * (1 - k);
  out.z = h.fz + (h.z - h.fz) * k;
  return out;
}

/** The lockout key a hit goes to the store under: each monster's own, and each of its kinds of blow. A fire's ticks take
 *  turns at two, since the store refuses a second hit under one key within the half second a tick is long. */
export const hazardKey = (h: Hazard) => `${h.kind}:${h.owner ?? `h${h.id}`}${h.kind === 'fire' ? `:${h.ticks & 1}` : ''}`;

/** Whether solid ground lies between two points (world/segmentProbe.js). */
export type Blocked = (a: Readonly<Point>, b: Readonly<Point>) => boolean;

/** What the rules ask of the world. */
export interface HazardWorld {
  /** Where this browser's player stands. */
  feet: Point;
  /** The world's clock. */
  now: number;
  mob: (id: number) => Mob | null;
  floorAt: FloorAt | null;
  blocked: Blocked | null;
}

/** What the drawing and the store hear. */
export interface HazardSink {
  /** It hit this browser's player. */
  hurt: (h: Hazard) => void;
  struck: (h: Hazard) => void;
  /** A lob came down, or, `short`, met a wall on its way. */
  landed: (h: Hazard, short: boolean) => void;
  ended: (h: Hazard, calledOff: boolean) => void;
}

/** Whether the monster that raised `h` can no longer bring it down: dead, gone, staggered, frozen or in the player's grip. One this browser was
 *  never shown (a friend's, far off) is taken at its caster's word. */
function calledOff(h: Hazard, world: HazardWorld) {
  if (h.owner === null) return false;
  const e = world.mob(h.owner);
  if (!e) return h.seen;
  h.seen = true;
  return isDefeated(e) || !!e.gripped || isStaggered(e, world.now) || heldByIce(e, world.now);
}

/** Whether the player's feet are over the ground `h` lies on, within `r` across and under `up` metres above it. */
function reaches(h: Hazard, world: HazardWorld, up: number) {
  const { x, y, z } = world.feet;
  const d = Math.hypot(x - h.x, z - h.z);
  if (!(d <= h.r)) return false;
  const floor = world.floorAt ? world.floorAt(x, z, y) : null;
  const ground = typeof floor === 'number' && Number.isFinite(floor) ? floor : h.y;
  // The mark climbs with the ground it is drawn on (render/groundDrape.ts) and no further: a wall's top is not in it.
  return Math.abs(ground - h.y) <= DRAPE_STEP + d && y - ground < up;
}

/** Whether nothing solid stands between the middle of `h` and the player: a slam and a burst go through no wall. */
const open = (h: Hazard, { floorAt, feet }: HazardWorld) => blowLands(floorAt, h, h.y, feet, feet.y);

/** The mark sits on the floor under the place it was cast at, whatever height the caller knew. */
function settle(h: Hazard, world: HazardWorld) {
  const floor = world.floorAt ? world.floorAt(h.x, h.z, h.y + 0.5) : null;
  if (typeof floor === 'number' && Number.isFinite(floor)) h.y = floor;
  lobAt(h, 0, _at);
  h.px = _at.x; h.py = _at.y; h.pz = _at.z;
  h.laid = true;
}

const _at = { x: 0, y: 0, z: 0 };
const _was = { x: 0, y: 0, z: 0 };

/** Whether a wall or a roof stops the lob between its last place and this one. */
function wallStops(h: Hazard, world: HazardWorld) {
  const k = h.age / h.warnMs;
  lobAt(h, Math.min(1, k), _at);
  _was.x = h.px; _was.y = h.py; _was.z = h.pz;
  h.px = _at.x; h.py = _at.y; h.pz = _at.z;
  return !!world.blocked && k > FREE_WAY && k < 1 - FREE_WAY && world.blocked(_was, _at);
}

/** The fire a lob leaves, burning from the moment it landed. */
function kindle(h: Hazard, late: number) {
  const fire = spawnHazard({ kind: 'fire', x: h.x, y: h.y, z: h.z, r: h.r, damage: h.burn, owner: h.owner, ttlMs: h.ttlMs, tickMs: h.tickMs });
  if (fire) fire.age = late;
}

/** Every other fire of the same monster spares the player for a tick after `h` burned them, so two patches laid over each
 *  other cost what one does. */
function shareTheBurn(h: Hazard) {
  for (const o of hazards) if (o !== h && o.kind === 'fire' && o.owner !== null && o.owner === h.owner) o.spared = o.age + o.tickMs * 0.98;
}

/** Move every hazard on by `ms` of WORLD time: nothing moves through a hitstop or a pause. */
export function stepHazards(ms: number, world: HazardWorld, sink: HazardSink) {
  if (!(ms > 0)) return;
  const n = hazards.length; // a lob's fire joins the list behind these, and lives from the next step
  let kept = 0;
  for (let i = 0; i < n; i++) {
    const h = hazards[i];
    if (!h.laid) settle(h, world);
    const lives = advance(h, ms, world, sink);
    if (hazards.length < n) return; // the hit ended the world it was in
    if (lives) hazards[kept++] = h;
  }
  if (kept === n) return;
  for (let i = n; i < hazards.length; i++) hazards[kept++] = hazards[i];
  hazards.length = kept;
}

/** They go on for `ms` with nobody at the screen (net/session.ts): what strikes, lands or burns out meanwhile is gone, and no one here is judged by it. */
export function passUnseen(ms: number) {
  let kept = 0;
  for (const h of hazards) {
    h.age += ms;
    if (h.age >= (h.kind === 'fire' ? h.ttlMs : h.warnMs)) continue;
    if (h.kind === 'lob' && h.laid) { lobAt(h, h.age / h.warnMs, _at); h.px = _at.x; h.py = _at.y; h.pz = _at.z; } // or the way it came meanwhile is taken for one straight through a hill
    hazards[kept++] = h;
  }
  hazards.length = kept;
}

/** One hazard's step; whether it lives on. */
function advance(h: Hazard, ms: number, world: HazardWorld, sink: HazardSink) {
  if ((h.kind === 'slam' || h.kind === 'line') && calledOff(h, world)) { sink.ended(h, true); return false; }
  h.age += ms;
  if (h.kind === 'fire') {
    if (h.age >= (h.ticks + 1) * h.tickMs && h.age < h.ttlMs + h.tickMs) {
      h.ticks = Math.floor(h.age / h.tickMs);
      if (h.damage > 0 && h.age >= h.spared && reaches(h, world, CLEAR_M)) { sink.hurt(h); shareTheBurn(h); }
    }
    if (h.age < h.ttlMs) return true;
    sink.ended(h, false);
    return false;
  }
  if (h.kind === 'lob' && wallStops(h, world)) { sink.landed(h, true); return false; }
  if (h.age < h.warnMs) return true;
  if (h.kind === 'line') { sink.ended(h, false); return false; }
  if (h.kind === 'slam') {
    sink.struck(h);
    if (reaches(h, world, CLEAR_M) && open(h, world)) sink.hurt(h);
    return false;
  }
  sink.landed(h, false);
  if (reaches(h, world, BURST_UP_M) && open(h, world)) sink.hurt(h);
  if (h.ttlMs > 0) kindle(h, h.age - h.warnMs);
  return false;
}
