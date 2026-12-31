import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { createGroundIndex } from '../../src/world/groundIndex.js';
import { keepUnchanged } from '../../src/world/chunkStreamer.ts';
import { createPlacedCellColliders, createEditSeq } from '../../src/world/placedCellColliders.js';
import { generateMesh } from '../../src/world/mesher.js';
import { floorInColumn, columnFaces } from '../../src/game/mobFloor.js';
import { heightGridAt } from '../../src/game/localPath.js';
import { CHUNK_SIZE, CHUNK_VOLUME, voxelIndex, chunkOf } from '../../src/world/chunkLayout.js';
import { isDungeonChunk } from '../../src/world/dungeonStamp.js';
import { raycastFloor, raycastTop } from '../_support/rapierGroundProbes.js';

// The ground index answers what the colliders would (world/groundIndex.ts): mobs stand by the index and the player on Rapier's meshes, so both must hold the
// same ground. The real worker's chunks go into both, and thousands of columns are asked of both.

const posted = [];
let handler;
// The worker posts through `self`, and Rapier's wasm glue traps on a stand-in `self`, so it stands in only for a message.
const standIn = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
function send(type, payload) {
  globalThis.self = standIn;
  try { handler({ data: { type, payload } }); } finally { delete globalThis.self; }
}
beforeAll(async () => {
  await RAPIER.init({});
  globalThis.self = standIn;
  try { await import('../../src/world/terrain.worker.js'); } finally { delete globalThis.self; }
});

/** A run's random numbers, the same every run. */
function seeded(s = 12345) {
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/** Which solid triangle `t` of a chunk's `part` is of, a bit: a tree, a block in the ground, or the ground. */
const kindOf = (part, t) => (part.sphere === undefined ? 2 : part.indices[t * 3] < part.blockCorners ? 4 : 1);

/** The worker's chunks in a ground index and in a Rapier world, kept in step as Terrain.tsx keeps them. */
function twoGrounds(ground) {
  send('init', { ground });
  posted.length = 0;
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const index = createGroundIndex();
  const bodies = new Map(), meshes = new Map(), solids = new WeakMap();
  const drop = (cx, cz) => {
    const key = `${cx}_${cz}`;
    if (bodies.has(key)) world.removeRigidBody(bodies.get(key));
    bodies.delete(key);
    meshes.delete(key);
  };
  /** Lands every mesh the worker has posted; returns how many. */
  const land = () => {
    const landed = posted.splice(0).filter((m) => m.type === 'chunk_mesh').map((m) => m.payload);
    for (const news of landed) {
      const p = keepUnchanged(news, meshes.get(`${news.cx}_${news.cz}`)?.whole);
      drop(p.cx, p.cz);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.cx * CHUNK_SIZE, 0, p.cz * CHUNK_SIZE));
      const parts = [p, p.treeShape].filter((m) => m?.indices.length);
      for (const m of parts) { solids.set(world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, m.indices), body), m); }
      bodies.set(`${p.cx}_${p.cz}`, body);
      meshes.set(`${p.cx}_${p.cz}`, { cx: p.cx, cz: p.cz, parts, whole: p });
      index.setChunk(p.cx, p.cz, p);
    }
    world.step();
    return landed.length;
  };
  return {
    index, world, meshes, land, whose: (c, triangle) => { const m = solids.get(c); return kindOf(m, triangle % (m.indices.length / 3)); },
    generate(cx0, cx1, cz0, cz1) {
      for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) send('generate', { cx, cz });
      return land();
    },
    unload(cx, cz) {
      drop(cx, cz);
      index.dropChunk(cx, cz);
      world.step();
    },
    edit(x, y, z, blockType) {
      const cx = chunkOf(x), cz = chunkOf(z);
      send('update_block', { cx, cz, x: x - cx * CHUNK_SIZE, y, z: z - cz * CHUNK_SIZE, blockType });
      return land();
    },
  };
}

