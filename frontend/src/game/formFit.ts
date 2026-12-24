// formFit.ts — where the player's capsule can stand when it changes shape (a beast form entered, or the base shape
// restored when a form ends).
//
// The shape is swapped in place (beasts.js setColliderToForm), and the kinematic controller has no depenetration: a
// capsule that comes out of the swap overlapping a block stays in it. Lifting the body by the half-height's growth alone
// left the bull's lower end 0.17 m into the ground on open land (its half-height is shorter, its radius 0.22 m longer), a
// wider form 0.18 m into a wall it was pressed against, the golem's head in a two-high tunnel's ceiling, and ending the
// comet form 0.18 m of the base capsule in the floor (tests/integration/chaos-play-cave-overhang.test.jsx and its two
// sibling files). So the new shape is
// placed where it fits: its lower end where the old one's is, then the nearest spot within a few centimetres that clears
// every collider. Where none does, a form is refused; the base shape is restored regardless (no form outlives its end).

import type RAPIER from '@dimforge/rapier3d-compat';
import type { Point, Triple } from '../types/place.ts';
import { BASE_CAPSULE, setColliderToForm, restoreBaseCollider, type CapsuleSize } from './beasts.ts';
import { placeBody, shells, structures } from './kinematicMove.ts';
import { carrierOf } from './movingGround.ts';

const STEP = 0.05; // the search grid (m): the base capsule has 0.1 m of play in a one-block gap, so a 0.05 grid finds it
// The furthest sideways shift. Kept under the narrowest capsule's width (the comet's 0.6 m): a trimesh is hollow, so a
// capsule wholly inside solid ground touches no face and would read as clear; a shift this short keeps part of it where
// the old capsule stood, in the open.
const REACH = 0.35;
const RISE = 0.15; // the furthest lift above the kept lower end
// The furthest drop below it: a shape that comes back in the air under a low roof (the comet's 1.44 m ending as the base's
// 1.8 m while falling past a ledge) fits lower down. 0.4 m is the most any swap adds to the height (the comet to the base,
// 0.36 m); a capsule moved down into the ground still crosses its top face, so it is refused, never placed inside.
const DROP = 0.4;
const MARGIN = 0.01; // the clearance the placed capsule keeps from every collider
// The confirming balls' radius over the capsule's (clearTest says why they are there): balls half a radius apart grown by
// the sliver left between neighbours, 3.2 % of the radius.
const BALL_GROWTH = 1.033;

// A loaded save's spot (fitLoadedSpot) is searched wider: the Save button before DECISIONS 2026-10-30 item 153 wrote the
// camera rounded to whole metres, so a save on disk can stand the centre up to 0.5 m sideways into a wall and up to 1.17 m
// above the body (the eye is 0.67 m over the centre). Wider than REACH is safe there only because each spot's own cell
// is asked whether it is solid ground (cellSolid), which the form swap's short reach stands in for.
const LOAD_REACH = 0.6;
// FURTHER OUT, ONLY ALONG OPEN CELLS. Nothing within LOAD_REACH clears the capsule when a block fills the cell over the
// centre (a save from before the invisible-box fix can hold one in the eye's cell, and the stuck-in-rock watch stands
// that body clear): the block is cleared 0.92 m sideways, and the column-top fallback stood the player on the top of the
// column, up through the roof over a tunnel, four metres of rock (tests/gates/player-placement-gates.test.jsx; the static
// review of lane L13 part 2, its F1). So the search goes on to LOAD_WIDE, which reaches that 0.92 m along an axis or
// the diagonal (1.30 m), on a grid of WIDE_STEP, and takes a spot only where the straight move to it touches no solid
// cell (fitLoadedSpot's `open`). A centre in solid ground takes none of these: its move starts in the rock.
const LOAD_WIDE = 1.4;
const WIDE_STEP = 0.2;
/** How far sideways from a loaded save's centre the fit reads the colliders: a confirming ball's radius past the wider
 *  search's reach (LOAD_WIDE), the furthest any query reaches. The resume hold waits until every chunk within it has
 *  answered (game/spawnPlacement.js resumeColumnProbe). Twice it stopped short of a query and a load was fitted against
 *  a chunk not streamed back: by the balls' growth past the near search's reach (2.3 cm), and by the wider search, which
 *  stood the capsule 0.02 m into a wall that streamed in round it (tests/gates/player-placement-gates.test.jsx;
 *  tests/integration/form-fit-rapier.test.js holds it to the fit's furthest query). */
