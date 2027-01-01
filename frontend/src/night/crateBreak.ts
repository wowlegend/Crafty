// crateBreak.ts: a weapon crate in the world is broken open by the player's own blows (night/spoils.ts drops it, night/spoilsViews.tsx draws it). A plain one gives at
// the second blow, and each blow it stands beyond that says that something rarer is in it (game/crates.ts BREAKS_AT): its light goes to blue, to gold, and
// to white, and the ground takes it up. So nobody knows until the blow after, and to be told "not yet" is the best of news.
//
// What it holds is rolled, and in the bag, at the first blow, as the page of crates does it (ui/crates/CratePanel.tsx): nobody loses it by walking off.
import { shuts, wakes } from './crateBites.ts';
import { ROOM_M } from './crateHops.ts';
import type { CrateMade, LootDrop } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { cratesQuery, ecs, mobsQuery } from '../ecs/world.ts';
import { AT_FEET_M, BREAKING, BREAKS_AT, CRATE, CRATES_MADE, goesAfter, shownAfter } from '../game/crates.ts';
import { opening } from '../game/crateNews.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { CRATE_RARITIES, CRATE_WEAPONS, type Weapon } from '../game/weapons.ts';
import { GameMethods } from '../GameMethods.ts';
import { mayFlash, maySound } from '../net/gentle.ts';
import { inSession } from '../net/role.ts';
import { slowMoAllowed } from '../game/slowMo.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import { aside, show } from '../powers/stage.ts';
import { NOTE } from '../powers/notes.ts';
import { Vector3 } from 'three';
import type { PlayerId } from '../net/messages.ts';
import { nextSpawnId } from '../systems/_npcShared.js';
import type { Tint } from '../powers/elements.ts';
import { RARITY_FILL } from '../theme/tokens.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.jsx';

const S = useGameStore.getState;
/** How far a blade meets one, metres to its middle, and how far to its side. */
const BLADE_M = 2.9, ASIDE = 0.35, HUNTED_M = 12;
/** It has to have come down, seconds ago; and from one blow on it to the next. */
const REST_S = 0.12, APART_S = 0.15;

const TINT: Readonly<Record<string, Tint>> = { common: 'steel', uncommon: 'steel', rare: 'frost', legendary: 'gold', mythic: 'storm' };
const sparks = (at: Point, up: number, rarity: keyof typeof RARITY_FILL, n: number, own: boolean) => S().triggerGPUSparks?.({ x: at.x, y: at.y + up, z: at.z }, RARITY_FILL[rarity].ring, n, 'fireball', null, own ? undefined : 'theirs');

const WOOD = '#9A6A3C';
const splinters = (at: Point, share: number) => GameMethods.scatter?.breakUp(BLOCK_ID.wood, WOOD, at.x - 0.5, at.y, at.z - 0.5, share);

/** In reach up and down from the middle of a body at `y`: one that lies in a hole at its feet too. */
const level = (c: LootDrop, y: number) => c.position.y - y < 1.8 && c.position.y - y > -3.6;

/** A crate lies there to be struck: down, whole, and nobody is after the player. */
const waits = (c: LootDrop) => c.of === undefined && c.landedAt !== undefined && c.age - c.landedAt > REST_S && c.strike?.burstAt === undefined;

/** The blow that opens it; and what it tells of itself by standing those it has had. One that bites stands one more, which says nothing. */
const standsFor = (c: LootDrop) => BREAKS_AT[c.strike!.won.weapon.rarity] + (c.made === 'bite' ? 1 : 0);
export const tells = (c: LootDrop) => shownAfter(c.strike!.n - (c.made === 'bite' ? 1 : 0));

/** What `c` holds is rolled, and theirs: false when it holds nothing. */
export function rolls(c: LootDrop): boolean {
  if (c.strike) return true;
  opening.quiet = true; // it is told when it is seen
  try { const won = S().openCrate(true, { least: c.least ?? (c.made === 'bite' ? 'rare' : undefined), plus: c.plus }); if (won) c.strike = { n: 0, at: 0, won }; return !!won; } finally { opening.quiet = false; }
}
/** One blow on `c`, seen by the friends who stand about. */
function hit(c: LootDrop) {
  if (!rolls(c)) return;
  const it = c.strike!, p = c.position;
  it.n += 1;
  it.at = c.age;
  if (c.made === 'bite') { if (it.n > 1) shuts(c); else { wakes(c); S().addNotification?.('notice.crateBites', 'warning', { each: true }); } }
  if (it.n >= standsFor(c)) it.burstAt = c.age;
  aside(() => [NOTE.crate, p.x, p.y, p.z, c.spin ?? 0, it.n, CRATE_WEAPONS.findIndex((w) => w === it.won.weapon), CRATES_MADE.indexOf(c.made ?? 'oak')]);
  shows(c, true);
}
/** What that blow looks and sounds like. A friend's shakes nothing here, its rings and its flash come with their other powers (powers/mirror.ts), and its light and
 *  its sounds ask first, as all of theirs do (net/gentle.ts). */
