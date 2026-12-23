// shipShape.js — the ship's own numbers, which her model is built to (scripts/art/ship/), her deck is walked by (deck.js)
// and her hull is steered by (sail.js). The ship's space: the origin on the waterline amidships, -z the bow, +x starboard,
// +y up, metres. Pure.

export const BOW_Z = -9;
export const STERN_Z = 8.2;
/** Half her width at the rail, at its widest. */
export const HALF_BEAM = 2.8;
/** How deep she sits: the keel under the waterline. */
export const DRAFT = 1.3;

/** Half the hull's width at the deck, `z` along her: a full round bow, straight sides, a narrower stern. */
export function halfBeam(z) {
  if (z <= BOW_Z || z >= STERN_Z) return 0;
  if (z < -1) return HALF_BEAM * Math.sqrt(Math.max(0, 1 - Math.pow((-1 - z) / 8, 2.2)));
  const k = Math.max(0, (z - 1) / (STERN_Z - 1));
  return HALF_BEAM - 0.5 * k * k;
}

/** The three decks, metres over the waterline, and where each meets the next. */
export const DECK = Object.freeze({ fore: 2.25, waist: 1.45, quarter: 2.95, foreZ: -4.6, quarterZ: 3.2 });
/** The bulwark's top over the deck it stands on, its thickness, and the gap in it each side where the gangway lies. */
export const RAIL = Object.freeze({ height: 0.9, thick: 0.16, gapZ: Object.freeze([-1, 0.7]) });
/** The steps: up to the foredeck on the middle line, and to the quarterdeck on each side. */
export const STEPS = Object.freeze([
  Object.freeze({ x: Object.freeze([-0.75, 0.75]), z: Object.freeze([-4.6, -3.5]), from: 'waist', to: 'fore', up: -1 }),
  Object.freeze({ x: Object.freeze([1.15, 2.25]), z: Object.freeze([1.2, 3.2]), from: 'waist', to: 'quarter', up: 1 }),
  Object.freeze({ x: Object.freeze([-2.25, -1.15]), z: Object.freeze([1.2, 3.2]), from: 'waist', to: 'quarter', up: 1 }),
]);
export const MAST = Object.freeze({ x: 0, z: -1.4, r: 0.26, top: 15.5, nest: 11.6 });
/** The wheel's hub, and where whoever steers stands. */
export const WHEEL = Object.freeze({ x: 0, y: 4.0, z: 4.55, r: 0.62 });
export const HELM = Object.freeze({ x: 0, z: 5.5 });
/** The gun on the foredeck: its trunnions, and where its gunner stands. */
export const GUN = Object.freeze({ x: 0, y: 3.2, z: -6.9 });
/** The boom under the mainsail: clear over every head on the quarterdeck. */
export const BOOM_Y = 5.5;

/** The deck's height under (x, z) in the ship's space, or null off her. The steps are the slope through their treads. */
export function deckAt(x, z) {
  if (Math.abs(x) > halfBeam(z)) return null;
  for (const s of STEPS) {
    if (x < s.x[0] || x > s.x[1] || z < s.z[0] || z > s.z[1]) continue;
    const k = s.up > 0 ? (z - s.z[0]) / (s.z[1] - s.z[0]) : (s.z[1] - z) / (s.z[1] - s.z[0]);
    return DECK[s.from] + (DECK[s.to] - DECK[s.from]) * k;
  }
  if (z < DECK.foreZ) return DECK.fore;
  return z > DECK.quarterZ ? DECK.quarter : DECK.waist;
}
