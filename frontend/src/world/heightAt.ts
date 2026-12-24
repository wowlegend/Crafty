// heightAt.ts: the height of the land, and its climate, at any column: the one formula, for the worker that builds the ground and for
// everybody on the page who asks where it is. The caller brings the noise, made from the world's seed (worldNoise.ts).

import { HEARTH_Y, HEARTH_BLEND, outpostDistance, ringAhead, RING_BLEND } from './homeAnchor.ts';
import { HOME_RING, RING_AHEAD } from './hubLayout.ts';
import { landmarkGrade, type Asker } from './landmarkGrade.ts';
import { BEACH_BAND_TOP, SEA_LEVEL, oceanGroundY } from './oceanProfile.ts';
import { keepOffSea, missionGrade, missionHold } from '../missions/sites.ts';
import { climateFields, smooth01, wildness, LAIR_SITE, type Way } from './wilds.ts';
import { SEA_APART, seaAt, seaColumn, seaKeepsClear, seaPlace, coastColumn, coastContinent, type SeaColumn } from '../sea/seaColumn.ts';
import type { BlockId } from './blockIds.ts';
import type { LandAt, Noise } from './worldNoise.ts';

export { LAIR_SITE } from './wilds.ts';

keepOffSea((noise2D, landAt) => { const { x, z } = seaPlace(noise2D, landAt); return { x, z, apart: SEA_APART }; });

// Hills over the plain: they rise where a slow noise passes the threshold, on about one column in twenty, so the plain is walked
// over and a hill is something to see.
const HIGHLAND_THRESHOLD = 0.62;
const HIGHLAND_AMP = 90;

/** A column's river. Strength 0, dist and reach Infinity where none is near. */
export interface River {
  /** Metres from its centre line, estimated. */
  dist: number;
  /** Metres of water either side of the line. */
  halfWidth: number;
  /** 0..1; 1 where the bed lies fully under the water. */
  strength: number;
  /** Metres from the line at which the river stops being read, on the same estimate as dist. */
  reach: number;
  /** The unit direction its water runs; the drawn water reads it. */
  flowX: number;
  flowZ: number;
}
/** A column's climate and its ground before the sea's own bed: every one of them about 0..1 but the height. */
export interface LandColumn {
  /** Under oceanProfile.ts OCEAN_CONTINENT_THRESHOLD the column is sea. */
  continent: number;
  moisture: number;
  temperature: number;
  /** The plain's own swell. */
  n: number;
  baseHeight: number;
  river: River;
  /** The surface the place itself asks for, or 0 for the climate's own. */
  block: BlockId;
}

const warmWays = new WeakMap<Noise, Way>();
/** A column's moisture and temperature, each about 0 to 1. The warm country lies toward the pirate cove, whose palms want it. */
export function climateAt(noise2D: Noise, worldX: number, worldZ: number) {
  let warm = warmWays.get(noise2D);
  if (!warm) {
    const { x, z } = seaPlace(noise2D, landBeforeMissions(noise2D)), far = Math.hypot(x, z);
    warmWays.set(noise2D, warm = { x: x / far, z: z / far });
  }
  return climateFields(noise2D, worldX, worldZ, warm);
}

/** The climate fields and the base surface height of a world column. */
export function computeHeight(noise2D: Noise, worldX: number, worldZ: number): LandColumn {
  const landAt = landBeforeMissions(noise2D);
  const sea = seaAt(noise2D, worldX, worldZ, landAt); // the pirate sea's column, or null (nearly everywhere)
  if (sea !== null && sea.open) return seaColumn(sea, heightNoise(noise2D, worldX, worldZ));
  const c = naturalHeight(noise2D, worldX, worldZ, landAt, sea);
  c.baseHeight = landmarkGrade(noise2D, c, worldX, worldZ, naturalsOf(noise2D), LAIR_SITE);
  return c;
}

