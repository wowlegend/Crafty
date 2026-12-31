// wreckWalls.ts: the wreck as walls: her skin and her deck, each a closed board 0.3 m thick, with the way in left open. Pure.
import { BOW_X, BREACH, HALF_BEAM, QUARTER_X, STERN_X, deckB, hullAt, lie, railB, skin } from '../../../world/wreckShape.ts';

type P3 = [number, number, number];
const THICK = 0.3;

export function wreckWalls(): { points: Float32Array; faces: Uint32Array } {
  const points: number[] = [], faces: number[] = [];
  /** A sheet of corners and its double `THICK` behind it, closed round its edge; `gap(i, j)` leaves a cell out, edges and all. */
  const slab = (nu: number, nv: number, front: (i: number, j: number) => P3, back: (i: number, j: number) => P3, gap: (i: number, j: number) => boolean = () => false) => {
    const base = points.length / 3, id = (i: number, j: number, k: number) => base + (j * (nu + 1) + i) * 2 + k;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) points.push(...front(i, j), ...back(i, j));
    const quad = (a: number, b: number, c: number, d: number) => faces.push(a, b, c, a, c, d);
    const solid = (i: number, j: number) => i >= 0 && j >= 0 && i < nu && j < nv && !gap(i, j);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (!solid(i, j)) continue;
      quad(id(i, j, 0), id(i + 1, j, 0), id(i + 1, j + 1, 0), id(i, j + 1, 0));
      quad(id(i, j + 1, 1), id(i + 1, j + 1, 1), id(i + 1, j, 1), id(i, j, 1));
      if (!solid(i - 1, j)) quad(id(i, j, 0), id(i, j + 1, 0), id(i, j + 1, 1), id(i, j, 1));
      if (!solid(i + 1, j)) quad(id(i + 1, j, 1), id(i + 1, j + 1, 1), id(i + 1, j + 1, 0), id(i + 1, j, 0));
      if (!solid(i, j - 1)) quad(id(i, j, 1), id(i + 1, j, 1), id(i + 1, j, 0), id(i, j, 0));
      if (!solid(i, j + 1)) quad(id(i, j + 1, 0), id(i + 1, j + 1, 0), id(i + 1, j + 1, 1), id(i, j + 1, 1));
    }
  };
  // Her sides, with a line of corners on each edge of the way in.
  const xs = [BOW_X, -9.6, -8.6, -7, -5, -3, BREACH.x - BREACH.half, BREACH.x + BREACH.half, 3, 5, 7, STERN_X];
  let top = 0.1; while (hullAt(0, top, 1)[1] < BREACH.high) top += 0.02;
  const bs = [0.02, 0.35, 0.8, 1.3, top, 2.9, 4, 99], at = (x: number, j: number) => (j === bs.length - 1 ? railB(x) : bs[j]);
  for (const side of [1, -1] as const) {
    slab(xs.length - 1, bs.length - 1, (i, j) => hullAt(xs[i], at(xs[i], j), side), (i, j) => { const p = skin(xs[i], at(xs[i], j)); return lie(p.x + (i === 0 ? THICK : 0), side * Math.max(0.02, p.a - THICK), at(xs[i], j) + (j < 3 ? THICK * 0.7 : 0)); },
      (i, j) => side > 0 && xs[i] === BREACH.x - BREACH.half && bs[j] < top - 0.01);
  }
  // Her decks, the wall between them that shuts the hold, and her stern.
  const flat = (x0: number, x1: number, b: number) => slab(1, 1, (i, j) => lie(i ? x1 : x0, (j ? 1 : -1) * (HALF_BEAM - 0.1), b), (i, j) => lie(i ? x1 : x0, (j ? 1 : -1) * (HALF_BEAM - 0.1), b - THICK));
  flat(BOW_X + 1, QUARTER_X, deckB(0)); flat(QUARTER_X, STERN_X, deckB(STERN_X));
  const wall = (x: number, b1: number) => slab(1, 1, (i, j) => lie(x, (j ? 1 : -1) * HALF_BEAM * 0.95, i ? b1 : 0.2), (i, j) => lie(x + THICK, (j ? 1 : -1) * HALF_BEAM * 0.95, i ? b1 : 0.2));
  wall(QUARTER_X, deckB(STERN_X)); wall(STERN_X - THICK, railB(STERN_X));
  return { points: new Float32Array(points), faces: new Uint32Array(faces) };
}
