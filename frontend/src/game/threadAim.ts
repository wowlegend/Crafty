// threadAim.ts: whom the binding's thread would go to: what the sign says and what the press does are read from here, both. A great stag once wore the sign
// from further off than the thread went, and answered the press with "nobody here" (playtest, 31 Dec 2026). Walls are
// the caller's to ask about (player/snare.ts). Pure.
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { canPlayerDamage } from '../combat/targeting.ts';
import { isBindable } from './allegiance.ts';
import { bodySizeOf } from './mobSlide.ts';
import { SNARE_ARC } from './soulbind.ts';
import { isBeaten } from './spare.ts';

/** How far the thread goes, to a body's near side; and round whoever stands by one that lies beaten, metres and full arc. */
export const THREAD_M = 16;
const BESIDE_M = 6, BESIDE_ARC = Math.PI * 1.2;
const FEET = 0.5, OFF_AIM = 2.5;

/** Those it could ever be for, the best aimed at first, a near one before a far one. `dir` is not levelled: aim where you look. `wider`: what a relic adds to the arc. */
export function inThread(mobs: Iterable<Mob>, from: Point, dir: Point, now: number, wider = 0): Mob[] {
  const found: { e: Mob; by: number }[] = [], half = Math.min(Math.PI, (SNARE_ARC + wider) / 2);
  const level = Math.hypot(dir.x, dir.z) || 1e-6;
  for (const e of mobs) {
    if (!canPlayerDamage(e) || !isBindable(e.type) || e.missionHidden) continue;
    const [w, h, d] = bodySizeOf(e), dx = e.position.x - from.x, dz = e.position.z - from.z, flat = Math.hypot(dx, dz), far = Math.max(0, flat - (w + d) / 4);
    if (far > THREAD_M) continue;
    // Anywhere on it, from its feet to its head, is on it.
    const foot = e.position.y - FEET, looks = from.y + (dir.y / level) * flat, y = Math.max(foot, Math.min(foot + h + FEET, looks)) - from.y;
    const long = Math.hypot(flat, y) || 1e-6, off = flat < w / 2 ? 0 : Math.acos(Math.max(-1, Math.min(1, (dx * dir.x + y * dir.y + dz * dir.z) / long))) - Math.atan2(w / 2, Math.max(0.5, flat));
    if (Math.abs(y) > THREAD_M || !(off <= half || far <= BESIDE_M && off <= BESIDE_ARC / 2 && isBeaten(e, now))) continue;
    found.push({ e, by: far * (1 + OFF_AIM * Math.max(0, off)) });
  }
  return found.sort((a, b) => a.by - b.by).map(({ e }) => e);
}
