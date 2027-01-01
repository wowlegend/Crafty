// beastMorph.ts: how a beast form looks as it comes: the hero turning to light while the roar is held, and the beast springing out of it, light itself at
// first. By seconds since; render/BeastAvatar.tsx keeps the clock.
const MORPH_SEC = 0.55; // the beast's entrance

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
// Past 1 and back: the pop.
function easeOutBack(t: number) {
  const c1 = 1.70158, c3 = c1 + 1;
  const x = clamp01(t) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

/** The beast's size: half, a little over, whole. */
export const morphEntrance = (elapsed: number) => elapsed >= MORPH_SEC ? 1 : 0.5 + 0.5 * easeOutBack(clamp01(elapsed / MORPH_SEC));

/** How much of whoever changes is light, 0 to 1, and its colour: the hero turns to light while the roar is held, and what comes out of that light is the beast.
 *  Written each frame by render/BeastAvatar.tsx; the hero's own body (fight/FightHero.tsx) reads it. */
export const changing = { light: 0, colour: '#ffffff' };
const SETTLES_SEC = 0.7;
export const chargeLight = (progress: number) => { const t = clamp01(progress); return t * t * (3 - 2 * t); };
export const bornLight = (elapsed: number) => { const t = clamp01((elapsed - 0.06) / SETTLES_SEC); return (1 - t) * (1 - t); };
