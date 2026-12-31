// springs.ts: the swamp's mushrooms throw whoever lands on them, or runs against a low one, back into the air (world/caps.ts). The harder they come
// down the higher they go, so low ones are the way up to the tall ones and a tall one the way over the wood.
import { BODY_OVER_FEET_M } from '../combat/swingOrigin.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import { lawHere } from '../world/climate.ts';
import { capsNear, type StandingCap } from '../world/capsNear.ts';

/** m/s off a low one and off a tall one, the most of all, and how much of a fall comes back. */
const LOW = 20, TALL = 24, MOST = 30, BACK = 0.95;
/** Under the law of the great caps (world/law.ts) each throws so much harder, and one goes from crown to crown to the tops of the towers. */
const HARDER = 1.35;
/** So far under a tall one's skin the soles may have come, metres. A runner's foot meets the rim of a low one at any height. */
const INTO_M = 0.7;

interface Spring extends StandingCap { up: number }
/** How hard each throws. */
export const springOf = (c: StandingCap): Spring => ({ ...c, up: c.kind === 'stool' ? LOW : TALL });
let near: Spring[] = [], from: readonly StandingCap[] = near;
/** How fast a body whose soles are at `feet` and that falls at `vy` is thrown up by one of `caps`, m/s, or 0. `dt` is the frame's: a slow one falls far in it. */
export function thrownBy(caps: readonly Spring[], feet: Readonly<Point>, vy: number, dt: number): number {
  if (vy > 1) return 0;
  for (const s of caps) {
    const d = Math.hypot(feet.x - s.x, feet.z - s.z) / (s.wide * 1.04);
    if (d >= 1) continue;
    const skin = s.y + s.top - s.deep * (1 - Math.sqrt(1 - d * d));
    if (feet.y < skin + 0.12 && feet.y > skin - Math.max(s.up === LOW ? s.top + 0.3 : INTO_M, -vy * dt * 1.6)) return Math.min(MOST, Math.max(s.up, -vy * BACK));
  }
  return 0;
}

const feet = { x: 0, y: 0, z: 0 };
/** This frame's throw for the player, whose body's middle is at `pos`, m/s, or 0; heard and seen. */
export function sprung(pos: Readonly<Point>, vy: number, dt: number): number {
  const caps = capsNear(pos.x, pos.z);
  if (!caps.length) return 0;
  const k = lawHere() === 'caps' ? HARDER : 1;
  if (caps !== from) { from = caps; near = caps.map(springOf); }
  feet.x = pos.x; feet.y = pos.y - BODY_OVER_FEET_M; feet.z = pos.z;
  const up = thrownBy(near, feet, vy / k, dt * k) * k; // no fall counts for more than it was
  if (up) {
    useGameStore.getState().playSpatialSound?.('capSpring', [feet.x, feet.y, feet.z], 1.25 - (up - LOW) * 0.025, 30);
    GameMethods.spawnLootPop?.({ x: feet.x, y: feet.y, z: feet.z }, '#FFE7B0');
  }
  return up;
}
