// worldMint.ts — the seed of a new world: any world, as long as the whole story can be played in it; and that of a saved one.
//
// Home needs no check. Simplex noise is 0 at the origin under every seed, so the Hearth stands on land everywhere, with a
// coast never nearer than about 60 m, and the shrines and the Lost Pup's trail find their own ground. What a seed can spoil
// is the far end: the Blight Heart stands at one fixed place, which in a quarter of all worlds is sea, and now and then a
// mission finds nothing dry, or the pirate sea lies across the water from home. And in one of six the land climbs right before the watchtower's
// board, and whoever leaps off it with their first kite stands on a hillside. Those worlds are drawn again. The tests of the sea read the
// continent alone, one noise call a sample, and rivers are left out on purpose: at most 28 m of water, a swim.
import { makeWorldNoise, type LandAt, type Noise } from './worldNoise.ts';
import { blightHeartSite } from './blightHeart.js';
import { WATCHTOWER } from './hubLayout.ts';
import { landBeforeMissions } from './heightAt.js';
import { OCEAN_CONTINENT_THRESHOLD } from './oceanProfile.js';
import { CARVED, FIRST_WORLD_SEED, FROZEN, GROVED, HOLLOWED, resolveWorldSeed, says, SPRINGS, SPRINGS_CAME, STACKED, TERRACED } from './worldSeed.ts';
import { columnSurface } from './columnSurface.ts';
import { missionSites } from '../missions/sites.ts';
import { seaPlace } from '../sea/seaColumn.js';
import { SEA_R } from '../sea/seaSite.js';

interface Spot { x: number; z: number }

/** heightAt.js computeHeight's continent, alone. */
export const continentAt = (noise2D: Noise, x: number, z: number): number => noise2D(x * 0.0011, z * 0.0011);

/** The continent at which a lowland column goes under the sea: part way down the shore ramp. */
const WET = OCEAN_CONTINENT_THRESHOLD - 0.07;
/** Round the lair, no shore within this many metres. */
const ARENA_M = 32;
const WALK_STEP = 16;
/** Of the straight walk from the Hearth to the lair, at most this share is sea. */
const WALK_WET_MAX = 0.25;
/** The way round on foot is looked for on a grid this coarse, this many cells past the site on each side. */
const GRID = 32, MARGIN = 10;

function arenaDry(noise2D: Noise, site: Spot): boolean {
  for (let i = 0; i <= 8; i++) {
    const a = (i * Math.PI) / 4, r = i === 8 ? 0 : ARENA_M;
    if (continentAt(noise2D, site.x + Math.cos(a) * r, site.z + Math.sin(a) * r) < OCEAN_CONTINENT_THRESHOLD) return false;
  }
  return true;
}

/** Whether a walker is stopped at (x, z): the world's sea, or the pirates'. */
const wetAt = (noise2D: Noise, sea: Spot, x: number, z: number) => continentAt(noise2D, x, z) < WET || Math.hypot(x - sea.x, z - sea.z) < SEA_R;

function wetShare(noise2D: Noise, sea: Spot, site: Spot): number {
  const steps = Math.ceil(Math.hypot(site.x, site.z) / WALK_STEP);
  let wet = 0;
  for (let i = 1; i <= steps; i++) if (wetAt(noise2D, sea, (site.x * i) / steps, (site.z * i) / steps)) wet++;
  return wet / steps;
}

/** Is there a way over land from the Hearth to the site? It goes for the site first, so an open road costs little. */
function landRoute(noise2D: Noise, sea: Spot, site: Spot): boolean {
  const tx = Math.round(site.x / GRID), tz = Math.round(site.z / GRID);
  const x0 = Math.min(0, tx) - MARGIN, z0 = Math.min(0, tz) - MARGIN;
  const w = Math.abs(tx) + 2 * MARGIN + 1, h = Math.abs(tz) + 2 * MARGIN + 1;
  const sx = Math.sign(tx) || 1, sz = Math.sign(tz) || 1;
  const steps = [[-sx, 0], [0, -sz], [sx, 0], [0, sz]] as const; // the last pushed is the first walked
  const seen = new Uint8Array(w * h);
  const stack: Array<readonly [number, number]> = [[0, 0]];
  seen[-x0 * h - z0] = 1;
  for (let at = stack.pop(); at; at = stack.pop()) {
    if (at[0] === tx && at[1] === tz) return true;
    for (const [dx, dz] of steps) {
      const nx = at[0] + dx, nz = at[1] + dz, i = nx - x0, j = nz - z0;
      if (i < 0 || j < 0 || i >= w || j >= h || seen[i * h + j]) continue;
      seen[i * h + j] = 1;
      if (!wetAt(noise2D, sea, nx * GRID, nz * GRID)) stack.push([nx, nz]);
    }
  }
  return false;
}