function shows(c: LootDrop, own: boolean) {
  const it = c.strike!, p = c.position, { rarity } = it.won.weapon, at: [number, number, number] = [p.x, p.y + 0.4, p.z], k = CRATE_RARITIES.indexOf(it.burstAt === undefined ? tells(c) : rarity);
  const sound = (name: Parameters<NonNullable<GameState['playSpatialSound']>>[0], pitch: number, far: number) => { if (own || maySound()) S().playSpatialSound?.(name, at, pitch, far); };
  if (it.burstAt === undefined) {
    const now = tells(c);
    sound('crateThud', 1.25 + 0.12 * it.n, 30);
    splinters(p, 0.35);
    sparks(p, 0.5, now, 16 + 14 * it.n, own);
    if (own) S().triggerCameraShake?.(0.35 + 0.35 * it.n);
    if (it.n < 2) return;
    // It held. Something is in there.
    sound('rareDrop', 0.7 + 0.18 * it.n, 40);
    if (own) show('ring', TINT[now], p, 520, 1.6 + 0.9 * it.n);
    if (k >= 3) { sound('dawnSwell', 1.1 + 0.15 * (k - 3), 60); if (own) S().triggerBloomSpike?.(380); }
    return;
  }
  sound('crate', 1, 40);
  if (k >= 2) sound(k >= 3 ? 'victory' : 'fanfare', 1, 60);
  splinters(p, 1.6);
  GameMethods.scatter?.dust(p.x, p.y, p.z, '#EAD9BC', 1.1, 10);
  sparks(p, 0.7, rarity, 50 + 45 * k, own);
  if (!own) return;
  show('ring', TINT[rarity], p, 620, 2.2 + 0.8 * k); show('flash', TINT[rarity], { x: p.x, y: p.y + 0.8, z: p.z }, 170, 1.2 + 0.5 * k);
  S().triggerCameraShake?.(0.8 + 0.3 * k);
  if (k < 3) return;
  S().triggerBloomSpike?.(700);
  const now = performance.now(), s = S();
  if (!inSession() && slowMoAllowed(now, s.slowMoStart, s.juiceIntensity ?? 1)) s.triggerSlowMo(now + 60);
}

/** So many of friends' crates are shown at once, and one they left half broken for so long, seconds. */
const THEIRS_MOST = 12, EACH_MOST = 3, THEIRS_S = 30, BITER_M = 12;
/** Friend `of` has struck the crate at `at` for the `n`th time, and that is in it. */
export function friendCrate(of: PlayerId, at: Point, spin: number, n: number, weapon: Weapon, made?: CrateMade) {
  const all = cratesQuery.entities.filter((c) => c.of !== undefined);
  let c = all.find((o) => o.of === of && Math.hypot(o.position.x - at.x, o.position.z - at.z) < (made === 'bite' && o.made === made ? BITER_M : 0.5) && !o.strike?.burstAt);
  if (c && made === 'bite') { c.position.set(at.x, at.y, at.z); c.spin = spin; } // it hops about between two blows
  if (!c) {
    if (all.length >= THEIRS_MOST || all.filter((o) => o.of === of).length >= EACH_MOST) return;
    c = ecs.add({
      id: nextSpawnId(), isLootDrop: true, crate: true, item: CRATE, xp: 0, of, made, spin, age: 1, landedAt: 0, position: new Vector3(at.x, at.y, at.z), velocity: new Vector3(), landed() {}, taken() {},
      step(it, dt) { it.age += dt; const s = it.strike; return { collected: s?.burstAt === undefined ? it.age - (s?.at ?? 0) > THEIRS_S : it.age - s.burstAt > goesAfter(s.won.weapon.rarity) + BREAKING.goneS, expired: true }; },
    } as LootDrop) as LootDrop;
    c.strike = { n: 0, at: 1, won: { weapon, isNew: false, copies: 0, wonder: null }, told: true };
  }
  const it = c.strike!;
  it.n = n; it.at = c.age;
  if (n >= standsFor(c)) it.burstAt = c.age;
  it.dim = !mayFlash({ x: at.x, y: at.y + 1, z: at.z }, it.burstAt === undefined ? 1 : 3);
  shows(c, false);
}
/** What was in `c` is told, once. */
export function tellCrate(c: LootDrop) {
  if (!c.strike || c.strike.told) return;
  c.strike.told = true;
  emit(EVENTS.crateBroke, c.strike.won);
}
/** What a broken one, or one whose blows have begun, comes to in this step; null for one that only lies there. */
export function stepBroken(c: LootDrop) {
  const from = c.strike?.burstAt;
  if (from === undefined) return null;
  if (c.age - from > BREAKING.toldS) tellCrate(c);
  return { collected: c.age - from > goesAfter(c.strike!.won.weapon.rarity) + BREAKING.goneS, expired: true };
}

