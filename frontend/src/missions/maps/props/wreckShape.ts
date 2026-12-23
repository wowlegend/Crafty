// wreckShape.ts: the wreck's own numbers, which her model is built to (scripts/art/maps/) and her walls are solid by
// (Wreck.tsx). She lies heeled over with her keel to the sea: x along her (bow at -x), -z the sea, +y up, y 0 the sand at her
// middle. Her hull is first a ship standing upright: `a` across her (+ the side that is uppermost now), `b` up from the keel. Pure.
export const HEEL = 46 * Math.PI / 180;
/** How deep her keel lies in the sand, and how far to the sea's side of her middle. */
export const SUNK = 0.8, KEEL_Z = -2.5;
export const BOW_X = -10.2, STERN_X = 9.4;
export const HALF_BEAM = 3.45;
/** Her decks over the keel, and where the after one begins. */
export const DECK_B = 4.75, QUARTER_B = 6.5, QUARTER_X = 4.0;
/** The way in: half its width, its middle, its height over the sand. */
export const BREACH = Object.freeze({ x: 0, half: 1.1, high: 2.5 });

const S = Math.sin(HEEL), C = Math.cos(HEEL);
const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** From the upright ship to where she lies. */
export const lie = (x: number, a: number, b: number): [number, number, number] => [x, a * S + b * C - SUNK, -a * C + b * S + KEEL_Z];
/** The line her planks follow, and the top of her sides. */
export const sheerB = (x: number) => 4.9 + 0.95 * clamp((-1 - x) / 9) ** 2 + 0.9 * clamp((x - 1) / 9) ** 1.8;
export const railB = (x: number) => mix(sheerB(x) + 0.95, 8.0 + 0.5 * clamp((x - 4) / 6), ease((x - 2.9) / 1.5));
/** The stem leans forward as it rises, and the stern aft. */
export const stemX = (b: number) => BOW_X + 3.4 * Math.pow(clamp((5.4 - b) / 5.4), 2.2) - 0.16 * Math.max(0, b - 5.4);
export const sternX = (b: number) => STERN_X - 0.75 * (1 - ease(b / 3)) + 0.1 * Math.max(0, b - 4);

/** Her skin on the upper side: half her width at the station `x` (named at the sheer) and height `b`, and the x it is truly at. */
export function skin(x: number, b: number): { x: number; a: number } {
  const full = b >= 3 ? HALF_BEAM - 0.02 * (b - 3) ** 1.5 : HALF_BEAM * Math.pow(Math.max(0, 1 - Math.pow(1 - b / 3, 2.7)), 1 / 2.15);
  if (x < -1.5) {
    const t = clamp((-1.5 - x) / (-1.5 - BOW_X)), k = ease(b / 4.6);
    return { x: -1.5 + (stemX(b) + 1.5) * t, a: Math.max(0.05, full * Math.pow(Math.max(0, 1 - Math.pow(t, mix(1.7, 2.2, k))), mix(1.05, 0.52, k))) };
  }
  if (x > 1.5) {
    const k = clamp((x - 1.5) / (STERN_X - 1.5));
    const end = full * mix(0.06, 0.84, ease((b - 0.4) / 3.4));
    return { x: 1.5 + (sternX(b) - 1.5) * k, a: Math.max(0.05, full - (full - end) * Math.pow(k, 2.2)) };
  }
  return { x, a: Math.max(0.05, full) };
}
/** A point of her skin where it lies now; `side` 1 the upper side, -1 the one in the sand. `out` metres off it, square across her. */
export function hullAt(x: number, b: number, side: 1 | -1, out = 0): [number, number, number] {
  const p = skin(x, b);
  return lie(p.x, side * (p.a + out), b);
}
export const deckB = (x: number) => (x > QUARTER_X ? QUARTER_B : DECK_B + 0.35 * clamp((-3 - x) / 6) ** 2);
