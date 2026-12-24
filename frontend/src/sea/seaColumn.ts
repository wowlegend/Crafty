// seaColumn.ts — the pirate sea a column at a time: what world/heightAt.ts, the terrain worker and the far field ask of it.
// Pure, and a function of the world's own noise (as missions/sites.ts is), so each of them is told the same sea. The places
// in it, by name, are pirateSea.ts's, which the page loads only when something is about to happen there.
//
// heightAt asks seaAt (is this column the sea's, and how) and then either seaColumn (the open water and the islands, where
// nothing of the world's own land shows) or coastColumn (the shore, where the world's land is brought down to meet it).
// Both answer a computeHeight record, so whatever reads a column reads the sea with no word of its own. A column far from
// the sea costs a few compares and allocates nothing.
//
// THE FRAME is missions/sites.ts's: local (x, z) with +z toward the Hearth, turned by quarter turns.
import { toLocal } from '../missions/sites.ts';
import { SEA_LEVEL, oceanGroundY, OCEAN_CONTINENT_THRESHOLD, OCEAN_FULL_SPAN } from '../world/oceanProfile.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import { findSea, HOME_KEEP, SEA_FAR, SEA_R, SHORE_EDGE, SHORE_WANDER } from './seaSite.ts';
import type { LandColumn, River } from '../world/heightAt.ts';
import type { LandAt, Noise } from '../world/worldNoise.ts';
import type { Flat } from '../types/place.ts';
import { COVE_STONE, armRock, coveArms, coveBeach, coveHold, coveSand, coveShore, dredged, islandAt, seabedOff, smax, smin } from './seaLand.ts';
import { mix, smooth } from '../utils/maths.ts';

const { sand: SAND, stone: STONE } = BLOCK_ID;
/** What a foot stands on is the smooth surface, half a cell over a column's ground height (world/smoothMesher.ts). */
const FOOT = 0.5;
/** A height over the still water, as the ground height of a column, and back. */
const groundOf = (up: number) => SEA_LEVEL + up - FOOT;

/** How far from the sea's middle its hand is felt: the shore at its furthest, and the land it lowers behind it. */
const RIM = SEA_R + SHORE_WANDER + SHORE_EDGE + 60;
/** How far from the sea's middle a mission placed after it keeps its own. */
export const SEA_APART = RIM + 90;
/** No sea is ever wider than this from the origin: past it no column asks. */
const OUTERMOST = SEA_FAR + RIM + 1;
/** The land behind the shore is a place of its own again by this far inland, metres. */
const INLAND = SHORE_EDGE + 60;
/** Inside the open sea by this much, no shore shows and the column is water or island: nothing of the land is asked. */
const OFFING = -46;

// The islands' air is warm and wet, so their ground is lush in every world, whatever region the sea lies in.
const WARM = 0.86;
const WET = 0.74;
const NO_RIVER: Readonly<River> = { dist: Infinity, halfWidth: 0, strength: 0, reach: Infinity, flowX: 0, flowZ: 0 };
/** What the sea's columns give as their continent: deep water, and ground whose height is already the finished one. */
const OPEN = OCEAN_CONTINENT_THRESHOLD - OCEAN_FULL_SPAN - 0.01;
const FINISHED = OCEAN_CONTINENT_THRESHOLD + 0.001;

/** Where the walk from the Hearth ends in the sea's frame: on the cove's beach. */
const WALK_END = 460;

// Keyed by the noise itself, as the mission sites are. The last one asked for is kept beside the map: one world is read
// millions of times before another.
/** Where a world's pirate sea lies. */
export interface SeaPlace extends Readonly<Flat> {
  /** Quarter turns of its frame. */
  readonly turn: number;
  /** The Hearth in its frame. */
  readonly hearth: Readonly<Flat>;
  /** How much of it was sea already, 0..1. */
  readonly share: number;
  /** Metres of water on the walk to it. */
  readonly wet: number;
}
const byNoise = new WeakMap<Noise, SeaPlace>();
let lastNoise: Noise | null = null;
let lastSea: SeaPlace | null = null;

/** Where the world's pirate sea lies. `landAt` is heightAt.ts landBeforeMissions. */
export function seaPlace(noise2D: Noise, landAt: LandAt): SeaPlace {
  if (lastSea && noise2D === lastNoise) return lastSea;
  let sea = byNoise.get(noise2D);
  if (!sea) {
    const { x, z, turn, share, wet } = findSea(noise2D, landAt);
    sea = Object.freeze({ x, z, turn, share, wet, hearth: Object.freeze(toLocal({ x, z, turn }, 0, 0)) });
    byNoise.set(noise2D, sea);
  }
  lastNoise = noise2D;
  lastSea = sea;
  return sea;
}

