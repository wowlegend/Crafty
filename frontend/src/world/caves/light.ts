// light.ts: how light it is under the ground. Pure, worked out by the terrain worker with a chunk's mesh and kept in its vertices, so
// a cave costs the picture no light and no shadow of its own.
//
// Two lights reach a wall down there. THE SKY's comes in where a way opens to it: whole down a shaft, and a step less with every
// metre walked from one, round bends too, till REACH metres in there is none. And THE GLOW of what shines of itself: ore in its vein,
// a lantern, the fire in a buried hall.
//
// Above the natural ground nothing of this is asked: there the sun, the sky and the shadows light the land, under a roof as well.
import { CHUNK_AREA, CHUNK_HEIGHT, CHUNK_SIZE, columnIndex } from '../chunkLayout.ts';
import { APRON, SPAN } from '../smoothMesher.ts';
import type { Triple } from '../../types/place.ts';

/** How far from an opening the sky's light carries, metres walked: as far as the neighbours a chunk's light is worked out from hold. */
export const REACH = CHUNK_SIZE - APRON;
const WATER = 9, WORDS = CHUNK_HEIGHT / 32, SIDE = CHUNK_SIZE * 3;
/** The chunk's own columns and apron begin this far into the nine chunks. */
const FROM = CHUNK_SIZE - APRON;

/** A thing that shines: where, its colour (linear, 1 its full strength on a wall beside it), and how far. */
export interface Glow { x: number; y: number; z: number; colour: Triple; r: number }

const air = new Uint32Array(SIDE * SIDE * WORDS), lit = new Uint32Array(SIDE * SIDE * WORDS), next = new Uint32Array(SIDE * SIDE * WORDS);
const levels = new Uint8Array(SPAN * SPAN * CHUNK_HEIGHT);

const fillDown = (v: number, open: number) => {
  v |= open & (v >>> 1); open &= open >>> 1;
  v |= open & (v >>> 2); open &= open >>> 2;
  v |= open & (v >>> 4); open &= open >>> 4;
  v |= open & (v >>> 8); open &= open >>> 8;
  return v | (open & (v >>> 16));
};

/** Four cells of water, and what finds a byte of nothing among four. */
const WATERS = WATER * 0x01010101, ONES = 0x01010101, TOPS = 0x80808080 | 0;
/** Where each column of the first of the nine chunks begins in their words. */
const COLUMN = Int32Array.from({ length: CHUNK_AREA }, (_, c) => (Math.floor(c / CHUNK_SIZE) * SIDE + (c % CHUNK_SIZE)) * WORDS);
/** Which cells of a column's word `w` are over its natural top cell `t`. */
const skyOf = (w: number, t: number) => { const lo = w << 5; return lo > t ? -1 : t - lo < 31 ? -1 << (t - lo + 1) : 0; };
/** The natural top cell of a column, in cells from the corner of the nine chunks. */
const topOf = (topAt: (slot: number) => ArrayLike<number>, x: number, z: number) => topAt(Math.floor(z / CHUNK_SIZE) * 3 + Math.floor(x / CHUNK_SIZE))[columnIndex(x % CHUNK_SIZE, z % CHUNK_SIZE)];

/** A chunk's light from the sky under the ground, of 0 to REACH + 1 a cell of it and its apron; `null` levels where none comes under the ground at all. */
export interface SkyLight { levels: Uint8Array | null; /** What it is along each border (smoothChunk.ts slotOf), to tell when it changes. */ sides: number[] }

/**
 * `blocksAt` and `topAt` are the nine chunks' blocks and natural top cells, and `openAt(x, z)` whether the sky's light is let in to all there is
 * under a column, in cells from the chunk's corner (a mission's halls light themselves).
 */
