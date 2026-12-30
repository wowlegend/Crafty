// mobFloor.ts: the floor a mob stands on, which is not the top of its column: under a roof, a bridge or a tree that is over its head. It is the bottom of the
// air gap its feet are in.
// The gaps are read off a line down from the sky. The land's meshes are its boundary, each face wound toward the air, so the line meets a top (into the
// solid), a bottom (out of it), a top, and so on. Where a cube meets natural ground two faces lie on one plane back to back, so each face says which side it
// is met from, and one that does not change the side is skipped. world/groundIndex.ts finds the crossings.

/** The floor under a mover whose feet are at `feet`: Infinity for a wall, null with no ground there yet (the store's getMobFloor). */
export type FloorAt = (x: number, z: number, feet: number, clearance?: number, reach?: number) => number | null;
/** What players built: a cell's block by `x_y_z` (the store's worldBlocks). */
type Built = Pick<ReadonlyMap<string, number>, 'get' | 'size'>;
/** The first surface down from the sky (the store's getMobGroundLevel). */
export type TopAt = (x: number, z: number) => number | null;
type Maybe<F> = F | null | undefined;

/** A gap lower than this cannot be stood in: a mob is ~2 blocks tall, and 1.5 still lets it through a 2-high door. */
export const MOB_CLEARANCE = 1.5;
/** How far above its feet a mob looks for a floor to climb to: the 9x9 grid's half-width, plus slack for stairs. */
const FLOOR_REACH = 4.5;
/** The feet are tested this far above the feet: the snap sets them exactly ON a face. */
const FEET_EPS = 0.1;
/** Crossings this close, in metres, are on one plane: the rounding of a mesh's 32-bit heights, far under any real gap. */
const SAME_PLANE = 1e-4;

/**
 * The floor for feet at `feet`, from the column's faces, the highest first:
 *  - the top of the gap the feet are in, if there is room in it;
 *  - else the lowest roomy top above them within `reach`: a step, a stair, a block built under it;
 *  - else Infinity, a wall. Null with no faces: nothing is loaded there.
 */
export function floorInColumn(faces: readonly number[], feet: number, clearance = MOB_CLEARANCE, reach = FLOOR_REACH): number | null {
  if (faces.length === 0) return null;
  const p = feet + FEET_EPS;
  let above = Infinity;
  for (let i = 0; i < faces.length; i += 2) {
    const top = faces[i];
    const ceiling = i === 0 ? Infinity : faces[i - 1];
    // Room for where it would stand: on the top when it steps up, at its own feet when it walks level or drops.
    const roomy = ceiling - Math.max(top, feet) >= clearance;
    if (top > p) {
      if (roomy && top - feet <= reach) above = top; // descending: the last one kept is the lowest
      continue;
    }
    if (roomy && ceiling > p) return top; // the gap the feet are in
    break; // the feet are inside solid (or squeezed): only a floor above can take them
  }
  return above;
}

/**
 * Whether `faces` go down to a top at or below the feet: the gap it opens is the lowest that can matter, so floorInColumn
 * gives the same answer from them as from the whole column. (The faces of a column cut between two of them keep this:
 * what is above the cut does not hang on what is below it.)
 */
export function reachesFloor(faces: readonly number[], feet: number) {
  return faces.length > 0 && faces[(faces.length - 1) & ~1] <= feet + FEET_EPS;
}

/**
 * The faces of one column, descending and alternating top, bottom, top, ..., from its `count` crossings, the highest first:
 * `ys[i]` its height, `entering[i]` whether the line goes from air into solid there. A crossing that does not change the
 * side the walk is on is no face. Two on one plane, back to back, are one solid resting on another: the walk stays in it.
 * `of[i]` is whose crossing it is, a bit for each kind of solid: a trunk stands a little way in the land, and the line that
 * leaves it there is still in rock. `out` is overwritten with the faces and returned.
 */
export function columnFaces(ys: ArrayLike<number>, entering: ArrayLike<boolean | number>, count: number, out: number[], of?: ArrayLike<number>): number[] {
  let n = 0, inside = 0;
  for (let i = 0; i < count;) {
    const wasIn = inside !== 0, y = ys[i];
    let enters = 0, leaves = 0;
    for (; i < count && y - ys[i] <= SAME_PLANE; i++) { const bit = of ? of[i] : 1; if (entering[i]) enters |= bit; else leaves |= bit; }
    inside = (inside & ~leaves) | enters;
    if ((inside !== 0) !== wasIn) out[n++] = y;
  }
  out.length = n;
  return out;
}

