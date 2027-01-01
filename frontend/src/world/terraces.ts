// terraces.ts: a hillside that somebody cut into fields long ago: a hollow slope as wide as a village, a dozen steps of it one over the other, each a
// string of shallow fields that hold the sky like a glass; and a round one at its foot. The nearest lies a few minutes' walk from the Hearth, its open side
// toward it, and there is one in each great square of the land that has the room.
//
// It is ground (heightAt.ts asks for it): so one walks its banks, wades its fields, digs them. Its water and its walls are drawn by render/FieldsView.tsx, without what hangs over a hole. In worlds whose
// seed has the word (worldSeed.ts TERRACED), and never in one from before: it would bury a house, and move the caves and the ruins about it. Pure: the page, the workers and the server each work out the same one.
import { oceanBlend } from './oceanProfile.ts';
import { isLandmarkChunk } from './landmarks.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import type { Noise } from './worldNoise.ts';
import { smoothstep } from '../utils/maths.ts';

/** One may lie in every square this wide, metres; how far apart the places tried for it are; and how far from its middle it changes the land. */
const SQUARE = 1300, GRID = 24;
export const REACH = 204;
/** The nearest: this far from the Hearth, at least and at most. */
const HOME = [262, 520] as const;
/** From its middle to the lowest bank, and to the top one. How high that is over the lowest field, and how high each step. */
const LOW = 21, TOP = 117, RISE = 20;
export const STEP = 2;
/** How far the hill goes down behind, metres. */
const BACK = 46;
/** A bank: how wide its top is, and how high over its field's water. A wall of stone (fieldWalls.ts) stands before the earth of it, which comes down in a metre. */
const BANK = 1.5, WALL = 1;
export const OVER = 0.34;
/** How much lower than its bank the bed lies where water runs over it, as a share of the bank. */
export const LAP = 1.35;
/** How deep the fields are, metres, and how long, about. */
const DEEP = 0.3, LONG = 31;
/** The ways up through it: how wide. */
const WAY = 1.7;

export interface Terrace { x: number; z: number; /** Where its open side looks. */ mx: number; mz: number; /** How high its lowest field lies. */ y: number; own: number }

