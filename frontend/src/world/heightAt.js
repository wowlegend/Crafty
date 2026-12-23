// SINGLE SOURCE OF TRUTH for the procedural surface formula.
// terrain.worker.js (the renderer) AND climate.js (the main-thread sampler for footstep audio /
// biome ambience / landmark base-Y) BOTH import computeHeight, so they CANNOT drift apart.
//
// History: climate.js used to hand-copy this formula and silently went stale (kept 30+n*40 while
// the worker moved to 40+n*18+highland^2*120). The "characterization test pins it" claim was false
// (the test only checked biome category, never height), so landmarks were placed at the wrong Y and
// footstep/ambience read the wrong surface. The mirror+test approach failed; this shared module +
// the heightat-single-source gate make a re-copy structurally impossible.
//
// Pure: callers pass their own seeded `noise2D`; the terrain worker and the climate sampler both build it from the
// world's seed through worldNoise.js.

import { HEARTH_Y, HEARTH_BLEND, outpostDistance } from './homeAnchor.js';
import { BEACH_BAND_TOP, oceanGroundY } from './oceanProfile.js';
import { missionGrade } from '../missions/sites.js';

// Highland swell tunables (Kevin's "world reads very mountainous" -> RARE horizon peaks over gentle
// traversable plains): the swell only fires where the low-freq highland noise exceeds THRESHOLD,
// and grows with the square of the excess scaled by AMP. The natural grade round the origin stays near 49, so the
// Hearth's eased ground (hearthGrade) and the SEA_LEVEL (28) and beach relationships hold.
// S4 tame-the-mountains (2026-06-15, Kevin: "very mountainous"): raised THRESHOLD 0.45->0.62
// (highland fires on ~4.4% of columns, was ~15%) + cut AMP 120->90 (max relief +12.8, was +36).
// Gentle traversable continents with occasional modest rises; the see-it-go-to-it landmarks are
// the shrines (Ember Frontier direction), not oppressive peaks. Tunables measured via a grid sweep.
export const HIGHLAND_THRESHOLD = 0.62;
export const HIGHLAND_AMP = 90;

// Compute the climate fields + base surface height for a world column.
// Returns { continent, moisture, temperature, n, baseHeight }.
export function computeHeight(noise2D, worldX, worldZ) {
  // W2-T7 de-island (2026-06-17): continent frequency lowered 0.002 -> 0.0011 so landmasses are larger
  // (lower freq = broader continents), paired with OCEAN_CONTINENT_THRESHOLD -0.15 -> -0.35 in
  // oceanProfile.js. This only enlarges the continent footprint; the base SURFACE height uses the
  // 0.01/0.05/0.0018 octaves below, so the origin grade is unchanged (still ~y49). Measured (seed
  // 12345): nearest deep water moved 27m -> 98m, so spawn reads continent, not a tiny island.
  const continent = noise2D(worldX * 0.0011, worldZ * 0.0011);
  const { moisture, temperature } = climateFields(noise2D, worldX, worldZ);

  let n = noise2D(worldX * 0.01, worldZ * 0.01) * 0.5 + 0.5;
  n += noise2D(worldX * 0.05, worldZ * 0.05) * 0.1;

  const highland = Math.max(0, noise2D(worldX * 0.0018, worldZ * 0.0018) - HIGHLAND_THRESHOLD);
  const wild = 40 + n * 18 + highland * highland * HIGHLAND_AMP + wildRelief(noise2D, worldX, worldZ, continent);
  const land = missionGrade(noise2D, hearthGrade(wild, worldX, worldZ), worldX, worldZ, landBeforeMissions(noise2D));
  const river = riverAt(noise2D, worldX, worldZ, continent);
  const baseHeight = river.strength > 0 && land > RIVER_BED_Y ? land - (land - RIVER_BED_Y) * riverCut(river, land) : land;

  return { continent, moisture, temperature, n, baseHeight, river };
}

// A column's ground height with no mission's land laid in, for missions/sites.js to choose its places by: the seabed where
// the column is sea, so a site keeps off the water. One closure a noise, so the hot path above makes none.
const naturals = new WeakMap();
export function landBeforeMissions(noise2D) {
  let f = naturals.get(noise2D);
  if (!f) {
    f = (x, z) => {
      const continent = noise2D(x * 0.0011, z * 0.0011);
      const n = noise2D(x * 0.01, z * 0.01) * 0.5 + 0.5 + noise2D(x * 0.05, z * 0.05) * 0.1;
      const highland = Math.max(0, noise2D(x * 0.0018, z * 0.0018) - HIGHLAND_THRESHOLD);
      const wild = 40 + n * 18 + highland * highland * HIGHLAND_AMP + wildRelief(noise2D, x, z, continent);
      // The last land before the shore reads as beach, so nothing is built at the water's edge.
      return continent < -0.3 ? Math.min(BEACH_BAND_TOP + 2, oceanGroundY(wild, n, continent)) : wild;
    };
    naturals.set(noise2D, f);
  }
  return f;
}