export const LOAD_FIT_SPAN = LOAD_WIDE + BASE_CAPSULE.radius * BALL_GROWTH + MARGIN;
const LOAD_RISE = 0.6;
const LOAD_DROP = 1.2;
const LOAD_FALLBACK_GAP = 0.05; // the drop onto the column's top when nothing near the saved spot is clear
/** How far from where a stone closed round a body the land beside it is looked for, metres: the widest landmark's stones are half of it. */
const BESIDE_M = 8, LEVEL_M = 3;

const IDENTITY = { w: 1, x: 0, y: 0, z: 0 };
const RIGHT_HERE: readonly Triple[] = [[0, 0, 0]];
const _offsets = new Map<string, readonly Triple[]>();

type Physics = typeof RAPIER;
interface Reads {
  /** The controller's filter. */
  filter?: (c: RAPIER.Collider) => boolean;
  /** The colliders made since the last world step (world/placedCellColliders.js), which the world's queries cannot see yet. */
  unindexed?: readonly RAPIER.Collider[];
}

/** Every shift on a grid of `step` within `reach` sideways, `drop` down and `rise` up, nearest first (made once per range). */
function offsets(reach = REACH, drop = DROP, rise = RISE, step = STEP): readonly Triple[] {
  const key = `${reach}_${drop}_${rise}_${step}`;
  const made = _offsets.get(key);
  if (made) return made;
  const cells: Triple[] = [];
  const n = Math.round(reach / step), up = Math.round(rise / step), down = Math.round(drop / step);
  for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) {
    if (Math.hypot(i, k) * step > reach + 1e-9) continue;
    for (let j = -down; j <= up; j++) cells.push([i, j, k]);
  }
  const far = ([i, j, k]: Triple) => i * i + j * j + k * k;
  const out = cells.sort((a, b) => far(a) - far(b)).map(([i, j, k]): Triple => [i * step, j * step, k * step]);
  _offsets.set(key, out);
  return out;
}

/** Whether a capsule of `shape` centred at a point would touch any collider but the body's own (and no dynamic body). */
function clearTest(world: RAPIER.World, rapier: Physics, body: RAPIER.RigidBody, shape: CapsuleSize, { filter, unindexed }: Reads = {}) {
  const capsule = new rapier.Capsule(shape.halfHeight, shape.radius + MARGIN);
  // What moves by itself is no obstacle: the controller shoves it aside.
  const blocked = (s: RAPIER.Shape, p: Point) => !!world.intersectionWithShape(p, IDENTITY, s, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body, filter)
    || !!(unindexed && unindexed.some((o) => o.isValid() && o.intersectsShape(s, p, IDENTITY)));
  // The capsule query, then balls along the capsule's axis: rapier3d-compat 0.19.2's capsule query read a golem's capsule
  // clear with its top half a radius into a roof, when the core segment's end lay just short of the roof's face
  // (tests/integration/form-fit-rapier.test.js). Balls half a radius apart, each grown by the sliver left between
  // neighbours (3.2 % of the radius), cover the capsule; they are asked only of a spot the capsule query passed.
  const gap = shape.radius / 2;
  const n = Math.max(1, Math.ceil((2 * shape.halfHeight) / gap));
  const ball = new rapier.Ball(shape.radius * BALL_GROWTH + MARGIN);
  return (p: Point) => {
    if (blocked(capsule, p)) return false;
    for (let i = 0; i <= n; i++) {
      if (blocked(ball, { x: p.x, y: p.y - shape.halfHeight + (2 * shape.halfHeight * i) / n, z: p.z })) return false;
    }
    return true;
  };
}