const dice = (i: number, j: number, salt: number) => {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(salt + 9200, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** What the land answers: how high it is without any of this; whether something else has a place, or it is wet; whether fields would be green there. */
export interface Asked { land(x: number, z: number): number; keeps(x: number, z: number): boolean; mild(x: number, z: number): boolean }

const RING = [[4, 0], [3, 3], [0, 4], [-3, 3], [-4, 0], [-3, -3], [0, -4], [3, -3]] as const;
function terraceIn(noise2D: Noise, i: number, j: number, { land, keeps, mild }: Asked): Terrace | null {
  const home = i === 0 && j === 0, far = home ? HOME[1] : SQUARE * 0.34, n = Math.floor(far / GRID), known = new Map<number, number>(), places: (Terrace & { good: number })[] = [];
  const at = (a: number, b: number) => { const key = a * 4096 + b; let y = known.get(key); if (y === undefined) known.set(key, y = land(i * SQUARE + a * GRID, j * SQUARE + b * GRID)); return y; };
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
    const x = i * SQUARE + a * GRID, z = j * SQUARE + b * GRID, d = Math.hypot(x, z);
    if (home ? d < HOME[0] || d > HOME[1] : d < HOME[1] + 2 * REACH) continue;
    const y = at(a, b);
    if (y < 36 || y > 78 || !mild(x, z)) continue;
    // How the land lies about it, in eight directions: it looks down it, or toward the Hearth.
    let sx = 0, sz = 0, rough = 0;
    for (const [p, q] of RING) { const up = at(a + p, b + q) - y; sx -= (up * p) / 4; sz -= (up * q) / 4; rough = Math.max(rough, Math.abs(up)); }
    if (rough >= 26) continue;
    const l = Math.hypot(sx, sz) || 1, mx = home ? -x / d : sx / l, mz = home ? -z / d : sz / l, falls = (sx * mx + sz * mz) / 4, cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    let stones = 0, other = 0;
    for (let q = 0; q < 12; q++) if (!mild(x + Math.sin(q * 0.5236) * 105, z + Math.cos(q * 0.5236) * 105)) other++;
    for (let p = -7; p <= 7; p++) for (let q = -7; q <= 7; q++) if (isLandmarkChunk(cx + p, cz + q)) stones++;
    const good = falls / 8 - rough / 30 - stones * 0.1 - other * 0.35 - (home ? d / 500 : 0) + 1 + dice(a + i * 97, b + j * 89, 1) * 0.1;
    if (other < 5 && (home || good > 0.25)) places.push({ x, z, mx, mz, y: Math.round(y + Math.max(-4, Math.min(4, falls * 0.2))), own: dice(i, j, 2) * 60, good });
  }
  // The best of them that has all its ground to itself: no sea, no river and nothing that somebody put there, from its foot to where its hill ends.
  const free = (t: Terrace) => {
    for (let dx = -REACH; dx <= REACH; dx += 17) for (let dz = -REACH; dz <= REACH; dz += 17) {
      const x = t.x + dx, z = t.z + dz;
      hill(noise2D, t, x, z);
      // A little wider than they are, for what a step of this grid would miss.
      if (slope.r - slope.rim < BACK + 12 && (oceanBlend(noise2D(x * 0.0011, z * 0.0011)) > 0 || keeps(x, z))) return false;
    }
    return true;
  };
  const best = places.sort((p, q) => q.good - p.good).find(free);
  return best ? { x: best.x, z: best.z, mx: best.mx, mz: best.mz, y: best.y, own: best.own } : null;
}

const known = new WeakMap<Noise, Map<number, Terrace | null>>();
/** The fields of the great square that (x, z) lies in, or null. Without `asked` it is null too where nobody has asked for that square yet. */
function terraceOf(noise2D: Noise, x: number, z: number, asked?: Asked): Terrace | null {
  let mine = known.get(noise2D);
  if (!mine) known.set(noise2D, mine = new Map());
  // The one near home may reach over the edge of its square, and nobody else's reaches so near.
  const near = Math.hypot(x, z) < HOME[1] + REACH, i = near ? 0 : Math.round(x / SQUARE), j = near ? 0 : Math.round(z / SQUARE), key = i * 65536 + j;
  let t = mine.get(key);
  if (t === undefined) { if (!asked) return null; mine.set(key, t = terraceIn(noise2D, i, j, asked)); }
  return t;
}
/** The ones that may reach (x, z), or null. */
export function terraceNear(noise2D: Noise, x: number, z: number, asked?: Asked): Terrace | null {
  const t = terraceOf(noise2D, x, z, asked);
  return t && (x - t.x) ** 2 + (z - t.z) ** 2 < REACH * REACH ? t : null;
}

/** All within `m` metres of (x, z). */
export function terracesWithin(noise2D: Noise, x: number, z: number, m: number, asked: Asked): Terrace[] {
  const out = new Set<Terrace>();
  for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const t = terraceOf(noise2D, x + a * SQUARE * 0.5, z + b * SQUARE * 0.5, asked); if (t && Math.hypot(t.x - x, t.z - z) < m) out.add(t); }
  return [...out];
}

/** What stands in a field: nothing, and the sky lies in it; young rice; or a red fern that swims. */
export const MIRROR = 0, RICE = 1, FERN = 2;
/** And what the page draws where one runs over into the next (fields.job.ts). */
export const SPILL = 3;
/** What a column is in them: how high its ground; `much` 0 to 1, how much of it is theirs; how high the water stands, or 0; which field, and what is in it; how far it is a way up, and the earth behind a wall. */
export const fieldHere = { y: 0, much: 0, water: 0, field: 0, kind: MIRROR, way: 0, wall: 0 };
const slope = { y: 0, r: 0, a: 0, rim: 0, way: 0 };
/** The hill before it is cut: how high over the lowest field. */
export function hill(noise2D: Noise, t: Terrace, x: number, z: number) {
  const dx = x - t.x, dz = z - t.z, far = Math.hypot(dx, dz), a = Math.atan2(dz * t.mx - dx * t.mz, -(dx * t.mx + dz * t.mz)), part = Math.abs(a) / Math.PI, out = smoothstep(14, 60, far);
  // Spurs stand out of it and hollows lie between them, so that no bank runs as with a compass.
  const r = far + out * (7.5 * Math.sin(a * 5 + t.own) + 5 * Math.sin(a * 9 - t.own * 2) + 9 * noise2D(x / 70 + t.own, z / 70) + 2.5 * noise2D(x / 24, z / 24 - t.own)), k = Math.min(1, Math.max(0, (r - LOW) / (TOP - LOW)));
  slope.r = r; slope.a = a; slope.y = RISE * (1 - smoothstep(0.4, 0.84, part)) * (0.72 * k + 0.28 * k * k);
  slope.rim = TOP + 10 + (LOW + 16 - TOP - 10) * smoothstep(0.5, 0.88, part);
  // Two ways go up through it: there the hill is as it was.
  const swing = 0.05 * Math.sin(r / 13 + t.own), aside = Math.min(Math.abs(a - 0.62 - swing), Math.abs(a + 0.78 + swing)) * r;
  slope.way = r > LOW - 1 ? 1 - smoothstep(WAY / 2, WAY / 2 + 0.9, aside) : 0;
  return slope;
}

