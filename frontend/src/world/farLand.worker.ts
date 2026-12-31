// The far land's worker: it holds the maps (world/farLevels.ts) and the tree tiles (world/farTrees.ts) round the player,
// off the main thread, and posts each one as it is done, coarsest map first, so the horizon stands within a tenth of a
// second and sharpens inward. A newer place overtakes an older one between maps. What it worked out for a world it keeps in the
// browser's store (utils/kept.ts): a visit goes on from there, and works out what is new since.
import type { RingSpot } from './ringSpot.ts';
import { settleLand } from './settleLand.ts';
import { climateNoise, seedClimate } from './climate.ts';
import type { Noise } from './worldNoise.ts';
import { FAR_LEVELS, LEVEL_ARRAYS, wholeLevel, makeLevel, moveLevel, mendLevel, levelBounds, type FarChanges, type Level, type LevelArray } from './farLevels.ts';
import { chunkTrees, tileTrees, TREE_TILE, type TreeTile } from './farTrees.ts';
import { createFarEdits, type FarEdit } from './farEdits.ts';
import { columnSurface } from './columnSurface.ts';
import { CHUNK_SIZE, chunkOf } from './chunkLayout.ts';
import { madeBy, madeOnce, packed, shelf, unpacked, type Shelf } from '../utils/kept.ts';
import { TILE_N, clothTextures, topTextures } from './farTextures.ts';
import { cragTexture } from './farCrags.ts';

type Tile = [tx: number, tz: number];
/** To the worker: the textures once, a world by its seed, where the maps' corners are to be (x and z of each, finest first), and the tiles of trees
 *  wanted, nearest first. */
export type ToFar =
  | { type: 'textures' }
  | { type: 'seed'; seed: number; ring: RingSpot; shut: readonly string[]; generation: number }
  | { type: 'edits'; cells: FarEdit[] }
  | { type: 'place'; corners: Float64Array }
  /** The maps in place once more: the card they were on is gone, and the page keeps none. */
  | { type: 'again' }
  | { type: 'trees'; tiles: Tile[] };
/** One map in place, its arrays with it. `generation` is the seed's it was made for, `ms` what it took. */
export type LevelMap = { type: 'level'; generation: number; level: number; ox: number; oz: number; bounds: Float32Array; columns: number; ms: number } & Pick<Level, LevelArray>;
export type TreesTile = { type: 'trees'; generation: number; tx: number; tz: number; ms: number } & TreeTile;
export type FromFar = { type: 'crags'; crags: ReturnType<typeof cragTexture> } | ({ type: 'textures'; tops: ReturnType<typeof topTextures> } & ReturnType<typeof clothTextures>) | LevelMap | TreesTile;
const post = (message: FromFar, transfer: Transferable[]) => self.postMessage(message, { transfer });

let seed = 0, noise2D: Noise | null = null, generation = 0;
let levels: Level[] = [];
let place: Float64Array | null = null;
let owed: Level[] = [];
let tiles: Tile[] = [];
let running = false, cragged = false, wooded = false;
/** The gullies take a third of a second: they are cut after the maps and as many tiles of trees as stand nearest. */
const FIRST_TREES = 16;
// What players cut and dug, the tiles of trees sent so far, and what of both is to be done again for a newer cut.
let changes: FarChanges | null = null;
const planted = new Set<string>();
const replant = new Map<string, Tile>();
let mend: [x: number, z: number][] = [];

// What is kept of this world: the maps, what players had changed when they were put away, and the tiles of trees nobody touched.
const HERE = madeBy(self.location.href), sheets = shelf('far sheets', HERE, 'all');
let world: Shelf = shelf('far', HERE, ''), bringing = false, puttingAway: ReturnType<typeof setTimeout> | undefined;
const fresh = new Set<Level>();
let known = new Map<string, TreeTile>(), grownNow = new Map<string, TreeTile>();
/** Put away this long after the first maps are done, and from then on now and then: a walk makes a new map every few seconds. */
const FIRST_MS = 10000, AGAIN_MS = 180000;
let rest = FIRST_MS;
/** Maps and tiles of a world: more than a walk round one place makes. */
const MOST_KEPT = 1500;
interface KeptMap { ox: number; oz: number; data: ArrayBuffer }

