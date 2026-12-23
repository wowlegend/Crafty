// wilds.ts — how wild a world column is, and its climate. The home valley round the Hearth and the lair's arena are calm;
// past them the wild lands' ranges, rivers and climate regions come in (world/heightAt.js shapes the land with these; the
// pirate sea is placed by them, src/sea/). Pure: the caller passes its own seeded `noise2D`.

import type { Flat } from '../types/place.ts';
import type { Noise } from './worldNoise.ts';

/** Metres from the Hearth: inside INNER the land is the home valley, by OUTER the wild lands are at full height. */
export const HOME_CALM_INNER = 500;
export const HOME_CALM_OUTER = 1000;
/** Metres from the Blight Heart: its arena stays the plain it was built on, ringed by the ranges. */
export const LAIR_CALM_INNER = 150;
export const LAIR_CALM_OUTER = 360;
/** The lair's site (world/blightHeart.js blightHeartSite: ceil(1024 / sqrt2) on each axis). Typed here, not imported,
 *  so the worker's height formula has no game imports; tests/world/worldShape.test.js pins the two equal. */
export const LAIR_SITE: Readonly<Flat> = { x: 725, z: 725 };

/** 0 at e0, 1 at e1, eased at both ends. */
export const smooth01 = (e0: number, e1: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** How wild a column is, 0 in the home valley and the lair's arena, 1 far out. Pure geometry. */
export function wildness(worldX: number, worldZ: number) {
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
export function climateFields(noise2D: Noise, worldX: number, worldZ: number) {
  const moisture = noise2D(worldX * 0.005, worldZ * 0.005) * 0.5 + 0.5;
  const temperature = noise2D((worldX + 500) * 0.005, (worldZ + 500) * 0.005) * 0.5 + 0.5;
  const wild = wildness(worldX, worldZ);
  if (wild === 0) return { moisture, temperature };
  const fray = noise2D(worldX * EDGE_FREQ - 811, worldZ * EDGE_FREQ + 433) * EDGE_AMP;
  const regionM = noise2D(worldX * REGION_FREQ + 4441, worldZ * REGION_FREQ - 2719) * 0.5 + 0.5 + fray;
  const regionT = noise2D(worldX * REGION_FREQ - 6151, worldZ * REGION_FREQ + 3389) * 0.5 + 0.5 - fray;
  return { moisture: moisture + (regionM - moisture) * wild, temperature: temperature + (regionT - temperature) * wild };
}
