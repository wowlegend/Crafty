// formFit.ts: where the player's body can stand when it changes shape or comes out of a save. The controller never pushes a body out of what it is
// in, so a new shape that overlaps a block would stay there: it is set down where it fits, its feet where the old one's were or a few
// centimetres off. Where it fits nowhere a form is refused; the player's own shape always comes back.
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Point, Triple } from '../types/place.ts';
import { BASE_CAPSULE, setColliderToForm, restoreBaseCollider, type CapsuleSize } from './beasts.ts';
import { placeBody, shells, structures } from './kinematicMove.ts';
import { carrierOf } from './movingGround.ts';

const STEP = 0.05; // the search grid, metres: the player has 0.1 of play in a one-block gap
// The furthest sideways. A trimesh is hollow, so a body wholly inside the ground touches no face and would read as clear: a shift narrower than the
// narrowest form keeps part of it in the open, where the old one stood.
const REACH = 0.35;
const RISE = 0.15;
// As much as any change of shape adds to the height: falling past a ledge, the taller one may only fit lower down.
const DROP = 0.4;
const MARGIN = 0.01; // clear of everything by this
// Balls half a radius apart along the body leave slivers between them; grown by this they cover it.
const BALL_GROWTH = 1.033;

// A save's spot is searched wider, since old ones hold the camera's place in whole metres, half a metre into a wall. That is safe there because each
// spot is asked whether it is solid ground.
const LOAD_REACH = 0.6;
// And wider still, but only where the straight way there is open: a block placed over a tunnel's crawler is cleared 0.92 m to the side, and the top of
// the column is up through four metres of rock.
const LOAD_WIDE = 1.4;
const WIDE_STEP = 0.2;
/** The furthest from a loaded save's place that the fit reads: whoever loads waits for every chunk within it, or the body is fitted against a
 *  world with a wall still missing (game/spawnPlacement.ts). */
export const LOAD_FIT_SPAN = LOAD_WIDE + BASE_CAPSULE.radius * BALL_GROWTH + MARGIN;
const LOAD_RISE = 0.6;
const LOAD_DROP = 1.2;
const LOAD_FALLBACK_GAP = 0.05;
/** How far from where a stone closed round a body the land beside it is looked for, metres: the widest landmark's stones are half of it. */
const BESIDE_M = 8, LEVEL_M = 3;

const IDENTITY = { w: 1, x: 0, y: 0, z: 0 };
const RIGHT_HERE: readonly Triple[] = [[0, 0, 0]];
const _offsets = new Map<string, readonly Triple[]>();

type Physics = typeof RAPIER;
interface Reads {
  /** The controller's filter. */
  filter?: (c: RAPIER.Collider) => boolean;
  /** The colliders made since the last world step, which the world's own queries cannot see yet. */
  unindexed?: readonly RAPIER.Collider[];
}

/** Every shift within reach, nearest first. */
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
  // Rapier's capsule query has read a tall body clear with its head half in a roof, so what it passes is asked again with balls along the body.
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

// The line asked is this far off the point: a cube's face is two triangles, and a line on their seam lies in both.
const LINE_OFF_X = 0.0137, LINE_OFF_Z = 0.0071;
// A collider's triangles by the columns they cover, with their corners in the world. A chunk that changes gets a new collider, so none goes stale.
interface ColumnIndex { corners: Float64Array; byColumn: Map<string, number[]> }
const columnIndexes = new WeakMap<RAPIER.Collider, ColumnIndex>();

