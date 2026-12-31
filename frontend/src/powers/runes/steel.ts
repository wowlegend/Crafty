// steel.ts: the family of the blade: it flies on, it lifts, it keeps the spell, it grows, it goes through.
import * as THREE from 'three';
import type { Mob } from '../../ecs/entity.ts';
import { GameMethods } from '../../GameMethods.ts';
import { slashSweep } from '../../game/meleeString.js';
import { bodyRadius } from '../../game/mobSlide.ts';
import { deeds as feet } from '../../game/playerDeeds.ts';
import { playerFight } from '../../fight/playerFight.ts';
import { worldNow } from '../../game/worldClock.ts';
import { hang } from '../bodies.ts';
import { woken } from '../build.ts';
import { MANA, bladeHolds, emptyBlade, feed, lightBlade } from '../caster.ts';
import { along, breakIt, grow, inOpen, lightUp, mayStrike, nearest, rings, woundDragon, world } from '../deeds.ts';
import type { Cast, Element, Tint } from '../elements.ts';
import { eye } from '../eye.ts';
import { QUICK, floorAt } from '../spells.ts';
import { flights, later, lay, show } from '../stage.ts';
import { S, me, shake, type Blow, type Deed } from './kit.ts';
import type { Place } from '../runes.ts';
import { hanging } from '../states.ts';
import { drink } from '../ward.ts';
import { pounds, slash, sound } from '../weight.ts';

// ---- up, and down again
const LEAP = 8.4, SLAM = -26;
/** How long they hang, and how far the slam reaches, by how great the rune is. */
const upMs = (n: number) => 1600 + 300 * n, slamM = (n: number) => 4.4 + 0.6 * n;
/** The player among those a heavy threw up, until their feet are down; `slam` on the way down. */
export const air = { on: false, slam: false, from: 0 };
/** The one a heavy is on hung before it: the break has flung that one, and it is not caught again. */
let hung = false;
const DOWN = { x: 0, y: -1, z: 0 };
/** How far the player's feet are off what is under them: the land, which the ground index knows, or a tower, a deck, a giant's back, which only
 *  their body does. In water they are on it. */
export const high = () => {
  const b = me();
  if (!b || feet.grounded || playerFight.afloat || playerFight.doing === 'swim') return 0;
  const g = floorAt(b.x, b.z, b.y), under = GameMethods.castWorldRay?.(b, DOWN, 9);
  return Math.min(g === null ? 9 : b.y - g, under?.toi ?? 9.9) - 0.9;
};

/** A crescent of light leaves the blade the way it cut. */
export function crescent(b: Blow, r: number, worth: number, el: Element | null = bladeHolds()) {
  const cut = slashSweep(b.step || 1, b.moves), v = 25;
  const up = cut.cut === 'down' ? 1.25 : cut.cut === 'across' ? 0.12 : 0.55;
  flights.push({
    kind: 'crescent', el: el ?? 'steel', x: b.from.x + b.dir.x * 1.1, y: b.from.y - 0.25, z: b.from.z + b.dir.z * 1.1, vx: b.dir.x * v, vy: eye.dir.y * v * 0.7, vz: b.dir.z * v,
    born: worldNow(), life: 620 + r * 90, r, hit: new Set(), worth, by: 'player', size: 1, tilt: b.slant ?? up * -cut.dir,
  });
  slash(b.heavy ? 2.4 : 1.4, b.from);
}

