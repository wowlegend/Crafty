import { describe, it, expect } from 'vitest';
import { buildField, smoothMesh, fieldIndex, fieldScale, SPAN, APRON, SMOOTH, AIR } from '../../src/world/smoothMesher.js';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.ts';

// SMOOTH AO (World W2; REVIEW:world-w2:smooth-ao). The smooth ground's vertices carry the cube mesher's 0..3 occlusion
// level: open ground and even slopes stay at full light, a hollow and a valley floor darken, a ridge never does, and a
// vertex on a chunk border is shaded alike by both chunks. Driven on synthetic worlds whose shape is known.
const HEIGHT = 96;
const GRASS = 1, STONE = 3;

/** A chunk at (cx, cz) over the ground height `ground(wx, wz)`, all smooth; `dig(wx, y, wz)` empties cells. */
function world(ground, { cx = 0, cz = 0, dig } = {}) {
  const n = SPAN * SPAN * HEIGHT;
  const kind = new Uint8Array(n), type = new Uint8Array(n);
  const surface = new Float32Array(SPAN * SPAN), topY = new Int16Array(SPAN * SPAN);
  for (let z = -APRON; z < CHUNK_SIZE + APRON; z++) {
    for (let x = -APRON; x < CHUNK_SIZE + APRON; x++) {
      const wx = cx * CHUNK_SIZE + x, wz = cz * CHUNK_SIZE + z;
      const H = ground(wx, wz);
      const top = Math.floor(H - 0.5);
      const c = (z + APRON) * SPAN + (x + APRON);
      surface[c] = H; topY[c] = top;
      for (let y = 0; y <= top; y++) {
        const f = fieldIndex(x, y, z);
        kind[f] = dig?.(wx, y, wz) ? AIR : SMOOTH;
        type[f] = y === top ? GRASS : STONE;
      }
    }
  }
  // The field's scale as a chunk computes it, from the ground's own neighbours, so two chunks agree on the apron's rim.
  const scale = new Float32Array(SPAN * SPAN);
  for (let z = -APRON; z < CHUNK_SIZE + APRON; z++) {
    for (let x = -APRON; x < CHUNK_SIZE + APRON; x++) {
      const wx = cx * CHUNK_SIZE + x, wz = cz * CHUNK_SIZE + z;
      scale[(z + APRON) * SPAN + (x + APRON)] = fieldScale(ground(wx, wz), ground(wx - 1, wz), ground(wx + 1, wz), ground(wx, wz - 1), ground(wx, wz + 1));
    }
  }
  const s = buildField({ kind, surface, topY, scale, height: HEIGHT });
  return smoothMesh(s, type, null, HEIGHT);
}

/** Each vertex as { x, y, z, ao } in world space for chunk (cx, cz). */
const verts = (mesh, cx = 0, cz = 0) => Array.from({ length: mesh.ao.length }, (_, q) => ({
  x: mesh.positions[q * 3] + cx * CHUNK_SIZE, y: mesh.positions[q * 3 + 1], z: mesh.positions[q * 3 + 2] + cz * CHUNK_SIZE,
  ao: mesh.ao[q], n: [mesh.normals[q * 3], mesh.normals[q * 3 + 1], mesh.normals[q * 3 + 2]],
}));

const flat = () => 40.37;
const tilted = (wx, wz) => 40.3 + 0.37 * wx + 0.21 * wz;
const steep = (wx, wz) => 30.2 + 0.93 * wx + 0.11 * wz;
// A trough running along z: its floor at x = 8 and both banks rising at 0.8 a metre.
const valley = (wx) => 38.4 + 0.8 * Math.abs(wx - 8);
// A crest along z at x = 8, the valley turned over, and a round knoll at (8, 8).
const ridge = (wx) => 52.4 - 0.8 * Math.abs(wx - 8);
const knoll = (wx, wz) => 50.3 - 0.3 * ((wx - 8) ** 2 + (wz - 8) ** 2);
// A square pit, three cells deep, dug into flat ground at x and z 6..9.
const pit = (wx, y, wz) => wx >= 6 && wx <= 9 && wz >= 6 && wz <= 9 && y >= 37;