export function skyLight(blocksAt: (slot: number) => Uint8Array | null, topAt: (slot: number) => ArrayLike<number>, openAt: ((x: number, z: number) => boolean) | null): SkyLight {
  let highest = 0;
  for (let slot = 0; slot < 9; slot++) { const top = topAt(slot); for (let c = 0; c < CHUNK_AREA; c++) if (top[c] > highest) highest = top[c]; }
  const words = Math.min(WORDS, ((highest + 1) >> 5) + 1); // with the cell over the highest top in it, which is sky
  let under = 0; // whether any light at all falls straight in under the ground
  // The columns with any air under the ground: only there is there anything to light.
  let ax = SIDE, bx = -1, az = SIDE, bz = -1;
  for (let slot = 0; slot < 9; slot++) {
    const blocks = blocksAt(slot), top = topAt(slot), sx = (slot % 3) * CHUNK_SIZE, sz = Math.floor(slot / 3) * CHUNK_SIZE, from = (sz * SIDE + sx) * WORDS;
    let most = 0;
    for (let c = 0; c < CHUNK_AREA; c++) {
      const at = from + COLUMN[c], t = top[c];
      if (t > most) most = t;
      for (let w = 0; w < words; w++) air[at + w] = skyOf(w, t);
    }
    if (blocks) {
      // By layers, as the blocks lie in memory, and four cells at a time: nearly all of them are rock.
      const fours = new Int32Array(blocks.buffer, blocks.byteOffset, blocks.length >> 2);
      for (let y = 0, i = 0; y <= most; y++) {
        const w = from + (y >> 5), bit = 1 << (y & 31);
        for (let c = 0; c < CHUNK_AREA; c += 4, i += 4) {
          const v = fours[i >> 2], wet = v ^ WATERS;
          if ((((v - ONES | 0) & ~v) | ((wet - ONES | 0) & ~wet)) & TOPS) for (let k = 0; k < 4; k++) if (y <= top[c + k] && (blocks[i + k] === 0 || blocks[i + k] === WATER)) air[w + COLUMN[c + k]] |= bit;
        }
      }
    }
    for (let c = 0; c < CHUNK_AREA; c++) {
      const x = sx + (c % CHUNK_SIZE), z = sz + Math.floor(c / CHUNK_SIZE), at = from + COLUMN[c], t = top[c];
      const open = openAt?.(x - CHUNK_SIZE, z - CHUNK_SIZE);
      let fall = 0, hollow = 0;
      for (let w = words - 1; w >= 0; w--) {
        const sky = skyOf(w, t), a = air[at + w], s = open ? a : fillDown(sky | (fall & a), a);
        lit[at + w] = s;
        fall = (s & 1) << 31;
        under |= s & ~sky;
        hollow |= a & ~sky;
      }
      if (hollow !== 0) { ax = Math.min(ax, x); bx = Math.max(bx, x); az = Math.min(az, z); bz = Math.max(bz, z); }
    }
  }
  const sides = new Array<number>(9).fill(0);
  if (bx < 0) return { levels: null, sides };
  /** Writes `level` where `bits` are set under the ground, in the chunk's own columns and its apron, of those from (x0, z0) to (x1, z1). */
  const mark = (bits: Uint32Array, level: number, x0: number, x1: number, z0: number, z1: number) => {
    for (let z = Math.max(0, z0 - FROM); z <= Math.min(SPAN - 1, z1 - FROM); z++) for (let x = Math.max(0, x0 - FROM); x <= Math.min(SPAN - 1, x1 - FROM); x++) {
      const at = ((FROM + z) * SIDE + FROM + x) * WORDS, t = topOf(topAt, FROM + x, FROM + z);
      for (let w = 0; w < words; w++) {
        let b = bits[at + w] & ~skyOf(w, t);
        while (b !== 0) {
          const low = 31 - Math.clz32(b & -b), y = (w << 5) + low;
          b &= b - 1;
          levels[(y * SPAN + z) * SPAN + x] = level;
        }
      }
    }
  };
  const row = SIDE * WORDS;
  let begun = false;
  const begin = () => { begun = true; levels.fill(0, 0, SPAN * SPAN * (highest + 1)); mark(lit, REACH + 1, ax, bx, az, bz); };
  if (under) begin();
  // A step at a time, and after the first only beside what the last one lit.
  for (let step = REACH, x0 = ax, x1 = bx, z0 = az, z1 = bz; step > 0; step--) {
    let nx0 = SIDE, nx1 = -1, nz0 = SIDE, nz1 = -1;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const at = (z * SIDE + x) * WORDS;
      let more = 0;
      for (let w = 0; w < words; w++) {
        const i = at + w, free = air[i] & ~lit[i];
        if (free === 0) { next[i] = 0; continue; }
        let n = (lit[i] << 1) | (lit[i] >>> 1);
        if (w > 0) n |= lit[i - 1] >>> 31;
        if (w < words - 1) n |= lit[i + 1] << 31;
        if (x > 0) n |= lit[i - WORDS];
        if (x < SIDE - 1) n |= lit[i + WORDS];
        if (z > 0) n |= lit[i - row];
        if (z < SIDE - 1) n |= lit[i + row];
        more |= next[i] = n & free;
      }
      if (more !== 0) { nx0 = Math.min(nx0, x); nx1 = Math.max(nx1, x); nz0 = Math.min(nz0, z); nz1 = Math.max(nz1, z); }
    }
    if (nx1 < 0) break;
    if (!begun) begin();
    mark(next, step, nx0, nx1, nz0, nz1);
    for (let z = nz0; z <= nz1; z++) for (let x = nx0; x <= nx1; x++) { const at = (z * SIDE + x) * WORDS; for (let w = 0; w < words; w++) lit[at + w] |= next[at + w]; }
    x0 = Math.max(ax, nx0 - 1); x1 = Math.min(bx, nx1 + 1); z0 = Math.max(az, nz0 - 1); z1 = Math.min(bz, nz1 + 1);
  }
  if (!begun) return { levels: null, sides };
  // What stands along each border under the ground, for the neighbours who read it too: the open sky over it is no news to them.
  for (let z = 0; z < SPAN; z++) for (let x = 0; x < SPAN; x++) {
    const dz = z < APRON * 2 ? -1 : z >= SPAN - APRON * 2 ? 1 : 0, dx = x < APRON * 2 ? -1 : x >= SPAN - APRON * 2 ? 1 : 0;
    if (dx === 0 && dz === 0) continue;
    const top = topOf(topAt, FROM + x, FROM + z);
    for (let y = 0; y <= top; y++) {
      const l = levels[(y * SPAN + z) * SPAN + x];
      if (l === 0) continue;
      const h = Math.imul((y * SPAN + z) * SPAN + x, 0x01000193) + l;
      for (const slot of [dx && dz ? (dz + 1) * 3 + dx + 1 : -1, dx ? 3 + dx + 1 : -1, dz ? (dz + 1) * 3 + 1 : -1]) if (slot >= 0) sides[slot] = Math.imul(sides[slot] ^ h, 0x85ebca6b) ^ (sides[slot] >>> 15);
    }
  }
  return { levels, sides };
}

