import { describe, it, expect, beforeAll } from 'vitest';
import { createHash } from 'node:crypto';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';
import { keepUnchanged } from '../../src/world/chunkStreamer.js';

// SMOOTH LAND, PINNED. The smooth-ground gates say what the worker's meshes must mean; this one says they must not CHANGE,
// so a rewrite of the generator or a mesher meant to be invisible is held to it, over chunks that reach what they branch
// on: home, sea, river, range, dungeon and forest, three seeds, digs and placements in and beside the seam, a batch and
// every block of a chunk read back. The digests were taken from the worker as it was before its loops were rewritten for
// speed, through this same reading. It reads what the game ends up holding: arrays widened to 32 bits, a re-mesh made
// whole (keepUnchanged), and triangles as a set, since their order says only which are caves (world/caveCull.js).
// A change MEANT to move the land or its mesh re-pins these in the same commit, with the reason in its body.
const PINS = {
  '12345 home': '343774ed38401f430094d821',
  '12345 sea and river': 'dfba1e9b5d2b9838cbf9191f',
  '12345 range, dungeon, forest': '96228aa911f6b6ed5ca7c1ad',
  7: '2fa8d51e7474678e28244f40',
  987654: 'fb310783b36cbf7c3f680145',
  '12345 edits': '748c896d9c7771048c0d82c8',
  '12345 blocks': '1b4afec5bbfb52d190e9af18',
};
const PLACES = {
  '12345 home': [12345, [[0, 0], [-1, -1], [2, -3]]],
  '12345 sea and river': [12345, [[-375, -375], [2, 153]]],
  '12345 range, dungeon, forest': [12345, [[150, -150], [3, 6], [7, 9]]],
  7: [7, [[60, -70], [-90, 31]]],
  987654: [987654, [[100, 40], [45, 45]]],
};

let send, posted;
const held = new Map(); // the game's side: each chunk's mesh, whole
beforeAll(async () => {
  let handler;
  posted = [];
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
  await import('../../src/world/terrain.worker.js');
  send = (type, payload) => {
    posted.length = 0;
    handler({ data: { type, payload } });
    for (const m of posted) if (m.type === 'chunk_mesh') held.set(`${m.payload.cx},${m.payload.cz}`, keepUnchanged(m.payload, held.get(`${m.payload.cx},${m.payload.cz}`)));
  };
});

const start = (seed) => { held.clear(); send('init', { seed, ground: 'smooth' }); send('load_modifications', { modifications: [] }); };

/** Everything drawn or stood on of the chunks held, in the order they are named. */
function digest(chunks) {
  const h = createHash('sha256');
  const put = (name, a) => { h.update(`${name}:${a.length};`); h.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); };
  for (const [cx, cz] of chunks) {
    const m = held.get(`${cx},${cz}`);
    for (const k of ['positions', 'normals', 'colors', 'uvs', 'ao']) put(k, Float32Array.from(m[k]));
    const tris = new Float64Array(m.indices.length / 3);
    for (let t = 0; t < tris.length; t++) tris[t] = (m.indices[t * 3] * 2 ** 17 + m.indices[t * 3 + 1]) * 2 ** 17 + m.indices[t * 3 + 2];
    put('triangles', tris.sort());
    put('origins', m.meadow.origins);
    put('tints', m.meadow.tints);
    put('trees', m.trees);
    if (m.treeShape) { put('treeShape', m.treeShape.positions); put('treeTriangles', Uint32Array.from(m.treeShape.indices)); }
  }
  return h.digest('hex').slice(0, 24);
}

describe('the worker builds the land it built', () => {
  it.each(Object.entries(PLACES))('%s', (name, [seed, chunks]) => {
    start(seed);
    for (const [cx, cz] of chunks) send('generate', { cx, cz });
    expect(digest(chunks)).toBe(PINS[name]);
  });

  it('after digs, blocks and a batch across a corner where four chunks meet', () => {
    start(12345);
    const four = [[2, -3], [3, -3], [2, -2], [3, -2]];
    for (const [cx, cz] of four) send('generate', { cx, cz });
    const edit = (x, y, z, blockType) => send('update_block', { cx: 2, cz: -3, x, y, z, blockType });
    for (const y of [60, 56, 54, 53, 52, 51, 50, 30, 12]) { edit(15, y, 15, 0); edit(7, y, 7, 0); }
    edit(15, 51, 14, 14); edit(3, 58, 3, 16); edit(8, 255, 8, 14);
    const cells = [];
    for (let k = 0; k < 6; k++) for (let y = 48; y < 54; y++) cells.push({ x: 3 * CHUNK_SIZE - 3 + k, y, z: -2 * CHUNK_SIZE - 1 });
    send('edit_cells', { id: 1, blockType: 3, cells });
    send('edit_cells', { id: 2, blockType: 0, cells: cells.slice(9, 24) });
    expect(digest(four)).toBe(PINS['12345 edits']);
  });

  it('every block of a chunk: its ores, its caves, a dungeon and its trees', () => {
    start(12345);
    const h = createHash('sha256');
    for (const [cx, cz] of [[3, 6], [7, 9]]) {
      const cells = [];
      for (let y = 0; y < 90; y++) for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) cells.push({ x: cx * CHUNK_SIZE + x, y, z: cz * CHUNK_SIZE + z });
      send('edit_cells', { id: 3, blockType: 0, cells });
      const { broken } = posted.find((m) => m.type === 'cells_edited').payload;
      expect(broken.length).toBeGreaterThan(8000);
      h.update(broken.map((b) => `${b.x},${b.y},${b.z}:${b.blockType}`).join(';'));
    }
    expect(h.digest('hex').slice(0, 24)).toBe(PINS['12345 blocks']);
  });
});
