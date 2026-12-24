// bloodMoon.ts — which nights the moon rises red. Pure: the world's seed and the night's number decide it, so every
// friend's browser, and a reload, agree with nothing stored or sent.
//
// A world's first blood moon is always night FIRST_BLOOD_NIGHT. After it each one comes GAP nights later, the seed
// choosing where in GAP: rare enough to be an event, sure enough to be waited for. The tough monsters are what pay
// (night/siegeDirector.js, game/killCoins.js); getting to the morning pays nothing by itself.
export const FIRST_BLOOD_NIGHT = 4;
/** Nights from one blood moon to the next, fewest and most. */
export const GAP = [4, 6] as const;

/** `?moon=blood` on the page's address reddens every night: to see one without waiting for it. */
const forced = () => typeof location !== 'undefined' && /[?&]moon=blood\b/.test(location.search ?? '');

const roll = (seed: number, k: number) => {
  let h = Math.imul((seed | 0) ^ 0x5bd1e995, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** Whether night `night` (1 is a world's first) of the world with `seed` is a blood moon's. */
export function isBloodNight(seed: number, night: number) {
  if (!(night >= 1)) return false;
  if (forced()) return true;
  const [lo, hi] = GAP;
  let at = FIRST_BLOOD_NIGHT;
  for (let k = 0; at < night; k++) at += lo + Math.floor(roll(seed, k) * (hi - lo + 1));
  return at === night;
}

/** What of the store says which night it is. */
export interface NightClock { worldSeed?: number; nightCount?: number; isDay?: boolean }

/** The night the clock is in, or by day the one that is coming. */
export const tonight = ({ nightCount = 0, isDay = true }: NightClock) => (isDay ? nightCount + 1 : nightCount);
/** PURE. The nights seen through to their dawn: the one that is still on is not among them. */
export const nightsSurvived = (s: NightClock) => tonight(s) - 1;

/** Whether the coming night, or the one it is, is a blood moon's: `state` is the store's. */
export const bloodTonight = (state: NightClock) => isBloodNight(state.worldSeed ?? 0, tonight(state));

/** Whether a blood moon is up now. */
export const bloodMoonUp = (state: NightClock) => state.isDay === false && bloodTonight(state);
