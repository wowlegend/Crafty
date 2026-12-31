// localPath.ts — how a hostile mob gets around, and NOT over, a wall (QUEUE P1).
//
// The AI worker moved a mob's x, z with no height check, and the main thread snapped y to the TOP surface (a ray
// cast down from y = 255). So whenever the 9x9 A* found no path — the player behind a wall, or inside a built
// enclosure — the mob walked straight at the player and rose onto the wall top. A player-built wall stopped
// nothing that was not already pathing around it.
//
// Two rules, pure so they are testable outside the worker (workers/ai.worker.ts imports them):
//  - findLocalPath: the local A*, which now returns the path to the reached cell NEAREST the goal when the goal
//    itself is unreachable, so a blocked mob goes to the wall face rather than beelining at it;
//  - clampMove: a move may not enter a cell more than STEP_UP above the one it leaves (the same rule A* uses);
//    a blocked move slides along the free axis, and any step DOWN is allowed.
//
// ONE GRID FRAMING, used by everything that touches the grid (review #4, R5.1): the grid is centred on the
// COLUMN the mob stands on — the column its ground snap probes, floor(x + 0.1), because getMobGroundLevel casts
// at (x + 0.1, z + 0.1). So cell (gx, gz) is world column (gridOrigin(mobX) + gx, gridOrigin(mobZ) + gz),
// row-major gz * GRID + gx, and the mob is always cell (4, 4). It used to be round(mobX): for frac(x) in
// [0.5, 0.9) the mob stood on column floor(x) while A* believed it stood on round(x) — against a wall, on the
// wall top — and planned straight over the wall it was pressed against.
/** The world column whose cell is (0, 0) in a grid centred on the column containing `v`. */
export function gridOrigin(v: number) {
  return Math.floor(v + 0.1) - 4;
}
/** The grid cell index (may lie outside 0..8) of the column containing `v`. */
export function cellOf(v: number, origin: number) {
  return Math.floor(v + 0.1) - origin;
}
/** Where to steer for cell g: the middle of the span of positions whose snap probes that column. */
export function cellCentre(g: number, origin: number) {
  return origin + g + 0.4;
}
import type { Mob } from '../ecs/entity.ts';
import type { Flat } from '../types/place.ts';
import { NEIGHBOR_OFFSETS, octileHeuristic, DIAG_COST } from './aStarNeighbors.ts';
import { groundForMover, type FloorAt, type TopAt } from './mobFloor.ts';

/** A mob's 9x9 of heights, row by row. */
export type Heights = readonly number[];
type CanEnter = (fromX: number, fromZ: number, toX: number, toZ: number) => boolean;
interface Walked { x: number; z: number; blocked: boolean }

/** Cells per side of the mob-centred grid; the mob is at (4, 4). */
export const GRID = 9;
/** A rise of more than this, in blocks, is a wall: walked around, never stepped up. */
export const STEP_UP = 1.25;
/** Mobs that climb walls anyway — the genre's spiders. Everything else is stopped by them. */
export const CLIMBERS: ReadonlySet<string> = new Set(['spider']);
/** Longest sub-step clampMove checks, in metres: under a cell, so a fast move cannot jump a 1-block wall. */
const SUBSTEP = 0.5;

/** Can a diagonal's swept path pass through an orthogonal cell of height `ho` from `hFrom` to `hTo`? */
function cornerOk(hFrom: number, ho: number, hTo: number) {
  return ho - hFrom <= STEP_UP && hTo - ho <= STEP_UP;
}

/**
 * A* on the local grid from (sx, sz) to (ex, ez). Returns the cell path (start first) to the goal, or — when the
 * goal cannot be reached — to the reached cell nearest it (octile distance, then fewest steps); null when no
 * other cell is reachable at all.
 */