// The line runs this far off the point it is asked of: a cube face's quad is two triangles split along the diagonal
// through its centre, and a line on that diagonal lies in both.
const LINE_OFF_X = 0.0137, LINE_OFF_Z = 0.0071;
// Per trimesh collider, its triangles by the integer (x, z) columns their bounds cover, with the world-space corners.
// A chunk's collider is made anew when it re-meshes, so an index never outlives its triangles.
interface ColumnIndex { corners: Float64Array; byColumn: Map<string, number[]> }
const columnIndexes = new WeakMap<RAPIER.Collider, ColumnIndex>();

function columnIndex(collider: RAPIER.Collider): ColumnIndex {
  let index = columnIndexes.get(collider);
  if (index) return index;
  // A chunk's stands as it was made; a landmark's or a house's is turned about (world/structureColliders.ts). Read unturned, the stone of
  // a shrine lay where only air was, and whoever walked in there was stood clear of it three times a second, on the same spot.
  const t = collider.translation(), q = collider.rotation(), turned = Math.abs(q.w) < 1 - 1e-9;
  const v = collider.vertices();
  const ind = collider.indices() ?? []; // a trimesh always has them
  const corners = new Float64Array(ind.length * 3);
  const byColumn = new Map<string, number[]>();
  for (let i = 0; i < ind.length; i += 3) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < 3; k++) {
      const vi = ind[i + k] * 3, o = (i + k) * 3;
      let x = v[vi], y = v[vi + 1], z = v[vi + 2];
      if (turned) {
        const ax = 2 * (q.y * z - q.z * y), ay = 2 * (q.z * x - q.x * z), az = 2 * (q.x * y - q.y * x);
        [x, y, z] = [x + q.w * ax + q.y * az - q.z * ay, y + q.w * ay + q.z * ax - q.x * az, z + q.w * az + q.x * ay - q.y * ax];
      }
      corners[o] = x + t.x;
      corners[o + 1] = y + t.y;
      corners[o + 2] = z + t.z;
      minX = Math.min(minX, corners[o]); maxX = Math.max(maxX, corners[o]);
      minZ = Math.min(minZ, corners[o + 2]); maxZ = Math.max(maxZ, corners[o + 2]);
    }
    for (let x = Math.floor(minX); x <= Math.floor(maxX); x++) {
      for (let z = Math.floor(minZ); z <= Math.floor(maxZ); z++) {
        const key = `${x}_${z}`;
        let list = byColumn.get(key);
        if (!list) byColumn.set(key, (list = []));
        list.push(i);
      }
    }
  }
  index = { corners, byColumn };
  columnIndexes.set(collider, index);
  return index;
}

/** The voxel cell (x, y, z) by its middle: what fills most of a cube. On a slope a cell is part ground and part air, so
 *  where a body stands is asked of its own points (pointSolid). */
export const cellSolid = (world: RAPIER.World, rapier: Physics, x: number, y: number, z: number): boolean => pointSolid(world, rapier, x + 0.5, y + 0.5, z + 0.5);

