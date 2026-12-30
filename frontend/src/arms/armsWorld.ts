// armsWorld.ts — what a weapon leaves in the world once it has been swung: a thrown axe, a wave of light off a great
// sword, shards about to reach the next frozen monster, bolts, rings and ice. Plain records in module state, stepped on
// world time by arms/ArmsVfx.tsx, which draws them; nothing here touches React or THREE.
import { show as strikeSky } from '../powers/stage.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import { mobsQuery } from '../ecs/world.ts';
import { GameMethods, type DamageKind, type DamageSource } from '../GameMethods.ts';
import { canPlayerDamage } from '../combat/targeting.ts';
import { bossCombat, BOSS_TARGET_ID, BOSS_BODY_RADIUS } from '../game/bossCombat.ts';
import { blowLands, feetOf, feetUnderSwing, lineOpen } from '../combat/blowPath.ts';
import { worldNow } from '../game/worldClock.ts';
import { bodyRadius } from '../game/mobSlide.ts';
import { mayFlash, mayLightHere } from '../net/gentle.ts';
import type { PlayerId } from '../net/messages.ts';
import { players } from '../net/players.ts';
import { stage, type Mirrored } from '../powers/stage.ts';
import { SHARD_RADIUS, SHARD_SHARE, SHARD_DELAY_MS, isFrozen } from '../game/frost.ts';

/** Something thrown: a heavy's axe, which comes back, or a wave of light, which does not. */
export interface Flight extends Point, Mirrored {
  kind: 'axe' | 'wave';
  /** Its way, flat and of length 1. */
  dx: number;
  dz: number;
  /** Metres it flies out, and has flown. */
  reach: number;
  gone: number;
  speed: number;
  back: boolean;
  /** Whom it has hit on this leg, by id. */
  hit: Set<number | string>;
  width: number;
  spin: number;
  giant: boolean;
  /** It is back in the hand, which is about `at`. */
  home?(at: Point): void;
  /** The weapon to draw, of an axe. */
  weapon?: string | null;
  /** `mob` is null for the dragon. */
  onHit(mob: Mob | null, flight: Flight): void;
  /** An axe is as far out as it goes. */
  onTurn?(): void;
  /** Another player's shows once there is room for its light (net/gentle.ts). */
  shown?: boolean;
}
export const flights: Flight[] = [];
/** Blows due later on the world clock. */
const due: { at: number; id: EntityId; damage: number; type?: DamageKind; source?: DamageSource }[] = [];

type Ring = { r: number; color: string };
type Way = { dx: number; dz: number };
/** What each picture needs beside its place: `r` its reach, (dx, dz) its way, `wide` how
 *  thick it is, `seed` what its lumps and kinks are drawn by. */
interface Looks {
  burst: { seed: number };
  nova: { r: number };
  /** `bare`: the ground's own, with no light in it (fight/effects.ts draws its cracks and dust, and with `hot` the fire in them). */
  quake: Ring & { seed: number; bare?: boolean; hot?: boolean };
  whirl: Ring;
  flash: Ring;
  gust: Ring & Way;
  thrust: Ring & Way;
}
export type PictureKind = keyof Looks;
export type Picture = { [K in PictureKind]: Point & Mirrored & Looks[K] & { kind: K; at: number; life: number; /** It came too soon after other lights to be one (net/gentle.ts). */ dim?: boolean } }[PictureKind];
/** One-shot pictures for ArmsVfx, dropped when their life is over. */
export const pictures: Picture[] = [];

/** Lightning from `from` to `to`: the powers' own (powers/PowersRig.tsx draws it), so that there is one kind in the world. */
export const lightning = (from: Point, to: Point, size = 1, life = 280) => { strikeSky('bolt', 'storm', { x: from.x, y: from.y, z: from.z }, life, size, to); };

/** The blades of light that circle whoever wears the Ghost Blades or has taken the Rift's: how many, and whether they reach wide. */
export interface Circling { n: number; wide: boolean }
/** The player's own (relicPowers.ts lays them), and friends' as their pages told them (powers/mirror.ts). */
export const circling = { own: { n: 0, wide: false } as Circling, theirs: new Map<PlayerId, Circling>() };