/** Somebody near is after the player: what is in a crate is for a quiet moment. The store's `fightSize` is no word for it: that goes on for seven seconds after
 *  the last has fallen, for the music, and a new player's first crate took their blows as if it were a stone. */
export function hunted() {
  const p = playerPoint(S().playerPosition);
  return mobsQuery.entities.some((e) => e.isAggro && !e.passive && !e.isAlly && e.health > 0 && Math.hypot(e.position.x - p.x, e.position.z - p.z) < HUNTED_M);
}

/** A blow from (x, z) the way `yaw`, `reach` metres long: every crate it comes by, once. */
export function strikeCrates(x: number, z: number, yaw: number, reach = BLADE_M) {
  const calm = !hunted(), feet = S().playerPosition.y;
  for (const c of [...cratesQuery.entities]) {
    const dx = c.position.x - x, dz = c.position.z - z, far = Math.hypot(dx, dz);
    if (c.strike && c.age - c.strike.at < APART_S) continue;
    if ((calm || c.bites) && waits(c) && far < reach && level(c, feet) && (far < AT_FEET_M || (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / far > ASIDE)) hit(c);
  }
}
/** The one in reach from where the player stands, or null; `calm`: none while they wait. */
export function crateNear(calm = false): LootDrop | null {
  if (calm && hunted()) return null;
  const p = playerPoint(S().playerPosition);
  let best: LootDrop | null = null, least = BLADE_M;
  for (const c of cratesQuery.entities) { const d = Math.hypot(c.position.x - p.x, c.position.z - p.z); if (waits(c) && d < least && level(c, p.y)) { best = c; least = d; } }
  return best;
}

/** How many of the bag's lie before the player at once. */
export const LAID_MOST = 10;
/** Where the `i`th of `n` goes: a row before the player, and a second behind it. */
export function layPlace(i: number, n: number): { side: number; ahead: number } {
  const row = i < 5 ? 0 : 1, of = row ? n - 5 : Math.min(n, 5), k = i - row * 5, turn = (k - (of - 1) / 2) * (row ? 0.42 : 0.55), r = row ? 3.6 : 2.3;
  return { side: Math.sin(turn) * r, ahead: Math.cos(turn) * r };
}
/** The bag's crates come down before the player, up to LAID_MOST: how many did. None where there is no ground for them. */
export function layCrates(drop: (at: Point, wait: number, away: number) => void): number {
  const s = S(), have = Math.min(LAID_MOST, Math.floor(s.inventory.blocks[CRATE] ?? 0)), p = playerPoint(s.playerPosition), e = s.gameCamera?.matrixWorld?.elements;
  if (!(have > 0) || !e) return 0;
  const way = Math.atan2(-e[8], -e[10]);
  /** Before them, or else the nearest way to it that has ground for most of them: a shop's wall, a slope or those they laid before is no reason to get none. */
  let places: Point[] = [];
  for (const off of [0, 0.7, -0.7, 1.4, -1.4, 2.3, -2.3, Math.PI]) {
    const fx = Math.sin(way + off), fz = Math.cos(way + off);
    const here = Array.from({ length: have }, (_, i) => layPlace(i, have)).flatMap(({ side, ahead }) => {
      const x = p.x + fx * ahead - fz * side, z = p.z + fz * ahead + fx * side, y = s.getMobFloor?.(x, z, p.y + 0.6) ?? null;
      return y !== null && Math.abs(y - (p.y - 0.9)) < 1.6 && !cratesQuery.entities.some((c) => Math.hypot(c.position.x - x, c.position.z - z) < ROOM_M) ? [{ x, y, z }] : [];
    });
    if (here.length > places.length) places = here;
    if (places.length === have) break;
  }
  if (!places.length) return 0;
  const blocks = { ...s.inventory.blocks }, left = (blocks[CRATE] ?? 0) - places.length;
  if (left > 0) blocks[CRATE] = left; else delete blocks[CRATE];
  useGameStore.setState({ inventory: { ...s.inventory, blocks } });
  places.forEach((at, i) => drop(at, i * 0.07, Math.atan2(at.x - p.x, at.z - p.z)));
  return places.length;
}
