// bloodSky.ts — the blood moon's night as the sky draws it: its colours, and how much of it there is, 0 to 1, by the sky's
// own clock. No scene. It rides the night's chunk, which hands it to the colour script (installBloodSky).
//
// Which nights are blood nights is game/bloodMoon.ts's, worked out from the world's seed and the night's number; this is
// the one number everything that shows it is eased by. render/Atmosphere.jsx resolves it once a frame and publishes it as
// the sky frame's `blood` (render/mood.js skyFrameRef), which is what a reader wants: the dome, the lights, the fog, the
// motes, the monsters' rims.
import { isBloodNight, tonight, type NightClock } from '../game/bloodMoon.ts';
import { SCRIPT_KEYS, bloodSky, parseKey } from './colourScript.js';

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

// THE BLOOD MOON'S NIGHT: the same four keys below and beside the horizon, painted again; its day and its sunrise are the
// ordinary ones. A red-moon night is not a red frame. The shadows are its colour's opposite, a deep blue-violet (ambient
// and hemisphere), and stay at least as bright as an ordinary night's, so the ground and a monster in shade still read;
// the red is the moon's alone, on the faces it reaches, and the sky's, from a near-black plum down to ember at the
// horizon. The moon's colour keeps some green and blue in it: a pure red light on grass is black.
const BLOOD_AUTHORED = {
  night: {
    sun: { color: '#FFB062', intensity: 0 },
    moon: { color: '#FF5C38', intensity: 3.0 },
    ambient: { color: '#6E7F98', intensity: 0.50 },
    hemi: { sky: '#667A9C', ground: '#524A52', intensity: 0.76 },
    fog: { color: '#43182A', density: 0.0026 },
    sky: { top: '#0A0714', mid: '#230D1C', horizon: '#56161C' },
    glow: { color: '#000000', strength: 0 },
    grade: { saturation: -0.05, brightness: 0.03, contrast: 0.03 },
    stars: 0.5, motes: 1, exposure: 1.7,
  },
  preDawn: {
    sun: { color: '#FFB870', intensity: 0 },
    moon: { color: '#FF6A4A', intensity: 1.0 },
    ambient: { color: '#7E88A2', intensity: 0.85 },
    hemi: { sky: '#7884AC', ground: '#5E525E', intensity: 1.66 },
    fog: { color: '#6A3A52', density: 0.0017 },
    sky: { top: '#170F34', mid: '#48264A', horizon: '#B04E58' },
    glow: { color: '#C4545A', strength: 0.15 },
    grade: { saturation: 0.04, brightness: 0.03, contrast: 0.04 },
    stars: 0.4, motes: 0.5, exposure: 1.4,
  },
  sunset: {
    sun: { color: '#FF8E48', intensity: 2.5 },
    moon: { color: '#FF7E6C', intensity: 0 },
    ambient: { color: '#C6B0A0', intensity: 0.80 },
    hemi: { sky: '#C2AEB0', ground: '#C8806A', intensity: 1.75 },
    fog: { color: '#E09A80', density: 0.0007 },
    sky: { top: '#38407E', mid: '#A06E94', horizon: '#FF7444' },
    glow: { color: '#FF7C40', strength: 0.65 },
    grade: { saturation: 0.18, brightness: 0.03, contrast: 0.08 },
    stars: 0, motes: 0, exposure: 1.0,
  },
  dusk: {
    sun: { color: '#FF8E48', intensity: 0 },
    moon: { color: '#FF5E3E', intensity: 1.55 },
    ambient: { color: '#7A86A2', intensity: 0.83 },
    hemi: { sky: '#7480A8', ground: '#5E4E58', intensity: 1.62 },
    fog: { color: '#6A2C40', density: 0.0017 },
    sky: { top: '#150D2A', mid: '#3E1830', horizon: '#A8342E' },
    glow: { color: '#C8402E', strength: 0.20 },
    grade: { saturation: 0.05, brightness: 0.03, contrast: 0.04 },
    stars: 0.35, motes: 0.7, exposure: 1.4,
  },
};

const ARRIVES_MS = 2500;
/** Hand the red night to the sky. A world loaded into one is already drawn when this comes in, so it turns red, not pops. */
export function installBloodSky() {
  let from = NaN;
  bloodSky.keys = { ...SCRIPT_KEYS, ...Object.fromEntries(Object.entries(BLOOD_AUTHORED).map(([name, key]) => [name, parseKey(key)])) };
  bloodSky.at = (state, f) => {
    if (Number.isNaN(from)) from = performance.now();
    return bloodAt(state, f) * smooth(0, ARRIVES_MS, performance.now() - from);
  };
}