const PICTURE_CAP = 48;
/** Show one picture from world time now for `life` ms. */
export function show<K extends PictureKind>(kind: K, life: number, fields: Point & Looks[K] & Mirrored) {
  const p = { kind, at: worldNow(), life, told: stage.hush, ...fields } as Picture; // `fields` are the ones its kind needs
  if (stage.theirs && !(p.kind === 'quake' && p.bare) && !mayFlash(p, 'r' in p ? p.r : 1)) return p;
  if (!stage.theirs && (p.kind === 'flash' || p.kind === 'nova')) p.dim = !mayLightHere('own', p, p.r);
  if (pictures.length >= PICTURE_CAP) pictures.shift();
  pictures.push(p);
  return p;
}

/** Everything the player may hit within `r` (flat) of (x, z), feet within `up` of `y`; the dragon as its target id. */
export function* reached(x: number, y: number, z: number, r: number, up = 3): Generator<Mob> {
  for (const e of mobsQuery.entities) {
    if (!canPlayerDamage(e) || Math.abs(e.position.y - y) > up) continue;
    if (Math.hypot(e.position.x - x, e.position.z - z) <= r + bodyRadius(e)) yield e;
  }
}
/** Whether a blow from chest height at `from` gets to this mob, or a wall stops it. */
export const reachesMob = (floorAt: GameState['getMobFloor'], from: Point, e: Mob) => blowLands(floorAt, from, feetUnderSwing(from.y), e.position, feetOf(e));
/** The same of the dragon: to its head, its chest or its hips, or to where an edge met it (`met`), past the ground and past the stone of ruins,
 *  towers and arches, which is not ground. It fights among those of its lair. */
export function reachesDragon(floorAt: GameState['getMobFloor'], from: Point, met?: Point) {
  if (!bossCombat.active) return true; // no body to look for yet
  const open = (p: Point) => lineOpen(floorAt, from.x, from.y, from.z, p.x, p.y, p.z) && (GameMethods.wallBetween?.(from, p) ?? null) === null;
  return (bossCombat.hitPoints.length ? bossCombat.hitPoints : [bossCombat.position]).some(open) || !!met && open(met);
}

/** Whether the dragon's head, chest or hips come within `r` of the segment from (x, y, z) along (dx, dz) for `len`. */
export function dragonOnLine(x: number, y: number, z: number, dx: number, dz: number, len: number, r: number) {
  if (!bossCombat.active || !(bossCombat.health > 0)) return false;
  const pts = bossCombat.hitPoints.length ? bossCombat.hitPoints : [bossCombat.position];
  for (const p of pts) {
    if (!p || Math.abs(p.y - y) > 3.2) continue;
    const along = Math.min(len, Math.max(0, (p.x - x) * dx + (p.z - z) * dz));
    if (Math.hypot(p.x - x - dx * along, p.z - z - dz * along) <= r + BOSS_BODY_RADIUS) return true;
  }
  return false;
}

export function launch(f: Omit<Flight, 'gone' | 'back' | 'hit' | 'spin'>) {
  flights.push({ gone: 0, back: false, hit: new Set(), spin: 0, ...f });
}

/** The axe that `weapon` is, is out of the hand: the player's own, or friend `whose`'s. */
export const axeAway = (weapon: unknown, whose?: number) => flights.some((f) => f.kind === 'axe' && f.weapon === weapon && f.theirs === whose);
/** The hand wants its axe: it comes home at once, and fast. */
export function callAxe() {
  for (const f of flights) if (f.kind === 'axe' && f.theirs === undefined) { if (!f.back) { f.back = true; f.hit.clear(); f.onTurn?.(); } f.speed = 75; }
}

