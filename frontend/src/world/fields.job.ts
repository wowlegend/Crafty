// fields.job.ts: the water of the terraced fields near a place (terraces.ts), as the strips it is drawn in: a tenth of a second of work, off the page.
import { climateNoise, seedClimate } from './climate.ts';
import { fieldsWithin } from './heightAt.ts';
import { wallsOf, type Walls } from './fieldWalls.ts';
import { fieldAt, REACH, SPILL, spillsOf, type Terrace } from './terraces.ts';
import type { Tell } from '../utils/helper.worker.ts';

/** `dug`: the cells of the one hillside that (x, z) is the middle of which players left as air, as the store names them. */
export interface AskedFields { seed: number; x: number; z: number; m: number; dug?: readonly string[] }
/** `own`: what stands in a strip's field, and its dice; of water that runs over a bank, `SPILL`, its dice, how far across it and how far along, metres. */
export interface FieldWater { key: string; x: number; y: number; z: number; position: Float32Array; own: Float32Array; index: Uint32Array; walls: Walls }
export type FieldsThere = AskedFields & { fields: FieldWater[] };

/** The longest strip, metres: its corners are all that carries the dice of its field. */
const LONGEST = 24;
/** Where the water is drawn over the number that the ground beneath it has (smoothChunk.ts draws that half a metre up). */
const LIFT = 0.53;
const NONE: ReadonlySet<string> = new Set();
export function waterOf(t: Terrace, dug: ReadonlySet<string> = NONE): FieldWater {
  const noise = climateNoise(), N = REACH * 2, x0 = t.x - REACH, z0 = t.z - REACH, level = new Float32Array(N * N), field = new Uint16Array(N * N), kind = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const at = fieldAt(noise, t, x0 + i, z0 + j, 0), k = j * N + i;
    if (at.water) { level[k] = at.water; field[k] = at.field; kind[k] = at.kind; }
  }
  /** Whether the ground under water that stands `high` lies so deep that the water would hang over it: a hole of one cell is a deeper pool. */
  const hangs = (x: number, z: number, high: number) => dug.has(`${x}_${high - 1}_${z}`) && dug.has(`${x}_${high - 2}_${z}`);
  // It runs a metre into its banks all round, so that it is they that end it.
  const wide = new Int32Array(N * N).fill(-1);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i;
    if (level[k]) { wide[k] = k; continue; }
    for (const n of [k - 1, k + 1, k - N, k + N, k - N - 1, k - N + 1, k + N - 1, k + N + 1]) if (level[n]! && (wide[k]! < 0 || level[n]! > level[wide[k]!]!)) wide[k] = n;
  }
  if (dug.size) for (let k = 0; k < N * N; k++) if (wide[k]! >= 0 && hangs(x0 + (k % N), z0 + Math.floor(k / N), level[wide[k]!]!)) wide[k] = -1;
  const position: number[] = [], own: number[] = [], index: number[] = [];
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const from = wide[j * N + i]!;
    if (from < 0) continue;
    let to = i + 1;
    while (to < N - 1 && to - i < LONGEST) { const n = wide[j * N + to]!; if (n < 0 || field[n] !== field[from] || level[n] !== level[from]) break; to++; }
    const v = position.length / 3, y = level[from]! + LIFT - t.y, a = i - REACH, b = to - REACH, c = j - REACH, dice = (field[from]! * 0.6180339) % 1;
    position.push(a, y, c, b, y, c, b, y, c + 1, a, y, c + 1);
    for (let q = 0; q < 4; q++) own.push(kind[from]!, dice, 0, 0);
    index.push(v, v + 2, v + 1, v, v + 3, v + 2);
    i = to - 1;
  }
  // Where a field runs over, its water goes down the bank in a thread as wide as an arm is long, and some way out over the next.
  const stands = (x: number, z: number) => fieldAt(noise, t, Math.floor(x), Math.floor(z), 0).water;
  for (const s of spillsOf(noise, t)) {
    if (stands(s.x + s.ux * 2.9, s.z + s.uz * 2.9) !== s.top) continue;
    const low = stands(s.x - s.ux * 2.4, s.z - s.uz * 2.4);
    if (!low || low >= s.top) continue;
    if (dug.size && [1.2, 0.1, -0.6].some((far) => [1, 2].some((down) => dug.has(`${Math.floor(s.x + 0.5 + s.ux * far)}_${s.top - down}_${Math.floor(s.z + 0.5 + s.uz * far)}`)))) continue;
    // Level with the field over the bank, down the face of its wall, and some way out over the water below.
    const top = s.top + LIFT + 0.03, down = low + LIFT + 0.03;
    const line: [far: number, y: number][] = [[2.5, top], [1.2, top], [0.1, top], [-0.42, top - 0.02], [-0.56, top - 0.16], [-0.66, top - 0.5], [-0.78, (top + down) / 2], [-0.98, down + 0.1], [-1.15, down], [-1.9, down], [-2.9, down]];
    let run = 0;
    line.forEach(([far, y], k) => {
      const v = position.length / 3, wide = 0.5 + 0.13 * Math.max(0, k - 6), x = s.x + 0.5 + s.ux * far - t.x, z = s.z + 0.5 + s.uz * far - t.z;
      if (k) run += Math.hypot(far - line[k - 1]![0], y - line[k - 1]![1]);
      for (const side of [-1, 1]) { position.push(x - s.uz * side * wide, y - t.y, z + s.ux * side * wide); own.push(SPILL + 0.9 * Math.min(1, Math.max(0, (k - 6) / 4)), (s.id * 0.6180339) % 1, side, run); }
      if (k) index.push(v - 2, v, v - 1, v - 1, v, v + 1);
    });
  }
  return { key: `${t.x}_${t.z}`, x: t.x, y: t.y, z: t.z, position: new Float32Array(position), own: new Float32Array(own), index: new Uint32Array(index), walls: wallsOf(noise, t, dug) };
}

export const job = (data: AskedFields, tell: Tell) => {
  seedClimate(data.seed);
  const fields = fieldsWithin(climateNoise(), data.x, data.z, data.m).map((t) => waterOf(t, new Set(data.dug)));
  tell({ ...data, fields } satisfies FieldsThere, fields.flatMap(({ walls: w, ...f }) => [f.position, f.own, f.index, w.position, w.normal, w.own, w.index, w.far].map((a) => a.buffer)) as ArrayBuffer[]);
};
