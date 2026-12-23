// bloodSky.ts — how much of the blood moon is in the sky, 0 to 1, by the sky's own clock. PURE: no scene.
//
// Which nights are blood nights is game/bloodMoon.ts's, worked out from the world's seed and the night's number; this is
// the one number everything that shows it is eased by. render/Atmosphere.jsx resolves it once a frame and publishes it as
// the sky frame's `blood` (render/mood.js skyFrameRef), which is what a reader wants: the dome, the lights, the fog, the
// motes, the monsters' rims.
import { isBloodNight, tonight, type NightClock } from '../game/bloodMoon.ts';

// Cycle fractions (0.5 is nightfall, 1 the dawn): the red starts on the horizon about 20 s before the horn and is whole
// 10 s after it, and it drains out of the sky through the dawn. At a dawn rush's rate the drain takes about 1.5 s.
const BLOOD_DUSK = Object.freeze([0.458, 0.521]);
const BLOOD_DAWN = Object.freeze([0.95, 1.015]);

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** PURE. How far into the red the sky is at cycle fraction `f` of a blood moon's day. */
export function bloodRamp(f: number) {
  if (!Number.isFinite(f)) return 0;
  const late = f < 0.25 ? f + 1 : f; // the morning belongs to the night it ends
  return smooth(BLOOD_DUSK[0], BLOOD_DUSK[1], late) * (1 - smooth(BLOOD_DAWN[0], BLOOD_DAWN[1], late));
}

// Asked every frame, answered once a night.
const known = { seed: NaN, night: NaN, blood: false };
function bloodNight(seed: number, night: number) {
  if (known.seed !== seed || known.night !== night) {
    known.seed = seed;
    known.night = night;
    known.blood = isBloodNight(seed, night);
  }
  return known.blood;
}

/**
 * How much of a blood moon is in the sky: `state` is the store's, `f` the cycle fraction the SKY is drawn at
 * (render/skyClock.js), which trails the game's clock by up to a second and pans through a dawn rush.
 *
 * From noon the night in question is the one coming or here (`tonight`). From midnight it is the night the clock counted
 * last, before the dawn's tick and after it, so the tick that turns `isDay` over changes nothing in the sky. A clock set
 * by hand to a night no one entered (the lookbook, a dev jump) reads as the first night's.
 */
export function bloodAt(state: NightClock, f: number) {
  const k = bloodRamp(f);
  if (k <= 0) return 0;
  const night = f >= 0.25 && f < 0.75 ? tonight(state) : state.nightCount ?? 0;
  return bloodNight(state.worldSeed ?? 0, Math.max(1, night)) ? k : 0;
}