/** The shards of a monster that broke at `at` ({ x, y, z }): everything near that they get to (`gets`) takes some, and the frozen break in turn. */
export function throwShards(at: Point, maxHealth: number, gets: (e: Mob) => boolean) {
  const now = worldNow();
  show('burst', 700, { x: at.x, y: at.y + 0.9, z: at.z, seed: Math.random() });
  for (const e of reached(at.x, at.y, at.z, SHARD_RADIUS)) {
    if (e.passive || !gets(e)) continue;
    const far = Math.hypot(e.position.x - at.x, e.position.z - at.z);
    due.push({ at: now + SHARD_DELAY_MS * (isFrozen(e, now) ? 0.6 + far / SHARD_RADIUS : 0.4), id: e.id, damage: Math.max(4, Math.round(maxHealth * SHARD_SHARE)) });
  }
}

/** A blow of `damage` on `id` after `ms` of world time; `source` as damageMob's. */
export const strikeLater = (id: EntityId, damage: number, ms: number, type: DamageKind = 'iceball', source: DamageSource = 'player') => { due.push({ at: worldNow() + ms, id, damage, type, source }); };

/** One frame: `dt` world seconds, `player` where a thrown axe comes back to, `floorAt` the ground whose walls stop a blow. */
export function stepArms(dt: number, player: Point, floorAt: GameState['getMobFloor'] = null) {
  const now = worldNow();
  for (let i = due.length - 1; i >= 0; i--) {
    if (due[i].at > now) continue;
    const [d] = due.splice(i, 1);
    GameMethods.damageMob?.(d.id, d.damage, d.type || 'iceball', d.source || 'player');
  }
  for (let i = pictures.length - 1; i >= 0; i--) if (now - pictures[i].at > pictures[i].life) pictures.splice(i, 1);
  if (dt <= 0) return;
  for (let i = flights.length - 1; i >= 0; i--) if (stepFlight(flights[i], dt, player, floorAt)) flights.splice(i, 1);
}

/** What flies stops this far before old stone, metres. */
const OFF_STONE_M = 0.1;

/** Moves one flight; true when it is over. */
function stepFlight(f: Flight, dt: number, player: Point, floorAt: GameState['getMobFloor']) {
  f.spin += dt * 22;
  if (f.theirs !== undefined) f.shown ||= f.kind === 'axe' || !!mayFlash(f, f.width);
  if (f.theirs !== undefined) { const p = players().find((q) => q.id === f.theirs); if (!p) return true; player = p; }
  let step = f.speed * dt;
  if (!f.back) {
    // Out it goes no further than it may, however long the frame: past the end of its way is past the wall that ends it. Old stone stops it too.
    step = Math.min(step, Math.max(0, f.reach - f.gone));
    const stone = GameMethods.wallBetween?.(f, { x: f.x + f.dx * step, y: f.y, z: f.z + f.dz * step }) ?? null;
    if (stone !== null) { step = Math.max(0, stone - OFF_STONE_M); f.reach = f.gone + step; }
  } else {
    const tx = player.x - f.x, ty = player.y + 0.2 - f.y, tz = player.z - f.z;
    const d = Math.hypot(tx, ty, tz);
    if (d <= step + 0.8) { f.home?.(player); return true; }
    f.dx = tx / d;
    f.dz = tz / d;
    f.y += (ty / d) * step;
  }
  f.x += f.dx * step;
  f.z += f.dz * step;
  f.gone += step;
  if (f.theirs === undefined) for (const e of reached(f.x, f.y - 0.5, f.z, f.width)) if (!f.hit.has(e.id) && reachesMob(floorAt, f, e)) { f.hit.add(e.id); f.onHit(e, f); }
  if (f.theirs === undefined && !f.hit.has(BOSS_TARGET_ID) && dragonOnLine(f.x, f.y, f.z, f.dx, f.dz, 0, f.width) && reachesDragon(floorAt, f)) { f.hit.add(BOSS_TARGET_ID); f.onHit(null, f); }
  if (f.gone < f.reach) return false;
  if (f.kind === 'axe' && !f.back) { f.back = true; f.hit.clear(); f.onTurn?.(); return false; }
  return !f.back;
}

/** @internal Tests, and a world left behind. */
export function resetArms() {
  flights.length = 0;
  due.length = 0;
  pictures.length = 0;
}
