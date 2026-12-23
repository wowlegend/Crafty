// Builds the drawn water's maps and its two tiling pictures off the main thread: about a tenth of a second each, more on
// a phone.
import { makeWorldNoise } from './worldNoise.js';
import { buildWaterMap } from './waterMap.js';
import { rippleTile, webTile } from '../render/waterTextures.js';

let seed = null;
let noise = null;

self.onmessage = ({ data }) => {
  if (data.tiles) {
    const ripples = rippleTile(), webs = webTile();
    self.postMessage({ ripples, webs }, [ripples.buffer, webs.buffer]);
    return;
  }
  if (data.seed !== seed) { seed = data.seed; noise = makeWorldNoise(seed).noise2D; }
  const map = buildWaterMap(noise, data.originX, data.originZ, data.step);
  self.postMessage({ level: data.level, seed, ...map }, [map.shape.buffer, map.kind.buffer]);
};
