// bodies.ts: monsters off their feet. One that hangs floats where it is until its time is up; one that is flung flies the
// way of the blow, through everyone in it, and passes on whatever it holds (rule one). While either lasts the monster is
// `gripped`: this owns where it is, and it neither walks nor strikes (systems/AIWorkerSystem.tsx).
import type { EntityId, Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { isHostile } from '../combat/targeting.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { bodySizeOf, slideMob } from '../game/mobSlide.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';
import { worldNow } from '../game/worldClock.ts';
import { spreadsTo } from '../world/onTheGround.ts';
import { feetOf } from '../combat/blowPath.ts';
import { net } from '../net/role.ts';
import { reached, dragonOnLine } from '../arms/armsWorld.ts';
import { hurtDragon } from '../arms/strike.ts';
import { OVER_STEPS_M, bodyRadius } from '../game/mobSlide.ts';
import { burning, charged, touch, wet, type By, type Way, type World } from './states.ts';
import { isMighty } from '../game/eliteRank.ts';
import { show } from './stage.ts';

/** How high the void hangs one, and how high and how fast a blade throws it. A cut from the ground has to reach it: at a metre and a half the sword's
 *  light one went by under the feet of a Husk for the first second. */
const HANG_M = 1.3, UP_M = 2.5, UP_MPS = 11;
const FALL = 20;
const FLING_MPS = 26;
/** On the caster's light blow: what one it meets takes, what each costs it, and where it ends. */
const WORTH = { through: 1.5, bump: 0.5, land: 0.6, wall: 1.7 };

interface Loose { e: Mob; vx: number; vy: number; vz: number; flying: boolean; until: number; by: By; hit: Set<EntityId>; size: number; dragon: boolean; phase: number; high: number; inHand?: boolean }
const loose = new Map<Mob, Loose>();
export const isLoose = (e: Mob) => loose.has(e);
export const inFlight = (e: Mob) => !!loose.get(e)?.flying;

/** Whether it can leave the ground: not a guardian's body, or a captain. In a mission only the Ember Rift and the Lantern Road are built to have them thrown about. */
const light = (e: Mob) => isHostile(e) && !e.isStatic && !e.crusted && !isMighty(e) && (!e.mission || e.mission === 'rift' || e.mission === 'lanterns') && !e.dyingUntil;
/** And whether it can be taken hold of here: not one another browser runs. */
export const canLift = (e: Mob) => light(e) && !e.remote;

const groundAt = (x: number, z: number, y: number) => {
  const s = useGameStore.getState();
  return floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, x, z, y) ?? -Infinity;
};

/** `up`: a blade throws it up, and nothing of the void is in it. A friend's page has said so of one it lifted (net/holdSync.ts). */
export function hang(e: Mob, ms: number, by: By, up = !!e.thrownUp && (e.liftedUntil ?? 0) > worldNow(), high = up ? UP_M : HANG_M) {
  // The browser that runs it hangs it up, once it hears.
  if (e.remote ? !light(e) : !canLift(e) || (e.gripped && !loose.has(e))) return false;
  e.thrownUp = up;
  if (e.remote) return true;
  e.gripped = true;
  e.slide = null;
  e.toss = undefined;
  e.windupUntil = 0;
  loose.set(e, { e, vx: 0, vy: up ? UP_MPS : 2.5, vz: 0, flying: false, until: worldNow() + ms, by, hit: new Set([e.id]), size: 1, dragon: false, phase: Math.random() * 6, high });
  return true;
}

/** The hand takes it: it goes where `heldAt` puts it until it is flung. */
export function grip(e: Mob) {
  if (loose.has(e)) loose.get(e)!.until = worldNow() + 60000;
  else if (e.remote || !hang(e, 60000, 'player')) return false;
  loose.get(e)!.inHand = true;
  e.liftedUntil = worldNow() + 60000;
  return true;
}
const asked = new WeakMap<Mob, number>();
/** For one another browser runs: it is asked for, and can be gripped once it is here. Whether it may come. */
export function asks(e: Mob) {
  if (!e.remote || !light(e) || !net.takes) return false;
  if (worldNow() - (asked.get(e) ?? -Infinity) > 600) { asked.set(e, worldNow()); net.takes(e); }
  return true;
}
export function heldAt(e: Mob, x: number, y: number, z: number, k: number) {
  const l = loose.get(e);
  if (!l?.inHand) return false;
  e.position.x += (x - e.position.x) * k;
  e.position.y += (y - e.position.y) * k;
  e.position.z += (z - e.position.z) * k;
  return true;
}

