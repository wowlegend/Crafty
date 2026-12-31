import { describe, it, expect, beforeAll, vi } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { chunkTrees, FAR_TREE_STRIDE } from '../../src/world/farTrees.ts';
import { whenDrawn } from '../_support/whenLoaded.js';
import { ringSpot } from '../../src/world/ringSpot.ts';

// A tree drawn on a far hill (world/farTrees.js) is the tree the generator roots there: the same column, kind and turn,
// standing at the same height. If they part, the forest a player walks toward rearranges itself as it loads.
const SEED = 12345;
/** A worker with modules of its own, as in a thread of its own: `ask` sends it a message, `posted` is what it has answered. */
async function threadOf(load) {
  vi.resetModules();
  const posted = [], own = { location: { href: '' }, postMessage: (m) => posted.push(m), onmessage: null };
  globalThis.self = own;
  await load();
  return { posted, ask(data) { globalThis.self = own; own.onmessage({ data }); } };
}
let land;
const enter = (seed) => land.ask({ type: 'init', payload: { seed, ground: 'smooth' } });
const generate = (cx, cz) => {
  land.posted.length = 0;
  land.ask({ type: 'generate', payload: { cx, cz } });
  return land.posted.find((m) => m.type === 'chunk_mesh').payload.trees;
};
beforeAll(async () => {
  land = await threadOf(() => import('../../src/world/terrain.worker.js'));
  enter(SEED);
});

describe('far trees are the generator\'s trees', () => {
  it('stand where, what and how high the generated ones do', () => {
    const { noise2D } = makeWorldNoise(SEED);
    let same = 0, only = 0, missing = 0;
    const kinds = new Set();
    // Home valley, a jungle, the taiga under the snow, a snowfield, a wild forest, the wood by home.
    for (const [x0, z0] of [[1, -4], [-60, 24], [12, 14], [40, -10], [-90, 60], [3, 3]]) {
      for (let cx = x0; cx < x0 + 3; cx++) {
        for (let cz = z0; cz < z0 + 3; cz++) {
          const real = new Map();
          const t = generate(cx, cz);
          for (let i = 0; i < t.length; i += 5) real.set(`${t[i]},${t[i + 2]}`, [t[i + 1], t[i + 3], t[i + 4]]);
          chunkTrees(noise2D, SEED, cx, cz, (x, y, z, kind, seed) => {
            const r = real.get(`${x},${z}`);
            if (!r) { only += 1; return; }
            real.delete(`${x},${z}`);
            expect(r[1], `kind at ${x}, ${z}`).toBe(kind);
            expect(r[2], `seed at ${x}, ${z}: every digit of it counts`).toBe(seed);
            expect(Math.abs(r[0] - y), `foot at ${x}, ${z}`).toBeLessThan(0.6);
            kinds.add(kind);
            same += 1;
          });
          missing += real.size;
        }
      }
    }
    expect(same).toBeGreaterThan(100);
    expect(kinds.size).toBeGreaterThan(3);
    expect(only + missing, `${only} far trees never grow, ${missing} grown trees are not seen from afar`).toBeLessThanOrEqual(same * 0.02);
  }, 60000);

  it('grow on no ruin\'s ground in any world, and are all seen: each worker is told only the seed', async () => {
    const [tx, tz] = [1, -3], [x0, z0] = [13, -19]; // round a great landmark of world 777, where the default world has none
    enter(777);
    const near = [];
    for (let cx = x0; cx < x0 + 3; cx++) for (let cz = z0; cz < z0 + 3; cz++) { const t = generate(cx, cz); for (let i = 0; i < t.length; i += 5) near.push(`${t[i]},${t[i + 2]}`); }
    const far = await threadOf(() => import('../../src/world/farLand.worker.ts'));
    far.ask({ type: 'seed', seed: 777, ring: ringSpot(), shut: [], generation: 1 });
    far.ask({ type: 'trees', tiles: [[tx, tz]] });
    await whenDrawn(() => far.posted.length, () => {});
    const { data } = far.posted.find((m) => m.type === 'trees'), seen = [];
    for (let i = 0; i < data.length; i += FAR_TREE_STRIDE) if (Math.floor(data[i] / 16) >= x0 && Math.floor(data[i] / 16) < x0 + 3 && Math.floor(data[i + 2] / 16) >= z0 && Math.floor(data[i + 2] / 16) < z0 + 3) seen.push(`${data[i]},${data[i + 2]}`);
    expect(near.length, 'SETUP: a wood').toBeGreaterThan(10);
    expect(seen.sort()).toEqual(near.sort());
  });

  it('and the maps they stand on are sent again to a page whose graphics card went with them', async () => {
    const far = await threadOf(() => import('../../src/world/farLand.worker.ts')), sent = () => far.posted.filter((m) => m.type === 'level');
    const world = { type: 'seed', seed: 777, ring: ringSpot(), shut: [], generation: 1 };
    far.ask(world);
    far.ask({ type: 'place', corners: Float64Array.from({ length: 10 }, () => -192) });
    const first = await whenDrawn(() => sent()[0], () => {});
    far.ask({ type: 'again' });
    const again = await whenDrawn(() => sent()[1], () => {});
    far.ask({ ...world, generation: 2 }); // it need not go on to the finer ones
    expect(again).toMatchObject({ level: first.level, ox: first.ox, oz: first.oz });
    expect(again.h).toEqual(first.h);
  });
});