/** Every crossing of the vertical at world (px, pz), from every triangle of the chunks round it, the highest first. */
function everyCrossing(meshes, px, pz) {
  const out = [];
  for (const { cx, cz, parts } of meshes.values()) {
    const x = px - cx * CHUNK_SIZE, z = pz - cz * CHUNK_SIZE;
    if (x < -1 || z < -1 || x > CHUNK_SIZE + 1 || z > CHUNK_SIZE + 1) continue;
    for (const part of parts) {
      const { positions: p, indices: ix } = part;
      for (let t = 0; t < ix.length; t += 3) {
        const [a, b, c] = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3];
        const up = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
        if (Math.abs(up) < 1e-9) continue;
        const l1 = ((p[c + 2] - p[b + 2]) * (x - p[b]) - (p[c] - p[b]) * (z - p[b + 2])) / -up;
        const l2 = ((p[a + 2] - p[c + 2]) * (x - p[c]) - (p[a] - p[c]) * (z - p[c + 2])) / -up;
        const w = [-l1, -l2, 1 + l1 + l2];
        if (w.some((v) => v < -1e-5)) continue;
        out.push({ y: w[0] * p[a + 1] + w[1] * p[b + 1] + w[2] * p[c + 1], enters: up > 0, of: kindOf(part, t / 3) });
      }
    }
  }
  return out.sort((m, n) => n.y - m.y);
}
const floorOfEvery = (all, feet) => floorInColumn(columnFaces(all.map((c) => c.y), all.map((c) => c.enters), all.length, [], all.map((c) => c.of)), feet);
/** Whether two crossings that face apart lie within a ray's step past a face. */
const backToBack = (all) => all.some((c, i) => all.slice(i + 1).some((d) => c.y - d.y < 0.0101 && c.enters !== d.enters));

const same = (a, b) => a === b || (a !== null && b !== null && Math.abs(a - b) < 2e-3);

/**
 * Asks both grounds of `n` columns in x0..x1, z0..z1, half at column centres as the AI grids ask, half at random points,
 * from feet near the top and down through the rock. Returns the counts and the answers that no back-to-back pair explains.
 */
function compare({ index, world, meshes, whose }, [x0, x1, z0, z1], n, rnd) {
  const top = raycastTop(RAPIER, world), floor = raycastFloor(RAPIER, world, whose);
  const seen = { asked: 0, floors: 0, walls: 0, buried: 0, none: 0, early: 0, paired: 0 };
  // Two chunks share the half cell on each side of their border: until both have come the index says nothing of it, and the ray half a truth.
  const come = (x, z) => [-0.4999, 0.4999].every((i) => [-0.4999, 0.4999].every((j) => meshes.has(`${chunkOf(x + 0.1 + i)}_${chunkOf(z + 0.1 + j)}`)));
  const wrong = [];
  for (let i = 0; i < n; i++) {
    let x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    if (i % 2) { x = Math.floor(x) + 0.4; z = Math.floor(z) + 0.4; }
    if (!come(x, z)) { seen.early++; if (index.topAt(x, z) !== null || index.floorAt(x, z, 30) !== null) wrong.push(`(${x}, ${z}) answers before its land has come`); continue; }
    const t = top(x, z);
    if (!same(t, index.topAt(x, z))) wrong.push(`top (${x}, ${z}): ray ${t}, index ${index.topAt(x, z)}`);
    const feet = i % 3 && t !== null ? t + rnd() * 6 - 5 : rnd() * 60;
    const a = floor(x, z, feet), b = index.floorAt(x, z, feet);
    seen.asked++;
    if (a === null) seen.none++; else if (a === Infinity) seen.walls++; else seen.floors++;
    if (Number.isFinite(a) && t - a > 3) seen.buried++; // a floor under a roof, a canopy or the rock
    if (same(a, b)) continue;
    const all = everyCrossing(meshes, x + 0.1, z + 0.1);
    if (backToBack(all) && same(b, floorOfEvery(all, feet))) seen.paired++;
    else wrong.push(`floor (${x}, ${z}) from ${feet}: ray ${a}, index ${b}, every triangle ${floorOfEvery(all, feet)}`);
  }
  return { ...seen, wrong };
}

/** The nearest dungeon chunk to the origin. */
function dungeonChunk() {
  for (let r = 0; r < 30; r++) for (let cx = -r; cx <= r; cx++) for (let cz = -r; cz <= r; cz++) if (isDungeonChunk(cx, cz)) return [cx, cz];
  return null;
}