/**
 * Whether the point (x, y, z) is in solid terrain, from the trimeshes alone (a placed cell's stand-in cuboid, debris
 * and the player are not terrain). Every face that crosses the vertical line through it is read with the way it
 * faces: the meshers wind each face toward the air (world/mesher.js, world/smoothMesher.js), so above the point
 * a face looking up is the top of something solid it is under, and one looking down the underside of something solid it
 * is not. The point is in the ground when more tops than undersides lie over it: the winding number of a vertical line, which is
 * right for any union of solids, open below or not. `but`: solids it is not asked about.
 *
 * Counting crossings, and reading each nearest face in turn, both misread smooth ground (World W2): a cube's foot sinks
 * into the smooth ground, so the cube's underside lies inside the ground and a cube face and a smooth face lie back to
 * back on one plane; a cast meets one of the two and steps past both, and the smooth field draws no face under the
 * lowest ground at all. The Hearth's pad read open under the smooth ground, and a load stood the player in the rock
 * (e2e quest-text on 4c4cc305; tests/gates/cell-solid-smooth-gates.test.js).
 * (A shape query cannot tell either: a trimesh is hollow, so a capsule wholly inside the ground touches no face.)
 */
export function pointSolid(world: RAPIER.World, rapier: Physics, x: number, y: number, z: number, but?: WeakSet<RAPIER.Collider>): boolean {
  const px = x + LINE_OFF_X, pz = z + LINE_OFF_Z, py = y;
  let winding = 0;
  world.collidersWithAabbIntersectingAabb({ x: px, y: 0, z: pz }, { x: 0.01, y: 1024, z: 0.01 }, (c) => {
    // A thing that carries is no ground: the giant's shell has a hollow, and moves. Nor is the village's roofs' shell, with a room under it.
    if (c.shapeType() !== rapier.ShapeType.TriMesh || carrierOf(c) || shells.has(c) || but?.has(c)) return true;
    const { corners, byColumn } = columnIndex(c);
    for (const i of byColumn.get(`${Math.floor(px)}_${Math.floor(pz)}`) ?? []) {
      const o = i * 3;
      const ax = corners[o], ay = corners[o + 1], az = corners[o + 2];
      const bx = corners[o + 3], by = corners[o + 4], bz = corners[o + 5];
      const cx = corners[o + 6], cy = corners[o + 7], cz = corners[o + 8];
      // The y of the triangle's normal, (b - a) x (c - a): its sign is the way the face looks, and its size twice the
      // triangle's area seen from above (zero for a wall, which the line does not cross).
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (ny === 0) continue;
      const wa = ((bz - cz) * (px - cx) - (bx - cx) * (pz - cz)) / -ny;
      const wb = ((cz - az) * (px - cx) - (cx - ax) * (pz - cz)) / -ny;
      const wc = 1 - wa - wb;
      if (wa < 0 || wb < 0 || wc < 0) continue;
      if (wa * ay + wb * by + wc * cy > py) winding += ny > 0 ? 1 : -1;
    }
    return true;
  });
  return winding > 0;
}

/**
 * Where a capsule of `shape` can stand nearest the body's capsule: its lower end at the current lower end, shifted the
 * least that clears every collider but the body's own. The body's collider(0) is the capsule as it is now. The capsule's
 * centre, or null when nothing near clears.
 */
export function fitCapsule(world: RAPIER.World, rapier: Physics, body: RAPIER.RigidBody, shape: CapsuleSize, opts: Reads = {}): Point | null {
  const c = body.collider(0);
  const at = c.translation();
  const y0 = at.y - c.halfHeight() - c.radius() + shape.halfHeight + shape.radius;
  const clear = clearTest(world, rapier, body, shape, opts);
  for (const [dx, dy, dz] of offsets()) {
    const p = { x: at.x + dx, y: y0 + dy, z: at.z + dz };
    if (clear(p)) return p;
  }
  return null;
}

