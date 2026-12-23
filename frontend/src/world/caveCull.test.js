import { describe, it, expect } from 'vitest';
import { skyReach, sectionMasks, pairBit, FACE, SECTION_HEIGHT, ALL_JOINED } from './caveCull.ts';
import { CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_VOLUME, voxelIndex } from './chunkLayout.ts';
import { buildField, smoothMesh, fieldIndex, sampleAir, SPAN, APRON, SMOOTH, AIR, GROUND, SKY, CAVE } from './smoothMesher.ts';
import { meshSmoothChunk, groundMask, clearGround } from './smoothChunk.js';
import { generateMesh } from './mesher.ts';

// The two answers are found on bit sets, 32 cells at a time; here each is held to a flood that visits one cell at a time,
// over random rock from nearly solid to nearly open, and then to shapes whose answer can be read off.
const STONE = 3, WATER = 9;
const lcg = (seed) => () => (seed = Math.imul(1664525, seed) + 1013904223 | 0) / 4294967296 + 0.5;

/** Every cell joined to `starts` through `isOpen`, by a flood over a w x h x w box: a Set of x + w * (z + w * y). */
function flood(w, h, isOpen, starts) {
  const seen = new Set(), todo = [];
  const visit = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= w || z >= w || y >= h || !isOpen(x, y, z)) return;
    const k = x + w * (z + w * y);
    if (!seen.has(k)) { seen.add(k); todo.push([x, y, z]); }
  };
  for (const s of starts) visit(...s);
  while (todo.length) {
    const [x, y, z] = todo.pop();
    visit(x - 1, y, z); visit(x + 1, y, z); visit(x, y - 1, z); visit(x, y + 1, z); visit(x, y, z - 1); visit(x, y, z + 1);
  }
  return seen;
}

describe('skyReach: the air joined to the sky', () => {
  it('is what a flood from the sky reaches, whatever the height and however open the rock', () => {
    const span = 20;
    let caves = 0, reachedBelow = 0;
    for (const [seed, height, share] of [[1, 40, 0.3], [2, 64, 0.5], [3, 33, 0.65], [4, 97, 0.68], [5, 31, 0.72], [6, 128, 0.6]]) {
      const rnd = lcg(seed), ground = new Uint32Array(span * span * 8), solid = new Uint8Array(span * span * height);
      for (let i = 0; i < solid.length; i++) {
        if (rnd() >= share || i >= span * span * (height - 2)) continue;
        solid[i] = 1;
        const y = Math.floor(i / (span * span)), c = i % (span * span);
        ground[c * 8 + (y >> 5)] |= 1 << (y & 31);
      }
      const out = skyReach(ground, span, height, new Uint32Array(ground.length).fill(0xdeadbeef)); // what a chunk before left
      const top = [];
      for (let z = 0; z < span; z++) for (let x = 0; x < span; x++) top.push([x, height - 1, z]);
      const want = flood(span, height, (x, y, z) => !solid[x + span * (z + span * y)], top);
      const got = new Set();
      for (let i = 0; i < solid.length; i++) {
        const y = Math.floor(i / (span * span)), c = i % (span * span);
        if ((out[c * 8 + (y >> 5)] >>> (y & 31)) & 1) got.add(i);
        else if (!solid[i]) caves++;
      }
      expect(got, `seed ${seed}`).toEqual(want);
      reachedBelow += [...got].filter((i) => i < span * span * (height - 8)).length;
    }
    expect(caves, 'SETUP: some air is shut off').toBeGreaterThan(1000);
    expect(reachedBelow, 'SETUP: some deep air is not').toBeGreaterThan(1000);
  });
});