/** From the air to the ground: everything near is broken, and what hung comes down with you. */
function slamDown(n: number) {
  const b = me(), r = slamM(n);
  air.on = air.slam = false;
  if (!b) return;
  const at = { x: b.x, y: b.y - 0.85, z: b.z }, el = bladeHolds();
  show('burst', 'dust', at, 420, r * 0.8);
  show('arrive', el ?? 'steel', at, 520, r);
  pounds(at, 5);
  let any = false;
  for (const e of nearest(at, r, undefined, 6, mayStrike)) {
    const way = { x: e.position.x - at.x, z: e.position.z - at.z, y: -0.9 };
    if (breakIt(e, way)) any = true;
    world.hurt(e, world.blow('player') * (1.7 + 0.4 * n), { el, by: 'player', arm: true, force: 5, from: at, toss: 1.4, stagger: 900 });
  }
  if (woundDragon(at, r, world.blow('player') * (2 + 0.4 * n), el ?? 'steel')) any = true;
  if (any) { feed(MANA.burst); if (!woken('blade')) emptyBlade(); }
}

// ---- in the blade
const sheath: { el: Cast | null; left: number } = { el: null, left: 0 };

// ---- the great blade
export const GREAT_MS = 340, GREAT_M = 8;
/** `reach` metres long, `over` the player's middle. */
export const great: { el: Tint | null; at: number; dir: THREE.Vector3; side: 1 | -1; reach: number; over: number } = { el: null, at: 0, dir: new THREE.Vector3(), side: 1, reach: GREAT_M, over: 0 };
/** One huge weapon of the element, or of light alone, all the way across; `share` of what it is worth. */
export function swingGreat(tint: Cast | 'gold', n: number, share = 1) {
  const b = me();
  if (!b) return;
  const el = tint === 'gold' ? null : tint;
  Object.assign(great, { el: tint, at: worldNow(), side: great.side === 1 ? -1 : 1, reach: GREAT_M, over: 0 });
  const d0 = great.dir.set(eye.dir.x, 0, eye.dir.z).normalize();
  slash(3, b);
  let met = 0;
  for (const e of inOpen(b, GREAT_M, 5)) {
    const x = e.position.x - b.x, z = e.position.z - b.z, d = Math.hypot(x, z) || 1;
    // It reaches each when the edge does.
    const side = ((x * -d0.z + z * d0.x) / d) * great.side, ahead = (x * d0.x + z * d0.z) / d;
    if (ahead < -0.25 && d > 1.6 + bodyRadius(e)) continue;
    met += 1;
    later(GREAT_MS * (0.25 + 0.25 * (1 - side)), () => {
      breakIt(e, { x: x / d - side * d0.z * 0.6, z: z / d, y: 0.1 });
      world.hurt(e, world.blow('player') * (1.7 + 0.4 * n) * share, { el, by: 'player', force: 5, from: b, toss: 1.2, stagger: 900 });
      if (el) lightUp(e, el);
    });
  }
  later(GREAT_MS * 0.5, () => {
    shake(met ? 1.9 : 0.8);
    along(b, d0, GREAT_M, rings);
    woundDragon({ x: b.x + d0.x * 5, y: b.y, z: b.z + d0.z * 5 }, 4.5, world.blow('player') * (2.4 + 0.5 * n) * share, tint, false, b);
    if (el && el !== 'storm' && el !== 'void') for (const k of [-0.7, 0, 0.7]) lay(el, { x: b.x + (d0.x * Math.cos(k) - d0.z * Math.sin(k)) * 5.4, y: b.y - 0.9, z: b.z + (d0.z * Math.cos(k) + d0.x * Math.sin(k)) * 5.4 }, 1.6, 3800, 'player');
  });
}

// ---- through them
const cut = new Set<Mob>();