/**
 * Where a loaded save stands the base capsule (player/place.ts's resume branch, once the saved column's colliders are
 * in): the saved centre where the capsule is clear of every collider and its centre's cell is not solid ground, else the
 * nearest such spot within LOAD_REACH sideways, LOAD_DROP down and LOAD_RISE up, else the nearest within LOAD_WIDE
 * sideways that a straight move through open cells reaches, else on the highest of the columns the capsule stands across
 * (`probe`, Terrain.jsx getMobGroundLevel: the topmost face under y 255; `by: 'column'`, the one answer that can cross
 * solid ground, which the caller reports), or, where a stone stands on that land with the body in it, on the land beside the stone. A save on disk can hold a
 * position no capsule fits at: the Save button before DECISIONS 2026-10-30 item 153 wrote the camera rounded to whole
 * metres, and the frozen pre-cut fixture (tests/fixtures/pre-cut-save.json) stands nine metres under the ground in the
 * chaos harness's world. The stuck-in-rock recovery (game/stuckInRock.js) stands a body found in the rock the same way,
 * from where it is and in its own shape. `probe` casts at (x + 0.1, z + 0.1); `opts.shape` is the capsule to stand (the
 * base capsule unless given).
 */
export function fitLoadedSpot(world: RAPIER.World, rapier: Physics, body: RAPIER.RigidBody, saved: Point, probe: ((x: number, z: number) => number | null) | null | undefined, opts: Reads & { shape?: CapsuleSize } = {}): Point & { by: 'saved' | 'near' | 'column' } {
  const shape = opts.shape || BASE_CAPSULE;
  const clear = clearTest(world, rapier, body, shape, opts);
  const solid = new Map<string, boolean>();
  const solidCell = (x: number, y: number, z: number) => {
    const key = `${x}_${y}_${z}`;
    let is = solid.get(key);
    if (is === undefined) solid.set(key, (is = cellSolid(world, rapier, x, y, z)));
    return is;
  };
  // Whether the straight move by (dx, dy, dz) from the saved centre takes the capsule's middle line, its lowest point to
  // its top, through no solid cell but those it stands in now over the centre's own: read every STEP, and between two
  // readings every cell of the box their cells span. Points read along a move see only the cells they land in: a move
  // through the edge two solid cells share is inside neither, and one that cuts a cell's corner can miss it between two
  // points; and the centre's cell alone let the upper half pass through a wall over a hole one cell high. A body boxed in
  // by pillars was moved out past the edge two of them share, and through a holed one
  // (tests/gates/player-placement-gates.test.jsx; the static review of lane L13 part 2's round 2, its N2). The segment
  // between two readings lies in that box; STEP is under a cell, so it is at most two cells across.
  const reach = shape.halfHeight + shape.radius;
  const span = (y: number): [number, number] => [Math.floor(y - reach), Math.floor(y + reach)];
  const [ox, oy, oz] = [saved.x, saved.y, saved.z].map(Math.floor);
  const [oLo, oHi] = span(saved.y);
  const standsIn = (x: number, y: number, z: number) => x === ox && z === oz && y !== oy && y >= oLo && y <= oHi;
  const open = (dx: number, dy: number, dz: number) => {
    const n = Math.ceil(Math.hypot(dx, dy, dz) / STEP);
    let was: number[] | null = null;
    for (let i = 0; i <= n; i++) {
      const y = saved.y + (dy * i) / n;
      const c: number[] = [Math.floor(saved.x + (dx * i) / n), ...span(y), Math.floor(saved.z + (dz * i) / n)];
      const from = was || c;
      for (let x = Math.min(from[0], c[0]); x <= Math.max(from[0], c[0]); x++) {
        for (let z = Math.min(from[3], c[3]); z <= Math.max(from[3], c[3]); z++) {
          for (let cy = Math.min(from[1], c[1]); cy <= Math.max(from[2], c[2]); cy++) if (!standsIn(x, cy, z) && solidCell(x, cy, z)) return false;
        }
      }
      was = c;
    }
    return true;
  };
  // Its own spot, which is nearly always clear, before the sixteen thousand round it are made. Then within LOAD_REACH, and out to
  // LOAD_WIDE along open cells only: the coarse grid's spots within LOAD_REACH are spots of the fine one, already read.
  for (const grid of [() => RIGHT_HERE, () => offsets(LOAD_REACH, LOAD_DROP, LOAD_RISE), () => offsets(LOAD_WIDE, LOAD_DROP, LOAD_RISE, WIDE_STEP)]) {
    for (const [dx, dy, dz] of grid()) {
      const p = { x: saved.x + dx, y: saved.y + dy, z: saved.z + dz };
      // The same tolerance offsets() admitted the spot with: 12 steps of 0.05 is 0.6000000000000001, and without it the
      // grid's outermost ring was read as outside LOAD_REACH and refused for the wall the body stood in.
      if (!pointSolid(world, rapier, p.x, p.y, p.z) && (Math.hypot(dx, dz) <= LOAD_REACH + 1e-9 || open(dx, dy, dz)) && clear(p)) return { ...p, by: dx || dy || dz ? 'near' : 'saved' };
    }
  }
  const onLand = (px: number, pz: number): Point | null => {
    let top = -Infinity;
    for (let x = Math.floor(px - shape.radius); x <= Math.floor(px + shape.radius); x++) {
      for (let z = Math.floor(pz - shape.radius); z <= Math.floor(pz + shape.radius); z++) {
        const y = probe ? probe(x + 0.4, z + 0.4) : null;
        if (y !== null && Number.isFinite(y)) top = Math.max(top, y);
      }
    }
    return Number.isFinite(top) ? { x: px, y: top + shape.halfHeight + shape.radius + LOAD_FALLBACK_GAP, z: pz } : null;
  };
  const over = onLand(saved.x, saved.z) ?? { ...saved };
  // A shrine's stone stands on the land and is none of it: on the land here is inside it still, and whoever was set down there was held for good. Nor is
  // the crown of a great tree over it, fifty metres up, the place for them: beside it at their own height, then.
  if (pointSolid(world, rapier, saved.x, saved.y, saved.z) && !pointSolid(world, rapier, saved.x, saved.y, saved.z, structures)) {
    for (const rise of [LEVEL_M, Infinity]) for (let r = 0.5; r <= BESIDE_M; r += 0.25) for (let i = 0; i < 16; i++) {
      const p = onLand(saved.x + Math.cos((i * Math.PI) / 8) * r, saved.z + Math.sin((i * Math.PI) / 8) * r);
      if (p && Math.abs(p.y - saved.y) <= rise && !pointSolid(world, rapier, p.x, p.y, p.z) && clear(p)) return { ...p, by: 'near' };
    }
  }
  return { x: over.x, y: over.y, z: over.z, by: 'column' };
}

