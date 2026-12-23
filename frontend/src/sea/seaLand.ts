// seaLand.ts — the shapes that stand in the pirate sea: its islands and its cove, each a height over the still water in the
// sea's own frame (+z home, metres). Pure. One noise shapes them in every world, so what was looked at once is what
// every player lands on; the shore round them and the land behind the cove are the world's own (pirateSea.ts).
//
// A height here is `up`: metres of the ground a foot stands on over the sea's level, negative under water.
import { makeWorldNoise } from '../world/worldNoise.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import type { Flat } from '../types/place.ts';

const { sand: SAND, stone: STONE, dirt: DIRT } = BLOCK_ID;
const shape = makeWorldNoise(417).noise2D;

/** The noise at (u, v), one bend every `metres`; `salt` picks another field. */
const lump = (u: number, v: number, metres: number, salt: number) => shape(u / metres + salt, v / metres - salt * 1.7);
export const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** The lower (upper) of two heights, rounded over where they come within `k` of each other. */
export const smin = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** The seabed `out` metres off a shore: a wade, then a fall, twenty metres down by forty. */
export const seabedOff = (out: number) => -(0.16 * out + 17 * Math.pow(out / 40, 1.8));
/** Sand `q` metres inland of the waterline: it climbs to two metres and a bit and lies down. */
const sands = (q: number) => 2.3 * (1 - Math.exp(-q / 9));

