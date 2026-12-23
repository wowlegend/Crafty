// hull.mjs: the ship's skin as one formula. hull(zn, y) is the point of her starboard side at the station named by its z on
// the sheer line, `y` metres over the water; everything that sits on her side (planks, wales, port lids, windows) asks it.
// Her width at the deck, her decks and her rail are shipShape.js's own numbers.
import { BOW_Z, STERN_Z, HALF_BEAM, DECK, RAIL, halfBeam } from '../../../src/ship/shipShape.ts';
import { clamp, mix, smooth, v3 } from './kit.mjs';

export const KEEL_Y = -1.15;
export const MID_F = -1, MID_A = 1;                      // straight sides between them
const FULL = 2.45;                                        // the sheer's height over the keel, amidships

/** The line the planks follow: low in the waist, up at both ends. */
export function sheer(z) {
  return z < -1 ? 1.3 + 0.85 * Math.pow((-1 - z) / 8, 2) : 1.3 + 1.45 * Math.pow((z + 1) / 9.2, 1.8);
}
export const deckOf = (z) => (z < DECK.foreZ ? DECK.fore : z > DECK.quarterZ ? DECK.quarter : DECK.waist);
/** The bulwark's top: the rail's height over each deck, swept up in a curve at the breaks and lifted at stem and stern. */
export function railTop(z) {
  const w = DECK.waist + RAIL.height, f = DECK.fore + RAIL.height, q = DECK.quarter + RAIL.height;
  const a = mix(w, f, smooth(-3.75, -4.65, z)), b = mix(w, q, smooth(2.05, 3.25, z));
  return Math.max(a, b);
}
const stemZ = (y) => (y > 2.15 ? BOW_Z - 0.22 * (y - 2.15) : BOW_Z + 3.5 * Math.pow((2.15 - y) / 3.3, 2.3));
/** The transom leans aft over the water; under it the hull closes on the sternpost. */
export const sternZ = (y) => { const t = STERN_Z + 0.2 * (y - DECK.quarter); return mix(7.32 + 0.06 * y, t, smooth(0.35, 1.05, y)); };
/** Half the stern's width at a height: a wineglass. */
export const sternHalf = (y) => mix(0.1, halfBeam(STERN_Z - 1e-6), Math.pow(smooth(0.1, 2.15, y), 0.8)) * lean(y - sheer(STERN_Z));
/** The sides lean in over the sheer. */
const lean = (up) => 1 - 0.021 * Math.max(0, up) - 0.004 * Math.max(0, up) ** 2;

function mid(d) {
  const y = KEEL_Y + d * FULL;
  if (y > 0.8) return 2.87 - 0.07 * ((y - 0.8) / 0.5) ** 2;
  return Math.max(0.1, 2.87 * Math.pow(Math.max(0, 1 - Math.pow((0.8 - y) / 1.95, 2.7)), 1 / 2.15));
}

export function hull(zn, y, out = v3()) {
  const ys = sheer(zn), d = clamp((y - KEEL_Y) / (ys - KEEL_Y));
  const up = Math.max(0, y - ys), M = mid(d);
  let x = M, z = zn;
  if (zn < MID_F) {
    const t = (MID_F - zn) / (MID_F - BOW_Z), k = smooth(0, 1, d);
    z = MID_F + (stemZ(y) - MID_F) * t;
    x = M * Math.pow(Math.max(0, 1 - Math.pow(t, mix(1.75, 2.2, k))), mix(1.02, 0.5, Math.pow(k, 0.8)));
  } else if (zn > MID_A) {
    const k = (zn - MID_A) / (STERN_Z - MID_A);
    z = MID_A + (sternZ(y) - MID_A) * k;
    const deck = halfBeam(Math.min(zn, STERN_Z - 1e-6)) / HALF_BEAM;       // the contract's own taper at the sheer
    const e = sternHalf(y) / lean(y - sheer(STERN_Z)), low = M - (M - e) * Math.pow(k, 2.3);
    x = mix(low, M * deck, smooth(0.72, 1, d) * (1 - k) + (d >= 1 ? 0 : 0));
    if (d >= 1) x = mix(M * deck, low, k);
  }
  return out.set(Math.max(0.06, x * lean(up)), y, z);
}
const A = v3(), B = v3(), C = v3(), D = v3();
/** The skin's outward normal there. */
export function hullNormal(zn, y, out = v3()) {
  const e = 0.02, z0 = Math.max(BOW_Z, zn - e), z1 = Math.min(STERN_Z, zn + e);
  hull(z0, y, A); hull(z1, y, B); hull(zn, y - e, C); hull(zn, y + e, D);
  out.copy(D).sub(C).cross(B.sub(A)).normalize();
  if (out.x < 0) out.negate();
  return out;
}

/** Stations along her, closer together where she curves. */
export function stations(z0, z1, step = 0.45) {
  const out = [], n = 400;
  let acc = 0; let last = hull(z0, 1.4).clone();
  out.push(z0);
  for (let i = 1; i <= n; i++) {
    const z = mix(z0, z1, i / n), p = hull(z, 1.4), bend = z < -6 ? mix(1, 3.2, clamp((-6 - z) / 3)) : 1;
    acc += p.distanceTo(last) * bend; last.copy(p);
    if (acc > step && i < n - 3) { out.push(z); acc = 0; }
  }
  // the round of the bow: the last steps by angle, so the front is a curve and not a fan
  out.push(z1);
  return out;
}
/** The bow's own stations: even steps round the front. */
export function bowStations(n = 24) {
  return Array.from({ length: n + 1 }, (_, i) => { const a = (1 - i / n) * Math.PI / 2; return MID_F + (BOW_Z - MID_F) * Math.pow(Math.sin(a), 2 / 2.2); });
}

/** The transom's surface: `s` from -1 (port) to 1, `y` a height. Bowed a little aft. */
export function transom(s, y, out = v3()) {
  const b = sternHalf(y);
  return out.set(s * b, y, sternZ(y) + 0.13 * (1 - s * s) * smooth(0.5, 1.6, y));
}