describe('over the worker\'s own ground', () => {
  for (const [name, ground, at] of [
    ['smooth, round the Hearth', 'smooth', () => [0, 0]],
    ['cubes, round the Hearth', 'cubes', () => [0, 0]],
    ['smooth, round a dungeon', 'smooth', dungeonChunk],
  ]) {
    it(`${name}: every top, and every floor from the feet up and down the rock, is the ray's`, () => {
      const [cx, cz] = at();
      const g = twoGrounds(ground);
      expect(g.generate(cx - 1, cx + 1, cz - 1, cz + 1), 'SETUP: nine chunks').toBe(9);
      // The edge columns too: past the outer chunks' last half cell the surface stops, for both.
      const box = [(cx - 1) * CHUNK_SIZE - 1, (cx + 2) * CHUNK_SIZE + 1, (cz - 1) * CHUNK_SIZE - 1, (cz + 2) * CHUNK_SIZE + 1];
      const r = compare(g, box, 12000, seeded());
      expect(r.wrong.slice(0, 8), `${r.wrong.length} of ${r.asked}`).toEqual([]);
      expect(r.floors, 'SETUP: floors asked for').toBeGreaterThan(5000);
      expect(r.walls, 'SETUP: columns with no floor in reach').toBeGreaterThan(500);
      expect(r.buried, 'SETUP: floors of caves, and under canopies').toBeGreaterThan(200);
      expect(r.early, 'SETUP: columns off the chunks, and on their rim').toBeGreaterThan(20);
      expect(r.paired / r.asked, 'answers put down to a pair of faces on one plane').toBeLessThan(0.01);
      g.world.free();
    });
  }
});

it('land that is still arriving answers as it will when all of it has come, or not at all', () => {
  // On the rim of what was loaded a cave's floor could come without the land over it, and a monster made there stood 34 m under the hill.
  const g = twoGrounds('smooth'), alone = createGroundIndex(), rnd = seeded(7), wrong = [], seen = { same: 0, none: 0 };
  g.generate(-1, 1, -1, 1);
  const { cx, cz, parts: [land, trees] } = g.meshes.get('0_0');
  alone.setChunk(cx, cz, { ...land, treeShape: trees });
  for (let i = 0; i < 20000; i++) {
    const x = rnd() * (CHUNK_SIZE + 2) - 1, z = rnd() * (CHUNK_SIZE + 2) - 1, feet = rnd() * 60, a = alone.floorAt(x, z, feet), t = alone.topAt(x, z);
    if (a === null && t === null) seen.none++;
    else if (same(a, g.index.floorAt(x, z, feet)) && same(t, g.index.topAt(x, z))) seen.same++;
    else wrong.push(`(${x.toFixed(2)}, ${z.toFixed(2)}) from ${feet.toFixed(1)}: ${a} and ${t} alone, ${g.index.floorAt(x, z, feet)} and ${g.index.topAt(x, z)} with its neighbours`);
  }
  expect(wrong.slice(0, 5), `${wrong.length} of ${seen.same + wrong.length}`).toEqual([]);
  expect(seen.same / 20000, 'SETUP: its middle, 15 m of 18 each way').toBeGreaterThan(0.65);
  g.world.free();
});

it('what grows on the land opens no way through it: the rock under a tree is rock, down to every cave', () => {
  // A trunk stands a little way in the land. Read as the end of all rock, its foot let whoever fought in a cave under a tree walk into the
  // wall and drop to the bottom of the world: the guard of the first cave went that way, and the cave could not be won.
  const g = twoGrounds('smooth'), bare = createGroundIndex(), rnd = seeded(42);
  g.generate(-2, 2, -2, 2);
  for (const { cx, cz, parts } of g.meshes.values()) bare.setChunk(cx, cz, { ...parts[0], treeShape: null });
  const seen = { trees: 0, air: 0 }, wrong = [];
  const posts = [...g.meshes.values()].flatMap(({ cx, cz, parts }) => Array.from({ length: (parts[1]?.positions.length ?? 0) / 3 }, (_, i) => [cx * CHUNK_SIZE + parts[1].positions[i * 3], cz * CHUNK_SIZE + parts[1].positions[i * 3 + 2]]));
  for (let i = 0; i < 6000; i++) {
    const at = posts[Math.floor(rnd() * posts.length)], x = at[0] + rnd() * 0.8 - 0.4, z = at[1] + rnd() * 0.8 - 0.4, land = bare.topAt(x, z);
    if (land === null || !(g.index.topAt(x, z) > land + 0.5)) continue;
    const feet = rnd() * (land - 6), a = bare.floorAt(x, z, feet), b = g.index.floorAt(x, z, feet);
    seen.trees++;
    if (Number.isFinite(a)) seen.air++;
    if (!same(a, b)) wrong.push(`(${x.toFixed(2)}, ${z.toFixed(2)}) from ${feet.toFixed(1)}: ${b} under the tree, ${a} without it`);
  }
  expect(wrong.slice(0, 5), `${wrong.length} of ${seen.trees}`).toEqual([]);
  expect(seen.trees, 'SETUP: columns under trees').toBeGreaterThan(500);
  expect(seen.air, 'SETUP: caves under trees').toBeGreaterThan(20);
  g.world.free();
});