/** Metres from (u, v) to the segment a-b, and how far along it (0..1) in `along`. */
let along = 0;
function toSegment(u: number, v: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az;
  along = Math.min(1, Math.max(0, ((u - ax) * dx + (v - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(u - ax - dx * along, v - az - dz * along);
}

type PathPoint = readonly [u: number, v: number, up: number];
/** The ground with a path trodden into it along `points`, `half` metres to each side. */
function trodden(up: number, u: number, v: number, points: readonly PathPoint[], half: number, soft: number) {
  let best = Infinity, at = 0;
  u += 1.3 * lump(u, v, 9, 127); // feet wander
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const d = toSegment(u, v, a[0], a[1], b[0], b[1]);
    if (d < best) { best = d; at = mix(a[2], b[2], along); }
  }
  if (best >= half + soft) return up;
  if (best < half - 0.35 + 0.5 * lump(u, v, 4, 131)) made.paint = DIRT;
  return mix(at, up, ease((best - half) / soft));
}

/** A level place `r` metres round (cu, cv), easing back to the ground over `soft`. */
const level = (up: number, d: number, r: number, soft: number, at: number) => (d >= r + soft ? up : mix(at, up, ease((d - r) / soft)));

/** What a shape makes of a column: its height, the block it asks for (0: what the climate grows there), and whether trees
 *  may stand. */
export interface IsleColumn { up: number; paint: 0 | typeof SAND | typeof STONE | typeof DIRT; grove: boolean }
// The last one's. One object, rewritten: the terrain worker asks this of every column of the sea.
const made: IsleColumn = { up: 0, paint: 0, grove: false };

// ---- The islands ----------------------------------------------------------------------------------------------------------

function wreck(u: number, v: number) {
  const wu = u + 3.5 * lump(u, v, 21, 11), wv = v + 3.5 * lump(u, v, 21, 37);
  let q = 43 + 5 * lump(u, v, 50, 5) - Math.hypot(wu / 1.14, wv / 0.94);
  q = smin(q, Math.hypot(wu - 6, wv - 47) - 21, 7); // the bay
  if (q < 0) return seabedOff(-q);
  let up = sands(q) + 8.6 * ease((q - 8) / 21) * (0.86 + 0.3 * lump(u, v, 17, 3));
  up = level(up, Math.hypot(u + 19, v - 4), 6, 6, 5.2); // a clearing on the west shoulder
  return up;
}

const SKULL_PATH: readonly PathPoint[] = [[13, 32, 2.2], [20, 22, 5], [15.5, 16.5, 9], [5, 15.5, 11.5]];
const SKULL_CLIMB: readonly PathPoint[] = [[-5, 15.5, 11.5], [-15, 11.5, 15], [-20.5, 2, 19.5], [-17.5, -10, 24], [-8, -16, 27.6], [0, -10, 30]];
/** The face, cut into the rock over the ledge that is its mouth: [u, half width, back wall's v, floor] of two eyes and a nose. */
const SKULL_FACE = [[-8, 3.4, 3.2, 17], [8, 3.4, 3.2, 17], [0, 1.5, 8.4, 14.5]];
function skull(u: number, v: number) {
  const rho = Math.hypot(u / 1.04, v > 0 ? v : v / 0.84);
  const q = 37 + 3.5 * lump(u, v, 44, 23) + 2.6 * lump(u, v, 21, 24) + 1.1 * lump(u, v, 8, 25) - rho;
  // The rock: straight out of the sea on the far side, over a beach on the near one. Round-crowned, sheer below, and
  // cracked from crown to foot.
  const a = Math.atan2(u, v + 6);
  const cracks = Math.abs(lump(a * 9, 3.1, 4.2, 41)) * 3.4 - 1.5;
  const crag = cracks + 1.3 * lump(u, v, 7, 59);
  const d = (Math.hypot(u / 1.1, (v + 6) / (v < -6 ? 1.02 : 0.98)) - crag * ease((Math.hypot(u, v + 6) - 8) / 9)) / 26;
  let up = q < 0 ? seabedOff(-q) : sands(q);
  if (d < 1) up = Math.max(up, Math.min(up, 0) + 30 * Math.pow(1 - Math.pow(Math.max(0, d), 3.4), 0.8));
  for (const [at, half, back, floor] of SKULL_FACE) {
    // Round under, open to the front: seen from the water a dark arch in the wall.
    const across = Math.abs(u - at) / half;
    if (across < 1.25 && v > back - 1.5) up = Math.min(up, floor + 3.2 * across * across + 14 * ease((back + 0.6 - v) / 1.8) + 14 * ease((across - 0.95) / 0.3));
    if (across < 1 && v > back && up > 12) made.paint = STONE;
  }
  up = trodden(up, u, v, SKULL_CLIMB, 1.6, 2);
  up = trodden(up, u, v, SKULL_PATH, 1.9, 2.4);
  return level(up, Math.hypot(u * 0.9, v - 14.2), 4.4, 1.5, 11.5); // the ledge the cave opens on
}

/** The ways into the lagoon: unit vectors from its middle, and half the width a keel has under it all the way through. */
export const REEF_GAPS: readonly (readonly [u: number, v: number])[] = [[0.39, 0.92], [0.93, -0.37]];
const GAP_HALF = 15;
function reef(u: number, v: number) {
  const r = Math.hypot(u, v);
  const bar = 6 + 6.5 * lump(u, v, 33, 71);
  const q = bar - Math.abs(r + 3.5 * lump(u, v, 27, 83) - 52);
  let up = q < 0 ? seabedOff(-q) : sands(q);
  if (q > 1) {
    // Stacks: what the sea has left of a wall of rock.
    const rock = lump(u, v, 11, 97) - 0.3 + 0.12 * lump(u, v, 4, 98);
    if (rock > 0) { up += (9.5 * Math.pow(rock, 0.55) - 1) * ease((q - 1) / 3) * ease(rock / 0.12); if (rock > 0.03) made.paint = STONE; }
  }
  for (const [gu, gv] of REEF_GAPS) {
    if (u * gu + v * gv < 18) continue;
    const across = Math.abs(u * gv - v * gu);
    up = smin(up, -7.6 - 0.8 * lump(u, v, 12, 137) + 1.7 * Math.max(0, across - GAP_HALF), 2);
  }
  if (r < 52) up = smax(up, -11, 4);
  const hump = 8.6 + 0.8 * lump(u, v, 9, 13) - r;
  return Math.max(up, hump < 0 ? seabedOff(-hump) : 1.9 * (1 - Math.pow(1 - hump / 8.6, 2)));
}

/** Where the treasure lies on the Sleeper's back, and the shelf round it a boss can stand on. */
export const SLEEPER_TOP = 15;
export const SLEEPER_R = 46;
export const SLEEPER_SHELF = 74;
const SLEEPER_WAY: readonly PathPoint[] = [[0, 41, 1.9], [0, 33, 3.4], [0, 12, 13.2], [0, 6, 15]];
function sleeper(u: number, v: number) {
  const out = Math.hypot(u / 1.06, v / 0.99) + 3.6 * lump(u, v, 34, 7) + 1.2 * lump(u, v, 12, 8) - SLEEPER_R;
  let up;
  if (out > 0) {
    const shelf = SLEEPER_SHELF - SLEEPER_R;
    up = -(2.4 * ease(out / 8) + 2.6 * Math.min(1, Math.max(0, (out - 8) / (shelf - 8)))) + (out > shelf ? seabedOff(out - shelf) : 0);
    return up;
  }
  up = sands(-out);
  const d = Math.hypot(u / 1.1, (v + 5) / 0.96) + 1.3 * lump(u, v, 22, 9);
  if (d < 37) {
    // The shell: round-backed, steepest at its rim, with ribs from the crown down.
    const back = d <= 8 ? SLEEPER_TOP : SLEEPER_TOP * (1 - Math.pow((d - 8) / 29, 1.9));
    const ribs = 0.55 * Math.cos(Math.atan2(u, v + 5) * 9) * ease((d - 10) / 8) * ease((35 - d) / 7);
    up = smax(up, back + ribs, 1.4);
  }
  up = trodden(up, u, v, SLEEPER_WAY, 1.8, 3.4);
  return level(up, Math.hypot(u, v + 5), 8, 2, SLEEPER_TOP);
}

// Five small secrets.
function horseshoe(u: number, v: number) {
  const r = Math.hypot(u, v) + 1.6 * lump(u, v, 15, 19);
  const open = u / Math.max(1, r); // it opens to the +x side
  let q = 6.2 - Math.abs(r - 14.5);
  if (open > 0.55) q = Math.min(q, 6.2 - (open - 0.55) * 26);
  if (q < 0) return r < 14 ? Math.max(seabedOff(-q), -3.6) : seabedOff(-q);
  return sands(q) + 4.2 * ease((q - 2.5) / 3.5) * ease((-open + 0.45) / 0.9);
}
function pillar(u: number, v: number) {
  const r = Math.hypot(u, v);
  const q = 13.5 + 2.4 * lump(u, v, 12, 29) + 2.5 * ease(v / 14) - r;
  const up = q < 0 ? seabedOff(-q) : sands(q);
  const t = 8.6 + 1.5 * lump(u, v, 7, 31) - r;
  if (t <= 0) return up;
  // A step of fallen rock, then the sheer stack.
  return Math.min(24, up + 5 * ease(t / 1.8) + 21 * ease((t - 1.7) / 2));
}
function sandbank(u: number, v: number) {
  const q = 11 + 2 * lump(u, v, 22, 43) - Math.hypot(Math.max(0, Math.abs(u + 3 * Math.sin(v / 7)) - 10), v);
  if (q < 0) return seabedOff(-q);
  return sands(q) * 0.72 + 3.1 * ease(1 - Math.hypot(u - 9, v + 1) / 8.5);
}
function twins(u: number, v: number) {
  const bend = 1.6 * lump(u, v, 11, 49);
  const a = 12.5 + bend - Math.hypot(u + 8.5, (v - 1) * 1.1), b = 10.5 - bend - Math.hypot((u - 9) * 1.08, v + 2);
  const q = smax(a, b, 9) + 1.4 * lump(u, v, 13, 47);
  if (q < 0) return seabedOff(-q);
  return sands(q) + 7.2 * ease((a - 1) / 10) + 4.4 * ease((b - 1) / 8.5);
}
function crater(u: number, v: number) {
  const r = Math.hypot(u, v) + 1.3 * lump(u, v, 13, 53);
  const q = 21 + 1.4 * lump(u, v, 7, 54) - r;
  if (q < 0) return seabedOff(-q);
  // The rim is down to a sill on the side toward home, so feet can walk in.
  const sill = ease((v / Math.max(1, r) - 0.72) / 0.22);
  const rim = mix(9, 2.6, sill) * (1 + 0.18 * lump(u, v, 9, 61));
  const side = r > 12.5 ? ease((20 - r) / 7.5) : ease((r - 4.5) / 8);
  return mix(sands(q), Math.max(rim, 1.6), side);
}

/** An island in the sea's frame: (x, z) its middle, every other place from there. */
interface IslandRow extends Flat {
  id: string;
  /** The shore's radius. */
  r: number;
  /** The highest ground on it, over the water. */
  top: number;
  /** How far its land and its seabed reach. */
  reach: number;
  shape(u: number, v: number): number;
  /** Bare rock shows wherever the ground is steeper than a climb. */
  steep: boolean;
  /** How much of it no tree stands on (-1 none, 1 all). */
  bare: number;
  /** Where a ship comes in: how far out from the middle toward home her bow meets the sand. */
  land: Readonly<{ u: number; v: number }>;
  /** The ground worth naming. */
  spots: Readonly<Record<string, readonly [u: number, v: number]>>;
}
const ROWS = [
  { id: 'wreck', x: -210, z: 215, r: 42, top: 11.3, reach: 100, shape: wreck, steep: true, bare: -0.15, land: { u: 6, v: 27 }, spots: { beach: [4, 21], hull: [-15, 27], clearing: [-19, 4], top: [2, -10] } },
  { id: 'skull', x: 235, z: 150, r: 36, top: 30, reach: 86, shape: skull, steep: true, bare: 0, land: { u: 3, v: 38 }, spots: { beach: [4, 29], cave: [0, 14.2], path: [13, 32], eye1: [-7.9, 5.4], eye2: [7.9, 5.4], top: [0, -10] } },
  { id: 'reef', x: -255, z: -115, r: 60, top: 8.4, reach: 111, shape: reef, steep: false, bare: 1, land: { u: 0, v: 8.6 }, spots: { hump: [0, 0] } },
  { id: 'sleeper', x: 20, z: -275, r: SLEEPER_R, top: SLEEPER_TOP, reach: 117, shape: sleeper, steep: false, bare: 0.38, land: { u: 0, v: 46 }, spots: { beach: [0, 41], treasure: [0, -5] } },
  { id: 'secret1', x: 345, z: -95, r: 20, top: 5.3, reach: 66, shape: horseshoe, steep: true, bare: -1, land: { u: 0, v: 20.5 }, spots: { hoard: [-14.5, 0], pool: [0, 0] } },
  { id: 'secret2', x: -165, z: -300, r: 14, top: 24, reach: 62, shape: pillar, steep: true, bare: 1, land: { u: 0, v: 16 }, spots: { hoard: [0, 0], beach: [0, 11.5] } },
  { id: 'secret3', x: 200, z: -305, r: 20, top: 4.3, reach: 64, shape: sandbank, steep: false, bare: 1, land: { u: 0, v: 11 }, spots: { hoard: [9, -1] } },
  { id: 'secret4', x: -350, z: 60, r: 19, top: 8.9, reach: 68, shape: twins, steep: true, bare: -1, land: { u: -6, v: 13 }, spots: { hoard: [9, -2], top: [-8.5, 1] } },
  { id: 'secret5', x: 90, z: 60, r: 21, top: 10.2, reach: 66, shape: crater, steep: true, bare: 0, land: { u: 0, v: 21 }, spots: { hoard: [0, 0], sill: [0, 13] } },
] as const satisfies readonly IslandRow[];
export type IslandId = (typeof ROWS)[number]['id'];
type SpotsOf<Row> = Row extends { spots: infer Spots } ? keyof Spots : never;
/** The names of the ground worth naming, whichever island it is on. */
export type SpotName = SpotsOf<(typeof ROWS)[number]>;
export type Island = Readonly<IslandRow> & { readonly id: IslandId };
export const ISLANDS: readonly Island[] = ROWS;

/** Whether a tree's crown over (u, v) keeps clear of an island's named spots. */
function roomFor(spots: Island['spots'], u: number, v: number) {
  for (const name in spots) { const s = spots[name]; if ((u - s[0]) * (u - s[0]) + (v - s[1]) * (v - s[1]) < 49) return false; }
  return true;
}

/** Ground steeper than this, rise over run, is bare rock on an island that has any. */
const ROCK_SLOPE = 0.95;

/**
 * The island whose land or seabed a column of the sea's frame belongs to: `made` for it (see above), or null where only the
 * open sea's own bed lies. The islands' reaches never overlap.
 */
export function islandAt(lx: number, lz: number): IsleColumn | null {
  for (let i = 0; i < ISLANDS.length; i++) {
    const it = ISLANDS[i];
    const u = lx - it.x, v = lz - it.z;
    if (u > it.reach || u < -it.reach || v > it.reach || v < -it.reach) continue;
    if (u * u + v * v > it.reach * it.reach) continue;
    made.paint = 0;
    made.up = it.shape(u, v);
    made.grove = made.up > 3 && lump(u, v, 24, 67) > it.bare && roomFor(it.spots, u, v);
    if (made.up < 0) return made;
    if (it.steep && made.up > 0.2 && made.paint === 0) {
      const slope = Math.hypot(it.shape(u + 1, v) - made.up, it.shape(u, v + 1) - made.up);
      made.paint = slope > ROCK_SLOPE ? STONE : 0;
    }
    if (made.paint === 0 && made.up < 2.7 + 0.5 * lump(u, v, 8, 73)) made.paint = SAND;
    return made;
  }
  return null;
}

// ---- The cove --------------------------------------------------------------------------------------------------------------

/** The dock's line along the sea's z, shore end to sea end; its deck's height; and the ship's berth at its side. */
export const DOCK = { x: 0, z0: 429, z1: 394, y: 30.6 } as const;
export const BERTH = { x: 4.8, z: 402.8 } as const;
export const TAVERN = { x: -29, z: 457, half: 6 } as const;
export const OLD_MAN = { x: 6.5, z: 438 } as const;
/** The broken stone of the mission that starts here (missions/mend): 9 m clear of the dock's walk, the tavern and the palms. */
export const COVE_STONE = { x: 18, z: 453 } as const;
/** The waterline under the dock. */
const FRONT = 422;
/** Rocky arms either side, that keep the swell out: a segment and its half width. */
const ARMS = [[-84, 474, -67, 385, 21], [80, 472, 65, 392, 19]];

/** Metres inland of the cove's own shore: a flat-fronted tongue of land out from the sea's edge. */
export function coveShore(lx: number, lz: number) {
  const x = lx * 1.18, z = lz - (FRONT + 104);
  const ax = x * x, az = z * z;
  const calm = ease((Math.abs(lx) - 10) / 16);
  return 104 - Math.sqrt(Math.sqrt(ax * ax + az * az)) + 3.4 * calm * lump(lx, lz, 26, 89);
}

/** How much of the ground at a column is the cove's own beach, 0..1. */
export function coveHold(lx: number, lz: number) {
  const stray = 5 * lump(lx, lz, 23, 139);
  return (1 - ease((Math.abs(lx) - 41 + stray) / 24)) * (1 - ease((lz - 478 + stray) / 42));
}

/** The cove's beach `q` metres inland of its shore: a slope up from the water, then the level sand. */
export function coveBeach(lx: number, lz: number, q: number) {
  if (q < 0) return seabedOff(-q);
  const run = 9 + 7 * ease((Math.abs(lx - DOCK.x) - 5) / 15);
  let up = 3 * (1 - Math.pow(1 - Math.min(1, q / run), 1.6)) + 0.02 * Math.max(0, q - run);
  up += 0.16 * lump(lx, lz, 14, 101) * ease((q - 4) / 10);
  const d = Math.max(Math.abs(lx - TAVERN.x), Math.abs(lz - TAVERN.z));
  return level(up, d, TAVERN.half + 1, 4, 3.6);
}
/** Whether the cove's ground is sand at a column. */
export const coveSand = (lx: number, lz: number, hold: number) => hold > 0.62 + 0.3 * lump(lx, lz, 12, 103);

/** The rocky arms round the cove: their height, or -Infinity past them. */
export function coveArms(lx: number, lz: number) {
  let up = -Infinity;
  for (const [ax, az, bx, bz, half] of ARMS) {
    const d = toSegment(lx, lz, ax, az, bx, bz);
    if (d > half + 46) continue;
    const q = half - 6 * along - d + 4.6 * lump(lx, lz, 24, 107) + 1.4 * lump(lx, lz, 8, 108);
    up = Math.max(up, q < 0 ? seabedOff(-q) : 0.5 * q + mix(8.5, 5, along) * (1 - Math.exp(-Math.pow(q / 7.5, 1.6))) + 1.2 * lump(lx, lz, 9, 109) * ease(q / 6));
  }
  return up;
}
/** Bare rock on the arms: wherever they are steep, and in patches low down; grass on their backs. */
export const armRock = (lx: number, lz: number, up: number) => up > 1.4 && (lump(lx, lz, 9, 113) + (6 - up) * 0.11 > 0.1
  || Math.hypot(coveArms(lx + 1, lz) - up, coveArms(lx, lz + 1) - up) > ROCK_SLOPE);

/** The seabed is dug no shallower than this along the way out: a ship at the dock is afloat, and so is the way to open sea. */
export function dredged(lx: number, lz: number) {
  if (lz > 440 || lz < 270 || lx > 46 || lx < -46) return Infinity;
  const d = toSegment(lx, lz, DOCK.x, DOCK.z1 - 3, DOCK.x, 300);
  return -7.4 + 0.75 * Math.max(0, d - 22);
}