/** How bright a place is by its level: the light thins out as the way opens. */
export const BRIGHT = Float32Array.from({ length: REACH + 2 }, (_, l) => (l / (REACH + 1)) ** 1.7);

type Open = (x: number, y: number, z: number) => boolean;
/** Each column's natural top cell, the chunk's and its apron's, while one mesh is lit. */
const tops = new Int16Array(SPAN * SPAN);
/**
 * The sky's light at a point of the chunk, 0 to 1: between the open cells round it, of which one over its column's natural ground stands in
 * the sky's own. -1 where no cell round it is open.
 */
function brightAt(light: Uint8Array | null, open: Open, px: number, py: number, pz: number) {
  const x = Math.floor(px - 0.5), y = Math.floor(py - 0.5), z = Math.floor(pz - 0.5);
  if (y < -1 || x < -APRON || z < -APRON || x >= CHUNK_SIZE + APRON - 1 || z >= CHUNK_SIZE + APRON - 1) return -1;
  const c = (z + APRON) * SPAN + x + APRON;
  if (!light) {
    if (y + 1 > tops[c] || y + 1 > tops[c + 1] || y + 1 > tops[c + SPAN] || y + 1 > tops[c + SPAN + 1]) return 1;
    for (let k = 0; k < 8; k++) if (y + ((k >> 1) & 1) >= 0 && open(x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2))) return 0;
    return -1;
  }
  const fx = px - 0.5 - x, fy = py - 0.5 - y, fz = pz - 0.5 - z;
  let sum = 0, weight = 0;
  for (let k = 0; k < 8; k++) {
    const dx = k & 1, cy = y + ((k >> 1) & 1), dz = k >> 2, at = c + dz * SPAN + dx, sky = cy > tops[at];
    if (cy < 0 || (!sky && !open(x + dx, cy, z + dz))) continue;
    const w = (dx ? fx : 1 - fx) * (k & 2 ? fy : 1 - fy) * (dz ? fz : 1 - fz) + 0.02;
    sum += w * (sky ? 1 : BRIGHT[light[cy * SPAN * SPAN + at]]);
    weight += w;
  }
  return weight > 0 ? sum / weight : -1;
}

