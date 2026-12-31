// lightStag.ts: THE STAG OF LIGHT. When it is late, a great stag goes through the woods that is nothing but small lights, as if every spark that ever flew up from a
// fire had gone there. It walks its own round and stops now and then with its head up. Whoever runs at it sees it burst and drift away between the trees, and it comes
// together again when they have gone; whoever stands still may have it walk by within reach of a hand. Where it walks follows from the world, the night and the clock
// alone, so friends see one stag. Pure: render/LightStag.tsx draws it.
import { hash01 } from '../game/grassVariation.ts';
import { smoothstep } from '../utils/maths.ts';
import type { BiomeName } from './biomeTable.ts';

/** A square of land that may have one, metres, and how far off one is still seen. */
export const CELL = 240, SEEN = 150;
/** Metres a second at a walk; seconds it walks and stands by turns; how much larger than life it is. */
export const WALKS = 1.35, GOES_S = 27, STANDS_S = 8, GREAT = 1.55;
const WOODS: Partial<Readonly<Record<BiomeName, number>>> = { forest: 0.85, taiga: 0.85, jungle: 0.6, snow: 0.45, swamp: 0.45, meadow: 0.4, plains: 0.3 };
const TAU = Math.PI * 2, STEPS = 240;

/** How far it is there at this share of a day (0 dawn, 0.5 dusk): from two hours after dusk till the first grey. */
export const lateEnough = (share: number) => smoothstep(0.6, 0.64, share) * (1 - smoothstep(0.92, 0.95, share));

export interface Stands { x: number; z: number; yaw: number; /** Metres walked since the night began. */ gone: number; /** 1 while it walks, 0 while it stands. */ walks: number }
/** The round one of them walks: a loop with bays in it, told by how far along it one is. */
export class Round {
  readonly key: string; readonly x: number; readonly z: number; readonly long: number;
  private readonly at: Float32Array; private readonly upTo: Float32Array; private readonly from: number;
  constructor(key: string, x: number, z: number, dice: (n: number) => number) {
    this.key = key; this.x = x; this.z = z;
    const wide = 30 + dice(1) * 16, a = dice(2) * TAU, b = dice(3) * TAU, hand = dice(4) < 0.5 ? 1 : -1;
    this.at = new Float32Array((STEPS + 1) * 2); this.upTo = new Float32Array(STEPS + 1);
    for (let i = 0; i <= STEPS; i++) {
      const w = (i / STEPS) * TAU, r = wide * (1 + 0.26 * Math.sin(2 * w + a) + 0.13 * Math.sin(3 * w + b));
      this.at[i * 2] = x + Math.sin(w * hand) * r; this.at[i * 2 + 1] = z + Math.cos(w * hand) * r;
      if (i) this.upTo[i] = this.upTo[i - 1]! + Math.hypot(this.at[i * 2]! - this.at[i * 2 - 2]!, this.at[i * 2 + 1]! - this.at[i * 2 - 1]!);
    }
    this.long = this.upTo[STEPS]!;
    this.from = dice(5) * this.long;
  }
  private place(far: number): readonly [number, number] {
    const m = ((far % this.long) + this.long) % this.long;
    let lo = 0, hi = STEPS;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.upTo[mid]! <= m) lo = mid; else hi = mid; }
    const k = (m - this.upTo[lo]!) / (this.upTo[hi]! - this.upTo[lo]! || 1), p = this.at;
    return [p[lo * 2]! + (p[hi * 2]! - p[lo * 2]!) * k, p[lo * 2 + 1]! + (p[hi * 2 + 1]! - p[lo * 2 + 1]!) * k];
  }
  /** Where it is `t` seconds into its night. */
  when(t: number): Stands {
    const turn = GOES_S + STANDS_S, k = Math.floor(t / turn), u = t - k * turn, ramp = 1.6;
    // It gathers way and comes to a stand, each over a second and a half.
    const walks = smoothstep(0, ramp, u) * (1 - smoothstep(GOES_S - ramp, GOES_S, u));
    const whole = GOES_S - ramp, eased = u <= ramp ? intoIt(u / ramp) * ramp : u < GOES_S - ramp ? u - ramp / 2 : u < GOES_S ? whole - intoIt((GOES_S - u) / ramp) * ramp : whole;
    const gone = (k * whole + eased) * WALKS, far = this.from + gone, [x, z] = this.place(far), [ax, az] = this.place(far + 1.2), [bx, bz] = this.place(far - 1.2);
    return { x, z, yaw: Math.atan2(ax - bx, az - bz), gone, walks };
  }
}
/** The way made while smoothstep(0, 1) rises to `u`. */
const intoIt = (u: number) => u * u * u - 0.5 * u * u * u * u;

export interface Land { biome: BiomeName; isWater: boolean }
/** The stag of a square of land on night `night`, or null. */
export function stagIn(cx: number, cz: number, seed: number, night: number, landAt: (x: number, z: number) => Land): Round | null {
  const dice = (n: number) => hash01(cx * 7919 + n * 131 + night * 17, cz * 6047 + n * 53, (seed | 0) + night * 101);
  for (let i = 0; i < 3; i++) {
    const x = (cx + 0.25 + dice(20 + i * 2) * 0.5) * CELL, z = (cz + 0.25 + dice(21 + i * 2) * 0.5) * CELL, here = landAt(x, z), likely = WOODS[here.biome] ?? 0;
    if (here.isWater || Math.hypot(x, z) < 120) continue;
    return dice(9) < likely ? new Round(`${cx}_${cz}_${night}`, x, z, dice) : null;
  }
  return null;
}

/** How near one may come before it goes to pieces, metres, by how fast they go. */
export const shyOf = (speed: number) => (speed < 0.35 ? 2.2 : speed < 3 ? 6.5 : 13);
/** Seconds it takes to burst, how long it is gone, how near nobody may be before it comes together again, and how long that takes. */
export const BURSTS_S = 2.6, GONE_S = 9, BACK_M = 20, GATHERS_S = 4;
