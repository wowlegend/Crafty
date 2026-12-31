// wilds.ts: how wild a world column is, and its climate. The home valley round the Hearth and the lair's arena are calm;
// past them the wild lands' ranges, rivers and climate regions come in (world/heightAt.ts shapes the land with these; the
// pirate sea is placed by them, src/sea/). Pure: the caller passes its own seeded `noise2D`.

import type { Flat } from '../types/place.ts';
import type { Noise } from './worldNoise.ts';
import { smoothstep } from '../utils/maths.ts';

/** Metres from the Hearth: inside INNER the land is the home valley, by OUTER the wild lands are at full height. */
export const HOME_CALM_INNER = 500;
export const HOME_CALM_OUTER = 1000;
/** Metres from the Blight Heart: its arena stays the plain it was built on, ringed by the ranges. */
export const LAIR_CALM_INNER = 150;
export const LAIR_CALM_OUTER = 360;
/** Where the dragon is (world/blightHeart.ts blightHeartSite), typed here so that the worker's height formula brings no game with
 *  it; tests/world/land-shape.test.js holds the two equal. */
export const LAIR_SITE: Readonly<Flat> = { x: 725, z: 725 };

/** How wild a column is, 0 in the home valley and the lair's arena, 1 far out. Pure geometry. */
export function wildness(worldX: number, worldZ: number) {
  if (worldX === askedX && worldZ === askedZ) return answer;
  askedX = worldX; askedZ = worldZ;
  const home = smoothstep(HOME_CALM_INNER, HOME_CALM_OUTER, Math.hypot(worldX, worldZ));
  return answer = home === 0 ? 0 : home * smoothstep(LAIR_CALM_INNER, LAIR_CALM_OUTER, Math.hypot(worldX - LAIR_SITE.x, worldZ - LAIR_SITE.z));
}
let askedX = NaN, askedZ = NaN, answer = 0; // half a dozen parts of one column's height ask it in turn

// Regions. A walk that crosses a biome every hundred metres is a walk through a patchwork, and none of it reads as a place.
// In the home valley the climate is a compass (homeClimate): the pirate cove lies in the warm country, the snow stands behind
// the village on the other side, one hand is wet and the other dry, and the Hearth is in the green between them. Out in the
// wild two slow fields take over (REGION_FREQ) and a forest, a savanna or a snowfield is about a kilometre across; a faint
// finer noise (EDGE_AMP at EDGE_FREQ) frays the borders into tongues tens of metres deep.
export const REGION_FREQ = 0.0003;
export const EDGE_FREQ = 0.01;
export const EDGE_AMP = 0.03;
/** How far the home valley's climate leans at its rim, and how much its borders wander. */
const LEAN = 0.4, BEND = 0.12;

/** A direction on the ground, one metre long. */
export type Way = Readonly<Flat>;

/** The home valley's climate at a column, `warm` pointing from the Hearth to the warm country. */
function homeClimate(noise2D: Noise, x: number, z: number, warm: Way) {
  const lean = (along: number) => Math.sign(along) * smoothstep(0, HOME_CALM_INNER, Math.abs(along)) * LEAN;
  const bend = (salt: number) => (noise2D(x * 0.0035 + salt, z * 0.0035 - salt) + noise2D(x * 0.009 - salt, z * 0.009 + salt) * 0.2) * BEND;
  const calm = smoothstep(40, 160, Math.hypot(x, z)); // no border runs through the village
  return {
    temperature: 0.52 + lean(x * warm.x + z * warm.z) + bend(311) * calm,
    moisture: 0.5 + lean(x * -warm.z + z * warm.x) + bend(877) * 2 * calm,
  };
}

/** A column's moisture and temperature, each about 0 to 1: the home valley's compass blended into the wild's regions. */
export function climateFields(noise2D: Noise, worldX: number, worldZ: number, warm: Way) {
  const wild = wildness(worldX, worldZ);
  const fray = noise2D(worldX * EDGE_FREQ - 811, worldZ * EDGE_FREQ + 433) * EDGE_AMP;
  const home = wild < 1 ? homeClimate(noise2D, worldX, worldZ, warm) : { moisture: 0, temperature: 0 };
  const moisture = home.moisture + fray, temperature = home.temperature - fray;
  if (wild === 0) return { moisture, temperature };
  const regionM = noise2D(worldX * REGION_FREQ + 4441, worldZ * REGION_FREQ - 2719) * 0.5 + 0.5 + fray;
  const regionT = noise2D(worldX * REGION_FREQ - 6151, worldZ * REGION_FREQ + 3389) * 0.5 + 0.5 - fray;
  return { moisture: moisture + (regionM - moisture) * wild, temperature: temperature + (regionT - temperature) * wild };
}
