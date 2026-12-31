// seenLand.ts: how much of the land the player has seen, which is all that their map shows of it (ui/map/LandMapPage.tsx). A bit for each square of 32 m, three
// kilometres across, in 1.5 KB of the save. The higher they stand the further they see: climbing a mountain, or a flight, opens the map. Pure.
import type { Flat } from '../types/place.ts';
import { shrinePoint } from './frontier.ts';

export const CELL_M = 32, CELLS = 96, HALF_M = (CELL_M * CELLS) / 2;
const BYTES = (CELLS * CELLS) / 8;
/** How far one sees on foot, what each metre over the ground adds, and the most there is. */
const NEAR_M = 72, PER_M = 2.4, FAR_M = 260;

export type Seen = Uint8Array;
const at = (i: number, j: number) => j * CELLS + i;
const cellOf = (v: number) => Math.floor((v + HALF_M) / CELL_M);

/** What a save holds, or nothing seen for what is no such list. */
export function readSeen(saved: unknown): Seen {
  const out = new Uint8Array(BYTES);
  if (typeof saved !== 'string' || saved.length > BYTES * 2) return out;
  try { out.set(Uint8Array.from(atob(saved), (c) => c.charCodeAt(0)).subarray(0, BYTES)); } catch { /* not ours: nothing seen */ }
  return out;
}
export const writeSeen = (seen: Seen): string => btoa(String.fromCharCode(...seen));

export const sees = (over: number): number => Math.min(FAR_M, NEAR_M + PER_M * Math.max(0, over - 4));
/** Whether the square at place (i, j) from the north-west has been seen. */
export const cellSeen = (seen: Seen, i: number, j: number): boolean => i >= 0 && j >= 0 && i < CELLS && j < CELLS && (seen[at(i, j) >> 3] & (1 << (at(i, j) & 7))) !== 0;
export const placeSeen = (seen: Seen, { x, z }: Flat): boolean => cellSeen(seen, cellOf(x), cellOf(z));
/** Whether a place lies in what was seen or just past its edge: near enough to be wondered about. */
export function nearlySeen(seen: Seen, { x, z }: Flat): boolean {
  const i = cellOf(x), j = cellOf(z);
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (a * a + b * b <= 5 && cellSeen(seen, i + a, j + b)) return true;
  return false;
}
/** `seen` with what is seen from (x, z), `over` metres above the ground; the same list where that is nothing new. */
export function look(seen: Seen, { x, z }: Flat, over: number): Seen {
  const r = sees(over), n = Math.ceil(r / CELL_M), ci = cellOf(x), cj = cellOf(z);
  let out = seen;
  for (let j = Math.max(0, cj - n); j <= Math.min(CELLS - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(CELLS - 1, ci + n); i++) {
    const mx = (i + 0.5) * CELL_M - HALF_M, mz = (j + 0.5) * CELL_M - HALF_M;
    if (Math.hypot(mx - x, mz - z) > r || cellSeen(out, i, j)) continue;
    if (out === seen) out = seen.slice();
    out[at(i, j) >> 3] |= 1 << (at(i, j) & 7);
  }
  return out;
}
/** The squares (`side` metres each, counted from the middle of the land) that hold something seen, the nearest to (x, z) first. */
export function squaresSeen(seen: Seen, side: number, { x, z }: Flat): [sx: number, sz: number][] {
  const has = new Set<string>(), out: [number, number][] = [];
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    if (!cellSeen(seen, i, j)) continue;
    // The veil's edge is soft: it lets a little of the next cell through.
    for (const dx of [-0.5, 1.5]) for (const dz of [-0.5, 1.5]) {
      const sx = Math.floor(((i + dx) * CELL_M - HALF_M) / side), sz = Math.floor(((j + dz) * CELL_M - HALF_M) / side), key = `${sx},${sz}`;
      if (!has.has(key)) { has.add(key); out.push([sx, sz]); }
    }
  }
  const from = ([sx, sz]: [number, number]) => Math.hypot((sx + 0.5) * side - x, (sz + 0.5) * side - z);
  return out.sort((a, b) => from(a) - from(b));
}
/** What share of a circle of `r` metres round home has been seen, 0 to 1. */
export function shareSeen(seen: Seen, r: number): number {
  let all = 0, had = 0;
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    if (Math.hypot((i + 0.5) * CELL_M - HALF_M, (j + 0.5) * CELL_M - HALF_M) > r) continue;
    all++;
    if (cellSeen(seen, i, j)) had++;
  }
  return had / all;
}

/** What a world from before the map has seen: home, and round every shrine it has come to. One that has come to none begins as a new one does. */
export function seenAtFirst(shrines: readonly unknown[]): string {
  if (!shrines.length) return '';
  return writeSeen(shrines.map(shrinePoint).reduce((seen, at) => (at ? look(seen, at, 0) : seen), look(readSeen(undefined), { x: 0, z: 0 }, 8)));
}
/** A save's mark on the map, or none. */
export const liveMark = (v: unknown): Flat | null => {
  const { x, z } = (v ?? {}) as Partial<Flat>;
  return typeof x === 'number' && typeof z === 'number' && Math.max(Math.abs(x), Math.abs(z)) <= HALF_M ? { x, z } : null;
};
