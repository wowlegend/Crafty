// crateBites.ts: one chest in some is not one (scripts/art/forge/arms/crate_bite.py). The first blow wakes it: it hops after the player, opens wide, and snaps. Its mouth
// stands open long enough to step aside or to hit it in the teeth, which shuts it; and what it kept in its belly is worth a rare weapon at the least.
// A bite never fells anybody, and nothing of it is a fight to the rest of the game: it is a chest, broken open by one blow more (crateBreak.ts).
import type { LootDrop } from '../ecs/entity.ts';
import type { Flat } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';

const S = useGameStore.getState;
/** How many a player has had before one may turn up, and then one in so many. */
const BEFORE = 4, ONE_IN = 9;
export const isBiter = (u: number) => S().crates.opened >= BEFORE && u < 1 / ONE_IN;

/** Seconds from waking to the first bite, from one to the next, and from a blow in the teeth to the next. */
const WAKES_S = 1.1, APART_S = 1.5, SHUT_S = 1.0;
/** It stands open for so long, seconds, then jumps for as long as this, and reaches so far, metres. */
export const GAPES_S = 0.5, SNAPS_S = 0.14;
const REACH_M = 1.55, LEAP_M = 1.3, NOSE_M = 0.95;
/** It comes after whoever is this near, a hop at a time, metres and metres a second. */
const SEES_M = 11, PACE = 2.6, HOP_S = 0.42;
/** What a bite costs, a share of the most health there is; one who has no more than LEAST of it left it only frightens. */
const HURTS = 0.09, LEAST = 0.15;

/** It is awake: how old it is as it does the next thing. */
export const wakes = (c: LootDrop) => { c.bites = { next: c.age + WAKES_S }; says(c, 'roar', 1.9); };
/** Hit in the teeth. */
export const shuts = (c: LootDrop) => { if (c.bites) { c.bites.next = c.age + SHUT_S; } };
const says = ({ position: p }: LootDrop, name: 'roar' | 'crateThud' | 'shipCreak', pitch: number) => S().playSpatialSound?.(name, [p.x, p.y + 0.4, p.z], pitch, 30);

/** How far its lid is up, radians, and how high it is off the ground, metres, for whoever draws it. */
export function mouth(c: LootDrop): { lid: number; up: number } {
  if (!c.bites) return { lid: 0, up: 0 };
  const t = c.age - c.bites.next;
  if (t >= 0) return t < GAPES_S ? { lid: 1.15 * Math.min(1, t / 0.16) + 0.05 * Math.sin(t * 50), up: 0 } : { lid: 1.2 * (1 - (t - GAPES_S) / SNAPS_S), up: 0.34 * Math.sin(Math.PI * Math.min(1, (t - GAPES_S) / SNAPS_S)) };
  const hop = c.bites.hops ? Math.abs(Math.sin((c.age / HOP_S) * Math.PI)) : 0;
  return { lid: 0.16 + 0.22 * Math.abs(Math.sin(c.age * 7)) * (c.bites.hops ? 1 : 0.6), up: 0.2 * hop };
}

/** One step of one that is awake. `free`: whether it may stand at a place. */
export function stepBites(c: LootDrop, dt: number, to: Flat, free: (x: number, z: number) => boolean) {
  const b = c.bites!, p = c.position, dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz) || 1e-6, t = c.age - b.next;
  const goes = (by: number) => { const x = p.x + (dx / d) * by, z = p.z + (dz / d) * by; if (by > 0 && free(x, z)) { p.x = x; p.z = z; } };
  b.hops = false;
  if (d > SEES_M) { b.next = c.age + WAKES_S; return; } // whoever walks off has left a chest there, that is all
  if (t < GAPES_S) { // its lock is its face
    const want = Math.atan2(-dx, -dz), turn = Math.atan2(Math.sin(want - (c.spin ?? 0)), Math.cos(want - (c.spin ?? 0)));
    c.spin = (c.spin ?? 0) + turn * Math.min(1, dt * (t < 0 ? 9 : 2.5));
  }
  if (t < 0) {
    if (d > NOSE_M + 0.5) { b.hops = true; goes(PACE * dt * Math.abs(Math.sin((c.age / HOP_S) * Math.PI)) * 1.6); }
    if (-t < dt && d > REACH_M + LEAP_M) b.next = c.age + 0.25; // not from there
    if (-t < dt && d <= REACH_M + LEAP_M) says(c, 'shipCreak', 1.7);
    return;
  }
  if (t < GAPES_S) return;
  if (d > NOSE_M) goes(Math.min(d - NOSE_M, (LEAP_M / SNAPS_S) * dt));
  if (t < GAPES_S + SNAPS_S) return;
  b.next = c.age + APART_S;
  says(c, 'crateThud', 1.9);
  const s = S(), fx = -Math.sin(c.spin ?? 0), fz = -Math.cos(c.spin ?? 0);
  if (s.playerHealth > s.maxHealth * LEAST && d < REACH_M && (dx * fx + dz * fz) / d > 0.3 && Math.abs(s.playerPosition.y - 0.9 - p.y) < 1.2) s.damagePlayer(Math.min(s.maxHealth * HURTS, s.playerHealth * 0.4), 'crate', { x: p.x, y: p.y + 0.4, z: p.z });
}