// What the landmarks ask of the land to stand on it, one set a noise: a column without them, whether the pirate sea keeps
// it clear, and how firmly a mission's own ground holds there (it has the last word).
const askers = new WeakMap<Noise, Asker>();
function naturalsOf(noise2D: Noise): Asker {
  let a = askers.get(noise2D);
  if (!a) {
    const landAt = landBeforeMissions(noise2D);
    a = {
      raw: (x, z) => naturalHeight(noise2D, x, z, landAt, seaAt(noise2D, x, z, landAt)),
      sea: (x, z) => seaKeepsClear(noise2D, Math.floor(x), Math.floor(z), landAt),
      held: (x, z) => missionHold(noise2D, x, z, landAt),
    };
    askers.set(noise2D, a);
  }
  return a;
}

/** The same column before the land is eased level under a landmark (world/landmarkGrade.ts). */
function naturalHeight(noise2D: Noise, worldX: number, worldZ: number, landAt: LandAt, sea: SeaColumn | null): LandColumn {
  let continent = continentAt(noise2D, worldX, worldZ);
  if (sea !== null) continent = coastContinent(sea, continent);
  const { moisture, temperature } = climateAt(noise2D, worldX, worldZ);
  const n = heightNoise(noise2D, worldX, worldZ);

  const land = missionGrade(noise2D, hearthGrade(wildLand(noise2D, worldX, worldZ, n, continent), worldX, worldZ), worldX, worldZ, landAt);
  const river = riverAt(noise2D, worldX, worldZ, continent);
  const baseHeight = river.strength > 0 && land > RIVER_BED_Y ? land - (land - RIVER_BED_Y) * riverCut(river, land) : land;

  const own: LandColumn = { continent, moisture, temperature, n, baseHeight, river, block: 0 };
  return sea !== null ? coastColumn(sea, noise2D, worldX, worldZ, own) : own;
}

/** The noise that parts land from sea: a landmass is a kilometre and more across. The land ends
 *  under oceanProfile.ts OCEAN_CONTINENT_THRESHOLD. */
export const continentAt = (noise2D: Noise, x: number, z: number) => noise2D(x * 0.0011, z * 0.0011);
/** The land with its hills and its ranges, before anything is laid into it. `n` is heightNoise there. */
function wildLand(noise2D: Noise, x: number, z: number, n: number, continent: number) {
  const highland = Math.max(0, noise2D(x * 0.0018, z * 0.0018) - HIGHLAND_THRESHOLD);
  return 40 + n * 18 + highland * highland * HIGHLAND_AMP + wildRelief(noise2D, x, z, continent);
}
/** The plain's own swell at a column, about 0 to 1. */
const heightNoise = (noise2D: Noise, x: number, z: number) => noise2D(x * 0.01, z * 0.01) * 0.5 + 0.5 + noise2D(x * 0.05, z * 0.05) * 0.1;

// A column's ground height with no mission's land laid in and no pirate sea, for missions/sites.ts and sea/seaSite.ts to
// choose their places by: the seabed where the column is sea, so a site keeps off the water. One closure a noise, so the
// hot path above makes none.
const naturals = new WeakMap<Noise, LandAt>();
export function landBeforeMissions(noise2D: Noise): LandAt {
  let f = naturals.get(noise2D);
  if (!f) {
    f = (x, z) => {
      const continent = continentAt(noise2D, x, z), n = heightNoise(noise2D, x, z), wild = wildLand(noise2D, x, z, n, continent);
      // The last land before the shore reads as beach, so nothing is built at the water's edge.
      return continent < -0.3 ? Math.min(BEACH_BAND_TOP + 2, oceanGroundY(wild, n, continent)) : wild;
    };
    naturals.set(noise2D, f);
  }
  return f;
}

// The wild lands: past the home valley and the dragon's plain (wilds.ts wildness) mountain ranges and foothills rise, so the horizon
// has peaks to walk toward. Ranges stand inland, never straight out of the sea, on the ridge lines of a slow noise, so they are
// chains with passes between and not scattered bumps.
/** Peak height a range adds at full ridge, metres; and the foothills' swell everywhere in the wild. */
const RANGE_AMP = 128;
const FOOTHILL_AMP = 18;

