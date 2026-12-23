// seaDepth.ts — how deep the water is round the eye, as a table the sea's sheet reads on the GPU (render/oceanLook.js: the
// pale shallows, the surf, the beds that show through) and whatever floats reads here. One texel to every few metres,
// wrapped, so as the eye travels only the new edge is worked out: a tile or two a frame, the nearest first.
import * as THREE from 'three';
import { SEA_LEVEL } from './oceanProfile.ts';
import { climateNoise, surfaceBlockAt } from './climate.ts';

const TILES = 16, TILE = 16, N = TILES * TILE;
/** Metres to a texel, and across the whole table: it reaches as far as the sheet does (render/Ocean.jsx REACH). */
export const CELL_M = 3.4;
export const SPAN_M = CELL_M * N;
/** A texel's 0 to 1 is this many metres of depth, from SHOAL_M above the water down. */
export const RANGE_M = 20;
export const SHOAL_M = 4;
const OPEN = 255;
const TILE_M = CELL_M * TILE;

const texels = new Uint8Array(N * N).fill(OPEN);
const holds: string[] = new Array(TILES * TILES).fill('');
let noise: unknown = null;
let idleAt = '';

export const depthPicture = new THREE.DataTexture(texels, N, N, THREE.RedFormat);
depthPicture.wrapS = depthPicture.wrapT = THREE.RepeatWrapping;
depthPicture.magFilter = depthPicture.minFilter = THREE.LinearFilter;
depthPicture.needsUpdate = true;

const mod = (a: number, n: number) => ((a % n) + n) % n;

function fillTile(tx: number, tz: number) {
  const u0 = mod(tx, TILES) * TILE, v0 = mod(tz, TILES) * TILE;
  for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
    // A texel's value stands at its middle, which is where the GPU reads it back from.
    const x = (tx * TILE + i + 0.5) * CELL_M, z = (tz * TILE + j + 0.5) * CELL_M;
    const depth = SEA_LEVEL - (surfaceBlockAt(x, z).groundY as number);
    texels[(v0 + j) * N + u0 + i] = Math.max(0, Math.min(255, ((depth + SHOAL_M) / RANGE_M) * 255));
  }
}

/** Bring the table up to date round (x, z), at most `tiles` tiles of it. True while there is more to do. */
export function readDepths(x: number, z: number, tiles = 2) {
  if (noise !== climateNoise()) { noise = climateNoise(); holds.fill(''); texels.fill(OPEN); idleAt = ''; depthPicture.needsUpdate = true; }
  const cx = Math.floor(x / TILE_M), cz = Math.floor(z / TILE_M), here = `${cx}_${cz}`;
  if (here === idleAt) return false;
  for (let done = 0; done < tiles; done++) {
    let best = Infinity, bx = 0, bz = 0;
    for (let i = -TILES / 2; i < TILES / 2; i++) for (let j = -TILES / 2; j < TILES / 2; j++) {
      const d = (i + 0.5) * (i + 0.5) + (j + 0.5) * (j + 0.5);
      if (d < best && holds[mod(cz + j, TILES) * TILES + mod(cx + i, TILES)] !== `${cx + i}_${cz + j}`) { best = d; bx = cx + i; bz = cz + j; }
    }
    if (best === Infinity) { idleAt = here; return false; }
    fillTile(bx, bz);
    holds[mod(bz, TILES) * TILES + mod(bx, TILES)] = `${bx}_${bz}`;
    depthPicture.needsUpdate = true;
  }
  return true;
}

/** Metres of water at (x, z) as the sheet reads it: smooth between texels, RANGE_M - SHOAL_M where it is deeper or not yet read. */
export function depthHere(x: number, z: number) {
  const u = x / CELL_M - 0.5, v = z / CELL_M - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const at = (p: number, q: number) => texels[mod(q, N) * N + mod(p, N)];
  const t = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  return (t / 255) * RANGE_M - SHOAL_M;
}