async function putAway() {
  puttingAway = undefined;
  rest = AGAIN_MS;
  const on = world, maps = [...fresh], tilesNow = [...grownNow], marks = changes?.edits.marks();
  fresh.clear(); grownNow = new Map();
  const things: [string, unknown][] = [['marks', marks], ...tilesNow.map(([key, tile]) => [`tile ${key}`, tile] as [string, unknown])];
  // Each is copied as it stands now, and packed while the next step runs.
  for (const [i, data] of maps.map((map) => ({ ox: map.ox, oz: map.oz, data: packed(wholeLevel(map)) })).entries()) things.push([`map ${maps[i].level}`, { ...data, data: await data.data } satisfies KeptMap]);
  await on.put(things);
}

/** The maps and tiles of an earlier visit to this world, mended where players changed the ground since. */
async function bringBack(mine: Level[], on: Shelf) {
  const found = await on.all(), back: Level[] = [];
  for (const map of mine) {
    const was = found.get(`map ${map.level}`) as KeptMap | undefined;
    if (was && await unpacked(was.data, wholeLevel(map)).catch(() => false)) { map.ox = was.ox; map.oz = was.oz; back.push(map); }
  }
  if (levels !== mine || !noise2D || !changes) return;
  const then = (found.get('marks') as Map<string, number> | undefined) ?? new Map<string, number>(), now = changes.edits.marks();
  const since = [...new Set([...then.keys(), ...now.keys()])].filter((key) => then.get(key) !== now.get(key)).map((key) => key.split('_').map((c) => Number(c) * CHUNK_SIZE) as [number, number]);
  for (const map of since.length ? back : []) { mendLevel(map, noise2D, seed, since, changes); fresh.add(map); }
  owed = back;
  const tilesThen = [...found].filter(([key]) => key.startsWith('tile '));
  known = new Map(tilesThen.map(([key, tile]) => [key.slice(5), tile as TreeTile]));
  bringing = false;
  run();
}
/** Whether players changed anything on a tile. */
const touchedTile = (tx: number, tz: number) => {
  const n = TREE_TILE / CHUNK_SIZE;
  for (let i = 0; i < n * n; i++) if (changes!.edits.touched(tx * n + i % n, tz * n + Math.floor(i / n))) return true;
  return false;
};

/** The edits of a new world: none yet. How much of a chunk's wood was felled is worked out once, when it is first asked. */
function noChanges(noise: Noise): FarChanges {
  const edits = createFarEdits((x, z) => columnSurface(noise, x, z).surfaceY), share = new Map<string, number>();
  return {
    edits,
    forget: () => share.clear(),
    felledShare(x, z) {
      const cx = chunkOf(x), cz = chunkOf(z);
      if (!edits.touched(cx, cz)) return 0;
      const key = `${cx}_${cz}`;
      let s = share.get(key);
      if (s === undefined) {
        const { felled, rooted } = chunkTrees(noise, seed, cx, cz, () => {}, edits);
        share.set(key, s = rooted ? felled / rooted : 0);
      }
      return s;
    },
  };
}

function send(map: Level, columns: number, from: number) {
  const { h, a, b, c, d0, d1 } = map;
  const arrays = { h: h.slice(), a: a.slice(), b: b.slice(), c: c.slice(), d0: d0.slice(), d1: d1.slice() } satisfies Pick<Level, LevelArray>;
  post({ type: 'level', generation, level: map.level, ox: map.ox, oz: map.oz, bounds: levelBounds(map), columns, ...arrays, ms: performance.now() - from }, LEVEL_ARRAYS.map((name) => arrays[name].buffer));
}

const breathe = () => new Promise<void>((r) => { setTimeout(r, 0); });

/** The coarsest map that is not where it is wanted, or -1. */
function staleLevel(corners: Float64Array) {
  for (let l = FAR_LEVELS - 1; l >= 0; l--) if (levels[l].ox !== corners[l * 2] || levels[l].oz !== corners[l * 2 + 1]) return l;
  return -1;
}

