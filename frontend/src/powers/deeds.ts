// deeds.ts: what the three rules (states.ts) ask of the world, answered by the game: who is near, how a wound lands, what is
// drawn and heard. Every wound goes through GameMethods.damageMob, so the kill, its pay and its quests are any other blow's.
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { mobsQuery } from '../ecs/world.ts';
import { GameMethods, type DamageSource } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { isHostile } from '../combat/targeting.ts';
import { blowLands, feetOf } from '../combat/blowPath.ts';
import { reachesDragon } from '../arms/armsWorld.ts';
import { worldNow } from '../game/worldClock.ts';
import { offFace, spreadsTo } from '../world/onTheGround.ts';
import { slideMob } from '../game/mobSlide.ts';
import { bossCombat, BOSS_TARGET_ID, BOSS_BODY_RADIUS } from '../game/bossCombat.js';
import { mindOf, playerBlow } from '../combat/damage.ts';
import { OVER_STEPS_M, bodyRadius } from '../game/mobSlide.ts';
import { KIND, type Element, type Tint } from './elements.ts';
import { fling, hang, heightOf } from './bodies.ts';
import { woken } from './build.ts';
import { goesOff, sound } from './weight.ts';
import { later, lay, middle, show, stage } from './stage.ts';
import { met } from './met.ts';
import { burst, iced, struck, touch, type By, type Hurt, type Meeting, type Way, type World } from './states.ts';

const SOURCE: Record<By, [blow: DamageSource, tick: DamageSource]> = { player: ['player', 'player-dot'], ally: ['ally', 'ally'], friend: ['friend', 'friend'], world: ['hazard', 'hazard'] };


/** Whom a blow of the body may meet: not the village's people, a crusted guardian or an animal minding its own. */
export const mayStrike = (e: Mob) => isHostile(e) && !e.crusted && !e.isStatic;
/** Whether the rules may take hold of it. Spells break on a shield (game/traits.ts), so none looks for whoever is behind one; a blow does, and breaks it. */
export const mayHold = (e: Mob) => mayStrike(e) && e.trait !== 'ward';

const _near: { e: Mob; d: number }[] = [];
/** Hostile bodies within `r` metres (flat) of a place and no more than `up` above or below it, the nearest first; or all that `may` allows. */
export function nearest(at: Point, r: number, but?: Mob, up = 4.5, may: (e: Mob) => boolean = mayHold): Mob[] {
  _near.length = 0;
  for (const e of mobsQuery.entities) {
    if (e === but || !may(e) || Math.abs(e.position.y - at.y) > up) continue;
    const d = Math.hypot(e.position.x - at.x, e.position.z - at.z);
    if (d <= r + bodyRadius(e) * 0.5) _near.push({ e, d });
  }
  return _near.sort((a, b) => a.d - b.d).map((n) => n.e);
}

/** How high over the feet of a low one it is asked: it stands on a shrine's step, whose top lies over its middle. */
const over = (e: Mob, at = middle(e, heightOf(e))) => { at.y = Math.max(at.y, feetOf(e) + 0.9); return at; };
/** Whether nothing stands between a place and a monster: the one rule for every blow (combat/blowPath.ts), and the stone of towers and arches,
 *  which is not ground. `feet` is where one who struck from there would stand. */
export const opens = (from: Point, e: Mob, feet = from.y - 1.1) =>
  blowLands(useGameStore.getState().getMobFloor, from, feet, e.position, feetOf(e)) && (GameMethods.wallBetween?.(from, over(e)) ?? null) === null;
/** The same between two monsters, from over the steps the first may stand in. */
export const opensFrom = (e: { position: Point }, o: Mob) => opens({ x: e.position.x, y: e.position.y + OVER_STEPS_M, z: e.position.z }, o, feetOf(e));
/** `nearest`, but for whoever a wall hides from that place. */
export const inOpen = (at: Point, r: number, up?: number, may = mayHold) => nearest(at, r, undefined, up, may).filter((e) => opens(at, e));
/** The same of a place on the ground. */
export const onOpenGround = (at: Point, r: number, but?: Mob, up?: number, may = mayHold) => nearest(at, r, but, up, may).filter((e) => spreadsTo(at, e));

