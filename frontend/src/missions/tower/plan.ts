// plan.ts — the Upside-Down Tower's rooms and where its parts stand. Pure data, as missions/mirror/plan.js is.
//
// THE TOWER STANDS IN THE WORLD TWICE. Once as it is found, on its head over the crater (the copy `up`), and once the
// right way up in the rock under it (the copy `down`), the same stone turned half round a line through the crater's floor.
// Turning the tower carries whoever is in one copy to the same place in the other: what they see does not change at that
// moment, only which way is down, and then they fall. So gravity, the mobs, the spells and friends all work as anywhere.
//
// Everything here is in the tower's OWN frame, the way it was built to stand: (x, n, z), n metres over its great hall's
// floor, +z its front door and the way home. `toCopy` and `toOwn` carry a point to a copy's place in the site's frame
// (missions/sites.ts, h over the crater's floor) and back. In `down` n points up; in `up` it points down.
//
//   attic   n 37..43  where the way in is: found with its ceiling for a floor. The great hourglass.
//   library n 24..35  a gallery along the west; the plate that frees the next hatch is on the gallery's underside
//   works   n 12..22  a stone on rails: one runs along x on the floor, the other along z on the ceiling
//   hall    n  0..10  the tortoise; the treasure's alcove (-z); the front door (+z), high in the air as it is found
import { BLOCK_ID } from '../../world/blockIds.js';
import { AIR, UNTOUCHED, box, rasterize, planCell, type Blueprint, type BoxWrite, type Span } from '../blueprint.ts';

export type Copy = 'up' | 'down';
/** A point of the tower's own frame, and one of the site's. */
export interface Own { x: number; n: number; z: number }
export interface Local { x: number; h: number; z: number }
type Pair = readonly [number, number];
interface Room { a: number; n: Pair }
interface Hole { x: Pair; z: Pair; n: Pair }
/** A part fixed to a face: `n` its plane, `up` 1 where it rises toward +n and -1 where it hangs toward -n. */
export interface Fixed extends Own { up: 1 | -1 }
export interface Glass extends Fixed { id: string; room: RoomName }
export type RoomName = 'attic' | 'library' | 'works' | 'hall';
type Write = BoxWrite & { copy?: Copy };

const T = BLOCK_ID.tidestone;
const S2 = Math.SQRT2;

/** The attic's ceiling, the floor a player walks in on. */
export const TOP_N = 43;
/** How far under the crater's floor the standing copy's roof (n 45) lies: h = n - DOWN_H there. */
export const DOWN_H = 52;
export const COPIES: readonly Copy[] = ['up', 'down'];
export const otherCopy = (copy: Copy): Copy => (copy === 'up' ? 'down' : 'up');

/** A point of the tower's own frame in a copy, site-local { x, h, z }, and back. */
export const toCopy = (copy: Copy, p: Own): Local => (copy === 'up' ? { x: -p.x, h: TOP_N - p.n, z: p.z } : { x: p.x, h: p.n - DOWN_H, z: p.z });
export const toOwn = (copy: Copy, p: Local): Own => (copy === 'up' ? { x: -p.x, n: TOP_N - p.h, z: p.z } : { x: p.x, n: p.h + DOWN_H, z: p.z });
/** Which copy a height over the crater's floor is in, under the crater. */
export const copyAt = (h: number): Copy => (h > -4 ? 'up' : 'down');
/** Which copy a place is in. The land falls away downhill of the crater, lower than the roof of the standing copy, and out there is only the found one. */
export const copyOf = (p: Local): Copy => (Math.abs(p.x) > -BOUNDS.x[0] || Math.abs(p.z) > -BOUNDS.z[0] ? 'up' : copyAt(p.h));

/** The rooms: eight-sided, `a` metres from the middle to each side, n from floor to ceiling. */
export const ROOMS: Readonly<Record<RoomName, Room>> = {
  attic: { a: 6, n: [37, 43] },
  library: { a: 7, n: [24, 35] },
  works: { a: 7, n: [12, 22] },
  hall: { a: 9, n: [0, 10] },
};
/** The corner cut: |x| + |z| at the slanted walls. */
export const cutOf = (a: number) => a * S2;
/** Whether a point of a level is inside its eight walls. */
export const inOctagon = (a: number, x: number, z: number, pad = 0) => Math.abs(x) < a + pad && Math.abs(z) < a + pad && Math.abs(x) + Math.abs(z) < cutOf(a) + pad * S2;

