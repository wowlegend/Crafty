// sealShapes.ts: the shapes of the great stone by each mission's place (Seal.tsx): its pieces, close by and from afar, and the round steps it stands on.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stocked } from '../stock.ts';
import { roll } from '../../utils/maths.ts';
import { breakDisc, fallen, stepHeight, type Broken, type Pose } from './shards.ts';

/** The stone: its radius and depth, the steps it stands on by how far out each ends, how tall one is. Metres. */
export const STONE = Object.freeze({ r: 2.35, deep: 0.62, ends: Object.freeze([4.1, 3.35, 2.6]), rise: 0.27 });
export const TOP = STONE.ends.length * STONE.rise;
const SUNK = 0.14;
/** How high its middle stands over the ground. */
export const MID = TOP + STONE.r - SUNK;
// Each built once: every place has the same stone, turned its own way.
const broke = (rings: number): { stone: Broken; broken: Pose[] } => {
  const stone = breakDisc(STONE.r, STONE.deep, 14, 4, rings);
  return { stone, broken: fallen(stone.shards, STONE.r, STONE.deep / 2, 4, (r) => stepHeight(r, STONE.ends, STONE.rise) - MID) };
};
export const close = stocked('seal close', () => broke(19));
/** From far off: the pieces as they lie, and as they stand, a mesh each. */
export const far = stocked('seal far', () => {
  const { stone, broken } = broke(6);
  const of = (pose: (i: number) => THREE.Matrix4) => mergeGeometries(stone.shards.map((s, i) => s.geometry.clone().applyMatrix4(pose(i))));
  const lying = of((i) => new THREE.Matrix4().compose(broken[i].at, broken[i].turn, new THREE.Vector3(1, 1, 1))), standing = of((i) => new THREE.Matrix4().setPosition(stone.shards[i].at));
  stone.shards.forEach((s) => s.geometry.dispose());
  return { lying, standing, seams: stone.seams };
});
/** Round steps, each a ring of worn slabs, deep enough to stand on a slope. */
export function stepsOf(ends: readonly number[], rise: number) {
  const slabs = ends.flatMap((out, ring) => {
    const inner = Math.max(0, (ends[ring + 1] ?? 0) - 0.12), n = Math.round(out * 2.7), top = (ring + 1) * rise;
    return Array.from({ length: n }, (_, i) => {
      const gap = 0.022 / out, a = ((i + 0.3 * roll(ring, i)) / n) * Math.PI * 2 + gap, b = ((i + 1 + 0.3 * roll(ring, (i + 1) % n)) / n) * Math.PI * 2 - gap;
      const edge = out - 0.07 * roll(ring + 3, i), shape = new THREE.Shape();
      shape.absarc(0, 0, edge, a, b, false);
      if (inner > 0) shape.absarc(0, 0, inner, b, a, true); else shape.lineTo(0, 0);
      const deep = ring === 0 ? 2.2 : rise + 0.05;
      const g = new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.045, bevelOffset: -0.045, bevelSegments: 2, curveSegments: 5 });
      return g.rotateX(-Math.PI / 2).translate(0, top - deep - 0.045 + 0.02 * (roll(ring + 9, i) - 0.5), 0);
    });
  });
  const steps = mergeGeometries(slabs);
  slabs.forEach((g) => g.dispose());
  return steps;
}
export const slabbed = stocked('seal steps', () => stepsOf(STONE.ends, STONE.rise));

/** The old court round the steps, from `inner` to `outer` metres out: three rounds of flags let into the earth, worn, sunk and tilted each its own way, some
 *  cracked across and some long gone, more of them the farther out. Nobody bumps into it: no flag stands higher than a pebble. */
export function courtOf(inner: number, outer: number) {
  const rounds = 3, wide = (outer - inner) / rounds, flags: THREE.BufferGeometry[] = [];
  for (let ring = 0; ring < rounds; ring++) {
    const near = inner + ring * wide, far = near + wide, n = Math.round(((near + far) / 2) * (4.6 - ring * 0.5)), off = roll(ring, 51);
    for (let i = 0; i < n; i++) {
      if (roll(ring * 97 + i, 52) < [0.06, 0.16, 0.38][ring]!) continue;
      const a = ((i + off + 0.22 * roll(ring * 97 + i, 53)) / n) * Math.PI * 2, b = ((i + 1 + off + 0.22 * roll(ring * 97 + ((i + 1) % n), 53)) / n) * Math.PI * 2, gap = 0.028 / far;
      // Cracked across, some of them, and the halves have parted.
      const cuts = roll(ring * 97 + i, 54) < 0.3 ? [a, a + (b - a) * (0.35 + 0.3 * roll(i, 55)), b] : [a, b];
      for (let k = 0; k + 1 < cuts.length; k++) {
        const id = ring * 331 + i * 2 + k, from = cuts[k]! + gap, to = cuts[k + 1]! - gap * (k + 2 < cuts.length ? 0.4 : 1), shape = new THREE.Shape(), worn = 0.05 + 0.1 * roll(id, 56);
        const corner = (r: number, t: number) => new THREE.Vector2(Math.cos(t) * r, Math.sin(t) * r), cut = worn / far;
        shape.setFromPoints([corner(near + 0.03, from), corner(far - 0.03 - worn * roll(id, 57), from), corner(far - 0.03, from + cut), corner(far - 0.03, (from + to) / 2), corner(far - 0.03, to - cut * roll(id, 58)), corner(far - 0.03 - worn, to), corner(near + 0.03, to), corner(near + 0.02, (from + to) / 2)]);
        const g = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.022, bevelOffset: -0.022, bevelSegments: 2, curveSegments: 1 }).rotateX(-Math.PI / 2);
        const mid = corner((near + far) / 2, (from + to) / 2), lean = (n2: number) => (roll(id, n2) - 0.5) * 0.06;
        g.translate(-mid.x, -0.138, mid.y).rotateX(lean(59)).rotateZ(lean(60)).translate(mid.x, 0.012 + 0.034 * roll(id, 61), -mid.y);
        flags.push(g);
      }
    }
  }
  const court = mergeGeometries(flags);
  flags.forEach((g) => g.dispose());
  return court;
}