// The Heart fills from what the player makes happen: the same thing again gives half, something new double.
// A thaw is the ice bursting as well, which fills it by itself.
const lastFilled: { what: string | null; n: number } = { what: null, n: 0 };
const FILL: Partial<Record<Meeting, number>> = { steam: 3, thaw: 5, ice: 4, run: 6, blast: 7, 'burst:fire': 3, 'burst:frost': 4, 'burst:storm': 4, 'burst:void': 4, 'burst:water': 1 };
/** What the spring holds, and what it wells up by in a second: a Heart from meetings alone takes over half a minute without a pause. */
const SPRING = { most: 30, perS: 2.2 };
let spring = SPRING.most, sprungAt = 0;
/** Two elements in one body, which the Journal asks for once; a chain of them is told as one. */
function fillHeart(what: Meeting) {
  const n = FILL[what];
  if (!n || woken()) return;
  const now = worldNow();
  // A pack caught in one burst is one great moment, not a full Heart: meetings pay out of a spring that wells up slowly, or whoever casts all
  // they have at a crowd wakes the Heart every ten seconds.
  spring = Math.min(SPRING.most, spring + Math.max(0, now - sprungAt) / 1000 * SPRING.perS);
  sprungAt = now;
  const share = lastFilled.what === what ? 0.5 ** Math.min(3, ++lastFilled.n) : 2;
  if (lastFilled.what !== what) { lastFilled.what = what; lastFilled.n = 0; }
  const pays = Math.min(spring, n * share);
  if (pays < 1) return;
  spring -= pays;
  useGameStore.getState().gainEmber?.(pays);
}

const feet = (e: Mob | Point): Point => ('position' in e ? { x: e.position.x, y: e.position.y - 0.45, z: e.position.z } : e);
const heart = (e: Mob | Point): Point => ('position' in e ? middle(e, heightOf(e)) : e);

let aloft = false;
/** A spell of the player's sets out: the first body it wounds makes it one that landed, which is what the quests count. */
export const setsOut = () => { aloft = true; };
function lands(by: By) {
  if (!aloft || by !== 'player') return;
  aloft = false;
  useGameStore.getState().onSpellHit?.();
}

export const world: World = {
  now: worldNow,
  blow: () => playerBlow(useGameStore.getState()),
  near: (e, r) => nearest(e.position, r, e).filter((m) => opensFrom(e, m)),
  hurt(e: Mob, damage: number, h: Hurt) {
    const [blow, tick] = SOURCE[h.by];
    if (!(damage > 0)) return;
    if (h.el && h.by === 'player') damage *= mindOf(useGameStore.getState());
    if (h.el === 'fire') melt(e, h.by);
    const hurt = GameMethods.damageMob?.(e.id, Math.max(1, Math.round(damage)), h.el && !(h.arm && e.trait === 'ward') ? KIND[h.el] : 'physical', h.quiet || ((h.force ?? 1) < 3 && !e.crusted) ? tick : blow, h.quiet); // a crust answers any blow
    if (hurt && !h.quiet) lands(h.by);
    if (!hurt || e.dyingUntil && !h.from) return;
    const now = worldNow();
    if (h.stagger && e.health > 0) { e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + h.stagger); e.windupUntil = 0; }
    if (h.from && !e.gripped) slideMob(e, e.position.x - h.from.x, e.position.z - h.from.z, 0.5 * (h.force ?? 1), now, h.toss ?? 0);
  },
  later,
  lift: hang,
  fling(e: Mob, way: Way, by: By, size: number) { fling(e, way, by, size); sound('hurl', e.position, 0.9); },
  ground: (el, at, r, ms, by) => { lay(el, at, r, ms, by); },
  show(what, on, info = {}) {
    const at = heart(on), low = feet(on);
    if (info.by === 'player') fillHeart(what as Meeting);
    if (info.by === undefined || info.by === 'player') met[what] = (met[what] ?? 0) + 1;
    // Told to friends whenever it is this player's doing or their beasts', even from inside a flight they follow for themselves.
    const was = stage.hush;
    // What a friend's own hand sets off here (a body they threw, fire of theirs that spreads) is worked out on this page alone.
    stage.hush = info.by === 'world';
    switch (what) {
      case 'bolt': if (info.to) { show('bolt', 'storm', at, 240, 0.5 + 0.25 * (info.size ?? 1), heart(info.to)); sound('zap', at, 0.9 + Math.random() * 0.4, 25); } break;
      case 'run': show('motes', 'storm', at, 400, 1); show('ring', 'storm', low, 380, 1.8); break;
      case 'catch': show('motes', info.el ?? 'fire', at, 500, info.size ?? 1); if (info.el === 'fire') sound('ignite', at, 1.4, 18); break;
      case 'soak': show('motes', 'water', at, 500, 0.7); break;
      case 'grow': show('grow', 'storm', at, 260, info.size ?? 1); break;
      case 'freeze': show('burst', 'frost', at, 420, 1.2); show('motes', 'frost', at, 600, 1.4); sound('freeze', at, 1.3, 30); break;
      case 'lift': show('ring', 'void', low, 600, 1.5); show('motes', 'void', at, 700, 1); sound('rune', at, 1.3, 20); break;
      case 'steam': case 'thaw': {
        show('steam', 'water', low, 3600, info.r ?? 3);
        show('burst', 'fire', at, 260, 1.4);
        sound('splash', at, 1.6, 30);
        sound('ignite', at, 0.7, 30);
        break;
      }
      case 'ice': show('burst', 'frost', at, 420, 1.6); sound('freeze', at, 1.5, 35); break;
      case 'blast': {
        const r = info.r ?? 5;
        show('flash', 'fire', at, 200, r * 0.8);
        show('ring', 'fire', low, 620, r);
        show('burst', 'fire', at, 700, r);
        show('burst', 'storm', at, 460, r * 0.7);
        goesOff('storm', 1, at);
        goesOff('fire', 3, at);
        sound('magicExplosion', at, 0.75, 60);
        break;
      }
      case 'burst:fire': show('ring', 'fire', low, 560, info.r ?? 4); show('burst', 'fire', at, 560, info.r ?? 4); goesOff('fire', info.size ?? 1, at); break;
      case 'burst:frost': show('shards', 'frost', at, 900, info.r ?? 4); show('ring', 'frost', low, 460, info.r ?? 4); sound('freezeShatter', at, 1, 45); goesOff('frost', info.size ?? 1, at); break;
      case 'burst:storm': show('flash', 'storm', at, 160, 2.4 + (info.size ?? 1)); show('ring', 'storm', low, 420, 3 + (info.size ?? 1)); show('burst', 'storm', at, 380, 2 + (info.size ?? 1)); goesOff('storm', info.size ?? 1, at); break;
      case 'burst:void': if ('id' in on && on.thrownUp) { show('burst', 'steel', at, 300, 1.4); goesOff('steel', 1, at); break; } show('implode', 'void', at, 360, 2.2); show('burst', 'void', at, 420, 2); goesOff('void', info.size ?? 1, at); break;
      case 'burst:water': show('splash', 'water', low, 600, info.r ?? 3); sound('splash', at, 1, 25); break;
    }
    stage.hush = was;
  },
};