/** The holes through the floors, x and z edge to edge, n through the slab. `bars`: what frees it, or null. */
export const HATCHES: Readonly<Record<'attic' | 'library' | 'works', Hole & { bars: 'library' | 'works' | null }>> = {
  attic: { x: [-5, -2], z: [-1, 2], n: [35, 37], bars: null },
  library: { x: [-1, 2], z: [3, 6], n: [22, 24], bars: 'library' },
  works: { x: [-5, -2], z: [1, 4], n: [10, 12], bars: 'works' },
};
/** The library's gallery: a shelf one cell thick along its west wall, a floor on both its faces. */
export const GALLERY: Hole = { x: [-7, -2], z: [-7, 7], n: [29, 30] };

// The slab each part stands on, as the face it is fixed to: `n` the plane, `up` 1 where the part rises toward +n (it
// stands in the standing copy) and -1 where it hangs toward -n (it stands in the found one).
const on = (x: number, n: number, z: number, up: 1 | -1): Fixed => ({ x, n, z, up });
/** The hourglasses: the great one runs floor to ceiling, the others stand GLASS_H tall on the face they are fixed to. */
export const GLASS_H = 1.9;
export const GREAT_GLASS = { id: 'great', x: 0, n: 40, z: 0, radius: 1 };
export const GLASSES: readonly Glass[] = [
  { id: 'l1', room: 'library', ...on(-0.7, 24, -3, 1) },
  { id: 'l2', room: 'library', ...on(-4.5, 29, 4, -1) },
  { id: 'l3', room: 'library', ...on(4, 35, 4.6, -1) },
  { id: 'l4', room: 'library', ...on(-5, 30, -3.6, 1) },
  { id: 'w1', room: 'works', ...on(0, 12, 0, 1) },
  { id: 'w2', room: 'works', ...on(-3, 22, 1, -1) },
  { id: 'h1', room: 'hall', ...on(7, 0, -1, 1) },
  { id: 'h2', room: 'hall', ...on(-6.6, 0, -2.6, 1) },
  { id: 'h3', room: 'hall', ...on(7, 10, 1, -1) },
  { id: 'h4', room: 'hall', ...on(-7, 10, -1, -1) },
];
/** The middle of a glass, where a blow or a spell finds it. */
export const glassMiddle = (g: Glass | typeof GREAT_GLASS): Own => ('up' in g ? { x: g.x, n: g.n + g.up * (GLASS_H * 0.55), z: g.z } : { x: g.x, n: g.n, z: g.z });

/** The plate on the gallery's underside: a step on it frees the library's hatch. */
export const PLATE: Fixed & { radius: number } = { ...on(-4.5, 29, -3.5, -1), radius: 0.95 };
/** The library's far ceiling, where a player who turned the tower in the wrong place comes down: thorns, and the strip
 *  clear of them beside the glass l3. */
export const THORNS: { x: Pair; z: Pair; n: number } = { x: [-1.5, 6], z: [-6.5, 2.4], n: 35 };

/** The works' stone: a cube of `size`, a step of 2 m at a blow. In `down` it runs along x at rail z = RAIL.floor.z, in
 *  `up` along z at x = RAIL.ceiling.x; ix and iz count its places from the start of each. It frees the hatch at rest on
 *  the floor at PRESS. */
export const STONE_SIZE = 2;
export const RAIL = {
  steps: 4, step: 2,
  floor: { x: [-4, 4], z: -4, n: 12 },
  ceiling: { z: [-4, 4], x: 4, n: 22 },
};
export const PRESS = { x: 4, z: 4, n: 12 };
/** The stone's middle for its places and the copy it lies in: always on whatever is down there. */
export const stoneAt = ({ ix, iz }: { ix: number; iz: number }, copy: Copy): Own => ({
  x: RAIL.floor.x[0] + ix * RAIL.step, z: RAIL.ceiling.z[0] + iz * RAIL.step,
  n: copy === 'up' ? RAIL.ceiling.n - STONE_SIZE / 2 : RAIL.floor.n + STONE_SIZE / 2,
});

/** Where the tortoise sleeps, the treasure's gate and chest, and the front door with the porch roof over it: as the tower
 *  is found that roof is a balcony over the valley, `n` its walked face. */
export const KEEPER = { x: 0, n: 0, z: -3 };
export const ALCOVE: Hole = { x: [-2, 2], z: [-15, -9], n: [0, 5] };
export const GATE = { x: 0, n: 0, z: -10, width: 4, height: 5 };
export const TREASURE = { x: 0, n: 0, z: -13.2 };
export const FRONT: Hole = { x: [-2, 2], z: [9, 12], n: [0, 5] };
/** Where the door itself hangs: past it is the balcony, and the sky. */
export const DOOR_Z = 10.4;
export const BALCONY: Hole = { x: [-4, 4], z: [11, 16], n: [5, 6] };
/** The way in: a hole in the attic's wall, at the foot of the tower as it is found; only that copy has it. */
export const ENTRY: Hole = { x: [-2, 2], z: [6, 9], n: [39, 43] };