export function findLocalPath(heightGrid: Heights, sx: number, sz: number, ex: number, ez: number): [x: number, z: number][] | null {
  const openSet: number[] = [];
  const closedSet = new Set<number>();
  const startIdx = sx + sz * GRID;
  const endIdx = ex + ez * GRID;
  const nodeData: Record<number, { g: number; f: number; parent: number | null; x: number; z: number }> = {};
  nodeData[startIdx] = { g: 0, f: octileHeuristic(sx, sz, ex, ez), parent: null, x: sx, z: sz };
  openSet.push(startIdx);

  const pathTo = (idx: number) => {
    const path: [x: number, z: number][] = [];
    for (let curr: number | null = idx; curr !== null; curr = nodeData[curr].parent) path.push([nodeData[curr].x, nodeData[curr].z]);
    return path.reverse();
  };

  let best = startIdx, bestH = octileHeuristic(sx, sz, ex, ez);
  let iterations = 0;
  // Safety cap to prevent worker stalls (the 81-cell grid completes in very few steps).
  while (openSet.length > 0 && iterations++ < 120) {
    openSet.sort((a, b) => nodeData[a].f - nodeData[b].f);
    const currentIdx = openSet.shift()!;
    if (currentIdx === endIdx) return pathTo(currentIdx);

    closedSet.add(currentIdx);
    const currNode = nodeData[currentIdx];
    const h = octileHeuristic(currNode.x, currNode.z, ex, ez);
    if (h < bestH || (h === bestH && currNode.g < nodeData[best].g)) { best = currentIdx; bestH = h; }
    const ch = heightGrid[currentIdx];

    for (const [dx, dz] of NEIGHBOR_OFFSETS) {
      const nx = currNode.x + dx;
      const nz = currNode.z + dz;
      if (nx < 0 || nx >= GRID || nz < 0 || nz >= GRID) continue;
      const nIdx = nx + nz * GRID;
      if (closedSet.has(nIdx)) continue;
      const heightDiff = heightGrid[nIdx] - ch;
      if (heightDiff > STEP_UP) continue; // a wall: walked around, never stepped up
      // No cutting a corner (review #4 R5.2, review #5 R6.1): a diagonal sweeps through one of its two orthogonal
      // cells, so BOTH legs of each — into the orthogonal, and out of it to the target — must be climbable, or the
      // mover (clampMove, which checks the real swept path) refuses it and the mob wedges at the corner forever.
      // A wall beside the corner fails the first leg; a trench beside it fails the second.
      if (dx !== 0 && dz !== 0 && (!cornerOk(ch, heightGrid[nx + currNode.z * GRID], heightGrid[nIdx])
        || !cornerOk(ch, heightGrid[currNode.x + nz * GRID], heightGrid[nIdx]))) continue;
      // Diagonal cost is sqrt(2); a deep drop adds a caution penalty.
      const gScore = currNode.g + (dx !== 0 && dz !== 0 ? DIAG_COST : 1.0) + (heightDiff < -2.0 ? 1.5 : 0.0);
      if (!nodeData[nIdx] || gScore < nodeData[nIdx].g) {
        nodeData[nIdx] = { g: gScore, f: gScore + octileHeuristic(nx, nz, ex, ez), parent: currentIdx, x: nx, z: nz };
        if (!openSet.includes(nIdx)) openSet.push(nIdx);
      }
    }
  }
  return best === startIdx ? null : pathTo(best);
}

/**
 * Move a mob from (fromX, fromZ) toward (toX, toZ) without stepping UP more than STEP_UP into a cell, checked
 * in sub-steps so a fast move cannot jump a wall. A blocked sub-step slides along whichever axis is free.
 * Cells outside the grid are unknown and allowed. `climber` skips the rule.
 * `blocked`: some part of the move was refused.
 */