const TAU = Math.PI * 2;
export const STEPS = RISE / STEP;
/** How many fields lie side by side on a step, and how far along that row a place is. */
const inRow = (step: number) => Math.max(3, Math.round(((LOW + (step / STEPS) * (TOP - LOW)) * 5) / LONG));
const along = (step: number, n: number, r: number, a: number) => (a / TAU + dice(step, 7, 5)) * n + 0.1 * Math.sin(r / 9 + step);
const idOf = (step: number, n: number, cell: number) => 2 + step * 64 + ((cell % n) + n) % n;
/** Where in its row the water of a field runs over its bank to the one below, 0 to 1, or a number no place is near: not upon a bank that parts two fields down there. */
function runsOver(step: number, n: number, cell: number) {
  const id = idOf(step, n, cell), at = 0.28 + 0.44 * dice(id, 6, 23);
  if (dice(id, 8, 29) > 0.9) return 9;
  const below = inRow(step - 1), turn = along(step - 1, below, LOW + (step / STEPS) * (TOP - LOW), ((cell + at) / n - dice(step, 7, 5)) * TAU);
  return Math.abs(turn - Math.floor(turn) - 0.5) < 0.36 ? at : 9;
}
/** How low the bank of `step` lies there for the water that runs over it, 0 to 1. */
export function notch(step: number, r: number, a: number) {
  if (step < 1 || step >= STEPS) return 0;
  const n = inRow(step), turn = along(step, n, r, a), cell = Math.floor(turn);
  return 1 - smoothstep(0.55, 1.7, (Math.abs(turn - cell - runsOver(step, n, cell)) * TAU * r) / n);
}
/** A place on the hill by the way one faces from its middle, 0 uphill, and how far off it is. */
const spot = (t: Terrace, a: number, far: number) => { const c = Math.cos(a), s = Math.sin(a); return { x: t.x - (t.mx * c + t.mz * s) * far, z: t.z - (t.mz * c - t.mx * s) * far }; };
/** The way one faces to a place `turn` along the row of `step`, `r` up the hill. */
const faces = (step: number, n: number, turn: number, r: number) => ((turn - 0.1 * Math.sin(r / 9 + step)) / n - dice(step, 7, 5)) * TAU;

