import { describe, it, expect, beforeAll } from 'vitest';
import { COVER_KIND, PROP_STRIDE } from '../../src/world/coverKinds.js';
import { createHash } from 'node:crypto';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';
import { parseGroundParam } from '../../src/world/groundMode.js';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { columnSurface } from '../../src/world/columnSurface.js';

// SMOOTH LAND IN THE WORKER (World W2 U2; brief docs/superpowers/plans/2026-12-13-world-w2-smooth-land-brief.md). The
// worker module assigns self.onmessage at import, so it runs here behind a stand-in `self`, as in world-seed-gates.
//
// Off, the switch changes nothing: the digests below pin every array a chunk_mesh carries, its grass tops and its trees.
// They were taken before smooth land existed (e1a5c80) and retaken twice: when dungeons kept out of the home anchor
// (world/dungeonStamp.js roomOverlapsHome), which took the room out of chunk (0, 0), and when standing trees left the
// mesh for their models (world/treeSpots.js); (-375, -375), a chunk with no tree, kept its digest through both. Chunk
// (0, 0) holds the Hearth's pad and its apron (world/homeAnchor.js HEARTH_APRON), and its digest is the one with it,
// retaken when the land round the pad and the buildings' terraces was eased to their height (world/heightAt.js
// hearthGrade), no tree grew within HEARTH_CLEAR of the pad, and the stone of the pad and terraces ran deep enough to
// read as ground (homeAnchor.js PLINTH_DEPTH). The wild chunks (-375, -375) and (2, 153) were retaken when World W2's
// regions widened the climate there (world/heightAt.js climateFields), and (-375, -375) again when a river's carving
// reached into its shore-ramp share (world/heightAt.js riverAt); the home valley's two kept theirs. On, natural ground
// is one smooth surface and only what was built or grown on it is cubes; two chunks meet without a crack, before and
// after a dig on their seam. The digests hold the mesh and the trees; the ground
// cover has its own checks below.
const TODAY = [
  [2, -3, 'c917fc7fd7ac64766e0b384cfe165478'],
  [0, 0, '4ddb5479884145f79f2c4b58ea558cdc'],
  [-375, -375, '51998b239af9bf48d052e51e76bbd29f'],
  [2, 153, '9566318805904ef2ac31721d9d78c39a'],
];
// Natural ground's blocks (grass, dirt, stone, sand, snow, the ores): none of them is ever a cube on unbuilt land.
const GROUND = new Set([1, 2, 3, 4, 5, 10, 11, 12, 13]);

let posted;
let send;
beforeAll(async () => {
  posted = [];
  let handler;
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
  await import('../../src/world/terrain.worker.js');
  send = (type, payload) => handler({ data: { type, payload } });
});

const meshesOf = (fn) => {
  posted.length = 0;
  fn();
  return posted.filter((m) => m.type === 'chunk_mesh').map((m) => m.payload);
};
const generate = (cx, cz) => {
  const [m] = meshesOf(() => send('generate', { cx, cz }));
  expect(m, `SETUP: no mesh for chunk (${cx}, ${cz})`).toBeTruthy();
  return m;
};
const digest = (m) => {
  const h = createHash('sha256');
  for (const k of ['positions', 'normals', 'colors', 'uvs', 'indices', 'ao']) h.update(Buffer.from(m[k].buffer));
  h.update(Buffer.from(m.trees.buffer));
  if (m.treeShape) for (const k of ['positions', 'indices']) h.update(Buffer.from(m.treeShape[k].buffer));
  return h.digest('hex').slice(0, 32);
};

/** The chunk's smooth triangles in world coordinates, each vertex rounded so equal points compare equal. */
function smoothTriangles(m) {
  const { positions: p, colors: c, indices: ix } = m;
  const key = (i) => `${(p[i * 3] + m.cx * CHUNK_SIZE).toFixed(3)},${p[i * 3 + 1].toFixed(3)},${(p[i * 3 + 2] + m.cz * CHUNK_SIZE).toFixed(3)}`;
  const tris = [];
  for (let t = 0; t < ix.length; t += 3) {
    if (c[ix[t] * 3 + 2] !== 1) continue;
    tris.push([key(ix[t]), key(ix[t + 1]), key(ix[t + 2])]);
  }
  return tris;
}

