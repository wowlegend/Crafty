// carve.ts: mountains as rain has left them: spurs that run down from their crests, gullies between them that run into one another, and in
// dry country the beds of the rock standing out in steps. A column's height is worked out from its own place alone, as the rest of the
// land's is (heightAt.ts), so no drop of water is ever followed: the gullies are waves that run down whatever slope they are laid on, each
// size of them down the slope that the ones before have made (after Rune Skovbo Johansen's erosion filter).
//
// It is the land of a world whose seed says so (worldSeed.ts). A world from before keeps the ground its houses stand on.
import { REGION_FREQ, smooth01 } from './wilds.ts';
import type { Noise } from './worldNoise.ts';

/** How high the ranges stand over the plain at their crests, metres, before they are cut, and how the land swells between them. */
const CREST_M = 140, BROAD_M = 22, SWELL_M = 18;
/** The widest gullies: how far apart, metres, how deep as a share of that, and how many sizes of them there are, each half the last. */
const APART_M = 135, DEEP = 0.2, FINER = 0.46, SIZES = 4;
/** A wave to a cell, about; and how much each size of them turns the slope the next runs down. */
const PACKED = 0.7, TURNS = 0.25;
const TAU = Math.PI * 2;

const dice = (i: number, j: number, salt: number) => {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
};

/** The waves at a place, in cells, that run down (dx, dz), a unit vector: `up` 1 on a spur and -1 in a gully, and `side` which side of it this is. */
const wave = { up: 0, side: 0 };
function waves(x: number, z: number, dx: number, dz: number, salt: number) {
  const i0 = Math.floor(x), j0 = Math.floor(z), fx = x - i0, fz = z - j0, ax = -dz * PACKED * TAU, az = dx * PACKED * TAU;
  let c = 0, s = 0, all = 0;
  for (let i = -1; i <= 2; i++) for (let j = -1; j <= 2; j++) {
    const h = dice(i0 + i, j0 + j, salt), vx = fx - i - ((h & 0xffff) / 65536 - 0.5) * 0.9, vz = fz - j - ((h >>> 16) / 65536 - 0.5) * 0.9, d = 1 - (vx * vx + vz * vz) / 2.25;
    if (d <= 0) continue;
    const k = d * d * d, a = vx * ax + vz * az;
    c += Math.cos(a) * k; s += Math.sin(a) * k; all += k;
  }
  c /= all; s /= all;
  const l = Math.max(0.5, Math.hypot(c, s));
  wave.up = c / l; wave.side = s / l;
}

const steep = (v: number) => { const u = 1 - Math.min(1, v); return 1 - u * u; };

/** What water has taken from a slope (gx, gz) and left on it, metres. `on` how it stands where it lies too level to be cut, on the valley's floor or on the crest. */
function gullies(x: number, z: number, gx: number, gz: number, on: number) {
  let deep = DEEP * APART_M, often = 1 / (APART_M * PACKED), sum = 0, mask = smooth01(0.05, 0.8, Math.hypot(gx, gz)), here = on;
  for (let k = 0; k < SIZES; k++) {
    if (mask < 0.004) { sum += here * deep; deep *= FINER; often *= 2; mask = 0; continue; } // a crest or a bed all the way down
    const l = Math.max(1e-9, Math.hypot(gx, gz)), dx = gx / l, dz = gz / l;
    waves(x * often, z * often, dx, dz, 101 + k * 977);
    const turn = -Math.sign(wave.side) * PACKED * TAU * often * deep * TURNS;
    gx += -dz * turn; gz += dx * turn;
    here += (wave.up * 0.5 - here) * mask;
    sum += here * deep;
    // The next size cuts the sides of these, and leaves their crests and their beds alone.
    mask = (1 - (1 - mask) ** 1.5) * steep(Math.abs(wave.side) * 1.56);
    deep *= FINER; often *= 2;
  }
  return sum;
}