/** The floor under a point (a spell in flight, a dropped orb), with no headroom asked. A point inside solid gets the top of that solid, so a spell reads it as
 *  a hit and an orb buried in a wall comes up on it. */
export function floorUnderPoint(getFloor: Maybe<FloorAt>, getTop: Maybe<TopAt>, x: number, z: number, y: number): number | null {
  if (!getFloor) return getTop ? getTop(x, z) : null;
  const floor = getFloor(x, z, y - FEET_EPS, 0);
  return floor === Infinity && getTop ? getTop(x, z) : floor;
}

/** The floor where `steps` stand on the land (GameMethods.mission.stepsAt), for whoever is over them or can step up. */
export const floorWithSteps = (land: number | null, steps: number | null, feet: number): number | null =>
  (steps !== null && (steps === Infinity || (steps > (land ?? -Infinity) && steps - feet < 3)) ? steps : land);

/** How deep the solid under a column's top must run for it to be GROUND a mob may spawn on, not an overhang. */
export const SPAWN_SOLID_DEPTH = 4;

/** The column's top, if the solid under it goes SPAWN_SOLID_DEPTH down. The probe has a reach of its own: with a mob's, every tree's top read as ground once
 *  the depth was more than that. */
function groundTop(getFloor: FloorAt, getTop: TopAt, x: number, z: number) {
  const top = getTop(x, z);
  if (top === null || !Number.isFinite(top)) return null;
  const under = getFloor(x, z, top - SPAWN_SOLID_DEPTH - FEET_EPS, 0, SPAWN_SOLID_DEPTH + 1);
  return under !== null && Math.abs(under - top) < 0.01 ? top : null;
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Where a mob may spawn in a column: its top, when it and its four neighbours are ground. On a tree or a roof it looks broken, and under a roof it is inside
 *  the player's walls. The neighbours catch a tree's top: the trunk's own column is solid all the way down. */
export function spawnGroundAt(getFloor: Maybe<FloorAt>, getTop: Maybe<TopAt>, x: number, z: number): number | null {
  if (!getTop) return null;
  if (!getFloor) { const t = getTop(x, z); return t === null || !Number.isFinite(t) ? null : t; }
  const top = groundTop(getFloor, getTop, x, z);
  if (top === null || getFloor(x, z, top) === Infinity) return null; // Infinity: a building stands there (world/groundIndex.js)
  for (const [dx, dz] of NEIGHBOURS) if (groundTop(getFloor, getTop, x + dx, z + dz) === null) return null;
  return top;
}

/**
 * `floorAt`, and where the land has not come the walls that players built there. A phone keeps two chunks each way: whoever was fifty metres from
 * their Hearth had its ring of blocks walked through by the whole march, for where nothing is known all is level. Two blocks high is a wall, as
 * everywhere: one alone is a step.
 */
export const withBuilt = (floorAt: FloorAt, blocks: Built): FloorAt => (!blocks.size ? floorAt : (x, z, feet, clearance, reach) => {
  const y = floorAt(x, z, feet, clearance, reach);
  if (y !== null) return y;
  return (blocks.get(`${Math.floor(x + FEET_EPS)}_${Math.round(feet) + 1}_${Math.floor(z + FEET_EPS)}`) ?? 0) > 0 ? Infinity : null;
});

/**
 * The ground a mover snaps to: its floor; for a climber facing a wall, the column top (a spider goes up it).
 * Falls back to the top-down probe when no floor probe is registered.
 */
export function groundForMover(getFloor: Maybe<FloorAt>, getTop: Maybe<TopAt>, x: number, z: number, feet: number, climber = false): number | null {
  if (!getFloor) return getTop ? getTop(x, z) : null;
  const floor = getFloor(x, z, feet);
  if (floor !== Infinity || !climber || !getTop) return floor;
  const top = getTop(x, z);
  // A wall whose land is at its foot is a building's (world/groundIndex.ts setWalls): there is nothing to go up.
  return top !== null && top - feet <= 1 ? Infinity : top;
}