it('nor does what is built on it: under a wall at the edge of a moat the rock is rock, down to every cave', () => {
  // A block's foot stands a cell deep in the land. Read as the end of all rock, it let a monster in the moat walk under the wall and drop into a cave.
  const g = twoGrounds('smooth'), wrong = [], cells = [];
  g.generate(-2, 2, -2, 2);
  for (let x = -30; x < 46 && cells.length < 12; x += 3) for (let z = -30; z < 46 && cells.length < 12; z += 3) {
    const top = g.index.topAt(x + 0.4, z + 0.4), under = (d) => g.index.floorAt(x + 0.4, z + 0.4, top - d);
    if (top > 36 && [5, 6, 7].every((d) => under(d) === Infinity)) cells.push({ x, z, top, was: Array.from({ length: top - 6 }, (_, i) => under(5 + i)) });
  }
  expect(cells.length, 'SETUP: whole rock right under the land').toBe(12);
  expect(cells.filter(({ was }) => was.some(Number.isFinite)).length, 'SETUP: with a cave further down').toBeGreaterThan(5);
  for (const { x, z, top } of cells) for (const h of [0, 1]) g.edit(x, Math.floor(top + 0.5) + h, z, 3);
  for (const { x, z, top, was } of cells) {
    expect(g.index.topAt(x + 0.4, z + 0.4), 'SETUP: the wall stands').toBeGreaterThan(top + 1);
    was.forEach((a, i) => { const b = g.index.floorAt(x + 0.4, z + 0.4, top - 5 - i); if (!same(a, b)) wrong.push(`(${x}, ${z}) from ${5 + i} under: ${b} with the wall, ${a} without`); });
  }
  expect(wrong.slice(0, 5), `${wrong.length} in all`).toEqual([]);
  g.world.free();
});