/**
 * The land round the Hearth: on the pad and the buildings' terraces the ground is half a cell over HEARTH_Y, so the
 * smooth surface (its ground + 0.5) meets their stone tops flush; out from them the ground eases to the land's own height
 * over HEARTH_BLEND metres, raising a dip and lowering a rise alike. Steps of cubes round the pad instead stand a metre
 * and more over smooth land beside them, a wall to a marcher (game/localPath.ts STEP_UP). The great ring's ground is level
 * too: `ring` is where it stands, or null for the land without it.
 */
export function hearthGrade(land: number, worldX: number, worldZ: number, ring: Readonly<{ x: number; y: number; z: number }> | null = HOME_RING) {
  const ahead = ring !== null && ringAhead(ring.x, ring.z);
  const d = outpostDistance(worldX, worldZ, ahead ? ring : null), pad = HEARTH_Y + 0.5;
  const y = d >= HEARTH_BLEND ? land : pad + (land - pad) * smooth01(0, HEARTH_BLEND, d);
  if (ring === null || ahead) return y;
  const out = Math.hypot(worldX + 0.5 - ring.x, worldZ + 0.5 - ring.z) - HOME_RING.level, level = ring.y - RING_AHEAD.over;
  return out >= RING_BLEND ? y : level + (y - level) * smooth01(0, RING_BLEND, Math.max(0, out));
}

/** The relief the wild lands add to a column: 0 wherever wildness is 0, so the home valley's heights are untouched. */
export function wildRelief(noise2D: Noise, worldX: number, worldZ: number, continent: number) {
  const wild = wildness(worldX, worldZ);
  if (wild === 0) return 0;
  // Inland only: ranges fade out over the last stretch of continent before the shore ramp (oceanProfile.ts -0.35).
  const inland = smooth01(-0.3, 0.05, continent);
  if (inland === 0) return 0;
  // Where massifs stand: about a third of the land, in blobs a kilometre or two across.
  const massif = smooth01(0.0, 0.5, noise2D(worldX * 0.00045 + 7919, worldZ * 0.00045 - 3571));
  let peaks = 0;
  if (massif > 0) {
    // Ridged multifractal (1 - |noise| squared, each octave weighted by the one before), so crests are sharp, valleys
    // broad, and the detail climbs with the ridge rather than speckling the valley floors.
    let sum = 0, weight = 1, amp = 1, freq = 0.0017;
    for (let o = 0; o < 3; o++) {
      const r = 1 - Math.abs(noise2D(worldX * freq + 1201 * (o + 1), worldZ * freq - 977 * (o + 1)));
      const v = r * r * weight;
      sum += v * amp;
      weight = Math.min(1, v * 1.6);
      amp *= 0.45; freq *= 2.3;
    }
    const ridged = sum / 1.6525; // 1 + 0.45 + 0.2025: the sum at every crest
    peaks = massif * (Math.pow(ridged, 1.4) * RANGE_AMP + massif * 22);
  }
  const foothills = (noise2D(worldX * 0.0036 + 2909, worldZ * 0.0036 + 1663) * 0.5 + 0.5) * FOOTHILL_AMP;
  return wild * inland * (peaks + foothills);
}

