// The weather as it stands over the player this frame, for everything that shows it: the sky, the rain, the fog, the land.
// Written by render/skyDriver.js once a frame from game/weather.js's plan and the country the player stands in (rain falls
// as snow in the cold and as blown sand in the desert). No three import: the boot chunk and tests may read it.
import { WEATHER, WEATHER_FIELDS, weatherAt } from '../game/weather.js';

/**
 * Read it live. Beside the plan's own fields: `rain`, `snow` and `dust` are what falls here, 0 to 1; `wetness` is how wet
 * the open ground is, 0 dry to 1 streaming, rising in a minute of rain and drying over several; `cold` and `dry` say
 * whose country this is.
 */
export const skyWeather = {
  ...WEATHER.fair, kind: 'fair', snow: 0, dust: 0, wetness: 0, cold: 0, dry: 0,
  /** A kind held in place of the plan (the lookbook, a test), or null. */
  held: null,
  /** Counts the times it changed at once rather than in its own time, so the sky can be drawn anew with it. */
  leaps: 0,
};

/** The lightning of this moment (render/LightningDriver.jsx): where the last stroke came down, how bright it still is, and
 *  whether it was a bolt to the ground or only a flash inside far cloud (`sheet`). A new `id` is a new stroke. */
export const strikeNow = { id: 0, bolt: false, x: 0, z: 0, ground: 0, dist: 0, flash: 0, sheet: { x: 0, y: 0.1, z: 1, flash: 0 } };

/** Hold one kind of weather (game/weather.js WEATHER) until told otherwise; null hands it back to the plan. */
export function holdWeather(kind) {
  if (kind !== null && !WEATHER[kind]) throw new TypeError(`weather: one of ${Object.keys(WEATHER).join(', ')} or null, got ${JSON.stringify(kind)}`);
  skyWeather.held = kind;
}

const _plan = {};
let _held = null;
const toward = (a, b, k) => a + (b - a) * k;

/** One frame. `country` is { cold, dry } where the player stands, each 0 or 1; `snap` lands on it all at once. */
export function advanceWeather({ gameTime, seed, delta, country, snap = false }) {
  const w = skyWeather;
  snap ||= w.held !== _held; // a kind asked for by name is there at once
  _held = w.held;
  if (snap) w.leaps += 1;
  const plan = w.held ? Object.assign(_plan, WEATHER[w.held], { kind: w.held }) : weatherAt(gameTime, seed, _plan);
  const k = snap ? 1 : Math.min(1, delta / 4);
  w.cold = toward(w.cold, country.cold, k);
  w.dry = toward(w.dry, country.dry, k);
  // The plan is already smooth in time; the ease here is for a held kind and for a clock that jumped.
  const e = snap ? 1 : Math.min(1, delta * 0.8);
  for (const f of WEATHER_FIELDS) if (f !== 'rain') w[f] = toward(w[f], plan[f], e);
  const falls = plan.rain;
  w.rain = toward(w.rain, falls * (1 - w.cold) * (1 - w.dry), e);
  // Snow comes softly long before a front would bring rain.
  w.snow = toward(w.snow, Math.min(1, falls + (plan.deck > 0.5 ? 0.22 : 0)) * w.cold, e);
  w.dust = toward(w.dust, Math.max(0, plan.storm - 0.35) / 0.55 * w.dry, e);
  w.kind = plan.kind;
  if (snap) w.wetness = Math.max(w.wetness, w.rain);
  else if (w.rain > 0.05) w.wetness = Math.min(1, w.wetness + (w.rain * delta) / 30);
  else w.wetness = Math.max(0, w.wetness - delta / 170);
  return w;
}

/** Fog, blown snow and blown sand on the hour's own air: `out` is render/colourScript.js's frame. Nothing changes in fair weather. */
export function weatherTheAir(out, w = skyWeather) {
  const mist = w.fog;
  const white = Math.max(0, w.snow - 0.35) * 1.5;
  const sand = w.dust;
  if (mist + white + sand + w.storm <= 0.001) return out;
  out.fog.density += mist * 0.0085 + white * 0.013 + sand * 0.013 + w.rain * 0.0006;
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const pull = (c, r, g, b, k) => { const y = lum(c); c.r += (r * y - c.r) * k; c.g += (g * y - c.g) * k; c.b += (b * y - c.b) * k; };
  // A closed sky takes the light out of the distance too, and turns it slate.
  const dull = Math.max(w.storm - 0.1, 0) * (1 - 0.5 * w.dust) * (1 - 0.35 * w.snow);
  for (const c of [out.fog.color, out.sky.horizon, out.sky.mid]) { pull(c, 0.86, 1, 1.16, dull * 0.6); c.multiplyScalar(1 - 0.62 * dull); }
  const pale = Math.min(1, mist * 0.55 + white * 0.8);
  for (const c of [out.fog.color, out.sky.horizon]) { pull(c, 0.98, 1, 1.05, pale); pull(c, 1.5, 0.92, 0.38, sand * 0.94); c.multiplyScalar(1 - 0.22 * sand); }
  pull(out.sky.mid, 0.98, 1, 1.05, white * 0.7); pull(out.sky.mid, 1.36, 0.94, 0.54, sand * 0.8);
  pull(out.sky.top, 1.25, 0.97, 0.65, sand * 0.55);
  return out;
}
