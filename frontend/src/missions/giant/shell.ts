// shell.js — the shell a player stands on, as triangles: the plan's outline turned round. The model is sculpted over the same
// outline, so this stays the giant's collider.
import type { RigidBody } from '@dimforge/rapier3d-compat';
import type { V3 } from '../../game/movingGround.ts';
import type { HoldSpec } from '../../travel/climb.ts';
import { BELLY, PROFILE, VINES, shellPoint } from './plan.ts';

const ROUND = 84;
/** The hollow under the crown, where the treasure lies: outside in, down from the crown's edge to its floor. */
export const HOLLOW: ReadonlyArray<readonly [number, number]> = [[3.2, 16.2], [2.8, 15.9], [2.3, 15.1], [1.7, 14.72], [0, 14.72]];

/** { vertices, indices } of the shell, belly closed, wound to face out. `hollow` leaves the crown's hole open: crownPlug shuts it. */
export function shellMesh(hollow = false, round = ROUND): { vertices: Float32Array; indices: Uint32Array } {
  const top = hollow ? [...PROFILE.filter(([r]) => r > 3.2), ...HOLLOW] : PROFILE;
  const rings = [...[...BELLY].reverse(), ...top]; // the belly's middle, out to the rim, up and in to the crown
  const v: number[] = [], idx: number[] = [], start: number[] = [];
  const p: V3 = { x: 0, y: 0, z: 0 };
  for (const [r, y] of rings) {
    start.push(v.length / 3);
    if (r === 0) { v.push(0, y, 0); continue; }
    for (let i = 0; i < round; i++) { shellPoint(r, y, (i / round) * 2 * Math.PI, p); v.push(p.x, p.y, p.z); }
  }
  for (let k = 1; k < rings.length; k++) {
    const a = start[k - 1]!, b = start[k]!, lone = rings[k - 1]![0] === 0, tip = rings[k]![0] === 0;
    for (let i = 0; i < round; i++) {
      const j = (i + 1) % round;
      if (lone) idx.push(a, b + j, b + i);
      else if (tip) idx.push(a + i, a + j, b);
      else idx.push(a + i, a + j, b + j, a + i, b + j, b + i);
    }
  }
  return { vertices: new Float32Array(v), indices: new Uint32Array(idx) };
}

/** The points of the lid over the hollow, a flat hull. */
export function crownPlug(): Float32Array {
  const v: number[] = [0, 16.4, 0];
  const p: V3 = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 20; i++) for (const y of [16.2, 15.7]) { shellPoint(3.3, y, (i / 20) * 2 * Math.PI, p); v.push(p.x, p.y, p.z); }
  return new Float32Array(v);
}

/** The vines as holds (travel/climb.js) on `body`. */
export function vineHolds(body: RigidBody): HoldSpec[] {
  return VINES.map((v) => {
    const a = shellPoint(v.from[0], v.from[1], v.a), b = shellPoint(v.to[0], v.to[1], v.a);
    // Out of the face at the vine: across the strip and up it, outward.
    const e = 0.02, q = shellPoint(v.from[0], v.from[1], v.a + e), o = shellPoint(v.from[0], v.from[1], v.a - e);
    const tx = q.x - o.x, tz = q.z - o.z, ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    let n = { x: uy * tz, y: uz * tx - ux * tz, z: -uy * tx };
    if (n.x * a.x + n.z * a.z < 0) n = { x: -n.x, y: -n.y, z: -n.z };
    const l = Math.hypot(n.x, n.y, n.z);
    return { on: body, a, b, n: { x: n.x / l, y: n.y / l, z: n.z / l }, half: v.half };
  });
}
