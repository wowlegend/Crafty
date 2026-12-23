import { describe, it, expect, beforeAll } from 'vitest';

// WHAT SMOOTH GROUND COSTS TO BUILD (registry REVIEW:world-w2:bench-gate). Smooth ground is generated and meshed in the
// same worker call as cubes were, so its cost is read against the cube path's on the same machine, in the same
// process, over the same chunks: a ratio, which a slow or loaded runner moves far less than a millisecond ceiling.
// Measured 2026-12-23 in this harness: 1.87 to 1.92 idle, 1.86 to 2.03 under six spinning loops on 4 cores, 2.15 inside a
// full run of the suite. Smooth is about 7.5 ms a chunk there and cubes about 3.8 (under node alone, smooth is 4.4), from
// 14.3 and 8.5 before both paths' loops were rewritten: the cube path fell further, so the ratio stands higher over half
// the cost. A smooth chunk also builds its neighbours' blocks, 2.25 chunks of them for each it meshes in this square.
// The ceiling is red once the surface mesher's cost grows by twice itself (run three times over it reads 2.46 to 2.62;
// run twice, 2.27 to 2.31).
// Time is this thread's CPU time, not the wall clock: on a busy runner the wall clock also counts the time the thread
// waits for a core, which the longer smooth path pays more of. Each round's two paths are read as a pair over the same
// chunks and the median pair stands, so one round that a burst of load or a collection lands in cannot move it.
const CEILING = 2.35;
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
