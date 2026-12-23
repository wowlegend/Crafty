/** Hold the weather fair for a spec that must not meet a storm (render/WeatherSystem.jsx's own hook). Returns the kind
 *  held, 'fair', once the game's weather is running. */
export async function holdFairWeather(page) {
  await page.waitForFunction(() => window.__craftyTest?.call('holdWeather', 'fair') === 'fair', null, { timeout: 60000 });
  return 'fair';
}