/** Fire melts what is frozen before its blow lands: the blow would shatter the ice, and leave no water. */
export function melt(e: Mob, by: By = 'player') { if (iced(e, worldNow())) lightUp(e, 'fire', by); }
/** An element touches it: nothing for what the rules leave alone. */
export const lightUp = (e: Mob, el: Element, by: By = 'player', amount = 1) => (mayHold(e) && !e.dyingUntil ? touch(e, el, world, by, amount) : null);
/** A light blow landed on it. */
export const grow = (e: Mob, by: By = 'player') => { if (mayHold(e) && !e.dyingUntil) struck(e, world, by); };
/** Hears of each breaking blow of the player's as it lands, whatever struck it, and whether that burst anything: the Seed rune (runes/wild.ts). */
export const breaks: { hear: ((e: Mob, any: boolean) => void) | null } = { hear: null };
/** A breaking blow lands on it, the way of `way`: whether anything burst. It comes before the wound, which may fell the body or shatter its ice. */
export function breakIt(e: Mob, way: Way, by: By = 'player') {
  if (e.dyingUntil) return false;
  const any = mayHold(e) && burst(e, world, way, by).length > 0;
  if (by === 'player') breaks.hear?.(e, any);
  return any;
}

const OVER_M = 0.6;
/** Whether the dragon's body comes within `r` of a place. */
export function nearDragon(at: Point, r: number) {
  if (!bossCombat.active || !(bossCombat.health > 0)) return false;
  const pts = bossCombat.hitPoints.length ? bossCombat.hitPoints : [bossCombat.position];
  return pts.some((p) => Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) <= r + BOSS_BODY_RADIUS);
}
/** The dragon, when its body comes within `r` of a place and no wall hides it from there, or from `from`: it takes the wound and holds nothing yet.
 *  `quiet`: again and again, as a tick of something. */
export function woundDragon(at: Point, r: number, damage: number, el: Tint, quiet = false, from = at) {
  // What went off on the ground, or a little in it, is asked about from over it.
  if (!nearDragon(at, r) || !reachesDragon(useGameStore.getState().getMobFloor, offFace(from, bossCombat.position, OVER_M))) return false;
  GameMethods.damageMob?.(BOSS_TARGET_ID, Math.round(damage * (el === 'steel' || el === 'dust' ? 1 : mindOf(useGameStore.getState()))), KIND[el], quiet ? 'player-dot' : 'player', quiet);
  return true;
}
export { rings, ringsRound, TOUCH } from '../game/spellRings.ts';

const _at = new THREE.Vector3();
/** How far along `way` from `a` the first place is, in half metres and no further than `far`, of which `is` holds; or null. */
export function along(a: Point, way: Point, far: number, is: (p: Point) => boolean): number | null {
  for (let d = Math.min(0.5, far); d <= far; d = d < far ? Math.min(d + 0.5, far) : Infinity) if (is(_at.set(a.x + way.x * d, a.y + way.y * d, a.z + way.z * d))) return d;
  return null;
}