describe('sectionMasks: which faces of a section are joined', () => {
  it('names each pair of faces once, either way round', () => {
    const bits = new Set();
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) { expect(pairBit(a, b)).toBe(pairBit(b, a)); bits.add(pairBit(a, b)); }
    expect(bits.size).toBe(15);
    expect([...bits].reduce((m, b) => m | b, 0)).toBe(ALL_JOINED);
  });

  it('is what a flood from each open cell finds, over random rock', () => {
    const S = CHUNK_SIZE, blocks = new Uint8Array(CHUNK_VOLUME), rnd = lcg(11);
    const share = (s) => 0.63 + s * 0.01; // from open to nearly shut, a section at a time: rock this dense is where the way through goes
    for (let i = 0; i < blocks.length; i++) blocks[i] = rnd() < share(Math.floor(i / (S * S * SECTION_HEIGHT))) ? STONE : rnd() < 0.2 ? WATER : 0;
    const masks = sectionMasks(blocks);
    expect(masks.length).toBe(CHUNK_HEIGHT / SECTION_HEIGHT);
    for (const [s, mask] of masks.entries()) {
      const isOpen = (x, y, z) => { const b = blocks[voxelIndex(x, s * SECTION_HEIGHT + y, z)]; return b === 0 || b === WATER; };
      let want = 0;
      const done = new Set();
      for (let i = 0; i < S * S * S; i++) {
        const x = i % S, z = Math.floor(i / S) % S, y = Math.floor(i / (S * S));
        if (done.has(i) || !isOpen(x, y, z)) continue;
        const body = flood(S, S, isOpen, [[x, y, z]]);
        const faces = new Set();
        for (const k of body) {
          done.add(k);
          const bx = k % S, bz = Math.floor(k / S) % S, by = Math.floor(k / (S * S));
          if (bx === 0) faces.add(FACE.west);
          if (bx === S - 1) faces.add(FACE.east);
          if (by === 0) faces.add(FACE.down);
          if (by === S - 1) faces.add(FACE.up);
          if (bz === 0) faces.add(FACE.north);
          if (bz === S - 1) faces.add(FACE.south);
        }
        for (const a of faces) for (const b of faces) if (a < b) want |= pairBit(a, b);
      }
      expect(mask, `section ${s}`).toBe(want);
    }
    expect(new Set(masks).size, 'SETUP: the sections differ').toBeGreaterThan(3);
  });

  it('a level tunnel joins the two sides it opens on, a shaft up from it the roof too, and rock joins none', () => {
    const blocks = new Uint8Array(CHUNK_VOLUME).fill(STONE, 0, voxelIndex(0, 32, 0));
    for (let x = 0; x < CHUNK_SIZE; x++) blocks[voxelIndex(x, 20, 7)] = 0;
    expect([...sectionMasks(blocks)].slice(0, 3)).toEqual([0, pairBit(FACE.west, FACE.east), ALL_JOINED]);
    for (let y = 21; y < 32; y++) blocks[voxelIndex(5, y, 7)] = WATER;
    expect(sectionMasks(blocks)[1]).toBe(pairBit(FACE.west, FACE.east) | pairBit(FACE.west, FACE.up) | pairBit(FACE.east, FACE.up));
  });
});