/** Whether a form's capsule fits where the body stands (the roar's commit asks before the bar is spent). */
export function formHasRoom(world: RAPIER.World, rapier: Physics, body: RAPIER.RigidBody | null | undefined, form: CapsuleSize | null | undefined, opts?: Reads): boolean {
  return !!form && !!body && fitCapsule(world, rapier, body, form, opts) !== null;
}

/** The swap to a form, where it fits. Returns false (nothing changed) when no spot near the body takes the form's capsule. */
export function enterFormFitted(world: RAPIER.World, rapier: Physics, body: RAPIER.RigidBody, form: CapsuleSize, opts?: Reads): boolean {
  const spot = fitCapsule(world, rapier, body, form, opts);
  if (!spot || !setColliderToForm(body.collider(0), rapier, form)) return false;
  placeBody(world, body, spot);
  return true;
}

/** The base shape back, placed where it fits; restored even where nothing near takes it (no form outlives its end), and
 *  then the body stays where it is. */
export function restoreBaseFitted(world: RAPIER.World, rapier: Physics, body: RAPIER.RigidBody, controller?: RAPIER.KinematicCharacterController | null, opts?: Reads): boolean {
  const spot = fitCapsule(world, rapier, body, BASE_CAPSULE, opts);
  const ok = restoreBaseCollider(body.collider(0), rapier, controller);
  if (ok && spot) placeBody(world, body, spot);
  return ok;
}
