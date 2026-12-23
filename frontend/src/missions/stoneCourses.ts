// stoneCourses.ts — the dressed stone a mission's rooms wear: every face of the blueprint's blocks that a player can see, drawn
// a centimetre proud of the voxels in photographed stone (render/surface.ts). The voxels under it stay what is walked on.
import * as THREE from 'three';
import { cornerAO } from '../world/vertexAO.js';
import { AIR, UNTOUCHED, planCell } from './blueprint.ts';

type Plan = Parameters<typeof planCell>[0];
export interface Part { floor: THREE.BufferGeometry; wall: THREE.BufferGeometry }
/** One corner of a face: where it is, how open (0 to 1), the course of stone it belongs to, and whether a roof is over it. */
export interface Corner { x: number; h: number; z: number; open: number; course: number; indoors: boolean; side: boolean }
export type Shade = (c: Corner) => readonly [number, number, number];

const PROUD = 0.01;
/** A ceiling is lit from the ground alone, whose bounce is yellow: its stone leans blue so it still reads as the walls'. */
const UNDER = [0.72, 0.84, 1.12] as const;
const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

/**
 * The faces of every `block` cell of `plan`, floors apart from walls and ceilings. A face toward land the blueprint never
 * touched is left out below `ground`, where only earth can be.
 */
export function stonework(...of: Parameters<typeof stoneworkSteps>): Part {
  const steps = stoneworkSteps(...of);
  for (;;) { const { done, value } = steps.next(); if (done) return value; }
}

/** The same, a course at a time, for a frame to stop between them: a temple's is a twentieth of a second. */
export function* stoneworkSteps(plan: Plan, block: number, ground: number, shade: Shade): Generator<void, Part> {
  const solid = (x: number, h: number, z: number) => { const b = planCell(plan, x, h, z); return b !== AIR && (b !== UNTOUCHED || h < ground); };
  const parts = { floor: { p: [] as number[], n: [] as number[], c: [] as number[] }, wall: { p: [] as number[], n: [] as number[], c: [] as number[] } };
  for (let h = plan.h0; h < plan.h0 + plan.nh; h++, yield) for (let z = plan.z0; z < plan.z0 + plan.nz; z++) for (let x = plan.x0; x < plan.x0 + plan.nx; x++) {
    if (planCell(plan, x, h, z) !== block) continue;
    for (const [i, j, k] of FACES) {
      if (solid(x + i, h + j, z + k)) continue;
      let indoors = false;
      for (let up = h + j + 1; !indoors && up < plan.h0 + plan.nh; up++) indoors = planCell(plan, x + i, up, z + k) === block;
      const into = parts[j > 0 ? 'floor' : 'wall'];
      // The face's own two ways, turned so that u x v is the way out.
      const u = i ? [0, i, 0] : j ? [0, 0, j] : [k, 0, 0], v = i ? [0, 0, 1] : j ? [1, 0, 0] : [0, 1, 0];
      const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const at = (s: number, t: number) => solid(x + i + u[0] * s + v[0] * t, h + j + u[1] * s + v[1] * t, z + k + u[2] * s + v[2] * t);
        // Round an outer edge both faces reach out to meet each other.
        const reach = (w: readonly number[], s: number) => (solid(x + w[0] * s, h + w[1] * s, z + w[2] * s) ? 0.5 : 0.5 + PROUD) * s;
        const ru = reach(u, a), rv = reach(v, b), o = (d: number, n: number) => 0.5 + n * (0.5 + PROUD) + u[d] * ru + v[d] * rv;
        const p = [x + o(0, i), h + o(1, j), z + o(2, k)];
        const open = cornerAO(at(a, 0), at(0, b), at(a, b)) / 3;
        const c = shade({ x: p[0], h: p[1], z: p[2], open, course: h, indoors, side: j === 0 });
        return { p, open, c: j < 0 ? c.map((e, d) => e * UNDER[d]) : c };
      });
      // Split along the brighter way, so a dark corner stays in its corner.
      const order = corner[0].open + corner[2].open >= corner[1].open + corner[3].open ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
      for (const q of order) { into.p.push(...corner[q].p); into.n.push(i, j, k); into.c.push(...corner[q].c); }
    }
  }
  const geometry = ({ p, n, c }: { p: number[]; n: number[]; c: number[] }) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Int8BufferAttribute(n.map((e) => e * 127), 3, true));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    return g;
  };
  return { floor: geometry(parts.floor), wall: geometry(parts.wall) };
}

/** Stone that has stood out in the weather: no two stretches quite the same. */
export const weathered = (tone: THREE.Color, { x, h, z }: Pick<Corner, 'x' | 'h' | 'z'>) => tone.multiplyScalar(0.98 + 0.045 * Math.sin(x * 1.31 + z * 0.77) + 0.045 * Math.sin(z * 1.93 - x * 0.41 + h));
