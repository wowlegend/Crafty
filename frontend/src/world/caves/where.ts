// where.ts: where a world's caves are. Each has a mouth in a hillside and a way down: past a bend to a gallery, where the common ore
// is, and on to the hall at its end, where the best of it grows. Pure, and a function of the world's own noise (as
// missions/sites.ts is), so the terrain worker and the page find the same caves for any seed.
//
// Three stand round home, a walk apart, and past them the country is laid out in squares of FIELD_M that have one each, where the
// land has a slope to open one in. A cave keeps clear of what else stands in the world, so none of that ever moves for it.
import { isLandmarkChunk } from '../landmarks.ts';
import { CHUNK_SIZE, chunkOf } from '../chunkLayout.ts';
import { DUNGEON_CENTRE_OFFSET, isDungeonChunk } from '../dungeonStamp.ts';
import { computeHeight, fieldsAbout, LAIR_SITE, landBeforeMissions } from '../heightAt.ts';
import { hearthDistance } from '../homeAnchor.ts';
import { missionGround, trailWithin } from '../../missions/ground.ts';
import { OCEAN_CONTINENT_THRESHOLD } from '../oceanProfile.ts';
import { seaAt } from '../../sea/seaColumn.ts';
import { OPEN, floorAt, insideOf, outOf, type Hollow, type Node } from './shape.ts';
import type { Ore, Vein } from './ore.ts';
import type { Flat, Point } from '../../types/place.ts';
import type { Noise } from '../worldNoise.ts';


export interface Cave extends Hollow {
  /** The same on every screen and in every save: 'home0', or its square of the country, '3,-2'. */
  readonly id: string;
  /** The mouth: the floor where the roof begins, and the way in (a unit vector). */
  readonly mouth: Point;
  readonly into: Flat;
  /** 0 round home, and one more for each stretch of country further out. */
  readonly tier: number;
  /** Which point the roof begins at, and the ones the two rooms are round. */
  readonly roof: number; readonly gallery: number; readonly hall: number;
  readonly veins: readonly Vein[];
  /** The box it lies in, its walls' rough rock included. */
  readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; readonly z0: number; readonly z1: number;
}

/** A side of a square of the country, and how far from home the first ones lie. */
export const FIELD_M = 256;
const FIELDS_FROM = 340;
/** A square is looked over in this many rows of places. */
const TRIES = 8;
/** Round home: how far each of the three may be, and how far round from one another they stand. */
const HOME: readonly { from: number; to: number; tier: number }[] = [{ from: 84, to: 150, tier: 0 }, { from: 150, to: 240, tier: 1 }, { from: 215, to: 330, tier: 1 }];
const HOME_APART = Math.PI / 2.6;
/** The rock kept over a roof, and the ground that is too near the sea to open a cave in. */
const COVER = 2.4, DRY_Y = 34;
/** And over the two rooms, so that their roofs are rock and not the soil. */
const ROOM_COVER = 4.6;
/** Points of a cave's line are this far apart. */
const STEP = 3;