export function clampMove(heightGrid: Heights, fromX: number, fromZ: number, toX: number, toZ: number, climber = false): Walked {
  if (climber) return { x: toX, z: toZ, blocked: false };
  const ox = gridOrigin(fromX), oz = gridOrigin(fromZ);
  const heightAt = (x: number, z: number) => {
    const gx = cellOf(x, ox), gz = cellOf(z, oz);
    return gx < 0 || gx >= GRID || gz < 0 || gz >= GRID ? null : heightGrid[gz * GRID + gx];
  };
  const canEnter: CanEnter = (fx, fz, tx, tz) => {
    const a = heightAt(fx, fz), b = heightAt(tx, tz);
    return a === null || b === null || b - a <= STEP_UP;
  };
  return walkAgainstWalls(fromX, fromZ, toX, toZ, canEnter);
}

/**
 * THE sub-step walk: from (fromX, fromZ) toward (toX, toZ) in steps of at most SUBSTEP, asking
 * canEnter(fromX, fromZ, toX, toZ) of each; a refused step slides along whichever axis is free. clampMove (the AI's
 * moves, on the height grid) and the knockback shove (game/shove.ts, on the floor probe) both run it — the
 * shove had its own copy without the slide, so a shove glancing along a wall stopped dead (review #6, R7.5).
 * CONTRACT: every step canEnter allows is taken, so a stateful canEnter can track where the walker stands.
 */
export function walkAgainstWalls(fromX: number, fromZ: number, toX: number, toZ: number, canEnter: CanEnter): Walked {
  const n = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / SUBSTEP));
  const sx = (toX - fromX) / n, sz = (toZ - fromZ) / n;
  let x = fromX, z = fromZ, blocked = false;
  for (let i = 0; i < n; i++) {
    if (canEnter(x, z, x + sx, z + sz)) { x += sx; z += sz; continue; }
    blocked = true;
    if (sx !== 0 && canEnter(x, z, x + sx, z)) x += sx;       // slide along x
    else if (sz !== 0 && canEnter(x, z, x, z + sz)) z += sz;  // or along z
  }
  return { x, z, blocked };
}

/**
 * The mob's grid of FLOORS in the one framing above: each column's floor as the mob's feet see it
 * (game/mobFloor.js) — Infinity where it cannot stand, so A* and clampMove treat it as a wall; a column the
 * probe knows nothing about reads as level with the mob. AIWorkerSystem builds one for every mob that is going
 * somewhere.
 * On smooth ground a column's floor slopes, and settleOnGround judges a step from where the feet are. So each column
 * reads at its cellCentre, the point a mob steers to in it, and the mob's own cell reads as its feet: read at the
 * corner, a lip 1.6 m over the dip beside it planned as a 0.7 m step the snap then refused, every tick (J1 seed 2).
 * @internal Exported for the tests that build a grid directly.
 */
export function heightGridAt(x: number, z: number, feet: number, floorAt: FloorAt): Heights {
  const ox = gridOrigin(x) + 0.4, oz = gridOrigin(z) + 0.4; // so ox + gx is cellCentre(gx, gridOrigin(x))
  const out = new Array(GRID * GRID);
  for (let gz = 0; gz < GRID; gz++) {
    for (let gx = 0; gx < GRID; gx++) {
      const h = floorAt(ox + gx, oz + gz, feet);
      out[gz * GRID + gx] = h === null || Number.isNaN(h) ? feet : h;
    }
  }
  out[4 * GRID + 4] = feet;
  return out;
}

/** The floors as `e` may walk them: one that keeps to a height of its own (the Ember Rift's) takes a drop for a wall, unless it was thrown. */
export function floorsFor(e: Mob, floorAt: FloorAt): FloorAt {
  const low = (e.missionFloor ?? NaN) - 3;
  if (!Number.isFinite(low) || e.slide) return floorAt;
  return (...at) => { const y = floorAt(...at); return y !== null && y < low ? Infinity : y; };
}

/** Is the mob still on the column of its last footing — or has it none yet (a first snap)? */
function onOwnColumn(e: Mob) {
  return e.footX === undefined || e.footZ === undefined
    || (Math.floor(e.position.x + 0.1) === Math.floor(e.footX + 0.1) && Math.floor(e.position.z + 0.1) === Math.floor(e.footZ + 0.1));
}