/** How round a crest is before it is cut: none, and it is a blade. */
const SHARP = 0.045;
/** The mass of the ranges at a place, uncut: long crests that wander, two sizes of them. */
function mass(noise2D: Noise, x0: number, z0: number) {
  const massif = smooth01(0, 0.5, noise2D(x0 * 0.00045 + 7919, z0 * 0.00045 - 3571));
  if (massif === 0) return 0;
  const x = x0 + noise2D(x0 * 0.0021 + 511, z0 * 0.0021 - 97) * 90 + noise2D(x0 * 0.0067 - 77, z0 * 0.0067 + 41) * 20;
  const z = z0 + noise2D(x0 * 0.0021 - 1303, z0 * 0.0021 + 709) * 90 + noise2D(x0 * 0.0067 + 307, z0 * 0.0067 - 911) * 20;
  const crest = (freq: number, salt: number) => { const q = noise2D(x * freq + 1201 * salt, z * freq - 977 * salt), r = 1 - Math.sqrt(q * q + SHARP); return r * r; };
  const first = crest(0.0017, 1), both = (first + 0.45 * crest(0.0039, 2) * Math.min(1, first * 1.6)) / 1.45;
  return massif * (both ** 1.4 * CREST_M + massif * BROAD_M);
}

/** What the wild lands add to a column. */
export function carvedRelief(noise2D: Noise, x: number, z: number) {
  const m = mass(noise2D, x, z), swell = (noise2D(x * 0.0036 + 2909, z * 0.0036 + 1663) * 0.5 + 0.5) * SWELL_M;
  if (m === 0) return swell;
  const e = 7, gx = (mass(noise2D, x + e, z) - mass(noise2D, x - e, z)) / (2 * e), gz = (mass(noise2D, x, z + e) - mass(noise2D, x, z - e)) / (2 * e);
  return m + swell + gullies(x, z, gx, gz, Math.min(0.12, Math.max(-0.5, m / 90 - 0.6))) * smooth01(0, 30, m);
}

/** How dry and hot a place far out is, 0 to 1: where the rock lies bare in its beds. */
const bare = (noise2D: Noise, x: number, z: number) => smooth01(0.6, 0.68, noise2D(x * REGION_FREQ - 6151, z * REGION_FREQ + 3389) * 0.5 + 0.5) * (1 - smooth01(0.38, 0.5, noise2D(x * REGION_FREQ + 4441, z * REGION_FREQ - 2719) * 0.5 + 0.5));

/** Metres from one hard bed of the rock to the next, and the height the lowest is counted from. */
const BED_M = 15, LOWEST = 36;
/** A height in dry country, `wild` 0 to 1 and `side` how surely it is a slope and no plain: each hard bed stands out in a wall, with what
 *  has come off it in a slope at its foot. */
export function bedded(noise2D: Noise, x: number, z: number, height: number, wild: number, side = 0) {
  if (wild < 0.2 || height < LOWEST) return height;
  const slope = Math.max(side, smooth01(58, 68, height));
  if (slope === 0) return height;
  const dry = bare(noise2D, x, z) * smooth01(0.2, 0.8, wild) * smooth01(LOWEST, LOWEST + 6, height) * slope;
  if (dry === 0) return height;
  // The beds lean a little, and no two are as thick.
  const lean = noise2D(x * 0.0011 + 71, z * 0.0011 - 53) * 9 + noise2D(x * 0.03 + 5, z * 0.03) * 1.1, q = (height - LOWEST + lean) / BED_M, bed = Math.floor(q), t = q - bed;
  const thick = 0.24 + (dice(bed, 3, 17) / 4294967296) * 0.2, step = t < 1 - thick ? (t / (1 - thick)) ** 1.35 * 0.34 : 0.34 + 0.66 * smooth01(1 - thick, 1, t);
  return height + ((bed + step) * BED_M + LOWEST - lean - height) * dry;
}
