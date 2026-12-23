// The world's one wind: grass, leaves, petals, ripples, banners and clouds all bend to it, so a gust crosses the land as
// one thing. Atmosphere advances it once a frame; the node materials read it through render/windNode.js.
/** Toward which the wind blows, as a unit (x, z). */
export const WIND_DIR: readonly [x: number, z: number] = [0.8, 0.6];
/** Strength on a fair day and in a full storm (0 still, 1 gale). */
export const WIND_CALM = 0.35;
export const WIND_STORM = 1;

/** Read live by the wind's uniforms. `time` runs faster in a strong wind, so a gust front moves faster too. */
export const wind = { time: 0, strength: WIND_CALM };

/** One frame of wind: `storm` 0 fair to 1 full storm. */
export function advanceWind(delta: number, storm = 0) {
  const target = WIND_CALM + (WIND_STORM - WIND_CALM) * Math.min(1, Math.max(0, storm));
  wind.strength += (target - wind.strength) * Math.min(1, delta * 0.5);
  wind.time += delta * (0.6 + wind.strength);
}
