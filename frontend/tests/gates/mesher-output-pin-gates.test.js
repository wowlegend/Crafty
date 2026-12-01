import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { generateMesh } from '../../src/world/mesher.js';
import { realChunk, CHUNK, HEIGHT, idx } from './_terrainFixture.js';

// THE MESHER'S OUTPUT, PINNED TO THE BYTE. The geometry and merge-key gates say what the output must MEAN (winding, UVs,
// AO, biome footprint); this one says the output must not CHANGE. It exists for rewrites of the mesher that are meant
// to be invisible, such as the scratch-buffer rewrite of 2026-12-01: every array, its element type and its length, over
// fixtures that reach every branch (all six directions, solid against water, a biome border, no biome ids at all, and a
// chunk with more quads than the scratch buffers start with, so they grow mid-chunk).
//
// A change that is MEANT to change the output re-pins the digest in the same commit, with the reason in its body.

const lcg = (seed) => () => (seed = Math.imul(1664525, seed) + 1013904223 | 0) / 4294967296 + 0.5;

// Caves, overhangs, water and every block type the fixture terrain lacks: the lower 48 layers filled at random.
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

describe('greedy mesher — output pinned to the byte', () => {
  it('the fixtures reach every branch the pin is meant to hold', () => {
    const rubble = generateMesh(0, 0, rubbleChunk(7).blocks, rubbleChunk(7).biomeIds);
    const normals = new Set();
    for (let i = 0; i < rubble.normals.length; i += 3) normals.add(rubble.normals.slice(i, i + 3).join(','));
    expect(normals.size, 'all six face directions').toBe(6);
    expect(realChunk(3, -2).distinctBiomes, 'a biome border in the real terrain').toBeGreaterThan(1);
  });

  // A fresh copy of the module, so its scratch buffers start at their first size and the checker chunk grows them
  // mid-chunk here, whatever ran before.
  it('every array, its type and its length match the pinned digest', async () => {
    vi.resetModules();
    const { generateMesh } = await import('../../src/world/mesher.js');
    const meshes = [];
    for (const [cx, cz] of [[0, 0], [3, -2], [-5, 7], [10, 10]]) {
      const { blocks, biomeIds } = realChunk(cx, cz);
      meshes.push(generateMesh(cx, cz, blocks, biomeIds));
    }
    for (const seed of [7, 99, 2026]) {
      const { blocks, biomeIds } = rubbleChunk(seed);
      meshes.push(generateMesh(0, 0, blocks, biomeIds));
    }
    meshes.push(generateMesh(0, 0, rubbleChunk(41).blocks, undefined));
    meshes.push(generateMesh(0, 0, checkerChunk(), undefined));
    expect(meshes.at(-1).indices.length / 6, 'the checker chunk outgrows the scratch buffers').toBe(24_576);
    // Meshing the same chunk twice in a row must not leak one call's scratch into the next.
    meshes.push(generateMesh(3, -2, realChunk(3, -2).blocks, realChunk(3, -2).biomeIds));
    expect(digest(meshes)).toBe('b1fb5c5beee7be9d61a0d6b7547d6b1736e59355ffdbbe8d8013fc13740eb99b');
  });

  // terrain.worker.js posts every array with its buffer in the transfer list, which detaches the buffer here. An array
  // that were a view of the mesher's scratch would take the scratch with it, and the next chunk would mesh into nothing.
  it('the arrays survive being transferred, and so does the next call', () => {
    const { blocks, biomeIds } = realChunk(-5, 7);
    const before = digest([generateMesh(-5, 7, blocks, biomeIds)]);
    const sent = generateMesh(-5, 7, blocks, biomeIds);
    const received = structuredClone(sent, { transfer: KEYS.map((k) => sent[k].buffer) });
    expect(digest([received])).toBe(before);
    expect(digest([generateMesh(-5, 7, blocks, biomeIds)])).toBe(before);
  });
});
