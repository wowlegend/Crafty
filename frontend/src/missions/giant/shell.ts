// shell.js — the shell a player stands on, as triangles: the plan's outline turned round. The model is sculpted over the same
// outline, so this stays the giant's collider.
import type { RigidBody } from '@dimforge/rapier3d-compat';
import type { V3 } from '../../game/movingGround.ts';
import type { HoldSpec } from '../../travel/climb.ts';
import { BELLY, PROFILE, VINES, shellPoint } from './plan.ts';

const ROUND = 84;

/** { vertices, indices } of the shell, belly closed, wound to face out. */
export function shellMesh(round = ROUND): { vertices: Float32Array; indices: Uint32Array } {
  const rings = [...[...BELLY].reverse(), ...PROFILE]; // the belly's middle, out to the rim, up and in to the crown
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
