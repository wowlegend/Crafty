// The far land's worker: it holds the maps (world/farLevels.js) and the tree tiles (world/farTreeTiles.ts) round the player,
// off the main thread, and posts each one as it is done, coarsest map first, so the horizon stands within a tenth of a
// second and sharpens inward. A newer place overtakes an older one between maps.
import { standRing, type RingSpot } from './ringSpot.ts';
import { makeWorldNoise, type Noise } from './worldNoise.ts';
import { FAR_LEVELS, LEVEL_ARRAYS, makeLevel, levelOrigin, moveLevel, levelBounds, type Level, type LevelArray } from './farLevels.ts';
import { tileTrees, type TreeTile } from './farTreeTiles.ts';
import type { Flat } from '../types/place.ts';
import { clothTextures, roofTexture } from './farTextures.ts';

type Tile = [tx: number, tz: number];
/** To the worker: the textures once, a world by its seed, where the eye is, and the tiles of trees wanted, nearest first. */
export type ToFar =
  | { type: 'textures' }
  | { type: 'seed'; seed: number; ring: RingSpot; generation: number }
  | { type: 'place'; x: number; z: number }
  | { type: 'trees'; tiles: Tile[] };
/** One map in place, its arrays with it. `generation` is the seed's it was made for, `ms` what it took. */
export type LevelMap = { type: 'level'; generation: number; level: number; ox: number; oz: number; bounds: Float32Array; columns: number; ms: number } & Pick<Level, LevelArray>;
export type TreesTile = { type: 'trees'; generation: number; tx: number; tz: number; ms: number } & TreeTile;
export type FromFar = ({ type: 'textures'; roof: ReturnType<typeof roofTexture> } & ReturnType<typeof clothTextures>) | LevelMap | TreesTile;
const post = (message: FromFar, transfer: Transferable[]) => self.postMessage(message, { transfer });

let seed = 0, noise2D: Noise | null = null, generation = 0;
let levels: Level[] = [];
let place: Flat | null = null;
let tiles: Tile[] = [];
let running = false;

const breathe = () => new Promise<void>((r) => { setTimeout(r, 0); });

/** The coarsest map that is not where the player's place wants it, or -1. */
function staleLevel(place: Flat) {
  for (let l = FAR_LEVELS - 1; l >= 0; l--) {
    if (levels[l].ox !== levelOrigin(place.x, l) || levels[l].oz !== levelOrigin(place.z, l)) return l;
  }
  return -1;
}

async function run() {
  if (running) return;
  running = true;
  while (noise2D) {
    const from = performance.now();
    const l = place ? staleLevel(place) : -1;
    if (place && l >= 0) {
      const map = levels[l];
      const columns = moveLevel(map, levels[l + 1] ?? null, noise2D, seed, levelOrigin(place.x, l), levelOrigin(place.z, l));
      const { h, a, b, c, d0, d1 } = map;
      const arrays = { h: h.slice(), a: a.slice(), b: b.slice(), c: c.slice(), d0: d0.slice(), d1: d1.slice() } satisfies Pick<Level, LevelArray>;
      post({ type: 'level', generation, level: l, ox: map.ox, oz: map.oz, bounds: levelBounds(map), columns, ...arrays, ms: performance.now() - from }, LEVEL_ARRAYS.map((name) => arrays[name].buffer));
      // A coarser map that moved carries new hills into the finer maps' horizons the next time they move.
    } else if (tiles.length) {
      const [tx, tz] = tiles.shift() as Tile;
      const tile = tileTrees(noise2D, seed, tx, tz);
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
    standRing(data.ring);
    noise2D = makeWorldNoise(seed).noise2D;
    levels = Array.from({ length: FAR_LEVELS }, (_, l) => makeLevel(l));
    tiles = [];
    place = null;
  } else if (data.type === 'textures') {
    const out = { type: 'textures' as const, ...clothTextures(), roof: roofTexture() };
    post(out, [out.cloth.buffer, out.slope.buffer, out.roof.buffer]);
  } else if (data.type === 'place') place = { x: data.x, z: data.z };
  else if (data.type === 'trees') tiles = data.tiles;
  run();
};