async function run() {
  if (running) return;
  running = true;
  while (noise2D && changes && !bringing) {
    const from = performance.now();
    const l = place ? staleLevel(place) : -1, again = place ? owed.pop() : undefined;
    if (again) { if (again.ox === place![again.level * 2] && again.oz === place![again.level * 2 + 1]) send(again, 0, from); } // or it moves first
    else if (place && l >= 0) {
      const map = levels[l];
      const columns = moveLevel(map, levels[l + 1] ?? null, noise2D, seed, place[l * 2], place[l * 2 + 1], changes);
      send(map, columns, from);
      fresh.add(map);
      // A coarser map that moved carries new hills into the finer maps' horizons the next time they move.
    } else if (mend.length) {
      const at = mend;
      mend = [];
      for (const map of levels) {
        if (Number.isNaN(map.ox)) continue;
        fresh.add(map);
        if (mendLevel(map, noise2D, seed, at, changes)) send(map, 0, from);
      }
    } else if (wooded && !cragged && (planted.size > FIRST_TREES || !tiles.length)) {
      cragged = true;
      const crags = await madeOnce(sheets, 'crags', () => cragTexture(TILE_N));
      post({ type: 'crags', crags }, [crags.buffer]);
    } else if (replant.size || tiles.length) {
      const [tx, tz] = replant.values().next().value ?? tiles.shift() as Tile;
      replant.delete(`${tx}_${tz}`);
      planted.add(`${tx}_${tz}`);
      const key = `${tx}_${tz}`, whole = !touchedTile(tx, tz), was = whole ? known.get(key) : undefined;
      known.delete(key);
      const tile = was ?? tileTrees(noise2D, seed, tx, tz, changes.edits);
      if (whole && !was) grownNow.set(key, { ...tile, data: tile.data.slice() });
      post({ type: 'trees', generation, tx, tz, ...tile, ms: performance.now() - from }, [tile.data.buffer]);
    } else {
      if (wooded) known.clear();
      if (fresh.size || grownNow.size) puttingAway ??= setTimeout(putAway, rest);
      break;
    }
    await breathe();
  }
  running = false;
}

self.onmessage = ({ data }: MessageEvent<ToFar>) => {
  if (data.type === 'seed') {
    seed = data.seed;
    generation = data.generation;
    settleLand(data.ring, data.shut);
    seedClimate(seed); // where the landmarks stand, on whose ground no tree does (world/landmarkGround.ts)
    noise2D = climateNoise();
    levels = Array.from({ length: FAR_LEVELS }, (_, l) => makeLevel(l));
    tiles = []; owed = [];
    place = null;
    changes = noChanges(noise2D);
    planted.clear(); replant.clear(); mend = [];
    clearTimeout(puttingAway); puttingAway = undefined; rest = FIRST_MS;
    fresh.clear(); known.clear(); grownNow.clear();
    world = shelf('far', HERE, [seed, ...data.ring, ...data.shut].join(' '), MOST_KEPT);
    bringing = true;
    void bringBack(levels, world);
  } else if (data.type === 'textures') {
    void madeOnce(sheets, 'cloths', () => ({ ...clothTextures(), tops: topTextures() })).then((out) => post({ type: 'textures', ...out }, [out.cloth.buffer, out.slope.buffer, out.tops.buffer]));
  } else if (data.type === 'edits') {
    if (!changes) return;
    const touched = changes.edits.take(data.cells);
    changes.forget();
    if (bringing) return; // told with the seed: what the maps that come back lack of it is mended there
    mend.push(...touched);
    for (const [x, z] of touched) {
      const tx = Math.floor(x / TREE_TILE), tz = Math.floor(z / TREE_TILE);
      if (planted.has(`${tx}_${tz}`)) replant.set(`${tx}_${tz}`, [tx, tz]);
    }
  } else if (data.type === 'place') place = data.corners;
  else if (data.type === 'again') owed = levels.filter((map) => !Number.isNaN(map.ox));
  else if (data.type === 'trees') { tiles = data.tiles; wooded = true; }
  run();
};
