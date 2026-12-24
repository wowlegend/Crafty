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

/** A chunk's light from the sky, of 0 to REACH + 1 a cell of it and its apron; `null` levels where none comes under the ground at all. */
export interface SkyLight { levels: Uint8Array | null; /** What it is along each border (smoothChunk.ts slotOf), to tell when it changes. */ sides: number[] }

/**
 * `blocksAt` and `topAt` are the nine chunks' blocks and natural top cells, and `openAt(x, z)` whether the sky's light is let in to all there is
 * under a column, in cells from the chunk's corner (a mission's halls light themselves).
 */
export function skyLight(blocksAt: (slot: number) => Uint8Array | null, topAt: (slot: number) => ArrayLike<number>, openAt: ((x: number, z: number) => boolean) | null): SkyLight {
  let highest = 0;
  for (let slot = 0; slot < 9; slot++) { const top = topAt(slot); for (let c = 0; c < CHUNK_AREA; c++) if (top[c] > highest) highest = top[c]; }
  const words = Math.min(WORDS, ((highest + 1) >> 5) + 1); // with the cell over the highest top in it, which is sky
  let under = 0; // whether any light at all comes under the ground
  for (let slot = 0; slot < 9; slot++) {
    const blocks = blocksAt(slot), top = topAt(slot), sx = (slot % 3) * CHUNK_SIZE, sz = Math.floor(slot / 3) * CHUNK_SIZE;
    for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
      const c = columnIndex(x, z), at = ((sz + z) * SIDE + sx + x) * WORDS, t = top[c];
      const open = openAt?.(sx + x - CHUNK_SIZE, sz + z - CHUNK_SIZE);
      let fall = 0;
      for (let w = words - 1; w >= 0; w--) {
        const lo = w << 5;
        const sky = lo > t ? -1 : t - lo < 31 ? -1 << (t - lo + 1) : 0;
        let a = sky;
        if (blocks) for (let y = lo, i = lo * CHUNK_AREA + c, end = Math.min(t, lo + 31); y <= end; y++, i += CHUNK_AREA) if (blocks[i] === 0 || blocks[i] === WATER) a |= 1 << (y - lo);
        air[at + w] = a;
        const s = open ? a : fillDown(sky | (fall & a), a);
        lit[at + w] = s;
        fall = (s & 1) << 31;
        under |= s & ~sky;
      }
    }
  }
  const sides = new Array<number>(9).fill(0);
  if (!under) return { levels: null, sides };
  levels.fill(0, 0, SPAN * SPAN * (highest + 1));
  /** Writes `level` where `bits` are set, in the chunk's own columns and its apron. */
  const mark = (bits: Uint32Array, level: number) => {
    for (let z = 0; z < SPAN; z++) for (let x = 0; x < SPAN; x++) {
      const at = ((FROM + z) * SIDE + FROM + x) * WORDS;
      for (let w = 0; w < words; w++) {
        let b = bits[at + w];
        while (b !== 0) {
          const low = 31 - Math.clz32(b & -b), y = (w << 5) + low;
          b &= b - 1;
          if (y <= highest) levels[(y * SPAN + z) * SPAN + x] = level;
        }
      }
    }
  };
  mark(lit, REACH + 1);
  const row = SIDE * WORDS;
  for (let step = REACH; step > 0; step--) {
    let more = 0;
    for (let z = 0; z < SIDE; z++) for (let x = 0; x < SIDE; x++) {
      const at = (z * SIDE + x) * WORDS;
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
    }
    if (!more) break;
    mark(next, step);
    for (let c = 0; c < SIDE * SIDE; c++) for (let w = 0; w < words; w++) lit[c * WORDS + w] |= next[c * WORDS + w];
  }
  // What stands along each border under the ground, for the neighbours who read it too: the open sky over it is no news to them.
  for (let z = 0; z < SPAN; z++) for (let x = 0; x < SPAN; x++) {
    const dz = z < APRON * 2 ? -1 : z >= SPAN - APRON * 2 ? 1 : 0, dx = x < APRON * 2 ? -1 : x >= SPAN - APRON * 2 ? 1 : 0;
    if (dx === 0 && dz === 0) continue;
    const wx = FROM + x, wz = FROM + z, top = topAt(Math.floor(wz / CHUNK_SIZE) * 3 + Math.floor(wx / CHUNK_SIZE))[columnIndex(wx % CHUNK_SIZE, wz % CHUNK_SIZE)];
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

/**
 * The sky's light at a point of the chunk, 0 to 1: between the open cells round it, of which one over its column's natural ground stands in
 * the sky's own. -1 where no cell round it is open.
 */
function brightAt(light: Uint8Array | null, topAt: (x: number, z: number) => number, open: (x: number, y: number, z: number) => boolean, px: number, py: number, pz: number) {
  const x = Math.floor(px - 0.5), y = Math.floor(py - 0.5), z = Math.floor(pz - 0.5), fx = px - 0.5 - x, fy = py - 0.5 - y, fz = pz - 0.5 - z;
  let sum = 0, weight = 0;
  for (let k = 0; k < 8; k++) {
    const cx = x + (k & 1), cy = y + ((k >> 1) & 1), cz = z + (k >> 2);
    if (cy < 0 || cx < -APRON || cz < -APRON || cx >= CHUNK_SIZE + APRON || cz >= CHUNK_SIZE + APRON) continue;
    const sky = cy > topAt(cx, cz);
    if (!sky && !open(cx, cy, cz)) continue;
    const w = (k & 1 ? fx : 1 - fx) * (k & 2 ? fy : 1 - fy) * (k & 4 ? fz : 1 - fz) + 0.02;
    sum += w * (sky ? 1 : light ? BRIGHT[light[(cy * SPAN + cz + APRON) * SPAN + cx + APRON]] : 0);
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

interface Lit { positions: Float32Array; normals: Float32Array; ao: Float32Array; colors: Float32Array }
/**
 * Lights a chunk's mesh. `topAt` is a column's natural top cell and `openAt` whether a cell is air, both in cells from the chunk's corner, apron included;
 * the glows' places are the chunk's own metres.
 */
export function lightMesh({ positions, normals, ao, colors }: Lit, sky: SkyLight, glows: readonly Glow[], topAt: (x: number, z: number) => number, openAt: (x: number, y: number, z: number) => boolean) {
  for (let v = 0; v < ao.length; v++) {
    const p = v * 3, nx = normals[p], ny = normals[p + 1], nz = normals[p + 2];
    // A little off the wall, in the air it faces.
    const x = positions[p] + nx * 0.6, y = positions[p + 1] + ny * 0.6, z = positions[p + 2] + nz * 0.6;
    const top = topAt(Math.min(CHUNK_SIZE + APRON - 1, Math.max(-APRON, Math.floor(x))), Math.min(CHUNK_SIZE + APRON - 1, Math.max(-APRON, Math.floor(z))));
    if (y > top + 1) continue;
    let bright = brightAt(sky.levels, topAt, openAt, x, y, z);
    // The smooth ground dips under its own cells: the air is a little further off. And a wall's foot stands in the ground, whose light is shared
    // with all of the wall over it: it takes that of the first air above.
    if (bright < 0) bright = brightAt(sky.levels, topAt, openAt, x + nx * 0.8, y + ny * 0.8, z + nz * 0.8);
    for (let up = 1; bright < 0 && up <= FOOT; up++) bright = brightAt(sky.levels, topAt, openAt, x, y + up, z);
    if (bright < 0) bright = 0;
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