describe('when the ground changes', () => {
  it('says so with its number, and only then: what is kept of it (the store\'s getGroundRev) is good for as long as that stands', () => {
    const index = createGroundIndex();
    const changed = (call) => { const was = index.rev(); call(); return index.rev() > was; };
    const flat = { positions: new Float32Array([0, 5, 0, 0, 5, 16, 16, 5, 0]), indices: new Uint32Array([0, 1, 2]) };
    expect(changed(() => index.setChunk(0, 0, flat))).toBe(true);
    expect(changed(() => { index.floorAt(3, 3, 6); index.topAt(3, 3); })).toBe(false);
    expect(changed(() => index.addCell(3, 5, 3))).toBe(true);
    expect(changed(() => index.removeCell(3, 9, 3)), 'no such cell').toBe(false);
    expect(changed(() => index.removeCell(3, 5, 3))).toBe(true);
    expect(changed(() => index.setChunk(0, 0, flat)), 'meshed again').toBe(true);
    expect(changed(() => index.dropChunk(4, 4)), 'never loaded').toBe(false);
    expect(changed(() => index.dropChunk(0, 0))).toBe(true);
  });

  let g, rnd;
  const HOME = [-CHUNK_SIZE, 2 * CHUNK_SIZE, -CHUNK_SIZE, 2 * CHUNK_SIZE];
  /** Ask the index for every column centre of the box, so an answer it fails to forget is there to be given. */
  const keepAll = ([x0, x1, z0, z1]) => { for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) g.index.floorAt(x + 0.4, z + 0.4, 50); };
  beforeEach(() => {
    rnd = seeded(777);
    g = twoGrounds('smooth');
    g.generate(-1, 1, -1, 1);
    keepAll(HOME);
  });
  afterEach(() => g.world.free());

  it('a pit, a pillar and a roof across a chunk seam: every column of every chunk they re-mesh', () => {
    // Column 15, 16 by z: the seam between chunks 0_0 and 1_0, so an edit on one side moves the other side's surface.
    const top = Math.round(g.index.topAt(15.4, 20.4));
    const before = [15, 16].map((x) => g.index.floorAt(x + 0.4, 20.4, top));
    let landed = 0;
    for (const x of [15, 16]) for (let y = top; y > top - 4; y--) landed += g.edit(x, y, 20, 0);
    expect(landed, 'SETUP: each dig re-meshes both sides of the seam').toBeGreaterThan(8);
    const dug = [15, 16].map((x) => g.index.floorAt(x + 0.4, 20.4, top - 3));
    for (const i of [0, 1]) expect(before[i] - dug[i], `the pit's floor at column ${15 + i}`).toBeGreaterThan(2);
    for (let y = top; y < top + 6; y++) g.edit(15, y, 24, 3);
    for (let x = 13; x <= 18; x++) g.edit(x, top + 4, 27, 3);
    expect(compare(g, [8, 24, 12, 31], 4000, rnd).wrong).toEqual([]);
  });

  it('a neighbour unloads and comes back: the edge columns, which read its overhang, follow it', () => {
    const edge = [15.4, 5.4];
    const had = g.index.floorAt(...edge, g.index.topAt(...edge));
    g.unload(1, 0);
    expect(compare(g, HOME, 6000, rnd).wrong).toEqual([]);
    expect(g.index.topAt(20.4, 5.4), 'the unloaded chunk still answers').toBe(null);
    expect(g.index.floorAt(20.4, 5.4, 50)).toBe(null);
    keepAll(HOME);
    g.generate(1, 1, 0, 0);
    expect(g.index.floorAt(...edge, g.index.topAt(...edge))).toBeCloseTo(had, 6);
    expect(compare(g, HOME, 6000, rnd).wrong).toEqual([]);
  });

  it('a mob\'s grid is the one the rays build', () => {
    // A wall among them: level village ground has no column it cannot stand in.
    const foot = Math.floor(g.index.topAt(5.4, 5.4));
    for (let x = 2; x < 9; x++) for (let y = foot; y < foot + 8; y++) g.edit(x, y, 5, 3);
    const floor = raycastFloor(RAPIER, g.world, g.whose);
    let cells = 0;
    for (let i = 0; i < 60; i++) {
      const x = 2 + rnd() * 26 - 10, z = 2 + rnd() * 26 - 10, feet = g.index.topAt(x, z);
      const ray = heightGridAt(x, z, feet, floor), index = heightGridAt(x, z, feet, g.index.floorAt);
      expect(index === null, `at (${x}, ${z})`).toBe(ray === null);
      ray?.forEach((h, c) => { cells++; expect(same(h, index[c]), `[${c}] at (${x}, ${z}): ray ${h}, index ${index[c]}`).toBe(true); });
    }
    expect(cells, 'SETUP: no mob had a grid').toBeGreaterThan(20 * 81);
  });
});

