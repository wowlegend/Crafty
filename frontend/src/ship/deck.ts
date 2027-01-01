// deck.ts — walking about the ship, pure, in her own space (shipShape.ts): the planks, the steps, the rails that keep a
// sailor aboard and what stands about on deck. The Player loop hands it the walk's own step in place of the swept
// controller's, so the deck is as steady under the feet at thirty metres a second as at the dock.
import { DECK, HELM, MAST, RAIL, STERN_Z, WHEEL, deckAt, halfBeam } from './shipShape.js';
import { SOLIDS } from './shipRig.js';

export interface Footing { x: number; y: number; z: number; grounded: boolean }

/** Half a sailor's width. */
const R = 0.32;
/** The highest step taken in stride. */
const STRIDE = 0.55;
/** Over the rail by this much, a foot is past it. */
const PAST = 0.05;
const BOW_STOP = -8.1;
/** How far along her the rail takes to come down from one deck to the next. */
const SWEEP = 1.3;

const inGap = (z: number) => z > RAIL.gapZ[0] + R && z < RAIL.gapZ[1] - R;
/** The crow's nest: its floor, and how far out from the mast it reaches. */
export const NEST = Object.freeze({ y: MAST.nest, r: 0.95 });

/** The highest floor at (x, z) that feet at `y` can stand on, or -Infinity over the side. */
export function floorAt(x: number, z: number, y: number) {
  if (y > NEST.y - STRIDE && Math.hypot(x - MAST.x, z - MAST.z) < NEST.r) return NEST.y;
  const deck: number | null = deckAt(x, z);
  if (deck === null) return -Infinity;
  let top = deck;
  for (const s of SOLIDS) {
    if (x < s.x[0] - R * 0.5 || x > s.x[1] + R * 0.5 || z < s.z[0] - R * 0.5 || z > s.z[1] + R * 0.5) continue;
    if (y >= deck + s.h - STRIDE * 0.4) top = Math.max(top, deck + s.h);
  }
  return top;
}

/** How far in feet at (x, y, z) stand in something: a barrel, the wheel, the mast, the face of a higher deck. 0 where they are free. */
function inside(x: number, y: number, z: number) {
  const deck: number | null = deckAt(x, z);
  if (deck !== null && deck - y > STRIDE) return Infinity;
  let deep = y < NEST.y - 1 ? Math.max(0, 0.45 + R - Math.hypot(x - MAST.x, z - MAST.z)) : 0;
  for (const s of SOLIDS) {
    const by = Math.min(x - s.x[0], s.x[1] - x, z - s.z[0], s.z[1] - z) + R;
    if (by > deep && y < (deckAt((s.x[0] + s.x[1]) / 2, (s.z[0] + s.z[1]) / 2) ?? 0) + s.h - 0.12) deep = by;
  }
  return deep;
}
/** Whether feet at `at` may go to (x, z). Whoever came down close by a thing may walk out of it, and no further in. */
const mayGo = (at: Footing, x: number, z: number) => { const deep = inside(x, at.y, z); return deep === 0 || deep < inside(at.x, at.y, at.z); };

/** Whether feet at (x, y, z) are held in by her bulwarks. They sweep down from a high deck to a low one, so whoever drops
 *  off the end of the quarterdeck is still inside them. */
const railed = (x: number, y: number, z: number) => {
  const deck: number | null = deckAt(Math.sign(x) * Math.min(Math.abs(x), halfBeam(z) - 0.02), z);
  if (deck === null || inGap(z)) return false;
  const high = Math.max(deck, z > DECK.quarterZ - SWEEP ? DECK.quarter : 0, z < DECK.foreZ + SWEEP ? DECK.fore : 0);
  return y < high + RAIL.height + PAST;
};

/**
 * One step on deck: `at` (feet) moved by `d`, both in her space, in place. Answers false once the sailor is over the side:
 * past her rail, or through the gangway.
 */
export function walkDeck(at: Footing, d: { x: number; y: number; z: number }) {
  // A fast frame is taken in short steps, so nothing thin is stepped through.
  const n = Math.max(1, Math.ceil(Math.hypot(d.x, d.z) / 0.2));
  for (let i = 0; i < n; i++) {
    const nx = at.x + d.x / n;
    if (mayGo(at, nx, at.z)) at.x = nx;
    let nz = at.z + d.z / n;
    if (railed(at.x, at.y, at.z)) nz = Math.min(STERN_Z - 0.2 - R, Math.max(BOW_STOP, nz));
    if (mayGo(at, at.x, nz)) at.z = nz;
    if (railed(at.x, at.y, at.z)) {
      const room = Math.max(0, halfBeam(at.z) - RAIL.thick - R);
      at.x = Math.min(room, Math.max(-room, at.x));
    }
  }
  const floor = floorAt(at.x, at.z, at.y);
  at.y += d.y;
  at.grounded = false;
  if (at.y <= floor || (d.y <= 0 && at.y - floor < 0.12)) { at.y = floor; at.grounded = true; }
  return aboard(at);
}

/** Whether feet at `p` are aboard: over her decks, no lower than they are, or up in the nest. */
export function aboard(p: { x: number; y: number; z: number }, slack = 0.9) {
  const deck: number | null = deckAt(p.x, p.z);
  return deck !== null && p.y > deck - slack && p.y < MAST.top;
}

/** Whether a sailor at `p` can reach the wheel. */
export const atWheel = (p: { x: number; y: number; z: number }) => Math.hypot(p.x - HELM.x, p.z - HELM.z) < 1.7 && p.z > WHEEL.z - 0.6 && Math.abs(p.y - DECK.quarter) < 1.2;

/** Where whoever fires the bow gun stands. */
export const GUNNER = Object.freeze({ x: 0, z: -5.9 });
/** Whether feet at `p` are within `near` of it, m. */
export const atGun = (p: { x: number; y: number; z: number }, near = 1.5) => Math.hypot(p.x - GUNNER.x, p.z - GUNNER.z) < near && Math.abs(p.y - DECK.fore) < 1.2;

/** Free places to stand for whoever comes aboard: the first by the wheel, and where a friend has that, the next by the gun. */
export const PLACES = Object.freeze([
  Object.freeze({ x: 0, z: 6.4 }), Object.freeze({ x: 0, z: -5.1 }), Object.freeze({ x: 1.5, z: 5.6 }), Object.freeze({ x: -1.5, z: 5.6 }), Object.freeze({ x: 0, z: 1 }),
]);