/**
 * THE GROUND SNAP, with the step rule — the ONE choke point every mover passes through (review #4, R5.3/R5.6).
 *
 * The main thread snaps a mob's y to the FLOOR of the column it stands on — the bottom of the air gap its feet
 * are in, not the column's top (game/mobFloor.js, review #6 R7.1: the top is a roof or a tree canopy).
 * The worker's clampMove only covers aggro mobs that carry a height grid; wandering mobs, the first aggro tick,
 * knockback shoves and spawns set x/z with no check, and the snap then lifted them onto any wall. So the snap
 * itself refuses: if the floor is more than STEP_UP above the mob's feet, or the column has no floor it fits in
 * (Infinity), the mob goes back to the last position that stood on reachable ground, and its y is left alone.
 * Any step DOWN is taken. Climbers climb any finite rise.
 * Mutates `e.position` and the entity's `footX/footZ/footY` memory; returns whether the move was refused. `held`: its last footing is still
 * there, so nothing was built on it, and what is over its head in the same column is a ledge like any other.
 */
export function settleOnGround(e: Mob, groundY: number, climber = false, held = false): boolean {
  const feet = e.position.y - 0.5;
  // Blocks placed on the column the mob ALREADY stands on (a build footprint) lift it: refusing would rewind it
  // to the same spot forever, embedded in the new blocks (review #5, R6.4). Only a floor the mob is INSIDE can
  // do that now — a roof above its gap is not its floor (R7.1).
  const wall = groundY === Infinity || (!climber && e.footX !== undefined && (held || !onOwnColumn(e)) && groundY - feet > STEP_UP);
  if (wall) {
    if (e.footX !== undefined && e.footZ !== undefined) {
      e.position.x = e.footX;
      e.position.z = e.footZ;
    }
    // And it STOPS: a refused mover kept walking into the wall every tick, and a wanderer kept its heading until
    // its timer ran out. isMoving and moveTimer round-trip to the worker, which re-rolls a wander at once (R6.3).
    e.isMoving = false;
    e.moveTimer = 0;
    return true;
  }
  e.position.y = groundY + 0.5;
  e.footX = e.position.x;
  e.footZ = e.position.z;
  e.footY = groundY;
  return false;
}

/** Whether the very spot `e` stood on last is still ground at the height it stood there. */
function footingHolds(e: Mob, feet: number, getFloor: FloorAt | null | undefined) {
  const { footX: x, footZ: z, footY: y } = e;
  if (x === undefined || z === undefined || y === undefined || Math.abs(y - feet) > 0.3 || (x === e.position.x && z === e.position.z)) return false;
  const now = getFloor?.(x, z, y);
  return now !== null && now !== undefined && Math.abs(now - y) < 0.3;
}

/** The most a wall climbed or a build stood on lifts a mob, metres. What rises further over it is the hill its cave is in: lifted to the top of that, a
 *  cave's guard stood in the sun over its own hall, and nobody could win it. */
const LIFT_M = 9;
/**
 * Snap a mob to the ground under it: its floor (game/mobFloor.js), or for a climber at a floorless wall the
 * column top; then the step rule (settleOnGround). The ONE call AIWorkerSystem makes per worker reply, and the one
 * the gates drive — so the probe choice cannot differ between the game and its test (review #6, R7.1).
 * A column with no data leaves the mob as it is.
 * Returns whether the move was refused.
 */
