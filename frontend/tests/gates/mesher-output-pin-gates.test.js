import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { generateMesh } from '../../src/world/mesher.js';

// THE MESHER'S OUTPUT, PINNED TO THE BYTE. The geometry and merge-key gates say what the output must MEAN (winding, UVs,
// AO, biome footprint); this one says the output must not CHANGE, so a rewrite meant to be invisible is held to it:
// every array, its element type and its length, over fixtures that reach every branch (all six directions, solid
// against water, a biome border, no biome ids at all, and a chunk that outgrows the scratch buffers mid-chunk).
//
// Every fixture is built here from a seeded LCG, so terrain tuning and the noise library cannot move the digest: it
// moves only when the mesher's output does. A change that is MEANT to change the output re-pins the digest in the same
// commit, with the reason in its body.

const CHUNK = 16;
const HEIGHT = 256;
const idx = (x, y, z) => x + CHUNK * (z + CHUNK * y);
const lcg = (seed) => () => (seed = Math.imul(1664525, seed) + 1013904223 | 0) / 4294967296 + 0.5;

// Rolling ground: stone under a surface block, a lake of water in the low half, and two biomes split by a wavy border.
function hillChunk(seed) {
  const rnd = lcg(seed);
  const a = rnd() * 6, b = rnd() * 6, c = 2 + rnd() * 3;
  const blocks = new Uint8Array(CHUNK * CHUNK * HEIGHT);
  const biomeIds = new Uint8Array(CHUNK * CHUNK);
  for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    const top = Math.floor(60 + 6 * Math.sin(x / c + a) + 5 * Math.cos(z / c + b));
    for (let y = 0; y < top; y++) blocks[idx(x, y, z)] = 3;
    blocks[idx(x, top, z)] = top < 58 ? 5 : 1;
    for (let y = top + 1; y < 60; y++) blocks[idx(x, y, z)] = 9;
    biomeIds[z * CHUNK + x] = x + 3 * Math.sin(z + a) < 8 ? 2 : 5;
  }
  return { blocks, biomeIds };
}

// Caves, overhangs, water and every block type the hills lack: the lower 48 layers filled at random.
function rubbleChunk(seed) {
  const rnd = lcg(seed);
  const blocks = new Uint8Array(CHUNK * CHUNK * HEIGHT);
  const biomeIds = new Uint8Array(CHUNK * CHUNK);
  for (let i = 0; i < biomeIds.length; i++) biomeIds[i] = Math.floor(rnd() * 8);
  const types = [0, 0, 0, 1, 2, 3, 5, 7, 9, 9];
  for (let y = 0; y < 48; y++) for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    blocks[idx(x, y, z)] = types[Math.floor(rnd() * types.length)];
  }
  return { blocks, biomeIds };
}

// No two neighbours share a face, so nothing merges: 6 quads per solid cell, 24,576 in all.
function checkerChunk() {
  const blocks = new Uint8Array(CHUNK * CHUNK * HEIGHT);
  for (let y = 0; y < 32; y++) for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) {
    if ((x + y + z) % 2 === 0) blocks[idx(x, y, z)] = 1 + ((x + z) % 4);
  }
  return blocks;
}

const KEYS = ['positions', 'normals', 'colors', 'uvs', 'indices', 'ao'];
const digest = (meshes) => {
  const h = createHash('sha256');
  for (const m of meshes) for (const k of KEYS) {
    h.update(`${k}:${m[k].constructor.name}:${m[k].length};`);
    h.update(new Uint8Array(m[k].buffer, m[k].byteOffset, m[k].byteLength));
  }
  return h.digest('hex');
};
const directions = (m) => {
  const seen = new Set();
  for (let i = 0; i < m.normals.length; i += 3) seen.add(m.normals.slice(i, i + 3).join(','));
  return seen.size;
};

describe('greedy mesher — output pinned to the byte', () => {
  it('the fixtures reach every branch the pin is meant to hold', () => {
    expect(directions(generateMesh(0, 0, rubbleChunk(7).blocks, rubbleChunk(7).biomeIds)), 'all six face directions').toBe(6);
    // A lake over the hills: the stone under it still has faces (solid beside water), and the water itself has none.
    const { blocks, biomeIds } = hillChunk(1);
    const dry = blocks.map((b) => (b === 9 ? 0 : b));
    const wet = generateMesh(0, 0, blocks, biomeIds), open = generateMesh(0, 0, dry, biomeIds);
    expect(wet.indices.length, 'the lake bed keeps its faces').toBe(open.indices.length);
    expect(blocks.includes(9), 'the hills hold water').toBe(true);
    expect(new Set(biomeIds).size, 'a biome border').toBe(2);
  });

  // A fresh copy of the module, so its scratch buffers start at their first size and the checker chunk, meshed first,
  // grows them mid-chunk.
  it('every array, its type and its length match the pinned digest', async () => {
    vi.resetModules();
    const fresh = await import('../../src/world/mesher.js');
    const meshes = [fresh.generateMesh(0, 0, checkerChunk(), undefined)];
    expect(meshes[0].indices.length / 6, 'the checker chunk outgrows the starting scratch').toBeGreaterThan(fresh.START_QUADS);
    for (const seed of [1, 2, 3, 4]) {
      const { blocks, biomeIds } = hillChunk(seed);
      meshes.push(fresh.generateMesh(seed, -seed, blocks, biomeIds));
    }
    for (const seed of [7, 99, 2026]) {
      const { blocks, biomeIds } = rubbleChunk(seed);
      meshes.push(fresh.generateMesh(0, 0, blocks, biomeIds));
    }
    meshes.push(fresh.generateMesh(0, 0, rubbleChunk(41).blocks, undefined));
    // A chunk meshed again after other, larger ones gives its first output: no call's scratch leaks into a later one.
    meshes.push(fresh.generateMesh(2, -2, hillChunk(2).blocks, hillChunk(2).biomeIds));
    expect(digest(meshes)).toBe('db1cc8483738fba8d1fc4cc04150209ff6ae7b3c78848d771888c668d16ea909');
  });

  // terrain.worker.js posts every array with its buffer in the transfer list, which detaches the buffer here. An array
  // that were a view of the mesher's scratch would take the scratch with it, and the next chunk would mesh into nothing.
  it('the arrays survive being transferred, and so does the next call', () => {
    const { blocks, biomeIds } = hillChunk(3);
    const before = digest([generateMesh(3, -3, blocks, biomeIds)]);
    const sent = generateMesh(3, -3, blocks, biomeIds);
    const received = structuredClone(sent, { transfer: KEYS.map((k) => sent[k].buffer) });
    expect(digest([received])).toBe(before);
    expect(digest([generateMesh(3, -3, blocks, biomeIds)])).toBe(before);
  });

  it('an outsized chunk does not keep its scratch: the buffers go back to their first size after it', async () => {
    vi.resetModules();
    const fresh = await import('../../src/world/mesher.js');
    const dense = new Uint8Array(CHUNK * CHUNK * HEIGHT);
    for (let y = 0; y < 128; y++) for (let z = 0; z < CHUNK; z++) for (let x = 0; x < CHUNK; x++) if ((x + y + z) % 2 === 0) dense[idx(x, y, z)] = 1;
    expect(fresh.generateMesh(0, 0, dense, undefined).indices.length / 6, 'control: the chunk is outsized').toBe(98_304);
    expect(fresh.scratchQuads()).toBe(fresh.START_QUADS);
  });
});