/** Half the width of the land that carries the walk to the cove, metres. */
const NECK = 30;
/** Metres from (lx, lz) to the straight walk between the Hearth and the cove's back. */
function offTheWalk(hearth: Readonly<Flat>, lx: number, lz: number) {
  const dx = hearth.x, dz = hearth.z - WALK_END, t = Math.min(1, Math.max(0, (lx * dx + (lz - WALK_END) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(lx - dx * t, lz - WALK_END - dz * t);
}

// ---- A column of it --------------------------------------------------------------------------------------------------------

/** A column in the sea's frame. */
export interface SeaColumn {
  lx: number;
  lz: number;
  /** Metres inland of the sea's edge, negative on the water. */
  shore: number;
  /** None of the world's own land shows here. */
  open: boolean;
}
// The one being asked about; one object, rewritten, so asking costs no garbage.
const col: SeaColumn = { lx: 0, lz: 0, shore: 0, open: false };

/**
 * What the sea makes of a column, or null where it makes nothing (everywhere but its own kilometre). The answer is one
 * shared object: pass it on to seaColumn or coastColumn before the next ask.
 */
export function seaAt(noise2D: Noise, wx: number, wz: number, landAt: LandAt): SeaColumn | null {
  const d2 = wx * wx + wz * wz;
  if (d2 < HOME_KEEP * HOME_KEEP || d2 > OUTERMOST * OUTERMOST) return null;
  const sea = lastSea && noise2D === lastNoise ? lastSea : seaPlace(noise2D, landAt);
  const dx = wx + 0.5 - sea.x, dz = wz + 0.5 - sea.z;
  if (dx > RIM || dx < -RIM || dz > RIM || dz < -RIM) return null;
  const r = Math.sqrt(dx * dx + dz * dz);
  if (r > RIM) return null;
  switch (sea.turn) {
    case 1: col.lx = -dz; col.lz = dx; break;
    case 2: col.lx = -dx; col.lz = -dz; break;
    case 3: col.lx = dz; col.lz = -dx; break;
    default: col.lx = dx; col.lz = dz;
  }
  // The cove's tongue of land and its arms stand inside the water's round.
  const nearCove = col.lz > 320 && col.lx < 170 && col.lx > -170;
  if (r < SEA_R + OFFING && !nearCove) { col.shore = OFFING * 2; col.open = true; return col; }
  // Bays and heads: the shore wanders by SHORE_WANDER in all, outward only.
  const fine = 4 * noise2D(wx / 23 + 12.7, wz / 23 + 5.1);
  let shore = r - (SEA_R + SHORE_WANDER / 2
    + 43 * noise2D(wx / 250 + 91.3, wz / 250 - 17.9) + 15 * noise2D(wx / 78 - 44.1, wz / 78 + 63.7) + fine);
  // The home valley keeps its ground: the sea never comes nearer the Hearth than a shore's width past it.
  shore = Math.max(shore, HOME_KEEP + SHORE_EDGE + 6 + fine - Math.sqrt(d2));
  if (shore > INLAND) return null;
  if (nearCove) shore = smax(shore, coveShore(col.lx, col.lz), 14);
  // The walk from the Hearth comes in dry: where it would cross an inlet, a neck of land carries it.
  if (col.lz > 380) shore = smax(shore, NECK + 2 * fine - offTheWalk(sea.hearth, col.lx, col.lz), 14);
  col.shore = shore;
  col.open = shore < OFFING && !nearCove;
  return col;
}

/** The continent a coast column has: a land's edge, so the ranges and the rivers behind the shore ease down to it. */
export const coastContinent = (c: SeaColumn, own: number) => Math.min(own, FINISHED + 0.004 * Math.max(0, c.shore) + (c.shore > SHORE_EDGE ? 1.4 * smooth((c.shore - SHORE_EDGE) / (INLAND - SHORE_EDGE)) : 0));

/** How far (0..1) the sea's own warm air has a column: all of the open water, and the land about the cove. */
function warmth(c: SeaColumn) {
  const offshore = smooth((-12 - c.shore) / 34);
  const byCove = 1 - smooth((Math.hypot(c.lx, c.lz - 450) - 85) / 120);
  return Math.max(offshore, byCove);
}

/** The computeHeight record of a column of open water or an island. `n` is its height noise. */
export function seaColumn(c: SeaColumn, n: number): LandColumn {
  const isle = islandAt(c.lx, c.lz);
  const bed = oceanGroundY(0, n, OPEN);
  const ground = isle ? groundOf(isle.up) : bed;
  if (!isle || ground <= bed) return { continent: OPEN, moisture: WET, temperature: WARM, n, baseHeight: 40 + n * 18, river: NO_RIVER, block: 0 };
  return { continent: FINISHED, moisture: WET, temperature: WARM, n, baseHeight: ground, river: NO_RIVER, block: isle.paint };
}

/** How high the ground may stand `s` metres inland of the shore, over the water: a beach, or where `bluff` is 1 a cliff. */
function shoreRise(s: number, bluff: number) {
  const back = Math.max(0, s - 15) / 38;
  const beach = 0.15 * s + back * back * 13;
  const cliff = 1.7 * s;
  return beach + (cliff - beach) * bluff + (s > SHORE_EDGE ? (s - SHORE_EDGE) * 2 : 0);
}

/**
 * The computeHeight record of a column on the sea's shore. `own` is the world's own record for it, its river cut and its
 * ocean ramp still to come; the land is brought down to the shore, never raised, so a sea already there stays as it was,
 * and only the cove stands on ground of its own.
 */
export function coastColumn(c: SeaColumn, noise2D: Noise, wx: number, wz: number, own: LandColumn): LandColumn {
  const { lx, lz, shore } = c;
  const natural = own.continent < OCEAN_CONTINENT_THRESHOLD ? oceanGroundY(own.baseHeight, own.n, own.continent) : own.baseHeight;
  const bluff = smooth(noise2D(wx / 150 - 71.7, wz / 150 + 38.3) * 1.6 - 0.1);
  let ground = smin(natural, groundOf(shore < 0 ? seabedOff(-shore) : shoreRise(shore, bluff)), 3);
  let block: LandColumn['block'] = 0;
  if (bluff > 0.45 && shore > 1.5 && natural > ground + 1.5) block = STONE;
  const warm = warmth(c);
  let river = own.river;
  if (lz > 260 && lx < 170 && lx > -170) {
    const hold = coveHold(lx, lz);
    if (hold > 0) {
      const q = coveShore(lx, lz);
      ground = mix(ground, groundOf(coveBeach(lx, lz, q)), hold);
      if (hold > 0.5) river = NO_RIVER;
      block = q > 0 && coveSand(lx, lz, hold) ? SAND : 0;
    }
    const arms = coveArms(lx, lz);
    if (groundOf(arms) > ground - 2.5) block = armRock(lx, lz, arms) ? STONE : 0;
    if (arms > -40) ground = smax(ground, groundOf(arms), 4);
    ground = Math.min(ground, groundOf(dredged(lx, lz)));
  }
  const bed = oceanGroundY(0, own.n, OPEN);
  return {
    continent: FINISHED, n: own.n, river, block, baseHeight: Math.max(ground, bed),
    moisture: mix(own.moisture, WET, warm), temperature: mix(own.temperature, WARM, warm),
  };
}

// ---- What keeps off it ---------------------------------------------------------------------------------------------------

/** Ground this far inland of the shore has no cave in it, metres: one would open in a cliff's foot, under the water. */
const SOUND = 35;
/** A shrine or an arch keeps this far back from the water, metres. */
const SHRINE_BACK = 10;

/** Whether a column (seaAt's answer) is the sea's own `inland` metres in from its shore: water, islands, beach, and all the cove. */
const holds = (c: SeaColumn | null, inland: number): c is SeaColumn => c !== null && (c.shore < inland || (c.lx < 75 && c.lx > -75 && c.lz < 522));

/** Whether a column's ground is the sea's to keep whole: no cave is dug and no room is buried under it. */
export const seaKeepsWhole = (noise2D: Noise, wx: number, wz: number, landAt: LandAt) => holds(seaAt(noise2D, wx, wz, landAt), SOUND);

/** Whether the sea keeps a place clear of what the world sets down by itself: a shrine, an arch. */
export const seaKeepsClear = (noise2D: Noise, wx: number, wz: number, landAt: LandAt) => holds(seaAt(noise2D, wx, wz, landAt), SHRINE_BACK);

/** Whether a column is the open sea's, water or island: out where none of the world's own land shows. */
export function onOpenSea(noise2D: Noise, wx: number, wz: number, landAt: LandAt) {
  const c = seaAt(noise2D, wx, wz, landAt);
  return c !== null && c.open;
}

/** Whether the sea keeps a column clear of the trees the world grows: its beaches, its paths, the cove, and all but the
 *  islands' groves. */
export function seaTreeless(noise2D: Noise, wx: number, wz: number, landAt: LandAt) {
  const c = seaAt(noise2D, wx, wz, landAt);
  if (!holds(c, SOUND)) return false;
  if (c.open) return !islandAt(c.lx, c.lz)?.grove;
  return c.lz > 260 && Math.abs(c.lx) < 110 && (coveHold(c.lx, c.lz) > 0.15 || coveArms(c.lx, c.lz) > 0);
}

/** Metres from a column to the middle of the great stone at the cove, or Infinity far from it. */
export function coveStoneDistance(noise2D: Noise, wx: number, wz: number, landAt: LandAt) {
  const c = seaAt(noise2D, wx, wz, landAt);
  return c && !c.open ? Math.hypot(c.lx - COVE_STONE.x, c.lz - COVE_STONE.z) : Infinity;
}
