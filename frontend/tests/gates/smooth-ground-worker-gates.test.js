import { describe, it, expect, beforeAll } from 'vitest';
import { brokenAt, COVER_KIND, COVER_KINDS, PROP_STRIDE } from '../../src/world/coverKinds.js';
import { BLOCK_ID } from '../../src/world/blockIds.ts';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';
import { parseGroundParam } from '../../src/world/groundMode.js';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { columnSurface } from '../../src/world/columnSurface.js';
import { homeCaves } from '../../src/world/caves/where.ts';
import { createGroundIndex } from '../../src/world/groundIndex.ts';
import { SMOOTH_CUT, SMOOTH_WHOLE } from '../../src/world/smoothSurface.js';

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

/** The chunk's smooth triangles in world coordinates, each vertex rounded so equal points compare equal. */
function smoothTriangles(m) {
  const { positions: p, colors: c, indices: ix } = m;
  const key = (i) => `${(p[i * 3] + m.cx * CHUNK_SIZE).toFixed(3)},${p[i * 3 + 1].toFixed(3)},${(p[i * 3 + 2] + m.cz * CHUNK_SIZE).toFixed(3)}`;
  const tris = [];
  for (let t = 0; t < ix.length; t += 3) {
    if (!(c[ix[t] * 3 + 2] > 0.5)) continue;
    tris.push([key(ix[t]), key(ix[t + 1]), key(ix[t + 2])]);
  }
  return tris;
}

