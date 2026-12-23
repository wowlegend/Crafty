// moments.ts: what the player does, and what their powers make of it: the blade coming down, whom it meets, a spell thrown,
// a dodge, a kill. The game calls these through GameMethods.powers (arms/strike.ts, Components.jsx); what each rune does at
// its moment is here and nowhere else.
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { worldNow } from '../game/worldClock.ts';
import { HITSTOP } from '../game/trauma.js';
import { slashSweep } from '../game/meleeString.js';
import { bodyRadius } from '../game/mobSlide.ts';
import type { Moves } from '../game/weapons.ts';
import { SPELL, type Cast } from './elements.ts';
import { again, dash, fling, hang, isLoose } from './bodies.ts';
import { AWAKE_MS, awake, build, wears, woken } from './build.ts';
import { MANA, bladeHolds, emptyBlade, feed, lightBlade } from './caster.ts';
import { breakIt, grow, lightUp, mayHold, nearest, setWoken, sound, woundDragon, world } from './deeds.ts';
import { flights, later, lay, show } from './stage.ts';
import { QUICK, eye, floorAt, playerBody } from './spells.ts';
import type { Way } from './states.ts';

const S = () => useGameStore.getState();

/** One coming down of the blade. */
export interface Blow { heavy: boolean; finisher: boolean; step: number; moves: Moves; from: Point; dir: THREE.Vector3 }
let now_: Blow | null = null;
let burst = false;

// ---- in the air (Riser)
const LEAP = 12.4, SLAM = -26, SLAM_M = 5, UP_M = 2.5, UP_MS = 1900;
export const air = { on: false, slam: false, from: 0, top: 0 };
/** How far the player's feet are off the ground. */
const high = () => { const b = playerBody()?.translation(); if (!b) return 0; const g = floorAt(b.x, b.z, b.y); return g === null ? 9 : b.y - 0.9 - g; };

// ---- in the blade (Sheathe): the spell that waits, and how many swings still let it go
export const sheath: { el: Cast | null; left: number } = { el: null, left: 0 };

const crescent = (b: Blow, r: number, worth: number, el = bladeHolds()) => {
  const cut = slashSweep(b.step || 1, b.moves), v = 25;
  const up = cut.cut === 'down' ? 1.25 : cut.cut === 'across' ? 0.12 : 0.55;
  flights.push({
    kind: 'crescent', el: el ?? 'steel', x: b.from.x + b.dir.x * 1.1, y: b.from.y - 0.25, z: b.from.z + b.dir.z * 1.1, vx: b.dir.x * v, vy: eye.dir.y * v * 0.7, vz: b.dir.z * v,
    born: worldNow(), life: 620 + r * 90, r, hit: new Set(), worth, by: 'player', size: 1, tilt: up * -cut.dir,
  });
  sound('swing:heavy', b.from, 1.5, 24);
};

export const floats = () => air.on && !air.slam;

/** The blade comes down, before anyone is met. True when a power has taken the blow for its own. */
export function down(b: Blow): boolean {
  now_ = b;
  burst = false;
  if (b.heavy && wears('steel', 'heavy') && high() > 1.3) {
    air.on = air.slam = true;
    GameMethods.loft?.(SLAM);
    sound('swing:heavy', b.from, 0.7, 24);
    return true;
  }
  if (air.on && !b.heavy) GameMethods.loft?.(3.1);
  if (woken('blade')) crescent(b, b.heavy ? 3.4 : 2.7, b.heavy ? 1.5 : 1);
  else if (b.finisher && wears('steel', 'blow')) crescent(b, 1.7 + 0.35 * wears('steel', 'blow'), 0.75 + 0.2 * wears('steel', 'blow'));
  if (sheath.left > 0 && sheath.el) {
    sheath.left -= 1;
    const el = sheath.el;
    later(40, () => QUICK[el]());
    if (!sheath.left) sheath.el = null;
  }
  return false;
}