/** The hand opens: it comes down where it is. */
export function putDown(e: Mob) {
  const l = loose.get(e);
  if (!l?.inHand) return;
  l.inHand = false;
  l.until = worldNow();
}

/** Push a hanging one: it drifts. */
export function nudge(e: Mob, x: number, y: number, z: number) {
  const l = loose.get(e);
  if (l && !l.flying) { l.vx += x; l.vy += y; l.vz += z; }
}

/** Struck in the air: it hangs on, and drifts the way of the blow. */
export function again(e: Mob, ms: number, x: number, z: number) {
  const l = loose.get(e);
  if (!l || l.flying) return;
  l.until = Math.max(l.until, worldNow() + ms);
  e.liftedUntil = l.until;
  const d = Math.hypot(x, z) || 1;
  l.vx = (x / d) * 1.6;
  l.vz = (z / d) * 1.6;
  l.vy = Math.max(l.vy, 1.8);
}

/** Told of each one the player throws that this browser runs: a bond has it caught again (bondDeeds.ts). */
export const throws: { told: ((e: Mob) => void) | null } = { told: null };
export function fling(e: Mob, way: Way, by: By, size: number, mps = FLING_MPS) {
  if (e.remote) { if (light(e)) net.throws?.(e, way, size); return; }
  let l = loose.get(e);
  if (!l) { if (!hang(e, 100, by)) return; l = loose.get(e)!; }
  const d = Math.hypot(way.x, way.z) || 1;
  l.flying = true;
  l.inHand = false;
  l.until = worldNow() + 1500;
  l.by = by;
  l.size = size;
  l.vx = (way.x / d) * mps;
  l.vz = (way.z / d) * mps;
  l.vy = 3 + (way.y ?? 0) * FLING_MPS;
  l.until = worldNow() + 1500;
  if (by === 'player') throws.told?.(e);
}

function letGo(l: Loose) {
  loose.delete(l.e);
  l.e.gripped = false;
  l.e.snapSync = true;
  l.e.liftedUntil = 0;
  l.e.thrownUp = false;
}

/** What it holds goes over to what it meets. */
function passOn(from: Mob, to: Mob, w: World, by: By) {
  const now = w.now();
  if (burning(from, now)) touch(to, 'fire', w, by);
  if (charged(from, now)) touch(to, 'storm', w, by);
  if (wet(from, now)) touch(to, 'water', w, by);
}

/** Whether one that flies or falls gets to another, or a wall is between them. */
const meets = (e: Mob, o: Mob) => spreadsTo({ x: e.position.x, y: feetOf(e), z: e.position.z }, o);

function land(l: Loose, w: World, wall: boolean) {
  const { e } = l, at = e.position, blow = w.blow(l.by), thrown = e.thrownUp;
  letGo(l);
  const worth = l.flying ? (wall ? WORTH.wall : WORTH.land * 1.6) : WORTH.land;
  const el = thrown ? null : 'void' as const;
  show('ring', el ?? 'steel', { x: at.x, y: at.y - 0.4, z: at.z }, 520, l.flying ? 3 : 1.6);
  if (l.flying) show('burst', 'dust', at, 400, 2);
  w.hurt(e, blow * worth, { el, by: l.by, force: l.flying ? 4 : 2, stagger: 900 });
  if (!l.flying) return;
  for (const o of [...reached(at.x, at.y, at.z, 2.6, 3)]) {
    if (o === e || l.hit.has(o.id) || !isHostile(o) || !meets(e, o)) continue;
    w.hurt(o, blow * 0.9, { el, by: l.by, force: 3, from: at, stagger: 700 });
    passOn(e, o, w, l.by);
  }
}