function columnIndex(collider: RAPIER.Collider): ColumnIndex {
  let index = columnIndexes.get(collider);
  if (index) return index;
  // A chunk stands as it was made; a landmark or a house is turned about.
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

/** Whether a cell is mostly solid. On a slope it is part ground, part air, so a body asks of its own points (pointSolid). */
export const cellSolid = (world: RAPIER.World, rapier: Physics, x: number, y: number, z: number): boolean => pointSolid(world, rapier, x + 0.5, y + 0.5, z + 0.5);

/**
 * Whether a point is inside solid terrain. Of the faces over it, those that look up are the tops of something it is under, and those that look down
 * the undersides of something it is not; it is inside when there are more tops. Right for any solids laid over one another, closed below or
 * not: smooth ground and the feet of cubes sunk in it misled every simpler count. `but`: solids it is not asked about.
 */
export function pointSolid(world: RAPIER.World, rapier: Physics, x: number, y: number, z: number, but?: WeakSet<RAPIER.Collider>): boolean {
  const px = x + LINE_OFF_X, pz = z + LINE_OFF_Z, py = y;
  let winding = 0;
  world.collidersWithAabbIntersectingAabb({ x: px, y: 0, z: pz }, { x: 0.01, y: 1024, z: 0.01 }, (c) => {
    // What carries is no ground: the giant's shell has a hollow, and moves. Nor is the shell of a roof, with a room under it.
    if (c.shapeType() !== rapier.ShapeType.TriMesh || carrierOf(c) || shells.has(c) || but?.has(c)) return true;
    const { corners, byColumn } = columnIndex(c);
    for (const i of byColumn.get(`${Math.floor(px)}_${Math.floor(pz)}`) ?? []) {
      const o = i * 3;
      const ax = corners[o], ay = corners[o + 1], az = corners[o + 2];
      const bx = corners[o + 3], by = corners[o + 4], bz = corners[o + 5];
      const cx = corners[o + 6], cy = corners[o + 7], cz = corners[o + 8];
      // Which way the face looks, up or down; none for a wall, which the line does not cross.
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

/** Where a body of `shape` can stand nearest to where it stands now, feet for feet: its middle, or null. */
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
 * Where a loaded save stands the player: where it says, if that is clear and not in the ground; else the nearest such spot close by; else one further
 * off that an open way leads to; else on top of the land there ('column', which can be up through rock), or, inside a stone that stands on the
 * land, beside it. Old saves hold places no body fits at. The rescue of a body found in rock (game/stuckInRock.ts) asks the same.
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
  // Whether the straight way to a spot leads through no solid cell but the ones the body stands in now, bar the one at its middle. Between two
  // readings every cell of the box they span is asked, or a way through the edge that two pillars share would count as open.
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
  // Its own spot first, which is nearly always clear, before the sixteen thousand round it are made.
  for (const grid of [() => RIGHT_HERE, () => offsets(LOAD_REACH, LOAD_DROP, LOAD_RISE), () => offsets(LOAD_WIDE, LOAD_DROP, LOAD_RISE, WIDE_STEP)]) {
    for (const [dx, dy, dz] of grid()) {
      const p = { x: saved.x + dx, y: saved.y + dy, z: saved.z + dz };
      // offsets() lets its outermost ring in by as much.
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
  // A shrine's stone stands on the land and is none of it, so the land here would be inside it still. And the crown of a great tree over it is no place
  // either: beside it at their own height, then.
  if (pointSolid(world, rapier, saved.x, saved.y, saved.z) && !pointSolid(world, rapier, saved.x, saved.y, saved.z, structures)) {
    for (const rise of [LEVEL_M, Infinity]) for (let r = 0.5; r <= BESIDE_M; r += 0.25) for (let i = 0; i < 16; i++) {
      const p = onLand(saved.x + Math.cos((i * Math.PI) / 8) * r, saved.z + Math.sin((i * Math.PI) / 8) * r);
      if (p && Math.abs(p.y - saved.y) <= rise && !pointSolid(world, rapier, p.x, p.y, p.z) && clear(p)) return { ...p, by: 'near' };
    }
  }
  return { x: over.x, y: over.y, z: over.z, by: 'column' };
}

/** Whether a form fits where the body stands. */
export function formHasRoom(world: RAPIER.World, rapier: Physics, body: RAPIER.RigidBody | null | undefined, form: CapsuleSize | null | undefined, opts?: Reads): boolean {
  return !!form && !!body && fitCapsule(world, rapier, body, form, opts) !== null;
}

/** The change to a form, where it fits: false, and nothing changed, where it does not. */
export function enterFormFitted(world: RAPIER.World, rapier: Physics, body: RAPIER.RigidBody, form: CapsuleSize, opts?: Reads): boolean {
  const spot = fitCapsule(world, rapier, body, form, opts);
  if (!spot || !setColliderToForm(body.collider(0), rapier, form)) return false;
  placeBody(world, body, spot);
  return true;
}

/** The player's own shape again, always, and moved to where it fits if there is such a place. */
export function restoreBaseFitted(world: RAPIER.World, rapier: Physics, body: RAPIER.RigidBody, controller?: RAPIER.KinematicCharacterController | null, opts?: Reads): boolean {
  const spot = fitCapsule(world, rapier, body, BASE_CAPSULE, opts);
  const ok = restoreBaseCollider(body.collider(0), rapier, controller);
  if (ok && spot) placeBody(world, body, spot);
  return ok;
}