export function snapMob(e: Mob, getFloor: FloorAt | null | undefined, getTop: TopAt | null | undefined, now: number): boolean {
  const climber = CLIMBERS.has(e.type);
  const tried = { x: e.position.x, z: e.position.z };
  // A mob buried in its OWN column — a build taller than the reach placed on it, or a first snap inside solid — gets
  // an Infinity floor, which held it embedded forever; R6.4 decided such a mob is lifted out, so it gets the column
  // top, as a climber at a wall does (review #7, R8.4).
  const feet = e.position.y - 0.5, floor = getFloor?.(e.position.x, e.position.z, feet) ?? null;
  // Its own column is a metre wide, and in a cave the rock's side leans over it: a step into that is no build on its head, whose old footing is as it was.
  const held = !climber && floor !== null && floor - feet > STEP_UP && footingHolds(e, feet, getFloor);
  const liftOut = (climber || onOwnColumn(e)) && !held && !((getTop?.(e.position.x, e.position.z) ?? feet) - feet > LIFT_M);
  const groundY = groundForMover(getFloor, getTop, e.position.x, e.position.z, feet, liftOut);
  if (groundY === null || Number.isNaN(groundY)) return false;
  const refused = settleOnGround(e, groundY, climber, held);
  if (refused && getFloor && (stepOut(e, getFloor) || digOut(e, getFloor, getTop))) return true;
  if (refused) turnFromWall(e, tried, now);
  return refused;
}

/** One deep in rock with no way beside it goes up to the land after all: there it can be met, and here it never could. Whether it did. */
function digOut(e: Mob, getFloor: FloorAt, getTop: TopAt | null | undefined): boolean {
  const { x, z } = e.position, top = getTop?.(x, z) ?? NaN;
  if (getFloor(x, z, e.position.y - 0.5) !== Infinity || !(top - e.position.y > LIFT_M)) return false;
  e.position.y = top + 0.5;
  e.footX = x;
  e.footZ = z;
  e.snapSync = true;
  return true;
}

/** How far out of a house one that stands in it is looked for a way, metres: past the middle of the largest. */
const OUT_M = 9;
/**
 * One whose own footing has become a house's: the village's houses come a few seconds into a visit, and stand where the first monsters
 * may be. Every step from there is refused and no blow goes through the wall, so it is set down beside the house, on the nearest
 * side. Whether it was.
 */
function stepOut(e: Mob, getFloor: FloorAt): boolean {
  const { x, z } = e.position, feet = e.position.y - 0.5; // back on its footing, if it had one
  if (getFloor(x, z, feet) !== Infinity) return false;
  for (let r = 0.5; r <= OUT_M; r += 0.5) for (let i = 0; i < 16; i++) {
    const nx = x + Math.cos((i * Math.PI) / 8) * r, nz = z + Math.sin((i * Math.PI) / 8) * r, floor = getFloor(nx, nz, feet);
    if (floor === null || Number.isNaN(floor) || Math.abs(floor - feet) > STEP_UP) continue;
    Object.assign(e.position, { x: nx, y: floor + 0.5, z: nz });
    e.footX = nx;
    e.footZ = nz;
    e.snapSync = true;
    return true;
  }
  return false;
}

/** How far a refused wanderer heads back out from the wall it met, blocks. */
const TURN_AWAY_DIST = 4;
/** How long it keeps that heading before the worker re-rolls, seconds (the worker's moveTimer unit). */
const TURN_AWAY_S = 1.5;

/**
 * What a mob does after the snap refused its move into a wall (review #6, R7.8). settleOnGround stops it, and the
 * worker re-rolled a wanderer at once, often into the same wall. So: a body THROWN at the player that meets a wall is
 * open there for as long as if it had been dodged; a WANDERER heads back out, away from the wall, for TURN_AWAY_S. A
 * chasing mob is left to its way and clampMove.
 * `tried` is where the refused move would have put it; `now` is the world clock its moves are timed on.
 */
function turnFromWall(e: Mob, tried: Flat, now: number) {
  if (e.rushing) {
    e.rushing = false;
    e.actPhase = 'rest';
    e.actAt = now;
    return;
  }
  if (e.isAggro) return;
  const dx = tried.x - e.position.x, dz = tried.z - e.position.z;
  const len = Math.hypot(dx, dz);
  if (!(len > 1e-6)) return;
  e.targetX = e.position.x - (dx / len) * TURN_AWAY_DIST;
  e.targetZ = e.position.z - (dz / len) * TURN_AWAY_DIST;
  e.isMoving = true;
  e.moveTimer = TURN_AWAY_S;
}