/** It meets `e`, before the wound. */
export function meets(e: Mob, way: Way) {
  if (!now_?.heavy) return;
  if (breakIt(e, { ...way, y: 0.12 })) { burst = true; return; }
  if (wears('steel', 'heavy') && high() < 1.3) rise(e);
}
function rise(e: Mob) {
  if (!hang(e, UP_MS, 'player', UP_M)) return;
  e.liftedUntil = worldNow() + UP_MS;
  e.thrownUp = true;
  dash(e, 0, 11, 0);
}
/** And after it. */
export function met(e: Mob, way: Way) {
  if (!now_ || !mayHold(e) || e.dyingUntil) return;
  if (now_.heavy) return;
  if (isLoose(e)) { if (air.on) again(e, 850, way.x, way.z); else fling(e, { x: way.x, z: way.z, y: 0.15 }, 'player', 1); }
  grow(e);
  const el = bladeHolds();
  if (el) lightUp(e, el, 'player', now_.finisher ? 0.8 : 0.5);
}
/** The swing is over; `landed` when it met something. */
export function done(landed: boolean) {
  const b = now_;
  now_ = null;
  if (!b || !landed) return;
  feed(burst ? MANA.burst : MANA.swing);
  if (burst && !woken('blade')) emptyBlade();
  if (b.heavy && wears('steel', 'heavy') && high() < 1.3) { air.on = true; air.slam = false; air.from = worldNow(); GameMethods.loft?.(LEAP); }
}

function slamDown() {
  const b = playerBody()?.translation();
  air.on = air.slam = false;
  if (!b) return;
  const at = { x: b.x, y: b.y - 0.85, z: b.z }, el = bladeHolds(), s = S();
  show('ring', el ?? 'steel', at, 560, SLAM_M * 1.2);
  show('burst', el ?? 'steel', at, 420, SLAM_M * 0.7);
  show('arrive', el ?? 'steel', at, 480, SLAM_M);
  sound('slam', at, 0.85, 45);
  s.triggerCameraShake?.(2.4);
  s.triggerHitstop?.(HITSTOP.heavy * (s.juiceIntensity ?? 1));
  let any = false;
  for (const e of nearest(at, SLAM_M, undefined, 6)) {
    const way = { x: e.position.x - at.x, z: e.position.z - at.z, y: -0.9 };
    world.hurt(e, world.blow('player') * 2.1, { el, by: 'player', force: 5, from: at, toss: 1.4, stagger: 900 });
    if (breakIt(e, way)) any = true;
  }
  if (woundDragon(at, SLAM_M, world.blow('player') * 2.4, el ?? 'steel')) any = true;
  if (any) { feed(MANA.burst); if (!woken('blade')) emptyBlade(); }
}

/** A quick spell is thrown: true when a rune keeps it, and nothing leaves the hand. */
export function thrown(el: Cast): boolean {
  if (!wears('steel', 'spell')) return false;
  sheath.el = el;
  sheath.left = 2 + wears('steel', 'spell');
  lightBlade(el, 9000);
  show('motes', el, eye.hand, 420, 1);
  sound('rune', eye.hand, 1.5, 14);
  return true;
}

/** The great blade: one huge weapon of the element, swung all the way across. */
export const great: { el: Cast | null; at: number; dir: THREE.Vector3; dirR: 1 | -1 } = { el: null, at: 0, dir: new THREE.Vector3(), dirR: 1 };
export const GREAT_MS = 340, GREAT_M = 8;
export function swingGreat(el: Cast) {
  const b = playerBody()?.translation();
  if (!b) return;
  great.el = el;
  great.at = worldNow();
  great.dir.set(eye.dir.x, 0, eye.dir.z).normalize();
  great.dirR = great.dirR === 1 ? -1 : 1;
  sound('swing:heavy', b, 0.55, 40);
  const tier = 1;
  const seen: Mob[] = [];
  for (const e of nearest(b, GREAT_M, undefined, 5)) {
    const x = e.position.x - b.x, z = e.position.z - b.z, d = Math.hypot(x, z) || 1;
    // From one side to the other: it reaches each when the edge does.
    const side = (x * -great.dir.z + z * great.dir.x) / d * great.dirR, ahead = (x * great.dir.x + z * great.dir.z) / d;
    if (ahead < -0.25 && d > 1.6 + bodyRadius(e)) continue;
    seen.push(e);
    later(GREAT_MS * (0.25 + 0.5 * (1 - side) / 2), () => {
      const way = { x: x / d - side * great.dir.z * 0.6, z: z / d, y: 0.1 };
      breakIt(e, way);
      world.hurt(e, world.blow('player') * (1.9 + 0.4 * tier), { el, by: 'player', force: 5, from: b, toss: 1.2, stagger: 900 });
      lightUp(e, el, 'player', 1);
    });
  }
  later(GREAT_MS * 0.5, () => {
    S().triggerCameraShake?.(seen.length ? 1.9 : 0.8);
    if (woundDragon({ x: b.x + great.dir.x * 5, y: b.y, z: b.z + great.dir.z * 5 }, 4.5, world.blow('player') * 3, el)) { /* the dragon has it */ }
    if (el === 'fire') for (const k of [-0.7, 0, 0.7]) lay('fire', { x: b.x + (great.dir.x * Math.cos(k) - great.dir.z * Math.sin(k)) * 5.4, y: b.y - 0.9, z: b.z + (great.dir.z * Math.cos(k) + great.dir.x * Math.sin(k)) * 5.4 }, 1.6, 3800, 'player');
  });
}