// THE WILD LANDS (World W1, DECISIONS 2026-12-13; Kevin: "immersive, expansive and never-ending, like a real world like
// Zelda"). The S4 tame plain above stays the HOME VALLEY: inside HOME_CALM_INNER of the Hearth and LAIR_CALM_INNER of
// the Blight Heart this term is exactly 0, so every column there keeps the height it had. Past them, mountain ranges and
// rolling foothills rise, so the far horizon has peaks to walk toward. Ranges sit inland (never straight out of the
// sea), on ridge lines of a low-frequency noise, so they read as chains with passes between, not as scattered bumps.
/** Metres from the Hearth: inside INNER the land is the home valley, by OUTER the wild lands are at full height. */
export const HOME_CALM_INNER = 500;
export const HOME_CALM_OUTER = 1000;
/** Metres from the Blight Heart: its arena stays the plain it was built on, ringed by the ranges. */
export const LAIR_CALM_INNER = 150;
export const LAIR_CALM_OUTER = 360;
/** The lair's site (world/blightHeart.js blightHeartSite: ceil(1024 / sqrt2) on each axis). Typed here, not imported,
 *  so the worker's height formula has no game imports; tests/world/worldShape.test.js pins the two equal. */
export const LAIR_SITE = Object.freeze({ x: 725, z: 725 });
/** Peak height a range adds at full ridge, metres; and the foothills' swell everywhere in the wild. */
export const RANGE_AMP = 128;
export const FOOTHILL_AMP = 18;

const smooth01 = (e0, e1, v) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The land round the Hearth: on the pad and the buildings' terraces the ground is half a cell over HEARTH_Y, so the
 * smooth surface (its ground + 0.5) meets their stone tops flush; out from them the ground eases to the land's own height
 * over HEARTH_BLEND metres, raising a dip and lowering a rise alike. Steps of cubes round the pad instead stand a metre
 * and more over smooth land beside them, a wall to a marcher (game/localPath.js STEP_UP).
 */
export function hearthGrade(land, worldX, worldZ) {
  const d = outpostDistance(worldX, worldZ);
  if (d >= HEARTH_BLEND) return land;
  const pad = HEARTH_Y + 0.5;
  return pad + (land - pad) * smooth01(0, HEARTH_BLEND, d);
}

/** How wild a column is, 0 in the home valley and the lair's arena, 1 far out. Pure geometry. */
export function wildness(worldX, worldZ) {
  const home = smooth01(HOME_CALM_INNER, HOME_CALM_OUTER, Math.hypot(worldX, worldZ));
  if (home === 0) return 0;
  return home * smooth01(LAIR_CALM_INNER, LAIR_CALM_OUTER, Math.hypot(worldX - LAIR_SITE.x, worldZ - LAIR_SITE.z));
}

// REGIONS (World W2; REVIEW:world-w1:regions). The home valley's climate changes every 200 m (its fields' frequency is
// 0.005), so past it a walk crossed a biome every 100 to 150 m and none read as a place of its own. Out in the wild the
// two fields run at REGION_FREQ, and a forest, a savanna or a snowfield is a region about a kilometre across (seed
// 12345, 8 km square: 960 m area-weighted, 105 m before; the biomes' shares within a point or two of before); a faint
// finer noise (EDGE_AMP at EDGE_FREQ) frays the borders so one region gives way to the next in tongues and islands tens
// of metres deep rather than along a smooth contour. The blend is the relief's wildness, so every home-valley and lair
// column keeps the climate, and the biome, it had (tests/world/regions.test.js).
export const REGION_FREQ = 0.0003;
export const EDGE_FREQ = 0.01;
export const EDGE_AMP = 0.03;

/** A column's moisture and temperature, each about 0 to 1: the home valley's fine fields blended into the wild's regions. */
export function climateFields(noise2D, worldX, worldZ) {
  const moisture = noise2D(worldX * 0.005, worldZ * 0.005) * 0.5 + 0.5;
  const temperature = noise2D((worldX + 500) * 0.005, (worldZ + 500) * 0.005) * 0.5 + 0.5;
  const wild = wildness(worldX, worldZ);
  if (wild === 0) return { moisture, temperature };
  const fray = noise2D(worldX * EDGE_FREQ - 811, worldZ * EDGE_FREQ + 433) * EDGE_AMP;
  const regionM = noise2D(worldX * REGION_FREQ + 4441, worldZ * REGION_FREQ - 2719) * 0.5 + 0.5 + fray;
  const regionT = noise2D(worldX * REGION_FREQ - 6151, worldZ * REGION_FREQ + 3389) * 0.5 + 0.5 - fray;
  return { moisture: moisture + (regionM - moisture) * wild, temperature: temperature + (regionT - temperature) * wild };
}

