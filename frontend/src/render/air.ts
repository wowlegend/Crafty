// air.js: the air between the eye and the land, for the hour and the weather. Land takes on the sky's colour with
// distance, blue first, so each range of hills stands lighter and bluer than the one before it; toward the sun the air is
// warm; and mist lies in the low ground round dawn, dusk and night. render/heightFogNode.js draws it over everything the world
// pass fogs. Pure: one sky frame (render/mood.js) and the weather in, numbers out.
import { lawHere } from '../world/climate.ts';
import * as THREE from 'three';
import type { SkyFrame } from './mood.ts';
import { hazeOf, skyWeather } from './skyWeather.ts';
import { countryNow } from './countryAir.ts';
import { seaNow } from './seaOfMist.ts';
import { makeBreak, stormBreak } from './stormBreak.ts';

/** One number for each of HOURS. */
type ByHour = readonly [night: number, horizon: number, golden: number, day: number];
/** Metres over which clear air hides all but a third of what lies behind it, by the sun's height: night, the sun on the
 *  horizon, golden hour, full day. */
export const CLEAR: ByHour = [1400, 1400, 1700, 2700];
/** How much of the mist's full thickness (MIST_FULL) lies there at the same hours, sunrise and sunset. */
export const MIST_DAWN: ByHour = [0.42, 1, 0.55, 0.015];
export const MIST_DUSK: ByHour = [0.42, 0.7, 0.22, 0.015];
/** The sine of the sun's height at those hours, as a share of its noon height. */
const HOURS: ByHour = [-0.3, 0.02, 0.2, 0.5];
/** How many times the mist of a dawn lies in the low ground in a fog. */
const FOG_LIES = 2;
/** The mist's extinction a metre at its floor, the floor's height, and the metres over which it thins by two thirds. */
export const MIST_FULL = 0.0075;
export const MIST_FLOOR = 29;
export const MIST_RISE = 10;
/** Metres up over which the clear air's haze thins by two thirds: it lies on the low land, and a peak stands out of it. */
export const HAZE_RISE = 90;
/** The channels' share of the clear air's extinction: blue scatters first. */
export const AIR_BETA: readonly [r: number, g: number, b: number] = [0.78, 1, 1.3];
/** Metres of visibility a storm and a boss's sky leave of the clear air. */
const STORM_CLEAR = 620;
const BOSS_CLEAR = 48;
/** And the sea that stands over the land (world/law.ts). */
const SEA_CLEAR = 125;

const pick = (values: ByHour, s: number) => {
  let i = 0;
  while (i < HOURS.length - 2 && s > HOURS[i + 1]) i += 1;
  const t = Math.min(1, Math.max(0, (s - HOURS[i]) / (HOURS[i + 1] - HOURS[i])));
  return values[i] + (values[i + 1] - values[i]) * t * t * (3 - 2 * t);
};

export const makeAir = () => ({ clear: CLEAR[3], low: 1, shut: 0, breath: 0, mist: 0, color: new THREE.Color(), leeward: new THREE.Color(), sunward: new THREE.Color(), mistColor: new THREE.Color(), warmth: 0, floor: MIST_FLOOR, sunDir: new THREE.Vector3(0, 1, 0) });

export type Air = ReturnType<typeof makeAir>;

const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/** What whirls round the eye itself in the wall of a storm that walks (missions/secrets/GyreView.tsx): how thick, 0 to 1, and its colour. */
export const gale = { much: 0, tint: new THREE.Color() };
/** The same of the snowstorm that a story brings (missions/pup/scene.tsx). */
export const whiteout = { much: 0, tint: new THREE.Color('#D3E1F4') };
const GALE_CLEAR = 17;