/** A stable [0, 1) for two whole numbers and a salt. */
function hash(a: number, b: number, salt: number) {
  let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** What a world's land says of a place, and what a cave keeps off. */
interface Land {
  height(x: number, z: number): number;
  /** Lets go of the heights it has answered: a cave once decided asks for none of them again. */
  forget(): void;
  /** What stands on the surface, or hangs under it, and how near a cave may come to it. */
  taken: readonly (Flat & { r: number })[];
  wet(x: number, z: number): boolean;
  trail(x: number, z: number): boolean;
}

function landOf(noise2D: Noise): Land {
  const landAt = landBeforeMissions(noise2D), taken = [...missionGround(noise2D, landAt), { ...LAIR_SITE, r: 170 }];
  const heights = new Map<string, number>();
  return {
    // The ground as it will stand, on whole metres: many tries ask the same columns. The sea's own columns are 0: no cave comes near them.
    height(x, z) {
      const gx = Math.round(x), gz = Math.round(z), key = `${gx},${gz}`;
      let y = heights.get(key);
      if (y === undefined) {
        const { continent, baseHeight } = computeHeight(noise2D, gx, gz);
        heights.set(key, y = continent < OCEAN_CONTINENT_THRESHOLD ? 0 : baseHeight + 0.5);
      }
      return y;
    },
    forget: () => heights.clear(),
    taken,
    wet: (x, z) => seaAt(noise2D, Math.round(x), Math.round(z), landAt) !== null || fieldsAbout(noise2D, x, z) !== null,
    trail: (x, z) => trailWithin(noise2D, x, z, 12),
  };
}

/** A landmark's middle within `m` of (x, z): one to a chunk (world/landmarks.ts). */
function landmarkBy(x: number, z: number, m: number) {
  for (let cz = chunkOf(z - m); cz <= chunkOf(z + m); cz++) for (let cx = chunkOf(x - m); cx <= chunkOf(x + m); cx++) {
    if (isLandmarkChunk(cx, cz) && Math.hypot((cx + 0.5) * CHUNK_SIZE - x, (cz + 0.5) * CHUNK_SIZE - z) < m) return true;
  }
  return false;
}
function roomBy(x: number, z: number, m: number) {
  for (let cz = chunkOf(z - m); cz <= chunkOf(z + m); cz++) for (let cx = chunkOf(x - m); cx <= chunkOf(x + m); cx++) {
    if (isDungeonChunk(cx, cz) && Math.max(Math.abs(cx * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET - x), Math.abs(cz * CHUNK_SIZE + DUNGEON_CENTRE_OFFSET - z)) < m + 7) return true;
  }
  return false;
}

/** What a cave's own line is drawn from. */
interface Draw { bend: number; bend2: number; long: number; wide: number; hall: number }

/** The line of a cave from (x, z) into the hill along `a` (a bearing, radians from +x to +z), or null where the land will not hold one. */
function line(land: Land, x: number, z: number, a: number, { bend, bend2, long, wide, hall }: Draw): { nodes: Node[]; roof: number; gallery: number; hallAt: number; steep: number } | null {
  const ground = land.height(x, z);
  if (ground < DRY_Y) return null;
  // A slope to walk into, and level ground before it.
  const rise = land.height(x + Math.cos(a) * 9, z + Math.sin(a) * 9) - ground, before = land.height(x - Math.cos(a) * 8, z - Math.sin(a) * 8) - ground;
  if (rise < 2.2 || before > 0.8 || before < -6) return null;
  const nodes: Node[] = [{ x: x - Math.cos(a) * 5, y: Math.min(ground, land.height(x - Math.cos(a) * 5, z - Math.sin(a) * 5)) + 0.1, z: z - Math.sin(a) * 5, w: 4.2, h: OPEN }];
  let px = x, pz = z, y = ground - 0.5, way = a, roof = -1;
  const put = (w: number, h: number, down: number, cover = COVER): boolean => {
    const over = Math.min(land.height(px, pz), land.height(px + Math.sin(way) * w, pz - Math.cos(way) * w), land.height(px - Math.sin(way) * w, pz + Math.cos(way) * w));
    if (roof < 0 && over - (y + h) >= COVER - 0.8) roof = nodes.length;
    // Under the roof it goes down as steeply as it takes to keep rock over it, up to what feet still walk.
    if (roof >= 0) y = Math.min(y, over - h - cover);
    const last = nodes[nodes.length - 1];
    if (roof >= 0 && last.y - y > STEP * 0.62) return false;
    nodes.push({ x: px, y, z: pz, w, h: roof < 0 ? OPEN : h });
    px += Math.cos(way) * STEP; pz += Math.sin(way) * STEP; y -= down * STEP;
    return y > 6;
  };
  const passage = 2.5 * wide, high = 4.3;
  // In, still in the daylight; then round a bend and out of it.
  for (let i = 0; i < 4; i++) if (!put(i === 0 ? 3.4 : passage, high, 0.2)) return null;
  if (roof < 0) return null;
  for (let i = 0; i < 3 + long; i++) { way += bend / (3 + long); if (!put(passage, high, 0.34)) return null; }
  // The gallery.
  for (const w of [4.6, 6, 4.8]) if (!put(w * wide, 6.2, 0.12, ROOM_COVER)) return null;
  const gallery = nodes.length - 2;
  for (let i = 0; i < 4 + long; i++) { way += bend2 / (4 + long); if (!put(passage, high, 0.34)) return null; }
  // The hall, wide enough to fight in.
  for (const w of [0.62, 0.95, 1, 0.8]) if (!put(w * hall, w * 9.5, 0.03, ROOM_COVER)) return null;
  const hallAt = nodes.length - 2;
  return { nodes, roof, gallery, hallAt, steep: rise };
}

const ORES: readonly { gallery: readonly Ore[]; hall: readonly Ore[]; heart: Ore }[] = [
  { gallery: ['coal', 'iron'], hall: ['iron'], heart: 'iron' },
  { gallery: ['iron', 'coal'], hall: ['iron'], heart: 'gold' },
  { gallery: ['iron', 'gold'], hall: ['iron'], heart: 'diamond' },
  { gallery: ['gold', 'iron'], hall: ['gold'], heart: 'diamond' },
];

/** The place on the wall met from inside a room on a bearing at a height over its floor. */
function onWall(cave: Hollow, from: Point, bearing: number, up: number): Point {
  let x = from.x, z = from.z;
  const y = floorAt(cave, from.x, from.y + 2, from.z) + up;
  for (let i = 0; i < 60; i++) {
    const d = insideOf(cave, x, y, z);
    if (d < 0.05) break;
    x += Math.cos(bearing) * Math.max(0.1, d * 0.8); z += Math.sin(bearing) * Math.max(0.1, d * 0.8);
  }
  return { x, y, z };
}

function build(land: Land, id: string, x: number, z: number, a: number, tier: number, roll: (k: number) => number): Cave | null {
  const side = roll(1) < 0.5 ? 1 : -1;
  const drawn = line(land, x, z, a, {
    bend: side * (0.9 + roll(2) * 0.5), bend2: -side * (0.5 + roll(3) * 0.9), long: Math.floor(roll(4) * 2), wide: 0.95 + roll(5) * 0.2, hall: 9.4 + roll(6) * 1.8,
  });
  if (!drawn) return null;
  const { nodes, roof, gallery, hallAt } = drawn;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], near = i < roof + 3; // near the surface it keeps off what stands there
    if (hearthDistance(n.x, n.z) < 56 || land.height(n.x, n.z) < DRY_Y || land.wet(n.x, n.z)) return null;
    if (land.taken.some((t) => Math.hypot(t.x - n.x, t.z - n.z) < t.r + n.w)) return null;
    if (roomBy(n.x, n.z, n.w + 3) || (near && landmarkBy(n.x, n.z, 26))) return null;
  }
  const salt = roll(7) * 40, hollow: Hollow = { nodes, salt };
  const ores = ORES[Math.min(ORES.length - 1, tier)], veins: Vein[] = [];
  const along = (i: number) => Math.atan2(nodes[i].z - nodes[i - 1].z, nodes[i].x - nodes[i - 1].x);
  // On the wall that is looked at on the way in, a little to one side of straight on, and the next one across from it.
  ores.gallery.forEach((ore, i) => veins.push({ ...onWall(hollow, nodes[gallery], along(gallery) + (i ? -1 : 1) * side * (0.75 + roll(10 + i) * 0.5), 1.5), ore, r: 2.5 }));
  ores.hall.forEach((ore, i) => veins.push({ ...onWall(hollow, nodes[hallAt], along(hallAt) - side * (1.3 + roll(14 + i) * 0.4), 1.6), ore, r: 2.5 }));
  veins.push({ ...onWall(hollow, nodes[hallAt], along(hallAt) + side * (roll(16) - 0.5) * 0.5, 2), ore: ores.heart, r: 3.5, heart: true });
  const m = nodes[roof], dx = Math.cos(a), dz = Math.sin(a);
  const pad = 4;
  return Object.freeze({
    id, salt, nodes, roof, gallery, hall: hallAt, tier, veins, mouth: { x: m.x, y: m.y, z: m.z }, into: { x: dx, z: dz },
    x0: Math.min(...nodes.map((n) => n.x - n.w)) - pad, x1: Math.max(...nodes.map((n) => n.x + n.w)) + pad,
    z0: Math.min(...nodes.map((n) => n.z - n.w)) - pad, z1: Math.max(...nodes.map((n) => n.z + n.w)) + pad,
    y0: Math.min(...nodes.map((n) => n.y)) - 3, y1: Math.max(...nodes.map((n) => n.y + (n.h === OPEN ? 14 : n.h))) + 3,
  });
}

