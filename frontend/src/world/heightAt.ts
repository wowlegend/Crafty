// heightAt.ts: how high the ground is, for the terrain worker that builds it and for the page that stands things on it: one formula, so that
// the two cannot part. Pure: callers pass the `noise2D` of the world's seed (worldNoise.ts).

import { HEARTH_Y, HEARTH_BLEND, outpostDistance, ringAhead, RING_BLEND } from './homeAnchor.ts';
import { HOME_RING, RING_AHEAD } from './hubLayout.ts';
import { landmarkGrade, type Asker } from './landmarkGrade.ts';
import { BEACH_BAND_TOP, SEA_LEVEL, oceanGroundY } from './oceanProfile.ts';
import { keepOffSea, missionGrade, missionHold } from '../missions/sites.ts';
import { climateFields, REGION_FREQ, wildness, LAIR_SITE, type Way } from './wilds.ts';
import { smoothstep } from '../utils/maths.ts';
import { SEA_APART, seaAt, seaColumn, seaKeepsClear, seaPlace, coastColumn, coastContinent, type SeaColumn } from '../sea/seaColumn.ts';
import { BLOCK_ID, type BlockId } from './blockIds.ts';
import { bend, lawAt, sunkBy, wornTo } from './law.ts';
import { bedded, carvedRelief, riverWall } from './carve.ts';
import { stackAt, stackHere } from './seaStacks.ts';
import { WAVE_REACH, waveClears, waveIn, type Wave } from './standingWave.ts';
import { fieldAt, RICE, terraceNear, terracesWithin, type Asked as FieldsAsk } from './terraces.ts';
import { pickBiome } from './biomeTable.ts';
import { isCarved, isFrozen, isStacked, isTerraced, type LandAt, type Noise } from './worldNoise.ts';

export { wildness, HOME_CALM_INNER, LAIR_CALM_INNER, LAIR_SITE } from './wilds.ts';

keepOffSea((noise2D, landAt) => { const { x, z } = seaPlace(noise2D, landAt); return { x, z, apart: SEA_APART }; });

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
/** The warm country lies toward the pirate cove, whose palms want it. */
function warmWay(noise2D: Noise) {
  let warm = warmWays.get(noise2D);
  if (!warm) {
    const { x, z } = seaPlace(noise2D, landBeforeMissions(noise2D)), far = Math.hypot(x, z);
    warmWays.set(noise2D, warm = { x: x / far, z: z / far });
  }
  return warm;
}
/** A column's moisture and temperature, each about 0 to 1. */
export const climateAt = (noise2D: Noise, worldX: number, worldZ: number) => bend(lawAt(noise2D), climateFields(noise2D, worldX, worldZ, warmWay(noise2D)));

/** The climate fields and the base surface height of a world column. */
export function computeHeight(noise2D: Noise, worldX: number, worldZ: number): LandColumn {
  const landAt = landBeforeMissions(noise2D);
  const sea = seaAt(noise2D, worldX, worldZ, landAt); // the pirate sea's column, or null (nearly everywhere)
  if (sea !== null && sea.open) return bend(lawAt(noise2D), seaColumn(sea, heightNoise(noise2D, worldX, worldZ)));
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
      sea: (x, z) => seaKeepsClear(noise2D, Math.floor(x), Math.floor(z), landAt) || fieldsAbout(noise2D, x, z) !== null,
      held: (x, z) => missionHold(noise2D, x, z, landAt),
    };
    askers.set(noise2D, a);
  }
  return a;
}

/** Whether something else has a place, for what comes after all that (standingWave.ts, terraces.ts): the pirates' sea, a mission, the lair, a river. */
const taken = (noise2D: Noise, land: LandAt) => (x: number, z: number) => seaAt(noise2D, Math.round(x), Math.round(z), land) !== null || missionHold(noise2D, x, z, land) > 0 || Math.hypot(x - LAIR_SITE.x, z - LAIR_SITE.z) < 260
  || riverAt(noise2D, x, z, noise2D(x * 0.0011, z * 0.0011)).strength > 0;
