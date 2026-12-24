// Builds the drawn water's maps and its two tiling pictures off the main thread: about a tenth of a second each, more on
// a phone.
import { makeWorldNoise, type Noise } from './worldNoise.ts';
import { buildWaterMap } from './waterMap.ts';
import { rippleTile, webTile } from '../render/waterTextures.js';

/** The two tiling pictures, or one map: `level` near or far, back with it (render/WaterSurface.jsx). */
type Ask = { tiles: true } | { tiles?: undefined; level: string; seed: number; step: number; originX: number; originZ: number };

let seed: number | null = null;
let noise: Noise | null = null;

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  if (data.tiles) {
    const ripples = rippleTile(), webs = webTile();
    self.postMessage({ ripples, webs }, { transfer: [ripples.buffer, webs.buffer] });
    return;
  }
  if (!noise || data.seed !== seed) { seed = data.seed; noise = makeWorldNoise(seed).noise2D; }
  const map = buildWaterMap(noise, data.originX, data.originZ, data.step);
  self.postMessage({ level: data.level, seed, ...map }, { transfer: [map.shape.buffer, map.kind.buffer, map.tops.buffer] });
};
