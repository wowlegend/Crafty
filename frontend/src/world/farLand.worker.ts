// The far land's worker: it holds the maps (world/farLevels.js) and the tree tiles (world/farTrees.js) round the player,
// off the main thread, and posts each one as it is done, coarsest map first, so the horizon stands within a tenth of a
// second and sharpens inward. A newer place overtakes an older one between maps.
import type { RingSpot } from './ringSpot.ts';
import { settleLand } from './settleLand.ts';
import { climateNoise, seedClimate } from './climate.ts';
import type { Noise } from './worldNoise.ts';
import { FAR_LEVELS, LEVEL_ARRAYS, makeLevel, moveLevel, mendLevel, levelBounds, type FarChanges, type Level, type LevelArray } from './farLevels.ts';
import { chunkTrees, tileTrees, TREE_TILE, type TreeTile } from './farTrees.ts';
import { createFarEdits, type FarEdit } from './farEdits.ts';
import { columnSurface } from './columnSurface.ts';
import { chunkOf } from './chunkLayout.ts';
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
  while (noise2D && changes) {
    const from = performance.now();
    const l = place ? staleLevel(place) : -1, again = owed.pop();
    if (again) send(again, 0, from);
    else if (place && l >= 0) {
      const map = levels[l];
      const columns = moveLevel(map, levels[l + 1] ?? null, noise2D, seed, place[l * 2], place[l * 2 + 1], changes);
      send(map, columns, from);
      // A coarser map that moved carries new hills into the finer maps' horizons the next time they move.
    } else if (mend.length) {
      const at = mend;
      mend = [];
      for (const map of levels) if (!Number.isNaN(map.ox) && mendLevel(map, noise2D, seed, at, changes)) send(map, 0, from);
    } else if (wooded && !cragged && (planted.size > FIRST_TREES || !tiles.length)) {
      cragged = true;
      const crags = cragTexture(TILE_N);
      post({ type: 'crags', crags }, [crags.buffer]);
    } else if (replant.size || tiles.length) {
      const [tx, tz] = replant.values().next().value ?? tiles.shift() as Tile;
      replant.delete(`${tx}_${tz}`);
      planted.add(`${tx}_${tz}`);
      const tile = tileTrees(noise2D, seed, tx, tz, changes.edits);
      post({ type: 'trees', generation, tx, tz, ...tile, ms: performance.now() - from }, [tile.data.buffer]);
    } else break;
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
  } else if (data.type === 'textures') {
    const out = { type: 'textures' as const, ...clothTextures(), tops: topTextures() };
    post(out, [out.cloth.buffer, out.slope.buffer, out.tops.buffer]);
  } else if (data.type === 'edits') {
    if (!changes) return;
    const touched = changes.edits.take(data.cells);
    changes.forget();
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
