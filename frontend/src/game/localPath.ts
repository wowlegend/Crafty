// localPath.ts: how a monster on foot gets round a wall and never over it. The AI worker plans and moves with findLocalPath and clampMove; the page puts
// what it says on the ground (snapMob).
import type { Mob } from '../ecs/entity.ts';
import type { Flat } from '../types/place.ts';
import { NEIGHBOR_OFFSETS, octileHeuristic, DIAG_COST } from './aStarNeighbors.ts';
import { groundForMover, type FloorAt, type TopAt } from './mobFloor.ts';

// One framing of the 9x9 grid for all who touch it: the mob is always cell (4, 4), the column its ground snap probes, floor(x + 0.1), since the probe
// casts at (x + 0.1, z + 0.1). Rows go gz * GRID + gx. Planned from another column than it stands on, a mob at a wall's face plans over the wall.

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

/** A mob's 9x9 of heights, row by row. */
export type Heights = readonly number[];
type CanEnter = (fromX: number, fromZ: number, toX: number, toZ: number) => boolean;
interface Walked { x: number; z: number; blocked: boolean }

/** Cells per side of the mob-centred grid; the mob is at (4, 4). */
export const GRID = 9;
/** A rise of more than this, in blocks, is a wall: walked around, never stepped up. */
export const STEP_UP = 1.25;
/** Those that climb walls. */
export const CLIMBERS: ReadonlySet<string> = new Set(['spider']);
/** Longest sub-step clampMove checks, in metres: under a cell, so a fast move cannot jump a 1-block wall. */
const SUBSTEP = 0.5;

/** Can a diagonal's swept path pass through an orthogonal cell of height `ho` from `hFrom` to `hTo`? */
function cornerOk(hFrom: number, ho: number, hTo: number) {
  return ho - hFrom <= STEP_UP && hTo - ho <= STEP_UP;
}

/** A* from (sx, sz) to (ex, ez): the cells to go by, the start first. Where the goal cannot be reached, to the cell nearest it that can, so a mob comes to
 *  the wall's face; null when no other cell can be reached at all. */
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
      if (heightDiff > STEP_UP) continue;
      // No cutting a corner: a diagonal sweeps through one of the two cells beside it, so both must be climbable, into and out of, or clampMove
      // refuses it and the mob is wedged at the corner for good.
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

/** A move that steps up no more than STEP_UP, checked on the way so that a fast one jumps no wall. Cells outside the grid are not known, and allowed.
 *  `blocked`: some part of it was refused. */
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

/** Walks there in steps of at most SUBSTEP, asking `canEnter` of each; one refused slides along whichever axis is free. The monster's own moves and a
 *  blow's shove (game/shove.ts) both go this way. Every step allowed is taken, so `canEnter` may keep track of where the walker stands. */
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

/** The floors round the mob as its feet see them (game/mobFloor.ts): Infinity where it cannot stand, level with the mob where nothing is known. On a slope
 *  a column's floor depends on where in it you ask, so each is read at its cellCentre, and the mob's own reads as its feet. */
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

/** Puts the mob on the floor of its column. If that is more than STEP_UP above its feet, or there is none it fits in, it goes back to where it last stood
 *  and stops: whether it was refused. Any step down is taken, and climbers climb. Every mover comes through here. `held`: its last footing is still there, so
 *  nothing was built on it, and what is over its head in the same column is a ledge like any other. */
export function settleOnGround(e: Mob, groundY: number, climber = false, held = false): boolean {
  const feet = e.position.y - 0.5;
  // What is built on the column it already stands on lifts it: refused, it would go back to the same spot, inside the new blocks, for good.
  const wall = groundY === Infinity || (!climber && e.footX !== undefined && (held || !onOwnColumn(e)) && groundY - feet > STEP_UP);
  if (wall) {
    if (e.footX !== undefined && e.footZ !== undefined) {
      e.position.x = e.footX;
      e.position.z = e.footZ;
    }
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
/** Snaps a mob to the ground under it, or a climber at a wall to the top of it. A column not known yet leaves it as it is. Whether the move was refused. */
export function snapMob(e: Mob, getFloor: FloorAt | null | undefined, getTop: TopAt | null | undefined, now: number): boolean {
  const climber = CLIMBERS.has(e.type);
  const tried = { x: e.position.x, z: e.position.z };
  const feet = e.position.y - 0.5, floor = getFloor?.(e.position.x, e.position.z, feet) ?? null;
  // Its own column is a metre wide, and in a cave the rock's side leans over it: a step into that is no build on its head, whose old footing is as it was.
  const held = !climber && floor !== null && floor - feet > STEP_UP && footingHolds(e, feet, getFloor);
  // One buried in its own column, by a build or at its first snap, is lifted out as a climber is.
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

/** After a refused move a mob that threw itself is open for as long as if it had been dodged; a wanderer heads back out for TURN_AWAY_S, not into the same
 *  wall again. One that hunts is left to its way. `tried` is where the move would have put it. */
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