/** Where water runs over a bank: the middle of the bank's outer edge there, the way uphill, and how high the upper field's water stands. */
export interface Spill { x: number; z: number; ux: number; uz: number; top: number; id: number }
export function spillsOf(noise2D: Noise, t: Terrace): Spill[] {
  const out: Spill[] = [];
  for (let step = 1; step < STEPS; step++) for (let n = inRow(step), cell = 0; cell < n; cell++) {
    const id = idOf(step, n, cell), at = runsOver(step, n, cell);
    if (at > 1) continue;
    let a = faces(step, n, cell + at, LOW), far = 0;
    for (const by of [1, 1, 0.1]) {
      const way = a;
      for (far = LOW - 8; far < REACH - 30; far += by) { const { x, z } = spot(t, way, far); if (hill(noise2D, t, x, z).y >= step * STEP) break; }
      if (by > 0.5) a = faces(step, n, cell + at, slope.r);
    }
    if (far >= REACH - 30) continue;
    const { x, z } = spot(t, a, far), { y } = hill(noise2D, t, x, z), gx = hill(noise2D, t, x + 1, z).y - y, gz = hill(noise2D, t, x, z + 1).y - y, l = Math.hypot(gx, gz) || 1;
    out.push({ x, z, ux: gx / l, uz: gz / l, top: t.y + step * STEP, id });
  }
  return out;
}
/** The lines along which the low banks run that no wall holds: about the round field, and between two that lie side by side. A place every metre and a half. */
export function banksOf(noise2D: Noise, t: Terrace): { wide: number; high: number; line: { x: number; z: number }[] }[] {
  const round: { x: number; z: number }[] = [], out = [{ wide: BANK - 0.2, high: 0, line: round }], n = 88;
  for (let q = 0; q <= n; q++) { const a = (q / n) * TAU; let far = LOW - 9; for (; far < LOW + 12; far += 0.1) { const { x, z } = spot(t, a, far); if (hill(noise2D, t, x, z).r >= LOW) break; } round.push(spot(t, a, far)); }
  for (let step = 0; step < STEPS; step++) for (let m = inRow(step), cell = 0; cell < m; cell++) {
    let line: { x: number; z: number }[] = [], a = faces(step, m, cell, LOW);
    for (let far = LOW - 6; far < REACH - 30; far += 1.5) {
      const { x, z } = spot(t, a, far), { y, r, rim, way } = hill(noise2D, t, x, z), on = y > step * STEP + 0.02 && y < (step + 1) * STEP && r < rim - 1.5 && way < 0.3;
      a = faces(step, m, cell, r);
      if (on) line.push({ x, z }); else if (line.length) { if (line.length > 1) out.push({ wide: 0.35, high: step * STEP, line }); line = []; }
    }
  }
  return out;
}

/** How a column lies in the fields `t`, where the land without them is `land` high. */
export function fieldAt(noise2D: Noise, t: Terrace, x: number, z: number, land: number) {
  const { y, r, a, rim, way } = hill(noise2D, t, x, z), out = fieldHere, much = 1 - smoothstep(0, BACK, r - rim);
  out.much = much; out.water = 0; out.field = 0; out.way = 0; out.wall = 0;
  if (much === 0) { out.y = land; return out; }
  const steep = Math.hypot(hill(noise2D, t, x + 1, z).y - y, hill(noise2D, t, x, z + 1).y - y), step = Math.floor(y / STEP), wide = STEP / Math.max(steep, 0.012), into = (y / STEP - step) * wide;
  // Along a step a low bank parts one field from the next; and where one runs over into the field below its bank is low.
  const n = inRow(step), turn = along(step, n, r, a), cell = Math.floor(turn), across = (0.5 - Math.abs(turn - cell - 0.5)) * ((TAU * r) / n);
  const round = y < 0.02 && r < LOW, lip = round ? 1 - smoothstep(-BANK - 0.5, -BANK, r - LOW) : 0, top = step * STEP;
  const front = 1 - smoothstep(BANK, BANK + 0.7, into), flat = y < 0.02 ? 0 : Math.max(front * (1 - LAP * (front > 0 ? notch(step, r, a) : 0)), 1 - smoothstep(0.55, 1.1, across));
  const up = Math.min(1, Math.max(0, (into - wide) / WALL + 1)), run = up > 0 ? notch(step + 1, r, a) : 0;
  const open = round ? lip : y < 0.02 ? 0 : (1 - Math.max(front, flat)) * (into < wide - WALL ? 1 : 0), held = smoothstep(0, -2.5, r - rim) * (1 - way);
  const cut = y < 0.02 ? OVER - open * (OVER + DEEP) : top + flat * OVER - open * DEEP + (STEP + OVER * (1 - LAP * run)) * up;
  out.field = round ? 1 : idOf(step, n, cell);
  out.way = way * much; out.wall = up * held;
  const lot = dice(out.field, 5, 17);
  out.kind = round || lot < 0.5 ? MIRROR : lot < 0.88 ? RICE : FERN;
  out.y = land + (t.y + y + (cut - y) * held - land) * much;
  if (much === 1 && out.y < t.y + top - 0.02) out.water = t.y + top;
  return out;
}

/** Whether nothing with a trunk grows there: on the fields, their banks, and before them, where one sees them from. */
export function bareAt(noise2D: Noise, t: Terrace, x: number, z: number) {
  const { r, a, rim } = hill(noise2D, t, x, z), front = smoothstep(0.55, 0.8, Math.abs(a) / Math.PI);
  return r - rim < -6 + 40 * front;
}