// ---------------------------------------------------------------------------------------------- the stone itself

/** Cells [from, to) as the blueprint's inclusive pairs. */
const cells = ([a, b]: Pair): Span => [a, b - 1];
/** A cell's corner cut: true inside the eight-sided room `a` across, its notches filled by the scene's slanted walls. */
const eight = (a: number) => (x: number, _n: number, z: number) => Math.abs(x + 0.5) + Math.abs(z + 0.5) <= Math.floor(cutOf(a)) + 1;
const WALL = 2;

const shell = ({ a, n }: Room): Write => {
  const o = a + WALL;
  return { ...box(T, [-o, o - 1], [n[0] - WALL, n[1] + WALL - 1], [-o, o - 1]), inside: eight(o) };
};
const hollow = ({ a, n }: Room): Write => ({ ...box(AIR, [-a, a - 1], cells(n), [-a, a - 1]), inside: eight(a) });
const cut = (v: Hole): Write => box(AIR, cells(v.x), cells(v.n), cells(v.z));

/** Every write in the tower's own frame; `copy` limits one to that copy. */
const WRITES: Write[] = [
  ...Object.values(ROOMS).map(shell),
  // The spire's stump: the crater's floor under the way in, and the roof of the standing copy.
  { ...box(T, [-8, 7], [45, 46], [-8, 7]), inside: eight(8) },
  box(T, cells([ALCOVE.x[0] - 2, ALCOVE.x[1] + 2]), [-2, ALCOVE.n[1] + 1], [ALCOVE.z[0] - 2, -10]),
  box(T, cells(BALCONY.x), cells(BALCONY.n), cells(BALCONY.z)),
  ...Object.values(ROOMS).map(hollow),
  cut(ALCOVE),
  ...Object.values(HATCHES).map(cut),
  { ...box(T, cells(GALLERY.x), cells(GALLERY.n), cells(GALLERY.z)), inside: eight(7) },
  { ...cut(FRONT), copy: 'up' },
  { ...cut(ENTRY), copy: 'up' },
];

export const BOUNDS: Hole = { x: [-13, 12], n: [-2, 46], z: [-17, 15] };
// A cell's lowest corner in a copy: the found one is turned over, so its far corner becomes the near one.
const cellTo = (copy: Copy, x: number, n: number, z: number) => (copy === 'up' ? { x: -1 - x, h: TOP_N - 1 - n, z } : { x, h: n - DOWN_H, z });

let plan: Blueprint | null = null;
/** Both copies in one blueprint, site-local (x, h, z), as missions/stamp.ts lays it. */
export function towerPlan(): Blueprint {
  if (plan) return plan;
  const bounds = { x: BOUNDS.x, h: BOUNDS.n, z: BOUNDS.z };
  const h: Span = [BOUNDS.n[0] - DOWN_H, TOP_N - 1 - BOUNDS.n[0]];
  const out = rasterize([], { x: [-13, 12], h, z: BOUNDS.z });
  for (const c of COPIES) {
    const own = rasterize(WRITES.filter((w) => !w.copy || w.copy === c), bounds);
    for (let n = BOUNDS.n[0]; n <= BOUNDS.n[1]; n++) {
      for (let z = BOUNDS.z[0]; z <= BOUNDS.z[1]; z++) {
        for (let x = BOUNDS.x[0]; x <= BOUNDS.x[1]; x++) {
          const b = planCell(own, x, n, z);
          if (b === UNTOUCHED) continue;
          const to = cellTo(c, x, n, z);
          out.data[(to.x - out.x0) + out.nx * ((to.z - out.z0) + out.nz * (to.h - out.h0))] = b;
        }
      }
    }
  }
  plan = out;
  return plan;
}

/** Whether the tower has stone at a point of its own frame. */
export const stoneIn = (copy: Copy, p: Own) => {
  const c = toCopy(copy, p);
  const b = planCell(towerPlan(), Math.floor(c.x), Math.floor(c.h), Math.floor(c.z));
  return b !== AIR && b !== UNTOUCHED;
};
/** The room a point of the tower's own frame is in, by name, or null: a hatch counts as the room over it. */
export function roomAt(p: Own): RoomName | null {
  for (const [name, r] of Object.entries(ROOMS) as [RoomName, Room][]) {
    if (p.n >= r.n[0] - 2 && p.n <= r.n[1] && inOctagon(r.a, p.x, p.z, 0.6)) return name;
  }
  if (p.n > -1 && p.n < 6 && Math.abs(p.x) < 3 && p.z > ALCOVE.z[0] - 1 && p.z < DOOR_Z) return 'hall';
  return null;
}
