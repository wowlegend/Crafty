// solid.ts: what of the Wanderer bears a foot (world/wandererHere.ts), out of its own picture: the tops of its body, and every side of it, for
// while it lies in the land as a hill. As finely as it is drawn: its stones are strewn anew for every grid, and beside coarser ones whoever stood at it was in the rock to the hips. PURE: a helper runs it.
import { SIZE } from '../../world/wandererSize.ts';
import { BONES, type Bone, type Sculpted } from './sculpt.ts';

/** Metres, in the bone's own space. */
export interface Ground { points: Float32Array; corners: Uint32Array }
export const CARRIES = ['chest', 'pelvis', 'head'] as const satisfies readonly Bone[];

/** The triangles of one bone, those that look up or all of them. */
function part({ place, told }: Sculpted, bone: Bone, up: boolean): Ground {
  const seat = new Map<string, number>(), points: number[] = [], corners: number[] = [], b = BONES.indexOf(bone), at = (i: number, k: number) => place[i * 3 + k]! * SIZE;
  for (let i = 0; i < place.length / 3; i += 3) {
    if (told[i * 4] !== b) continue;
    const u = [0, 1, 2].map((k) => at(i + 1, k) - at(i, k)), v = [0, 1, 2].map((k) => at(i + 2, k) - at(i, k)), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], long = Math.hypot(...n);
    if (long < 1e-6 || (up && n[1]! / long < 0.2)) continue;
    for (const j of [i, i + 1, i + 2]) {
      const key = [0, 1, 2].map((k) => Math.round(at(j, k) * 50)).join();
      let s = seat.get(key);
      if (s === undefined) { s = points.length / 3; seat.set(key, s); points.push(at(j, 0), at(j, 1), at(j, 2)); }
      corners.push(s);
    }
  }
  return { points: Float32Array.from(points), corners: Uint32Array.from(corners) };
}

export interface Solid { tops: Ground[]; walls: Ground[] }
export const solidOf = (drawn: Sculpted): Solid => ({ tops: CARRIES.map((bone) => part(drawn, bone, true)), walls: BONES.map((bone) => part(drawn, bone, false)) });