/** One frame, `dt` world seconds. */
export function stepBodies(dt: number, w: World) {
  if (dt <= 0 || !loose.size) return;
  const now = worldNow();
  for (const l of [...loose.values()]) {
    const { e } = l;
    if (e.remote) { loose.delete(e); e.gripped = false; continue; } // another browser runs it now, and says how it hangs
    if (e.dyingUntil || !mobsQuery.entities.includes(e)) { letGo(l); continue; }
    e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + 300);
    e.snapSync = true;
    const floor = groundAt(e.position.x, e.position.z, e.position.y + 0.3);
    if (l.inHand) continue;
    if (!l.flying) {
      if (now >= l.until || !(e.liftedUntil! > now)) {
        l.vy -= FALL * dt;
        e.position.y += l.vy * dt;
        if (!Number.isFinite(floor) || e.position.y <= floor + 0.5) { if (Number.isFinite(floor)) e.position.y = floor + 0.5; land(l, w, false); }
        continue;
      }
      // Drawn up to its height as a cork is, turning a little, and what pushed it dies away.
      const to = (Number.isFinite(floor) ? floor : e.position.y - l.high) + 0.5 + l.high + Math.sin(now * 0.0024 + l.phase) * 0.16;
      l.vy += (to - e.position.y) * 26 * dt - l.vy * 5 * dt;
      const k = Math.exp(-2.6 * dt);
      l.vx *= k;
      l.vz *= k;
      const nx = e.position.x + l.vx * dt, nz = e.position.z + l.vz * dt, ahead = groundAt(nx, nz, e.position.y + 0.3);
      if (!(ahead > e.position.y + 0.6)) { e.position.x = nx; e.position.z = nz; } else l.vx = l.vz = 0;
      e.position.y += l.vy * dt;
      continue;
    }
    l.vy -= 9 * dt;
    // A house or a tower is not ground, and stops it all the same; the steps it stands in do not.
    const { x, z } = e.position, y = e.position.y + OVER_STEPS_M;
    if ((GameMethods.wallBetween?.({ x, y, z }, { x: x + l.vx * dt, y: y + l.vy * dt, z: z + l.vz * dt }) ?? null) !== null) { land(l, w, true); continue; }
    const steps = Math.max(1, Math.ceil((Math.hypot(l.vx, l.vy, l.vz) * dt) / 0.6));
    for (let i = 0; i < steps && loose.has(e); i++) {
      const nx = e.position.x + (l.vx * dt) / steps, nz = e.position.z + (l.vz * dt) / steps;
      const g = groundAt(nx, nz, e.position.y + 0.5);
      if (g + 0.5 > e.position.y + 0.9) { land(l, w, true); break; }
      e.position.x = nx;
      e.position.z = nz;
      e.position.y += (l.vy * dt) / steps;
      if (e.position.y <= g + 0.5) { e.position.y = g + 0.5; land(l, w, false); break; }
      for (const o of [...reached(e.position.x, e.position.y, e.position.z, bodyRadius(e) + 0.55, 2.2)]) {
        if (l.hit.has(o.id) || !isHostile(o) || !meets(e, o)) continue;
        l.hit.add(o.id);
        const blow = w.blow(l.by);
        w.hurt(o, blow * WORTH.through * (0.7 + 0.3 * l.size), { el: e.thrownUp ? null : 'void', by: l.by, force: 4, stagger: 900 });
        slideMob(o, l.vx + (o.position.x - e.position.x) * 8, l.vz + (o.position.z - e.position.z) * 8, 2.4, now, 1);
        // One that hangs in the way is sent on.
        if (loose.has(o) && !loose.get(o)!.flying) fling(o, { x: l.vx, z: l.vz }, l.by, l.size);
        passOn(e, o, w, l.by);
        w.hurt(e, blow * WORTH.bump, { el: 'void', by: l.by, quiet: true });
        l.vx *= 0.88;
        l.vz *= 0.88;
        if (e.dyingUntil) break;
      }
      if (!l.dragon && dragonOnLine(e.position.x, e.position.y, e.position.z, 0, 0, 0, bodyRadius(e) + 0.5)) {
        l.dragon = true;
        hurtDragon(Math.round(w.blow(l.by) * 2.6), 'arcane');
        land(l, w, true);
      }
    }
    if (loose.has(e) && now > l.until) land(l, w, false);
  }
}

export function dropBodies() { for (const l of [...loose.values()]) letGo(l); }
export const heightOf = (e: Mob) => bodySizeOf(e)[1];