// A VERTEX CARRIES BOTH LIGHTS in the two numbers it had already. The shade in its corner, ao (0 to 3), + 4 * dark (0 to 63) + 256 * strength (0 to 255, a
// glow's root); and the biome (0 to 31) + 32 * the glow's share of red + 4096 * its share of green (0 to 127 each; the rest is blue). Lit land's
// numbers are the ao and the biome they always were.
export const DARK_STEPS = 63, GLOW_STEPS = 255, HUE_STEPS = 127, BIOMES_ROOM = 32;
/** How deep in the ground a wall's foot may stand and still be lit as the wall is, metres. */
const FOOT = 6;
/** What `strength` is of, at its most. */
export const GLOW_MOST = 1.5;
export function packLight(ao: number, bright: number, glow: number) {
  return ao + 4 * Math.round((1 - bright) * DARK_STEPS) + 256 * Math.round(Math.sqrt(Math.min(1, glow / GLOW_MOST)) * GLOW_STEPS);
}
export const packHue = (biome: number, red: number, green: number) => biome + BIOMES_ROOM * (Math.round(red * HUE_STEPS) + (HUE_STEPS + 1) * Math.round(green * HUE_STEPS));

/** The light at a point of the chunk for whoever's eye is there, 0 to 1, as `lightMesh` has it for a wall. */
export function lightHere(sky: SkyLight, topAt: (x: number, z: number) => number, openAt: Open, x: number, y: number, z: number) {
  readTops(topAt);
  return Math.max(0, brightAt(sky.levels, openAt, x, y, z));
}
/** Fills `tops`; answers the lowest of them. */
function readTops(topAt: (x: number, z: number) => number) {
  let least = Infinity;
  for (let z = 0; z < SPAN; z++) for (let x = 0; x < SPAN; x++) least = Math.min(least, tops[z * SPAN + x] = topAt(x - APRON, z - APRON));
  return least;
}

/** The same where a wall's corner is, looked at from a little off it at (x, y, z), along its normal. */
function brightBy(light: Uint8Array | null, open: Open, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
  let bright = brightAt(light, open, x, y, z);
  // The smooth ground dips under its own cells: the air is a little further off. And a wall's foot stands in the ground, whose light is shared
  // with all of the wall over it: it takes that of the first air above.
  if (bright < 0) bright = brightAt(light, open, x + nx * 0.8, y + ny * 0.8, z + nz * 0.8);
  for (let up = 1; bright < 0 && up <= FOOT; up++) bright = brightAt(light, open, x, y + up, z);
  return Math.max(0, bright);
}

interface Lit { positions: Float32Array; normals: Float32Array; ao: Float32Array; colors: Float32Array }
/**
 * Lights a chunk's mesh. `topAt` is a column's natural top cell and `openAt` whether a cell is air, both in cells from the chunk's corner, apron included;
 * the glows' places are the chunk's own metres.
 */
export function lightMesh({ positions, normals, ao, colors }: Lit, sky: SkyLight, glows: readonly Glow[], topAt: (x: number, z: number) => number, openAt: Open) {
  // Under this there is no telling of a sky that comes nowhere under the ground.
  const least = readTops(topAt);
  const deep = sky.levels ? -Infinity : least - FOOT - 2;
  for (let v = 0; v < ao.length; v++) {
    if (positions[v * 3 + 1] < deep && glows.length === 0) { ao[v] = packLight(ao[v], 0, 0); continue; }
    const p = v * 3, nx = normals[p], ny = normals[p + 1], nz = normals[p + 2];
    // A little off the wall, in the air it faces.
    const x = positions[p] + nx * 0.6, y = positions[p + 1] + ny * 0.6, z = positions[p + 2] + nz * 0.6;
    if (y > tops[Math.min(SPAN - 1, Math.max(0, Math.floor(z) + APRON)) * SPAN + Math.min(SPAN - 1, Math.max(0, Math.floor(x) + APRON))] + 1) continue;
    const bright = y < deep ? 0 : brightBy(sky.levels, openAt, x, y, z, nx, ny, nz);
    let r = 0, g = 0, b = 0;
    for (const glow of glows) {
      const dx = glow.x - positions[p], dy = glow.y - positions[p + 1], dz = glow.z - positions[p + 2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > glow.r * glow.r) continue;
      const d = Math.sqrt(d2) || 1, edge = 1 - d2 / (glow.r * glow.r), toward = (dx * nx + dy * ny + dz * nz) / d;
      // The wall a vein is in is lit by it too, though it does not face it.
      const k = (edge * edge * Math.max(0, 0.42 + 0.58 * toward)) / (1 + d2 * 0.3);
      r += glow.colour[0] * k; g += glow.colour[1] * k; b += glow.colour[2] * k;
    }
    const all = r + g + b;
    ao[v] = packLight(ao[v], bright, all);
    if (all > 0.002) colors[p + 1] = packHue(colors[p + 1], r / all, g / all);
  }
}
