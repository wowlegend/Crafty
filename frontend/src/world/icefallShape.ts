// The ice of a frozen waterfall (icefalls.ts) as one shape. Pure.
import { Vector3 } from 'three';
import { smoothstep } from '../utils/maths.ts';
import { dice, STEP, type GroundAt, type Icefall } from './icefalls.ts';

/** What is drawn of one and what of it is solid, in metres from its foot. `ice`: metres across and along, how thin it is there (1 an icicle's tip), and 0 in a groove to 1 on a pillar's crown. */
export interface IceShape { position: Float32Array; normal: Float32Array; ice: Float32Array; index: Uint32Array; /** Its face alone, of a sixth of the corners: from afar. */ far: Uint32Array; reach: number; solid: { position: Float32Array; index: Uint32Array } }
/** A smooth wander between -1 and 1. */
const wander = (t: number, own: number) => { const i = Math.floor(t), f = t - i, s = f * f * (3 - 2 * f); return (dice(i + own) * (1 - s) + dice(i + 1 + own) * s) * 2 - 1; };

/** An icefall as one shape, each pillar of it some corners across. */
export function iceOf({ way, wide, lands, own, foot }: Icefall, at: GroundAt): IceShape {
  const position: number[] = [], normal: number[] = [], ice: number[] = [], index: number[] = [], far: number[] = [], rows = way.length - 1, pillars = Math.round(wide / 0.8), ACROSS = pillars * 5, hard: number[] = [], corners: number[] = [];
  const up = new Vector3(), side = new Vector3(), along = new Vector3();
  /** Out of the rock at (x, z). */
  const facing = (x: number, z: number) => up.set(at(x - 0.7, z) - at(x + 0.7, z), 1.4, at(x, z - 0.7) - at(x, z + 0.7)).normalize();
  const depths: number[][] = [], foots: Vector3[][] = [], outs: Vector3[][] = [], masses = Math.max(2, Math.round(wide / 3.4));
  way.forEach((p, i) => {
    const a = way[Math.max(0, i - 3)]!, b = way[Math.min(rows, i + 3)]!, l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, down = Math.min(1, i / lands);
    // What fell on the ground froze there: a heap at the foot, and out of it a sheet that runs a few steps and gives out.
    const heap = Math.exp(-(((i - lands - 1) / 5.5) ** 2)), out = smoothstep(lands, lands + 5, i);
    const half = (wide / 2) * (0.62 + 0.38 * Math.sqrt(down)) * (1 + heap * 0.12 + out * 0.12), reaches = (n: number) => 1 + 0.36 * wander(i * 0.09, own + n) + 0.1 * wander(i * 0.37, own + n + 3), sides = [reaches(11), reaches(17)] as const;
    depths.push([]); foots.push([]); outs.push([]);
    for (let j = 0; j <= ACROSS; j++) {
      const u = (j / ACROSS) * 2 - 1, bent = u * half * sides[u < 0 ? 0 : 1] + 0.35 * wander(i * 0.09 + 40, own + 5), x = p.x - dz * bent, z = p.z + dx * bent;
      // A few great masses, each of a handful of pillars with deep grooves between, and every one as thick as it likes, thicker the farther it has come down free.
      const m = (u * 0.5 + 0.5) * masses + 0.3 * wander(i * 0.07 + 9, own + 61), M = Math.floor(m), mass = Math.sin((m - M) * Math.PI) ** 0.8 * (0.35 + 1.25 * dice(M * 5.1 + own + 90)) * (1 + 0.3 * wander(i * 0.17 + M * 9, own + 67));
      const q = (u * 0.5 + 0.5) * pillars + 0.3 * wander(i * 0.13 + j * 0.02, own + 23), n = Math.floor(q), crown = Math.sqrt(Math.max(0, Math.sin((q - n) * Math.PI))), fat = 0.3 + 0.9 * dice(n + own) ** 1.6 + 0.3 * wander(i * 0.3 + n * 7, own + 31);
      const begins = 7 * dice(n + own + 71), born = smoothstep(begins, begins + 6, i), ends = 1 - smoothstep(rows - 3 - 9 * dice(n * 0.37 + own + 83), rows, i), edge = Math.max(0, 1 - Math.abs(u) ** 5), free = 0.7 + 0.05 * Math.min(14, p.since);
      const hung = (0.2 + mass * free * 1.1 + crown * fat * (0.5 + 0.25 * mass) * free * (1 - 0.8 * heap) + p.ledge * 0.35) * (1 - out), lain = heap * (1.05 + 0.6 * wander(j * 0.19 + i * 0.11, own + 47) + 0.3 * wander(j * 0.6 + i * 0.4, own + 43)) + out * (0.16 + 0.1 * wander(j * 0.31, own + 53));
      const d = edge > 0 ? Math.min(3.2, Math.max(0.1, hung) + lain) * edge ** 0.45 * born * ends - 0.14 * (1 - edge * born * ends) : -0.3;
      const outward = facing(x, z).clone(), c = new Vector3(x, at(x, z), z);
      depths[i]!.push(d); outs[i]!.push(outward); foots[i]!.push(c.clone());
      c.addScaledVector(outward, d);
      position.push(c.x - foot.x, c.y - foot.y, c.z - foot.z); normal.push(0, 0, 0); ice.push(bent + own % 97, i * STEP, 0, Math.min(1, crown * edge * (0.55 + 0.45 * Math.min(1, mass)) + heap * 0.5 + out * 0.3));
    }
  });
  const N = ACROSS + 1;
  for (let i = 0; i < rows; i++) for (let j = 0; j < ACROSS; j++) { const a = i * N + j, b = a + N; index.push(a, a + 1, b, a + 1, b + 1, b); }
  for (let i = 0; i < rows; i += 3) for (let j = 0; j < ACROSS; j += 2) { const a = i * N + j, b = Math.min(rows, i + 3) * N + j; far.push(a, a + 2, b, a + 2, b + 2, b); }
  // How it faces, from its own corners.
  const read = (v: number, into: Vector3) => into.set(position[v * 3]!, position[v * 3 + 1]!, position[v * 3 + 2]!), other = new Vector3();
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= ACROSS; j++) {
    read(Math.min(rows, i + 1) * N + j, along).sub(read(Math.max(0, i - 1) * N + j, other));
    read(i * N + Math.min(ACROSS, j + 1), side).sub(read(i * N + Math.max(0, j - 1), other));
    side.cross(along).normalize();
    if (side.dot(outs[i]![j]!) < 0) side.negate();
    normal.splice((i * N + j) * 3, 3, side.x, side.y, side.z);
  }

  // Icicles hang off each ledge's lip, before the pillars under it and as far down as there is air; the longest off the greatest drops.
  const hang = (c: Vector3, long: number, r: number, across: number, down: number) => {
    const SIDES = 6, rings = [[0, 1], [0.12, 0.92], [0.5, 0.5], [0.82, 0.22]] as const, first = position.length / 3, lean = (dice(across * 3.1 + down) - 0.5) * 0.12;
    for (const [t, w] of rings) for (let s = 0; s < SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), k = w * r * (1 + 0.18 * wander(t * 5 + s, across));
      position.push(c.x + x * k + lean * t - foot.x, c.y - long * t - foot.y, c.z + z * k - foot.z); normal.push(x, 0.12, z); ice.push(across + a * r, down + long * t, 0.35 + 0.6 * t, 1);
    }
    position.push(c.x + lean - foot.x, c.y - long - foot.y, c.z - foot.z); normal.push(0, -1, 0); ice.push(across, down + long, 1, 1);
    for (let k = 0; k + 1 < rings.length; k++) for (let s = 0; s < SIDES; s++) { const a = first + k * SIDES + s, b = first + k * SIDES + ((s + 1) % SIDES); index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); }
    const tip = first + rings.length * SIDES;
    for (let s = 0; s < SIDES; s++) index.push(tip - SIDES + s, tip - SIDES + ((s + 1) % SIDES), tip);
  };
  way.forEach((p, i) => {
    // A lip is where the rock begins to fall away; and the lip of the whole.
    if (i < 3 || i > lands - 3 || !(way[i - 1]!.since === 0 && p.since > 0) && i !== 4) return;
    const free = way.slice(i).findIndex((q) => q.ledge > 0.5), room = free < 0 ? (lands - i) * STEP : free * STEP;
    if (room < 2.4) return;
    for (let k = 0; k < pillars * 3.2; k++) {
      const r = (n: number) => dice(k * 7.7 + i * 3.3 + n + own), j = Math.min(ACROSS, Math.max(0, Math.round((0.06 + 0.88 * r(1)) * ACROSS))), row = Math.min(rows, i + Math.floor(r(2) * 3)), long = Math.min(room * 0.75, 0.7 + 5.2 * r(3) ** 2.4);
      const c = foots[row]![j]!.clone().addScaledVector(outs[row]![j]!, Math.max(0.1, depths[row]![j]! * (0.8 + 0.35 * r(4))));
      hang(c, long, 0.05 + 0.055 * long * (0.7 + 0.6 * r(5)), j * 0.24 + own % 97, row * STEP);
    }
  });

  // What of it is solid: its face without its grooves.
  const COLS = Math.max(4, Math.round(wide / 1.6)), ROWS = Math.max(3, Math.round(rows / 2));
  for (let i = 0; i <= ROWS; i++) for (let j = 0; j <= COLS; j++) {
    const row = Math.round((i / ROWS) * rows), col = Math.round((j / COLS) * ACROSS), near = [-2, -1, 0, 1, 2].map((d) => depths[row]![Math.min(ACROSS, Math.max(0, col + d))]!), c = foots[row]![col]!.clone().addScaledVector(outs[row]![col]!, Math.max(...near) * 0.88);
    hard.push(c.x - foot.x, c.y - foot.y, c.z - foot.z);
    if (i && j) { const v = i * (COLS + 1) + j, w = v - COLS - 1; corners.push(w - 1, w, v - 1, w, v, v - 1); }
  }
  let reach = 0;
  for (let v = 0; v < position.length; v += 3) reach = Math.max(reach, Math.hypot(position[v]!, position[v + 1]!, position[v + 2]!));
  return { position: new Float32Array(position), normal: new Float32Array(normal), ice: new Float32Array(ice), index: new Uint32Array(index), far: new Uint32Array(far), reach, solid: { position: new Float32Array(hard), index: new Uint32Array(corners) } };
}