/** The highest smooth surface over chunk-local (x, z) in mesh `m`, -Infinity where none lies over it. */
function groundAt(m, x, z) {
  const { positions: p, indices: ix, colors: c } = m;
  let best = -Infinity;
  for (let t = 0; t < ix.length; t += 3) {
    if (c[ix[t] * 3 + 2] !== 1) continue;
    const a = ix[t] * 3, b = ix[t + 1] * 3, d0 = ix[t + 2] * 3;
    const d = (p[b + 2] - p[d0 + 2]) * (p[a] - p[d0]) + (p[d0] - p[b]) * (p[a + 2] - p[d0 + 2]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((p[b + 2] - p[d0 + 2]) * (x - p[d0]) + (p[d0] - p[b]) * (z - p[d0 + 2])) / d;
    const l2 = ((p[d0 + 2] - p[a + 2]) * (x - p[d0]) + (p[a] - p[d0]) * (z - p[d0 + 2])) / d;
    if (l1 < -1e-9 || l2 < -1e-9 || 1 - l1 - l2 < -1e-9) continue;
    best = Math.max(best, l1 * p[a + 1] + l2 * p[b + 1] + (1 - l1 - l2) * p[d0 + 1]);
  }
  return best;
}

/** Edges used by one triangle only, of the union of the meshes, whose both ends lie inside the box: a crack there. */
function openEdges(meshes, box) {
  const count = new Map();
  for (const m of meshes) {
    for (const tri of smoothTriangles(m)) {
      for (let e = 0; e < 3; e++) {
        const a = tri[e], b = tri[(e + 1) % 3];
        const k = a < b ? `${a}|${b}` : `${b}|${a}`;
        count.set(k, (count.get(k) || 0) + 1);
      }
    }
  }
  const inside = (v) => {
    const [x, y, z] = v.split(',').map(Number);
    return x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1 && y > 1.5;
  };
  return [...count].filter(([k, n]) => n === 1 && k.split('|').every(inside)).map(([k]) => k);
}

describe('the ground switch', () => {
  it('reads cubes only from the exact ?ground=cubes; everything else is smooth', () => {
    expect(parseGroundParam('?ground=cubes')).toBe('cubes');
    expect(parseGroundParam('?renderer=webgpu&ground=cubes')).toBe('cubes');
    for (const s of ['', '?ground=smooth', '?ground=Cubes', '?ground', '?grounds=cubes', undefined, null]) {
      expect(parseGroundParam(s), String(s)).toBe('smooth');
    }
  });
});

describe('switch off: the worker builds what it built before smooth land', () => {
  it('every chunk_mesh array and its trees match the digests taken before', () => {
    for (const payload of [{ seed: 12345 }, { seed: 12345, ground: 'cubes' }, { seed: 12345, ground: 'Smooth' }]) {
      send('init', payload);
      for (const [cx, cz, want] of TODAY) expect(digest(generate(cx, cz)), `chunk (${cx}, ${cz}) init ${JSON.stringify(payload)}`).toBe(want);
    }
  });
});

describe('switch on: natural ground is one smooth surface', () => {
  // The worker keeps block edits across an init (a re-seed keeps the loaded world's edits); a load with none drops them.
  const fresh = () => { send('init', { seed: 12345, ground: 'smooth' }); send('load_modifications', { modifications: [] }); };
  beforeAll(fresh);

  it('natural ground is smooth vertices, and no cube face is drawn for it; what grows on it stays cubes', () => {
    for (const [cx, cz] of [[2, -3], [-16, 25], [2, 153]]) {
      const m = generate(cx, cz);
      const { colors: c } = m;
      let smooth = 0, cube = 0;
      const cubeTypes = new Set();
      for (let v = 0; v < c.length; v += 3) {
        expect([0, 1], `chunk (${cx}, ${cz}) vertex ${v / 3}: color.b`).toContain(c[v + 2]);
        if (c[v + 2] === 1) smooth++;
        else { cube++; cubeTypes.add(c[v]); }
      }
      expect(smooth, `chunk (${cx}, ${cz}): smooth vertices`).toBeGreaterThan(500);
      expect([...cubeTypes].filter((t) => GROUND.has(t)), `chunk (${cx}, ${cz}): ground drawn as cubes`).toEqual([]);
      // What grows on it is drawn as its authored model (world/treeSpots.js) and collides as cubes, its own trimesh.
      expect(m.trees.length, `SETUP: chunk (${cx}, ${cz}) has trees`).toBeGreaterThan(0);
      expect(m.treeShape && m.treeShape.indices.length, `chunk (${cx}, ${cz}): its trees collide`).toBeGreaterThan(0);
    }
  });

  it('a stamped dungeon keeps its stone walls as cubes, even where they match the rock they replaced', () => {
    // Chunk (3, 6) holds a dungeon: a 13 x 6 x 13 stone room centred on local (8, 12, 8), its walls local 2 to 14, its
    // floor y 12 and ceiling y 17 (terrain.worker.js stampStructures). Smooth ground there would round off the room.
    const m = generate(3, 6);
    let cubeStone = 0, inRoom = 0;
    for (let v = 0; v < m.colors.length; v += 3) {
      const x = m.positions[v], y = m.positions[v + 1], z = m.positions[v + 2];
      if (m.colors[v + 2] === 0 && m.colors[v] === 3) cubeStone++;
      if (m.colors[v + 2] === 1 && x > 3 && x < 14 && y > 13 && y < 17 && z > 3 && z < 14) inRoom++;
    }
    expect(cubeStone, 'the walls are drawn as cubes').toBeGreaterThan(100);
    expect(inRoom, 'no smooth ground inside the room').toBe(0);
  });

  it('two neighbouring chunks meet without a crack, whichever was built first', () => {
    const box = { x0: 2 * CHUNK_SIZE + 2, x1: 4 * CHUNK_SIZE - 2, z0: -3 * CHUNK_SIZE + 2, z1: -2 * CHUNK_SIZE - 2 };
    fresh();
    const a = generate(2, -3);
    const both = meshesOf(() => send('generate', { cx: 3, cz: -3 }));
    // The first chunk was meshed before its neighbour existed; any mesh the worker posts again for it replaces it.
    const latest = (cx) => both.filter((m) => m.cx === cx).pop() || (cx === 2 ? a : null);
    const meshes = [latest(2), latest(3)];
    expect(smoothTriangles(meshes[0]).length, 'SETUP').toBeGreaterThan(0);
    expect(openEdges(meshes, box), 'open edges across the seam').toEqual([]);
    // CONTROL: the check sees a crack. Without the second chunk the seam is all open edges.
    expect(openEdges([meshes[0]], box).length, 'CONTROL: one chunk alone is open at the seam').toBeGreaterThan(20);
  });

  it('a dig on the seam re-meshes both chunks, and they still meet', () => {
    fresh();
    generate(2, -3);
    generate(3, -3);
    const box = { x0: 2 * CHUNK_SIZE + 2, x1: 4 * CHUNK_SIZE - 2, z0: -3 * CHUNK_SIZE + 2, z1: -2 * CHUNK_SIZE - 2 };
    let meshes = [];
    // Dig the first column of chunk (3, -3) from above its ground down, on the face it shares with (2, -3).
    for (const y of [60, 59, 58, 57, 56, 55, 54, 53, 52, 51, 50, 49, 48]) {
      const out = meshesOf(() => send('update_block', { cx: 3, cz: -3, x: 0, y, z: 7, blockType: 0 }));
      if (out.length) meshes = out;
    }
    expect(meshes.map((m) => `${m.cx},${m.cz}`).sort()).toEqual(['2,-3', '3,-3']);
    expect(openEdges(meshes, box), 'open edges across the seam after the dig').toEqual([]);
  });

  it('a dig two columns in from the seam re-meshes the neighbour too, whose border vertices are shaded from it', () => {
    fresh();
    generate(2, -3);
    generate(3, -3);
    // Column 1 of chunk (3, -3) lies in (2, -3)'s apron: its border vertices' normals and occlusion read it.
    const dig = (y) => meshesOf(() => send('update_block', { cx: 3, cz: -3, x: 1, y, z: 7, blockType: 0 })).map((m) => `${m.cx},${m.cz}`);
    expect(dig(80).sort()).toEqual(['2,-3', '3,-3']);
    // CONTROL: three columns in is outside the apron and redraws the one chunk.
    expect(meshesOf(() => send('update_block', { cx: 3, cz: -3, x: 2, y: 80, z: 7, blockType: 0 })).map((m) => `${m.cx},${m.cz}`)).toEqual(['3,-3']);
  });

  it('a dig on a seam re-meshes only chunks the game has loaded, and none after it unloads them', () => {
    fresh();
    generate(3, -3); // its neighbour (2, -3) is built for its seam, not loaded
    const dig = (y) => meshesOf(() => send('update_block', { cx: 3, cz: -3, x: 0, y, z: 7, blockType: 0 })).map((m) => `${m.cx},${m.cz}`);
    expect(dig(80)).toEqual(['3,-3']);
    generate(2, -3);
    expect(dig(81).sort()).toEqual(['2,-3', '3,-3']);
    send('unload', { cx: 2, cz: -3 });
    expect(dig(82)).toEqual(['3,-3']);
  });

  // Column (7, 7) of chunk (2, -3): its natural top, from the same column function the worker builds with.
  const { noise2D } = makeWorldNoise(12345);
  const TOP = columnSurface(noise2D, 2 * CHUNK_SIZE + 7, -3 * CHUNK_SIZE + 7).surfaceY;
  /** The lowest smooth vertex near the ground (above any cave under it), and the cube vertices of block `type`, within
   *  half a cell of column (7, 7). */
  const around = (m, type) => {
    let low = Infinity;
    const cubes = [];
    for (let v = 0; v < m.positions.length; v += 3) {
      const x = m.positions[v], y = m.positions[v + 1], z = m.positions[v + 2];
      if (x < 6.5 || x > 8.5 || z < 6.5 || z > 8.5) continue;
      if (m.colors[v + 2] === 1) { if (y > TOP - 7) low = Math.min(low, y); }
      else if (m.colors[v] === type) cubes.push(y);
    }
    return { low, cubes };
  };

  it('a dug column is a hollow in the smooth ground, as deep as the dig', () => {
    fresh();
    const before = around(generate(2, -3)).low;
    expect(before, 'SETUP: the ground is at the column top').toBeGreaterThan(TOP - 1);
    let m;
    for (let y = TOP; y >= TOP - 4; y--) [m] = meshesOf(() => send('update_block', { cx: 2, cz: -3, x: 7, y, z: 7, blockType: 0 }));
    expect(around(m).low).toBeLessThan(TOP - 3);
  });

  it('a block placed on the ground is a cube whose sides reach a cell into it', () => {
    fresh();
    generate(2, -3);
    const COBBLE = 14;
    const [m] = meshesOf(() => send('update_block', { cx: 2, cz: -3, x: 7, y: TOP + 1, z: 7, blockType: COBBLE }));
    const { cubes } = around(m, COBBLE);
    expect(cubes.length, 'the placed cube is drawn').toBeGreaterThanOrEqual(20);
    expect(Math.min(...cubes), 'its foot: the sides start at the top cell, not at the cube').toBe(TOP);
    expect(Math.max(...cubes)).toBe(TOP + 2);
  });

  it.each([[2, -3, 'land'], [-375, -375, 'sea floor']])('the ground passes through each column height, not the floor of its top cell: chunk (%i, %i), %s', (cx, cz) => {
    fresh();
    const m = generate(cx, cz);
    const topHit = (x, z) => groundAt(m, x, z);
    // A column's sample sits at its centre (x + 0.5, z + 0.5), where the surface meets its height H = groundY + 0.5.
    let worst = 0, offFloor = 0;
    for (let z = 1; z < CHUNK_SIZE - 1; z++) {
      for (let x = 1; x < CHUNK_SIZE - 1; x++) {
        const { groundY, surfaceY } = columnSurface(noise2D, cx * CHUNK_SIZE + x, cz * CHUNK_SIZE + z);
        worst = Math.max(worst, Math.abs(topHit(x + 0.5, z + 0.5) - (groundY + 0.5)));
        if (groundY - surfaceY > 0.3) offFloor++;
      }
    }
    expect(offFloor, 'SETUP: most columns sit well above the floor of their top cell').toBeGreaterThan(60);
    expect(worst).toBeLessThan(0.2);
  });

  it('the ground cover is told the height of the surface that is drawn, and a dug column grows nothing', () => {
    fresh();
    let columns = 0, worst = 0;
    for (const [cx, cz] of [[2, -3], [-16, 25], [0, 0], [7, 9]]) {
      const m = generate(cx, cz);
      const { height, shape } = m.cover.tile;
      for (let i = 0; i < height.length; i++) {
        if (shape[i * 4 + 3] === 0) continue;
        const x = i % CHUNK_SIZE, z = (i - x) / CHUNK_SIZE;
        worst = Math.max(worst, Math.abs(height[i] - groundAt(m, x + 0.5, z + 0.5)));
        columns++;
      }
    }
    expect(columns, 'SETUP: columns with grass').toBeGreaterThan(400);
    expect(worst, 'a blade floats or is buried').toBeLessThan(0.22);

    fresh();
    const grown = (m, x, z) => m.cover.tile.shape[(z * CHUNK_SIZE + x) * 4 + 3];
    const before = generate(2, -3);
    const i = Array.from({ length: 256 }, (_, k) => k).find((k) => grown(before, k % 16, k >> 4) > 0 && k % 16 > 2 && k >> 4 > 2);
    const x = i % 16, z = i >> 4;
    const { surfaceY } = columnSurface(noise2D, 32 + x, -48 + z);
    const [m] = meshesOf(() => send('update_block', { cx: 2, cz: -3, x, y: surfaceY, z, blockType: 0 }));
    expect(grown(m, x, z), 'grass in the hole').toBe(0);
    expect(m.cover.tile.any, 'the rest of the chunk keeps its grass').toBe(true);
    const { data } = m.cover.props;
    for (let p = 0; p < data.length; p += PROP_STRIDE) {
      expect(Math.floor(data[p]) === 32 + x && Math.floor(data[p + 2]) === -48 + z, 'something stands over the hole').toBe(false);
    }
  });

  it('a cactus is drawn as its model and still collides cell by cell; dug, it is as tall as what is left', () => {
    fresh();
    const K = COVER_KIND.saguaro;
    const cacti = (m) => m.cover.props.starts[K + 1] - m.cover.props.starts[K];
    let found = null;
    for (let cx = -5; cx < -1 && !found; cx++) for (let cz = -2; cz < 3 && !found; cz++) { const m = generate(cx, cz); if (cacti(m) > 0) found = m; }
    expect(found, 'SETUP: a cactus west of the Hearth').toBeTruthy();
    const drawn = new Set();
    for (let v = 0; v < found.colors.length; v += 3) drawn.add(found.colors[v]);
    expect(drawn.has(8), 'cactus cells drawn beside the model').toBe(false);
    expect(found.treeShape.indices.length, 'the cactus has no collider').toBeGreaterThan(0);
    const at = found.cover.props.starts[K] * PROP_STRIDE, [px, , pz, scale] = found.cover.props.data.subarray(at, at + 4);
    const x = Math.floor(px) - found.cx * CHUNK_SIZE, z = Math.floor(pz) - found.cz * CHUNK_SIZE;
    const { surfaceY } = columnSurface(noise2D, Math.floor(px), Math.floor(pz));
    const [m] = meshesOf(() => send('update_block', { cx: found.cx, cz: found.cz, x, y: surfaceY + 2, z, blockType: 0 }));
    const cut = Array.from({ length: cacti(m) }, (_, k) => m.cover.props.data.subarray((m.cover.props.starts[K] + k) * PROP_STRIDE)).find((p) => p[0] === px && p[2] === pz);
    expect(cut[3], 'the cut cactus').toBeLessThan(scale);
  });
});