/** Is there air before the watchtower's board for the first flight: under a way down half as steep again as a kite's own? */
function boardClear(landAt: LandAt): boolean {
  const from = WATCHTOWER.y + WATCHTOWER.floor;
  for (let d = 4; d <= 24; d += 4) if (landAt(Math.round(WATCHTOWER.tip.x - d), WATCHTOWER.z) > from - d / 5) return false;
  return true;
}

/** Can the whole story be played in the world of `seed`? */
export function isPlayableSeed(seed: number): boolean {
  const { noise2D } = makeWorldNoise(seed);
  const lair = blightHeartSite();
  if (!arenaDry(noise2D, lair)) return false;
  const landAt = landBeforeMissions(noise2D);
  if (!boardClear(landAt)) return false;
  const sea = seaPlace(noise2D, landAt);
  if (sea.wet > 0 || wetShare(noise2D, sea, lair) > WALK_WET_MAX || !landRoute(noise2D, sea, lair)) return false;
  const sites = missionSites(noise2D, landAt) as Record<string, { dry: boolean }>;
  return Object.values(sites).every((s) => s.dry);
}

/** A playable seed from `rng` ([0, 1)). Bounded, so a broken rng still starts a world. */
export function mintWorldSeed(rng: () => number = Math.random, playable: (seed: number) => boolean = isPlayableSeed): number {
  for (let i = 0; i < 64; i++) {
    const seed = TERRACED + FROZEN + STACKED + SPRINGS + CARVED + (Math.floor(rng() * CARVED) >>> 0);
    if (seed !== FIRST_WORLD_SEED && playable(seed)) return seed;
  }
  return FIRST_WORLD_SEED;
}

/** From here on every new world was a carved one: the first game that carved had been live for some hours. */
const CARVED_SINCE = Date.parse('2026-12-24T23:00:00Z');
type Cells = Iterable<readonly [cell: string, block: number]>;
type Saved = { worldSeed?: unknown; landKept?: unknown; landAsked?: unknown; springsAsked?: unknown; ship?: unknown } | null | undefined;

/** Whether what was built and dug in a world was done on its old ground rather than on the new. Of a column where the two differ, a floor lies on the
 *  ground or in its top cell, a pit begins at that cell, and a felled tree stood on it; anything else speaks against that ground. */
function builtOnOld(blocks: Cells, was: Noise, now: Noise): boolean {
  const columns = new Map<string, { tops: readonly number[]; low: number; dug: [low: number, high: number] }>();
  for (const [cell, block] of blocks) {
    const [x, y, z] = cell.split('_').map(Number), name = `${x}_${z}`;
    let c = columns.get(name);
    if (!c) columns.set(name, c = { tops: [columnSurface(was, x, z).surfaceY, columnSurface(now, x, z).surfaceY], low: Infinity, dug: [Infinity, -Infinity] });
    if (block) c.low = Math.min(c.low, y); else c.dug = [Math.min(c.dug[0], y), Math.max(c.dug[1], y)];
  }
  let old = 0;
  for (const { tops, low, dug } of columns.values()) {
    if (tops[0] === tops[1]) continue;
    const [before, since] = tops.map((top) => (low === top || low === top + 1 || dug[1] === top || dug[0] === top + 1 ? 1 : low < top || (dug[0] !== Infinity && dug[0] > top + 1) ? -1 : 0));
    old += before - since;
  }
  return old > 0;
}

/** The seed a saved world is played on from now on. One from before mountains were carved (carve.ts) gets them, unless that would move the
 *  ground under something built or dug, under whoever was left standing there, or under a mission; then it keeps the land it has for good, and
 *  its save says so (`landKept`), so that a friend who comes in stands on the same. `begun`: when the world was made. For a week from 24 December 2026
 *  such worlds were carved though the land near home moves too, where another landmark levels it, and houses there were buried. Those get their own land
 *  back, asked once: every save written since says `landAsked` (game/saveSchema.ts). Then, in whatever carved world it is, rocks rise out of the seas
 *  (seaStacks.ts) on the same terms, asked at every load: they wait until nobody's boat, house or feet are where one would stand. */
