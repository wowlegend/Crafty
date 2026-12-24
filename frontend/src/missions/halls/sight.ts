// sight.ts — from where inside a blueprint's rooms the world outside can be seen at all. Underground or behind a wall it cannot, and
// then its grass, its woods and its sky need not be drawn (ShutIn.tsx). Pure: a worker works it out.
import { AIR, UNTOUCHED, planCell, type Blueprint } from '../blueprint.ts';

/** Metres to a side of the cubes it is known for. */
const CUBE = 2;
/** For every cube of the blueprint's bounds, whether an eye in it, or in one beside it, sees out. */
export interface Outlook { x0: number; h0: number; z0: number; nx: number; nh: number; nz: number; seen: Uint8Array }

/** `sky`: from this height up, land the blueprint never touched is air. Every door counts as open, and what a player can dig away as dug. */
export function outlook(plan: Blueprint, sky: number, digs: readonly number[] = []): Outlook {
  const { x0, h0, z0 } = plan, nx = Math.ceil(plan.nx / CUBE), nh = Math.ceil(plan.nh / CUBE), nz = Math.ceil(plan.nz / CUBE);
  const cell = (x: number, h: number, z: number) => { const b = planCell(plan, x, h, z); return digs.includes(b) ? AIR : b; }, outside = (x: number, h: number, z: number) => h >= sky && cell(x, h, z) === UNTOUCHED;
  // The mouths of it: air with open country beside it.
  const mouths: [number, number, number][] = [];
  for (let h = h0; h < h0 + plan.nh; h++) for (let z = z0; z < z0 + plan.nz; z++) for (let x = x0; x < x0 + plan.nx; x++) {
    if (cell(x, h, z) === AIR && (outside(x + 1, h, z) || outside(x - 1, h, z) || outside(x, h, z + 1) || outside(x, h, z - 1) || outside(x, h + 1, z))) mouths.push([x + 0.5, h + 0.5, z + 0.5]);
  }
  const clear = (ax: number, ah: number, az: number, [bx, bh, bz]: readonly [number, number, number]) => {
    const dx = bx - ax, dh = bh - ah, dz = bz - az, n = Math.ceil(Math.hypot(dx, dh, dz) / 0.2);
    for (let k = 1; k < n; k++) { const t = k / n; if (cell(Math.floor(ax + dx * t), Math.floor(ah + dh * t), Math.floor(az + dz * t)) !== AIR) return false; }
    return true;
  };
  const sees = new Uint8Array(nx * nh * nz);
  for (let j = 0; j < nh; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const at = i + nx * (k + nz * j);
    look: for (let e = 0; e < CUBE ** 3; e++) {
      const x = x0 + i * CUBE + (e & 1), z = z0 + k * CUBE + ((e >> 1) & 1), h = h0 + j * CUBE + (e >> 2);
      if (cell(x, h, z) !== AIR) continue;
      for (const m of mouths) if (clear(x + 0.5, h + 0.5, z + 0.5, m)) { sees[at] = 1; break look; }
    }
  }
  // A step before the view opens, what is in it is there.
  const seen = new Uint8Array(sees.length);
  for (let j = 0; j < nh; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    for (let e = 0; e < 27 && !seen[i + nx * (k + nz * j)]; e++) {
      const a = i + (e % 3) - 1, b = j + (Math.floor(e / 3) % 3) - 1, c = k + Math.floor(e / 9) - 1;
      if (a >= 0 && b >= 0 && c >= 0 && a < nx && b < nh && c < nz && sees[a + nx * (c + nz * b)]) seen[i + nx * (k + nz * j)] = 1;
    }
  }
  return { x0, h0, z0, nx, nh, nz, seen };
}
/** Whether an eye at a local point may see out: so it may from anywhere that is not in the rooms' own air. */
export function seesOut(o: Outlook, plan: Blueprint, x: number, h: number, z: number) {
  if (planCell(plan, Math.floor(x), Math.floor(h), Math.floor(z)) !== AIR) return true;
  return o.seen[Math.floor((x - o.x0) / CUBE) + o.nx * (Math.floor((z - o.z0) / CUBE) + o.nz * Math.floor((h - o.h0) / CUBE))] === 1;
}