/** What a place costs against the others: the sooner a cave is under its roof the better its mouth looks. */
const costOf = (cave: Cave, land: Land) => cave.roof * 3 + Math.max(0, 5 - (land.height(cave.mouth.x + cave.into.x * 6, cave.mouth.z + cave.into.z * 6) - land.height(cave.mouth.x, cave.mouth.z)));

/** How much the land climbs over eight metres at (x, z), and the way up. */
function slope(land: Land, x: number, z: number) {
  const gx = land.height(x + 4, z) - land.height(x - 4, z), gz = land.height(x, z + 4) - land.height(x, z - 4);
  return { rise: Math.hypot(gx, gz), up: Math.atan2(gz, gx) };
}
/** As steep as a mouth looks best in, and the least and the most one can be opened in, metres in eight. */
const BEST_RISE = 6, LEAST_RISE = 1.8, MOST_RISE = 14;
/** Of these places the best cave of the first few that can be opened, the likeliest tried first. */
function openOne(land: Land, id: string, tier: number, spots: readonly (Flat & { cost: number })[], enough: number): Cave | null {
  const likely: (Flat & { up: number; cost: number })[] = [];
  for (const { x, z, cost } of spots) {
    if (land.height(x, z) < DRY_Y) continue;
    const { rise, up } = slope(land, x, z);
    if (rise > LEAST_RISE && rise < MOST_RISE) likely.push({ x, z, up, cost: cost + Math.abs(rise - BEST_RISE) });
  }
  likely.sort((a, b) => a.cost - b.cost);
  let best: Cave | null = null, least = Infinity, found = 0;
  for (const { x, z, up, cost: at } of likely) {
    // Up the slope, or a little to either side of straight up it.
    for (const off of [0, 0.3, -0.3]) {
      const cave = build(land, id, x, z, up + off, tier, (q) => hash(x, z, q));
      if (!cave) continue;
      const cost = costOf(cave, land) + at;
      if (cost < least) { best = cave; least = cost; }
      found += 1;
      break;
    }
    if (found >= enough) break;
  }
  return best;
}

