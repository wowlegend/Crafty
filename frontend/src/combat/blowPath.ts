// blowPath.ts — whether a blow gets from one body to another, or a wall stops it: one rule for every monster's strike
// (systems/AIWorkerSystem.tsx), every weapon of the player's (arms/strike.ts, the swing's cone) and the squad's.
//
// Two bodies can hit each other when a straight line runs between them clear of the ground: at the shoulder or at the hip,
// down the middle or past either side. So a wall two blocks high stops a blow and a fence of one does not, a step, a slope
// or a ledge is no wall, and a body half out from behind a corner can be hit. The ground is read off the index the
// monsters walk by (world/groundIndex.js, the store's getMobFloor), a few kept columns a question and no ray.
import type { GameState } from '../store/gameState.ts';
import type { Flat, Point } from '../types/place.ts';
import { EYE_HEIGHT_M, SWING_APEX_OVER_BODY_M } from './swingOrigin.ts';

export type FloorAt = GameState['getMobFloor'];

/** A line this high over the feet passes over anything a body steps over, and meets anything it cannot. */
const SHOULDER = 1.5;
const HIP = 0.6;
/** How far to either side of the middle a body still offers something to hit. */
const SIDE = 0.3;
/** The body's centre over its feet (player/Player.tsx: the capsule and the controller's gap). */
const BODY_CENTRE_M = 0.95;
/** Where in a column it is asked: its centre, once the index has added its own tenth (game/localPath.js cellCentre). */
const IN_CELL = 0.4;

/** The player's feet, from where the monsters sense them (their eye) and from where a swing starts (their chest). */
export const feetUnderEye = (y: number) => y - EYE_HEIGHT_M - BODY_CENTRE_M;
export const feetUnderSwing = (y: number) => y - SWING_APEX_OVER_BODY_M - BODY_CENTRE_M;
/** A monster's feet: its position is half a metre over them. */
export const feetOf = (mob: { position: Point }) => mob.position.y - 0.5;

/** Whether the line's stretch from y0 to y1 over column (cx, cz) lies in one gap of air. */
function columnOpen(floorAt: NonNullable<FloorAt>, cx: number, cz: number, y0: number, y1: number) {
  // Asked with no headroom and no reach, a column answers the floor of the gap the higher end is in, or Infinity inside solid.
  const floor = floorAt(cx + IN_CELL, cz + IN_CELL, Math.max(y0, y1) - 0.1, 0, 0);
  return floor === null || !(floor > Math.min(y0, y1));
}

/** Whether the straight line between two points is clear of the ground. It asks every column the line crosses. */
export function lineOpen(floorAt: FloorAt, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  if (!floorAt) return true; // no land yet
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
  const perX = dx ? Math.abs(1 / dx) : Infinity, perZ = dz ? Math.abs(1 / dz) : Infinity;
  let cx = Math.floor(ax), cz = Math.floor(az);
  // How far along, 0 to 1, the line leaves this column by each axis.
  let nextX = dx ? (dx > 0 ? cx + 1 - ax : ax - cx) * perX : Infinity;
  let nextZ = dz ? (dz > 0 ? cz + 1 - az : az - cz) * perZ : Infinity;
  for (let t = 0; ;) {
    const out = Math.min(nextX, nextZ, 1);
    const y = ay + dy * out;
    if (!columnOpen(floorAt, cx, cz, ay + dy * t, y)) return false;
    if (!(out < 1)) return true; // there, or somewhere that is no number: this must not go round for ever
    if (Math.abs(nextX - nextZ) < 1e-9) {
      // Through the very corner of four columns: two walls that meet there leave no way between them.
      if (!columnOpen(floorAt, cx + stepX, cz, y, y) && !columnOpen(floorAt, cx, cz + stepZ, y, y)) return false;
      cx += stepX; cz += stepZ; nextX += perX; nextZ += perZ;
    } else if (nextX < nextZ) { cx += stepX; nextX += perX; } else { cz += stepZ; nextZ += perZ; }
    t = out;
  }
}

/** Whether a blow gets from the body standing at `a`, its feet at `aFeet`, to the one at `b`: the same answer both ways. */
export function blowLands(floorAt: FloorAt, a: Flat, aFeet: number, b: Flat, bFeet: number) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  const sx = d > 1e-6 ? (-dz / d) * SIDE : 0, sz = d > 1e-6 ? (dx / d) * SIDE : 0;
  for (let side = 0; side < 3; side++) {
    const k = side === 2 ? -1 : side;
    const ax = a.x + sx * k, az = a.z + sz * k, bx = b.x + sx * k, bz = b.z + sz * k;
    if (lineOpen(floorAt, ax, aFeet + SHOULDER, az, bx, bFeet + SHOULDER, bz)) return true;
    if (lineOpen(floorAt, ax, aFeet + HIP, az, bx, bFeet + HIP, bz)) return true;
  }
  return false;
}
