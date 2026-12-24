import { describe, it, expect, beforeAll } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { chunkTrees } from '../../src/world/farTrees.ts';

// A tree drawn on a far hill (world/farTrees.js) is the tree the generator roots there: the same column, kind and turn,
// standing at the same height. If they part, the forest a player walks toward rearranges itself as it loads.
const SEED = 12345;
let generate;
beforeAll(async () => {
  let handler;
  const posted = [];
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
  await import('../../src/world/terrain.worker.js');
  handler({ data: { type: 'init', payload: { seed: SEED, ground: 'smooth' } } });
  generate = (cx, cz) => {
    posted.length = 0;
    handler({ data: { type: 'generate', payload: { cx, cz } } });
    return posted.find((m) => m.type === 'chunk_mesh').payload.trees;
  };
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
});