/** The relief the wild lands add to a column: 0 wherever wildness is 0, so the home valley's heights are untouched. */
export function wildRelief(noise2D, worldX, worldZ, continent) {
  const wild = wildness(worldX, worldZ);
  if (wild === 0) return 0;
  // Inland only: ranges fade out over the last stretch of continent before the shore ramp (oceanProfile.js -0.35).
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

// RIVERS (World W2; REVIEW:world-w1:rivers). A river runs where a low-frequency noise crosses zero, so it is a line that
// wanders for kilometres, never a dot, and the lines form a network of channels about a kilometre or two apart. Its
// bed sits RIVER_BED_DEPTH under the sea's own level, which makes every river the sea's water: the voxels fill it
// (oceanProfile.js seaFillsCell), a swimmer swims in it, the ocean plane covers it, and where a river meets the coast
// it simply joins the sea, with no water to keep level along a slope. The ground falls to the bed through a valley
// whose banks climb RIVER_BANK_RUN metres for each metre of height, so a lowland river lies in a shallow vale and a
// mountain river in a gorge, its walls steepened where they would otherwise run past the river's reach.
//
// Rivers are born in the high interior and widen toward the sea: they fade out where the continent noise rises past
// RIVER_SOURCE (the upstream valley runs on a little as a dry gully, its bed above the water), and their channel widens
// as the continent falls toward the coast. Like the ranges, they are wild-land only: inside the home valley and the
// lair's arena their strength is 0, so no column there changes (tests/world/rivers.test.js).
export const RIVER_FREQ = 0.00065;
/** Meander: the river line's coordinates are pushed about by this much (metres) of a finer noise. */
export const RIVER_MEANDER = 55;
export const RIVER_MEANDER_FREQ = 0.0035;
/** The sea's level (oceanProfile.js SEA_LEVEL), typed here so the height formula imports nothing; a test pins the two. */
export const RIVER_SEA_LEVEL = 28;
export const RIVER_BED_DEPTH = 3;
/** The bed's ground height: the bed's top cell is the floor of this, and the sea fills the cells above it. */
export const RIVER_BED_Y = RIVER_SEA_LEVEL - RIVER_BED_DEPTH + 0.5;
/** Half the water's width, metres: at a source, and where the river reaches the coast. */
export const RIVER_HALF_SOURCE = 4;
export const RIVER_HALF_MOUTH = 14;
/** Metres of bank, outward, for each metre the land stands over the bed. */
export const RIVER_BANK_RUN = 1.7;
/**
 * Strength from which a river is drawn as water where nothing reads its voxels (the far field, the ocean plane's reach):
 * a bed carved this far down lies under the sea's level wherever the land stands under about 75 m, so only the dry
 * gullies at the sources fall short of it.
 */
export const RIVER_WATER_STRENGTH = 0.95;
/** Continent levels: above RIVER_SOURCE no river; by RIVER_MOUTH (the shore ramp, oceanProfile.js) a river is widest. */
export const RIVER_SOURCE = 0.45;
export const RIVER_MOUTH = -0.35;
/** Past this |noise| no column is near enough a river to be carved: the early out that keeps most columns at one call. */
const RIVER_REACH = 0.4;

/**
 * A column's river: { dist (metres from the river's centre line, estimated), halfWidth (metres of water either side of
 * it), strength (0..1; 1 where the bed lies fully under the water), reach (metres from the line at which the river
 * stops being read, on the same estimate as dist), flowX / flowZ (the unit direction its water runs; the drawn water reads
 * it) }. Strength 0, dist and reach Infinity where none is near.
 */
export function riverAt(noise2D, worldX, worldZ, continent) {
  const none = { dist: Infinity, halfWidth: 0, strength: 0, reach: Infinity, flowX: 0, flowZ: 0 };
  const wild = wildness(worldX, worldZ);
  if (wild === 0) return none;
  const source = 1 - smooth01(RIVER_SOURCE - 0.2, RIVER_SOURCE, continent);
  const strength = smooth01(0.35, 0.8, wild) * source;
  if (strength === 0) return none;
  const line = (x, z) => {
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
export const RIVER_VALLEY_SHARE = 0.9;

/** How far (0..1) a column of height `land` falls toward the bed: all the way across the water, easing up the banks. */
export function riverCut(river, land) {
  // A column past RIVER_REACH is cut by nothing, so a valley wider than the reach would end in a wall as tall as what
  // it had cut away. The reach is |noise| over the same slope that measures dist, so the two compare in metres.
  const valley = Math.max(river.halfWidth + 1,
    Math.min(river.halfWidth + Math.max(1, land - RIVER_BED_Y) * RIVER_BANK_RUN, river.reach * RIVER_VALLEY_SHARE));
  return river.strength * (1 - smooth01(river.halfWidth, valley, river.dist));
}
