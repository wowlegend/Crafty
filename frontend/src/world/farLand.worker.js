// The far land's worker: it holds the maps (world/farLevels.js) and the tree tiles (world/farTrees.js) round the player,
// off the main thread, and posts each one as it is done, coarsest map first, so the horizon stands within a tenth of a
// second and sharpens inward. A newer place overtakes an older one between maps.
import { standRing } from './ringSpot.ts';
import { makeWorldNoise } from './worldNoise.js';
import { FAR_LEVELS, LEVEL_ARRAYS, makeLevel, levelOrigin, moveLevel, levelBounds } from './farLevels.js';
import { tileTrees } from './farTrees.js';
import { clothTextures, roofTexture } from './farTextures.js';

let seed = 0, noise2D = null, generation = 0;
let levels = [];
let place = null;
let tiles = [];
let running = false;

const breathe = () => new Promise((r) => { setTimeout(r, 0); });

/** The coarsest map that is not where the player's place wants it, or -1. */
function staleLevel() {
  if (!place) return -1;
  for (let l = FAR_LEVELS - 1; l >= 0; l--) {
    if (levels[l].ox !== levelOrigin(place.x, l) || levels[l].oz !== levelOrigin(place.z, l)) return l;
  }
  return -1;
}

async function run() {
  if (running) return;
  running = true;
  for (;;) {
    const from = performance.now();
    const l = staleLevel();
    if (l >= 0) {
      const map = levels[l];
      const columns = moveLevel(map, levels[l + 1] ?? null, noise2D, seed, levelOrigin(place.x, l), levelOrigin(place.z, l));
      const out = { type: 'level', generation, level: l, ox: map.ox, oz: map.oz, bounds: levelBounds(map), columns };
      for (const name of LEVEL_ARRAYS) out[name] = map[name].slice();
      out.ms = performance.now() - from;
      self.postMessage(out, LEVEL_ARRAYS.map((name) => out[name].buffer));
      // A coarser map that moved carries new hills into the finer maps' horizons the next time they move.
    } else if (tiles.length) {
      const [tx, tz] = tiles.shift();
      const tile = tileTrees(noise2D, seed, tx, tz);
      self.postMessage({ type: 'trees', generation, tx, tz, ...tile, ms: performance.now() - from }, [tile.data.buffer]);
    } else break;
    await breathe();
  }
  running = false;
}

self.onmessage = ({ data }) => {
  if (data.type === 'seed') {
    seed = data.seed;
    generation = data.generation;
    standRing(data.ring);
    noise2D = makeWorldNoise(seed).noise2D;
    levels = Array.from({ length: FAR_LEVELS }, (_, l) => makeLevel(l));
    tiles = [];
    place = null;
  } else if (data.type === 'textures') {
    const out = { type: 'textures', ...clothTextures(), roof: roofTexture() };
    self.postMessage(out, [out.cloth.buffer, out.slope.buffer, out.roof.buffer]);
  } else if (data.type === 'place') place = { x: data.x, z: data.z };
  else if (data.type === 'trees') tiles = data.tiles;
  run();
};
