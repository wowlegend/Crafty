// shell.js — the shell a player stands on, as triangles: the plan's outline turned round. The model is sculpted over the same
// outline, so this stays the giant's collider.
import { BARNACLES, BELLY, PROFILE, VINES, shellPoint } from './plan.js';

const ROUND = 84;

/** { vertices, indices } of the shell, belly closed, wound to face out. */
export function shellMesh(round = ROUND) {
  const rings = [...[...BELLY].reverse(), ...PROFILE]; // the belly's middle, out to the rim, up and in to the crown
  const v = [], idx = [];
  const p = {};
  const start = [];
  for (const [r, y] of rings) {
    start.push(v.length / 3);
    if (r === 0) { v.push(0, y, 0); continue; }
    for (let i = 0; i < round; i++) { shellPoint(r, y, (i / round) * 2 * Math.PI, p); v.push(p.x, p.y, p.z); }
  }
  for (let k = 1; k < rings.length; k++) {
    const a = start[k - 1], b = start[k], lone = rings[k - 1][0] === 0, tip = rings[k][0] === 0;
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
export function vineHolds(body) {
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

/** A barnacle's foot on the shell. */
export function barnacleAt(b) {
  let y = 0;
  for (let i = PROFILE.length - 1; i > 0; i--) if (b.r <= PROFILE[i - 1][0] && b.r >= PROFILE[i][0]) {
    y = PROFILE[i][1] + (PROFILE[i - 1][1] - PROFILE[i][1]) * ((b.r - PROFILE[i][0]) / (PROFILE[i - 1][0] - PROFILE[i][0]));
    break;
  }
  return shellPoint(b.r, y, b.a);
}
export const BARNACLE_FEET = BARNACLES.map(barnacleAt);