// ---- the dodge (Through)
const rolled = new Set<Mob>();
let rolling = false;
/** Every frame of a dodge, and once when it is over. */
export function dodging(on: boolean) {
  if (!on) { if (rolling) rolled.clear(); rolling = false; return; }
  if (!rolling) { rolling = true; rolled.clear(); if (wears('steel', 'dodge')) sound('swing:heavy', eye.at, 1.8, 14); }
  if (!wears('steel', 'dodge')) return;
  const b = playerBody()?.translation(), el = bladeHolds();
  if (!b) return;
  for (const e of nearest(b, 1.7, undefined, 2)) {
    if (rolled.has(e)) continue;
    rolled.add(e);
    world.hurt(e, world.blow('player') * 0.7, { el, by: 'player', force: 2, stagger: 400 });
    show('burst', el ?? 'steel', { x: e.position.x, y: e.position.y + 0.4, z: e.position.z }, 240, 0.9);
    grow(e);
    if (el) { lightUp(e, el, 'player', 0.8); lightBlade(el); }
    feed(MANA.swing);
  }
}

/** Something died of the player's own hand. */
export function killed() {
  const n = wears('steel', 'kill');
  if (n) S().healPlayer?.(Math.round(S().maxHealth * (0.04 + 0.02 * n)));
}

/** The Heart is full, and wakes. */
export function awaken(): boolean {
  if (woken() || !S().spendEmber?.(100)) return false;
  awake.heart = build.heart;
  awake.from = worldNow();
  awake.until = awake.from + AWAKE_MS;
  setWoken(awake.until);
  const b = playerBody()?.translation(), el = bladeHolds() ?? 'storm', s = S();
  if (b) {
    const at = { x: b.x, y: b.y - 0.85, z: b.z };
    show('arrive', el, at, 700, 5.5);
    show('ring', el, at, 800, 8);
    show('flash', el, { ...at, y: b.y }, 200, 3);
    sound('thunder', at, 0.8, 60);
    sound('rune', at, 0.6, 40);
    for (const e of nearest(at, 7)) world.hurt(e, world.blow('player') * 0.6, { el, by: 'player', force: 4, from: at, toss: 1.5, stagger: 1200 });
  }
  s.triggerCameraShake?.(2.6);
  s.triggerBloomSpike?.(220);
  lightBlade(el === 'steel' as never ? 'storm' : el as Cast, AWAKE_MS);
  return true;
}

/** One frame of what the moments left under way. */
export function stepMoments() {
  if (air.on) {
    const h = high();
    if (h < 0.55 && (air.slam || worldNow() - air.from > 250)) { if (air.slam) slamDown(); else air.on = false; }
  }
  if (awake.heart && worldNow() >= awake.until) { awake.heart = null; emptyBlade(); }
}
export function clearMoments() { air.on = air.slam = false; sheath.el = null; sheath.left = 0; great.el = null; awake.heart = null; rolled.clear(); rolling = false; now_ = null; }
export { SPELL };
