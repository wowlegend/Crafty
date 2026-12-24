import { beforeAll, describe, expect, it } from 'vitest';
import { climateNoise, seedClimate } from '../../world/climate.ts';
import { cavesKnown, cavesNear, type Cave } from '../../world/caves/where.ts';
import { FUNGUS_GLOW_M, fungiOf, fungusGlows, glowOf, rootOf } from '../../world/caves/growth.ts';
import { floorAt, insideOf } from '../../world/caves/shape.ts';
import { CHUNK_SIZE, chunkOf } from '../../world/chunkLayout.ts';
import { growCave, type Shape } from './grow.ts';

let caves: Cave[] = [];
beforeAll(() => { seedClimate(12345); while (!cavesKnown(climateNoise(), 0, 0, 700)); caves = cavesNear(climateNoise(), 0, 0, 700).slice(0, 6); });
const grow = (cave: Cave, gone: number[] = []) => growCave({ cave, gone, glows: [], fine: false });
/** Every corner of a shape, in the world. */
const corners = (s: Shape, { mouth }: Cave) => Array.from({ length: s.position.length / 3 }, (_, i) => ({ x: s.position[i * 3] + mouth.x, y: s.position[i * 3 + 1] + mouth.y, z: s.position[i * 3 + 2] + mouth.z }));

describe('what grows in a cave', () => {
  it('leaves the way clear: over the open floor nothing hangs lower than a head, and nothing stands on it', () => {
    expect(caves.length, 'SETUP: caves to look at').toBeGreaterThan(3);
    for (const cave of caves) {
      const { stone, wood, fungi } = grow(cave), low = [stone, wood, fungi].flatMap((s) => corners(s, cave)).filter((p) => {
        const n = cave.nodes.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a)), floor = floorAt(cave, p.x, n.y + 1.5, p.z);
        // Rubble no higher than a step is walked over.
        return insideOf(cave, p.x, floor + 1.3, p.z) > 1.5 && p.y > floor + 0.7 && p.y < floor + 2.3;
      });
      expect(low, cave.id).toEqual([]);
    }
  });

  it('keeps its fungi off the ore, and a cave with diamond in it has none that shine blue', () => {
    for (const cave of caves) {
      expect(fungiOf(cave).length, cave.id).toBeGreaterThan(8);
      for (const f of fungiOf(cave)) for (const v of cave.veins) expect(Math.hypot(f.x - v.x, f.y - v.y, f.z - v.z)).toBeGreaterThan(v.r + 1);
      const [r, g] = glowOf(cave.tier);
      if (cave.veins.some((v) => v.ore === 'diamond') && cave.tier >= 2) expect(r).toBeGreaterThan(g * 2);
    }
  });

  it('loses what held on to rock that is dug away, and its light with it', () => {
    const cave = caves[0], whole = grow(cave), n = whole.roots.length / 3, held = rootOf(fungiOf(cave)[0]).join();
    const fungus = Array.from({ length: n }, (_, i) => i).findLast((i) => whole.roots.subarray(i * 3, i * 3 + 3).join() === held)!; // the timbers come right before the fungi
    for (const [kind, id] of [['fungi', fungus], ['wood', fungus - 2], ...[37, 210, 400].map((i) => ['stone', i] as const)] as const) {
      const without = grow(cave, [id]), was = whole[kind].position, now = without[kind].position, less = was.length - now.length, from = now.findIndex((v, i) => v !== was[i]);
      expect(less, `SETUP: piece ${id} of ${n} is one of the ${kind}`).toBeGreaterThan(0);
      // What is left is what was there, with one piece out of it, and it holds on where it did.
      expect(now.subarray(from).findIndex((v, i) => v !== was[from + less + i]), `the ${kind} that is left with piece ${id} gone`).toBe(-1);
      expect(without.roots, `the pieces left with ${id} gone`).toEqual(whole.roots);
    }
    const f = fungiOf(cave)[0], [x, y, z] = rootOf(f), cx = chunkOf(f.x), cz = chunkOf(f.z), at = [x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE].join();
    const lit = fungusGlows([cave], cx, cz, () => true), dug = fungusGlows([cave], cx, cz, (...cell) => cell.join() !== at);
    expect(lit.every((l) => l.r === FUNGUS_GLOW_M)).toBe(true);
    expect(dug).toHaveLength(lit.length - 1);
  });
});
