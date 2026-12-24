import { describe, it, expect, beforeAll } from 'vitest';
import { makeWorldNoise, vegRandom } from '../../src/world/worldNoise.ts';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { chunkTrees, tileTrees, TREE_TILE } from '../../src/world/farTrees.ts';
import { createFarEdits, editsSince } from '../../src/world/farEdits.ts';
import { greatTreesAround } from '../../src/render/trees/greatTrees.ts';
import { FAR_N, farCell, levelOrigin, makeLevel, moveLevel, mendLevel } from '../../src/world/farLevels.ts';

// What a player felled and dug stays felled and dug from afar (world/farEdits.ts), told by the same rule as up close.
const SEED = 12345;
const { noise2D } = makeWorldNoise(SEED);
const top = (x, z) => columnSurface(noise2D, x, z).surfaceY;
let worker;
beforeAll(async () => {
  let handler;
  const posted = [];
  globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
  await import('../../src/world/terrain.worker.ts');
  handler({ data: { type: 'init', payload: { seed: SEED, ground: 'smooth' } } });
  worker = (type, payload) => { posted.length = 0; handler({ data: { type, payload } }); return posted; };
});
const plant = (cx, cz, edits) => { const out = []; chunkTrees(noise2D, SEED, cx, cz, (x, y, z) => out.push(`${x},${z}`), edits); return out; };
/** A chunk of forest. */
const WOOD_CHUNK = (() => { for (let cx = -90; cx < -60; cx++) for (let cz = 55; cz < 65; cz++) if (plant(cx, cz, null).length >= 4) return [cx, cz]; })();
/** Far edits that hold a trunk cut through at each of `trees`. */
const cut = (trees) => {
  const edits = createFarEdits(top);
  edits.take(trees.map((t) => { const [x, z] = t.split(',').map((v) => Math.floor(Number(v))); return [x, top(x, z) + 2, z, 0]; }));
  return edits;
};
const changesOf = (edits, share) => ({ edits, felledShare: share, forget() {} });

describe('the far land shows what players changed', () => {
  it('leaves out the trees the near land leaves out, and no other', () => {
    const [cx, cz] = WOOD_CHUNK, before = plant(cx, cz, null);
    const felled = before.slice(0, 2);
    worker('generate', { cx, cz });
    let near;
    for (const t of felled) {
      const [x, z] = t.split(',').map((v) => Math.floor(Number(v)));
      const posted = worker('update_block', { cx, cz, x: x - cx * 16, y: top(x, z) + 2, z: z - cz * 16, blockType: 0 });
      near = posted.find((m) => m.type === 'chunk_mesh').payload.trees;
    }
    const nearTrees = [];
    for (let i = 0; i < near.length; i += 5) if (near[i + 3] < 100) nearTrees.push(`${near[i]},${near[i + 2]}`);
    const far = plant(cx, cz, cut(felled));
    expect(far).toEqual(before.filter((t) => !felled.includes(t)));
    for (const t of felled) expect(nearTrees).not.toContain(t);
    const tx = Math.floor((cx * 16) / TREE_TILE), tz = Math.floor((cz * 16) / TREE_TILE);
    expect(tileTrees(noise2D, SEED, tx, tz, cut(felled)).count).toBe(tileTrees(noise2D, SEED, tx, tz).count - 2);
  });

  it('a tree put back stands again', () => {
    const [cx, cz] = WOOD_CHUNK, before = plant(cx, cz, null), edits = cut(before);
    expect(plant(cx, cz, edits)).toEqual([]);
    const was = new Map(), now = new Map();
    for (const t of before) { const [x, z] = t.split(',').map((v) => Math.floor(Number(v))); was.set(`${x}_${top(x, z) + 2}_${z}`, 0); }
    edits.take(editsSince(was, now));
    expect(plant(cx, cz, edits)).toEqual(before);
  });

  it('a pit is a pit in the maps, and a cleared wood is clear', () => {
    const [cx, cz] = WOOD_CHUNK, x0 = cx * 16, z0 = cz * 16, level = 0, cell = farCell(level);
    const ox = levelOrigin(x0, level), oz = levelOrigin(z0, level);
    const map = makeLevel(level);
    moveLevel(map, null, noise2D, SEED, ox, oz);
    const o = (Math.round((z0 + 8) / cell) - oz) * FAR_N + Math.round((x0 + 8) / cell) - ox;
    const was = map.h[o], crowns = map.c[o * 4 + 2];
    const edits = createFarEdits(top), pit = [];
    for (let x = x0; x < x0 + 16; x++) for (let z = z0; z < z0 + 16; z++) for (let d = 0; d < 6; d++) pit.push([x, top(x, z) - d, z, 0]);
    expect(mendLevel(map, noise2D, SEED, edits.take(pit), changesOf(edits, () => 0))).toBe(true);
    expect(was - map.h[o]).toBeCloseTo(6, 3);
    expect(crowns).toBeGreaterThan(0);
    mendLevel(map, noise2D, SEED, [[x0, z0]], changesOf(edits, () => 1));
    expect(map.c[o * 4 + 2]).toBe(0);
    // Read again as the map moves, it is the same pit; and one cell dug is nothing to it.
    const moved = makeLevel(level);
    moveLevel(moved, null, noise2D, SEED, ox, oz, changesOf(edits, () => 0));
    expect(was - moved.h[o]).toBeCloseTo(6, 3);
    const far = makeLevel(4), one = createFarEdits(top);
    moveLevel(far, null, noise2D, SEED, levelOrigin(x0, 4), levelOrigin(z0, 4));
    expect(mendLevel(far, noise2D, SEED, one.take([[x0 + 3, top(x0 + 3, z0 + 3), z0 + 3, 0]]), changesOf(one, () => 0))).toBe(false);
  }, 60000);

  it('a great tree felled is gone from every distance', () => {
    const [t] = greatTreesAround(SEED, 0, 0, 400);
    const x = Math.floor(t.x), z = Math.floor(t.z), edits = new Map();
    for (let dy = 1; dy <= 6; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) edits.set(`${x + dx}_${top(x, z) + dy}_${z + dz}`, 0);
    const left = greatTreesAround(SEED, 0, 0, 400, edits);
    expect(left.some((g) => g.x === t.x && g.z === t.z)).toBe(false);
    expect(left.length).toBe(greatTreesAround(SEED, 0, 0, 400).length - 1);
    expect(vegRandom(SEED, x, z, 6)).toBeCloseTo(t.seed, 6);
  });
});