// Rivers. One runs where a slow noise crosses zero, so it is a line that wanders for kilometres and never a dot, and the lines are
// about a kilometre or two apart. Its bed lies under the sea's own level, which makes every river the sea's water: the voxels
// fill it (oceanProfile.ts seaFillsCell), a swimmer swims in it, and at the coast it simply joins the sea, with no water to keep
// level along a slope. The ground falls to the bed through a valley whose banks climb RIVER_BANK_RUN metres for each metre of
// height: a shallow vale in low land, a gorge in the mountains.
// They are born in the high interior, as a dry gully past RIVER_SOURCE, and widen toward the sea; the home valley and the dragon's
// plain have none.
const RIVER_FREQ = 0.00065;
/** Meander: the river line's coordinates are pushed about by this much (metres) of a finer noise. */
const RIVER_MEANDER = 55;
const RIVER_MEANDER_FREQ = 0.0035;
const RIVER_BED_DEPTH = 3;
/** The bed's ground height: the bed's top cell is the floor of this, and the sea fills the cells above it. */
export const RIVER_BED_Y = SEA_LEVEL - RIVER_BED_DEPTH + 0.5;
/** Half the water's width, metres: at a source, and where the river reaches the coast. */
const RIVER_HALF_SOURCE = 4;
const RIVER_HALF_MOUTH = 14;
/** Metres of bank, outward, for each metre the land stands over the bed. */
const RIVER_BANK_RUN = 1.7;
/**
 * Strength from which a river is drawn as water where nothing reads its voxels (the far field, the ocean plane's reach):
 * a bed carved this far down lies under the sea's level wherever the land stands under about 75 m, so only the dry
 * gullies at the sources fall short of it.
 */
export const RIVER_WATER_STRENGTH = 0.95;
/** Continent levels: above RIVER_SOURCE no river; by RIVER_MOUTH (the shore ramp, oceanProfile.ts) a river is widest. */
const RIVER_SOURCE = 0.45;
const RIVER_MOUTH = -0.35;
/** Past this |noise| no column is near enough a river to be carved: the early out that keeps most columns at one call. */
const RIVER_REACH = 0.4;

export function riverAt(noise2D: Noise, worldX: number, worldZ: number, continent: number): River {
  const none = { dist: Infinity, halfWidth: 0, strength: 0, reach: Infinity, flowX: 0, flowZ: 0 };
  const wild = wildness(worldX, worldZ);
  if (wild === 0) return none;
  const source = 1 - smooth01(RIVER_SOURCE - 0.2, RIVER_SOURCE, continent);
  const strength = smooth01(0.35, 0.8, wild) * source;
  if (strength === 0) return none;
  const line = (x: number, z: number) => {
    const mx = x + noise2D(x * RIVER_MEANDER_FREQ + 3301, z * RIVER_MEANDER_FREQ - 1907) * RIVER_MEANDER;
    const mz = z + noise2D(x * RIVER_MEANDER_FREQ - 2711, z * RIVER_MEANDER_FREQ + 4561) * RIVER_MEANDER;
    return noise2D(mx * RIVER_FREQ - 5059, mz * RIVER_FREQ + 6203);
  };
  const v = line(worldX, worldZ);
  if (Math.abs(v) > RIVER_REACH) return none;
  // Distance to the line: the noise over its own slope, from a one-metre difference on each axis.
  const gx = line(worldX + 1, worldZ) - v, gz = line(worldX, worldZ + 1) - v;
  const g = Math.max(1e-6, Math.hypot(gx, gz));
  const dist = Math.abs(v) / g;
  const mouth = smooth01(RIVER_SOURCE, RIVER_MOUTH, continent);
  const halfWidth = (RIVER_HALF_SOURCE + (RIVER_HALF_MOUTH - RIVER_HALF_SOURCE) * mouth) * strength;
  // Along the line with the noise's high ground on one hand, so the whole length runs one way and never turns on itself.
  return { dist, halfWidth, strength, reach: RIVER_REACH / g, flowX: -gz / g, flowZ: gx / g };
}

/** Share of the reach a valley may span: its banks reach the land's own height before the early out drops the river. */
const RIVER_VALLEY_SHARE = 0.9;

/** How far (0..1) a column of height `land` falls toward the bed: all the way across the water, easing up the banks. */
export function riverCut(river: River, land: number) {
  // A column past RIVER_REACH is cut by nothing, so a valley wider than the reach would end in a wall as tall as what
  // it had cut away. The reach is |noise| over the same slope that measures dist, so the two compare in metres.
  const valley = Math.max(river.halfWidth + 1,
    Math.min(river.halfWidth + Math.max(1, land - RIVER_BED_Y) * RIVER_BANK_RUN, river.reach * RIVER_VALLEY_SHARE));
  return river.strength * (1 - smooth01(river.halfWidth, valley, river.dist));
}
