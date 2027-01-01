import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { LandMesh, clothes, createSpace, roomForView } from '../../src/world/landMesh.js';

/** A chunk of `n` quads, the first `surface` of them under the sky, whose x of vertex i is i % 16. */
function chunk(n, surface = n) {
  const v = n * 4;
  const positions = new Float32Array(v * 3).map((_, i) => (i % 3 === 0 ? (i / 3) % 16 : i % 3 === 1 ? 50 : 3));
  const indices = new Uint16Array(n * 6);
  for (let q = 0; q < n; q++) indices.set([0, 1, 2, 0, 2, 3].map((k) => q * 4 + k), q * 6);
  return {
    positions, normals: new Float32Array(v * 3), uvs: new Float32Array(v * 2), colors: new Float32Array(v * 3).fill(n), ao: new Float32Array(v).fill(3),
    indices, surfaceIndexCount: surface * 6, drawnIndexCount: indices.length, glassFrom: indices.length, sphere: [8, 50, 8, 14],
  };
}
const eye = (x, y, z, tx, ty, tz) => {
  const c = new THREE.PerspectiveCamera(70, 1.6, 0.1, 400);
  c.position.set(x, y, z);
  c.lookAt(tx, ty, tz);
  c.updateMatrixWorld();
  return c;
};
const drawn = (land) => Array.from({ length: land._mergedDrawCount }, (_, i) => [land._mergedDrawStarts[i] / 4, land._mergedDrawCounts[i]]);
/** What a range draws, as world x and the colour its chunk was filled with. */
const readBack = (land, [start, count]) => {
  const { array } = land.geometry.getIndex();
  const p = land.geometry.getAttribute('position'), c = land.geometry.getAttribute('color');
  const at = Array.from(array.subarray(start, start + count));
  return { x: [Math.min(...at.map((i) => p.getX(i))), Math.max(...at.map((i) => p.getX(i)))], colour: [...new Set(at.map((i) => c.getX(i)))] };
};

