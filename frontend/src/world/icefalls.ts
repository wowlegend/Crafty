// Frozen waterfalls. Where a cliff of the snow country is high enough water once came down it, and froze as it fell: pillars side by side from the lip to the foot,
// a fat bulge at every ledge with icicles hanging off it, a mound where it struck. Nothing is cut into the land for one, so a world has those its own cliffs make, the
// same for everybody in it. Pure.
import { columnSurface } from './columnSurface.ts';
import type { Noise } from './worldNoise.ts';
import { smoothstep } from '../utils/maths.ts';

export type GroundAt = (x: number, z: number) => number;
export const groundOf = (noise2D: Noise): GroundAt => (x, z) => columnSurface(noise2D, x, z).groundY;
/** The way it came down, a point every STEP metres along the rock: how much of a ledge lies there (0 to 1) and how far it has come since the last one, metres. */
interface WayPoint { x: number; y: number; z: number; ledge: number; since: number }
export interface Icefall { way: WayPoint[]; /** Metres across at its foot, and the point of `way` where the cliff ends. */ wide: number; lands: number; own: number; top: number; foot: { x: number; y: number; z: number } }

/** The side of the square of land that may have one, metres. */
export const ICE_CELL = 200;
/** Metres of rock from one point of a way to the next. */
export const STEP = 0.65;
const TRIES = 48, LEAST = 13, STRIDE = 2, STEEP = 1.2, /** How far one may reach out of its square, metres. */ BESIDE = 50;
/** 0 to 1, the same in every browser: friends' trees keep clear of the same ice, and a sine's last digits are each browser's own. */
export const dice = (n: number) => { let h = Math.imul(Math.floor(n * 1024) | 0, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** The way down from (x, z), from a little over the lip of the first cliff to a little past its foot, or null; and how high that cliff is. */
function comesDown(at: GroundAt, x: number, z: number) {
  let y = at(x, z), dx = 0, dz = 0, level = 0, from = -1, to = 0;
  const way = [{ x, y, z }];
  for (let k = 0; k < 44; k++) {
    const gx = at(x + STRIDE, z) - at(x - STRIDE, z), gz = at(x, z + STRIDE) - at(x, z - STRIDE), g = Math.hypot(gx, gz);
    if (g < 0.2) break;
    dx = dx * 0.4 - (gx / g) * 0.6; dz = dz * 0.4 - (gz / g) * 0.6;
    const l = Math.hypot(dx, dz) || 1;
    x += (dx / l) * STRIDE; z += (dz / l) * STRIDE;
    const next = at(x, z), falls = (y - next) / STRIDE;
    way.push({ x, y: next, z });
    if (falls > STEEP) { if (from < 0) from = way.length - 2; to = way.length - 1; level = 0; } else if (from >= 0 && ++level > 4) break;
    y = next;
  }
  return from < 0 ? null : { way: way.slice(Math.max(0, from - 1), to + 6), high: way[from]!.y - way[to]!.y, falls: to - Math.max(0, from - 1) };
}

/** Whether a column is somebody's already: a landmark's, a mission's (world/treeless.ts). */
type Taken = (noise2D: Noise, x: number, z: number) => boolean;
/** The one frozen waterfall of the square of land (cx, cz), if it has a cliff for it. */
export function icefallIn(noise2D: Noise, cx: number, cz: number, taken: Taken): Icefall | null {
  const at = groundOf(noise2D), cold = (x: number, z: number) => columnSurface(noise2D, x, z).biome.name === 'snow', land = Math.floor(noise2D(cx * 7.31 + 0.5, cz * 5.17 + 0.5) * 4096);
  let best: { way: { x: number; y: number; z: number }[]; high: number; falls: number; own: number } | null = null, most = 0;
  for (let i = 0; i < TRIES; i++) {
    const own = land + i * 17.25, x = (cx + dice(own)) * ICE_CELL, z = (cz + dice(own + 0.5)) * ICE_CELL;
    if (!cold(x, z)) continue;
    const found = comesDown(at, x, z), foot = found?.way.at(-1);
    if (!found || found.high < LEAST) continue;
    // The sheerer the better.
    const worth = found.high * Math.sqrt(Math.min(2.5, found.high / (found.falls * STRIDE)));
    if (worth > most && cold(foot!.x, foot!.z) && !found.way.some((p, k) => k % 3 === 0 && taken(noise2D, p.x, p.z))) { most = worth; best = { ...found, own }; }
  }
  if (!best) return null;
  const { way: rough, high, falls: ends, own } = best, way: WayPoint[] = [];
  // By the metre along the rock: sheer rock takes as many points as the height it has.
  let since = 0, lands = 0;
  for (let k = 0; k + 1 < rough.length; k++) {
    const a = rough[k]!, b = rough[k + 1]!, n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / STEP)), falls = (a.y - b.y) / STRIDE, ledge = 1 - smoothstep(0.5, 1.5, falls);
    if (k === ends) lands = way.length;
    for (let i = 0; i < n; i++) {
      const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      since = ledge > 0.5 ? 0 : since + STEP;
      way.push({ x, y: at(x, z), z, ledge, since });
    }
  }
  const foot = rough.at(-1)!;
  return { way, lands, wide: Math.min(30, Math.max(11, 6 + high * 0.5)) * (0.8 + 0.4 * dice(own + 3)), own, top: rough[0]!.y, foot: { ...foot } };
}

const known = new WeakMap<Noise, Map<string, Icefall | null>>();
/** Whether (x, z) lies under a frozen waterfall or close before it, `beside` metres from its side, where no tree is to hide it. */
export function underIce(noise2D: Noise, x: number, z: number, taken: Taken, beside = 1.5) {
  let cells = known.get(noise2D);
  if (!cells) known.set(noise2D, cells = new Map());
  for (let cx = Math.floor((x - BESIDE) / ICE_CELL); cx <= Math.floor((x + BESIDE) / ICE_CELL); cx++) for (let cz = Math.floor((z - BESIDE) / ICE_CELL); cz <= Math.floor((z + BESIDE) / ICE_CELL); cz++) {
    const key = `${cx}_${cz}`;
    let fall = cells.get(key);
    if (fall === undefined) cells.set(key, fall = icefallIn(noise2D, cx, cz, taken));
    if (fall) for (let i = 0; i < fall.way.length; i += 3) { const p = fall.way[i]!; if ((p.x - x) ** 2 + (p.z - z) ** 2 < (fall.wide * 0.58 + beside) ** 2) return true; }
  }
  return false;
}
