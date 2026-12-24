// crown.ts — what stands round the Shadow Dragon's floor: the great blades of the horizon, the ring of lesser ones, the gate, and what
// has broken off them. Places and sizes are scripts/art/build-landmark.py's (`lair`), whose walls the player bumps into. Metres, y up, the
// gate to the south. Pure.
import { Pile, rnd, type Shard } from './shards.ts';

const inward = (x: number, z: number): readonly [number, number] => { const l = Math.hypot(x, z) || 1; return [-x / l, -z / l]; };
/** The five that lean together over the north of the floor: x, z, height, half its width, and how far its tip leans. */
export const GREAT = [[0, -47, 92, 8.5, -3, 13], [-15, -43, 66, 6.6, 7, 10], [16, -44, 72, 7, -8, 11], [-29, -36, 44, 5.4, 9, 8], [30, -35, 40, 5.4, -10, 7]] as const;
const N = 34;
/** Every blade that is a wall. */
export function blades(): Shard[] {
  const out: Shard[] = GREAT.map(([x, z, h, r, lx, lz], i) => ({ at: [x, 0, z], h, r, lean: [lx, lz], seed: 100 + i, sides: 7, sink: 6, turn: i * 0.7, vein: { to: inward(x, z), which: i % 4 } }));
  for (let i = 0; i < N; i++) {
    const a = (2 * Math.PI * i) / N, c = Math.cos(a), s = Math.sin(a);
    if (Math.abs(Math.atan2(Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2))) < 0.42) continue;
    const r = 33 + 7 * rnd(i, 1), h = 7 + 19 * rnd(i, 2) ** 1.6, l = h * (0.1 + 0.2 * rnd(i, 3)), x = c * r, z = -s * r;
    out.push({ at: [x, 0, z], h, r: 1.6 + h * 0.09, lean: [-c * l, s * l], seed: 200 + i, sides: 5 + (i % 3), turn: i, ...(i % 3 === 0 && { vein: { to: inward(x, z), which: i % 4 } }) });
    if (i % 2) out.push({ at: [x + 3.2 * Math.sin(i), 0, z - 3.2 * Math.cos(i)], h: h * 0.45, r: 1.3, lean: [0, 0], seed: 300 + i, sides: 5, turn: i * 2 });
  }
  for (const s of [-1, 1]) out.push({ at: [s * 11.5, 0, 36], h: 27, r: 3.4, lean: [-s * 6.5, -2], seed: 400 + s, sides: 6, turn: s, vein: { to: inward(s * 11.5, 20), which: s + 2 } });
  return out;
}
/** Where the chains are held down. */
export const ANCHORS = [[-20, -15], [21, -14], [28, 6]] as const;

/** All the glass there is: every blade with the splinters that grew at its foot, and the pieces that lie about. */
export function crown() {
  const glass = new Pile();
  const put = (s: Shard, young: number) => {
    glass.shard(s);
    for (let k = 0; k < young; k++) {
      // Splinters stand round its foot like a stook, leaning away from it, taller where they stand nearer.
      const d = (n: number) => rnd(s.seed, k, n), a = d(1) * Math.PI * 2, near = d(2), c = Math.cos(a), z = Math.sin(a), h = s.r * (0.7 + 2.6 * (1 - near) * d(3)) + 0.4, out = s.r * (0.66 + 0.42 * near);
      glass.shard({ at: [s.at[0] + c * out, 0, s.at[2] + z * out * 0.85], h, r: Math.min(h * 0.24, s.r * 0.34) * (0.7 + 0.5 * d(4)), lean: [c * h * (0.16 + 0.42 * near), z * h * (0.16 + 0.42 * near)], seed: s.seed * 31 + k, sides: 4 + (k % 3), sink: 1.2, turn: d(5) * 6 });
    }
  };
  for (const s of blades()) put(s, Math.round(Math.min(13, 3 + s.r * 1.3)));
  for (const [i, [x, z]] of ANCHORS.entries()) put({ at: [x, 0, z], h: 4.5, r: 2, lean: [0, 0], seed: 500 + i, sides: 6 }, 5);
  // What has fallen: most of it at the walls, a little of it out on the floor.
  for (let i = 0; i < 230; i++) {
    const d = (n: number) => rnd(i, 900 + n), a = d(1) * Math.PI * 2, r = i < 200 ? 25.5 + 12 * d(2) : 9 + 16 * d(2), size = (i < 200 ? 0.16 + 0.95 * d(3) ** 3 : 0.1 + 0.16 * d(3));
    if (Math.cos(a - Math.PI / 2) > 0.93) continue; // the way in is swept
    glass.chip([Math.cos(a) * r, size * 0.1, Math.sin(a) * r], size, 1000 + i);
  }
  return glass;
}

/** Where the heart hangs, over them all. */
export const HEART = [-2.5, 80, -30] as const;
/** The heart: a stone that never grew here, and the splinters it keeps about it. */
export function heart() {
  const stone = new Pile();
  stone.chip([0, 0, 0], 11, 7003, 1.9);
  for (let i = 0; i < 9; i++) { const a = i * 0.7 + rnd(i, 95) * 0.3, r = 6.5 + 3 * rnd(i, 96); stone.chip([Math.cos(a) * r, 5 * (rnd(i, 97) - 0.5) - 1, Math.sin(a) * r], 1.1 + 1.6 * rnd(i, 98), 7100 + i, 2.2); }
  return stone;
}
