// seaStacks.ts: rocks that stand straight up out of the sea, in companies of a dozen, with a wood on each one's head: what the sea has left of a land
// that was once as high. The bed rises about their feet, so each stands in a ring of clear shallows.
//
// They are the land of a world whose seed says so (worldSeed.ts STACKED), as carved mountains are, and stand only where no shore is near.
import { oceanBlend, OCEAN_CONTINENT_THRESHOLD, OCEAN_FULL_SPAN, SEA_LEVEL } from './oceanProfile.ts';
import type { Noise } from './worldNoise.ts';
import { smoothstep } from '../utils/maths.ts';

/** One place for a stack in every square this wide, metres; how far a company reaches; and how wide and how high they are at least and at most. */
const SQUARE = 78, COMPANY = 330, WIDE = [10, 24] as const, HIGH = [19, 62] as const;
/** The bed rises to this share of the shore's ramp at a stack's foot (oceanProfile.ts oceanGroundY), some two metres under the water, out to this many times its width. */
const FOOT = 0.56, APRON = 1.9;
/** On the shore's ramp from here out a stack changes the bed, 0 to 1. */
const DEEP = 0.5;
/** From a stack's edge to its head, metres. */
const WALL = 7;
/** How far from its square's middle a stack's rock and shallows can reach, squares. */
const NEAR = 1;

interface Stack { x: number; z: number; /** Half its width each way, metres, and the turn of the wider. */ a: number; b: number; c: number; s: number; high: number; own: number }

