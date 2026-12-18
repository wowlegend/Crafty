import { describe, it, expect, beforeAll } from 'vitest';

// WHAT SMOOTH GROUND COSTS TO BUILD (registry REVIEW:world-w2:bench-gate). Smooth ground is generated and meshed in the
// same worker call as cubes were, so its cost is read against the cube path's on the same machine, in the same
// process, over the same chunks: a ratio, which a slow or loaded runner moves far less than a millisecond ceiling.
// Measured 2026-12-18 in this harness, three runs: 1.66 to 1.71 (smooth about 14.3 ms a chunk, cubes about 8.5, seed
// 12345). Of the smooth path's cost the surface mesher itself is about 2.5 ms; the rest is the columns and the field
// with their apron. The ceiling sits a quarter over the measure: room for a runner's noise, and red once the smooth path
// grows by about a third of the cube path's cost (a mesher run three times over reads 2.2 to 2.3; run twice, about 2.0).
// Time is this thread's CPU time, not the wall clock: on a busy runner the wall clock also counts the time the thread
// waits for a core, which the longer smooth path pays more of (wall-clock best-of-5 read 2.14 and 2.20 on CI; on a
// 4-core box under six spinning loops it read 1.9 to 2.7). Each round's two paths are read as a pair over the same
// chunks and the median pair stands, so one round that a burst of load or a collection lands in cannot move it. Thread
// CPU time with the median of 9 pairs read 1.61 to 1.73 idle and 1.59 to 1.73 under those six loops.
// The meadow (world/meadow.js) stands each grass clump on the smooth mesh in the same call: with it, three wall-clock runs read
// 1.66 to 1.76. Its first cut, one-metre buckets with no solved triangles, read 2.36 and failed here.
const CEILING = 2.1;
const ROUNDS = 9;
const SIDE = 4; // 16 chunks a round, each round on ground no earlier round built (the worker caches nothing by key)

let handler;
const posted = [];
const send = (type, payload) => handler({ data: { type, payload } });
beforeAll(async () => {
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
  await import('../../src/world/terrain.worker.js');
});

/** CPU milliseconds a chunk, generate and mesh, over a SIDE x SIDE block of wild chunks at (x0, z0), after one warm chunk. */
function msPerChunk(ground, x0, z0) {
  send('init', { seed: 12345, ground });
  send('generate', { cx: x0 - 1, cz: z0 - 1 });
  posted.length = 0;
  const start = process.threadCpuUsage();
  for (let i = 0; i < SIDE; i++) for (let j = 0; j < SIDE; j++) send('generate', { cx: x0 + i, cz: z0 + j });
  const spent = process.threadCpuUsage(start);
  const ms = (spent.user + spent.system) / 1000 / (SIDE * SIDE);
  expect(posted.filter((m) => m.type === 'chunk_mesh'), `SETUP: ${ground} built every chunk`).toHaveLength(SIDE * SIDE);
  return ms;
}

describe('smooth ground costs a bounded multiple of cubes to build', () => {
  it(`the median of ${ROUNDS} paired rounds stays under ${CEILING}x the cube path`, () => {
    const smooth = [], cubes = [];
    for (let r = 0; r < ROUNDS; r++) {
      // Wild land (about 1.6 km out) with hills, valleys and water; the two paths build the same chunks each round.
      const x0 = 100 + r * SIDE, z0 = 40;
      smooth.push(msPerChunk('smooth', x0, z0));
      cubes.push(msPerChunk('cubes', x0, z0));
    }
    const pairs = smooth.map((ms, r) => ms / cubes[r]).sort((a, b) => a - b);
    const ratio = pairs[(ROUNDS - 1) / 2];
    expect(ratio, `pairs ${pairs.map((p) => p.toFixed(2)).join(', ')}`).toBeLessThan(CEILING);
  });
});