export const steel: Record<Place, Deed> = {
  /** Crescent: the string's last blow flies on. */
  blow: { down(b, n) { if (b.finisher && !woken('blade')) crescent(b, 1.7 + 0.35 * n, 0.75 + 0.2 * n); } },
  /** Riser: up they go and you with them; fight up there, and end it with a slam. A greater one leaves more time up there. */
  heavy: {
    down(b, _n, taken) {
      if (!b.heavy || taken || high() <= 1.3) return false;
      air.on = air.slam = true;
      GameMethods.loft?.(SLAM);
      sound('swing:heavy', b.from, 0.7, 24);
      return true;
    },
    meets(e, _way, _b, burst) { if (!burst) hung = hanging(e, worldNow()); },
    met(e, _way, b, n) {
      // Each light blow that lands up there holds the player up. One at the empty air does not, or it would be flight.
      if (!b.heavy) { if (air.on && !air.slam) GameMethods.loft?.(3.1); return; }
      // Up they go after the break, never before it: a break flings whoever hangs.
      if (hung || high() > 1.3 || !hang(e, upMs(n), 'player', true)) return;
      e.liftedUntil = worldNow() + upMs(n);
    },
    done(b, landed) {
      if (!b.heavy || !landed || high() > 1.3) return;
      Object.assign(air, { on: true, slam: false, from: worldNow() });
      GameMethods.loft?.(LEAP);
    },
    step(_dt, n) {
      // The weight is on its way back over the head: nobody falls out of the slam that comes of it, however slow the weapon.
      const { move, ms } = playerFight.me;
      if (air.on && !air.slam && move?.clip === 'charged' && ms < move.live[0][0] && playerFight.rises < 0 && high() > 1.3) GameMethods.loft?.(0);
      if (!air.on || high() >= 0.55 || (!air.slam && worldNow() - air.from < 500)) return; // on a slow machine the first frame of the leap still reads the ground
      if (air.slam) slamDown(n); else air.on = false;
    },
    clear() { air.on = air.slam = false; },
  },
  /** Sheathe: the spell goes into the blade, and the next swings each let it go. */
  spell: {
    thrown(el, n) {
      sheath.el = el;
      sheath.left = 2 + n;
      lightBlade(el, 9000);
      show('motes', el, eye.hand, 420, 1);
      sound('rune', eye.hand, 1.5, 14);
      return true;
    },
    down() {
      if (!sheath.el || sheath.left <= 0) return;
      const el = sheath.el;
      later(40, () => QUICK[el](0.8));
      if (--sheath.left === 0) sheath.el = null;
    },
    clear() { sheath.el = null; sheath.left = 0; },
  },
  /** Great Blade: one huge weapon of it, swung. The storm's is swung where the bolt strikes. */
  great: { replaces: (el) => el !== 'storm', sent: (el, _on, n) => swingGreat(el, n), clear() { great.el = null; } },
  /** Through: you roll through them, and the blade cuts and keeps its element. */
  dodge: {
    rolls() { cut.clear(); slash(1, eye.at); },
    rolling(n) {
      const b = me(), el = bladeHolds();
      if (!b) return;
      for (const e of nearest(b, 1.7, undefined, 2)) {
        if (cut.has(e)) continue;
        cut.add(e);
        world.hurt(e, world.blow('player') * (0.55 + 0.2 * n), { el, by: 'player', force: 2, stagger: 400 });
        show('burst', el ?? 'steel', { x: e.position.x, y: e.position.y + 0.4, z: e.position.z }, 240, 0.9);
        grow(e);
        if (el) { lightUp(e, el, 'player', 0.8); lightBlade(el); }
        feed(MANA.swing);
      }
    },
    clear() { cut.clear(); },
  },
  /** Return: what was parried goes back where it came from. */
  guard: {
    parried(by, n, from) {
      const b = me(), el = bladeHolds(), to = by?.position ?? from;
      if (!b || !to) return;
      const x = to.x - b.x, z = to.z - b.z, d = Math.hypot(x, z) || 1;
      flights.push({ kind: 'crescent', el: el ?? 'steel', x: b.x, y: b.y + 0.2, z: b.z, vx: (x / d) * 26, vy: 0, vz: (z / d) * 26, born: worldNow(), life: 750, r: 1.5 + 0.25 * n, hit: new Set(), worth: 1 + 0.4 * n, by: 'player', size: 1, tilt: 1.3 });
      slash(2, b);
    },
  },
  /** Thirst: a kill heals, and what is too much becomes a shield. */
  kill: { killed(_e, n) { drink(Math.round(S().maxHealth * (0.03 + 0.025 * n))); } },
};