/** The highest smooth surface over chunk-local (x, z) in mesh `m`, -Infinity where none lies over it. */
function groundAt(m, x, z) {
  const { positions: p, indices: ix, colors: c } = m;
  let best = -Infinity;
  for (let t = 0; t < ix.length; t += 3) {
    if (!(c[ix[t] * 3 + 2] > 0.5)) continue;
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

describe('switch on: natural ground is one smooth surface', () => {
  // The worker keeps block edits across an init (a re-seed keeps the loaded world's edits); a load with none drops them.
  const fresh = () => { send('init', { seed: 12345, ground: 'smooth' }); send('load_modifications', { modifications: [] }); };
  beforeAll(fresh);

  it('natural ground is smooth vertices, and no cube face is drawn for it; what grows on it stays cubes', () => {
    for (const [cx, cz] of [[5, 2], [-16, 25], [3, 153]]) {
      const m = generate(cx, cz);
      const { colors: c } = m;
      let smooth = 0, cube = 0;
      const cubeTypes = new Set();
      for (let v = 0; v < c.length; v += 3) {
        expect([0, SMOOTH_CUT, SMOOTH_WHOLE], `chunk (${cx}, ${cz}) vertex ${v / 3}: color.b`).toContain(c[v + 2]);
        if (c[v + 2] > 0.5) smooth++;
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
      if (m.colors[v + 2] > 0.5 && x > 3 && x < 14 && y > 13 && y < 17 && z > 3 && z < 14) inRoom++;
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

  it('a re-mesh leaves out the cover, the trees and the ore the edit did not touch, and a chunk asked for again has everything', () => {
    fresh();
    const first = generate(5, 2);
    expect(first.kept).toEqual([]);
    const edit = (x, y, z, blockType) => meshesOf(() => send('update_block', { cx: 5, cz: 2, x, y, z, blockType }))[0];
    // Down in the rock: no grass stands on it and no tree holds it.
    const deep = edit(7, 8, 7, 14);
    expect(deep.kept).toEqual(['cover', 'trees', 'treeShape', 'ores']);
    for (const k of deep.kept) expect(k in deep, k).toBe(false);
    // The top of a grass column: its grass goes.
    const { shape } = first.cover.tile, c = shape.findIndex((v, i) => i % 4 === 3 && v > 100 && (i >> 2) % CHUNK_SIZE > 2 && (i >> 2) >= CHUNK_SIZE * 3) >> 2;
    const lx = c % CHUNK_SIZE, lz = Math.floor(c / CHUNK_SIZE);
    const dug = edit(lx, topOf(5, 2, lx, lz), lz, 0);
    expect(dug.kept).toContain('trees');
    expect(dug.kept).not.toContain('cover');
    expect(dug.cover.tile.shape[c * 4 + 3]).toBe(0);
    // A tree's trunk at its foot: it falls, and leaves nothing.
    const [tx, , tz] = first.trees;
    const cut = edit(Math.floor(tx) - 80, topOf(5, 2, Math.floor(tx) - 80, Math.floor(tz) - 32) + 1, Math.floor(tz) - 32, 0);
    expect(cut.trees.length).toBe(first.trees.length - 5);
    expect(cut.treeShape.indices.length).toBeLessThan(first.treeShape.indices.length);
    // The game dropped the chunk and asks again, so it holds nothing of it.
    send('unload', { cx: 5, cz: 2 });
    expect(generate(5, 2).kept).toEqual([]);
    expect(generate(5, 2).kept, 'asked for twice, as a remounted world asks').toEqual([]);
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
      if (m.colors[v + 2] > 0.5) { if (y > TOP - 7) low = Math.min(low, y); }
      else if (m.colors[v] === type) cubes.push(y);
    }
    return { low, cubes };
  };
  /** Of the smooth vertices round column (7, 7): how many are marked cut (they wear earth on a wall, not cliff). */
  const cutAround = (m) => {
    let cut = 0;
    for (let v = 0; v < m.positions.length; v += 3) {
      const near = Math.abs(m.positions[v] - 7.5) < 1.2 && Math.abs(m.positions[v + 2] - 7.5) < 1.2 && m.positions[v + 1] > TOP - 6;
      if (near && Math.abs(m.colors[v + 2] - SMOOTH_CUT) < 0.01) cut++;
    }
    return cut;
  };

  it('a dug column is a hollow in the smooth ground, as deep as the dig', () => {
    fresh();
    const before = around(generate(2, -3)).low;
    expect(before, 'SETUP: the ground is at the column top').toBeGreaterThan(TOP - 1);
    expect(cutAround(generate(2, -3)), 'ground nobody has touched is whole').toBe(0);
    let m;
    for (let y = TOP; y >= TOP - 4; y--) [m] = meshesOf(() => send('update_block', { cx: 2, cz: -3, x: 7, y, z: 7, blockType: 0 }));
    expect(around(m).low).toBeLessThan(TOP - 3);
    expect(cutAround(m), 'the walls of a hole are cut earth').toBeGreaterThan(12);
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

  it('a window is as much of a wall as stone is to whatever asks the ground, with a block over the glass or none', () => {
    fresh();
    for (let cz = -4; cz <= -2; cz++) for (let cx = 1; cx <= 3; cx++) generate(cx, cz);
    const GLASS = BLOCK_ID.glass, STONE = 3, index = createGroundIndex(), walls = [[STONE, STONE, STONE], [GLASS, GLASS, STONE], [STONE, GLASS, STONE], [STONE, 0, 0], [GLASS, GLASS, GLASS], [0, GLASS, STONE]];
    const [m] = meshesOf(() => walls.forEach((wall, i) => wall.forEach((blockType, k) => { if (blockType) send('update_block', { cx: 2, cz: -3, x: 2 * i + 2, y: TOP + 1 + k, z: 7, blockType }); }))).slice(-1);
    index.setChunk(2, -3, m);
    const floors = walls.map((_, i) => index.floorAt(2 * CHUNK_SIZE + 2 * i + 2.5, -3 * CHUNK_SIZE + 7.5, TOP + 1)), over = TOP + 4;
    expect(floors.slice(0, 5)).toEqual([over, over, over, TOP + 2, over]);
    expect(floors[5], 'and under it is no more room than there was').toBe(over);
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

  it('nothing that grows hangs over the way into a cave', () => {
    fresh();
    const over = [];
    let looked = 0;
    for (const { mouth, id } of homeCaves(noise2D)) {
      const index = createGroundIndex(), round = [];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) round.push(generate(Math.floor(mouth.x / 16) + dx, Math.floor(mouth.z / 16) + dz));
      for (const m of round) index.setChunk(m.cx, m.cz, { positions: m.positions, indices: m.indices });
      const stands = (what, x, y, z) => { looked++; const ground = index.topAt(x, z); if (ground !== null && y - ground > 0.35) over.push(`${id}: ${what} ${(y - ground).toFixed(1)} m over the ground at ${x}, ${z}`); };
      for (const { cx, cz, cover: { tile, props: { data, starts } } } of round) {
        for (let i = 0; i < 256; i++) if (tile.shape[i * 4 + 3] > 0) stands('grass', cx * 16 + (i % 16) + 0.5, tile.height[i], cz * 16 + (i >> 4) + 0.5);
        for (let n = 0; n * PROP_STRIDE < data.length; n++) { const { name } = COVER_KINDS[starts.findIndex((_, k) => n < starts[k + 1])]; const [x, y, z, , , nx, nz] = data.subarray(n * PROP_STRIDE, (n + 1) * PROP_STRIDE);
          // What hangs on the wall of the way in (world/caves/mouthGreen.ts) has the rock behind it, as high as it is itself.
          if (Math.hypot(nx, nz) > 0.9) { looked++; const behind = Math.max(...[0.4, 0.9, 1.4].map((d) => index.topAt(x - nx * d, z - nz * d) ?? -99)); if (behind < y - 0.35) over.push(`${id}: ${name} with no rock behind it at ${x}, ${y}, ${z}: ${behind}`); } else if (name !== 'lilypads') stands(name, x, y, z); }
      }
    }
    expect(looked, 'SETUP: things that grow').toBeGreaterThan(1000);
    expect(over).toEqual([]);
  });

  it('a broken boulder stays away: its column holds the edit that says so, and the ground there is as it was', () => {
    fresh();
    const K = COVER_KIND.boulderA, S = PROP_STRIDE;
    const rocks = (m) => Array.from(m.cover.props.data.subarray(m.cover.props.starts[K] * S, m.cover.props.starts[K + 1] * S));
    let found = null;
    for (let cx = 2; cx < 14 && !found; cx++) for (let cz = -9; cz < 3 && !found; cz++) { const m = generate(cx, cz); if (rocks(m).length === S) found = m; }
    expect(found, 'SETUP: a chunk with one boulder').toBeTruthy();
    const [x, , z] = rocks(found).map(Math.floor), lx = x - found.cx * CHUNK_SIZE, lz = z - found.cz * CHUNK_SIZE;
    const [m] = meshesOf(() => send('update_block', { cx: found.cx, cz: found.cz, x: lx, y: brokenAt(found.cover.tile.height[lz * CHUNK_SIZE + lx]), z: lz, blockType: 0 }));
    expect(rocks(m)).toEqual([]);
    expect(m.kept, 'the ground moved').toContain('positions');
  });

  it('nothing stands up where a stump is chopped out', () => {
    fresh();
    const [cx, cz] = [1, 6]; // one of its birches keeps a boulder off, at (29.98, 99.12)
    const stands = ({ cover: { props } }) => COVER_KINDS.flatMap((k, i) => (k.casts ? [`${k.name} ${props.data.slice(props.starts[i] * PROP_STRIDE, props.starts[i + 1] * PROP_STRIDE)}`] : []));
    const before = generate(cx, cz);
    let after = before, left = before.trees;
    for (let t = 0; t < before.trees.length; t += 5) for (const stump of [false, true]) {
      const [m] = meshesOf(() => send('fell', { cx, cz, x: Math.floor(before.trees[t]) - cx * CHUNK_SIZE, z: Math.floor(before.trees[t + 2]) - cz * CHUNK_SIZE, stump, source: 'player' }));
      if (m.cover) after = m;
      left = m.trees;
    }
    expect(before.trees.length, 'SETUP: the chunk grows trees').toBeGreaterThan(0);
    expect(left.length, 'SETUP: every tree and stump is out').toBe(0);
    expect(stands(after)).toEqual(stands(before));
  });

  it('a cactus is drawn as its model and still collides cell by cell; dug, it is as tall as what is left', () => {
    fresh();
    const K = COVER_KIND.saguaro;
    const cacti = (m) => m.cover.props.starts[K + 1] - m.cover.props.starts[K];
    let found = null;
    for (let cx = -13; cx < -5 && !found; cx++) for (let cz = -14; cz < -8 && !found; cz++) { const m = generate(cx, cz); if (cacti(m) > 0) found = m; }
    expect(found, 'SETUP: a cactus in the desert by the cove').toBeTruthy();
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