export function savedSeed(saved: Saved, blocks: Cells, stood: Spot | null = null, begun?: string): { worldSeed: number; landKept: boolean } {
  const whole = resolveWorldSeed(saved?.worldSeed), words = [STACKED, FROZEN, GROVED, TERRACED, HOLLOWED], had = words.filter((word) => says(whole, word));
  const land = carvedSeed({ ...saved, worldSeed: had.reduce((seed, word) => seed - word, whole) }, blocks, stood, begun);
  if (!says(land.worldSeed, CARVED)) return land;
  let worldSeed = land.worldSeed;
  for (const word of words) if (had.includes(word) || (word === STACKED && !land.landKept && free(worldSeed, word, saved, blocks, stood))) worldSeed += word;
  return { ...land, worldSeed };
}
/** Whether what `word` raises out of a world's seas would stand where nobody's boat, house or feet are. */
function free(from: number, word: number, saved: Saved, blocks: Cells, stood: Spot | null): boolean {
  const was = makeWorldNoise(from).noise2D, now = makeWorldNoise(from + word).noise2D, seen = new Set<string>();
  const same = (x: number, z: number) => columnSurface(was, x, z).groundY === columnSurface(now, x, z).groundY;
  // A body and a boat want room about them.
  for (const at of [stood, saved?.ship as Spot | null | undefined]) for (const [dx, dz] of at && Number.isFinite(at.x + at.z) ? ROOM : []) if (!same(Math.floor(at!.x) + dx, Math.floor(at!.z) + dz)) return false;
  for (const [cell] of blocks) {
    const [x, , z] = cell.split('_').map(Number), column = `${x}_${z}`;
    if (seen.has(column)) continue;
    seen.add(column);
    if (!same(x, z)) return false;
  }
  return true;
}
const ROOM = [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12], [8, 8], [8, -8], [-8, 8], [-8, -8]] as const;

function carvedSeed(saved: Saved, blocks: Cells, stood: Spot | null, begun?: string): { worldSeed: number; landKept: boolean } {
  const seed = resolveWorldSeed(saved?.worldSeed);
  if (says(seed, CARVED)) {
    const made = Date.parse(begun ?? ''), springs = !says(seed, SPRINGS) && made >= SPRINGS_CAME && saved?.springsAsked !== true ? SPRINGS : 0;
    const carved = { worldSeed: seed + springs, landKept: saved?.landKept === true };
    if (says(seed, SPRINGS) || carved.landKept || saved?.landAsked === true || !(made < CARVED_SINCE)) return carved;
    return builtOnOld(blocks, makeWorldNoise(seed - CARVED).noise2D, makeWorldNoise(seed).noise2D) ? { worldSeed: seed - CARVED, landKept: true } : carved;
  }
  const kept = { worldSeed: seed, landKept: true };
  if (saved?.landKept === true) return kept;
  const was = makeWorldNoise(seed).noise2D, now = makeWorldNoise(seed + CARVED).noise2D, wasAt = landBeforeMissions(was), nowAt = landBeforeMissions(now);
  const same = (x: number, z: number) => Math.abs(columnSurface(was, x, z).groundY - columnSurface(now, x, z).groundY) < 0.02;
  const sites = missionSites(now, nowAt);
  for (const [id, a] of Object.entries(missionSites(was, wasAt))) { const b = sites[id]; if (a.x !== b.x || a.z !== b.z || a.turn !== b.turn || a.floor !== b.floor) return kept; }
  const sea = seaPlace(was, wasAt), there = seaPlace(now, nowAt);
  if (sea.x !== there.x || sea.z !== there.z) return kept;
  if (stood && !same(Math.floor(stood.x), Math.floor(stood.z))) return kept;
  const seen = new Set<string>();
  for (const [cell] of blocks) {
    const [x, , z] = cell.split('_').map(Number), column = `${x}_${z}`;
    if (seen.has(column)) continue;
    seen.add(column);
    if (!same(x, z)) return kept;
  }
  return { worldSeed: seed + CARVED, landKept: false };
}