describe('open ground and even slopes stay at full light', () => {
  for (const [name, ground] of [['flat ground', flat], ['a gentle slope', tilted], ['a steep slope', steep]]) {
    it(`${name}: every vertex is at full light (no grid drawn onto it)`, () => {
      const v = verts(world(ground));
      expect(v.length).toBeGreaterThan(200);
      const lowest = Math.min(...v.map((p) => p.ao));
      expect(lowest).toBeGreaterThan(2.9);
    });
  }
  it('a ridge stays at full light along its crest', () => {
    const crest = verts(world(ridge)).filter((p) => Math.abs(p.x - 8.5) < 0.75);
    expect(crest.length).toBeGreaterThan(10);
    for (const p of crest) expect(p.ao).toBeGreaterThan(2.9);
  });
  it('a knoll is never lit past full light (the top of the materials\' 0..3 scale, aAO / 3)', () => {
    const v = verts(world(knoll));
    expect(v.length).toBeGreaterThan(200);
    for (const p of v) expect(p.ao).toBeLessThanOrEqual(3);
  });
});

describe('hollows darken', () => {
  it('a valley floor is darker than its banks', () => {
    const v = verts(world(valley));
    const mean = (ps) => ps.reduce((m, p) => m + p.ao, 0) / ps.length;
    const floor = v.filter((p) => Math.abs(p.x - 8.5) < 0.75);
    const banks = v.filter((p) => Math.abs(p.x - 8.5) > 3);
    expect(floor.length).toBeGreaterThan(10);
    expect(mean(floor)).toBeLessThan(2.6);
    expect(mean(banks)).toBeGreaterThan(2.9);
  });
  it('the floor of a pit is darker than open ground, and its inner corners darkest', () => {
    const v = verts(world(flat, { dig: pit }));
    const floor = v.filter((p) => p.y < 37.5 && p.x > 6 && p.x < 10 && p.z > 6 && p.z < 10);
    const open = v.filter((p) => p.x < 3 || p.x > 13);
    expect(floor.length).toBeGreaterThan(4);
    for (const p of open) expect(p.ao).toBeGreaterThan(2.9);
    // The floor along a wall is shaded as a cube's floor beside one wall is (level 2), its corners as a cube's corner.
    const corner = (p) => (p.x < 7 || p.x > 9) && (p.z < 7 || p.z > 9);
    const edges = floor.filter((p) => !corner(p) && (p.x < 6.5 || p.x > 9.5 || p.z < 6.5 || p.z > 9.5));
    expect(edges.length).toBeGreaterThan(8);
    for (const p of edges) expect(p.ao).toBeLessThan(2.5);
    for (const p of floor.filter(corner)) expect(p.ao).toBeLessThan(1);
  });
});

it('a vertex on a chunk border is lit and shaded the same by both chunks', () => {
  // Rolling ground with a pit astride the border between chunk 0 and chunk 1, so the border vertices are not all open.
  const hills = (wx, wz) => 44 + 3.5 * Math.sin(wx * 0.31) + 2.5 * Math.cos(wz * 0.23 + 1);
  const dig = (wx, y, wz) => wx >= 14 && wx <= 17 && wz >= 5 && wz <= 9 && y >= 38;
  const a = verts(world(hills, { cx: 0, dig }), 0), b = verts(world(hills, { cx: 1, dig }), 1);
  const key = (p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
  const inB = new Map(b.map((p) => [key(p), p]));
  let shared = 0, shaded = 0, worstDeg = 0;
  for (const p of a) {
    const q = inB.get(key(p));
    if (!q) continue;
    shared++;
    if (p.ao < 2.9) shaded++;
    expect(q.ao).toBeCloseTo(p.ao, 4);
    // Each chunk sums the normals of the quads on both sides of the border, so the light has no seam.
    const dot = p.n[0] * q.n[0] + p.n[1] * q.n[1] + p.n[2] * q.n[2];
    worstDeg = Math.max(worstDeg, (Math.acos(Math.min(1, dot)) * 180) / Math.PI);
  }
  expect(worstDeg).toBeLessThan(0.1);
  expect(shared).toBeGreaterThan(15);
  expect(shaded).toBeGreaterThan(2);
});
