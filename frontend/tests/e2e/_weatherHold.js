// THE WEATHER HELD CLEAR FOR A SPEC. WeatherSystem's 90 s interval (render/WeatherSystem.jsx, the page's one 90 s
// interval) flips clear and storm on WALL time, through a hitstop and a pause: its rain streaks, its darker grade
// (weatherMoodBoost) and its toast. A held world does not stop it, so a spec whose case outlives 90 s meets a storm it
// never staged: feedback-grammar's interior dimmed 0.342 -> 0.296 between a rest shot and a held shot on a slow runner,
// and hud-at-rest's staged notices met "Atmospheric shift..." on CI's software renderer (DECISIONS 2026-12-06 item 589).

/** In the page, before it loads (page.addInitScript; page functions are serialised and close over nothing): a 90 s
 *  interval is registered with nothing to run, and each one held is counted in window.__weatherCyclesHeld. */
export function holdWeatherCycle() {
  const realSetInterval = window.setInterval;
  window.setInterval = function heldWeather(fn, ms, ...args) {
    if (ms !== 90000) return realSetInterval(fn, ms, ...args);
    window.__weatherCyclesHeld = (window.__weatherCyclesHeld ?? 0) + 1;
    return realSetInterval(() => {}, ms);
  };
}

/** How many 90 s weather cycles the page held: the SETUP read that the hold reached WeatherSystem. */
export const weatherCyclesHeld = (page) => page.evaluate(() => window.__weatherCyclesHeld ?? 0);