describe('the land as one object', () => {
  it('draws each chunk at its place, from its own vertices', () => {
    const land = new LandMesh(new THREE.MeshBasicMaterial(), 1000, 1000);
    land.setChunk(0, 0, chunk(5));
    land.setChunk(-3, 0, chunk(7));
    land.look(0, 0, false);
    land._updateDrawParameters(eye(8, 60, 60, 8, 50, 0));
    const ranges = drawn(land).map((r) => readBack(land, r));
    expect(ranges.find((r) => r.colour[0] === 5)).toEqual({ x: [0, 15], colour: [5] });
    expect(ranges.find((r) => r.colour[0] === 7)).toEqual({ x: [-48, -33], colour: [7] });
  });

  it('holds a whole view of the steepest mountains without its buffers growing', () => {
    const { vertices, indices } = roomForView(4);
    const land = new LandMesh(new THREE.MeshBasicMaterial(), vertices, indices);
    const { geometry } = land;
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) land.setChunk(x, z, chunk(x % 2 ? 1500 : 3400)); // 9,700 corners on the mean
    expect(land.chunks.size).toBe(121);
    expect(land.geometry).toBe(geometry);
  });

  it('keeps a third less room on a tablet that sees as far, and that is enough for most mountains', () => {
    const { vertices, indices } = roomForView(4, true), land = new LandMesh(new THREE.MeshBasicMaterial(), vertices, indices), { geometry } = land;
    expect(vertices / roomForView(4).vertices).toBeLessThan(0.7);
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) land.setChunk(x, z, chunk(x % 2 ? 1300 : 2100)); // 6,900 corners on the mean
    expect(land.geometry).toBe(geometry);
  });

  it('grows both buffers in one go for a chunk that neither has room for', () => {
    const land = new LandMesh(new THREE.MeshBasicMaterial(), 200, 200), { build } = land;
    let stops = 0;
    land.build = (...to) => { stops += 1; build.apply(land, to); };
    land.setChunk(0, 0, chunk(50));
    expect(stops).toBe(1);
  });

  it('draws a cliff as it is cut close by and as plain land far off, and gives it back whole', () => {
    const land = new LandMesh(new THREE.MeshBasicMaterial(), 5000, 5000), plain = chunk(4, 3), cut = chunk(5);
    const cliffs = { ...Object.fromEntries(['positions', 'normals', 'colors', 'uvs', 'ao'].map((k) => [k, cut[k]])), indices: cut.indices, surface: plain.indices.slice(0, 18), plain: 6 };
    land.setChunk(0, 0, { ...plain, cliffs });
    const from = eye(8, 60, 60, 8, 50, 0), counts = () => { land._updateDrawParameters(from); return drawn(land).map(([, count]) => count); };
    land.look(0, 3, false);
    expect(counts(), 'the land beside it, the cliff, the cave').toEqual([6, 30, 6]);
    land.look(0, land.cliffRings + 1, false);
    expect(counts()).toEqual([18]);
    const back = { positions: plain.positions };
    land.handBack('0_0', back);
    for (const k of ['positions', 'colors', 'ao']) expect([...back.cliffs[k]], k).toEqual([...cut[k]]);
    expect([...back.cliffs.indices]).toEqual([...cut.indices]);
  });

  it('draws only what the camera sees, nearest first', () => {
    const land = new LandMesh(new THREE.MeshBasicMaterial(), 5000, 5000);
    land.setChunk(0, -6, chunk(3));
    land.setChunk(0, -2, chunk(4));
    land.setChunk(0, 5, chunk(5));
    land._updateDrawParameters(eye(8, 55, 0, 8, 50, -60));
    expect(drawn(land).map(([, count]) => count)).toEqual([24, 18]);
  });

  it('leaves out the caves of chunks far from the eye, and all of them in the sun\'s maps; draws every one from underground', () => {
    const land = new LandMesh(new THREE.MeshBasicMaterial(), 5000, 5000);
    land.setChunk(0, 0, chunk(10, 2));
    land.setChunk(0, -5, chunk(20, 3));
    const cam = eye(8, 60, 40, 8, 50, -40);
    const counts = () => drawn(land).map(([, count]) => count / 6);
    land.look(0, 0, false);
    land._updateDrawParameters(cam);
    expect(counts()).toEqual([10, 3]);
    land.look(0, 0, true);
    land._updateDrawParameters(cam);
    expect(counts()).toEqual([10, 20]);
    const sun = new THREE.OrthographicCamera(-200, 200, 200, -200, 0.1, 500);
    sun.position.set(0, 200, 0);
    sun.lookAt(1, 0, 0);
    sun.updateMatrixWorld();
    land._updateDrawParameters(sun);
    expect(counts().sort()).toEqual([2, 3]);
  });

  it('draws blocks a model stands over only for an eye up there with them, and only until the model is here', () => {
    const land = new LandMesh(new THREE.MeshBasicMaterial(), 5000, 5000);
    land.setChunk(0, 0, { ...chunk(10, 4), drawnIndexCount: 6 * 6 });
    const counts = (cz, y = 100) => { land.look(0, cz, false); land._updateDrawParameters(eye(8, y, 40, 8, 50, -40)); return drawn(land).map(([, count]) => count / 6); };
    expect([counts(0), counts(0, 60), counts(9)]).toEqual([[10], [6], [4]]);
    clothes.on = true;
    try { expect(counts(0)).toEqual([6]); } finally { clothes.on = false; }
  });

  it('draws a chunk\'s glass apart, see-through and where it stands, and takes it away with the last pane', () => {
    const land = new LandMesh(new THREE.MeshBasicMaterial(), 5000, 5000), look = () => { land.look(0, 0, false); land._updateDrawParameters(eye(24, 95, 40, 24, 50, 0)); return drawn(land).map(([, count]) => count / 6); };
    land.setChunk(1, 0, { ...chunk(10), surfaceIndexCount: 7 * 6, drawnIndexCount: 7 * 6, glassFrom: 7 * 6 });
    expect(look()).toEqual([7]);
    const [pane] = land.children, { attributes: { position }, index } = pane.geometry;
    expect([land.children.length, pane.position.x, position.count, index.count, Math.max(...index.array)]).toEqual([1, 16, 12, 18, 11]);
    expect(pane.material.transparent).toBe(true);
    land.setChunk(1, 0, chunk(9));
    expect([look(), land.children.length]).toEqual([[9], 0]);
    land.setChunk(1, 0, { ...chunk(10), glassFrom: 7 * 6 });
    land.dropChunk('1_0');
    expect(land.children.length).toBe(0);
  });

  it('keeps every chunk whole while chunks come, change and go, and as the buffers grow', () => {
    const land = new LandMesh(new THREE.MeshBasicMaterial(), 500, 700);
    const want = new Map();
    let seed = 7;
    const roll = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    for (let step = 0; step < 400; step++) {
      const cx = roll(6), cz = roll(6), key = `${cx}_${cz}`;
      if (want.has(key) && roll(3) === 0) { land.dropChunk(key); want.delete(key); continue; }
      const n = 1 + roll(90);
      land.setChunk(cx, cz, chunk(n));
      want.set(key, n);
    }
    expect(land.chunks.size).toBe(want.size);
    for (const [key, n] of want) {
      const c = land.chunks.get(key);
      const { x, colour } = readBack(land, [c.index, c.count]);
      expect(colour, `${key} draws another chunk's vertices`).toEqual([n]);
      expect(x[0]).toBe(c.cx * 16);
    }
  });
});

describe('buffer space', () => {
  it('joins what comes back, so a full round of chunks leaves it whole', () => {
    const space = createSpace(100);
    const at = [10, 20, 30, 40].map((n) => [space.take(n), n]);
    expect(space.take(1)).toBe(-1);
    for (const i of [2, 0, 3, 1]) space.give(...at[i]);
    expect(space.largest()).toBe(100);
  });
});