/** Where the wave that never fell (standingWave.ts) has its place in a land, whatever law the land is under, if there is one. In a world that was made since there was one the rocks of the sea give way to it. */
const waves = new WeakMap<Noise, Wave | null>();
function waveSpot(noise2D: Noise): Wave | null {
  let w = waves.get(noise2D);
  if (w === undefined) {
    const land = landBeforeMissions(noise2D), rocks = !isFrozen(noise2D);
    waves.set(noise2D, w = waveIn(noise2D, { land: rocks ? (x, z) => { const c = computeHeight(noise2D, x, z); return oceanGroundY(c.baseHeight, c.n, c.continent); } : land, keeps: taken(noise2D, land), rocks }));
  }
  return w;
}
/** It itself: at home alone, for it was this land's fire that it rose against. */
export const waveOf = (noise2D: Noise): Wave | null => (lawAt(noise2D) === 'none' ? waveSpot(noise2D) : null);
// And what the rocks in the sea keep clear of (seaStacks.ts).
const seas = new WeakMap<Noise, Asker['sea']>();
function seaOf(noise2D: Noise): Asker['sea'] {
  let keeps = seas.get(noise2D);
  if (!keeps) {
    const { sea } = naturalsOf(noise2D);
    seas.set(noise2D, keeps = isFrozen(noise2D) ? (x, z) => { const w = waveOf(noise2D); return sea(x, z) || (w !== null && waveClears(w, x, z)); } : sea);
  }
  return keeps;
}

// And what a hillside of fields asks of the land (terraces.ts): the same in every season the world is under.
const slopes = new WeakMap<Noise, FieldsAsk>(), GREEN: ReadonlySet<string> = new Set(['forest', 'plains', 'meadow', 'jungle']);
function slopesOf(noise2D: Noise): FieldsAsk {
  let a = slopes.get(noise2D);
  if (!a) {
    const land = landBeforeMissions(noise2D), held = taken(noise2D, land), wave = isFrozen(noise2D) ? waveSpot(noise2D) : null; // in a world from before the wave looks for room among what stands, the fields too
    slopes.set(noise2D, a = {
      land,
      keeps: (x, z) => (wave !== null && Math.hypot(x - wave.x, z - wave.z) < WAVE_REACH) || held(x, z),
      mild: (x, z) => { const { moisture, temperature } = climateFields(noise2D, x, z, warmWay(noise2D)); return GREEN.has(pickBiome(temperature, moisture, 0.2).name); },
    });
  }
  return a;
}
/** Whether a world has such fields: none where the sea has come up over them or the land is a floor of salt (law.ts). */
const sown = (noise2D: Noise) => isTerraced(noise2D) && lawAt(noise2D) !== 'flood' && lawAt(noise2D) !== 'mirror';
/** The fields whose slope (x, z) lies on, or null. */
export const fieldsAbout = (noise2D: Noise, x: number, z: number) => (sown(noise2D) ? terraceNear(noise2D, x, z, slopesOf(noise2D)) : null);
/** All of them within `m` metres. */
export const fieldsWithin = (noise2D: Noise, x: number, z: number, m: number) => (sown(noise2D) ? terracesWithin(noise2D, x, z, m, slopesOf(noise2D)) : []);

/** The same column before the land is eased level under a landmark (world/landmarkGrade.js). */
function naturalHeight(noise2D: Noise, worldX: number, worldZ: number, landAt: LandAt, sea: SeaColumn | null): LandColumn {
  // W2-T7 de-island (2026-06-17): continent frequency lowered 0.002 -> 0.0011 so landmasses are larger
  // (lower freq = broader continents), paired with OCEAN_CONTINENT_THRESHOLD -0.15 -> -0.35 in
  // oceanProfile.ts. This only enlarges the continent footprint; the base SURFACE height uses the
  // 0.01/0.05/0.0018 octaves below, so the origin grade is unchanged (still ~y49). Measured (seed
  // 12345): nearest deep water moved 27m -> 98m, so spawn reads continent, not a tiny island.
  let continent = noise2D(worldX * 0.0011, worldZ * 0.0011);
  if (sea !== null) continent = coastContinent(sea, continent);
  const { moisture, temperature } = climateAt(noise2D, worldX, worldZ);
  const n = heightNoise(noise2D, worldX, worldZ);

  const highland = Math.max(0, noise2D(worldX * 0.0018, worldZ * 0.0018) - HIGHLAND_THRESHOLD);
  const wild = wornTo(noise2D, worldX, worldZ, sunkMarsh(noise2D, worldX, worldZ, continent, 40 - sunkBy(noise2D, worldX, worldZ) + n * 18 + highland * highland * HIGHLAND_AMP + wildRelief(noise2D, worldX, worldZ, continent)));
  const land = missionGrade(noise2D, hearthGrade(wild, worldX, worldZ), worldX, worldZ, landAt);
  const river = riverAt(noise2D, worldX, worldZ, continent);
  const share = river.strength > 0 && land > RIVER_BED_Y && lawAt(noise2D) !== 'mirror' ? riverCut(river, land) : 0, cut = land - (land - RIVER_BED_Y) * share;
  let baseHeight = cut;
  if (isCarved(noise2D)) {
    const far = wildness(worldX, worldZ), side = 4 * share * (1 - share);
    baseHeight = bedded(noise2D, worldX, worldZ, cut + riverWall(noise2D, worldX, worldZ, far, side, land - RIVER_BED_Y), far, side);
  }

  if (sea === null && isStacked(noise2D) && stackAt(noise2D, worldX, worldZ, continent, seaOf(noise2D))) {
    ({ continent } = stackHere);
    if (stackHere.rock) baseHeight = stackHere.ground;
  }

  let block: BlockId = 0;
  const fields = sea === null ? fieldsAbout(noise2D, worldX, worldZ) : null;
  if (fields) {
    const { y, water, way, kind } = fieldAt(noise2D, fields, worldX, worldZ, baseHeight);
    baseHeight = y;
    if (way > 0.5 || (water && kind !== RICE)) block = BLOCK_ID.dirt;
  }

  const own: LandColumn = { continent, moisture, temperature, n, baseHeight, river, block };
  return sea !== null ? bend(lawAt(noise2D), coastColumn(sea, noise2D, worldX, worldZ, own)) : own;
}

