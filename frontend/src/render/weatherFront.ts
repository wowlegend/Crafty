// How the weather over the player moves on: the world's plan, or a kind held in its place, into render/skyWeather.ts.
import { WEATHER, WEATHER_FIELDS, weatherAt, type Weather, type WeatherKind } from '../game/weather.ts';
import { skyWeather } from './skyWeather.ts';

/** Hold one kind of weather (game/weather.ts WEATHER) until told otherwise; null hands it back to the plan. */
export function holdWeather(kind: WeatherKind | null) {
  if (kind !== null && !WEATHER[kind]) throw new TypeError(`weather: one of ${Object.keys(WEATHER).join(', ')} or null, got ${JSON.stringify(kind)}`);
  skyWeather.held = kind;
}

/** The snowstorm that a story brings over the player, 0 to 1 (missions/pup/scene.tsx): the sky closes for it, whatever the plan says. */
export const brought = { snow: 0 };
/** So much of it falls in flakes: the rest is driven, and the story's own to draw. */
const FLAKES = 0.45;

const _plan = {} as Weather;
let _held: WeatherKind | null = null;
const toward = (a: number, b: number, k: number) => a + (b - a) * k;

/** One frame. `country` is { cold, dry } where the player stands, each 0 or 1; `snap` lands on it all at once. */
export function advanceWeather({ gameTime, seed, delta, country, snap = false }: { gameTime: number; seed: number; delta: number; country: { cold: number; dry: number }; snap?: boolean }) {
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
  for (const f of WEATHER_FIELDS) if (f !== 'rain') w[f] = toward(w[f], toward(plan[f], WEATHER.storm[f], brought.snow), e);
  const falls = plan.rain;
  w.rain = toward(w.rain, falls * (1 - w.cold) * (1 - w.dry), e);
  // Snow comes softly long before a front would bring rain.
  w.snow = toward(w.snow, Math.max(Math.min(1, falls + (plan.deck > 0.5 ? 0.22 : 0)) * w.cold, brought.snow * FLAKES), e);
  w.dust = toward(w.dust, Math.max(0, plan.storm - 0.35) / 0.55 * w.dry, e);
  w.kind = plan.kind;
  if (snap) w.wetness = Math.max(w.wetness, w.rain);
  else if (w.rain > 0.05) w.wetness = Math.min(1, w.wetness + (w.rain * delta) / 30);
  else w.wetness = Math.max(0, w.wetness - delta / 170);
  return w;
}