describe('the mesh lists its cave triangles last', () => {
  const HEIGHT = 48, TOP = 40;
  const flat = () => {
    const kind = new Uint8Array(SPAN * SPAN * HEIGHT);
    for (let y = 0; y < HEIGHT; y++) kind.fill(y <= TOP ? SMOOTH : AIR, y * SPAN * SPAN, (y + 1) * SPAN * SPAN);
    return kind;
  };
  const mesh = (kind) => smoothMesh(buildField({ kind, surface: new Float32Array(SPAN * SPAN).fill(TOP + 0.9), topY: new Int16Array(SPAN * SPAN).fill(TOP), height: HEIGHT }),
    kind.map((k) => (k === SMOOTH ? STONE : 0)), null, HEIGHT);
  const heights = (m, from, to) => [...m.indices.subarray(from, to)].map((v) => m.positions[v * 3 + 1]);
  const dig = (kind, x, y, z) => { kind[fieldIndex(x, y, z)] = AIR; };

  it('a hollow with no way out is a cave; a pit, and a tunnel that opens on it, are not', () => {
    const kind = flat();
    expect(mesh(kind).surfaceIndexCount, 'solid ground has no cave').toBe(mesh(kind).indices.length);
    for (let x = 4; x < 9; x++) for (let y = 10; y < 13; y++) dig(kind, x, y, 6);
    const shut = mesh(kind);
    expect(Math.min(...heights(shut, 0, shut.surfaceIndexCount))).toBeGreaterThan(TOP - 1);
    expect(shut.indices.length).toBeGreaterThan(shut.surfaceIndexCount);
    expect(Math.max(...heights(shut, shut.surfaceIndexCount, shut.indices.length))).toBeLessThan(14);
    expect([sampleAir(5, 11, 6), sampleAir(5, 20, 6), sampleAir(5, TOP + 1, 6), sampleAir(5, HEIGHT + 9, 6), sampleAir(5, -1, 6)]).toEqual([CAVE, GROUND, SKY, SKY, GROUND]);
    for (let y = 11; y <= TOP; y++) dig(kind, 9, y, 6);
    expect(mesh(kind).surfaceIndexCount).toBe(mesh(kind).indices.length);
  });

  it('a hollow opened only through the apron, two columns past the chunk, is no cave', () => {
    const kind = flat();
    for (let x = 6; x < CHUNK_SIZE + APRON; x++) dig(kind, x, 11, 6);
    expect(mesh(kind).surfaceIndexCount, 'CONTROL: shut at the apron\'s rim, it is one').toBeLessThan(mesh(kind).indices.length);
    for (let y = 11; y <= TOP; y++) dig(kind, CHUNK_SIZE + APRON - 1, y, 6);
    expect(mesh(kind).surfaceIndexCount).toBe(mesh(kind).indices.length);
  });

  it('a chunk\'s cubes are split with its ground: one in a shut hollow is a cave\'s, one on the land is not', () => {
    const blocks = new Uint8Array(CHUNK_VOLUME).fill(STONE, 0, voxelIndex(0, TOP + 1, 0));
    const whole = blocks.slice(), ground = groundMask(blocks, whole);
    const put = (x, y, z, b) => { blocks[voxelIndex(x, y, z)] = b; clearGround(ground, voxelIndex(x, y, z)); };
    for (let x = 3; x < 12; x++) for (let z = 3; z < 12; z++) for (let y = 10; y < 14; y++) put(x, y, z, 0);
    put(7, 11, 7, 14); // held in the hollow
    put(7, TOP + 1, 7, 15); // set on the land
    const n = SPAN * SPAN;
    const columns = { surface: new Float32Array(n).fill(TOP + 0.9), topY: new Int16Array(n).fill(TOP), biome: new Uint8Array(n), top: new Uint8Array(n).fill(STONE), second: new Uint8Array(n).fill(STONE), scale: new Float32Array(n).fill(1) };
    const { mesh: m } = meshSmoothChunk({ cx: 0, cz: 0, blocks, ground, biomeIds: null, columns, chunkAt: (dx, dz) => (dx === 0 && dz === 0 ? { blocks, ground } : null), generateMesh });
    const typesIn = (from, to) => new Set([...m.indices.subarray(from, to)].map((v) => `${m.colors[v * 3]}${m.colors[v * 3 + 2] ? ' ground' : ''}`));
    expect(typesIn(0, m.surfaceIndexCount)).toEqual(new Set(['15', '3 ground']));
    expect(typesIn(m.surfaceIndexCount, m.indices.length)).toEqual(new Set(['14', '3 ground']));
    // The hollow touches no face of its section; the land's top closes the third section's floor and nothing else.
    const floors = [FACE.west, FACE.east, FACE.up, FACE.north, FACE.south].reduce((mask, f) => mask | pairBit(FACE.down, f), 0);
    expect([...m.sections].slice(0, 4)).toEqual([0, 0, ALL_JOINED & ~floors, ALL_JOINED]);
  });
});
