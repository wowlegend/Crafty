import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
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
// after a dig on their seam. All four were retaken when the meadow's clumps (world/meadow.js) took the place of the grass
// tops; (0, 0) again when they met the eased Hearth ground; (-375, -375), a shore chunk, when the shore became a beach and a
// shelf (world/oceanProfile.js SHELF).
const TODAY = [
  [2, -3, '3ff9a93fc479686d5c2eb5439e8ac146'],
  [0, 0, 'f74fe835fed8aecb85734971374ae99f'],
  [-375, -375, '08f8e72aafa106b5fe869566b530b1ea'],
  [2, 153, 'df31c834dfb9bba4ef4266b960029022'],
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
// The digests are of 32-bit arrays; the worker posts indices and tile coordinates in 16 (world/chunkPayload.js), which is
// the same numbers or a red digest.
const wide = (a) => (/Uint/.test(a.constructor.name) ? Uint32Array : Float32Array).from(a);
const digest = (m) => {
  const h = createHash('sha256');
  for (const k of ['positions', 'normals', 'colors', 'uvs', 'indices', 'ao']) h.update(Buffer.from(wide(m[k]).buffer));
  h.update(Buffer.from(m.meadow.origins.buffer));
  h.update(Buffer.from(m.meadow.tints.buffer));
  h.update(Buffer.from(m.trees.buffer));
  if (m.treeShape) for (const k of ['positions', 'indices']) h.update(Buffer.from(wide(m.treeShape[k]).buffer));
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
  it('every chunk_mesh array, its meadow and its trees match the digests taken before', () => {
    for (const payload of [{ seed: 12345 }, { seed: 12345, ground: 'cubes' }, { seed: 12345, ground: 'Smooth' }]) {
      send('init', payload);
      for (const [cx, cz, want] of TODAY) expect(digest(generate(cx, cz)), `chunk (${cx}, ${cz}) init ${JSON.stringify(payload)}`).toBe(want);
    }
  });
});

describe('the meadow is built for the tier that draws it', () => {
  afterAll(() => vi.useRealTimers());

  it('a low tier gets the first layers of the whole meadow, and a step up sends each chunk held the rest', () => {
    vi.useFakeTimers();
    const at = [[2, -3], [-16, 25]];
    send('init', { seed: 12345, ground: 'smooth' });
    const full = at.map(([cx, cz]) => generate(cx, cz).meadow);
    expect(full[0].layers).toBe(12);
    send('init', { seed: 12345, ground: 'smooth', meadowLayers: 2 });
    const low = at.map(([cx, cz]) => generate(cx, cz).meadow);
    for (const [i, m] of low.entries()) {
      expect([m.layers, m.columns, m.count]).toEqual([2, full[i].columns, 2 * full[i].columns]);
      expect(m.origins).toEqual(full[i].origins.slice(0, m.origins.length));
      expect(m.tints).toEqual(full[i].tints.slice(0, m.tints.length));
    }
    generate(3, 3);
    send('unload', { cx: 3, cz: 3 });
    const grown = () => { const out = posted.filter((m) => m.type === 'chunk_meadow').map((m) => m.payload); posted.length = 0; return out; };
    posted.length = 0;
    send('meadow_layers', { layers: 12 });
    const first = grown();
    expect(first.length, 'one a turn: an edit is not kept waiting for them all').toBe(1);
    vi.runAllTimers();
    const sent = [...first, ...grown()];
    expect(sent.map((m) => [m.cx, m.cz]), 'each chunk the game holds, and none it dropped').toEqual(at);
    expect(sent.map((m) => m.meadow)).toEqual(full);
    // The game holds them now: a deep edit sends no meadow, and a step down takes nothing away.
    send('meadow_layers', { layers: 4 });
    vi.runAllTimers();
    expect(grown()).toEqual([]);
    expect(generate(2, -3).meadow.layers).toBe(4);
  });
});

