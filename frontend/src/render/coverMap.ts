import * as THREE from 'three';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';
import { GRASS_MAX, type CoverTile } from '../world/coverTile.ts';
import type { Cover, loadedCover } from '../world/loadedCover.ts';

// The loaded chunks' cover tiles (world/coverTile.ts) side by side in a few textures a metre a texel, wrapped: world
// column (x, z) is always texel (x mod SIZE, z mod SIZE), so a chunk is written once where it stands and the player
// walking moves nothing. SIZE is wider than the loaded square of any tier. Every blade and every plant reads the ground
// it stands on from here, so no draw carries heights or colours of its own.
export const COVER_SIZE = 256;
/** The textures' own grid of grass patches (render/grassPatch.ts PATCH), each with the span of heights its grass stands at. */
const SQUARE = 4;
const SQUARES = COVER_SIZE / SQUARE;

/** Cut grass lies for so long, s, and takes so long to come up to where it was: a fight leaves its mark, and the meadow gets over it. */
const RESTS_S = 50, GROWS_S = 30;

const PAINTED = ['shape', 'tip', 'root', 'mat', 'wild', 'bloom'] as const;

const texture = (data: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, format: THREE.PixelFormat, type: THREE.TextureDataType, { filter = THREE.LinearFilter, srgb = false }: { filter?: THREE.MagnificationTextureFilter; srgb?: boolean } = {}) => {
  const t = new THREE.DataTexture(data, COVER_SIZE, COVER_SIZE, format, type);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = filter;
  t.generateMipmaps = false;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};

