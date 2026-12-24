// The weather as it stands over the player this frame, for everything that shows it: the sky, the rain, the fog, the land.
// Written by render/weatherFront.js once a frame from game/weather.js's plan and the country the player stands in (rain
// falls as snow in the cold and as blown sand in the desert). No import but types: the boot chunk holds this and not the plan.
import type { Color } from 'three';
import type { Weather, WeatherKind } from '../game/weather.ts';
import type { ScriptFrame } from './colourScript.ts';

export interface SkyWeather extends Weather {
  snow: number; dust: number; wetness: number; cold: number; dry: number;
  /** A kind held in place of the plan (the lookbook, a test), or null. */
  held: WeatherKind | null;
  /** Counts the times it changed at once rather than in its own time, so the sky can be drawn anew with it. */
  leaps: number;
}
/**
 * Read it live. Beside the plan's own fields: `rain`, `snow` and `dust` are what falls here, 0 to 1; `wetness` is how wet
 * the open ground is, 0 dry to 1 streaming, rising in a minute of rain and drying over several; `cold` and `dry` say
 * whose country this is.
 */
export const skyWeather: SkyWeather = {
  kind: 'fair', storm: 0, cover: -0.24, deck: 0, anvil: 0, cirrus: 0.6, rain: 0, fog: 0, rainbow: 0, lightning: 0,
  snow: 0, dust: 0, wetness: 0, cold: 0, dry: 0,
  held: null,
  leaps: 0,
};

/** Whether it is a thunderstorm, and not only a grey sky or rain: its lightning comes down, and what waits for a storm wakes. */
export const thunders = (w = skyWeather) => w.lightning > 0.45;

/** The lightning of this moment (render/LightningDriver.jsx): where the last stroke came down, how bright it still is, and
 *  whether it was a bolt to the ground or only a flash inside far cloud (`sheet`). A new `id` is a new stroke. */
export const strikeNow = { id: 0, bolt: false, x: 0, z: 0, ground: 0, dist: 0, flash: 0, sheet: { x: 0, y: 0.1, z: 1, flash: 0 } };

/** The share of the light lost in each metre of fog, blown snow, blown sand and rain. */
export const hazeOf = (w: SkyWeather) => w.fog * 0.0085 + Math.max(0, w.snow - 0.35) * 0.0195 + w.dust * 0.013 + w.rain * 0.0006;

/** Fog, blown snow and blown sand on the hour's own air: `out` is render/colourScript.js's frame. Nothing changes in fair weather. */
export function weatherTheAir(out: ScriptFrame, w = skyWeather) {
  const mist = w.fog;
  const white = Math.max(0, w.snow - 0.35) * 1.5;
  const sand = w.dust;
  if (mist + white + sand + w.storm <= 0.001) return out;
  out.fog.density += hazeOf(w);
  const lum = (c: Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const pull = (c: Color, r: number, g: number, b: number, k: number) => { const y = lum(c); c.r += (r * y - c.r) * k; c.g += (g * y - c.g) * k; c.b += (b * y - c.b) * k; };
  // A closed sky takes the light out of the distance too, and turns it slate.
  const dull = Math.max(w.storm - 0.1, 0) * (1 - 0.5 * w.dust) * (1 - 0.35 * w.snow);
  for (const c of [out.fog.color, out.sky.horizon, out.sky.mid]) { pull(c, 0.86, 1, 1.16, dull * 0.6); c.multiplyScalar(1 - 0.62 * dull); }
  const pale = Math.min(1, mist * 0.55 + white * 0.8);
  for (const c of [out.fog.color, out.sky.horizon]) { pull(c, 0.98, 1, 1.05, pale); pull(c, 1.5, 0.92, 0.38, sand * 0.94); c.multiplyScalar(1 - 0.22 * sand); }
  pull(out.sky.mid, 0.98, 1, 1.05, white * 0.7); pull(out.sky.mid, 1.36, 0.94, 0.54, sand * 0.8);
  pull(out.sky.top, 1.25, 0.97, 0.65, sand * 0.55);
  return out;
}