describe('switch on: natural ground is one smooth surface', () => {
  // The worker keeps block edits across an init (a re-seed keeps the loaded world's edits); a load with none drops them.
  const fresh = () => { send('init', { seed: 12345, ground: 'smooth' }); send('load_modifications', { modifications: [] }); };
  beforeAll(fresh);

  it('natural ground is smooth vertices, and no cube face is drawn for it; what grows on it stays cubes', () => {
    for (const [cx, cz] of [[2, -3], [-16, 25], [3, 153]]) {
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
      // What grows on it is drawn as a grown tree (world/treeSpots.js) and collides as cubes, its own trimesh.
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

  const { noise2D } = makeWorldNoise(12345);
  /** The natural top cell of chunk-local column (x, z), from the same column function the worker builds with. */
  const topOf = (cx, cz, x, z) => columnSurface(noise2D, cx * CHUNK_SIZE + x, cz * CHUNK_SIZE + z).surfaceY;
  /** Which chunks an edit of chunk (3, -3) re-meshes, in order. */
  const remeshed = (x, y, z, blockType = 0) => meshesOf(() => send('update_block', { cx: 3, cz: -3, x, y, z, blockType })).map((m) => `${m.cx},${m.cz}`);

  it('a dig two columns in from the seam re-meshes the neighbour too, whose border vertices are shaded from it', () => {
    fresh();
    generate(2, -3);
    generate(3, -3);
    // Column 1 of chunk (3, -3) lies in (2, -3)'s apron: its border vertices' normals and occlusion read it. The edited
    // chunk's mesh comes first: it is the one the player is looking at.
    expect(remeshed(1, topOf(3, -3, 1, 7), 7)).toEqual(['3,-3', '2,-3']);
    // CONTROL: three columns in is outside the apron and redraws the one chunk.
    expect(remeshed(2, topOf(3, -3, 2, 7), 7)).toEqual(['3,-3']);
  });

  it('an edit on the seam that leaves the ground as it was re-meshes its own chunk alone', () => {
    fresh();
    generate(2, -3);
    generate(3, -3);
    const top = topOf(3, -3, 0, 7), COBBLE = 14;
    expect(remeshed(0, top + 1, 7, COBBLE), 'a block set on the ground').toEqual(['3,-3']);
    expect(remeshed(0, top + 1, 7), 'and broken again').toEqual(['3,-3']);
    expect(remeshed(0, top + 9, 7), 'air dug from the air').toEqual(['3,-3']);
    // CONTROL: the ground cell under them is the neighbour's to draw too, dug or turned to a cube.
    expect(remeshed(0, top, 7)).toEqual(['3,-3', '2,-3']);
    expect(remeshed(0, top, 7, COBBLE), 'a cube in place of the ground is ground to the field').toEqual(['3,-3', '2,-3']);
  });

  it('a re-mesh leaves out the meadow and the trees the edit did not touch, and a chunk asked for again has everything', () => {
    fresh();
    const first = generate(2, -3);
    expect(first.kept).toEqual([]);
    const edit = (x, y, z, blockType) => meshesOf(() => send('update_block', { cx: 2, cz: -3, x, y, z, blockType }))[0];
    // Down in the rock: no grass stands on it and no tree holds it.
    const deep = edit(7, 8, 7, 14);
    expect(deep.kept).toEqual(['meadow', 'trees', 'treeShape']);
    for (const k of deep.kept) expect(k in deep, k).toBe(false);
    // The top of a grass column: the clumps on it go, the trees stand.
    const [bx, , bz] = Array.from({ length: first.meadow.count }, (_, i) => first.meadow.origins.subarray(i * 4, i * 4 + 3)).find(([x, , z]) => x - 32 > 2 && z + 48 > 2);
    const lx = Math.floor(bx) - 32, lz = Math.floor(bz) + 48;
    const dug = edit(lx, topOf(2, -3, lx, lz), lz, 0);
    expect(dug.kept).toEqual(['trees', 'treeShape']);
    expect(dug.meadow.count).toBeLessThan(first.meadow.count);
    // A tree's trunk: it falls, and is drawn as blocks.
    const [tx, , tz] = first.trees;
    const cut = edit(Math.floor(tx) - 32, topOf(2, -3, Math.floor(tx) - 32, Math.floor(tz) + 48) + 1, Math.floor(tz) + 48, 0);
    expect(cut.trees.length).toBe(first.trees.length - 5);
    expect(cut.treeShape.indices.length).toBeLessThan(first.treeShape.indices.length);
    // The game dropped the chunk and asks again, so it holds nothing of it.
    send('unload', { cx: 2, cz: -3 });
    expect(generate(2, -3).kept).toEqual([]);
    expect(generate(2, -3).kept, 'asked for twice, as a remounted world asks').toEqual([]);
  });

  it('a dig on a seam re-meshes only chunks the game has loaded, and none after it unloads them', () => {
    fresh();
    generate(3, -3); // its neighbour (2, -3) is built for its seam, not loaded
    const top = topOf(3, -3, 0, 7);
    expect(remeshed(0, top, 7)).toEqual(['3,-3']);
    generate(2, -3);
    expect(remeshed(0, top - 1, 7)).toEqual(['3,-3', '2,-3']);
    send('unload', { cx: 2, cz: -3 });
    expect(remeshed(0, top - 2, 7)).toEqual(['3,-3']);
  });

  const TOP = topOf(2, -3, 7, 7);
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

  it('each meadow clump stands on the smooth ground where it is drawn, and none stands by a dug column', () => {
    fresh();
    let feet = 0, worst = 0;
    // The clumps drawn: one with no ground to stand on carries world/meadow.js HIDDEN_LAYER and never grows.
    const clumpsOf = (m) => Array.from({ length: m.meadow.count }, (_, i) => Array.from(m.meadow.origins.subarray(i * 4, i * 4 + 4)))
      .filter((o) => o[3] < m.meadow.layers);
    for (const [cx, cz] of [[2, -3], [-16, 25], [0, 0], [7, 9]]) {
      const m = generate(cx, cz);
      for (const [x, y, z] of clumpsOf(m)) {
        const lx = x - cx * CHUNK_SIZE, lz = z - cz * CHUNK_SIZE;
        // Surface nets vertices sit only near the integer corners, so on its first half cell a foot may stand on the
        // neighbour's mesh.
        if (lx < 0.5 || lz < 0.5) continue;
        worst = Math.max(worst, Math.abs(y - groundAt(m, lx, lz)));
        feet++;
      }
    }
    expect(feet, 'SETUP: clumps to stand').toBeGreaterThan(2000);
    // Most feet are within 3 cm; the blend and the surface part most where the ground turns hardest.
    expect(worst).toBeLessThan(0.12);

    fresh();
    const before = generate(2, -3);
    const [bx, , bz] = clumpsOf(before).find(([x, , z]) => x - 32 > 2 && z + 48 > 2);
    const lx = Math.floor(bx) - 32, lz = Math.floor(bz) + 48;
    const { surfaceY } = columnSurface(noise2D, Math.floor(bx), Math.floor(bz));
    const [m] = meshesOf(() => send('update_block', { cx: 2, cz: -3, x: lx, y: surfaceY, z: lz, blockType: 0 }));
    const near = (x, z) => Math.abs(x - (Math.floor(bx) + 0.5)) < 1.5 && Math.abs(z - (Math.floor(bz) + 0.5)) < 1.5;
    expect(clumpsOf(m).some(([x, , z]) => Math.floor(x) === Math.floor(bx) && Math.floor(z) === Math.floor(bz)), 'a clump on the dug column').toBe(false);
    expect(clumpsOf(m).filter(([x, , z]) => near(x, z)).length, 'the dug column\'s neighbours lost only clumps beside it')
      .toBeLessThan(clumpsOf(before).filter(([x, , z]) => near(x, z)).length);
    expect(clumpsOf(m).length, 'the rest of the chunk keeps its meadow').toBeGreaterThan(clumpsOf(before).length - 4 * m.meadow.layers);
  });
});
