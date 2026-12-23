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
import { SHOULDER_RECOVER_MS } from './mobMovement.ts';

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
 * moves, on the height grid) and the knockback shove (game/captureRest.js, on the floor probe) both run it — the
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
 * probe knows nothing about reads as level with the mob. AIWorkerSystem builds every aggro mob's grid through
 * mobGridsAt, which calls this.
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

/**
 * The grid line of sight reads. Where the floor grid says Infinity — a column the mob cannot stand in, a wall or a
 * pillar past its reach — the column is still there, and sight must see how high it is: hasLineOfSight compares a
 * column with the HIGHER of its two ends plus 1.2, so an Infinity end (the player on a pillar 5 or more blocks above the
 * mob's feet) made that bar Infinity and nothing blocked, and a wounded mob never took cover from a player above it
 * behind a wall. Each Infinity cell becomes the column's true top.
 * A finite stand-in would give the same sight and loosen clampMove, which reads the floor grid, so this is a second grid
 * and the floor grid is left alone.
 * Returns null when no cell is Infinity (the floor grid is the sight grid) or no top probe exists.
 */
export function sightGridAt(heightGrid: Heights, x: number, z: number, topAt: TopAt | null | undefined): Heights | null {
  if (!topAt || heightGrid.length !== GRID * GRID || !heightGrid.includes(Infinity)) return null;
  const ox = gridOrigin(x), oz = gridOrigin(z);
  return heightGrid.map((h, i) => {
    if (h !== Infinity) return h;
    const top = topAt(ox + (i % GRID), oz + Math.floor(i / GRID));
    return typeof top === 'number' && !Number.isNaN(top) ? top : h;
  });
}

/**
 * Both grids of one aggro mob, as AIWorkerSystem sends them: `heightGrid` (floors, for A* and clampMove) and `sightGrid`
 * (for line of sight, null when it equals the floor grid).
 */
export function mobGridsAt(x: number, z: number, feet: number, floorAt: FloorAt, topAt: TopAt | null | undefined) {
  const heightGrid = heightGridAt(x, z, feet, floorAt);
  return { heightGrid, sightGrid: sightGridAt(heightGrid, x, z, topAt) };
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
 * Mutates `e.position` and the entity's `footX/footZ` memory; returns whether the move was refused.
 */
export function settleOnGround(e: Mob, groundY: number, climber = false): boolean {
  const feet = e.position.y - 0.5;
  // Blocks placed on the column the mob ALREADY stands on (a build footprint) lift it: refusing would rewind it
  // to the same spot forever, embedded in the new blocks (review #5, R6.4). Only a floor the mob is INSIDE can
  // do that now — a roof above its gap is not its floor (R7.1).
  const sameColumn = e.footX !== undefined && onOwnColumn(e);
  const wall = groundY === Infinity || (!climber && e.footX !== undefined && !sameColumn && groundY - feet > STEP_UP);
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
  return false;
}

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
  const liftOut = climber || onOwnColumn(e);
  const groundY = groundForMover(getFloor, getTop, e.position.x, e.position.z, e.position.y - 0.5, liftOut);
  if (groundY === null || Number.isNaN(groundY)) return false;
  const refused = settleOnGround(e, groundY, climber);
  if (refused) turnFromWall(e, tried, now);
  return refused;
}

/** How far a refused wanderer heads back out from the wall it met, blocks. */
const TURN_AWAY_DIST = 4;
/** How long it keeps that heading before the worker re-rolls, seconds (the worker's moveTimer unit). */
const TURN_AWAY_S = 1.5;

/**
 * What a mob does after the snap refused its move into a wall (review #6, R7.8). settleOnGround stops it, and the
 * worker re-rolled a wanderer at once — often into the same wall — while a latched shoulder charge kept driving
 * into the wall until its timer ran out, then charged it again. So: a CHARGE that meets a wall ends there, and the
 * brute is winded for SHOULDER_RECOVER_MS — the same punish window a dodged charge gives; a WANDERER heads back
 * out, away from the wall, for TURN_AWAY_S. A chasing mob is left to A* and clampMove.
 * `tried` is where the refused move would have put it; `now` is the world clock the worker's charge timers read.
 */
function turnFromWall(e: Mob, tried: Flat, now: number) {
  if (e.chargeAt) {
    e.chargeAt = 0; e.chargeX = 0; e.chargeZ = 0;
    e.chargeReadyAt = now + SHOULDER_RECOVER_MS;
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