export function createCoverMap() {
  const n = COVER_SIZE * COVER_SIZE;
  const data = { height: new Float32Array(n), shape: new Uint8Array(n * 4), tip: new Uint8Array(n * 4), root: new Uint8Array(n * 4), mat: new Uint8Array(n * 4), wild: new Uint8Array(n * 4), bloom: new Uint8Array(n * 4) };
  const textures = {
    // A height needs its centimetres at 200 m up, so it is a full float, which a GPU need not filter: the shader blends it.
    height: texture(data.height, THREE.RedFormat, THREE.FloatType, { filter: THREE.NearestFilter }),
    shape: texture(data.shape, THREE.RGBAFormat, THREE.UnsignedByteType),
    tip: texture(data.tip, THREE.RGBAFormat, THREE.UnsignedByteType, { srgb: true }),
    root: texture(data.root, THREE.RGBAFormat, THREE.UnsignedByteType, { srgb: true }),
    mat: texture(data.mat, THREE.RGBAFormat, THREE.UnsignedByteType),
    wild: texture(data.wild, THREE.RGBAFormat, THREE.UnsignedByteType),
    bloom: texture(data.bloom, THREE.RGBAFormat, THREE.UnsignedByteType, { srgb: true }),
  };
  /** Where grass has been cut: how tall it was, as its byte, and how long ago, s. */
  const cuts = new Map<number, { was: number; ago: number }>();
  let since = 0;
  const held = new Map<string, { cover: Cover; slot: number }>();
  const slots = new Map<number, string>();
  const low = new Float32Array(SQUARES * SQUARES).fill(Infinity), high = new Float32Array(SQUARES * SQUARES).fill(-Infinity);
  let seen = -1;
  const wrap = (v: number) => ((v % COVER_SIZE) + COVER_SIZE) % COVER_SIZE;

  const stands = new Uint8Array(CHUNK_SIZE);
  /** The height of grass that was cut, as its byte: where it `stands`, or as far as it has come up again. */
  const grown = ({ was, ago }: { was: number; ago: number }, at: number) => Math.min(was, Math.max(at, Math.round(was * Math.min(1, (ago - RESTS_S) / GROWS_S))));

  /** `again`: the same chunk, dug or built on: what was cut there stays cut. */
  function write(cx: number, cz: number, tile: CoverTile, again: boolean) {
    const x0 = wrap(cx * CHUNK_SIZE), z0 = wrap(cz * CHUNK_SIZE);
    for (let z = 0; z < CHUNK_SIZE; z++) {
      const at = (z0 + z) * COVER_SIZE + x0, from = z * CHUNK_SIZE;
      data.height.set(tile.height.subarray(from, from + CHUNK_SIZE), at);
      if (cuts.size) for (let x = 0; x < CHUNK_SIZE; x++) stands[x] = data.shape[(at + x) * 4 + 2];
      for (const k of PAINTED) data[k].set(tile[k].subarray(from * 4, (from + CHUNK_SIZE) * 4), at * 4);
      if (cuts.size) for (let o = at; o < at + CHUNK_SIZE; o++) {
        const cut = cuts.get(o);
        if (!cut) continue;
        cut.was = data.shape[o * 4 + 2];
        if (again) data.shape[o * 4 + 2] = grown(cut, stands[o - at]); else cuts.delete(o);
      }
    }
    span(x0, z0, tile);
  }
  function span(x0: number, z0: number, tile: CoverTile | null) {
    for (let qz = 0; qz < CHUNK_SIZE; qz += SQUARE) {
      for (let qx = 0; qx < CHUNK_SIZE; qx += SQUARE) {
        let lo = Infinity, hi = -Infinity;
        for (let z = qz; tile && z < qz + SQUARE; z++) {
          for (let x = qx; x < qx + SQUARE; x++) {
            const i = z * CHUNK_SIZE + x;
            if (tile.shape[i * 4 + 3] === 0) continue;
            lo = Math.min(lo, tile.height[i]);
            hi = Math.max(hi, tile.height[i]);
          }
        }
        const s = ((z0 + qz) / SQUARE) * SQUARES + (x0 + qx) / SQUARE;
        low[s] = lo;
        high[s] = hi;
      }
    }
  }
  /** A chunk that left keeps its colours, so its neighbour's edge still blends into them, and loses its grass. */
  function clear(cx: number, cz: number) {
    const x0 = wrap(cx * CHUNK_SIZE), z0 = wrap(cz * CHUNK_SIZE);
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) data.shape[((z0 + z) * COVER_SIZE + x0 + x) * 4 + 3] = 0;
    }
    span(x0, z0, null);
  }

  return {
    textures,
    /** The chunks written, `cx_cz` to their tile. */
    held,
    /** The patch at world (x, z), a multiple of 4 each: its place in `low` and `high`, whose low is Infinity where no grass grows. */
    square: (x: number, z: number) => (wrap(z) / SQUARE) * SQUARES + wrap(x) / SQUARE,
    low,
    high,
    /** Bring the textures up to the loaded cover; true when anything changed. */
    sync(loaded: Pick<typeof loadedCover, 'chunks' | 'version'>) {
      if (loaded.version === seen) return false;
      seen = loaded.version;
      let changed = false;
      for (const [key, { slot }] of held) {
        if (loaded.chunks.has(key)) continue;
        const [cx, cz] = key.split('_').map(Number);
        // Its texels may already be another chunk's, a world's width away.
        if (slots.get(slot) === key) clear(cx, cz);
        held.delete(key);
        changed = true;
      }
      for (const [key, cover] of loaded.chunks) {
        if (held.get(key)?.cover === cover) continue;
        const [cx, cz] = key.split('_').map(Number);
        const slot = wrap(cx * CHUNK_SIZE) * COVER_SIZE + wrap(cz * CHUNK_SIZE);
        slots.set(slot, key);
        write(cx, cz, cover.tile, held.has(key));
        held.set(key, { cover, slot });
        changed = true;
      }
      if (changed) for (const t of Object.values(textures)) t.needsUpdate = true;
      return changed;
    },
    /** How tall the grass stands at world (x, z), metres; 0 where there is none. */
    tall(x: number, z: number) {
      const o = (wrap(Math.floor(z)) * COVER_SIZE + wrap(Math.floor(x))) * 4;
      return data.shape[o + 3] ? (data.shape[o + 2] / 255) * GRASS_MAX : 0;
    },
    /** How high the ground is there. */
    ground: (x: number, z: number) => data.height[wrap(Math.floor(z)) * COVER_SIZE + wrap(Math.floor(x))],
    /** The colour of its tips there, into `out`. */
    tipAt(x: number, z: number, out: THREE.Color) {
      const o = (wrap(Math.floor(z)) * COVER_SIZE + wrap(Math.floor(x))) * 4;
      return out.setRGB(data.tip[o] / 255, data.tip[o + 1] / 255, data.tip[o + 2] / 255, THREE.SRGBColorSpace);
    },
    /** What stands within `r` metres of (x, z) is cut down to `to` metres. True when any was taller. */
    mow(x: number, z: number, r: number, to: number) {
      const cap = Math.round((to / GRASS_MAX) * 255);
      let cut = false;
      for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) {
        const o = (wrap(j) * COVER_SIZE + wrap(i)) * 4;
        if (Math.hypot(i + 0.5 - x, j + 0.5 - z) > r || !data.shape[o + 3] || data.shape[o + 2] <= cap + 3) continue;
        cuts.set(o / 4, { was: cuts.get(o / 4)?.was ?? data.shape[o + 2], ago: 0 });
        data.shape[o + 2] = cap; cut = true;
      }
      if (cut) textures.shape.needsUpdate = true;
      return cut;
    },
    /** Cut grass comes up again: call it as time goes by, `dt` in seconds. */
    grow(dt: number) {
      if (!cuts.size || (since += dt) < 1.5) return;
      let up = false;
      for (const [o, cut] of cuts) {
        cut.ago += since;
        const at = o * 4 + 2, to = grown(cut, data.shape[at]);
        if (to !== data.shape[at]) { data.shape[at] = to; up = true; }
        if (to >= cut.was) cuts.delete(o);
      }
      since = 0;
      if (up) textures.shape.needsUpdate = true;
    },
    dispose() { for (const t of Object.values(textures)) t.dispose(); },
  };
}

export type CoverMap = ReturnType<typeof createCoverMap>;
/** THE map: the grass, everything that stands on the land, and any shader that wants the land's painted colours. */
export const coverMap = createCoverMap();