interface World { land: Land; home: Cave[]; fields: Map<string, Cave | null>; crossed: Map<string, boolean>; /** The square another thread looks over, and since when. */ sent: { id: string; at: number } | null }
const byNoise = new WeakMap<Noise, World>();
let shut: ReadonlySet<string> = new Set(), named = '';
/** The caves this world does without, because something was built or dug where they would be (`clearOf`). */
export function shutCaves(ids: readonly string[]) { shut = new Set(ids); named = ids.join(' '); }
/** Them in one word, to tell when they change. */
export const shutKey = () => named;
export const cavesShut = (): readonly string[] => [...shut];
/** A saved list of them, or null where a save has none. */
export const liveShut = (v: unknown): string[] | null => (Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string' && /^(home\d|-?\d{1,4},-?\d{1,4})$/.test(id)).slice(0, 2000) : null);

function worldOf(noise2D: Noise): World {
  let world = byNoise.get(noise2D);
  if (world) return world;
  const land = landOf(noise2D), home = homeOf(noise2D, land);
  land.forget();
  byNoise.set(noise2D, world = { land, home, fields: new Map(), crossed: new Map(), sent: null });
  return world;
}
/** Those round home as another thread found them (missions/pup/seek.ts): a sixth of a second of a slow page's time. */
export function homeFound(noise2D: Noise, home: Cave[]) {
  if (!byNoise.has(noise2D)) byNoise.set(noise2D, { land: landOf(noise2D), home, fields: new Map(), crossed: new Map(), sent: null });
}
export const homeIn = (noise2D: Noise) => worldOf(noise2D).home;

function homeOf(noise2D: Noise, land: Land) {
  const home: Cave[] = [], turn = (noise2D(531.7, -283.1) * 0.5 + 0.5) * Math.PI * 2;
  for (const [i, { from, to, tier }] of HOME.entries()) {
    // Land with no slope for one there has it a little further out.
    let cave: Cave | null = null;
    for (const [near, far] of [[from, to], [to, to + 110]]) {
      const spots: (Flat & { cost: number })[] = [];
      for (let r = near; r <= far; r += 13) for (let k = 0, n = Math.round((r * Math.PI * 2) / 14); k < n; k++) {
        const a = turn + (k / n) * Math.PI * 2;
        if (home.some((c) => Math.abs(((Math.atan2(c.mouth.z, c.mouth.x) - a + Math.PI * 5) % (Math.PI * 2)) - Math.PI) < HOME_APART)) continue;
        spots.push({ x: Math.round(Math.cos(a) * r), z: Math.round(Math.sin(a) * r), cost: (r - near) * 0.05 });
      }
      cave = openOne(land, `home${i}`, tier, spots, 4);
      if (cave) break;
    }
    if (cave) home.push(cave);
  }
  return home;
}

/** The cave of a square of the country, or null. */
function fieldCave(world: World, i: number, j: number): Cave | null {
  const id = `${i},${j}`;
  let cave = world.fields.get(id);
  if (cave !== undefined) return cave;
  cave = null;
  const far = Math.hypot((i + 0.5) * FIELD_M, (j + 0.5) * FIELD_M), tier = Math.min(3, Math.floor(far / 520) + 1);
  if (far > FIELDS_FROM) {
    // Clear of the square's edge, so that two squares' caves never meet.
    const at = (q: number, k: number, salt: number) => Math.round((q + 0.3 + ((k + hash(i * 31 + j, k, salt)) / TRIES) * 0.4) * FIELD_M);
    const spots = Array.from({ length: TRIES * TRIES }, (_, k) => ({ x: at(i, k % TRIES, 100), z: at(j, Math.floor(k / TRIES), 101), cost: hash(i, j, k) * 3 }));
    cave = openOne(world.land, id, tier, spots, 2);
    if (cave && world.home.some((c) => Math.hypot(c.mouth.x - cave!.mouth.x, c.mouth.z - cave!.mouth.z) < 170)) cave = null;
  }
  world.fields.set(id, cave);
  world.land.forget(); // the next square's are others: kept, they came to 2 MB for every kilometre walked, here and again in the land's worker
  return cave;
}

/** The cave of a square, for a thread that looks for another. */
export const caveIn = (noise2D: Noise, i: number, j: number) => fieldCave(worldOf(noise2D), i, j);
let scout: ((noise2D: Noise, i: number, j: number) => boolean) | null = null;
/** Who looks a square over for this thread and answers with `caveFound` (world/terrainStream.ts): false where they can't. On the page the ten or thirty
 *  milliseconds one takes were a frame that came late, every hundred metres of a walk. */
export const lookedOverBy = (who: typeof scout) => { scout = who; };
export function caveFound(noise2D: Noise, i: number, j: number, cave: Cave | null) {
  const world = worldOf(noise2D), id = `${i},${j}`;
  if (!world.fields.has(id)) world.fields.set(id, cave);
  if (world.sent?.id === id) world.sent = null;
}
/** Unanswered for so long, ms, it is looked over here. */
const LOST_MS = 4000;

/** Whether every square within `m` of (x, z) has been looked over. False has one more looked over: ask again next frame. */
export function cavesKnown(noise2D: Noise, x: number, z: number, m: number) {
  const world = worldOf(noise2D), reach = m + 90;
  let asked = false;
  for (let j = Math.floor((z - reach) / FIELD_M); j <= Math.floor((z + reach) / FIELD_M); j++) for (let i = Math.floor((x - reach) / FIELD_M); i <= Math.floor((x + reach) / FIELD_M); i++) {
    if (world.fields.has(`${i},${j}`)) continue;
    if (asked) return false;
    if (world.sent && performance.now() - world.sent.at < LOST_MS) return false;
    if (!world.sent && scout?.(noise2D, i, j)) { world.sent = { id: `${i},${j}`, at: performance.now() }; return false; }
    world.sent = null;
    fieldCave(world, i, j);
    asked = true;
  }
  return true;
}

/** Whether the pup's trail runs over a cave's mouth: then there is none there. Asked of a cave only once somebody is near it, since finding
 *  the trail takes a fifth of a second. */
function trodden({ land, crossed }: World, c: Cave) {
  let on = crossed.get(c.id);
  if (on === undefined) crossed.set(c.id, on = c.nodes.some((n, i) => i < c.roof + 3 && land.trail(n.x, n.z)));
  return on;
}

/** Every cave whose box is within `m` of (x, z), those this world does without aside; or with `all` those too. */
export function cavesNear(noise2D: Noise, x: number, z: number, m: number, all = false): Cave[] {
  const world = worldOf(noise2D), out: Cave[] = [];
  const take = (c: Cave | null) => {
    if (c && (all || !shut.has(c.id)) && x > c.x0 - m && x < c.x1 + m && z > c.z0 - m && z < c.z1 + m && (all || !trodden(world, c))) out.push(c);
  };
  if (Math.hypot(x, z) < 550 + m) world.home.forEach(take);
  // A cave runs out of its square by less than its own length.
  const reach = m + 90;
  for (let j = Math.floor((z - reach) / FIELD_M); j <= Math.floor((z + reach) / FIELD_M); j++) for (let i = Math.floor((x - reach) / FIELD_M); i <= Math.floor((x + reach) / FIELD_M); i++) take(fieldCave(world, i, j));
  return out;
}

/** Whether a cave took the rock of a cell away (carve.ts). No edit says so. */
export const caveTook = (noise2D: Noise, x: number, y: number, z: number) =>
  cavesNear(noise2D, x + 0.5, z + 0.5, 0).some((c) => insideOf(c, x + 0.5, y + 0.5, z + 0.5) >= 0);

/** How far from the cut that leads into a cave no tree stands, metres. */
const MOUTH_CLEAR = 3, CLEAR_OUT = 22;
/** Whether a column lies at a cave's mouth, where no tree stands: in the way in, or in front of it where it is seen from. */
export function caveTreeless(noise2D: Noise, x: number, z: number) {
  return cavesNear(noise2D, x, z, CLEAR_OUT).some((c) => atMouth(c, x, z, 0));
}
/** Whether (x, z) is within `more` metres of that ground. */
function atMouth({ nodes, roof, mouth, into }: Cave, x: number, z: number, more: number) {
  for (let i = 0; i <= roof; i++) if (Math.hypot(nodes[i].x - x, nodes[i].z - z) < nodes[i].w + MOUTH_CLEAR + more) return true;
  const out = (mouth.x - x) * into.x + (mouth.z - z) * into.z, side = Math.abs((x - mouth.x) * into.z - (z - mouth.z) * into.x);
  return out > 0 && out < CLEAR_OUT + more && side < 4 + out * 0.2 + more;
}

/** The three round home, nearest first; with `all`, as cavesNear's. */
export function homeCaves(noise2D: Noise, all = false): Cave[] {
  const world = worldOf(noise2D);
  return world.home.filter((c) => all || (!shut.has(c.id) && !trodden(world, c)));
}

/** How near to a cave's walls something built or dug before it was there keeps it shut, metres; and a mine, whose way may go on through a
 *  hollow of the old rock that the cave's walls would fill. */
const BESIDE = 3.5, MINE = 8;
const byMine = ({ nodes }: Cave, { x, y, z }: Point) => nodes.some((n) => Math.abs(y - n.y) < MINE + 4 && Math.hypot(n.x - x, n.z - z) < n.w + MINE);
/**
 * The caves a world does without: `blocks` are its edits (`x_y_z` to a block, 0 dug out), and `stood` where its player was left. What was built
 * or dug where one would be is kept as it stood, and so is what was built in a tree that its mouth would do without. The save keeps the list, so
 * what is dug later never shuts a cave.
 */
export function clearOf(noise2D: Noise, blocks: ReadonlyMap<string, number>, stood: Point | null = null): string[] {
  const out = new Set<string>(), { land } = worldOf(noise2D);
  // Whole chunks first: a big world's edits lie close together.
  const by = new Map<string, (Point & { built: boolean })[]>();
  const add = (x: number, y: number, z: number, built: boolean) => {
    const at = `${chunkOf(x)},${chunkOf(z)}`, list = by.get(at);
    if (list) list.push({ x, y, z, built }); else by.set(at, [{ x, y, z, built }]);
  };
  for (const [key, block] of blocks) { const [x, y, z] = key.split('_').map(Number); add(x, y, z, block !== 0); }
  if (stood) add(Math.floor(stood.x), Math.floor(stood.y), Math.floor(stood.z), false);
  for (const [at, cells] of by) {
    const [cx, cz] = at.split(',').map(Number);
    for (const cave of cavesNear(noise2D, (cx + 0.5) * CHUNK_SIZE, (cz + 0.5) * CHUNK_SIZE, CHUNK_SIZE + CLEAR_OUT, true)) {
      if (!out.has(cave.id) && cells.some((c) => {
        if (c.y > cave.y0 && insideOf(cave, c.x + 0.5, c.y + 0.5, c.z + 0.5) > -BESIDE) return true;
        const mine = byMine(cave, c), tree = c.built && atMouth(cave, c.x, c.z, 3);
        if (!mine && !tree) return false;
        const over = c.y - land.height(c.x, c.z);
        return (mine && over < -3) || (tree && over > 2);
      })) out.add(cave.id);
    }
  }
  return [...out];
}

export { insideOf, floorAt, outOf };