/** The air for sky frame `f` under `mood` (0 fair, 1 a full storm, 2 a boss's sky) and the weather, into `out`. */
export function airOf(f: Pick<SkyFrame, 'daylight' | 'sunDir' | 'moonDir' | 'sunColor' | 'storm' | 'skyHorizon' | 'fog' | 'glowColor' | 'glowStrength' | 'skyMid'>, mood: number, out: Air, weather = skyWeather, country = countryNow, sea = seaNow) {
  const s = f.sunDir[1] / 0.53; // the sun stands about 32 degrees up at noon (render/sunArc.js)
  const boss = Math.min(1, Math.max(0, mood - 1)), storm = f.storm;
  const rising = f.sunDir[0] * RISE[0] + f.sunDir[2] * RISE[1] > 0;
  const thin = 1 / pick(CLEAR, s), blown = whiteout.much > gale.much ? whiteout : gale;
  // A wet country's breath hangs under its crowns: whoever stands high over it looks at its roof through clear air.
  const over = Math.min(1, Math.max(0, (sea.eye - country.floor - 8) / 40));
  // It goes up a slope with the walker and stays behind under a summit, or all the land below would lie in it.
  const valley = Math.max(MIST_FLOOR, country.valley), slope = Math.max(0, country.floor - valley), left = THREE.MathUtils.smoothstep(slope, 20, 75);
  const breath = country.thick * (1 - Math.max(0.95 * over, 0.9 * left));
  // A storm's reach already holds its rain; fog, a blizzard and a dust storm close in further than that.
  out.shut = Math.max(storm / STORM_CLEAR, hazeOf(weather)) * (1 - boss) + (1 / BOSS_CLEAR) * boss + blown.much / GALE_CLEAR;
  if (lawHere() === 'deep') out.shut += 1 / SEA_CLEAR; // it is water one looks through
  out.clear = 1 / (thin + breath * (1 - boss) + out.shut);
  out.low = thin * out.clear; out.breath = breath * (1 - boss);
  const hour = pick(rising ? MIST_DAWN : MIST_DUSK, s);
  const damp = country.mist * (1 - left);
  out.mist = MIST_FULL * (hour + damp * (0.5 + 0.5 * hour)) * (1 - boss) * (1 + storm * 0.5) * (lawHere() === 'mirror' || lawHere() === 'wind' || lawHere() === 'deep' ? 0.12 : 1); // nothing hides the half of the sky that lies below, and no mist lies in a great wind
  out.mist += MIST_FULL * FOG_LIES * weather.fog * (1 - boss) * (1 - storm); // and a fog is thickest in the low ground: crowns and hilltops stand out of it
  // The hour's mist lies in the valley round the eye; what a wet country breathes out hangs where one stands, up a slope as well.
  out.floor = valley + slope * Math.min(1, damp / (damp + hour + 0.001));
  // Under a sea of cloud one stands in the thick of it, and it thins toward the light.
  const sunk = sea.under * (1 - boss);
  if (sunk > 0) { out.mist += MIST_FULL * 2.2 * sunk; out.floor += (sea.eye - out.floor) * sunk; }
  // By day the sky's palest band lies along the horizon; the air over the land is lit by the blue above it, or hills go to milk;
  // by night still more of it, or they stand paler than the sky behind them.
  // In a fog, a blizzard or a dust storm milk is what it is: no blue reaches the ground through it.
  const closed = Math.min(1, hazeOf(weather) / 0.006) * (1 - storm);
  out.color.copy(f.skyHorizon).lerp(f.skyMid, (0.62 - 0.2 * f.daylight * (1 - storm)) * (1 - closed)).lerp(f.fog, boss);
  // A storm's rain hangs dark before the light at its end.
  const gap = stormBreak(f, weather, boss, _gap);
  gap.much *= 1 - blown.much; // nobody sees out of a whiteout
  out.color.multiplyScalar(1 - 0.42 * gap.much);
  if (blown.much) out.color.lerp(_gale.copy(blown.tint).multiplyScalar(lum(out.color)), blown.much);
  // The glow round the sun is the sky's own (render/colourScript.js glow), laid over the horizon's colour.
  out.warmth = Math.min(1, f.glowStrength * 1.5) * (1 - storm * 0.8) * (1 - blown.much);
  out.sunward.copy(f.glowColor).lerp(out.color, 0.25);
  // Away from a low sun the air holds the sky's own blue and violet, not the sunset's gold.
  out.leeward.copy(out.color).lerp(f.skyMid, 0.6 * out.warmth);
  // Mist is lit by the whole sky: paler and less blue than the air, never brighter than the horizon behind it.
  const y = lum(out.color);
  out.mistColor.setRGB(y, y, y).lerp(out.color, 0.72).multiplyScalar(0.96);
  out.sunDir.set(f.sunDir[0], Math.max(0, f.sunDir[1]), f.sunDir[2]).normalize();
  // And is lit from there.
  if (gap.much > 0) {
    out.sunDir.lerp(_way.set(gap.x, 0.05, gap.z), gap.much).normalize();
    out.warmth += (0.8 - out.warmth) * gap.much;
    out.sunward.lerp(_dim.copy(gap.color).multiplyScalar(0.32), gap.much);
  }
  return out;
}
const _gale = new THREE.Color(), _way = new THREE.Vector3(), _dim = new THREE.Color(), _gap = makeBreak();
/** The compass side the sun rises on, as (x, z): a quarter turn from its noon bearing (render/mood.js sunPos). */
const RISE: readonly [x: number, z: number] = [-52, 55];
