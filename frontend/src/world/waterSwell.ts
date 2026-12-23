// waterSwell.ts — the swell of the drawn water (render/waterNodes.js), as data and as sums on the page, so what floats
// (world/seaFace.ts) rides the very waves the shader draws.
import { WIND_DIR } from '../render/wind.js';
import { landBeforeMissions } from './heightAt.js';
import { seaAt } from '../sea/seaColumn.js';

type Noise = (x: number, z: number) => number;

/** Degrees off the wind, wavelength, height, a share of the open sea's. Deep-water speed, slowed for the eye. */
export const SWELL = [[-14, 41, 0.34], [21, 26, 0.23], [-38, 16.5, 0.14], [47, 10.3, 0.07]].map(([deg, wl, amp]) => {
  const a = Math.atan2(WIND_DIR[1], WIND_DIR[0]) + (deg * Math.PI) / 180;
  const k = (Math.PI * 2) / wl;
  return { nx: Math.cos(a), nz: Math.sin(a), k, amp, rate: -Math.sqrt(9.81 * k) * 0.62 };
});
/** The swell stands whole by this many metres of water, and on a pond it is this share of the sea's. */
export const SWELL_DEPTH = [0.4, 7] as const;
export const POND_SWELL = 0.1;
/** A full storm adds this much of it again. */
export const STORM_SWELL = 1.6;

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * How much of a sea the water at a column is, 0 a pond to 1 open water. The continent noise falls further the wider the
 * basin, so a small lake never reaches 1 and lies calm; the pirate sea (sea/seaColumn.js) opens out from its own shore.
 */
export function seanessAt(noise2D: Noise, x: number, z: number, continent = noise2D(x * 0.0011, z * 0.0011)) {
  const own = smooth(-0.36, -0.62, continent), sea = seaAt(noise2D, Math.floor(x), Math.floor(z), landBeforeMissions(noise2D));
  return sea ? Math.max(continent < -0.36 && !sea.open ? own : 0, smooth(-4, -70, sea.shore)) : own;
}

/** How high the swell runs over (x, z) in `depth` metres of water, as render/waterNodes.js swellHeight has it. */
export function swellShare(noise2D: Noise, x: number, z: number, depth: number, storm: number) {
  return (POND_SWELL + (1 - POND_SWELL) * seanessAt(noise2D, x, z)) * smooth(SWELL_DEPTH[0], SWELL_DEPTH[1], depth) * (1 + STORM_SWELL * storm);
}