/** The plain's own swell at a column, about 0 to 1. */
const heightNoise = (noise2D: Noise, x: number, z: number) => noise2D(x * 0.01, z * 0.01) * 0.5 + 0.5 + noise2D(x * 0.05, z * 0.05) * 0.1;

// A column's ground height with no mission's land laid in and no pirate sea, for missions/sites.ts and sea/seaSite.js to
// choose their places by: the seabed where the column is sea, so a site keeps off the water. One closure a noise, so the
// hot path above makes none.
const naturals = new WeakMap<Noise, LandAt>();
export function landBeforeMissions(noise2D: Noise): LandAt {
  let f = naturals.get(noise2D);
  if (!f) {
    f = (x, z) => {
      const continent = noise2D(x * 0.0011, z * 0.0011);
      const n = heightNoise(noise2D, x, z);
      const highland = Math.max(0, noise2D(x * 0.0018, z * 0.0018) - HIGHLAND_THRESHOLD);
      const wild = sunkMarsh(noise2D, x, z, continent, 40 + n * 18 + highland * highland * HIGHLAND_AMP + wildRelief(noise2D, x, z, continent));
      // The last land before the shore reads as beach, so nothing is built at the water's edge.
      if (continent < -0.3) return Math.min(BEACH_BAND_TOP + 2, oceanGroundY(wild, n, continent));
      return isCarved(noise2D) ? bedded(noise2D, x, z, wild, wildness(x, z)) : wild;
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
/** Peak height a range adds at full ridge, metres; and the foothills' swell everywhere in the wild. */
export const RANGE_AMP = 128;
export const FOOTHILL_AMP = 18;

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
  const y = d >= HEARTH_BLEND ? land : pad + (land - pad) * smoothstep(0, HEARTH_BLEND, d);
  if (ring === null || ahead) return y;
  const out = Math.hypot(worldX + 0.5 - ring.x, worldZ + 0.5 - ring.z) - HOME_RING.level, level = ring.y - RING_AHEAD.over;
  return out >= RING_BLEND ? y : level + (y - level) * smoothstep(0, RING_BLEND, Math.max(0, out));
}

/** The relief the wild lands add to a column: 0 wherever wildness is 0, so the home valley's heights are untouched. */
export function wildRelief(noise2D: Noise, worldX: number, worldZ: number, continent: number) {
  const wild = wildness(worldX, worldZ);
  if (wild === 0) return 0;
  // Inland only: ranges fade out over the last stretch of continent before the shore ramp (oceanProfile.ts -0.35).
  const inland = smoothstep(-0.3, 0.05, continent);
  if (inland === 0) return 0;
  if (isCarved(noise2D)) return wild * inland * carvedRelief(noise2D, worldX, worldZ);
  // Where massifs stand: about a third of the land, in blobs a kilometre or two across.
  const massif = smoothstep(0.0, 0.5, noise2D(worldX * 0.00045 + 7919, worldZ * 0.00045 - 3571));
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

// MARSHES. A swamp stood as high and dry as any meadow. In a carved world its heart lies at the sea's own level: hummocks a metre or three over
// the water with still pools and winding leads between them, reached down a long slope from the land about it. The hills in it stay, as islands.
/** Ground height in a marsh, metres over the sea on the whole, and how much its hummocks and pools rise and fall about that. */
const MARSH_OVER = 0.6, HUMMOCK_M = 2;
function sunkMarsh(noise2D: Noise, x: number, z: number, continent: number, land: number) {
  if (continent > 0.1 || land > 95 || !isCarved(noise2D)) return land;
  const wild = wildness(x, z);
  if (wild < 0.35) return land;
  // The climate without the frayed edge that its biomes have: a border may break into tongues, a slope may not.
  const wet = noise2D(x * REGION_FREQ + 4441, z * REGION_FREQ - 2719) * 0.5 + 0.5, warm = noise2D(x * REGION_FREQ - 6151, z * REGION_FREQ + 3389) * 0.5 + 0.5;
  const k = smoothstep(0.65, 0.735, wet) * smoothstep(0.39, 0.455, warm) * (1 - smoothstep(0.665, 0.73, warm)) * (1 - smoothstep(-0.13, 0.1, continent)) * smoothstep(0.35, 0.85, wild) * (1 - smoothstep(62, 95, land));
  if (k === 0) return land;
  const swell = noise2D(x * 0.016 + 731, z * 0.016 - 419) + noise2D(x * 0.047 - 87, z * 0.047 + 233) * 0.6;
  return land + (SEA_LEVEL + MARSH_OVER + swell * HUMMOCK_M - land) * k;
}

// RIVERS (World W2; REVIEW:world-w1:rivers). A river runs where a low-frequency noise crosses zero, so it is a line that
// wanders for kilometres, never a dot, and the lines form a network of channels about a kilometre or two apart. Its
// bed sits RIVER_BED_DEPTH under the sea's own level, which makes every river the sea's water: the voxels fill it
// (oceanProfile.ts seaFillsCell), a swimmer swims in it, the ocean plane covers it, and where a river meets the coast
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
export const RIVER_BED_DEPTH = 3;
/** The bed's ground height: the bed's top cell is the floor of this, and the sea fills the cells above it. */
export const RIVER_BED_Y = SEA_LEVEL - RIVER_BED_DEPTH + 0.5;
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
/** Continent levels: above RIVER_SOURCE no river; by RIVER_MOUTH (the shore ramp, oceanProfile.ts) a river is widest. */
export const RIVER_SOURCE = 0.45;
export const RIVER_MOUTH = -0.35;
/** Past this |noise| no column is near enough a river to be carved: the early out that keeps most columns at one call. */
const RIVER_REACH = 0.4;

export function riverAt(noise2D: Noise, worldX: number, worldZ: number, continent: number): River {
  const none = { dist: Infinity, halfWidth: 0, strength: 0, reach: Infinity, flowX: 0, flowZ: 0 };
  const wild = wildness(worldX, worldZ);
  if (wild === 0) return none;
  const source = 1 - smoothstep(RIVER_SOURCE - 0.2, RIVER_SOURCE, continent);
  const strength = smoothstep(0.35, 0.8, wild) * source;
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
  const mouth = smoothstep(RIVER_SOURCE, RIVER_MOUTH, continent);
  const halfWidth = (RIVER_HALF_SOURCE + (RIVER_HALF_MOUTH - RIVER_HALF_SOURCE) * mouth) * strength;
  // Along the line with the noise's high ground on one hand, so the whole length runs one way and never turns on itself.
  return { dist, halfWidth, strength, reach: RIVER_REACH / g, flowX: -gz / g, flowZ: gx / g };
}

/** Share of the reach a valley may span: its banks reach the land's own height before the early out drops the river. */
export const RIVER_VALLEY_SHARE = 0.9;

/** How far (0..1) a column of height `land` falls toward the bed: all the way across the water, easing up the banks. */
export function riverCut(river: River, land: number) {
  // A column past RIVER_REACH is cut by nothing, so a valley wider than the reach would end in a wall as tall as what
  // it had cut away. The reach is |noise| over the same slope that measures dist, so the two compare in metres.
  const valley = Math.max(river.halfWidth + 1,
    Math.min(river.halfWidth + Math.max(1, land - RIVER_BED_Y) * RIVER_BANK_RUN, river.reach * RIVER_VALLEY_SHARE));
  return river.strength * (1 - smoothstep(river.halfWidth, valley, river.dist));
}