/** A number of a square's own, 0 to 1. What is added to `salt` is what sets the first world's bay out well, seen from its beach at (-88, 14). */
const dice = (i: number, j: number, salt: number) => {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(salt + 4900, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const deep = (noise2D: Noise, x: number, z: number) => oceanBlend(noise2D(x * 0.0011, z * 0.0011));

/** `keeps(x, z)`: whether something else has that water. */
function stackIn(noise2D: Noise, i: number, j: number, keeps: (x: number, z: number) => boolean): Stack | null {
  const x = (i + 0.28 + 0.44 * dice(i, j, 1)) * SQUARE, z = (j + 0.28 + 0.44 * dice(i, j, 2)) * SQUARE;
  // A company thins out to its edge, and its greatest stand in its middle.
  const much = smoothstep(-0.05, 0.4, noise2D(x / COMPANY + 155.6, z / COMPANY - 150.4));
  if (dice(i, j, 3) > much * 0.95 || deep(noise2D, x, z) < 0.62 || keeps(x, z)) return null;
  const great = dice(i, j, 4) ** 1.3 * (0.35 + 0.65 * much), a = WIDE[0] + (WIDE[1] - WIDE[0]) * great;
  for (let q = 0; q < 8; q++) if (deep(noise2D, x + Math.sin(q * 0.7854) * a * 1.4, z + Math.cos(q * 0.7854) * a * 1.4) < DEEP) return null; // the shore's own bed would cut it off flat
  const turn = dice(i, j, 5) * Math.PI;
  return { x, z, a, b: a * (0.62 + 0.3 * dice(i, j, 6)), c: Math.cos(turn), s: Math.sin(turn), high: HIGH[0] + (HIGH[1] - HIGH[0]) * Math.min(1, great * 0.75 + dice(i, j, 7) * 0.3), own: dice(i, j, 8) * 50 };
}

const known = new WeakMap<Noise, Map<number, Stack | null>>();
/** What a stack makes of a column of the sea: the ground if it is rock, and how far out on the shore's ramp the bed is counted if it is not. */
export const stackHere = { rock: false, ground: 0, continent: 0 };

/** A stack's rock counts as land by this much and no other column does: whether a column's continent says that it is one. */
const ROCK = OCEAN_CONTINENT_THRESHOLD + 0.01;
export const onStack = (continent: number) => continent === ROCK;

/** Some of the high ones have a hole worn right through them, over the water: how many, how wide at its widest each way and how high, metres, and how far up its foot is. */
const HOLED = 0.35, HOLE = { wide: 5.8, high: 19, sill: 5 } as const;
const hole = { from: 0, to: 0 };
/** Whether a stack may stand near (x, z): out where the water is deep. */
export const openWater = (noise2D: Noise, x: number, z: number) => deep(noise2D, x, z) > 0.4;

/** From which cell to which the column of a stack at (x, z) is worn out, or null: what is written there is only good until it is asked again. */
export function holeAt(noise2D: Noise, x: number, z: number): typeof hole | null {
  const mine = known.get(noise2D);
  if (!mine) return null;
  const i0 = Math.floor(x / SQUARE), j0 = Math.floor(z / SQUARE);
  for (let i = i0 - NEAR; i <= i0 + NEAR; i++) for (let j = j0 - NEAR; j <= j0 + NEAR; j++) {
    const k = mine.get(i * 65536 + j);
    if (!k || k.high < 30 || dice(i, j, 26) > HOLED) continue;
    const dx = x - k.x, dz = z - k.z;
    if (dx * dx + dz * dz > (k.a * 1.35) ** 2) continue;
    const along = dx * k.s - dz * k.c, over = (dx * k.c + dz * k.s - (dice(i, j, 10) - 0.5) * k.a * 0.5 + 1.1 * noise2D(along / 7 + k.own, k.own)) / HOLE.wide;
    if (over * over >= 1) continue;
    const sill = SEA_LEVEL + HOLE.sill + 5 * dice(i, j, 11), arch = Math.sqrt(1 - over * over);
    hole.from = Math.floor(sill + (1 - arch) * 2.5 + noise2D(x / 5, z / 5));
    hole.to = Math.floor(sill + HOLE.high * (0.75 + 0.5 * dice(i, j, 12)) * arch ** 0.8 + 1.4 * noise2D(x / 6 + 40, z / 6));
    if (hole.to > hole.from + 1) return hole;
  }
  return null;
}

/** Whether a stack changes the column at (x, z), whose own continent is given; what it makes of it is in `stackHere`. */
export function stackAt(noise2D: Noise, x: number, z: number, continent: number, keeps: (x: number, z: number) => boolean): boolean {
  const out = oceanBlend(continent);
  if (out < DEEP) return false;
  let mine = known.get(noise2D);
  if (!mine) known.set(noise2D, mine = new Map());
  const i0 = Math.floor(x / SQUARE), j0 = Math.floor(z / SQUARE);
  let top = -1, foot = 0;
  for (let i = i0 - NEAR; i <= i0 + NEAR; i++) for (let j = j0 - NEAR; j <= j0 + NEAR; j++) {
    const key = i * 65536 + j;
    let k = mine.get(key);
    if (k === undefined) mine.set(key, k = stackIn(noise2D, i, j, keeps));
    if (!k) continue;
    const dx = x - k.x, dz = z - k.z;
    if (dx * dx + dz * dz > (k.a * APRON * 1.35) ** 2) continue;
    // No stack is round: its sides are bays and buttresses.
    const wx = dx + 3.4 * noise2D(x / 13 + k.own, z / 13) + 1.2 * noise2D(x / 4.7, z / 4.7 + k.own), wz = dz + 3.4 * noise2D(x / 13, z / 13 - k.own) + 1.2 * noise2D(x / 4.7 - k.own, z / 4.7);
    const d = Math.hypot((wx * k.c + wz * k.s) / k.a, (wz * k.c - wx * k.s) / k.b);
    if (d < 1) {
      // From the water up, 0 to 1: a wall, a ledge, a wall, a ledge, a wall, and a head that rises to its middle. The ledges come and go round it, and climb.
      const up = (1 - d) * k.b / WALL + 0.07 * noise2D(x / 6.1 + k.own, z / 6.1), one = 0.34 + 0.16 * noise2D(x / 19 + k.own, z / 19 + 9), two = 0.7 + 0.13 * noise2D(x / 17 - 9, z / 17 + k.own);
      const wall = one * smoothstep(0, 0.2, up) + (two - one) * smoothstep(0.33, 0.5, up) + (1 - two) * smoothstep(0.62, 0.8, up);
      const head = 1 + 0.17 * smoothstep(0.8, 2.4, up) + 0.035 * noise2D(x / 9, z / 9);
      top = Math.max(top, SEA_LEVEL - 3 + (k.high + 3) * wall * head);
    } else foot = Math.max(foot, 1 - smoothstep(1, APRON, d));
  }
  if (top < 0 && foot <= 0) return false;
  const shoal = out + (Math.min(out, FOOT) - out) * (top >= 0 ? 1 : foot);
  stackHere.rock = top > SEA_LEVEL - 2.5;
  stackHere.ground = top;
  // Rock is land, and a land's own height is its ground.
  stackHere.continent = stackHere.rock ? ROCK : OCEAN_CONTINENT_THRESHOLD - shoal * OCEAN_FULL_SPAN;
  return true;
}
