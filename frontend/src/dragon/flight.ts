// flight.ts: where the Shadow Dragon's body goes, from what its machine (game/dragonMoves.js) has it doing. Pure:
// the component (dragon/Dragon.tsx) hands it the dragon's place and draws it where this says.
import type { Point } from '../types/place.ts';
import { DRAGON_GROWN, type BossCombat } from '../game/bossCombat.ts';
import { DRAGON_MOVES, dashUnderWay, dragonYaw, isDash, wrapAngle } from '../game/dragonMoves.ts';

/** How far its middle stands over the ground it is on. */
export const LANDED_Y = 0.8 * DRAGON_GROWN;
const SKY_UP_M = 13, ORBIT_M = 20, ORBIT_MPS = 11;
/** Over the player's feet, where a swoop passes: a sword reaches it there. */
const SWOOP_OVER_M = 1.7;
/** How near its middle walks up to its prey: its head is 3.9 m ahead of it, and must not be in their face. */
const NEAR_M = 6.9;
const FALL_MPS2 = 34;
const TURN_SKY = 3.4, TURN_GROUND = 1.8;

/** Its place, its heading, and how fast it falls. */
export interface Flier extends Point { yaw: number; vy: number }

/**
 * One frame: moves `at` by `dt` seconds of world time. `prey`: whoever it hunts. Returns 'landed' on the frame a falling dragon meets the ground, else null.
 */
export function flyDragon(rec: BossCombat, at: Flier, { prey, speed, groundY, now, dt }: { prey: Point; speed: number; groundY: number; now: number; dt: number }): 'landed' | null {
  const down = rec.staggerUntil > now || rec.knockdownUntil > now;
  const floor = groundY + LANDED_Y;
  if (rec.pinned) { turn(at, dragonYaw(rec, prey.x - at.x, prey.z - at.z, 0, 0), Infinity, dt); return null; }
  if (down) {
    if (at.y <= floor + 0.05) {
      const landed = at.vy < 0; // its last step down ended just short of the ground
      at.y += (floor - at.y) * Math.min(1, dt * 8);
      at.vy = 0;
      return landed ? 'landed' : null;
    }
    at.vy = (at.vy || 0) - FALL_MPS2 * dt;
    at.y = Math.max(floor, at.y + at.vy * dt);
    const landed = at.y <= floor;
    if (landed) at.vy = 0;
    return landed ? 'landed' : null;
  }
  at.vy = 0;
  const name = rec.move ?? rec.strike;
  if (name && isDash(name)) {
    const m = DRAGON_MOVES[name];
    const air = name === 'swoop';
    const heading = rec.aimHeading;
    if (rec.move && !dashUnderWay(rec, now)) {
      // Lined up on the lane: a swoop drops toward it, a charge scrapes back a step.
      if (air) at.y += (groundY + 8 - at.y) * Math.min(1, dt * 1.6);
    } else {
      const v = m.speed * (rec.strike ? 0.85 : 1) * dt;
      at.x += Math.sin(heading) * v; at.z += Math.cos(heading) * v;
      if (air) {
        const low = Math.max(rec.aimY + SWOOP_OVER_M, floor);
        const to = rec.strike && now > rec.strikeUntil - DRAGON_MOVES.swoop.strikeMs * 0.6 ? low + 6 : low;
        at.y += (to - at.y) * Math.min(1, dt * 5.5);
      } else at.y += (floor - at.y) * Math.min(1, dt * 10);
    }
    turn(at, heading, Infinity, dt);
    return null;
  }
  if (name && 'flyToAim' in DRAGON_MOVES[name]) {
    const left = Math.max((rec.castUntil - now) / 1000, dt);
    const k = Math.min(1, dt / left);
    at.x += (rec.aimX - at.x) * k; at.z += (rec.aimZ - at.z) * k;
    at.y += (rec.aimY + LANDED_Y - at.y) * k;
    turn(at, rec.aimHeading, Infinity, dt);
    return null;
  }
  const dx = prey.x - at.x, dz = prey.z - at.z, d = Math.hypot(dx, dz);
  if (rec.stance === 'sky') {
    // Round the player on a wide circle, leaning in or out to keep it, always the way it is already going.
    let hx = Math.sin(at.yaw), hz = Math.cos(at.yaw);
    if (!name) {
      const side = hx * dz - hz * dx > 0 ? -1 : 1;
      const nx = d > 0.1 ? dx / d : 1, nz = d > 0.1 ? dz / d : 0;
      const lean = Math.max(-1, Math.min(1, (d - ORBIT_M) / 8));
      hx = nz * side * (1 - Math.abs(lean)) + nx * lean; hz = -nx * side * (1 - Math.abs(lean)) + nz * lean;
      turn(at, Math.atan2(hx, hz), TURN_SKY, dt);
      at.x += Math.sin(at.yaw) * ORBIT_MPS * dt; at.z += Math.cos(at.yaw) * ORBIT_MPS * dt;
    } else turn(at, rec.aimHeading, TURN_SKY * 2, dt);
    const up = Math.max(groundY, prey.y) + SKY_UP_M + Math.sin(now * 0.0015) * 1.5;
    at.y += (up - at.y) * Math.min(1, dt * 1.7);
    return null;
  }
  // On the ground: it walks at its prey and turns no faster than a body its size does, so its flank can be won.
  if (name === 'breath') {
    turn(at, rec.strike ? Math.atan2(dx, dz) : rec.aimHeading, rec.strike ? DRAGON_MOVES.breath.turn : TURN_GROUND * 2, dt);
  } else if (name === 'tailSweep') {
    turn(at, rec.aimHeading, Infinity, dt);
  } else if (name && name !== 'takeoff' && name !== 'rage') {
    turn(at, rec.aimHeading, TURN_GROUND * 3, dt);
    // The bite is a lunge: in through its last third.
    if (name === 'bite' && rec.windupUntil - now < 180 && d > 3.9) { at.x += Math.sin(at.yaw) * 7 * dt; at.z += Math.cos(at.yaw) * 7 * dt; }
  } else if (!name) {
    turn(at, dragonYaw(rec, dx, dz, dx, dz), TURN_GROUND, dt);
    const ahead = Math.max(0, Math.cos(wrapAngle(Math.atan2(dx, dz) - at.yaw)));
    if (d > NEAR_M) { at.x += Math.sin(at.yaw) * speed * ahead * dt; at.z += Math.cos(at.yaw) * speed * ahead * dt; }
  }
  const want = floor + (name === 'takeoff' ? 3.4 : 0);
  // Coming in to land it glides down; it does not hang.
  if (at.y > want + 1) at.y = Math.max(want, at.y - 9 * dt); else at.y += (want - at.y) * Math.min(1, dt * 5);
  return null;
}

function turn(at: Flier, want: number | null, rate: number, dt: number) {
  if (want === null) return;
  const gap = wrapAngle(want - at.yaw);
  const most = rate * dt;
  at.yaw = wrapAngle(at.yaw + Math.max(-most, Math.min(most, gap)));
}