describe('a placed cell is ground from the click until its chunk\'s mesh holds it', () => {
  const GROUND = 52, ROOF = 56; // solid y 0..51, and a roof of cells at y 56
  // Over the seam between chunks 0_0 and 1_0 (x 14..17), so both re-mesh in one commit, as a roof over any border does.
  const ROOF_COLS = [14, 15, 16, 17].flatMap((x) => [5, 6, 7].map((z) => [x, z]));
  const mesh = (cx, roofed) => {
    const blocks = new Uint8Array(CHUNK_VOLUME);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < GROUND; y++) blocks[voxelIndex(x, y, z)] = 1;
    if (roofed) for (const [x, z] of ROOF_COLS) if (chunkOf(x) === cx) blocks[voxelIndex(x & 15, ROOF, z)] = 1;
    return generateMesh(cx, 0, blocks, undefined);
  };
  let world, index, cells, trimeshes;
  const trimesh = (cx, m) => world.createCollider(RAPIER.ColliderDesc.trimesh(m.positions, m.indices),
    world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * CHUNK_SIZE, 0, 0)));
  const step = () => { world.step(); cells.afterStep(); };
  beforeEach(() => {
    world = new RAPIER.World({ x: 0, y: -30, z: 0 });
    index = createGroundIndex();
    cells = createPlacedCellColliders(world, RAPIER, createEditSeq(), index);
    trimeshes = [0, 1].map((cx) => { const m = mesh(cx, false); index.setChunk(cx, 0, m); return trimesh(cx, m); });
    trimeshes.forEach((t, cx) => cells.landed(cx, 0, 0, t));
    step();
    for (let x = 10; x < 22; x++) for (let z = 2; z < 11; z++) index.floorAt(x + 0.4, z + 0.4, GROUND); // kept, unroofed
  });
  afterEach(() => world.free());

  /** The roof is over its columns and the ground is under it and beside it. */
  function roofed(when) {
    for (const [x, z] of ROOF_COLS) {
      expect(index.topAt(x + 0.4, z + 0.4), `${when}: the top over the roof at ${x}, ${z}`).toBeCloseTo(ROOF + 1, 3);
      expect(index.floorAt(x + 0.4, z + 0.4, GROUND), `${when}: the floor under the roof at ${x}, ${z}`).toBeCloseTo(GROUND, 3);
      expect(index.floorAt(x + 0.4, z + 0.4, ROOF + 1), `${when}: standing on the roof at ${x}, ${z}`).toBeCloseTo(ROOF + 1, 3);
    }
    for (const [x, z] of [[10, 9], [20, 9], [13, 6], [18, 6]]) {
      expect(index.topAt(x + 0.4, z + 0.4), `${when}: the ground beside the roof at ${x}, ${z}`).toBeCloseTo(GROUND, 3);
    }
  }
  const bare = (when) => { for (const [x, z] of ROOF_COLS) expect(index.topAt(x + 0.4, z + 0.4), `${when}: a roof at ${x}, ${z}`).toBeCloseTo(GROUND, 3); };

  it('holds through the click, the re-mesh of both chunks before any world step, and the step that retires the cuboids', () => {
    bare('before');
    let last = 0;
    for (const [x, z] of ROOF_COLS) last = cells.add(x, ROOF, z);
    roofed('at the click');
    step();
    // The world's own query loses the ground between the commit and the next step; the index must not.
    trimeshes.forEach((t) => world.removeCollider(t, true));
    [0, 1].forEach((cx) => { const m = mesh(cx, true); cells.landed(cx, 0, last, trimesh(cx, m)); index.setChunk(cx, 0, m); });
    const ray = raycastTop(RAPIER, world);
    expect([ray(10.4, 9.4), ray(20.4, 9.4)], 'SETUP: the world still sees both chunks, so this window measures nothing').toContain(null);
    roofed('re-meshed, not stepped');
    step();
    expect(cells.size(), 'SETUP: the cuboids are gone').toBe(0);
    roofed('retired');
  });

  it('goes with its chunk, and with a wipe', () => {
    for (const [x, z] of ROOF_COLS) cells.add(x, ROOF, z);
    cells.dropChunk(0, 0);
    index.dropChunk(0, 0);
    expect([index.topAt(14.4, 6.4), index.floorAt(14.4, 6.4, GROUND)], 'a cell outlived its chunk').toEqual([null, null]);
    const on = () => [index.topAt(16.4, 6.4), index.floorAt(16.4, 6.4, ROOF + 1)];
    expect(on().map(Math.round)).toEqual([ROOF + 1, ROOF + 1]);
    cells.clear();
    expect(on().map(Math.round), 'a wiped cell still holds a mob up').toEqual([GROUND, GROUND]);
  });

  it('a cell on the ground is a step up, not a slab over air', () => {
    cells.add(12, GROUND, 6);
    expect(index.floorAt(12.4, 6.4, GROUND)).toBeCloseTo(GROUND + 1, 3);
    expect(index.floorAt(12.4, 6.4, 20), 'the rock under the cell read as air').toBe(Infinity);
  });
});
